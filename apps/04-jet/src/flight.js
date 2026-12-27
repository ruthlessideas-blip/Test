// Arcade flight model, no rendering. Angles in radians, metres, seconds.
import { height, SEA, SIZE } from './terrain.js';
export const START = { x: 0, y: 900, z: 5200, yaw: -1.25, pitch: 0, roll: 0, speed: 190, g: 1, alive: true };
const near = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export function step(s, input, dt) {
  const want = input.boost ? 330 : input.slow ? 120 : 200;
  s.speed = near(s.speed, want, 0.7, dt) - Math.sin(s.pitch) * 14 * dt;
  s.roll = near(s.roll, input.x * 1.25, 2.6, dt);
  const cap = 1.15; s.pitch = Math.max(-cap, Math.min(cap, s.pitch + input.y * 0.85 * dt));
  if (!input.y) s.pitch = near(s.pitch, 0, 0.35, dt);
  const rate = Math.sin(s.roll) * 0.62 * (0.75 + 0.25 * Math.abs(input.y));
  s.yaw -= rate * dt;
  s.g = near(s.g, 1 + Math.abs(rate) * 6 + Math.abs(input.y) * 3, 4, dt);
  const c = Math.cos(s.pitch);
  s.x -= Math.sin(s.yaw) * c * s.speed * dt; s.y += Math.sin(s.pitch) * s.speed * dt; s.z -= Math.cos(s.yaw) * c * s.speed * dt;
  if (s.y > 2600) { s.y = 2600; s.pitch = Math.min(s.pitch, 0); }
  if (s.y < Math.max(SEA, height(s.x, s.z)) + 3) s.alive = false;
  s.out = Math.max(Math.abs(s.x), Math.abs(s.z)) > SIZE * 0.42;
  return s;
}
export function rings(n = 12) {
  const out = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = 4100 + Math.sin(a * 3) * 1000, x = Math.sin(a) * r, z = Math.cos(a) * r; let top = 0; for (let k = -3; k <= 3; k++) { const b = a + k * 0.045; top = Math.max(top, height(Math.sin(b) * r, Math.cos(b) * r)); } out.push({ x, y: top + 170 + 90 * Math.sin(i * 2.1), z, heading: a }); }
  return out.slice(1).concat(out[0]);
}
export const through = (s, r, radius = 85) => (s.x - r.x) ** 2 + (s.y - r.y) ** 2 + (s.z - r.z) ** 2 < radius ** 2;
