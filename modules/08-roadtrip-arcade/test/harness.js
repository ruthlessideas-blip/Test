// Runs the page's own script with a stand-in screen, clock and dice, so tests can play the games.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
export function load({ W = 390, H = 700, seed = 1, saved = {} } = {}) {
  const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]
    .replaceAll(/^ +g\.reset = reset;$/gm, '$& g.look = code => eval(code);') // lets a test see inside a game
    .replace('window.__arcade = {', 'window.__arcade = { game: () => current, sparks: () => particles, keys,');
  const size = { W, H }, els = {}, on = {}, doc = { hidden: false }, math = {}; let frame, now = 0, s = seed;
  for (const k of Object.getOwnPropertyNames(Math)) math[k] = Math[k];
  math.random = () => (s = s * 16807 % 2147483647) / 2147483647;
  const pen = () => new Proxy({}, { get: (t, k) => t[k] ?? (String(k).startsWith('create') ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const el = id => els[id] ??= { style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, querySelectorAll: () => [], getBoundingClientRect: () => ({ width: size.W, height: size.H, left: 0, top: 0 }), getContext: pen };
  const window = { devicePixelRatio: 1, addEventListener: (k, f) => { on[k] = f; } };
  vm.runInNewContext(src, { window, document: Object.assign(doc, { getElementById: el, addEventListener: (k, f) => { on[k] = f; }, querySelector: () => null }), localStorage: { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; }, removeItem: k => { delete saved[k]; } }, performance: { now: () => now }, requestAnimationFrame: f => { frame = f; return 1; }, setTimeout() {}, Math: math, navigator: {}, location: { protocol: 'file:' } });
  const a = window.__arcade;
  return { ...a, els, saved, size, on, doc, open(id) { a.open(id); return a.game(); },
    /** Plays for `sec` seconds. Stops early, returning the time, when `each` returns false. */
    play(sec, each, hz = 60) { for (let i = 0; i < sec * hz; i++) { now += 1000 / hz; frame?.(now); if (each && each(i / hz) === false) return i / hz; } return sec; } };
}
