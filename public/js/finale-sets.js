// Where the ending happens: the gate and the room behind it, and the alley with HOD's pit and the door he leaves by.
import * as THREE from 'three';
import { COLORS } from '/shared/constants.js';
import { rng, DZ } from '/shared/maze.js';
import { World, warmTextures } from './world.js';
import { paintedText, softGlowTexture } from './textures.js';
import { heldGrout } from './soldier.js';
import { noise, smooth } from './sculpt.js';
import { Prints, Motes, GREEN } from './film-sets.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), ADD = THREE.AdditiveBlending, H = 3.2, { PI, sin, cos, min, max, hypot } = Math;
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let glow = null; const glowTex = () => (glow ||= softGlowTexture());
const halo = (color, size) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: 0, blending: ADD, depthWrite: false, fog: false })); s.scale.setScalar(size); return s; };

// --- building blocks ---------------------------------------------------------------------------------------------
// Everything is textured in metres, so the concrete runs on from one piece to the next.
function block(x0, y0, z0, x1, y1, z1, mat, [u, v] = [6.4, H]) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getX(i)) > 0.5, top = Math.abs(n.getY(i)) > 0.5; t.setXY(i, (side ? p.getZ(i) : p.getX(i)) / u, (top ? p.getZ(i) : p.getY(i)) / v); }
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
// A wall with one face, on the left of the way from a to b. From behind it is not there, so the camera can stand anywhere.
function pane(ax, az, bx, bz, y0, y1, mat, [u, v] = [6.4, H]) {
  const l = hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l, o = (ax * 0.7 + az) / u, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([o, y0 / v, o + l / u, y0 / v, o + l / u, y1 / v, o, y1 / v], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
// Paving, darker where it meets a wall. walls: [ax, az, bx, bz]
function paving(x0, z0, x1, z1, mat, walls, step = 0.22) {
  const w = x1 - x0, d = z1 - z0, g = new THREE.PlaneGeometry(w, d, Math.ceil(w / step), Math.ceil(d / step)).rotateX(-PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); let n = 9; for (const [ax, az, bx, bz] of walls) { const l2 = (bx - ax) ** 2 + (bz - az) ** 2, k = max(0, min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)); n = min(n, hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k)); }
    g.attributes.uv.setXY(i, x / 4, z / 4); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = 0.4 + 0.6 * min(1, n / 0.7);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
}
// Weeds along the tops of the walls. runs: [ax, az, bx, bz], n leaves to the metre
function weeds(runs, seed, thick = 9) {
  const r = rng(seed), list = []; for (const [ax, az, bx, bz] of runs) for (let i = 0, n = hypot(bx - ax, bz - az) * thick; i < n; i++) { const k = r(); list.push([ax + (bx - ax) * k + r.range(-0.22, 0.22), H + 0.02 + r() * r() * 0.5 - (r() < 0.22 ? r() * 0.5 : 0), az + (bz - az) * k + r.range(-0.22, 0.22)]); }
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: warmTextures().leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95 }), list.length), o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((p, i) => { o.position.set(...p); o.rotation.set(r.range(-0.9, 0.9), r() * 6.28, r() * 6.28); o.scale.setScalar(r.range(0.35, 0.95)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setHSL(r.range(0.2, 0.31), r.range(0.25, 0.45), r.range(0.36, 0.62))); });
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
}
const spot = (scene, color, angle, soft, far, size = 1024, near = 0.3) => { const l = new THREE.SpotLight(color, 0, far, angle, soft, 1.1); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = near; l.shadow.camera.far = far; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; scene.add(l, l.target); return l; };
export const near = (l, v) => { const c = l.shadow.camera; if (c.near !== v) { c.near = v; c.updateProjectionMatrix(); } };
const lamp = (scene, color, far, fade = 1.3) => { const l = new THREE.PointLight(color, 0, far, fade); scene.add(l); return l; };
export const aimed = (l, x, y, z, tx, ty, tz, power) => { l.position.set(x, y, z); l.target.position.set(tx, ty, tz); l.intensity = power; };

// Light that runs along the steel. Each trace is a path in metres, and upto says how far the light has got, 0..1.
class Traces {
  constructor(list, w = 0.15) {                            // [{ pts: [[x, y], ...], color, from, to }]
    const pos = [], col = [], at = [], idx = [], c = new THREE.Color(); this.list = list;
    for (const t of list) {
      const len = t.pts.slice(1).map((p, i) => hypot(p[0] - t.pts[i][0], p[1] - t.pts[i][1])), all = len.reduce((a, b) => a + b, 0); t.len = len; t.all = all; c.set(t.color); let d = 0;
      t.pts.slice(1).forEach((b, i) => {
        const a = t.pts[i], ux = (b[0] - a[0]) / len[i], uy = (b[1] - a[1]) / len[i], e = w / 2, n = pos.length / 3, k = (v) => t.from + ((t.to - t.from) * v) / all;
        for (const [p, dd, end] of [[a, d, -1], [b, d + len[i], 1]]) for (const s of [-1, 1]) { pos.push(p[0] + ux * end * e - uy * s * e, p[1] + uy * end * e + ux * s * e, 0); col.push(c.r, c.g, c.b); at.push(k(dd), s, end * (len[i] / 2 + e), len[i] / 2); }
        idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); d += len[i];
      });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(at, 4)); g.setIndex(idx);
    this.u = { upto: { value: 0 }, k: { value: 1 }, w: { value: w / 2 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: ADD,
      vertexShader: 'attribute vec3 tint; attribute vec4 at; varying vec3 c; varying vec4 a; void main(){ c = tint; a = at; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float upto, k, w; varying vec3 c; varying vec4 a;
        void main(){ float along = max(abs(a.z) - a.w, 0.0) / w, r = length(vec2(a.y, along)), core = smoothstep(0.24, 0.1, r), soft = pow(max(0.0, 1.0 - r), 2.6), lit = step(a.x, upto), head = exp(-max(0.0, upto - a.x) * 16.0);
          gl_FragColor = vec4((c * (soft * 0.55 + core * 1.1) * (0.55 + 2.2 * head) + vec3(1.0) * core * head * 1.4) * lit * k, 1.0); }` })); this.mesh.renderOrder = 6;
  }
  // Where the front of one trace is
  tip(i, upto) { const t = this.list[i]; let d = max(0, min(1, (upto - t.from) / (t.to - t.from))) * t.all; for (let j = 0; j < t.len.length; j++) { if (d <= t.len[j] || j === t.len.length - 1) { const k = min(1, d / t.len[j]), a = t.pts[j], b = t.pts[j + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; } d -= t.len[j]; } }
}

// The colours the sacks light up in, in the order they were brought.
export const GLOW = [COLORS[0], COLORS[1], COLORS[2], COLORS[3], '#c77dd6', '#ff8a3c'];
export const SACKS = Array.from({ length: 6 }, (_, i) => { const s = i % 2 ? 1 : -1; return { x: s * 0.62, y: Math.floor(i / 2) * 0.12, z: 0.44, yaw: -s * 0.12 + i * 0.4 }; });
export const BUTTON = V(0.82, 1.24, -6.06), LOCKED = -0.25;      // the button, and the middle of the door beside it

// --- the gate, and the room behind it ------------------------------------------------------------------------------
// The gate stands at z = 0. The maze is on the +z side, the room on the other.
export class Threshold {
  constructor() {
    const s = this.scene = new THREE.Scene(), t = warmTextures(), r = rng(51), W = 3.4, B = 9; s.background = new THREE.Color(0x020306); this.fog = s.fog = new THREE.FogExp2(0x03050a, 0.05);
    // The very gate the game has, built by the same code.
    const kit = this.kit = Object.assign(Object.create(World.prototype), { maze: { exit: { x: 0, z: 0, dir: DZ.indexOf(-1) }, need: 6 }, trash: [] }); s.add(kit.makeGate(), kit.makeDoors(), this.sky = kit.makeSky());
    kit.haze.uniforms.k.value = 0; kit.spill.opacity = 0; for (const p of kit.pile) p.visible = false; s.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.receiveShadow = true; });

    const wall = new THREE.MeshStandardMaterial({ ...t.wall }), cap = new THREE.MeshStandardMaterial({ map: t.cap, roughness: 1 }), stone = new THREE.MeshStandardMaterial({ ...t.floor, vertexColors: true }), runs = [[-W, 0.2, -W, B], [W, 0.2, W, B], [-W, 0, -1.3, 0], [1.3, 0, W, 0], [-W, B, -1.2, B], [1.2, B, W, B]];
    for (const [a, b] of [[-W - 0.2, -1.1], [1.1, W + 0.2]]) s.add(block(a, 0, -0.18, b, H, 0.18, wall), block(a, H, -0.24, b, H + 0.08, 0.24, cap));
    s.add(block(-1.1, 3.19, -0.1, 1.1, H + 0.02, 0.1, cap), pane(-W, B, -W, 0.1, 0, H, wall), pane(W, 0.1, W, B, 0, H, wall), pane(-1.2, B, -W, B, 0, H, wall), pane(W, B, 1.2, B, 0, H, wall), pane(-1.2, B + 5, -1.2, B, 0, H, wall), pane(1.2, B, 1.2, B + 5, 0, H, wall));
    for (const x of [-W - 0.18, W]) s.add(block(x, H, 0.2, x + 0.18, H + 0.08, B, cap)); s.add(paving(-W, 0, W, B, stone, runs), paving(-1.2, B, 1.2, B + 5, stone, [[-1.2, B, -1.2, B + 5], [1.2, B, 1.2, B + 5]]), weeds(runs, 61, 13));

    // The sacks, each with a colour of its own waiting in it.
    this.sacks = SACKS.map((q, i) => { const m = heldGrout(); m.material = Object.assign(m.material.clone(), { emissive: new THREE.Color(GLOW[i]), emissiveMap: m.material.map, emissiveIntensity: 0 }); m.position.set(q.x, q.y, q.z); m.rotation.y = q.yaw; m.castShadow = m.receiveShadow = true; s.add(m); return m; });
    this.glows = SACKS.map((q, i) => { const h = halo(GLOW[i], 0.95); h.position.set(q.x, q.y + 0.1, q.z + 0.1); s.add(h); return h; });
    // Three traces to a leaf of the gate, one for each sack beside it. h: metres from the hinge
    const path = [[[0.2, 0.08], [0.2, 0.86], [0.4, 1.06], [0.4, 1.62], [0.6, 1.82], [0.88, 1.82]], [[0.46, 0.08], [0.46, 0.42], [0.62, 0.58], [0.62, 0.98], [0.88, 1.24]], [[0.09, 0.08], [0.09, 2.18], [0.32, 2.42], [0.88, 2.42]]];
    this.traces = kit.wings.map((wing, w) => { const s1 = w ? 1 : -1, T = new Traces(path.map((p, i) => ({ pts: p.map(([h, y]) => [s1 * h, y]), color: GLOW[i * 2 + (w ? 0 : 1)], from: i * 0.07, to: 0.8 + i * 0.08 }))); T.mesh.position.z = -0.052; wing.add(T.mesh); return T; });
    this.seam = halo(0xffffff, 1); this.seam.scale.set(0.5, 3.4, 1); this.seam.position.set(0, 1.4, 0.1); s.add(this.seam);
    this.fog1 = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: ADD, uniforms: this.hazeU = { k: { value: 0 }, t: { value: 0 }, c: { value: new THREE.Color(0x9fc0ff) } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float k, t; uniform vec3 c; varying vec2 u; void main(){ vec2 p = (u - vec2(0.5, 0.4)) * vec2(2.6, 2.2); float w = sin(p.x * 5.0 + t * 0.6 + sin(p.y * 4.0 - t * 0.4) * 1.4) * 0.14; gl_FragColor = vec4(c * exp(-dot(p, p) * 2.4) * (0.86 + w) * k * smoothstep(0.0, 0.16, u.y), 1.0); }' })); this.fog1.position.set(0, 1.9, 2.6); s.add(this.fog1);
    // What the shaking brings down, and what it makes jump.
    this.dust = new Motes(Array.from({ length: 460 }, (_, i) => { const a = r(), front = i % 3; return { p: front ? [r.range(-W, W), H + r() * 0.1, r.range(0.05, 0.4)] : [(r() < 0.5 ? -1 : 1) * (W - r() * 0.2), H, r.range(0.4, 6)], v: [r.range(-0.12, 0.12), -r() * 0.3, r.range(-0.05, 0.25)], at: a * 3.6, k: 0.25 + r() * 0.75 }; }), { size: 0.03, life: 1.5, gravity: 2.6, color: 0xa39a86, opacity: 0.42, grow: 2.6 }); s.add(this.dust.points);
    this.grit = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.014, 0), new THREE.MeshStandardMaterial({ color: 0x6d675a, roughness: 1 }), 90); this.gritAt = Array.from({ length: 90 }, () => [r.range(-2, 2), r.range(0.4, 3.2), r() * 6.28, r.range(6, 11), r.range(0.4, 1.6)]); this.grit.castShadow = true; this.grit.frustumCulled = false; s.add(this.grit);

    this.room(s, t, r); this.lights(s);
  }

  // A bare room somebody used to work in: painted plaster, one lamp, a locked door, and a button.
  room(s, t, r) {
    const W = 2.9, Z = -6.2, TOP = 2.9, size = [6.4, TOP], steel = this.kit.wings[0].children.map((m) => m.material), [sheet, bar] = [steel.find((m) => m.map), steel.find((m) => !m.map)];
    const plaster = new THREE.MeshStandardMaterial({ roughness: 0.86, map: canvas(1536, 696, (g, w, h) => {
      g.fillStyle = '#918d7c'; g.fillRect(0, 0, w, h); g.fillStyle = '#3f5247'; g.fillRect(0, h * 0.56, w, h); g.fillStyle = '#20261f'; g.fillRect(0, h * 0.556, w, 7);
      for (let i = 0; i < 2600; i++) { const v = r(); g.fillStyle = `rgba(${v < 0.5 ? '28,27,22' : '190,184,164'},${r() * 0.1})`; g.fillRect(r() * w, r() * h, 2 + r() * 34, 2 + r() * 22); }
      for (let i = 0; i < 34; i++) { const x = r() * w, y = r() * h * 0.4, l = 60 + r() * 330, k = g.createLinearGradient(0, y, 0, y + l); k.addColorStop(0, 'rgba(44,36,22,.34)'); k.addColorStop(1, 'rgba(44,36,22,0)'); g.fillStyle = k; g.fillRect(x, y, 3 + r() * 16, l); }
      for (let i = 0; i < 30; i++) { const x = r() * w, y = h * (0.5 + r() * 0.5); g.fillStyle = '#7d7a6d'; g.beginPath(); for (let a = 0; a < 7; a++) g.lineTo(x + cos(a) * (5 + r() * 24), y + sin(a) * (4 + r() * 18)); g.fill(); }          // where the paint has come off
      const k = g.createLinearGradient(0, h - 90, 0, h); k.addColorStop(0, 'rgba(10,11,9,0)'); k.addColorStop(1, 'rgba(10,11,9,.75)'); g.fillStyle = k; g.fillRect(0, h - 90, w, 90);
    }) }); plaster.map.wrapS = plaster.map.wrapT = THREE.RepeatWrapping;
    const rough = new THREE.MeshStandardMaterial({ color: 0x57564e, roughness: 1 });
    s.add(pane(-W, -0.18, -W, Z, 0, TOP, plaster, size), pane(W, Z, W, -0.18, 0, TOP, plaster, size), pane(-1.1, -0.19, -W, -0.19, 0, TOP, plaster, size), pane(W, -0.19, 1.1, -0.19, 0, TOP, plaster, size), pane(1.1, -0.19, -1.1, -0.19, 2.76, TOP, plaster, size));
    const D = LOCKED, w = 0.5, top = 2.14; s.add(pane(-W, Z, D - w, Z, 0, TOP, plaster, size), pane(D + w, Z, W, Z, 0, TOP, plaster, size), pane(D - w, Z, D + w, Z, top, TOP, plaster, size));
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, -Z).rotateX(PI / 2), rough); roof.position.set(0, TOP, Z / 2); roof.receiveShadow = true; s.add(roof);

    // The floor can freeze, spreading out from under everybody's boots.
    const seg = [[-W, 0, -W, Z], [W, 0, W, Z], [-W, Z, W, Z], [-W, -0.2, -1.1, -0.2], [1.1, -0.2, W, -0.2]], fm = new THREE.MeshStandardMaterial({ ...t.floor, vertexColors: true }); this.ice = { cold: { value: 0 }, boots: { value: [V(), V(), V(), V()] } };
    fm.onBeforeCompile = (o) => {
      Object.assign(o.uniforms, this.ice); o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
      o.fragmentShader = o.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vAt; uniform float cold; uniform vec3 boots[4]; float ice;
        float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { float d = 9.0; for (int i = 0; i < 4; i++) d = min(d, distance(vAt, boots[i].xy)); float edge = cold * 2.4, ragged = d + (n2(vAt * 3.3) - 0.5) * 0.7 + (n2(vAt * 13.0) - 0.5) * 0.3, grown = smoothstep(edge, edge - 0.5, ragged) * step(0.001, cold);
          vec2 q = vAt * 11.0 + vec2(n2(vAt * 29.0), n2(vAt * 29.0 + 9.0)) * 1.7; float fern = max(smoothstep(0.1, 0.0, abs(n2(q) - 0.5)), smoothstep(0.07, 0.0, abs(n2(q * 2.7 + 4.0) - 0.5)) * 0.7); ice = grown * (0.3 + 0.7 * fern);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.68, 0.86), ice * 0.85); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, ice);');
    };
    s.add(paving(-W, Z, W, 0, fm, seg));

    // The other door. Steel like the gate, with a bar across it and a padlock on the bar.
    const add = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; s.add(o); return o; }, box = (a, b, c) => new THREE.BoxGeometry(a, b, c);
    add(box(w * 2 - 0.035, top - 0.035, 0.05), sheet, D, (top - 0.02) / 2 + 0.012, Z - 0.03); for (const x of [-w - 0.045, w + 0.045]) add(box(0.09, top + 0.09, 0.1), bar, D + x, (top + 0.09) / 2, Z + 0.01); add(box(w * 2 + 0.18, 0.09, 0.1), bar, D, top + 0.045, Z + 0.01);
    this.bolt = new THREE.Group(); s.add(this.bolt); const brass = new THREE.MeshStandardMaterial({ color: 0x9a7a34, metalness: 0.6, roughness: 0.4 }), onBolt = (g, m, x, y, z, rz = 0) => { const o = add(g, m, x, y, z, 0, 0, rz); this.bolt.add(o); return o; };
    onBolt(box(1.18, 0.075, 0.035), bar, D, 1.12, Z + 0.075); for (const x of [-0.42, 0.42]) add(box(0.06, 0.16, 0.09), bar, D + x, 1.12, Z + 0.05); this.lock = new THREE.Group(); this.lock.position.set(D + 0.27, 1.085, Z + 0.105); s.add(this.lock);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 8, 18, PI), bar), body = new THREE.Mesh(box(0.092, 0.08, 0.036), brass); body.position.y = -0.062; loop.position.y = -0.022; for (const o of [loop, body]) { o.castShadow = true; this.lock.add(o); } add(box(0.03, 0.2, 0.06), bar, D - 0.33, 1.02 + 0.32, Z + 0.03);
    // Warm light looks for a way in round its edges.
    this.crack = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }); for (const [a, b, x, y] of [[0.018, top, -w + 0.008, top / 2], [0.018, top, w - 0.008, top / 2], [w * 2, 0.018, 0, top - 0.008], [w * 2, 0.02, 0, 0.01]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(a, b), this.crack); o.position.set(D + x, y, Z + 0.004); s.add(o); }
    this.blaze = halo(0xffc06a, 5.4); this.blaze.position.set(D, 1.25, Z + 0.35); s.add(this.blaze);

    // The button. Whatever its plate said, somebody has scratched it out.
    const yellow = new THREE.MeshStandardMaterial({ color: 0xa8832a, roughness: 0.55, metalness: 0.15 }), at = this.button = new THREE.Group(); at.position.set(BUTTON.x, BUTTON.y, Z); s.add(at); const put = (g, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; at.add(o); return o; };
    put(box(0.21, 0.27, 0.085), yellow, 0, 0, 0.042); put(new THREE.CylinderGeometry(0.066, 0.07, 0.022, 32), bar, 0, 0.02, 0.095, PI / 2); this.red = new THREE.MeshStandardMaterial({ color: 0xa81712, emissive: 0xff2a14, emissiveIntensity: 0.3, roughness: 0.38 });
    this.cap = put(new THREE.SphereGeometry(0.052, 32, 16, 0, PI * 2, 0, PI / 2).scale(1, 0.62, 1), this.red, 0, 0.02, 0.106, PI / 2);
    const plate = canvas(256, 72, (g) => { g.fillStyle = '#b9b6a8'; g.fillRect(0, 0, 256, 72); g.fillStyle = '#1b1b1a'; g.font = '700 44px "Sofia Sans Extra Condensed"'; g.textAlign = 'center'; g.fillText('TO THE', 86, 51); for (let i = 0; i < 90; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(94,90,80,.9)' : 'rgba(214,210,198,.9)'; g.lineWidth = 1 + r() * 2.4; const x = 128 + r() * 104, y = 10 + r() * 52; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 - r() * 60, y + 22 - r() * 44); g.stroke(); } });
    put(new THREE.PlaneGeometry(0.16, 0.045), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 }), 0, -0.092, 0.0865); const pipe = (h, x, y, z) => add(new THREE.CylinderGeometry(0.016, 0.016, h, 10), bar, x, y, z); pipe(TOP - BUTTON.y - 0.13, BUTTON.x, (TOP + BUTTON.y + 0.13) / 2, Z + 0.03);

    // Pipes, a bench, and the one lamp.
    for (const [x, rad] of [[-2.72, 0.05], [-2.58, 0.032]]) { const o = add(new THREE.CylinderGeometry(rad, rad, 6, 12), bar, x, TOP - 0.14, Z / 2, PI / 2); o.castShadow = false; }
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.8 }); add(box(0.36, 0.05, 1.9), wood, -2.6, 0.46, -2.4); for (const z of [-3.1, -1.7]) add(box(0.3, 0.44, 0.06), bar, -2.6, 0.22, z);
    this.tube = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }); const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 1.1, 4, 10).rotateZ(PI / 2), this.tube); tube.position.set(0.1, TOP - 0.1, -3.45); s.add(tube); const tray = add(box(1.34, 0.045, 0.16), bar, 0.1, TOP - 0.03, -3.45); tray.castShadow = false; this.tubeGlow = halo(0xe8f0d8, 1.5); this.tubeGlow.position.set(0.1, TOP - 0.14, -3.45); s.add(this.tubeGlow);

    this.mist = Array.from({ length: 16 }, (_, i) => { const h = halo(0x9fc4e8, 1); h.position.set(r.range(-2.4, 2.4), 0.12 + r() * 0.12, r.range(-5.6, -1)); h.scale.set(r.range(1.6, 3), r.range(0.4, 0.7), 1); h.userData = { x: h.position.x, a: r() * 6.28, v: r.range(0.1, 0.3), i }; s.add(h); return h; });
  }

  lights(s) {
    this.hemi = new THREE.HemisphereLight(0x39506e, 0x14110c, 0.4); this.moon = new THREE.DirectionalLight(0x7f9cc8, 0.4); this.moon.position.set(-4, 9, 7); s.add(this.hemi, this.moon);
    this.court = spot(s, 0x9db8e8, 0.7, 0.8, 16, 1024, 1.5); this.glare = spot(s, 0xbcd4ff, 0.62, 0.7, 16); this.ceiling = spot(s, 0xe6edd2, 1.22, 0.55, 9); this.warm = spot(s, 0xffb45c, 1.05, 0.7, 11);
    this.left = lamp(s, 0xffffff, 3.6); this.right = lamp(s, 0xffffff, 3.6); this.fill = lamp(s, 0xffe0b0, 9, 1.1); this.bead = lamp(s, 0xff3a22, 1.7, 1.5);
  }
  // k: how far open, 0..1
  doors(k) { this.kit.wings[0].rotation.y = k * 1.72; this.kit.wings[1].rotation.y = -k * 1.72; }
  shake(t, k) { const o = OBJ; this.gritAt.forEach(([x, z, a, f, h], i) => { o.position.set(x + sin(a + t * 1.3) * 0.02 * k, 0.012 + Math.abs(sin(t * f + a)) * 0.075 * h * k, z + cos(a + t) * 0.02 * k); o.rotation.set(a + t * f * k, a, 0); o.updateMatrix(); this.grit.setMatrixAt(i, o.matrix); }); this.grit.instanceMatrix.needsUpdate = true; }
}
const OBJ = new THREE.Object3D();

// --- the alley ---------------------------------------------------------------------------------------------------------
// Abhishek comes down it towards -z. First there is the pit, then a yard, and in the far wall of the yard a door.
export const PIT = { near: -6.2, far: -8.7, deep: 3 }, END = -25, HATCH = { y: 1.6, h: 0.23, w: 0.36 };
const HALF = 1.1, YARD = -20, SIDE = 5.4;
export class Alley {
  constructor(steps) {                                    // HOD's boots: [{ x, z, yaw, left }]
    const s = this.scene = new THREE.Scene(), t = warmTextures(), r = rng(88); s.background = new THREE.Color(0x020306); this.fog = s.fog = new THREE.FogExp2(0x04070c, 0.05);
    const kit = Object.assign(Object.create(World.prototype), { maze: {}, trash: [] }); this.kit = kit; s.add(this.sky = kit.makeSky());
    const wall = new THREE.MeshStandardMaterial({ ...t.wall }), cap = new THREE.MeshStandardMaterial({ map: t.cap, roughness: 1 }), stone = new THREE.MeshStandardMaterial({ ...t.floor, vertexColors: true });
    const left = [[16, 6.6], [4.4, -11.2], [-13.4, END]], right = [[16, -1.8], [-4, YARD]], runs = [];
    for (const [a, b] of left) { s.add(pane(-HALF, a, -HALF, b, 0, H, wall), block(-HALF - 0.36, H, b, -HALF + 0.04, H + 0.08, a, cap)); runs.push([-HALF - 0.16, a, -HALF - 0.16, b]); }
    for (const [a, b] of right) { s.add(pane(HALF, b, HALF, a, 0, H, wall), block(HALF - 0.04, H, b, HALF + 0.36, H + 0.08, a, cap)); runs.push([HALF + 0.16, a, HALF + 0.16, b]); }
    for (const [x, a, b] of [[-1, 6.6, 4.4], [-1, -11.2, -13.4], [1, -1.8, -4]]) { const o = x * (HALF + 5), i = x * HALF; s.add(x < 0 ? pane(i, a, o, a, 0, H, wall) : pane(o, a, i, a, 0, H, wall), x < 0 ? pane(o, b, i, b, 0, H, wall) : pane(i, b, o, b, 0, H, wall), x < 0 ? pane(o, a, o, b, 0, H, wall) : pane(o, b, o, a, 0, H, wall), paving(min(i, o), b, max(i, o), a, stone, [[i, a, o, a], [i, b, o, b]])); }      // ways to somewhere else
    const lines = runs.map(([x, a, , b]) => [Math.sign(x) * HALF, a, Math.sign(x) * HALF, b]); s.add(paving(-HALF, PIT.near, HALF, 16, stone, lines), paving(-HALF, END, HALF, PIT.far, stone, [...lines, [-HALF, END, SIDE, END]]), paving(HALF, END, SIDE, YARD, stone, [[HALF, YARD, SIDE, YARD], [SIDE, YARD, SIDE, END], [HALF, END, SIDE, END]]));
    s.add(pane(SIDE, YARD, HALF, YARD, 0, H, wall), pane(SIDE, END, SIDE, YARD, 0, H, wall)); runs.push([HALF, YARD + 0.16, SIDE, YARD + 0.16], [SIDE + 0.16, YARD, SIDE + 0.16, END], [-HALF, END - 0.16, SIDE, END - 0.16]);
    // The last wall, with the way out in it.
    const w = 0.56, top = 2.2; s.add(block(-HALF - 0.4, 0, END - 0.32, -w, H, END, wall), block(w, 0, END - 0.32, SIDE + 0.4, H, END, wall), block(-w, top, END - 0.32, w, H, END, wall), block(-HALF - 0.4, H, END - 0.38, SIDE + 0.4, H + 0.08, END + 0.05, cap)); s.add(weeds(runs, 71, 8));

    const steel = new THREE.MeshStandardMaterial({ color: 0x34383b, metalness: 0.5, roughness: 0.55 }), sheet = new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.6, map: canvas(384, 768, (g) => { g.fillStyle = '#454b4c'; g.fillRect(0, 0, 384, 768); for (let i = 0; i < 2100; i++) { const rust = r() < 0.45, v = r(); g.fillStyle = rust ? `rgba(${92 + v * 46},${44 + v * 22},${20 + v * 12},${r() * 0.38})` : `rgba(${20 + v * 80},${22 + v * 80},${24 + v * 80},${r() * 0.3})`; g.fillRect(r() * 384, r() * 768, 1 + r() * 12, 3 + r() * r() * 90); } }) });
    const leaf = this.leaf = new THREE.Group(), put = (g, m, x, y, z, to = leaf) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o; }, box = (a, b, c) => new THREE.BoxGeometry(a, b, c), D = w * 2 - 0.03, { y, h, w: hw } = HATCH; leaf.position.set(-w + 0.01, 0, END - 0.03); s.add(leaf);
    const part = (x0, y0, x1, y1) => { const o = put(box(x1 - x0, y1 - y0, 0.05), sheet, (x0 + x1) / 2, (y0 + y1) / 2, 0), u = o.geometry.attributes.uv, p = o.geometry.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, (p.getX(i) + (x0 + x1) / 2) / D, (p.getY(i) + (y0 + y1) / 2) / top); };       // four pieces round the hatch
    part(0, 0.02, D, y - h / 2); part(0, y + h / 2, D, top - 0.02); part(0, y - h / 2, D / 2 - hw / 2, y + h / 2); part(D / 2 + hw / 2, y - h / 2, D, y + h / 2);
    for (const v of [0.12, 1.02, top - 0.1]) put(box(D, 0.08, 0.08), steel, D / 2, v, 0.01); for (const x of [0.035, D - 0.035]) put(box(0.07, top - 0.04, 0.08), steel, x, top / 2, 0.01); for (const v of [y - h / 2 - 0.018, y + h / 2 + 0.018]) put(box(hw + 0.3, 0.036, 0.05), steel, D / 2 + 0.05, v, 0.035); put(box(0.05, 0.3, 0.12), steel, D - 0.14, 1.1, 0.03);
    this.shutter = put(box(hw + 0.05, h + 0.02, 0.016), steel, D / 2, y, 0.034); this.shutAt = D / 2; this.frame = put(box(1.3, 0.09, 0.12), steel, 0, top + 0.03, END - 0.02, s);
    // Pale night on the other side.
    const out = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: ADD, uniforms: this.outU = { k: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float k; varying vec2 u; void main(){ vec2 p = (u - vec2(0.5, 0.36)) * vec2(3.0, 2.6); gl_FragColor = vec4(vec3(0.5, 0.68, 0.95) * exp(-dot(p, p) * 1.1) * 0.55 * k, 1.0); }' })); out.position.set(0, 3, END - 9); s.add(out);
    const land = new THREE.Mesh(new THREE.PlaneGeometry(30, 14).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: 0xaeb8c4, map: t.ground, roughness: 1, fog: false })); for (let i = 0, u = land.geometry.attributes.uv; i < u.count; i++) u.setXY(i, u.getX(i) * 6, u.getY(i) * 3); land.position.set(0, -0.02, END - 7.1); land.receiveShadow = true; s.add(land);

    this.pit(s, t, r, stone);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(9, 16).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: 0x14150f, roughness: 1 })); under.position.set(HALF + 4.5, -0.01, -12.05); s.add(under);        // for the shots that look in through a wall
    const on = (z) => z < PIT.near && z > PIT.far, all = steps.map((p) => ({ ...p, at: -99, k: 1 })); this.prints = new Prints(all.filter((p) => !on(p.z))); this.lid = new Prints(all.filter((p) => on(p.z))); s.add(this.prints.mesh, this.lid.mesh); this.prints.u.now.value = this.lid.u.now.value = 1;
    // What is left on the floor behind somebody who is dragged over it.
    const st = canvas(256, 1024, (g) => { for (let i = 0; i < 520; i++) { const x = 128 + (r() - r()) * 104, k = 1 - Math.abs(x - 128) / 118; g.fillStyle = `rgba(${12 + r() * 16},${14 + r() * 14},9,${r() * 0.5 * k})`; g.fillRect(x, r() * 1024, 1 + r() * 9, 50 + r() * 380); } for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(64,96,42,${r() * 0.4})`; g.fillRect(80 + r() * 96, r() * 1024, 2 + r() * 5, 30 + r() * 160); } }); st.wrapT = THREE.RepeatWrapping;
    this.smearU = { upto: { value: 0 } }; const sm = new THREE.MeshStandardMaterial({ map: st, transparent: true, depthWrite: false, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), L = PIT.far - END + 3, sg = new THREE.PlaneGeometry(0.72, L).rotateX(-PI / 2).translate(0, 0, PIT.far - L / 2); for (let i = 0, u = sg.attributes.uv; i < 4; i++) u.setY(i, (u.getY(i) * L) / 3.2);
    sm.onBeforeCompile = (o) => { Object.assign(o.uniforms, this.smearU); o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = position.z;'); o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vZ; uniform float upto;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= smoothstep(upto, upto + 0.25, vZ);'); };
    this.smear = new THREE.Mesh(sg, sm); this.smear.position.y = 0.007; this.smear.receiveShadow = true; this.smear.renderOrder = 2; this.smear.visible = false; s.add(this.smear);

    this.daub(s);
    this.hemi = new THREE.HemisphereLight(0x3c5474, 0x100e0a, 0.4); this.moon = new THREE.DirectionalLight(0x86a2d0, 0.5); this.moon.position.set(3.5, 10, 2); this.moon.castShadow = true; this.moon.shadow.mapSize.set(2048, 2048); this.moon.shadow.bias = -0.0008; this.moon.shadow.normalBias = 0.03; const c = this.moon.shadow.camera; c.left = -7; c.right = 7; c.top = 7; c.bottom = -7; c.near = 1; c.far = 26; s.add(this.hemi, this.moon, this.moon.target);
    this.beyond = spot(s, 0xa9c8ff, 0.5, 0.6, 16, 1024, 2.5); this.torch = spot(s, 0xffb566, 1.15, 0.8, 9); this.key = lamp(s, 0xffd0a0, 6); this.side = lamp(s, 0x9fc0f0, 9, 1.1); this.chem = lamp(s, GREEN, 4.5, 1.4);
  }

  // Thin slabs over a hole, laid to look like the rest of the floor.
  pit(s, t, r, stone) {
    const { near, far, deep } = PIT, earth = new THREE.MeshStandardMaterial({ map: t.ground, color: 0xa08f78, roughness: 1 }), size = [2.4, 2.4], mud = [pane(-HALF, near, -HALF, far, -deep, 0, earth, size), pane(HALF, far, HALF, near, -deep, 0, earth, size), pane(-HALF, far, HALF, far, -deep, 0, earth, size), pane(HALF, near, -HALF, near, -deep, 0, earth, size)]; s.add(...mud);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, near - far, 14, 16).rotateX(-PI / 2), earth), p = bed.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, noise(p.getX(i) * 2.3, 4, p.getZ(i) * 2.3) * 0.16 - 0.08); bed.geometry.computeVertexNormals(); bed.position.set(0, -deep, (near + far) / 2); bed.receiveShadow = true; s.add(bed);
    const flat = stone.clone(); flat.vertexColors = false; flat.color.setScalar(0.94); this.slabs = []; const nx = 3, nz = 4, w = (HALF * 2) / nx, d = (near - far) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = -HALF + (i + 0.5) * w, z = near - (j + 0.5) * d, g = new THREE.BoxGeometry(w - 0.012, 0.045, d - 0.012), u = g.attributes.uv, q = g.attributes.position; for (let k = 0; k < u.count; k++) u.setXY(k, (q.getX(k) + x) / 4, (q.getZ(k) + z) / 4);
      const m = new THREE.Mesh(g, flat); m.castShadow = m.receiveShadow = true; s.add(m); const late = 0.03 + hypot(x, z - near + 0.55) * 0.11 + r() * 0.05;
      this.slabs.push({ m, x, z, late, to: V(x * 0.78 + r.range(-0.12, 0.12), -deep + 0.09 + r() * 0.05, z + r.range(-0.12, 0.12)), rot: V(r.range(-0.4, 0.4) + (r() < 0.5 ? 0 : PI), r.range(-1, 1), r.range(-0.4, 0.4)), dip: smooth(1.1, 0.2, hypot(x, z - near + 0.6)) });
    }
    const wood = new THREE.MeshStandardMaterial({ color: 0x5d4630, roughness: 0.95 }); this.poles = [];
    for (let j = 0; j < 5; j++) for (const side of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, HALF, 8).rotateZ(PI / 2).translate((side * -HALF) / 2, 0, 0), wood); m.castShadow = true; const z = near - 0.25 - j * 0.5; s.add(m); this.poles.push({ m, x: side * HALF, z, side, late: 0.02 + j * 0.05, to: V(side * (0.4 + r() * 0.5), -deep + 0.12 + r() * 0.16, z + r.range(-0.2, 0.2)), lean: r.range(0.2, 1.1), yaw: r.range(-0.7, 0.7) }); }
    this.dust = new Motes(Array.from({ length: 460 }, (_, i) => { const up = i % 3 === 0; return { p: [r.range(-HALF, HALF), up ? 0.02 : -deep + 0.1, r.range(far, near)], v: [r.range(-0.5, 0.5), up ? r.range(0.3, 1.4) : r.range(0.6, 3.1), r.range(-0.5, 0.5)], at: up ? r() * 0.3 : 0.6 + r() * 0.35, k: 0.35 + r() * 0.65 }; }), { size: 0.42, life: 3.6, gravity: 0.25, drag: 1.7, color: 0x7d7568, opacity: 0.05, grow: 2.2 }); this.dust.points.material.vertexShader = this.dust.points.material.vertexShader.replace('p.y = max(p.y, 0.012);', ''); s.add(this.dust.points);
    this.motes = new Motes(Array.from({ length: 90 }, (_, i) => ({ p: [r.range(-1, 1), -deep + r() * 3.4, r.range(far, near)], v: [r.range(-0.03, 0.03), r.range(-0.05, 0.02), r.range(-0.03, 0.03)], at: -1, k: 0.4 + r() * 0.6 })), { size: 0.012, life: 60, gravity: 0, color: 0xd8c8a4, opacity: 0.5 }); this.motes.points.material.vertexShader = this.dust.points.material.vertexShader; s.add(this.motes.points);
  }
  // f: seconds since the floor gave way, or before it. press: how much weight is on the first slabs, 0..1
  collapse(f, press = 0) {
    this.lid.mesh.visible = f < 0; const { deep } = PIT;
    for (const q of this.slabs) {
      const d = max(0, f - q.late), T = Math.sqrt((deep - 0.1) / 4.9), k = min(1, d / T), e = k * k * (3 - 2 * k), hop = d > T ? Math.exp(-(d - T) * 9) * Math.abs(sin((d - T) * 16)) * 0.08 : 0, sag = -0.0225 - 0.028 * q.dip * press;
      q.m.position.set(q.x + (q.to.x - q.x) * e, d ? max(q.to.y, sag - 4.9 * d * d) + hop : sag, q.z + (q.to.z - q.z) * e); q.m.rotation.set(q.rot.x * e + 0.03 * q.dip * press * (1 - e), q.rot.y * e, q.rot.z * e - q.x * 0.05 * q.dip * press * (1 - e));
    }
    for (const q of this.poles) { const d = max(0, f - q.late), k = min(1, d / 0.75), e = k * k; q.m.visible = f >= 0; q.m.position.set(q.x + (q.to.x - q.x) * e, max(q.to.y, -0.08 - 4.4 * d * d * 0.98), q.z + (q.to.z - q.z) * e); q.m.rotation.set(0, q.yaw * e, q.side * (min(1, d * 3) * 0.9 * (1 - e) + q.lean * e)); }
  }
  // k: 0 shut, 1 wide open. It opens into the yard.
  door(k) { this.leaf.rotation.y = -k * 1.72; }
  hatch(k) { this.shutter.position.x = this.shutAt + k * (HATCH.w + 0.06); }

  // The last words, put up with the brush that wrote the title.
  daub(s) {
    const w = 1600, g = document.createElement('canvas').getContext('2d'), size = (text) => { g.font = '900 100px "Sofia Sans Extra Condensed", Impact, sans-serif'; return 150000 / (g.measureText(text).width + text.length * 1.2); }, a = 'HOD RETURNS', b = 'IN SECRET WARS', one = 40 + size(a) * 0.72, two = one + 64 + size(b) * 0.72, h = Math.round(two + size(b) * 0.55);
    const tex = paintedText([{ text: a, x: 44, y: one, size: size(a) }, { text: b, x: 44, y: two, size: size(b) }], w, h); this.paint = { k: { value: 0 }, fold: { value: 1 - (one + 30) / h } };
    const m = new THREE.MeshStandardMaterial({ map: tex, color: 0xd08078, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (o) => { Object.assign(o.uniforms, this.paint); o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nuniform float k, fold;').replace('#include <map_fragment>', '#include <map_fragment>\n{ float row = step(vMapUv.y, fold), at = clamp(k * 2.0 - row, 0.0, 1.0), brush = vMapUv.x + 0.02 * sin(vMapUv.y * 90.0) + 0.012 * sin(vMapUv.y * 217.0); diffuseColor.a *= smoothstep(0.0, 0.05, at * 1.1 - brush); }'); };
    this.words = new THREE.Mesh(new THREE.PlaneGeometry(4.2, (4.2 * h) / w), m); this.words.position.set(2.98, 1.62 - (4.2 * size(b) * 0.55) / w / 2 * 0.6, END + 0.008); this.words.receiveShadow = true; this.words.renderOrder = 1; s.add(this.words);
  }
}
