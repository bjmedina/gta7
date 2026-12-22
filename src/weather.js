// Afternoon thunderstorms: rain around the camera, lightning, thunder, and streets that stay wet afterwards.
import * as THREE from '../vendor/three.module.min.js';
import { SKY } from './sky.js';
const N = 9000;
export class Weather {
  constructor(scene, audio) {
    this.a = audio; this.on = false; this.left = 0; this.flash = 0; this.next = 4; this.day = false; this.thunder = []; const p = new Float32Array(N * 12), s = new Float32Array(N * 12), ix = []; for (let i = 0; i < N; i++) { const r = [Math.random(), Math.random(), Math.random()]; for (let k = 0; k < 4; k++) { p.set([k & 1 ? 1 : -1, k >> 1, Math.random()], (i * 4 + k) * 3); s.set(r, (i * 4 + k) * 3); } ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 3)); g.setIndex(ix); this.u = { t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Vector3() }, col: { value: new THREE.Color() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: `attribute vec3 seed; uniform float t,k; uniform vec3 c; varying float a; void main(){ vec3 b=vec3(34.,17.,34.); vec3 q=seed*b; q.y-=t*(21.+seed.x*6.); q.x+=t*3.2; q=mod(q-c,b)-b*.5+c; vec3 d=normalize(vec3(-.14,1.,0.)); vec3 w=q+d*position.y*(.32+seed.z*.3); vec3 sd=normalize(cross(d,cameraPosition-q)); float l=distance(q,cameraPosition); w+=sd*position.x*(.0016+l*.00042); a=step(seed.y,k)*smoothstep(1.2,5.,l)*(1.-smoothstep(12.,17.,l))*step(.0,q.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, fragmentShader: 'uniform vec3 col; varying float a; void main(){ if(a<.01) discard; gl_FragColor=vec4(col,a*.26); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; this.mesh.visible = false; scene.add(this.mesh);
  }
  start(secs = 110) { this.on = true; this.left = secs; } stop() { this.on = false; }
  update(dt, clock, hour, cam, world) {
    if (hour > 15.1 && hour < 15.4) { if (!this.day) { this.day = true; if (Math.random() < .6) this.start(); } } else this.day = false; if (this.on && (this.left -= dt) < 0) this.on = false;
    const S = SKY.kStorm.value; world.storm = Math.min(1, Math.max(0, S + (this.on ? dt / 7 : -dt / 12))); const rain = Math.max(0, (world.storm - .45) / .55); SKY.kWet.value = Math.min(1, Math.max(0, SKY.kWet.value + (rain > .1 ? dt / 9 * rain : -dt / 75)));
    this.mesh.visible = rain > .02; this.u.t.value = clock % 1000; this.u.k.value = rain; this.u.c.value.copy(cam.position); this.u.col.value.copy(SKY.kHor.value).multiplyScalar(1.7).addScalar(.1 + this.flash * .5); this.a.rain(rain);
    if (rain > .5 && (this.next -= dt) < 0) { this.next = 5 + Math.random() * 13; this.flash = 1; this.again = .16 + Math.random() * .1; this.thunder.push([.4 + Math.random() * 2.6, .5 + Math.random() * .5]); } if (this.again && (this.again -= dt) <= 0) { this.again = 0; this.flash = .8; } this.flash = Math.max(0, this.flash - dt * 5.5); SKY.kFlash.value = this.flash * this.flash; for (const q of this.thunder) if ((q[0] -= dt) < 0) this.a.thunder(q[1]); this.thunder = this.thunder.filter((q) => q[0] > 0); return rain;
  }
}
