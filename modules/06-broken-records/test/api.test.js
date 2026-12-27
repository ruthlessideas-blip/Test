import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unstable_dev } from 'wrangler';
import { blocked, slugOf } from '../src/rules.js';
let w, slug; const dev = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, base = 'http://x';
const call = async (path, body, pw = 'pw', extra = {}) => { const r = await w.fetch(`${base}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'content-type': 'application/json' }), ...(pw && { authorization: 'Bearer ' + pw }), ...extra }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
before(async () => { w = await unstable_dev('src/worker.js', { config: 'wrangler.jsonc', vars: { TEAM_PASSWORD: 'pw' }, persistTo: mkdtempSync(join(tmpdir(), 'br-')), logLevel: 'error', experimental: { disableExperimentalWarning: true } }); slug = (await call('gigs', { venue: 'Test Bar', date: '2026-12-31' }))[1].slug; });
after(() => w.stop());

test('crowd asks, DJ approves, crowd sees and votes', async () => {
  assert.equal(slug, 'test-bar-2026-12-31'); const [, a] = await call('request/' + slug, { track: 'September', artist: 'Earth, Wind & Fire', who: 'Sam', device: dev(1) }, null); assert.equal((await call('board/' + slug, null, null))[1].reqs.length, 0);
  assert.equal((await call('status/' + slug, { id: a.id, status: 'approved' }))[0], 200); const [, dup] = await call('request/' + slug, { track: 'september', artist: 'earth, wind & fire', device: dev(2) }, null); assert.deepEqual([dup.id, dup.already], [a.id, true]);
  await call('vote/' + slug, { id: a.id, device: dev(2) }, null); const r = (await call('board/' + slug, null, null))[1].reqs[0]; assert.equal(r.votes, 2); assert.ok(!('who' in r) && !('device' in r));
});
test('team actions need the password; guessing is limited', async () => { for (const [p, b] of [['gigs', { venue: 'x' }], ['status/' + slug, { id: 1, status: 'played' }], ['pause/' + slug, { on: true }], ['notes', { who: 'a', text: 'b' }], ['plugins', { name: 'x' }], ['inbox', null], ['stats/' + slug, null]]) assert.equal((await call(p, b, null))[0], 401, p); let code; for (let i = 0; i < 14; i++) code = (await call('login', {}, 'wrong', { 'cf-connecting-ip': '9.9.9.9' }))[0]; assert.ok(code === 429 || code === 401); });
test('one phone cannot flood', async () => { const codes = []; for (let i = 0; i < 6; i++) codes.push((await call('request/' + slug, { track: 'Song ' + i, device: dev(3) }, null))[0]); assert.deepEqual(codes, [200, 200, 200, 200, 429, 429]); });
test('pause and block', async () => { await call('pause/' + slug, { on: true }); assert.equal((await call('request/' + slug, { track: 'x', device: dev(4) }, null))[0], 423); await call('pause/' + slug, { on: false }); await call('block', { word: 'Nickelback' }); assert.equal((await call('request/' + slug, { track: 'Photograph', artist: 'NICKELBACK', device: dev(4) }, null))[0], 422); });
test('only one song is up next', async () => { const id = async n => (await call('request/' + slug, { track: 'N' + n, device: dev(10 + n) }, null))[1].id, [a, b] = [await id(1), await id(2)]; await call('status/' + slug, { id: a, status: 'next' }); await call('status/' + slug, { id: b, status: 'next' }); assert.deepEqual((await call('board/' + slug, null, null))[1].reqs.filter(r => r.status === 'next').map(r => r.id), [b]); });
test('results add up', async () => { const [, s] = await call('stats/' + slug); assert.equal(s.songs[0].name, 'September'); assert.ok(s.people >= 2); });
test('files: team can upload, anyone can download', async () => { const u = `${base}/api/file/${encodeURIComponent('plugins/glue/glue-1.0.zip')}`; assert.equal((await w.fetch(u, { method: 'PUT', body: 'zip!' })).status, 401); assert.equal((await w.fetch(u, { method: 'PUT', body: 'zip!', headers: { authorization: 'Bearer pw', 'content-length': '4' } })).status, 200); const r = await w.fetch(u); assert.equal(await r.text(), 'zip!'); assert.match(r.headers.get('content-disposition'), /attachment/); assert.equal((await w.fetch(`${base}/api/file/${encodeURIComponent('plugins/x/evil.html')}`, { method: 'PUT', body: 'x', headers: { authorization: 'Bearer pw', 'content-length': '1' } })).status, 400); });
test('rules', () => { assert.ok(blocked('some N1GGER thing', [])); assert.ok(!blocked('Spice Girls Wannabe', [])); assert.ok(!blocked('Drake Bell', ['rake'])); assert.equal(slugOf("Joe's Bar!", '2026-01-02'), 'joe-s-bar-2026-01-02'); });
