import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, symlink, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Vault } from '../server/vault.mjs';
import { makeApi } from '../server/api.mjs';
import { atomize, gradeAnswer, makeCards, sm2 } from '../server/text.mjs';
process.env.AI_URL = 'http://127.0.0.1:9';
const fresh = async () => { const d = await mkdtemp(join(tmpdir(), 'brain-')), v = await new Vault(join(d, 'vault')).open('seed'); return { d, v, api: makeApi(v, join(d, 'b.db')) }; };

test('seed: 15 notes, 4 folders, exactly the 2 planted tensions', async () => {
  const { v, api } = await fresh(), n = await v.list(); assert.equal(n.length, 15); assert.equal(new Set(n.map(x => x.folder)).size, 4);
  const t = await api['GET tensions'](); assert.deepEqual(t.map(x => [x.a.path, x.b.path].sort().join()).sort(), ['00-inbox/afternoon-coffee.md,health/caffeine-and-sleep.md', 'product/release-freeze.md,product/weekly-releases.md']);
});
test('today has five cards', async () => { const { api } = await fresh(); const t = await api['GET today'](); assert.equal(t.cards.length, 5); assert.equal(t.inbox, 3); });
test('false positives stay gone; merge rewrites both notes; reconcile makes a linked note', async () => {
  const { v, api } = await fresh(); let t = await api['GET tensions'](); const coffee = t.find(x => x.a.path.includes('coffee') || x.b.path.includes('coffee')), rel = t.find(x => x !== coffee);
  await api['POST tension']({ key: rel.key, how: 'false-positive' }); t = await api['GET tensions'](); assert.equal(t.length, 1);
  await assert.rejects(api['POST tension']({ key: coffee.key, how: 'merge', text: '' })); await api['POST tension']({ key: coffee.key, how: 'merge', text: 'Limit late caffeine for $& now.' });
  for (const p of [coffee.a.path, coffee.b.path]) assert.match((await v.read(p)).raw, /Limit late caffeine for \$& now\./); assert.equal((await api['GET tensions']()).length, 0);
  const b = await fresh(), r = (await b.api['GET tensions']())[0]; await b.api['POST tension']({ key: r.key, how: 'reconcile', text: 'Depends on the person.' }); assert.ok((await b.v.list()).some(n => n.tags.includes('reconciled') && n.links.length === 2));
});
test('saving a stale copy is refused and old versions are in git', async () => {
  const { v } = await fresh(), p = 'health/morning-light.md', n = await v.read(p); await v.save(p, 'new text', n.rev); await assert.rejects(v.save(p, 'other', n.rev), /changed on disk/); assert.equal((await v.read(p)).raw, 'new text'); assert.match(await v.git('show', 'HEAD~1:' + p), /Ten minutes/);
});
test('an edit made outside the app is committed before being overwritten', async () => { const { v } = await fresh(), p = 'health/morning-light.md'; await writeFile(join(v.root, p), 'obsidian edit'); const n = await v.read(p); await v.save(p, 'app edit', n.rev); assert.equal(await v.git('show', 'HEAD~1:' + p), 'obsidian edit'); });
test('reorganize moves only what was approved, and undo keeps later edits', async () => {
  const { v, api } = await fresh(), { proposals } = await api['GET reorganize'](); assert.equal(proposals.length, 3); assert.equal(proposals.find(p => p.path.includes('coffee')).folder, 'health'); assert.equal(proposals.find(p => p.path.includes('flashcard')).folder, 'learning'); assert.equal(proposals.find(p => p.path.includes('interview')).folder, 'product');
  const { commit } = await api['POST reorganize']({ moves: [proposals.find(p => p.path.includes('coffee'))] }); assert.ok(existsSync(join(v.root, 'health/afternoon-coffee.md')) && existsSync(join(v.root, '00-inbox/flashcard-habit.md')));
  const o = await v.read('health/zone-2-cardio.md'); await v.save(o.path, 'later edit', o.rev); await api['POST undo']({ commit }); assert.ok(existsSync(join(v.root, '00-inbox/afternoon-coffee.md')) && !existsSync(join(v.root, 'health/afternoon-coffee.md'))); assert.equal((await v.read(o.path)).raw, 'later edit');
});
test('paths cannot leave the vault', async () => {
  const { v, d, api } = await fresh(); await mkdir(join(d, 'out')); await writeFile(join(d, 'out/secret.md'), 'x'); await symlink(join(d, 'out'), join(v.root, 'link'));
  for (const p of ['../out/secret.md', '/etc/passwd', 'link/secret.md', '.git/x.md', 'a.txt', '']) await assert.rejects(v.read(p), undefined, p); await assert.rejects(api['POST reorganize']({ moves: [{ path: '00-inbox/flashcard-habit.md', folder: '../out' }] }));
});
test('ingest makes notes with a source and cards; private addresses are refused', async () => {
  const { v, api } = await fresh(), r = await api['POST ingest']({ text: '# Tides\n\nA tide is the regular rise and fall of the sea caused by the pull of the moon. High tide comes about every 12 hours on most coasts.\n\n# Waves\n\nWind pushes on the surface and builds waves over long distances, called the fetch, before they reach shore.' }); assert.equal(r.made.length, 2); assert.ok(r.cards >= 2); assert.match((await v.read(r.made[0])).raw, /source: "Pasted text"/);
  for (const url of ['http://127.0.0.1:1/', 'http://localhost/', 'http://169.254.169.254/', 'file:///etc/passwd']) await assert.rejects(api['POST ingest']({ url }), /private|Only web/);
});
test('sm-2 spacing', () => { let c = {}; const d = []; for (const g of [5, 5, 5]) { c = sm2(c, g); d.push(c.interval); } assert.deepEqual(d.slice(0, 2), [1, 6]); assert.ok(d[2] >= 15); assert.deepEqual([sm2(c, 1).interval, sm2(c, 1).reps], [1, 0]); });
test('grading punishes vague answers', () => { const body = 'Active recall is the act of pulling an answer from memory instead of rereading it. Rereading feels productive but mostly builds familiarity.', good = gradeAnswer(body, 'Active recall means pulling the answer from memory. Rereading feels productive but only builds familiarity.'), bad = gradeAnswer(body, 'It is basically stuff about memory and things, kind of like studying somehow.'); assert.ok(good.score >= 4, String(good.score)); assert.ok(bad.score <= 1); assert.ok(bad.vague.length > 2); });
test('cards and atomize', () => { assert.equal(makeCards('Zone 2 is an effort where you can still hold a conversation.')[0].q, 'What is Zone 2?'); assert.equal(atomize('short').length, 0); });
test('ingest skips contents lists and gives every part its own title', () => {
  const p = atomize('1.1. Purpose . . . . . 4 1.2. History . . . . . 5 1.3. Core Semantics . . . . . 6 1.4. Obsoletes . . . . 7\n\n' + 'Worms turn kitchen scraps into rich soil within about three months. '.repeat(6) + '\n\n' + 'Keep the bin out of direct sun, because heat kills worms quickly. '.repeat(8), 12, 'Worm bins'); assert.deepEqual(p.map(x => x.title), ['Worm bins', 'Worm bins: Keep the bin out of direct sun, because heat']); });
