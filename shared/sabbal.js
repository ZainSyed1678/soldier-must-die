// A sabbal in the air: from somebody's hand to a wall, the floor, or whatever was coming at them.
import { TICK, EYE, SABBAL, K_SABBAL } from './constants.js';
import { rayWalls, collide } from './maze.js';

const G = 9.8, tmp = { x: 0, z: 0 };

export class Thrown {
  constructor(match, p, i) {
    this.m = match; this.i = i; this.by = p.id;
    const b = p.body, up = Math.min(SABBAL.up, b.p), k = Math.cos(up) * SABBAL.speed;
    this.dx = -Math.sin(b.y); this.dz = -Math.cos(b.y);           // which way it goes, seen from above
    this.x = b.x; this.y = EYE - 0.12; this.z = b.z;
    this.vx = this.dx * k; this.vy = Math.sin(up) * SABBAL.speed; this.vz = this.dz * k;
  }

  // One tick. True once it has landed.
  tick() {
    const { m } = this, d = Math.hypot(this.vx, this.vy, this.vz), step = d * TICK;
    const wall = rayWalls(m.maze, this.x, this.y, this.z, this.vx / d, this.vy / d, this.vz / d, step + 0.1);
    const go = Math.min(1, wall / step), x = this.x + this.vx * TICK * go, y = this.y + this.vy * TICK * go, z = this.z + this.vz * TICK * go;
    for (const o of m.beasts()) {
      const k = Math.max(0, Math.min(1, ((o.x - this.x) * (x - this.x) + (o.z - this.z) * (z - this.z)) / (step * step)));
      if (y > 2.2 || Math.hypot(this.x + (x - this.x) * k - o.x, this.z + (z - this.z) * k - o.z) > 0.42 + SABBAL.size) continue;
      o.shove(this.dx, this.dz);
      m.emit({ e: 'shove', x: o.x, z: o.z, by: this.by }, { x: o.x, z: o.z, r: 22 });
      m.emit({ e: 'hit', m: 1, h: 1 }, { ids: [this.by] });
      const on = Math.min(1.8, rayWalls(m.maze, o.x, 1, o.z, this.dx, 0, this.dz, 4) - 0.3);     // falls a little further on
      return this.land(o.x + this.dx * on, o.z + this.dz * on);
    }
    this.x = x; this.y = y; this.z = z; this.vy -= G * TICK;
    return wall < Infinity || y < 0.05 ? this.land(x, z) : false;
  }

  land(x, z) {
    const { m } = this, { size } = m.maze, lim = (v) => Math.min(size - 0.5, Math.max(0.5, v));
    collide(m.maze, lim(x), lim(z), 0.3, tmp);
    m.layDown(this.i, K_SABBAL, tmp.x, tmp.z, Math.atan2(-this.dx, -this.dz) + m.rand.range(-0.7, 0.7));
    m.monster.noise(tmp.x, tmp.z, SABBAL.noise);
    return true;
  }
}
