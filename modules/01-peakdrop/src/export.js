import { strToU8, zipSync } from 'fflate';
const mesh = ({ v, t }) => { const a = ['<mesh><vertices>']; for (let i = 0; i < v.length; i += 3) a.push(`<vertex x="${+v[i].toFixed(5)}" y="${+v[i + 1].toFixed(5)}" z="${+v[i + 2].toFixed(5)}"/>`); a.push('</vertices><triangles>'); for (let i = 0; i < t.length; i += 3) a.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`); a.push('</triangles></mesh>'); return a.join(''); };
const hex = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#cccccc').toUpperCase() + 'FF';
/** PrusaSlicer splits components into loose objects, so it gets one mesh plus its own list of which triangles belong to which part. */
function prusa(parts) {
  const v = [], t = [], vols = []; let first = 0;
  for (const p of parts) { const b = v.length / 3; for (const x of p.mesh.v) v.push(x); for (const x of p.mesh.t) t.push(x + b); const last = t.length / 3 - 1; vols.push(`<volume firstid="${first}" lastid="${last}"><metadata type="volume" key="name" value="${p.name}"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="${vols.length + 1}"/></volume>`); first = last + 1; }
  return { mesh: mesh({ v, t }), config: `<?xml version="1.0" encoding="UTF-8"?>\n<config><object id="1" instances_count="1"><metadata type="object" key="name" value="PeakDrop"/>${vols.join('')}</object></config>` };
}
/** One object with a part per color, so the trail keeps its own filament. */
export function to3mf(parts, forPrusa = false) {
  if (forPrusa) { const p = prusa(parts); return pack(`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"><metadata name="slic3rpe:Version3mf">1</metadata><metadata name="Application">PrusaSlicer-2.7.0</metadata><resources><object id="1" type="model">${p.mesh}</object></resources><build><item objectid="1" printable="1"/></build></model>`, { 'Metadata/Slic3r_PE_model.config': strToU8(p.config) }); }
  const objs = parts.map((p, i) => `<object id="${i + 2}" name="${p.name}" type="model" pid="1" pindex="${i}">${mesh(p.mesh)}</object>`).join(''), whole = parts.length + 2;
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">PeakDrop</metadata><resources><basematerials id="1">${parts.map(p => `<base name="${p.name}" displaycolor="${hex(p.color)}"/>`).join('')}</basematerials>${objs}<object id="${whole}" name="PeakDrop" type="model"><components>${parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object></resources><build><item objectid="${whole}"/></build></model>`;
  return pack(model);
}
const pack = (model, extra = {}) => zipSync({ '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'), '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'), '3D/3dmodel.model': strToU8(model), ...extra }, { level: 6 });
export function toStl({ v, t }) {
  const d = new DataView(new ArrayBuffer(84 + t.length / 3 * 50)); d.setUint32(80, t.length / 3, true); let o = 84;
  for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(q => v[t[i + k] * 3 + q])), u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...n) || 1; for (const x of [...n.map(q => q / L), ...a, ...b, ...c]) { d.setFloat32(o, x, true); o += 4; } o += 2; }
  return new Uint8Array(d.buffer);
}
