// One player's movement and weapon handling. The browser runs this to predict its own soldier,
// the server runs the same code to decide what really happened.
import { TICK, PLAYER_R, WALK, RUN, SLOW, RUN_FOR, REST_FOR, EYE, GUNS, GHOST, K_GROUT, B_FIRE, B_RELOAD, B_SLOW, B_SWAP, B_RUN, B_THROW } from './constants.js';
import { collide } from './maze.js';

export function newBody(x, z, y = 0, unlimited = false) {
  return {
    x, z, vx: 0, vz: 0, y, p: 0,
    w: 0,                      // weapon in hand
    has: 0,                    // carrying a rifle?
    m0: GUNS[0].mag, r0: GUNS[0].reserve, m1: 0, r1: 0,
    inf: unlimited ? 1 : 0,    // spare magazines never run out
    cd: 0, rl: 0,              // fire cooldown, reload time left
    tr: 0, bf: 0, sw: 0,       // trigger last tick, buffered click, swap key last tick
    sh: 0, st: 0,              // bloom (shots in a row), metres since last footstep
    sta: 1, wd: 0,             // stamina 0..1, and winded: no running until it is full again
    sb: 0, tw: 0,              // carrying K_SABBAL, K_GROUT or nothing. And the throw key last tick
  };
}

// How hard someone is moving: 0 still, 1 walking slowly, 2 walking, 3 running. The first two make no sound.
export const paceOf = (sp) => (sp < 0.4 ? 0 : sp <= SLOW + 0.4 ? 1 : sp <= WALK + 0.4 ? 2 : 3);

const PRED_KEYS = Object.keys(newBody(0, 0));
export const packBody = (b) => PRED_KEYS.map((k) => Math.round(b[k] * 10000) / 10000);
export const unpackBody = (arr, into = {}) => { PRED_KEYS.forEach((k, i) => { into[k] = arr[i]; }); return into; };

const tmp = { x: 0, z: 0 };

// Advances one tick. Returns a bitfield: 1 fired, 2 footstep, 4 reload started, 8 dry click, 16 swapped, 32 threw the sabbal,
// 64 put down the grout.
export function stepBody(b, cmd, maze, frozen = false) {
  let ev = 0;
  b.y = cmd.y;
  b.p = cmd.p;
  const bits = cmd.b | 0;
  const slow = (bits & B_SLOW) !== 0;

  // --- move
  let mx = frozen ? 0 : cmd.mx, mz = frozen ? 0 : cmd.mz;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  const run = (bits & B_RUN) !== 0 && !slow && l > 0.01 && !b.wd && b.sta > 0;
  if (run) { b.sta = Math.max(0, b.sta - TICK / RUN_FOR); if (b.sta <= 0) b.wd = 1; }
  else { b.sta = Math.min(1, b.sta + TICK / REST_FOR); if (b.sta >= 1) b.wd = 0; }
  const speed = slow ? SLOW : run ? RUN : WALK;
  const s = Math.sin(b.y), c = Math.cos(b.y);
  const tx = (mx * c - mz * s) * speed, tz = (-mx * s - mz * c) * speed; // mz = +1 is forward
  const acc = (l > 0.01 ? 34 : 44) * TICK;
  const ax = tx - b.vx, az = tz - b.vz, al = Math.hypot(ax, az);
  if (al <= acc) { b.vx = tx; b.vz = tz; } else { b.vx += (ax / al) * acc; b.vz += (az / al) * acc; }
  const ox = b.x, oz = b.z;
  collide(maze, b.x + b.vx * TICK, b.z + b.vz * TICK, PLAYER_R, tmp);
  b.x = tmp.x; b.z = tmp.z;
  const moved = Math.hypot(b.x - ox, b.z - oz);
  b.sp = moved / TICK;
  if (paceOf(b.sp) < 2) b.st = Math.max(0, b.st - TICK);   // standing still, going slowly, or pushing into a wall
  else {
    b.st += moved;
    if (b.st >= (run ? 1.6 : 1.3)) { b.st = 0; ev |= 2; }
  }

  // --- weapon
  const trig = !frozen && (bits & B_FIRE) !== 0;
  const swap = (bits & B_SWAP) !== 0;
  if (swap && !b.sw && b.has) { b.w = 1 - b.w; b.rl = 0; b.cd = 0.32; b.bf = 0; b.sh = 0; ev |= 16; }
  b.sw = swap ? 1 : 0;
  const toss = !frozen && (bits & B_THROW) !== 0;
  if (toss && !b.tw && b.sb) { ev |= b.sb === K_GROUT ? 64 : 32; b.sb = 0; }
  b.tw = toss ? 1 : 0;

  const g = GUNS[b.w], mag = b.w ? 'm1' : 'm0', spare = b.w ? 'r1' : 'r0';
  if (trig && !b.tr && b[mag] === 0 && b[spare] === 0) ev |= 8;
  if (b.cd > -TICK) b.cd -= TICK;
  b.bf = Math.max(0, b.bf - TICK);
  if (trig && !b.tr) b.bf = 0.13;                 // a click slightly early still counts
  b.sh = Math.max(0, b.sh - TICK * (b.w ? 9 : 5));

  if (b.rl > 0) {
    b.rl -= TICK;
    if (b.rl <= 0) {
      b.rl = 0;
      const take = Math.min(g.mag - b[mag], b[spare]);
      b[mag] += take;
      if (!b.inf) b[spare] -= take;
    }
  }
  const wants = g.auto ? trig || b.bf > 0 : b.bf > 0;
  const canReload = b.rl <= 0 && b[mag] < g.mag && b[spare] > 0;
  if (!frozen && canReload && ((bits & B_RELOAD) || (b[mag] === 0 && b.cd <= 0))) {
    b.rl = g.reload; b.bf = 0; ev |= 4;
  }
  if (wants && b.rl <= 0 && b.cd <= 0 && b[mag] > 0) {
    b[mag]--;
    b.cd += 1 / g.rate;
    b.bf = 0;
    b.sh = Math.min(b.sh + 1, 12);
    ev |= 1;
  }
  b.tr = trig ? 1 : 0;
  return ev;
}

// A ghost drifts. No footsteps, no weapon, and walls are only a suggestion.
export function stepGhost(b, cmd, maze) {
  b.y = cmd.y;
  b.p = cmd.p;
  let { mx, mz } = cmd;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  const s = Math.sin(b.y), c = Math.cos(b.y), k = 1 - Math.exp(-7 * TICK);
  b.vx += ((mx * c - mz * s) * GHOST.speed - b.vx) * k;
  b.vz += ((-mx * s - mz * c) * GHOST.speed - b.vz) * k;
  const lim = (v) => Math.min(maze.size - 0.5, Math.max(0.5, v));
  tmp.x = lim(b.x + b.vx * TICK); tmp.z = lim(b.z + b.vz * TICK);
  if (!GHOST.throughWalls) collide(maze, tmp.x, tmp.z, PLAYER_R, tmp);
  b.sp = Math.hypot(tmp.x - b.x, tmp.z - b.z) / TICK;
  b.x = tmp.x; b.z = tmp.z;
}

// Who is this ghost looking at? The living show through walls to the dead, so walls do not matter.
// `list` holds anything with x and z.
export function pointedAt(b, list) {
  let best = null, near = GHOST.aim;
  for (const q of list) {
    const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz);
    if (d > GHOST.reach) continue;
    const a = Math.atan2(-dx, -dz) - b.y, off = d < 0.8 ? 0 : Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (off < near) { near = off; best = q; }
  }
  return best;
}

// Same spread on both ends: it depends only on who fired and which command it was.
export function shotDir(b, id, seq) {
  const g = GUNS[b.w];
  const amt = Math.min(g.maxSpread, g.spread + g.bloom * Math.max(0, b.sh - 1) + (b.sp > 1 ? 0.006 : 0));
  let h = Math.imul(seq + 1, 0x9e3779b1) ^ Math.imul(id + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
  const u = ((h >>> 0) % 65536) / 65536;
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39); h ^= h >>> 15;
  const v = ((h >>> 0) % 65536) / 65536;
  const r = amt * Math.sqrt(u), a = v * Math.PI * 2;
  const y = b.y + r * Math.cos(a), p = b.p + r * Math.sin(a);
  return { x: -Math.sin(y) * Math.cos(p), y: Math.sin(p), z: -Math.cos(y) * Math.cos(p), oy: EYE };
}
