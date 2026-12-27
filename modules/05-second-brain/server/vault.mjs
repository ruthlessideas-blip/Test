import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { parseNote } from './text.mjs';
const run = promisify(execFile), hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
export class Oops extends Error { constructor(m, code = 400) { super(m); this.code = code; } }

/** A folder of plain Markdown. Every write is wrapped in git commits so it can be undone. */
export class Vault {
  constructor(root) { this.root = resolve(root); this.queue = Promise.resolve(); }
  async open(seed) {
    if (!existsSync(this.root)) { await mkdir(this.root, { recursive: true }); if (seed) await cp(seed, this.root, { recursive: true }); }
    this.root = await realpath(this.root); if (!existsSync(join(this.root, '.git'))) await this.git('init', '-q'); await this.snapshot('Start of history'); return this;
  }
  async git(...a) { return (await run('git', ['-C', this.root, '-c', 'user.name=Second Brain', '-c', 'user.email=second-brain@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { maxBuffer: 1e8 })).stdout.trim(); }
  async snapshot(msg) { await this.git('add', '-A', '--', '*.md').catch(e => { if (!/did not match/.test(e.stderr)) throw e; }); if (await this.git('diff', '--cached', '--name-only')) await this.git('commit', '-q', '-m', msg); return this.git('rev-parse', 'HEAD').catch(() => ''); }
  /** One change at a time: save what is there, make the change, save the result. */
  change(msg, fn) { const job = this.queue.then(async () => { await this.snapshot('Before: ' + msg); const out = await fn(); return { out, commit: await this.snapshot(msg) }; }); this.queue = job.catch(() => {}); return job; }
  async file(path, creating) {
    if (typeof path !== 'string' || !path.endsWith('.md') || path.includes('\0') || path.split(/[\\/]/).some(p => p.startsWith('.'))) throw new Oops('That is not a note path.');
    const full = resolve(this.root, path); if (!full.startsWith(this.root + sep)) throw new Oops('That path is outside the vault.');
    let dir = dirname(full); while (!existsSync(dir)) dir = dirname(dir); const real = await realpath(existsSync(full) ? full : dir); if (real !== this.root && !real.startsWith(this.root + sep)) throw new Oops('That path is outside the vault.');
    if (!creating && !existsSync(full)) throw new Oops('That note no longer exists.', 404); return full;
  }
  async list() {
    const out = []; const walk = async (dir, rel) => { for (const e of await readdir(dir, { withFileTypes: true })) { if (e.name.startsWith('.') || e.name === 'node_modules') continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) await walk(join(dir, e.name), r); else if (e.isFile() && e.name.endsWith('.md')) { const f = join(dir, e.name); out.push({ ...parseNote(r, await readFile(f, 'utf8')), at: (await stat(f)).mtimeMs }); } } };
    await walk(this.root, ''); return out.sort((a, b) => a.path.localeCompare(b.path));
  }
  async read(path) { const raw = await readFile(await this.file(path), 'utf8'); return { ...parseNote(path, raw), raw, rev: hash(raw) }; }
  /** `rev` is what the editor loaded. If the file moved on since then, nothing is written. */
  async save(path, raw, rev) { const f = await this.file(path); await this.change('Edit ' + path, async () => { if (hash(await readFile(f, 'utf8')) !== rev) throw new Oops('This note changed on disk since you opened it. Copy your text, reopen the note and try again.', 409); await writeFile(f, raw); }); return { rev: hash(raw) }; }
  async free(path) { let p = path, i = 2; while (existsSync(await this.file(p, true))) p = path.replace(/\.md$/, `-${i++}.md`); return p; }
  async create(items, msg) { return (await this.change(msg, async () => { const made = []; for (const { path, raw } of items) { const p = await this.free(path), f = await this.file(p, true); await mkdir(dirname(f), { recursive: true }); await writeFile(f, raw, { flag: 'wx' }); made.push(p); } return made; })).out; }
  async reorganize(moves) {
    return this.change(`Reorganize ${moves.length} note${moves.length === 1 ? '' : 's'}`, async () => {
      const plan = []; for (const m of moves) { if (!/^[\w][\w -]*$/.test(m.folder)) throw new Oops('Folder names can use letters, numbers, spaces and dashes.'); plan.push([await this.file(m.path), await this.free(m.folder + '/' + m.path.split('/').pop()), m]); }
      for (const [from, to, m] of plan) { const f = await this.file(to, true); await mkdir(dirname(f), { recursive: true }); if (m.links?.length) { const raw = await readFile(from, 'utf8'); await writeFile(from, raw.trimEnd() + '\n\nRelated: ' + m.links.map(l => `[[${String(l).replace(/[[\]\n]/g, '')}]]`).join(', ') + '\n'); } await rename(from, f); } return plan.map(p => p[1]);
    });
  }
  /** Reverses one commit with a new one, so later edits survive. */
  async undo(commit) { if (!/^[0-9a-f]{40}$/.test(commit)) throw new Oops('Nothing to undo.'); const job = this.queue.then(async () => { await this.snapshot('Before: undo'); try { await this.git('revert', '--no-edit', commit); } catch { await this.git('revert', '--abort').catch(() => {}); throw new Oops('Those notes were edited since, so this cannot be undone automatically. Every version is still in the vault’s git history.', 409); } }); this.queue = job.catch(() => {}); return job; }
}
