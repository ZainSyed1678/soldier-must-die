// The M1911 pistol and M16A2 rifle, built from profiles traced off the reference photos.
// Local space: muzzle points to -z, up is +y, the origin is the web of the shooting hand.
import * as THREE from 'three';
import { cap, ell, box, sculpt, noise, fbm } from './sculpt.js';

let env = null, M = null;
export function setGunEnv(renderer) {             // faint window-like strips so blued steel has an edge
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x05070a);
  const strip = (c, i, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  strip(0x9fc0e8, 5, 0, 6, 1, 7, 1.6); strip(0xbfd0e8, 2.2, -6, 1.5, -1, 1, 6); strip(0xffd0a0, 1.2, 6, -0.5, 2, 1.2, 4); strip(0x6c86a8, 0.8, 0, 1, -7, 9, 2);
  const g = new THREE.PMREMGenerator(renderer);
  env = g.fromScene(s, 0.02).texture;
  if (M) for (const m of Object.values(M)) if (m.isMeshStandardMaterial) { m.envMap = env; m.needsUpdate = true; }
}

function checker() {                              // the 1911's checkered grip panels
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 64, 64);
  for (let i = -8; i < 16; i++) {
    g.strokeStyle = '#202020'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(i * 8, 0); g.lineTo(i * 8 + 64, 64); g.moveTo(i * 8 + 64, 0); g.lineTo(i * 8, 64); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40);
  return t;
}

function mats() {
  if (M) return M;
  const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap: env, envMapIntensity: 1.3, ...extra });
  const ck = checker();
  M = {
    blue: std(0x2c3440, 0.92, 0.34), frame: std(0x232932, 0.9, 0.42), worn: std(0x7d8590, 0.95, 0.3), lens: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.1, 2.5) }), dark: std(0x0b0c0e, 0.5, 0.6),
    grip: std(0x16120f, 0.05, 0.7, { bumpMap: ck, bumpScale: 1.4 }), poly: std(0x15171a, 0.1, 0.58), parker: std(0x1f2226, 0.65, 0.52), mag: std(0x24272c, 0.6, 0.45), bolt: std(0xb8bcc0, 0.95, 0.28),
  };
  return M;
}

const shape = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
// Extrude a side profile given as [forward, up] in metres, centred on x.
function slab(pts, width, bevel = 0.0012, holes = []) {
  const s = Array.isArray(pts) ? shape(pts) : pts;
  for (const h of holes) s.holes.push(shape(h));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2);
  return g;
}
const part = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
const tube = (r, len, seg = 14, r2 = r) => new THREE.CylinderGeometry(r2, r, len, seg).rotateX(-Math.PI / 2); // r at back, r2 at front

export function makePistol() {
  const m = mats(), g = new THREE.Group();
  // frame, dust cover, trigger guard
  part(g, slab([[-0.022, 0.008], [-0.03, 0.0], [-0.026, -0.006], [-0.008, -0.012], [-0.012, -0.03], [-0.022, -0.075], [-0.018, -0.098], [0.032, -0.098], [0.036, -0.09],
    [0.03, -0.04], [0.036, -0.03], [0.052, -0.029], [0.07, -0.024], [0.074, -0.008], [0.138, -0.002], [0.138, 0.012], [-0.02, 0.012]], 0.0205, 0.0014,
  [[[0.034, -0.006], [0.067, -0.006], [0.065, -0.02], [0.05, -0.0245], [0.036, -0.024]]]), m.frame);
  const slide = new THREE.Group(); g.add(slide);
  part(slide, slab([[-0.036, 0.0125], [0.163, 0.0125], [0.163, 0.036], [0.158, 0.0405], [-0.028, 0.0405], [-0.036, 0.034]], 0.0232, 0.0032), m.blue);
  for (let i = 0; i < 13; i++) for (const s of [1, -1]) part(slide, new THREE.BoxGeometry(0.0008, 0.018, 0.0009), m.dark, 0.0116 * s, 0.026, 0.03 - i * 0.0024); // cocking serrations
  part(slide, new THREE.BoxGeometry(0.0012, 0.0135, 0.036), m.dark, 0.0112, 0.032, -0.07);               // ejection port
  part(slide, new THREE.BoxGeometry(0.0016, 0.009, 0.034), m.worn, 0.0108, 0.031, -0.07);
  part(slide, new THREE.BoxGeometry(0.0026, 0.0052, 0.007), m.frame, 0, 0.0425, -0.15);                  // sights
  part(slide, new THREE.BoxGeometry(0.0045, 0.0065, 0.008), m.frame, 0.0052, 0.0432, 0.022);
  part(slide, new THREE.BoxGeometry(0.0045, 0.0065, 0.008), m.frame, -0.0052, 0.0432, 0.022);
  part(slide, new THREE.BoxGeometry(0.015, 0.003, 0.008), m.frame, 0, 0.0412, 0.022);
  part(slide, tube(0.0092, 0.005, 18), m.worn, 0, 0.0275, -0.1645);                                       // bushing and bore
  part(g, tube(0.0068, 0.008, 16), m.worn, 0, 0.0275, -0.1655);
  part(g, new THREE.CircleGeometry(0.0052, 14).rotateY(Math.PI), m.dark, 0, 0.0275, -0.16965);
  part(g, tube(0.0058, 0.004, 14), m.worn, 0, 0.0105, -0.163);
  for (const s of [1, -1]) {                                                                              // grip panels and screws
    part(g, slab([[-0.004, -0.022], [0.024, -0.02], [0.022, -0.045], [0.029, -0.088], [-0.014, -0.09], [-0.019, -0.075], [-0.009, -0.034]], 0.0052, 0.0016), m.grip, 0.0122 * s);
    for (const [y, z] of [[-0.029, -0.012], [-0.081, -0.007]]) part(g, new THREE.CylinderGeometry(0.0032, 0.0032, 0.0014, 10).rotateZ(Math.PI / 2), m.worn, 0.0152 * s, y, z);
  }
  part(g, slab([[-0.024, 0.006], [-0.032, 0.012], [-0.044, 0.016], [-0.048, 0.024], [-0.042, 0.028], [-0.034, 0.02]], 0.007, 0.0012), m.frame);   // hammer
  part(g, slab([[-0.022, 0.0], [-0.043, 0.006], [-0.044, 0.002], [-0.026, -0.008]], 0.0125, 0.001), m.frame);                                      // beavertail
  part(g, slab([[-0.012, 0.004], [0.006, 0.006], [0.006, 0.01], [-0.012, 0.011]], 0.004, 0.0008), m.frame, -0.0125);                                // thumb safety
  part(g, slab([[0.03, 0.002], [0.056, 0.003], [0.056, 0.008], [0.03, 0.009]], 0.003, 0.0006), m.frame, -0.0118);                                   // slide stop
  const trig = part(g, slab([[0.034, -0.005], [0.043, -0.005], [0.0455, -0.012], [0.0435, -0.022], [0.04, -0.021], [0.04, -0.012]], 0.007, 0.0008), m.worn);
  const mag = part(g, slab([[-0.016, -0.096], [0.03, -0.096], [0.031, -0.104], [-0.018, -0.104]], 0.017, 0.001), m.frame);
  Object.assign(g.userData, { slide, trig, mag, muzzle: new THREE.Vector3(0, 0.0275, -0.17), port: new THREE.Vector3(0.013, 0.034, -0.07), left: new THREE.Vector3(-0.012, -0.04, -0.012) });
  return g;
}

export function makeRifle() {
  const m = mats(), g = new THREE.Group();
  // Receivers. The grip web is the origin; the bore runs at y = 0.055.
  part(g, slab([[-0.052, 0.018], [-0.052, 0.036], [0.165, 0.036], [0.165, -0.012], [0.1, -0.02], [0.092, -0.006], [0.03, -0.006], [0.0, 0.004], [-0.03, 0.006]], 0.024, 0.002), m.parker);
  part(g, slab([[-0.052, 0.036], [-0.052, 0.068], [-0.04, 0.078], [0.172, 0.078], [0.176, 0.07], [0.176, 0.038]], 0.027, 0.004), m.parker);
  part(g, slab([[0.028, -0.005], [0.028, -0.026], [0.034, -0.031], [0.086, -0.031], [0.093, -0.022], [0.093, -0.005], [0.088, -0.005], [0.088, -0.02], [0.083, -0.026], [0.037, -0.026], [0.033, -0.021], [0.033, -0.005]], 0.01, 0.0008), m.parker);
  const trig = part(g, slab([[0.048, -0.004], [0.056, -0.004], [0.058, -0.013], [0.055, -0.022], [0.051, -0.021], [0.053, -0.012]], 0.006, 0.0006), m.worn);
  // carry handle with its gap, rear sight drum
  part(g, slab([[-0.044, 0.077], [-0.044, 0.112], [-0.034, 0.121], [0.012, 0.121], [0.03, 0.114], [0.128, 0.111], [0.15, 0.096], [0.165, 0.077], [0.144, 0.077], [0.131, 0.092], [0.12, 0.1], [0.026, 0.103], [0.004, 0.097], [-0.006, 0.077]], 0.015, 0.0024), m.parker);
  part(g, new THREE.CylinderGeometry(0.0095, 0.0095, 0.034, 14).rotateZ(Math.PI / 2), m.parker, 0, 0.107, 0.026);
  part(g, new THREE.CylinderGeometry(0.013, 0.013, 0.007, 16), m.parker, 0, 0.099, 0.012);
  // ejection port, bolt, forward assist, charging handle
  part(g, new THREE.BoxGeometry(0.0015, 0.019, 0.062), m.dark, 0.0132, 0.057, -0.098);
  const bolt = part(g, new THREE.BoxGeometry(0.002, 0.015, 0.054), m.bolt, 0.0128, 0.058, -0.098);
  part(g, new THREE.CylinderGeometry(0.0062, 0.0062, 0.026, 10).rotateX(Math.PI / 2 - 0.5), m.parker, 0.0165, 0.056, -0.018);
  part(g, new THREE.BoxGeometry(0.036, 0.006, 0.012), m.parker, 0, 0.076, 0.052);
  // stock
  part(g, slab([[-0.052, 0.07], [-0.052, 0.024], [-0.075, 0.018], [-0.31, -0.058], [-0.318, -0.05], [-0.318, 0.066], [-0.31, 0.072]], 0.034, 0.008), m.poly);
  part(g, slab([[-0.316, -0.052], [-0.326, -0.05], [-0.326, 0.066], [-0.316, 0.068]], 0.031, 0.002), m.dark);
  part(g, tube(0.0165, 0.02, 16), m.parker, 0, 0.052, 0.058);
  // pistol grip
  part(g, slab([[-0.022, 0.006], [0.024, -0.004], [0.018, -0.03], [0.008, -0.092], [-0.036, -0.086], [-0.028, -0.05], [-0.018, -0.02]], 0.026, 0.006), m.poly);
  // magazine, curved forward
  const mag = part(g, slab([[0.102, -0.014], [0.162, -0.008], [0.166, -0.06], [0.178, -0.112], [0.195, -0.152], [0.137, -0.168], [0.118, -0.12], [0.105, -0.066]], 0.021, 0.002), m.mag);
  for (const z of [0.122, 0.142]) mag.add(new THREE.Mesh(slab([[z, -0.03], [z + 0.005, -0.03], [z + 0.022, -0.146], [z + 0.017, -0.147]], 0.0232, 0.0005), m.mag));
  // ribbed round handguard, tapering forward
  part(g, tube(0.0285, 0.31, 20, 0.0235), m.poly, 0, 0.052, -0.337);
  for (let i = 0; i < 19; i++) { const k = i / 18; part(g, new THREE.TorusGeometry(0.0287 - 0.005 * k, 0.0021, 6, 20), m.poly, 0, 0.052, -0.2 - k * 0.275); }
  part(g, tube(0.0305, 0.014, 20, 0.027), m.parker, 0, 0.052, -0.183);
  part(g, tube(0.0255, 0.007, 20), m.parker, 0, 0.052, -0.495);
  // barrel, front sight tower, bayonet lug, birdcage
  part(g, tube(0.0088, 0.2, 14), m.parker, 0, 0.054, -0.59);
  part(g, slab([[0.512, 0.056], [0.545, 0.115], [0.556, 0.115], [0.556, 0.1], [0.564, 0.056], [0.55, 0.056], [0.546, 0.094], [0.527, 0.056]], 0.011, 0.0012), m.parker);
  part(g, slab([[0.51, 0.036], [0.566, 0.036], [0.566, 0.07], [0.51, 0.07]], 0.021, 0.004), m.parker);
  part(g, tube(0.003, 0.34, 8), m.parker, 0, 0.076, -0.36);
  part(g, new THREE.TorusGeometry(0.008, 0.0016, 6, 12).rotateY(Math.PI / 2), m.parker, 0, 0.026, -0.545);
  part(g, tube(0.0108, 0.044, 12), m.parker, 0, 0.054, -0.708);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 1.5 - Math.PI * 0.25; part(g, new THREE.BoxGeometry(0.0026, 0.0026, 0.026), m.dark, Math.cos(a) * 0.0102, 0.054 + Math.sin(a) * 0.0102, -0.71); }
  part(g, new THREE.CircleGeometry(0.0052, 12).rotateY(Math.PI), m.dark, 0, 0.054, -0.7305);
  // flashlight clamped to the left of the handguard
  part(g, tube(0.0125, 0.085, 14), m.dark, -0.041, 0.056, -0.42);
  part(g, tube(0.0135, 0.026, 16, 0.0175), m.parker, -0.041, 0.056, -0.474);
  part(g, new THREE.CircleGeometry(0.0145, 16).rotateY(Math.PI), m.lens, -0.041, 0.056, -0.4875);
  part(g, new THREE.BoxGeometry(0.02, 0.012, 0.03), m.parker, -0.028, 0.054, -0.41);
  Object.assign(g.userData, { slide: bolt, trig, mag, muzzle: new THREE.Vector3(0, 0.054, -0.735), port: new THREE.Vector3(0.016, 0.058, -0.095), left: new THREE.Vector3(0, 0.022, -0.31) });
  return g;
}

// --- first-person hands -------------------------------------------------------------------------
let handMat = null;
const GLOVE = 1, SLEEVE = 2, SKIN = 3;
function handGeo(prims, min, max) {
  const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const col = { [GLOVE]: lin('#1b1d1c'), [SLEEVE]: lin('#3b4231'), [SKIN]: lin('#8b6248') };
  return sculpt({ prims, min, max, res: 0.005,
    paint: (x, y, z, m, n, o) => {
      const c = col[m] || col[GLOVE], f = m === SLEEVE ? (fbm(x * 40, y * 40, z * 25) > 0.52 ? 0.55 : 1.05) : 0.75 + fbm(x * 60, y * 60, z * 60) * 0.6;
      for (let i = 0; i < 3; i++) o[i] = c[i] * f * (0.9 + noise(x * 500, y * 500, z * 500) * 0.2);
    },
    bump: (x, y, z, m) => (m === SLEEVE ? Math.abs(noise(x * 38, y * 38, z * 60) - 0.5) * 0.012 : Math.abs(noise(x * 130, y * 130, z * 130) - 0.5) * 0.0028) });
}
const finger = (pts, r) => pts.slice(1).map((p, i) => cap(0, pts[i], p, r * (1 - i * 0.05), r * (0.95 - i * 0.05), i === pts.length - 2 ? SKIN : GLOVE, 0.004));

// The sabbal: a long hammered steel bar with a blunt end and a flared chisel tip. It lies along z, tip towards -z.
export function makeSabbal() {
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.75, roughness: 0.5, envMap: env, envMapIntensity: 1.2, flatShading: true });
  const bar = new THREE.CylinderGeometry(0.0155, 0.0165, 0.82, 8, 26).rotateX(-Math.PI / 2), p = bar.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.93 + noise(p.getX(i) * 170, p.getY(i) * 170, p.getZ(i) * 46) * 0.16; p.setX(i, p.getX(i) * k); p.setY(i, p.getY(i) * k); }
  part(g, bar, steel); part(g, new THREE.SphereGeometry(0.0172, 8, 6), steel, 0, 0, 0.41);
  const tip = new THREE.BoxGeometry(0.03, 0.03, 0.17, 1, 1, 6), q = tip.attributes.position;
  for (let i = 0; i < q.count; i++) { const k = 0.5 - q.getZ(i) / 0.17; q.setX(i, q.getX(i) * (1 + k * k * 0.85)); q.setY(i, q.getY(i) * (1 - k * 0.86)); }     // wider and flatter towards the edge
  part(g, tip, steel, 0, 0, -0.49);
  return g;
}

// A sack of grout, until there is a picture to go by. It lies flat, its label up.
export function makeGrout() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 320; c.height = 256;
  g.fillStyle = '#b3a88f'; g.fillRect(0, 0, 320, 256); g.fillStyle = '#2d4a63'; g.fillRect(0, 34, 320, 104); g.fillRect(0, 150, 320, 7);
  g.fillStyle = '#e6dfcc'; g.textAlign = 'center'; g.font = '900 108px "Sofia Sans Extra Condensed", Impact, sans-serif'; g.fillText('GROUT', 160, 124);
  for (let i = 0; i < 900; i++) { const v = noise(i * 7.1, i * 3.3, 2); g.fillStyle = `rgba(${40 + v * 60},${36 + v * 56},${28 + v * 50},${v * 0.28})`; g.fillRect(noise(i, 4, 9) * 320, noise(3, i, 5) * 210, 2 + v * 16, 1 + v * 9); }
  g.fillStyle = '#a2967c'; g.fillRect(0, 214, 320, 42);                    // plain paper for the sides
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const geo = new THREE.BoxGeometry(0.46, 0.15, 0.3, 14, 4, 10), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.23, y = p.getY(i) / 0.075, z = p.getZ(i) / 0.15, thin = 1 - 0.72 * Math.max(Math.abs(x) ** 5, Math.abs(z) ** 4), sag = noise(x * 2.2 + 5, z * 2.2, 1) * 0.02 - 0.008;
    p.setXYZ(i, p.getX(i) * (1 - 0.05 * z * z), 0.075 + p.getY(i) * thin + (y > 0 ? sag * thin : 0), p.getZ(i) * (1 - 0.06 * x * x));
  }
  // Only the face on top carries the label. Faces come in the order +x, -x, +y, -y, +z, -z.
  const sides = [5 * 11, 5 * 11, 15 * 11, 15 * 11, 15 * 5, 15 * 5];
  for (let f = 0, i = 0; f < 6; f++) for (let k = 0; k < sides[f]; k++, i++) if (f === 2) uv.setY(i, 0.17 + uv.getY(i) * 0.83); else uv.setXY(i, uv.getX(i), 0.02 + uv.getY(i) * 0.12);
  geo.computeVertexNormals(); geo.clearGroups();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
}

// Loose rounds and a magazine: what is left on somebody who will not need them.
export function makeBullets() {
  const m = mats(), g = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0xb98f3e, metalness: 0.85, roughness: 0.32, envMap: env, envMapIntensity: 1.3 }), lead = new THREE.MeshStandardMaterial({ color: 0x8a5a3a, metalness: 0.7, roughness: 0.4, envMap: env });
  const clip = part(g, slab([[-0.014, -0.055], [0.014, -0.06], [0.02, 0.055], [-0.008, 0.06]], 0.013, 0.001), m.mag, 0, 0.012, 0); clip.rotation.set(0, 0.4, Math.PI / 2);
  for (const [x, z, a] of [[0.075, 0.02, 0.3], [0.1, -0.03, 1.7], [0.05, -0.075, 2.6], [-0.09, 0.05, 0.9]]) {
    const r = new THREE.Group(); r.position.set(x, 0.0075, z); r.rotation.y = a; g.add(r);
    part(r, tube(0.0068, 0.026, 10), brass); part(r, new THREE.SphereGeometry(0.0062, 10, 8).scale(1, 1, 1.7), lead, 0, 0, -0.014);
  }
  return g;
}

export function makeHands() {
  handMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  // Right hand around a grip at the origin. Works for both guns.
  const wrap = (y, back, front) => finger([[0.021, y, back], [0.0235, y - 0.002, front + 0.008], [0.013, y - 0.003, front - 0.006], [-0.007, y - 0.003, front - 0.007], [-0.0215, y - 0.002, front + 0.008]], 0.0092);
  const right = handGeo([
    ell(0, [0.013, -0.034, 0.027], [0.019, 0.04, 0.026], GLOVE, 0.014),
    ell(0, [0.004, -0.02, 0.034], [0.024, 0.034, 0.02], GLOVE, 0.014),
    ...wrap(-0.034, 0.012, -0.036), ...wrap(-0.053, 0.014, -0.032), ...wrap(-0.071, 0.017, -0.028),
    ...finger([[0.02, -0.012, 0.012], [0.0225, -0.009, -0.024], [0.017, -0.012, -0.046]], 0.0088),
    ...finger([[-0.008, -0.004, 0.03], [-0.021, 0.0, 0.006], [-0.0215, 0.002, -0.026]], 0.0098),
    cap(0, [0.01, -0.036, 0.045], [0.026, -0.064, 0.1], 0.028, 0.029, GLOVE, 0.02),
    cap(0, [0.024, -0.062, 0.096], [0.075, -0.15, 0.31], 0.038, 0.05, SLEEVE, 0.006),
    ell(0, [0.025, -0.064, 0.1], [0.041, 0.041, 0.02], SLEEVE, 0.008),
  ], [-0.05, -0.23, -0.07], [0.15, 0.03, 0.37]);
  // Left hand cupping the pistol grip from the other side.
  const over = (y, z) => finger([[-0.03, y, 0.004 + z], [-0.026, y - 0.001, -0.032 + z], [-0.004, y - 0.002, -0.05 + z], [0.02, y - 0.001, -0.044 + z], [0.033, y, -0.018 + z]], 0.0092);
  const leftPistol = handGeo([
    ell(0, [-0.03, -0.045, 0.016], [0.015, 0.037, 0.029], GLOVE, 0.014),
    ...over(-0.032, 0), ...over(-0.051, 0.002), ...over(-0.07, 0.005), ...over(-0.087, 0.01),
    ...finger([[-0.03, -0.02, 0.018], [-0.031, -0.009, -0.012], [-0.0285, -0.004, -0.042]], 0.0098),
    cap(0, [-0.031, -0.055, 0.03], [-0.062, -0.09, 0.085], 0.027, 0.029, GLOVE, 0.02),
    cap(0, [-0.06, -0.088, 0.08], [-0.17, -0.19, 0.27], 0.038, 0.05, SLEEVE, 0.006),
    ell(0, [-0.062, -0.09, 0.085], [0.04, 0.04, 0.024], SLEEVE, 0.008),
  ], [-0.25, -0.27, -0.08], [0.06, 0.02, 0.33]);
  // Left hand under the rifle's handguard (origin = palm, handguard axis 0.03 above it).
  const under = (z) => finger([[-0.024, 0.004, z], [-0.036, 0.024, z - 0.002], [-0.031, 0.046, z - 0.003], [-0.016, 0.058, z - 0.003]], 0.0094);
  const under2 = (z) => finger([[0.014, -0.002, z], [0.032, 0.012, z - 0.001], [0.0365, 0.034, z - 0.002], [0.026, 0.052, z - 0.003]], 0.0092);
  const leftRifle = handGeo([
    ell(0, [-0.004, -0.008, 0.0], [0.03, 0.015, 0.042], GLOVE, 0.014),
    ...under2(-0.031), ...under2(-0.0105), ...under2(0.0095), ...under2(0.029),
    ...finger([[-0.022, -0.002, 0.02], [-0.036, 0.018, -0.002], [-0.036, 0.042, -0.022]], 0.0102),
    cap(0, [-0.008, -0.012, 0.03], [-0.03, -0.035, 0.085], 0.026, 0.029, GLOVE, 0.02),
    cap(0, [-0.028, -0.034, 0.08], [-0.11, -0.15, 0.3], 0.038, 0.05, SLEEVE, 0.006),
    ell(0, [-0.031, -0.037, 0.088], [0.04, 0.04, 0.023], SLEEVE, 0.008),
  ], [-0.2, -0.23, -0.07], [0.07, 0.08, 0.36]);
  const mk = (g) => { const m = new THREE.Mesh(g, handMat); m.frustumCulled = false; return m; };
  return { right: mk(right), leftPistol: mk(leftPistol), leftRifle: mk(leftRifle) };
}
export { box };
