import { useMemo, useState } from 'react';
import { Background, Controls, Handle, Position, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

const clean = s => s.replace(/[*_`]|\[\[|\]\]/g, '').trim();
/** Headings become branches, sentences become leaves, and each leaf has one key phrase to blank out. */
export function mapOf(title, text) {
  const out = [{ id: '0', text: title, up: null }]; let head = '0';
  for (const line of text.replace(/^---[\s\S]*?\n---\n/, '').split(/\n+|(?<=[.!?])\s+/)) { const s = line.trim(); if (!s || /^#\s/.test(s)) continue; const h = s.match(/^#{2,}\s+(.+)/), id = String(out.length); if (h) { out.push({ id, text: clean(h[1]), up: '0' }); head = id; continue; } if (out.length > 24) break; const bold = s.match(/\*\*(.+?)\*\*|\[\[(.+?)\]\]/), t = clean(s.replace(/^[-*>]\s+/, '')), w = (t.match(/[A-Za-z0-9'-]{5,}/g) || []).sort((a, b) => b.length - a.length); out.push({ id, text: t, up: head, key: clean(bold?.[1] || bold?.[2] || w[0] || '') }); }
  return out;
}
function Leaf({ data: d }) {
  const [v, set] = useState(''), i = d.key ? d.text.indexOf(d.key) : -1, ok = v.trim().toLowerCase() === d.key?.toLowerCase();
  return <div className={'leaf ' + (d.root ? 'root' : '')}><Handle type="target" position={Position.Left} />{d.blank && i >= 0 ? <>{d.text.slice(0, i)}<input className="nodrag" aria-label="Missing word" value={d.show ? d.key : v} readOnly={d.show} onChange={e => set(e.target.value)} data-ok={ok || d.show} style={{ width: `${d.key.length + 3}ch` }} />{d.text.slice(i + d.key.length)}</> : d.text}<Handle type="source" position={Position.Right} /></div>;
}
const types = { leaf: Leaf };
export default function Mind({ title, text, blank, show }) {
  const items = useMemo(() => mapOf(title, text), [title, text]), [nodes, edges] = useMemo(() => {
    const kids = id => items.filter(i => i.up === id), pos = {}; let y = 0; const lay = (id, depth) => { const k = kids(id); if (!k.length) { pos[id] = [depth * 330, y]; y += 34 + 22 * Math.ceil((items.find(i => i.id === id).text.length + (depth ? 6 : 0)) / 34); return; } k.forEach(c => lay(c.id, depth + 1)); pos[id] = [depth * 330, (pos[k[0].id][1] + pos[k.at(-1).id][1]) / 2]; }; lay('0', 0);
    return [items.map(i => ({ id: i.id, type: 'leaf', position: { x: pos[i.id][0], y: pos[i.id][1] }, data: { ...i, root: !i.up, blank, show } })), items.filter(i => i.up).map(i => ({ id: 'e' + i.id, source: i.up, target: i.id }))]; }, [items, blank, show]);
  return <div className="mind"><ReactFlow key={title + text.length} defaultNodes={undefined} nodes={nodes} edges={edges} nodeTypes={types} fitView nodesConnectable={false} colorMode="dark"><Background /><Controls showInteractive={false} /></ReactFlow></div>;
}
