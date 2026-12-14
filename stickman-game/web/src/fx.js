// Visual + audio effects: TNT, explosions, school bus, warning lanes, floating text.
import * as THREE from 'three';
import { itemTextures } from './stickman.js';
import { groundAt } from './world.js';
import { fatLine, setLine } from './fatline.js';
import { swordSound, nukeSiren, rifleShot, rifleReload, tractorEngine, teleportSound, whipSnap, electricSound, akShotSound, akMagOutSound, akMagInSound, akBoltSound, ENGINE_LOOP } from './config.js';

// ---------- tiny synth (no audio files needed) ----------
let actx = null;
export function unlockAudio() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* no audio */ }
  if (actx) for (const k in clips) loadClip(k);
}
// mp3 clips decoded once into WebAudio buffers (falls back to <audio> until decoded)
const clips = { sword: { url: swordSound }, siren: { url: nukeSiren }, shot: { url: rifleShot }, reload: { url: rifleReload }, engine: { url: tractorEngine }, teleport: { url: teleportSound }, whip: { url: whipSnap }, electric: { url: electricSound }, akShot: { url: akShotSound }, akOut: { url: akMagOutSound }, akIn: { url: akMagInSound }, akBolt: { url: akBoltSound } };
function loadClip(k) {
  const c = clips[k];
  if (c.buf || c.loading) return;
  c.loading = true;
  fetch(c.url).then(r => r.arrayBuffer())
    .then(b => new Promise((ok, bad) => actx.decodeAudioData(b, ok, bad)))
    .then(buf => { c.buf = buf; }).catch(() => { c.loading = false; });
}
function playClip(k, vol) {
  const c = clips[k];
  if (actx && c.buf) {
    const s = actx.createBufferSource(), g = actx.createGain();
    s.buffer = c.buf; g.gain.value = vol;
    s.connect(g).connect(actx.destination); s.start();
    return { stop: () => { try { s.stop(); } catch (e) { /* already stopped */ } } };
  }
  try { const a = new Audio(c.url); a.volume = vol; a.play().catch(() => {}); return { stop: () => a.pause() }; } catch (e) { return { stop() {} }; }
}
function playSword(vol) { playClip('sword', vol); }

// tractor engine: one endless loop; volume (distance) and pitch (speed) follow the tractor
let engine = null;
export function engineSound(vol, rate) {
  if (!actx || !clips.engine.buf) return;
  if (vol <= 0.001) {
    if (engine) { const e = engine; engine = null; e.g.gain.setTargetAtTime(0, actx.currentTime, 0.15); setTimeout(() => { try { e.s.stop(); } catch (er) { /* stopped */ } }, 800); }
    return;
  }
  if (!engine) {
    const s = actx.createBufferSource(), g = actx.createGain();
    s.buffer = clips.engine.buf; s.loop = true;
    s.loopStart = ENGINE_LOOP.start; s.loopEnd = ENGINE_LOOP.start + ENGINE_LOOP.len;
    g.gain.value = 0;
    s.connect(g).connect(actx.destination); s.start(0, ENGINE_LOOP.start);
    engine = { s, g };
  }
  engine.g.gain.setTargetAtTime(vol, actx.currentTime, 0.1);
  engine.s.playbackRate.setTargetAtTime(rate, actx.currentTime, 0.2);
}
let sirenPlaying = null;
function playSiren() {           // one siren at a time; a new nuke restarts it
  sirenPlaying?.stop();
  sirenPlaying = playClip('siren', 0.8);
}
function tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slide = 0) {
  if (!actx) return;
  const t = actx.currentTime + when;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = 0.5, cutoff = 800) {
  if (!actx) return;
  const n = Math.floor(actx.sampleRate * dur);
  const buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = vol;
  s.connect(f).connect(g).connect(actx.destination); s.start();
}
export const sfx = {
  boom: (vol = 1) => { noise(0.9, 0.9 * vol, 600); tone(70, 0.6, 'sine', 0.5 * vol, 0, 30); },
  punch: () => noise(0.12, 0.4, 1500),
  // SCP-5650 and the frozen pond
  splash: (vol = 1) => { noise(0.6, 0.5 * vol, 1800); tone(180, 0.3, 'sine', 0.12 * vol, 0, 60); },
  crack: (vol = 1) => { noise(0.08, 0.6 * vol, 5000); noise(0.25, 0.35 * vol, 2500); tone(900, 0.15, 'square', 0.05 * vol, 0.05, 300); },
  freeze: () => { for (let i = 0; i < 6; i++) tone(1200 + i * 260, 0.25, 'sine', 0.06, i * 0.05, 2400 + i * 200); },
  bubblePop: (vol = 1) => { tone(700, 0.08, 'sine', 0.25 * vol, 0, 1600); noise(0.05, 0.2 * vol, 4000); },
  burp: () => { tone(110, 0.5, 'sawtooth', 0.12, 0, 70); tone(90, 0.4, 'square', 0.05, 0.1, 60); },
  kiss: () => { tone(500, 0.12, 'sine', 0.2, 0, 1400); tone(900, 0.18, 'sine', 0.15, 0.12, 300); noise(0.06, 0.3, 3000); },
  suck: () => { noise(1.8, 0.25, 900); tone(200, 1.8, 'sine', 0.05, 0, 500); },
  whoosh: (vol = 1) => { noise(0.35, 0.45 * vol, 1200); },
  thump: (vol = 1) => { noise(0.4, 0.8 * vol, 400); tone(60, 0.5, 'sine', 0.5 * vol, 0, 30); },
  fishHit: (vol = 1) => { tone(160, 0.1, 'square', 0.1 * vol, 0, 90); noise(0.08, 0.25 * vol, 1200); },
  beamCharge: () => { tone(120, 2.5, 'sawtooth', 0.08, 0, 900); tone(240, 2.5, 'sine', 0.06, 0, 1800); },
  beam: () => { noise(1.6, 0.7, 2500); tone(90, 1.6, 'sawtooth', 0.18, 0, 70); },
  fanfare: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.6 : 0.18, 'triangle', 0.18, i * 0.15)); },
  chomp: () => { noise(0.15, 0.7, 900); tone(140, 0.2, 'square', 0.15, 0, 60); },
  fishGulp: () => { tone(300, 0.25, 'sine', 0.25, 0, 90); tone(200, 0.3, 'sine', 0.2, 0.25, 70); },
  thunder: () => { noise(1.4, 0.6, 300); },
  hatch: (vol = 1) => { tone(330, 0.3, 'square', 0.1 * vol, 0, 160); tone(500, 0.25, 'triangle', 0.08 * vol, 0.12, 260); noise(0.15, 0.25 * vol, 3000); },   // metal lid clang
  hit: () => tone(220, 0.15, 'square', 0.12, 0, 110),
  horn: (vol = 1) => { tone(330, 0.5, 'square', 0.12 * vol); tone(415, 0.5, 'square', 0.1 * vol); tone(330, 0.6, 'square', 0.12 * vol, 0.6); tone(415, 0.6, 'square', 0.1 * vol, 0.6); },
  ring: () => { for (let i = 0; i < 3; i++) { tone(880, 0.25, 'sine', 0.12, i * 0.6); tone(1100, 0.25, 'sine', 0.08, i * 0.6 + 0.05); } },
  gulp: () => { for (let i = 0; i < 4; i++) tone(300 + i * 40, 0.12, 'sine', 0.15, i * 0.22, 150); },
  hic: () => { tone(500, 0.12, 'triangle', 0.2, 0, 900); },
  sad: () => { tone(440, 0.6, 'triangle', 0.15, 0, 330); tone(330, 0.9, 'triangle', 0.15, 0.6, 220); },
  roar: () => { noise(0.8, 0.6, 400); tone(110, 0.8, 'sawtooth', 0.2, 0, 70); },
  siren: () => { for (let i = 0; i < 3; i++) { tone(500, 0.45, 'sawtooth', 0.08, i * 0.9, 900); tone(900, 0.45, 'sawtooth', 0.08, i * 0.9 + 0.45, 500); } },
  nuke: () => { noise(3.5, 1, 300); tone(50, 3, 'sine', 0.6, 0, 20); },
  buzz: () => { tone(120, 0.6, 'sawtooth', 0.12); tone(122, 0.6, 'square', 0.06); },
  sword: (vol = 1) => playSword(vol),
  rifleShot: (vol = 1) => playClip('shot', vol),
  rifleReload: (vol = 1) => playClip('reload', vol),
  teleport: (vol = 1) => playClip('teleport', vol),
  whip: (vol = 1) => playClip('whip', vol),   // whoosh, then the crack 0.26 s in
  electric: (vol = 1) => playClip('electric', vol),
  akShot: (vol = 1) => playClip('akShot', vol),
  akOut: (vol = 1) => playClip('akOut', vol),
  akIn: (vol = 1) => playClip('akIn', vol),
  akBolt: (vol = 1) => playClip('akBolt', vol),
  zap: (vol = 1) => { noise(0.18, 0.5 * vol, 6000); tone(1800, 0.12, 'square', 0.08 * vol, 0, 300); tone(900, 0.15, 'sawtooth', 0.06 * vol, 0.04, 2400); },
  nukeSiren: () => playSiren(),
  pop: () => tone(600, 0.1, 'sine', 0.15, 0, 1200),
};

// ---------- school bus model ----------
function busSideTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#ffc20e'; x.fillRect(0, 0, 512, 160);
  x.fillStyle = '#222'; x.fillRect(0, 98, 512, 10);
  x.fillStyle = '#1d2a44';
  for (let i = 0; i < 6; i++) x.fillRect(30 + i * 78, 18, 62, 52);
  x.fillStyle = '#111'; x.font = 'bold 34px sans-serif'; x.textAlign = 'center';
  x.fillText('SCHOOL BUS', 256, 145);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let busTex = null;
function makeBus() {
  busTex = busTex || busSideTexture();
  const g = new THREE.Group();
  const yellow = new THREE.MeshLambertMaterial({ color: 0xffc20e });
  const side = new THREE.MeshLambertMaterial({ map: busTex });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1d2a44 });
  const black = new THREE.MeshLambertMaterial({ color: 0x111111 });
  // box faces: +x, -x, +y, -y, +z(front), -z
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 9), [side, side, yellow, yellow, yellow, yellow]);
  body.position.y = 1.9; body.castShadow = true; g.add(body);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 1.4), yellow);
  hood.position.set(0, 1.2, 5.2); hood.castShadow = true; g.add(hood);
  const wind = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.05), dark);
  wind.position.set(0, 2.5, 4.51); g.add(wind);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.3, 0.3), black);
  bumper.position.set(0, 0.7, 5.9); g.add(bumper);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), lightMat); l.position.set(s * 0.9, 1.3, 5.9); g.add(l);
    const r = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2222 })); r.position.set(s * 1.0, 3.0, 4.52); g.add(r);
  }
  const wheelGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.4, 14); wheelGeo.rotateZ(Math.PI / 2);
  g.wheels = [];
  for (const z of [-3, 3.6]) for (const s of [-1, 1]) {
    const w = new THREE.Mesh(wheelGeo, black); w.position.set(s * 1.3, 0.6, z); g.add(w); g.wheels.push(w);
  }
  return g;
}

function textSprite(text, color = '#fff', size = 1) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.font = 'bold 76px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
  x.lineWidth = 14; x.strokeStyle = 'rgba(0,0,0,.9)'; x.strokeText(text, 256, 64, 500);
  x.shadowColor = 'transparent';
  const gr = x.createLinearGradient(0, 30, 0, 100); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, color); gr.addColorStop(1, color);
  x.fillStyle = gr; x.fillText(text, 256, 64, 500);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  s.scale.set(2 * size, 0.5 * size, 1); s.renderOrder = 20;
  return s;
}

// ---------- particle textures (drawn once) ----------
const canvasTexture = (n, draw) => {
  const c = document.createElement('canvas'); c.width = c.height = n;
  draw(c.getContext('2d'), n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const TEX = {
  // soft round glow (fire, flashes, sparkles)
  soft: canvasTexture(64, (x, n) => { const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); }),
  // lumpy smoke puff
  smoke: canvasTexture(128, (x, n) => {
    for (let i = 0; i < 14; i++) {
      const cx = n / 2 + (Math.random() - 0.5) * n * 0.36, cy = n / 2 + (Math.random() - 0.5) * n * 0.36, r = n * (0.16 + Math.random() * 0.2);
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    }
  }),
  // four-pointed sparkle
  star: canvasTexture(64, (x, n) => {
    const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.6)'); g.addColorStop(0.5, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, n, n);
    x.fillStyle = 'rgba(255,255,255,0.95)';
    x.beginPath(); x.moveTo(n / 2, 2); x.lineTo(n / 2 + 3, n / 2 - 3); x.lineTo(n - 2, n / 2); x.lineTo(n / 2 + 3, n / 2 + 3); x.lineTo(n / 2, n - 2); x.lineTo(n / 2 - 3, n / 2 + 3); x.lineTo(2, n / 2); x.lineTo(n / 2 - 3, n / 2 - 3); x.fill();
  }),
};
export const FX_TEX = TEX;
const _c0 = new THREE.Color(), _c1 = new THREE.Color();
const rand = (a, b) => a + Math.random() * (b - a);
const randDir = (up = 0.3) => new THREE.Vector3(Math.random() - 0.5, Math.random() * (1 - up) + up - 0.5 + 0.5 * up, Math.random() - 0.5).normalize();

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.list = [];          // generic timed effects {obj, life, age, update}
    this.tnts = new Map();
    this.warns = new Map();
    this.shake = 0;
    this.particleGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
    // one light that every explosion / muzzle flash borrows for a moment (a fixed number of
    // lights keeps the shaders from recompiling)
    this.flashLight = new THREE.PointLight(0xffa040, 0, 28, 1.6);
    scene.add(this.flashLight);
    this.flashLeft = 0; this.flashMax = 1; this.flashPower = 0;
  }

  add(obj, life, update) { this.scene.add(obj); this.list.push({ obj, life, age: 0, update }); }

  // ---------- particle helpers ----------
  // one soft sprite particle: pos/vel Vector3, life s, size [start, end], color hex or [from, to],
  // opacity [start, end], gravity, drag, additive blending, texture name
  spawn(o) {
    const m = new THREE.SpriteMaterial({ map: TEX[o.tex || 'soft'], transparent: true, depthWrite: false, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, rotation: Math.random() * 6.28 });
    const sp = new THREE.Sprite(m);
    sp.position.copy(o.pos);
    const v = o.vel ? o.vel.clone() : new THREE.Vector3();
    const [s0, s1] = o.size || [1, 1], [a0, a1] = o.opacity || [1, 0];
    const col = Array.isArray(o.color) ? o.color : [o.color ?? 0xffffff, o.color ?? 0xffffff];
    const g = o.gravity || 0, drag = o.drag || 0, spin = o.spin ?? (Math.random() - 0.5) * 2;
    sp.scale.setScalar(s0);
    m.color.setHex(col[0]);
    this.add(sp, o.life || 1, (p, k, dt) => {
      v.y -= g * dt; if (drag) v.multiplyScalar(Math.max(0, 1 - drag * dt));
      p.position.addScaledVector(v, dt);
      if (o.floor !== undefined && p.position.y < o.floor) { p.position.y = o.floor; v.y = Math.abs(v.y) * 0.3; v.x *= 0.6; v.z *= 0.6; }
      const e = 1 - (1 - k) * (1 - k);
      p.scale.setScalar(s0 + (s1 - s0) * e);
      m.opacity = a0 + (a1 - a0) * k;
      if (col[0] !== col[1]) m.color.copy(_c0.setHex(col[0]).lerp(_c1.setHex(col[1]), Math.min(1, k * (o.colorSpeed || 1))));
      m.rotation += spin * dt;
    });
    return sp;
  }

  // a burst of n particles around pos flying out at speed [min, max]
  burst(pos, n, o) {
    for (let i = 0; i < n; i++) {
      const dir = o.dir ? o.dir.clone().add(randDir(0).multiplyScalar(o.spread ?? 0.5)).normalize() : randDir(o.up ?? 0.2);
      const at = pos.clone(); if (o.jitter) at.add(randDir(0).multiplyScalar(Math.random() * o.jitter));
      this.spawn({ ...o, pos: at, vel: dir.multiplyScalar(rand(...(o.speed || [2, 5]))), life: rand(...(o.life || [0.6, 1])), size: o.size ? [o.size[0] * rand(0.7, 1.3), o.size[1] * rand(0.7, 1.3)] : [1, 1] });
    }
  }

  // flat ring spreading out over the ground
  groundRing(pos, color, r1, life = 0.6, width = 0.25, opacity = 0.85) {
    const m = new THREE.Mesh(new THREE.RingGeometry(1 - width, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.copy(pos); m.position.y += 0.08; m.userData.own = true;
    this.add(m, life, (o, k) => { const e = 1 - (1 - k) * (1 - k) * (1 - k); o.scale.setScalar(0.3 + e * r1); o.material.opacity = opacity * (1 - k); });
  }

  // a dark burn mark that fades away
  scorch(pos, r, life = 6) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ map: TEX.soft, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.copy(pos); m.position.y += 0.04; m.userData.own = true;
    this.add(m, life, (o, k) => { o.material.opacity = 0.55 * (1 - k * k); });
  }

  // borrow the flash light: color, brightness, how long
  light(pos, color, power, life) {
    this.flashLight.position.copy(pos); this.flashLight.position.y += 1.5;
    this.flashLight.color.setHex(color);
    this.flashPower = power; this.flashLeft = this.flashMax = life;
  }

  // a lightning bolt between two points: a jagged white-hot core in a blue glow, with a forked
  // branch, re-jagged every frame so it crackles
  bolt(a, b, life = 0.3) {
    const n = 14, len = a.distanceTo(b), jit = Math.min(1.1, len * 0.16);
    const glow = fatLine(n, 0x2f8cff, 9, 0.5), core = fatLine(n, 0xf2fbff, 2.6, 1), fork = fatLine(6, 0x9fdcff, 2, 0.8);
    const g = new THREE.Group(); g.add(glow, core, fork);
    const zig = () => {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const p = a.clone().lerp(b, i / (n - 1));
        if (i && i < n - 1) p.add(new THREE.Vector3((Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit));
        pts.push(p);
      }
      setLine(glow, pts); setLine(core, pts);
      const from = pts[3 + (Math.random() * (n - 6) | 0)], dir = b.clone().sub(a).normalize(), fp = [from.clone()];
      for (let i = 1; i < 6; i++) fp.push(fp[i - 1].clone().addScaledVector(dir, len * 0.06).add(new THREE.Vector3((Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit)));
      setLine(fork, fp);
    };
    zig();
    this.add(g, life, (o, k) => {
      zig();
      const f = (1 - k) * (Math.random() < 0.25 ? 0.25 : 1);
      glow.material.opacity = 0.5 * f; core.material.opacity = f; fork.material.opacity = 0.8 * f;
      if (k >= 0.999) for (const l of o.children) l.userData.dispose();
    });
    this.burst(b, 10, { tex: 'star', speed: [2, 6], life: [0.15, 0.35], size: [0.45, 0.05], color: [0xffffff, 0x6fd8ff], add: true });
    this.flare(b, 0x9fe4ff, 2, 0.15);
  }

  // one bullet: a short bright streak, a muzzle flash, and sparks (or a puff of red) where it hit
  bullet(a, b, hit) {
    const len = a.distanceTo(b);
    if (len > 0.3) {
      const g = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, Math.min(len, 6), 4, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.userData.own = true;
      const dir = b.clone().sub(a).normalize();
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.add(g, 0.09, (o, k) => { o.position.copy(a).addScaledVector(dir, Math.min(1, k * 1.6) * len - Math.min(len, 6) / 2); o.material.opacity = 1 - k; });
    }
    this.flare(a, 0xffc860, 0.9, 0.05);
    if (hit) this.burst(b, 6, { tex: 'smoke', speed: [0.6, 2], life: [0.2, 0.4], size: [0.2, 0.6], color: [0xd01818, 0x700000], opacity: [0.9, 0], drag: 4 });
    else this.burst(b, 5, { tex: 'star', speed: [2, 5], life: [0.15, 0.3], size: [0.25, 0.04], color: [0xffffff, 0xffb040], add: true, gravity: 10 });
  }

  // a spent case flying out of the right side of the gun
  shell(at, right) {
    const m = new THREE.Mesh(this.shellGeo || (this.shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.035, 6)), this.shellMat || (this.shellMat = new THREE.MeshLambertMaterial({ color: 0xd9a441, emissive: 0x3a2a08 })));
    m.position.copy(at);
    const v = right.clone().multiplyScalar(1.6 + Math.random()).add(new THREE.Vector3(0, 1.8 + Math.random(), 0));
    const spin = new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20);
    this.add(m, 0.9, (o, k, dt) => { v.y -= 14 * dt; o.position.addScaledVector(v, dt); o.rotation.x += spin.x * dt; o.rotation.z += spin.z * dt; });
  }

  // a big bright glow that pops and fades
  flare(pos, color, size, life = 0.25) {
    this.spawn({ pos, color, size: [size * 0.4, size], opacity: [1, 0], life, add: true });
  }

  // ---------- small effects ----------
  // somebody got hurt: a burst of sparks and a little ring
  hitSpark(pos, big = false) {
    this.burst(pos, big ? 14 : 8, { speed: [3, 7], life: [0.25, 0.45], size: [0.45, 0.05], color: [0xffffff, 0xff3b30], add: true, tex: 'star', gravity: 6 });
    this.flare(pos, 0xff8a7a, big ? 2.2 : 1.4, 0.18);
  }

  // a sword swing: a bright crescent sweeping round in front of the swinger
  swingArc(pos, ry) {
    const m = new THREE.Mesh(new THREE.RingGeometry(1.1, 2.3, 24, 1, -Math.PI / 2 - 1.1, 2.2), new THREE.MeshBasicMaterial({ map: TEX.soft, color: 0xa8f6ff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(m); g.userData.own = true;
    g.position.copy(pos); g.position.y += 1.15; g.rotation.y = ry;
    this.add(g, 0.26, (o, k) => { m.rotation.set(-Math.PI / 2 + 0.15, 0, 0.9 - k * 1.8); m.material.opacity = 0.9 * (1 - k * k); m.scale.setScalar(0.9 + k * 0.25); });
  }

  // somebody died: a puff of smoke and a soul floating up
  death(pos, color = 0xffffff) {
    const at = pos.clone(); at.y += 0.9;
    this.burst(at, 16, { tex: 'smoke', speed: [1, 3.5], life: [0.8, 1.3], size: [1, 2.6], color: [0xffffff, 0x8890a0], opacity: [0.8, 0], drag: 2, up: 0.4 });
    this.burst(at, 10, { tex: 'star', speed: [2, 5], life: [0.5, 0.9], size: [0.5, 0.1], color: [color, 0xffffff], add: true, gravity: -2 });
    this.spawn({ tex: 'soft', pos: at.clone(), vel: new THREE.Vector3(0, 2.2, 0), life: 1.6, size: [0.9, 1.6], color: [0xffffff, 0xbfd8ff], opacity: [0.85, 0], add: true });
  }

  // somebody (re)spawned: a pillar of light, a ring and sparkles rising
  respawn(pos, color = 0xffffff) {
    const c = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 7, 16, 1, true), new THREE.MeshBasicMaterial({ map: TEX.soft, color: c, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    beam.position.copy(pos); beam.position.y += 3.5; beam.userData.own = true;
    this.add(beam, 0.9, (o, k) => { o.material.opacity = 0.6 * (1 - k); o.scale.set(1 - k * 0.6, 1 + k * 0.4, 1 - k * 0.6); });
    this.groundRing(pos, c, 3, 0.6, 0.18);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.28, r = Math.random() * 0.8;
      this.spawn({ tex: 'star', pos: pos.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.random() * 0.5, Math.sin(a) * r)), vel: new THREE.Vector3(0, rand(2, 4.5), 0), life: rand(0.6, 1), size: [0.45, 0.1], color: c, add: true });
    }
  }


  tnt(id, p, v) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: itemTextures.tnt, transparent: true, alphaTest: 0.1 }));
    s.scale.set(0.9, 0.9, 1); s.position.set(p[0], p[1], p[2]);
    this.scene.add(s);
    this.tnts.set(id, { s, v: new THREE.Vector3(...v), landed: false, t: 0 });
  }

  boom(id, p, camPos) {
    const e = this.tnts.get(id);
    if (e) { this.scene.remove(e.s); this.tnts.delete(id); }
    const pos = new THREE.Vector3(...p), c = pos.clone(); c.y += 0.6;
    this.flare(c, 0xfff6d8, 7, 0.18);
    // fireball
    this.burst(c, 16, { speed: [1.5, 4.5], life: [0.35, 0.7], size: [1.6, 4.2], color: [0xfff1a8, 0xff3d00], colorSpeed: 1.6, opacity: [1, 0], add: true, drag: 3, jitter: 0.6, up: 0.4 });
    // smoke rising after it
    this.burst(c, 14, { tex: 'smoke', speed: [1, 3], life: [1.6, 2.6], size: [1.8, 5.5], color: [0x3a3a3a, 0x9a9a9a], opacity: [0.75, 0], drag: 1.2, gravity: -1.6, jitter: 0.8, up: 0.5 });
    // sparks and chunks
    this.burst(c, 26, { tex: 'star', speed: [7, 15], life: [0.5, 1], size: [0.4, 0.08], color: [0xffffff, 0xff8a00], add: true, gravity: 18, floor: pos.y + 0.05 });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshLambertMaterial({ color: i % 2 ? 0x5a4a3a : 0x2b2b2b }));
      m.position.copy(c);
      const v = randDir(0.5).multiplyScalar(rand(5, 10));
      this.add(m, 1.1, (o, k, dt) => { v.y -= 20 * dt; o.position.addScaledVector(v, dt); if (o.position.y < pos.y) { o.position.y = pos.y; v.y *= -0.3; v.x *= 0.5; v.z *= 0.5; } o.rotation.x += dt * 8; o.scale.setScalar(1 - k * k); });
    }
    this.groundRing(pos, 0xffc070, 6, 0.45, 0.2);
    this.scorch(pos, 2.4);
    this.light(c, 0xff8a30, 9, 0.45);
    const d = camPos.distanceTo(pos);
    this.shake = Math.max(this.shake, Math.max(0, 1 - d / 25) * 0.6);
    sfx.boom(Math.max(0.2, 1 - d / 40));
  }

  // King Chess and friends: a puff of smoke with sparkles
  puff(p, color = 0xffffff) {
    const pos = new THREE.Vector3(...p); pos.y += 0.9;
    this.burst(pos, 14, { tex: 'smoke', speed: [1.2, 3], life: [0.7, 1.1], size: [1, 2.6], color: [color, 0xffffff], opacity: [0.85, 0], drag: 2.5, jitter: 0.6, up: 0.3 });
    this.burst(pos, 12, { tex: 'star', speed: [2, 5], life: [0.4, 0.8], size: [0.55, 0.1], color: [0xffffff, color], add: true, jitter: 0.5 });
  }

  // the tractor hits the ground: a ring of dust / snow, a heavy thud, camera shake nearby
  thud(p, camPos) {
    const pos = new THREE.Vector3(...p);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      this.spawn({ tex: 'smoke', pos: pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.8, 0.4, Math.sin(a) * 1.8)), vel: new THREE.Vector3(Math.cos(a), 0.25 + Math.random() * 0.3, Math.sin(a)).multiplyScalar(rand(5, 9)), life: rand(0.9, 1.4), size: [1.5, 4.5], color: [0xe6e0d4, 0xbdb5a6], opacity: [0.85, 0], drag: 2.5 });
    }
    this.groundRing(pos, 0xfff2d0, 7, 0.6, 0.15, 0.6);
    this.burst(pos.clone().setY(pos.y + 0.3), 10, { speed: [4, 8], life: [0.6, 1], size: [0.35, 0.2], color: 0x8a7a66, gravity: 18, up: 0.6, floor: pos.y });
    const d = camPos.distanceTo(pos);
    this.shake = Math.max(this.shake, Math.max(0, 1 - d / 30) * 0.9);
    noise(0.7, 0.8 * Math.max(0.15, 1 - d / 50), 250); tone(55, 0.5, 'sine', 0.5 * Math.max(0.15, 1 - d / 50), 0, 30);
  }

  // the bus smashes into the tractor: sparks, smoke and flying parts
  crash(p, camPos) {
    const pos = new THREE.Vector3(...p);
    this.flare(pos, 0xffe0a0, 5, 0.2);
    this.burst(pos, 30, { tex: 'star', speed: [8, 16], life: [0.5, 1], size: [0.45, 0.08], color: [0xffffff, 0xffa000], add: true, gravity: 18 });
    this.burst(pos, 10, { tex: 'smoke', speed: [1, 3], life: [1.2, 2], size: [1.5, 4], color: [0x444444, 0x999999], opacity: [0.7, 0], drag: 1.5, gravity: -1 });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshLambertMaterial({ color: [0xcc1111, 0x222222, 0xffc20e][i % 3] }));
      m.position.copy(pos);
      const v = randDir(0.4).multiplyScalar(rand(8, 15));
      this.add(m, 1.2, (o, k, dt) => { v.y -= 20 * dt; o.position.addScaledVector(v, dt); o.rotation.x += dt * 10; o.rotation.z += dt * 7; });
    }
    this.light(pos, 0xffb060, 7, 0.35);
    const d = camPos.distanceTo(pos);
    this.shake = Math.max(this.shake, Math.max(0, 1 - d / 30) * 0.8);
    noise(0.5, 0.9 * Math.max(0.2, 1 - d / 50), 2500); tone(90, 0.4, 'square', 0.2 * Math.max(0.2, 1 - d / 50), 0, 40);
  }

  warn(id, p, d, time, len) {
    const g = new THREE.Group();
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, len), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.25, depthWrite: false }));
    lane.rotation.x = -Math.PI / 2; lane.position.y = 0.03;
    g.add(lane);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 32), new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
    g.add(ring);
    const label = textSprite('🚌 รถโรงเรียนมา!', '#ffdd33', 1.4); label.position.y = 2.5; g.add(label);
    g.position.set(p[0], 0, p[1]);
    g.rotation.y = Math.atan2(d[0], d[1]);
    const total = time + len / 32 + 0.3;
    this.add(g, total, (o, k, dt, age) => {
      lane.material.opacity = 0.18 + 0.15 * (Math.sin(age * 12) * 0.5 + 0.5);
      ring.scale.setScalar(1 + 0.15 * Math.sin(age * 10));
      label.visible = age < time;
    });
  }

  bus(id, p, d, speed, len, camPos) {
    const bus = makeBus();
    const dir = new THREE.Vector3(d[0], 0, d[1]);
    const start = new THREE.Vector3(p[0], 0, p[1]);
    bus.rotation.y = Math.atan2(d[0], d[1]);
    bus.position.copy(start);
    const dur = (len + 10) / speed;
    let honked = false;
    this.add(bus, dur, (o, k, dt, age) => {
      o.position.copy(start).addScaledVector(dir, age * speed);
      for (const w of o.wheels) w.rotation.x += dt * speed / 0.6;
      if (Math.random() < 0.5) {   // dust kicked up behind the wheels
        const back = o.position.clone().addScaledVector(dir, -3.5); back.y = 0.4;
        this.spawn({ tex: 'smoke', pos: back.add(new THREE.Vector3((Math.random() - 0.5) * 2.4, 0, 0)), vel: new THREE.Vector3(0, 1, 0).addScaledVector(dir, -2), life: 0.9, size: [0.8, 2.6], color: 0xd8d2c4, opacity: [0.6, 0], drag: 1.5 });
      }
      if (!honked && o.position.distanceTo(camPos) < 35) { honked = true; sfx.horn(); }
    });
  }

  nukeBoom(p) {
    const pos = new THREE.Vector3(...p);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffee, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    flash.position.copy(pos); flash.userData.own = true;
    this.add(flash, 2.2, (o, k) => { o.scale.setScalar(5 + k * 70); o.material.opacity = 1 - k; });
    this.light(pos.clone().setY(pos.y + 20), 0xffd9a0, 60, 3);
    // the mushroom cloud: a rising column and a rolling cap of fire that cools into smoke
    const sprites = [];
    const mk = (fire) => {
      const m = new THREE.SpriteMaterial({ map: TEX.smoke, transparent: true, depthWrite: false, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending, rotation: Math.random() * 6 });
      m.userData.fire = fire;
      const s = new THREE.Sprite(m); this.scene.add(s); sprites.push(s); return s;
    };
    const parts = [];
    for (let i = 0; i < 46; i++) {   // cap: on a ring that rolls outward and up
      const a = Math.random() * 6.28, r = rand(3, 11), h = rand(-2, 3);
      parts.push({ s: mk(i % 3 !== 0), cap: true, a, r, h, ph: Math.random() * 6, size: rand(7, 12) });
    }
    for (let i = 0; i < 26; i++) {   // stem
      parts.push({ s: mk(i % 2 === 0), cap: false, a: Math.random() * 6.28, r: rand(0.5, 3), h: rand(0, 1), ph: Math.random() * 6, size: rand(5, 8) });
    }
    const cloud = new THREE.Group(); cloud.userData.own = true;
    const fireCol = new THREE.Color(), smokeCol = new THREE.Color(0x9a8e88);   // light enough to see against the night sky
    this.add(cloud, 9, (o, k, dt, age) => {
      const rise = Math.min(1, age / 2.2), grow = 1 - Math.pow(1 - rise, 3);
      const heat = Math.max(0, 1 - age / 4.5);
      for (const q of parts) {
        const s = q.s;
        if (q.cap) {
          const roll = age * 0.9 + q.ph, rr = q.r * (0.4 + grow * 0.9) + Math.cos(roll) * 2;
          s.position.set(pos.x + Math.cos(q.a + age * 0.15) * rr, pos.y + 4 + grow * 20 + q.h + Math.sin(roll) * 2.2, pos.z + Math.sin(q.a + age * 0.15) * rr);
        } else {
          const hh = q.h + (q.ph / 6) * 22 * grow;
          s.position.set(pos.x + Math.cos(q.a) * q.r * (1 + grow * 0.3), pos.y + hh, pos.z + Math.sin(q.a) * q.r * (1 + grow * 0.3));
        }
        s.scale.setScalar(q.size * (0.35 + grow * 0.8));
        fireCol.setHSL(0.09 * heat + 0.01, 1, 0.45 + heat * 0.2);
        s.material.color.copy(fireCol).lerp(smokeCol, 1 - heat);
        const glowing = s.material.userData.fire && heat > 0.35;
        if ((s.material.blending === THREE.AdditiveBlending) !== glowing) { s.material.blending = glowing ? THREE.AdditiveBlending : THREE.NormalBlending; s.material.needsUpdate = true; }
        s.material.opacity = (k < 0.75 ? 1 : (1 - k) / 0.25) * (glowing ? 0.55 : q.cap ? 0.95 : 0.85);
      }
      if (k >= 1) for (const sp of sprites) this.scene.remove(sp);
    });
    // a ring of dust racing over the ground
    this.groundRing(pos, 0xffe2b0, 90, 2.6, 0.06, 0.9);
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * Math.PI * 2;
      this.spawn({ tex: 'smoke', pos: pos.clone().add(new THREE.Vector3(Math.cos(a) * 3, 1, Math.sin(a) * 3)), vel: new THREE.Vector3(Math.cos(a) * 32, 1.5, Math.sin(a) * 32), life: 2.4, size: [4, 12], color: [0xd9c8a8, 0xa89880], opacity: [0.85, 0], drag: 0.9 });
    }
    this.shake = 2;
    sfx.nuke();
  }

  // sniper shot: muzzle flash, a glowing tracer and sparks (or a red mist) where it landed
  shot(from, to, hit) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    if (len > 0.05) {
      const g = new THREE.Group(); g.userData.own = true;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, len, 5, 1, true), new THREE.MeshBasicMaterial({ color: 0xfffbe0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.add(core, glow);
      g.position.copy(a).add(b).multiplyScalar(0.5);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      this.add(g, 0.3, (o, k) => { core.material.opacity = 1 - k; glow.material.opacity = 0.35 * (1 - k); glow.scale.set(1 + k * 2, 1, 1 + k * 2); });
    }
    this.flare(a, 0xffd070, 1.2, 0.09);
    this.light(a, 0xffc070, 3, 0.08);
    const back = a.clone().sub(b).normalize();
    if (hit) {
      this.burst(b, 10, { tex: 'smoke', speed: [1, 3], life: [0.3, 0.6], size: [0.3, 0.9], color: [0xd01818, 0x700000], opacity: [0.9, 0], drag: 4, dir: back, spread: 0.9 });
      this.hitSpark(b, true);
    } else {
      this.burst(b, 10, { tex: 'star', speed: [3, 7], life: [0.25, 0.5], size: [0.3, 0.05], color: [0xffffff, 0xffb040], add: true, gravity: 12, dir: back, spread: 0.8 });
      this.burst(b, 5, { tex: 'smoke', speed: [0.5, 1.5], life: [0.6, 1], size: [0.4, 1.3], color: [0xb0a898, 0xd8d0c0], opacity: [0.7, 0], drag: 2, dir: back, spread: 0.6 });
    }
  }

  floatText(pos, text, color) {
    const s = textSprite(text, color, 1);
    s.position.copy(pos); s.position.x += (Math.random() - 0.5) * 0.4;
    const y0 = s.position.y;
    this.add(s, 1.2, (o, k) => {
      const pop = k < 0.12 ? 0.5 + (k / 0.12) * 0.75 : k < 0.22 ? 1.25 - ((k - 0.12) / 0.1) * 0.25 : 1;
      o.scale.set(2 * pop, 0.5 * pop, 1);
      o.position.y = y0 + (1 - (1 - k) * (1 - k)) * 1.3;
      o.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    });
  }

  update(dt) {
    for (const [id, e] of this.tnts) {
      e.t += dt;
      if (!e.landed) {
        e.v.y -= 25 * dt;
        e.s.position.addScaledVector(e.v, dt);
        const g = groundAt(e.s.position.x, e.s.position.z, e.s.position.y + 0.6);
        if (e.s.position.y <= g + 0.45) { e.s.position.y = g + 0.45; e.landed = true; }
      } else {
        e.s.scale.setScalar(0.9 + 0.1 * Math.sin(e.t * 30)); // fizzing
      }
      if (Math.random() < 0.6) {   // the fuse spits sparks
        const top = e.s.position.clone(); top.y += 0.45;
        this.spawn({ tex: 'star', pos: top, vel: randDir(0.6).multiplyScalar(rand(1.5, 3)), life: rand(0.2, 0.4), size: [0.3, 0.05], color: [0xffffff, 0xffa020], add: true, gravity: 6 });
      }
      if (e.t > 4) { this.scene.remove(e.s); this.tnts.delete(id); }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.age += dt;
      const k = Math.min(1, f.age / f.life);
      f.update?.(f.obj, k, dt, f.age);
      if (f.age >= f.life) {
        this.scene.remove(f.obj); this.list.splice(i, 1);
        if (f.obj.userData.own) f.obj.traverse((o) => o.geometry?.dispose());
      }
    }
    if (this.flashLeft > 0) {
      this.flashLeft -= dt;
      const k = Math.max(0, this.flashLeft / this.flashMax);
      this.flashLight.intensity = this.flashPower * k * k;
    } else this.flashLight.intensity = 0;
    this.shake = Math.max(0, this.shake - dt * 1.5);
  }
}
