// ONE scene renders every mode (hub, Chaos Run, Friend vs Friend, ...).
// It never simulates anything: it draws the static `world` + the latest `snapshot`
// that the Session gives it. Host and guests therefore see exactly the same thing.
import Phaser from 'phaser';
import { CHARACTERS, CHAR_BY_ID } from '../characters/characterData.js';
import { ensureTextures, SPRITE_SCALE, SPRITE_H } from '../characters/pixelCharacter.js';
import { GAME_BY_ID } from '../games/index.js';
import { audio } from '../systems/AudioManager.js';
import { POINTS, VIEW_W, VIEW_H } from '../core/config.js';

const FONT = '"Barlow Condensed", Impact, "Arial Narrow", sans-serif';
const THEMES = {
  hub:   { sky: [0x1b1535, 0x3a2467], far: 0x261c4a, plat: 0x43308a, top: 0x9b6cff },
  run:   { sky: [0x0b2a36, 0x1d6b73], far: 0x123f4a, plat: 0x1d7a72, top: 0x42e8f5 },
  brawl: { sky: [0x2e1410, 0x7d3320], far: 0x4a2016, plat: 0xa84a26, top: 0xffb86b }
};
const hex = s => parseInt(s.replace('#', ''), 16);
const rng = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

export class WorldScene extends Phaser.Scene {
  constructor() { super('world'); }

  create() {
    this.session = this.registry.get('session');
    this.pad = this.registry.get('input');
    ensureTextures(this, CHARACTERS);

    const px = this.make.graphics({ x: 0, y: 0, add: false });
    px.fillStyle(0xffffff).fillRect(0, 0, 3, 3);
    px.generateTexture('px', 3, 3); px.destroy();
    this.fx = this.add.particles(0, 0, 'px', {
      speed: { min: 80, max: 320 }, lifespan: { min: 250, max: 550 },
      scale: { start: 2, end: 0 }, gravityY: 500, emitting: false
    }).setDepth(50);

    this.statics = []; this.doorUI = new Map(); this.ents = new Map();
    this.builtVersion = -1; this.lastEv = null; this.lastCount = null;
    this.hudText = new Map(); this.hudUsed = new Set();
    this.hudG = this.add.graphics().setScrollFactor(0).setDepth(99);
    this.cameras.main.setBackgroundColor('#0b0a13');
  }

  // ------------------------------------------------------------------ frame
  update(time, delta) {
    const s = this.session;
    s.setInput(this.pad.read());
    s.update(delta);
    const w = s.world, snap = s.snapshot();
    if (!w || !snap) return;
    if (w.v !== this.builtVersion) this.buildWorld(w);

    const R = new Map(s.roster.map(r => [r.slot, r]));
    this.syncPlayers(s.getPlayers(performance.now()), R, w, time);
    this.syncObjects(snap.o || []);
    this.handleEvents(snap);
    this.drawHud(snap, R, w);
  }

  // ------------------------------------------------------------------ static world
  buildWorld(w) {
    this.statics.forEach(o => o.destroy()); this.statics = [];
    this.ents.forEach(e => e.root.destroy()); this.ents.clear();
    this.objs = [];
    this.doorUI.forEach(u => { u.lock.destroy(); u.prompt.destroy(); }); this.doorUI.clear();
    this.builtVersion = w.v; this.lastCount = null; this.following = null;
    const add = o => { this.statics.push(o); return o; };
    const T = THEMES[w.theme] || THEMES.hub;
    const cam = this.cameras.main;
    cam.stopFollow(); cam.setBounds(0, 0, w.W, w.H); cam.setScroll(0, 0);

    const sky = add(this.add.graphics().setDepth(-30));
    sky.fillGradientStyle(T.sky[0], T.sky[0], T.sky[1], T.sky[1], 1).fillRect(0, 0, w.W, w.H);

    const far = add(this.add.graphics().setDepth(-20).setScrollFactor(0.35));
    far.fillStyle(T.far, 1);
    const rnd = rng(w.W + 7);
    for (let x = 0; x < w.W * 0.35 + VIEW_W;) {
      const bw = 40 + rnd() * 70, bh = 80 + rnd() * 200;
      far.fillRect(x, w.H - bh - 40, bw, bh + 40);
      x += bw + 4 + rnd() * 14;
    }

    const pg = add(this.add.graphics().setDepth(-5));
    for (const p of w.plats) {
      if (p.oneway) {
        pg.fillStyle(T.top, 1).fillRect(p.x, p.y, p.w, 5);
        pg.fillStyle(T.plat, 1).fillRect(p.x, p.y + 5, p.w, p.h - 5);
      } else {
        pg.fillStyle(T.plat, 1).fillRect(p.x, p.y, p.w, p.h);
        pg.fillStyle(T.top, 1).fillRect(p.x, p.y, p.w, 6);
        pg.fillStyle(0x000000, 0.18);
        for (let x = p.x + 24; x < p.x + p.w; x += 48) pg.fillRect(x, p.y + 14, 2, Math.min(p.h - 14, 40));
      }
    }

    if (w.spikes) {
      const sg = add(this.add.graphics().setDepth(-4));
      sg.fillStyle(0xff5d73, 1);
      for (const s of w.spikes) for (let i = 0; i < s.w; i += 12) {
        sg.fillTriangle(s.x + i, s.y + s.h, s.x + i + 6, s.y, s.x + i + 12, s.y + s.h);
      }
    }
    if (w.checkpoints) {
      const cg = add(this.add.graphics().setDepth(-4));
      w.checkpoints.forEach((x, i) => {
        if (i === 0) return;
        cg.fillStyle(0xdddddd, 1).fillRect(x, 410, 3, 70);
        cg.fillStyle(0x42e8f5, 1).fillTriangle(x + 3, 410, x + 3, 430, x + 28, 420);
      });
    }
    if (w.finishX) {
      const fg = add(this.add.graphics().setDepth(-4));
      fg.fillStyle(0xffffff, 1).fillRect(w.finishX, 330, 4, 150);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
        fg.fillStyle((r + c) % 2 ? 0x111111 : 0xffffff, 1).fillRect(w.finishX + 4 + c * 8, 330 + r * 8, 8, 8);
      }
      add(this.add.text(w.finishX + 30, 300, 'FINISH', { fontFamily: FONT, fontSize: '28px', color: '#ffffff', fontStyle: '800' }).setOrigin(0.5).setDepth(-3));
    }
    if (w.doors) {
      const dg = add(this.add.graphics().setDepth(-4));
      for (const d of w.doors) {
        const col = d.available ? 0x9b6cff : 0x4b4660;
        dg.fillStyle(0x120f22, 1).fillRect(d.x - 35, d.y - 100, 70, 100);
        dg.lineStyle(4, col, 1).strokeRect(d.x - 35, d.y - 100, 70, 100);
        dg.fillStyle(col, 0.25).fillRect(d.x - 31, d.y - 96, 62, 92);
        add(this.add.text(d.x, d.y - 62, d.icon, { fontSize: '32px' }).setOrigin(0.5).setDepth(-3).setAlpha(d.available ? 1 : 0.4));
        add(this.add.text(d.x, d.y - 120, d.name.toUpperCase(), { fontFamily: FONT, fontSize: '22px', color: d.available ? '#ffffff' : '#7c7890', fontStyle: '800', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(-3));
        if (!d.available) add(this.add.text(d.x, d.y - 100, 'SOON', { fontFamily: FONT, fontSize: '14px', color: '#9b97ad', fontStyle: '700' }).setOrigin(0.5).setDepth(-3));
        this.doorUI.set(d.id, {
          lock: this.add.text(d.x, d.y - 28, '🔒', { fontSize: '22px' }).setOrigin(0.5).setDepth(2).setVisible(false),
          prompt: this.add.text(d.x, d.y - 152, '', { fontFamily: FONT, fontSize: '20px', color: '#42e8f5', fontStyle: '800', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(60).setVisible(false)
        });
      }
    }
  }

  // ------------------------------------------------------------------ players
  makeEnt(slot, info) {
    const ch = CHAR_BY_ID.get(info.charId);
    const spr = this.add.image(0, 0, `${ch.id}:idle`).setOrigin(0.5, (SPRITE_H - 1) / SPRITE_H).setScale(SPRITE_SCALE);
    const name = this.add.text(0, -66, info.name, {
      fontFamily: FONT, fontSize: '16px', color: ch.color, fontStyle: '800', stroke: '#000', strokeThickness: 4
    }).setOrigin(0.5);
    const parts = [spr, name];
    if (slot === this.session.slot) {
      parts.push(this.add.text(0, -84, '▼', { fontFamily: FONT, fontSize: '16px', color: '#ffffff' }).setOrigin(0.5));
    }
    const root = this.add.container(0, 0, parts).setDepth(10);
    return { root, spr, name, charId: ch.id };
  }

  syncPlayers(list, R, w, time) {
    const seen = new Set();
    const frameTick = Math.floor(time / 110) % 2;
    for (const p of list) {
      const info = R.get(p.s);
      if (!info || !info.charId) continue;
      seen.add(p.s);
      let e = this.ents.get(p.s);
      if (!e) { e = this.makeEnt(p.s, info); this.ents.set(p.s, e); }
      const frame = p.a === 'run' ? `run${frameTick}` : p.a === 'jump' || p.a === 'fall' ? 'jump'
        : p.a === 'punch' ? 'punch' : p.a === 'hurt' ? 'hurt' : 'idle';
      e.spr.setTexture(`${e.charId}:${frame}`).setFlipX(p.f < 0);
      e.root.setPosition(p.x, p.y);
      e.root.setVisible(p.a !== 'dead' && !p.ko);
      e.root.setAlpha(p.iv && Math.floor(time / 80) % 2 ? 0.35 : 1);
    }
    for (const [slot, e] of this.ents) if (!seen.has(slot)) { e.root.destroy(); this.ents.delete(slot); if (this.following === e) this.following = null; }

    if (!w.fixedCam) {
      const target = this.ents.get(this.session.slot) || this.ents.values().next().value;
      if (target && this.following !== target) {
        this.cameras.main.startFollow(target.root, true, 0.1, 0.1);
        this.following = target;
      }
    }
    this.spectating = !this.ents.has(this.session.slot);
  }

  syncObjects(objs) {
    while (this.objs.length < objs.length) {
      this.objs.push(this.add.star(0, 0, 8, 10, 20, 0xe8e8f0).setStrokeStyle(2, 0x222233).setDepth(8));
    }
    this.objs.forEach((o, i) => {
      const d = objs[i];
      if (!d) { o.setVisible(false); return; }
      o.setVisible(true).setPosition(d.x, d.y).setAngle(o.angle + 14);
    });
  }

  // ------------------------------------------------------------------ events / fx
  handleEvents(snap) {
    const evs = snap.ev || [];
    if (this.lastEv === null) { this.lastEv = evs.reduce((m, e) => Math.max(m, e.id), 0); }
    for (const e of evs) {
      if (e.id <= this.lastEv) continue;
      this.lastEv = e.id;
      const mine = e.s === this.session.slot;
      switch (e.k) {
        case 'hit': this.burst(e.x, e.y, 14, 0xfff3b0); this.cameras.main.shake(90, 0.004); audio.play('hit'); break;
        case 'ko': this.burst(e.x, e.y, 36, 0xff5d73); this.cameras.main.shake(260, 0.012); audio.play('ko'); break;
        case 'die': this.burst(e.x, e.y, 24, 0xff5d73); audio.play('die'); break;
        case 'goal': this.burst(e.x, e.y - 20, 40, 0xffd166); audio.play('goal'); break;
        case 'swing': if (mine) audio.play('swing'); break;
        case 'jump': if (mine) audio.play('jump'); break;
        case 'checkpoint': if (mine) audio.play('checkpoint'); break;
        case 'go': audio.play('go'); break;
        case 'finish': audio.play('finish'); break;
        case 'deny': audio.play('deny'); break;
      }
    }
  }

  burst(x, y, n, color) {
    if (this.fx.setParticleTint) this.fx.setParticleTint(color);
    this.fx.explode(n, x, y);
  }

  // ------------------------------------------------------------------ HUD
  t(key, x, y, str, style = {}, origin = [0, 0]) {
    let t = this.hudText.get(key);
    if (!t) {
      t = this.add.text(0, 0, '', { fontFamily: FONT, fontStyle: '800', color: '#ffffff', stroke: '#000', strokeThickness: 4, ...style })
        .setScrollFactor(0).setDepth(100);
      this.hudText.set(key, t);
    }
    t.setOrigin(origin[0], origin[1]).setPosition(x, y).setVisible(true);
    if (t.text !== str) t.setText(str);
    if (style.fontSize && t.style.fontSize !== style.fontSize) t.setFontSize(style.fontSize);
    if (style.color && t.style.color !== style.color) t.setColor(style.color);
    this.hudUsed.add(key);
    return t;
  }

  drawHud(snap, R, w) {
    const g = this.hudG; g.clear(); this.hudUsed.clear();
    const s = this.session, me = s.slot;
    const sc = snap.sc || {};
    const C = slot => { const r = R.get(slot); return r && r.charId ? CHAR_BY_ID.get(r.charId).color : '#ffffff'; };
    const N = slot => (R.get(slot) ? R.get(slot).name : '?');

    if (snap.m === 'hub') {
      this.t('room', 16, 12, `ROOM  ${s.code}`, { fontSize: '26px', color: '#42e8f5' });
      this.t('cnt', 16, 42, `${snap.cnt} PLAYER${snap.cnt === 1 ? '' : 'S'} IN THE HUB`, { fontSize: '16px', color: '#b8b5cc' });
      const rows = [...R.values()].filter(r => r.inGame).sort((a, b) => (sc[b.slot] || 0) - (sc[a.slot] || 0));
      this.t('sbh', VIEW_W - 16, 12, 'SCOREBOARD', { fontSize: '16px', color: '#9b97ad' }, [1, 0]);
      rows.forEach((r, i) => this.t('sb' + i, VIEW_W - 16, 34 + i * 24, `${r.name}   ${sc[r.slot] || 0}`, { fontSize: '20px', color: C(r.slot) }, [1, 0]));
      const host = s.role === 'host';
      const hint = snap.lock ? `NEED ${snap.need} PLAYERS TO START A GAME`
        : host ? 'WALK TO A DOOR AND PRESS  E / ACT  TO PLAY' : 'THE HOST PICKS THE GAME...';
      this.t('hint', VIEW_W / 2, VIEW_H - 22, hint, { fontSize: '20px', color: snap.lock ? '#ff9aa8' : '#ffffff' }, [0.5, 1]);
      this.doorUI.forEach((u, id) => {
        u.lock.setVisible(snap.lock);
        const door = (w.doors || []).find(d => d.id === id) || { available: false };
        if (host && snap.hn === id) {
          u.prompt.setText(!door.available ? 'COMING SOON' : snap.lock ? 'NEED MORE PLAYERS' : 'PRESS  E / ACT').setVisible(true);
        } else u.prompt.setVisible(false);
      });
    } else {
      const meta = GAME_BY_ID.get(snap.m);
      this.t('title', 16, 12, meta ? meta.name.toUpperCase() : '', { fontSize: '22px', color: '#9b6cff' });
      if (snap.ph === 'play') this.t('timer', VIEW_W / 2, 10, String(Math.ceil(snap.tm)), { fontSize: '40px' }, [0.5, 0]);

      // race progress bar
      if (snap.p.some(p => p.pr !== undefined)) {
        const x0 = 300, x1 = 660, y = 62;
        g.fillStyle(0x000000, 0.45).fillRoundedRect(x0 - 10, y - 8, x1 - x0 + 20, 16, 8);
        for (const p of snap.p) {
          g.fillStyle(hex(C(p.s)), 1).fillCircle(x0 + (x1 - x0) * (p.pr / 1000), y, p.s === me ? 8 : 6);
        }
        this.t('flag', x1 + 22, y, '🏁', { fontSize: '18px' }, [0.5, 0.5]);
      }
      // brawl stock cards
      if (snap.p.some(p => p.st !== undefined)) {
        const n = snap.p.length, cw = 150, x0 = (VIEW_W - n * cw) / 2;
        snap.p.forEach((p, i) => {
          const x = x0 + i * cw + cw / 2;
          g.fillStyle(0x000000, 0.5).fillRoundedRect(x - 68, VIEW_H - 70, 136, 58, 10);
          this.t('bn' + i, x, VIEW_H - 66, N(p.s), { fontSize: '15px', color: C(p.s) }, [0.5, 0]);
          this.t('bd' + i, x - 56, VIEW_H - 46, `${p.dm}%`, { fontSize: '26px' }, [0, 0]);
          this.t('bs' + i, x + 60, VIEW_H - 42, '●'.repeat(Math.max(0, p.st)), { fontSize: '16px', color: C(p.s) }, [1, 0]);
        });
      }
      // countdown
      if (snap.ph === 'countdown') {
        const n = Math.ceil(snap.tm);
        if (n !== this.lastCount) { this.lastCount = n; if (n > 0) audio.play('beep'); }
        this.t('count', VIEW_W / 2, VIEW_H / 2 - 20, String(n), { fontSize: '140px', strokeThickness: 8 }, [0.5, 0.5]);
        this.t('cdh', VIEW_W / 2, VIEW_H / 2 + 60, meta ? meta.description.toUpperCase() : '', { fontSize: '24px', color: '#42e8f5' }, [0.5, 0.5]);
      }
      // results
      if (snap.ph === 'results' && snap.ord) {
        g.fillStyle(0x000000, 0.62).fillRect(0, 0, VIEW_W, VIEW_H);
        this.t('rt', VIEW_W / 2, 70, 'RESULTS', { fontSize: '56px', color: '#ffd166' }, [0.5, 0]);
        snap.ord.forEach((slot, i) => {
          this.t('r' + i, VIEW_W / 2, 150 + i * 46, `${i + 1}.  ${N(slot)}   +${POINTS[i] ?? 1}   (${sc[slot] || 0})`,
            { fontSize: i === 0 ? '34px' : '28px', color: C(slot) }, [0.5, 0]);
        });
        this.t('rb', VIEW_W / 2, VIEW_H - 40, 'BACK TO THE HUB...', { fontSize: '18px', color: '#b8b5cc' }, [0.5, 1]);
      }
    }
    if (this.spectating) this.t('spec', VIEW_W / 2, VIEW_H - 22, 'SPECTATING - YOU JOIN WHEN THE ROUND ENDS', { fontSize: '18px', color: '#ffd166' }, [0.5, 1]);
    for (const [k, t] of this.hudText) if (!this.hudUsed.has(k)) t.setVisible(false);
  }
}
