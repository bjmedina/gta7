// Low-poly models, all built in code: vehicles, people, critters, trees, street furniture.
import * as THREE from '../vendor/three.module.min.js';
const col = new THREE.Color();
export function paint(g, hex) { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); col.set(hex); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; }
export function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count; const o = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let i = 0; for (const g of list) { a.set(g.attributes[k].array, i); i += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  return o;
}
export const box = (w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return paint(g, c); };
export const cyl = (r0, r1, h, x, y, z, c, n = 8, rx = 0, rz = 0) => { const g = new THREE.CylinderGeometry(r0, r1, h, n); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return paint(g, c); };
const ball = (r, x, y, z, c, sx = 1, sy = 1, sz = 1, d = 1) => { const g = new THREE.IcosahedronGeometry(r, d); g.scale(sx, sy, sz); g.translate(x, y, z); return paint(g, c); };
export const vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glass = new THREE.MeshPhongMaterial({ color: 0x14202a, shininess: 120, specular: 0x9fc4d8 });

export const sirenR = new THREE.MeshBasicMaterial({ color: 0xff2030 }), sirenB = new THREE.MeshBasicMaterial({ color: 0x2050ff });
export function makeAirboat() {
  const g = new THREE.Group(), m = new THREE.Mesh(merge([box(2.2, .35, 4.6, 0, .3, 0, 0xc9ced2), box(2.0, .3, 1.2, 0, .38, 2.5, 0xc9ced2, -.35), box(2.24, .1, 4.6, 0, .5, 0, 0xd0342c), box(.7, .12, .6, 0, 1.5, .1, 0x222222), box(.7, .7, .1, 0, 1.85, -.2, 0x222222), ...[-.3, .3].map((x) => cyl(.04, .04, 1.1, x, .95, .1, 0x999999)), box(.7, .6, .8, 0, 1.4, -1.2, 0x3a3d40), ...[-.8, .8].map((x) => box(.05, 1.4, .8, x, 1.6, -2.4, 0xd0342c))]), vmat);
  m.castShadow = true; const t = new THREE.TorusGeometry(1.15, .05, 6, 24); t.translate(0, 1.75, -1.85); g.add(m, new THREE.Mesh(paint(t, 0xaaaaaa), vmat));
  const p = new THREE.Mesh(merge([box(2.1, .16, .05, 0, 0, 0, 0x704820), box(.16, 2.1, .05, 0, 0, 0, 0x704820)]), vmat); p.position.set(0, 1.75, -1.8); g.add(p); g.userData.prop = p; return g;
}
export function makeHeli(c = 0xe2557a) {
  const g = new THREE.Group(), tail = new THREE.CylinderGeometry(.14, .3, 4.6, 8); tail.rotateX(-Math.PI / 2); tail.translate(0, 1.75, -3.3);
  const m = new THREE.Mesh(merge([ball(1.25, 0, 1.6, 0, c, .85, .9, 1.35, 2), paint(tail, c), box(.08, 1.2, .7, 0, 2.25, -5.4, c), box(1.6, .06, .4, 0, 1.8, -4.8, c), cyl(.1, .1, .7, 0, 2.95, 0, 0x333333), ...[-.9, .9].flatMap((x) => [cyl(.05, .05, 3.4, x, .08, .2, 0x444444, 6, Math.PI / 2), cyl(.04, .04, .8, x * .9, .45, .9, 0x444444), cyl(.04, .04, .8, x * .9, .45, -.6, 0x444444)])]), vmat); m.castShadow = true;
  const gl = new THREE.IcosahedronGeometry(1.22, 2); gl.scale(.84, .78, 1.05); gl.translate(0, 1.72, .52); const r = new THREE.Mesh(merge([box(9, .04, .24, 0, 0, 0, 0x222222), box(.24, .04, 9, 0, 0, 0, 0x222222)]), vmat); r.position.y = 3.3;
  const r2 = new THREE.Mesh(box(.04, 1.5, .14, 0, 0, 0, 0x222222), vmat); r2.position.set(.12, 2.1, -5.5); g.add(m, new THREE.Mesh(gl, glass), r, r2); g.userData.rotor = r; g.userData.tail = r2; return g;
}

// People: a torso with four swinging limbs.
const SK = [0xf1c9a5, 0xd9a27a, 0xb97b52, 0x8a5636, 0x5e3a26], HAIR = [0x1d1512, 0x3a2417, 0x6b4526, 0x8d8a86, 0xc79a56];
export function makePerson(o = {}) {
  const R = o.rand || Math.random, pick = (a) => a[Math.floor(R() * a.length)], skin = o.skin ?? pick(SK), hair = o.hair ?? pick(HAIR), g = new THREE.Group();
  const shirt = o.shirt ?? pick([0xffffff, 0xe85d75, 0x2fa8a0, 0xf6c445, 0x3b5fa8, 0x222428, 0xf08a4b, 0x9bc8e8]), pants = o.pants ?? pick([0x2f3e57, 0x24262a, 0xb8a47e, 0x5a6b7a]), fem = o.abuela || R() < .45;
  const t = [box(.46, .6, .26, 0, 1.18, 0, shirt), box(.4, .16, .25, 0, .84, 0, o.abuela ? shirt : pants), cyl(.07, .07, .12, 0, 1.52, 0, skin), ball(.16, 0, 1.7, 0, skin, .92, 1.1, 1, 2), ball(.172, 0, 1.755, -.035, hair, 1, .95, 1, 1), box(.05, .05, .05, 0, 1.68, .165, skin)];
  for (const s of [-1, 1]) t.push(box(.03, .03, .02, s * .06, 1.73, .148, 0x14100e));
  if (o.guayabera) for (const s of [-1, 1]) t.push(box(.05, .58, .02, s * .11, 1.18, .135, 0xd8dfe0), box(.13, .1, .02, s * .13, 1.02, .14, 0xe6ecec));
  if (o.hat) t.push(cyl(.3, .31, .03, 0, 1.82, 0, 0xe9d8ab, 16), cyl(.155, .18, .16, 0, 1.9, 0, 0xe9d8ab, 12), cyl(.183, .183, .05, 0, 1.85, 0, 0x2a211c, 12));
  if (o.cop) t.push(cyl(.2, .19, .08, 0, 1.86, 0, 0x14213a, 12), box(.24, .02, .12, 0, 1.83, .19, 0x0c1424), box(.08, .09, .02, -.12, 1.3, .14, 0xe6c35a));
  if (fem && !o.cop) t.push(o.abuela ? ball(.1, 0, 1.86, -.12, hair) : box(.26, .34, .08, 0, 1.6, -.15, hair));
  if (o.abuela) t.push(cyl(.24, .36, .62, 0, .72, 0, shirt, 10));
  const m = new THREE.Mesh(merge(t), vmat); m.castShadow = true; g.add(m);
  const limb = (x, y, parts) => { const p = new THREE.Group(), q = new THREE.Mesh(merge(parts), vmat); q.castShadow = true; p.position.set(x, y, 0); p.add(q); g.add(p); return p; };
  const arm = (x) => limb(x, 1.44, [box(.13, .3, .15, 0, -.13, 0, shirt), box(.1, .34, .11, 0, -.42, 0, skin), box(.09, .1, .1, 0, -.62, 0, skin)]), lg = o.abuela ? skin : pants;
  const leg = (x) => limb(x, .84, [box(.17, .42, .19, 0, -.2, 0, lg), box(.145, .36, .16, 0, -.58, 0, lg), box(.15, .09, .28, 0, -.795, .05, o.abuela ? 0xe0568a : 0x1d1d20)]);
  g.userData = { la: arm(-.3), ra: arm(.3), ll: leg(-.115), rl: leg(.115) }; return g;
}
export function animate(g, ph, amt, up = 0) { const u = g.userData, s = Math.sin(ph) * amt; u.ll.rotation.x = s; u.rl.rotation.x = -s; u.la.rotation.x = -s * .9; u.ra.rotation.x = up ? -up : s * .9; }

export function makeCritter(k) {
  const g = new THREE.Group(); let p;
  if (k === 'gallo') p = [ball(.17, 0, .33, 0, 0xa8431c, .8, .85, 1.25), cyl(.05, .09, .24, 0, .52, .17, 0xd8892b, 6, .3), ball(.075, 0, .66, .2, 0xd8892b), box(.02, .1, .13, 0, .74, .2, 0xd8202a), box(.03, .03, .08, 0, .65, .29, 0xf0c040), box(.02, .09, .04, 0, .58, .25, 0xd8202a), ...[-.5, -.2, .1].map((a) => box(.03, .36, .1, 0, .54, -.26 + a * .1, 0x17322c, -.7 - a)), ...[-.06, .06].map((x) => cyl(.012, .012, .2, x, .1, 0, 0xe0a020, 4))];
  else if (k === 'pavo') p = [ball(.24, 0, .55, 0, 0x155a9a, .75, .8, 1.35), cyl(.045, .08, .5, 0, .92, .27, 0x1668b8, 6, .15), ball(.08, 0, 1.2, .31, 0x1668b8), box(.02, .1, .02, 0, 1.33, .3, 0x26b0a0), box(.03, .03, .09, 0, 1.19, .41, 0x9a9484), box(.42, .06, 1.35, 0, .5, -.9, 0x1f7a4a, .16), ...[-.12, 0, .12].flatMap((x) => [-.7, -1.05, -1.4].map((z) => box(.06, .02, .06, x, .5 + (z + .9) * .16 + .04, z, 0x2fd0d8))), ...[-.08, .08].map((x) => cyl(.016, .016, .36, x, .18, 0, 0x8a8070, 4))];
  else p = [ball(.13, 0, .14, 0, 0x5f9a3a, .8, .6, 2.1), ball(.08, 0, .2, .33, 0x6fae44, .8, .8, 1.3), cyl(.05, .006, .95, 0, .09, -.7, 0x7a8a4a, 6, Math.PI / 2 + .04), ...[-3, -2, -1, 0, 1, 2].map((i) => box(.012, .07, .05, 0, .25, i * .08, 0xc98a3a)), ...[-1, 1].flatMap((s) => [.16, -.16].map((z) => box(.16, .035, .04, s * .13, .05, z, 0x5f8a34)))];
  const m = new THREE.Mesh(merge(p), vmat); m.castShadow = true; g.add(m); return g;
}

// Street furniture for instancing.
export const poleGeo = () => merge([cyl(.13, .18, 10.5, 0, 5.25, 0, 0x6b5846, 7), box(2.4, .13, .13, 0, 9.7, 0, 0x6b5846), box(1.8, .11, .11, 0, 8.7, 0, 0x6b5846), ...[-1.1, 0, 1.1].map((x) => cyl(.05, .06, .22, x, 9.88, 0, 0xb9c4c0, 6)), cyl(.24, .24, .8, .32, 7.9, 0, 0x9aa09f, 9)]);
export const lampGeo = () => merge([cyl(.08, .13, 8.5, 0, 4.25, 0, 0xa7aaa8, 7), box(.09, .09, 2.4, 0, 8.45, 1.1, 0xa7aaa8), box(.3, .12, .75, 0, 8.4, 2.4, 0x8a8d8c)]);
export const signalGeo = (len) => merge([cyl(.13, .17, 6.4, 0, 3.2, 0, 0x8f9391, 8), box(.12, .12, len, 0, 6.1, -len / 2, 0x8f9391), ...[.55, .95].map((f) => box(.34, 1.05, .34, 0, 5.75, -len * f, 0xe0a51f))]);
