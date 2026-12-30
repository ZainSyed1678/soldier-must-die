// Builds the maze you walk through: walls, paving, overgrowth, night sky, exit gate and the rifle.
import * as THREE from 'three';
import { CELL, WALL_H, WALL_T, COLORS, K_SABBAL, K_GROUT, K_BULLETS } from '/shared/constants.js';
import { rng, DX, DZ } from '/shared/maze.js';
import * as T from './textures.js';
import { heldGun, heldSabbal, heldGrout, looseBullets, bake } from './soldier.js';

let tex = null;
export function warmTextures() {
  if (!tex) tex = { wall: T.wallTextures(), floor: T.floorTextures(), ground: T.groundTexture(), cap: T.capTexture(), leaf: T.leafTexture(), glow: T.glowTexture(), mirror: Object.assign(new THREE.TextureLoader().load('/img/mirror.png'), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }) };
  return tex;
}

// Next to no moon: beyond the four tiles your own eyes manage, only lamps and gunfire show anything.
const NIGHT = { fog: new THREE.Color(0x010204), dens: 0.055, moon: new THREE.Color(0x7f9cc8), moonI: 0.012, skyC: new THREE.Color(0x2a3a55), gndC: new THREE.Color(0x0c0e10), hemi: 0.004, top: new THREE.Color(0x010204), low: new THREE.Color(0x020306), stars: 0.16 };
const DAWN = { fog: new THREE.Color(0x9fb0b8), dens: 0.0008, moon: new THREE.Color(0xffdcb0), moonI: 4.2, skyC: new THREE.Color(0xb9d0e4), gndC: new THREE.Color(0x6a6250), hemi: 2.3, top: new THREE.Color(0x7fa0c0), low: new THREE.Color(0xe8d2b8) };

const shaded = (o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.receiveShadow = true; };       // gunfire behind a wall must not light what is in front of it

export class World {
  constructor(maze) {
    const t = warmTextures(), SIZE = maze.size;
    this.maze = maze;
    this.group = new THREE.Group();
    this.scene = null;
    this.items = [];
    this.trash = [];

    this.fog = new THREE.FogExp2(NIGHT.fog.clone(), NIGHT.dens);
    this.sky = this.makeSky();
    this.moon = new THREE.DirectionalLight(NIGHT.moon.clone(), NIGHT.moonI);
    this.moon.position.set(SIZE / 2 - 30, 38, SIZE / 2 - 21);
    this.moon.target.position.set(SIZE / 2, 0, SIZE / 2);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(4096, 4096);
    const c = this.moon.shadow.camera, h = SIZE * 0.72;
    c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 1; c.far = 110;
    this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.03;
    this.moon.shadow.autoUpdate = false; this.moon.shadow.needsUpdate = true;     // nothing that casts ever moves
    this.hemi = new THREE.HemisphereLight(NIGHT.skyC.clone(), NIGHT.gndC.clone(), NIGHT.hemi);
    this.group.add(this.sky, this.moon, this.moon.target, this.hemi);

    this.wallMat = new THREE.MeshStandardMaterial({ ...t.wall, normalScale: new THREE.Vector2(1, 1) });
    this.capMat = new THREE.MeshStandardMaterial({ map: t.cap, roughness: 1 });
    this.floorMat = new THREE.MeshStandardMaterial({ ...t.floor, vertexColors: true });
    this.group.add(this.makeWalls(), this.makeFloor(), this.makeOutside(), this.makeLeaves(), this.makeGate(), this.makeDoors(), this.makeMirrors());
    maze.items.forEach((it, i) => this.addItem(i, it.x, it.z, it.rot, it.k));
    this.group.traverse(shaded);
  }

  keep(o) { this.trash.push(o); return o; }

  makeSky() {
    const m = this.keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: NIGHT.top.clone() }, low: { value: NIGHT.low.clone() }, stars: { value: NIGHT.stars }, moonDir: { value: new THREE.Vector3(-30, 38, -21).normalize() } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: `uniform vec3 top, low, moonDir; uniform float stars; varying vec3 d;
        float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main(){ vec3 n = normalize(d); vec3 c = mix(low, top, smoothstep(-0.05, 0.6, n.y));
          vec3 g = floor(n * 190.0); float s = step(0.9972, h(g)); vec3 f = fract(n * 190.0) - 0.5;
          c += stars * s * smoothstep(0.5, 0.05, length(f)) * vec3(0.5, 0.6, 0.75) * h(g + 3.0) * smoothstep(0.05, 0.4, n.y);
          float m = dot(n, moonDir); c += stars * (smoothstep(0.99955, 0.9997, m) * vec3(1.5, 1.6, 1.7) + pow(max(m, 0.0), 220.0) * vec3(0.10, 0.14, 0.2) + pow(max(m, 0.0), 14.0) * vec3(0.012, 0.02, 0.034));
          gl_FragColor = vec4(c, 1.0); }`,
    }));
    const s = new THREE.Mesh(this.keep(new THREE.SphereGeometry(60, 24, 12)), m);
    s.frustumCulled = false; s.renderOrder = -10;
    return s;
  }

  makeWalls() {
    const pos = [], nor = [], uv = [], idx = [], capP = [], capN = [], capU = [], capI = [], H = WALL_H;
    const quad = (a, b, y0, y1, n, ua, ub) => {
      const i = pos.length / 3;
      pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
      for (let k = 0; k < 4; k++) nor.push(n[0], 0, n[1]);
      uv.push(ua, y0 / H, ub, y0 / H, ub, y1 / H, ua, y1 / H);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    this.maze.boxes.forEach((b, k) => {
      if (b === this.maze.gate) return;
      let [x0, z0, x1, z1] = b;
      // Ends sit flush with the face of the wall they meet. A hair shorter, and the two stop flickering.
      if (x1 - x0 > z1 - z0) { x0 += 0.003; x1 -= 0.003; } else { z0 += 0.003; z1 -= 0.003; }
      const o = (k * 0.37) % 1, u = (v) => v / 6.4 + o;
      quad([x0, z1], [x1, z1], 0, H, [0, 1], u(x0), u(x1));
      quad([x1, z0], [x0, z0], 0, H, [0, -1], u(-x1), u(-x0));
      quad([x1, z1], [x1, z0], 0, H, [1, 0], u(-z1), u(-z0));
      quad([x0, z0], [x0, z1], 0, H, [-1, 0], u(z0), u(z1));
      // overgrown capping, a touch wider than the wall
      const e = 0.035, i = capP.length / 3, t = H + 0.05;
      const X0 = x0 - e, X1 = x1 + e, Z0 = z0 - e, Z1 = z1 + e;
      const face = (p, n) => { const j = capP.length / 3; for (const q of p) { capP.push(...q); capN.push(...n); capU.push((q[0] + q[1]) / 11, (q[2] + q[1]) / 11); } capI.push(j, j + 1, j + 2, j, j + 2, j + 3); };
      face([[X0, t, Z1], [X1, t, Z1], [X1, t, Z0], [X0, t, Z0]], [0, 1, 0]);
      face([[X0, t - 0.1, Z1], [X1, t - 0.1, Z1], [X1, t, Z1], [X0, t, Z1]], [0, 0, 1]);
      face([[X1, t - 0.1, Z0], [X0, t - 0.1, Z0], [X0, t, Z0], [X1, t, Z0]], [0, 0, -1]);
      face([[X1, t - 0.1, Z1], [X1, t - 0.1, Z0], [X1, t, Z0], [X1, t, Z1]], [1, 0, 0]);
      face([[X0, t - 0.1, Z0], [X0, t - 0.1, Z1], [X0, t, Z1], [X0, t, Z0]], [-1, 0, 0]);
      face([[X0, t - 0.1, Z0], [X1, t - 0.1, Z0], [X1, t - 0.1, Z1], [X0, t - 0.1, Z1]], [0, -1, 0]);
      void i;
    });
    const mk = (p, n, u, i, m) => {
      const g = this.keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(i);
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; return mesh;
    };
    const g = new THREE.Group();
    g.add(mk(pos, nor, uv, idx, this.wallMat), mk(capP, capN, capU, capI, this.capMat));
    return g;
  }

  makeFloor() {                                    // dark, soft corners where paving meets wall
    const { size: SIZE, n } = this.maze, seg = n * 9, g = this.keep(new THREE.PlaneGeometry(SIZE + WALL_T, SIZE + WALL_T, seg, seg).rotateX(-Math.PI / 2).translate(SIZE / 2, 0, SIZE / 2));
    const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      uv.setXY(i, x / 4, z / 4);
      let d = 9;
      for (const b of this.maze.near[this.maze.cellOf(x, z)]) if (b !== this.maze.gate) d = Math.min(d, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])));
      const a = 0.42 + 0.58 * Math.min(1, d / 0.75);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = a;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, this.floorMat); m.receiveShadow = true;
    return m;
  }

  makeOutside() {
    const { size: SIZE } = this.maze, t = tex.ground; t.repeat.set(1, 1);
    const g = this.keep(new THREE.PlaneGeometry(SIZE + 280, SIZE + 280).rotateX(-Math.PI / 2)), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 58, uv.getY(i) * 58);
    const m = new THREE.Mesh(g, this.keep(new THREE.MeshStandardMaterial({ map: t, roughness: 1 })));
    m.position.set(SIZE / 2, -0.03, SIZE / 2); m.receiveShadow = true;
    return m;
  }

  makeLeaves() {                                   // the thicket pressing in on every side
    const r = rng(this.maze.seed ^ 0x77), { exit, size: SIZE, n } = this.maze, quads = 5, spots = [], many = (c) => Math.round((c * n) / 17);
    const ox = DX[exit.dir], oz = DZ[exit.dir];
    for (let i = 0; i < many(620); i++) {
      const side = r.int(4), a = r.range(-8, SIZE + 8), d = 1.1 + Math.pow(r(), 1.4) * 11;
      const x = side === 0 ? -d : side === 1 ? SIZE + d : a, z = side === 2 ? -d : side === 3 ? SIZE + d : a;
      const ex = x - exit.x, ez = z - exit.z, along = ex * ox + ez * oz, across = Math.abs(ex * oz + ez * ox);
      if (along > -1 && across < 2.6 + along * 0.12 && (ox ? Math.sign(ex) === ox : Math.sign(ez) === oz)) continue;   // a path leads away from the gate
      const s = r.range(1.5, 3.1) + d * 0.12;
      spots.push([x, s * r.range(0.42, 1.15), z, s]);
    }
    for (let i = 0; i < many(520); i++) {                // deeper woods, mostly for the view from above
      const side = r.int(4), a = r.range(-62, SIZE + 62), d = r.range(11, 62), x = side === 0 ? -d : side === 1 ? SIZE + d : a, z = side === 2 ? -d : side === 3 ? SIZE + d : a;
      const s = r.range(4, 7.5); spots.push([x, s * 0.5, z, s]);
    }
    for (let i = 0; i < many(46); i++) {                 // creepers spilling over the outer wall
      const side = r.int(4), a = r.range(1, SIZE - 1), x = side === 0 ? 0 : side === 1 ? SIZE : a, z = side === 2 ? 0 : side === 3 ? SIZE : a;
      if (Math.hypot(x - exit.x, z - exit.z) < 3) continue;
      spots.push([x, WALL_H + 0.05, z, r.range(0.7, 1.35)]);
    }
    const g = new THREE.PlaneGeometry(1, 1), mat = this.keep(new THREE.MeshStandardMaterial({ map: tex.leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95 }));
    this.keep(g);
    // Shade each card as part of a round bush rather than as a flat sheet.
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize((inverse(mat3(instanceMatrix)) * vec3(0.0, 0.55, 0.0)) + vec3(position.xy * 1.3, 0.35));');
      s.fragmentShader = s.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
    };
    const m = new THREE.InstancedMesh(g, mat, spots.length * quads), o = new THREE.Object3D(), c = new THREE.Color();
    let k = 0;
    for (const [x, y, z, s] of spots) for (let q = 0; q < quads; q++) {
      o.position.set(x + r.range(-0.2, 0.2) * s, y + r.range(-0.18, 0.18) * s, z + r.range(-0.2, 0.2) * s);
      o.rotation.set(r.range(-0.9, 0.9), r() * 6.28, r() * 6.28); o.scale.setScalar(s * r.range(0.8, 1.15)); o.updateMatrix();
      m.setMatrixAt(k, o.matrix); m.setColorAt(k++, c.setHSL(r.range(0.2, 0.31), r.range(0.25, 0.5), r.range(0.42, 0.72)));
    }
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    this.leaves = m;
    return m;
  }

  makeGate() {                                     // painted posts and pale night air where the wall is missing
    const g = new THREE.Group(), { exit } = this.maze, dx = DX[exit.dir], dz = DZ[exit.dir];
    const c = document.createElement('canvas'); c.width = 128; c.height = 512;
    const k = c.getContext('2d'), r = rng(4);
    k.fillStyle = '#b9bdb8'; k.fillRect(0, 0, 128, 512); k.fillStyle = '#2f6fa3'; k.fillRect(0, 120, 128, 90); k.fillRect(0, 330, 128, 60);
    for (let i = 0; i < 420; i++) { k.fillStyle = `rgba(${70 + r() * 50},${70 + r() * 50},${64 + r() * 40},${r() * 0.75})`; k.fillRect(r() * 128, r() * 512, 2 + r() * 20, 2 + r() * 16); }
    const t = this.keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
    const pm = this.keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, emissive: 0x9fc4e0, emissiveMap: t, emissiveIntensity: 0.035 })), pg = this.keep(new THREE.BoxGeometry(0.44, WALL_H + 0.55, 0.44));
    for (const s of [1, -1]) {
      const p = new THREE.Mesh(pg, pm); p.position.set(exit.x + dz * s * (CELL / 2), (WALL_H + 0.55) / 2, exit.z + dx * s * (CELL / 2)); p.castShadow = p.receiveShadow = true; g.add(p);
    }
    const haze = this.keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 }, t: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float k, t; varying vec2 u; void main(){ vec2 p = vec2((u.x - 0.5) * 2.0, (u.y - 0.3) * 1.45);
        float w = sin(p.x * 3.1 + t * 0.5 + sin(p.y * 4.0 - t * 0.33) * 1.3) * 0.12;
        float e = exp(-dot(p, p) * 3.4) - 0.034; gl_FragColor = vec4(vec3(0.26, 0.38, 0.54) * max(e, 0.0) * smoothstep(0.19, 0.5, u.y) * 1.5 * (0.88 + w) * k * 0.15, 1.0); }`,
    }));
    this.haze = haze;
    const h = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(15, 9)), haze); h.position.set(exit.x + dx * 6.5, 2.67, exit.z + dz * 6.5); h.rotation.y = dx ? Math.PI / 2 : 0; h.renderOrder = 5; g.add(h);
    this.spill = this.keep(new THREE.MeshBasicMaterial({ map: tex.glow, color: 0x31465e, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    const sp = new THREE.Mesh(POOL, this.spill); sp.scale.set(dx ? 5 : 2.1, 1, dx ? 2.1 : 5); sp.position.set(exit.x + dx * 4.2, 0.016, exit.z + dz * 4.2); g.add(sp);
    return g;
  }

  // Two steel leaves between the posts, and a beam over them with a lamp for every sack of grout it takes.
  makeDoors() {
    const { exit } = this.maze, g = this.doors = new THREE.Group(), W = CELL / 2 - 0.22, H = 2.72, r = rng(9);
    g.position.set(exit.x, 0, exit.z); g.rotation.y = Math.atan2(DX[exit.dir], DZ[exit.dir]);                // +z leads out
    const c = document.createElement('canvas'), k = c.getContext('2d'); c.width = 256; c.height = 768;
    k.fillStyle = '#4a4f50'; k.fillRect(0, 0, 256, 768);
    for (let i = 0; i < 1500; i++) { const rust = r() < 0.45, v = r(); k.fillStyle = rust ? `rgba(${92 + v * 46},${44 + v * 22},${20 + v * 12},${r() * 0.4})` : `rgba(${20 + v * 80},${22 + v * 80},${24 + v * 80},${r() * 0.3})`; k.fillRect(r() * 256, r() * 768, 1 + r() * 12, 3 + r() * r() * 90); }
    k.save(); k.beginPath(); k.rect(0, 430, 256, 74); k.clip(); k.fillStyle = '#b08a26'; k.fillRect(0, 430, 256, 74); k.fillStyle = '#16171a'; for (let i = -2; i < 6; i++) { k.beginPath(); k.moveTo(i * 64, 504); k.lineTo(i * 64 + 32, 504); k.lineTo(i * 64 + 106, 430); k.lineTo(i * 64 + 74, 430); k.fill(); } k.restore();
    for (let i = 0; i < 160; i++) { k.fillStyle = `rgba(60,48,34,${r() * 0.5})`; k.fillRect(r() * 256, 426 + r() * 80, 2 + r() * 16, 2 + r() * 10); }
    const t = this.keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
    const sheet = this.keep(new THREE.MeshStandardMaterial({ map: t, metalness: 0.35, roughness: 0.62 })), steel = this.keep(new THREE.MeshStandardMaterial({ color: 0x34383b, metalness: 0.5, roughness: 0.55 }));
    this.wings = [1, -1].map((s) => {
      const leaf = new THREE.Group(), add = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(-s * x, y, z); leaf.add(o); };
      add(W - 0.012, H, 0.03, W / 2, H / 2 + 0.03, 0, sheet);
      for (const y of [0.12, 1.02, 1.95, H - 0.03]) add(W - 0.012, 0.075, 0.085, W / 2, y, 0, steel);
      for (const x of [0.035, W - 0.04]) add(0.06, H, 0.085, x, H / 2 + 0.03, 0, steel);
      add(0.05, 0.34, 0.14, W - 0.1, 1.28, 0, steel);
      const o = bake(leaf); o.children.forEach((m) => { this.keep(m.geometry); m.castShadow = m.receiveShadow = true; }); o.position.x = s * W; g.add(o);
      return o;
    });
    const beam = new THREE.Mesh(this.keep(new THREE.BoxGeometry(CELL - 0.44, 0.42, 0.3)), steel); beam.position.y = 2.98; beam.castShadow = true; g.add(beam);
    const bulb = this.keep(new THREE.SphereGeometry(0.036, 12, 10)), need = this.need = this.maze.need || 0;
    this.lamps = Array.from({ length: need }, (_, i) => { const m = this.keep(new THREE.MeshBasicMaterial({ color: 0x2a0605 })), o = new THREE.Mesh(bulb, m); o.position.set((i - (need - 1) / 2) * 0.2, 2.9, -0.155); g.add(o); return m; });
    this.beacon = this.keep(new THREE.SpriteMaterial({ map: tex.glow, color: 0xff3a22, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    const glow = new THREE.Sprite(this.beacon); glow.position.set(0, 2.9, -0.3); glow.scale.set(1.7, 0.9, 1); g.add(glow);
    this.pile = Array.from({ length: need }, (_, i) => { const s = heldGrout(), side = i % 2 ? -1 : 1; s.position.set(side * 0.6, Math.floor(i / 2) * 0.12, -0.42); s.rotation.y = side * 0.12 + i * 0.4; s.visible = false; g.add(s); return s; });
    this.ajar = 0; this.gate = [0, need, 0, 0];
    return g;
  }
  setGate(gate) { this.gate = gate; }               // [grout in it, how much it takes, 0 shut 1 found 2 siren 3 open, seconds of siren left]
  moveGate(dt, T) {
    const [n, , state] = this.gate, k = 1 - (this.haze.uniforms.k.value ?? 1);
    this.lamps.forEach((m, i) => m.color.setRGB(...(state === 3 || i < n ? [0.35, 2.4, 0.7] : [1.5, 0.14, 0.08])));
    this.pile.forEach((s, i) => { s.visible = i < n; });
    const flash = 0.5 + 0.5 * Math.sin(T * 9);
    this.beacon.color.set(state === 3 ? 0x35d070 : state === 2 ? 0xff8a1e : 0xff3a22); this.beacon.opacity = (state === 2 ? 0.25 + 0.75 * flash : state === 3 ? 0.6 : 0.4) * (1 - k);
    if (state === 3 && this.ajar < 1) this.ajar = Math.min(1, this.ajar + dt / 1.6);
    const a = this.ajar * this.ajar * (3 - 2 * this.ajar) * 1.95; this.wings[0].rotation.y = a; this.wings[1].rotation.y = -a;
  }

  makeMirrors() {                                  // cracked glass with a little light behind it, big enough to step through
    const g = new THREE.Group(), W = 1.36, H = 2.2, geo = this.keep(new THREE.PlaneGeometry(W, H)), shine = this.keep(new THREE.PlaneGeometry(W * 1.9, H * 1.35));
    this.mirrors = this.maze.mirrors.map((q) => {
      const m = this.keep(new THREE.MeshStandardMaterial({ map: tex.mirror, alphaTest: 0.5, emissiveMap: tex.mirror, emissive: 0x9fc0ea, emissiveIntensity: 0.3, roughness: 0.35 }));
      const s = this.keep(new THREE.MeshBasicMaterial({ map: tex.glow, color: 0x3d5a80, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      const o = new THREE.Group(); o.add(new THREE.Mesh(shine, s), new THREE.Mesh(geo, m)); o.children[1].position.z = 0.02;
      o.position.set(q.x - DX[q.dir] * 0.012, H / 2 + 0.1, q.z - DZ[q.dir] * 0.012); o.rotation.y = Math.atan2(-DX[q.dir], -DZ[q.dir]); g.add(o);
      return { m, s, used: false };
    });
    return g;
  }
  useMirror(i) { const q = this.mirrors[i]; q.used = true; q.m.emissiveIntensity = 0; q.m.roughness = 1; q.m.color.set(0x8a9099); q.s.opacity = 0; }   // it is only a wall to you now

  addItem(i, x, z, rot, kind) { this.makeItem(i, x, z, rot, kind); this.items[i].traverse(shaded); }
  makeItem(i, x, z, rot, kind) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rot; this.items[i] = g; this.group.add(g);
    const pool = (color, opacity, w, d) => { const p = new THREE.Mesh(POOL, (this.pools ||= {})[color] ||= this.keep(new THREE.MeshBasicMaterial({ map: tex.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }))); p.position.y = 0.012; p.scale.set(w, 1, d); g.add(p); };
    if (kind === K_GROUT) { const s = heldGrout(); s.castShadow = true; g.add(s); pool(0x5b6a7c, 0.55, 0.6, 0.55); return; }
    if (kind === K_BULLETS) { const s = looseBullets(); s.scale.setScalar(1.7); g.add(s); pool(0x9a7a34, 0.4, 0.34, 0.34); return; }
    if (kind === K_SABBAL) {                       // cold steel, with just enough shine on the floor to find it by
      const bar = heldSabbal(); bar.position.y = 0.022; g.add(bar);
      pool(0x8a5a22, 0.42, 0.45, 0.62);
      return;
    }
    g.lit = true;                                  // the rifle: its flashlight is on, and there is a green chemlight beside it
    const gun = heldGun(1);
    gun.rotation.set(0, 0, Math.PI / 2); gun.position.set(0, 0.035, 0.2); g.add(gun);
    const stick = new THREE.Mesh(STICK, STICK_M); stick.rotation.set(Math.PI / 2, 0, 0.7); stick.position.set(0.26, 0.018, -0.12); g.add(stick);
    pool(0x2fae48, 0.5, 1, 1);
    const halo = new THREE.Sprite(this.haloMat || (this.haloMat = this.keep(new THREE.SpriteMaterial({ map: tex.glow, color: 0x2a9a40, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))));
    halo.scale.setScalar(0.85); halo.position.set(0.2, 0.12, -0.1); g.add(halo);
  }

  takeItem(i) { const g = this.items[i]; if (g) { this.group.remove(g); this.items[i] = null; } }

  // 0 = night, 1 = the morning after
  setDawn(k) {
    const L = (a, b) => a + (b - a) * k;
    this.fog.color.lerpColors(NIGHT.fog, DAWN.fog, k); this.fog.density = L(NIGHT.dens, DAWN.dens);
    if (k > 0) this.fog.density = NIGHT.dens * Math.pow(DAWN.dens / NIGHT.dens, k);
    this.moon.color.lerpColors(NIGHT.moon, DAWN.moon, k); this.moon.intensity = L(NIGHT.moonI, DAWN.moonI);
    this.hemi.color.lerpColors(NIGHT.skyC, DAWN.skyC, k); this.hemi.groundColor.lerpColors(NIGHT.gndC, DAWN.gndC, k); this.hemi.intensity = L(NIGHT.hemi, DAWN.hemi);
    const u = this.sky.material.uniforms;
    u.top.value.lerpColors(NIGHT.top, DAWN.top, k); u.low.value.lerpColors(NIGHT.low, DAWN.low, k); u.stars.value = NIGHT.stars * (1 - k);
    this.haze.uniforms.k.value = 1 - k; this.spill.opacity = 0.75 * (1 - k);
  }

  update(dt, cam) { this.sky.position.copy(cam.position); this.haze.uniforms.t.value += dt; const T = this.haze.uniforms.t.value; this.moveGate(dt, T); this.mirrors.forEach((q, i) => { if (!q.used) q.m.emissiveIntensity = 0.3 + Math.sin(T * 1.3 + i * 2) * 0.08; }); }

  // Everyone's route, drawn over the wall tops once the round is done.
  drawTrails(end) {
    const g = new THREE.Group();
    this.trails = [];
    const add = (pts, color, y, w, dash) => {
      const n = pts.length / 2;
      if (n < 2) return;
      const pos = new Float32Array(n * 6), idx = [];
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        let dx = pts[b * 2] - pts[a * 2], dz = pts[b * 2 + 1] - pts[a * 2 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const x = pts[i * 2] / 10, z = pts[i * 2 + 1] / 10;
        pos.set([x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w], i * 6);
        if (i && (!dash || i % 2)) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
      }
      const geo = this.keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.setDrawRange(0, 0);
      const m = new THREE.Mesh(geo, this.keep(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false, toneMapped: false, transparent: true, opacity: 0.95, depthTest: false })));
      m.renderOrder = 30 + this.trails.length; m.frustumCulled = false;
      g.add(m); this.trails.push({ geo, count: idx.length });
    };
    if (end.monster) add(end.monster, 0x14100f, 3.4, 0.2, true);
    if (end.hod) add(end.hod, 0xf4fbff, 3.42, 0.2, true);
    end.players.forEach((p) => add(p.trail, COLORS[p.id], 3.5 + p.id * 0.02, 0.1));
    const mark = (x, z, geo, color, s = 1) => { const m = new THREE.Mesh(this.keep(geo), this.keep(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false, transparent: true, depthTest: false }))); m.rotation.x = -Math.PI / 2; m.position.set(x, 3.7, z); m.scale.setScalar(s); m.renderOrder = 50; g.add(m); return m; };
    for (const k of end.kills) for (const a of [0.785, -0.785]) { const o = mark(k.x, k.z, new THREE.PlaneGeometry(1.6, 0.4), 0xffffff); o.rotation.z = a; o.renderOrder = 49; const m = mark(k.x, k.z, new THREE.PlaneGeometry(1.4, 0.22), COLORS[k.to]); m.rotation.z = a; }
    end.bells.forEach((b, i) => { for (let q = 0; q < 2; q++) mark(b.x, b.z, new THREE.RingGeometry(0.45 + q * 0.45, 0.6 + q * 0.45, 28), i === 2 ? 0xffffff : 0xdfe8ee); });
    end.players.forEach((p) => { if (p.trail.length > 1) mark(p.trail[0] / 10, p.trail[1] / 10, new THREE.CircleGeometry(0.4, 20), COLORS[p.id]); });
    this.group.add(g);
  }
  growTrails(k) { for (const t of this.trails || []) t.geo.setDrawRange(0, Math.floor((t.count / 6) * Math.min(1, k)) * 6); }

  dispose() {
    for (const o of this.trash) o.dispose();
    this.wallMat.dispose(); this.capMat.dispose(); this.floorMat.dispose();
    this.leaves.dispose(); this.moon.shadow.map?.dispose();
  }
}

const STICK = new THREE.CapsuleGeometry(0.0115, 0.13, 4, 10);
const STICK_M = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.2, 0.8) });
const POOL = new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2);
