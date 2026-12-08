// "Rifle": KSR-29 sniper rifle model (rifle body + scope + bipod, built by tools/make_sniper.py).
// Barrel along +Z, origin at the pistol grip, about 1.15 m long.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import rifleGlb from '../assets/rifle.glb';

let model = null;
const waiting = [];
new GLTFLoader().parse(rifleGlb.buffer.slice(rifleGlb.byteOffset, rifleGlb.byteOffset + rifleGlb.byteLength), '', (g) => {
  model = g.scene;
  model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  for (const f of waiting.splice(0)) f();
}, (e) => console.warn('rifle model', e));

// own: this copy gets its own material (g.userData.mat) so it can be tinted for camouflage;
// onTop: drawn over the world (first-person view model)
export function makeRifle({ own = false, onTop = false } = {}) {
  const g = new THREE.Group();
  const attach = () => {
    const m = model.clone();
    let mat = null;
    m.traverse((o) => {
      if (!o.isMesh) return;
      if (own || onTop) { mat = mat || o.material.clone(); o.material = mat; }
      if (onTop) { mat.depthTest = false; o.renderOrder = 52; o.castShadow = false; }
    });
    g.userData.mat = mat;
    g.add(m);
  };
  if (model) attach(); else waiting.push(attach);
  return g;
}
