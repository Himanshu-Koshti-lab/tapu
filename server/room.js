// One room of players: lobby, match and reconnects. Knows nothing about sockets or files,
// so the same code runs in Node on a laptop and in a worker inside the Android app.
import { buildWorld } from '../shared/world.js';
import { MODES, OUTFITS, TICK, PROTO } from '../shared/data.js';
import { buildNav } from './nav.js';
import { Match } from './match.js';
import { SKILL } from './bots.js';

const MAX = 24;
const num = (v, lo, hi) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0;
const point = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? { x: a[0], y: a[1], z: a[2] } : null;

export class Room {
  constructor({ addresses }) {
    this.addresses = addresses; this.world = buildWorld(); this.nav = buildNav(this.world);
    this.people = new Map(); this.nextId = 1; this.match = null; this.endTimer = 0; this.opts = { mode: 'solo', total: 16, skill: 'normal' };
    let due = performance.now();
    this.timer = setInterval(() => { // 30 steps a second, catching up after a slow moment
      const now = performance.now(); if (now - due > 500) due = now;
      while (due <= now) { due += TICK * 1000; this.step(); }
    }, 8);
  }
  send(c, o) { c.conn?.send(typeof o === 'string' ? o : JSON.stringify(o)); }
  all(o) { const s = JSON.stringify(o); for (const c of this.people.values()) this.send(c, s); }
  here() { return [...this.people.values()].filter(c => c.conn); }
  host() { return this.here()[0]?.id ?? 0; }
  hello() { const h = this.here(); return { tapu: 1, v: PROTO, name: h[0]?.name ?? '', players: h.length, busy: !!this.match }; }
  lobby() {
    const m = this.match;
    this.all({ t: 'lobby', host: this.host(), opts: this.opts, max: MAX, urls: this.addresses(), busy: m ? m.mode : '', people: this.here().map(c => ({ id: c.id, name: c.name, outfit: c.outfit })) });
    this.changed?.();
  }
  start(mode) {
    const { world, nav, opts } = this;
    this.match = new Match({ world, nav, humans: this.here(), mode, total: opts.total, skill: opts.skill, seed: Math.random() * 2 ** 31 | 0 });
    this.endTimer = 0; this.lobby(); for (const c of this.here()) this.send(c, this.match.hello(c.id));
  }
  stop() { this.match = null; this.all({ t: 'over' }); this.lobby(); }

  // conn: { send(text), close(code, reason) }. Returns what the transport should call.
  connect(conn) {
    let me = null;
    return {
      message: raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m && typeof m === 'object') me = this.handle(m, me, conn) ?? me; },
      close: () => { if (me && me.conn === conn) { me.conn = null; me.gone = Date.now(); this.lobby(); } },
    };
  }
  handle(m, me, conn) {
    const { opts } = this;
    if (m.t === 'join') {
      if (me) return;
      if (m.v !== PROTO) { conn.send(JSON.stringify({ t: 'old' })); return conn.close(4002, 'version'); }
      const name = String(m.name ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14) || 'Player';
      const token = String(m.token ?? '').slice(0, 40), back = token && [...this.people.values()].find(c => c.token === token);
      if (back) { back.conn?.close(4001, 'opened elsewhere'); me = back; } // same device again: same seat
      else {
        if (this.here().length >= MAX) { conn.send(JSON.stringify({ t: 'full' })); return conn.close(4003, 'full'); }
        me = { id: this.nextId++, token }; this.people.set(me.id, me);
      }
      Object.assign(me, { conn, name, outfit: num(m.outfit, 0, OUTFITS.length - 1) | 0, gone: 0 });
      this.send(me, { t: 'you', id: me.id }); this.lobby();
      if (this.match) {
        const known = this.match.players.some(p => p.id === me.id);
        if (!known && this.match.training) this.match.add(me, 1);
        if (!known) for (const c of this.here()) this.send(c, { t: 'roster', roster: this.match.roster() });
        this.send(me, this.match.hello(me.id));
      }
      return me;
    }
    if (!me || me.conn !== conn) return;
    const { match } = this, boss = me.id === this.host();
    if (m.t === 'look' && !match) { me.outfit = num(m.outfit, 0, OUTFITS.length - 1) | 0; this.lobby(); return; }
    if (m.t === 'opts' && boss) {
      if (Object.hasOwn(MODES, m.mode)) opts.mode = m.mode;
      if (Object.hasOwn(SKILL, m.skill)) opts.skill = m.skill;
      if (Number.isFinite(m.total)) opts.total = num(m.total, 2, MAX) | 0;
      this.lobby(); return;
    }
    if (m.t === 'start' && !match && boss) { this.start(m.training ? 'training' : opts.mode); return; }
    if (m.t === 'stop' && match && boss) { this.stop(); return; }
    const p = match?.players.find(q => q.id === me.id); if (!p) return;
    if (m.t === 'i') {
      if (p.inputs.length < 12) p.inputs.push({ seq: num(m.q, 0, 1e9), mx: num(m.x, -1, 1), mz: num(m.z, -1, 1), yaw: num(m.w, -1e4, 1e4), pitch: num(m.p, -1.55, 1.55), b: num(m.b, 0, 31) | 0, a: point(m.a), rt: num(m.r, match.time - .4, match.time) });
    } else if (m.t === 'slot') match.setSlot(p, m.i);
    else if (m.t === 'reload') match.reload(p);
    else if (m.t === 'pick') match.pick(p, m.id);
    else if (m.t === 'heal') match.heal(p, m.k);
    else if (m.t === 'bomb') { const a = point(m.a); if (a) match.throwBomb(p, a); }
    else if (m.t === 'mark') { const x = num(m.x, -256, 256), z = num(m.z, -256, 256); for (const c of this.here()) if (match.players.find(q => q.id === c.id)?.team === p.team) this.send(c, { t: 'mark', id: me.id, x, z }); }
  }
  step() {
    for (const c of this.people.values()) if (!c.conn && Date.now() - c.gone > 30000) { this.people.delete(c.id); this.match?.remove(c.id); }
    const m = this.match; if (!m) return;
    if (!this.people.size) { this.match = null; return; }
    m.update();
    const f = m.frame(); for (const c of this.here()) this.send(c, f + m.mine(c.id));
    if (m.over && !this.endTimer) { this.endTimer = Date.now(); this.all({ t: 'end', team: m.over.team, table: m.standings() }); }
    if (this.endTimer && Date.now() - this.endTimer > 20000) this.stop();
  }
}
