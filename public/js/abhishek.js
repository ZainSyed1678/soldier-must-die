// Abhishek: an enormous dead man in a torn office shirt, after the reference drawing. There are several of him.
import * as THREE from 'three';
import { cap, ell, box, cut, within, sculpt, tubes, rig, skinned, reach, limb, fbm, noise, smooth } from './sculpt.js';

const JAWS = [[0, 1.524, -0.17], [0.082, 0.064, 0.1]], HOLE = [[0.15, 1.08, -0.33], [0.058, 0.056, 0.075]];
const SKIN = 1, SHIRT = 2, CLOTH = 3, BELT = 4, SHOE = 5, HAIR = 6, MOUTH = 7, WOUND = 8, BUCKLE = 9;
export const DEFS = [
  ['hips', null, [0, 0.82, 0]], ['spine', 'hips', [0, 0.96, 0]], ['chest', 'spine', [0, 1.2, 0]], ['neck', 'chest', [0, 1.38, 0]], ['head', 'neck', [0, 1.5, 0]], ['jaw', 'head', [0, 1.52, -0.02]],
  ...['R', 'L'].flatMap((n, i) => {
    const s = i ? -1 : 1;
    return [
      ['arm' + n, 'chest', [0.29 * s, 1.32, 0]], ['fore' + n, 'arm' + n, [0.43 * s, 1.07, 0.02]], ['hand' + n, 'fore' + n, [0.47 * s, 0.81, -0.04]],
      ['thigh' + n, 'hips', [0.14 * s, 0.77, 0]], ['shin' + n, 'thigh' + n, [0.165 * s, 0.44, -0.015]], ['foot' + n, 'shin' + n, [0.17 * s, 0.1, 0.02]],
    ];
  }),
];
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const C = {
  skin: lin('#7b826a'), pale: lin('#a2a48c'), rot: lin('#474f3e'), shirt: lin('#a6a89c'), dirt: lin('#57584a'), cloth: lin('#4a4d2c'), dark: lin('#25271a'), belt: lin('#3a2413'), shoe: lin('#1d1512'),
  hair: lin('#22170f'), blood: lin('#7d0f0b'), dry: lin('#3d0a07'), gum: lin('#5c0d0c'), gold: lin('#b5701c'), tooth: lin('#c08a35'),
};
const mix = (o, a, t) => { o[0] += (a[0] - o[0]) * t; o[1] += (a[1] - o[1]) * t; o[2] += (a[2] - o[2]) * t; };
const set = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; };

let made = null;
function build() {
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i])), both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
  const body = [
    ell(I.hips, [0, 0.79, 0.01], [0.29, 0.15, 0.235], CLOTH, 0.04),
    ell(I.spine, [0, 1.02, -0.045], [0.35, 0.26, 0.3], SHIRT, 0.03),                    // the belly hangs over the belt
    ell(I.spine, [0, 0.95, -0.09], [0.29, 0.13, 0.27], SHIRT, 0.04),
    ell(I.chest, [0, 1.24, 0.0], [0.3, 0.18, 0.21], SHIRT, 0.07),
    cap(I.chest, [-0.24, 1.33, 0.01], [0.24, 1.33, 0.01], 0.105, 0.105, SHIRT, 0.05),
    cap(I.hips, [-0.17, 0.845, 0.0], [0.17, 0.845, 0.0], 0.16, 0.16, CLOTH, 0.02),
    ...[-0.09, 0, 0.09].map((x) => ell(I.hips, [x, 0.845, -0.02], [0.21, 0.032, 0.265], BELT, 0.02)),
    box(I.hips, [0.02, 0.84, -0.292], [0.042, 0.03, 0.016], 0.01, BUCKLE, 0.004),
    cap(I.neck, [0, 1.34, 0.01], [0, 1.385, 0.035], 0.16, 0.135, SKIN, 0.05),
    cap(I.chest, [0.03, 1.4, -0.165], [0.15, 1.45, -0.07], 0.022, 0.03, SHIRT, 0.008), cap(I.chest, [-0.05, 1.38, -0.175], [-0.15, 1.45, -0.07], 0.022, 0.03, SHIRT, 0.008),   // open collar
    cap(I.chest, [-0.14, 1.455, 0.07], [0.14, 1.455, 0.07], 0.035, 0.035, SHIRT, 0.03),
    cut(ell(I.spine, ...HOLE, WOUND, 0.012)),
    ...both((s, n) => [
      ell(I['arm' + n], [0.285 * s, 1.32, 0.005], [0.12, 0.115, 0.125], SHIRT, 0.05),
      cap(I['arm' + n], [0.3 * s, 1.29, 0.005], [0.405 * s, 1.13, 0.015], 0.115, 0.118, SHIRT, 0.03),    // short sleeves, wide and stiff with dirt
      cap(I['arm' + n], [0.37 * s, 1.18, 0.01], [0.43 * s, 1.06, 0.02], 0.085, 0.075, SKIN, 0.01),
      cap(I['fore' + n], [0.43 * s, 1.06, 0.02], [0.465 * s, 0.85, -0.03], 0.08, 0.06, SKIN, 0.03),
      ell(I['hand' + n], [0.473 * s, 0.775, -0.045], [0.045, 0.062, 0.058], SKIN, 0.02),
      ...[-0.075, -0.045, -0.015, 0.012].map((z, i) => cap(I['hand' + n], [0.476 * s, 0.745, z], [(0.478 + i * 0.004) * s, 0.665 + i * 0.008, z * 1.5 + 0.008], 0.0185, 0.0165, SKIN, 0.006)),
      cap(I['hand' + n], [0.455 * s, 0.79, -0.085], [0.425 * s, 0.735, -0.115], 0.02, 0.018, SKIN, 0.008),
      cap(I['thigh' + n], [0.145 * s, 0.76, 0.005], [0.165 * s, 0.45, -0.01], 0.155, 0.128, CLOTH, 0.04),
      cap(I['shin' + n], [0.165 * s, 0.44, -0.01], [0.17 * s, 0.19, 0.015], 0.126, 0.128, CLOTH, 0.03),   // ragged at the bottom
      cap(I['shin' + n], [0.17 * s, 0.2, 0.02], [0.17 * s, 0.1, 0.02], 0.062, 0.06, SKIN, 0.01),
      cap(I['foot' + n], [0.17 * s, 0.065, 0.05], [0.185 * s, 0.055, -0.15], 0.068, 0.062, SHOE, 0.02),
      box(I['foot' + n], [0.178 * s, 0.014, -0.05], [0.07, 0.014, 0.16], 0.012, SHOE, 0.006),
    ]),
  ];
  const folds = (x, y, z) => Math.abs(noise(x * 10 + y * 5, y * 16, z * 10) - 0.5);
  const flesh = (x, y, z, o) => {
    const f = fbm(x * 13, y * 13, z * 13), g = noise(x * 70, y * 70, z * 70);
    set(o, C.skin, 0.8 + g * 0.4); mix(o, C.pale, smooth(0.5, 0.7, f) * 0.6); mix(o, C.rot, smooth(0.45, 0.28, f) * 0.75);
    mix(o, C.rot, smooth(0.1, 0.02, Math.abs(noise(x * 24, y * 24, z * 24) - 0.5)) * 0.35);
  };
  const paint = (x, y, z, m, n, o) => {
    const f = fbm(x * 8, y * 8, z * 8), g = noise(x * 85, y * 85, z * 85), front = z < -0.02;
    if (within(...HOLE, x, y, z) < 1.04) m = WOUND;
    if (m === SKIN) {
      flesh(x, y, z, o);
      if (x < -0.4 && y < 0.82) mix(o, C.blood, smooth(0.8, 0.7, y + (g - 0.5) * 0.09) * 0.85);                     // what it had for dinner
      return;
    }
    if (m === SHIRT) {
      set(o, C.shirt, 0.82 + g * 0.3); mix(o, C.dirt, smooth(0.4, 0.62, f) * 0.85 + smooth(1.02, 0.84, y) * 0.45);
      mix(o, C.dirt, smooth(0.09, 0.0, folds(x, y, z)) * 0.55);
      if (front) {
        const run = Math.abs(x - 0.03 + (noise(3, y * 9, 1) - 0.5) * 0.12), low = 1.02 + noise(x * 22, 5, 2) * 0.22;
        mix(o, C.blood, smooth(0.15, 0.05, run + (f - 0.5) * 0.14) * smooth(low - 0.08, low + 0.1, y) * 0.95);
        const d = Math.hypot(x - 0.15, y - 1.08); mix(o, C.dry, smooth(0.1, 0.06, d + (g - 0.5) * 0.03) * 0.9);
        mix(o, C.blood, smooth(0.03, 0.012, Math.abs(x - 0.15 + (noise(y * 20, 2, 2) - 0.5) * 0.04)) * smooth(0.86, 0.94, y) * smooth(1.08, 1.04, y) * 0.8);
        if (Math.abs(x + 0.012) < 0.0045 && y < 1.36) mix(o, C.dark, 0.6);                                           // where it buttons
        for (const b of [0.93, 1.04, 1.15, 1.26]) if (Math.hypot(x + 0.012, y - b) < 0.012) set(o, C.pale, 0.9);
      }
      return;
    }
    if (m === CLOTH) { set(o, C.cloth, 0.75 + g * 0.45); mix(o, C.dark, smooth(0.45, 0.7, f) * 0.7 + smooth(0.08, 0.0, folds(x, y, z)) * 0.4); mix(o, C.dark, smooth(0.22, 0.08, y + (noise(x * 40, 1, z * 40) - 0.5) * 0.12)); return; }
    if (m === WOUND) { set(o, C.dry, 0.6 + g); mix(o, C.blood, smooth(0.5, 0.8, g) * 0.6); return; }
    if (m === BUCKLE) { set(o, C.gold, 0.9 + g * 0.5); return; }
    set(o, m === BELT ? C.belt : C.shoe, 0.7 + g * 0.6);
  };
  const bodyGeo = sculpt({
    prims: body, min: [-0.58, -0.01, -0.42], max: [0.58, 1.6, 0.3], res: 0.021, bones: DEFS.length, paint,
    bump: (x, y, z, m) => (m === SHIRT || m === CLOTH ? folds(x, y, z) * 0.05 : m === SKIN ? noise(x * 34, y * 34, z * 34) * 0.011 : 0),
  });

  const head = [
    cap(I.neck, [0, 1.4, 0], [0, 1.5, -0.015], 0.158, 0.155, SKIN, 0.04),
    ell(I.head, [0, 1.655, 0.0], [0.128, 0.135, 0.135], SKIN, 0.04),
    ell(I.head, [0, 1.565, -0.03], [0.152, 0.09, 0.14], SKIN, 0.05),                     // cheeks
    ell(I.jaw, [0, 1.462, -0.055], [0.155, 0.068, 0.128], SKIN, 0.03),                   // and more chin than neck
    cap(I.jaw, [-0.05, 1.45, -0.165], [0.05, 1.45, -0.165], 0.034, 0.034, SKIN, 0.03),
    cap(I.head, [-0.075, 1.722, -0.118], [0.075, 1.716, -0.118], 0.023, 0.026, SKIN, 0.02),
    ell(I.head, [0, 1.645, -0.158], [0.032, 0.028, 0.035], SKIN, 0.018), ell(I.head, [0.026, 1.638, -0.146], [0.018, 0.016, 0.02], SKIN, 0.01), ell(I.head, [-0.026, 1.638, -0.146], [0.018, 0.016, 0.02], SKIN, 0.01),
    cap(I.head, [-0.062, 1.592, -0.142], [0.062, 1.592, -0.142], 0.02, 0.02, SKIN, 0.015),
    cut(ell(I.head, ...JAWS, MOUTH, 0.012)),
    ell(I.jaw, [0.004, 1.49, -0.125], [0.034, 0.014, 0.05], MOUTH, 0.01),
    ...both((s) => [ell(I.head, [0.138 * s, 1.625, 0.02], [0.02, 0.042, 0.03], SKIN, 0.01), cut(ell(I.head, [0.053 * s, 1.682, -0.135], [0.033, 0.031, 0.026], SKIN, 0.01))]),
    ell(I.head, [0.006, 1.742, 0.018], [0.13, 0.066, 0.132], HAIR, 0.008), ell(I.head, [0.03, 1.775, -0.05], [0.085, 0.034, 0.07], HAIR, 0.015),
  ];
  const headGeo = sculpt({
    prims: head, min: [-0.19, 1.37, -0.22], max: [0.19, 1.84, 0.18], res: 0.0102, bones: DEFS.length,
    bump: (x, y, z, m) => (m === HAIR ? Math.abs(noise(x * 60, y * 20, z * 22) - 0.5) * 0.03 : noise(x * 46, y * 46, z * 46) * 0.009),
    paint: (x, y, z, m, n, o) => {
      const g = noise(x * 85, y * 85, z * 85);
      if (m === HAIR) { set(o, C.hair, 0.5 + g * 1.2); return; }
      if (m === MOUTH || within(...JAWS, x, y, z) < 1.03) { set(o, C.gum, (0.4 + g * 0.9) * smooth(-0.07, -0.17, z)); return; }
      flesh(x, y, z, o);
      mix(o, C.blood, smooth(1.55, 1.48, y) * smooth(0.1, 0.03, Math.abs(x - 0.01) + (g - 0.5) * 0.06) * smooth(-0.1, -0.15, z) * 0.95);
      mix(o, C.rot, smooth(0.052, 0.036, Math.min(Math.hypot(x - 0.053, y - 1.682), Math.hypot(x + 0.053, y - 1.682))) * (z < -0.09 ? 0.8 : 0));   // bags under the eyes, and over them
    },
  });
  // Teeth from the head's joint up and the jaw's down: few, crooked, orange.
  const set1 = (up) => tubes([-0.045, -0.02, 0.006, 0.03, 0.05].map((x, i) => { const y = up ? 0.086 : -0.043, d = up ? -1 : 1, l = 0.024 + 0.012 * noise(i * 2.7, up ? 3 : 8, 1), z = -0.19 + Math.abs(x) * 0.55; return [[x, y, z, 0.0105], [x + 0.002, y + d * l * 0.6, z - 0.004, 0.0098], [x + (i % 2 ? 0.004 : -0.003), y + d * l, z - 0.002, 0.005]]; }), 6, (k, d, o) => { set(o, C.tooth, 0.7 + k * 0.5); mix(o, C.gum, smooth(0.4, 0, k) * 0.7); });
  made = {
    bodyGeo, headGeo, upper: set1(true), lower: set1(false),
    mat: new THREE.MeshStandardMaterial({ color: new THREE.Color(1.6, 1.6, 1.6), vertexColors: true, roughness: 0.72 }),
    eye: new THREE.SphereGeometry(0.031, 16, 12), pupil: new THREE.SphereGeometry(0.0105, 10, 8),
    white: new THREE.MeshStandardMaterial({ color: 0xe0dba0, roughness: 0.25 }), black: new THREE.MeshStandardMaterial({ color: 0x120d06, roughness: 0.3 }),
  };
}
export function warmAbhishek() { if (!made) build(); }

const V = () => new THREE.Vector3();
const t1 = V(), t2 = V(), t3 = V(), fwd = V(), right = V();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// Lean forward, and where the hands go: [out to the side, up, forward]
const POSE = {
  wander: { lean: 0.08, hand: [0.46, 0.82, 0.12] }, chase: { lean: 0.2, hand: [0.24, 1.26, 0.56] }, windup: { lean: -0.22, hand: [0.32, 1.78, 0.26] }, recover: { lean: 0.42, hand: [0.2, 0.84, 0.58] },
  reel: { lean: -0.42, hand: [0.66, 1.3, 0.1] }, dead: { lean: 0, hand: [0.7, 1.12, -0.02] }, rise: { lean: 0.5, hand: [0.4, 0.75, 0.4] },
};
const DOWN = 0.75, UP = 2.0;                        // seconds to fall over, and to get up again

export class AbhishekModel {
  constructor(i) {
    warmAbhishek();
    const r = rig(DEFS), b = this.b = r.bones, m = made;
    this.group = new THREE.Group(); this.mesh = skinned(m.bodyGeo, m.mat, r.list); this.group.add(this.mesh);
    const h = new THREE.SkinnedMesh(m.headGeo, m.mat); h.bind(this.mesh.skeleton, this.mesh.bindMatrix); h.frustumCulled = false; this.mesh.add(h);
    b.head.add(new THREE.Mesh(m.upper, m.mat)); b.jaw.add(new THREE.Mesh(m.lower, m.mat));
    for (const [s, dx, dy] of [[1, 0.3, 0.35], [-1, -0.42, -0.3]]) {                    // each eye looks somewhere of its own
      const e = new THREE.Mesh(m.eye, m.white), p = new THREE.Mesh(m.pupil, m.black); e.position.set(0.053 * s, 0.182, -0.126);
      p.position.set(dx, dy, -1).normalize().multiplyScalar(0.0245); e.add(p); b.head.add(e);
    }
    this.arms = [limb(b.armR, b.foreR, b.handR), limb(b.armL, b.foreL, b.handL)]; this.legs = [limb(b.thighR, b.shinR, b.footR), limb(b.thighL, b.shinL, b.footL)];
    this.time = i * 2.3; this.phase = i * 0.37 % 1; this.move = 0; this.p = { lean: 0, hand: [0.46, 0.82, 0.12] }; this.fall = 0; this.foot = 0; this.slash = 9; this.jaw = 0.2; this.fresh = true;
    this.onStep = null; this.group.visible = false;
  }

  strike() { this.slash = 0; }

  update(dt, x, z, yaw, state, speed) {
    const { b, p, group: g } = this, want = POSE[state] || POSE.wander, T = this.time += dt;
    this.slash += dt;
    this.fall = this.fresh ? (state === 'dead' ? 1 : 0) : THREE.MathUtils.clamp(this.fall + (state === 'dead' ? dt / DOWN : -dt / UP), 0, 1); this.fresh = false;
    const k = state === 'dead' || state === 'rise' ? 4 : 8;
    p.lean = damp(p.lean, want.lean, k, dt); for (let i = 0; i < 3; i++) p.hand[i] = damp(p.hand[i], want.hand[i], k, dt);
    this.move = damp(this.move, Math.min(1, speed / 0.8), 8, dt); this.phase = (this.phase + (speed * dt) / 1.15) % 1;
    const beat = Math.floor(this.phase * 2); if (beat !== this.foot) { this.foot = beat; if (this.onStep && speed > 0.3) this.onStep(x, z, speed); }

    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const ph = this.phase * Math.PI * 2, roll = Math.sin(ph) * 0.13 * this.move, bob = Math.abs(Math.cos(ph)) * 0.03 * this.move, f = this.fall, down = f * f * (3 - 2 * f), hit = this.slash < 0.4 ? Math.sin(Math.min(1, this.slash / 0.14) * Math.PI / 2) * (1 - this.slash / 0.4) : 0;
    // Down flat on its back, and up again the same way it went.
    g.position.set(x, down * 0.2, z).addScaledVector(fwd, down * 0.7);
    g.quaternion.setFromAxisAngle(t1.copy(right), down * 1.5);
    const lean = p.lean + hit * 0.5, sag = Math.sin(Math.min(1, f * 1.4) * Math.PI) * 0.2;
    b.hips.position.set(0, 0.82 - 0.03 * this.move + bob - sag, 0);
    b.hips.quaternion.setFromEuler(eul.set(0, yaw + roll * 0.5, roll, 'YXZ'));
    b.spine.quaternion.setFromEuler(eul.set(-lean * 0.5 + Math.sin(T * 1.6) * 0.015, 0, -roll * 0.6, 'YXZ'));
    b.chest.quaternion.setFromEuler(eul.set(-lean * 0.5, -roll * 0.6, -roll * 0.9, 'YXZ'));
    const calm = 1 - down;
    b.neck.quaternion.setFromEuler(eul.set(lean * 0.4, 0, (0.14 + Math.sin(T * 0.9) * 0.1) * calm, 'YXZ'));
    b.head.quaternion.setFromEuler(eul.set(lean * 0.3, Math.sin(T * 0.6) * 0.3 * calm, (0.1 + Math.sin(T * 1.3) * 0.08) * calm + (state === 'reel' ? Math.sin(T * 24) * 0.15 : 0), 'YXZ'));
    this.jaw = damp(this.jaw, state === 'chase' ? 0.3 + Math.sin(T * 5) * 0.12 : state === 'windup' ? 0.55 : state === 'dead' ? 0.4 : 0.1 + Math.sin(T * 2.1) * 0.08, 10, dt);
    b.jaw.quaternion.setFromEuler(eul.set(-this.jaw * 0.5, 0, 0));
    g.updateMatrixWorld(true);

    const put = (v, side, up, ahead) => g.localToWorld(v.set(0, up, 0).addScaledVector(right, side).addScaledVector(fwd, ahead));
    const pole = (v, side, up, ahead) => v.set(0, up, 0).addScaledVector(right, side).addScaledVector(fwd, ahead).applyQuaternion(g.quaternion);
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1, q = (this.phase + (i ? 0.5 : 0)) % 1; let along, lift = 0;
      if (q < 0.6) along = 0.5 - q / 0.6; else { const m = (q - 0.6) / 0.4; along = -0.5 + m * m * (3 - 2 * m); lift = Math.sin(m * Math.PI) * 0.07 * this.move; }
      put(t1, 0.18 * s, 0.1 + lift, along * 0.46 * this.move + (1 - this.move) * 0.05 * s);
      l.up.updateWorldMatrix(false, true); reach(l, t1, pole(t3, 0.4 * s, 0, 1));
      const foot = i ? b.footL : b.footR; foot.parent.getWorldQuaternion(qa).invert(); foot.quaternion.copy(qa).multiply(g.quaternion).multiply(qb.setFromEuler(eul.set(-lift * 3, yaw - 0.18 * s, 0, 'YXZ')));
    });
    this.arms.forEach((l, i) => {
      const s = i ? -1 : 1, sw = Math.sin(ph + (i ? 0 : Math.PI)) * 0.1 * this.move, grab = state === 'chase' ? Math.sin(T * 3.1 + i * 2) * 0.07 : 0;
      put(t1, p.hand[0] * s, p.hand[1] + grab, p.hand[2] + sw);
      if (this.slash < 0.35) t1.lerp(put(t2, 0.12 * s, 0.98, 0.72), Math.min(1, this.slash / 0.1));
      l.up.updateWorldMatrix(false, true); reach(l, t1, pole(t3, 0.9 * s, -0.5, -0.4));
      (i ? b.handL : b.handR).quaternion.setFromEuler(eul.set(state === 'chase' || state === 'windup' ? -0.5 : 0.15, 0, 0.1 * s));
    });
  }
}
