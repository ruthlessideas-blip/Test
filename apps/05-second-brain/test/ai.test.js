import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('council and grading use a connected model', async t => {
  const seen = [], srv = createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; r.setHeader('content-type', 'application/json'); if (q.url.endsWith('/models')) return r.end('{"data":[{"id":"tiny"}]}'); const j = JSON.parse(b); seen.push(j); r.end(JSON.stringify({ choices: [{ message: { content: j.response_format ? '{"score":4,"missed":["x"],"vague":[],"feedback":"Good."}' : 'view ' + seen.length } }] })); }).listen(0); await new Promise(r => srv.once('listening', r)); t.after(() => srv.close());
  process.env.AI_URL = `http://127.0.0.1:${srv.address().port}/v1`; const { makeApi } = await import('../server/api.mjs'), { Vault } = await import('../server/vault.mjs'), d = await mkdtemp(join(tmpdir(), 'brain-')), api = makeApi(await new Vault(join(d, 'v')).open('seed'), join(d, 'b.db'));
  assert.equal((await api['GET ai']()).model, 'tiny'); const c = await api['POST council']({ question: 'Ship?', voices: ['a', 'b', 'c'] }); assert.equal(c.says.length, 3); assert.equal(seen.length, 4); assert.match(seen[3].messages[1].content, /view 1/);
  const g = await api['POST explain']({ path: 'learning/active-recall.md', answer: 'pulling from memory' }); assert.deepEqual([g.score, g.by], [4, 'AI']);
});
