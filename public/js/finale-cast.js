// Who and what the ending needs besides the cast of the opening: four soldiers who can act, a rope, and the light HOD carries.
import * as THREE from 'three';
import { SoldierModel, heldGun, glove } from './soldier.js';
import { Body, Dead } from './film-cast.js';
import { softGlowTexture } from './textures.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let gloves = null;
// The soldier from the game with nothing in its hands. The game moves it around a gun, the film the way it moves everybody.
export class Trooper extends Body {
  constructor(id) {
    const s = new SoldierModel(id, true); for (const o of [s.gun, s.ghost, s.sack, ...s.bar]) o.removeFromParent();
    s.sabbal.visible = id === 2; if (id === 1) { const g = heldGun(1); g.position.set(-0.03, 0.02, 0.235); g.rotation.set(-1.25, 0.06, 1.45, 'ZXY'); s.b.chest.add(g); }      // one has the rifle on their back, one the sabbal
    gloves ||= [glove(false), glove(true)].map((g) => [g, mirrored(g)]);
    const hands = ['handR', 'handL'].map((n, i) => { const h = new THREE.Group(); h.rotation.y = i ? -0.3 : 0.3; h.add(...gloves.map((g) => new THREE.Mesh(g[i], s.mesh.material))); s.b[n].add(h); return h.children; });
    const lens = new THREE.Mesh(new THREE.CapsuleGeometry(0.0298, 0.068, 6, 18).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x14272e, roughness: 0.16, metalness: 0.1 })); lens.position.set(0, 1.658, -0.0885).sub(s.b.head.rest); s.b.head.add(lens);        // glass that catches the light
    s.root.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    super(s.root, s.b, { stride: 1.28, side: 0.12, splay: 0.02, ankle: 0.1, slack: 0.02, toes: -0.16, hand: [0.27, 0.95, 0.03], ahead: true, eager: true, soft: 0.11, deep: 0.1 }); this.fingers = hands;
  }
  // Point with this hand, or hold it loosely
  point(i, on) { this.fingers[i][0].visible = !on; this.fingers[i][1].visible = on; }
}
function mirrored(g) { const m = g.clone().scale(-1, 1, 1), i = m.index.array; for (let k = 0; k < i.length; k += 3) { const a = i[k]; i[k] = i[k + 1]; i[k + 1] = a; } return m; }

// Abhishek as he is now, with lids to close when he passes out.
export class Ghoul extends Dead {
  constructor() {
    super(); const geo = new THREE.SphereGeometry(0.0326, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat = new THREE.MeshStandardMaterial({ color: 0x66704f, roughness: 0.62 });
    this.lids = [1, -1].map((s) => { const g = new THREE.Group(), up = new THREE.Mesh(geo, mat), lo = new THREE.Mesh(geo, mat); g.position.set(0.053 * s, 0.182, -0.126); g.add(up, lo); this.b.head.add(g); return [up, lo, s]; }); this.open = 1; this.spec.soft = 0.06;
  }
  set open(k) { for (const [up, lo, s] of this.lids) { up.rotation.set(k * 1.45 - 0.06, 0, s * 0.1); lo.rotation.set(Math.PI - k * 1.4 + 0.02, 0, s * 0.1); } }
}

// A rope through points in space. It is laid out afresh every frame.
export class Rope {
  constructor(n = 90, r = 0.0135, sides = 7) {
    this.n = n; this.r = r; this.sides = sides; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#8f774f'; g.fillRect(0, 0, 64, 64);
    for (let i = -1; i < 3; i++) { g.strokeStyle = '#3a2d1a'; g.lineWidth = 7; g.beginPath(); g.moveTo(-8, i * 32 + 40); g.lineTo(72, i * 32 - 8); g.stroke(); g.strokeStyle = '#c4ad7c'; g.lineWidth = 5; g.beginPath(); g.moveTo(-8, i * 32 + 27); g.lineTo(72, i * 32 - 21); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const geo = this.geo = new THREE.BufferGeometry(), v = n * (sides + 1), idx = [];
    for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v * s), s).setUsage(THREE.DynamicDrawUsage));
    for (let i = 1; i < n; i++) for (let k = 0; k < sides; k++) { const a = i * (sides + 1) + k, b = a - sides - 1; idx.push(b, b + 1, a, b + 1, a + 1, a); } geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  lay(points) {
    const c = new THREE.CatmullRomCurve3(points, false, 'centripetal'), { n, r, sides, geo } = this, p = geo.attributes.position, m = geo.attributes.normal, w = geo.attributes.uv, a = V(), b = V(), d = V(), u = V(0.3, 0.9, 0.2), v = V(), q = V(); let far = 0;
    for (let i = 0; i < n; i++) {
      c.getPoint(i / (n - 1), a); c.getTangent(i / (n - 1), d); if (i) far += a.distanceTo(b); b.copy(a); u.addScaledVector(d, -u.dot(d)).normalize(); v.crossVectors(d, u);
      for (let k = 0; k <= sides; k++) { const f = (k / sides) * Math.PI * 2, j = i * (sides + 1) + k; q.copy(u).multiplyScalar(Math.cos(f)).addScaledVector(v, Math.sin(f)); m.setXYZ(j, q.x, q.y, q.z); p.setXYZ(j, a.x + q.x * r, a.y + q.y * r, a.z + q.z * r); w.setXY(j, k / sides, far * 9); }
    }
    p.needsUpdate = m.needsUpdate = w.needsUpdate = true;
  }
}
// A rope of this length between two points: straight when they are far apart, hanging when they are not, and never through the floor.
export function hang(a, b, length, n = 9, floor = 0.02) {
  const d = a.distanceTo(b), sag = Math.sqrt(Math.max(0, 0.375 * d * (length - d))); return Array.from({ length: n }, (_, i) => { const k = i / (n - 1), p = V().lerpVectors(a, b, k); p.y = Math.max(Math.min(p.y, floor), p.y - 4 * sag * k * (1 - k)); return p; });
}

// The turns of rope round both wrists.
export function binding(mat) { const g = new THREE.Group(); for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.0135, 8, 26).scale(1, 0.62, 1), mat); o.position.z = (i - 2) * 0.023; o.rotation.set((i % 2 ? 1 : -1) * 0.13, 0, i); o.castShadow = o.receiveShadow = true; g.add(o); } return g; }

export class Lantern {
  constructor() {
    const g = this.group = new THREE.Group(), tin = new THREE.MeshStandardMaterial({ color: 0x3b3a34, metalness: 0.5, roughness: 0.5 }); this.glass = new THREE.MeshBasicMaterial({ color: 0xffb35a }); const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; g.add(o); return o; };
    add(new THREE.CylinderGeometry(0.056, 0.064, 0.05, 20), tin, -0.235); add(new THREE.CylinderGeometry(0.041, 0.047, 0.115, 20), this.glass, -0.153); add(new THREE.CylinderGeometry(0.02, 0.055, 0.045, 20), tin, -0.075); add(new THREE.CylinderGeometry(0.017, 0.017, 0.03, 12), tin, -0.045); add(new THREE.TorusGeometry(0.068, 0.0045, 6, 28, Math.PI), tin, -0.07);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, o = add(new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 6), tin, -0.152); o.position.x = Math.cos(a) * 0.052; o.position.z = Math.sin(a) * 0.052; }
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softGlowTexture(), color: 0xffa850, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); this.halo.position.y = -0.15; this.halo.scale.setScalar(0.75); g.add(this.halo);
  }
  set power(k) { this.glass.color.setRGB(3.2 * k, 1.7 * k, 0.62 * k); this.halo.material.opacity = 0.55 * k; }
}
