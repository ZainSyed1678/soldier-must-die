// Maze layout, collision, raycasts and path distances. Pure data, no rendering.
import { CELL, WALL_T, WALL_H, RIFLES, MIRRORS, MODES, LAYOUT, K_SABBAL, K_GROUT } from './constants.js';
import { PLANS } from './mazes.js';
import { LAYOUTS, roomsOf } from './layouts.js';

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

// Where the tiles of a maze `n` tiles wide are. Every maze carries its own, so nothing can measure one with another's size.
export function grid(n) {
  const size = n * CELL, line = (v) => Math.min(n - 1, Math.max(0, Math.floor(v / CELL)));
  return {
    n, size,
    cellIdx: (cx, cz) => cz * n + cx,
    cellOf: (x, z) => line(z) * n + line(x),
    centerOf: (c) => ({ x: ((c % n) + 0.5) * CELL, z: (Math.floor(c / n) + 0.5) * CELL }),
    neighbor: (c, d) => { const cx = (c % n) + DX[d], cz = Math.floor(c / n) + DZ[d]; return cx < 0 || cz < 0 || cx >= n || cz >= n ? -1 : cz * n + cx; },
    crow: (a, b) => Math.hypot((a % n) - (b % n), Math.floor(a / n) - Math.floor(b / n)),
    outside: (x, z, by = 0) => x < -by || z < -by || x > size + by || z > size + by,
  };
}

// One of the drawn mazes, with one of its gaps left open. Walls here are whole tiles.
function drawn(r) {
  const g = grid(MODES.small.n), { neighbor } = g;
  const solid = Uint8Array.from(r.pick(PLANS).join(''), (ch) => (ch === '#' ? 1 : 0));
  const rim = (c) => [0, 1, 2, 3].find((d) => neighbor(c, d) < 0);
  const gaps = [...solid.keys()].filter((c) => !solid[c] && rim(c) !== undefined), exitCell = r.pick(gaps), side = rim(exitCell);
  for (const c of gaps) if (c !== exitCell) solid[c] = 1;
  const walls = Uint8Array.from(solid, (s, c) => [0, 1, 2, 3].reduce((w, d) => (s || neighbor(c, d) < 0 || solid[neighbor(c, d)] ? w | (1 << d) : w), 0));
  walls[exitCell] &= ~(1 << side);
  return { g, walls, solid, exitCell, side };
}

// The bigger one: one of the layouts, or the one with that name. Its walls are thin.
export const bigger = (name, n = MODES.big.n) => (r) => { const g = grid(n), layout = name ?? r.pick(Object.keys(LAYOUTS)); return { g, layout, ...LAYOUTS[layout](r, g) }; };

// A new maze for every seed, with thin walls. Only the menu still walks past one of these.
export function carved(r) {
  const g = grid(MODES.small.n), { n: N, neighbor, cellIdx } = g;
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
  return { g, walls, solid: null, exitCell, side };
}

export function makeMaze(seed, mode = MODES.small, plan = mode.big ? bigger() : drawn, extraPlayers = 0) {
  const r = rng(seed), { g, walls, solid, exitCell, side, layout, yard = [] } = plan(r), { centerOf, crow } = g;
  const spawnCount = Math.max(mode.players, extraPlayers);
  const ec = centerOf(exitCell);
  const exit = { cell: exitCell, dir: side, x: ec.x + DX[side] * CELL / 2, z: ec.z + DZ[side] * CELL / 2 };

  const m = { ...g, seed, walls, solid, exit, layout, yard, rooms: solid ? [] : roomsOf(g, walls), gate: null };
  buildBoxes(m);
  shutGate(m);

  // Spawns: far from the exit and far from each other. In the bigger maze also away from the yard, where the rifle lies, and out
  // of sight of the dead ends, where the grout does.
  const middle = yard[yard.length >> 1], avoid = yard.length ? [[distField(m, middle), LAYOUT.quiet]] : [];
  if (yard.length) for (const c of walls.keys()) if ([7, 11, 13, 14].includes(walls[c])) avoid.push([distField(m, c), LAYOUT.unseen]);
  const fromExit = distField(m, exitCell);
  const far = Math.max(...fromExit);
  const cells = m.floor = [...walls.keys()].filter((c) => fromExit[c] >= 0);   // everywhere anyone can walk to
  const spawns = [];
  const pool = cells.filter((c) => fromExit[c] >= far * 0.3 && avoid.every(([f, least]) => f[c] >= least));
  spawns.push(r.pick(pool));
  while (spawns.length < spawnCount) {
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

  // The rifle: in the middle of the yard, or else a real walk away from every spawn.
  const spawnFields = spawns.map((s) => distField(m, s));
  const items = yard.length ? [middle] : [];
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

  // Mirrors hang on the end wall of blind corridors.
  const ends = cells.filter((c) => c !== exitCell && !spawns.includes(c) && [7, 11, 13, 14].includes(walls[c]));
  m.mirrors = [];
  while (m.mirrors.length < MIRRORS && ends.length) {
    const c = ends.splice(r.int(ends.length), 1)[0], dir = ([0, 1, 2, 3].find((d) => !((walls[c] >> d) & 1)) + 2) % 4, p = centerOf(c), to = (CELL - WALL_T) / 2;
    m.mirrors.push({ cell: c, dir, x: p.x + DX[dir] * to, z: p.z + DZ[dir] * to });
  }

  // Sabbals: spread out, and none where somebody starts. They follow the rifle in the list, marked with their kind.
  const bars = [];
  while (bars.length < mode.sabbals) {
    let best = -1, bestScore = -Infinity;
    for (const c of cells) {
      if (c === exitCell || items.includes(c) || m.mirrors.some((q) => q.cell === c) || Math.min(...spawnFields.map((f) => f[c])) < 4) continue;
      const score = Math.min(...bars.map((o) => crow(c, o)), 12) + r() * 6;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    bars.push(best);
    const p = centerOf(best);
    m.items.push({ x: p.x + r.range(-0.3, 0.3), z: p.z + r.range(-0.3, 0.3), rot: r() * Math.PI * 2, k: K_SABBAL });
  }

  // Varman dances in a dead end. If the mirrors have taken them all, one of them makes room for him.
  const spawnFar = (c) => Math.min(...spawnFields.map((f) => f[c])), far1 = mode.big ? 5 : 3;
  if (!ends.length && m.mirrors.length > 1) ends.push(m.mirrors.pop().cell);
  const quiet = ends.filter((c) => spawnFar(c) >= far1 && fromExit[c] >= far1);
  m.varman = quiet.length ? r.pick(quiet) : ends.length ? r.pick(ends) : r.pick(cells.filter((c) => c !== exitCell && !spawns.includes(c)));

  // Grout: at the ends of blind corridors too, or wherever there is room once those run out.
  const grout = [], taken = (c) => c === exitCell || c === m.varman || grout.includes(c) || spawns.includes(c) || items.includes(c) || bars.includes(c) || m.mirrors.some((q) => q.cell === c);
  while (grout.length < mode.grout) {
    let best = -1, bestScore = -Infinity;
    for (const c of cells) {
      if (taken(c)) continue;
      const short = Math.max(0, far1 - spawnFar(c)) + Math.max(0, far1 + 1 - fromExit[c]);    // too close to a start or to the gate
      const score = Math.min(...grout.map((o) => crow(c, o)), mode.big ? 9 : 5) + r() * 5 + (ends.includes(c) ? 20 : 0) - short * 6;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    grout.push(best);
    const p = centerOf(best);
    m.items.push({ x: p.x + r.range(-0.3, 0.3), z: p.z + r.range(-0.3, 0.3), rot: r() * Math.PI * 2, k: K_GROUT });
  }
  return m;
}

// Things in the way that are not walls. `near` is what bodies bump into, `boxes` what stops a look or a bullet.
export function addBox(m, box, solid = true) {
  const { n: N } = m;
  if (solid) m.boxes.push(box);
  for (let c = 0; c < N * N; c++) {
    const x0 = (c % N) * CELL - 1.2, z0 = Math.floor(c / N) * CELL - 1.2;
    if (box[0] < x0 + CELL + 2.4 && box[2] > x0 && box[1] < z0 + CELL + 2.4 && box[3] > z0) m.near[c].push(box);
  }
  return box;
}
export function dropBox(m, box) {
  const out = (l) => { const i = l.indexOf(box); if (i >= 0) l.splice(i, 1); };
  out(m.boxes); m.near.forEach(out);
}
function shutGate(m) {
  const { x, z, dir } = m.exit, w = CELL / 2, h = 0.09;
  m.gate = addBox(m, DX[dir] ? [x - h, z - w, x + h, z + w] : [x - w, z - h, x + w, z + h]);
}
export function openGate(m) { if (m.gate) dropBox(m, m.gate); m.gate = null; }

// Where Varman stands in a tile: towards the end of the corridor, facing whoever comes in.
export function varmanAt(m, c) {
  const d = Math.max(0, [0, 1, 2, 3].findIndex((k) => !((m.walls[c] >> k) & 1))), p = m.centerOf(c);
  return { cell: c, x: p.x - DX[d] * 0.3, z: p.z - DZ[d] * 0.3, yaw: Math.atan2(-DX[d], -DZ[d]) };
}
// He is solid, but you can see and shoot past him.
export const varmanBox = (m, { x, z }) => addBox(m, [x - 0.16, z - 0.16, x + 0.16, z + 0.16], false);

// Merge straight runs of wall into long boxes [x0, z0, x1, z1].
export function buildBoxes(m) {
  const { n: N, cellIdx } = m;
  m.boxes = []; m.near = [];
  const h = WALL_T / 2;
  const has = (c, d) => c >= 0 && (m.walls[c] >> d) & 1;
  if (m.solid) {                                  // whole tiles: runs along x, then along z. They share the tile where they cross
    const S = (x, z) => x >= 0 && z >= 0 && x < N && z < N && m.solid[cellIdx(x, z)];
    for (let k = 0; k < N; k++) for (const along of [0, 1]) for (let i = 0, a = -1; i <= N; i++) {
      const w = along ? S(k, i) : S(i, k);
      if (w && a < 0) a = i;
      if (w || a < 0) continue;
      const alone = !along && !S(a, k - 1) && !S(a, k + 1);
      if (i - a > 1 || alone) m.boxes.push(along ? [k * CELL - h, a * CELL - h, (k + 1) * CELL + h, i * CELL + h] : [a * CELL - h, k * CELL - h, i * CELL + h, (k + 1) * CELL + h]);
      a = -1;
    }
  } else for (let k = 0; k <= N; k++) {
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
  const boxes = m.near[m.cellOf(x, z)];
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
  const d = new Int16Array(m.walls.length).fill(-1);
  const q = [from];
  d[from] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    for (let k = 0; k < 4; k++) {
      if ((m.walls[c] >> k) & 1) continue;
      const n = m.neighbor(c, k);
      if (n >= 0 && d[n] < 0) { d[n] = d[c] + 1; q.push(n); }
    }
  }
  return d;
}

// Shortest cell path. `m` can be a player's partial knowledge instead of the real maze.
export function findPath(m, from, to) {
  const { walls, neighbor } = m;
  if (from === to) return [to];
  const prev = new Int16Array(walls.length).fill(-1);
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
