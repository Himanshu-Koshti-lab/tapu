// Where the camera goes behind a player, so that it never looks from the far side of a wall.
export const NEAR = .12; // the nearest thing the camera draws
const R = .24; // free space kept around the camera, enough for the corners of a wide picture
const SIDES = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]], FRAME = [1, 1.25].flatMap(k => SIDES.map(([a, b]) => [a * k * .17, b * k * .085])).slice(1);

// How far a ball of radius R gets from p along d; u and v span the plane across d.
function slide(world, p, d, u, v, len) {
  let best = len;
  for (const [a, b] of SIDES) {
    const h = world.ray(p[0] + (u[0] * a + v[0] * b) * R, p[1] + (u[1] * a + v[1] * b) * R, p[2] + (u[2] * a + v[2] * b) * R, ...d, best + R, true) - R;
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
  let p = at(off, head, r); p = at(slide(world, p, Y, r, flat, up), p, Y); if (!fair(p, 0)) p = at(off, head, r);
  const dist = most(slide(world, p, [-f[0], -f[1], -f[2]], r, t, back), n => fair(p, n));
  return { x: p[0], y: p[1], z: p[2], f, dist };
}
/** Moves in at once when something is in the way, and eases back out. */
export const ease = (was, dist, dt) => dist < was ? dist : was + (dist - was) * (1 - Math.exp(-9 * dt));
