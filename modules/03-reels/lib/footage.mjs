import { writeFile } from 'node:fs/promises';
import { Oops } from './pipeline.mjs';
export const hasFootage = () => !!process.env.PEXELS_API_KEY;
const site = () => process.env.PEXELS_URL || 'https://api.pexels.com';
/** Finds one portrait stock clip on Pexels, skipping ones already used. Returns null when nothing fits. */
export async function find(query, seconds, used) {
  let r; try { r = await fetch(`${site()}/videos/search?${new URLSearchParams({ query, orientation: 'portrait', per_page: '15' })}`, { headers: { authorization: process.env.PEXELS_API_KEY }, signal: AbortSignal.timeout(15_000) }); } catch { throw new Oops('Pexels did not answer. Try again, or turn off stock footage.'); }
  if (r.status === 401 || r.status === 403) throw new Oops('Pexels refused the key. Check PEXELS_API_KEY in .env.'); if (r.status === 429) throw new Oops('Pexels has had too many requests for now. Try again later.'); if (!r.ok) throw new Oops(`Pexels returned an error (${r.status}).`);
  const list = ((await r.json()).videos || []).filter(v => !used.has(v.id)), v = list.find(v => v.duration >= seconds) || list[0]; if (!v) return null;
  const files = v.video_files.filter(f => f.file_type === 'video/mp4' && f.height > f.width).sort((a, b) => a.height - b.height), f = files.find(f => f.height >= 1900) || files.at(-1); if (!f) return null; used.add(v.id);
  return { file: f.link, by: String(v.user?.name || 'Pexels').slice(0, 80), url: v.url };
}
export async function download(link, to) { const r = await fetch(link, { signal: AbortSignal.timeout(90_000) }).catch(() => null); if (!r?.ok) throw new Oops('A stock clip did not download. Try again.'); const b = Buffer.from(await r.arrayBuffer()); if (b.length > 3e8) throw new Oops('A stock clip was too large.'); await writeFile(to, b); }
