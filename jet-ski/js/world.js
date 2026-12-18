// The coastline: an endless waterway with a city shore on the left and a
// changing natural/resort shore on the right, bridges, marinas and open sea.
// Scenery is generated in 160 m chunks, merged per material, and recycled.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp, smooth, fbm1, noise2, hash1 } from './util.js';
import { facade, FACADE_BAY, FACADE_FLOOR, noiseTexture, planksTexture, concreteTexture } from './textures.js';
import { MAT, hull, makeBuoy, makeSailboat, makeYacht, makeSpeedboat, makeFishingBoat, rockGeo, roundedBox } from './models.js';

export const CHUNK = 160;
const AHEAD = 2300, BEHIND = 260;

const TYPES_L = ['city', 'marina', 'city', 'promenade', 'port', 'city', 'beach', 'cliff', 'promenade', 'marina'];
const TYPES_R = ['beach', 'cliff', 'villas', 'open', 'marina', 'beach', 'resort', 'cliff', 'open', 'villas', 'city'];
const BANK_OFF = { city: 0, promenade: 0, port: -4, marina: 20, beach: 4, cliff: -6, villas: -2, resort: 6, open: 260 };
const SHALLOW = { city: 0, promenade: 0.05, port: 0, marina: 0.1, beach: 1, cliff: 0.45, villas: 0.35, resort: 1, open: 0 };

// --- shared world materials ---------------------------------------------------
const WM = {};
function initWM() {
  if (WM.ground) return;
  const detail = noiseTexture(256, 11, 8, 1);
  WM.ground = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.95 });
  WM.concrete = new THREE.MeshStandardMaterial({ vertexColors: true, map: concreteTexture(), roughness: 0.85 });
  WM.roof = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.9 });
  WM.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
  WM.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  WM.gloss = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.6 });
  WM.leaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  WM.bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: detail });
  WM.wood = new THREE.MeshStandardMaterial({ vertexColors: true, map: planksTexture(), roughness: 0.85 });
  WM.glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.7 });
  WM.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.9 });
  WM.facade = {};
  for (const s of ['glass', 'office', 'resid', 'hotel', 'med', 'brick']) {
    const f = facade(s);
    WM.facade[s] = new THREE.MeshStandardMaterial({ vertexColors: true, map: f.map, roughnessMap: f.orm, metalnessMap: f.orm, roughness: 1, metalness: 1 });
  }
}

// Collects geometry per material and merges it into a handful of meshes.
class Builder {
  constructor() { this.groups = new Map(); }
  add(geo, mat, matrix, color = 0xffffff, cast = false) {
    const key = mat.uuid + (cast ? 'c' : '');
    let e = this.groups.get(key);
    if (!e) { e = { mat, cast, geos: [] }; this.groups.set(key, e); }
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.color) {
      const c = new THREE.Color(color);
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
    } else if (color !== 0xffffff) {
      const c = new THREE.Color(color), a = g.attributes.color;
      for (let i = 0; i < n; i++) a.setXYZ(i, a.getX(i) * c.r, a.getY(i) * c.g, a.getZ(i) * c.b);
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    e.geos.push(g);
  }
  build(parent) { for (const _ of this.buildSteps(parent)); }
  *buildSteps(parent) {
    for (const e of this.groups.values()) {
      yield;
      if (!e.geos.length) continue;
      const g = mergeGeometries(e.geos, false);
      e.geos.forEach((x) => x.dispose());
      if (!g) continue;
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, e.mat);
      m.castShadow = e.cast; m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      parent.add(m);
    }
  }
}

const M4 = () => new THREE.Matrix4();
const TRS = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) =>
  M4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

// --- prop templates (built once, instanced through the builder) -------------
const T = {};
function colorize(g, fn) {
  const p = g.attributes.position, a = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const res = fn(p.getX(i), p.getY(i), p.getZ(i), c); if (res) c.copy(res); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
  return g;
}
function initTemplates() {
  if (T.palms) return;
  const r = rng(77);
  T.palms = [];
  for (let v = 0; v < 4; v++) {
    const h = r.range(7, 11), bend = r.range(0.6, 2.2);
    const tg = new THREE.CylinderGeometry(0.16, 0.24, h, 8, 14);
    tg.translate(0, h / 2, 0);
    const p = tg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), t = y / h;
      p.setX(i, p.getX(i) + bend * t * t);
      // trunk rings
      const ring = 1 + 0.08 * Math.max(0, Math.sin(y * 9));
      p.setX(i, (p.getX(i) - bend * t * t) * ring + bend * t * t); p.setZ(i, p.getZ(i) * ring);
    }
    tg.computeVertexNormals();
    colorize(tg, (x, y) => c3(0.42 + 0.06 * Math.sin(y * 9), 0.36, 0.28));
    const fronds = [];
    const topX = bend, topY = h;
    const nf = 9;
    for (let f = 0; f < nf; f++) {
      const ang = (f / nf) * Math.PI * 2 + r() * 0.3;
      const len = r.range(2.8, 3.8), droop = r.range(0.6, 1.3);
      const pos = [];
      const segs = 10;
      for (let s = 0; s < segs; s++) {
        for (const k of [s, s + 1]) { /* placeholder */ }
      }
      const verts = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const w = Math.sin(t * Math.PI) * 0.55 * (1 - t * 0.3) * (s % 2 ? 0.75 : 1);
        const out = t * len, y = Math.sin(t * 1.2) * 0.6 - droop * t * t * 1.6;
        verts.push([out, y, -w], [out, y + 0.05, w]);
      }
      for (let s = 0; s < segs; s++) {
        const a = verts[s * 2], b = verts[s * 2 + 1], c = verts[s * 2 + 2], d = verts[s * 2 + 3];
        pos.push(...a, ...c, ...b, ...b, ...c, ...d);
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      fg.computeVertexNormals();
      fg.rotateX(r.range(-0.2, 0.2));
      fg.rotateY(ang);
      fg.translate(topX, topY, 0);
      const shade = r.range(0.8, 1.1);
      colorize(fg, (x, y, z) => c3(0.18 * shade, 0.32 * shade, 0.1 * shade));
      fronds.push(fg);
    }
    const coco = new THREE.SphereGeometry(0.35, 8, 6); coco.translate(topX, topY - 0.25, 0); colorize(coco, () => c3(0.35, 0.3, 0.15));
    fronds.push(coco.toNonIndexed());
    T.palms.push({ trunk: tg, fronds: mergeAll(fronds) });
  }
  // broadleaf tree / pine / cypress / shrub
  const blobTree = (rad, seed) => {
    const g = new THREE.IcosahedronGeometry(rad, 2);
    const p = g.attributes.position, rr = rng(seed);
    for (let i = 0; i < p.count; i++) { const s = 1 + noise2(p.getX(i) * 1.3 + seed, p.getY(i) * 1.3 + p.getZ(i)) * 0.25; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.85, p.getZ(i) * s); }
    g.computeVertexNormals();
    return colorize(g, (x, y) => c3(0.2 + y * 0.03, 0.32 + y * 0.04, 0.13));
  };
  T.tree = { crown: blobTree(2.6, 3), trunk: colorize(new THREE.CylinderGeometry(0.18, 0.28, 3.5, 6).translate(0, 1.75, 0), () => c3(0.3, 0.24, 0.18)) };
  T.tree.crown.translate(0, 4.8, 0);
  T.shrub = blobTree(1.4, 8); T.shrub.translate(0, 0.8, 0);
  T.cypress = colorize(new THREE.ConeGeometry(0.9, 9, 8, 3).translate(0, 4.6, 0), (x, y) => c3(0.1, 0.18 + y * 0.004, 0.09));
  T.pine = colorize(mergeAll([new THREE.ConeGeometry(2.6, 4, 8).translate(0, 5, 0), new THREE.ConeGeometry(2.0, 3.5, 8).translate(0, 7, 0), new THREE.CylinderGeometry(0.2, 0.3, 4, 5).translate(0, 2, 0)]), (x, y) => y < 3 ? c3(0.3, 0.22, 0.15) : c3(0.12, 0.2, 0.11));
  T.umbrella = mergeAll([new THREE.ConeGeometry(1.25, 0.45, 10, 1, true).translate(0, 2.3, 0), new THREE.CylinderGeometry(0.025, 0.025, 2.3, 4).translate(0, 1.15, 0)]);
  T.lounger = new THREE.BoxGeometry(0.7, 0.25, 1.9).translate(0, 0.3, 0);
  T.lamp = mergeAll([new THREE.CylinderGeometry(0.06, 0.09, 6, 6).translate(0, 3, 0), new THREE.BoxGeometry(0.12, 0.08, 1.2).translate(0, 5.9, 0.5), new THREE.BoxGeometry(0.35, 0.12, 0.5).translate(0, 5.85, 1.05)]);
  T.bench = new THREE.BoxGeometry(1.8, 0.45, 0.5).translate(0, 0.25, 0);
  T.bollard = new THREE.CylinderGeometry(0.18, 0.22, 0.6, 8).translate(0, 0.3, 0);
  T.container = new THREE.BoxGeometry(2.45, 2.6, 12.2, 1, 1, 6).translate(0, 1.3, 0);
  T.box = new THREE.BoxGeometry(1, 1, 1);
  T.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  T.piling = new THREE.CylinderGeometry(0.18, 0.2, 1, 7);
}
// Merge geometries after normalising their attributes (position/normal/color).
function mergeAll(list) {
  const anyColor = list.some((g) => g.attributes.color);
  const norm = list.map((g0) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    if (anyColor && !g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    return g;
  });
  return mergeGeometries(norm);
}
function c3(r, g, b) { const c = new THREE.Color(); c.setRGB(r, g, b); return c; }

// --- the world --------------------------------------------------------------
export class World {
  constructor(scene, seed = 1) {
    initWM(); initTemplates();
    this.scene = scene;
    this.seed = seed;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.chunks = new Map();
    this.zones = { L: [], R: [] };
    this.bridges = [];
    this.queue = [];
    this._zr = { L: rng(seed * 13 + 1), R: rng(seed * 29 + 7) };
    this._br = rng(seed * 71 + 3);
    this.ensureZones(4000);
    this.ensureBridges(4000);
    this.backdrop = this.makeBackdrop();
    scene.add(this.backdrop);
  }

  // Zones are generated lazily, far ahead of where they are needed.
  ensureZones(d) {
    for (const side of ['L', 'R']) {
      const zs = this.zones[side], r = this._zr[side], types = side === 'L' ? TYPES_L : TYPES_R;
      while (!zs.length || zs[zs.length - 1].d1 < d) {
        const d0 = zs.length ? zs[zs.length - 1].d1 : -600;
        let type = zs.length < 2 ? (side === 'L' ? 'city' : 'beach') : r.pick(types);
        if (zs.length && type === zs[zs.length - 1].type) type = types[(types.indexOf(type) + 1) % types.length];
        const len = type === 'open' ? r.range(450, 800) : r.range(280, 720);
        zs.push({ d0, d1: d0 + len, type, seed: Math.floor(r() * 1e9) });
      }
    }
  }
  ensureBridges(d) {
    while (!this.bridges.length || this.bridges[this.bridges.length - 1].d < d) {
      const prev = this.bridges.length ? this.bridges[this.bridges.length - 1].d : -400;
      const bd = prev + this._br.range(1300, 2300);
      this.bridges.push({ d: bd, kind: this._br.pick(['girder', 'arch', 'cable', 'girder']), seed: Math.floor(this._br() * 1e9), deckY: this._br.range(22, 30), halfDepth: 10 });
    }
  }
  zoneAt(side, d) {
    const zs = this.zones[side];
    let lo = 0, hi = zs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (zs[m].d0 <= d) lo = m; else hi = m - 1; }
    return zs[lo];
  }
  // Blend weight toward the previous zone at a boundary.
  zoneBlend(side, d) {
    const z = this.zoneAt(side, d);
    const zs = this.zones[side];
    const i = zs.indexOf(z);
    const prev = i > 0 ? zs[i - 1] : z;
    const w = smooth(z.d0 - 40, z.d0 + 40, d);
    return { a: prev, b: z, w };
  }
  bankOffset(side, d) {
    const { a, b, w } = this.zoneBlend(side, d);
    return lerp(BANK_OFF[a.type], BANK_OFF[b.type], w);
  }
  // Water edge lines and shallowness for the water shader / collisions.
  bank(z) {
    const d = -z;
    const base = 68 + 10 * fbm1(d * 0.0021 + 3.1);
    const l = -(base + this.bankOffset('L', d) + 6 * fbm1(d * 0.006 + 9));
    const r = base + 4 + this.bankOffset('R', d) + 6 * fbm1(d * 0.006 + 1.7);
    const zl = this.zoneBlend('L', d), zr = this.zoneBlend('R', d);
    const sl = lerp(SHALLOW[zl.a.type], SHALLOW[zl.b.type], zl.w), sr = lerp(SHALLOW[zr.a.type], SHALLOW[zr.b.type], zr.w);
    return { l, r, sl, sr };
  }
  // Playable limits (crash beyond, except the soft limit over open water).
  limits(z) {
    const b = this.bank(z);
    const d = -z;
    const tr = this.zoneAt('R', d).type, tl = this.zoneAt('L', d).type;
    const mL = tl === 'beach' || tl === 'cliff' ? 4 : 1.6;
    const mR = tr === 'beach' || tr === 'resort' || tr === 'cliff' || tr === 'villas' ? 4 : 1.6;
    const open = b.r > 150;
    return { l: b.l + mL, r: open ? 92 : b.r - mR, soft: open };
  }

  update(pz) {
    const d = -pz;
    this.ensureZones(d + AHEAD + 1500);
    this.ensureBridges(d + AHEAD + 1500);
    const c0 = Math.floor((d - BEHIND) / CHUNK), c1 = Math.floor((d + AHEAD) / CHUNK);
    for (const [k, ch] of this.chunks) if (k < c0 || k > c1) { this.disposeChunk(ch); this.chunks.delete(k); }
    // stream the nearest missing chunk in small time slices so frames never hitch
    const t0 = performance.now();
    let guard = 0;
    while (performance.now() - t0 < 3 && guard++ < 200) {
      if (!this.job) {
        let next = null;
        for (let c = c0; c <= c1; c++) if (!this.chunks.has(c)) { next = c; break; }
        if (next === null) break;
        // a chunk we are about to reach is built at once
        if ((next + 1) * CHUNK < d + 260) { this.chunks.set(next, this.buildChunk(next)); continue; }
        this.job = { c: next, gen: this.chunkSteps(next) };
      }
      const r = this.job.gen.next();
      if (r.done) { this.chunks.set(this.job.c, r.value); this.job = null; }
    }
    this.backdrop.position.set(0, 0, pz);
    // hide small props when far away
    for (const [k, ch] of this.chunks) if (ch.detail) ch.detail.visible = Math.abs(k * CHUNK + CHUNK / 2 - d) < 700;
  }
  ready(pz) {
    const d = -pz;
    const c0 = Math.floor((d - BEHIND) / CHUNK), c1 = Math.floor((d + 900) / CHUNK);
    for (let c = c0; c <= c1; c++) if (!this.chunks.has(c)) return false;
    return true;
  }
  buildAll(pz) {
    const d = -pz;
    if (this.job) { const r = this.job; this.job = null; let x = r.gen.next(); while (!x.done) x = r.gen.next(); this.chunks.set(r.c, x.value); }
    const c0 = Math.floor((d - BEHIND) / CHUNK), c1 = Math.floor((d + AHEAD) / CHUNK);
    for (let c = c0; c <= c1; c++) if (!this.chunks.has(c)) this.chunks.set(c, this.buildChunk(c));
  }
  disposeChunk(ch) {
    this.root.remove(ch.group);
    ch.group.traverse((o) => { if (o.isMesh && o.geometry && !o.userData.shared) o.geometry.dispose(); });
  }

  obstaclesNear(z0, z1, out) {
    const d0 = Math.min(-z0, -z1), d1 = Math.max(-z0, -z1);
    for (const [k, ch] of this.chunks) {
      const cd0 = k * CHUNK - 60, cd1 = (k + 1) * CHUNK + 60;
      if (cd1 < d0 || cd0 > d1) continue;
      for (const o of ch.obstacles) if (-o.z >= d0 - 30 && -o.z <= d1 + 30) out.push(o);
    }
    return out;
  }
  collarsNear(z, range, out) {
    for (const ch of this.chunks.values()) for (const c of ch.collars) if (Math.abs(c.z - z) < range) out.push(c);
    return out;
  }
  bridgeOk(br) {
    if (br.ok === undefined) br.ok = this.bank(-br.d - 60).r < 140 && this.bank(-br.d + 60).r < 140 && this.bank(-br.d).r < 140;
    return br.ok;
  }
  bridgesNear(z) {
    const d = -z;
    return this.bridges.filter((b) => Math.abs(b.d - d) < 400 && this.bridgeOk(b)).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d)).slice(0, 2).map((b) => ({ z: -b.d, halfDepth: b.halfDepth, deckY: b.deckY }));
  }

  // --- terrain profile across the shore -------------------------------------
  profile(type, dist, d, side, seed) {
    const n = fbm1(d * 0.01 + seed * 0.001 + dist * 0.013);
    const hills = (start, rate, max) => Math.min(max, Math.max(0, dist - start) * rate * (0.8 + 0.4 * fbm1(d * 0.004 + seed)));
    let y, col;
    switch (type) {
      case 'beach': case 'resort': {
        const pts = [[-30, -3], [-12, -1.4], [-4, -0.5], [0, 0], [3, 0.25], [8, 0.6], [15, 1.0], [25, 1.5], [40, 2.3], [60, 2.6]];
        y = dist >= 60 ? 2.6 + hills(70, 0.12, 60) : interp(pts, dist);
        if (dist < -1) col = [0.5, 0.45, 0.34];
        else if (dist < 4) col = [0.6, 0.52, 0.39];
        else if (dist < 36) col = [0.86, 0.78, 0.6];
        else if (dist < 48) col = [0.42, 0.41, 0.39];
        else col = [0.4 + n * 0.05, 0.42 + n * 0.05, 0.26];
        break;
      }
      case 'cliff': {
        const pts = [[-30, -8], [-4, -3], [0, 1], [3, 6 + 4 * n], [8, 14 + 6 * n], [15, 22 + 8 * n], [25, 28 + 8 * n], [40, 32 + 10 * n], [60, 35 + 10 * n]];
        y = dist >= 60 ? 35 + 10 * n + hills(60, 0.15, 70) : interp(pts, dist);
        col = dist < 18 + n * 10 ? [0.46 + n * 0.06, 0.41 + n * 0.05, 0.35] : [0.3 + n * 0.06, 0.38, 0.18];
        if (dist < 0.5) col = [0.22, 0.21, 0.18];
        break;
      }
      case 'villas': {
        const pts = [[-30, -6], [-4, -2], [0, 1.2], [3, 3], [8, 6], [15, 9], [25, 13], [40, 20], [60, 28], [90, 40], [130, 55], [180, 70], [250, 90], [340, 110]];
        y = dist >= 340 ? 110 + hills(340, 0.08, 40) : interp(pts, dist);
        y += n * 2 * smooth(3, 20, dist);
        col = dist < 6 ? [0.46, 0.41, 0.35] : [0.42 + n * 0.08, 0.42 + n * 0.05, 0.25];
        break;
      }
      case 'open': {
        y = -12; col = [0.3, 0.3, 0.28];
        break;
      }
      default: { // seawalled: city, promenade, port, marina
        const top = type === 'marina' ? 1.8 : 2.1;
        if (dist < -0.03) y = -3.5; else if (dist < -0.01) y = 0.45; else if (dist < 60) y = top; else y = top + hills(70, type === 'port' ? 0.02 : 0.1, 50);
        if (dist < -0.02) col = [0.2, 0.22, 0.2];
        else if (dist < -0.005) col = [0.28, 0.3, 0.27];
        else if (dist < 0.01) col = [0.6, 0.58, 0.54];
        else if (dist < 18) col = type === 'port' ? [0.45, 0.44, 0.41] : [0.66, 0.62, 0.56];
        else if (dist < 26) col = [0.2, 0.2, 0.21];
        else if (dist < 90) col = [0.46, 0.45, 0.42];
        else col = [0.4 + n * 0.05, 0.41, 0.26];
      }
    }
    return { y, col };
  }
  // rolling hills and gullies so slopes never read as flat ramps
  undulate(y, dist, d, side) {
    const k = smooth(18, 70, dist);
    if (k <= 0) return y;
    const sx = side === 'L' ? 1 : 2.7;
    const n = noise2(d * 0.012 + sx * 50, dist * 0.016) * 0.6 + noise2(d * 0.035, dist * 0.05 + sx) * 0.3 + noise2(d * 0.09 + 3, dist * 0.11) * 0.1;
    return y + n * k * (6 + Math.min(dist, 300) * 0.08);
  }
  heightAt(side, dist, d) {
    const { a, b, w } = this.zoneBlend(side, d);
    const pa = this.profile(a.type, dist, d, side, a.seed), pb = this.profile(b.type, dist, d, side, b.seed);
    return this.undulate(lerp(pa.y, pb.y, w), dist, d, side);
  }
  // world x for a distance from the bank on a side
  sideX(side, dist, z) {
    const b = this.bank(z);
    return side === 'L' ? b.l - dist : b.r + dist;
  }

  // --- chunk construction ---------------------------------------------------
  buildChunk(c) {
    const g = this.chunkSteps(c);
    let r = g.next();
    while (!r.done) r = g.next();
    return r.value;
  }
  *chunkSteps(c) {
    const group = new THREE.Group();
    const detail = new THREE.Group();
    group.add(detail);
    const B = new Builder(), Bd = new Builder();
    const ch = { group, detail, obstacles: [], collars: [] };
    const d0 = c * CHUNK, d1 = d0 + CHUNK;
    for (const side of ['L', 'R']) { this.buildGround(side, d0, d1, B); yield; }
    for (const side of ['L', 'R']) {
      // props for every zone overlapping this chunk
      for (const z of this.zones[side]) {
        if (z.d1 < d0 || z.d0 > d1) continue;
        const a = Math.max(d0, z.d0), b = Math.min(d1, z.d1);
        yield* this.buildZone(side, z, a, b, c, B, Bd, ch);
        yield;
      }
    }
    for (const br of this.bridges) if (br.d >= d0 && br.d < d1 && this.bridgeOk(br)) { this.buildBridge(br, B, ch, group); yield; }
    yield* B.buildSteps(group);
    yield* Bd.buildSteps(detail);
    this.root.add(group);
    return ch;
  }

  buildGround(side, d0, d1, B) {
    const COLS = [-30, -12, -4, -0.03, -0.015, 0, 3, 8, 15, 25, 40, 52, 66, 82, 100, 125, 155, 190, 235, 290, 360, 450, 620];
    const step = 8;
    const rows = Math.round((d1 - d0) / step) + 1;
    const pos = [], col = [], uv = [], idx = [];
    const nc = COLS.length;
    for (let j = 0; j < rows; j++) {
      const d = d0 + j * step;
      const z = -d;
      const bk = this.bank(z);
      const { a, b, w } = this.zoneBlend(side, d);
      for (let i = 0; i < nc; i++) {
        const dist = COLS[i];
        const pa = this.profile(a.type, dist, d, side, a.seed), pb = this.profile(b.type, dist, d, side, b.seed);
        const y = this.undulate(lerp(pa.y, pb.y, w), dist, d, side);
        const x = side === 'L' ? bk.l - dist : bk.r + dist;
        pos.push(x, y, z);
        const shade = 0.88 + 0.22 * noise2(x * 0.05, z * 0.05);
        let cr = lerp(pa.col[0], pb.col[0], w), cg = lerp(pa.col[1], pb.col[1], w), cb = lerp(pa.col[2], pb.col[2], w);
        // patches of dry grass, scrub and bare earth on open hillsides
        if (dist > 40 && cg > cr * 1.05) {
          const p = noise2(x * 0.03 + 7, z * 0.03);
          if (p > 0.25) { cr = lerp(cr, 0.55, 0.5); cg = lerp(cg, 0.5, 0.5); cb = lerp(cb, 0.32, 0.5); }
          else if (p < -0.3) { cr *= 0.75; cg *= 0.85; cb *= 0.75; }
        }
        col.push(cr * shade, cg * shade, cb * shade);
        uv.push(x / 9, z / 9);
      }
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < nc - 1; i++) {
      const a = j * nc + i, b = a + 1, c = a + nc, d = c + 1;
      if (side === 'L') idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    B.add(g, WM.ground);
  }

  // A rectangular building with tiled facade UVs and a separate roof.
  building(B, x, y, z, w, dpt, h, ry, style, tint, roofTint = 0x8a8780, found = 3.2, foundTint = 0x7c7a74) {
    const mat = WM.facade[style];
    const TW = FACADE_BAY * 8, TH = FACADE_FLOOR * 8;
    const r = rng(Math.floor(x * 13 + z * 7));
    const u0 = r.int(0, 7) / 8, v0 = r.int(0, 7) / 8;
    const pos = [], uv = [], nrm = [];
    const hw = w / 2, hd = dpt / 2;
    const quad = (ax, az, bx, bz, nx, nz, len) => {
      const p = [[ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az]];
      const t = [[u0, v0], [u0 + len / TW, v0], [u0 + len / TW, v0 + h / TH], [u0, v0 + h / TH]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); uv.push(...t[k]); nrm.push(nx, 0, nz); }
    };
    quad(-hw, hd, hw, hd, 0, 1, w);
    quad(hw, hd, hw, -hd, 1, 0, dpt);
    quad(hw, -hd, -hw, -hd, 0, -1, w);
    quad(-hw, -hd, -hw, hd, -1, 0, dpt);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = TRS(x, y, z, ry);
    B.add(g, mat, m, tint);
    // roof slab + parapet
    B.add(T.box, WM.roof, TRS(x, y + h + 0.3, z, ry, w + 0.4, 0.6, dpt + 0.4), roofTint);
    // podium / base band so buildings sit into the ground
    B.add(T.box, WM.concrete, TRS(x, y + 0.1 - found / 2, z, ry, w + 0.6, found, dpt + 0.6), foundTint);
    // rooftop clutter
    if (h > 12) {
      const n = r.int(1, 4);
      for (let i = 0; i < n; i++) B.add(T.box, WM.plain, TRS(x + r.range(-hw, hw) * 0.6, y + h + 1.2, z + r.range(-hd, hd) * 0.6, ry, r.range(2, 5), r.range(1.2, 2.5), r.range(2, 4)), 0xb8b6ae);
    }
  }

  *buildZone(side, zone, a, b, c, B, Bd, ch) {
    const r = rng(zone.seed + c * 7919 + (side === 'L' ? 0 : 31337));
    const S = side === 'L' ? -1 : 1;
    const X = (dist, d) => this.sideX(side, dist, -d);
    const Y = (dist, d) => this.heightAt(side, dist, d);
    const face = side === 'L' ? Math.PI / 2 : -Math.PI / 2; // rotation so +z faces the water
    const type = zone.type;
    const seawall = ['city', 'promenade', 'port', 'marina'].includes(type);

    if (seawall) {
      // railing, lamps, palms, benches along the promenade
      const wallTop = Y(1, (a + b) / 2);
      for (let d = a; d < b; d += 2.5) {
        Bd.add(T.cyl, WM.metal, TRS(X(0.4, d), wallTop + 0.55, -d, 0, 0.06, 1.1, 0.06), 0xd8dcdc);
      }
      for (let d = a; d < b - 1; d += 10) {
        const z0 = -d, z1 = -Math.min(d + 10, b);
        const x0 = X(0.4, d), x1 = X(0.4, Math.min(d + 10, b));
        const len = Math.hypot(x1 - x0, z1 - z0);
        Bd.add(T.box, WM.metal, TRS((x0 + x1) / 2, wallTop + 1.1, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0), 0.07, 0.07, len), 0xdfe2e2);
      }
      for (let d = a + r.range(0, 8); d < b; d += 22) Bd.add(T.lamp, WM.metal, TRS(X(2.2, d), wallTop, -d, face + Math.PI), 0x30353a);
      if (type !== 'port') {
        for (let d = a + r.range(0, 6); d < b; d += r.range(11, 17)) {
          const p = r.pick(T.palms), m = TRS(X(r.range(7, 11), d), wallTop, -d, r() * 6.28, 1, r.range(0.85, 1.15), 1);
          Bd.add(p.trunk, WM.bark, m); Bd.add(p.fronds, WM.leaf, m);
        }
        for (let d = a + 5; d < b; d += r.range(14, 30)) Bd.add(T.bench, WM.wood, TRS(X(4, d), wallTop, -d, face), 0xcfc0a8);
      } else {
        for (let d = a + 3; d < b; d += 7) Bd.add(T.bollard, WM.paint, TRS(X(1.2, d), wallTop, -d), 0x2a2c2e);
      }
    }

    if (type === 'city' || type === 'promenade' || type === 'resort' || type === 'port') {
      const rows = type === 'city' ? [[32, 55, 25, 85], [62, 105, 45, 160], [115, 170, 60, 210], [190, 280, 40, 140], [300, 420, 30, 90]]
        : type === 'port' ? [[160, 210, 15, 40], [230, 300, 20, 60]]
        : type === 'resort' ? [[60, 85, 18, 45], [95, 130, 25, 70], [150, 220, 20, 60]]
        : [[30, 50, 14, 38], [60, 95, 20, 60], [110, 160, 25, 80], [190, 260, 20, 50]];
      const towerness = 0.5 + 0.5 * fbm1(c * 0.37 + zone.seed * 1e-6);
      for (const [n0, n1, h0, h1] of rows) {
        let d = a + r.range(0, 6);
        while (d < b - 8) {
          const w = r.range(16, 34), dep = r.range(14, 28);
          const dc = d + w / 2;
          if (dc > b) break;
          const dist = r.range(n0, n1) + dep / 2;
          const style = type === 'resort' ? r.pick(['hotel', 'hotel', 'resid', 'med'])
            : type === 'port' ? r.pick(['brick', 'office', 'brick'])
            : type === 'promenade' ? r.pick(['resid', 'hotel', 'med', 'resid', 'office'])
            : r.pick(['glass', 'glass', 'office', 'resid', 'hotel', 'glass']);
          let h = lerp(h0, h1, Math.pow(r(), 2.2 - towerness));
          h = Math.round(h / FACADE_FLOOR) * FACADE_FLOOR;
          const x = X(dist, dc), y = Y(dist, dc) - 0.2;
          const tints = style === 'glass' ? [0xd0e8f0, 0xbcd6d0, 0xe8d8c0, 0xc8d0e0, 0xffffff] : style === 'med' || style === 'resid' ? [0xffffff, 0xffe8d0, 0xf0e0c8, 0xffd8c0, 0xe0e8f0] : [0xffffff, 0xf0ece4, 0xe4e0d8];
          this.building(B, x, y, -dc, w, dep, h, face + r.range(-0.08, 0.08), style, r.pick(tints), 0x8a8780, 3.2 + Math.abs(Y(dist + dep, dc) - Y(dist - dep, dc)) * 1.5);
          // setback crown on tall towers
          if (h > 70 && r.chance(0.6)) {
            const h2 = Math.round(r.range(10, 35) / FACADE_FLOOR) * FACADE_FLOOR;
            this.building(B, x, y + h + 0.6, -dc, w * 0.7, dep * 0.7, h2, face, style, r.pick(tints));
            if (r.chance(0.5)) B.add(T.cyl, WM.metal, TRS(x, y + h + h2 + 8, -dc, 0, 0.5, 16, 0.5), 0xcfd4d8);
          }
          d += w + r.range(6, 16);
        }
        yield;
      }
    }

    if (type === 'port') {
      // container stacks and gantry cranes
      const cols = [0xb8322a, 0x2a5a9a, 0x2f8a4a, 0xd8a020, 0xe0e0dc, 0x7a3a8a, 0x1a6a7a, 0xc86a2a];
      for (let d = a + 5; d < b - 14; d += 16) {
        for (let k = 0; k < 6; k++) {
          const dist = 40 + k * 3.0 + (k > 2 ? 6 : 0);
          const hgt = r.int(1, 4);
          for (let s = 0; s < hgt; s++) B.add(T.container, WM.paint, TRS(X(dist, d + 6), Y(dist, d) + s * 2.62, -(d + 6), 0), r.pick(cols));
        }
      }
      for (let d = a + r.range(10, 40); d < b - 20; d += r.range(70, 110)) {
        const col = r.pick([0xc0392b, 0x2c5f8a, 0xe0b020]);
        const x0 = X(6, d), x1 = X(26, d), y0 = Y(6, d);
        for (const [xx, dz] of [[x0, -6], [x0, 6], [x1, -6], [x1, 6]]) B.add(T.box, WM.paint, TRS(xx, y0 + 15, -d + dz, 0, 1.2, 30, 1.2), col, true);
        B.add(T.box, WM.paint, TRS((x0 + x1) / 2, y0 + 30, -d, 0, Math.abs(x1 - x0) + 2, 2, 14), col, true);
        // boom out over the water
        B.add(T.box, WM.paint, TRS(X(-20, d), y0 + 36, -d, 0, 58, 2.2, 3), col, true);
        B.add(T.box, WM.paint, TRS(X(14, d), y0 + 44, -d, 0, 3, 14, 3), col);
        B.add(T.box, WM.plain, TRS(X(-2, d), y0 + 33, -d, 0, 4, 3, 4), 0xeeeeee);
      }
      // a moored cargo ship alongside the quay
      if (r.chance(0.55) && b - a > 150) {
        const dm = (a + b) / 2;
        const L = 130, Bm = 22;
        const sh = new THREE.Group();
        const hl = hull({ L, B: Bm, D: 12, deadrise: 0.05, bowRise: 0.3, flare: 0.04, bowFine: 0.25, transom: 0.95, colors: { top: r.pick([0x1d3348, 0x5a1d1d, 0x223322]), bottom: 0x7a2018, deck: 0x6a3a2a, boot: 0x111111 } });
        const xm = X(-Bm / 2 - 3, dm);
        B.add(hl.geo, MAT.hullPaint, TRS(xm, -3, -dm, 0), 0xffffff);
        for (let i = 0; i < 9; i++) for (let s = 0; s < r.int(1, 3); s++) B.add(T.box, WM.paint, TRS(xm, 6.5 + s * 2.6, -dm - 45 + i * 11, 0, Bm * 0.8, 2.5, 10.5), r.pick(cols));
        B.add(T.box, WM.plain, TRS(xm, 12, -dm + 55, 0, Bm * 0.8, 14, 10), 0xf0f0ec);
        B.add(T.box, WM.glass, TRS(xm, 17, -dm + 49.9, 0, Bm * 0.7, 1.6, 0.4), 0x334455);
        ch.obstacles.push({ type: 'box', x: xm, z: -dm, hw: Bm / 2, hl: L / 2, ang: 0, h: 12, kind: 'ship' });
      }
    }

    if (type === 'marina') {
      // floating pontoons with finger piers and moored boats
      const pontDist = -6;
      const y = 0.35;
      for (let d = a + 2; d < b - 2; d += 12) B.add(T.box, WM.wood, TRS(X(pontDist, d + 6), y, -(d + 6), 0, 3, 0.4, 12), 0xd8c8b0);
      for (let d = a + r.range(3, 8); d < b - 6; d += r.range(10, 14)) {
        const len = r.range(10, 15);
        const xm = X(pontDist - 1.5 - len / 2, d);
        B.add(T.box, WM.wood, TRS(xm, y, -d, 0, len, 0.35, 1.4), 0xd8c8b0);
        const xe = X(pontDist - 1.5 - len, d);
        Bd.add(T.piling, WM.wood, TRS(xe, 0.8, -d, 0, 1, 3, 1), 0x6a5038);
        ch.obstacles.push({ type: 'box', x: xm, z: -d, hw: len / 2, hl: 0.8, ang: 0, h: 1, kind: 'dock' });
        ch.collars.push({ x: xe, z: -d, r: 0.25, str: 0.5, seed: r() * 6 });
        // a boat in the slip
        if (r.chance(0.8)) {
          const kind = r() < 0.55 ? 'sail' : r() < 0.6 ? 'yacht' : 'speed';
          const boat = mooredTemplate(kind, r);
          const s = kind === 'yacht' ? 0.55 : 1;
          boat.scale.setScalar(s);
          const L = boat.userData.L * s;
          boat.rotation.y = side === 'L' ? -Math.PI / 2 : Math.PI / 2;
          const bx = X(pontDist - 1.5 - Math.min(L, len + 2) / 2 - 0.5, d + 5.5);
          boat.position.set(bx, -boat.userData.draft * s, -(d + 5.5));
          addObject(B, boat);
          ch.obstacles.push({ type: 'box', x: bx, z: -(d + 5.5), hw: L / 2, hl: boat.userData.B * s / 2, ang: 0, h: 2, kind: 'moored' });
          yield;
        }
      }
      // marina buildings behind
      for (let d = a + 4; d < b - 10; d += r.range(30, 50)) {
        const dist = r.range(25, 45);
        this.building(B, X(dist, d), Y(dist, d), -d, r.range(14, 24), r.range(10, 16), FACADE_FLOOR * r.int(2, 4), face, r.pick(['hotel', 'med', 'resid']), 0xffffff);
      }
      for (let d = a + 30; d < b - 30; d += 120) this.building(B, X(110, d), Y(110, d), -d, 28, 24, FACADE_FLOOR * r.int(8, 18), face, r.pick(['glass', 'resid']), 0xe0ecf0);
    }

    if (type === 'beach' || type === 'resort') {
      const umb = [0xd83a2a, 0xf2f2ec, 0x2a6ab0, 0xf2c030, 0x2aa080, 0xe86a9a];
      for (let d = a + 3; d < b; d += r.range(5, 9)) {
        for (let k = 0; k < 3; k++) {
          if (r.chance(0.35)) continue;
          const dist = 12 + k * 7 + r.range(-1.5, 1.5);
          const dd = d + r.range(-1.5, 1.5);
          Bd.add(T.umbrella, WM.plain, TRS(X(dist, dd), Y(dist, dd), -dd, r() * 6), r.pick(umb));
          if (r.chance(0.7)) Bd.add(T.lounger, WM.plain, TRS(X(dist + 1.2, dd), Y(dist, dd), -dd + 1, face + r.range(-0.2, 0.2)), 0xf0ede4);
        }
      }
      for (let d = a + r.range(0, 10); d < b; d += r.range(9, 15)) {
        const p = r.pick(T.palms), dist = r.range(36, 50), m = TRS(X(dist, d), Y(dist, d), -d, r() * 6.28, 1, r.range(0.8, 1.2), 1);
        Bd.add(p.trunk, WM.bark, m); Bd.add(p.fronds, WM.leaf, m);
      }
      if (r.chance(0.6)) {
        const d = lerp(a, b, r()), dist = 9;
        const x = X(dist, d), y = Y(dist, d);
        for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) B.add(T.box, WM.plain, TRS(x + ox, y + 1.5, -d + oz, 0, 0.15, 3, 0.15), 0xe8e4d8);
        B.add(T.box, WM.plain, TRS(x, y + 3.6, -d, face, 2.6, 1.8, 2.4), 0xd8332a);
        B.add(T.box, WM.plain, TRS(x, y + 4.7, -d, face, 3.2, 0.2, 3), 0xf2f2ec);
      }
      if (type === 'beach') {
        for (let d = a + 10; d < b - 10; d += r.range(25, 45)) {
          const dist = r.range(70, 110);
          this.building(B, X(dist, d), Y(dist, d), -d, r.range(12, 22), r.range(10, 16), FACADE_FLOOR * r.int(2, 6), face, r.pick(['med', 'resid', 'hotel']), r.pick([0xffffff, 0xfff0dc, 0xffe0c8]), 0x8a8780, 12);
        }
      }
    }

    if (type === 'cliff' || type === 'villas') {
      // boulders at the waterline, some reaching into the channel
      for (let d = a + r.range(0, 8); d < b; d += r.range(5, 14)) {
        const dist = r.range(-6, 2) - (r.chance(0.12) ? r.range(4, 12) : 0);
        const size = r.range(1.5, 4.5) * (dist < -6 ? 0.8 : 1);
        const x = X(dist, d);
        const gi = r.int(0, 5);
        B.add(rockGeo(gi), MAT.rock, TRS(x, -size * 0.25, -d, r() * 6.28, size * r.range(0.9, 1.4), size * r.range(0.6, 1.0), size * r.range(0.9, 1.4)), 0xffffff, false);
        const reach = size * 1.1;
        ch.obstacles.push({ type: 'circle', x, z: -d, r: reach, h: size * 0.6, kind: 'rock' });
        ch.collars.push({ x, z: -d, r: reach * 0.9, str: 0.9, seed: r() * 6 });
      }
      // vegetation on top
      for (let d = a + r.range(0, 4); d < b; d += r.range(1.5, 4)) {
        const dist = r.range(type === 'cliff' ? 20 : 10, 220);
        const y = Y(dist, d);
        const pick = r();
        const m = TRS(X(dist, d), y - 0.3, -d, r() * 6.28, r.range(0.8, 1.4), r.range(0.8, 1.3), r.range(0.8, 1.4));
        if (pick < 0.35) Bd.add(T.pine, WM.leaf, m);
        else if (pick < 0.6) Bd.add(T.shrub, WM.leaf, m);
        else if (pick < 0.8 && type === 'villas') Bd.add(T.cypress, WM.leaf, m);
        else { Bd.add(T.tree.crown, WM.leaf, m); Bd.add(T.tree.trunk, WM.bark, m); }
      }
      if (type === 'villas') {
        for (let d = a + r.range(5, 20); d < b - 8; d += r.range(18, 30)) {
          const dist = r.range(15, 140);
          const y = Y(dist, d);
          const w = r.range(10, 16), dp = r.range(8, 12), fl = r.int(1, 3);
          const x = X(dist, d);
          const drop = Math.abs(Y(dist + dp, d) - Y(dist - dp, d)) + 3;
          this.building(B, x, y - 0.5, -d, w, dp, fl * FACADE_FLOOR + 0.5, face + r.range(-0.2, 0.2), 'med', r.pick([0xffffff, 0xfff4e0, 0xf8e0c0]), 0xb05a3a, drop * 2, 0xb8a88c);
          // terracotta pitched roof
          const roof = new THREE.CylinderGeometry(0.01, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
          B.add(roof, WM.plain, TRS(x, y + fl * FACADE_FLOOR + 1.3, -d, face, w * 1.45, 2.2, dp * 1.45), 0xa84a2a);
          if (r.chance(0.5)) B.add(T.box, WM.glass, TRS(X(dist - dp, d), y - 0.3, -d, face, w * 0.8, 0.3, 4), 0x4ab0d0);
        }
      }
      if (type === 'cliff' && r.chance(0.35)) {
        const d = lerp(a, b, 0.5), dist = 14;
        const x = X(dist, d), y = Y(dist, d);
        const prof = [[0, 2.6], [14, 1.9], [15, 2.3], [15.5, 1.5], [18.5, 1.5], [19, 0.9], [20, 0.01]];
        const lg = new THREE.LatheGeometry(prof.map(([yy, rr]) => new THREE.Vector2(rr, yy)), 16);
        colorize(lg, (px, py) => (py > 6 && py < 9) || py > 14.5 ? c3(0.75, 0.12, 0.1) : c3(0.95, 0.95, 0.92));
        B.add(lg, WM.plain, TRS(x, y - 0.5, -d));
        B.add(T.cyl, WM.glass, TRS(x, y + 16.4, -d, 0, 2.6, 2.6, 2.6), 0xfff2c0);
      }
    }

    if (type === 'open') {
      // distant islands and anchored yachts out at sea
      if (r.chance(0.7)) {
        const g = new THREE.IcosahedronGeometry(1, 5);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const n = noise2(x * 2 + c, z * 2) * 0.3 + noise2(x * 6 - c, z * 6 + y * 3) * 0.12 + noise2(x * 15, z * 15 + c) * 0.04;
          const s = 1 + n;
          p.setXYZ(i, x * s, Math.max(y, -0.1) * s * (1 + n * 0.8), z * s);
        }
        g.computeVertexNormals();
        const nrm = g.attributes.normal;
        const col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i), steep = 1 - nrm.getY(i), v = noise2(p.getX(i) * 9, p.getZ(i) * 9) * 0.5 + 0.5;
          let cc = y < 0.06 ? [0.62, 0.55, 0.42] : steep > 0.45 ? [0.42 + v * 0.1, 0.38 + v * 0.08, 0.33] : [0.27 + v * 0.12, 0.33 + v * 0.06, 0.18];
          col[i * 3] = cc[0]; col[i * 3 + 1] = cc[1]; col[i * 3 + 2] = cc[2];
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const sx = r.range(120, 260);
        B.add(g, WM.ground, TRS(S * r.range(500, 1400), -3, -lerp(a, b, r()), r() * 6, sx, r.range(30, 70), sx * r.range(0.5, 1.2)));
      }
      for (let i = 0; i < 3; i++) {
        if (!r.chance(0.6)) continue;
        const boat = mooredTemplate(r.chance(0.5) ? 'yacht' : 'sail', r);
        boat.position.set(S * r.range(200, 900), -boat.userData.draft, -lerp(a, b, r()));
        boat.rotation.y = r() * 6.28;
        addObject(B, boat);
      }
      // channel marker buoys along the soft boundary
      for (let d = a + r.range(0, 30); d < b; d += r.range(55, 85)) {
        const bx = S * r.range(96, 104);
        const buoy = makeBuoy('yellow');
        buoy.position.set(bx, -0.1, -d);
        addObject(B, buoy);
        ch.obstacles.push({ type: 'circle', x: bx, z: -d, r: 0.85, h: 2, kind: 'buoy' });
        ch.collars.push({ x: bx, z: -d, r: 0.8, str: 0.6, seed: r() * 6 });
      }
    }
  }

  buildBridge(br, B, ch, group) {
    const r = rng(br.seed);
    const z = -br.d;
    const bk = this.bank(z);
    const x0 = bk.l - 40, x1 = Math.min(bk.r, 160) + 40;
    const deckY = br.deckY, depth = 18;
    br.halfDepth = depth / 2 + 1;
    const conc = 0xb9b4aa;
    // deck, girders, railings
    B.add(T.box, WM.concrete, TRS((x0 + x1) / 2, deckY, z, 0, x1 - x0, 1.6, depth), conc, true);
    B.add(T.box, WM.concrete, TRS((x0 + x1) / 2, deckY - 1.6, z, 0, x1 - x0, 1.8, depth * 0.7), 0x9e998f, true);
    for (const s of [-1, 1]) {
      B.add(T.box, WM.metal, TRS((x0 + x1) / 2, deckY + 1.4, z + s * (depth / 2 - 0.2), 0, x1 - x0, 0.12, 0.12), 0xcfd2d4);
      for (let x = x0; x < x1; x += 2.2) B.add(T.box, WM.metal, TRS(x, deckY + 1.1, z + s * (depth / 2 - 0.2), 0, 0.08, 0.7, 0.08), 0xcfd2d4);
      for (let x = x0 + 10; x < x1; x += 30) B.add(T.lamp, WM.metal, TRS(x, deckY + 0.8, z + s * (depth / 2 - 0.5), s > 0 ? Math.PI : 0), 0x3a3f44);
    }
    // cars on the deck
    for (let i = 0; i < 14; i++) {
      const cx = lerp(x0, x1, r()), lane = r.pick([-6, -2.5, 2.5, 6]);
      B.add(roundedCarGeo(), WM.gloss, TRS(cx, deckY + 0.8, z + lane, Math.PI / 2), r.pick([0xf0f0f0, 0x1a1a1a, 0x8a1a1a, 0x2a4a7a, 0x9a9a9a, 0xd8c8a0]));
    }
    const pillar = (x, w, dz) => {
      // cutwater pier: rounded ends, tall to the deck
      const g = roundedBox(w, deckY + 4, dz, Math.min(w, dz) * 0.45, 2);
      B.add(g, WM.concrete, TRS(x, (deckY + 4) / 2 - 4, z, 0), conc, true);
      ch.obstacles.push({ type: 'box', x, z, hw: w / 2, hl: dz / 2, ang: 0, h: 99, kind: 'pillar' });
      ch.collars.push({ x, z: z - dz / 2 + 1, r: w * 0.6, str: 1, seed: r() * 6 });
      ch.collars.push({ x, z: z + dz / 2 - 1, r: w * 0.6, str: 0.8, seed: r() * 6 });
      ch.collars.push({ x, z, r: Math.max(w, dz) * 0.5, str: 0.7, seed: r() * 6 });
    };
    const span = bk.r - bk.l;
    if (br.kind === 'girder') {
      const n = r.int(2, 4);
      for (let i = 1; i <= n; i++) {
        const x = lerp(bk.l, Math.min(bk.r, 120), i / (n + 1)) + r.range(-8, 8);
        pillar(x, 3.2, 14);
      }
    } else if (br.kind === 'arch') {
      // steel arch over the deck, piers near the banks only
      pillar(bk.l + 14, 4, 16); pillar(Math.min(bk.r, 120) - 14, 4, 16);
      const ax0 = bk.l + 14, ax1 = Math.min(bk.r, 120) - 14, ah = 38;
      for (const s of [-1, 1]) {
        let px = ax0, py = deckY;
        for (let i = 1; i <= 24; i++) {
          const t = i / 24, x = lerp(ax0, ax1, t), y = deckY + Math.sin(t * Math.PI) * ah;
          const len = Math.hypot(x - px, y - py);
          B.add(T.box, WM.paint, TRS((x + px) / 2, (y + py) / 2, z + s * 8, 0, len + 0.3, 2.2, 1.4, 0, Math.atan2(y - py, x - px)), 0x2f5f7a, true);
          if (i % 2 === 0 && i < 24) B.add(T.box, WM.metal, TRS(x, (y + deckY) / 2, z + s * 8, 0, 0.15, y - deckY, 0.15), 0xd0d4d6);
          px = x; py = y;
        }
      }
    } else {
      // cable-stayed: two towers standing in the water
      const tx = [lerp(bk.l, Math.min(bk.r, 120), 0.3), lerp(bk.l, Math.min(bk.r, 120), 0.7)];
      for (const x of tx) {
        pillar(x, 5, 20);
        const H = deckY + 55;
        for (const s of [-1, 1]) B.add(T.box, WM.concrete, TRS(x, H / 2, z + s * 7, 0, 2.6, H, 2.6, s * 0.12, 0), 0xd8d4cc, true);
        B.add(T.box, WM.concrete, TRS(x, deckY + 50, z, 0, 2.4, 2.2, 14), 0xd8d4cc);
        for (let k = 1; k <= 7; k++) for (const sx of [-1, 1]) for (const s of [-1, 1]) {
          const ax = x, ay = deckY + 30 + k * 3.2, bx = x + sx * k * 11, by = deckY + 1;
          const len = Math.hypot(bx - ax, by - ay);
          B.add(T.box, WM.metal, TRS((ax + bx) / 2, (ay + by) / 2, z + s * 7.5, 0, len, 0.12, 0.12, 0, Math.atan2(by - ay, bx - ax)), 0xe8eaea);
        }
      }
    }
    // abutments on the banks
    for (const x of [bk.l - 6, Math.min(bk.r, 160) + 6]) {
      for (const s2 of [-1, 1]) B.add(T.box, WM.concrete, TRS(x, deckY / 2, z + s2 * 5.5, 0, 3, deckY, 3), conc, true);
      B.add(T.box, WM.concrete, TRS(x, deckY - 2.5, z, 0, 4, 3, depth), 0xa8a298);
    }
    void span; void group;
  }

  makeBackdrop() {
    // distant mountain ranges that travel with you (aerial haze does the rest)
    const g = new THREE.Group();
    for (const [rad, hmax, col, seed] of [[3200, 420, [0.36, 0.42, 0.42], 1], [2600, 260, [0.32, 0.38, 0.32], 2]]) {
      const N = 220;
      const pos = [], cols = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        // keep the sea horizon open on the right-hand side
        const side = Math.cos(a) > 0.35 ? 0.15 : 1;
        const h = hmax * side * (0.35 + 0.65 * Math.abs(fbm1(a * 3.1 + seed * 5, 5))) + 20;
        const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
        pos.push(x, -20, z, x * 1.02, h, z * 1.02);
        cols.push(...col, col[0] * 1.15, col[1] * 1.15, col[2] * 1.15);
      }
      for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      g.add(m);
    }
    return g;
  }
}

// A few cached boat models per kind, reused (and re-posed) for moored boats.
const mooredCache = { sail: [], yacht: [], speed: [] };
function mooredTemplate(kind, r) {
  const list = mooredCache[kind];
  if (list.length < 4) {
    const seed = list.length * 977 + kind.length * 13;
    list.push(kind === 'sail' ? makeSailboat(seed) : kind === 'yacht' ? makeYacht(seed) : makeSpeedboat(seed));
  }
  const t = list[Math.floor(r() * list.length)];
  t.position.set(0, 0, 0); t.rotation.set(0, 0, 0); t.scale.setScalar(1);
  return t;
}

// Bake a model's meshes into the chunk's merged geometry.
function addObject(B, obj) {
  obj.updateMatrixWorld(true);
  obj.traverse((o) => { if (o.isMesh) B.add(o.geometry, o.material, o.matrixWorld); });
}

function interp(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
    return lerp(pts[i - 1][1], pts[i][1], t);
  }
  return pts[pts.length - 1][1];
}

let carGeo = null;
function roundedCarGeo() {
  if (!carGeo) {
    const body = roundedBox(1.8, 0.7, 4.3, 0.2, 2); body.translate(0, 0.35, 0);
    const cab = roundedBox(1.6, 0.6, 2.2, 0.22, 2); cab.translate(0, 0.95, -0.1);
    carGeo = mergeAll([body, cab]);
  }
  return carGeo;
}

export { hash1 };
