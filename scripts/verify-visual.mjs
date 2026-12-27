// Opens every page listed in each module's verify.json, fails on page errors, and saves screenshots.
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { modules, read, root } from './modules.mjs';
const run = promisify(execFile), win = process.platform === 'win32', free = () => new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
async function browser() { const { chromium } = await import('playwright'), args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], own = '/opt/pw-browsers/chromium'; try { return await chromium.launch({ args }); } catch (e) { if (existsSync(own)) return chromium.launch({ args, executablePath: own }); throw new Error('Run "npx playwright install chromium" first.\n' + e.message.slice(0, 300)); } }

export async function visual(list, step) {
  const out = join(root, 'artifacts/screenshots'); mkdirSync(out, { recursive: true }); let b; await step('browser', async () => { b = await browser(); }); if (!b) return;
  // Pages are opened one module at a time because the 3D ones need the whole processor. Builds and servers start together.
  const ready = list.map(m => { const v = read(join(m.dir, 'verify.json')); return { m, v, up: start(m, v).then(s => ({ s }), e => ({ e })) }; });
  for (const { m, v, up } of ready) await step(`${m.name} pages`, async () => {
    const { s, e } = await up; if (e) throw e; const errors = [], warn = new Set(); let shots = 0;
    try {
      for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
        const c = await b.newContext({ viewport, reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(30_000); let at = '';
        const outside = u => u && !u.startsWith(s.url) && /^http/.test(u); p.on('pageerror', x => errors.push(`${at}: ${x.message}`)); p.on('console', x => { if (x.type() !== 'error') return; const u = x.location().url; outside(u) ? warn.add(new URL(u).host) : errors.push(`${at}: ${x.text().slice(0, 300)}`); });
        for (const r of v.routes) { at = `${r.name} (${size})`; try { await p.goto('about:blank'); await p.goto(s.url + r.path, { waitUntil: 'domcontentloaded' }); await p.waitForSelector(r.expect); await p.waitForTimeout(r.settle ?? 400); const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 1) errors.push(`${at}: ${wide}px wider than the screen`); await p.screenshot({ path: join(out, `${m.name}-${r.name}-${size}.png`), timeout: 60_000 }); shots++; } catch (x) { errors.push(`${at}: ${x.message.split('\n')[0]}`); } }
        await c.close();
      }
    } finally { s.stop(); }
    if (errors.length) throw new Error(errors.join('\n')); return `${shots} screenshots${warn.size ? `, outside sites had errors: ${[...warn].join(', ')}` : ''}`;
  });
  await b.close();
}
async function start(m, v) {
  if (v.build) await run('npm', ['run', 'build'], { cwd: m.dir, shell: win, maxBuffer: 1e8 }); const port = await free(), tmp = mkdtempSync(join(tmpdir(), 'verify-')), fill = x => x.replace('{port}', port).replace('{tmp}', tmp), [cmd, ...args] = v.start.map(fill), url = `http://localhost:${port}`; let log = '';
  const env = { ...process.env, ...Object.fromEntries(Object.entries(v.env || {}).map(([k, x]) => [k, fill(x)])), PORT: String(port) }, p = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd: m.dir, env, shell: win && cmd !== 'node', detached: !win, stdio: ['ignore', 'pipe', 'pipe'] }); p.stdout.on('data', d => { log += d; }); p.stderr.on('data', d => { log += d; }); let dead = false; p.on('exit', () => { dead = true; }); p.on('error', e => { log += e.message; dead = true; });
  const stop = () => { try { win ? spawn('taskkill', ['/pid', String(p.pid), '/T', '/F']) : process.kill(-p.pid, 'SIGTERM'); } catch { /* already stopped */ } setTimeout(() => rmSync(tmp, { recursive: true, force: true }), 500).unref(); }; process.once('exit', stop);
  for (let i = 0; i < 150; i++) { if (dead) throw new Error('Did not start:\n' + log.slice(-1500)); try { if ((await fetch(url)).ok) return { url, stop }; } catch { /* not up yet */ } await new Promise(r => setTimeout(r, 200)); } stop(); throw new Error('Did not answer in 30 seconds:\n' + log.slice(-1500));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { let bad = 0; await visual(modules(process.argv.slice(2)), async (n, f) => { try { console.log('pass ', n, await f() ?? ''); } catch (e) { bad++; console.log('FAIL ', n, '\n' + e.message); } }); process.exit(bad ? 1 : 0); }
