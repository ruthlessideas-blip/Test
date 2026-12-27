import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlugs, Follower, frame, level, MAX_STROBE_HZ, PATTERNS } from '../src/engine.js';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { artnet, files, newPassword } from '../src/firmware.js';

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
test('line-in and Art-Net reach the firmware, with a fresh password', () => {
  const f = files({ pattern: 'chase', bpm: 100, brightness: 1, input: 'line', artnet: true }, defaultPlugs(), 'testpass1234'), c = f['light-plug/src/leader/leader.ino']; assert.match(c, /AUDIO_IN 2/); assert.match(c, /ART_NET 1/); assert.match(c, /ART_PASS "testpass1234"/); assert.match(f['light-plug/README.txt'], /Password: testpass1234/); assert.match(newPassword(), /^[a-z2-9]{12}$/); assert.notEqual(newPassword(), newPassword());
});
test('the Art-Net code itself, compiled and run', { skip: spawnSync('g++', ['--version']).error && 'no C++ compiler here' }, () => {
  const d = mkdtempSync(join(tmpdir(), 'plug-')); writeFileSync(join(d, 'art_net.h'), artnet()); writeFileSync(join(d, 't.cpp'), `#include "art_net.h"
#include <assert.h>
int main() { uint8_t b[530] = {'A','r','t','-','N','e','t',0, 0,0x50, 0,14, 0,0, 0,0, 0,16}, o[8] = {0}; for (int i = 0; i < 16; i++) b[18 + i] = i * 10;
  assert(readArtNet(b, 34, 0, 1, o, 8) && o[0] == 0 && o[7] == 70); assert(readArtNet(b, 34, 0, 9, o, 8) && o[7] == 150);
  assert(!readArtNet(b, 34, 0, 10, o, 8)); assert(!readArtNet(b, 30, 0, 1, o, 8)); assert(!readArtNet(b, 34, 1, 1, o, 8)); assert(!readArtNet(b, 10, 0, 1, o, 8)); b[9] = 0x20; assert(!readArtNet(b, 34, 0, 1, o, 8));
  FlashCap c; int rises = 0; bool was = false; for (uint32_t t = 0; t < 10000; t += 16) { bool on = c.limit((t / 50) % 2 ? 255 : 0, t) > 127; if (on && !was) rises++; was = on; } assert(rises >= 20 && rises <= 30);
  FlashCap s; for (uint32_t t = 0; t < 5000; t += 16) assert(s.limit(255, t) == 255); }`);
  execFileSync('g++', ['-std=c++17', '-Wall', '-Werror', '-fsanitize=address,undefined', join(d, 't.cpp'), '-o', join(d, 't')]); execFileSync(join(d, 't'));
});
