// The rules of a round, checked without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Match } from '../shared/match.js';
import { makeMaze, bigger, openGate, dropBox, distField, clear, grid, DX, DZ } from '../shared/maze.js';
import { PLANS } from '../shared/mazes.js';
import { paceOf } from '../shared/player.js';
import { lanAddresses } from '../lan.js';
import { MODES, CELL, WALK, SLOW, RUN, RUN_FOR, REST_FOR, MON, HOD, ABHISHEK, GHOST, SEE, TORCH, BELL_ERROR, REVEAL_TIME, GUNS, TICK, EYE, MIRRORS, JOBBED, VARMAN, GATE, LIVES, BACK, BODY_BULLETS, HP, K_SABBAL, K_GROUT, K_BULLETS, B_FIRE, B_SLOW, B_RUN, B_ACT, B_THROW } from '../shared/constants.js';

// The browser's own map, minus the drawing.
const { Walked } = await import('data:text/javascript,' + encodeURIComponent((await readFile(new URL('../public/js/map.js', import.meta.url), 'utf8')).replaceAll("'/shared/", `'${new URL('../shared/', import.meta.url).href}`)));

const { n: N, time: ROUND_TIME, scares: SCARES } = MODES.small, { size: SIZE, cellOf, centerOf, neighbor } = grid(N);
const people = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, bot: false }));
const full = (n = 3, seed = 7, extra = {}) => new Match({ seed, roster: people(n), ...extra });
const alone = (m) => { m.jobbed = []; dropBox(m.maze, m.varman.box); m.varman.here = false; return m; };   // Jobbed would walk into tests that are not about it, and Varman keeps people safe
const make = (...a) => alone(full(...a));
const last = (m, ...ids) => { for (const id of ids) m.players[id].lives = 1; return m; };                 // no spare life left
const open = (m) => { Object.assign(m.gate, { in: m.gate.need, known: true, openAt: m.t, open: true }); openGate(m.maze); return m; };
const until = (m, t) => { while (!m.over && m.t < t) m.tick(); };
let seq = 0;
const cmd = (o = {}) => [++seq, o.mx || 0, o.mz || 0, o.y || 0, o.p || 0, o.b || 0, o.rt ?? 999];
const put = (m, id, x, z) => Object.assign(m.players[id].body, { x, z, vx: 0, vz: 0 });
const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];

test('every maze has one exit that every soldier can reach', () => {
  for (let s = 1; s <= 200; s++) {
    const m = makeMaze(s * 977), f = distField(m, m.exit.cell);
    for (const c of m.spawns) assert.ok(f[c] > 4 && f[c] < N * N, `seed ${s}: spawn is ${f[c]} cells from the exit`);
    assert.equal(new Set(m.spawns).size, 5);
    let gaps = 0;
    for (let i = 0; i < N; i++) for (const [c, d] of [[i, 0], [i * N + N - 1, 1], [(N - 1) * N + i, 2], [i * N, 3]]) if (!((m.walls[c] >> d) & 1)) gaps++;
    assert.equal(gaps, 1);
  }
});

test('the bell rings at 45, 90 and 135 seconds and closes in on the exit', () => {
  for (let s = 1; s <= 12; s++) {
    const m = make(2, s * 31), at = [];
    while (!m.over) { const n = m.bells.length; m.tick(); if (m.bells.length > n) at.push(Math.round(m.t)); }
    assert.deepEqual(at, [45, 90, 135]);
    const d = m.bells.map((b) => Math.hypot(b.x - m.maze.exit.x, b.z - m.maze.exit.z));
    for (const i of [0, 1]) assert.ok(d[i] > 1 && d[i] <= BELL_ERROR[i][1] * SIZE + 0.1, `ring ${i + 1} is ${d[i]} m off`);
    assert.ok(d[2] < 0.01, 'the last ring is exact');
  }
});

test('the round lasts three minutes and nobody still inside wins', () => {
  const m = make(2); until(m, 999);
  assert.equal(m.over.reason, 'time'); assert.deepEqual(m.over.winners, []); assert.ok(Math.abs(m.over.t - ROUND_TIME) < 0.05);
});

test('the crawler sleeps until 1:30 is left', () => {
  const m = make(2); until(m, 89.9); assert.equal(m.monster.awake, false); until(m, 90.1); assert.equal(m.monster.awake, true);
});

test('a death does not wake the crawler early', () => {
  const m = make(3); until(m, 5); m.kill(m.players[1], m.players[0], 'pistol'); until(m, 60); assert.equal(m.monster.awake, false); assert.equal(m.over, null);
});

test('the crawler is slightly slower than a walking soldier', () => { assert.ok(MON.hunt < WALK && MON.hunt > WALK * 0.8); });

function corridor(m) {                              // two connected cells
  const mirror = (c) => m.maze.mirrors.some((q) => q.cell === c);
  for (let c = 0; c < N * N; c++) if (!((m.maze.walls[c] >> 1) & 1) && c % N < N - 1 && !mirror(c) && !mirror(c + 1)) return [centerOf(c), centerOf(c + 1)];
}
function besideCrawler(m) {
  until(m, 1); m.monster.wake('time');
  const [a, b] = corridor(m); put(m, 0, b.x, b.z);
  Object.assign(m.monster, { x: a.x, z: a.z, state: 'listen', timer: 5 });
}
test('standing still keeps you hidden from the crawler', () => {
  const m = make(4); besideCrawler(m);
  for (let i = 0; i < 240; i++) { m.input(0, [cmd()]); m.tick(); assert.notEqual(m.monster.state, 'hunt'); }
  assert.ok(m.players[0].alive);
});
test('walking beside the crawler gets you hunted and killed', () => {
  const m = make(4); besideCrawler(m); let hunted = false;
  for (let i = 0; i < 600 && m.players[0].alive; i++) { m.input(0, [cmd({ mx: i % 20 < 10 ? 1 : -1 })]); m.tick(); hunted ||= m.monster.state === 'hunt'; }
  assert.ok(hunted); assert.equal(m.players[0].alive, false); assert.equal(m.players[0].how, 'monster');
});
test('freezing while it raises the hammer makes it miss', () => {
  const m = make(4); besideCrawler(m);
  for (let i = 0; i < 600 && m.monster.state !== 'windup'; i++) { m.input(0, [cmd({ mx: i % 20 < 10 ? 1 : -1 })]); m.tick(); }
  assert.equal(m.monster.state, 'windup');
  for (let i = 0; i < 200; i++) { m.input(0, [cmd()]); m.tick(); }
  assert.ok(m.players[0].alive);
});

test('standing on a rifle takes it, switches to it and exposes you for 1.5 seconds', () => {
  const m = make(2); until(m, 1);
  const it = m.items[0]; put(m, 1, ...farFrom(it));
  assert.equal(m.players[0].body.w, 0);
  put(m, 0, it.x, it.z); m.input(0, [cmd()]); m.tick();
  assert.equal(m.players[0].body.w, 1); assert.equal(m.players[0].body.m1, GUNS[1].mag);
  let seen = 0;
  for (let i = 0; i < 180; i++) { const r = m.snapshot(1).pl.find((p) => p[0] === 0); if (r && r[6] & 1) seen++; m.tick(); }
  assert.ok(Math.abs(seen * TICK - REVEAL_TIME) < 0.05, `seen for ${seen * TICK}s`);
});
const NEAR = 1.5 * CELL, FAR = SIZE - NEAR;         // the middle of the first and last tile that is never wall
const farFrom = (it) => (it.x < SIZE / 2 ? [FAR, FAR] : [NEAR, NEAR]);

test('the server does not send you soldiers you could not see', () => {
  const m = make(2); until(m, 1); put(m, 0, NEAR, NEAR); put(m, 1, FAR, FAR); m.tick();
  assert.equal(m.snapshot(0).pl.length, 0);
});

test('a shot kills through ordinary input, and wins nothing', () => {
  const m = make(2); until(m, 1); const [a, b] = corridor(m); put(m, 0, a.x, a.z); put(m, 1, b.x, b.z); m.players[1].hist = []; last(m, 1);
  for (let i = 0; i < 300 && m.players[1].alive; i++) { m.input(0, [cmd({ y: -Math.PI / 2, p: -0.1, b: i % 14 < 7 ? 1 : 0 })]); m.input(1, [cmd()]); m.tick(); }
  assert.equal(m.kills[0].how, 'pistol'); assert.equal(m.over, null, 'the last one alive still has to get out');
  until(m, 999); assert.equal(m.over.reason, 'time'); assert.deepEqual(m.over.winners, []);
});

const walkOut = (m, id) => { const e = m.maze.exit, [dx, dz] = DIR[e.dir]; put(m, id, e.x + dx * 0.5, e.z + dz * 0.5); const y = Math.atan2(-dx, -dz); for (let i = 0; i < 90 && !m.players[id].out && !m.over; i++) { m.input(id, [cmd({ mz: 1, y })]); m.tick(); } };
test('everyone who gets out wins, and the round goes on for whoever is left', () => {
  const m = open(make(3)); until(m, 1); walkOut(m, 1); assert.equal(m.over, null); walkOut(m, 2); assert.equal(m.over, null);
  until(m, 999); assert.equal(m.over.reason, 'time'); assert.deepEqual(m.over.winners, [1, 2]);
  const n = open(make(2)); until(n, 1); walkOut(n, 0); walkOut(n, 1); assert.equal(n.over.reason, 'escape'); assert.deepEqual(n.over.winners, [0, 1]);
});
test('with the other rule, only the first one out wins', () => {
  const m = open(make(3, 7, { firstOut: true })); until(m, 1); walkOut(m, 1);
  assert.equal(m.over.reason, 'escape'); assert.deepEqual(m.over.winners, [1]);
});
test('a round nobody gets out of is lost', () => {
  const m = last(make(3), 0, 1, 2); until(m, 1); for (const p of m.players) m.kill(p, null, 'monster'); assert.equal(m.over.reason, 'none'); assert.deepEqual(m.over.winners, []);
});

test('a shot hits what the shooter saw, even at 120 ms ping', () => {
  const play = (rewind) => {
    let hits = 0, shots = 0;
    for (let s = 1; s <= 6; s++) {
      const m = make(2, s * 101); until(m, 1); const [a, b] = corridor(m); put(m, 0, a.x - 0.8, a.z); put(m, 1, b.x + 0.9, b.z);
      const past = []; let y = 0;
      for (let i = 0; i < 420 && !m.over; i++) {
        m.players[1].hp = 100; m.players[0].body.m0 = 7;
        past.push({ t: m.t, x: m.players[1].body.x, z: m.players[1].body.z });
        // snapshot 60 ms old when it arrives, drawn 100 ms behind that, and the click takes 60 ms to get back
        const seen = past[Math.max(0, past.length - 1 - 13)], me = m.players[0].body;
        y = Math.atan2(-(seen.x - me.x), -(seen.z - me.z)); const n = m.players[0].shots, h = m.players[0].hits;
        m.input(0, [cmd({ y, p: -0.12, b: i % 20 < 10 ? 1 : 0, rt: rewind ? seen.t : 999 })]);
        m.input(1, [cmd({ mz: i % 50 < 25 ? 1 : -1 })]); m.tick();
        if (i > 30) { shots += m.players[0].shots - n; hits += m.players[0].hits - h; }
      }
    }
    return hits / shots;
  };
  const fair = play(true), without = play(false);
  assert.ok(fair > 0.9, `hit ${Math.round(fair * 100)}% of shots aimed straight at the target (${Math.round(without * 100)}% without rewinding)`);
  assert.ok(without < fair - 0.2);
});

test('sending inputs faster does not make you faster', () => {
  const m = make(2); until(m, 1); const p = m.players[0].body; let far = 0;
  for (let i = 0; i < 120; i++) { const x = p.x, z = p.z; m.input(0, Array.from({ length: 10 }, () => cmd({ mz: 1, y: i * 0.02, b: B_RUN }))); m.tick(); far += Math.hypot(p.x - x, p.z - z); }
  assert.ok(far <= RUN * 2 + 2.2, `moved ${far.toFixed(1)} m in 2 s`);
});
test('garbage input is ignored', () => {
  const m = make(2); until(m, 1);
  for (const bad of [null, 'x', [null], [[NaN, 1]], [['a', {}, []]], [[1e9, Infinity, NaN, NaN, NaN, NaN, NaN]]]) m.input(0, bad);
  for (let i = 0; i < 10; i++) m.tick();
  assert.ok(Number.isFinite(m.players[0].body.x) && Number.isFinite(m.players[0].body.y));
});
test('there is one rifle, and it stays behind when its owner dies, even empty', () => {
  const m = make(4), rifles = () => m.items.filter((i) => !i.k); until(m, 1); assert.equal(rifles().length, 1);
  Object.assign(m.players[1].body, { has: 1, w: 1, m1: 12, r1: 30 }); m.kill(m.players[1], m.players[0], 'pistol');
  assert.equal(rifles().length, 2); assert.equal(rifles()[1].m, 12); assert.equal(m.players[1].body.has, 0);
  Object.assign(m.players[2].body, { has: 1, w: 1, m1: 0, r1: 0 }); m.kill(m.players[2], m.players[0], 'pistol'); assert.equal(rifles().length, 3);
});

// Alone in a corridor, holding the trigger down and letting go in turn.
const shootDry = (unlimited, sec) => { const m = make(2, 7, { unlimited }); until(m, 1); for (let i = 0; i < sec * 60; i++) { m.input(0, [cmd({ p: -1.2, b: i % 12 < 6 ? B_FIRE : 0 })]); m.tick(); } return m.players[0]; };
test('everyone has two magazines, one loaded and one spare', () => { const p = shootDry(false, 20); assert.equal(p.shots, GUNS[0].mag * 2); assert.equal(p.body.m0 + p.body.r0, 0); });
test('ammo only runs forever when the round says so', () => { assert.ok(shootDry(true, 20).shots > GUNS[0].mag * 4); });

test('running lasts 4 to 5 seconds, then takes 5 to come back', () => {
  const m = make(2); until(m, 1); const b = m.players[0].body, held = () => { m.input(0, [cmd({ mz: 1, b: B_RUN })]); m.tick(); };
  let n = 0; while (!b.wd) { held(); n++; } assert.ok(Math.abs(n * TICK - RUN_FOR) < 0.05 && n * TICK >= 4 && n * TICK <= 5, `ran for ${n * TICK} s`);
  n = 0; while (b.wd) { held(); assert.ok(Math.hypot(b.vx, b.vz) < RUN - 0.1 || n < 10, 'still running while winded'); n++; } assert.ok(Math.abs(n * TICK - REST_FOR) < 0.05, `rested for ${n * TICK} s`);
});

test('four tiles is as far as anyone sees, eight with the flashlight', () => {
  assert.ok(Math.abs(SEE - 4 * CELL) < 1e-9); const m = make(2); until(m, 1); const sees = (d) => { put(m, 0, 2, 2); put(m, 1, 2 + d, 2); return m.snapshot(0).pl.length; };
  assert.equal(sees(SEE), 1); assert.equal(sees(TORCH), 0); Object.assign(m.players[0].body, { has: 1, w: 1, m1: 30 }); assert.equal(sees(TORCH), 1);
});

const haunted = (n = 4, from = 1) => { const m = last(make(n), 0); until(m, from); for (const p of m.players) put(m, p.id, ...Object.values(centerOf(m.maze.spawns[p.id]))); m.kill(m.players[0], m.players[1], 'pistol'); return m; };
const beside = (m, id) => { const b = m.players[id].body; put(m, 0, b.x < SIZE / 2 ? b.x + 2 : b.x - 2, b.z); return b.x < SIZE / 2 ? Math.PI / 2 : -Math.PI / 2; };
const wait = (m, sec) => { for (let i = 0; i < sec * 60 && !m.over; i++) m.tick(); };
const deaf = (m) => { m.monster.tick = () => {}; };       // keep the crawler out of tests that are not about it
test('the dead roam as ghosts, 25% slower than a player', () => {
  const m = haunted(), g = m.players[0]; assert.ok(g.ghost); put(m, 0, SIZE / 2, SIZE - 2);
  for (let i = 0; i < 60; i++) { m.input(0, [cmd({ mz: 1, b: B_RUN })]); m.tick(); }
  const z = g.body.z; for (let i = 0; i < 60; i++) { m.input(0, [cmd({ mz: 1, b: B_RUN })]); m.tick(); }
  assert.ok(Math.abs(z - g.body.z - WALK * 0.75) < 0.02, `drifted ${z - g.body.z} m in a second`);
});
test('a ghost can do nothing for 10 seconds, then point someone out to Hod', () => {
  const m = haunted(4, HOD.from * ROUND_TIME); deaf(m); const point = () => { m.input(0, [cmd({ y: beside(m, 2), b: B_FIRE })]); m.tick(); };
  wait(m, GHOST.wait - 0.5); point(); assert.equal(m.hod.awake, false);
  wait(m, 0.6); m.input(0, [cmd({ y: beside(m, 2) + Math.PI, b: B_FIRE })]); m.tick(); assert.equal(m.hod.awake, false, 'looking the other way');
  point(); assert.equal(m.hod.awake, true); assert.equal(m.hod.marked, 2);
  m.hod.track = 0; point(); assert.equal(m.hod.track, 0, 'and not again straight away');
});
test('ghosts can fake footsteps every 5 seconds, and only the people nearby hear them', () => {
  const m = haunted(); deaf(m); wait(m, GHOST.wait + 0.1); m.players.forEach((p) => { p.events = []; }); const steps = (id) => m.players[id].events.filter((e) => e.e === 'step' && e.id === -1).length;
  put(m, 3, ...farFrom(m.players[2].body)); let y = beside(m, 2);
  for (let i = 0; i < 4.8 * 60; i++) { m.input(0, [cmd({ y, b: B_ACT })]); m.tick(); }
  assert.equal(steps(2), 6); assert.equal(steps(3), 0); for (let i = 0; i < 180; i++) { m.input(0, [cmd({ y, b: B_ACT })]); m.tick(); } assert.equal(steps(2), 12);
});
test('Hod is slightly faster than a player, and twice as fast for 3 seconds after a call', () => {
  assert.ok(HOD.speed > WALK && HOD.speed < WALK * 1.2); assert.equal(HOD.boost, WALK * 2);
  const m = haunted(); deaf(m); m.hod.call(m.players[2], 0); let fast = 0, top = 0;
  m.hod.look = () => m.players[2]; m.hod.to = () => 99; let away = 0;               // never lets it arrive
  for (let i = 0; i < 60 * 8; i++) { if (i % 60 === 0) { away ^= 1; put(m, 2, ...(away ? [NEAR, NEAR] : [FAR, FAR])); } m.tick(); if (m.hod.speed > HOD.speed + 0.1) fast = i; top = Math.max(top, m.hod.speed); }
  assert.ok(top > WALK * 1.9 && top <= WALK * 2 + 0.1, `top speed ${top}`); assert.ok(fast * TICK > 3 && fast * TICK <= HOD.rise + 3.1, `still boosted after ${fast * TICK} s`);
});
test('Hod kills in two hits and eats what is left: no ghost', () => {
  const m = last(haunted(), 2); deaf(m); const p = m.players[2], hp = [100]; m.hod.call(p, 0);
  for (let i = 0; i < 60 * 30 && p.alive; i++) { m.tick(); if (p.hp !== hp.at(-1)) hp.push(p.hp); }
  assert.deepEqual(hp, [100, 50, 0]); assert.equal(p.how, 'hod'); assert.equal(p.ghost, false); assert.equal(m.hod.state, 'eat'); assert.equal(m.over, null);
  const at = { ...p.body }; m.input(2, [cmd({ mz: 1 })]); m.tick(); assert.equal(p.body.x, at.x); assert.equal(m.snapshot(2).g, undefined);
});
test('the round goes on while a person is haunting it, and ends once nobody is left in it', () => {
  const roster = [...people(1), ...[1, 2, 3].map((i) => ({ name: 'B' + i, bot: 'easy' }))];
  const start = () => { const m = last(alone(new Match({ seed: 7, roster })), 0); m.players.forEach((p) => { if (p.brain) p.brain.tick = () => p.brain.press(0, 0, 0); }); until(m, 1); deaf(m); return m; };
  const a = start(); a.kill(a.players[0], a.players[1], 'pistol'); wait(a, 8); assert.equal(a.over, null); a.leave(0); wait(a, 6); assert.equal(a.over.reason, 'bots');
  const b = start(); b.kill(b.players[0], null, 'hod'); wait(b, 6); assert.equal(b.over.reason, 'bots');
});

test('something waits at different turns every round', () => {
  const seen = new Set();
  for (let s = 1; s <= 20; s++) {
    const m = make(2, s * 13); assert.equal(m.scares.size, SCARES); seen.add([...m.scares.keys()].sort().join());
    for (const c of m.scares.keys()) { const w = [0, 1, 2, 3].filter((d) => !((m.maze.walls[c] >> d) & 1)); assert.equal(w.length, 2); assert.notEqual(w[1] - w[0], 2, 'a straight corridor is not a turn'); }
  }
  assert.equal(seen.size, 20);
});
test('a turn scares each person once, and only that person', () => {
  const m = make(3); until(m, 8); const [c, v] = [...m.scares][0], p = centerOf(c), scares = (id) => m.players[id].events.filter((e) => e.e === 'scare');
  const visit = () => { put(m, 0, ...Object.values(centerOf(m.maze.spawns[0]))); m.input(0, [cmd()]); m.tick(); put(m, 0, p.x, p.z); m.input(0, [cmd()]); m.tick(); };
  visit(); assert.deepEqual(scares(0), [{ e: 'scare', v }]); m.players[0].scaredAt = -99; visit(); assert.equal(scares(0).length, 1); assert.equal(scares(1).length, 0);
});

test('the nine drawn mazes all come up, with either gap as the way out', () => {
  assert.equal(PLANS.length, 9); assert.equal(new Set(PLANS.map(String)).size, 9);
  for (const p of PLANS) { assert.equal(p.length, N); for (const row of p) assert.match(row, /^[#.]{17}$/); }
  const seen = new Set();
  for (let s = 1; s <= 300; s++) {
    const m = makeMaze(s * 7919), i = PLANS.findIndex((p) => [...p.join('')].every((ch, c) => ch === '#' ? m.solid[c] : !m.solid[c] || [0, 1, 2, 3].some((d) => neighbor(c, d) < 0)));
    assert.ok(i >= 0, `seed ${s} is not one of the drawn mazes`); seen.add(`${i} ${m.exit.cell}`);
    for (const c of m.floor) assert.equal(m.solid[c], 0);
    for (const c of [...m.spawns, ...m.items.map((it) => cellOf(it.x, it.z)), ...m.mirrors.map((q) => q.cell)]) assert.ok(m.floor.includes(c), 'something is inside a wall or a sealed room');
  }
  assert.equal(seen.size, 18);
});

test('at most three mirrors, each on the end wall of a dead end', () => {
  for (let s = 1; s <= 100; s++) {
    const { mirrors, walls, exit } = makeMaze(s * 31); assert.ok(mirrors.length >= 1 && mirrors.length <= MIRRORS && MIRRORS === 3); assert.equal(new Set(mirrors.map((q) => q.cell)).size, mirrors.length);
    for (const q of mirrors) { assert.notEqual(q.cell, exit.cell); assert.deepEqual([0, 1, 2, 3].filter((d) => !((walls[q.cell] >> d) & 1)), [(q.dir + 2) % 4]); }
  }
});
test('walking into a mirror warps you far away, and never through the same one again', () => {
  for (let s = 1; s <= 25; s++) {
    const m = make(2, s * 17); until(m, 1); const q = m.maze.mirrors[0], p = m.players[0], b = p.body, y = Math.atan2(-DX[q.dir], -DZ[q.dir]), c = centerOf(q.cell);
    const walkIn = () => { put(m, 0, c.x, c.z); for (let i = 0; i < 60 && cellOf(b.x, b.z) === q.cell; i++) { m.input(0, [cmd({ mz: 1, y })]); m.tick(); } };
    walkIn(); const at = cellOf(b.x, b.z);
    assert.ok(Math.hypot(b.x - q.x, b.z - q.z) > SEE, 'came out next to the mirror'); assert.ok(m.maze.floor.includes(at)); assert.ok(!m.maze.mirrors.some((o) => o.cell === at), 'a mirror at the other end');
    assert.equal(p.events.filter((e) => e.e === 'warp').length, 1); assert.equal(m.players[1].events.filter((e) => e.e === 'warp').length, 0);
    walkIn(); assert.equal(cellOf(b.x, b.z), q.cell, 'went through twice');
  }
});

test('two Jobbeds roam slightly faster than a player, keep to the corridors and never share a path', () => {
  assert.ok(JOBBED.speed > WALK && JOBBED.speed < WALK * 1.2);
  const covered = [];
  for (let s = 1; s <= 12; s++) {
    const m = full(2, s * 53); m.hurt = m.kill = () => {}; assert.equal(m.jobbed.length, 2); until(m, 0.02); const tiles = [new Set(), new Set()];
    while (!m.over) {
      const was = m.jobbed.map((j) => [j.x, j.z]); m.tick();
      m.jobbed.forEach((j, i) => { const c = cellOf(j.x, j.z); assert.ok(m.maze.floor.includes(c)); tiles[i].add(c); assert.ok(Math.abs(j.x - was[i][0]) + Math.abs(j.z - was[i][1]) <= JOBBED.speed * TICK + 1e-6); });
      assert.ok(Math.hypot(m.jobbed[0].x - m.jobbed[1].x, m.jobbed[0].z - m.jobbed[1].z) > CELL * 0.9, 'the two met');
    }
    covered.push(...tiles.map((t) => t.size / m.maze.floor.length));
  }
  covered.sort((a, b) => a - b); assert.ok(covered[0] > 0.4 && covered[12] > 0.7, `covered from ${covered[0].toFixed(2)}, usually ${covered[12].toFixed(2)} of the maze`);
});
test('Jobbed does not chase: it goes the same way whoever is near it', () => {
  const route = (close) => { const m = full(2, 77); m.hurt = () => {}; const at = []; for (let i = 0; i < 60 * 40; i++) { if (close && m.t > 0) put(m, 0, m.jobbed[0].x, m.jobbed[0].z); m.tick(); at.push(cellOf(m.jobbed[0].x, m.jobbed[0].z)); } return at.join(); };
  assert.equal(route(true), route(false));
});
test('two touches from Jobbed kill, and leave a ghost', () => {
  const m = last(full(3), 0); until(m, 1); deaf(m); const p = m.players[0], hp = [100];
  for (let i = 0; i < 60 * 10 && p.alive; i++) { put(m, 0, m.jobbed[0].x, m.jobbed[0].z); m.tick(); if (p.hp !== hp.at(-1)) hp.push(p.hp); if (i === 60) assert.equal(p.hp, 50, 'touched twice in a second'); }
  assert.deepEqual(hp, [100, 50, 0]); assert.equal(p.how, 'jobbed'); assert.ok(p.ghost);
});

// Player 0 stands one tile from a monster and shoots at a height above the floor, `n` times.
const shootAt = (m, o, x, z, h, n) => { const b = m.players[0].body, d = Math.hypot(x - b.x, z - b.z), y = Math.atan2(-(x - b.x), -(z - b.z)); let was = m.players[0].hits; for (let i = 0; i < n * 30 && m.players[0].hits - was < n; i++) { b.m0 = 7; Object.assign(o, { x: o.x, z: o.z }); m.input(0, [cmd({ y, p: Math.atan2(h - EYE, d), b: i % 14 < 7 ? B_FIRE : 0 })]); m.tick(); } assert.equal(m.players[0].hits - was, n); };
test('three hits on the head stagger the crawler for 1.5 seconds, body shots do not', () => {
  const m = make(4); besideCrawler(m); const c = m.monster, hold = () => { c.tick = () => {}; }, free = () => { delete c.tick; };
  const face = () => { const b = m.players[0].body; c.yaw = Math.atan2(-(b.x - c.x), -(b.z - c.z)); return [c.x - Math.sin(c.yaw) * 0.17, c.z - Math.cos(c.yaw) * 0.17]; };
  hold(); shootAt(m, c, c.x, c.z, 0.35, 5); assert.notEqual(c.state, 'stagger');
  shootAt(m, c, ...face(), 0.82, 2); assert.notEqual(c.state, 'stagger'); shootAt(m, c, ...face(), 0.82, 1); assert.equal(c.state, 'stagger');
  free(); const at = [c.x, c.z]; let n = 0; while (c.state === 'stagger') { m.input(0, [cmd({ mx: n % 20 < 10 ? 1 : -1 })]); m.tick(); n++; }
  assert.ok(Math.abs(n * TICK - MON.stagger) < 0.05 && MON.stagger === 1.5, `reeled for ${n * TICK} s`); assert.deepEqual([c.x, c.z], at); assert.ok(m.players[0].alive);
});
test('five bullets in the legs sit Hod down for 2 seconds, then it comes after you again', () => {
  const m = make(4); besideCrawler(m); deaf(m); m.monster.awake = false; const h = m.hod, [a] = corridor(m); h.call(m.players[0], 2);
  Object.assign(h, { x: a.x, z: a.z, state: 'hunt', prey: 0, timer: 0 }); h.tick = () => {};
  shootAt(m, h, h.x, h.z, 1.6, 6); assert.equal(h.state, 'hunt', 'shots above the legs do not count');
  shootAt(m, h, h.x, h.z, 0.6, 4); assert.equal(h.state, 'hunt'); shootAt(m, h, h.x, h.z, 0.6, 1); assert.equal(h.state, 'sit');
  delete h.tick; let n = 0; while (h.state === 'sit') { m.tick(); n++; assert.deepEqual([h.x, h.z], [a.x, a.z]); }
  assert.ok(Math.abs(n * TICK - 2) < 0.05 && HOD.sit === 2, `sat for ${n * TICK} s`); assert.equal(h.state, 'hunt'); const hp = m.players[0].hp; wait(m, 2); assert.ok(m.players[0].hp < hp, 'it did not come after them again');
});

test('the map starts dark and lights only the floor you stand on', () => {
  const maze = makeMaze(7), map = new Walked(), [a, b] = maze.floor, on = (c) => { const p = centerOf(c); return map.visit(p.x, p.z); };
  assert.equal(on(a), false, 'nothing to light before a round'); map.start(maze); assert.equal(map.cells.size, 0);
  assert.equal(on(a), true); assert.equal(on(a), false, 'only new once'); assert.deepEqual([...map.cells], [a]);
  for (const c of maze.solid.keys()) if (maze.solid[c]) on(c);
  const p = centerOf(maze.exit.cell);
  for (const [x, z] of [[-0.1, p.z], [p.x, -0.1], [SIZE + 0.1, p.z], [p.x, SIZE + 0.1], [maze.exit.x + DX[maze.exit.dir] * 0.5, maze.exit.z + DZ[maze.exit.dir] * 0.5]]) assert.equal(map.visit(x, z), false, 'outside the maze');
  assert.deepEqual([...map.cells], [a]); on(b); assert.deepEqual([...map.cells], [a, b]);
});
test('a mirror lights only the tile you come out on', () => {
  for (let s = 1; s <= 25; s++) {
    const m = make(2, s * 17); until(m, 1); const q = m.maze.mirrors[0], b = m.players[0].body, c = centerOf(q.cell), map = new Walked(); map.start(m.maze); put(m, 0, c.x, c.z);
    for (let i = 0; i < 60 && !m.players[0].mirrors.size; i++) { map.visit(b.x, b.z); m.input(0, [cmd({ mz: 1, y: Math.atan2(-DX[q.dir], -DZ[q.dir]) })]); m.tick(); }
    map.visit(b.x, b.z); assert.deepEqual([...map.cells], [q.cell, cellOf(b.x, b.z)]); assert.notEqual(cellOf(b.x, b.z), q.cell);
  }
});
test('a bell lights nothing on the map and is gone after 3 seconds', () => {
  const m = make(2, 31), map = new Walked(); map.start(m.maze); until(m, 45.1); const [bell] = m.bells;
  map.bell(bell.x, bell.z); assert.deepEqual([map.ring.x, map.ring.z], [bell.x, bell.z]);
  for (let i = 0; i < 179; i++) map.tick(TICK);
  assert.ok(map.ring, 'still there just before 3 seconds'); map.tick(TICK); assert.equal(map.ring, null); assert.equal(map.cells.size, 0);
});
test('a new round clears the map', () => {
  const maze = makeMaze(7), next = makeMaze(8), map = new Walked(); map.start(maze);
  for (const c of maze.floor) { const p = centerOf(c); map.visit(p.x, p.z); }
  assert.equal(map.cells.size, maze.floor.length); map.bell(3, 3); map.start(next); assert.equal(map.cells.size, 0); assert.equal(map.ring, null); assert.equal(map.maze, next);
});
test('a red dot marks every way you passed and did not take, once you have moved on', () => {
  const maze = makeMaze(7), map = new Walked(), on = (c) => { const p = maze.centerOf(c); map.visit(p.x, p.z); return map.untaken(p.x, p.z); }; map.start(maze);
  const fork = maze.floor.find((c) => ways(maze, c) === 3 && [0, 1, 2, 3].every((d) => (maze.walls[c] >> d) & 1 || maze.neighbor(c, d) >= 0)), [from, to, side] = [0, 1, 2, 3].filter((d) => !((maze.walls[fork] >> d) & 1)).map((d) => maze.neighbor(fork, d));
  const past = (c) => [0, 1, 2, 3].filter((d) => !((maze.walls[c] >> d) & 1)).map((d) => maze.neighbor(c, d)).filter((o) => o >= 0 && o !== fork);
  assert.equal(on(from).size, 0, 'a dot right where you stand'); assert.deepEqual([...on(fork)], past(from), 'only the way behind you'); assert.deepEqual(new Set(on(to)), new Set([...past(from), side]));
  assert.ok(!on(side).has(side), 'still marked after going in'); assert.ok(map.untaken().size > map.untaken(...Object.values(maze.centerOf(side))).size || !past(side).length, 'watching shows them all');
  for (const c of maze.floor) on(c); assert.equal(map.untaken().size, 0, 'nothing left to explore'); map.start(maze); assert.equal(map.untaken().size, 0);
});
test('grout goes on every map as soon as one soldier sees it, and off when it is taken', () => {
  for (const big of [false, true]) {
    const m = alone(full(3, 7, { big })); m.abhisheks = []; until(m, 0.1); deaf(m); m.items.filter((i) => i.k === K_GROUT).slice(1).forEach((i) => { i.gone = true; }); const i = m.items.findIndex((o) => o.k === K_GROUT), it = m.items[i], cell = m.maze.cellOf(it.x, it.z), steps = distField(m.maze, cell);
    const behind = m.maze.floor.find((c) => { const p = m.maze.centerOf(c); return steps[c] > 4 && Math.hypot(p.x - it.x, p.z - it.z) < SEE - 1 && !clear(m.maze, p.x, p.z, it.x, it.z); }), away = m.maze.floor.reduce((a, c) => (steps[c] > steps[a] ? c : a)), stand = (id, c) => put(m, id, ...Object.values(m.maze.centerOf(c))), all = () => m.players.map((_, id) => heard(m, id, 'found').length);
    for (const p of m.players) { stand(p.id, away); p.events = []; } it.seen = false; stand(1, behind); wait(m, 0.5); assert.deepEqual(all(), [0, 0, 0], 'seen through a wall');
    stand(1, m.maze.floor.find((c) => steps[c] === 1)); wait(m, 0.2); assert.deepEqual(all(), [1, 1, 1]); const [e] = heard(m, 0, 'found'); assert.deepEqual([e.id, e.i], [1, i]); assert.ok(Math.hypot(e.x - it.x, e.z - it.z) < 0.02); wait(m, 1); assert.deepEqual(all(), [1, 1, 1], 'found twice');
    at(m, 1, it); assert.equal(heard(m, 2, 'pick').at(-1).i, i); step(m, 1, {}); step(m, 1, { b: B_THROW }); const d = heard(m, 2, 'drop').at(-1); assert.equal(d.k, K_GROUT); wait(m, 0.3); assert.deepEqual(all(), [1, 1, 1], 'put down is still known');
  }
  const map = new Walked(); map.start(makeMaze(7)); map.sack(4, { x: 1, z: 2 }); map.sack(5, { x: 3, z: 4 }); map.sack(4); assert.deepEqual([...map.sacks], [[5, { x: 3, z: 4 }]]); map.start(makeMaze(8)); assert.equal(map.sacks.size, 0);
});
test('every player\'s own maze matches the server\'s, however many play', () => {
  for (const big of [false, true]) for (const n of [1, 5, 6, 8]) for (let s = 1; s <= 5; s++) {
    const m = full(n, s, { big }), i = m.intro(0), mine = makeMaze(i.seed, i.big ? MODES.big : MODES.small, undefined, i.players.length);
    for (const k of ['walls', 'exit', 'spawns', 'mirrors', 'varman', 'items']) assert.deepEqual(mine[k], makeMaze(s, m.mode, undefined, n)[k], k); assert.deepEqual(mine.items.map((o) => [o.x, o.z]), m.items.map((o) => [o.x, o.z]), `${n} players`);
  }
});
test('invite links use an address friends can reach', () => {
  const ip = (address, internal = false) => [{ address, internal, family: 'IPv4' }, { address: 'fe80::1', internal, family: 'IPv6' }];
  assert.deepEqual(lanAddresses({ 'Loopback Pseudo-Interface 1': ip('127.0.0.1', true), 'vEthernet (WSL)': ip('172.20.0.1'), Tailscale: ip('100.90.1.2'), Ethernet: ip('169.254.3.4'), eth1: ip('10.0.0.5'), 'Wi-Fi': ip('192.168.1.20') }), ['192.168.1.20', '10.0.0.5']);
  assert.deepEqual(lanAddresses({}), []);
});

// --- walking slowly -----------------------------------------------------------------------------------
const straight = (m, n) => m.maze.floor.map((c) => { for (const d of [0, 1, 2, 3]) { let q = c, k = 0; while (k < n && !((m.maze.walls[q] >> d) & 1) && m.maze.neighbor(q, d) >= 0) { q = m.maze.neighbor(q, d); k++; } if (k === n) return { ...m.maze.centerOf(c), y: [0, -Math.PI / 2, Math.PI, Math.PI / 2][d], dx: DX[d], dz: DZ[d] }; } return null; }).find(Boolean);
test('walking slowly is slower than walking and makes no sound at all', () => {
  const walk = (b, secs) => {
    const m = make(2); until(m, 0.1); const s = straight(m, 3), heard = [], from = m.monster.noise.bind(m.monster); m.monster.noise = (...a) => { heard.push(a); from(...a); };
    put(m, 0, s.x, s.z); const steps = []; m.emit = ((e) => (x, ...r) => { if (x.e === 'step') steps.push(x); return e(x, ...r); })(m.emit.bind(m));
    for (let i = 0; i < secs * 60; i++) { m.input(0, [cmd({ mz: 1, y: s.y, b })]); m.tick(); }
    const p = m.players[0]; return { v: Math.hypot(p.body.x - s.x, p.body.z - s.z) / secs, pace: paceOf(p.body.sp), steps: steps.length, heard: heard.length, noisy: p.noisyAt };
  };
  const slow = walk(B_SLOW, 3), quick = walk(0, 1.5);
  assert.equal(slow.pace, 1); assert.equal(quick.pace, 2); assert.ok(Math.abs(slow.v - SLOW) < 0.15, `${slow.v} m/s`); assert.ok(quick.v > slow.v * 1.5);
  assert.deepEqual([slow.steps, slow.heard, slow.noisy], [0, 0, -9]); assert.ok(quick.noisy > 0 && quick.steps > 0);
});
test('the blind crawler loses someone who walks away slowly', () => {
  const m = make(4); besideCrawler(m); for (let i = 0; i < 60; i++) m.tick(); assert.equal(m.players[0].noisyAt, -9);
  for (let i = 0; i < 120 && m.players[0].alive; i++) { m.input(0, [cmd({ mz: 1, b: B_SLOW, y: i * 0.01 })]); m.tick(); }
  assert.equal(m.players[0].noisyAt, -9);
});

// --- the bigger maze ----------------------------------------------------------------------------------
const bigOne = (n = 3, seed = 7, extra = {}) => alone(full(n, seed, { big: true, ...extra }));
const only = (m, i = 0) => { m.abhisheks = m.abhisheks.slice(i, i + 1); return m.abhisheks[0]; };
test('the bigger maze gives eight minutes, a bell every two and the crawler at half time', () => {
  const m = bigOne(2); m.abhisheks = []; const at = []; let woke = 0;
  while (!m.over) { const n = m.bells.length; m.tick(); if (m.bells.length > n) at.push(Math.round(m.t)); if (!woke && m.monster.awake) woke = Math.round(m.t); }
  assert.deepEqual(at, [120, 240, 360]); assert.equal(woke, 240); assert.equal(m.over.reason, 'time'); assert.ok(Math.abs(m.over.t - 480) < 0.05);
});
test('the smaller maze keeps its rules: no Abhishek, no sabbal, no choice', () => {
  const m = last(make(3), 0); assert.equal(m.abhisheks.length, 0); assert.ok(!m.maze.items.some((i) => i.k === K_SABBAL)); until(m, 1); deaf(m);
  m.kill(m.players[0], null, 'crawler', false, m.monster); m.watch(0); assert.equal(m.players[0].ghost, true);
});
test('eight Abhisheks start away from everyone and from each other', () => {
  for (let s = 1; s <= 20; s++) {
    const m = bigOne(10, s * 7); assert.equal(m.abhisheks.length, 8); assert.equal(new Set(m.abhisheks.map((a) => a.home)).size, 8);
    for (const a of m.abhisheks) for (const p of m.players) assert.ok(distField(m.maze, p.cell)[a.home] >= 7);
  }
});
// Player 0 on one end of a corridor, Abhishek `d` metres down it, facing them.
const facing = (seed = 7, d = 4) => { const m = bigOne(3, seed); until(m, 0.1); deaf(m); const s = straight(m, 5), a = only(m); const off = m.maze.centerOf(m.maze.floor.at(-1)); put(m, 1, off.x, off.z); put(m, 2, off.x, off.z); put(m, 0, s.x, s.z); Object.assign(a, { x: s.x + s.dx * d, z: s.z + s.dz * d, yaw: s.y + Math.PI }); return { m, a, s, b: m.players[0].body }; };
test('three to five bullets put Abhishek down, and it differs from one to the next', () => {
  const seen = new Set();
  for (let s = 1; s <= 24; s++) {
    const { m, a } = facing(s * 13); a.tick = () => {}; let n = 0; while (a.state !== 'dead' && n < 9) { shootAt(m, a, a.x, a.z, 1.1, 1); n++; } seen.add(n);
  }
  assert.deepEqual([...seen].sort(), [3, 4, 5]); assert.deepEqual(ABHISHEK.bullets, [3, 5]);
});
test('about half of them get up again, 30 to 40 seconds later, and can be shot down again', () => {
  let up = 0; const all = 60;
  for (let s = 1; s <= all; s++) {
    const m = bigOne(2, s * 29); until(m, 0.1); const a = only(m); while (!a.hit(20)); const fell = m.t; assert.equal(a.state, 'dead');
    while (m.t < fell + 45 && a.state === 'dead') m.tick();
    if (a.state === 'dead') continue;
    up++; const after = m.t - fell; assert.ok(after >= 29.9 && after <= 40.1, `got up after ${after} s`); assert.equal(a.state, 'rise');
    let n = 1; while (!a.hit(20)) n++; assert.ok(n >= 3 && n <= 5); assert.equal(a.state, 'dead');
  }
  assert.ok(up > all * 0.3 && up < all * 0.7, `${up} of ${all}`);
});
test('Abhishek is slower than a walk, and three blows kill', () => {
  assert.ok(ABHISHEK.chase < WALK); const { m } = facing(7, 1.6), p = last(m, 0).players[0], hp = [100];
  for (let i = 0; i < 60 * 20 && p.alive; i++) { m.tick(); if (p.hp !== hp.at(-1)) hp.push(p.hp); }
  assert.deepEqual(hp.slice(0, 3), [100, 66, 32]); assert.equal(p.alive, false); assert.equal(p.how, 'abhishek'); assert.ok(p.ghost);
});

// --- the sabbal ---------------------------------------------------------------------------------------
test('a sabbal is picked up by walking over it, one at a time, and can be picked up again', () => {
  const m = bigOne(2); m.abhisheks = []; until(m, 0.1); const [one, two] = m.items.filter((i) => i.k === 1), b = m.players[0].body;
  const at = (i) => { put(m, 0, i.x, i.z); m.input(0, [cmd()]); m.tick(); };
  at(one); assert.equal(b.sb, 1); assert.ok(one.gone); at(two); assert.equal(b.sb, 1); assert.ok(!two.gone, 'carried two');
  const s = straight(m, 5); put(m, 0, s.x, s.z); m.input(0, [cmd({ y: s.y, b: B_THROW })]); m.tick(); assert.equal(b.sb, 0); assert.equal(m.flying.length, 1);
  wait(m, 3); assert.equal(m.flying.length, 0); const it = m.items.at(-1); assert.ok(it.k === 1 && !it.gone); assert.ok(m.maze.floor.includes(m.maze.cellOf(it.x, it.z)));
  at(it); assert.equal(b.sb, 1);
});
test('a sabbal knocks back every kind of monster, and stops it for a moment', () => {
  for (const kind of ['crawler', 'hod', 'jobbed', 'abhishek']) {
    const m = full(3, 7, { big: true }); until(m, 0.1); const s = straight(m, 6), jobbed = m.jobbed[0], [ab] = m.abhisheks; m.abhisheks = []; m.jobbed = [];
    m.hurt = () => {}; const h = m.hod, c = m.monster, o = { crawler: c, hod: h, jobbed, abhishek: ab }[kind];
    if (kind === 'hod') h.call(m.players[1], 2); else m.hod.tick = () => {};
    if (kind === 'crawler') c.wake('kill'); else { c.tick = () => {}; }
    if (kind === 'jobbed') { m.jobbed = [jobbed]; jobbed.next = jobbed.at = m.maze.cellOf(s.x + s.dx * 4, s.z + s.dz * 4); } if (kind === 'abhishek') m.abhisheks = [ab];
    put(m, 0, s.x, s.z); m.players[0].body.sb = 1; Object.assign(o, { awake: true, x: s.x + s.dx * 4, z: s.z + s.dz * 4 }); if (kind === 'hod') Object.assign(h, { state: 'hunt', prey: 0, marked: 0, timer: 0, path: null });
    m.input(0, [cmd({ y: s.y, b: B_THROW })]); const along = () => (o.x - s.x) * s.dx + (o.z - s.z) * s.dz; let far = 0, least = 9;
    for (let i = 0; i < 60; i++) { m.tick(); far = Math.max(far, along()); if (i > 20) least = Math.min(least, along()); }
    assert.ok(far > 4 + CELL, `${kind} went back ${(far - 4).toFixed(2)} m`); assert.ok(far < 13, `${kind} flew ${far} m`); assert.ok(least > 3.5, `${kind} came straight on`);
    assert.ok(m.maze.floor.includes(m.maze.cellOf(o.x, o.z))); for (let i = 0; i < 60 * 8; i++) m.tick(); assert.ok(m.maze.floor.includes(m.maze.cellOf(o.x, o.z)), `${kind} got stuck`);
  }
});
test('whoever dies with a sabbal drops it', () => { const m = bigOne(3); until(m, 0.1); m.players[0].body.sb = 1; const n = m.items.length; m.kill(m.players[0], m.players[1], 'pistol'); assert.equal(m.players[0].body.sb, 0); assert.equal(m.items.length, n + 2); assert.equal(m.items[n].k, K_SABBAL); });

// --- haunting, or watching ----------------------------------------------------------------------------
test('in the bigger maze the dead haunt it until they choose to watch, and the round goes on', () => {
  const m = bigOne(1, 7, { roster: [...people(1), { name: 'A', bot: 'normal' }, { name: 'B', bot: 'normal' }] }); last(m, 0); until(m, 0.1); m.abhisheks = []; for (const p of m.players) if (p.brain) p.brain.tick = () => ({ s: 1, mx: 0, mz: 0, y: 0, p: 0, b: 0, rt: 999 });
  m.kill(m.players[0], null, 'crawler', false, m.monster); m.monster.tick = () => {}; assert.equal(m.players[0].ghost, true); m.watch(0); assert.equal(m.players[0].ghost, false);
  const t = m.t; m.input(0, [cmd({ b: B_ACT })]); wait(m, 20); assert.equal(m.over, null, 'ended without them'); assert.ok(m.t > t + 19); assert.ok(m.snapshot(0).pl.length >= 2, 'nothing to watch');
  m.watch(1); assert.equal(m.players[1].alive, true); m.watch(99);
});

// --- grout and the gate -------------------------------------------------------------------------------
const BOTH = [MODES.small, MODES.big], ways = (z, c) => [0, 1, 2, 3].filter((d) => !((z.walls[c] >> d) & 1)).length;
const step = (m, id, o) => { m.input(id, [cmd(o)]); m.tick(); };
const at = (m, id, i) => { put(m, id, i.x, i.z); step(m, id); };
const heard = (m, id, e) => m.players[id].events.filter((v) => v.e === e);
const atGate = (m, id, far = 1.2) => { const e = m.maze.exit; put(m, id, e.x - DX[e.dir] * far, e.z - DZ[e.dir] * far); };
const bring = (m, id) => { m.players[id].body.sb = K_GROUT; atGate(m, id); step(m, id); };
test('the grout lies in dead ends, away from the gate, the mirrors and Varman', () => {
  for (const mode of BOTH) for (let s = 1; s <= 40; s++) {
    const z = makeMaze(s * 419, mode), f = distField(z, z.exit.cell), cells = z.items.filter((i) => i.k === K_GROUT).map((i) => z.cellOf(i.x, i.z)), blind = cells.filter((c) => ways(z, c) === 1).length;
    assert.equal(cells.length, mode.grout); assert.equal(new Set(cells).size, cells.length); assert.ok(blind >= cells.length - 1, `${blind} of ${cells.length} in dead ends`);
    for (const c of cells) { assert.ok(f[c] >= 5 && f[c] < z.n * z.n); assert.notEqual(c, z.varman); assert.ok(!z.mirrors.some((q) => q.cell === c) && !z.spawns.includes(c)); }
  }
});
test('how much grout opens the gate depends on how many soldiers there are', () => {
  const need = (big, n) => full(n, 7, { big }).gate.need;
  assert.deepEqual([1, 2, 3, 5, 8].map((n) => need(false, n)), [2, 2, 2, 3, 3]); assert.deepEqual([1, 2, 3, 4, 5, 6, 8, 10].map((n) => need(true, n)), [2, 3, 4, 5, 6, 6, 6, 6], 'one more than there are soldiers, up to six');
});
test('nobody gets through the gate while it is shut', () => {
  for (const big of [false, true]) for (let s = 1; s <= 10; s++) {
    const m = alone(full(2, s * 61, { big })); m.abhisheks = []; until(m, 0.1); const e = m.maze.exit, [dx, dz] = DIR[e.dir], b = m.players[0].body; atGate(m, 0);
    for (let i = 0; i < 120; i++) step(m, 0, { mz: 1, y: Math.atan2(-dx, -dz) + Math.sin(i * 0.2) * 0.6, b: B_RUN });
    assert.ok(!m.players[0].out && !m.maze.outside(b.x, b.z, 0)); open(m); for (let i = 0; i < 180 && !m.players[0].out; i++) step(m, 0, { mz: 1, y: Math.atan2(-dx, -dz) }); assert.ok(m.players[0].out, 'could not walk out once it was open');
  }
});
test('one sack at a time, F puts it down, and it can be fetched again after walking away', () => {
  const m = make(2); until(m, 0.1); const [one, two] = m.items.filter((i) => i.k === K_GROUT), b = m.players[0].body;
  at(m, 0, one); assert.equal(b.sb, K_GROUT); assert.ok(one.gone); at(m, 0, two); assert.ok(!two.gone, 'carried two');
  const s = straight(m, 4); put(m, 0, s.x, s.z); step(m, 0, { b: B_THROW }); assert.equal(b.sb, 0); assert.equal(m.flying.length, 0, 'threw the grout'); const it = m.items.at(-1); assert.equal(it.k, K_GROUT);
  for (let i = 0; i < 60; i++) step(m, 0); assert.equal(b.sb, 0, 'picked it straight up again');
  at(m, 1, it); assert.equal(m.players[1].body.sb, K_GROUT, 'somebody else can take it at once'); step(m, 1, {}); step(m, 1, { b: B_THROW }); const back = m.items.at(-1); at(m, 0, back); assert.equal(b.sb, K_GROUT);
});
test('grout takes the place of a sabbal, and a sabbal never takes the place of grout', () => {
  const m = bigOne(2); m.abhisheks = []; until(m, 0.1); const b = m.players[0].body, [bar, other] = m.items.filter((i) => i.k === K_SABBAL), sack = m.items.find((i) => i.k === K_GROUT);
  at(m, 0, bar); assert.equal(b.sb, K_SABBAL); at(m, 0, sack); assert.equal(b.sb, K_GROUT); assert.equal(m.items.at(-1).k, K_SABBAL, 'the sabbal is lost'); at(m, 0, other); assert.equal(b.sb, K_GROUT); assert.ok(!other.gone);
});
test('whoever dies with grout drops it there', () => {
  const m = make(3); until(m, 1); const s = straight(m, 3); put(m, 0, s.x, s.z); m.players[0].body.sb = K_GROUT; m.kill(m.players[0], null, 'jobbed', false, m.monster);
  const it = m.items.find((i) => i.k === K_GROUT && Math.hypot(i.x - s.x, i.z - s.z) < 0.1); assert.ok(it && !it.gone); at(m, 1, it); assert.equal(m.players[1].body.sb, K_GROUT);
});
test('the first sack marks the gate for everyone, and the bells stop', () => {
  const m = make(5); until(m, 1); assert.deepEqual(m.snapshot(1).gt, [0, 3, 0, 0]); bring(m, 0);
  assert.equal(m.players[0].body.sb, 0); assert.deepEqual(m.snapshot(1).gt, [1, 3, 1, 0]); assert.equal(m.players[0].brought, 1);
  const [e] = heard(m, 2, 'gate'); assert.deepEqual([e.k, e.first, e.n, e.need, e.id], ['grout', 1, 1, 3, 0]); assert.ok(Math.hypot(e.x - m.maze.exit.x, e.z - m.maze.exit.z) < 0.01);
  until(m, 50); assert.equal(m.bells.length, 0); bring(m, 1); assert.equal(heard(m, 2, 'gate')[1].first, 0);
});
test('the last sack starts ten seconds of siren, which every hunter hears, then the gate opens for good', () => {
  const m = bigOne(3); until(m, 1); m.hurt = () => {}; assert.ok(!m.monster.awake && !m.hod.awake); for (let i = 0; i < 4; i++) bring(m, i % 3);
  const t = m.t; assert.equal(m.snapshot(0).gt[2], 2); assert.ok(m.monster.awake && m.hod.awake, 'the siren wakes them'); assert.ok(m.maze.gate);
  const e = m.maze.exit, closest = [99, 99]; m.players.forEach((p) => { p.out = false; put(m, p.id, ...Object.values(m.maze.centerOf(m.maze.spawns[p.id]))); });
  while (!m.gate.open) { m.tick(); [m.monster, m.hod].forEach((o, i) => { closest[i] = Math.min(closest[i], Math.hypot(o.x - e.x, o.z - e.z)); }); } assert.ok(Math.abs(m.t - t - GATE.siren) < 0.05 && GATE.siren === 10, `took ${m.t - t} s`); assert.equal(m.maze.gate, null);
  assert.ok(closest.every((d) => d < CELL * 2), `came no closer than ${closest} m`); assert.equal(m.snapshot(0).gt[2], 3); assert.deepEqual(heard(m, 1, 'gate').map((v) => v.k).slice(-2), ['siren', 'open']);
  m.players[0].body.sb = K_GROUT; atGate(m, 0); step(m, 0); assert.equal(m.gate.in, 4, 'took more than it needs');
});

// --- a spare life, and what a body is good for --------------------------------------------------------
test('the first death costs five seconds, the second one is final', () => {
  const m = make(3); until(m, 1); deaf(m); const p = m.players[0], from = { x: p.body.x, z: p.body.z }; Object.assign(p.body, { has: 1, w: 1, m1: 9, r1: 9 }); assert.equal(LIVES, 2);
  m.kill(p, null, 'monster'); const t = m.t; assert.equal(p.ghost, false); assert.ok(m.snapshot(0).bk > 4.9); const n = p.body.x; step(m, 0, { mz: 1 }); assert.equal(p.body.x, n, 'walked while down');
  while (!p.alive) m.tick(); assert.ok(Math.abs(m.t - t - BACK) < 0.05 && BACK === 5); assert.equal(p.hp, HP); assert.deepEqual([p.body.m0, p.body.r0, p.body.has, p.body.w], [GUNS[0].mag, 0, 0, 0]);
  assert.ok(Math.hypot(p.body.x - from.x, p.body.z - from.z) > SEE, 'came back where it happened'); assert.equal(heard(m, 1, 'back')[0].x, undefined, 'told the others where'); assert.equal(m.snapshot(0).lv, 1);
  m.kill(p, null, 'monster'); assert.equal(p.ghost, true); wait(m, 8); assert.equal(p.alive, false);
});
test('coming back is always far from everything that hunts', () => {
  for (let s = 1; s <= 25; s++) {
    const m = alone(full(4, s * 37, { big: s % 2 === 0 })); m.jobbed = full(4, s * 37, { big: s % 2 === 0 }).jobbed; until(m, 1); m.monster.wake('time'); m.tick(); m.kill(m.players[0], null, 'monster'); while (!m.players[0].alive) m.tick();
    const b = m.players[0].body; for (const o of m.beasts()) assert.ok(Math.hypot(o.x - b.x, o.z - b.z) > SEE - 0.5, `seed ${s}: one is ${Math.hypot(o.x - b.x, o.z - b.z).toFixed(1)} m away`);
  }
});
test('Hod costs a life like anything else, and leaves no ghost after the last', () => {
  const m = make(3); until(m, 1); deaf(m); const p = m.players[0]; m.kill(p, null, 'hod'); assert.equal(p.ghost, false); wait(m, 5.1); assert.ok(p.alive); m.kill(p, null, 'hod'); wait(m, 6); assert.ok(!p.alive && !p.ghost);
});
test('a body gives four bullets, once, unless Hod ate it', () => {
  const m = make(4); until(m, 1); deaf(m); const s = straight(m, 3), b = m.players[1].body, spare = b.r0, loose = () => m.items.filter((i) => i.k === K_BULLETS); put(m, 0, s.x, s.z);
  m.kill(m.players[0], null, 'jobbed', false, m.monster); const [it] = loose(); assert.equal(it.n, BODY_BULLETS); assert.equal(BODY_BULLETS, 4); at(m, 1, it); assert.equal(b.r0, spare + 4); assert.ok(it.gone); at(m, 1, it); at(m, 2, it); assert.equal(b.r0, spare + 4); assert.equal(m.players[2].body.r0, spare);
  m.kill(m.players[3], null, 'hod'); assert.equal(loose().length, 1);
});
test('Abhishek drops six bullets the first time he goes down, and none after he has got up again', () => {
  let again = 0;
  for (let s = 1; s <= 24; s++) {
    const m = bigOne(2, s * 29); until(m, 0.1); const a = only(m), loose = () => m.items.filter((i) => i.k === K_BULLETS); while (!a.hit(20)); assert.equal(loose().length, 1); assert.equal(loose()[0].n, 6); assert.equal(ABHISHEK.drops, 6);
    assert.ok(Math.hypot(loose()[0].x - a.x, loose()[0].z - a.z) < 1); while (m.t < 45 && a.state === 'dead') m.tick(); if (a.state === 'dead') continue;
    while (!a.hit(20)); again++; assert.equal(loose().length, 1, 'dropped more the second time');
  }
  assert.ok(again > 2);
});

// --- who wakes when, and who shoots whom --------------------------------------------------------------
test('no ghost can call Hod before three eighths of the round are over', () => {
  for (const [big, from] of [[false, 67.5], [true, 180]]) {
    const m = last(alone(full(3, 7, { big })), 0); m.abhisheks = []; deaf(m); until(m, 1); m.kill(m.players[0], null, 'monster'); assert.equal(HOD.from * m.mode.time, from);
    const y = () => { const b = m.players[1].body, s = m.maze.size; put(m, 0, b.x < s / 2 ? b.x + 2 : b.x - 2, b.z); return b.x < s / 2 ? Math.PI / 2 : -Math.PI / 2; };
    until(m, from - 0.5); step(m, 0, { y: y(), b: B_FIRE }); assert.equal(m.hod.awake, false); assert.ok(m.snapshot(0).g[1] > 0); wait(m, 0.6); step(m, 0, { y: y(), b: B_FIRE }); assert.equal(m.hod.awake, true);
  }
});
const withBots = (n, seed, extra) => new Match({ seed, roster: [...people(1), ...Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot: 'normal' }))], ...extra });
test('bots shoot nobody who has not shot at them', () => {
  const m = alone(withBots(1, 7)); until(m, 1); deaf(m); const s = straight(m, 4), foe = m.players[1]; let shots = 0;
  const stand = () => { put(m, 0, s.x, s.z); put(m, 1, s.x + s.dx * 4, s.z + s.dz * 4); foe.brain.yaw = s.y + Math.PI; foe.body.y = s.y + Math.PI; };
  for (let i = 0; i < 300; i++) { stand(); m.tick(); } shots = foe.shots; assert.equal(shots, 0);
  stand(); foe.hist = []; for (let i = 0; i < 60 && foe.hp === HP; i++) step(m, 0, { y: s.y, p: -0.12, b: i % 12 < 6 ? B_FIRE : 0 }); assert.ok(foe.hp < HP); foe.hp = HP;
  for (let i = 0; i < 360 && !foe.shots; i++) { stand(); m.players[0].hp = foe.hp = HP; m.tick(); } assert.ok(foe.shots > 0, 'took it lying down');
});
test('bots bring grout to the gate by themselves', () => {
  let brought = 0; for (const s of [3, 5, 8, 13]) { const m = new Match({ seed: s, roster: Array.from({ length: 5 }, (_, i) => ({ name: 'B' + i, bot: 'hard' })), playOn: true }); until(m, 999); brought += m.gate.in; assert.ok(!m.kills.some((k) => k.how === 'pistol'), 'they shot each other'); }
  assert.ok(brought >= 4, `${brought} sacks in four rounds`);
});

// --- Varman -------------------------------------------------------------------------------------------
const party = (n = 4, seed = 7, extra = {}) => { const m = full(n, seed, extra); m.jobbed = []; m.abhisheks = []; until(m, 0.1); return m; };
const beforeHim = (m, id, far = 1.3) => { const v = m.varman; put(m, id, v.x - Math.sin(v.yaw) * far, v.z - Math.cos(v.yaw) * far); };
const elsewhere = (m, id) => { const v = m.varman, far = m.maze.spawns.map(m.maze.centerOf).sort((a, b) => Math.hypot(b.x - v.x, b.z - v.z) - Math.hypot(a.x - v.x, a.z - v.z)); put(m, id, far[0].x, far[0].z); };
test('there is one Varman, at the end of a blind corridor, in both mazes', () => {
  for (const mode of BOTH) for (let s = 1; s <= 60; s++) {
    const z = makeMaze(s * 211, mode); assert.equal(ways(z, z.varman), 1); assert.notEqual(z.varman, z.exit.cell); assert.ok(!z.spawns.includes(z.varman) && !z.mirrors.some((q) => q.cell === z.varman)); assert.ok(z.mirrors.length <= MIRRORS && z.mirrors.length > 0);
    assert.ok(distField(z, z.exit.cell)[z.varman] < z.n * z.n);
  }
});
test('whoever finds Varman gets a magazine, once, and puts him on everyone’s map', () => {
  const m = party(), b = m.players[0].body, spare = b.r0; elsewhere(m, 3); assert.equal(m.snapshot(3).vm, undefined, 'gave himself away'); beforeHim(m, 0); step(m, 0); assert.equal(b.r0, spare + GUNS[0].mag); assert.equal(m.snapshot(0).sf, 1);
  assert.deepEqual(m.snapshot(3).vm.slice(0, 2), [Math.round(m.varman.x * 100) / 100, Math.round(m.varman.z * 100) / 100]); m.players[3].events = []; elsewhere(m, 0); step(m, 0); assert.equal(m.snapshot(0).sf, undefined); beforeHim(m, 0); wait(m, 1); assert.equal(b.r0, spare + GUNS[0].mag, 'gave a second one');
  beforeHim(m, 1); step(m, 1); assert.equal(m.players[1].body.r0, spare + GUNS[0].mag); assert.deepEqual(heard(m, 2, 'varman').map((e) => [e.k, e.id, e.first]), [['met', 0, 1], ['met', 1, 0]]);
});
test('Varman heals slowly, and only up to full health', () => {
  const m = party(); m.players[0].hp = 40; m.players[1].hp = 40; beforeHim(m, 0); wait(m, 10); assert.ok(Math.abs(m.players[0].hp - 40 - VARMAN.heal * 10) < 0.2 && VARMAN.heal === 3); assert.equal(m.players[1].hp, 40); wait(m, 15); assert.equal(m.players[0].hp, HP);
});
test('nothing hunts or hurts anyone standing with Varman', () => {
  for (const kind of ['crawler', 'hod', 'jobbed', 'abhishek']) {
    const m = full(3, 7, { big: true }), v = m.varman; until(m, 0.1); beforeHim(m, 0, 1.6); step(m, 0); elsewhere(m, 1); elsewhere(m, 2); const o = { crawler: m.monster, hod: m.hod, jobbed: m.jobbed[0], abhishek: m.abhisheks[0] }[kind], beast = [m.monster, m.hod, m.jobbed[0], m.abhisheks[0]];
    m.jobbed = kind === 'jobbed' ? [o] : []; m.abhisheks = kind === 'abhishek' ? [o] : []; if (kind === 'crawler') o.wake('time'); if (kind === 'hod') { m.hod.call(m.players[0], 2); Object.assign(o, { state: 'hunt', prey: 0, timer: 0 }); } assert.ok(beast.includes(o));
    Object.assign(o, { awake: true, x: v.x - Math.sin(v.yaw) * 2.2, z: v.z - Math.cos(v.yaw) * 2.2 });
    for (let i = 0; i < 60 * 12; i++) { if (i % 40 === 0) beforeHim(m, 0, 1.6); step(m, 0, { mx: i % 20 < 10 ? 1 : -1, y: v.yaw, b: i % 40 === 0 ? B_FIRE : 0 }); }
    assert.equal(m.players[0].hp, HP, `${kind} got them`); assert.ok(m.players[0].alive && m.players[0].safe);
  }
});
test('after the third visitor Varman stays 45 seconds, then moves to another dead end or leaves for good', () => {
  const seen = { moved: 0, gone: 0 };
  for (let s = 1; s <= 24; s++) {
    const m = party(4, s * 43), v = m.varman, from = v.cell, spot = { x: v.x, z: v.z }; deaf(m); const visit = (id) => { beforeHim(m, id); step(m, id); elsewhere(m, id); step(m, id); };
    visit(0); visit(1); visit(0); assert.equal(v.goAt, 0); wait(m, 3); visit(2); const t = m.t; assert.ok(Math.abs(v.goAt - t - VARMAN.stay) < 0.1 && VARMAN.stay === 45); assert.ok(m.snapshot(3).vm[4] > 44); visit(3); m.players[3].events = [];
    while (m.t < t + 44.8) m.tick(); assert.ok(v.here && v.cell === from); wait(m, 0.5); const [e] = heard(m, 3, 'varman'); seen[e.k]++; assert.ok(Math.hypot(e.x - spot.x, e.z - spot.z) < 0.02, 'gave the new place away');
    if (e.k === 'gone') { assert.equal(v.here, false); assert.equal(m.snapshot(0).vm, undefined); wait(m, 20); assert.equal(v.here, false); continue; }
    assert.ok(v.here && !v.found && v.cell !== from); assert.equal(ways(m.maze, v.cell), 1); const b = m.players[0].body, spare = b.r0; beforeHim(m, 0); step(m, 0); assert.equal(b.r0, spare + GUNS[0].mag, 'nothing for finding him again');
  }
  assert.ok(seen.moved > 4 && seen.gone > 4, JSON.stringify(seen));
});
test('if nobody has found him by 4:30 Varman turns it up for everyone, 1:41 in the smaller maze', () => {
  for (const [big, from] of [[true, 270], [false, 101.25]]) {
    const m = party(3, 7, { big }); deaf(m); for (const p of m.players) elsewhere(m, p.id); assert.equal(VARMAN.loud * m.mode.time, from); until(m, from - 0.2); assert.equal(m.varman.loud, false); m.players[1].events = []; wait(m, 0.4);
    assert.equal(m.varman.loud, true); assert.equal(m.snapshot(2).vm[3], 2); assert.equal(heard(m, 1, 'varman').filter((e) => e.k === 'loud').length, 1); beforeHim(m, 0); step(m, 0); assert.equal(m.varman.loud, false); assert.equal(m.snapshot(2).vm[3], 1);
    const n = party(3, 7, { big }); deaf(n); beforeHim(n, 0); step(n, 0); until(n, from + 1); assert.equal(n.varman.loud, false, 'shouted after he had been found');
  }
});
test('nobody walks through Varman, and his place is free once he has gone', () => {
  const m = party(2), v = m.varman, b = m.players[0].body, here = () => m.maze.near[v.cell].length, boxes = here(); beforeHim(m, 0, 1.6); for (let i = 0; i < 120; i++) step(m, 0, { mz: 1, y: Math.atan2(-(v.x - b.x), -(v.z - b.z)) });
  assert.ok(Math.hypot(b.x - v.x, b.z - v.z) > 0.4, 'stood inside him'); m.rand = Object.assign(() => 0.99, m.rand); v.leave(); assert.equal(v.here, false); assert.equal(here(), boxes - 1);
});
test('the map marks the gate and Varman once they are found, and forgets them with the round', () => {
  const map = new Walked(), maze = makeMaze(7); map.start(maze); assert.ok(!map.gate && !map.varman); map.mark('gate', { x: 1, z: 2 }); map.mark('varman', { x: 3, z: 4 }); assert.deepEqual([map.gate, map.varman], [{ x: 1, z: 2 }, { x: 3, z: 4 }]);
  assert.equal(map.cells.size, 0, 'lit the floor'); map.mark('varman', null); assert.equal(map.varman, null); map.start(maze); assert.ok(!map.gate && !map.varman);
});
