import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import * as THREE from 'three';
import { PEAKS } from './peaks.js';
const $ = id => document.getElementById(id), rad = Math.PI / 180;

function mesh({ h, n, half }) {
  // Sink the patch so its edge meets the ground: subtract the typical edge height and fade out.
  const rim = []; for (let k = 0; k < n; k++) rim.push(h[k], h[(n - 1) * n + k], h[k * n], h[k * n + n - 1]); rim.sort((a, b) => a - b); const base = rim[Math.floor(rim.length * 0.05)];
  const g = new THREE.PlaneGeometry(2 * half, 2 * half, n - 1, n - 1), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(); let top = 0;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), gi = Math.round((x + half) / (2 * half) * (n - 1)), gj = Math.round((y + half) / (2 * half) * (n - 1)), f = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, y) / half, 0.6, 0.98); const z = (h[gj * n + gi] - base) * f; top = Math.max(top, z); p.setZ(i, z - 3); }
  const keep = [], ix = g.index.array; for (let i = 0; i < ix.length; i += 3) if (Math.hypot(p.getX(ix[i]), p.getY(ix[i])) < half * 0.97) keep.push(ix[i], ix[i + 1], ix[i + 2]); g.setIndex(keep); g.computeVertexNormals(); const s = THREE.MathUtils.smoothstep, hi = base + top;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), up = g.attributes.normal.getZ(i), abs = base + z; c.set(0x66754a).lerp(new THREE.Color(0x7b7268), s(1 - up, 0.08, 0.28)).lerp(new THREE.Color(0x857c72), s(abs, hi * 0.45, hi * 0.65)).lerp(new THREE.Color(0xf5f8fb), hi > 3200 ? s(abs, hi * 0.62, hi * 0.78) * (1 - s(1 - up, 0.35, 0.6)) : 0); c.toArray(col, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return { g, top };
}

export async function start(ask, say) {
  let at = [-85.6681, 42.9634], label = 'Grand Rapids, Michigan', peak = PEAKS[$('peak2').value], top = 0, view = 'street', turn = 0;
  const map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: at, zoom: 15.5, pitch: 80, maxPitch: 85, canvasContextAttributes: { antialias: true } });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true })); const pin = new maplibregl.Marker({ color: '#c2441e' }).setLngLat(at).addTo(map);
  map.on('error', e => { if (/style|fetch/i.test(e.error?.message || '')) say('The map did not load. Check your connection.'); });
  const camera = new THREE.Camera(), scene = new THREE.Scene(), shift = { value: 1 }; scene.add(new THREE.HemisphereLight(0xdcebff, 0xa9ad9c, 2.6)); const sun = new THREE.DirectionalLight(0xfff0d8, 4.2); sun.position.set(-1, -0.7, 0.8); scene.add(sun);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  // MapLibre's far plane sits close to the visible ground and would slice a tall mountain. Squeezing depth keeps the peak without changing draw order.
  mat.onBeforeCompile = s => { s.uniforms.shift = shift; s.vertexShader = 'uniform float shift;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z*=shift;'); };
  const hill = new THREE.Mesh(new THREE.BufferGeometry(), mat); hill.frustumCulled = false; scene.add(hill); let gl3;
  const dist = () => +$('dist').value, centre = () => { const d = dist() * 1000; return [at[0], at[1] + d / 6378137 / rad]; };
  const layer = { id: 'mountain', type: 'custom', renderingMode: '3d', onAdd(m, gl) { gl3 = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true }); gl3.autoClear = false; }, render(gl, a) {
    const m = maplibregl.MercatorCoordinate.fromLngLat(centre(), 0), k = m.meterInMercatorCoordinateUnits(); shift.value = a.nearZ && a.farZ ? 0.9999 * (a.farZ - a.nearZ) / (a.farZ + a.nearZ) : 0.99;
    camera.projectionMatrix.fromArray(a.defaultProjectionData.mainMatrix).multiply(new THREE.Matrix4().makeTranslation(m.x, m.y, m.z).scale(new THREE.Vector3(k, -k, k))); gl3.resetState(); gl3.render(scene, camera);
  } };
  const loaded = new Promise(r => map.once('load', r)).then(() => map.addLayer(layer));
  function look(v = view, fast) {
    view = v; $('distOut').textContent = dist() ? dist() + ' km' : 'Right here'; pin.setLngLat(at); map.triggerRepaint();
    const to = v === 'street' ? { center: at, zoom: 16, pitch: 85, bearing: 0 } : { center: [at[0], (at[1] + centre()[1]) / 2], zoom: Math.max(8.5, 12.6 - Math.log2(1 + (dist() + peak.km) / 6)), pitch: 62, bearing: -35 };
    fast ? map.jumpTo(to) : map.easeTo({ ...to, duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 1200 });
  }
  async function load() { const mine = ++turn; peak = PEAKS[$('peak2').value]; say('Loading ' + peak.name.split(',')[0] + '…'); try { const g = await ask('patch', { box: peak }); await loaded; if (mine !== turn) return; hill.geometry.dispose(); ({ g: hill.geometry, top } = mesh(g)); done(); look(); } catch (e) { say(e.message); } }
  const done = () => say(`${peak.name.split(',')[0]} rises ${Math.round(top).toLocaleString()} m above ${label}${dist() ? `, ${dist()} km to the north` : ''}.`);
  $('peak2').onchange = load; $('dist').oninput = () => { look(view, true); done(); }; $('street').onclick = () => look('street'); $('above').onclick = () => look('above');
  map.on('click', e => { at = [e.lngLat.lng, e.lngLat.lat]; label = 'this spot'; look(); done(); });
  $('town').onsubmit = async e => {
    e.preventDefault(); const q = $('place').value.trim(); if (!q) return; const [name, ...area] = q.split(',').map(x => x.trim());
    try {
      const r = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=10&name=' + encodeURIComponent(name))).json(), want = area.join(' ').toLowerCase();
      const hits = (r.results || []).filter(x => !want || [x.admin1, x.country, x.country_code].some(y => y?.toLowerCase().includes(want))).slice(0, 4); if (!hits.length) return say('No town found. Try the name and state, like "Traverse City, Michigan".');
      const go = x => { at = [x.longitude, x.latitude]; label = x.name; $('hits').replaceChildren(); look('street', true); done(); };
      if (hits.length === 1) return go(hits[0]); $('hits').replaceChildren(...hits.map(x => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = [x.name, x.admin1, x.country].filter(Boolean).join(', '); b.onclick = () => go(x); li.append(b); return li; }));
    } catch { say('Town search did not load. You can still move the map and click a spot.'); }
  };
  look('street', true); load(); return map;
}
