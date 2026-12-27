// GPX, elevation tiles and grids. No DOM or three.js here, so it runs in tests and workers.
const R = 6378137, rad = Math.PI / 180;
const metres = (a, b) => Math.hypot((a.lng - b.lng) * Math.cos(a.lat * rad), a.lat - b.lat) * rad * R;
/** The hike as separate stretches. A pause under 100 m is joined. A longer gap was not walked, so it stays a gap. */
export function parseGpx(text) {
  const all = { trkpt: [], rtept: [] }; let fresh = true;
  for (const [, tag, attrs] of text.matchAll(/<(?:\w+:)?(trkseg|trkpt|rtept|rte)\b([^>]*)>/g)) {
    if (tag === 'trkseg' || tag === 'rte') { fresh = true; continue; }
    const lat = +(attrs.match(/\blat\s*=\s*["']([^"']+)/) || [])[1], lng = +(attrs.match(/\blon\s*=\s*["']([^"']+)/) || [])[1];
    if (!(Math.abs(lat) <= 85 && Math.abs(lng) <= 180)) continue;
    const list = all[tag], end = list.at(-1)?.at(-1), p = { lat, lng };
    if (!end || (fresh && metres(end, p) > 100)) list.push([p]); else list.at(-1).push(p);
    fresh = false;
  }
  const real = list => list.filter(s => s.length > 1), out = real(all.trkpt).length ? real(all.trkpt) : real(all.rtept);
  if (!out.length) throw new Error('That file has no track in it. Export the hike as a GPX track and try again.');
  return out;
}
export function boxAround(points) {
  const la = points.map(p => p.lat), ln = points.map(p => p.lng), [a, b, c, d] = [min(la), max(la), min(ln), max(ln)], lat = (a + b) / 2, lng = (c + d) / 2;
  const half = Math.max((b - a) * rad * R, (d - c) * rad * R * Math.cos(lat * rad)) / 2;
  if (half > 60000) throw new Error('That track covers more than 120 km. Pick a single hike.');
  return { lat, lng, km: Math.max(0.6, half * 1.18 / 1000) };
}
const min = a => a.reduce((x, y) => Math.min(x, y)), max = a => a.reduce((x, y) => Math.max(x, y));
/** lat/lng to metres east and north of the box centre. */
export const toLocal = (p, box) => [(p.lng - box.lng) * rad * R * Math.cos(box.lat * rad), (p.lat - box.lat) * rad * R];
const fromLocal = (x, y, box) => ({ lat: box.lat + y / R / rad, lng: box.lng + x / (R * Math.cos(box.lat * rad)) / rad });
const tileXY = (p, z) => { const n = 2 ** z, s = Math.sin(p.lat * rad); return [(p.lng + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
export const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
export const tileUrl = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

/** Square elevation grid, row 0 at the south edge. `loadTile(z,x,y)` resolves to RGBA bytes of a 256px tile. */
export async function loadGrid(box, n, loadTile) {
  const half = box.km * 1000, mpp = 2 * half / n, z = Math.max(5, Math.min(14, Math.ceil(Math.log2(2 * Math.PI * R * Math.cos(box.lat * rad) / 256 / mpp))));
  const [x0, y1] = tileXY(fromLocal(-half, -half, box), z), [x1, y0] = tileXY(fromLocal(half, half, box), z), jobs = [], tiles = new Map(), wrap = 2 ** z;
  for (let x = Math.floor(x0 - 0.01); x <= x1 + 0.01; x++) for (let y = Math.floor(y0 - 0.01); y <= y1 + 0.01; y++) jobs.push(loadTile(z, (x + wrap) % wrap, y).then(d => tiles.set(x + ',' + y, d)));
  await Promise.all(jobs);
  const px = (X, Y) => { const d = tiles.get(Math.floor(X / 256) + ',' + Math.floor(Y / 256)), i = ((((Y % 256) + 256) % 256) * 256 + ((X % 256) + 256) % 256) * 4; return d ? terrarium(d[i], d[i + 1], d[i + 2]) : 0; };
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [tx, ty] = tileXY(fromLocal(-half + 2 * half * i / (n - 1), -half + 2 * half * j / (n - 1), box), z), X = tx * 256 - 0.5, Y = ty * 256 - 0.5, a = Math.floor(X), b = Math.floor(Y), u = X - a, v = Y - b;
    h[j * n + i] = (px(a, b) * (1 - u) + px(a + 1, b) * u) * (1 - v) + (px(a, b + 1) * (1 - u) + px(a + 1, b + 1) * u) * v;
  }
  return { h, n, half };
}

/** Easiest walking line from the low edge to the summit. Local metres. */
export function routeToTop({ h, n, half }) {
  const cell = 2 * half / (n - 1); let top = 0;
  const c = n >> 1, w = n >> 3; for (let j = c - w; j <= c + w; j++) for (let i = c - w; i <= c + w; i++) if (!top || h[j * n + i] > h[top]) top = j * n + i;
  const dist = new Float64Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), heap = [[0, top]]; dist[top] = 0;
  const swap = (a, b) => { [heap[a], heap[b]] = [heap[b], heap[a]]; };
  const push = x => { heap.push(x); for (let i = heap.length - 1; i && heap[(i - 1) >> 1][0] > heap[i][0]; i = (i - 1) >> 1) swap(i, (i - 1) >> 1); };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; for (let i = 0; ;) { let k = i; for (const m of [2 * i + 1, 2 * i + 2]) if (m < heap.length && heap[m][0] < heap[k][0]) k = m; if (k === i) break; swap(i, k); i = k; } } return t; };
  while (heap.length) { const [d, a] = pop(); if (d > dist[a]) continue; const x = a % n, y = (a / n) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if ((!dx && !dy) || X < 0 || Y < 0 || X >= n || Y >= n) continue; const b = Y * n + X, L = Math.hypot(dx, dy) * cell, g = Math.abs(h[b] - h[a]) / L, nd = d + L * (1 + 30 * g * g); if (nd < dist[b]) { dist[b] = nd; prev[b] = a; push([nd, b]); } } }
  const m = Math.round(n * 0.09); let start = -1; for (let k = m; k < n - m; k++) for (const a of [m * n + k, (n - 1 - m) * n + k, k * n + m, k * n + n - 1 - m]) if (start < 0 || h[a] < h[start]) start = a;
  const line = []; for (let a = start; a >= 0; a = prev[a]) line.push([-half + (a % n) * cell, -half + ((a / n) | 0) * cell]);
  for (let k = 0; k < 3; k++) for (let i = 1; i < line.length - 1; i++) line[i] = [0, 1].map(d => (line[i - 1][d] + 2 * line[i][d] + line[i + 1][d]) / 4);
  return line;
}

/** Drops points until none is off the kept line by more than `tol`. */
export function simplify(p, tol) {
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const todo = [[0, p.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(); let far = 0, at = -1; const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], L = dx * dx + dy * dy; for (let i = a + 1; i < b; i++) { const t = L ? Math.max(0, Math.min(1, ((p[i][0] - p[a][0]) * dx + (p[i][1] - p[a][1]) * dy) / L)) : 0, d = Math.hypot(p[i][0] - p[a][0] - t * dx, p[i][1] - p[a][1] - t * dy); if (d > far) { far = d; at = i; } } if (far > tol) { keep[at] = 1; todo.push([a, at], [at, b]); } }
  return p.filter((_, i) => keep[i]);
}
