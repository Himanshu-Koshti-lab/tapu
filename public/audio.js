// Every sound is synthesized; there are no audio files.
let ac, out, noiseBuf, rainGain, windGain, engineGain, vol = +(localStorage.tapuVol ?? .7);
export function unlock() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); out = ac.createGain(); out.gain.value = vol;
  const comp = ac.createDynamicsCompressor(); out.connect(comp); comp.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const bed = (type, f, q) => { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ac.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(out); s.start(); return g; };
  rainGain = bed('highpass', 1400, .3); windGain = bed('bandpass', 420, .7);
  // The plane: two slightly detuned engines, chopped by the propellers.
  engineGain = ac.createGain(); engineGain.gain.value = 0; const low = ac.createBiquadFilter(), chop = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain(); low.frequency.value = 340; chop.gain.value = .75; depth.gain.value = .25; lfo.frequency.value = 17; lfo.connect(depth).connect(chop.gain); lfo.start();
  for (const f of [68, 71.5, 137]) { const s = ac.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.connect(low); s.start(); } low.connect(chop).connect(engineGain).connect(out);
}
export const setVolume = v => { vol = v; localStorage.tapuVol = v; if (out) out.gain.value = v; };
export const volume = () => vol;
export function ambience(rain, wind, engine = 0) { if (!ac) return; rainGain.gain.setTargetAtTime(rain * .16, ac.currentTime, .3); windGain.gain.setTargetAtTime(wind * .5, ac.currentTime, .2); engineGain.gain.setTargetAtTime(engine * .09, ac.currentTime, .25); }

const at = (gain, pan, delay = 0) => { const t = ac.currentTime + delay, g = ac.createGain(); let n = g; if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-.85, Math.min(.85, pan)); g.connect(p); n = p; } n.connect(out); return { t, g, gain }; };
function burst(o, { f = 1000, f2 = f, type = 'lowpass', q = .8, a = 1, d = .2 }) {
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, o.t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f2), o.t + d);
  g.gain.setValueAtTime(a * o.gain, o.t); g.gain.exponentialRampToValueAtTime(.0008, o.t + d); s.connect(fl).connect(g).connect(o.g); s.start(o.t, Math.random()); s.stop(o.t + d + .02);
}
function tone(o, { f = 440, f2 = f, type = 'sine', a = .3, d = .15, w = 0 }) {
  const s = ac.createOscillator(), g = ac.createGain(), t = o.t + w; s.type = type; s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a * o.gain, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(g).connect(o.g); s.start(t); s.stop(t + d + .02);
}
const SHOTS = { chidiya: [2600, .13, 190, .55], makkhi: [3300, .09, 230, .42], toofan: [2300, .17, 140, .7], dhamaka: [1500, .34, 85, 1], garud: [1900, .5, 70, 1.1] };
export function shot(id, dist = 0, pan = 0) {
  if (!ac) return; const [f, d, b, a] = SHOTS[id], g = 1 / (1 + (dist / 22) ** 1.5); if (g < .012) return;
  const o = at(g * a, pan, dist / 340), far = 1 / (1 + dist / 45);
  burst(o, { f: f * (.35 + far), f2: 200, a: .9, d: d * (1 + dist / 90) }); tone(o, { f: b * 2, f2: b * .5, type: 'triangle', a: .7, d: d * .9 });
}
export function boom(dist = 0, pan = 0) { if (!ac) return; const o = at(1.5 / (1 + (dist / 30) ** 1.4), pan, dist / 340); burst(o, { f: 1800, f2: 60, a: 1, d: .9 }); tone(o, { f: 110, f2: 28, a: 1, d: .7 }); for (let i = 0; i < 5; i++) burst({ ...o, t: o.t + .08 + Math.random() * .4 }, { f: 4000, f2: 1500, type: 'highpass', a: .25, d: .05 }); }
const ui = fn => (...a) => { if (ac) fn(at(1, 0), ...a); };
export const hit = ui((o, head) => { tone(o, { f: head ? 1500 : 950, f2: head ? 1900 : 800, type: 'triangle', a: .28, d: .07 }); });
export const down = ui(o => { [660, 880, 1320].forEach((f, i) => tone(o, { f, type: 'triangle', a: .22, d: .2, w: i * .06 })); });
export const hurt = ui(o => { burst(o, { f: 700, f2: 120, a: .5, d: .16 }); tone(o, { f: 170, f2: 80, a: .4, d: .14 }); });
export const got = ui((o, k) => { const f = { gun: 420, vest: 360, heal: 620, ammo: 520, bomb: 480 }[k] ?? 500; tone(o, { f, type: 'triangle', a: .16, d: .08 }); tone(o, { f: f * 1.5, type: 'triangle', a: .16, d: .1, w: .06 }); });
export const dry = ui(o => burst(o, { f: 3000, type: 'bandpass', q: 4, a: .3, d: .03 }));
export const swap = ui(o => { burst(o, { f: 1800, type: 'bandpass', q: 3, a: .25, d: .05 }); });
export const reload = ui((o, s) => { for (const w of [.1, s * .5, s * .9]) burst({ ...o, t: o.t + w }, { f: 1500 + w * 400, type: 'bandpass', q: 5, a: .4, d: .05 }); });
export const healed = ui(o => { [392, 494, 587].forEach((f, i) => tone(o, { f, a: .2, d: .3, w: i * .07 })); });
export const warn = ui(o => { [330, 262].forEach((f, i) => tone(o, { f, type: 'sawtooth', a: .1, d: .4, w: i * .3 })); burst(o, { f: 200, f2: 50, a: .5, d: 1.4 }); });
export const won = ui(o => { [294, 370, 440, 587, 740, 880].forEach((f, i) => { tone(o, { f, type: 'triangle', a: .22, d: .5, w: i * .13 }); tone(o, { f: f / 2, a: .16, d: .6, w: i * .13 }); }); });
export const lost = ui(o => { [330, 294, 220].forEach((f, i) => tone(o, { f, type: 'triangle', a: .2, d: .5, w: i * .2 })); });
export function foot(dist, pan, hard) { if (!ac) return; const g = .16 / (1 + (dist / 7) ** 2); if (g > .006) burst(at(g, pan), { f: hard ? 900 : 480, f2: 130, a: 1, d: .07 }); }
export function swish(dist, pan) { if (ac) burst(at(.4 / (1 + dist / 6), pan), { f: 900, f2: 300, type: 'bandpass', a: 1, d: .12 }); }
