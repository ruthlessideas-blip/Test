// Every AI call in this repo goes through here. To move to a newer model, change one line in MODELS.
import type { Ask, Opinion, Provider, Role, Schema, Status } from '../types/ai.ts';
import { loadEnv } from './env.ts';
export type { Ask, Opinion, Provider, Role, Schema, Status } from '../types/ai.ts';
loadEnv();

// Empty means "set AI_MODEL_<ROLE>". OpenAI and Google rename models often, so none are assumed.
const MODELS: Record<Provider, Partial<Record<Role | 'embed', string>>> = {
  anthropic: { fast: 'claude-haiku-5-5', reasoning: 'claude-opus-5-6', vision: 'claude-opus-5-6', council: 'claude-opus-5-6' },
  ollama: { embed: 'nomic-embed-text' }, // text roles use whatever model is installed
  openai: {},
  google: {},
};
const URLS = { ollama: 'http://127.0.0.1:11434/v1', openai: 'https://api.openai.com/v1', google: 'https://generativelanguage.googleapis.com/v1beta/openai' };
const KEYS = { openai: 'OPENAI_API_KEY', google: 'GEMINI_API_KEY' } as const;

/** `code` is an HTTP status, so a server can pass it straight on. */
export class AIError extends Error { code: number; constructor(message: string, code = 502) { super(message); this.code = code; } }
const env = (k: string): string => process.env[k]?.trim() ?? '';
export function provider(): Provider { const p = env('AI_PROVIDER') || 'ollama'; if (!(p in MODELS)) throw new AIError(`AI_PROVIDER is "${p}". Use ollama, anthropic, openai or google.`, 503); return p as Provider; }
const base = (p: keyof typeof URLS): string => (env('AI_URL') || URLS[p]).replace(/\/$/, '');
function headers(p: keyof typeof URLS): Record<string, string> { const key = p === 'ollama' ? '' : env(KEYS[p]); if (p !== 'ollama' && !key) throw new AIError(`Add ${KEYS[p]} to .env.`, 503); return { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) }; }

async function available(p: keyof typeof URLS): Promise<string[]> {
  let r: Response; try { r = await fetch(`${base(p)}/models`, { headers: headers(p), signal: AbortSignal.timeout(p === 'ollama' ? 1500 : 8000) }); } catch (e) { if (e instanceof AIError) throw e; throw new AIError(p === 'ollama' ? 'No AI model is running. Install Ollama, run "ollama pull llama3.2", then try again.' : `${p} is not answering.`, 503); }
  if (!r.ok) throw new AIError(`${p} refused the key or address (${r.status}).`, 503); const j = await r.json() as { data?: { id: string }[] | null }; return (j.data ?? []).map(m => m.id.replace(/^models\//, ''));
}
async function models(role: Role | 'embed'): Promise<string[]> {
  const p = provider(), set = (env(`AI_MODEL_${role.toUpperCase()}`) || MODELS[p][role] || '').split(',').map(s => s.trim()).filter(Boolean); if (set.length) return set;
  if (p === 'anthropic') throw new AIError('Claude has no embedding model. Use ollama, openai or google for embeddings.', 503);
  const list = await available(p); if (p === 'ollama') { const chat = list.find(m => !/embed/.test(m)); if (chat) return [chat]; throw new AIError('Ollama has no model yet. Run "ollama pull llama3.2".', 503); }
  throw new AIError(`Set AI_MODEL_${role.toUpperCase()} in .env. Your key can use: ${list.slice(0, 12).join(', ') || 'nothing yet'}.`, 503);
}
const first = async (role: Role | 'embed'): Promise<string> => (await models(role))[0]!;

/** Says whether AI is ready, without spending anything. */
export async function status(role: Role = 'reasoning'): Promise<Status> {
  let p: Provider = 'ollama'; try { p = provider(); if (p === 'anthropic') { if (!env('ANTHROPIC_API_KEY') && !env('ANTHROPIC_AUTH_TOKEN') && !env('ANTHROPIC_PROFILE')) throw new AIError('Add ANTHROPIC_API_KEY to .env.', 503); return { on: true, provider: p, model: await first(role), where: 'api.anthropic.com' }; }
    const list = await available(p), model = await first(role); if (p === 'ollama' && !list.some(m => m === model || m.split(':')[0] === model)) throw new AIError(`Ollama does not have ${model}. Run "ollama pull ${model}".`, 503); return { on: true, provider: p, model, where: new URL(base(p)).host };
  } catch (e) { return { on: false, provider: p, why: e instanceof Error ? e.message : String(e) }; }
}

async function claude(q: Ask, model: string, schema?: Schema): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk').catch(() => { throw new AIError('Run "npm install" in the main folder to use Claude.', 503); }), client = new Anthropic(), haiku = model.includes('haiku');
  try {
    const r = await client.beta.messages.create({
      model, max_tokens: 16000, ...(q.system && { system: q.system }), output_config: { effort: q.role === 'fast' ? 'low' : 'medium', ...(schema && { format: { type: 'json_schema' as const, schema } }) },
      // If a safety check declines the request, the API retries it on another Claude model. Haiku does not support this.
      ...(!haiku && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      messages: [{ role: 'user', content: [...(q.images ?? []).map(i => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.type, data: i.base64 } })), { type: 'text' as const, text: q.prompt }] }],
    });
    if (r.stop_reason === 'refusal') throw new AIError('The AI declined to answer that.', 422); if (r.stop_reason !== 'end_turn') throw new AIError(`The AI stopped early (${r.stop_reason}). Try again.`); return r.content.map(b => b.type === 'text' ? b.text : '').join('');
  } catch (e) {
    if (e instanceof AIError) throw e; if (e instanceof Anthropic.AuthenticationError) throw new AIError('Claude refused the key in .env.', 503); if (e instanceof Anthropic.NotFoundError) throw new AIError(`Claude has no model called ${model}.`, 503); if (e instanceof Anthropic.RateLimitError) throw new AIError('Claude is rate limited. Wait a minute and try again.', 429); if (e instanceof Anthropic.APIConnectionError) throw new AIError('Claude is not answering.', 503); if (e instanceof Anthropic.APIError) throw new AIError(`Claude returned an error: ${e.message}`); throw e;
  }
}
async function openaiStyle(p: keyof typeof URLS, q: Ask, model: string, schema?: Schema): Promise<string> {
  const content = q.images?.length ? [{ type: 'text', text: q.prompt }, ...q.images.map(i => ({ type: 'image_url', image_url: { url: `data:${i.type};base64,${i.base64}` } }))] : q.prompt, h = headers(p);
  let r: Response; try { r = await fetch(`${base(p)}/chat/completions`, { method: 'POST', headers: h, signal: AbortSignal.timeout(180_000), body: JSON.stringify({ model, messages: [...(q.system ? [{ role: 'system', content: q.system }] : []), { role: 'user', content }], ...(schema && { response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } }) }) }); } catch { throw new AIError('The AI model did not answer.', 503); }
  if (!r.ok) throw new AIError(`The AI model returned an error (${r.status}).`, r.status === 429 ? 429 : 502); const c = (await r.json() as { choices?: { message?: { content?: string }; finish_reason?: string }[] }).choices?.[0]; if (!c?.message?.content) throw new AIError('The AI model sent an empty answer.'); if (c.finish_reason === 'length') throw new AIError('The AI answer was cut off. Try a shorter question.'); return c.message.content;
}
async function send(q: Ask, schema?: Schema): Promise<string> { const p = provider(), model = q.model ?? await first(q.role ?? (q.images?.length ? 'vision' : 'reasoning')); return p === 'anthropic' ? claude(q, model, schema) : openaiStyle(p, q, model, schema); }

export const text = (q: Ask): Promise<string> => send(q);
/** Structured answer. Small local models can still miss the schema, so check values before trusting them. */
export async function json<T>(q: Ask, schema: Schema): Promise<T> {
  const raw = await send(q, schema); let v: unknown; try { v = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? ''); } catch { throw new AIError('The AI answer was not in the expected form. Try again.'); }
  if (!v || typeof v !== 'object' || schema.required.some(k => !(k in v))) throw new AIError('The AI answer was missing parts. Try again.'); return v as T;
}
export async function embed(input: string[]): Promise<number[][]> {
  if (!input.length) return []; const p = provider(), model = await first('embed'); if (p === 'anthropic') throw new AIError('Claude has no embedding model. Use ollama, openai or google for embeddings.', 503); const h = headers(p); let r: Response; try { r = await fetch(`${base(p)}/embeddings`, { method: 'POST', headers: h, signal: AbortSignal.timeout(60_000), body: JSON.stringify({ model, input }) }); } catch { throw new AIError('The embedding model did not answer.', 503); }
  if (!r.ok) throw new AIError(p === 'ollama' && r.status === 404 ? `Run "ollama pull ${model}" to compare notes by meaning.` : `The embedding model returned an error (${r.status}).`); const d = (await r.json() as { data: { index: number; embedding: number[] }[] }).data; return d.sort((a, b) => a.index - b.index).map(x => x.embedding);
}
/** Each voice answers alone, rotating through the council models, then one answer pulls them together. */
export async function council(question: string, voices: string[]): Promise<{ says: Opinion[]; verdict: string }> {
  const list = await models('council'), says = await Promise.all(voices.map(async (voice, i): Promise<Opinion> => { const model = list[i % list.length]!; return { voice, model, text: await text({ role: 'council', model, system: `You are one adviser on a council. Think only through this lens: ${voice}. Be direct, give your view and the biggest risk, under 120 words.`, prompt: question }) }; }));
  return { says, verdict: await text({ role: 'reasoning', system: 'Combine the council into one answer under 150 words: where they agree, the real disagreement, and one recommended next step.', prompt: `Question: ${question}\n\n${says.map(s => `${s.voice}:\n${s.text}`).join('\n\n')}` }) };
}
