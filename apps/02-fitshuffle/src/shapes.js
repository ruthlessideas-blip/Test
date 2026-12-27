import { COLORS } from './closet.js';
// Simple drawn stand-ins for items that have no photo yet.
const P = {
  top: 'M30 14 42 8q8 8 16 0l12 6 20 18-12 14-8-6v50H30V40l-8 6L10 32z', outer: 'M28 14 42 6l8 8 8-8 14 8 16 24-4 46H72V46v50H52V20h-4v76H28V46v38H16l-4-46z', bottom: 'M30 6h40l8 88H58L50 34l-8 60H22z', shoes: 'M8 66V40l16 2 20 18 34 6q14 2 14 14H8zm4 18h80v4H8z',
  hat: 'M16 60q0-36 34-36t34 36q12 2 14 12-30-8-82-4z', watch: 'M40 6h20l3 24q14 8 14 20T63 70l-3 24H40l-3-24Q23 62 23 50t14-20zm10 30a14 14 0 100 28 14 14 0 000-28z', bag: 'M18 38h64l8 54H10zm14 0q0-26 18-26t18 26h-6q0-18-12-18T38 38z', belt: 'M4 42h60v-6h22v28H64v-6H4zm66 0v16h10V42z', extra: 'M36 6h28l-6 40 14 44-22 6-22-6 14-44z', shorts: 'M24 24h52l8 46H56l-6-22-6 22H16z',
};
const which = it => it.slot !== 'extra' ? (it.kind === 'shorts' || it.kind === 'skirt' ? 'shorts' : it.slot) : /hat|cap|beanie/.test(it.kind) ? 'hat' : /watch|ring|bracelet/.test(it.kind) ? 'watch' : /bag|tote|pack/.test(it.kind) ? 'bag' : it.kind === 'belt' ? 'belt' : 'extra';
export function shape(it) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', it.name); p.setAttribute('d', P[which(it)]); p.setAttribute('fill', COLORS[it.color] || '#9a9184'); p.setAttribute('fill-rule', 'evenodd'); p.setAttribute('stroke', '#0002'); p.setAttribute('stroke-width', '1.5'); p.setAttribute('stroke-linejoin', 'round'); s.append(p); return s; }
