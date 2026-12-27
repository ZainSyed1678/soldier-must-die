// Hod's body, after the reference drawing: a pale starved giant on black spikes, with a mouth for a face
// and a white light burning inside it. Sculpted, painted and animated in code like everyone else.
import * as THREE from 'three';
import { cap, ell, cut, sculpt, rig, skinned, reach, limb, fbm, noise, smooth } from './sculpt.js';
import { bake } from './soldier.js';
import { softGlowTexture } from './textures.js';

const SKIN = 1, MOUTH = 2;
const DEFS = [
  ['hips', null, [0, 1.2, 0]],
  ['spine', 'hips', [0, 1.32, 0]],
  ['chest', 'spine', [0, 1.58, 0]],
  ['neck', 'chest', [0, 1.9, -0.01]],
  ['head', 'neck', [0, 2.02, -0.04]],
  ['jaw', 'head', [0, 2.08, -0.01]],
  ...['R', 'L'].flatMap((n, i) => {
    const s = i ? -1 : 1;
    return [
      ['arm' + n, 'chest', [0.205 * s, 1.85, 0]], ['fore' + n, 'arm' + n, [0.3 * s, 1.4, 0.02]], ['hand' + n, 'fore' + n, [0.36 * s, 0.94, -0.02]],
      ['thigh' + n, 'hips', [0.1 * s, 1.17, 0]], ['shin' + n, 'thigh' + n, [0.15 * s, 0.7, -0.03]], ['foot' + n, 'shin' + n, [0.16 * s, 0.3, 0.02]],
    ];
  }),
];
const TALL = 1.2;                                   // everything below is modelled at a man's size, then grown
const HEAD = [0, 2.14, -0.07];                      // middle of the skull; it faces -z
const ORB = [0, -0.012, -0.082];                    // the light, from there

let bodyGeo = null, headGeo = null, mat = null, black = null, bone = null, claw = null, blade = null, glow = null;

function build() {
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i]));
  const both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
  const body = [
    ell(I.hips, [0, 1.2, 0], [0.105, 0.07, 0.07], SKIN, 0.03),
    cap(I.hips, [0, 1.18, -0.01], [0, 1.09, -0.005], 0.05, 0.03, SKIN, 0.03),
    cap(I.spine, [0, 1.24, 0.012], [0, 1.5, 0.02], 0.062, 0.078, SKIN, 0.05),
    ell(I.chest, [0, 1.7, 0.0], [0.155, 0.19, 0.105], SKIN, 0.05),
    cap(I.chest, [-0.17, 1.87, 0.005], [0.17, 1.87, 0.005], 0.04, 0.04, SKIN, 0.05),
    cap(I.neck, [0, 1.88, 0], [0, 2.05, -0.045], 0.046, 0.04, SKIN, 0.04),
    ...both((s, n) => [
      cap(I.hips, [0.05 * s, 1.18, -0.045], [0.13 * s, 1.275, -0.02], 0.022, 0.03, SKIN, 0.02),       // hip bones standing out
      ell(I.chest, [0.075 * s, 1.77, -0.075], [0.07, 0.045, 0.035], SKIN, 0.03),
      cap(I.neck, [0.05 * s, 1.88, -0.02], [0.028 * s, 2.06, -0.03], 0.013, 0.013, SKIN, 0.015),       // tendons
      ell(I['arm' + n], [0.207 * s, 1.85, 0], [0.056, 0.058, 0.056], SKIN, 0.03),
      cap(I['arm' + n], [0.21 * s, 1.83, 0], [0.3 * s, 1.41, 0.02], 0.04, 0.026, SKIN, 0.03),
      ell(I['fore' + n], [0.302 * s, 1.395, 0.025], [0.037, 0.045, 0.038], SKIN, 0.02),
      cap(I['fore' + n], [0.303 * s, 1.37, 0.02], [0.335 * s, 1.14, 0.0], 0.034, 0.028, SKIN, 0.02),
      cap(I['fore' + n], [0.335 * s, 1.14, 0.0], [0.36 * s, 0.94, -0.02], 0.026, 0.017, SKIN, 0.02),
      ell(I['hand' + n], [0.363 * s, 0.915, -0.022], [0.034, 0.045, 0.022], SKIN, 0.015),
      cap(I['thigh' + n], [0.1 * s, 1.15, 0], [0.145 * s, 0.74, -0.025], 0.058, 0.034, SKIN, 0.03),
      ell(I['shin' + n], [0.15 * s, 0.705, -0.04], [0.045, 0.055, 0.045], SKIN, 0.02),
      cap(I['shin' + n], [0.15 * s, 0.68, -0.02], [0.156 * s, 0.46, 0.012], 0.04, 0.03, SKIN, 0.02),
      cap(I['shin' + n], [0.156 * s, 0.46, 0.012], [0.16 * s, 0.28, 0.02], 0.027, 0.02, SKIN, 0.02),
    ]),
  ];
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const C = { skin: lin('#b9ced1'), cold: lin('#7f9da6'), raw: lin('#84261d'), old: lin('#34100d'), black: lin('#08090b'), gum: lin('#571310') };
  const mix = (o, a, t) => { o[0] += (a[0] - o[0]) * t; o[1] += (a[1] - o[1]) * t; o[2] += (a[2] - o[2]) * t; };
  const ribs = (x, y) => Math.sin(y * 92 + Math.abs(x) * 11) * smooth(1.52, 1.58, y) * smooth(1.8, 1.74, y) * smooth(0.012, 0.05, Math.abs(x));
  const abs = (x, y) => (Math.abs(x) < 0.008 ? -1 : Math.sin(y * 68)) * smooth(1.27, 1.32, y) * smooth(1.55, 1.5, y) * smooth(0.075, 0.05, Math.abs(x));

  const paint = (x, y, z, m, n, o) => {
    const f = fbm(x * 16, y * 9, z * 16), g = noise(x * 90, y * 90, z * 90);
    o[0] = C.skin[0]; o[1] = C.skin[1]; o[2] = C.skin[2];
    mix(o, C.cold, smooth(0.42, 0.7, f) * 0.6);
    // red wherever the drawing puts its shadows: undersides, armpits, between the ribs, along the muscles
    const string = Math.abs(noise(x * 38 + 4, y * 7, z * 38) - 0.5);
    mix(o, C.raw, smooth(0.25, -0.75, n[1]) * 0.75);
    mix(o, C.raw, smooth(0.07, 0.015, string) * 0.75);
    if (z < 0.03) { mix(o, C.raw, smooth(-0.1, -0.9, ribs(x, y)) * 0.85); mix(o, C.raw, smooth(-0.2, -0.95, abs(x, y)) * 0.8); }
    mix(o, C.old, smooth(0.62, 0.78, fbm(x * 21 + 7, y * 12, z * 21)) * 0.6);
    if (Math.abs(x) > 0.25) mix(o, C.black, smooth(1.12, 0.98, y + (f - 0.5) * 0.12)); else mix(o, C.black, smooth(0.5, 0.36, y + (f - 0.5) * 0.12));
    const k = 0.86 + g * 0.24;
    o[0] *= k; o[1] *= k; o[2] *= k;
  };
  const bump = (x, y, z) => ribs(x, y) * 0.0035 * smooth(0.06, -0.02, z) + abs(x, y) * 0.0025 * smooth(0.03, -0.03, z) + noise(x * 34, y * 9, z * 34) * 0.012;

  const at = (x, y, z) => [HEAD[0] + x, HEAD[1] + y, HEAD[2] + z];
  const head = [
    ell(I.head, at(0, 0.02, 0.012), [0.112, 0.15, 0.135], SKIN, 0.03),
    ell(I.head, at(0, 0.03, -0.03), [0.1, 0.13, 0.115], SKIN, 0.03),
    cap(I.neck, at(0, -0.09, 0.03), at(0, -0.2, 0.05), 0.046, 0.044, SKIN, 0.04),
    cap(I.jaw, at(-0.068, -0.075, -0.045), at(-0.03, -0.142, -0.08), 0.027, 0.025, SKIN, 0.03),
    cap(I.jaw, at(0.068, -0.075, -0.045), at(0.03, -0.142, -0.08), 0.027, 0.025, SKIN, 0.03),
    cap(I.jaw, at(-0.03, -0.145, -0.08), at(0.03, -0.145, -0.08), 0.026, 0.026, SKIN, 0.03),
    cut(ell(I.head, at(0, -0.018, -0.128), [0.074, 0.112, 0.105], MOUTH, 0.012)),
  ];
  const paintHead = (x, y, z, m, n, o) => {
    if (m === MOUTH) { const k = 0.6 + noise(x * 60, y * 60, z * 60) * 0.8; for (let i = 0; i < 3; i++) o[i] = C.gum[i] * k; mix(o, C.old, smooth(-0.1, -0.06, z - HEAD[2]) * 0.8); return; }
    paint(x, y, z, m, n, o);
    const lx = x - HEAD[0], ly = y - HEAD[1] + 0.018, rim = Math.hypot(lx / 0.074, ly / 0.112);
    if (z < HEAD[2] - 0.02) mix(o, C.raw, smooth(1.4, 1.02, rim + (noise(x * 70, y * 70, 3) - 0.5) * 0.3) * 0.9);
  };
  bodyGeo = sculpt({ prims: body, min: [-0.44, 0.24, -0.16], max: [0.44, 2.1, 0.14], res: 0.0125, paint, bump, bones: DEFS.length });
  headGeo = sculpt({ prims: head, min: at(-0.15, -0.24, -0.2), max: at(0.15, 0.2, 0.18), res: 0.0062, paint: paintHead, bump: (x, y, z, m) => noise(x * 60, y * 60, z * 60) * (m === MOUTH ? 0.006 : 0.0022), bones: DEFS.length });
  mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.6, 1.6, 1.6), vertexColors: true, roughness: 0.5, metalness: 0 });
  black = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.34, metalness: 0.25 });
  bone = new THREE.MeshStandardMaterial({ color: 0xc9c2a4, roughness: 0.4 });

  // Fingers: one thin joint, then a long hooked point.
  const g = new THREE.Group(), add = (geo, x, y, z, rx, rz) => { const k = new THREE.Mesh(geo, black); k.position.set(x, y, z); k.rotation.set(rx, 0, rz); g.add(k); };
  [[-0.03, 0.17, 0.26, -0.2], [-0.01, 0.19, 0.3, -0.06], [0.012, 0.18, 0.28, 0.08], [0.032, 0.14, 0.22, 0.24]].forEach(([x, a, b, r]) => {
    add(new THREE.CylinderGeometry(0.011, 0.0085, a, 6).translate(0, -a / 2, 0), x, -0.05, 0, 0.16, r);
    const ex = x + Math.sin(r) * a, ey = -0.05 - Math.cos(r) * a * Math.cos(0.16);
    add(new THREE.ConeGeometry(0.0095, b, 6).rotateX(Math.PI).translate(0, -b / 2, 0), ex, ey, -Math.sin(0.16) * a, -0.28, r * 0.6);
  });
  claw = bake(g);
  blade = new THREE.ConeGeometry(0.021, 0.34, 7).rotateX(Math.PI).translate(0, -0.15, 0);
  glow = softGlowTexture();
}
export function warmHod() { if (!bodyGeo) build(); }

// Two rings of teeth around the hole, leaning in. Above the middle they belong to the skull, below it to the jaw.
function teeth(upper) {
  const g = new THREE.Group();
  for (const [n, rx, ry, len, dz] of [[26, 0.074, 0.112, 0.036, 0], [18, 0.064, 0.1, 0.026, 0.026]]) for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    if (c > -0.1 !== upper) continue;
    const x = s * rx, y = -0.018 + c * ry, z = -0.13 * Math.sqrt(Math.max(0.12, 1 - (x / 0.112) ** 2 - ((y - 0.02) / 0.165) ** 2)) - 0.004 + dz;
    const l = len * (0.75 + 0.5 * noise(i * 3.7, n, 1)), t = new THREE.Mesh(new THREE.ConeGeometry(0.0062, l, 5).translate(0, l * 0.4, 0), bone);
    t.position.set(x, y, z); t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-s * 0.9, -c, -0.38).normalize()); g.add(t);
  }
  return bake(g);
}

const V = () => new THREE.Vector3();
const t1 = V(), t3 = V(), fwd = V(), right = V();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// hip height, lean, and where the hands go: [out to the side, up, forward]
const POSE = {
  roam: { hip: 1.03, lean: 0.42, hand: [0.4, 0.86, 0.36] },
  hunt: { hip: 0.98, lean: 0.6, hand: [0.36, 1.2, 0.98] },
  windup: { hip: 1.06, lean: 0.25, hand: [0.45, 1.0, 0.7] },
  recover: { hip: 0.94, lean: 0.72, hand: [0.34, 0.62, 0.7] },
  eat: { hip: 0.56, lean: 1.3, hand: [0.22, 0.42, 0.78] },
  rise: { hip: 0.6, lean: 1.15, hand: [0.62, 0.42, 0.5] },
  scare: { hip: 1.05, lean: 0.3, hand: [0.42, 1.75, 0.72] },
};

export class HodModel {
  constructor() {
    warmHod();
    const r = rig(DEFS), b = this.b = r.bones;
    this.group = skinned(bodyGeo, mat, r.list); this.group.scale.setScalar(TALL);
    const h = new THREE.SkinnedMesh(headGeo, mat);
    h.bind(this.group.skeleton, this.group.bindMatrix); h.frustumCulled = false; this.group.add(h);
    this.arms = [limb(b.armR, b.foreR, b.handR), limb(b.armL, b.foreL, b.handL)];
    this.legs = [limb(b.thighR, b.shinR, b.footR), limb(b.thighL, b.shinL, b.footL)];
    for (const l of [...this.arms, ...this.legs]) { l.a *= TALL; l.b *= TALL; }
    for (const n of ['R', 'L']) {
      const c = claw.clone(); if (n === 'L') c.scale.x = -1; b['hand' + n].add(c);
      b['foot' + n].add(new THREE.Mesh(blade, black));
    }
    const on = (bn, o, p) => { o.position.set(HEAD[0] + p[0], HEAD[1] + p[1], HEAD[2] + p[2]).sub(b[bn].rest); b[bn].add(o); return o; };
    on('head', teeth(true), [0, 0, 0]); on('jaw', teeth(false), [0, 0, 0]);
    this.orb = on('head', new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.6, 6), fog: false })), ORB);
    const spr = (o) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xd6ecff, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.halo = on('head', spr(0.5), [0, -0.012, -0.19]); this.streak = on('head', spr(0.6), [0, -0.012, -0.19]);
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.phase = 0; this.time = 0; this.p = { hip: 0.6, lean: 1.15, hand: [0.6, 0.4, 0.5] }; this.move = 0; this.raise = 0; this.slash = 9; this.jaw = 0.1; this.look = [0, 0]; this.foot = 0;
    this.onStep = null;                             // called when a spike touches the tiles
    this.group.visible = false;
  }

  strike() { this.slash = 0; }
  light(out) { return out.set(0, 0, -0.55).applyMatrix4(this.orb.matrixWorld); }   // out in front, so it lights the way and not its own teeth

  update(dt, x, z, yaw, state, speed) {
    const { b, group: g, p } = this, want = POSE[state] || POSE.roam, T = this.time += dt;
    this.slash += dt;
    const k = state === 'scare' ? 40 : state === 'rise' ? 3 : 9;
    p.hip = damp(p.hip, want.hip, k, dt); p.lean = damp(p.lean, want.lean, k, dt);
    for (let i = 0; i < 3; i++) p.hand[i] = damp(p.hand[i], want.hand[i], k, dt);
    this.move = damp(this.move, Math.min(1, speed / 1.6), 10, dt);
    this.phase = (this.phase + (speed * dt) / (speed > 4 ? 2.9 : 2.1)) % 1;
    const beat = Math.floor(this.phase * 2);
    if (beat !== this.foot) { this.foot = beat; if (this.onStep && speed > 0.5) this.onStep(x, z, speed); }

    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const spot = (v, side, up, ahead) => v.set(x, up * TALL, z).addScaledVector(right, side * TALL).addScaledVector(fwd, ahead * TALL);
    const ph = this.phase * Math.PI * 2, bob = Math.abs(Math.cos(ph)) * 0.05 * this.move, sway = Math.sin(ph) * 0.09 * this.move, breath = Math.sin(T * 2.2) * 0.012;
    const chomp = state === 'eat' ? Math.sin(T * 9) * 0.12 : 0, hit = this.slash < 0.4 ? Math.sin(Math.min(1, this.slash / 0.16) * Math.PI * 0.5) * (1 - this.slash / 0.4) : 0;
    const lean = p.lean + chomp + hit * 0.5;
    g.position.set(x, 0, z);
    b.hips.position.set(0, p.hip + bob - 0.05 * this.move, 0);
    b.hips.quaternion.setFromEuler(eul.set(-lean * 0.15, yaw, sway * 0.5, 'YXZ'));
    b.spine.quaternion.setFromEuler(eul.set(-lean * 0.4 + breath, sway, 0, 'YXZ'));
    b.chest.quaternion.setFromEuler(eul.set(-lean * 0.45, sway + hit * 0.5, -sway * 0.6, 'YXZ'));
    // the head stays level and forward, and jerks like something listening to a wire
    const tw = Math.sin(T * 1.3) * Math.sin(T * 19) > 0.7 ? (Math.random() - 0.5) * 0.9 : 0, idle = state === 'roam';
    this.look[0] = damp(this.look[0], (idle ? Math.sin(T * 0.9) * 0.6 : 0) + tw * 0.4, 9, dt); this.look[1] = damp(this.look[1], (idle ? 0.3 : 0.12) * Math.sin(T * 0.7) + tw, 9, dt);
    const up = state === 'eat' ? lean * 0.35 : lean * 0.95;
    b.neck.quaternion.setFromEuler(eul.set(up * 0.45, this.look[0] * 0.4, this.look[1] * 0.4, 'YXZ'));
    b.head.quaternion.setFromEuler(eul.set(up * 0.5, this.look[0] * 0.6, this.look[1] * 0.6, 'YXZ'));
    this.jaw = damp(this.jaw, { roam: 0.05, hunt: 0.3, windup: 0.6, scare: 0.75, eat: 0.25 + Math.sin(T * 13) * 0.25 }[state] ?? 0.15, 18, dt);
    b.jaw.quaternion.setFromEuler(eul.set(-this.jaw * 0.6, 0, 0));
    g.updateMatrixWorld(true);

    const stance = 0.55;
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1, q = (this.phase + (i ? 0.5 : 0)) % 1, reachy = 0.42 * this.move;
      let along, y = 0.3, tip = 0;
      if (q < stance) along = 0.5 - q / stance;
      else { const m = (q - stance) / (1 - stance); along = -0.5 + m * m * (3 - 2 * m); y += Math.sin(m * Math.PI) * 0.24 * this.move; tip = -Math.sin(m * Math.PI) * 0.7 * this.move; }
      const still = (1 - this.move) * (i ? 0.16 : -0.12) * (state === 'eat' || state === 'rise' ? 2 : 1);
      spot(t1, 0.17 * s, y, along * reachy * 2 + still);
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3.copy(fwd).addScaledVector(right, 0.35 * s));
      const foot = i ? b.footL : b.footR;
      foot.parent.getWorldQuaternion(qa).invert();
      foot.quaternion.copy(qa).multiply(qb.setFromEuler(eul.set(tip - along * 0.4 * this.move, yaw, 0, 'YXZ')));
    });

    this.raise = damp(this.raise, state === 'windup' ? 1 : 0, this.slash < 0.2 ? 30 : 12, dt);
    this.arms.forEach((l, i) => {
      const s = i ? -1 : 1, sw = Math.sin(ph + (i ? 0 : Math.PI)) * 0.2 * this.move, sh = state === 'scare' ? (Math.random() - 0.5) * 0.05 : Math.sin(T * 1.9 + i * 2) * 0.02;
      spot(t1, p.hand[0] * s, p.hand[1] + sh + sw * 0.3, p.hand[2] + sw);
      if (state === 'eat') t1.y += Math.sin(T * 9 + i * 2.4) * 0.12;
      if (!i) {                                     // the right arm does the killing
        const u = this.raise, v = this.slash < 0.35 ? 1 : 0;
        if (v) spot(t1, -0.25, 0.95, 1.0); else if (u > 0.01) t1.lerp(spot(t3, 0.45, 2.25, 0.3), u);
      }
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3.copy(right).multiplyScalar(0.9 * s).addScaledVector(fwd, -0.5).setY(state === 'eat' || state === 'rise' ? 1.1 : -0.1));
      (i ? b.handL : b.handR).quaternion.setFromEuler(eul.set(state === 'roam' ? 0.1 : 0.45, 0, 0.08 * s));
    });

    const f = 0.85 + Math.sin(T * 31) * 0.07 + Math.sin(T * 7.3) * 0.08;
    this.halo.scale.setScalar(0.62 * f); this.streak.scale.set(1.2 * f, 0.05, 1);
  }
}
