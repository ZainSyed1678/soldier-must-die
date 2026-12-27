// The crawler. Blind: everything it knows comes from noise. Stand still and it has nothing.
import { TICK, MON, N } from './constants.js';
import { collide, clear, cellOf, centerOf, distField, findPath } from './maze.js';

const tmp = { x: 0, z: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Monster {
  constructor(match) {
    this.m = match;
    this.awake = false;
    this.state = 'dormant';
    this.x = 0; this.z = 0; this.yaw = 0; this.speed = 0;
    this.timer = 0;
    this.goal = null;       // where it is crawling to
    this.prey = -1;         // who it last heard
    this.heardAt = -99;
    this.path = null; this.pathT = 0;
    this.growlT = 0;
    this.side = 1;
    this.trail = [];
  }

  wake(why) {
    if (this.awake) return;
    const { m } = this, alive = m.living();
    let best = 0, bestScore = -Infinity;
    const fields = alive.map((p) => distField(m.maze, cellOf(p.body.x, p.body.z)));
    for (let c = 0; c < N * N; c++) {
      const near = fields.length ? Math.min(...fields.map((f) => f[c])) : 9;
      const score = -Math.abs(near - 7) + m.rand() * 2 - (near < 5 ? 20 : 0);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    const p = centerOf(best);
    this.x = p.x; this.z = p.z; this.yaw = m.rand() * 6.28;
    this.awake = true;
    this.state = 'rise';
    this.timer = 2.2;
    m.emit({ e: 'monster', x: this.x, z: this.z, why });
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
    if (this.state !== 'rise' && this.state !== 'recover') this.enterHunt();
  }

  hit(dmg) { this.slow = Math.min(0.5, (this.slow || 0) + dmg * 0.006); }

  enterHunt() {
    this.state = 'hunt';
    this.path = null;
    if (this.m.t > this.growlT) {
      this.growlT = this.m.t + 3.2;
      this.m.emit({ e: 'growl', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 26 });
    }
  }

  listenFor() {
    let best = null, bestLoud = 0;
    for (const p of this.m.living()) {
      const sp = p.body.sp || 0;
      const r = sp > SNEAK_EDGE ? MON.hearRun : sp > 0.4 ? MON.hearSneak : 0;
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
    this.slow = Math.max(0, (this.slow || 0) - TICK);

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
    if (this.state === 'recover') {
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
        m.emit({ e: 'windup', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 22 });
        return;
      }
      // The noise stopped. It drags itself most of the way there, then listens.
      if (!fresh && d < 1.9) { this.listen(); return; }
      if (!this.crawl(this.goal.x, this.goal.z, MON.hunt, !fresh)) this.listen();
    } else if (this.state === 'listen') {
      if (this.timer <= 0) this.wanderOff();
    } else if (this.state === 'wander') {
      const d = Math.hypot(this.goal.x - this.x, this.goal.z - this.z);
      if (d < 0.8 || this.timer <= 0 || !this.crawl(this.goal.x, this.goal.z, MON.wander, true)) this.listen(1.2);
    }
  }

  listen(time = MON.listen) {
    this.state = 'listen';
    this.timer = time * (0.8 + this.m.rand() * 0.4);
    this.m.emit({ e: 'sniff', x: this.x, z: this.z }, { x: this.x, z: this.z, r: 16 });
  }

  wanderOff() {
    const { m } = this;
    const here = cellOf(this.x, this.z);
    const mine = distField(m.maze, here);
    const alive = m.living();
    // Drift towards the living, but never straight at them.
    const near = alive.length ? alive[Math.floor(m.rand() * alive.length)] : null;
    const pf = near ? distField(m.maze, cellOf(near.body.x, near.body.z)) : mine;
    let best = here, bestScore = -Infinity;
    for (let c = 0; c < N * N; c++) {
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
    for (const p of m.living()) {
      const d = Math.hypot(p.body.x - this.x, p.body.z - this.z);
      const quiet = m.t - p.noisyAt > 0.22;       // froze in time: the hammer finds concrete
      if (d < bd && !quiet && clear(m.maze, this.x, this.z, p.body.x, p.body.z)) { bd = d; victim = p; }
    }
    m.emit({ e: 'swing', x: this.x, z: this.z, hit: victim ? 1 : 0 }, { x: this.x, z: this.z, r: 26 });
    if (victim) {
      m.kill(victim, null, 'monster');
      this.state = 'feed';
      this.timer = 3.6;
    } else {
      this.state = 'recover';
      this.timer = MON.recover;
    }
  }

  turn(x, z, rate) {
    const want = Math.atan2(-(x - this.x), -(z - this.z));
    const d = wrap(want - this.yaw);
    this.yaw = wrap(this.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * TICK));
    return Math.abs(d);
  }

  // Move one tick towards a point. False when it cannot get there.
  crawl(gx, gz, speed, avoid) {
    const { m } = this;
    let tx = gx, tz = gz;
    if (!clear(m.maze, this.x, this.z, gx, gz, 0.45)) {
      if (!this.path || m.t > this.pathT) {
        this.path = findPath(m.maze.walls, cellOf(this.x, this.z), cellOf(gx, gz));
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
        if (d > 2 || d < 1e-3) continue;
        const k = ((2 - d) / 2) * 1.8;
        dx += (ax / d) * k - (az / d) * k * 0.9 * this.side;
        dz += (az / d) * k + (ax / d) * k * 0.9 * this.side;
      }
    }
    const off = this.turn(this.x + dx, this.z + dz, speed > 3 ? 4.2 : 2.2);
    const v = speed * Math.max(0.15, Math.cos(Math.min(off, 1.5))) * (this.slow > 0 ? 0.55 : 1);
    collide(m.maze, this.x - Math.sin(this.yaw) * v * TICK, this.z - Math.cos(this.yaw) * v * TICK, 0.45, tmp);
    this.speed = Math.hypot(tmp.x - this.x, tmp.z - this.z) / TICK;
    this.x = tmp.x; this.z = tmp.z;
    return true;
  }
}

const SNEAK_EDGE = 2.4;
