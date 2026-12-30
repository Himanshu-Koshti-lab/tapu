// The player's side: sends inputs, predicts its own movement, draws what the server says.
import { buildWorld, raySphere, rayCyl, PLACES, HALF, SIZE } from '/shared/world.js';
import { step, newState, eyeHeight, bodyHeight, ledge } from '/shared/physics.js';
import { PROTO, TICK, BTN, MODE, GUNS, GUN_IDS, HEALS, OUTFITS, VESTS, FISTS } from '/shared/data.js';
import { Rig } from '/shared/camera.js';
import { createScene, drawMap } from '/scene.js';
import * as sfx from '/audio.js';
import qrcode from '/qrcode.js';

const $ = s => document.querySelector(s), store = localStorage, now = () => performance.now() / 1000;
const isTouch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
const low = (store.tapuGfx ?? (isTouch ? 'low' : 'high')) === 'low';
if (isTouch) document.body.classList.add('touch');
const world = buildWorld(), S = createScene($('#view'), world, low), { THREE, camera, fx } = S, mapImg = drawMap(world);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), hex = c => '#' + c.toString(16).padStart(6, '0');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
sessionStorage.tapuToken ??= Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

let ws, myId = 0, room = null, joined = false, g = null, outfit = +(store.tapuOutfit ?? Math.random() * 8 | 0), sens = +(store.tapuSens ?? 1);
// Inside the Android app the address carries a key. With it this page can run a match itself, in a worker.
const app = new URLSearchParams(location.hash.slice(1)).get('app');
let at = location.host, refused = '', engine = null, gfxLater = false;
const send = o => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };

// ---------------------------------------------------------------- connection
function connect(to = at) {
  at = to; refused = ''; $('#status').textContent = 'Connecting…';
  const line = ws = new WebSocket(`ws://${at}`);
  line.onopen = () => { if (line !== ws) return; $('#status').textContent = ''; send({ t: 'join', v: PROTO, name: store.tapuName, outfit, token: sessionStorage.tapuToken }); };
  line.onmessage = e => { if (line !== ws) return; const m = JSON.parse(e.data); (on[m.t] ?? (() => {}))(m); };
  line.onclose = e => {
    if (line !== ws) return;
    if (refused || e.code === 4001) return quitRoom(refused || 'Opened somewhere else.');
    if (!joined) return quitRoom('Could not reach the game. Try again.');
    $('#status').textContent = 'Lost the host. Trying again…'; if (g) banner('Lost the host. Trying again…', 3);
    setTimeout(() => { if (joined && line === ws) connect(); }, 1200);
  };
}
/** Runs a room on this phone, then joins it like any other player. */
function play() {
  $('#status').textContent = 'Starting the game…'; engine?.terminate();
  const mine = engine = new Worker(`/server/worker.js?key=${encodeURIComponent(app)}`, { type: 'module' });
  mine.onmessage = e => { if (mine !== engine) return; if (e.data === 'ready') connect(location.host); else quitRoom('The game on this phone stopped. Tap Play to start again.'); };
  mine.onerror = () => { if (mine === engine) quitRoom('This phone could not start the game. Update Android System WebView and try again.'); };
}
/** Back to the first screen. If this phone was hosting, its room closes too. */
function quitRoom(why = '') {
  joined = false; room = null; const line = ws; ws = null; line?.close(); engine?.terminate(); engine = null; leave();
  $('#join').hidden = false; $('#room').hidden = $('#friends').hidden = true; $('#near').hidden = !app; $('#status').textContent = why;
}
const on = {
  you: m => { myId = m.id; joined = true; },
  full: () => { refused = 'The room is full (24 players).'; },
  old: () => { refused = 'That game is a different version of Tapu. Update both to the same one.'; },
  lobby: m => { room = m; drawLobby(); },
  start: m => begin(m),
  roster: m => { if (g) setRoster(m.roster); },
  s: m => g && snapshot(m),
  mark: m => { if (g) { g.marks.set(m.id, { x: m.x, z: m.z, t: now() }); sfx.got('ammo'); } },
  end: m => g && finish(m),
  over: () => leave(),
};

// ---------------------------------------------------------------- lobby
function outfitRow(box) { box.replaceChildren(...OUTFITS.map((o, i) => { const b = el('button', 'dot'); b.type = 'button'; b.title = o.name; b.setAttribute('aria-label', o.name); b.setAttribute('aria-pressed', i === outfit); b.style.background = `linear-gradient(135deg,${hex(o.shirt)} 50%,${hex(o.trim)} 50%) padding-box`; b.onclick = () => { outfit = i; store.tapuOutfit = i; send({ t: 'look', outfit }); outfitRow($('#outfits')); outfitRow($('#outfits2')); }; return b; })); }
outfitRow($('#outfits')); outfitRow($('#outfits2'));
$('#name').value = store.tapuName ?? '';
const enter = go => { sfx.unlock(); store.tapuName = $('#name').value.trim() || 'Player'; $('#name').blur(); if (isTouch && !app) document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); go(); };
$('#join').onsubmit = e => { e.preventDefault(); enter(app ? play : connect); };
if (app) { // look for games hosted on this Wi-Fi, for as long as the first screen is showing
  $('#play').textContent = 'Play on this phone'; $('#near').hidden = false; let shown = '';
  const draw = list => {
    const s = JSON.stringify(list); if (s === shown) return; shown = s; $('#nearnote').hidden = list.length > 0;
    $('#games').replaceChildren(...list.map(h => { const b = el('button'), same = h.v === PROTO; b.type = 'button'; b.disabled = !same; b.append(el('b', '', h.name ? `${h.name}’s game` : `Game at ${h.at.replace(/:\d+$/, '')}`), el('small', '', !same ? 'Different version of Tapu' : h.busy ? 'Match running' : `${h.players} in the room`)); b.onclick = () => enter(() => connect(h.at)); return b; }));
  };
  const look = async () => { if (!$('#near').hidden && !document.hidden && !engine) try { draw(await (await fetch(`/nearby?key=${encodeURIComponent(app)}`)).json()); } catch { } setTimeout(look, 3000); };
  look();
}
let qrFor = '';
function drawCode(url) { if (url === qrFor) return; qrFor = url; if (!url) return; const q = qrcode(0, 'M'); q.addData(url); q.make(); $('#qr').src = q.createDataURL(6, 12); }
document.querySelectorAll('[data-opt] button').forEach(b => b.onclick = () => send({ t: 'opts', [b.parentNode.dataset.opt]: b.dataset.v }));
$('#total').oninput = e => { $('#totaln').textContent = e.target.value; }; $('#total').onchange = e => send({ t: 'opts', total: +e.target.value });
$('#start').onclick = () => { sfx.unlock(); lock(); send({ t: 'start' }); }; $('#train').onclick = () => { sfx.unlock(); lock(); send({ t: 'start', training: true }); };
const amHost = () => room && room.host === myId;
function drawLobby() {
  $('#join').hidden = $('#near').hidden = true; $('#room').hidden = false; $('#friends').hidden = false;
  $('#setup').hidden = !amHost() || !!room.busy; const h = room.people.find(p => p.id === room.host);
  $('#waiting').textContent = room.busy ? 'A match is running. You will join the next one.' : amHost() ? '' : `Waiting for ${h?.name ?? 'the host'} to start.`;
  document.querySelectorAll('[data-opt] button').forEach(b => b.setAttribute('aria-pressed', room.opts[b.parentNode.dataset.opt] === b.dataset.v));
  $('#total').max = room.max; $('#total').value = room.opts.total; $('#totaln').textContent = room.opts.total;
  $('#people').replaceChildren(...room.people.map(p => { const li = el('li'), i = el('i'); i.style.background = hex(OUTFITS[p.outfit].shirt); li.append(i, el('span', '', p.name + (p.id === myId ? ' (you)' : ''))); if (p.id === room.host) li.append(el('small', '', 'host')); return li; }));
  $('#urls').replaceChildren(...(room.urls.length ? room.urls : [engine ? 'No network. To play with friends, connect to Wi-Fi or turn on your hotspot.' : 'No network found. Connect to Wi-Fi or a hotspot, then reload.']).map(u => el('div', '', u.replace('http://', ''))));
  drawCode(room.urls[0] ?? ''); $('#qr').hidden = !room.urls.length; $('#endmatch').hidden = $('#specend').hidden = !amHost(); $('#again').textContent = amHost() ? 'Back to the lobby' : 'Waiting for the host…'; $('#again').disabled = !amHost();
}

// ---------------------------------------------------------------- a round
function begin(m) {
  leave(true); S.clearLoot();
  g = { mode: m.mode, training: m.mode === 'training', path: m.path, roster: new Map(), ents: new Map(), marks: new Map(), off: null, tm: m.tm, storm: null, me: null, s: null, s0: null, err: { x: 0, y: 0, z: 0 }, pending: [], seq: 0, acc: 0,
    cd: 0, yaw: Math.atan2(-m.path.vx, -m.path.vz), pitch: -.35, kick: 0, crouch: false, ads: 0, bloom: 0, spec: 0, deadAt: 0, fires: [], hurt: 0, shake: 0, eye: 1.58, rig: new Rig(), foot: 0, over: null, n: 0 };
  S.plane.rotation.y = g.yaw; if (g.training) { g.yaw = Math.PI; g.pitch = 0; }
  setRun(false); setRoster(m.roster); m.loot.forEach(S.addLoot);
  $('#lobby').hidden = true; $('#hud').hidden = false; $('#touch').hidden = !isTouch; $('#feed').replaceChildren(); $('#spect').hidden = true; document.body.classList.add('playing');
  banner(g.training ? 'Training ground: nothing here can hurt you' : isTouch ? 'Tap Jump to leave the plane' : 'Press Space to leave the plane', 4);
}
function setRoster(list) { for (const p of list) { g.roster.set(p.id, p); if (!g.ents.has(p.id)) g.ents.set(p.id, { ...p, buf: [], body: S.makePerson(p.id, p.outfit), live: false, x: 0, y: -99, z: 0, yaw: 0, pitch: 0, step: 0 }); } g.team = g.roster.get(myId)?.team ?? -1; }
function leave(silent) {
  if (g) { for (const e of g.ents.values()) e.body.dispose(); S.setBombs([]); S.clearLoot(); S.plane.visible = false; g = null; }
  if (silent) { $('#result').hidden = $('#menu').hidden = $('#bigmap').hidden = $('#table').hidden = true; return; }
  document.exitPointerLock?.(); document.body.classList.remove('playing'); $('#hud').hidden = $('#menu').hidden = $('#result').hidden = $('#bigmap').hidden = $('#table').hidden = true; $('#lobby').hidden = false; sfx.ambience(0, 0);
  if (gfxLater) reload();
}
function reload() { sessionStorage.tapuBack = at; location.reload(); }
const nameOf = id => g.roster.get(id)?.name ?? '?';

function snapshot(m) {
  const off = m.tm - now(); g.off = g.off == null || Math.abs(off - g.off) > .3 ? off : g.off + (off - g.off) * .06; g.tm = m.tm; g.n = m.n; g.storm = m.st;
  const seen = new Set();
  for (const a of m.p) { const e = g.ents.get(a[0]); if (!e) continue; seen.add(a[0]); if (!e.live) { e.live = true; e.buf.length = 0; } e.hp = a[8]; e.buf.push({ t: m.tm, x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5], f: a[6], gun: a[7] < 0 ? '' : GUN_IDS[a[7]] }); if (e.buf.length > 30) e.buf.shift(); }
  for (const e of g.ents.values()) if (e.live && !seen.has(e.id)) e.live = false;
  S.setBombs(m.bo); if (m.me) mine(m.me); m.ev?.forEach(event);
}
function mine(me) {
  const first = !g.me, was = g.me; g.me = me;
  const [x, y, z, vx, vy, vz, mode, crouch, ground, climb = 0, cx = 0, cy = 0, cz = 0] = me.s, r = { x, y, z, vx, vy, vz, mode, crouch, ground, impact: 0, climb, cx, cy, cz };
  while (g.pending.length && g.pending[0].seq <= me.q) g.pending.shift();
  if (first) { g.seq = me.q; g.s = r; g.s0 = { ...r }; }
  else if (me.al) { // replay what the server has not seen yet, then ease out any difference
    for (const i of g.pending) step(r, i, TICK, world, g.path);
    const dx = g.s.x - r.x, dy = g.s.y - r.y, dz = g.s.z - r.z, d = Math.hypot(dx, dy, dz);
    if (d > 4) g.err.x = g.err.y = g.err.z = 0; else if (d > .0005) { g.err.x += dx; g.err.y += dy; g.err.z += dz; }
    g.s0.x -= dx; g.s0.y -= dy; g.s0.z -= dz; g.s = r;
  }
  if (was?.al && !me.al) { g.deadAt = now(); g.killer ??= 0; g.ads = 0; $('#spect').hidden = false; $('#spect strong').textContent = `You placed #${me.pl || g.n + 1}`; }
  me.ev?.forEach(([k, a, b, c, d, e, f]) => {
    if (k === 'hit') { sfx.hit(b); if (c) { sfx.down(); g.shake = Math.max(g.shake, .1); } mark('tick' + (c ? ' kill' : b ? ' head' : ''), .5); popup(a, b, d, e, f); }
    else if (k === 'hurt') { sfx.hurt(); g.hurt = Math.min(1, g.hurt + .25 + a / 60); g.shake = Math.max(g.shake, .12); if (b != null) { const n = mark('from', 1.2); n.style.transform = `rotate(${-wrap(Math.atan2(-(b - g.s.x), -(c - g.s.z)) - g.yaw)}rad)`; } }
    else if (k === 'got') { sfx.got(a); }
    else if (k === 'healed') sfx.healed();
  });
}
const pan = (x, z) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz) || 1; return (dx * Math.cos(g.yaw) - dz * Math.sin(g.yaw)) / d * Math.min(1, d / 6); };
const far = (x, y, z) => Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z), tmp = new THREE.Vector3();
function event(e) {
  const k = e[0];
  if (k === 'loot') S.addLoot(e[1]); else if (k === 'took') S.removeLoot(e[1]);
  else if (k === 'gone') { const q = g.ents.get(e[1]); if (q) { q.body.dispose(); g.ents.delete(e[1]); g.roster.delete(e[1]); } }
  else if (k === 'shot') {
    const [, id, gi, x, y, z, ends] = e, own = id === myId, d = far(x, y, z), q = g.ents.get(id); tmp.set(x, y, z);
    if (!own) { if (q?.live && d < 200) q.body.muzzle(tmp); fx.flash(tmp.x, tmp.y, tmp.z); sfx.shot(GUN_IDS[gi], d, pan(x, z)); if (q && q.team !== g.team) g.fires.push({ x, z, t: now() }); }
    for (let i = 0; i < ends.length; i += 4) { const [a, b, c, h] = ends.slice(i, i + 4); if (!own) fx.tracer(tmp.x, tmp.y, tmp.z, a, b, c); if (h === 2) fx.gulal(a, b, c); else if (h && far(a, b, c) < 120) (b < .15 && world.height(a, c) < 0 ? fx.splash(a, c) : fx.dust(a, b, c)); }
  } else if (k === 'punch') { const q = g.ents.get(e[1]); if (q) { if (e[1] !== myId) { q.body.punch(); sfx.swish(far(q.x, q.y, q.z), pan(q.x, q.z)); } } }
  else if (k === 'rl') { if (e[1] === myId) sfx.reload(GUNS[g.me?.g[g.me.sl]?.[0]]?.reload ?? 1.5); }
  else if (k === 'boom') { const d = far(e[1], e[2], e[3]); fx.boom(e[1], e[2], e[3]); sfx.boom(d, pan(e[1], e[3])); g.shake = Math.max(g.shake, .9 / (1 + d / 6)); }
  else if (k === 'storm') { banner('The monsoon is closing in', 3); sfx.warn(); }
  else if (k === 'kill') {
    const [, by, id, how, head, , x, y, z] = e; fx.fall(x, y, z); if (id === myId) g.spec = by;
    if (g.training) return;
    const text = by ? `${nameOf(by)} took out ${nameOf(id)} (${how === 'storm' ? 'monsoon' : how}${head ? ', headshot' : ''})` : `${nameOf(id)} ${how === 'left' ? 'left the island' : how === 'storm' ? 'was lost to the monsoon' : how === 'fall' ? 'fell too far' : 'is out'}`;
    const d = el('div', by === myId || id === myId ? 'me' : '', text); $('#feed').prepend(d); while ($('#feed').children.length > 5) $('#feed').lastChild.remove(); setTimeout(() => d.remove(), 7000);
    if (by === myId) banner(`You took out ${nameOf(id)}`, 2);
    if (id === myId) { $('#spect span').textContent = by && by !== myId ? `${nameOf(by)} got you with ${how}` : how === 'storm' ? 'Lost to the monsoon' : how === 'fall' ? 'That was a long way down' : 'Own goal'; sfx.lost(); }
  }
}
function scoreTable(rows, live) {
  const t = el('table', 'score'), head = el('tr'); head.append(...['#', 'Player', 'Eliminated', 'Damage'].map(h => el('th', '', h))); t.append(head);
  for (const r of rows) { const tr = el('tr', r.id === myId ? 'me' : ''), n = el('td', '', r.name + ' '); if (r.bot) n.append(el('small', '', 'bot')); tr.append(el('td', '', live ? '' : r.place), n, el('td', '', r.kills), el('td', '', r.dealt)); t.append(tr); } return t;
}
function finish(m) {
  g.over = m; const won = m.team === g.team, me = m.table.find(r => r.id === myId), first = m.table[0];
  setTimeout(() => { if (!g || g.over !== m) return; document.exitPointerLock?.(); $('#menu').hidden = $('#spect').hidden = true; $('#result h1').textContent = won ? 'The island is yours' : me ? `You placed #${me.place}` : 'Match over'; $('#result p').textContent = won ? 'Last one standing in the rain.' : `${m.table.filter(r => r.place === 1).map(r => r.name).join(', ')} outlasted everyone.`; $('#rtable').replaceChildren(scoreTable(m.table)); $('#result').hidden = false; }, won ? 2600 : 1500);
  if (won) { sfx.won(); banner('Last one on the island!', 3); for (let i = 0; i < 6; i++) setTimeout(() => g && fx.fall(g.s.x + Math.random() * 6 - 3, g.s.y + 1 + Math.random() * 2, g.s.z + Math.random() * 6 - 3), i * 350); }
}

// ---------------------------------------------------------------- input
const keys = new Set(); let mouseFire = false, mouseAim = false, freeLook = false; const T = { x: 0, y: 0, fire: false, aim: false, jump: false, run: false };
const locked = () => document.pointerLockElement === $('#view'), menuOpen = () => !$('#menu').hidden, busy = () => menuOpen() || !$('#result').hidden || !$('#bigmap').hidden;
function lock() { if (isTouch) return; try { const p = $('#view').requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { $('#view').requestPointerLock()?.catch?.(() => { freeLook = true; }); } catch { freeLook = true; } }); } catch { freeLook = true; } }
document.addEventListener('pointerlockchange', () => { if (locked()) { freeLook = false; $('#menu').hidden = true; } else { keys.clear(); mouseFire = mouseAim = false; if (g && !g.over && $('#bigmap').hidden) openMenu(); } });
function openMenu() { $('#menu').hidden = false; $('#sens').value = sens; $('#gyro').hidden = !gyro; $('#gyrospeed').value = gyroSpeed; drawGyro(); $('#vol').value = sfx.volume(); document.querySelectorAll('#gfx button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.v === 'low') === low)); $('#endmatch').textContent = g?.training ? 'Leave the training ground' : 'End match for everyone'; $('#quit').hidden = !app || !!engine; $('#gfxnote').textContent = engine ? 'Graphics (changes after this match)' : 'Graphics (reloads the page, keeps your place)'; }
$('#resume').onclick = () => { $('#menu').hidden = true; lock(); }; $('#sens').oninput = e => { sens = +e.target.value; store.tapuSens = sens; }; $('#vol').oninput = e => sfx.setVolume(+e.target.value);
document.querySelectorAll('#gfx button').forEach(b => b.onclick = () => { store.tapuGfx = b.dataset.v; if (!engine || !g) return reload(); gfxLater = (b.dataset.v === 'low') !== low; document.querySelectorAll('#gfx button').forEach(x => x.setAttribute('aria-pressed', x === b)); }); // the host's page runs the match, so it must not reload during one
$('#quit').onclick = () => quitRoom();
$('#endmatch').onclick = $('#specend').onclick = $('#again').onclick = () => send({ t: 'stop' });
// Turning the phone turns the view. Only the Android app offers the sensor (Gyro.java); laptops and browsers do without.
const gyro = app && window.TapuGyro?.has() ? window.TapuGyro : null; let gyroMode = store.tapuGyro ?? 'on', gyroSpeed = +(store.tapuGyroSpeed ?? 2), gyroOn = false;
const drawGyro = () => document.querySelectorAll('#gyromode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === gyroMode));
document.querySelectorAll('#gyromode button').forEach(b => b.onclick = () => { gyroMode = store.tapuGyro = b.dataset.v; drawGyro(); });
$('#gyrospeed').oninput = e => { gyroSpeed = +e.target.value; store.tapuGyroSpeed = gyroSpeed; };
function gyroLook() {
  if (!gyro) return; const want = gyroMode !== 'off' && !!g?.me?.al; if (want !== gyroOn) gyro.run(gyroOn = want); if (!want) return;
  const [yaw, pitch] = gyro.take().split(' ').map(Number); if (busy() || (gyroMode === 'aim' && !T.aim)) return; // taken either way, so nothing piles up
  const k = gyroSpeed * Math.tan(camera.fov * Math.PI / 360) / .7; g.yaw += yaw * k; g.pitch = clamp(g.pitch + pitch * k, -1.45, 1.45);
}
/** Sprint stays on until tapped again. With no thumb on the stick it runs straight ahead. */
function setRun(on) { T.run = on; $('#tsprint').classList.toggle('on', on); if (on) { g.crouch = false; if (T.aim) { T.aim = false; $('#taim').classList.remove('on'); } } }
function look(dx, dy, k = .0023) { if (!g) return; const z = Math.tan(camera.fov * Math.PI / 360) / .7, f = k * sens * z * (isTouch && g.foe ? .55 : 1); g.yaw -= dx * f; g.pitch = clamp(g.pitch - dy * f, -1.45, 1.45); }
function nextSpec() { const on = [...g.ents.values()].filter(e => e.live && e.id !== myId), mates = on.filter(e => e.team === g.team), l = mates.length ? mates : on; if (l.length) g.spec = l[(l.findIndex(e => e.id === g.spec) + 1) % l.length].id; }
$('#specnext').onclick = nextSpec;
$('#view').addEventListener('mousedown', e => { sfx.unlock(); if (!g || isTouch) return; if (g.me && !g.me.al) return nextSpec(); if (!locked() && !freeLook) return lock(); if (e.button === 0) mouseFire = true; if (e.button === 2) mouseAim = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouseFire = false; if (e.button === 2) mouseAim = false; }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (locked() || (freeLook && g && !busy() && !isTouch)) look(e.movementX, e.movementY); });
addEventListener('wheel', e => { if (g && locked()) cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
const cycle = d => { const m = g.me; if (!m) return; for (let i = 1; i < 3; i++) { const s = (m.sl + d * i + 6) % 3; if (s === 2 || m.g[s]) return slot(s); } }, slot = i => { send({ t: 'slot', i }); sfx.swap(); };
const swapGun = () => { const m = g.me; if (!m) return; const o = m.sl === 0 ? 1 : 0; slot(m.g[o] ? o : m.sl === 2 ? (m.g[0] ? 0 : 1) : 2); };
function throwBomb() { if (!g.me?.bo || !g.aim) return; send({ t: 'bomb', a: g.aim.p }); sfx.swish(0, 0); }
const toggleMap = v => { const m = $('#bigmap'); m.hidden = v === undefined ? !m.hidden : !v; if (!isTouch) m.hidden ? lock() : document.exitPointerLock?.(); };
const press = { r: () => send({ t: 'reload' }), f: () => send({ t: 'pick' }), e: () => send({ t: 'pick' }), h: () => send({ t: 'heal' }), g: throwBomb, c: () => { g.crouch = !g.crouch; }, q: swapGun, 1: () => slot(0), 2: () => slot(1), 3: () => slot(2), m: () => toggleMap() };
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return; if (!g) return;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !menuOpen()) e.preventDefault();
  if (e.repeat) return; const k = e.key.toLowerCase();
  if (k === 'escape') { if (!$('#bigmap').hidden) toggleMap(false); else if (freeLook && !menuOpen()) openMenu(); else if (menuOpen()) { $('#menu').hidden = true; lock(); } return; }
  if (k === 'm' && !menuOpen()) return toggleMap(); if (busy()) return;
  keys.add(e.code); if (k === 'tab') $('#table').hidden = false; if (g.me?.al) press[k]?.(); else if (e.code === 'Space') nextSpec();
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.key === 'Tab') $('#table').hidden = true; }); addEventListener('blur', () => { keys.clear(); mouseFire = mouseAim = false; $('#table').hidden = true; });
$('#g0').onclick = () => slot(0); $('#g1').onclick = () => slot(1); $('#heal').onclick = press.h; $('#bomb').onclick = throwBomb; $('#mini').onclick = () => toggleMap();
$('#bigmap canvas').onclick = e => { const r = e.target.getBoundingClientRect(); send({ t: 'mark', x: (e.clientX - r.left) / r.width * SIZE - HALF, z: (e.clientY - r.top) / r.height * SIZE - HALF }); toggleMap(false); };
if (isTouch) { // left thumb walks, right thumb looks; Fire also looks while held
  let sid = null, lid = null, sx = 0, sy = 0, lx = 0, ly = 0; const st = $('#stick'), nub = st.firstElementChild, R = () => st.offsetWidth / 2, LK = .0052;
  const view = $('#view');
  view.addEventListener('pointerdown', e => { if (!g) return; if (g.me && !g.me.al) return nextSpec(); if (e.clientX < innerWidth * .42 && sid === null) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; st.style.left = sx - R() + 'px'; st.style.bottom = innerHeight - sy - R() + 'px'; } else if (lid === null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; } view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => { if (e.pointerId === sid) { let x = (e.clientX - sx) / R(), y = (e.clientY - sy) / R(); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } T.x = x; T.y = -y; if (T.run && T.y < -.5) setRun(false); nub.style.transform = `translate(${x * R() * .7}px,${y * R() * .7}px)`; } else if (e.pointerId === lid) { look(e.clientX - lx, e.clientY - ly, LK); lx = e.clientX; ly = e.clientY; } });
  const up = e => { if (e.pointerId === sid) { sid = null; T.x = T.y = 0; nub.style.transform = ''; st.style.left = st.style.bottom = ''; } if (e.pointerId === lid) lid = null; }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  document.querySelectorAll('#touch button').forEach(b => { const k = b.dataset.b; let px = 0, py = 0; b.addEventListener('pointerdown', e => { e.preventDefault(); sfx.unlock(); b.setPointerCapture(e.pointerId); px = e.clientX; py = e.clientY; if (!g) return; if (k === 'fire') T.fire = true; if (k === 'jump') { T.jump = true; g.crouch = false; } if (k === 'aim') { T.aim = !T.aim; b.classList.toggle('on', T.aim); if (T.aim) setRun(false); } if (k === 'crouch') { g.crouch = !g.crouch; if (g.crouch) setRun(false); } if (k === 'sprint') setRun(!T.run); if (k === 'reload') press.r(); if (k === 'pick') press.f(); if (k === 'menu') openMenu(); }); b.addEventListener('pointermove', e => { if (k === 'fire' && T.fire) { look(e.clientX - px, e.clientY - py, LK); px = e.clientX; py = e.clientY; } }); const off = () => { if (k === 'fire') T.fire = false; if (k === 'jump') T.jump = false; }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); });
}
function buttons() {
  let b = 0; if (busy()) return 0; const spr = isTouch ? T.run || T.y > .85 : keys.has('ShiftLeft') || keys.has('ShiftRight');
  if (keys.has('Space') || T.jump) { b |= BTN.JUMP; if (g.s?.mode === MODE.GROUND) g.crouch = false; } if (spr) { b |= BTN.SPRINT; if (moveZ() > .3 && !isTouch) g.crouch = false; }
  if (g.crouch) b |= BTN.CROUCH; if (mouseFire || T.fire) b |= BTN.FIRE; if (mouseAim || T.aim) b |= BTN.AIM; return b;
}
const runWay = () => { const l = Math.hypot(T.x, T.y); return l > .15 ? { x: T.x / l, y: T.y / l } : { x: 0, y: 1 }; };
const down = (...c) => c.some(k => keys.has(k)), moveX = () => busy() ? 0 : T.run ? runWay().x : isTouch && T.x ? T.x : (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0), moveZ = () => busy() ? 0 : T.run ? runWay().y : isTouch && T.y ? T.y : (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);

function tick() { // one fixed step: send the input, move at once, fire at once
  const me = g.me; if (!me?.al || g.over && g.over.team !== g.team) { if (T.run) setRun(false); return; }
  const inp = { seq: ++g.seq, mx: moveX(), mz: moveZ(), yaw: g.yaw, pitch: g.pitch, b: buttons(), shot: 0 }, fire = inp.b & BTN.FIRE;
  const a = fire && g.aim ? g.aim.p : undefined; g.pending.push(inp); if (g.pending.length > 60) g.pending.shift();
  send({ t: 'i', q: inp.seq, x: inp.mx, z: inp.mz, w: +inp.yaw.toFixed(4), p: +inp.pitch.toFixed(4), b: inp.b, a, r: +(renderTime()).toFixed(4) }); inp.yaw = +inp.yaw.toFixed(4);
  g.s0 = { ...g.s }; step(g.s, inp, TICK, world, g.path); if (g.cd > 0) g.cd--; g.bloom = Math.max(0, g.bloom - TICK * 3.2);
  if (g.s.impact > 7) g.shake = Math.max(g.shake, .12);
  if (!fire || g.cd > 0 || me.rl || g.s.climb || g.s.mode !== MODE.GROUND) return;
  const gun = me.g[me.sl], q = g.ents.get(myId);
  if (!gun) { g.cd = FISTS.cd; q?.body.punch(); sfx.swish(0, 0); return; }
  const W = GUNS[gun[0]], mag = gun[1] - g.pending.filter(i => i.shot).length;
  if (mag <= 0) { if (!me.am[W.ammo]) { g.cd = 10; sfx.dry(); banner('Out of ammo', 1); } return; }
  inp.shot = 1; g.cd = W.cd; g.bloom = Math.min(1.4, g.bloom + W.cd * .035); const aimed = inp.b & BTN.AIM, k = W.kick * (aimed ? .75 : 1) * (g.s.crouch ? .75 : 1);
  g.pitch = clamp(g.pitch + k, -1.45, 1.45); g.kick += k * .6; g.yaw += (Math.random() - .5) * k * .7; g.shake = Math.max(g.shake, W.kick * 1.6); sfx.shot(gun[0]);
  if (q && !(W.scope && g.ads > .8)) { q.body.muzzle(tmp); fx.flash(tmp.x, tmp.y, tmp.z, .6); } else tmp.copy(camera.position).add(new THREE.Vector3(0, -.15, 0));
  if (g.aim) for (let i = 0; i < Math.min(3, W.pellets || 1); i++) { const s = W.pellets ? g.aim.d * .04 : 0; fx.tracer(tmp.x, tmp.y, tmp.z, g.aim.p[0] + (Math.random() - .5) * s, g.aim.p[1] + (Math.random() - .5) * s, g.aim.p[2] + (Math.random() - .5) * s); }
}

// ---------------------------------------------------------------- drawing
const DELAY = .085, serverNow = () => now() + (g.off ?? 0), renderTime = () => serverNow() - DELAY;
function sample(e, t) {
  const b = e.buf; if (!b.length) return; let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--; const c = b[i], a = b[Math.max(0, i - 1)], k = c.t > a.t ? clamp((t - a.t) / (c.t - a.t), 0, 1.4) : 1;
  const px = e.x, pz = e.z; e.x = a.x + (c.x - a.x) * k; e.y = a.y + (c.y - a.y) * k; e.z = a.z + (c.z - a.z) * k; e.yaw = a.yaw + wrap(c.yaw - a.yaw) * k; e.pitch = a.pitch + (c.pitch - a.pitch) * k; e.crouch = c.f & 1; e.aim = c.f & 2; e.mode = c.f >> 2 & 3; e.ground = c.f & 16; e.healing = c.f & 32; e.reload = c.f & 64; e.climb = c.f & 128; e.gun = c.gun;
  const dt = c.t - a.t || TICK, vx = (c.x - a.x) / dt, vz = (c.z - a.z) / dt; e.speed = Math.hypot(vx, vz); e.fwd = -Math.sin(e.yaw) * vx - Math.cos(e.yaw) * vz; e.side = Math.cos(e.yaw) * vx - Math.sin(e.yaw) * vz; void px; void pz;
}
function findAim(dist) { // what the crosshair is really on
  const c = Math.cos(g.pitch), d = [-Math.sin(g.yaw) * c, Math.sin(g.pitch), -Math.cos(g.yaw) * c], o = [camera.position.x + d[0] * dist, camera.position.y + d[1] * dist, camera.position.z + d[2] * dist];
  let t = world.ray(...o, ...d, 420), foe = false;
  for (const e of g.ents.values()) { if (!e.live || e.id === myId || e.team === g.team || e.mode === 0) continue; const H = bodyHeight(e), h = Math.min(raySphere(e.x, e.y + H - .17, e.z, .21, ...o, ...d), rayCyl(e.x, e.z, .36, e.y, e.y + H - .34, ...o, ...d)); if (h < t) { t = h; foe = true; } }
  const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t].map(v => +v.toFixed(3)), eye = [g.s.x, g.s.y + eyeHeight(g.s), g.s.z], dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2], l = Math.hypot(dx, dy, dz);
  return { p, d: l, foe, block: l > 1.5 && world.ray(...eye, dx / l, dy / l, dz / l, l) < Math.min(l - .8, 5) };
}
const mark = (cls, life) => { const n = el('div', cls); $('#marks').append(n); setTimeout(() => n.remove(), life * 1000); return n; };
const screen2 = (x, y, z) => { tmp.set(x, y, z).project(camera); return tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1 ? [(tmp.x + 1) / 2 * innerWidth, (1 - tmp.y) / 2 * innerHeight] : null; };
function popup(n, head, x, y, z) { const p = screen2(x, y + .3, z); if (!p) return; const d = mark('dmg' + (head ? ' head' : ''), .7); d.textContent = n; d.style.left = p[0] + (Math.random() - .5) * 30 + 'px'; d.style.top = p[1] + 'px'; }
let bt; function banner(t, s) { const b = $('#banner'); b.textContent = t; b.style.opacity = 1; clearTimeout(bt); bt = setTimeout(() => { b.style.opacity = 0; }, s * 1000); }
const text = (n, t) => { if (n._t !== t) { n._t = t; n.textContent = t; } }, time = s => `${s / 60 | 0}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

let last = 0, hudT = 0, idle = 0; const pos = { x: 0, y: 0, z: 0 };
function frame(ms) {
  requestAnimationFrame(frame); if (!S.pace(ms)) return; const dt = Math.min(.1, (ms - last) / 1000 || 0); last = ms; gyroLook();
  if (!g || !g.s) { idle += dt * .05; camera.fov = 60; camera.updateProjectionMatrix(); camera.position.set(Math.cos(idle) * 215, 62, Math.sin(idle) * 215); camera.lookAt(0, 4, 0); S.update(dt, { x: 0, y: 0, z: 0, storm: null, wet: false }); S.render(); return; }
  g.acc = Math.min(g.acc + dt, .2); while (g.acc >= TICK) { g.acc -= TICK; tick(); }
  const me = g.me, alive = me.al, k = g.acc / TICK, t = renderTime(), dec = Math.exp(-12 * dt);
  g.err.x *= dec; g.err.y *= dec; g.err.z *= dec; if (g.kick > 0) { const r = Math.min(g.kick, g.kick * 7 * dt); g.kick -= r; if (!(mouseFire || T.fire)) g.pitch -= r; }
  for (const e of g.ents.values()) {
    const own = e.id === myId; if (!own || !alive) sample(e, t); e.body.root.visible = e.live && e.mode !== MODE.ABOARD && !(own && !alive); if (own && alive) continue;
    if (e.body.root.visible) { e.body.pose(dt, e); if (e.mode === MODE.GROUND && e.ground && e.speed > 3 && Math.floor(e.body.phase / Math.PI) !== e.step) { e.step = Math.floor(e.body.phase / Math.PI); const d = far(e.x, e.y, e.z); if (d < 28) sfx.foot(d, pan(e.x, e.z), e.y > world.height(e.x, e.z) + .05); } }
  }
  const gun = alive ? me.g[me.sl]?.[0] : null, W = gun && GUNS[gun], aiming = alive && W && buttons() & BTN.AIM && !me.rl && g.s.mode === MODE.GROUND; g.ads += ((aiming ? 1 : 0) - g.ads) * (1 - Math.exp(-16 * dt));
  const scoped = W?.scope && g.ads > .75, baseFov = camera.aspect > 1.9 ? 60 : 70, zoom = 1 + ((W?.zoom ?? 1) - 1) * g.ads, fov = 2 * Math.atan(Math.tan(baseFov * Math.PI / 360) / (W?.scope && !scoped ? 1 + g.ads * .3 : zoom)) * 180 / Math.PI; if (Math.abs(camera.fov - fov) > .02) { camera.fov = fov; camera.updateProjectionMatrix(); }
  let mode, yaw = g.yaw, pitch = g.pitch, body = g.ents.get(myId);
  if (alive) {
    pos.x = g.s0.x + (g.s.x - g.s0.x) * k + g.err.x; pos.y = g.s0.y + (g.s.y - g.s0.y) * k + g.err.y; pos.z = g.s0.z + (g.s.z - g.s0.z) * k + g.err.z; mode = g.s.mode; g.eye += (eyeHeight(g.s) - g.eye) * (1 - Math.exp(-14 * dt));
    if (body) { const sp = Math.hypot(g.s.vx, g.s.vz); Object.assign(body, pos, { yaw: g.yaw, pitch: g.pitch, crouch: g.s.crouch, mode, gun: gun ?? '', speed: sp, fwd: -Math.sin(g.yaw) * g.s.vx - Math.cos(g.yaw) * g.s.vz, side: Math.cos(g.yaw) * g.s.vx - Math.sin(g.yaw) * g.s.vz, climb: g.s.climb, ground: g.s.ground, aim: aiming, healing: me.hl, reload: me.rl, own: true }); body.body.pose(dt, body); if (mode === MODE.GROUND && g.s.ground && sp > 2.6 && Math.floor(body.body.phase / Math.PI) !== g.foot) { g.foot = Math.floor(body.body.phase / Math.PI); sfx.foot(1.5, 0, g.s.y > world.height(g.s.x, g.s.z) + .05); } }
  } else { let e = g.ents.get(g.spec); if (!e?.live && now() - g.deadAt > 1.5) { nextSpec(); e = g.ents.get(g.spec); } if (e?.live) { pos.x = e.x; pos.y = e.y; pos.z = e.z; mode = e.mode; } g.eye += ((e?.crouch ? 1.05 : 1.58) - g.eye) * (1 - Math.exp(-14 * dt)); if (g.watched !== g.spec) { g.watched = g.spec; g.rig.reset(); } }
  const onFoot = mode === MODE.GROUND && !(alive ? g.s.climb : g.ents.get(g.spec)?.climb), ey = g.rig.feet(world, { ...pos, ground: alive ? g.s.ground : g.ents.get(g.spec)?.ground }, onFoot, dt) + g.eye; let dist = 0;
  if (scoped) camera.position.set(pos.x, ey, pos.z);
  else {
    const air = mode !== MODE.GROUND, side = air ? 0 : .52 + g.ads * .14, up = mode === MODE.ABOARD ? 0 : air ? 1.2 : .18, back = mode === MODE.ABOARD ? 30 : air ? 8.5 : (alive ? g.s.climb : g.ents.get(g.spec)?.climb) ? .8 : 3.3 - g.ads * .95; // close in while climbing, to fit through a window
    const c = g.rig.place(world, pos.x, ey, pos.z, yaw, pitch, side, up, back, dt); dist = c.dist; camera.position.set(c.x, c.y, c.z);
  }
  g.shake *= Math.exp(-9 * dt); const sh = g.shake * .22; camera.rotation.set(pitch + (Math.random() - .5) * sh, yaw + (Math.random() - .5) * sh, (Math.random() - .5) * sh * .6, 'YXZ'); camera.updateMatrixWorld();
  if (body && alive) body.body.root.visible = mode !== MODE.ABOARD && !scoped && dist > .75;
  const bt = serverNow(); S.plane.visible = !g.training && bt < 34; S.plane.position.set(g.path.x + g.path.vx * bt, g.path.y, g.path.z + g.path.vz * bt); if (mode === MODE.ABOARD && alive) S.plane.position.set(pos.x, pos.y, pos.z);
  g.aim = alive ? findAim(dist) : null; g.foe = g.aim?.foe;
  const st = g.storm, wet = !!st && !g.training && mode === MODE.GROUND && Math.hypot(pos.x - st[0], pos.z - st[1]) > st[2];
  S.update(dt, { ...pos, storm: st && !g.training ? { x: st[0], z: st[1], r: st[2] } : null, wet }); sfx.ambience(wet ? 1 : st && !g.training ? clamp(1 - (st[2] - Math.hypot(pos.x - st[0], pos.z - st[1])) / 40, 0, .5) : 0, mode === MODE.FALL ? 1 : mode === MODE.CHUTE ? .4 : 0,
    S.plane.visible ? 1 / (1 + (Math.hypot(pos.x - S.plane.position.x, pos.y - S.plane.position.y, pos.z - S.plane.position.z) / 30) ** 2) : 0);
  S.render(); hud(dt, me, W, gun, scoped, wet, fov, mode);
}

const mini = $('#mini').getContext('2d'), comp = $('#compass').getContext('2d'), big = $('#bigmap canvas').getContext('2d');
function overlay(c, X, s) { // circles, marks and teammates, on either map
  const st = g.storm; c.lineWidth = 3; if (st && !g.training) { c.save(); c.fillStyle = 'rgba(38,70,96,.45)'; c.beginPath(); c.rect(-3000, -3000, 9000, 9000); c.moveTo(X(st[0]) + Math.max(0, st[2] * s), X(st[1], 1)); c.arc(X(st[0]), X(st[1], 1), Math.max(0, st[2] * s), 0, 7, true); c.fill(); c.restore(); c.strokeStyle = '#4f86b5'; c.beginPath(); c.arc(X(st[0]), X(st[1], 1), st[2] * s, 0, 7); c.stroke(); if (st[5] > 0) { c.strokeStyle = '#fff'; c.beginPath(); c.arc(X(st[3]), X(st[4], 1), st[5] * s, 0, 7); c.stroke(); } }
  if (g.s.mode === MODE.ABOARD) { c.strokeStyle = '#ffc14d'; c.setLineDash([12, 9]); c.beginPath(); c.moveTo(X(g.path.x), X(g.path.z, 1)); c.lineTo(X(-g.path.x + 2 * mid.x), X(-g.path.z + 2 * mid.z, 1)); c.stroke(); c.setLineDash([]); }
  const dot = (x, z, col, r) => { c.fillStyle = col; c.strokeStyle = '#0b2229'; c.beginPath(); c.arc(X(x), X(z, 1), r, 0, 7); c.fill(); c.stroke(); };
  for (const m of g.marks.values()) dot(m.x, m.z, '#ff6a4d', 9); const n = now(); g.fires = g.fires.filter(q => n - q.t < 1.5); for (const q of g.fires) if (Math.hypot(q.x - pos.x, q.z - pos.z) < 90) { c.globalAlpha = 1 - (n - q.t) / 1.5; dot(q.x, q.z, '#ff3b2f', 7); c.globalAlpha = 1; }
  for (const e of g.ents.values()) if (e.live && e.team === g.team && e.id !== myId) dot(e.x, e.z, '#3fe0d6', 8);
  c.save(); c.translate(X(pos.x), X(pos.z, 1)); c.rotate(-g.yaw); c.fillStyle = '#ffc14d'; c.strokeStyle = '#0b2229'; c.beginPath(); c.moveTo(0, -15); c.lineTo(10, 11); c.lineTo(0, 6); c.lineTo(-10, 11); c.closePath(); c.fill(); c.stroke(); c.restore();
}
const mid = { x: 0, z: 0 };
function hud(dt, me, W, gun, scoped, wet, fov, mode) {
  g.hurt = Math.max(0, g.hurt - dt * 1.6); $('#hurtglow').style.opacity = Math.max(g.hurt, me.al && me.hp < 30 ? .45 + Math.sin(now() * 5) * .12 : 0);
  $('#scope').classList.toggle('on', !!scoped); const cr = $('#cross'); cr.className = !me.al || mode !== MODE.GROUND || scoped ? 'off' : g.aim?.foe ? 'foe' : g.aim?.block ? 'block' : '';
  if (W) { const mv = Math.hypot(g.s.vx, g.s.vz) / 6.9, sp = (g.ads > .5 ? W.aimSpread : W.spread) * (1 + mv * 1.3 + g.bloom) * (g.s.crouch ? .72 : 1) * (g.s.ground ? 1 : 2); cr.style.setProperty('--g', clamp(sp / (fov * Math.PI / 180) * innerHeight, 4, 90).toFixed(1) + 'px'); } else cr.style.setProperty('--g', '7px');
  // names over teammates
  const L = $('#labels'), mates = [...g.ents.values()].filter(e => e.team === g.team && e.id !== myId); while (L.children.length < mates.length) L.append(el('div')); while (L.children.length > mates.length) L.lastChild.remove(); mates.forEach((e, i) => { const p = e.live && e.mode !== MODE.ABOARD && screen2(e.x, e.y + 2.15, e.z), n = L.children[i]; n.hidden = !p; if (p) { text(n, e.name); n.style.left = p[0] + 'px'; n.style.top = p[1] + 'px'; } });
  if ((hudT -= dt) > 0) return; hudT = 1 / 20;
  text($('#alive'), g.training ? 'Training' : `${g.n} alive`); text($('#kills'), g.training ? `${me.dd} dmg` : `${me.k} out`);
  $('#hp').className = me.hp < 30 ? 'low' : ''; $('#hp i').style.width = me.hp + '%'; text($('#hp b'), String(me.hp)); $('#vest').style.visibility = me.v ? '' : 'hidden'; $('#vest i').style.width = me.v / VESTS[2] * 100 + '%'; $('#vitals').hidden = $('#kit').hidden = !me.al; if (isTouch) $('#touch').hidden = !me.al;
  for (const i of [0, 1]) { const b = $('#g' + i), q = me.g[i], shot = i === me.sl ? g.pending.filter(p => p.shot).length : 0, key = q ? `${q}${shot}${me.am[GUNS[q[0]].ammo]}` : ''; b.classList.toggle('on', me.sl === i); b.classList.toggle('none', !q); if (b._k === key) continue; b._k = key; const em = el('em', '', q ? Math.max(0, q[1] - shot) : ''); b.replaceChildren(el('strong', '', q ? GUNS[q[0]].name : 'Empty'), ...(q ? [em, el('small', '', ` / ${me.am[GUNS[q[0]].ammo]}`)] : []), el('kbd', '', i + 1)); }
  text($('#heal b'), String(me.he.chai + me.he.thali)); $('#heal').classList.toggle('none', !(me.he.chai + me.he.thali)); text($('#bomb b'), String(me.bo)); $('#bomb').classList.toggle('none', !me.bo);
  const act = me.hl ? [`Having ${HEALS[me.hl[0]].name.toLowerCase()}`, 1 - me.hl[1] / HEALS[me.hl[0]].time] : me.rl && W ? ['Reloading', 1 - me.rl / W.reload] : null; $('#busy').hidden = !act || !me.al; if (act) { text($('#busy span'), act[0]); $('#busy i').style.width = act[1] * 100 + '%'; }
  let near = null, nd = 2.6; if (me.al && mode === MODE.GROUND && me.g[0] && me.g[1]) for (const l of S.loot.values()) if (l.k === 'gun' && Math.abs(l.y - pos.y) < 1.8) { const d = Math.hypot(l.x - pos.x, l.z - pos.z); if (d < nd) { nd = d; near = l; } }
  if ((g.lookT = (g.lookT ?? 0) - dt) < 0) { g.lookT = .12; const was = g.ledge; g.ledge = me.al && mode === MODE.GROUND && g.s.ground && !g.s.climb && pos.y > -.6 && ledge(world, g.s, g.yaw); if (isTouch && !was !== !g.ledge) $('#touch [data-b=jump]').textContent = g.ledge ? 'Climb' : 'Jump'; }
  text($('#prompt'), g.ledge && !near && g.ads < .3 ? 'Space: climb' : near && g.ads < .3 ? `F: swap for ${GUNS[near.id2].name} (${GUNS[near.id2].kind})` : mode === MODE.ABOARD && me.al ? (Math.hypot(pos.x, pos.z) < g.path.open ? 'Space: leave the plane' : 'Almost over the island') : ''); $('#tpick').classList.toggle('show', !!near);
  const st = g.storm, z = $('#zone'); if (st && !g.training) { const out = Math.hypot(pos.x - st[3], pos.z - st[4]) - st[5]; text(z, (wet ? 'In the monsoon! ' : '') + (st[7] ? `Closing in ${time(st[6])}` : st[6] > 0 ? `Monsoon moves in ${time(st[6])}` : 'Final circle') + (out > 0 && me.al ? `, ${Math.ceil(out)} m to safety` : '')); z.className = wet ? 'bad' : ''; } else text(z, '');
  const M = $('#mates'); M.replaceChildren(...(g.training ? [] : mates).map(e => { const d = el('div', e.live ? '' : 'dead'), i = el('i'); i.style.setProperty('--v', (e.live ? e.hp : 0) + '%'); d.append(i, el('span', '', e.name)); return d; }));
  if (!me.al && !g.over) { const e = g.ents.get(g.spec); $('#specnext').textContent = e?.live ? `Watching ${e.name}. Next` : 'Next player'; }
  if (!$('#table').hidden) { const d = el('div'); d.append(scoreTable([...g.roster.values()].map(p => ({ ...p, kills: p.id === myId ? me.k : '', dealt: p.id === myId ? me.dd : g.ents.get(p.id)?.live ? 'alive' : 'out' })), true)); $('#table').replaceChildren(d); }
  { const a = Math.atan2(g.path.vz, g.path.vx), o = g.path.x * -Math.sin(a) + g.path.z * Math.cos(a); mid.x = -Math.sin(a) * o; mid.z = Math.cos(a) * o; }
  { const s = 400 / 150, sc = mapImg.width / SIZE; mini.fillStyle = '#17606b'; mini.fillRect(0, 0, 400, 400); mini.drawImage(mapImg, (pos.x + HALF - 75) * sc, (pos.z + HALF - 75) * sc, 150 * sc, 150 * sc, 0, 0, 400, 400); overlay(mini, (v, zz) => 200 + (v - (zz ? pos.z : pos.x)) * s, s); }
  if (!$('#bigmap').hidden) { big.drawImage(mapImg, 0, 0, 1024, 1024); overlay(big, v => (v + HALF) * 2, 2); big.font = '700 22px system-ui'; big.textAlign = 'center'; big.lineWidth = 5; for (const p of PLACES) { big.strokeStyle = '#0b2229cc'; big.fillStyle = '#fff6e2'; big.strokeText(p.name, (p.x + HALF) * 2, (p.z - p.r + HALF) * 2 - 6); big.fillText(p.name, (p.x + HALF) * 2, (p.z - p.r + HALF) * 2 - 6); } }
  comp.clearRect(0, 0, 840, 60); comp.textAlign = 'center'; comp.fillStyle = '#fff6e2'; comp.shadowColor = '#000'; comp.shadowBlur = 5; const deg = (-g.yaw * 180 / Math.PI % 360 + 360) % 360; for (let a = Math.ceil((deg - 65) / 15) * 15; a <= deg + 65; a += 15) { const x = 420 + (a - deg) * 6.3, n = (a % 360 + 360) % 360, nm = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[n]; comp.globalAlpha = 1 - Math.abs(a - deg) / 75; comp.font = nm ? '800 30px system-ui' : '600 20px system-ui'; comp.fillText(nm ?? n, x, 34); } comp.globalAlpha = 1; comp.fillStyle = '#ffc14d'; comp.fillRect(417, 44, 6, 12);
}
requestAnimationFrame(frame);
{ const back = sessionStorage.tapuBack; delete sessionStorage.tapuBack; if (back) app && back === location.host ? play() : connect(back); }
/** Android's Back: closes whatever is open and says so, or returns false to let the app close. */
window.tapuBack = () => {
  if (g && !$('#bigmap').hidden) toggleMap(false); else if (g && !$('#result').hidden) amHost() ? send({ t: 'stop' }) : quitRoom();
  else if (g) menuOpen() ? $('#menu').hidden = true : openMenu(); else if (joined) quitRoom(); else return false;
  return true;
};
window.tapu = { get g() { return g; }, S, keys, set fire(v) { mouseFire = v; }, set aim(v) { mouseAim = v; } };
