import { createHash } from 'node:crypto';
import { embed, provider } from '../../../shared/lib/ai.ts';
import { cosine, vectors } from './text.mjs';

/** Compares texts by meaning when an embedding model is connected, and by shared words when not.
 *  Vectors are kept in SQLite by content, so only new or edited text is sent to the model. */
export function meaning(db) {
  db.exec('CREATE TABLE IF NOT EXISTS vecs(hash TEXT PRIMARY KEY, v BLOB)');
  const get = db.prepare('SELECT v FROM vecs WHERE hash=?'), put = db.prepare('INSERT OR REPLACE INTO vecs VALUES(?,?)'); let retry = 0;
  async function dense(texts) {
    if (texts.length < 3 || Date.now() < retry) return null;
    const tag = `${provider()}|${process.env.AI_MODEL_EMBED || ''}|`, keys = texts.map(t => createHash('sha256').update(tag + t).digest('hex')), out = keys.map(k => { const r = get.get(k); return r && new Float32Array(new Uint8Array(r.v).buffer); }), need = out.flatMap((v, i) => v ? [] : [i]);
    try {
      for (let i = 0; i < need.length; i += 64) { const part = need.slice(i, i + 64), vs = await embed(part.map(k => texts[k].slice(0, 6000))); if (vs?.length !== part.length) throw new Error('The embedding model returned the wrong number of vectors.'); part.forEach((k, j) => { out[k] = Float32Array.from(vs[j]); put.run(keys[k], new Uint8Array(out[k].buffer)); }); }
      const n = out[0].length; if (!n || out.some(v => v.length !== n)) throw new Error('The embedding model changed size.');
      // Raw vectors all point roughly the same way. Taking away the average leaves what makes each text different.
      const mid = new Float64Array(n); for (const v of out) for (let k = 0; k < n; k++) mid[k] += v[k] / out.length;
      return out.map(v => { const c = v.map((x, k) => x - mid[k]), l = Math.hypot(...c) || 1; return c.map(x => x / l); });
    } catch { retry = Date.now() + 60_000; return null; } // no model: use words, and look again in a minute
  }
  const dot = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; };
  return {
    dense, dot,
    /** { by, near, sim(i, j) }. `near` is the score above which two texts count as related. */
    async compare(texts) { const d = await dense(texts); if (d) return { by: 'meaning', near: 0.25, sim: (i, j) => dot(d[i], d[j]) }; const v = vectors(texts); return { by: 'words', near: 0.08, sim: (i, j) => cosine(v[i], v[j]) }; },
  };
}
