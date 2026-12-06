// Procedural PLACEHOLDER pixel art, so the game is playable before any real art exists.
// Each friend gets a different silhouette (hair/hat/body) + colours from characterData.js.
// When you draw real sprites later, set `sprite` in characterData.js and swap
// ensureTextures() for a spritesheet loader - nothing else in the game changes.
const OUTLINE = '#16121f';
export const FRAMES = ['idle', 'run0', 'run1', 'jump', 'punch', 'hurt'];
export const SPRITE_W = 18, SPRITE_H = 26; // 16x24 art + 1px outline each side
export const SPRITE_SCALE = 2;

const LEGS = {
  idle: [[5, 18, 3, 6], [9, 18, 3, 6]],
  run0: [[3, 18, 3, 5], [10, 18, 3, 6]],
  run1: [[6, 18, 3, 5], [9, 18, 3, 6]],
  jump: [[4, 18, 3, 4], [10, 18, 3, 4]],
  punch: [[5, 18, 3, 6], [9, 18, 3, 6]],
  hurt: [[3, 18, 3, 6], [10, 18, 3, 6]]
};

export function drawFrame(look, frame) {
  const c = document.createElement('canvas');
  c.width = SPRITE_W; c.height = SPRITE_H;
  const g = c.getContext('2d');
  const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x + 1, y + 1, w, h); };
  const wide = look.build === 'wide';
  const tx = wide ? 3 : 4, tw = wide ? 10 : 8;

  // back hair pieces first (behind head)
  if (look.feature === 'afro') r(2, 1, 12, 9, look.hair);

  // legs + shoes
  for (const [x, y, w, h] of LEGS[frame]) { r(x, y, w, h, look.pants); r(x, y + h - 1, w + 1, 1, '#f5f4ff'); }
  // torso + stripe
  r(tx, 12, tw, 6, look.shirt);
  r(tx, 15, tw, 1, look.accent);
  // arms
  if (frame === 'hurt') { r(tx - 1, 8, 1, 5, look.skin); r(tx + tw, 8, 1, 5, look.skin); }
  else if (frame === 'punch') { r(tx - 1, 12, 1, 5, look.skin); r(tx + tw, 13, 16 - (tx + tw), 2, look.skin); }
  else { r(tx - 1, 12, 1, 5, look.skin); r(tx + tw, 12, 1, 5, look.skin); }
  // head
  r(4, 4, 8, 8, look.skin);
  if (frame === 'hurt') { r(8, 7, 2, 1, OUTLINE); r(10, 7, 2, 1, OUTLINE); }
  else { r(8, 7, 1, 2, OUTLINE); r(10, 7, 1, 2, OUTLINE); }
  r(9, 10, 2, frame === 'punch' ? 2 : 1, '#8a3b3b');

  // signature feature (this is what makes silhouettes differ)
  switch (look.feature) {
    case 'spiky':
      r(4, 4, 8, 2, look.hair); r(4, 1, 2, 3, look.hair); r(7, 0, 2, 4, look.hair); r(10, 1, 2, 3, look.hair); break;
    case 'cap':
      r(4, 2, 8, 3, look.accent); r(4, 4, 8, 1, look.hair); r(10, 4, 5, 1, look.accent); break;
    case 'afro':
      r(2, 1, 12, 5, look.hair); r(2, 5, 2, 5, look.hair); r(12, 5, 2, 5, look.hair); break;
    case 'beanie':
      r(4, 3, 8, 3, look.accent); r(5, 0, 6, 4, look.accent); r(4, 5, 8, 1, look.hair); r(7, 0, 2, 1, look.skin); break;
    case 'pigtails':
      r(4, 3, 8, 3, look.hair); r(4, 5, 8, 1, look.accent); r(2, 4, 2, 7, look.hair); r(12, 4, 2, 7, look.hair); break;
    case 'glasses':
      r(4, 3, 8, 2, look.hair); r(6, 6, 7, 3, OUTLINE); r(7, 7, 2, 1, '#bfe9ff'); r(10, 7, 2, 1, '#bfe9ff'); break;
  }

  // 1px dark outline around every opaque pixel
  const w = SPRITE_W, h = SPRITE_H;
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  const edge = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) edge.push([x, y]);
  }
  g.fillStyle = OUTLINE;
  for (const [x, y] of edge) g.fillRect(x, y, 1, 1);
  return c;
}

/** Register all frames of all characters as Phaser textures (idempotent). */
export function ensureTextures(scene, characters) {
  for (const ch of characters) for (const f of FRAMES) {
    const key = `${ch.id}:${f}`;
    if (!scene.textures.exists(key)) scene.textures.addCanvas(key, drawFrame(ch.look, f));
  }
}

const urlCache = new Map();
/** Big crisp PNG data-URL of a character, for HTML menus. */
export function avatarURL(ch, scale = 6, frame = 'idle') {
  const k = `${ch.id}:${scale}:${frame}`;
  if (urlCache.has(k)) return urlCache.get(k);
  const src = drawFrame(ch.look, frame);
  const c = document.createElement('canvas');
  c.width = SPRITE_W * scale; c.height = SPRITE_H * scale;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/png');
  urlCache.set(k, url);
  return url;
}
