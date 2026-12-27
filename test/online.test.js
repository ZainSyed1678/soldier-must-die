// Rooms, over real WebSocket connections to a real server process.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { newBody } from '../shared/player.js';

const PACKED = Object.keys(newBody(0, 0));

const PORT = 20000 + Math.floor(Math.random() * 20000);
let server;
before(async () => {
  server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('running') && r()));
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

test('five can join a room, a sixth cannot', async () => {
  const { code, all } = await room(5), six = await client(), e = six.next((m) => m.k === 'err');
  six.send({ k: 'join', name: 'Six', code }); assert.match((await e).m, /full/);
  const starts = all.map((c) => c.next((m) => m.k === 'start')); all[0].send({ k: 'start' });
  const s = await Promise.all(starts); assert.deepEqual(s.map((m) => m.you), [0, 1, 2, 3, 4]); assert.equal(new Set(s.map((m) => m.seed)).size, 1);
  close([...all, six]);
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
  assert.equal(end.reason, 'last'); assert.deepEqual(end.winners, [1]);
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
test('files outside the game folders are not served', async () => {
  for (const p of ['/../server.js', '/shared/..%2f..%2fserver.js', '/shared/%2e%2e/package.json', '/package.json', '/three/../../../package.json']) assert.equal((await fetch(`http://127.0.0.1:${PORT}${p}`)).status, 404, p);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/`)).status, 200);
});
test('malformed messages cannot take the server down', async () => {
  const evil = { toString: 1, valueOf: 1 }, { all } = await room(1);
  all[0].send({ k: 'set', set: { bots: 1 } }); const go = all[0].next((m) => m.k === 'start'); all[0].send({ k: 'start' }); await go;
  for (const bad of ['{', 'null', '[]', '"x"', '7', JSON.stringify({ k: 'ping', t: evil }), JSON.stringify({ k: 'create', name: evil }), JSON.stringify({ k: 'join', code: evil }), JSON.stringify({ k: 'set', set: evil })]) { const c = await client(); c.ws.send(bad); await new Promise((r) => setTimeout(r, 40)); c.ws.close(); }
  all[0].send({ k: 'c', c: [[evil, evil, evil, evil, evil, evil, evil]] }); all[0].send({ k: 'c', c: evil });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await (await fetch(`http://127.0.0.1:${PORT}/health`)).text(), 'ok'); close(all);
});
