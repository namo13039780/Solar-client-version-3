// Procedural anime characters: every skin is assembled from its ModelSpec (body
// proportions per role, hair style, outfit, collection-specific anatomy, mounts).
import * as THREE from 'three';
import type { SkinDef, ModelSpec } from '../../../../shared/catalog.ts';
import { inked, toon, G, outlineMaterial } from '../toon.ts';
import { faceTexture, type Expression } from '../face.ts';
import { block, blocks } from './voxel.ts';

export type RigMode = 'idle' | 'walk' | 'attack' | 'cast' | 'victory' | 'defeat' | 'alarmed';

interface Ctx { s: ModelSpec; rig: CharacterRig; chibi: boolean }

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class CharacterRig {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly hips = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly headPivot = new THREE.Group();
  readonly armL = new THREE.Group();
  readonly armR = new THREE.Group();
  readonly handR = new THREE.Group();
  readonly handL = new THREE.Group();
  readonly legL = new THREE.Group();
  readonly legR = new THREE.Group();
  wings: { pivot: THREE.Group; side: 1 | -1 }[] = [];
  tail: THREE.Group[] = [];
  mountLegs: { g: THREE.Group; phase: number }[] = [];
  mountHead: THREE.Group | null = null;
  floaters: { o: THREE.Object3D; base: THREE.Vector3; ph: number }[] = [];
  capes: THREE.Object3D[] = [];
  headMat!: THREE.MeshToonMaterial;
  /** Stickmen have plain round heads (no painted face). */
  faceless = false;
  height = 1;
  sitting = false;
  mode: RigMode = 'idle';
  modeT = 0;
  expression: Expression | null = null;
  private t = Math.random() * 10;
  private walkPhase = 0;
  private blinkIn = 1 + Math.random() * 3;
  private blinking = 0;
  private baseY = 0;
  private curExpr: Expression = 'normal';
  readonly hitbox: THREE.Mesh;
  timeScale = 1;

  constructor(readonly skin: SkinDef) {
    const s = skin.model;
    const chibi = !!s.chibi;
    this.root.add(this.body);
    this.body.add(this.hips);
    this.hips.add(this.torso);
    const ctx: Ctx = { s, rig: this, chibi };
    if (s.archetype === 'stick') buildStickBody(ctx); else buildBody(ctx);
    for (const p of s.parts) buildPart(ctx, p);
    const scale = chibi ? 1.05 : s.scale;
    this.body.scale.setScalar(scale);
    this.baseY = this.body.position.y;
    this.height *= scale;
    this.hitbox = new THREE.Mesh(G.cyl(0.34, 0.34, 1, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.hitbox.scale.y = Math.max(0.8, this.height);
    this.hitbox.position.y = this.hitbox.scale.y / 2;
    this.root.add(this.hitbox);
    this.root.traverse((o) => { o.userData.rig = this; });
  }

  setMode(m: RigMode) { if (this.mode !== m) { this.mode = m; this.modeT = 0; } }

  private setExpr(e: Expression) {
    if (e === this.curExpr || this.faceless) return;
    this.curExpr = e;
    this.headMat.map = faceTexture(this.skin.model.skin, this.skin.model.eye, e, !!this.skin.model.chibi);
    this.headMat.needsUpdate = true;
  }

  update(dtRaw: number) {
    const dt = dtRaw * this.timeScale;
    this.t += dt;
    this.modeT += dt;
    const t = this.t, s = this.skin.model;
    const idle = s.idle;
    const bounce = idle === 'bouncy' ? 1.6 : idle === 'eager' ? 1.2 : idle === 'stoic' ? 0.5 : 1;

    // blink
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) { this.blinking = 0.13; this.blinkIn = 2 + Math.random() * 3.5; }
    if (this.blinking > 0) this.blinking -= dt;
    const modeExpr: Expression = this.mode === 'attack' || this.mode === 'cast' ? 'angry'
      : this.mode === 'victory' ? 'happy' : this.mode === 'defeat' ? 'sad' : this.mode === 'alarmed' ? 'surprised' : 'normal';
    const e = this.expression ?? modeExpr;
    this.setExpr(this.blinking > 0 && e !== 'happy' ? 'blink' : e);

    // defaults
    let bodyY = this.baseY, lean = 0, headX = 0, headY = Math.sin(t * 0.5) * 0.12, headZ = Math.sin(t * 0.7) * 0.035;
    let armLx = Math.sin(t * 1.3) * 0.04, armRx = -Math.sin(t * 1.3) * 0.04, armLz = 0.12, armRz = -0.12;
    let legLx = 0, legRx = 0;
    const breath = Math.sin(t * 2.1) * 0.018;
    this.torso.scale.set(1 + breath * 0.5, 1 + breath, 1 + breath * 0.5);
    let wingFlap = Math.sin(t * 2) * 0.18, tailAmp = 0.22, tailSpeed = 2, gallop = 0;

    switch (this.mode) {
      case 'idle':
        bodyY += Math.sin(t * (idle === 'bouncy' ? 4 : 1.8)) * 0.012 * bounce;
        if (idle === 'regal') { armLz = 0.18; armRz = -0.18; }
        if (idle === 'mystic') { armLx = -0.5 + Math.sin(t) * 0.05; }
        if (idle === 'graceful') { headZ += Math.sin(t * 0.9) * 0.05; }
        break;
      case 'walk': {
        this.walkPhase += dt * 10;
        const p = this.walkPhase;
        legLx = Math.sin(p) * 0.65; legRx = -legLx;
        armLx = -Math.sin(p) * 0.55; armRx = -armLx;
        bodyY += Math.abs(Math.sin(p)) * 0.035;
        lean = 0.08;
        wingFlap = Math.sin(t * 7) * 0.35;
        tailAmp = 0.35; tailSpeed = 6; gallop = 1;
        break;
      }
      case 'attack': {
        const k = Math.min(1, this.modeT / 0.55);
        const wind = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6;
        armRx = k < 0.4 ? -2.6 * wind : -2.6 + 3.3 * ((k - 0.4) / 0.6);
        armLx = -0.6 * wind;
        lean = k < 0.4 ? -0.12 * wind : 0.25 * Math.sin(((k - 0.4) / 0.6) * Math.PI);
        wingFlap = 0.6 * wind; tailAmp = 0.5; tailSpeed = 8;
        break;
      }
      case 'cast':
        armLx = -1.5 + Math.sin(t * 8) * 0.06; armRx = -1.5 - Math.sin(t * 8) * 0.06;
        armLz = 0.3; armRz = -0.3; lean = 0.05;
        wingFlap = 0.5 + Math.sin(t * 5) * 0.2;
        break;
      case 'victory':
        bodyY += Math.abs(Math.sin(t * 5)) * 0.14;
        armLz = 2.5 + Math.sin(t * 10) * 0.15; armRz = -2.5 - Math.sin(t * 10) * 0.15;
        headX = -0.15; wingFlap = Math.sin(t * 8) * 0.5; gallop = 0.5;
        break;
      case 'defeat':
        headX = 0.55; lean = 0.25; armLz = 0.05; armRz = -0.05; armLx = 0.2; armRx = 0.2;
        bodyY -= 0.03; wingFlap = -0.3; tailAmp = 0.05; headY = 0;
        break;
      case 'alarmed':
        bodyY += Math.abs(Math.sin(t * 14)) * 0.02;
        armLz = 0.5; armRz = -0.5; armLx = -0.4; armRx = -0.4; headX = -0.1;
        break;
    }

    this.body.position.y = bodyY;
    this.hips.rotation.x = lean;
    this.headPivot.rotation.set(headX, headY, headZ);
    // stick figures keep their arms visibly away from the single-line body
    const spread = this.faceless ? 0.32 : 0;
    this.armL.rotation.set(armLx, 0, armLz + spread);
    this.armR.rotation.set(armRx, 0, armRz - spread);
    if (!this.sitting) { this.legL.rotation.x = legLx; this.legR.rotation.x = legRx; }
    for (const w of this.wings) {
      w.pivot.rotation.y = w.side * (0.55 + wingFlap);
      w.pivot.rotation.z = w.side * (0.1 + wingFlap * 0.3);
    }
    this.tail.forEach((seg, i) => { seg.rotation.y = Math.sin(t * tailSpeed - i * 0.7) * tailAmp; });
    this.mountLegs.forEach((l) => { l.g.rotation.x = gallop ? Math.sin(this.walkPhase + l.phase) * 0.7 * gallop : 0; });
    if (this.mountHead) this.mountHead.rotation.x = Math.sin(t * (gallop ? 10 : 1.5)) * (gallop ? 0.12 : 0.05);
    this.floaters.forEach((f, i) => {
      f.o.position.y = f.base.y + Math.sin(t * 2 + f.ph) * 0.03;
      f.o.rotation.y += dt * (0.6 + i * 0.2);
    });
    this.capes.forEach((c) => { c.rotation.x = 0.12 + Math.sin(t * 1.6) * 0.04 + (this.mode === 'walk' ? 0.25 : 0); });
  }

  dispose() {
    this.headMat.dispose();
  }
}

// ───────────────────────── body ─────────────────────────

function buildBody({ s, rig, chibi }: Ctx) {
  const robeLike = s.parts.some((p) => p === 'robe' || p === 'dress');
  const legLen = chibi ? 0.1 : 0.34;
  const hipY = chibi ? 0.15 : 0.44;
  rig.hips.position.y = hipY;

  // legs + boots
  for (const [leg, x] of [[rig.legL, 0.055], [rig.legR, -0.055]] as const) {
    leg.position.set(chibi ? x * 0.9 : x, 0, 0);
    const thigh = inked(G.capsule(chibi ? 0.045 : 0.042, legLen * 0.75), robeLike ? s.outfit : s.trim === '#ffffff' ? s.outfit : shadeHex(s.outfit, 0.7));
    thigh.position.y = -legLen / 2 - 0.02;
    const boot = inked(G.sphere(chibi ? 0.055 : 0.05, 12, 8), shadeHex(s.accent, 0.6));
    boot.scale.set(1, 0.7, 1.5);
    boot.position.set(0, -legLen - 0.02 + (chibi ? 0.01 : 0), 0.02);
    leg.add(thigh, boot);
    rig.hips.add(leg);
  }

  // torso (lathe: waist → chest → shoulders)
  const torsoGeo = chibi
    ? G.lathe('torsoChibi', [[0, 0], [0.1, 0.01], [0.11, 0.08], [0.095, 0.15], [0.05, 0.18], [0, 0.18]])
    : G.lathe('torso', [[0, 0], [0.095, 0.01], [0.08, 0.1], [0.105, 0.2], [0.12, 0.28], [0.08, 0.33], [0, 0.34]]);
  const chest = inked(torsoGeo, s.outfit);
  chest.scale.z = 0.8;
  rig.torso.add(chest);
  // belt / trim
  const belt = inked(G.torus(chibi ? 0.1 : 0.088, 0.014, 20), s.trim, { outline: 0.006 });
  belt.rotation.x = Math.PI / 2; belt.position.y = chibi ? 0.02 : 0.05; belt.scale.y = 0.8;
  rig.torso.add(belt);
  // collar gem
  const gem = inked(G.octa(0.022), s.accent, { emissive: s.accent, emissiveIntensity: 0.6, outline: 0.005 });
  gem.position.set(0, chibi ? 0.13 : 0.26, chibi ? 0.085 : 0.1);
  rig.torso.add(gem);

  // arms
  const shoulderY = chibi ? 0.14 : 0.285;
  const armLen = chibi ? 0.1 : 0.22;
  for (const [arm, hand, x] of [[rig.armL, rig.handL, 0.125], [rig.armR, rig.handR, -0.125]] as const) {
    arm.position.set(chibi ? x * 0.85 : x, shoulderY, 0);
    const sleeve = inked(G.capsule(chibi ? 0.035 : 0.034, armLen), s.outfit);
    sleeve.position.y = -armLen / 2 - 0.01;
    const cuff = inked(G.torus(0.035, 0.01, 12), s.trim, { outline: 0.004 });
    cuff.rotation.x = Math.PI / 2; cuff.position.y = -armLen - 0.01;
    hand.position.y = -armLen - 0.045;
    hand.add(inked(G.sphere(0.03, 10, 8), s.skin));
    arm.add(sleeve, cuff, hand);
    rig.torso.add(arm);
    const pad = inked(G.sphere(chibi ? 0.045 : 0.05, 12, 8), s.accent);
    pad.scale.y = 0.6; pad.position.set(0, 0.0, 0);
    arm.add(pad);
  }

  // neck + head
  // oversized heads = friendlier, more cartoon proportions
  const headR = chibi ? 0.22 : 0.185;
  rig.headPivot.position.y = chibi ? 0.18 : 0.33;
  rig.torso.add(rig.headPivot);
  const neck = inked(G.cyl(0.03, 0.035, 0.06), s.skin, { outline: 0.006 });
  neck.position.y = 0.02;
  rig.headPivot.add(neck);
  rig.headMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toon(s.skin).gradientMap, map: faceTexture(s.skin, s.eye, 'normal', chibi) });
  const head = new THREE.Mesh(G.sphere(headR, 32, 20), rig.headMat);
  head.castShadow = true;
  head.scale.set(1, 1.02, 0.96);
  head.position.y = headR + 0.03;
  const hull = new THREE.Mesh(G.sphere(headR, 32, 20), outlineMaterial(0.02));
  hull.raycast = () => {};
  head.add(hull);
  rig.headPivot.add(head);
  rig.headPivot.userData.headR = headR;
  rig.headPivot.userData.headY = head.position.y;
  // ears (tiny)
  for (const sx of [1, -1]) {
    const ear = inked(G.sphere(0.028, 8, 6), s.skin, { outline: 0.006 });
    ear.scale.set(0.5, 1, 0.8);
    ear.position.set(sx * headR * 0.97, head.position.y - 0.01, 0);
    rig.headPivot.add(ear);
  }
  buildHair({ s, rig, chibi }, headR, head.position.y);

  rig.height = (chibi ? 0.15 + 0.18 : 0.44 + 0.33) + head.position.y + headR + 0.05;
}

// Classic stick figure: round head, single-line limbs, all one colour, thick ink outline.
function buildStickBody({ s, rig }: Ctx) {
  rig.faceless = true;
  const c = s.skin;
  const limb = 0.034, ink = 0.012;
  const hipY = 0.42, legLen = 0.38;
  rig.hips.position.y = hipY;
  for (const [leg, x] of [[rig.legL, 0.03], [rig.legR, -0.03]] as const) {
    leg.position.set(x, 0, 0);
    leg.rotation.z = x > 0 ? 0.13 : -0.13;
    const l = inked(G.capsule(limb, legLen - limb * 2), c, { outline: ink });
    l.position.y = -legLen / 2;
    leg.add(l);
    rig.hips.add(leg);
  }
  const torsoLen = 0.32;
  const body = inked(G.capsule(limb * 1.05, torsoLen - limb * 2), c, { outline: ink });
  body.position.y = torsoLen / 2;
  rig.torso.add(body);
  const armLen = 0.3;
  for (const [arm, hand, x] of [[rig.armL, rig.handL, 0.03], [rig.armR, rig.handR, -0.03]] as const) {
    arm.position.set(x, torsoLen - 0.04, 0);
    const a = inked(G.capsule(limb * 0.92, armLen - limb * 2), c, { outline: ink });
    a.position.y = -armLen / 2;
    hand.position.y = -armLen + 0.01;
    arm.add(a, hand);
    rig.torso.add(arm);
  }
  const headR = 0.165;
  rig.headPivot.position.y = torsoLen;
  rig.torso.add(rig.headPivot);
  rig.headMat = new THREE.MeshToonMaterial({ color: new THREE.Color(c), gradientMap: toon(c).gradientMap });
  const head = new THREE.Mesh(G.sphere(headR, 32, 20), rig.headMat);
  head.castShadow = true;
  head.position.y = headR + 0.015;
  const hull = new THREE.Mesh(G.sphere(headR, 32, 20), outlineMaterial(0.016));
  hull.raycast = () => {};
  head.add(hull);
  // cartoon highlight so the head reads as a shiny ball, not a flat disc
  const shine = new THREE.Mesh(G.sphere(headR * 0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: c === '#151515' ? 0.35 : 0.55 }));
  shine.scale.set(1, 0.6, 0.3);
  shine.position.set(-headR * 0.42, headR * 0.45, headR * 0.72);
  head.add(shine);
  rig.headPivot.add(head);
  rig.headPivot.userData.headR = headR;
  rig.headPivot.userData.headY = head.position.y;
  rig.height = hipY + torsoLen + head.position.y + headR + 0.05;
}

function shadeHex(hex: string, k: number) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return '#' + c.getHexString();
}

function buildHair({ s, rig }: Ctx, r: number, hy: number) {
  const h = rig.headPivot;
  const hair = s.hair;
  // skull cap (covers top/back, leaves the face free)
  const capGeo = new THREE.SphereGeometry(r * 1.07, 24, 16, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.62);
  const cap = inked(capGeo, hair, { outline: 0.01 });
  cap.position.y = hy;
  h.add(cap);
  const back = inked(new THREE.SphereGeometry(r * 1.06, 20, 14, Math.PI * 1.05, Math.PI * 0.9, 0, Math.PI * 0.85), hair, { outline: 0.01 });
  back.position.y = hy;
  h.add(back);
  // bangs: a fan of locks over the forehead
  const n = s.hairStyle === 'spiky' ? 6 : 5;
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * 1.6;
    const lock = inked(G.cone(r * 0.26, r * (s.hairStyle === 'spiky' ? 0.8 : 0.62), 6), hair, { outline: 0.006 });
    lock.position.set(Math.sin(a) * r * 0.82, hy + r * 0.5, Math.cos(a) * r * 0.78);
    lock.rotation.set(Math.PI - 0.5, 0, -a * 0.35);
    h.add(lock);
  }
  // side locks framing the face
  for (const sx of [1, -1]) {
    const side = inked(G.capsule(r * 0.16, r * 0.9), hair, { outline: 0.006 });
    side.position.set(sx * r * 0.88, hy - r * 0.3, r * 0.35);
    side.rotation.z = sx * 0.12;
    h.add(side);
  }
  switch (s.hairStyle) {
    case 'long': {
      const longHair = inked(G.lathe('longHair', [[0.0, 0], [0.13, 0.02], [0.15, 0.2], [0.12, 0.42], [0.0, 0.45]], 14), hair, { outline: 0.01 });
      longHair.scale.set(r / 0.15, r / 0.15, (r / 0.15) * 0.55);
      longHair.rotation.x = Math.PI;
      longHair.position.set(0, hy + r * 0.2, -r * 0.55);
      h.add(longHair);
      break;
    }
    case 'twin':
      for (const sx of [1, -1]) {
        const tie = inked(G.sphere(r * 0.18, 10, 8), s.accent, { outline: 0.006 });
        tie.position.set(sx * r * 0.95, hy + r * 0.45, -r * 0.2);
        const tail = inked(G.cone(r * 0.35, r * 2.4, 10), hair, { outline: 0.008 });
        tail.position.set(sx * r * 1.25, hy - r * 0.6, -r * 0.3);
        tail.rotation.set(0.1, 0, Math.PI - sx * 0.25);
        h.add(tie, tail);
      }
      break;
    case 'pony': {
      const tie = inked(G.sphere(r * 0.2, 10, 8), s.accent, { outline: 0.006 });
      tie.position.set(0, hy + r * 0.75, -r * 0.85);
      const tail = inked(G.cone(r * 0.38, r * 2.2, 10), hair, { outline: 0.008 });
      tail.position.set(0, hy - r * 0.3, -r * 1.25);
      tail.rotation.x = Math.PI + 0.45;
      h.add(tie, tail);
      break;
    }
    case 'spiky':
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * Math.PI * 1.2 - Math.PI * 0.1;
        const spike = inked(G.cone(r * 0.25, r * 0.9, 6), hair, { outline: 0.006 });
        spike.position.set(Math.cos(a) * r * 0.7, hy + r * 0.55, -Math.sin(a) * r * 0.75);
        spike.lookAt(spike.position.clone().multiplyScalar(3).add(v3(0, 0.5, 0)));
        spike.rotateX(Math.PI / 2);
        h.add(spike);
      }
      break;
    case 'bob': {
      const bob = inked(new THREE.SphereGeometry(r * 1.14, 20, 12, Math.PI * 0.75, Math.PI * 1.5, Math.PI * 0.2, Math.PI * 0.45), hair, { outline: 0.008 });
      bob.position.y = hy;
      h.add(bob);
      break;
    }
    case 'hood': {
      const hood = inked(new THREE.SphereGeometry(r * 1.25, 22, 14, Math.PI * 0.68, Math.PI * 1.64, 0, Math.PI * 0.72), s.outfit, { outline: 0.012 });
      hood.position.y = hy + 0.01;
      h.add(hood);
      break;
    }
    case 'short':
      break;
  }
}

// ───────────────────────── accessories ─────────────────────────

function headTop(rig: CharacterRig) {
  return rig.headPivot.userData.headY + rig.headPivot.userData.headR;
}

function wingShape(span: number, h: number, bones: number) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(span * 0.35, h * 0.95);
  sh.lineTo(span, h);
  for (let i = bones; i >= 1; i--) {
    const x = (span * i) / bones;
    const xm = x - span / bones / 2;
    sh.quadraticCurveTo(xm + span * 0.04, h * 0.2 + (h * 0.4 * i) / bones, x - span / bones, h * 0.1 + (h * 0.15 * (i - 1)) / bones);
  }
  sh.lineTo(0, 0);
  return sh;
}

function addWings(rig: CharacterRig, parent: THREE.Object3D, pos: THREE.Vector3, span: number, h: number, membrane: string, bone: string, bones = 4) {
  const geo = new THREE.ExtrudeGeometry(wingShape(span, h, bones), { depth: 0.008, bevelEnabled: false });
  for (const side of [1, -1] as const) {
    const pivot = new THREE.Group();
    pivot.position.copy(pos).setX(pos.x + side * 0.03);
    const w = inked(geo, membrane, { outline: 0.008, emissive: membrane, emissiveIntensity: 0.15 });
    w.scale.x = side;
    w.position.y = -h * 0.2;
    const arm = inked(G.capsule(0.012, span * 0.9), bone, { outline: 0.005 });
    arm.rotation.z = -side * (Math.PI / 2 - 0.9);
    arm.position.set(side * span * 0.25, h * 0.55, 0);
    pivot.add(w, arm);
    parent.add(pivot);
    rig.wings.push({ pivot, side });
  }
}

function addTail(rig: CharacterRig, parent: THREE.Object3D, pos: THREE.Vector3, len: number, r: number, color: string, tip: string) {
  let cur: THREE.Object3D = parent;
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const g = new THREE.Group();
    g.position.copy(i === 0 ? pos : v3(0, 0, -len / segs));
    if (i === 0) g.rotation.x = 0.5;
    const rr = r * (1 - i / segs) + 0.008;
    const m = inked(G.sphere(rr, 10, 8), i === segs - 1 ? tip : color, { outline: 0.006 });
    m.scale.z = 1.8;
    m.position.z = -len / segs / 2;
    g.add(m);
    if (i === segs - 1) {
      const spade = inked(G.cone(r * 0.9, r * 2, 4), tip, { outline: 0.006 });
      spade.rotation.x = -Math.PI / 2; spade.position.z = -len / segs;
      g.add(spade);
    }
    cur.add(g);
    rig.tail.push(g);
    cur = g;
  }
}

function crownRing(color: string, gem: string, r: number, h: number, points: number, pointColor = color) {
  const g = new THREE.Group();
  const band = inked(G.cyl(r, r * 0.95, h * 0.45, 18), color, { outline: 0.006 });
  g.add(band);
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const p = inked(G.cone(r * 0.22, h, 4), pointColor, { outline: 0.005 });
    p.position.set(Math.sin(a) * r, h * 0.55, Math.cos(a) * r);
    g.add(p);
  }
  const jewel = inked(G.octa(r * 0.25), gem, { emissive: gem, emissiveIntensity: 0.8, outline: 0.005 });
  jewel.position.set(0, 0.0, r * 1.02);
  g.add(jewel);
  return g;
}

function buildPart(ctx: Ctx, part: string) {
  const { s, rig, chibi } = ctx;
  const hp = rig.headPivot;
  const top = headTop(rig);
  const r = hp.userData.headR as number;
  const hy = hp.userData.headY as number;

  if (s.archetype === 'stick' && buildVoxelPart(ctx, part)) return;
  if (part.startsWith('mount:')) return buildMount(ctx, part.slice(6));

  switch (part) {
    // ── royal headwear ──
    case 'crown': {
      const c = crownRing(s.trim, s.accent, r * 0.72, 0.09, 5);
      c.position.y = top - 0.01; hp.add(c); break;
    }
    case 'tiara': {
      const c = crownRing(s.trim, s.accent, r * 0.9, 0.05, 3);
      c.scale.z = 0.95; c.position.y = hy + r * 0.62; c.rotation.x = -0.25; hp.add(c); break;
    }
    case 'iceCrown': {
      const c = crownRing('#e9f6ff', '#57b7ff', r * 0.75, 0.13, 7, '#bfe8ff');
      c.position.y = top - 0.01; hp.add(c); break;
    }
    case 'shadowCrown': {
      const c = crownRing('#1e1a2e', s.trim, r * 0.74, 0.12, 4, s.accent);
      c.position.y = top - 0.01; hp.add(c);
      const halo = inked(G.torus(r * 1.1, 0.008, 32), s.trim, { emissive: s.trim, emissiveIntensity: 1, outline: 0 });
      halo.position.set(0, top + 0.05, -r * 0.6); halo.rotation.x = 0.3;
      hp.add(halo); rig.floaters.push({ o: halo, base: halo.position.clone(), ph: 0 }); break;
    }
    case 'wizardHat': case 'smallHat': {
      const big = part === 'wizardHat';
      const brim = inked(G.cyl(r * (big ? 1.5 : 1.35), r * (big ? 1.5 : 1.35), 0.015, 20), s.outfit, { outline: 0.006 });
      brim.position.y = top - r * 0.25;
      const cone = inked(G.cone(r * 0.85, big ? 0.42 : 0.3, 16), s.outfit, { outline: 0.01 });
      cone.position.y = brim.position.y + (big ? 0.21 : 0.15); cone.rotation.z = 0.25; cone.rotation.x = -0.1;
      const band = inked(G.torus(r * 0.8, 0.014, 18), s.accent, { outline: 0.004 });
      band.rotation.x = Math.PI / 2; band.position.y = brim.position.y + 0.025;
      const star = inked(G.octa(0.03), s.accent, { emissive: s.accent, emissiveIntensity: 1, outline: 0.004 });
      star.position.set(0, brim.position.y + 0.08, r * 0.62);
      hp.add(brim, cone, band, star); break;
    }
    case 'beret': {
      const b = inked(G.sphere(r * 0.9, 16, 8), s.outfit, { outline: 0.008 });
      b.scale.set(1.1, 0.4, 1.1); b.position.set(r * 0.25, top - 0.02, -0.01); b.rotation.z = -0.3;
      hp.add(b); break;
    }
    case 'glasses': {
      for (const sx of [1, -1]) {
        const lens = inked(G.torus(0.03, 0.005, 16), '#3a2a1e', { outline: 0 });
        lens.position.set(sx * 0.045, hy - 0.015, r * 0.97);
        hp.add(lens);
      }
      break;
    }
    case 'beard': {
      const b = inked(G.cone(r * 0.5, r * 1.1, 10), s.hair, { outline: 0.008 });
      b.position.set(0, hy - r * 1.05, r * 0.55); b.rotation.x = Math.PI + 0.3;
      hp.add(b); break;
    }
    case 'earmuffs':
      for (const sx of [1, -1]) {
        const m = inked(G.sphere(r * 0.3, 12, 8), s.accent, { outline: 0.006 });
        m.position.set(sx * r * 1.02, hy, 0); hp.add(m);
      }
      { const band = inked(G.torus(r * 1.03, 0.012, 20, ), s.accent, { outline: 0.004 }); band.position.y = hy; band.rotation.y = Math.PI / 2; hp.add(band); }
      break;
    case 'hoodVeil': {
      const veil = inked(new THREE.SphereGeometry(r * 1.3, 22, 14, Math.PI * 0.7, Math.PI * 1.6, 0, Math.PI * 0.75), s.outfit, { outline: 0.01 });
      veil.position.y = hy + 0.01; hp.add(veil);
      const gem = inked(G.octa(0.025), s.accent, { emissive: s.accent, emissiveIntensity: 1, outline: 0.004 });
      gem.position.set(0, hy + r * 0.85, r * 0.75); hp.add(gem); break;
    }
    case 'mask': {
      const m = inked(new THREE.SphereGeometry(r * 1.02, 18, 10, Math.PI * 0.05, Math.PI * 0.9, Math.PI * 0.55, Math.PI * 0.25), '#2a2a3a', { outline: 0.006 });
      m.position.y = hy; hp.add(m); break;
    }

    // ── horns ──
    case 'dragonHorns': case 'impHorns':
      for (const sx of [1, -1]) {
        const g = new THREE.Group();
        g.position.set(sx * r * 0.55, hy + r * 0.7, -r * 0.1);
        g.rotation.set(-0.5, 0, -sx * 0.5);
        const len = part === 'impHorns' ? 0.08 : chibi ? 0.1 : 0.14;
        const a = inked(G.cone(0.03, len, 8), part === 'impHorns' ? s.accent : s.trim, { outline: 0.006 });
        a.position.y = len / 2;
        const b = inked(G.cone(0.018, len * 0.8, 8), part === 'impHorns' ? s.accent : s.trim, { outline: 0.005 });
        b.position.set(0, len * 0.95, -0.02); b.rotation.x = -0.7;
        g.add(a); if (part === 'dragonHorns') g.add(b);
        hp.add(g);
      }
      break;

    // ── outfit ──
    case 'robe': case 'dress': {
      const dress = part === 'dress';
      const hipsY = rig.hips.position.y;
      const pts: [number, number][] = dress
        ? [[0.09, 0.0], [0.13, -0.08], [0.2, -0.24], [0.27, -hipsY + 0.02], [0.0, -hipsY + 0.02]]
        : [[0.095, 0.0], [0.12, -0.1], [0.16, -0.25], [0.18, -hipsY + 0.02], [0.0, -hipsY + 0.02]];
      const key = `${part}${chibi ? 'c' : ''}`;
      const skirt = inked(G.lathe(key, chibi ? pts.map(([x, y]) => [x * 0.9 + 0.01, Math.max(y, -hipsY + 0.02)] as [number, number]) : pts, 20), s.outfit, { outline: 0.01 });
      skirt.position.y = 0.04;
      skirt.scale.z = 0.85;
      rig.hips.add(skirt);
      const hem = inked(G.torus(dress ? 0.265 : 0.177, 0.012, 28), s.trim, { outline: 0.004 });
      hem.rotation.x = Math.PI / 2; hem.scale.y = 0.85; hem.position.y = -hipsY + 0.08;
      if (!chibi) rig.hips.add(hem);
      if (dress) {
        const sash = inked(G.cone(0.08, 0.3, 4), s.accent, { outline: 0.005 });
        sash.position.set(0, -0.15, 0.11); sash.rotation.x = Math.PI; sash.scale.z = 0.2;
        rig.hips.add(sash);
      }
      break;
    }
    case 'armor': {
      for (const [arm, sx] of [[rig.armL, 1], [rig.armR, -1]] as const) {
        const pauld = inked(G.sphere(0.07, 12, 8, ), s.trim, { outline: 0.008 });
        pauld.scale.set(1.2, 0.7, 1.1); pauld.position.set(sx * 0.01, 0.01, 0);
        const spike = inked(G.cone(0.02, 0.07, 6), s.accent, { outline: 0.004 });
        spike.position.set(sx * 0.04, 0.05, 0); spike.rotation.z = -sx * 0.6;
        arm.add(pauld, spike);
      }
      const plate = inked(G.sphere(0.1, 14, 10), s.accent, { outline: 0.008 });
      plate.scale.set(1.05, 0.9, 0.45); plate.position.set(0, 0.22, 0.05);
      rig.torso.add(plate);
      break;
    }
    case 'towerArmor': {
      const plate = inked(G.cyl(0.15, 0.13, 0.22, 8), s.outfit, { outline: 0.01 });
      plate.position.y = 0.16; plate.scale.z = 0.85;
      rig.torso.add(plate);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const merlon = inked(G.box(0.05, 0.06, 0.05), s.trim, { outline: 0.006 });
        merlon.position.set(Math.sin(a) * 0.14, 0.3, Math.cos(a) * 0.12);
        merlon.rotation.y = a;
        rig.torso.add(merlon);
      }
      for (const arm of [rig.armL, rig.armR]) {
        const g = inked(G.cyl(0.05, 0.045, 0.1, 8), s.trim, { outline: 0.006 });
        g.position.y = -0.17; arm.add(g);
      }
      break;
    }
    case 'cape': {
      const cape = new THREE.Group();
      cape.position.set(0, 0.3, -0.07);
      const cloth = inked(G.lathe('cape', [[0.0, 0], [0.12, -0.02], [0.18, -0.35], [0.24, -0.72], [0.0, -0.72]], 16), s.accent, { outline: 0.01 });
      cloth.scale.set(1, 1, 0.25);
      cloth.position.z = -0.03;
      const lining = inked(G.lathe('capeL', [[0.0, 0], [0.11, -0.02], [0.17, -0.35], [0.23, -0.7], [0.0, -0.7]], 16), s.trim, { outline: 0 });
      lining.scale.set(1, 1, 0.2); lining.position.z = -0.015;
      cape.add(cloth, lining);
      rig.torso.add(cape);
      rig.capes.push(cape);
      break;
    }
    case 'scepter': {
      const g = new THREE.Group();
      const rod = inked(G.cyl(0.022, 0.026, 0.72, 8), '#f5d76e', { outline: 0.008 });
      rod.position.y = 0.24;
      const ring = inked(G.torus(0.09, 0.02, 18), '#f5d76e', { outline: 0.006 });
      ring.position.y = 0.66;
      const gem = inked(G.octa(0.08), s.accent, { emissive: s.accent, emissiveIntensity: 0.9, outline: 0.008 });
      gem.position.y = 0.66;
      const tip = inked(G.octa(0.035), '#ffffff', { emissive: '#ffffff', emissiveIntensity: 1, outline: 0.005 });
      tip.position.y = 0.8;
      g.add(rod, ring, gem, tip);
      g.position.z = 0.06; g.rotation.x = -0.15;
      rig.floaters.push({ o: gem, base: gem.position.clone(), ph: 0.5 });
      rig.handR.add(g);
      break;
    }
    case 'hardhat': {
      const dome = inked(new THREE.SphereGeometry(r * 1.08, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), s.accent, { outline: 0.01 });
      dome.position.y = hy + r * 0.12;
      const brim = inked(G.cyl(r * 1.25, r * 1.25, 0.018, 20), s.accent, { outline: 0.006 });
      brim.position.set(0, hy + r * 0.14, r * 0.12);
      hp.add(dome, brim);
      break;
    }
    case 'hammer': {
      const g = new THREE.Group();
      const handle = inked(G.cyl(0.014, 0.016, 0.42, 8), s.trim, { outline: 0.005 });
      handle.position.y = 0.12;
      const head = inked(G.box(0.24, 0.12, 0.12), '#9aa4ae', { outline: 0.01 });
      head.position.y = 0.36;
      g.add(handle, head);
      g.rotation.x = 0.4;
      rig.handR.add(g);
      break;
    }
    case 'pencil': {
      const g = new THREE.Group();
      const shaft = inked(G.cyl(0.03, 0.03, 0.5, 6), '#ffcc00', { outline: 0.006 });
      shaft.position.y = 0.2;
      const wood = inked(G.cone(0.03, 0.08, 6), '#f3c99a', { outline: 0.004 });
      wood.position.y = -0.09; wood.rotation.x = Math.PI;
      const lead = inked(G.cone(0.011, 0.03, 6), '#222222', { outline: 0 });
      lead.position.y = -0.14; lead.rotation.x = Math.PI;
      const eraser = inked(G.cyl(0.031, 0.031, 0.05, 8), '#ff8fb0', { outline: 0.004 });
      eraser.position.y = 0.47;
      g.add(shaft, wood, lead, eraser);
      g.rotation.x = 0.3;
      rig.handR.add(g);
      break;
    }
    case 'headband': {
      const band = inked(G.torus(r * 1.0, 0.022, 24), s.accent, { outline: 0.005 });
      band.rotation.x = Math.PI / 2; band.position.y = hy + r * 0.25;
      const t1 = inked(G.box(0.03, 0.16, 0.012), s.accent, { outline: 0.004 });
      t1.position.set(0.03, hy + r * 0.1, -r * 1.05); t1.rotation.set(0.6, 0, 0.3);
      const t2 = inked(G.box(0.03, 0.14, 0.012), s.accent, { outline: 0.004 });
      t2.position.set(-0.03, hy + r * 0.05, -r * 1.05); t2.rotation.set(0.7, 0, -0.2);
      hp.add(band, t1, t2);
      rig.capes.push(t1, t2);
      break;
    }
    case 'scarf': {
      const sc = inked(G.torus(0.065, 0.025, 16), s.accent, { outline: 0.006 });
      sc.rotation.x = Math.PI / 2; sc.position.y = chibi ? 0.17 : 0.33;
      const tailEnd = inked(G.box(0.05, 0.18, 0.015), s.accent, { outline: 0.005 });
      tailEnd.position.set(0.05, chibi ? 0.1 : 0.24, -0.08); tailEnd.rotation.set(0.5, 0, 0.3);
      rig.torso.add(sc, tailEnd);
      rig.capes.push(tailEnd);
      break;
    }
    case 'furCollar': {
      const f = inked(G.torus(0.09, 0.04, 16), '#f4f8ff', { outline: 0.006 });
      f.rotation.x = Math.PI / 2; f.position.y = chibi ? 0.16 : 0.31;
      rig.torso.add(f); break;
    }

    // ── held / floating items ──
    case 'staffStar': case 'staffOrb': {
      const staff = new THREE.Group();
      const pole = inked(G.cyl(0.012, 0.014, 0.85, 8), '#6b4a2a', { outline: 0.005 });
      pole.position.y = 0.15;
      staff.add(pole);
      const headObj = part === 'staffStar'
        ? inked(G.octa(0.06), s.accent, { emissive: s.accent, emissiveIntensity: 1, outline: 0.006 })
        : inked(G.sphere(0.05, 14, 10), s.accent, { emissive: s.accent, emissiveIntensity: 1.2, outline: 0.006 });
      headObj.position.y = 0.6;
      const ring = inked(G.torus(0.07, 0.008, 18), s.trim, { outline: 0.003 });
      ring.position.y = 0.6;
      staff.add(headObj, ring);
      rig.floaters.push({ o: ring, base: ring.position.clone(), ph: 1 });
      rig.handR.add(staff);
      break;
    }
    case 'wand': {
      const w = inked(G.cyl(0.006, 0.009, 0.14, 6), '#6b4a2a', { outline: 0.003 });
      w.position.y = 0.05; w.rotation.x = 0.6;
      const tip = inked(G.octa(0.02), s.accent, { emissive: s.accent, emissiveIntensity: 1.2, outline: 0.003 });
      tip.position.set(0, 0.11, 0.06);
      rig.handR.add(w, tip); break;
    }
    case 'sword': {
      const sw = new THREE.Group();
      const blade = inked(G.box(0.02, 0.36, 0.006), '#dfe7f2', { outline: 0.004, emissive: s.accent, emissiveIntensity: 0.2 });
      blade.position.y = 0.2;
      const guard = inked(G.box(0.09, 0.015, 0.02), s.trim, { outline: 0.004 });
      guard.position.y = 0.02;
      sw.add(blade, guard);
      sw.rotation.x = 1.2;
      rig.handR.add(sw); break;
    }
    case 'lance': {
      const l = new THREE.Group();
      const shaft = inked(G.cyl(0.012, 0.02, 0.8, 8), s.trim, { outline: 0.004 });
      shaft.position.y = 0.3;
      const tip = inked(G.cone(0.035, 0.16, 6), s.accent === '#e9f6ff' ? '#bfe8ff' : s.accent, { outline: 0.005, emissive: s.accent, emissiveIntensity: 0.4 });
      tip.position.y = 0.78;
      l.add(shaft, tip);
      l.rotation.x = 1.0;
      rig.handR.add(l); break;
    }
    case 'shield': {
      const sh = inked(G.cyl(0.13, 0.13, 0.02, 6), s.trim, { outline: 0.008 });
      sh.rotation.x = Math.PI / 2; sh.position.set(0.02, 0.0, 0.06);
      const boss = inked(G.sphere(0.05, 10, 8), s.accent, { outline: 0.005, emissive: s.accent, emissiveIntensity: 0.4 });
      boss.scale.z = 0.5; boss.position.set(0.02, 0, 0.075);
      rig.handL.add(sh, boss); break;
    }
    case 'floatingTome': case 'giantTome': {
      const big = part === 'giantTome';
      const book = new THREE.Group();
      const cover = inked(G.box(big ? 0.2 : 0.14, big ? 0.26 : 0.18, 0.05), s.accent, { outline: 0.006 });
      const pages = inked(G.box(big ? 0.19 : 0.13, big ? 0.24 : 0.165, 0.052), '#fff6e0', { outline: 0 });
      pages.position.x = 0.006;
      const emblem = inked(G.octa(0.025), s.trim, { emissive: s.trim, emissiveIntensity: 1, outline: 0.003 });
      emblem.position.z = 0.03;
      book.add(cover, pages, emblem);
      if (big) { book.position.set(0, 0, 0.1); rig.handL.add(book); }
      else {
        book.position.set(0.3, 0.9, 0.1); book.rotation.set(0.3, -0.6, 0.1);
        rig.body.add(book); rig.floaters.push({ o: book, base: book.position.clone(), ph: 2 });
      }
      break;
    }
    case 'potion': {
      const p = inked(G.sphere(0.04, 12, 10), s.accent, { emissive: s.accent, emissiveIntensity: 0.8, outline: 0.004, opacity: 0.85 });
      const neck = inked(G.cyl(0.012, 0.015, 0.04, 8), '#fff6e0', { outline: 0.003 });
      neck.position.y = 0.05;
      p.add(neck); p.position.y = -0.01;
      rig.handL.add(p); break;
    }
    case 'iceShards': case 'shadowWisps': {
      const n = part === 'iceShards' ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const o = part === 'iceShards'
          ? inked(G.octa(0.04), '#bfe8ff', { emissive: '#57b7ff', emissiveIntensity: 0.6, outline: 0.004, opacity: 0.9 })
          : inked(G.sphere(0.03, 8, 6), s.trim, { emissive: s.trim, emissiveIntensity: 1.5, outline: 0 });
        if (part === 'iceShards') o.scale.y = 2;
        const a = (i / n) * Math.PI * 2;
        o.position.set(Math.cos(a) * 0.32, 0.5 + i * 0.12, Math.sin(a) * 0.25);
        rig.body.add(o);
        rig.floaters.push({ o, base: o.position.clone(), ph: i * 1.7 });
      }
      break;
    }
    case 'eggShell': {
      const shell = inked(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), '#fff3e0', { outline: 0.006 });
      shell.position.y = 0.12; shell.scale.set(1.05, 1, 1);
      rig.body.add(shell);
      for (let i = 0; i < 6; i++) {
        const zig = inked(G.cone(0.03, 0.05, 3), '#fff3e0', { outline: 0.004 });
        const a = (i / 6) * Math.PI * 2;
        zig.position.set(Math.sin(a) * 0.145, 0.165, Math.cos(a) * 0.145);
        rig.body.add(zig);
      }
      break;
    }

    // ── draconic anatomy ──
    case 'dragonWings':
      addWings(rig, rig.torso, v3(0, 0.25, -0.08), 0.42, 0.34, s.accent, s.trim, 4); break;
    case 'dragonWingsSmall':
      addWings(rig, rig.torso, v3(0, 0.12, -0.07), 0.2, 0.16, s.accent, s.trim, 3); break;
    case 'dragonTail':
      addTail(rig, rig.hips, v3(0, -0.02, -0.08), chibi ? 0.3 : 0.5, chibi ? 0.045 : 0.05, s.accent === '#1a0d12' ? s.outfit : s.accent, s.trim); break;
  }
}

// ───────────────────────── mounts ─────────────────────────

function buildMount(ctx: Ctx, kind: string) {
  const { s, rig } = ctx;
  const m = new THREE.Group();
  m.scale.setScalar(1.35);
  rig.body.add(m);
  const palette = {
    wyvern: { body: '#3a0f18', belly: '#f5c04a', wing: '#d61f3c', eye: '#ffcf4a' },
    griffin: { body: '#d9b27a', belly: '#ffffff', wing: '#f6f2ea', eye: '#3a7bff' },
    wolf: { body: '#eef6ff', belly: '#bfe8ff', wing: '#bfe8ff', eye: '#57b7ff' },
    nightmare: { body: '#1a1426', belly: '#2a1a40', wing: '#7a3cff', eye: '#3cffd2' },
    horse: { body: '#fbfbf7', belly: '#e9e9e2', wing: '#222222', eye: '#111111' },
  }[kind]!;

  const bodyY = 0.36;
  const torso = inked(G.capsule(0.13, 0.3), palette.body, { outline: 0.012 });
  torso.rotation.x = Math.PI / 2; torso.position.y = bodyY;
  const belly = inked(G.capsule(0.1, 0.24), palette.belly, { outline: 0 });
  belly.rotation.x = Math.PI / 2; belly.position.set(0, bodyY - 0.05, 0);
  m.add(torso, belly);
  // saddle
  const saddle = inked(G.cyl(0.11, 0.12, 0.04, 12), s.accent, { outline: 0.006 });
  saddle.position.y = bodyY + 0.12;
  m.add(saddle);

  // legs
  const legs: [number, number, number][] = [[0.08, 0.17, 0], [-0.08, 0.17, Math.PI], [0.08, -0.17, Math.PI], [-0.08, -0.17, 0]];
  for (const [x, z, ph] of kind === 'wyvern' ? legs.slice(2) : legs) {
    const g = new THREE.Group();
    g.position.set(x, bodyY - 0.05, z);
    const leg = inked(G.capsule(0.035, 0.2), palette.body, { outline: 0.008 });
    leg.position.y = -0.14;
    const paw = inked(G.sphere(0.045, 10, 8), kind === 'griffin' && z > 0 ? '#e0a030' : palette.belly, { outline: 0.006 });
    paw.scale.set(1, 0.6, 1.3); paw.position.set(0, -0.27, 0.02);
    g.add(leg, paw);
    m.add(g);
    rig.mountLegs.push({ g, phase: ph });
  }

  // neck + head
  const head = new THREE.Group();
  head.position.set(0, bodyY + 0.12, 0.25);
  const neck = inked(G.capsule(0.06, kind === 'wolf' ? 0.06 : 0.16), palette.body, { outline: 0.008 });
  neck.rotation.x = 0.6; neck.position.set(0, 0.02, -0.02);
  head.add(neck);
  const skull = inked(G.sphere(0.085, 14, 10), palette.body, { outline: 0.01 });
  skull.position.set(0, 0.12, 0.06);
  head.add(skull);
  const snoutColor = kind === 'griffin' ? '#e0a030' : palette.body;
  const snout = inked(G.cone(kind === 'griffin' ? 0.04 : 0.055, kind === 'griffin' ? 0.1 : 0.14, 8), snoutColor, { outline: 0.006 });
  snout.rotation.x = Math.PI / 2; snout.position.set(0, 0.1, 0.17);
  head.add(snout);
  for (const sx of [1, -1]) {
    const eye = inked(G.sphere(0.017, 8, 6), palette.eye, { emissive: palette.eye, emissiveIntensity: 1.2, outline: 0.004 });
    eye.position.set(sx * 0.055, 0.15, 0.11);
    head.add(eye);
    const ear = inked(G.cone(0.03, 0.09, 4), kind === 'wyvern' ? '#f5c04a' : palette.body, { outline: 0.005 });
    ear.position.set(sx * 0.05, 0.22, 0.02); ear.rotation.set(kind === 'wyvern' ? -0.8 : -0.2, 0, -sx * 0.3);
    head.add(ear);
  }
  if (kind === 'nightmare' || kind === 'wolf' || kind === 'horse') {
    for (let i = 0; i < 4; i++) {
      const mane = inked(G.cone(0.035, 0.12, 5), kind === 'nightmare' || kind === 'horse' ? palette.wing : '#ffffff', { outline: 0.004, emissive: kind === 'nightmare' ? palette.wing : undefined, emissiveIntensity: 0.8 });
      mane.position.set(0, 0.17 - i * 0.05, -0.04 - i * 0.04); mane.rotation.x = -0.9;
      head.add(mane);
    }
  }
  m.add(head);
  rig.mountHead = head;

  // wings / tail
  if (kind === 'wyvern' || kind === 'griffin') addWings(rig, m, v3(0, bodyY + 0.1, 0.02), 0.5, 0.36, palette.wing, palette.body, kind === 'wyvern' ? 4 : 5);
  if (kind === 'wyvern') addTail(rig, m, v3(0, bodyY, -0.22), 0.5, 0.06, palette.body, palette.wing);
  else {
    const tail = new THREE.Group();
    tail.position.set(0, bodyY + 0.03, -0.24);
    const t = inked(G.cone(kind === 'wolf' ? 0.06 : 0.04, 0.26, 8), kind === 'nightmare' || kind === 'horse' ? palette.wing : palette.body, { outline: 0.006 });
    t.rotation.x = -Math.PI / 2 - 0.5; t.position.z = -0.1;
    tail.add(t);
    m.add(tail);
    rig.tail.push(tail);
  }

  // rider sits on the saddle
  rig.sitting = true;
  rig.hips.position.y = (bodyY + 0.2) * 1.35;
  rig.hips.position.z = -0.02;
  rig.legL.rotation.set(-1.2, 0, 0.5);
  rig.legR.rotation.set(-1.2, 0, -0.5);
  rig.height = 1.2;
}

// ───────────────────────── blocky (voxel) props for the stickman set ─────────────────────────
function buildVoxelPart(ctx: Ctx, part: string): boolean {
  const { s, rig } = ctx;
  const hp = rig.headPivot;
  const r = hp.userData.headR as number;
  const hy = hp.userData.headY as number;
  const top = hy + r;
  const gold = '#f2c230', gem = s.accent;
  switch (part) {
    case 'crown': {
      const g = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.add(block(0.08, 0.07, 0.08, gold, Math.sin(a) * r * 0.7, 0, Math.cos(a) * r * 0.7));
        if (i % 2 === 0) g.add(block(0.05, 0.07, 0.05, gold, Math.sin(a) * r * 0.7, 0.07, Math.cos(a) * r * 0.7));
      }
      g.add(block(0.06, 0.06, 0.03, gem, 0, 0.01, r * 0.78, true));
      g.position.y = top - 0.03;
      hp.add(g);
      return true;
    }
    case 'tiara': {
      const g = new THREE.Group();
      for (let i = -3; i <= 3; i++) g.add(block(0.05, 0.04, 0.04, gold, i * 0.045, Math.abs(i) * -0.012, r * 0.92 - Math.abs(i) * 0.018));
      g.add(block(0.06, 0.06, 0.03, gem, 0, 0.04, r * 0.95, true));
      g.position.y = hy + r * 0.62;
      hp.add(g);
      return true;
    }
    case 'scepter': {
      const g = new THREE.Group();
      for (let i = 0; i < 7; i++) g.add(block(0.05, 0.09, 0.05, i % 3 === 2 ? '#d99a1e' : gold, 0, -0.05 + i * 0.09, 0));
      const head = block(0.13, 0.13, 0.13, gem, 0, 0.66, 0, true);
      head.rotation.set(Math.PI / 4, 0, Math.PI / 4);
      g.add(head, block(0.11, 0.035, 0.035, gold, 0, 0.56, 0), block(0.035, 0.035, 0.11, gold, 0, 0.56, 0));
      rig.floaters.push({ o: head, base: head.position.clone(), ph: 0.4 });
      g.position.z = 0.06; g.rotation.x = -0.15;
      rig.handR.add(g);
      return true;
    }
    case 'hardhat': {
      const g = blocks([
        [r * 2.0, r * 0.75, r * 2.0, s.accent, 0, 0, 0],
        [r * 2.3, 0.04, r * 2.5, s.accent, 0, -r * 0.36, r * 0.12],
        [r * 0.5, r * 0.3, r * 2.05, '#e0a800', 0, r * 0.2, 0],
      ]);
      g.position.y = hy + r * 0.55;
      hp.add(g);
      return true;
    }
    case 'hammer': {
      const g = blocks([
        [0.05, 0.46, 0.05, '#8a5a2b', 0, 0.14, 0],
        [0.26, 0.13, 0.13, '#9aa4ae', 0, 0.38, 0],
        [0.07, 0.09, 0.09, '#6f7a85', 0.15, 0.38, 0],
      ]);
      g.rotation.x = 0.4;
      rig.handR.add(g);
      return true;
    }
    case 'pencil': {
      const g = blocks([
        [0.07, 0.44, 0.07, '#ffcc00', 0, 0.18, 0],
        [0.075, 0.08, 0.075, '#ff8fb0', 0, 0.44, 0],
        [0.075, 0.03, 0.075, '#c0c6cc', 0, 0.39, 0],
        [0.06, 0.06, 0.06, '#f3c99a', 0, -0.07, 0],
        [0.035, 0.05, 0.035, '#222222', 0, -0.12, 0],
      ]);
      g.rotation.x = 0.3;
      rig.handR.add(g);
      return true;
    }
    case 'wizardHat': {
      const g = new THREE.Group();
      g.add(block(r * 2.7, 0.04, r * 2.7, s.outfit, 0, 0, 0));
      const tiers = [1.6, 1.25, 0.95, 0.65, 0.4];
      tiers.forEach((w, i) => g.add(block(r * w, 0.09, r * w, s.outfit, i * 0.012, 0.065 + i * 0.09, -i * 0.01)));
      g.add(block(r * 1.62, 0.04, r * 1.62, gold, 0, 0.04, 0));
      g.position.y = top - r * 0.3;
      hp.add(g);
      return true;
    }
    case 'lance': {
      const g = new THREE.Group();
      for (let i = 0; i < 8; i++) g.add(block(0.045, 0.1, 0.045, '#8a5a2b', 0, -0.1 + i * 0.1, 0));
      g.add(block(0.1, 0.04, 0.1, '#c0c6cc', 0, 0.68, 0), block(0.07, 0.08, 0.07, '#e4e8ec', 0, 0.74, 0), block(0.04, 0.08, 0.04, '#ffffff', 0, 0.81, 0));
      g.rotation.x = 1.0;
      rig.handR.add(g);
      return true;
    }
    case 'cape': {
      const cape = new THREE.Group();
      cape.position.set(0, 0.29, -0.06);
      cape.add(block(0.3, 0.56, 0.03, s.accent, 0, -0.28, -0.02), block(0.32, 0.05, 0.035, s.trim, 0, -0.01, -0.02));
      rig.torso.add(cape);
      rig.capes.push(cape);
      return true;
    }
    case 'mount:horse': {
      buildBlockHorse(ctx);
      return true;
    }
    case 'sword': case 'goldSword': {
      // stepped pixel blade; crystal-blue for the knight, gold for the king
      const blade = part === 'sword' ? ['#5fe0e6', '#9ff3f5', '#2fb7c2'] : ['#f2c230', '#ffe27a', '#c99412'];
      const g = new THREE.Group();
      g.add(block(0.045, 0.12, 0.045, '#6b4a2a', 0, 0, 0), block(0.16, 0.045, 0.06, part === 'sword' ? '#3a3a3a' : '#c99412', 0, 0.08, 0));
      for (let i = 0; i < 6; i++) g.add(block(0.06, 0.07, 0.03, blade[i % 3 === 1 ? 1 : 0], 0, 0.14 + i * 0.07, 0));
      g.add(block(0.03, 0.05, 0.025, blade[1], 0, 0.58, 0), block(0.02, 0.4, 0.032, blade[2], 0.018, 0.31, 0));
      g.rotation.x = part === 'sword' ? 1.1 : 0.25;
      rig.handR.add(g);
      return true;
    }
    case 'pickaxe': {
      const g = new THREE.Group();
      for (let i = 0; i < 6; i++) g.add(block(0.045, 0.08, 0.045, '#8a5a2b', 0, -0.04 + i * 0.08, 0));
      const head: [number, number][] = [[-0.15, 0.36], [-0.1, 0.41], [-0.05, 0.44], [0, 0.45], [0.05, 0.44], [0.1, 0.41], [0.15, 0.36]];
      head.forEach(([x, y], i) => g.add(block(0.055, 0.055, 0.05, i === 0 || i === 6 ? '#2fb7c2' : '#5fe0e6', x, y, 0)));
      g.rotation.x = 0.45;
      rig.handR.add(g);
      return true;
    }
    case 'potion': {
      const g = blocks([
        [0.12, 0.12, 0.12, '#cfeeff', 0, 0, 0],
        [0.09, 0.08, 0.09, s.accent, 0, -0.012, 0, true],
        [0.05, 0.05, 0.05, '#cfeeff', 0, 0.085, 0],
        [0.055, 0.035, 0.055, '#8a5a2b', 0, 0.125, 0],
      ]);
      g.position.set(0, 0.03, 0.04);
      rig.handR.add(g);
      return true;
    }
    case 'helmet': {
      const iron = s.accent, dark = '#8b949c';
      const g = blocks([
        [r * 2.1, r * 0.45, r * 2.1, iron, 0, r * 0.86, 0],
        [r * 2.15, r * 0.7, r * 0.25, iron, 0, r * 0.12, -r * 0.98],
        [r * 0.25, r * 0.7, r * 1.6, iron, r * 1.0, r * 0.15, -r * 0.2],
        [r * 0.25, r * 0.7, r * 1.6, iron, -r * 1.0, r * 0.15, -r * 0.2],
        [r * 2.15, r * 0.12, r * 0.2, dark, 0, r * 0.32, r * 0.98],
      ]);
      g.position.y = hy;
      hp.add(g);
      return true;
    }
  }
  return false;
}

/** Original chunky block horse: chestnut coat, dark mane, white blaze, red saddle. */
function buildBlockHorse({ rig }: Ctx) {
  const coat = '#b07a45', mane = '#3b2a1e', hoof = '#2b2b2b', blaze = '#f2efe6', saddle = '#8a3b2b';
  const m = new THREE.Group();
  rig.body.add(m);
  const bodyY = 0.46;
  m.add(block(0.28, 0.26, 0.62, coat, 0, bodyY, 0));
  m.add(block(0.3, 0.06, 0.24, saddle, 0, bodyY + 0.15, -0.02), block(0.31, 0.12, 0.05, saddle, 0, bodyY + 0.07, -0.02));
  for (const [x, z, ph] of [[0.09, 0.22, 0], [-0.09, 0.22, Math.PI], [0.09, -0.22, Math.PI], [-0.09, -0.22, 0]] as const) {
    const g = new THREE.Group();
    g.position.set(x, bodyY - 0.12, z);
    g.add(block(0.09, 0.26, 0.09, coat, 0, -0.13, 0), block(0.095, 0.08, 0.095, z > 0 && x > 0 ? blaze : hoof, 0, -0.3, 0));
    m.add(g);
    rig.mountLegs.push({ g, phase: ph });
  }
  const head = new THREE.Group();
  head.position.set(0, bodyY + 0.12, 0.3);
  const neck = block(0.15, 0.32, 0.16, coat, 0, 0.1, 0);
  neck.rotation.x = 0.45;
  head.add(neck);
  const skull = new THREE.Group();
  skull.position.set(0, 0.27, 0.1);
  skull.add(block(0.16, 0.15, 0.3, coat, 0, 0, 0.05), block(0.05, 0.02, 0.2, blaze, 0, 0.08, 0.08));
  skull.add(block(0.04, 0.04, 0.04, '#111111', 0.083, 0.03, 0.02), block(0.04, 0.04, 0.04, '#111111', -0.083, 0.03, 0.02));
  skull.add(block(0.045, 0.07, 0.03, coat, 0.05, 0.1, -0.06), block(0.045, 0.07, 0.03, coat, -0.05, 0.1, -0.06));
  skull.add(block(0.17, 0.05, 0.08, '#6b4a2a', 0, -0.05, 0.17));
  head.add(skull);
  for (let i = 0; i < 4; i++) head.add(block(0.06, 0.07, 0.07, mane, 0, 0.04 + i * 0.07, -0.08 + i * 0.03));
  m.add(head);
  rig.mountHead = head;
  const tail = new THREE.Group();
  tail.position.set(0, bodyY + 0.08, -0.31);
  const t = block(0.07, 0.3, 0.07, mane, 0, -0.14, -0.04);
  t.rotation.x = 0.35;
  tail.add(t);
  m.add(tail);
  rig.tail.push(tail);
  rig.sitting = true;
  rig.hips.position.y = bodyY + 0.24;
  rig.hips.position.z = -0.02;
  rig.legL.rotation.set(-1.2, 0, 0.6);
  rig.legR.rotation.set(-1.2, 0, -0.6);
  rig.height = 1.2;
}
