// Sounds are recordings from the sound folder, or synthesised here at load. Either way they are placed in 3D around the listener.
import { clear, wallsBetween } from '/shared/maze.js';

let ctx = null, master, dry, wet, ui, duck, air, entity, buf = {}, listener = { x: 0, z: 0 }, maze = null;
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
  b.step = many(5, () => mix(gain(thump(0.16, 130 + R() * 30, 58, 0.03), 0.7), gain(band(noise(0.16, 0.002, 0.022), 500, 2600), 2.3), at(gain(band(noise(0.13, 0.02, 0.028), 1800, 7000), 0.42 + R() * 0.3), 0.03 + R() * 0.02)));
  b.shuffle = many(4, () => mix(gain(thump(0.2, 90, 50, 0.03), 0.4), gain(band(noise(0.24, 0.05, 0.05), 900, 4200), 0.9)));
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

  // Hod: a huge weight coming down on tile, claws dragging after it, and an arm through the air. Its voice is a recording.
  b.hodroar = [norm(mix(
    voice(2.8, (t) => 74 - t * 9 + Math.sin(t * 23) * 7, (t) => Math.min(1, t / 0.12) * Math.min(1, (2.8 - t) / 1.5), 0.45, [[260, 4, 4], [620, 5, 2.6], [1150, 6, 1.4]]),
    gain(voice(2.8, (t) => 41 + Math.sin(t * 9) * 5, (t) => Math.min(1, t / 0.2) * Math.min(1, (2.8 - t) / 1.2), 0.4, [[180, 4, 4], [430, 5, 2]]), 0.9)), 0.95)];
  b.hodstep = many(4, () => mix(thump(0.42, 74 + R() * 14, 31, 0.1, 0.05), gain(band(noise(0.34, 0.006, 0.07), 60, 420, 2), 3.4), gain(band(noise(0.2, 0.003, 0.035), 350, 1900), 1.7), at(gain(band(noise(0.3, 0.09, 0.06), 260, 1500), 0.5 + R() * 0.3), 0.09)));
  b.swipe = many(2, () => reson(noise(0.3, 0.1, 0.05), (t) => 900 + 3800 * Math.sin(Math.min(1, t / 0.24) * Math.PI), 1.6, 3));
  b.rip = [norm(mix(gain(band(noise(0.4, 0.002, 0.07), 400, 3600), 1.6), thump(0.24, 180, 60, 0.05), at(gain(band(noise(0.25, 0.01, 0.05), 1200, 6000), 0.7), 0.05)))];
  // Abhishek: a fat dead man with something on his mind.
  b.groan = many(4, (i) => { const n = 1.1 + R() * 0.8, f = 68 + i * 9; return gain(voice(n, (t) => f + Math.sin(t * 3.1 + i) * 9 - (t / n) * 14, (t) => Math.sin(Math.min(1, t / n) * Math.PI) ** 0.7, 0.34, [[(t) => 330 + Math.sin(t * 2.4 + i) * 110, 6, 3.6], [820 + i * 60, 7, 1.7], [2250, 9, 0.5]]), 0.55); });
  // Jobbed: a big sheet of paper flapping along.
  b.paper = [norm(loop(make(3.4, (d, n) => { let k = 0, a = 0; for (let i = 0; i < n; i++) { const t = i / SR; if (R() < 0.0009) k = 0.5 + R() * 0.5; k *= 0.9982; a += ((R() * 2 - 1) - a) * 0.55; d[i] = a * (0.12 + k + 0.35 * Math.max(0, Math.sin(TAU * 4.7 * t)) ** 3); } }), 0.4), 0.8)];
  // A jumpscare: every string on the instrument at once, and somebody screaming behind it.
  b.stinger = [norm(drive(mix(
    make(1.5, (d, n) => { const F = [311, 329.6, 349.2, 622, 659, 1244, 1396, 2093]; for (let i = 0; i < n; i++) { const t = i / SR, e = Math.min(1, t / 0.004) * Math.exp(-t / 0.42); let v = 0; for (const f of F) v += ((f * (1 + Math.sin(t * 41 + f) * 0.006) * t) % 1) * 2 - 1; d[i] = (v / F.length) * e * 1.7; } }),
    gain(voice(1.4, (t) => 640 + Math.sin(t * 47) * 90 - t * 190, (t) => Math.min(1, t / 0.01) * Math.exp(-t / 0.36), 0.45, [[1100, 5, 3], [2500, 7, 2.4], [3900, 9, 1.2]]), 0.8), gain(thump(0.9, 120, 33, 0.24, 0.08), 1.6)), 1.8), 0.98)];
  // The siren on the gate: an old hand-cranked one, up and down for ten seconds. And the gate itself.
  b.siren = [norm(drive(make(10, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const t = i / SR, f = 210 + 420 * (0.5 - 0.5 * Math.cos((t / 3.33) * TAU)) ** 0.7; p = (p + f / SR) % 1; const v = (p < 0.5 ? 1 : -1) * 0.5 + Math.sin(p * TAU) * 0.6 + (R() * 2 - 1) * 0.05; d[i] = v * Math.min(1, t / 0.5) * Math.min(1, (10 - t) / 0.6); } }), 1.3), 0.9)];
  b.gate = [norm(mix(reson(make(2.2, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (R() * 2 - 1) * Math.min(1, t / 0.1) * Math.exp(-t / 0.9) * (0.4 + 0.6 * Math.abs(Math.sin(t * 23 + Math.sin(t * 7) * 3))); } }), (t) => 420 - t * 90 + Math.sin(t * 19) * 60, 9, 3), at(gain(thump(0.7, 120, 34, 0.18), 1.4), 0.02), at(gain(toll(140, 2), 0.5), 1.5), at(gain(thump(0.7, 100, 30, 0.2), 1.2), 1.5)))];
  b.pant = many(2, () => gain(reson(make(0.62, (d, n) => { for (let k = 0; k < n; k++) d[k] = (R() * 2 - 1) * (k / n < 0.4 ? Math.sin((k / n / 0.4) * Math.PI) * 0.55 : Math.sin(((k / n - 0.4) / 0.6) * Math.PI)); }), (t) => (t < 0.25 ? 1500 : 900), 1.4, 2), 1));
  b.whisper = many(2, () => { const s = make(1.9, (d, n) => { for (let k = 0; k < n; k++) { const t = k / SR; d[k] = (R() * 2 - 1) * Math.max(0, Math.sin(t * 17 + Math.sin(t * 5.1) * 2.4)) * Math.sin((k / n) * Math.PI); } }); return mix(reson(s, (t) => 1500 + Math.sin(t * 9) * 600, 5, 2.4), reson(s, (t) => 3400 + Math.sin(t * 13) * 700, 7, 1.4)); });

  const beat = (f, k) => gain(mix(drive(thump(0.3, f, f * 0.57, 0.055), 2.4), gain(band(noise(0.12, 0.006, 0.022), 220, 760, 2), 3.2)), k);   // the knock on top is what a small speaker plays
  b.heart = [norm(mix(beat(74, 1), at(beat(66, 0.72), 0.2)))];
  b.wind = [norm(loop(make(11, (d, n) => {
    let a = 0, l = 0, g = 0; for (let i = 0; i < n; i++) { const t = i / SR; a += (R() * 2 - 1 - a) * 0.02; const w = 0.5 + 0.5 * Math.sin(t * 0.57) * Math.sin(t * 1.31 + 1); l += (a - l) * (0.05 + w * 0.13); g += ((R() * 2 - 1) - g) * 0.4; d[i] = l * (0.45 + w) * 3 + g * w * w * 0.05; }
  }), 1.5), 0.7)];
  b.drone = [norm(loop(make(9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = Math.sin(TAU * 41 * t) * 0.6 + Math.sin(TAU * 41.7 * t) * 0.5 + Math.sin(TAU * 58.1 * t + Math.sin(t * 0.9) * 2) * 0.3 + Math.sin(TAU * 123.5 * t + Math.sin(t * 1.7)) * 0.05 * (1 + Math.sin(t * 0.8)); } }), 1.5), 0.7)];
  b.hit = [norm(mix(gain(toll(58, 3.4), 0.7), gain(thump(1.2, 90, 30, 0.35), 1.2), gain(band(noise(1.4, 0.004, 0.3), 60, 700, 2), 5)))];
  b.tick = [norm(click(1400, 0.012, 9), 0.6)];
  b.dawn = [norm(make(6, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR, a = Math.min(1, t / 1.6) * Math.min(1, (6 - t) / 3); let v = 0; for (const [f, g] of [[98, 1], [147, 0.7], [196, 0.6], [246.9, 0.45], [294, 0.3]]) v += Math.sin(TAU * f * t + Math.sin(t * 1.3 + f) * 0.7) * g; d[i] = v * a; } }), 0.8)];

  // The opening film: tired lamps, rain, what happens to Abhishek, and voices through a glass wall.
  b.hum = [norm(loop(make(3.4, (d, n) => { let a = 0; for (let i = 0; i < n; i++) { const t = i / SR; a += ((R() * 2 - 1) - a) * 0.3; const v = Math.sin(TAU * 100 * t); d[i] = v * 0.5 + Math.sin(TAU * 200 * t + 0.4) * 0.5 + Math.sin(TAU * 300 * t) * 0.22 + Math.sin(TAU * 600 * t + 1) * 0.1 + a * 0.25 * Math.max(0, v) ** 6; } }), 0.4), 0.6)];
  b.zap = many(4, () => mix(...Array.from({ length: 5 }, (_, i) => at(gain(band(noise(0.06, 0.0004, 0.004 + R() * 0.01), 1800, 9000), 0.4 + R() * 0.8), i * 0.018 + R() * 0.03)), gain(click(5200, 0.02, 14), 0.4)));
  b.rain = [norm(loop(make(6, (d, n) => { let a = 0, l = 0, k = 0, f = 0; for (let i = 0; i < n; i++) { a = R() * 2 - 1; l += (a - l) * 0.35; if (R() < 0.0035) { k = 0.3 + R() * 0.7; f = 0; } k *= 0.988; f++; d[i] = (a - l) * 0.3 + l * 0.12 + Math.sin(f * 0.5) * k * 0.22; } }), 0.5), 0.7)];
  b.wet = many(5, () => mix(gain(thump(0.14, 120 + R() * 25, 60, 0.025), 0.8), gain(band(noise(0.16, 0.003, 0.03), 700, 3800), 1.1), at(gain(band(noise(0.18, 0.03, 0.03), 2200, 8000), 0.5), 0.05)));
  b.jab = [norm(mix(gain(band(noise(0.09, 0.0006, 0.012), 1500, 8000), 1.4), gain(thump(0.2, 190, 70, 0.03), 0.9), at(gain(reson(noise(0.34, 0.03, 0.09), (t) => 700 + t * 3800, 4, 3), 0.8), 0.03)))];
  b.gasp = [norm(mix(gain(reson(make(0.5, (d, n) => { for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.sin((i / n) * Math.PI) ** 0.6; }), (t) => 900 + t * 1500, 2.2, 3), 0.8), gain(voice(0.75, (t) => 215 - t * 120, (t) => env(t, 0.03, 0.22), 0.5, [[690, 6, 3], [1180, 8, 1.8], [2500, 9, 0.6]]), 0.8)))];
  b.choke = many(2, (i) => voice(0.9, (t) => 120 - i * 14 - t * 34, (t) => Math.max(0, Math.sin(t * 21 + i) * 0.6 + 0.4) * Math.sin(Math.min(1, t / 0.9) * Math.PI), 0.62, [[540, 6, 3], [1050, 8, 1.6], [2300, 9, 0.5]]));
  b.thud = [norm(mix(thump(0.9, 78, 27, 0.17, 0.05), gain(band(noise(0.4, 0.002, 0.05), 90, 900), 2.2), at(gain(thump(0.5, 62, 30, 0.1), 0.6), 0.13), at(gain(band(noise(0.5, 0.02, 0.1), 1400, 7000), 0.55), 0.02)))];
  b.pop = [norm(mix(gain(band(noise(0.5, 0.0004, 0.03), 500, 9000), 1.6), thump(0.3, 240, 60, 0.05), ...Array.from({ length: 9 }, (_, i) => at(gain(click(2600 + R() * 4200, 0.03, 22), 0.25 + R() * 0.3), 0.05 + i * 0.05 + R() * 0.05))))];
  b.clink = [norm(mix(gain(click(4300, 0.05, 30), 1), at(gain(click(5100, 0.04, 30), 0.6), 0.11), at(gain(click(4700, 0.03, 30), 0.35), 0.18)))];
  b.shatter = [norm(mix(gain(thump(0.24, 150, 52, 0.05), 1.1), gain(band(noise(0.22, 0.0008, 0.04), 900, 7000), 1.3), ...Array.from({ length: 14 }, () => at(gain(click(2800 + R() * 5200, 0.02 + R() * 0.03, 24), 0.2 + R() * 0.45), R() * 0.24)), at(gain(reson(noise(0.3, 0.05, 0.07), (t) => 900 + t * 2600, 4, 3), 0.4), 0.06)))];
  b.squirt = [norm(gain(reson(noise(0.26, 0.02, 0.06), (t) => 3600 + t * 5200, 3, 3), 1), 0.6)];
  b.scratch = many(5, (i) => { const n = 0.5; return mix(...[0, 0.012, 0.021, 0.034].map((s, k) => at(gain(reson(make(n, (d, m) => { let g = 0; for (let j = 0; j < m; j++) { const t = j / SR; if (R() < 0.02) g = 0.4 + R() * 0.6; g *= 0.996; d[j] = (R() * 2 - 1) * (0.25 + g) * Math.sin(Math.min(1, t / n) * Math.PI) ** 0.5; } }), (t) => 1900 + k * 520 + i * 90 + Math.sin(t * 31 + k) * 260, 9, 3), 0.7), s)), gain(band(noise(n, 0.08, 0.14), 200, 1200), 0.5)); });
  // Talk and laughter in the next room: no words, just the tune of them.
  b.murmur = [norm(loop(band(make(7, (d) => {
    const say = (from, sec, f, rate, k) => { const v = voice(sec, (t) => f * (1 + Math.sin(t * 5.3 + f) * 0.1 + Math.sin(t * 1.7) * 0.08), (t) => Math.max(0, Math.sin(t * rate + Math.sin(t * 2.9) * 1.6)) ** 0.7 * Math.sin((t / sec) * Math.PI) ** 0.4, 0.16, [[480, 4, 3], [1100, 6, 1.2]]), o = Math.floor(from * SR); for (let i = 0; i < v.length && i + o < d.length; i++) d[i + o] += v[i] * k; };
    const laugh = (from, f, k) => { const v = voice(1.1, (t) => f * (1.2 - t * 0.28), (t) => Math.max(0, Math.sin(t * 33)) ** 1.5 * Math.exp(-t * 1.3), 0.3, [[760, 5, 3], [1500, 7, 1.4]]), o = Math.floor(from * SR); for (let i = 0; i < v.length && i + o < d.length; i++) d[i + o] += v[i] * k; };
    say(0.1, 1.7, 118, 24, 1); laugh(1.7, 270, 0.7); laugh(1.95, 315, 0.5); say(2.9, 1.2, 226, 27, 0.6); say(4.1, 1.5, 112, 23, 1); laugh(5.3, 290, 0.7); laugh(5.6, 128, 0.7);
  }), 90, 760, 2), 0.4), 0.8)];

  // The ending. Nobody's words are recorded: a soldier talks through a mask, one muffled syllable at a time, and HOD from somewhere lower down.
  const VOWELS = [[640, 1150], [480, 1750], [430, 900], [560, 1000], [330, 2050], [590, 1500]], word = (sec, f, rasp, [a, c]) => voice(sec, (t) => f * (1.06 - t * 0.7), (t) => Math.min(1, t / 0.022) * Math.sin(Math.min(1, t / sec) * Math.PI) ** 0.8, rasp, [[a, 5, 3], [c, 7, 1.5]]);
  b.syl = many(6, (i) => band(word(0.17, 128, 0.2, VOWELS[i]), 140, 1100, 2)); b.hodsyl = many(6, (i) => mix(word(0.24, 74, 0.34, VOWELS[i]), gain(word(0.24, 37, 0.3, [210, 520]), 0.6)));
  b.laugh = [norm(voice(1.75, (t) => 104 - t * 13 - (t % 0.46) * 38, (t) => { const k = (t % 0.46) / 0.46, n = Math.floor(t / 0.46); return n > 3 ? 0 : Math.min(1, k / 0.06) * Math.exp(-k * 3.4) * (1 - n * 0.14); }, 0.36, [[(t) => 690 - t * 60, 5, 3.2], [1120, 7, 1.8], [2500, 9, 0.5]]))];
  b.hodname = [norm(voice(1.5, (t) => 63 - t * 11, (t) => (t < 0.16 ? t * 2 : Math.min(1, (t - 0.12) / 0.16) * Math.exp(-Math.max(0, t - 0.5) * 2.6)), 0.66, [[(t) => 620 - Math.min(1, t) * 170, 6, 3.4], [(t) => 1050 - Math.min(1, t) * 160, 7, 1.9], [2450, 9, 0.5]]))];
  b.home = [norm(((s) => mix(reson(s, (t) => 760 - Math.min(1, t / 0.9) * 420, 5, 3), gain(reson(s, (t) => 1350 - Math.min(1, t / 0.9) * 620, 7, 2.2), 0.8), gain(band(s.slice(), 2600, 7000), 0.16)))(make(1.9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (R() * 2 - 1) * Math.min(1, t / 0.18) * Math.min(1, (1.9 - t) / 1.1) ** 1.6; } })), 0.8)];
  b.chime = [norm(make(2.2, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; let v = 0; for (const [m, a, k] of [[1, 1, 0.9], [2.01, 0.4, 0.5], [2.76, 0.32, 0.36], [5.4, 0.12, 0.14]]) v += Math.sin(TAU * 392 * m * t) * a * Math.exp(-t / k); d[i] = v * Math.min(1, t / 0.006); } }), 0.8)];
  b.charge = [norm(make(3.4, (d, n) => { let p = 0, q = 0, a = 0; for (let i = 0; i < n; i++) { const t = i / SR, k = t / 3.4, f = 82 * 2 ** (k * k * 2.6); p = (p + f / SR) % 1; q = (q + (f * 1.503) / SR) % 1; a += ((R() * 2 - 1) - a) * (0.08 + k * 0.5); d[i] = ((p * 2 - 1) * 0.5 + (q * 2 - 1) * 0.32 + a * 0.5 * k) * (0.7 + 0.3 * Math.sin(TAU * (7 + k * 22) * t)) * Math.min(1, t / 0.5) * Math.min(1, (3.4 - t) / 0.25) * (0.25 + 0.75 * k); } }), 0.8)];
  b.quake = [norm(drive(mix(gain(band(make(5, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = (R() * 2 - 1) * Math.min(1, t / 0.7) * Math.min(1, (5 - t) / 1.6) * (0.6 + 0.4 * Math.sin(t * 31 + Math.sin(t * 7) * 3)); } }), 28, 130, 2), 9), ...Array.from({ length: 34 }, () => at(gain(click(600 + R() * 2600, 0.01), 0.08 + R() * 0.16), 0.5 + R() * 3.4))), 1.5))];
  b.button = [norm(mix(gain(thump(0.2, 190, 82, 0.03), 1), click(820, 0.03, 9), at(gain(click(2100, 0.014, 12), 0.5), 0.03), at(gain(thump(0.5, 70, 40, 0.12), 0.8), 0.06)))];
  b.warmth = [norm(loop(make(9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; let v = 0; [110, 164.8, 220, 277.2, 329.6, 440].forEach((f, k) => { v += Math.sin(TAU * f * t + Math.sin(t * 0.7 + k) * 0.9) * (0.7 + 0.3 * Math.sin(t * (0.5 + k * 0.13) + k * 2)) / (1 + k * 0.45); }); d[i] = v; } }), 1.5), 0.7)];
  b.crack = many(3, () => mix(gain(band(noise(0.2, 0.0005, 0.018), 600, 6000), 1.4), gain(thump(0.2, 210, 80, 0.03), 0.8), ...Array.from({ length: 5 }, () => at(gain(click(1200 + R() * 2600, 0.012), 0.25 + R() * 0.4), 0.02 + R() * 0.16))));
  b.collapse = [norm(mix(gain(band(noise(2.4, 0.03, 0.5), 60, 900, 2), 4), ...Array.from({ length: 15 }, (_, i) => at(mix(gain(thump(0.35, 120 + R() * 90, 40, 0.06), 0.5 + R() * 0.5), gain(band(noise(0.2, 0.001, 0.035), 400, 3800), 0.7 + R() * 0.6)), i < 5 ? R() * 0.3 : 0.55 + R() * 0.5)), at(gain(band(noise(1.4, 0.2, 0.4), 1500, 6000), 0.3), 0.7)))];
  b.scrape = [norm(loop(make(3.2, (d, n) => { let a = 0, l = 0, g = 0.5; for (let i = 0; i < n; i++) { if (R() < 0.004) g = 0.35 + R() * 0.65; a += ((R() * 2 - 1) - a) * 0.34; l += (a - l) * 0.035; d[i] = (a - l) * g + l * 1.4; } }), 0.4), 0.8)];
  b.creak = many(3, (i) => reson(reson(make(0.7, (d, n) => { let p = 0; for (let k = 0; k < n; k++) { const t = k / SR; p += (34 + i * 9 + 46 * Math.sin((t / 0.7) * Math.PI)) / SR; if (p > 1) { p -= 1 + R() * 0.16; d[k] = 1; } d[k] *= Math.sin((k / n) * Math.PI) ** 0.6; } }), 760 + i * 130, 9, 3), (t) => 1500 + t * 500, 3, 1.4));
  b.rattle = [norm(mix(...Array.from({ length: 12 }, (_, i) => at(mix(gain(click(1500 + R() * 2300, 0.024, 16), 0.5 + R() * 0.5), gain(thump(0.1, 180, 90, 0.02), 0.4)), i * 0.085 + R() * 0.03))))];
  return b;
}

// --- recordings ------------------------------------------------------------------------------------
// Replace a file in the sound folder and the game uses the new one. A recording may start with silence and end with the
// knock of someone stopping it, so each is cut to what matters, then made as loud as the synthesised sound it stands in for.
const HOP = SR / 100;
const levels = (d) => Array.from({ length: Math.floor(d.length / HOP) }, (_, i) => { let s = 0; for (let k = i * HOP; k < (i + 1) * HOP; k++) s += d[k] * d[k]; return Math.sqrt(s / HOP); });
const loudest = (d) => { const l = levels(d); let m = 1e-6; for (let i = 0; i + 5 <= l.length; i++) m = Math.max(m, (l[i] + l[i + 1] + l[i + 2] + l[i + 3] + l[i + 4]) / 5); return m; };
const once = (d) => { const l = levels(d), top = Math.max(...l), a = l.findIndex((v) => v > top * 0.15), z = l.findLastIndex((v) => v > top * 0.03); return [d.slice(Math.max(0, a - 1) * HOP, (z + 6) * HOP)]; };
const round = (tail) => (d) => [loop(d.slice(0.15 * SR, d.length - tail * SR), 0.4)];
const prowl = (d) => { const [x] = once(d), o = new Float32Array(x.length + 1.1 * SR); o.set(x); return [o]; };       // a growl, then a breath's silence, over and over
const whole = (d) => [d];                          // already cut to loop on the beat: not one sample may change
const strides = (d) => {                           // one buffer per footfall
  const l = levels(d).slice(0, -40), top = Math.max(...l), out = [];
  for (let i = 1, last = -99; i < l.length; i++) if (l[i] > top * 0.2 && l[i] > l[i - 1] * 1.8 && i - last > 14) { last = i; out.push(d.slice((i - 1) * HOP, (i + 14) * HOP)); }
  return out;
};
const FILES = [                                    // [name in the game, file, how to cut it, as loud as, kind of file]. The jumpscare keeps its synthesised sound
  ['atmosphere', 'atmosphere soun', round(0.5), 'wind'], ['crawl', 'crawler movement sound', round(0.2), 'breath'], ['crawlhit', 'crawling monster hit sound', once, 'growl'],
  ['death', 'death sound 1', once, 'fall'], ['death', 'death sound 2', once, 'fall'], ['hodspawn', 'hod has been spawned', once, 'hodroar'],
  ['hodroar', 'hod_new_sound', once, 'hodroar', 'wav'], ['hodprowl', 'hod_new_sound', prowl, 'hodroar', 'wav'],
  ['varman', 'varman song', whole, 'drone', 'wav'], ['pistol', 'pistol sound', once, 'pistol'], ['run', 'player running sound', strides, 'step'],
];
async function record() {
  const dec = new OfflineAudioContext(1, 1, SR), got = {};
  await Promise.all(FILES.map(async ([name, file, cutUp, like, type = 'mpeg'], i) => {
    try {
      const r = await fetch(`/sound/${encodeURIComponent(file)}.${type}`); if (!r.ok) throw new Error(r.status);
      const a = await dec.decodeAudioData(await r.arrayBuffer()), d = new Float32Array(a.length);
      for (let c = 0; c < a.numberOfChannels; c++) { const s = a.getChannelData(c); for (let k = 0; k < d.length; k++) d[k] += s[k] / a.numberOfChannels; }
      const want = loudest(buf[like][0]), l = cutUp === whole ? [d] : cutUp(d).map((x) => { norm(x, 0.98); return gain(x, Math.min(1, want / loudest(x))); });
      if (l.length) (got[name] ||= [])[i] = l;
    } catch (e) { console.warn(`No recording of "${file}", using a synthesised sound.`, e); }
  }));
  for (const [name, , , like] of FILES) buf[name] = got[name]?.flat() || buf[name] || buf[like];
}

// --- playback --------------------------------------------------------------------------------------
// The balance between the sounds, all in one place. Raise a number to hear that sound more, everywhere it is used in the maze.
// Measured with the game's own playback: what matters stands clear of the background from across a corridor to twelve metres
// away, and nothing plays so loudly for so long that the limiter pushes everything else down.
const MIX = {
  step: 1.3, run: 2.1, crawl: 1.05, breath: 0.17, crawlhit: 1.6, growl: 0.22, windup: 0.2, crunch: 1.3,
  hodprowl: 0.3, hodstep: 1.4, hodroar: 0.24, hodspawn: 0.27, siren: 0.17, scream: 0.28, stinger: 0.8,
  groan: 0.3, shuffle: 1.4, paper: 1.1, varman: 0.66, pistol: 1.7, rifle: 0.8, death: 1.2,
  reload0: 2, reload1: 2, dry: 1.6, swap: 1.7, hitmark: 1.9, hurt: 1.9, pick: 1.1, ricochet: 1.9, heart: 0.9,
};
const level = (name) => MIX[name] ?? 1;

// The volumes in the settings. Master is everything. Atmosphere is the wind and the drone, and entities are whatever lives in the
// maze: these sounds, and those a call marks with `entity` because soldiers make them too. The film keeps its own balance.
const ENTITY = new Set(['breath', 'crawl', 'crawlhit', 'growl', 'sniff', 'windup', 'scream', 'hodprowl', 'hodstep', 'hodroar', 'hodspawn', 'rip', 'feed', 'groan', 'shuffle', 'paper', 'stinger', 'whisper', 'varman']);
const volumes = { master: 0.8, air: 1, entity: 1 }, buses = { master: [], air: [], entity: [] };
export const setVolume = (v, what = 'master') => { volumes[what] = v; for (const g of buses[what]) g.gain.setTargetAtTime(v * v, ctx.currentTime, 0.02); };
function bus(what, to) { const g = ctx.createGain(); g.gain.value = volumes[what] ** 2; g.connect(to); buses[what].push(g); return g; }

let bufReady = null, warm = false;
export function warmAudio() {                      // safe before any click: just maths, on another thread
  bufReady ||= new Promise((done) => {
    const w = new Worker(new URL('./audio-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { buf = e.data; w.terminate(); done(); };
    w.onerror = () => { buf = build(); done(); };
  }).then(record).then(() => { warm = true; });
  return bufReady;
}
export function unlock() {
  if (!warm) return;                               // clicked while still loading: the next click will do
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    master = bus('master', ctx.destination);
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.14;
    duck = ctx.createGain(); dry = ctx.createGain(); wet = ctx.createGain(); ui = ctx.createGain();
    const verb = ctx.createConvolver(), CR = ctx.sampleRate, ir = ctx.createBuffer(2, Math.floor(CR * 1.7), CR);
    for (let c = 0; c < 2; c++) {                  // slap off hard parallel walls, then a short tail
      const d = ir.getChannelData(c); let l = 0;
      for (let i = 0; i < d.length; i++) { const t = i / CR; l += ((R() * 2 - 1) - l) * (0.75 * Math.exp(-t * 2.2) + 0.08); d[i] = l * Math.exp(-t / 0.34) * Math.min(1, t / 0.012); }
      for (const [t, g] of [[0.019, 0.7], [0.034, 0.5], [0.057, 0.45], [0.083, 0.3], [0.121, 0.22]]) d[Math.floor((t + c * 0.004) * CR)] += g;
    }
    verb.buffer = ir; wet.gain.value = 0.5;
    dry.connect(duck); wet.connect(verb).connect(duck); duck.connect(lim); ui.connect(lim); lim.connect(master);
    air = bus('air', duck); entity = { dry: bus('entity', dry), wet: bus('entity', wet), ui: bus('entity', ui) };
    for (const [k, list] of Object.entries(buf)) buf[k] = list.map((d) => { const a = ctx.createBuffer(1, d.length, SR); a.copyToChannel(d, 0); return a; });
  }
  if (ctx.state === 'suspended') ctx.resume();
}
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

export function play(name, vol = 1, rate = 1, delay = 0, verb = 0, mix = level(name), byEntity = ENTITY.has(name)) {      // the film brings a balance of its own
  if (!ctx || !buf[name]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(), to = byEntity ? entity : { ui, wet };
  s.buffer = pick(name); s.playbackRate.value = rate * (0.97 + R() * 0.06); g.gain.value = vol * mix;
  s.connect(g).connect(to.ui); s.start(ctx.currentTime + delay);
  if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v).connect(to.wet); }
}
export const quake = (vol, rate = 1) => play('hit', vol, rate, 0, 0, level('hit'), true);      // something big wakes, or comes close

// How muffled is something over there? Every wall in the way takes the edge off.
function occlusion(x, z) {
  if (!maze || clear(maze, listener.x, listener.z, x, z)) return { f: 17000, g: 1 };
  const n = Math.min(6, wallsBetween(maze, listener.x, listener.z, x, z));
  return { f: 5200 * Math.pow(0.78, n - 1), g: Math.pow(0.91, n) };
}

function panner(x, y, z, ref, roll) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 200;
  p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
  return p;
}

// opts: vol, rate, ref (distance at full volume), roll, y, verb, muffle (false = always clear), delay, entity (one of them made it)
export function play3d(name, x, z, o = {}) {
  if (!ctx || !buf[name]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), p = panner(x, o.y ?? 0.4, z, o.ref ?? 2.2, o.roll ?? 1.1), to = o.entity ?? ENTITY.has(name) ? entity : { dry, wet };
  const oc = o.muffle === false ? { f: 18000, g: 1 } : occlusion(x, z);
  s.buffer = pick(name); s.playbackRate.value = (o.rate ?? 1) * (0.94 + R() * 0.12);
  g.gain.value = (o.vol ?? 1) * level(name) * oc.g; f.type = 'lowpass'; f.frequency.value = oc.f; f.Q.value = 0.3;
  s.connect(f).connect(g).connect(p).connect(to.dry);
  const v = ctx.createGain(); v.gain.value = o.verb ?? 0.35; p.connect(v).connect(to.wet);
  s.start(ctx.currentTime + (o.delay ?? 0));
  s.onended = () => { p.disconnect(); v.disconnect(); g.disconnect(); };
}

export class Loop3d {                              // a sound that follows something. `from`: where in the loop to begin, seconds
  constructor(name, vol, ref, roll, from = 0) {
    if (!ctx) return;
    this.s = ctx.createBufferSource(); this.s.buffer = buf[name][0]; this.s.loop = true;
    this.g = ctx.createGain(); this.g.gain.value = 0; this.f = ctx.createBiquadFilter(); this.f.type = 'lowpass';
    this.p = panner(0, 0.5, 0, ref, roll); this.vol = vol * level(name); this.n = 0;
    const to = ENTITY.has(name) ? entity : { dry, wet }, v = ctx.createGain(); v.gain.value = 0.3;
    this.s.connect(this.f).connect(this.g).connect(this.p).connect(to.dry); this.p.connect(v).connect(to.wet);
    this.from = from % this.s.buffer.duration; this.began = ctx.currentTime; this.s.start(0, this.from);
  }
  get at() { return this.from + ctx.currentTime - this.began; }       // how much of it has played, seconds
  // `open`: walls hardly muffle it
  set(x, z, k = 1, rate = 1, open = false) {
    if (!this.s) return;
    const t = ctx.currentTime;
    if (this.n++ % 6 === 0) { this.oc = occlusion(x, z); if (open) this.oc = { f: Math.max(4200, this.oc.f), g: Math.max(0.9, this.oc.g) }; }
    this.p.positionX.setTargetAtTime(x, t, 0.03); this.p.positionZ.setTargetAtTime(z, t, 0.03);
    this.f.frequency.setTargetAtTime(this.oc.f, t, 0.08); this.g.gain.setTargetAtTime(this.vol * k * this.oc.g, t, 0.1); this.s.playbackRate.setTargetAtTime(rate, t, 0.15);
  }
  stop() { if (this.s) { this.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); this.s.stop(ctx.currentTime + 0.5); this.s = null; } }
}

export class Bed {                                 // non-positional loops: wind, drone, and what is heard all through a shot of the film
  constructor(name, vol, film = false) { if (!ctx) return; this.s = ctx.createBufferSource(); this.s.buffer = buf[name][0]; this.s.loop = true; this.g = ctx.createGain(); this.g.gain.value = 0; this.s.connect(this.g).connect(film ? duck : air); this.s.start(0, R() * 3); this.fade(vol, 1.2); }
  fade(v, t = 0.5) { if (this.s) this.g.gain.setTargetAtTime(v, ctx.currentTime, t); }
  stop() { if (this.s) { this.fade(0, 0.3); this.s.stop(ctx.currentTime + 1.5); this.s = null; } }
}

// Close gunfire deafens you for a moment; footsteps vanish under it.
export function deafen(k) { if (!ctx) return; const t = ctx.currentTime; duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(Math.max(0.35, 1 - k), t + 0.06); duck.gain.setTargetAtTime(1, t + 0.1, 0.28); }
export const ready = () => !!ctx;
export const rawBuffers = () => buf;
