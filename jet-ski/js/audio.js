// Fully synthesized audio: engine, jet pump, wind, water rush, hull slap,
// passing boats with doppler, and reward cues. No samples are loaded.
import { clamp } from './util.js';

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.vol = 0.9; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.vol;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    // shared noise
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.7 + b0 * 2.2; }
    this.noiseBuf = nb;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.loopStart = Math.random(); s.start(0, Math.random() * 1.5); return s; };
    this.noise = noise;

    // engine: saw + sub square through a soft clipper and resonant low-pass
    const eg = this.engGain = ctx.createGain(); eg.gain.value = 0;
    const lp = this.engLP = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.value = 600;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.6); }
    shaper.curve = curve;
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    this.o3 = ctx.createOscillator(); this.o3.type = 'sawtooth';
    const g1 = ctx.createGain(); g1.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    const g3 = ctx.createGain(); g3.gain.value = 0.18;
    this.o1.connect(g1); this.o2.connect(g2); this.o3.connect(g3);
    // firing pulse modulation for a lumpy 3-cylinder feel
    this.am = ctx.createGain(); this.am.gain.value = 0.7;
    this.lfo = ctx.createOscillator(); this.lfo.type = 'triangle';
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.3;
    this.lfo.connect(lfoG); lfoG.connect(this.am.gain);
    g1.connect(this.am); g2.connect(this.am); g3.connect(this.am);
    this.am.connect(shaper); shaper.connect(lp); lp.connect(eg); eg.connect(this.master);
    [this.o1, this.o2, this.o3, this.lfo].forEach((o) => o.start());
    // jet pump: band-passed noise plus a faint turbine whine
    this.pumpBP = ctx.createBiquadFilter(); this.pumpBP.type = 'bandpass'; this.pumpBP.Q.value = 4;
    this.pumpG = ctx.createGain(); this.pumpG.gain.value = 0;
    noise().connect(this.pumpBP); this.pumpBP.connect(this.pumpG); this.pumpG.connect(this.master);
    this.whine = ctx.createOscillator(); this.whine.type = 'sine';
    this.whineG = ctx.createGain(); this.whineG.gain.value = 0;
    this.whine.connect(this.whineG); this.whineG.connect(this.master); this.whine.start();
    // water rush under the hull
    this.rushLP = ctx.createBiquadFilter(); this.rushLP.type = 'lowpass'; this.rushLP.frequency.value = 700;
    this.rushG = ctx.createGain(); this.rushG.gain.value = 0;
    noise().connect(this.rushLP); this.rushLP.connect(this.rushG); this.rushG.connect(this.master);
    // wind
    this.windBP = ctx.createBiquadFilter(); this.windBP.type = 'bandpass'; this.windBP.frequency.value = 900; this.windBP.Q.value = 0.6;
    this.windG = ctx.createGain(); this.windG.gain.value = 0;
    noise().connect(this.windBP); this.windBP.connect(this.windG); this.windG.connect(this.master);
    // spray hiss when carving
    this.hissHP = ctx.createBiquadFilter(); this.hissHP.type = 'highpass'; this.hissHP.frequency.value = 2800;
    this.hissG = ctx.createGain(); this.hissG.gain.value = 0;
    noise().connect(this.hissHP); this.hissHP.connect(this.hissG); this.hissG.connect(this.master);
    // ambient shore wash
    this.ambLP = ctx.createBiquadFilter(); this.ambLP.type = 'lowpass'; this.ambLP.frequency.value = 400;
    this.ambG = ctx.createGain(); this.ambG.gain.value = 0.05;
    noise().connect(this.ambLP); this.ambLP.connect(this.ambG); this.ambG.connect(this.master);
    // passing boat voices
    this.voices = [0, 1, 2].map(() => {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const o2 = ctx.createOscillator(); o2.type = 'square';
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 2;
      const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = 700; nbp.Q.value = 1.5;
      const ng = ctx.createGain(); ng.gain.value = 0.25;
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner();
      const og = ctx.createGain(); og.gain.value = 0.35;
      o.connect(og); o2.connect(og); og.connect(f);
      noise().connect(nbp); nbp.connect(ng); ng.connect(f);
      f.connect(g); g.connect(pan); pan.connect(this.master);
      o.start(); o2.start();
      return { o, o2, f, g, pan, nbp, id: null };
    });
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, 0.05);
  }
  suspend(on) { if (!this.ctx) return; if (on) this.ctx.suspend(); else this.ctx.resume(); }

  // s: {rpm 0..1, throttle, speed m/s, air bool, carve 0..1, boost bool, active bool}
  update(s, boats, listener) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const k = 0.06;
    const on = s.active ? 1 : 0;
    const rpm = s.rpm;
    const f = 36 + rpm * 150;
    this.o1.frequency.setTargetAtTime(f, t, k);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, k);
    this.o3.frequency.setTargetAtTime(f * 2.01, t, k);
    this.lfo.frequency.setTargetAtTime(f / 3, t, k);
    this.engLP.frequency.setTargetAtTime(380 + rpm * 2600 + (s.air ? 900 : 0), t, k);
    this.engGain.gain.setTargetAtTime((0.12 + rpm * 0.16) * on, t, 0.08);
    this.pumpBP.frequency.setTargetAtTime(700 + rpm * 1900 + (s.boost ? 600 : 0), t, k);
    this.pumpG.gain.setTargetAtTime((s.air ? 0.05 : 0.04 + s.throttle * 0.1 * rpm) * on, t, 0.1);
    this.whine.frequency.setTargetAtTime(1800 + rpm * 2400 + (s.boost ? 900 : 0), t, k);
    this.whineG.gain.setTargetAtTime((0.004 + rpm * 0.01 + (s.boost ? 0.012 : 0)) * on, t, 0.1);
    const sp = clamp(s.speed / 45, 0, 1.3);
    this.rushLP.frequency.setTargetAtTime(400 + sp * 1200, t, 0.1);
    this.rushG.gain.setTargetAtTime((s.air ? 0.01 : 0.05 + sp * 0.16) * on, t, s.air ? 0.04 : 0.12);
    this.windBP.frequency.setTargetAtTime(500 + sp * 1600, t, 0.2);
    this.windG.gain.setTargetAtTime((sp * sp * 0.16 + (s.air ? 0.05 : 0)) * on, t, 0.15);
    this.hissG.gain.setTargetAtTime(clamp(s.carve, 0, 1) * sp * 0.12 * on, t, 0.08);
    // nearest boats get the voices
    const near = boats.map((b) => ({ b, d: Math.hypot(b.x - listener.x, b.z - listener.z) })).filter((e) => e.d < 160).sort((a, b) => a.d - b.d).slice(0, 3);
    this.voices.forEach((v, i) => {
      const e = near[i];
      if (!e) { v.g.gain.setTargetAtTime(0, t, 0.3); return; }
      const b = e.b;
      const dx = b.x - listener.x, dz = b.z - listener.z;
      const d = Math.max(e.d, 1);
      const vx = Math.sin(b.heading) * b.speed - listener.vx, vz = -Math.cos(b.heading) * b.speed - listener.vz;
      const radial = -(vx * dx + vz * dz) / d; // approaching > 0
      const dop = clamp(343 / (343 - radial), 0.7, 1.4);
      const base = { speed: 62, fishing: 38, yacht: 44, jetski: 95 }[b.kind] * (0.8 + b.speed / 40);
      v.o.frequency.setTargetAtTime(base * dop, t, 0.08);
      v.o2.frequency.setTargetAtTime(base * 0.5 * dop, t, 0.08);
      v.f.frequency.setTargetAtTime((b.kind === 'jetski' ? 1400 : 600) * dop, t, 0.1);
      v.nbp.frequency.setTargetAtTime(500 + b.speed * 30, t, 0.1);
      const loud = { speed: 1, fishing: 0.8, yacht: 0.9, jetski: 0.75 }[b.kind];
      v.g.gain.setTargetAtTime(loud * 0.5 / (1 + (d / 14) ** 2) * on, t, 0.08);
      v.pan.pan.setTargetAtTime(clamp((dx * listener.rx + dz * listener.rz) / d, -1, 1) * 0.9, t, 0.08);
    });
  }

  // --- one-shots ---------------------------------------------------------------
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  burst({ type = 'bandpass', f0 = 800, f1 = 300, q = 1, peak = 0.3, dec = 0.3, pan = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dec);
    const g = ctx.createGain(); this.env(g, t, 0.005, peak, dec);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    s.start(t, Math.random()); s.stop(t + dec + 0.1);
  }
  tone(freq, dur, peak = 0.15, type = 'sine', delay = 0, glide = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
    const g = ctx.createGain(); this.env(g, t, 0.004, peak, dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  slap(k) { this.burst({ f0: 900, f1: 250, q: 1.2, peak: 0.12 * k, dec: 0.12 }); }
  land(k) {
    this.burst({ type: 'lowpass', f0: 2600, f1: 200, q: 0.8, peak: 0.5 * k, dec: 0.55 });
    this.tone(70, 0.3, 0.35 * k, 'sine', 0, 0.6);
  }
  token(n = 0) {
    const f = 1318 * Math.pow(2, (n % 5) / 12);
    this.tone(f, 0.18, 0.09); this.tone(f * 1.5, 0.25, 0.06, 'sine', 0.05);
  }
  boost() { this.tone(220, 0.5, 0.1, 'sawtooth', 0, 4); this.burst({ f0: 400, f1: 3000, q: 0.7, peak: 0.25, dec: 0.5 }); }
  boostFire() { this.burst({ f0: 300, f1: 2500, q: 0.6, peak: 0.2, dec: 0.4 }); }
  gate(streak) {
    const f = 660 * Math.pow(2, Math.min(streak - 1, 12) / 12);
    [1, 2.76, 5.4].forEach((m, i) => this.tone(f * m, 0.9 - i * 0.25, 0.08 / (i + 1)));
  }
  miss() { this.tone(300, 0.25, 0.06, 'triangle', 0, 0.7); }
  whoosh(pan) { this.burst({ f0: 3000, f1: 400, q: 0.9, peak: 0.35, dec: 0.35, pan }); }
  combo(level) { this.tone(440 * Math.pow(2, Math.min(level, 10) / 12), 0.12, 0.07, 'square'); }
  crash() {
    this.burst({ type: 'lowpass', f0: 3000, f1: 120, q: 0.7, peak: 0.9, dec: 1.4 });
    this.tone(55, 0.6, 0.5, 'sine', 0, 0.5);
    [313, 471, 822, 1290].forEach((f, i) => this.tone(f, 0.5, 0.06, 'triangle', i * 0.01));
  }
}
