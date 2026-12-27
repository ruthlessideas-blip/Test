import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { forest, landMaterial, noiseTexture, seaMaterial } from './surface.js';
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
export function buildWorld(scene, renderer, light) {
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

  // Terrain. `light` halves the detail for phones.
  const seg = light ? 384 : 640, geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg).rotateX(-Math.PI / 2), pos = geo.attributes.position, col = new Float32Array(pos.count * 3), nz = noiseTexture();
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, height(x, z)); }
  geo.computeVertexNormals();
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), f = y < 14 || y > 480 || geo.attributes.normal.getY(i) < 0.8 ? 0 : forest(pos.getX(i), pos.getZ(i)); col.set([f, f, f], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // Split into tiles so anything behind the camera is skipped. The tiles share one set of points.
  const terrain = new THREE.Group(), T = 8, per = seg / T, all = geo.index.array; scene.add(terrain);
  for (let tz = 0; tz < T; tz++) for (let tx = 0; tx < T; tx++) {
    const idx = new Uint32Array(per * per * 6), g = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3(); for (let r = 0; r < per; r++) { const from = ((tz * per + r) * seg + tx * per) * 6; idx.set(all.subarray(from, from + per * 6), r * per * 6); }
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(new THREE.BufferAttribute(idx, 1)); for (let i = 0; i < idx.length; i += 3) box.expandByPoint(v.fromBufferAttribute(pos, idx[i])); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += SIZE / seg * 2;
    const tile = new THREE.Mesh(g); tile.receiveShadow = true; terrain.add(tile);
  }
  Object.defineProperty(terrain, 'material', { get: () => terrain.children[0].material, set: m => terrain.children.forEach(c => { c.material = m; }) }); terrain.material = landMaterial(nz);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 5, SIZE * 5).rotateX(-Math.PI / 2), seaMaterial(nz)); water.receiveShadow = true; scene.add(water);

  // Pass 5: dense forest, one draw call per tile that is in view.
  const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 5, 1, true).translate(0, y, 0);
  const treeGeo = mergeGeometries([cone(4.2, 9, 6), cone(3.2, 8, 10.5), cone(2.1, 7, 15)]), bark = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const c = new THREE.Color(), COUNT = light ? 14000 : 42000, TT = 12, W = SIZE * 0.8, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), lots = Array.from({ length: TT * TT }, () => []);
  let seed = 5, placed = 0; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let tries = 0; placed < COUNT && tries < COUNT * 30; tries++) {
    const x = (rnd() - 0.5) * W, z = (rnd() - 0.5) * W, y = height(x, z);
    if (y < 15 || y > 480 || forest(x, z) < 0.25 + rnd() * 0.6 || slope(x, z) > 0.62) continue;
    lots[Math.floor((z / W + 0.5) * TT) * TT + Math.floor((x / W + 0.5) * TT)].push([x, y - 1, z, 0.75 + rnd() * 0.95, rnd(), rnd() * 6.28, c.setHSL(0.24 + rnd() * 0.09, 0.24 + rnd() * 0.12, 0.026 + rnd() * 0.035).getHex()]); placed++;
  }
  const trees = new THREE.Group(); scene.add(trees);
  for (const lot of lots) if (lot.length) { const t = new THREE.InstancedMesh(treeGeo, bark, lot.length); lot.forEach(([x, y, z, k, tall, turn, hex], i) => { t.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, turn), s.set(k, k * (0.85 + tall * 0.5), k))); t.setColorAt(i, c.setHex(hex)); }); t.computeBoundingSphere(); t.castShadow = t.receiveShadow = true; trees.add(t); }

  // Pass 7: heaped clouds from many small puffs, bright on top and grey underneath.
  const puffs = [0, 1, 2].map(() => { const cc = document.createElement('canvas'); cc.width = cc.height = 256; const g = cc.getContext('2d'); for (let i = 0; i < 90; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 78, R = 10 + rnd() * 30, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.8, gr = g.createRadialGradient(x - R * 0.2, y - R * 0.3, 0, x, y, R), k = Math.round(205 + (1 - y / 256) * 50); gr.addColorStop(0, `rgba(${k},${k},${Math.min(255, k + 5)},.34)`); gr.addColorStop(1, `rgba(${k},${k},${k},0)`); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); } const t = new THREE.CanvasTexture(cc); t.colorSpace = THREE.SRGBColorSpace; return t; });
  const clouds = new THREE.Group(), white = new THREE.Color(), shade = new THREE.Color(1.5, 1.62, 1.8), lit = new THREE.Color(4.6, 4.45, 4.2);
  for (let i = 0; i < 34; i++) {
    const x = (rnd() - 0.5) * SIZE * 1.5, z = (rnd() - 0.5) * SIZE * 1.5, y = 1500 + rnd() * 500, big = 0.6 + rnd() * 0.9, n = light ? 9 : 16;
    for (let j = 0; j < n; j++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()), t = Math.pow(rnd(), 1.4) * (1 - r * 0.7), k = (260 + rnd() * 260) * big * (1 - t * 0.35), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffs[j % 3], color: white.copy(shade).lerp(lit, Math.min(1, 0.25 + t * 1.3)).clone(), transparent: true, opacity: 0.85, depthWrite: false, rotation: (rnd() - 0.5) * 0.5 })); sp.scale.set(k * 1.35, k, 1); sp.position.set(x + Math.cos(a) * r * 620 * big, y + t * 330 * big, z + Math.sin(a) * r * 420 * big); clouds.add(sp); }
  }
  scene.add(clouds);

  // Pass 4: haze thins with altitude instead of being a flat distance fog. Distance is per pixel: the sea is one huge quad.
  scene.fog = new THREE.FogExp2(HAZE, 0.000055);
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogP;varying float vFogY;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogP=mvPosition.xyz;vFogY=(inverse(viewMatrix)*mvPosition).y;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor;varying vec3 vFogP;varying float vFogY;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear;uniform float fogFar;\n#endif\n#endif';
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\nfloat vFogDepth=length(vFogP);\n#ifdef FOG_EXP2\nfloat fh=exp(-max(0.,min(vFogY,cameraPosition.y))/900.);float fogFactor=1.-exp(-fogDensity*vFogDepth*(.45+1.1*fh));\n#else\nfloat fogFactor=smoothstep(fogNear,fogFar,vFogDepth);\n#endif\ngl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);\n#endif';
  return { sky, sun, terrain, water, trees, clouds, env };
}
