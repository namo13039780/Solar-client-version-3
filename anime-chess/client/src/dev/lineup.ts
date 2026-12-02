// Dev tool: renders every skin in a lineup (open /preview.html?c=dragon).
import * as THREE from 'three';
import { SKINS } from '../../../shared/catalog.ts';
import { CharacterRig } from '../three/characters/build.ts';

const params = new URLSearchParams(location.search);
const only = params.get('c');
const skins = SKINS.filter((s) => !only || s.collectionId === only);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a2a4a');
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100);
const yaw = Number(params.get('yaw') ?? 0);
scene.add(new THREE.HemisphereLight('#ffffff', '#554466', 1.6));
const sun = new THREE.DirectionalLight('#ffffff', 2.2);
sun.position.set(3, 6, 5);
scene.add(sun);
const cols = Math.min(6, skins.length);
const rigs: CharacterRig[] = [];
skins.forEach((s, i) => {
  const r = new CharacterRig(s);
  r.root.position.set((i % cols) - (cols - 1) / 2, 0, -Math.floor(i / cols) * 1.6);
  r.root.rotation.y = yaw;
  if (params.get('mode')) r.setMode(params.get('mode') as any);
  scene.add(r.root);
  rigs.push(r);
});
const rows = Math.ceil(skins.length / cols);
cam.position.set(0, 1.2 + rows * 0.6, 4 + rows * 1.6);
cam.lookAt(0, 0.6, -(rows - 1) * 0.8);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  rigs.forEach((r) => r.update(dt));
  renderer.render(scene, cam);
});
(window as any).ready = true;
