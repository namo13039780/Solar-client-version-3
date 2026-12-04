// 3D stickman model with procedural animation, held item, name tag and HP bar.
import * as THREE from 'three';
import { ITEMS, MAX_HP } from './config.js';

const loader = new THREE.TextureLoader();
export const itemTextures = {};
for (const [k, it] of Object.entries(ITEMS)) {
  const tex = loader.load(it.img);
  tex.colorSpace = THREE.SRGBColorSpace;
  itemTextures[k] = tex;
}

const R = 0.065; // limb thickness
const cylGeo = new THREE.CylinderGeometry(R, R, 1, 8);
const jointGeo = new THREE.SphereGeometry(R * 1.15, 8, 6);

function segment(len, mat) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(cylGeo, mat);
  m.scale.y = len; m.position.y = -len / 2; m.castShadow = true;
  g.add(m);
  const j = new THREE.Mesh(jointGeo, mat); j.position.y = -len; g.add(j);
  return g;
}

// two-bone limb: pivot -> upper segment -> joint -> lower segment -> end
function limb(len, mat) {
  const pivot = new THREE.Group();
  const upper = segment(len, mat);
  pivot.add(upper);
  const joint = new THREE.Group(); joint.position.y = -len; upper.add(joint);
  const lower = segment(len, mat);
  joint.add(lower);
  const end = new THREE.Object3D(); end.position.y = -len; lower.add(end);
  return { pivot, upper, joint, lower, end, len };
}

export class Stickman {
  constructor(scene, color, name) {
    this.scene = scene;
    this.mat = new THREE.MeshLambertMaterial({ color, emissive: 0x000000 });
    const g = this.group = new THREE.Group();
    this.body = new THREE.Group(); g.add(this.body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), this.mat);
    head.position.y = 1.62; head.castShadow = true; this.body.add(head);
    this.head = head;
    // face so you can tell which way they're looking
    const eyeMat = this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), eyeMat);
      e.position.set(s * 0.08, 0.04, 0.19); head.add(e);
    }
    // Fake Smile mask worn on the face
    this.maskMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: itemTextures.mask, transparent: true, alphaTest: 0.1 }));
    this.maskMesh.position.set(0, 0.05, 0.235); this.maskMesh.visible = false;
    head.add(this.maskMesh);
    const torso = segment(0.55, this.mat); torso.position.y = 1.4; this.body.add(torso);

    this.armL = limb(0.32, this.mat); this.armL.pivot.position.set(0.12, 1.37, 0);
    this.armR = limb(0.32, this.mat); this.armR.pivot.position.set(-0.12, 1.37, 0);
    this.legL = limb(0.42, this.mat); this.legL.pivot.position.set(0.09, 0.85, 0);
    this.legR = limb(0.42, this.mat); this.legR.pivot.position.set(-0.09, 0.85, 0);
    for (const l of [this.armL, this.armR, this.legL, this.legR]) this.body.add(l.pivot);
    for (const h of [this.armL, this.armR]) {
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), this.mat);
      h.end.add(hand);
    }

    // held item: a sprite placed at the hand every frame (so stretched arms don't distort it)
    this.itemSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.1 }));
    this.itemSprite.scale.set(0.55, 0.55, 1);
    scene.add(this.itemSprite);
    this.item = null;

    // name tag + hp bar
    this.tagCanvas = document.createElement('canvas');
    this.tagCanvas.width = 256; this.tagCanvas.height = 80;
    this.tagTex = new THREE.CanvasTexture(this.tagCanvas);
    this.tagTex.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagTex, depthTest: false, transparent: true }));
    this.tag.scale.set(1.6, 0.5, 1); this.tag.position.y = 2.3; this.tag.renderOrder = 10;
    g.add(this.tag);
    this.tagKey = '';

    // aura shown while buffed
    this.aura = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0x55ccff, transparent: true, opacity: 0.18, depthWrite: false }));
    this.aura.scale.set(0.7, 1.1, 0.7); this.aura.position.y = 0.95; this.aura.visible = false;
    g.add(this.aura);

    this.phase = 0; this.time = 0;
    this.name = name; this.color = color;
    scene.add(g);
  }

  setItem(kind) {
    if (this.item === kind) return;
    this.item = kind;
    this.itemSprite.material.map = kind ? itemTextures[kind] : null;
    this.itemSprite.material.needsUpdate = true;
    const s = kind === 'tnt' ? 0.5 : kind === 'grapes' ? 0.5 : 0.6;
    this.itemSprite.scale.set(s, s, 1);
  }

  drawTag(hp, extra) {
    const key = `${this.name}|${hp}|${extra}`;
    if (key === this.tagKey) return;
    this.tagKey = key;
    const c = this.tagCanvas.getContext('2d');
    c.clearRect(0, 0, 256, 80);
    c.font = 'bold 26px system-ui, sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.8)';
    const label = (extra ? extra + ' ' : '') + this.name;
    c.strokeText(label, 128, 30); c.fillStyle = '#fff'; c.fillText(label, 128, 30);
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(38, 44, 180, 18);
    const f = Math.max(0, hp) / MAX_HP;
    c.fillStyle = f > 0.5 ? '#4f4' : f > 0.25 ? '#fc3' : '#f44';
    c.fillRect(41, 47, 174 * f, 12);
    this.tagTex.needsUpdate = true;
  }

  // s: { mv, g, act, at, wb, db, dead, gr, gb, hp }
  update(dt, s, showTag = true) {
    this.time += dt;
    const t = this.time;
    const L = this.legL, Rg = this.legR, A = this.armL, B = this.armR;
    const lerp = (o, k, v) => { o[k] += (v - o[k]) * Math.min(1, dt * 14); };

    const buffed = s.wb > 0, drunk = s.db > 0;
    const armScale = buffed ? 2.6 : 1;
    A.pivot.scale.y += (armScale - A.pivot.scale.y) * Math.min(1, dt * 6);
    B.pivot.scale.y = A.pivot.scale.y;
    this.aura.visible = buffed || drunk;
    this.aura.material.color.set(drunk ? 0xb6ff4d : 0x55ccff);
    this.aura.material.opacity = 0.12 + 0.08 * Math.sin(t * 8);
    const rage = s.rg > 0, sad = s.sd > 0;
    this.mat.color.set(rage ? 0x111111 : this.color);
    if (rage) this.mat.emissive.setRGB(0, 0, 0);
    else this.mat.emissive.setRGB(drunk ? 0.15 + 0.1 * Math.sin(t * 10) : 0, drunk ? 0.25 : 0, 0);
    this.eyeMat.color.set(rage ? 0xff2020 : 0x111111);
    if (rage && !drunk && !buffed) this.aura.visible = false;
    this.maskMesh.visible = s.mk > 0 && !s.dead;
    this.head.rotation.x = sad ? 0.5 : 0;

    this.group.visible = true;
    if (s.dead) {
      this.body.rotation.x += (-Math.PI / 2 - this.body.rotation.x) * Math.min(1, dt * 8);
      this.body.position.y = 0.15;
      this.itemSprite.visible = false;
      this.drawTag(0, '💀');
      this.tag.visible = showTag;
      return;
    }
    this.body.rotation.x = 0; this.body.position.y = 0;

    // walking / idle / airborne
    const speed = Math.min(s.mv, 4);
    this.phase += dt * (4 + speed * 5) * (speed > 0.05 ? 1 : 0);
    const sw = speed > 0.05 ? Math.min(1, speed) * 0.8 : 0;
    let la = Math.sin(this.phase) * sw, ra = -la;
    let lk = Math.max(0, -Math.sin(this.phase)) * sw * 1.2, rk = Math.max(0, Math.sin(this.phase)) * sw * 1.2;
    let al = -la * 0.8, ar = -ra * 0.8, ael = -0.3, aer = -0.3, alz = 0.15, arz = -0.15;
    if (!s.g) { la = -0.5; ra = 0.3; lk = 0.9; rk = 0.4; al = -2.5; ar = -2.5; alz = 0.4; arz = -0.4; }

    // actions
    const act = s.act;
    if (act === 'punch') { ar = -Math.PI / 2; aer = 0; arz = 0; }
    else if (act === 'call') { ar = -2.6; aer = -2.4; arz = 0.5; }                // phone at ear
    else if (act === 'drink' || act === 'eat') { ar = -2.4; aer = -2.2 + Math.sin(t * 12) * 0.2; arz = 0.3; }
    else if (act === 'drop') { ar = -0.8; aer = 0; }
    else if (act === 'wear') { ar = -2.7; al = -2.7; aer = -1.6; ael = -1.6; arz = 0.4; alz = -0.4; }
    if (sad && !act) { al = 0.1; ar = 0.1; ael = 0; aer = 0; alz = 0.05; arz = -0.05; }
    else if (act === 'throw') { ar = -2.9; al = -2.9; aer = 0; ael = 0; }
    if (s.gr) { ar = -Math.PI / 2 - 0.3; al = -Math.PI / 2 - 0.3; aer = 0; ael = 0; arz = 0.1; alz = -0.1; }
    if (s.gb) { al = -2.8; ar = -2.8; la = 0.6; ra = -0.6; lk = 0.3; rk = 0.3; }

    lerp(L.pivot.rotation, 'x', la); lerp(Rg.pivot.rotation, 'x', ra);
    lerp(L.joint.rotation, 'x', lk); lerp(Rg.joint.rotation, 'x', rk);
    lerp(A.pivot.rotation, 'x', al); lerp(B.pivot.rotation, 'x', ar);
    lerp(A.joint.rotation, 'x', ael); lerp(B.joint.rotation, 'x', aer);
    lerp(A.pivot.rotation, 'z', alz); lerp(B.pivot.rotation, 'z', arz);

    // drunk sway / grabbed wiggle
    this.body.rotation.z = drunk ? Math.sin(t * 2.5) * 0.25 : s.gb ? Math.sin(t * 20) * 0.2 : 0;
    this.body.position.y = speed > 0.05 && s.g ? Math.abs(Math.sin(this.phase)) * 0.06 : 0;

    // held item follows the right hand
    this.group.updateMatrixWorld(true);
    B.end.getWorldPosition(this.itemSprite.position);
    this.itemSprite.visible = !!this.item && !s.gr && !(this.item === 'mask' && s.mk > 0);

    let extra = '';
    if (drunk) extra = '🥴'; else if (buffed) extra = '💧';
    if (sad) extra = '😢'; else if (rage) extra = '😡';
    if (act === 'call') extra = '📞';
    this.drawTag(s.hp, extra);
    this.tag.visible = showTag;
    this.tag.position.y = 2.3;
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.remove(this.itemSprite);
  }
}
