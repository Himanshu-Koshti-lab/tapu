// Where the camera goes behind a player, so that it never looks from the far side of a wall.
export const NEAR = .12; // the nearest thing the camera draws
const R = .24; // free space kept around the camera, enough for the corners of a wide picture
const SIDES = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]], FRAME = [1, 1.25].flatMap(k => SIDES.map(([a, b]) => [a * k * .17, b * k * .085])).slice(1);

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** A value that glides to where it is wanted without a jolt at either end: a damped spring that never swings past. w is how quick. */
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  set(x) { this.v = 0; return this.x = x; }
  to(want, w, dt) { const gap = this.x - want, m = (this.v + w * gap) * dt, e = Math.exp(-w * dt); this.v = (this.v - w * m) * e; return this.x = want + (gap + m) * e; }
  /** Where turn() will have brought it in t seconds. */
  after(want, w, t) { const s = new Spring(this.x); s.v = this.v; return s.turn(want, w, t); }
  turn(want, w, dt) { return this.to(this.x + wrap(want - this.x), w, dt); }
}

// How far a ball of radius R gets from p along d; u and v span the plane across d. Each next cast
// is a little thinner, or a surface the last one stopped at would count as in the way.
function slide(world, p, d, u, v, len, thin = 0) {
  let best = len; const w = R - thin;
  for (const [a, b] of SIDES) {
    const h = world.ray(p[0] + (u[0] * a + v[0] * b) * w, p[1] + (u[1] * a + v[1] * b) * w, p[2] + (u[2] * a + v[2] * b) * w, ...d, best + R, true) - R;
    if (h < best) best = h;
  }
  return Math.max(0, best);
}
/** From the head at (x, y, z): a step to the side, a step up, then back. dist is how far behind that point the camera is.
 * ease(0 or 1, room) may shorten the step to the side (0) or up (1), to have it change gently. */
export function follow(world, x, y, z, yaw, pitch, side, up, back, ease = (_, room) => room) {
  const c = Math.cos(pitch), s = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), f = [-sy * c, s, -cy * c], r = [cy, 0, -sy], t = [sy * s, c, cy * s], flat = [-sy, 0, -cy], Y = [0, 1, 0];
  const at = (n, o, d) => [o[0] + d[0] * n, o[1] + d[1] * n, o[2] + d[2] * n], head = [x, y, z];
  // Every corner of the picture, and a little around it, has to be on the head's side of the walls.
  const fair = (p, d) => { const e = at(NEAR - d, p, f); return FRAME.every(([a, b]) => !world.walled(head, at(b, at(a, e, r), t))); };
  const most = (n, ok) => { if (ok(n)) return n; let lo = 0, hi = n; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } return lo; };
  const wide = most(slide(world, head, r, flat, Y, side), n => fair(at(n, head, r), 0)); let off = ease(0, wide); if (off < wide && !fair(at(off, head, r), 0)) off = wide;
  const foot = at(off, head, r); let rise = ease(1, slide(world, foot, Y, r, flat, up, .015)), p = at(rise, foot, Y); if (!fair(p, 0)) { p = foot; rise = 0; }
  const dist = most(slide(world, p, [-f[0], -f[1], -f[2]], r, t, back, .03), n => fair(p, n));
  return { x: p[0], y: p[1], z: p[2], f, off, rise, dist, fair: n => fair(p, n) };
}

// The height of the floor averaged over one stair, so that a flight of steps feels like a slope.
function slope(world, x, y, z) {
  const at = (a, b) => { const h = world.floor(a, b, y + .3); return h < y - .65 ? y : h; }, O = [-.1875, -.1125, -.0375, .0375, .1125, .1875];
  let u = 0, v = 0; for (const o of O) { u += at(x + o, z); v += at(x, z + o); }
  return (u + v) / O.length - at(x, z);
}
const AHEAD = [.1, .2, .32, .45]; // seconds
/** Follows one person: smooth over stairs, quick to move in when something is in the way, slow to go back out. */
export class Rig {
  y = null; back = new Spring(30); step = [new Spring(), new Spring()]; calm = 0; was = null; v = [0, 0, 0]; spin = 0;
  reset() { this.y = this.was = null; this.v = [0, 0, 0]; this.spin = 0; }
  /** The height to draw the feet at. p: x y z ground, walking: on foot rather than in the air. */
  feet(world, p, walking, dt) {
    const want = walking && p.ground ? slope(world, p.x, p.y, p.z) : p.y;
    if (!walking || this.y === null || Math.abs(want - this.y) > 1.2) return this.y = want;
    return this.y += (want - this.y) * (1 - Math.exp(-(p.ground ? 16 : 40) * dt));
  }
  /** Returns the camera position for a head at (x, y, z), looking along yaw and pitch. later(t) is the yaw t seconds from now, when that is known. */
  place(world, x, y, z, yaw, pitch, side, up, back, dt, later = t => yaw + Math.max(-1, Math.min(1, this.spin * t))) {
    const head = [x, y, z], first = !this.was, see = (h, a, ease) => follow(world, ...h, a, pitch, side, up, back, ease);
    if (!first && dt > 0) {
      const k = 1 - Math.exp(-10 * dt), turn = wrap(yaw - this.yaw) / dt; this.spin += (Math.max(-6, Math.min(6, turn)) - this.spin) * k;
      this.v = this.v.map((n, i) => { const q = (head[i] - this.was[i]) / dt; return n + ((Math.abs(q) < 12 ? q : 0) - n) * k; });
    }
    this.was = head; this.yaw = yaw;
    // Look a moment ahead too, along the way and round the turn, to start moving in before a wall or a door frame comes between.
    const soon = [], moving = Math.hypot(...this.v) > .4; let open = true;
    for (const t of AHEAD) {
      const a = head.map((n, i) => n + this.v[i] * t), turn = later(t); open &&= moving && !world.walled(head, a);
      if (open || Math.abs(turn - yaw) > .03) soon.push(see(open ? a : head, turn));
    }
    const room = (k, n) => soon.reduce((m, q) => Math.min(m, q[k]), n);
    const v = see(head, yaw, (i, most) => { const s = this.step[i], want = room(i ? 'rise' : 'off', most); if (first) return s.set(most); if (s.to(want, want < s.x ? 17 : 6, dt) > most) { s.x = most; s.v = Math.min(0, s.v); } return Math.max(0, s.x); });
    // Glide there: quick on the way in, slow on the way out. On stairs the way back opens and closes with every step,
    // so wait a little before going out again.
    const b = this.back; let d = Math.min(v.dist, Math.max(.85, room('dist', v.dist))); // no closer than needed before the time, or the person drops out of the picture
    for (const o of [-.6, -.3, .3, .6]) d = Math.min(d, Math.max(1.2, see(head, yaw + o).dist + 2 * Math.abs(o))); // and come in a little when the end of a wall is close by on either side
    if (first) b.set(d);
    if (d < b.x - .02) this.calm = .35; else if (d > b.x && (this.calm -= dt) > 0) d = b.x;
    b.to(d, d < b.x ? 17 : 5, dt); if (b.x > v.dist && !v.fair(b.x)) { b.x = v.dist; b.v = Math.max(-3, Math.min(0, b.v)); } // never show the far side of a wall
    d = b.x = Math.max(0, b.x); return { x: v.x - v.f[0] * d, y: v.y - v.f[1] * d, z: v.z - v.f[2] * d, dist: d };
  }
}
