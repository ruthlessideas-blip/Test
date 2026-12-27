import test from 'node:test';
import assert from 'node:assert/strict';
import { rings, START, step, through } from '../src/flight.js';
import { height } from '../src/terrain.js';

const run = (s, input, secs) => { for (let t = 0; t < secs && s.alive; t += 1 / 60) step(s, input, 1 / 60); return s; };
const idle = { x: 0, y: 0 };
test('right turns right, pulling back climbs', () => { assert.ok(run({ ...START }, { x: 1, y: 0 }, 2).x > 20); assert.ok(run({ ...START }, { x: 0, y: 1 }, 1).y > START.y + 20); });
test('start is clear of terrain for 5 seconds hands off', () => assert.ok(run({ ...START }, idle, 5).alive));
test('diving hits the ground', () => assert.equal(run({ ...START }, { x: 0, y: -1 }, 20).alive, false));
test('rings are above ground', () => { for (const r of rings()) assert.ok(r.y - 73 > height(r.x, r.z), JSON.stringify(r)); });
test('a simple autopilot can finish the course', () => {
  const s = { ...START }, course = rings(); let i = 0;
  for (let t = 0; t < 400 && s.alive && i < course.length; t += 1 / 60) {
    const r = course[i], dx = r.x - s.x, dy = r.y - s.y, dz = r.z - s.z; let d = Math.atan2(-dx, -dz) - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    const wantPitch = Math.max(Math.atan2(dy, Math.hypot(dx, dz)), s.y - height(s.x - Math.sin(s.yaw) * 700, s.z - Math.cos(s.yaw) * 700) < 110 ? 0.7 : -1);
    step(s, { x: Math.max(-1, Math.min(1, -d * 3)), y: Math.max(-1, Math.min(1, (wantPitch - s.pitch) * 5)) }, 1 / 60); if (through(s, r)) i++;
  }
  assert.equal(i, course.length);
});
