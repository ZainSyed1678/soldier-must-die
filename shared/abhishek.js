// Abhishek. Slow, fat, and never alone. It sees what is in front of it, hears whoever walks behind it, and comes to
// gunfire. A few bullets put it down, and sometimes it gets up again.
import { TICK, ABHISHEK as AB } from './constants.js';
import { clear, distField } from './maze.js';
import { Mover } from './monster.js';

export class Abhishek extends Mover {
  constructor(match, i) {
    super(match);
    const { m } = this, { maze } = m, near = m.players.map((p) => distField(maze, p.cell));
    let best = -Infinity, at = maze.floor[0];
    for (const c of maze.floor) {                   // not where anyone starts, and not all in one corner
      const d = Math.min(...near.map((f) => f[c]));
      if (d < 7) continue;
      const score = Math.min(12, ...m.abhisheks.map((o) => maze.crow(c, o.home))) + m.rand() * 5;
      if (score > best) { best = score; at = c; }
    }
    this.i = i; this.home = at;
    Object.assign(this, maze.centerOf(at));
    this.yaw = m.rand() * 6.28;
    this.awake = true;
    this.state = 'wander';
    this.prey = -1;
    this.upAt = 0;                                  // when it gets up again, if it does
    this.full = true;                               // still has the bullets it carries
    this.toughen();
  }

  toughen() { const [lo, hi] = AB.bullets; this.left = lo + Math.floor(this.m.rand() * (hi - lo + 1)); }
  // Bots aim at one the way they aim at a player.
  get alive() { return this.state !== 'dead'; }
  get body() { return this; }

  // True if that was the last one it could take.
  hit(dmg) {
    super.hit(dmg);
    if (--this.left > 0) return false;
    const { m } = this;
    this.state = 'dead'; this.push = 0; this.speed = 0;
    this.upAt = m.rand() < AB.wakes ? m.t + m.rand.range(...AB.wakeAfter) : 0;
    this.say('down');
    if (this.full) { this.full = false; m.spill(AB.drops, this.x, this.z); }
    return true;
  }

  say(k, more) { this.m.emit({ e: 'ab', k, i: this.i, x: Math.round(this.x * 100) / 100, z: Math.round(this.z * 100) / 100, ...more }, { x: this.x, z: this.z, r: 18 }); }

  noise(x, z, range = AB.hearShot) {
    if (!['wander', 'chase'].includes(this.state) || Math.hypot(x - this.x, z - this.z) > range) return;
    if (this.state === 'chase' && this.prey >= 0) return;
    this.state = 'chase'; this.prey = -1; this.goal = { x, z }; this.path = null; this.timer = 15;
  }

  look() {
    const { m } = this;
    let best = null, near = AB.see;
    for (const p of m.prey()) {
      const b = p.body, d = this.to(b);
      if (d >= near) continue;
      const ahead = (-Math.sin(this.yaw) * (b.x - this.x) - Math.cos(this.yaw) * (b.z - this.z)) / (d || 1);
      if (ahead < -0.1 && m.t - p.noisyAt > 0.3 && d > 0.9) continue;        // behind it, and making no sound
      if (clear(m.maze, this.x, this.z, b.x, b.z)) { near = d; best = p; }
    }
    return best;
  }

  tick() {
    const { m } = this;
    this.speed = 0;
    if (this.state === 'dead') {
      if (!this.upAt || m.t < this.upAt) return;
      this.upAt = 0; this.toughen();
      this.state = 'rise'; this.timer = AB.rise;
      this.say('rise');
      return;
    }
    this.timer -= TICK;
    this.slow = Math.max(0, this.slow - TICK);
    if (this.shoved()) return;
    if (this.state === 'reel') this.wander();
    if (this.state === 'rise') { if (this.timer <= 0) this.wander(); return; }
    if (this.state === 'windup') {
      const b = m.players[this.prey].body;
      this.turn(b.x, b.z, 3);
      if (this.timer <= 0) this.strike();
      return;
    }
    if (this.state === 'recover') { if (this.timer <= 0) { this.state = 'chase'; this.timer = 4; } return; }

    const p = this.look();
    if (p) {
      if (this.prey !== p.id) { this.path = null; this.say('spot'); }
      this.state = 'chase'; this.prey = p.id; this.goal = { x: p.body.x, z: p.body.z }; this.timer = 8;
      if (this.to(p.body) < AB.reach) { this.state = 'windup'; this.timer = AB.windup; this.say('raise'); return; }
      this.go(this.goal.x, this.goal.z, AB.chase, 3.2);
    } else if (this.state === 'chase') {            // to where it last saw them, or to the noise
      if (this.to(this.goal) < 0.7 || this.timer <= 0 || !this.go(this.goal.x, this.goal.z, AB.chase, 3.2)) this.wander();
    } else if (!this.goal || this.to(this.goal) < 0.7 || this.timer <= 0 || !this.go(this.goal.x, this.goal.z, AB.wander, 1.8)) this.wander();
  }

  wander() {
    const { m } = this, mine = distField(m.maze, m.maze.cellOf(this.x, this.z)), some = m.maze.floor.filter((c) => mine[c] >= 2 && mine[c] <= 9);
    this.state = 'wander'; this.prey = -1; this.path = null;
    this.goal = m.maze.centerOf(some[Math.floor(m.rand() * some.length)]);
    this.timer = 25;
  }

  strike() {
    const { m } = this, p = m.players[this.prey], hit = p.alive && !p.out && !p.safe && this.to(p.body) < AB.hitReach && clear(m.maze, this.x, this.z, p.body.x, p.body.z);
    this.say('swing', { hit: hit ? 1 : 0 });
    this.state = 'recover'; this.timer = AB.recover;
    if (!hit) return;
    m.hurt(p, AB.damage, this.x, this.z);
    if (p.hp <= 0) m.kill(p, null, 'abhishek', false, this);
  }
}
