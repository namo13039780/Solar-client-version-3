// Procedural textures: everything is generated at load, nothing is downloaded.
import * as THREE from 'three';
import { rng, clamp } from './util.js';

let maxAniso = 4;
export function setAnisotropy(a) { maxAniso = a; }

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(src, { srgb = true, repeat = true } = {}) {
  const t = src instanceof HTMLCanvasElement ? new THREE.CanvasTexture(src) : src;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Tileable ocean detail normal map: a sum of plane waves with integer wave
// numbers (so it wraps perfectly), weighted like a wind-sea spectrum.
export function waterNormalTexture(size = 256) {
  const r = rng(9);
  const waves = [];
  for (let i = 0; i < 90; i++) {
    const ang = r.range(-1.1, 1.1) + (r() < 0.25 ? Math.PI : 0) + 0.4;
    const mag = Math.floor(2 + Math.pow(r(), 1.6) * 26);
    const kx = Math.round(Math.cos(ang) * mag), ky = Math.round(Math.sin(ang) * mag);
    if (!kx && !ky) continue;
    const kl = Math.hypot(kx, ky);
    waves.push({ kx, ky, a: 1 / Math.pow(kl, 1.35), p: r() * 6.283 });
  }
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0;
    const u = (x / size) * 6.2831853, v = (y / size) * 6.2831853;
    for (const w of waves) s += w.a * Math.sin(w.kx * u + w.ky * v + w.p);
    h[y * size + x] = s;
  }
  const data = new Uint8Array(size * size * 4);
  const k = 2.2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = h[y * size + ((x - 1 + size) % size)], xr = h[y * size + ((x + 1) % size)];
    const yd = h[((y - 1 + size) % size) * size + x], yu = h[((y + 1) % size) * size + x];
    let nx = (xl - xr) * k, ny = (yd - yu) * k, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * size + x) * 4;
    data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255; data[i + 2] = (nz * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  return tex(t, { srgb: false });
}

// Tileable foam: Worley cells give bubbly lace, fbm breaks it up.
export function foamTexture(size = 256) {
  const r = rng(21);
  const cells = 14;
  const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + r()) / cells, (j + r()) / cells]);
  const cells2 = 31;
  const pts2 = [];
  for (let j = 0; j < cells2; j++) for (let i = 0; i < cells2; i++) pts2.push([(i + r()) / cells2, (j + r()) / cells2]);
  const worley = (u, v, P, n) => {
    const ci = Math.floor(u * n), cj = Math.floor(v * n);
    let f1 = 9, f2 = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = (ci + di + n) % n, jj = (cj + dj + n) % n;
      const p = P[jj * n + ii];
      let dx = p[0] + Math.floor((ci + di) / n) * 1 - u, dy = p[1] + Math.floor((cj + dj) / n) - v;
      dx = p[0] - u + (ci + di - ii) / n; dy = p[1] - v + (cj + dj - jj) / n;
      const d = Math.hypot(dx, dy) * n;
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return [f1, f2];
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const [a1, a2] = worley(u, v, pts, cells);
    const [b1, b2] = worley(u, v, pts2, cells2);
    const lace = Math.pow(clamp(1 - (a2 - a1) * 3.2, 0, 1), 1.5);
    const bub = clamp(1 - (b2 - b1) * 3.0, 0, 1);
    const blob = clamp(1 - a1 * 0.9, 0, 1);
    const speck = Math.pow(clamp(1 - b1 * 1.6, 0, 1), 3);
    let f = lace * 0.5 + bub * 0.3 + blob * 0.25 + speck * 0.25;
    f = clamp(f, 0, 1);
    const i = (y * size + x) * 4;
    data[i] = f * 255; data[i + 1] = bub * 255; data[i + 2] = lace * 255; data[i + 3] = 255;
  }
  return tex(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), { srgb: false });
}

// Generic tileable grey noise used as a detail multiplier on terrain etc.
export function noiseTexture(size = 256, seed = 3, scale = 8, contrast = 1) {
  const r = rng(seed);
  const g = [];
  const n = scale;
  for (let i = 0; i < n * n; i++) g.push(r());
  const val = (x, y, nn, arr) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = arr[((yi % nn) * nn + (xi % nn))], b = arr[((yi % nn) * nn + ((xi + 1) % nn))];
    const c = arr[(((yi + 1) % nn) * nn + (xi % nn))], d = arr[(((yi + 1) % nn) * nn + ((xi + 1) % nn))];
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
  const octs = [];
  for (let o = 0; o < 5; o++) {
    const nn = n << o;
    const arr = new Float32Array(nn * nn);
    for (let i = 0; i < arr.length; i++) arr[i] = r();
    octs.push({ nn, arr });
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0, a = 0.5, t = 0;
    for (const o of octs) { s += val((x / size) * o.nn, (y / size) * o.nn, o.nn, o.arr) * a; t += a; a *= 0.55; }
    s /= t;
    const v = clamp(0.5 + (s - 0.5) * 2.2 * contrast, 0, 1);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 155 + v * 100; data[i + 3] = 255;
  }
  return tex(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), { srgb: true });
}

// --- Building facades -------------------------------------------------------
// Each texture is an 8 x 8 grid of window bays. A second canvas holds
// roughness (G) and metalness (B) so glass reflects the sky and walls don't.
export const FACADE_BAY = 3.3;   // metres per window column
export const FACADE_FLOOR = 3.4; // metres per floor

function facadeCanvas(style, seed) {
  const S = 512, N = 8, C = S / N;
  const [c, g] = canvas(S);
  const [m, gm] = canvas(S);
  const r = rng(seed);
  const rough = (v, metal = 0) => `rgb(0,${Math.round(v * 255)},${Math.round(metal * 255)})`;
  gm.fillStyle = rough(0.9); gm.fillRect(0, 0, S, S);
  const glassCol = (base, jit) => {
    const k = 1 + (r() - 0.5) * jit;
    return `rgb(${clamp(base[0] * k, 0, 255) | 0},${clamp(base[1] * k, 0, 255) | 0},${clamp(base[2] * k * (1 + (r() - 0.5) * 0.08), 0, 255) | 0})`;
  };
  if (style === 'glass') {
    g.fillStyle = '#8c969c'; g.fillRect(0, 0, S, S);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * C, y = j * C;
      g.fillStyle = glassCol([60, 92, 104], 0.35);
      g.fillRect(x + 2, y + 2, C - 4, C - 12);
      // a hint of interior: ceiling light band and blinds
      if (r() < 0.35) { g.fillStyle = 'rgba(200,210,215,0.18)'; g.fillRect(x + 2, y + 2, C - 4, (C - 12) * r() * 0.6); }
      g.fillStyle = '#3e4a50'; g.fillRect(x, y + C - 10, C, 10);
      gm.fillStyle = rough(0.06, 0.75); gm.fillRect(x + 2, y + 2, C - 4, C - 12);
      gm.fillStyle = rough(0.35, 0.8); gm.fillRect(x, y + C - 10, C, 10);
    }
    g.fillStyle = '#b4bcc0';
    for (let i = 0; i <= N; i++) g.fillRect(i * C - 1, 0, 3, S);
  } else if (style === 'office') {
    g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, S, S);
    for (let j = 0; j < N; j++) {
      const y = j * C;
      g.fillStyle = glassCol([46, 58, 66], 0.25);
      g.fillRect(0, y + 14, S, C - 30);
      gm.fillStyle = rough(0.08, 0.6); gm.fillRect(0, y + 14, S, C - 30);
      g.fillStyle = '#9aa0a2';
      for (let i = 0; i < N * 2; i++) g.fillRect(i * (C / 2), y + 14, 2, C - 30);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y + C - 16, S, 3);
    }
  } else if (style === 'resid' || style === 'hotel') {
    const wall = style === 'hotel' ? '#f1efe9' : '#e9dcc7';
    g.fillStyle = wall; g.fillRect(0, 0, S, S);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * C, y = j * C;
      const open = r();
      g.fillStyle = glassCol([52, 66, 74], 0.4);
      g.fillRect(x + 10, y + 10, C - 20, C - 18);
      gm.fillStyle = rough(0.1, 0.55); gm.fillRect(x + 10, y + 10, C - 20, C - 18);
      if (open < 0.3) { g.fillStyle = 'rgba(240,236,226,0.85)'; g.fillRect(x + 10, y + 10, (C - 20) * 0.45, C - 18); gm.fillStyle = rough(0.8); gm.fillRect(x + 10, y + 10, (C - 20) * 0.45, C - 18); }
      // balcony slab + railing
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 4, y + C - 9, C - 8, 3);
      g.fillStyle = style === 'hotel' ? 'rgba(120,170,180,0.75)' : '#f4f2ee';
      g.fillRect(x + 4, y + C - 26, C - 8, 17);
      gm.fillStyle = rough(style === 'hotel' ? 0.15 : 0.7, style === 'hotel' ? 0.3 : 0); gm.fillRect(x + 4, y + C - 26, C - 8, 17);
      g.fillStyle = '#c9c4ba'; g.fillRect(x + 4, y + C - 27, C - 8, 2);
      if (r() < 0.12) { g.fillStyle = '#dad8d2'; g.fillRect(x + C - 22, y + C - 24, 12, 9); }
    }
  } else if (style === 'med') {
    g.fillStyle = '#efe6d6'; g.fillRect(0, 0, S, S);
    const shutter = r.pick(['#3f6b5c', '#4a6f8a', '#7a5a3a', '#557a46']);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * C, y = j * C;
      g.fillStyle = '#2b3236'; g.fillRect(x + 20, y + 12, C - 40, C - 22);
      gm.fillStyle = rough(0.15, 0.3); gm.fillRect(x + 20, y + 12, C - 40, C - 22);
      const s = r();
      g.fillStyle = shutter;
      if (s < 0.35) { g.fillRect(x + 20, y + 12, C - 40, C - 22); gm.fillStyle = rough(0.7); gm.fillRect(x + 20, y + 12, C - 40, C - 22); }
      else { g.fillRect(x + 10, y + 12, 10, C - 22); g.fillRect(x + C - 20, y + 12, 10, C - 22); }
      g.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < 6; k++) g.fillRect(x + 10, y + 16 + k * 7, C - 20, 1);
      g.fillStyle = '#d9cdb8'; g.fillRect(x + 16, y + C - 10, C - 32, 4);
    }
  } else if (style === 'brick') {
    g.fillStyle = '#8a4a36'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 6) for (let x = (y / 6) % 2 ? 0 : 6; x < S; x += 12) {
      g.fillStyle = `rgba(${90 + r() * 60},${40 + r() * 25},${30 + r() * 15},0.6)`; g.fillRect(x, y, 11, 5);
    }
    for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i++) {
      const x = i * C, y = j * C;
      g.fillStyle = '#26302f'; g.fillRect(x + 14, y + 20, C - 28, C * 2 - 40);
      gm.fillStyle = rough(0.2, 0.4); gm.fillRect(x + 14, y + 20, C - 28, C * 2 - 40);
      g.fillStyle = '#5c6a62';
      for (let k = 1; k < 4; k++) g.fillRect(x + 14, y + 20 + k * (C * 2 - 40) / 4, C - 28, 2);
      g.fillRect(x + C / 2 - 1, y + 20, 2, C * 2 - 40);
    }
  }
  // grime streaks for weathering
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(40,40,35,${r() * 0.05})`;
    g.fillRect(r() * S, r() * S, 2 + r() * 6, 40 + r() * 160);
  }
  return [c, m];
}

const facadeCache = {};
export function facade(style) {
  if (!facadeCache[style]) {
    const [c, m] = facadeCanvas(style, style.length * 31 + 7);
    facadeCache[style] = { map: tex(c), orm: tex(m, { srgb: false }) };
  }
  return facadeCache[style];
}

export function planksTexture() {
  const [c, g] = canvas(256);
  const r = rng(5);
  for (let i = 0; i < 8; i++) {
    const v = 120 + r() * 40;
    g.fillStyle = `rgb(${v},${v * 0.78},${v * 0.58})`;
    g.fillRect(0, i * 32, 256, 30);
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(60,40,25,${r() * 0.12})`; g.fillRect(r() * 256, i * 32 + r() * 30, 30 + r() * 80, 1); }
    g.fillStyle = 'rgba(30,20,12,0.7)'; g.fillRect(0, i * 32 + 30, 256, 2);
    g.fillRect(r() * 256, i * 32, 2, 30);
  }
  return tex(c);
}

export function concreteTexture() {
  const [c, g] = canvas(256);
  const r = rng(8);
  g.fillStyle = '#a9a69e'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'; g.fillRect(r() * 256, r() * 256, 2, 2); }
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 0, 256, 2); g.fillRect(0, 0, 2, 256);
  return tex(c);
}

// Soft radial gradient used for contact shadows and glows.
export function radialTexture(inner = 'rgba(0,0,0,1)', outer = 'rgba(0,0,0,0)', size = 128) {
  const [c, g] = canvas(size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.45, inner.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.6})`));
  gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return tex(c, { repeat: false });
}

// Hull livery strip texture (u around hull, v along length) is not needed:
// livery comes from vertex colours. This one is a number plate / brand decal.
export function decalTexture(text, color = '#fff', bg = 'rgba(0,0,0,0)', w = 256, h = 64, font = '700 44px "Barlow Condensed", Arial') {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  return tex(c, { repeat: false });
}

export function stripeTexture(colors, w = 64, h = 8) {
  const [c, g] = canvas(w, h);
  const s = w / colors.length;
  colors.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * s, 0, s + 1, h); });
  return tex(c);
}
