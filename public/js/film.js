// The opening film: how Abhishek became what he is. Everything on screen is worked out from the time alone,
// so it can be paused, skipped into or watched twice and it is always the same film.
import * as THREE from 'three';
import { smooth, noise } from './sculpt.js';
import { Track, stroll, blank, Hod, Syringe, Living, Dead, Friend, idCard, rose, NECK, SHADE } from './film-cast.js';
import { Street, Office, MazeSet, Carving, Motes, Prints, burst, splat, lampZ, WALL_X } from './film-sets.js';
import { warmTextures } from './world.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { PI, sin, cos, min, max, abs, exp, floor } = Math;
export const lerp = (a, b, k) => a + (b - a) * k, ramp = (a, b, t) => min(1, max(0, (t - a) / (b - a))), clamp = (v, a, b) => min(b, max(a, v));
export const E = smooth, back = (k) => 1 - (1 - k) ** 3;                       // E: ease in and out. back: arrive fast, settle slowly
export const wob = (t, k = 0) => (noise(t, k * 7.3 + 0.5, k * 3.1) - 0.5) * 2;     // a smooth wander, -1..1
export const blend = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
// Values at set times, eased between: [[time, value], ...]
// A way through [time, x, z, yaw, speed x, speed z] without a corner in it.
export const way = (l) => (t) => {
  if (t <= l[0][0]) { const a = l[0], d = t - a[0]; return [a[1] + a[4] * d, a[2] + a[5] * d, a[3]]; }
  for (let i = 1; i < l.length; i++) if (t < l[i][0]) {
    const a = l[i - 1], b = l[i], h = b[0] - a[0], k = (t - a[0]) / h, k2 = k * k, k3 = k2 * k, h00 = 2 * k3 - 3 * k2 + 1, h10 = k3 - 2 * k2 + k, h01 = 3 * k2 - 2 * k3, h11 = k3 - k2;
    return [h00 * a[1] + h10 * h * a[4] + h01 * b[1] + h11 * h * b[4], h00 * a[2] + h10 * h * a[5] + h01 * b[2] + h11 * h * b[5], lerp(a[3], b[3], h01)];
  }
  const b = l.at(-1), d = t - b[0]; return [b[1] + b[4] * d, b[2] + b[5] * d, b[3]];
};

// --- the night, on its own clock (s) ------------------------------------------------------------------------
// The film cuts away from it, slows it down and skips bits, but every step and every lamp has one place on it.
const WALK = 1.05, Z0 = 1.2, IDEA = 24.5, JAB = 33.4, DROP = 37.9, LAND = 38.95, SPILL = 45.05, STOMP = 46.25, LEAVE = 47.1, CLAW = 80;
const abhiWay = way([[0, -0.45, Z0, 0, 0, -WALK], [32.6, -0.45, Z0 - 32.6 * WALK, 0, 0, -WALK], [JAB, -0.45, -33.72, 0, 0, -0.45], [34.7, -0.62, -34.35, -0.5, -0.1, -0.6], [36.1, -0.5, -34.95, -2.75, 0, 0]]);
const hodWay = way([[0, 0.45, Z0, 0, 0, -WALK], [29, 0.45, Z0 - 29 * WALK, 0, 0, -WALK], [32.4, 0.3, -32.35, 0.3, -0.1, -0.85], [JAB, 0.12, -33.2, 0.82, 0, -0.15], [34.2, 0.12, -33.22, 0.8, 0, 0], [35.4, 0.36, -32.98, 0.4, 0, 0], [40.6, 0.36, -32.98, 0.4, 0, 0], [42, 0.2, -33.6, 0.42, 0, 0], [LEAVE, 0.2, -33.6, 0.42, 0, 0], [48.7, 0.72, -34.9, -0.05, 0.12, -1.1], [51, 0.78, -37.5, 0, 0, -1.15]]);
const deadWay = way([[62, -0.45, -36.2, 0.05, 0.05, -0.62], [72, 0.4, -41.6, -0.2, 0.2, -0.5]]);
const BODY = { x: -0.5, z: -34.95, yaw: -2.75 }, HEAD = V(BODY.x + sin(-2.75) * 1.63, 0, BODY.z + cos(-2.75) * 1.63);     // where he falls, and where his head comes to rest
const CARVE = { z: -47, y: 1.56 };

// --- the cut ---------------------------------------------------------------------------------------------------
// d: seconds. s: where the night's clock starts, and rate how fast it runs. say: the line under the picture.
const SHOTS = [
  { id: 'lane', d: 9, s: 0, say: [[1.4, 'It starts with a regular walk, on a street where the lights flicker.'], [6, 'Two men, side by side.']] },
  { id: 'hod', d: 4.4, s: 10.75, say: [[0.5, 'One is HOD.']] },
  { id: 'abhishek', d: 4.6, s: 15.3, say: [[0.5, 'The other is his partner, Abhishek.']] },
  { id: 'pair', d: 3.8, s: 19.5, say: [[0.3, 'HOD was jealous of him.']] },
  { id: 'glass', d: 5.4, say: [[0.4, 'He had watched Abhishek flirt with his lady friends, during working hours.']] },
  { id: 'watching', d: 4.6, say: [[0.2, 'HOD was a man of strict principles. He could not accept it.']] },
  { id: 'idea', d: 4.6, s: 23.1, say: [[0.9, 'Then, as they walked, an idea came to him.']] },
  { id: 'syringe', d: 4, s: 27.6, say: [[0.2, 'A syringe of biochemicals, made to alter his brain and his DNA.']] },
  { id: 'behind', d: 2.1, s: 31.2 },
  { id: 'jab', d: 1.7, s: 33.3, rate: 0.36 },
  { id: 'fall', d: 6.2, s: 33.92 },
  { id: 'over', d: 2.4, s: 40.12 },
  { id: 'smile', d: 3.6, s: 41.9, say: [[0.3, 'HOD was satisfied.']] },
  { id: 'crush', d: 2.1, s: 44.85 },
  { id: 'leave', d: 4.6, s: 46.95, say: [[0.5, 'He left him lying there, his brain still mutating.']] },
  { id: 'change', d: 9.4, s: 51.6, say: [[0.6, 'It took everything Abhishek could remember.'], [6.0, 'Everything except one desire.']] },
  { id: 'card', d: 3.8, s: 62.4 },
  { id: 'claw', d: 7, s: CLAW, say: [[0.5, 'Find HOD. Make him pay.']] },
  { id: 'gate', d: 5.6, say: [[0.5, "So he followed HOD's trail into the maze."]] },
  { id: 'maze', d: 9, say: [[1.6, 'He is still in there, searching.']] },
];
// Lay shots end to end: how long they take, and what is on the screen and being said at any moment.
export function splice(shots) {
  let length = 0; for (const s of shots) { s.t = length; length += s.d; s.rate ??= 1; }
  const lines = shots.flatMap((s) => (s.say || []).map(([u, text, who], k) => ({ from: s.t + u, to: s.t + (s.say[k + 1]?.[0] ?? s.d) - 0.15, text, who })));
  return { shots, lines, length, at: (t) => shots.findLast((s) => s.t <= t) || shots[0], of: (id) => shots.find((s) => s.id === id), line: (t) => lines.find((l) => t >= l.from && t < l.to) };
}
const CUT = splice(SHOTS), shotAt = CUT.at, shot = CUT.of, LENGTH = CUT.length;

const TIP = V(), W = V(), P1 = V(), lampX = WALL_X - 2.34;

export class Film {
  cut = CUT;                                             // the ending is another film with shots of its own, see finale.js
  // tell(text): says what is being built. wanted(): false once somebody has skipped it, and then nothing is returned. calm: no flashes and no shaking, for people who ask their system for less movement
  static async load(view, { calm = false, tell = () => {}, wanted = () => true } = {}) {
    const f = new Film(), breath = () => new Promise((r) => setTimeout(r)), step = async (text, go) => { if (!wanted()) return null; tell(text); await breath(); return wanted() ? go() : null; };
    f.view = view; f.calm = calm; f.cam = new THREE.PerspectiveCamera(35, 1, 0.04, 160);
    await document.fonts.load('900 100px "Sofia Sans Extra Condensed"').catch(() => {});
    f.hod = await step('Waking HOD', () => Hod.load());
    f.abhi = await step('Waking Abhishek', () => new Living());
    f.dead = await step('Killing Abhishek', () => new Dead());
    f.friends = await step('Calling his friends', () => [new Friend(0), new Friend(1)]);
    f.street = await step('Wetting the street', () => new Street());
    f.office = await step('Opening the office', () => new Office());
    f.maze = await step('Growing the maze', () => new MazeSet());
    await step('Rolling', () => f.prepare()); if (!wanted()) return null;
    await f.warm(wanted);
    return wanted() ? f : null;
  }

  prepare() {
    const { hod, abhi, dead, street: S } = this;
    this.syringe = new Syringe(); this.loose = new Syringe(); this.loose.group.visible = false; S.scene.add(this.loose.group);
    this.walk = { hod: new Track(hodWay, 66, hod.spec), abhi: new Track(abhiWay, 37, { ...abhi.spec, lift: 0.075 }), dead: new Track(deadWay, 72, { ...dead.spec, lift: 0.05 }) };
    // HOD walks away with the stuff under his right boot.
    const sole = this.walk.hod.steps.flatMap((l, i) => l.filter((s) => s.t1 > LEAVE + 0.3).map((s, k) => ({ x: s.to.x, z: s.to.z, yaw: s.to.yaw, left: i === 1, at: s.t1, k: i ? 0.3 : max(0.55, 1.25 - k * 0.05) })));
    this.prints = new Prints(sole); S.scene.add(this.prints.mesh);
    const r = this.walk.hod.foot(0, STOMP, this.walk.hod.root(STOMP)), yaw = hodWay(STOMP)[2]; this.heel = V(r.x - sin(yaw) * 0.24, 0, r.z - cos(yaw) * 0.24);           // where the syringe dies
    this.pool = splat(); this.pool.position.copy(this.heel).setY(0.008); S.scene.add(this.pool);
    // The card he drops, right where his own shoe is about to land.
    const step = this.walk.dead.steps[1].find((s) => s.t1 > 63.4) || this.walk.dead.steps[1][2]; this.stepAt = step.t1; this.card = idCard(); this.card.position.set(step.to.x + 0.2, 0.006, step.to.z + 0.02); this.card.rotation.set(-PI / 2, 0, 0.35); S.scene.add(this.card);
    this.carving = new Carving(CARVE.z, CARVE.y); S.scene.add(this.carving.mesh);
    this.fx = {
      squirt: new Motes(Array.from({ length: 26 }, (_, i) => ({ p: [0, 0, 0], v: [wob(i, 1) * 0.12, 0.9 + (i % 7) * 0.08, wob(i, 2) * 0.12], at: i * 0.011, k: 0.5 + (i % 5) * 0.12 })), { size: 0.009, life: 0.7, color: 0x8dffa8, blending: THREE.AdditiveBlending }),
      jab: new Motes(burst(40, 5, JAB, [0, 0, 0], [0.01, 0.01], 0.5, 0.7), { size: 0.012, life: 0.9, color: 0x6dff90, blending: THREE.AdditiveBlending }),
      splash: new Motes(burst(240, 9, LAND, [BODY.x + sin(BODY.yaw) * 0.85, 0.05, BODY.z + cos(BODY.yaw) * 0.85], [0.55, 0.95], 1.7, 2.6), { size: 0.024, life: 0.85, color: 0xffd9a8, opacity: 0.55 }),
      spray: new Motes(burst(150, 12, STOMP, [this.heel.x, 0.02, this.heel.z], [0.05, 0.05], 1.15, 1.5), { size: 0.013, life: 0.7, color: 0x6dff90, blending: THREE.AdditiveBlending }),
      sparks: new Motes(burst(130, 21, LAND + 0.1, [lampX, 5.55, lampZ(4)], [0.1, 0.1], 1.4, 1.1), { size: 0.022, life: 1.5, color: 0xffc070, blending: THREE.AdditiveBlending, gravity: 6 }),
      dust: new Motes(Array.from({ length: 170 }, (_, i) => ({ p: [WALL_X - 0.03, CARVE.y + 0.36 - (i % 9) * 0.08, CARVE.z - 0.76 + (i / 170) * 1.5], v: [-0.25 - (i % 5) * 0.08, 0.1, wob(i, 4) * 0.2], at: CLAW + 0.5 + (i / 170) * 4.4, k: 0.4 + (i % 4) * 0.15 })), { size: 0.02, life: 0.9, color: 0x9a9486, opacity: 0.6 }),
    };
    for (const [k, m] of Object.entries(this.fx)) if (k !== 'squirt') S.scene.add(m.points); this.squirtAt = new THREE.Group(); this.squirtAt.add(this.fx.squirt.points); S.scene.add(this.squirtAt);
    this.snap = this.photo(); this.path = { dead: new Track((t) => { const p = this.maze.route.at(8.6 + t * 0.78); return [p.x, p.z, p.yaw]; }, 20, { ...dead.spec, lift: 0.05 }) };
    const stand = (b, x, z, yaw) => new Track(() => [x, z, yaw], 1, b.spec), [a, b] = this.friends;
    this.still = { hod: stand(hod, 0.3, 1.5, 0.12), abhi: stand(abhi, -0.42, 0, -PI / 2), a: stand(a, 0.24, 0, PI / 2), b: stand(b, -0.9, -0.1, -PI / 2) }; this.rose = rose();
    this.shuffle = new Track((t) => [WALL_X - 0.74, CARVE.z + this.clawAt(t).x + 0.46 + 0.1 * E(4.9, 5.6, t), -PI / 2 + 0.75 * E(5.3, 6.4, t)], 7, { ...dead.spec, stride: 0.5, lift: 0.04 });
    this.office.room.overrideMaterial = SHADE;
  }

  // His staff photograph, taken on a better day. Gives back the room it is taken in, and the shutter.
  photo() {
    const { abhi, view } = this, s = new THREE.Scene(), c = new THREE.PerspectiveCamera(17, 0.88, 0.1, 10), rt = this.passport = new THREE.WebGLRenderTarget(264, 300, { colorSpace: THREE.SRGBColorSpace, samples: 4 }), k = new THREE.DirectionalLight(0xfff2e0, 2.4); s.background = new THREE.Color(0x7f9aa8); k.position.set(-1, 2, -3); s.add(k, new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.5)); c.position.set(0.05, 1.62, -1.75); c.lookAt(0, 1.6, 0);
    for (const card of [abhi.card, this.card]) { card.photo.material.map = rt.texture; card.photo.material.needsUpdate = true; }
    return { scene: s, cam: c, take: () => {
    this.cast(s, abhi); const P = stroll(abhi, new Track(() => [0, 0, 0], 1, abhi.spec), 0.5); P.head = [0, 0.05, 0.05]; abhi.pose(P); abhi.face(1, 0, 0); abhi.badge.visible = false;
    const r = view.renderer; r.setRenderTarget(rt); r.clear(); r.render(s, c); r.setRenderTarget(null); abhi.badge.visible = true;
    } };
  }

  // Draw every set once before anyone is watching, so no shot begins with a stutter.
  async warm(wanted) {
    // Every shader first, all at once and off to the side: one after the other they take three times as long.
    const r = this.view.renderer, wait = (ms) => new Promise((go) => setTimeout(go, ms)), begin = (scene, ...who) => { this.cast(scene, ...who); r.compile(scene, this.cam); }, room = this.office.room, was = [];
    r.setRenderTarget(this.view.rt); begin(this.street.scene, this.hod, this.abhi, this.dead); begin(this.office.scene, this.hod); begin(this.maze.scene, this.dead);
    this.cast(room, this.abhi, ...this.friends); room.traverse((o) => { if (o.isMesh) { was.push([o, o.material]); o.material = SHADE; } }); r.setRenderTarget(this.office.rt); r.compile(room, this.office.lens); for (const [o, m] of was) o.material = m;      // behind the glass everybody is a shadow
    r.setRenderTarget(this.passport); begin(this.snap.scene, this.abhi); r.setRenderTarget(null);
    while (wanted() && r.info.programs.some((p) => !p.isReady())) await wait(40);
    if (!wanted()) return;
    this.cast(this.maze.scene); r.setRenderTarget(this.view.rt); r.render(this.maze.scene, this.cam); r.setRenderTarget(null);      // the moon's shadows are drawn once and kept: do it while nobody is about
    this.snap.take();
    for (const s of SHOTS) { if (!wanted()) return; this.pose(s.t + s.d * 0.5); this.draw(0, true); await new Promise((r) => setTimeout(r)); }
  }

  clawAt(u) { const k = ramp(0.5, 4.9, u); return { ...this.carving.tip(k), k }; }

  // Bring these people into a scene and send everyone else home.
  cast(scene, ...who) {
    for (const b of [this.hod, this.abhi, this.dead, ...this.friends]) { const on = who.includes(b); b.show(on); if (on && b.group.parent !== scene) scene.add(b.group); }
  }

  // Aim the camera. fov is for a wide window; on a narrow one it opens up so nobody is cut off.
  look(from, at, fov, { roll = 0, shake = 0, hand = 0.35, up = [0, 1, 0] } = {}) {
    const c = this.cam, t = this.t, a = innerWidth / innerHeight, k = this.calm ? 0 : 1, h = hand * k, q = shake * k;
    c.aspect = a; c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * clamp(1.62 / a, 1, 2.1))); c.updateProjectionMatrix();
    c.position.set(from[0] + wob(t * 0.5, 1) * 0.012 * h + wob(t * 13, 4) * 0.05 * q, from[1] + wob(t * 0.6, 2) * 0.012 * h + wob(t * 15, 5) * 0.06 * q, from[2] + wob(t * 0.5, 3) * 0.012 * h);
    c.up.set(...up); c.lookAt(at[0], at[1], at[2]); c.rotateZ(roll + wob(t * 0.4, 6) * 0.006 * h + wob(t * 11, 7) * 0.02 * q); c.rotateX(wob(t * 0.7, 8) * 0.005 * h); c.rotateY(wob(t * 0.6, 9) * 0.005 * h); c.updateMatrixWorld(true);
  }

  // One tired lamp. It dips, never more than twice a second, and mostly it holds.
  tired(i, s) {
    const cell = floor(s / 1.3 + i * 0.37), u = (s / 1.3 + i * 0.37 - cell) * 1.3, r = noise(cell * 3.7 + 0.5, i * 5.1 + 0.3, 2.5), hum = 0.96 + 0.04 * sin(s * 5 + i);
    if (r < 0.52) return hum;
    if (this.calm) return hum * (1 - 0.35 * E(0, 0.5, u) * E(1.3, 0.8, u));
    const dip = (a, w) => E(a, a + 0.05, u) * (1 - E(a + w, a + w + 0.1, u)), deep = 0.55 + (r - 0.52) * 1.4;
    return hum * (1 - min(0.94, deep) * max(dip(0.15, 0.09 + r * 0.12), r > 0.6 ? dip(0.68, 0.06) : 0));
  }

  // --- acting --------------------------------------------------------------------------------------------------
  hodWalks(s, o) { const P = stroll(this.hod, this.walk.hod, s, { arms: 0.85, sway: 0.9, lean: 0.03, ...o }); this.hod.smile = 0; this.hod.grip(0, 0.45, 0.3); this.hod.grip(1, 0.45, 0.3); return P; }
  abhiWalks(s, talk = 1) {
    this.abhi.badge.visible = true;
    const P = stroll(this.abhi, this.walk.abhi, s, { arms: 0.9, sway: 1.7, lean: -0.02 }), say = talk * E(0.42, 0.6, noise(s * 0.55, 3.3, 1)) , mouth = max(0, sin(s * 11) * 0.5 + wob(s * 6, 12) * 0.9);
    P.jaw = say * mouth * 0.34 + talk * 0.03; P.head[1] += -0.32 * talk * E(0.4, 0.6, noise(s * 0.4, 8, 2)); P.head[0] += wob(s * 1.7, 13) * 0.07 * talk; P.head[2] += wob(s * 0.9, 14) * 0.08 * talk;
    const g = say * 0.9; P.hands[1].p = blend(P.hands[1].p, [0.36 + wob(s * 1.6, 15) * 0.09, 1.16 + wob(s * 1.9, 16) * 0.12, 0.4], g); P.hands[1].r = [-0.5 * g, 0.4 * g, 0];
    this.abhi.face(1 + wob(s * 0.7, 17) * 0.08 - this.blink(s), 0.25 * talk, 0); this.infect(0, 0, 0); this.abhi.pain = 0; return P;
  }
  blink(s, every = 3.1) { const u = s % every; return E(0, 0.07, u) * (1 - E(0.1, 0.19, u)); }
  infect(spread, glow, rot) { const u = this.abhi.u; u.spread.value = spread; u.glow.value = glow; u.rot.value = rot; }
  neck(v) { const r = this.abhi.b.neck.rest; return this.abhi.at('neck', v, NECK[0] - r.x, NECK[1] - r.y, NECK[2] - r.z); }

  // Move his right wrist until the point of the needle is on the spot. n: which way the needle points
  stab(P, spot, n, fingers) {
    const h = P.hands[0]; h.aim = { thumb: n.clone().negate(), fingers, k: 1 }; h.w = W.copy(spot).addScaledVector(n, -0.24).clone(); h.k = 1; h.pole = [1, -0.1, -0.5];
    for (let i = 0; i < 4; i++) { this.hod.pose(P); this.point(TIP); h.w.add(P1.copy(spot).sub(TIP)); } this.hod.pose(P);
  }
  point(v) { const g = this.syringe.group; g.updateWorldMatrix(true, false); return g.localToWorld(v.set(0, 0, -0.142)); }

  // Abhishek from the needle to the ground.
  dying(s) {
    const P = this.abhiWalks(min(s, 36.9), 0), hit = E(JAB, JAB + 0.09, s), wilt = E(34.3, 36, s), f = ramp(DROP, LAND, s) ** 2.3, down = E(0.25, 1, f);
    const jolt = hit * exp(-(max(0, s - JAB) * 1.6));
    P.head = [0.1 * hit + 0.18 * wilt * (1 - f) + 0.3 * f, wob(s * 0.8, 21) * 0.25 * hit + lerp(0, 0.1, f), 0.4 * jolt + 0.12 * hit + wob(s * 1.1, 22) * 0.16 * wilt + 0.16 * f]; P.neck = [0.12 * hit + 0.1 * f, 0, 0.26 * jolt];
    P.chest[0] += 0.24 * jolt - 0.12 * wilt * (1 - f); P.spine[0] += 0.12 * jolt - 0.16 * wilt * (1 - f); P.spine[2] += wob(s * 0.7, 23) * 0.1 * wilt * (1 - f); P.jaw = max(0.62 * hit * (0.7 + 0.3 * exp(-(s - JAB) * 1.1)) - wilt * 0.18, 0.3 * f);
    const fling = blend([0.5, 1.12, 0.38], [0.78, 1.52, 0.42], jolt), limp = [0.76, 1.08, -0.1];
    P.hands.forEach((h, i) => { h.p = blend(blend(h.p, fling, hit * (1 - wilt * 0.6)), i ? limp : [0.7, 1.24, -0.1], E(0.02, 0.9, f)); h.pole = [0.9, -0.6 + f * 0.6, -0.5]; h.r = [-0.3 * hit * (1 - f), 0, 0.2 * hit]; });
    P.hip[1] -= 0.05 * wilt + sin(min(1, f * 1.3) * PI) * 0.04; P.hip[0] += wob(s * 0.9, 24) * 0.04 * wilt * (1 - f);
    const rock = wob(s * 0.8, 25) * 0.05 * wilt, bump = s > LAND ? exp(-(s - LAND) * 9) * abs(sin((s - LAND) * 17)) * 0.055 : 0;
    this.abhi.pain = 1.2 * hit; P.tip = lerp(rock, 1.5, f) - bump; P.y = 0.2 * down + bump * 0.4; const lying = E(0.0, 0.16, f); P.feet.forEach((q, i) => { q.free = lying; q.p = [0.22 + i * 0.05, 0.1, -0.06]; q.pole = [0.5, 0, 1]; q.flop = 0.12; q.turn = 0.75; });
    this.abhi.pose(P);
    // One hand on the wound, the other asking HOD why.
    const hold = E(34.1, 34.7, s) * (1 - E(0.05, 0.5, f)), ask = E(36.2, 36.8, s) * (1 - E(0.02, 0.4, f)); if (hold > 0 || ask > 0) {
      P.hands[0].w = this.neck(V()).add(V(0, 0.02, 0)); P.hands[0].k = hold; P.hands[0].pole = [0.75, -1, 0.35]; P.hands[0].r = [-0.5 * hold, 0, 0.7 * hold];
      const [hx, hz] = hodWay(s); P.hands[1].w = V(hx, 1.3, hz); P.hands[1].k = ask * 0.75; this.abhi.pose(P);
    }
    this.abhi.face(lerp(lerp(1, 1.75, hit), 0.62, wilt) * (1 - f * 0.55) * (1 - this.blink(s, 1.3) * wilt), 0, 0.12 * wilt); this.infect(0.02 + 0.16 * E(JAB + 0.1, LAND + 4, s), 1.5 * E(JAB, JAB + 0.4, s), 0.5 * wilt);
    return P;
  }

  // Lying on his back, with the stuff at work in him. Used for the man and for what gets up.
  lying(body, u = 0) {
    const P = blank(); Object.assign(P, { x: BODY.x, z: BODY.z, yaw: BODY.yaw, tip: 1.5, y: 0.2 }); P.head = [0.3, 0.1, 0.16]; P.neck = [0.1, 0, 0]; P.jaw = 0.3;
    P.hands.forEach((h, i) => { h.p = i ? [0.76, 1.08, -0.1] : [0.7, 1.24, -0.1]; h.pole = [0.9, 0, -0.5]; h.r = [0, 0, 0.2]; }); P.feet.forEach((q, i) => { q.free = 1; q.p = [0.22 + i * 0.05, 0.1, -0.06]; q.pole = [0.5, 0, 1]; q.flop = 0.12; q.turn = 0.75; });
    P.chest[0] += sin(u * 2.4) * 0.012; void body; return P;
  }

  // --- the shots -----------------------------------------------------------------------------------------------
  // Poses everything for the time t. Nothing here remembers the last frame.
  pose(t) {
    t = this.t = clamp(t, 0, LENGTH + 900); const c = this.shotNow = shotAt(t), u = t - c.t, s = (c.s ?? 0) + u * c.rate, S = this.street, U = this.view.u, k = u / c.d;
    this.s = s; U.hurt.value = U.reveal.value = U.day.value = U.dead.value = 0; U.fear.value = 0.12; U.dark.value = 0.5; U.bright.value = 1.18; U.grain.value = 0.05; U.time.value = t;
    this.near = [1, 2, 3]; this.level = (i) => this.tired(i, s); this.power = 1; this.kill = 1;                    // kill: 0 is a black screen
    const on = this.set = c.id === 'glass' || c.id === 'watching' ? this.office : c.id === 'gate' || c.id === 'maze' ? this.maze : S;
    if (on === S) {
      S.key.intensity = S.chem.intensity = 0; S.hemi.intensity = 0.5; S.moon.intensity = 0.22; S.rainU.k.value = this.wetness(s); this.syringe.group.visible = false; this.loose.group.visible = false; this.card.visible = s > 60; this.carving.mesh.visible = s > 70; this.pool.visible = s > STOMP;
      this.prints.u.now.value = s; this.squirtAt.visible = false; S.fog.density = 0.026;
    }
    PLAY[c.id](this, u, s, k);
    // Up from black at the start. At the end it only dims, and the light in the maze goes on moving.
    U.bright.value *= this.kill * E(0, 1.6, t) * (1 - 0.5 * E(LENGTH - 0.4, LENGTH + 1.4, t)) * (this.gain ?? 1);
    if (on === S) { const px = this.view.rt ? innerHeight / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) : 1000; for (const [n, m] of Object.entries(this.fx)) m.set(n === 'squirt' ? u - 2.2 : s, px * 0.5); S.light(this.near, this.level, t, this.power); }
    return c;
  }
  wetness(s) { return E(LAND - 1, LAND + 3, s) * 0.8; }

  // Each of them walks past his own name.
  passes(P, name, x, y, fov) {
    const at = lerp(this.street.names[name].position.z, P.z, 0.72); this.look([x, y, at], [WALL_X, y + 0.02, at], fov); key(this, P.x - 1.5, 2.1, P.z - 1.0, 3.2);
  }

  get line() { return this.cut.line(this.at); }
  sounds() { return score(this); }

  // How he walks now.
  shamble(track, t, reachOut = 0) {
    const P = stroll(this.dead, track, t, { arms: 0.5, sway: 2.6, lean: 0.1 }); P.head[2] += 0.16 + wob(t * 0.7, 71) * 0.12; P.head[1] += wob(t * 0.5, 72) * 0.25; P.jaw = 0.12 + wob(t * 1.3, 73) * 0.06; P.chest[2] += wob(t * 0.6, 74) * 0.06;
    P.hands.forEach((h, i) => { h.p = blend([0.46, 0.84 + P.hip[1], 0.14 + (i ? 0.05 : 0)], [0.28, 1.2, 0.5], reachOut); h.pole = [0.9, -0.5, -0.4]; h.r = [0.15, 0, 0.1]; }); return P;
  }

  // --- the screen ------------------------------------------------------------------------------------------------
  draw(dt) {
    const r = this.view.renderer, S = this.set; this.view.resize();
    if (S === this.street) S.wet.render(r, S.scene, this.cam); else if (S === this.office) S.render(r, this.t);
    this.view.renderFilm(dt, S.scene, this.cam);
  }
  show(t, dt = 0) { this.pose(t); this.draw(dt); }

  // --- playing it --------------------------------------------------------------------------------------------------
  // sound: the game's audio module. bright: the player's own setting
  start(sound, bright = 1, from = 0) { this.sound = sound; this.gain = bright; this.at = from; this.paused = false; this.score ||= this.sounds(); this.beds ||= {}; this.kept = Object.fromEntries(Object.entries(this.view.u).filter(([, u]) => typeof u.value === 'number').map(([k, u]) => [k, u.value])); this.view.settle = 2; }
  // True once the last line has been read. The last shot goes on for as long as anyone looks at it.
  tick(dt) {
    const was = this.at; if (this.paused) dt = 0; this.at += dt; this.show(this.at, dt); const A = this.sound;
    if (A?.ready()) {
      if (dt) for (const c of this.score) if (c.t > was && c.t <= this.at) A.play(c.name, c.vol, c.rate, 0, c.verb, 1, false);
      for (const [name, vol] of Object.entries(this.beddings())) { const b = this.beds[name] ||= { bed: new A.Bed(name, 0, true), v: 0 }, v = this.paused ? 0 : vol; if (abs(v - b.v) > 0.004 || (!v && b.v)) { b.bed.fade(v, 0.12); b.v = v; } }
    }
    return this.at >= this.cut.length;
  }
  // What hums, blows and rains under each moment.
  beddings() {
    const t = this.at, c = this.shotNow, street = this.set === this.street, office = this.set === this.office, dark = c.id === 'change' ? this.kill : 1, over = 1 - 0.5 * E(LENGTH, LENGTH + 3, t), lamp = street ? this.level(this.near[1]) : 0;
    return {
      hum: street ? 0.085 * min(1.4, lamp) * dark : office ? 0.05 : 0, rain: street ? 0.2 * this.street.rainU.k.value * (0.3 + 0.7 * dark) : 0, wind: this.set === this.maze ? 0.16 * over : office ? 0 : 0.07, murmur: c.id === 'glass' ? 0.3 : c.id === 'watching' ? 0.17 : 0,
      drone: 0.1 + (['idea', 'syringe', 'behind'].includes(c.id) ? 0.2 * E(shot('idea').t, shot('jab').t, t) : 0) + (c.id === 'change' ? 0.2 * dark : this.set === this.maze ? 0.14 * over : 0),
    };
  }
  stop() { for (const b of Object.values(this.beds || {})) b.bed.stop(); this.beds = {}; for (const [k, v] of Object.entries(this.kept || {})) this.view.u[k].value = v; this.kept = null; this.view.settle = 2; }

  // Give back what only the film was using. What it shares with the game loads again by itself when it is next drawn.
  dispose() {
    this.stop(); this.wipe(this.street.scene, this.office.scene, this.office.room, this.maze.scene);
    this.street.wet.rt.dispose(); this.office.rt.dispose(); this.passport.dispose(); this.maze.world.dispose();
  }
  wipe(...scenes) {
    const shared = new Set(Object.values(warmTextures()).flatMap((t) => (t.isTexture ? [t] : Object.values(t))));
    for (const s of scenes) s.traverse((o) => { o.geometry?.dispose(); o.shadow?.dispose?.(); for (const m of [o.material].flat()) if (m) { for (const v of Object.values(m)) if (v?.isTexture && !shared.has(v)) v.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); });
  }
}

// Every sound with a moment of its own, in the order they come. Footsteps are read off the feet.
function score(f) {
  const l = [], add = (t, name, vol, rate = 1, verb = 0) => l.push({ t, name, vol, rate, verb }), on = (id, u) => shot(id).t + u, when = (id, s) => { const c = shot(id); return c.t + (s - c.s) / c.rate; };
  const near = { lane: 0.16, hod: 0.34, abhishek: 0.34, pair: 0.3, idea: 0.26, syringe: 0.2, behind: 0.26, fall: 0.3, over: 0.3, leave: 0.4, card: 0.62 };
  for (const c of SHOTS) { if (!(c.id in near)) continue; const a = c.s, b = c.s + c.d * c.rate, far = (s) => near[c.id] * (c.id === 'leave' ? 1 - 0.65 * ((s - a) / (b - a)) : c.id === 'lane' ? 0.6 + 0.9 * ((s - a) / (b - a)) : 1);
    for (const [who, name, k, rate] of [['hod', 'wet', 1, 1.04], ['abhi', 'wet', 1.15, 0.82], ['dead', 'shuffle', 1, 0.7]]) { if ((c.id === 'hod' && who === 'abhi') || (c.id === 'abhishek' && who === 'hod') || (who === 'dead') !== (c.id === 'card')) continue; for (const s of f.walk[who].steps.flat()) if (s.t1 > a && s.t1 < b) add(c.t + (s.t1 - a) / c.rate, name, far(s.t1) * k, rate, 0.12); } }
  // The lamps crackle whenever they dip.
  for (const [id, i] of [['lane', 1], ['hod', 2], ['abhishek', 2], ['pair', 2], ['behind', 4], ['leave', 4]]) { const c = shot(id); let was = 1; for (let u = 0; u < c.d; u += 1 / 60) { const v = f.tired(i, c.s + u); if (v < 0.6 && was >= 0.6) add(c.t + u, 'zap', 0.2, 1, 0.1); was = v; } }
  add(on('hod', 0.02), 'hit', 0.4); add(on('abhishek', 0.02), 'hit', 0.36, 1.12); add(on('pair', 1.0), 'heart', 0.5); add(on('pair', 1.9), 'heart', 0.6); add(on('pair', 2.8), 'heart', 0.7); add(on('pair', 3.66), 'zap', 0.4);
  for (let u = 0.35; u < 9.9; u += 1) add(on('glass', u), 'tick', u < 5.4 ? 0.3 : 0.5, 0.8); for (const u of [0.6, 1.5, 2.4, 3.3, 4.1]) add(on('watching', u), 'heart', 0.4 + u * 0.12);
  add(when('idea', IDEA) - 0.02, 'zap', 0.7, 0.8, 0.3); add(when('idea', IDEA), 'hit', 0.42, 1.3); add(on('syringe', 0.15), 'swap', 0.5, 0.85); add(on('syringe', 2.2), 'squirt', 0.4); for (const u of [0.2, 1.1, 1.9, 2.7, 3.4]) add(on('syringe', u), 'heart', 0.35 + u * 0.07);
  for (const u of [0.1, 0.62, 1.1, 1.52, 1.9]) add(on('behind', u), 'heart', 0.7 + u * 0.12, 1 + u * 0.08); add(when('jab', JAB) - 0.14, 'swipe', 0.55); add(when('jab', JAB), 'jab', 0.95, 1, 0.2); add(when('jab', JAB) + 0.02, 'hit', 0.6, 1.2); add(when('jab', JAB) + 0.12, 'gasp', 0.7, 1, 0.25); if (!f.calm) for (const u of [0.16, 0.6, 1.06, 1.5]) add(on('jab', u), 'zap', 0.3);
  add(on('fall', 1.0), 'choke', 0.5, 1, 0.2); add(on('fall', 2.7), 'choke', 0.42, 0.9, 0.2); add(when('fall', DROP), 'choke', 0.4, 0.75, 0.2); add(when('fall', LAND), 'thud', 1.1, 1, 0.35); add(when('fall', LAND) + 0.1, 'pop', 0.65, 1, 0.4); add(when('fall', LAND) + 0.62, 'zap', 0.25);
  for (const u of [0.4, 1.7]) add(on('over', u), 'heart', 0.4, 0.85); add(on('smile', 1.0), 'hit', 0.3, 0.8); add(when('crush', SPILL) + 0.41, 'clink', 0.5, 1, 0.15); add(when('crush', STOMP), 'shatter', 0.95, 1, 0.3); add(when('crush', STOMP), 'thud', 0.4, 1.5);
  for (let u = 0.4, d = 1.05; u < 4.35; u += d, d *= 0.86) add(on('change', u), 'heart', 0.6 + u * 0.12, 0.9 + u * 0.05); add(on('change', 1.3), 'choke', 0.45, 0.95); add(on('change', 3.0), 'gasp', 0.5, 0.75, 0.2); add(on('change', 4.42), 'pop', 0.4, 0.8, 0.3); add(on('change', 5.3), 'zap', 0.4); add(on('change', 6.35), 'hit', 0.7, 0.9); add(on('change', 7.0), 'groan', 1.1, 0.72, 0.35); add(on('change', 8.0), 'stinger', 0.32, 0.7, 0.3);
  { let last = -1; for (let u = 0.5; u < 4.95; u += 1 / 60) { const p = f.clawAt(u); if (p.on && p.i !== last) { last = p.i; add(on('claw', u), 'scratch', 0.62, 0.95, 0.25); if (p.i === 3 || p.i === 5) { add(on('claw', u + 0.4), 'scratch', 0.55, 0.9, 0.25); add(on('claw', u + 0.78), 'scratch', 0.45, 0.85, 0.25); } } } } add(on('claw', 5.6), 'groan', 1.0, 0.8, 0.35);
  add(on('gate', 0.1), 'gate', 0.3, 0.8, 0.4); for (const s of f.path.dead.steps.flat()) for (const [id, o] of [['gate', 0.6], ['maze', 6.2]]) if (s.t1 - o > 0 && s.t1 - o < (id === 'gate' ? 5.6 : 2.5)) add(on(id, s.t1 - o), 'shuffle', id === 'gate' ? 0.4 : 0.2, 0.7, 0.3);
  add(on('gate', 3.4), 'groan', 0.7, 0.85, 0.5); add(on('maze', 1.5), 'whisper', 0.35, 0.8, 0.5); add(on('maze', 5.2), 'groan', 0.3, 0.7, 0.9); add(on('maze', 7.6), 'hit', 0.5, 0.8);
  return l.sort((a, b) => a.t - b.t);
}

// --- the shots -----------------------------------------------------------------------------------------------------
// f: the film. u: seconds into the shot. s: the night's clock. k: how far through the shot, 0..1
const key = (f, x, y, z, power, color = 0xffc58c) => { const l = f.street.key; l.position.set(x, y, z); l.intensity = power; l.color.set(color); };
const chem = (f, p, power) => { const l = f.street.chem; l.position.copy(p); l.intensity = power; };
// HOD with the syringe in his fist, from the moment he drops back to the moment he lets go of it.
function hodStrikes(f, s) {
  const P = f.hodWalks(s, { arms: 0.6 }), up = E(32.0, 32.95, s), go = E(JAB - 0.13, JAB, s), out = E(34.0, 34.35, s), rest = E(34.3, 35.2, s), { syringe: syr, hod } = f;
  hod.grip(0, 1.05, 0.75); syr.hold(hod.palm[0], true); syr.fill = 1 - 0.94 * E(JAB + 0.07, JAB + 0.46, s); P.head[1] += 0.1; P.chest[1] += -0.42 * up * (1 - go) + 0.3 * go * (1 - rest); P.chest[0] -= 0.1 * go * (1 - rest); P.jaw = 0;
  const n = V(-0.52, -0.62, -0.5).normalize(), h = P.hands[0], raised = [0.36, lerp(1.0, 1.74, up), lerp(0.1, -0.02, up)];
  if (go > 0 && rest < 1) {
    const spot = f.neck(V()).addScaledVector(n, 0.035); f.spot = spot.clone();
    if (out < 1) { spot.addScaledVector(n, -0.55 * (1 - go) - 0.3 * out); f.stab(P, spot, n, V(-0.7, 0.2, -0.6)); if (rest > 0) return P; if (go < 1) { h.k = go; h.p = raised; hod.pose(P); } return P; }
    h.w = null; h.k = 0; h.p = blend([0.3, 1.5, 0.3], [0.31, 0.93, 0.12], rest); h.aim = { thumb: n.clone().negate().lerp(V(0, 1, 0.1), rest), fingers: V(-0.5, 0, -0.8), k: 1 - rest * 0.4 };
  } else if (rest >= 1) { h.p = [0.31, 0.93, 0.12]; h.aim = { thumb: V(0, 1, 0.1), fingers: V(-0.5, 0, -0.8), k: 0.6 }; }
  else { h.p = blend(h.p, raised, E(31.4, 32.1, s)); h.pole = [1, 0, -0.6]; h.aim = { thumb: V(0.1, 1, 0.35), fingers: V(-0.4, 0.3, -0.8), k: E(31.6, 32.3, s) }; }
  if (s > LAND - 0.6) { P.head[0] -= 0.22 * E(LAND - 0.6, LAND, s); P.head[1] += 0.12; }
  hod.pose(P); return P;
}

const PLAY = {
  lane(f, u, s, k) {
    f.cast(f.street.scene, f.hod, f.abhi); f.hod.pose(f.hodWalks(s)); f.abhi.pose(f.abhiWalks(s)); f.near = [0, 1, 2];
    f.look([lerp(-1.25, -0.75, k), lerp(0.42, 0.85, E(0, 1, k)), lerp(-16.2, -14.4, k)], [0.1, lerp(1.75, 1.35, k), 0], 31);
  },
  hod(f, u, s) {
    f.cast(f.street.scene, f.hod); const P = f.hodWalks(s); P.head[1] -= 0.05; f.hod.pose(P); f.passes(P, 'HOD', -1.95, 1.5, 36);
  },
  abhishek(f, u, s) {
    f.cast(f.street.scene, f.abhi); const P = f.abhiWalks(s, 1); f.abhi.pose(P); f.passes(P, 'ABHISHEK', -2.7, 1.42, 35);
  },
  pair(f, u, s, k) {
    f.cast(f.street.scene, f.hod, f.abhi); const H = f.hodWalks(s), A = f.abhiWalks(s, 1.25), look = E(0.9, 1.5, u);
    H.head[1] += 0.52 * look; H.head[2] += 0.05 * look; H.neck[1] += 0.12 * look; H.head[0] -= 0.05 * look; f.hod.pose(H); f.abhi.pose(A); f.near = [1, 2, 3];
    f.look([lerp(-0.12, 0.2, k), 1.5, H.z - lerp(2.9, 2.25, E(0, 1, k))], [lerp(0.02, 0.2, k), 1.4, H.z], 33); key(f, 0.2, 2.5, H.z - 2.2, 3.6);
    f.kill = f.calm ? 1 : 1 - E(3.66, 3.76, u);
  },
  // Earlier that day, or one like it. He only ever sees their shadows.
  glass(f, u, s, k) {
    const O = f.office, [a, b] = f.friends, T = f.still, { hod, abhi } = f; f.cast(O.scene, hod); for (const p of [abhi, a, b]) { p.show(true); if (p.group.parent !== O.room) O.room.add(p.group); }
    // He holds out a rose, she takes hold of it, and the other one hangs on his shoulder and laughs.
    const t = f.t, ha = max(0, wob(t * 1.3, 31)), giggle = (n) => sin(t * n) * E(0.35, 0.6, noise(t * 0.8, n, 2)), give = E(0.5, 1.7, u), take = E(2.0, 2.9, u), A = stroll(abhi, T.abhi, t, { lean: 0.12 });
    A.jaw = max(0, sin(t * 12)) * 0.3 * E(0.4, 0.6, noise(t * 0.7, 3, 1)); A.head[0] += -0.05 + giggle(9) * 0.03 - 0.12 * take; A.hip[2] = 0.02; const at = V(lerp(-0.06, 0.0, give) - 0.03 * take, lerp(0.98, 1.3, give) + 0.03 * take + giggle(9) * 0.004, 0.14);
    A.hands[0].w = at; A.hands[0].k = 1; A.hands[0].pole = [0.5, -1, -0.3]; A.hands[1].p = [0.36, 0.92, -0.16]; A.hands[1].pole = [0.6, 0, -1]; f.infect(0, 0, 0); abhi.pain = 0; abhi.pose(A); abhi.badge.visible = false;
    f.rose.position.copy(at).add(P1.set(0.05, -0.02, 0.02)); f.rose.rotation.set(0, 0, lerp(-0.9, -0.28, give)); O.room.add(f.rose);
    const B = stroll(a, T.a, t, { lean: 0.04 }); B.hip[2] = -0.02; B.head[0] += lerp(0.16 * ha, -0.24, E(3.0, 3.8, u)) + giggle(8) * 0.04; B.chest[0] += 0.05 + giggle(8) * 0.03; B.hands[1].w = P1.set(0.03, 1.27, 0.1).clone(); B.hands[1].k = take; B.hands[1].pole = [0.4, -1, -0.4]; B.hands[0].p = [0.1, 1.0, -0.14]; B.hands[0].pole = [0.4, 0.2, -1]; a.pose(B);
    const C = stroll(b, T.b, t, { lean: -0.04 }); C.head[0] += 0.18 * max(0, wob(t * 1.2, 35)) + giggle(8.7) * 0.05; C.chest[0] += giggle(8.7) * 0.03; C.hands[1].p = [0.04, 1.47, 0.12]; C.hands[1].pole = [0.3, -1, 0.5]; C.hands[0].w = V(-0.66, 1.41, 0.1); C.hands[0].k = 1; C.hands[0].pole = [0.3, -1, 0.1]; b.pose(C);
    const H = stroll(hod, T.hod, t, {}); H.head[0] -= 0.02; H.head[1] += 0.12; hod.smile = 0; hod.grip(0, 0.3 + 0.8 * E(2, 3.4, u), 0.3 + 0.5 * E(2, 3.4, u)); hod.grip(1, 0.3 + 0.8 * E(2.2, 3.5, u), 0.7); hod.pose(H);
    f.view.u.fear.value = 0; f.view.u.dark.value = 0.8; O.spill.position.set(0, 2.1, -1.6); O.spill.target.position.set(0, 1, 2.4); O.rim.position.set(1.6, 2.2, 3.1); O.rim.intensity = 3.2;
    f.look([lerp(-0.62, -0.5, k), 1.52, lerp(3.24, 2.95, k)], [lerp(0.02, 0.06, k), 1.64, 0], 46); f.kill = E(0, 0.18, u);
  },
  watching(f, u, s, k) {
    PLAY.glass(f, u + 2.6, s, k); const O = f.office, H = stroll(f.hod, f.still.hod, f.t, {}), no = E(1.9, 2.4, u) * (1 - E(3.6, 4.1, u));
    H.head = [-0.02 - 0.07 * E(1.4, 2.2, u), 0.14 + sin((u - 1.9) * 6) * 0.09 * no, 0.03]; H.neck[1] = 0.05; H.chest[0] += sin(u * 2) * 0.012; f.hod.pose(H); O.spill.position.set(-1.5, 1.75, -1.3); O.spill.target.position.set(0.35, 1.3, 1.5); O.rim.position.set(1.3, 1.9, 2.3); O.rim.intensity = 2.6;
    f.look([lerp(-0.02, 0.04, k), 1.51, lerp(0.42, 0.56, k)], [0.29, 1.56, 1.5], 27); f.kill = f.calm ? 1 : 1 - E(4.46, 4.56, u);
  },
  // The lamp over his head comes on.
  idea(f, u, s, k) {
    f.cast(f.street.scene, f.hod, f.abhi); const H = f.hodWalks(s), A = f.abhiWalks(s, 1), on = s > IDEA ? 1 : 0, got = E(IDEA, IDEA + 0.35, s), turn = E(IDEA + 1.1, IDEA + 1.7, s);
    H.head[0] += -0.13 * (1 - got) + 0.09 * got * (1 - turn); H.head[1] += 0.34 * turn; H.neck[1] += 0.08 * turn; f.hod.pose(H); f.hod.smile = 0.62 * E(IDEA + 1.0, IDEA + 2.0, s); f.abhi.pose(A);
    const burstOn = f.calm ? E(IDEA, IDEA + 0.7, s) : on * (1 + 1.1 * exp(-(s - IDEA) * 4)); f.near = [2, 3, 4]; f.level = (i) => (i === 2 || i === 3 ? 0.015 + burstOn : i < 2 ? 0.05 : 0.25 * f.tired(i, s));
    key(f, 0.55, 2.1, H.z - 1.5, 0.8 + 3.4 * burstOn); f.look([lerp(0.32, 0.4, k), lerp(1.2, 1.26, k), H.z - lerp(1.75, 1.4, E(0, 1, k))], [0.4, lerp(1.66, 1.62, k), H.z], 40);
  },
  syringe(f, u, s, k) {
    const { hod, abhi, syringe: syr } = f; f.cast(f.street.scene, hod, abhi); const H = f.hodWalks(s, { arms: 0.5 }), h = H.hands[0], draw = E(0.15, 1.1, u), show = E(1.0, 1.7, u);
    h.p = blend([0.1, 1.12, 0.13], blend([0.25, 1.12, 0.3], [0.24, 1.2, 0.33], show), draw); h.pole = [0.9, -0.7, -0.4]; h.aim = { thumb: V(lerp(-0.7, 0.05, draw), lerp(0.4, 1, draw), lerp(-0.2, -0.12, draw)), fingers: V(-0.75, 0, -0.65), k: 1 }; H.chest[1] += 0.12 * (1 - draw);
    abhi.pose(f.abhiWalks(s, 1)); hod.grip(0, 1.05, lerp(0.75, 0.55, show)); syr.hold(hod.palm[0], false); syr.group.translateZ(-0.05); syr.fill = 1 - 0.07 * E(2.1, 2.5, u); hod.pose(H); f.point(TIP); f.squirtAt.visible = true; f.squirtAt.position.copy(TIP);
    chem(f, P1.copy(TIP).add(V(-0.03, -0.1, -0.14)), 0.24); key(f, 1.5, 2.0, H.z - 1.2, 1.7, 0xffd9b0); f.near = [2, 3, 4];
    f.look([lerp(1.1, 1.05, k), lerp(1.36, 1.32, k), H.z - 0.78], [0.62, lerp(1.17, 1.31, show), H.z - 0.33], 37);
  },
  behind(f, u, s, k) {
    f.cast(f.street.scene, f.hod, f.abhi); const A = f.abhiWalks(s, 1.3); f.abhi.pose(A); hodStrikes(f, s); f.near = [3, 4, 5]; key(f, -0.6, 2.4, A.z - 1.8, 3.2); chem(f, f.point(TIP), 0.7);
    f.look([lerp(-1.5, -1.3, k), 1.44, A.z - lerp(2.25, 1.95, k)], [lerp(-0.24, -0.16, k), lerp(1.4, 1.48, k), A.z + 0.1], 32);
  },
  jab(f, u, s, k) {
    f.cast(f.street.scene, f.abhi, f.hod); f.dying(s); hodStrikes(f, s); f.near = [3, 4, 5]; const spot = f.neck(V()); f.fx.jab.points.position.copy(spot);
    const beat = f.calm ? 0 : E(0.3, 0.36, (u * 2.2) % 1) * (1 - E(0.62, 0.7, (u * 2.2) % 1)); f.level = (i) => 1 - beat * 0.85; key(f, 0.5, 2.1, -34.9, 1.9 * (1 - beat * 0.6)); chem(f, P1.copy(spot).add(V(0.14, 0.12, -0.12)), 0.7);
    f.look([lerp(0.42, 0.34, k), 1.6, lerp(-34.86, -34.72, k)], [-0.22, 1.52, -33.75], 34, { shake: 0.5 * E(JAB - 0.02, JAB, s) * exp(-(s - JAB) * 7), hand: 1 });
  },
  fall(f, u, s, k) {
    f.cast(f.street.scene, f.abhi, f.hod); f.dying(s); hodStrikes(f, s); f.near = [3, 4, 5]; const drop = E(DROP + 0.3, LAND + 0.1, s), dead = s > LAND ? 1 - E(LAND, LAND + 0.12, s) : 1;
    f.level = (i) => (s < LAND ? f.tired(i, s * 1.25) : i === 4 ? max(dead * 1.5, 0.42 * E(LAND + 0.62, LAND + 0.7, s)) : dead); chem(f, f.neck(P1).add(V(0.1, 0.1, 0)), 1.0); key(f, -2.2, 2.6, -34.2, 2.6 * (0.25 + 0.75 * dead));
    f.look([lerp(-3.5, -3.2, k), lerp(1.2, 0.75, drop), lerp(-34.0, -35.0, k)], [lerp(-0.1, -0.3, drop), lerp(1.0, 0.8, drop), lerp(-33.9, -35.05, max(drop, 0.45 * E(0, 2.4, u)))], 46, { shake: s > LAND ? exp(-(s - LAND) * 5) : 0 });
  },
  // From where Abhishek lies.
  over(f, u, s, k) {
    f.cast(f.street.scene, f.abhi, f.hod); f.dying(s); hodStrikes(f, s); f.near = [3, 4, 5]; f.level = (i) => (i === 4 ? 0.85 : i > 4 ? 0 : 0.35 * f.tired(i, s)); chem(f, f.point(TIP), 0.9); key(f, -1.6, 0.9, -35.4, 1.5, 0xa9c4ff);
    f.look([HEAD.x - 0.5, lerp(0.42, 0.46, k), HEAD.z - lerp(1.0, 0.86, k)], [-0.04, lerp(0.92, 1.0, k), -33.5], 32);
  },
  smile(f, u, s, k) {
    f.cast(f.street.scene, f.abhi, f.hod); f.dying(s); const H = hodStrikes(f, s), d = [-sin(0.42), -cos(0.42)]; H.head[0] += 0.06; H.head[2] += 0.1 * E(1.2, 2.4, u); f.hod.pose(H); f.hod.smile = 1.5 * E(0.7, 2.3, u); f.near = [3, 4, 5]; f.level = (i) => (i === 4 ? 0.8 : 0.3);
    const x = H.x, z = H.z; key(f, x + d[0] * 1.3 - 0.75, 2.05, z + d[1] * 1.1, 2.7); chem(f, P1.set(x + d[0] * 0.55 + 0.1, 1.02, z + d[1] * 0.55), 0.55);
    f.look([x + d[0] * lerp(1.3, 1.12, k) + 0.14, 1.3, z + d[1] * lerp(1.3, 1.12, k)], [x + d[0] * 0.06, 1.53, z + d[1] * 0.06], 27);
  },
  crush(f, u, s) {
    const { hod, loose, heel } = f; f.cast(f.street.scene, hod, f.abhi); f.dying(s); const H = f.hodWalks(s), S = f.walk.hod.foot(0, s, f.walk.hod.root(s)), lift = E(45.72, 46.05, s), down = ramp(46.14, STOMP, s) ** 2, twist = E(STOMP + 0.1, STOMP + 0.55, s);
    const q = H.feet[0]; q.x = lerp(S.x, heel.x, lift); q.z = lerp(S.z, heel.z, lift); q.y = hod.spec.ankle + 0.24 * lift * (1 - down); q.pitch = 0.25 * lift * (1 - down); q.yaw += twist * 0.3; H.hip[1] -= 0.03 * down; H.hip[0] -= 0.05 * lift; hod.pose(H);
    const g = loose.group, fall = max(0, s - SPILL), y = 0.85 - 4.9 * fall * fall, hit = Math.sqrt(0.83 / 4.9), b = max(0, fall - hit), hop = b < 0.2 ? b * (0.2 - b) * 4.9 : 0; g.visible = s > SPILL && s < STOMP; loose.fill = 0.35; g.position.set(heel.x, max(0.024, y) + (b > 0 ? hop : 0), heel.z); g.rotation.set(b > 0 ? 0 : (hit - fall) * 5, 1.1 + min(b, 0.3), 0);
    f.pool.scale.setScalar(0.05 + 0.55 * back(ramp(STOMP, STOMP + 0.6, s))); f.near = [3, 4, 5]; f.level = (i) => (i === 4 ? 0.9 : 0.3); chem(f, P1.set(heel.x - 0.1, 0.16, heel.z - 0.12), s < STOMP ? (b > 0 ? 0.6 : 0.2) : 0.9 + 1.4 * exp(-(s - STOMP) * 4)); key(f, heel.x - 0.9, 0.8, heel.z - 0.9, 0.9);
    f.look([heel.x - 0.62, 0.17, heel.z - 0.62], [heel.x + 0.02, 0.13, heel.z + 0.02], 36, { shake: s > STOMP ? 0.35 * exp(-(s - STOMP) * 8) : 0 });
  },
  leave(f, u, s, k) {
    f.cast(f.street.scene, f.hod, f.abhi); f.dying(s); f.abhi.face(0.35, 0, 0); f.hod.pose(f.hodWalks(s, { arms: 1.1, sway: 1.1 })); f.pool.scale.setScalar(0.6); f.near = [4, 5, 6]; f.level = (i) => (i === 4 ? 0.62 * f.tired(i, s) : i === 5 ? 0.95 : i === 6 ? 0.8 : 0.4); chem(f, P1.set(f.heel.x, 0.2, f.heel.z), 0.7);
    f.look([lerp(0.62, 0.56, k), lerp(0.3, 0.42, k), -32.55], [0.12, 0.78, -37.5], 40);
  },
  // His own face, from straight above, while the stuff goes through him.
  change(f, u, s) {
    const S = f.street, gone = 4.5, was = u < gone, body = was ? f.abhi : f.dead; f.cast(S.scene, body); const P = f.lying(body, u), up = E(7.5, 8.9, u);
    const jerk = f.calm ? 0.3 : 1, tw = E(1.0, 3.8, u) * jerk; if (was) { P.head[1] += wob(u * 7, 41) * 0.16 * tw; P.head[2] += wob(u * 5, 42) * 0.12 * tw; P.jaw = 0.24 + 0.5 * E(2.4, 4.2, u) + wob(u * 9, 43) * 0.1 * tw; P.chest[0] += 0.2 * E(2.8, 4.2, u); }
    else { const look = E(6.35, 6.5, u); P.head = [0.3 - 0.36 * look + 0.42 * up, 0.1 - 0.1 * look, 0.16 - 0.3 * look + wob(u * 3, 44) * 0.05]; P.neck[0] = 0.1 + 0.1 * up; P.spine[0] -= 0.4 * up; P.chest[0] -= 0.32 * up; P.jaw = 0.04 + 0.12 * look + 0.5 * E(6.9, 7.7, u); P.hands.forEach((h, i) => { h.p = blend(h.p, [0.34 + i * 0.1, 1.5, 0.72], E(7.6, 8.7, u)); }); }
    body.pose(P); const e = E(0.2, 0.5, u); if (was) { f.infect(lerp(0.18, 1, E(0.2, 3.9, u)), 1.4, E(0.6, 4, u)); f.abhi.pain = lerp(0.5, 1.25, E(0.8, 3.4, u)); const open = 0.3 + 0.5 * E(0.8, 1.1, u) * (1 - f.blink(u, 0.95)) + 1.1 * E(3.0, 3.3, u); f.abhi.face(open, wob(u * 3.1, 45) * 0.5 * e, -0.35 * E(2.6, 3.4, u) + wob(u * 2.7, 46) * 0.3 * e); }
    if (f.anchor === undefined) { const Q = f.lying(f.abhi, 0); f.abhi.pose(Q); f.anchor = f.abhi.at('head', V(), 0, 0.13, -0.13).clone(); body.pose(P); }
    const a = f.anchor, bk = [sin(BODY.yaw), cos(BODY.yaw)], rise = lerp(1.2, 0.98, E(0, 4.4, u)) + 0.3 * E(7.3, 8.9, u), beat = f.calm ? 0 : wob(u * 3.2, 47) * 0.25; S.wet.shine.value = 1; f.near = [4, 3, 5];
    const lamp = was ? 0.9 + beat - 0.5 * E(3.4, 4.2, u) : 0.75 + 0.2 * f.tired(4, s); f.level = (i) => (i === 4 ? lamp : 0.2); key(f, a.x + 0.7, a.y + 1.1, a.z + 0.6, was ? 1.5 * lamp : 1.25, was ? 0xffd0a0 : 0xbfd0ff); chem(f, P1.set(a.x + 0.3, a.y + 0.25, a.z + 0.35), was ? 0.5 + 0.7 * E(1, 3.6, u) : 0.45);
    f.look([a.x - bk[0] * 0.16, a.y + rise, a.z - bk[1] * 0.16], [a.x - bk[0] * 0.05, a.y, a.z - bk[1] * 0.05], 29, { up: [bk[0], 0, bk[1]], roll: lerp(-0.1, 0.12, u / 9.4), hand: 0.6 });
    f.kill = (1 - E(f.calm ? 3.9 : 4.3, gone - 0.05, u) * (1 - E(5.3, f.calm ? 6 : 5.42, u))) * (1 - E(8.95, 9.2, u));
  },
  card(f, u, s, k) {
    const S = f.street, c = f.card.position; f.cast(S.scene, f.dead); f.dead.pose(f.shamble(f.walk.dead, s)); f.near = [4, 3, 5]; f.level = (i) => (i === 4 ? 0.9 * f.tired(4, s) : 0.35); key(f, c.x - 0.55, 0.9, c.z - 0.5, 2.2);
    f.look([c.x - 0.13, lerp(0.17, 0.145, k), c.z + 0.3], [c.x + 0.05, 0.012, c.z - 0.05], 34, { shake: s > f.stepAt ? 0.25 * exp(-(s - f.stepAt) * 9) : 0 }); f.kill = E(0, 0.35, u);
  },
  claw(f, u, s) {
    const S = f.street, at = f.clawAt(u), done = E(5.0, 5.5, u), P = f.shamble(f.shuffle, u, 0.4); f.cast(S.scene, f.dead); f.carving.draw(at.k);
    const h = P.hands[1], work = E(0.05, 0.4, u) * (1 - done), rough = work * at.on; h.w = V(WALL_X - 0.12 - (1 - at.on) * 0.1, CARVE.y + at.y - 0.02, CARVE.z + at.x + 0.01); h.k = work; h.pole = [0.7, -0.8, -0.3]; h.aim = { thumb: V(0, 0.75, 0.65), fingers: V(0.85, 0.35, -0.2), k: work }; P.hands[0].p = [0.42, 1.05, 0.26];
    P.spine[0] -= 0.1; P.chest[2] += wob(u * 6, 51) * 0.05 * rough; P.head = [-0.06 + (at.y * 0.35 + wob(u * 7, 52) * 0.06) * work, 0.32 * work + 0.55 * done, 0.12 * work + wob(u * 0.9, 53) * 0.1]; P.jaw = 0.1 + 0.12 * rough + 0.34 * E(5.5, 6.2, u); f.dead.pose(P);
    f.near = [5, 4, 6]; f.level = (i) => (i === 5 ? f.tired(5, s + 0.6) : 0.7); key(f, 0.9, 2.5, CARVE.z - 1.6, 3.4, 0xc4d6ff); const out = E(1.6, 5.2, u);
    f.look([lerp(1.35, 0.05, out), lerp(1.75, 1.6, out), CARVE.z - lerp(1.35, 1.55, out)], [WALL_X, lerp(1.6, 1.5, out), CARVE.z + lerp(-0.42, 0.3, out)], lerp(34, 38, out), { shake: 0.06 * rough }); f.kill = E(0, 0.3, u);
  },
  gate(f, u, s, k) {
    const M = f.maze, G = M.gate, o = M.out, d = M.side; f.cast(M.scene, f.dead); f.dead.pose(f.shamble(f.path.dead, u + 0.6)); M.doors(0.85); M.prints.u.now.value = 1; M.prints.u.power.value = 1; M.trail.uniforms.k.value = 0.03; M.trail.uniforms.upto.value = 999; M.prints.mesh.count = 9999; M.world.moon.intensity = M.moonI; M.world.hemi.intensity = M.hemiI; M.torch.intensity = 0; M.flame.visible = false;
    M.scene.fog.density = 0.035; const p = f.dead.group.position; M.key.position.set(p.x + o.x * 2.2 + d.x * 1.6, 2.6, p.z + o.z * 2.2 + d.z * 1.6); M.key.intensity = 5; M.chem.position.set(p.x - o.x * 1.6, 0.35, p.z - o.z * 1.6); M.chem.intensity = 1.4; f.view.u.bright.value = 1.35;
    const e = E(0, 1, k), r = lerp(8.4, 9.2, e); f.look([G.x + o.x * r + d.x * lerp(1.5, 0.5, e), lerp(0.45, 2.3, e), G.z + o.z * r + d.z * lerp(1.5, 0.5, e)], [G.x, lerp(1.25, 1.6, e), G.z], 40); f.kill = E(0, 0.4, u);
  },
  // Up and over the walls, until the whole maze is in the picture, with one small light moving in it.
  maze(f, u, s, k) {
    const M = f.maze, G = M.gate, o = M.out, d = M.side, R = M.route, mid = M.maze.size / 2, e = E(0, 0.86, k); f.cast(M.scene, f.dead); f.dead.pose(f.shamble(f.path.dead, min(u + 6.2, 19))); M.doors(0.85);
    const run = min(R.length - 0.6, R.length * 0.52 + u * 1.5), q = R.at(run), flick = f.calm ? 1 : 0.86 + 0.14 * wob(u * 5, 61); M.torch.position.set(q.x, 1.5, q.z); M.torch.intensity = 9 * flick * E(0.8, 2.4, u); M.flame.visible = true; M.flame.position.set(q.x, 1.5, q.z); M.flame.scale.setScalar(lerp(1.4, 2.6, e)); M.flame.material.opacity = 0.9 * flick * E(0.8, 2.4, u);
    M.prints.u.now.value = 1; M.prints.mesh.count = floor(run / 0.62); M.trail.uniforms.upto.value = run; M.trail.uniforms.k.value = lerp(0.03, 0.7, e); M.key.intensity = 5 * (1 - e); M.world.moon.intensity = lerp(M.moonI, 1.5, e); M.world.hemi.intensity = lerp(M.hemiI, 0.4, e); const p = f.dead.group.position; M.chem.position.set(p.x, 1.2, p.z); M.chem.intensity = 3; M.scene.fog.density = lerp(0.03, 0.002, e); f.view.u.bright.value = lerp(1.35, 1.9, e);
    const from = [G.x + o.x * 9.2 + d.x * 0.5, 2.3, G.z + o.z * 9.2 + d.z * 0.5], to = [mid + o.x * mid * 1.05, M.maze.size * 1.06, mid + o.z * mid * 1.05], h = E(0, 0.8, k); f.look([lerp(from[0], to[0], e), lerp(from[1], to[1], e), lerp(from[2], to[2], e)], [lerp(G.x, mid, h), lerp(1.6, 0, h), lerp(G.z, mid, h)], lerp(40, 42, e));
  },
};
