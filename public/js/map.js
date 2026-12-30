// The map in the corner: the tiles you have stood on, and a red dot on every way you passed and did not take. Those are
// yours alone. The gate, Varman and grout are marked for everyone, once anyone has found them.
import { CELL } from '/shared/constants.js';

const RING = 3;                                    // seconds a bell stays on the map

// What the map knows. Nothing here draws, so the tests can run it without a browser.
export class Walked {
  constructor() { this.cells = new Set(); this.sacks = new Map(); this.maze = this.ring = this.gate = this.varman = null; }
  start(maze) { this.maze = maze; this.cells.clear(); this.sacks.clear(); this.ring = this.gate = this.varman = null; }
  visit(x, z) {                                    // true if this lit a new tile. A room lights up whole
    if (!this.maze || this.maze.outside(x, z)) return false;
    const c = this.maze.cellOf(x, z);
    if (this.maze.solid?.[c] || this.cells.has(c)) return false;
    for (const k of this.room(c)) this.cells.add(k);
    return true;
  }
  room(c) { return this.maze.rooms.find((k) => k.includes(c)) ?? [c]; }
  // The first tile of every way seen but not taken. The ones right beside you do not count until you have moved on.
  untaken(x, z) {
    const out = new Set(), { walls, neighbor, cellOf, outside } = this.maze, ways = (c) => [0, 1, 2, 3].filter((d) => !((walls[c] >> d) & 1)).map((d) => neighbor(c, d));
    for (const c of this.cells) for (const n of ways(c)) if (n >= 0 && !this.cells.has(n)) out.add(n);
    if (x !== undefined && !outside(x, z)) for (const n of ways(cellOf(x, z))) out.delete(n);
    return out;
  }
  sack(i, at) { if (at) this.sacks.set(i, at); else this.sacks.delete(i); }     // grout somebody has seen, until it is taken
  bell(x, z) { this.ring = { x, z, t: RING }; }
  mark(what, at) { this[what] = at; }              // 'gate' or 'varman', once somebody has found it. Everyone sees those two
  tick(dt) { if (this.ring && (this.ring.t -= dt) <= 1e-9) this.ring = null; }
}

const EDGE = 1;                                    // tiles of dark around the maze: a bell can ring a step outside it
const PATH = 'rgb(226 221 208 / .55)', PALE = '#f4f0e4', INK = 'rgb(8 11 16 / .85)', GOLD = '#ffbf5e', GREEN = '#6fe08a', RED = '#ff3d33', SACK = '#e0b184';

export class MiniMap extends Walked {
  constructor(canvas) {
    super();
    this.canvas = canvas; this.g = canvas.getContext('2d'); this.lit = document.createElement('canvas'); this.drawn = new Set(); this.px = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    addEventListener('resize', () => { this.px = 0; });
  }
  start(maze, color) { super.start(maze); this.color = color; this.asOf = null; this.line = 0; this.canvas.width = this.px = 0; }
  visit(x, z) { const fresh = super.visit(x, z); if (fresh && this.px) this.light(this.maze.cellOf(x, z)); return fresh; }

  fit() {                                          // measured as it is on screen, so every zoom and display comes out sharp
    this.px = Math.round(this.canvas.getBoundingClientRect().width * devicePixelRatio);
    this.canvas.width = this.canvas.height = this.lit.width = this.lit.height = this.px;
    this.drawn.clear(); for (const c of this.cells) this.light(c);
    return this.px;
  }
  light(c) {                                       // whole pixels, so neighbours join without a seam
    if (this.drawn.has(c)) return;
    const { n, solid, walls, neighbor } = this.maze, at = (v) => Math.round(((v + EDGE) * this.px) / (n + 2 * EDGE)), g = this.lit.getContext('2d');
    const box = (q) => [at(q % n), at(Math.floor(q / n)), at((q % n) + 1), at(Math.floor(q / n) + 1)], room = this.room(c), [x0, , x1] = box(c);
    // Walls thinner than a tile: keep a line dark between tiles, except where you have stood on both sides of an opening.
    const line = this.line = solid ? 0 : Math.max(1, Math.round((x1 - x0) * 0.3));
    g.fillStyle = PATH;
    for (const q of room) {
      const [l, t, r, u] = box(q), w = r - l - line, h = u - t - line, joined = (d) => !((walls[q] >> d) & 1) && this.drawn.has(neighbor(q, d));
      g.fillRect(l, t, w, h); this.drawn.add(q);
      if (!line) continue;
      if (joined(0)) g.fillRect(l, t - line, w, line);
      if (joined(1)) g.fillRect(l + w, t, line, h);
      if (joined(2)) g.fillRect(l, t + h, w, line);
      if (joined(3)) g.fillRect(l - line, t, line, h);
    }
    if (line) for (const q of room) if (room.includes(q + n + 1) && !(walls[q] & 6) && !(walls[q + n + 1] & 9)) { const [, , r, u] = box(q); g.fillRect(r - line, u - line, line, line); }     // where four tiles meet
  }

  update(dt, x, z, yaw, show) {                    // north is up. `show` is false while you only watch somebody else
    this.tick(dt);
    if (!this.px && !this.fit()) return;
    const { g, px, ring } = this, k = px / (this.maze.size + 2 * EDGE * CELL), at = (v) => (v + EDGE * CELL) * k, tile = CELL * k, dot = devicePixelRatio;
    g.clearRect(0, 0, px, px); g.drawImage(this.lit, 0, 0);
    const now = `${this.cells.size} ${show ? this.maze.cellOf(x, z) : ''}`;
    if (now !== this.asOf) { this.asOf = now; this.dots = show ? this.untaken(x, z) : this.untaken(); }
    for (const c of this.dots) {
      const p = this.maze.centerOf(c), off = (this.line || 0) / 2;
      g.beginPath(); g.arc(at(p.x) - off, at(p.z) - off, Math.max(tile * 0.36, 2 * dot), 0, 7); g.fillStyle = RED; g.fill();
    }
    const sign = (o, color, draw) => {
      const r = Math.max(tile * 0.9, 6.5 * dot);
      g.save(); g.translate(at(o.x), at(o.z)); g.scale(r, r); g.lineCap = g.lineJoin = 'round';
      g.beginPath(); draw(); g.lineWidth = 0.42 + (3 * dot) / r; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.42; g.strokeStyle = color; g.stroke(); g.restore();
    };
    for (const o of this.sacks.values()) {
      const r = Math.max(tile * 0.9, 5.5 * dot);
      g.save(); g.translate(at(o.x), at(o.z)); g.scale(r, r); g.lineJoin = 'round'; g.beginPath();
      g.moveTo(-0.5, -0.85); g.lineTo(0.5, -0.85); g.lineTo(0.22, -0.4); g.quadraticCurveTo(1, 0.1, 0.72, 0.85); g.lineTo(-0.72, 0.85); g.quadraticCurveTo(-1, 0.1, -0.22, -0.4); g.closePath();
      g.lineWidth = (2.5 * dot) / r; g.strokeStyle = INK; g.stroke(); g.fillStyle = SACK; g.fill(); g.restore();
    }
    if (this.gate) sign(this.gate, this.gate.open ? GREEN : PALE, () => { g.moveTo(-0.75, 0.8); g.lineTo(-0.75, -0.75); g.lineTo(0.75, -0.75); g.lineTo(0.75, 0.8); });
    if (this.varman) sign(this.varman, GOLD, () => { g.arc(-0.35, 0.6, 0.24, 0, 7); g.moveTo(-0.08, 0.6); g.lineTo(-0.08, -0.85); g.lineTo(0.65, -0.45); });      // a quaver
    if (show) {
      const r = Math.max(tile * 0.78, 5 * dot);
      g.save(); g.translate(at(x), at(z)); g.rotate(-yaw);
      g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.76, r * 0.82); g.lineTo(0, r * 0.4); g.lineTo(-r * 0.76, r * 0.82); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 2.5 * dot; g.strokeStyle = INK; g.stroke(); g.fillStyle = this.color; g.fill(); g.restore();
    }
    if (ring) {
      const wave = this.calm.matches ? 0.5 : 0.5 - 0.5 * Math.cos((RING - ring.t) * Math.PI * 2);
      g.beginPath(); g.arc(at(ring.x), at(ring.z), Math.max(tile, 6 * dot) * (0.55 + 0.45 * wave), 0, 7);
      g.lineWidth = 4 * dot; g.strokeStyle = INK; g.stroke(); g.lineWidth = 2 * dot; g.strokeStyle = PALE; g.stroke();
    }
  }
}
