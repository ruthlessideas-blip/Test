import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../../../shared/lib/env.ts';
import { makeApi } from './api.mjs';
import { Vault } from './vault.mjs';

loadEnv();
const here = join(dirname(fileURLToPath(import.meta.url)), '..'), data = process.env.DATA || join(here, 'data'), port = +process.env.PORT || 5105, dev = process.argv.includes('--dev');
mkdirSync(data, { recursive: true });
const vault = await new Vault(resolve(here, process.env.LOCAL_VAULT_PATH || './vault')).open(join(here, 'seed')), api = makeApi(vault, join(data, 'brain.db'));
const vite = dev && await (await import('vite')).createServer({ root: here, server: { middlewareMode: true, hmr: { port: port + 1000 } }, appType: 'spa' });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }, own = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);

createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  try {
    // Your notes are private: only this computer, and only this page, may use the API.
    if (!own.has(req.headers.host)) return send(403, { error: 'Open this app at localhost.' });
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return send(403, { error: 'Blocked a request from another site.' });
      const fn = api[`${req.method} ${url.pathname.slice(5)}`]; if (!fn) return send(404, { error: 'Not found.' }); let args = Object.fromEntries(url.searchParams);
      if (req.method === 'POST') { if (req.headers['content-type'] !== 'application/json') return send(415, { error: 'Send JSON.' }); const parts = []; let size = 0; for await (const c of req) { if ((size += c.length) > 4e7) return send(413, { error: 'That file is too large. The limit is about 28 MB.' }); parts.push(c); } args = JSON.parse(Buffer.concat(parts)); if (!args || typeof args !== 'object') return send(400, { error: 'Send JSON.' }); }
      return send(200, await fn(args));
    }
    if (vite) return vite.middlewares(req, res);
    const p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, ''), file = join(here, 'dist', extname(p) ? p : 'index.html'), body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body);
  } catch (e) { const code = Number.isInteger(e.code) ? e.code : e.code === 'ENOENT' ? 404 : e instanceof SyntaxError ? 400 : 500; if (code === 500) console.error(e); if (!res.headersSent) send(code, { error: code === 500 ? 'Something went wrong. Details are in the terminal.' : e.message }); }
}).listen(port, '127.0.0.1', () => console.log(`Second Brain: http://localhost:${port}\nNotes folder: ${vault.root}`));
