// Palms and shade trees: photo leaves on cards, arranged on built trunks. Every species has a near and a far version.
import * as THREE from '../vendor/three.module.min.js';
import { rng } from './map.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
// atlas regions in pixels: x, y, w, h
const REG = { sprayA: [0, 0, 1024, 1024], sprayB: [1024, 0, 1024, 1024], frond: [0, 1024, 2048, 512], bloom: [0, 1536, 512, 512], palm: [516, 1540, 504, 504], bark: [1028, 1540, 504, 504], fan: [1536, 1536, 512, 512], stem: [20, 1272, 120, 16] };
class Shape {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.s = []; }
  v(p, n, ao, u, v, r, sw) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(ao, ao, ao); this.u.push((r[0] + u * r[2]) / 2048, 1 - (r[1] + v * r[3]) / 2048); this.s.push(sw); }
  quad(a, b, c, d) { for (const q of [a, b, c, a, c, d]) this.v(...q); }
  tube(pts, rad, sides, r, sw = 0) { // one bark tile per segment, mirrored so the joints match
    const ring = pts.map((p, i) => { const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), x = Math.abs(t.y) > .9 ? V(1, 0, 0) : V(0, 1, 0), a = x.clone().cross(t).normalize(), b = t.clone().cross(a); return [...Array(sides + 1)].map((_, k) => { const g = k / sides * 6.28318, n = a.clone().multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g)); return [p.clone().addScaledVector(n, rad[i]), n]; }); });
    for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < sides; k++) { const f = (q, m, t) => [ring[q][m][0], ring[q][m][1], .95, Math.abs((m / sides * 2) % 2 - 1), t, r, sw * pts[q].y / 10]; this.quad(f(i, k, i % 2), f(i, k + 1, i % 2), f(i + 1, k + 1, 1 - i % 2), f(i + 1, k, 1 - i % 2)); }
  }
  // a leafy card growing from b along d, w wide and h long, nodding under its own weight
  card(b, d, w, h, n, ao, r, sw, droop = .25, roll = 0) {
    const s = d.clone().cross(UP).lengthSq() > .01 ? d.clone().cross(UP).normalize() : V(1, 0, 0); s.applyAxisAngle(d, roll); const m = b.clone().addScaledVector(d, h * .5), e = m.clone().addScaledVector(d.clone().addScaledVector(UP, -droop).normalize(), h * .5), P = (c, q) => c.clone().addScaledVector(s, q * w / 2);
    const lo = ao * .72, mi = ao * .9; this.quad([P(b, -1), n, lo, 0, 1, r, sw * .6], [P(b, 1), n, lo, 1, 1, r, sw * .6], [P(m, 1), n, mi, 1, .5, r, sw], [P(m, -1), n, mi, 0, .5, r, sw]); this.quad([P(m, -1), n, mi, 0, .5, r, sw], [P(m, 1), n, mi, 1, .5, r, sw], [P(e, 1), n, ao, 1, 0, r, sw * 1.4], [P(e, -1), n, ao, 0, 0, r, sw * 1.4]);
  }
  frond(b, az, el, len, w, droop, seg, o = {}) { // an arched feather leaf, folded along its stem
    let p = b.clone(), a = el; const side = V(-Math.sin(az), 0, Math.cos(az)), pts = [];
    for (let i = 0; i <= seg; i++) { const t = i / seg; pts.push([p.clone(), a, t]); a -= droop * (.35 + t * 1.3) / seg * (6 / 6); p = p.clone().add(V(Math.cos(az) * Math.cos(a), Math.sin(a), Math.sin(az) * Math.cos(a)).multiplyScalar(len / seg)); }
    const edge = (q, s) => { const nrm = V(-Math.cos(az) * Math.sin(q[1]), Math.cos(q[1]), -Math.sin(az) * Math.sin(q[1])); return q[0].clone().addScaledVector(side, s * w / 2 * Math.cos(o.fold ?? .45)).addScaledVector(nrm, -w / 2 * Math.sin(o.fold ?? .45)); }, N = (q, s) => V(Math.cos(az) * .35, .85, Math.sin(az) * .35).addScaledVector(side, s * .35).normalize();
    for (let i = 0; i < seg; i++) for (const s of [-1, 1]) { const A = pts[i], B = pts[i + 1], v = s < 0 ? 0 : 1, sh = (o.ao ?? 1) * (s < 0 ? .94 : 1), sw = (q) => .4 + q[2] * q[2] * 1.6, ao = (q) => sh * (.6 + .4 * Math.min(1, q[2] * 2.2)); this.quad([A[0], N(A, 0), ao(A), A[2], .5, REG.frond, sw(A)], [B[0], N(B, 0), ao(B), B[2], .5, REG.frond, sw(B)], [edge(B, s), N(B, s), ao(B) * .95, B[2], v, REG.frond, sw(B)], [edge(A, s), N(A, s), ao(A) * .95, A[2], v, REG.frond, sw(A)]); }
  }
  geo() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.u, 2], ['sw', this.s, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.computeBoundingSphere(); return g; }
}
function shade(seed, o, far) { // broadleaf: a forked trunk under a lumpy dome of sprays
  const R = rng(seed), s = new Shape(), C = V((R() - .5) * .6, o.y, (R() - .5) * .6), fork = V((R() - .5) * .3, o.fork, (R() - .5) * .3), lumps = [...Array(6)].map(() => [V(R() - .5, R() * .7 - .1, R() - .5).normalize(), .75 + R() * .5]);
  s.tube([V(0, -.1, 0), V(.03, .35, 0), fork.clone().multiplyScalar(.6).setY(o.fork * .6), fork], [o.r * 1.5, o.r * 1.08, o.r * .92, o.r * .8], far ? 5 : 9, REG.bark, .15);
  for (let i = 0; i < (far ? 3 : 6); i++) { const a = i / (far ? 3 : 6) * 6.28 + R(), e = V(Math.cos(a) * o.rx * .62, 0, Math.sin(a) * o.rx * .62).add(C).setY(o.y + (R() - .2) * o.ry * .5), m = fork.clone().lerp(e, .5).add(V(0, .3, 0)); s.tube([fork.clone().addScaledVector(UP, -.12), m, e], [o.r * .55, o.r * .34, o.r * .13], far ? 3 : 6, REG.bark, .4); }
  const n = far ? o.n * .2 | 0 : o.n, k = far ? 2.0 : 1; for (let i = 0; i < n; i++) {
    const y = 1 - (i + .5) / n * 1.42, a = i * 2.39996 + R() * .4, q = Math.sqrt(Math.max(0, 1 - y * y)), d = V(Math.cos(a) * q, y, Math.sin(a) * q); let bump = .86; for (const [l, z] of lumps) bump += Math.max(0, d.dot(l) - .55) * .55 * z; const deep = !far && i % 3 === 0 ? .42 : .68, f = deep * bump * (.94 + R() * .12), b = V(d.x * o.rx * f, d.y * o.ry * f, d.z * o.rx * f).add(C);
    const dir = d.clone().add(V(R() - .5, R() - .35, R() - .5).multiplyScalar(.75)).normalize(), nn = d.clone().multiplyScalar(.85).add(V(0, .45, 0)).normalize(), ao = (.5 + .5 * Math.min(1, Math.max(0, y * .6 + .62))) * (deep < .5 ? .62 : 1) * (.86 + R() * .24), bl = o.bloom && y > -.05 && R() < .8; s.card(b, dir, o.card * k * (.9 + R() * .3), o.card * k * (.9 + R() * .3), nn, ao * 1.1, bl ? REG.bloom : R() < .5 ? REG.sprayA : REG.sprayB, 1, .3, R() * 3);
  } return s.geo();
}
function palm(kind, seed, far) {
  const R = rng(seed), s = new Shape(), seg = far ? 3 : 7, G = 2.39996;
  if (kind === 'royal') {
    const H = 9.6, k = far ? 4 : 11; s.tube([...Array(k)].map((_, i) => V(0, i / (k - 1) * H - .1, 0)), [...Array(k)].map((_, i) => { const t = i / (k - 1); return .27 + .05 * Math.sin(t * 3.6) - .1 * t * t; }), far ? 5 : 11, REG.palm, .25); s.tube([V(0, H - .12, 0), V(0, H + .35, 0), V(0, H + 1.5, 0)], [.19, .2, .1], far ? 5 : 10, REG.stem, .4);
    const n = far ? 11 : 17; for (let i = 0; i < n; i++) { const t = i / (n - 1), az = i * G, el = 1.42 - t * 1.75; s.frond(V(0, H + 1.45 - t * .15, 0), az, el, 3.7 + R() * .5, 1.55, 1.5 + R() * .35, seg, { ao: 1.05 - t * .2, fold: .3 }); if (!far) s.frond(V(0, H + 1.45 - t * .15, 0), az + .02, el - .03, 3.5, 1.35, 1.55, seg, { ao: .8 - t * .15, fold: 1.15 }); }
  } else if (kind === 'coco') {
    const H = 7.6, k = far ? 4 : 10, P = [...Array(k)].map((_, i) => { const t = i / (k - 1); return V(1.5 * t * t, t * H - .1, .3 * Math.sin(t * 2.4)); }), top = P[k - 1]; s.tube(P, P.map((_, i) => { const t = i / (k - 1); return .16 + .13 * Math.exp(-t * 9) - .04 * t; }), far ? 5 : 9, REG.palm, .35);
    const n = far ? 12 : 21; for (let i = 0; i < n; i++) { const t = i / (n - 1); s.frond(top.clone().add(V(0, .1 - t * .1, 0)), i * G, 1.35 - t * 2.0, 3.6 + R() * .7, 1.35, 1.45 + R() * .5, seg, { ao: 1.08 - t * .38, fold: .6 }); }
    if (!far) for (let i = 0; i < 6; i++) { const a = i * 1.1, c = top.clone().add(V(Math.cos(a) * .27, -.18 - (i % 2) * .12, Math.sin(a) * .27)); s.tube([c.clone().add(V(0, .13, 0)), c.clone().add(V(0, .06, 0)), c.clone().add(V(0, -.08, 0)), c.clone().add(V(0, -.15, 0))], [.02, .11, .115, .02], 7, REG.stem, .7); }
  } else {
    const H = 5.4, k = far ? 3 : 7; s.tube([...Array(k)].map((_, i) => V(.12 * Math.sin(i), i / (k - 1) * H - .1, 0).setX(i ? .05 * Math.sin(i * 1.3) : 0)), [...Array(k)].map((_, i) => i === k - 1 ? .25 : .2), far ? 5 : 9, REG.palm, .2);
    const n = far ? 18 : 40; for (let i = 0; i < n; i++) { const t = i / (n - 1), el = 1.45 - t * 2.45, a = i * G, d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), w = (far ? 2.3 : 1.75) * (.9 + R() * .25); s.card(V(0, H - .05, 0).addScaledVector(d, .15), d, w, w * 1.12, d.clone().multiplyScalar(.6).add(V(0, .7, 0)).normalize(), 1.08 - t * .42, REG.fan, 1, .75 + t * .3, (R() - .5) * 1.1); }
  } return s.geo();
}
export const TREES = {}; export let treeMat = null, farMat = null; export const NEAR = 95; const uNear = { value: new THREE.Vector3(0, 0, 0) }; export const SHADE = ['oak', 'mango', 'ficus'];
export async function initTrees(U) {
  const map = await new THREE.TextureLoader().loadAsync('assets/tex/trees.webp'); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const make = (far) => { const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNear, uTime: U.time, uSunD: U.sunD, uSunC: U.sunC });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sw; uniform float uTime; uniform vec3 uNear; varying vec3 vW; varying float vL;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip=instanceMatrix[3].xyz; float wp=uTime*1.25+dot(ip.xz,vec2(.11,.16)), wf=uTime*3.1+position.x*1.9+position.y*1.3+position.z*2.3; transformed+=sw*vec3(sin(wp)*.11+sin(wf)*.035,sin(wf*.8)*.03,cos(wp*.83)*.08+cos(wf*1.1)*.035); vW=(instanceMatrix*vec4(transformed,1.)).xyz; vL=step(.55,sw);${far ? ' if(distance(ip.xz,uNear.xy)<uNear.z) transformed*=0.;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vL; uniform vec3 uSunD,uSunC;')
      .replace('#include <alphatest_fragment>', 'vec2 tx=vMapUv*2048.; float ml=.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx)))+1e-6); diffuseColor.a*=1.+max(0.,ml)*.28;\n#include <alphatest_fragment>')
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;') // cards keep the canopy's normals on both faces
      .replace('#include <opaque_fragment>', 'vec3 vd=normalize(vW-cameraPosition); outgoingLight+=vL*diffuseColor.rgb*vec3(1.1,1.25,.5)*uSunC*(.1+.55*pow(max(dot(vd,uSunD),0.),3.));\n#include <opaque_fragment>');
  }; m.customProgramCacheKey = () => 'tree' + far; return m; };
  treeMat = make(false); farMat = make(true);
  const add = (k, f) => { TREES[k] = [f(false), f(true)]; };
  add('oak', (f) => shade(11, { y: 4.5, rx: 3.9, ry: 2.4, fork: 1.7, r: .27, n: 190, card: 1.55 }, f)); add('mango', (f) => shade(27, { y: 4.3, rx: 2.9, ry: 2.9, fork: 1.5, r: .23, n: 180, card: 1.42 }, f)); add('ficus', (f) => shade(43, { y: 4.7, rx: 3.3, ry: 2.5, fork: 2.1, r: .2, n: 170, card: 1.48 }, f)); add('flamb', (f) => shade(61, { y: 4.6, rx: 4.2, ry: 1.5, fork: 2.2, r: .19, n: 170, card: 1.42, bloom: 1 }, f));
  for (const k of ['royal', 'coco', 'sabal']) add(k, (f) => palm(k, 7, f));
}

// Full-detail trees exist only around the player; the far versions hide themselves inside the same circle.
export class Grove {
  constructor(scene) { this.x = this.z = 1e9; this.dirty = true; this.m = {}; for (const k in TREES) { const m = (this.m[k] = new THREE.InstancedMesh(TREES[k][0], treeMat, 220)); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(660), 3); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); } }
  update(chunks, x, z) {
    if (!this.dirty && Math.hypot(x - this.x, z - this.z) < 9) return; this.dirty = false; this.x = x; this.z = z; uNear.value.set(x, z, NEAR); const n = {}; for (const k in this.m) n[k] = 0;
    for (const g of chunks) for (const [k, far] of g.userData.lod) { const c = far.boundingSphere.center; if (Math.hypot(c.x - x, c.z - z) > far.boundingSphere.radius + NEAR) continue; const a = far.instanceMatrix.array, b = far.instanceColor.array, M = this.m[k]; for (let i = 0; i < far.count && n[k] < 220; i++) if (Math.hypot(a[i * 16 + 12] - x, a[i * 16 + 14] - z) < NEAR) { M.instanceMatrix.array.set(a.subarray(i * 16, i * 16 + 16), n[k] * 16); M.instanceColor.array.set(b.subarray(i * 3, i * 3 + 3), n[k] * 3); n[k]++; } }
    for (const k in this.m) { const M = this.m[k]; M.count = n[k]; M.visible = n[k] > 0; M.instanceMatrix.needsUpdate = M.instanceColor.needsUpdate = true; }
  }
}
// A box of leaves: hedges and shrubs.
export function clump(seed, o) { const R = rng(seed), s = new Shape(); for (let i = 0; i < o.n; i++) { const a = i * 2.39996, t = (i + .5) / o.n, d = V(Math.cos(a), .1 + t * .9, Math.sin(a)).normalize(), b = V(Math.cos(a) * o.w * .5 * Math.sqrt(1 - t * .75) * .62, t * o.h * .62, Math.sin(a) * o.d * .5 * Math.sqrt(1 - t * .75) * .62), n = d.clone().add(V(0, .5, 0)).normalize(); s.card(b, d.clone().add(V((R() - .5) * .6, .25, (R() - .5) * .6)).normalize(), o.card, o.card, n, .5 + t * .55, R() < .5 ? REG.sprayA : REG.sprayB, .35, .1, R() * 3); } return s.geo(); }
