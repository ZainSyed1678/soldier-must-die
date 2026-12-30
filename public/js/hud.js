// In-round overlay: clock, health, ammo, messages and direction cues.
import { COLORS, GUNS, REVEAL_TIME, HP, K_GROUT } from '/shared/constants.js';
import { paceOf } from '/shared/player.js';

const $ = (s) => document.querySelector(s);
const text = (el, v) => { if (el.textContent !== v) el.textContent = v; };
export const mmss = (t) => { t = Math.max(0, Math.ceil(t - 1e-6)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

export class Hud {
  constructor() {
    this.root = $('#hud'); this.arcs = []; this.sayT = 0; this.markT = 0;
    this.bells = [...document.querySelectorAll('#track b')];
  }
  show(on) { this.root.hidden = !on; }

  start(players, me, time) {                       // time: how long the round is, seconds
    this.players = players; this.me = me; this.time = time;
    $('#alive').replaceChildren(...players.map((p) => { const i = document.createElement('i'); i.style.color = i.style.background = COLORS[p.id]; i.title = p.name; return i; }));
    $('#feed').replaceChildren(); $('#arcs').replaceChildren(); this.arcs = [];
    this.bells.forEach((b) => b.classList.remove('rung'));
    this.root.classList.remove('watching', 'haunting'); $('#spec').hidden = $('#haunt').hidden = true; $('#cross').classList.remove('on'); $('#exposed').hidden = $('#carry').hidden = $('#safe').hidden = true;
    this.say('', '', 0.01);
  }

  say(title, sub, sec = 4.5) { const e = $('#say'); if (title) { text(e.children[0], title); text(e.children[1], sub || ''); } e.classList.toggle('on', !!title); this.sayT = sec; }
  dead(id) { $('#alive').children[id]?.classList.add('dead'); }
  last(id) { $('#alive').children[id]?.classList.add('last'); }          // has died once, and will not get up a second time
  rung(n) { this.bells[n]?.classList.add('rung'); }

  feed(parts) {                                    // strings, or [name, playerId]
    const d = document.createElement('div');
    for (const p of parts) { if (typeof p === 'string') d.append(p); else { const b = document.createElement('b'); b.textContent = p[0]; b.style.color = COLORS[p[1]]; d.append(b); } }
    const f = $('#feed'); f.append(d); while (f.children.length > 5) f.firstChild.remove();
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 600); }, 5200);
  }

  mark(kill) { const m = $('#mark'); m.classList.toggle('kill', !!kill); this.markT = kill ? 0.5 : 0.17; m.style.opacity = 1; }

  // kind: bell | hurt | step. The arc keeps pointing at a place while you turn.
  arc(kind, x, z, sec) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), w = kind === 'bell' ? 15 : kind === 'hurt' ? 11 : 5;
    s.setAttribute('viewBox', '-100 -100 200 200');
    const seg = (r, a, width, op) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'), A = (a * Math.PI) / 180, X = Math.sin(A) * r, Y = -Math.cos(A) * r; p.setAttribute('d', `M${-X} ${Y} A${r} ${r} 0 0 1 ${X} ${Y}`); p.setAttribute('fill', 'none'); p.setAttribute('stroke', kind === 'hurt' ? '#ff4a38' : kind === 'bell' ? '#e2ddd0' : '#9fb4c8'); p.setAttribute('stroke-width', width); p.setAttribute('opacity', op); s.append(p); };
    if (kind === 'bell') { seg(86, w, 2.6, 0.95); seg(93, w * 0.68, 1.8, 0.7); seg(99, w * 0.4, 1.3, 0.5); } else seg(kind === 'hurt' ? 74 : 80, w, kind === 'hurt' ? 4 : 2, 0.9);
    $('#arcs').append(s);
    if (kind === 'step' && this.arcs.filter((a) => a.kind === 'step').length > 6) { const o = this.arcs.findIndex((a) => a.kind === 'step'); this.arcs[o].s.remove(); this.arcs.splice(o, 1); }
    this.arcs.push({ kind, s, x, z, t: sec, max: sec });
  }

  gate([n, need, state, secs]) {                   // see World.setGate
    const G = $('#gate');
    text(G, state === 3 ? 'The gate is open' : state === 2 ? `Gate opens in ${Math.ceil(secs)}` : `Grout ${n} of ${need}`);
    G.className = ['', 'known', 'siren', 'open'][state];
  }

  update(dt, g) {                                  // g: { t, body, hp, lives, safe, x, z, yaw, watching, reveal, spread }
    const left = this.time - Math.max(0, g.t), c = $('#clock');
    text(c, g.t < 0 ? String(Math.ceil(-g.t)) : mmss(left)); c.classList.toggle('late', left <= this.time / 4);
    $('#fill').style.transform = `scaleX(${Math.max(0, left / this.time)})`;
    if (this.sayT > 0 && (this.sayT -= dt) <= 0) $('#say').classList.remove('on');
    if (this.markT > 0) { this.markT -= dt; if (this.markT <= 0) $('#mark').style.opacity = 0; }
    for (const a of this.arcs) {
      a.t -= dt;
      const ang = Math.atan2(-(a.x - g.x), -(a.z - g.z)) - g.yaw;
      a.s.style.transform = `rotate(${-ang}rad)`;
      a.s.style.opacity = Math.max(0, Math.min(1, (a.t / a.max) * 1.8)) * (a.kind === 'bell' ? 0.72 + 0.28 * Math.cos((a.max - a.t) * 4.19) : 1);
      if (a.t <= 0) a.s.remove();
    }
    this.arcs = this.arcs.filter((a) => a.t > 0);
    this.root.classList.toggle('watching', g.watching);
    if (g.watching) return;
    const b = g.body, hp = Math.max(0, Math.round(g.hp)), H = $('#hp');
    text(H.children[2], String(hp)); H.querySelector('i').style.transform = `scaleX(${hp / HP})`; H.classList.toggle('low', hp <= 35);
    const S = $('#stam'); S.querySelector('i').style.transform = `scaleX(${b.sta})`; S.classList.toggle('spent', b.wd > 0); text(S.children[0], b.wd > 0 ? 'Winded' : 'Stamina');
    const n = paceOf(b.sp || 0) > 1 ? paceOf(b.sp) : 0, L = $('#loud');
    if (L.dataset.n !== String(n)) { L.dataset.n = n; text(L.querySelector('em'), ['Silent', '', 'Heard nearby', 'Loud'][n]); }
    const mag = b.w ? b.m1 : b.m0, A = $('#ammo');
    text($('#gun'), b.rl > 0 ? 'Reloading' : GUNS[b.w].id); text($('#mag'), String(mag)); text($('#res'), b.inf ? '∞' : String(b.w ? b.r1 : b.r0)); A.classList.toggle('dry', mag <= (b.w ? 6 : 2));
    const C = $('#carry'); C.hidden = !b.sb; text(C.lastElementChild, b.sb === K_GROUT ? 'Put the grout down' : 'Throw sabbal');
    text($('#lives em'), g.lives > 1 ? 'Spare life' : 'Last life'); $('#lives').classList.toggle('spare', g.lives > 1);
    const s = $('#safe'); s.hidden = !g.safe; if (g.safe) text(s, g.safe.leaving > 0 ? `Safe with Varman. He leaves in ${Math.ceil(g.safe.leaving)}` : 'Safe with Varman');
    $('#cross').style.setProperty('--g', `${(4 + g.spread * 260).toFixed(1)}px`);
    const E = $('#exposed'); E.hidden = !(g.reveal > 0); if (g.reveal > 0) E.lastElementChild.style.transform = `scaleX(${g.reveal / REVEAL_TIME})`;
  }

  // Ghost: g is [until awake, until next point-out, until next footsteps], or null. `aimed` is who is in the sights.
  // `choice`: this round lets the dead just watch instead.
  haunt(g, aimed, choice) {
    const H = $('#haunt'); H.hidden = !g; this.root.classList.toggle('haunting', !!g);
    if (!g) return;
    H.querySelector('[data-a=watch]').hidden = !choice;
    const [wait, mark, steps] = g;
    text(H.children[0], wait > 0 ? `You are a ghost. Drift for ${Math.ceil(wait)}` : 'You are a ghost');
    for (const [k, t] of [['mark', Math.max(wait, mark)], ['steps', Math.max(wait, steps)]]) { const d = H.querySelector(`[data-a=${k}]`); d.classList.toggle('ready', t <= 0); text(d.children[2], t > 0 ? String(Math.ceil(t)) : k === 'mark' ? aimed || 'Nobody in sight' : 'Ready'); }
    $('#cross').classList.toggle('on', !!aimed && Math.max(wait, mark) <= 0); $('#cross').style.setProperty('--g', '9px');
  }

  watch(title, sub) { const s = $('#spec'); s.hidden = !title; if (title) { text(s.children[0], title); text(s.children[1], sub); } }
}
