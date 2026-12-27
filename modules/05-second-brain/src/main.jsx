import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, useApi } from './lib.js';
import Universe from './Universe.jsx';
import { Council, Ingest, Learn, Projects, Reorganize, Tensions, Today, Visuals } from './pages.jsx';
import './style.css';

const PAGES = [['graph', 'Universe'], ['today', 'Today'], ['ingest', 'Ingest'], ['reorganize', 'Reorganize'], ['learn', 'Learn'], ['tensions', 'Tensions'], ['projects', 'Projects'], ['visuals', 'Visuals'], ['council', 'Council']];

// Unsaved text in the open note. Anything that would replace the note checks this first.
let unsaved = false;
const okToLeave = () => !unsaved || confirm('Leave without saving your changes?');

function Drawer({ path, close, saved, map }) {
  const [n, setN] = useState(null), [raw, setRaw] = useState(''), [msg, say] = useState(''), ta = useRef(), box = useRef(), dirty = !!n && raw !== n.raw;
  useEffect(() => { unsaved = dirty; return () => { unsaved = false; }; }, [dirty]);
  useEffect(() => { let on = true; setN(null); say(''); api('note', { get: { path } }).then(x => { if (on) { setN(x); setRaw(x.raw); } }, e => on && say(e.message)); box.current?.focus(); return () => { on = false; }; }, [path]);
  useEffect(() => { const f = e => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const save = async () => { try { const text = raw, { rev } = await api('note', { path, raw: text, rev: n.rev }); setN({ ...n, raw: text, rev }); say('Saved.'); saved(); } catch (e) { say(e.message); } }, leave = () => { if (okToLeave()) close(); };
  return <aside className="drawer" role="dialog" aria-label="Note" tabIndex={-1} ref={box} onKeyDown={e => { if (e.key === 'Escape') leave(); if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (dirty) save(); } }}>
    <header><div><b>{n?.title || 'Note'}</b><small>{path}</small></div><button onClick={leave} aria-label="Close note">Close</button></header>{n && <textarea ref={ta} aria-label="Markdown" value={raw} onChange={e => { setRaw(e.target.value); say(''); }} spellCheck />}
    <footer><span role="status">{msg || (dirty ? 'Not saved yet' : '')}</span><button disabled={!n} onClick={() => { const t = ta.current, s = raw.slice(t.selectionStart, t.selectionEnd).trim(); if (!s) return say('Highlight some text first.'); map({ title: n.title, text: s }); }}>Map selection</button><button className="main" disabled={!dirty} onClick={save}>Save</button></footer></aside>;
}

function App() {
  const [page, setPage] = useState(PAGES.some(p => p[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'graph'), [arg, setArg] = useState(null), [path, open] = useState(null), [focus, setFocus] = useState(null), [notes, refresh, err] = useApi('notes'), [q, setQ] = useState('');
  const go = useCallback((p, a = null) => { if (!okToLeave()) return; setPage(p); setArg(a); open(null); history.replaceState(null, '', '#' + p); }, []), hits = q.trim() && notes ? notes.filter(n => (n.title + ' ' + n.preview + ' ' + n.tags.join(' ')).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  const show = p => { if (p === path || okToLeave()) open(p); }, common = { open: show, go, refresh, notes: notes || [] };
  useEffect(() => { const f = e => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); document.getElementById('find').focus(); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const View = { today: Today, ingest: Ingest, reorganize: Reorganize, learn: Learn, tensions: Tensions, projects: Projects, visuals: Visuals, council: Council }[page];
  return <><nav aria-label="Main">{PAGES.map(([k, l]) => <button key={k} aria-current={k === page ? 'page' : undefined} onClick={() => go(k)}>{l}</button>)}</nav>
    <div className="find"><input id="find" type="search" placeholder="Find a note" aria-label="Find a note" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hits[0]) { show(hits[0].path); setQ(''); } if (e.key === 'Escape') setQ(''); }} />{q.trim() && <ul>{hits.length ? hits.map(n => <li key={n.path}><button onClick={() => { show(n.path); setQ(''); }}>{n.title}<small>{n.folder}</small></button></li>) : <li className="quiet">No match</li>}</ul>}</div>
    {page === 'graph' ? <main className="full">{notes ? notes.length ? <Universe notes={notes} onOpen={show} focus={focus} onFocus={setFocus} /> : <p className="empty">Your vault is empty. Add a thought on Today.</p> : <p className="empty">{err || 'Loading…'}</p>}{focus && <button className="back" onClick={() => setFocus(null)}>Back to all folders</button>}</main> : <main className="page" key={page}><View {...common} start={page === 'learn' ? arg : null} passage={page === 'visuals' ? arg : null} /></main>}
    {path && <Drawer path={path} close={() => open(null)} saved={refresh} map={x => go('visuals', x)} />}</>;
}
// Notes live on your own disk, so a copy of this page hosted online has nothing to show.
const local = await fetch('/api/health').then(r => r.ok ? r.json() : null).then(j => !!j?.local, () => false).catch(() => false);
createRoot(document.getElementById('root')).render(local ? <App /> : <main className="page"><p className="badge">Needs your computer</p><h1>Second Brain</h1><p className="lead">Your notes stay on your own disk, so this app only runs there.</p><p>In modules/05-second-brain, run <code>npm start</code>, then open localhost:5105.</p></main>);
