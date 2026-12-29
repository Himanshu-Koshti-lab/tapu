// How a body moves. The browser runs the same step to predict its own player,
// so this must depend on nothing but its arguments.
import { BTN, MODE } from './data.js';
export const RADIUS = .38, TALL = 1.8, LOW = 1.25, STEP = .5, GRAVITY = 18;
export const SPEED = { walk: 4.4, sprint: 6.9, crouch: 2.3, aim: 2.8, swim: 2.6, fall: 15, chute: 11 };
export const bodyHeight = s => s.crouch ? LOW : TALL;
export const eyeHeight = s => s.crouch ? 1.05 : 1.58;
export const newState = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, crouch: 0, ground: 1, climb: 0, cx: 0, cy: 0, cz: 0 });

// ---- climbing: over anything up to CLIMB high that has room above it, which includes windows
export const CLIMB = 2.2;
// Does anything solid fill part of the upright cylinder at (x, z), from y0 to y1?
function filled(world, x, z, r, y0, y1) {
  let hit = false;
  world.around(x, z, r, b => {
    if (hit || b.y1 <= y0 || b.y0 >= y1) return;
    const dx = x - Math.max(b.x0, Math.min(b.x1, x)), dz = z - Math.max(b.z0, Math.min(b.z1, z)); if (dx * dx + dz * dz < r * r) hit = true;
  }, c => { if (c.y1 > y0 && c.y0 < y1 && Math.hypot(x - c.x, z - c.z) < r + c.r) hit = true; });
  return hit;
}
/** Where someone facing yaw would climb to: on top of what is in front, or over it when it is thin. Null when there is no way. */
export function ledge(world, s, yaw) {
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw), reach = s.y + (s.ground ? CLIMB : 1.25), room = LOW + .03;
  for (const side of [0, .2, -.2, .4, -.4]) { // a little to either side, to fit an opening
    const ox = s.x + Math.cos(yaw) * side, oz = s.z - Math.sin(yaw) * side;
    let a = RADIUS, tops = [], wall = false;
    for (; a < .85 && !wall; a += .08) {
      const x = ox + dx * a, z = oz + dz * a;
      world.around(x, z, .01, b => { if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || b.y1 < s.y + STEP + .05) return; if (b.y0 < s.y + 1.6) wall = true; if (b.y1 <= reach) tops.push(b.y1); });
    }
    if (!wall) continue;
    for (const top of tops.sort((p, q) => p - q)) {
      if (filled(world, ox + dx * a, oz + dz * a, .3, top + .03, top + room) || filled(world, s.x, s.z, .25, s.y + 1.3, top + room)) continue;
      for (let d = a; d <= 1.75; d += .08) { // over it, if it ends soon and there is space to come down
        const x = ox + dx * d, z = oz + dz * d; if (filled(world, x, z, .3, top + .03, top + room)) break;
        const f = Math.max(world.floor(x, z, top + .01), -1.25); if (f < top - .35 && !filled(world, x, z, RADIUS + .02, f + STEP, top + room)) return { x, y: top + .02, z };
      }
      const x = ox + dx * (a + .22), z = oz + dz * (a + .22);
      if (Math.abs(world.floor(x, z, top + .01) - top) < .05 && !filled(world, x, z, RADIUS, top + .03, top + room)) return { x, y: top + .02, z };
    }
  }
  return null;
}
// Pull up, then across. Nothing is in the way: ledge() has checked.
function haul(s, dt) {
  s.y = Math.min(s.cy, s.y + 3.3 * dt); if (s.y < s.cy - .3) return;
  const dx = s.cx - s.x, dz = s.cz - s.z, d = Math.hypot(dx, dz) || 1e-6, m = Math.min(d, 3.4 * dt); s.x += dx / d * m; s.z += dz / d * m;
  if (d - m < .01 && s.y >= s.cy - .001) { s.climb = 0; s.crouch = 0; s.vx = dx / d * 2; s.vz = dz / d * 2; }
}

export function step(s, inp, dt, world, path) {
  s.impact = 0;
  if (s.mode === MODE.ABOARD) {
    s.x += path.vx * dt; s.z += path.vz * dt; s.y = path.y;
    if (inp.b & BTN.JUMP && Math.hypot(s.x, s.z) < path.open) { s.mode = MODE.FALL; s.vx = path.vx; s.vz = path.vz; s.vy = 0; s.ground = 0; }
    return;
  }
  if (s.climb) return haul(s, dt);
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
    if (inp.b & BTN.JUMP && mz > -.1 && !swim) {
      const l = ledge(world, s, inp.yaw);
      if (l) { Object.assign(s, { climb: 1, cx: l.x, cy: l.y, cz: l.z, vx: 0, vy: 0, vz: 0, crouch: 1, ground: 0 }); return; }
    }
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
