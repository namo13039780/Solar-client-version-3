// Sniper rifle model: a bolt-action rifle body built here, with the bipod model (KSR-29 stand)
// clipped under the barrel. Points along +Z; the origin is the trigger grip.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import bipodGlb from '../assets/sniper.glb';

const dark = new THREE.MeshLambertMaterial({ color: 0x2b2e33 });
const black = new THREE.MeshLambertMaterial({ color: 0x15171a });
const wood = new THREE.MeshLambertMaterial({ color: 0x3d4a2f });   // olive polymer stock
const lens = new THREE.MeshBasicMaterial({ color: 0x5fb6ff });

let bipod = null;
const waiting = [];
new GLTFLoader().parse(bipodGlb.buffer.slice(bipodGlb.byteOffset, bipodGlb.byteOffset + bipodGlb.byteLength), '', (g) => {
  bipod = g.scene;
  bipod.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material.metalness = 0.2; } });
  for (const f of waiting.splice(0)) f();
}, () => {});

const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };
const cyl = (r, len, mat, x, y, z, seg = 10) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.rotation.x = Math.PI / 2; m.position.set(x, y, z); return m;
};

// own: give this rifle its own materials (listed in g.userData.mats) so it can be tinted
export function makeRifle(own = false) {
  const g = new THREE.Group();
  const mats = g.userData.mats = [];
  const mine = (m) => { const c = own ? m.clone() : m; c.userData.base = c.color.clone(); mats.push(c); return c; };
  const D = mine(dark), B = mine(black), W = mine(wood);
  const parts = [
    box(0.07, 0.13, 0.36, W, 0, -0.02, -0.28),          // butt stock
    box(0.06, 0.07, 0.18, W, 0, 0.04, -0.12),           // cheek rest
    box(0.05, 0.12, 0.06, B, 0, -0.07, -0.02),          // pistol grip
    box(0.075, 0.08, 0.36, D, 0, 0.02, 0.15),           // receiver
    box(0.05, 0.1, 0.07, B, 0, -0.05, 0.12),            // magazine
    cyl(0.016, 0.62, B, 0, 0.035, 0.64),                // barrel
    cyl(0.024, 0.1, B, 0, 0.035, 0.97),                 // muzzle brake
    cyl(0.032, 0.34, B, 0, 0.12, 0.15, 14),             // scope tube
    cyl(0.045, 0.08, B, 0, 0.12, 0.33, 14),             // front bell
    cyl(0.04, 0.06, B, 0, 0.12, -0.03, 14),             // eyepiece
    box(0.02, 0.05, 0.03, D, 0, 0.075, 0.06), box(0.02, 0.05, 0.03, D, 0, 0.075, 0.24),   // scope rings
    box(0.06, 0.015, 0.015, D, 0.045, 0.045, 0.02),     // bolt handle
  ];
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.04, 14), lens); glass.position.set(0, 0.12, 0.371);
  parts.push(glass);
  for (const p of parts) { p.castShadow = true; g.add(p); }
  const attach = () => {
    const b = bipod.clone();
    b.scale.setScalar(0.16);   // the stand is 1.6 m tall in the file
    b.position.set(0, 0.03 - 0.808 * 0.16, 0.62);
    b.rotation.y = Math.PI / 2;           // legs spread to the sides
    b.traverse((o) => { if (o.isMesh) o.material = mine(o.material); });
    g.add(b);
  };
  if (bipod) attach(); else waiting.push(attach);
  return g;
}
