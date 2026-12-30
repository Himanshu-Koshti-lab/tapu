import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../shared/world.js';
import { step, newState } from '../shared/physics.js';
import { TICK, BTN, MODE, GUNS } from '../shared/data.js';
import { buildNav } from '../server/nav.js';
import { Match } from '../server/match.js';
import { botInput } from '../server/bots.js';
const world = buildWorld(), nav = buildNav(world);
const idle = (o = {}) => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, a: null, ...o });

test('every piece of loot and every house door can be walked to', () => {
  for (const l of world.lootSpots) assert.ok(nav.path(8, -48, l.x, l.z, 3e5), `loot at ${l.x},${l.z}`);
  for (const h of world.houses) assert.ok(nav.path(8, -48, h.door.x, h.door.z, 3e5), `door at ${h.door.x},${h.door.z}`);
});
test('walls stop a sprinting player and stairs lead to the roof', () => {
  const h = world.houses.find(h => h.rot === 0 && h.w === 8 && world.boxes.some(b => b.kind === 'stone' && Math.abs(b.x0 - h.x - 4) < .01 && Math.abs(b.z0 - h.z + 3) < .02)), s = newState(); s.x = h.x - 2.5; s.z = h.z - h.d / 2 - 3; s.y = world.height(s.x, s.z);
  for (let i = 0; i < 60; i++) step(s, idle({ mz: 1, yaw: Math.PI, b: BTN.SPRINT }), TICK, world);
  assert.ok(s.z < h.z - h.d / 2, 'stayed outside');
  const t = newState(); t.x = h.x + h.w / 2 + .75; t.z = h.z - h.d / 2 - .5; t.y = world.height(t.x, t.z);
  let top = 0; for (let i = 0; i < 60; i++) { step(t, idle({ mz: 1, yaw: Math.PI }), TICK, world); top = Math.max(top, t.y - h.y); }
  assert.ok(top > 3, `climbed to ${top}`);
});
test('bot matches always end with one team standing', () => {
  for (const [mode, skill, seed] of [['solo', 'easy', 11], ['solo', 'hard', 12], ['duo', 'normal', 13], ['squad', 'normal', 14]]) {
    const m = new Match({ world, nav, humans: [], mode, skill, total: 20, seed });
    while (!m.over && m.time < 400) { m.update(); m.frame(); }
    assert.ok(m.over, `${mode} finished`); assert.equal(m.standings()[0].place, 1);
    assert.ok(new Set(m.players.filter(p => p.alive).map(p => p.team)).size <= 1);
  }
});
test('an idle player is put out of the plane, lands alive and is caught by the storm', () => {
  const m = new Match({ world, nav, humans: [{ id: 1, name: 'A', outfit: 0 }, { id: 2, name: 'B', outfit: 1 }], total: 2, seed: 3 }), p = m.players[0];
  while (p.s.mode !== MODE.GROUND && m.time < 60) m.update();
  assert.equal(p.s.mode, MODE.GROUND); assert.equal(p.hp, 100);
  while (!m.over && m.time < 420) m.update(); assert.ok(m.over);
});
test('a shot at someone hits them, costs one round, and spares teammates', () => {
  const m = new Match({ world, nav, humans: [{ id: 1, name: 'A', outfit: 0 }, { id: 2, name: 'B', outfit: 1 }], mode: 'solo', total: 2, seed: 5 }), [a, b] = m.players;
  for (const p of [a, b]) Object.assign(p.s, newState()); Object.assign(a.s, { x: 104, z: 92, y: world.height(104, 92) }); Object.assign(b.s, { x: 104, z: 97, y: world.height(104, 97) });
  a.guns[0] = { id: 'toofan', mag: 30 }; a.slot = 0; const at = { x: b.s.x, y: b.s.y + 1.1, z: b.s.z };
  m.act(a, idle({ b: BTN.FIRE, a: at })); assert.equal(a.guns[0].mag, 29); assert.ok(b.hp < 100); assert.equal(a.cd, GUNS.toofan.cd);
  const hp = b.hp; b.team = a.team; a.cd = 0; m.act(a, idle({ b: BTN.FIRE, a: at })); assert.equal(b.hp, hp);
});
test('training: nobody can be hurt, targets come back', () => {
  const m = new Match({ world, nav, humans: [{ id: 1, name: 'A', outfit: 0 }], mode: 'training', seed: 5 }), p = m.players.find(q => q.id === 1), d = m.players.find(q => q.home);
  m.hurt(p, 500, d, 'x'); assert.ok(p.alive); m.hurt(d, 500, p, 'x'); assert.ok(!d.alive); for (let i = 0; i < 100; i++) m.update(); assert.ok(d.alive); assert.equal(m.over, null);
});
test('bots climb to all the loot in the tall buildings and walk back down unhurt', () => {
  assert.ok(world.tall.length >= 4); let n = 0;
  for (const h of world.tall) for (const sp of world.lootSpots.filter(l => l.y > h.y + 1.6 && Math.hypot(l.x - h.x, l.z - h.z) < 7)) {
    const m = new Match({ world, nav, humans: [], total: 1, seed: 7 }), p = m.players[0], at = `floor ${Math.round((sp.y - h.y) / 3.2)} of the block at ${h.x},${h.z}`; m.over = null; m.loot.clear();
    Object.assign(p.s, newState(), { x: h.door.x, z: h.door.z, y: world.height(h.door.x, h.door.z) }); m.drop({ k: 'gun', id2: 'toofan', n: 30 }, sp.x, sp.z, sp.y); n++;
    const go = (done, sec) => { for (let i = 0; i < sec * 30 && !done(); i++) { m.time += TICK; m.pathBudget = 2; m.act(p, botInput(m, p)); m.autoPick(p); } return done(); };
    assert.ok(go(() => p.guns[0], 45), `picked up the gun on ${at}, got to ${JSON.stringify(h.local(p.s.x, p.s.z))} y ${p.s.y - h.y}`);
    p.ai.goal = { x: h.door.x, z: h.door.z }; p.ai.goalT = m.time + 60; assert.ok(go(() => p.s.y < h.y + .5 && Math.hypot(p.s.x - h.door.x, p.s.z - h.door.z) < 2, 45), `came down from ${at}, got to ${JSON.stringify(h.local(p.s.x, p.s.z))} y ${p.s.y - h.y}`);
    assert.equal(p.hp, 100, `unhurt from ${at}`);
  }
  assert.ok(n >= 30, `${n} spots`);
});

test('bots do not fall inside each other on the way down', () => {
  for (const seed of [55, 7, 90, 1025, 2090]) {
    const m = new Match({ world, nav, humans: [], mode: 'solo', total: 20, skill: 'normal', seed }), together = new Map(); let landed = 0;
    for (let i = 0; i < 60 * 60 && landed < 20; i++) {
      m.update(); const air = m.players.filter(p => p.alive && (p.s.mode === MODE.FALL || p.s.mode === MODE.CHUTE)); landed = m.players.filter(p => p.s.mode === MODE.GROUND || !p.alive).length;
      air.forEach((p, a) => air.slice(a + 1).forEach(q => { if (Math.hypot(p.s.x - q.s.x, p.s.y - q.s.y, p.s.z - q.s.z) < 1.2) { const k = `${p.id} and ${q.id}`; together.set(k, (together.get(k) ?? 0) + TICK); } }));
    }
    assert.equal(landed, 20, `seed ${seed}: all are down within a minute`); for (const [who, secs] of together) assert.ok(secs < .3, `seed ${seed}: ${who} were in one place for ${secs.toFixed(1)} s`);
  }
});
