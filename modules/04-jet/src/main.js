import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Engine } from './audio.js';
import { rings, START, step, through } from './flight.js';
import { buildJet, Trail } from './jet.js';
import { buildWorld, SUN } from './world.js';

const $ = id => document.getElementById(id);
const phone = matchMedia('(pointer:coarse)').matches;
// WebGL2 on purpose: it behaves the same in Safari and Chrome.
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.5, 60000);
const world = buildWorld(scene, renderer, phone), jet = buildJet(); scene.add(jet);
const trails = [new Trail(), new Trail()]; trails.forEach(t => scene.add(t.mesh));

const course = rings(), ringGeo = new THREE.TorusGeometry(70, 3.2, 12, 64), ringMat = new THREE.MeshStandardMaterial({ color: 0x331200, emissive: 0xff5a14, emissiveIntensity: 2.4 }), dimMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.4 });
const hoops = course.map(r => { const m = new THREE.Mesh(ringGeo, dimMat); m.position.set(r.x, r.y, r.z); m.rotation.y = r.heading + Math.PI / 2; scene.add(m); return m; });

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.45, 3.2); composer.addPass(bloom);
composer.addPass(new OutputPass());
const film = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D tDiffuse;uniform float t;varying vec2 u;void main(){vec4 c=texture2D(tDiffuse,u);c.rgb=mix(vec3(dot(c.rgb,vec3(.3,.59,.11))),c.rgb,1.22);c.rgb=clamp(c.rgb,0.,1.);c.rgb=mix(c.rgb,c.rgb*c.rgb*(3.-2.*c.rgb),.45);float n=fract(sin(dot(u*vec2(917.,733.)+t,vec2(12.9898,78.233)))*43758.5453)-.5;float v=1.-dot(u-.5,u-.5)*.42;gl_FragColor=vec4(c.rgb*v+n*.022,1.);}' }); composer.addPass(film);

// Before and after switch, so every pass can be judged against flat shading.
const flat = new THREE.MeshLambertMaterial({ vertexColors: true }), flatJet = new THREE.MeshLambertMaterial({ color: 0x9aa0a6, side: THREE.DoubleSide }), flatWater = new THREE.MeshLambertMaterial({ color: 0x2b5d78 }), kept = { t: world.terrain.material, j: jet.children[0].material, w: world.water.material }, fog = scene.fog;
let real = true; const ambient = new THREE.AmbientLight(0xffffff, 1.4); scene.add(ambient);
function realism(on) {
  real = on; ambient.visible = !on; scene.environment = on ? world.env : null; scene.environmentIntensity = 0.38; scene.background = on ? null : new THREE.Color(0x87b5e0); world.sky.visible = world.trees.visible = world.clouds.visible = on; scene.fog = on ? fog : null;
  renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; renderer.toneMappingExposure = 0.62; renderer.shadowMap.enabled = on; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  world.terrain.material = on ? kept.t : flat; jet.children[0].material = on ? kept.j : flatJet; world.water.material = on ? kept.w : flatWater; world.sun.intensity = on ? 6.5 : 2; bloom.enabled = film.enabled = on;
  scene.traverse(o => { if (o.material?.isMeshStandardMaterial) o.material.needsUpdate = true; }); $('real').textContent = on ? 'Realism off' : 'Realism on';
}
realism(true);

const keys = new Set(), touch = { x: 0, y: 0, boost: false };
let s = { ...START }, next = 0, clock = 0, state = 'menu', cockpit = false, muted = false, shake = 0, fov = 60, frozen = false; const engine = new Engine(), best = () => +localStorage.getItem('jet-best') || 0;
const camPos = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3();
const say = t => { $('msg').textContent = t; };
function reset() { s = { ...START }; next = 0; clock = 0; trails.forEach(t => t.clear()); place(); camPos.copy(jet.position).add(new THREE.Vector3(0, 6, 30)); hoops.forEach((h, i) => { h.visible = true; h.material = i === 0 ? ringMat : dimMat; }); say(''); }
const inside = (on, panel = jet.userData.cockpit) => { panel.visible = on; jet.userData.canopy.visible = !on; };
function place() { jet.position.set(s.x, s.y, s.z); e.set(s.pitch, s.yaw, -s.roll); jet.quaternion.setFromEuler(e); jet.updateMatrixWorld(); }
function fly() { reset(); state = 'fly'; document.body.classList.remove('menu'); $('start').hidden = true; $('start').style.display = 'none'; engine.start(); engine.mute(muted); }
document.body.classList.add('menu'); reset();

$('go').onclick = fly;
$('cam').onclick = () => { cockpit = !cockpit; $('cam').textContent = cockpit ? 'Chase view' : 'Cockpit view'; $('cam').blur(); };
$('real').onclick = () => { realism(!real); $('real').blur(); };
$('snd').onclick = () => { muted = !muted; engine.mute(muted); $('snd').textContent = muted ? 'Sound off' : 'Sound on'; $('snd').blur(); };
addEventListener('keydown', ev => { if (/^(Arrow|Space)/.test(ev.code) && state !== 'menu') ev.preventDefault(); if (ev.repeat) return; keys.add(ev.code); if (ev.code === 'KeyC') $('cam').click(); if (ev.code === 'Enter' && (state === 'done' || state === 'crash')) fly(); });
addEventListener('keyup', ev => keys.delete(ev.code)); addEventListener('blur', () => keys.clear());
const stick = $('stick'), knob = stick.firstElementChild, move = ev => { const r = stick.getBoundingClientRect(); let x = (ev.clientX - r.left - 65) / 50, y = (ev.clientY - r.top - 65) / 50; const l = Math.max(1, Math.hypot(x, y)); touch.x = x / l; touch.y = y / l; knob.style.transform = `translate(${touch.x * 38}px,${touch.y * 38}px)`; };
stick.onpointerdown = ev => { stick.setPointerCapture(ev.pointerId); move(ev); }; stick.onpointermove = ev => stick.hasPointerCapture(ev.pointerId) && move(ev); stick.onpointerup = stick.onpointercancel = () => { touch.x = touch.y = 0; knob.style.transform = ''; };
$('boost').onpointerdown = () => { touch.boost = true; }; $('boost').onpointerup = $('boost').onpointercancel = $('boost').onpointerleave = () => { touch.boost = false; };
$('c').onclick = () => { if (state === 'crash' || state === 'done') fly(); };
const on = (...k) => k.some(x => keys.has(x)) ? 1 : 0;

function update(dt, t) {
  const input = { x: on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA') || touch.x, y: on('ArrowDown', 'KeyS') - on('ArrowUp', 'KeyW') || touch.y, boost: !!on('ShiftLeft', 'ShiftRight') || touch.boost, slow: !!on('Space') };
  if (state === 'fly') {
    clock += dt; step(s, input, dt); place();
    if (!s.alive) { state = 'crash'; shake = 3; say('Crashed. Tap or press Enter to fly again.'); }
    else if (through(s, course[next])) { hoops[next].visible = false; next++; if (next === course.length) { state = 'done'; const b = best(); if (!b || clock < b) localStorage.setItem('jet-best', clock); say(`Finished in ${clock.toFixed(1)}s. ${!b || clock < b ? 'New best.' : `Best is ${b.toFixed(1)}s.`} Press Enter or tap to go again.`); } else hoops[next].material = ringMat; }
    else say(s.out ? 'Turn back to the course' : '');
    const pull = Math.max(0, Math.min(1, (s.g - 3) / 3)); trails.forEach((tr, i) => tr.push(v.copy(jet.userData.tips[i]).applyMatrix4(jet.matrixWorld), pull, camera));
  } else if (state === 'menu') { jet.position.set(0, 900, 5200); e.set(0.06, 0.5 + Math.sin(t * 0.2) * 0.05, -0.28 + Math.sin(t * 0.5) * 0.05); jet.quaternion.setFromEuler(e); jet.updateMatrixWorld(); }
  inside(cockpit && state !== 'menu');
  // Pass 6: camera with lag, bank, speed-based FOV and boost shake.
  const fast = Math.max(0, (s.speed - 190) / 140); shake = Math.max(input.boost && state === 'fly' ? 0.25 : 0, shake * Math.exp(-dt * 3));
  if (state === 'menu') { camera.position.set(-13, 903, 5191); camera.up.set(0, 1, 0); camera.lookAt(2, 900.6, 5201); fov = innerWidth < innerHeight ? 75 : 48; }
  else if (cockpit) { camera.position.copy(v.set(0, 1.2, -4.1).applyMatrix4(jet.matrixWorld)); camera.quaternion.copy(jet.quaternion); fov = 72 + fast * 12; }
  else {
    v.set(0, 4.2, 22).applyQuaternion(jet.quaternion).add(jet.position); const lag = 1 - Math.exp(-dt * 7); camPos.add(v.clone().sub(camPos).multiplyScalar(lag));
    camPos.addScaledVector(v.set(0, 0, -1).applyQuaternion(jet.quaternion), s.speed * dt * (state === 'fly' ? 1 - lag : 0)); camera.position.copy(camPos); camera.up.set(0, 1, 0).applyQuaternion(jet.quaternion).lerp(new THREE.Vector3(0, 1, 0), 0.5); camera.lookAt(v.set(0, 1.5, -30).applyQuaternion(jet.quaternion).add(jet.position)); fov = 60 + fast * 16;
  }
  camera.position.x += (Math.random() - 0.5) * shake * 0.4; camera.position.y += (Math.random() - 0.5) * shake * 0.4;
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 4)); if (state === 'menu') camera.fov = fov; camera.updateProjectionMatrix();
  engine.set(state === 'crash' ? 0 : s.speed, input.boost);
  jet.userData.flames.forEach((f, i) => { if (i % 2) return; f.scale.set(1, 1, 1.6 + fast * 5.5 + Math.random() * 0.25); f.material.uniforms.t.value = t % 100; f.material.uniforms.p.value = 0.35 + fast; });
  $('spd').textContent = Math.round(s.speed * 1.944); $('alt').textContent = Math.round(s.y * 3.281).toLocaleString(); $('ring').textContent = `${next}/${course.length}`; $('time').textContent = clock.toFixed(1);
}
function draw(t) {
  world.sun.target.position.copy(jet.position); world.sun.position.copy(jet.position).addScaledVector(SUN, 1500);
  kept.w.userData.t.value = t % 1000; film.uniforms.t.value = t % 10;
  real ? composer.render() : renderer.render(scene, camera);
}
function size() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

let last = performance.now(), slow = 0;
function loop(now) {
  requestAnimationFrame(loop); if (frozen) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; update(dt, now / 1000); draw(now / 1000);
  // Drop resolution on machines that cannot hold 45 fps.
  slow = dt > 1 / 45 ? slow + 1 : Math.max(0, slow - 2); if (slow > 90 && renderer.getPixelRatio() > 0.75) { renderer.setPixelRatio(renderer.getPixelRatio() * 0.8); size(); slow = 0; }
}
requestAnimationFrame(loop);

// Pass 10: fixed cameras for scripts/inspect.mjs.
window.__inspect = (view, realOn) => {
  frozen = true; state = 'fly'; realism(realOn); document.body.classList.add('menu'); $('start').style.display = 'none'; Object.assign(s, START, { x: 500, z: 3600, y: 620, yaw: 0.5, roll: -0.35, pitch: 0.05 }); place(); jet.updateMatrixWorld();
  jet.userData.flames.forEach((f, i) => { if (i % 2) return; f.scale.z = 4; f.material.uniforms.p.value = 0.8; });
  const [p, l, f] = [[[0, 4.2, 22], [0, 1.5, -30], 60], [[-11, 2.5, -11], [0, 0, 0], 45], [[9, 5, 15], [0, 0, 0], 45], [[0, 1.2, -4.1], [0, 1, -100], 72], [[-60, 260, 260], [0, -80, -300], 60]][view];
  camera.position.copy(new THREE.Vector3(...p).applyMatrix4(jet.matrixWorld)); camera.up.set(0, 1, 0); camera.lookAt(new THREE.Vector3(...l).applyMatrix4(jet.matrixWorld)); camera.fov = f; camera.updateProjectionMatrix(); inside(view === 3); if (view === 3) camera.quaternion.copy(jet.quaternion); renderer.info.autoReset = false; renderer.info.reset(); draw(1); return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
};
window.__state = () => ({ ...s, state, next });
