import { DurableObject } from 'cloudflare:workers';
import { renderSVG } from 'uqr';
import { blocked, cleanWord, LIMITS, slugOf } from './rules.js';

const json = (b, status = 200, h = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
class Stop extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const text = (v, max, what, optional) => { v = typeof v === 'string' ? v.trim() : ''; if (!v && !optional) throw new Stop(`Add ${what}.`); return v.slice(0, max); };
const FILE = /^plugins\/[a-z0-9-]+\/[a-z0-9.-]+$/, TYPES = { zip: 'application/zip', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg' };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname; if (!p.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (req.method !== 'GET' && req.headers.get('origin') && new URL(req.headers.get('origin')).host !== url.host) throw new Stop('Blocked a request from another site.', 403);
      if (p === '/api/search') return await search(url.searchParams.get('q') || '');
      const qr = p.match(/^\/api\/qr\/([a-z0-9-]{1,40})\.svg$/); if (qr) return new Response(renderSVG(`${url.origin}/r/${qr[1]}`, { border: 2 }), { headers: { 'content-type': 'image/svg+xml' } });
      if (p.startsWith('/api/file/')) return await file(req, env, decodeURIComponent(p.slice(10)));
      return await env.HUB.get(env.HUB.idFromName('main')).fetch(req);
    } catch (e) { if (!e.code) console.error(e); return json({ error: e.code ? e.message : 'Something went wrong. Try again.' }, e.code || 500); }
  },
};

async function search(q) {
  q = q.trim().slice(0, 80); if (q.length < 2) return json([]);
  const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: q, entity: 'song', limit: 8 }), { cf: { cacheTtl: 86400, cacheEverything: true } }); if (!r.ok) throw new Stop('Song search is busy. Type the song and artist instead.', 503);
  const seen = new Set(); return json((await r.json()).results.map(x => ({ track: x.trackName, artist: x.artistName, genre: x.primaryGenreName, art: x.artworkUrl60, explicit: x.trackExplicitness === 'explicit' })).filter(x => { const k = (x.track + x.artist).toLowerCase(); return x.track && !seen.has(k) && seen.add(k); }).slice(0, 6), 200, { 'cache-control': 'public, max-age=3600' });
}
async function file(req, env, key) {
  if (!FILE.test(key)) throw new Stop('No such file.', 404); const ext = key.split('.').pop();
  if (req.method === 'PUT') { const ok = await env.HUB.get(env.HUB.idFromName('main')).check(req.headers.get('authorization'), req.headers.get('cf-connecting-ip')); if (!ok) throw new Stop('Sign in first.', 401); if (!TYPES[ext]) throw new Stop('Use a zip for downloads and mp3, wav, m4a or ogg for demos.'); const size = +req.headers.get('content-length'); if (!(size > 0 && size <= 95e6)) throw new Stop('Files can be up to 95 MB.', 413); await env.FILES.put(key, req.body.pipeThrough(new FixedLengthStream(size)), { httpMetadata: { contentType: TYPES[ext] } }); return json({ key }); }
  const o = await env.FILES.get(key, { range: req.headers }); if (!o) throw new Stop('No such file.', 404); const h = { 'content-type': TYPES[ext] || 'application/octet-stream', 'accept-ranges': 'bytes', etag: o.httpEtag, 'x-content-type-options': 'nosniff' }; if (ext === 'zip') h['content-disposition'] = `attachment; filename="${key.split('/').pop()}"`;
  if (req.headers.has('range') && o.range) { const a = o.range.offset ?? 0, n = o.range.length ?? o.size - a; return new Response(o.body, { status: 206, headers: { ...h, 'content-range': `bytes ${a}-${a + n - 1}/${o.size}` } }); } return new Response(o.body, { headers: h });
}

const STATUS = ['new', 'approved', 'next', 'played', 'rejected'];
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.sql.exec(`
      CREATE TABLE IF NOT EXISTS gigs(slug TEXT PRIMARY KEY, venue TEXT, date TEXT, paused INT DEFAULT 0, tip TEXT DEFAULT '', made INT);
      CREATE TABLE IF NOT EXISTS reqs(id INTEGER PRIMARY KEY, gig TEXT, track TEXT, artist TEXT, genre TEXT, art TEXT, who TEXT, status TEXT DEFAULT 'new', device TEXT, ip TEXT, at INT);
      CREATE INDEX IF NOT EXISTS reqs_gig ON reqs(gig, status);
      CREATE TABLE IF NOT EXISTS votes(req INT, device TEXT, PRIMARY KEY(req, device));
      CREATE TABLE IF NOT EXISTS hits(k TEXT, at INT); CREATE INDEX IF NOT EXISTS hits_k ON hits(k, at);
      CREATE TABLE IF NOT EXISTS blocks(word TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, who TEXT, text TEXT, at INT);
      CREATE TABLE IF NOT EXISTS plugins(slug TEXT PRIMARY KEY, name TEXT, about TEXT, version TEXT, changelog TEXT, file TEXT, dry TEXT, wet TEXT, at INT);
      CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY, plugin TEXT, text TEXT, contact TEXT, at INT);`);
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  /** Sliding window. Throws when the caller has done this too often. */
  limit(k, max, mins, msg, count = true) { const now = Date.now(); this.sql.exec('DELETE FROM hits WHERE at<?', now - 36e5); if (this.all('SELECT count(*) n FROM hits WHERE k=? AND at>?', k, now - mins * 6e4)[0].n >= max) throw new Stop(msg, 429); if (count) this.sql.exec('INSERT INTO hits VALUES(?,?)', k, now); }
  async check(header, ip = '?') {
    if (!this.env.TEAM_PASSWORD) throw new Stop('No team password is set on the server yet.', 503); const k = 'login:' + ip; this.limit(k, 12, 15, 'Too many wrong passwords. Wait 15 minutes.', false);
    const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), a = await h(String(header || '').replace(/^Bearer /, '')), b = await h(encodeURIComponent(this.env.TEAM_PASSWORD)), ok = a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0; if (!ok && header) this.sql.exec('INSERT INTO hits VALUES(?,?)', k, Date.now()); return ok;
  }
  gig(slug) { const g = this.all('SELECT * FROM gigs WHERE slug=?', String(slug))[0]; if (!g) throw new Stop('No gig at this link. Check the code on your table.', 404); return g; }
  board(slug, booth) {
    const g = this.gig(slug), rows = this.all(`SELECT r.id,track,artist,genre,art,who,status,at,(SELECT count(*) FROM votes WHERE req=r.id) votes FROM reqs r WHERE gig=? ${booth ? '' : "AND status IN('approved','next')"} ORDER BY status='next' DESC, votes DESC, at`, slug);
    return { gig: { slug: g.slug, venue: g.venue, date: g.date, paused: !!g.paused, tip: g.tip }, reqs: booth ? rows : rows.map(({ who, ...r }) => r) };
  }
  push(slug) { for (const ws of this.ctx.getWebSockets(slug)) { try { ws.send(JSON.stringify(this.board(slug, ws.deserializeAttachment()?.booth))); } catch { /* the page reconnects by itself */ } } }
  async webSocketMessage(ws, m) { const a = ws.deserializeAttachment(); let d; try { d = JSON.parse(m); } catch { return; } if (d.ping) return ws.send('{"pong":1}'); if (d.auth) { let ok = false; try { ok = await this.check('Bearer ' + d.auth, a.ip); } catch { /* treated as a wrong password */ } if (!ok) return ws.close(4001, 'password'); ws.serializeAttachment({ ...a, booth: true }); ws.send(JSON.stringify(this.board(a.slug, true))); } }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ } }

  async fetch(req) {
    const url = new URL(req.url), [, , what, arg, act] = url.pathname.split('/'), ip = req.headers.get('cf-connecting-ip') || 'local', post = req.method === 'POST';
    try {
      if (what === 'live') { if (req.headers.get('upgrade') !== 'websocket') throw new Stop('Expected a live connection.', 426); this.gig(arg); const [a, b] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(b, [arg]); b.serializeAttachment({ slug: arg, ip }); b.send(JSON.stringify(this.board(arg, false))); return new Response(null, { status: 101, webSocket: a }); }
      let b = {}; if (post) { if (!/^application\/json/.test(req.headers.get('content-type'))) throw new Stop('Send JSON.', 415); const t = await req.text(); if (t.length > 2e4) throw new Stop('That is too long.', 413); try { b = JSON.parse(t); } catch { throw new Stop('Send JSON.'); } if (!b || typeof b !== 'object') throw new Stop('Send JSON.'); }

      // ---- open to the crowd
      if (what === 'board') return json(this.board(arg, false));
      if (what === 'plugins' && !post) return json(this.all('SELECT * FROM plugins ORDER BY name'));
      const device = /^[a-f0-9-]{36}$/.test(b.device) ? b.device : '';
      if (post && what === 'request') {
        const g = this.gig(arg); if (g.paused) throw new Stop('The DJ has paused requests. Try again soon.', 423); if (!device) throw new Stop('Reload the page and try again.');
        const track = text(b.track, 120, 'a song'), artist = text(b.artist, 120, 'an artist', true), who = text(b.who, 40, '', true); if (blocked([track, artist, who].join(' '), this.all('SELECT word FROM blocks').map(x => x.word))) throw new Stop('The DJ is not taking that one tonight.', 422);
        const same = this.all("SELECT id,status FROM reqs WHERE gig=? AND lower(track)=lower(?) AND lower(artist)=lower(?) AND status IN('new','approved','next')", arg, track, artist)[0];
        this.limit('req:' + device, LIMITS.device, 10, 'That is plenty for now. Try again in a few minutes.'); this.limit('ip:' + ip, LIMITS.ip, 10, 'Lots of requests from here right now. Try again in a few minutes.');
        const id = same?.id ?? this.all('INSERT INTO reqs(gig,track,artist,genre,art,who,device,ip,at) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id', arg, track, artist, text(b.genre, 40, '', true), /^https:\/\/[\w-]+\.mzstatic\.com\//.test(b.art) ? b.art.slice(0, 300) : '', who, device, ip, Date.now())[0].id;
        this.sql.exec('INSERT OR IGNORE INTO votes VALUES(?,?)', id, device); this.push(arg); return json({ id, already: !!same });
      }
      if (post && what === 'vote') { if (!device) throw new Stop('Reload the page and try again.'); this.limit('vote:' + device, 40, 10, 'Slow down a little.'); this.limit('vip:' + ip, 600, 10, 'Lots of votes from here right now.'); if (!this.all("SELECT 1 FROM reqs WHERE id=? AND gig=? AND status IN('approved','next')", +b.id, arg).length) throw new Stop('That song is no longer in the list.', 404); this.sql.exec(b.on === false ? 'DELETE FROM votes WHERE req=? AND device=?' : 'INSERT OR IGNORE INTO votes VALUES(?,?)', +b.id, device); this.push(arg); return json({}); }
      if (post && what === 'feedback') { this.limit('fb:' + ip, 5, 60, 'Thanks. Try again in an hour.'); if (!this.all('SELECT 1 FROM plugins WHERE slug=?', String(arg)).length) throw new Stop('No such plugin.', 404); this.sql.exec('INSERT INTO feedback(plugin,text,contact,at) VALUES(?,?,?,?)', arg, text(b.text, 3000, 'your feedback'), text(b.contact, 120, '', true), Date.now()); return json({}); }

      // ---- the team only
      if (!await this.check(req.headers.get('authorization'), ip)) throw new Stop('Wrong password.', 401);
      if (what === 'login') return json({});
      if (what === 'gigs' && !post) return json(this.all("SELECT g.*,(SELECT count(*) FROM reqs WHERE gig=g.slug) n FROM gigs g ORDER BY date DESC, made DESC"));
      if (what === 'gigs') { const venue = text(b.venue, 80, 'a venue'), date = /^\d{4}-\d\d-\d\d$/.test(b.date) ? b.date : new Date().toISOString().slice(0, 10); let tip = text(b.tip, 300, '', true); if (tip) { try { if (new URL(tip).protocol !== 'https:') throw 0; } catch { throw new Stop('The tip link must start with https://'); } } let slug = slugOf(venue, date), base = slug, i = 2; while (this.all('SELECT 1 FROM gigs WHERE slug=?', slug).length) slug = base + '-' + i++; this.sql.exec('INSERT INTO gigs(slug,venue,date,tip,made) VALUES(?,?,?,?,?)', slug, venue, date, tip, Date.now()); return json({ slug }); }
      if (what === 'pause') { this.gig(arg); this.sql.exec('UPDATE gigs SET paused=? WHERE slug=?', b.on ? 1 : 0, arg); this.push(arg); return json({}); }
      if (what === 'status') { if (!STATUS.includes(b.status)) throw new Stop('Unknown status.'); const r = this.all('SELECT * FROM reqs WHERE id=? AND gig=?', +b.id, arg)[0]; if (!r) throw new Stop('That request is gone.', 404); if (b.status === 'next') this.sql.exec("UPDATE reqs SET status='approved' WHERE gig=? AND status='next'", arg); this.sql.exec('UPDATE reqs SET status=? WHERE id=?', b.status, r.id); this.push(arg); return json({}); }
      if (what === 'block') { const w = cleanWord(text(b.word, 80, 'an artist, song or word')); if (w.length < 2) throw new Stop('Use at least two letters.'); if (b.on === false) this.sql.exec('DELETE FROM blocks WHERE word=?', w); else { this.sql.exec('INSERT OR IGNORE INTO blocks VALUES(?)', w); if (arg) { for (const r of this.all("SELECT id,track,artist FROM reqs WHERE gig=? AND status IN('new','approved','next')", arg)) if (blocked(r.track + ' ' + r.artist, [w])) this.sql.exec("UPDATE reqs SET status='rejected' WHERE id=?", r.id); this.push(arg); } } return json(this.all('SELECT word FROM blocks ORDER BY word').map(x => x.word)); }
      if (what === 'blocks') return json(this.all('SELECT word FROM blocks ORDER BY word').map(x => x.word));
      if (what === 'stats') { const g = this.gig(arg), top = c => this.all(`SELECT ${c} name, count(*) n, sum((SELECT count(*) FROM votes WHERE req=r.id)) votes FROM reqs r WHERE gig=? AND ${c}<>'' GROUP BY lower(${c}) ORDER BY votes DESC, n DESC LIMIT 10`, arg); return json({ venue: g.venue, date: g.date, artists: top('artist'), songs: top('track'), genres: top('genre'), by: Object.fromEntries(this.all('SELECT status,count(*) n FROM reqs WHERE gig=? GROUP BY status', arg).map(x => [x.status, x.n])), people: this.all('SELECT count(DISTINCT device) n FROM (SELECT device FROM reqs WHERE gig=?1 UNION SELECT device FROM votes WHERE req IN(SELECT id FROM reqs WHERE gig=?1))', arg)[0].n }); }
      if (what === 'notes') { if (post) { if (b.remove) this.sql.exec('DELETE FROM notes WHERE id=?', +b.remove); else this.sql.exec('INSERT INTO notes(who,text,at) VALUES(?,?,?)', text(b.who, 40, 'your name'), text(b.text, 4000, 'a note'), Date.now()); } return json(this.all('SELECT * FROM notes ORDER BY id DESC LIMIT 100')); }
      if (what === 'plugins') { if (b.remove) { this.sql.exec('DELETE FROM plugins WHERE slug=?', String(b.remove)); return json({}); } const name = text(b.name, 60, 'a name'), f = k => b[k] && FILE.test(b[k]) ? b[k] : null, old = this.all('SELECT * FROM plugins WHERE slug=?', slugOf(name))[0]; this.sql.exec('INSERT OR REPLACE INTO plugins VALUES(?,?,?,?,?,?,?,?,?)', slugOf(name), name, text(b.about, 1000, 'a short description'), text(b.version, 20, 'a version'), text(b.changelog, 4000, '', true), f('file') ?? old?.file ?? '', f('dry') ?? old?.dry ?? '', f('wet') ?? old?.wet ?? '', Date.now()); return json({ slug: slugOf(name) }); }
      if (what === 'inbox') return json(this.all('SELECT * FROM feedback ORDER BY id DESC LIMIT 200'));
      throw new Stop('Not found.', 404);
    } catch (e) { if (!e.code) console.error(e); return json({ error: e.code ? e.message : 'Something went wrong. Try again.' }, e.code || 500); }
  }
}
