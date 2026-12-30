// How the layouts of the bigger maze differ, and how they show on the map. Apart from layouts.test.js so both run at once. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { rng, makeMaze, bigger } from '../shared/maze.js';
import { LAYOUTS } from '../shared/layouts.js';
import { MODES } from '../shared/constants.js';

// The browser's own map, minus the drawing.
const { Walked } = await import('data:text/javascript,' + encodeURIComponent((await readFile(new URL('../public/js/map.js', import.meta.url), 'utf8')).replaceAll("'/shared/", `'${new URL('../shared/', import.meta.url).href}`)));
const ways = (z, c) => [0, 1, 2, 3].filter((d) => !((z.walls[c] >> d) & 1)).length;

test('a round takes one of the eleven layouts, each about as often', () => {
  const seen = {}; for (let s = 1; s <= 330; s++) { const l = bigger()(rng(s * 7919)).layout; seen[l] = (seen[l] ?? 0) + 1; }
  assert.deepEqual(Object.keys(seen).sort(), Object.keys(LAYOUTS).sort()); assert.equal(Object.keys(seen).length, 11); for (const [l, k] of Object.entries(seen)) assert.ok(k > 14 && k < 50, `${l}: ${k} of 330`);
});
test('no two layouts look alike', () => {
  // how often a wall is in the same place, over many rounds and whichever way round they lie, compared with a layout and itself
  const n = MODES.big.n, share = Object.fromEntries(Object.keys(LAYOUTS).map((name) => { const at = new Float64Array(n * n * 2); for (let s = 1; s <= 30; s++) { const { walls } = makeMaze(s * 31, MODES.big, bigger(name)); for (let c = 0; c < n * n; c++) { at[2 * c] += ((walls[c] >> 1) & 1) / 30; at[2 * c + 1] += ((walls[c] >> 2) & 1) / 30; } } return [name, at]; }));
  const names = Object.keys(share); for (const a of names) for (const b of names) if (a < b) { let d = 0; share[a].forEach((v, i) => { d += Math.abs(v - share[b][i]); }); assert.ok(d / share[a].length > 0.1, `${a} and ${b}: ${(d / share[a].length).toFixed(3)}`); }
});
test('the open yard and every other room light up as one, without dots in them', () => {
  const maze = makeMaze(7, MODES.big), map = new Walked(); map.start(maze); const p = maze.centerOf(maze.yard[0]); map.visit(p.x, p.z); assert.deepEqual(new Set(map.cells), new Set(maze.yard)); assert.ok([...map.untaken()].every((c) => !maze.yard.includes(c)));
  for (const name of Object.keys(LAYOUTS)) for (let s = 1; s <= 12; s++) {      // so does every other room, and nothing else
    const z = makeMaze(s * 53, MODES.big, bigger(name)), all = z.rooms.flat(); assert.ok(z.rooms.some((k) => k.join() === z.yard.join()), `${name}, seed ${s}: the yard is not a room of its own`); assert.equal(new Set(all).size, all.length, 'a tile in two rooms');
    for (const k of z.rooms.slice(0, 6)) { const map = new Walked(); map.start(z); const p = z.centerOf(k.at(-1)); map.visit(p.x, p.z); assert.deepEqual([...map.cells].sort((a, b) => a - b), k); assert.ok(k.every((c) => ways(z, c) > 1), 'a dead end is not part of a room'); }
    const one = z.floor.find((c) => !all.includes(c)), p = z.centerOf(one), map = new Walked(); map.start(z); map.visit(p.x, p.z); assert.deepEqual([...map.cells], [one]);
  }
  assert.deepEqual(makeMaze(7).rooms, []);
});
