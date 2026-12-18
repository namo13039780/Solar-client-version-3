// Boat wakes. Every hull leaves a trail of points; each frame the trails are
// drawn as widening ribbons into a top-down float texture (foam, height,
// turbulence). The water shader displaces and shades with it, and the same
// formula runs on the CPU so wake ridges physically launch the jet ski.
import * as THREE from 'three';
import { clamp } from './util.js';

const MAX_QUADS = 7000;
const MAX_STAMPS = 400;

export class WakeSystem {
  constructor(renderer) {
    this.renderer = renderer;
    this.sizeX = 200; this.sizeZ = 400;
    this.resX = 800; this.resZ = 1600;
    this.rect = new THREE.Vector4(0, 0, this.sizeX, this.sizeZ);
    const type = renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.FloatType;
    this.rt = new THREE.WebGLRenderTarget(this.resX, this.resZ, {
      type, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });
    this.rt.texture.colorSpace = THREE.NoColorSpace;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.emitters = [];
    this.stamps = [];
    this.time = 0;

    // --- ribbons
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_QUADS * 6 * 3);
    this.dat = new Float32Array(MAX_QUADS * 6 * 4);
    this.dat2 = new Float32Array(MAX_QUADS * 6 * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aD', new THREE.BufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aE', new THREE.BufferAttribute(this.dat2, 4).setUsage(THREE.DynamicDrawUsage));
    this.ribbonGeo = g;
    const blend = {
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    };
    this.rectU = { value: this.rect };
    const ribbonMat = new THREE.ShaderMaterial({
      ...blend,
      uniforms: { uRect: this.rectU },
      vertexShader: /* glsl */`
        uniform vec4 uRect;
        attribute vec4 aD; // u, age, strength, halfWidth
        attribute vec4 aE; // along, beam, foam, maxAge
        varying vec4 vD; varying vec4 vE;
        void main(){
          vD = aD; vE = aE;
          vec2 uv = (position.xz - uRect.xy) / uRect.zw;
          gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vD; varying vec4 vE;
        void main(){
          float age = vD.y, str = vD.z, hw = vD.w;
          float d = abs(vD.x) * hw;
          float rw = 0.55 + age * 0.22;
          float rc = hw - rw * 0.7;
          float ridge = exp(-pow((d - rc) / rw, 2.0));
          float endFade = 1.0 - smoothstep(vE.w * 0.6, vE.w, age);
          float amp = str * exp(-age * 0.34) * smoothstep(0.0, 0.3, age) * endFade;
          float inner = smoothstep(rc, rc - rw * 2.5, d) * smoothstep(0.0, 1.5, d);
          float trans = inner * (0.5 + 0.5 * cos(vE.x * 0.75)) * 0.35;
          float h = amp * (ridge + trans);
          float coreW = vE.y * 0.32 + age * 0.32;
          float coreShape = exp(-pow(d / coreW, 2.0));
          float core = coreShape * exp(-age * 0.85) * vE.z * endFade;
          float rfoam = ridge * exp(-age * 0.9) * vE.z * 0.55 * endFade;
          float turb = (coreShape * exp(-age * 0.3) + ridge * 0.5 * exp(-age * 0.4) + inner * 0.12) * endFade;
          gl_FragColor = vec4(core + rfoam, h, turb, 1.0);
        }`,
    });
    this.ribbon = new THREE.Mesh(g, ribbonMat);
    this.ribbon.frustumCulled = false;
    this.scene.add(this.ribbon);

    // --- stamps: foam rings around fixed hazards, splash rings, foam blobs
    const sg = new THREE.InstancedBufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    this.sA = new Float32Array(MAX_STAMPS * 4);
    this.sB = new Float32Array(MAX_STAMPS * 4);
    sg.setAttribute('aA', new THREE.InstancedBufferAttribute(this.sA, 4).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('aB', new THREE.InstancedBufferAttribute(this.sB, 4).setUsage(THREE.DynamicDrawUsage));
    sg.instanceCount = 0;
    this.stampGeo = sg;
    this.timeU = { value: 0 };
    const stampMat = new THREE.ShaderMaterial({
      ...blend,
      uniforms: { uRect: this.rectU, uTime: this.timeU },
      vertexShader: /* glsl */`
        uniform vec4 uRect;
        attribute vec4 aA; // x, z, radius, type
        attribute vec4 aB; // age, strength, seed, extent
        varying vec2 vL; varying vec4 vA; varying vec4 vB;
        void main(){
          vA = aA; vB = aB;
          vL = position.xz * aB.w;
          vec2 w = aA.xy + vL;
          vec2 uv = (w - uRect.xy) / uRect.zw;
          gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime;
        varying vec2 vL; varying vec4 vA; varying vec4 vB;
        void main(){
          float d = length(vL);
          float r = vA.z;
          float age = vB.x, str = vB.y;
          vec4 o = vec4(0.0);
          if (vA.w < 0.5) {
            // standing foam collar around a fixed object
            float ang = atan(vL.y, vL.x);
            float wob = 0.35 * sin(ang * 5.0 + uTime * 1.7 + vB.z) + 0.25 * sin(ang * 9.0 - uTime * 2.3);
            float ring = exp(-pow((d - r - 0.15 - wob * 0.3) / (0.35 + r * 0.25), 2.0));
            float pulse = 0.75 + 0.25 * sin(uTime * 2.0 + vB.z);
            o = vec4(ring * str * pulse, ring * 0.05 * str, ring * 0.8, 1.0);
          } else if (vA.w < 1.5) {
            // expanding splash ring
            float rr = r + age * 5.5;
            float w = 0.6 + age * 0.9;
            float ring = exp(-pow((d - rr) / w, 2.0));
            float fade = exp(-age * 1.1) * str;
            float blob = exp(-pow(d / (r * 1.2 + age * 2.0), 2.0)) * exp(-age * 0.7) * str;
            o = vec4(ring * fade + blob * 1.2, ring * fade * 0.55, ring * fade + blob, 1.0);
          } else {
            float blob = exp(-pow(d / r, 2.0)) * str * exp(-age * 0.45);
            o = vec4(blob, 0.0, blob, 1.0);
          }
          gl_FragColor = o;
        }`,
    });
    this.stampMesh = new THREE.Mesh(sg, stampMat);
    this.stampMesh.frustumCulled = false;
    this.scene.add(this.stampMesh);
  }

  addEmitter({ beam = 1.2, strength = 0.4, foam = 1, maxAge = 9, spacing = 1.2 } = {}) {
    const e = { beam, strength, foam, maxAge, spacing, pts: [], x: 0, z: 0, speed: 0, inWater: true, active: true, minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    this.emitters.push(e);
    return e;
  }
  removeEmitter(e) {
    e.active = false;
  }
  clear() {
    this.emitters.length = 0;
    this.stamps.length = 0;
  }

  // Short-lived stamps (splashes) are aged here; fixed collars are re-added
  // every frame by the hazard system.
  splash(x, z, r = 1.5, strength = 1, type = 1) {
    this.stamps.push({ x, z, r, type, age: 0, str: strength, seed: Math.random() * 6, life: type === 1 ? 3.5 : 5 });
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      const pts = e.pts;
      // drop expired points
      while (pts.length && t - pts[0].t > e.maxAge) pts.shift();
      if (!e.active) { if (!pts.length) this.emitters.splice(i, 1); continue; }
      const last = pts[pts.length - 1];
      if (!e.inWater) { if (last) last.end = true; continue; }
      if (!last || last.end || Math.hypot(e.x - last.x, e.z - last.z) > e.spacing || t - last.t > 0.25) {
        pts.push({ x: e.x, z: e.z, t, sp: e.speed, end: false, along: last && !last.end ? last.along + Math.hypot(e.x - last.x, e.z - last.z) : 0 });
      }
    }
    // bounding boxes for CPU height queries
    for (const e of this.emitters) {
      e.minX = 1e9; e.maxX = -1e9; e.minZ = 1e9; e.maxZ = -1e9;
      for (const p of e.pts) {
        const hw = this.halfWidth(e, t - p.t, p.sp) + 2;
        if (p.x - hw < e.minX) e.minX = p.x - hw; if (p.x + hw > e.maxX) e.maxX = p.x + hw;
        if (p.z - hw < e.minZ) e.minZ = p.z - hw; if (p.z + hw > e.maxZ) e.maxZ = p.z + hw;
      }
    }
    for (let i = this.stamps.length - 1; i >= 0; i--) {
      const s = this.stamps[i];
      s.age += dt;
      if (s.age > s.life) this.stamps.splice(i, 1);
    }
  }

  halfWidth(e, age, sp) {
    return Math.min(e.beam * 0.5 + 0.3 * clamp(sp, 0, 30) * age, 26);
  }
  amp(e, age, sp) {
    return e.strength * clamp(sp / 14, 0.15, 1.25);
  }

  // Build ribbons, then draw everything into the wake texture.
  render(cx, cz, fixedStamps) {
    const texel = this.sizeX / this.resX;
    const rx = Math.round((cx - this.sizeX / 2) / texel) * texel;
    const rz = Math.round((cz - this.sizeZ * 0.72) / texel) * texel;
    this.rect.set(rx, rz, this.sizeX, this.sizeZ);
    const t = this.time;
    let q = 0;
    const P = this.pos, D = this.dat, E = this.dat2;
    const put = (k, x, z, u, age, str, hw, along, beam, foam, maxAge) => {
      P[k * 3] = x; P[k * 3 + 1] = 0; P[k * 3 + 2] = z;
      D[k * 4] = u; D[k * 4 + 1] = age; D[k * 4 + 2] = str; D[k * 4 + 3] = hw;
      E[k * 4] = along; E[k * 4 + 1] = beam; E[k * 4 + 2] = foam; E[k * 4 + 3] = maxAge;
    };
    const minX = rx - 30, maxX = rx + this.sizeX + 30, minZ = rz - 30, maxZ = rz + this.sizeZ + 30;
    for (const e of this.emitters) {
      const pts = e.pts;
      const n = pts.length;
      // live head point so the trail meets the hull
      const head = e.active && e.inWater && n ? { x: e.x, z: e.z, t, sp: e.speed, along: pts[n - 1].along + Math.hypot(e.x - pts[n - 1].x, e.z - pts[n - 1].z) } : null;
      const get = (i) => (i === n ? head : pts[i]);
      const cnt = head ? n + 1 : n;
      for (let i = 0; i < cnt - 1; i++) {
        const a = get(i), b = get(i + 1);
        if (a.end) continue;
        const ageA = t - a.t, ageB = t - b.t;
        const hwA = this.halfWidth(e, ageA, a.sp), hwB = this.halfWidth(e, ageB, b.sp);
        if (a.x < minX - hwA || a.x > maxX + hwA || a.z < minZ - hwA || a.z > maxZ + hwA) continue;
        if (q >= MAX_QUADS) continue;
        // perpendiculars from neighbour tangents
        const pa = i > 0 && !get(i - 1).end ? get(i - 1) : a;
        const nb = i + 2 < cnt ? get(i + 2) : b;
        let tax = b.x - pa.x, taz = b.z - pa.z, tbx = nb.x - a.x, tbz = nb.z - a.z;
        let la = Math.hypot(tax, taz) || 1, lb = Math.hypot(tbx, tbz) || 1;
        const nax = -taz / la, naz = tax / la, nbx = -tbz / lb, nbz = tbx / lb;
        const sA = this.amp(e, ageA, a.sp), sB = this.amp(e, ageB, b.sp);
        const fA = e.foam * clamp(a.sp / 10, 0.2, 1.3), fB = e.foam * clamp(b.sp / 10, 0.2, 1.3);
        const k = q * 6;
        const A0 = [a.x - nax * hwA, a.z - naz * hwA, -1, ageA, sA, hwA, a.along, fA];
        const A1 = [a.x + nax * hwA, a.z + naz * hwA, 1, ageA, sA, hwA, a.along, fA];
        const B0 = [b.x - nbx * hwB, b.z - nbz * hwB, -1, ageB, sB, hwB, b.along, fB];
        const B1 = [b.x + nbx * hwB, b.z + nbz * hwB, 1, ageB, sB, hwB, b.along, fB];
        const tri = [A0, A1, B1, A0, B1, B0];
        for (let j = 0; j < 6; j++) { const v = tri[j]; put(k + j, v[0], v[1], v[2], v[3], v[4], v[5], v[6], e.beam, v[7], e.maxAge); }
        q++;
      }
    }
    this.ribbonGeo.setDrawRange(0, q * 6);
    this.ribbonGeo.attributes.position.needsUpdate = true;
    this.ribbonGeo.attributes.aD.needsUpdate = true;
    this.ribbonGeo.attributes.aE.needsUpdate = true;

    let s = 0;
    const A = this.sA, B = this.sB;
    const addStamp = (x, z, r, type, age, str, seed) => {
      if (s >= MAX_STAMPS) return;
      if (x < minX || x > maxX || z < minZ || z > maxZ) return;
      const ext = type < 0.5 ? r + 2.5 : type < 1.5 ? r + age * 5.5 + 4 + age : r * 2.5;
      A[s * 4] = x; A[s * 4 + 1] = z; A[s * 4 + 2] = r; A[s * 4 + 3] = type;
      B[s * 4] = age; B[s * 4 + 1] = str; B[s * 4 + 2] = seed; B[s * 4 + 3] = ext;
      s++;
    };
    for (const st of this.stamps) addStamp(st.x, st.z, st.r, st.type, st.age, st.str, st.seed);
    if (fixedStamps) for (const f of fixedStamps) addStamp(f.x, f.z, f.r, 0, 0, f.str ?? 1, f.seed ?? 0);
    this.stampGeo.instanceCount = s;
    this.stampGeo.attributes.aA.needsUpdate = true;
    this.stampGeo.attributes.aB.needsUpdate = true;
    this.timeU.value = this.time;

    const r = this.renderer;
    const prev = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    r.setClearColor(prevClear, prevAlpha);
  }

  // CPU twin of the ribbon shader's height term, for physics.
  heightAt(x, z, exclude) {
    const t = this.time;
    let best = 0;
    for (const e of this.emitters) {
      if (e === exclude || e.pts.length < 2) continue;
      if (x < e.minX || x > e.maxX || z < e.minZ || z > e.maxZ) continue;
      const pts = e.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (a.end) continue;
        const sx = b.x - a.x, sz = b.z - a.z;
        const l2 = sx * sx + sz * sz;
        if (l2 < 1e-6) continue;
        const u = ((x - a.x) * sx + (z - a.z) * sz) / l2;
        if (u < 0 || u > 1) continue;
        const l = Math.sqrt(l2);
        const d = Math.abs((x - a.x) * sz - (z - a.z) * sx) / l;
        const age = t - (a.t + (b.t - a.t) * u);
        const sp = a.sp + (b.sp - a.sp) * u;
        const hw = this.halfWidth(e, age, sp);
        if (d > hw + 2) continue;
        const rw = 0.55 + age * 0.22;
        const rc = hw - rw * 0.7;
        const ridge = Math.exp(-(((d - rc) / rw) ** 2));
        const endFade = 1 - clamp((age - e.maxAge * 0.6) / (e.maxAge * 0.4), 0, 1);
        const a0 = clamp(age / 0.3, 0, 1);
        const amp = this.amp(e, age, sp) * Math.exp(-age * 0.34) * a0 * a0 * (3 - 2 * a0) * endFade;
        const h = amp * ridge;
        if (h > best) best = h;
      }
    }
    return best;
  }
}
