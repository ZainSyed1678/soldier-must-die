// Turns a list of blobs and capsules into a smooth, rigged, vertex-painted mesh.
// Every character and hand in the game is modelled this way, so there are no model files.
import * as THREE from 'three';

export const cap = (bone, a, b, ra, rb = ra, mat = 0, k = 0.03) => ({ t: 0, bone, a, b, ra, rb, mat, k });
export const ell = (bone, c, r, mat = 0, k = 0.03) => ({ t: 1, bone, c, r, mat, k });
export const box = (bone, c, h, round = 0.02, mat = 0, k = 0.015) => ({ t: 2, bone, c, h, round, mat, k });
export const cut = (p) => ({ ...p, sub: true });
// How deep inside an ellipsoid: under 1 is inside. For painting the walls of something cut out, where every shape around it is nearer.
export const within = (c, r, x, y, z) => Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]);

function dist(p, x, y, z) {
  if (p.t === 0) {
    const [ax, ay, az] = p.a, bx = p.b[0] - ax, by = p.b[1] - ay, bz = p.b[2] - az;
    const px = x - ax, py = y - ay, pz = z - az;
    let h = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz);
    h = h < 0 ? 0 : h > 1 ? 1 : h;
    return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (p.ra + (p.rb - p.ra) * h);
  }
  if (p.t === 1) {
    const px = x - p.c[0], py = y - p.c[1], pz = z - p.c[2], [a, b, c] = p.r;
    const k0 = Math.hypot(px / a, py / b, pz / c);
    if (k0 < 1e-6) return -Math.min(a, b, c);
    const k1 = Math.hypot(px / (a * a), py / (b * b), pz / (c * c));
    return (k0 * (k0 - 1)) / k1;
  }
  const qx = Math.abs(x - p.c[0]) - p.h[0] + p.round, qy = Math.abs(y - p.c[1]) - p.h[1] + p.round, qz = Math.abs(z - p.c[2]) - p.h[2] + p.round;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - p.round;
}

function field(prims, x, y, z) {
  let d = 10;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    let e = dist(p, x, y, z);
    if (p.sub) {
      e = -e;
      const h = Math.max(p.k - Math.abs(d - e), 0) / p.k;
      d = Math.max(d, e) + h * h * p.k * 0.25;
    } else {
      const h = Math.max(p.k - Math.abs(d - e), 0) / p.k;
      d = Math.min(d, e) - h * h * p.k * 0.25;
    }
  }
  return d;
}

// paint(x, y, z, mat, normal, out) writes linear rgb into out[0..2].
// bump(x, y, z, mat) is a small height used only to tilt normals: folds, wrinkles, stitching.
export function sculpt({ prims, min, max, res, paint, bump, bones }) {
  const nx = Math.ceil((max[0] - min[0]) / res) + 1, ny = Math.ceil((max[1] - min[1]) / res) + 1, nz = Math.ceil((max[2] - min[2]) / res) + 1;
  const val = new Float32Array(nx * ny * nz).fill(1);
  const B = 6, rad = B * res * 0.9, bw = Math.ceil(nx / B), bh = Math.ceil(ny / B), local = [];
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const cx = min[0] + (bx + B / 2) * res, cy = min[1] + (by + B / 2) * res, cz = min[2] + (bz + B / 2) * res;
    const c = field(prims, cx, cy, cz);
    // only the shapes that can reach this block matter inside it
    const few = prims.filter((p) => dist(p, cx, cy, cz) < rad * 2.4 + p.k * 2);
    local[(bz / B * bh + by / B) * bw + bx / B] = few;
    const skip = c > rad * 1.6 ? 1 : c < -rad * 1.6 ? -1 : 0;
    for (let z = bz; z < Math.min(nz, bz + B); z++) for (let y = by; y < Math.min(ny, by + B); y++) for (let x = bx; x < Math.min(nx, bx + B); x++) {
      val[(z * ny + y) * nx + x] = skip || field(few, min[0] + x * res, min[1] + y * res, min[2] + z * res);
    }
  }

  const pos = [], idx = [], at = new Int32Array(nx * ny * nz).fill(-1);
  const I = (x, y, z) => (z * ny + y) * nx + x;
  const corner = new Float32Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let mask = 0;
    for (let i = 0; i < 8; i++) {
      const v = val[I(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))];
      corner[i] = v;
      if (v < 0) mask |= 1 << i;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let i = 0; i < 8; i++) for (let a = 0; a < 3; a++) {
      const j = i | (1 << a);
      if (j === i || ((mask >> i) & 1) === ((mask >> j) & 1)) continue;
      const t = corner[i] / (corner[i] - corner[j]);
      sx += (i & 1) + (a === 0 ? t : 0); sy += ((i >> 1) & 1) + (a === 1 ? t : 0); sz += (i >> 2) + (a === 2 ? t : 0);
      n++;
    }
    at[I(x, y, z)] = pos.length / 3;
    pos.push(min[0] + (x + sx / n) * res, min[1] + (y + sy / n) * res, min[2] + (z + sz / n) * res);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const v = val[I(x, y, z)] < 0;
    if (v !== val[I(x + 1, y, z)] < 0) quad(at[I(x, y - 1, z - 1)], at[I(x, y, z - 1)], at[I(x, y, z)], at[I(x, y - 1, z)], !v);
    if (v !== val[I(x, y + 1, z)] < 0) quad(at[I(x - 1, y, z - 1)], at[I(x - 1, y, z)], at[I(x, y, z)], at[I(x, y, z - 1)], !v);
    if (v !== val[I(x, y, z + 1)] < 0) quad(at[I(x - 1, y - 1, z)], at[I(x, y - 1, z)], at[I(x, y, z)], at[I(x - 1, y, z)], !v);
  }

  const count = pos.length / 3, nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const si = new Uint16Array(count * 4), sw = new Float32Array(count * 4);
  const nBones = bones || 1, near = new Float32Array(nBones), out = [0, 0, 0], N = [0, 0, 0], e = res * 0.6;
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cell = (v, a) => Math.floor((v - min[a]) / res / B);
    const few = local[(cell(z, 2) * bh + cell(y, 1)) * bw + cell(x, 0)];
    let gx = field(few, x + e, y, z) - field(few, x - e, y, z), gy = field(few, x, y + e, z) - field(few, x, y - e, z), gz = field(few, x, y, z + e) - field(few, x, y, z - e);
    let l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    near.fill(9);
    let bd = 9, mat = 0;
    for (const p of prims) {
      const d = p.sub ? Math.abs(dist(p, x, y, z)) + 0.0025 : dist(p, x, y, z);
      if (d < bd) { bd = d; mat = p.mat; }
      if (!p.sub && d < near[p.bone]) near[p.bone] = d;
    }
    if (bump) {
      const h = bump(x, y, z, mat), q = 0.004;
      gx -= (bump(x + q, y, z, mat) - h) / q; gy -= (bump(x, y + q, z, mat) - h) / q; gz -= (bump(x, y, z + q, mat) - h) / q;
      l = Math.hypot(gx, gy, gz) || 1;
      gx /= l; gy /= l; gz /= l;
    }
    N[0] = nor[i * 3] = gx; N[1] = nor[i * 3 + 1] = gy; N[2] = nor[i * 3 + 2] = gz;
    paint(x, y, z, mat, N, out);
    col[i * 3] = out[0]; col[i * 3 + 1] = out[1]; col[i * 3 + 2] = out[2];
    let total = 0;
    for (let k = 0; k < 4; k++) {
      let b = 0, best = 9;
      for (let j = 0; j < nBones; j++) if (near[j] < best) { best = near[j]; b = j; }
      const w = best >= 9 ? 0 : (0.02 / (Math.max(0, best) + 0.02)) ** 4;
      si[i * 4 + k] = w ? b : 0; sw[i * 4 + k] = w; total += w;
      near[b] = 9;
    }
    for (let k = 0; k < 4; k++) sw[i * 4 + k] /= total || 1;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (bones) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// Bent, tapering tubes in one mesh: claws, horns, teeth. Each is a list of [x, y, z, radius].
// paint(k, dir, out, which) gets how far along it is, 0..1, and which way that side faces.
export function tubes(list, sides, paint) {
  const pos = [], nor = [], col = [], idx = [], out = [0, 0, 0], u = new THREE.Vector3(), v = new THREE.Vector3(), t = new THREE.Vector3(), d = new THREE.Vector3();
  list.forEach((p, which) => {
    u.set(0.31, 0.17, 0.93);
    p.forEach((c, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], at = pos.length / 3;
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      u.addScaledVector(t, -u.dot(t)).normalize(); v.crossVectors(t, u);
      for (let k = 0; k < sides; k++) {
        const q = (k / sides) * Math.PI * 2;
        d.copy(u).multiplyScalar(Math.cos(q)).addScaledVector(v, Math.sin(q));
        pos.push(c[0] + d.x * c[3], c[1] + d.y * c[3], c[2] + d.z * c[3]); nor.push(d.x, d.y, d.z);
        paint(i / (p.length - 1), d, out, which); col.push(...out);
        if (i) { const n = (k + 1) % sides; idx.push(at + k - sides, at + n - sides, at + k, at + n - sides, at + n, at + k); }
      }
    });
  });
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
  g.setIndex(idx);
  return g;
}

// Bones whose rest rotation is identity. defs: [name, parentName, [worldX, worldY, worldZ]]
export function rig(defs) {
  const bones = {}, list = [];
  for (const [name, parent, p] of defs) {
    const b = new THREE.Bone();
    b.name = name;
    b.rest = new THREE.Vector3(...p);
    b.position.copy(b.rest);
    if (parent) { b.position.sub(bones[parent].rest); bones[parent].add(b); }
    b.home = b.position.clone();
    bones[name] = b; list.push(b);
  }
  return { bones, list, index: Object.fromEntries(defs.map(([n], i) => [n, i])) };
}

export function skinned(geometry, material, list) {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(list[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.frustumCulled = false;
  return mesh;
}

// --- posing helpers -----------------------------------------------------------------------------
const q1 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3();

// Rotate a bone so its rest direction points along a world direction.
export function aim(bone, rest, dirWorld) {
  bone.parent.getWorldQuaternion(q1).invert();
  v1.copy(dirWorld).applyQuaternion(q1).normalize();
  bone.quaternion.setFromUnitVectors(rest, v1);
  bone.updateWorldMatrix(false, false);
}

// Two-bone reach. limb: { up, lo, a, b, ra, rb } (bones, lengths, rest directions)
export function reach(limb, target, pole) {
  const s = v2.setFromMatrixPosition(limb.up.matrixWorld);
  const to = v3.copy(target).sub(s);
  const d = Math.min(limb.a + limb.b - 0.002, Math.max(Math.abs(limb.a - limb.b) + 0.01, to.length()));
  to.normalize();
  const x = (limb.a * limb.a - limb.b * limb.b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, limb.a * limb.a - x * x));
  const side = v4.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
  const el = v5.copy(to).multiplyScalar(x).addScaledVector(side, h);        // elbow, relative to shoulder
  const lower = to.multiplyScalar(d).sub(el).clone();
  aim(limb.up, limb.ra, el);
  aim(limb.lo, limb.rb, lower);
}

export function limb(up, lo, end) {
  const ra = end && lo.rest.clone().sub(up.rest), rb = end.rest.clone().sub(lo.rest);
  return { up, lo, a: ra.length(), b: rb.length(), ra: ra.normalize(), rb: rb.normalize() };
}

// --- cheap 3D noise for paint --------------------------------------------------------------------
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let fx = x - X, fy = y - Y, fz = z - Z;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), fx), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), fx), fy),
    L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), fx), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), fx), fy), fz);
}
export const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.15;
export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
