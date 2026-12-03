// Blocky "voxel" props: boxes with pixel-noise textures and crisp black block edges.
// Original designs — a generic blocky look, not copies of any game's models or textures.
import * as THREE from 'three';
import { toonRamp } from '../toon.ts';

const texCache = new Map<string, THREE.CanvasTexture>();
/** 8×8 pixel texture: the base colour with per-pixel shade jitter (seeded per colour). */
export function pixelTex(hex: string, jitter = 0.14): THREE.CanvasTexture {
  const key = hex + jitter;
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d')!;
  const base = new THREE.Color(hex);
  let seed = [...hex].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const k = 1 + (rnd() - 0.5) * 2 * jitter;
    const col = base.clone().multiplyScalar(k);
    g.fillStyle = '#' + col.getHexString();
    g.fillRect(x, y, 1, 1);
  }
  t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

const matCache = new Map<string, THREE.MeshToonMaterial>();
function voxMat(hex: string, glow = false) {
  const key = hex + glow;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ map: pixelTex(hex), gradientMap: toonRamp(), emissive: glow ? new THREE.Color(hex) : new THREE.Color(0), emissiveIntensity: glow ? 0.6 : 0 });
    matCache.set(key, m);
  }
  return m;
}

const edgeMat = new THREE.LineBasicMaterial({ color: 0x111111 });
const boxGeo = new Map<string, { g: THREE.BoxGeometry; e: THREE.EdgesGeometry }>();

/** One textured block with black edges. Size and position in model units. */
export function block(w: number, h: number, d: number, hex: string, x = 0, y = 0, z = 0, glow = false): THREE.Mesh {
  const key = `${w}|${h}|${d}`;
  let gg = boxGeo.get(key);
  if (!gg) { const g = new THREE.BoxGeometry(w, h, d); gg = { g, e: new THREE.EdgesGeometry(g) }; boxGeo.set(key, gg); }
  const m = new THREE.Mesh(gg.g, voxMat(hex, glow));
  m.castShadow = true;
  m.position.set(x, y, z);
  const e = new THREE.LineSegments(gg.e, edgeMat);
  e.raycast = () => {};
  m.userData.sharedGeo = e.userData.sharedGeo = true; // cached geometry: never dispose per use
  m.add(e);
  return m;
}

/** Group of blocks from a compact list: [w,h,d, colour, x,y,z, glow?]. */
export function blocks(list: [number, number, number, string, number, number, number, boolean?][]): THREE.Group {
  const g = new THREE.Group();
  for (const [w, h, d, c, x, y, z, glow] of list) g.add(block(w, h, d, c, x, y, z, glow));
  return g;
}
