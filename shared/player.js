// One player's movement and weapon handling. The browser runs this to predict its own soldier,
// the server runs the same code to decide what really happened.
import { TICK, PLAYER_R, RUN, SNEAK, EYE, GUNS, B_FIRE, B_RELOAD, B_SNEAK, B_SWAP } from './constants.js';
import { collide } from './maze.js';

export function newBody(x, z, y = 0) {
  return {
    x, z, vx: 0, vz: 0, y, p: 0,
    w: 0,                      // weapon in hand
    has: 0,                    // carrying a rifle?
    m0: GUNS[0].mag, m1: 0, r1: 0,
    cd: 0, rl: 0,              // fire cooldown, reload time left
    tr: 0, bf: 0, sw: 0,       // trigger last tick, buffered click, swap key last tick
    sh: 0, st: 0,              // bloom (shots in a row), metres since last footstep
  };
}

const PRED_KEYS = Object.keys(newBody(0, 0));
export const packBody = (b) => PRED_KEYS.map((k) => Math.round(b[k] * 10000) / 10000);
export const unpackBody = (arr, into = {}) => { PRED_KEYS.forEach((k, i) => { into[k] = arr[i]; }); return into; };

const tmp = { x: 0, z: 0 };

// Advances one tick. Returns a bitfield: 1 fired, 2 footstep, 4 reload started, 8 dry click, 16 swapped.
export function stepBody(b, cmd, maze, frozen = false) {
  let ev = 0;
  b.y = cmd.y;
  b.p = cmd.p;
  const bits = cmd.b | 0;
  const sneak = (bits & B_SNEAK) !== 0;

  // --- move
  let mx = frozen ? 0 : cmd.mx, mz = frozen ? 0 : cmd.mz;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  const speed = sneak ? SNEAK : RUN;
  const s = Math.sin(b.y), c = Math.cos(b.y);
  const tx = (mx * c - mz * s) * speed, tz = (-mx * s - mz * c) * speed; // mz = +1 is forward
  const acc = (l > 0.01 ? 34 : 44) * TICK;
  const ax = tx - b.vx, az = tz - b.vz, al = Math.hypot(ax, az);
  if (al <= acc) { b.vx = tx; b.vz = tz; } else { b.vx += (ax / al) * acc; b.vz += (az / al) * acc; }
  const ox = b.x, oz = b.z;
  collide(maze, b.x + b.vx * TICK, b.z + b.vz * TICK, PLAYER_R, tmp);
  b.x = tmp.x; b.z = tmp.z;
  const moved = Math.hypot(b.x - ox, b.z - oz);
  if (moved / TICK < 0.25) b.st = Math.max(0, b.st - TICK); // standing still, or pushing into a wall
  else {
    b.st += moved;
    if (b.st >= (sneak ? 1.0 : 1.55)) { b.st = 0; ev |= 2; }
  }
  b.sp = moved / TICK;

  // --- weapon
  const trig = !frozen && (bits & B_FIRE) !== 0;
  const swap = (bits & B_SWAP) !== 0;
  if (swap && !b.sw && b.has) { b.w = 1 - b.w; b.rl = 0; b.cd = 0.32; b.bf = 0; b.sh = 0; ev |= 16; }
  b.sw = swap ? 1 : 0;

  let g = GUNS[b.w];
  const mag = b.w ? 'm1' : 'm0';
  if (b.cd > -TICK) b.cd -= TICK;
  b.bf = Math.max(0, b.bf - TICK);
  if (trig && !b.tr) b.bf = 0.13;                 // a click slightly early still counts
  b.sh = Math.max(0, b.sh - TICK * (b.w ? 9 : 5));

  if (b.rl > 0) {
    b.rl -= TICK;
    if (b.rl <= 0) {
      b.rl = 0;
      if (b.w) { const take = Math.min(g.mag - b.m1, b.r1); b.m1 += take; b.r1 -= take; }
      else b.m0 = g.mag;
    }
  }
  const wants = g.auto ? trig || b.bf > 0 : b.bf > 0;
  const canReload = b.rl <= 0 && b[mag] < g.mag && (b.w === 0 || b.r1 > 0);
  if (!frozen && canReload && ((bits & B_RELOAD) || (b[mag] === 0 && b.cd <= 0))) {
    b.rl = g.reload; b.bf = 0; ev |= 4;
  }
  if (b.w && b.m1 === 0 && b.r1 === 0 && b.cd <= 0) { // rifle is dry: drop it, back to the pistol
    b.w = 0; b.has = 0; b.cd = 0.35; b.bf = 0; b.rl = 0; ev |= 16 | 8;
    g = GUNS[0];
  } else if (wants && b.rl <= 0 && b.cd <= 0 && b[mag] > 0) {
    b[mag]--;
    b.cd += 1 / g.rate;
    b.bf = 0;
    b.sh = Math.min(b.sh + 1, 12);
    ev |= 1;
  }
  b.tr = trig ? 1 : 0;
  return ev;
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
