// The rules of a round, checked without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../shared/match.js';
import { makeMaze, distField, cellOf, centerOf } from '../shared/maze.js';
import { lanAddresses } from '../lan.js';
import { N, RUN, MON, REVEAL_TIME, GUNS, TICK, ROUND_TIME, SIZE } from '../shared/constants.js';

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
    assert.ok(d[0] > 3 && d[0] <= 22.1, `first ring ${d[0]}`); assert.ok(d[1] > 3 && d[1] <= 12.1, `second ring ${d[1]}`); assert.ok(d[2] < 0.01, 'the last ring is exact');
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

test('the crawler is slightly slower than a running soldier', () => { assert.ok(MON.hunt < RUN && MON.hunt > RUN * 0.8); });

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
test('running beside the crawler gets you hunted and killed', () => {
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
  for (let i = 0; i < 120; i++) { const x = p.x, z = p.z; m.input(0, Array.from({ length: 10 }, () => cmd({ mz: 1, y: i * 0.02 }))); m.tick(); far += Math.hypot(p.x - x, p.z - z); }
  assert.ok(far <= RUN * 2 + 2.2, `moved ${far.toFixed(1)} m in 2 s`);
});
test('garbage input is ignored', () => {
  const m = make(2); until(m, 1);
  for (const bad of [null, 'x', [null], [[NaN, 1]], [['a', {}, []]], [[1e9, Infinity, NaN, NaN, NaN, NaN, NaN]]]) m.input(0, bad);
  for (let i = 0; i < 10; i++) m.tick();
  assert.ok(Number.isFinite(m.players[0].body.x) && Number.isFinite(m.players[0].body.y));
});
test('dying with a rifle leaves it behind', () => {
  const m = make(3); until(m, 1); Object.assign(m.players[1].body, { has: 1, w: 1, m1: 12, r1: 30 }); const n = m.items.length;
  m.kill(m.players[1], m.players[0], 'pistol'); assert.equal(m.items.length, n + 1); assert.equal(m.items[n].m, 12);
});

test('invite links use an address friends can reach', () => {
  const ip = (address, internal = false) => [{ address, internal, family: 'IPv4' }, { address: 'fe80::1', internal, family: 'IPv6' }];
  assert.deepEqual(lanAddresses({ 'Loopback Pseudo-Interface 1': ip('127.0.0.1', true), 'vEthernet (WSL)': ip('172.20.0.1'), Tailscale: ip('100.90.1.2'), Ethernet: ip('169.254.3.4'), eth1: ip('10.0.0.5'), 'Wi-Fi': ip('192.168.1.20') }), ['192.168.1.20', '10.0.0.5']);
  assert.deepEqual(lanAddresses({}), []);
});
