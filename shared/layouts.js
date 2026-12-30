// The layouts of the bigger maze. Every round takes one at random. They are made for 27 tiles a side.
//
// A layout only says what it looks like: `id` names the corridor or room a tile belongs to, and there is a wall wherever that
// name changes. `cut` puts one inside a corridor, east (1) or south (2) of a tile. `build` does the rest, the same way for all
// of them and different every round: it opens the ways through, adds the dead ends and picks the gate, by the rules in LAYOUT.
import { LAYOUT } from './constants.js';

const DIRS = [0, 1, 2, 3], floor = Math.floor, abs = Math.abs, max = Math.max, min = Math.min;
const isBlind = (w) => w === 7 || w === 11 || w === 13 || w === 14;               // three walls: a dead end
const wallIn = ({ neighbor }, walls) => (c, d, on) => { const o = neighbor(c, d); for (const [q, e] of [[c, d], [o, (d + 2) % 4]]) if (q >= 0) walls[q] = on ? walls[q] | (1 << e) : walls[q] & ~(1 << e); };
const shuffle = (r, a) => { for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const endsIn = (n) => Math.round((n * n) / LAYOUT.ends);
const yardOf = (n) => { const a = (n - LAYOUT.yard) / 2, side = [...Array(LAYOUT.yard).keys()].map((i) => a + i); return side.flatMap((z) => side.map((x) => z * n + x)); };

// The tile on every side of every tile, -1 past the edge: looked up instead of worked out, because all of this asks for it a lot.
const nextTo = {};
const sides = (g) => (nextTo[g.n] ??= Int16Array.from({ length: g.n * g.n * 4 }, (_, i) => g.neighbor(i >> 2, i & 3)));

// Everything that hangs on a single way in, as [the tile before it, the tile after it, tiles behind it]. Goes through the whole
// maze once, and is asked for thousands of times, so it keeps its lists and does not call itself.
const lists = {};
function hanging(g, walls) {
  const all = walls.length, next = sides(g), { depth, low, size, from, turn } = (lists[all] ??= Object.fromEntries(['depth', 'low', 'size', 'from', 'turn'].map((k) => [k, new Int16Array(all)]))), found = [];
  depth.fill(0); turn.fill(0);
  let seen = 1, c = 0;
  depth[0] = low[0] = size[0] = 1; from[0] = -1;
  while (c >= 0) {
    if (turn[c] < 4) {
      const d = turn[c]++, o = (walls[c] >> d) & 1 ? -1 : next[4 * c + d];
      if (o < 0 || o === from[c]) continue;
      if (depth[o]) { if (depth[o] < low[c]) low[c] = depth[o]; continue; }
      depth[o] = low[o] = ++seen; size[o] = 1; from[o] = c; c = o;
      continue;
    }
    const p = from[c];
    if (p >= 0) { size[p] += size[c]; if (low[c] < low[p]) low[p] = low[c]; if (low[c] > depth[p]) found.push([p, c, size[c]]); }
    c = p;
  }
  return { whole: seen === all, found: found.map(([a, b, s]) => (s * 2 <= seen ? [a, b, s] : [b, a, seen - s])) };
}
// The most tiles behind a single way in. Everywhere else there is another way round. Infinity: something is cut off.
export function deepest(g, walls) { const { whole, found } = hanging(g, walls); return whole ? max(0, ...found.map((f) => f[2])) : Infinity; }

// Steps from one tile to every other, -1 where you cannot get to.
function steps(g, walls, from) {
  const far = new Int16Array(walls.length).fill(-1), q = new Int16Array(walls.length), next = sides(g);
  far[from] = 0; q[0] = from;
  for (let i = 0, k = 1; i < k; i++) for (let c = q[i], d = 0; d < 4; d++) { const o = (walls[c] >> d) & 1 ? -1 : next[4 * c + d]; if (o >= 0 && far[o] < 0) { far[o] = far[c] + 1; q[k++] = o; } }
  return far;
}
// The steps between two places, on average. Every 40th tile is enough to tell.
function walk(g, walls) {
  let sum = 0, k = 0;
  for (let c = 0; c < walls.length; c += 40) { for (const s of steps(g, walls, c)) sum += s; k += walls.length; }
  return sum / k;
}
// Four tiles with no wall between them, by their north-west one.
const square = (n, walls, c) => c >= 0 && c % n < n - 1 && c < n * (n - 1) && !(walls[c] & 6) && !(walls[c + n + 1] & 9);
// Would this way through lie right beside another opening and make one wide hole of the two?
function widens({ n }, walls, wall, [c, d]) {
  wall(c, d, false);
  const wide = square(n, walls, c) || square(n, walls, d === 1 ? c - n : c - 1);
  wall(c, d, true);
  return wide;
}
// How many ways round there are. Those four tiles are one place and not a way round.
function loops({ n }, walls) {
  let k = 1 - walls.length;
  for (let c = 0; c < walls.length; c++) k += !(walls[c] & 2) + !(walls[c] & 4) - square(n, walls, c);
  return k;
}
// Every place wider than a corridor, as a list of tiles.
export function roomsOf({ n }, walls) {
  const of = new Map();
  for (let c = 0; c < walls.length; c++) {
    if (!square(n, walls, c)) continue;
    const all = new Set([c, c + 1, c + n, c + n + 1].flatMap((q) => [q, ...(of.get(q) ?? [])]));
    for (const q of all) of.set(q, all);
  }
  return [...new Set(of.values())].map((s) => [...s].sort((a, b) => a - b));
}

// Walls across the corridors make the dead ends. One is kept only if every way round it stays short, if it makes one dead end
// and not two back to back, and if that is not next to another.
// `long` asks for ones you have to walk into, and settles for less as the tries run out.
function deadEnds(r, g, walls, tries, choose, long = 0) {
  const wall = wallIn(g, walls), ends = [], blind = (c) => isBlind(walls[c]), all = tries, next = sides(g), never = new Uint8Array(4 * walls.length);
  const length = (c) => {                          // tiles from the end to the first fork
    for (let before = -1, k = 0; ; k++) {
      const on = DIRS.filter((d) => !((walls[c] >> d) & 1)).map((d) => next[4 * c + d]).filter((o) => o !== before);
      if (on.length !== 1) return k;
      before = c; [c] = on;
    }
  };
  for (; ends.length < endsIn(g.n) && tries > 0; tries--) {
    const [c, d] = choose(), o = g.neighbor(c, d);
    if (o < 0 || (walls[c] >> d) & 1 || never[4 * c + d]) continue;
    wall(c, d, true);
    const made = [c, o].filter(blind);
    if (made.length === 1 && !ends.some((e) => !blind(e) || g.crow(e, made[0]) < LAYOUT.apart) && length(made[0]) >= Math.ceil((long * tries) / all)) {
      if (deepest(g, walls) <= LAYOUT.deep) { ends.push(made[0]); continue; }
      never[4 * c + d] = never[4 * o + ((d + 2) % 4)] = 1;                          // more walls will not make this one any better
    }
    wall(c, d, false);
  }
}
function gate(r, { n, cellIdx }, walls) {
  const side = r.int(4), i = 2 + r.int(n - 4), exitCell = [cellIdx(i, 0), cellIdx(n - 1, i), cellIdx(i, n - 1), cellIdx(0, i)][side];
  walls[exitCell] &= ~(1 << side);
  return { walls, solid: null, exitCell, side, yard: yardOf(n) };
}

function build(r, g, { id, cut = () => false }, fussy) {
  const { n, neighbor } = g, ends = endsIn(n), all = n * n, walls = new Uint8Array(all), wall = wallIn(g, walls), yard = new Set(yardOf(n));
  // Turned and mirrored at random, so a layout does not always lie the same way.
  const turn = r.int(8), spot = (c) => { const x = turn & 1 ? n - 1 - (c % n) : c % n, z = turn & 2 ? n - 1 - floor(c / n) : floor(c / n); return turn & 4 ? [z, x] : [x, z]; };
  const name = Array.from(walls, (_, c) => (yard.has(c) ? 'yard' : id(...spot(c)))), other = ([c, d]) => neighbor(c, d);
  const between = [], inside = [], corridors = [];  // the walls that may get a way through, and what is open, each as [tile, direction]
  for (let c = 0; c < all; c++) for (const d of DIRS) {
    const o = neighbor(c, d);
    if (o < 0) { wall(c, d, true); continue; }
    if (d !== 1 && d !== 2) continue;
    const [x, z] = spot(c), [X, Z] = spot(o), same = name[c] === name[o];
    if (same && (yard.has(c) || !cut(min(x, X), min(z, Z), x === X ? 2 : 1))) { corridors.push([c, d]); continue; }
    wall(c, d, true); (same ? inside : between).push([c, d]);
  }
  const every = [...shuffle(r, between), ...shuffle(r, inside)], beside = new Uint8Array(all);
  const open = (w) => { wall(...w, false); for (const q of [w[0], other(w)]) for (let z = max(0, floor(q / n) - 1); z <= min(n - 1, floor(q / n) + 1); z++) for (let x = max(0, (q % n) - 1); x <= min(n - 1, (q % n) + 1); x++) beside[z * n + x] = 1; };
  const shut = ([c, d]) => (walls[c] >> d) & 1, clear = (w) => !beside[w[0]] && !beside[other(w)];     // no other way through beside it

  // First: you can get everywhere.
  const group = new Int16Array(all).fill(-1);
  for (let c = 0; c < all; c++) if (group[c] < 0) steps(g, walls, c).forEach((s, o) => { if (s >= 0) group[o] = c; });
  for (const apart of [true, false]) for (const w of every) {
    const a = group[w[0]], b = group[other(w)];
    if (a !== b && (!apart || clear(w))) { open(w); group.forEach((v, c) => { if (v === b) group[c] = a; }); }
  }
  // Then: nothing hangs on a single way in. The smallest piece that does gets a second one, from its dead end if it has one.
  for (let { found } = hanging(g, walls); found.length; { found } = hanging(g, walls)) {
    const [from, to] = found.reduce((a, b) => (b[2] < a[2] ? b : a)), d = DIRS.find((k) => neighbor(from, k) === to);
    wall(from, d, true); const piece = steps(g, walls, to); wall(from, d, false);
    const worth = (w) => 4 * (isBlind(walls[w[0]]) + isBlind(walls[other(w)])) + 2 * clear(w) - 16 * widens(g, walls, wall, w);
    open(every.filter((w) => shut(w) && piece[w[0]] >= 0 !== piece[other(w)] >= 0).reduce((a, b) => (worth(b) > worth(a) ? b : a)));
  }
  // Then more ways round, each where it saves the longest walk, while walks stay long. Every dead end takes one away again.
  while (loops(g, walls) < ends + (walk(g, walls) < LAYOUT.walk ? LAYOUT.least : LAYOUT.loops)) {
    const can = [between, inside].map((l) => l.filter((w) => shut(w) && clear(w))).find((l) => l.length);
    if (!can) break;
    const some = shuffle(r, can).slice(0, 12), saves = some.map((w) => steps(g, walls, w[0])[other(w)]);
    open(some[saves.indexOf(max(...saves))]);
  }
  // Or fewer, where there are so many that every walk is a short one. The ones that save the most go, and rooms stay whole.
  const fork = (c) => !(walls[c] & (walls[c] - 1));  // one wall at most. Closing a way out of any other tile makes a dead end
  const passage = ([c, d]) => !shut([c, d]) && fork(c) && fork(other([c, d])) && !yard.has(c) && !square(n, walls, c) && !square(n, walls, d === 1 ? c - n : c - 1);
  while (loops(g, walls) > ends + LAYOUT.least && walk(g, walls) < LAYOUT.walk) {
    const can = shuffle(r, every.concat(corridors).filter(passage)), saves = (w) => { wall(...w, true); const s = steps(g, walls, w[0])[other(w)]; wall(...w, false); return s; };
    const goes = [can.slice(0, 30).map((w) => [saves(w), w]).sort((a, b) => b[0] - a[0]).map(([, w]) => w), can.slice(30)].flat().find((w) => { wall(...w, true); if (!hanging(g, walls).found.length) return true; wall(...w, false); return false; });
    if (!goes) break;
  }
  const free = [...walls.keys()].filter((c) => !yard.has(c));
  deadEnds(r, g, walls, 4000, () => [r.pick(free), r.int(4)], LAYOUT.long);
  const made = gate(r, g, walls);
  return !fussy || (walls.filter(isBlind).length >= ends - 3 && roomsOf(g, walls).some((k) => k.join() === made.yard.join())) ? made : null;
}

// Squares inside squares, one tile apart. They open on all four sides, the small ones on two that face each other, and never
// straight on from one to the next.
function squares(r, g) {
  const { n, neighbor, cellIdx } = g, walls = new Uint8Array(n * n), wall = wallIn(g, walls), last = n - 1;
  const ring = (c) => min(c % n, last - (c % n), floor(c / n), last - floor(c / n)), inmost = (n - LAYOUT.yard) / 2 - 1;      // the last one before the yard
  const at = (k, side, i) => [cellIdx(k + i, k), cellIdx(last - k, k + i), cellIdx(k + i, last - k), cellIdx(k, k + i)][side];
  for (let c = 0; c < n * n; c++) for (const d of DIRS) { const o = neighbor(c, d); if (o < 0 || (ring(o) !== ring(c) && min(ring(o), ring(c)) <= inmost)) wall(c, d, true); }
  let before = [];
  for (let k = 0; k <= inmost; k++) {
    const len = n - 2 * k, sides = len > 7 ? DIRS : [[0, 2], [1, 3]][r.int(2)], now = [];
    for (const side of sides) {
      const far = [...Array(len - 2).keys()].map((i) => i + 1).filter((i) => before[side] === undefined || abs(k + i - before[side]) > 2), i = far.length ? r.pick(far) : 1 + r.int(len - 2);
      wall(at(k, side, i), (side + 2) % 4, false); now[side] = k + i;
      const more = len > 21 ? far.filter((j) => abs(j - i) > 6) : [];               // the longest sides get a second one
      if (more.length) wall(at(k, side, r.pick(more)), (side + 2) % 4, false);
    }
    before = now;
  }
  deadEnds(r, g, walls, 4000, () => { const k = r.int(inmost + 1), side = r.int(4); return [at(k, side, r.int(n - 2 * k - 1)), side % 2 ? 2 : 1]; });
  return gate(r, g, walls);
}

const MID = 13, END = 26, off = (v) => abs(v - MID), part = (v, by) => floor(v / by);
// Now and then the dead ends do not all find a place, or the yard runs into the room beside it. Then it starts again, but not
// for ever.
const from = (plan) => (r, g) => { for (let k = 0; ; k++) { const made = build(r, g, plan(r), k < 12); if (made) return made; } };
export const LAYOUTS = {
  squares,
  // Diamonds inside diamonds: every corridor is a staircase.
  diamonds: from(() => ({ id: (x, z) => part(max(off(x) + off(z), 3) + 1, 2) })),
  // Long straight lanes, side by side.
  lanes: from(() => ({ id: (x) => x })),
  // Corridors that bend round the four corners, and a street from every side to the yard.
  corners: from(() => ({ id: (x, z) => min(off(x), off(z)) })),
  // A spiral in every quarter, two corridors winding in together, with streets between them.
  whirls: from((r) => {
    const arm = {}, heads = [[0, 0, 1, 0], [MID - 1, MID - 1, -1, 0]], swap = DIRS.map(() => r.int(2));
    heads.forEach(([x, z], i) => { arm[[x, z]] = i; });
    for (let going = true; going;) {
      going = false;
      heads.forEach((h, i) => { for (let k = 0; k < 2; k++) { const [x, z, dx, dz] = h, a = x + dx, b = z + dz; if (min(a, b) >= 0 && max(a, b) < MID && arm[[a, b]] === undefined) { arm[[a, b]] = i; h[0] = a; h[1] = b; going = true; return; } h[2] = -dz; h[3] = dx; } });
    }
    return { id: (x, z) => { const q = 2 * (x > MID) + (z > MID), a = min(x, END - x), b = min(z, END - z); return x === MID || z === MID ? 'street' : `${q} ${arm[swap[q] ? [a, b] : [b, a]]}`; } };
  }),
  // Small houses, three tiles a side, with streets between them. Often the way on is through a house.
  houses: from((r) => {
    const blocked = Array.from({ length: 98 }, () => r() < 0.35);        // some of the streets are walled up
    return { id: (x, z) => (x % 4 < 3 && z % 4 < 3 ? `${part(x, 4)} ${part(z, 4)}` : 'street'), cut: (x, z, d) => { const [along, across] = d === 1 ? [x, z] : [z, x]; return across % 4 === 3 && along % 4 === 0 && blocked[(d - 1) * 49 + part(x, 4) * 7 + part(z, 4)]; } };
  }),
  // One building: rooms of every size and a few halls, with a new floor plan every round.
  bunker: from((r) => {
    const room = {}; let k = 0;
    const fill = (x, z, w, h) => { k++; for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) room[[x + i, z + j]] = k; };
    const split = (x, z, w, h) => {
      const long = max(w, h), hall = long > 7 && min(w, h) > 3 ? 1 : 0;
      if (long < 4 || (long === 4 && r() < 0.3)) { fill(x, z, w, h); return; }
      const p = 2 + r.int(long - 3 - hall), q = p + hall;
      if (w >= h) { split(x, z, p, h); if (hall) fill(x + p, z, 1, h); split(x + q, z, w - q, h); } else { split(x, z, w, p); if (hall) fill(x, z + p, w, 1); split(x, z + q, w, h - q); }
    };
    split(0, 0, 15, 12); split(15, 0, 12, 15); split(12, 15, 15, 12); split(0, 12, 12, 15);          // four wings round the yard
    return { id: (x, z) => room[[x, z]] };
  }),
  // Nine patches of hairpin bends, every other one turned a quarter.
  patchwork: from(() => ({
    id: (x, z) => `${part(x, 9)} ${part(z, 9)}`,
    cut: (x, z, d) => { const [lane, along] = d === 1 ? [x % 9, z % 9] : [z % 9, x % 9]; return d === 1 + ((part(x, 9) + part(z, 9)) % 2) && along !== (lane % 2 ? 0 : 8); },
  })),
  // Nine small courts, each with three corridors round it.
  courts: from(() => ({ id: (x, z) => `${part(x, 9)} ${part(z, 9)} ${max(1, abs((x % 9) - 4), abs((z % 9) - 4))}` })),
  // A leaf: one broad hall, with corridors slanting off it on both sides.
  leaf: from(() => ({ id: (x, z) => (off(x) < 2 ? 'hall' : `${x > MID} ${part(z + off(x), 2)}`) })),
  // Nine corridors side by side, winding through the whole maze in one big S.
  river: from(() => ({
    id: (x, z) => {
      const right = x > 17 && z < 18, left = x < 9 && z > 8;
      if (right) return max(x - 18, z < 9 ? 8 - z : z - 9);
      if (left) return 8 - max(8 - x, z < 18 ? 17 - z : z - 18);
      return z < 9 ? 8 - z : z < 18 ? z - 9 : END - z;
    },
    cut: (x, z, d) => d === 2 && ((z === 8 && x < 18) || (z === 17 && x > 8)),
  })),
};
