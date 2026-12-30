// Jobbed. Sheets of paper that sweep the maze like the ghosts in Pac-Man: along the corridors, never stopping,
// never after anyone. Each takes the way nobody has swept for longest, so no two go round together.
import { TICK, JOBBED } from './constants.js';
import { clear, distField } from './maze.js';
import { Mover } from './monster.js';

export class Jobbed extends Mover {
  constructor(match) {
    super(match);
    const { m } = this, { floor, cellOf } = m.maze, near = [...m.players.map((p) => p.body), ...m.jobbed].map((o) => distField(m.maze, cellOf(o.x, o.z)));
    let best = -Infinity;
    for (const c of floor) {                        // starts well away from everyone, and from the other one
      const score = Math.min(...near.map((f) => f[c]), 14) + m.rand() * 3;
      if (score > best) { best = score; this.next = c; }
    }
    Object.assign(this, m.maze.centerOf(this.next));
    this.at = this.next;                            // the tile it came from, on its way to `next`
    this.awake = true;
    this.touched = new Map();                       // who, and when they can be touched again
  }

  // At the middle of a tile: where to now?
  choose() {
    const { m } = this, here = this.next, from = this.at;
    m.swept[here] = m.t;
    let best = -Infinity;
    for (let d = 0; d < 4; d++) {
      const c = m.maze.neighbor(here, d);
      if (c < 0 || (m.maze.walls[here] >> d) & 1) continue;
      let score = m.t - m.swept[c] + m.rand() * 6;
      if (c === from) score -= 1000;                // turns back only at a dead end ...
      if (m.jobbed.some((o) => o !== this && (o.at === c || o.next === c))) score -= 2000;    // ... or when the other one is coming
      if (m.varman.here && m.varman.cell === c) score -= 1500;                                 // and leaves Varman alone
      if (score > best) { best = score; this.next = c; }
    }
    this.at = here;
  }

  reel() {}

  tick() {
    const { m } = this, { centerOf, cellOf } = m.maze;
    this.slow = Math.max(0, this.slow - TICK);
    if (this.shoved()) { this.next = this.at = cellOf(this.x, this.z); return; }     // picks up its round from wherever that leaves it
    this.speed = JOBBED.speed * (this.slow > 0 ? 0.55 : 1);
    for (let left = this.speed * TICK; left > 1e-9;) {
      const to = centerOf(this.next), dx = to.x - this.x, dz = to.z - this.z, d = Math.hypot(dx, dz), go = Math.min(d, left);
      if (d > 1e-9) { this.x += (dx / d) * go; this.z += (dz / d) * go; this.yaw = Math.atan2(-dx, -dz); }
      left -= go;
      if (go === d) { this.choose(); if (this.next === this.at) break; }
    }
    for (const p of m.prey()) {
      const b = p.body;
      if (Math.hypot(b.x - this.x, b.z - this.z) > JOBBED.reach || m.t < (this.touched.get(p) ?? 0) || !clear(m.maze, this.x, this.z, b.x, b.z)) continue;
      this.touched.set(p, m.t + JOBBED.again);
      m.emit({ e: 'jobbed', x: this.x, z: this.z, to: p.id }, { x: this.x, z: this.z, r: 12 });
      m.hurt(p, JOBBED.damage, this.x, this.z);
      if (p.hp <= 0) m.kill(p, null, 'jobbed', false, this);
      if (m.over) return;
    }
  }
}

export const unswept = (m) => Float32Array.from(m.maze.walls, () => -m.rand() * 30);
