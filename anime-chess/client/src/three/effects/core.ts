// Effect engine primitives: GPU point particles, rings, beams, shards, flashes and rune decals.
import * as THREE from 'three';

export interface FxEnv {
  scene: THREE.Scene;
  from: THREE.Vector3;
  to: THREE.Vector3;
  colors: [THREE.Color, THREE.Color, THREE.Color];
  intensity: number;
  /** 0.35 (low) … 1 (high) */
  particleScale: number;
  shake: (amount: number) => void;
}

const pointVS = `
attribute float size; attribute float alpha; attribute vec3 pcolor;
varying float vAlpha; varying vec3 vColor;
void main() {
  vAlpha = alpha; vColor = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * (420.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const pointFS = `
varying float vAlpha; varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * (0.6 + core * 0.8), vAlpha * core);
}`;

export interface P {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; size: number; size1: number; r: number; g: number; b: number;
  r1: number; g1: number; b1: number; grav: number; drag: number; alive: boolean;
  /** optional per-particle behaviour */
  fn?: (p: P, dt: number, age: number) => void;
}

export class Particles {
  readonly points: THREE.Points;
  private pool: P[] = [];
  private aliveN = 0;
  private geo = new THREE.BufferGeometry();
  private pos: Float32Array; private col: Float32Array; private alp: Float32Array; private siz: Float32Array;

  constructor(scene: THREE.Scene, private max: number, additive = true) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.alp = new Float32Array(max);
    this.siz = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alp, 1));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.siz, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: pointVS, fragmentShader: pointFS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(n: number, init: (p: P, i: number) => void) {
    for (let i = 0; i < n; i++) {
      if (this.aliveN >= this.max) return;
      this.aliveN++;
      let p = this.pool.find((q) => !q.alive);
      if (!p) {
        p = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.2, size1: 0, r: 1, g: 1, b: 1, r1: 1, g1: 1, b1: 1, grav: 0, drag: 0, alive: true };
        this.pool.push(p);
      }
      Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.2, size1: 0, grav: 0, drag: 0, alive: true, fn: undefined });
      init(p, i);
      p.max = Math.max(0.05, p.max);
    }
  }

  update(dt: number) {
    let n = 0;
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life += dt;
      if (p.life >= p.max) { p.alive = false; continue; }
      const k = p.life / p.max;
      p.vy -= p.grav * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.fn?.(p, dt, p.life);
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.col[n * 3] = p.r + (p.r1 - p.r) * k; this.col[n * 3 + 1] = p.g + (p.g1 - p.g) * k; this.col[n * 3 + 2] = p.b + (p.b1 - p.b) * k;
      this.alp[n] = Math.min(1, (1 - k) * 1.6) * Math.min(1, p.life * 12);
      this.siz[n] = p.size + (p.size1 - p.size) * k;
      n++;
    }
    this.aliveN = n;
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'pcolor', 'alpha', 'size']) (this.geo.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }

  get alive() { return this.aliveN > 0; }

  dispose() {
    this.points.removeFromParent();
    this.geo.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

export function setColor(p: P, a: THREE.Color, b: THREE.Color = a) {
  p.r = a.r; p.g = a.g; p.b = a.b; p.r1 = b.r; p.g1 = b.g; p.b1 = b.b;
}
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** progress of t inside [a, b] */
export const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x: number) => x * x * x;

export function glowMat(color: THREE.Color, opacity = 1, additive = true): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

let runeTex: THREE.CanvasTexture | null = null;
let sigilTex: THREE.CanvasTexture | null = null;
/** White magic-circle texture (tinted via material colour). */
export function runeCircle(kind: 'rune' | 'sigil' = 'rune'): THREE.CanvasTexture {
  if (kind === 'rune' && runeTex) return runeTex;
  if (kind === 'sigil' && sigilTex) return sigilTex;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  g.shadowColor = '#fff'; g.shadowBlur = 6;
  g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.stroke();
  const n = kind === 'rune' ? 6 : 5;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i * (kind === 'rune' ? 1 : 2) * Math.PI * 2) / n - Math.PI / 2;
    const x = Math.cos(a) * 100, y = Math.sin(a) * 100;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  if (kind === 'rune') {
    for (let i = 0; i <= n; i++) {
      const a = (i * Math.PI * 2) / n - Math.PI / 2 + Math.PI / n;
      const x = Math.cos(a) * 100, y = Math.sin(a) * 100;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
  }
  g.stroke();
  g.font = 'bold 14px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const glyphs = kind === 'rune' ? 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈ' : '☾✦☽✧◈✶☾✦☽✧◈✶';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.save(); g.rotate(a); g.fillText(glyphs[i % glyphs.length], 0, -109); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (kind === 'rune') runeTex = t; else sigilTex = t;
  return t;
}

/** Base class: tracks objects for cleanup and provides the update clock. */
export abstract class Effect {
  objs: THREE.Object3D[] = [];
  mats: THREE.Material[] = [];
  parts: Particles[] = [];
  constructor(protected env: FxEnv, public duration: number, public hitAt: number) {}
  abstract step(t: number, dt: number): void;
  update(t: number, dt: number) { this.step(t, dt); for (const p of this.parts) p.update(dt); }
  add<T extends THREE.Object3D>(o: T): T { this.env.scene.add(o); this.objs.push(o); return o; }
  mat<T extends THREE.Material>(m: T): T { this.mats.push(m); return m; }
  particles(n: number, additive = true) {
    const p = new Particles(this.env.scene, Math.ceil(n * this.env.particleScale) + 8, additive);
    this.parts.push(p);
    return p;
  }
  n(count: number) { return Math.max(1, Math.round(count * this.env.particleScale * this.env.intensity)); }
  ring(color: THREE.Color, r = 0.5, thick = 0.08) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - thick, r, 48), this.mat(glowMat(color)));
    m.rotation.x = -Math.PI / 2;
    return this.add(m);
  }
  flash(color: THREE.Color, at: THREE.Vector3, power = 6) {
    const l = new THREE.PointLight(color, power, 5, 2);
    l.position.copy(at).setY(at.y + 0.6);
    return this.add(l);
  }
  decal(color: THREE.Color, at: THREE.Vector3, size: number, kind: 'rune' | 'sigil' = 'rune') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), this.mat(new THREE.MeshBasicMaterial({
      map: runeCircle(kind), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(at).setY(0.03);
    return this.add(m);
  }
  dispose() {
    for (const o of this.objs) {
      o.removeFromParent();
      o.traverse((x) => { if ((x as THREE.Mesh).geometry && !(x as THREE.Sprite).isSprite && !x.userData.sharedGeo) (x as THREE.Mesh).geometry.dispose(); });
    }
    this.mats.forEach((m) => m.dispose());
    this.parts.forEach((p) => p.dispose());
  }
}
