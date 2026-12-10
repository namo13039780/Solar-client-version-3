// Client side of the frozen pond and SCP-5650: the ice / whirlpool, the underwater reef, the boss
// fish and its tricks, the fishing rod's giant fish, and the Christmas map's falling snow.
import * as THREE from 'three';
import { BOSS, ROD_T, POND } from './config.js';
import { REEF, PROPS, pond, MAPS, mapIndex } from './world.js';
import { makeFish } from './fish.js';
import { makeProp, glowTexture } from './props.js';
import { eatRise } from './server.js';
import { sfx } from './fx.js';

const canvasTex = (w, h, draw, repeat) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
};
let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const add = THREE.AdditiveBlending;

function labelSprite() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(4.8, 1.2, 1);
  s.userData.set = (text, bg) => {
    if (s.userData.text === text + bg) return;
    s.userData.text = text + bg;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 512, 128);
    x.fillStyle = bg; x.beginPath(); x.roundRect(6, 14, 500, 100, 40); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 256, 66, 480);
    t.needsUpdate = true;
  };
  return s;
}

export class LairView {
  constructor(game) {
    this.g = game; this.scene = game.scene;
    this.reef = this.buildReef();
    this.reef.visible = false;
    this.scene.add(this.reef);
    // the boss
    this.fish = makeFish({ glow: 0.28 });
    this.fish.group.scale.setScalar(BOSS.length);
    this.fish.group.visible = false;
    this.reef.add(this.fish.group);
    this.boss = { pos: new THREE.Vector3(REEF.x, BOSS.y, REEF.z), ry: 0, roll: 0, seen: false, flash: 0, key: '', done: {} };
    this.template = makeFish({ glow: 0.3 });   // shared geometry for sardines and the reef's little fish
    // telegraphs on the reef floor
    const red = (op) => new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide });
    this.sector = new THREE.Group();
    const sec = new THREE.Mesh(new THREE.RingGeometry(1.2, BOSS.swipe.radius, 40, 1, -1.75, 3.5), red(0.35));
    sec.rotation.x = -Math.PI / 2; sec.position.y = 0.06; this.sector.add(sec);
    this.sector.visible = false; this.reef.add(this.sector);
    this.flopRing = new THREE.Group();
    const fr = new THREE.Mesh(new THREE.RingGeometry(BOSS.flop.radius * 0.88, BOSS.flop.radius, 48), red(0.6));
    const fd = new THREE.Mesh(new THREE.CircleGeometry(BOSS.flop.radius, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    for (const m of [fr, fd]) { m.rotation.x = -Math.PI / 2; m.position.y = 0.07; this.flopRing.add(m); }
    this.flopRing.visible = false; this.reef.add(this.flopRing);
    // Godzilla beam
    const bm = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.85, blending: add, depthWrite: false });
    this.beam = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 70, 16, 1, true), bm); core.rotation.x = Math.PI / 2; core.position.z = 35;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.6, 70, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x2a7bff, transparent: true, opacity: 0.35, blending: add, depthWrite: false }));
    outer.rotation.x = Math.PI / 2; outer.position.z = 35;
    this.beam.add(core, outer); this.beam.visible = false; this.reef.add(this.beam);

    this.bubbles = new Map();
    this.rods = new Map();
    this.drops = [];
    this.snow = this.buildSnow();
    this.scene.add(this.snow);
    this.pondView = null;
  }

  // ---------- the reef (built once; it is the same under every map) ----------
  buildReef() {
    const g = new THREE.Group(), R = REEF.r;
    g.position.set(REEF.x, 0, REEF.z);
    const sand = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#c8b27f'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(255,240,200,0.35)' : 'rgba(120,96,60,0.25)'; x.fillRect(rnd() * w, rnd() * h, 2, 2); }
      x.strokeStyle = 'rgba(150,125,85,0.35)'; x.lineWidth = 3;
      for (let i = 0; i < 9; i++) { x.beginPath(); for (let k = 0; k <= 16; k++) { const px = k / 16 * w, py = i * 30 + Math.sin(k * 0.9 + i) * 6; if (k) x.lineTo(px, py); else x.moveTo(px, py); } x.stroke(); }
    }, 9);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R + 16, 64), new THREE.MeshLambertMaterial({ map: sand }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.015; floor.receiveShadow = true; g.add(floor);
    // dancing light on the sand
    this.caustic = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
      const pts = Array.from({ length: 34 }, () => [rnd() * w, rnd() * h]);
      x.strokeStyle = 'rgba(190,240,255,0.9)'; x.lineWidth = 3; x.shadowColor = '#bff'; x.shadowBlur = 8;
      for (const [ax, ay] of pts) {
        const near = pts.map((p) => [Math.hypot(p[0] - ax, p[1] - ay), p]).sort((a, b) => a[0] - b[0]).slice(1, 4);
        for (const [, [bx, by]] of near) { x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo((ax + bx) / 2 + 10, (ay + by) / 2 - 10, bx, by); x.stroke(); }
      }
    }, 7);
    const cm = new THREE.MeshBasicMaterial({ map: this.caustic, transparent: true, opacity: 0.32, blending: add, depthWrite: false });
    const caus = new THREE.Mesh(new THREE.CircleGeometry(R + 16, 64), cm); caus.rotation.x = -Math.PI / 2; caus.position.y = 0.03; g.add(caus);
    // the water surface far above, seen from below
    this.surfTex = canvasTex(128, 128, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#9ff3ff'); gr.addColorStop(1, '#4fc9f0'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(255,255,255,0.6)'; x.lineWidth = 2;
      for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(rnd() * w, rnd() * h, 6 + rnd() * 18, 0, Math.PI * (0.6 + rnd())); x.stroke(); }
    }, 10);
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ map: this.surfTex, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
    surf.rotation.x = Math.PI / 2; surf.position.y = 30; g.add(surf);
    // light shafts
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: 0.07, blending: add, depthWrite: false, side: THREE.DoubleSide });
    this.shafts = [];
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(1.2 + rnd() * 1.5, 3 + rnd() * 2.5, 34, 12, 1, true), shaftMat);
      const a = rnd() * Math.PI * 2, r = rnd() * R * 0.85;
      s.position.set(Math.sin(a) * r, 15, Math.cos(a) * r); s.rotation.set(0.18, 0, 0.12); g.add(s); this.shafts.push(s);
    }
    // rocky rim with coral and kelp
    const rockM = [0x4d5b66, 0x5d6a5a, 0x3f4a55].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * Math.PI * 2 + rnd() * 0.1, r = R + 1.5 + rnd() * 4, s = 1.6 + rnd() * 2.6;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockM[i % 3]);
      m.position.set(Math.sin(a) * r, s * 0.4, Math.cos(a) * r); m.scale.y = 0.6 + rnd() * 0.9; m.rotation.set(rnd() * 3, rnd() * 3, 0); g.add(m);
      if (i % 3 === 0) {   // tall stone pillars
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.8 + rnd(), 1.6 + rnd(), 6 + rnd() * 8, 7), rockM[(i + 1) % 3]);
        p.position.set(Math.sin(a) * (r + 3), 3, Math.cos(a) * (r + 3)); g.add(p);
      }
    }
    const coralCols = [0xff6f91, 0xffa24c, 0xb76cff, 0xffe066, 0x4dd9c0, 0xff4f6a];
    const coralM = coralCols.map((c) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.18 }));
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, r = i < 36 ? R - 2.5 + rnd() * 4 : 6 + rnd() * (R - 10);
      const x = Math.sin(a) * r, z = Math.cos(a) * r, m = coralM[i % coralM.length], kind = i % 4;
      const c = new THREE.Group(); c.position.set(x, 0, z);
      if (kind === 0) {        // branches
        for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.2 + rnd(), 6), m); b.position.set((rnd() - 0.5) * 0.6, 0.6, (rnd() - 0.5) * 0.6); b.rotation.set((rnd() - 0.5) * 0.9, 0, (rnd() - 0.5) * 0.9); c.add(b); }
      } else if (kind === 1) { // brain coral
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.7 + rnd() * 0.5, 12, 8), m); b.scale.y = 0.6; b.position.y = 0.3; c.add(b);
      } else if (kind === 2) { // fan
        const f = new THREE.Mesh(new THREE.CircleGeometry(1 + rnd() * 0.6, 14, 0, Math.PI), new THREE.MeshLambertMaterial({ color: coralCols[i % 6], side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
        f.rotation.y = rnd() * 3; c.add(f);
      } else {                 // tube sponges
        for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.8 + rnd() * 1.4, 8, 1, true), m); b.position.set((k - 1) * 0.35, 0.6, (rnd() - 0.5) * 0.3); c.add(b); }
      }
      g.add(c);
    }
    this.kelp = [];
    const kelpM = new THREE.MeshLambertMaterial({ color: 0x2f8f4f, side: THREE.DoubleSide });
    for (let i = 0; i < 34; i++) {
      const a = rnd() * Math.PI * 2, r = R - 1 + rnd() * 6, h = 5 + rnd() * 9;
      const k = new THREE.Mesh(new THREE.PlaneGeometry(0.5, h, 1, 8), kelpM);
      k.geometry.translate(0, h / 2, 0);
      k.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); k.rotation.y = rnd() * 3;
      k.userData.ph = rnd() * 6; g.add(k); this.kelp.push(k);
    }
    // rocks inside the reef (their colliders are in world.js)
    for (const p of PROPS) if (p.reef) { const o = makeProp(p); o.position.set(p.x - REEF.x, 0, p.z - REEF.z); g.add(o); }
    // drifting specks and rising bubbles
    const n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (R + 6); pos.set([Math.sin(a) * r, rnd() * 26, Math.cos(a) * r], i * 3); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.specks = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xd8f6ff, size: 0.14, map: glowTexture(), transparent: true, opacity: 0.8, depthWrite: false }));
    g.add(this.specks);
    return g;
  }

  // falling snow around the camera (Christmas map only)
  buildSnow() {
    const n = 1500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 70, Math.random() * 34, (Math.random() - 0.5) * 70], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.28, map: glowTexture(), transparent: true, depthWrite: false }));
    p.frustumCulled = false; p.visible = false;
    return p;
  }

  // ---------- the pond (rebuilt with the map) ----------
  buildPond(parent) {
    this.pondView = null;
    const P = pond();
    if (!P) return;
    const g = new THREE.Group(); g.position.set(P.x, 0, P.z); parent.add(g);
    const ice = canvasTex(256, 256, (x, w, h) => {
      const gr = x.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
      gr.addColorStop(0, '#9fd8f2'); gr.addColorStop(0.75, '#c7ecfa'); gr.addColorStop(1, '#f1fbff');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 1.5;
      for (let i = 0; i < 16; i++) { let px = w / 2 + (rnd() - 0.5) * 140, py = h / 2 + (rnd() - 0.5) * 140; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (rnd() - 0.5) * 50; py += (rnd() - 0.5) * 50; x.lineTo(px, py); } x.stroke(); }
      x.fillStyle = 'rgba(255,255,255,0.9)';
      for (let i = 0; i < 60; i++) x.fillRect(rnd() * w, rnd() * h, 2, 2);
    });
    const iceMesh = new THREE.Mesh(new THREE.CircleGeometry(P.r, 48), new THREE.MeshPhongMaterial({ map: ice, shininess: 90, specular: 0xffffff }));
    iceMesh.rotation.x = -Math.PI / 2; iceMesh.position.y = 0.035; iceMesh.receiveShadow = true; g.add(iceMesh);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(P.r + 0.1, 0.35, 8, 48), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    rim.rotation.x = -Math.PI / 2; rim.scale.z = 0.5; g.add(rim);
    // the whirlpool: water, two spinning foam spirals and a dark eye
    const pool = new THREE.Group(); pool.visible = false; g.add(pool);
    const water = new THREE.Mesh(new THREE.CircleGeometry(P.r, 48), new THREE.MeshPhongMaterial({ color: 0x1b6fa8, shininess: 80, transparent: true, opacity: 0.92 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.32; pool.add(water);
    const spiral = (arms, light) => canvasTex(256, 256, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.translate(w / 2, h / 2);
      for (let a = 0; a < arms; a++) {
        x.strokeStyle = light; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath();
        for (let k = 0; k <= 60; k++) { const t = k / 60, r = 10 + t * 115, th = a / arms * Math.PI * 2 + t * 4.2; const px = Math.cos(th) * r, py = Math.sin(th) * r; if (k) x.lineTo(px, py); else x.moveTo(px, py); }
        x.stroke();
      }
      const gr = x.createRadialGradient(0, 0, 0, 0, 0, 60); gr.addColorStop(0, 'rgba(5,20,40,1)'); gr.addColorStop(1, 'rgba(5,20,40,0)');
      x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 60, 0, 7); x.fill();
    });
    const s1 = new THREE.Mesh(new THREE.CircleGeometry(P.r, 48), new THREE.MeshBasicMaterial({ map: spiral(5, 'rgba(220,245,255,0.75)'), transparent: true, depthWrite: false }));
    const s2 = new THREE.Mesh(new THREE.CircleGeometry(P.r * 0.8, 48), new THREE.MeshBasicMaterial({ map: spiral(3, 'rgba(160,220,255,0.55)'), transparent: true, depthWrite: false }));
    s1.rotation.x = s2.rotation.x = -Math.PI / 2; s1.position.y = 0.34; s2.position.y = 0.36;
    pool.add(s1, s2);
    const label = labelSprite(); label.position.y = 4.2; g.add(label);
    this.pondView = { g, iceMesh, pool, s1, s2, label, P, open: false };
  }

  // ---------- per frame ----------
  update(dt, time, zone) {
    const G = this.g;
    this.reef.visible = zone === 'reef';
    const m = MAPS[mapIndex];
    this.snow.visible = !!m.snow && zone === 'surface';
    if (this.snow.visible) {
      const cp = G.camera.position, a = this.snow.geometry.attributes.position, p = a.array;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] -= dt * (1.4 + (i % 7) * 0.12);
        p[i] += Math.sin(time * 0.7 + i) * dt * 0.4;
        if (p[i + 1] < 0) { p[i + 1] += 34; p[i] = cp.x + (Math.random() - 0.5) * 70; p[i + 2] = cp.z + (Math.random() - 0.5) * 70; }
        if (Math.abs(p[i] - cp.x) > 36) p[i] = cp.x + (Math.random() - 0.5) * 70;
        if (Math.abs(p[i + 2] - cp.z) > 36) p[i + 2] = cp.z + (Math.random() - 0.5) * 70;
      }
      a.needsUpdate = true;
    }
    if (zone === 'reef') {
      this.caustic.offset.set(Math.sin(time * 0.13) * 0.3, time * 0.02);
      this.surfTex.offset.set(time * 0.01, Math.sin(time * 0.1) * 0.1);
      for (const k of this.kelp) k.rotation.x = Math.sin(time * 0.9 + k.userData.ph) * 0.12;
      const sp = this.specks.geometry.attributes.position.array;
      for (let i = 1; i < sp.length; i += 3) { sp[i] += dt * 0.35; if (sp[i] > 26) sp[i] = 0; }
      this.specks.geometry.attributes.position.needsUpdate = true;
    }
    this.updatePond(dt, time, zone);
    this.updateBoss(dt, time, zone);
    this.updateBubbles(dt, time);
    this.updateDrops(dt, time);
    this.updateRods(dt, time);
  }

  updatePond(dt, time, zone) {
    const v = this.pondView, pd = this.g.pd;
    if (!v || !pd) return;
    const [open, ready, n, count] = pd;
    v.iceMesh.visible = !open; v.pool.visible = !!open;
    if (open) { v.s1.rotation.z += dt * 1.6; v.s2.rotation.z += dt * 2.6; }
    const me = this.g.body.p, dme = Math.hypot(me.x - v.P.x, me.z - v.P.z), near = dme < 30 && dme > v.P.r + 1 && zone === 'surface';
    v.label.visible = near;
    if (!near) return;
    if (open) v.label.userData.set(count > 0 ? `🌀 ดำลงใน ${Math.ceil(count)} วิ (${n} คน)` : `🌀 น้ำวน • ยืนในวง ${n}/${POND.minPlayers} คน`, 'rgba(20,90,160,0.85)');
    else if (ready > 0) v.label.userData.set(`❄️ น้ำแข็งแตกได้อีก ${Math.floor(ready / 60)}:${String(ready % 60).padStart(2, '0')}`, 'rgba(60,90,120,0.8)');
    else v.label.userData.set('❄️ วาง TNT บนน้ำแข็ง • บอสปลาอยู่ข้างใต้', 'rgba(30,110,170,0.85)');
    v.label.position.y = 4.2 + Math.sin(time * 2) * 0.12;
  }

  updateBoss(dt, time, zone) {
    const bs = this.g.bs, B = this.boss, f = this.fish;
    f.group.visible = !!bs && zone === 'reef';
    this.sector.visible = this.flopRing.visible = this.beam.visible = false;
    if (!bs) { B.seen = false; return; }
    const tx = bs.p[0] - REEF.x, ty = bs.p[1] + 0.45, tz = bs.p[2] - REEF.z;
    if (!B.seen) { B.pos.set(tx, ty, tz); B.ry = bs.ry; B.seen = true; }
    const k = Math.min(1, dt * 10);
    B.pos.x += (tx - B.pos.x) * k; B.pos.y += (ty - B.pos.y) * k; B.pos.z += (tz - B.pos.z) * k;
    let dr = bs.ry - B.ry; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); B.ry += dr * k;
    B.roll += (bs.rl - B.roll) * k;
    f.group.position.copy(B.pos); f.group.rotation.y = B.ry; f.inner.rotation.z = B.roll;
    // a new trick: forget what the last one already did
    const key = bs.sk + ':' + (bs.sk ? Math.round(time - bs.se) : '');
    if (key !== B.key) { B.key = key; B.done = {}; }
    const e = bs.se, mine = zone === 'reef';
    let amp = 0.05, speed = 1.1, glow = 0, blue = 0;
    f.group.scale.setScalar(BOSS.length);
    switch (bs.sk) {
      case 'swipe': {
        const S = BOSS.swipe;
        if (e < S.windup) {
          amp = 0.1; speed = 0.5;
          this.sector.visible = true; this.sector.position.set(B.pos.x, 0, B.pos.z); this.sector.rotation.y = B.ry + Math.PI / 2;
          this.sector.children[0].material.opacity = 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(time * 18));
        } else { amp = 0.24; speed = 3.2; if (!B.done.swipe) { B.done.swipe = 1; if (mine) { sfx.whoosh(); this.splashRing(B.pos, 0xffffff, BOSS.swipe.radius); } } }
        break;
      }
      case 'bubbles': amp = 0.07; speed = 1.6; if (e > 0.4 && !B.done.burp) { B.done.burp = 1; if (mine) sfx.burp(); } break;
      case 'flop': {
        const S = BOSS.flop;
        amp = 0.11; speed = 3;
        if (bs.sd && e < S.rise + S.fall) {
          this.flopRing.visible = true; this.flopRing.position.set(bs.sd[0] - REEF.x, 0, bs.sd[1] - REEF.z);
          this.flopRing.scale.setScalar(0.35 + 0.65 * Math.min(1, e / (S.rise + S.fall)));
        }
        if (e >= S.rise + S.fall && !B.done.land && bs.sd) {
          B.done.land = 1;
          if (mine) { sfx.thump(); this.g.fx.shake = Math.max(this.g.fx.shake, 0.9); this.splashRing(new THREE.Vector3(bs.sd[0] - REEF.x, 0, bs.sd[1] - REEF.z), 0xd8f4ff, S.radius); }
        }
        break;
      }
      case 'kiss': {
        amp = 0.03; speed = 2;
        const s = 1 + Math.sin(time * 14) * 0.03;
        f.group.scale.set(BOSS.length * s, BOSS.length * s, BOSS.length);
        if (!B.done.suck && mine) { B.done.suck = 1; sfx.suck(); }
        if (mine && e > 0.4 && e < BOSS.kiss.smooch) this.suction(B, time);
        break;
      }
      case 'sardines': amp = 0.09; speed = 2.2; break;
      case 'beam': {
        const S = BOSS.beam;
        amp = 0.02; speed = 0.8; blue = Math.min(1, e / S.charge);
        if (!B.done.charge && mine) { B.done.charge = 1; sfx.beamCharge(); }
        if (e > S.charge && e < S.time) {
          this.beam.visible = true;
          const fw = new THREE.Vector3(Math.sin(B.ry), 0, Math.cos(B.ry));
          this.beam.position.copy(B.pos).addScaledVector(fw, BOSS.head).setY(B.pos.y - 0.4);
          this.beam.rotation.set(0.12, B.ry, 0);
          this.beam.children[0].material.opacity = 0.6 + Math.random() * 0.35;
          if (!B.done.fire && mine) { B.done.fire = 1; sfx.beam(); this.g.flashScreen('#bfe8ff', 1.4); }
          if (mine) this.g.fx.shake = Math.max(this.g.fx.shake, 0.5);
        }
        break;
      }
      case 'die': amp = 0.0; break;
    }
    f.update(time, amp, speed);
    // the camera ended up inside the fish: make it see-through so you can still play
    const cp = this.g.camera.position, fw = { x: Math.sin(B.ry), z: Math.cos(B.ry) };
    const lx = cp.x - REEF.x - B.pos.x, lz = cp.z - REEF.z - B.pos.z, along = Math.max(-BOSS.tail - 2, Math.min(BOSS.head + 1, lx * fw.x + lz * fw.z));
    const side = Math.hypot(lx - fw.x * along, lz - fw.z * along), inside = side < 2.2 && Math.abs(cp.y - B.pos.y + 0.45) < 2.6;
    for (const mt of f.materials) {
      const want = inside ? 0.3 : 1;
      if (mt.opacity !== want) { mt.opacity = want; mt.transparent = want < 1; mt.depthWrite = want === 1; mt.needsUpdate = true; }
    }
    B.flash = Math.max(0, B.flash - dt * 4);
    glow = B.flash;
    for (const mt of f.materials) {
      mt.emissive.setRGB(1 - blue * 0.6, 1 - glow * 0.7 - blue * 0.25, 1 - glow * 0.7);
      mt.emissiveIntensity = 0.28 + glow * 0.6 + blue * 1.1;
    }
  }

  // water streaks pulled into the fish's mouth while it sucks
  suction(B, time) {
    if (Math.random() > 0.5) return;
    const fw = new THREE.Vector3(Math.sin(B.ry), 0, Math.cos(B.ry));
    const mouth = B.pos.clone().addScaledVector(fw, BOSS.head);
    const a = B.ry + (Math.random() - 0.5) * 1.4, d = 6 + Math.random() * 7;
    const from = new THREE.Vector3(B.pos.x + Math.sin(a) * (BOSS.head + d), 0.4 + Math.random() * 3, B.pos.z + Math.cos(a) * (BOSS.head + d));
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true }));
    m.position.copy(from).add(this.reef.position); m.lookAt(mouth.clone().add(this.reef.position));
    const target = mouth.clone().add(this.reef.position);
    this.g.fx.add(m, 0.6, (o, k) => { o.position.lerpVectors(from.clone().add(this.reef.position), target, k * k); o.material.opacity = 1 - k * 0.5; });
  }

  // a flat ring of foam spreading out (tail whip, belly flop)
  splashRing(at, color, radius) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.2, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(at.x + REEF.x, 0.1, at.z + REEF.z);
    this.g.fx.add(m, 0.7, (o, k) => { o.scale.setScalar(1 + k * radius); o.material.opacity = 0.9 * (1 - k); });
    for (let i = 0; i < 16; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
      const a = i / 16 * Math.PI * 2; b.position.set(at.x + REEF.x + Math.sin(a), 0.3, at.z + REEF.z + Math.cos(a));
      const v = new THREE.Vector3(Math.sin(a) * 6, 3 + Math.random() * 3, Math.cos(a) * 6);
      this.g.fx.add(b, 0.9, (o, k, dt) => { o.position.addScaledVector(v, dt); v.multiplyScalar(1 - dt * 1.5); o.material.opacity = 1 - k; });
    }
  }

  // ---------- events from the host ----------
  onFx(m, zone) {
    const G = this.g, fx = G.fx, reef = zone === 'reef';
    switch (m.k) {
      case 'iceBreak': {
        const at = new THREE.Vector3(...m.p);
        sfx.crack(); sfx.splash();
        for (let i = 0; i < 30; i++) {
          const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.4), new THREE.MeshPhongMaterial({ color: 0xd6f3ff, transparent: true, shininess: 100 }));
          const a = Math.random() * Math.PI * 2, r = Math.random() * 5; s.position.set(at.x + Math.sin(a) * r, 0.3, at.z + Math.cos(a) * r);
          const v = new THREE.Vector3(Math.sin(a) * 4, 6 + Math.random() * 6, Math.cos(a) * 4);
          fx.add(s, 1.3, (o, k, dt) => { v.y -= 18 * dt; o.position.addScaledVector(v, dt); o.rotation.x += dt * 9; o.rotation.z += dt * 6; o.material.opacity = 1 - k * k; });
        }
        G.showCenter('🌀 น้ำแข็งแตก! บอสปลาอยู่ข้างล่าง\nยืนในน้ำวน 2 คนขึ้นไปเพื่อดำลงไป', 3);
        break;
      }
      case 'iceHard': {
        const s = m.s;
        fx.floatText(new THREE.Vector3(m.p[0], 1.6, m.p[2]), `❄️ ยังแข็งอยู่ อีก ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, '#bfe9ff');
        sfx.crack(0.4);
        break;
      }
      case 'pondFreeze': {
        sfx.freeze();
        const at = new THREE.Vector3(...m.p);
        for (let i = 0; i < 24; i++) {
          const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
          const a = Math.random() * Math.PI * 2, r = Math.random() * 6; s.position.set(at.x + Math.sin(a) * r, 0.4, at.z + Math.cos(a) * r);
          fx.add(s, 1.2, (o, k, dt) => { o.position.y += dt * 1.5; o.rotation.y += dt * 5; o.material.opacity = 1 - k; });
        }
        break;
      }
      case 'dive': {
        const pl = G.players.get(m.id);
        if (pl && !reef) { sfx.splash(0.6); fx.puff([pl.pos.x, pl.pos.y, pl.pos.z], 0xcff0ff); }
        if (m.id === G.localId) G.showCenter('🐟 SCP-5650!\nใช้สกิลของตัวเองตีบอสให้ได้ • ตีกันเองไม่ได้', 3.5);
        break;
      }
      case 'bossHit': {
        if (!reef) break;
        this.boss.flash = 1;
        fx.floatText(new THREE.Vector3(m.p[0], m.p[1] + 1.5, m.p[2]), `-${m.n}`, m.by === G.localId ? '#ffe14d' : '#ffffff');
        sfx.fishHit(m.by === G.localId ? 1 : 0.4);
        break;
      }
      case 'bossDie': {
        if (!reef) break;
        sfx.fanfare();
        G.showCenter('🎉 ปราบ SCP-5650 สำเร็จ!', 4);
        const at = new THREE.Vector3(...m.p);
        for (let i = 0; i < 60; i++) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.04), new THREE.MeshBasicMaterial({ color: [0xff4d4d, 0xffd23f, 0x4dff7a, 0x3fa9ff, 0xff6ad5][i % 5], transparent: true }));
          c.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 8, 2, (Math.random() - 0.5) * 8));
          const v = new THREE.Vector3((Math.random() - 0.5) * 6, 6 + Math.random() * 6, (Math.random() - 0.5) * 6);
          fx.add(c, 3, (o, k, dt) => { v.y -= 4 * dt; v.multiplyScalar(1 - dt * 0.6); o.position.addScaledVector(v, dt); o.rotation.x += dt * 6; o.rotation.y += dt * 4; o.material.opacity = 1 - k * k; });
        }
        break;
      }
      case 'bubble': {
        const g = new THREE.Group();
        const s = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), new THREE.MeshPhongMaterial({ color: 0xc8f3ff, transparent: true, opacity: 0.45, shininess: 140, specular: 0xffffff, emissive: 0x1d6a95, depthWrite: false }));
        const rim = new THREE.Mesh(new THREE.SphereGeometry(1.06, 22, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, side: THREE.BackSide, depthWrite: false }));
        g.add(rim);
        const hl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
        hl.scale.setScalar(0.5); hl.position.set(-0.35, 0.4, 0.4);
        g.add(s, hl); g.position.set(...m.p); g.visible = reef;
        this.scene.add(g);
        this.bubbles.set(m.id, { g, v: new THREE.Vector3(...m.v), t: 0 });
        break;
      }
      case 'pop': {
        const b = this.bubbles.get(m.id);
        if (!b) break;
        this.scene.remove(b.g); this.bubbles.delete(m.id);
        if (!reef) break;
        sfx.bubblePop();
        for (let i = 0; i < 12; i++) {
          const d = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true }));
          d.position.copy(b.g.position);
          const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(4);
          fx.add(d, 0.5, (o, k, dt) => { o.position.addScaledVector(v, dt); o.material.opacity = 1 - k; });
        }
        if (m.who) { const pl = G.players.get(m.who); if (pl) fx.floatText(new THREE.Vector3(pl.pos.x, pl.pos.y + 2.4, pl.pos.z), '🫧 ลอย!', '#bfefff'); }
        break;
      }
      case 'smooch': {
        if (!reef) break;
        sfx.kiss();
        const at = new THREE.Vector3(...m.p);
        const big = this.heart(2.2); big.position.copy(at);
        fx.add(big, 1.2, (o, k) => { o.scale.setScalar(0.5 + k * 3); o.position.y = at.y + k * 2; o.material.opacity = 1 - k * k; });
        for (let i = 0; i < 12; i++) {
          const h = this.heart(0.6); h.position.copy(at);
          const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(5);
          fx.add(h, 1, (o, k, dt) => { o.position.addScaledVector(v, dt); o.material.opacity = 1 - k; });
        }
        fx.floatText(at.clone().setY(at.y + 2.5), '💋 จุ๊บ!', '#ff8fb8');
        break;
      }
      case 'sardines': {
        const now = this.g.time;
        for (const [x, z, delay] of m.l) {
          const warn = new THREE.Mesh(new THREE.RingGeometry(BOSS.sardines.radius * 0.8, BOSS.sardines.radius, 28), new THREE.MeshBasicMaterial({ color: 0xff5050, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
          warn.rotation.x = -Math.PI / 2; warn.position.set(x, 0.08, z); warn.visible = reef;
          const fish = this.template.group.clone(); fish.scale.setScalar(1.4); fish.visible = false;
          fish.rotation.x = Math.PI / 2;
          this.scene.add(warn, fish);
          this.drops.push({ x, z, at: now + delay, warn, fish, landed: false, t: 0 });
        }
        break;
      }
      case 'rod': this.startRod(m); break;
      case 'rodBite': {
        const r = this.rods.get(m.id);
        if (r) r.bite = new THREE.Vector3(...m.p);
        if (m.v === G.localId) G.eatAnim = { t0: G.time, base: m.p };
        break;
      }
      case 'rodMiss': {
        const r = this.rods.get(m.id);
        if (r) r.miss = true;
        if (m.spit) { const pl = G.players.get(m.spit); if (pl) fx.floatText(new THREE.Vector3(pl.pos.x, pl.pos.y + 2.6, pl.pos.z), '🤢 ปลาคายออกมา!', '#c7ff8a'); }
        break;
      }
      default: return false;
    }
    return true;
  }

  heart(size) {
    if (!this.heartTex) {
      this.heartTex = canvasTex(64, 64, (x) => {
        x.fillStyle = '#ff5c9a'; x.beginPath(); x.moveTo(32, 56);
        x.bezierCurveTo(4, 36, 4, 10, 20, 10); x.bezierCurveTo(28, 10, 32, 18, 32, 22);
        x.bezierCurveTo(32, 18, 36, 10, 44, 10); x.bezierCurveTo(60, 10, 60, 36, 32, 56); x.fill();
      });
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, depthWrite: false }));
    s.scale.setScalar(size);
    return s;
  }

  updateBubbles(dt, time) {
    const reef = this.reef.visible;
    for (const b of this.bubbles.values()) {
      b.t += dt;
      b.g.position.addScaledVector(b.v, dt);
      b.g.visible = reef;
      const w = 1 + Math.sin(b.t * 7) * 0.06;
      b.g.scale.set(BOSS.bubbles.radius * 0.8 * w, BOSS.bubbles.radius * 0.8 / w, BOSS.bubbles.radius * 0.8 * w);
      if (b.t > 8) { this.scene.remove(b.g); }
    }
    for (const [id, b] of this.bubbles) if (b.t > 8) this.bubbles.delete(id);
  }

  updateDrops(dt, time) {
    const reef = this.reef.visible, now = this.g.time;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i], left = d.at - now;
      d.warn.visible = reef && left > 0;
      if (left > 0) {
        d.warn.scale.setScalar(1 + 0.1 * Math.sin(now * 16));
        if (left < 0.55) { d.fish.visible = reef; d.fish.position.set(d.x, 0.4 + left / 0.55 * 14, d.z); }
        continue;
      }
      if (!d.landed) {
        d.landed = true;
        if (reef) { sfx.bubblePop(0.6); this.splashRing(new THREE.Vector3(d.x - REEF.x, 0, d.z - REEF.z), 0xe8fbff, 1.5); }
      }
      d.t += dt;
      d.fish.visible = reef;
      d.fish.rotation.set(0, d.x, Math.PI / 2 + Math.sin(d.t * 22) * 0.5);   // flops on its side
      d.fish.position.set(d.x, 0.35 + Math.abs(Math.sin(d.t * 11)) * 0.35 * Math.max(0, 1 - d.t), d.z);
      if (d.t > 1.4) d.fish.scale.setScalar(1.4 * Math.max(0.01, 1 - (d.t - 1.4) / 0.4));
      if (d.t > 1.8) { this.scene.remove(d.warn, d.fish); this.drops.splice(i, 1); }
    }
  }

  // ---------- the fishing rod's giant fish ----------
  startRod(m) {
    const G = this.g;
    const fish = makeFish({ glow: 0.22 });
    fish.group.scale.setScalar(30); fish.group.visible = false; fish.group.rotation.x = Math.PI / 2;
    const cloud = new THREE.Group();
    const cm = new THREE.MeshLambertMaterial({ color: 0x8a8f9c, transparent: true, opacity: 0.95 });
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(3 + Math.random() * 3.5, 12, 10), cm);
      const a = i / 16 * Math.PI * 2, r = i < 6 ? 2 : 6 + Math.random() * 4;
      s.position.set(Math.sin(a) * r, (Math.random() - 0.5) * 2.5, Math.cos(a) * r); s.scale.y = 0.6; cloud.add(s);
    }
    cloud.scale.setScalar(0.01);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.scene.add(fish.group, cloud, line);
    this.rods.set(m.id, { t0: G.time, a: m.a, v: m.v, fish, cloud, line, cm, done: {} });
    const vp = G.players.get(m.v);
    if (m.v === G.localId) G.showCenter('⚠️ ปลายักษ์กำลังลงมากินคุณ!\nรีบหนีเข้าบังเกอร์!', 2.5);
    else if (vp) G.fx.floatText(new THREE.Vector3(vp.pos.x, vp.pos.y + 2.6, vp.pos.z), '🎯 เป้าหมายปลายักษ์!', '#ff6b6b');
    sfx.whoosh(0.6);
  }

  updateRods(dt, time) {
    const G = this.g, cam = G.camera.position;
    for (const [id, r] of this.rods) {
      const e = G.time - r.t0, T = ROD_T, L = 30;
      const vp = G.players.get(r.v), caster = G.players.get(r.a);
      if (!r.spot) r.spot = new THREE.Vector3();
      if (vp && !r.bite) r.spot.set(vp.pos.x, vp.pos.y, vp.pos.z);   // follows the victim until it bites
      const cloudY = T.height + 10;
      // cloud
      const ck = Math.min(1, Math.max(0, (e - T.cloud) / 0.8)), fade = Math.max(0, Math.min(1, (T.end - e) / 0.7));
      r.cloud.position.set(r.spot.x, cloudY, r.spot.z);
      r.cloud.scale.setScalar(Math.max(0.01, ck * (0.9 + 0.1 * Math.sin(e * 3))));
      r.cm.opacity = 0.95 * fade;
      r.cm.color.setHex(e > T.cloud + 0.6 && e < T.dive && Math.random() < 0.06 ? 0xffffff : 0x8a8f9c);   // lightning flickers
      if (e > T.cloud + 0.5 && !r.done.thunder) { r.done.thunder = 1; sfx.thunder(); }
      // fishing line from the caster up into the cloud
      r.line.visible = e < T.dive && !!caster;
      if (caster) {
        const a = r.line.geometry.attributes.position.array;
        a.set([caster.pos.x, caster.pos.y + 1.4, caster.pos.z, r.spot.x, cloudY * Math.min(1, e / 0.6), r.spot.z]);
        r.line.geometry.attributes.position.needsUpdate = true;
      }
      // the fish: dives head first, bites, carries its catch up, swallows
      let snoutY = null;
      const top = cloudY + 6, mouthY = r.spot.y + 1.3;
      if (e >= T.dive && e < T.bite) { const k = (e - T.dive) / (T.bite - T.dive); snoutY = top + (mouthY - top) * k * k; if (!r.done.dive) { r.done.dive = 1; sfx.whoosh(); } }
      else if (e >= T.bite && e < T.gulp) {
        snoutY = (r.bite ? r.bite.y + 1.3 : mouthY) + (r.miss ? (e - T.bite) / (T.gulp - T.bite) * T.height : eatRise(e - T.bite));
        if (!r.done.bite) { r.done.bite = 1; if (!r.miss) { sfx.chomp(); if (cam.distanceTo(r.spot) < 30) G.fx.shake = Math.max(G.fx.shake, 0.6); } }
      } else if (e >= T.gulp && e < T.end) {
        snoutY = (r.bite ? r.bite.y : r.spot.y) + 1.3 + T.height + (e - T.gulp) * 25;
        if (!r.done.gulp) { r.done.gulp = 1; if (!r.miss) sfx.fishGulp(); }
      }
      r.fish.group.visible = snoutY !== null;
      if (snoutY !== null) {
        r.fish.group.position.set(r.bite ? r.bite.x : r.spot.x, snoutY + L / 2, r.bite ? r.bite.z : r.spot.z);
        r.fish.update(time, e > T.bite ? 0.09 : 0.04, 2.2);
      }
      if (e > T.end + 0.2) {
        this.scene.remove(r.fish.group, r.cloud, r.line);
        r.fish.group.traverse((o) => o.geometry?.dispose());
        this.rods.delete(id);
      }
    }
  }
}
