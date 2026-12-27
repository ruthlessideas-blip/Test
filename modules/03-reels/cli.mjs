#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../../shared/lib/env.ts';
import { STYLES } from './lib/beats.mjs';
import { prepare, preview, render } from './lib/pipeline.mjs';
loadEnv();
const { values: v, positionals: [clip] } = parseArgs({ allowPositionals: true, options: { style: { type: 'string', default: 'kinetic-type' }, script: { type: 'string' }, hook: { type: 'string' }, out: { type: 'string', default: 'reel.mp4' }, stock: { type: 'boolean' }, force: { type: 'boolean' } } });
if (!clip && !v.script) { console.log(`npm run reel -- clip.mp4 [--style ${Object.keys(STYLES).join('|')}] [--script notes.txt] [--hook "text"] [--stock] [--out reel.mp4]`); process.exit(1); }
const dir = await mkdtemp(join(tmpdir(), 'reel-')), tell = t => process.stdout.isTTY && process.stdout.write(`\r\x1b[K${t}`);
try { await prepare(dir, { clip, style: v.style, hook: v.hook, stock: v.stock, script: v.script && await readFile(v.script, 'utf8') }, tell); const c = await preview(dir, tell); if (c.problems.length && !v.force) { console.error('\nNot rendered:\n' + c.problems.join('\n') + '\nAdd --force to render anyway.'); process.exitCode = 1; } else { const r = await render(dir, tell); await copyFile(join(dir, r.file), v.out); console.log(`\nSaved ${v.out} at ${r.lufs} LUFS`); } } catch (e) { console.error('\n' + e.message); process.exitCode = 1; } finally { await rm(dir, { recursive: true, force: true }); }
