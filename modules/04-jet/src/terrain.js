// Height field shared by the mesh, the trees and the crash check. Metres.
const P = new Uint8Array(512); { let s = 7; const a = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1);[a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
export function noise(x, y) {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (i, j, dx, dy) => { const a = P[P[i & 255] + (j & 255)] / 256 * Math.PI * 2; return Math.cos(a) * dx + Math.sin(a) * dy; };
  const a = g(X, Y, fx, fy), b = g(X + 1, Y, fx - 1, fy), c = g(X, Y + 1, fx, fy - 1), d = g(X + 1, Y + 1, fx - 1, fy - 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.41;
}
export const SIZE = 18000, SEA = 0;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function height(x, z) {
  const wx = x + 260 * noise(x / 1400, z / 1400 + 9), wz = z + 260 * noise(x / 1400 + 31, z / 1400);
  let ridge = 0, amp = 0.55, f = 1 / 4200, w = 1;
  for (let o = 0; o < 6; o++) { let n = 1 - Math.abs(noise(wx * f, wz * f + o * 17)); n *= n * w; ridge += n * amp; w = Math.min(1, n * 1.6); f *= 2.05; amp *= 0.48; }
  const land = smooth(-0.32, 0.45, noise(x / 5200 + 3.3, z / 5200 + 1.7));
  return -70 + land * (110 + 1500 * Math.pow(ridge, 1.9)) + 22 * noise(x / 310, z / 310) * land;
}
export function slope(x, z, e = 12) { return Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e); }
