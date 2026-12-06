// Tiny global store (persisted bits in localStorage).
const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export const state = {
  session: null,                         // HostSession | ClientSession while in a room
  notice: '',                            // one-shot message shown on the menu
  name: read('sou.name', ''),
  settings: { sound: read('sou.sound', true) },
  setName(n) { this.name = n; write('sou.name', n); },
  setSound(v) { this.settings.sound = v; write('sou.sound', v); }
};
