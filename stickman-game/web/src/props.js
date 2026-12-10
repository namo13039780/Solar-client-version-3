// Client-only decorations for the maps: the Christmas tree, candy canes, fairy lights, snowmen,
// the sleigh, gift-box wrapping and the reef's rocks. Their colliders live in world.js.
import * as THREE from 'three';

const lam = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
const glow = (color) => new THREE.MeshBasicMaterial({ color });

// fairy-light bulbs share a few materials so they can blink together
export const BULB_COLORS = [0xff4040, 0xffd23f, 0x3fa9ff, 0x4dff7a, 0xff6ad5];
export const bulbMats = BULB_COLORS.map((c) => glow(c));
export function blink(time) {
  bulbMats.forEach((m, i) => {
    const on = 0.55 + 0.45 * Math.sin(time * 2.2 + i * 1.7);
    m.color.setHex(BULB_COLORS[i]).multiplyScalar(0.45 + on * 0.75);
  });
}

const giftTex = new Map();
// a box material with a ribbon cross on every face
export function giftMaterial(color, ribbon) {
  const key = color + ribbon;
  if (giftTex.has(key)) return giftTex.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, 64, 64);
  x.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 64; i += 8) x.fillRect(i, 0, 4, 64);
  x.fillStyle = ribbon; x.fillRect(27, 0, 10, 64); x.fillRect(0, 27, 64, 10);
  x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(27, 0, 1, 64); x.fillRect(36, 0, 1, 64); x.fillRect(0, 27, 64, 1); x.fillRect(0, 36, 64, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = lam(0xffffff, { map: t });
  giftTex.set(key, m);
  return m;
}

// a bow on top of a gift
export function bow(ribbon, s = 1) {
  const g = new THREE.Group(), m = lam(ribbon);
  for (const a of [-0.6, 0.6]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.16 * s, 0.05 * s, 6, 12), m);
    loop.rotation.set(0, Math.PI / 2, a); loop.position.set(Math.sin(a) * 0.14 * s, 0.12 * s, 0); g.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.07 * s, 8, 6), m); knot.position.y = 0.06 * s; g.add(knot);
  return g;
}

let caneTex = null;
function caneMaterial() {
  if (!caneTex) {
    const c = document.createElement('canvas'); c.width = 16; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 16, 64);
    x.fillStyle = '#e0242c';
    for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(0, i * 8); x.lineTo(16, i * 8 + 6); x.lineTo(16, i * 8 + 10); x.lineTo(0, i * 8 + 4); x.fill(); }
    caneTex = new THREE.CanvasTexture(c); caneTex.colorSpace = THREE.SRGBColorSpace;
    caneTex.wrapS = caneTex.wrapT = THREE.RepeatWrapping; caneTex.repeat.set(1, 10);
  }
  return lam(0xffffff, { map: caneTex });
}

function star(size, color) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? size * 0.42 : size, a = (i / 10) * Math.PI * 2;
    if (i) sh.lineTo(Math.sin(a) * r, Math.cos(a) * r); else sh.moveTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: size * 0.25, bevelEnabled: false });
  g.translate(0, 0, -size * 0.125);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color }));
}

// a pine with snow, baubles and a little star (the Christmas map's trees; trunk is the collider)
export function xmasPine(rand = Math.random) {
  const t = new THREE.Group();
  const lm = lam(0x1d6b3c), sm = lam(0xffffff);
  [[2.4, 2.6], [1.85, 3.8], [1.25, 4.9]].forEach(([r, y]) => {
    const cn = new THREE.Mesh(new THREE.ConeGeometry(r, 1.8, 9), lm); cn.position.y = y; t.add(cn);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, 0.55, 9), sm); snow.position.y = y + 0.66; t.add(snow);
  });
  const bm = BULB_COLORS.map((c) => lam(c, { emissive: c, emissiveIntensity: 0.35 }));
  const ball = new THREE.SphereGeometry(0.14, 8, 6);
  for (let i = 0; i < 10; i++) {
    const y = 2 + rand() * 3.2, r = (2.4 - (y - 1.7) * 0.55) * 0.92, a = rand() * Math.PI * 2;
    const o = new THREE.Mesh(ball, bm[i % bm.length]); o.position.set(Math.sin(a) * r, y - 0.35, Math.cos(a) * r); t.add(o);
  }
  const st = star(0.32, 0xffd84a); st.position.y = 6; t.add(st);
  return t;
}

// the giant tree in the middle of the Christmas map
function bigTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 2.4, 10), lam(0x5b3a1e)); trunk.position.y = 1.6; g.add(trunk);
  const lm = lam(0x1f6b3a), dark = lam(0x18562f), sm = lam(0xffffff);
  const tiers = [[4.7, 4.4, 4.5], [3.8, 4, 7.4], [2.9, 3.6, 10], [1.9, 3, 12.3]];
  tiers.forEach(([r, h, y], i) => {
    const cn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 14), i % 2 ? dark : lm); cn.position.y = y; g.add(cn);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, h * 0.32, 14), sm); snow.position.y = y + h * 0.34; g.add(snow);
  });
  // baubles
  const bm = [0xd62d2d, 0xf2c230, 0x3d6fd8, 0xe8e8f0, 0xb04ad6].map((c) => lam(c, { emissive: c, emissiveIntensity: 0.25 }));
  const ball = new THREE.SphereGeometry(0.26, 10, 8);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const [r, h, y] = tiers[i % 4], k = rnd() * 0.75, a = rnd() * Math.PI * 2, rr = r * (1 - k) * 0.97;
    const o = new THREE.Mesh(ball, bm[i % bm.length]); o.position.set(Math.sin(a) * rr, y - h / 2 + k * h - 0.2, Math.cos(a) * rr); g.add(o);
  }
  // a spiral of fairy lights
  const bulb = new THREE.SphereGeometry(0.11, 6, 5);
  for (let i = 0; i < 110; i++) {
    const k = i / 110, y = 2.6 + k * 11.2, r = 4.6 * (1 - k * 0.92) + 0.1, a = k * Math.PI * 2 * 5.5;
    const o = new THREE.Mesh(bulb, bulbMats[i % bulbMats.length]); o.position.set(Math.sin(a) * r, y, Math.cos(a) * r); g.add(o);
  }
  const st = star(1.1, 0xffe066); st.position.y = 14.6; g.add(st);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff1a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(5, 5, 1); halo.position.y = 14.6; g.add(halo);
  g.userData.star = st;
  return g;
}

let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

function candyCane(ry) {
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.7, 0)];
  for (let i = 1; i <= 8; i++) { const a = Math.PI - (i / 8) * Math.PI; pts.push(new THREE.Vector3(0.45 + Math.cos(a) * 0.45, 2.7 + Math.sin(a) * 0.45, 0)); }
  pts.push(new THREE.Vector3(0.9, 2.4, 0));
  const path = new THREE.CatmullRomCurve3(pts);
  const m = new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.16, 8, false), caneMaterial());
  const g = new THREE.Group(); g.add(m); g.rotation.y = ry;
  return g;
}

// fairy lights strung between the candy canes (n poles on a circle of radius r, hung at height h)
function lightRing(r, n, h) {
  const g = new THREE.Group();
  const bulb = new THREE.SphereGeometry(0.12, 6, 5), wire = [];
  for (let k = 0; k < n; k++) {
    const a0 = (k + 0.5) / n * Math.PI * 2, a1 = (k + 1.5) / n * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.sin(a0) * r, h, Math.cos(a0) * r), p1 = new THREE.Vector3(Math.sin(a1) * r, h, Math.cos(a1) * r);
    for (let i = 0; i <= 12; i++) {
      const s = i / 12, p = p0.clone().lerp(p1, s); p.y -= Math.sin(s * Math.PI) * 0.9;
      wire.push(p);
      if (i > 0 && i < 12) { const o = new THREE.Mesh(bulb, bulbMats[(k * 11 + i) % bulbMats.length]); o.position.copy(p).y -= 0.12; g.add(o); }
    }
  }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: 0x224422 })));
  return g;
}

function snowman(ry) {
  const g = new THREE.Group(), w = lam(0xffffff), black = lam(0x222222);
  [[0.78, 0.75], [0.56, 1.9], [0.4, 2.72]].forEach(([r, y]) => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), w); s.position.y = y; g.add(s); });
  for (const sx of [-0.14, 0.14]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), black); e.position.set(sx, 2.82, 0.35); g.add(e); }
  for (const y of [1.75, 1.95, 2.15]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), black); b.position.set(0, y, 0.53 - (y - 1.9) * 0.2); g.add(b); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 8), lam(0xff8a1e)); nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.72, 0.55); g.add(nose);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.09, 6, 16), lam(0xd62d2d)); scarf.rotation.x = Math.PI / 2; scarf.position.y = 2.38; g.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.06), lam(0xd62d2d)); tail.position.set(0.22, 2.15, 0.3); tail.rotation.z = 0.2; g.add(tail);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16), black); brim.position.y = 3.06; g.add(brim);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.48, 16), black); hat.position.y = 3.3; g.add(hat);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.08, 16), lam(0xd62d2d)); band.position.y = 3.12; g.add(band);
  const arm = lam(0x6b4423);
  for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.1, 5), arm); a.position.set(s * 0.85, 2.1, 0); a.rotation.z = s * -1.0; g.add(a); }
  g.rotation.y = ry;
  return g;
}

function sleigh() {
  const g = new THREE.Group(), red = lam(0xc62828), gold = lam(0xf2c230);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 3.4), red); body.position.y = 0.85; g.add(body);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 0.4), red); back.position.set(0, 1.55, -1.5); g.add(back);
  const front = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.9, 14, 1, false, 0, Math.PI), red);
  front.rotation.z = Math.PI / 2; front.position.set(0, 1.0, 1.7); g.add(front);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2, 0.1, 3.5), gold); trim.position.y = 1.32; g.add(trim);
  for (const sx of [-0.8, 0.8]) {
    const pts = [new THREE.Vector3(sx, 0.4, -1.8), new THREE.Vector3(sx, 0.1, -1.4), new THREE.Vector3(sx, 0.1, 1.5), new THREE.Vector3(sx, 0.5, 2.2), new THREE.Vector3(sx, 0.9, 2.0)];
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.06, 6), gold));
  }
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), lam(0x8d6e4a)); sack.scale.set(1, 1.1, 1); sack.position.set(0, 1.8, -0.7); g.add(sack);
  [[0.5, 1.5, 0.3, 0x2f9e4f, 0xffffff], [-0.45, 1.45, 0.5, 0x3d6fd8, 0xffd54a]].forEach(([x, y, z, c, r]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), giftMaterial('#' + c.toString(16).padStart(6, '0'), '#' + r.toString(16).padStart(6, '0'))); b.position.set(x, y, z); g.add(b);
  });
  return g;
}

function rock(s) {
  const g = new THREE.Group(), m = lam(0x56656f, { flatShading: true }), m2 = lam(0x6d7d6a, { flatShading: true });
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s * (0.9 - i * 0.22), 0), i ? m2 : m);
    r.position.set((i - 1) * s * 0.5, s * (0.45 - i * 0.05), (i % 2) * s * 0.3); r.rotation.set(i, i * 2, 0); r.scale.y = 0.75; g.add(r);
  }
  return g;
}

// a Victorian street lamp: the light is a glowing lantern + halo (a real light only on "high")
function lamp() {
  const g = new THREE.Group(), iron = lam(0x2b2b33);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 3.6, 8), iron); post.position.y = 1.8; g.add(post);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.3, 8), iron); base.position.y = 0.15; g.add(base);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.35, 6), iron); cap.position.y = 4.35; g.add(cap);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); glass.position.y = 3.9; g.add(glass);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc56b, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(3.2); halo.position.y = 3.9; g.add(halo);
  // a warm pool of light on the snow
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffb860, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.05; g.add(pool);
  g.userData.light = 3.9;
  return g;
}

// the fishing rod as a 3D model: along +y, handle at the origin, tip at ROD_LEN
export const ROD_LEN = 1.9;
export function makeRod(onTop = false) {
  const g = new THREE.Group();
  const o = onTop ? { depthTest: false } : {};
  const mk = (geo, color) => { const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, ...o })); if (onTop) m.renderOrder = 52; return m; };
  const cork = mk(new THREE.CylinderGeometry(0.035, 0.03, 0.42, 8), 0xc4925a); cork.position.y = 0.05; g.add(cork);
  const butt = mk(new THREE.SphereGeometry(0.04, 8, 6), 0x2a2a30); butt.position.y = -0.17; g.add(butt);
  const blank = mk(new THREE.CylinderGeometry(0.006, 0.022, ROD_LEN - 0.25, 8), 0x26262e); blank.position.y = 0.25 + (ROD_LEN - 0.25) / 2; g.add(blank);
  for (const y of [0.32, 0.9, 1.4]) { const w = mk(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8), 0xd4a22a); w.position.y = y; g.add(w); }
  const reel = mk(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 14), 0xe8b830); reel.rotation.z = Math.PI / 2; reel.position.set(0.07, 0.3, 0); g.add(reel);
  const knob = mk(new THREE.SphereGeometry(0.025, 6, 5), 0x2a2a30); knob.position.set(0.11, 0.33, 0.04); g.add(knob);
  for (const y of [0.7, 1.1, 1.5, 1.8]) { const r = mk(new THREE.TorusGeometry(0.025, 0.006, 5, 10), 0xd8dde6); r.position.set(0, y, 0.03); g.add(r); }
  // line hanging from the tip with a bobber
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, ROD_LEN, 0.03), new THREE.Vector3(0, ROD_LEN - 0.6, 0.03)]), new THREE.LineBasicMaterial({ color: 0xffffff, ...o }));
  g.add(line);
  const bob = mk(new THREE.SphereGeometry(0.05, 10, 8), 0xe23030); bob.position.set(0, ROD_LEN - 0.62, 0.03); g.add(bob);
  const bobTop = mk(new THREE.SphereGeometry(0.03, 8, 6), 0xffffff); bobTop.position.set(0, ROD_LEN - 0.57, 0.03); g.add(bobTop);
  g.userData.dangle = [line, bob, bobTop];
  return g;
}

export function makeProp(p) {
  switch (p.type) {
    case 'lamp': return lamp();
    case 'bigtree': return bigTree();
    case 'cane': return candyCane(p.ry || 0);
    case 'lights': return lightRing(p.r, p.n, p.h);
    case 'snowman': return snowman(p.ry || 0);
    case 'sleigh': return sleigh();
    case 'rock': return rock(p.s || 1);
    default: return null;
  }
}
