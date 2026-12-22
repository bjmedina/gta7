// The city as data: decoding, spatial lookups, the drivable graph and routing. Metres; x east, z south.
export const CLASS = { MOTORWAY: 0, TRUNK: 1, PRIMARY: 2, SECONDARY: 3, TERTIARY: 4, RESIDENTIAL: 5, SERVICE: 6, LINK: 7 };
const SPEED = [27, 20, 16, 15, 13, 9, 5, 13];
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dec = (a, from = 0) => { const o = []; let x = 0, y = 0; for (let i = from; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o.push([x / 10, y / 10]); } return o; };
export function inPoly(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[j], b = P[i];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
// One straight piece of street. Endpoints, heights and width are read off the road it belongs to.
class Seg {
  constructor(r, i, len, dx, dz) { this.r = r; this.i = i; this.len = len; this.dx = dx; this.dz = dz; }
  get ax() { return this.r.p[this.i][0]; } get az() { return this.r.p[this.i][1]; } get bx() { return this.r.p[this.i + 1][0]; } get bz() { return this.r.p[this.i + 1][1]; }
  get ha() { return this.r.h ? this.r.h[this.i] : 0; } get hb() { return this.r.h ? this.r.h[this.i + 1] : 0; } get hw() { return this.r.w / 2; }
  get t() { return 'road'; } get o() { return this; } get c() { return this.r.c; } get w() { return this.r.w; } get p() { return [this.r.p[this.i], this.r.p[this.i + 1]]; }
}
class Edge { // a drivable direction along a Seg
  constructor(a, b, s, f) { this.a = a; this.b = b; this.s = s; this.f = f; }
  get r() { return this.s.r; } get len() { return this.s.len; } get dx() { return this.s.dx * this.f; } get dz() { return this.s.dz * this.f; } get v() { return SPEED[this.s.r.c]; }
}
export const nodeKey = (x, z) => (Math.round(x * 10) + 400000) * 1000000 + Math.round(z * 10) + 200000;
class Grid {
  constructor(size) { this.s = size; this.m = new Map(); this.rec = null; }
  trim() { for (const [k, l] of this.m) this.m.set(k, l.slice()); }
  drop(keys, gone) { for (const k of keys) { const l = this.m.get(k); if (!l) continue; const n = l.filter((v) => !gone(v)); if (n.length) this.m.set(k, n); else this.m.delete(k); } }
  add(x0, z0, x1, z1, v) {
    const s = this.s;
    for (let i = Math.floor(Math.min(x0, x1) / s); i <= Math.floor(Math.max(x0, x1) / s); i++)
      for (let j = Math.floor(Math.min(z0, z1) / s); j <= Math.floor(Math.max(z0, z1) / s); j++) {
        const k = i * 4096 + j; const l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]); if (this.rec) this.rec.add(k);
      }
  }
  near(x, z, r, fn) {
    const s = this.s, seen = new Set();
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const l = this.m.get(i * 4096 + j); if (!l) continue;
        for (const v of l) if (!seen.has(v)) { seen.add(v); fn(v); }
      }
  }
}
export const CHUNK = 512, RN = 256;
const path = (g, p, close) => { g.beginPath(); for (let i = 0; i < p.length; i++) i ? g.lineTo(p[i][0], p[i][1]) : g.moveTo(p[i][0], p[i][1]); if (close) g.closePath(); };
const drawWater = (g, it, col) => { g.fillStyle = g.strokeStyle = col; for (const w of it.water) { path(g, w, 1); g.fill(); } for (const c of it.canal) { g.lineWidth = c.w; path(g, c.p); g.stroke(); } };
const LC = ['#6f9a50', '#7d7a74', '#8b867c', '#a39a80', '#58b7c4', '#ecd9a6', '#4f7440'];
const RC = [[6, '#8d8a86', 0], [5, '#e9e4da', 1], [4, '#fff6e2', 2], [3, '#ffe9ae', 4], [2, '#ffd98a', 4], [7, '#f6b26b', 1], [1, '#f6a55a', 5], [0, '#ee7f4e', 6]];
function drawMap(m, it, bl, x, z, w, h, k) {
  m.lineJoin = m.lineCap = 'round'; m.fillStyle = '#5d7a4c'; m.fillRect(x, z, w, h);
  m.fillStyle = '#3d8fa6'; for (const w of it.sea || []) { path(m, w, 1); m.fill(); }
  for (const l of it.land) { m.fillStyle = LC[l.k]; path(m, l.p, 1); m.fill(); }
  drawWater(m, it, '#3d8fa6'); m.fillStyle = '#b7a88f'; for (const b of bl) { path(m, b.p, 1); m.fill(); }
  for (const [c, col, add] of RC) { m.strokeStyle = col; for (const r of it.road) if (r.c === c) { if (k > 1 && c === 6 && r.w < 17) continue; m.lineWidth = (r.w + add) * (c === 5 ? 1 : k); path(m, r.p); m.stroke(); } }
}

import { waterField, sample, bankAt, LEVEL } from './canal.js';
export class CityMap {
  constructor(d, water = { w: {}, extra: [] }) {
    [this.x0, this.z0, this.x1, this.z1] = d.bounds.map((v) => v / 10); this.names = d.names;
    this.roads = d.roads.map((r, i) => {
      const p = dec(r[5]);
      return { i, c: r[0], w: r[1] / 10, lanes: r[2], one: !!r[3], name: r[4] < 0 ? '' : d.names[r[4]], p, h: r[6] ? r[6].map((v) => v / 10) : null, br: !!r[7] };
    });
    this.land = d.land.map((l) => ({ k: l[0], p: dec(l, 1) }));
    this.water = d.water.map((w) => dec(w)); this.sea = d.sea.map((w) => dec(w)); this.guide = d.guide.map((g) => ({ k: g[0], p: dec(g, 1) })); this.piers = d.piers.map((p) => dec(p));
    this.canals = d.canals.map((c, i) => ({ w: water.w[i] || 11, p: dec(c[1]) })).concat(water.extra.map(([w, ...p]) => ({ w, p })));
    this.rail = d.rail.map((r) => dec(r));
    this.signals = d.sig.map((s) => ({ x: s[0] / 10, z: s[1] / 10, a: s[2] / 100, w: s[3] / 10, g: Math.abs(Math.cos(s[2] / 100)) > 0.707 ? 0 : 1 }));
    this.cities = d.cities.map(([n, p]) => ({ n, p: dec(p) })); { const big = new Map(); for (const c of this.cities) { let A = 0; for (let i = 0, j = c.p.length - 1; i < c.p.length; j = i++) A += c.p[j][0] * c.p[i][1] - c.p[i][0] * c.p[j][1]; c.A = Math.abs(A) / 2; if (!(big.get(c.n)?.A > c.A)) big.set(c.n, c); } for (const c of this.cities) c.label = big.get(c.n) === c && c.A > 4e5; } // a city in several pieces is lettered once
    this.poi = d.poi.map(([name, kind, x, z, s]) => ({ name, kind, x: x / 10, z: z / 10, sign: s ? { x: s[0] / 10, z: s[1] / 10, nx: s[2] / 100, nz: s[3] / 100, len: s[4] / 10, h: s[5] / 10 } : null }));
    this.index();
  }
  index() {
    this.walls = new Grid(16); this.blds = new Grid(40); this.segs = new Grid(64);
    this.tiles = new Map(); this.posts = new Map(); this.rasters = new Map(); this.vec = new Grid(CHUNK);
    const put = (t, o, p, m = 0) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } this.vec.add(x0 - m, z0 - m, x1 + m, z1 + m, { t, o }); };
    for (const l of this.land) put('land', l, l.p); for (const w of this.water) put('water', w, w); for (const w of this.sea) put('sea', w, w, 34);
    for (const c of this.canals) for (let i = 0; i + 1 < c.p.length; i++) put('canal', { w: c.w, p: [c.p[i], c.p[i + 1]], src: c }, [c.p[i], c.p[i + 1]], c.w);
    this.graph();
  }
  addSeg(r, i) { const a = r.p[i], b = r.p[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < .05) return null; const s = new Seg(r, i, len, (b[0] - a[0]) / len, (b[1] - a[1]) / len), m = r.w; this.segs.add(a[0], a[1], b[0], b[1], s); this.vec.add(Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, s); return s; }
  // Forget a tile that is far behind; it streams in again on the way back.
  dropTile(key) { const R = this.tileRec.get(key); if (!R) return; this.walls.drop(R[0], (w) => w.b && w.b.tk === key); this.blds.drop(R[1], (b) => b.tk === key); this.segs.drop(R[2], (s) => s.r.tk === key); this.vec.drop(R[3], (v) => v.r && v.r.tk === key); this.tileRec.delete(key); this.tiles.delete(key); }
  // Buildings and service roads arrive in 1024 m tiles.
  addTile(key, d) { const kinds = this.classify, list = d.b, rec = [this.walls, this.blds, this.segs, this.vec]; for (const g of rec) g.rec = new Set();
    d.r.forEach((q, n) => { const r = { i: 1e6 + n * 13, c: 6, w: q[0] / 10, lanes: 1, one: false, name: '', p: dec(q, 1), h: null, br: false, tk: key }; for (let i = 0; i + 1 < r.p.length; i++) this.addSeg(r, i); });
    const out = [];
    for (const raw of list) {
      const b = { ty: raw[0], h: raw[1] / 10, p: dec(raw, 2), tk: key }; if (b.h >= 34) b.tower = true; out.push(b);
      if (raw[1] === 70 && (b.ty === 2 || b.ty === 3)) { const q = Math.sin(b.p[0][0] * 12.99 + b.p[0][1] * 78.23) * 43758.5, r = q - Math.floor(q); b.h = b.ty === 3 ? 5.8 + r * 3.6 : r < .55 ? 4.7 + r * 1.8 : 7 + (r - .55) * 5; } // 7 m is the bake's stand-in for "unknown"
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const P = b.p;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], c = P[(i + 1) % P.length];
        x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]);
        if (b.ty !== 4) this.walls.add(a[0], a[1], c[0], c[1], { ax: a[0], az: a[1], bx: c[0], bz: c[1], h: b.h, b });
      }
      b.box = [x0, z0, x1, z1]; b.cx = (x0 + x1) / 2; b.cz = (z0 + z1) / 2; this.blds.add(x0, z0, x1, z1, b);
    }
    if (kinds) for (const b of out) { const h = b.h; kinds(this, b); if (b.h !== h) this.walls.near(b.cx, b.cz, Math.max(b.box[2] - b.box[0], b.box[3] - b.box[1]), (w) => { if (w.b === b) w.h = b.h; }); }
    this.tiles.set(key, out); (this.tileRec ||= new Map()).set(key, rec.map((g) => { const k = [...g.rec]; g.rec = null; return k; }));
  }
  tileKeys(x0, z0, x1, z1) { const o = []; for (let i = Math.floor(x0 / 1024); i <= Math.floor(x1 / 1024); i++) for (let j = Math.floor(z0 / 1024); j <= Math.floor(z1 / 1024); j++) if (this.known.has(i + '_' + j)) o.push(i + '_' + j); return o; }
  ready(x0, z0, x1, z1) { return this.tileKeys(x0, z0, x1, z1).every((k) => this.tiles.has(k)); }
  graph() {
    // graph: every road vertex is a node, every drivable segment one or two directed edges
    this.nodes = new Map(); this.edges = [];
    const node = (p, h) => { const k = nodeKey(p[0], p[1]); let n = this.nodes.get(k); if (!n) this.nodes.set(k, (n = { x: p[0], z: p[1], y: h, out: [], deg: 0, r: 0, sig: null, id: this.nodes.size })); return n; };
    for (const r of this.roads) for (let i = 0; i + 1 < r.p.length; i++) {
      const s = this.addSeg(r, i); if (!s) continue; const a = r.p[i], b = r.p[i + 1], ha = s.ha, hb = s.hb;
      if (r.c === 6) continue;
      const A = node(a, ha), B = node(b, hb); A.deg++; B.deg++; A.r = Math.max(A.r, r.w / 2); B.r = Math.max(B.r, r.w / 2);
      const mk = (f, t, sg) => { const e = new Edge(f, t, s, sg); f.out.push(e); this.edges.push(e); };
      mk(A, B, 1); if (!r.one) mk(B, A, -1);
    }
    for (const s of this.signals) { const n = this.nodes.get(nodeKey(s.x, s.z)); if (n) { n.sig = s; s.n = n; } }
    for (const n of this.nodes.values()) n.out = n.out.slice(); this.edgeGrid = new Grid(96); for (const e of this.edges) this.edgeGrid.add(e.a.x, e.a.z, e.b.x, e.b.z, e); for (const g of [this.segs, this.edgeGrid, this.vec]) g.trim();
  }
  // Each 512 m chunk gets two rasters on demand: an occupancy bitmap (placement, water) and a drawn map (radar).
  raster(i, j) {
    const k = i * 4096 + j; let t = this.rasters.get(k); if (t) return t;
    const x0 = i * CHUNK, z0 = j * CHUNK; if (!this.ready(x0 - 60, z0 - 60, x0 + CHUNK + 60, z0 + CHUNK + 60)) return null;
    const N = RN, S = CHUNK / N, items = { land: [], water: [], canal: [], road: [], sea: [] }, bl = [];
    this.vec.near(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK / 2, (v) => items[v.t].push(v.o)); this.blds.near(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK / 2, (b) => bl.push(b));
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1 / S, 0, 0, 1 / S, -x0 / S, -z0 / S); return [c, g]; };
    const [, o] = mk(); o.lineJoin = o.lineCap = 'round'; o.fillStyle = '#000'; o.fillRect(x0, z0, CHUNK, CHUNK); const field = waterField(this, i, j, CHUNK);
    o.strokeStyle = '#0f0'; for (const r of items.road) { o.lineWidth = r.w + 1; path(o, r.p); o.stroke(); } if (field) { o.lineCap = 'butt'; for (const s of field.spans) { o.lineWidth = s.half * 2 + .6; path(o, [s.a, s.b]); o.stroke(); } }
    o.strokeStyle = '#0f0'; for (const p of this.piers) { if (Math.abs(p[0][0] - x0 - 256) > 500 || Math.abs(p[0][1] - z0 - 256) > 500) continue; o.lineWidth = 2.6; path(o, p); o.stroke(); } o.fillStyle = '#f00'; for (const b of bl) { path(o, b.p, 1); o.fill(); }
    const px = o.getImageData(0, 0, N, N).data, occ = new Uint8Array(N * N);
    for (let q = 0; q < N * N; q++) occ[q] = (px[q * 4] > 60 ? 1 : 0) | (px[q * 4 + 1] > 60 ? 2 : 0); if (field) for (let q = 0; q < N * N; q++) if (!occ[q] && sample(field, x0 + ((q % N) + .5) * S, z0 + (Math.floor(q / N) + .5) * S) > .2) occ[q] = 4;
    const [canvas, m] = mk(); drawMap(m, items, bl, x0, z0, CHUNK, CHUNK, 1);
    this.rasters.set(k, (t = { occ, canvas, field })); return t;
  }
  overview() { // the whole city on one canvas, for the big map
    const S = 12, c = document.createElement('canvas'); c.width = Math.ceil((this.x1 - this.x0) / S); c.height = Math.ceil((this.z1 - this.z0) / S); const g = c.getContext('2d'); g.setTransform(1 / S, 0, 0, 1 / S, -this.x0 / S, -this.z0 / S);
    drawMap(g, { land: this.land, water: this.water, canal: this.canals, road: this.roads, sea: this.sea }, [], this.x0, this.z0, this.x1 - this.x0, this.z1 - this.z0, 2.6);
    g.lineWidth = 34; g.setLineDash([120, 70]); g.strokeStyle = 'rgba(214,38,92,.9)'; for (const q of this.cities) if (q.n === 'Hialeah Gardens') { path(g, q.p, 1); g.stroke(); }
    c.S = S; return c;
  }
  at(x, z) { const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK), t = this.raster(i, j); return t ? t.occ[Math.floor((z - j * CHUNK) / CHUNK * RN) * RN + Math.floor((x - i * CHUNK) / CHUNK * RN)] : 0; }
  free(x, z, r = 1.5) { return !(this.at(x, z) | this.at(x + r, z) | this.at(x - r, z) | this.at(x, z + r) | this.at(x, z - r)); }
  isWater(x, z) { return this.at(x, z) === 4; }
  // Height of the bank or canal bed; 0 on dry land. Surface level for things that float.
  dip(x, z) { const t = this.raster(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); return t && t.field ? bankAt(sample(t.field, x, z)) : 0; }
  float(x, z) { return this.at(x, z) & 2 ? 0 : Math.max(LEVEL, this.dip(x, z)); }
  // Height of the walkable surface under (x,z) for something at height y.
  ground(x, z, y, roofs = true) {
    let g = y < -.6 || !(this.at(x, z) & 2) ? this.dip(x, z) : 0;
    this.segs.near(x, z, 1, (s) => {
      if (!s.r.h || (s.ha < 0.05 && s.hb < 0.05)) return;
      const t = (x - s.ax) * s.dx + (z - s.az) * s.dz; if (t < -1 || t > s.len + 1) return;
      if (Math.abs((x - s.ax) * -s.dz + (z - s.az) * s.dx) > s.hw + 0.3) return;
      const h = s.ha + (s.hb - s.ha) * clamp(t / s.len, 0, 1); if (h > g && h <= y + 1.3) g = h;
    });
    if (roofs && y > 2) this.blds.near(x, z, 0.1, (b) => { if (b.h > g && y >= b.h - 0.7 && inPoly(x, z, b.p)) g = b.h; });
    return g;
  }
  // Push a circle out of walls. Returns the summed push or null.
  collide(p, r, y) {
    let hit = null;
    for (let k = 0; k < 2; k++) this.walls.near(p.x, p.z, r, (w) => {
      if (y > w.h - 0.5) return;
      const dx = w.bx - w.ax, dz = w.bz - w.az, t = clamp(((p.x - w.ax) * dx + (p.z - w.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      let nx = p.x - w.ax - t * dx, nz = p.z - w.az - t * dz; const d = Math.hypot(nx, nz); if (d >= r || d < 1e-6) return;
      // walls run clockwise, so (dz,-dx) points outside: leave on that side even when the centre got through
      const L = Math.hypot(dx, dz) || 1, side = (nx * dz - nz * dx) / L; nx /= d; nz /= d; let push = r - d;
      if (!w.two && side < -0.02 && d < 0.9 && t > 0 && t < 1) { nx = -nx; nz = -nz; push = r + d; }
      p.x += nx * push; p.z += nz * push; hit = hit || { nx: 0, nz: 0 }; hit.nx += nx; hit.nz += nz;
    });
    if (hit) { const l = Math.hypot(hit.nx, hit.nz) || 1; hit.nx /= l; hit.nz /= l; }
    return hit;
  }
  // Same, for trunks and poles.
  post(p, r, y) {
    if (y > 4) return null; const l = this.posts.get(Math.floor(p.x / CHUNK) * 4096 + Math.floor(p.z / CHUNK)); if (!l) return null;
    for (const q of l) { const dx = p.x - q[0]; if (dx > 2 || dx < -2) continue; const dz = p.z - q[1], d = Math.hypot(dx, dz), R = r + q[2]; if (d < R && d > 1e-4) { p.x = q[0] + dx / d * R; p.z = q[1] + dz / d * R; return { nx: dx / d, nz: dz / d }; } }
    return null;
  }
  // First wall hit along a flat ray, as a fraction 0..1.
  ray(x0, z0, x1, z1, y) {
    let best = 1; const rx = x1 - x0, rz = z1 - z0;
    this.walls.near((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(rx, rz) / 2 + 1, (w) => {
      if (w.h < y) return; const sx = w.bx - w.ax, sz = w.bz - w.az, d = rx * sz - rz * sx; if (Math.abs(d) < 1e-9) return;
      const t = ((w.ax - x0) * sz - (w.az - z0) * sx) / d, u = ((w.ax - x0) * rz - (w.az - z0) * rx) / d;
      if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
    });
    return best;
  }
  nearestSeg(x, z, r, ok) {
    let best = null, bd = r;
    this.segs.near(x, z, r, (s) => { if (ok && !ok(s)) return; const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.len), d = Math.hypot(x - s.ax - t * s.dx, z - s.az - t * s.dz); if (d < bd) { bd = d; best = s; } });
    return best && { s: best, d: bd };
  }
  nearestEdge(x, z, r = 120, dir = null, y = 0) {
    let best = null, bd = 1e9;
    this.edgeGrid.near(x, z, r, (e) => {
      const t = clamp((x - e.a.x) * e.dx + (z - e.a.z) * e.dz, 0, e.len); let d = Math.hypot(x - e.a.x - t * e.dx, z - e.a.z - t * e.dz) + Math.abs(e.a.y - y) * 3;
      if (dir) d += (1 - (dir[0] * e.dx + dir[1] * e.dz)) * 6; if (d < bd) { bd = d; best = e; }
    });
    return best;
  }
  city(x, z) { let n = null; for (const c of this.cities) if (inPoly(x, z, c.p)) { if (c.n === 'Hialeah Gardens') return c.n; n = c.n; } return n || 'Miami-Dade'; }
  // A* over the directed graph. Returns the list of nodes, or null.
  route(x, z, tx, tz, y = 0) {
    const s = this.nearestEdge(x, z, 250, null, y), g = this.nearestEdge(tx, tz, 400); if (!s || !g) return null;
    const goal = g.b, cost = new Map(), from = new Map(), heap = [], done = new Set();
    const push = (f, n) => { let i = heap.push([f, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (a + 1 < heap.length && heap[a + 1][0] < heap[m][0]) m = a + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return r; };
    const est = (n) => Math.hypot(n.x - goal.x, n.z - goal.z) / 27;
    for (const n of s.r.one ? [s.b] : [s.a, s.b]) { const c = Math.hypot(n.x - x, n.z - z) / 9; cost.set(n, c); push(c + est(n), n); }
    while (heap.length) {
      const n = pop()[1]; if (done.has(n)) continue; done.add(n);
      if (n === goal) { const o = [n]; let k = n; while (from.has(k)) o.push((k = from.get(k))); return o.reverse(); }
      for (const e of n.out) { const c = cost.get(n) + e.len / e.v; if (c < (cost.get(e.b) ?? 1e9)) { cost.set(e.b, c); from.set(e.b, n); push(c + est(e.b), e.b); } }
    }
    return null;
  }
}
export const routeLen = (r) => { let l = 0; for (let i = 1; i < r.length; i++) l += Math.hypot(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z); return l; };
