// Runs one command in every module: node scripts/each.mjs npm ci
import { spawnSync } from 'node:child_process';
import { modules } from './modules.mjs';
const [cmd, ...args] = process.argv.slice(2); let bad = 0; for (const m of modules()) { console.log(m.name); if (spawnSync(cmd, args, { cwd: m.dir, stdio: 'inherit', shell: process.platform === 'win32' }).status) bad++; } process.exit(bad ? 1 : 0);
