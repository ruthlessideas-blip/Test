import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, noise, SIZE, slope } from './terrain.js';

export const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(48));
export const HAZE = new THREE.Color(0x9fbbd6).multiplyScalar(1.1);

// Pass 3: albedo, normal and roughness painted from one tileable height field.
export function pbr(size, repeat, fn, tint) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = fn(x / size, y / size);
  const make = paint => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), im = g.createImageData(size, size); for (let i = 0; i < size * size; i++) { const p = paint(i % size, (i / size) | 0, h[i]); im.data.set([p[0], p[1], p[2], 255], i * 4); } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8; return t; };
  const at = (x, y) => h[((y + size) % size) * size + (x + size) % size];
  const map = make((x, y, v) => tint(v)); map.colorSpace = THREE.SRGBColorSpace;
  return {
    map,
    normalMap: make((x, y) => { const n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 3, (at(x, y - 1) - at(x, y + 1)) * 3, 1).normalize(); return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128]; }),
    roughnessMap: make((x, y, v) => { const r = 200 + v * 50; return [r, r, r]; }),
  };
}
const tile = (u, v, f) => { // blend four copies so the edges meet
  const n = (a, b) => noise(a * f, b * f); return n(u, v) * (1 - u) * (1 - v) + n(u - 1, v) * u * (1 - v) + n(u, v - 1) * (1 - u) * v + n(u - 1, v - 1) * u * v;
};

export function buildWorld(scene, renderer) {
  const sky = new Sky(); sky.scale.setScalar(60000);
  Object.entries({ turbidity: 2.2, rayleigh: 1.3, mieCoefficient: 0.004, mieDirectionalG: 0.82 }).forEach(([k, v]) => { sky.material.uniforms[k].value = v; });
  if (sky.material.uniforms.cloudCoverage) sky.material.uniforms.cloudCoverage.value = 0;
  sky.material.uniforms.sunPosition.value.copy(SUN);
  // Pass 2: the sky itself lights the scene. The sun disc is added by the directional light instead.
  const envScene = new THREE.Scene(); envScene.add(sky.clone());
  const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromScene(envScene, 0.02, 1, 100000).texture; pm.dispose();
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffe7c4, 3.4); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.6; sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 3000 });
  scene.add(sun, sun.target);

  // Terrain
  const seg = 420, geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg).rotateX(-Math.PI / 2), pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const grass = new THREE.Color(0x59683a), dry = new THREE.Color(0x857a4c), rock = new THREE.Color(0x776d63), snow = new THREE.Color(0xf1f5fa), sand = new THREE.Color(0xb7a680);
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const st = THREE.MathUtils.smoothstep;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), up = geo.attributes.normal.getY(i), n = noise(x / 420, z / 420);
    c.copy(grass).lerp(dry, st(n, -0.3, 0.6)).lerp(sand, 1 - st(y, 4, 26)).lerp(rock, Math.max(st(1 - up, 0.13, 0.3), st(y + n * 120, 420, 640) * 0.8)).lerp(snow, st(y + n * 160, 640, 800) * (1 - st(1 - up, 0.3, 0.5)));
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = pbr(512, 150, (u, v) => 0.5 + 0.5 * (tile(u, v, 6) * 0.5 + tile(u, v, 19) * 0.35 + tile(u, v, 53) * 0.25), v => { const k = 165 + v * 90; return [k, k, k]; });
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, ...ground, roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) }));
  terrain.receiveShadow = true; scene.add(terrain);

  const wave = pbr(256, 260, (u, v) => 0.5 + 0.5 * (tile(u, v, 5) * 0.6 + tile(u, v, 13) * 0.4), () => [255, 255, 255]);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 3, SIZE * 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0d3346, roughness: 0.22, metalness: 0, envMapIntensity: 0.8, normalMap: wave.normalMap, normalScale: new THREE.Vector2(0.35, 0.35) }));
  scene.add(water);

  // Pass 5: one draw call for every tree.
  const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 6, 1, true).translate(0, y, 0);
  const treeGeo = mergeGeometries([cone(4.2, 9, 6), cone(3.2, 8, 10.5), cone(2.1, 7, 15)]);
  const COUNT = 14000, trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ roughness: 0.95 }), COUNT), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let seed = 5, placed = 0; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let tries = 0; placed < COUNT && tries < COUNT * 30; tries++) {
    const x = (rnd() - 0.5) * SIZE * 0.8, z = (rnd() - 0.5) * SIZE * 0.8, y = height(x, z);
    if (y < 16 || y > 470 || noise(x / 700, z / 700) < -0.05 + rnd() * 0.25 || slope(x, z) > 0.6) continue;
    const k = 0.8 + rnd() * 1.1; m.compose(p.set(x, y - 1, z), q.setFromAxisAngle(up, rnd() * 6.28), s.set(k, k * (0.85 + rnd() * 0.5), k)); trees.setMatrixAt(placed, m);
    trees.setColorAt(placed++, c.setHSL(0.25 + rnd() * 0.07, 0.38, 0.045 + rnd() * 0.04));
  }
  trees.count = placed; trees.castShadow = trees.receiveShadow = true; scene.add(trees);

  // Pass 7: soft cloud puffs, grouped, always facing the camera.
  const cc = document.createElement('canvas'); cc.width = cc.height = 256; const g = cc.getContext('2d');
  for (let i = 0; i < 46; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 62, R = 26 + rnd() * 34, x = 128 + Math.cos(a) * r * 1.15, y = 132 + Math.sin(a) * r * 0.65, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  const ct = new THREE.CanvasTexture(cc), clouds = new THREE.Group();
  for (let i = 0; i < 26; i++) { const x = (rnd() - 0.5) * SIZE * 0.95, z = (rnd() - 0.5) * SIZE * 0.95, y = 1250 + rnd() * 380; for (let j = 0; j < 7; j++) { const low = rnd(); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, color: new THREE.Color().setHSL(0.6, 0.12, 0.72 + low * 0.25).multiplyScalar(2.1), transparent: true, opacity: 0.75, depthWrite: false, rotation: (rnd() - 0.5) * 0.7 })); const k = 360 + rnd() * 420; sp.scale.set(k * 1.5, k * 0.75, 1); sp.position.set(x + (rnd() - 0.5) * 900, y + low * 130, z + (rnd() - 0.5) * 560); clouds.add(sp); } }
  scene.add(clouds);

  // Pass 4: haze thins with altitude instead of being a flat distance fog.
  scene.fog = new THREE.FogExp2(HAZE, 0.000055);
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth;varying float vFogY;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDepth=length(mvPosition.xyz);vFogY=(inverse(viewMatrix)*mvPosition).y;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor;varying float vFogDepth;varying float vFogY;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear;uniform float fogFar;\n#endif\n#endif';
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n#ifdef FOG_EXP2\nfloat fh=exp(-max(0.,min(vFogY,cameraPosition.y))/900.);float fogFactor=1.-exp(-fogDensity*vFogDepth*(.45+1.1*fh));\n#else\nfloat fogFactor=smoothstep(fogNear,fogFar,vFogDepth);\n#endif\ngl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);\n#endif';
  return { sky, sun, terrain, water, trees, clouds, env };
}
