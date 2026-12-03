// Cel-shading helpers: 3-step toon ramp + inverted-hull outlines for the clean-lineart look.
import * as THREE from 'three';

let ramp: THREE.DataTexture | null = null;
export function toonRamp(): THREE.DataTexture {
  if (ramp) return ramp;
  // Two crisp tones (shadow / lit) — the flat look of TV cartoons and anime cels.
  const data = new Uint8Array([178, 178, 178, 255, 255, 255, 255, 255]);
  ramp = new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

const matCache = new Map<string, THREE.MeshToonMaterial>();
export function toon(color: string | number, opts: { emissive?: string; emissiveIntensity?: number; transparent?: boolean; opacity?: number } = {}): THREE.MeshToonMaterial {
  const key = `${color}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? 0}|${opts.opacity ?? 1}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color: new THREE.Color(color as THREE.ColorRepresentation),
      gradientMap: toonRamp(),
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: opts.transparent ?? (opts.opacity !== undefined && opts.opacity < 1),
      opacity: opts.opacity ?? 1,
    });
    matCache.set(key, m);
  }
  return m;
}

const outlineMats = new Map<string, THREE.ShaderMaterial>();
export function outlineMaterial(thickness = 0.012, color = '#1a1020'): THREE.ShaderMaterial {
  const key = `${thickness}|${color}`;
  let m = outlineMats.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: { thickness: { value: thickness }, color: { value: new THREE.Color(color) } },
      vertexShader: `
        uniform float thickness;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec3 wn = normalize(mat3(modelMatrix) * normal);
          wp.xyz += wn * thickness;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }`,
      side: THREE.BackSide,
    });
    outlineMats.set(key, m);
  }
  return m;
}

/** Mesh with toon material and matching outline hull. */
export function inked(geo: THREE.BufferGeometry, color: string, opts: { outline?: number; emissive?: string; emissiveIntensity?: number; opacity?: number; noShadow?: boolean } = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, toon(color, opts));
  mesh.castShadow = !opts.noShadow;
  if (opts.outline !== 0) {
    const o = new THREE.Mesh(geo, outlineMaterial(opts.outline ?? 0.016));
    o.name = 'outline';
    o.raycast = () => {};
    mesh.add(o);
  }
  return mesh;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
export function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g as T;
}

export const G = {
  sphere: (r: number, w = 20, h = 14) => geo(`s${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, w, h)),
  capsule: (r: number, l: number) => geo(`c${r}|${l}`, () => new THREE.CapsuleGeometry(r, l, 6, 12)),
  cone: (r: number, h: number, seg = 12) => geo(`k${r}|${h}|${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
  cyl: (rt: number, rb: number, h: number, seg = 14) => geo(`y${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)),
  box: (x: number, y: number, z: number) => geo(`b${x}|${y}|${z}`, () => new THREE.BoxGeometry(x, y, z)),
  torus: (r: number, t: number, seg = 24) => geo(`t${r}|${t}|${seg}`, () => new THREE.TorusGeometry(r, t, 8, seg)),
  octa: (r: number) => geo(`o${r}`, () => new THREE.OctahedronGeometry(r, 0)),
  lathe: (key: string, pts: [number, number][], seg = 18) =>
    geo(`l${key}`, () => {
      // Lathe faces point outward only when the profile goes upward.
      const p = pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts;
      return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), seg);
    }),
};
