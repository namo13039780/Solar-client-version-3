// Small math, random and noise helpers shared by every module.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Frame-rate independent exponential smoothing toward a target.
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const dampAngle = (cur, target, rate, dt) => cur + wrapAngle(target - cur) * (1 - Math.exp(-rate * dt));

// Deterministic PRNG (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  f.chance = (p) => f() < p;
  return f;
}

export function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Smooth 1D value noise in [-1, 1].
export function noise1(x) {
  const i = Math.floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1(i), hash1(i + 1), u) * 2 - 1;
}
export function fbm1(x, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += noise1(x * f + i * 17.3) * a; n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
// Smooth 2D value noise in [-1, 1].
export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy) * 2 - 1;
}
export function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += noise2(x * f + i * 7.1, y * f - i * 3.7) * a; n += a; a *= 0.5; f *= 2.01; }
  return s / n;
}

// ---------------------------------------------------------------------------
// Ocean waves. The same Gerstner set drives the water shader and the physics,
// so the jet ski rides exactly on the surface you see.
// ---------------------------------------------------------------------------
const G = 9.81;
const WAVE_DEFS = [
  // wavelength m, direction deg (0 = +x), amplitude calm -> rough, steepness
  { L: 52, dir: 196, a0: 0.16, a1: 0.5, q: 0.32 },
  { L: 33, dir: 228, a0: 0.11, a1: 0.32, q: 0.34 },
  { L: 19, dir: 158, a0: 0.065, a1: 0.2, q: 0.4 },
  { L: 11.5, dir: 252, a0: 0.04, a1: 0.13, q: 0.45 },
  { L: 7.2, dir: 122, a0: 0.025, a1: 0.075, q: 0.45 },
  { L: 4.4, dir: 205, a0: 0.014, a1: 0.04, q: 0.5 },
];
export const WAVES = WAVE_DEFS.map((w, i) => {
  const k = (Math.PI * 2) / w.L;
  const r = (w.dir * Math.PI) / 180;
  return { ...w, k, dx: Math.cos(r), dz: Math.sin(r), w: Math.sqrt(G * k), amp: w.a0, seed: i * 1.7 };
});

export function setSeaState(s) {
  for (const w of WAVES) w.amp = lerp(w.a0, w.a1, clamp(s, 0, 1));
}

// Height of the swell at world (x, z) and time t, with one fixed-point step
// to undo the Gerstner horizontal shift.
export function waveHeight(x, z, t) {
  let ox = 0, oz = 0;
  for (const w of WAVES) {
    const c = Math.cos(w.k * (w.dx * x + w.dz * z) - w.w * t + w.seed);
    ox += w.q * w.amp * w.dx * c;
    oz += w.q * w.amp * w.dz * c;
  }
  const px = x - ox, pz = z - oz;
  let h = 0;
  for (const w of WAVES) h += w.amp * Math.sin(w.k * (w.dx * px + w.dz * pz) - w.w * t + w.seed);
  return h;
}

// Fill shader uniforms. Big world coordinates and time are folded into a
// per-wave phase in double precision so the GPU never sees large numbers.
export function waveUniforms(t, originZ, dirs, phases) {
  WAVES.forEach((w, i) => {
    dirs[i].set(w.dx, w.dz, w.k, w.amp);
    let p = w.k * w.dz * originZ - w.w * t + w.seed;
    p %= Math.PI * 2;
    phases[i] = p;
  });
}
