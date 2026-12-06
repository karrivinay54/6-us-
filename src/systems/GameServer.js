// Authoritative simulation. Runs ONLY on the host; pure JS (no DOM / Phaser) so it can be tested in Node.
// Modes: 'hub' (free roam, host opens doors), 'chaos-run' (race), 'friend-vs-friend' (brawl).
import { POINTS, MIN_PLAYERS, MAX_PLAYERS } from '../core/config.js';
import { CHAR_BY_ID } from '../characters/characterData.js';
import { GAME_BY_ID } from '../games/index.js';
import { LEVELS } from './levels.js';

const HW = 14, HH = 48, GRAV = 2300, JUMP = 780, SPEED = 300, MAXFALL = 1100;
const ZERO = { l: 0, r: 0, j: 0, a: 0, i: 0 };
const r1 = v => Math.round(v * 10) / 10;
const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
const overlap = (p, b) => p.x + HW > b.x && p.x - HW < b.x + b.w && p.y > b.y && p.y - HH < b.y + b.h;

export class GameServer {
  constructor({ minPlayers = MIN_PLAYERS } = {}) {
    this.minPlayers = minPlayers;
    this.roster = new Map();   // slot -> {slot,name,charId,ready,inGame,host}
    this.players = new Map();  // slot -> sim state
    this.inputs = new Map();
    this.scores = new Map();
    this.started = false; this.lobbyDirty = false; this.hostSlot = -1;
    this.clock = 0; this.evId = 0; this.events = []; this.worldVersion = 0;
    this.ord = null; this.hubNear = null; this.elim = [];
    this.setLevel('hub');
    this.phase = 'play'; this.tm = 0;
  }

  // ------------------------------------------------------------ lobby API
  addPlayer(name, isHost = false) {
    if (this.roster.size >= MAX_PLAYERS) return -1;
    let slot = 0; while (this.roster.has(slot)) slot++;
    let n = String(name || '').trim().slice(0, 12) || `Player ${slot + 1}`;
    const names = new Set([...this.roster.values()].map(r => r.name));
    if (names.has(n)) n = `${n.slice(0, 10)}${slot + 1}`;
    this.roster.set(slot, { slot, name: n, charId: null, ready: false, inGame: false, host: !!isHost });
    this.scores.set(slot, 0);
    if (isHost) this.hostSlot = slot;
    this.lobbyDirty = true;
    return slot;
  }
  removePlayer(slot) {
    this.roster.delete(slot); this.players.delete(slot); this.inputs.delete(slot); this.scores.delete(slot);
    this.lobbyDirty = true;
  }
  rosterList() { return [...this.roster.values()].sort((a, b) => a.slot - b.slot).map(r => ({ ...r })); }
  scoresObj() { return Object.fromEntries(this.scores); }

  pick(slot, charId) {
    const r = this.roster.get(slot);
    if (!r || r.inGame || !CHAR_BY_ID.has(charId)) return;
    for (const o of this.roster.values()) if (o.slot !== slot && o.charId === charId) return;
    r.charId = charId; r.ready = false; this.lobbyDirty = true;
  }
  setReady(slot, v) {
    const r = this.roster.get(slot);
    if (!r || r.inGame) return;
    r.ready = !!v && !!r.charId; this.lobbyDirty = true;
  }
  canStart() {
    if (this.started || this.roster.size < this.minPlayers) return false;
    for (const r of this.roster.values()) if (!r.ready || !r.charId) return false;
    return true;
  }
  start() {
    if (!this.canStart()) return null;
    this.started = true;
    const slots = [];
    for (const r of this.roster.values()) { r.inGame = true; slots.push(r.slot); }
    this.setLevel('hub'); this.spawnAll();
    this.lobbyDirty = true;
    return slots;
  }
  enterLate(slot) {
    const r = this.roster.get(slot);
    if (!this.started || !r || r.inGame || !r.ready || !r.charId) return false;
    r.inGame = true;
    if (this.mode === 'hub') this.spawn(slot, this.inGameSlots().indexOf(slot));
    this.lobbyDirty = true;
    return true;
  }
  inGameSlots() { return [...this.roster.values()].filter(r => r.inGame).map(r => r.slot).sort((a, b) => a - b); }

  setInput(slot, i) {
    this.inputs.set(slot, { l: i.l ? 1 : 0, r: i.r ? 1 : 0, j: i.j ? 1 : 0, a: i.a ? 1 : 0, i: i.i ? 1 : 0 });
  }

  // ------------------------------------------------------------ levels / spawning
  setLevel(mode) {
    this.mode = mode; this.level = LEVELS[mode]();
    this.world = { ...this.level.world, v: ++this.worldVersion };
    this.objs = []; this.ord = null;
  }
  spawnAll() {
    this.players.clear();
    this.inGameSlots().forEach((s, i) => this.spawn(s, i));
  }
  spawn(slot, idx) {
    const r = this.roster.get(slot); const ch = CHAR_BY_ID.get(r.charId);
    const pos = this.level.spawn(idx);
    this.players.set(slot, {
      s: slot, ch, x: pos.x, y: pos.y, vx: 0, vy: 0, f: 1, on: false, coy: 0, buf: 0, cut: false,
      pj: 0, pa: 0, pi: 0, act: '', actT: 0, atkCd: 0, didHit: true, hurtT: 0, iv: 0.8, respT: 0,
      ko: false, cp: 0, fin: -1, best: 0, st: 3, dm: 0, anim: 'idle'
    });
  }

  startGame(id) {
    const meta = GAME_BY_ID.get(id);
    if (!meta || !meta.available || this.mode !== 'hub') return false;
    this.setLevel(id); this.spawnAll();
    this.phase = 'countdown'; this.tm = 3; this.limit = meta.limit;
    this.playClock = 0; this.firstFin = -1; this.elim = [];
    if (id === 'chaos-run') this.objs = this.level.saws.map(() => ({ x: 0, y: 0 }));
    this.updateSaws();
    this.lobbyDirty = true;
    return true;
  }
  returnHub() {
    this.setLevel('hub'); this.phase = 'play'; this.spawnAll();
    this.lobbyDirty = true;
  }

  // ------------------------------------------------------------ events
  ev(k, s = -1, x = 0, y = 0) { this.events.push({ id: ++this.evId, k, s, x: r1(x), y: r1(y), t: this.clock }); }

  // ------------------------------------------------------------ main step
  step(dt) {
    this.clock += dt;
    this.events = this.events.filter(e => this.clock - e.t < 1.5);
    const playing = this.mode === 'hub' || this.phase === 'play';

    if (this.mode !== 'hub') {
      if (this.phase === 'countdown') {
        this.tm -= dt;
        if (this.tm <= 0) { this.phase = 'play'; this.tm = this.limit; this.ev('go'); }
      } else if (this.phase === 'play') {
        this.tm -= dt; this.playClock += dt;
      } else if (this.phase === 'results') {
        this.tm -= dt;
        if (this.tm <= 0) { this.returnHub(); return; }
      }
      if (this.mode === 'chaos-run') this.updateSaws();
    }

    for (const p of this.players.values()) this.stepPlayer(p, dt, playing);

    if (this.mode === 'hub') this.stepHub();
    else if (this.phase === 'play') {
      if (this.mode === 'chaos-run') this.checkRaceEnd();
      else this.checkBrawlEnd();
    }
  }

  stepPlayer(p, dt, playing) {
    const inp = playing ? (this.inputs.get(p.s) || ZERO) : ZERO;
    const W = this.world;
    if (p.ko) { p.anim = 'dead'; return; }
    if (p.respT > 0) {
      p.respT -= dt; p.anim = 'dead'; p.pj = inp.j; p.pa = inp.a; p.pi = inp.i;
      if (p.respT <= 0) this.respawn(p);
      return;
    }
    p.iv = Math.max(0, p.iv - dt); p.atkCd = Math.max(0, p.atkCd - dt);
    if (p.hurtT > 0) p.hurtT -= dt;
    const canAct = p.hurtT <= 0;

    // attack
    if (canAct && inp.a && !p.pa && p.atkCd <= 0) { p.act = 'punch'; p.actT = 0.28; p.atkCd = 0.4; p.didHit = false; this.ev('swing', p.s, p.x, p.y); }
    if (p.act === 'punch') {
      p.actT -= dt;
      if (!p.didHit && p.actT < 0.2) { p.didHit = true; if (this.mode === 'friend-vs-friend') this.punch(p); }
      if (p.actT <= 0) p.act = '';
    }
    // horizontal
    const dir = canAct ? inp.r - inp.l : 0;
    if (dir) p.f = dir;
    if (canAct) p.vx = approach(p.vx, dir * SPEED * p.ch.speed * (p.act === 'punch' ? 0.5 : 1), (p.on ? 3200 : 2000) * dt);
    else p.vx = approach(p.vx, 0, (p.on ? 900 : 60) * dt);
    // jump (buffered + coyote + short-hop)
    if (canAct && inp.j && !p.pj) p.buf = 0.12; else p.buf = Math.max(0, p.buf - dt);
    p.coy = p.on ? 0.1 : Math.max(0, p.coy - dt);
    if (p.buf > 0 && p.coy > 0) { p.vy = -JUMP * p.ch.jump; p.on = false; p.coy = 0; p.buf = 0; p.cut = false; this.ev('jump', p.s, p.x, p.y); }
    if (canAct && !inp.j && p.vy < -250 && !p.cut) { p.vy *= 0.5; p.cut = true; }
    p.vy = Math.min(MAXFALL, p.vy + GRAV * dt);

    // move + collide
    p.x += p.vx * dt;
    for (const b of W.plats) {
      if (b.oneway || !overlap(p, b)) continue;
      if (p.vx > 0) p.x = b.x - HW; else if (p.vx < 0) p.x = b.x + b.w + HW;
      p.vx = 0;
    }
    const prev = p.y; p.y += p.vy * dt; p.on = false;
    for (const b of W.plats) {
      if (!overlap(p, b)) continue;
      if (p.vy >= 0) { if (b.oneway && prev > b.y + 0.5) continue; p.y = b.y; p.vy = 0; p.on = true; }
      else if (!b.oneway) { p.y = b.y + b.h + HH; p.vy = 0; }
    }
    if (this.mode !== 'friend-vs-friend') p.x = Math.max(HW, Math.min(W.W - HW, p.x));

    p.pj = inp.j; p.pa = inp.a; p.pi = inp.i;
    p.anim = p.hurtT > 0 ? 'hurt' : p.act === 'punch' ? 'punch'
      : !p.on ? (p.vy < 0 ? 'jump' : 'fall') : Math.abs(p.vx) > 25 ? 'run' : 'idle';

    if (this.phase === 'play') {
      if (this.mode === 'chaos-run') this.stepRun(p);
      else if (this.mode === 'friend-vs-friend') this.stepBrawl(p);
    }
  }

  respawn(p) {
    p.vx = p.vy = 0; p.act = ''; p.hurtT = 0; p.on = false;
    if (this.mode === 'friend-vs-friend') { p.x = 480 + ((p.s % 3) - 1) * 120; p.y = 100; p.iv = 2; p.dm = 0; }
    else { p.x = this.world.checkpoints[p.cp]; p.y = 480; p.iv = 1.2; }
  }

  // ------------------------------------------------------------ hub
  stepHub() {
    const host = this.players.get(this.hostSlot);
    this.hubNear = null;
    if (!host) return;
    const near = this.world.doors.find(d => Math.abs(host.x - d.x) < 50 && Math.abs(host.y - d.y) < 8);
    if (near) this.hubNear = near.id;
    const inp = this.inputs.get(this.hostSlot) || ZERO;
    const pressed = !!(near && inp.i && !host.pi2);
    host.pi2 = inp.i;
    if (pressed) {
      if (near.available && this.players.size >= this.minPlayers) this.startGame(near.id);
      else this.ev('deny', host.s, host.x, host.y);
    }
  }

  // ------------------------------------------------------------ chaos run
  updateSaws() {
    const t = this.clock;
    if (!this.level.saws) return;
    this.level.saws.forEach((s, i) => {
      this.objs[i].x = r1(s.cx + s.ax * Math.sin(t * s.sp + s.ph));
      this.objs[i].y = r1(s.cy + s.ay * Math.sin(t * s.sp + s.ph));
    });
  }
  die(p) { this.ev('die', p.s, p.x, p.y - 20); p.respT = 0.8; p.vx = p.vy = 0; p.act = ''; }
  stepRun(p) {
    const W = this.world;
    p.best = Math.max(p.best, p.x);
    if (p.fin >= 0) return;
    if (p.y > W.H + 60) return this.die(p);
    if (p.iv <= 0) {
      for (const s of W.spikes) if (p.x + HW > s.x && p.x - HW < s.x + s.w && p.y > s.y + 4) return this.die(p);
      for (const o of this.objs) {
        const cx = Math.max(p.x - HW, Math.min(o.x, p.x + HW)), cy = Math.max(p.y - HH, Math.min(o.y, p.y));
        if ((cx - o.x) ** 2 + (cy - o.y) ** 2 < 16 * 16) return this.die(p);
      }
    }
    for (let i = p.cp + 1; i < W.checkpoints.length; i++) {
      if (p.x >= W.checkpoints[i]) { p.cp = i; this.ev('checkpoint', p.s, p.x, p.y); }
    }
    if (p.x >= W.finishX) {
      p.fin = this.playClock; if (this.firstFin < 0) this.firstFin = this.playClock;
      this.ev('goal', p.s, p.x, p.y);
    }
  }
  checkRaceEnd() {
    const ps = [...this.players.values()];
    const done = ps.length === 0 || ps.every(p => p.fin >= 0)
      || (this.firstFin >= 0 && this.playClock - this.firstFin > 15) || this.tm <= 0;
    if (!done) return;
    const fin = ps.filter(p => p.fin >= 0).sort((a, b) => a.fin - b.fin);
    const rest = ps.filter(p => p.fin < 0).sort((a, b) => b.best - a.best);
    this.endRound([...fin, ...rest].map(p => p.s));
  }

  // ------------------------------------------------------------ brawl
  punch(p) {
    for (const q of this.players.values()) {
      if (q === p || q.ko || q.respT > 0 || q.iv > 0) continue;
      const dx = (q.x - p.x) * p.f;
      if (dx < -5 || dx > HW + 52 || Math.abs(q.y - p.y) > 44) continue;
      q.dm = Math.min(999, q.dm + 9);
      q.vx = p.f * (240 + q.dm * 5.5) * p.ch.power; q.vy = -(260 + q.dm * 2.2);
      q.on = false; q.hurtT = 0.32; q.act = ''; q.f = -p.f;
      this.ev('hit', q.s, q.x, q.y - 30);
    }
  }
  stepBrawl(p) {
    const W = this.world;
    if (p.x < -150 || p.x > W.W + 150 || p.y > W.H + 150 || p.y < -500) {
      this.ev('ko', p.s, Math.max(0, Math.min(W.W, p.x)), Math.max(0, Math.min(W.H, p.y)));
      p.st--; p.vx = p.vy = 0; p.hurtT = 0; p.act = '';
      if (p.st <= 0) { p.ko = true; this.elim.push(p.s); } else p.respT = 1.2;
    }
  }
  checkBrawlEnd() {
    const ps = [...this.players.values()];
    const alive = ps.filter(p => !p.ko);
    if (alive.length > 1 && this.tm > 0) return;
    alive.sort((a, b) => b.st - a.st || a.dm - b.dm);
    this.endRound([...alive.map(p => p.s), ...[...this.elim].reverse().filter(s => this.players.has(s))]);
  }

  // ------------------------------------------------------------ results
  endRound(order) {
    this.phase = 'results'; this.tm = 5;
    this.ord = order.filter(s => this.roster.has(s));
    this.ord.forEach((s, i) => this.scores.set(s, (this.scores.get(s) || 0) + (POINTS[i] ?? 1)));
    this.ev('finish'); this.lobbyDirty = true;
  }

  // ------------------------------------------------------------ snapshot
  snapshot() {
    const hub = this.mode === 'hub', run = this.mode === 'chaos-run', brawl = this.mode === 'friend-vs-friend';
    const p = [...this.players.values()].map(q => {
      const o = { s: q.s, x: r1(q.x), y: r1(q.y), f: q.f, a: q.anim };
      if (q.iv > 0) o.iv = 1;
      if (q.ko) o.ko = 1;
      if (run) o.pr = Math.min(1000, Math.round((q.best / this.world.finishX) * 1000));
      if (brawl) { o.st = q.st; o.dm = q.dm; }
      return o;
    });
    const cnt = this.inGameSlots().length;
    const snap = {
      m: this.mode, p, o: this.objs, sc: this.scoresObj(), cnt,
      ev: this.events.map(e => ({ id: e.id, k: e.k, s: e.s, x: e.x, y: e.y }))
    };
    if (hub) { snap.lock = cnt < this.minPlayers; snap.need = this.minPlayers; snap.hn = this.hubNear; }
    else { snap.ph = this.phase; snap.tm = Math.max(0, r1(this.tm)); if (this.ord) snap.ord = this.ord; }
    return snap;
  }
}
