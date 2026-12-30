// The crawler's body: sculpted, painted and animated in code after the reference image.
import * as THREE from 'three';
import { cap, ell, box, cut, sculpt, rig, skinned, aim, reach, limb, fbm, noise, smooth } from './sculpt.js';

const SKIN = 1, JACKET = 2, PANTS = 3, SHOE = 4, HAND = 5, SOCKET = 6, EYE = 7, MOUTH = 8, TOOTH = 9;

const DEFS = [
  ['chest', null, [0, 0.44, 0]],
  ['neck', 'chest', [0, 0.60, -0.10]],
  ['head', 'neck', [0, 0.69, -0.15]],
  ['jaw', 'head', [0, 0.70, -0.16]],
  ['armR', 'chest', [0.2, 0.52, -0.05]],
  ['foreR', 'armR', [0.32, 0.29, 0.02]],
  ['handR', 'foreR', [0.28, 0.07, -0.24]],
  ['armL', 'chest', [-0.2, 0.52, -0.05]],
  ['foreL', 'armL', [-0.32, 0.29, 0.02]],
  ['handL', 'foreL', [-0.28, 0.07, -0.24]],
  ['belly', 'chest', [0, 0.36, 0.2]],
  ['hips', 'belly', [0, 0.2, 0.5]],
  ['thighR', 'hips', [0.1, 0.17, 0.6]],
  ['shinR', 'thighR', [0.13, 0.09, 1.02]],
  ['footR', 'shinR', [0.12, 0.075, 1.44]],
  ['thighL', 'hips', [-0.1, 0.17, 0.6]],
  ['shinL', 'thighL', [-0.13, 0.09, 1.02]],
  ['footL', 'shinL', [-0.12, 0.075, 1.44]],
];

let bodyGeo = null, headGeo = null, mat = null, hammerGeo = null;

function build() {
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i]));
  const both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
  const body = [
    // jacket: ribcage high on the arms, sagging back to the hips
    ell(I.chest, [0, 0.44, 0.02], [0.2, 0.155, 0.19], JACKET, 0.06),
    cap(I.chest, [-0.15, 0.53, -0.02], [0.15, 0.53, -0.02], 0.085, 0.085, JACKET, 0.07),
    cap(I.belly, [0, 0.4, 0.16], [0, 0.27, 0.4], 0.158, 0.145, JACKET, 0.08),
    cap(I.hips, [-0.06, 0.21, 0.5], [0.06, 0.21, 0.5], 0.135, 0.135, JACKET, 0.06),
    cap(I.neck, [0, 0.57, -0.07], [0, 0.61, -0.11], 0.088, 0.078, JACKET, 0.03),
    cap(I.neck, [0, 0.58, -0.09], [0, 0.72, -0.155], 0.056, 0.05, SKIN, 0.02),
    ...both((s, n) => [
      cap(I['arm' + n], [0.18 * s, 0.53, -0.04], [0.32 * s, 0.29, 0.02], 0.082, 0.064, JACKET, 0.05),
      cap(I['fore' + n], [0.32 * s, 0.29, 0.02], [0.292 * s, 0.135, -0.165], 0.064, 0.058, JACKET, 0.04),
      ell(I['fore' + n], [0.294 * s, 0.142, -0.158], [0.066, 0.05, 0.055], JACKET, 0.02),
      cap(I['fore' + n], [0.29 * s, 0.13, -0.17], [0.28 * s, 0.075, -0.235], 0.036, 0.03, HAND, 0.012),
      // palm and splayed fingers
      ell(I['hand' + n], [0.278 * s, 0.045, -0.275], [0.05, 0.026, 0.056], HAND, 0.03),
      ...[-0.036, -0.013, 0.011, 0.034].flatMap((o, i) => {
        const l = [0.075, 0.088, 0.084, 0.066][i], x = 0.278 * s + o * 1.15, x2 = 0.278 * s + o * 1.85;
        return [cap(I['hand' + n], [x, 0.046, -0.31], [x2, 0.05, -0.31 - l * 0.5], 0.0135, 0.0125, HAND, 0.012),
          cap(I['hand' + n], [x2, 0.05, -0.31 - l * 0.5], [x2 + o * 0.15, 0.016, -0.31 - l], 0.0125, 0.009, HAND, 0.008)];
      }),
      cap(I['hand' + n], [(0.278 - 0.04) * s, 0.04, -0.262], [(0.278 - 0.085) * s, 0.022, -0.305], 0.015, 0.011, HAND, 0.015),
      // broken legs: knees knocked sideways, shins off their line
      cap(I['thigh' + n], [0.085 * s, 0.185, 0.55], [0.13 * s, 0.1, 1.0], 0.105, 0.07, PANTS, 0.05),
      ell(I['shin' + n], [(0.13 + 0.02 * s) * s, 0.108, 1.02], [0.076, 0.07, 0.08], PANTS, 0.03),
      cap(I['shin' + n], [0.13 * s, 0.09, 1.04], [0.12 * s, 0.075, 1.36], 0.068, 0.056, PANTS, 0.03),
      ell(I['shin' + n], [0.12 * s, 0.075, 1.36], [0.066, 0.06, 0.05], PANTS, 0.015),
      cap(I['foot' + n], [0.12 * s, 0.07, 1.42], [0.12 * s, 0.06, 1.47], 0.047, 0.05, SHOE, 0.015),
      cap(I['foot' + n], [0.12 * s, 0.055, 1.47], [0.145 * s, 0.04, 1.64], 0.05, 0.036, SHOE, 0.03),
    ]),
  ];
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const C = { skin: lin('#aa9a8c'), raw: lin('#6e2a22'), blood: lin('#5e0f0c'), old: lin('#2c0907'), jacket: lin('#38433f'), jacketD: lin('#1d2523'), soak: lin('#360c08'),
    pants: lin('#a39b84'), pantsD: lin('#6a6452'), shoe: lin('#241d19'), hand: lin('#7a5a4c'), black: lin('#050303'), eye: lin('#cfd2c6'), tooth: lin('#8f8462') };
  const mix = (o, a, t) => { o[0] += (a[0] - o[0]) * t; o[1] += (a[1] - o[1]) * t; o[2] += (a[2] - o[2]) * t; };
  const put = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; };

  const paintBody = (x, y, z, m, n, o) => {
    const f = fbm(x * 9, y * 9, z * 9), g = noise(x * 60, y * 60, z * 60);
    if (m === JACKET) {
      put(o, C.jacket, 0.75 + f * 0.5);
      mix(o, C.jacketD, smooth(0.45, 0.7, fbm(x * 5 + 3, y * 7, z * 5)) * 0.8);
      const front = smooth(0.12, -0.12, z);
      const s = fbm(x * 7 + 11, y * 7, z * 7) + front * 0.2 - Math.abs(x) * 0.5;   // soaked down the front
      mix(o, C.soak, smooth(0.56, 0.7, s) * 0.85);
      mix(o, C.old, smooth(0.66, 0.8, s) * 0.8);
      if (y > 0.6) mix(o, C.jacketD, 0.5);
    } else if (m === PANTS) {
      put(o, C.pants, 0.7 + f * 0.55);
      mix(o, C.pantsD, smooth(0.4, 0.65, fbm(x * 12, y * 12, z * 4)));
      const knee = Math.exp(-(((z - 1.02) / 0.13) ** 2)) + Math.exp(-(((z - 1.36) / 0.1) ** 2)) * 0.8;
      mix(o, C.blood, smooth(0.52, 0.75, fbm(x * 11, y * 11 + 4, z * 11) + knee * 0.3));
      mix(o, C.old, smooth(0.75, 0.95, fbm(x * 14, y * 11, z * 14) + knee * 0.35));
    } else if (m === HAND) {
      put(o, C.hand, 0.7 + f * 0.6);
      mix(o, C.raw, smooth(0.4, 0.6, fbm(x * 30, y * 30, z * 30)) * 0.8);
      mix(o, C.old, smooth(0.5, 0.68, fbm(x * 22 + 8, y * 22, z * 22)));
      if (z < -0.385) mix(o, C.old, 0.7);
    } else if (m === SKIN) { put(o, C.skin, 0.55 + f * 0.4); mix(o, C.blood, smooth(0.45, 0.6, fbm(x * 18, y * 6, z * 18))); }
    else put(o, C.shoe, 0.7 + f);
    const k = (0.86 + g * 0.28) * (0.55 + 0.45 * smooth(-1, 0.3, n[1]));
    o[0] *= k; o[1] *= k; o[2] *= k;
  };

  // Head, in its own finer grid. Centre of the skull is about (0, 0.83, -0.17); it faces -z.
  const H = I.head, J = I.jaw, hx = 0, hy = 0.8, hz = -0.17;
  const at = (x, y, z) => [hx + x, hy + y, hz + z];
  const head = [
    ell(H, at(0, 0.055, 0.02), [0.082, 0.095, 0.1], SKIN, 0.03),              // cranium
    ell(H, at(0, -0.005, -0.028), [0.068, 0.085, 0.072], SKIN, 0.04),         // face
    cap(H, at(-0.04, 0.035, -0.082), at(0.04, 0.035, -0.082), 0.02, 0.02, SKIN, 0.03),     // brow
    ...[1, -1].flatMap((s) => [
      cap(H, at(0.052 * s, -0.022, -0.06), at(0.068 * s, -0.008, -0.01), 0.019, 0.016, SKIN, 0.025), // cheekbone
      ell(H, at(0.084 * s, 0.0, 0.018), [0.011, 0.03, 0.019], SKIN, 0.01),    // ear
    ]),
    cap(H, at(0, 0.02, -0.094), at(0, -0.016, -0.107), 0.009, 0.0115, SKIN, 0.018),        // nose
    ell(H, at(0, -0.02, -0.1), [0.0165, 0.009, 0.012], SKIN, 0.012),
    cap(H, at(-0.026, -0.044, -0.085), at(0.026, -0.044, -0.085), 0.014, 0.014, SKIN, 0.014), // upper lip
    cap(H, at(0, -0.07, 0.03), at(0, -0.12, 0.05), 0.052, 0.05, SKIN, 0.04),
    cap(J, at(-0.034, -0.088, -0.058), at(0.034, -0.088, -0.058), 0.024, 0.024, SKIN, 0.02),  // jaw hangs open
    cap(J, at(0.052, -0.05, 0.0), at(0.034, -0.09, -0.055), 0.021, 0.02, SKIN, 0.02),
    cap(J, at(-0.052, -0.05, 0.0), at(-0.034, -0.09, -0.055), 0.021, 0.02, SKIN, 0.02),
    ell(J, at(0, -0.096, -0.076), [0.026, 0.02, 0.018], SKIN, 0.015),
    ...[1, -1].map((s) => cut(ell(H, at(0.034 * s, 0.006, -0.097), [0.0275, 0.0235, 0.036], SOCKET, 0.014))),
    cut(ell(H, at(0, -0.063, -0.09), [0.027, 0.0135, 0.045], MOUTH, 0.008)),
    ...[1, -1].map((s) => ell(H, at(0.033 * s, 0.006, -0.0665), [0.0155, 0.0155, 0.0155], EYE, 0.002)),
    ...[-2, -1, 0, 1, 2].map((i) => ell(H, at(i * 0.0085, -0.0535 + Math.abs(i) * 0.0005, -0.091 + Math.abs(i) * 0.003), [0.0045, 0.0075, 0.004], TOOTH, 0.001)),
    ...[-2, -1, 1, 2].map((i) => ell(J, at(i * 0.0085, -0.0735, -0.083 + Math.abs(i) * 0.003), [0.0045, 0.007, 0.004], TOOTH, 0.001)),
  ];
  const paintHead = (x, y, z, m, n, o) => {
    const lx = x - hx, ly = y - hy, lz = z - hz;
    if (m === EYE) { const r = Math.hypot(Math.abs(lx) - 0.033, ly - 0.006); put(o, C.eye, lx > 0 ? 1.15 : 0.3); mix(o, C.black, smooth(0.0095, 0.015, r) * 0.9); mix(o, C.raw, smooth(0.5, 0.75, fbm(x * 90, y * 90, z * 90)) * 0.5); return; }
    if (m === MOUTH) { put(o, C.black); mix(o, C.blood, 0.4); return; }
    if (m === TOOTH) { put(o, C.tooth); mix(o, C.blood, smooth(0.4, 0.7, noise(x * 120, y * 90, z * 90)) * 0.7); return; }
    const f = fbm(x * 26, y * 26, z * 26);
    put(o, C.skin, 0.78 + f * 0.4);
    mix(o, C.raw, smooth(0.55, 0.75, fbm(x * 34 + 4, y * 34, z * 34)) * 0.35);
    // blood runs down from the scalp and out of the eyes
    const streak = noise(lx * 95 + 3, ly * 9, lz * 40), streak2 = noise(lx * 55 + 9, ly * 5 + 4, lz * 30);
    const front = smooth(0.03, -0.05, lz);
    mix(o, C.blood, smooth(0.6, 0.74, streak + smooth(0.02, 0.14, ly) * 0.18) * 0.9);
    mix(o, C.old, smooth(0.62, 0.72, streak2 + smooth(0.04, 0.15, ly) * 0.12) * 0.85);
    for (const s of [1, -1]) {
      const ex = (lx - 0.034 * s) / 0.034, ey = (ly - 0.006) / 0.03;
      const r = Math.hypot(ex, ey);
      mix(o, C.black, smooth(1.3, 0.72, r + (f - 0.5) * 0.5) * front * 0.98);
      const run = smooth(0.85, 0.2, Math.abs(ex) + (noise(lx * 130, ly * 14, 2) - 0.5) * 0.9) * smooth(0.02, -0.01, ly) * smooth(-0.1, -0.05, ly);
      mix(o, C.old, run * front * 0.92);
    }
    const mr = Math.hypot(lx / 0.04, (ly + 0.066) / 0.03);
    mix(o, C.old, smooth(1.25, 0.6, mr + (f - 0.5) * 0.7) * front * 0.95);
    mix(o, C.blood, smooth(-0.075, -0.12, ly) * smooth(0.35, 0.6, streak) * front);
    if (m === SOCKET) mix(o, C.black, 0.85);
    const k = 0.9 + noise(x * 160, y * 160, z * 160) * 0.2;
    o[0] *= k; o[1] *= k; o[2] *= k;
  };

  const folds = (x, y, z, m) => {
    if (m === JACKET) return (Math.abs(noise(x * 13 + y * 9, y * 15, z * 12) - 0.5) + Math.abs(noise(x * 28, y * 30 + x * 14, z * 24) - 0.5) * 0.45) * 0.036 + (Math.abs(x) < 0.007 && z < 0 ? 0.004 : 0);
    if (m === PANTS) return Math.abs(noise(x * 20, y * 20, z * 15 + x * 8) - 0.5) * 0.034 + noise(x * 45, y * 45, z * 30) * 0.005;
    return noise(x * 70, y * 70, z * 70) * 0.0035;
  };
  const wrinkles = (x, y, z, m) => (m === SKIN ? Math.abs(noise(x * 55, y * 95, z * 55) - 0.5) * 0.006 + noise(x * 170, y * 170, z * 170) * 0.0016 : 0);
  bodyGeo = sculpt({ prims: body, min: [-0.5, -0.02, -0.46], max: [0.5, 0.76, 1.74], res: 0.0145, paint: paintBody, bump: folds, bones: DEFS.length });
  headGeo = sculpt({ prims: head, min: at(-0.115, -0.2, -0.16), max: at(0.115, 0.17, 0.15), res: 0.0052, paint: paintHead, bump: wrinkles, bones: DEFS.length });
  mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.9, 1.9, 1.9), vertexColors: true, roughness: 0.68, metalness: 0 });
  hammerGeo = makeHammer();
}

function makeHammer() {
  const steel = new THREE.MeshStandardMaterial({ color: 0x6a6d70, roughness: 0.42, metalness: 0.85 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.8 });
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.set(rx, 0, rz); g.add(k); };
  add(new THREE.CylinderGeometry(0.013, 0.016, 0.3, 8), wood, 0, 0.06, 0);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 10), steel, 0, 0.215, -0.045, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 10), steel, 0, 0.215, -0.075, Math.PI / 2);
  add(new THREE.BoxGeometry(0.03, 0.034, 0.05), steel, 0, 0.215, 0);
  for (const s of [1, -1]) {
    const c = new THREE.CatmullRomCurve3([[0.005 * s, 0.222, 0.02], [0.008 * s, 0.225, 0.055], [0.014 * s, 0.205, 0.09], [0.017 * s, 0.17, 0.108]].map((p) => new THREE.Vector3(...p)));
    add(new THREE.TubeGeometry(c, 8, 0.0065, 6), steel, 0, 0, 0);
  }
  return g;
}

const V = () => new THREE.Vector3();
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), fwd = V(), right = V(), up = new THREE.Vector3(0, 1, 0);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class MonsterModel {
  constructor() {
    if (!bodyGeo) build();
    const r = rig(DEFS);
    this.b = r.bones;
    this.group = skinned(bodyGeo, mat, r.list);
    const h = new THREE.SkinnedMesh(headGeo, mat);
    h.bind(this.group.skeleton, this.group.bindMatrix);
    h.frustumCulled = false;
    this.group.add(h);
    this.armR = limb(this.b.armR, this.b.foreR, this.b.handR);
    this.armL = limb(this.b.armL, this.b.foreL, this.b.handL);
    const hammer = hammerGeo.clone();
    hammer.position.set(0, -0.03, -0.045);
    hammer.rotation.set(-1.45, 0, 0.5);
    this.b.handR.add(hammer);
    // one eye has gone white, the other is just a wet hole
    for (const [x, r, m] of [[-0.033, 0.0168, new THREE.MeshStandardMaterial({ color: 0xbdb7a6, emissive: 0x2c2c28, roughness: 0.3 })], [0.033, 0.0158, new THREE.MeshStandardMaterial({ color: 0x080404, roughness: 0.12 })]]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m);
      e.position.set(x, 0.806, -0.2374).sub(this.b.head.rest); this.b.head.add(e);
    }
    this.dirs = {
      spine: this.b.hips.rest.clone().sub(this.b.belly.rest).normalize(),
      belly: this.b.belly.rest.clone().sub(this.b.chest.rest).normalize(),
    };
    for (const s of ['R', 'L']) {
      this.dirs['thigh' + s] = this.b['shin' + s].rest.clone().sub(this.b['thigh' + s].rest).normalize();
      this.dirs['shin' + s] = this.b['foot' + s].rest.clone().sub(this.b['shin' + s].rest).normalize();
    }
    this.hands = [{ s: 1, p: V(), from: V(), to: V(), t: 1 }, { s: -1, p: V(), from: V(), to: V(), t: 1 }];
    this.hip = V(); this.legs = [[V(), V()], [V(), V()]];
    this.time = 0; this.lift = 0.44; this.pitch = 0; this.roll = 0; this.head = [0, 0, 0]; this.jaw = 0.1;
    this.raise = 0; this.fresh = true; this.strikeT = 9;
    this.group.visible = false;
  }

  place(x, z, yaw) {
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.hip.set(x, 0.17, z).addScaledVector(fwd, -0.55);
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1;
      l[0].copy(this.hip).addScaledVector(fwd, -0.45).addScaledVector(right, 0.12 * s).setY(0.09);
      l[1].copy(l[0]).addScaledVector(fwd, -0.42).setY(0.075);
    });
    for (const h of this.hands) { h.p.set(x, 0.07, z).addScaledVector(fwd, 0.24).addScaledVector(right, 0.28 * h.s); h.t = 1; h.to.copy(h.p); }
  }

  strike() { this.strikeT = 0; }

  update(dt, x, z, yaw, state, speed) {
    const g = this.group, b = this.b;
    if (this.fresh || Math.hypot(g.position.x - x, g.position.z - z) > 3) { this.place(x, z, yaw); this.fresh = false; }
    this.time += dt;
    this.strikeT += dt;
    const T = this.time;
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));

    // --- hands: planted on the floor until the body has dragged past them
    const hunting = state === 'hunt', striking = this.strikeT < 0.5;
    const rate = THREE.MathUtils.clamp(speed * 2.6, 3.5, 11);
    this.hands.forEach((h, i) => {
      if (h.s > 0 && (state === 'windup' || striking)) { h.t = 1; h.to.copy(h.p); return; }
      if (h.t < 1) {
        h.t = Math.min(1, h.t + dt * rate);
        h.p.lerpVectors(h.from, h.to, h.t).setY(0.07 + Math.sin(h.t * Math.PI) * 0.16);
        return;
      }
      t1.set(x, 0, z).addScaledVector(right, 0.27 * h.s);
      const ahead = t2.copy(h.p).sub(t1).setY(0).dot(fwd), off = t2.distanceTo(t1);
      const other = this.hands[1 - i];
      if ((ahead < 0.02 && other.t >= (hunting ? 0.55 : 1)) || off > 0.75) {
        h.from.copy(h.p); h.t = 0;
        h.to.copy(t1).addScaledVector(fwd, 0.4 + Math.min(0.2, speed * 0.05)).addScaledVector(right, Math.sin(T * 7 + i) * 0.04).setY(0.07);
      }
    });

    // --- chest
    const pull = this.hands[0].t < 1 ? 1 : this.hands[1].t < 1 ? -1 : 0;
    const breathe = Math.sin(T * (hunting ? 9 : 2.6)) * 0.008;
    let lift = 0.42 + breathe, pitch = 0;
    if (state === 'listen') { lift = 0.47 + breathe; pitch = -0.1; }
    if (state === 'feed') { lift = 0.34 + Math.abs(Math.sin(T * 5)) * 0.04; pitch = 0.35; }
    if (state === 'rise') { lift = 0.3 + Math.sin(T * 13) * 0.015; pitch = 0.2; }
    if (state === 'windup') { lift = 0.56; pitch = -0.38; }
    if (state === 'stagger') { lift = 0.27 + Math.sin(T * 11) * 0.02; pitch = 0.3; }
    if (this.strikeT < 0.18) { lift = 0.36; pitch = 0.5; }
    if (hunting) lift += Math.sin(this.hands[0].t * Math.PI) * 0.045 + Math.sin(this.hands[1].t * Math.PI) * 0.045;
    this.lift = damp(this.lift, lift, 14, dt);
    this.pitch = damp(this.pitch, pitch, 13, dt);
    this.roll = damp(this.roll, state === 'stagger' ? Math.sin(T * 7) * 0.45 : pull * Math.min(0.2, 0.05 + speed * 0.045), 12, dt);
    g.position.set(x, 0, z);
    g.rotation.set(0, 0, 0);
    b.chest.position.set(0, this.lift, 0);
    b.chest.quaternion.setFromEuler(eul.set(-this.pitch, yaw, this.roll, 'YXZ'));
    g.updateMatrixWorld(true);

    // --- everything behind the ribs is dead weight on a rope
    const drag = (p, from, len, y) => { t1.copy(p).sub(from).setY(0); const l = t1.length() || 1; t1.multiplyScalar(len / l); p.copy(from).add(t1).setY(y); };
    t4.set(x, 0, z);
    drag(this.hip, t4, 0.52, 0.185);
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1;
      t3.copy(this.hip).sub(t4).normalize();                             // backwards
      t2.copy(this.hip).addScaledVector(t3, 0.1).addScaledVector(t1.set(-t3.z, 0, t3.x), -0.1 * s);
      drag(l[0], t2, 0.42, 0.085 + (i ? 0 : 0.012));
      drag(l[1], l[0], 0.42, 0.072);
      // keep the legs from swinging through each other
      const gap = t1.copy(l[0]).sub(this.legs[1 - i][0]).setY(0), gl = gap.length();
      if (gl < 0.17 && gl > 1e-4) l[0].addScaledVector(gap, ((0.17 - gl) / gl) * 0.5);
    });
    t2.setFromMatrixPosition(b.chest.matrixWorld);
    t1.copy(this.hip).sub(t2).setY((0.2 - this.lift) * 0.6);
    aim(b.belly, this.dirs.spine, t1);
    t2.setFromMatrixPosition(b.belly.matrixWorld);
    b.belly.getWorldQuaternion(qa);
    // hips lie flat, turned the way the legs trail
    t3.copy(this.legs[0][0]).add(this.legs[1][0]).multiplyScalar(0.5).sub(this.hip).setY(0);
    qb.setFromEuler(eul.set(0, Math.atan2(t3.x, t3.z), Math.sin(T * 5) * 0.05 * Math.min(1, speed), 'YXZ'));
    b.hips.quaternion.copy(qa.invert()).multiply(qb);
    b.hips.updateWorldMatrix(false, true);
    ['R', 'L'].forEach((s, i) => {
      const l = this.legs[i];
      aim(b['thigh' + s], this.dirs['thigh' + s], t1.copy(l[0]).sub(t2.setFromMatrixPosition(b['thigh' + s].matrixWorld)));
      b['shin' + s].updateWorldMatrix(false, false);
      aim(b['shin' + s], this.dirs['shin' + s], t1.copy(l[1]).sub(t2.setFromMatrixPosition(b['shin' + s].matrixWorld)));
      b['foot' + s].quaternion.setFromEuler(eul.set(0, i ? -0.5 : 0.9, i ? 0.4 : -0.7));   // feet hang at wrong angles
    });

    // --- arms
    this.raise = damp(this.raise, state === 'windup' ? 1 : 0, this.strikeT < 0.2 ? 40 : 11, dt);
    this.hands.forEach((h) => {
      const l = h.s > 0 ? this.armR : this.armL, hand = h.s > 0 ? b.handR : b.handL;
      t1.copy(h.p);
      if (h.s > 0) {
        t2.set(x, 0.98, z).addScaledVector(right, 0.24).addScaledVector(fwd, -0.02);
        if (this.strikeT < 0.45) t2.set(x, 0.1, z).addScaledVector(fwd, 0.55).addScaledVector(right, 0.12);
        const k = Math.max(this.raise, this.strikeT < 0.45 ? 1 : 0);
        t1.lerp(t2, k);
        if (this.strikeT >= 0.3 && this.strikeT < 0.45) h.p.copy(t2).setY(0.07);
      }
      t3.copy(right).multiplyScalar(h.s * 0.9).addScaledVector(up, 0.35).addScaledVector(fwd, -0.65);
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3);
      hand.parent.getWorldQuaternion(qa).invert();
      const curl = h.t < 1 ? Math.sin(h.t * Math.PI) * 0.9 : 0;
      qb.setFromEuler(eul.set(h.s > 0 ? this.raise * 1.3 - curl * 0.4 : -curl, yaw + h.s * 0.1, 0, 'YXZ'));
      hand.quaternion.copy(qa).multiply(qb);
    });

    // --- head: blind, so it leads with its ears
    const twitch = Math.sin(T * 1.7) * Math.sin(T * 23) > 0.72 ? (Math.random() - 0.5) * 0.5 : 0;
    let hp = 0.02, hy = Math.sin(T * 1.1) * 0.22, hr = Math.sin(T * 0.7) * 0.12, jaw = 0.08 + Math.sin(T * 2.6) * 0.04;
    if (state === 'listen') { hy = Math.sin(T * 1.6) * 0.75; hr = Math.sin(T * 1.6 + 1.2) * 0.5; hp = -0.12; jaw = 0.02; }
    if (hunting) { hy = Math.sin(T * 6) * 0.1; hr = this.roll * -1.2; jaw = 0.34 + Math.sin(T * 17) * 0.07; hp = -0.1; }
    if (state === 'windup' || striking) { hy = 0; hr = 0.25; jaw = 0.5; hp = -0.1; }
    if (state === 'rise') { hy = Math.sin(T * 9) * 0.3; jaw = 0.55; hp = -0.5; }
    if (state === 'stagger') { hy = Math.sin(T * 13) * 0.7; hr = Math.sin(T * 9) * 0.7; hp = 0.35; jaw = 0.6; }
    if (state === 'feed') { hy = Math.sin(T * 8) * 0.3; hp = 0.5; jaw = 0.2 + Math.sin(T * 14) * 0.2; }
    this.head[0] = damp(this.head[0], hp + this.pitch * 0.7, 10, dt);
    this.head[1] = damp(this.head[1], hy + twitch, 9, dt);
    this.head[2] = damp(this.head[2], hr + twitch * 0.6, 9, dt);
    this.jaw = damp(this.jaw, jaw, 16, dt);
    b.neck.quaternion.setFromEuler(eul.set(this.head[0] * 0.4, this.head[1] * 0.35, this.head[2] * 0.3, 'YXZ'));
    b.head.quaternion.setFromEuler(eul.set(this.head[0] * 0.6, this.head[1] * 0.65, this.head[2] * 0.7, 'YXZ'));
    b.jaw.quaternion.setFromEuler(eul.set(-this.jaw * 0.55, 0, 0));
  }
}

export function warmMonster() { if (!bodyGeo) build(); return { body: bodyGeo, head: headGeo }; }
