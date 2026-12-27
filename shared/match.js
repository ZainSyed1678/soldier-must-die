// One round of the game. Runs on the server for online rooms and in the browser for bot matches.
import {
  TICK, COUNTDOWN, ROUND_TIME, BELL_EVERY, BELL_ERROR, MONSTER_AT, REVEAL_TIME, HP, SIZE, EYE, GUNS, MON,
  HEAR_RUN, HEAR_SNEAK, HEAR_SHOT, SNEAK,
} from './constants.js';
import { rng, makeMaze, centerOf, cellOf, rayWalls, outside } from './maze.js';
import { newBody, packBody, stepBody, shotDir } from './player.js';
import { Monster } from './monster.js';
import { Bot } from './bots.js';

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const finite = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);

export class Match {
  // roster: [{ name, bot: false | 'easy' | 'normal' | 'hard' }]; index = player id
  // playOn: bots finish the round among themselves once every person is dead (solo spectating).
  constructor({ seed, roster, firstOut = true, playOn = false }) {
    this.playOn = playOn;
    this.seed = seed >>> 0;
    this.rand = rng(this.seed ^ 0x5bd1e995);
    this.maze = makeMaze(this.seed);
    this.firstOut = firstOut;
    this.t = -COUNTDOWN;
    this.tickNo = 0;
    this.over = null;
    this.bells = [];
    this.kills = [];
    this.noHumansAt = 0;
    this.items = this.maze.items.map((i) => ({ ...i, m: 30, r: GUNS[1].reserve, gone: false }));
    this.players = roster.map((r, id) => {
      const s = centerOf(this.maze.spawns[id]);
      const body = newBody(s.x, s.z, this.openYaw(this.maze.spawns[id]));
      return {
        id, name: r.name, bot: !!r.bot, body, hp: HP, alive: true, out: false, left: false,
        killsN: 0, shots: 0, hits: 0, revealUntil: -9, shotAt: -9, noisyAt: -9, hurtBy: -1,
        queue: [], bank: 10, ack: 0, hist: [], events: [], trail: [], endT: 0, how: '',
      };
    });
    this.monster = new Monster(this);
    roster.forEach((r, id) => { if (r.bot) this.players[id].brain = new Bot(this, this.players[id], r.bot); });
  }

  openYaw(c) { // face a corridor, not a wall
    const w = this.maze.walls[c];
    for (const d of [0, 1, 2, 3]) if (!((w >> d) & 1)) return [0, -Math.PI / 2, Math.PI, Math.PI / 2][d];
    return 0;
  }

  living() { return this.players.filter((p) => p.alive && !p.out); }

  // Queue an event. `near` limits who hears about it: { x, z, r } or { ids: [...] }.
  emit(ev, near) {
    for (const p of this.players) {
      if (p.bot) continue;
      if (near) {
        const watching = !p.alive || p.out;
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
        y: finite(c[3], -1e4, 1e4), p: finite(c[4], -1.55, 1.55), b: c[5] & 15, rt: finite(c[6], -10, 1000),
      });
    }
  }

  leave(id) {
    const p = this.players[id];
    if (!p) return;
    p.left = true;
    if (p.alive && !p.out && !this.over) {
      p.alive = false; p.endT = this.t; p.how = 'left';
      this.emit({ e: 'left', id });
      this.dropRifle(p);
      this.checkEnd();
    }
  }

  tick() {
    if (this.over) return;
    this.t += TICK;
    this.tickNo++;
    const frozen = this.t < 0;

    for (const p of this.players) {
      if (!p.alive || p.out) continue;
      if (p.bot) {
        if (!frozen) this.step(p, p.brain.tick(TICK), false);
      } else {
        p.bank = Math.min(p.bank + 1, 25);
        let n = 0;
        while (p.queue.length && p.bank >= 1 && (n === 0 || p.queue.length > 4) && n < 3 && p.alive && !p.out) {
          const c = p.queue.shift();
          p.bank--; n++;
          p.ack = c.s;
          this.step(p, c, frozen);
        }
        if (!n) p.body.sp = 0;
      }
      if (this.over) return;
      p.hist.push({ t: this.t, x: p.body.x, z: p.body.z });
      if (p.hist.length > 40) p.hist.shift();
    }
    if (frozen) return;

    this.monster.tick();
    if (this.over) return;

    const bell = this.bells.length;
    if (bell < 3 && this.t >= (bell + 1) * BELL_EVERY) this.ringBell(bell);
    if (this.t >= MONSTER_AT) this.monster.wake('time');

    if (this.tickNo % 24 === 0) {
      for (const p of this.living()) p.trail.push(Math.round(p.body.x * 10), Math.round(p.body.z * 10));
      if (this.monster.awake) this.monster.trail.push(Math.round(this.monster.x * 10), Math.round(this.monster.z * 10));
    }
    if (this.t >= ROUND_TIME) this.finish('time');
    else if (this.noHumansAt && this.t > this.noHumansAt) this.finish('bots');
  }

  step(p, cmd, frozen) {
    const b = p.body;
    const ev = stepBody(b, cmd, this.maze, frozen);
    if (b.sp > 0.4) p.noisyAt = this.t;
    if (ev & 2) {
      const sneak = b.sp <= SNEAK + 0.3, r = sneak ? HEAR_SNEAK : HEAR_RUN;
      this.emit({ e: 'step', id: p.id, x: r2(b.x), z: r2(b.z), s: sneak ? 1 : 0 }, { x: b.x, z: b.z, r });
      for (const q of this.players) if (q.brain && q.alive) q.brain.hear('step', b.x, b.z, r, p.id);
    }
    if (ev & 4) this.emit({ e: 'reload', id: p.id, w: b.w, x: r2(b.x), z: r2(b.z) }, { x: b.x, z: b.z, r: 9 });
    if (ev & 1) this.fire(p, cmd);

    if (outside(b.x, b.z, 0.9)) {
      p.out = true; p.endT = this.t; p.how = 'escaped';
      this.emit({ e: 'escape', id: p.id });
      this.checkEnd();
      return;
    }
    if (frozen) return;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.gone || Math.hypot(it.x - b.x, it.z - b.z) > 0.95) continue;
      if (b.has && b.r1 >= GUNS[1].reserve) continue;
      it.gone = true;
      if (b.has) b.r1 = Math.min(60, b.r1 + it.m + it.r);
      else { b.has = 1; b.w = 1; b.m1 = it.m; b.r1 = it.r; b.rl = 0; b.cd = 0.4; b.bf = 0; b.sh = 0; }
      p.revealUntil = this.t + REVEAL_TIME;
      this.emit({ e: 'pick', id: p.id, i, x: r2(it.x), z: r2(it.z) });
    }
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
    const mon = this.monster;
    if (mon.awake) {
      const fx = -Math.sin(mon.yaw), fz = -Math.cos(mon.yaw);
      const t = Math.min(
        raySphere(b.x, EYE, b.z, d, mon.x + fx * 0.35, 0.62, mon.z + fz * 0.35, 0.24),
        raySphere(b.x, EYE, b.z, d, mon.x, 0.42, mon.z, 0.36),
        raySphere(b.x, EYE, b.z, d, mon.x - fx * 0.6, 0.25, mon.z - fz * 0.6, 0.3));
      if (t < best) { best = t; what = 2; victim = null; }
    }
    const end = [r2(b.x + d.x * best), r2(EYE + d.y * best), r2(b.z + d.z * best)];
    this.emit({ e: 'shot', id: p.id, w: b.w, x: r2(b.x), z: r2(b.z), y: r3(b.y), p: r3(b.p), to: end, hit: what }, { x: b.x, z: b.z, r: HEAR_SHOT });
    for (const q of this.players) if (q.brain && q.alive) q.brain.hear('shot', b.x, b.z, HEAR_SHOT * 0.5, p.id);
    mon.noise(b.x, b.z, MON.hearShot);

    if (what === 2) { mon.hit(g.dmg); p.hits++; this.emit({ e: 'hit', m: 1 }, { ids: [p.id] }); }
    if (victim) {
      p.hits++;
      const dmg = g.dmg * (head ? g.head : 1);
      victim.hp -= dmg;
      victim.hurtBy = p.id;
      const dead = victim.hp <= 0;
      this.emit({ e: 'hit', h: head ? 1 : 0, k: dead ? 1 : 0 }, { ids: [p.id] });
      this.emit({ e: 'hurt', x: r2(b.x), z: r2(b.z), d: dmg }, { ids: [victim.id] });
      if (dead) this.kill(victim, p, b.w ? 'rifle' : 'pistol', head);
    }
  }

  kill(victim, by, how, head = false) {
    victim.alive = false;
    victim.hp = 0;
    victim.endT = this.t;
    victim.how = how;
    if (by) by.killsN++;
    const b = victim.body;
    this.kills.push({ x: r2(b.x), z: r2(b.z), by: by ? by.id : -1, to: victim.id, t: r2(this.t), how });
    this.emit({ e: 'kill', by: by ? by.id : -1, to: victim.id, how, h: head ? 1 : 0, x: r2(b.x), z: r2(b.z), y: r2(b.y),
      a: by ? r3(Math.atan2(b.x - by.body.x, b.z - by.body.z)) : r3(this.monster.yaw + Math.PI) });
    this.dropRifle(victim);
    this.checkEnd();
    if (!this.over) this.monster.wake('kill');
  }

  dropRifle(p) {
    const b = p.body;
    if (!b.has || b.m1 + b.r1 <= 0 || p.out) return;
    b.has = 0;
    const it = { x: b.x, z: b.z, rot: b.y, m: b.m1 || Math.min(30, b.r1), r: b.m1 ? b.r1 : Math.max(0, b.r1 - 30), gone: false };
    this.items.push(it);
    this.emit({ e: 'drop', i: this.items.length - 1, x: r2(it.x), z: r2(it.z), rot: r2(it.rot) });
  }

  ringBell(n) {
    const { exit } = this.maze, [lo, hi] = BELL_ERROR[n];
    let x = exit.x, z = exit.z;
    if (hi > 0) {
      for (let i = 0; i < 60; i++) {
        const a = this.rand() * Math.PI * 2, d = this.rand.range(lo, hi);
        x = exit.x + Math.cos(a) * d; z = exit.z + Math.sin(a) * d;
        if (!outside(x, z, 1)) break;
        x = Math.min(SIZE, Math.max(0, x)); z = Math.min(SIZE, Math.max(0, z));
      }
    }
    this.bells.push({ x: r2(x), z: r2(z) });
    this.emit({ e: 'bell', n, x: r2(x), z: r2(z) });
    for (const p of this.players) if (p.brain && p.alive) p.brain.hearBell(x, z, n);
  }

  checkEnd() {
    if (this.over) return;
    const inside = this.living(), out = this.players.filter((p) => p.out);
    if (this.firstOut && out.length) return this.finish('escape', [out[0].id]);
    if (!inside.length) return this.finish(out.length ? 'escape' : 'none', out.map((p) => p.id));
    if (inside.length === 1 && !out.length && this.players.length > 1) return this.finish('last', [inside[0].id]);
    const people = this.players.filter((p) => !p.bot);
    if (!inside.some((p) => !p.bot) && !this.noHumansAt && !(this.playOn && !people.some((p) => p.out))) this.noHumansAt = this.t + 5;
  }

  finish(reason, winners) {
    if (this.over) return;
    winners = winners || this.players.filter((p) => p.out).map((p) => p.id);
    this.over = {
      e: 'end', reason, winners, t: r2(Math.max(0, this.t)),
      exit: this.maze.exit, bells: this.bells, kills: this.kills,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, bot: p.bot, kills: p.killsN, shots: p.shots, hits: p.hits, alive: p.alive, out: p.out,
        t: r2(p.alive && !p.out ? this.t : p.endT), how: p.alive && !p.out && reason === 'time' ? 'lost' : p.how, trail: p.trail,
      })),
      monster: this.monster.awake ? this.monster.trail : null,
    };
    this.emit(this.over);
  }

  snapshot(id) {
    const me = this.players[id], b = me.body, watching = !me.alive || me.out;
    const pl = [];
    for (const p of this.players) {
      if (p === me || !p.alive || p.out) continue;
      const q = p.body, d = Math.hypot(q.x - b.x, q.z - b.z), seen = this.t < p.revealUntil;
      if (!watching && !seen && d > 13 && this.t - p.shotAt > 0.4) continue;
      pl.push([p.id, r3(q.x), r3(q.z), r3(q.y), r3(q.p), q.w, (seen ? 1 : 0) | (q.rl > 0 ? 2 : 0), r2(Math.hypot(q.vx, q.vz)), watching ? p.hp : 0]);
    }
    const mon = this.monster;
    const s = {
      k: 's', t: Math.round(this.t * 10000) / 10000, ack: me.ack, me: packBody(b), hp: Math.max(0, Math.round(me.hp)),
      rv: this.t < me.revealUntil ? 1 : 0, n: this.living().length, pl,
    };
    if (mon.awake && (watching || Math.hypot(mon.x - b.x, mon.z - b.z) < 26)) s.mon = [r3(mon.x), r3(mon.z), r3(mon.yaw), mon.state, r2(mon.speed)];
    if (me.events.length) { s.ev = me.events; me.events = []; }
    return s;
  }

  // What a client needs to build the world before the first snapshot.
  intro(id) {
    return {
      k: 'start', seed: this.seed, you: id, firstOut: this.firstOut,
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

export { cellOf };
