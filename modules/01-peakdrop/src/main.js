import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PEAKS } from './peaks.js';

const $ = id => document.getElementById(id), say = t => { $('status').textContent = t; };
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), waiting = new Map(); let ids = 0;
worker.onmessage = ({ data }) => { const [ok, no] = waiting.get(data.id); waiting.delete(data.id); data.error ? no(new Error(data.error)) : ok(data.ok); };
worker.onerror = () => { say('The 3D engine did not start. Reload the page, or try a newer browser.'); };
export const ask = (job, args) => new Promise((ok, no) => { waiting.set(++ids, [ok, no]); worker.postMessage({ id: ids, job, args }); });
for (const s of [$('peak'), $('peak2')]) PEAKS.forEach((p, i) => s.add(new Option(p.name, i)));

// ---- trophy preview
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xdfe3da); const camera = new THREE.PerspectiveCamera(35, 1, 1, 3000); camera.position.set(110, 120, 150);
const orbit = new OrbitControls(camera, $('view')); orbit.enableDamping = true; orbit.maxPolarAngle = 1.5; orbit.target.set(0, 12, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa596, 1.6)); const sun = new THREE.DirectionalLight(0xfff1dc, 3.2); sun.position.set(-160, 170, 60); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.4; Object.assign(sun.shadow.camera, { left: -200, right: 200, top: 200, bottom: -200, far: 700 }); scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(1500, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.22 })); floor.receiveShadow = true; scene.add(floor);
const mats = [new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true })], model = new THREE.Group(); model.rotation.x = -Math.PI / 2; scene.add(model);
const paint = () => { mats[0].color.set($('cTerrain').value); mats[1].color.set($('cTrail').value); }; paint(); $('cTerrain').oninput = $('cTrail').oninput = paint;
function show(parts) { model.children.forEach(m => m.geometry.dispose()); model.clear(); parts.forEach((p, i) => { if (!p) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.v, 3)); g.setIndex(new THREE.BufferAttribute(p.t, 1)); const m = new THREE.Mesh(g, mats[i]); m.castShadow = m.receiveShadow = true; model.add(m); }); }
renderer.setAnimationLoop(() => { const c = $('view'); if (c.hidden) return; const w = c.clientWidth, h = c.clientHeight, s = renderer.getSize(new THREE.Vector2()); if (s.x !== w || s.y !== h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); } orbit.update(); renderer.render(scene, camera); });

let gpx = null, gpxName = '', route = true, turn = 0;
const num = id => { const e = $(id); return Math.min(+e.max, Math.max(+e.min, +e.value || +e.defaultValue)); };
async function make() {
  const mine = ++turn; $('save3mf').disabled = $('savePrusa').disabled = $('saveStl').disabled = true; $('exOut').textContent = num('ex').toFixed(1) + '×'; say('Building the model…');
  try {
    const r = await ask('trophy', { box: PEAKS[$('peak').value], gpx, route: !gpx && route, opts: { size: num('size'), boost: num('ex'), trail: num('trail') } }); if (mine !== turn) return;
    show([r.terrain, r.trail]); $('save3mf').disabled = $('savePrusa').disabled = $('saveStl').disabled = false;
    say(`${gpx ? gpxName + '. ' : ''}${r.wide.toFixed(1)} km across, ${Math.round(r.lo).toLocaleString()} to ${Math.round(r.hi).toLocaleString()} m high.${r.km ? ` Trail ${r.km.toFixed(1)} km.` : ''} Checked watertight.`);
  } catch (e) { if (mine === turn) say(e.message); }
}
let timer; const soon = () => { clearTimeout(timer); timer = setTimeout(make, 300); };
$('peak').onchange = () => { gpx = null; $('gpx').value = ''; make(); }; $('route').onclick = () => { route = gpx ? true : !route; gpx = null; $('route').textContent = route ? 'Remove the route' : 'Draw a route to the top'; make(); }; $('route').textContent = 'Remove the route';
$('size').oninput = $('trail').oninput = $('ex').oninput = soon;
$('gpx').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 30e6) return say('That file is over 30 MB. Export a single hike.'); gpx = await f.text(); gpxName = f.name; make(); };
const save = kind => async () => { const data = await ask('file', { kind, colors: [$('cTerrain').value, $('cTrail').value] }), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: kind === 'stl' ? 'model/stl' : 'model/3mf' })); a.download = (gpx ? gpxName.replace(/\.gpx$/i, '') : PEAKS[$('peak').value].name.split(',')[0]).replace(/[^\w-]+/g, '-').toLowerCase() + (kind === 'stl' ? '.stl' : '.3mf'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
$('save3mf').onclick = save('3mf'); $('savePrusa').onclick = save('prusa'); $('saveStl').onclick = save('stl'); $('trophy').onsubmit = e => e.preventDefault();
make();

// ---- town, loaded only when opened
let town;
document.querySelectorAll('nav button').forEach(b => { b.onclick = async () => {
  document.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-pressed', x === b)); const t = b.dataset.tab === 'town';
  $('trophy').hidden = $('view').hidden = t; $('town').hidden = $('map').hidden = !t; $('credit').hidden = t; say('');
  if (t) { town ??= import('./town.js').then(m => m.start(ask, say)); (await town).resize(); } else make();
}; });
