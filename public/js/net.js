// Two ways to play the same round: inside this browser tab, or through the server.
import { Match } from '/shared/match.js';
import { SNAP_EVERY, BOT_NAMES } from '/shared/constants.js';

export class Solo {
  constructor({ name, bots, level, firstOut, unlimited, big, seed }, onmsg) {
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    this.online = false; this.delay = 0.05; this.onmsg = onmsg; this.n = 0;
    this.match = new Match({
      seed: seed ?? (Math.random() * 2 ** 32) >>> 0, firstOut, unlimited, big, playOn: true,
      roster: [{ name, bot: false }, ...Array.from({ length: bots }, (_, i) => ({ name: names[i], bot: level }))],
    });
  }
  begin() { this.onmsg(this.match.intro(0)); }
  tick(cmd) {                                      // one command in, one simulation step
    if (cmd) this.match.input(0, [cmd]);
    if (this.match.over) return;
    this.match.tick();
    if (++this.n % SNAP_EVERY === 0 || this.match.over) this.onmsg(this.match.snapshot(0));
  }
  watch() { this.match.watch(0); }                 // done haunting: just show me the others
  close() {}
}

export class Online {
  constructor(onmsg, onclose) {
    this.online = true; this.delay = 0.1; this.out = []; this.rtt = 0;
    this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.queue = [];
    this.ws.onopen = () => { for (const m of this.queue) this.ws.send(m); this.queue = null; };
    this.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.k === 'pong') this.rtt = performance.now() - m.t; else { if (m.k === 'start') this.begin(m.seed); onmsg(m); } };
    this.ws.onclose = () => { clearInterval(this.pinger); if (!this.closed) onclose(); };
    this.pinger = setInterval(() => this.send({ k: 'ping', t: performance.now() }), 2000);
  }
  // The connection outlives a round, and numbering starts again with each one. A command left over from the last
  // round has a high number, and the server would then ignore every new command until the count caught up with it.
  begin(round) { this.round = round; this.out = []; }
  send(m) { const s = JSON.stringify(m); if (this.queue) this.queue.push(s); else if (this.ws.readyState === 1) this.ws.send(s); }
  tick(cmd) { if (cmd) this.out.push(cmd); if (this.out.length >= 2) { this.send({ k: 'c', r: this.round, c: this.out }); this.out = []; } }
  watch() { this.send({ k: 'watch' }); }
  close() { this.closed = true; clearInterval(this.pinger); this.ws.close(); }
}
