// The rules of a round, checked without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../shared/match.js';
import { makeMaze, distField, cellOf, centerOf } from '../shared/maze.js';
import { lanAddresses } from '../lan.js';
import { N, CELL, WALK, RUN, RUN_FOR, REST_FOR, MON, HOD, GHOST, SCARES, SEE, TORCH, BELL_ERROR, REVEAL_TIME, GUNS, TICK, ROUND_TIME, SIZE, B_FIRE, B_RUN, B_ACT } from '../shared/constants.js';

const people = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, bot: false }));
const make = (n = 3, seed = 7, extra = {}) => new Match({ seed, roster: people(n), ...extra });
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
    for (const i of [0, 1]) assert.ok(d[i] > 1 && d[i] <= BELL_ERROR[i][1] + 0.1, `ring ${i + 1} is ${d[i]} m off`);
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

test('the first kill wakes the crawler early', () => {
  const m = make(3); until(m, 5); assert.equal(m.monster.awake, false);
  m.kill(m.players[1], m.players[0], 'pistol'); assert.equal(m.monster.awake, true); assert.equal(m.over, null);
});

test('the crawler is slightly slower than a walking soldier', () => { assert.ok(MON.hunt < WALK && MON.hunt > WALK * 0.8); });

function corridor(m) {                              // two connected cells
  for (let c = 0; c < N * N; c++) if (!((m.maze.walls[c] >> 1) & 1) && c % N < N - 1) return [centerOf(c), centerOf(c + 1)];
}
function besideCrawler(m) {
  until(m, 1); m.kill(m.players[2], m.players[1], 'pistol');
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
const farFrom = (it) => (it.x < SIZE / 2 ? [SIZE - 2, SIZE - 2] : [2, 2]);

test('the server does not send you soldiers you could not see', () => {
  const m = make(2); until(m, 1); put(m, 0, 2, 2); put(m, 1, SIZE - 2, SIZE - 2); m.tick();
  assert.equal(m.snapshot(0).pl.length, 0);
});

test('a shot kills through ordinary input, and the last one standing wins', () => {
  const m = make(2); until(m, 1); const [a, b] = corridor(m); put(m, 0, a.x, a.z); put(m, 1, b.x, b.z); m.players[1].hist = [];
  for (let i = 0; i < 300 && !m.over; i++) { m.input(0, [cmd({ y: -Math.PI / 2, p: -0.1, b: i % 14 < 7 ? 1 : 0 })]); m.input(1, [cmd()]); m.tick(); }
  assert.equal(m.over.reason, 'last'); assert.deepEqual(m.over.winners, [0]); assert.equal(m.over.kills[0].how, 'pistol');
});

const walkOut = (m, id) => { const e = m.maze.exit, [dx, dz] = DIR[e.dir]; put(m, id, e.x + dx * 0.5, e.z + dz * 0.5); const y = Math.atan2(-dx, -dz); for (let i = 0; i < 90 && !m.players[id].out && !m.over; i++) { m.input(id, [cmd({ mz: 1, y })]); m.tick(); } };
test('walking out of the exit wins', () => {
  const m = make(3); until(m, 1); walkOut(m, 1);
  assert.equal(m.over.reason, 'escape'); assert.deepEqual(m.over.winners, [1]);
});
test('with the other rule, everyone who gets out wins', () => {
  const m = make(3, 7, { firstOut: false }); until(m, 1); walkOut(m, 1); assert.equal(m.over, null); walkOut(m, 2); assert.equal(m.over, null);
  until(m, 999); assert.deepEqual(m.over.winners, [1, 2]);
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
  const m = make(4); until(m, 1); assert.equal(m.items.length, 1);
  Object.assign(m.players[1].body, { has: 1, w: 1, m1: 12, r1: 30 }); m.kill(m.players[1], m.players[0], 'pistol');
  assert.equal(m.items.length, 2); assert.equal(m.items[1].m, 12); assert.equal(m.players[1].body.has, 0);
  Object.assign(m.players[2].body, { has: 1, w: 1, m1: 0, r1: 0 }); m.kill(m.players[2], m.players[0], 'pistol'); assert.equal(m.items.length, 3);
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

const haunted = (n = 4) => { const m = make(n); until(m, 1); for (const p of m.players) put(m, p.id, ...Object.values(centerOf(m.maze.spawns[p.id]))); m.kill(m.players[0], m.players[1], 'pistol'); return m; };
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
  const m = haunted(); deaf(m); const point = () => { m.input(0, [cmd({ y: beside(m, 2), b: B_FIRE })]); m.tick(); };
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
  for (let i = 0; i < 60 * 8; i++) { if (i % 60 === 0) { away ^= 1; put(m, 2, ...(away ? [2, 2] : [SIZE - 2, SIZE - 2])); } m.tick(); if (m.hod.speed > HOD.speed + 0.1) fast = i; top = Math.max(top, m.hod.speed); }
  assert.ok(top > WALK * 1.9 && top <= WALK * 2 + 0.1, `top speed ${top}`); assert.ok(fast * TICK > 3 && fast * TICK <= HOD.rise + 3.1, `still boosted after ${fast * TICK} s`);
});
test('Hod kills in two hits and eats what is left: no ghost', () => {
  const m = haunted(); deaf(m); const p = m.players[2], hp = [100]; m.hod.call(p, 0);
  for (let i = 0; i < 60 * 30 && p.alive; i++) { m.tick(); if (p.hp !== hp.at(-1)) hp.push(p.hp); }
  assert.deepEqual(hp, [100, 50, 0]); assert.equal(p.how, 'hod'); assert.equal(p.ghost, false); assert.equal(m.hod.state, 'eat'); assert.equal(m.over, null);
  const at = { ...p.body }; m.input(2, [cmd({ mz: 1 })]); m.tick(); assert.equal(p.body.x, at.x); assert.equal(m.snapshot(2).g, undefined);
});
test('the round goes on while a person is haunting it, and ends once nobody is left in it', () => {
  const roster = [...people(1), ...[1, 2, 3].map((i) => ({ name: 'B' + i, bot: 'easy' }))];
  const start = () => { const m = new Match({ seed: 7, roster }); m.players.forEach((p) => { if (p.brain) p.brain.tick = () => p.brain.press(0, 0, 0); }); until(m, 1); deaf(m); return m; };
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

test('invite links use an address friends can reach', () => {
  const ip = (address, internal = false) => [{ address, internal, family: 'IPv4' }, { address: 'fe80::1', internal, family: 'IPv6' }];
  assert.deepEqual(lanAddresses({ 'Loopback Pseudo-Interface 1': ip('127.0.0.1', true), 'vEthernet (WSL)': ip('172.20.0.1'), Tailscale: ip('100.90.1.2'), Ethernet: ip('169.254.3.4'), eth1: ip('10.0.0.5'), 'Wi-Fi': ip('192.168.1.20') }), ['192.168.1.20', '10.0.0.5']);
  assert.deepEqual(lanAddresses({}), []);
});
