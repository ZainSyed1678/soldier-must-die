// All sound is synthesised here at load, then placed in 3D around the listener.
import { clear, wallsBetween } from '/shared/maze.js';

let ctx = null, master, dry, wet, ui, duck, buf = {}, listener = { x: 0, z: 0 }, maze = null, volume = 0.8;
const SR = 32000, TAU = Math.PI * 2, R = Math.random;

// --- tiny synth kit: every function fills a Float32Array ------------------------------------------
const make = (sec, f) => { const n = Math.floor(sec * SR), d = new Float32Array(n); f(d, n); return d; };
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
function band(d, lo, hi, order = 1) {              // simple one-pole band limiting, in place
  const kl = 1 - Math.exp(-TAU * hi / SR), kh = 1 - Math.exp(-TAU * lo / SR);
  for (let o = 0; o < order; o++) { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { a += (d[i] - a) * kl; b += (a - b) * kh; d[i] = a - b; } }
  return d;
}
function reson(d, f, q, g = 1) {                   // two-pole resonator; f may be a function of time
  const out = new Float32Array(d.length); let y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = (TAU * (typeof f === 'function' ? f(i / SR) : f)) / SR, r = Math.exp(-w / (2 * q));
    const y = d[i] * (1 - r) + 2 * r * Math.cos(w) * y1 - r * r * y2; y2 = y1; y1 = y; out[i] = y * g;
  }
  return out;
}
const mix = (...l) => { const n = Math.max(...l.map((x) => x.length)), o = new Float32Array(n); for (const x of l) for (let i = 0; i < x.length; i++) o[i] += x[i]; return o; };
const at = (d, sec) => { const k = Math.floor(sec * SR), o = new Float32Array(d.length + k); o.set(d, k); return o; };
const gain = (d, g) => { for (let i = 0; i < d.length; i++) d[i] *= g; return d; };
const noise = (sec, a, dec) => make(sec, (d, n) => { for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * env(i / SR, a, dec); });
const thump = (sec, f0, f1, dec, drop = 0.03) => make(sec, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR; p += TAU * (f1 + (f0 - f1) * Math.exp(-t / drop)) / SR; d[i] = Math.sin(p) * env(t, 0.001, dec); } });
const drive = (d, k) => { for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k); return d; };
function norm(d, peak = 0.9) { let m = 1e-6; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= peak / m; const f = Math.min(300, d.length); for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f; return d; }
function loop(d, x = 0.4) { const n = Math.floor(x * SR), m = d.length - n, o = d.slice(0, m); for (let i = 0; i < n; i++) { const k = i / n; o[i] = d[i] * Math.sqrt(k) + d[m + i] * Math.sqrt(1 - k); } return o; }
const click = (f, dec = 0.012, q = 7) => reson(noise(0.12, 0.0004, dec), f, q, 7);

function voice(sec, pitch, amp, rasp, formants) {  // a ruined throat
  const src = make(sec, (d, n) => {
    let p = 0, j = 0, br = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR; j += (R() * 2 - 1 - j) * 0.004;
      p = (p + (pitch(t) * (1 + j * 2.6)) / SR) % 1; br += (R() * 2 - 1 - br) * 0.35;
      const sub = Math.sin(p * Math.PI) > 0.4 ? 1 : 0.55;
      d[i] = ((1 - 2 * p) * (1 - rasp) * sub + br * rasp * 1.8) * amp(t);
    }
  });
  return drive(mix(...formants.map(([f, q, g]) => reson(src, f, q, g)), gain(src.slice(), 0.12)), 2.2);
}

export function build() {
  const b = {}, many = (n, f) => Array.from({ length: n }, (_, i) => norm(f(i)));
  b.step = many(5, () => mix(thump(0.16, 130 + R() * 30, 58, 0.03), gain(band(noise(0.16, 0.002, 0.022), 500, 2600), 1.5), at(gain(band(noise(0.13, 0.02, 0.028), 1800, 7000), 0.42 + R() * 0.3), 0.03 + R() * 0.02)));
  b.creep = many(4, () => mix(gain(thump(0.2, 90, 50, 0.03), 0.4), gain(band(noise(0.24, 0.05, 0.05), 900, 4200), 0.9)));
  b.pistol = many(2, () => mix(drive(mix(gain(noise(0.5, 0.0004, 0.022), 1.6), gain(band(noise(0.5, 0.001, 0.09), 200, 2600), 2.2), gain(thump(0.4, 210, 52, 0.07), 1.5)), 2.6), at(gain(click(2900), 0.3), 0.055)));
  b.rifle = many(3, () => mix(drive(mix(gain(noise(0.42, 0.0003, 0.014), 2.4), gain(band(noise(0.42, 0.001, 0.065), 380, 4600), 2.4), gain(thump(0.3, 280, 66, 0.045), 1.4)), 3), at(gain(click(4100), 0.24), 0.04)));
  b.dry = many(1, () => mix(click(2500), at(gain(click(3600), 0.5), 0.012)));
  b.reload0 = many(1, () => mix(gain(click(1700, 0.02), 0.8), at(gain(band(noise(0.16, 0.05, 0.04), 1200, 5000), 0.25), 0.1), at(mix(click(1300, 0.02), gain(thump(0.1, 170, 90, 0.02), 0.6)), 0.72), at(mix(gain(band(noise(0.1, 0.02, 0.02), 1500, 6000), 0.4), at(click(2300, 0.02), 0.06)), 1.12)));
  b.reload1 = many(1, () => mix(gain(click(1500, 0.02), 0.8), at(gain(band(noise(0.2, 0.06, 0.05), 900, 4000), 0.25), 0.12), at(mix(click(1050, 0.026), gain(thump(0.12, 150, 80, 0.025), 0.8)), 1.1), at(mix(gain(band(noise(0.14, 0.03, 0.03), 1500, 6500), 0.5), at(click(1900, 0.02), 0.1), at(click(2700, 0.016), 0.16)), 1.55)));
  b.pick = many(1, () => mix(click(1200, 0.03), at(click(1900, 0.02), 0.07), at(gain(band(noise(0.18, 0.02, 0.05), 900, 5000), 0.5), 0.03), at(mix(click(2400, 0.02), gain(click(900, 0.03), 0.8)), 0.24)));
  b.swap = many(1, () => mix(gain(band(noise(0.2, 0.05, 0.05), 700, 3600), 0.7), at(click(1800, 0.014), 0.13)));
  b.ricochet = many(3, () => mix(gain(band(noise(0.2, 0.0005, 0.02), 900, 7000), 1.3), at(gain(band(noise(0.3, 0.01, 0.07), 2000, 8000), 0.25), 0.03)));
  b.flesh = many(2, () => mix(thump(0.16, 170, 70, 0.03), gain(band(noise(0.18, 0.002, 0.035), 300, 1700), 1.4)));
  b.hitmark = many(1, () => gain(mix(click(3300, 0.01, 12), at(click(2500, 0.008, 12), 0.018)), 1));
  b.killmark = many(1, () => mix(click(1500, 0.05, 16), at(click(1000, 0.09, 18), 0.07)));
  b.hurt = many(1, () => mix(thump(0.3, 130, 42, 0.07), gain(band(noise(0.25, 0.002, 0.05), 200, 1100), 1.2)));
  b.fall = many(1, () => mix(gain(voice(0.42, (t) => 150 - t * 120, (t) => env(t, 0.02, 0.13), 0.5, [[620, 6, 3], [1150, 8, 1.6]]), 0.5), at(mix(thump(0.4, 95, 38, 0.08), gain(band(noise(0.4, 0.004, 0.07), 150, 1300), 1.4)), 0.42), at(gain(click(1300, 0.03), 0.35), 0.56)));

  // Bell: inharmonic partials, each fading at its own rate.
  const toll = (f, sec) => make(sec, (d, n) => {
    const P = [[0.5, 0.5, 3.4], [1, 1, 2.7], [1.003, 0.6, 2.4], [1.19, 0.75, 2], [1.5, 0.42, 1.5], [2, 0.85, 1.4], [2.006, 0.4, 1.2], [2.52, 0.3, 0.8], [3.01, 0.26, 0.6], [4.17, 0.2, 0.36], [5.43, 0.15, 0.22], [6.8, 0.1, 0.14]];
    for (let i = 0; i < n; i++) { const t = i / SR; let v = 0; for (const [m, a, k] of P) v += Math.sin(TAU * f * m * t + m) * a * Math.exp(-t / k); d[i] = v * Math.min(1, t / 0.002); }
  });
  b.bell = [norm(mix(toll(196, 5), gain(band(noise(0.1, 0.001, 0.02), 900, 4000), 1.2), gain(thump(0.3, 160, 90, 0.05), 0.8)), 0.95)];

  // The crawler.
  b.drag = many(3, () => mix(gain(band(noise(0.5, 0.12, 0.13), 120, 900, 2), 6), gain(band(noise(0.45, 0.1, 0.1), 1500, 4800), 0.28)));
  b.slap = many(3, () => mix(thump(0.12, 150, 66, 0.02), gain(band(noise(0.12, 0.001, 0.016), 500, 3400), 1.3)));
  b.scrape = many(2, () => reson(mix(band(noise(0.42, 0.05, 0.13), 1500, 7000), gain(click(2100, 0.03), 0.4)), 2700, 5, 1.6));
  b.breath = [norm(loop(make(5.2, (d) => {
    const v = voice(5.2, (t) => 47 + Math.sin(t * 2.1) * 9, (t) => { const p = (t / 1.6) % 1; return p < 0.42 ? Math.sin((p / 0.42) * Math.PI) * 0.6 : p < 0.94 ? Math.sin(((p - 0.42) / 0.52) * Math.PI) : 0; }, 0.6, [[410, 5, 3.5], [980, 7, 1.8], [2350, 8, 0.7]]);
    d.set(v.subarray(0, d.length));
  }), 0.4), 0.8)];
  b.growl = many(2, (i) => voice(1.35, (t) => (i ? 92 : 78) + Math.sin(t * 5) * 22 + t * 26, (t) => env(t, 0.09, 0.62), 0.42, [[(t) => 480 + t * 380, 5, 3.4], [1260, 7, 2], [2700, 8, 0.8]]));
  b.scream = [norm(mix(
    voice(2.9, (t) => 130 + 310 * Math.sin(Math.min(1, t / 1.05) * 1.7) + Math.sin(t * 37) * 25, (t) => Math.min(1, t / 0.12) * Math.min(1, Math.max(0, (2.8 - t) / 1.3)), 0.36, [[(t) => 700 + 500 * Math.sin(t * 1.7), 5, 3.2], [1650, 7, 2.4], [3000, 9, 1.4]]),
    gain(voice(2.9, (t) => 61 + t * 7, (t) => Math.min(1, t / 0.3) * Math.min(1, (2.9 - t) / 1.4), 0.5, [[300, 4, 3], [760, 6, 2]]), 0.7)), 0.95)];
  b.sniff = many(2, () => mix(...[0, 0.24, 0.43].map((s, i) => at(gain(reson(make(0.2, (d, n) => { for (let k = 0; k < n; k++) d[k] = (R() * 2 - 1) * Math.sin((k / n) * Math.PI) ** 2; }), (t) => 1300 + t * 5200, 3, 3), 0.7 + i * 0.15), s))));
  b.windup = [norm(voice(0.62, (t) => 110 + t * 210, (t) => Math.min(1, t / 0.45), 0.55, [[600, 5, 3], [1400, 6, 2.4]]))];
  b.clang = [norm(mix(gain(toll(1130, 0.9), 0.4), gain(click(2600, 0.06, 20), 1), thump(0.3, 220, 70, 0.05), gain(band(noise(0.25, 0.0008, 0.05), 700, 6000), 1.2)))];
  b.crunch = [norm(mix(thump(0.35, 190, 46, 0.07), gain(band(noise(0.3, 0.001, 0.06), 250, 2000), 1.7), at(gain(band(noise(0.2, 0.001, 0.02), 1500, 6000), 0.8), 0.02), at(gain(thump(0.3, 110, 40, 0.06), 0.7), 0.3)))];
  b.feed = many(2, () => mix(gain(band(noise(0.3, 0.05, 0.06), 300, 1900), 1.3), at(gain(reson(noise(0.2, 0.02, 0.04), (t) => 500 + t * 2400, 5, 3), 0.7), 0.12)));

  // Hod: a dry electric throat, spikes on tile, long fingers through the air.
  b.hodcall = [norm(mix(
    voice(2.6, (t) => 520 - 330 * Math.min(1, t / 0.7) + Math.sin(t * 61) * 40, (t) => Math.min(1, t / 0.03) * Math.exp(-t / 0.75), 0.5, [[1450, 6, 3], [2900, 9, 2.2], [4300, 10, 1.2]]),
    gain(voice(2.6, (t) => 38 + Math.sin(t * 9) * 5, (t) => Math.min(1, t / 0.15) * Math.min(1, (2.6 - t) / 1.2), 0.4, [[210, 4, 4], [520, 5, 2]]), 1.1), gain(thump(1.4, 70, 27, 0.5, 0.2), 1.1)), 0.95)];
  b.hodstep = many(4, () => mix(click(2300 + R() * 700, 0.02, 11), at(gain(click(5100, 0.008), 0.35), 0.01), gain(thump(0.09, 190, 90, 0.014), 0.55)));
  b.hodhum = [norm(loop(make(4.4, (d, n) => { let k = 0; for (let i = 0; i < n; i++) { const t = i / SR; if (R() < 0.0011) k = 1; k *= 0.9965; d[i] = (Math.sin(TAU * 58 * t) * 0.5 + Math.sin(TAU * 116.4 * t) * 0.3 + Math.sin(TAU * 1743 * t) * 0.05) * (0.7 + 0.3 * Math.sin(t * 5.7)) + (R() * 2 - 1) * k * 0.5; } }), 0.4), 0.7)];
  b.swipe = many(2, () => reson(noise(0.3, 0.1, 0.05), (t) => 900 + 3800 * Math.sin(Math.min(1, t / 0.24) * Math.PI), 1.6, 3));
  b.rip = [norm(mix(gain(band(noise(0.4, 0.002, 0.07), 400, 3600), 1.6), thump(0.24, 180, 60, 0.05), at(gain(band(noise(0.25, 0.01, 0.05), 1200, 6000), 0.7), 0.05)))];
  // A jumpscare: every string on the instrument at once, and somebody screaming behind it.
  b.stinger = [norm(drive(mix(
    make(1.5, (d, n) => { const F = [311, 329.6, 349.2, 622, 659, 1244, 1396, 2093]; for (let i = 0; i < n; i++) { const t = i / SR, e = Math.min(1, t / 0.004) * Math.exp(-t / 0.42); let v = 0; for (const f of F) v += ((f * (1 + Math.sin(t * 41 + f) * 0.006) * t) % 1) * 2 - 1; d[i] = (v / F.length) * e * 1.7; } }),
    gain(voice(1.4, (t) => 640 + Math.sin(t * 47) * 90 - t * 190, (t) => Math.min(1, t / 0.01) * Math.exp(-t / 0.36), 0.45, [[1100, 5, 3], [2500, 7, 2.4], [3900, 9, 1.2]]), 0.8), gain(thump(0.9, 120, 33, 0.24, 0.08), 1.6)), 1.8), 0.98)];
  b.pant = many(2, () => gain(reson(make(0.62, (d, n) => { for (let k = 0; k < n; k++) d[k] = (R() * 2 - 1) * (k / n < 0.4 ? Math.sin((k / n / 0.4) * Math.PI) * 0.55 : Math.sin(((k / n - 0.4) / 0.6) * Math.PI)); }), (t) => (t < 0.25 ? 1500 : 900), 1.4, 2), 1));
  b.whisper = many(2, () => { const s = make(1.9, (d, n) => { for (let k = 0; k < n; k++) { const t = k / SR; d[k] = (R() * 2 - 1) * Math.max(0, Math.sin(t * 17 + Math.sin(t * 5.1) * 2.4)) * Math.sin((k / n) * Math.PI); } }); return mix(reson(s, (t) => 1500 + Math.sin(t * 9) * 600, 5, 2.4), reson(s, (t) => 3400 + Math.sin(t * 13) * 700, 7, 1.4)); });

  b.heart = [norm(mix(thump(0.3, 74, 42, 0.055), at(gain(thump(0.3, 66, 38, 0.06), 0.72), 0.2)))];
  b.wind = [norm(loop(make(11, (d, n) => {
    let a = 0, l = 0, g = 0; for (let i = 0; i < n; i++) { const t = i / SR; a += (R() * 2 - 1 - a) * 0.02; const w = 0.5 + 0.5 * Math.sin(t * 0.57) * Math.sin(t * 1.31 + 1); l += (a - l) * (0.05 + w * 0.13); g += ((R() * 2 - 1) - g) * 0.4; d[i] = l * (0.45 + w) * 3 + g * w * w * 0.05; }
  }), 1.5), 0.7)];
  b.drone = [norm(loop(make(9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = Math.sin(TAU * 41 * t) * 0.6 + Math.sin(TAU * 41.7 * t) * 0.5 + Math.sin(TAU * 58.1 * t + Math.sin(t * 0.9) * 2) * 0.3 + Math.sin(TAU * 123.5 * t + Math.sin(t * 1.7)) * 0.05 * (1 + Math.sin(t * 0.8)); } }), 1.5), 0.7)];
  b.hit = [norm(mix(gain(toll(58, 3.4), 0.7), gain(thump(1.2, 90, 30, 0.35), 1.2), gain(band(noise(1.4, 0.004, 0.3), 60, 700, 2), 5)))];
  b.tick = [norm(click(1400, 0.012, 9), 0.6)];
  b.dawn = [norm(make(6, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR, a = Math.min(1, t / 1.6) * Math.min(1, (6 - t) / 3); let v = 0; for (const [f, g] of [[98, 1], [147, 0.7], [196, 0.6], [246.9, 0.45], [294, 0.3]]) v += Math.sin(TAU * f * t + Math.sin(t * 1.3 + f) * 0.7) * g; d[i] = v * a; } }), 0.8)];
  return b;
}

// --- playback --------------------------------------------------------------------------------------
let bufReady = null;
export function warmAudio() {                      // safe before any click: just maths, on another thread
  bufReady ||= new Promise((done) => {
    const w = new Worker(new URL('./audio-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { buf = e.data; w.terminate(); done(); };
    w.onerror = () => { buf = build(); done(); };
  });
  return bufReady;
}
export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    master = ctx.createGain(); master.gain.value = volume * volume;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.14;
    duck = ctx.createGain(); dry = ctx.createGain(); wet = ctx.createGain(); ui = ctx.createGain();
    const verb = ctx.createConvolver(), CR = ctx.sampleRate, ir = ctx.createBuffer(2, Math.floor(CR * 1.7), CR);
    for (let c = 0; c < 2; c++) {                  // slap off hard parallel walls, then a short tail
      const d = ir.getChannelData(c); let l = 0;
      for (let i = 0; i < d.length; i++) { const t = i / CR; l += ((R() * 2 - 1) - l) * (0.75 * Math.exp(-t * 2.2) + 0.08); d[i] = l * Math.exp(-t / 0.34) * Math.min(1, t / 0.012); }
      for (const [t, g] of [[0.019, 0.7], [0.034, 0.5], [0.057, 0.45], [0.083, 0.3], [0.121, 0.22]]) d[Math.floor((t + c * 0.004) * CR)] += g;
    }
    verb.buffer = ir; wet.gain.value = 0.5;
    dry.connect(duck); wet.connect(verb).connect(duck); duck.connect(lim); ui.connect(lim); lim.connect(master).connect(ctx.destination);
    for (const [k, list] of Object.entries(buf)) buf[k] = list.map((d) => { const a = ctx.createBuffer(1, d.length, SR); a.copyToChannel(d, 0); return a; });
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export const setVolume = (v) => { volume = v; if (ctx) master.gain.setTargetAtTime(v * v, ctx.currentTime, 0.02); };
export const setMaze = (m) => { maze = m; };
export const analyser = () => { if (!ctx) return null; const a = ctx.createAnalyser(); a.fftSize = 2048; master.connect(a); return a; };

export function setListener(x, z, yaw) {
  if (!ctx) return;
  listener.x = x; listener.z = z;
  const l = ctx.listener, t = ctx.currentTime, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if (l.positionX) {
    const s = (p, v) => p.setTargetAtTime(v, t, 0.012);
    s(l.positionX, x); s(l.positionY, 1.6); s(l.positionZ, z); s(l.forwardX, fx); s(l.forwardY, 0); s(l.forwardZ, fz); l.upY.value = 1; l.upX.value = 0; l.upZ.value = 0;
  } else { l.setPosition(x, 1.6, z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
}

const pick = (name) => { const l = buf[name]; return l && l[Math.floor(R() * l.length)]; };

export function play(name, vol = 1, rate = 1, delay = 0, verb = 0) {
  if (!ctx || !buf[name]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = pick(name); s.playbackRate.value = rate * (0.97 + R() * 0.06); g.gain.value = vol;
  s.connect(g).connect(ui); s.start(ctx.currentTime + delay);
  if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v).connect(wet); }
}

// How muffled is something over there? Every wall in the way takes the edge off.
function occlusion(x, z) {
  if (!maze || clear(maze, listener.x, listener.z, x, z)) return { f: 17000, g: 1 };
  const n = Math.min(6, wallsBetween(maze, listener.x, listener.z, x, z));
  return { f: 5200 * Math.pow(0.68, n - 1), g: Math.pow(0.86, n) };
}

function panner(x, y, z, ref, roll) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 200;
  p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
  return p;
}

// opts: vol, rate, ref (distance at full volume), roll, y, verb, muffle (false = always clear), delay
export function play3d(name, x, z, o = {}) {
  if (!ctx || !buf[name]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), p = panner(x, o.y ?? 0.4, z, o.ref ?? 2.2, o.roll ?? 1.1);
  const oc = o.muffle === false ? { f: 18000, g: 1 } : occlusion(x, z);
  s.buffer = pick(name); s.playbackRate.value = (o.rate ?? 1) * (0.94 + R() * 0.12);
  g.gain.value = (o.vol ?? 1) * oc.g; f.type = 'lowpass'; f.frequency.value = oc.f; f.Q.value = 0.3;
  s.connect(f).connect(g).connect(p).connect(dry);
  const v = ctx.createGain(); v.gain.value = o.verb ?? 0.35; p.connect(v).connect(wet);
  s.start(ctx.currentTime + (o.delay ?? 0));
  s.onended = () => { p.disconnect(); v.disconnect(); g.disconnect(); };
}

export class Loop3d {                              // a sound that follows something
  constructor(name, vol, ref, roll) {
    if (!ctx) return;
    this.s = ctx.createBufferSource(); this.s.buffer = buf[name][0]; this.s.loop = true;
    this.g = ctx.createGain(); this.g.gain.value = 0; this.f = ctx.createBiquadFilter(); this.f.type = 'lowpass';
    this.p = panner(0, 0.5, 0, ref, roll); this.vol = vol; this.n = 0;
    this.s.connect(this.f).connect(this.g).connect(this.p).connect(dry);
    const v = ctx.createGain(); v.gain.value = 0.3; this.p.connect(v).connect(wet);
    this.s.start();
  }
  set(x, z, k = 1, rate = 1) {
    if (!this.s) return;
    const t = ctx.currentTime;
    if (this.n++ % 6 === 0) this.oc = occlusion(x, z);
    this.p.positionX.setTargetAtTime(x, t, 0.03); this.p.positionZ.setTargetAtTime(z, t, 0.03);
    this.f.frequency.setTargetAtTime(this.oc.f, t, 0.08); this.g.gain.setTargetAtTime(this.vol * k * this.oc.g, t, 0.1); this.s.playbackRate.setTargetAtTime(rate, t, 0.15);
  }
  stop() { if (this.s) { this.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); this.s.stop(ctx.currentTime + 0.5); this.s = null; } }
}

export class Bed {                                 // non-positional loops: wind, drone
  constructor(name, vol) { if (!ctx) return; this.s = ctx.createBufferSource(); this.s.buffer = buf[name][0]; this.s.loop = true; this.g = ctx.createGain(); this.g.gain.value = 0; this.s.connect(this.g).connect(duck); this.s.start(0, R() * 3); this.fade(vol, 1.2); }
  fade(v, t = 0.5) { if (this.s) this.g.gain.setTargetAtTime(v, ctx.currentTime, t); }
  stop() { if (this.s) { this.fade(0, 0.3); this.s.stop(ctx.currentTime + 1.5); this.s = null; } }
}

// Close gunfire deafens you for a moment; footsteps vanish under it.
export function deafen(k) { if (!ctx) return; const t = ctx.currentTime; duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(Math.max(0.35, 1 - k), t + 0.06); duck.gain.setTargetAtTime(1, t + 0.1, 0.28); }
export const ready = () => !!ctx;
export const rawBuffers = () => buf;
