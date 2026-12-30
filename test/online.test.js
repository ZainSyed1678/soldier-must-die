// Rooms, over real WebSocket connections to a real server process.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import WebSocket from 'ws';
import { newBody } from '../shared/player.js';
import { VARMAN } from '../shared/constants.js';

const PACKED = Object.keys(newBody(0, 0));

const PORT = 20000 + Math.floor(Math.random() * 20000);
let server;
before(async () => {
  server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, x) => { server.stdout.on('data', (d) => String(d).includes('running') && r()); server.on('exit', () => x(new Error('the server did not start'))); });
});
after(() => server.kill());

async function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), c = { ws, log: [], wait: [] };
  ws.on('message', (d) => { const m = JSON.parse(d); c.log.push(m); c.wait = c.wait.filter((w) => !(w.f(m) && (w.r(m), true))); });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.next = (f, ms = 4000) => new Promise((r, x) => { const t = setTimeout(() => x(new Error('timed out waiting for ' + f)), ms); c.wait.push({ f, r: (m) => { clearTimeout(t); r(m); } }); });
  await new Promise((r) => ws.on('open', r));
  return c;
}
async function room(n) {
  const host = await client(), p = host.next((m) => m.k === 'room'); host.send({ k: 'create', name: 'Host' });
  const { code } = await p, all = [host];
  for (let i = 1; i < n; i++) { const c = await client(), j = c.next((m) => m.k === 'room'); c.send({ k: 'join', name: 'P' + i, code: code.toLowerCase() }); await j; all.push(c); }
  return { code, all };
}
const close = (l) => l.forEach((c) => c.ws.close());

// The page's own connection, so these rounds run the code people really play with.
async function page() {
  const src = await readFile(new URL('../public/js/net.js', import.meta.url), 'utf8'), shared = new URL('../shared/', import.meta.url).href;
  const { Online } = await import('data:text/javascript,' + encodeURIComponent(src.replaceAll("'/shared/", `'${shared}`)));
  globalThis.WebSocket = WebSocket; globalThis.location = { protocol: 'http:', host: `127.0.0.1:${PORT}` };
  const c = { log: [], wait: [] };
  c.line = new Online((m) => { c.log.push(m); c.wait = c.wait.filter((w) => !(w.f(m) && (w.r(m), true))); }, () => {});
  c.ws = c.line; c.send = (m) => c.line.send(m); c.act = (s) => c.line.tick([s, 0, 0, 0, 0, 0, 0]);
  c.next = (f, ms = 4000) => new Promise((r, x) => { const t = setTimeout(() => x(new Error('timed out waiting for ' + f)), ms); c.wait.push({ f, r: (m) => { clearTimeout(t); r(m); } }); });
  return c;
}
const joins = async (code) => { const c = await client(), j = c.next((m) => m.k === 'room'); c.send({ k: 'join', name: 'Friend', code }); await j; return c; };
const starts = async (host) => { const s = host.next((m) => m.k === 'start'); host.send({ k: 'start' }); return s; };

test('eight can join a room, a ninth cannot', async () => {
  const { code, all } = await room(8), nine = await client(), e = nine.next((m) => m.k === 'err');
  nine.send({ k: 'join', name: 'Nine', code }); assert.match((await e).m, /full/);
  const starts = all.map((c) => c.next((m) => m.k === 'start')); all[0].send({ k: 'start' });
  const s = await Promise.all(starts); assert.deepEqual(s.map((m) => m.you), [0, 1, 2, 3, 4, 5, 6, 7]); assert.equal(new Set(s.map((m) => m.seed)).size, 1); assert.equal(s[0].players.length, 8); assert.equal(s[0].need, 3);
  close([...all, nine]);
});
test('the bigger maze takes eight online too, a ninth cannot join, and it plays there', async () => {
  const host = await client(), p = host.next((m) => m.k === 'room'); host.send({ k: 'create', name: 'Host', big: true }); const { code, set } = await p; assert.equal(set.big, true); const all = [host];
  for (let i = 1; i < 8; i++) all.push(await joins(code)); const more = await client(), e = more.next((m) => m.k === 'err'); more.send({ k: 'join', name: 'More', code }); assert.match((await e).m, /full/);
  const kept = host.next((m) => m.k === 'room'); host.send({ k: 'set', set: { bots: 3 } }); const r = await kept; assert.deepEqual([r.set.big, r.set.bots, r.set.firstOut], [true, 0, false], 'bots on top of eight people');
  const go = all.map((c) => c.next((m) => m.k === 'start')), s = await (host.send({ k: 'start' }), Promise.all(go)); assert.ok(s.every((m) => m.big)); assert.equal(s[0].players.length, 8); assert.equal(s[0].need, 6);
  const snap = await all[7].next((m) => m.k === 's' && m.t > 0.1, 6000); assert.deepEqual(snap.gt, [0, 6, 0, 0]); assert.equal(snap.lv, 2); all[6].send({ k: 'watch' }); await all[6].next((m) => m.k === 's'); close([...all, more]);
});
test('people and bots together are never more than eight, in either maze', async () => {
  const { all: [host] } = await room(1), set = async (o) => { const r = host.next((m) => m.k === 'room'); host.send({ k: 'set', set: o }); return (await r).set; };
  assert.equal((await set({ bots: 9 })).bots, 7); assert.equal((await set({ big: true, bots: 9 })).bots, 7); assert.equal((await set({ big: false })).bots, 7); close([host]);
});
test('a wrong code says so', async () => { const c = await client(), e = c.next((m) => m.k === 'err'); c.send({ k: 'join', name: 'x', code: 'QQQQ' }); assert.match((await e).m, /No room/); close([c]); });
test('one person alone needs a bot, and only the host can start', async () => {
  const { all: [host] } = await room(1), e = host.next((m) => m.k === 'err'); host.send({ k: 'start' }); assert.match((await e).m, /opponent/); close([host]);
  const { all } = await room(2); all[1].send({ k: 'start' }); await new Promise((r) => setTimeout(r, 200)); assert.ok(!all[1].log.some((m) => m.k === 'start')); close(all);
});
test('when someone disconnects mid-round the others play on, and can start again after', async () => {
  const { all } = await room(3), go = all.map((c) => c.next((m) => m.k === 'start')); all[0].send({ k: 'start' }); await Promise.all(go);
  await all[1].next((m) => m.k === 's' && m.t > 0.1, 6000);
  const left = all[1].next((m) => m.k === 's' && m.ev?.some((e) => e.e === 'left' && e.id === 0)), hosted = all[1].next((m) => m.k === 'room' && m.you === 0);
  all[0].ws.close(); await left; await hosted;                     // the host left: the next person takes over
  const over = all[1].next((m) => m.ev?.some((e) => e.e === 'end')); all[2].ws.close(); const end = (await over).ev.find((e) => e.e === 'end');
  assert.equal(end.reason, 'left'); assert.deepEqual(end.winners, []);
  await all[1].next((m) => m.k === 'room' && !m.playing).catch(() => {});
  all[1].send({ k: 'set', set: { bots: 2 } }); const again = all[1].next((m) => m.k === 'start'); all[1].send({ k: 'start' }); assert.equal((await again).players.length, 3);
  close(all);
});
test('two magazines unless the host asks for unlimited ammo', async () => {
  const { all } = await room(2), spare = async () => { const s = all[0].next((m) => m.k === 's'); all[0].send({ k: 'start' }); return (await s).me[PACKED.indexOf('inf')]; };
  assert.equal(await spare(), 0); const over = all[0].next((m) => m.k === 'room' && !m.playing); all[1].ws.close(); await over;
  const c = await client(), j = c.next((m) => m.k === 'room'); c.send({ k: 'join', name: 'P', code: all[0].log.find((m) => m.k === 'room').code }); await j;
  const set = c.next((m) => m.k === 'room' && m.set.unlimited); all[0].send({ k: 'set', set: { unlimited: true } }); await set;
  assert.equal(await spare(), 1); close([all[0], c]);
});
test('a command left over from one round cannot freeze anyone in the next', async () => {
  const me = await page(), r = me.next((m) => m.k === 'room'); me.send({ k: 'create', name: 'Me' }); const { code } = await r;
  let friend = await joins(code); await starts(me);
  const heard = me.next((m) => m.k === 's' && m.ack === 901); for (const s of [900, 901, 902]) me.act(s); await heard;   // 902 is still waiting for a partner
  const over = me.next((m) => m.k === 'room' && !m.playing); friend.ws.close(); await over;
  friend = await joins(code); await starts(me);
  const obeyed = me.next((m) => m.k === 's' && m.ack === 2); me.act(1); me.act(2); await obeyed;
  close([me, friend]);
});
test('commands that arrive after their round is over are ignored', async () => {
  const { code, all: [host, first] } = await room(2), old = await starts(host), cmd = (r, s) => host.send({ k: 'c', r, c: [[s, 0, 0, 0, 0, 0, 0]] });
  const over = host.next((m) => m.k === 'room' && !m.playing); first.ws.close(); await over;
  const friend = await joins(code), now = await starts(host); assert.notEqual(old.seed, now.seed);
  const obeyed = host.next((m) => m.k === 's' && m.ack === 1); cmd(old.seed, 5000); cmd(now.seed, 1); await obeyed;
  close([host, friend]);
});
test('a stalled connection may catch up, but a flood is cut off', async () => {
  const { all: [host, friend] } = await room(2), { seed } = await starts(host); let cut = null; host.ws.on('close', (c) => { cut = c; });
  const burst = (n, from) => { for (let i = 0; i < n; i++) host.send({ k: 'c', r: seed, c: [[from + i, 0, 0, 0, 0, 0, 0]] }); };
  const caught = host.next((m) => m.k === 's' && m.ack >= 500); burst(500, 1); await caught; assert.equal(cut, null);
  burst(5000, 501); for (let i = 0; i < 40 && cut === null; i++) await new Promise((r) => setTimeout(r, 50)); assert.equal(cut, 1008);
  close([friend]);
});
test('files outside the game folders are not served', async () => {
  for (const p of ['/../server.js', '/shared/..%2f..%2fserver.js', '/shared/%2e%2e/package.json', '/package.json', '/three/../../../package.json']) assert.equal((await fetch(`http://127.0.0.1:${PORT}${p}`)).status, 404, p);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/`)).status, 200);
});
test('every recording and picture the game asks for is there', async () => {
  const js = async (f) => readFile(new URL(`../public/js/${f}`, import.meta.url), 'utf8'), all = await Promise.all(['audio.js', 'jobbed.js', 'world.js'].map(js));
  const sounds = [...all[0].match(/const FILES = \[[\s\S]*?\n\];/)[0].matchAll(/\['\w+', '([^']+)', [^']+, '\w+'(?:, '(\w+)')?\]/g)].map((m) => `/sound/${encodeURIComponent(m[1])}.${m[2] || 'mpeg'}`), images = [...all.join('').matchAll(/'(\/img\/[^']+)'/g)].map((m) => m[1]);
  assert.equal(sounds.length, 11); assert.ok(sounds.includes('/sound/hod_new_sound.wav')); assert.ok(sounds.includes('/sound/varman%20song.wav')); assert.equal(images.length, 2);
  for (const p of [...sounds, ...images]) { const r = await fetch(`http://127.0.0.1:${PORT}${p}`); assert.equal(r.status, 200, p); assert.match(r.headers.get('content-type'), /^(audio|image)\//); await r.arrayBuffer(); }
});
test('Varman’s song is 30 seconds long and ends on the beat, so it runs on without a break', async () => {
  const w = await readFile(new URL('../sound/varman song.wav', import.meta.url)), at = w.indexOf('data', 12, 'latin1'), rate = w.readUInt32LE(24), sec = w.readUInt32LE(at + 4) / w.readUInt32LE(28);
  assert.equal(sec, 30); assert.equal(rate, 32000); assert.ok(Math.abs(sec / VARMAN.beat - 68) < 1e-9); assert.equal(w.length, at + 8 + w.readUInt32LE(at + 4));
});
test('every sound in the balance table exists, and none is turned off or up without limit', async () => {
  const src = await readFile(new URL('../public/js/audio.js', import.meta.url), 'utf8'), mix = [...src.match(/const MIX = \{([\s\S]*?)\n\};/)[1].matchAll(/(\w+): ([\d.]+)/g)];
  const made = new Set([...src.matchAll(/\bb\.(\w+) = /g)].map((m) => m[1])); for (const m of src.match(/const FILES = \[[\s\S]*?\n\];/)[0].matchAll(/\['(\w+)', '/g)) made.add(m[1]);
  assert.ok(mix.length > 25); for (const [, name, k] of mix) { assert.ok(made.has(name), name); assert.ok(+k >= 0.1 && +k <= 2.5, name); }
});
test('each volume in the settings turns down its own sounds and no others', async () => {
  // The game's own sound engine, on an audio device that only remembers what is connected to what.
  const at = (f) => new URL(f, import.meta.url).href, src = await readFile(new URL('../public/js/audio.js', import.meta.url), 'utf8'), names = [...new Set([...src.matchAll(/\bb\.(\w+) = /g)].map((m) => m[1]))], sources = [];
  const param = (value = 1) => ({ value, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} }), node = (o = {}) => ({ outs: [], connect(to) { this.outs.push(to); return to; }, disconnect() {}, start() {}, stop() {}, ...o });
  const loud = (n) => (n.end ? 1 : (n.gain?.value ?? 1) * n.outs.reduce((sum, o) => sum + loud(o), 0)), some = () => Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release', 'frequency', 'Q', 'positionX', 'positionY', 'positionZ', 'playbackRate'].map((k) => [k, param()]));
  class Device { sampleRate = 48000; currentTime = 0; state = 'running'; destination = node({ end: true }); createGain() { return node({ gain: param() }); } createBufferSource() { const s = node(some()); sources.push(s); return s; } createBuffer() { return { duration: 1, getChannelData: () => new Float32Array(9), copyToChannel() {} }; } }
  for (const k of ['DynamicsCompressor', 'Convolver', 'BiquadFilter', 'Panner']) Device.prototype['create' + k] = () => node(some());
  const old = { fetch: globalThis.fetch, warn: console.warn }; Object.assign(globalThis, { window: { AudioContext: Device }, OfflineAudioContext: class {}, Worker: class { constructor() { setTimeout(() => this.onmessage({ data: Object.fromEntries(names.map((n) => [n, [new Float32Array(9)]])) })); } terminate() {} }, fetch: async () => ({ ok: false }) }); console.warn = () => {};
  try {
    const A = await import('data:text/javascript,' + encodeURIComponent(src.replaceAll("'/shared/", `'${at('../shared/')}`).replaceAll('import.meta.url', `'${at('../public/js/audio.js')}'`)));
    A.setVolume(1); await A.warmAudio(); A.unlock(); assert.ok(A.ready());      // set before there is any sound, as the settings do
    const mark = (f) => { const n = sources.length; f(); assert.equal(sources.length, n + 1); return sources[n]; }, loop = (n) => mark(() => new A.Loop3d(n, 1, 3, 1).set(0, 0));
    const of = {
      entity: [mark(() => A.play3d('growl', 0, 0)), mark(() => A.play3d('swipe', 0, 0, { entity: true })), mark(() => A.play('stinger', 1, 1, 0, 0.5)), mark(() => A.quake(1)), loop('breath'), loop('varman'), loop('paper')],
      air: [mark(() => new A.Bed('atmosphere', 0.2)), mark(() => new A.Bed('drone', 0.1))],
      neither: [mark(() => A.play3d('pistol', 0, 0)), mark(() => A.play3d('swipe', 0, 0)), mark(() => A.play3d('whisper', 0, 0, { entity: false })), mark(() => A.play('hit')), mark(() => A.play3d('bell', 0, 0)), mark(() => new A.Bed('atmosphere', 0.2, true)), mark(() => A.play('growl', 1, 1, 0, 0, 1, false))],
    }, all = () => Object.fromEntries(Object.entries(of).map(([k, l]) => [k, l.map(loud)])), full = all(), near = (got, want, what) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9, `${what} ${i}: ${v}, not ${want[i]}`));
    for (const l of Object.values(full)) for (const v of l) assert.ok(v > 0, 'silent to begin with');
    for (const what of ['entity', 'air', 'master']) for (const v of [0.5, 0, 1]) { A.setVolume(v, what); const now = all(); for (const k of Object.keys(of)) near(now[k], full[k].map((x) => (what === 'master' || what === k ? x * v * v : x)), `${what} at ${v}, ${k}`); }
    for (const n of src.match(/const ENTITY = new Set\(\[([^\]]*)/)[1].match(/\w+/g)) assert.ok(names.includes(n) || src.includes(`['${n}', '`), n);
  } finally { globalThis.fetch = old.fetch; console.warn = old.warn; delete globalThis.window; delete globalThis.Worker; delete globalThis.OfflineAudioContext; }
  const page = await readFile(new URL('../public/index.html', import.meta.url), 'utf8'), main = await readFile(new URL('../public/js/main.js', import.meta.url), 'utf8');
  for (const [id, key] of [['set-vol', 'vol'], ['set-air', 'air'], ['set-entity', 'entity']]) { assert.equal(page.split(`id="${id}"`).length, 2, id); assert.ok(main.includes(`['${id}', '${key}'`), id); assert.match(main, new RegExp(`const saved = \\{[^}]*\\b${key}: [\\d.]+`), key); }
});
test('gunfire does not shine through walls', async () => {
  const js = (f) => readFile(new URL(`../public/js/${f}`, import.meta.url), 'utf8'), view = await js('view.js'), main = await js('main.js');
  const lamp = view.slice(view.indexOf('this.flashes = '), view.indexOf('this.scene.add(this.lamp, ...this.flashes)'));
  assert.match(lamp, /castShadow = true/); assert.match(view, /l\.amp = amp; l\.shadow\.needsUpdate = true/);       // a shadow for every shot
  const near = +lamp.match(/camera\.near = ([\d.]+)/)[1], bias = -lamp.match(/bias = (-?[\d.]+)/)[1], z = 8;           // too much bias and the shadow is gone again
  assert.ok(bias * z * z / near < 0.2, 'eight metres off, the bias must be thinner than a wall');
  assert.equal([...main.matchAll(/view\.light\(/g)].length, [...main.matchAll(/this\.barrel\(/g)].length);          // and each flash stays on the shooter's side
});
test('malformed messages cannot take the server down', async () => {
  const evil = { toString: 1, valueOf: 1 }, { all } = await room(1);
  all[0].send({ k: 'set', set: { bots: 1 } }); const { seed } = await starts(all[0]);
  for (const bad of ['{', 'null', '[]', '"x"', '7', JSON.stringify({ k: 'ping', t: evil }), JSON.stringify({ k: 'create', name: evil }), JSON.stringify({ k: 'join', code: evil }), JSON.stringify({ k: 'set', set: evil })]) { const c = await client(); c.ws.send(bad); await new Promise((r) => setTimeout(r, 40)); c.ws.close(); }
  all[0].send({ k: 'c', r: seed, c: [[evil, evil, evil, evil, evil, evil, evil]] }); all[0].send({ k: 'c', r: seed, c: evil }); all[0].send({ k: 'c', r: evil, c: [] });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await (await fetch(`http://127.0.0.1:${PORT}/health`)).text(), 'ok'); close(all);
});
