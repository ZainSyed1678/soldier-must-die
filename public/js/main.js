// Menus, input and the round as one player experiences it.
import * as THREE from 'three';
import { TICK, COUNTDOWN, MODES, ONLINE_MAX, VARMAN, K_GROUT, K_BULLETS, EYE, SEE, TORCH, TORCH_ANGLE, HP, CELL, WALL_T, REVEAL_TIME, GUNS, GHOST, HOD, MON, COLORS, B_FIRE, B_RELOAD, B_SLOW, B_SWAP, B_RUN, B_ACT, B_THROW } from '/shared/constants.js';
import { makeMaze, carved, buildBoxes, openGate, varmanAt, varmanBox, dropBox, rayWalls, collide } from '/shared/maze.js';
import { newBody, unpackBody, stepBody, stepGhost, pointedAt, paceOf, shotDir } from '/shared/player.js';
import { View } from './view.js';
import { Hud, mmss } from './hud.js';
import { MiniMap } from './map.js';
import { Solo, Online } from './net.js';
import { paintedText } from './textures.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const round4 = (v) => Math.round(v * 10000) / 10000;
const ease = (k) => k * k * (3 - 2 * k);

// --- settings ---------------------------------------------------------------------------------------
const DEFAULT_BINDS = { forward: 'KeyW', left: 'KeyA', back: 'KeyS', right: 'KeyD', run: 'ShiftLeft', slow: 'KeyC', reload: 'KeyR', swap: 'KeyQ', use: 'KeyF', act: 'KeyE' };
const BIND_ACTIONS = [['forward', 'Move up'], ['left', 'Move left'], ['back', 'Move down'], ['right', 'Move right'], ['run', 'Run'], ['slow', 'Walk slowly'], ['reload', 'Reload'], ['swap', 'Switch weapon'], ['use', 'Throw / action'], ['act', 'Ghost action']];
const KEY_NAMES = { ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', MetaLeft: 'Meta', MetaRight: 'Meta', Space: 'Space', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', Backspace: 'Back', CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn' };
const keyName = (code) => KEY_NAMES[code] || (code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5) : code.startsWith('Numpad') ? 'Num ' + code.slice(6) : code);
const normKey = (code) => (code === 'ShiftRight' ? 'ShiftLeft' : code);
const saved = { sens: 1, vol: 0.8, air: 1, entity: 1, bright: 1, fov: 74, quality: 'high', cues: '0', full: '0', name: '', big: '0', bots: '4', bigBots: '9', level: 'normal', first: '0', ammo: '0', story: '0', ending: '0', binds: { ...DEFAULT_BINDS } };
try { const old = JSON.parse(localStorage.getItem('smd') || '{}'); if (old && typeof old === 'object') Object.assign(saved, old); } catch { /* private window */ }
{
  const b = { ...DEFAULT_BINDS };
  if (saved.binds && typeof saved.binds === 'object') for (const k of Object.keys(b)) if (typeof saved.binds[k] === 'string' && saved.binds[k]) b[k] = normKey(saved.binds[k]);
  saved.binds = b;
}
const save = () => { try { localStorage.setItem('smd', JSON.stringify(saved)); } catch { /* private window */ } };

const DEV = Object.fromEntries(new URLSearchParams(location.search)); // ?seed=5&nolock=1 for repeatable tests
if (DEV.seed) DEV.seed = +DEV.seed; else delete DEV.seed;
const canvas = $('c'), view = new View(canvas), hud = new Hud(), map = new MiniMap($('map'));
let game = null, room = null, line = null, screen = 'load', back = 'menu', menuT = 0;

// --- screens ----------------------------------------------------------------------------------------
function go(name, focus = true) {
  if (reel && name !== 'film') endReel();
  screen = name;
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 's-' + name;
  if (!name || !focus) { document.activeElement?.blur(); return; }
  if (name === 'online') { $('net-err').textContent = ''; $('name').value = saved.name; }
  const f = document.querySelector(`#s-${name} button.main, #s-${name} button.big, #s-${name} button`);
  f?.focus({ focusVisible: false, preventScroll: true });
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { if (b.dataset.go === 'set') back = 'menu'; go(b.dataset.go); } });
document.addEventListener('pointerover', (e) => { if (e.target.closest('#ui button:not(:disabled)') && !e.target.closest('button').contains(e.relatedTarget)) A.play('tick', 0.12); });
document.addEventListener('pointerdown', () => { A.unlock(); if (!bed) startBeds(); }, true);
document.addEventListener('keydown', () => { A.unlock(); if (!bed) startBeds(); }, true);

let bed = null, drone = null;
function startBeds() { if (!A.ready()) return; bed = new A.Bed('atmosphere', 0.2); drone = new A.Bed('drone', 0.14); }

function segment(id, value, onpick) {
  const el = $(id);
  if (!el.children.length) for (const o of el.dataset.opts.split(',')) {
    const [v, label] = o.split(':'), b = document.createElement('button');
    b.type = 'button'; b.textContent = label || v; b.dataset.v = v; b.setAttribute('role', 'radio');
    b.onclick = () => { mark(v); el.pick(v); };
    el.append(b);
  }
  const mark = (v) => { for (const b of el.children) { const on = b.dataset.v === String(v); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; } };
  el.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = [...el.children].filter((b) => !b.disabled), i = l.indexOf(document.activeElement); const b = l[(i + d + l.length) % l.length]; b.focus(); b.click(); };
  el.pick = onpick; mark(value);
}
// Which maze, asked on the menu and again before a round. The bigger one has room for more opponents.
const modeOf = (big) => (big ? MODES.big : MODES.small);
function upTo(id, most) { const el = $(id); for (const b of el.children) b.hidden = +b.dataset.v > most; el.classList.toggle('many', most > 5); }
function showMaze() {
  const big = saved.big === '1', key = big ? 'bigBots' : 'bots';
  for (const id of ['menu-maze', 'solo-maze']) segment(id, saved.big, (v) => { saved.big = v; save(); showMaze(); });
  segment('solo-bots', saved[key], (v) => { saved[key] = v; save(); }); upTo('solo-bots', modeOf(big).players - 1);
  $('solo-maze-hint').hidden = !big;
}
showMaze();
segment('solo-level', saved.level, (v) => { saved.level = v; save(); });
segment('solo-rule', saved.first, (v) => { saved.first = v; save(); });
segment('solo-ammo', saved.ammo, (v) => { saved.ammo = v; save(); });
segment('set-quality', saved.quality, (v) => { saved.quality = v; save(); view.setQuality(v); });
segment('set-cues', saved.cues, (v) => { saved.cues = v; save(); });
segment('set-full', saved.full, (v) => { saved.full = v; save(); if (v === '1') fullScreen(); else if (document.fullscreenElement) document.exitFullscreen(); });
$('row-full').hidden = !document.fullscreenEnabled;
// In full screen a page may take over keys the browser normally keeps. W and Q are game keys, and with Ctrl they close things.
async function fullScreen() {
  if (saved.full !== '1' || document.fullscreenElement) return;
  try { await document.documentElement.requestFullscreen(); await navigator.keyboard?.lock?.([...new Set(Object.values(saved.binds))]); } catch { /* not allowed here: the game plays on in its window */ }
}
for (const [id, key, show, apply] of [
  ['set-sens', 'sens', (v) => v.toFixed(2)],
  ['set-vol', 'vol', (v) => Math.round(v * 100) + '%', (v) => A.setVolume(v)], ['set-air', 'air', (v) => Math.round(v * 100) + '%', (v) => A.setVolume(v, 'air')], ['set-entity', 'entity', (v) => Math.round(v * 100) + '%', (v) => A.setVolume(v, 'entity')],
  ['set-bright', 'bright', (v) => Math.round(v * 100) + '%'], ['set-fov', 'fov', (v) => v + '°'],
]) {
  const el = $(id), out = el.nextElementSibling;
  const set = () => { saved[key] = +el.value; out.textContent = show(+el.value); apply?.(+el.value); save(); };
  el.value = saved[key]; el.oninput = set; set();
}
$('set-entity').onchange = () => A.play('growl', 1.2);           // the wind is always there to judge by, but none of them may be near
$('set-back').onclick = () => go(back);
$('pause-set').onclick = () => { back = 'pause'; go('set'); };

// --- key bindings -------------------------------------------------------------------------------------
let capturing = null;
const BIND_HINT = 'Click a key, then press the key you want. Esc cancels.';
function syncBindLabels() {
  const use = keyName(saved.binds.use), act = keyName(saved.binds.act);
  for (const b of document.querySelectorAll('.key-btn')) if (capturing?.action !== b.dataset.action) b.textContent = keyName(saved.binds[b.dataset.action]);
  $('carry-key').textContent = use; $('haunt-watch-key').textContent = use; $('haunt-steps-key').textContent = act;
  $('how-move').textContent = [saved.binds.forward, saved.binds.left, saved.binds.back, saved.binds.right].map(keyName).join(' ');
  $('how-run').textContent = keyName(saved.binds.run); $('how-slow').textContent = keyName(saved.binds.slow);
  $('how-reload').textContent = keyName(saved.binds.reload); $('how-swap').textContent = keyName(saved.binds.swap);
  $('how-use').textContent = `${use} or right mouse`; $('how-act').textContent = act; $('how-watch').textContent = use;
}
function cancelCapture() {
  if (!capturing) return;
  capturing.button.classList.remove('listening'); capturing = null; $('bind-hint').textContent = BIND_HINT; syncBindLabels();
}
function startCapture(action, button) {
  if (capturing) cancelCapture();
  capturing = { action, button }; button.classList.add('listening'); button.textContent = 'Press a key...';
  $('bind-hint').textContent = `Press a key for ${BIND_ACTIONS.find((a) => a[0] === action)[1]}, or Esc to cancel.`;
}
for (const [action, label] of BIND_ACTIONS) {
  const row = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button');
  row.className = 'row'; s.textContent = label; b.type = 'button'; b.className = 'key-btn'; b.dataset.action = action;
  b.onclick = () => startCapture(action, b); row.append(s, b); $('binds').append(row);
}
addEventListener('keydown', (e) => {
  if (!capturing) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
  if (e.code === 'Escape') return cancelCapture();
  const action = capturing.action, code = normKey(e.code), old = saved.binds[action];
  for (const [k, v] of Object.entries(saved.binds)) if (k !== action && v === code) saved.binds[k] = old;
  saved.binds[action] = code; save(); keys.clear(); input.reload = input.fire = input.toss = false;
  cancelCapture(); syncBindLabels();
}, true);
addEventListener('pointerdown', (e) => { if (capturing && !e.target.closest?.('.key-btn')) cancelCapture(); }, true);
$('binds-reset').onclick = () => { cancelCapture(); saved.binds = { ...DEFAULT_BINDS }; save(); keys.clear(); syncBindLabels(); };
syncBindLabels();

// --- starting and leaving -----------------------------------------------------------------------------
function startSolo() {
  A.unlock();
  const s = new Solo({ name: saved.name || 'You', bots: +saved[saved.big === '1' ? 'bigBots' : 'bots'], level: saved.level, firstOut: saved.first === '1', unlimited: saved.ammo === '1', big: saved.big === '1', seed: DEV.seed }, (m) => onMessage(m));
  line = s; s.begin(); lock();
}
$('solo-go').onclick = () => (saved.story === '1' ? startSolo() : showFilm('story', startSolo));

function connect(then) {
  $('net-err').textContent = '';
  const name = $('name').value.trim() || 'Soldier'; saved.name = name; save();
  line?.close?.();
  line = new Online(onMessage, () => { const was = game || room; dropToMenu(); if (was) { go('online'); $('net-err').textContent = 'The connection to the server was lost.'; } else $('net-err').textContent = 'Could not reach the game server.'; });
  then(line, name);
}
$('mk-room').onclick = () => connect((l, name) => l.send({ k: 'create', name, big: saved.big === '1' }));
$('join').onsubmit = (e) => { e.preventDefault(); const code = $('code').value.trim(); if (code.length !== 4) { $('net-err').textContent = 'Room codes have four letters.'; return; } connect((l, name) => l.send({ k: 'join', name, code })); };
$('room-go').onclick = () => line?.send({ k: 'start' });
$('room-leave').onclick = () => { line?.close(); line = null; room = null; history.replaceState(null, '', location.pathname); go('menu'); };
$('copy').onclick = async () => {
  const url = inviteUrl(); let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {          // plain http on a local network has no clipboard API
    const t = document.createElement('textarea'); t.value = url; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  $('copy').textContent = ok ? 'Link copied' : url; setTimeout(() => { $('copy').textContent = 'Copy link'; }, 2200);
};

// localhost means nothing to a friend: hand out this computer's network address instead
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const inviteUrl = () => `${(local && room.lan) || location.origin}/#${room.code}`;

function showRoom() {
  const host = room.you === 0;
  $('room-code').textContent = room.code; $('room-err').textContent = '';
  $('people').replaceChildren(...room.people.map((p, i) => {
    const li = document.createElement('li'), d = document.createElement('i'), s = document.createElement('small');
    d.style.background = COLORS[i]; s.textContent = [i === 0 ? 'host' : '', i === room.you ? 'you' : '', p.inRound ? 'in the maze' : ''].filter(Boolean).join(', '); li.append(d, p.name, s); return li;
  }));
  const set = (s) => line.send({ k: 'set', set: s });
  segment('room-maze', room.set.big ? '1' : '0', (v) => set({ big: v === '1' })); segment('room-bots', room.set.bots, (v) => set({ bots: +v })); segment('room-level', room.set.level, (v) => set({ level: v })); segment('room-rule', room.set.firstOut ? '1' : '0', (v) => set({ firstOut: v === '1' })); segment('room-ammo', room.set.unlimited ? '1' : '0', (v) => set({ unlimited: v === '1' }));
  for (const id of ['room-maze', 'room-bots', 'room-level', 'room-rule', 'room-ammo']) for (const b of $(id).children) b.disabled = !host || (id === 'room-bots' && +b.dataset.v + room.people.length > ONLINE_MAX);
  $('room-go').hidden = !host; $('room-go').disabled = room.playing;
  $('room-hint').textContent = room.playing ? 'A round is running. You are in the next one.' : host ? (local && room.lan ? `Friends on your network can use the link, or open ${room.lan.slice(7)} and type the code.` : 'Send friends the link, or give them the code.') : 'Waiting for the host to start.';
}

function onMessage(m) {
  if (m.k === 's') game?.snapshot(m);
  else if (m.k === 'start') { game?.dispose(); game = new Game(m, line); go(null); lock(); }
  else if (m.k === 'room') {
    const first = !room; room = m; history.replaceState(null, '', '#' + m.code);
    showRoom();
    if (first || screen === 'online') go('lobby');
    if (screen === 'end') endButtons();
  } else if (m.k === 'err') { const el = $(screen === 'lobby' ? 'room-err' : screen === 'end' ? 'end-key' : 'net-err'); el.textContent = m.m; }
}

function dropToMenu() {
  if (reel) endReel();                               // before the menu sets its own light
  game?.dispose(); game = null; room = null; line?.close?.(); line = null;
  if (document.pointerLockElement) document.exitPointerLock();
  hud.show(false); buildMenuScene(); go('menu');
}

// --- mouse and keys -------------------------------------------------------------------------------------
const keys = new Set(), input = { fire: false, toss: false, reload: false, swap: 0, dx: 0, dy: 0 };
const isBind = (action, code) => code === saved.binds[action] || (saved.binds[action] === 'ShiftLeft' && code === 'ShiftRight');
const held = (action) => { const c = saved.binds[action]; return keys.has(c) || (c === 'ShiftLeft' && keys.has('ShiftRight')); };
const playing = () => game && !game.ended && !screen;
let lockAt = 0;
async function lock() {
  if (DEV.nolock) return fullScreen();
  lockAt = performance.now();
  try { await canvas.requestPointerLock({ unadjustedMovement: true }); } catch { try { await canvas.requestPointerLock(); } catch { if (game && !game.ended && !document.pointerLockElement) pause(game.clock < 1.5); } }
  fullScreen();                                      // after the mouse: asking for full screen uses up the click
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) { if (screen === 'pause') go(null); return; }
  keys.clear(); input.fire = input.toss = false;
  if (playing()) pause();
});
function pause(fresh) {                              // fresh: the host started the round, so this page had no click to grab the mouse with
  if (!game || game.ended) return;
  $('pause-title').textContent = fresh ? 'The round has started' : line.online ? 'The round is still running' : 'Paused';
  $('pause-hint').textContent = fresh ? 'Click anywhere to take control of your soldier.' : line.online ? 'Your soldier is standing still. That is quiet, but not hidden.' : 'The maze is waiting.';
  $('resume').textContent = fresh ? 'Take control' : 'Back to the maze';
  go('pause');
}
$('resume').onclick = () => { go(null); lock(); };
$('s-pause').addEventListener('click', (e) => { if (e.target.id === 's-pause') { go(null); lock(); } });
$('quit').onclick = () => dropToMenu();
canvas.addEventListener('mousedown', (e) => {
  if (!playing()) return;
  if (!document.pointerLockElement && !DEV.nolock) { lock(); return; }
  if (e.button === 0) { input.fire = true; if (!game.alive && !game.ghost && !game.returning) game.nextWatch(1); }
  if (e.button === 2) input.toss = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.toss = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { keys.clear(); input.fire = input.toss = false; });
document.addEventListener('mousemove', (e) => {
  if (!playing() || !(document.pointerLockElement || DEV.nolock)) return;
  if (Math.abs(e.movementX) > 700 || Math.abs(e.movementY) > 700) return;     // browsers sometimes report a wild jump
  game.look(e.movementX, e.movementY);
});
addEventListener('wheel', () => { if (playing()) input.swap = 2; }, { passive: true });
// Ctrl+W closes the tab, and W is held all game with Ctrl right under Shift. No page may block that, but it may ask first.
addEventListener('beforeunload', (e) => { if (game && !game.ended) { keys.clear(); input.fire = false; e.preventDefault(); } });
addEventListener('keydown', (e) => {
  if (e.target.matches?.('input')) return;
  if (playing()) {
    if (e.ctrlKey || e.metaKey) e.preventDefault();                              // save, bookmark and reload windows would cover the game
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (isBind('reload', e.code)) input.reload = true;
    if (isBind('swap', e.code)) input.swap = 2;
    if ((e.code === 'Digit1' && game.body.w === 1) || (e.code === 'Digit2' && game.body.w === 0)) input.swap = 2;
    if (isBind('use', e.code)) game.spectate();
    if (e.code === 'Space' && !game.alive && !game.returning && !line.online && game.deadT > 0.6) startSolo();
  } else if (e.code === 'Escape' && !e.repeat) {
    if (screen === 'film') leaveFilm(reel.then); else if (screen === 'set') go(back); else if (['solo', 'online', 'how'].includes(screen)) go('menu');
  }
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (isBind('reload', e.code)) input.reload = false; });

// --- one round --------------------------------------------------------------------------------------------
class Game {
  constructor(intro, net) {
    dropFilm();
    this.net = net; this.me = intro.you; this.players = intro.players; this.firstOut = intro.firstOut; this.mode = modeOf(intro.big);
    this.maze = makeMaze(intro.seed, this.mode, undefined, intro.players.length); this.maze.need = intro.need; view.setMaze(this.maze); A.setMaze(this.maze);
    this.stand = null; this.standVarman(this.maze.varman); this.song = null; this.returning = false;
    this.body = newBody(0, 0); this.placed = false; this.prev = { x: 0, z: 0 }; this.err = { x: 0, z: 0 };
    this.yaw = 0; this.pitch = 0; this.rp = 0; this.ry = 0; this.dmx = 0; this.dmy = 0;
    this.seq = 0; this.pending = []; this.acc = 0; this.clock = 0; this.off = null; this.snaps = []; this.queue = [];
    this.hp = 100; this.alive = true; this.out = false; this.deadT = 0; this.reveal = 0; this.ended = null; this.endT = 0;
    this.bodies = new Map(); this.lastShot = {}; this.seen = {}; this.watching = -1; this.wx = 0; this.wz = 0; this.wyaw = 0;
    this.ghost = false; this.g = null; this.hod = null; this.growl = null; this.scareUntil = 0; this.calledAt = -99;
    this.mon = null; this.breath = null; this.crawl = null; this.flaps = []; this.moan = this.mode.big ? view.abhisheks.map(() => Math.random() * 9) : []; this.heartT = 0; this.roll = 0; this.hintT = 0; this.monNear = 0; this.told = {};
    view.hod.onStep = (x, z, speed) => { if (this.hod) A.play3d('hodstep', x, z, { vol: speed > 4 ? 1.9 : 1.4, ref: 4, roll: 1.1, y: 0, verb: 0.5 }); };
    for (const a of view.abhisheks) a.onStep = (x, z) => A.play3d('shuffle', x, z, { vol: 0.75, rate: 0.72, ref: 2.6, roll: 1.2, y: 0.1, verb: 0.3 });
    view.onShell = (p) => A.play3d('hitmark', p.x, p.z, { vol: 0.05, rate: 2, ref: 1.5, y: 0 });
    hud.start(intro.players, this.me, this.mode.time); map.start(this.maze, COLORS[this.me]); hud.show(true);
    hud.say('The gate is locked', `Bring it ${intro.need} sacks of grout from the dead ends. Follow the bell to find it.`, 8);
    drone?.fade(0.04); bed?.fade(0.15);
    view.g.w = 0; view.camera.near = 0.06; view.camera.updateProjectionMatrix();
    input.fire = input.toss = false; input.swap = 0;
  }
  hush3d() { for (const s of [this.breath, this.crawl, this.growl, this.song, ...this.flaps]) s?.stop(); this.breath = this.crawl = this.growl = this.song = null; this.flaps = []; view.varman.hide(); }
  // He is solid, so walking has to know which tile he dances on. Undefined: none.
  standVarman(cell) {
    if (this.stand?.cell === cell) return;
    if (this.stand) dropBox(this.maze, this.stand.box);
    this.stand = cell === undefined ? null : { cell, box: varmanBox(this.maze, varmanAt(this.maze, cell)) };
  }
  dispose() { this.hush3d(); view.hod.onStep = null; for (const a of view.abhisheks) a.onStep = null; view.lamp.color.set(LAMP_C); }

  look(dx, dy) {
    this.dmx += dx; this.dmy += dy;
    if (!this.alive && !this.ghost) { this.wyaw -= dx * 0.0022 * saved.sens; return; }
    this.yaw = wrap(this.yaw - dx * 0.0022 * saved.sens); this.pitch = clamp(this.pitch - dy * 0.0022 * saved.sens, -1.5, 1.5);
  }

  time() { return this.off === null ? -3 : this.clock + this.off; }

  snapshot(s) {
    const sample = s.t - this.clock;                // the freshest packet has the largest offset
    if (this.off === null || Math.abs(sample - this.off) > 0.5) this.off = sample; else this.off += (sample - this.off) * (sample > this.off ? 0.3 : 0.01);
    this.snaps.push(s); if (this.snaps.length > 40) this.snaps.shift();
    this.hp = s.hp; this.last = s; this.g = s.g || null;
    if (s.vm) this.standVarman(this.maze.cellOf(s.vm[0], s.vm[1]));
    if (this.alive || this.ghost) {
      const bx = this.body.x, bz = this.body.z, sp = this.body.sp;
      unpackBody(s.me, this.body);
      if (!this.placed) { this.placed = true; this.yaw = this.body.y; this.prev = { x: this.body.x, z: this.body.z }; }
      else {
        this.pending = this.pending.filter((c) => c.s > s.ack);
        for (const c of this.pending) if (this.ghost) stepGhost(this.body, c, this.maze); else stepBody(this.body, c, this.maze, c.fz);
        if (!this.pending.length) this.body.sp = sp;
        const ex = bx - this.body.x, ez = bz - this.body.z;
        if (Math.hypot(ex, ez) < 2) { this.err.x += ex; this.err.z += ez; this.prev.x -= ex; this.prev.z -= ez; } else { this.err.x = this.err.z = 0; this.prev = { x: this.body.x, z: this.body.z }; }
      }
    }
    for (const e of s.ev || []) {
      if (['hit', 'hurt', 'bell', 'end', 'monster', 'hod', 'scare', 'gate', 'varman'].includes(e.e) || e.id === this.me || e.to === this.me) this.event(e);
      else this.queue.push({ t: s.t, e });
    }
  }

  tick() {
    if (!this.placed || !(this.alive || (this.ghost && this.deadT > RISE)) || this.ended) { this.net.tick(null); return; }
    const k = (action, arrow) => (held(action) || keys.has(arrow) ? 1 : 0);
    const t = this.net.online ? this.time() : this.net.match.t + TICK, fz = t < 0;
    const bits = (input.fire ? B_FIRE : 0) | (input.reload ? B_RELOAD : 0) | (held('slow') ? B_SLOW : 0) | (held('use') || input.toss ? B_THROW : 0) | (input.swap > 0 ? B_SWAP : 0) | (held('run') ? B_RUN : 0) | (held('act') ? B_ACT : 0);
    if (input.swap > 0) input.swap--;
    const c = { s: ++this.seq, mx: k('right', 'ArrowRight') - k('left', 'ArrowLeft'), mz: k('forward', 'ArrowUp') - k('back', 'ArrowDown'), y: round4(this.yaw + this.ry), p: round4(clamp(this.pitch + this.rp, -1.54, 1.54)), b: bits, fz };
    this.prev.x = this.body.x; this.prev.z = this.body.z;
    const winded = this.body.wd, ev = this.ghost ? (stepGhost(this.body, c, this.maze), 0) : stepBody(this.body, c, this.maze, fz);
    this.pending.push(c); if (this.pending.length > 120) this.pending.shift();
    if (ev & 1) this.fired(c);
    if (ev & 2) { const run = paceOf(this.body.sp) > 2; A.play(run ? 'run' : 'step', run ? 0.55 : 0.22, run ? 1.04 : 0.95, 0, 0.16); }
    if (!winded && this.body.wd) for (let i = 0; i < 4; i++) A.play('pant', 0.3 - i * 0.05, 1 - i * 0.04, 0.1 + i * 0.85);
    if (ev & 4) A.play('reload' + this.body.w, 0.5);
    if (ev & 8) A.play('dry', 0.6);
    if (ev & 16) A.play('swap', 0.5);
    if (ev & 32) { A.play('swipe', 0.6, 0.8); view.g.kickV += 1.4; }
    if (ev & 64) A.play('fall', 0.5, 0.8);
    this.net.tick([c.s, c.mx, c.mz, c.y, c.p, c.b, round4(this.renderT ?? t)]);
  }

  fired(c) {
    const b = this.body, w = b.w, g = GUNS[w], d = shotDir(b, this.me, c.s), v = new THREE.Vector3();
    this.firedAt = this.clock; view.fireGun(w); A.play(w ? 'rifle' : 'pistol', w ? 0.62 : 0.72, 1, 0, 0.9); A.deafen(w ? 0.35 : 0.45);
    this.rp += g.kick * (0.85 + Math.random() * 0.3); this.ry += (Math.random() - 0.5) * 2 * g.side;
    let t = rayWalls(this.maze, b.x, EYE, b.z, d.x, d.y, d.z, 80);
    if (d.y < -0.001) t = Math.min(t, EYE / -d.y);
    const far = t === Infinity ? 60 : t, x = b.x + d.x * far, y = EYE + d.y * far, z = b.z + d.z * far;
    const h = Math.hypot(d.x, d.z) || 1, out = this.barrel(b.x, b.z, d.x / h, d.z / h, 0.7);
    view.muzzleWorld(w, v); view.light(b.x + (d.x / h) * out, EYE + 0.05, b.z + (d.z / h) * out, 6);
    if (far > 2.5) view.tracer(v.x, v.y, v.z, x, y, z);
    if (t !== Infinity) this.wallHit(x, y, z);
  }
  // How far in front of somebody their gun flashes: less when they stand against a wall, or it would flash on the other side.
  barrel(x, z, dx, dz, want) { const t = rayWalls(this.maze, x, 1.42, z, dx, 0, dz, want + 0.16); return t === Infinity ? want : Math.max(0, t - 0.16); }
  wallHit(x, y, z) {
    const n = this.normal(x, y, z);
    view.impact(x, y, z, n[0], n[1], n[2]);
    A.play3d('ricochet', x, z, { vol: 0.35, y, ref: 2, delay: 0.02 });
  }
  normal(x, y, z) {
    if (y < 0.04) return [0, 1, 0];
    let best = 0.05, n = [0, 0, 1];
    for (const b of this.maze.boxes) {
      if (x < b[0] - 0.05 || x > b[2] + 0.05 || z < b[1] - 0.05 || z > b[3] + 0.05) continue;
      for (const [d, v] of [[Math.abs(x - b[0]), [-1, 0, 0]], [Math.abs(x - b[2]), [1, 0, 0]], [Math.abs(z - b[1]), [0, 0, -1]], [Math.abs(z - b[3]), [0, 0, 1]]]) if (d < best) { best = d; n = v; }
    }
    return n;
  }

  who(id) { return [id === this.me ? 'You' : this.players[id].name, id]; }

  event(e) {
    const me = this.me, x = this.ex, z = this.ez, far = Math.hypot((e.x ?? x) - x, (e.z ?? z) - z);
    switch (e.e) {
      case 'step':
        if (e.id === me && this.alive) break;
        A.play3d(e.s === 3 ? 'run' : 'step', e.x, e.z, { vol: e.s === 3 ? 1.9 : 0.8, rate: e.s === 3 ? 1.05 : 0.97, ref: 3, roll: 1.4, y: 0.1, verb: 0.3 });
        if (saved.cues === '1' && this.alive) hud.arc('step', e.x, e.z, 0.8);
        break;
      case 'shot': {
        this.lastShot[e.id] = this.clock;
        const dx = -Math.sin(e.y), dz = -Math.cos(e.y);
        if (e.hit === 4) view.scraps(...e.to); else if (e.hit) view.spray(...e.to, dx, dz, e.hit === 1 ? 18 : 8);
        if (e.hit === 5) A.play3d('flesh', e.to[0], e.to[2], { vol: 0.9, ref: 3, y: 1 });
        if (e.hit === 2 && this.clock - (this.crawlHit ?? -9) > 0.25) { this.crawlHit = this.clock; A.play3d('crawlhit', e.to[0], e.to[2], { vol: 1.5, ref: 5, y: 0.6, verb: 0.4 }); }
        if (e.id === me && this.alive) break;
        const out = this.barrel(e.x, e.z, dx, dz, 0.85), mx = e.x + dx * out - dz * 0.08, mz = e.z + dz * out + dx * 0.08;
        A.play3d(e.w ? 'rifle' : 'pistol', e.x, e.z, { vol: 1.2, ref: 8, roll: 1, y: 1.4, verb: 0.9 }); if (far < 7) A.deafen(0.4);
        view.light(mx, 1.5, mz, 8); view.flare(mx, 1.42, mz); view.tracer(mx, 1.42, mz, ...e.to);
        const s = view.soldiers[e.id]; s.kick = 1;
        if (!e.hit) { const n = this.normal(...e.to); view.impact(...e.to, ...n); A.play3d('ricochet', e.to[0], e.to[2], { vol: 0.5, y: e.to[1], ref: 2 }); }
        break;
      }
      case 'hit': hud.mark(e.k); A.play(e.k ? 'killmark' : 'hitmark', e.k ? 0.6 : 0.42, e.h ? 1.25 : 1); if (!e.m) A.play('flesh', 0.35); break;
      case 'hurt': view.u.hurt.value = Math.min(1, view.u.hurt.value + 0.35 + e.d / 90); view.shake = 1; hud.arc('hurt', e.x, e.z, 1.3); A.play('hurt', 0.9); this.roll += (Math.random() - 0.5) * 0.12; break;
      case 'kill': {
        const s = view.soldiers[e.to];
        s.reset(e.x, e.z, e.y); s.die(e.a); this.bodies.set(e.to, { x: e.x, z: e.z, yaw: e.y });
        view.spray(e.x, 1.2, e.z, Math.sin(e.a), Math.cos(e.a), 26); view.bleedOut(e.x + Math.sin(e.a) * 0.9, e.z + Math.cos(e.a) * 0.9);
        if (e.to === me) A.play('death', 0.9); else A.play3d('death', e.x, e.z, { vol: 1.5, ref: 6, y: 0.8, verb: 0.5 });
        A.play3d('fall', e.x, e.z, { vol: 0.8, ref: 5, y: 0.5, verb: 0.5, delay: 0.3 }); if (e.again) hud.last(e.to); else hud.dead(e.to);
        hud.feed(e.by >= 0 ? [this.who(e.by), ' shot ', this.who(e.to), e.h ? ' in the head' : ''] : e.how === 'hod' ? ['Hod ate ', this.who(e.to)] : e.how === 'jobbed' ? (e.to === me ? ['You are hired'] : [this.who(e.to), ' was hired']) : [{ abhishek: 'Abhishek got ' }[e.how] || 'The crawler took ', this.who(e.to)]);
        if (e.how === 'hod') { A.play3d('crunch', e.x, e.z, { vol: 1.5, ref: 5, y: 0.4, verb: 0.7, entity: true }); for (let i = 1; i < 7; i++) A.play3d('feed', e.x, e.z, { vol: 1.1, ref: 3, y: 0.3, delay: i * 0.5 }); this.bodies.get(e.to).eaten = this.clock + HOD.eat; }
        if (e.to === me) this.die(e);
        break;
      }
      case 'back':                                    // on their feet again somewhere: the body is gone from where it lay
        this.bodies.delete(e.id); this.seen[e.id] = false; view.soldiers[e.id].reset(0, 0, 0);
        if (e.id !== me) hud.feed([this.who(e.id), ' is back']); else this.comeBack();
        break;
      case 'left': hud.dead(e.id); hud.feed([this.who(e.id), ' left']); this.bodies.delete(e.id); view.soldiers[e.id].root.visible = false; break;
      case 'pick':
        view.world.takeItem(e.i); map.sack(e.i);
        if (e.k === K_BULLETS) {
          if (e.id === me) { A.play('pick', 0.7, 1.15); hud.feed([`+${e.n} bullets`]); } else A.play3d('pick', e.x, e.z, { vol: 0.5, ref: 2.4, y: 0.3 });
          break;
        }
        if (e.k === K_GROUT) {
          if (e.id !== me) { A.play3d('fall', e.x, e.z, { vol: 0.6, rate: 1.2, ref: 2.4, y: 0.4 }); break; }
          A.play('fall', 0.45, 1.25); const known = this.last?.gt?.[2];
          hud.say('You have grout', known ? 'Carry it to the gate. It is marked on your map.' : 'Now find the gate. The bell rings near it.', 4.5);
          break;
        }
        if (e.k) {
          if (e.id !== me) A.play3d('clang', e.x, e.z, { vol: 0.35, rate: 1.3, ref: 2.4, y: 0.4 });
          else { A.play('clang', 0.3, 1.2); if (!this.told.sabbal) { this.told.sabbal = true; hud.say('You found a sabbal', `Press ${keyName(saved.binds.use)} or the right mouse button to throw it. It knocks any monster back.`, 5); } }
          break;
        }
        hud.feed([this.who(e.id), ' found the rifle']);
        if (e.id === me) { this.reveal = REVEAL_TIME; A.play('pick', 0.8); A.play('hit', 0.25, 1.6); } else { A.play3d('pick', e.x, e.z, { vol: 0.9, ref: 4, y: 0.6 }); if (this.alive) A.play('hit', 0.14, 1.8); }
        break;
      case 'found':                                   // somebody has grout in sight: now it is on every map
        map.sack(e.i, { x: e.x, z: e.z }); hud.feed([this.who(e.id), this.told.sack ? ' found grout' : ' found grout. It is on your map']); this.told.sack = true;
        break;
      case 'drop': view.landed(e.i); view.world.addItem(e.i, e.x, e.z, e.rot, e.k);
        if (e.k === K_GROUT) { map.sack(e.i, { x: e.x, z: e.z }); if (e.id !== me) A.play3d('fall', e.x, e.z, { vol: 0.9, rate: 0.85, ref: 3, y: 0.1 }); } else if (e.k && e.k !== K_BULLETS) A.play3d('clang', e.x, e.z, { vol: 1.1, rate: 1.1, ref: 4, y: 0.1, verb: 0.7 });
        break;
      case 'toss': view.toss(e.i, e.x, e.y, e.z, e.v); if (e.id !== me) A.play3d('swipe', e.x, e.z, { vol: 1.1, rate: 0.8, ref: 3, y: 1.4 }); break;
      case 'shove': A.play3d('crunch', e.x, e.z, { vol: 1.6, ref: 5, y: 1, verb: 0.6 }); view.impact(e.x, 1.1, e.z, 0, 0.4, 0, false); if (far < 5) view.shake = 0.5; break;
      case 'ab': this.abhishek(e, far); break;
      case 'reload': if (e.id !== me) A.play3d('reload' + e.w, e.x, e.z, { vol: 0.8, ref: 2.4, y: 1.2 }); break;
      case 'bell':
        for (let i = 0; i < 3; i++) A.play3d('bell', e.x, e.z, { vol: 0.85, ref: 14, roll: 0.62, y: 5, verb: 0.5, muffle: false, delay: i * 1.55, rate: 1 });
        this.bellAt = this.clock; hud.arc('bell', e.x, e.z, 6.2); hud.rung(e.n); map.bell(e.x, e.z);
        if (this.alive) hud.say(e.n === 2 ? 'The last bell' : e.n ? 'The second bell' : 'The first bell', e.n === 2 ? 'The gate is exactly where it rings.' : e.n ? 'Closer now. The gate is somewhere near that sound.' : 'The gate is somewhere near that sound.', 5.5);
        break;
      case 'gate': this.gateEvent(e); break;
      case 'varman': this.varmanEvent(e); break;
      case 'monster':
        // With 1:30 left it wakes on the same second as the bell. Let the bell finish: people are taking a bearing.
        setTimeout(() => {
          if (game !== this || this.ended) return;
          A.play3d('scream', e.x, e.z, { vol: 1.8, ref: 16, roll: 0.7, y: 0.6, verb: 1.2, muffle: false }); A.quake(0.7);
          if (this.alive && e.why !== 'siren') hud.say('Something is crawling in the maze', 'It is blind. Stand still or walk slowly and it loses you.', 6);
        }, this.clock - (this.bellAt ?? -9) < 1 ? 4600 : 250);
        break;
      case 'hod': {                                  // a ghost has called it, or the siren has
        const mine = e.to === me && this.alive; this.calledAt = this.clock;
        if (e.first) A.play3d('hodspawn', e.x, e.z, { vol: 1.9, ref: 16, roll: 0.5, y: 2, verb: 0.6, muffle: false, rate: 1 });   // everyone hears it arrive
        else A.play3d('hodroar', e.x, e.z, { vol: 2, rate: 1.08, ref: 9, roll: 0.8, y: 2, verb: 0.9, muffle: false });
        if (mine) { hud.say('A ghost has pointed you out', 'Hod knows where you are. Run.', 4); A.play('whisper', 0.9); }
        else if (e.by === me) hud.say(`Hod is after ${this.players[e.to].name}`, '', 3);
        else if (e.first && e.to >= 0 && this.alive) hud.say('Something answered the dead', 'Hod is in the maze. Listen for it.', 5);
        break;
      }
      case 'raise': A.play3d('windup', e.x, e.z, { vol: 1.3, rate: 1.5, ref: 4, y: 2 }); break;
      case 'claw': view.hod.strike(); A.play3d('swipe', e.x, e.z, { vol: 1.5, ref: 4, y: 1.4, entity: true }); if (e.hit) A.play3d('rip', e.x, e.z, { vol: 1.5, ref: 4, y: 1.2, delay: 0.05 }); break;
      case 'scare':
        if (!this.alive) break;
        if (e.v === 2) {                             // somebody right behind you, except there is not. As loud as real footsteps, whatever the entity volume
          const y = this.yaw, bx = Math.sin(y), bz = Math.cos(y);
          for (let i = 0; i < 6; i++) A.play3d('step', this.ex + bx * (5.2 - i * 0.85), this.ez + bz * (5.2 - i * 0.85), { vol: 1 + i * 0.1, ref: 3, roll: 1.4, y: 0.1, muffle: false, delay: i * 0.27, rate: 1.05 });
          A.play3d('whisper', this.ex + bx * 0.6, this.ez + bz * 0.6, { vol: 0.9, ref: 1.4, y: 1.6, muffle: false, delay: 1.7 });
        } else { view.scare(); view.shake = 1; view.u.fear.value = 1; A.play('stinger', 1.1); this.heartT = 0.5; this.scareUntil = this.clock + 5; }
        break;
      case 'jobbed':
        if (e.to === me && this.alive) { A.play('stinger', 1.1); view.shake = 1; this.scareUntil = this.clock + 3; } else A.play3d('stinger', e.x, e.z, { vol: 0.8, ref: 4, y: 1.2 });
        break;
      case 'stagger': A.play3d('growl', e.x, e.z, { vol: 1.7, rate: 0.68, ref: 5, y: 0.6, verb: 0.6 }); break;
      case 'sit': A.play3d('hodroar', e.x, e.z, { vol: 1.5, rate: 0.76, ref: 6, y: 1, verb: 0.6 }); break;
      case 'mirror': A.play3d('swipe', e.x, e.z, { vol: 1.3, rate: 0.7, ref: 4, y: 1.2, verb: 0.9 }); A.play3d('whisper', e.x, e.z, { vol: 0.8, ref: 3, y: 1.4, verb: 0.9, entity: false }); break;
      case 'warp':
        this.yaw = e.y; this.pitch = 0; view.u.dark.value = 60; view.world.useMirror(e.i);
        hud.say('Through the mirror', 'There is no way back through this one.', 2.8);
        break;
      case 'growl': A.play3d('growl', e.x, e.z, { vol: 1.5, ref: 5, y: 0.7, verb: 0.6 }); break;
      case 'sniff': A.play3d('sniff', e.x, e.z, { vol: 1.1, ref: 3, y: 0.7 }); break;
      case 'windup': A.play3d('windup', e.x, e.z, { vol: 1.6, ref: 4, y: 0.8 }); break;
      case 'swing':
        view.monster.strike(); A.play3d(e.hit ? 'crunch' : 'clang', e.x, e.z, { vol: 1.7, ref: 5, y: 0.2, verb: 0.8, delay: 0.05, entity: true });
        if (!e.hit && this.mon) { const f = this.mon.yaw; view.impact(e.x - Math.sin(f) * 0.62, 0.03, e.z - Math.cos(f) * 0.62, 0, 1, 0, false); if (far < 4) view.shake = 0.8; }
        break;
      case 'escape': hud.feed([this.who(e.id), ' got out']); if (e.id === me) { this.alive = false; this.out = true; this.deadT = 0; if (!this.firstOut) hud.watch('You got out', 'Waiting for the others.'); } else view.soldiers[e.id].root.visible = false; break;
      case 'end': this.finish(e); break;
    }
  }

  die(e) {
    this.alive = false; this.deadT = 0; this.killer = e; this.returning = !!e.again; this.ghost = !e.again && e.how !== 'hod'; this.pending = []; view.scareT = 9;
    view.u.hurt.value = 1; view.u.dead.value = 1; A.play('hurt', 1, 0.7);
    const by = e.by >= 0 ? `${this.players[e.by].name} killed you` : e.how === 'hod' ? 'Hod ate you' : { jobbed: 'You are hired', abhishek: 'Abhishek got you' }[e.how] || 'The crawler got you', again = this.net.online ? '' : ' Space to try again.';
    hud.say('', '', 0.01); this.by = by;
    if (this.returning) return;                      // liveCamera counts the seconds down
    hud.watch(by, this.ghost ? `You are not finished here.${this.mode.spectate ? ` Press ${keyName(saved.binds.use)} if you would rather watch.` : ''}` + again : 'There is nothing left to haunt the maze.' + again);
  }
  // The one spare life: on your feet in some other corner, with one magazine.
  comeBack() {
    this.alive = true; this.returning = false; this.out = false; this.deadT = 0; this.pending = []; this.roll = 0; this.told.still = false;
    unpackBody(this.last.me, this.body); this.yaw = this.body.y; this.pitch = this.rp = this.ry = 0;
    this.prev = { x: this.body.x, z: this.body.z }; this.err.x = this.err.z = 0;
    view.u.hurt.value = view.u.dead.value = 0; view.u.dark.value = 60; view.g.raise = 0;
    hud.watch('', ''); hud.say('You are still in this', this.body.inf ? 'That was your spare life.' : 'One magazine, and that was your spare life.', 4.5); A.play('pant', 0.4);
  }

  gateEvent(e) {
    const { x, z } = this.maze.exit, at = { x, z }, up = this.alive || this.returning;
    if (e.k === 'grout') {
      const more = e.need - e.n;
      hud.feed([this.who(e.id), ' brought grout']); A.play3d('fall', x, z, { vol: 1.2, rate: 0.8, ref: 5, y: 0.3, verb: 0.5 });
      if (e.first) { map.mark('gate', at); hud.arc('bell', x, z, 6.2); for (let i = 0; i < 2; i++) A.play3d('bell', x, z, { vol: 0.85, ref: 14, roll: 0.62, y: 5, verb: 0.5, muffle: false, delay: 0.3 + i * 1.55, rate: 1 }); }
      if (more && up) hud.say(e.first ? 'The gate has been found' : `Grout ${e.n} of ${e.need}`, `${e.first ? 'It is on your map. ' : ''}${more} more to open it.`, 5);
    } else if (e.k === 'siren') {
      A.play3d('siren', x, z, { vol: 0.8, ref: 16, roll: 0.5, y: 4, verb: 0.4, muffle: false, rate: 1 }); hud.arc('bell', x, z, 10);
      if (up) hud.say('The gate is opening', 'Ten seconds, and everything in the maze has heard it.', 6);
    } else {
      openGate(this.maze); map.mark('gate', { ...at, open: true }); hud.arc('bell', x, z, 5); A.play3d('gate', x, z, { vol: 1.5, ref: 12, roll: 0.7, y: 1.5, verb: 0.7, muffle: false, rate: 1 });
      if (up) hud.say('The gate is open', 'Get out.', 5);
    }
  }

  varmanEvent(e) {
    const up = this.alive || this.returning, at = { x: e.x, z: e.z };
    if (e.k === 'met') {
      if (e.first) { map.mark('varman', at); hud.feed([this.who(e.id), ' found Varman']); }
      if (e.id === this.me) { A.play('pick', 0.8); hud.say('Varman looks after you', `${this.body.inf ? '' : 'He gives you a magazine. '}Stay by him: you heal slowly, and nothing hunts you here.`, 6); }
      else if (e.first && up) hud.say(`${this.players[e.id].name} found Varman`, 'He is on your map. Nothing hunts you while you are with him.', 5);
    } else if (e.k === 'going') { if (up) hud.say('Varman is getting restless', `He leaves in ${VARMAN.stay} seconds.`, 5); }
    else if (e.k === 'loud') { if (up) hud.say('Music fills the maze', 'Nobody has found Varman yet. Follow the song.', 6); }
    else {                                           // moved, or gone for good
      map.mark('varman', null); this.standVarman(undefined); this.song?.stop(); this.song = null; view.varman.hide();
      if (up) hud.say(e.k === 'moved' ? 'Varman has moved on' : 'Varman has left the maze', e.k === 'moved' ? 'Listen for his song: he is dancing somewhere else.' : '', 5);
    }
  }

  // His song and his dance. Both run on the round's clock, from the countdown on, so everyone hears and sees the same beat.
  showVarman(dt) {
    const vm = this.endT > 1.2 ? null : this.last?.vm, V = view.varman;
    if (!vm) { this.song?.stop(); this.song = null; if (V.group.visible) V.hide(); return; }
    const [x, z, yaw, flags] = vm, c = view.camera.position, into = Math.max(0, this.time() + COUNTDOWN), d = Math.hypot(x - (this.lx ?? c.x), z - (this.lz ?? c.z)), loud = flags & 2;
    if (!this.song && A.ready()) this.song = new A.Loop3d('varman', 0.75, 1, 0, into);       // no fading of its own: how far he is heard is a rule of the game
    const near = clamp((VARMAN.hear - d) / (VARMAN.hear - 2), 0, 1) ** 0.8;
    this.song?.set(x, z, this.ended ? 0 : Math.max(near, loud ? 0.5 : 0), 1, !!loud);
    if (Math.hypot(x - c.x, z - c.z) < 22 && !this.ended) V.update(dt, x, z, yaw, this.song ? this.song.at : into, Math.hypot(x - c.x, z - c.z) < 12); else if (V.group.visible) V.hide();
  }

  // Rather than haunt the maze, see how it ends.
  spectate() {
    if (!this.ghost || !this.mode.spectate || this.ended || this.deadT < 0.6) return;
    this.ghost = false; this.deadT = Math.max(this.deadT, 2.7); this.net.watch();
    view.lamp.color.set(LAMP_C); hud.haunt(null); hud.watch('Watching the others', '');
  }

  abhishek(e, far) {
    const a = view.abhisheks[e.i], moan = (vol, rate) => A.play3d('groan', e.x, e.z, { vol, rate, ref: 3.4, y: 1.5, verb: 0.4 });
    this.moan[e.i] = 5 + Math.random() * 6;
    if (e.k === 'spot') moan(1.5, 1.25);
    else if (e.k === 'raise') moan(1.3, 1.5);
    else if (e.k === 'swing') { a.strike(); A.play3d('swipe', e.x, e.z, { vol: 1, rate: 0.75, ref: 3, y: 1.2, entity: true }); if (e.hit) A.play3d('flesh', e.x, e.z, { vol: 1.4, ref: 3, y: 1.1, delay: 0.06, entity: true }); }
    else if (e.k === 'down') { moan(1.5, 0.8); A.play3d('fall', e.x, e.z, { vol: 1.3, rate: 0.75, ref: 4, y: 0.3, verb: 0.5, delay: 0.45, entity: true }); }
    else if (e.k === 'rise') { moan(1.7, 0.7); if (far < 7 && this.alive) hud.say('It is getting up again', '', 2.5); }
  }

  nextWatch(d) { const l = (this.last?.pl || []).map((p) => p[0]).sort(); if (!l.length) return; if (this.watching < 0 && this.deadT < 1) return; this.watching = l[(l.indexOf(this.watching) + d + l.length) % l.length]; }

  finish(e) {
    for (const q of this.queue.splice(0)) this.event(q.e);   // the deciding shot is in the same packet
    this.ended = e; this.endT = 0;
    hud.say('', '', 0.01);
    const won = e.winners.includes(this.me);
    const c = view.camera; this.from = { p: c.position.clone(), q: c.quaternion.clone(), fov: c.fov };
    if (document.pointerLockElement) document.exitPointerLock();
    A.play(won ? 'dawn' : 'hit', won ? 0.7 : 0.8); this.hush3d(); hud.haunt(null); view.setTorch(null); view.lamp.color.set(LAMP_C); view.scareT = 9;
    drone?.fade(0.02, 1); bed?.fade(0.12, 1.5);
    view.world.drawTrails(e);
    setTimeout(() => {
      if (game !== this) return;
      hud.show(false); if (won && saved.ending !== '1') showFilm('ending', () => { fillResults(e, this); toResults(); }); else { fillResults(e, this); go('end'); }      // the first time somebody gets out, they see what was behind the gate
    }, 1500);
  }

  sample(t) {                                      // remote bodies, between the two snapshots around t
    const S = this.snaps; let i = S.length - 1;
    while (i > 0 && S[i].t > t) i--;
    const a = S[i], b = S[Math.min(i + 1, S.length - 1)], k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    const L = (p, q) => p + (q - p) * k, out = new Map();
    for (const q of b.pl) {
      let p = a.pl.find((r) => r[0] === q[0]) || q; const cut = Math.hypot(p[1] - q[1], p[2] - q[2]) > 2; if (cut) p = q;   // came out of a mirror
      out.set(q[0], { id: q[0], cut, x: L(p[1], q[1]), z: L(p[2], q[2]), yaw: p[3] + wrap(q[3] - p[3]) * k, pitch: L(p[4], q[4]), w: q[5], flags: q[6], sp: q[7], hp: q[8] });
    }
    const beast = (p, q) => (q ? { x: L((p || q)[0], q[0]), z: L((p || q)[1], q[1]), yaw: (p || q)[2] + wrap(q[2] - (p || q)[2]) * k, state: q[3], speed: q[4] } : null);
    const ab = (b.ab || []).map((q) => { const p = a.ab?.find((r) => r[0] === q[0]); return { i: q[0], ...beast(p?.slice(1), q.slice(1)) }; });
    return { ab, pl: out, mon: beast(a.mon, b.mon), hod: beast(a.hod, b.hod), gh: b.gh || [], jb: (b.jb || []).map((q, i) => { const p = a.jb?.[i] || q; return q && { x: L(p[0], q[0]), z: L(p[1], q[1]) }; }) };
  }

  update(dt) {
    this.clock += dt;
    if (!this.ended) { this.acc += dt; let n = 0; while (this.acc >= TICK && n++ < 12) { this.acc -= TICK; this.tick(); } if (n >= 12) this.acc = 0; }
    if (!this.placed) return;
    const b = this.body, k = clamp(this.acc / TICK, 0, 1);
    const f = Math.exp(-dt * 14); this.err.x *= f; this.err.z *= f;
    this.rp = damp(this.rp, 0, 7.5, dt); this.ry = damp(this.ry, 0, 7.5, dt);
    if (this.alive || this.ghost) { this.ex = this.prev.x + (b.x - this.prev.x) * k + this.err.x; this.ez = this.prev.z + (b.z - this.prev.z) * k + this.err.z; }
    this.renderT = this.time() - this.net.delay;
    while (this.queue.length && (this.queue[0].t <= this.renderT || this.ended)) this.event(this.queue.shift().e);

    // --- everyone else
    if (this.last?.gt) { view.world.setGate(this.last.gt); hud.gate(this.last.gt); }
    this.showVarman(dt);
    const { pl, mon, hod, gh, jb, ab } = this.sample(this.renderT), haunting = this.ghost && this.deadT > RISE && !this.ended;
    for (let i = 0; i < this.players.length; i++) {
      const s = view.soldiers[i], corpse = this.bodies.get(i), p = pl.get(i);
      if (corpse) {
        if ((i === this.me && this.watching < 0 && !haunting && !this.ended) || this.clock > (corpse.eaten || Infinity)) { s.root.visible = false; continue; }
        s.root.visible = true; s.ghost.visible = false; s.health(0); s.update(dt, { x: corpse.x, z: corpse.z, yaw: corpse.yaw, pitch: 0, w: 0, flash: 0 }); continue;
      }
      if (!p || this.endT > 1.2) { s.root.visible = false; this.seen[i] = false; continue; }
      if (!this.seen[i] || p.cut) { s.reset(p.x, p.z, p.yaw); this.seen[i] = true; }
      const dx = p.x - view.camera.position.x, dz = p.z - view.camera.position.z, d = Math.hypot(dx, dz), sensed = haunting && d < GHOST.reach, reveal = p.flags & 1 || sensed;
      const inBeam = this.alive && b.w && d < TORCH && Math.abs(wrap(Math.atan2(-dx, -dz) - this.yaw)) < TORCH_ANGLE;
      s.root.visible = d < SEE + 0.4 || reveal > 0 || inBeam || this.clock - (this.lastShot[i] ?? -9) < 0.12;
      s.health(p.hp / HP, !(this.alive || this.ghost) ? clamp(d - 1.4, 0, 1) : inBeam || sensed ? 1 : clamp((SEE - d) / 2.5, 0, 1));     // not across the whole view of whoever watches from right behind
      this.flash = this.flash || {}; this.flash[i] = damp(this.flash[i] || 0, reveal ? 1 : 0, reveal ? 30 : 7, dt);
      if (s.root.visible) s.update(dt, { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, w: p.w, reload: p.flags & 2, sabbal: p.flags & 4, grout: p.flags & 8, flash: this.flash[i] > 0.02 ? this.flash[i] * (sensed && !(p.flags & 1) ? 0.4 : 0.8 + 0.2 * Math.sin(this.clock * 30)) : 0 });
    }
    view.wisps.forEach((w, i) => { const q = gh.find((r) => r[0] === i); w.visible = !!q && !this.ended; if (q) { w.position.set(q[1], 1.35 + Math.sin(this.clock * 1.6 + i) * 0.08, q[2]); w.scale.set(0.8, 1.9, 1); } });
    this.placeTorch(pl);

    // --- the crawler
    const m = view.monster; this.mon = this.endT > 1.2 ? null : mon;
    m.group.visible = !!this.mon;
    let fear = 0;
    if (this.mon) {
      m.update(dt, mon.x, mon.z, mon.yaw, mon.state, mon.speed);
      const d = Math.hypot(mon.x - this.ex, mon.z - this.ez);
      if (this.alive) fear = clamp((9.5 - d) / 8, 0, 1);
      this.hush = d < 4 && b.sp < 0.3 && this.clock - (this.firedAt ?? -9) > 0.8;   // hold still beside it and the gun sinks out of the way
      if (!this.breath && A.ready()) this.breath = new A.Loop3d('breath', 1.3, 2.6, 1.2);
      this.breath?.set(mon.x, mon.z, mon.state === 'hunt' || mon.state === 'windup' ? 1.5 : 1, mon.state === 'hunt' ? 1.35 : 1);
      if (!this.crawl && A.ready()) this.crawl = new A.Loop3d('crawl', 1.5, 3.2, 1.05);
      this.crawl?.set(mon.x, mon.z, mon.speed > 0.15 ? 0.6 + 0.6 * Math.min(1, mon.speed / MON.hunt) : 0, 0.9 + 0.25 * Math.min(1, mon.speed / MON.hunt));
      if (d < 7 && !this.told.still && this.alive && b.sp > 2.4 && this.clock - (this.toldAt || -99) > 12) { this.toldAt = this.clock; this.told.n = (this.told.n || 0) + 1; if (this.told.n >= 2) this.told.still = true; hud.say('It hears you', 'Stop moving.', 2.2); }
    } else { this.breath?.stop(); this.crawl?.stop(); this.breath = this.crawl = null; m.fresh = true; this.hush = false; }

    // --- Hod
    const H = view.hod; this.hod = this.endT > 1.2 ? null : hod;
    H.group.visible = !!this.hod;
    if (this.hod) {
      H.update(dt, hod.x, hod.z, hod.yaw, hod.state, hod.speed);
      const d = Math.hypot(hod.x - this.ex, hod.z - this.ez);
      if (this.alive) fear = Math.max(fear, clamp((9 - d) / 7, 0, 1));
      // The ground shakes once per call, for whoever is near it as it rises or during its rush.
      if (this.alive && d < HOD.shake && this.clock - (this.calledAt ?? -99) < HOD.rise + HOD.boostFor) { this.calledAt = -99; view.rumble = 1; A.quake(0.45, 0.8); }
      if (!this.growl && A.ready()) this.growl = new A.Loop3d('hodprowl', 1.5, 3.2, 1.15);
      this.growl?.set(hod.x, hod.z, hod.state === 'hunt' || hod.state === 'windup' ? 1.3 : hod.state === 'eat' ? 0.4 : 0.8, hod.state === 'hunt' ? 1.1 : 0.84);
    } else { this.growl?.stop(); this.growl = null; }

    // --- Jobbed
    view.jobbed.forEach((J, i) => {
      const j = this.endT > 1.2 ? null : jb[i];
      J.group.visible = !!j;
      if (!j) { this.flaps[i]?.stop(); this.flaps[i] = null; return; }
      J.update(dt, j.x, j.z, view.camera.position);
      if (this.alive) fear = Math.max(fear, clamp((7 - Math.hypot(j.x - this.ex, j.z - this.ez)) / 7, 0, 0.8));
      if (!this.flaps[i] && A.ready()) this.flaps[i] = new A.Loop3d('paper', 0.9, 3, 1.15);
      this.flaps[i]?.set(j.x, j.z);
    });

    // --- the Abhisheks
    view.abhisheks.forEach((m, i) => {
      const a = this.endT > 1.2 ? null : ab.find((q) => q.i === i), d = a ? Math.hypot(a.x - view.camera.position.x, a.z - view.camera.position.z) : 99;
      m.group.visible = d < TORCH + 2;             // further off it is too dark to see one by any light
      if (!a) { m.fresh = true; return; }
      m.update(dt, a.x, a.z, a.yaw, a.state, a.speed);
      if (a.state === 'dead') return;
      if (this.alive) fear = Math.max(fear, clamp((5 - d) / 6, 0, 0.6));
      if ((this.moan[i] -= dt) <= 0) { this.moan[i] = 6 + Math.random() * 8; A.play3d('groan', a.x, a.z, { vol: 0.9, rate: 0.9 + i * 0.03, ref: 2.8, y: 1.5, verb: 0.4 }); }
    });
    const safe = this.alive && this.last?.sf; if (safe) fear = 0;
    view.u.fear.value = damp(view.u.fear.value, fear, 4, dt); view.u.dark.value = damp(view.u.dark.value, 0, 3.2, dt);
    const alarm = this.alive ? Math.max(fear, this.hp <= 35 ? 0.35 : 0, clamp(((this.scareUntil || 0) - this.clock) / 5, 0, 1)) : 0;
    if (alarm > 0.05) { this.heartT -= dt; if (this.heartT <= 0) { this.heartT = 1.15 - alarm * 0.72; A.play('heart', 0.25 + alarm * 0.75); } }

    this.reveal = Math.max(0, this.reveal - dt);
    view.u.reveal.value = damp(view.u.reveal.value, this.reveal > 0 ? 1 : 0, this.reveal > 0 ? 25 : 8, dt);
    view.u.bright.value = 1.12 * saved.bright;
    if (this.ended) this.endCamera(dt); else this.liveCamera(dt, pl);
    A.setListener(this.lx, this.lz, this.lyaw);

    const g = GUNS[b.w];
    view.updateGun(dt, { show: this.alive && !this.ended, w: b.w, speed: this.alive ? b.sp || 0 : 0, reload: b.rl > 0 ? 1 - b.rl / g.reload : 0, dmx: this.dmx / Math.max(dt, 0.004) * 0.016, dmy: this.dmy / Math.max(dt, 0.004) * 0.016, hush: this.hush, empty: (b.w ? b.m1 : b.m0) === 0 });
    this.dmx = this.dmy = 0;
    if (haunting) {
      hud.watch('', ''); const near = pointedAt({ x: this.ex, z: this.ez, y: this.yaw }, [...pl.values()]);
      hud.haunt(this.g || [GHOST.wait, 0, 0], near && this.players[near.id].name, this.mode.spectate);
    }
    if (!this.ended) hud.update(dt, { t: this.time(), body: b, hp: this.hp, lives: this.last?.lv ?? 1, safe: safe ? { leaving: this.last.vm?.[4] || 0 } : null, x: this.lx, z: this.lz, yaw: this.lyaw, watching: !this.alive, reveal: this.alive ? this.reveal : 0, spread: Math.min(g.maxSpread, g.spread + g.bloom * Math.max(0, b.sh) + (b.sp > 1 ? 0.006 : 0)) });
    if (!this.ended) {                              // where the body really is, not the smoothed camera: a mirror lights nothing on the way
      const here = this.alive || this.ghost;
      if (here) map.visit(b.x, b.z);
      map.update(dt, b.x, b.z, this.yaw, here);
    }
  }

  // One rifle, one flashlight: mine, somebody else's, or shining along the floor where it lies.
  placeTorch(pl) {
    if (this.ended) return;
    const b = this.body, c = view.camera;
    if (this.alive && b.w) {
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), o = new THREE.Vector3(-0.12, -0.12, -0.1).applyQuaternion(c.quaternion);
      view.setTorch({ x: c.position.x + o.x, y: c.position.y + o.y, z: c.position.z + o.z, dx: d.x, dy: d.y, dz: d.z, mine: true }, 1 - view.g.hush * 0.2);
      return;
    }
    for (const p of pl.values()) if (p.w) {
      const x = -Math.sin(p.yaw) * Math.cos(p.pitch), z = -Math.cos(p.yaw) * Math.cos(p.pitch);
      view.setTorch({ x: p.x + x * 0.62, y: 1.4 + Math.sin(p.pitch) * 0.5, z: p.z + z * 0.62, dx: x, dy: Math.sin(p.pitch), dz: z }); return;
    }
    const it = view.world.items.find((g) => g?.lit);
    if (!it) { view.setTorch(null); return; }
    const x = -Math.sin(it.rotation.y), z = -Math.cos(it.rotation.y);
    view.setTorch({ x: it.position.x + x * 0.3, y: 0.09, z: it.position.z + z * 0.3, dx: x, dy: 0.1, dz: z }, 0.7);
  }

  liveCamera(dt, pl) {
    const b = this.body;
    if (this.alive) {
      const y = EYE + Math.abs(Math.sin(view.g.bob)) * 0.028 * view.g.amt;
      this.roll = damp(this.roll, ((held('left') ? 1 : 0) - (held('right') ? 1 : 0)) * 0.012, 8, dt);
      this.lx = this.ex; this.lz = this.ez; this.lyaw = this.yaw + this.ry;
      view.setCamera(this.ex, y, this.ez, this.lyaw, this.pitch + this.rp, this.roll, vfov(saved.fov));
      this.placeLamp(this.ex, y - 0.1, this.ez, 1);
      return;
    }
    this.deadT += dt;
    view.u.dead.value = damp(view.u.dead.value, this.watching >= 0 ? 0 : 1, 3, dt);
    if (this.ghost && this.deadT > RISE) {           // up out of the body
      const k = ease(clamp((this.deadT - RISE) / 1.1, 0, 1));
      this.roll = damp(this.roll, Math.sin(this.clock * 0.8) * 0.025, 3, dt); this.lx = this.ex; this.lz = this.ez; this.lyaw = this.yaw;
      view.setCamera(this.ex, EYE - 1.4 * (1 - k) + 0.12 * k + Math.sin(this.clock * 1.4) * 0.05, this.ez, this.yaw, this.pitch, this.roll + (1 - k) * 1.15, vfov(saved.fov));
      view.lamp.color.set(0x7fc0e8); this.placeLamp(this.ex, 1.7, this.ez, 0.8);
      return;
    }
    if (this.returning) hud.watch(this.by, `You get up again in ${Math.max(1, Math.ceil(this.last?.bk ?? 1))}`);
    else if (this.deadT > 2.6 && (this.watching < 0 || !pl.has(this.watching))) { const first = [...pl.keys()][0]; if (first !== undefined) { if (this.watching < 0) this.wyaw = 0; this.watching = first; } }
    const p = pl.get(this.watching);
    if (!p) {                                        // face down on the tiles
      const e = this.out ? 0 : ease(clamp(this.deadT / 0.55, 0, 1));
      this.lyaw = this.yaw; view.setCamera(this.ex, EYE - e * 1.4, this.ez, this.yaw, this.pitch * (1 - e) + e * 0.12, e * 1.15, vfov(saved.fov));
      this.placeLamp(this.ex, 1, this.ez, 1);
      return;
    }
    const yaw = p.yaw + this.wyaw, dx = Math.sin(yaw), dz = Math.cos(yaw);
    const d = Math.min(2.5, rayWalls(this.maze, p.x, 1.9, p.z, dx, 0, dz, 4) - 0.25);
    this.wx = p.x; this.wz = p.z; this.lx = p.x; this.lz = p.z; this.lyaw = yaw;
    this.sy = this.sy === undefined ? yaw : this.sy + wrap(yaw - this.sy) * (1 - Math.exp(-8 * dt));
    const at = collide(this.maze, p.x + dx * d + dz * 0.35, p.z + dz * d - dx * 0.35, 0.42, {});
    view.setCamera(at.x, 2.05, at.z, this.sy, -0.16, 0, vfov(saved.fov));
    this.placeLamp(p.x, 1.9, p.z, 1.15);
    hud.watch(`Watching ${this.players[p.id].name}`, this.net.online ? 'Click for the next soldier.' : 'Space to try again. Click for the next soldier.');
  }
  placeLamp(x, y, z, k) { view.lamp.position.set(x, y, z); view.lamp.intensity = LAMP * k; }

  endCamera(dt) {                                   // up out of the dark, into the reference photo
    this.endT += dt;
    const k = ease(clamp((this.endT - 0.5) / 3.4, 0, 1)), wide = innerWidth > 720, a = view.aerial(wide ? Math.min(innerHeight >= 900 && innerWidth >= 1300 ? 680 : 520, innerWidth * 0.42) : 0, wide ? 0 : innerHeight * 0.52);
    const p = this.from.p.clone().lerp(new THREE.Vector3(a.x, a.y, a.z), k * k * (2 - k) + 0), q = this.from.q.clone().slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(a.pitch, 0, 0, 'YXZ')), Math.min(1, k * 1.5));
    p.y = this.from.p.y + (a.y - this.from.p.y) * k * k;
    const c = view.camera; c.position.copy(p); c.quaternion.copy(q); c.fov = this.from.fov + (a.fov - this.from.fov) * k; c.updateProjectionMatrix(); c.updateMatrixWorld();
    view.world.setDawn(k); view.u.day.value = k; view.u.bright.value = 1.12 + 0.25 * k; view.u.dead.value *= 0.9; view.u.reveal.value = 0;
    view.lamp.intensity = LAMP * (1 - k); view.world.growTrails((this.endT - 2.4) / 5.5);
    this.lx = this.ex; this.lz = this.ez; this.lyaw = this.lyaw || 0;
  }
}
const LAMP = 1.5, LAMP_C = 0xb9cbe4, RISE = 1.8;       // seconds on the floor before the ghost gets up
const vfov = (h) => { const a = Math.max(1.2, innerWidth / innerHeight); return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(h) / 2) * Math.min(1, 1.78 / a))); };

// --- results ----------------------------------------------------------------------------------------------
function fillResults(e, g) {
  const me = g.me, won = e.winners.includes(me), P = (id) => (id === me ? 'You' : e.players[id].name);
  const mine = e.players[me], title = $('end-title'), sub = $('end-sub');
  const others = e.winners.filter((id) => id !== me).map((id) => e.players[id].name), [put, need] = e.gate, names = others.length > 1 ? `${others.slice(0, -1).join(', ')} and ${others.at(-1)}` : others[0];
  if (won) title.textContent = 'You got out';
  else if (e.reason === 'left') title.textContent = 'Everyone has left';
  else if (e.reason === 'time') title.textContent = mine.alive ? 'Out of time' : 'You died';
  else title.textContent = mine.alive ? 'Too late' : 'You died';
  const kills = (n) => (n === 1 ? '1 kill' : `${n} kills`);
  sub.textContent = won ? `Out with ${mmss(g.mode.time - mine.t)} left. ${others.length ? `${names} made it too.` : 'Nobody else did.'}`
    : e.reason === 'left' ? 'There is nobody in the maze to play with.' : others.length ? `${names} got out.`
      : put < need ? `The gate stayed shut with ${put} of ${need} grout.` : e.reason === 'bots' ? 'The bots are still looking for a way out in there.' : 'The gate opened, and nobody made it through.';
  const fate = (p) => { const k = p.alive ? null : e.kills.findLast((x) => x.to === p.id); return p.out ? `Got out, ${mmss(g.mode.time - p.t)} left` : p.how === 'left' ? 'Left the round' : k ? (k.by >= 0 ? `Shot by ${P(k.by) === 'You' ? 'you' : P(k.by)}` : k.how === 'hod' ? 'Eaten by Hod' : { jobbed: 'Hired', abhishek: 'Beaten to death by Abhishek' }[k.how] || 'Taken by the crawler') : e.reason === 'time' ? 'Never got out' : 'Still inside'; };
  const rank = (p) => (e.winners.includes(p.id) ? 0 : p.alive ? 1 : 2) * 1000 - p.t;
  $('end-table').tBodies[0].replaceChildren(...[...e.players].sort((a, b) => rank(a) - rank(b)).map((p) => {
    const tr = document.createElement('tr'); if (e.winners.includes(p.id)) tr.className = 'win';
    const n = document.createElement('td'), d = document.createElement('i'), f = document.createElement('td'), k = document.createElement('td');
    d.style.background = COLORS[p.id]; n.append(d, P(p.id)); f.textContent = fate(p); k.textContent = [p.brought ? `${p.brought} grout` : '', p.kills ? kills(p.kills) : ''].filter(Boolean).join(', '); tr.append(n, f, k); return tr;
  }));
  const warped = e.players.some((p) => p.trail.some((v, i) => i > 1 && Math.abs(v - p.trail[i - 2]) > 25));   // further than anyone runs between two points
  $('end-key').textContent = `Lines show where everyone went. Crosses are deaths, white rings are the bells${e.monster ? ', the dashed black line is the crawler' : ''}${e.hod ? ', the dashed white line is Hod' : ''}.${warped ? ' A straight line through the walls is a mirror, or somebody\'s second life.' : ''}`;
  $('end-film').hidden = !won; endButtons(); endShown = performance.now();
}
let endShown = 0;
function endButtons() {
  const b = $('again');
  if (line?.online) { const host = room?.you === 0; b.textContent = host ? 'Play again' : 'Waiting for the host'; b.disabled = !host; $('end-menu').textContent = 'Back to the room'; } else { b.textContent = 'Play again'; b.disabled = false; $('end-menu').textContent = 'Main menu'; }
}
$('again').onclick = () => { if (performance.now() - endShown < 450) return; if (line.online) line.send({ k: 'start' }); else startSolo(); };
$('end-film').onclick = () => showFilm('ending', toResults);
$('end-menu').onclick = () => { if (line?.online && room) { game?.dispose(); game = null; buildMenuScene(); showRoom(); go('lobby'); } else dropToMenu(); };

// --- the wall behind the menu ---------------------------------------------------------------------------------
let menu = null, titleTex = null;
function buildMenuScene() {
  hud.show(false);
  const maze = makeMaze(20261, MODES.small, carved), { centerOf, cellIdx } = maze, W = maze.walls, X = 4, Z = 8, L = 7;
  for (let z = 0; z < 2; z++) for (let x = 0; x < L; x++) {   // knock two corridors into one: these are too tight to stand back and read a wall
    const c = cellIdx(X + x, Z + z); W[c] = (z ? 4 : 1) | (x ? 0 : 8) | (x < L - 1 ? 0 : 2);
    const wall = (n, bit, on) => { if (on) W[n] |= bit; else W[n] &= ~bit; };
    wall(cellIdx(X + x, z ? Z + 2 : Z - 1), z ? 1 : 4, true); if (!x) wall(c - 1, 2, true); if (x === L - 1) wall(c + 1, 8, true);
  }
  buildBoxes(maze); maze.items = []; maze.mirrors = [];
  view.setMaze(maze); A.setMaze(maze); view.lamp.color.set(LAMP_C);
  const spot = centerOf(cellIdx(X, Z));             // the first tile along an unbroken wall to paint on
  if (!titleTex) titleTex = paintedText([{ text: 'SOLDIER', x: 40, y: 400, size: 460 }, { text: 'MUST DIE', x: 40, y: 790, size: 460 }], 1536, 1024);
  const w = 2.85, t = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 1024) / 1536), new THREE.MeshStandardMaterial({ map: titleTex, transparent: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }));
  t.position.set(spot.x + 0.78, 1.98, spot.z - CELL / 2 + WALL_T / 2 + 0.008); view.world.group.add(t);
  menu = { x: spot.x + 1.45, z: spot.z + WALK_BACK, t: 0, px: 0, py: 0, mx: spot.x + 7, mdir: -1, mt: 4, state: 'wander' };
  view.monster.group.visible = true; view.u.dark.value = 0.5;
  drone?.fade(0.14, 1); bed?.fade(0.2, 1);
}
const WALK_BACK = 0.9;                               // where the middle of the old, wider corridor was
addEventListener('pointermove', (e) => { if (menu) { menu.px = e.clientX / innerWidth - 0.5; menu.py = e.clientY / innerHeight - 0.5; } });
function updateMenu(dt) {
  const m = menu; m.t += dt; m.mt -= dt;
  if (m.mt <= 0) {                                  // it drags itself into the light, listens, thinks better of it
    m.state = m.state === 'listen' ? 'wander' : 'listen'; m.mt = m.state === 'listen' ? 4.2 : 4.6;
    if (m.state === 'wander') m.mdir = m.mx > m.x + 3.4 ? -1 : 1;
  }
  if (m.state === 'wander') m.mx += m.mdir * dt * 0.8;
  view.monster.update(dt, m.mx, m.z - 1.0, m.mdir < 0 ? Math.PI / 2 : -Math.PI / 2, m.state, m.state === 'wander' ? 0.8 : 0);
  m.cx = damp(m.cx || 0, m.px, 3, dt); m.cy = damp(m.cy || 0, m.py, 3, dt);
  const asp = innerWidth / innerHeight, fov = asp > 1.5 ? 58 : Math.min(96, 58 * 1.5 / asp);
  view.setCamera(m.x + m.cx * 0.28, 1.35 - m.cy * 0.12, m.z + 1.42, -0.16 - m.cx * 0.08, -0.03 - m.cy * 0.04, 0, fov);
  const flick = Math.sin(m.t * 11) * Math.sin(m.t * 5.3) > 0.82 ? 0.45 : 1;
  view.lamp.position.set(m.x - 0.55, 2.5, m.z - 0.15); view.lamp.intensity = damp(view.lamp.intensity, 5.2 * flick, 22, dt);
  view.u.bright.value = 1.05 * saved.bright; view.u.fear.value = 0; view.u.day.value = 0;
}

// --- the films --------------------------------------------------------------------------------------------------
// The story plays by itself before somebody's first round against bots, and the ending the first time they get out. After that
// both are in the menu.
const FILMS = { story: async () => (await import('./film.js')).Film, ending: async () => (await import('./finale.js')).Finale };
let film = null, reel = null, stillT = 0;            // film: built once, and kept until a round starts or the other one is wanted. reel: a showing of it, and where the way out leads
async function showFilm(which, then, from = 0) {
  const mine = reel = { which, then, live: false, said: undefined }, el = $('s-film'), line = $('film-line');
  A.unlock(); el.classList.remove('done'); el.classList.add('wait'); $('film-end').hidden = true; $('film-tools').hidden = false; $('film-pause').hidden = true; line.textContent = ''; line.className = '';
  go('film', false); $('film-skip').focus({ focusVisible: false, preventScroll: true }); drone?.fade(0, 0.3); bed?.fade(0, 0.3);
  try {
    if (film && film.which !== which) { film.dispose(); film = null; }
    if (!film) { const Kind = await FILMS[which](), f = await Kind.load(view, { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, tell: (t) => { line.textContent = t; }, wanted: () => reel === mine }); if (f) { film = f; film.which = which; } }
  } catch (e) { console.error(e); if (reel === mine) leaveFilm(then); return; }
  if (reel !== mine) return;
  saved[which] = '1'; save(); $('ending-go').hidden = saved.ending !== '1'; line.textContent = ''; el.classList.remove('wait'); $('film-pause').hidden = false; $('film-pause').textContent = 'Pause'; $('film-pause').focus({ focusVisible: false, preventScroll: true });
  A.unlock(); film.start(A, saved.bright, from); mine.live = true; stillT = 0;
}
function runFilm(dt) {
  if (!reel.live) return;
  const over = film.tick(dt), said = film.line; stillT += dt; document.body.classList.toggle('still', stillT > 2.5 && !film.paused && !reel.over);
  if (said !== reel.said) {
    reel.said = said; const p = $('film-line'), who = said?.who, name = document.createElement('b'); if (who?.name) { name.textContent = `${who.name}: `; name.style.color = who.color; }
    p.replaceChildren(...(who?.name ? [name] : []), said?.text ?? ''); p.classList.toggle('sr', !!who?.quiet); p.classList.remove('said'); void p.offsetWidth; p.classList.add('said');
  }
  if (over && !reel.over) {
    reel.over = true; $('film-tools').hidden = true; $('s-film').classList.add('done'); const out = $('film-enter'), after = reel.which === 'ending' && reel.then !== toMenu;
    out.textContent = after ? 'See the results' : 'Enter the maze'; out.hidden = reel.which === 'ending' && !after; $('film-menu').hidden = after; $('film-end').hidden = false; $('film-end').querySelector('button:not([hidden])').focus({ focusVisible: false, preventScroll: true });
  }
}
function endReel() { reel = null; film?.stop(); document.body.classList.remove('still'); }
function leaveFilm(next) { endReel(); next(); }
function toResults() { drone?.fade(0.02, 1); bed?.fade(0.12, 1); go('end'); }
function toMenu() { drone?.fade(0.14, 1); bed?.fade(0.2, 1); go('menu'); }
function dropFilm() { endReel(); film?.dispose(); film = null; }
function pauseFilm(on) { if (!reel?.live || reel.over) return; film.paused = on; film.tick(0); $('film-pause').textContent = on ? 'Play' : 'Pause'; }
$('film-go').onclick = () => showFilm('story', toMenu); $('ending-go').onclick = () => showFilm('ending', toMenu); $('ending-go').hidden = saved.ending !== '1'; $('film-skip').onclick = () => leaveFilm(reel.then); $('film-pause').onclick = () => pauseFilm(!film.paused);
$('film-enter').onclick = () => leaveFilm(reel.which === 'ending' ? reel.then : startSolo); $('film-again').onclick = () => { const { which, then } = reel; film.stop(); showFilm(which, then); }; $('film-menu').onclick = () => leaveFilm(toMenu);
addEventListener('pointermove', () => { stillT = 0; }); addEventListener('keydown', (e) => { stillT = 0; if (reel && e.code === 'Space' && !e.repeat && !e.target.closest?.('button')) pauseFilm(!film?.paused); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseFilm(true); });

// --- main loop ----------------------------------------------------------------------------------------------
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  if (reel) { runFilm(dt); return; }
  const frozen = game && !game.ended && !line?.online && (screen === 'pause' || screen === 'set');
  if (game) { if (!frozen) game.update(dt); } else if (menu) updateMenu(dt);
  if (!frozen) view.update(dt);
  view.render(dt, !!game && !game.ended);
}

(async () => {
  const breathe = () => new Promise((r) => setTimeout(r, 20));
  try {
    const sounds = A.warmAudio();
    await document.fonts.load('900 100px "Sofia Sans Extra Condensed"');
    for (const step of view.load()) { $('loading').textContent = step; await breathe(); }
    $('loading').textContent = 'Tuning the bell'; await sounds;
    view.setQuality(saved.quality);
    buildMenuScene();
    view.renderer.compile(view.scene, view.camera);
    last = performance.now(); requestAnimationFrame(frame);
    const code = location.hash.slice(1).toUpperCase();
    if (/^[A-Z]{4}$/.test(code)) { go('online'); $('code').value = code; $('name').focus(); } else go('menu');
    if (DEV.film) showFilm('story', toMenu, +DEV.film); else if (DEV.ending) showFilm('ending', toMenu, +DEV.ending);      // ?film=40 starts the story 40 seconds in, ?ending=40 the ending
    if (DEV.nolock || DEV.dev) Object.assign(window, { smd: { view, A, hud, map, saved, input, keys, showFilm, toMenu, get film() { return film; }, get reel() { return reel; }, get game() { return game; }, get line() { return line; } } });
  } catch (e) {
    console.error(e);
    $('loading').textContent = 'The game could not start. It needs a browser with WebGL 2 and hardware acceleration turned on.';
  }
})();
