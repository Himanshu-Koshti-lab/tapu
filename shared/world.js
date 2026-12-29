// The island. Built the same way from a fixed seed on the server and in every
// browser, so only players and loot ever travel over the network.
export const SIZE = 512, HALF = 256, SEGS = 160, CELL = SIZE / SEGS;
const SEED = 41;

export function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash(x, z) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(SEED, 1274126177) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  let u = x - i, v = z - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => noise(x, z) * .55 + noise(x * 2.1 + 7, z * 2.1 + 3) * .28 + noise(x * 4.3 + 1, z * 4.3 + 9) * .17;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export const PLACES = [
  { id: 'qila', name: 'Purana Qila', x: 8, z: -28, r: 38, h: 9 },
  { id: 'basti', name: 'Naya Basti', x: 112, z: -104, r: 40, h: 4 },
  { id: 'mela', name: 'Mela Maidan', x: 112, z: 78, r: 34, h: 4.5 },
  { id: 'bagan', name: 'Chai Bagan', x: -42, z: 118, r: 36, h: 7 },
  { id: 'bandar', name: 'Machhi Bandar', x: -158, z: 34, r: 30, h: 1.9 },
  { id: 'deep', name: 'Deep Stambh', x: -112, z: -128, r: 20, h: 7 },
];

// Tall buildings, in their own frame: door towards -z, stairs along the +x wall, all flights rising towards +z.
export const TALL = { w: 12, d: 10, H: 3.2, slab: .25, x0: 4.15, x1: 5.75, z0: -2.6, z1: 2.35, run: .45, steps: 11, wall: 2 }; // the inside wall stands on a whole metre, or the walking grid would miss it

const WALLS = [0xe2b27c, 0x7fb8b4, 0xe8c65a, 0xe59a8f, 0xf0e8d8, 0x8d9fd0, 0xc9d3a0, 0xd98a5b];

export function buildWorld() {
  const rnd = mulberry(SEED);
  const boxes = [], panes = [], cyls = [], houses = [], lootSpots = [], decor = [];

  // ---- ground
  const raw = (x, z) => {
    const d = Math.sqrt(x * x + z * z);
    const edge = 208 + (noise(x * .013 + 9, z * .013 + 4) - .5) * 72;
    const f = smooth(edge, edge - 58, d);
    let h = -7 + f * 9.8 + f * f * (fbm(x * .0125, z * .0125) * 24 - 7);
    if (f > .85) h = Math.max(h, 1.7);
    return h;
  };
  const flats = PLACES.map(p => ({ x: p.x, z: p.z, r: p.r, h: p.h, blend: 1.75 }));
  const lone = [];
  for (let tries = 0; lone.length < 18 && tries < 4000; tries++) {
    const x = Math.round((rnd() - .5) * 370), z = Math.round((rnd() - .5) * 370), h = raw(x, z);
    if (h < 2.2 || Math.hypot(x, z) > 180) continue;
    if (PLACES.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 26)) continue;
    if (lone.some(p => Math.hypot(p.x - x, p.z - z) < 40)) continue;
    lone.push({ x, z }); flats.push({ x, z, r: 11, h, blend: 2.1 });
  }
  const V = SEGS + 1, grid = new Float32Array(V * V);
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const x = i * CELL - HALF, z = j * CELL - HALF;
    let h = raw(x, z);
    for (const f of flats) {
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < f.r * f.blend) h += (f.h - h) * smooth(f.r * f.blend, f.r, d);
    }
    grid[j * V + i] = h;
  }
  const height = (x, z) => {
    let u = (x + HALF) / CELL, v = (z + HALF) / CELL;
    u = Math.min(SEGS - .0001, Math.max(0, u)); v = Math.min(SEGS - .0001, Math.max(0, v));
    const i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * V + i;
    const a = grid[k], b = grid[k + 1], c = grid[k + V], d = grid[k + V + 1];
    return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };

  // ---- solids
  const box = (x0, y0, z0, x1, y1, z1, c, kind = 'plaster') => boxes.push({ x0, y0, z0, x1, y1, z1, c, kind });
  // A builder that places boxes in a frame turned by quarter turns.
  const frame = (cx, cz, rot) => {
    const p = (x, z) => rot === 0 ? [x, z] : rot === 1 ? [-z, x] : rot === 2 ? [-x, -z] : [z, -x];
    return {
      at: (x, z) => { const [a, b] = p(x, z); return { x: cx + a, z: cz + b }; },
      local: (x, z) => { const a = x - cx, b = z - cz; return rot === 0 ? { x: a, z: b } : rot === 1 ? { x: b, z: -a } : rot === 2 ? { x: -a, z: -b } : { x: -b, z: a }; },
      box: (x0, y0, z0, x1, y1, z1, c, kind) => {
        const [a, b] = p(x0, z0), [d, e] = p(x1, z1);
        box(cx + Math.min(a, d), y0, cz + Math.min(b, e), cx + Math.max(a, d), y1, cz + Math.max(b, e), c, kind);
      },
    };
  };
  // One wall with openings: { c: centre, w: width, y0, y1 }
  const wall = (put, len, H, opens) => {
    let at = -len / 2;
    for (const o of [...opens].sort((a, b) => a.c - b.c)) {
      const l = o.c - o.w / 2, r = o.c + o.w / 2;
      if (l > at) put(at, 0, l, H);
      if (o.y0 > 0) { put(l, 0, r, o.y0); put(l, o.y0, r, o.y1); panes.push(boxes.pop()); } // a window: open to all but the camera
      if (o.y1 < H) put(l, o.y1, r, H);
      at = r;
    }
    if (at < len / 2) put(at, 0, len / 2, H);
  };
  const DOOR = { c: 0, w: 1.7, y0: 0, y1: 2.35 }, WIN = { c: 0, w: 1.7, y0: 1, y1: 2.4 };

  const house = (cx, cz, w, d, rot, o = {}) => {
    const y = height(cx, cz) + .12, H = 3, T = .25, hw = w / 2, hd = d / 2;
    const f = frame(cx, cz, rot), c = o.color ?? WALLS[rnd() * WALLS.length | 0], trim = 0xf3ead8;
    f.box(-hw - .2, y - 2, -hd - .2, hw + .2, y, hd + .2, 0xb9a48a, 'stone');
    const wins = w >= 9 ? [{ ...WIN, c: -hw / 2 - .5 }, { ...WIN, c: hw / 2 + .5 }] : [];
    wall((a, b, e, g) => f.box(a, y + b, -hd, e, y + g, -hd + T, c), w, H, [DOOR, ...wins]);
    wall((a, b, e, g) => f.box(a, y + b, hd - T, e, y + g, hd, c), w, H, [WIN]);
    wall((a, b, e, g) => f.box(-hw, y + b, a, -hw + T, y + g, e, c), d - T * 2, H, [WIN]);
    wall((a, b, e, g) => f.box(hw - T, y + b, a, hw, y + g, e, c), d - T * 2, H, o.stairs === false ? [WIN] : []);
    f.box(-hw - .25, y + H, -hd - .25, hw + .25, y + H + .25, hd + .25, trim);
    f.box(-1.15, y + 2.45, -hd - 1, 1.15, y + 2.55, -hd, o.awning ?? 0xc0563a, 'cloth');
    const P = y + H + .25, PH = .85, gap0 = -hd + 1 + 11 * .45 - .1;
    f.box(-hw - .25, P, -hd - .25, hw + .25, P + PH, -hd - .05, c);
    f.box(-hw - .25, P, hd + .05, hw + .25, P + PH, hd + .25, c);
    f.box(-hw - .25, P, -hd - .05, -hw - .05, P + PH, hd + .05, c);
    if (o.stairs === false) f.box(hw + .05, P, -hd - .05, hw + .25, P + PH, hd + .05, c);
    else {
      f.box(hw + .05, P, -hd - .05, hw + .25, P + PH, gap0, c);
      for (let i = 0; i < 11; i++) f.box(hw, y - 1.5, -hd + 1 + i * .45, hw + 1.5, y + (i + 1) * .295, -hd + 1 + (i + 1) * .45, i % 2 ? 0xc9b698 : 0xbfa988, 'stone');
      f.box(hw, y - 1.5, -hd + 1 + 11 * .45, hw + 1.5, y + H + .25, hd + .05, 0xc9b698, 'stone');
    }
    if (w >= 10) wall((a, b, e, g) => f.box(2.4, y + b, a, 2.6, y + g, e, trim), d - T * 2, H, [{ ...DOOR, c: 0 }]);
    f.box(-hw + .35, y, hd - 2.5, -hw + 1.3, y + .42, hd - .4, 0x8a5a34, 'wood');
    const spots = [[-Math.floor(hw - 1.6), -1], [Math.min(2, Math.floor(hw - 1.4)) - (w >= 10 ? 1 : 0), 1], [-1, Math.floor(hd - 1.2)]];
    if (w >= 10) spots.push([Math.floor(hw - 1), 1]);
    const id = houses.length;
    houses.push({ x: cx, z: cz, y, w, d, rot, c, door: f.at(0, -hd - 2) });
    for (const [a, b] of spots) lootSpots.push({ ...f.at(a, b), y, rich: 1 });
    decor.push({ t: 'tank', ...f.at(-hw + 1.3, -hd + 1.4), y: P, r: rnd() });
    return id;
  };
  // A block of flats: the same plan on every floor, a balcony on each upper one, and a stair house on the roof.
  const block = (cx, cz, rot, floors, c, c2) => {
    const { w, d, H, slab, x0, x1, z0, z1, run, steps } = TALL, y = height(cx, cz) + .12, T = .25, hw = w / 2, hd = d / 2, h = H - slab, f = frame(cx, cz, rot), trim = 0xf3ead8, gap = z0 + .7;
    const side = { w: 1.2, y0: 1, y1: 2.4 }, R = y + floors * H;
    f.box(-hw - .2, y - 2, -hd - .2, hw + .2, y, hd + .2, 0xb9a48a, 'stone');
    for (let n = 0; n < floors; n++) {
      const Y = y + n * H, top = Y + H;
      wall((a, b, e, g) => f.box(a, Y + b, -hd, e, Y + g, -hd + T, c), w, h, [DOOR, { ...WIN, w: 1.4, c: -3.2 }, { ...WIN, w: 1.4, c: 3.2 }]); // clear of the stairs, or the camera slips out
      wall((a, b, e, g) => f.box(a, Y + b, hd - T, e, Y + g, hd, c), w, h, [{ ...WIN, c: -3.4 }, { ...WIN, c: 3.4 }]);
      wall((a, b, e, g) => f.box(-hw, Y + b, a, -hw + T, Y + g, e, c), d - T * 2, h, [{ ...WIN, c: -2.3 }, { ...WIN, c: 2.3 }]);
      wall((a, b, e, g) => f.box(hw - T, Y + b, a, hw, Y + g, e, c), d - T * 2, h, [{ ...side, c: -3.65 }, { ...side, c: 3.5 }]);
      wall((a, b, e, g) => f.box(TALL.wall - .1, Y + b, a, TALL.wall + .1, Y + g, e, trim), d - T * 2, h, [DOOR]);
      // the ceiling, with a hole over the stairs
      f.box(-hw - .25, top - slab, -hd - .25, x0, top, hd + .25, trim); f.box(x0, top - slab, -hd - .25, hw + .25, top, gap, trim);
      f.box(x0, top - slab, z1, hw + .25, top, hd + .25, trim); f.box(x1, top - slab, gap, hw + .25, top, z1, trim);
      for (let i = 0; i < steps; i++) { const s = Y + (i + 1) * H / steps; f.box(x0, n ? s - .42 : y - 1, z0 + i * run, x1, s, z0 + (i + 1) * run, i % 2 ? 0xc9b698 : 0xbfa988, 'stone'); }
      if (n) { // a rail beside the stairs, and the balcony
        f.box(x0 - .12, Y, gap, x0, Y + .9, z1, c2);
        f.box(-2.4, Y - slab, -hd - 1.5, 2.4, Y, -hd - .25, trim); f.box(-2.4, Y, -hd - 1.5, 2.4, Y + .95, -hd - 1.38, c2);
        for (const s of [-1, 1]) f.box(Math.min(s * 2.4, s * 2.28), Y, -hd - 1.38, Math.max(s * 2.4, s * 2.28), Y + .95, -hd, c2);
      }
      for (const [a, b] of n ? [[-4, -2], [-2, 3], [3, 0]] : [[-4, 2], [3, 3]]) lootSpots.push({ ...f.at(a, b), y: Y, rich: 1 });
    }
    for (const s of [-1, 1]) { const a = s * (hd + .05), b = s * (hd + .25), e = s * (hw + .05), g = s * (hw + .25); f.box(-hw - .25, R, Math.min(a, b), hw + .25, R + .95, Math.max(a, b), c); f.box(Math.min(e, g), R, -hd - .05, Math.max(e, g), R + .95, hd + .05, c); }
    f.box(x0 - .12, R, gap - .12, x0, R + 2.45, z1, c2); f.box(x0, R, gap - .12, hw, R + 2.45, gap, c2); f.box(x1, R, gap, hw, R + 2.45, z1, c2); f.box(x0 - .3, R + 2.45, gap - .3, hw + .15, R + 2.6, z1 + .35, trim);
    f.box(-1.2, R, .6, .4, R + 1.05, 1.7, 0xa9743f, 'wood');
    lootSpots.push({ ...f.at(-3, 0), y: R, rich: 1 });
    houses.push({ x: cx, z: cz, y, w, d, rot, c, c2, floors, door: f.at(0, -hd - 3), at: f.at, local: f.local });
    decor.push({ t: 'tank', ...f.at(-hw + 1.4, hd - 1.5), y: R, r: rnd() });
  };
  const crate = (x, z, s = 1.1) => { const y = height(x, z); box(x - s / 2, y - .4, z - s / 2, x + s / 2, y + s, z + s / 2, 0xa9743f, 'wood'); };
  const crates = (cx, cz, n, r) => {
    for (let i = 0, t = 0; i < n && t < 200; t++) {
      const x = cx + (rnd() - .5) * 2 * r, z = cz + (rnd() - .5) * 2 * r;
      if (boxes.some(b => x > b.x0 - 1.6 && x < b.x1 + 1.6 && z > b.z0 - 1.6 && z < b.z1 + 1.6)) continue;
      crate(x, z); i++;
      if (i % 3 === 0) lootSpots.push({ x: Math.round(x + 1.6), z: Math.round(z), y: height(x + 1.6, z), rich: 0 });
    }
  };

  const [qila, basti, mela, bagan, bandar, deep] = PLACES;
  { // the old fort: walls you can walk along, two gates, a breach
    const { x, z } = qila, y = height(x, z), R = 26, W = 2.4, H = 4.2, red = 0xb5694a, dark = 0x9c573c;
    for (let rot = 0; rot < 4; rot++) {
      const f = frame(x, z, rot), gate = rot % 2 === 0;
      const opens = gate ? [{ c: 0, w: 5, y0: 0, y1: 3.4 }] : rot === 1 ? [{ c: 9, w: 4, y0: 0, y1: 9 }] : [];
      wall((a, b, e, g) => f.box(a, y + b - (b ? 0 : 2), -R, e, y + g, -R + W, red, 'stone'), R * 2 - 6, H, opens);
      for (let i = -11; i <= 11; i++) if (!(rot === 1 && i > 2 && i < 6)) f.box(i * 2 - .6, y + H, -R, i * 2 + .6, y + H + .95, -R + .5, dark, 'stone');
      f.box(-R - 1.5, y - 2, -R - 1.5, -R + 4, y + 6.4, -R + 4, dark, 'stone');
      f.box(-R - 1.8, y + 6.4, -R - 1.8, -R + 4.3, y + 6.9, -R + 4.3, 0xe0b27a, 'stone');
      if (!gate) for (let i = 0; i < 14; i++) f.box(-16 + i * .5, y - 1, -R + W, -15.5 + i * .5, y + (i + 1) * .3, -R + W + 1.8, 0xc98a62, 'stone');
    }
    house(x - 11, z + 9, 10, 8, 0, { color: 0xe6c79a }); house(x + 12, z - 9, 8, 8, 2, { color: 0xe6c79a });
    crates(x, z, 9, 17); decor.push({ t: 'flag', x, z, y });
    box(x - 1.6, y - 1, z - 1.6, x + 1.6, y + .9, z + 1.6, 0xd9c3a0, 'stone');
    for (const [a, b] of [[-R + 8, -4], [18, 14], [0, -18]]) lootSpots.push({ x: x + a, z: z + b, y, rich: 1 });
  }
  { // the town
    const { x, z } = basti;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      if (!i && !j) continue;
      if (i === 1 && !j) { block(x + 21, z, 3, 4, 0xe59a8f, 0x2f6f78); continue; }
      if (i === -1 && j === -1) { block(x - 21, z - 20, 2, 3, 0xe8c65a, 0x8a3b2a); continue; }
      if (!i && j === 1) { block(x, z + 20, 0, 3, 0x7fb8b4, 0xd98a5b); continue; }
      house(x + i * 21, z + j * 20, 8 + (rnd() * 2 | 0) * 2, 8, (rnd() * 4 | 0), {});
    }
    decor.push({ t: 'banyan', x, z, y: height(x, z) });
    cyls.push({ x, z, r: 1.3, y0: height(x, z) - 1, y1: height(x, z) + 6, kind: 'none' });
    crates(x, z, 14, 32);
  }
  { // the fair: a giant wheel and a ring of stalls
    const { x, z } = mela, y = height(x, z);
    decor.push({ t: 'wheel', x, z, y });
    for (const s of [-1, 1]) box(x - 4.5, y - 1, z + s * 2.2 - .4, x + 4.5, y + 1.05, z + s * 2.2 + .4, 0x30617a, 'wood');
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2, sx = Math.round(x + Math.cos(a) * 22), sz = Math.round(z + Math.sin(a) * 22);
      const f = frame(sx, sz, Math.abs(Math.cos(a)) > .7 ? (Math.cos(a) > 0 ? 3 : 1) : Math.sin(a) > 0 ? 0 : 2);
      const c = [0xd8432f, 0xf2a11f, 0x12808f, 0xd12f72][i % 4], h = height(sx, sz);
      f.box(-1.9, h - 1, -1.4, 1.9, h + 1.05, -.8, 0x8a5a34, 'wood');
      for (const [a1, b1] of [[-1.9, -1.4], [1.75, -1.4], [-1.9, 1.35], [1.75, 1.35]]) f.box(a1, h - 1, b1, a1 + .15, h + 2.7, b1 + .15, 0x6d4526, 'wood');
      f.box(-2.2, h + 2.7, -2, 2.2, h + 2.84, 1.8, c, 'cloth');
      lootSpots.push({ ...f.at(0, 0), y: h, rich: i % 2 });
    }
    house(x - 1, z - 34, 8, 8, 2, {}); crates(x, z, 8, 26);
  }
  { // tea rows: long low hedges to creep between
    const { x, z } = bagan;
    for (let j = -4; j <= 4; j++) for (let i = -2; i <= 2; i++) {
      if (Math.abs(i) < 1 && Math.abs(j) < 3) continue;
      const cx = x + i * 12 + (j % 2) * 2, cz = z + j * 6.5;
      if (Math.hypot(cx - x, cz - z) > 38) continue;
      const y = height(cx, cz); box(cx - 4.6, y - 2, cz - .7, cx + 4.6, y + 1.05, cz + .7, 0x4f8a3a, 'hedge');
      if ((i + j) % 3 === 0) lootSpots.push({ x: Math.round(cx), z: Math.round(cz + 2), y: height(cx, cz + 2), rich: 0 });
    }
    house(x, z - 7, 10, 8, 0, { color: 0xf0e8d8, awning: 0x3f7d4a }); house(x, z + 9, 8, 8, 2, { color: 0xc9d3a0 });
  }
  { // the harbour
    const { x, z } = bandar;
    block(x + 10, z - 16, 1, 3, 0xf0e8d8, 0x40548a); house(x + 12, z + 4, 8, 8, 1, { color: 0xe59a8f }); house(x + 6, z + 22, 8, 8, 0, { color: 0x8d9fd0 });
    for (const dz of [-8, 12]) {
      box(x - 62, .9, z + dz - 1.6, x - 14, 1.25 + .6, z + dz + 1.6, 0x9a6b3f, 'wood');
      for (let i = 0; i < 8; i++) for (const s of [-1.5, 1.5]) box(x - 60 + i * 6, -6, z + dz + s - .15, x - 59.7 + i * 6, 2.5, z + dz + s + .15, 0x6d4526, 'wood');
      lootSpots.push({ x: x - 40, z: z + dz, y: 1.85, rich: 1 });
    }
    decor.push({ t: 'boat', x: x - 40, z: z + 2, y: 0, r: .1 }, { t: 'boat', x: x - 52, z: z + 20, y: 0, r: 1.4 }, { t: 'boat', x: x - 34, z: z - 15, y: 0, r: -.3 });
    crates(x + 2, z, 12, 20);
  }
  { // the lighthouse
    const { x, z } = deep, y = height(x, z);
    cyls.push({ x, z, r: 3, y0: y - 2, y1: y + 24, kind: 'none' });
    decor.push({ t: 'light', x, z, y });
    house(x + 11, z + 3, 8, 8, 1, { color: 0xf0e8d8 }); crates(x, z, 5, 13);
    lootSpots.push({ x: x - 5, z: z - 2, y: height(x - 5, z - 2), rich: 1 });
  }
  lone.forEach((p, i) => { house(p.x, p.z, i % 3 ? 8 : 10, 8, i % 4, { stairs: i % 5 !== 4 }); if (i % 2) crates(p.x, p.z, 2, 10); });

  // ---- trees and rocks
  const near = (x, z, m) => boxes.some(b => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);
  for (let n = 0, t = 0; n < 330 && t < 9000; t++) {
    const x = (rnd() - .5) * 460, z = (rnd() - .5) * 460, h = height(x, z);
    if (h < .9 || near(x, z, 3.2)) continue;
    if (PLACES.some(p => Math.hypot(p.x - x, p.z - z) < p.r * .95) && rnd() < .93) continue;
    if (noise(x * .03 + 50, z * .03) < .38 || cyls.some(c => Math.hypot(c.x - x, c.z - z) < 4)) continue;
    const s = .85 + rnd() * .5, palm = h < 3.4 || rnd() < .15;
    cyls.push({ x, z, r: palm ? .32 : .42 * s, y0: h - 1, y1: h + (palm ? 7 : 3.4) * s, kind: palm ? 'palm' : 'neem', s, a: rnd() * 6.28 }); n++;
  }
  for (let n = 0, t = 0; n < 85 && t < 5000; t++) {
    const x = (rnd() - .5) * 440, z = (rnd() - .5) * 440, h = height(x, z);
    if (h < .5 || near(x, z, 3) || cyls.some(c => Math.hypot(c.x - x, c.z - z) < 4)) continue;
    const r = .9 + rnd() * 1.5; cyls.push({ x, z, r, y0: h - 1, y1: h + r * .95, kind: 'rock', s: r, a: rnd() * 6.28 }); n++;
  }

  // ---- lookup grid
  const GC = 8, GN = SIZE / GC, cells = Array.from({ length: GN * GN }, () => ({ b: [], c: [], w: [] }));
  const gi = v => Math.min(GN - 1, Math.max(0, Math.floor((v + HALF) / GC)));
  for (const [list, k] of [[boxes, 'b'], [panes, 'w']]) for (const b of list) for (let j = gi(b.z0); j <= gi(b.z1); j++) for (let i = gi(b.x0); i <= gi(b.x1); i++) cells[j * GN + i][k].push(b);
  cyls.forEach(c => { for (let j = gi(c.z - c.r); j <= gi(c.z + c.r); j++) for (let i = gi(c.x - c.r); i <= gi(c.x + c.r); i++) cells[j * GN + i].c.push(c); });
  const around = (x, z, r, fb, fc) => {
    for (let j = gi(z - r); j <= gi(z + r); j++) for (let i = gi(x - r); i <= gi(x + r); i++) {
      const g = cells[j * GN + i];
      for (const b of g.b) fb(b);
      if (fc) for (const c of g.c) fc(c);
    }
  };

  const rayBox = (b, ox, oy, oz, ix, iy, iz, max) => {
    let a = (b.x0 - ox) * ix, c = (b.x1 - ox) * ix, lo = Math.min(a, c), hi = Math.max(a, c);
    a = (b.y0 - oy) * iy; c = (b.y1 - oy) * iy; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    a = (b.z0 - oz) * iz; c = (b.z1 - oz) * iz; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    return hi >= Math.max(lo, 0) && lo < max && lo > 0 ? lo : Infinity;
  };
  // Distance to the first solid thing along a ray (unit direction), or max. For the camera, windows are solid too.
  const ray = (ox, oy, oz, dx, dy, dz, max, camera = false) => {
    let best = max;
    const e = 1e-9, ix = 1 / (dx || e), iy = 1 / (dy || e), iz = 1 / (dz || e);
    let i = Math.floor((ox + HALF) / GC), j = Math.floor((oz + HALF) / GC);
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ti = Math.abs(GC * ix), tj = Math.abs(GC * iz);
    let ni = ((i + (dx > 0 ? 1 : 0)) * GC - HALF - ox) * ix, nj = ((j + (dz > 0 ? 1 : 0)) * GC - HALF - oz) * iz, t = 0;
    while (t < best) {
      if (i >= 0 && j >= 0 && i < GN && j < GN) {
        const g = cells[j * GN + i];
        for (const b of g.b) { const h = rayBox(b, ox, oy, oz, ix, iy, iz, best); if (h < best) best = h; }
        if (camera) for (const b of g.w) { const h = rayBox(b, ox, oy, oz, ix, iy, iz, best); if (h < best) best = h; }
        for (const c of g.c) { const h = rayCyl(c.x, c.z, c.r, c.y0, c.y1, ox, oy, oz, dx, dy, dz); if (h < best) best = h; }
      } else if ((i < 0 && si < 0) || (j < 0 && sj < 0) || (i >= GN && si > 0) || (j >= GN && sj > 0)) break;
      if (ni < nj) { t = ni; ni += ti; i += si; } else { t = nj; nj += tj; j += sj; }
    }
    for (let s = 0, p = 0; p < best; p = s) {
      s = Math.min(best, p + 1.2);
      if (oy + dy * s < height(ox + dx * s, oz + dz * s)) {
        let a = p, b = s;
        for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (oy + dy * m < height(ox + dx * m, oz + dz * m)) b = m; else a = m; }
        return b;
      }
      if (s >= best) break;
    }
    return best;
  };
  const clear = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
    return d < .01 || ray(a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - .01;
  };
  // The ground or the highest box top at a point that is not above max.
  const floor = (x, z, max) => {
    let g = height(x, z); const c = cells[gi(z) * GN + gi(x)];
    for (const b of c.b) if (b.y1 <= max && b.y1 > g && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) g = b.y1;
    return g;
  };
  // Is there a wall or a window between two points, given as [x, y, z]?
  const walled = (p, q) => {
    const cuts = b => {
      let lo = 0, hi = 1;
      for (let k = 0; k < 3; k++) {
        const a = p[k], d = q[k] - a, l = (k ? k > 1 ? b.z0 : b.y0 : b.x0) - a, h = (k ? k > 1 ? b.z1 : b.y1 : b.x1) - a;
        if (Math.abs(d) < 1e-9) { if (l >= 0 || h <= 0) return false; } else { lo = Math.max(lo, Math.min(l / d, h / d)); hi = Math.min(hi, Math.max(l / d, h / d)); }
      }
      return lo < hi;
    };
    for (let j = gi(Math.min(p[2], q[2])); j <= gi(Math.max(p[2], q[2])); j++) for (let i = gi(Math.min(p[0], q[0])); i <= gi(Math.max(p[0], q[0])); i++) { const g = cells[j * GN + i]; if (g.b.some(cuts) || g.w.some(cuts)) return true; }
    return false;
  };
  return { grid, V, height, boxes, cyls, houses, tall: houses.filter(h => h.floors), lootSpots, decor, lone, around, floor, ray, clear, walled };
}

export function rayCyl(cx, cz, r, y0, y1, ox, oy, oz, dx, dy, dz) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  if (a > 1e-9) {
    const q = b * b - a * c;
    if (q < 0) return Infinity;
    const t = (-b - Math.sqrt(q)) / a, y = oy + dy * t;
    if (t > 0 && y >= y0 && y <= y1) return t;
  }
  if (Math.abs(dy) > 1e-9) {
    const t = ((dy < 0 ? y1 : y0) - oy) / dy, x = px + dx * t, z = pz + dz * t;
    if (t > 0 && x * x + z * z <= r * r) return t;
  }
  return Infinity;
}
export function raySphere(cx, cy, cz, r, ox, oy, oz, dx, dy, dz) {
  const x = ox - cx, y = oy - cy, z = oz - cz, b = x * dx + y * dy + z * dz, q = b * b - (x * x + y * y + z * z - r * r);
  if (q < 0) return Infinity;
  const t = -b - Math.sqrt(q);
  return t > 0 ? t : Infinity;
}
