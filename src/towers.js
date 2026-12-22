// Every building over 34 m, always loaded, so the skyline stands on the horizon and is the same building when you get there.
import * as THREE from '../vendor/three.module.min.js';
import { SKY, SKYGLSL } from './sky.js';
const CELL = 1024, WALL = { 0: [0xdfe6e8, 0xc9d6dc, 0xd6dcd9, 0xb9cad2], 1: [0xf4f2ec, 0xf1ece0, 0xeef0f0, 0xe9e2d3], 2: [0xd9cfbd, 0xcbb9a0, 0xc9c6bf, 0xb79f88, 0xe0d8ca], 3: [0xf3e3cf, 0xf0d3c4, 0xd6e4dc, 0xf2ead2] };
const hash = (a, b) => { const q = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return q - Math.floor(q); };
let mat = null, lamp = null;
function material() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, SKY);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tw; varying vec4 vT; varying vec3 vW,vN; varying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vT=tw; vW=position; vN=normal; vM=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vT; varying vec3 vW,vN; varying vec2 vM; ${SKYGLSL} float gl0,lit;
      float th(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      float bar(float x,float per,float w){ float f=fwidth(x)/per, q=abs(fract(x/per)-.5)*2., e=w/per; float s=1.-smoothstep(e-f*1.4,e+f*1.4,1.-q); return mix(s,e,clamp(f*1.6-.35,0.,1.)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gl0=0.; lit=0.; float d0=distance(vW,cameraPosition);
        if(vT.x<7.5){ float st=vT.x, H=vT.y, sd=vT.z, fh=vT.w, bay=2.2+floor(sd*4.)*.6; vec2 q=vM; float fl=floor(q.y/fh), bx=floor(q.x/bay); vec3 wall=diffuseColor.rgb; float r=th(vec2(bx*1.7+sd*90.,fl*3.1)), near=1.-smoothstep(500.,1500.,d0);
          vec3 glass=mix(vec3(.045,.065,.075),vec3(.10,.13,.14),r*near*.6+.2); if(st<.5){ glass=mix(glass,vec3(.03,.085,.11),step(.5,fract(sd*7.))); float m=max(bar(q.x,bay,.13),bar(q.y,fh,.55)*.55); diffuseColor.rgb=mix(glass,wall*.55,m); gl0=1.-m; }
          else if(st<1.5){ float slab=bar(q.y,fh,.42), fin=bar(q.x,bay*3.,.55), rail=step(fract(q.y/fh),.36)*(1.-slab)*near; diffuseColor.rgb=mix(glass*mix(.75,1.,near),wall,max(slab,fin)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.42,.44),rail*.55*(1.-fin)); diffuseColor.rgb*=1.-.35*near*smoothstep(.80,.93,fract(q.y/fh))*(1.-max(slab,fin)); gl0=(1.-max(slab,fin))*.75; }
          else { float a=1.-bar(q.x,bay*1.25,.95), b=1.-bar(q.y,fh,1.35), w=a*b; diffuseColor.rgb=mix(wall,glass,w); if(st>2.5) diffuseColor.rgb=mix(diffuseColor.rgb,wall*vec3(.72,.84,.84),bar(q.y,fh*3.,.5)*(1.-w)); gl0=w*.85; }
          float top=smoothstep(H-3.4,H-3.2,q.y); diffuseColor.rgb=mix(diffuseColor.rgb,wall*.92,top); gl0*=1.-top;
          float lob=1.-step(5.6,q.y); if(lob>0.){ float c=bar(q.x,6.,.9); diffuseColor.rgb=mix(vec3(.08,.085,.08),wall*.8,max(c,step(4.7,q.y))); gl0=(1.-c)*step(q.y,4.7)*.8; lit=(1.-c)*step(q.y,4.7)*.8; }
          float on=step(r,.30+.18*fract(sd*13.)); lit=max(lit,mix(.34,on,near)*step(.05,gl0)*gl0*.85); diffuseColor.rgb*=.93+.07*smoothstep(0.,60.,q.y); }`)
      .replace('#include <opaque_fragment>', `
        { vec3 v=normalize(vW-cameraPosition), n=normalize(vN); float f=gl0*(.16+.7*pow(1.-abs(dot(v,n)),3.)); vec3 rv=reflect(v,n); rv.y=abs(rv.y)+.02; outgoingLight=mix(outgoingLight,skyAt(rv,1.5)*.9,f); outgoingLight+=kNight*lit*mix(vec3(1.,.72,.40),vec3(.75,.88,1.),step(.8,th(vec2(floor(vM.y/3.3),vT.z*50.))))*.75; }\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `{ float d=distance(vW,cameraPosition), up=smoothstep(14.,80.,cameraPosition.y), a=1.-exp(-d*(.000125+up*.00042+kStorm*.0011)), b=smoothstep(450.,1150.,d)*(1.-smoothstep(-6.,26.+d*.004,vW.y))*.9; gl_FragColor.rgb=mix(gl_FragColor.rgb,kHor,clamp(max(a,b),0.,1.)); }`);
  }; m.fog = true; return m;
}
const BUILT = [[9792, 12212, 30], [6786, 12450, 60], [9970, 12090, 60]]; // drawn by hand in custom() instead
const box4 = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], oval = (x, z, a, b, n = 44, e = 2.6) => Array.from({ length: n }, (_, i) => { const t = i / n * 6.28318, c = Math.cos(t), s = Math.sin(t), k = 1 / (Math.abs(c) ** e + Math.abs(s) ** e) ** (1 / e); return [x + c * a * k, z + s * b * k]; });
// Freedom Tower, the Biltmore's tower, loanDepot park and the bayfront arena: { p, y0, h, st, c }
function custom() {
  const Y = 0xecc77c, B = 0xecd3a4, W = 0xf4f5f3, o = []; const v = (p, y0, h, st, c, fh = 3.6) => o.push({ p, y0, h, st, c, fh });
  v(box4(9793, 12208, 53, 36), 0, 13, 2, Y); v(box4(9793, 12206, 27, 25), 12, 60, 2, Y); v(box4(9793, 12206, 21, 20), 60, 66, 2, Y); v(box4(9793, 12206, 12, 12), 66, 74, 2, Y); v(oval(9793, 12206, 4.4, 4.4, 8, 2), 74, 80, 2, Y);
  v(box4(913, 16580, 15, 15), 0, 58, 2, B); v(box4(913, 16580, 10, 10), 58, 72, 2, B); v(oval(913, 16580, 4, 4, 8, 2), 72, 81, 2, B);
  v(oval(6786, 12455, 132, 104), 0, 27, 0, W, 6.5); v(oval(9970, 12090, 78, 64), 0, 27, 1, W, 6.2);
  return o;
}
function add(B, p, h, cu = null) {
  let A = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) A += p[j][0] * p[i][1] - p[i][0] * p[j][1]; if (A < 0) p = [...p].reverse(); A = Math.abs(A) / 2;
  const [cx, cz] = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]), r = hash(cx, cz), r2 = hash(cz, cx), st0 = B.ty === 1 ? (r < .74 ? 1 : r < .86 ? 0 : 3) : B.ty === 3 ? 2 : r < .52 ? 0 : r < .84 ? 2 : 1, pal = WALL[st0], c = new THREE.Color(pal[Math.floor(r2 * pal.length)]), fh = cu ? cu.fh : st0 === 0 ? 3.9 : 3.25; if (cu) c.set(cu.c); const st = cu ? cu.st : st0, y00 = cu ? cu.y0 : 0;
  const wall = (P, y0, y1, k, col) => { let u = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .05) continue; const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; for (const [x, z, y, s] of [[b[0], b[1], y0, u + L], [a[0], a[1], y0, u], [a[0], a[1], y1, u], [b[0], b[1], y0, u + L], [a[0], a[1], y1, u], [b[0], b[1], y1, u + L]]) { B.p.push(x, y, z); B.n.push(nx, 0, nz); B.c.push(col.r, col.g, col.b); B.u.push(s, y - (k > 7 ? y0 : 0)); B.t.push(k, h, r, fh); } u += L; } };
  const cap = (P, y, col) => { let T; try { T = THREE.ShapeUtils.triangulateShape(P.map((q) => new THREE.Vector2(q[0], q[1])), []); } catch { return; } for (const t of T) { const [a, b, d] = t.map((i) => P[i]), up = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0; for (const q of up ? [a, b, d] : [a, d, b]) { B.p.push(q[0], y, q[1]); B.n.push(0, 1, 0); B.c.push(col.r, col.g, col.b); B.u.push(0, 0); B.t.push(8, h, r, fh); } } };
  const grey = new THREE.Color(0xb9b6ae); wall(p, y00, h, st, c); cap(p, h - .9, grey); if (cu) return;
  const k = A > 260 ? .5 : .4, m = p.map((q) => [cx + (q[0] - cx) * k, cz + (q[1] - cz) * k]), e = 3 + r2 * 4 + (h > 110 ? 5 : 0); wall(m, h - 1, h + e, 8, c.clone().multiplyScalar(.86)); cap(m, h + e, grey);
  if (h > 85) B.red.push([cx, h + e + .8, cz]);
}
export function towers(list, scene) {
  mat ||= material(); lamp ||= new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false }); const cells = new Map(), group = new THREE.Group(), red = [];
  for (const [h, ty, ...e] of list) { const p = []; let x = 0, z = 0; for (let i = 0; i < e.length; i += 2) { x += e[i]; z += e[i + 1]; p.push([x / 10, z / 10]); } const k = Math.floor(p[0][0] / CELL) + '_' + Math.floor(p[0][1] / CELL); let B = cells.get(k); if (!B) cells.set(k, (B = { p: [], n: [], c: [], u: [], t: [], red })); B.ty = ty; if (BUILT.some((q) => Math.hypot(p[0][0] - q[0], p[0][1] - q[1]) < q[2] + 110 && Math.hypot(p.reduce((s, v) => s + v[0], 0) / p.length - q[0], p.reduce((s, v) => s + v[1], 0) / p.length - q[1]) < q[2])) continue; add(B, p, h / 10); }
  for (const q of custom()) { const k = 'c' + Math.floor(q.p[0][0] / 400); let B = cells.get(k); if (!B) cells.set(k, (B = { p: [], n: [], c: [], u: [], t: [], red, ty: 2 })); add(B, q.p, q.h, q); }
  for (const B of cells.values()) { const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); A('position', B.p, 3); A('normal', B.n, 3); A('color', B.c, 3); A('uv', B.u, 2); A('tw', B.t, 4); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); }
  const b = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lamp, Math.max(1, red.length)), M = new THREE.Matrix4(); red.forEach((q, i) => b.setMatrixAt(i, M.makeTranslation(...q))); b.count = red.length; b.frustumCulled = false; group.add(b); scene.add(group);
  return { group, count: list.length, tick(t, night) { b.visible = night > .3 && t % 1.8 < 1.1; } };
}
