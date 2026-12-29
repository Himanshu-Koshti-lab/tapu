import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, mulberry } from '../shared/world.js';
import { step, newState, RADIUS, LOW, STEP } from '../shared/physics.js';
import { BTN, TICK } from '../shared/data.js';

const world = buildWorld();
// Is the middle of a body inside something solid?
const stuck = s => { let hit = false; world.around(s.x, s.z, .1, b => { if (s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1 && s.y + LOW > b.y0 && s.y + STEP < b.y1) hit = true; }, () => {}); return hit; };
const run = (s, yaw, n, b) => { for (let i = 0; i < n; i++) { step(s, { mx: 0, mz: 1, yaw, pitch: 0, b: b(i, s) }, TICK, world); assert.ok(!stuck(s), `inside a wall at ${[s.x, s.y, s.z].map(v => v.toFixed(2))}`); } return s; };

test('people climb in and out through ground floor windows', () => {
  let ways = 0;
  for (const h of world.houses) for (let a = 0; a < 4; a++) for (let o = -6; o <= 6; o += .4) {
    const yaw = a * Math.PI / 2, fx = -Math.sin(yaw), fz = -Math.cos(yaw), s = newState(); // walk at the house from every side
    s.x = h.x - fx * 9 + Math.cos(yaw) * o; s.z = h.z - fz * 9 - Math.sin(yaw) * o; s.y = world.height(s.x, s.z); if (stuck(s)) continue;
    let from = null; const inside = p => { const l = h.local?.(p.x, p.z) ?? { x: p.x - h.x, z: p.z - h.z }; return Math.abs(l.x) < 3 && Math.abs(l.z) < 3; };
    let held = false; for (let i = 0; i < 150 && !s.climb; i++) { const { x, z } = s; step(s, { mx: 0, mz: 1, yaw, pitch: 0, b: held ? BTN.JUMP : 0 }, TICK, world); held = Math.hypot(s.x - x, s.z - z) < .05; }
    if (!s.climb) continue; from = { y: s.y, cy: s.cy }; run(s, yaw, 60, () => 0); assert.equal(s.climb, 0, 'a climb comes to an end'); assert.ok(from.cy - from.y < 2.3); if (inside(s)) ways++;
  }
  if (process.env.SHOW) console.log(ways, 'ways in'); assert.ok(ways > 20, `${ways} ways in`);
});

test('nobody climbs a whole storey or passes through a wall', () => {
  const rnd = mulberry(5); let climbs = 0;
  for (let n = 0; n < 260; n++) {
    const h = world.houses[n % world.houses.length], s = newState(); s.x = h.x + (rnd() - .5) * 18; s.z = h.z + (rnd() - .5) * 18; s.y = Math.max(world.height(s.x, s.z), world.floor(s.x, s.z, h.y + 1)); if (stuck(s)) continue;
    let yaw = rnd() * 6.28, was = 0; for (let i = 0; i < 240; i++) { if (rnd() < .04) yaw = rnd() * 6.28; const y = s.y; step(s, { mx: 0, mz: 1, yaw, pitch: 0, b: BTN.JUMP | (rnd() < .5 ? BTN.SPRINT : 0) }, TICK, world); if (s.climb && !was) { climbs++; assert.ok(s.cy - y < 2.25, 'too high'); } was = s.climb; assert.ok(!stuck(s), `inside a wall at ${[s.x, s.y, s.z].map(v => v.toFixed(2))}`); }
  }
  assert.ok(climbs > 60, `${climbs} climbs`); assert.ok(RADIUS > .3);
});
