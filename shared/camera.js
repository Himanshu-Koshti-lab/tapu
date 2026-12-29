// Where the camera goes behind a player, so that it never looks from the far side of a wall.
export const NEAR = .12; // the nearest thing the camera draws
const R = .24; // free space kept around the camera, enough for the corners of a wide picture
const SIDES = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]], FRAME = [1, 1.25].flatMap(k => SIDES.map(([a, b]) => [a * k * .17, b * k * .085])).slice(1);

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
/** From the head at (x, y, z): a step to the side, a step up, then back. dist is how far behind that point the camera is. */
export function follow(world, x, y, z, yaw, pitch, side, up, back) {
  const c = Math.cos(pitch), s = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), f = [-sy * c, s, -cy * c], r = [cy, 0, -sy], t = [sy * s, c, cy * s], flat = [-sy, 0, -cy], Y = [0, 1, 0];
  const at = (n, o, d) => [o[0] + d[0] * n, o[1] + d[1] * n, o[2] + d[2] * n], head = [x, y, z];
  // Every corner of the picture, and a little around it, has to be on the head's side of the walls.
  const fair = (p, d) => { const e = at(NEAR - d, p, f); return FRAME.every(([a, b]) => !world.walled(head, at(b, at(a, e, r), t))); };
  const most = (n, ok) => { if (ok(n)) return n; let lo = 0, hi = n; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } return lo; };
  const off = most(slide(world, head, r, flat, Y, side), n => fair(at(n, head, r), 0));
  let p = at(off, head, r); p = at(slide(world, p, Y, r, flat, up, .015), p, Y); if (!fair(p, 0)) p = at(off, head, r);
  const dist = most(slide(world, p, [-f[0], -f[1], -f[2]], r, t, back, .03), n => fair(p, n));
  return { x: p[0], y: p[1], z: p[2], f, dist, fair: n => fair(p, n) };
}

// The height of the floor averaged over one stair, so that a flight of steps feels like a slope.
function slope(world, x, y, z) {
  const at = (a, b) => { const h = world.floor(a, b, y + .3); return h < y - .65 ? y : h; }, O = [-.1875, -.1125, -.0375, .0375, .1125, .1875];
  let u = 0, v = 0; for (const o of O) { u += at(x + o, z); v += at(x, z + o); }
  return (u + v) / O.length - at(x, z);
}
/** Follows one person: smooth over stairs, quick to move in when something is in the way, slow to go back out. */
export class Rig {
  y = null; back = 30; rate = 0; calm = 0; was = null; v = [0, 0, 0];
  reset() { this.y = this.was = null; this.back = 30; this.rate = 0; this.v = [0, 0, 0]; }
  /** The height to draw the feet at. p: x y z ground, walking: on foot rather than in the air. */
  feet(world, p, walking, dt) {
    const want = walking && p.ground ? slope(world, p.x, p.y, p.z) : p.y;
    if (!walking || this.y === null || Math.abs(want - this.y) > 1.2) return this.y = want;
    return this.y += (want - this.y) * (1 - Math.exp(-(p.ground ? 16 : 40) * dt));
  }
  /** Returns the camera position for a head at (x, y, z), looking along yaw and pitch. */
  place(world, x, y, z, yaw, pitch, side, up, back, dt) {
    const v = follow(world, x, y, z, yaw, pitch, side, up, back), head = [x, y, z]; let d = v.dist;
    // Look a moment ahead too, to start moving in before a floor or a door frame comes between.
    if (this.was && dt > 0) { const k = 1 - Math.exp(-10 * dt); this.v = this.v.map((n, i) => { const q = (head[i] - this.was[i]) / dt; return n + ((Math.abs(q) < 12 ? q : 0) - n) * k; }); }
    if (!this.was) { this.back = d; this.rate = 0; } this.was = head;
    for (const t of [.12, .26]) { const a = head.map((n, i) => n + this.v[i] * t); if (Math.hypot(...this.v) < .4 || world.walled(head, a)) break; d = Math.min(d, follow(world, ...a, yaw, pitch, side, up, back).dist); }
    // Glide there like a damped spring: quick on the way in, slow on the way out. On stairs the way back opens and
    // closes with every step, so wait a little before going out again.
    if (d < this.back - .02) this.calm = .35; else if (d > this.back && (this.calm -= dt) > 0) d = this.back;
    const w = d < this.back ? 17 : 5, gap = this.back - d, m = (this.rate + w * gap) * dt, e = Math.exp(-w * dt); this.rate = (this.rate - w * m) * e; d += (gap + m) * e;
    if (d > v.dist && !v.fair(d)) { d = v.dist; this.rate = Math.max(-3, Math.min(0, this.rate)); } // never show the far side of a wall
    d = Math.max(0, d);
    this.back = d; return { x: v.x - v.f[0] * d, y: v.y - v.f[1] * d, z: v.z - v.f[2] * d, dist: d };
  }
}
