import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { strFromU8, unzipSync } from 'fflate';
import { boxAround, loadGrid, parseGpx, routeToTop, simplify, toLocal } from '../src/geo.js';
import { build, slab, watertight } from '../src/solid.js';
import { to3mf, toStl } from '../src/export.js';

const n = 80, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 1000 + 900 * Math.exp(-((i - 40) ** 2 + (j - 40) ** 2) / 300) + 20 * Math.sin(i * 0.7) * Math.cos(j * 0.5);
const grid = { h, n, half: 3000 }, wasm = await Module(); wasm.setup();

test('gpx: reads tracks in either attribute order, rejects empty files', () => {
  assert.deepEqual(parseGpx('<gpx><trkpt lat="1.5" lon="2"><ele>3</ele></trkpt><trkpt lon="-2.5" lat="1.6"/></gpx>'), [[{ lat: 1.5, lng: 2 }, { lat: 1.6, lng: -2.5 }]]);
  assert.throws(() => parseGpx('<gpx/>'), /no track/);
});
test('gpx: a gap between recordings is not drawn as trail, a short pause is joined', () => {
  const seg = (...lats) => `<trkseg>${lats.map(l => `<trkpt lat="${l}" lon="7"/>`).join('')}</trkseg>`;
  assert.deepEqual(parseGpx(`<gpx><trkseg/>${seg(45, 45.01)}${seg(45.0105, 45.02)}${seg(45.1, 45.11)}</gpx>`).map(s => s.length), [4, 2]);
});
test('box fits every point', () => { const p = [{ lat: 45, lng: 7 }, { lat: 45.03, lng: 7.09 }], b = boxAround(p); for (const q of p) for (const c of toLocal(q, b)) assert.ok(Math.abs(c) < b.km * 1000); });
test('elevation tiles decode and join', async () => { const g = await loadGrid({ lat: 45, lng: 7, km: 3 }, 20, async () => { const d = new Uint8Array(256 * 256 * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 132; d[i + 1] = 10; } return d; }); assert.ok(g.h.every(v => v === 1034)); });
test('slab is watertight', () => assert.ok(watertight(slab(grid, 100, 1.4))));
test('the check catches a hole', () => { const s = slab(grid, 100, 1); assert.equal(watertight({ v: s.v, t: s.t.slice(3) }), false); });
const line = simplify(routeToTop(grid), 7), out = build(wasm, grid, [line], { size: 100, boost: 1.4, trail: 1.6 });
test('route reaches the summit', () => { const [x, y] = line.at(-1); assert.ok(Math.hypot(x, y) < 400, `${x},${y}`); });
test('both bodies are watertight and the joined one too', () => { for (const k of ['terrain', 'trail', 'joined']) assert.ok(watertight(out[k]), k); });
test('a track that crosses itself and leaves the patch still builds', () => { const r = build(wasm, grid, [[[-2900, -2900], [2000, 2000], [2000, -2000], [-2000, 2000], [3500, 2000]], [[-500, 2500], [500, 2500]]], { size: 60, boost: 1, trail: 3 }); assert.ok(watertight(r.trail) && watertight(r.terrain)); });
test('3mf has two parts; stl has the right length', () => {
  const x = strFromU8(unzipSync(to3mf([{ name: 'Mountain', color: '#d8d3c8', mesh: out.terrain }, { name: 'Trail', color: '#d9542b', mesh: out.trail }]))['3D/3dmodel.model']);
  assert.equal(x.match(/<component /g).length, 2); assert.equal(x.match(/<triangle /g).length, (out.terrain.t.length + out.trail.t.length) / 3); assert.ok(!/NaN|e-/.test(x)); assert.equal(toStl(out.joined).length, 84 + out.joined.t.length / 3 * 50);
});
