// Bots play through the same inputs a person sends: move, look, buttons, aim point.
import { BTN, GUNS, MODE, TICK } from '../shared/data.js';
import { eyeHeight } from '../shared/physics.js';
import { TALL } from '../shared/world.js';

export const SKILL = {
  easy: { react: [.8, 1.5], err: .105, settle: 1.1, see: 62, burst: .45, hold: .7 },
  normal: { react: [.45, .95], err: .075, settle: 1.6, see: 85, burst: .65, hold: .85 },
  hard: { react: [.2, .5], err: .05, settle: 2.6, see: 115, burst: .85, hold: 1 },
};
export const BOT_NAMES = ['Bittu', 'Chhotu', 'Pinky', 'Golu', 'Raju Bhai', 'Tinku', 'Masterji', 'Bablu', 'Jugnu', 'Laddoo', 'Mirchi', 'Pappu', 'Rocky', 'Sheru', 'Titli', 'Billo', 'Gudiya', 'Kaka', 'Lattu', 'Munna', 'Nimbu', 'Paaji', 'Samosa', 'Toofani', 'Velu', 'Zoya', 'Appu', 'Dabbu'];

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

// Everyone else in the air within r metres, with how far away they are.
const flying = (m, p, r) => m.players.filter(q => q !== p && q.alive && (q.s.mode === MODE.FALL || q.s.mode === MODE.CHUTE)).map(q => [q, Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y, q.s.z - p.s.z)]).filter(e => e[1] < r);

export function botInput(m, p) {
  const { world, nav, rnd } = m, s = p.s, ai = p.ai, sk = SKILL[ai.skill], inp = ai.inp;
  inp.b = 0; inp.mx = inp.mz = 0; inp.a = null;

  if (ai.dummy) { // training ground: stand, or pace from side to side
    if (ai.pace) { inp.mx = Math.sin(m.time * 1.1 + p.id) > 0 ? 1 : -1; if (Math.sin(m.time * .7 + p.id * 2) > .75) inp.b |= BTN.CROUCH; }
    return inp;
  }

  if (s.mode !== MODE.GROUND) {
    if (!ai.drop) ai.drop = pickDrop(m, p);
    const dx = ai.drop.x - s.x, dz = ai.drop.z - s.z, d = Math.hypot(dx, dz);
    if (s.mode === MODE.ABOARD) { // leave the plane where it passes closest to the chosen spot
      const ahead = dx * m.path.vx + dz * m.path.vz;
      if (Math.hypot(s.x, s.z) < m.path.open - 4 && (ahead < 25 * 22 * (.4 + rnd() * .6) && (d < 95 || ahead < 0)) && !flying(m, p, 8).length) inp.b = BTN.JUMP; // not on top of whoever has just left
      return inp;
    }
    let go = Math.min(1, d / 9) / (d || 1), gx = dx * go, gz = dz * go; // towards the spot, and away from anyone close by: two on the way to one place would fall inside each other
    for (const [q, far] of flying(m, p, 6)) { const x = s.x - q.s.x, z = s.z - q.s.z, l = Math.hypot(x, z), a = p.id * 2.4, push = 1.6 * (1 - far / 6); gx += (l > .05 ? x / l : Math.sin(a)) * push; gz += (l > .05 ? z / l : Math.cos(a)) * push; }
    inp.yaw = yawTo(gx, gz); inp.mz = Math.min(1, Math.hypot(gx, gz));
    return inp;
  }

  const eye = { x: s.x, y: s.y + eyeHeight(s), z: s.z };
  const gun = p.guns[p.slot];

  // ---- look around, a few times a second
  if (--ai.look <= 0) {
    ai.look = 5 + (rnd() * 3 | 0);
    let best = null, bd = Infinity;
    const see = Math.min(sk.see, m.fog(s) ? 28 : 999);
    for (const q of m.players) {
      if (!q.alive || q.team === p.team || q.s.mode === MODE.ABOARD) continue;
      const dx = q.s.x - s.x, dz = q.s.z - s.z, d = Math.hypot(dx, dz);
      const loud = m.time - q.lastShot < 1.2 && d < 75;
      if (d > see * (q.s.crouch ? .7 : 1) && !loud) continue;
      if (Math.abs(wrap(yawTo(dx, dz) - inp.yaw)) > 1.15 && d > 9 && !loud && ai.target !== q && q.id !== p.lastHitBy) continue;
      if (!world.clear(eye, { x: q.s.x, y: q.s.y + eyeHeight(q.s) - .15, z: q.s.z })) { if (loud && !ai.heard && d < 60) ai.heard = { x: q.s.x, z: q.s.z, t: m.time }; continue; }
      // Not worth it: too far for this gun, unless they are shooting at us or already in it.
      const G = gun && GUNS[gun.id], own = q.id === p.lastHitBy && m.time - p.lastHitT < 6;
      if (!own && q !== ai.target && d > (G ? Math.min(see, G.near * 1.4 + 10) * (m.time < 80 ? .4 : m.time < 150 ? .7 : 1) : 3)) continue;
      const w = d - (q === ai.target ? 12 : 0) - (q.id === p.lastHitBy ? 10 : 0);
      if (w < bd) { bd = w; best = q; }
    }
    if (best && best !== ai.target) { ai.react = m.time + sk.react[0] + rnd() * (sk.react[1] - sk.react[0]); ai.track = 0; }
    if (best) { ai.seen = m.time; ai.last = { x: best.s.x, z: best.s.z, y: best.s.y }; }
    ai.sees = !!best;
    if (best) ai.target = best; else if (ai.target && (m.time - ai.seen > 3.5 || !ai.target.alive)) ai.target = null;
  }

  const outside = Math.hypot(s.x - m.storm.x, s.z - m.storm.z) > m.storm.r - 3;
  const armed = p.guns[0] || p.guns[1];

  // ---- fight
  if (ai.target && ai.target.alive && (armed || Math.hypot(ai.target.s.x - s.x, ai.target.s.z - s.z) < 5)) {
    const q = ai.target, dx = q.s.x - s.x, dz = q.s.z - s.z, d = Math.hypot(dx, dz);
    let want = p.slot, bw = Infinity;
    for (let i = 0; i < 2; i++) { const g = p.guns[i]; if (!g || (!g.mag && !p.ammo[GUNS[g.id].ammo])) continue; const f = GUNS[g.id], w = Math.abs(f.pref - d) + (d > f.far * .8 ? 80 : 0) - (i === p.slot ? 6 : 0) + (g.mag ? 0 : 25); if (w < bw) { bw = w; want = i; } }
    if (bw === Infinity) want = 2;
    if (want !== p.slot && !p.reload) m.setSlot(p, want);
    const W = gun && GUNS[gun.id], yaw = yawTo(dx, dz);
    inp.yaw += wrap(yaw - inp.yaw) * .3;
    ai.track += TICK;
    if (ai.sees) {
      if (m.time > ai.wob) { ai.wob = m.time + .22 + rnd() * .3; ai.ex = rnd() * 2 - 1; ai.ey = rnd() * 2 - 1; ai.fire = rnd() < sk.hold; }
      const e = sk.err * Math.max(.3, 1.25 - ai.track * .42 * sk.settle) * (1 + Math.hypot(q.s.vx, q.s.vz) * .07) * (q.s.crouch ? 1.15 : 1) * (q.bot ? 1.5 : 1) * d;
      const lead = .05;
      inp.a = { x: q.s.x + q.s.vx * lead - dz / d * ai.ex * e, y: q.s.y + (q.s.crouch ? .75 : 1.15) + ai.ey * e * .6, z: q.s.z + q.s.vz * lead + dx / d * ai.ex * e };
      inp.pitch = Math.atan2(inp.a.y - eye.y, d);
      if (m.time > ai.react && ai.fire && (!W || d < W.far) && Math.abs(wrap(yaw - inp.yaw)) < .3) { inp.b |= BTN.FIRE; if (d > 18) inp.b |= BTN.AIM; }
      if (m.time > ai.strafeT) { ai.strafeT = m.time + .5 + rnd() * 1.1; ai.strafe = rnd() < .25 ? 0 : rnd() < .5 ? 1 : -1; ai.duck = rnd() < .22 && d > 14; }
      if (ai.duck) inp.b |= BTN.CROUCH;
      inp.mx = ai.strafe;
      const pref = W ? W.pref : 1.2;
      inp.mz = !W ? (d > 1.5 ? 1 : d < .9 ? -.6 : 0) : d > pref * 1.5 ? 1 : d < pref * .5 ? -.8 : 0;
      if (!W) inp.mx = 0;
      if (p.hp < 35 && d > 15 && p.bombs && !ai.threw) { ai.threw = 1; m.throwBomb(p, { x: q.s.x, y: q.s.y + 3 + d * .12, z: q.s.z }); }
    } else {
      if (p.bombs && d > 9 && d < 28 && m.time - ai.seen > .8 && m.time - ai.bombT > 6 && rnd() < .04) { ai.bombT = m.time; m.throwBomb(p, { x: q.s.x, y: q.s.y + 3 + d * .12, z: q.s.z }); }
      walk(m, p, ai.last.x, ai.last.z, inp, false, ai.last.y);
    }
    if (gun && !gun.mag && !p.reload) m.reload(p);
    return inp;
  }

  // ---- mend and reload when it is quiet
  if (gun && gun.mag < GUNS[gun.id].mag * .5 && !p.reload && p.ammo[GUNS[gun.id].ammo]) m.reload(p);
  if (p.slot === 2 && armed) m.setSlot(p, p.guns[0] ? 0 : 1);
  if (p.healing) { inp.b |= BTN.CROUCH; return inp; }
  if (p.hp < 65 && !outside && m.time - ai.seen > 1.5 && (p.heals.chai || p.heals.thali)) { m.heal(p, p.hp < 45 && p.heals.thali ? 'thali' : p.heals.chai ? 'chai' : 'thali'); return inp; }

  // ---- otherwise: get inside the circle, find gear, wander
  const st = m.storm, toNext = Math.hypot(s.x - st.nx, s.z - st.nz) - st.nr * .8;
  const urgent = outside || (toNext > 0 && (st.moving || st.left < toNext / 5 + 8));
  if (urgent && ai.why !== 'zone') { ai.goal = null; }
  if (ai.goal && (Math.hypot(ai.goal.x - s.x, ai.goal.z - s.z) < 1.3 && !(Math.abs(ai.goal.y - s.y) > 1.8) || m.time > ai.goalT || (ai.goal.loot && !m.loot.has(ai.goal.loot)))) {
    if (ai.goal.loot) ai.skip.add(ai.goal.loot);
    ai.goal = null;
  }
  if (!ai.goal) {
    let g = null;
    if (urgent) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * st.nr * .65; g = { x: st.nx + Math.cos(a) * r, z: st.nz + Math.sin(a) * r }; ai.why = 'zone'; }
    else {
      let bs = armed ? 48 : 130;
      for (const l of m.loot.values()) {
        const d = Math.hypot(l.x - s.x, l.z - s.z) + Math.max(0, Math.abs(l.y - s.y) - 2) * 3; // stairs cost time
        if (d > 130 || ai.skip.has(l.id)) continue;
        if (Math.hypot(l.x - st.nx, l.z - st.nz) > st.nr && st.phase > 0) continue;
        const v = worth(p, l); if (!v) continue;
        const sc = d / v; if (sc < bs) { bs = sc; g = { x: l.x, z: l.z, y: l.y, loot: l.id }; }
      }
      ai.why = g ? 'loot' : 'roam';
      if (!g && ai.heard && armed && m.time - ai.heard.t < 6 && rnd() < .5) g = { x: ai.heard.x, z: ai.heard.z };
      ai.heard = null;
      if (!g) {
        const h = world.houses[rnd() * world.houses.length | 0];
        if (rnd() < .5 && Math.hypot(h.x - st.nx, h.z - st.nz) < st.nr && Math.hypot(h.x - s.x, h.z - s.z) < 120) g = { x: h.door.x, z: h.door.z };
        else { const a = rnd() * 6.28, r = Math.min(60, st.nr * .8); g = { x: (s.x + st.nx) / 2 + Math.cos(a) * r, z: (s.z + st.nz) / 2 + Math.sin(a) * r }; }
      }
    }
    ai.goal = g; ai.goalT = m.time + 45; ai.path = null;
  }
  walk(m, p, ai.goal.x, ai.goal.z, inp, urgent || rnd() < .97, ai.goal.y);
  inp.pitch = 0;
  return inp;
}

function worth(p, l) {
  if (l.k === 'gun') { if (!p.guns[0]) return 6; if (!p.guns[1]) return 2; return 0; }
  if (l.k === 'ammo') return p.guns.some(g => g && GUNS[g.id].ammo === l.id2) && p.ammo[l.id2] < 60 ? 1.6 : 0;
  if (l.k === 'vest') return l.n > p.vest + 20 ? 2 : 0;
  if (l.k === 'heal') return p.heals[l.id2] < (l.id2 === 'chai' ? 3 : 1) ? 1.3 : 0;
  if (l.k === 'bomb') return p.bombs < 2 ? 1 : 0;
  return 0;
}
function pickDrop(m, p) {
  const { world, rnd } = m; let best = null, bs = Infinity;
  const mate = m.players.find(q => q !== p && q.team === p.team && (q.ai?.drop || (!q.bot && q.s.mode !== MODE.ABOARD)));
  if (mate) { const at = mate.ai?.drop ?? mate.s; return { x: at.x + (rnd() - .5) * 22, z: at.z + (rnd() - .5) * 22 }; }
  for (let i = 0; i < 16; i++) { // the best of a few random houses: near the flight line and not crowded
    const h = world.houses[rnd() * world.houses.length | 0];
    const L = Math.abs((h.x - m.path.x) * m.path.vz - (h.z - m.path.z) * m.path.vx) / Math.hypot(m.path.vx, m.path.vz);
    const sc = Math.max(0, L - 80) * 3 + m.players.filter(q => q.team !== p.team && q.ai?.drop && Math.hypot(q.ai.drop.x - h.x, q.ai.drop.z - h.z) < 42).length * 90 + rnd() * 50;
    if (sc < bs) { bs = sc; best = h; }
  }
  return { x: best.door.x, z: best.door.z };
}

// ---- tall buildings: the walking grid only knows the ground, so indoors the way is worked out from the floor plan
const within = (h, l, m) => Math.abs(l.x) < TALL.w / 2 + m && Math.abs(l.z) < TALL.d / 2 + m;
const upstairs = (world, x, y, z) => world.tall.find(h => y > h.y + 1.6 && within(h, h.local(x, z), .3));
/** The next point to walk straight at inside h, on the way to (gx, gz) on floor gf. All in the building's own frame. */
export function indoors(h, s, gx, gz, gf) {
  const { H, x0, x1, z0, z1, wall } = TALL, mid = (x0 + x1) / 2, hall = 3, low = z0 - .9, high = z1 + .9, { x, z } = h.local(s.x, s.z);
  const f = Math.floor((s.y - h.y + .15) / H), up = s.y - h.y - f * H, to = (x, z, stairs) => ({ ...h.at(x, z), stairs });
  if (z < -TALL.d / 2 + .2) return to(0, Math.abs(x) > .45 ? z : -TALL.d / 2 + 1); // in from the balcony
  if (x > x0 - .1 && z > z0 && z < z1) return to(mid, gf > f || (gf === f && up < .12) ? high : low, true);
  if (gf !== f) { // to the foot or the head of the stairs, then onto them
    gx = mid; gz = gf > f ? low : high;
    if (Math.abs(x - mid) < .45 && (gf > f ? z < z0 + .1 : z > z1 - .1)) return to(mid, gf > f ? high : low, true);
  }
  if (f < h.floors && (x > wall) !== (gx > wall)) { const s = x > wall ? 1 : -1; return Math.abs(z) < .4 ? to(wall - s, 0) : Math.abs(x) > x0 - .3 && s > 0 ? to(hall, z) : to(wall + s, 0); }
  if (gx > x0 - .3 && Math.abs(z - gz) > .6) return to(hall, x > x0 - .3 ? z : gz);
  if (x > x0 - .3 && gx <= x0 - .3) return to(hall, z);
  return to(gx, gz);
}

function walk(m, p, x, z, inp, run, y) {
  const s = p.s, ai = p.ai, T = upstairs(m.world, x, y, z), at = upstairs(m.world, s.x, s.y, s.z) ?? m.world.tall.find(h => within(h, h.local(s.x, s.z), -.2) && (h === T || s.y > h.y + .2));
  if (at) {
    const g = T === at ? at.local(x, z) : { x: 0, z: 1 - TALL.d / 2 }, n = indoors(at, s, g.x, g.z, T === at ? Math.round((y - at.y) / TALL.H) : 0);
    ai.path = null; return steer(m, p, n.x, n.z, inp, run && !n.stairs);
  }
  if (T) ({ x, z } = T.at(3, -3)); // the way up starts here
  const d = Math.hypot(x - s.x, z - s.z);
  const roof = s.y > m.world.height(s.x, s.z) + 1.6;
  if (roof) { // landed on a house: walk off the edge
    const h = m.world.houses.reduce((a, b) => Math.hypot(b.x - s.x, b.z - s.z) < Math.hypot(a.x - s.x, a.z - s.z) ? b : a);
    inp.yaw = yawTo(h.door.x - s.x, h.door.z - s.z); inp.mz = 1; ai.path = null;
    if (Math.floor(m.time * 1.6 + p.id) % 2) inp.b |= BTN.JUMP;
    return;
  }
  if ((!ai.path || Math.hypot(ai.px - x, ai.pz - z) > 4) && m.pathBudget > 0 && m.time > ai.pathT) {
    m.pathBudget--; ai.pathT = m.time + .6; ai.px = x; ai.pz = z; ai.path = m.nav.path(s.x, s.z, x, z); ai.wp = 0;
    if (!ai.path) { ai.fails++; if (ai.goal?.loot) ai.skip.add(ai.goal.loot); ai.goal = null; ai.pathT = m.time + .5; }
  }
  let tx = x, tz = z;
  if (ai.path) {
    while (ai.wp < ai.path.length && Math.hypot(ai.path[ai.wp].x - s.x, ai.path[ai.wp].z - s.z) < .55) ai.wp++;
    if (ai.wp < ai.path.length) { tx = ai.path[ai.wp].x; tz = ai.path[ai.wp].z; } else if (d > 2.5) ai.path = null;
  }
  steer(m, p, tx, tz, inp, run);
}
function steer(m, p, tx, tz, inp, run) {
  const s = p.s, ai = p.ai, yaw = yawTo(tx - s.x, tz - s.z);
  if (m.time < ai.dodgeT) { inp.yaw = ai.dodge; inp.mz = 1; if (s.y < m.world.height(s.x, s.z) + 2) inp.b |= BTN.JUMP; return; } // upstairs a jump could go out of the window
  inp.yaw += wrap(yaw - inp.yaw) * .45;
  const off = Math.abs(wrap(yaw - inp.yaw));
  inp.mz = off > 1 ? .15 : 1;
  if (run && off < .5) inp.b |= BTN.SPRINT;
  if (m.time > ai.stuckT) { // no progress since last time: shake loose, then think again
    if (Math.hypot(ai.sx - s.x, ai.sz - s.z) < .8) { ai.dodge = rnd6(m); ai.dodgeT = m.time + .5; ai.path = null; if (++ai.stuck > 3) { ai.goal = null; ai.stuck = 0; } } else ai.stuck = 0;
    ai.sx = s.x; ai.sz = s.z; ai.stuckT = m.time + 1.2;
  }
}
const rnd6 = m => m.rnd() * Math.PI * 2;

export const newMind = (skill, extra = {}) => ({
  skill, inp: { mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, a: null }, look: 0, target: null, seen: -9, sees: false, react: 0, track: 0, wob: 0, ex: 0, ey: 0,
  fire: false, strafe: 0, strafeT: 0, duck: false, goal: null, goalT: 0, why: '', path: null, pathT: 0, px: 0, pz: 0, wp: 0, skip: new Set(), fails: 0,
  stuck: 0, stuckT: 0, sx: 1e9, sz: 0, dodge: 0, dodgeT: 0, heard: null, bombT: -9, drop: null, ...extra,
});
