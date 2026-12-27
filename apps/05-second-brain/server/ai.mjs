// Optional. Any OpenAI-style endpoint works; the default is Ollama on this computer.
const URL_ = (process.env.AI_URL || 'http://127.0.0.1:11434/v1').replace(/\/$/, ''), KEY = process.env.AI_KEY; let MODEL = process.env.AI_MODEL;
const head = { 'content-type': 'application/json', ...(KEY && { authorization: 'Bearer ' + KEY }) };
export async function status() { try { const r = await fetch(URL_ + '/models', { headers: head, signal: AbortSignal.timeout(1500) }), list = (await r.json()).data?.map(m => m.id) || []; MODEL ||= list[0]; return { on: r.ok && !!MODEL, model: MODEL, where: new URL(URL_).host }; } catch { return { on: false }; } }
export async function ask(system, user, json) {
  if (!MODEL && !(await status()).on) throw Object.assign(new Error('No AI model is running. Install Ollama, run "ollama pull llama3.2", then try again.'), { code: 503 });
  let r; try { r = await fetch(URL_ + '/chat/completions', { method: 'POST', headers: head, signal: AbortSignal.timeout(180000), body: JSON.stringify({ model: MODEL, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json && { response_format: { type: 'json_object' } }) }) }); } catch { throw Object.assign(new Error('The AI model did not answer.'), { code: 503 }); }
  if (!r.ok) throw Object.assign(new Error(`The AI model returned an error (${r.status}).`), { code: 502 }); const t = (await r.json()).choices?.[0]?.message?.content || ''; return json ? JSON.parse(t.match(/\{[\s\S]*\}/)?.[0] || '{}') : t;
}
