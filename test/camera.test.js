import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, mulberry } from '../shared/world.js';
import { follow, NEAR, Rig, Spring } from '../shared/camera.js';
import { eyeHeight } from '../shared/physics.js';
import { MODE } from '../shared/data.js';
import { buildNav } from '../server/nav.js';
import { Match } from '../server/match.js';
const world = buildWorld(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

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

test('a spring glides without a jolt, never past its goal, and can tell where it will be', () => {
  const s = new Spring(0); let was = 0, v = 0, jolt = 0; const later = s.after(1, 12, .25);
  for (let i = 0; i < 60; i++) { if (i === 15) assert.ok(Math.abs(s.x - later) < 1e-9); s.to(1, 12, 1 / 60); assert.ok(s.x >= was && s.x <= 1); jolt = Math.max(jolt, Math.abs(s.x - was - v)); v = s.x - was; was = s.x; }
  assert.ok(s.x > .999 && jolt < .05, `reached ${s.x}, worst jolt ${jolt}`);
  const r = new Spring(3); for (let i = 0; i < 90; i++) r.turn(-3, 12, 1 / 60); assert.ok(Math.abs(wrap(r.x + 3)) < .001 && r.x > 3, 'takes the short way round');
});

// Follows bots through matches at 60 pictures a second, the way the demo does.
test('the camera behind a bot stays on its side of the walls and seldom jumps', () => {
  const nav = buildNav(world); let pics = 0, jumps = 0;
  for (const [seed, from] of [[55, 40], [7, 60], [90, 70]]) {
    const m = new Match({ world, nav, humans: [], mode: 'solo', total: 20, skill: 'normal', seed }), tick = () => { m.update(); m.ev.length = 0; for (const p of m.players) p.pe.length = 0; };
    while (m.time < from) tick();
    const at = p => ({ x: p.s.x, y: p.s.y, z: p.s.z, yaw: p.yaw }), all = m.players.filter(p => p.alive && p.s.mode === MODE.GROUND).slice(0, 5).map(p => ({ p, rig: new Rig(), yaw: new Spring(p.yaw), eye: new Spring(1.58), a: at(p), b: at(p), cam: [] }));
    for (let n = 0; n < 1200; n++) {
      if (n % 2 === 0) { tick(); for (const f of all) { f.a = f.b; f.b = at(f.p); } }
      for (const { p, rig, yaw, eye, a, b, cam } of all) if (p.alive) {
        const k = n % 2 / 2, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, to = a.yaw + wrap(b.yaw - a.yaw) * k, w = yaw.turn(to, 5, 1 / 60);
        const y = rig.feet(world, { x, y: a.y + (b.y - a.y) * k, z, ground: p.s.ground }, !p.s.climb, 1 / 60) + eye.to(eyeHeight(p.s), 14, 1 / 60), v = rig.place(world, x, y, z, w, -.22, .5, .12, p.s.climb ? .9 : 4.6, 1 / 60, t => yaw.after(to, 5, t));
        assert.ok(!world.walled([x, y, z], [v.x, v.y, v.z]), `match ${seed}, ${p.name}, picture ${n}`); cam.push([v.x, v.y, v.z]); if (cam.length < 12) continue;
        const [q, r, s] = cam.slice(-3); pics++; if (Math.hypot(...s.map((c, i) => c - 2 * r[i] + q[i])) > .3) jumps++;
      }
    }
  }
  assert.ok(pics > 12000, `${pics} pictures`);
  assert.ok(jumps / pics < 1 / 400, `${jumps} jumps in ${pics} pictures`); // 1 in 283 before the camera looked ahead, 1 in 601 since
});
