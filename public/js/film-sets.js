// Where the opening film happens: a wet lane at night, an office corridor, and the maze itself.
import * as THREE from 'three';
import { MODES } from '/shared/constants.js';
import { rng, makeMaze, bigger, findPath, DX, DZ } from '/shared/maze.js';
import { World, warmTextures } from './world.js';
import { asphaltTextures, floorTextures, paintedText, softGlowTexture, bloodTexture } from './textures.js';
import { SHADE } from './film-cast.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FONT = '"Sofia Sans Extra Condensed"';
export const SODIUM = 0xff9d45, GREEN = 0x4dff7a, WALL_X = 2.6, SHOP_X = -4.4;
const add = THREE.AdditiveBlending;
const canvas = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let glow = null; const glowTex = () => (glow ||= softGlowTexture());

// --- effects that know where they are from the time alone ----------------------------------------------------
// Drops, dust and sparks. Each is born somewhere at a set moment, and flies on its own from there.
export class Motes {
  constructor(list, { size = 0.02, life = 1, gravity = 9.8, color = 0xffffff, opacity = 1, blending = THREE.NormalBlending, grow = 0, drag = 0 }) {
    const n = list.length, p = new Float32Array(n * 3), v = new Float32Array(n * 3), b = new Float32Array(n * 2);
    list.forEach((m, i) => { p.set(m.p, i * 3); v.set(m.v, i * 3); b.set([m.at, m.k ?? 1], i * 2); });
    const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', p, 3], ['v', v, 3], ['b', b, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, s));
    this.u = { now: { value: 0 }, px: { value: 1000 }, tint: { value: new THREE.Color(color) }, set: { value: new THREE.Vector4(size, life, gravity, opacity) }, grow: { value: grow }, drag: { value: drag } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending,
      vertexShader: `attribute vec3 v; attribute vec2 b; uniform float now, px, grow, drag; uniform vec4 set; varying float a;
        void main(){ float t = now - b.x, k = t / (set.y * (0.5 + 0.5 * b.y)); float far = drag > 0.0 ? (1.0 - exp(-drag * t)) / drag : t;
          vec3 p = position + v * far + vec3(0.0, -0.5 * set.z * t * t, 0.0); p.y = max(p.y, 0.012); a = (t < 0.0 || k > 1.0) ? 0.0 : (1.0 - k) * set.w;
          vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = a > 0.0 ? projectionMatrix * q : vec4(9.0, 9.0, 9.0, 1.0); gl_PointSize = px * set.x * b.y * (1.0 + grow * k) / max(0.1, -q.z); }`,
      fragmentShader: 'uniform vec3 tint; varying float a; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(tint, a * smoothstep(0.5, 0.12, d)); }' }));
    this.points.frustumCulled = false; this.points.renderOrder = 8;
  }
  set(now, px) { this.u.now.value = now; this.u.px.value = px; }
}
export const burst = (n, seed, at, p, spread, speed, up) => { const r = rng(seed); return Array.from({ length: n }, () => { const a = r() * 6.283, d = Math.sqrt(r()); return { p: [p[0] + Math.cos(a) * d * spread[0], p[1], p[2] + Math.sin(a) * d * spread[1]], v: [Math.cos(a) * speed * (0.3 + r()), up * (0.25 + r()), Math.sin(a) * speed * (0.3 + r())], at: at + r() * 0.05, k: 0.4 + r() * 0.6 }; }); };

// HOD's boots, in what leaked out of the syringe.
function soleTexture() {
  return canvas(128, 256, (g, w, h) => {
    const blob = document.createElement('canvas'); blob.width = w; blob.height = h; const k = blob.getContext('2d'), r = rng(8);
    k.fillStyle = '#fff'; k.beginPath(); k.ellipse(64, 84, 42, 72, 0, 0, 7); k.fill(); k.beginPath(); k.ellipse(62, 206, 33, 38, 0, 0, 7); k.fill(); k.fillRect(38, 130, 48, 50);
    k.globalCompositeOperation = 'destination-out'; k.lineWidth = 6;
    for (let y = 22; y < 150; y += 19) { k.beginPath(); k.moveTo(12, y + 9); k.lineTo(64, y); k.lineTo(116, y + 9); k.stroke(); }
    k.fillRect(0, 150, 128, 17); for (let y = 186; y < 244; y += 18) k.fillRect(20, y, 88, 6);
    for (let i = 0; i < 260; i++) { k.globalAlpha = r() * 0.8; k.beginPath(); k.arc(r() * w, r() * h, r() * 6, 0, 7); k.fill(); }
    g.drawImage(blob, 0, 0);
  }, false);
}
let sole = null;
export class Prints {
  constructor(list, size = 1) {                         // [{ x, z, yaw, left, at }]
    const g = new THREE.PlaneGeometry(0.115 * size, 0.3 * size).rotateX(-Math.PI / 2), born = new Float32Array(list.length * 2), o = new THREE.Object3D(); sole ||= soleTexture();
    this.u = { now: { value: 0 }, map: { value: sole }, tint: { value: new THREE.Color(GREEN) }, power: { value: 1 } };
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: add, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'attribute vec2 born; varying vec2 u; varying vec2 b; void main(){ u = uv; b = born; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 tint; uniform float now, power; varying vec2 u; varying vec2 b; void main(){ float t = now - b.x; if (t < 0.0) discard; float a = texture2D(map, u).a * b.y * (0.55 + 1.2 * exp(-t * 1.6)); gl_FragColor = vec4(tint * a * power, 1.0); }' }), list.length);
    list.forEach((s, i) => { o.position.set(s.x, 0.006 + (i % 5) * 0.0004, s.z); o.rotation.set(0, s.yaw, 0); o.scale.set(s.left ? -1 : 1, 1, 1); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); born.set([s.at, s.k ?? 1], i * 2); });
    g.setAttribute('born', new THREE.InstancedBufferAttribute(born, 2)); this.mesh.material.side = THREE.DoubleSide; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
}

// Water that shows the street upside down, smeared the way wet asphalt smears lamps.
class Wet {
  constructor(w, d, tile) {
    this.rt = new THREE.WebGLRenderTarget(960, 540, { type: THREE.HalfFloatType }); this.cam = new THREE.PerspectiveCamera(); this.matrix = new THREE.Matrix4();
    const t = asphaltTextures(), g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
    const m = new THREE.MeshStandardMaterial({ ...t, normalScale: new THREE.Vector2(0.9, 0.9) }), u = { mirror: { value: this.rt.texture }, mirrorM: { value: this.matrix }, shine: { value: 1 } };
    this.shine = u.shine;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mirrorM; varying vec4 vMir;').replace('#include <project_vertex>', '#include <project_vertex>\nvMir = mirrorM * modelMatrix * vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mirror; uniform float shine; varying vec4 vMir;').replace('#include <opaque_fragment>', `
        { float wet = 1.0 - smoothstep(0.1, 0.6, roughnessFactor); vec2 tilt = (normal - nonPerturbedNormal).xy, at = vMir.xy / vMir.w; vec3 sum = vec3(0.0);
          float smear = mix(0.05, 0.007, wet), total = 0.0;
          for (int i = -5; i <= 5; i++) { float k = float(i) / 5.0, g = exp(-k * k * 2.2); sum += min(texture2D(mirror, at + tilt * vec2(0.05, 0.09) * (1.0 - wet * 0.7) + vec2(0.0, k * smear)).rgb, vec3(6.0)) * g; total += g; }
          float face = clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0, 1.0), f = 0.035 + 0.965 * pow(1.0 - face, 4.0);
          outgoingLight += sum / total * f * mix(0.3, 1.0, wet) * shine; }
        #include <opaque_fragment>`);
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.receiveShadow = true;
  }
  render(r, scene, camera) {                            // the same view from under the ground
    const c = this.cam, e = camera.matrixWorld.elements, at = V(e[12], -e[13], e[14]), to = V(-e[8], e[9], -e[10]).add(at);
    c.position.copy(at); c.up.set(e[4], -e[5], e[6]); c.lookAt(to); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(V(0, 1, 0), V(0, 0.002, 0)).applyMatrix4(c.matrixWorldInverse), q = new THREE.Vector4(), P = c.projectionMatrix.elements, k = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    q.set((Math.sign(k.x) + P[8]) / P[0], (Math.sign(k.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); k.multiplyScalar(2 / k.dot(q)); P[2] = k.x; P[6] = k.y; P[10] = k.z + 1; P[14] = k.w;   // cut off everything below the water
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const was = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; this.mesh.visible = false; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(null); this.mesh.visible = true; r.shadowMap.autoUpdate = was;
  }
}

// --- the lane ------------------------------------------------------------------------------------------------
export const lampZ = (i) => 6 - 10 * i;                  // lamp 0 is where they start, 3 is where the idea comes
const LAMPS = 15, FIRST = -4;
export class Street {
  constructor() {
    const s = this.scene = new THREE.Scene(), t = warmTextures(), r = rng(404);
    this.fog = s.fog = new THREE.FogExp2(0x05070c, 0.026); s.background = new THREE.Color(0x05070c);
    this.wet = new Wet(26, 190, 6); this.wet.mesh.position.set(0, 0, -30); s.add(this.wet.mesh);

    // The long wall on one side, the same concrete as the maze.
    const wallM = new THREE.MeshStandardMaterial({ ...t.wall }), wg = new THREE.PlaneGeometry(190, 3.2), wu = wg.attributes.uv; for (let i = 0; i < wu.count; i++) wu.setX(i, wu.getX(i) * 190 / 6.4);
    const wall = new THREE.Mesh(wg, wallM); wall.rotation.y = -Math.PI / 2; wall.position.set(WALL_X, 1.6, -30); wall.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 190), new THREE.MeshStandardMaterial({ color: 0x3c3a34, roughness: 1 })); cap.position.set(WALL_X + 0.15, 3.24, -30); s.add(wall, cap);
    // Painted kerbs, black and yellow.
    const kt = canvas(256, 32, (g) => { for (let i = 0; i < 2; i++) { g.fillStyle = i ? '#17171a' : '#b98f2c'; g.fillRect(i * 128, 0, 128, 32); } for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,38,34,${r() * 0.6})`; g.fillRect(r() * 256, r() * 32, 2 + r() * 14, 1 + r() * 6); } }); kt.wrapS = THREE.RepeatWrapping; kt.repeat.x = 190 / 1.6;
    const km = new THREE.MeshStandardMaterial({ map: kt, roughness: 0.8 }); for (const x of [WALL_X - 0.16, SHOP_X + 0.45]) { const k = new THREE.Mesh(new THREE.BoxGeometry(190, 0.16, 0.24), km); k.rotation.y = Math.PI / 2; k.position.set(x, 0.08, -30); k.castShadow = k.receiveShadow = true; s.add(k); }
    s.add(this.shops(r), this.trees(t, r));

    this.lamps = Array.from({ length: LAMPS }, (_, i) => this.lampPost(i + FIRST, r));
    this.wires(r);
    // Three of the lamps really light things. They move to whichever posts the camera needs.
    this.spots = [0, 1, 2].map(() => { const l = new THREE.SpotLight(SODIUM, 0, 17, 0.98, 0.75, 1.1); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.4; l.shadow.camera.far = 14; l.shadow.bias = -0.0015; l.shadow.normalBias = 0.025; s.add(l, l.target); return l; });
    this.hemi = new THREE.HemisphereLight(0x37496b, 0x120d08, 0.5); this.moon = new THREE.DirectionalLight(0x6f8fc4, 0.22); this.moon.position.set(-6, 9, 4);
    this.key = new THREE.PointLight(0xffffff, 0, 7, 1.3); this.chem = new THREE.PointLight(GREEN, 0, 3.4, 1.4); s.add(this.hemi, this.moon, this.key, this.chem);
    this.names = {};
    for (const [text, z, size, y] of [['HOD', -12.35, 1.45, 1.62], ['ABHISHEK', -17.7, 1.06, 1.62]]) this.name(text, z, size, y);
    this.rain = this.makeRain(r); s.add(this.rain);
  }

  lampPost(i, r) {
    const z = lampZ(i), g = new THREE.Group(), m = this.pole ||= new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.6, metalness: 0.3 }), X = WALL_X - 0.34, y = 5.3;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, y, 10), m); pole.position.set(X, y / 2, z); pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(X, y - 0.05, z), V(X - 0.1, y + 0.5, z), V(X - 1.75, y + 0.42, z)), 12, 0.034, 7), m), hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.24), m); hood.position.set(X - 1.98, y + 0.4, z);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.17), new THREE.MeshBasicMaterial({ color: SODIUM, fog: false })); lens.position.set(X - 2, y + 0.34, z);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: SODIUM, transparent: true, blending: add, depthWrite: false, fog: false })); halo.position.set(X - 2, y + 0.3, z); halo.scale.setScalar(2.6);
    const beam = new THREE.Mesh(BEAM, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add, uniforms: { k: { value: 1 }, t: { value: 0 }, c: { value: new THREE.Color(SODIUM) } },
      vertexShader: 'varying vec3 n, e; varying float h; varying vec3 w; void main(){ h = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); w = (modelMatrix * vec4(position, 1.0)).xyz; n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float k, t; uniform vec3 c; varying vec3 n, e; varying float h; varying vec3 w;
        void main(){ float side = pow(abs(dot(normalize(n), normalize(e))), 2.4), drift = 0.75 + 0.25 * sin(w.x * 1.7 + w.y * 1.3 - t * 0.5 + sin(w.z * 1.9 + t * 0.31) * 1.6); gl_FragColor = vec4(c * side * drift * pow(clamp(h, 0.0, 1.0), 1.7) * smoothstep(1.0, 0.93, h) * 0.17 * k, 1.0); }` })); beam.position.set(X - 2, y + 0.3, z);
    g.add(pole, arm, hood, lens, halo, beam); this.scene.add(g);
    return { i, at: V(X - 2, y + 0.3, z), lens, halo, beam, seed: r() * 100 };
  }

  wires(r) {
    const pts = [], X = WALL_X - 0.34;
    const hang = (a, b, sag) => { for (let k = 0; k < 14; k++) for (const q of [k / 14, (k + 1) / 14]) pts.push(V().lerpVectors(a, b, q).add(V(0, -Math.sin(q * Math.PI) * sag, 0))); };
    for (let i = FIRST; i < FIRST + LAMPS - 1; i++) for (const [dx, y, sag] of [[0, 5.25, 0.35], [-0.15, 5.05, 0.5], [0.12, 4.85, 0.42]]) hang(V(X + dx, y, lampZ(i)), V(X + dx, y, lampZ(i + 1)), sag + r() * 0.2);
    for (let i = FIRST; i < FIRST + LAMPS; i += 2) for (let k = 0; k < 2; k++) hang(V(X, 5, lampZ(i)), V(SHOP_X - 0.05, 3.9 + r() * 1.6, lampZ(i) - 3 + r() * 6), 0.3 + r() * 0.5);
    this.scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x050506 })));
  }

  shops(r) {                                             // shut for the night: shutters, boards, a few windows with somebody still up
    const W = 2048, H = 1024, lit = document.createElement('canvas'); lit.width = W; lit.height = H; const l = lit.getContext('2d'); l.fillStyle = '#000'; l.fillRect(0, 0, W, H);
    const signs = [['TEA & SNACKS', '#7a2318', '#e8d9a8'], ['PHOTOCOPY', '#1d3f63', '#e4e6e0'], ['TAILOR', '#2c4a33', '#e6dfc0'], ['MOBILE REPAIR', '#8a6a1c', '#1a1712']];
    const map = canvas(W, H, (g) => {
      signs.forEach(([name, back, ink], i) => {
        const x = i * 512, wall = ['#5b554b', '#4c5657', '#5e4f45', '#50524a'][i]; g.fillStyle = wall; g.fillRect(x, 0, 512, H);
        for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,20,18' : '120,116,104'},${r() * 0.16})`; g.fillRect(x + r() * 512, r() * H, 3 + r() * 40, 10 + r() * 130); }
        for (let k = 0; k < 14; k++) { g.fillStyle = 'rgba(14,13,12,.35)'; g.fillRect(x + r() * 512, 430 * r(), 3 + r() * 8, 60 + r() * 260); }
        g.fillStyle = '#1b1a18'; g.fillRect(x + 34, 640, 444, 384);                       // the shutter, 3 m of it
        for (let y = 646; y < 1020; y += 14) { const v = 60 + r() * 12; g.fillStyle = `rgb(${v},${v + 3},${v + 4})`; g.fillRect(x + 40, y, 432, 9); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x + 40, y + 9, 432, 3); }
        for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(74,40,20,${r() * 0.4})`; g.fillRect(x + 40 + r() * 420, 650 + r() * 350, 4 + r() * 30, 8 + r() * 60); }
        g.fillStyle = back; g.fillRect(x + 22, 520, 468, 104); g.fillStyle = ink; g.font = `900 88px ${FONT}`; g.textAlign = 'center'; g.fillText(name, x + 256, 602, 440);
        for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(16,15,14,${r() * 0.35})`; g.fillRect(x + 22 + r() * 460, 520 + r() * 100, 3 + r() * 26, 2 + r() * 18); }
        for (const wx of [80, 300]) { const on = (i === 1 && wx === 300) || (i === 3 && wx === 80), y = 190; g.fillStyle = '#121315'; g.fillRect(x + wx, y, 132, 196); g.fillStyle = on ? '#caa35c' : '#0b0d10'; g.fillRect(x + wx + 9, y + 9, 114, 178); if (on) { l.fillStyle = '#e0a653'; l.fillRect(x + wx + 9, y + 9, 114, 178); l.fillStyle = '#7a5423'; l.fillRect(x + wx + 9, y + 9, 40, 178); } g.fillStyle = '#17181a'; l.fillStyle = '#000'; for (let k = 1; k < 5; k++) { g.fillRect(x + wx + k * 26, y, 5, 196); l.fillRect(x + wx + k * 26, y, 5, 196); } g.fillRect(x + wx, y + 94, 132, 7); l.fillRect(x + wx, y + 94, 132, 7); }
      });
    });
    const em = new THREE.CanvasTexture(lit); em.colorSpace = THREE.SRGBColorSpace; for (const t of [map, em]) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = 190 / 15; t.anisotropy = 8; }
    const g = new THREE.Group(), face = new THREE.Mesh(new THREE.PlaneGeometry(190, 7.5), new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.85 })); face.rotation.y = Math.PI / 2; face.position.set(SHOP_X, 3.75, -30); face.receiveShadow = true; g.add(face);
    const dark = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.9 }), tin = new THREE.MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.6, metalness: 0.3 }), box = new THREE.BoxGeometry(1, 1, 1);
    const awn = new THREE.InstancedMesh(box, tin, 60), ac = new THREE.InstancedMesh(box, dark, 60), o = new THREE.Object3D();
    for (let i = 0; i < 60; i++) { const z = 60 - i * 3.75; o.rotation.set(0, 0, 0.32); o.position.set(SHOP_X + 0.42, 2.98, z); o.scale.set(r() < 0.6 ? 0.95 : 0.001, 0.035, 3.3); o.updateMatrix(); awn.setMatrixAt(i, o.matrix); o.rotation.set(0, 0, 0); o.position.set(SHOP_X + 0.2, 4.3 + r() * 0.6, z + r() * 1.5); o.scale.set(r() < 0.45 ? 0.4 : 0.001, 0.5, 0.78); o.updateMatrix(); ac.setMatrixAt(i, o.matrix); }
    for (const m of [awn, ac]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); }
    return g;
  }

  trees(t, r) {
    const n = 900, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: t.leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95 }), n), o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const tree = Math.floor(i / 60), z = 48 - tree * 9.6 + (r() - 0.5) * 6.4, up = r(); o.position.set(WALL_X + 1.0 + (r() - 0.4) * 2.6 - (up < 0.25 ? 0.7 : 0), 3.2 + up * 3.6, z); o.rotation.set((r() - 0.5) * 1.8, r() * 6.28, r() * 6.28); o.scale.setScalar(0.9 + r() * 1.3); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setHSL(0.24 + r() * 0.07, 0.3 + r() * 0.2, 0.36 + r() * 0.25));
    }
    m.frustumCulled = false; m.receiveShadow = true; return m;
  }

  // A name daubed on the wall with the brush that wrote the title.
  name(text, z, size, y) {
    const c = document.createElement('canvas').getContext('2d'); c.font = `900 460px ${FONT}`; const w = Math.ceil(c.measureText(text).width * 1.02 + text.length * 6 + 70), tex = paintedText([{ text, x: 30, y: 400, size: 460 }], w, 660), h = (size * 660) / 340;
    const m = new THREE.Mesh(new THREE.PlaneGeometry((h * w) / 660, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.y = -Math.PI / 2; m.position.set(WALL_X - 0.008, y - h * 0.13, z); m.receiveShadow = true; m.renderOrder = 1; this.scene.add(m); this.names[text] = m;
  }

  makeRain(r) {
    const n = 2600, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = [r() * 16, r() * 9, r() * 16]; p.set([...a, ...a], i * 6); e.set([0, 1], i * 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rainU = { t: { value: 0 }, k: { value: 0 }, lamp: { value: [V(), V(), V()] }, on: { value: V() } };
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.rainU, transparent: true, depthWrite: false, blending: add,
      vertexShader: `attribute float e; uniform float t; uniform vec3 lamp[3]; uniform vec3 on; varying float b;
        void main(){ vec3 box = vec3(16.0, 9.0, 16.0), p = position; p.y -= t * (8.0 + 2.0 * fract(p.x * 7.3)); p.x -= t * 0.5; vec3 mid = cameraPosition; mid.y = 4.5; p = mod(p - mid + box * 0.5, box) + mid - box * 0.5; p.y += e * 0.24; p.x += e * 0.015;
          b = 0.05; for (int i = 0; i < 3; i++) { vec3 d = p - lamp[i]; float r = length(d.xz) / max(0.3, -d.y); b += on[i] * smoothstep(1.3, 0.2, r) * step(d.y, 0.0) * 0.5; } b *= 1.0 - e * 0.85; vec4 q = viewMatrix * vec4(p, 1.0); b *= smoothstep(0.5, 1.6, -q.z); gl_Position = projectionMatrix * q; }`,
      fragmentShader: 'uniform float k; varying float b; void main(){ gl_FragColor = vec4(vec3(1.0, 0.82, 0.62) * b * k * 0.55, 1.0); }' }));
    m.frustumCulled = false; m.renderOrder = 7; return m;
  }

  // near: the three posts that matter now. level(i): how bright each one is.
  light(near, level, t, strength = 1) {
    for (const l of this.lamps) {
      const k = level(l.i); l.lens.material.color.set(SODIUM).multiplyScalar(0.02 + k * 3.4); l.halo.material.opacity = Math.min(1, k * 0.8); l.beam.material.uniforms.k.value = k; l.beam.material.uniforms.t.value = t;
    }
    this.spots.forEach((s, n) => { const l = this.lamps[near[n] - FIRST], k = level(l.i); s.position.copy(l.at); s.target.position.set(l.at.x - 0.15, 0, l.at.z); s.intensity = 34 * k * strength; this.rainU.lamp.value[n].copy(l.at); this.rainU.on.value.setComponent(n, k); });
    this.rainU.t.value = t; this.rain.visible = this.rainU.k.value > 0.01;
  }
}
const BEAM = new THREE.CylinderGeometry(0.12, 2.9, 5.6, 40, 1, true).translate(0, -2.8, 0);

// The letters he claws into the wall, stroke by stroke. Points are metres from the middle, right and up.
const arc = (cx, cy, rx, ry, a, b, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const q = a + ((b - a) * i) / n; return [cx + Math.cos(q) * rx, cy + Math.sin(q) * ry]; });
const STROKES = [[[-0.72, 0.36], [-0.7, -0.36]], [[-0.36, 0.38], [-0.38, -0.34]], [[-0.74, 0.03], [-0.34, -0.01]], arc(0.0, 0, 0.21, 0.35, 1.7, 8.1), [[0.4, 0.36], [0.38, -0.36]], [[0.36, 0.35], ...arc(0.42, 0, 0.27, 0.34, 1.35, -1.4, 14), [0.36, -0.35]]];
const lenOf = (s) => s.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - s[i][0], p[1] - s[i][1]), 0), TOTAL = STROKES.reduce((n, s) => n + lenOf(s) + 0.24, 0);
export class Carving {
  constructor(z, y) {
    this.c = document.createElement('canvas'); this.c.width = 1024; this.c.height = 640; this.g = this.c.getContext('2d'); this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 8; this.z = z; this.y = y; this.k = -1;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.25), new THREE.MeshStandardMaterial({ map: this.t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 })); this.mesh.rotation.y = -Math.PI / 2; this.mesh.position.set(WALL_X - 0.012, y, z); this.mesh.renderOrder = 2;
  }
  // Where the claws are after k of the whole job (0..1), and whether they are touching the wall.
  tip(k) {
    let d = k * TOTAL; for (let i = 0; i < STROKES.length; i++) { const s = STROKES[i], L = lenOf(s); if (d <= L || i === STROKES.length - 1) { d = Math.min(d, L); for (let j = 1; j < s.length; j++) { const l = Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]); if (d <= l || j === s.length - 1) { const q = Math.min(1, d / l); return { x: s[j - 1][0] + (s[j][0] - s[j - 1][0]) * q, y: s[j - 1][1] + (s[j][1] - s[j - 1][1]) * q, on: 1, i }; } d -= l; } } d -= L; if (d < 0.24) { const a = s.at(-1), b = STROKES[i + 1][0], q = d / 0.24, e = q * q * (3 - 2 * q); return { x: a[0] + (b[0] - a[0]) * e, y: a[1] + (b[1] - a[1]) * e, on: 0, i }; } d -= 0.24; }
  }
  draw(k) {
    if (k === this.k || (Math.abs(k - this.k) < 0.006 && k > 0 && k < 1)) return; this.k = k; const { g, c } = this, S = 512, r = rng(19); g.clearRect(0, 0, c.width, c.height); let d = k * TOTAL; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const s of STROKES) {
      if (d <= 0) break; const L = lenOf(s), pts = [s[0]]; let left = Math.min(d, L); for (let j = 1; j < s.length && left > 0; j++) { const l = Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]), q = Math.min(1, left / l); pts.push([s[j - 1][0] + (s[j][0] - s[j - 1][0]) * q, s[j - 1][1] + (s[j][1] - s[j - 1][1]) * q]); left -= l; }
      const fine = []; pts.forEach((p, j) => { if (j) for (let q = 0; q < 6; q++) fine.push([pts[j - 1][0] + (p[0] - pts[j - 1][0]) * (q / 6), pts[j - 1][1] + (p[1] - pts[j - 1][1]) * (q / 6)]); }); fine.push(pts.at(-1));
      for (const f of [-1.5, -0.5, 0.5, 1.5]) {                                          // four claws
        const w = 3 + r() * 4, wob = r() * 9, path = () => { g.beginPath(); fine.forEach((p, j) => { const x = c.width / 2 + p[0] * S + f * 11 + Math.sin(j * 0.9 + wob) * 1.6, y = c.height / 2 - p[1] * S + f * 7 + Math.cos(j * 1.1 + wob) * 1.6; if (j) g.lineTo(x, y); else g.moveTo(x, y); }); };
        g.save(); g.translate(2.2, 1.6); path(); g.strokeStyle = 'rgba(178,172,156,.42)'; g.lineWidth = w + 1.5; g.setLineDash([9 + r() * 30, 3 + r() * 9]); g.stroke(); g.restore(); path(); g.strokeStyle = 'rgba(9,8,8,.95)'; g.lineWidth = w; g.stroke(); path(); g.strokeStyle = 'rgba(96,10,8,.6)'; g.lineWidth = w * 0.45; g.setLineDash([40 + r() * 60, 10 + r() * 40]); g.stroke(); g.setLineDash([]);
        const e = fine[Math.floor(r() * fine.length)]; if (r() < 0.75) { g.fillStyle = 'rgba(120,12,9,.85)'; g.fillRect(c.width / 2 + e[0] * S + f * 11, c.height / 2 - e[1] * S, 3, 20 + r() * 80); }
      }
      d -= L + 0.24;
    }
    this.t.needsUpdate = true;
  }
}

// What is left of the syringe under his heel.
export function splat() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: bloodTexture(), color: GREEN, transparent: true, depthWrite: false, blending: add, polygonOffset: true, polygonOffsetFactor: -2 })); m.renderOrder = 2; return m;
}

// --- the office -------------------------------------------------------------------------------------------------
export class Office {
  constructor() {
    const s = this.scene = new THREE.Scene(), t = floorTextures(), r = rng(77); s.background = new THREE.Color(0x040506);
    // His friends and he are only shadows: drawn flat in a room of their own, then thrown onto the glass.
    this.room = new THREE.Scene(); this.room.background = new THREE.Color(0xffffff); this.lens = new THREE.OrthographicCamera(-1.62, 1.62, 2.04, 0.7238, 0.1, 12); this.lens.position.set(0, 0, 6); this.rt = new THREE.WebGLRenderTarget(1024, 416);
    this.glassU = { map: { value: this.rt.texture }, k: { value: 1 }, t: { value: 0 } };
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.95), new THREE.ShaderMaterial({ uniforms: this.glassU, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float k; varying vec2 u;
        void main(){ float n = 110.0, x = u.x * n, f = fract(x) - 0.5; vec2 p = vec2((floor(x) + 0.5) / n + f * 0.013, u.y); float s = 0.0;                  // each rib is a small lens
          for (int i = 0; i < 12; i++) { float a = float(i) * 2.4; s += texture2D(map, p + vec2(cos(a), sin(a) * 2.3) * sqrt(float(i) + 0.5) * 0.0022).r; } s /= 12.0;
          float tube = exp(-pow((u.y - 0.93) * 4.0, 2.0)) * 0.9 + 0.75, rib = 0.72 + 0.5 * pow(1.0 - abs(f) * 2.0, 2.0) + 0.5 * smoothstep(0.1, 0.0, abs(f + 0.28)); vec3 c = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.86, 0.6), u.y);
          gl_FragColor = vec4(c * mix(0.045, 1.0, s) * tube * rib * k, 1.0); }` })); glass.position.set(0, 1.525, 0); s.add(glass);
    const wood = canvas(512, 512, (g) => { g.fillStyle = '#4a2f1c'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,11,6' : '120,78,44'},${r() * 0.22})`; g.fillRect(r() * 512, 0, 1 + r() * 4, 512); } }), wm = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.42 });
    const bar = (w, h, d, x, y, z, m = wm) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; s.add(o); return o; };
    bar(5.0, 0.56, 0.1, 0, 0.28, 0); bar(5.0, 0.09, 0.15, 0, 2.54, 0.01); for (const x of [-2.4, -0.82, 0.82, 2.4]) bar(0.085, 2.6, 0.14, x, 1.3, 0.01); bar(5, 0.06, 0.15, 0, 0.58, 0.01);
    const plaster = new THREE.MeshStandardMaterial({ color: 0x6d7468, roughness: 0.9 }); bar(14, 1.2, 0.14, 0, 3.18, -0.01, plaster); bar(4.8, 3.8, 0.14, 4.85, 1.9, -0.01, plaster); bar(4.8, 3.8, 0.14, -4.85, 1.9, -0.01, plaster);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ ...t, roughness: 0.55 })), fu = floor.geometry.attributes.uv; for (let i = 0; i < fu.count; i++) fu.setXY(i, fu.getX(i) * 3.5, fu.getY(i) * 1.25); floor.position.z = 2.4; floor.receiveShadow = true; s.add(floor);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.8), new THREE.MeshStandardMaterial({ color: 0x2c3230, roughness: 0.9 })); back.rotation.y = Math.PI; back.position.set(0, 1.9, 3.4); s.add(back);

    const label = canvas(1024, 160, (g) => { g.fillStyle = '#d9a441'; g.font = `700 128px ${FONT}`; g.textAlign = 'center'; g.letterSpacing = '14px'; g.fillText('STAFF ROOM', 512, 122); });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.164), new THREE.MeshBasicMaterial({ map: label, transparent: true, color: 0x2a1608 })); sign.position.set(0, 2.3, 0.02); s.add(sign);
    const note = canvas(512, 700, (g) => {
      g.fillStyle = '#e9e5d6'; g.fillRect(0, 0, 512, 700); g.fillStyle = '#16171a'; g.textAlign = 'center'; g.font = `900 124px ${FONT}`; g.fillText('WORKING', 256, 146); g.fillText('HOURS', 256, 254); g.font = `700 92px ${FONT}`; g.fillText('9 to 5', 256, 368);
      g.fillStyle = '#a3241b'; g.fillRect(60, 404, 392, 8); g.font = `700 58px ${FONT}`; g.fillText('No visitors.', 256, 484); g.fillText('No exceptions.', 256, 548); g.fillStyle = '#16171a'; g.font = `900 76px ${FONT}`; g.fillText('HOD', 380, 654);
    });
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.574), new THREE.MeshStandardMaterial({ map: note, roughness: 0.8 })); paper.position.set(2.83, 1.62, 0.07); paper.rotation.z = -0.02; s.add(paper);

    const dial = canvas(512, 512, (g) => { g.translate(256, 256); g.fillStyle = '#e8e4d6'; g.beginPath(); g.arc(0, 0, 250, 0, 7); g.fill(); g.fillStyle = '#17181a'; for (let i = 0; i < 60; i++) { g.save(); g.rotate((i * Math.PI) / 30); g.fillRect(-(i % 5 ? 2 : 7), -236, i % 5 ? 4 : 14, i % 5 ? 16 : 42); g.restore(); } });
    const clock = new THREE.Group(), rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.016, 10, 40), new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.4 })), face = new THREE.Mesh(new THREE.CircleGeometry(0.19, 40), new THREE.MeshStandardMaterial({ map: dial, roughness: 0.5, emissive: 0xffffff, emissiveMap: dial, emissiveIntensity: 0.07 }));
    const hand = (w, l, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.004).translate(0, l * 0.42, 0), m); o.position.z = z; clock.add(o); return o; }, ink = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.5 });
    clock.add(face, rim); this.hours = hand(0.014, 0.1, 0.008, ink); this.minutes = hand(0.01, 0.15, 0.013, ink); this.seconds = hand(0.004, 0.17, 0.018, new THREE.MeshBasicMaterial({ color: 0x9c1f16 })); clock.position.set(0, 2.84, 0.1); s.add(clock);

    this.spill = new THREE.SpotLight(0xffc27a, 26, 9, 0.95, 0.7, 1.2); this.spill.position.set(0, 2.1, -1.6); this.spill.target.position.set(0, 1.0, 2.4); this.spill.map = this.rt.texture; this.spill.castShadow = true; this.spill.shadow.mapSize.set(1024, 1024); this.spill.shadow.camera.near = 1.75; this.spill.shadow.bias = -0.002;
    this.rim = new THREE.PointLight(0x7f9cc8, 3.2, 6, 1.3); s.add(this.spill, this.spill.target, this.rim, new THREE.HemisphereLight(0x5c6f8c, 0x2b1c10, 0.32));
  }
  render(r, t) {
    this.hours.rotation.z = -((11 + 20 / 60) / 12) * Math.PI * 2; this.minutes.rotation.z = -(20.2 / 60) * Math.PI * 2; this.seconds.rotation.z = -((Math.floor(t * 1) + Math.min(1, (t % 1) * 9)) / 60) * Math.PI * 2 - 2.4;
    r.setRenderTarget(this.rt); r.clear(); r.render(this.room, this.lens); r.setRenderTarget(null); void SHADE;
  }
}

// --- the maze ------------------------------------------------------------------------------------------------------
export class MazeSet {
  constructor(seed = 11) {
    const m = this.maze = makeMaze(seed, MODES.big, bigger('squares', 21)), { exit, centerOf, cellIdx, n } = m; m.items = []; m.mirrors = []; m.need = 0;
    this.scene = new THREE.Scene(); const w = this.world = new World(m); this.scene.add(w.group); this.scene.fog = w.fog; this.out = V(DX[exit.dir], 0, DZ[exit.dir]); this.side = V(-this.out.z, 0, this.out.x); this.gate = V(exit.x, 0, exit.z);
    this.yaw = Math.atan2(this.out.x, this.out.z);                                        // facing the way in
    // HOD's way through: from the gate to a corner far inside, and his boots all along it.
    let goal = exit.cell, best = -1; const mid = (n - 1) / 2;
    for (let z = 2; z < n - 2; z++) for (let x = 2; x < n - 2; x++) { const c = cellIdx(x, z), p = !m.solid?.[c] && findPath(m, exit.cell, c); if (!p) continue; const q = centerOf(c), score = Math.min(p.length, 60) - Math.hypot(x - mid, z - mid) * 1.3 - Math.abs((q.x - exit.x) * this.side.x + (q.z - exit.z) * this.side.z) * 0.25; if (score > best) { best = score; goal = c; } }
    const cells = findPath(m, exit.cell, goal), pts = [this.gate.clone().addScaledVector(this.out, 14), this.gate.clone().addScaledVector(this.out, 5), this.gate.clone(), centerOf(exit.cell), ...cells.map((c) => centerOf(c))].map((p) => V(p.x, 0, p.z)).filter((p, i, a) => !i || p.distanceTo(a[i - 1]) > 0.1);
    this.route = new Route(pts);
    const steps = []; for (let d = 0, i = 0; d < this.route.length - 0.4; d += 0.62, i++) { const p = this.route.at(d), s = i % 2 ? -1 : 1; steps.push({ x: p.x + Math.cos(p.yaw) * 0.1 * s, z: p.z - Math.sin(p.yaw) * 0.1 * s, yaw: p.yaw - 0.18 * s, left: s < 0, at: -99, k: 1 }); }
    this.prints = new Prints(steps); this.scene.add(this.prints.mesh);
    // From far above a print is less than a pixel, so the trail also glows a little on its own.
    const pos = [], uv = [], idx = [], W = 0.36; let k = 0; for (let d = 8; d < this.route.length; d += 0.3, k++) { const p = this.route.at(d), cx = Math.cos(p.yaw) * W, cz = -Math.sin(p.yaw) * W; pos.push(p.x - cx, 0.02, p.z - cz, p.x + cx, 0.02, p.z + cz); uv.push(0, d, 1, d); if (k) idx.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2 - 1, k * 2 + 1, k * 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.trail = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add, uniforms: { k: { value: 0 }, upto: { value: 0 }, c: { value: new THREE.Color(GREEN) } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float k, upto; uniform vec3 c; varying vec2 u; void main(){ float a = smoothstep(0.5, 0.0, abs(u.x - 0.5)); gl_FragColor = vec4(c * a * k * step(u.y, upto) * (0.75 + 1.6 * exp((u.y - upto) * 0.6)), 1.0); }' });
    const tm = new THREE.Mesh(g, this.trail); tm.frustumCulled = false; tm.renderOrder = 4; this.scene.add(tm);
    this.torch = new THREE.PointLight(0xffd09a, 0, 9, 1.0); this.torch.castShadow = false; this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffc98a, transparent: true, blending: add, depthWrite: false, fog: false })); this.key = new THREE.PointLight(0x9fc0f0, 0, 9, 1.2); this.chem = new THREE.PointLight(GREEN, 0, 5, 1.4); this.scene.add(this.torch, this.flame, this.key, this.chem);
    w.haze.uniforms.k.value = 0; w.spill.opacity = 0; this.moonI = w.moon.intensity; this.hemiI = w.hemi.intensity;
  }
  doors(k) { this.world.wings[0].rotation.y = k * 1.95; this.world.wings[1].rotation.y = -k * 1.95; }
}
export class Route {
  constructor(pts) { this.p = pts; this.d = [0]; for (let i = 1; i < pts.length; i++) this.d.push(this.d[i - 1] + pts[i].distanceTo(pts[i - 1])); this.length = this.d.at(-1); }
  raw(d, out) { d = Math.min(this.length, Math.max(0, d)); let i = 1; while (i < this.p.length - 1 && this.d[i] < d) i++; return out.lerpVectors(this.p[i - 1], this.p[i], (d - this.d[i - 1]) / (this.d[i] - this.d[i - 1] || 1)); }
  at(d) { const a = this.raw(d - 0.45, V()), b = this.raw(d + 0.45, V()), m = a.clone().add(b).multiplyScalar(0.5); return { x: m.x, z: m.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) }; }   // corners cut, the way people walk
}
