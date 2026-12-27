// Maze layout, collision, raycasts and path distances. Pure data, no rendering.
import { N, CELL, WALL_T, WALL_H, SIZE, RIFLES } from './constants.js';

export function rng(seed) {                       // mulberry32
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (n) => Math.floor(f() * n);
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

// Directions: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x). Wall bit = 1 << dir.
export const DX = [0, 1, 0, -1];
export const DZ = [-1, 0, 1, 0];
export const cellIdx = (cx, cz) => cz * N + cx;
export const cellOf = (x, z) => {
  const cx = Math.min(N - 1, Math.max(0, Math.floor(x / CELL)));
  const cz = Math.min(N - 1, Math.max(0, Math.floor(z / CELL)));
  return cz * N + cx;
};
export const centerOf = (c) => ({ x: ((c % N) + 0.5) * CELL, z: (Math.floor(c / N) + 0.5) * CELL });
export const neighbor = (c, d) => {
  const cx = (c % N) + DX[d], cz = Math.floor(c / N) + DZ[d];
  return cx < 0 || cz < 0 || cx >= N || cz >= N ? -1 : cz * N + cx;
};

export function makeMaze(seed) {
  const r = rng(seed);
  const walls = new Uint8Array(N * N).fill(15);
  const open = (c, d) => {
    walls[c] &= ~(1 << d);
    const n = neighbor(c, d);
    if (n >= 0) walls[n] &= ~(1 << ((d + 2) % 4));
  };

  // Depth-first carve that likes to keep going straight: long corridors, like the reference maze.
  const seen = new Uint8Array(N * N);
  const stack = [{ c: r.int(N * N), d: -1 }];
  seen[stack[0].c] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const opts = [0, 1, 2, 3].filter((d) => { const n = neighbor(cur.c, d); return n >= 0 && !seen[n]; });
    if (!opts.length) { stack.pop(); continue; }
    const d = opts.includes(cur.d) && r() < 0.62 ? cur.d : r.pick(opts);
    const n = neighbor(cur.c, d);
    open(cur.c, d);
    seen[n] = 1;
    stack.push({ c: n, d });
  }

  // Loops: most dead ends get a second way out, so a chase is rarely a death sentence.
  const wallCount = (c) => { let k = 0; for (let d = 0; d < 4; d++) k += (walls[c] >> d) & 1; return k; };
  for (let c = 0; c < N * N; c++) {
    if (wallCount(c) < 3 || r() > 0.78) continue;
    const opts = [0, 1, 2, 3].filter((d) => (walls[c] >> d) & 1 && neighbor(c, d) >= 0);
    if (opts.length) open(c, r.pick(opts));
  }
  for (let i = 0; i < Math.round(N * N * 0.05); i++) {
    const c = r.int(N * N), d = r.int(4);
    if (neighbor(c, d) >= 0) open(c, d);
  }

  // One gap in the outer wall, never on a corner cell.
  const side = r.int(4), along = 1 + r.int(N - 2);
  const ex = side === 1 ? N - 1 : side === 3 ? 0 : along;
  const ez = side === 0 ? 0 : side === 2 ? N - 1 : along;
  const exitCell = cellIdx(ex, ez);
  walls[exitCell] &= ~(1 << side);
  const ec = centerOf(exitCell);
  const exit = { cell: exitCell, dir: side, x: ec.x + DX[side] * CELL / 2, z: ec.z + DZ[side] * CELL / 2 };

  const m = { seed, walls, exit };
  buildBoxes(m);

  // Spawns: far from the exit, far from each other.
  const fromExit = distField(m, exitCell);
  const far = Math.max(...fromExit);
  const cells = [...Array(N * N).keys()];
  const spawns = [];
  const pool = cells.filter((c) => fromExit[c] >= far * 0.3);
  spawns.push(r.pick(pool));
  while (spawns.length < 5) {
    let best = -1, bestScore = -1;
    for (const c of pool) {
      let near = Infinity;
      for (const s of spawns) near = Math.min(near, crow(c, s));
      const score = near + r() * 1.5;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    spawns.push(best);
  }
  for (let i = spawns.length - 1; i > 0; i--) { const j = r.int(i + 1); [spawns[i], spawns[j]] = [spawns[j], spawns[i]]; }
  m.spawns = spawns;

  // The rifle: a real walk away from every spawn.
  const spawnFields = spawns.map((s) => distField(m, s));
  const items = [];
  while (items.length < RIFLES) {
    let best = -1, bestScore = -Infinity;
    for (const c of cells) {
      if (c === exitCell || items.includes(c)) continue;
      const sd = Math.min(...spawnFields.map((f) => f[c]));
      if (sd < 3) continue;
      let near = 9;
      for (const o of items) near = Math.min(near, crow(c, o));
      const score = Math.min(near, 6) * 1.4 - Math.abs(sd - 6) * 0.5 + r() * 4;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    items.push(best);
  }
  m.items = items.map((c) => {
    const p = centerOf(c);
    return { x: p.x + r.range(-0.4, 0.4), z: p.z + r.range(-0.4, 0.4), rot: r() * Math.PI * 2 };
  });
  return m;
}

const crow = (a, b) => Math.hypot((a % N) - (b % N), Math.floor(a / N) - Math.floor(b / N));

// Merge straight runs of wall into long boxes [x0, z0, x1, z1].
export function buildBoxes(m) {
  m.boxes = []; m.near = [];
  const h = WALL_T / 2;
  const has = (c, d) => c >= 0 && (m.walls[c] >> d) & 1;
  for (let k = 0; k <= N; k++) {
    let start = -1;
    for (let i = 0; i <= N; i++) {                // walls along x at z = k * CELL
      const w = i < N && (k < N ? has(cellIdx(i, k), 0) : has(cellIdx(i, N - 1), 2));
      if (w && start < 0) start = i;
      if (!w && start >= 0) { m.boxes.push([start * CELL - h, k * CELL - h, i * CELL + h, k * CELL + h]); start = -1; }
    }
    start = -1;
    for (let i = 0; i <= N; i++) {                // walls along z at x = k * CELL
      const w = i < N && (k < N ? has(cellIdx(k, i), 3) : has(cellIdx(N - 1, i), 1));
      if (w && start < 0) start = i;
      if (!w && start >= 0) { m.boxes.push([k * CELL - h, start * CELL - h, k * CELL + h, i * CELL + h]); start = -1; }
    }
  }
  for (let c = 0; c < N * N; c++) {
    const x0 = (c % N) * CELL - 1.2, z0 = Math.floor(c / N) * CELL - 1.2;
    const x1 = x0 + CELL + 2.4, z1 = z0 + CELL + 2.4;
    m.near.push(m.boxes.filter((b) => b[0] < x1 && b[2] > x0 && b[1] < z1 && b[3] > z0));
  }
}

// Push a circle out of nearby walls. Returns the corrected position in `out`.
export function collide(m, x, z, r, out) {
  const boxes = m.near[cellOf(x, z)];
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const px = x < b[0] ? b[0] : x > b[2] ? b[2] : x;
      const pz = z < b[1] ? b[1] : z > b[3] ? b[3] : z;
      const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2), k = (r - d) / d;
        x += dx * k; z += dz * k;
      } else {                                    // centre is inside the wall: leave by the shortest side
        const l = x - b[0], rr = b[2] - x, t = z - b[1], bt = b[3] - z, mn = Math.min(l, rr, t, bt);
        if (mn === l) x = b[0] - r; else if (mn === rr) x = b[2] + r;
        else if (mn === t) z = b[1] - r; else z = b[3] + r;
      }
    }
  }
  out.x = x; out.z = z;
  return out;
}

// Distance to the first wall along a 3D ray, or Infinity.
export function rayWalls(m, ox, oy, oz, dx, dy, dz, max = 100, pad = 0) {
  let best = max;
  const ix = 1 / (dx || 1e-12), iz = 1 / (dz || 1e-12), iy = 1 / (dy || 1e-12);
  for (const b of m.boxes) {
    let t0 = (b[0] - pad - ox) * ix, t1 = (b[2] + pad - ox) * ix;
    if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
    let u0 = (b[1] - pad - oz) * iz, u1 = (b[3] + pad - oz) * iz;
    if (u0 > u1) { const s = u0; u0 = u1; u1 = s; }
    let v0 = (0 - oy) * iy, v1 = (WALL_H - oy) * iy;
    if (v0 > v1) { const s = v0; v0 = v1; v1 = s; }
    const near = Math.max(t0, u0, v0), far = Math.min(t1, u1, v1);
    if (near <= far && far > 0 && near < best) best = Math.max(near, 0);
  }
  return best < max ? best : Infinity;
}

// Clear line between two floor points. `pad` widens the walls, for bodies rather than eyes.
export function clear(m, ax, az, bx, bz, pad = 0) {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
  if (d < 1e-6) return true;
  return rayWalls(m, ax, 1, az, dx / d, 0, dz / d, d, pad) === Infinity;
}

export function wallsBetween(m, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  let k = 0;
  for (const b of m.boxes) {
    let t0 = (b[0] - ax) / (dx || 1e-12), t1 = (b[2] - ax) / (dx || 1e-12);
    if (t0 > t1) [t0, t1] = [t1, t0];
    let u0 = (b[1] - az) / (dz || 1e-12), u1 = (b[3] - az) / (dz || 1e-12);
    if (u0 > u1) [u0, u1] = [u1, u0];
    if (Math.max(t0, u0, 0) <= Math.min(t1, u1, 1)) k++;
  }
  return k;
}

// Steps from every cell to `from`, walking through openings.
export function distField(m, from) {
  const d = new Int16Array(N * N).fill(-1);
  const q = [from];
  d[from] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    for (let k = 0; k < 4; k++) {
      if ((m.walls[c] >> k) & 1) continue;
      const n = neighbor(c, k);
      if (n >= 0 && d[n] < 0) { d[n] = d[c] + 1; q.push(n); }
    }
  }
  return d;
}

// Shortest cell path. `walls` can be a player's partial knowledge instead of the truth.
export function findPath(walls, from, to) {
  if (from === to) return [to];
  const prev = new Int16Array(N * N).fill(-1);
  const q = [to];
  prev[to] = to;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    for (let k = 0; k < 4; k++) {
      const n = neighbor(c, k);
      if (n < 0 || prev[n] >= 0 || (walls[c] >> k) & 1 || (walls[n] >> ((k + 2) % 4)) & 1) continue;
      prev[n] = c;
      if (n === from) {
        const path = [];
        for (let p = from; p !== to;) { p = prev[p]; path.push(p); }
        return path;
      }
      q.push(n);
    }
  }
  return null;
}

export const outside = (x, z, by = 0) => x < -by || z < -by || x > SIZE + by || z > SIZE + by;
