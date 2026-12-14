// AK-47: the gun model (body + a separate magazine) for third person, and the first-person view:
// the arms rig of the FPS animation pack with the AK hung on its weapon joints, so the pack's own
// reload animations move the hands and pull the magazine out and put a new one in.
// Gun frame (metres): barrel along +z, up +y, origin at the top of the pistol grip.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import akGlb from '../assets/ak47.glb';
import armsGlb from '../assets/fps_arms.glb';

export const AK_GRIP = new THREE.Vector3(0, -0.03, -0.01);    // right hand
export const AK_GUARD = new THREE.Vector3(0, 0.035, 0.29);    // left hand on the handguard
export const AK_MUZZLE = new THREE.Vector3(0, 0.078, 0.62);
const MAG_PIVOT = new THREE.Vector3(0, 0.0597, 0.1698);       // top of the magazine
// reload timeline of the pack (seconds of its own clips): magazine out / new one seated / bolt
export const RELOAD_CLIP = { magOut: 0.85, magIn: 2.04, bolt: 2.63, len: 3.63, lenEmpty: 3.8 };

const parse = (bin) => new Promise((ok) => new GLTFLoader().parse(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), '', ok, (e) => console.warn('ak model', e)));
let akModel = null, arms = null;
const ready = Promise.all([parse(akGlb), parse(armsGlb)]).then(([a, b]) => { akModel = a.scene; arms = b; });

// a copy of the gun: { group, mag (moves on its own), muzzle }
function buildGun() {
  const g = new THREE.Group(), src = akModel.clone(true);
  const body = src.getObjectByName('body'), magMesh = src.getObjectByName('mag');
  g.add(body);
  const mag = new THREE.Group(); mag.position.copy(MAG_PIVOT); g.add(mag);
  magMesh.position.sub(MAG_PIVOT); mag.add(magMesh);           // keep its own (quantization) scale
  const muzzle = new THREE.Object3D(); muzzle.position.copy(AK_MUZZLE); g.add(muzzle);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  return { group: g, mag, muzzle, magHome: MAG_PIVOT.clone() };
}

// third person: an empty group that gets the gun as soon as the model has loaded
export function makeAk() {
  const out = { group: new THREE.Group(), mag: null, muzzle: null, magHome: MAG_PIVOT.clone() };
  ready.then(() => {
    const b = buildGun();
    // a touch of self-light and a bit bigger, so the dark gun still reads at a distance and at night
    b.group.traverse((o) => { if (o.isMesh) { const m = o.material.clone(); m.color.setScalar(1.8); m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0.6; o.material = m; } });
    b.group.scale.setScalar(1.25);
    out.group.add(b.group); out.mag = b.mag; out.muzzle = b.muzzle;
  });
  return out;
}

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4().makeRotationY(Math.PI / 2), _s = new THREE.Matrix4().makeScale(0.01, 0.01, 0.01);

// first person: its own little scene, drawn over the world after a depth clear
export class AkView {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.5));
    const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(0.5, 1, 0.6); this.scene.add(d);
    this.holder = new THREE.Group(); this.holder.matrixAutoUpdate = false;
    this.scene.add(this.holder);
    this.ok = false; this.kick = 0; this.state = 'idle';
    this.off = new THREE.Vector3(0.055, -0.035, -0.045);   // where the view sits compared to how the pack frames it
    ready.then(() => this.build());
  }

  build() {
    const rig = cloneSkinned(arms.scene);
    this.rig = rig; this.holder.add(rig);
    rig.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    this.cam = rig.getObjectByName('FPS_Camera');
    const main = rig.getObjectByName('Main_j_049'), magJ = rig.getObjectByName('Mag1_j_050');
    // clips start late on the shared timeline: move each to start at 0
    this.clips = {};
    for (const c of arms.animations) {
      const cl = c.clone();
      const t0 = Math.min(...cl.tracks.map((t) => t.times[0]));
      for (const t of cl.tracks) t.shift(-t0);
      cl.resetDuration();
      this.clips[c.name] = cl;
    }
    this.mixer = new THREE.AnimationMixer(rig);
    this.actions = {};
    for (const k of ['Reload', 'Reload_Empty', 'Draw']) {
      const a = this.mixer.clipAction(this.clips[k]); a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; this.actions[k] = a;
    }
    // rest pose = the first frame of the reload (hands on the gun, magazine in)
    this.hold();
    rig.updateMatrixWorld(true);
    // the AK where the M4 was: its magazine lined up with the M4's, scaled to centimetres
    const gun = buildGun();
    const place = new THREE.Matrix4().compose(new THREE.Vector3(0, -5.4, -9.7), new THREE.Quaternion(), new THREE.Vector3(100, 100, 100));
    gun.group.matrixAutoUpdate = false; gun.group.matrix.copy(place);
    main.add(gun.group);
    // the magazine follows the magazine joint (out and back in during the reload)
    const rel = magJ.matrixWorld.clone().invert().multiply(main.matrixWorld).multiply(place).multiply(new THREE.Matrix4().makeTranslation(MAG_PIVOT.x, MAG_PIVOT.y, MAG_PIVOT.z));
    gun.group.remove(gun.mag); magJ.add(gun.mag);
    gun.mag.matrixAutoUpdate = false; gun.mag.matrix.copy(rel);
    this.muzzle = gun.muzzle;
    gun.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    // muzzle flash
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flash.scale.setScalar(16); this.flash.visible = false; gun.muzzle.add(this.flash);
    this.flash.position.set(0, 0, 0.04);
    this.ok = true;
  }

  hold() {   // freeze on the first frame of the reload clip
    for (const a of Object.values(this.actions)) a.stop();
    const a = this.actions.Reload; a.reset(); a.play(); a.paused = true; a.time = 0;
    this.state = 'idle';
  }

  // reload in `sec` seconds; empty: the version that also racks the bolt
  reload(sec, empty) {
    if (!this.ok) return;
    for (const a of Object.values(this.actions)) a.stop();
    const a = this.actions[empty ? 'Reload_Empty' : 'Reload'];
    a.reset(); a.timeScale = a.getClip().duration / sec; a.paused = false; a.play();
    this.state = 'reload'; this.reloadEnd = performance.now() / 1000 + sec;
  }

  draw() {
    if (!this.ok) return;
    for (const a of Object.values(this.actions)) a.stop();
    const a = this.actions.Draw; a.reset(); a.timeScale = 1.4; a.play();
    this.state = 'draw'; this.reloadEnd = performance.now() / 1000 + a.getClip().duration / 1.4;
  }

  shot() { this.kick = 1; if (this.flash) { this.flash.visible = true; this.flash.material.rotation = Math.random() * 6; this.flashT = 0.05; } }

  // world position of the muzzle as the player sees it (for tracers), given the main camera
  muzzleWorld(out, mainCam) {
    if (!this.ok) return out.copy(mainCam.position);
    this.muzzle.getWorldPosition(out);            // in view space
    return out.applyMatrix4(mainCam.matrixWorld);
  }

  update(dt, mainCam) {
    if (!this.ok) return;
    if (this.state !== 'idle' && performance.now() / 1000 >= this.reloadEnd) this.hold();
    this.mixer.update(dt);
    // look through the pack's own camera: rig -> camera space, centimetres -> metres
    this.holder.matrix.identity(); this.holder.updateMatrixWorld(true);
    _m.copy(this.cam.matrixWorld).invert();
    this.kick = Math.max(0, this.kick - dt * 10);
    // (a little further out and higher than the pack frames it)
    const k = this.kick, recoil = new THREE.Matrix4().compose(new THREE.Vector3(this.off.x, this.off.y - k * 0.004, this.off.z + k * 0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(k * 0.08, 0, 0)), new THREE.Vector3(1, 1, 1));
    this.holder.matrix.copy(recoil).multiply(_s).multiply(_r).multiply(_m);
    this.holder.matrixWorldNeedsUpdate = true;
    if (this.flash && this.flash.visible) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
    this.camera.fov = mainCam.fov; this.camera.aspect = mainCam.aspect; this.camera.updateProjectionMatrix();
  }

  render(renderer) {
    if (!this.ok) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }
}

let flashTex = null;
export function flashTexture() {   // a star-shaped muzzle flash
  if (flashTex) return flashTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.2, 'rgba(255,210,120,0.9)'); g.addColorStop(0.5, 'rgba(255,140,40,0.3)'); g.addColorStop(1, 'rgba(255,120,20,0)');
  x.fillStyle = g; x.beginPath();
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r = i % 2 ? 22 : 64; x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  x.fill();
  flashTex = new THREE.CanvasTexture(c); return flashTex;
}
