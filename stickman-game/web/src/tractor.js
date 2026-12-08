// The tractor model (Case Magnum, simplified by tools/make_tractor.mjs): front along +Z,
// centred, wheels on y = 0, real size; the game scales it by TRACTOR.scale.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import tractorGlb from '../assets/tractor.glb';
import { TRACTOR } from './config.js';

export function makeTractor() {
  const g = new THREE.Group();
  const holder = new THREE.Group();
  holder.scale.setScalar(TRACTOR.scale);
  g.add(holder);
  new GLTFLoader().parse(tractorGlb.buffer.slice(tractorGlb.byteOffset, tractorGlb.byteOffset + tractorGlb.byteLength), '', (gl) => {
    gl.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      const m = o.material;   // flat-coloured low-poly look (the model has no normals)
      o.material = new THREE.MeshLambertMaterial({ color: m.color, flatShading: true, side: THREE.DoubleSide });
      m.dispose();
    });
    holder.add(gl.scene);
  }, (e) => console.warn('tractor model', e));
  // a simple shadow blob so it reads as grounded even far away
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.scale.set(1.3, 2.4, 1); blob.position.y = 0.03;
  g.add(blob);
  g.userData.blob = blob;
  return g;
}
