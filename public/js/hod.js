// Hod's body, after the reference drawing: a huge hunched beast with a black deer's skull, a thicket of antlers, a long
// grey mane streaming off its back, bare ribs, and one arm far too big for it. Nothing about it glows.
import * as THREE from 'three';
import { rng } from '/shared/maze.js';
import { cap, ell, cut, within, sculpt, tubes, rig, skinned, reach, limb, fbm, noise, smooth } from './sculpt.js';

const FUR = 1, GORE = 2, RIB = 3, SKULL = 4, SOCKET = 5;
// Modelled already hunched over, facing -z: the way it stands is the way its hair hangs.
const H = [0, 1.9, -0.46];                          // where the skull sits on the neck
const HOLLOW = [[0, 1.42, -0.23], [0.17, 0.27, 0.15]];     // where its chest should be
const DEFS = [
  ['hips', null, [0, 1.02, 0.26]],
  ['spine', 'hips', [0, 1.14, 0.22]],
  ['chest', 'spine', [0, 1.38, 0.1]],
  ['neck', 'chest', [0, 1.76, -0.12]],
  ['head', 'neck', H],
  ['jaw', 'head', [0, H[1] - 0.06, H[2] - 0.02]],
  ['armR', 'chest', [0.33, 1.74, -0.04]], ['foreR', 'armR', [0.5, 1.26, 0.06]], ['handR', 'foreR', [0.4, 0.98, -0.36]],
  ['armL', 'chest', [-0.37, 1.75, -0.04]], ['foreL', 'armL', [-0.57, 1.15, 0.07]], ['handL', 'foreL', [-0.52, 0.5, -0.24]],
  ...['R', 'L'].flatMap((n, i) => { const s = i ? -1 : 1; return [['thigh' + n, 'hips', [0.17 * s, 0.98, 0.22]], ['shin' + n, 'thigh' + n, [0.24 * s, 0.61, -0.04]], ['foot' + n, 'shin' + n, [0.22 * s, 0.3, 0.3]]]; }),
];

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
// Brighter than it looks in a drawing: all it ever gets is torchlight.
const C = { coal: lin('#1c1c20'), ash: lin('#59585b'), pale: lin('#d3cfc4'), rib: lin('#a01c20'), gore: lin('#470c0f'), skull: lin('#3a373b'), edge: lin('#98939a'), bone: lin('#c9bf9f'), claw: lin('#29272b'), black: lin('#050506') };
const mix = (o, a, t) => { o[0] += (a[0] - o[0]) * t; o[1] += (a[1] - o[1]) * t; o[2] += (a[2] - o[2]) * t; };
const set = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; };

let made = null;
const wind = { value: new THREE.Vector2() };         // time, and how hard its own speed blows its hair back

function build() {
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i])), at = (x, y, z) => [H[0] + x, H[1] + y, H[2] + z];
  const both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
  const body = [
    ell(I.hips, [0, 1.02, 0.26], [0.17, 0.15, 0.17], FUR, 0.05),
    cap(I.spine, [0, 1.08, 0.24], [0, 1.36, 0.13], 0.125, 0.16, FUR, 0.06),
    ell(I.chest, [0, 1.52, 0.02], [0.27, 0.31, 0.24], FUR, 0.06),
    ell(I.chest, [0, 1.75, 0.07], [0.28, 0.16, 0.19], FUR, 0.07),
    cap(I.chest, [-0.3, 1.76, -0.03], [0.27, 1.74, -0.03], 0.1, 0.085, FUR, 0.06),
    cut(ell(I.chest, ...HOLLOW, GORE, 0.03)),
    cap(I.chest, [0, 1.62, -0.2], [0, 1.27, -0.16], 0.022, 0.016, RIB, 0.015),
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => [1, -1].flatMap((s) => {   // ribs over the hollow, each in two pieces
      const y = 1.62 - i * 0.068, w = 0.2 - Math.abs(i - 1.5) * 0.012;
      return [cap(I.chest, [0.012 * s, y - 0.03, -0.2 + i * 0.008], [w * 0.62 * s, y, -0.2 + i * 0.006], 0.013, 0.015, RIB, 0.012), cap(I.chest, [w * 0.62 * s, y, -0.2 + i * 0.006], [w * 1.12 * s, y + 0.035, -0.09], 0.015, 0.018, RIB, 0.012)];
    })),
    cap(I.neck, [0, 1.77, -0.06], [0, 1.87, -0.42], 0.15, 0.085, FUR, 0.06),
    // the arm that is far too big
    ell(I.armL, [-0.37, 1.76, -0.03], [0.17, 0.16, 0.16], FUR, 0.06),
    cap(I.armL, [-0.39, 1.72, -0.03], [-0.56, 1.18, 0.06], 0.125, 0.09, FUR, 0.05),
    ell(I.foreL, [-0.575, 1.14, 0.075], [0.095, 0.11, 0.1], FUR, 0.04),
    cap(I.foreL, [-0.57, 1.12, 0.05], [-0.52, 0.56, -0.21], 0.095, 0.115, FUR, 0.04),
    ell(I.handL, [-0.517, 0.46, -0.27], [0.12, 0.1, 0.12], SKULL, 0.04),
    // and the one that is not
    ell(I.armR, [0.32, 1.73, -0.03], [0.1, 0.1, 0.1], FUR, 0.05),
    cap(I.armR, [0.34, 1.7, -0.03], [0.5, 1.27, 0.05], 0.07, 0.048, FUR, 0.03),
    cap(I.foreR, [0.5, 1.26, 0.05], [0.405, 1.0, -0.33], 0.05, 0.034, FUR, 0.02),
    ell(I.handR, [0.398, 0.975, -0.385], [0.042, 0.026, 0.05], SKULL, 0.015),
    ...both((s, n) => [
      ell(I['thigh' + n], [0.17 * s, 0.98, 0.21], [0.125, 0.15, 0.15], FUR, 0.05),
      cap(I['thigh' + n], [0.18 * s, 0.94, 0.17], [0.24 * s, 0.63, -0.03], 0.12, 0.07, FUR, 0.04),
      ell(I['shin' + n], [0.24 * s, 0.61, -0.05], [0.066, 0.075, 0.066], FUR, 0.03),
      cap(I['shin' + n], [0.24 * s, 0.59, -0.03], [0.222 * s, 0.32, 0.28], 0.066, 0.038, FUR, 0.03),
      cap(I['foot' + n], [0.22 * s, 0.3, 0.3], [0.22 * s, 0.08, 0.14], 0.042, 0.04, SKULL, 0.02),
      cap(I['foot' + n], [0.22 * s, 0.07, 0.13], [0.222 * s, 0.045, 0.02], 0.05, 0.04, SKULL, 0.02),
    ]),
  ];
  const bodyGeo = sculpt({
    prims: body, min: [-0.74, 0, -0.62], max: [0.62, 2.0, 0.5], res: 0.0165, bones: DEFS.length,
    bump: (x, y, z, m) => (m === FUR ? Math.abs(noise(x * 46, y * 11, z * 30) - 0.5) * 0.045 : noise(x * 60, y * 40, z * 60) * 0.01),
    paint: (x, y, z, m, n, o) => {
      const f = fbm(x * 9, y * 6, z * 9), g = noise(x * 95, y * 60, z * 95);
      if (m === RIB) { set(o, C.rib, 0.7 + g * 0.6); mix(o, C.bone, smooth(0.62, 0.8, f) * 0.35); return; }
      if (m === GORE || within(...HOLLOW, x, y, z) < 1.05) { set(o, C.gore, (0.5 + g * 0.9) * smooth(0.0, -0.14, z)); return; }
      if (m === SKULL) { set(o, C.claw, 1 + g); mix(o, C.edge, smooth(0.6, 0.85, g) * 0.35); return; }
      set(o, C.coal, 0.7 + g * 0.7); mix(o, C.ash, smooth(0.42, 0.68, f) * (0.35 + 0.5 * smooth(1.3, 1.8, y)));
      if (z < 0 && Math.abs(x) < 0.24 && y > 1.12 && y < 1.7) mix(o, C.gore, smooth(-0.02, -0.16, z) * 0.8);   // the skin torn back around the hollow
    },
  });

  const maw = [at(0, -0.128, -0.27), [0.046, 0.042, 0.2]], eyes = [1, -1].map((s) => [at(0.074 * s, 0.018, -0.155), [0.034, 0.028, 0.046]]);
  const skull = [
    cap(I.neck, [0, 1.85, -0.34], at(0, -0.01, 0.0), 0.09, 0.075, SKULL, 0.04),
    ell(I.head, at(0, 0.02, -0.04), [0.098, 0.096, 0.135], SKULL, 0.03),
    cap(I.head, at(0, 0.005, -0.12), at(0, -0.062, -0.42), 0.07, 0.038, SKULL, 0.04),
    ell(I.head, at(0, -0.06, -0.44), [0.043, 0.034, 0.042], SKULL, 0.02),
    cut(ell(I.head, ...maw, GORE, 0.012)),
    ell(I.head, at(0, -0.1, -0.02), [0.062, 0.085, 0.06], GORE, 0.02), ell(I.jaw, at(0, -0.12, -0.05), [0.055, 0.05, 0.075], GORE, 0.02),      // the throat behind them
    cap(I.jaw, at(0, -0.155, -0.36), at(0, -0.15, -0.14), 0.02, 0.03, GORE, 0.02),                          // tongue and floor of the mouth
    ...both((s) => [
      cap(I.head, at(0.05 * s, 0.075, -0.03), at(0.075 * s, 0.058, -0.17), 0.026, 0.021, SKULL, 0.02),       // brow
      cap(I.head, at(0.092 * s, -0.012, -0.04), at(0.048 * s, -0.052, -0.3), 0.026, 0.016, SKULL, 0.02),     // cheekbone
      cut(ell(I.head, ...eyes[s > 0 ? 0 : 1], SOCKET, 0.008)),
      cut(ell(I.head, at(0.02 * s, -0.045, -0.47), [0.009, 0.013, 0.022], SOCKET, 0.005)),
      cap(I.jaw, at(0.068 * s, -0.07, -0.01), at(0.05 * s, -0.145, -0.16), 0.024, 0.021, SKULL, 0.02),
      cap(I.jaw, at(0.05 * s, -0.145, -0.16), at(0.02 * s, -0.168, -0.4), 0.02, 0.016, SKULL, 0.02),
    ]),
    cap(I.jaw, at(-0.02, -0.168, -0.4), at(0.02, -0.168, -0.4), 0.017, 0.017, SKULL, 0.015),
  ];
  const headGeo = sculpt({
    prims: skull, min: at(-0.15, -0.21, -0.51), max: at(0.15, 0.15, 0.14), res: 0.0068, bones: DEFS.length,
    bump: (x, y, z, m) => (m === GORE ? noise(x * 90, y * 90, z * 60) * 0.006 : Math.abs(noise(x * 40, y * 40, z * 16) - 0.5) * 0.012),
    paint: (x, y, z, m, n, o) => {
      const g = noise(x * 110, y * 110, z * 50), f = fbm(x * 26, y * 26, z * 12);
      if (m === GORE || within(...maw, x, y, z) < 1.06) { set(o, C.rib, 0.4 + g * 0.8); return; }
      if (m === SOCKET || eyes.some((e) => within(...e, x, y, z) < 1.08)) { set(o, C.black); return; }
      set(o, C.skull, 0.7 + g * 0.6); mix(o, C.edge, smooth(0.5, 0.72, f) * 0.55 + smooth(0.55, 0.95, n[1]) * 0.25);
      mix(o, C.rib, smooth(0.07, 0.015, Math.abs(y - H[1] + 0.105)) * smooth(0.35, 0.65, f) * 0.6);                                           // the red creeps up from the mouth
    },
  });

  // Antlers: gnarled branches, no two sides alike, red where they face each other.
  const r = rng(81), horns = [];
  const branch = (p, d, len, rad, deep, s) => {
    const n = 7, line = [];
    for (let i = 0; i <= n; i++) {
      line.push([...p, Math.max(0.002, rad * (1 - 0.82 * (i / n)) * (0.9 + r() * 0.25))]);
      d = [d[0] + r.range(-0.36, 0.36), d[1] + r.range(-0.26, 0.36), d[2] + r.range(-0.32, 0.32)]; const l = Math.hypot(...d); d = d.map((v) => v / l);
      if (deep && i > 1 && i < n && r() < 0.85) branch([...p], [d[0] * 0.6 + r.range(-0.2, 0.9) * s, d[1] * 0.4 + r.range(0.1, 0.9), d[2] + r.range(-0.8, 0.5)], len * r.range(0.4, 0.62), rad * (1 - 0.6 * (i / n)) * 0.72, deep - 1, s);
      p = p.map((v, k) => v + (d[k] * len) / n);
    }
    horns.push(line);
  };
  for (const s of [1, -1]) {
    branch([0.05 * s, 0.075, -0.02], [0.95 * s, 0.6, 0.1], 0.68, 0.036, 2, s); branch([0.045 * s, 0.08, 0.02], [0.5 * s, 0.9, 0.35], 0.52, 0.026, 2, s); branch([0.035 * s, 0.09, -0.08], [0.55 * s, 0.7, -0.6], 0.36, 0.021, 1, s);
  }
  const hornGeo = tubes(horns, 6, (k, d, o, w) => { set(o, C.claw, 0.9); mix(o, C.rib, smooth(0.1, 0.8, -d.x * Math.sign(horns[w][horns[w].length - 1][0])) * 0.9); mix(o, C.edge, smooth(0.5, 1, d.y) * 0.25); });

  // Hooked fingers. Coordinates from the wrist: down, and curling forward.
  const finger = (x, z, out, len, claw, w) => {
    const a = [x, 0, z], b = [x + out * len * 0.5, -len * 0.34, z - len * 0.46], c = [x + out * len * 0.85, -len * 0.86, z - len * 0.66], e = [x + out * len, -len * 0.86 - claw * 0.55, z - len * 0.6 - claw * 0.1], f = [x + out * len * 0.95, -len * 0.86 - claw, z - len * 0.6 + claw * 0.24];
    return [[[...a, w], [...b, w * 1.05], [...c, w * 0.8]], [[...c, w * 0.95], [...e, w * 0.6], [...f, 0.002]]];
  };
  const dark = (k, d, o) => { set(o, C.claw, 1); mix(o, C.edge, smooth(0.2, 1, d.y) * 0.4 + 0.08); };
  const bigHand = tubes([[-0.09, 0.04, -0.5], [-0.045, 0.0, -0.18], [0.01, -0.01, 0.1], [0.06, 0.0, 0.36]].flatMap(([x, z, o], i) => finger(x, z - 0.1, o, [0.23, 0.27, 0.27, 0.22][i], 0.19, 0.034)).concat(finger(0.1, 0.02, 0.9, 0.17, 0.15, 0.032)).map((l) => l.map(([x, y, z, w]) => [x, y - 0.06, z, w])), 7, dark);
  const smallHand = tubes([[-0.03, -0.45], [-0.01, -0.12], [0.012, 0.15], [0.032, 0.5]].flatMap(([x, o], i) => finger(x, -0.06, o, [0.1, 0.13, 0.13, 0.1][i], 0.1, 0.011)), 6, dark);
  const toes = tubes([-0.045, 0, 0.045].map((x) => [[x, -0.225, -0.24, 0.026], [x * 1.5, -0.235, -0.33, 0.021], [x * 1.8, -0.29, -0.4, 0.002]]), 6, dark);

  // Teeth: rows down both sides, long ones at the front. Relative to the head joint, or the jaw's.
  const row = (up) => { const l = []; for (const s of [1, -1]) for (let i = 0; i < 11; i++) { const k = i / 10, z = -0.13 - k * 0.3, x = (0.05 - k * 0.026) * s, len = (i === 9 ? 0.062 : i === 7 ? 0.044 : 0.022 + 0.012 * noise(i * 3.1, s, up)) * (up ? 1 : 0.85); l.push(up ? [[x, -0.078 - k * 0.012, z, 0.0075], [x, -0.09 - len * 0.6, z - 0.004, 0.005], [x * 0.95, -0.085 - len, z + 0.004, 0.0008]] : [[x, -0.09 - k * 0.018, z, 0.007], [x, -0.075 + len * 0.6, z, 0.0045], [x, -0.075 + len, z + 0.004, 0.0008]]); } return tubes(l, 5, (k, d, o) => { set(o, C.bone); mix(o, C.gore, smooth(0.5, 0, k) * 0.75); }); };

  const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.2, 2.2, 2.2), vertexColors: true, roughness: 0.82 });
  const hard = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.4, 2.4, 2.4), vertexColors: true, roughness: 0.42, metalness: 0.08 });
  made = { bodyGeo, headGeo, hornGeo, bigHand, smallHand, toes, upper: row(1), lower: row(0), skin, hard, furGeo: grow(bodyGeo), fur: furMaterial() };
}

// Hair, strand by strand, rooted on the sculpted body and bound to the same bones.
function grow(geo) {
  const r = rng(7), P = geo.attributes.position, N = geo.attributes.normal, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight;
  const pos = [], nor = [], col = [], si = [], sw = [], sway = [], idx = [], o = [0, 0, 0], SEG = 5;
  for (let v = 0; v < P.count; v++) {
    const x = P.getX(v), y = P.getY(v), z = P.getZ(v), n = [N.getX(v), N.getY(v), N.getZ(v)], left = x < -0.42, thin = x > 0.38;
    let odds, len, flow, wide = 0.0065, light;
    if (y < 0.55 && !left) { if (y < 0.3) continue; odds = 0.09; len = r.range(0.06, 0.13); flow = [0, -0.7, 0.6]; light = 0.25; }                  // shins
    else if (left && y < 1.62) { if (y < 0.52) continue; odds = 0.22; len = r.range(0.12, 0.36); flow = [-0.12, -0.9, 0.45]; light = 0.45; wide = 0.0075; }
    else if (thin && y < 1.62) { odds = 0.12; len = r.range(0.06, 0.15); flow = [0, -0.8, 0.5]; light = 0.3; }
    else if (y < 1.2) { odds = 0.14; len = r.range(0.1, 0.26); flow = [0, -0.8, 0.55]; light = 0.3; }                                                // haunches
    else if (z < -0.06 && y < 1.68 && Math.abs(x) < 0.26) continue;                                                                                  // the ribs stay bare
    else if (z < -0.1 && n[1] < 0.35) { odds = 0.5; len = r.range(0.12, 0.32); flow = [x * 1.6, -1, 0.15]; light = 1; wide = 0.008; }           // the pale ruff under the throat
    else { odds = 0.34; len = r.range(0.35, 0.95) * smooth(1.05, 1.6, y) + 0.1; flow = [x * 0.9, -0.42, 1]; light = 0.5 + 0.5 * smooth(0.05, -0.25, z); wide = 0.0085; }           // the mane
    if (r() > odds) continue;
    const root = pos.length / 3, shade = r() < 0.3 + light * 0.35 ? r.range(0.4, 1.1) * light : r() * 0.05, ph = r() * 6.28, curl = r.range(0.1, 0.42), seed = r() * 90;
    let d = [n[0] * 0.7 + flow[0] + r.range(-0.3, 0.3), n[1] * 0.7 + flow[1] + r.range(-0.2, 0.3), n[2] * 0.7 + flow[2] + r.range(-0.3, 0.3)], p = [x - n[0] * 0.01, y - n[1] * 0.01, z - n[2] * 0.01];
    const face = [n[0] * 0.8 + r.range(-0.3, 0.3), n[1] * 0.5 + 0.35, n[2] * 0.8 + r.range(-0.3, 0.3)], fl = Math.hypot(...face);
    for (let i = 0; i <= SEG; i++) {
      const k = i / SEG, l = Math.hypot(...d); d = d.map((q) => q / l);
      let s = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]; const sl = Math.hypot(...s) || 1; s = s.map((q) => q / sl);     // flat side against the body
      const w = wide * (1 - k * k) * (0.7 + 0.6 * ((seed * 7) % 1)) + 0.0006;
      set(o, C.coal, 0.5); mix(o, C.pale, Math.min(0.95, shade * (0.25 + 0.75 * k)));
      for (const q of [-1, 1]) {
        pos.push(p[0] + s[0] * w * q, p[1] + s[1] * w * q, p[2] + s[2] * w * q); nor.push(face[0] / fl, face[1] / fl, face[2] / fl); col.push(...o); sway.push(k * k * len * 0.09, ph);
        for (let b = 0; b < 4; b++) { si.push(SI.getComponent(v, b)); sw.push(SW.getComponent(v, b)); }
      }
      if (i) { const a = root + i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); }
      p = p.map((q, c) => q + (d[c] * len) / SEG);
      if (p[1] < 0.02) p[1] = 0.02;
      d = [d[0] + Math.sin(seed + k * 7) * curl, d[1] - 0.16 + Math.sin(seed * 3 + k * 6) * curl * 0.9, d[2] + Math.cos(seed + k * 5) * curl * 0.5];
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['sway', sway, 2], ['skinWeight', sw, 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setIndex(idx);
  return g;
}

function furMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.1, 2.1, 2.1), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {                       // loose ends drift, and stream out behind it when it runs
    s.uniforms.wind = wind;
    s.vertexShader = 'attribute vec2 sway; uniform vec2 wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += vec3(sin(wind.x * 1.7 + sway.y), cos(wind.x * 2.3 + sway.y * 1.7) * 0.7 + wind.y * 0.35, sin(wind.x * 1.3 + sway.y * 2.1) + wind.y * 1.6) * sway.x;`);
    s.fragmentShader = s.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
  };
  return m;
}
export function warmHod() { if (!made) build(); }

const V = () => new THREE.Vector3();
const t1 = V(), t3 = V(), fwd = V(), right = V();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Hip height, how much further it leans than it already does, and where each wrist goes: [out to the side, up, forward].
const POSE = {
  roam: { hip: 1.02, lean: 0, big: [0.5, 0.47, 0.34], small: [0.36, 1.02, 0.46] },
  hunt: { hip: 0.95, lean: 0.2, big: [0.44, 0.47, 0.62], small: [0.3, 1.18, 0.86] },
  windup: { hip: 1.14, lean: -0.38, big: [0.46, 1.6, 0.4], small: [0.42, 1.3, 0.72] },
  recover: { hip: 0.9, lean: 0.36, big: [0.16, 0.45, 0.95], small: [0.46, 0.9, 0.4] },
  eat: { hip: 0.74, lean: 0.86, big: [0.34, 0.45, 0.82], small: [0.2, 0.36, 0.84] },
  rise: { hip: 0.62, lean: 0.62, big: [0.56, 0.45, 0.52], small: [0.52, 0.3, 0.5] },
  sit: { hip: 0.46, lean: 0.12, big: [0.6, 0.45, 0.4], small: [0.52, 0.28, 0.3] },
  reel: { hip: 0.98, lean: -0.5, big: [0.72, 1.25, 0.3], small: [0.66, 1.5, 0.35] },
};

export class HodModel {
  constructor() {
    warmHod();
    const r = rig(DEFS), b = this.b = r.bones, m = made;
    this.group = skinned(m.bodyGeo, m.skin, r.list);
    for (const [g, mat] of [[m.headGeo, m.hard], [m.furGeo, m.fur]]) { const s = new THREE.SkinnedMesh(g, mat); s.bind(this.group.skeleton, this.group.bindMatrix); s.frustumCulled = false; this.group.add(s); }
    const hold = (bone, g) => { const o = new THREE.Mesh(g, m.hard); o.frustumCulled = false; b[bone].add(o); return o; };
    hold('head', m.hornGeo); hold('head', m.upper); hold('jaw', m.lower); hold('handL', m.bigHand); hold('handR', m.smallHand); hold('footR', m.toes); hold('footL', m.toes);
    this.arms = [limb(b.armR, b.foreR, b.handR), limb(b.armL, b.foreL, b.handL)];
    this.legs = [limb(b.thighR, b.shinR, b.footR), limb(b.thighL, b.shinL, b.footL)];
    this.phase = 0; this.time = 0; this.p = { hip: 0.62, lean: 0.62, big: [0.56, 0.45, 0.52], small: [0.5, 0.3, 0.5] }; this.move = 0; this.raise = 0; this.slash = 9; this.jaw = 0; this.look = [0, 0]; this.foot = 0;
    this.onStep = null;                             // called when a foot comes down
    this.group.visible = false;
  }

  strike() { this.slash = 0; }

  update(dt, x, z, yaw, state, speed) {
    const { b, group: g, p } = this, want = POSE[state] || POSE.roam, T = this.time += dt;
    this.slash += dt;
    const k = state === 'rise' ? 3 : 9;
    p.hip = damp(p.hip, want.hip, k, dt); p.lean = damp(p.lean, want.lean, k, dt);
    for (let i = 0; i < 3; i++) { p.big[i] = damp(p.big[i], want.big[i], k, dt); p.small[i] = damp(p.small[i], want.small[i], k, dt); }
    this.move = damp(this.move, Math.min(1, speed / 1.6), 10, dt);
    this.phase = (this.phase + (speed * dt) / (speed > 4 ? 2.9 : 2.1)) % 1;
    wind.value.set(T, damp(wind.value.y, speed / 3, 4, dt));
    const beat = Math.floor(this.phase * 2);
    if (beat !== this.foot) { this.foot = beat; if (this.onStep && speed > 0.5) this.onStep(x, z, speed); }

    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const spot = (v, side, up, ahead) => v.set(x, up, z).addScaledVector(right, side).addScaledVector(fwd, ahead);
    const ph = this.phase * Math.PI * 2, bob = Math.abs(Math.cos(ph)) * 0.07 * this.move, sway = Math.sin(ph) * 0.08 * this.move, breath = Math.sin(T * 1.9) * 0.022;
    const chomp = state === 'eat' ? Math.sin(T * 8) * 0.1 : 0, hit = this.slash < 0.45 ? Math.sin(Math.min(1, this.slash / 0.16) * Math.PI * 0.5) * (1 - this.slash / 0.45) : 0;
    const lean = p.lean + chomp + hit * 0.55;
    g.position.set(x, 0, z);
    b.hips.position.set(Math.sin(yaw) * 0.26, p.hip + bob - 0.06 * this.move, Math.cos(yaw) * 0.26);
    b.hips.quaternion.setFromEuler(eul.set(-lean * 0.15, yaw, sway * 0.6, 'YXZ'));
    b.spine.quaternion.setFromEuler(eul.set(-lean * 0.4 + breath, sway, 0, 'YXZ'));
    b.chest.quaternion.setFromEuler(eul.set(-lean * 0.45 - breath * 0.6, sway - hit * 0.5, -sway * 0.9, 'YXZ'));
    // the skull stays level, swings from side to side when it is not after anyone, and now and then twitches
    const tw = Math.sin(T * 1.3) * Math.sin(T * 17) > 0.75 ? (Math.random() - 0.5) * 0.6 : 0, idle = state === 'roam', up = state === 'eat' ? lean * 0.3 : lean * 0.95;
    this.look[0] = damp(this.look[0], (idle ? Math.sin(T * 0.8) * 0.55 : 0) + tw * 0.4, 8, dt); this.look[1] = damp(this.look[1], (idle ? 0.22 : 0.1) * Math.sin(T * 0.7) + tw, 8, dt);
    const shake = state === 'reel' ? Math.sin(T * 21) * 0.22 : 0;
    b.neck.quaternion.setFromEuler(eul.set(up * 0.45 - (idle ? 0.12 : 0), this.look[0] * 0.5, this.look[1] * 0.4 + shake, 'YXZ'));
    b.head.quaternion.setFromEuler(eul.set(up * 0.5, this.look[0] * 0.5, this.look[1] * 0.6 + shake, 'YXZ'));
    this.jaw = damp(this.jaw, { roam: 0.06, hunt: 0.35, windup: 0.75, reel: 0.8, eat: 0.35 + Math.sin(T * 11) * 0.35 }[state] ?? 0.15, 16, dt);
    b.jaw.quaternion.setFromEuler(eul.set(-this.jaw * 0.62, 0, 0));
    g.updateMatrixWorld(true);

    const stance = 0.58;
    const tread = (i) => { const q = (this.phase + (i ? 0.5 : 0)) % 1; if (q < stance) return [0.5 - q / stance, 0]; const m = (q - stance) / (1 - stance); return [-0.5 + m * m * (3 - 2 * m), Math.sin(m * Math.PI)]; };
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1, [along, lift] = tread(i), sat = state === 'sit';
      spot(t1, (sat ? 0.36 : 0.22) * s, (sat ? 0.2 : 0.3) + lift * 0.2 * this.move, sat ? 0.22 : -0.26 + along * 0.84 * this.move + (1 - this.move) * (i ? 0.1 : -0.12));
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3.copy(fwd).addScaledVector(right, 0.3 * s));
      const foot = i ? b.footL : b.footR;
      foot.parent.getWorldQuaternion(qa).invert();
      foot.quaternion.copy(qa).multiply(qb.setFromEuler(eul.set((sat ? 0.7 : 0) - lift * 0.8 * this.move, yaw, 0, 'YXZ')));
    });

    this.raise = damp(this.raise, state === 'windup' ? 1 : 0, this.slash < 0.2 ? 30 : 12, dt);
    this.arms.forEach((l, i) => {                   // 1 is the big one: it walks on its knuckles, and it does the killing
      const s = i ? -1 : 1, h = i ? p.big : p.small, shiver = Math.sin(T * 1.9 + i * 2) * 0.02, [along, lift] = tread(0);
      if (i) spot(t1, h[0] * s, h[1] + lift * 0.24 * this.move + (h[1] > 0.6 ? shiver : 0), h[2] + along * 0.66 * this.move);
      else spot(t1, h[0] * s, h[1] + shiver + Math.sin(ph) * 0.05 * this.move, h[2] + Math.sin(ph) * 0.12 * this.move);
      if (state === 'eat') t1.y += Math.max(0, Math.sin(T * 8 + i * 2.4)) * 0.16;
      if (i) { if (this.slash < 0.35) spot(t1, 0.16, 0.72, 1.12); else if (this.raise > 0.01) t1.lerp(spot(t3, -0.5, 2.3, 0.2), this.raise); }
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3.copy(right).multiplyScalar(0.8 * s).addScaledVector(fwd, -0.75).setY(state === 'eat' || state === 'rise' ? 0.9 : 0.1));
      const hand = i ? b.handL : b.handR, open = i ? (h[1] > 0.6 || this.slash < 0.35 ? 1.1 : 0) : 0.75;     // flat on the floor, or fingers first
      hand.parent.getWorldQuaternion(qa).invert();
      hand.quaternion.copy(qa).multiply(qb.setFromEuler(eul.set(open + (i ? this.raise * 0.9 : 0), yaw, 0.12 * s, 'YXZ')));
    });
  }
}
