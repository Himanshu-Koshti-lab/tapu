import test from 'node:test';
import assert from 'node:assert/strict';
import { createPace } from '../public/pace.js';

// A pretend screen with a clock that wobbles as a browser's does, and a chip that needs `cost` ms for a picture at full sharpness, a
// third of it whatever the sharpness. `lost`: the share of refreshes that never arrive, whatever the chip does. Runs for `secs` and reports on the second half.
function run(hz, cost, { seed = 1, to = hz, least = .5, lost = 0, secs = 60 } = {}) {
  let t = 1e5, free = t, last = t, rnd = seed, sharp = 0; const r = () => (rnd = rnd * 16807 % 2147483647) / 2147483647, p = createPace(least, () => {}), out = [];
  while (t < 1e5 + secs * 1000) {
    const v = 1000 / (t > 115000 ? to : hz); t += v; if (free > t || r() < lost) continue;
    const dt = p.pace(t + (r() - .5) * (r() < .3 ? Math.min(10, v * .7) : .3), false); if (!dt) continue;
    if (t > 1e5 + secs * 500) { out.push([t - last, dt * 1000]); sharp += p.sharp; } last = t; free = t + cost * (.33 + .67 * p.sharp ** 2) * (.93 + r() * .14) - v * .15;
  }
  const sum = i => out.reduce((n, o) => n + o[i], 0), refresh = 1000 / to;
  return { rate: out.length / (secs / 2), sharp: sharp / out.length, moved: sum(1) / sum(0), wrong: Math.sqrt(out.reduce((n, [a, b]) => n + (a - b) ** 2, 0) / out.length), kinds: new Set(out.map(o => Math.round(o[0] / refresh))) };
}
const SEEDS = [1, 7, 42, 99, 123, 2024, 777, 31337];

test('60 pictures a second on every screen', () => {
  for (const hz of [59.94, 60, 75, 90, 100, 119.88, 120, 144, 165, 240]) for (const seed of SEEDS) {
    const q = run(hz, 3, { seed }), at = `${hz} Hz, seed ${seed}: ${JSON.stringify({ ...q, kinds: [...q.kinds] })}`;
    assert.ok(Math.abs(q.rate - 60) < 1, at); assert.equal(q.sharp, 1, at); assert.ok(Math.abs(q.moved - 1) < .002, at); assert.ok(q.wrong < 1.5, at);
    assert.ok(q.kinds.size <= (Math.abs(hz / 60 - Math.round(hz / 60)) < .05 ? 1 : 2), at); // all the same length where that is possible, and never more than one refresh apart
  }
});

test('60 a second also after the window goes to another screen', () => {
  for (const [hz, to] of [[144, 60], [60, 144], [120, 60], [60, 120], [144, 120]]) for (const seed of SEEDS) { const q = run(hz, 3, { seed, to }); assert.ok(Math.abs(q.rate - 60) < 1, `${hz} to ${to} Hz, seed ${seed}: ${q.rate}`); }
});

test('a chip too slow for 60 gives up sharpness, not pictures', () => {
  for (const hz of [60, 120, 144]) for (const seed of SEEDS) { const q = run(hz, 22, { seed }); assert.ok(q.rate > 57 && q.sharp < 1, `${hz} Hz, seed ${seed}: ${q.rate} at ${q.sharp}`); }
});

test('a screen that loses refreshes by itself: people still move the right distance, and the picture stays sharp', () => {
  for (const lost of [.03, .08, .15]) for (const seed of SEEDS) { const q = run(60, 5, { seed, lost, secs: 300 }), at = `${lost} lost, seed ${seed}: moved ${q.moved}, wrong by ${q.wrong} ms, sharpness ${q.sharp}`; assert.ok(Math.abs(q.moved - 1) < .005 && q.wrong < 2, at); assert.ok(q.sharp > .85, at); }
});
