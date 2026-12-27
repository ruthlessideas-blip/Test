// Understanding items and picking outfits. Pure, so it is easy to test.
export const SLOTS = [['outer', 'Outerwear'], ['top', 'Top'], ['bottom', 'Bottom'], ['shoes', 'Shoes'], ['extra', 'Accessory']];
const KINDS = {
  shoes: 'shoes sneakers sneaker boots boot loafers loafer heels sandals slides trainers cleats clogs jordans dunks vans converse mules flats chucks',
  outer: 'jacket coat parka puffer blazer windbreaker bomber overcoat raincoat vest anorak trench peacoat shacket',
  bottom: 'jeans pants trousers shorts skirt chinos joggers sweatpants leggings slacks cargos khakis overalls',
  extra: 'hat cap beanie belt scarf watch sunglasses bag backpack tote necklace bracelet ring gloves tie chain earrings socks',
  top: 'shirt tee t-shirt tshirt hoodie sweater sweatshirt crewneck polo tank blouse cardigan flannel henley jersey turtleneck top button-up dress',
};
export const COLORS = { black: '#26262a', white: '#f3f1ea', gray: '#8b8e92', grey: '#8b8e92', charcoal: '#45484d', navy: '#27375a', blue: '#3f6fb5', denim: '#4d6b91', red: '#b8393a', burgundy: '#6c2435', maroon: '#6c2435', green: '#4b7a50', olive: '#6c6b3e', tan: '#c5a57c', khaki: '#b7a680', beige: '#d8c9ac', cream: '#ece1c8', brown: '#74503a', camel: '#b98a56', orange: '#d77a35', yellow: '#e0bd45', pink: '#dc93a6', purple: '#72579a', silver: '#b9bdc3', gold: '#c9a13f' };
const BRANDS = ['Carhartt', 'Nike', 'Adidas', 'Levi’s', 'Patagonia', 'The North Face', 'Uniqlo', 'Converse', 'Vans', 'New Balance', 'Ralph Lauren', 'Champion', 'Dickies', 'Dr. Martens', 'Timberland', 'Lululemon', 'Gap', 'Zara', 'H&M', 'Jordan', 'Puma', 'Reebok', 'Birkenstock', 'Arc’teryx', 'Columbia', 'Stussy', 'Supreme', 'Tommy Hilfiger', 'Calvin Klein', 'Wrangler', 'Asics', 'Hoka', 'Crocs', 'Ray-Ban', 'Fossil', 'Casio', 'Coach'];
const plain = s => s.toLowerCase().replace(/[’'.]/g, '').replace(/[^a-z0-9&\s-]/g, ' '), WARM = /\b(puffer|parka|wool|fleece|down|thermal|sherpa|beanie|scarf|gloves|boots?|hoodie|sweater|sweatshirt|cardigan|flannel|turtleneck|coat|detroit|corduroy|shearling)\b/, LIGHT = /\b(shorts|tank|sandals|slides|linen|mesh|flats)\b/, DRESSY = /\b(blazer|suit|oxford|loafers?|heels|tie|dress|trousers|slacks|blouse|chinos|button-up|overcoat|peacoat)\b/, SPORT = /\b(running|gym|joggers|leggings|track|training|jersey|sweatpants|cleats)\b/;
export function parseItem(said) {
  const t = plain(said).replace(/^\s*(add|i have|ive got|i own|my|a|an|some|the|pair of)\s+/g, '').replace(/^(a|an|some|my|pair of)\s+/, '').trim(), w = t.split(/\s+/);
  // The last clothing word wins: "denim shirt jacket" is a jacket. Boot-cut jeans are jeans.
  let slot = 'top', kind = ''; for (const x of w) for (const [k, list] of Object.entries(KINDS)) if (list.split(' ').includes(x)) { slot = k; kind = x; }
  return { name: t.replace(/(^|\s)\w/g, c => c.toUpperCase()), slot, kind, color: w.find(x => COLORS[x]) || '', brand: BRANDS.find(b => (' ' + t + ' ').includes(' ' + plain(b) + ' ')) || '', warmth: WARM.test(t) ? 'warm' : LIGHT.test(t) ? 'light' : 'any', style: DRESSY.test(t) ? 'dressy' : SPORT.test(t) ? 'sporty' : 'casual' };
}
/** One phrase can hold several items: "black jeans and white sneakers, red cap". */
export const splitItems = said => { const parts = said.split(/\s*(?:,|;|\band\b|\bthen\b|\bplus\b)\s*/i).filter(Boolean), isItem = p => plain(p).split(/\s+/).some(x => Object.values(KINDS).some(l => l.split(' ').includes(x))), out = []; let hold = ''; for (const p of parts) { if (isItem(p)) { out.push((hold + ' ' + p).trim()); hold = ''; } else hold = (hold + ' ' + p).trim(); } if (hold) out.length ? out[out.length - 1] += ' ' + hold : out.push(hold); return out; };

const NEUTRAL = new Set(['black', 'white', 'gray', 'grey', 'charcoal', 'navy', 'denim', 'tan', 'khaki', 'beige', 'cream', 'brown', 'camel', 'silver', 'gold', '']);
export const fits = (it, { feel = 'any', occasion = 'any' }) => !(feel === 'cold' && it.warmth === 'light') && !(feel === 'hot' && it.warmth === 'warm') && (occasion === 'any' || it.style === occasion || (it.style === 'casual' && it.slot === 'extra'));
/** Spins every unlocked slot. Avoids repeats and more than one loud color. */
export function shuffle(items, now, locked, filter, rnd = Math.random) {
  const out = {}; for (const [s] of SLOTS) if (locked.has(s) && now[s] && items.some(i => i.id === now[s])) out[s] = now[s];
  const loud = () => Object.values(out).filter(id => !NEUTRAL.has(items.find(i => i.id === id)?.color)).length;
  for (const [s] of [...SLOTS].sort(() => rnd() - 0.5)) { if (out[s] || locked.has(s)) continue; if (s === 'outer' && filter.feel === 'hot') continue; let pool = items.filter(i => i.slot === s && fits(i, filter)); if (pool.length > 1) pool = pool.filter(i => i.id !== now[s]); if (loud()) { const calm = pool.filter(i => NEUTRAL.has(i.color)); if (calm.length) pool = calm; } if (pool.length) out[s] = pool[Math.floor(rnd() * pool.length)].id; }
  return out;
}
export const feelOf = c => c < 10 ? 'cold' : c > 23 ? 'hot' : 'mild';
