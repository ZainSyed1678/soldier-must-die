// The ending: out of the maze, the trap, and the drag. Made the way the opening film is: everything on screen follows from
// the time alone. The first part is one long performance, and the shots only choose where to watch it from.
import * as THREE from 'three';
import { COLORS } from '/shared/constants.js';
import { Film, splice, V, lerp, ramp, clamp, E, wob, blend, way } from './film.js';
import { noise } from './sculpt.js';
import { Track, stroll, blank, Hod } from './film-cast.js';
import { Threshold, Alley, PIT, END, HATCH, BUTTON, LOCKED, SACKS, GLOW, aimed, near } from './finale-sets.js';
import { Trooper, Ghoul, Rope, Lantern, hang, binding } from './finale-cast.js';

const { PI, sin, cos, min, max, abs, exp, floor, hypot, atan2, sqrt } = Math, wrap = (a) => atan2(sin(a), cos(a));

// --- the cut ---------------------------------------------------------------------------------------------------
const P1 = { i: 0, name: 'Player 1', color: COLORS[0] }, P2 = { i: 1, name: 'Player 2', color: COLORS[1] }, P3 = { i: 2, name: 'Player 3', color: COLORS[2] }, P4 = { i: 3, name: 'Player 4', color: COLORS[3] };
const ABHI = { name: 'Abhishek', color: '#a9cf8a' }, HOD = { name: 'HOD', color: '#93a7ff' }, VOICE = { name: 'A whisper', color: '#ffcf8f' }, TITLE = { quiet: true };
// d: seconds. s: where the clock of that part starts, and rate how fast it runs. say: [when, words, whose]
const CUT = splice([
  { id: 'gather', d: 4.4 }, { id: 'last', d: 2.9 }, { id: 'glow', d: 3.6 }, { id: 'race', d: 4.2 }, { id: 'open', d: 4.6 },
  { id: 'safe', d: 3.7, say: [[0.5, 'Finally! We found a way out of that maze.', P1]] },
  { id: 'packs', d: 4.3, say: [[0.2, 'Yes, and it was so stressful finding those packs lying around.', P2]] },
  { id: 'strange', d: 9.6, say: [[0.3, 'Did you notice Abhishek? He looked terribly wrong.', P3], [4.1, "I don't know what happened to him, but he's not the kind of guy who would eat someone.", P3]] },
  { id: 'scared', d: 7.2, say: [[0.3, 'And why is HOD still after us?', P4], [2.9, 'When I saw him the first time, I was scared to my soul.', P4]] },
  { id: 'never', d: 2.9, say: [[0.3, 'I hope I never see him again.', P1]] },
  { id: 'focus', d: 5.2, say: [[0.2, "Either way, we're safe. Right now we have to focus on leaving this place.", P2]] },
  { id: 'button', d: 3.4, say: [[0.4, "What's that button? Should we press it?", P3]] },
  { id: 'reason', d: 4.4, say: [[0.2, 'I think we should. If we press it, we can get out of here.', P4]] },
  { id: 'sure', d: 2.8, say: [[0.2, 'How can you be so sure about that?', P1]] },
  { id: 'locked', d: 9.2, say: [[0.2, "We can't stay here all day.", P4], [2.6, 'The other door is locked, and the button is right beside that locked door, so why not press it?', P4]] },
  { id: 'agree', d: 2.8, say: [[0.2, 'Does everyone agree with his idea?', P2]] },
  { id: 'vote', d: 4.8, say: [[1.5, "Fine, let's go with it.", P3]] },
  { id: 'press', d: 3.2 },
  { id: 'home', d: 7.2, say: [[3.0, 'Home...', VOICE]] },
  { id: 'flicker', d: 6.0, say: [[0.7, 'Wait, is this right?', P3], [3.4, 'It has to be.', P2]] },
  { id: 'cold', d: 8.0, say: [[0.7, 'But the floor feels cold,'], [3.3, "and nobody is sure where they're going."]] },

  { id: 'steps', d: 4.2, s: 1.0 }, { id: 'stalk', d: 5.2, s: 6.0 }, { id: 'crack', d: 3.1, s: 15.0 }, { id: 'drop', d: 1.0, s: 17.9 }, { id: 'hole', d: 0.72, s: 18.36, rate: 0.72 },
  { id: 'bottom', d: 5.4, s: 20 }, { id: 'above', d: 5.6, s: 26 }, { id: 'name', d: 3.8, s: 31.6, say: [[0.9, 'HOD...', ABHI]] },
  { id: 'revenge', d: 5.8, s: 35.4, say: [[0.4, 'Revenge is the only thing he remembers.']] },
  { id: 'promise', d: 10.6, s: 42, say: [[0.8, "Don't worry, Abhishek. You're not a monster.", HOD], [5.0, "You're an opportunity, and I have a very special use for you.", HOD]] },

  { id: 'knot', d: 3.0, s: 1.0 }, { id: 'haul', d: 6.8, s: 5 }, { id: 'scrape', d: 4.2, s: 12.6 }, { id: 'exit', d: 5.6, s: 19 }, { id: 'shut', d: 6.0, s: 33.6 },
  { id: 'hatch', d: 9.8, say: [[1.3, "Ha ha ha... boys, we're not done yet.", HOD], [5.3, "I'll find you in a place you've never been.", HOD]] },
  { id: 'title', d: 6.0, say: [[1, 'HOD returns in Secret Wars', TITLE]] },
]);
const T = (id, u = 0) => CUT.of(id).t + u, TRAP = T('steps'), say = (n) => CUT.lines[n].from;

// When each syllable of a line falls, seconds from its start. Nobody's words are recorded: their rhythm is what you hear, and it moves whoever is speaking.
function beats(text, room, pace) {
  const out = []; let t = 0.1;
  for (const w of text.match(/[\w']+|[.,?!]+/g) || []) { if (/[.,?!]/.test(w)) { t += w[0] === ',' ? 0.13 : 0.32; continue; } const n = max(1, (w.toLowerCase().replace(/e$/, '').match(/[aeiouy]+/g) || []).length); for (let i = 0; i < n; i++) { out.push(t); t += pace; } t += pace * 0.25; }
  const k = min(1, (room - 0.35) / t); return out.map((v) => v * k);
}
for (const l of CUT.lines) {
  l.beats = l.who && l.who !== TITLE && l.who !== VOICE ? beats(l.text, l.to - l.from, l.who === HOD ? 0.2 : l.who === ABHI ? 0.7 : 0.15) : [];
  l.stress = l.beats.reduce((s, b) => (b - (s.at(-1) ?? -1) >= 0.5 ? [...s, b] : s), []);          // a body moves on the words that matter: on every syllable it would only tremble
}

// --- the soldiers ------------------------------------------------------------------------------------------------
// Where a hand can be, on somebody's own body: p is out to the side, up and ahead. at: point at something. on: touch it.
const HANDS = {
  down: { p: [0.27, 0.95, 0.04], pole: [0.4, -0.2, -1] }, hip: { p: [0.215, 1.03, 0.05], pole: [1, 0, -0.5] }, open: { p: [0.4, 1.14, 0.36], pole: [0.8, -1, -0.3], r: [0.3, 0, 0.5] }, wide: { p: [0.56, 1.3, 0.2], pole: [0.5, -1, -0.4], r: [0.3, 0, 0.5] },
  chest: { p: [0.02, 1.29, 0.25], pole: [1, -0.8, 0] }, head: { p: [0.12, 1.77, 0.1], pole: [1, 0.2, -0.1] }, fold: { p: [-0.07, 1.19, 0.27], pole: [1, -0.6, 0.2] }, under: { p: [-0.09, 1.14, 0.24], pole: [1, -0.6, 0.2] }, up: { p: [0.27, 1.99, 0.08], pole: [0.9, 0.1, -0.2] },
  knee: { p: [0.17, 0.63, 0.24], pole: [1, 0.3, -0.3] }, calm: { p: [0.33, 1.08, 0.4], pole: [0.8, -1, -0.3], r: [-0.4, 0, 0] }, shade: { p: [0.17, 1.76, 0.22], pole: [1, -0.3, 0.2] }, button: { at: BUTTON, pole: [0.6, -1, -0.2] }, lock: { on: V(LOCKED + 0.24, 1.09, -5.98), pole: [0.5, -1, 0] }, press: { on: V(BUTTON.x, BUTTON.y - 0.008, -5.894), pole: [0.7, -1, 0] },
};
// What everybody does, and when: [time, right hand, left hand, how far they bend down]
const ACTS = [
  [[0, 'down', 'down'], [T('open', 4.2), 'knee', 'knee', 1], [say(0) + 0.1, 'wide', 'wide'], [say(0) + 1.5, 'head', 'head'], [say(1) + 0.4, 'down', 'down'], [say(2) + 1, 'hip', 'hip'], [say(6), 'chest', 'hip'], [say(6) + 1.7, 'down', 'down'], [say(8), 'hip', 'down'], [say(10), 'open', 'open'], [say(11) + 0.6, 'fold', 'under'], [T('vote', 2.9), 'up', 'down'], [T('press', 0.1), 'down', 'down'], [T('cold', 1.2), 'under', 'fold']],
  [[0, 'down', 'down'], [T('safe', 0.6), 'hip', 'hip'], [say(1) + 0.1, 'open', 'hip'], [say(1) + 2.1, 'head', 'hip'], [say(2), 'hip', 'hip'], [say(4), 'fold', 'under'], [say(7), 'calm', 'calm'], [say(7) + 2.1, 'open', 'down'], [say(8), 'down', 'down'], [say(11), 'hip', 'hip'], [say(13), 'open', 'open'], [T('vote', 0.6), 'up', 'down'], [T('press', 0), 'down', 'down'], [say(17) - 0.1, 'calm', 'down'], [T('cold', 1.6), 'down', 'down']],
  [[0, 'down', 'down'], [T('safe', 0.3), 'knee', 'knee', 0.8], [say(1), 'down', 'down'], [say(2) + 0.1, 'open', 'down'], [say(2) + 2.0, 'shade', 'down'], [say(3) + 0.1, 'open', 'open'], [say(3) + 2.3, 'chest', 'open'], [say(3) + 4.4, 'down', 'down'], [say(5), 'fold', 'under'], [say(8) - 0.2, 'button', 'down'], [say(9) + 0.4, 'down', 'down'], [say(11), 'hip', 'down'], [say(14) - 0.1, 'up', 'down'], [T('press', 0.3), 'down', 'down'], [T('home', 1.6), 'shade', 'down'], [say(16) - 0.55, 'open', 'down'], [say(17), 'down', 'down'], [T('cold', 1.0), 'fold', 'under']],
  [[0, 'down', 'down'], [T('safe', 1.2), 'hip', 'down'], [say(2) + 1.5, 'down', 'down'], [say(4), 'open', 'open'], [say(5) + 0.2, 'chest', 'chest'], [say(6) + 0.8, 'down', 'down'], [say(9), 'open', 'down'], [say(9) + 1.5, 'down', 'down'], [say(11), 'open', 'open'], [say(12) + 0.4, 'down', 'lock'], [say(12) + 2.5, 'button', 'down'], [say(12) + 4.6, 'open', 'open'], [say(13), 'down', 'down'], [T('vote', 0.1), 'up', 'down'], [T('vote', 4.0), 'down', 'down'], [T('press', 0.35), 'press', 'down'], [T('press', 2.5), 'down', 'down'], [T('cold', 2.0), 'fold', 'under']],
];
const PLACED = T('last', 1.75), PRESSED = T('press', 1.5), OPENS = T('open', 0.35), RUSH = [1.3, 2.15, 1.75, 2.6].map((u) => T('open', u)), MARK = [[-1.0, -2.75, -0.99], [-0.8, -4.3, -2.47], [0.95, -2.75, 0.97], [1.4, -4.15, 2.1]];
const COME = [
  [[0, 0.5, 5.0, 0, 0.03, -1.2], [T('gather', 3.4), 0.62, 1.04, 0, 0, 0], [T('last', 2.1), 0.62, 1.04, 0, 0, 0], [T('glow', 0.9), 0.98, 2.35, 0.24, 0, 0]], [[0, -1.6, 1.95, -0.45, 0, 0]],
  [[0, 1.95, 2.75, 0.5, 0, 0]], [[0, -1.0, 8.6, 0.05, 0.05, -2.1], [T('gather', 3.1), -0.8, 3.35, -0.2, 0, 0]],
].map((l, i) => { const [x, z, yaw] = MARK[i], a = l.at(-1), t = RUSH[i]; return [...l, [t, a[1], a[2], a[3], 0, 0], [t + 0.75 + a[2] * 0.12, a[1] * 0.12, 0.2, a[3] * 0.2, 0, -2.3], [t + 2.15 + a[2] * 0.12 - z * 0.1, x, z, clamp(yaw, -0.7, 0.7), 0, 0], [t + 3.0 + a[2] * 0.12 - z * 0.1, x, z, yaw, 0, 0]]; });
const stay = (l, t) => [t, ...l.at(-1).slice(1, 4), 0, 0], move = (l, t, d, x, z, yaw) => l.push(stay(l, t), [t + d, x, z, yaw, 0, 0]);
move(COME[1], say(7) + 1.4, 1.3, -0.5, -3.85, -0.6); move(COME[1], say(13) - 0.3, 0.9, -0.45, -3.9, -2.5);
move(COME[3], say(9) + 1.5, 2.1, 0.32, -5.52, 0.1); move(COME[3], say(10) - 0.1, 0.9, 0.34, -5.52, 2.7); move(COME[3], say(12) - 0.3, 0.9, 0.3, -5.58, 0.15); move(COME[3], say(12) + 4.5, 0.9, 0.42, -5.5, 2.85); move(COME[3], T('vote', 4.0), 0.9, 0.5, -5.55, -0.35); move(COME[3], T('press', 2.7), 1.2, 0.72, -5.2, 0.35);
move(COME[0], T('vote', 3.9), 1.7, -1.15, -4.2, -0.42); move(COME[1], T('vote', 4.1), 1.2, -0.42, -4.35, -0.1); move(COME[2], T('vote', 4.3), 1.6, 1.3, -4.1, 0.6);
move(COME[2], say(16) - 0.25, 0.7, 1.25, -4.1, 1.35); move(COME[1], say(17) - 0.4, 0.8, -0.38, -4.35, -1.35);
move(COME[0], T('cold', 3.6), 1.2, -1.2, -4.1, -1.9); move(COME[2], T('cold', 3.2), 1.3, 1.35, -4.0, 2.6); move(COME[3], T('cold', 4.0), 1.2, 0.75, -5.15, -0.9);

// --- the trap and the drag, on clocks of their own ------------------------------------------------------------------
const GIVES = 18.1, FALL = 0.77, LIE = { x: 0.02, y: 0.29 - PIT.deep, z: -8.42 };                    // when the ground goes, how long he falls, and where he comes to rest: his feet towards HOD, his head under the near edge
const abhiWay = way([[0, 0, 3, 0, 0, -0.55], [16.4, 0, -6.02, 0, 0, -0.55], [17.2, 0.02, -6.34, 0.05, 0, 0]]), RIM = -8.97, hodWay = way([[25.6, 0.05, -12.5, PI, 0, 1.05], [29.1, 0.02, RIM, PI, 0, 0]]);
const PACE = 0.42, STEP = 1.0, BEHIND = 3.36;       // the drag: metres a second, seconds a step, and how far his feet trail behind HOD's
const hodPulls = (s) => [sin(s * 2.73 + 0.4) * 0.025, -13 - PACE * s + ((PACE * 0.78 * STEP) / (2 * PI)) * sin((2 * PI * s) / STEP), sin(s * 2.73) * 0.05];
const heave = (s) => 0.5 + 0.5 * cos((2 * PI * s) / STEP);
// His feet: short, flat steps, each put down under him just as he throws his weight forward for the next.
const shuffle = {
  root: (s) => { const [x, z, yaw] = hodPulls(s); return { x, z, yaw }; },
  foot(i, s, r) {
    const q = s / STEP, n = 2 * floor((floor(q) - i) / 2) + i, k = clamp((q - n) / 0.46, 0, 1), put = (m) => hodPulls((m + 1.12) * STEP)[1], z = lerp(put(n - 2), put(n), E(0, 1, k)), a = r.z - z, h = E(0.12, 0.4, -a) * 0.5;
    return { x: (i ? -1 : 1) * (0.125 + 0.02 * sin(n * 2.1)), y: sin(k * PI) * 0.035 + sin(h) * 0.13, z, yaw: (i ? 1 : -1) * 0.06, pitch: -h + 0.14 * E(0.5, 0.95, k) * (1 - E(0.97, 1, k)), a, k: k < 1 ? k : -1 };
  },
};

const at = V(), to = V(), W = V();

export class Finale extends Film {
  cut = CUT;
  static async load(view, { calm = false, tell = () => {}, wanted = () => true } = {}) {
    const f = new Finale(), breath = () => new Promise((r) => setTimeout(r)), step = async (text, go) => { if (!wanted()) return null; tell(text); await breath(); return wanted() ? go() : null; };
    f.view = view; f.calm = calm; f.cam = new THREE.PerspectiveCamera(35, 1, 0.04, 160); await document.fonts.load('900 100px "Sofia Sans Extra Condensed"').catch(() => {});
    f.team = await step('Calling the soldiers', () => [0, 1, 2, 3].map((i) => new Trooper(i)));
    f.hod = await step('Waking HOD', () => Hod.load()); if (f.hod) f.hod.spec.soft = 0.09;
    f.dead = await step('Waking Abhishek', () => new Ghoul());
    f.gate = await step('Placing the last grout', () => new Threshold());
    f.alley = await step('Digging the pit', () => new Alley(f.trail()));
    await step('Rolling', () => f.prepare()); if (!wanted()) return null;
    await f.warm(wanted); return wanted() ? f : null;
  }
  trail() { return Array.from({ length: 58 }, (_, i) => { const z = 13 - i * 0.62, s = i % 2 ? -1 : 1; return { x: 0.11 * s + sin(i * 1.7) * 0.02, z, yaw: -0.16 * s, left: s < 0 }; }).filter((p) => p.z > -23.5); }

  prepare() {
    const { team, hod, dead, alley: A } = this;
    this.tracks = team.map((b, i) => new Track(way(COME[i]), T('steps') + 1, { ...b.spec, lift: 0.1 }));
    this.walk = { dead: new Track(abhiWay, 20, { ...dead.spec, lift: 0.05 }), hod: new Track((s) => hodWay(s + 25), 7, { ...hod.spec, eager: true }) };
    // The body only moves when the rope has pulled hard enough, and then it slides a little too far.
    const H = 1 / 240, K = 95, STUCK = 8.5, RUB = 4.2; let z = hodPulls(0)[1] + BEHIND, v = 0; this.slide = []; for (let i = 0; i < 42 * 240; i++) { const pull = K * max(0, z - hodPulls(i * H)[1] - BEHIND + 0.05); v = v < 0.004 && pull < STUCK ? 0 : max(0, v + (pull - RUB - v * 4) * H); z -= v * H; if (i % 4 === 0) this.slide.push([z, v, pull]); }
    this.rope = new Rope(); this.tail = new Rope(30, 0.0135, 6); this.cuffs = binding(this.rope.mesh.material); this.lantern = new Lantern(); A.scene.add(this.rope.mesh, this.tail.mesh, this.cuffs, this.lantern.group);
    this.looks = this.eyes();
  }

  // Everybody looks at whoever is speaking, unless there is something better to look at. [from, to, who, at what]
  eyes() {
    const door = V(LOCKED, 1.3, -6.2), roof = V(0.1, 2.9, -3.4), floor = (i) => () => { const r = this.tracks[i].root(this.t); return V(r.x - sin(r.yaw) * 0.7, 0, r.z - cos(r.yaw) * 0.7); }, sacks = V(0.4, 0.35, 0.44), gate = (y) => V(0, y, 0), all = [0, 1, 2, 3];
    return [[0, T('glow'), [0], V(0.62, 0.2, 0.44)], [0, T('glow'), [1, 2, 3], sacks], [T('glow'), T('glow', 2.4), all, sacks], [T('glow', 2.4), T('race', 2), all, gate(1.2)], [T('race', 2), T('open', 1.2), all, gate(2.3)], [T('open', 1.2), T('safe', 0.2), all, V(0, 1.4, -6)],
      [T('open', 4.2), say(0), [0], floor(0)], [T('safe', 0.3), say(0) + 1, [2], floor(2)], [say(0) + 1.4, say(1), [0], roof], [say(1) + 1.8, say(2) - 0.6, [1], floor(1)], [say(3) + 0.2, say(3) + 1.7, [2], floor(2)], [say(5) + 0.3, say(5) + 2.2, [3], floor(3)], [say(7) + 1.9, say(8) - 0.3, all, V(-1.5, 1.6, -6)], [say(8) - 0.5, say(9) + 0.3, all, BUTTON], [say(9) + 1.2, say(9) + 3.6, [3], BUTTON],
      [say(12) - 0.1, say(12) + 2.2, [3], V(LOCKED + 0.2, 1.1, -6.1)], [say(12) + 2.2, say(12) + 3.9, all, BUTTON], [say(13) + 0.3, T('vote', 0.4), [1], V(0.4, 1.5, -2.7)], [T('press', 0), T('press', 1.8), all, BUTTON], [T('press', 1.8), T('home', 5.2), all, door], [T('home', 5.2), say(16), all, roof], [T('flicker', 4.6), T('cold', 0.6), all, roof], [T('cold', 0.6), T('cold', 3.4), all, null],
      [T('cold', 3.4), T('cold', 5), [0], V(-3, 1.4, -3)], [T('cold', 3.4), T('cold', 5), [2], V(2.9, 1.5, -1.5)], [T('cold', 3.4), T('cold', 9), [3], V(-1, 1.6, -3)], [T('cold', 3.4), T('cold', 9), [1], V(0, 2.9, -2)], [T('cold', 5), T('cold', 9), [0], V(0, 1.5, 0)], [T('cold', 5), T('cold', 9), [2], V(-2.9, 1.5, -2)]]
      .map(([a, b, who, what]) => [a, b, who, what === null ? 'floor' : what]).reverse();
  }
  target(i, t, out) {
    for (const [a, b, who, what] of this.looks) if (t >= a && t < b && who.includes(i)) { if (what === 'floor') { const r = this.tracks[i].root(t); return out.set(r.x - sin(r.yaw) * 0.6, 0, r.z - cos(r.yaw) * 0.6); } return out.copy(typeof what === 'function' ? what() : what); }
    const talk = CUT.lines.filter((l) => l.who?.i !== undefined && l.from <= t), now = talk.at(-1); let j = now ? now.who.i : -1; if (j === i) j = talk.findLast((l) => l.who.i !== i)?.who.i ?? (i ? 0 : 2); if (j < 0) return out.set(0, 1.4, -6);
    const r = this.tracks[j].root(t); return out.set(r.x, 1.62, r.z);
  }
  // 0..1, opening and closing with the syllables
  mouth(who, t) { const l = CUT.lines.find((l) => l.who === who && t >= l.from && t < l.to + 0.3); if (!l) return 0; const len = who === ABHI ? 0.75 : who === HOD ? 0.21 : 0.17; let m = 0; l.beats.forEach((b, n) => { const d = (t - l.from - b) / len; if (d > 0 && d < 1) m = max(m, sin(d * PI) * (0.55 + 0.45 * noise(n * 3.1 + 0.4, l.from, 1.5))); }); return m; }
  stress(who, t) { const l = CUT.lines.findLast((l) => l.who === who && t >= l.from); let m = 0; l?.stress.forEach((b, n) => { const d = t - l.from - b; m = max(m, E(-0.1, 0.12, d) * (1 - E(0.14, 0.5, d)) * (0.55 + 0.45 * noise(n * 3.1 + 0.4, l.from, 1.5))); }); return m; }
  speaking(who, t) { let k = 0; for (const l of CUT.lines) if (l.who === who) k = max(k, E(l.from - 0.2, l.from + 0.15, t) * (1 - E(l.from + (l.beats.at(-1) ?? 0) + 0.2, l.from + (l.beats.at(-1) ?? 0) + 0.7, t))); return k; }

  // One of the four at the time t: their feet, their hands, their eyes and their voice.
  player(i, t) {
    const b = this.team[i], tr = this.tracks[i], who = [P1, P2, P3, P4][i], a = tr.path(max(0, t - 0.05)), c = tr.path(t + 0.05), v = hypot(c[0] - a[0], c[1] - a[1]) / 0.1, run = E(1.35, 2.2, v), m = this.stress(who, t), on = this.speaking(who, t);
    const P = stroll(b, tr, t, { arms: lerp(1, 1.7, run), sway: 1.15, lean: 0.03 + 0.17 * run }), l = ACTS[i], n = max(0, l.findLastIndex((q) => q[0] <= t)), now = l[n], was = l[max(0, n - 1)], e = E(now[0], now[0] + 0.55, t), bend = lerp(was[3] || 0, now[3] || 0, e), still = 1 - run;
    P.hip[1] -= 0.2 * bend; P.hip[2] -= 0.17 * bend; P.spine[0] -= 0.5 * bend; P.chest[0] -= 0.28 * bend; P.neck[0] += 0.2 * bend;
    P.hip[0] += wob(t * 0.23, i * 3 + 1) * 0.035 * still; const puff = exp(-max(0, t - T('open', 4.4)) * 0.22) * (t > T('open', 3)) * 0.05 + 0.008; P.chest[0] += sin(t * (puff > 0.02 ? 9 : 1.9) + i) * puff; P.spine[1] += wob(t * 0.31, i * 5 + 2) * 0.07 * still;
    P.hands.forEach((h, j) => {
      const walk = [0.24, 1.13 + abs(h.p[2]) * 0.25, 0.17 + h.p[2] * 1.15], base = blend(h.p, walk, run), old = HANDS[was[1 + j]], cur = HANDS[now[1 + j]], pick = (q) => (q === HANDS.down || !q.p ? base : blend(q.p, base, run)), much = (q) => (q === HANDS.down ? 0.25 : q.p && q !== HANDS.up ? 1 : 0), beat = on * lerp(much(old), much(cur), e);
      const A = pick(old), B = pick(cur), arc = min(0.26, hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) * 0.4) * sin(e * PI); h.p = blend(A, B, e); h.p[2] += arc; h.p[0] += arc * 0.35;          // round the body, not through it
      h.pole = blend(old.pole, cur.pole, e); h.r = blend(old.r || [0, 0, 0], cur.r || [0, 0, 0], e);
      h.p = [h.p[0] + wob(t * 1.1, i * 9 + j) * 0.05 * beat, h.p[1] + (m * 0.05 + wob(t * 1.7, i * 7 + j + 3) * 0.05) * beat - bend * 0.18 * (1 - lerp(old === HANDS.knee ? 1 : 0, cur === HANDS.knee ? 1 : 0, e)), h.p[2] + (m * 0.05 + wob(t * 1.3, i * 5 + j + 6) * 0.05) * beat];
      const tip = (q) => q === HANDS.button || q === HANDS.press; b.point(j, e > 0.35 ? tip(cur) : tip(old));
      for (const [q, k] of [[old, 1 - e], [cur, e]]) if (q.p === undefined && k > 0.001) { const s = j ? -1 : 1, sh = V(P.x + cos(P.yaw) * 0.19 * s, 1.41, P.z - sin(P.yaw) * 0.19 * s); h.w = q.on ? q.on.clone() : sh.clone().add(to.copy(q.at).sub(sh).setLength(0.5)); h.k = k; if (q === HANDS.lock) h.w.x += this.rattle(t); if (q === HANDS.press) h.w.z += 0.055 * (1 - E(PRESSED - 0.2, PRESSED - 0.06, t)) - 0.02 * this.sunk(t);
        if (tip(q)) h.aim = { thumb: V(0, 1, 0), fingers: q.on ? V(0, 0, -1) : to.copy(q.at).sub(sh).clone(), k }; }
    });
    // The head turns to what it looks at a moment after the eyes would, and nobody turns at quite the same time.
    const sum = V(), here = V(P.x, 1.62 - 0.3 * bend, P.z); for (let k = 0; k < 7; k++) sum.add(this.target(i, max(0, t - 0.06 - i * 0.05 - k * 0.075), at).sub(here).normalize());
    const yaw = clamp(wrap(atan2(-sum.x, -sum.z) - P.yaw), -1.35, 1.35) * lerp(1, 0.4, run), tilt = clamp(atan2(sum.y, hypot(sum.x, sum.z)), -0.75, 0.55) + bend * 0.35;
    P.chest[1] += yaw * 0.2; P.neck[1] += yaw * 0.28; P.head[1] += yaw * 0.52 + wob(t * 0.4, i * 11) * 0.05; P.neck[0] += tilt * 0.35; P.head[0] += tilt * 0.6 - m * 0.075 + on * wob(t * 1.4, i + 20) * 0.09; P.head[2] += wob(t * 0.5, i * 13 + 1) * 0.05 + on * wob(t * 0.9, i + 30) * 0.08; P.chest[0] += m * 0.02;
    if (who === P1) this.carries(P, t); if (who === P1 && t > say(6) - 0.2 && t < say(7)) P.head[1] += sin((t - say(6)) * 9) * 0.16 * E(say(6), say(6) + 0.3, t) * (1 - E(say(6) + 1.5, say(6) + 2.1, t));
    if (t > T('home') && t < T('cold')) P.chest[0] += 0.05 * E(T('home', 0.4), T('home', 2), t);
    b.pose(P); return P;
  }
  sunk(t) { return E(PRESSED - 0.06, PRESSED + 0.02, t) * (1 - 0.35 * E(PRESSED + 0.7, PRESSED + 0.9, t)); }          // how far down the button is
  rattle(t) { const u = t - say(12) - 0.95; return u > 0 && u < 1.1 ? sin(u * 34) * 0.018 * sin((u / 1.1) * PI) : 0; }
  // The first of them has the last sack in their arms, and sets it down in the place left for it.
  carries(P, t) {
    const m = this.gate.sacks[5], q = SACKS[5], down = E(T('last', 0.3), PLACED, t), let_go = E(PLACED + 0.1, PLACED + 0.7, t), hold = 1 - let_go; if (t > PLACED) { m.position.set(q.x, q.y, q.z); m.rotation.set(0, q.yaw, 0); }
    if (t > PLACED + 0.75) return; const c = down * (1 - E(PLACED + 0.05, PLACED + 0.75, t));
    P.hip[1] -= 0.4 * c; P.hip[2] -= 0.2 * c; P.spine[0] -= 0.62 * c; P.chest[0] -= 0.44 * c; P.head[0] += 0.1 * c;
    const s = V(P.x - sin(P.yaw) * 0.33, 1.06 + P.hip[1] * 0.4, P.z - cos(P.yaw) * 0.33), g = V(q.x, q.y + 0.02, q.z); s.lerp(g, down); s.y += sin(down * PI) * 0.08; if (t <= PLACED) { m.position.copy(s); m.rotation.set(0.16 * (1 - down), lerp(P.yaw, q.yaw - 2 * PI, down) , 0); }
    P.hands.forEach((h, j) => { const o = j ? -1 : 1; h.w = V(s.x + cos(P.yaw) * 0.235 * o, s.y + 0.05, s.z - sin(P.yaw) * 0.235 * o); h.k = hold; h.pole = [0.9, -0.7, -0.5]; });
  }

  // --- the light in the first part, which has a story of its own ---------------------------------------------------------
  flicker(t) {                                            // the warm light failing. Never more than twice a second
    const u = t - T('home', 5.1); if (u < 0) return 1; const dips = [[0, 0.5], [0.7, 0.35], [2.6, 0.75], [4.2, 0.5], [5.1, 0.85], [6.2, 0.6], [7.0, 0.95]]; let k = 1;
    for (const [a, deep] of dips) k *= this.calm ? 1 - 0.45 * deep * E(a, a + 0.7, u) * (1 - E(a + 0.7, a + 1.5, u)) : 1 - deep * E(a, a + 0.06, u) * (1 - E(a + 0.14, a + 0.3, u)); return k;
  }
  warmth(t) { return E(PRESSED + 0.25, T('home', 3.4), t) * this.flicker(t); }
  chill(t) { return E(T('flicker', 1.5), T('cold', 5.2), t); }
  hall(t) {
    const G = this.gate, warm = this.warmth(t), chill = this.chill(t), glows = SACKS.map((_, i) => E(T('glow', 0.25 + i * 0.44), T('glow', 0.75 + i * 0.44), t)), race = T('race', 0.25), upto = 1.08 * E(race - 0.6, race + 2.5, t) ** 1.25, inside = E(T('open', 1), T('open', 3), t), away = 1 - E(T('safe', 0.8), T('safe', 1.6), t), pulse = (i) => 0.82 + 0.18 * sin(t * 2.6 + i * 1.9);
    G.sky.position.copy(this.cam.position); G.sacks.forEach((m, i) => { m.material.emissiveIntensity = glows[i] * 0.85 * pulse(i); G.glows[i].material.opacity = glows[i] * 0.4 * pulse(i) * away; });
    G.traces.forEach((q) => { q.u.upto.value = upto; q.u.k.value = (1.3 + 0.35 * sin(t * 4)) * away * (upto > 0 ? 1 : 0); });
    G.kit.lamps.forEach((m, i) => m.color.setRGB(...((i < 5 || t > PLACED + 0.25) ? [0.35, 2.4, 0.7] : [1.5, 0.14, 0.08]))); const ready = t > T('race', 2.7); G.kit.beacon.color.set(ready ? 0x35d070 : 0xff3a22); G.kit.beacon.opacity = 0.42;
    const open = E(OPENS, OPENS + 2.1, t) * (1 - E(T('safe', 0.35), T('safe', 1.45), t) ** 1.6); G.doors(open); const seam = E(T('race', 1.7), T('race', 2.9), t) * (1 - E(OPENS, OPENS + 0.9, t)); G.seam.material.opacity = seam * 0.55; G.seam.material.color.setHSL((t * 0.11) % 1, 0.45, 0.72);
    // Each side of the gate is lit by the sacks on it, taking turns.
    const mix = (l, side) => { let r = 0, g = 0, b = 0, k = 0; SACKS.forEach((q, i) => { if (i % 2 !== side) return; const w = glows[i] * (0.45 + 0.55 * sin(t * 1.7 + i * 2.1) ** 2), c = COL[i]; r += c.r * w; g += c.g * w; b += c.b * w; k += w; }); if (k) l.color.setRGB(r / k, g / k, b / k); l.intensity = (min(1.4, k) * 1.5 + 2.2 * E(0.05, 0.9, upto)) * away; const h = E(0, 1, upto); l.position.set((side ? 1 : -1) * lerp(0.85, 0.42, h), lerp(0.42, 1.7, h), 0.95); }; mix(G.left, 0); mix(G.right, 1);
    const tube = this.calm ? E(T('open', 2.2), T('open', 3.2), t) : E(T('open', 2.3), T('open', 2.36), t) * (1 - 0.8 * E(T('open', 2.5), T('open', 2.56), t) * (1 - E(T('open', 3.0), T('open', 3.06), t))), lit = tube * (this.calm ? 1 : 0.985 + 0.015 * sin(t * 31)) * (1 - 0.72 * E(PRESSED, PRESSED + 1.4, t)); G.tube.color.setRGB(1.9 * lit, 2.05 * lit, 1.5 * lit); G.tubeGlow.material.opacity = 0.5 * lit;
    aimed(G.ceiling, 0.1, 2.74, -3.45, 0.1, 0, -3.5, 24 * lit); G.fill.position.set(-0.6, 2.1, -2.2); G.fill.intensity = 2.4 * lit + 3.4 * warm * (1 - chill * 0.8); G.fill.color.setRGB(1, lerp(0.92, 0.66, warm), lerp(0.78, 0.36, warm));
    const w = warm * (1 - 0.86 * chill), hue = (o, i) => o.setRGB(lerp(1, 0.45, chill) * i, lerp(0.68, 0.66, chill) * i, lerp(0.32, 0.95, chill) * i); hue(G.crack.color, 6 * warm); hue(G.blaze.material.color, 1); G.blaze.material.opacity = 0.95 * w; G.blaze.scale.setScalar(4.2 + 2.6 * w); hue(G.warm.color, 1); aimed(G.warm, LOCKED, 1.35, -6.05, LOCKED + 0.1, 0.75, -2, 60 * w);
    G.hemi.intensity = lerp(lerp(0.4, 0.26 + 0.4 * lit, inside), 1.0, w) + 0.3 * chill; const pale = lit * inside; G.hemi.color.setRGB(lerp(0.2 + 0.3 * pale, 1, w), lerp(0.28 + 0.24 * pale, 0.7, w), lerp(0.4 + 0.04 * pale, 0.36, w)); G.hemi.groundColor.setRGB(lerp(0.05 + 0.1 * pale, 0.42, w), lerp(0.045 + 0.1 * pale, 0.24, w), lerp(0.035 + 0.07 * pale, 0.1, w)); G.moon.intensity = 0.42 * (1 - inside * 0.8); aimed(G.court, -2.6, 5.4, 6.4, 0.2, 0.4, 0.6, 46 * (1 - inside)); G.glare.intensity = 0; near(G.glare, 2.5); G.glare.color.set(0xbcd4ff); G.hazeU.k.value = 0; G.hazeU.t.value = t;
    const down = this.sunk(t); G.cap.position.z = 0.106 - 0.02 * down; G.red.emissiveIntensity = (t > PRESSED ? 2.4 : 0.55 + 0.45 * sin(t * 2.4)) * (1 - 0.7 * chill); G.bead.position.set(BUTTON.x, BUTTON.y + 0.02, -5.85); G.bead.intensity = 0.3 * G.red.emissiveIntensity * inside;
    G.lock.rotation.z = this.rattle(t) * 16; G.bolt.position.x = this.rattle(t) * 0.5; G.fog.density = lerp(0.05, 0.03, inside) + 0.07 * chill; G.fog.color.setRGB(lerp(0.012, 0.09, w) + 0.02 * chill, lerp(0.02, 0.055, w) + 0.045 * chill, lerp(0.04, 0.02, w) + 0.075 * chill);
    G.dust.points.position.set(0, 0, 0); G.grit.visible = t < T('open', 2); G.ice.cold.value = E(T('flicker', 2), T('cold', 6), t); this.tracks.forEach((q, i) => { const r = q.root(t); G.ice.boots.value[i].set(r.x, r.z, 0); });
    for (const m of G.mist) { const q = m.userData; m.position.x = q.x + sin(t * q.v + q.a) * 0.5; m.material.opacity = 0.16 * E(T('flicker', 2.5), T('cold', 4), t); }
    this.view.u.bright.value = 1.1 + 0.3 * w; this.view.u.fear.value = 0.1 + 0.25 * chill; this.view.u.dark.value = lerp(0.5, 0.15, w);
  }
  // For people who asked for less movement: instead of a long move, one still frame, a slow dim, and another. [which frame, how bright]
  hop(u, when) { return [u < when ? 0 : 1, 1 - E(when - 0.45, when - 0.05, u) * (1 - E(when + 0.05, when + 0.55, u))]; }
  shakes(u) { this.gate.dust.set(u, innerHeight / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 0.5); }
  // A soft light on whoever is talking, from beside the camera
  lit(x, y, z, tx, ty, tz, power = 10) { const l = this.gate.glare; near(l, 0.3); l.color.set(0xffefd6); aimed(l, x, y, z, tx, ty, tz, power); }
  room(...who) { this.cast(this.gate.scene, ...who.map((i) => this.team[i])); return who.map((i) => this.player(i, this.t)); }
  all() { return this.room(0, 1, 2, 3); }

  // --- the trap --------------------------------------------------------------------------------------------------------
  falls(s) {
    const { dead } = this, P = this.shamble(this.walk.dead, min(s, 17.6)), f = s - GIVES, fright = E(17.0, 17.4, s), k = clamp(f / FALL, 0, 1);
    dead.open = 1; dead.b.head.scale.setScalar(1); P.jaw -= 0.2; P.head[0] -= 0.5 * E(16.7, 17.2, s) * (1 - E(0, 0.2, f)); P.spine[0] -= 0.12 * fright; P.hands.forEach((h) => { h.p = blend(h.p, [0.62, 1.12, 0.22], fright); }); if (f <= 0) { dead.pose(P); return P; }
    const e = E(0, 1, k), bump = f > FALL ? exp(-(f - FALL) * 8) * abs(sin((f - FALL) * 15)) * 0.07 : 0; P.x = lerp(P.x, LIE.x, e); P.z = lerp(P.z, LIE.z, k ** 1.4); P.y = max(LIE.y, -4.9 * f * f) + bump; P.yaw = lerp(P.yaw, 0, e); P.tip = 1.52 * E(0.12, 1, k);
    P.feet.forEach((q, i) => { q.free = E(0.02, 0.2, f); q.p = blend([0.2, 0.3 + 0.2 * i, 0.32 - i * 0.3], [0.24 + i * 0.06, 0.1, -0.02 + i * 0.12], E(0.5, 1, k)); q.pole = [0.5, 0, 1]; q.flop = 0.1; q.turn = 0.7; });
    P.hands.forEach((h, i) => { h.p = blend(blend(h.p, [0.52 - i * 0.1, 1.86 - i * 0.16, 0.12 + i * 0.2], E(0, 0.34 + i * 0.06, f)), i ? [0.78, 1.16, -0.06] : [0.66, 1.36, -0.05], E(0.55, 1, k)); h.pole = blend(h.pole, [0.9, 0, -0.5], E(0, 0.2, f)); }); P.head = [lerp(0.3, 0.12, e), 0.16 * e, 0.12 * e]; P.jaw = lerp(0.4, -0.12, E(0.6, 1, k)); P.spine[0] = lerp(-0.12, 0.06, e); dead.pose(P); return P;
  }
  // Hod walks up to the edge with his light, and looks down.
  hodLooks(s) {
    const { hod } = this, P = stroll(hod, this.walk.hod, s - 25, { arms: 0.5, sway: 0.8, lean: 0.03 }), n = E(29, 30.4, s); hod.grip(0, 0.5, 0.35); hod.grip(1, 1.0, 0.7); hod.speak = 0;
    P.spine[0] -= 0.2 * n; P.chest[0] -= 0.17 * n; P.neck[0] -= 0.17 * n; P.head[0] -= 0.36 * n; P.head[2] += 0.13 * E(30.2, 31.4, s); P.hands[1].p = [0.3, lerp(1.0, 1.13, n), 0.36]; P.hands[1].pole = [0.8, -1, -0.2]; hod.smile = 1.35 * E(29.5, 30.6, s); hod.pose(P); this.carry(1); return P;
  }
  carry(hand, power = 1) { const l = this.lantern; l.group.visible = true; this.hod.palm[hand].getWorldPosition(l.group.position); l.group.position.y -= 0.015; l.group.rotation.set(0, 0.4, sin(this.t * 1.9) * 0.05); l.power = power * (this.calm ? 1 : 0.94 + 0.06 * wob(this.t * 4, 77)); return l.group.position; }
  dim(o = {}) {                                           // the alley at night, and nothing else yet
    const A = this.alley, d = { hemi: 0.42, moon: 0.62, fog: 0.05, z: -6, ...o }; A.sky.position.copy(this.cam.position); A.hemi.intensity = d.hemi; A.moon.intensity = d.moon; A.prints.mesh.visible = true; A.moon.position.set(3.5, 10, d.z + 3); A.moon.target.position.set(0, 0, d.z); A.fog.density = d.fog; for (const l of [A.beyond, A.torch, A.key, A.side, A.chem]) l.intensity = 0; A.beyond.angle = 0.5; A.beyond.penumbra = 0.6; A.key.color.set(0xffb873); A.side.color.set(0x9fc0f0);
    A.outU.k.value = 0; A.words.visible = false; A.smear.visible = false; A.lid.u.power.value = A.prints.u.power.value = 0.9; this.lantern.group.visible = this.rope.mesh.visible = this.tail.mesh.visible = this.cuffs.visible = false; A.door(1); A.hatch(0); A.dust.points.visible = A.motes.points.visible = false; this.hod.speak = 0; const u = this.view.u; u.fear.value = 0.16; u.dark.value = 0.6; u.bright.value = 1.3;
  }
  prowl(s) { this.cast(this.alley.scene, this.dead); this.dim({ z: this.walk.dead.root(s).z }); return this.falls(s); }
  floats(s) { const A = this.alley, px = innerHeight / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 0.5; A.dust.points.visible = s > GIVES && s < GIVES + 6; A.dust.set(s - GIVES, px); A.motes.points.visible = s > GIVES + 1; A.motes.set(this.t % 30, px); }

  // --- the drag ----------------------------------------------------------------------------------------------------------
  // HOD bent double like an old woman, the rope over his shoulder, and what is on the other end of it.
  drags(s) {
    const { hod, dead, alley: A } = this, pull = heave(s), at60 = clamp(s * 60, 0, this.slide.length - 2), [z, v, drawn] = blend(this.slide[floor(at60)], this.slide[floor(at60) + 1], at60 % 1), jerk = E(0.05, 0.7, v), H = stroll(hod, shuffle, s, { arms: 0, sway: 1.7, lean: 0 }), side = sin((PI * s) / STEP);
    H.hip[1] -= 0.085 + 0.03 * pull; H.hip[2] -= 0.1; H.hipR[0] -= 0.2; H.spine[0] -= 0.6 + 0.1 * pull; H.chest[0] -= 0.54 + 0.1 * pull; H.neck[0] += 0.34; H.head[0] += 0.5 - 0.12 * pull; H.head[2] += side * 0.07; H.chest[2] += side * 0.05; H.head[1] += 0.06;
    H.hands[0].p = [0.13, 0.98 - 0.05 * pull, 0.6 + 0.03 * pull]; H.hands[1].p = [-0.07, 0.87 - 0.05 * pull, 0.62 + 0.03 * pull]; H.hands.forEach((h, i) => { h.pole = [0.8, -0.9, -0.1]; h.aim = { thumb: V(0.05, 0.62, 0.78), fingers: V(i ? 0.9 : -0.9, 0.1, -0.3), k: 1 }; }); hod.grip(0, 1.12, 0.8); hod.grip(1, 1.12, 0.8); hod.smile = 0.55; hod.pose(H);
    // The body: on its back, arms pulled out over its head, everything else hanging behind.
    const B = blank(); dead.open = 0.1; dead.b.head.scale.setScalar(1); Object.assign(B, { x: H.x * 0.5 + sin(s * 0.7) * 0.03, z, yaw: PI + sin(s * 1.37) * 0.035, tip: 1.53, y: 0.2 }); const loll = sin(s * 2.73 + 0.8) * 0.2; B.head = [0.34 - 0.1 * jerk, loll * 0.6 + wob(s * 0.7, 81) * 0.2, loll]; B.neck = [0.1, 0, loll * 0.4]; B.jaw = -0.05 + 0.05 * jerk; B.chest = [0.1 * jerk, 0, -loll * 0.12]; B.spine = [0.05, 0, loll * 0.14]; B.hipR = [0, 0, loll * 0.2];
    B.feet.forEach((q, i) => { q.free = 1; q.p = [0.2 + i * 0.1 + sin(s * 2.73 + i) * 0.015, 0.08 + i * 0.05, -0.07]; q.pole = [0.6, 0, 1]; q.flop = 0.15 + 0.08 * jerk; q.turn = 0.85; }); const up = 0.3 + 0.07 * pull + 0.05 * jerk;
    dead.pose(B); const mid = dead.group.localToWorld(V(0, 1.9, 0)); mid.y = up; mid.x *= 0.8; B.hands.forEach((h, i) => { h.w = V(mid.x + (i ? 0.052 : -0.052), up, mid.z); h.k = 1; h.pole = [1, 0.1, 0.2]; h.r = [0.1, 0, 0]; }); dead.pose(B);
    const wrist = dead.b.handR.getWorldPosition(V()).add(dead.b.handL.getWorldPosition(W)).multiplyScalar(0.5), fore = dead.b.foreR.getWorldPosition(V()).add(dead.b.foreL.getWorldPosition(W)).multiplyScalar(0.5);
    const show = [this.rope.mesh, this.tail.mesh, this.cuffs]; show.forEach((m) => { m.visible = true; }); this.cuffs.position.copy(wrist); this.cuffs.lookAt(fore); this.cuffs.scale.set(1.15, 1, 1);
    const [a, b] = hod.palm.map((p) => p.getWorldPosition(V())), shoulder = hod.at('armR', V(), -0.035, 0.085, 0.0), back = hod.at('chest', V(), 0.13, 0.07, 0.155), knot = wrist.clone().add(V(0, 0.02, -0.09)); this.rope.lay([b, a, shoulder, back, ...hang(back, knot, back.distanceTo(knot) + 0.001 + 0.05 * (1 - clamp((drawn - 2.5) / 6, 0, 1)), 9).slice(1), wrist]);          // it hangs until he has pulled hard enough, then it snaps straight and the body comes
    const end = b.clone().add(V(0.04, -0.5 + 0.02 * pull, 0.05 - 0.05 * jerk)); this.tail.lay([b, b.clone().add(V(-0.02, -0.1, -0.05)), b.clone().add(V(0.0, -0.3, 0.02)), end]);
    A.smear.visible = true; A.smearU.upto.value = z - 0.5; this.grip = { a, b, wrist, z, v, jerk, pull, H, far: back.distanceTo(knot) }; return this.grip;
  }

  // --- drawing it ----------------------------------------------------------------------------------------------------------
  pose(t) {
    t = this.t = clamp(t, 0, CUT.length + 900); const c = this.shotNow = CUT.at(t), u = t - c.t, s = this.s = (c.s ?? 0) + u * c.rate, U = this.view.u, L = CUT.length;
    U.hurt.value = U.reveal.value = U.day.value = U.dead.value = 0; U.grain.value = 0.05; U.time.value = t; this.kill = 1; this.set = t < TRAP ? this.gate : this.alley; if (this.set === this.gate) this.hall(t);
    this.shotK = u / c.d; PLAY[c.id](this, u, s, this.shotK); U.bright.value *= this.kill * E(0, 1.4, t) * (1 - 0.35 * E(L - 0.2, L + 1.6, t)) * (this.gain ?? 1); return c;
  }
  draw(dt) { this.view.resize(); this.view.renderFilm(dt, this.set.scene, this.cam); }
  cast(scene, ...who) { for (const b of [...this.team, this.hod, this.dead]) { const on = who.includes(b); b.show(on); if (on && b.group.parent !== scene) scene.add(b.group); } }
  async warm(wanted) {
    const r = this.view.renderer, wait = (ms) => new Promise((go) => setTimeout(go, ms)); r.setRenderTarget(this.view.rt); this.cast(this.gate.scene, ...this.team); r.compile(this.gate.scene, this.cam); this.cast(this.alley.scene, this.hod, this.dead); r.compile(this.alley.scene, this.cam); r.setRenderTarget(null);
    while (wanted() && r.info.programs.some((p) => !p.isReady())) await wait(40);
    for (const s of CUT.shots) { if (!wanted()) return; this.pose(s.t + s.d * 0.5); this.draw(0); await wait(0); }
  }
  sounds() { return cues(this); }
  beddings() {
    const t = this.at, id = this.shotNow.id, dark = this.kill, first = this.set === this.gate, over = 1 - 0.6 * E(CUT.length, CUT.length + 3, t), dragged = ['knot', 'haul', 'scrape', 'exit', 'shut'].includes(id), inside = first ? E(T('open', 3), T('safe', 1.6), t) : 0;
    const lamp = first ? clamp(this.gate.tube.color.r / 1.9, 0, 1) : 0, far = { knot: 0.9, haul: 0.7, scrape: 1, exit: 0.45, shut: 0.55 * (1 - E(4.6, 5.3, t - this.shotNow.t)) }[id] || 0;
    return {
      wind: first ? 0.15 * (1 - inside) + 0.05 * this.chill(t) : id === 'hatch' ? 0.05 : 0.11 * over, hum: 0.09 * lamp * inside, warmth: first ? 0.17 * this.warmth(t) * (1 - 0.8 * this.chill(t)) : 0, scrape: dragged ? 0.5 * min(1, this.grip.v / 0.7) * far : 0,
      drone: first ? 0.05 + 0.24 * this.chill(t) : 0.13 * over + (id === 'revenge' ? 0.16 * this.shotK * dark : id === 'hatch' ? 0.08 : 0),
    };
  }
  dispose() { this.stop(); this.wipe(this.gate.scene, this.alley.scene); for (const k of [this.gate.kit, this.alley.kit]) for (const o of k.trash) o.dispose(); }
}
const COL = GLOW.map((c) => new THREE.Color(c));

// --- what is heard, and when -------------------------------------------------------------------------------------------------
function cues(f) {
  const l = [], add = (t, name, vol, rate = 1, verb = 0) => l.push({ t, name, vol, rate, verb }), on = (id, u) => T(id, u), when = (id, s) => { const c = CUT.of(id); return c.t + (s - c.s) / c.rate; }, during = (ids) => ids.map((id) => CUT.of(id));
  // Voices: one muffled syllable at a time, falling a little at the end of the line.
  const tone = [1, 0.86, 1.15, 1.32]; for (const q of CUT.lines) q.beats.forEach((b, n) => { const end = n / max(1, q.beats.length - 1), lift = 1 + 0.07 * sin(n * 2.3 + q.from) - 0.09 * end * end + (/\?$/.test(q.text) ? 0.2 * E(0.75, 1, end) : 0); if (q.who === HOD) { if (q.text.startsWith('Ha') && n < 3) return; add(q.from + b, 'hodsyl', 0.24, 0.98 * lift, 0.35); } else if (q.who !== ABHI) add(q.from + b, 'syl', 0.36, tone[q.who.i] * lift, 0.16); });
  // Boots, each time one is really put down.
  for (const c of during(['gather', 'last', 'glow', 'open', 'safe', 'focus', 'reason', 'locked', 'vote', 'press', 'cold'])) f.tracks.forEach((k) => { for (const s of k.steps.flat()) if (s.t1 > c.t && s.t1 < c.t + c.d) { const far = hypot(s.to.x - s.from.x, s.to.z - s.from.z); add(s.t1, 'step', (c.id === 'open' ? 0.34 : 0.16) * min(1, 0.4 + far), 0.95, c.id === 'gather' ? 0.12 : 0.24); } });
  add(PLACED, 'thud', 0.55, 1.35, 0.15); add(PLACED + 0.02, 'swap', 0.4, 0.7); add(PLACED + 0.25, 'button', 0.25, 1.3); [1, 1.125, 1.25, 1.5, 1.667, 2].forEach((r, i) => add(on('glow', 0.32 + i * 0.44), 'chime', 0.26 + i * 0.03, r, 0.5));
  add(on('race', 0.1), 'charge', 0.42, 1, 0.3); add(on('race', 0.85), 'quake', 0.75, 1, 0.1); add(on('race', 2.75), 'chime', 0.34, 3, 0.6); add(on('race', 2.75), 'hit', 0.55, 1.15, 0.2); add(OPENS, 'gate', 0.75, 0.86, 0.45); add(OPENS + 0.15, 'dawn', 0.16, 1.3, 0.4);
  add(on('open', 2.3), 'zap', 0.35); add(on('open', 3), 'zap', 0.25); add(on('safe', 0.35), 'gate', 0.4, 1.35, 0.3); add(on('safe', 1.45), 'clang', 0.6, 0.62, 0.5); add(on('safe', 1.45), 'thud', 0.7, 0.9, 0.4); for (const u of [0.1, 0.8, 2.5]) add(on('safe', u), 'pant', 0.24, 1.05 + u * 0.05);
  add(say(12) + 0.95, 'rattle', 0.5, 1, 0.3); for (const u of [0.1, 0.6, 1.4, 2.9]) add(on('vote', u + 0.1), 'swap', 0.24, 0.8, 0.1); for (const [u, v] of [[0.25, 0.4], [1.0, 0.55]]) add(on('press', u), 'heart', v); add(PRESSED, 'button', 0.8, 1, 0.3); add(PRESSED + 0.2, 'dawn', 0.3, 1, 0.5);
  add(say(15), 'home', 0.5, 0.94, 1); { let was = 1; for (let t = T('home', 4.8); t < T('cold', 1); t += 1 / 60) { const v = f.flicker(t); if (v < 0.75 && was >= 0.75) add(t, 'zap', f.calm ? 0.1 : 0.3, 0.9, 0.2); was = v; } }
  for (const [u, v] of [[0.3, 0.4], [1.3, 0.46], [2.2, 0.52]]) add(on('cold', u), 'heart', v, 0.85); for (const [u, r] of [[0.9, 2.3], [2.1, 2.7], [3.3, 2.1], [4.4, 2.6], [5.3, 2.2]]) add(on('cold', u), 'crack', 0.12, r, 0.7); add(on('cold', 4.6), 'home', 0.16, 0.78, 1); add(on('cold', 6.7), 'hit', 0.4, 0.75, 0.3);

  // Abhishek, and the floor that is not one.
  for (const c of during(['steps', 'stalk', 'crack'])) for (const s of f.walk.dead.steps.flat()) if (s.t1 > c.s && s.t1 < c.s + c.d) { add(c.t + s.t1 - c.s, 'shuffle', c.id === 'stalk' ? 0.4 : 0.6, 0.72, 0.25); add(c.t + s.t1 - c.s, 'thud', c.id === 'stalk' ? 0.16 : 0.24, 1.5, 0.15); }
  add(on('steps', 0.1), 'hit', 0.42, 0.8, 0.3); add(on('stalk', 0.8), 'groan', 0.3, 0.8, 0.4); add(on('stalk', 3.3), 'groan', 0.26, 0.72, 0.4); add(when('crack', 16.2), 'creak', 0.3, 0.8, 0.2); add(when('crack', 17.02), 'crack', 0.8, 0.85, 0.3); add(when('crack', 17.45), 'groan', 0.16, 1.1, 0.3); add(when('crack', 17.7), 'crack', 0.4, 1.2, 0.3);
  add(when('drop', GIVES), 'crack', 1, 0.7, 0.4); add(when('drop', GIVES), 'collapse', 0.95, 1, 0.45); add(when('drop', GIVES) + 0.12, 'groan', 0.42, 1.35, 0.6); add(when('hole', GIVES + FALL - 0.1), 'thud', 1.1, 0.8, 0.5); add(when('hole', GIVES + FALL - 0.08), 'crunch', 0.6, 0.8, 0.4);
  for (const [u, r] of [[0.5, 1.4], [1.1, 1.9], [2.6, 2.2]]) add(on('bottom', u), 'crack', 0.14, r, 0.5); for (const u of [1.7, 2.9, 4.1]) add(on('bottom', u), 'heart', 0.42, 0.8); add(on('bottom', 2.3), 'groan', 0.24, 0.75, 0.4);
  for (const s of f.walk.hod.steps.flat()) if (s.t1 + 25 > 26 && s.t1 + 25 < 31.6) add(when('above', s.t1 + 25), 'step', 0.2 + 0.1 * (s.t1 - 1), 0.78, 0.9); add(on('above', 3.6), 'creak', 0.12, 1.6, 0.5); add(on('above', 4.3), 'hit', 0.5, 0.85, 0.3);
  add(say(18) + 0.05, 'hodname', 0.5, 0.92, 0.35); for (const [u, v] of [[0.3, 0.6], [1.35, 0.55], [2.5, 0.46], [3.8, 0.34], [5.0, 0.2]]) add(on('revenge', u), 'heart', v, 0.85 - u * 0.05); add(on('revenge', 1.2), 'groan', 0.2, 0.7, 0.5); add(on('revenge', 4.2), 'shuffle', 0.3, 0.6, 0.3);
  add(on('promise', 5.3), 'swap', 0.3, 0.8, 0.2); for (const u of [6.75, 8.7]) { add(on('promise', u), 'swipe', 0.16, 0.7); add(on('promise', u + 0.1), 'creak', 0.42, 1.25, 0.2); }

  // The drag: his boots, the rope taking the strain, and his breath. The scraping itself follows the body.
  for (const c of during(['knot', 'haul', 'scrape', 'exit', 'shut'])) { const v = { knot: 0.5, haul: 0.8, scrape: 0.5, exit: 1, shut: 0.45 }[c.id]; for (let n = Math.ceil(c.s / STEP - 0.5); (n + 0.46) * STEP < c.s + c.d; n++) { const land = c.t + (n + 0.46) * STEP - c.s, tug = c.t + (n + 0.3) * STEP - c.s, shut = c.id === 'shut' && land > c.t + 5.2; if (land > c.t && !shut) add(land, 'step', 0.42 * v, 0.76, 0.3); if (tug > c.t && !shut) { add(tug, 'creak', 0.26 * v, 0.9, 0.2); if (n % 2) add(tug, 'pant', 0.24 * v, 0.72, 0.2); } } }
  add(on('knot', 0.05), 'hit', 0.4, 0.75, 0.3); add(on('shut', 4.0), 'gate', 0.45, 0.95, 0.5); add(on('shut', 5.24), 'thud', 1.1, 0.75, 0.6); add(on('shut', 5.24), 'clang', 0.85, 0.5, 0.7);
  add(on('hatch', 0.78), 'swipe', 0.2, 0.6); add(on('hatch', 0.9), 'clang', 0.5, 1.3, 0.5); add(on('hatch', 1.35), 'laugh', 0.62, 0.92, 0.5); for (const u of [4.2, 5.0]) add(on('hatch', u), 'heart', 0.5); add(on('hatch', 9.12), 'swipe', 0.25, 0.7); add(on('hatch', 9.22), 'clang', 1, 0.85, 0.7); add(on('hatch', 9.22), 'thud', 0.8, 1, 0.5);
  add(on('title', 0.36), 'zap', 0.4); add(on('title', 0.98), 'zap', 0.3); for (const u of [0.95, 1.35, 1.7, 2.15, 2.55, 2.95]) add(on('title', u), 'scratch', 0.32, 0.5, 0.2); add(on('title', 0.95), 'hit', 0.5, 0.9, 0.3); add(on('title', 3.3), 'hit', 0.85, 0.7, 0.5); add(on('title', 3.4), 'laugh', 0.2, 0.7, 1);
  return l.sort((a, b) => a.t - b.t);
}

// --- the shots --------------------------------------------------------------------------------------------------------------
// f: the film. u: seconds into the shot. s: the clock of the trap or the drag. k: how far through the shot, 0..1
const PLAY = {
  gather(f, u, s, k) {
    f.all(); f.look([lerp(2.75, 2.1, k), lerp(2.35, 1.95, k), lerp(7.6, 6.3, k)], [lerp(-0.2, 0, k), lerp(1.05, 1.15, k), 0.4], 38);
  },
  last(f, u, s, k) {
    f.room(0, 1); const G = f.gate; G.left.position.set(1.5, 0.7, 1.5); G.left.color.set(0x9db8e8); G.left.intensity = 0.8; f.look([lerp(-0.1, 0.0, k), lerp(0.62, 0.55, k), lerp(1.62, 1.5, k)], [0.6, 0.36, 0.44], 36, { shake: u > 1.75 ? 0.22 * exp(-(u - 1.75) * 9) : 0 });
  },
  glow(f, u, s, k) { f.all(); if (f.calm) f.look([0, 0.72, 2.75], [0, 0.42, 0.4], 38); else f.look([lerp(-1.05, 0.85, E(0, 1, k)), lerp(0.5, 0.62, k), lerp(1.75, 1.95, k)], [lerp(-0.45, 0.3, E(0, 1, k)), 0.34, 0.4], 38); },
  race(f, u, s, k) {
    f.all(); const G = f.gate, on = E(0.9, 1.6, u); G.shake(f.t, on); f.shakes(u - 0.9); f.look([lerp(0.5, 0.12, k), lerp(1.0, 1.35, k), lerp(5.0, 4.3, k)], [0, lerp(1.2, 1.55, k), 0], 40, { shake: 0.42 * on });
  },
  // From inside: a dark room, a line of light, and then all of them at once.
  open(f, u, s, k) {
    f.all(); const G = f.gate, on = E(0.35, 1.6, u) * (1 - 0.55 * E(3.4, 4.6, u)); f.shakes(u + 3.3); aimed(G.glare, 0, 2.3, 5.6, 0, 0.7, -2, 120 * on); G.hazeU.k.value = 0.85 * on; G.hazeU.c.value.setHSL(0.6 - 0.09 * sin(u), 0.55, 0.72); G.left.position.z = G.right.position.z = 1.4;
    f.look([lerp(-0.45, -0.7, k), lerp(0.75, 1.15, k), lerp(-5.3, -5.75, k)], [lerp(0, 0.2, k), lerp(1.35, 1.2, k), 0], 42, { shake: 0.3 * (1 - E(0.6, 2, u)) });
  },
  safe(f, u, s, k) { f.all(); f.lit(1.6, 2.4, -5.0, -0.7, 1.3, -2.7, 15); f.look([lerp(0.95, 0.75, k), 1.62, lerp(-5.75, -5.5, k)], [lerp(-0.35, -0.5, k), 1.28, -2.6], 40); },
  packs(f, u, s, k) { f.all(); f.lit(0.15, 2.35, -2.3, -0.8, 1.4, -4.3); f.look([lerp(1.05, 0.9, k), 1.6, lerp(-2.05, -2.15, k)], [-0.72, 1.42, -4.3], 31); },
  strange(f, u, s, k) { f.all(); f.lit(-0.3, 2.3, -4.75, 0.95, 1.45, -2.75); f.look([lerp(-0.45, -0.2, E(0, 1, k)), lerp(1.56, 1.6, k), lerp(-4.55, -4.2, E(0, 1, k))], [lerp(0.7, 0.92, k), lerp(1.36, 1.5, k), -2.75], lerp(34, 29, k)); },
  scared(f, u, s, k) { f.all(); f.lit(0.0, 2.3, -2.5, 1.4, 1.45, -4.15); f.look([lerp(-0.35, -0.1, k), 1.56, lerp(-2.7, -2.85, k)], [lerp(1.2, 1.36, k), lerp(1.36, 1.46, k), -4.15], lerp(35, 30, k)); },
  never(f, u, s, k) { f.all(); f.lit(0.55, 2.3, -3.2, -1, 1.45, -2.75); f.look([lerp(0.3, 0.2, k), 1.58, -3.85], [-1.0, lerp(1.44, 1.48, k), -2.75], 32); },
  focus(f, u, s, k) { f.all(); f.lit(0.3, 2.6, -1.2, -0.4, 1.2, -4.1); const e = E(0, 1, k); f.look([lerp(2.7, 1.9, e), lerp(1.75, 1.6, e), lerp(-1.3, -0.9, e)], [lerp(-0.4, -0.2, e), 1.2, lerp(-3.9, -4.4, e)], 44); },
  button(f, u, s, k) { f.all(); f.lit(-0.2, 2.5, -3.1, 0.6, 1.2, -6.1, 10); const [e, seen] = f.calm ? f.hop(u, 1.9) : [E(1.2, 2.7, u), 1]; f.kill = seen; f.look([lerp(0.62, 0.72, e), lerp(1.68, 1.55, e), lerp(-1.75, -2.35, e)], [0.8, lerp(1.4, 1.26, e), -6.2], lerp(36, 17, e)); },
  reason(f, u, s, k) { f.all(); f.lit(1.9, 2.4, -5.4, 0.2, 1.3, -4.2, 14); f.look([lerp(1.5, 1.42, k), lerp(1.34, 1.42, k), lerp(-5.98, -5.9, k)], [lerp(0.75, 0.3, k), lerp(1.36, 1.4, k), -4.5], 46); },
  sure(f, u, s, k) { f.all(); f.lit(0.5, 2.3, -2.6, -1, 1.45, -2.75); f.look([lerp(0.52, 0.42, k), 1.58, -3.4], [-1.0, 1.4, -2.75], 36); },
  locked(f, u, s, k) { f.all(); const e = E(2.2, 4.2, u); f.lit(0.0, 2.5, -3.6, 0.3, 1.3, -5.6); f.look([lerp(-1.75, -1.25, e), lerp(1.62, 1.5, e), lerp(-4.0, -4.3, e)], [lerp(0.2, 0.32, e), lerp(1.28, 1.22, e), -5.9], lerp(40, 36, k)); },
  agree(f, u, s, k) { f.all(); f.lit(0.9, 2.4, -2.2, -0.45, 1.4, -3.9); f.look([lerp(0.3, 0.2, k), 1.6, lerp(-2.0, -2.15, k)], [-0.36, 1.42, -3.9], 36); },
  vote(f, u, s, k) { f.all(); f.lit(0.5, 2.6, -5.7, -0.2, 1.4, -3, 16); f.look([lerp(1.7, 1.45, k), lerp(1.95, 1.85, k), lerp(-6.05, -6.0, k)], [lerp(-0.2, -0.05, k), 1.4, -3.6], 52); },
  press(f, u, s, k) { f.room(3, 2); f.look([lerp(1.34, 1.26, k), lerp(1.36, 1.32, k), lerp(-5.62, -5.72, k)], [BUTTON.x - 0.02, BUTTON.y + 0.02, -6.05], 32, { shake: 0.15 * exp(-max(0, f.t - PRESSED) * 8) * (f.t > PRESSED) }); f.gate.fill.position.set(1.7, 1.9, -4.9); f.lit(2.2, 1.9, -5.0, 0.75, 1.2, -5.9, 9 * (1 - 0.7 * E(0, 1.4, f.t - PRESSED))); },
  home(f, u, s, k) { f.all(); const e = E(0, 1, k); f.look([lerp(0.35, 0.15, e), lerp(1.3, 1.05, e), lerp(-2.0, -0.95, e)], [-0.1, lerp(1.3, 1.45, e), -6], 40); },
  flicker(f, u, s, k) { f.all(); const G = f.gate; G.blaze.material.opacity = 0; G.warm.intensity *= 0.3; G.fill.position.set(1.4, 2.3, -5.6); G.fill.intensity *= 0.35; G.hemi.intensity *= 0.55; const pan = E(2.5, 3.3, u); f.look([lerp(0.24, 0.3, k), 1.6, lerp(-5.34, -5.26, k)], [lerp(1.2, -0.46, pan), 1.46, lerp(-4.05, -4.3, pan)], 36); },
  // Down among the boots, then straight up through the ceiling, until they are four people on a very small floor.
  cold(f, u, s, k) {
    f.all(); const [e, seen] = f.calm ? f.hop(u, 3.2) : [E(1.9, 6.6, u), 1], G = f.gate; G.fill.color.setRGB(0.55, 0.78, 1); G.fill.position.set(0, 2.5, -4); G.fill.intensity = lerp(1.6, 2.6, e); f.look([lerp(-1.9, -0.1, e), lerp(0.2, 6.4, e ** 1.4), lerp(-2.9, -4.25, e)], [lerp(0.1, 0, E(0, 0.7, e)), lerp(0.28, 0, e), lerp(-4.5, -4.4, e)], lerp(36, 38, e), { up: [0, 1 - e * 0.999, -e] });
    f.kill = seen * (1 - E(6.7, 7.8, u));
  },

  steps(f, u, s, k) {
    f.prowl(s); const A = f.alley, r = f.walk.dead.root(s); A.key.position.set(0.8, 0.9, r.z - 0.7); A.key.color.set(0x9fc0f0); A.key.intensity = 2; A.chem.position.set(0, 0.2, r.z - 0.9); A.chem.intensity = 0.28; f.look([lerp(0.62, 0.5, k), 0.2, lerp(0.05, -0.75, k)], [-0.02, lerp(0.14, 0.24, k), lerp(1.7, 0.3, k)], 40); f.kill = E(0, 0.9, u);
  },
  stalk(f, u, s, k) {
    f.prowl(s); const A = f.alley, z = f.walk.dead.root(s).z; A.side.position.set(-0.7, 2.7, z + 1.8); A.side.intensity = 7; A.key.position.set(0.75, 1.3, z - 1.2); A.key.color.set(0x9fc0f0); A.key.intensity = 1.6; A.chem.position.set(0, 0.2, z - 0.9); A.chem.intensity = 0.35; f.look([0.36, lerp(0.92, 1.12, k), z - lerp(3.1, 2.2, k)], [-0.02, lerp(1.2, 1.36, k), z], 36);
  },
  crack(f, u, s) {
    f.prowl(s); const A = f.alley, press = E(16.15, 16.5, s) * 0.5 + 0.5 * E(17.0, 17.15, s); A.collapse(s - GIVES, press); A.key.position.set(-0.7, 0.8, -6.9); A.key.color.set(0xa9c4ef); A.key.intensity = 1.7; A.chem.position.set(0, 0.2, -7.0); A.chem.intensity = 0.25; f.look([lerp(0.74, 0.66, u / 3), 0.15, -7.55], [-0.04, 0.12, -6.35], 38, { shake: 0.14 * exp(-max(0, s - 17.02) * 6) * (s > 17.02) });
  },
  drop(f, u, s) {
    f.prowl(s); const A = f.alley; A.collapse(s - GIVES, 1); f.floats(s); A.side.position.set(-0.6, 2.5, -4.6); A.side.intensity = 8; A.key.position.set(0.6, 1.7, -8.6); A.key.color.set(0xa9c4ef); A.key.intensity = 3; f.look([-0.42, 1.55, -9.9], [0, lerp(0.95, -0.15, E(18.1, 18.7, s)), -6.75], 42, { shake: 0.55 * E(GIVES, GIVES + 0.05, s) * exp(-max(0, s - GIVES - 0.3) * 2.2) });
  },
  // From the bottom, with all of it coming down.
  hole(f, u, s) { f.prowl(s); const A = f.alley; A.collapse(s - GIVES, 1); f.floats(s); A.side.position.set(0.4, 1.6, -7.4); A.side.intensity = 9; A.key.position.set(0, -1.6, -7.5); A.key.color.set(0xa9c4ef); A.key.intensity = 1.2; f.look([0.12, -2.8, -7.6], [0, 0, -7.25], 62, { up: [0, 0, -1], shake: 0.3 }); f.kill = s > GIVES + FALL - 0.1 ? 0 : 1; },
  bottom(f, u, s, k) {
    f.prowl(s); const A = f.alley; A.collapse(s - GIVES, 1); f.floats(s); aimed(A.torch, 0.7, 3.4, -6.6, 0, -3, -7.6, 26); A.torch.color.set(0x9fbdf0); A.chem.position.set(0, 0.35, -8.9); A.chem.intensity = 0.8; f.view.u.bright.value = 1.4; f.dead.open = 0.05 + 0.95 * E(2.2, 3.4, u) - 0.8 * E(2.55, 2.7, u) * (1 - E(2.75, 2.95, u)); f.look([lerp(0.15, -0.1, k), lerp(2.6, 1.5, E(0, 1, k)), lerp(-7.1, -7.3, k)], [0, -3, -7.55], 40, { up: [0, 0, 1], roll: f.calm ? 0 : lerp(-0.12, 0.05, k) }); f.kill = E(0.3, 1.5, u);
  },
  above(f, u, s, k) {
    const A = f.alley; f.cast(A.scene, f.hod); f.dim({ z: -8, moon: 0.35 }); A.collapse(s - GIVES, 1); f.floats(s); const H = f.hodLooks(s), l = f.lantern.group.position; A.key.position.set(l.x, l.y - 0.13, l.z + 0.03); A.key.color.set(0xffb260); A.key.intensity = 2.0 * E(26, 27, s); A.side.position.set(-0.6, 2.9, -10.4); A.side.intensity = 5; void H;
    const [e, seen] = f.calm ? f.hop(s, 28.9) : [E(28.4, 30.3, s), 1]; f.look([0.04, -2.42, lerp(-7.0, -7.05, k)], [0, f.calm ? lerp(1.1, 1.42, e) : lerp(0.75, 1.42, E(27.6, 29.6, s)), -9.0], lerp(40, 17, e), { hand: 0.9 }); A.prints.mesh.visible = false; f.view.u.dark.value = 1; f.view.u.fear.value = 0.4; f.kill = seen * (1 - 0.9 * E(0, 0.12, u) * (1 - E(0.18, 0.5, u)) * !f.calm);
  },
  name(f, u, s, k) {
    const A = f.alley, P = f.prowl(s), m = f.mouth(ABHI, f.t); A.collapse(s - GIVES, 1); f.floats(s); P.head = [0.02 + 0.05 * E(0.3, 1, u), 0.02, 0.1 + wob(s * 0.8, 91) * 0.05]; P.neck[0] = 0; P.jaw = -0.17 + 0.36 * m; f.dead.open = 0.8 + 0.2 * E(0.6, 1, u); P.chest[0] += 0.06 * sin(u * 2.1); f.dead.pose(P);
    f.dead.at('head', at, 0, 0.14, -0.1); A.key.position.set(at.x + 0.3, at.y + 1.0, at.z - 0.9); A.key.intensity = 1.5; A.side.position.set(at.x - 0.8, at.y + 0.7, at.z + 0.4); A.side.intensity = 0.8; f.look([at.x + lerp(0.36, 0.3, k), at.y + lerp(0.84, 0.72, k), at.z - lerp(0.46, 0.4, k)], [at.x, at.y, at.z - 0.075], 33, { up: [0, 0.3, 1], hand: 0.7 });
  },
  // Through his own eyes: he reaches for him, and cannot.
  revenge(f, u, s, k) {
    const A = f.alley, P = f.prowl(s); f.cast(A.scene, f.hod, f.dead); f.dead.b.head.scale.setScalar(0.001); A.prints.mesh.visible = false; A.collapse(s - GIVES, 1); f.floats(s); f.hodLooks(s); const l = f.lantern.group.position, up = E(0.3, 1.8, u) * (1 - E(3.6, 4.5, u) ** 2), h = P.hands[0]; h.w = V(0.08 + wob(u * 2.3, 92) * 0.03, lerp(LIE.y + 0.1, -1.84 + wob(u * 2.9, 93) * 0.02, up), lerp(-7.3, -7.24, up)); h.k = 1; h.pole = [1, -0.2, 0.3]; h.r = [0.35 * up, 0, 0]; f.dead.pose(P);
    A.key.position.set(l.x, l.y - 0.13, l.z + 0.03); A.key.color.set(0xffb260); A.key.intensity = 2.4; A.side.position.set(0.55, -1.5, -6.6); A.side.color.set(0xa9c4ef); A.side.intensity = 1.7; f.look([0.02, -2.4, lerp(-6.76, -6.8, k)], [0.03, lerp(0.35, 0.55, k), -8.9], 38, { hand: 1.5, roll: f.calm ? 0 : lerp(0.02, -0.1, k) });
    const lid = (a, b, w) => E(a, b, u) * (1 - E(b + w, b + w + 0.5, u)); f.kill = f.calm ? 1 - E(1.9, 5.0, u) : (1 - 0.85 * lid(1.9, 2.3, 0.05)) * (1 - 0.95 * lid(3.0, 3.45, 0.15)) * (1 - E(4.2, 5.0, u)); f.view.u.dead.value = E(1, 4, u); f.view.u.dark.value = 1 + 1.4 * k;
  },
  promise(f, u, s, k) {
    const A = f.alley, { hod } = f; f.cast(A.scene, hod); f.dim({ z: -8, moon: 0.5 }); A.collapse(s - GIVES, 1); f.floats(s); const P = stroll(hod, f.walk.hod, 6, { lean: 0 }), m = f.mouth(HOD, f.t), take = E(5.0, 6.2, u), pull = E(6.6, 7.0, u) * (1 - E(7.4, 7.9, u)) + E(8.6, 8.9, u);
    P.hip[1] -= 0.44; P.hip[2] -= 0.2; P.hipR[0] -= 0.1; P.spine[0] -= 0.34; P.chest[0] -= 0.2; P.neck[0] += 0.12; P.head = [-0.12 - 0.07 * m + 0.14 * E(4.4, 5.4, u) + wob(u * 0.9, 95) * 0.05, wob(u * 0.5, 96) * 0.14, 0.08 + wob(u * 0.7, 97) * 0.08]; hod.smile = lerp(0.95, 1.3, E(4.6, 6, u)); hod.speak = m;
    P.hands[0].p = blend([0.2, 0.62, 0.42], [0.17 + 0.05 * pull, 0.74, 0.47], take); P.hands[1].p = blend([0.22, 0.6, 0.44], [0.17 + 0.05 * pull, 0.72, 0.47], take); P.hands.forEach((h, i) => { h.pole = [1, -0.3, -0.2]; h.aim = { thumb: V(i ? 0.9 : -0.9, 0.35, 0.1), fingers: V(0, -0.5, 0.8), k: take }; }); hod.grip(0, lerp(0.35, 1.12, take), 0.7); hod.grip(1, lerp(0.35, 1.12, take), 0.7); hod.pose(P);
    if (u > 4.9) { const [a, b] = hod.palm.map((p) => p.getWorldPosition(V())), d = a.distanceTo(b), rope = [...hang(a, b, lerp(d + 0.2, d + 0.004, pull), 7)], tip = (p, x) => [p.clone().add(V(x * 0.09, -0.1, 0.03)), p.clone().add(V(x * 0.07 + sin(u * 2) * 0.01, -0.42, 0.05))]; f.rope.mesh.visible = f.tail.mesh.visible = true; f.rope.lay([...tip(a, -1).reverse(), ...rope]); f.tail.lay([b, ...tip(b, 1)]); }
    const l = f.lantern; l.group.visible = true; l.group.position.set(-0.52, 0.262, -8.86); l.group.rotation.set(0, 0.5, 0); l.power = f.calm ? 1 : 0.95 + 0.05 * wob(u * 5, 78); A.key.position.set(-0.46, 0.34, -8.74); A.key.color.set(0xffb260); A.key.intensity = 1.9; A.side.position.set(0.9, 2.3, -10.2); A.side.intensity = 6; A.chem.position.set(0, 0.3, -9.7); A.chem.intensity = 0.7;
    f.look([lerp(0.62, 0.3, E(0, 1, k)), lerp(0.42, 0.72, E(0, 1, k)), lerp(-6.5, -7.55, E(0, 1, k))], [0.0, lerp(0.78, 0.98, E(0, 1, k)), -8.85], lerp(36, 32, k)); f.kill = E(0.15, 1.0, u) * (1 - E(10.1, 10.5, u));
  },

  knot(f, u, s, k) {
    const A = f.alley; f.cast(A.scene, f.hod, f.dead); f.dim({ z: -13 }); A.collapse(9, 1); const g = f.drags(s), w = g.wrist; A.key.position.set(w.x + 0.9, 0.95, w.z - 0.5); A.key.color.set(0xb4ccf2); A.key.intensity = 1.9; A.side.position.set(-0.6, 1.9, w.z + 1.6); A.side.intensity = 2.5;
    f.look([0.52, 0.56, lerp(-13.55, -13.85, k)], [0, 0.2, lerp(-12.3, -12.9, k)], 40, { shake: 0.09 * g.jerk }); f.kill = E(0, 0.6, u);
  },
  // Side on, the whole weight of it, through a wall that is not there from this side.
  haul(f, u, s, k) {
    const A = f.alley; f.cast(A.scene, f.hod, f.dead); f.dim({ z: -16, moon: 0.75, hemi: 0.5 }); A.collapse(9, 1); const g = f.drags(s), z = g.H.z; A.side.position.set(-0.75, 2.6, z - 1.4); A.side.intensity = 6; A.key.position.set(1.9, 1.5, z + 0.3); A.key.color.set(0xc4d4f0); A.key.intensity = 4.2;
    const mid = lerp(hodPulls(5)[1], hodPulls(11.8)[1], k) + 1.35; f.look([lerp(4.9, 4.5, k), lerp(1.0, 0.86, k), mid - 0.3], [0, lerp(0.72, 0.66, k), mid], 33, { shake: 0.05 * g.jerk });
  },
  scrape(f, u, s, k) {
    const A = f.alley; f.cast(A.scene, f.hod, f.dead); f.dim({ z: -20 }); A.collapse(9, 1); const g = f.drags(s), h = f.dead.at('head', V(), 0, 0.12, 0); A.key.position.set(h.x + 0.75, 0.7, h.z - 0.6); A.key.color.set(0xb4ccf2); A.key.intensity = 1.5; A.side.position.set(-0.7, 1.6, h.z + 1.4); A.side.intensity = 2.6; A.chem.position.set(-0.3, 0.2, h.z - 0.3); A.chem.intensity = 0.35;
    const m = lerp(-13, -16.6, 0) - PACE * s + 1.36; f.look([h.x * 0.3 + 0.44, 0.72, m - 0.8], [h.x * 0.6, lerp(0.24, 0.22, k), m + 0.18], 40, { shake: 0.1 * g.jerk });
  },
  exit(f, u, s, k) {
    const A = f.alley; f.cast(A.scene, f.hod, f.dead); f.dim({ z: -22, moon: 0.5 }); A.collapse(9, 1); const g = f.drags(s); aimed(A.beyond, 0.35, 2.4, -30.5, 0, 0.5, -21, 95); A.beyond.angle = 0.24; A.beyond.penumbra = 1; A.key.position.set(0.3, 2.0, -24.2); A.key.color.set(0xb9d0f5); A.key.intensity = 2.5; A.side.position.set(-0.6, 1.9, g.H.z + 2.3); A.side.intensity = 4.5;
    f.look([0.5, 1.75, lerp(-24.85, -24.95, k)], [-0.12, lerp(0.52, 0.44, k), -20.8], 38);          // from the doorway, over his bent back, to what he is pulling
  },
  shut(f, u, s, k) {
    const A = f.alley, close = 1 - E(4.0, 5.25, u) ** 1.7; f.cast(A.scene, f.hod, f.dead); f.dim({ z: -23, moon: 0.6, hemi: 0.6 }); A.collapse(9, 1); f.drags(s); A.door(close); A.outU.k.value = 0.55; aimed(A.beyond, 0.35, 2.3, -31, 0.02, 0.35, -23, 210); A.side.position.set(0.9, 2.6, -21.2); A.side.intensity = 1.6;
    f.look([lerp(0.5, 0.36, k), lerp(1.0, 1.1, k), lerp(-20.8, -21.4, k)], [0.02, lerp(0.85, 1.05, k), -25], 38, { shake: u > 5.25 ? 0.35 * exp(-(u - 5.25) * 7) : 0 }); f.kill = 1 - 0.55 * E(5.2, 5.35, u);
  },
  // One last look at us.
  hatch(f, u, s, k) {
    const A = f.alley, { hod } = f, wide = E(0.8, 0.94, u) * (1 - E(9.15, 9.25, u)), m = f.mouth(HOD, f.t), ha = u > 1.35 && u < 2.75 ? max(0, sin((u - 1.35) * 2 * PI / 0.46)) * (1 - E(2.3, 2.8, u)) : 0; f.cast(A.scene, hod); f.dim({ z: -23, moon: 0.75, hemi: 0.6 }); A.door(0); A.hatch(wide); const P = blank(); Object.assign(P, { x: 0.012, z: END - 0.29, yaw: PI }); P.feet.forEach((q, i) => Object.assign(q, { x: i ? 0.1 : -0.1, y: hod.spec.ankle, z: P.z, yaw: PI }));
    const near = E(4.9, 6.2, u); P.head = [0.02 + 0.13 * ha - 0.05 * m - 0.02 * near, wob(u * 0.6, 101) * 0.09, 0.05 + wob(u * 0.8, 102) * 0.07 + 0.05 * near]; P.chest[0] += ha * 0.05; P.hip[1] = -0.015 + 0.012 * ha; P.hip[2] = 0.035 * near; hod.smile = 1.25; hod.speak = max(m, ha * 0.9); hod.pose(P);
    A.key.position.set(-0.2, 1.22, END + 0.02 - 0.2); A.key.color.set(0xffb060); A.key.intensity = 0.95 * wide; A.side.position.set(1.2, 2.5, -22.6); A.side.intensity = 2.6; f.look([lerp(0.2, 0.05, E(0, 0.75, k)), lerp(1.52, 1.585, k), lerp(-23.35, -24.12, E(0, 0.8, k))], [0.0, HATCH.y - 0.005, END], 32, { shake: u > 9.22 ? 0.3 * exp(-(u - 9.22) * 9) : 0 }); f.kill = E(0, 0.5, u) * 0.999 * (1 - E(9.3, 9.7, u));
  },
  title(f, u) {
    const A = f.alley, on = f.calm ? E(0.3, 1.4, u) : E(0.35, 0.42, u) * (1 - 0.75 * E(0.62, 0.68, u) * (1 - E(0.98, 1.05, u))); f.cast(A.scene); f.dim({ z: -23, moon: 0.4, hemi: 0.42 }); A.door(0); A.words.visible = true; A.paint.k.value = E(0.9, 2.0, u) * 0.5 + E(2.1, 3.3, u) * 0.5; aimed(A.torch, 2.7, 3.0, -21.3, 2.7, 1.4, END, 12 * on); A.torch.color.set(0xffd9a6); A.side.position.set(0, 2.5, -22.8); A.side.intensity = 1.1 * on; f.view.u.bright.value = 1.35;
    // The words end at 5.08 and always fit: a narrower window slides along the wall to them, and a very narrow one steps back.
    const a = innerWidth / innerHeight, sees = Math.tan(THREE.MathUtils.degToRad(21.5)) * a * clamp(1.62 / a, 1, 2.1), far = max(-20.6 - END, 2.32 / sees), x = clamp(5.3 - sees * far, 2, 2.98);
    f.look([x + lerp(-0.05, 0.05, E(0, 7, u)), 1.5, END + far + lerp(0.25, 0, E(0, 9, u))], [x + lerp(-0.05, 0.05, E(0, 7, u)), 1.6, END], 43); f.kill = E(0.1, 0.4, u);
  },
};
