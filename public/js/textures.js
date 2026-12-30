// Weathered concrete, small square tiles, leaves and stains. All painted at load time.
import * as THREE from 'three';
import { rng } from '/shared/maze.js';

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Tileable fractal noise, 0..1
function clouds(w, h, gx, gy, oct, seed, gain = 0.5) {
  const out = new Float32Array(w * h), r = rng(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < oct; o++, gx *= 2, gy *= 2, amp *= gain) {
    const grid = new Float32Array(gx * gy);
    for (let i = 0; i < grid.length; i++) grid[i] = r();
    const x0 = new Int32Array(w), x1 = new Int32Array(w), fx = new Float32Array(w);
    for (let x = 0; x < w; x++) { const u = (x / w) * gx, i = Math.floor(u), f = u - i; x0[x] = i % gx; x1[x] = (i + 1) % gx; fx[x] = f * f * (3 - 2 * f); }
    for (let y = 0; y < h; y++) {
      const v = (y / h) * gy, j = Math.floor(v), f = v - j, fy = f * f * (3 - 2 * f), a = (j % gy) * gx, b = ((j + 1) % gy) * gx;
      for (let x = 0; x < w; x++) {
        const t = grid[a + x0[x]] + (grid[a + x1[x]] - grid[a + x0[x]]) * fx[x], u = grid[b + x0[x]] + (grid[b + x1[x]] - grid[b + x0[x]]) * fx[x];
        out[y * w + x] += (t + (u - t) * fy) * amp;
      }
    }
    total += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const finish = (tex, srgb) => { if (srgb) tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8; return tex; };
function toTexture(data, w, h, srgb) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
  return finish(new THREE.CanvasTexture(c), srgb);
}
function normals(hgt, w, h, strength) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hgt[y * w + ((x + w - 1) % w)], r = hgt[y * w + ((x + 1) % w)], u = hgt[((y + h - 1) % h) * w + x], b = hgt[((y + 1) % h) * w + x];
    const nx = (l - r) * strength, ny = (b - u) * strength, k = 1 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = (nx * k * 0.5 + 0.5) * 255; d[i + 1] = (ny * k * 0.5 + 0.5) * 255; d[i + 2] = (k * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  return toTexture(d, w, h, false);
}
// Hand-drawn marks (cracks, pits) as a 0..1 mask.
function marks(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); draw(g);
  const d = g.getImageData(0, 0, w, h).data, m = new Float32Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4] / 255;
  return m;
}

// 6.4 m of wall, floor to top.
export function wallTextures() {
  const w = 1536, h = 768, r = rng(77);
  const big = clouds(w, h, 5, 3, 5, 1), fine = clouds(w, h, 96, 48, 3, 2, 0.7), run = clouds(w, h, 110, 2, 3, 3, 0.6), damp = clouds(w, h, 7, 2, 4, 4), moss = clouds(w, h, 26, 13, 4, 5, 0.6);
  const mk = marks(w, h, (g) => {
    g.strokeStyle = '#fff'; g.lineCap = 'round';
    for (let i = 0; i < 15; i++) {
      let x = r() * w, y = r() * h, a = r() * 6.28; g.lineWidth = 0.7 + r() * 1.5; g.globalAlpha = 0.45 + r() * 0.5;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 14 + r() * 24; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 13; y += Math.sin(a) * 13; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = '#fff';
    for (let i = 0; i < 900; i++) { g.globalAlpha = 0.25 + r() * 0.65; g.beginPath(); g.arc(r() * w, r() * h, 0.6 + r() * r() * 3.6, 0, 7); g.fill(); }
    g.globalAlpha = 0.55; g.lineWidth = 2.2;                                        // formwork joints and tie holes
    for (let x = 0; x < w; x += w / 4) { g.beginPath(); g.moveTo(x + 2, 0); g.lineTo(x + 2, h); g.stroke(); for (const y of [0.27, 0.73]) for (const o of [0.25, 0.75]) { g.beginPath(); g.arc(x + (o * w) / 4, y * h, 5.5, 0, 7); g.fill(); } }
    g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5); g.stroke();
  });
  const col = new Uint8ClampedArray(w * h * 4), rgh = new Uint8ClampedArray(w * h * 4), hgt = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const up = 1 - y / h;                                                              // 0 floor, 1 top
    for (let x = 0; x < w; x++) {
      const i = y * w + x, j = i * 4;
      let v = 0.5 + (big[i] - 0.5) * 0.5 + (fine[i] - 0.5) * 0.22;
      const streak = smooth(0.5, 0.78, run[i]) * smooth(0.05, 1, up) * smooth(0.36, 0.6, damp[i] + up * 0.2);
      const wet = smooth(0.48, 0.66, damp[i]) * smooth(0.75, 0, up);
      v *= 1 - streak * 0.55; v *= 1 - wet * 0.34; v *= 1 - mk[i] * 0.62; v *= 0.62 + 0.38 * smooth(0, 0.12, up);
      const m = smooth(0.5, 0.66, moss[i] + smooth(0.84, 1, up) * 0.24 + smooth(0.2, 0, up) * 0.17 - 0.115);
      const R = v * 0.93, G = v * 0.96, B = v * 0.95;
      const mr = 0.17 + fine[i] * 0.17, mg = 0.17 + fine[i] * 0.17, mb = 0.1 + fine[i] * 0.1;
      col[j] = (R + (mr - R) * m) * 255; col[j + 1] = (G + (mg - G) * m) * 255; col[j + 2] = (B + (mb - B) * m) * 255; col[j + 3] = 255;
      hgt[i] = big[i] * 0.7 + fine[i] * 0.55 - mk[i] * 0.8 + m * (0.25 + fine[i] * 0.4);
      rgh[j] = 0; rgh[j + 1] = (0.93 - wet * 0.42 - streak * 0.16 + m * 0.05) * 255; rgh[j + 2] = 0; rgh[j + 3] = 255;
    }
  }
  const t = { map: toTexture(col, w, h, true), normalMap: normals(hgt, w, h, 2.6), roughnessMap: toTexture(rgh, w, h, false) };
  for (const k of Object.values(t)) k.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// 4 m of the small square paving in the reference photo.
export function floorTextures() {
  const s = 1024, n = 10, r = rng(5), px = s / n;
  const big = clouds(s, s, 3, 3, 5, 11), fine = clouds(s, s, 80, 80, 3, 12, 0.7), pud = clouds(s, s, 4, 4, 4, 13);
  const tone = Array.from({ length: n * n }, () => 0.82 + r() * 0.34), tilt = tone.map(() => [(r() - 0.5) * 0.7, (r() - 0.5) * 0.7]), gone = tone.map(() => r() < 0.035);
  const mk = marks(s, s, (g) => {
    g.strokeStyle = '#fff'; g.lineWidth = 1.3;
    for (let i = 0; i < 16; i++) { let x = r() * s, y = r() * s, a = r() * 7; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { a += (r() - 0.5) * 1.4; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); } g.stroke(); }
  });
  const col = new Uint8ClampedArray(s * s * 4), rgh = new Uint8ClampedArray(s * s * 4), hgt = new Float32Array(s * s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = y * s + x, j = i * 4, tx = Math.floor(x / px), ty = Math.floor(y / px), t = ty * n + tx, u = x / px - tx, v = y / px - ty;
    const edge = Math.min(u, v, 1 - u, 1 - v) * px + (fine[i] - 0.5) * 3.2, grout = 1 - smooth(1.6, 4.2, edge);
    const dirt = smooth(0.45, 0.68, big[i]), wet = smooth(0.56, 0.68, pud[i]);
    let c = (0.43 + (fine[i] - 0.5) * 0.24) * tone[t] * (1 - mk[i] * 0.4), hh = 0.6 + (u - 0.5) * tilt[t][0] * 0.35 + (v - 0.5) * tilt[t][1] * 0.35 + fine[i] * 0.16 - mk[i] * 0.3;
    if (gone[t]) { c = 0.2 + fine[i] * 0.12; hh = 0.1 + fine[i] * 0.5; }
    c = c * (1 - grout) + 0.13 * grout; hh = hh * (1 - grout) + 0.12 * grout;
    c *= 1 - dirt * 0.42; c *= 1 - wet * 0.45;
    hh = hh * (1 - wet * 0.8) + 0.5 * wet * 0.8;
    col[j] = c * 0.97 * 255; col[j + 1] = c * 0.97 * 255; col[j + 2] = c * (0.92 + wet * 0.08) * 255; col[j + 3] = 255;
    hgt[i] = hh;
    rgh[j + 1] = (0.88 - wet * 0.68 + dirt * 0.06) * 255; rgh[j + 3] = 255;
  }
  return { map: toTexture(col, s, s, true), normalMap: normals(hgt, s, s, 2.8), roughnessMap: toTexture(rgh, s, s, false) };
}

// 6 m of old asphalt after rain: patched, cracked, and smooth where the water stands.
export function asphaltTextures() {
  const s = 1024, r = rng(61), big = clouds(s, s, 3, 3, 5, 51), fine = clouds(s, s, 128, 128, 3, 52, 0.75), pud = clouds(s, s, 3, 4, 4, 53, 0.45), patch = clouds(s, s, 5, 5, 3, 54);
  const mk = marks(s, s, (g) => {
    g.strokeStyle = '#fff'; g.lineCap = 'round';
    for (let i = 0; i < 13; i++) { let x = r() * s, y = r() * s, a = r() * 7; g.lineWidth = 1 + r() * 2.4; g.globalAlpha = 0.5 + r() * 0.5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 18; k++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * 17; y += Math.sin(a) * 17; g.lineTo(x, y); } g.stroke(); }
  });
  const col = new Uint8ClampedArray(s * s * 4), rgh = new Uint8ClampedArray(s * s * 4), hgt = new Float32Array(s * s);
  for (let i = 0; i < s * s; i++) {
    const wet = smooth(0.5, 0.62, pud[i]), damp = smooth(0.38, 0.56, pud[i]), tar = smooth(0.6, 0.63, patch[i]), j = i * 4;
    let c = 0.23 + (fine[i] - 0.5) * 0.34 + (big[i] - 0.5) * 0.16; c *= (1 - tar * 0.35) * (1 - mk[i] * 0.6) * (1 - damp * 0.42);
    col[j] = c * 255; col[j + 1] = c * 0.99 * 255; col[j + 2] = c * 1.01 * 255; col[j + 3] = 255;
    hgt[i] = (fine[i] * 0.9 - mk[i] * 0.6 + tar * 0.15) * (1 - wet * 0.93); rgh[j + 1] = (0.78 - damp * 0.3 - wet * 0.42) * 255; rgh[j + 3] = 255;
  }
  return { map: toTexture(col, s, s, true), normalMap: normals(hgt, s, s, 2.2), roughnessMap: toTexture(rgh, s, s, false) };
}

// Lichen, rust and moss along the wall tops.
export function capTexture() {
  const s = 512, a = clouds(s, s, 5, 5, 5, 31, 0.6), b = clouds(s, s, 70, 70, 3, 32, 0.7), c = clouds(s, s, 14, 14, 4, 33), col = new Uint8ClampedArray(s * s * 4);
  for (let i = 0; i < s * s; i++) {
    const rust = smooth(0.4, 0.62, a[i]), moss = smooth(0.52, 0.64, c[i]), v = 0.55 + b[i] * 0.9, j = i * 4;
    let R = 0.42 + rust * 0.1, G = 0.38 - rust * 0.05, B = 0.33 - rust * 0.13;
    R += (0.2 - R) * moss; G += (0.23 - G) * moss; B += (0.11 - B) * moss;
    col[j] = R * v * 255; col[j + 1] = G * v * 255; col[j + 2] = B * v * 255; col[j + 3] = 255;
  }
  return toTexture(col, s, s, true);
}

export function groundTexture() {
  const s = 512, a = clouds(s, s, 6, 6, 5, 21, 0.6), b = clouds(s, s, 60, 60, 3, 22, 0.7), col = new Uint8ClampedArray(s * s * 4);
  for (let i = 0; i < s * s; i++) {
    const g = smooth(0.42, 0.58, a[i]), v = 0.45 + b[i] * 0.8, j = i * 4;
    col[j] = (0.27 - g * 0.12) * v * 255; col[j + 1] = (0.23 + g * 0.06) * v * 255; col[j + 2] = (0.15 - g * 0.05) * v * 255; col[j + 3] = 255;
  }
  return toTexture(col, s, s, true);
}

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function leafTexture() {
  const r = rng(9);
  return canvasTex(512, 512, (g, s) => {
    for (let i = 0; i < 640; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * s * 0.43, x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, l = 12 + r() * 17, k = i / 640;
      g.save(); g.translate(x, y); g.rotate(r() * 6.28);
      g.fillStyle = `rgb(${30 + k * 62 + r() * 24},${50 + k * 86 + r() * 26},${20 + k * 26 + r() * 12})`;
      g.beginPath(); g.moveTo(0, -l); g.quadraticCurveTo(l * 0.55, -l * 0.1, 0, l); g.quadraticCurveTo(-l * 0.55, -l * 0.1, 0, -l); g.fill();
      g.strokeStyle = 'rgba(10,20,6,.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -l); g.lineTo(0, l); g.stroke();
      g.restore();
    }
  });
}

export const glowTexture = () => canvasTex(128, 128, (g, s) => {
  const k = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(0.25, 'rgba(255,255,255,.42)'); k.addColorStop(0.6, 'rgba(255,255,255,.09)'); k.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = k; g.fillRect(0, 0, s, s);
});

// Fades to nothing evenly after the final grade, so a light in a black corridor has no rim.
export const softGlowTexture = () => canvasTex(256, 256, (g, s) => {
  const k = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (let i = 0; i <= 24; i++) k.addColorStop(i / 24, `rgba(255,255,255,${((1 - i / 24) ** 3.6).toFixed(4)})`);
  g.fillStyle = k; g.fillRect(0, 0, s, s);
});

export const flashTexture = () => { const r = rng(3); return canvasTex(256, 256, (g, s) => {
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 11; i++) {
    g.rotate(0.571 + r() * 0.2); const l = s * (0.24 + r() * 0.24), w = 7 + r() * 13, k = g.createLinearGradient(0, 0, l, 0);
    k.addColorStop(0, 'rgba(255,250,225,1)'); k.addColorStop(0.5, 'rgba(255,190,90,.7)'); k.addColorStop(1, 'rgba(255,110,30,0)');
    g.fillStyle = k; g.beginPath(); g.moveTo(0, -w); g.quadraticCurveTo(l * 0.5, -w * 0.5, l, 0); g.quadraticCurveTo(l * 0.5, w * 0.5, 0, w); g.fill();
  }
  const k = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.2); k.addColorStop(0, 'rgba(255,255,245,1)'); k.addColorStop(1, 'rgba(255,200,110,0)'); g.fillStyle = k; g.fillRect(-s / 2, -s / 2, s, s);
}); };

export const bloodTexture = () => { const r = rng(31); return canvasTex(256, 256, (g, s) => {
  g.fillStyle = '#fff';
  for (let i = 0; i < 90; i++) { const a = r() * 6.28, d = r() * r() * s * 0.4; g.globalAlpha = 0.5 + r() * 0.5; g.beginPath(); g.ellipse(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, 5 + (1 - d / (s * 0.42)) * 26 * r(), 4 + (1 - d / (s * 0.42)) * 24 * r(), a, 0, 7); g.fill(); }
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = s * (0.2 + r() * 0.27); g.globalAlpha = 0.8; g.beginPath(); g.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, 1 + r() * 4, 0, 7); g.fill(); }
}); };

export const holeTexture = () => canvasTex(64, 64, (g, s) => {
  const k = g.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s * 0.46); k.addColorStop(0, 'rgba(0,0,0,.95)'); k.addColorStop(0.22, 'rgba(8,8,8,.9)'); k.addColorStop(0.34, 'rgba(150,150,145,.55)'); k.addColorStop(1, 'rgba(120,120,115,0)');
  g.fillStyle = k; g.fillRect(0, 0, s, s);
});

// Title daubed on the menu wall with a wide brush.
export function paintedText(lines, w, h) {
  const r = rng(12), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  for (const l of lines) {
    let x = l.x;
    g.font = `900 ${l.size}px "Sofia Sans Extra Condensed", Impact, sans-serif`;
    for (const ch of l.text) {
      g.save(); g.translate(x, l.y + (r() - 0.5) * l.size * 0.05); g.rotate((r() - 0.5) * 0.045); g.fillText(ch, 0, 0); g.restore();
      const cw = g.measureText(ch).width;
      if (ch !== ' ' && r() < 0.8) for (let k = 0; k < 1 + r() * 2; k++) {              // drips
        const dx = x + cw * (0.15 + r() * 0.7), len = l.size * (0.08 + r() * r() * 0.5), wd = 3 + r() * 5;
        const px = g.getImageData(Math.max(0, Math.min(w - 1, dx | 0)), Math.max(0, l.y - 8 | 0), 1, 1).data[3];
        if (px > 128) { g.beginPath(); g.moveTo(dx - wd / 2, l.y - 12); g.lineTo(dx - wd * 0.3, l.y + len); g.arc(dx, l.y + len, wd * 0.62, Math.PI, 0, true); g.lineTo(dx + wd / 2, l.y - 12); g.fill(); }
      }
      x += cw + l.size * 0.012;
    }
  }
  const img = g.getImageData(0, 0, w, h), d = img.data, a = clouds(w, h, 40, 8, 4, 41, 0.65), b = clouds(w, h, 160, 80, 2, 42), e = clouds(w, h, 9, 5, 3, 43);
  for (let i = 0; i < w * h; i++) {
    const k = smooth(0.3, 0.46, a[i] * 0.55 + b[i] * 0.3 + e[i] * 0.25), t = 0.62 + a[i] * 0.6;
    d[i * 4] = 158 * t; d[i * 4 + 1] = 16 * t; d[i * 4 + 2] = 12 * t; d[i * 4 + 3] *= k * 0.94;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
