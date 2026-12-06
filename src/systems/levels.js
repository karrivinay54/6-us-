// Level data. `world` is sent to guests and drawn by WorldScene; the rest is host-only.
import { GAMES } from '../games/index.js';

const G = 480; // ground line

export function hubLevel() {
  const doors = GAMES.map((g, i) => ({ id: g.id, x: 450 + i * 500, y: G, name: g.name, icon: g.icon, available: g.available }));
  return {
    world: {
      theme: 'hub', W: 1800, H: 540,
      plats: [
        { x: 0, y: G, w: 1800, h: 60 },
        { x: 200, y: 380, w: 160, h: 14, oneway: true },
        { x: 700, y: 350, w: 200, h: 14, oneway: true },
        { x: 1200, y: 380, w: 160, h: 14, oneway: true }
      ],
      doors
    },
    spawn: i => ({ x: 200 + i * 60, y: G })
  };
}

export function runLevel() {
  const P = (x, w) => ({ x, y: G, w, h: 60 });
  const F = (x, y) => ({ x, y, w: 120, h: 18, oneway: true });
  return {
    world: {
      theme: 'run', W: 4800, H: 540,
      plats: [P(0, 900), P(1060, 640), P(1860, 640), F(2600, 420), F(2820, 380), F(3040, 420), P(3300, 700), P(4160, 640)],
      spikes: [{ x: 1350, y: 464, w: 60, h: 16 }, { x: 3450, y: 464, w: 60, h: 16 }, { x: 4350, y: 464, w: 60, h: 16 }],
      checkpoints: [40, 1100, 1900, 3350, 4180],
      finishX: 4600
    },
    saws: [
      { cx: 2180, cy: 456, ax: 200, ay: 0, sp: 1.6, ph: 0 },
      { cx: 3760, cy: 456, ax: 150, ay: 0, sp: 2.1, ph: 1 }
    ],
    spawn: i => ({ x: 40 + i * 20, y: G })
  };
}

export function brawlLevel() {
  return {
    world: {
      theme: 'brawl', W: 960, H: 540, fixedCam: true,
      plats: [
        { x: 180, y: 400, w: 600, h: 60 },
        { x: 230, y: 290, w: 160, h: 14, oneway: true },
        { x: 570, y: 290, w: 160, h: 14, oneway: true },
        { x: 400, y: 190, w: 160, h: 14, oneway: true }
      ]
    },
    spawn: i => ({ x: 260 + i * 80, y: 400 })
  };
}

export const LEVELS = { hub: hubLevel, 'chaos-run': runLevel, 'friend-vs-friend': brawlLevel };
