// Renders 3D character portraits to images (cached) for avatars, shop cards and lists.
import * as THREE from 'three';
import { SKIN_BY_ID } from '../../../shared/catalog.ts';
import { CharacterRig } from './characters/build.ts';

let renderer: THREE.WebGLRenderer | null = null;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
let chain: Promise<unknown> = Promise.resolve();

function getRenderer() {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  return renderer;
}

/** kind 'face' = head close-up, 'full' = full body */
export function portrait(skinId: string, kind: 'face' | 'full' = 'face', size = 256): Promise<string> {
  const key = `${skinId}|${kind}|${size}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const p0 = pending.get(key);
  if (p0) return p0;
  const p = (chain = chain.then(() => new Promise<string>((resolve) => {
    // yield between renders so the UI stays responsive
    setTimeout(() => {
      const skin = SKIN_BY_ID[skinId];
      if (!skin) return resolve('');
      const r = getRenderer();
      r.setSize(size, kind === 'full' ? Math.round(size * 1.25) : size);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight('#ffffff', '#6a5a88', 1.7));
      const sun = new THREE.DirectionalLight('#ffffff', 2);
      sun.position.set(2, 4, 5);
      scene.add(sun);
      const rig = new CharacterRig(skin);
      rig.update(0.01);
      scene.add(rig.root);
      rig.root.updateMatrixWorld(true);
      const head = new THREE.Vector3();
      rig.headPivot.getWorldPosition(head);
      const cam = new THREE.PerspectiveCamera(kind === 'full' ? 30 : 26, kind === 'full' ? 0.8 : 1, 0.05, 50);
      if (kind === 'face') {
        const hy = head.y + 0.16 * (skin.model.chibi ? 1.3 : 1);
        cam.position.set(0.25, hy + 0.05, 1.05);
        cam.lookAt(0, hy, 0);
      } else {
        const h = rig.height;
        cam.position.set(0.9, h * 0.62, 2.7);
        cam.lookAt(0, h * 0.48, 0);
      }
      r.render(scene, cam);
      const url = r.domElement.toDataURL('image/png');
      rig.dispose();
      cache.set(key, url);
      pending.delete(key);
      resolve(url);
    }, 0);
  }))) as Promise<string>;
  pending.set(key, p);
  return p;
}
