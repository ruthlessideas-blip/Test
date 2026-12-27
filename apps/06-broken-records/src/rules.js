// Phones on venue Wi-Fi share one address, so that limit is loose and the per-phone one is tight.
export const LIMITS = { device: 4, ip: 150 };
export const cleanWord = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[@4]/g, 'a').replace(/[1!|]/g, 'i').replace(/[3]/g, 'e').replace(/[0]/g, 'o').replace(/[$5]/g, 's').replace(/[^a-z\d\s]/g, '').replace(/\s+/g, ' ').trim();
// Slurs only. Ordinary swearing appears in plenty of real song titles, so that is left to the DJ.
const SLURS = ['n[i]gg(?:er|a)s?', 'f[a]gg?(?:ot)?s?', 'k[i]kes?', 'sp[i]cs?', 'ch[i]nks?', 'tr[a]nn(?:y|ies)', 'r[e]tards?'].map(x => new RegExp(`(^| )${x}( |$)`));
export function blocked(text, words) { const t = cleanWord(text); return SLURS.some(r => r.test(t)) || words.some(w => (' ' + t + ' ').includes(' ' + w + ' ')); }
export const slugOf = (...p) => p.join('-').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36).replace(/-+$/, '') || 'gig';
