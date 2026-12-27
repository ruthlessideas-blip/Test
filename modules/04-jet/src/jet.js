import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise } from './terrain.js';
import { pbr } from './world.js';

// Nose points down -Z. Units are metres.
function loft(sections, n = 28) {
  const pos = [], uv = [], idx = [];
  sections.forEach(([z, w, h, y, pow = 2], i) => { for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / pow; pos.push(Math.sign(c) * Math.abs(c) ** e * w, y + Math.sign(s) * Math.abs(s) ** e * h, z); uv.push(k / n * 2, z / 6); } if (i) for (let k = 0; k < n; k++) { const a = (i - 1) * (n + 1) + k, b = a + n + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Flat tapered surface from an outline of [x, z], thick at the root.
function surface(root, tip, y, thick, dihedral = 0) {
  const [x0, zf0, zb0] = root, [x1, zf1, zb1] = tip, pos = [], uv = [], idx = [], S = 7;
  for (let s = 0; s <= S; s++) for (const side of [1, -1]) for (let c = 0; c <= S; c++) { const t = s / S, u = c / S, x = x0 + (x1 - x0) * t, zf = zf0 + (zf1 - zf0) * t, zb = zb0 + (zb1 - zb0) * t, z = zf + (zb - zf) * u, th = thick * (1 - 0.75 * t) * 2.6 * Math.sqrt(u) * (1 - u); pos.push(x, y + (x - x0) * dihedral + side * th, z); uv.push(x / 6, z / 6); }
  const row = S + 1; for (let s = 0; s < S; s++) for (let k = 0; k < 2; k++) for (let c = 0; c < S; c++) { const a = (s * 2 + k) * row + c, b = a + row * 2; k ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const mirror = g => { const m = g.clone().scale(-1, 1, 1), i = m.index.array; for (let k = 0; k < i.length; k += 3)[i[k], i[k + 1]] = [i[k + 1], i[k]]; m.computeVertexNormals(); return m; };

export function buildJet() {
  const jet = new THREE.Group();
  const panel = (u, v) => { const l = (x, n) => { const f = (x * n) % 1; return Math.min(f, 1 - f) < 0.012 * n / 4 ? 1 : 0; }; return 0.5 + noise(u * 9, v * 9) * 0.12 + noise(u * 60, v * 14) * 0.08 - Math.max(l(u, 4), l(v, 6), l(u + v * 0.0, 8) * 0.4) * 0.35; };
  const skin = pbr(512, 1, panel, v => { const k = 150 + (v - 0.5) * 120; return [k * 0.93, k * 0.98, k * 1.04]; });
  const body = new THREE.MeshStandardMaterial({ ...skin, metalness: 0.35, roughness: 0.52, normalScale: new THREE.Vector2(0.25, 0.25), side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262a, metalness: 0.85, roughness: 0.38, side: THREE.DoubleSide });
  const right = [surface([0.9, -1.4, 4.6], [5.1, 3.1, 4.7], -0.05, 0.13, -0.02), surface([0.55, -4.6, -1.2], [1.05, -1.6, -1.2], 0.12, 0.05), surface([0.8, 5.1, 7.5], [2.9, 6.9, 8.0], -0.05, 0.08, -0.05)];
  const fin = surface([0, 3.7, 7.0], [2.5, 6.0, 7.5], 0, 0.08).rotateZ(Math.PI / 2 - 0.32).translate(0.72, 0.42, 0);
  const intake = loft([[-1.3, 0.38, 0.46, -0.28, 5], [0.6, 0.44, 0.5, -0.24, 4], [3.6, 0.5, 0.52, -0.08, 2.6], [6.9, 0.48, 0.48, 0, 2]]).translate(0.78, 0, 0);
  const all = mergeGeometries([
    loft([[-8.6, 0.02, 0.02, -0.12], [-8, 0.17, 0.15, -0.1], [-6.9, 0.42, 0.37, -0.05], [-5.4, 0.62, 0.56, 0.02], [-3.8, 0.74, 0.7, 0.08], [-1.5, 0.92, 0.66, 0.08, 2.4], [1.5, 1.0, 0.55, 0.08, 2.6], [4.5, 0.86, 0.45, 0.08, 2.4], [7.0, 0.3, 0.2, 0.06]]),
    ...right, ...right.map(mirror), fin, mirror(fin), intake, mirror(intake)]);
  const hull = new THREE.Mesh(all, body); hull.castShadow = hull.receiveShadow = true; jet.add(hull);
  jet.add(new THREE.Mesh(loft([[-6.1, 0.02, 0.02, 0.42], [-5.5, 0.3, 0.33, 0.5], [-4.6, 0.42, 0.52, 0.58], [-3.6, 0.4, 0.46, 0.6], [-2.3, 0.14, 0.12, 0.62]]), new THREE.MeshPhysicalMaterial({ color: 0x1b2226, metalness: 0.1, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.8 })));
  const flames = [];
  for (const x of [-0.78, 0.78]) {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.47, 0.95, 24, 1, true).rotateX(Math.PI / 2), dark); n.rotation.y = Math.PI; n.position.set(x, 0, 7.3); jet.add(n);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.7, 0.5) })); mouth.position.set(x, 0, 7.1); jet.add(mouth);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.03, 1, 20, 12, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, p: { value: 0.5 } }, vertexShader: 'varying float z;varying vec3 n,v;void main(){z=position.z;n=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(position,1.);v=normalize(-q.xyz);gl_Position=projectionMatrix*q;}', fragmentShader: 'varying float z;varying vec3 n,v;uniform float t,p;void main(){float d=.65+.35*sin(z*26.-t*30.);float a=pow(1.-z,1.8)*pow(abs(dot(n,v)),1.4)*d;gl_FragColor=vec4(mix(vec3(.35,.55,2.6),vec3(4.,1.6,.6),pow(1.-z,3.))*a*(.5+p*1.4),a);}' }));
    f.position.set(x, 0, 7.72); jet.add(f); flames.push(f, mouth);
  }
  jet.userData = { flames, body, tips: [new THREE.Vector3(-5.1, -0.15, 4.7), new THREE.Vector3(5.1, -0.15, 4.7)] };
  return jet;
}

export class Trail {
  constructor(n = 60) {
    this.n = n; this.pts = []; const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 6); this.alp = new Float32Array(n * 2); const idx = []; for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('alp', new THREE.BufferAttribute(this.alp, 1)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float alp;varying float a;void main(){a=alp;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(vec3(.95),a);}' })); this.mesh.frustumCulled = false;
  }
  push(p, strength, cam) {
    this.pts.unshift([p.clone(), strength]); if (this.pts.length > this.n) this.pts.pop();
    const d = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const [a, k] = this.pts[Math.min(i, this.pts.length - 1)], b = this.pts[Math.min(i + 1, this.pts.length - 1)][0], f = i / this.n;
      s.crossVectors(d.subVectors(a, b), cam.position.clone().sub(a)).normalize().multiplyScalar(0.06 + f * 0.5);
      this.pos.set([a.x + s.x, a.y + s.y, a.z + s.z, a.x - s.x, a.y - s.y, a.z - s.z], i * 6); this.alp[i * 2] = this.alp[i * 2 + 1] = k * (1 - f) * 0.55;
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.alp.needsUpdate = true;
  }
  clear() { this.pts = []; this.alp.fill(0); this.mesh.geometry.attributes.alp.needsUpdate = true; }
}
