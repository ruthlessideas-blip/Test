import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = ['#76b7a8', '#e07a5f', '#8fa8e0', '#e6c36a', '#c58bb8', '#9fc26b', '#d99a6c', '#7cc0d8'];
const seeded = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };

function planetTexture(color, rnd) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'), base = new THREE.Color(color); g.fillStyle = color; g.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) { g.fillStyle = '#' + base.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.13 + Math.sin(y * 0.16) * 0.05).getHexString(); g.globalAlpha = 0.7; g.fillRect(0, y, 256, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Folders are planets, notes are moons. Click a planet to fly in, a moon to open it. */
export default function Universe({ notes, onOpen, focus, onFocus }) {
  const box = useRef(), live = useRef({}); live.current.onOpen = onOpen; live.current.onFocus = onFocus;
  useEffect(() => {
    const el = box.current, still = matchMedia('(prefers-reduced-motion:reduce)').matches, r = new THREE.WebGLRenderer({ antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.toneMapping = THREE.ACESFilmicToneMapping; el.append(r.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#0d0f17'); const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 3000), ctl = new OrbitControls(cam, r.domElement); ctl.enableDamping = true; ctl.maxDistance = 420; ctl.minDistance = 7;
    scene.add(new THREE.AmbientLight('#8a93b8', 1.3), new THREE.PointLight('#ffe2b8', 5200, 0, 1.75));
    const star = new Float32Array(2400 * 3), rs = seeded('stars'); for (let i = 0; i < 2400; i++) { const v = new THREE.Vector3(rs() - 0.5, rs() - 0.5, rs() - 0.5).normalize().multiplyScalar(700 + rs() * 600); v.toArray(star, i * 3); } const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(star, 3)); scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#cfd6ee', size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.65 })));
    const glowC = document.createElement('canvas'); glowC.width = glowC.height = 128; const gg = glowC.getContext('2d'), gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, '#ffffff55'); gr.addColorStop(1, '#fff0'); gg.fillStyle = gr; gg.fillRect(0, 0, 128, 128); const glowT = new THREE.CanvasTexture(glowC);
    const glow = (color, size, o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s; };
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 40, 40), new THREE.MeshBasicMaterial({ color: '#ffc873' })), glow('#ff9d3c', 40, 0.8));

    const folders = [...new Set(notes.map(n => n.folder))], count = notes.length, reach = 26 + folders.length * 9, planets = folders.map((f, i) => {
      const rnd = seeded(f), mine = notes.map((n, k) => [n, k]).filter(([n]) => n.folder === f), size = 2.2 + Math.min(3.2, Math.sqrt(mine.length) * 0.45), a = i / folders.length * Math.PI * 2 + 0.6, d = folders.length < 3 ? 34 : reach * (0.72 + 0.28 * (i % 2)), color = COLORS[i % COLORS.length], g = new THREE.Group();
      g.position.set(Math.cos(a) * d, (rnd() - 0.5) * 9, Math.sin(a) * d); const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 48, 32), new THREE.MeshStandardMaterial({ map: planetTexture(color, rnd), roughness: 0.85, emissive: color, emissiveIntensity: 0.12 })); ball.userData.planet = i; g.add(ball, glow(color, size * 5.5, 0.35)); scene.add(g);
      const label = document.createElement('button'); label.className = 'plabel'; label.textContent = f.replace(/^\d+-/, ''); label.onclick = () => live.current.onFocus(f); el.append(label); return { f, g, ball, size, color, label, mine };
    });
    // One instanced mesh for all moons keeps thousands of notes to a single draw call.
    const moons = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 14), new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: '#ffffff', emissiveIntensity: 0.06 }), Math.max(1, count)); moons.count = count; moons.frustumCulled = false; scene.add(moons);
    const orbit = []; planets.forEach((p, pi) => p.mine.forEach(([n, k], i) => { const rnd = seeded(n.path), ring = Math.floor(i / 9); orbit[k] = { pi, r: p.size + 2.6 + ring * 1.7 + rnd() * 1.1, a: rnd() * 6.283, tilt: (rnd() - 0.5) * 1.1, node: rnd() * 6.283, w: (0.1 + rnd() * 0.1) / (1 + ring * 0.4), s: 0.34 + Math.min(0.3, n.links.length * 0.09) }; moons.setColorAt(k, new THREE.Color(p.color).lerp(new THREE.Color('#ffffff'), 0.45)); }));
    const where = notes.map(() => new THREE.Vector3()), find = l => notes.findIndex(n => n.name.toLowerCase() === l.toLowerCase() || n.title.toLowerCase() === l.toLowerCase()), links = notes.flatMap((n, i) => n.links.map(l => [i, find(l)]).filter(([, j]) => j >= 0 && j !== i)), lp = new Float32Array(Math.max(1, links.length) * 6), lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#c9d3f5', transparent: true, opacity: 0.28 })); lines.frustumCulled = false; scene.add(lines);
    const tip = document.createElement('div'); tip.className = 'mlabel'; tip.hidden = true; el.append(tip); const names = Array.from({ length: 14 }, () => { const b = document.createElement('button'); b.className = 'mlabel near'; b.hidden = true; el.append(b); return b; });

    const home = () => new THREE.Vector3(0, reach * 1.15, reach * (el.clientWidth < el.clientHeight ? 3.6 : 1.75)); cam.position.copy(home()); let at = null, fly = null, hover = -1, time = 0;
    live.current.go = f => { at = planets.find(p => p.f === f) || null; const to = at ? at.g.position.clone() : new THREE.Vector3(), out = at ? at.g.position.clone().setY(0).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, 1.9).multiplyScalar((at.size * 5 + 8) * (el.clientWidth < el.clientHeight ? 1.6 : 1)).add(at.g.position).add(new THREE.Vector3(0, at.size * 2 + 3, 0)) : home(); fly = { t: still ? 1 : 0, p0: cam.position.clone(), t0: ctl.target.clone(), p1: out, t1: to }; };
    const ray = new THREE.Raycaster(), m = new THREE.Vector2(), hit = e => { const b = r.domElement.getBoundingClientRect(); m.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(m, cam);
      // Moons are small on screen, so pick the nearest within a comfortable radius.
      let best = -1, bd = e.pointerType === 'touch' ? 26 : 13; const v = new THREE.Vector3(); where.forEach((w, i) => { v.copy(w).project(cam); if (v.z > 1) return; const d = Math.hypot((v.x - m.x) * b.width / 2, (v.y - m.y) * b.height / 2); if (d < bd) { bd = d; best = i; } }); if (best >= 0) return { moon: best }; const h = ray.intersectObjects(planets.map(p => p.ball))[0]; return h ? { planet: h.object.userData.planet } : null; };
    let down; const dn = e => { down = [e.clientX, e.clientY]; }, up = e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const h = hit(e); if (h?.moon >= 0) live.current.onOpen(notes[h.moon].path); else if (h) live.current.onFocus(planets[h.planet].f); }, mv = e => { if (e.pointerType === 'touch') return; const h = hit(e); hover = h?.moon ?? -1; r.domElement.style.cursor = h ? 'pointer' : 'grab'; };
    r.domElement.addEventListener('pointerdown', dn); r.domElement.addEventListener('pointerup', up); r.domElement.addEventListener('pointermove', mv);
    const size = () => { r.setSize(el.clientWidth, el.clientHeight); cam.aspect = el.clientWidth / Math.max(1, el.clientHeight); cam.updateProjectionMatrix(); }, ro = new ResizeObserver(size); ro.observe(el); size();
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), clock = new THREE.Clock(), put = (d, p, dy = 0) => { V.copy(p).project(cam); d.hidden = V.z > 1 || Math.abs(V.x) > 1.05 || Math.abs(V.y) > 1.05; d.style.transform = `translate(-50%,0) translate(${(V.x + 1) / 2 * el.clientWidth}px,${(1 - V.y) / 2 * el.clientHeight + dy}px)`; };
    r.setAnimationLoop(() => {
      const dt = Math.min(0.05, clock.getDelta()); if (!still && hover < 0) time += dt * (at ? 0.5 : 1);
      orbit.forEach((o, i) => { const a = o.a + time * o.w; V.set(Math.cos(a) * o.r, Math.sin(a) * o.r * Math.sin(o.tilt), Math.sin(a) * o.r * Math.cos(o.tilt)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, o.node).add(planets[o.pi].g.position); where[i].copy(V); moons.setMatrixAt(i, M.compose(V, Q, S.setScalar(o.s * (i === hover ? 1.6 : 1)))); }); moons.instanceMatrix.needsUpdate = true;
      links.forEach(([a, b], i) => { where[a].toArray(lp, i * 6); where[b].toArray(lp, i * 6 + 3); }); lg.attributes.position.needsUpdate = true; planets.forEach(p => { p.ball.rotation.y += still ? 0 : dt * 0.08; });
      if (fly) { fly.t = Math.min(1, fly.t + dt / 1.3); const k = 1 - (1 - fly.t) ** 3; cam.position.lerpVectors(fly.p0, fly.p1, k); ctl.target.lerpVectors(fly.t0, fly.t1, k); if (fly.t === 1) fly = null; } ctl.update(); r.render(scene, cam);
      planets.forEach(p => { put(p.label, V.clone().copy(p.g.position).setY(p.g.position.y - p.size * 1.5), 0); if (at) p.label.hidden = true; });
      const near = at ? at.mine.slice(0, names.length) : []; names.forEach((d, i) => { if (!near[i]) { d.hidden = true; return; } const [n, k] = near[i]; if (d.textContent !== n.title) { d.textContent = n.title; d.onclick = () => live.current.onOpen(n.path); } put(d, where[k], 10); }); if (hover >= 0 && !at) { tip.textContent = notes[hover].title; put(tip, where[hover], 12); } else tip.hidden = true;
    });
    live.current.go(live.current.focus);
    return () => { r.setAnimationLoop(null); ro.disconnect(); ctl.dispose(); scene.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); r.dispose(); el.replaceChildren(); };
  }, [notes]);
  useEffect(() => { live.current.focus = focus; live.current.go?.(focus); }, [focus]);
  return <div className="universe" ref={box} />;
}
