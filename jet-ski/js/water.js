// The sea: Gerstner swell + wake texture displacement, planar reflections,
// depth-tinted body colour, subsurface glow, sun glitter, foam and bridge
// shadows. The inner grid is snapped to its own vertex spacing so the surface
// never swims or shimmers as it follows you.
import * as THREE from 'three';
import { WAVES } from './util.js';
import { SUN_DIR, FOG_COLOR, FOG_DENSITY } from './sky.js';
import { waterNormalTexture, foamTexture } from './textures.js';

const NW = WAVES.length;
const v3 = (v) => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`;

const vert = /* glsl */`
uniform vec4 uW[${NW}];
uniform float uWP[${NW}];
uniform float uWQ[${NW}];
uniform float uDisp;
uniform vec2 uOrigin;
uniform sampler2D uWake;
uniform vec4 uWakeRect;
uniform vec4 uInner; // centre x, centre z, half x, half z
uniform mat4 uReflMat;
varying vec3 vWorld;
varying vec2 vP;
varying vec4 vRefl;
varying float vCrest;
varying vec3 vFogWorld;
varying float vDispFade;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;
  vec2 q = abs(p - uInner.xy) / uInner.zw;
  float fade = uDisp * (1.0 - smoothstep(0.7, 0.98, max(q.x, q.y)));
  vDispFade = fade;
  vec3 disp = vec3(0.0);
  float crest = 0.0;
  vec2 pr = p - uOrigin;
  for (int i = 0; i < ${NW}; i++) {
    float ph = uW[i].z * dot(uW[i].xy, pr) + uWP[i];
    float s = sin(ph), c = cos(ph);
    disp.xz += uWQ[i] * uW[i].w * uW[i].xy * c;
    disp.y += uW[i].w * s;
    crest += uWQ[i] * uW[i].w * uW[i].z * s;
  }
  vec2 wuv = (p - uWakeRect.xy) / uWakeRect.zw;
  vec2 we = smoothstep(vec2(0.0), vec2(0.06), wuv) * smoothstep(vec2(1.0), vec2(0.94), wuv);
  float wake = texture2D(uWake, wuv).g * we.x * we.y;
  disp.y += wake;
  wp.xyz += disp * fade;
  vCrest = crest * fade;
  vWorld = wp.xyz;
  vP = p;
  vRefl = uReflMat * vec4(p.x, 0.0, p.y, 1.0);
  vFogWorld = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const frag = /* glsl */`
uniform vec4 uW[${NW}];
uniform float uWP[${NW}];
uniform float uWQ[${NW}];
uniform vec2 uOrigin;
uniform float uTime;
uniform sampler2D uNormal;
uniform sampler2D uFoam;
uniform sampler2D uWake;
uniform vec4 uWakeRect;
uniform sampler2D uRefl;
uniform float uReflOn;
uniform sampler2D uBank;
uniform vec2 uBankZ; // z at texel 0, metres per texture width
uniform vec4 uBridge[2];
uniform float uSea;
uniform vec3 uSunCol;
varying vec3 vWorld;
varying vec2 vP;
varying vec4 vRefl;
varying float vCrest;
varying float vDispFade;
#include <fog_pars_fragment>

float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453);
  float b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5453);
  float c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5453);
  float d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5453);
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y); }

void main(){
  vec3 L = ${v3(SUN_DIR)};
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 pr = vP - uOrigin;

  // --- analytic swell normal
  vec3 n = vec3(0.0, 1.0, 0.0);
  float nf = 1.0 / (1.0 + dist * 0.004);
  for (int i = 0; i < ${NW}; i++) {
    float ph = uW[i].z * dot(uW[i].xy, pr) + uWP[i];
    float wa = uW[i].z * uW[i].w;
    float c = cos(ph);
    n.x -= uW[i].x * wa * c;
    n.z -= uW[i].y * wa * c;
    n.y -= uWQ[i] * wa * sin(ph);
  }
  n.xz *= mix(0.4, 1.0, nf);

  // --- wake texture: height gradient, foam, turbulence
  vec2 wuv = (vP - uWakeRect.xy) / uWakeRect.zw;
  vec2 we2 = smoothstep(vec2(0.0), vec2(0.06), wuv) * smoothstep(vec2(1.0), vec2(0.94), wuv);
  float wedge = we2.x * we2.y;
  vec2 tx = vec2(1.0 / 800.0, 0.0), tz = vec2(0.0, 1.0 / 1600.0);
  vec4 wk = texture2D(uWake, wuv) * wedge;
  float hx = (texture2D(uWake, wuv + tx).g - texture2D(uWake, wuv - tx).g) * wedge;
  float hz = (texture2D(uWake, wuv + tz).g - texture2D(uWake, wuv - tz).g) * wedge;
  float tm = uWakeRect.z / 800.0;
  n.x -= hx / (2.0 * tm) * 0.9;
  n.z -= hz / (2.0 * tm) * 0.9;

  // --- detail ripples (fade with pixel footprint to avoid sparkle aliasing)
  float fw = length(fwidth(vP));
  float ds = clamp(1.0 - fw * 0.35, 0.0, 1.0);
  vec2 uv1 = pr / 16.0 + vec2(uTime * 0.012, uTime * 0.021);
  vec2 uv2 = pr / 6.4 + vec2(-uTime * 0.031, uTime * 0.017);
  vec2 uv3 = pr / 64.0 + vec2(uTime * 0.004, -uTime * 0.006);
  vec3 d1 = texture2D(uNormal, uv1).xyz * 2.0 - 1.0;
  vec3 d2 = texture2D(uNormal, uv2).xyz * 2.0 - 1.0;
  vec3 d3 = texture2D(uNormal, uv3).xyz * 2.0 - 1.0;
  float rough = 0.5 + uSea * 0.45 + wk.b * 0.9;
  vec2 det = (d1.xy * 0.6 + d2.xy * 0.45 * ds) * rough * ds + d3.xy * 0.45;
  n.xz += det * 0.6;
  n = normalize(n);

  // --- bridge shadows (analytic: cast the sun ray up to the deck)
  float shadow = 1.0;
  for (int i = 0; i < 2; i++) {
    vec4 b = uBridge[i];
    if (b.w > 0.5) {
      float t = (b.z - vWorld.y) / L.y;
      float hz2 = vWorld.z + L.z * t;
      float hx2 = vWorld.x + L.x * t;
      float inside = 1.0 - smoothstep(b.y - 1.5, b.y + 1.5, abs(hz2 - b.x));
      shadow *= 1.0 - inside * 0.72;
    }
  }

  // --- shoreline from the bank strip
  float bt = (uBankZ.x - vP.y) / uBankZ.y;
  vec4 bank = texture2D(uBank, vec2(bt, 0.5));
  float dl = vP.x - bank.r, dr = bank.g - vP.x;
  float shallow = exp(-max(dl, 0.0) / 22.0) * bank.b + exp(-max(dr, 0.0) / 22.0) * bank.a;
  float nearWall = exp(-max(min(dl, dr), 0.0) / 2.5);
  float shoreFoam = (exp(-max(dl, 0.0) / 3.0) * (0.4 + bank.b) + exp(-max(dr, 0.0) / 3.0) * (0.4 + bank.a));
  shoreFoam *= 0.6 + 0.4 * sin(min(dl, dr) * 1.3 - uTime * 1.6);

  // --- fresnel + reflection
  float NdV = max(dot(n, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec2 ruv = vRefl.xy / vRefl.w + n.xz * (0.07 / (1.0 + dist * 0.006));
  ruv = clamp(ruv, vec2(0.002), vec2(0.998));
  vec3 refl = texture2D(uRefl, ruv).rgb;
  // fallback sky tint if reflections are off
  vec3 skyR = mix(vec3(0.72, 0.8, 0.88), vec3(0.22, 0.42, 0.75), clamp(reflect(-V, n).y * 2.5, 0.0, 1.0)) * 1.2;
  refl = mix(skyR, refl, uReflOn);
  refl *= mix(1.0, 0.55, 1.0 - shadow);

  // --- water body: depth tint, patches, aerated wake water
  float patchN = vn(vP * 0.012) * 0.6 + vn(vP * 0.05) * 0.4;
  vec3 deep = mix(vec3(0.004, 0.03, 0.05), vec3(0.006, 0.05, 0.065), patchN);
  vec3 shal = vec3(0.04, 0.24, 0.24);
  vec3 body = mix(deep, shal, clamp(shallow, 0.0, 1.0));
  body = mix(body, vec3(0.1, 0.32, 0.3), clamp(wk.b * 0.6, 0.0, 0.7));
  float sunUp = max(dot(n, L), 0.0);
  vec3 amb = vec3(0.55, 0.68, 0.82);
  vec3 bodyLit = body * (amb + uSunCol * sunUp * 0.6 * shadow);
  // subsurface glow through wave crests facing the light
  float sss = pow(max(dot(V, -L + n * 0.6), 0.0), 3.0) * clamp(vCrest * 2.5 + 0.25, 0.0, 1.0);
  bodyLit += vec3(0.03, 0.16, 0.14) * sss * shadow * 1.4;

  vec3 col = mix(bodyLit, refl, F);

  // --- sun glitter (two lobes, widened with distance to stay stable)
  vec3 H = normalize(L + V);
  float ndh = max(dot(n, H), 0.0);
  float e1 = mix(1800.0, 300.0, clamp(fw * 0.25, 0.0, 1.0));
  float spec = pow(ndh, e1) * 60.0 + pow(ndh, 140.0) * 1.2;
  col += uSunCol * spec * F * 6.0 * shadow * (1.0 - wk.r * 0.8);

  // --- foam
  vec2 fuv = pr / 8.0 + vec2(uTime * 0.01, 0.0);
  float ft = texture2D(uFoam, fuv).r * 0.6 + texture2D(uFoam, pr / 2.0 - vec2(0.0, uTime * 0.02)).g * 0.45;
  float crestFoam = smoothstep(0.32, 0.62, vCrest) * (0.4 + uSea);
  float amt = clamp(wk.r + crestFoam + shoreFoam * 0.6 + nearWall * 0.15, 0.0, 1.6);
  float foam = smoothstep(1.0 - amt * 0.8, 1.35 - amt * 0.8, ft) * smoothstep(0.02, 0.25, amt);
  foam = max(foam, smoothstep(1.1, 1.6, amt) * 0.8);
  vec3 foamCol = vec3(0.86, 0.9, 0.92) * (amb * 0.9 + uSunCol * (0.35 + 0.65 * sunUp) * shadow);
  col = mix(col, foamCol, clamp(foam, 0.0, 1.0) * 0.95);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Water {
  constructor(renderer, scene, wakes, bankFn) {
    this.renderer = renderer;
    this.wakes = wakes;
    this.bankFn = bankFn;
    this.spacing = 0.75;
    this.halfX = 96; this.halfZ = 165;
    const segX = Math.round((this.halfX * 2) / this.spacing), segZ = Math.round((this.halfZ * 2) / this.spacing);
    const inner = new THREE.PlaneGeometry(this.halfX * 2, this.halfZ * 2, segX, segZ);
    inner.rotateX(-Math.PI / 2);

    // bank strip texture
    this.bankN = 512; this.bankStep = 6;
    this.bankData = new Float32Array(this.bankN * 4);
    this.bankTex = new THREE.DataTexture(this.bankData, this.bankN, 1, THREE.RGBAFormat, THREE.FloatType);
    this.bankTex.minFilter = this.bankTex.magFilter = THREE.LinearFilter;
    this.bankTex.needsUpdate = true;
    this.bankZ0 = null;

    const dpr = Math.min(renderer.getPixelRatio(), 1.5);
    this.reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 0 });
    this.reflScale = 0.5;

    this.uniforms = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
      uW: { value: WAVES.map(() => new THREE.Vector4()) },
      uWP: { value: WAVES.map(() => 0) },
      uWQ: { value: WAVES.map((w) => w.q) },
      uDisp: { value: 1 },
      uOrigin: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uNormal: { value: waterNormalTexture() },
      uFoam: { value: foamTexture() },
      uWake: { value: wakes.rt.texture },
      uWakeRect: { value: wakes.rect },
      uInner: { value: new THREE.Vector4(0, 0, this.halfX, this.halfZ) },
      uReflMat: { value: new THREE.Matrix4() },
      uRefl: { value: this.reflRT.texture },
      uReflOn: { value: 1 },
      uBank: { value: this.bankTex },
      uBankZ: { value: new THREE.Vector2(0, this.bankN * this.bankStep) },
      uBridge: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uSea: { value: 0 },
      uSunCol: { value: new THREE.Color(1.0, 0.9, 0.78).multiplyScalar(3.0) },
    });
    this.uniforms.fogColor.value.setRGB(...FOG_COLOR, THREE.LinearSRGBColorSpace);
    this.uniforms.fogDensity.value = FOG_DENSITY;

    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, fog: true, extensions: { derivatives: true } });
    const outerUniforms = { ...this.uniforms, uDisp: { value: 0 } };
    this.outerMat = new THREE.ShaderMaterial({ uniforms: outerUniforms, vertexShader: vert, fragmentShader: frag, fog: true });

    this.inner = new THREE.Mesh(inner, this.mat);
    this.inner.frustumCulled = false;
    this.inner.receiveShadow = false;
    scene.add(this.inner);
    // four big skirts out to the horizon
    this.outer = new THREE.Group();
    const big = 7000;
    const mk = (w, d, x, z) => {
      const g = new THREE.PlaneGeometry(w, d, 8, 8); g.rotateX(-Math.PI / 2); g.translate(x, 0, z);
      const m = new THREE.Mesh(g, this.outerMat); m.frustumCulled = false; this.outer.add(m);
    };
    const hx = this.halfX, hz = this.halfZ;
    mk(big * 2, big, 0, -hz - big / 2);
    mk(big * 2, big, 0, hz + big / 2);
    mk(big, hz * 2, -hx - big / 2, 0);
    mk(big, hz * 2, hx + big / 2, 0);
    scene.add(this.outer);

    // reflection camera (mirrored about y = 0)
    this.vcam = new THREE.PerspectiveCamera();
    this._v = { pos: new THREE.Vector3(), look: new THREE.Vector3(), tgt: new THREE.Vector3(), rot: new THREE.Matrix4(), q: new THREE.Vector4(), plane: new THREE.Plane(), clip: new THREE.Vector4(), n: new THREE.Vector3(0, 1, 0) };
  }

  setSize(w, h) {
    this.reflRT.setSize(Math.max(64, Math.floor(w * this.reflScale)), Math.max(64, Math.floor(h * this.reflScale)));
  }

  updateBank(pz) {
    const step = this.bankStep;
    const z0 = Math.round((pz + 300) / step) * step;
    if (z0 === this.bankZ0) return;
    this.bankZ0 = z0;
    for (let i = 0; i < this.bankN; i++) {
      const b = this.bankFn(z0 - i * step);
      this.bankData[i * 4] = b.l; this.bankData[i * 4 + 1] = b.r; this.bankData[i * 4 + 2] = b.sl; this.bankData[i * 4 + 3] = b.sr;
    }
    this.bankTex.needsUpdate = true;
    // texel centre mapping: coordinate (z0 - z)/len maps i -> (i + .5)/N
    this.uniforms.uBankZ.value.set(z0 + step * 0.5, this.bankN * step);
  }

  update(t, focus, originZ, dirs, phases, sea, bridges) {
    const u = this.uniforms;
    u.uTime.value = t % 10000;
    u.uOrigin.value.set(0, originZ);
    for (let i = 0; i < NW; i++) { u.uW.value[i].copy(dirs[i]); u.uWP.value[i] = phases[i]; }
    u.uSea.value = sea;
    const s = this.spacing;
    const cx = Math.round(focus.x / s) * s;
    const cz = Math.round((focus.z - 95) / s) * s;
    this.inner.position.set(cx, 0, cz);
    this.outer.position.set(cx, 0, cz);
    u.uInner.value.set(cx, cz, this.halfX, this.halfZ);
    this.updateBank(focus.z);
    for (let i = 0; i < 2; i++) {
      const b = bridges[i];
      if (b) u.uBridge.value[i].set(b.z, b.halfDepth, b.deckY, 1); else u.uBridge.value[i].set(0, 0, 0, 0);
    }
  }

  // Render the mirrored scene for reflections.
  renderReflection(scene, camera, hide) {
    const r = this.renderer;
    const { pos, look, tgt, rot, q, plane, clip, n } = this._v;
    const vc = this.vcam;
    pos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(pos);
    // mirror position and target
    vc.position.set(pos.x, -pos.y, pos.z);
    tgt.set(look.x, -look.y, look.z);
    vc.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
    vc.lookAt(tgt);
    vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    const tm = this.uniforms.uReflMat.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(vc.projectionMatrix);
    tm.multiply(vc.matrixWorldInverse);
    // oblique near plane: clip everything below the water
    plane.setFromNormalAndCoplanarPoint(n, new THREE.Vector3(0, -0.05, 0));
    plane.applyMatrix4(vc.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = vc.projectionMatrix;
    q.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0;
    q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    clip.multiplyScalar(2.0 / clip.dot(q));
    pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1.0; pm.elements[14] = clip.w;

    this.inner.visible = false; this.outer.visible = false;
    for (const h of hide) h.visible = false;
    const prev = r.getRenderTarget();
    const sa = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.reflRT);
    r.clear();
    r.render(scene, vc);
    r.setRenderTarget(prev);
    r.shadowMap.autoUpdate = sa;
    this.inner.visible = true; this.outer.visible = true;
    for (const h of hide) h.visible = true;
  }
}
