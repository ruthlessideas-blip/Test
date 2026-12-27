import * as THREE from 'three';
import { height, noise, SIZE } from './terrain.js';
// Per-pixel detail for land and sea. The mesh is about 24 m between points, so everything finer is painted here.

/** Tileable fractal noise: height in red, its slope in green and blue. */
export function noiseTexture(size = 512) {
  const h = new Float32Array(size * size), wrap = (u, v, f) => { const n = (a, b) => noise(a * f + 17.3, b * f + 4.1); return n(u, v) * (1 - u) * (1 - v) + n(u - 1, v) * u * (1 - v) + n(u, v - 1) * (1 - u) * v + n(u - 1, v - 1) * u * v; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size, v = y / size; h[y * size + x] = wrap(u, v, 5) * 0.55 + wrap(u, v, 11) * 0.38 + wrap(u, v, 23) * 0.27 + wrap(u, v, 47) * 0.2 + wrap(u, v, 97) * 0.13; }
  const d = new Uint8Array(size * size * 4), at = (x, y) => h[((y + size) % size) * size + (x + size) % size], b = x => Math.max(0, Math.min(255, Math.round(x)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) d.set([b(at(x, y) * 160 + 128), b((at(x + 1, y) - at(x - 1, y)) * 900 + 128), b((at(x, y + 1) - at(x, y - 1)) * 900 + 128), 255], (y * size + x) * 4);
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
/** Where forest grows, 0 to 1. Used for the trees and for the ground under them. */
export const forest = (x, z) => THREE.MathUtils.smoothstep(noise((x + 240 * noise(x / 610, z / 610)) / 900, (z + 240 * noise(x / 610 + 9, z / 610)) / 900) + 0.4 * noise(x / 230 + 0.5, z / 270 + 8), -0.12, 0.2);

const HEAD = '#include <common>\nvarying vec3 vW;varying vec3 vWN;';
const VERT = '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vWN=normalize(mat3(modelMatrix)*normal);';
const TURN = `uniform sampler2D nz;varying vec3 vW;varying vec3 vWN;
vec3 N3(vec2 p){return texture2D(nz,p).rgb-.502;}
float dist0;`;

export function landMaterial(nz) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  m.onBeforeCompile = s => {
    s.uniforms.nz = { value: nz }; s.vertexShader = s.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + TURN + '\nvec3 bump;float wet;float isSnow;')
      .replace('#include <color_fragment>', `
        // vColor.r is forest cover, painted per point. Everything else is decided per pixel.
        vec3 wn=normalize(vWN);float up=wn.y;dist0=length(vW-cameraPosition);float near1=exp(-dist0/900.),near2=exp(-dist0/3800.);
        vec3 a=N3(vW.xz/1900.),b=N3(vW.zx/430.),c=N3(vW.xz/96.),d=N3(vW.zx/19.);
        // Steep faces are sampled from the side so rock does not smear downhill.
        vec3 w=pow(abs(wn),vec3(4.));w/=w.x+w.y+w.z;
        vec3 r1=N3(vW.zy/vec2(330.,250.))*w.x+N3(vW.xy/vec2(330.,250.))*w.z+N3(vW.xz/330.)*w.y;
        vec2 wob=a.gb*60.;vec3 r2=N3((vW.zy+wob)/vec2(121.,83.))*w.x+N3((vW.xy+wob)/vec2(121.,83.))*w.z+N3((vW.xz+wob)/97.)*w.y;
        vec3 r3=N3(vW.zy/vec2(1130.,1490.))*w.x+N3(vW.xy/vec2(1130.,1490.))*w.z+a*w.y;
        float gully=abs(r1.r)*2.;float strata=sin(vW.y*.052+r3.r*22.+r1.r*5.)*.5+.5;
        float steep=1.-up;float rock=smoothstep(.13,.27,steep+b.r*.16+r1.r*.12);rock=max(rock,smoothstep(430.,650.,vW.y+b.r*260.)*.85);
        float sn=smoothstep(610.,760.,vW.y+a.r*180.+b.r*190.)*(1.-smoothstep(.2,.42,steep+r1.r*.32+r2.r*.18));
        float beach=1.-smoothstep(5.,17.,vW.y+b.r*16.);
        vec3 meadow=mix(vec3(.105,.135,.042),vec3(.235,.205,.085),smoothstep(-.22,.3,a.r+b.r*.6));
        meadow*=1.+c.r*.9*near2+d.r*1.3*near1;
        vec3 wood=vec3(.022,.042,.018)*(1.+c.r*1.6);
        vec3 stone=mix(vec3(.15,.135,.12),vec3(.31,.285,.25),strata*.3+r3.r*1.5+r1.r*.6+.35)*(1.+r2.r*.75*near2)*(.66+.34*smoothstep(0.,.22,gully));stone*=mix(vec3(1.),vec3(1.08,.96,.84),smoothstep(-.1,.3,r3.r));
        vec3 sand=vec3(.42,.35,.235)*(1.+c.r*.4*near2);sand*=mix(.5,1.,smoothstep(.6,5.,vW.y));
        vec3 g=mix(meadow,wood,smoothstep(.25,.7,vColor.r+b.r*.7));g=mix(g,sand,beach);g=mix(g,stone,rock);g=mix(g,vec3(.83,.87,.93),sn);
        diffuseColor.rgb=g;isSnow=sn;
        vec2 bb=b.gb*.32+c.gb*.5*near2+d.gb*.6*near1;
        vec3 rb=vec3(r3.g*1.3+r1.g+r2.g*.55*near2,r1.b*.5+r2.b*.45*near2,r3.b*1.3+r1.b-r2.g*.35*near2);
        bump=mix(vec3(bb.x,0.,bb.y),rb*1.7,rock)*mix(1.,.35,sn);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(1.,.62,isSnow);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(normalize(wn-bump),0.)).xyz);');
  };
  return m;
}

/** Low-resolution map of the sea floor, so the water knows where the shore is. */
export function depthTexture(size = 512) {
  const d = new Uint8Array(size * size * 4); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const v = Math.max(0, Math.min(255, 128 + height((x + 0.5) / size * SIZE - SIZE / 2, (y + 0.5) / size * SIZE - SIZE / 2) * 1.8)); d.set([v, v, v, 255], (y * size + x) * 4); }
  const t = new THREE.DataTexture(d, size, size); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export function seaMaterial(nz) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, envMapIntensity: 1 }); m.userData.t = { value: 0 };
  m.onBeforeCompile = s => {
    s.uniforms.nz = { value: nz }; s.uniforms.dm = { value: depthTexture() }; s.uniforms.t = m.userData.t; s.vertexShader = s.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + TURN + '\nuniform sampler2D dm;uniform float t;vec3 wv;float foam;')
      .replace('#include <color_fragment>', `
        dist0=length(vW-cameraPosition);float n1=exp(-dist0/700.),n2=exp(-dist0/3000.),n3=exp(-dist0/9000.);
        vec3 a=N3(vW.xz/820.+t*vec2(.006,.004)),b=N3(vW.zx/210.-t*vec2(.013,.008)),c=N3(vW.xz/47.+t*vec2(.03,-.022)),d=N3(vW.zx/13.-t*vec2(.05,.06));
        vec2 uv=vW.xz/${SIZE.toFixed(1)}+.5;float in0=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
        float deep=mix(70.,(.502-texture2D(dm,uv).r)*141.,in0)+b.r*3.;
        vec3 col=mix(vec3(.05,.155,.15),vec3(.012,.045,.062),smoothstep(0.,16.,deep));col=mix(col,vec3(.006,.022,.04),smoothstep(14.,55.,deep));col*=1.+a.r*.7;
        float lap=sin(deep*2.4-t*.9+b.r*9.)*.5+.5;foam=(1.-smoothstep(.4,3.4,deep))*smoothstep(.3,.75,lap*.6+c.r*1.1+.28)*(.35+.65*n2);
        foam+=smoothstep(.27,.38,b.r*.7+c.r*.75)*.3*n2*(1.-n1*.4);foam=clamp(foam,0.,1.);
        diffuseColor.rgb=mix(col,vec3(.72,.77,.79),foam);wv=vec3(a.g*.10*n3+b.g*.2*n2+c.g*.26*n2+d.g*.28*n1,0.,a.b*.10*n3+b.b*.2*n2+c.b*.26*n2+d.b*.28*n1);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.34,.13,n2),.9,foam);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(normalize(vec3(0.,1.,0.)-wv),0.)).xyz);')
      // Far water shows many wave faces at once, so it mirrors less of the bright horizon than a flat sheet would.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=mix(.3,.6,n1);');
  };
  return m;
}
