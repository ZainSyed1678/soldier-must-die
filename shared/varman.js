// Varman. Stands at the end of a blind corridor, dances to his own song and is good to whoever finds him.
import { TICK, HP, SEE, CELL, GUNS, VARMAN } from './constants.js';
import { clear, dropBox, varmanAt, varmanBox } from './maze.js';

const r2 = (v) => Math.round(v * 100) / 100;

export class Varman {
  constructor(match) { this.m = match; this.moved = 0; this.stand(match.maze.varman); }

  stand(cell) {
    Object.assign(this, varmanAt(this.m.maze, cell), { here: true, found: false, goAt: 0 });
    this.met = new Set();                           // who has been to see him here
    this.box = varmanBox(this.m.maze, this);
  }

  // Nobody has found him, and it is getting late: he turns it up until the whole maze can hear.
  get loud() { return this.here && !this.found && this.m.t >= VARMAN.loud * this.m.mode.time; }

  with(b) { return this.here && Math.hypot(b.x - this.x, b.z - this.z) < VARMAN.space && clear(this.m.maze, b.x, b.z, this.x, this.z); }

  tick() {
    const { m } = this;
    if (!this.here) return;
    for (const p of m.living()) {
      p.safe = this.with(p.body);
      if (!p.safe) continue;
      if (!this.met.has(p.id)) this.meet(p);
      p.hp = Math.min(HP, p.hp + VARMAN.heal * TICK);
    }
    if (this.loud && !this.told) { this.told = true; m.emit({ e: 'varman', k: 'loud', x: r2(this.x), z: r2(this.z) }); }
    if (this.goAt && m.t >= this.goAt) this.leave();
  }

  meet(p) {                                         // a magazine each, and the first to find him gives him away to everyone
    const { m } = this, first = !this.found, at = { x: r2(this.x), z: r2(this.z) };
    this.met.add(p.id); this.found = true;
    if (!p.body.inf) p.body.r0 += GUNS[0].mag;
    m.emit({ e: 'varman', k: 'met', id: p.id, first: first ? 1 : 0, ...at });
    if (this.met.size !== VARMAN.visits) return;
    this.goAt = m.t + VARMAN.stay;
    m.emit({ e: 'varman', k: 'going', ...at });
  }

  leave() {
    const { m } = this, { maze } = m, at = { x: r2(this.x), z: r2(this.z) }, from = this.cell;
    dropBox(maze, this.box);
    this.here = false; this.told = false;
    for (const p of m.players) p.safe = false;
    // Another dead end, some way off, with nobody and nothing in it.
    const lying = m.items.filter((i) => i && !i.gone).map((i) => maze.cellOf(i.x, i.z)), far = (o, s) => Math.hypot(o.x - s.x, o.z - s.z);
    const ends = maze.floor.filter((c) => [7, 11, 13, 14].includes(maze.walls[c]) && maze.crow(c, from) > 4 && c !== maze.exit.cell && !maze.mirrors.some((q) => q.cell === c)
      && !lying.includes(c) && m.living().every((p) => far(p.body, maze.centerOf(c)) > SEE / 2) && m.beasts().every((o) => far(o, maze.centerOf(c)) > CELL * 1.5));
    const again = ends.length > 0 && m.rand() < VARMAN.moves;
    if (again) { this.moved++; this.stand(m.rand.pick(ends)); }
    m.emit({ e: 'varman', k: again ? 'moved' : 'gone', ...at });
  }

  // What someone at b is told of him: all of it once he is on the map, or else only what they can hear.
  tell(b, all) {
    if (!this.here || !(all || this.found || this.loud || Math.hypot(b.x - this.x, b.z - this.z) < VARMAN.hear + CELL * 2)) return null;
    return [r2(this.x), r2(this.z), r2(this.yaw), (this.found ? 1 : 0) | (this.loud ? 2 : 0), this.goAt ? r2(Math.max(0, this.goAt - this.m.t)) : 0];
  }
}
