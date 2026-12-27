// Text understanding that needs no AI: links, similarity, contradictions, cards.
const STOP = new Set('a an and are as at be been but by can could did do does for from had has have how i if in into is it its just may me more most my no not of on or our out over should so some than that the their them then there these they this to too up was we were what when which who why will with would you your also about after before because while each every any all only very much many'.split(' '));
const stem = w => w.length > 4 ? w.replace(/(ing|edly|ed|es|s|ly|e)$/, '') : w;
export const words = t => (t.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) || []).filter(w => !STOP.has(w) && w.length > 1).map(stem);
export const sentences = t => t.replace(/^#.*$/gm, '').replace(/^\s*[-*]\s+/gm, '\n').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length > 20);

export function parseNote(path, raw) {
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/), meta = {};
  if (fm) for (const l of fm[1].split(/\r?\n/)) { const m = l.match(/^([\w-]+):\s*(.*)$/); if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
  const body = fm ? raw.slice(fm[0].length) : raw, name = path.split('/').pop().replace(/\.md$/, '');
  return { path, name, folder: path.includes('/') ? path.split('/')[0] : '(top level)', title: (body.match(/^#\s+(.+)$/m) || [])[1]?.trim() || name, meta, body, tags: [...new Set([...(meta.tags || '').matchAll(/[\w-]+/g)].map(m => m[0]))], links: [...new Set([...body.matchAll(/\[\[([^\]|#]+)/g)].map(m => m[1].trim()))] };
}

export function vectors(docs) {
  const tf = docs.map(d => { const m = new Map(); for (const w of words(d)) m.set(w, (m.get(w) || 0) + 1); return m; }), df = new Map();
  for (const m of tf) for (const w of m.keys()) df.set(w, (df.get(w) || 0) + 1);
  return tf.map(m => { let n = 0; for (const [w, c] of m) { const v = (1 + Math.log(c)) * Math.log(1 + docs.length / df.get(w)); m.set(w, v); n += v * v; } n = Math.sqrt(n) || 1; for (const [w, v] of m) m.set(w, v / n); return m; });
}
export const cosine = (a, b) => { if (a.size > b.size) [a, b] = [b, a]; let s = 0; for (const [w, v] of a) s += v * (b.get(w) || 0); return s; };

// "X, not Y" is a contrast rather than a denial, so a bare "not" does not count.
const NEG = /\b((?:do|does|did|is|are|was|were|can|will|should|would|could|has|have) not|never|no|cannot|can't|don't|doesn't|isn't|aren't|won't|shouldn't|without|avoid|stop)\b/i;
const OPP = [['increase', 'reduce'], ['increase', 'decrease'], ['increase', 'lower'], ['raise', 'lower'], ['better', 'worse'], ['always', 'never'], ['improve', 'hurt'], ['improve', 'harm'], ['help', 'hurt'], ['more', 'less'], ['faster', 'slower'], ['good', 'bad'], ['before', 'after'], ['early', 'late'], ['cheap', 'expensive'], ['best', 'worst'], ['start', 'stop']];
const has = (t, w) => new RegExp(`\\b${w}(s|d|es|ed|ing)?\\b`, 'i').test(t);
/** Pairs of statements about the same thing that point opposite ways. Finds candidates; a person decides. */
export const statements = notes => notes.flatMap(n => sentences(n.body).slice(0, 80).map(text => ({ path: n.path, title: n.title, text })));
export function contradictions(notes, close) {
  const all = statements(notes), v = vectors(all.map(s => s.text)), by = new Map(), out = [];
  v.forEach((m, i) => { for (const w of m.keys()) by.has(w) ? by.get(w).push(i) : by.set(w, [i]); });
  v.forEach((m, i) => {
    const near = new Map(); for (const w of m.keys()) if (by.get(w).length < 200) for (const j of by.get(w)) if (j > i) near.set(j, (near.get(j) || 0) + 1);
    for (const [j, shared] of near) {
      const a = all[i], b = all[j]; if (shared < 3 || a.path === b.path) continue; const sim = cosine(m, v[j]); if (sim < 0.36) continue;
      const opp = OPP.find(([x, y]) => (has(a.text, x) && has(b.text, y) && !has(a.text, y)) || (has(a.text, y) && has(b.text, x) && !has(a.text, x))), neg = NEG.test(a.text) !== NEG.test(b.text);
      if (!!opp === neg) continue; // both flips together usually agree again
      out.push({ key: [a, b].map(s => s.path + '::' + s.text).sort().join('||'), a, b, sim, why: opp ? `"${opp[0]}" against "${opp[1]}"` : 'one says it, the other denies it' });
    }
  });
  // `close(i, j)` scores meaning, so it also finds clashes that share few words.
  if (close) {
    const seen = new Set(out.map(t => t.key)), flag = all.slice(0, 1500).map(s => ({ neg: NEG.test(s.text), opp: OPP.map(([x, y]) => has(s.text, x) - has(s.text, y)) }));
    flag.forEach((f, i) => { for (let j = i + 1; j < flag.length; j++) { const g = flag[j], a = all[i], b = all[j]; if (a.path === b.path) continue; const o = f.opp.findIndex((x, k) => x && x === -g.opp[k]); if ((o >= 0) === (f.neg !== g.neg)) continue; const sim = close(i, j); if (sim < 0.5) continue; const key = [a, b].map(s => s.path + '::' + s.text).sort().join('||'); if (!seen.has(key)) out.push({ key, a, b, sim, why: o >= 0 ? `"${OPP[o][0]}" against "${OPP[o][1]}"` : 'one says it, the other denies it' }); } });
  }
  return out.sort((x, y) => y.sim - x.sim).slice(0, 40);
}

export function makeCards(body) {
  const out = [];
  for (const s of sentences(body)) {
    const def = s.match(/^([A-Z][\w' -]{2,50}?) (?:is|are|means) ((?:a|an|the|when|how|any|what)\b.{12,})$/);
    if (def) { out.push({ q: `What ${/s$/.test(def[1]) && / are /.test(s) ? 'are' : 'is'} ${def[1].replace(/^(The|A|An) /, m => m.toLowerCase())}?`, a: s }); continue; }
    const key = (s.match(/\*\*(.+?)\*\*/) || s.match(/\b(\d[\d.,]*\s?(?:%|percent|minutes|hours|days|weeks|pm|am)?)(?=\W|$)/))?.[1]; if (key) out.push({ q: s.replace(key, '_____').replace(/\*\*/g, ''), a: key.trim() });
  }
  return out.slice(0, 6);
}

/** SM-2. grade 0-5; below 3 starts the card again. */
export function sm2({ ease = 2.5, interval = 0, reps = 0 }, grade) {
  ease = Math.max(1.3, ease + 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)); if (grade < 3) return { ease, interval: 1, reps: 0 };
  reps++; return { ease, reps, interval: reps === 1 ? 1 : reps === 2 ? 6 : Math.round(interval * ease) };
}

const VAGUE = ['stuff', 'things', 'something', 'somehow', 'kind of', 'sort of', 'basically', 'a lot', 'etc', 'whatever', 'and so on'];
/** Strict offline check: how much of the note's own vocabulary came back, minus hand-waving. */
export function gradeAnswer(body, answer) {
  const count = new Map(); for (const w of words(body.replace(/\[\[|\]\]|[*#]/g, ''))) count.set(w, (count.get(w) || 0) + 1);
  const key = [...count].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 10).map(x => x[0]), said = new Set(words(answer)), missed = key.filter(k => !said.has(k)), vague = VAGUE.filter(v => new RegExp(`\\b${v}\\b`, 'i').test(answer));
  const hit = key.length ? 1 - missed.length / key.length : 0; let score = Math.round(hit * 6.5); if (words(answer).length < 8) score = Math.min(score, 1); score = Math.max(0, Math.min(5, score - vague.length));
  return { score, missed, vague, by: 'key terms' };
}

// Contents lists, page numbers and link dumps: few real words, or no sentence.
const junk = b => (b.match(/\b[a-zA-Z]{2,}\b/g) || []).join('').length < b.replace(/\s/g, '').length * 0.72 || (b.match(/(\. ?){4,}|\b\d+(\.\d+)+\.? /g) || []).length > b.length / 120;
/** `about` is the page title, used for text that comes before the first heading. */
export function atomize(text, max = 12, about = '') {
  const parts = []; let head = ''; for (const block of text.replace(/\r/g, '').split(/\n{2,}/)) { const h = block.match(/^#{1,6}\s+(.+)$/m); if (h) head = h[1].trim(); const b = block.replace(/^#{1,6}\s+.+$/gm, '').trim(); if (b.length < 60 || junk(b)) continue; const last = parts.at(-1); if (last && last.head === head && last.text.length + b.length < 700) last.text += '\n\n' + b; else parts.push({ head, text: b }); }
  const clean = t => t.replace(/[*_`[\]]/g, '').replace(/\s+/g, ' ').trim(), short = (t, n) => { t = clean(t); return t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '').replace(/[,;:.]$/, ''); };
  const heads = new Map(); return parts.slice(0, max).map(p => { const first = p.text.split(/(?<=[.!?])\s/)[0], head = p.head || about, n = heads.get(head) || 0; heads.set(head, n + 1); return { title: !head ? short(first, 70) : n ? `${short(head, 28)}: ${short(first, 48)}` : short(head, 70), text: p.text }; });
}
export const slug = t => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'note';
