// Visual + audio effects: TNT, explosions, school bus, warning lanes, floating text.
import * as THREE from 'three';
import { itemTextures } from './stickman.js';
import { groundAt } from './world.js';
import { swordSound, nukeSiren, rifleShot, rifleReload, tractorEngine, teleportSound, ENGINE_LOOP } from './config.js';

// ---------- tiny synth (no audio files needed) ----------
let actx = null;
export function unlockAudio() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* no audio */ }
  if (actx) for (const k in clips) loadClip(k);
}
// mp3 clips decoded once into WebAudio buffers (falls back to <audio> until decoded)
const clips = { sword: { url: swordSound }, siren: { url: nukeSiren }, shot: { url: rifleShot }, reload: { url: rifleReload }, engine: { url: tractorEngine }, teleport: { url: teleportSound } };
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
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = 'bold 40px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(text, 128, 32);
  x.fillStyle = color; x.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  s.scale.set(2 * size, 0.5 * size, 1); s.renderOrder = 20;
  return s;
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.list = [];          // generic timed effects {obj, life, age, update}
    this.tnts = new Map();
    this.warns = new Map();
    this.shake = 0;
    this.particleGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
  }

  add(obj, life, update) { this.scene.add(obj); this.list.push({ obj, life, age: 0, update }); }

  tnt(id, p, v) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: itemTextures.tnt, transparent: true, alphaTest: 0.1 }));
    s.scale.set(0.9, 0.9, 1); s.position.set(p[0], p[1], p[2]);
    this.scene.add(s);
    this.tnts.set(id, { s, v: new THREE.Vector3(...v), landed: false, t: 0 });
  }

  boom(id, p, camPos) {
    const e = this.tnts.get(id);
    if (e) { this.scene.remove(e.s); this.tnts.delete(id); }
    const pos = new THREE.Vector3(...p);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.9 }));
    ball.position.copy(pos);
    this.add(ball, 0.5, (o, k) => { o.scale.setScalar(0.5 + k * 4); o.material.opacity = 0.9 * (1 - k); o.material.color.setHSL(0.1 - k * 0.1, 1, 0.55 - k * 0.3); });
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? 0xff5a1f : 0x444444 }));
      m.position.copy(pos);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 6);
      this.add(m, 0.9, (o, k, dt) => { v.y -= 20 * dt; o.position.addScaledVector(v, dt); o.rotation.x += dt * 8; o.scale.setScalar(1 - k); });
    }
    const d = camPos.distanceTo(pos);
    this.shake = Math.max(this.shake, Math.max(0, 1 - d / 25) * 0.6);
    sfx.boom(Math.max(0.2, 1 - d / 40));
  }

  // King Chess: a puff of smoke where somebody turns into a pawn (or back)
  puff(p, color = 0xffffff) {
    const pos = new THREE.Vector3(...p);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
      m.position.set(pos.x, pos.y + 0.3 + Math.random() * 1.4, pos.z);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 2);
      this.add(m, 0.7, (o, k, dt) => { o.position.addScaledVector(v, dt); o.scale.setScalar(1.6 + k * 3); o.material.opacity = 1 - k; });
    }
  }

  // the tractor hits the ground: dust ring, heavy thud, camera shake nearby
  thud(p, camPos) {
    const pos = new THREE.Vector3(...p);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0x9a8466 : 0xc8b28a, transparent: true }));
      m.position.set(pos.x + Math.cos(a) * 1.8, pos.y + 0.2, pos.z + Math.sin(a) * 1.8);
      m.scale.setScalar(2.5);
      const v = new THREE.Vector3(Math.cos(a), 0.25 + Math.random() * 0.3, Math.sin(a)).multiplyScalar(5 + Math.random() * 4);
      this.add(m, 1.1, (o, k, dt) => { v.multiplyScalar(1 - dt * 2.5); o.position.addScaledVector(v, dt); o.scale.setScalar(2.5 + k * 4); o.material.opacity = 1 - k; });
    }
    const d = camPos.distanceTo(pos);
    this.shake = Math.max(this.shake, Math.max(0, 1 - d / 30) * 0.9);
    noise(0.7, 0.8 * Math.max(0.15, 1 - d / 50), 250); tone(55, 0.5, 'sine', 0.5 * Math.max(0.15, 1 - d / 50), 0, 30);
  }

  // the bus smashes into the tractor
  crash(p, camPos) {
    const pos = new THREE.Vector3(...p);
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({ color: [0xcc1111, 0x222222, 0xffc20e][i % 3] }));
      m.position.copy(pos);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 8);
      this.add(m, 1.2, (o, k, dt) => { v.y -= 20 * dt; o.position.addScaledVector(v, dt); o.rotation.x += dt * 10; o.rotation.z += dt * 7; });
    }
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
      if (!honked && o.position.distanceTo(camPos) < 35) { honked = true; sfx.horn(); }
    });
  }

  nukeBoom(p) {
    const pos = new THREE.Vector3(...p);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffee, transparent: true, depthWrite: false }));
    flash.position.copy(pos);
    this.add(flash, 2.5, (o, k) => { o.scale.setScalar(5 + k * 70); o.material.opacity = 1 - k; });
    const cloud = new THREE.Group();
    const fire = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 4.5, 18, 16), fire);
    stem.position.y = 9; cloud.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 14), fire);
    cap.scale.y = 0.6; cap.position.y = 19; cloud.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 2, 8, 24), fire);
    ring.rotation.x = Math.PI / 2; ring.position.y = 13; cloud.add(ring);
    cloud.position.copy(pos);
    this.add(cloud, 7, (o, k) => {
      const g = Math.min(1, k * 3);
      o.scale.set(0.3 + g * 0.9, 0.2 + g, 0.3 + g * 0.9);
      fire.color.setHSL(0.07 - k * 0.07, 1 - k * 0.8, 0.55 - k * 0.25);
      fire.opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
    });
    this.shake = 2;
    sfx.nuke();
  }

  // sniper shot: muzzle flash, a fading tracer and a puff where it landed (red on a player)
  shot(from, to, hit) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    if (len > 0.05) {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 5, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.85, depthWrite: false }));
      tr.position.copy(a).add(b).multiplyScalar(0.5);
      tr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      this.add(tr, 0.25, (o, k) => { o.material.opacity = 0.85 * (1 - k); });
    }
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true }));
    fl.position.copy(a);
    this.add(fl, 0.08, (o, k) => { o.scale.setScalar(1 + k * 2); o.material.opacity = 1 - k; });
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({ color: hit ? 0xcc1111 : 0x9a8f80 }));
      m.position.copy(b); m.scale.setScalar(0.35);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 2);
      this.add(m, 0.45, (o, k, dt) => { v.y -= 12 * dt; o.position.addScaledVector(v, dt); o.scale.setScalar(0.35 * (1 - k)); });
    }
  }

  floatText(pos, text, color) {
    const s = textSprite(text, color, 1);
    s.position.copy(pos);
    const y0 = pos.y;
    this.add(s, 1.1, (o, k) => { o.position.y = y0 + k * 1.2; o.material.opacity = 1 - k * k; });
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
      if (e.t > 4) { this.scene.remove(e.s); this.tnts.delete(id); }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.age += dt;
      const k = Math.min(1, f.age / f.life);
      f.update?.(f.obj, k, dt, f.age);
      if (f.age >= f.life) { this.scene.remove(f.obj); this.list.splice(i, 1); }
    }
    this.shake = Math.max(0, this.shake - dt * 1.5);
  }
}
