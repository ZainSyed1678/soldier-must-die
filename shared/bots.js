// Bots press the same buttons a person does and only know what they have seen or heard.
// They map the maze cell by cell, carry grout to the gate, take bullets off the dead, see Varman when they are hurt, try
// mirrors, shoot Abhisheks, lose their nerve near the crawler, run from Hod and Jobbed, and throw a sabbal at whatever
// gets too close. They never shoot a person first, but whoever shoots one of them is its enemy until the round is over.
// Dead ones haunt whoever is left.
import { CELL, SEE, TORCH, TORCH_ANGLE, B_FIRE, B_RELOAD, B_SLOW, B_SWAP, B_RUN, B_ACT, B_THROW, EYE, GUNS, GHOST, VARMAN, K_SABBAL, K_GROUT, K_BULLETS } from './constants.js';
import { findPath, distField, clear, DX, DZ } from './maze.js';

const SKILL = {
  easy:   { react: [0.7, 1.1],  err: 0.095, turn: 4.5, hear: 0.55, nerve: 0.5,  chase: 0.08, gap: [0.45, 0.8], burst: [2, 2], rest: [0.6, 1.0], settle: 2.2 },
  normal: { react: [0.42, 0.7], err: 0.058, turn: 7,   hear: 0.8,  nerve: 0.75, chase: 0.14, gap: [0.32, 0.55], burst: [2, 3], rest: [0.42, 0.75], settle: 1.5 },
  hard:   { react: [0.24, 0.4], err: 0.032, turn: 10,  hear: 1,    nerve: 0.95, chase: 0.24, gap: [0.2, 0.32], burst: [3, 4], rest: [0.24, 0.45], settle: 0.8 },
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Bot {
  constructor(match, me, level) {
    this.m = match; this.me = me;
    this.k = SKILL[level] || SKILL.normal;
    this.r = match.rand;
    const { n, neighbor, solid } = match.maze, all = n * n;
    this.walls = new Uint8Array(all);             // what it believes; unknown walls count as open
    this.known = { walls: this.walls, neighbor };
    for (let c = 0; c < all; c++) for (let d = 0; d < 4; d++) if (neighbor(c, d) < 0) this.walls[c] |= 1 << d;
    if (solid) for (let c = 0; c < all; c++) if (c % 2 === 0 && Math.floor(c / n) % 2 === 0) this.block(c);   // corridors run on a grid, and walls always meet at its corners
    this.visited = new Uint8Array(all);
    this.enemies = new Set();                     // people who have shot it
    this.resting = false;                         // staying with Varman for now
    this.exit = null;
    this.bell = null;
    this.heard = null;
    this.goal = -1; this.path = null; this.cell = -1;
    this.foe = null; this.foeSince = 0; this.react = 1;
    this.strafe = 1; this.strafeT = 0;
    this.nextClick = 0; this.burst = 0;
    this.errA = this.r() * 10; this.errB = this.r() * 10;
    this.freeze = 0; this.scared = false; this.nerveOk = true;
    this.lane = this.r.range(-0.35, 0.35);
    this.thinkT = this.r() * 0.1;
    this.stuckT = 0; this.lx = 0; this.lz = 0;
    this.yaw = me.body.y; this.pitch = 0; this.look = null;
    this.pace = 'walk'; this.paceT = this.r.range(3, 9); // walk, walk slowly or stop and listen
    this.fleeing = false;
    this.haunts = null; this.hauntT = 0; this.markT = this.r.range(1, 9); this.stepT = this.r.range(1, 7);  // for afterwards
    this.late = match.mode.time * 0.75;                  // the last bell
    this.cmd = { mx: 0, mz: 0, y: this.yaw, p: 0, b: 0 };
  }

  // Up again after dying. It still knows the maze, and who shot it.
  again() {
    Object.assign(this, { foe: null, heard: null, path: null, exact: null, goal: -1, cell: -1, freeze: 0, scared: false, fleeing: false, resting: false, target: null, yaw: this.me.body.y, pitch: 0, thinkT: 0 });
  }

  hear(kind, x, z, range, by) {
    if (by === this.me.id) return;
    const b = this.me.body, d = Math.hypot(x - b.x, z - b.z);
    if (d > range * this.k.hear) return;
    const e = d * 0.18;
    const loud = kind === 'shot' ? 2 : 1;
    const old = this.heard, fresh = old && this.m.t - old.t < 5;
    if (fresh && this.m.t - old.t < 1.5 && old.d < d - 3) return;
    // One decision per encounter, not one per footstep.
    this.heard = { x: x + this.r.range(-e, e), z: z + this.r.range(-e, e), t: this.m.t, d, loud, go: fresh ? old.go : this.enemies.has(by) && this.r() < this.k.chase };
  }

  hearBell(x, z, n) {
    const e = n >= 2 ? 1.5 : 5;                    // direction by ear is never perfect
    this.bell = { x: x + this.r.range(-e, e), z: z + this.r.range(-e, e), n };
    this.goal = -1;
  }

  block(c) {                                      // a whole tile of wall: no way in from any side
    const { neighbor } = this.m.maze;
    this.walls[c] = 15;
    for (let d = 0; d < 4; d++) { const n = neighbor(c, d); if (n >= 0) this.walls[n] |= 1 << ((d + 2) % 4); }
  }

  learn(c) {
    const { walls: real, solid, neighbor } = this.m.maze;
    const see = (k) => {
      this.walls[k] = real[k];
      for (let d = 0; d < 4; d++) {
        const n = neighbor(k, d);
        if (n < 0) continue;
        const bit = 1 << ((d + 2) % 4);
        if (solid?.[n]) this.block(n); else if ((real[k] >> d) & 1) this.walls[n] |= bit; else this.walls[n] &= ~bit;
      }
      if (k === this.m.maze.exit.cell) this.exit = this.m.maze.exit;
    };
    see(c);
    for (let d = 0; d < 4; d++) {                 // a little way down each open corridor
      let k = c;
      for (let i = 0; i < 2; i++) {
        if ((real[k] >> d) & 1) break;
        k = neighbor(k, d);
        if (k < 0) break;
        see(k);
      }
    }
  }

  think() {
    const { m, me } = this, b = me.body;
    const c = m.maze.cellOf(b.x, b.z);
    if (c !== this.cell) { this.cell = c; this.visited[c] = 1; this.learn(c); this.lane = this.r.range(-0.35, 0.35); }

    // Which of its enemies can it see?
    let foe = null, fd = Infinity;
    for (const p of m.living()) {
      if (p === me || !this.enemies.has(p.id)) continue;
      const dx = p.body.x - b.x, dz = p.body.z - b.z, d = Math.hypot(dx, dz);
      const off = Math.abs(wrap(Math.atan2(-dx, -dz) - b.y));
      const flash = m.t - p.shotAt < 0.25 || (d < TORCH && (p.body.w || (b.w && off < TORCH_ANGLE)));   // muzzle or flashlight
      if (d > SEE && !flash) continue;
      if (off > 1.05 && d > 2.2 && !flash) continue;
      if (d >= fd || !clear(m.maze, b.x, b.z, p.body.x, p.body.z)) continue;
      fd = d; foe = p;
    }
    // An Abhishek comes after any player, and is not worth a bullet until it is close.
    let brute = null, bd = SEE * 0.75;
    for (const a of m.abhisheks) { const d = a.alive ? a.to(b) : 99; if (d < bd && clear(m.maze, b.x, b.z, a.x, a.z)) { bd = d; brute = a; } }
    const spent = b.m0 + b.r0 + b.m1 + b.r1 <= 0;
    if (!foe && brute && !spent) foe = brute;
    if (foe) {
      if (this.foe !== foe) {
        if (!this.foe || m.t - this.foeSeen > 1.2) { this.foeSince = m.t; this.react = this.r.range(...this.k.react); }
        this.foe = foe;
      }
      this.foeSeen = m.t;
      this.foeAt = { x: foe.body.x, z: foe.body.z };
      this.foeVis = true;
    } else {
      this.foeVis = false;
      if (this.foe && (m.t - this.foeSeen > 2.5 || !this.foe.alive)) this.foe = null;
    }

    // The crawler.
    const mon = m.monster;
    const md = mon.awake ? Math.hypot(mon.x - b.x, mon.z - b.z) : 99;
    if (md < 6 * this.k.hear + 1 && mon.state !== 'feed') {
      if (!this.scared) { this.scared = true; this.nerveOk = this.r() < this.k.nerve; this.freeze = 0; }
    } else if (md > 8) this.scared = false;
    if (this.scared && this.nerveOk && md < 3.6) {
      if (!this.freeze) this.freeze = m.t + this.r.range(5, 8);
    } else if (md > 4.6) this.freeze = 0;

    // Hod. It is loud and huge enough to notice down a straight corridor, and people it was sent after are told.
    const hod = m.hod, hd = hod.awake ? hod.to(b) : 99;
    this.fleeing = hod.awake && hod.state !== 'eat' && ((hod.track > 0 && hod.marked === me.id) || (hd < SEE && clear(m.maze, b.x, b.z, hod.x, hod.z)));
    this.from = this.fleeing ? hod : m.monster;
    // Jobbed. Only worth running from when it is coming this way.
    const j = m.jobbed.find((o) => Math.hypot(o.x - b.x, o.z - b.z) < SEE && clear(m.maze, b.x, b.z, o.x, o.z) && Math.sin(o.yaw) * (o.x - b.x) + Math.cos(o.yaw) * (o.z - b.z) > 0);
    if (j && !this.fleeing) { this.fleeing = true; this.from = j; }
    if (brute && !this.fleeing && (spent || bd < 1.9)) { this.fleeing = true; this.from = brute; }
    if (me.safe) this.fleeing = this.scared = false;                 // nothing touches it here
    if (this.fleeing) this.freeze = 0;
    // Whatever is close enough to throw a sabbal at.
    this.target = null;
    if (b.sb === K_SABBAL) { let near = 5; for (const o of m.beasts()) { const d = o.to(b); if (d < near && o.push <= 0 && !(o === mon && mon.state !== 'hunt' && mon.state !== 'windup') && clear(m.maze, b.x, b.z, o.x, o.z)) { near = d; this.target = o; } } }

    this.pickGoal(c, md);
  }

  pickGoal(c, md) {
    const { m, me } = this, b = me.body, { cellOf, centerOf, neighbor, size } = m.maze, { gate, varman: vm } = m;
    let goal = -1;
    this.exact = null; this.resting = false;
    const friend = vm.here && (vm.found || vm.loud || Math.hypot(vm.x - b.x, vm.z - b.z) < VARMAN.hear * this.k.hear);   // knows where Varman is

    if (this.fleeing || (this.scared && md < 5 && !(this.freeze && m.t < this.freeze))) {
      if (this.enterMirror(c)) return;
      const { from } = this, away = distField(this.known, cellOf(from.x, from.z));
      if (friend) {                                // to Varman, if that is near and not past whatever it runs from
        const to = distField(this.known, vm.cell);
        if (to[c] >= 0 && to[c] < 9 && to[c] < to[cellOf(from.x, from.z)]) { this.setGoal(vm.cell, c); return; }
      }
      let far = away[c];
      for (let d = 0; d < 4; d++) {
        const n = neighbor(c, d);
        if (n < 0 || (this.walls[c] >> d) & 1) continue;
        const score = away[n] + this.r() * 0.4;
        if (score > far) { far = score; goal = n; }
      }
      if (goal >= 0) { this.setGoal(goal, c); return; }
    }
    const way = gate.known ? m.maze.exit : this.exit, bullets = b.inf ? 99 : b.m0 + b.r0 + b.m1 + b.r1;
    if (gate.openAt) {                             // everybody out. Nobody misses that siren
      if (c === way.cell && gate.open) this.exact = { x: way.x + DX[way.dir] * 2.5, z: way.z + DZ[way.dir] * 2.5 };
      this.setGoal(way.cell, c);
      return;
    }
    if (friend) {                                  // hurt, out of bullets, or in good hands already with something outside
      const wait = me.safe && (me.hp < 90 || m.beasts().some((o) => o.to(b) < SEE));
      if (wait || me.hp < 50 || (bullets < 5 && !vm.met.has(me.id))) { this.resting = me.safe; this.setGoal(vm.cell, c); return; }
    }
    if (b.sb === K_GROUT && way) { this.setGoal(way.cell, c); return; }
    let thing = null, best = Infinity;             // grout before anything else, the green glow of a rifle, a sabbal, bullets on a body
    for (const it of m.items) {
      if (it.gone || it.by === me.id || !{ [K_GROUT]: b.sb !== K_GROUT, [K_SABBAL]: !b.sb, [K_BULLETS]: bullets < 15 }[it.k] && (it.k || b.has)) continue;
      const d = Math.hypot(it.x - b.x, it.z - b.z), score = d - (it.k === K_GROUT ? 8 : 0);
      if (d < (it.k ? SEE : 11) && score < best && clear(m.maze, b.x, b.z, it.x, it.z)) { best = score; thing = it; }
    }
    if (thing) { this.exact = Math.hypot(thing.x - b.x, thing.z - b.z) < 2.5 ? thing : null; this.setGoal(cellOf(thing.x, thing.z), c); return; }
    const urgent = m.t > this.late;
    if (this.heard && m.t - this.heard.t < 6 && this.heard.go && !urgent) {
      this.setGoal(cellOf(Math.min(size - 1, Math.max(1, this.heard.x)), Math.min(size - 1, Math.max(1, this.heard.z))), c);
      if (this.goal === c) this.heard = null;
      return;
    }
    if (this.enterMirror(c)) return;                // nothing better to do at a dead end
    if (this.goal >= 0 && this.goal !== c && !this.visited[this.goal] && this.path) { this.setGoal(this.goal, c); return; }
    // Unexplored cells: near ones first, leaning towards the last bell.
    const df = distField(this.known, c);
    let next = -1, bs = Infinity;
    for (let k = 0; k < df.length; k++) {
      if (this.visited[k] || df[k] < 1) continue;
      let s = df[k] + this.r() * 3;
      if (this.bell) {
        const p = centerOf(k);
        s += (Math.hypot(p.x - this.bell.x, p.z - this.bell.z) / CELL) * (this.bell.n >= 2 ? 2.2 : 1.1);
      }
      if (s < bs) { bs = s; next = k; }
    }
    if (next < 0) { this.visited.fill(0); next = this.r.pick(m.maze.floor); }
    this.setGoal(next, c);
  }

  enterMirror(c) {
    const { mirrors } = this.m.maze, i = mirrors.findIndex((q) => q.cell === c);
    if (i < 0 || this.me.mirrors.has(i)) return false;
    this.exact = mirrors[i];
    this.setGoal(c, c);
    return true;
  }

  setGoal(goal, c) {
    this.goal = goal;
    this.path = goal === c ? [c] : findPath(this.known, c, goal);
    if (!this.path) this.goal = -1;
  }

  tick(dt) {
    const { m, me, cmd } = this, b = me.body;
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = 0.1; this.think(); }

    let wx = 0, wz = 0, bits = 0, aimYaw = null, aimPitch = 0;

    // --- where to walk
    const frozen = this.freeze && m.t < this.freeze;
    if (!frozen && !this.resting) {
      let tx, tz;
      if (this.exact) { tx = this.exact.x; tz = this.exact.z; }
      else if (this.path && this.path.length) {
        let i = 0;
        if (this.path[0] === this.cell && this.path.length > 1) i = 1;
        const p = m.maze.centerOf(this.path[i]);
        const along = Math.abs(p.x - b.x) > Math.abs(p.z - b.z);
        tx = p.x + (along ? 0 : this.lane); tz = p.z + (along ? this.lane : 0);
      }
      if (tx !== undefined) {
        const dx = tx - b.x, dz = tz - b.z, l = Math.hypot(dx, dz);
        if (l > 0.25) { wx = dx / l; wz = dz / l; }
      }
    }

    // --- pace: people hesitate in the dark
    this.paceT -= dt;
    if (this.paceT <= 0) {
      const q = this.r();
      this.pace = q < 0.42 ? 'walk' : q < 0.78 ? 'slow' : 'listen';
      this.paceT = this.pace === 'walk' ? this.r.range(3, 9) : this.pace === 'slow' ? this.r.range(2.5, 6) : this.r.range(1.2, 3.2);
    }
    const hurry = this.fleeing || this.scared || m.t > this.late || m.gate.openAt || b.sb === K_GROUT || (this.heard && this.heard.go && m.t - this.heard.t < 3);
    if (!hurry && !this.foe) {
      if (this.pace === 'slow') bits |= B_SLOW;
      else if (this.pace === 'listen') { wx = 0; wz = 0; }
    }
    if (this.fleeing || (hurry && (m.t > this.late || m.gate.openAt) && b.sta > 0.6)) bits |= B_RUN;
    // Out of bullets here but not in the other gun
    const dry = (w) => (w ? !b.has || b.m1 + b.r1 <= 0 : b.m0 + b.r0 <= 0), unarmed = dry(0) && dry(1);
    if (dry(b.w) && b.has && !dry(1 - b.w) && !b.sw) bits |= B_SWAP;

    // --- fighting
    const engaged = this.foe && this.foeVis;
    if (engaged && unarmed) {                       // nothing left to answer with: get away from them
      const f = this.foe.body, dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz) || 1;
      if (!this.fleeing) { wx = -dx / d; wz = -dz / d; }
      bits |= B_RUN;
      aimYaw = Math.atan2(-wx, -wz);
    } else if (engaged && !this.fleeing && !(frozen && m.monster.state === 'hunt')) {
      const f = this.foe.body, dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz);
      const track = Math.min(1, (m.t - this.foeSince) / 1.3);
      // The opening shots go wide: near misses are the warning a person gets.
      const wild = 1 + 2.2 * Math.max(0, 1 - Math.max(0, m.t - this.foeSince - this.react) / this.k.settle);
      const amp = this.k.err * wild * (2.3 - 1.3 * track) * (1 + Math.min(1, (f.sp || 0) / 5) * 0.5);
      this.errA += dt * 2.1; this.errB += dt * 1.7;
      aimYaw = Math.atan2(-dx, -dz) + Math.sin(this.errA * 1.7) * amp + Math.sin(this.errB * 3.1) * amp * 0.5;
      aimPitch = Math.atan2(1.0 - EYE, d) + Math.sin(this.errB * 2.3) * Math.min(amp * 0.4, 0.3 / d);   // body height, not lucky headshots
      if (m.t > this.strafeT) { this.strafeT = m.t + this.r.range(0.35, 0.95); this.strafe = this.r.pick([-1, 1, 1, -1, 0]); }
      if (!frozen) {
        const push = d > 5 ? 0.7 : d < 2.5 ? -0.6 : 0.1;
        wx = (dx / d) * push + (-dz / d) * this.strafe;
        wz = (dz / d) * push + (dx / d) * this.strafe;
      }
      const off = Math.abs(wrap(aimYaw - b.y));
      const g = GUNS[b.w], mag = b.w ? b.m1 : b.m0;
      if (m.t - this.foeSince > this.react && off < 0.16 && mag > 0 && !this.inTheWay(d)) {
        if (g.auto) {
          if (this.burst <= 0 && m.t > this.nextClick) this.burst = this.k.burst[0] + Math.floor(this.r() * this.k.burst[1]);
          if (this.burst > 0) {
            bits |= B_FIRE;
            this.burst -= dt * g.rate;
            if (this.burst <= 0) this.nextClick = m.t + this.r.range(...this.k.rest);
          }
        } else if (m.t > this.nextClick) { bits |= B_FIRE; this.nextClick = m.t + this.r.range(...this.k.gap); }
      }
    } else {
      if (b.rl <= 0 && ((b.w === 0 && b.m0 < 4 && b.r0 > 0) || (b.w === 1 && b.m1 < 10 && b.r1 > 0))) bits |= B_RELOAD;
      if (this.foe && this.foeAt && !frozen && !this.fleeing && !unarmed) aimYaw = Math.atan2(-(this.foeAt.x - b.x), -(this.foeAt.z - b.z));
      else if (this.heard && m.t - this.heard.t < 1.2 && this.heard.d < 12) aimYaw = Math.atan2(-(this.heard.x - b.x), -(this.heard.z - b.z));
      else if (Math.hypot(wx, wz) > 0.1) aimYaw = Math.atan2(-wx, -wz) + Math.sin(m.t * 0.9 + me.id * 2) * 0.35;
      if (this.heard && m.t - this.heard.t < 2 && this.heard.d < 9 && this.k.hear > 0.9) bits |= B_SLOW;
    }

    // --- the sabbal, thrown straight at whatever is coming
    if (this.target && b.sb === K_SABBAL) {
      const dx = this.target.x - b.x, dz = this.target.z - b.z;
      aimYaw = Math.atan2(-dx, -dz); aimPitch = -0.12;
      if (Math.abs(wrap(aimYaw - this.yaw)) < 0.14) bits |= B_THROW;
    }

    // --- turn like a wrist, not like a turret
    if (aimYaw !== null) {
      const dy = wrap(aimYaw - this.yaw), rate = this.k.turn * (engaged ? 1 : 0.6) * dt;
      this.yaw = wrap(this.yaw + Math.max(-rate, Math.min(rate, dy * Math.min(1, dt * 14))));
    }
    this.pitch += (aimPitch - this.pitch) * Math.min(1, dt * 9);

    // --- unstick
    this.stuckT += dt;
    if (this.stuckT > 1.2) {
      if (Math.hypot(b.x - this.lx, b.z - this.lz) < 0.25 && Math.hypot(wx, wz) > 0.3) {
        this.goal = -1; this.path = null; this.exact = null;
        this.lane = this.r.range(-0.45, 0.45);
        this.heard = null;
      }
      this.lx = b.x; this.lz = b.z; this.stuckT = 0;
    }

    return this.press(wx, wz, bits);
  }

  // Somebody it has nothing against, between it and what it is aiming at.
  inTheWay(d) {
    const b = this.me.body, fx = -Math.sin(b.y), fz = -Math.cos(b.y);
    return this.m.living().some((p) => {
      if (p === this.me || p === this.foe || this.enemies.has(p.id)) return false;
      const x = p.body.x - b.x, z = p.body.z - b.z, ahead = x * fx + z * fz;
      return ahead > 0 && ahead < d && Math.abs(x * fz - z * fx) < 0.6;
    });
  }

  press(wx, wz, bits) {
    const { cmd } = this, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    cmd.mx = wx * c - wz * s;
    cmd.mz = -wx * s - wz * c;
    cmd.y = this.yaw; cmd.p = this.pitch; cmd.b = bits;
    return cmd;
  }

  // Dead: drift after one of the living, make noises near them, and give them to Hod.
  haunt(dt) {
    const { m, me } = this, b = me.body, dead = m.t - me.endT;
    this.hauntT -= dt;
    if (!this.haunts || !this.haunts.alive || this.haunts.out || this.hauntT <= 0) {
      const l = m.living();
      this.haunts = l.length ? this.r.pick(l) : null; this.hauntT = this.r.range(12, 25);
    }
    if (!this.haunts || dead < 1.5) return this.press(0, 0, 0);
    const q = this.haunts.body, dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz) || 1;
    this.yaw = wrap(this.yaw + Math.max(-3 * dt, Math.min(3 * dt, wrap(Math.atan2(-dx, -dz) - this.yaw))));
    let bits = 0;
    if (dead > GHOST.wait && d < GHOST.reach) {
      if (m.t >= me.markAt && (this.markT -= dt) <= 0) { bits |= B_FIRE; if (Math.abs(wrap(Math.atan2(-dx, -dz) - this.yaw)) < 0.2) this.markT = this.r.range(1, 9); }
      if (m.t >= me.stepsAt && (this.stepT -= dt) <= 0) { bits |= B_ACT; this.stepT = this.r.range(2, 10); }
    }
    const go = d > 4 ? 1 : d < 2 ? -0.6 : 0, side = Math.sin(m.t * 0.7 + me.id) * 0.4;
    return this.press((dx / d) * go - (dz / d) * side, (dz / d) * go + (dx / d) * side, bits);
  }
}
