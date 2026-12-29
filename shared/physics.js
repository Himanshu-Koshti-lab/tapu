// How a body moves. The browser runs the same step to predict its own player,
// so this must depend on nothing but its arguments.
import { BTN, MODE } from './data.js';
export const RADIUS = .38, TALL = 1.8, LOW = 1.25, STEP = .5, GRAVITY = 18;
export const SPEED = { walk: 4.4, sprint: 6.9, crouch: 2.3, aim: 2.8, swim: 2.6, fall: 15, chute: 11 };
export const bodyHeight = s => s.crouch ? LOW : TALL;
export const eyeHeight = s => s.crouch ? 1.05 : 1.58;
export const newState = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, crouch: 0, ground: 1 });

export function step(s, inp, dt, world, path) {
  s.impact = 0;
  if (s.mode === MODE.ABOARD) {
    s.x += path.vx * dt; s.z += path.vz * dt; s.y = path.y;
    if (inp.b & BTN.JUMP && Math.hypot(s.x, s.z) < path.open) { s.mode = MODE.FALL; s.vx = path.vx; s.vz = path.vz; s.vy = 0; s.ground = 0; }
    return;
  }
  const sin = Math.sin(inp.yaw), cos = Math.cos(inp.yaw);
  let mx = inp.mx, mz = inp.mz; const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const wx = -sin * mz + cos * mx, wz = -cos * mz - sin * mx;
  const floor = world.height(s.x, s.z);

  if (s.mode !== MODE.GROUND) {
    const chute = s.mode === MODE.CHUTE, top = chute ? SPEED.chute : SPEED.fall, k = 1 - Math.exp(-2.4 * dt);
    s.vx += (wx * top - s.vx) * k; s.vz += (wz * top - s.vz) * k;
    s.vy += ((chute ? -7.5 : -27) - s.vy) * (1 - Math.exp(-(chute ? 3 : 1.4) * dt));
    if (!chute && s.y - Math.max(floor, 0) < 46) s.mode = MODE.CHUTE;
    s.crouch = 0; s.ground = 0;
  } else {
    const swim = floor < -.9 && s.y < -.6;
    s.crouch = inp.b & BTN.CROUCH && !swim ? 1 : 0;
    const top = swim ? SPEED.swim : s.crouch ? SPEED.crouch : inp.b & (BTN.AIM | BTN.FIRE) ? (inp.b & BTN.AIM ? SPEED.aim : SPEED.walk)
      : inp.b & BTN.SPRINT && mz > .3 ? SPEED.sprint : SPEED.walk;
    const k = 1 - Math.exp(-(s.ground ? 13 : 2.5) * dt);
    s.vx += (wx * top - s.vx) * k; s.vz += (wz * top - s.vz) * k;
    if (s.ground && inp.b & BTN.JUMP) { s.vy = 6.7; s.ground = 0; }
    s.vy -= GRAVITY * dt;
  }

  const h = bodyHeight(s), y0 = s.y, lift = s.ground ? STEP : .15;
  s.x += s.vx * dt; s.z += s.vz * dt;
  const lim = 250; s.x = Math.max(-lim, Math.min(lim, s.x)); s.z = Math.max(-lim, Math.min(lim, s.z));
  for (let pass = 0; pass < 2; pass++) world.around(s.x, s.z, RADIUS + .1, b => {
    if (b.y0 >= y0 + h || b.y1 <= y0 + lift) return;
    const nx = Math.max(b.x0, Math.min(b.x1, s.x)), nz = Math.max(b.z0, Math.min(b.z1, s.z));
    const dx = s.x - nx, dz = s.z - nz, d = Math.hypot(dx, dz);
    if (d >= RADIUS) return;
    if (d > 1e-6) { s.x = nx + dx / d * RADIUS; s.z = nz + dz / d * RADIUS; return; }
    const l = s.x - b.x0, r = b.x1 - s.x, n = s.z - b.z0, f = b.z1 - s.z, m = Math.min(l, r, n, f);
    if (m === l) s.x = b.x0 - RADIUS; else if (m === r) s.x = b.x1 + RADIUS; else if (m === n) s.z = b.z0 - RADIUS; else s.z = b.z1 + RADIUS;
  }, c => {
    if (c.y0 >= y0 + h || c.y1 <= y0 + lift) return;
    const dx = s.x - c.x, dz = s.z - c.z, d = Math.hypot(dx, dz) || .001, R = RADIUS + c.r;
    if (d < R) { s.x = c.x + dx / d * R; s.z = c.z + dz / d * R; }
  });

  s.y += s.vy * dt;
  let g = Math.max(world.height(s.x, s.z), -1.25), roof = Infinity;
  const on = RADIUS * .7;
  world.around(s.x, s.z, on, b => {
    if (s.x < b.x0 - on || s.x > b.x1 + on || s.z < b.z0 - on || s.z > b.z1 + on) return;
    if (b.y1 <= y0 + lift + .01) g = Math.max(g, b.y1);
    else if (b.y0 >= y0 + h - .1) roof = Math.min(roof, b.y0);
  }, c => { if (c.y1 <= y0 + lift + .01 && Math.hypot(s.x - c.x, s.z - c.z) < c.r + on * .5) g = Math.max(g, c.y1); });
  if (s.y + h > roof && s.vy > 0) { s.y = roof - h; s.vy = 0; }
  const was = s.ground;
  if (s.y <= g || (was && s.vy <= 0 && s.y - g < .45)) {
    if (!was && s.mode === MODE.GROUND) s.impact = -s.vy;
    s.y = g; s.vy = 0; s.ground = 1; s.mode = MODE.GROUND;
  } else s.ground = 0;
}
