// Serves the game and runs online rooms. Start with: npm start
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { TICK, SNAP_EVERY, ONLINE_MAX, BOT_NAMES } from './shared/constants.js';
import { Match } from './shared/match.js';
import { lanAddresses } from './lan.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';       // 0.0.0.0 lets friends on your network join
const HOSTED = process.env.NODE_ENV === 'production'; // on the internet rather than on your own network
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 200;
const MAX_SOCKETS = MAX_ROOMS * (ONLINE_MAX + 1);

// --- static files -----------------------------------------------------------------------------
const MOUNTS = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/three/addons/', path.join(ROOT, 'node_modules/three/examples/jsm')],
  ['/three/', path.join(ROOT, 'node_modules/three/build')],
  ['/fonts/', path.join(ROOT, 'node_modules/@fontsource/sofia-sans-extra-condensed/files')],
  ['/sound/', path.join(ROOT, 'sound')],
  ['/', path.join(ROOT, 'public')],
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg', '.mpeg': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary' };

const server = http.createServer((req, res) => {
  const deny = (code) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(String(code)); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405);
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return deny(400); }
  if (p === '/health') { res.writeHead(200); return res.end('ok'); }
  if (p === '/') p = '/index.html';
  const [prefix, dir] = MOUNTS.find(([m]) => p.startsWith(m));
  const file = path.resolve(dir, '.' + path.sep + p.slice(prefix.length));
  const type = TYPES[path.extname(file)];
  if (!type || !file.startsWith(dir + path.sep)) return deny(404);
  let st;
  try { st = statSync(file); } catch { return deny(404); }
  if (!st.isFile()) return deny(404);
  const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
  const head = { 'content-type': type, etag: tag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
  res.writeHead(200, { ...head, 'content-length': st.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
});

const lanUrls = () => (HOST === '0.0.0.0' && !HOSTED ? lanAddresses(os.networkInterfaces()).map((a) => `http://${a}:${PORT}`) : []);
function openBrowser() {                            // only when started from the launcher
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', `http://localhost:${PORT}`], { stdio: 'ignore', detached: true }).unref();
}

// --- rooms ------------------------------------------------------------------------------------
const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const LEVELS = ['easy', 'normal', 'hard'];
const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 14) || 'Soldier';

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}

class Room {
  constructor(code) {
    this.code = code;
    this.people = [];                             // sockets, in join order; [0] is the host
    this.set = { big: false, bots: 0, level: 'normal', firstOut: false, unlimited: false };
    this.match = null;
    this.clock = 0; this.last = 0; this.n = 0;
    this.endAt = 0;
  }

  send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }

  announce() {
    this.people.forEach((ws, i) => this.send(ws, {
      k: 'room', code: this.code, you: i, set: this.set, playing: !!this.match, lan: lanUrls()[0],
      people: this.people.map((p) => ({ name: p.name, inRound: p.pid >= 0 })),
    }));
  }

  join(ws) {
    if (this.people.length >= ONLINE_MAX) return 'That room is full.';
    ws.room = this; ws.pid = -1;
    this.people.push(ws);
    this.set.bots = Math.min(this.set.bots, ONLINE_MAX - this.people.length);
    this.announce();
    return null;
  }

  leave(ws) {
    const i = this.people.indexOf(ws);
    if (i < 0) return;
    this.people.splice(i, 1);
    if (this.match && ws.pid >= 0) this.match.leave(ws.pid);
    ws.room = null; ws.pid = -1;
    if (!this.people.length) rooms.delete(this.code);
    else this.announce();
  }

  configure(ws, s) {
    if (ws !== this.people[0] || this.match || !s) return;
    if (Number.isInteger(s.bots)) this.set.bots = Math.max(0, s.bots);
    this.set.bots = Math.min(this.set.bots, ONLINE_MAX - this.people.length);
    if (LEVELS.includes(s.level)) this.set.level = s.level;
    for (const k of ['big', 'firstOut', 'unlimited']) if (typeof s[k] === 'boolean') this.set[k] = s[k];
    this.announce();
  }

  start(ws) {
    if (ws !== this.people[0] || this.match) return;
    if (this.people.length + this.set.bots < 2) return this.send(ws, { k: 'err', m: 'You need at least one opponent. Add a bot or wait for a friend.' });
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const roster = this.people.map((p) => ({ name: p.name, bot: false }));
    for (let i = 0; i < this.set.bots; i++) roster.push({ name: names[i], bot: this.set.level });
    this.match = new Match({ seed: (Math.random() * 2 ** 32) >>> 0, roster, firstOut: this.set.firstOut, unlimited: this.set.unlimited, big: this.set.big });
    this.people.forEach((p, i) => { p.pid = i; this.send(p, this.match.intro(i)); });
    this.last = performance.now(); this.clock = 0; this.n = 0;
    this.announce();
  }

  update(now) {
    const m = this.match;
    if (!m) return;
    this.clock = Math.min(this.clock + (now - this.last) / 1000, 0.25);
    this.last = now;
    while (this.clock >= TICK) {
      this.clock -= TICK;
      m.tick();
      if (++this.n % SNAP_EVERY === 0 || m.over) for (const p of this.people) if (p.pid >= 0) this.send(p, m.snapshot(p.pid));
      if (m.over) {
        this.match = null;
        this.people.forEach((p) => { p.pid = -1; });
        this.announce();
        return;
      }
    }
  }
}

// Someone playing sends about 31 messages a second. After a stall they all land at once, so allow half a minute of them.
const BURST = 1000;
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', (ws) => {
  if (wss.clients.size > MAX_SOCKETS) return ws.close(1013, 'server full');
  ws.name = 'Soldier'; ws.room = null; ws.pid = -1; ws.alive = true; ws.budget = BURST;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', (code) => {
    if (ws.room?.match && ws.pid >= 0) console.log(`A player left mid-round (code ${code}).`);   // 1001: page closed, 1005: left the round, 1006: connection lost
    ws.room?.leave(ws);
  });
  const cut = (why, e) => { console.warn(`Cut a player off: ${why}.`, e ?? ''); ws.close(1008, why); };
  ws.on('message', (raw) => {
    if (ws.readyState !== 1) return;                                // already being cut off
    if (--ws.budget < 0) return cut('too many messages');
    try { handle(raw); } catch (e) { cut('bad message', e); }   // nothing one person sends may stop everyone else's round
  });
  const handle = (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const err = (t) => ws.send(JSON.stringify({ k: 'err', m: t }));
    // r says which round a command is for. Pages opened before r existed leave it out.
    if (m.k === 'c') { const now = ws.room?.match; if (now && ws.pid >= 0 && (m.r ?? now.seed) === now.seed) now.input(ws.pid, m.c); }
    else if (m.k === 'watch') ws.room?.match?.watch(ws.pid);
    else if (m.k === 'ping') ws.send(JSON.stringify({ k: 'pong', t: Number(m.t) || 0 }));
    else if (m.k === 'create') {
      if (rooms.size >= MAX_ROOMS) return err('The server is full. Try again in a minute.');
      ws.room?.leave(ws);
      ws.name = cleanName(m.name);
      const room = new Room(newCode());
      room.set.big = m.big === true;
      rooms.set(room.code, room);
      room.join(ws);
    } else if (m.k === 'join') {
      const room = rooms.get(String(m.code ?? '').toUpperCase().slice(0, 4));
      if (!room) return err('No room with that code. Check it with whoever sent it.');
      if (room === ws.room) return;
      ws.room?.leave(ws);
      ws.name = cleanName(m.name);
      const e = room.join(ws);
      if (e) err(e);
    } else if (m.k === 'set') ws.room?.configure(ws, m.set);
    else if (m.k === 'start') ws.room?.start(ws);
    else if (m.k === 'leave') ws.room?.leave(ws);
  };
});

setInterval(() => { const now = performance.now(); for (const r of rooms.values()) { try { r.update(now); } catch (e) { console.error(e); r.match = null; r.people.forEach((p) => p.close(1011, 'round failed')); } } }, 5);
setInterval(() => { for (const ws of wss.clients) ws.budget = Math.min(BURST, ws.budget + 90); }, 1000);
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15000);                                        // so a stall of up to 15 seconds never costs anyone the round

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE'
    ? `\n  Port ${PORT} is already in use. If the game is already running, open http://localhost:${PORT}\n  To use another port, set PORT before starting.\n`
    : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log('\n  SOLDIER MUST DIE is running.\n');
  console.log(`  On this computer:   http://localhost:${PORT}`);
  for (const url of lanUrls()) console.log(`  Friends on your network:   ${url}`);
  console.log('\n  Close this window to stop the game.\n');
  openBrowser();
});
