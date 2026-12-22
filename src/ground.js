// Streets, sidewalks, lots and lawns up close: photo-scanned surfaces that fade into the aerial photo with distance.
import * as THREE from '../vendor/three.module.min.js';
import { CHUNK, rng } from './map.js';
import { SKY, SKYGLSL } from './sky.js';
const blank = new THREE.DataTexture(new Uint8Array([186, 186, 186, 255]), 1, 1); blank.needsUpdate = true;
const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); flat.needsUpdate = true;
export const G = { gAsp: { value: blank }, gCrk: { value: blank }, gCon: { value: blank }, gGra: { value: blank }, gAspN: { value: flat }, gConN: { value: flat }, gGraN: { value: flat } };
export async function initGround() {
  await Promise.all(Object.entries({ gAsp: 'asphalt', gCrk: 'cracks', gCon: 'sidewalk', gGra: 'grass', gAspN: 'asphalt_n', gConN: 'sidewalk_n', gGraN: 'grass_n' }).map(async ([k, n]) => { const t = await new THREE.TextureLoader().loadAsync(`assets/tex/${n}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (!n.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace; G[k].value = t; }));
}
export const GLSL = `
  uniform sampler2D gAsp,gCrk,gCon,gGra,gAspN,gConN,gGraN;
  // two scales of the same photo, so the repeat never lines up
  vec3 two(sampler2D t, vec2 p, float s){ return texture2D(t,p/s).rgb*mix(1.,texture2D(t,p.yx/(s*4.7)+.37).g*2.,.6)*2.; }
  vec3 asphaltAt(vec2 p, float n){ vec3 a=two(gAsp,p,3.6); float c=texture2D(gCrk,p.yx/7.3).g*2.; return a*mix(1.,min(1.,c*1.08),smoothstep(.47,.6,n)); }
  float wetK(vec2 p, vec3 V, float base){ float pud=smoothstep(.47,.6,texture2D(uNoise,p*.019+.13).r*.7+texture2D(uNoise,p*.071).r*.3); float fr=.03+.97*pow(1.-clamp(-V.y,0.,1.),4.); return kWet*clamp(fr*mix(base,1.25,pud)+pud*.05,0.,.93); }
  vec3 bend(vec2 n, float k){ return normalize(vec3(n.x*k,1.,n.y*k)); }`;
// kind: road, walk, lot, deck
export function surfaceMat(kind, noise) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: kind === 'deck' });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, SKY, { uNoise: { value: noise } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW,vN; varying vec2 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=position; vN=normal; vC=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW,vN; varying vec2 vC; uniform sampler2D uNoise; ${SKYGLSL} ${GLSL} vec2 gN; float gUp;`).replace('#include <color_fragment>', `
      gUp=step(.5,vN.y); vec2 p=gUp>.5?vW.xz:vec2(vW.x+vW.z,vW.y); float n2=texture2D(uNoise,p*.013).r, n3=texture2D(uNoise,p*.047+.3).r;
      ${kind === 'walk' ? `
      vec3 t=two(gCon,p,2.1); gN=texture2D(gConN,p/2.1).rg*2.-1.; vec2 j=vec2(vC.x,fract(vC.y/1.55)*1.55), fw=fwidth(vC)*.7+.006;
      float seam=1.-smoothstep(.008,.012+fw.y,min(j.y,1.55-j.y)); seam*=step(-50.,vC.x); float slab=fract(sin(floor(vC.y/1.55)*12.7+floor(vW.x/60.)*3.1)*4375.5);
      t*=mix(1.,.9+.2*slab,step(-50.,vC.x)); t*=1.-.55*seam; t*=1.-.32*smoothstep(.5,.62,n3)*smoothstep(.45,.6,n2);` : `
      vec3 t=asphaltAt(p,n3); gN=texture2D(gAspN,p/3.6).rg*2.-1.; t*=1.+(n2-.5)*.8; vec2 pc=floor(p/vec2(23.,17.)), pf=fract(p/vec2(23.,17.))*vec2(23.,17.); float ph1=fract(sin(dot(pc,vec2(12.98,78.23)))*43758.5); vec2 pa=vec2(3.+ph1*9.,2.+fract(ph1*7.)*8.), ps=vec2(1.2+fract(ph1*13.)*3.,1.+fract(ph1*29.)*2.2); float pin=step(ph1,.3)*step(pa.x,pf.x)*step(pf.x,pa.x+ps.x)*step(pa.y,pf.y)*step(pf.y,pa.y+ps.y); t*=1.-.26*pin;
      ${kind === 'lot' ? 't*=1.-.35*smoothstep(.56,.66,texture2D(uNoise,p*.09).r);' : `float lx=fract(vC.x), has=step(-50.,vC.x); t*=1.-has*(.2*exp(-pow((lx-.5)/.085,2.))*(.6+n3)); t*=1.+has*.1*(exp(-pow((lx-.26)/.08,2.))+exp(-pow((lx-.74)/.08,2.)));`}
      if(gUp<.5) { t=two(gCon,p,2.1); t*=1.-.3*smoothstep(.5,.62,texture2D(uNoise,p*vec2(.06,.008)).r); }`}
      diffuseColor.rgb=vColor*t*mix(1.,.52,kWet*gUp);`).replace('#include <opaque_fragment>', `vec3 wv=normalize(vW-cameraPosition); float wk=wetK(vW.xz,wv,${kind === 'walk' ? '.32' : '.62'})*gUp; outgoingLight=mix(outgoingLight,skyAt(normalize(reflect(wv,vec3(0.,1.,0.))+vec3(gN.x,0.,gN.y)*.05),3.)*.9,wk);\n#include <opaque_fragment>\n gl_FragColor.a=1.-wk;`).replace('#include <normal_fragment_maps>', `if(gUp>.5) normal=normalize((viewMatrix*vec4(bend(gN,${kind === 'walk' ? '.8' : '1.1'}),0.)).xyz);`);
  }; m.customProgramCacheKey = () => 'surf' + kind; return m;
}

// Grass blades standing on the lawn around the player.
const CELL = 5, R = 5, PER = 210;
export class Lawn {
  constructor(map, world, scene) {
    this.map = map; this.world = world; this.cells = new Map(); this.key = '';
    const p = [], c = [], n = [], r = rng(9); for (let i = 0; i < 15; i++) { const a = r() * 6.28, d = r() * .17, x = Math.cos(a * 3) * d, z = Math.sin(a * 3) * d, h = .045 + r() * .075, w = .006 + r() * .007, lx = (r() - .5) * .09, lz = (r() - .5) * .09, dx = Math.cos(a) * w, dz = Math.sin(a) * w; p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lx, h, z + lz); const t = .8 + r() * .5; c.push(.42, .46, .3, .42, .46, .3, 1.05 * t, 1.1 * t, .72 * t); for (let k = 0; k < 3; k++) n.push(0, 1, 0); }
    const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), PER * (2 * R + 1) ** 2); this.mesh.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);'); };
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.mesh.count * 3), 3); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 9; scene.add(this.mesh); this.d = new THREE.Object3D(); this.col = new THREE.Color();
  }
  cell(i, j) {
    const k = i * 65536 + j; let v = this.cells.get(k); if (v) return v; const x0 = i * CELL, z0 = j * CELL, ch = this.world.chunks.get(Math.floor(x0 / CHUNK) * 4096 + Math.floor(z0 / CHUNK)), veg = ch && ch.userData.veg; if (!veg) return null;
    const segs = []; this.map.segs.near(x0 + CELL / 2, z0 + CELL / 2, 34, (s) => segs.push(s)); const drives = (ch.userData.drives || []).filter((q) => Math.abs(q[0] - x0) < 40 && Math.abs(q[1] - z0) < 40), r = rng(i * 7919 + j * 104729), m = [], c = [];
    for (let q = 0; q < PER; q++) {
      const x = x0 + r() * CELL, z = z0 + r() * CELL, a = Math.floor((x / CHUNK - Math.floor(x / CHUNK)) * 256), b = Math.floor((z / CHUNK - Math.floor(z / CHUNK)) * 256), o = (b * 256 + a) * 3; if (!veg[o + 1] || this.map.at(x, z) & 1) continue; let ok = true;
      for (const s of segs) { const t = (x - s.ax) * s.dx + (z - s.az) * s.dz; if (t < -s.hw || t > s.len + s.hw) continue; const w = Math.abs((x - s.ax) * -s.dz + (z - s.az) * s.dx), e = s.r.c === 6 ? (s.r.w === 4.8 ? 8.5 : s.hw + .1) : s.r.c >= 2 && s.r.c <= 5 ? s.hw + 2.2 : s.hw + .2; if (w < e) { ok = false; break; } }
      if (ok) for (const [ex, ez, nx, nz, l0, l1] of drives) { const u = (x - ex) * nx + (z - ez) * nz, w = Math.abs((x - ex) * -nz + (z - ez) * nx); if (u > l0 && u < l1 && w < 2.7) { ok = false; break; } } if (!ok) continue;
      const dip = this.map.dip(x, z); if (dip < -1.05) continue; this.d.position.set(x, dip, z); this.d.rotation.y = r() * 6.28; this.d.scale.set(1, .7 + r() * .9, 1); this.d.updateMatrix(); m.push(...this.d.matrix.elements); const l = .75 + r() * .5; this.col.setRGB(veg[o] / 255, veg[o + 1] / 255, veg[o + 2] / 255, THREE.SRGBColorSpace); c.push(this.col.r * l, this.col.g * l, this.col.b * l);
    }
    this.cells.set(k, (v = { m, c })); if (this.cells.size > 700) this.cells.delete(this.cells.keys().next().value); return v;
  }
  reset(ci, cj) { for (const k of this.cells.keys()) { const i = Math.round(k / 65536), j = k - i * 65536; if (Math.floor(i * CELL / CHUNK) === ci && Math.floor(j * CELL / CHUNK) === cj) this.cells.delete(k); } this.missing = true; }
  update(x, z, y) {
    this.mesh.visible = y < 12; if (!this.mesh.visible) return; const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), k = ci + ',' + cj; if (k === this.key && !this.missing) return; this.key = k; let n = 0, made = 0; this.missing = false; const M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { if (i * i + j * j > R * R + 1) continue; const has = this.cells.has((ci + i) * 65536 + cj + j); if (!has && made > 9) { this.missing = true; continue; } if (!has) made++; const v = this.cell(ci + i, cj + j); if (!v) { this.missing = true; continue; } M.set(v.m, n * 16); C.set(v.c, n * 3); n += v.c.length / 3; }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}
// Which parts of a chunk's photo are lawn, and what color: 256 x 256 rgb, black where nothing grows.
export function vegMask(cv, msk) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.filter = 'blur(1px)'; g.drawImage(cv, 0, 0, S, S); const p = g.getImageData(0, 0, S, S).data, o = new Uint8Array(S * S * 3);
  for (let i = 0; i < S * S; i++) { const r = p[i * 4], gr = p[i * 4 + 1], b = p[i * 4 + 2]; const mi = (((i >> 8) * 160 >> 8) * 160 + ((i & 255) * 160 >> 8)) * 4, pv = msk ? msk[mi] / 255 * .13 - msk[mi + 1] / 255 * .1 : 0; if (gr * 2 > (r + b) * (1.05 + pv) && r + gr + b > 75 && r + gr + b < 520) { const k = Math.max(1, 84 / gr); o[i * 3] = Math.min(150, r * k * .95); o[i * 3 + 1] = Math.min(165, gr * k); o[i * 3 + 2] = Math.min(110, b * k * .72); } } return o;
}
