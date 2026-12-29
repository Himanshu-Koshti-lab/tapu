// One round, decided entirely here: browsers only send inputs and draw the result.
import { TICK, BTN, MODE, GUNS, GUN_IDS, FISTS, HEAD_MULT, AMMO, HEALS, VESTS, VEST_ABSORB, BOMB, PLANE, STORM, STORM_START, MODES } from '../shared/data.js';
import { mulberry, raySphere, rayCyl, PLACES } from '../shared/world.js';
import { step, newState, eyeHeight, bodyHeight } from '../shared/physics.js';
import { botInput, newMind, BOT_NAMES } from './bots.js';

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;
const IDLE = { mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, a: null };

export class Match {
  constructor({ world, nav, humans, mode = 'solo', total = 16, skill = 'normal', seed = Date.now() | 0 }) {
    Object.assign(this, { world, nav, mode, skill, seed });
    this.training = mode === 'training';
    this.rnd = mulberry(seed);
    this.time = 0; this.tick = 0; this.ev = []; this.loot = new Map(); this.lootId = 1; this.bombs = []; this.bombId = 1;
    this.players = []; this.over = null; this.pathBudget = 0; this.respawn = [];
    const a = this.rnd() * Math.PI * 2, off = (this.rnd() - .5) * 110, vx = Math.cos(a), vz = Math.sin(a);
    this.path = { x: -vx * PLANE.reach - vz * off, z: -vz * PLANE.reach + vx * off, vx: vx * PLANE.speed, vz: vz * PLANE.speed, y: PLANE.y, open: PLANE.open };
    this.storm = { x: 0, z: 0, r: STORM_START, nx: 0, nz: 0, nr: STORM_START, left: STORM[0].wait, moving: false, phase: 0, dps: 1 };
    if (this.training) Object.assign(this.storm, { r: 9999, nr: 9999, left: 0 }); else this.nextCircle();

    const size = MODES[mode]?.size ?? 1;
    humans.forEach((h, i) => this.add(h, this.training ? 1 : Math.floor(i / size) + 1));
    if (this.training) this.setTraining();
    else {
      const names = [...BOT_NAMES].sort(() => this.rnd() - .5);
      for (let i = humans.length; i < Math.max(total, humans.length); i++) this.add({ id: 1000 + i, name: names[i % names.length], outfit: this.rnd() * 8 | 0, bot: true }, Math.floor(i / size) + 1);
      this.scatter();
    }
  }

  add(h, team) {
    const p = {
      id: h.id, name: h.name, outfit: h.outfit, bot: !!h.bot, team, s: newState(), yaw: 0, pitch: 0, b: 0, hp: 100, vest: 0, guns: [null, null], slot: 2,
      ammo: { light: 0, heavy: 0, shell: 0 }, heals: { chai: this.training ? 2 : 1, thali: 0 }, bombs: 0, cd: 0, reload: 0, healing: null, kills: 0, dealt: 0,
      alive: true, inputs: [], seq: 0, starve: 0, last: IDLE, hist: [], lastShot: -9, lastHitBy: 0, pe: [], place: 0, diedAt: 0, bloom: 0, god: false,
    };
    if (p.bot) p.ai = newMind(this.skill);
    if (!this.training) { p.s.mode = MODE.ABOARD; p.s.x = this.path.x; p.s.z = this.path.z; p.s.y = this.path.y; p.s.ground = 0; }
    else { p.god = true; for (const k in p.ammo) p.ammo[k] = AMMO[k].max; this.placeTrainee(p); }
    this.players.push(p); return p;
  }
  remove(id) { const p = this.players.find(q => q.id === id); if (!p) return; if (this.training) { this.players = this.players.filter(q => q !== p); this.ev.push(['gone', id]); } else if (p.alive) this.die(p, null, 'left'); }

  // ---- training ground: every gun on a rack, dummies at set distances
  placeTrainee(p) { const m = PLACES[2], n = this.players.length; p.s.x = m.x + [0, -2, 2, -4, 4][n % 5]; p.s.z = m.z + 8; p.s.y = this.world.height(p.s.x, p.s.z); p.yaw = Math.PI; }
  setTraining() {
    const m = PLACES[2];
    this.rack = GUN_IDS.map((id, i) => ({ k: 'gun', id2: id, n: GUNS[id].mag, x: m.x - 4 + i * 2, z: m.z + 12 }))
      .concat(['light', 'heavy', 'shell'].map((id, i) => ({ k: 'ammo', id2: id, n: AMMO[id].max, x: m.x - 2 + i * 2, z: m.z + 14 })),
        [{ k: 'bomb', n: 4, x: m.x + 5, z: m.z + 14 }, { k: 'heal', id2: 'chai', n: 2, x: m.x - 5, z: m.z + 14 }, { k: 'vest', n: 120, x: m.x + 7, z: m.z + 13 }]);
    this.rack.forEach(l => this.drop({ ...l }, l.x, l.z));
    let n = 0;
    for (const [dz, k, gap] of [[26, 3, 3.5], [44, 3, 6], [66, 3, 8], [92, 2, 10]]) for (let i = 0; i < k; i++) {
      let x = m.x + (i - (k - 1) / 2) * gap, z = m.z + dz;
      for (let t = 0; t < 30 && !this.nav.isOpen(x, z); t++) { x += (this.rnd() - .5) * 4; z += (this.rnd() - .5) * 4; }
      const d = this.add({ id: 900 + n, name: `Target ${dz - 12} m`, outfit: n % 8, bot: true }, 99);
      d.god = false; d.ai = newMind('easy', { dummy: true, pace: i === 1 }); d.home = { x, z }; d.yaw = d.ai.inp.yaw = 0; n++;
      Object.assign(d.s, { x, z, y: this.world.height(x, z) });
    }
  }

  // ---- loot
  drop(l, x, z, y) {
    l.id = this.lootId++; l.x = r2(x); l.z = r2(z);
    l.y = r2(y ?? this.world.height(x, z));
    this.loot.set(l.id, l); this.ev.push(['loot', this.packLoot(l)]); return l;
  }
  packLoot(l) { return [l.id, l.k, l.id2 ?? '', l.n, l.x, l.y, l.z]; }
  scatter() {
    const R = this.rnd, pick = o => { let t = R() * Object.values(o).reduce((a, b) => a + b); for (const k in o) if ((t -= o[k]) < 0) return k; };
    for (const sp of this.world.lootSpots) {
      if (R() > (sp.rich ? .93 : .7)) continue;
      const k = pick(sp.rich ? { gun: 52, vest: 14, heal: 20, ammo: 8, bomb: 6 } : { gun: 30, vest: 9, heal: 28, ammo: 22, bomb: 11 });
      if (k === 'gun') {
        const id = pick({ chidiya: 22, makkhi: 26, toofan: 25, dhamaka: 17, garud: 10 }), am = GUNS[id].ammo;
        this.drop({ k, id2: id, n: GUNS[id].mag }, sp.x, sp.z, sp.y);
        this.drop({ k: 'ammo', id2: am, n: AMMO[am].n }, sp.x + .7, sp.z + .3, sp.y);
        if (R() < .5) this.drop({ k: 'ammo', id2: am, n: AMMO[am].n }, sp.x + .1, sp.z + .8, sp.y);
      } else if (k === 'vest') this.drop({ k, n: R() < .3 ? VESTS[2] : VESTS[1] }, sp.x, sp.z, sp.y);
      else if (k === 'heal') this.drop({ k, id2: R() < .22 ? 'thali' : 'chai', n: 1 }, sp.x, sp.z, sp.y);
      else if (k === 'ammo') { const id = pick({ light: 4, heavy: 4, shell: 2 }); this.drop({ k, id2: id, n: AMMO[id].n }, sp.x, sp.z, sp.y); }
      else this.drop({ k, n: 2 }, sp.x, sp.z, sp.y);
    }
  }
  take(p, l) {
    if (l.k === 'ammo') { const room = AMMO[l.id2].max - p.ammo[l.id2]; if (room <= 0) return false; p.ammo[l.id2] += Math.min(room, l.n); }
    else if (l.k === 'heal') { if (p.heals[l.id2] >= HEALS[l.id2].max) return false; p.heals[l.id2] = Math.min(HEALS[l.id2].max, p.heals[l.id2] + l.n); }
    else if (l.k === 'bomb') { if (p.bombs >= BOMB.max) return false; p.bombs = Math.min(BOMB.max, p.bombs + l.n); }
    else if (l.k === 'vest') { if (l.n <= p.vest) return false; p.vest = l.n; }
    else if (l.k === 'gun') {
      let i = p.guns.indexOf(null);
      if (i < 0) { i = p.slot < 2 ? p.slot : 0; const g = p.guns[i]; this.drop({ k: 'gun', id2: g.id, n: g.mag }, p.s.x, p.s.z, p.s.y); }
      p.guns[i] = { id: l.id2, mag: l.n };
      if (p.slot === 2 || p.slot === i) { p.slot = i; p.cd = 8; p.reload = 0; }
    }
    this.loot.delete(l.id); this.ev.push(['took', l.id, p.id]);
    p.pe.push(['got', l.k, l.id2 ?? '', l.n]);
    if (this.training) { const o = this.rack.find(r => r.k === l.k && r.id2 === l.id2 && Math.hypot(r.x - l.x, r.z - l.z) < .5); if (o) this.respawn.push([this.time + 1.5, o]); }
    return true;
  }
  reach(p, l, r) { return Math.abs(l.y - p.s.y) < 1.8 && (l.x - p.s.x) ** 2 + (l.z - p.s.z) ** 2 < r * r; }
  autoPick(p) {
    for (const l of this.loot.values()) if (this.reach(p, l, 1.5)) { if (l.k === 'gun' && (!p.guns.includes(null) || p.guns.some(g => g?.id === l.id2))) continue; this.take(p, l); }
  }
  pick(p, id) { // the pick-up key: swap for the gun at your feet
    let best = null, bd = 9;
    for (const l of this.loot.values()) if (l.k === 'gun' && this.reach(p, l, 2.6)) { const d = l.id === id ? -1 : Math.hypot(l.x - p.s.x, l.z - p.s.z); if (d < bd) { bd = d; best = l; } }
    if (best) this.take(p, best);
  }

  // ---- things a player can do
  setSlot(p, i) { if (!p.alive || i === p.slot || (i < 2 && !p.guns[i]) || i < 0 || i > 2) return; p.slot = i; p.reload = 0; p.healing = null; p.cd = Math.max(p.cd, 9); }
  reload(p) { const g = p.guns[p.slot]; if (!p.alive || !g || p.reload || g.mag >= GUNS[g.id].mag || !p.ammo[GUNS[g.id].ammo]) return; p.reload = GUNS[g.id].reload; p.healing = null; this.ev.push(['rl', p.id]); }
  heal(p, k) {
    if (!p.alive || p.healing || p.s.mode !== MODE.GROUND) return;
    if (!HEALS[k]) k = p.hp < 45 && p.heals.thali ? 'thali' : p.heals.chai ? 'chai' : 'thali';
    if (!p.heals[k] || p.hp >= 100) return;
    p.healing = { k, t: HEALS[k].time }; p.reload = 0;
  }
  throwBomb(p, at) {
    if (!p.alive || !p.bombs || p.s.mode !== MODE.GROUND || p.s.climb || p.cd > 0) return;
    const o = { x: p.s.x, y: p.s.y + eyeHeight(p.s) + .15, z: p.s.z }; let dx = at.x - o.x, dy = at.y - o.y, dz = at.z - o.z; const l = Math.hypot(dx, dy, dz) || 1;
    const v = BOMB.speed; dx /= l; dy = dy / l + .22; dz /= l;
    if (!this.training) p.bombs--;
    p.cd = 16; p.healing = null; p.reload = 0;
    this.bombs.push({ id: this.bombId++, ...o, vx: dx * v + p.s.vx * .4, vy: dy * v, vz: dz * v + p.s.vz * .4, t: BOMB.fuse, by: p });
    this.ev.push(['thr', p.id]);
  }

  act(p, inp) {
    p.b = inp.b; p.yaw = inp.yaw; p.pitch = inp.pitch;
    step(p.s, inp, TICK, this.world, this.path);
    if (p.s.impact > 13.5) this.hurt(p, (p.s.impact - 13.5) * 9, null, 'fall');
    if (p.cd > 0) p.cd--;
    p.bloom = Math.max(0, p.bloom - TICK * 3.2);
    if (!p.alive || p.s.mode !== MODE.GROUND || p.s.climb) return;
    const g = p.guns[p.slot], W = g && GUNS[g.id];
    if (p.healing) {
      if (inp.b & BTN.FIRE) p.healing = null;
      else if ((p.healing.t -= TICK) <= 0) { const H = HEALS[p.healing.k]; p.hp = Math.min(100, p.hp + H.hp); p.heals[p.healing.k]--; p.pe.push(['healed', H.hp]); p.healing = null; }
    }
    if (p.reload) {
      if ((p.reload -= TICK) <= 0) { p.reload = 0; if (W) { const n = Math.min(W.mag - g.mag, p.ammo[W.ammo]); g.mag += n; if (!this.training) p.ammo[W.ammo] -= n; } }
    } else if (inp.b & BTN.FIRE && p.cd <= 0) {
      if (!g) this.punch(p, inp);
      else if (g.mag > 0) this.fire(p, inp, g, W);
      else this.reload(p);
    }
  }
  aimDir(p, inp, o) {
    let dx, dy, dz, l = 0;
    if (inp.a) { dx = inp.a.x - o.x; dy = inp.a.y - o.y; dz = inp.a.z - o.z; l = Math.hypot(dx, dy, dz); }
    if (l < .6) { const c = Math.cos(inp.pitch); dx = -Math.sin(inp.yaw) * c; dy = Math.sin(inp.pitch); dz = -Math.cos(inp.yaw) * c; l = 1; }
    return [dx / l, dy / l, dz / l];
  }
  // Where someone was when the shooter saw them, so a hit on screen is a hit here.
  then(q, t) {
    const h = q.hist; if (!t || !h.length) return q.s;
    for (let i = h.length - 1; i > 0; i--) if (h[i - 1].t <= t && t <= h[i].t) { const a = h[i - 1], b = h[i], k = (t - a.t) / (b.t - a.t || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, crouch: b.crouch }; }
    return t < h[0].t ? h[0] : q.s;
  }
  trace(p, o, d, max, rt) {
    let t = this.world.ray(o.x, o.y, o.z, ...d, max), who = null, head = false;
    for (const q of this.players) {
      if (q === p || !q.alive || q.team === p.team || q.s.mode === MODE.ABOARD) continue;
      const s = p.bot ? q.s : this.then(q, rt), H = bodyHeight(s);
      const a = raySphere(s.x, s.y + H - .17, s.z, .21, o.x, o.y, o.z, ...d), b = rayCyl(s.x, s.z, .36, s.y, s.y + H - .34, o.x, o.y, o.z, ...d);
      const m = Math.min(a, b); if (m < t) { t = m; who = q; head = a <= b; }
    }
    return { t, who, head };
  }
  fire(p, inp, g, W) {
    g.mag--; p.cd = W.cd; p.lastShot = this.time;
    const o = { x: p.s.x, y: p.s.y + eyeHeight(p.s), z: p.s.z }, base = this.aimDir(p, inp, o), aim = inp.b & BTN.AIM;
    const move = Math.hypot(p.s.vx, p.s.vz) / 6.9;
    let sp = (aim ? W.aimSpread : W.spread) * (1 + move * 1.3 + p.bloom) * (p.s.crouch ? .72 : 1) * (p.s.ground ? 1 : 2);
    p.bloom = Math.min(1.4, p.bloom + W.cd * .035);
    const ends = [], tally = new Map();
    for (let i = 0; i < (W.pellets || 1); i++) {
      const a = this.rnd() * 6.283, r = Math.sqrt(this.rnd()) * sp, d = [base[0] + Math.cos(a) * r * base[2] + 0, base[1] + Math.sin(a) * r, base[2] - Math.cos(a) * r * base[0]];
      const l = Math.hypot(...d); d[0] /= l; d[1] /= l; d[2] /= l;
      const h = this.trace(p, o, d, 420, inp.rt);
      ends.push(r1(o.x + d[0] * h.t), r1(o.y + d[1] * h.t), r1(o.z + d[2] * h.t), h.who ? 2 : h.t < 419 ? 1 : 0);
      if (h.who) {
        const fall = h.t <= W.near ? 1 : Math.max(.35, 1 - (h.t - W.near) / (W.far - W.near) * .65);
        const e = tally.get(h.who) ?? { dmg: 0, head: false }; e.dmg += W.dmg * fall * (h.head ? HEAD_MULT : 1); e.head ||= h.head; tally.set(h.who, e);
      }
    }
    this.ev.push(['shot', p.id, GUN_IDS.indexOf(g.id), r1(o.x), r1(o.y), r1(o.z), ends]);
    for (const [q, e] of tally) this.hurt(q, e.dmg, p, W.name, e.head);
  }
  punch(p, inp) {
    p.cd = FISTS.cd; this.ev.push(['punch', p.id]);
    const o = { x: p.s.x, y: p.s.y + eyeHeight(p.s), z: p.s.z }, d = this.aimDir(p, inp, o);
    let best = null, bd = FISTS.range;
    for (const q of this.players) {
      if (q === p || !q.alive || q.team === p.team) continue;
      const s = this.then(q, inp.rt), dx = s.x - o.x, dz = s.z - o.z, l = Math.hypot(dx, dz);
      if (l < bd && Math.abs(s.y - p.s.y) < 1.6 && (dx * d[0] + dz * d[2]) / (l || 1) > .5) { bd = l; best = q; }
    }
    if (best) this.hurt(best, FISTS.dmg, p, 'Fists');
  }
  hurt(p, dmg, by, how, head = false) {
    if (!p.alive || this.over) return;
    if (by) { p.lastHitBy = by.id; p.lastHitT = this.time; }
    if (p.god) { p.pe.push(['hurt', 1, by ? r1(by.s.x) : null, by ? r1(by.s.z) : null]); return; }
    if (by && p.vest > 0 && how !== 'storm') { const a = Math.min(p.vest, dmg * VEST_ABSORB); p.vest -= a; dmg -= a; if (p.vest < 1) p.vest = 0; }
    const real = Math.min(p.hp, dmg); p.hp -= dmg;
    if (p.healing && by) p.healing = null;
    if (by && by !== p) { by.dealt += real; by.pe.push(['hit', Math.round(dmg), head ? 1 : 0, p.hp <= 0 ? 1 : 0, r1(p.s.x), r1(p.s.y + bodyHeight(p.s)), r1(p.s.z)]); }
    p.pe.push(['hurt', Math.round(dmg), by ? r1(by.s.x) : null, by ? r1(by.s.z) : null]);
    if (p.hp <= 0) this.die(p, by, how, head);
  }
  die(p, by, how, head = false) {
    p.alive = false; p.hp = 0; p.diedAt = this.time; p.healing = null;
    // Caught by the storm or a fall right after being shot: the shooter gets it.
    if (!by && this.time - (p.lastHitT ?? -99) < 8) by = this.players.find(q => q.id === p.lastHitBy);
    if (by && by !== p && !this.training) by.kills++;
    const alive = this.players.filter(q => q.alive), teams = new Set(alive.map(q => q.team));
    this.ev.push(['kill', by && by !== p ? by.id : 0, p.id, how, head ? 1 : 0, alive.length, r1(p.s.x), r1(p.s.y), r1(p.s.z)]);
    if (this.training) { if (p.home) this.respawn.push([this.time + 2.5, p]); return; }
    p.place = teams.size + (teams.has(p.team) ? 0 : 1);
    if (!teams.has(p.team)) for (const q of this.players) if (q.team === p.team) q.place = p.place;
    // Everything they carried lands in a ring.
    const items = p.guns.filter(Boolean).map(g => ({ k: 'gun', id2: g.id, n: g.mag }));
    for (const k in p.ammo) if (p.ammo[k]) items.push({ k: 'ammo', id2: k, n: p.ammo[k] });
    for (const k in p.heals) if (p.heals[k]) items.push({ k: 'heal', id2: k, n: p.heals[k] });
    if (p.vest > 15) items.push({ k: 'vest', n: Math.round(p.vest) });
    if (p.bombs) items.push({ k: 'bomb', n: p.bombs });
    if (p.s.mode === MODE.GROUND) items.forEach((l, i) => {
      const a = i / items.length * 6.28; let x = p.s.x + Math.cos(a) * 1.1, z = p.s.z + Math.sin(a) * 1.1;
      if (!this.world.clear({ x: p.s.x, y: p.s.y + .7, z: p.s.z }, { x, y: p.s.y + .7, z })) { x = p.s.x; z = p.s.z; }
      this.drop(l, x, z, p.s.y);
    });
  }

  // ---- the monsoon
  nextCircle() {
    const st = this.storm, P = STORM[st.phase]; if (!P) return;
    st.nr = P.r; st.left = P.wait; st.moving = false; st.dps = P.dps;
    const slack = Math.max(0, st.r - P.r) * (st.phase ? .8 : .62);
    for (let i = 0; i < 40; i++) {
      const a = this.rnd() * 6.283, r = Math.sqrt(this.rnd()) * slack; st.nx = st.x + Math.cos(a) * r; st.nz = st.z + Math.sin(a) * r;
      if (this.world.height(st.nx, st.nz) > 2 && Math.hypot(st.nx, st.nz) < 165) break;
    }
  }
  fog(s) { return Math.hypot(s.x - this.storm.x, s.z - this.storm.z) > this.storm.r; }
  stormTick() {
    const st = this.storm, P = STORM[st.phase]; if (this.training || !P) return this.stormBite();
    st.left -= TICK;
    if (!st.moving && st.left <= 0) { st.moving = true; st.left = P.shrink; st.from = { x: st.x, z: st.z, r: st.r }; this.ev.push(['storm', st.phase]); }
    else if (st.moving) {
      const k = Math.min(1, 1 - st.left / P.shrink), f = st.from;
      st.x = f.x + (st.nx - f.x) * k; st.z = f.z + (st.nz - f.z) * k; st.r = f.r + (st.nr - f.r) * k;
      if (k >= 1) { st.phase++; if (STORM[st.phase]) this.nextCircle(); else { st.moving = false; st.left = 0; } }
    }
    this.stormBite();
  }
  stormBite() {
    if (this.training || this.tick % 30) return;
    for (const p of this.players) if (p.alive && p.s.mode === MODE.GROUND && this.fog(p.s)) this.hurt(p, this.storm.dps, null, 'storm');
  }

  bombTick() {
    for (const b of this.bombs) {
      b.t -= TICK; b.vy -= 16 * TICK;
      const v = Math.hypot(b.vx, b.vy, b.vz), d = v * TICK;
      if (d > .001) {
        const hit = this.world.ray(b.x, b.y, b.z, b.vx / v, b.vy / v, b.vz / v, d + .12);
        if (hit < d + .1) { // bounce off whichever axis is blocked
          const free = (x, y, z) => this.world.ray(b.x, b.y, b.z, x, y, z, .35) >= .34;
          let any = false;
          if (!free(Math.sign(b.vx) || 1, 0, 0)) { b.vx *= -.4; any = true; } if (!free(0, 0, Math.sign(b.vz) || 1)) { b.vz *= -.4; any = true; }
          if (!free(0, Math.sign(b.vy) || 1, 0) || !any) { b.vy *= -.32; b.vx *= .62; b.vz *= .62; }
        } else { b.x += b.vx * TICK; b.y += b.vy * TICK; b.z += b.vz * TICK; }
        b.y = Math.max(b.y, this.world.height(b.x, b.z) + .12);
      }
      if (b.t <= 0) {
        this.ev.push(['boom', r1(b.x), r1(b.y), r1(b.z)]);
        for (const q of this.players) {
          if (!q.alive || (q.team === b.by.team && q !== b.by)) continue;
          const c = { x: q.s.x, y: q.s.y + .9, z: q.s.z }, dd = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z);
          if (dd < BOMB.radius && this.world.clear({ x: b.x, y: b.y + .3, z: b.z }, c)) this.hurt(q, BOMB.dmg * (1 - (dd / BOMB.radius) ** 1.4 * .85) * (q === b.by ? .6 : 1), b.by, BOMB.name);
        }
      }
    }
    this.bombs = this.bombs.filter(b => b.t > 0);
  }

  update() {
    this.time += TICK; this.tick++; this.pathBudget = 2;
    const pt = this.time * PLANE.speed / (PLANE.reach * 2);
    for (const p of this.players) {
      if (!p.alive) { p.inputs.length = 0; continue; }
      if (p.s.mode === MODE.ABOARD) {
        // Everyone rides together; the last stretch puts out whoever is still aboard.
        const past = p.s.x * this.path.vx + p.s.z * this.path.vz > 0 && Math.hypot(p.s.x, p.s.z) > this.path.open - 6;
        if (past || pt > 1) { p.s.mode = MODE.FALL; p.s.vx = this.path.vx; p.s.vz = this.path.vz; p.s.vy = 0; }
      }
      if (p.bot) { this.act(p, botInput(this, p)); continue; }
      let n = 0;
      while (p.inputs.length && n < 3 && p.alive) { // one step per input; a few extra when catching up
        if (n && p.inputs.length < 3) break;
        const i = p.inputs.shift(); p.seq = i.seq; p.last = i; this.act(p, i); n++;
      }
      if (n) p.starve = 0;
      else if (++p.starve > 8) this.act(p, { ...p.last, mx: 0, mz: 0, b: 0 }); // connection stalled: gravity still applies
    }
    if (this.tick % 3 === 0) for (const p of this.players) if (p.alive && p.s.mode === MODE.GROUND && !p.ai?.dummy) this.autoPick(p);
    this.bombTick(); this.stormTick();
    for (const p of this.players) { p.hist.push({ t: this.time, x: p.s.x, y: p.s.y, z: p.s.z, crouch: p.s.crouch }); if (p.hist.length > 20) p.hist.shift(); }
    if (this.respawn.length) this.respawn = this.respawn.filter(([t, o]) => {
      if (t > this.time) return true;
      if (o.home) { o.alive = true; o.hp = 100; Object.assign(o.s, newState(), { x: o.home.x, z: o.home.z, y: this.world.height(o.home.x, o.home.z) }); } else this.drop({ ...o }, o.x, o.z);
      return false;
    });
    if (!this.training && !this.over) {
      const teams = new Set(this.players.filter(p => p.alive).map(p => p.team));
      if (teams.size <= 1) {
        const team = [...teams][0] ?? this.players.reduce((a, b) => b.diedAt > a.diedAt ? b : a).team;
        for (const p of this.players) if (p.team === team) p.place = 1;
        this.over = { team, at: this.time };
      }
    }
  }

  // ---- what goes over the network
  hello(id) {
    return { t: 'start', mode: this.mode, you: id, path: this.path, tm: this.time, loot: [...this.loot.values()].map(l => this.packLoot(l)), roster: this.roster() };
  }
  roster() { return this.players.map(p => ({ id: p.id, name: p.name, outfit: p.outfit, team: p.team, bot: p.bot })); }
  standings() { return this.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, team: p.team, kills: p.kills, dealt: Math.round(p.dealt), place: p.place || 1 })).sort((a, b) => a.place - b.place || b.kills - a.kills); }
  frame() {
    const st = this.storm, ps = [];
    for (const p of this.players) if (p.alive) {
      const s = p.s, g = p.guns[p.slot];
      ps.push([p.id, r2(s.x), r2(s.y), r2(s.z), r2(p.yaw), r2(p.pitch), s.crouch | (p.b & BTN.AIM ? 2 : 0) | s.mode << 2 | (s.ground ? 16 : 0) | (p.healing ? 32 : 0) | (p.reload ? 64 : 0) | (s.climb ? 128 : 0), g ? GUN_IDS.indexOf(g.id) : -1, Math.ceil(p.hp)]);
    }
    const body = { t: 's', tm: r4(this.time), p: ps, st: [r1(st.x), r1(st.z), r1(st.r), r1(st.nx), r1(st.nz), r1(st.nr), Math.max(0, r1(st.left)), st.moving ? 1 : 0, st.phase], n: ps.length };
    if (this.bombs.length) body.bo = this.bombs.map(b => [b.id, r2(b.x), r2(b.y), r2(b.z)]);
    if (this.ev.length) { body.ev = this.ev; this.ev = []; }
    return JSON.stringify(body).slice(0, -1);
  }
  mine(id) { // appended to the shared frame for each person
    const p = this.players.find(q => q.id === id); if (!p) return '}';
    const s = p.s, me = {
      q: p.seq, s: [r4(s.x), r4(s.y), r4(s.z), r4(s.vx), r4(s.vy), r4(s.vz), s.mode, s.crouch, s.ground, ...(s.climb ? [1, r4(s.cx), r4(s.cy), r4(s.cz)] : [])], hp: Math.ceil(p.hp), v: Math.ceil(p.vest), g: p.guns.map(g => g && [g.id, g.mag]),
      sl: p.slot, am: p.ammo, he: p.heals, bo: p.bombs, rl: r2(p.reload), hl: p.healing && [p.healing.k, r2(p.healing.t)], k: p.kills, al: p.alive ? 1 : 0, pl: p.place, dd: Math.round(p.dealt),
    };
    if (p.pe.length) { me.ev = p.pe; p.pe = []; }
    return `,"me":${JSON.stringify(me)}}`;
  }
}
