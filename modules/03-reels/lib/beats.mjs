// Turns timed words into captions, and scripts into timed words. Pure.
export const FPS = 30, W = 1080, H = 1920;
/** Instagram covers these edges with its own buttons and text. */
export const SAFE = { top: Math.round(H * 0.16), bottom: Math.round(H * 0.78), left: 48, right: Math.round(W * 0.85) };
export const STYLES = { 'kinetic-type': 'Kinetic type', 'magazine-cutout': 'Magazine cutout', 'ui-card-pop': 'Card pop', 'dark-editorial': 'Dark editorial' };
const END = /[.!?]["'”’]?$/, SOFT = /[,;:]$/;
export function toBeats(words, { max = 4, chars = 22, gap = 0.45 } = {}) {
  const out = []; let cur = null, fresh = true;
  words.filter(w => w.w).forEach((w, i, all) => {
    if (!cur) cur = { words: [], cut: fresh }; cur.words.push({ w: w.w, s: w.s, e: Math.max(w.e, w.s + 0.05) }); fresh = false; const n = all[i + 1], len = cur.words.map(x => x.w).join(' ').length, stop = END.test(w.w);
    if (!n || stop || SOFT.test(w.w) || cur.words.length >= max || len + 1 + n.w.length > chars || n.s - w.e > gap) { out.push(cur); cur = null; fresh = stop || (n && n.s - w.e > 0.8); }
  });
  // Hold each caption until the next one, but not through a long silence.
  return out.map((b, i) => { const s = b.words[0].s, e = b.words.at(-1).e, next = out[i + 1]?.words[0].s ?? e + 0.6; return { ...b, s, e: Math.min(next, e + 0.6) }; });
}
export function fromScript(text, wps = 2.7) { let t = 0.2; return text.trim().split(/\s+/).filter(Boolean).slice(0, 260).map(w => { const d = Math.max(0.16, (0.45 + w.length * 0.11) / wps), x = { w, s: +t.toFixed(3), e: +(t + d).toFixed(3) }; t += d + (END.test(w) ? 0.4 : SOFT.test(w) ? 0.18 : 0.03); return x; }); }
/** Retyping a caption keeps its timing and shares it across the new words by length. */
export function retext(beat, text) { const w = text.trim().split(/\s+/).filter(Boolean); if (!w.length) return null; if (w.length === beat.words.length) return { ...beat, words: beat.words.map((x, i) => ({ ...x, w: w[i] })) }; const s = beat.words[0].s, d = beat.words.at(-1).e - s, total = w.join('').length; let t = s; return { ...beat, words: w.map(x => { const e = t + d * x.length / total, r = { w: x, s: +t.toFixed(3), e: +e.toFixed(3) }; t = e; return r; }) }; }
export function hookFrom(words) { const first = []; for (const w of words) { first.push(w.w); if (END.test(w.w) || first.length >= 7) break; } return first.join(' ').replace(/[.,;:]$/, ''); }
