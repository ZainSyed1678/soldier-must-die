// Hod. A beast that keeps to itself until the dead tell it where to go.
// After a call it knows where its prey is for a while; after that it hunts what it can see.
import { TICK, HOD, SEE } from './constants.js';
import { clear, distField } from './maze.js';
import { Mover } from './monster.js';

const TURN = 9;                                     // corners do not slow it down much

export class Hod extends Mover {
  constructor(match) {
    super(match);
    this.state = 'away';
    this.prey = -1;                                 // who it is after
    this.marked = -1; this.track = 0;               // who it was told about, and for how much longer it knows
    this.boost = 0;
    this.legs = 0;                                  // bullets in the legs since it last sat down
  }

  // Five in the legs and it sits down. When it gets up it goes for whoever it was after, or for whoever shot it.
  hit(dmg, leg, by) {
    super.hit(dmg);
    if (!leg || ['rise', 'eat', 'sit', 'reel'].includes(this.state) || ++this.legs < HOD.legs) return;
    this.legs = 0;
    const { m } = this, q = m.players[this.prey];
    this.prey = q && q.alive && !q.out ? q.id : by;
    this.state = 'sit';
    this.timer = HOD.sit;
    m.emit({ e: 'sit', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 20 });
  }

  reel() { this.state = 'reel'; this.goal ||= { x: this.x, z: this.z }; }

  call(p, by) {
    const first = !this.awake;
    if (first) { this.appear([p], 8); this.state = 'rise'; this.timer = HOD.rise; }
    this.marked = p.id; this.track = HOD.track; this.boost = HOD.boostFor; this.path = null;
    this.m.emit({ e: 'hod', x: this.x, z: this.z, to: p.id, by, first: first ? 1 : 0 });
  }

  // The siren brings it in, called or not.
  lure(x, z) {
    if (!this.awake) { this.appear(this.m.living(), 9); this.state = 'rise'; this.timer = HOD.rise; this.m.emit({ e: 'hod', x: this.x, z: this.z, to: -1, by: -1, first: 1 }); }
    this.lured = { x, z };
    if (this.state === 'roam') this.roam();
  }

  // The one it was sent after, or else the nearest living thing it can see.
  look() {
    const { m } = this, q = m.players[this.marked];
    if (this.track > 0 && q && q.alive && !q.out && !q.safe) return q;
    let best = null, near = SEE;
    for (const p of m.prey()) {
      const d = this.to(p.body);
      if (d < near && clear(m.maze, this.x, this.z, p.body.x, p.body.z)) { near = d; best = p; }
    }
    return best;
  }

  tick() {
    if (!this.awake) return;
    const { m } = this;
    this.speed = 0;
    this.timer -= TICK;
    this.slow = Math.max(0, this.slow - TICK);
    if (this.shoved()) return;
    if (this.state === 'reel') this.state = 'hunt';   // straight back to where it was going
    if (this.state === 'rise' || this.state === 'eat') {
      if (this.timer <= 0) this.roam();
      return;
    }
    if (this.state === 'sit') {
      if (this.timer > 0) return;
      if (this.track <= 0) { this.marked = this.prey; this.track = HOD.track / 3; }   // it did not forget
      this.state = 'hunt'; this.path = null; this.goal ||= { x: this.x, z: this.z };
      return;
    }
    this.track = Math.max(0, this.track - TICK);
    if (this.state === 'recover') {
      if (this.timer <= 0) this.state = 'hunt';
      return;
    }
    if (this.state === 'windup') {                  // still coming at you while the arm goes up
      const b = m.players[this.prey].body;
      if (this.to(b) > 0.9) this.go(b.x, b.z, HOD.speed, TURN); else this.turn(b.x, b.z, TURN);
      if (this.timer <= 0) this.strike();
      return;
    }

    const p = this.look();
    if (!p && this.state === 'hunt' && m.players[this.prey]?.safe) { this.track = this.boost = 0; this.roam(); }      // not while they are with Varman
    if (p) {
      if (this.state !== 'hunt' || this.prey !== p.id) this.path = null;
      this.state = 'hunt'; this.prey = p.id; this.goal = { x: p.body.x, z: p.body.z };
      if (this.to(p.body) < HOD.reach && clear(m.maze, this.x, this.z, p.body.x, p.body.z)) {
        this.state = 'windup';
        this.timer = HOD.windup;
        m.emit({ e: 'raise', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 13 });
        return;
      }
      const v = this.boost > 0 ? HOD.boost : HOD.speed;
      this.boost = Math.max(0, this.boost - TICK);
      if (!this.go(this.goal.x, this.goal.z, v, TURN)) this.roam();
    } else if (this.state === 'hunt') {             // lost them: look where they were last
      if (this.to(this.goal) < 0.6 || !this.go(this.goal.x, this.goal.z, HOD.speed, TURN)) this.roam();
    } else if (this.to(this.goal) < 0.6 || this.timer <= 0 || !this.go(this.goal.x, this.goal.z, HOD.roam, 4)) this.roam();
  }

  roam() {
    if (this.lured) { this.goal = this.lured; this.lured = null; this.state = 'hunt'; this.prey = -1; this.path = null; return; }
    const { m } = this, mine = distField(m.maze, m.maze.cellOf(this.x, this.z)), far = [];
    for (const c of m.maze.floor) if (mine[c] >= 4 && mine[c] <= 12) far.push(c);
    this.state = 'roam'; this.prey = -1; this.path = null;
    this.goal = m.maze.centerOf(far[Math.floor(m.rand() * far.length)]);
    this.timer = 16;
  }

  strike() {
    const { m } = this, p = m.players[this.prey];
    const hit = p.alive && !p.out && !p.safe && this.to(p.body) < HOD.hitReach && clear(m.maze, this.x, this.z, p.body.x, p.body.z);
    m.emit({ e: 'claw', x: this.x, z: this.z, hit: hit ? 1 : 0 }, { x: this.x, z: this.z, r: 15 });
    this.state = 'recover';
    this.timer = HOD.recover;
    if (!hit) return;
    m.hurt(p, HOD.damage, this.x, this.z);
    if (p.hp > 0) return;
    this.state = 'eat'; this.timer = HOD.eat; this.track = 0;
    this.x += (p.body.x - this.x) * 0.4; this.z += (p.body.z - this.z) * 0.4;
    m.kill(p, null, 'hod');
  }
}
