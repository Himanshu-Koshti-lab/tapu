import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { PROTO } from '../shared/data.js';
const PORT = 8791, wait = ms => new Promise(r => setTimeout(r, ms));
function client(name, token) { const c = { got: {}, n: 0, ws: new WebSocket(`ws://localhost:${PORT}`), send: o => c.ws.send(JSON.stringify(o)) }; c.ws.on('message', d => { const m = JSON.parse(d); c.got[m.t] = m; if (m.t === 's') c.n++; }); c.ready = new Promise(r => c.ws.on('open', () => { c.send({ t: 'join', v: PROTO, name, outfit: 1, token }); r(); })); return c; }
test('two players share a match, bad input is survived, a dropped player can return', async t => {
  const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT }, cwd: new URL('..', import.meta.url) }); t.after(() => srv.kill());
  await new Promise(r => srv.stdout.once('data', r));
  const a = client('Asha', 'ta'); await a.ready; await wait(80); const b = client('<b>Ravi</b>', 'tb'); await b.ready; await wait(150);
  const hi = await (await fetch(`http://localhost:${PORT}/hello`)).json(); assert.deepEqual([hi.tapu, hi.name, hi.players], [1, 'Asha', 2]);
  assert.equal(b.got.lobby.people.length, 2); assert.equal(b.got.lobby.people[1].name, 'bRavib'); assert.equal(a.got.lobby.host, a.got.you.id);
  b.send({ t: 'start' }); await wait(100); assert.ok(!b.got.start, 'only the host starts');
  a.send({ t: 'opts', mode: 'duo', total: 10 }); a.send({ t: 'start' }); await wait(700);
  assert.equal(a.got.start.roster.length, 10); assert.equal(a.got.start.roster[0].team, a.got.start.roster[1].team); assert.ok(a.n > 12, `snapshots ${a.n}`);
  a.ws.send('{bad'); a.ws.send('null'); a.send({ t: 'i', q: 'x', x: 1e99, z: null, w: {}, p: [], b: -5, a: ['x', 1, 2] }); a.send({ t: 'slot', i: 99 }); a.send({ t: 'heal', k: '__proto__' }); a.send({ t: 'opts', mode: 'constructor' });
  for (let q = 1; q < 90; q++) { a.send({ t: 'i', q, x: 0, z: 1, w: 0, p: 0, b: q > 60 ? 1 : 0 }); await wait(33); }
  assert.ok(a.got.s.me.q >= 80, 'inputs are acknowledged'); const id = b.got.you.id; b.ws.close(); await wait(100); const b2 = client('Ravi', 'tb'); await b2.ready; await wait(200);
  assert.equal(b2.got.you.id, id, 'same seat'); assert.ok(b2.got.s?.me, 'back in the match'); assert.equal(srv.exitCode, null);
  a.send({ t: 'stop' }); await wait(100); assert.ok(a.got.over); a.ws.close(); b2.ws.close();
});
