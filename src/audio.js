// Engine, tyres, horn and three made-up radio stations are synthesized. NTS 1 and 2 are the real thing: NTS's own live
// streams (nts.live), played straight from their servers and never recorded or rehosted.
let ac, master, eng, skid, radioBus, noiseBuf, timer;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const STATIONS = ['NTS 1', 'NTS 2', 'Radio Colada 95.3', 'Clave Vieja 107.9', 'Palmetto Bass 99.1', 'Radio off'];
const LIVE = ['https://stream-relay-geo.ntslive.net/stream', 'https://stream-relay-geo.ntslive.net/stream2'], OFF = STATIONS.length - 1;
// One <audio> element does the live stations. It only connects while you are in a car with NTS on, and lets go when you get out.
const live = { el: null, on: -1, want: false, vol: 0, idle: 0, bad: [0, 0], now: ['', ''], asked: 0 };
const decode = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
async function whatsOn() { if (Date.now() - live.asked < 60000) return; live.asked = Date.now(); try { const r = await fetch('https://www.nts.live/api/v2/live', { signal: AbortSignal.timeout(8000) }), d = await r.json(); for (const c of d.results) { const i = +c.channel_name - 1; if (i === 0 || i === 1) live.now[i] = decode(c.now.embeds?.details?.name || c.now.broadcast_title || ''); } audio.onNow?.(); } catch { /* the music still plays */ } }
function tune(dt) {
  const S = audio.station, use = live.want && S < 2 && !audio.muted; if (use && live.on !== S) { live.el ||= Object.assign(new Audio(), { preload: 'none' }); live.on = S; live.vol = 0; live.el.src = LIVE[S]; const mine = S, fail = (e) => { if (e && e.name === 'AbortError') return; if (live.on !== mine) return; live.on = -1; live.bad[mine] = Date.now(); if (audio.station === mine) { audio.station = 2; audio.onLost?.(STATIONS[mine]); } }; live.el.onerror = () => fail(); live.el.play().catch(fail); whatsOn(); }
  if (!live.el || live.on < 0) return; live.vol += ((use ? .62 : 0) - live.vol) * Math.min(1, dt * 4); live.el.volume = Math.max(0, Math.min(1, live.vol)); live.idle = use ? 0 : live.idle + dt; if (live.idle > 1.2) { live.el.pause(); live.el.removeAttribute('src'); live.el.load(); live.on = -1; } if (use) whatsOn();
}
export function nextStation() { do audio.station = (audio.station + 1) % STATIONS.length; while (audio.station < 2 && Date.now() - live.bad[audio.station] < 30000); return audio.station; }
export const label = () => (audio.station < 2 && live.now[audio.station] ? `${STATIONS[audio.station]}: ${live.now[audio.station]}` : STATIONS[audio.station]);
export const audio = { muted: false, station: 0, step: 0, next: 0 };
export function start() {
  if (ac) return ac.resume(); ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = audio.muted ? 0 : .7; const lim = ac.createDynamicsCompressor(); master.connect(lim).connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const g = ac.createGain(), f = ac.createBiquadFilter(), o1 = ac.createOscillator(), o2 = ac.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; g.gain.value = 0; o1.connect(f); o2.connect(f); f.connect(g).connect(master); o1.start(); o2.start(); eng = { g, f, o1, o2 };
  const s = ac.createBufferSource(), sf = ac.createBiquadFilter(), sg = ac.createGain(); s.buffer = noiseBuf; s.loop = true; sf.type = 'bandpass'; sf.frequency.value = 1500; sf.Q.value = 3; sg.gain.value = 0; s.connect(sf).connect(sg).connect(master); s.start(); skid = { sg, sf };
  radioBus = ac.createGain(); radioBus.gain.value = 0; radioBus.connect(master); audio.next = ac.currentTime + .1; timer = setInterval(schedule, 40); setInterval(() => tune(.1), 100);
}
let rainBus; export function rain(v) { if (!ac) return; if (!rainBus) { if (v < .01) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), h = ac.createBiquadFilter(); rainBus = ac.createGain(); rainBus.gain.value = 0; s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 5200; h.type = 'highpass'; h.frequency.value = 420; s.connect(f).connect(h).connect(rainBus).connect(master); s.start(); } rainBus.gain.setTargetAtTime(v * .13, ac.currentTime, .4); }
export function thunder(v = 1) { if (!ac) return; const t = ac.currentTime; for (const [o, l, f, k] of [[0, .5, 900, .5], [.12, 2.2, 190, .9], [.7, 3.4, 95, 1.1]]) hiss(t + o, l, k * v * .7, f, master, 'lowpass'); }
export function mute(v) { audio.muted = v; if (master) master.gain.setTargetAtTime(v ? 0 : .7, ac.currentTime, .03); }
export function drive(on, speed, thr, slip, kind) {
  if (!ac) return; const t = ac.currentTime, gear = kind === 'heli' || kind === 'airboat' ? 0 : speed % 13, base = kind === 'heli' ? 24 : kind === 'airboat' ? 46 + speed * 1.6 : 38 + gear * 5.5 + (speed > 13 ? 22 : 0);
  eng.o1.frequency.setTargetAtTime(base, t, .06); eng.o2.frequency.setTargetAtTime(base * .502, t, .06); eng.f.frequency.setTargetAtTime(170 + thr * 420 + speed * 9, t, .08); eng.g.gain.setTargetAtTime(on ? .05 + thr * .06 : 0, t, .1); skid.sg.gain.setTargetAtTime(on ? Math.min(.16, slip * .035) : 0, t, .05); live.want = !!on; radioBus.gain.setTargetAtTime(on && audio.station > 1 && audio.station < OFF ? .5 : 0, t, .2);
}
function tone(f, t, len, type, vol, bus = master, slide) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g).connect(bus); o.start(t); o.stop(t + len + .02); }
function hiss(t, len, vol, freq, bus = master, type = 'highpass') { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * .5, len + .02); }
export const sfx = {
  horn() { if (ac) for (const f of [392, 494]) tone(f, ac.currentTime, .4, 'square', .07); },
  thump(v = 1) { if (!ac) return; const t = ac.currentTime; tone(120, t, .22, 'sine', .4 * v, master, 40); hiss(t, .2, .3 * v, 700, master, 'lowpass'); },
  slap() { if (ac) hiss(ac.currentTime, .07, .5, 1800, master, 'bandpass'); }, whoosh() { if (ac) hiss(ac.currentTime, .18, .12, 900, master, 'bandpass'); },
  coin() { if (!ac) return; const t = ac.currentTime; [76, 81, 88].forEach((m, i) => tone(mtof(m), t + i * .07, .22, 'triangle', .18)); }, bad() { if (!ac) return; const t = ac.currentTime; [55, 51, 46].forEach((m, i) => tone(mtof(m), t + i * .16, .4, 'sawtooth', .1)); },
  door() { if (!ac) return; tone(180, ac.currentTime, .09, 'square', .1, master, 70); hiss(ac.currentTime + .03, .07, .25, 500, master, 'lowpass'); }, splash() { if (ac) hiss(ac.currentTime, .9, .4, 900, master, 'bandpass'); },
  siren(v, t0) { if (ac && v > .01) tone(t0 % 1 < .5 ? 640 : 920, ac.currentTime, .3, 'triangle', .06 * v); }, crow() { if (!ac) return; const t = ac.currentTime; [[620, .12, 760], [820, .12, 900], [1050, .5, 640]].forEach(([f, l, s], i) => tone(f, t + i * .15, l, 'sawtooth', .035, master, s)); },
};
const kick = (t, v = .55) => tone(130, t, .2, 'sine', v, radioBus, 42), snare = (t, v = .3) => { hiss(t, .12, v, 1400, radioBus); tone(210, t, .08, 'triangle', v * .7, radioBus, 150); }, hat = (t, v = .08, l = .04) => hiss(t, l, v, 7500, radioBus), clav = (t) => tone(2350, t, .06, 'sine', .22, radioBus);
function schedule() {
  if (ac.state !== 'running') { audio.next = ac.currentTime + .05; return; } const S = audio.station - 2, bpm = [94, 104, 126][S] || 100, st = 60 / bpm / 4; if (audio.next < ac.currentTime - .5) audio.next = ac.currentTime;
  while (audio.next < ac.currentTime + .15) {
    const t = audio.next, i = audio.step++ % 128, s = i % 16, bar = Math.floor(i / 16);
    if (S === 0) { const root = [45, 41, 48, 43][bar % 4], min = bar % 4 === 0; if (s % 4 === 0) kick(t); if ([3, 6, 11, 14].includes(s)) snare(t, .24); if (s % 2 === 0) hat(t); if ([0, 3, 6, 8, 11, 14].includes(s)) tone(mtof(root - 12), t, st * 2, 'triangle', .34, radioBus); if ([0, 6, 12].includes(s)) for (const n of [0, min ? 3 : 4, 7]) tone(mtof(root + 12 + n), t, .35, 'square', .035, radioBus); const mel = [76, , , 74, , , 72, , , 71, , 72, , , 69,][s]; if (mel && bar % 2) tone(mtof(mel - (bar > 3 ? 5 : 0)), t, .24, 'triangle', .12, radioBus); }
    if (S === 1) { const ch = [[57, 60, 64], [50, 53, 57], [52, 56, 59], [57, 60, 64]][bar % 4], two = bar % 2; if ((two ? [4, 8] : [0, 6, 12]).includes(s)) clav(t); if ([6, 12].includes(s)) tone(mtof((s === 12 ? [50, 52, 57, 57][bar % 4] : ch[0]) - 24), t, st * 5, 'triangle', .42, radioBus); const mo = [0, 2, 1, , 2, , 1, 2, , 0, , 2, 1, , 2, 1][s]; if (mo !== undefined) for (const o of [12, 24]) tone(mtof(ch[mo] + o), t, .16, 'triangle', .1, radioBus); if (s % 4 === 0) tone(320, t, .09, 'sine', .14, radioBus, 240); if ([6, 7, 14, 15].includes(s)) tone(s % 2 ? 300 : 230, t, .13, 'sine', .22, radioBus, 200); hat(t, s % 2 ? .02 : .045, .05); if (bar > 3 && [2, 5, 8, 11].includes(s)) tone(mtof(ch[(s + bar) % 3] + 24), t, .2, 'sawtooth', .035, radioBus); }
    if (S === 2) { if ([0, 3, 6, 10].includes(s)) tone(95, t, .5, 'sine', .5, radioBus, 34); if (s === 4 || s === 12) snare(t, .34); hat(t, s % 4 === 2 ? .1 : .04); if (s === 7 || (s === 15 && bar % 2)) tone(840, t, .07, 'square', .07, radioBus); const r = [52, 52, 48, 50][bar % 4]; if ([0, 2, 5, 7, 8, 10, 13].includes(s)) tone(mtof(r + 12 + [0, 7, 10, 12][s % 4]), t, .12, 'sawtooth', .05, radioBus); if (bar > 3 && s % 8 === 0) for (const n of [0, 3, 7]) tone(mtof(r + 24 + n), t, .4, 'square', .018, radioBus); }
    audio.next += st;
  }
}
