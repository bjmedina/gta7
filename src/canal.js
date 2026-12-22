// Canals and lakes cut below street level. Each 512 m chunk that holds water gets a distance field (metres in from the rim);
// the shader walks the view ray down into it, so banks and water sit at their real depth under the flat-painted ground.
import * as THREE from '../vendor/three.module.min.js';
import { G, GLSL } from './ground.js';
import { SKY, SKYGLSL } from './sky.js';
export const LEVEL = -1.5, BANK = 2.3, SLOPE = 1.5 / 2.3, BED = 2.7, PAD = 32, RES = 1.5, NF = 384, SPAN = 576;
const INF = 1e9, f = new Float64Array(NF), v = new Int32Array(NF), z = new Float64Array(NF + 1);
function edt(g) { // exact squared distance to the nearest zero cell
  const line = (o, s) => { for (let q = 0; q < NF; q++) f[q] = g[o + q * s]; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < NF; q++) { let t; for (;;) { const r = v[k]; t = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); if (t > z[k] || k === 0) break; k--; } if (t <= z[k]) { v[k] = q; z[k + 1] = INF; } else { k++; v[k] = q; z[k] = t; z[k + 1] = INF; } } k = 0; for (let q = 0; q < NF; q++) { while (z[k + 1] < q) k++; g[o + q * s] = (q - v[k]) ** 2 + f[v[k]]; } };
  for (let i = 0; i < NF; i++) line(i, NF); for (let j = 0; j < NF; j++) line(j * NF, 1); return g;
}
const path = (g, p, close) => { g.beginPath(); for (let i = 0; i < p.length; i++) i ? g.lineTo(p[i][0], p[i][1]) : g.moveTo(p[i][0], p[i][1]); if (close) g.closePath(); };
// Returns null for a dry chunk, else { d: Float32Array, spans: bridges }.
export function waterField(map, ci, cj, CHUNK) {
  const x0 = ci * CHUNK - PAD, z0 = cj * CHUNK - PAD, cx = (ci + .5) * CHUNK, cz = (cj + .5) * CHUNK, polys = [], seas = [], sand = [], lines = new Set(), R = CHUNK / 2 + PAD - 1; map.vec.near(cx, cz, R, (q) => { if (q.t === 'water') polys.push(q.o); else if (q.t === 'sea') { polys.push(q.o); seas.push(q.o); } else if (q.t === 'land' && q.o.k === 5) sand.push(q.o.p); else if (q.t === 'canal') lines.add(q.o.src); }); if (!polys.length && !lines.size) return null;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = NF; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, NF, NF); g.setTransform(1 / RES, 0, 0, 1 / RES, -x0 / RES, -z0 / RES); g.lineJoin = 'round'; return g; };
  const draw = (g, grow) => { g.fillStyle = g.strokeStyle = '#fff'; for (const w of polys) { path(g, w, 1); g.fill(); if (grow) { g.lineWidth = grow * 2; g.stroke(); } } for (const c of lines) { g.lineCap = 'butt'; g.lineWidth = c.w + grow * 2; path(g, c.p); g.stroke(); } };
  const raw = mk(); draw(raw, 0); const px = raw.getImageData(0, 0, NF, NF).data; let any = false, all = true; for (let i = 0; i < px.length; i += 4) if (px[i] > 127) any = true; else all = false; if (!any) return null; const shore = seas.length ? shoreMask(mk, seas, sand) : null; const wet = (x, z) => { const i = Math.floor((x - x0) / RES), j = Math.floor((z - z0) / RES); return i >= 0 && j >= 0 && i < NF && j < NF && px[(j * NF + i) * 4] > 127; };
  const g = mk(), spans = []; draw(g, BANK); if (shore && sand.length) { g.save(); g.beginPath(); for (const p of sand) { p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); } g.clip(); g.strokeStyle = '#fff'; g.lineWidth = BEACH * 2; for (const w of seas) { path(g, w, 1); g.stroke(); } g.restore(); } g.strokeStyle = g.fillStyle = '#000'; g.lineCap = 'butt';
  const roads = new Set(); map.segs.near(cx, cz, R, (s) => roads.add(s.r)); const strips = [...roads].map((r) => ({ p: r.p, h: r.h, w: r.w, c: r.c, br: r.br, r })).concat(map.rail.map((p) => ({ p, h: null, w: 4.4, c: 6 })));
  for (const r of strips) { // a road over the water is a bridge; a road beside it pushes the bank back
    if (r.w > 17 && r.c === 6) continue; const half = r.w / 2 + (r.c >= 2 && r.c <= 5 ? 2.5 : .5), pts = []; let far = 0;
    for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Math.max(a[0], b[0]) < x0 - 80 || Math.min(a[0], b[0]) > x0 + SPAN + 80 || Math.max(a[1], b[1]) < z0 - 80 || Math.min(a[1], b[1]) > z0 + SPAN + 80) { if (pts.length && pts[pts.length - 1]) pts.push(null); far += L; continue; } const n = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k <= n; k++) { const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; pts.push([x, z, r.h ? r.h[i] + (r.h[i + 1] - r.h[i]) * t : 0, wet(x, z), far + L * t]); } far += L; }
    let run = []; const end = () => { if (run.length > 1) { const w = run[0][3], L = run[run.length - 1][4] - run[0][4]; if (w && r.br) { let q = null; run.forEach((v, i) => { if (v[2] >= .5) { q = null; return; } if (!q) { q = v; return; } if (v[4] - q[4] > 30 || i === run.length - 1 || run[i + 1][2] >= .5) { spans.push({ a: q, b: v, half, w: r.w, c: r.c, L: v[4] - q[4], sea: true, first: q === run[0], last: i === run.length - 1 }); q = v; } }); } else if (w && L < 85) { if (run[0][2] < .5) spans.push({ a: run[0], b: run[run.length - 1], half, w: r.w, c: r.c, L }); } else if (run.some((q) => q[2] < 3.2)) { g.lineWidth = half * 2; path(g, run.filter((q) => q[2] < 3.2)); g.stroke(); } } run = []; };
    for (const q of pts) { if (!q) { end(); continue; } if (run.length && run[run.length - 1][3] !== q[3]) { const last = run[run.length - 1]; end(); if (!q[3]) run.push([last[0], last[1], last[2], q[3], last[4]]); } run.push(q); } end();
  }
  map.blds.near(cx, cz, R, (b) => { path(g, b.p, 1); g.fill(); g.lineWidth = 1.6; g.stroke(); });
  const m = g.getImageData(0, 0, NF, NF).data, inn = new Float32Array(NF * NF), out = new Float32Array(NF * NF); for (let i = 0; i < NF * NF; i++) { const on = m[i * 4] > 127; inn[i] = on ? 1e6 : 0; out[i] = on ? 0 : 1e6; } edt(inn); edt(out); const d = new Float32Array(NF * NF), t = new Float32Array(NF * NF); let wide = 0;
  for (let i = 0; i < NF * NF; i++) { let v = Math.max(-8, Math.min(30, (Math.sqrt(inn[i]) - Math.sqrt(out[i])) * RES)); if (shore && v > 0) { const k = shore[i * 4] / 255; if (k > 0) v += ((v < BEACH ? v * BANK / BEACH : BANK + (v - BEACH) * .13) - v) * k; } d[i] = v; wide = Math.max(wide, d[i]); } if (wide < 1) return null;
  for (let pass = 0; pass < 2; pass++) { for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) { const o = j * NF + i; t[o] = (d[o - (i ? 1 : 0)] + d[o] * 2 + d[o + (i < NF - 1 ? 1 : 0)]) / 4; } for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) { const o = j * NF + i; d[o] = (t[o - (j ? NF : 0)] + t[o] * 2 + t[o + (j < NF - 1 ? NF : 0)]) / 4; } }
  return { d, x0, z0, spans, shore };
}
// Red: sandy beach (reaching out into the shallows). Green: open sea rather than a canal or lake.
const BEACH = 17;
function shoreMask(mk, seas, sand) {
  const g = mk(); g.globalCompositeOperation = 'lighter'; g.fillStyle = g.strokeStyle = '#0f0'; for (const w of seas) { path(g, w, 1); g.lineWidth = 9; g.fill(); g.stroke(); } g.fillStyle = g.strokeStyle = '#f00'; for (const p of sand) { path(g, p, 1); g.lineWidth = 70; g.fill(); g.stroke(); }
  const h = mk(); h.setTransform(1, 0, 0, 1, 0, 0); h.filter = 'blur(5px)'; h.drawImage(g.canvas, 0, 0); return h.getImageData(0, 0, NF, NF).data;
}
export function sample(F, x, z) { const u = (x - F.x0) / RES - .5, w = (z - F.z0) / RES - .5, i = Math.max(0, Math.min(NF - 2, Math.floor(u))), j = Math.max(0, Math.min(NF - 2, Math.floor(w))), s = Math.max(0, Math.min(1, u - i)), t = Math.max(0, Math.min(1, w - j)), o = j * NF + i, d = F.d; return (d[o] * (1 - s) + d[o + 1] * s) * (1 - t) + (d[o + NF] * (1 - s) + d[o + NF + 1] * s) * t; }
export const bankAt = (d) => (d > 0 ? -Math.min(BED, d * SLOPE) : 0);

const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true;
export const PZ = { value: new THREE.Vector2(-1, -.8) };
export function canalMesh(F, ci, cj, CHUNK, noise, U) {
  const X = ci * CHUNK, Z = cj * CHUNK, S = 16, p = [], ix = []; for (let i = 0; i < CHUNK / S; i++) for (let j = 0; j < CHUNK / S; j++) { let hit = false; for (let a = 0; a <= 8 && !hit; a++) for (let b = 0; b <= 8 && !hit; b++) if (sample(F, X + (i + a / 8) * S, Z + (j + b / 8) * S) > -.6) hit = true; if (!hit) continue; const o = p.length / 3, x = X + i * S, z = Z + j * S; p.push(x, 0, z, x + S, 0, z, x + S, 0, z + S, x, 0, z + S); ix.push(o, o + 2, o + 1, o, o + 3, o + 2); } if (!ix.length) return null;
  const h = new Uint16Array(NF * NF); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(F.d[i]); const tex = new THREE.DataTexture(h, NF, NF, THREE.RedFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; const sh = F.shore ? new THREE.DataTexture(new Uint8Array(F.shore.buffer, F.shore.byteOffset, F.shore.length), NF, NF) : none; if (F.shore) { sh.minFilter = sh.magFilter = THREE.LinearFilter; sh.needsUpdate = true; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(ix);
  const m = new THREE.MeshLambertMaterial({ stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, SKY, { uF: { value: tex }, uShore: { value: sh }, uOrg: { value: new THREE.Vector2(F.x0, F.z0) }, uNoise: { value: noise }, uTime: U.time, uPz: PZ });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D uF,uNoise,uShore; uniform vec2 uOrg,uPz; uniform float uTime; ${SKYGLSL} ${GLSL}
      float fld(vec2 p){ return texture2D(uF,(p-uOrg)/${SPAN}.).r; } float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } vec3 hit,cV; float hd,wtr,opnS; vec3 cN;`)
      .replace('#include <color_fragment>', `
        hd=fld(vW.xz); if(hd<=0.) discard; cV=normalize(vW-cameraPosition); cV.y=min(cV.y,-.004); hit=vW; wtr=0.; float hz=length(cV.xz);
        for(int i=0;i<18;i++){ float dep=-hit.y, gap=hd*${SLOPE.toFixed(4)}-dep; if(gap<.015) break; float t=max(gap/(-cV.y+${SLOPE.toFixed(4)}*hz),.03), tw=(${(-LEVEL).toFixed(2)}-dep)/(-cV.y); if(tw<=t){ hit+=cV*tw; hd=fld(hit.xz); wtr=1.; break; } hit+=cV*t; hd=fld(hit.xz); }
        vec2 e=vec2(.9,0.), gd=vec2(fld(hit.xz+e.xy)-fld(hit.xz-e.xy),fld(hit.xz+e.yx)-fld(hit.xz-e.yx))/1.8; float n1=texture2D(uNoise,hit.xz*.05).r,n2=texture2D(uNoise,hit.xz*.21+.4).r,n3=texture2D(uNoise,hit.xz*.011).r, dep=-hit.y;
        vec3 gt=two(gGra,hit.xz,1.7); vec3 bank=mix(vec3(.105,.135,.043),vec3(.15,.145,.062),smoothstep(.42,.6,n1))*gt; // grass, sandier where it is worn
        float rock=smoothstep(.52,.6,n2+n1*.25-.12)*smoothstep(.55,1.15,dep); bank=mix(bank,vec3(.36,.335,.275)*two(gCon,hit.xz,1.1),rock*.8); bank*=mix(1.,.36,smoothstep(1.02,1.42,dep+(n2-.5)*.5)); // limestone, then the wet line
        float lip=step(hd,.34)*step(.55,sin(hit.x*.019+1.3)+sin(hit.z*.023)+.5*sin((hit.x+hit.z)*.011))*(1.-wtr); vec2 shr=texture2D(uShore,(hit.xz-uOrg)/${SPAN}.).rg; float snd=smoothstep(.25,.7,shr.r), opn=smoothstep(.2,.6,shr.g); opnS=opn; lip*=1.-opn; bank=mix(bank,vec3(.42,.405,.37)*two(gCon,hit.xz,2.1),lip); // concrete cap along some stretches
        bank=mix(bank,vec3(.40,.385,.35)*two(gCon,hit.xz,1.6)*mix(1.,.42,smoothstep(.95,1.35,dep+(n2-.5)*.4)),opn*(1.-snd)); bank=mix(bank,vec3(.66,.585,.45)*(.86+.28*n2)*mix(1.,.6,smoothstep(1.05,1.42,dep+(n1-.5)*.22)),snd); // seawalls, beaches
        vec3 deep=mix(vec3(.010,.020,.013),vec3(.022,.034,.014),smoothstep(.45,.62,n3)); float shal=1.-smoothstep(0.,.85,hd*${SLOPE.toFixed(4)}-${(-LEVEL).toFixed(2)}); deep=mix(deep,vec3(.05,.055,.028),shal*.7); { float dp=max(0.,hd*${SLOPE.toFixed(4)}-${(-LEVEL).toFixed(2)}), fo=mix(8.,1.15,snd); vec3 bay=mix(vec3(.20,.36,.31),vec3(.020,.20,.21),smoothstep(0.,fo,dp+(n3-.5)*fo*.5)); bay=mix(bay,vec3(.010,.105,.135),smoothstep(fo*.7,17.,dp)*(1.-snd*.6)); bay*=.8+.4*n3; float edge=.055+.045*sin(uTime*.7+n3*17.+n1*5.), foam=snd*wtr*(smoothstep(edge+.05,edge,dp)*.85+smoothstep(.035,.0,abs(dp-.30-.09*sin(uTime*.55+n3*21.)))*smoothstep(.42,.62,n2)*.7); deep=mix(deep,mix(bay,vec3(.72,.76,.74),clamp(foam,0.,1.)),opn); }
        vec2 lc=hit.xz*1.9, li=floor(lc), lf=fract(lc)-.5-(vec2(h2(li),h2(li+7.))-.5)*.45; float pad=(1.-opn)*wtr*step(length(lf),.2+.14*h2(li+3.))*step(.55,n1+n2*.12)*step(.35,h2(li+11.))*(1.-smoothstep(3.4,5.5,hd)); pad*=1.-step(abs(atan(lf.y,lf.x)-h2(li+5.)*3.),.22);
        deep=mix(deep,vec3(.075,.135,.035)*(.7+.6*h2(li+2.)),pad); cN=mix(normalize(vec3(gd.x*${SLOPE.toFixed(4)},1.,gd.y*${SLOPE.toFixed(4)})),vec3(0.,1.,0.),wtr); wtr*=1.-pad*.92; diffuseColor.rgb=mix(bank,deep,step(.02,wtr));`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(cN,0.)).xyz);')
      .replace('#include <opaque_fragment>', `
        vec2 w1=texture2D(uNoise,hit.xz*.024+uTime*vec2(.006,.003),1.2).rg-.5, w2=texture2D(uNoise,hit.zx*.083-uTime*vec2(.009,.004),1.).rg-.5; vec3 wn=normalize(vec3((w1.x*.6+w2.x*.4)*(.11+.2*opnS),1.,(w1.y*.6-w2.y*.4)*(.11+.2*opnS))); vec3 rv=reflect(cV,wn); rv.y=abs(rv.y); float fr=wtr*(.035+.965*pow(1.-clamp(-dot(cV,wn),0.,1.),4.2)); fr=min(fr,.9);
        outgoingLight=mix(outgoingLight,skyAt(rv,1.6)*vec3(.66,.72,.7),fr*.92);\n#include <opaque_fragment>\n gl_FragColor.a=1.-min(fr*1.05,.88); vec4 vp=viewMatrix*vec4(hit,1.); gl_FragDepth=clamp((uPz.x*vp.z+uPz.y)/(-vp.z)*.5+.5,0.,1.);`);
  }; m.customProgramCacheKey = () => 'canal'; const o = new THREE.Mesh(g, m); o.renderOrder = 3; o.receiveShadow = true; o.matrixAutoUpdate = false; o.userData.free = () => { tex.dispose(); if (sh !== none) sh.dispose(); m.dispose(); }; return o;
}
// Anything floating or sinking has to draw after the ground does.
export const below = (group, y) => { const o = y < -.08 ? 1 : 0; if (group.renderOrder !== o) group.traverse((q) => { if (q.isGroup) q.renderOrder = o; }); };
