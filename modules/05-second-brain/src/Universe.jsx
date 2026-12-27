import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = ['#76b7a8', '#e07a5f', '#8fa8e0', '#e6c36a', '#c58bb8', '#9fc26b', '#d99a6c', '#7cc0d8'];
const seeded = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };

// Small shader noise shared by the sky, the sun and the planets.
const NOISE = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const VERT = 'varying vec3 o,n,w;void main(){o=normalize(position);n=normalize(mat3(modelMatrix)*normal);vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}';
const shader = (fragment, uniforms = {}, more = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: `varying vec3 o,n,w;${NOISE}\n${fragment}\n`, ...more });
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
const sunSkin = () => shader(`uniform float t;void main(){float f=fbm(o*5.+vec3(0,t*.06,0)),g=fbm(o*13.-t*.09+f*2.);float e=max(0.,dot(n,normalize(cameraPosition-w)));vec3 c=mix(vec3(.75,.13,.015),vec3(1.9,.85,.2),smoothstep(.34,.66,f*.5+g*.55));gl_FragColor=vec4(c*(.45+.7*pow(e,.6)),1.);` + END, { t: { value: 0 } });
/** Each folder gets its own world: banded, cratered or clouded, lit by the sun at the centre. */
const planetSkin = (color, seed, kind) => shader(`uniform vec3 c;uniform float s;uniform int k;void main(){
  vec3 p=o*2.2+s*31.;float warp=fbm(p*1.6),v,lift=0.;vec3 a=c,b=c*c*.55,d=mix(c,vec3(1.),.55),col;
  if(k==0){v=sin(o.y*15.+warp*5.+fbm(p*vec3(1.,5.,1.))*3.)*.5+.5;col=mix(b,a,v);col=mix(col,d,smoothstep(.62,.95,v)*.7);}
  else if(k==1){float r=fbm(p*2.1+warp);v=smoothstep(.42,.6,r);col=mix(b*.8,a,v);float cr=smoothstep(.16,.0,abs(n3(p*5.)-.5));col*=1.-cr*.22;lift=fbm(p*7.)-.5;col*=1.+lift*.7;}
  else{float land=smoothstep(.47,.54,fbm(p*1.7+warp*.5));col=mix(b*.7,mix(a,d*.8,fbm(p*6.)),land);float cl=smoothstep(.5,.72,fbm(p*vec3(2.,3.6,2.)+4.));col=mix(col,vec3(.92),cl*.75);}
  vec3 L=normalize(-w),V=normalize(cameraPosition-w);float lit=dot(n,L)+lift*.12,day=smoothstep(-.12,.75,lit),rim=pow(1.-max(0.,dot(n,V)),3.);
  gl_FragColor=vec4(col*(day*1.7+.055)+mix(c,vec3(1.),.3)*rim*(.12+smoothstep(-.3,.5,lit)*1.1),1.);` + END, { c: { value: new THREE.Color(color) }, s: { value: seed }, k: { value: kind } });
const skySkin = () => shader(`void main(){vec3 q=o;float band=exp(-pow(dot(q,normalize(vec3(.35,.86,.36))),2.)*9.),f=fbm(q*3.2),g=fbm(q*7.+f*2.),dust=smoothstep(.42,.68,fbm(q*5.+9.));
  vec3 c=vec3(.0045,.0055,.011);c+=vec3(.035,.045,.085)*band*smoothstep(.3,.75,f)*1.5;c+=vec3(.10,.048,.04)*band*band*smoothstep(.45,.8,g)*(1.-dust*.8);c+=vec3(.012,.04,.045)*smoothstep(.52,.8,fbm(q*2.1+20.));gl_FragColor=vec4(c,1.);` + END, {}, { side: THREE.BackSide, depthWrite: false });

/** Folders are planets, notes are moons. Click a planet to fly in, a moon to open it. */
export default function Universe({ notes, onOpen, focus, onFocus }) {
  const box = useRef(), live = useRef({}); live.current.onOpen = onOpen; live.current.onFocus = onFocus;
  useEffect(() => {
    const el = box.current, still = matchMedia('(prefers-reduced-motion:reduce)').matches, r = new THREE.WebGLRenderer({ antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.toneMapping = THREE.ACESFilmicToneMapping; el.append(r.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#0d0f17'); const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 3000), ctl = new OrbitControls(cam, r.domElement); ctl.enableDamping = true; ctl.maxDistance = 460; ctl.minDistance = 7;
    scene.add(new THREE.AmbientLight('#8a93b8', 0.7), new THREE.PointLight('#ffe2b8', 6500, 0, 1.75), new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 24), skySkin()));
    const glowC = document.createElement('canvas'); glowC.width = glowC.height = 128; const gg = glowC.getContext('2d'), gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, '#ffffff55'); gr.addColorStop(1, '#fff0'); gg.fillStyle = gr; gg.fillRect(0, 0, 128, 128); const glowT = new THREE.CanvasTexture(glowC);
    const dotC = document.createElement('canvas'); dotC.width = dotC.height = 32; const dg = dotC.getContext('2d'), dr = dg.createRadialGradient(16, 16, 0, 16, 16, 16); dr.addColorStop(0.25, '#fff'); dr.addColorStop(1, '#fff0'); dg.fillStyle = dr; dg.fillRect(0, 0, 32, 32); const dotT = new THREE.CanvasTexture(dotC);
    const rs = seeded('stars'), TINT = ['#ffffff', '#cfdcff', '#ffe9cf', '#ffd0b0'].map(c => new THREE.Color(c)); for (const [num, px, o] of [[2600, 1.1, 0.55], [520, 1.9, 0.85], [70, 3, 1]]) { const at = new Float32Array(num * 3), tint = new Float32Array(num * 3), v = new THREE.Vector3(); for (let i = 0; i < num; i++) { v.set(rs() - 0.5, rs() - 0.5, rs() - 0.5).normalize().multiplyScalar(900 + rs() * 400).toArray(at, i * 3); TINT[Math.floor(rs() * 4)].toArray(tint, i * 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('color', new THREE.BufferAttribute(tint, 3)); scene.add(new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, map: dotT, size: px * 1.5 * r.getPixelRatio(), sizeAttenuation: false, transparent: true, opacity: o, depthWrite: false }))); }
    const glow = (color, size, o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s; };
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 40, 40), sunSkin()), glow('#ff8a2c', 46, 0.55), glow('#ffd9a0', 22, 0.6));
    const sunny = scene.children.find(o => o.material?.uniforms?.t).material.uniforms.t;

    const folders = [...new Set(notes.map(n => n.folder))], count = notes.length, reach = 22 + folders.length * 7, planets = folders.map((f, i) => {
      const rnd = seeded(f), mine = notes.map((n, k) => [n, k]).filter(([n]) => n.folder === f), size = 2.9 + Math.min(3.4, Math.sqrt(mine.length) * 0.55), a = i / folders.length * Math.PI * 2 + 0.6, d = folders.length < 3 ? 28 : reach * (0.72 + 0.28 * (i % 2)), color = COLORS[i % COLORS.length], g = new THREE.Group();
      g.position.set(Math.cos(a) * d, (rnd() - 0.5) * 9, Math.sin(a) * d); const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 64, 48), planetSkin(color, rnd(), i % 3)); ball.userData.planet = i; ball.rotation.z = (rnd() - 0.5) * 0.7; g.add(ball, glow(color, size * 4.4, 0.22)); scene.add(g);
      const path = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 160 }, (_, k) => { const b = k / 160 * Math.PI * 2; return new THREE.Vector3(Math.cos(b) * d, g.position.y * Math.cos(b - a), Math.sin(b) * d); })), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.2 })); scene.add(path);
      const label = document.createElement('button'); label.className = 'plabel'; label.textContent = f.replace(/^\d+-/, ''); label.onclick = () => live.current.onFocus(f); el.append(label); return { f, g, ball, size, color, label, mine };
    });
    // One instanced mesh for all moons keeps thousands of notes to a single draw call.
    const moons = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 14), new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: '#ffffff', emissiveIntensity: 0.06 }), Math.max(1, count)); moons.count = count; moons.frustumCulled = false; scene.add(moons);
    const orbit = []; planets.forEach((p, pi) => p.mine.forEach(([n, k], i) => { const rnd = seeded(n.path), ring = Math.floor(i / 9); orbit[k] = { pi, r: p.size + 2.6 + ring * 1.7 + rnd() * 1.1, a: rnd() * 6.283, tilt: (rnd() - 0.5) * 1.1, node: rnd() * 6.283, w: (0.1 + rnd() * 0.1) / (1 + ring * 0.4), s: 0.34 + Math.min(0.3, n.links.length * 0.09) }; moons.setColorAt(k, new THREE.Color(p.color).lerp(new THREE.Color('#ffffff'), 0.45)); }));
    const where = notes.map(() => new THREE.Vector3()), find = l => notes.findIndex(n => n.name.toLowerCase() === l.toLowerCase() || n.title.toLowerCase() === l.toLowerCase()), links = notes.flatMap((n, i) => n.links.map(l => [i, find(l)]).filter(([, j]) => j >= 0 && j !== i)), BEND = 14, lp = new Float32Array(Math.max(1, links.length) * BEND * 6), mid = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#dfe6ff', transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })); lines.frustumCulled = false; scene.add(lines);
    const tip = document.createElement('div'); tip.className = 'mlabel'; tip.hidden = true; el.append(tip); const names = Array.from({ length: 14 }, () => { const b = document.createElement('button'); b.className = 'mlabel near'; b.hidden = true; el.append(b); return b; });

    // Pull back just far enough that every planet and its name is on screen.
    const probe = new THREE.PerspectiveCamera(), edge = new THREE.Vector3(), home = () => {
      probe.fov = cam.fov; probe.aspect = el.clientWidth / Math.max(1, el.clientHeight); probe.updateProjectionMatrix(); const dir = new THREE.Vector3(0, 0.5, 1).normalize(), tall = probe.aspect < 1;
      for (let d = 40; d < 400; d *= 1.05) { probe.position.copy(dir).multiplyScalar(d); probe.lookAt(0, 0, 0); probe.updateMatrixWorld(); const pad = tall ? 0.8 : 0.93; if (planets.every(p => [[-0.9, 0], [0.9, 0], [0, -1.2], [0, 0.7]].every(([x, y]) => { edge.set(x, y, 0).multiplyScalar(p.size * 1.7).applyQuaternion(probe.quaternion).add(p.g.position).project(probe); return Math.abs(edge.x) < pad && edge.y > -0.93 && edge.y < 0.86; }))) return probe.position.clone(); } return probe.position.clone(); };
    cam.aspect = el.clientWidth / Math.max(1, el.clientHeight); cam.position.copy(home()); let at = null, fly = null, hover = -1, time = 0;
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
      links.forEach(([a, b], i) => { // links arc upward so they do not cut through planets
        const A = where[a], B = where[b]; mid.addVectors(A, B).multiplyScalar(0.5); mid.y += A.distanceTo(B) * 0.28; const at = (v, t) => v.set(0, 0, 0).addScaledVector(A, (1 - t) ** 2).addScaledVector(mid, 2 * t * (1 - t)).addScaledVector(B, t * t);
        for (let k = 0; k < BEND; k++) { at(pa, k / BEND).toArray(lp, (i * BEND + k) * 6); at(pb, (k + 1) / BEND).toArray(lp, (i * BEND + k) * 6 + 3); } }); sunny.value = time; lg.attributes.position.needsUpdate = true; planets.forEach(p => { p.ball.rotation.y += still ? 0 : dt * 0.08; });
      if (fly) { fly.t = Math.min(1, fly.t + dt / 1.3); const k = 1 - (1 - fly.t) ** 3; cam.position.lerpVectors(fly.p0, fly.p1, k); ctl.target.lerpVectors(fly.t0, fly.t1, k); if (fly.t === 1) fly = null; } ctl.update(); r.render(scene, cam);
      planets.forEach(p => { put(p.label, V.clone().copy(p.g.position).setY(p.g.position.y - p.size * 1.35), 4); if (at) p.label.hidden = true; });
      const near = at ? at.mine.slice(0, names.length) : []; names.forEach((d, i) => { if (!near[i]) { d.hidden = true; return; } const [n, k] = near[i]; if (d.textContent !== n.title) { d.textContent = n.title; d.onclick = () => live.current.onOpen(n.path); } put(d, where[k], 10); const c = at.g.position, away = V.copy(c).sub(cam.position), L = away.length(), m = edge.copy(where[k]).sub(cam.position), along = m.dot(away) / L; d.style.opacity = along > L && Math.sqrt(m.lengthSq() - along * along) < at.size * 1.05 ? 0 : 1; d.style.visibility = d.style.opacity === '0' ? 'hidden' : ''; }); if (hover >= 0 && !at) { tip.textContent = notes[hover].title; put(tip, where[hover], 12); } else tip.hidden = true;
    });
    live.current.go(live.current.focus);
    return () => { r.setAnimationLoop(null); ro.disconnect(); ctl.dispose(); scene.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); r.dispose(); el.replaceChildren(); };
  }, [notes]);
  useEffect(() => { live.current.focus = focus; live.current.go?.(focus); }, [focus]);
  return <div className="universe" ref={box} />;
}
