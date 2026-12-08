// Chess pawn (MarshallHall, Sketchfab, CC BY 4.0): what King Chess turns people into.
// Scaled to a person's height, standing on y = 0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import pawnGlb from '../assets/pawn.glb';

const HEIGHT = 1.75;
let model = null;
const waiting = [];
new GLTFLoader().parse(pawnGlb.buffer.slice(pawnGlb.byteOffset, pawnGlb.byteOffset + pawnGlb.byteLength), '', (g) => {
  const m = g.scene;
  m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
  const k = HEIGHT / size.y;
  const c = box.getCenter(new THREE.Vector3());
  m.scale.setScalar(k);
  m.position.set(-c.x * k, -box.min.y * k, -c.z * k);
  m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  model = new THREE.Group(); model.add(m);
  for (const f of waiting.splice(0)) f();
}, (e) => console.warn('pawn model', e));

export function makePawn() {
  const g = new THREE.Group();
  const attach = () => g.add(model.clone());
  if (model) attach(); else waiting.push(attach);
  return g;
}
