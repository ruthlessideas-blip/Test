import test from 'node:test';
import assert from 'node:assert/strict';
import { fromScript, hookFrom, retext, SAFE, toBeats } from '../lib/beats.mjs';
const words = fromScript('Stop scrolling. This one trick, honestly, saves me two hours every single week. Here is how it works.'), beats = toBeats(words);
test('no words are lost and captions stay short', () => { assert.deepEqual(beats.flatMap(b => b.words.map(w => w.w)), words.map(w => w.w)); for (const b of beats) assert.ok(b.words.length <= 4 && b.e > b.s); });
test('captions never overlap', () => beats.slice(1).forEach((b, i) => assert.ok(b.s >= beats[i].e)));
test('sentences start new shots', () => assert.deepEqual(beats.filter(b => b.cut).map(b => b.words[0].w), ['Stop', 'This', 'Here']));
test('editing keeps the timing', () => { const b = retext(beats[1], 'A much longer replacement line'); assert.equal(b.words.length, 5); assert.equal(b.words[0].s, beats[1].words[0].s); assert.ok(Math.abs(b.words.at(-1).e - beats[1].words.at(-1).e) < 0.01); assert.equal(retext(beats[0], '  '), null); });
test('hook and safe zone', () => { assert.equal(hookFrom(words), 'Stop scrolling'); assert.deepEqual([SAFE.top, SAFE.bottom, SAFE.right], [307, 1498, 918]); });
