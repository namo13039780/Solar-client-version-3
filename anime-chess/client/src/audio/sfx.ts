// Original sound design synthesised live with WebAudio (no audio files needed).
import type { SfxLayer } from '../../../shared/catalog.ts';

let ctx: AudioContext | null = null;
let sfxGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let volumes = { sfx: 0.7, music: 0.35 };

function ac(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!ctx) {
    ctx = new AudioContext();
    sfxGain = ctx.createGain(); sfxGain.gain.value = volumes.sfx; sfxGain.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = volumes.music; musicGain.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function setVolumes(sfx: number, music: number) {
  volumes = { sfx, music };
  if (sfxGain) sfxGain.gain.value = sfx;
  if (musicGain) musicGain.gain.value = music;
}

/** Browsers only allow audio after a user gesture. */
export function unlockAudio() { ac(); }

export function playLayers(layers: SfxLayer[], rate = 1) {
  const c = ac();
  if (!c || !sfxGain || volumes.sfx <= 0) return;
  const now = c.currentTime;
  for (const l of layers) {
    const t0 = now + (l.delay ?? 0) / rate;
    const dur = l.dur / rate;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, l.gain), t0 + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let src: AudioScheduledSourceNode;
    if (l.wave === 'noise') {
      const n = c.createBufferSource(); n.buffer = noiseBuf; src = n;
    } else {
      const o = c.createOscillator(); o.type = l.wave;
      o.frequency.setValueAtTime(Math.max(20, l.f0), t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, l.f1), t0 + dur);
      src = o;
    }
    let node: AudioNode = src;
    if (l.filter) {
      const f = c.createBiquadFilter();
      f.type = l.wave === 'noise' ? 'bandpass' : 'lowpass';
      f.frequency.value = l.filter; f.Q.value = l.q ?? 1;
      node.connect(f); node = f;
    }
    node.connect(g); g.connect(sfxGain);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }
}

export const SFX = {
  click: () => playLayers([{ wave: 'triangle', f0: 900, f1: 1200, dur: 0.06, gain: 0.08 }]),
  hover: () => playLayers([{ wave: 'sine', f0: 1400, f1: 1500, dur: 0.03, gain: 0.025 }]),
  select: () => playLayers([{ wave: 'sine', f0: 660, f1: 990, dur: 0.1, gain: 0.12 }, { wave: 'triangle', f0: 1320, f1: 1320, dur: 0.08, gain: 0.05, delay: 0.04 }]),
  step: () => playLayers([{ wave: 'noise', f0: 0, f1: 0, dur: 0.05, gain: 0.06, filter: 700 }]),
  land: () => playLayers([{ wave: 'sine', f0: 180, f1: 70, dur: 0.18, gain: 0.25 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.1, gain: 0.08, filter: 500 }]),
  check: () => playLayers([{ wave: 'square', f0: 880, f1: 880, dur: 0.12, gain: 0.07, filter: 2000 }, { wave: 'square', f0: 660, f1: 660, dur: 0.18, gain: 0.07, delay: 0.14, filter: 2000 }]),
  checkmate: () => playLayers([
    { wave: 'sawtooth', f0: 110, f1: 55, dur: 1.6, gain: 0.18, filter: 600 },
    { wave: 'sine', f0: 440, f1: 220, dur: 1.2, gain: 0.12, delay: 0.1 },
    { wave: 'noise', f0: 0, f1: 0, dur: 1.2, gain: 0.15, delay: 0.05, filter: 300 },
  ]),
  victory: () => [523, 659, 784, 1046].forEach((f, i) => playLayers([{ wave: 'triangle', f0: f, f1: f, dur: 0.45, gain: 0.12, delay: i * 0.13 }])),
  defeat: () => [392, 330, 262].forEach((f, i) => playLayers([{ wave: 'sine', f0: f, f1: f * 0.97, dur: 0.6, gain: 0.12, delay: i * 0.25 }])),
  draw: () => [440, 440].forEach((f, i) => playLayers([{ wave: 'sine', f0: f, f1: f, dur: 0.3, gain: 0.1, delay: i * 0.3 }])),
  notify: () => playLayers([{ wave: 'sine', f0: 880, f1: 1320, dur: 0.15, gain: 0.1 }, { wave: 'sine', f0: 1320, f1: 1760, dur: 0.15, gain: 0.08, delay: 0.12 }]),
  promote: () => playLayers([{ wave: 'triangle', f0: 400, f1: 1600, dur: 0.5, gain: 0.12 }, { wave: 'sine', f0: 1600, f1: 2400, dur: 0.3, gain: 0.06, delay: 0.4 }]),
  coins: () => [1318, 1760].forEach((f, i) => playLayers([{ wave: 'square', f0: f, f1: f, dur: 0.08, gain: 0.04, delay: i * 0.08, filter: 4000 }])),
  lowTime: () => playLayers([{ wave: 'sine', f0: 1000, f1: 1000, dur: 0.05, gain: 0.06 }]),
};

// ── Ambient music: an original pentatonic loop scheduled live. ──
let musicTimer: number | null = null;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export function startMusic(mood: 'menu' | 'battle' = 'menu') {
  const c = ac();
  if (!c || !musicGain) return;
  stopMusic();
  const root = mood === 'menu' ? 220 : 196;
  const bpm = mood === 'menu' ? 76 : 96;
  const beat = 60 / bpm;
  let step = 0;
  let next = c.currentTime + 0.1;
  const prog = mood === 'menu' ? [0, 5, 3, 4] : [0, 3, 5, 4];
  const tick = () => {
    if (!ctx || !musicGain) return;
    while (next < ctx.currentTime + 0.5) {
      const bar = Math.floor(step / 8) % 4;
      const chordRoot = root * Math.pow(2, [0, 5, 3, 7][prog[bar] % 4] / 12);
      if (step % 8 === 0) {
        for (const iv of [0, 7, 12]) pad(chordRoot * Math.pow(2, iv / 12) / 2, next, beat * 8);
      }
      if (Math.random() < (mood === 'menu' ? 0.55 : 0.7)) {
        const n = SCALE[(step * 3 + bar * 2 + Math.floor(Math.random() * 3)) % SCALE.length];
        pluck(chordRoot * Math.pow(2, n / 12), next, beat * 0.9);
      }
      next += beat / 2;
      step++;
    }
  };
  musicTimer = window.setInterval(tick, 200);
  tick();
}

function pad(f: number, t: number, dur: number) {
  if (!ctx || !musicGain) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = Math.random() * 8 - 4;
  fl.type = 'lowpass'; fl.frequency.value = 700;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.035, t + dur * 0.3);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(fl); fl.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t + dur + 0.1);
}

function pluck(f: number, t: number, dur: number) {
  if (!ctx || !musicGain) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = f * 2;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(musicGain);
  o.start(t); o.stop(t + dur + 0.05);
}

export function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}
