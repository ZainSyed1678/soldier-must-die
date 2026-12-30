// One round of the game. Runs on the server for online rooms and in the browser for bot matches.
import {
  TICK, MODES, COUNTDOWN, BELL_ERROR, REVEAL_TIME, HP, CELL, EYE, PLAYER_R, GUNS, MON,
  HEAR_RUN, HEAR_WALK, HEAR_SHOT, SEE, TORCH, GHOST, HOD, JOBBED, ABHISHEK, SABBAL, GATE, LIVES, BACK, BODY_BULLETS, K_SABBAL, K_GROUT, K_BULLETS, B_FIRE, B_ACT,
} from './constants.js';
import { rng, makeMaze, openGate, rayWalls, clear, distField, DX, DZ } from './maze.js';
import { newBody, packBody, stepBody, stepGhost, pointedAt, paceOf, shotDir } from './player.js';
import { Monster } from './monster.js';
import { Hod } from './hod.js';
import { Jobbed, unswept } from './jobbed.js';
import { Abhishek } from './abhishek.js';
import { Varman } from './varman.js';
import { Thrown } from './sabbal.js';
import { Bot } from './bots.js';

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const finite = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);

export class Match {
  // roster: [{ name, bot: false | 'easy' | 'normal' | 'hard' }]; index = player id
  // playOn: bots finish the round among themselves once every person is dead (solo spectating).
  // unlimited: spare magazines never run out. big: the bigger maze, see MODES. firstOut: only the first one out wins.
  constructor({ seed, roster, firstOut = false, playOn = false, unlimited = false, big = false }) {
    this.mode = big ? MODES.big : MODES.small;
    this.playOn = playOn;
    this.unlimited = unlimited;
    this.seed = seed >>> 0;
    this.rand = rng(this.seed ^ 0x5bd1e995);
    this.maze = makeMaze(this.seed, this.mode, undefined, roster.length);
    this.firstOut = firstOut;
    this.gate = { in: 0, need: this.mode.need.find(([n]) => roster.length <= n)[1], known: false, openAt: 0, open: false };
    this.t = -COUNTDOWN;
    this.tickNo = 0;
    this.over = null;
    this.bells = [];
    this.kills = [];
    this.noHumansAt = 0;
    this.items = this.maze.items.map((i) => ({ ...i, m: 30, r: GUNS[1].reserve, gone: false }));
    this.players = roster.map((r, id) => {
      const s = this.maze.centerOf(this.maze.spawns[id]);
      const body = newBody(s.x, s.z, this.openYaw(this.maze.spawns[id]), unlimited);
      return {
        id, name: r.name, bot: !!r.bot, body, hp: HP, alive: true, out: false, left: false,
        lives: LIVES, backAt: 0,                                  // this one included, and when they get up again
        ghost: false, markAt: 0, stepsAt: 0,                      // dead but still here, and when it may act next
        safe: false,                                              // standing with Varman
        cell: this.maze.spawns[id], scared: new Set(), scaredAt: -99, mirrors: new Set(),
        killsN: 0, shots: 0, hits: 0, revealUntil: -9, shotAt: -9, noisyAt: -9, hurtBy: -1,
        queue: [], bank: 10, ack: 0, hist: [], events: [], trail: [], endT: 0, how: '',
      };
    });
    this.monster = new Monster(this);
    this.hod = new Hod(this);
    this.jobbed = []; this.swept = unswept(this);  // when one of them last crossed each tile
    while (this.jobbed.length < JOBBED.count) this.jobbed.push(new Jobbed(this));
    this.abhisheks = [];
    while (this.abhisheks.length < this.mode.abhisheks) this.abhisheks.push(new Abhishek(this, this.abhisheks.length));
    this.varman = new Varman(this);
    this.flying = [];                               // sabbals in the air
    this.toExit = distField(this.maze, this.maze.exit.cell);
    this.scares = this.placeScares();
    this.fakes = [];                                // footsteps with nobody in them, waiting for their moment
    roster.forEach((r, id) => { if (r.bot) this.players[id].brain = new Bot(this, this.players[id], r.bot); });
  }

  openYaw(c) { // face a corridor, not a wall
    const w = this.maze.walls[c];
    for (const d of [0, 1, 2, 3]) if (!((w >> d) & 1)) return [0, -Math.PI / 2, Math.PI, Math.PI / 2][d];
    return 0;
  }

  // Corners where something waits: 1 the crawler's face, 2 footsteps right behind you.
  placeScares() {
    const { walls, spawns, exit, floor } = this.maze, turns = [];
    for (const c of floor) {
      const ways = [0, 1, 2, 3].filter((d) => !((walls[c] >> d) & 1));
      if (ways.length === 2 && ways[1] - ways[0] !== 2 && c !== exit.cell && !spawns.includes(c)) turns.push(c);
    }
    const out = new Map();
    while (out.size < this.mode.scares && turns.length) out.set(turns.splice(this.rand.int(turns.length), 1)[0], 1 + (out.size % 2));
    return out;
  }

  living() { return this.players.filter((p) => p.alive && !p.out); }
  prey() { return this.players.filter((p) => p.alive && !p.out && !p.safe); }        // whoever the monsters may go after
  beasts() { return [this.monster, this.hod, ...this.jobbed, ...this.abhisheks.filter((a) => a.alive)].filter((o) => o.awake); }

  // Queue an event. `near` limits who hears about it: { x, z, r } or { ids: [...] }.
  emit(ev, near) {
    for (const p of this.players) {
      if (p.bot) continue;
      if (near) {
        const watching = (!p.alive && !p.backAt) || p.out;
        if (near.ids ? !near.ids.includes(p.id) : !watching && Math.hypot(near.x - p.body.x, near.z - p.body.z) > near.r) continue;
      }
      p.events.push(ev);
    }
  }

  input(id, cmds) {
    const p = this.players[id];
    if (!p || !Array.isArray(cmds)) return;
    for (const c of cmds.slice(0, 20)) {
      if (!Array.isArray(c) || !(c[0] > (p.queue.length ? p.queue[p.queue.length - 1].s : p.ack))) continue;
      if (p.queue.length > 40) p.queue.shift();
      p.queue.push({
        s: c[0] | 0, mx: finite(c[1], -1, 1), mz: finite(c[2], -1, 1),
        y: finite(c[3], -1e4, 1e4), p: finite(c[4], -1.55, 1.55), b: c[5] & 127, rt: finite(c[6], -10, 1000),
      });
    }
  }

  leave(id) {
    const p = this.players[id];
    if (!p) return;
    p.left = true;
    p.ghost = false; p.backAt = 0;
    if (p.alive && !p.out && !this.over) {
      p.alive = false; p.endT = this.t; p.how = 'left';
      this.emit({ e: 'left', id });
      this.dropAll(p);
    }
    this.checkEnd();
  }

  // A ghost that would rather watch the others. There is no way back.
  watch(id) {
    const p = this.players[id];
    if (!p?.ghost || !this.mode.spectate || this.over) return;
    p.ghost = false;
    this.checkEnd();
  }

  tick() {
    if (this.over) return;
    this.t += TICK;
    this.tickNo++;
    const frozen = this.t < 0;

    for (const p of this.players) {
      if ((!p.alive && !p.ghost) || p.out) continue;
      const act = (c) => (p.ghost ? this.haunt(p, c) : this.step(p, c, frozen));
      if (p.bot) {
        if (!frozen) act(p.ghost ? p.brain.haunt(TICK) : p.brain.tick(TICK));
      } else {
        p.bank = Math.min(p.bank + 1, 25);
        let n = 0;
        while (p.queue.length && p.bank >= 1 && (n === 0 || p.queue.length > 4) && n < 3 && (p.alive || p.ghost) && !p.out) {
          const c = p.queue.shift();
          p.bank--; n++;
          p.ack = c.s;
          act(c);
        }
        if (!n) p.body.sp = 0;
      }
      if (this.over) return;
      if (p.ghost) continue;
      p.hist.push({ t: this.t, x: p.body.x, z: p.body.z });
      if (p.hist.length > 40) p.hist.shift();
    }
    if (frozen) return;

    for (const p of this.players) if (p.backAt && this.t >= p.backAt) this.revive(p);
    this.varman.tick();
    if (this.gate.openAt && !this.gate.open && this.t >= this.gate.openAt) { this.gate.open = true; openGate(this.maze); this.emit({ e: 'gate', k: 'open' }); }
    this.monster.tick();
    if (this.over) return;
    this.hod.tick();
    if (this.over) return;
    for (const j of this.jobbed) { j.tick(); if (this.over) return; }
    for (const a of this.abhisheks) { a.tick(); if (this.over) return; }
    if (this.flying.length) this.flying = this.flying.filter((f) => !f.tick());
    while (this.fakes.length && this.fakes[0].t <= this.t) { const f = this.fakes.shift(); this.footstep(-1, f.x, f.z, 3); }

    const bell = this.bells.length, { time } = this.mode;
    if (bell < 3 && !this.gate.known && this.t >= ((bell + 1) * time) / 4) this.ringBell(bell);
    if (this.t >= time / 2) this.monster.wake('time');

    if (this.tickNo % 6 === 0) this.spot();
    if (this.tickNo % 24 === 0) {
      for (const p of this.living()) p.trail.push(Math.round(p.body.x * 10), Math.round(p.body.z * 10));
      for (const b of [this.monster, this.hod]) if (b.awake) b.trail.push(Math.round(b.x * 10), Math.round(b.z * 10));
    }
    if (this.t >= time) this.finish('time');
    else if (this.noHumansAt && this.t > this.noHumansAt) this.finish('bots');
  }

  step(p, cmd, frozen) {
    const b = p.body;
    const ev = stepBody(b, cmd, this.maze, frozen);
    if (paceOf(b.sp) > 1) p.noisyAt = this.t;
    if (ev & 2) this.footstep(p.id, b.x, b.z, paceOf(b.sp));
    if (ev & 4) this.emit({ e: 'reload', id: p.id, w: b.w, x: r2(b.x), z: r2(b.z) }, { x: b.x, z: b.z, r: 9 });
    if (ev & 1) this.fire(p, cmd);
    if (ev & 32) this.toss(p);
    if (ev & 64) this.layDown(this.items.push(null) - 1, K_GROUT, b.x, b.z, b.y, p.id);

    if (this.maze.outside(b.x, b.z, 0.9)) {
      p.out = true; p.endT = this.t; p.how = 'escaped';
      this.emit({ e: 'escape', id: p.id });
      this.checkEnd();
      return;
    }
    if (frozen) return;
    if (b.sb === K_GROUT && !this.gate.openAt && Math.hypot(b.x - this.maze.exit.x, b.z - this.maze.exit.z) < GATE.reach) this.deliver(p);
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.gone) continue;
      const d = Math.hypot(it.x - b.x, it.z - b.z);
      if (it.by === p.id && d > 1.3) it.by = -1;    // what you put down yourself waits until you have walked away from it
      if (d > 0.95 || it.by === p.id || this.t < (it.free ?? 0)) continue;
      if (it.k === K_BULLETS) {
        if (b.inf) continue;
        it.gone = true; b.r0 += it.n;
        this.emit({ e: 'pick', k: it.k, n: it.n, id: p.id, i, x: r2(it.x), z: r2(it.z) });
        continue;
      }
      if (it.k) {                                   // one hand: grout takes the place of a sabbal, but not the other way round
        if (b.sb >= it.k) continue;
        if (b.sb) this.layDown(this.items.push(null) - 1, b.sb, b.x, b.z, b.y, p.id);
        it.gone = true; b.sb = it.k;
        this.emit({ e: 'pick', k: it.k, id: p.id, i, x: r2(it.x), z: r2(it.z) });
        continue;
      }
      it.gone = true;
      b.has = 1; b.w = 1; b.m1 = it.m; b.r1 = it.r; b.rl = 0; b.cd = 0.4; b.bf = 0; b.sh = 0;
      p.revealUntil = this.t + REVEAL_TIME;
      this.emit({ e: 'pick', id: p.id, i, x: r2(it.x), z: r2(it.z) });
    }

    if (this.warp(p)) return;

    const c = this.maze.cellOf(b.x, b.z);
    if (c === p.cell) return;
    p.cell = c;
    if (p.bot || !this.scares.has(c) || p.scared.has(c) || this.t < 6 || this.t - p.scaredAt < 12) return;
    p.scared.add(c); p.scaredAt = this.t;
    this.emit({ e: 'scare', v: this.scares.get(c) }, { ids: [p.id] });
  }

  // Walk into a mirror and come out somewhere else. There is no mirror at the other end, and nobody gets through the
  // same one twice.
  warp(p) {
    const { cellOf, centerOf } = this.maze, b = p.body, c = cellOf(b.x, b.z), i = this.maze.mirrors.findIndex((q) => q.cell === c);
    if (i < 0 || p.mirrors.has(i)) return false;
    const q = this.maze.mirrors[i], dx = q.x - b.x, dz = q.z - b.z, ahead = dx * DX[q.dir] + dz * DZ[q.dir], aside = Math.abs(dx * DZ[q.dir] + dz * DX[q.dir]);
    if (ahead > PLAYER_R + 0.12 || aside > 0.6) return false;

    const to = this.elsewhere(p, q), s = centerOf(to), y = this.openYaw(to);
    this.emit({ e: 'mirror', x: q.x, z: q.z }, { x: q.x, z: q.z, r: 12 });
    Object.assign(b, { x: s.x, z: s.z, vx: 0, vz: 0, y });
    p.mirrors.add(i); p.hist = []; p.cell = to;
    if (p.brain) p.brain.yaw = y;
    this.emit({ e: 'mirror', x: r2(s.x), z: r2(s.z) }, { x: s.x, z: s.z, r: 12 });
    this.emit({ e: 'warp', id: p.id, i, y: r3(y) }, { ids: [p.id] });
    return true;
  }

  // A tile to come out of the dark on: out of sight of `from`, and of everyone and everything else if that can be helped.
  elsewhere(p, from, beasts = SEE) {
    const { floor, mirrors, centerOf } = this.maze, far = (o, k, d = SEE) => { const s = centerOf(k); return Math.hypot(o.x - s.x, o.z - s.z) > d; };
    const away = floor.filter((k) => far(from, k) && this.toExit[k] > 6 && !mirrors.some((o) => o.cell === k) && !(this.varman.here && this.varman.cell === k));
    const quiet = away.filter((k) => this.living().every((o) => o === p || far(o.body, k)) && this.beasts().every((o) => far(o, k, beasts)));
    if (quiet.length) return this.rand.pick(quiet);
    const nearest = (k) => { const s = centerOf(k); return Math.min(99, ...this.beasts().map((o) => Math.hypot(o.x - s.x, o.z - s.z))); }, most = Math.max(...away.map(nearest));
    return this.rand.pick(away.filter((k) => nearest(k) > most - CELL));        // nowhere is quiet: as far from what hunts as it gets
  }

  // Up again after a first death: far from what did it, with one magazine and nothing else.
  revive(p) {
    const c = this.elsewhere(p, p.body, SEE * 1.7), s = this.maze.centerOf(c), y = this.openYaw(c);
    p.body = Object.assign(newBody(s.x, s.z, y, this.unlimited), this.unlimited ? {} : { r0: 0 });
    Object.assign(p, { alive: true, backAt: 0, hp: HP, how: '', hurtBy: -1, cell: c, hist: [], queue: [], noisyAt: -9, revealUntil: -9 });
    p.brain?.again();
    this.emit({ e: 'back', id: p.id }, { ids: this.players.filter((q) => q !== p).map((q) => q.id) });   // where is nobody else's business
    this.emit({ e: 'back', id: p.id, x: r2(s.x), z: r2(s.z), y: r3(y) }, { ids: [p.id] });
  }

  // Grout is found the moment a soldier has it in sight. Everyone's map shows it from then on, until somebody takes it.
  spot() {
    const near = (p, it) => Math.hypot(it.x - p.body.x, it.z - p.body.z) < SEE && clear(this.maze, p.body.x, p.body.z, it.x, it.z);
    this.items.forEach((it, i) => {
      if (it.k !== K_GROUT || it.gone || it.seen) return;
      const p = this.living().find((q) => near(q, it));
      if (p) { it.seen = true; this.emit({ e: 'found', id: p.id, i, x: r2(it.x), z: r2(it.z) }); }
    });
  }

  // Grout reaches the gate. The first rings it out to everyone, and the last one starts the siren.
  deliver(p) {
    const { gate, maze: { exit } } = this, at = { x: r2(exit.x), z: r2(exit.z) };
    p.body.sb = 0; gate.in++; p.brought = (p.brought || 0) + 1;
    this.emit({ e: 'gate', k: 'grout', id: p.id, n: gate.in, need: gate.need, first: gate.known ? 0 : 1, ...at });
    if (!gate.known) { gate.known = true; for (const q of this.players) if (q.brain) q.brain.goal = -1; }
    if (gate.in < gate.need) return;
    gate.openAt = this.t + GATE.siren;
    this.emit({ e: 'gate', k: 'siren', ...at });
    // The end of the round starts here: everything that hunts has heard it. Jobbed keeps to its rounds.
    const inside = { x: exit.x - DX[exit.dir] * CELL * 0.5, z: exit.z - DZ[exit.dir] * CELL * 0.5 };
    this.monster.lure(inside.x, inside.z); this.hod.lure(inside.x, inside.z);
    for (const a of this.abhisheks) a.noise(inside.x, inside.z, GATE.lure);
  }

  // `pace` is 2 walking, 3 running. Slower than that is silent. Nobody can tell a real step (id >= 0) from a ghost's (-1).
  footstep(id, x, z, pace) {
    const r = pace > 2 ? HEAR_RUN : HEAR_WALK;
    this.emit({ e: 'step', id, x: r2(x), z: r2(z), s: pace }, { x, z, r });
    for (const q of this.players) if (q.brain && q.alive) q.brain.hear('step', x, z, r, id);
  }

  // When a ghost may next send Hod after someone. Nobody can in the first part of a round.
  callAt(p) { return Math.max(p.markAt, HOD.from * this.mode.time); }

  // One tick of a dead player who was not eaten.
  haunt(p, cmd) {
    const b = p.body;
    stepGhost(b, cmd, this.maze);
    if (this.t - p.endT < GHOST.wait) return;
    if ((cmd.b & B_FIRE) && this.t >= this.callAt(p)) {
      const q = pointedAt(b, this.prey().map((l) => ({ x: l.body.x, z: l.body.z, p: l })));
      if (q) { p.markAt = this.t + GHOST.markEvery; this.hod.call(q.p, p.id); }
    }
    if ((cmd.b & B_ACT) && this.t >= p.stepsAt) {
      p.stepsAt = this.t + GHOST.stepsEvery;
      const dx = -Math.sin(b.y), dz = -Math.cos(b.y), far = Math.max(0, Math.min(9, rayWalls(this.maze, b.x, 1, b.z, dx, 0, dz, 9)) - 0.4);
      for (let i = 0; i < 6; i++) { const d = Math.min(i * 1.5, far); this.fakes.push({ t: this.t + i * 0.34, x: b.x + dx * d, z: b.z + dz * d }); }
      this.fakes.sort((u, v) => u.t - v.t);
    }
  }

  hurt(p, dmg, x, z) {
    p.hp -= dmg;
    this.emit({ e: 'hurt', x: r2(x), z: r2(z), d: dmg }, { ids: [p.id] });
  }

  fire(p, cmd) {
    const b = p.body, d = shotDir(b, p.id, cmd.s | 0 || this.tickNo), g = GUNS[b.w];
    p.shots++;
    p.shotAt = this.t;
    p.noisyAt = this.t;
    let best = rayWalls(this.maze, b.x, EYE, b.z, d.x, d.y, d.z, 80), what = 0, victim = null, head = false;
    if (d.y < -0.001) { const tf = EYE / -d.y; if (tf < best) best = tf; }
    if (best === Infinity) best = 60;

    // Aim at where the shooter saw people, up to 0.35 s ago.
    const rt = p.bot ? this.t : Math.min(this.t, Math.max(this.t - 0.35, cmd.rt));
    for (const q of this.players) {
      if (q === p || !q.alive || q.out) continue;
      const pos = at(q, rt);
      const th = raySphere(b.x, EYE, b.z, d, pos.x, 1.64, pos.z, 0.17);
      const tb = rayCyl(b.x, EYE, b.z, d, pos.x, pos.z, 0.31, 0, 1.48);
      const t = Math.min(th, tb);
      if (t < best) { best = t; victim = q; what = 1; head = th <= tb + 0.05; }
    }
    const mon = this.monster, hod = this.hod;
    let beast = mon, sore = false;                  // sore: the crawler's head or Hod's legs
    if (mon.awake) {
      const fx = -Math.sin(mon.yaw), fz = -Math.cos(mon.yaw);
      const th = raySphere(b.x, EYE, b.z, d, mon.x + fx * 0.17, mon.state === 'windup' ? 0.95 : 0.82, mon.z + fz * 0.17, 0.2), t = Math.min(th,
        raySphere(b.x, EYE, b.z, d, mon.x, 0.42, mon.z, 0.36),
        raySphere(b.x, EYE, b.z, d, mon.x - fx * 0.6, 0.25, mon.z - fz * 0.6, 0.3));
      if (t < best) { best = t; what = 2; victim = null; sore = th <= t + 0.05; }
    }
    if (hod.awake) {
      const [top, out] = { sit: [1.32, 0.73], windup: [2.15, 0.4], reel: [2.05, 0.33] }[hod.state] || [1.82, 0.72];      // how high its back is, and how far ahead its skull hangs
      const t = Math.min(rayCyl(b.x, EYE, b.z, d, hod.x, hod.z, 0.4, 0, top), raySphere(b.x, EYE, b.z, d, hod.x - Math.sin(hod.yaw) * out, top - 0.06, hod.z - Math.cos(hod.yaw) * out, 0.24));
      if (t < best) { best = t; what = 3; victim = null; beast = hod; sore = EYE + d.y * t < HOD.legY; }
    }
    for (const j of this.jobbed) {
      const t = rayCyl(b.x, EYE, b.z, d, j.x, j.z, 0.45, 0, 1.95);
      if (t < best) { best = t; what = 4; victim = null; beast = j; sore = false; }
    }
    for (const a of this.abhisheks) {
      if (!a.alive) continue;
      const low = a.state === 'rise' ? 0.7 : 0;      // still getting up
      const t = Math.min(rayCyl(b.x, EYE, b.z, d, a.x, a.z, 0.42, 0, 1.45 - low), raySphere(b.x, EYE, b.z, d, a.x, 1.6 - low, a.z, 0.2));
      if (t < best) { best = t; what = 5; victim = null; beast = a; sore = false; }
    }
    const end = [r2(b.x + d.x * best), r2(EYE + d.y * best), r2(b.z + d.z * best)];
    this.emit({ e: 'shot', id: p.id, w: b.w, x: r2(b.x), z: r2(b.z), y: r3(b.y), p: r3(b.p), to: end, hit: what }, { x: b.x, z: b.z, r: HEAR_SHOT });
    for (const q of this.players) if (q.brain && q.alive) q.brain.hear('shot', b.x, b.z, HEAR_SHOT * 0.5, p.id);
    if (!p.safe) { mon.noise(b.x, b.z, MON.hearShot); for (const a of this.abhisheks) a.noise(b.x, b.z); }       // Varman's song drowns it

    if (what > 1) { const down = beast.hit(g.dmg, sore, p.id); p.hits++; this.emit({ e: 'hit', m: 1, h: sore ? 1 : 0, k: down ? 1 : 0 }, { ids: [p.id] }); }
    if (victim) {
      p.hits++;
      const dmg = g.dmg * (head ? g.head : 1);
      victim.hurtBy = p.id;
      if (!p.bot) victim.brain?.enemies.add(p.id);   // bots start nothing, but they do not forget
      this.hurt(victim, dmg, b.x, b.z);
      const dead = victim.hp <= 0;
      this.emit({ e: 'hit', h: head ? 1 : 0, k: dead ? 1 : 0 }, { ids: [p.id] });
      if (dead) this.kill(victim, p, b.w ? 'rifle' : 'pistol', head);
    }
  }

  kill(victim, by, how, head = false, beast = how === 'hod' ? this.hod : this.monster) {
    victim.alive = false;
    victim.hp = 0;
    victim.endT = this.t;
    victim.how = how;
    victim.safe = false;
    const again = --victim.lives > 0;
    victim.backAt = again ? this.t + BACK : 0;
    victim.ghost = !again && how !== 'hod';         // Hod leaves nothing behind to haunt with
    if (by) by.killsN++;
    const b = victim.body;
    this.kills.push({ x: r2(b.x), z: r2(b.z), by: by ? by.id : -1, to: victim.id, t: r2(this.t), how });
    this.emit({ e: 'kill', by: by ? by.id : -1, to: victim.id, how, h: head ? 1 : 0, x: r2(b.x), z: r2(b.z), y: r2(b.y), again: again ? 1 : 0,
      a: by ? r3(Math.atan2(b.x - by.body.x, b.z - by.body.z)) : r3(beast.yaw + Math.PI) });
    this.dropAll(victim);
    if (how !== 'hod') this.spill(BODY_BULLETS, b.x, b.z);
    this.checkEnd();
  }

  // Bullets on the floor, for whoever walks over them first. Pointless in a round where nobody runs out.
  spill(n, x, z) {
    if (this.unlimited) return;
    const rot = this.rand() * 6.28;
    this.items.push({ k: K_BULLETS, n, x, z, rot, gone: false });
    this.emit({ e: 'drop', k: K_BULLETS, i: this.items.length - 1, x: r2(x), z: r2(z), rot: r2(rot) });
  }

  toss(p) {
    const f = new Thrown(this, p, this.items.length);
    this.items.push({ k: K_SABBAL, gone: true });   // it has a place in the list again before it lands
    this.flying.push(f);
    this.emit({ e: 'toss', id: p.id, i: f.i, x: r2(f.x), y: r2(f.y), z: r2(f.z), v: [r2(f.vx), r2(f.vy), r2(f.vz)] }, { x: f.x, z: f.z, r: 30 });
  }

  layDown(i, k, x, z, rot, by = -1) {
    this.items[i] = { k, x, z, rot, by, gone: false, seen: true, free: this.t + (k === K_SABBAL ? SABBAL.again : 0) };
    this.emit({ e: 'drop', k, i, x: r2(x), z: r2(z), rot: r2(rot) });
  }

  dropAll(p) {
    const b = p.body;
    if (p.out) return;
    if (b.sb) { const k = b.sb; b.sb = 0; this.layDown(this.items.push(null) - 1, k, b.x, b.z, b.y); }
    if (!b.has) return;                             // the rifle stays even when it is empty: it is the only light in here
    b.has = 0; b.w = 0;
    const it = { x: b.x, z: b.z, rot: b.y, m: b.m1, r: b.r1, gone: false };
    this.items.push(it);
    this.emit({ e: 'drop', i: this.items.length - 1, x: r2(it.x), z: r2(it.z), rot: r2(it.rot) });
  }

  ringBell(n) {
    const { exit, size, outside } = this.maze, [lo, hi] = BELL_ERROR[n].map((k) => k * size);
    let x = exit.x, z = exit.z;
    if (hi > 0) {
      for (let i = 0; i < 60; i++) {
        const a = this.rand() * Math.PI * 2, d = this.rand.range(lo, hi);
        x = exit.x + Math.cos(a) * d; z = exit.z + Math.sin(a) * d;
        if (!outside(x, z, 1)) break;
        x = Math.min(size, Math.max(0, x)); z = Math.min(size, Math.max(0, z));
      }
    }
    this.bells.push({ x: r2(x), z: r2(z) });
    this.emit({ e: 'bell', n, x: r2(x), z: r2(z) });
    for (const p of this.players) if (p.brain && p.alive) p.brain.hearBell(x, z, n);
  }

  checkEnd() {
    if (this.over) return;
    const inside = this.players.filter((p) => (p.alive || p.backAt) && !p.out), out = this.players.filter((p) => p.out), here = this.players.filter((p) => !p.left);
    if (this.firstOut && out.length) return this.finish('escape', [out[0].id]);
    if (!inside.length) return this.finish(out.length ? 'escape' : 'none', out.map((p) => p.id));
    if (here.length === 1 && this.players.length > 1) return this.finish('left', out.map((p) => p.id));     // everyone else has gone home: let them start again
    const people = this.players.filter((p) => !p.bot);
    const stay = (p) => p.ghost || (this.mode.spectate && !p.alive && !p.left);          // haunting it, or watching the end of it
    if (!inside.some((p) => !p.bot) && !people.some(stay) && !this.noHumansAt && !(this.playOn && !people.some((p) => p.out))) this.noHumansAt = this.t + 5;
  }

  finish(reason, winners) {
    if (this.over) return;
    winners = winners || this.players.filter((p) => p.out).map((p) => p.id);
    this.over = {
      e: 'end', reason, winners, t: r2(Math.max(0, this.t)),
      exit: this.maze.exit, bells: this.bells, kills: this.kills, gate: [this.gate.in, this.gate.need],
      players: this.players.map((p) => ({
        id: p.id, name: p.name, bot: p.bot, kills: p.killsN, brought: p.brought || 0, shots: p.shots, hits: p.hits, alive: p.alive, out: p.out,
        t: r2(p.alive && !p.out ? this.t : p.endT), how: p.alive && !p.out && reason === 'time' ? 'lost' : p.how, trail: p.trail,
      })),
      monster: this.monster.awake ? this.monster.trail : null,
      hod: this.hod.awake ? this.hod.trail : null,
    };
    this.emit(this.over);
  }

  snapshot(id) {
    const me = this.players[id], b = me.body, dead = (!me.alive && !me.backAt) || me.out;
    const watching = dead && !me.ghost;             // ghosts only sense who is near, spectators see everyone
    const pl = [];
    for (const p of this.players) {
      if (p === me || !p.alive || p.out) continue;
      const q = p.body, d = Math.hypot(q.x - b.x, q.z - b.z), seen = this.t < p.revealUntil;
      const lit = d < TORCH + 2 && ((b.w && !dead) || q.w);           // by my flashlight, or giving themselves away with theirs
      if (!watching && !seen && !lit && d > SEE + 3 && this.t - p.shotAt > 0.4) continue;
      pl.push([p.id, r3(q.x), r3(q.z), r3(q.y), r3(q.p), q.w, (seen ? 1 : 0) | (q.rl > 0 ? 2 : 0) | (q.sb === K_SABBAL ? 4 : q.sb === K_GROUT ? 8 : 0), r2(Math.hypot(q.vx, q.vz)), Math.max(0, Math.round(p.hp))]);
    }
    const s = {
      k: 's', t: Math.round(this.t * 10000) / 10000, ack: me.ack, me: packBody(b), hp: Math.max(0, Math.round(me.hp)),
      rv: this.t < me.revealUntil ? 1 : 0, n: this.living().length, pl, lv: me.lives,
    };
    const { gate } = this, vm = this.varman.tell(b, dead);
    s.gt = [gate.in, gate.need, gate.open ? 3 : gate.openAt ? 2 : gate.known ? 1 : 0, gate.openAt && !gate.open ? r2(gate.openAt - this.t) : 0];
    if (vm) s.vm = vm;
    if (me.safe) s.sf = 1;
    if (me.backAt) s.bk = r2(Math.max(0, me.backAt - this.t));
    if (me.ghost) s.g = [me.endT + GHOST.wait, this.callAt(me), me.stepsAt].map((t) => r2(Math.max(0, t - this.t)));
    if (dead) s.gh = this.players.filter((p) => p.ghost && p !== me).map((p) => [p.id, r2(p.body.x), r2(p.body.z)]);
    for (const [k, o, far] of [['mon', this.monster, 7 * CELL], ['hod', this.hod, 10 * CELL]]) {
      if (o.awake && (dead || Math.hypot(o.x - b.x, o.z - b.z) < far)) s[k] = [r3(o.x), r3(o.z), r3(o.yaw), o.state, r2(o.speed)];
    }
    const jb = this.jobbed.map((j) => (dead || Math.hypot(j.x - b.x, j.z - b.z) < 10 * CELL ? [r3(j.x), r3(j.z)] : 0));
    if (jb.some(Boolean)) s.jb = jb;
    const ab = this.abhisheks.filter((a) => dead || Math.hypot(a.x - b.x, a.z - b.z) < 8 * CELL).map((a) => [a.i, r2(a.x), r2(a.z), r2(a.yaw), a.state, r2(a.speed)]);
    if (ab.length) s.ab = ab;
    if (me.events.length) { s.ev = me.events; me.events = []; }
    return s;
  }

  // What a client needs to build the world before the first snapshot.
  intro(id) {
    return {
      k: 'start', seed: this.seed, big: this.mode.big, you: id, firstOut: this.firstOut, need: this.gate.need,
      players: this.players.map((p) => ({ id: p.id, name: p.name, bot: p.bot })),
    };
  }
}

function at(p, t) {
  const h = p.hist;
  if (!h.length || t >= h[h.length - 1].t) return p.body;
  for (let i = h.length - 1; i > 0; i--) {
    if (h[i - 1].t <= t) {
      const a = h[i - 1], b = h[i], k = (t - a.t) / (b.t - a.t || 1);
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    }
  }
  return h[0];
}

function raySphere(ox, oy, oz, d, cx, cy, cz, r) {
  const x = cx - ox, y = cy - oy, z = cz - oz, b = x * d.x + y * d.y + z * d.z;
  if (b < 0) return Infinity;
  const q = x * x + y * y + z * z - b * b;
  return q > r * r ? Infinity : Math.max(0, b - Math.sqrt(r * r - q));
}

function rayCyl(ox, oy, oz, d, cx, cz, r, y0, y1) {
  const x = ox - cx, z = oz - cz, a = d.x * d.x + d.z * d.z;
  if (a < 1e-9) return Infinity;
  const b = x * d.x + z * d.z, c = x * x + z * z - r * r, disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0) return c < 0 ? 0 : Infinity;
  const y = oy + d.y * t;
  if (y >= y0 && y <= y1) return t;
  if (y > y1 && d.y < 0) {                         // comes down onto the shoulders
    const t2 = (y1 - oy) / d.y, hx = x + d.x * t2, hz = z + d.z * t2;
    if (hx * hx + hz * hz <= r * r) return t2;
  }
  return Infinity;
}

