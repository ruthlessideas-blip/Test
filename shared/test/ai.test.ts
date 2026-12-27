import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { council, embed, json, status, text } from '../lib/ai.ts';

interface Seen { url: string; body: any; headers: Record<string, unknown> }
/** A stand-in for each provider, so these tests spend nothing. */
async function fake(t: test.TestContext, vars: Record<string, string>, reply: (s: Seen, n: number) => [number, unknown]) {
  const seen: Seen[] = [], srv = createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const s = { url: q.url!, body: b && JSON.parse(b), headers: q.headers }; seen.push(s); const [code, out] = reply(s, seen.length); r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(out)); }).listen(0); await new Promise(r => srv.once('listening', r));
  const old = { ...process.env }, url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; for (const k of Object.keys(process.env)) if (/^(AI_|ANTHROPIC_|OPENAI_|GEMINI_)/.test(k)) delete process.env[k]; Object.assign(process.env, { AI_URL: `${url}/v1`, ANTHROPIC_BASE_URL: url, ...vars }); t.after(() => { process.env = old; srv.close(); }); return seen;
}
const chat = (content: string) => ({ choices: [{ message: { content }, finish_reason: 'stop' }] }), claude = (content: string, stop = 'end_turn') => ({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: content }], stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } }), schema = { type: 'object' as const, properties: { score: { type: 'integer' } }, required: ['score'], additionalProperties: false as const };

test('ollama: uses the installed chat model, not the embedding one', async t => { const seen = await fake(t, {}, s => s.url.endsWith('/models') ? [200, { data: [{ id: 'nomic-embed-text' }, { id: 'llama3.2:latest' }] }] : [200, chat('hi')]); assert.equal(await text({ prompt: 'x' }), 'hi'); assert.equal(seen.at(-1)!.body.model, 'llama3.2:latest'); assert.equal((await status()).on, true); });
test('claude: roles pick models, schema and images are sent', async t => {
  const seen = await fake(t, { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }, () => [200, claude('{"score":4}')]); assert.deepEqual(await json({ prompt: 'x', system: 's' }, schema), { score: 4 }); assert.equal(seen[0]!.body.model, 'claude-opus-5-6'); assert.equal(seen[0]!.body.output_config.format.type, 'json_schema'); assert.equal(seen[0]!.body.fallbacks, 'default');
  await text({ role: 'fast', prompt: 'x', images: [{ type: 'image/png', base64: 'AA==' }] }); assert.equal(seen[1]!.body.model, 'claude-haiku-5-5'); assert.equal(seen[1]!.body.fallbacks, undefined); assert.equal(seen[1]!.body.messages[0].content[0].type, 'image');
});
test('claude: refusals and bad keys are plain errors', async t => { await fake(t, { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }, (_, n) => n === 1 ? [200, claude('', 'refusal')] : [401, { type: 'error', error: { type: 'authentication_error', message: 'no' } }]); await assert.rejects(text({ prompt: 'x' }), /declined/); await assert.rejects(text({ prompt: 'x' }), { message: /refused the key/, code: 503 }); });
test('openai and google: ask for a model by listing real ones; keys never leak', async t => { await fake(t, { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'secret-key' }, () => [200, { data: [{ id: 'model-a' }] }]); await assert.rejects(text({ prompt: 'x' }), (e: Error) => /AI_MODEL_REASONING.*model-a/.test(e.message) && !e.message.includes('secret-key')); process.env.AI_PROVIDER = 'google'; assert.match((await status()).why!, /GEMINI_API_KEY/); });
test('council rotates through several models', async t => { const seen = await fake(t, { AI_MODEL_COUNCIL: 'a, b', AI_MODEL_REASONING: 'c' }, s => [200, chat(s.body.model)]); const r = await council('q', ['1', '2', '3']); assert.deepEqual(r.says.map(s => s.text), ['a', 'b', 'a']); assert.equal(r.verdict, 'c'); assert.equal(seen.length, 4); });
test('json rejects a wrong shape; embeddings keep their order', async t => { await fake(t, { AI_MODEL_REASONING: 'c' }, s => s.url.endsWith('/embeddings') ? [200, { data: [{ index: 1, embedding: [2] }, { index: 0, embedding: [1] }] }] : [200, chat('{"nope":1}')]); await assert.rejects(json({ prompt: 'x' }, schema), /missing parts/); assert.deepEqual(await embed(['a', 'b']), [[1], [2]]); });
test('unknown provider is explained', async t => { await fake(t, { AI_PROVIDER: 'grok' }, () => [200, {}]); assert.match((await status()).why!, /Use ollama/); });
