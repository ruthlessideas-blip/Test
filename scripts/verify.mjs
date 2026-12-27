// npm run verify            everything
// npm run verify -- 04 05   only those modules
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { modules, root } from './modules.mjs';
import { visual } from './verify-visual.mjs';
const run = promisify(execFile), list = modules(process.argv.slice(2)), t0 = Date.now(); let failed = 0;
const step = async (name, fn) => { const t = Date.now(); try { const note = await fn(); console.log(`pass  ${name}${note ? '  ' + note : ''}  (${((Date.now() - t) / 1000).toFixed(1)}s)`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${String(e.stdout || '').slice(-3000)}${String(e.stderr || e.message).slice(-2000)}`); } };
const node = (args, cwd) => run(process.execPath, args, { cwd, maxBuffer: 1e8 }), count = o => (o.stdout.match(/(?:#|ℹ) pass (\d+)/)?.[1] ?? '?') + ' tests';

/** Modules may use shared/ and npm packages, never each other. */
function isolated() {
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => /^(node_modules|dist|data|vault|shots|\.wrangler)$/.test(e.name) ? [] : e.isDirectory() ? walk(join(d, e.name)) : /\.(m?[jt]s|[jt]sx)$/.test(e.name) ? [join(d, e.name)] : []), bad = [];
  for (const m of modules()) for (const f of walk(m.dir)) for (const [, p] of readFileSync(f, 'utf8').matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) { const to = relative(root, resolve(dirname(f), p)).replaceAll('\\', '/'); if (!to.startsWith(`modules/${m.name}/`) && !/^shared\/(ui|types)\/|^shared\/lib\//.test(to)) bad.push(`${relative(root, f)} imports ${to}`); }
  if (bad.length) throw new Error(bad.join('\n'));
}
await Promise.all([
  step('types', async () => { await node([join(root, 'node_modules/typescript/bin/tsc'), '--noEmit'], root); }), step('isolation', isolated),
  step('shared', async () => count(await node(['--test', '--test-reporter=tap', 'shared/test/*.test.ts'], root))),
]);
// Two at a time, so slower computers are not swamped.
const queue = [...list]; await Promise.all([1, 2].map(async () => { for (let m; (m = queue.shift());) await step(`${m.name} tests`, async () => count(await node(['--test', '--test-reporter=tap'], m.dir))); }));
await visual(list, step); console.log(`${failed ? failed + ' failed' : 'All passed'} in ${((Date.now() - t0) / 1000).toFixed(0)}s`); process.exit(failed ? 1 : 0);
