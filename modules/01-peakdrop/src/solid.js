// Builds the printable bodies. Millimetres, Z up.
const BASE = 4, RAISE = 1.0, INLAY = 0.8;

export function slab({ h, n, half }, size, boost, lift = 0) {
  const k = size / (2 * half); let lo = Infinity; for (const v of h) lo = Math.min(lo, v);
  const v = [], t = [], at = (i, j) => j * n + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v.push(size * i / (n - 1) - size / 2, size * j / (n - 1) - size / 2, BASE + lift + (h[at(i, j)] - lo) * k * boost);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) t.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  const rim = []; for (let i = 0; i < n - 1; i++) rim.push(at(i, 0)); for (let j = 0; j < n - 1; j++) rim.push(at(n - 1, j)); for (let i = n - 1; i > 0; i--) rim.push(at(i, n - 1)); for (let j = n - 1; j > 0; j--) rim.push(at(0, j));
  const b0 = v.length / 3; for (const a of rim) v.push(v[a * 3], v[a * 3 + 1], 0); const mid = v.length / 3; v.push(0, 0, 0);
  rim.forEach((a, i) => { const j = (i + 1) % rim.length, b = rim[j], A = b0 + i, B = b0 + j; t.push(a, A, B, a, B, b, mid, B, A); });
  return { v: new Float32Array(v), t: new Uint32Array(t) };
}

/** Every edge used exactly once in each direction, and positive volume. */
export function watertight({ v, t }) {
  const e = new Set(), key = (a, b) => a * 4294967 + b; let vol = 0;
  for (let i = 0; i < t.length; i += 3) { const f = [t[i], t[i + 1], t[i + 2]]; for (let k = 0; k < 3; k++) { const x = key(f[k], f[(k + 1) % 3]); if (e.has(x)) return false; e.add(x); } const [a, b, c] = f.map(q => [v[q * 3], v[q * 3 + 1], v[q * 3 + 2]]); vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) if (!e.has(key(t[i + (k + 1) % 3], t[i + k]))) return false;
  return vol > 0;
}

/** `lines` is a list of separate stretches of trail. */
export function build(wasm, grid, lines, { size, boost, trail }) {
  const { Manifold, CrossSection, Mesh } = wasm, junk = [], own = x => { junk.push(x); return x; };
  const solid = lift => { const m = slab(grid, size, boost, lift); return own(new Manifold(new Mesh({ numProp: 3, vertProperties: m.v, triVerts: m.t }))); };
  const plain = m => { const g = m.getMesh(); let v = g.vertProperties; if (g.numProp !== 3) { v = new Float32Array(g.numVert * 3); for (let i = 0; i < g.numVert; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] = g.vertProperties[i * g.numProp + k]; } return { v: new Float32Array(v), t: new Uint32Array(g.triVerts) }; };
  try {
    const land = solid(0); if (!lines.length) return { terrain: plain(land), trail: null, joined: plain(land) };
    const k = size / (2 * grid.half), r = trail / 2, dot = own(CrossSection.circle(r, 16));
    const pills = lines.flatMap(line => { const dots = line.map(p => own(dot.translate([p[0] * k, p[1] * k]))); return dots.slice(1).map((d, i) => own(CrossSection.hull([dots[i], d]))); });
    const flat = own(CrossSection.union(pills));
    const room = own(CrossSection.square([size - 0.8, size - 0.8], true)), path = own(flat.intersect(room));
    const tall = own(path.extrude(size * 4)), cut = own(own(tall.intersect(solid(RAISE))).subtract(solid(-INLAY)));
    if (cut.isEmpty()) throw new Error('The trail does not cross this patch of ground.');
    const rest = own(land.subtract(cut)), joined = own(land.add(cut));
    return { terrain: plain(rest), trail: plain(cut), joined: plain(joined) };
  } finally { junk.forEach(x => x.delete()); }
}
