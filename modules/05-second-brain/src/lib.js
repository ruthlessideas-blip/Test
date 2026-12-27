import { useCallback, useEffect, useState } from 'react';
export async function api(name, body) {
  const get = body === undefined || body?.get, r = await fetch('/api/' + name + (body?.get ? '?' + new URLSearchParams(body.get) : ''), get ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error('The app is not running. Start it again in the terminal.'); });
  const j = await r.json().catch(() => ({ error: 'The app sent an unreadable answer.' })); if (!r.ok) throw Object.assign(new Error(j.error), { code: r.status }); return j;
}
export function useApi(name) { const [data, set] = useState(null), [error, fail] = useState(''); const load = useCallback(() => api(name).then(d => { set(d); fail(''); }, e => fail(e.message)), [name]); useEffect(() => { load(); }, [load]); return [data, load, error]; }
