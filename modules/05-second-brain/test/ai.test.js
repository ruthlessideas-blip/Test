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
test('an embedding model finds links that share no words, and is asked once per text', async t => {
  const topic = s => /dog|puppy|hound/i.test(s) ? [1, 0, 0] : /tax|invoice|refund/i.test(s) ? [0, 1, 0] : [0, 0, 1]; let sent = 0;
  const srv = createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; r.setHeader('content-type', 'application/json'); if (!q.url.endsWith('/embeddings')) return r.end('{"data":[]}'); const { input } = JSON.parse(b); sent += input.length; r.end(JSON.stringify({ data: input.map((s, index) => ({ index, embedding: topic(s) })) })); }).listen(0); await new Promise(r => srv.once('listening', r)); t.after(() => srv.close()); process.env.AI_URL = `http://127.0.0.1:${srv.address().port}/v1`;
  const { meaning } = await import('../server/meaning.mjs'), { DatabaseSync } = await import('node:sqlite'), { contradictions, statements } = await import('../server/text.mjs'), m = meaning(new DatabaseSync(':memory:'));
  const texts = ['My puppy sleeps', 'A hound naps', 'Send the invoice', 'Claim a refund', 'Rain today'], c = await m.compare(texts); assert.equal(c.by, 'meaning'); assert.ok(c.sim(0, 1) > c.near && c.sim(0, 2) < c.near); await m.compare(texts); assert.equal(sent, 5);
  const notes = [['a', 'Puppy walks improve sleep at night.'], ['b', 'Evening exercise with a hound hurts rest.'], ['c', 'File every tax invoice on a Friday.'], ['d', 'Rain makes the garden grow well.']].map(([path, body]) => ({ path, title: path, body })), d = await m.dense(statements(notes).map(s => s.text)); assert.equal(contradictions(notes).length, 0); assert.deepEqual(contradictions(notes, (i, j) => m.dot(d[i], d[j])).map(x => [x.a.path, x.b.path]), [['a', 'b']]);
});
test('without an embedding model it compares words', async () => { process.env.AI_URL = 'http://127.0.0.1:9'; const { meaning } = await import('../server/meaning.mjs'), { DatabaseSync } = await import('node:sqlite'); assert.equal((await meaning(new DatabaseSync(':memory:')).compare(['one apple', 'two apples', 'three pears'])).by, 'words'); });
