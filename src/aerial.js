// Real aerial photos (USGS, public domain) for each 512 m chunk: a quick coarse one first, then a sharp one close by.
import * as THREE from '../vendor/three.module.min.js';
import { CHUNK } from './map.js';
import { G, GLSL } from './ground.js';
import { SKY, SKYGLSL } from './sky.js';
const LAT0 = (25.803 + 25.978) / 2, LON0 = (-80.39 - 80.185) / 2, KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KY = 110774, Z = 16, N = 2 ** Z;
const TILE = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/', NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage';
const mx = (lon) => (lon + 180) / 360 * N, my = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N;
let local = new Set(), mosaic = new Set(), sheets = new Map(), remote = true, remoteOk = 0, remoteBad = 0, cache = null, coarse = 0, sharp = 0, failed = 0;
export async function initAerial() { try { const r = await fetch('data/pack/index.json'); if (r.ok) { const x = await r.json(); local = new Set(x.s); mosaic = new Set(x.c); } } catch { /* none saved */ } try { cache = await caches.open('gtg-aerial-1'); } catch { /* no cache here */ } }
// Bundled photos come several chunks to a picture. The last few downloads are kept, and each chunk is cut out of its own.
async function cut(name, px, n, i, j) { const I = Math.floor(i / n), J = Math.floor(j / n), k = `${name}_${I}_${J}`; let p = sheets.get(k); if (p) sheets.delete(k); else { p = fetch(`data/pack/${k}.jpg`).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }); p.catch(() => sheets.delete(k)); } sheets.set(k, p); if (sheets.size > 24) sheets.delete(sheets.keys().next().value); return createImageBitmap(await p, (i - I * n) * px, (j - J * n) * px, px, px); }
async function image(url, keep) { let r = keep && cache ? await cache.match(url) : null; if (!r) { r = await fetch(url, { signal: AbortSignal.timeout(70000) }); if (!r.ok) throw new Error(r.status); if (keep && cache) cache.put(url, r.clone()).catch(() => {}); } return createImageBitmap(await r.blob()); }
function show(u, cv) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (u.dead) return t.dispose(); u.uAer.value?.dispose?.(); u.uAer.value = t; u.uHas.value = 1; u.onVeg?.(cv); if (u.onPhoto) { const f = u.onPhoto; u.onPhoto = null; f(cv); } }
const make = (s) => { const c = document.createElement('canvas'); c.width = c.height = s; return [c, c.getContext('2d')]; };
async function loadSharp(u, i, j) {
  const k = `${i}_${j}`; const [c, g] = make(1024); if (local.has(k)) { const im = await cut('s', 1024, 2, i, j); g.drawImage(im, 0, 0); im.close(); show(u, c); u.level = 2; return; } let im; { const b = [LON0 + i * CHUNK / KX, LAT0 - (j + 1) * CHUNK / KY, LON0 + (i + 1) * CHUNK / KX, LAT0 - j * CHUNK / KY].map((v) => v.toFixed(7)); im = await image(`${NAIP}?bbox=${b}&bboxSR=4326&imageSR=4326&size=1024,1024&format=jpg&compressionQuality=80&f=image`, true); }
  const h = im.height * KX / KY; g.drawImage(im, 0, (im.height - h) / 2, im.width, h, 0, 0, 1024, 1024); im.close(); show(u, c); u.level = 2; // the server pads the box to square degrees, so only the middle band is ours
}
// The whole map is bundled at about 2 m a pixel.
async function loadCoarse(u, i, j) {
  if (mosaic.has(`${Math.floor(i / 4)}_${Math.floor(j / 4)}`)) { const im = await cut('c', 256, 8, i, j), [c, g] = make(256); g.drawImage(im, 0, 0); im.close(); if (u.level < 1) { show(u, c); u.level = 1; } return; }
  const x0 = mx(LON0 + i * CHUNK / KX), x1 = mx(LON0 + (i + 1) * CHUNK / KX), y0 = my(LAT0 - j * CHUNK / KY), y1 = my(LAT0 - (j + 1) * CHUNK / KY), S = 256, [c, g] = make(S), jobs = [];
  for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let y = Math.floor(y0); y <= Math.floor(y1); y++) jobs.push(image(`${TILE}${Z}/${y}/${x}`, true).then((im) => { g.drawImage(im, (x - x0) / (x1 - x0) * S, (y - y0) / (y1 - y0) * S, S / (x1 - x0) + .5, S / (y1 - y0) + .5); im.close(); }));
  await Promise.all(jobs); if (u.level < 1) { show(u, c); u.level = 1; }
}
// Called every frame with the built chunks: starts whatever is nearest and missing.
export function aerialTick(chunks, x, z) {
  if (failed > 12) return; const list = [...chunks].map((g) => { const [i, j] = g.userData.c; return [Math.hypot((i + .5) * CHUNK - x, (j + .5) * CHUNK - z), g.userData.aer, i, j]; }).sort((a, b) => a[0] - b[0]);
  for (const [d, u, i, j] of list) {
    const have = local.has(`${i}_${j}`);
    if (u.level < 2 && !u.busy2 && !u.bad2 && (have ? sharp < 8 : remote && d < 800 && sharp < 3)) { u.busy2 = true; sharp++; loadSharp(u, i, j).then(() => { if (!have) remoteOk++; }, () => { if (!have && !remoteOk && ++remoteBad >= 4) remote = false; u.bad2 = true; setTimeout(() => { u.bad2 = false; }, 20000); }).finally(() => { u.busy2 = false; sharp--; }); }
    if (!have && u.level < 1 && !u.busy1 && !u.bad1 && coarse < 6) { u.busy1 = true; coarse++; loadCoarse(u, i, j).then(() => { failed = 0; }, () => { u.bad1 = true; failed++; }).finally(() => { u.busy1 = false; coarse--; }); }
  }
}
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blank.needsUpdate = true;
const blank0 = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank0.needsUpdate = true;
// Where the map says it is paved (shop and warehouse frontage, parking), the photo has to be clearly green before grass grows.
export function paveMask(u, map, ci, cj) { const S = 160, [c, g] = make(S), k = S / CHUNK; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.setTransform(k, 0, 0, k, -ci * CHUNK * k, -cj * CHUNK * k); g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#f00'; const P = (p) => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); }; map.blds.near((ci + .5) * CHUNK, (cj + .5) * CHUNK, CHUNK * .56, (b) => { if (b.ty !== 2 && b.ty !== 3) return; P(b.p); g.lineWidth = b.big ? 90 : 46; g.stroke(); g.fill(); }); const near = []; map.vec.near((ci + .5) * CHUNK, (cj + .5) * CHUNK, CHUNK * .52, (q) => { if (q.t === 'land') near.push(q.o); }); for (const l of near) if (l.k === 1) { P(l.p); g.fill(); } g.fillStyle = '#0f0'; for (const l of near) if (l.k === 0 || l.k === 6) { P(l.p); g.fill(); } g.fillStyle = '#00f'; for (const l of near) if (l.k === 5) { P(l.p); g.fill(); } const o = document.createElement('canvas'); o.width = o.height = S; const q = o.getContext('2d', { willReadFrequently: true }); q.filter = 'blur(2px)'; q.drawImage(c, 0, 0); const t = new THREE.CanvasTexture(o); u.uMsk.value = t; u.msk = q.getImageData(0, 0, S, S).data; }
export const aerialUniforms = (i, j) => ({ uAer: { value: blank }, uHas: { value: 0 }, uOrg: { value: new THREE.Vector2(i * CHUNK, j * CHUNK) }, uMsk: { value: blank0 }, level: 0 });
export function freeAerial(u) { u.dead = true; if (u.uAer.value !== blank) u.uAer.value.dispose(); if (u.uMsk.value !== blank0) u.uMsk.value.dispose(); }
export function aerialMat(u, kind, noise, map) { // kind: ground, flat, tile
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: kind !== 'ground', side: kind === 'tile' ? THREE.DoubleSide : THREE.FrontSide, map: map || null });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uAer: u.uAer, uHas: u.uHas, uOrg: u.uOrg, uMsk: u.uMsk, uNoise: { value: noise } }, G, SKY);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uAer,uNoise,uMsk; uniform float uHas; uniform vec2 uOrg;' + (kind === 'ground' ? SKYGLSL + GLSL + ' vec2 gN; float gK,gV;' : '')).replace('#include <color_fragment>', `
      vec2 auv=(vW.xz-uOrg)/${CHUNK}.; auv.y=1.-auv.y; vec3 ph=texture2D(uAer,clamp(auv,.001,.999)).rgb; ph=mix(vec3(dot(ph,vec3(.3,.59,.11))),ph,.96);
      ${kind === 'tile' ? 'vec3 tl=diffuseColor.rgb*2.; vec3 base=tl*vColor; float pl=dot(ph,vec3(.3,.59,.11)); vec3 real=mix(ph,vColor*(.45+pl*1.35),.74)*mix(vec3(1.),tl,.8);' : kind === 'flat' ? 'vec3 base=vColor; float pl=dot(ph,vec3(.3,.59,.11)); vec3 real=mix(mix(vec3(pl),ph,.45),vColor*(.4+pl),.4);' : `float n1=texture2D(uNoise,vW.xz*.13).r, n2=texture2D(uNoise,vW.xz*.021).r; float dt=1.+(n1-.5)*.9+(n2-.5)*.4;
        vec2 q=vW.xz; float dist=distance(cameraPosition,vW); gK=1.-smoothstep(22.,120.,dist);
        vec3 pb=texture2D(uAer,clamp(auv,.001,.999),2.6).rgb, pm=mix(ph,pb,.65*gK); float lum=dot(pm,vec3(.3,.59,.11)), ratio=pm.g*2./(pm.r+pm.b+.012);
        vec3 pv=mix(ph,texture2D(uAer,clamp(auv,.001,.999),1.2).rgb,gK); float rv=pv.g*2./(pv.r+pv.b+.012), n4=texture2D(uNoise,q*.47).r; vec3 pm2=texture2D(uMsk,auv).rgb; float pk=pm2.r*.13-pm2.g*.1+pm2.b*.16, sd=smoothstep(.35,.65,pm2.b); float veg=mix(smoothstep(1.03+pk,1.17+pk,ratio),smoothstep(1.055+pk,1.125+pk,rv+(n1-.5)*.22+(n4-.5)*.28),gK); vec3 gt=two(gGra,q,1.7);
        vec3 lawn=mix(pm*vec3(.92,1.,.66),vec3(.098,.155,.044)*(.6+lum*3.),.55); lawn=max(lawn,vec3(.045,.06,.02))*gt*.9;
        float hl=clamp(.05+lum*.62,.14,.33); vec3 tint=mix(vec3(1.),pm/(lum+.01),.3); tint.b=min(tint.b,1.); vec3 hard=hl*tint*mix(asphaltAt(q,texture2D(uNoise,q*.047+.3).r),two(gCon,q,2.1),smoothstep(.2,.29,hl));
        { float s1=texture2D(uNoise,q*1.7).r, s2=texture2D(uNoise,q*.31).g; vec3 sc=vec3(.70,.62,.47)*(.80+.26*s1+.2*s2)*clamp(.55+lum*.75,.72,1.12); hard=mix(hard,sc,sd); }
        gN=mix(texture2D(gAspN,q/3.6).rg,texture2D(gGraN,q/1.7).rg,veg)*2.-1.; gV=veg; vec3 near=mix(hard*.92*mix(1.,.55,kWet),lawn*mix(1.,.75,kWet),veg);
        vec3 base=vColor*mix(vec3(1.),gt,gK); vec3 real=mix(ph*.86*dt,near,gK*.92);`}
      diffuseColor.rgb=mix(base,real,uHas);`);
    if (kind === 'ground') s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(bend(gN,gK),0.)).xyz);').replace('#include <opaque_fragment>', 'vec3 wv=normalize(vW-cameraPosition); float wk=wetK(vW.xz,wv,.45)*(1.-gV*.93); outgoingLight=mix(outgoingLight,skyAt(normalize(reflect(wv,vec3(0.,1.,0.))+vec3(gN.x,0.,gN.y)*.05),3.)*.9,wk);\n#include <opaque_fragment>\n gl_FragColor.a=1.-wk;');
  };
  m.customProgramCacheKey = () => 'aer' + kind; return m;
}
