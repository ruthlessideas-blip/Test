const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
export default {
  async fetch(req, env) {
    const u = new URL(req.url), site = req.headers.get('sec-fetch-site'); if (site && site !== 'same-origin') return json({ error: 'Blocked a request from another site.' }, 403);
    if (env.LIMIT && !(await env.LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'local' })).success) return json({ error: 'Too many searches. Wait a minute.' }, 429);
    if (u.pathname === '/api/search') {
      const q = (u.searchParams.get('q') || '').trim().slice(0, 100); if (!q) return json({ error: 'Say or type an item first.' }, 400); if (!env.SERPER_API_KEY) return json({ error: 'nokey' }, 503);
      const r = await fetch(env.SERPER_URL || 'https://google.serper.dev/shopping', { method: 'POST', headers: { 'X-API-KEY': env.SERPER_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ q, gl: 'us' }) }); if (!r.ok) return json({ error: r.status === 403 || r.status === 401 ? 'The photo search key was refused.' : 'Photo search is not answering. Use a photo of your own.' }, 502);
      return json(((await r.json()).shopping || []).filter(x => /^https:|^data:image\//.test(x.imageUrl)).slice(0, 9).map(x => ({ title: x.title, shop: x.source, link: /^https:/.test(x.link) ? x.link : '', image: x.imageUrl })));
    }
    // Shop pictures come through here because browsers may not read other sites' pixels.
    if (u.pathname === '/api/img') {
      let t; try { t = new URL(u.searchParams.get('u')); } catch { return json({ error: 'Bad picture link.' }, 400); } if (t.protocol !== 'https:') return json({ error: 'Bad picture link.' }, 400);
      const r = await fetch(t, { headers: { accept: 'image/*' } }), type = r.headers.get('content-type') || ''; if (!r.ok || !/^image\/(png|jpe?g|webp|avif)/.test(type) || +r.headers.get('content-length') > 1e7) return json({ error: 'That picture did not load. Pick another.' }, 502); return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
    }
    return json({ error: 'Not found.' }, 404);
  },
};
