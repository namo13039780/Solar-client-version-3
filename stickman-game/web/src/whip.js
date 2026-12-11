// The barbed whip: a rope simulation (verlet points held together by distance constraints, a
// little stiffer near the handle, falling under gravity and sliding on the ground), and the
// whip model bent along that rope every frame. The hand drives the handle; the animations
// (a lash, three cracks on the ground) move the handle and kick a wave down the rope, which is
// what makes the tip crack.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import whipGlb from '../assets/whip.glb';
import { groundAt } from './world.js';
import { fatLine, setLine } from './fatline.js';

// the model lies along x: the handle's butt at +BUTT, the tip at -TIP; cross-section round (y, z+1)
const BUTT = 1.71, TIP = -1.79, LEN = BUTT - TIP, CY = -0.013, CZ = -1.0;
const N = 24;                       // rope points
const SEG = LEN / (N - 1);
const HANDLE = 3;                   // points 0..2 are the rigid handle
export const LASH = { dur: 0.5, crack: 0.3 };            // one lash; the tip cracks ~0.3 s in
export const IGNITE = { dur: 2.0, start: 0.1, each: 0.6, crack: 0.34 };   // three cracks on the ground
export const WRAP = { dur: 1.4, grab: 0.36, coil: 1.05 };                 // round the lamp post, then pulled back
export const WHIP_SOUND_CRACK = 0.26;                   // where the crack is in whip-snap.mp3

let source = null;                  // { geo, mat } once the model has loaded
const waiting = [];
function loadModel() {
  if (source || loadModel.busy) return;
  loadModel.busy = true;
  new GLTFLoader().parse(whipGlb.buffer.slice(whipGlb.byteOffset, whipGlb.byteOffset + whipGlb.byteLength), '', (gl) => {
    let mesh = null;
    gl.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    const mat = mesh.material;
    mat.side = THREE.DoubleSide;
    // plain (not interleaved) copies of the attributes we bend every frame
    const g0 = mesh.geometry, geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) {
      const a = g0.attributes[k]; if (!a) continue;
      const arr = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(i, c);
      geo.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
    }
    geo.setIndex(g0.index);
    source = { geo, mat };
    for (const fn of waiting.splice(0)) fn();
  });
}

// per-vertex: where along the rope it sits, and its offset/normal in the cross-section
function prepare(geo) {
  const p = geo.attributes.position.array, n = geo.attributes.normal.array, cnt = p.length / 3;
  const s = new Float32Array(cnt), off = new Float32Array(cnt * 2), nrm = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) {
    s[i] = Math.min(1, Math.max(0, (BUTT - p[i * 3]) / LEN)) * (N - 1);
    off[i * 2] = p[i * 3 + 1] - CY; off[i * 2 + 1] = p[i * 3 + 2] - CZ;
    nrm.set([n[i * 3], n[i * 3 + 1], n[i * 3 + 2]], i * 3);
  }
  return { s, off, nrm, cnt };
}

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const ARC_N = 34;                    // points per electric arc
let knotTex = null;
function knotTexture() {             // a hot white dot with a blue halo
  if (knotTex) return knotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(200,240,255,0.9)'); g.addColorStop(0.45, 'rgba(70,160,255,0.35)'); g.addColorStop(1, 'rgba(40,120,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  knotTex = new THREE.CanvasTexture(c); return knotTex;
}

export class Whip {
  constructor(scene) {
    this.scene = scene;
    this.pts = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), o: new THREE.Vector3(), hit: false }));
    this.T = Array.from({ length: N }, () => new THREE.Vector3());
    this.Nn = Array.from({ length: N }, () => new THREE.Vector3());
    this.B = Array.from({ length: N }, () => new THREE.Vector3());
    this.ready = false; this.placed = false;
    this.thick = 2.1;               // fatter than the model so it reads at game distance
    this.tilt = 1.2; this.yaw = 0;
    this.fire = 0;                  // 0..1: how much the whip is burning
    this.elec = 0;                  // 0..1: how electric it is
    this.act = ''; this.actT = 0;
    this.onCrack = null;            // (tipPosition) => void, at every crack
    this.fireMats = null;
    if (source) this.build(); else { waiting.push(() => this.build()); loadModel(); }
  }

  build() {
    const geo = source.geo.clone();
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    this.info = prepare(source.geo);
    this.mat = source.mat.clone();
    this.mat.emissive = new THREE.Color(0xff5a10); this.mat.emissiveIntensity = 0;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.mesh.visible = this.visible ?? true;
    // electricity: three crackling arcs wrapped round the lash (a white core + blue glow each),
    // and glowing knots of light that jump about along it
    this.arcs = new THREE.Group(); this.arcs.visible = false;
    this.arcLines = [];
    for (let k = 0; k < 3; k++) {
      const glow = fatLine(ARC_N, 0x3aa0ff, 7, 0.45), core = fatLine(ARC_N, 0xeaf8ff, 2.2, 0.95);
      this.arcs.add(glow, core); this.arcLines.push([glow, core]);
    }
    this.knots = [];
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: knotTexture(), color: 0x8fdcff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.arcs.add(s); this.knots.push(s);
    }
    this.scene.add(this.arcs);
    this.scene.add(this.mesh);
    this.ready = true;
  }

  set show(v) { this.visible = v; if (this.mesh) this.mesh.visible = v; if (this.arcs && !v) this.arcs.visible = false; }

  dispose() {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    if (this.arcs) { this.scene.remove(this.arcs); for (const [a, b] of this.arcLines) { a.userData.dispose(); b.userData.dispose(); } }
  }

  // the electric arcs: points along the lash pushed out sideways at random, redrawn every
  // couple of frames so they crackle; the whip itself keeps its own look
  updateArcs() {
    const on = this.elec > 0.05 && this.visible !== false;
    this.arcs.visible = on;
    if (!on) return;
    this.arcFrame = (this.arcFrame || 0) + 1;
    const P = this.pts, Nn = this.Nn, B = this.B, fade = this.elec;
    if (this.arcFrame % 2 === 0) {
      for (let k = 0; k < this.arcLines.length; k++) {
        const pts = [], ph = Math.random() * 6.28, twist = 2 + Math.random() * 3;
        for (let j = 0; j < ARC_N; j++) {
          const t = HANDLE + (j / (ARC_N - 1)) * (N - 1 - HANDLE), i = Math.min(N - 2, t | 0), f = t - i;
          const a = ph + j * twist * 0.35 + (Math.random() - 0.5) * 1.6, r = 0.04 + Math.random() * (j % 3 === 0 ? 0.16 : 0.07);
          const c = Math.cos(a) * r, s = Math.sin(a) * r;
          pts.push(new THREE.Vector3().copy(P[i].p).lerp(P[i + 1].p, f)
            .addScaledVector(Nn[i], c).addScaledVector(B[i], s));
        }
        const [glow, core] = this.arcLines[k];
        setLine(glow, pts); setLine(core, pts);
        const flick = Math.random() < 0.2 ? 0.15 : 1;
        glow.material.opacity = 0.45 * fade * flick; core.material.opacity = 0.95 * fade * flick;
      }
      for (const s of this.knots) {
        this.randomPoint(s.position);
        s.scale.setScalar((0.25 + Math.random() * 0.45) * fade);
        s.material.opacity = Math.random() < 0.3 ? 0 : 0.9 * fade;
      }
    }
  }

  // start an animation: 'lash' or 'ignite'
  play(act, at) { this.act = act; this.actT = 0; this.cracked = 0; this.kicked = 0; if (at) this.wrapAt = at.clone(); }

  // where the handle points: tilt from straight up (0) over to forward (pi/2) and down
  handleDir(out) { const s = Math.sin(this.tilt); return out.set(s * Math.sin(this.yaw), Math.cos(this.tilt), s * Math.cos(this.yaw)); }

  // kick the rope beyond point i0: adds velocity v (m/s) fading toward the tip
  kick(v, i0 = HANDLE, dt = 1 / 60, fade = 0.4) {
    for (let i = i0; i < N; i++) {
      const w = 1 - fade * (i - i0) / (N - i0);
      this.pts[i].o.addScaledVector(v, -dt * w);
    }
  }

  tip(out) { return out.copy(this.pts[N - 1].p); }

  // hand: world position of the hand; yaw: the body's facing
  update(dt, hand, yaw) {
    this.yaw = yaw;
    dt = Math.min(dt, 1 / 30);
    // the animation decides where the handle points (and kicks the rope at the right moments)
    let tilt = 1.85 + Math.sin(performance.now() / 700) * 0.05;   // hanging forward-down
    const fw = _a.set(Math.sin(yaw), 0, Math.cos(yaw));
    if (this.act) {
      this.actT += dt;
      const t = this.actT;
      if (this.act === 'lash') {
        if (t < 0.16) tilt = 1.85 - (t / 0.16) * 3.0;                         // back over the shoulder
        else if (t < 0.28) tilt = -1.15 + ((t - 0.16) / 0.12) * 2.85;         // snap forward
        else tilt = 1.7 + Math.min(1, (t - 0.28) / 0.2) * 0.15;
        if (t >= 0.17 && !this.kicked) { this.kicked = 1; this.kick(_b.copy(fw).multiplyScalar(26).setY(9), HANDLE, dt); }
        if (t >= 0.25 && this.kicked === 1) { this.kicked = 2; this.kick(_b.copy(fw).multiplyScalar(22).setY(-4), N / 2 | 0, dt, 0); }
        if (t >= LASH.crack && !this.cracked) { this.cracked = 1; this.onCrack?.(this.tip(_v)); }
        if (t >= LASH.dur) { this.act = ''; this.kicked = 0; }
      } else if (this.act === 'ignite') {
        const k = t - IGNITE.start, n = Math.floor(k / IGNITE.each), e = k - n * IGNITE.each;
        if (k >= 0 && n < 3) {
          if (e < 0.18) tilt = 1.8 - (e / 0.18) * 3.2;                        // high up and back
          else if (e < 0.3) tilt = -1.4 + ((e - 0.18) / 0.12) * 3.9;          // slam down in front
          else tilt = 2.5 - Math.min(1, (e - 0.3) / 0.25) * 0.6;
          const step = n * 3;
          if (e >= 0.19 && this.kicked <= step) { this.kicked = step + 1; this.kick(_b.copy(fw).multiplyScalar(18).setY(14), HANDLE, dt); }
          if (e >= 0.27 && this.kicked === step + 1) { this.kicked = step + 2; this.kick(_b.copy(fw).multiplyScalar(10).setY(-30), N / 2 | 0, dt, 0); }
          if (e >= IGNITE.crack && this.cracked <= n) { this.cracked = n + 1; this.onCrack?.(this.tip(_v), n); }
        }
        if (t >= IGNITE.dur) { this.act = ''; this.kicked = 0; }
      } else if (this.act === 'wrap' && this.wrapAt) {
        // throw it at the lamp post, let it coil round the post, then yank it back
        this.yaw = yaw = Math.atan2(this.wrapAt.x - hand.x, this.wrapAt.z - hand.z);
        fw.set(Math.sin(yaw), 0, Math.cos(yaw));
        if (t < 0.18) tilt = 1.8 - (t / 0.18) * 3.0;
        else if (t < 0.32) tilt = -1.2 + ((t - 0.18) / 0.14) * 2.6;
        else if (t < WRAP.coil) tilt = 1.4;
        else tilt = 1.4 - Math.min(1, (t - WRAP.coil) / 0.15) * 2.2;
        if (t >= 0.2 && !this.kicked) { this.kicked = 1; this.kick(_b.copy(fw).multiplyScalar(24).setY(10), HANDLE, dt); }
        if (t >= WRAP.grab && this.cracked === 0) { this.cracked = 1; this.onCrack?.(this.tip(_v), 'grab'); }
        if (t >= WRAP.coil && this.kicked === 1) { this.kicked = 2; this.kick(_b.copy(fw).multiplyScalar(-14).setY(8), N / 2 | 0, dt, 0); this.onCrack?.(this.tip(_v), 'release'); }
        this.coiling = t >= WRAP.grab - 0.04 && t < WRAP.coil;
        if (t >= WRAP.dur) { this.act = ''; this.kicked = 0; this.coiling = false; }
      }
    }
    this.tilt += (tilt - this.tilt) * Math.min(1, dt * (this.act ? 30 : 8));
    const dir = this.handleDir(_b);
    // handle points are set by the hand
    if (!this.placed) {
      for (let i = 0; i < N; i++) { const q = this.pts[i]; q.p.copy(hand).addScaledVector(dir, Math.min(i, HANDLE - 1) * SEG); q.p.y -= Math.max(0, i - HANDLE) * SEG; q.o.copy(q.p); }
      this.placed = true;
    }
    for (let i = 0; i < HANDLE; i++) { const q = this.pts[i]; q.p.copy(hand).addScaledVector(dir, i * SEG); q.o.copy(q.p); }
    // verlet in two substeps
    const sub = 2, h = dt / sub, g = 16;
    for (let s = 0; s < sub; s++) {
      for (let i = HANDLE; i < N; i++) {
        const q = this.pts[i];
        _v.copy(q.p).sub(q.o).multiplyScalar(q.hit ? 0.82 : 0.993);     // damping (more when dragging on the ground)
        q.o.copy(q.p);
        q.p.add(_v); q.p.y -= g * h * h;
      }
      for (let it = 0; it < 10; it++) {
        for (let i = HANDLE; i < N; i++) this.link(i - 1, i, SEG, i === HANDLE ? 0 : 0.5);   // the handle end is held
        for (let i = HANDLE - 1; i < 10; i++) this.link(i, i + 2, SEG * 2 * 0.985, i < HANDLE ? 0 : 0.5, 0.35);   // stiffer near the handle
      }
      for (let i = HANDLE; i < N; i++) {
        const q = this.pts[i], gy = groundAt(q.p.x, q.p.z, q.p.y + 0.5) + 0.035;
        q.hit = q.p.y < gy;
        if (q.hit) q.p.y = gy;
      }
      if (this.coiling) {   // the end of the whip winds round the post (a helix going down)
        const c0 = 13;
        for (let i = c0; i < N; i++) {
          const k = i - c0, a = k * 1.25 + this.yaw + Math.PI, y = 3.4 - k * 0.13;
          _v.set(this.wrapAt.x + Math.sin(a) * 0.24, y, this.wrapAt.z + Math.cos(a) * 0.24);
          this.pts[i].p.lerp(_v, 0.35); this.pts[i].o.lerp(this.pts[i].p, 0.6);
        }
      }
    }
    this.fire += ((this.burning ? 1 : 0) - this.fire) * Math.min(1, dt * 4);
    this.elec += ((this.electric ? 1 : 0) - this.elec) * Math.min(1, dt * 4);
    if (this.ready) this.deform();
  }

  // keep points a and b `len` apart; wa: how much of the fix a takes (0 = a is pinned)
  link(a, b, len, wa, k = 1) {
    const pa = this.pts[a].p, pb = this.pts[b].p;
    _v.copy(pb).sub(pa);
    const d = _v.length() || 1e-6, diff = (d - len) / d * k;
    if (wa > 0) pa.addScaledVector(_v, diff * wa);
    pb.addScaledVector(_v, -diff * (1 - wa));
  }

  // bend the model along the rope: a frame at every point (parallel transport), vertices placed
  // in their own cross-section
  deform() {
    const P = this.pts, T = this.T, Nn = this.Nn, B = this.B;
    for (let i = 0; i < N; i++) {
      const a = P[Math.max(0, i - 1)].p, b = P[Math.min(N - 1, i + 1)].p;
      T[i].copy(b).sub(a).normalize();
    }
    // first normal: "up" for the handle, kept perpendicular; then carried down the rope
    Nn[0].set(0, 1, 0).addScaledVector(T[0], -T[0].y);
    if (Nn[0].lengthSq() < 1e-4) Nn[0].set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    Nn[0].normalize();
    B[0].crossVectors(T[0], Nn[0]);
    for (let i = 1; i < N; i++) {
      Nn[i].copy(Nn[i - 1]).addScaledVector(T[i], -Nn[i - 1].dot(T[i])).normalize();
      B[i].crossVectors(T[i], Nn[i]);
    }
    const { s, off, nrm, cnt } = this.info;
    const pos = this.mesh.geometry.attributes.position, nor = this.mesh.geometry.attributes.normal;
    const pa = pos.array, na = nor.array;
    for (let v = 0; v < cnt; v++) {
      const t = s[v], i = Math.min(N - 2, t | 0), f = t - i;
      const p0 = P[i].p, p1 = P[i + 1].p;
      const tx = T[i].x + (T[i + 1].x - T[i].x) * f, ty = T[i].y + (T[i + 1].y - T[i].y) * f, tz = T[i].z + (T[i + 1].z - T[i].z) * f;
      const nx = Nn[i].x + (Nn[i + 1].x - Nn[i].x) * f, ny = Nn[i].y + (Nn[i + 1].y - Nn[i].y) * f, nz = Nn[i].z + (Nn[i + 1].z - Nn[i].z) * f;
      const bx = B[i].x + (B[i + 1].x - B[i].x) * f, by = B[i].y + (B[i + 1].y - B[i].y) * f, bz = B[i].z + (B[i + 1].z - B[i].z) * f;
      const oy = off[v * 2] * this.thick, oz = off[v * 2 + 1] * this.thick;
      // model axes -> rope frame: -x along the rope (T), y -> N, z -> -B
      pa[v * 3] = p0.x + (p1.x - p0.x) * f + nx * oy - bx * oz;
      pa[v * 3 + 1] = p0.y + (p1.y - p0.y) * f + ny * oy - by * oz;
      pa[v * 3 + 2] = p0.z + (p1.z - p0.z) * f + nz * oy - bz * oz;
      const mx = nrm[v * 3], my = nrm[v * 3 + 1], mz = nrm[v * 3 + 2];
      na[v * 3] = -tx * mx + nx * my - bx * mz;
      na[v * 3 + 1] = -ty * mx + ny * my - by * mz;
      na[v * 3 + 2] = -tz * mx + nz * my - bz * mz;
    }
    pos.needsUpdate = true; nor.needsUpdate = true;
    if (this.arcs) this.updateArcs();
    // burning: orange glow; electric: a flickering blue-white one
    // electric: only a faint blue flicker on the leather (the arcs do the rest)
    if (this.elec > this.fire) { this.mat.emissive.setHex(0x4ab8ff); this.mat.emissiveIntensity = this.elec * (Math.random() < 0.15 ? 0.35 : 0.06); }
    else { this.mat.emissive.setHex(0xff5a10); this.mat.emissiveIntensity = this.fire * (0.45 + 0.2 * Math.sin(performance.now() / 60)); }
  }

  // a random point along the lash (for fire particles)
  randomPoint(out) {
    const t = HANDLE + Math.random() * (N - 1 - HANDLE), i = t | 0, f = t - i;
    return out.copy(this.pts[i].p).lerp(this.pts[Math.min(N - 1, i + 1)].p, f);
  }
}
