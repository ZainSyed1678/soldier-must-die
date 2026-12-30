// Everything drawn on the canvas: scene, first-person weapon, sparks, blood and the final grade.
import * as THREE from 'three';
import { MODES, SEE, TORCH, TORCH_ANGLE } from '/shared/constants.js';
import { rayWalls } from '/shared/maze.js';
import { World, warmTextures } from './world.js';
import { makePistol, makeRifle, makeHands, setGunEnv } from './guns.js';
import { SoldierModel, warmSoldier, heldSabbal, bake } from './soldier.js';
import { MonsterModel, warmMonster } from './monster.js';
import { HodModel, warmHod } from './hod.js';
import { JobbedModel } from './jobbed.js';
import { AbhishekModel, warmAbhishek } from './abhishek.js';
import { VarmanModel, warmVarman } from './varman.js';
import { flashTexture, bloodTexture, holeTexture, softGlowTexture } from './textures.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const R = Math.random, V = () => new THREE.Vector3();
const t1 = V(), t2 = V(), obj = new THREE.Object3D(), Z = new THREE.Vector3(0, 0, 1);

const POST_FS = `
  uniform sampler2D tex; uniform vec2 px; uniform float time, hurt, fear, reveal, dark, bright, grain, dead, day;
  varying vec2 u;
  float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  void main(){
    vec2 c = u - 0.5; float r2 = dot(c, c);
    float ca = (0.0012 + hurt * 0.006 + fear * 0.0035) * r2 * 4.0;
    vec3 col = vec3(texture2D(tex, u + c * ca).r, texture2D(tex, u).g, texture2D(tex, u - c * ca).b);
    vec3 glow = vec3(0.0);                                     // cheap bloom: only the really bright bits leak
    for (int i = 0; i < 12; i++) { float a = float(i) * 2.399; vec2 o = vec2(cos(a), sin(a)) * sqrt(float(i) + 0.5) * 5.5 * px; glow += max(texture2D(tex, u + o).rgb - 0.9, 0.0); }
    col += min(glow / 12.0, 3.0) * 0.5;
    col = aces(col * bright);
    float l = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, vec3(l) * vec3(0.93, 0.99, 1.06), (0.14 + fear * 0.4 + dead * 0.55) * (1.0 - day));
    float vig = smoothstep(0.85, 0.12, r2 * (1.15 + fear * 1.1 + dark * 0.6));
    col *= mix(1.0, vig, 0.85 * (1.0 - day * 0.75));
    col = mix(col, vec3(0.42, 0.015, 0.01) * (0.35 + l), hurt * smoothstep(0.05, 0.42, r2));
    float edge = smoothstep(0.2, 0.62, r2) * reveal;
    col += vec3(1.0, 0.2, 0.08) * edge * (0.4 + 0.1 * sin(time * 12.0));
    col = pow(col, vec3(1.0 / 2.2));
    float g = h(u / px + fract(time) * 431.0) - 0.5;
    col += g * (grain * (1.0 - l * 0.6) + 0.004);
    gl_FragColor = vec4(col, 1.0);
  }`;

class Particles {
  constructor(n, size, blending) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.g = new Float32Array(n); this.base = new Float32Array(n * 3); this.sz = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); geo.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); geo.setAttribute('sz', new THREE.BufferAttribute(this.sz, 1));
    this.m = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { s: { value: size } },
      vertexShader: 'attribute vec4 col; attribute float sz; uniform float s; varying vec4 c; void main(){ c = col; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = s * sz / max(0.1, -p.z); }',
      fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(c.rgb, c.a * smoothstep(0.5, 0.15, d)); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 8;
  }
  add(x, y, z, vx, vy, vz, life, size, grav, r, g, b, a) {
    const i = this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.life[i] = this.max[i] = life; this.g[i] = grav; this.sz[i] = size; this.c.set([r, g, b, a], i * 4); this.base[i * 3] = a;
  }
  update(dt) {
    const drag = Math.exp(-dt * 2.2);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.c[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt; const j = i * 3;
      this.v[j] *= drag; this.v[j + 2] *= drag; this.v[j + 1] = this.v[j + 1] * drag - this.g[i] * dt;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      if (this.p[j + 1] < 0.015) { this.p[j + 1] = 0.015; this.v[j] *= 0.5; this.v[j + 1] *= -0.25; this.v[j + 2] *= 0.5; }
      this.c[i * 4 + 3] = this.base[j] * Math.max(0, this.life[i] / this.max[i]);
    }
    const a = this.m.geometry.attributes; a.position.needsUpdate = a.col.needsUpdate = a.sz.needsUpdate = true;
  }
}

class Decals {
  constructor(tex, n, color, opacity) {
    this.n = n; this.i = 0;
    this.m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), n);
    this.m.frustumCulled = false; this.m.renderOrder = 2; this.clear();
  }
  clear() { obj.scale.setScalar(0); obj.updateMatrix(); for (let k = 0; k < this.n; k++) this.m.setMatrixAt(k, obj.matrix); this.m.instanceMatrix.needsUpdate = true; obj.scale.setScalar(1); }
  add(x, y, z, nx, ny, nz, size, slot = -1) {
    const k = slot >= 0 ? slot : (this.i = (this.i + 1) % this.n);
    obj.position.set(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006);
    obj.quaternion.setFromUnitVectors(Z, t1.set(nx, ny, nz)); obj.rotateZ(slot >= 0 ? k * 1.7 : R() * 6.28); obj.scale.setScalar(size); obj.updateMatrix();
    this.m.setMatrixAt(k, obj.matrix); this.m.instanceMatrix.needsUpdate = true;
    return k;
  }
}

export class View {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping;
    this.scale = 1; this.quality = 'high'; this.frames = this.slow = this.span = this.good = 0; this.top = 2; this.settle = 2;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.06, 260);
    this.u = { tex: { value: null }, px: { value: new THREE.Vector2() }, time: { value: 0 }, hurt: { value: 0 }, fear: { value: 0 }, reveal: { value: 0 }, dark: { value: 0 }, bright: { value: 1 }, grain: { value: 0.055 }, dead: { value: 0 }, day: { value: 0 } };
    this.post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: POST_FS }));
    this.post.frustumCulled = false; this.postScene = new THREE.Scene(); this.postScene.add(this.post); this.postCam = new THREE.Camera();
    this.time = 0; this.slow = 0; this.frames = 0; this.shake = 0; this.rumble = 0; this.scareT = 9;
  }

  // Heavy one-off work, split so the loading screen can breathe between steps.
  *load() {
    yield 'Pouring concrete'; warmTextures(); this.flashTex = flashTexture();
    yield 'Oiling the guns'; setGunEnv(this.renderer); this.buildGun();
    yield 'Dressing soldiers'; warmSoldier(); this.soldiers = Array.from({ length: MODES.big.players }, (_, i) => new SoldierModel(i)); this.soldiers.forEach((s) => this.scene.add(s.root));
    yield 'Breaking legs'; warmMonster(); this.monster = new MonsterModel(); this.scene.add(this.monster.group);
    yield 'Something else is in here'; warmHod(); this.hod = new HodModel(); this.scene.add(this.hod.group);
    this.jobbed = [0, 1].map((i) => new JobbedModel(i)); this.scene.add(...this.jobbed.map((j) => j.group));
    yield 'Waking the office'; warmAbhishek(); this.abhisheks = Array.from({ length: MODES.big.abhisheks }, (_, i) => new AbhishekModel(i)); this.scene.add(...this.abhisheks.map((a) => a.group));
    yield 'Somebody is dancing'; warmVarman();
    this.buildFx(); this.buildStage();
    this.varman = new VarmanModel(this.glow); this.scene.add(this.varman.group, this.varman.lamp, this.varman.lamp.target);
    // Whoever stands behind a wall is not lit by what happens on the other side of it.
    for (const g of [...this.soldiers.map((s) => s.root), this.monster.group, this.hod.group, ...this.jobbed.map((j) => j.group), ...this.abhisheks.map((a) => a.group), this.varman.group]) g.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  }

  // The crawler's face in your own. It happens on a small stage of their own, drawn over the maze, so no wall can get in the way.
  buildStage() {
    this.stage = new THREE.Scene(); this.stageCam = new THREE.PerspectiveCamera(62, 1, 0.02, 12);
    const front = new THREE.PointLight(0xcfe2ff, 1.5, 5, 1.3); front.position.set(0.35, 1.7, -1.5);
    this.stage.add(new THREE.HemisphereLight(0x5a6c88, 0x1a0503, 0.35), front); this.stageLight = front;
    this.face = new MonsterModel(); this.stage.add(this.face.group);
  }
  scare() { this.scareT = 0; this.face.group.visible = this.face.fresh = true; }

  buildGun() {
    this.vm = new THREE.Scene(); this.vmCam = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
    this.vmHemi = new THREE.HemisphereLight(0x9db2cf, 0x2a2620, 1.15); this.vmKey = new THREE.DirectionalLight(0xb4c8e6, 1.5); this.vmKey.position.set(-1, 2, 0.6);
    this.vmFlash = new THREE.PointLight(0xffa04a, 0, 2, 1.4);
    this.vm.add(this.vmHemi, this.vmKey, this.vmFlash);
    const hands = makeHands();
    this.guns = [makePistol(), makeRifle()].map((g, i) => {
      const u = g.userData, hold = new THREE.Group(), body = bake(g, [u.slide, u.mag]);
      const moving = (o) => { const w = new THREE.Group(), b = bake(o); w.add(b); hold.add(w); return w; };
      hold.add(body);
      const slide = moving(u.slide), mag = moving(u.mag);
      const right = i ? hands.right.clone() : hands.right, left = i ? hands.leftRifle : hands.leftPistol, lh = new THREE.Group();
      lh.add(left); if (i) lh.position.copy(u.left);
      hold.add(right, lh);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(5, 4, 3) }));
      fl.position.copy(u.muzzle); fl.position.z -= 0.03; fl.visible = false; hold.add(fl);
      const root = new THREE.Group(); root.add(hold); root.visible = false; this.vm.add(root);
      return { root, hold, slide, mag, left: lh, home: lh.position.clone(), flash: fl, muzzle: u.muzzle, port: u.port };
    });
    this.g = { w: 0, shown: 0, raise: 0, kick: 0, kickV: 0, rot: 0, rotV: 0, sx: 0, sy: 0, bob: 0, amt: 0, flashT: 0, slideT: 9, hush: 0 };
  }

  buildFx() {
    this.lamp = new THREE.PointLight(0xb9cbe4, 2.4, SEE + 0.8, 1);          // your own eyes in the dark
    this.glow = softGlowTexture();
    // There is one rifle, so one flashlight: in your hands, in someone else's, or lying where they dropped it.
    // It never leaves the scene, only goes dark, because changing the number of lights rebuilds every shader.
    const t = this.torch = new THREE.SpotLight(0xfff0d2, 0, TORCH + 2, TORCH_ANGLE, 0.6, 0.75);
    t.castShadow = true; t.shadow.mapSize.set(1024, 1024); t.shadow.camera.near = 0.12; t.shadow.bias = -0.002; t.shadow.normalBias = 0.02; t.shadow.autoUpdate = false;
    this.beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xfff0d2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.scene.add(t, t.target, this.beam);
    this.thrown = [];                              // sabbals in the air
    this.wisps = this.soldiers.map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0x7fb4d6, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.visible = false; this.scene.add(s); return s; });
    // Gunfire. Its light needs shadows, or it would shine straight through the walls into every corridor nearby. They are drawn once per shot.
    this.flashes = [0, 1].map(() => {
      const l = new THREE.PointLight(0xffa552, 0, 26, 0.6), s = l.shadow; l.life = 0; l.castShadow = true;
      s.mapSize.set(512, 512); s.camera.near = 0.1; s.bias = -0.0001; s.normalBias = 0.03; s.autoUpdate = false; return l;
    });
    this.scene.add(this.lamp, ...this.flashes);
    this.sparks = new Particles(260, 1000, THREE.AdditiveBlending); this.puffs = new Particles(220, 1000, THREE.NormalBlending);
    this.holes = new Decals(holeTexture(), 90, 0xffffff, 0.9); this.blood = new Decals(bloodTexture(), 40, 0x3a0504, 0.96);
    this.scene.add(this.sparks.m, this.puffs.m, this.holes.m, this.blood.m);
    this.tracers = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; m.life = 0; m.renderOrder = 9; this.scene.add(m); return m; });
    this.flares = Array.from({ length: 4 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: new THREE.Color(5, 4, 3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.visible = false; s.life = 0; this.scene.add(s); return s; });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08a3c, metalness: 0.8, roughness: 0.35 }), sg = new THREE.CylinderGeometry(0.0055, 0.006, 0.024, 7);
    this.shells = Array.from({ length: 18 }, () => { const m = new THREE.Mesh(sg, brass); m.visible = false; m.v = V(); m.life = 0; this.scene.add(m); return m; });
    this.pools = [];
  }

  setMaze(maze) {
    if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
    this.world = new World(maze);
    this.scene.add(this.world.group); this.scene.fog = this.world.fog;
    this.holes.clear(); this.blood.clear(); this.pools = [];
    for (const s of this.soldiers) { s.root.visible = false; s.ghost.visible = false; s.reset(0, 0, 0); s.gun.visible = true; }
    this.varman.hide(); this.monster.group.visible = false; this.monster.fresh = true; this.hod.group.visible = false; for (const j of this.jobbed) j.group.visible = false; for (const a of this.abhisheks) { a.group.visible = false; a.fresh = true; }
    for (const s of this.thrown) this.scene.remove(s); this.thrown = []; this.scareT = 9; this.rumble = 0;
    this.setTorch(null); for (const s of this.wisps) s.visible = false;
    for (const l of this.flashes) { l.life = 0; l.shadow.needsUpdate = true; }
    this.g.w = 0; this.g.raise = 0;
    for (const k of ['hurt', 'fear', 'reveal', 'dark', 'dead', 'day']) this.u[k].value = 0;
    this.shake = 0; this.settle = 2;
  }

  setQuality(q) { this.quality = q; this.scale = 1; this.top = 2; this.settle = 1.5; this.resize(true); }
  resize(force) {
    const w = innerWidth, h = innerHeight, cap = this.quality === 'low' ? 0.8 : 1.5, pr = Math.min(devicePixelRatio, cap) * this.scale;
    const key = `${w}x${h}x${pr.toFixed(3)}x${this.quality}`;
    if (key === this.key && !force) return;
    this.key = key;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    const W = Math.max(2, Math.floor(w * pr)), H = Math.max(2, Math.floor(h * pr));
    this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.quality === 'low' ? 0 : 4 });
    this.u.tex.value = this.rt.texture; this.u.px.value.set(1 / W, 1 / H);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    for (const c of [this.vmCam, this.stageCam]) if (c) { c.aspect = w / h; c.updateProjectionMatrix(); }
    const s = H / (2 * Math.tan(THREE.MathUtils.degToRad(35)));
    if (this.sparks) this.sparks.m.material.uniforms.s.value = this.puffs.m.material.uniforms.s.value = s;
  }

  // at: { x, y, z, dx, dy, dz, mine } or null for nobody. Someone else's also shows as a glare when it points at you.
  setTorch(at, k = 1) {
    const t = this.torch;
    t.intensity = at ? 9 * k : 0; this.beam.material.opacity = 0; this.beam.visible = false;
    if (!at) return;
    t.position.set(at.x, at.y, at.z); t.target.position.set(at.x + at.dx, at.y + at.dy, at.z + at.dz); t.target.updateMatrixWorld(); t.updateMatrixWorld();
    t.shadow.needsUpdate = true;
    if (at.mine) return;
    const to = t1.copy(this.camera.position).sub(t.position), d = to.length() || 1, face = (to.x * at.dx + to.y * at.dy + to.z * at.dz) / d;
    this.beam.position.copy(t.position); this.beam.visible = true;
    this.beam.material.opacity = 0.12 + 0.88 * THREE.MathUtils.smoothstep(face, 0.75, 1); this.beam.scale.setScalar(0.4 + 2.4 * THREE.MathUtils.smoothstep(face, 0.86, 1));
  }

  // --- effects ----------------------------------------------------------------------------------
  light(x, y, z, amp) { const l = this.flashes[0].life <= this.flashes[1].life ? this.flashes[0] : this.flashes[1]; l.position.set(x, y, z); l.life = 1; l.amp = amp; l.shadow.needsUpdate = true; }
  tracer(ax, ay, az, bx, by, bz) {
    const m = this.tracers.find((t) => t.life <= 0); if (!m) return;
    m.a = t1.set(ax, ay, az).clone(); m.d = new THREE.Vector3(bx - ax, by - ay, bz - az); m.len = m.d.length(); m.d.normalize(); m.life = 1; m.at = Math.min(0.6, m.len * 0.1); m.visible = true;
  }
  impact(x, y, z, nx, ny, nz, decal = true) {
    if (decal) this.holes.add(x, y, z, nx, ny, nz, 0.075 + R() * 0.05);
    for (let i = 0; i < 9; i++) this.sparks.add(x, y, z, nx * 2.4 + (R() - 0.5) * 4.5, ny * 2 + R() * 2.6, nz * 2.4 + (R() - 0.5) * 4.5, 0.12 + R() * 0.28, 0.011 + R() * 0.012, 9, 3, 1.7, 0.6, 1);
    for (let i = 0; i < 6; i++) this.puffs.add(x, y, z, nx * 0.8 + (R() - 0.5) * 0.8, ny * 0.5 + R() * 0.5, nz * 0.8 + (R() - 0.5) * 0.8, 0.5 + R() * 0.7, 0.12 + R() * 0.22, -0.05, 0.055, 0.055, 0.055, 0.4);
  }
  spray(x, y, z, dx, dz, n = 16) {
    for (let i = 0; i < n; i++) this.puffs.add(x, y, z, dx * 1.6 + (R() - 0.5) * 2.4, R() * 1.9 - 0.3, dz * 1.6 + (R() - 0.5) * 2.4, 0.4 + R() * 0.5, 0.025 + R() * 0.05, 8, 0.09, 0.006, 0.004, 0.95);
    for (let i = 0; i < 3; i++) this.blood.add(x + dx * R() * 1.2 + (R() - 0.5) * 0.7, 0.002, z + dz * R() * 1.2 + (R() - 0.5) * 0.7, 0, 1, 0, 0.18 + R() * 0.4);
  }
  scraps(x, y, z) { for (let i = 0; i < 9; i++) this.puffs.add(x, y, z, (R() - 0.5) * 2.2, R() * 1.6, (R() - 0.5) * 2.2, 0.6 + R() * 0.6, 0.03 + R() * 0.04, 2, 0.4, 0.4, 0.38, 0.9); }   // paper does not bleed
  bleedOut(x, z) { this.pools.push({ x, z, s: 0.2, slot: this.blood.add(x, 0.004 + this.pools.length * 0.001, z, 0, 1, 0, 0.2) }); }
  flare(x, y, z) { const s = this.flares.find((f) => f.life <= 0); if (!s) return; s.position.set(x, y, z); s.material.rotation = R() * 6.28; s.scale.setScalar(0.42 + R() * 0.22); s.life = 1; s.visible = true; }

  // A sabbal leaves somebody's hand. It flies here by itself until the round says where it came down.
  toss(i, x, y, z, v) { const s = heldSabbal(); s.i = i; s.v = new THREE.Vector3(...v); s.life = 3; s.position.set(x, y, z); s.rotation.set(0, Math.atan2(-v[0], -v[2]), 0, 'YXZ'); this.scene.add(s); this.thrown.push(s); }
  landed(i) { this.thrown = this.thrown.filter((s) => { if (s.i === i) this.scene.remove(s); return s.i !== i; }); }

  fireGun(w) {
    const g = this.g, r = w ? 0.62 : 1;
    g.kickV += 2.1 * r; g.rotV += (w ? 3.4 : 9.5); g.flashT = 0.045; g.slideT = 0; this.shake = Math.min(1, this.shake + (w ? 0.13 : 0.22));
    const gun = this.guns[w]; gun.flash.scale.setScalar(w ? 0.2 + R() * 0.12 : 0.16 + R() * 0.08); gun.flash.rotation.z = R() * 6.28;
    const m = this.shells.find((s) => s.life <= 0);
    if (m) {
      const c = this.camera; m.position.set(0.17, -0.13, -0.42).applyMatrix4(c.matrixWorld);
      m.v.set(1.6 + R() * 0.8, 1.5 + R() * 0.8, 0.2 + R() * 0.4).applyQuaternion(c.quaternion); m.life = 1.6; m.visible = true; m.spin = 12 + R() * 14; m.hit = false;
    }
  }
  // Where the barrel appears to be, in the world.
  muzzleWorld(w, out) { return out.set(w ? 0.12 : 0.09, w ? -0.1 : -0.085, w ? -0.95 : -0.62).applyMatrix4(this.camera.matrixWorld); }

  updateGun(dt, s) {                               // s: { show, w, speed, reload (0..1), dmx, dmy, empty }
    const g = this.g;
    if (s.w !== g.w) { g.raise = damp(g.raise, 0, 26, dt); if (g.raise < 0.06) g.w = s.w; } else g.raise = damp(g.raise, s.show ? 1 : 0, 11, dt);
    g.sx = damp(g.sx, THREE.MathUtils.clamp(-s.dmx * 0.00075, -0.045, 0.045), 10, dt); g.sy = damp(g.sy, THREE.MathUtils.clamp(s.dmy * 0.00075, -0.04, 0.04), 10, dt);
    g.amt = damp(g.amt, Math.min(1, s.speed / 4.4), 9, dt); g.bob += dt * (s.speed > 0.3 ? (s.speed < 2 ? 2.4 : 5) + s.speed : 1.4); g.hush = damp(g.hush, s.hush ? 1 : 0, s.hush ? 3.2 : 14, dt);
    g.kickV += (-g.kick * 260 - g.kickV * 24) * dt; g.kick += g.kickV * dt; g.rotV += (-g.rot * 230 - g.rotV * 20) * dt; g.rot += g.rotV * dt;
    g.flashT -= dt; g.slideT += dt;
    this.guns.forEach((k, i) => {
      k.root.visible = i === g.w && g.raise > 0.02 && s.show;
      if (!k.root.visible) return;
      const rl = s.reload, dip = rl > 0 ? Math.sin(Math.min(1, rl * 1.12) * Math.PI) ** 0.6 : 0, down = 1 - g.raise;
      const bx = Math.sin(g.bob) * 0.011 * g.amt, by = -Math.abs(Math.cos(g.bob)) * 0.012 * g.amt + Math.sin(this.time * 1.7) * 0.0013;
      const base = i ? [0.118, -0.138, -0.35] : [0.078, -0.086, -0.4];
      k.root.position.set(base[0] + bx + g.sx - dip * 0.03, base[1] + by + g.sy - down * 0.3 - dip * (i ? 0.045 : 0.035) - g.hush * (i ? 0.085 : 0.06), base[2] + g.kick * 0.055 + dip * 0.05);
      k.root.rotation.set(g.rot * 0.05 + g.sy * 1.4 - down * 0.9 - g.hush * 0.2 + dip * (i ? 0.2 : 0.34), g.sx * 1.6 + 0.022 + dip * 0.3, g.sx * -1.8 - dip * (i ? 0.42 : 0.5) + bx * 1.5);
      const magOut = rl > 0.12 && rl < 0.72 ? Math.min(1, Math.min((rl - 0.12) / 0.14, (0.72 - rl) / 0.16)) : 0;
      k.mag.position.set(0, -magOut * 0.22, magOut * 0.03); k.mag.visible = magOut < 0.98;
      k.left.position.copy(k.home).add(t1.set(-0.02 * magOut, -magOut * 0.17, magOut * (i ? 0.17 : 0.03)));
      const sl = g.slideT < 0.09 ? Math.sin((g.slideT / 0.09) * Math.PI) : 0, rack = rl > 0.8 && rl < 0.97 ? Math.sin(((rl - 0.8) / 0.17) * Math.PI) : 0;
      k.slide.position.z = Math.max(sl, rack, s.empty && !i ? 0.85 : 0) * (i ? 0.05 : 0.038);
      k.flash.visible = g.flashT > 0;
    });
    this.vmFlash.intensity = g.flashT > 0 ? 3.2 : 0; this.vmFlash.position.set(0.09, -0.05, -0.75);
  }

  update(dt) {
    this.time += dt; this.u.time.value = this.time % 100;
    for (const l of this.flashes) { l.life = Math.max(0, l.life - dt * 15); l.intensity = l.life > 0 ? l.amp * l.life : 0; }
    for (const f of this.flares) if (f.life > 0) { f.life -= dt * 20; f.visible = f.life > 0; }
    for (const m of this.tracers) if (m.life > 0) {
      m.at += dt * 210; const len = Math.min(3.2, m.len - m.at);
      if (len <= 0.05) { m.life = 0; m.visible = false; continue; }
      m.position.copy(m.a).addScaledVector(m.d, m.at); m.scale.set(0.014, len, 1);
      const view = t1.copy(this.camera.position).sub(m.position), side = t2.copy(m.d).cross(view).normalize(), n = view.copy(side).cross(m.d);
      m.quaternion.setFromRotationMatrix(MAT.makeBasis(side, m.d, n));
    }
    for (const s of this.shells) if (s.life > 0) {
      s.life -= dt; s.v.y -= 9.8 * dt; s.position.addScaledVector(s.v, dt); s.rotation.x += s.spin * dt; s.rotation.z += s.spin * 0.7 * dt;
      if (s.position.y < 0.008) { s.position.y = 0.008; if (!s.hit && this.onShell) this.onShell(s.position); s.hit = true; s.v.y *= -0.35; s.v.x *= 0.5; s.v.z *= 0.5; s.spin *= 0.4; }
      s.visible = s.life > 0;
    }
    for (const s of this.thrown) {
      const l = s.v.length(), d = t1.copy(s.v).divideScalar(l || 1);
      if (l && rayWalls(this.world.maze, s.position.x, s.position.y, s.position.z, d.x, d.y, d.z, l * dt + 0.3) < Infinity) { s.v.x = s.v.z = 0; s.v.y = Math.min(0, s.v.y); }
      s.v.y -= 9.8 * dt; s.position.addScaledVector(s.v, dt); s.position.y = Math.max(0.03, s.position.y);
      if (s.v.x || s.v.z) s.rotateX(-13 * dt);
      if ((s.life -= dt) <= 0) this.landed(s.i);
    }
    for (const p of this.pools) if (p.s < 1.75) { p.s += dt * 0.22; this.blood.add(p.x, 0.004, p.z, 0, 1, 0, p.s, p.slot); }
    this.sparks.update(dt); this.puffs.update(dt);
    this.shake = damp(this.shake, 0, 9, dt); this.rumble = Math.max(0, this.rumble - dt / 1.6);
    this.updateScare(dt);
    for (const [k, v] of [['hurt', 2.2]]) this.u[k].value = damp(this.u[k].value, 0, v, dt);
  }

  updateScare(dt) {                                // out of the dark, in your face, gone: under a second
    if (this.scareT > 0.8) return;
    const t = this.scareT += dt, f = this.face, c = this.stageCam;
    if (t > 0.8) { f.group.visible = false; return; }
    f.update(dt, 0, 0, 0, 'windup', 0);
    const k = Math.min(1, t / 0.16), d = 0.36 + (1 - k * k) * 2.4 - Math.max(0, t - 0.16) * 0.12, w = 0.028;
    const head = t2.setFromMatrixPosition(f.b.head.matrixWorld);
    c.position.set(head.x + (R() - 0.5) * w, head.y + 0.1 + (R() - 0.5) * w, head.z - 0.1 - d);
    c.lookAt(head.x, head.y + 0.1, head.z); c.rotateZ((R() - 0.5) * 0.09); c.updateMatrixWorld();
    this.stageLight.position.copy(c.position).add(t1.set(0.25, 0.3, 0)); this.stageLight.intensity = t > 0.7 ? 0 : 1.5;
  }

  setCamera(x, y, z, yaw, pitch, roll = 0, fov = 70) {
    const c = this.camera, s = this.shake + this.rumble * 1.1;
    c.position.set(x, y, z); c.rotation.order = 'YXZ';
    c.rotation.set(pitch + (R() - 0.5) * s * 0.012, yaw + (R() - 0.5) * s * 0.012, roll + (R() - 0.5) * s * 0.016);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  render(dt, showGun) {
    this.resize();
    this.world.update(dt, this.camera);
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.clear();
    r.render(this.scene, this.camera);
    this.calls = r.info.render.calls;
    if (showGun) { r.clearDepth(); r.render(this.vm, this.vmCam); }
    if (this.scareT <= 0.8) { r.clearDepth(); r.render(this.stage, this.stageCam); }
    r.setRenderTarget(null); r.render(this.postScene, this.postCam);
    this.pace(dt);
  }

  // The opening film has sets and a camera of its own. It shares this canvas and the final grade.
  renderFilm(dt, scene, camera) {
    this.resize();
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera); this.calls = r.info.render.calls;
    r.setRenderTarget(null); r.render(this.postScene, this.postCam);
    this.pace(dt);
  }

  // Hold the frame rate by giving up pixels, never the other way round.
  // Judged on whole windows of frames, so one hitch while a maze loads costs nothing.
  pace(dt) {
    if (dt <= 0 || this.lockScale || document.hidden) return;
    if (this.settle > 0) { this.settle -= dt; return; }
    this.frames++; this.span += dt; if (dt > 1 / 46) this.slow++;
    if (this.frames < 120) return;
    if (this.slow > 60 && this.scale > 0.5) { this.top = Math.min(this.top, this.scale); this.scale *= 0.85; this.good = 0; }
    else if (this.slow < 6 && this.scale < 1 && ++this.good >= 6) { const up = Math.min(1, this.scale / 0.85); if (up < this.top - 0.01 || this.top === 1) this.scale = up; this.good = 0; }
    this.frames = this.slow = this.span = 0;
  }

  // Straight down over the maze like the reference photo, leaving `left` pixels free for the results.
  aerial(left, bottom) {
    const { size } = this.world.maze, w = innerWidth, h = innerHeight, fov = 38, need = size + 9, t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const freeW = w - left, freeH = h - bottom, perPx = Math.max(need / freeW, need / freeH), H = (perPx * h) / 2 / t;
    return { x: size / 2 - (left / 2) * perPx, y: H, z: size / 2 + (bottom / 2) * perPx + H * 0.1, pitch: -Math.PI / 2 + 0.1, fov };
  }
}
const MAT = new THREE.Matrix4();
