// DOM screens: menu -> lobby (pick character, ready) -> game (Phaser canvas + touch controls).
import Phaser from 'phaser';
import { go, register } from '../app/router.js';
import { state } from '../app/state.js';
import { HostSession, ClientSession } from '../net/Session.js';
import { cleanCode } from '../net/Net.js';
import { CHARACTERS, CHAR_BY_ID } from '../characters/characterData.js';
import { avatarURL } from '../characters/pixelCharacter.js';
import { InputManager } from '../systems/InputManager.js';
import { audio } from '../systems/AudioManager.js';
import { WorldScene } from '../scenes/WorldScene.js';
import { VIEW_W, VIEW_H } from '../core/config.js';

const h = html => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function dropSession(msg) {
  const s = state.session; state.session = null; state.notice = msg || '';
  if (s) s.leave();
  go('menu');
}

// ------------------------------------------------------------------ menu
const menu = {
  mount(root) {
    const notice = state.notice; state.notice = '';
    const room = cleanCode(new URLSearchParams(location.search).get('room'));
    const el = h(`<div class="screen menu">
      <h1>SIX <span>OF</span> US</h1>
      <p class="tag">2-6 players &middot; online &middot; right in your browser</p>
      <input id="nm" maxlength="12" placeholder="Your name" value="${esc(state.name)}" autocomplete="off">
      <button id="host" class="big">HOST A ROOM</button>
      <div class="or">or join a friend</div>
      <div class="row"><input id="code" maxlength="4" placeholder="CODE" value="${room}" autocapitalize="characters" autocomplete="off"><button id="join">JOIN</button></div>
      <p id="msg" class="msg">${esc(notice)}</p>
      <label class="snd"><input type="checkbox" id="snd" ${state.settings.sound ? 'checked' : ''}> Sound</label>
    </div>`);
    root.append(el);
    const $ = q => el.querySelector(q);
    const say = t => { $('#msg').textContent = t; };
    let busy = false;
    const run = async (make, act) => {
      if (busy) return;
      busy = true; audio.unlock(); say('Connecting...');
      state.setName($('#nm').value.trim());
      let s;
      try { s = make(); await act(s); state.session = s; go('lobby'); }
      catch (e) { if (s) s.leave(); say(e.message || String(e)); busy = false; }
    };
    $('#host').onclick = () => run(() => new HostSession({ name: state.name }), s => s.open());
    $('#join').onclick = () => run(() => new ClientSession({ name: state.name }), s => s.join($('#code').value));
    $('#snd').onchange = e => state.setSound(e.target.checked);
  }
};

// ------------------------------------------------------------------ lobby
const lobby = {
  mount(root) {
    const s = state.session;
    if (!s) { go('menu'); return; }
    const el = h('<div class="screen lobby"></div>');
    root.append(el);

    const draw = () => {
      const me = s.roster.find(r => r.slot === s.slot) || {};
      const taken = new Map(s.roster.filter(r => r.charId).map(r => [r.charId, r.slot]));
      const isHost = s.role === 'host';
      const can = isHost && s.canStart();
      el.innerHTML = `
        <div class="top"><div class="room">ROOM <b>${esc(s.code)}</b></div>
          <button id="copy" class="ghost">Copy invite link</button><button id="leave" class="ghost">Leave</button></div>
        <h2>Pick your fighter</h2>
        <div class="chars">${CHARACTERS.map(c => {
          const t = taken.get(c.id);
          const cls = t === s.slot ? 'sel' : t !== undefined ? 'taken' : '';
          return `<button class="char ${cls}" data-c="${c.id}" ${t !== undefined && t !== s.slot ? 'disabled' : ''} style="--c:${c.color}">
            <img src="${avatarURL(c, 5)}" alt=""><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></button>`;
        }).join('')}</div>
        <h2>Players (${s.roster.length}/6)</h2>
        <div class="roster">${s.roster.map(r => {
          const ch = r.charId ? CHAR_BY_ID.get(r.charId) : null;
          return `<div class="pl ${r.ready ? 'rdy' : ''}"><img src="${ch ? avatarURL(ch, 3) : ''}" alt=""><span style="color:${ch ? ch.color : '#b8b5cc'}">${esc(r.name)}</span>
            <em>${r.host ? 'HOST' : ''}${r.slot === s.slot ? ' (you)' : ''}</em><i>${r.inGame ? 'IN GAME' : r.ready ? 'READY' : r.charId ? 'picking...' : 'choosing'}</i></div>`;
        }).join('')}</div>
        <div class="bar">
          <button id="ready" ${me.charId && !me.inGame ? '' : 'disabled'} class="${me.ready ? 'on' : ''}">${me.ready ? 'READY ✓' : 'READY?'}</button>
          ${isHost ? `<button id="start" class="big" ${can ? '' : 'disabled'}>START</button>` : ''}
        </div>
        <p class="hint">${s.started ? 'Game in progress - pick a fighter and press READY to jump in.'
          : isHost ? (can ? 'Everyone is ready. Start when you like!' : `Need at least ${s.minPlayers} players, and everybody ready.`)
          : 'Waiting for the host to start...'}</p>`;
      el.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => s.pick(b.dataset.c); });
      el.querySelector('#ready').onclick = () => s.setReady(!me.ready);
      const st = el.querySelector('#start'); if (st) st.onclick = () => s.start();
      el.querySelector('#leave').onclick = () => dropSession('');
      el.querySelector('#copy').onclick = async e => {
        const url = `${location.origin}${location.pathname}?room=${s.code}`;
        try { await navigator.clipboard.writeText(url); e.target.textContent = 'Copied!'; } catch { e.target.textContent = s.code; }
      };
    };
    draw();
    const offs = [
      s.on('lobby', draw),
      s.on('enter', () => go('game')),
      s.on('closed', m => dropSession(m))
    ];
    return () => offs.forEach(f => f());
  }
};

// ------------------------------------------------------------------ game
const game = {
  mount(root) {
    const s = state.session;
    if (!s) { go('menu'); return; }
    const input = new InputManager(); input.attach();
    const el = h(`<div class="screen gamewrap"><div id="cv"></div><button class="leave" id="lv">✕</button>
      <div class="touch">
        <div class="dpad"><button data-k="l">◀</button><button data-k="r">▶</button></div>
        <div class="acts"><button data-k="a">PUNCH</button><button data-k="i">ACT</button><button data-k="j">JUMP</button></div>
      </div></div>`);
    root.append(el);

    el.querySelectorAll('[data-k]').forEach(b => {
      const k = b.dataset.k, on = e => { e.preventDefault(); input.setTouch(k, 1); }, off = () => input.setTouch(k, 0);
      b.addEventListener('pointerdown', on);
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => b.addEventListener(t, off));
      b.addEventListener('contextmenu', e => e.preventDefault());
    });
    el.querySelector('#lv').onclick = () => dropSession('');

    const g = new Phaser.Game({
      type: Phaser.AUTO, parent: el.querySelector('#cv'), width: VIEW_W, height: VIEW_H,
      backgroundColor: '#0b0a13', pixelArt: true, audio: { noAudio: true },
      input: { keyboard: false, gamepad: false, mouse: false, touch: false },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: [WorldScene],
      callbacks: { preBoot: gm => { gm.registry.set('session', s); gm.registry.set('input', input); } }
    });
    const off = s.on('closed', m => dropSession(m));
    return () => { off(); input.detach(); g.destroy(true); };
  }
};

export function registerScreens() {
  register('menu', menu); register('lobby', lobby); register('game', game);
}
