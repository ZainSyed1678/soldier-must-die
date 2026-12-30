// The people in the opening film. Every pose is worked out from the time alone, so the film can be paused or started anywhere.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cap, ell, box, cut, within, sculpt, tubes, rig, skinned, reach, limb, fbm, noise, smooth } from './sculpt.js';
import { DEFS, AbhishekModel } from './abhishek.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0), RIGHT = V(1, 0, 0), t1 = V(), t2 = V(), t3 = V(), qa = Q(), qb = Q(), qc = Q(), eul = new THREE.Euler(), mat4 = new THREE.Matrix4();
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix = (o, a, t) => { o[0] += (a[0] - o[0]) * t; o[1] += (a[1] - o[1]) * t; o[2] += (a[2] - o[2]) * t; };
const set = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; };
const lerp = (a, b, k) => a + (b - a) * k, both = (f) => [...f(1, 'R'), ...f(-1, 'L')];

// --- walking ---------------------------------------------------------------------------------------------
// From where somebody is at each moment, work out where each foot comes down. A planted foot never slides.
export class Track {
  // eager: from standing still, the foot that is further back goes at once
  constructor(path, end, { side, stride, lift = 0.09, phase = 0, eager = false }) {
    this.path = path; this.side = side; this.lift = lift; this.steps = [[], []];
    const H = 1 / 60, at = (t) => { const [x, z, yaw] = path(t); return { x, z, yaw }; };
    const beside = (r, i, lead = 0, vx = 0, vz = 0) => { const s = (i ? -1 : 1) * side; return { x: r.x + Math.cos(r.yaw) * s + vx * lead, z: r.z - Math.sin(r.yaw) * s + vz * lead, yaw: r.yaw }; };
    const pace = (t) => { const a = at(Math.max(0, t - H)), b = at(t + H), d = t < H ? H : 2 * H; return [(b.x - a.x) / d, (b.z - a.z) / d]; };
    const swing = (v) => Math.min(0.5, Math.max(0.28, (0.38 * stride) / Math.max(v, 0.3)));
    const go = (i, t, d) => {
      const [vx, vz] = pace(t + d), v = Math.hypot(vx, vz), lead = v > 0.05 ? Math.min(stride * 0.36, (stride - v * swing(v)) / 2) / v : 0;
      const from = this.now[i], to = beside(at(t + d), i, lead, vx, vz);
      this.steps[i].push({ t0: t, t1: t + d, from, to }); this.now[i] = to;
    };
    const v0 = Math.hypot(...pace(0)); let ph = phase, busy = [0, 0];
    this.now = [0, 1].map((i) => { const [vx, vz] = pace(0), q = (ph + (i ? 0.5 : 0)) % 1; return beside(at(0), i, v0 > 0.2 ? (0.31 - q) * stride * 0.9 / v0 : 0, vx, vz); });
    this.first = this.now.map((f) => ({ ...f }));
    let stood = v0 <= 0.22;
    for (let t = 0; t < end; t += H) {
      const V = pace(t), v = Math.hypot(...V); if (eager && stood && v > 0.22) { const [a, b] = this.now.map((f) => f.x * V[0] + f.z * V[1]); ph = Math.floor(ph) + (a < b ? 0.615 : 0.115); } stood = v <= 0.22; const was = ph; ph += (v * H) / stride;
      for (const i of [0, 1]) {
        if (t < busy[i]) continue;
        const o = i ? 0.5 : 0;
        if (v > 0.22) { if (Math.floor(ph - 0.62 + o) > Math.floor(was - 0.62 + o)) { const d = swing(v); go(i, t, d); busy[i] = t + d; } continue; }
        if (t < busy[1 - i]) continue;
        const r = at(t), f = this.now[i], w = beside(r, i), off = Math.hypot(f.x - w.x, f.z - w.z) + Math.abs(Math.atan2(Math.sin(f.yaw - r.yaw), Math.cos(f.yaw - r.yaw))) * 0.18;
        if (off > 0.085) { go(i, t, 0.34); busy[i] = t + 0.4; }
      }
    }
  }
  root(t) { const [x, z, yaw] = this.path(Math.max(0, t)); return { x, z, yaw }; }
  // One foot at time t: where its ankle is over the ground, how high, and how it is tilted.
  foot(i, t, r) {
    let s = null; for (const q of this.steps[i]) { if (q.t0 > t) break; s = q; }
    const ahead = (f) => -(f.x - r.x) * Math.sin(r.yaw) - (f.z - r.z) * Math.cos(r.yaw), heel = (a) => smooth(0.1, 0.42, -a) * 0.62;
    if (!s || t >= s.t1) {
      const f = s ? s.to : this.first[i], a = ahead(f), h = heel(a), land = s ? Math.max(0, 1 - (t - s.t1) / 0.11) * 0.2 * Math.min(1, Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z)) : 0;
      return { x: f.x, y: Math.sin(h) * 0.13, z: f.z, yaw: f.yaw, pitch: land - h, a, k: -1 };
    }
    const k = (t - s.t0) / (s.t1 - s.t0), e = k * k * (3 - 2 * k), far = Math.min(1, Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z)), h = heel(ahead(s.from)) * (1 - k) ** 2;
    const f = { x: lerp(s.from.x, s.to.x, e), z: lerp(s.from.z, s.to.z, e), yaw: s.from.yaw + Math.atan2(Math.sin(s.to.yaw - s.from.yaw), Math.cos(s.to.yaw - s.from.yaw)) * e };
    return { ...f, y: Math.sin(k * Math.PI) * this.lift * (0.45 + far * 0.55) + Math.sin(h) * 0.13, pitch: smooth(0.4, 0.95, k) * 0.2 * far - h, a: ahead(f), k };
  }
}

export const blank = () => ({
  x: 0, y: 0, z: 0, yaw: 0, tip: 0, roll: 0, hip: [0, 0, 0], hipR: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], jaw: 0,
  hands: [0, 1].map(() => ({ p: [0.3, 0.86, 0.04], pole: [0.5, -0.2, -1], r: [0, 0, 0], w: null, k: 0, aim: null })),       // p: out to the side, up, ahead. w: a point in the world, and k how much of it
  feet: [0, 1].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, free: 0, p: [0.2, 0.1, 0] })),                                // free: 0 planted in the world, 1 carried along with the body at p
});

// Somebody walking or standing at time t along a track.
// spec.soft: how long, in seconds, the hips take over it when a foot comes down. spec.deep: the furthest they sink.
export function stroll(body, track, t, { arms = 1, sway = 1, lean = 0.03 } = {}) {
  const P = blank(), S = body.spec, r = track.root(t), f = [0, 1].map((i) => track.foot(i, t, r)), hip = body.b.hips.rest.y, T = t;
  P.x = r.x; P.z = r.z; P.yaw = r.yaw;
  f.forEach((q, i) => Object.assign(P.feet[i], { x: q.x, y: q.y + S.ankle, z: q.z, yaw: q.yaw, pitch: q.pitch }));
  // The hips sink just far enough for the planted legs to reach.
  const L = body.reach * 0.988, sink = (f) => Math.min(...f.map((q) => (q.k < 0 ? q.y + S.ankle + Math.sqrt(Math.max(0.01, L * L - q.a * q.a - S.splay * S.splay)) : 9)), body.hipJoint - S.slack);
  let low = sink(f); if (S.soft) { for (const d of [-1, -0.5, 0.5, 1]) { const u = Math.max(0, t + d * S.soft), q = track.root(u); low += sink([0, 1].map((i) => track.foot(i, u, q))); } low /= 5; } if (S.deep) low = Math.max(low, body.hipJoint - S.deep);
  P.hip[1] = low - body.hipJoint;
  const air = (i) => (f[i].k >= 0 ? Math.sin(f[i].k * Math.PI) : 0), over = air(1) - air(0), apart = f[0].a - f[1].a;       // over: +1 with all the weight on the right leg
  P.hip[0] = over * 0.028 * sway;
  P.hipR = [0, apart * 0.22, over * 0.045 * sway]; P.spine = [-lean, -apart * 0.16, -over * 0.05 * sway]; P.chest = [-lean * 0.6 + Math.sin(T * 1.7) * 0.008, -apart * 0.24, -over * 0.02 * sway];
  P.neck = [lean * 0.7, apart * 0.1, 0]; P.head = [lean * 0.7 + Math.abs(over) * 0.015, apart * 0.08, 0];
  P.hands.forEach((h, i) => { const w = (i ? apart : -apart) * 0.42 * arms; h.p = [S.hand[0], S.hand[1] + w * w * 0.55 + P.hip[1], S.hand[2] + w]; h.pole = [0.35, -0.1, -1]; });
  return P;
}

// --- bodies ------------------------------------------------------------------------------------------------
export class Body {
  constructor(group, bones, spec) {
    const b = this.b = bones; this.group = group; this.spec = spec;
    this.arms = [limb(b.armR, b.foreR, b.handR), limb(b.armL, b.foreL, b.handL)]; this.legs = [limb(b.thighR, b.shinR, b.footR), limb(b.thighL, b.shinL, b.footL)];
    this.reach = this.legs[0].a + this.legs[0].b; this.hipJoint = b.thighR.rest.y;
  }
  pose(P) {
    const { b, group: g } = this;
    g.position.set(P.x, P.y, P.z); g.quaternion.setFromAxisAngle(UP, P.yaw).multiply(qa.setFromAxisAngle(RIGHT, P.tip)); if (P.roll) g.rotateY(P.roll);
    b.hips.position.set(b.hips.rest.x + P.hip[0], b.hips.rest.y + P.hip[1], b.hips.rest.z - P.hip[2]);
    for (const k of ['spine', 'chest', 'neck', 'head']) b[k].quaternion.setFromEuler(eul.set(...P[k], 'YXZ'));
    b.hips.quaternion.setFromEuler(eul.set(...P.hipR, 'YXZ')); if (b.jaw) b.jaw.quaternion.setFromEuler(eul.set(-P.jaw, 0, 0));
    g.updateMatrixWorld(true);
    const put = (v, i, [out, up, ahead]) => g.localToWorld(v.set(i ? -out : out, up, -ahead)), way = (v, i, [out, up, ahead]) => v.set(i ? -out : out, up, -ahead).applyQuaternion(g.quaternion);
    this.legs.forEach((l, i) => {
      const f = P.feet[i], s = i ? -1 : 1, splay = this.spec.toes * s;
      t1.set(f.x, f.y, f.z); if (f.free) t1.lerp(put(t2, i, f.p), f.free);
      t3.set(-Math.sin(f.yaw - splay), 0, -Math.cos(f.yaw - splay)); if (f.free) t3.lerp(way(t2, i, f.pole || [0.45, 0.1, 1]), f.free);
      l.up.updateWorldMatrix(false, true); reach(l, t1, t3);
      const foot = i ? b.footL : b.footR;
      qb.setFromAxisAngle(UP, f.yaw - splay).multiply(qa.setFromAxisAngle(RIGHT, f.pitch));
      if (f.free) qb.slerp(qc.copy(g.quaternion).multiply(qa.setFromEuler(eul.set(f.flop ?? -0.5, -(f.turn ?? 0.6) * s, 0, 'YXZ'))), f.free);
      foot.parent.getWorldQuaternion(qa).invert(); foot.quaternion.copy(qa.multiply(qb));
    });
    this.arms.forEach((l, i) => {
      const h = P.hands[i], s = i ? -1 : 1, hand = i ? b.handL : b.handR;
      put(t1, i, h.p); if (h.w) t1.lerp(h.w, h.k);
      l.up.updateWorldMatrix(false, true); reach(l, t1, way(t3, i, h.pole));
      hand.quaternion.setFromEuler(eul.set(h.r[0], h.r[1] * s, h.r[2] * s, 'YXZ'));
      if (h.aim) {                                       // turn the hand so that its thumb side points along aim.thumb, with the fingers as near aim.fingers as that allows
        t1.copy(h.aim.thumb).normalize(); t2.copy(h.aim.fingers).addScaledVector(t1, -t1.dot(h.aim.fingers)).normalize(); t3.crossVectors(t1, t2);
        qb.setFromRotationMatrix(this.spec.ahead ? mat4.makeBasis(t3.negate(), t1, t2.negate()) : mat4.makeBasis(t3.negate(), t2.negate(), t1.negate()));       // at rest the fingers point down and the thumbs ahead, or for a soldier the fingers ahead and the thumbs up
        hand.parent.getWorldQuaternion(qa).invert(); hand.quaternion.slerp(qa.multiply(qb), h.aim.k ?? 1);
      }
    });
    g.updateMatrixWorld(true);
  }
  at(bone, v, x = 0, y = 0, z = 0) { return this.b[bone].localToWorld(v.set(x, y, z)); }
  show(on) { this.group.visible = on; }
}

// HOD is a finished model with its own skeleton. Plain bones standing at the same joints do the acting, and his copy them.
const JOINTS = { hips: 'pelvis', spine: 'spine_01', chest: 'chest', neck: 'neck', head: 'head', armR: 'upper_armR', foreR: 'forearmR', handR: 'handR', armL: 'upper_armL', foreL: 'forearmL', handL: 'handL', thighR: 'thighR', shinR: 'shinR', footR: 'footR', thighL: 'thighL', shinL: 'shinL', footL: 'footL' };
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armR: 'chest', foreR: 'armR', handR: 'foreR', armL: 'chest', foreL: 'armL', handL: 'foreL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', thighL: 'hips', shinL: 'thighL', footL: 'shinL' };
const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'];
export class Hod extends Body {
  static async load() {
    const { scene } = await new GLTFLoader().loadAsync('/models/hod.glb');
    scene.rotation.y = Math.PI; scene.updateMatrixWorld(true);                         // he was built facing the other way
    return new Hod(scene);
  }
  constructor(model) {
    const real = {}, defs = [];
    for (const [k, n] of Object.entries(JOINTS)) { real[k] = model.getObjectByName('DEF-' + n); defs.push([k, PARENT[k], real[k].getWorldPosition(V()).toArray()]); }
    const r = rig(defs), group = new THREE.Group(); group.add(model, r.bones.hips);
    super(group, r.bones, { stride: 1.2, side: 0.1, splay: 0.02, ankle: 0.105, slack: 0.012, toes: -0.3, hand: [0.285, 0.9, 0.03] });
    this.real = Object.entries(JOINTS).map(([k]) => ({ k, bone: real[k], rest: real[k].getWorldQuaternion(Q()) })); this.pelvis = real.hips; this.model = model;
    this.fingers = [0, 1].map((i) => FINGERS.map((f) => [1, 2, 3].map((n) => { const o = model.getObjectByName(`DEF-${f}_0${n}${i ? 'L' : 'R'}`); return { o, rest: o.quaternion.clone() }; })));
    this.palm = [model.getObjectByName('SOCKET_handR'), model.getObjectByName('SOCKET_handL')];
    this.smiling = [];                                   // his skin, and the moustache that moves with it
    model.traverse((o) => {
      if (o.name.startsWith('COL_')) o.visible = false;
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; if (/Body|Hair/.test(o.name)) this.smiling.push(o); if (/Hair/.test(o.name)) o.material.color.setRGB(0.55, 0.42, 2.4); }      // his hair is blue, and orange lamps would turn it green
    });
    this.grin();
  }
  // His face is painted on, so the smile is modelled here: the corners of the mouth go up and out, and the cheeks and lower lids follow.
  grin() {
    const bump = (dx, dy, sx, sy) => Math.exp(-((dx / sx) ** 2) - (dy / sy) ** 2);
    for (const m of this.smiling) {
      const p = m.geometry.attributes.position, d = new Float32Array(p.count * 3), o = new Float32Array(p.count * 3);      // d: the smile. o: the mouth open, to speak
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = Math.sign(x) || 1, ax = Math.abs(x);
        if (z < 0.04 || y < 1.49 || y > 1.64) continue;
        const corner = bump(ax - 0.028, y - 1.546, 0.0135, 0.0125), cheek = bump(ax - 0.045, y - 1.578, 0.019, 0.016), lid = bump(ax - 0.033, y - 1.606, 0.018, 0.0065), mid = bump(x, y - 1.54, 0.013, 0.009);
        d[i * 3] = s * (corner * 0.0085 + cheek * 0.002); d[i * 3 + 1] = corner * 0.0115 + cheek * 0.0055 + lid * 0.0035 - mid * 0.0025; d[i * 3 + 2] = cheek * 0.007 - corner * 0.003;
        o[i * 3 + 1] = -0.0105 * smooth(1.5495, 1.5405, y) * smooth(1.492, 1.51, y) * Math.exp(-((x / 0.034) ** 4)) + 0.0018 * bump(x, y - 1.556, 0.02, 0.006); o[i * 3 + 2] = -0.002 * bump(x, y - 1.53, 0.02, 0.012);
      }
      m.geometry.morphAttributes.position = [new THREE.BufferAttribute(d, 3), new THREE.BufferAttribute(o, 3)]; m.geometry.morphTargetsRelative = true; m.updateMorphTargets();
    }
  }
  set smile(k) { for (const m of this.smiling) m.morphTargetInfluences[0] = k; }
  set speak(k) { for (const m of this.smiling) m.morphTargetInfluences[1] = k; }
  // k: how far the hand is closed. thumb: the thumb by itself. point: 0..1 keeps the first finger straight
  grip(i, k, thumb = k, point = 0) {
    this.fingers[i].forEach((f, n) => f.forEach(({ o, rest }, j) => o.quaternion.copy(rest).multiply(qa.setFromAxisAngle(RIGHT, n === 4 ? thumb * [0.5, 0.6, 0.7][j] : (n ? k : k * (1 - point)) * [1.25, 1.45, 0.9][j]))));
  }
  pose(P) {
    super.pose(P);
    const g = this.group; g.getWorldQuaternion(qc).invert();
    this.model.updateMatrixWorld(true);
    this.pelvis.position.copy(this.pelvis.parent.worldToLocal(this.b.hips.getWorldPosition(t1)));
    for (const { k, bone, rest } of this.real) {
      this.b[k].getWorldQuaternion(qb);                                                  // rest was taken with the body standing at the origin, so this turns the rest pose into the pose
      qb.multiply(rest); bone.parent.getWorldQuaternion(qa).invert(); bone.quaternion.copy(qa.multiply(qb)); bone.updateWorldMatrix(false, false);
    }
    this.model.updateMatrixWorld(true);
  }
}

// --- the syringe ---------------------------------------------------------------------------------------------
const GREEN = new THREE.Color(0x4dff7a);
export class Syringe {
  constructor() {                                         // the needle points along -z, and a fist closes round the origin
    const g = this.group = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xb9c0c4, metalness: 0.45, roughness: 0.3 }), S = 1.3;
    const rod = (r1, r2, z0, z1, m, n = 20) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, Math.abs(z1 - z0), n).rotateX(-Math.PI / 2), m); o.position.z = (z0 + z1) / 2; o.castShadow = true; return o; };
    this.juice = new THREE.MeshStandardMaterial({ color: 0x0a2a12, emissive: GREEN, emissiveIntensity: 1.5, roughness: 0.2 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfe8ea, transparent: true, opacity: 0.2, roughness: 0.06, depthWrite: false });
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const k = c.getContext('2d'); k.fillStyle = '#e8f4f0';
    for (let i = 0; i < 21; i++) k.fillRect(0, 8 + i * 12, i % 5 ? 14 : 26, 2);
    const marks = new THREE.CanvasTexture(c), scale = new THREE.Mesh(new THREE.CylinderGeometry(0.0153, 0.0153, 0.094, 24, 1, true, 0, 1.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: marks, transparent: true, depthWrite: false, opacity: 0.75, side: THREE.DoubleSide }));
    this.fluid = new THREE.Group(); const liquid = rod(0.0126, 0.0126, 0, 1, this.juice); this.fluid.add(liquid); this.fluid.position.z = -0.05;
    this.push = new THREE.Group(); this.push.add(rod(0.0126, 0.0126, 0, 0.008, new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8 })), rod(0.004, 0.004, 0.008, 0.1, steel, 10), rod(0.017, 0.017, 0.1, 0.105, steel));
    g.add(rod(0.015, 0.015, -0.05, 0.05, glass, 28), scale, this.fluid, this.push, rod(0.0165, 0.0165, -0.055, -0.049, steel), rod(0.0045, 0.0125, -0.055, -0.071, steel), rod(0.0009, 0.0017, -0.071, -0.142, steel, 8));
    const wings = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.02, 0.005), steel); wings.position.z = 0.051; g.add(wings); g.scale.setScalar(S);
    this.tip = 0.142 * S; this.fill = 1;
  }
  set fill(k) { this.fluid.scale.z = Math.max(0.001, 0.088 * k); this.fluid.visible = k > 0.01; this.push.position.z = -0.05 + 0.088 * k; }
  // In a fist, the needle leaving on the thumb's side, or like a dagger on the little finger's.
  hold(palm, dagger) { palm.add(this.group); this.group.position.set(0, 0, 0.006); this.group.rotation.set(dagger ? -Math.PI / 2 : Math.PI / 2, 0, 0); this.group.visible = true; }
}

// --- Abhishek, alive -------------------------------------------------------------------------------------------
const SKIN = 1, SHIRT = 2, CLOTH = 3, BELT = 4, SHOE = 5, HAIR = 6, MOUTH = 7, BUCKLE = 9, LIP = 10;
const C = {
  skin: lin('#8d6247'), warm: lin('#a5684b'), deep: lin('#5a3826'), lip: lin('#7c4238'), shirt: lin('#a9b7bd'), shade: lin('#5c6a75'), cloth: lin('#4a4d2c'), dark: lin('#25271a'), belt: lin('#3a2413'), shoe: lin('#1d1512'),
  hair: lin('#17110d'), gum: lin('#2a0a09'), gold: lin('#b5701c'), pen: lin('#1c3f8a'), white: lin('#cfd4d2'),
};
export const NECK = [0.125, 1.435, 0.03];                   // where the needle goes in, on the resting body
const folds = (x, y, z) => Math.abs(noise(x * 7 + y * 9, y * 13 - Math.abs(x) * 11, z * 7) - 0.5);

// Green lines creep out from the needle mark, and the skin behind them dies.
const VEINS = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
function infect(mat) {
  mat.userData.u = { spread: { value: 0 }, glow: { value: 0 }, rot: { value: 0 } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, mat.userData.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float flesh; varying float vFlesh; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlesh = flesh; vRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vFlesh; varying vec3 vRest; uniform float spread, glow, rot; float vein;\n${VEINS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vRest + (vec3(n3(vRest * 21.0), n3(vRest * 21.0 + 7.0), n3(vRest * 21.0 + 13.0)) - 0.5) * 0.05;
          float d = length(vRest - vec3(${NECK.map((v) => v.toFixed(3)).join(', ')})) + (n3(vRest * 14.0) - 0.5) * 0.09, front = spread * 1.25, gone = smoothstep(front + 0.01, front - 0.13, d);
          float a = abs(n3(q * 17.0) - 0.5), b = abs(n3(q * 37.0 + 4.0) - 0.5);
          vein = max(smoothstep(0.045, 0.008, a), smoothstep(0.05, 0.01, b) * 0.55) * vFlesh * gone;
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); vec3 dead = vec3(0.86, 0.98, 0.72) * (l * 0.95 + 0.012);
          diffuseColor.rgb = mix(diffuseColor.rgb, dead, gone * vFlesh * rot);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.03, 0.014), vein * 0.75);
          vein *= 0.35 + 1.6 * smoothstep(0.3, 0.0, abs(d - front)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.09, 1.0, 0.22) * vein * glow;');
  };
  return mat;
}

function buildLiving() {
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i]));
  const flesh = (x, y, z, o) => {
    const f = fbm(x * 11, y * 11, z * 11), g = noise(x * 90, y * 90, z * 90);
    set(o, C.skin, 0.88 + g * 0.22); mix(o, C.warm, smooth(0.5, 0.72, f) * 0.4); mix(o, C.deep, smooth(0.42, 0.26, f) * 0.2);
  };
  const body = [
    ell(I.hips, [0, 0.79, 0.01], [0.28, 0.15, 0.23], CLOTH, 0.04), ell(I.spine, [0, 1.02, -0.045], [0.335, 0.25, 0.29], SHIRT, 0.03), ell(I.spine, [0, 0.95, -0.085], [0.28, 0.12, 0.26], SHIRT, 0.04),
    ell(I.chest, [0, 1.24, 0], [0.285, 0.18, 0.205], SHIRT, 0.07), cap(I.chest, [-0.22, 1.33, 0.01], [0.22, 1.33, 0.01], 0.1, 0.1, SHIRT, 0.05),
    cap(I.hips, [-0.17, 0.845, 0], [0.17, 0.845, 0], 0.155, 0.155, CLOTH, 0.02), ...[-0.09, 0, 0.09].map((x) => ell(I.hips, [x, 0.845, -0.015], [0.205, 0.03, 0.258], BELT, 0.02)),
    box(I.hips, [0, 0.842, -0.284], [0.036, 0.026, 0.014], 0.009, BUCKLE, 0.004),
    cap(I.neck, [0, 1.34, 0.01], [0, 1.4, 0.02], 0.145, 0.13, SKIN, 0.05),
    cap(I.chest, [0.022, 1.392, -0.162], [0.135, 1.462, -0.05], 0.018, 0.026, SHIRT, 0.008), cap(I.chest, [-0.022, 1.392, -0.162], [-0.135, 1.462, -0.05], 0.018, 0.026, SHIRT, 0.008), cap(I.chest, [-0.125, 1.462, 0.06], [0.125, 1.462, 0.06], 0.031, 0.031, SHIRT, 0.03),
    ...both((s, n) => [
      ell(I['arm' + n], [0.28 * s, 1.32, 0.005], [0.115, 0.112, 0.12], SHIRT, 0.05), cap(I['arm' + n], [0.295 * s, 1.29, 0.005], [0.405 * s, 1.12, 0.015], 0.105, 0.1, SHIRT, 0.03),
      cap(I['arm' + n], [0.398 * s, 1.135, 0.014], [0.417 * s, 1.1, 0.017], 0.102, 0.1, SHIRT, 0.006),                       // sleeves rolled up to the elbow
      cap(I['arm' + n], [0.37 * s, 1.18, 0.01], [0.43 * s, 1.06, 0.02], 0.08, 0.07, SKIN, 0.01), cap(I['fore' + n], [0.43 * s, 1.06, 0.02], [0.465 * s, 0.85, -0.03], 0.076, 0.052, SKIN, 0.03),
      ell(I['hand' + n], [0.473 * s, 0.775, -0.045], [0.041, 0.06, 0.054], SKIN, 0.02),
      ...[-0.075, -0.045, -0.015, 0.012].map((z, i) => cap(I['hand' + n], [0.476 * s, 0.745, z], [(0.47 + i * 0.004) * s, 0.668 + i * 0.008, z * 1.35 + 0.006], 0.0175, 0.0155, SKIN, 0.006)), cap(I['hand' + n], [0.455 * s, 0.79, -0.085], [0.425 * s, 0.735, -0.115], 0.019, 0.017, SKIN, 0.008),
      cap(I['thigh' + n], [0.145 * s, 0.76, 0.005], [0.165 * s, 0.45, -0.01], 0.152, 0.122, CLOTH, 0.04), cap(I['shin' + n], [0.165 * s, 0.44, -0.01], [0.17 * s, 0.13, 0.015], 0.12, 0.1, CLOTH, 0.03),
      cap(I['foot' + n], [0.17 * s, 0.065, 0.05], [0.185 * s, 0.055, -0.15], 0.066, 0.058, SHOE, 0.02), box(I['foot' + n], [0.178 * s, 0.014, -0.05], [0.068, 0.014, 0.158], 0.012, SHOE, 0.006),
    ]),
  ];
  const skin = [], paint = (x, y, z, m, n, o) => {
    const f = fbm(x * 8, y * 8, z * 8), g = noise(x * 85, y * 85, z * 85), front = z < -0.02; skin.push(m === SKIN ? 1 : 0);
    if (m === SKIN) { flesh(x, y, z, o); return; }
    if (m === SHIRT) {
      set(o, C.shirt, 0.92 + g * 0.14); mix(o, C.shade, smooth(0.07, 0, folds(x * 0.6, y * 0.6, z * 0.6)) * 0.3 + smooth(0.5, 0.75, f) * 0.18);
      if (front) {
        if (Math.abs(x + 0.012) < 0.0045 && y < 1.38) mix(o, C.shade, 0.75);
        for (const b of [0.93, 1.04, 1.15, 1.26]) if (Math.hypot(x + 0.012, y - b) < 0.011) set(o, C.white, 1.1);
        const px = x + 0.145, py = y - 1.2; if (Math.abs(px) < 0.055 && py < 0.05 && py > -0.06 && (Math.abs(px) > 0.049 || py < -0.054 || Math.abs(py - 0.03) < 0.004)) mix(o, C.shade, 0.7);   // a pocket, with a pen in it
        if (Math.abs(px - 0.026) < 0.0075 && py > 0.0 && py < 0.075) set(o, C.pen, py > 0.055 ? 0.6 : 1.2);
      }
      return;
    }
    if (m === CLOTH) { set(o, C.cloth, 0.8 + g * 0.35); mix(o, C.dark, smooth(0.45, 0.75, f) * 0.5 + smooth(0.08, 0, folds(x, y, z)) * 0.4); return; }
    if (m === BUCKLE) { set(o, C.gold, 1 + g * 0.4); return; }
    set(o, m === BELT ? C.belt : C.shoe, 0.8 + g * 0.5);
  };
  const bodyGeo = sculpt({ prims: body, min: [-0.58, -0.05, -0.42], max: [0.58, 1.6, 0.3], res: 0.0185, bones: DEFS.length, paint, bump: (x, y, z, m) => (m === SHIRT ? folds(x * 0.6, y * 0.6, z * 0.6) * 0.022 : m === CLOTH ? folds(x, y, z) * 0.028 : m === SKIN ? noise(x * 40, y * 40, z * 40) * 0.004 : 0) });
  bodyGeo.setAttribute('flesh', new THREE.Float32BufferAttribute(skin.splice(0), 1));

  const EY = 1.678, EX = 0.049, GRIN = [[[0, 1.5785, -0.15], [0.034, 0.0072, 0.05]], [[0.029, 1.5865, -0.145], [0.022, 0.0068, 0.045]], [[-0.029, 1.5865, -0.145], [0.022, 0.0068, 0.045]]], head = [
    cap(I.neck, [0, 1.4, 0.01], [0, 1.5, -0.005], 0.142, 0.14, SKIN, 0.04), ell(I.head, [0, 1.67, 0.005], [0.119, 0.13, 0.13], SKIN, 0.04), ell(I.head, [0, 1.588, -0.025], [0.138, 0.08, 0.13], SKIN, 0.05),
    ell(I.jaw, [0, 1.492, -0.045], [0.136, 0.058, 0.118], SKIN, 0.03), cap(I.jaw, [-0.028, 1.512, -0.152], [0.028, 1.512, -0.152], 0.03, 0.03, SKIN, 0.03),
    cap(I.head, [-0.072, 1.722, -0.11], [0.072, 1.722, -0.11], 0.019, 0.019, SKIN, 0.03),
    cap(I.head, [0, 1.7, -0.126], [0, 1.655, -0.156], 0.013, 0.022, SKIN, 0.018), ell(I.head, [0, 1.645, -0.16], [0.029, 0.024, 0.029], SKIN, 0.014), ell(I.head, [0.025, 1.638, -0.147], [0.016, 0.014, 0.018], SKIN, 0.01), ell(I.head, [-0.025, 1.638, -0.147], [0.016, 0.014, 0.018], SKIN, 0.01),
    ell(I.head, [0, 1.602, -0.138], [0.052, 0.02, 0.03], SKIN, 0.02), ell(I.jaw, [0, 1.556, -0.136], [0.046, 0.022, 0.028], SKIN, 0.02),
    ...both((s) => [cap(I.head, [0, 1.5905, -0.16], [0.043 * s, 1.601, -0.146], 0.0085, 0.006, LIP, 0.006), cap(I.jaw, [0, 1.565, -0.1575], [0.037 * s, 1.586, -0.146], 0.0112, 0.0065, LIP, 0.006)]),
    ...GRIN.map((e) => cut(ell(I.head, ...e, MOUTH, 0.004))),
    ...both((s) => [
      ell(I.head, [0.073 * s, 1.63, -0.105], [0.036, 0.03, 0.034], SKIN, 0.025), ell(I.head, [0.124 * s, 1.645, 0.02], [0.018, 0.038, 0.027], SKIN, 0.01), cut(ell(I.head, [EX * s, EY, -0.133], [0.029, 0.019, 0.026], SKIN, 0.01)),
      cap(I.head, [0.024 * s, 1.733, -0.134], [0.054 * s, 1.739, -0.129], 0.0075, 0.0085, HAIR, 0.003), cap(I.head, [0.054 * s, 1.739, -0.129], [0.086 * s, 1.724, -0.107], 0.008, 0.0045, HAIR, 0.003),
      cap(I.head, [0.112 * s, 1.715, -0.012], [0.124 * s, 1.652, -0.018], 0.018, 0.009, HAIR, 0.008),
    ]),
    ell(I.head, [0.004, 1.75, 0.02], [0.122, 0.07, 0.124], HAIR, 0.008), ell(I.head, [0, 1.69, 0.07], [0.115, 0.07, 0.078], HAIR, 0.01), ell(I.head, [0.02, 1.795, -0.035], [0.09, 0.03, 0.07], HAIR, 0.015),
    ...[[-0.052, 1.8, -0.06, 0.03, 1.792, -0.113, 0.02], [-0.058, 1.79, -0.075, 0.064, 1.782, -0.1, 0.018], [-0.062, 1.778, -0.07, -0.096, 1.752, -0.066, 0.02], [0.03, 1.8, -0.08, 0.1, 1.758, -0.07, 0.019], [-0.045, 1.788, -0.088, 0.0, 1.772, -0.126, 0.013]].map(([a, b, c, d, e, f, w]) => cap(I.head, [a, b, c], [d, e, f], w, w * 0.55, HAIR, 0.008)),   // parted on one side and combed across
  ];
  const headGeo = sculpt({
    prims: head, min: [-0.17, 1.37, -0.22], max: [0.17, 1.85, 0.17], res: 0.0058, bones: DEFS.length,
    bump: (x, y, z, m) => (m === HAIR ? Math.abs(noise(x * 30 + y * 20, y * 26, z * 100) - 0.5) * 0.02 : m === SKIN ? noise(x * 70, y * 70, z * 70) * 0.0022 : 0),
    paint: (x, y, z, m, n, o) => {
      const g = noise(x * 120, y * 120, z * 120); skin.push(m === SKIN || m === LIP ? 1 : 0);
      if (m === HAIR) { set(o, C.hair, 0.55 + g * 0.9); return; }
      if (m === MOUTH || GRIN.some((e) => within(...e, x, y, z) < 1.05)) { set(o, C.gum, 0.5 * smooth(-0.09, -0.17, z)); return; }
      if (m === LIP) { set(o, C.lip, 0.9 + g * 0.25); return; }
      flesh(x, y, z, o);
      const e = Math.min(Math.hypot(x - EX, y - EY), Math.hypot(x + EX, y - EY)); if (z < -0.06) mix(o, C.deep, smooth(0.045, 0.024, e) * 0.55);
      if (z < -0.04 && y < 1.62) mix(o, C.hair, smooth(0.35, 0.7, g) * 0.14 * smooth(1.63, 1.56, y) * smooth(1.44, 1.5, y));                  // he shaved this morning
      mix(o, C.warm, Math.exp(-(((Math.abs(x) - 0.072) / 0.03) ** 2) - ((y - 1.628) / 0.026) ** 2) * (z < -0.07 ? 0.7 : 0));
    },
  });
  headGeo.setAttribute('flesh', new THREE.Float32BufferAttribute(skin.splice(0), 1));
  // Pain, as a second shape for the same face: the corners of the mouth drag down, the brows go up in the middle and the cheeks bunch.
  const p = headGeo.attributes.position, d = new Float32Array(p.count * 3), bell = (a, b, c, d) => Math.exp(-((a / c) ** 2) - (b / d) ** 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), s = Math.sign(x) || 1, a = Math.abs(x); if (p.getZ(i) > -0.06) continue;
    const corner = bell(a - 0.044, y - 1.594, 0.02, 0.018), inner = bell(a - 0.022, y - 1.733, 0.02, 0.013), outer = bell(a - 0.08, y - 1.726, 0.018, 0.013), cheek = bell(a - 0.07, y - 1.635, 0.03, 0.022);
    d[i * 3] = s * corner * 0.006 - s * inner * 0.004; d[i * 3 + 1] = -corner * 0.03 + inner * 0.021 - outer * 0.012 + cheek * 0.008; d[i * 3 + 2] = -cheek * 0.006;
  }
  headGeo.morphAttributes.position = [new THREE.BufferAttribute(d, 3)]; headGeo.morphTargetsRelative = true;
  return { bodyGeo, headGeo, EX, EY };
}

// Only ever seen as a shadow, so only its outline matters.
export function rose() {
  const g = new THREE.Group(), add = (geo, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, SHADE); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); };
  add(new THREE.CylinderGeometry(0.005, 0.006, 0.3, 6), 0, 0.09, 0); add(new THREE.SphereGeometry(0.036, 12, 10).scale(1, 1.15, 1), 0, 0.265, 0);
  for (let i = 0; i < 5; i++) { const a = i * 1.257; add(new THREE.SphereGeometry(0.026, 10, 8).scale(1, 0.8, 1), Math.cos(a) * 0.026, 0.272, Math.sin(a) * 0.026); }
  for (const s of [1, -1]) add(new THREE.SphereGeometry(0.03, 8, 6).scale(1, 0.28, 0.5), 0, 0.12 + s * 0.025, s * 0.03, s * 0.6);
  return g;
}

// The card everyone in the department wears round the neck.
export function idCard() {
  const c = document.createElement('canvas'); c.width = 400; c.height = 580; const k = c.getContext('2d');
  k.fillStyle = '#e4e3da'; k.fillRect(0, 0, 400, 580); k.fillStyle = '#8c2a20'; k.fillRect(0, 0, 400, 104); k.fillStyle = '#e4e3da'; k.textAlign = 'center'; k.font = '700 62px "Sofia Sans Extra Condensed"'; k.fillText('DEPARTMENT STAFF', 200, 74);
  k.fillStyle = '#191a1c'; k.font = '900 100px "Sofia Sans Extra Condensed"'; k.fillText('ABHISHEK', 200, 510); k.fillStyle = '#7f7e76'; k.fillRect(60, 540, 280, 5);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const g = new THREE.Group(), card = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.11, 0.0018), [0, 0, 0, 0, 1, 0].map((f) => new THREE.MeshStandardMaterial(f ? { map: t, roughness: 0.35 } : { color: 0xd9d8cf, roughness: 0.5 })));
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.05), new THREE.MeshStandardMaterial({ roughness: 0.35 })); photo.position.set(0, -0.003, 0.0011);
  card.castShadow = true; g.add(card, photo); g.photo = photo;
  return g;
}

let living = null;
export class Living extends Body {
  constructor() {
    const m = living ||= buildLiving(), r = rig(DEFS), group = new THREE.Group();
    const mat = infect(new THREE.MeshStandardMaterial({ color: new THREE.Color(1.5, 1.5, 1.5), vertexColors: true, roughness: 0.66 }));
    const mesh = skinned(m.bodyGeo, mat, r.list), head = new THREE.SkinnedMesh(m.headGeo, mat); head.bind(mesh.skeleton, mesh.bindMatrix); head.frustumCulled = false; mesh.add(head); group.add(mesh); head.updateMorphTargets();
    for (const o of [mesh, head]) o.castShadow = o.receiveShadow = true;
    super(group, r.bones, { stride: 0.98, side: 0.15, splay: 0.02, ankle: 0.1, slack: 0.012, toes: -0.16, hand: [0.45, 0.83, 0.05] });
    const b = this.b, ball = new THREE.SphereGeometry(0.025, 20, 14), white = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.22 }), iris = new THREE.MeshStandardMaterial({ color: 0x1d0f08, roughness: 0.15 }), lidMat = new THREE.MeshStandardMaterial({ color: 0x8f5f45, roughness: 0.7 });
    this.white = white; this.iris = iris; this.u = mat.userData.u; this.mask = head;
    this.eyes = [1, -1].map((s) => {
      const e = new THREE.Group(), look = new THREE.Group(), p = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 16, 12), iris), up = new THREE.Mesh(new THREE.SphereGeometry(0.0264, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat), lo = up.clone(); lo.rotation.x = Math.PI;
      p.position.z = -0.0136; look.add(new THREE.Mesh(ball, white), p); e.add(look, up, lo); e.position.set(m.EX * s, m.EY - 1.5, -0.1075); b.head.add(e); return { look, up, lo };
    });
    const teeth = new THREE.Mesh(new THREE.CapsuleGeometry(0.0058, 0.05, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 0.8), new THREE.MeshStandardMaterial({ color: 0xcfc6b2, roughness: 0.3 })); teeth.position.set(0, 0.0875, -0.147); b.head.add(teeth);
    // the ribbon hangs from the chest bone, the card from the ribbon
    const loop = [[0.1, 0.27, 0.05], [0.13, 0.245, -0.05], [0.1, 0.17, -0.155], [0.05, 0.03, -0.235], [0.004, -0.085, -0.318]].map(([x, y, z]) => [x, y, z, 0.0055]), back = loop.map(([x, y, z, r]) => [-x, y, z, r]);
    this.ribbon = new THREE.Mesh(tubes([loop, back, [[0.1, 0.27, 0.05, 0.0055], [0, 0.275, 0.09, 0.0055], [-0.1, 0.27, 0.05, 0.0055]]], 5, (k, d, o) => set(o, lin('#7a2018'))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); this.ribbon.castShadow = true;
    this.card = idCard(); this.card.position.set(0.004, -0.148, -0.336); this.card.rotation.set(0.12, Math.PI, 0); this.badge = new THREE.Group(); this.badge.add(this.ribbon, this.card); b.chest.add(this.badge);
    this.face(1, 0, 0);
  }
  set pain(k) { this.mask.morphTargetInfluences[0] = k; }
  // open: 1 awake, 0 shut, over 1 staring. x and y: where the eyes look
  face(open, x, y) { for (const e of this.eyes) { e.look.rotation.set(y, -x, 0); e.up.rotation.x = open * 0.52 - 0.04; e.lo.rotation.x = Math.PI - Math.min(1.25, open) * 0.5 + 0.02; } }
}

// Abhishek afterwards: the same zombie that walks the maze, driven by the film.
export class Dead extends Body {
  constructor() {
    const z = new AbhishekModel(0); z.group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    super(z.group, z.b, { stride: 0.78, side: 0.16, splay: 0.02, ankle: 0.1, slack: 0.03, toes: -0.2, hand: [0.46, 0.82, 0.1] });
  }
}

// His lady friends, who are only ever shadows on glass.
export class Friend extends Body {
  constructor(kind) {
    const D = [['hips', null, [0, 0.92, 0]], ['spine', 'hips', [0, 1.02, 0]], ['chest', 'spine', [0, 1.2, 0]], ['neck', 'chest', [0, 1.37, 0.01]], ['head', 'neck', [0, 1.46, 0]],
      ...['R', 'L'].flatMap((n, i) => { const s = i ? -1 : 1; return [['arm' + n, 'chest', [0.15 * s, 1.32, 0.01]], ['fore' + n, 'arm' + n, [0.195 * s, 1.07, 0.02]], ['hand' + n, 'fore' + n, [0.21 * s, 0.84, -0.02]], ['thigh' + n, 'hips', [0.08 * s, 0.88, 0]], ['shin' + n, 'thigh' + n, [0.085 * s, 0.48, -0.01]], ['foot' + n, 'shin' + n, [0.085 * s, 0.09, 0.02]]]; })];
    const I = Object.fromEntries(D.map(([n], i) => [n, i])), long = kind === 0;
    const prims = [
      ell(I.hips, [0, 0.89, 0.035], [0.15, 0.12, 0.125], 1, 0.06), cap(I.spine, [0, 1.0, 0.012], [0, 1.1, 0.004], 0.076, 0.076, 1, 0.05), ell(I.chest, [0, 1.24, 0], [0.13, 0.12, 0.092], 1, 0.05), ell(I.chest, [0, 1.228, -0.072], [0.105, 0.058, 0.066], 1, 0.035), cap(I.chest, [-0.11, 1.33, 0.01], [0.11, 1.33, 0.01], 0.042, 0.042, 1, 0.04),
      cap(I.neck, [0, 1.34, 0.01], [0, 1.47, 0], 0.036, 0.036, 1, 0.02), ell(I.head, [0, 1.565, 0], [0.068, 0.09, 0.082], 1, 0.02), cap(I.head, [0, 1.565, -0.078], [0, 1.545, -0.092], 0.009, 0.01, 1, 0.012), ell(I.head, [0, 1.51, -0.05], [0.036, 0.03, 0.035], 1, 0.02),
      ...(long ? [ell(I.head, [0, 1.585, 0.025], [0.085, 0.088, 0.088], 1, 0.02), cap(I.head, [0, 1.58, 0.07], [0, 1.34, 0.125], 0.066, 0.058, 1, 0.04), cap(I.chest, [0, 1.33, 0.13], [0, 1.16, 0.15], 0.056, 0.05, 1, 0.03), cap(I.chest, [0, 1.16, 0.15], [0, 1.06, 0.185], 0.045, 0.012, 1, 0.03)]
        : [ell(I.head, [0, 1.59, 0.012], [0.076, 0.082, 0.085], 1, 0.015), ell(I.head, [0, 1.635, 0.1], [0.052, 0.05, 0.05], 1, 0.012)]),
      ...[-0.06, 0, 0.06].map((x) => cap(I.hips, [x, 0.84, 0.02], [x * (long ? 1.7 : 1.2), long ? 0.5 : 0.36, 0.01], 0.1, long ? 0.12 : 0.085, 1, 0.06)), ...(long ? [-0.13, 0.15].map((z) => cap(I.hips, [0, 0.82, z * 0.3], [0, 0.5, z], 0.09, 0.075, 1, 0.05)) : []),
      ...both((s, n) => [cap(I['arm' + n], [0.145 * s, 1.315, 0.01], [0.195 * s, 1.07, 0.02], 0.036, 0.03, 1, 0.03), cap(I['fore' + n], [0.195 * s, 1.07, 0.02], [0.21 * s, 0.85, -0.02], 0.03, 0.021, 1, 0.02), ell(I['hand' + n], [0.212 * s, 0.79, -0.03], [0.018, 0.055, 0.032], 1, 0.015),
        cap(I['thigh' + n], [0.08 * s, 0.86, 0], [0.085 * s, 0.48, -0.01], 0.075, 0.048, 1, 0.03), cap(I['shin' + n], [0.085 * s, 0.48, -0.01], [0.085 * s, 0.1, 0.02], 0.046, 0.028, 1, 0.03), cap(I['foot' + n], [0.085 * s, 0.07, 0.04], [0.09 * s, 0.03, -0.1], 0.028, 0.022, 1, 0.02)]),
    ];
    const geo = sculpt({ prims, min: [-0.32, -0.01, -0.2], max: [0.32, 1.72, 0.28], res: 0.016, bones: D.length, paint: (x, y, z, m, n, o) => { o[0] = o[1] = o[2] = 0; } });
    const r = rig(D), group = new THREE.Group(); group.add(skinned(geo, SHADE, r.list));
    super(group, r.bones, { stride: 0.9, side: 0.085, splay: 0.01, ankle: 0.09, slack: 0.012, toes: -0.1, hand: [0.21, 0.84, 0.03] });
  }
}
export const SHADE = new THREE.MeshBasicMaterial({ color: 0x000000 });
