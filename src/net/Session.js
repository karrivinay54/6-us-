// A Session is what the UI and the Phaser scene talk to. Two flavours with the SAME surface:
//   HostSession   - runs the GameServer (authoritative sim) and relays state to guests.
//   ClientSession - sends inputs, receives snapshots, interpolates for smooth rendering.
//
// Surface:  role, slot, code, roster[], scores{}, started, world, snapshot(), getPlayers(now),
//           update(dtMs), setInput(i), pick(charId), setReady(bool), start(), leave(),
//           on(evt, fn)   evts: 'lobby' | 'enter' | 'closed'
//
// Wire protocol (all JSON):
//   client -> host : hello{name}  pick{c}  ready{r}  in{m}
//   host -> client : welcome{slot,code} full  lobby{roster,scores,started}  enter  world{w}  snap{d}
import { Net, cleanCode } from './Net.js';
import { GameServer } from '../systems/GameServer.js';
import { STEP, SNAP_MS, MIN_PLAYERS } from '../core/config.js';

class Emitter {
  constructor() { this.l = {}; }
  on(e, fn) { (this.l[e] ||= []).push(fn); return () => { this.l[e] = this.l[e].filter(f => f !== fn); }; }
  emit(e, ...a) { (this.l[e] || []).forEach(f => f(...a)); }
}

const encode = i => (i.l ? 1 : 0) | (i.r ? 2 : 0) | (i.j ? 4 : 0) | (i.a ? 8 : 0) | (i.i ? 16 : 0);
const decode = m => ({ l: m & 1, r: (m >> 1) & 1, j: (m >> 2) & 1, a: (m >> 3) & 1, i: (m >> 4) & 1 });

export class HostSession extends Emitter {
  constructor({ name }) {
    super();
    this.role = 'host';
    this.server = new GameServer({ minPlayers: MIN_PLAYERS });
    this.slot = this.server.addPlayer(name, true);
    this.peerSlot = new Map();
    this.acc = 0; this.sinceSnap = 0; this.sentVersion = -1;
    this.cur = null; this.code = '';
    this.lastMask = -1;
  }
  get roster() { return this.server.rosterList(); }
  get scores() { return this.server.scoresObj(); }
  get started() { return this.server.started; }
  get world() { return this.server.world; }
  get minPlayers() { return this.server.minPlayers; }

  async open() {
    this.net = new Net();
    this.net.on('message', (p, m) => this.onMsg(p, m)).on('close', p => this.onClose(p));
    this.code = await this.net.host();
    return this.code;
  }

  onMsg(peer, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      if (this.peerSlot.has(peer)) return;
      const slot = this.server.addPlayer(String(msg.name || '').trim());
      if (slot < 0) { this.net.send(peer, { t: 'full' }); setTimeout(() => this.net.drop(peer), 300); return; }
      this.peerSlot.set(peer, slot);
      this.net.send(peer, { t: 'welcome', slot, code: this.code });
      this.pushLobby();
      return;
    }
    const slot = this.peerSlot.get(peer);
    if (slot === undefined) return;
    if (msg.t === 'pick') { this.server.pick(slot, msg.c); }
    else if (msg.t === 'ready') { this.server.setReady(slot, msg.r); this.afterReady(slot); }
    else if (msg.t === 'in') { this.server.setInput(slot, decode(msg.m | 0)); }
    this.flushLobby();
  }

  onClose(peer) {
    const slot = this.peerSlot.get(peer);
    if (slot === undefined) return;
    this.peerSlot.delete(peer);
    this.server.removePlayer(slot);
    this.flushLobby();
  }

  // ---- lobby actions (host's own)
  pick(c) { this.server.pick(this.slot, c); this.flushLobby(); }
  setReady(r) { this.server.setReady(this.slot, r); this.afterReady(this.slot); this.flushLobby(); }
  canStart() { return !this.started && this.server.canStart(); }
  start() {
    const entered = this.server.start();
    if (!entered) return false;
    entered.forEach(s => this.enter(s));
    this.flushLobby();
    return true;
  }
  afterReady(slot) { if (this.server.enterLate(slot)) this.enter(slot); }

  enter(slot) {
    if (slot === this.slot) { this.emit('enter'); return; }
    const peer = this.peerOf(slot);
    if (peer) { this.net.send(peer, { t: 'enter' }); this.net.send(peer, { t: 'world', w: this.server.world }); }
  }
  peerOf(slot) { for (const [p, s] of this.peerSlot) if (s === slot) return p; return null; }

  flushLobby() { if (this.server.lobbyDirty) { this.server.lobbyDirty = false; this.pushLobby(); } }
  pushLobby() {
    const msg = { t: 'lobby', roster: this.roster, scores: this.scores, started: this.started };
    this.net.sendAll(msg);
    this.emit('lobby');
  }

  setInput(inp) { this.server.setInput(this.slot, inp); }

  update(dtMs) {
    if (!this.started) return;
    this.acc = Math.min(0.25, this.acc + dtMs / 1000);
    while (this.acc >= STEP) { this.server.step(STEP); this.acc -= STEP; }
    this.cur = this.server.snapshot();
    if (this.server.worldVersion !== this.sentVersion) {
      this.sentVersion = this.server.worldVersion;
      this.toPlayers({ t: 'world', w: this.server.world });
    }
    this.flushLobby();
    this.sinceSnap += dtMs;
    if (this.sinceSnap >= SNAP_MS) { this.sinceSnap = 0; this.toPlayers({ t: 'snap', d: this.cur }); }
  }
  toPlayers(msg) {
    for (const [peer, slot] of this.peerSlot) {
      const r = this.server.roster.get(slot);
      if (r && r.inGame) this.net.send(peer, msg);
    }
  }

  snapshot() { return this.cur; }
  getPlayers() { return this.cur ? this.cur.p : []; }
  leave() { if (this.net) this.net.close(); }
}

export class ClientSession extends Emitter {
  constructor({ name }) {
    super();
    this.role = 'client'; this.name = name;
    this.slot = -1; this.code = '';
    this.roster = []; this.scores = {}; this.started = false;
    this.world = null; this.prev = null; this.cur = null;
    this.prevT = 0; this.curT = 0; this.lastMask = -1;
  }
  get minPlayers() { return MIN_PLAYERS; }

  async join(rawCode) {
    const code = cleanCode(rawCode);
    if (code.length !== 4) throw new Error('Room codes are 4 characters.');
    this.code = code;
    this.net = new Net();
    this.net.on('message', (p, m) => this.onMsg(m)).on('close', () => this.emit('closed', 'The host left the room.'));
    await this.net.join(code);
    const welcome = new Promise((res, rej) => {
      this._ok = res; this._no = rej;
      setTimeout(() => rej(new Error('The room did not answer.')), 8000);
    });
    this.net.send(this.net.firstPeer, { t: 'hello', name: this.name });
    try { await welcome; } catch (e) { this.leave(); throw e; }
  }

  onMsg(m) {
    if (!m) return;
    switch (m.t) {
      case 'welcome': this.slot = m.slot; this._ok && this._ok(); break;
      case 'full': this._no && this._no(new Error('That room is full (max 6 players).')); break;
      case 'lobby': this.roster = m.roster; this.scores = m.scores; this.started = m.started; this.emit('lobby'); break;
      case 'enter': this.emit('enter'); break;
      case 'world': this.world = m.w; break;
      case 'snap':
        this.prev = this.cur; this.prevT = this.curT;
        this.cur = m.d; this.curT = performance.now();
        break;
    }
  }

  send(msg) { this.net.send(this.net.firstPeer, msg); }
  pick(c) { this.send({ t: 'pick', c }); }
  setReady(r) { this.send({ t: 'ready', r }); }
  canStart() { return false; }
  start() { return false; }
  update() {}

  setInput(inp) {
    const m = encode(inp);
    if (m !== this.lastMask) { this.lastMask = m; this.send({ t: 'in', m }); }
  }

  snapshot() { return this.cur; }

  /** Interpolate positions between the last two snapshots so 20 Hz looks smooth. */
  getPlayers(now) {
    if (!this.cur) return [];
    if (!this.prev || this.cur.m !== this.prev.m) return this.cur.p;
    const span = Math.max(1, this.curT - this.prevT);
    const a = Math.max(0, Math.min(1, (now - this.curT) / span));
    const before = new Map(this.prev.p.map(p => [p.s, p]));
    return this.cur.p.map(p => {
      const o = before.get(p.s);
      if (!o || Math.abs(p.x - o.x) > 300 || Math.abs(p.y - o.y) > 300) return p; // respawn/teleport
      return { ...p, x: o.x + (p.x - o.x) * a, y: o.y + (p.y - o.y) * a };
    });
  }

  leave() { if (this.net) this.net.close(); }
}
