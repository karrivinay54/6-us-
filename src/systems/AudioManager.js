// Zero-asset sound effects synthesised with WebAudio. (Real audio files can replace these later.)
import { state } from '../app/state.js';

let ctx = null;
const ensure = () => {
  if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
};

function tone(freq, dur, { type = 'square', vol = 0.06, slide = 0, delay = 0 } = {}) {
  const c = ensure(); if (!c || !state.settings.sound) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}

const SFX = {
  jump: () => tone(330, 0.12, { slide: 260 }),
  swing: () => tone(180, 0.08, { type: 'sawtooth', slide: -80, vol: 0.04 }),
  hit: () => { tone(120, 0.16, { type: 'sawtooth', slide: -70, vol: 0.09 }); tone(700, 0.05, { vol: 0.05 }); },
  ko: () => tone(400, 0.5, { type: 'sawtooth', slide: -330, vol: 0.09 }),
  die: () => tone(300, 0.35, { type: 'triangle', slide: -240, vol: 0.09 }),
  checkpoint: () => { tone(523, 0.1); tone(784, 0.14, { delay: 0.1 }); },
  goal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, { delay: i * 0.09 })),
  beep: () => tone(440, 0.12, { vol: 0.07 }),
  go: () => tone(880, 0.3, { vol: 0.08 }),
  deny: () => tone(150, 0.18, { type: 'square', vol: 0.06 }),
  finish: () => [392, 523, 659].forEach((f, i) => tone(f, 0.18, { delay: i * 0.12 }))
};

export const audio = {
  unlock: ensure,
  play(name) { const f = SFX[name]; if (f) f(); }
};
