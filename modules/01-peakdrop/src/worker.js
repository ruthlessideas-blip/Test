// All heavy geometry happens here, never on the page's own thread.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { boxAround, loadGrid, parseGpx, routeToTop, simplify, tileUrl, toLocal } from './geo.js';
import { build, watertight } from './solid.js';
import { to3mf, toStl } from './export.js';

const ready = Module({ locateFile: () => wasmUrl }).then(m => { m.setup(); return m; });
const cache = new Map();
export async function loadTile(z, x, y) {
  const r = await fetch(tileUrl(z, x, y)); if (!r.ok) throw new Error('Elevation data did not load. Check your connection and try again.');
  const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), g = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, 256, 256).data;
}
const grid = (box, n) => { const k = [box.lat, box.lng, box.km, n].join(); if (!cache.has(k)) { if (cache.size > 8) cache.delete(cache.keys().next().value); const p = loadGrid(box, n, loadTile); cache.set(k, p); p.catch(() => cache.delete(k)); } return cache.get(k); };
let last = null;
const jobs = {
  async trophy({ box, gpx, route, opts }) {
    let lines = []; if (gpx) { const parts = parseGpx(gpx); box = boxAround(parts.flat()); lines = parts.map(s => s.map(p => toLocal(p, box))); }
    const g = await grid(box, 220); if (route) lines = [routeToTop(await grid(box, 140))];
    let km = 0; for (const l of lines) for (let i = 1; i < l.length; i++) km += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]) / 1000;
    lines = lines.map(l => simplify(l, 2 * g.half / opts.size * 0.12));
    last = build(await ready, g, lines, opts);
    if (!watertight(last.terrain) || (last.trail && !watertight(last.trail))) throw new Error('This shape has gaps and would not print. Try a different width or trail size.');
    let lo = Infinity, hi = -Infinity; for (const v of g.h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return { terrain: last.terrain, trail: last.trail, km, lo, hi, wide: 2 * g.half / 1000 };
  },
  async file({ kind, colors }) { return kind === 'stl' ? toStl(last.joined) : to3mf([{ name: 'Mountain', color: colors[0], mesh: last.terrain }, ...(last.trail ? [{ name: 'Trail', color: colors[1], mesh: last.trail }] : [])], kind === 'prusa'); },
  async patch({ box }) { return grid(box, 260); },
};
onmessage = async ({ data: { id, job, args } }) => { try { postMessage({ id, ok: await jobs[job](args) }); } catch (e) { postMessage({ id, error: e.message }); } };
