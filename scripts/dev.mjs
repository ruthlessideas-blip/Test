// Starts one module: npm run dev -- 05
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { modules, read, root } from './modules.mjs';
if (!process.argv[2]) { console.log('Pick one:\n' + modules().map(m => `  npm run dev -- ${m.name.slice(0, 2)}   ${m.name}`).join('\n')); process.exit(1); }
const [m] = modules([process.argv[2]]), s = read(join(m.dir, 'package.json')).scripts, env = join(root, '.env'), worker = existsSync(join(m.dir, 'wrangler.jsonc')) && existsSync(env); // Workers read the root .env this way
spawn('npm', ['run', s.dev ? 'dev' : 'start', ...(worker ? ['--', '--env-file', env] : [])], { cwd: m.dir, stdio: 'inherit', shell: process.platform === 'win32' }).on('exit', c => process.exit(c ?? 1));
