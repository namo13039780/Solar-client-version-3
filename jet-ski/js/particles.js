// Spray, mist and sparkles: a CPU-simulated pool drawn as soft point sprites.
// Droplets glow when the sun is behind them, like real spray at golden hour.
import * as THREE from 'three';
import { SUN_DIR } from './sky.js';

const MAX = 6000;

export class Particles {
  constructor(scene) {
    this.n = 0;
    this.p = new Float32Array(MAX * 3);
    this.v = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.max = new Float32Array(MAX);
    this.s0 = new Float32Array(MAX);
    this.s1 = new Float32Array(MAX);
    this.a0 = new Float32Array(MAX);
    this.type = new Uint8Array(MAX);
    this.drag = new Float32Array(MAX);
    this.seed = new Float32Array(MAX);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.datAttr = new THREE.BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aD', this.datAttr);
    g.setDrawRange(0, 0);
    this.scaleU = { value: 800 };
    const s = SUN_DIR;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uScale: this.scaleU },
      vertexShader: /* glsl */`
        uniform float uScale;
        attribute vec4 aD; // size, alpha, type, age01
        varying vec4 vD; varying float vLit; varying float vNear;
        void main(){
          vD = aD;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aD.x * uScale / max(-mv.z, 0.5), 1.0, 160.0);
          vNear = smoothstep(1.5, 5.0, -mv.z);
          vec3 vdir = normalize(position - cameraPosition);
          float fwd = max(dot(vdir, vec3(${s.x.toFixed(3)}, ${s.y.toFixed(3)}, ${s.z.toFixed(3)})), 0.0);
          vLit = 0.62 + pow(fwd, 4.0) * 0.9;
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vD; varying float vLit; varying float vNear;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float t = floor(vD.z);
          float seed = fract(vD.z) + 0.1;
          vec4 o;
          if (t < 0.5) {        // a cluster of small droplets, not a soft ball
            float a = 0.0;
            for (int k = 0; k < 7; k++) {
              float fk = float(k);
              vec2 off = vec2(fract(sin(seed * 91.3 + fk * 17.1) * 4375.5), fract(sin(seed * 47.7 + fk * 31.7) * 2342.1)) - 0.5;
              float rr = 0.07 + 0.08 * fract(seed * 13.1 + fk * 0.37);
              a += smoothstep(rr, rr * 0.25, length(c - off * 0.7));
            }
            a = min(a, 1.0) * 0.9 + smoothstep(1.0, 0.0, r) * 0.12;
            a *= vD.y;
            vec3 col = vec3(0.86, 0.92, 0.95) * vLit;
            o = vec4(col * a, a);
          } else if (t < 1.5) { // mist
            float a = (1.0 - r) * (1.0 - r) * vD.y * 0.55;
            vec3 col = vec3(0.85, 0.9, 0.94) * vLit;
            o = vec4(col * a, a);
          } else {              // gold / cyan sparkle (additive)
            float a = smoothstep(1.0, 0.0, r);
            a = a * a * vD.y;
            vec3 col = t < 2.5 ? vec3(1.6, 1.1, 0.4) : vec3(0.4, 1.3, 1.8);
            o = vec4(col * a, 0.0);
          }
          gl_FragColor = o * vNear;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  setViewport(h, fov) { this.scaleU.value = h / (2 * Math.tan((fov * Math.PI) / 360)); }

  emit(x, y, z, vx, vy, vz, size, life, type = 0, grow = 1.6, alpha = 0.8, drag = 0.6) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.seed[i] = Math.random();
    this.life[i] = 0; this.max[i] = life; this.s0[i] = size; this.s1[i] = size * grow; this.a0[i] = alpha; this.type[i] = type; this.drag[i] = drag;
  }

  clear() { this.n = 0; }

  update(dt) {
    const P = this.p, Vv = this.v;
    const out = this.posAttr.array, D = this.datAttr.array;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      this.life[i] += dt;
      const t = this.life[i] / this.max[i];
      if (t >= 1 || (P[i * 3 + 1] < -0.4 && this.type[i] === 0)) continue;
      const ty = this.type[i];
      const g = ty === 0 ? 9.8 : ty === 1 ? 0.6 : -0.4;
      const dr = Math.exp(-this.drag[i] * dt);
      Vv[i * 3] *= dr; Vv[i * 3 + 2] *= dr; Vv[i * 3 + 1] = Vv[i * 3 + 1] * dr - g * dt;
      P[i * 3] += Vv[i * 3] * dt; P[i * 3 + 1] += Vv[i * 3 + 1] * dt; P[i * 3 + 2] += Vv[i * 3 + 2] * dt;
      // compact live particles to the front
      if (w !== i) {
        P[w * 3] = P[i * 3]; P[w * 3 + 1] = P[i * 3 + 1]; P[w * 3 + 2] = P[i * 3 + 2];
        Vv[w * 3] = Vv[i * 3]; Vv[w * 3 + 1] = Vv[i * 3 + 1]; Vv[w * 3 + 2] = Vv[i * 3 + 2];
        this.life[w] = this.life[i]; this.max[w] = this.max[i]; this.s0[w] = this.s0[i]; this.s1[w] = this.s1[i]; this.a0[w] = this.a0[i]; this.type[w] = ty; this.drag[w] = this.drag[i]; this.seed[w] = this.seed[i];
      }
      out[w * 3] = P[w * 3]; out[w * 3 + 1] = P[w * 3 + 1]; out[w * 3 + 2] = P[w * 3 + 2];
      const fadeIn = Math.min(1, t * 8);
      D[w * 4] = this.s0[w] + (this.s1[w] - this.s0[w]) * t;
      D[w * 4 + 1] = this.a0[w] * (1 - t) * (1 - t * 0.3) * fadeIn;
      D[w * 4 + 2] = ty + this.seed[w] * 0.89;
      D[w * 4 + 3] = t;
      w++;
    }
    this.n = w;
    this.points.geometry.setDrawRange(0, w);
    this.posAttr.needsUpdate = true;
    this.datAttr.needsUpdate = true;
    this.posAttr.updateRanges = [{ start: 0, count: w * 3 }];
    this.datAttr.updateRanges = [{ start: 0, count: w * 4 }];
  }
}
