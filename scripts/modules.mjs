import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('..', import.meta.url));
/** Module folders, or only those whose number or name starts with one of `pick`. */
export function modules(pick = []) { const all = readdirSync(join(root, 'modules')).filter(d => /^\d\d-/.test(d)).sort().map(name => ({ name, dir: join(root, 'modules', name) })), out = all.filter(m => !pick.length || pick.some(p => m.name.startsWith(p.padStart(2, '0')))); if (!out.length) { console.error(`No module matches ${pick.join(', ')}. There are: ${all.map(m => m.name).join(', ')}`); process.exit(1); } return out; }
export const read = f => JSON.parse(readFileSync(f, 'utf8'));
