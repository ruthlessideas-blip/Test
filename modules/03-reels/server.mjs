import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { retext, STYLES } from './lib/beats.mjs';
import { loadEnv } from '../../shared/lib/env.ts';
import { hasFootage } from './lib/footage.mjs';
import { load, Oops, prepare, preview, render, save } from './lib/pipeline.mjs';
import { status, write } from './lib/writer.mjs';
loadEnv();
const here = dirname(fileURLToPath(import.meta.url)), data = process.env.DATA || join(here, 'data'), port = +process.env.PORT || 5103, own = new Set([`localhost:${port}`, `127.0.0.1:${port}`]), MAX = 1e9; mkdirSync(data, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' }, jobs = new Map(); let line = Promise.resolve();
/** One heavy job at a time. */
function start(id, fn) { const j = { step: 'Waiting', busy: true, error: '' }; jobs.set(id, j); line = line.then(() => fn(t => { j.step = t; })).then(() => { j.busy = false; }, e => { if (!(e instanceof Oops)) console.error(e); j.busy = false; j.error = e instanceof Oops ? e.message : 'Rendering failed. Details are in the terminal.'; }); }
const json = async q => { let b = ''; for await (const c of q) { b += c; if (b.length > 1e6) throw new Oops('Too much text.'); } return JSON.parse(b || '{}'); };
createServer(async (q, r) => {
  const send = (c, b) => { r.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify(b)); };
  try {
    if (!own.has(q.headers.host) || !['same-origin', 'none', undefined].includes(q.headers['sec-fetch-site'])) return send(403, { error: 'Open this app at localhost.' }); const u = new URL(q.url, 'http://x'), [, a, id, what] = u.pathname.split('/');
    if (a === 'api') {
      if (id === 'health') return send(200, { local: true }); if (id === 'styles') return send(200, STYLES); if (id === 'tools') return send(200, { ai: await status(), stock: hasFootage() }); if (q.method === 'POST' && q.headers['x-reels'] !== '1') return send(403, { error: 'Blocked.' });
      if (id === 'write' && q.method === 'POST') { try { return send(200, await write((await json(q)).topic)); } catch (e) { if (Number.isInteger(e.code)) throw new Oops(e.message); throw e; } }
      if (id === 'new' && q.method === 'POST') { const n = randomUUID(), dir = join(data, n), opt = JSON.parse(decodeURIComponent(q.headers['x-options'] || '%7B%7D')); mkdirSync(dir); let clip = null; if (+q.headers['content-length'] > 0) { let size = 0; clip = join(dir, 'upload'); try { await pipeline(q, new Transform({ transform(c, _, cb) { (size += c.length) > MAX ? cb(new Oops('Clips can be up to 1 GB.')) : cb(null, c); } }), createWriteStream(clip)); } catch (e) { await rm(dir, { recursive: true, force: true }); throw e; } } start(n, async t => { await prepare(dir, { clip, script: String(opt.script || ''), hook: String(opt.hook || ''), style: opt.style, stock: opt.stock === true, footage: (Array.isArray(opt.footage) ? opt.footage : []).slice(0, 40).map(x => String(x).slice(0, 60)) }, t); await preview(dir, t); }); return send(200, { id: n }); }
      if (!/^[0-9a-f-]{36}$/.test(id) || !existsSync(join(data, id))) return send(404, { error: 'That reel is gone.' }); const dir = join(data, id), ready = existsSync(join(dir, 'project.json'));
      if (q.method === 'GET' && !what) return send(200, { job: jobs.get(id) || { busy: false }, project: ready ? await load(dir) : null }); if (jobs.get(id)?.busy) return send(409, { error: 'Still working on this one.' }); if (!ready) return send(409, { error: 'Start again with a new clip.' });
      if (q.method === 'POST' && what === 'edit') { const b = await json(q), p = await load(dir); if (b.style) { if (!STYLES[b.style]) throw new Oops('Pick one of the styles.'); if (b.style === 'words-behind-head' && !p.video) throw new Oops('Behind the head needs a clip with a person in it.'); p.style = b.style; } if (typeof b.hook === 'string') p.hook = b.hook.trim().slice(0, 80); if (Array.isArray(b.captions) && b.captions.length === p.beats.length) p.beats = p.beats.map((x, i) => retext(x, String(b.captions[i]).slice(0, 80))).filter(Boolean); if (!p.beats.length) throw new Oops('Keep at least one caption.'); delete p.out; delete p.check; await save(dir, p); start(id, t => preview(dir, t)); return send(200, {}); }
      if (q.method === 'POST' && what === 'render') { start(id, t => render(dir, t)); return send(200, {}); }
      if (/^(preview-[123]\.jpg|reel\.mp4)$/.test(what)) { const f = join(dir, what); if (!existsSync(f)) return send(404, { error: 'Not ready.' }); const size = statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), s = m ? +m[1] : 0, e = m?.[2] ? Math.min(+m[2], size - 1) : size - 1; if (s > e) { r.writeHead(416); return r.end(); } r.writeHead(m ? 206 : 200, { 'content-type': TYPES[extname(f)], 'accept-ranges': 'bytes', 'content-length': e - s + 1, ...(m && { 'content-range': `bytes ${s}-${e}/${size}` }) }); return createReadStream(f, { start: s, end: e }).pipe(r); }
      return send(404, { error: 'Not found.' });
    }
    const f = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' }[u.pathname]; if (!f) return send(404, { error: 'Not found.' }); r.writeHead(200, { 'content-type': TYPES[extname(f)] }); r.end(await readFile(join(here, 'public', f)));
  } catch (e) { if (!(e instanceof Oops) && !(e instanceof SyntaxError)) console.error(e); if (!r.headersSent) send(e instanceof Oops || e instanceof SyntaxError ? 400 : 500, { error: e instanceof Oops ? e.message : 'Something went wrong. Details are in the terminal.' }); }
}).listen(port, '127.0.0.1', () => console.log(`Reels: http://localhost:${port}`));
