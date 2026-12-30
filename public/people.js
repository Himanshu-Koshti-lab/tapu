// The people, built in code: a body described by distance to its surface, turned into one smooth skin,
// and moved by a skeleton that plants the feet on the ground and keeps both hands on the gun.
import { OUTFITS, MODE } from '/shared/data.js';
import { Rig, Spring, wrap } from '/shared/camera.js';

// ---------------------------------------------------------------- shapes, as distances
const { min, max, abs, sqrt, hypot, sin, cos, PI } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mixn = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const egg = (cx, cy, cz, a, b, c) => (x, y, z) => { x -= cx; y -= cy; z -= cz; const p = x / a, q = y / b, r = z / c, k = sqrt(p * p + q * q + r * r), u = p / a, v = q / b, w = r / c, g = sqrt(u * u + v * v + w * w); return g < 1e-9 ? -min(a, b, c) : k * (k - 1) / g; };
const cone = (a, b, ra, rb) => { const d = sub(b, a), l = dot(d, d); return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * d[0] + py * d[1] + pz * d[2]) / l, 0, 1); return hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - ra - (rb - ra) * t; }; };
const block = (cx, cy, cz, a, b, c, r) => (x, y, z) => { const p = abs(x - cx) - a + r, q = abs(y - cy) - b + r, s = abs(z - cz) - c + r; return hypot(max(p, 0), max(q, 0), max(s, 0)) + min(max(p, q, s), 0) - r; };
const melt = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const cut = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * .25; }; // keeps what is in both, with a rounded edge
const blend = (list, k) => (x, y, z) => { let d = 1e9; for (const f of list) d = melt(d, f[0](x, y, z), f[2] ?? k); return d; };

// Surface nets: one point in every cell the surface passes through, joined to its neighbours.
function skin(f, lo, hi, h) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  const N = 4; for (let k = 0; k < nz; k += N) for (let j = 0; j < ny; j += N) for (let i = 0; i < nx; i += N) { // whole blocks far from the surface need only one look
    const mid = f(lo[0] + (i + 1.5) * h, lo[1] + (j + 1.5) * h, lo[2] + (k + 1.5) * h), far = abs(mid) > h * 5.5;
    for (let c = k; c < min(nz, k + N); c++) for (let b = j; b < min(ny, j + N); b++) for (let a = i; a < min(nx, i + N); a++) V[at(a, b, c)] = far ? mid : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h);
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], E = [];
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  const c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { c[q] = V[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; }
    if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, s = 0; for (const [a, b] of E) if ((m >> a & 1) !== (m >> b & 1)) { const t = c[a] / (c[a] - c[b]); x += mixn(a & 1, b & 1, t); y += mixn(a >> 1 & 1, b >> 1 & 1, t); z += mixn(a >> 2, b >> 2, t); s++; }
    id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / s) * h, lo[1] + (j + y / s) * h, lo[2] + (k + z / s) * h);
  }
  const quad = (a, b, d, e, flip) => { if (min(a, b, d, e) < 0) return; if (flip) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = V[at(i, j, k)] < 0;
    if (v !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j - 1, k)], id[at(i, j, k)], !v);
    if (v !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], v);
    if (v !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i - 1, j, k)], id[at(i, j, k)], !v);
  }
  return { pos, idx };
}

// ---------------------------------------------------------------- the skeleton at rest: arms a little out, hands loosely closed
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, ARM = [5, 8], FORE = [6, 9], HAND = [7, 10], THIGH = [11, 14], SHIN = [12, 15], FOOT = [13, 16], TORSO = -1;
const S = [-1, 1], UP = .285, LOWER = .255, J = { hips: [0, .95, 0], spine: [0, 1.06, .01], chest: [0, 1.22, .012], neck: [0, 1.47, .022], head: [0, 1.56, .014] };
const reach = S.map(s => [s * .5, -.866, 0]), shoulder = S.map(s => [s * .166, 1.392, .006]), elbow = S.map((s, i) => add(shoulder[i], reach[i], UP)), wrist = S.map((s, i) => add(elbow[i], reach[i], LOWER));
const hip = S.map(s => [s * .09, .92, .002]), knee = S.map(s => [s * .1, .5, -.012]), ankle = S.map(s => [s * .106, .088, .022]), THUMB = [0, 0, -1], palm = S.map(s => [-s * .866, -.5, 0]);
const REST = []; REST[HIPS] = J.hips; REST[SPINE] = J.spine; REST[CHEST] = J.chest; REST[NECK] = J.neck; REST[HEAD] = J.head;
S.forEach((_, i) => { REST[ARM[i]] = shoulder[i]; REST[FORE[i]] = elbow[i]; REST[HAND[i]] = wrist[i]; REST[THIGH[i]] = hip[i]; REST[SHIN[i]] = knee[i]; REST[FOOT[i]] = ankle[i]; });
const THIGHL = hypot(...sub(knee[0], hip[0])), SHINL = hypot(...sub(ankle[0], knee[0]));

// ---------------------------------------------------------------- what a body is made of: lists of [shape, bone, how softly it melts in]
const both = f => S.flatMap((s, i) => f(s, i));
const JET = 0x17100d;
function parts(woman, head) {
  const w = woman ? 1 : 0, wide = 1 - w * .09, beard = head === 'pagri' ? 1 : head === 'cap' ? .55 : 0, out = [];
  const P = o => out.push({ ...o, key: `${o.head ? head : woman ? 'w' : 'm'}-${o.head ? out.length : o.lo}` }), H = (i, a, g, n) => add(add(add(wrist[i], reach[i], a), THUMB, g), palm[i], n);
  const sh = shoulder.map((p, i) => [p[0] * wide, p[1], p[2]]);

  // Head
  const skull = egg(0, 1.688, .014, .0765, .089, .098), eye = s => [s * .0315, 1.657, -.0745];
  const face = blend([[skull], [egg(0, 1.612, -.026, .057 - w * .004, .062, .068), 0, .05], [egg(0, 1.559, -.068, .024 - w * .005, .017, .02), 0, .045], ...both(s => [[egg(s * .046, 1.627, -.05, .024, .02, .026), 0, .03], [egg(s * .047, 1.575, -.02, .017 - w * .004, .022, .03), 0, .04]]),
    [cone([0, 1.668, -.087], [0, 1.631, -.108], .0085, .0125), 0, .016], ...both(s => [[egg(s * .0115, 1.627, -.0985, .0085, .0075, .01), 0, .01]]), [cone([-.04, 1.678 + w * .003, -.074], [.04, 1.678 + w * .003, -.074], .0135 - w * .003, .0135 - w * .003), 0, .02],
    [egg(0, 1.5985, -.0885, .0235, .0062, .0095), 0, .007], [egg(0, 1.5875, -.0868, .02, .0072 + w * .001, .0098), 0, .007], ...both(s => [[egg(s * .0785, 1.65, .014, .0085, .031, .0185), 0, .012]]), [cone([0, 1.44, .024], [0, 1.6, .016], .053 - w * .008, .049 - w * .006), 0, .03]], .02);
  const sockets = (x, y, z) => { const d = hypot(abs(x) - .0315, (y - 1.657) * 1.25, z + .098) - .0185, k = .016, f = face(x, y, z), h = max(k - abs(f + d), 0) / k; return max(f, -d) + h * h * k * .25; };
  const lids = (x, y, z) => { const a = abs(x) - .0315, e = abs(hypot(a, y - 1.657, z + .0745) - .0142) - .0017, slit = .0042 + w * .0008 - a * a * 15; return cut(cut(e, slit - abs(y - 1.6562 - a * .07), .0022), z + .066, .002); };
  P({ head: 1, f: sockets, on: [[cone([0, 1.42, .026], [0, 1.52, .02], .06, .05), NECK], [egg(0, 1.65, 0, .08, .11, .1), HEAD]], lo: [-.105, 1.4, -.135], hi: [.105, 1.79, .13], h: .0092, kind: 0, col: (x, y, z, c, o) => {
    c.set(o.skin); const lip = smooth(.012, .002, hypot(x * .42, (y - 1.593) * 1.0)) * (z < -.08 ? 1 : 0); c.lerp(o.lip, lip * .75);
    const jaw = smooth(1.612, 1.594, y + abs(x) * -.42) * smooth(.012, -.02, z) * smooth(1.52, 1.545, y), lipHair = smooth(.012, .007, abs(y - 1.6105 + abs(x) * .16)) * smooth(.036, .026, abs(x)) * (z < -.07 ? 1 : 0); if (beard) c.lerp(o.hair, max(lipHair * .95, jaw * (1 - lip) * (beard > .9 ? .93 : .32)));
    c.offsetHSL(0, 0, -.018 * smooth(.02, .008, hypot(abs(x) - .0315, y - 1.648)) * (z < -.06 ? 1 : 0));
  } });
  P({ head: 1, f: lids, on: [[egg(0, 1.65, 0, .1, .1, .1), HEAD]], lo: [-.05, 1.639, -.093], hi: [.05, 1.675, -.064], soft: 1, h: .0028, kind: 0, fine: 1, col: (x, y, z, c, o) => { c.set(o.skin).multiplyScalar(.9); if (z < -.08) c.lerp(o.hair, .75 * smooth(.0062, .0042, abs(y - 1.6562 - (abs(x) - .0315) * .07)) * (y > 1.656 ? 1 : .35)); } });
  if (beard > .9) P({ f: (x, y, z) => cut(face(x, y, z) - .0052 - .0018 * sin(y * 420 + x * 260), max(y - mixn(1.6 + abs(x) * .28, 1.648, smooth(-.045, -.006, z)), .0145 - hypot(x * .62, (y - 1.5925) * 1.15), 1.532 - y, z - .006 + (y - 1.6) * .25), .007), on: [[egg(0, 1.6, 0, .1, .1, .1), HEAD]], lo: [-.09, 1.52, -.12], hi: [.09, 1.67, .03], h: .009, kind: 2, col: (x, y, z, c, o) => c.set(o.hair) });

  // Hair and what is worn over it
  const line = z => z < -.03 ? 1.737 + (z + .03) * .1 : z < .002 ? mixn(1.737, 1.668, (z + .03) / .032) : z < .035 ? mixn(1.668, 1.6, (z - .002) / .033) : 1.6 - (z - .035) * .35;
  const scalp = (thick, lift) => (x, y, z) => { const d = skull(x, y, z) - thick - .0016 * sin(x * 230 + z * 60 + sin(y * 45) * 2), c = line(z) - lift - y, k = .012, h = max(k - abs(d - c), 0) / k; return max(d, c) + h * h * k * .25; };
  const hair = (f, lo = [-.115, 1.55, -.12], hi = [.115, 1.83, .19], h = .0105) => P({ head: 1, f, on: [[egg(0, 1.7, 0, .1, .1, .1), HEAD]], lo, hi, h, kind: 2, col: (x, y, z, c, o) => c.set(o.hair) });
  if (head === 'hair') hair((x, y, z) => melt(scalp(.0145, 0)(x, y, z), melt(egg(.018, 1.766, -.052, .062, .022, .042)(x, y, z), egg(-.03, 1.768, -.02, .05, .024, .06)(x, y, z), .02) - .002 * sin(x * 260 + z * 90), .02));
  if (head === 'cap' || head === 'pagri') hair(scalp(.007, 0));
  if (head === 'bun') {
    hair((x, y, z) => melt(scalp(.0095, -.004)(x, y, z) + max(0, .0055 - abs(x) * .7) * (y > 1.7 ? 1 : 0), egg(0, 1.69, .127, .043, .04, .036)(x, y, z) - .0018 * sin(hypot(x, y - 1.69) * 420), .014));
    P({ head: 1, f: (x, y, z) => hypot(hypot(x, y - 1.69) - .041, z - .108) - .0115 - .003 * sin(Math.atan2(y - 1.69, x) * 11), on: [[egg(0, 1.7, 0, .1, .1, .1), HEAD]], lo: [-.07, 1.625, .08], hi: [.07, 1.755, .14], h: .0095, kind: 1, col: (x, y, z, c, o) => c.set(o.trim) });
  }
  if (head === 'cap') P({ f: (x, y, z) => { const dome = cut(skull(x, y - .004, z) - .0175, 1.716 - z * .16 - y, .008), brim = cut(abs(y - 1.716 + x * x * 2.6 + (z + .08) * -.12) - .0062, max(hypot(x * .92, (z + .1) * .95) - .08, z + .062), .008); return melt(dome, brim, .01); }, on: [[egg(0, 1.7, 0, .1, .1, .1), HEAD]], lo: [-.11, 1.67, -.2], hi: [.11, 1.82, .13], soft: 1, h: .0095, kind: 1, col: (x, y, z, c, o) => { c.set(o.trim); if (z < -.1) c.multiplyScalar(.82); if (hypot(x, y - 1.757) < .017 && z < -.05) c.set(o.shirt); } });
  if (head === 'pagri') P({ f: (x, y, z) => { const wrap = y + abs(x) * (z < 0 ? .62 : .1) + z * -.12, d = blend([[egg(0, 1.753, .014, .108, .062, .12)], [egg(0, 1.795, .02, .083, .05, .09), 0, .04]], .02)(x, y, z) + .006 * abs(sin(wrap * 74)); return min(cut(d, 1.716 + abs(x) * (z < 0 ? -.16 : 0) - y, .012), cone([.012, 1.73, .12], [.03, 1.5, .185], .017, .024)(x, y, z) + abs(sin(x * 200)) * .003); }, on: [[egg(0, 1.74, 0, .1, .1, .1), HEAD]], lo: [-.135, 1.46, -.13], hi: [.135, 1.85, .225], h: .0115, kind: 1, col: (x, y, z, c, o) => { c.set(o.trim); c.multiplyScalar(.86 + .14 * abs(sin((y + abs(x) * (z < 0 ? .62 : .1) - z * .12) * 74))); } });

  // Shirt, with sleeves to the elbow and creases where it bends
  const torso = [[egg(0, 1.285, .002, .158 * wide, .165, .105), TORSO], [cone([-.1 * wide, 1.388, .012], [.1 * wide, 1.388, .012], .053, .053), TORSO, .07], [egg(0, 1.1, .004, .137 - w * .014, .15, .1 - w * .004), TORSO, .08], [egg(0, .965, .008, .166 + w * .006, .078, .127), TORSO, .06], ...both(s => [[cone([s * .03, 1.487, .022], [s * .135 * wide, 1.402, .01], .029, .036), TORSO, .05], w ? [egg(s * .058, 1.295, -.082, .052, .05, .042), TORSO, .04] : [egg(s * .068, 1.325, -.07, .066, .05, .036), TORSO, .04]])];
  const sleeve = both((s, i) => [[cone(sh[i], add(sh[i], reach[i], UP * .84), .049 - w * .004, .0495 - w * .005), ARM[i], .05]]), tors = blend(torso, .06), cloth = blend([...torso, ...sleeve], .06);
  const crease = (x, y, z) => .0042 * sin(47 * y + 11 * x * (z > 0 ? 1 : -1) + 2.4 * sin(17 * x + 13 * z)) * (smooth(1.24, 1.12, y) * smooth(.95, 1.02, y) * .9 + smooth(.2, .235, abs(x)) * .8) + .0025 * sin(90 * x) * smooth(1.0, .95, y);
  P({ f: (x, y, z) => { const a = abs(x), i = x < 0 ? 0 : 1, along = (a - abs(sh[i][0])) * .5 + (1.392 - y) * .866; let d = cut(cloth(x, y, z) + crease(x, y, z), .918 + .01 * cos(x * 18) - y, .016); if (a > .2) d = cut(d, along - UP * .82, .016); return y > 1.47 ? max(d, .057 - hypot(x, (z - .022) * 1.05)) : d; }, on: [...torso, ...sleeve], lo: [-.4, .88, -.17], hi: [.4, 1.53, .17], h: .0195, kind: 1, col: (x, y, z, c, o) => { c.set(o.shirt); const a = abs(x), along = (a - .164) * .5 + (1.392 - y) * .866; if (a > .2 && along > UP * .72 || y < .94) c.multiplyScalar(.86); if (a < .011 && z < 0) c.multiplyScalar(.88); } });
  P({ f: (x, y, z) => { const r = hypot(x, (z - .02) * 1.02); return cut(cut(abs(r - .0675 - (y - 1.48) * -.25) - .006, abs(y - 1.4865 - (z - .02) * .3) - .021, .008), z < -.03 ? .01 - abs(x) + (y - 1.465) * -.2 : -1, .008); }, on: [[egg(0, 1.47, 0, .1, .1, .1), CHEST]], lo: [-.1, 1.42, -.08], hi: [.1, 1.55, .12], soft: 2, h: .008, kind: 1, col: (x, y, z, c, o) => { c.set(o.shirt); c.multiplyScalar(1.1); } });

  // Trousers
  const legs = [[egg(0, .945, .008, .15 + w * .008, .085, .112), HIPS], ...both((s, i) => [[egg(s * .068, .895, .052, .074, .082, .068), HIPS, .05], [cone([s * .088, .89, .002], knee[i], .086 + w * .002, .062), THIGH[i], .035], [cone(knee[i], [s * .106, .12, .02], .06, .05), SHIN[i], .03], [egg(s * .103, .35, .03, .05, .11, .05), SHIN[i], .04]])];
  const trousers = blend(legs, .04);
  P({ f: (x, y, z) => cut(trousers(x, y, z) + .0042 * sin(74 * y + 3 * sin(26 * x + 19 * z)) * (smooth(.07, .02, abs(y - .47)) + smooth(.26, .13, y) * 1.25 + smooth(.8, .88, y) * .5), .085 - y, .012), on: legs, lo: [-.21, .06, -.15], hi: [.21, 1.03, .17], h: .0205, kind: 1, col: (x, y, z, c, o) => { c.set(o.pants).multiplyScalar(1.3); if (y < .108) c.multiplyScalar(.78); const a = abs(x); if (abs(a - .165 + (y - .9) * -.09) < .012 && abs(z) < .02) c.multiplyScalar(.86); } });

  // Shoes
  both((s, i) => { const L = [[cone([s * .106, .16, .024], [s * .107, .07, .028], .047, .043), FOOT[i]], [egg(s * .108, .042, .044, .041, .05, .053), FOOT[i], .03], [egg(s * .111, .04, -.04, .043, .043, .08), FOOT[i], .04], [egg(s * .115, .03, -.115, .047, .035, .062), FOOT[i], .035]], shoe = blend(L, .03);
    P({ f: (x, y, z) => max(shoe(x, y, z) - (y < .02 ? .005 : 0), .001 - y, y - .125), on: L, lo: [s * .11 - .065, -.012, -.195], hi: [s * .11 + .065, .15, .115], h: .0115, kind: 3, col: (x, y, z, c, o) => { c.set(y < .021 ? 0xd9d2c4 : o.shoe); if (y > .05 && y < .1 && z < -.02 && z > -.1 && abs(x - s * .111) < .02 && sin(z * 330) > .55) c.set(0xd9d2c4); } }); return []; });

  // Bare forearms and hands. The fingers curl round whatever is held.
  both((s, i) => {
    const thin = 1 - w * .13, L = [[cone(add(sh[i], reach[i], UP * .74), elbow[i], .039 * thin, .039 * thin), ARM[i]], [cone(elbow[i], wrist[i], .041 * thin, .026 * thin), FORE[i], .02], [cone(add(elbow[i], reach[i], .03), add(elbow[i], reach[i], .11), .043 * thin, .036 * thin), FORE[i], .03]], F = [[cone(H(i, 0, 0, 0), H(i, .03, 0, .002), .025 * thin, .026 * thin), HAND[i], .02]];
    [.03, .0105, -.0095, -.028].forEach((g, k) => { const l = [.95, 1.05, 1, .82][k], a = H(i, .088 - k * .003, g, 0), b = add(add(a, reach[i], .024 * l), palm[i], .031 * l), c = add(add(b, reach[i], -.017 * l), palm[i], .021 * l), d = add(add(c, reach[i], -.021 * l), palm[i], -.004 * l); F.push([cone(H(i, .02, g * .6, 0), a, .0155, .0122 * thin), HAND[i], .011], [cone(a, b, .0112 * thin, .0098 * thin), HAND[i], .004], [cone(b, c, .0098 * thin, .009 * thin), HAND[i], .003], [cone(c, d, .009 * thin, .008 * thin), HAND[i], .003]); });
    const t1 = H(i, .02, .02, .008), t2 = H(i, .056, .043, .02), t3 = H(i, .078, .034, .046); F.push([cone(t1, t2, .018, .0132 * thin), HAND[i], .014], [cone(t2, t3, .0122 * thin, .0095 * thin), HAND[i], .005]);
    const col = (x, y, z, c, o) => c.set(o.skin), g = H(i, .06, 0, .02);
    P({ f: blend(L, .02), on: [...L, F[0]], lo: [min(sh[i][0], wrist[i][0]) - .06, 1.0 - .1, -.06], hi: [max(sh[i][0], wrist[i][0]) + .06, 1.33, .07], h: .0125, kind: 0, col });
    P({ f: blend(F, .008), on: [...F, [cone(elbow[i], wrist[i], .041, .026), FORE[i]]], lo: add(g, [-.105, -.1, -.085]), hi: add(g, [.105, .1, .07]), h: .0074, kind: 0, col });
    if (s < 0) P({ f: (x, y, z) => { const p = sub([x, y, z], add(wrist[i], reach[i], -.022)), a = dot(p, reach[i]), r = hypot(dot(p, palm[i]), dot(p, THUMB)); return hypot(max(abs(r - .032) - .002, 0), max(abs(a) - .008, 0)) - .0025; }, on: [[cone(elbow[i], wrist[i], .04, .03), FORE[i]]], lo: add(wrist[i], [-.05, -.04, -.045]), hi: add(wrist[i], [.06, .06, .045]), h: .0085, kind: 3, col: (x, y, z, c, o) => c.set(o.trim) });
    return [];
  });

  // Backpack: bag, pocket, flap and bedroll, with straps that follow the chest
  const bag = [[egg(0, 1.24, .15, .3, .3, .3), CHEST]], R = (f, lo, hi, h, col) => P({ f, on: bag, lo, hi, h, kind: 3, col });
  R(blend([[block(0, 1.235, .172, .122, .168, .062, .04)], [block(0, 1.165, .238, .088, .07, .026, .02), 0, .004], ...both(s => [[block(s * .125, 1.15, .175, .022, .062, .04, .018), 0, .004]])], .01), [-.17, 1.04, .08], [.17, 1.43, .29], .023, (x, y, z, c) => { c.set(0x6b5a3c); if (abs(y - 1.225) < .012 && z > .2) c.multiplyScalar(.7); });
  R(block(0, 1.385, .178, .129, .038, .072, .03), [-.15, 1.33, .08], [.15, 1.45, .28], .02, (x, y, z, c) => c.set(0x4e4029));
  R((x, y, z) => cone([-.118, 1.455, .185], [.118, 1.455, .185], .043, .043)(x, y, z) + (abs(abs(x) - .07) < .011 ? .006 : 0), [-.18, 1.39, .12], [.18, 1.52, .25], .0135, (x, y, z, c, o) => { c.set(o.trim); if (abs(abs(x) - .07) < .013) c.set(0x3a2e20); });
  P({ f: (x, y, z) => { const u = abs(x) - .094 * wide - smooth(1.27, 1.07, y) * .065 + smooth(1.38, 1.45, y) * .01; return cut(cut(tors(x, y, z) - .0115, abs(u) - .021, .009), max(1.075 - y, z - .075), .009); }, on: torso, lo: [-.18, 1.05, -.16], hi: [.18, 1.54, .1], soft: 2, h: .012, kind: 3, col: (x, y, z, c) => { c.set(0x54452c); if (abs(y - 1.28) < .012) c.set(0xa89b7a); } });
  return { list: out, extras: extras(woman, tors, eye) };
}
// Small hard things made of plain shapes: eyes, brows, buttons. [geometry maker, colour, place, turn, stretch, bone, kind]
function extras(woman, tors, eye) {
  const L = [], ball = (T, r, d = 2) => new T.IcosahedronGeometry(r, d);
  for (const s of S) {
    const [x, y, z] = eye(s);
    L.push([T => ball(T, .0128), 0xe9e2d8, [x, y, z], [0, 0, 0], [1, 1, 1], HEAD, 4], [T => ball(T, .0071), 0x2c1709, [x - s * .0004, y - .0002, z - .0072], [0, 0, 0], [1, 1, .9], HEAD, 4]);
    const a = [s * .0155, 1.683, -.0945], b = [s * .033, 1.6862, -.0893], c = [s * .049, 1.679, -.074], r = woman ? .0024 : .0036; L.push([T => rod(T, a, b, r), 'hair', null, null, null, HEAD, 2], [T => rod(T, b, c, r * .9), 'hair', null, null, null, HEAD, 2]);
  }
  for (const y of [1.42, 1.34, 1.26, 1.18, 1.1, 1.02]) { let z = -.05; while (z > -.2 && tors(0, y, z) < 0) z -= .002; L.push([T => ball(T, .0072, 1), 'trim', [0, y, z - .0045], [0, 0, 0], [1, 1, .5], y > 1.2 ? CHEST : y > 1.06 ? SPINE : HIPS, 3]); }
  return L;
}
function rod(T, a, b, r) { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CapsuleGeometry(r, d.length(), 2, 6); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); const m = A.add(B).multiplyScalar(.5); return g.translate(m.x, m.y, m.z); }

/** One piece of a body with everything but its paint: where, which way it faces, which bones move it, how much light reaches it. */
function piece(p, h, solidAt) {
  const m = skin(p.f, p.lo.map(v => v - h), p.hi.map(v => v + h), h), n = m.pos.length / 3, e = min(h * .5, .006), out = { n, idx: m.idx, kind: p.kind, pos: m.pos, nor: [], bi: [], bw: [], shade: [] };
  for (let pass = 0; pass < (p.soft ?? 0); pass++) { // thin bands have edges finer than the cells: even them out
    const sum = new Float64Array(n * 4), P = m.pos; for (let i = 0; i < m.idx.length; i += 3) for (let a = 0; a < 3; a++) { const u = m.idx[i + a], v = m.idx[i + (a + 1) % 3]; for (let c = 0; c < 3; c++) { sum[u * 4 + c] += P[v * 3 + c]; sum[v * 4 + c] += P[u * 3 + c]; } sum[u * 4 + 3]++; sum[v * 4 + 3]++; }
    for (let i = 0; i < n; i++) if (sum[i * 4 + 3]) for (let c = 0; c < 3; c++) P[i * 3 + c] += (sum[i * 4 + c] / sum[i * 4 + 3] - P[i * 3 + c]) * .6;
  }
  for (let i = 0; i < n; i++) {
    let x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], gx, gy, gz;
    for (let k = 0; k < 2; k++) { // onto the surface itself, then its direction
      gx = p.f(x + e, y, z) - p.f(x - e, y, z); gy = p.f(x, y + e, z) - p.f(x, y - e, z); gz = p.f(x, y, z + e) - p.f(x, y, z - e); const l = hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (!k && !p.soft) { const d = clamp(p.f(x, y, z) / max(.35, l / (2 * e)), -h * .5, h * .5); x -= gx * d; y -= gy * d; z -= gz * d; }
    }
    m.pos[i * 3] = x; m.pos[i * 3 + 1] = y; m.pos[i * 3 + 2] = z; out.nor.push(gx, gy, gz);
    const w = new Map(), ds = p.on.map(([f, b]) => [f(x, y, z), b]), best = min(...ds.map(d => d[0])), put = (b, v) => w.set(b, max(w.get(b) ?? 0, v));
    for (const [d, b] of ds) { const v = Math.exp((best - d) / .016); if (b !== TORSO) { put(b, v); continue; } const up = smooth(1.12, 1.3, y), down = 1 - smooth(.95, 1.09, y); if (down > 0) put(HIPS, down * v); if (up > 0) put(CHEST, up * v); put(SPINE, (1 - up - down) * v); }
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0); for (let k = 0; k < 4; k++) { out.bi.push(top[k]?.[0] ?? 0); out.bw.push((top[k]?.[1] ?? 0) / sum); }
    let o = 1; for (const q of [.018, .05]) o -= max(0, q - solidAt(x + gx * q, y + gy * q, z + gz * q)) / q * .34; out.shade.push(clamp(o, .35, 1));
  }
  return out;
}
const PIECES = new Map(), BODIES = new Map();
/** Builds a body a piece at a time, so that it can be spread out. Yields between pieces; returns a painter that colours it for an outfit. */
function* build(T, head, coarse) {
  const key = head + coarse; if (BODIES.has(key)) return BODIES.get(key);
  const woman = head === 'bun', { list, extras: bits } = parts(woman, head), done = [], pos = [], nor = [], kind = [], bi = [], bw = [], idx = [], paint = [], shade = [], push = (a, b) => { for (const v of b) a.push(v); };
  const solidAt = (x, y, z) => { let d = .1; for (const { f, lo, hi } of list) if (x > lo[0] - .02 && y > lo[1] - .02 && z > lo[2] - .02 && x < hi[0] + .02 && y < hi[1] + .02 && z < hi[2] + .02) { const v = f(x, y, z); if (v < d) d = v; } return d; };
  for (const p of list) {
    if (p.fine && coarse > 1.8) continue; // too small to see from afar
    const k = p.key + '-' + coarse; if (!PIECES.has(k)) { PIECES.set(k, piece(p, p.h * (p.fine ? min(coarse, 1.3) : coarse), solidAt)); yield; } done.push([p, PIECES.get(k)]);
  }
  for (const [p, m] of done) { const base = pos.length / 3; push(pos, m.pos); push(nor, m.nor); push(bi, m.bi); push(bw, m.bw); push(shade, m.shade); for (const i of m.idx) idx.push(base + i); for (let i = 0; i < m.n; i++) { kind.push(m.kind); paint.push(p.col); } }
  const E = new T.Euler(), Q = new T.Quaternion();
  for (const [make, c, at, turn, stretch, bone, k] of coarse > 2.3 ? [] : bits) {
    const g = make(T); if (at) g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...at), Q.setFromEuler(E.set(...turn)), new T.Vector3(...stretch)));
    const base = pos.length / 3, a = g.attributes.position, n = g.attributes.normal, col = (x, y, z, C, o) => C.set(typeof c === 'string' ? o[c] : c); for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); const l = hypot(n.getX(i), n.getY(i), n.getZ(i)) || 1; nor.push(n.getX(i) / l, n.getY(i) / l, n.getZ(i) / l); kind.push(k); bi.push(bone, 0, 0, 0); bw.push(1, 0, 0, 0); shade.push(k === 4 ? .8 : 1); paint.push(col); }
    if (g.index) for (const i of g.index.array) idx.push(base + i); else for (let i = 0; i < a.count; i++) idx.push(base + i);
  }
  const A = (v, n) => new T.Float32BufferAttribute(v, n), shared = { position: A(pos, 3), normal: A(nor, 3), kind: A(kind, 1), skinIndex: new T.Uint16BufferAttribute(bi, 4), skinWeight: A(bw, 4) }, index = new T.Uint32BufferAttribute(idx, 1), around = new T.Sphere(new T.Vector3(0, 1, 0), 1.7);
  const painter = o => {
    const g = new T.BufferGeometry(), col = new Float32Array(pos.length), C = new T.Color(); for (const k in shared) g.setAttribute(k, shared[k]); g.setIndex(index); g.boundingSphere = around;
    for (let i = 0; i < paint.length; i++) { paint[i](pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], C, o); col[i * 3] = C.r * shade[i]; col[i * 3 + 1] = C.g * shade[i]; col[i * 3 + 2] = C.b * shade[i]; }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); return g;
  };
  BODIES.set(key, painter); return painter;
}
const all = it => { let v; do v = it.next(); while (!v.done); return v.value; };

// ---------------------------------------------------------------- people on the island
const SKINS = [0xc0825a, 0xd2946a, 0x9f6844, 0xdda47a], SHOES = [0x3b2a20, 0x24272c, 0x5a3b25, 0x2f3a33];
const FOREGRIP = { chidiya: [-.012, -.055, -.004], makkhi: [0, .0, -.33], toofan: [0, .012, -.42], dhamaka: [0, .0, -.44], garud: [0, .01, -.4] }, HOLD = { chidiya: -.47, makkhi: -.33, toofan: -.3, dhamaka: -.31, garud: -.32 }, TILT = { chidiya: .25, makkhi: .3, toofan: .3, dhamaka: .1, garud: .3 };

export function createPeople({ THREE: T, scene, camera, world, low, gunGeo, solid, chuteOf }) {
  const V = T.Vector3, Q = T.Quaternion, M = new T.Matrix4(), AX = new V(1, 0, 0), AY = new V(0, 1, 0), AZ = new V(0, 0, 1);
  // Cloth gets a weave, skin some life, hair strands. All drawn from the place on the resting body, so nothing swims.
  const material = low ? new T.MeshLambertMaterial({ vertexColors: true }) : new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind;varying float vKind;varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind=kind;vRest=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vKind;varying vec3 vRest;
      float h31(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float n31(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float near=1.-smoothstep(2.5,7.,length(vViewPosition)),k0=1.-step(.5,vKind),k1=step(.5,vKind)*step(vKind,1.5),k2=step(1.5,vKind)*step(vKind,2.5);
      float weave=(sin(vRest.x*900.)*sin(vRest.y*900.)+sin(vRest.z*900.)*.5)*.032*near;
      diffuseColor.rgb*=1.+k1*(weave+(n31(vRest*26.)-.5)*.16)+k0*((n31(vRest*70.)-.5)*.1)+k2*((n31(vRest*vec3(330.,60.,190.))-.5)*.7);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vKind<.5?.62:vKind<1.5?.95:vKind<2.5?.58:vKind<3.5?.72:.12;');
  };
  const looks = new Map(), LEVEL = low ? [1.5, 2.6] : [1, 1.6, 2.7], NEARBY = low ? [8] : [7, 24];
  const look = (outfit, tone, lod) => `${outfit}-${tone}-${lod}`, make1 = (outfit, tone, lod, painter) => { const o = OUTFITS[outfit], skinC = new T.Color(SKINS[tone]), g = painter({ shirt: o.shirt, pants: o.pants, trim: o.trim, shoe: SHOES[outfit % 4], hair: new T.Color(JET), skin: skinC, lip: skinC.clone().lerp(new T.Color(o.head === 'bun' ? 0xa8323a : 0x7a3a34), .6) }); looks.set(look(outfit, tone, lod), g); return g; };
  const shape = (outfit, tone, lod) => looks.get(look(outfit, tone, lod)) ?? make1(outfit, tone, lod, all(build(T, OUTFITS[outfit].head, LEVEL[lod])));
  // Make the bodies while nothing else is going on, a few milliseconds at a time, the plainest first.
  const jobs = [...LEVEL.keys()].reverse().flatMap(l => [...new Set(OUTFITS.map(o => o.head))].map(h => [h, LEVEL[l]])); let job = null;
  const idle = window.requestIdleCallback ?? (f => setTimeout(f, 30)), warm = () => { const t = performance.now(); while (performance.now() - t < 6) { job ??= jobs.length ? build(T, ...jobs.shift()) : null; if (!job) return; if (job.next().done) job = null; } idle(warm, { timeout: 200 }); };
  // Turns that take a bone from rest to pointing along dir, bending towards pole.
  const X = new V(), Y = new V(), Z = new V(), frameOf = (out, d, p) => { X.copy(d).normalize(); Z.copy(p).addScaledVector(X, -p.dot(X)); if (Z.lengthSq() < 1e-8) Z.set(X.y, X.z, X.x).addScaledVector(X, -(X.y * X.x + X.z * X.y + X.x * X.z)); Z.normalize(); Y.crossVectors(Z, X); return out.setFromRotationMatrix(M.makeBasis(X, Y, Z)); };
  const back = (d, p) => frameOf(new Q(), new V(...d), new V(...p)).invert(), R = {
    thigh: S.map((_, i) => back(sub(knee[i], hip[i]), [0, 0, -1])), shin: S.map((_, i) => back(sub(ankle[i], knee[i]), [0, 0, -1])), arm: reach.map(r => back(r, [0, 0, 1])), hand: S.map((s, i) => back(reach[i], palm[i])),
  }, rest = REST.map(p => new V(...p)), reachV = reach.map(r => new V(...r)), palmV = palm.map(p => new V(...p)), GRIP = S.map((_, i) => new V().addScaledVector(reachV[i], .074).addScaledVector(palmV[i], .03));
  const gap = (a, b) => new V().subVectors(rest[b], rest[a]), G = { spine: gap(HIPS, SPINE), chest: gap(SPINE, CHEST), neck: gap(CHEST, NECK), head: gap(NECK, HEAD), arm: S.map((_, i) => gap(CHEST, ARM[i])), leg: S.map((_, i) => gap(HIPS, THIGH[i])) };
  const t0 = new V(), t1 = new V(), t2 = new V(), t3 = new V(), t4 = new V(), q0 = new Q(), q1 = new Q(), q2 = new Q();
  /** The middle joint for a two part limb from a towards goal. Moves goal in when it is out of reach. */
  function bend(out, a, goal, l1, l2, pole) {
    t0.subVectors(goal, a); let d = t0.length() || 1e-4; t0.divideScalar(d); const D = clamp(d, abs(l1 - l2) + .06, (l1 + l2) * .998); if (D !== d) goal.copy(a).addScaledVector(t0, D);
    const c = (l1 * l1 + D * D - l2 * l2) / (2 * D); t1.copy(pole).addScaledVector(t0, -pole.dot(t0)).normalize(); return out.copy(a).addScaledVector(t0, c).addScaledVector(t1, sqrt(max(0, l1 * l1 - c * c)));
  }
  const turn = (out, x, y, z) => out.setFromAxisAngle(AY, y).multiply(q0.setFromAxisAngle(AX, x)).multiply(q0.setFromAxisAngle(AZ, z));

  function make(id, outfit) {
    outfit %= OUTFITS.length; const tone = id % 4, root = new T.Group(), bones = REST.map(p => { const b = new T.Bone(); b.position.set(...p); return b; }), body = new T.SkinnedMesh(shape(outfit, tone, 0), material);
    root.add(body, ...bones); root.updateMatrixWorld(true); body.bind(new T.Skeleton(bones), new T.Matrix4()); body.castShadow = body.receiveShadow = true; body.boundingSphere = new T.Sphere(new V(0, 1, 0), 1.7);
    const gun = new T.Mesh(gunGeo('chidiya'), solid); gun.castShadow = gun.receiveShadow = true; root.add(gun); const chute = chuteOf(outfit); chute.visible = false; root.add(chute); scene.add(root);
    const P = bones.map(b => b.position), B = bones.map(b => b.quaternion), oldP = P.map(p => p.clone()), oldQ = B.map(q => q.clone()), rig = new Rig(), feetY = [0, 0], gait = [{}, {}], goal = [new V(), new V()], footQ = [new Q(), new Q()], hold = new V(), holdQ = new Q(), poleV = new V(), u1 = new V(), u2 = new V();
    const facing = new Spring(), nod = new Spring(), low1 = new Spring(), aim1 = new Spring(), run1 = new Spring(), load1 = new Spring(), arm1 = new Spring(), long1 = new Spring(), way = new Spring(1), sx = new Spring(), sz = new Spring(), sink = new Spring(), foot = [new Spring(), new Spring()];
    let phase = id % 7, gid = '', kindWas = '', mix = 0, whole = true, punch = 0, open = 0, sf = 0, ss = 0, land = 0, airT = 0, climbT = 0, seen = -9, dirn = 1;
    const freeze = all => { whole = all || (mix > 0 && whole); mix = 1; P.forEach((p, i) => { oldP[i].copy(p); oldQ[i].copy(B[i]); }); }; // blend from the pose on screen, all of it or only the arms
    const leg = (i, goalV, pole, fq) => { bend(P[SHIN[i]], P[THIGH[i]], goalV, THIGHL, SHINL, pole); P[FOOT[i]].copy(goalV); frameOf(B[THIGH[i]], u1.subVectors(P[SHIN[i]], P[THIGH[i]]), pole).multiply(R.thigh[i]); frameOf(B[SHIN[i]], u1.subVectors(goalV, P[SHIN[i]]), pole).multiply(R.shin[i]); B[FOOT[i]].copy(fq); };
    const arm = (i, W, pole, hq) => { // the wrist goes to W; hq is how the hand is turned, or nothing to hang from the forearm
      bend(P[FORE[i]], P[ARM[i]], W, UP, LOWER, pole); P[HAND[i]].copy(W); poleV.copy(t1); frameOf(B[ARM[i]], u1.subVectors(P[FORE[i]], P[ARM[i]]), poleV).multiply(R.arm[i]); frameOf(B[FORE[i]], u1.subVectors(W, P[FORE[i]]), poleV).multiply(R.arm[i]);
      if (!hq) return B[HAND[i]].copy(B[FORE[i]]); B[HAND[i]].copy(hq); q1.copy(B[FORE[i]]).invert().multiply(hq); let a = 2 * Math.atan2(q1.x * reachV[i].x + q1.y * reachV[i].y + q1.z * reachV[i].z, q1.w); a = Math.atan2(sin(a), cos(a)); B[FORE[i]].multiply(q2.setFromAxisAngle(reachV[i], a * .6)); // share the twist along the forearm
    };
    const grip = (i, at, along, thumb, out) => { // a hand closed round a bar at a point: along is wrist to knuckles, thumb is the bar
      X.copy(along).addScaledVector(thumb, -along.dot(thumb)).normalize(); u2.crossVectors(X, thumb); if (i) u2.negate(); const h = frameOf(new Q(), X.clone(), u2).multiply(R.hand[i]); return [out.copy(at).sub(t4.copy(GRIP[i]).applyQuaternion(h)), h];
    };
    const swing = (i, a, b, outw) => { const s = S[i]; t2.set(s * outw, -cos(a), -sin(a)).applyQuaternion(B[CHEST]).normalize(); t3.set(-s * .12, -cos(a + b), -sin(a + b)).applyQuaternion(B[CHEST]).normalize(); hold.copy(P[ARM[i]]).addScaledVector(t2, UP).addScaledVector(t3, LOWER); arm(i, hold, u2.set(s * .25, -.1, 1).applyQuaternion(B[CHEST]), null); };
    return {
      root, get phase() { return phase; }, punch() { punch = 1; }, muzzle: out => gun.localToWorld(out.set(0, .06, gid === 'garud' ? -1.2 : gid === 'chidiya' ? -.3 : -.85)),
      dispose() { scene.remove(root); body.skeleton.dispose(); },
      pose(dt, e) { // e: x y z yaw pitch crouch mode gun(id or '') speed fwd side ground aim healing reload climb, own: the person playing
        const now = performance.now() / 1000, dx = e.x - camera.position.x, dz = e.z - camera.position.z, away = hypot(dx, dz), near = away < (low ? 22 : 45), ease = k => 1 - Math.exp(-k * dt), walkMode = e.mode === MODE.GROUND;
        const g = shape(outfit, tone, (far => { let l = NEARBY.findIndex(d => far < d); return l < 0 ? NEARBY.length : l; })(away * camera.fov / 65)); if (body.geometry !== g) body.geometry = g;
        const y = near ? rig.feet(world, e, walkMode && !e.climb, dt) : (rig.reset(), e.y), fresh = now - seen > .5; seen = now;
        // Others can turn round between two pictures: the body follows with some weight. The person playing turns with the mouse.
        if (fresh) { mix = 0; kindWas = ''; facing.set(e.yaw); nod.set(e.pitch); foot.forEach(f => f.set(y)); sink.set(0); sf = ss = 0; sx.set(0); sz.set(0); } else if (e.own) { facing.set(e.yaw); nod.set(e.pitch); }
        const w = e.aim ? 18 : 12, yaw = facing.turn(e.yaw, w, dt), pitch = nod.to(e.pitch, w, dt), off = yaw - e.yaw, co = cos(off), si = sin(off), fwd = e.fwd * co - (e.side ?? 0) * si, side = e.fwd * si + (e.side ?? 0) * co;
        root.position.set(e.x, y, e.z); root.rotation.y = yaw;
        const kindNow = e.climb ? 'climb' : e.mode === MODE.FALL ? 'fall' : e.mode === MODE.CHUTE ? 'chute' : e.ground ? 'walk' : airT > .09 ? 'air' : 'walk'; airT = walkMode && !e.ground ? airT + dt : 0;
        if (kindNow !== kindWas) { if (kindNow === 'walk' && kindWas) land = kindWas === 'climb' ? .3 : 1; if (kindNow === 'climb') climbT = 0; if (kindWas) freeze(true); kindWas = kindNow; }
        sf += (fwd - sf) * ease(11); ss += (side - ss) * ease(11); const sp = hypot(sf, ss), ground = kindNow === 'walk', go = ground ? smooth(.15, 1.1, sp) : 0, run = clamp((sp - 2.6) / 4, 0, 1);
        const g2 = e.healing || !walkMode || e.climb ? '' : e.gun; if (g2 !== gid) { gid = g2; if (gid) gun.geometry = gunGeo(gid); if (!fresh) freeze(false); } gun.visible = !!gid;
        const crouch = low1.to(e.crouch && !e.climb ? 1 : 0, 15, dt), aim = aim1.to(e.aim ? 1 : 0, 20, dt), sprint = run1.to(sf > 5.4 && !e.aim ? 1 : 0, 13, dt), rl = load1.to(e.reload ? 1 : 0, 14, dt);
        if (sf < -.6) dirn = -1; else if (sf > -.2) dirn = 1; const ahead = way.to(dirn, 13, dt); // 1 going forwards, -1 backwards
        punch = max(0, punch - dt * 3.6); land = max(0, land - dt * 4);
        const cycle = .92 + .5 * sp, duty = clamp(.95 / cycle, .24, .62); phase += dt * 2 * PI * sp / cycle; const step = phase / (2 * PI), breathe = sin(now * 1.7 + id), c1 = cos(phase), armed = arm1.to(gid ? 1 : 0, 14, dt), long = long1.to(gid && gid !== 'chidiya' ? 1 : 0, 14, dt);

        // One stride: a foot stays put on the ground while the body goes over it, then swings through. It leaves and lands with
        // much of the speed of the ground, or it would seem to stop and start.
        const m = sp > .05 ? go / sp : 0, toX = sx.to(ss * m, 17, dt), toZ = sz.to(-sf * m, 17, dt), stride = min(1, hypot(toX, toZ)), A = cycle * duty / 2, push = .55 + run * .35, heel = .22 * (1 - run * .5), fling = min(2 * (1 - duty) / duty, 3.1);
        for (let i = 0; i < 2; i++) {
          const f = gait[i], a = step + (i ? 0 : .5), u = a - Math.floor(a);
          if (u < duty) { const t = u / duty; f.off = A * (1 - 2 * t); f.lift = 0; f.tip = heel * (1 - smooth(0, .3, t)) - smooth(.5, 1, t) * push; f.bears = 1; } // on the ground: heel first, toes last
          else { const t = (u - duty) / (1 - duty); f.off = A * (2 * t * t * (3 - 2 * t) - 1 - fling * t * (1 - t) * (1 - 2 * t)); f.lift = sin(PI * Math.pow(t, .75)) ** 1.4 * (.09 + run * .27) * (1 - crouch * .35); f.tip = mixn(-push, heel, smooth(.15, .95, t)) - run * .3 * sin(PI * t) ** 2 * (1 - t); f.bears = 1 - smooth(0, .3, t) + smooth(.7, 1, t); }
          f.tip *= stride; f.lift *= stride; f.x = toX * f.off; f.z = toZ * f.off;
        }

        // Hips, back and head
        const thump = sin(land * PI) * .07, bob = go * (.016 + .024 * run) * -cos(2 * (phase - PI * duty)); let deep = 0;
        for (let i = 0; i < 2; i++) { // how much higher or lower the ground is under each foot, which keeps its height in the world while the body moves on
          if (!ground || !near) { foot[i].set(y); feetY[i] = 0; continue; }
          const f = gait[i], fx = S[i] * .1 + f.x, sy = sin(yaw), cy = cos(yaw), d = world.floor(e.x + cy * fx + sy * f.z, e.z - sy * fx + cy * f.z, y + .62) - y;
          foot[i].to(y + clamp(d, -.45, .5) * smooth(-1.05, -.55, d) * (1 - smooth(.5, .62, d)), 24, dt); feetY[i] = clamp(foot[i].x - y, -.5, .55); deep = min(deep, feetY[i] * f.bears);
        }
        const dip = sink.to(deep * .85, 14, dt);
        const twist = go * .13 * c1 * ahead, aside = clamp(-ss / (abs(sf) + abs(ss) + .6), -1, 1) * .5 * ahead * go, stance = armed * (1 - go) * .22, fall = kindNow === 'fall', hang = kindNow === 'chute', climb = kindNow === 'climb';
        const lean = fall ? 1.32 : hang ? -.06 : climb ? .22 : .045 + go * .02 * sp * (.2 + .8 * ahead) + sprint * .1 + crouch * .5 + (kindNow === 'air' ? .1 : 0) + armed * aim * .05;
        P[HIPS].set(go * (1 - run) * .022 * cos(phase - PI * duty) + (1 - go) * .008 * sin(now * .6 + id), .95 - .018 - run * .03 - crouch * .47 - thump + bob + dip + (fall ? .02 : 0), crouch * .07 + lean * .03);
        turn(B[HIPS], -lean * (fall ? 1 : .45), twist + aside - stance, go * .035 * sin(phase - PI * duty + PI / 2)); const chestYaw = -twist * mixn(1.1, .35, armed) - (armed * .06 + long * .36) * (1 - sprint * .5) + aside * .3;
        turn(B[CHEST], -lean + breathe * .008 + armed * pitch * .32 + punch * -.1, chestYaw + punch * .35, 0); B[SPINE].copy(B[HIPS]).slerp(B[CHEST], .5);
        const look = fall ? -.35 : clamp(pitch * .75, -.75, .75) - (1 - run) * .02; turn(B[HEAD], look - crouch * .05, chestYaw * .12 * (1 - aim), armed * aim * -.12); B[NECK].copy(B[CHEST]).slerp(B[HEAD], .5);
        P[SPINE].copy(G.spine).applyQuaternion(B[HIPS]).add(P[HIPS]); P[CHEST].copy(G.chest).applyQuaternion(B[SPINE]).add(P[SPINE]); P[NECK].copy(G.neck).applyQuaternion(B[CHEST]).add(P[CHEST]); P[HEAD].copy(G.head).applyQuaternion(B[NECK]).add(P[NECK]);
        for (let i = 0; i < 2; i++) { P[ARM[i]].copy(G.arm[i]).applyQuaternion(B[CHEST]).add(P[CHEST]); P[ARM[i]].y += breathe * .003; P[THIGH[i]].copy(G.leg[i]).applyQuaternion(B[HIPS]).add(P[HIPS]); }

        // Legs
        for (let i = 0; i < 2; i++) {
          const s = S[i], F = goal[i], fq = footQ[i];
          if (ground) {
            const { tip, lift, x: gx, z: gz } = gait[i], wide = .1 - run * .035 + crouch * .035 * (1 - go) + armed * (1 - go) * .03, stand = (1 - go) * mixn(i ? -.03 : .02, i ? .12 : -.13, armed) + crouch * (1 - go) * (i ? .16 : -.12), kneel = crouch * (1 - go) * (i ? 1 : 0);
            F.set(s * wide + gx, .088 + lift + feetY[i] + (tip < 0 ? sin(-tip) * .13 : 0) + kneel * .07, .012 + stand + gz); fq.setFromAxisAngle(AY, aside * .6 - s * .12 - stance * (i ? 1.6 : .2)).multiply(q0.setFromAxisAngle(AX, tip - kneel * .75));
            leg(i, F, hold.set(s * (.12 + crouch * .16) + sin(-aside), 0, -1), fq);
          } else {
            const w = sin(now * (hang ? 1.6 : 2.3) + i * 2.2 + id) * .07; let th, kn, sp2 = .08; if (hang) { th = .22 + i * .18 + w; kn = .45 + i * .15; } else if (fall) { th = -1.32 - .28 + w; kn = .75 + w; sp2 = .3; } else if (climb) { th = .55 + .75 * sin(climbT * 11 + i * PI); kn = 1.25 + .45 * sin(climbT * 11 + i * PI); } else { th = i ? .25 : .95; kn = i ? .95 : 1.15; }
            t2.set(s * sp2, -cos(th), -sin(th)).normalize(); t3.set(s * sp2 * .5, -cos(th - kn), -sin(th - kn)).normalize(); F.copy(P[THIGH[i]]).addScaledVector(t2, THIGHL).addScaledVector(t3, SHINL); fq.setFromAxisAngle(AX, (th - kn) * .8 - (fall ? .5 : .35)); leg(i, F, hold.set(0, -sin(th) * .3, -cos(th)).add(t2.set(0, 0, th > 1.2 ? .3 : 0)), fq);
          }
        }

        // Arms
        climbT += dt;
        if (gid) {
          const pistol = gid === 'chidiya', a = aim, r = 1 - a, pumpT = now * 7, sway = go * (.012 + .02 * run);
          holdQ.setFromAxisAngle(AY, sprint * .75 + r * .07).multiply(q0.setFromAxisAngle(AX, pitch * (1 - sprint * .8) - sprint * .5 - r * (pistol ? .12 : .05 + go * .13) - rl * -.22 + sin(phase * 2) * sway * .8)).multiply(q0.setFromAxisAngle(AZ, rl * .35 + sprint * .15));
          t2.set(mixn(pistol ? .06 : .1, pistol ? .015 : .072, a) + cos(phase) * sway - sprint * .05, mixn(-.085, pistol ? .06 : .045, a) + abs(sin(phase)) * sway - sprint * .1, HOLD[gid] + r * .02 + sprint * .06 + rl * .05).applyAxisAngle(AX, pitch * (1 - sprint * .8)); gun.position.set(P[CHEST].x * .5, mixn(P[ARM[0]].y, P[ARM[1]].y, .5), (P[ARM[0]].z + P[ARM[1]].z) / 2).add(t2); gun.quaternion.copy(holdQ);
          const [w1, h1] = grip(1, u1.set(0, -.052, .0).applyQuaternion(holdQ).add(gun.position).clone(), new V(-.1, -.1, -1).applyQuaternion(holdQ), new V(0, cos(TILT[gid]), -sin(TILT[gid])).applyQuaternion(holdQ).normalize(), new V()); arm(1, w1, u2.set(.55, -1, .3), h1);
          const mag = rl * (.5 + .5 * sin(pumpT)), f = FOREGRIP[gid], at = u1.set(f[0], f[1] - mag * .2 - rl * .05, f[2] + (pistol ? 0 : rl * .13 + sprint * .13)).applyQuaternion(holdQ).add(gun.position).clone();
          const [w0, h0] = pistol ? grip(0, at.add(t2.set(-.02, -.012, -.006).applyQuaternion(holdQ)), new V(.35, -.05, -1).applyQuaternion(holdQ), new V(0, 1, -.2).applyQuaternion(holdQ).normalize(), new V()) : grip(0, at, new V(.85, .55, -.35).applyQuaternion(holdQ), new V(0, 0, -1).applyQuaternion(holdQ), new V()); arm(0, w0, u2.set(-.5, -1, .1), h0);
        } else if (hang) for (let i = 0; i < 2; i++) { const [w, h] = grip(i, u1.set(S[i] * .27, 1.93, 0).clone(), new V(-S[i] * .2, 1, -.25), new V(-S[i], 0, -.2).normalize(), new V()); arm(i, w, u2.set(S[i], -.2, .15), h); }
        else if (fall) for (let i = 0; i < 2; i++) { const s = S[i], w = sin(now * 3.1 + i * 1.7 + id) * .04; hold.copy(P[ARM[i]]).add(t2.set(s * .33, .1 + w, -.3)); arm(i, hold, u2.set(s, -.5, .4), null); }
        else if (climb) { // hands on top of whatever is in front
          const fx = e.x - sin(yaw) * .5, fz = e.z - cos(yaw) * .5, top = clamp(world.floor(fx, fz, e.y + 2.25) - y, .15, 1.95); for (let i = 0; i < 2; i++) { hold.set(S[i] * .23, top + .05, -.42); arm(i, hold, u2.set(S[i] * .8, .1, .7), null); }
        } else if (e.healing) { const up = .5 + .5 * sin(now * 3.4); hold.set(.07, P[HEAD].y - .02 - (1 - up) * .16, P[HEAD].z - .2 - (1 - up) * .07); arm(1, hold, u2.set(.8, -1, .1), null); hold.set(-.05, P[CHEST].y + .02, P[CHEST].z - .3); arm(0, hold, u2.set(-.7, -1, .2), null); }
        else { const amp = go * (.3 + .5 * run) * (.2 + .8 * ahead), air = kindNow === 'air' ? 1 : 0; for (let i = 0; i < 2; i++) { const a = (i ? -1 : 1) * c1 * amp + .06 + air * (i ? .5 : .2), hit = i ? punch : punch * .35; swing(i, a + hit * 1.35, .28 + go * (.25 + run * 1.05) + crouch * .5 + air * .7 - punch * (i ? .1 : -1.2), .17 + air * .45 + crouch * .1); } }

        if (mix > 0) { mix = max(0, mix - dt * 5); const k = mix * mix * (3 - 2 * mix); if (whole) P.forEach((p, i) => { p.lerp(oldP[i], k); B[i].slerp(oldQ[i], k); }); else { t4.subVectors(P[CHEST], oldP[CHEST]); for (let i = ARM[0]; i <= HAND[1]; i++) { P[i].lerp(t3.addVectors(oldP[i], t4), k); B[i].slerp(oldQ[i], k); } } }
        chute.visible = hang; open = hang ? min(1, open + dt * 2) : 0; if (hang) { const w = 1 - .8 * (1 - open) ** 3; chute.scale.set(w, 1, w); chute.rotation.z = sin(now / .7 + id) * .06; }
      },
    };
  }
  return { make, shape, warm: () => idle(warm) };
}
