// Varman: grey curls, a full beard, a dark vest, long strings of beads and a wide green lungi, dancing by a bare bulb
// with his music box. The moves are the ones from the film: one forearm level across the chest while the other fist
// drops to the hip, swapping on the beat, feet wide, and a toe turned out.
import * as THREE from 'three';
import { VARMAN } from '/shared/constants.js';
import { cap, ell, box, cut, within, sculpt, tubes, rig, skinned, reach, limb, fbm, noise, smooth } from './sculpt.js';

const SKIN = 1, VEST = 2, LUNGI = 3, HAIR = 4, BEARD = 5, SANDAL = 6, LIP = 7;
const DEFS = [
  ['hips', null, [0, 0.93, 0]], ['spine', 'hips', [0, 1.04, 0]], ['chest', 'spine', [0, 1.24, 0]], ['neck', 'chest', [0, 1.45, 0.01]], ['head', 'neck', [0, 1.54, 0]],
  ...['R', 'L'].flatMap((n, i) => {
    const s = i ? -1 : 1;
    return [
      ['arm' + n, 'chest', [0.2 * s, 1.4, 0.01]], ['fore' + n, 'arm' + n, [0.265 * s, 1.12, 0.02]], ['hand' + n, 'fore' + n, [0.29 * s, 0.86, -0.02]],
      ['thigh' + n, 'hips', [0.1 * s, 0.89, 0]], ['shin' + n, 'thigh' + n, [0.155 * s, 0.49, -0.015]], ['foot' + n, 'shin' + n, [0.175 * s, 0.09, 0.02]],
    ];
  }),
];
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const C = {
  skin: lin('#765640'), deep: lin('#3f2c20'), warm: lin('#8b6850'), vest: lin('#3a3e31'), dark: lin('#1d2018'), lungi: lin('#2a5450'), fold: lin('#0b1f1e'), hem: lin('#77683c'),
  hair: lin('#35322f'), grey: lin('#645f57'), black: lin('#171412'), lip: lin('#6b3a30'), sandal: lin('#1c1410'),
};
const mix = (o, a, t) => { o[0] += (a[0] - o[0]) * t; o[1] += (a[1] - o[1]) * t; o[2] += (a[2] - o[2]) * t; };
const set = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; };
const EYE_Y = 1.652, EYE_X = 0.033;

let made = null;
function build() {
  const I = Object.fromEntries(DEFS.map(([n], i) => [n, i])), both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
  const flesh = (x, y, z, o) => {
    const f = fbm(x * 12, y * 12, z * 12), g = noise(x * 90, y * 90, z * 90);
    set(o, C.skin, 0.85 + g * 0.28); mix(o, C.warm, smooth(0.5, 0.72, f) * 0.5); mix(o, C.deep, smooth(0.45, 0.28, f) * 0.45);
  };

  // --- bare arms, the vest, shins and sandals
  const body = [
    ell(I.hips, [0, 0.94, 0.0], [0.155, 0.09, 0.115], VEST, 0.04),
    cap(I.spine, [0, 1.0, 0.0], [0, 1.13, -0.005], 0.142, 0.145, VEST, 0.05), ell(I.spine, [0, 1.05, -0.05], [0.125, 0.11, 0.095], VEST, 0.05),       // a bit of belly
    ell(I.chest, [0, 1.27, 0.0], [0.178, 0.15, 0.115], VEST, 0.05),
    cap(I.chest, [-0.1, 1.38, 0.012], [0.1, 1.38, 0.012], 0.066, 0.066, SKIN, 0.045),
    cap(I.neck, [0, 1.41, 0.015], [0, 1.53, 0.0], 0.062, 0.058, SKIN, 0.03),
    ...both((s, n) => [
      cap(I.chest, [0.098 * s, 1.35, -0.082], [0.108 * s, 1.462, 0.012], 0.024, 0.026, VEST, 0.01), cap(I.chest, [0.108 * s, 1.462, 0.012], [0.1 * s, 1.34, 0.095], 0.026, 0.024, VEST, 0.01),   // shoulder straps
      ell(I['arm' + n], [0.192 * s, 1.392, 0.01], [0.056, 0.058, 0.058], SKIN, 0.035),
      cap(I['arm' + n], [0.21 * s, 1.36, 0.01], [0.262 * s, 1.14, 0.018], 0.045, 0.037, SKIN, 0.03),
      cap(I['fore' + n], [0.264 * s, 1.13, 0.02], [0.27 * s, 1.05, 0.012], 0.038, 0.041, SKIN, 0.02), cap(I['fore' + n], [0.27 * s, 1.06, 0.012], [0.288 * s, 0.885, -0.016], 0.04, 0.027, SKIN, 0.02),
      ell(I['hand' + n], [0.29 * s, 0.835, -0.02], [0.031, 0.042, 0.042], SKIN, 0.012),                       // loose fists
      ...[-0.05, -0.028, -0.006, 0.015].map((z) => cap(I['hand' + n], [0.303 * s, 0.822, z], [0.281 * s, 0.797, z], 0.0125, 0.012, SKIN, 0.005)),
      cap(I['hand' + n], [0.277 * s, 0.85, -0.055], [0.266 * s, 0.812, -0.05], 0.0125, 0.011, SKIN, 0.006),
      cap(I['shin' + n], [0.157 * s, 0.47, -0.01], [0.165 * s, 0.33, 0.012], 0.055, 0.056, SKIN, 0.03), cap(I['shin' + n], [0.165 * s, 0.33, 0.012], [0.175 * s, 0.1, 0.02], 0.054, 0.036, SKIN, 0.03),
      cap(I['foot' + n], [0.175 * s, 0.06, 0.045], [0.186 * s, 0.045, -0.1], 0.036, 0.034, SKIN, 0.02),
      box(I['foot' + n], [0.182 * s, 0.014, -0.035], [0.052, 0.014, 0.125], 0.012, SANDAL, 0.004),
      cap(I['foot' + n], [0.14 * s, 0.04, -0.075], [0.226 * s, 0.04, -0.06], 0.026, 0.026, SANDAL, 0.006), cap(I['foot' + n], [0.183 * s, 0.075, -0.06], [0.181 * s, 0.07, -0.03], 0.018, 0.02, SANDAL, 0.02),
    ]),
  ];
  const creases = (x, y, z) => Math.abs(noise(x * 13 + y * 6, y * 20, z * 13) - 0.5);
  const bodyGeo = sculpt({
    prims: body, min: [-0.36, -0.01, -0.22], max: [0.36, 1.58, 0.2], res: 0.0165, bones: DEFS.length,
    bump: (x, y, z, m) => (m === VEST ? creases(x, y, z) * 0.03 : m === SKIN ? noise(x * 40, y * 40, z * 40) * 0.005 : 0),
    paint: (x, y, z, m, n, o) => {
      const g = noise(x * 90, y * 90, z * 90), f = fbm(x * 8, y * 8, z * 8);
      if (m === SKIN) { flesh(x, y, z, o); if (y > 1.24 && y < 1.4 && z < -0.05) mix(o, C.black, smooth(0.5, 0.72, noise(x * 60, y * 26, 3)) * smooth(0.1, 0.03, Math.abs(x)) * 0.5); return; }
      if (m === SANDAL) { set(o, C.sandal, 0.7 + g * 0.8); return; }
      set(o, C.vest, 0.8 + g * 0.35); mix(o, C.dark, smooth(0.42, 0.68, f) * 0.6 + smooth(0.08, 0, creases(x, y, z)) * 0.5);
      const v = 1.33 + Math.abs(x) * 0.9; if (z < 0 && y > v && Math.abs(x) < 0.085) flesh(x, y, z, o);              // the neckline
    },
  });

  // --- the lungi: wide over both legs, with cloth hanging between them, cut off level at the calves
  const pleat = (x, z) => 1 - Math.abs(Math.sin(Math.atan2(z, x) * 8 + noise(x * 5, 1, z * 5) * 3));
  const lungi = [
    ell(I.hips, [0, 0.925, 0.0], [0.178, 0.085, 0.14], LUNGI, 0.05), cap(I.hips, [-0.06, 0.955, -0.125], [0.05, 0.93, -0.14], 0.03, 0.034, LUNGI, 0.02),       // tied in front
    cap(I.hips, [0, 0.84, 0.0], [0, 0.42, 0.0], 0.14, 0.13, LUNGI, 0.09),
    ...both((s, n) => [cap(I['thigh' + n], [0.085 * s, 0.86, 0.0], [0.14 * s, 0.5, -0.01], 0.108, 0.118, LUNGI, 0.07), cap(I['shin' + n], [0.145 * s, 0.48, -0.01], [0.17 * s, 0.2, 0.015], 0.12, 0.172, LUNGI, 0.07)]),
    cut(box(I.hips, [0, 0.12, 0], [0.7, 0.15, 0.6], 0.001, LUNGI, 0.008)),
  ];
  const lungiGeo = sculpt({
    prims: lungi, min: [-0.42, 0.2, -0.27], max: [0.42, 1.04, 0.25], res: 0.019, bones: DEFS.length,
    bump: (x, y, z) => pleat(x, z) * 0.042 * smooth(0.96, 0.6, y) + creases(x, y, z) * 0.022,
    paint: (x, y, z, m, n, o) => {
      const g = noise(x * 90, y * 90, z * 90), p = pleat(x, z);
      if (n[1] < -0.7 && y < 0.3) { set(o, C.fold, 0.4); return; }                                                  // up the inside
      set(o, C.lungi, 0.75 + g * 0.35); mix(o, C.fold, smooth(0.5, 0.0, p) * smooth(1, 0.72, y) * 0.9); mix(o, C.fold, 0.35 * noise(x * 9, y * 5, z * 9));
      if (y < 0.325 && y > 0.29) mix(o, C.hem, 0.75);
      if (y > 0.93) mix(o, C.fold, 0.35 * smooth(0.45, 0.6, noise(x * 20, y * 70, z * 20)));
    },
  });

  // --- the head
  const curls = (x, y, z) => Math.abs(noise(x * 46, y * 46, z * 46) - 0.5) * 2;
  const head = [
    cap(I.neck, [0, 1.46, 0.01], [0, 1.55, 0.0], 0.06, 0.058, SKIN, 0.03),
    ell(I.head, [0, 1.672, 0.005], [0.08, 0.098, 0.094], SKIN, 0.03), ell(I.head, [0, 1.6, -0.022], [0.064, 0.074, 0.074], SKIN, 0.04),
    cap(I.head, [-0.045, 1.678, -0.074], [0.045, 1.678, -0.074], 0.0165, 0.0165, SKIN, 0.02),                       // the brow
    cap(I.head, [0, 1.664, -0.088], [0, 1.62, -0.108], 0.0115, 0.0165, SKIN, 0.014), ell(I.head, [0, 1.616, -0.102], [0.024, 0.0125, 0.0165], SKIN, 0.01),
    ...both((s) => [
      ell(I.head, [0.043 * s, 1.626, -0.066], [0.026, 0.021, 0.026], SKIN, 0.02), ell(I.head, [0.083 * s, 1.638, 0.012], [0.012, 0.028, 0.019], SKIN, 0.008),
      cut(ell(I.head, [EYE_X * s, EYE_Y, -0.09], [0.0185, 0.0115, 0.0165], SKIN, 0.008)),
      cap(I.head, [0.016 * s, 1.678, -0.092], [0.055 * s, 1.681, -0.076], 0.0075, 0.006, HAIR, 0.004),              // eyebrows
      cap(I.head, [0.006 * s, 1.594, -0.1], [0.042 * s, 1.576, -0.082], 0.0125, 0.0095, BEARD, 0.006),              // moustache
      cap(I.head, [0.07 * s, 1.625, -0.012], [0.058 * s, 1.56, -0.032], 0.02, 0.026, BEARD, 0.014),
    ]),
    cap(I.head, [-0.017, 1.578, -0.094], [0.017, 1.578, -0.094], 0.0085, 0.0085, LIP, 0.003),
    ell(I.head, [0, 1.545, -0.058], [0.056, 0.036, 0.047], BEARD, 0.02), ell(I.head, [0, 1.515, -0.066], [0.036, 0.034, 0.03], BEARD, 0.02),
    ell(I.head, [0, 1.722, 0.022], [0.093, 0.066, 0.095], HAIR, 0.008), ell(I.head, [0, 1.665, 0.05], [0.088, 0.07, 0.066], HAIR, 0.01), ell(I.head, [0.01, 1.758, -0.035], [0.064, 0.03, 0.045], HAIR, 0.014),
  ];
  const headGeo = sculpt({
    prims: head, min: [-0.115, 1.44, -0.145], max: [0.115, 1.81, 0.135], res: 0.0068, bones: DEFS.length,
    bump: (x, y, z, m) => (m === HAIR ? curls(x, y, z) * 0.026 : m === BEARD ? noise(x * 110, y * 45, z * 90) * 0.016 : noise(x * 60, y * 60, z * 60) * 0.004),
    paint: (x, y, z, m, n, o) => {
      const g = noise(x * 120, y * 120, z * 120);
      if (m === HAIR) { set(o, C.black); mix(o, C.hair, smooth(0.1, 0.5, curls(x, y, z))); mix(o, C.grey, smooth(0.45, 0.9, curls(x, y, z)) * 0.75 + smooth(0.6, 0.8, g) * 0.2); return; }
      if (m === BEARD) { set(o, C.grey, 0.6 + g * 0.6); mix(o, C.black, smooth(0.5, 0.25, noise(x * 100, y * 40, z * 80)) * 0.6 * smooth(1.52, 1.58, y)); return; }
      if (m === LIP) { set(o, C.lip, 0.8 + g * 0.3); return; }
      flesh(x, y, z, o);
      const e = Math.min(Math.hypot(x - EYE_X, y - EYE_Y), Math.hypot(x + EYE_X, y - EYE_Y)); if (z < -0.05) mix(o, C.deep, smooth(0.033, 0.018, e) * 0.7);
      if (y > 1.68 && z < -0.05) mix(o, C.deep, smooth(0.1, 0.0, Math.abs(noise(2, y * 85, 5) - 0.5)) * 0.4);        // lines on his forehead
      if (y < 1.6 && z < -0.02) mix(o, C.black, smooth(0.45, 0.65, g) * 0.35);
    },
  });

  // Three strings of beads, longer and longer. They hang from the neck joint's rest place, on the chest bone.
  const string = (w, low, sway) => Array.from({ length: 61 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2, s = Math.sin(a), k = (1 - Math.cos(a)) / 2, y = 1.47 - 1.24 - (Math.max(0, k - 0.24) / 0.76) ** 1.1 * low;       // round the neck, over the shoulders, down the front
    const z = 0.09 - smooth(0, 0.45, k) * 0.165 - smooth(0.4, 1, k) * 0.05;
    return [s * w * (0.62 + 0.38 * Math.sin(k * Math.PI)) + sway * k, y, z, i % 2 ? 0.0072 : 0.0034];
  });
  const beads = tubes([string(0.09, 0.2, 0.004), string(0.1, 0.29, -0.012), string(0.108, 0.38, 0.01)], 6, (k, d, o, w) => set(o, [lin('#4a2a17'), lin('#5e1f16'), lin('#7a6233')][w], 0.8 + 0.4 * d.y));

  // His music box, and the bulb he dances under.
  const part = (w, h, d, x, y, z, hex, r = 0.6) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: hex, roughness: r })); m.position.set(x, y, z); return m; };
  const radio = new THREE.Group(), rim = new THREE.MeshStandardMaterial({ color: 0x8d9094, metalness: 0.7, roughness: 0.35 }), cone = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 });
  radio.add(part(0.44, 0.23, 0.12, 0, 0.125, 0, 0x7c1f1a), part(0.4, 0.05, 0.005, 0, 0.205, -0.062, 0xb9b09a), part(0.12, 0.085, 0.006, 0, 0.115, -0.062, 0x24262b, 0.3), part(0.3, 0.014, 0.018, 0, 0.3, 0, 0x2a2b2f), part(0.014, 0.07, 0.018, 0.145, 0.27, 0, 0x2a2b2f), part(0.014, 0.07, 0.018, -0.145, 0.27, 0, 0x2a2b2f));
  for (const s of [1, -1]) { const a = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.008, 8, 24), rim), b = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.03, 0.02, 20).rotateX(Math.PI / 2), cone); a.position.set(0.137 * s, 0.108, -0.062); b.position.set(0.137 * s, 0.108, -0.058); b.name = 'cone'; radio.add(a, b); }
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 3, 0.7) })); led.position.set(0.18, 0.205, -0.066); radio.add(led);
  made = {
    bodyGeo, lungiGeo, headGeo, beads, radio,
    mat: new THREE.MeshStandardMaterial({ color: new THREE.Color(1.35, 1.35, 1.35), vertexColors: true, roughness: 0.78 }),
    eye: new THREE.SphereGeometry(0.0145, 14, 10), pupil: new THREE.SphereGeometry(0.0068, 10, 8), lid: new THREE.SphereGeometry(0.0158, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.46),
    lidMat: new THREE.MeshStandardMaterial({ color: 0x5a3c2a, roughness: 0.8 }), white: new THREE.MeshStandardMaterial({ color: 0x9d9382, roughness: 0.3 }), black: new THREE.MeshStandardMaterial({ color: 0x140c07, roughness: 0.25 }),
  };
}
export function warmVarman() { if (!made) build(); }

const V = () => new THREE.Vector3(), t1 = V(), t2 = V(), t3 = V(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler();
const WARM = new THREE.Color(0xffcb8a), GREEN = new THREE.Color(0xbdf59a);

export class VarmanModel {
  constructor(glow) {
    warmVarman();
    const r = rig(DEFS), b = this.b = r.bones, m = made, g = this.group = new THREE.Group();
    this.mesh = skinned(m.bodyGeo, m.mat, r.list); this.mesh.castShadow = true; g.add(this.mesh);
    for (const geo of [m.lungiGeo, m.headGeo]) { const s = new THREE.SkinnedMesh(geo, m.mat); s.bind(this.mesh.skeleton, this.mesh.bindMatrix); s.frustumCulled = false; s.castShadow = true; this.mesh.add(s); }
    b.chest.add(new THREE.Mesh(m.beads, m.mat));
    for (const s of [1, -1]) { const e = new THREE.Mesh(m.eye, m.white), p = new THREE.Mesh(m.pupil, m.black); e.position.set(EYE_X * s, EYE_Y - 1.54, -0.0725); p.position.set(0, -0.0025, -0.0095); const lid = new THREE.Mesh(m.lid, m.lidMat); lid.rotation.x = -0.5; e.add(p, lid); b.head.add(e); }
    this.arms = [limb(b.armR, b.foreR, b.handR), limb(b.armL, b.foreL, b.handL)]; this.legs = [limb(b.thighR, b.shinR, b.footR), limb(b.thighL, b.shinL, b.footL)];
    this.radio = m.radio; this.radio.position.set(-0.62, 0, -0.3); this.radio.rotation.y = 0.5; g.add(this.radio);
    this.cones = this.radio.children.filter((c) => c.name === 'cone');

    // One lamp, hanging in front of him, that flares green on the beat like the film's. It never leaves the scene, only goes dark.
    this.lamp = new THREE.SpotLight(0xffffff, 0, 7, 0.72, 0.55, 1); this.lamp.castShadow = true; this.lamp.shadow.mapSize.set(512, 512); this.lamp.shadow.camera.near = 0.15; this.lamp.shadow.bias = -0.003; this.lamp.shadow.normalBias = 0.02; this.lamp.shadow.autoUpdate = false;
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.bulb.position.set(0, 2.62, -1.25);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.62, 5), new THREE.MeshBasicMaterial({ color: 0x050505 })); wire.position.set(0, 2.95, -1.25);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffcb8a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); this.halo.position.copy(this.bulb.position); this.halo.scale.setScalar(0.7);
    g.add(this.bulb, wire, this.halo); g.visible = false; this.time = this.skipped = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
  }

  hide() { this.group.visible = false; this.lamp.intensity = 0; }

  // `song`: how far into his song he is, in seconds. `close`: near enough for his shadow to be worth redrawing every frame.
  update(dt, x, z, yaw, song, close = true) {
    const { b, group: g } = this, first = !g.visible;
    this.time = song; if (close || first || ++this.skipped > 8) { this.lamp.shadow.needsUpdate = true; this.skipped = 0; }
    g.visible = true; g.position.set(x, 0, z); g.rotation.y = yaw;
    const beat = this.time / VARMAN.beat, a = beat * Math.PI, turn = Math.floor(beat / 8), pump = turn % 3 === 2 ? 1 : 0;   // every third phrase he leaves the rolling and shakes a fist
    this.pump = first ? pump : this.pump + (pump - this.pump) * (1 - Math.exp(-7 * dt));
    const s1 = Math.sin(a), sw = Math.tanh(2.4 * s1) / 0.984, dip = Math.abs(Math.cos(a)), side = Math.floor(beat / 4) % 2 ? -1 : 1, P = this.pump;

    b.hips.position.set(s1 * 0.055, 0.845 - dip * 0.05, 0.02);
    b.hips.quaternion.setFromEuler(eul.set(-0.06, s1 * 0.16, s1 * -0.07, 'YXZ'));
    b.spine.quaternion.setFromEuler(eul.set(-0.06 - dip * 0.04, sw * -0.14, s1 * 0.05, 'YXZ'));
    b.chest.quaternion.setFromEuler(eul.set(-0.05, sw * -0.26, s1 * 0.07, 'YXZ'));
    b.neck.quaternion.setFromEuler(eul.set(0.02, sw * 0.16, s1 * -0.05, 'YXZ'));
    b.head.quaternion.setFromEuler(eul.set(0.08 - dip * 0.14, sw * 0.16, Math.sin(a * 0.5) * 0.12, 'YXZ'));
    g.updateMatrixWorld(true);

    const put = (v, out, up, ahead) => g.localToWorld(v.set(out, up, -ahead)), way = (v, out, up, ahead) => v.set(out, up, -ahead).applyQuaternion(g.quaternion);
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1, mine = side === s, tap = mine ? dip * dip : 0;                                              // the free foot: heel down, toe swinging out
      put(t1, (0.31 + tap * 0.03) * s, 0.09 + tap * 0.035, (mine ? 0.06 : -0.02));
      l.up.updateWorldMatrix(false, true); reach(l, t1, way(t3, 0.75 * s, 0.1, 1));
      const foot = i ? b.footL : b.footR; foot.parent.getWorldQuaternion(qa).invert(); foot.quaternion.copy(qa).multiply(g.quaternion).multiply(qb.setFromEuler(eul.set(tap * 0.38, (-0.42 - tap * 0.35) * s, 0, 'YXZ')));
    });
    this.arms.forEach((l, i) => {
      const s = i ? -1 : 1, up = (1 + sw * s) / 2, roll = Math.cos(a) * s * 0.075;                                       // up: 1 with this forearm across the chest, 0 with the fist at the hip
      put(t1, (0.27 - up * 0.33) * s + b.hips.position.x, 0.97 + up * 0.3 - dip * 0.03, 0.2 + up * 0.08 + roll);
      if (P > 0.01) t1.lerp(i ? put(t2, -0.25, 1.0 - dip * 0.02, 0.06) : put(t2, 0.12 + s1 * 0.03, 1.36 + dip * 0.09, 0.27), P);
      way(t3, 0.9 * s, -0.55 + up * 0.75, -0.15 - (1 - up) * 0.5);
      l.up.updateWorldMatrix(false, true); reach(l, t1, t3);
      (i ? b.handL : b.handR).quaternion.setFromEuler(eul.set(-0.15 * up, 0, 0.25 * s * up));
    });

    const thump = Math.exp(-(beat % 1) * 5), flash = this.calm.matches ? 0.25 : thump;
    this.radio.position.y = this.calm.matches ? 0 : thump * 0.012; for (const c of this.cones) c.position.z = -0.058 - thump * 0.008;
    this.lamp.color.lerpColors(WARM, GREEN, flash * 0.85); this.lamp.intensity = 3.6 + flash * 5.5;
    this.bulb.material.color.copy(this.lamp.color).multiplyScalar(1.6 + flash * 2); this.halo.material.color.copy(this.lamp.color); this.halo.material.opacity = 0.35 + flash * 0.35;
    put(this.lamp.position, 0, 2.55, 1.25); put(this.lamp.target.position, 0, 0.92, 0.02); this.lamp.target.updateMatrixWorld(); this.lamp.updateMatrixWorld();
  }
}
