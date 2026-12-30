// What every layout of the bigger maze keeps to. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMaze, bigger, distField } from '../shared/maze.js';
import { LAYOUTS, deepest } from '../shared/layouts.js';
import { MODES, LAYOUT, MIRRORS, K_GROUT } from '../shared/constants.js';

const ways = (z, c) => [0, 1, 2, 3].filter((d) => !((z.walls[c] >> d) & 1)).length;

test('the bigger maze has room for ten, one way out and something to throw', () => {
  for (let s = 1; s <= 60; s++) {
    const m = makeMaze(s * 977, MODES.big), f = distField(m, m.exit.cell), n = m.n; assert.equal(n, 27); assert.equal(m.spawns.length, 10); assert.equal(new Set(m.spawns).size, 10);
    for (const c of m.spawns) assert.ok(f[c] > 6 && f[c] < n * n, `seed ${s}: spawn is ${f[c]} cells from the exit`);
    for (const c of m.floor) assert.ok(f[c] < n * n, 'part of the maze is cut off'); assert.equal(m.floor.length, n * n);
    const bars = m.items.filter((i) => i.k === 1); assert.equal(bars.length, MODES.big.sabbals); for (const i of bars) assert.ok(f[m.cellOf(i.x, i.z)] < n * n);
    let gaps = 0; for (let i = 0; i < n; i++) for (const [c, d] of [[i, 0], [i * n + n - 1, 1], [(n - 1) * n + i, 2], [i * n, 3]]) if (!((m.walls[c] >> d) & 1)) gaps++;
    assert.equal(gaps, 1);
    for (let c = 0; c < n * n; c++) for (const d of [0, 1]) { const o = m.neighbor(c, d); if (o >= 0) assert.equal((m.walls[c] >> d) & 1, (m.walls[o] >> (d + 2)) & 1, 'a wall with one side'); }
  }
});
test('every layout of the bigger maze keeps the same rules, and is different every round', () => {
  for (const name of Object.keys(LAYOUTS)) {
    const all = new Set(), gates = new Set(), most = Math.round(MODES.big.n ** 2 / LAYOUT.ends);
    for (let s = 1; s <= 24; s++) {
      const m = makeMaze(s * 977, MODES.big, bigger(name)), { n, walls } = m, blind = m.floor.filter((c) => ways(m, c) === 1), id = `${name}, seed ${s}`; all.add(walls.join()); gates.add(m.exit.dir); assert.equal(m.layout, name);
      assert.equal(m.floor.length, n * n, `${id}: part of it is cut off`); assert.ok(deepest(m, walls) <= LAYOUT.deep, `${id}: too far to walk back`); assert.ok(blind.length >= most - 3 && blind.length <= most, `${id}: ${blind.length} dead ends`);
      for (const a of blind) for (const b of blind) assert.ok(a === b || m.crow(a, b) >= LAYOUT.apart, `${id}: two dead ends side by side`);
      assert.equal(m.yard.length, 9); for (const c of m.yard) for (let d = 0; d < 4; d++) if (m.yard.includes(m.neighbor(c, d))) assert.ok(!((walls[c] >> d) & 1), `${id}: a wall in the yard`);
      const rifle = m.items.find((i) => !i.k), far = distField(m, m.yard[4]); assert.equal(m.cellOf(rifle.x, rifle.z), m.yard[4], 'the rifle is not in the middle');
      assert.equal(new Set(m.spawns).size, 10, `${id}: two start in one place`); for (const c of m.spawns) assert.ok(far[c] >= LAYOUT.quiet, `${id}: somebody starts beside the rifle`);
      for (const c of blind) { const f = distField(m, c); for (const p of m.spawns) assert.ok(f[p] >= LAYOUT.unseen, `${id}: somebody starts beside a dead end`); }
      const sacks = m.items.filter((i) => i.k === K_GROUT).map((i) => m.cellOf(i.x, i.z)); assert.equal(sacks.length, MODES.big.grout); assert.ok(sacks.every((c) => blind.includes(c)), `${id}: grout outside a dead end`); assert.ok(blind.includes(m.varman)); assert.equal(m.mirrors.length, MIRRORS);
    }
    assert.equal(all.size, 24, name); assert.equal(gates.size, 4, name);
  }
});
test('the squares open on opposite sides at least, and only there', () => {
  for (let s = 1; s <= 40; s++) {
    const m = makeMaze(s * 977, MODES.big, bigger('squares')), { n, walls } = m, ring = (c) => Math.min(c % n, n - 1 - (c % n), Math.floor(c / n), n - 1 - Math.floor(c / n));
    for (let k = 0; k < (n - 1) / 2 - 1; k++) {
      const open = new Set(); for (const c of m.floor) for (let d = 0; d < 4; d++) { const o = m.neighbor(c, d); if (ring(c) === k && o >= 0 && ring(o) === k + 1 && !((walls[c] >> d) & 1)) open.add(d); }
      assert.equal(open.size, n - 2 * k > 7 ? 4 : 2, `square ${k}`);
    }
  }
});
