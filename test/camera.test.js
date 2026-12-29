import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, mulberry } from '../shared/world.js';
import { follow, NEAR } from '../shared/camera.js';
const world = buildWorld();

// Stands people all over the buildings and looks around: no corner of the picture may be behind a wall or out of a window.
test('the camera never looks from the far side of a wall', () => {
  const rnd = mulberry(5); let n = 0, atWall = 0, far = 0;
  for (const h of world.houses) {
    const near = world.boxes.filter(b => b.x1 > h.x - 9 && b.x0 < h.x + 9 && b.z1 > h.z - 9 && b.z0 < h.z + 9);
    for (let i = 0; i < 160; i++) {
      const x = h.x + (rnd() - .5) * 14, z = h.z + (rnd() - .5) * 14, y = h.y + (h.floors ? (rnd() * h.floors | 0) * 3.2 : 0); let gap = 9;
      for (const b of near) if (b.y1 > y + .5 && b.y0 < y + 1.8) gap = Math.min(gap, Math.hypot(x - Math.max(b.x0, Math.min(b.x1, x)), z - Math.max(b.z0, Math.min(b.z1, z))));
      if (gap < .38 || gap > 3) continue;
      for (let k = 0; k < 10; k++) {
        const yaw = rnd() * 6.283, pitch = -1.2 + rnd() * 2, ey = y + (k % 5 ? 1.58 : 1.05), v = follow(world, x, ey, z, yaw, pitch, .52, .18, 3.3), s = Math.sin(pitch), c = Math.cos(pitch);
        for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const e = NEAR - v.dist, q = [v.x + v.f[0] * e + Math.cos(yaw) * a * .17 + Math.sin(yaw) * s * b * .085, v.y + v.f[1] * e + c * b * .085, v.z + v.f[2] * e - Math.sin(yaw) * a * .17 + Math.cos(yaw) * s * b * .085];
          assert.ok(!world.walled([x, ey, z], q), `at ${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)} looking ${yaw.toFixed(2)},${pitch.toFixed(2)}`);
        }
        n++; if (gap < .6) atWall++; if (v.dist > 2.5) far++;
      }
    }
  }
  assert.ok(n > 15000 && atWall > 1000, `${n} views, ${atWall} at a wall`); assert.ok(far / n > .3, `still stands back where there is room: ${(far / n * 100).toFixed(0)}%`);
});
