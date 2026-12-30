// The crawler. Blind: everything it knows comes from noise. Stand still, or walk slowly, and it has nothing.
import { TICK, MON, SABBAL } from './constants.js';
import { collide, clear, distField, findPath } from './maze.js';
import { paceOf } from './player.js';

const tmp = { x: 0, z: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Finding a way through the maze and being thrown back by a sabbal, shared by everything that hunts.
export class Mover {
  constructor(match) {
    this.m = match;
    this.awake = false;
    this.x = 0; this.z = 0; this.yaw = 0; this.speed = 0;
    this.timer = 0;
    this.goal = null;       // where it is heading
    this.path = null; this.pathT = 0;
    this.side = 1;
    this.slow = 0;
    this.push = 0; this.px = 0; this.pz = 0;       // time left reeling from a sabbal, and which way it was thrown
    this.trail = [];
  }

  to(o) { return Math.hypot(o.x - this.x, o.z - this.z); }

  hit(dmg) { this.slow = Math.min(0.5, this.slow + dmg * 0.006); }   // bullets slow it, nothing kills it

  // Hit by a sabbal flying along (dx, dz): slides back, fading, and then needs a moment before it can do anything.
  shove(dx, dz) { this.push = SABBAL.stun; this.px = dx; this.pz = dz; this.path = null; this.reel(); }
  reel() { this.state = 'reel'; }
  shoved() {                                       // one tick of that. False once it is over
    if (this.push <= 0) return false;
    const v = SABBAL.push * Math.max(0, 1 - (SABBAL.stun - this.push) / SABBAL.pushFor);
    if (v) { collide(this.m.maze, this.x + this.px * v * TICK, this.z + this.pz * v * TICK, 0.45, tmp); this.x = tmp.x; this.z = tmp.z; }
    this.push -= TICK;
    return true;
  }

  // Come out of the dark about `want` tiles from `prey`, never on top of anyone.
  appear(prey, want) {
    const { m } = this, field = (p) => distField(m.maze, m.maze.cellOf(p.body.x, p.body.z));
    const from = prey.map(field), all = m.living().map(field);
    let best = m.maze.floor[0], bestScore = -Infinity;
    for (const c of m.maze.floor) {
      const d = from.length ? Math.min(...from.map((f) => f[c])) : want;
      const score = -Math.abs(d - want) + m.rand() * 2 - (all.some((f) => f[c] < 5) ? 20 : 0);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    const p = m.maze.centerOf(best);
    this.x = p.x; this.z = p.z; this.yaw = m.rand() * 6.28;
    this.awake = true;
  }

  turn(x, z, rate) {
    const want = Math.atan2(-(x - this.x), -(z - this.z));
    const d = wrap(want - this.yaw);
    this.yaw = wrap(this.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * TICK));
    return Math.abs(d);
  }

  // Move one tick towards a point. False when it cannot get there.
  go(gx, gz, speed, turn, avoid) {
    const { m } = this, { cellOf, centerOf } = m.maze;
    let tx = gx, tz = gz;
    if (!clear(m.maze, this.x, this.z, gx, gz, 0.45)) {
      if (!this.path || m.t > this.pathT) {
        this.path = findPath(m.maze, cellOf(this.x, this.z), cellOf(gx, gz));
        this.pathT = m.t + 0.35;
      }
      if (!this.path) return false;
      const c0 = centerOf(this.path[0]);
      tx = c0.x; tz = c0.z;
      for (let i = Math.min(3, this.path.length - 1); i > 0; i--) {
        const c = centerOf(this.path[i]);
        if (clear(m.maze, this.x, this.z, c.x, c.z, 0.45)) { tx = c.x; tz = c.z; break; }
      }
    }
    let dx = tx - this.x, dz = tz - this.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    if (avoid) {                                  // crawls around whatever stands silent in its way
      for (const p of m.living()) {
        const ax = this.x - p.body.x, az = this.z - p.body.z, d = Math.hypot(ax, az);
        if (d > 1.3 || d < 1e-3) continue;
        const k = ((1.3 - d) / 1.3) * 1.8;
        dx += (ax / d) * k - (az / d) * k * 0.9 * this.side;
        dz += (az / d) * k + (ax / d) * k * 0.9 * this.side;
      }
    }
    const off = this.turn(this.x + dx, this.z + dz, turn);
    const v = speed * Math.max(0.15, Math.cos(Math.min(off, 1.5))) * (this.slow > 0 ? 0.55 : 1);
    collide(m.maze, this.x - Math.sin(this.yaw) * v * TICK, this.z - Math.cos(this.yaw) * v * TICK, 0.45, tmp);
    this.speed = Math.hypot(tmp.x - this.x, tmp.z - this.z) / TICK;
    this.x = tmp.x; this.z = tmp.z;
    return true;
  }
}

export class Monster extends Mover {
  constructor(match) {
    super(match);
    this.state = 'dormant';
    this.prey = -1;         // who it last heard
    this.heardAt = -99;
    this.growlT = 0;
    this.heads = 0;         // hits on the head since it last reeled
  }

  // Three on the head and it reels, whatever it was doing. Shots while it reels do not add up.
  hit(dmg, head) {
    super.hit(dmg);
    if (!head || this.state === 'stagger' || ++this.heads < MON.heads) return;
    this.heads = 0;
    this.state = 'stagger';
    this.timer = MON.stagger;
    this.m.emit({ e: 'stagger', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 20 });
  }

  reel() { this.state = 'stagger'; this.timer = 0; }

  wake(why) {
    if (this.awake) return;
    this.appear(this.m.living(), 7);
    this.state = 'rise';
    this.timer = 2.2;
    this.m.emit({ e: 'monster', x: this.x, z: this.z, why });
  }

  // The siren. Wherever it is and whatever it is doing, it goes there next.
  lure(x, z) {
    this.wake('siren');
    this.lured = { x, z };
    if (this.state === 'wander' || this.state === 'listen') this.wanderOff();
  }

  // A single loud noise: gunfire, mostly.
  noise(x, z, range) {
    if (!this.awake || this.state === 'feed' || this.state === 'windup') return;
    const d = Math.hypot(x - this.x, z - this.z);
    if (d > range) return;
    if (this.state === 'hunt' && this.m.t - this.heardAt < 0.4 && Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < d) return;
    this.goal = { x, z };
    this.prey = -1;
    this.heardAt = this.m.t;
    if (this.state !== 'rise' && this.state !== 'recover' && this.state !== 'stagger') this.enterHunt();
  }

  enterHunt() {
    this.state = 'hunt';
    this.path = null;
    if (this.m.t > this.growlT) {
      this.growlT = this.m.t + 3.2;
      this.m.emit({ e: 'growl', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 15 });
    }
  }

  listenFor() {
    let best = null, bestLoud = 0;
    for (const p of this.m.prey()) {
      const r = [0, 0, MON.hearWalk, MON.hearRun][paceOf(p.body.sp || 0)];
      if (!r) continue;
      const d = Math.hypot(p.body.x - this.x, p.body.z - this.z);
      if (d > r) continue;
      const loud = 1 - d / r + (p.id === this.prey ? 0.25 : 0.01);
      if (loud > bestLoud) { bestLoud = loud; best = p; }
    }
    if (best) {
      this.goal = { x: best.body.x, z: best.body.z };
      this.prey = best.id;
      this.heardAt = this.m.t;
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

    if (this.state === 'rise' || this.state === 'feed') {
      if (this.timer <= 0) this.wanderOff();
      return;
    }
    if (this.state === 'windup') {
      const p = m.players[this.prey];
      if (p && p.alive) this.turn(p.body.x, p.body.z, 4);
      if (this.timer <= 0) this.strike();
      return;
    }
    if (this.state === 'recover' || this.state === 'stagger') {
      if (this.timer <= 0) { if (this.listenFor()) this.enterHunt(); else this.listen(); }
      return;
    }

    const heard = this.listenFor();
    if (heard && this.state !== 'hunt') this.enterHunt();

    if (this.state === 'hunt') {
      const d = Math.hypot(this.goal.x - this.x, this.goal.z - this.z);
      const fresh = m.t - this.heardAt < 0.3;
      if (heard && d < MON.reach && clear(m.maze, this.x, this.z, this.goal.x, this.goal.z)) {
        this.state = 'windup';
        this.timer = MON.windup;
        m.emit({ e: 'windup', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 13 });
        return;
      }
      // The noise stopped. It drags itself most of the way there, then listens.
      if (!fresh && d < 1.9) { this.listen(); return; }
      if (!this.go(this.goal.x, this.goal.z, MON.hunt, 4.2, !fresh)) this.listen();
    } else if (this.state === 'listen') {
      if (this.timer <= 0) this.wanderOff();
    } else if (this.state === 'wander') {
      const d = Math.hypot(this.goal.x - this.x, this.goal.z - this.z);
      if (d < 0.8 || this.timer <= 0 || !this.go(this.goal.x, this.goal.z, MON.wander, 2.2, true)) this.listen(1.2);
    }
  }

  listen(time = MON.listen) {
    this.state = 'listen';
    this.timer = time * (0.8 + this.m.rand() * 0.4);
    this.m.emit({ e: 'sniff', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 9 });
  }

  wanderOff() {
    const { m } = this, { cellOf, centerOf } = m.maze;
    if (this.lured) { this.goal = this.lured; this.lured = null; this.prey = -1; this.heardAt = m.t; this.enterHunt(); return; }
    const here = cellOf(this.x, this.z);
    const mine = distField(m.maze, here);
    const alive = m.prey();
    // Drift towards the living, but never straight at them.
    const near = alive.length ? alive[Math.floor(m.rand() * alive.length)] : null;
    const pf = near ? distField(m.maze, cellOf(near.body.x, near.body.z)) : mine;
    let best = here, bestScore = -Infinity;
    for (const c of m.maze.floor) {
      if (mine[c] < 3 || mine[c] > 8) continue;
      const score = -Math.abs(pf[c] - 3) + m.rand() * 5;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    this.goal = centerOf(best);
    this.prey = -1;
    this.path = null;
    this.state = 'wander';
    this.timer = 14;
    this.side = m.rand() < 0.5 ? -1 : 1;
  }

  strike() {
    const { m } = this;
    let victim = null, bd = MON.hitReach;
    for (const p of m.prey()) {
      const d = Math.hypot(p.body.x - this.x, p.body.z - this.z);
      const quiet = m.t - p.noisyAt > 0.22;       // went quiet in time: the hammer finds concrete
      if (d < bd && !quiet && clear(m.maze, this.x, this.z, p.body.x, p.body.z)) { bd = d; victim = p; }
    }
    m.emit({ e: 'swing', x: this.x, z: this.z, hit: victim ? 1 : 0 }, { x: this.x, z: this.z, r: 15 });
    if (victim) {
      m.kill(victim, null, 'monster');
      this.state = 'feed';
      this.timer = 3.6;
    } else {
      this.state = 'recover';
      this.timer = MON.recover;
    }
  }
}
