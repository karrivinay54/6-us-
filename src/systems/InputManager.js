// Unified input: keyboard + gamepad + on-screen touch buttons -> {l,r,j,a,i}
//   l/r = move, j = jump, a = attack/punch, i = interact (host: open a door)
const MAP = {
  l: ['ArrowLeft', 'KeyA'],
  r: ['ArrowRight', 'KeyD'],
  j: ['ArrowUp', 'KeyW', 'Space'],
  a: ['KeyJ', 'KeyX', 'KeyZ', 'KeyK'],
  i: ['KeyE', 'Enter', 'KeyF']
};
const BLOCK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

export class InputManager {
  constructor() {
    this.down = new Set();
    this.touch = { l: 0, r: 0, j: 0, a: 0, i: 0 };
    this.kd = e => {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (BLOCK.has(e.code)) e.preventDefault();
      this.down.add(e.code);
    };
    this.ku = e => this.down.delete(e.code);
    this.clear = () => { this.down.clear(); for (const k in this.touch) this.touch[k] = 0; };
  }
  attach() {
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
    window.addEventListener('blur', this.clear);
    document.addEventListener('visibilitychange', this.clear);
  }
  detach() {
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    window.removeEventListener('blur', this.clear);
    document.removeEventListener('visibilitychange', this.clear);
    this.clear();
  }
  setTouch(k, v) { this.touch[k] = v ? 1 : 0; }

  read() {
    const out = {};
    for (const k in MAP) out[k] = (MAP[k].some(c => this.down.has(c)) || this.touch[k]) ? 1 : 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0, B = i => !!(p.buttons[i] && p.buttons[i].pressed);
      if (ax < -0.4 || B(14)) out.l = 1;
      if (ax > 0.4 || B(15)) out.r = 1;
      if (B(0) || B(12)) out.j = 1;
      if (B(2) || B(1) || B(5)) out.a = 1;
      if (B(3) || B(9)) out.i = 1;
      break;
    }
    return out;
  }
}
