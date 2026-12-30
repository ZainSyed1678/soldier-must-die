// Other players: a helmeted soldier with goggles, posed with inverse kinematics around the gun.
import * as THREE from 'three';
import { cap, ell, box, sculpt, rig, skinned, aim, reach, limb, fbm, noise, smooth } from './sculpt.js';
import { makePistol, makeRifle, makeSabbal, makeGrout, makeBullets } from './guns.js';
import { COLORS } from '/shared/constants.js';

const CLOTH = 1, VEST = 2, BOOT = 3, HELMET = 4, MASK = 5, GLASS = 6, GLOVE = 7, STRAP = 8, POUCH = 9;
// The game's soldier always has a gun to hold, so it is sculpted with its hands up in front. The film's needs its arms for other
// things: it is sculpted with them held out, or the sleeves would grow into the vest. LIFT is how far out, for the elbow.
const LIFT = [0.146, 0.105, 0];
const defs = (out) => { const s = (n) => (n === 'R' ? 1 : -1); return DEFS.map(([name, parent, p]) => (out && /^(fore|hand)/.test(name) ? [name, parent, [p[0] + LIFT[0] * s(name.at(-1)), p[1] + LIFT[1], p[2]]] : [name, parent, p])); };
const DEFS = [
  ['hips', null, [0, 0.95, 0]],
  ['spine', 'hips', [0, 1.07, 0]],
  ['chest', 'spine', [0, 1.25, 0]],
  ['neck', 'chest', [0, 1.5, 0.005]],
  ['head', 'neck', [0, 1.57, 0]],
  ['armR', 'chest', [0.195, 1.43, 0.005]],
  ['foreR', 'armR', [0.265, 1.175, 0.0]],
  ['handR', 'foreR', [0.17, 1.24, -0.24]],
  ['armL', 'chest', [-0.195, 1.43, 0.005]],
  ['foreL', 'armL', [-0.265, 1.175, 0.0]],
  ['handL', 'foreL', [-0.17, 1.24, -0.24]],
  ['thighR', 'hips', [0.1, 0.92, 0]],
  ['shinR', 'thighR', [0.115, 0.5, -0.015]],
  ['footR', 'shinR', [0.12, 0.1, 0.02]],
  ['thighL', 'hips', [-0.1, 0.92, 0]],
  ['shinL', 'thighL', [-0.115, 0.5, -0.015]],
  ['footL', 'shinL', [-0.12, 0.1, 0.02]],
];

let geo = null, actor = null, mat = null, ghost = null, guns = null, sabbal = null, grout = null, bullets = null;

// Merge a gun's many small parts into one mesh per material.
export function bake(group, skip = []) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), by = new Map();
  const walk = (o) => {
    if (skip.includes(o)) return;
    if (o.isMesh) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!by.has(o.material)) by.set(o.material, []);
      by.get(o.material).push(g);
    }
    o.children.forEach(walk);
  };
  walk(group);
  const out = new THREE.Group();
  for (const [m, list] of by) {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const a = new Float32Array(list.reduce((n, x) => n + x.attributes.position.count * size, 0));
      let i = 0;
      for (const x of list) { a.set(x.attributes[name].array.subarray(0, x.attributes.position.count * size), i); i += x.attributes.position.count * size; }
      g.setAttribute(name, new THREE.BufferAttribute(a, size));
    }
    out.add(new THREE.Mesh(g, m));
  }
  return out;
}

function shape(out = false, res = 0.0155) {
  const [ox, oy] = out ? LIFT : [0, 0];
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i]));
  const both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
  const prims = [
    ell(I.hips, [0, 0.95, 0.01], [0.155, 0.12, 0.115], CLOTH, 0.05),
    cap(I.spine, [0, 1.02, 0], [0, 1.16, 0], 0.135, 0.145, CLOTH, 0.05),
    ell(I.chest, [0, 1.32, 0.0], [0.185, 0.19, 0.125], CLOTH, 0.05),
    cap(I.chest, [-0.15, 1.44, 0.005], [0.15, 1.44, 0.005], 0.072, 0.072, CLOTH, 0.05),
    box(I.chest, [0, 1.29, -0.008], [0.168, 0.168, 0.142], 0.05, VEST, 0.012),       // plate carrier
    box(I.spine, [0, 1.09, -0.004], [0.16, 0.055, 0.138], 0.04, VEST, 0.02),
    ...[-0.105, -0.035, 0.035, 0.105].map((x) => box(I.spine, [x, 1.115, -0.15], [0.029, 0.062, 0.026], 0.01, POUCH, 0.006)),
    box(I.chest, [0.07, 1.36, -0.145], [0.045, 0.034, 0.02], 0.009, POUCH, 0.006),
    box(I.chest, [0, 1.29, 0.17], [0.125, 0.155, 0.05], 0.03, POUCH, 0.012),         // back pack
    cap(I.hips, [-0.13, 1.0, 0], [0.13, 1.0, 0], 0.05, 0.05, STRAP, 0.05),
    cap(I.neck, [0, 1.46, 0.005], [0, 1.57, -0.005], 0.062, 0.056, MASK, 0.03),
    ell(I.head, [0, 1.645, -0.012], [0.079, 0.112, 0.097], MASK, 0.02),
    ell(I.head, [0, 1.6, -0.062], [0.05, 0.045, 0.05], MASK, 0.03),
    ell(I.head, [0, 1.715, 0.008], [0.121, 0.1, 0.139], HELMET, 0.006),
    ell(I.head, [0, 1.675, 0.035], [0.12, 0.078, 0.112], HELMET, 0.02),
    cap(I.head, [-0.06, 1.71, -0.117], [0.06, 1.71, -0.117], 0.014, 0.014, HELMET, 0.03),
    cap(I.head, [-0.034, 1.658, -0.088], [0.034, 1.658, -0.088], 0.029, 0.029, GLASS, 0.004),
    cap(I.head, [-0.085, 1.66, -0.03], [-0.05, 1.659, -0.085], 0.013, 0.015, STRAP, 0.006),
    cap(I.head, [0.085, 1.66, -0.03], [0.05, 1.659, -0.085], 0.013, 0.015, STRAP, 0.006),
    ...both((s, n) => [
      ell(I['arm' + n], [0.2 * s, 1.435, 0.005], [0.078, 0.078, 0.078], CLOTH, 0.04),
      cap(I['arm' + n], [0.2 * s, 1.42, 0.005], [(0.265 + ox) * s, 1.175 + oy, 0], 0.062, 0.05, CLOTH, 0.03),
      cap(I['fore' + n], [(0.265 + ox) * s, 1.175 + oy, 0], [(0.185 + ox) * s, 1.228 + oy, -0.205], 0.049, 0.038, CLOTH, 0.025),
      ell(I['fore' + n], [(0.27 + ox) * s, 1.165 + oy, 0.01], [0.05, 0.05, 0.05], VEST, 0.01),
      ...(out ? [] : [cap(I['hand' + n], [0.176 * s, 1.235, -0.225], [0.16 * s, 1.24, -0.285], 0.034, 0.038, GLOVE, 0.012), cap(I['hand' + n], [0.15 * s, 1.24, -0.29], [0.135 * s, 1.24, -0.32], 0.034, 0.028, GLOVE, 0.02)]),
      cap(I['thigh' + n], [0.095 * s, 0.9, 0.005], [0.115 * s, 0.52, -0.012], 0.09, 0.062, CLOTH, 0.045),
      box(I['thigh' + n], [0.187 * s, 0.76, 0], [0.026, 0.08, 0.055], 0.014, POUCH, 0.01),
      ell(I['shin' + n], [0.116 * s, 0.505, -0.045], [0.056, 0.074, 0.043], VEST, 0.01),
      cap(I['shin' + n], [0.115 * s, 0.49, -0.005], [0.12 * s, 0.27, 0.015], 0.062, 0.058, CLOTH, 0.025),
      cap(I['shin' + n], [0.12 * s, 0.25, 0.015], [0.12 * s, 0.1, 0.02], 0.052, 0.05, BOOT, 0.012),
      cap(I['foot' + n], [0.12 * s, 0.058, 0.035], [0.125 * s, 0.045, -0.125], 0.054, 0.045, BOOT, 0.02),
      box(I['foot' + n], [0.122 * s, 0.015, -0.045], [0.047, 0.016, 0.125], 0.012, BOOT, 0.008),
    ]),
  ];
  const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const C = { a: lin('#4c5040'), b: lin('#30362a'), c: lin('#5d5744'), vest: lin('#23251f'), boot: lin('#17130f'), helm: lin('#3a3f33'), mask: lin('#121314'), glass: lin('#0c1a20'), glove: lin('#161716'), strap: lin('#0f100e') };
  return sculpt({
    prims, min: [-0.36 - ox, -0.02, -0.37], max: [0.36 + ox, 1.86, 0.27], res, bones: DEFS.length,
    paint: (x, y, z, m, n, o) => {
      let c = C.a;
      if (m === CLOTH || m === HELMET) {
        const f = fbm(x * 11, y * 11, z * 11);
        c = m === HELMET ? (f > 0.53 ? C.b : C.helm) : f > 0.56 ? C.b : f < 0.4 ? C.c : C.a;
      } else if (m === VEST) c = C.vest; else if (m === POUCH) c = fbm(x * 9, y * 9, z * 9) > 0.5 ? C.vest : C.b;
      else if (m === BOOT) c = C.boot; else if (m === MASK) c = C.mask; else if (m === GLASS) c = C.glass; else if (m === GLOVE) c = C.glove; else if (m === STRAP) c = C.strap;
      const dirt = 1 - smooth(0.6, 0.1, y) * 0.35 * fbm(x * 14, y * 14, z * 14), k = (0.8 + noise(x * 90, y * 90, z * 90) * 0.4) * dirt;
      o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k;
      if (m === GLASS && n[1] > 0.25) { o[0] += 0.05; o[1] += 0.08; o[2] += 0.1; }
    },
    bump: (x, y, z, m) => (m === CLOTH ? Math.abs(noise(x * 17, y * 22, z * 17) - 0.5) * 0.03 : m === VEST || m === POUCH ? (Math.abs(((y * 26) % 1) - 0.5) < 0.12 ? 0.0022 : 0) : 0),
  });
}

function build() {
  geo = shape();
  mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.9, 1.9, 1.9), vertexColors: true, roughness: 0.82, metalness: 0 });
  // The through-the-wall outline: bright at the edges, drawn over everything.
  ghost = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 }, tint: { value: new THREE.Color(1, 0.22, 0.1) } },
    vertexShader: `#include <common>
      #include <skinning_pars_vertex>
      varying vec3 vN; varying vec3 vV;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 p = modelViewMatrix * vec4(transformed, 1.0); vN = normalize(normalMatrix * objectNormal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform float k; uniform vec3 tint; varying vec3 vN; varying vec3 vV;
      void main(){ float r = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(tint * (0.55 + 3.2 * r * r) * k, 1.0); }`,
  });
  guns = [bake(makePistol()), bake(makeRifle())]; sabbal = bake(makeSabbal()); grout = makeGrout(); bullets = bake(makeBullets());
}

// A gloved right hand with fingers, at the wrist: fingers along -z, thumb up. For the film, which gets close enough to see them.
export function glove(pointing) {
  const y = [0.028, 0.0095, -0.0095, -0.027], p = [cap(0, [0, 0, 0.035], [0, 0, -0.012], 0.036, 0.031, STRAP, 0.006), box(0, [0, 0, -0.045], [0.0155, 0.037, 0.04], 0.013, GLOVE, 0.014)];
  const finger = (...l) => l.slice(1).forEach((b, i) => p.push(cap(0, l[i], b, 0.0112 - i * 0.0008, 0.0104 - i * 0.0008, GLOVE, 0.004)));
  y.forEach((h, i) => { if (!pointing) finger([0, h, -0.08], [-0.004, h * 1.06, -0.116], [-0.02, h, -0.143], [-0.038, h * 0.95, -0.152]); else if (!i) finger([0, h, -0.08], [0, h, -0.122], [-0.002, h, -0.164]); else finger([0, h, -0.08], [-0.008, h, -0.106], [-0.038, h, -0.106], [-0.044, h, -0.08]); });
  if (pointing) finger([-0.008, 0.03, -0.026], [-0.032, 0.036, -0.058], [-0.052, 0.014, -0.082]); else finger([-0.005, 0.03, -0.022], [-0.018, 0.052, -0.055], [-0.026, 0.051, -0.086]);
  const c = [0.022, 0.023, 0.022], s = [0.015, 0.016, 0.013];
  return sculpt({ prims: p, min: [-0.075, -0.055, -0.19], max: [0.05, 0.085, 0.085], res: 0.0052, bump: (x, y, z) => noise(x * 70, y * 70, z * 70) * 0.003, paint: (x, y, z, m, n, o) => { const k = 0.7 + noise(x * 160, y * 160, z * 160) * 0.6, q = m === STRAP ? s : c; o[0] = q[0] * k; o[1] = q[1] * k; o[2] = q[2] * k; } });
}
export const warmSoldier = () => { if (!geo) build(); return geo; };
export const heldGun = (w) => { warmSoldier(); return guns[w].clone(); };
export const heldSabbal = () => { warmSoldier(); return sabbal.clone(); };
export const heldGrout = () => { warmSoldier(); return grout.clone(); };
export const looseBullets = () => { warmSoldier(); return bullets.clone(); };

const BAR = 0.56;
const V = () => new THREE.Vector3();
const t1 = V(), t2 = V(), t3 = V(), grip = V(), off = V(), fwd = V(), right = V(), up = new THREE.Vector3(0, 1, 0);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class SoldierModel {
  constructor(id, acting = false) {
    if (!geo) build(); if (acting) actor ||= shape(true, 0.0135);
    const r = rig(defs(acting));
    this.b = r.bones;
    this.root = new THREE.Group();
    this.mesh = skinned(acting ? actor : geo, mat, r.list);
    this.root.add(this.mesh);
    this.ghost = new THREE.SkinnedMesh(geo, ghost.clone());
    this.ghost.bind(this.mesh.skeleton, this.mesh.bindMatrix);
    this.ghost.frustumCulled = false; this.ghost.renderOrder = 20; this.ghost.visible = false;
    this.root.add(this.ghost);
    const tint = new THREE.MeshStandardMaterial({ color: COLORS[id], roughness: 0.75, emissive: COLORS[id], emissiveIntensity: 0.05 });
    const band = (bone, r1, h, x, y, z, rx, rz, sx = 1) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r1, h, 20, 1, true), tint); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.scale.x = sx; this.b[bone].add(m); };
    const [ox, oy, oa] = acting ? [0.084, -0.061, 0.94] : [0.028, -0.1, 0.26];
    band('armR', 0.066, 0.055, ox, oy, 0, 0, oa);
    band('armL', 0.066, 0.055, -ox, oy, 0, 0, -oa);
    band('head', 0.1305, 0.02, 0, 0.127, 0.008, 0, 0, 0.94);
    this.arms = [limb(this.b.armR, this.b.foreR, this.b.handR), limb(this.b.armL, this.b.foreL, this.b.handL)];
    this.legs = [limb(this.b.thighR, this.b.shinR, this.b.footR), limb(this.b.thighL, this.b.shinL, this.b.footL)];
    this.gun = new THREE.Group();
    this.guns = [heldGun(0), heldGun(1)];
    this.guns.forEach((g) => this.gun.add(g));
    this.root.add(this.gun);
    this.sabbal = heldSabbal(); this.sabbal.position.set(0, 0.05, 0.245); this.sabbal.rotation.set(Math.PI / 2, 0.6, 0, 'ZXY'); this.b.chest.add(this.sabbal);     // slung across the back
    this.sack = heldGrout(); this.sack.position.set(0, 0.03, 0.16); this.sack.rotation.set(Math.PI / 2, 0, 0); this.b.chest.add(this.sack);
    // health bar: a dark strip and a fill that shrinks towards its left end
    const strip = (color, h, order) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color, transparent: true, depthWrite: false, fog: false })); s.position.y = 2.06; s.scale.set(BAR, h, 1); s.renderOrder = order; this.root.add(s); return s; };
    this.bar = [strip(0x4a4d50, 0.05, 10), strip(0xe2ddd0, 0.036, 11)];
    this.phase = 0; this.care = 0; this.dead = 0; this.kick = 0; this.lx = 0; this.lz = 0; this.vx = 0; this.vz = 0; this.legYaw = 0; this.move = 0; this.rl = 0;
    this.root.visible = false;
  }

  muzzle(out) { return out.set(0, this.w ? 0.054 : 0.0275, this.w ? -0.74 : -0.175).applyMatrix4(this.gun.matrixWorld); }
  reset(x, z, yaw) { this.lx = x; this.lz = z; this.vx = this.vz = 0; this.dead = 0; this.legYaw = yaw; this.deadT = 0; }
  die(angle) { this.dead = 1; this.deadT = 0; this.fall = angle; }

  // hp 0..1, or nothing to hide it; `show` fades it out with the soldier
  health(hp, show = 0) {
    const [back, fill] = this.bar, on = hp > 0 && show > 0.01;
    back.visible = fill.visible = on;
    if (!on) return;
    fill.scale.x = (BAR - 0.026) * hp; fill.center.x = 0.5 / hp;
    fill.material.color.set(hp <= 0.35 ? 0xff5a45 : 0xe2ddd0); back.material.opacity = 0.7 * show; fill.material.opacity = 0.9 * show;
  }

  // s: { x, z, yaw, pitch, w, reload, sabbal, grout }
  update(dt, s) {
    const b = this.b;
    const vx = (s.x - this.lx) / Math.max(dt, 1e-3), vz = (s.z - this.lz) / Math.max(dt, 1e-3);
    if (Math.hypot(vx, vz) < 12) { this.vx = damp(this.vx, vx, 14, dt); this.vz = damp(this.vz, vz, 14, dt); }
    this.lx = s.x; this.lz = s.z; this.w = s.w;
    const speed = this.dead ? 0 : Math.hypot(this.vx, this.vz);
    this.move = damp(this.move, Math.min(1, speed / 1.2), 12, dt);
    const slow = speed < 2.6;
    this.care = damp(this.care, speed > 0.4 && slow ? 1 : 0, 9, dt);                      // slowly: upright, short steps, feet barely off the floor
    this.phase = (this.phase + (speed * dt) / (slow ? 1.7 : 3.1)) % 1;
    this.kick = damp(this.kick, 0, 16, dt);
    this.rl = damp(this.rl, s.reload ? 1 : 0, 9, dt);
    this.guns[0].visible = s.w === 0; this.guns[1].visible = s.w === 1; this.sabbal.visible = !!s.sabbal; this.sack.visible = !!s.grout;

    fwd.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)); right.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    // Hips face the way the legs run, within reason.
    let ly = s.yaw;
    if (speed > 0.6) { let d = wrap(Math.atan2(-this.vx, -this.vz) - s.yaw); if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI); ly = s.yaw + THREE.MathUtils.clamp(d, -0.8, 0.8); }
    this.legYaw += wrap(ly - this.legYaw) * (1 - Math.exp(-10 * dt));
    const hipTurn = wrap(this.legYaw - s.yaw);

    const run = this.move * (1 - this.care), bob = Math.abs(Math.cos(this.phase * Math.PI * 2)) * 0.055 * run;
    const root = this.root;
    root.position.set(s.x, 0, s.z);
    root.quaternion.identity();
    let hipY = 0.93 - run * 0.03 + bob - 0.03;
    let lean = -(run * 0.16 + this.care * 0.04);

    if (this.dead) {
      this.deadT += dt;
      const k = Math.min(1, this.deadT / 0.62), e = k * k * (1.9 - 0.9 * k), knees = Math.sin(Math.min(1, k * 1.2) * Math.PI) * 0.4;
      root.quaternion.setFromAxisAngle(t1.set(Math.cos(this.fall), 0, -Math.sin(this.fall)), e * 1.5);
      root.position.y = 0.1 * k;
      hipY = 0.93 - knees; lean = 0.15 * k;
    }
    b.hips.position.set(0, hipY, 0);
    b.hips.quaternion.setFromEuler(eul.set(0, this.legYaw, 0));
    b.spine.quaternion.setFromEuler(eul.set(lean * 0.6, -hipTurn * 0.5, 0, 'YXZ'));
    b.chest.quaternion.setFromEuler(eul.set(lean * 0.4 + s.pitch * 0.25, -hipTurn * 0.5 - 0.22, Math.sin(this.phase * Math.PI * 2) * 0.05 * run, 'YXZ'));
    b.neck.quaternion.setFromEuler(eul.set(s.pitch * 0.3 - lean * 0.5, 0.12, 0, 'YXZ'));
    b.head.quaternion.setFromEuler(eul.set(s.pitch * 0.4 - lean * 0.4, 0.1, s.w && !this.dead ? 0.12 : 0, 'YXZ'));
    root.updateMatrixWorld(true);

    // legs
    const stance = 0.4 + this.care * 0.18, swing = 0.5 * this.move * (1 - this.care * 0.4);
    const mx = speed > 0.1 ? this.vx / speed : 0, mz = speed > 0.1 ? this.vz / speed : 0;
    this.legs.forEach((l, i) => {
      const side = i ? -1 : 1, p = (this.phase + (i ? 0.5 : 0)) % 1;
      let along, y = 0.1;
      if (p < stance) along = 0.5 - p / stance;
      else { const k = (p - stance) / (1 - stance); along = -0.5 + k * k * (3 - 2 * k); y += Math.sin(k * Math.PI) * (0.07 + 0.23 * run) * this.move; }
      if (this.dead) { along = 0; y = 0.1 + (i ? 0.05 : 0); }
      const hx = Math.cos(this.legYaw) * 0.12 * side, hz = -Math.sin(this.legYaw) * 0.12 * side, st = (1 - this.move) * (i ? 0.13 : -0.11);
      t1.set(hx + mx * along * swing * 2 + fwd.x * st, y, hz + mz * along * swing * 2 + fwd.z * st);
      root.localToWorld(t1);
      t3.set(-Math.sin(this.legYaw), 0.1, -Math.cos(this.legYaw)).applyQuaternion(root.quaternion);
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3);
      const foot = i ? b.footL : b.footR;
      foot.parent.getWorldQuaternion(qa).invert();
      qb.setFromEuler(eul.set(p >= stance && !this.dead ? -0.7 * Math.sin(((p - stance) / (1 - stance)) * Math.PI) * this.move : 0, this.legYaw, 0, 'YXZ'));
      foot.quaternion.copy(qa).multiply(root.quaternion).multiply(qb);
    });

    // gun, then both hands onto it
    const g = this.gun, pi = s.pitch;
    qb.setFromEuler(eul.set(pi + this.kick * 0.12 - this.rl * 0.5 - (this.dead ? 0.8 * Math.min(1, this.deadT * 3) : 0), s.yaw + this.rl * 0.35, this.rl * 0.5, 'YXZ'));
    grip.set(s.w ? 0.115 : 0.05, hipY + (s.w ? 0.41 : 0.47) - this.rl * 0.08, s.w ? -0.17 : -0.44);
    off.set(0, 0, this.kick * 0.05);
    t1.set(0, Math.sin(pi) * 0.42, -Math.cos(pi) * 0.02);
    g.position.set(0, grip.y, 0).addScaledVector(right, grip.x).addScaledVector(fwd, -grip.z - off.z).add(t1);
    g.quaternion.copy(qb);
    g.updateMatrixWorld(true);
    const drop = this.dead ? Math.min(1, this.deadT * 2.4) : 0;
    this.arms.forEach((l, i) => {
      const s1 = i ? -1 : 1;
      if (i === 0) t1.set(0.004, -0.035, 0.045); else if (s.w) t1.set(-0.005, -0.012, -0.27 + this.rl * 0.22); else t1.set(-0.028, -0.05 - this.rl * 0.1, 0.04);
      t1.applyMatrix4(g.matrixWorld);
      if (drop) { t2.set(0.62 * s1, 1.35 - i * 0.25, i ? 0.05 : -0.2).applyEuler(eul.set(0, s.yaw, 0)); root.localToWorld(t2); t1.lerp(t2, drop); }
      t3.copy(right).multiplyScalar(s1 * 0.75).addScaledVector(up, -1).addScaledVector(fwd, -0.2).applyQuaternion(root.quaternion);
      l.up.updateWorldMatrix(false, true);
      reach(l, t1, t3);
    });
    if (this.dead) g.visible = this.deadT < 0.05; else g.visible = true;
    if (s.flash !== undefined) { this.ghost.visible = s.flash > 0; this.ghost.material.uniforms.k.value = s.flash; }
  }
}
