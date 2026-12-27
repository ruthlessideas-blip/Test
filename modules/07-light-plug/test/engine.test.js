import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlugs, Follower, frame, level, MAX_STROBE_HZ, PATTERNS } from '../src/engine.js';
import { files } from '../src/firmware.js';

test('levels stay in 0..1 for every pattern', () => {
  for (const p of PATTERNS) for (let t = 0; t < 20; t += 0.037) for (let i = 0; i < 8; i++) { const v = level(p, i, 8, t, 137, [1, 0.5, 0], i % 3); assert.ok(v >= 0 && v <= 1, `${p} ${v}`); }
});
test('snap plugs are only ever fully on or off, at any brightness', () => {
  const plugs = defaultPlugs().map(p => ({ ...p, snap: true }));
  for (const pattern of PATTERNS) for (let t = 0; t < 10; t += 0.05) for (const v of frame({ pattern, bpm: 120, brightness: 0.3 }, plugs, t, [0.7, 0.2, 0.9])) assert.ok(v === 0 || v === 1);
});
test('strobe never exceeds the flash cap', () => {
  let flashes = 0, was = 0; for (let t = 0; t < 10; t += 0.001) { const v = level('strobe', 0, 8, t, 240, [0, 0, 0], 0); if (v && !was) flashes++; was = v; }
  assert.ok(flashes <= MAX_STROBE_HZ * 10 + 1, String(flashes));
});
test('music maps bass to 1-2, mid to 3-5, high to 6-8', () => {
  assert.deepEqual(frame({ pattern: 'music', bpm: 120, brightness: 1 }, defaultPlugs(), 0, [1, 0.5, 0.25]), [1, 1, 0.5, 0.5, 0.5, 0.25, 0.25, 0.25]);
});
test('silence stays dark', () => { const f = new Follower(); assert.ok(Math.max(...f.push([0.01, 0.01, 0.01], 0.016)) < 0.05); });
test('firmware carries the chosen settings', () => {
  const plugs = defaultPlugs(); plugs[2].snap = true;
  const f = files({ pattern: 'wave', bpm: 98, brightness: 1 }, plugs)['light-plug/src/leader/leader.ino'];
  assert.match(f, /pattern = 2, bpm = 98, brightness = 255/); assert.match(f, /snapMask = 0x04/);
});
