// Photographed skies (Poly Haven, CC0), turned and stretched so each photo's sun sits where the game's sun is.
import * as THREE from '../vendor/three.module.min.js';
const D = Math.PI / 180, V3 = (a) => new THREE.Vector3(...a);
export const SKIES = {
  day: { u: .5967, el: 49.6, hor: [.47, .58, .71], top: [.26, .38, .62] }, gold: { u: .61, el: 5, hor: [.428, .419, .405], top: [.21, .303, .46] },
  dusk: { u: .64, el: 2.5, hor: [.409, .337, .298], top: [.274, .288, .458] }, storm: { u: .6123, el: 54.5, hor: [.222, .212, .199], top: [.475, .474, .475] } };
const blank = new THREE.DataTexture(new Uint8Array([120, 160, 200, 255]), 1, 1); blank.needsUpdate = true;
export const SKY = { kA: { value: blank }, kB: { value: blank }, kS: { value: blank }, kMix: { value: 0 }, kPA: { value: new THREE.Vector4(.5, .8, .8, 1) }, kPB: { value: new THREE.Vector4(.5, .8, .8, 1) }, kAz: { value: 0 }, kStorm: { value: 0 }, kWet: { value: 0 }, kFlash: { value: 0 }, kNight: { value: 0 }, kHor: { value: new THREE.Color() }, kTop: { value: new THREE.Color() } };
export async function initSky() { await Promise.all(Object.keys(SKIES).map(async (k) => { const t = await new THREE.TextureLoader().loadAsync(`assets/tex/sky_${k}.jpg`); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; SKIES[k].t = t; })); }
// skyAt(direction, blur): blur 0 is sharp, 5 is a soft reflection
export const SKYGLSL = `
  uniform sampler2D kA,kB,kS; uniform float kMix,kAz,kStorm,kWet,kFlash,kNight; uniform vec4 kPA,kPB; uniform vec3 kHor,kTop;
  vec3 skyTex(sampler2D t, vec4 p, float az, float el, float lod){ if(p.z>.6) el=1.5708*pow(el*.63662,.74); float e=el<p.y?el/p.y*p.z:p.z+(el-p.y)/(1.5708-p.y)*(1.5708-p.z); return textureLod(t,vec2(p.x+(az-kAz)*.1591549,clamp(e*.63662,.004,.995)),lod).rgb*p.w; }
  vec3 skyAt(vec3 v, float lod){ float el=asin(clamp(v.y,0.,1.)), az=atan(v.z,v.x); vec3 c=mix(skyTex(kA,kPA,az,el,lod),skyTex(kB,kPB,az,el,lod),kMix); if(kStorm>.001) c=mix(c,textureLod(kS,vec2(az*.1591549+.2,clamp(el*.63662,.004,.995)),lod).rgb*mix(.62,.035,kNight),kStorm); c+=kFlash*vec3(.55,.6,.8)*(.3+c); c+=kNight*vec3(.007,.011,.027)*(1.-kStorm*.6); return mix(kHor,c,smoothstep(0.,.075,v.y)); }`;
const KEYS = [[-.3, 'dusk', .0], [-.1, 'dusk', .42], [.04, 'dusk', 1.0], [.17, 'gold', 1.15], [.42, 'day', 1.6], [2, 'day', 1.6]];
export function setSky(el, dir, night, storm) { // el: sine-like sun height
  let i = 0; while (i < KEYS.length - 2 && el > KEYS[i + 1][0]) i++; const [e0, a, g0] = KEYS[i], [e1, b, g1] = KEYS[i + 1], t = Math.min(1, Math.max(0, (el - e0) / (e1 - e0))), A = SKIES[a], B = SKIES[b], se = Math.asin(Math.max(.01, dir.y)), par = (S, g) => { const pe = S.el * D; return [S.u, el < .03 ? pe : Math.min(pe * 1.7, Math.max(pe * .45, se)), pe, g]; };
  SKY.kA.value = A.t; SKY.kB.value = B.t; SKY.kS.value = SKIES.storm.t; SKY.kMix.value = t; SKY.kPA.value.set(...par(A, a === b ? g0 + (g1 - g0) * t : g0)); SKY.kPB.value.set(...par(B, a === b ? g0 + (g1 - g0) * t : g1)); SKY.kAz.value = Math.atan2(dir.z, dir.x); SKY.kStorm.value = storm; SKY.kNight.value = night;
  const f = (k, o) => { const x = V3(A[k]).multiplyScalar(g0).lerp(V3(B[k]).multiplyScalar(g1), t); x.add(V3(k === 'hor' ? [.05, .04, .05] : [.009, .013, .03]).multiplyScalar(night)); x.lerp(V3(SKIES.storm[k]).multiplyScalar(.62 - .585 * night), storm); o.setRGB(x.x, x.y, x.z); }; f('hor', SKY.kHor.value); f('top', SKY.kTop.value);
}
