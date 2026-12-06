// Minimal screen router. A screen is { mount(root, params) -> cleanup() }.
const screens = {};
let cleanup = null;

export function register(name, screen) { screens[name] = screen; }

export function go(name, params = {}) {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const root = document.querySelector('#app');
  root.innerHTML = '';
  cleanup = screens[name].mount(root, params) || null;
}
