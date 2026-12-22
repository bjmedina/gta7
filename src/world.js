// Turns map data into three.js chunks (512 m) as the player moves, and runs the sky and the time of day.
import * as THREE from '../vendor/three.module.min.js';
import { CHUNK, inPoly, rng, clamp, nodeKey } from './map.js';
import { poleGeo, lampGeo, signalGeo, vmat, merge, box, cyl, paint } from './models.js';
import { TREES, SHADE, farMat, Grove } from './trees.js';
import { brandOf, styleOf, houseParts, apartmentParts, shopParts, tenantMat, prism, ACCENTS } from './facades.js';
import { placesIn, campus, BUSES } from './places.js';
import { dress, adGlow } from './props.js';
import { canalMesh, LEVEL } from './canal.js';
import { beach, bay } from './beach.js';
import { SKY, SKYGLSL, setSky } from './sky.js';
import { landmarks } from './landmarks.js';
import { surfaceMat, vegMask, Lawn } from './ground.js';
import { aerialMat, aerialTick, aerialUniforms, freeAerial, paveMask } from './aerial.js';

const C = (h) => new THREE.Color(h);
class Buf { // growing triangle buffer
  constructor(uv, st) { this.st = st ? [] : null; this.sv = [0, 0, 0, 0]; this.p = []; this.n = []; this.c = []; this.u = uv ? [] : null; }
  v(x, y, z, nx, ny, nz, c, u = 0, v = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); if (this.u) this.u.push(u, v); if (this.st) this.st.push(...this.sv); }
  // t = [corner x, corner z, dir x, dir z, across scale, across shift]: gives strips lane and slab coordinates
  along(t) { this.t = t; return this; }
  up(a, b, c, k) { // a,b,c = [x,y,z], wound to face the sky
    if ((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) > 0) [b, c] = [c, b];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (this.t) { const [ox, oz, dx, dz, ks, sh] = this.t; for (const q of [a, b, c]) { const X = q[0] - ox, Z = q[2] - oz; this.v(q[0], q[1], q[2], nx, ny, nz, k, (X * -dz + Z * dx) * ks + sh, X * dx + Z * dz); } return; }
    for (const q of [a, b, c]) this.v(q[0], q[1], q[2], nx, ny, nz, k, (q[0] * Math.abs(nz) + q[2] * Math.abs(nx) + (ny > .99 ? q[0] : 0)) / 4, Math.hypot(q[1], ny > .99 ? q[2] : 0) / 1.6);
  }
  quadUp(a, b, c, d, k) { this.up(a, b, c, k); this.up(a, c, d, k); }
  wall(ax, az, bx, bz, y0, y1, c, u0 = 0, u1 = 0, v0 = 0, v1 = 0, ya1 = y1, ya0 = y0) { // outside is on (dz,-dx)
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / L, nz = -(bx - ax) / L, V = (x, z, y, u, v) => this.v(x, y, z, nx, 0, nz, c, u, v);
    V(bx, bz, y0, u1, v0); V(ax, az, ya0, u0, v0); V(ax, az, ya1, u0, v1); V(bx, bz, y0, u1, v0); V(ax, az, ya1, u0, v1); V(bx, bz, y1, u1, v1);
  }
  poly(P, y, k) { let t; try { t = THREE.ShapeUtils.triangulateShape(P.map((q) => new THREE.Vector2(q[0], q[1])), []); } catch { return; } for (const [a, b, c] of t) this.up([P[a][0], y, P[a][1]], [P[b][0], y, P[b][1]], [P[c][0], y, P[c][1]], k); }
  mesh(mat, order = 0) {
    if (!this.p.length) return null; const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
    A('position', this.p, 3); A('normal', this.n, 3); A('color', this.c, 3); if (this.u) A('uv', this.u, 2); if (this.st) A('st', this.st, 4); const m = new THREE.Mesh(g, mat); m.renderOrder = order; m.matrixAutoUpdate = false; return m;
  }
}

// ---- painted textures
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
const tex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const speck = (g, w, h, n, a) => { const r = rng(7); for (let i = 0; i < n; i++) { g.fillStyle = r() < .5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); } };
export const U = { night: { value: 0 }, sky: { value: new THREE.Color() }, time: { value: 0 }, top: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() } };
const noiseTex = tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); speck(g, w, h, 9000, .16); const r = rng(3); for (let i = 0; i < 60; i++) { const x = r() * w, y = r() * h, q = 12 + r() * 34, d = g.createRadialGradient(x, y, 0, x, y, q); d.addColorStop(0, `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},.13)`); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(x - q, y - q, q * 2, q * 2); } }));
noiseTex.colorSpace = THREE.NoColorSpace;
// Everything at street level is drawn in order without writing depth: flat land, no z-fighting.
function groundMat(amount, opts = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: !!opts.deck, polygonOffset: !!opts.po, polygonOffsetFactor: opts.po || 0, polygonOffsetUnits: opts.po || 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noiseTex }; s.uniforms.uSky = U.sky; s.uniforms.uTime = U.time; if (opts.water) Object.assign(s.uniforms, SKY);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uNoise; uniform vec3 uSky; uniform float uTime;' + (opts.water ? SKYGLSL : ''));
    s.fragmentShader = opts.water
      ? s.fragmentShader.replace('#include <opaque_fragment>', 'vec2 w1=texture2D(uNoise,vW.xz*.021+uTime*.009,1.6).rg-.5, w2=texture2D(uNoise,vW.zx*.055-uTime*.013,1.6).rg-.5; vec3 vd=normalize(cameraPosition-vW); vec3 wn=normalize(vec3((w1.x+w2.x)*.5,1.,(w1.y+w2.y)*.5+(w1.x-w2.x)*.2)); vec3 rv=reflect(-vd,wn); rv.y=abs(rv.y); float fr=.04+.96*pow(1.-clamp(dot(vd,wn),0.,1.),4.); outgoingLight=mix(outgoingLight,skyAt(rv,1.5)*.85,clamp(fr,0.,.9));\n#include <opaque_fragment>\n gl_FragColor.a=1.-clamp(fr,0.,.85);')
      : s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n float n1=texture2D(uNoise,vW.xz*.11).r, n2=texture2D(uNoise,vW.xz*.013).r; diffuseColor.rgb*=1.+((n1-.5)*1.3+(n2-.5)*1.1)*${amount.toFixed(2)};`);
  };
  m.customProgramCacheKey = () => 'g' + amount + !!opts.water; return m;
}
// Street surfaces cover the canals they cross.
function solid(m) { m.stencilWrite = true; m.stencilRef = 0; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; return m; }
const M = {
  land: groundMat(1), water: groundMat(0, { water: 1 }), walk: solid(surfaceMat('walk', noiseTex)), road: solid(surfaceMat('road', noiseTex)), lot: solid(surfaceMat('lot', noiseTex)), mark: solid(groundMat(1.1)), deck: surfaceMat('deck', noiseTex), deckMark: groundMat(.4, { deck: 1, po: -4 }),
  plain: new THREE.MeshLambertMaterial({ vertexColors: true }),
  tile: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: tex(canvas(128, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { const q = g.createLinearGradient(x, 0, x + 16, 0); q.addColorStop(0, 'rgba(0,0,0,.4)'); q.addColorStop(.5, 'rgba(255,255,255,.15)'); q.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = q; g.fillRect(x, 0, 16, h); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h - 6, w, 6); })) }),
  wire: new THREE.LineBasicMaterial({ color: 0x15171a }), glow: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffb35a }),
  bulb: new THREE.MeshBasicMaterial({ color: 0xffe0a8 }),
};
M.glow.map = tex(canvas(128, 128, (g) => { const d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(255,255,255,.7)'); d.addColorStop(.3, 'rgba(255,255,255,.26)'); d.addColorStop(.6, 'rgba(255,255,255,.07)'); d.addColorStop(.82, 'rgba(255,255,255,.015)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); }), false);
const K = { curb: C(0xd6d1c5), gutter: C(0x4a4844), grass: C(0x8fa65c), park: C(0x86ad55), lot: C(0x7f7e7c), pave: C(0x9d9990), dirt: C(0xa59470), pool: C(0x46c4d6), sand: C(0xe3d2a6), wood: C(0x5f7f45), dock: C(0x9c8a72), under: C(0x6f7f8c), water: C(0x2c4a42), walk: C(0xc9c3b6), road: C(0x858482), hwy: C(0x8d8b87), serv: C(0x92908b), apron: C(0x959189), white: C(0xe6e4da), yellow: C(0xe0a92e), conc: C(0xb9b5aa), drive: C(0xa8a296) };
const ROOF = [0xb5633f, 0xa04c30, 0xc98558, 0x7a5747, 0xe4dfd3, 0x6f6b67, 0xb86a48, 0x4d4f52, 0x8a8f86, 0xd0a184, 0x5f7466].map(C);
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

export function obb(P) {
  let best = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of P) { const s = p[0] * ux + p[1] * uz, t = -p[0] * uz + p[1] * ux; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, t); b1 = Math.max(b1, t); }
    const A = (a1 - a0) * (b1 - b0); if (!best || A < best.A) best = { A, ux, uz, a0, a1, b0, b1 };
  }
  return best;
}
const areaOf = (P) => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return Math.abs(s) / 2; };

export class World {
  constructor(map, scene) {
    this.map = map; this.scene = scene; this.chunks = new Map(); this.queue = []; this.loading = new Set(); this.geo = {}; this.geo.pole = poleGeo(); this.geo.lamp = lampGeo();
    this.geo.sig = signalGeo(7); this.lampHeads = new THREE.BoxGeometry(.2, .05, .5); this.disc = new THREE.PlaneGeometry(19, 19).rotateX(-Math.PI / 2);
    this.parked = []; this.dummy = new THREE.Object3D();
    this.sigMat = [0, 1].map(() => [0xff2a1c, 0xffb21c, 0x2cff6a].map((c) => { const m = new THREE.MeshBasicMaterial({ color: c }); m.userData.on = C(c); m.userData.off = C(c).multiplyScalar(.12); return m; }));
    const base = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), groundMat(1)); base.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array([...Array(4)].flatMap(() => [K.grass.r, K.grass.g, K.grass.b])), 3)); base.scale.set(6e4, 1, 6e4); base.renderOrder = 1; base.receiveShadow = true; scene.add(base);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6e4, 6e4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ colorWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc })); floor.position.y = -.03; floor.renderOrder = 8.5; scene.add(floor); // the painted ground skips depth, so lay some down for the shadows pass
    this.signTextures(); this.sky(); this.landmarks = landmarks(map, scene); campus(scene, Buf, { mark: M.mark, plain: M.plain, both: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) });
    this.utilities(); this.lawn = new Lawn(map, this, scene); this.grove = new Grove(scene);
  }
  // Wooden power poles down one side of the avenues, street lights down the other.
  utilities() {
    this.sigAt = new Map(); for (const s of this.map.signals) { const k = Math.floor(s.x / CHUNK) * 4096 + Math.floor(s.z / CHUNK), l = this.sigAt.get(k); if (l) l.push(s); else this.sigAt.set(k, [s]); }
  }
  // Street pieces, light poles and power lines of one chunk, worked out when it is built.
  chunkUtil(ci, cj) {
    const u = { poles: [], lamps: [], segs: [], sigs: this.sigAt.get(ci * 4096 + cj) || [] }, mine = (x, z) => Math.floor(x / CHUNK) === ci && Math.floor(z / CHUNK) === cj, roads = new Set(), all = []; this.map.vec.near((ci + .5) * CHUNK, (cj + .5) * CHUNK, CHUNK / 2 - 1, (v) => { if (v.t === 'road') all.push(v); });
    all.sort((a, b) => a.r.i - b.r.i || a.i - b.i); for (const s of all) { const { r, i, len } = s, a = r.p[i], b = r.p[i + 1], n = Math.max(1, Math.ceil(len / 60)); roads.add(r); for (let k = 0; k < n; k++) { const t = (k + .5) / n; if (mine(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) u.segs.push([r, i, k / n, (k + 1) / n]); } }
    for (const r of roads) {
      if (r.h || r.c === 6) continue; const p = r.p, wires = r.c === 3 || r.c === 4 || (r.c === 5 && r.i % 3 === 0); let d = 20, dl = 8, last = null;
      for (let i = 0; i + 1 < p.length; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < .05) continue; const dx = (bx - ax) / L, dz = (bz - az) / L;
        if (wires) for (; d < L; d += 44) { const o = r.w / 2 + 2.6, q = { x: ax + dx * d + dz * o, z: az + dz * d - dx * o, a: Math.atan2(dx, dz), last }; if (mine(q.x, q.z)) u.poles.push(q); last = q; } d -= L;
        if (r.c >= 1 && r.c <= 5) for (; dl < L; dl += r.c === 5 ? 62 : 42) { const o = r.w / 2 + 1.6, x = ax + dx * dl - dz * o, z = az + dz * dl + dx * o; if (mine(x, z)) u.lamps.push([x, z, Math.atan2(dz, -dx)]); } dl -= L;
      }
    } return u;
  }
  signTextures() {
    this.signMats = new Set();
    this.poiAt = new Map(); for (const p of this.map.poi) { const s = p.sign || p, k = Math.floor(s.x / CHUNK) * 4096 + Math.floor(s.z / CHUNK); (this.poiAt.get(k) || this.poiAt.set(k, []).get(k)).push(p); }
  }
  // One texture per chunk holds that chunk's shop signs.
  signSheet(names) {
    const BG = [['#c8202f', '#fff'], ['#1d4e89', '#fff'], ['#f6c12e', '#7a1420'], ['#fffaf0', '#c8202f'], ['#0f7a5a', '#fff'], ['#f0592a', '#fff8dc'], ['#fffaf0', '#1d4e89'], ['#6b2a78', '#ffe28a'], ['#12313a', '#6fe3d6']], at = new Map(), rows = Math.ceil(names.length / 2), W = 1024, H = rows * 97;
    const c = canvas(W, H, (g) => { g.textAlign = 'center'; g.textBaseline = 'middle'; names.forEach((n, i) => { const x = (i % 2) * 512, y = Math.floor(i / 2) * 97, b = brandOf(n) || BG[Math.floor(hash(n.length, n.charCodeAt(0) + n.charCodeAt(n.length - 1)) * BG.length)]; g.fillStyle = b[0]; g.fillRect(x, y, 511, 96); g.strokeStyle = b[1]; g.lineWidth = 4; g.strokeRect(x + 7, y + 7, 497, 82); g.fillStyle = b[1]; let f = 52; do g.font = `${f}px Bungee, Impact, sans-serif`; while (g.measureText(n).width > 462 && --f > 14); g.fillText(n, x + 256, y + 51); at.set(n, [x / W, 1 - (y + 96) / H, (x + 511) / W, 1 - y / H]); }); });
    const t = tex(c, false), m = new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .1 }); this.signMats.add(m); return { m, at };
  }
  // Is there a twin carriageway just across on this side? Then it is a median, with no sidewalk.
  median(r, a, b, sd) {
    if (!r.one || r.c < 1 || r.c > 4) return false; const k = a[0] + ',' + a[1] + ',' + sd; this.meds ||= new Map(); if (this.meds.has(k)) return this.meds.get(k); const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; let hit = false;
    this.map.segs.near(x, z, 34, (q) => { if (hit || q.r === r || !q.r.one || q.r.c > 4 || q.dx * dx + q.dz * dz > -.9) return; const t = (x - q.ax) * q.dx + (z - q.az) * q.dz; if (t < -4 || t > q.len + 4) return; const o = -((q.ax + q.dx * t - x) * dz) + (q.az + q.dz * t - z) * dx; if (o * sd > 0 && Math.abs(o) - r.w / 2 - q.hw < 17) hit = true; }); this.meds.set(k, hit); return hit;
  }
  build(ci, cj) {
    const map = this.map, x0 = ci * CHUNK, z0 = cj * CHUNK, g = new THREE.Group(), R = rng(ci * 7919 + cj * 104729 + 5), u = this.chunkUtil(ci, cj);
    const low = new Buf(), land = new Buf(), water = new Buf(), walk = new Buf(1), lot = new Buf(1), curb = new Buf(1), road = new Buf(1), mark = new Buf(), deck = new Buf(1), dmark = new Buf(), plain = new Buf(), flat = new Buf(), tile = new Buf(1), tenants = new Buf(1), fac = { house: new Buf(1, 1), apt: new Buf(1, 1), shop: new Buf(1, 1), ware: new Buf(1, 1), tilt: new Buf(1, 1), school: new Buf(1, 1) }, cols = [];
    const mine = (x, z) => Math.floor(x / CHUNK) === ci && Math.floor(z / CHUNK) === cj;
    const things = []; map.vec.near(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK / 2 - 1, (v) => things.push(v));
    for (const v of things) { // a big polygon belongs to the chunk holding its first vertex (or the nearest edge of the city)
      if (v.t !== 'land') continue; const f = v.o.p[0]; if (!mine(f[0], f[1])) continue;
      if (v.t === 'land') land.poly(v.o.p, 0, [K.park, K.lot, K.pave, K.dirt, K.pool, K.sand, K.wood][v.o.k]);
    }
    // streets
    const lat = (r, i) => { const p = r.p, a = p[Math.max(0, i - 1)], b = p[i], c = p[Math.min(p.length - 1, i + 1)]; let d1x = b[0] - a[0], d1z = b[1] - a[1], d2x = c[0] - b[0], d2z = c[1] - b[1]; const l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z); if (l1) { d1x /= l1; d1z /= l1; } if (l2) { d2x /= l2; d2z /= l2; } if (!l1) { d1x = d2x; d1z = d2z; } if (!l2) { d2x = d1x; d2z = d1z; } let mx = -(d1z + d2z), mz = d1x + d2x; const m = Math.hypot(mx, mz) || 1; mx /= m; mz /= m; const k = 1 / Math.max(.5, mx * -d1z + mz * d1x); return [mx * k, mz * k]; };
    for (const [r, i, t0, t1] of u.segs) {
      const a = r.p[i], b = r.p[i + 1], la = lat(r, i), lb = lat(r, i + 1), ha = r.h ? r.h[i] : 0, hb = r.h ? r.h[i + 1] : 0, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      const P = (t, o) => { const lx = la[0] + (lb[0] - la[0]) * t, lz = la[1] + (lb[1] - la[1]) * t; return [a[0] + (b[0] - a[0]) * t + lx * o, ha + (hb - ha) * t, a[1] + (b[1] - a[1]) * t + lz * o]; };
      const strip = (B, o0, o1, k, y = 0, s0 = t0, s1 = t1) => { const q = [P(s0, o0), P(s1, o0), P(s1, o1), P(s0, o1)]; if (y) for (const v of q) v[1] += y; B.quadUp(...q, k); };
      const hi = ha > .05 || hb > .05, w = r.w / 2, kc = r.c <= 1 || (r.c === 7) ? K.hwy : r.c === 6 ? K.serv : K.road, my = hi ? .05 : 0, MK = hi ? dmark : mark;
      const LW = (r.w - (r.c === 0 ? 2.5 : r.c === 6 ? 0 : 1)) / r.lanes, NO = [0, 0, 0, 0, 0, -100];
      if (hi) {
        const y = (r.i % 7) * .006; deck.along([a[0], a[1], dx, dz, 1 / LW, r.lanes / 2]); strip(deck, -w, w, kc, y); deck.along(null);
        for (const s of [-1, 1]) { const A = P(t0, s * w), Bq = P(t1, s * w), mx = (A[0] + Bq[0]) / 2, mz = (A[2] + Bq[2]) / 2, my2 = (A[1] + Bq[1]) / 2; if (my2 < .5) continue; let inside = false; map.segs.near(mx, mz, 1, (q) => { if (q.r === r || inside) return; const t = (mx - q.ax) * q.dx + (mz - q.az) * q.dz; if (t < 0 || t > q.len) return; if (Math.abs((mx - q.ax) * -q.dz + (mz - q.az) * q.dx) < q.hw + .4 && Math.abs(q.ha + (q.hb - q.ha) * t / q.len - my2) < 1.2) inside = true; });
          const lo = (h) => (r.br ? h - 1.1 : h < 3.2 ? 0 : h - 1.3), top = inside ? 0 : .85; const [p, q] = s > 0 ? [Bq, A] : [A, Bq]; deck.wall(p[0], p[2], q[0], q[2], lo(q[1]), q[1] + top, K.conc, 0, 0, 0, 0, p[1] + top, lo(p[1])); if (!inside) deck.wall(q[0], q[2], p[0], p[2], p[1], p[1] + top, K.conc, 0, 0, 0, 0, q[1] + top, q[1]); }
        const mid = P((t0 + t1) / 2, 0); if (mid[1] > (r.br ? .9 : 4.2)) { const uq = [P(t0, -w), P(t1, -w), P(t1, w), P(t0, w)].map((v) => [v[0], v[1] - 1.3, v[2]]); // underside
          for (const [p, q, s] of [[uq[0], uq[1], uq[2]], [uq[0], uq[2], uq[3]]]) for (const v of (q[0] - p[0]) * (s[2] - p[2]) - (q[2] - p[2]) * (s[0] - p[0]) > 0 ? [p, q, s] : [p, s, q]) deck.v(v[0], v[1], v[2], 0, -1, 0, r.br ? K.under : K.conc, -100, v[0] * dx + v[2] * dz);
          let ok = true; map.segs.near(mid[0], mid[2], 2, (q) => { if (q.r === r || q.ha > mid[1] - 2) return; const t = clamp((mid[0] - q.ax) * q.dx + (mid[2] - q.az) * q.dz, 0, q.len); if (Math.hypot(mid[0] - q.ax - t * q.dx, mid[2] - q.az - t * q.dz) < q.hw + 1) ok = false; });
          if (ok && r.br && map.isWater(mid[0], mid[2])) { const W4 = (s0, s1, o0, o1) => [[s0, o0], [s1, o0], [s1, o1], [s0, o1]].map(([s, o]) => [mid[0] + dx * s - dz * o, mid[2] + dz * s + dx * o]); prism(low, W4(-.9, .9, -w * .86, w * .86), mid[1] - 2.2, mid[1] - 1.15, K.conc); for (const o of w > 6 ? [-w * .6, 0, w * .6] : [-w * .5, w * .5]) prism(low, W4(-.75, .75, o - .75, o + .75), -3, mid[1] - 2.2, K.conc); } else if (ok) { const s = .7, c = [[-s, -s], [s, -s], [s, s], [-s, s]]; for (let k = 0; k < 4; k++) { const A = c[k], B = c[(k + 1) % 4]; deck.wall(mid[0] + A[0], mid[2] + A[1], mid[0] + B[0], mid[2] + B[1], 0, mid[1] - 1.2, K.conc); } } }
      } else {
        if (r.c === 6 && r.w === 4.8) { // parking aisle: paved apron, striped stalls, some of them taken
          strip(lot.along(NO), -8.4, 8.4, K.apron); for (let s = Math.ceil(t0 * L / 2.8) * 2.8; s < t1 * L; s += 2.8) for (const sd of [-1, 1]) { const q = P(s / L, sd * 5), e = P(s / L, sd * 7.6); if ((map.at(e[0], e[2]) & 7) || map.at(q[0], q[2]) & 5) continue; strip(mark, Math.min(sd * 2.6, sd * 7.4), Math.max(sd * 2.6, sd * 7.4), K.white, 0, s / L, (s + .1) / L); const m = P((s + 1.45) / L, sd * 5); if (s + 2.8 < t1 * L && R() < .42 && map.free(m[0], m[2], 1.2)) (g.userData.parked ||= []).push({ x: m[0], z: m[2], a: Math.atan2(-dz, dx) + (R() < .5 ? Math.PI : 0), k: R(), used: false }); }
        }
        if (r.c >= 2 && r.c <= 5) { walk.along([a[0], a[1], dx, dz, 1, 0]); const mL = this.median(r, a, b, -1), mR = this.median(r, a, b, 1); strip(walk, mL ? -w : -w - 2.1, mR ? w : w + 2.1, K.walk); strip(curb.along(NO), -w - .05, w + .05, K.gutter); strip(curb, -w - .3, -w - .05, K.curb); strip(curb, w + .05, w + .3, K.curb); }
        strip(road.along(r.c === 6 && r.w < 6 ? NO : [a[0], a[1], dx, dz, 1 / LW, r.lanes / 2]), -w, w, kc); road.along(NO);
        for (const [e, h, k] of [[a, t0 === 0 && i === 0, 0], [b, t1 === 1 && i === r.p.length - 2, 1]]) if (h && r.c !== 6) for (let q = 0; q < 10; q++) { const a0 = q * .6283, a1 = a0 + .6283; road.up([e[0], 0, e[1]], [e[0] + Math.cos(a0) * w, 0, e[1] + Math.sin(a0) * w], [e[0] + Math.cos(a1) * w, 0, e[1] + Math.sin(a1) * w], kc); }
      }
      // paint, kept clear of junctions
      if (r.c === 6 && r.lanes !== 9) continue;
      const nA = map.nodes.get(nodeKey(a[0], a[1])), nB = map.nodes.get(nodeKey(b[0], b[1])), ra = nA && (nA.deg > 2 || nA.sig) && r.c > 0 ? nA.r + 3.5 : 0, rb = nB && (nB.deg > 2 || nB.sig) && r.c > 0 ? nB.r + 3.5 : 0, s0 = Math.max(t0 * L, ra), s1 = Math.min(t1 * L, L - rb);
      const line = (o, k, wd = .13) => { if (s1 > s0) strip(MK, o - wd / 2, o + wd / 2, k, my, s0 / L, s1 / L); }, dash = (o, k) => { for (let s = Math.ceil(s0 / 10) * 10; s + 3 < s1; s += 10) strip(MK, o - .07, o + .07, k, my, s / L, (s + 3) / L); };
      if (r.lanes === 9) { dash(0, K.white); line(-w + 1.5, K.white, .6); line(w - 1.5, K.white, .6); continue; }
      const lw = (r.w - (r.c === 0 ? 2.5 : 1)) / r.lanes, off = -(r.lanes * lw) / 2;
      if (r.one || r.c === 7) { for (let k = 1; k < r.lanes; k++) dash(off + k * lw, K.white); if (r.c !== 5) { line(off, K.yellow); line(-off, K.white); } }
      else if (r.c <= 4) { line(-.14, K.yellow, .1); line(.14, K.yellow, .1); const h = Math.floor(r.lanes / 2); for (let k = 1; k < h; k++) { dash(k * lw, K.white); dash(-k * lw, K.white); } }
      if (r.c >= 1 && r.c <= 5) for (const [n, at, dir, hit] of [[nA, ra, -1, t0 === 0], [nB, L - rb, 1, t1 === 1]]) if (hit && n && n.sig && L > ra + rb + 6) { // stop bar and zebra
        const s = at / L, f = 1 / L; strip(MK, r.one ? -w + .4 : dir > 0 ? .2 : -w + .4, r.one ? w - .4 : dir > 0 ? w - .4 : -.2, K.white, my, s - (dir > 0 ? .5 : 0) * f, s + (dir > 0 ? 0 : .5) * f); for (let o = -w + .5; o < w - .5; o += 1.2) strip(MK, o, o + .55, K.white, my, s + dir * f * .8, s + dir * f * 3); }
    }
    const rails = []; for (const p of map.rail) for (let i = 0; i + 1 < p.length; i++) if (mine((p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2)) rails.push([p[i], p[i + 1]]);
    for (const [a, b] of rails) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, S = (o0, o1, k, B) => B.quadUp([a[0] + nx * o0, 0, a[1] + nz * o0], [b[0] + nx * o0, 0, b[1] + nz * o0], [b[0] + nx * o1, 0, b[1] + nz * o1], [a[0] + nx * o1, 0, a[1] + nz * o1], k); S(-2, 2, K.dirt, lot.along([0, 0, 0, 0, 0, -100])); S(-.8, -.66, K.hwy, mark); S(.66, .8, K.hwy, mark); }
    // bridges: a slab you can see from the side, and a rail on each edge
    { const F = (map.raster(ci, cj) || {}).field; if (F) for (const q of F.spans) { const { a, b, half, c } = q, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < (q.sea ? .5 : 2) || !mine((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue; const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, e = q.sea ? .15 : 2.9, at = (s, o) => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o], W = (s0, s1, o0, o1) => [at(s0, o0), at(s1, o0), at(s1, o1), at(s0, o1)], conc = C(0xbfb9ab), H = half + .1; prism(fac.shop, W(-e, L + e, -H, H), -.95, -.06, conc); if (q.sea) { prism(low, W(-.1, L + .1, -H, H), -1, -.1, conc); if (L > 12) for (const o of H > 6 ? [-H * .7, 0, H * .7] : [-H * .6, H * .6]) prism(low, W(L / 2 - .55, L / 2 + .55, o - .55, o + .55), -3, -.9, conc); }
      for (const sd of [-1, 1]) { const o = at(L / 2, sd * (H + 1.1)); if (map.at(o[0], o[1]) & 2) continue; const s0 = sd * (H - .3), s1 = sd * H; if (c <= 4) { prism(fac.shop, W(-e, L + e, s0, s1), -.2, .5, conc); prism(fac.shop, W(-e, L + e, sd * (H - .36), sd * (H + .06)), .82, .98, C(0xd2ccbe)); for (let s = -e + .4; s < L + e; s += 2.2) prism(fac.shop, W(s, s + .34, s0, s1), .5, .82, conc); } else { prism(fac.shop, W(-e, L + e, s0, s1), -.2, .18, conc); for (const y of [.55, .98]) prism(plain, W(-e, L + e, sd * (H - .19), sd * (H - .12)), y, y + .07, C(0x9aa3a6)); for (let s = -e; s <= L + e + .01; s += (L + 2 * e) / Math.max(1, Math.round((L + 2 * e) / 2.4))) prism(plain, W(s - .04, s + .04, sd * (H - .2), sd * (H - .11)), .1, 1.05, C(0x9aa3a6)); }
        if (!(map.banks ||= new Set()).has(ci + ',' + cj + ',' + a[0] + sd)) { map.banks.add(ci + ',' + cj + ',' + a[0] + sd); const p0 = at(-e, s1), p1 = at(L + e, s1); map.walls.add(p0[0], p0[1], p1[0], p1[1], { ax: p0[0], az: p0[1], bx: p1[0], bz: p1[1], h: 1.45, two: true }); } } } }
    // private docks and fishing piers
    for (const p of map.piers) for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i + 1]; if (!mine((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, W = (s0, s1, o0, o1) => [[s0, o0], [s1, o0], [s1, o1], [s0, o1]].map(([s, o]) => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o]); prism(low, W(-.4, L + .4, -1.1, 1.1), -.22, .02, K.dock); for (let s = 1; s < L; s += 4.5) for (const o of [-1.05, 1.05]) prism(low, W(s - .13, s + .13, o - .13, o + .13), -3, .75, C(0x6f6152)); }
    // Metrorail and Metromover guideways on their columns
    for (const { k, p } of map.guide) for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i + 1]; if (!mine((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .3) continue; const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, y = k ? 7.6 : 8.4, hw = k ? 1.6 : 2.1, W = (s0, s1, o0, o1) => [[s0, o0], [s1, o0], [s1, o1], [s0, o1]].map(([s, o]) => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o]); prism(plain, W(-.2, L + .2, -hw, hw), y - 1.1, y, K.conc); for (const o of [-hw, hw - .25]) prism(plain, W(-.2, L + .2, o, o + .25), y, y + .75, K.conc); for (const o of [-.8, .62]) prism(plain, W(0, L, o, o + .18), y, y + .16, C(0x55565a));
      const n = Math.round(L / 26), at = n ? Array.from({ length: n }, (_, q) => (q + .5) * L / n) : L > 11 ? [L / 2] : []; for (const s of at) { const c = [a[0] + dx * s, a[1] + dz * s]; if (map.at(c[0], c[1]) & 3) continue; prism(plain, W(s - .7, s + .7, -hw * .95, hw * .95), y - 2, y - 1.1, K.conc); prism(plain, W(s - .75, s + .75, -.75, .75), 0, y - 2, K.conc); cols.push([c[0], c[1], .85]); } }
    // buildings, on paved lots where there is business
    const bs = []; map.blds.near(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK / 2, (b) => { if (mine(b.cx, b.cz)) bs.push(b); });
    for (const b of bs) {
      const P = b.p, h0 = hash(b.cx, b.cz), h1 = hash(b.cz, b.cx + 3), pick = (a) => a[Math.floor(h0 * a.length)], n = P.length; if (b.skip) continue; if (b.tower) { const o = obb(P), e = 9, W = (s, t) => [s * o.ux - t * o.uz, 0, s * o.uz + t * o.ux]; land.quadUp(W(o.a0 - e, o.b0 - e), W(o.a1 + e, o.b0 - e), W(o.a1 + e, o.b1 + e), W(o.a0 - e, o.b1 + e), K.apron); continue; }
      if ((b.ty === 1 || b.ty === 2 || b.ty === 3) && areaOf(P) > 150 && !b.vicky) { const o = obb(P), e = b.ty === 1 ? 7 : 15, W = (s, t) => [s * o.ux - t * o.uz, 0, s * o.uz + t * o.ux]; land.quadUp(W(o.a0 - e, o.b0 - e), W(o.a1 + e, o.b0 - e), W(o.a1 + e, o.b1 + e), W(o.a0 - e, o.b1 + e), K.apron); }
      const S = styleOf(b); if (b.ty === 6) { S.wall = C([0xf1e6cf, 0xeadbc0, 0xf4efe2][Math.floor(hash(b.school.p[0][0], 1) * 3)]); S.band = 0; S.clad = 0; S.acc = b.school.acc; S.seed = hash(b.school.p[0][0], 7); } if (b.big) { S.band = 1 + Math.floor(S.h(50) * 2); } if (b.vicky) { S.wall = C(0xf4f1ea); S.trim = C(0xf4f1ea); S.clad = 0; S.band = 0; S.acc = 0; } const c = S.wall;
      if (b.ty === 4) { const y = b.h; plain.poly(P, y, K.white); { const under = new Buf(); under.poly(P, y - .7, K.white); for (let q = 0; q < under.p.length; q += 9) for (const o of [0, 6, 3]) plain.v(under.p[q + o], under.p[q + o + 1], under.p[q + o + 2], 0, -1, 0, C(0xf4f4ee)); const o = obb(P); if (o && o.A < 1500) for (let s = o.a0 + 2.5; s < o.a1 - 1; s += 4.5) for (let t = o.b0 + 2; t < o.b1 - 1; t += 4.5) { const X = s * o.ux - t * o.uz, Z = s * o.uz + t * o.ux; if (inPoly(X, Z, P)) (g.userData.cans ||= []).push([X, Z, y - .74]); } } for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n]; plain.wall(a[0], a[1], q[0], q[1], y - .7, y, C(0xc8344a)); plain.wall(q[0], q[1], a[0], a[1], y - .7, y, K.white); plain.wall(a[0], a[1], a[0] + .3, a[1] + .3, 0, y, K.conc); plain.wall(a[0] + .3, a[1] + .3, a[0], a[1], 0, y, K.conc); } continue; }
      let hip = null; if (b.ty === 0 && b.h < 6 && S.roof > .84) { /* flat roof with a parapet */ } else if (b.ty === 0 || (b.ty === 1 && b.h < 11)) { const o = obb(P); if (o && o.A < 900 && areaOf(P) / o.A > .7) hip = o; }
      const eave = hip ? Math.max(2.7, b.h - 1.3) : b.h, B = b.ty === 0 || b.ty === 5 ? fac.house : b.ty === 1 ? fac.apt : b.ty === 6 ? fac.school : b.ty === 3 ? (h1 < .4 && !b.big ? fac.ware : fac.tilt) : fac.shop, fl = b.ty === 3 ? 1 : Math.max(1, Math.round(eave / (b.ty === 2 ? 4.4 : b.ty === 6 ? 3.9 : 3.2))), bay = b.big ? 1e9 : b.ty === 3 ? 10 : b.ty === 2 || b.ty === 6 ? 8 : 6; B.sv = [S.seed, S.clad, S.acc, S.band];
      for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n], L = Math.hypot(q[0] - a[0], q[1] - a[1]), k = Math.round(L / bay), s = Math.floor(hash(a[0], a[1]) * 40) * 7; k ? B.wall(a[0], a[1], q[0], q[1], 0, eave, c, s, s + k, 0, fl) : B.wall(a[0], a[1], q[0], q[1], 0, eave, c, -100, -100); }
      if (hip) {
        const o = hip, e = .55, y = eave - .05; let { a0, a1, b0, b1 } = o; a0 -= e; a1 += e; b0 -= e; b1 += e; const W = (s, t, yy) => [s * o.ux - t * o.uz, yy, s * o.uz + t * o.ux], lx = a1 - a0, lz = b1 - b0, gable = b.ty === 0 && S.roof > .5, rise = Math.min(lx, lz) * (b.ty === 0 ? .15 + S.h(9) * .13 : .19), top = y + rise, rc = ROOF[Math.floor(h1 * ROOF.length)], m = gable ? 0 : Math.min(lx, lz) / 2; b.top = top;
        const r0 = lx > lz ? W(a0 + m, (b0 + b1) / 2, top) : W((a0 + a1) / 2, b0 + m, top), r1 = lx > lz ? W(a1 - m, (b0 + b1) / 2, top) : W((a0 + a1) / 2, b1 - m, top), A = W(a0, b0, y), Bb = W(a1, b0, y), Cc = W(a1, b1, y), D = W(a0, b1, y);
        if (lx > lz) { if (!gable) { tile.up(A, D, r0, rc); tile.up(Bb, Cc, r1, rc); } tile.quadUp(A, Bb, r1, r0, rc); tile.quadUp(D, Cc, r1, r0, rc); } else { if (!gable) { tile.up(A, Bb, r0, rc); tile.up(D, Cc, r1, rc); } tile.quadUp(A, D, r1, r0, rc); tile.quadUp(Bb, Cc, r1, r0, rc); }
        { const ring = [A, Bb, Cc, D]; for (let i = 0; i < 4; i++) { const p = ring[i], q = ring[(i + 1) % 4]; B.wall(p[0], p[2], q[0], q[2], y - .2, y + .03, S.trim, -100, -100); } for (const t of [[A, Bb, Cc], [A, Cc, D]]) for (const p of t) B.v(p[0], y - .19, p[2], 0, -1, 0, C(0xe9e5da), -100, -100); }
        if (gable) { const o1 = hip, G0 = (s, t, yy) => W(s, t, yy), ends = lx > lz ? [[[o1.a0, o1.b0], [o1.a0, o1.b1], [o1.a0, (b0 + b1) / 2]], [[o1.a1, o1.b1], [o1.a1, o1.b0], [o1.a1, (b0 + b1) / 2]]] : [[[o1.a1, o1.b0], [o1.a0, o1.b0], [(a0 + a1) / 2, o1.b0]], [[o1.a0, o1.b1], [o1.a1, o1.b1], [(a0 + a1) / 2, o1.b1]]]; for (const [p, q, r] of ends) { const a = G0(...p, y), d = G0(...q, y), e = G0(...r, top - .06), L = Math.hypot(d[0] - a[0], d[2] - a[2]) || 1; let nx = (d[2] - a[2]) / L, nz = -(d[0] - a[0]) / L; if (nx * (a[0] - b.cx) + nz * (a[2] - b.cz) < 0) { nx = -nx; nz = -nz; } const cr = (d[0] - a[0]) * nz - (d[2] - a[2]) * nx > 0; for (const v of cr ? [a, d, e] : [d, a, e]) B.v(v[0], v[1], v[2], nx, 0, nz, S.band === 3 ? ACCENTS[S.acc] : c, -100, -100); } }
      } else {
        if (b.ty === 0) for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n], L = Math.hypot(q[0] - a[0], q[1] - a[1]); if (L < .6) continue; const dx = (q[0] - a[0]) / L, dz = (q[1] - a[1]) / L, w = (s, v) => [a[0] + dx * s + dz * v, a[1] + dz * s - dx * v]; prism(B, [w(-.14, -.05), w(L + .14, -.05), w(L + .14, .14), w(-.14, .14)], b.h - .3, b.h + .05, S.trim); }
        const rc = b.ty === 0 ? K.conc : C(h1 < .5 ? 0xd8d5cc : 0xb8b4aa); flat.poly(P, b.h - (b.ty === 5 ? 0 : .45), rc);
        for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n]; B.wall(q[0], q[1], a[0], a[1], b.h - .5, b.h, c, -100, -100); }
        if (b.ty === 2 || b.ty === 3 || b.ty === 1 || b.ty === 6) for (let k = 0; k < Math.min(8, areaOf(P) / 350); k++) { const x = b.box[0] + R() * (b.box[2] - b.box[0]), z = b.box[1] + R() * (b.box[3] - b.box[1]); if (!inPoly(x, z, P)) continue; const s = 1.1, c4 = [[-s, -s], [s, -s], [s, s], [-s, s]], y = b.h + .9; for (let q = 0; q < 4; q++) plain.wall(x + c4[q][0], z + c4[q][1], x + c4[(q + 1) % 4][0], z + c4[(q + 1) % 4][1], b.h - .45, y, K.conc); plain.poly(c4.map(([i, j]) => [x + i, z + j]), y, K.pave); }
      }
      if (b.ty === 0) houseParts(map, b, S, B, tile, cols, h0, eave); else if (b.ty === 1) apartmentParts(map, b, S, B, tile, fl, eave, hip); else if (b.ty === 2 && b.h > 3.2) shopParts(map, b, S, B, tile, tenants, fl, eave, cols, (this.poiAt.get(ci * 4096 + cj) || []).filter((p) => p.sign));
      // driveway, and often a car on it
      if (b.ty === 0 && h1 < .8) { const f = map.nearestSeg(b.cx, b.cz, 34, (s) => s.r.c === 5 || s.r.c === 4); if (f) { const s = f.s, t = clamp((b.cx - s.ax) * s.dx + (b.cz - s.az) * s.dz + (h0 - .5) * 7, 0, s.len), ex = s.ax + s.dx * t, ez = s.az + s.dz * t, sd = Math.sign((b.cx - ex) * -s.dz + (b.cz - ez) * s.dx), nx = -s.dz * sd, nz = s.dx * sd, l0 = s.hw, l1 = Math.max(l0 + 5, f.d - 3), hw = 2.6;
        (g.userData.drives ||= []).push([ex, ez, nx, nz, l0, l1, b]); walk.along([ex, ez, nx, nz, 1, 0]).quadUp([ex + nx * l0 + s.dx * hw, 0, ez + nz * l0 + s.dz * hw], [ex + nx * l1 + s.dx * hw, 0, ez + nz * l1 + s.dz * hw], [ex + nx * l1 - s.dx * hw, 0, ez + nz * l1 - s.dz * hw], [ex + nx * l0 - s.dx * hw, 0, ez + nz * l0 - s.dz * hw], K.drive);
        const cx = ex + nx * (s.hw + 5), cz = ez + nz * (s.hw + 5); if (h0 < .62 && map.free(cx, cz, 1.6)) (g.userData.parked ||= []).push({ x: cx, z: cz, a: Math.atan2(-nx, -nz), k: h0, used: false }); } }
    }
    for (const k in fac) fac[k].sv = [0, 0, 0, 0]; { const tm = tenantMat(); this.signMats.add(tm); const t = tenants.mesh(tm); if (t) g.add(t); }
    const props = (g.userData.props = new THREE.Group()), propPosts = dress(this, g, { ci, cj, bs, segs: u.segs, fac, plain, mark, R, bulb: M.bulb, Buf, group: props, places: (run) => placesIn(this, g, { W: this, ci, cj, bs, fac, plain, Buf, group: props, run, posts: cols }) }); g.add(props); for (const q of BUSES) if (mine(q[0], q[1])) (g.userData.parked ||= []).push({ x: q[0], z: q[1], a: q[2], k: .5, used: false, kind: 'bus' });
    // trees
    const T = { royal: [], coco: [], sabal: [], shade: [], flamb: [] }, plant = (x, z, big) => { if (!map.free(x, z, 1.4) || (g.userData.parked || []).some((k) => Math.abs(k.x - x) < 4 && Math.abs(k.z - z) < 4)) return; const q = R(), k = big ? 'royal' : q < .2 ? 'royal' : q < .45 ? 'coco' : q < .68 ? 'sabal' : q < .96 ? 'shade' : 'flamb'; T[k].push([x, z, R() * 6.28, .75 + R() * .5]); };
    for (const [r, i, t0, t1] of u.segs) if (r.c >= 1 && r.c <= 5 && !r.h) { const a = r.p[i], b = r.p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, st = r.c === 5 ? 21 : 15; for (let s = t0 * L + R() * st; s < t1 * L; s += st * (.7 + R() * .7)) for (const sd of [-1, 1]) if (R() < .62) { const o = sd * (r.w / 2 + 3.6 + R() * (r.c === 5 ? 3 : 1)); plant(a[0] + dx * s - dz * o, a[1] + dz * s + dx * o, r.c <= 3); } }
    for (const v of things) if (v.t === 'land' && v.o.k === 0 || (v.t === 'land' && v.o.k === 6)) { const p = v.o.p; let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9; for (const q of p) { ax = Math.min(ax, q[0]); bx = Math.max(bx, q[0]); az = Math.min(az, q[1]); bz = Math.max(bz, q[1]); } ax = Math.max(ax, x0); az = Math.max(az, z0); bx = Math.min(bx, x0 + CHUNK); bz = Math.min(bz, z0 + CHUNK); for (let k = 0; k < Math.min(90, (bx - ax) * (bz - az) / 420); k++) { const x = ax + R() * (bx - ax), z = az + R() * (bz - az); if (inPoly(x, z, p)) plant(x, z); } }
    bay(map, g, ci, cj, (map.raster(ci, cj) || {}).field, R); beach(map, g, { ci, cj, F: (map.raster(ci, cj) || {}).field, group: props, R, posts: cols, plant: (k, x, z) => { if (map.free(x, z, 1.4)) T[k].push([x, z, R() * 6.28, .85 + R() * .5]); } });
    const inst = (geo, mat, list, sh, fn) => { if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length), d = this.dummy; list.forEach((q, i) => { d.position.set(q[0], 0, q[1]); d.rotation.set(0, q[2] || 0, 0); d.scale.setScalar(q[3] || 1); if (fn) fn(d, q); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.castShadow = sh; m.computeBoundingSphere(); g.add(m); return m; };
    g.userData.lod = []; const grow = (k, list) => { // near and far versions share their placement
      if (k === 'shade') { SHADE.forEach((s, i) => grow(s, list.filter((q, n) => n % 3 === i))); return; } if (!list.length) return;
      const far = inst(TREES[k][1], farMat, list, false); far.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => { const h = hash(q[0], q[1]), l = .82 + h * .36; return [l * (.92 + hash(q[1], q[0]) * .2), l, l * .92]; })), 3); g.userData.lod.push([k, far]); this.grove.dirty = true; };
    for (const k in T) grow(k, T[k]);
    const poles = u.poles.filter((q) => { if (q.last) q.last.ok ??= !(map.at(q.last.x, q.last.z) & 7); return (q.ok ??= !(map.at(q.x, q.z) & 7)); }); inst(this.geo.pole, vmat, poles.map((q) => [q.x, q.z, q.a]), true);
    const W = []; for (const q of poles) if (q.last && q.last.ok && Math.hypot(q.x - q.last.x, q.z - q.last.z) < 60) for (const [o, y, sag] of [[-1.1, 9.98, .7], [0, 9.98, .7], [1.1, 9.98, .7], [.2, 7.3, .9]]) { const e = (p, s) => [p.x + Math.cos(p.a) * o * s, p.z - Math.sin(p.a) * o * s], A = e(q.last, 1), B = e(q, 1); for (let k = 0; k < 6; k++) for (const t of [k / 6, (k + 1) / 6]) W.push(A[0] + (B[0] - A[0]) * t, y - 4 * sag * t * (1 - t), A[1] + (B[1] - A[1]) * t); }
    if (W.length) { const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(W), 3)); g.add(new THREE.LineSegments(wg, M.wire)); }
    const lamps = u.lamps.filter((q) => !(map.at(q[0], q[1]) & 7)); inst(this.geo.lamp, vmat, lamps, false); inst(this.lampHeads, M.bulb, lamps, false, (d, q) => { d.position.set(q[0] + Math.sin(q[2]) * 2.4, 8.32, q[1] + Math.cos(q[2]) * 2.4); });
    const cans = g.userData.cans || []; inst(this.can ||= new THREE.BoxGeometry(.7, .06, .7), M.bulb, cans, false, (d, q) => { d.position.set(q[0], q[2], q[1]); d.rotation.y = 0; d.scale.setScalar(1); }); const gl = inst(this.disc, M.glow, [...lamps, ...cans.map((q) => [q[0], q[1] - 2.4, 0])], false, (d, q) => { d.position.set(q[0] + Math.sin(q[2]) * 2.4, .06, q[1] + Math.cos(q[2]) * 2.4); }); if (gl) { gl.renderOrder = 8; g.userData.glow = gl; }
    // traffic signals: a mast arm on the near right corner, heads coloured by phase
    const S = []; for (const s of u.sigs) { if (s.n && s.n.y > .5) continue; const o = s.w / 2 + 1.4; for (const f of [0, Math.PI]) { const a = s.a + f, dx = Math.cos(a), dz = Math.sin(a); S.push([s.x - dz * o + dx * o, s.z + dx * o + dz * o, Math.atan2(dz, -dx) + Math.PI, 1, s.g, a]); if (s.n && s.n.out.every((e) => e.r.one)) break; } }
    const vis = S.filter((q) => !(map.at(q[0], q[1]) & 5)); inst(this.geo.sig, vmat, vis, true);
    for (const gr of [0, 1]) for (let l = 0; l < 3; l++) inst(this.lampDot ||= new THREE.CircleGeometry(.13, 10), this.sigMat[gr][l], vis.filter((q) => q[4] === gr).flatMap((q) => [.55, .95].map((f) => [...q, f])), false, (d, q) => { const A = q[2], r = 7 * q[6]; d.position.set(q[0] - Math.sin(A) * r - Math.cos(q[5]) * .19, 6.08 - l * .32, q[1] - Math.cos(A) * r - Math.sin(q[5]) * .19); d.rotation.set(0, Math.atan2(-Math.cos(q[5]), -Math.sin(q[5])), 0); });
    map.posts.set(ci * 4096 + cj, [...Object.values(T).flat().map((q) => [q[0], q[1], .28]), ...poles.map((q) => [q.x, q.z, .2]), ...lamps.map((q) => [q[0], q[1], .13]), ...vis.map((q) => [q[0], q[1], .17]), ...propPosts, ...cols]);
    // shop signs
    const signed = (this.poiAt.get(ci * 4096 + cj) || []).filter((p) => p.sign && !p.custom), sheet = signed.length ? this.signSheet([...new Set(signed.map((p) => p.name))]) : null, sb = new Buf(1), one = C(0xffffff);
    for (const p of signed) { const s = p.sign, e = sheet.at.get(p.name), w = clamp(s.len * .8, 3.6, 11), h = w * .1875, top = s.up || (() => { let t = s.h; map.blds.near(s.x - s.nx, s.z - s.nz, .5, (b) => { if (inPoly(s.x - s.nx, s.z - s.nz, b.p)) t = b.h; }); return t; })(), y = clamp(top - h - .45, 2.5, 7), tx = -s.nz, tz = s.nx, cx = s.x + s.nx * .16, cz = s.z + s.nz * .16; sb.wall(cx - tx * w / 2, cz - tz * w / 2, cx + tx * w / 2, cz + tz * w / 2, y, y + h, one, e[2], e[0], e[1], e[3]);
      if (['restaurant', 'cafe', 'bakery', 'fast_food'].includes(p.kind)) { const A = C(0xc8344a); for (let k = 0; k < 6; k++) { const a = -1.8 + k * .6, q = (o, d, y) => [cx + tx * o + s.nx * d, y, cz + tz * o + s.nz * d]; plain.quadUp(q(a, 0, 2.5), q(a + .6, 0, 2.5), q(a + .6, 1.3, 2.05), q(a, 1.3, 2.05), k % 2 ? K.white : A); } } }
    if (sheet) { g.add(sb.mesh(sheet.m)); g.userData.sheet = sheet.m; }
    { const q = low.mesh(M.plain); if (q) { const lg = new THREE.Group(); lg.renderOrder = 1; q.castShadow = q.receiveShadow = true; lg.add(q); g.add(lg); } }
    const add = (b, m, o, cast, recv) => { const q = b.mesh(m, o); if (q) { q.castShadow = cast; q.receiveShadow = recv; g.add(q); } };
    const aer = (g.userData.aer = aerialUniforms(ci, cj)), mats = (g.userData.mats = [aerialMat(aer, 'ground', noiseTex), aerialMat(aer, 'flat', noiseTex), aerialMat(aer, 'tile', noiseTex, M.tile.map)]), sheetG = new Buf(); paveMask(aer, map, ci, cj); sheetG.quadUp([x0, 0, z0], [x0 + CHUNK, 0, z0], [x0 + CHUNK, 0, z0 + CHUNK], [x0, 0, z0 + CHUNK], K.grass);
    const gm = sheetG.mesh(mats[0], 2.5); gm.receiveShadow = true; gm.visible = false; g.add(gm); g.userData.photo = gm;
    aer.onVeg = (cv) => { g.userData.veg = vegMask(cv, aer.msk); this.lawn.reset(ci, cj); };
    aer.onPhoto = (cv) => { // dark green in the photo means a canopy: stand a tree there
      const S = 128, c = canvas(S, S, (q) => q.drawImage(cv, 0, 0, S, S)), px = c.getContext('2d').getImageData(0, 0, S, S).data, Q = rng(ci * 31 + cj * 977), L = [];
      for (let a = 1; a < S - 1; a += 1.5) for (let b = 1; b < S - 1; b += 1.5) { const o = (Math.floor(b) * S + Math.floor(a)) * 4, r = px[o], gr = px[o + 1], bl = px[o + 2]; if (gr < r * 1.02 || gr < bl * 1.06 || r + gr + bl > 265) continue; const x = x0 + (a + Q()) / S * CHUNK, z = z0 + (b + Q()) / S * CHUNK; if (map.free(x, z, 1.6) && !(g.userData.parked || []).some((k) => Math.abs(k.x - x) < 4 && Math.abs(k.z - z) < 4)) L.push([x, z, Q() * 6.28, .7 + Q() * .75]); }
      while (L.length > 230) L.splice(Math.floor(Q() * L.length), 1); grow('shade', L); map.posts.get(ci * 4096 + cj)?.push(...L.map((q) => [q[0], q[1], .28]));
    };
    add(flat, mats[1], 9, 1, 1);
    add(land, M.land, 2, 0, 1); { const F = (map.raster(ci, cj) || {}).field, w = F && canalMesh(F, ci, cj, CHUNK, noiseTex, U); if (w) { g.add(w); g.userData.canal = w; } } add(lot, M.lot, 3.8, 0, 1); add(walk, M.walk, 4, 0, 1); add(curb, M.walk, 4.5, 0, 1); add(road, M.road, 5, 0, 1); add(mark, M.mark, 6, 0, 1); add(deck, M.deck, 9, 1, 1); add(dmark, M.deckMark, 10, 0, 1);
    for (const k in fac) add(fac[k], M[k], 9, 1, 1); add(plain, M.plain, 9, 1, 1); add(tile, mats[2], 9, 1, 1);
    return g;
  }
  // Building tiles come 4 x 4 to a file; hand back something shaped like a fetch response for the one that was asked for.
  tilePack(k) { const [i, j] = k.split('_').map(Number), K = `${Math.floor(i / 4)}_${Math.floor(j / 4)}`, m = (this.packs ||= new Map()); let p = m.get(K); if (!p) { p = fetch(`data/pack/b_${K}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }); p.catch(() => m.delete(K)); m.set(K, p); if (m.size > 5) m.delete(m.keys().next().value); } return p.then((d) => ({ ok: !!d[k], status: 404, json: () => d[k] })); }
  loadTile(k) { if (this.loading.has(k) || this.map.tiles.has(k)) return; this.loading.add(k); return this.tilePack(k).then((r) => { if (!r.ok) throw new Error(k + ' ' + r.status); return r.json(); }).then((d) => { this.map.addTile(k, d); this.landmarks.claim?.(this.map.tiles.get(k)); }).catch((e) => console.warn('tile', e)).finally(() => this.loading.delete(k)); }
  // Keep the chunks around (x,z) built; at most `budget` new ones per call.
  update(x, z, radius, budget = 1) {
    this.radius = radius; const want = []; const n = Math.ceil(radius / CHUNK), ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK);
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const dx = Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), dz = Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK), d = Math.hypot(dx, dz); if (d < radius) want.push([d, i, j]); }
    want.sort((a, b) => a[0] - b[0]); let missing = 0;
    for (const [, i, j] of want) { const k = i * 4096 + j; if (this.chunks.has(k)) continue; missing++; const X = i * CHUNK, Z = j * CHUNK, keys = this.map.tileKeys(X - 60, Z - 60, X + CHUNK + 60, Z + CHUNK + 60).filter((t) => !this.map.tiles.has(t)); if (keys.length) { if (this.loading.size < 6) keys.forEach((t) => this.loadTile(t)); continue; } if (budget-- <= 0) continue; const g = this.build(i, j); g.userData.c = [i, j]; this.chunks.set(k, g); this.scene.add(g); missing--; }
    for (const [k, g] of this.chunks) { const [i, j] = g.userData.c, d = Math.hypot((i + .5) * CHUNK - x, (j + .5) * CHUNK - z); if (d > radius + CHUNK * 2) { this.scene.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose(); }); freeAerial(g.userData.aer); g.userData.canal?.userData.free(); g.userData.props.userData.own?.forEach((o) => o.dispose()); g.userData.mats.forEach((m) => m.dispose()); const q = g.userData.sheet; this.signMats.delete(g.userData.props.userData.lit); if (q) { this.signMats.delete(q); q.map.dispose(); q.dispose(); } for (const p of g.userData.parked || []) p.used = true; this.map.posts.delete(k); this.chunks.delete(k); } }
    for (const g of this.chunks.values()) { const [i, j] = g.userData.c; g.userData.props.visible = Math.hypot(Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK)) < 160; }
    if (!missing && (this.sweep = (this.sweep || 0) + 1) > 240) { this.sweep = 0; const m = this.map; for (const k of m.rasters.keys()) { const i = Math.round(k / 4096), j = k - i * 4096; if (!this.chunks.has(k) && Math.hypot((i + .5) * CHUNK - x, (j + .5) * CHUNK - z) > radius + 1700) m.rasters.delete(k); } for (const k of [...m.tiles.keys()]) { const [i, j] = k.split('_').map(Number); if (Math.hypot((i + .5) * 1024 - x, (j + .5) * 1024 - z) > radius + 3200) m.dropTile(k); } }
    this.grove.update(this.chunks.values(), x, z);
    aerialTick(this.chunks.values(), x, z); for (const g of this.chunks.values()) g.userData.photo.visible = g.userData.aer.uHas.value > 0;
    return want.length ? 1 - missing / want.length : 1;
  }
  *spots(x, z, r) { for (const g of this.chunks.values()) for (const p of g.userData.parked || []) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) yield p; }

  sky() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); const c = this.sun.shadow.camera; c.left = c.bottom = -95; c.right = c.top = 95; c.near = 1; c.far = 420; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .12;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8468, 1); this.scene.add(this.sun, this.sun.target, this.hemi); this.scene.fog = new THREE.Fog(0xffffff, 200, 1200);
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false, uniforms: { ...SKY, sunD: { value: new THREE.Vector3() }, sunC: { value: C(0) }, night: U.night },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sunD,sunC; uniform float night; ${SKYGLSL}
        void main(){ vec3 v=normalize(d); vec3 c=skyAt(v,0.); float s=max(dot(v,sunD),0.),clr=1.-kStorm; c+=sunC*clr*(smoothstep(.99985,.99996,s)*14.+pow(s,1800.)*1.6+pow(s,90.)*.22)*smoothstep(-.02,.03,v.y);
          vec3 g=floor(v*430.); float st=fract(sin(dot(g,vec3(12.98,78.23,37.7)))*43758.5); c+=night*clr*step(.9982,st)*smoothstep(.02,.3,v.y)*.9; vec3 mn=normalize(vec3(.4,.8,.3)); float mo=dot(v,mn); c+=night*clr*(smoothstep(.99955,.99968,mo)*vec3(2.2,2.3,2.5)+pow(max(mo,0.),220.)*vec3(.05,.06,.09)); gl_FragColor=vec4(c,1.); }` });
    const m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.skyMat); m.frustumCulled = false; m.renderOrder = -10; this.scene.add(m);
  }
  setTime(hour, fx, fz, far) { // hour 0..24
    const a = ((hour - 6.4) / 12.6) * Math.PI, el = Math.sin(a), dir = new THREE.Vector3(Math.cos(a), Math.max(el, -.3), .42).normalize(), day = clamp(el * 3.2 + .12, 0, 1), dusk = clamp(1 - Math.abs(el) * 3.1, 0, 1), night = 1 - clamp(el * 5 + .55, 0, 1); U.night.value = night;
    const mix = (n, d, s) => C(n).lerp(C(d), day).lerp(C(s), dusk * .8), top = mix(0x050914, 0x2f7fd0, 0x4a4f94), hor = mix(0x141a30, 0xbfdcec, 0xff9a62);
    const st = this.storm || 0; setSky(el, dir, night, st); const S = this.skyMat.uniforms; S.sunC.value.copy(C(0xffe2b0).lerp(C(0xff7a3c), dusk)).multiplyScalar((1 - night) * (1 - st)); S.sunD.value.copy(dir); U.sky.value.copy(SKY.kHor.value); U.top.value.copy(SKY.kTop.value); U.sunD.value.copy(dir); U.sunC.value.copy(S.sunC.value);
    this.scene.fog.color.copy(SKY.kHor.value); this.scene.fog.near = far * .3 * (1 - st * .8); this.scene.fog.far = far * (1 - st * .45);
    const moon = night > .8; this.sun.color.copy(moon ? C(0x8fa6d8) : C(0xfff1d8).lerp(C(0xff8a4a), dusk * .85)); this.sun.intensity = (moon ? 1.15 : 3.6 * clamp(el * 4 + .15, 0, 1)) * (1 - st * .94); const d = moon ? new THREE.Vector3(.4, .8, .3) : dir;
    const q = 190 / 2048; const sx = Math.round(fx / q) * q, sz = Math.round(fz / q) * q; this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx + d.x * 200, Math.max(d.y, .12) * 200, sz + d.z * 200);
    this.hemi.color.copy(hor).lerp(top, .35).lerp(C(0x3d4870), night * .6); this.hemi.groundColor.copy(C(0x8a8468)).multiplyScalar(.35 + .65 * day).lerp(C(0x2c3040), night * .5); this.hemi.intensity = (2.05 + .05 * day) * (1 - st * .42 * (1 - night)); if (st) { this.hemi.color.lerp(C(0x9fb0b8).multiplyScalar(1 - night * .45), st * .8); } this.hemi.intensity += SKY.kFlash.value * 4;
    M.glow.opacity = night * .55; M.glow.visible = night > .05; M.bulb.color.copy(C(0x9a9a90).lerp(C(0xffe0a8).multiplyScalar(5), night)); this.signMats.forEach((m) => (m.emissiveIntensity = .08 + night * 1.15)); this.landmarks.night?.(night); adGlow(night);
  }
  signals(t) { const p = t % 32, st = p < 13 ? [2, 0] : p < 16 ? [1, 0] : p < 29 ? [0, 2] : [0, 1]; for (const g of [0, 1]) for (let l = 0; l < 3; l++) { const m = this.sigMat[g][l]; m.color.copy(st[g] === l ? m.userData.on : m.userData.off); } this.phase = st; }
}
export { M, K, Buf };
