// Sky, sun, atmosphere and image-based lighting.
import * as THREE from 'three';

// Late-afternoon sun, ahead and to the right of the route.
export const SUN_DIR = new THREE.Vector3(0.7, 0.43, -0.57).normalize();
export const SUN_COLOR = new THREE.Color(1.0, 0.9, 0.78);
// Display-space haze colours (fog runs after tone mapping in three.js).
export const FOG_COLOR = [0.7, 0.78, 0.85];
export const FOG_SUN = [0.98, 0.86, 0.68];
export const FOG_DENSITY = 0.00048;

const v3 = (v) => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`;
const c3 = (c) => `vec3(${c.map((x) => x.toFixed(4)).join(',')})`;

// Replace three.js fog with height-attenuated aerial perspective that warms
// toward the sun. Every built-in material picks this up.
export function patchFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG
 varying vec3 vFogWorld;
#endif`;
  C.fog_vertex = `#ifdef USE_FOG
 vFogWorld = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor;
 varying vec3 vFogWorld;
 #ifdef FOG_EXP2
  uniform float fogDensity;
 #else
  uniform float fogNear; uniform float fogFar;
 #endif
 vec3 aerial(vec3 col, vec3 rel) {
  float d = length(rel);
  vec3 dir = rel / max(d, 1e-3);
  float hh = max(abs(dir.y) * d, 1e-3) / 140.0;
  float fall = (1.0 - exp(-hh)) / hh;
  #ifdef FOG_EXP2
   float od = fogDensity * d * fall;
  #else
   float od = smoothstep(fogNear, fogFar, d) * 3.0;
  #endif
  float f = 1.0 - exp(-od * od * 0.6 - od * 0.55);
  float s = pow(max(dot(dir, ${v3(SUN_DIR)}), 0.0), 7.0);
  vec3 fc = mix(fogColor, ${c3(FOG_SUN)}, s * 0.75);
  return mix(col, fc, f);
 }
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
 gl_FragColor.rgb = aerial(gl_FragColor.rgb, vFogWorld);
#endif`;
}

// Shared GLSL: analytic sky with drifting cumulus. Used by the dome and the
// environment probe so reflections match what you see.
export const SKY_GLSL = /* glsl */`
uniform float uCloudTime;
float sh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(sh(i),sh(i+vec2(1,0)),u.x), mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),u.x), u.y); }
float sfbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<6;i++){ s+=sn(p)*a; p=p*2.03+vec2(1.7,9.2); a*=0.5;} return s; }
vec3 skyColor(vec3 dir, out float cloudMask) {
  vec3 sun = ${v3(SUN_DIR)};
  float y = dir.y;
  float h = max(y, 0.0);
  vec3 zenith = vec3(0.09, 0.26, 0.66);
  vec3 horizon = vec3(0.58, 0.7, 0.84);
  vec3 col = mix(horizon, zenith, pow(h, 0.5));
  float cs = max(dot(dir, sun), 0.0);
  col += vec3(1.0, 0.78, 0.5) * (pow(cs, 6.0) * 0.45 + pow(cs, 60.0) * 0.9);
  col = mix(col, horizon * vec3(1.0, 0.98, 0.96), exp(-h * 18.0) * 0.6);
  // clouds on a slab 1.6 km up
  cloudMask = 0.0;
  if (y > 0.01) {
    vec2 p = dir.xz / y * 1.6 + vec2(uCloudTime * 0.004, uCloudTime * 0.0015);
    float n = sfbm(p * 0.9);
    float cov = smoothstep(0.54, 0.8, n);
    float detail = sfbm(p * 3.1 + 4.0);
    cov *= smoothstep(0.25, 0.6, detail + 0.2);
    float fade = smoothstep(0.02, 0.18, y);
    cov *= fade;
    float lit = clamp(0.55 + (n - 0.6) * 1.6 + pow(cs, 4.0) * 0.5, 0.0, 1.3);
    vec3 cc = mix(vec3(0.55, 0.6, 0.68), vec3(1.25, 1.18, 1.08), lit);
    col = mix(col, cc, cov * 0.92);
    cloudMask = cov;
  }
  // sun disc
  col += vec3(30.0, 26.0, 20.0) * smoothstep(0.99955, 0.9997, cs) * (1.0 - cloudMask);
  if (y < 0.0) col = mix(col, horizon * 0.85, smoothstep(0.0, -0.2, y));
  return col * 1.25;
}
`;

export function makeSky() {
  const uniforms = {
    uCloudTime: { value: 0 },
    fogColor: { value: new THREE.Color().setRGB(...FOG_COLOR, THREE.LinearSRGBColorSpace) },
    uHaze: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){
        vDir = (modelMatrix * vec4(position, 0.0)).xyz;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 fogColor;
      uniform float uHaze;
      ${SKY_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float cm;
        vec3 c = skyColor(d, cm);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // melt into the same haze geometry fades to at the horizon
        float s = pow(max(dot(d, ${v3(SUN_DIR)}), 0.0), 7.0);
        vec3 fc = mix(fogColor, ${c3(FOG_SUN)}, s * 0.75);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, exp(-max(abs(d.y), 0.0) * 22.0) * 0.85 * uHaze);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// Environment map for PBR reflections, rendered once from the analytic sky.
export function makeEnvironment(renderer) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCloudTime: { value: 0 } },
    side: THREE.BackSide,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} `,
    fragmentShader: `varying vec3 vDir; ${SKY_GLSL}
      void main(){ vec3 d = normalize(vDir); float cm; vec3 c = skyColor(d, cm);
        // below the horizon the world is mostly sea and land: darker, bluish
        if (d.y < 0.0) c = mix(c, vec3(0.06, 0.12, 0.16), smoothstep(0.0, -0.25, d.y));
        gl_FragColor = vec4(c * 0.9, 1.0); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0, 0.1, 500);
  pm.dispose();
  return rt.texture;
}

export function makeLights(scene) {
  const sun = new THREE.DirectionalLight(SUN_COLOR, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd4ea, 0x2f4a52, 0.55);
  scene.add(hemi);
  return { sun, hemi };
}

// Keep the shadow frustum centred on the player, snapped to whole texels so
// shadow edges never crawl as you move.
const tmp = new THREE.Vector3();
export function updateSun(sun, focus) {
  const cam = sun.shadow.camera;
  const texel = (cam.right - cam.left) / sun.shadow.mapSize.x;
  // light-space basis
  const z = SUN_DIR.clone();
  const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
  const y = z.clone().cross(x);
  const fx = Math.round(focus.dot(x) / texel) * texel;
  const fy = Math.round(focus.dot(y) / texel) * texel;
  const fz = focus.dot(z);
  tmp.set(0, 0, 0).addScaledVector(x, fx).addScaledVector(y, fy).addScaledVector(z, fz);
  sun.target.position.copy(tmp);
  sun.position.copy(tmp).addScaledVector(SUN_DIR, 200);
  sun.target.updateMatrixWorld();
}
