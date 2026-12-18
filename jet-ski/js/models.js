// Procedural models: lofted hulls, the jet ski, an IK-driven rider, boats,
// buoys, rocks, debris and collectibles. Everything faces -Z (bow forward).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp, smooth, noise2 } from './util.js';
import { radialTexture } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// --- materials ----------------------------------------------------------------
export const MAT = {};
export function initMaterials() {
  const P = (o) => new THREE.MeshPhysicalMaterial(o);
  const S = (o) => new THREE.MeshStandardMaterial(o);
  MAT.gel = P({ vertexColors: true, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
  MAT.skiBody = P({ vertexColors: true, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  MAT.blackPlastic = S({ color: 0x15171a, roughness: 0.55, metalness: 0.0 });
  MAT.satinBlack = P({ color: 0x0d0f12, roughness: 0.35, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  MAT.rubber = S({ color: 0x101112, roughness: 0.9 });
  MAT.seat = P({ color: 0x1c1f24, roughness: 0.62, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x667788) });
  MAT.chrome = S({ color: 0xd8dde2, roughness: 0.12, metalness: 1 });
  MAT.alu = S({ color: 0xa7adb3, roughness: 0.32, metalness: 1 });
  MAT.glass = P({ color: 0x0f1a22, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.55, clearcoat: 1 });
  MAT.darkGlass = P({ color: 0x0b1116, roughness: 0.05, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.03 });
  MAT.mirror = S({ color: 0xffffff, roughness: 0.02, metalness: 1 });
  MAT.white = P({ color: 0xf3f3f0, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  MAT.offWhite = S({ color: 0xe8e4da, roughness: 0.6 });
  MAT.teak = S({ color: 0x9b6a3f, roughness: 0.7 });
  MAT.screen = S({ color: 0x0a0d10, emissive: 0x2a8fb8, emissiveIntensity: 0.6, roughness: 0.2 });
  MAT.skin = P({ color: 0xc58c66, roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color(0xff9a7a) });
  MAT.glove = S({ color: 0x14161a, roughness: 0.75 });
  MAT.rash = P({ color: 0x1b2533, roughness: 0.8, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x5577aa) });
  MAT.vest = P({ color: 0xff5a1f, roughness: 0.6, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffb080) });
  MAT.vestDark = S({ color: 0x222428, roughness: 0.7 });
  MAT.shorts = P({ color: 0x1f4f6b, roughness: 0.75, sheen: 0.5, sheenColor: new THREE.Color(0x88bbdd) });
  MAT.helmet = P({ color: 0xf2f2f0, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  MAT.helmetAccent = P({ color: 0xff5a1f, roughness: 0.3, clearcoat: 1 });
  MAT.goggle = P({ color: 0x331a08, roughness: 0.02, metalness: 0.9, clearcoat: 1, iridescence: 0.8, iridescenceIOR: 1.6 });
  MAT.buoyRed = P({ color: 0xc4231c, roughness: 0.45, clearcoat: 0.3 });
  MAT.buoyGreen = P({ color: 0x1f7a3a, roughness: 0.45, clearcoat: 0.3 });
  MAT.buoyYellow = P({ color: 0xf0b81c, roughness: 0.45, clearcoat: 0.3 });
  MAT.pylon = P({ color: 0xff6a12, roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color(0xffc090), clearcoat: 0.4 });
  MAT.pylonWhite = P({ color: 0xf4f4f0, roughness: 0.5, clearcoat: 0.4 });
  MAT.rock = S({ vertexColors: true, roughness: 0.92, metalness: 0 });
  MAT.wood = S({ color: 0x6b4a2e, roughness: 0.85 });
  MAT.woodDark = S({ color: 0x3d2b1c, roughness: 0.9 });
  MAT.crate = S({ color: 0x8a6a40, roughness: 0.85 });
  MAT.barrel = S({ color: 0x2c5d8a, roughness: 0.55, metalness: 0.3 });
  MAT.rust = S({ color: 0x7a4a2a, roughness: 0.8, metalness: 0.3 });
  MAT.gold = P({ color: 0xffd060, roughness: 0.22, metalness: 0.85, emissive: 0xffa020, emissiveIntensity: 0.55, clearcoat: 1 });
  MAT.goldDark = S({ color: 0xffe9a0, roughness: 0.25, metalness: 0.7, emissive: 0xffb030, emissiveIntensity: 0.7 });
  MAT.boost = new THREE.MeshStandardMaterial({ color: 0x2ee6ff, emissive: 0x18c8ff, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.2 });
  MAT.boostCore = new THREE.MeshBasicMaterial({ color: 0xb8f6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  MAT.lampRed = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
  MAT.lampGreen = new THREE.MeshBasicMaterial({ color: 0x3aff6a });
  MAT.navy = P({ color: 0x1d2b44, roughness: 0.35, clearcoat: 0.8 });
  MAT.hullPaint = P({ vertexColors: true, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const blobTex = radialTexture('rgba(0,0,0,1)', 'rgba(0,0,0,0)');
  MAT.blob = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const glowTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  MAT.glowGold = new THREE.SpriteMaterial({ map: glowTex, color: 0xffc860, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  MAT.glowCyan = new THREE.SpriteMaterial({ map: glowTex, color: 0x40e0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  MAT.glowLamp = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
}

// --- geometry helpers -------------------------------------------------------
// Loft a list of closed rings (same point count) into a smooth mesh.
export function loft(rings, { capStart = false, capEnd = false, color = null } = {}) {
  const n = rings[0].length;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  rings.forEach((ring, j) => ring.forEach((p, i) => {
    pos.push(p.x, p.y, p.z);
    if (color) { color(p, j / (rings.length - 1), i / n, c); col.push(c.r, c.g, c.b); }
  }));
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), cc = (j + 1) * n + i, d = (j + 1) * n + ((i + 1) % n);
    idx.push(a, b, cc, b, d, cc);
  }
  const addCap = (j, flip) => {
    const ring = rings[j];
    const cx = ring.reduce((s, p) => s + p.x, 0) / n, cy = ring.reduce((s, p) => s + p.y, 0) / n, cz = ring.reduce((s, p) => s + p.z, 0) / n;
    const ci = pos.length / 3;
    pos.push(cx, cy, cz);
    if (color) { color(V(cx, cy, cz), j / (rings.length - 1), 0, c); col.push(c.r, c.g, c.b); }
    for (let i = 0; i < n; i++) {
      const a = j * n + i, b = j * n + ((i + 1) % n);
      if (flip) idx.push(ci, a, b); else idx.push(ci, b, a);
    }
  };
  if (capStart) addCap(0, false);
  if (capEnd) addCap(rings.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Lathe-based tapered limb along +Y from 0 to len with rounded ends.
export function limbGeo(r0, r1, len, bulge = 0, seg = 14, bulgeAt = 0.4) {
  const pts = [];
  const N = 12;
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r0, -Math.cos(a) * r0 * 0.6 + r0 * 0.6 - r0 * 0.6)); }
  for (let i = 1; i < N; i++) {
    const t = i / N;
    const r = lerp(r0, r1, t) + bulge * Math.exp(-(((t - bulgeAt) / 0.28) ** 2));
    pts.push(new THREE.Vector2(r, t * len));
  }
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1, len + Math.sin(a) * r1 * 0.6)); }
  pts[pts.length - 1].x = 0.0001;
  pts[0].x = 0.0001;
  return new THREE.LatheGeometry(pts, seg);
}

function roundedBox(w, h, d, r = 0.05, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const c = V(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd));
    const dlt = v.clone().sub(c);
    if (dlt.lengthSq() > 0) dlt.setLength(r);
    p.setXYZ(i, c.x + dlt.x, c.y + dlt.y, c.z + dlt.z);
  }
  g.computeVertexNormals();
  return g;
}
export { roundedBox };

function mesh(g, m, cast = true, recv = true) {
  const o = new THREE.Mesh(g, m);
  o.castShadow = cast; o.receiveShadow = recv;
  return o;
}

// Merge all meshes of a group that share a material into one mesh each.
// Children flagged userData.keep (animated parts, sprites) are left alone.
export function compact(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const keep = [];
  group.traverse((o) => {
    if (o === group) return;
    if (o.isSprite || o.userData.keep) { keep.push(o); return; }
    if (!o.isMesh) return;
    let p = o.parent, kept = false;
    while (p && p !== group) { if (p.userData.keep) kept = true; p = p.parent; }
    if (kept) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    const key = o.material.uuid;
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, geos: [], cast: o.castShadow });
    byMat.get(key).geos.push(g);
  });
  const out = new THREE.Group();
  out.userData = { ...group.userData };
  for (const { mat, geos, cast } of byMat.values()) {
    const anyC = geos.some((g) => g.attributes.color);
    if (anyC) for (const g of geos) if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    const merged = mergeGeometries(geos);
    const mm = new THREE.Mesh(merged, mat);
    mm.castShadow = cast; mm.receiveShadow = true;
    out.add(mm);
  }
  for (const k of keep) {
    const m = new THREE.Matrix4().multiplyMatrices(inv, k.matrixWorld);
    k.parent.remove(k);
    m.decompose(k.position, k.quaternion, k.scale);
    out.add(k);
  }
  return out;
}

export function blob(w, l, opacity = 0.55) {
  const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, MAT.blob);
  m.renderOrder = 2;
  m.userData.opacity = opacity;
  return m;
}

// ---------------------------------------------------------------------------
// Jet ski
// ---------------------------------------------------------------------------
export const SKI = {
  grips: [V(-0.36, 1.06, -0.48), V(0.36, 1.06, -0.48)],
  barPivot: V(0, 0.92, -0.62),
  feet: [V(-0.36, 0.47, 0.05), V(0.36, 0.47, 0.05)],
  seat: V(0, 0.84, 0.32),
  stern: V(0, 0.05, 1.55),
};

export function makeJetSki(livery = { deck: 0xf4f5f6, hull: 0x14305a, accent: 0xff5a1f, accent2: 0x18b4e6 }) {
  const group = new THREE.Group();
  const L0 = -1.68, L1 = 1.55;
  const W = (s) => 0.6 * Math.pow(smooth(0, 0.46, s), 0.5) * (1 - 0.06 * smooth(0.85, 1, s)) + 0.015;
  const keel = (s) => -0.12 + 0.48 * Math.pow(1 - smooth(0, 0.38, s), 2);
  const gun = (s) => 0.4 + 0.1 * (1 - smooth(0, 0.3, s));
  const top = (s) => 0.5 + 0.45 * Math.exp(-(((s - 0.27) / 0.12) ** 2)) + 0.08 * smooth(0.36, 0.42, s) * (1 - smooth(0.8, 0.9, s)) - 0.05 * smooth(0.9, 1, s) - 0.04 * (1 - smooth(0, 0.08, s));
  const fwell = (s) => smooth(0.4, 0.47, s) * (1 - smooth(0.8, 0.88, s));
  const rings = [];
  const NS = 64;
  for (let j = 0; j <= NS; j++) {
    const s = j / NS;
    const z = lerp(L0, L1, s);
    const w = W(s), k = keel(s), g = gun(s), t = Math.max(top(s), g + 0.04), f = fwell(s);
    const side = [];
    for (let q = 1; q <= 7; q++) { const tq = q / 8; side.push([lerp(0.95, 1.02, Math.sin(tq * Math.PI / 2)) * w, lerp(k + 0.175, g, tq)]); }
    const half = [
      [0, k], [0.45 * w, k + 0.075], [0.84 * w, k + 0.16], [0.95 * w, k + 0.175], ...side,
      [1.02 * w, g], [0.98 * w, g + 0.06],
      [0.86 * w, lerp(g + (t - g) * 0.45, g - 0.02, f)],
      [0.6 * w, lerp(t - 0.03, g - 0.03, f)],
      [0.44 * w, lerp(t - 0.01, g + 0.02, f)],
      [0.36 * w, lerp(t, t - 0.06, f)],
      [0.18 * w, t], [0, t + 0.005],
    ];
    const ring = [];
    for (const [x, y] of half) ring.push(V(x, y, z));
    for (let i = half.length - 2; i > 0; i--) ring.push(V(-half[i][0], half[i][1], z));
    rings.push(ring);
  }
  const cDeck = new THREE.Color(livery.deck), cHull = new THREE.Color(livery.hull), cA = new THREE.Color(livery.accent), cA2 = new THREE.Color(livery.accent2);
  const hullGeo = loft(rings, { capEnd: true, color: (p, s, u, out) => {
    const g = gun(s);
    if (p.y < g - 0.02) {
      out.copy(cHull);
      // diagonal accent swoosh along the side
      const band = p.y - (0.1 + 0.14 * (1 - s));
      if (band > 0 && band < 0.07 && s > 0.1) out.copy(cA);
      else if (band >= 0.07 && band < 0.1 && s > 0.14) out.copy(cA2);
    } else {
      out.copy(cDeck);
      if (Math.abs(p.x) < 0.09 && s < 0.3 && p.y > 0.6) out.copy(cA);
      if (fwell(s) > 0.5 && Math.abs(p.x) > 0.2 && Math.abs(p.x) < 0.5 && p.y < g + 0.03) out.setRGB(0.05, 0.05, 0.06);
    }
  } });
  const hull = mesh(hullGeo, MAT.skiBody);
  group.add(hull);

  // rub rail along the gunwale
  const railPts = [];
  for (let j = 0; j <= 40; j++) { const s = 0.02 + (j / 40) * 0.97; railPts.push(V(1.025 * W(s), gun(s), lerp(L0, L1, s))); }
  for (let j = 40; j >= 0; j--) { const s = 0.02 + (j / 40) * 0.97; railPts.push(V(-1.025 * W(s), gun(s), lerp(L0, L1, s))); }
  const rail = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts, true), 160, 0.03, 6, true), MAT.rubber);
  group.add(rail);

  // seat
  const seatRings = [];
  const sz0 = -0.12, sz1 = 1.02;
  for (let j = 0; j <= 16; j++) {
    const t = j / 16;
    const z = lerp(sz0, sz1, t);
    const s = (z - L0) / (L1 - L0);
    const base = top(s) - 0.01;
    const hw = 0.23 - 0.03 * t + 0.02 * Math.sin(t * Math.PI);
    const h = (0.2 + 0.04 * Math.sin(t * Math.PI * 0.8)) * Math.pow(Math.sin(Math.min(t * 1.1, 1) * Math.PI / 2 + 0.25), 0.6) * (t < 0.06 ? smooth(0, 0.06, t) * 0.7 + 0.3 : 1) * (t > 0.94 ? 1 - smooth(0.94, 1, t) * 0.7 : 1);
    const ring = [];
    const N = 18;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const cx = Math.cos(a), cy = Math.sin(a);
      const px = Math.sign(cx) * Math.pow(Math.abs(cx), 0.45) * hw;
      const py = (Math.sign(cy) * Math.pow(Math.abs(cy), 0.5) * 0.5 + 0.5) * h;
      ring.push(V(px, base + py, z));
    }
    seatRings.push(ring);
  }
  group.add(mesh(loft(seatRings, { capStart: true, capEnd: true }), MAT.seat));
  // seat accent piping
  const pip = [];
  for (let j = 0; j <= 20; j++) { const z = lerp(sz0 + 0.05, sz1 - 0.05, j / 20); const s = (z - L0) / (L1 - L0); pip.push(V(0.235, top(s) + 0.1, z)); }
  const pipeG = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pip), 30, 0.008, 4);
  const accMat = new THREE.MeshPhysicalMaterial({ color: livery.accent, roughness: 0.4, clearcoat: 0.6 });
  group.add(mesh(pipeG, accMat, false), mesh(pipeG.clone().scale(-1, 1, 1), accMat, false));

  // steering pod + bars (rotates with steering)
  const bar = new THREE.Group();
  bar.position.copy(SKI.barPivot);
  bar.rotation.x = -0.35;
  const steer = new THREE.Group();
  bar.add(steer);
  const pod = mesh(roundedBox(0.34, 0.14, 0.26, 0.05), MAT.satinBlack);
  pod.position.set(0, 0.05, 0.02);
  steer.add(pod);
  const screen = mesh(new THREE.PlaneGeometry(0.15, 0.07), MAT.screen, false);
  screen.position.set(0, 0.125, -0.06); screen.rotation.x = -1.0;
  steer.add(screen);
  const tubeG = new THREE.CylinderGeometry(0.016, 0.016, 0.76, 10); tubeG.rotateZ(Math.PI / 2);
  const tube = mesh(tubeG, MAT.alu); tube.position.set(0, 0.16, 0.1);
  steer.add(tube);
  const clampM = mesh(new THREE.BoxGeometry(0.12, 0.05, 0.06), MAT.alu); clampM.position.set(0, 0.14, 0.1); steer.add(clampM);
  for (const sx of [-1, 1]) {
    const gripG = limbGeo(0.024, 0.022, 0.13, 0.003, 10); gripG.rotateZ(-sx * Math.PI / 2);
    const grip = mesh(gripG, MAT.rubber); grip.position.set(sx * 0.27, 0.16, 0.1); steer.add(grip);
    const stem = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), MAT.satinBlack);
    stem.position.set(sx * 0.2, 0.2, 0.02); stem.rotation.z = -sx * 0.6; steer.add(stem);
    const mh = mesh(roundedBox(0.13, 0.07, 0.04, 0.015), MAT.satinBlack); mh.position.set(sx * 0.27, 0.27, -0.0); mh.rotation.y = sx * 0.2; steer.add(mh);
    const mg = mesh(new THREE.PlaneGeometry(0.115, 0.055), MAT.mirror, false); mg.position.set(sx * 0.27, 0.27, 0.022); mg.rotation.y = sx * 0.2; steer.add(mg);
  }
  const lever = mesh(new THREE.BoxGeometry(0.02, 0.012, 0.09), MAT.satinBlack); lever.position.set(0.31, 0.15, 0.04); lever.rotation.y = -0.4; steer.add(lever);
  group.add(bar);
  // windscreen
  const ws = [];
  for (let j = 0; j <= 8; j++) {
    const t = j / 8, ring = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10 - 0.5;
      ring.push(V(u * (0.5 - t * 0.12), 0.9 + t * 0.15 + (1 - 4 * u * u) * 0.02, -0.74 + t * 0.1 - u * u * 0.15));
    }
    ws.push(ring);
  }
  const wsGeo = new THREE.BufferGeometry();
  {
    const pos = [], idx = [];
    ws.forEach((r) => r.forEach((p) => pos.push(p.x, p.y, p.z)));
    for (let j = 0; j < 8; j++) for (let i = 0; i < 10; i++) { const a = j * 11 + i; idx.push(a, a + 11, a + 1, a + 1, a + 11, a + 12); }
    wsGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wsGeo.setIndex(idx); wsGeo.computeVertexNormals();
  }
  const wsm = mesh(wsGeo, MAT.glass, false, false); wsm.material.side = THREE.DoubleSide; group.add(wsm);

  // rear: jet nozzle, ride plate, sponsons, tow hook, grab handle, boarding step
  const nozG = new THREE.CylinderGeometry(0.1, 0.12, 0.28, 16, 1, true); nozG.rotateX(Math.PI / 2);
  const noz = mesh(nozG, MAT.alu); noz.position.set(0, 0.0, 1.6); group.add(noz);
  const nozIn = mesh(new THREE.CircleGeometry(0.1, 16), MAT.rubber); nozIn.position.set(0, 0, 1.73); group.add(nozIn);
  const plate = mesh(new THREE.BoxGeometry(0.42, 0.02, 0.5), MAT.alu); plate.position.set(0, -0.1, 1.38); group.add(plate);
  for (const sx of [-1, 1]) {
    const sp = mesh(roundedBox(0.05, 0.08, 0.42, 0.02), MAT.satinBlack); sp.position.set(sx * 0.6, 0.03, 1.2); group.add(sp);
  }
  const grab = mesh(new THREE.TorusGeometry(0.13, 0.016, 8, 16, Math.PI), MAT.chrome);
  grab.position.set(0, 0.9, 1.08); grab.rotation.y = Math.PI / 2; group.add(grab);
  const step = mesh(new THREE.BoxGeometry(0.3, 0.02, 0.12), MAT.alu); step.position.set(0, 0.32, 1.64); group.add(step);
  const mat = mesh(new THREE.BoxGeometry(0.8, 0.012, 0.36), MAT.rubber, false); mat.position.set(0, top(0.93) + 0.006, 1.32); group.add(mat);
  // headlight-ish intake vents on the hood
  for (const sx of [-1, 1]) {
    const vent = mesh(roundedBox(0.16, 0.02, 0.08, 0.01), MAT.satinBlack, false);
    vent.position.set(sx * 0.2, top(0.2) - 0.03, -1.0); vent.rotation.x = -0.35; vent.rotation.z = sx * 0.15; group.add(vent);
  }

  group.userData.steer = steer;
  group.userData.top = top;
  return group;
}

// ---------------------------------------------------------------------------
// Rider: limbs are lathed and placed each frame by two-bone IK so hands stay
// on the grips and feet in the footwells whatever the body is doing.
// ---------------------------------------------------------------------------
export class Rider {
  constructor(opts = {}) {
    const m = opts.materials || {};
    const vest = m.vest || MAT.vest, rash = m.rash || MAT.rash, shorts = m.shorts || MAT.shorts, helmet = m.helmet || MAT.helmet, accent = m.accent || MAT.helmetAccent;
    this.root = new THREE.Group();
    this.L = { upper: 0.29, fore: 0.27, thigh: 0.44, shin: 0.43, torso: 0.5 };
    const part = (g, mat) => { const o = mesh(g, mat); this.root.add(o); return o; };
    // torso: pelvis->shoulders, flattened front-to-back
    const prof = [[0, 0.01], [0, 0.13], [0.05, 0.155], [0.12, 0.15], [0.2, 0.138], [0.3, 0.155], [0.4, 0.17], [0.46, 0.16], [0.5, 0.12], [0.53, 0.06], [0.54, 0.01]];
    const tg = new THREE.LatheGeometry(prof.map(([y, r]) => new THREE.Vector2(r, y)), 20);
    tg.scale(1.12, 1, 0.72);
    this.torso = part(tg, rash);
    // life vest shell
    const vp = [[0.12, 0.165], [0.2, 0.158], [0.3, 0.176], [0.4, 0.19], [0.46, 0.178], [0.5, 0.135], [0.505, 0.11]];
    const vg = new THREE.LatheGeometry(vp.map(([y, r]) => new THREE.Vector2(r, y)), 20);
    vg.scale(1.12, 1, 0.78);
    this.vest = mesh(vg, vest); this.torso.add(this.vest);
    // straps and buckles on the vest front
    for (const y of [0.2, 0.3]) {
      const strap = mesh(new THREE.TorusGeometry(0.168, 0.008, 4, 28), m.dark || MAT.vestDark);
      strap.rotation.x = Math.PI / 2; strap.scale.set(1.13, 0.8, 1); strap.position.y = y; this.torso.add(strap);
      const buckle = mesh(new THREE.BoxGeometry(0.04, 0.025, 0.012), MAT.blackPlastic); buckle.position.set(0, y, -0.138); this.torso.add(buckle);
    }
    const zip = mesh(new THREE.BoxGeometry(0.012, 0.32, 0.01), MAT.vestDark); zip.position.set(0, 0.32, -0.142); zip.rotation.x = 0.08; this.torso.add(zip);
    // pelvis / shorts
    const pg = limbGeo(0.15, 0.13, 0.14, 0.01, 18); pg.scale(1.1, 1, 0.8); pg.translate(0, -0.1, 0);
    this.pelvis = part(pg, shorts);
    // neck + head + helmet
    this.neck = part(limbGeo(0.05, 0.045, 0.09, 0, 10), MAT.skin);
    this.head = new THREE.Group(); this.root.add(this.head);
    const hel = mesh(new THREE.SphereGeometry(0.135, 24, 18), helmet); hel.scale.set(1, 1.02, 1.12); hel.position.set(0, 0.1, 0.01); this.head.add(hel);
    const chin = mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 16, Math.PI), helmet); chin.rotation.set(Math.PI / 2 + 0.3, 0, 0); chin.position.set(0, 0.03, -0.04); chin.scale.set(1, 1.2, 1); this.head.add(chin);
    const peak = mesh(roundedBox(0.2, 0.014, 0.13, 0.006), accent); peak.position.set(0, 0.19, -0.17); peak.rotation.x = 0.25; this.head.add(peak);
    const gog = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 20, 1, true, -1.1, 2.2), MAT.goggle); gog.rotation.y = Math.PI; gog.position.set(0, 0.1, 0.0); gog.scale.set(1.01, 1, 1.13); this.head.add(gog);
    const gstrap = mesh(new THREE.TorusGeometry(0.138, 0.012, 4, 24), MAT.vestDark); gstrap.rotation.x = Math.PI / 2; gstrap.position.y = 0.1; gstrap.scale.set(1.0, 1.14, 1); this.head.add(gstrap);
    const face = mesh(new THREE.SphereGeometry(0.09, 12, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4), MAT.skin); face.position.set(0, 0.08, -0.04); this.head.add(face);
    // arms and legs
    this.arms = [-1, 1].map(() => ({
      upper: part(limbGeo(0.052, 0.042, this.L.upper, 0.008), rash),
      fore: part(limbGeo(0.042, 0.032, this.L.fore, 0.006, 12, 0.3), rash),
      hand: part(this.handGeo(), MAT.glove),
      sh: part(new THREE.SphereGeometry(0.062, 12, 10), vest),
    }));
    this.legs = [-1, 1].map(() => ({
      thigh: part(limbGeo(0.085, 0.058, this.L.thigh, 0.012), shorts),
      shin: part(limbGeo(0.052, 0.04, this.L.shin, 0.012, 12, 0.25), MAT.skin),
      foot: part(this.footGeo(), MAT.rubber),
    }));
    this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
    this.Y = V(0, 1, 0);
  }
  handGeo() {
    const palm = roundedBox(0.085, 0.035, 0.1, 0.017); palm.translate(0, 0, -0.045);
    const fingers = new THREE.TorusGeometry(0.03, 0.017, 6, 10, Math.PI * 1.2); fingers.rotateY(Math.PI / 2); fingers.translate(0, -0.012, -0.1);
    const thumb = limbGeo(0.013, 0.011, 0.05, 0, 6); thumb.rotateX(-1.2); thumb.translate(0.035, -0.01, -0.03);
    return mergeGeometries([palm.toNonIndexed(), fingers.toNonIndexed(), thumb.toNonIndexed()]);
  }
  footGeo() {
    const g = roundedBox(0.1, 0.08, 0.26, 0.035); g.translate(0, -0.02, -0.07);
    return g;
  }
  place(o, a, b) {
    const d = b.clone().sub(a);
    const l = d.length();
    o.position.copy(a);
    o.quaternion.setFromUnitVectors(this.Y, d.divideScalar(l || 1));
  }
  // Two-bone IK: returns the joint position bending toward the pole.
  ik(a, t, l1, l2, pole) {
    const d = t.clone().sub(a);
    let dl = d.length();
    const maxL = (l1 + l2) * 0.999;
    if (dl > maxL) { d.setLength(maxL); dl = maxL; }
    dl = Math.max(dl, Math.abs(l1 - l2) + 0.01);
    const n = d.clone().divideScalar(dl);
    const ca = clamp((l1 * l1 + dl * dl - l2 * l2) / (2 * l1 * dl), -1, 1);
    const b = pole.clone().sub(n.clone().multiplyScalar(pole.dot(n))).normalize();
    const sa = Math.sqrt(1 - ca * ca);
    return [a.clone().add(n.clone().multiplyScalar(l1 * ca)).add(b.multiplyScalar(l1 * sa)), a.clone().add(n.multiplyScalar(dl))];
  }
  // p: { pelvis: Vector3, lean, roll, yaw, headYaw, grips: [V,V], feet: [V,V], gripDir: [V,V] }
  pose(p) {
    const rotP = new THREE.Euler(p.pitch * 0.35, p.yaw * 0.4, p.roll * 0.6, 'YXZ');
    const qp = new THREE.Quaternion().setFromEuler(rotP);
    const rotT = new THREE.Euler(-p.pitch, p.yaw, p.roll, 'YXZ');
    const qt = new THREE.Quaternion().setFromEuler(rotT);
    this.pelvis.position.copy(p.pelvis); this.pelvis.quaternion.copy(qp);
    this.torso.position.copy(p.pelvis); this.torso.quaternion.copy(qt);
    const up = V(0, 1, 0).applyQuaternion(qt);
    const neckBase = p.pelvis.clone().add(up.clone().multiplyScalar(this.L.torso + 0.03));
    const headPos = neckBase.clone().add(V(0, 0.08, -0.02).applyQuaternion(qt));
    this.place(this.neck, neckBase.clone().sub(up.clone().multiplyScalar(0.03)), headPos);
    this.head.position.copy(headPos);
    // head stays roughly level and looks ahead / into the turn
    this.head.quaternion.setFromEuler(new THREE.Euler(-0.15 + p.pitch * 0.25, p.headYaw, p.roll * 0.35, 'YXZ'));
    // arms
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;
      const sh = p.pelvis.clone().add(V(s * 0.19, this.L.torso - 0.06, 0.02).applyQuaternion(qt));
      const arm = this.arms[i];
      arm.sh.position.copy(sh);
      const wrist = p.grips[i].clone().add(V(0, 0.012, 0.075).applyQuaternion(p.gripQ || new THREE.Quaternion()));
      const pole = V(s * 0.9, -0.5, 0.6);
      const [el, tgt] = this.ik(sh, wrist, this.L.upper, this.L.fore, pole);
      this.place(arm.upper, sh, el);
      this.place(arm.fore, el, tgt);
      arm.hand.position.copy(tgt);
      // hand: forward along forearm, palm down onto the bar
      const fd = tgt.clone().sub(el).normalize();
      const look = new THREE.Matrix4().lookAt(V(0, 0, 0), fd, V(0, 1, 0));
      arm.hand.quaternion.setFromRotationMatrix(look);
      arm.hand.rotateY(Math.PI);
      arm.hand.rotateZ(-s * 0.4);
    }
    // legs
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;
      const hip = p.pelvis.clone().add(V(s * 0.095, -0.06, 0).applyQuaternion(qp));
      const leg = this.legs[i];
      const ankle = p.feet[i].clone().add(V(0, 0.07, 0.06));
      const pole = V(s * 0.35, 0.3, -1);
      const [knee, tgt] = this.ik(hip, ankle, this.L.thigh, this.L.shin, pole);
      this.place(leg.thigh, hip, knee);
      this.place(leg.shin, knee, tgt);
      leg.foot.position.copy(tgt);
      leg.foot.quaternion.setFromEuler(new THREE.Euler(0.1, s * 0.12, 0));
    }
  }
}

// ---------------------------------------------------------------------------
// Generic boat hull. Cross-sections have an inner "well" so cockpits are open.
// ---------------------------------------------------------------------------
export function hull({ L, B, D, deadrise = 0.35, bowRise = 0.6, flare = 0.08, well = () => 0, wellW = 0.82, colors, transom = 0.9, bowFine = 0.42, keelDrop = 0 }) {
  const rings = [];
  const NS = 36;
  const W = (s) => (B / 2) * Math.pow(smooth(0, bowFine, s), 0.55) * lerp(1, transom, smooth(0.7, 1, s)) + 0.02;
  const keel = (s) => -D * 0.35 - keelDrop * Math.sin(s * Math.PI) + bowRise * D * Math.pow(1 - smooth(0, 0.45, s), 2);
  const sheer = (s) => D * 0.65 + D * 0.18 * Math.pow(1 - s, 2);
  for (let j = 0; j <= NS; j++) {
    const s = j / NS;
    const z = lerp(-L / 2, L / 2, s);
    const w = W(s), k = keel(s), sh = sheer(s), wl = clamp(well(s), 0, 1) * D * 0.75;
    const t = 0.07;
    const c0 = k + deadrise * w + 0.05;
    const sideP = [];
    for (let q = 1; q <= 6; q++) { const tq = q / 7; sideP.push([w * (1 + flare * Math.sin(tq * Math.PI / 2)), lerp(c0, sh, tq)]); }
    const half = [
      [0, k], [0.5 * w, k + deadrise * w * 0.5], [0.9 * w, k + deadrise * w * 0.92], [w, c0],
      ...sideP, [w * (1 + flare), sh],
      [w * (1 + flare) - t, sh + 0.02], [Math.max(w * (1 + flare) - t * 2, 0.05), sh - 0.02 - wl * 0.9],
      [Math.max(w * wellW, 0.05), sh - wl], [0, sh - wl + 0.02 * (1 - wl)],
    ];
    const ring = [];
    for (const [x, y] of half) ring.push(V(x, y, z));
    for (let i = half.length - 2; i > 0; i--) ring.push(V(-half[i][0], half[i][1], z));
    rings.push(ring);
  }
  const cTop = new THREE.Color(colors.top), cBottom = new THREE.Color(colors.bottom), cDeck = new THREE.Color(colors.deck), cStripe = new THREE.Color(colors.stripe ?? colors.top), cBoot = new THREE.Color(colors.boot ?? 0x111111);
  const nRing = rings[0].length, hl = (nRing + 2) / 2;
  const g = loft(rings, { capEnd: true, color: (p, s, u, out) => {
    const i = Math.round(u * nRing);
    const j = i < hl ? i : nRing - i;
    const inner = j >= hl - 4;
    if (inner) out.copy(cDeck);
    else if (p.y < -0.02) out.copy(cBottom);
    else if (p.y < 0.06) out.copy(cBoot);
    else if (colors.stripeY && Math.abs(p.y - colors.stripeY * D) < D * 0.06) out.copy(cStripe);
    else out.copy(cTop);
  } });
  return { geo: g, W, sheer, keel };
}

function figureSeated(shirt, cap) {
  const g = new THREE.Group();
  const body = mesh(limbGeo(0.17, 0.15, 0.48, 0.01, 12), new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.8 }));
  body.scale.set(1, 1, 0.75); g.add(body);
  const head = mesh(new THREE.SphereGeometry(0.11, 12, 10), MAT.skin); head.position.y = 0.62; g.add(head);
  if (cap) { const c = mesh(new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, 1.4), new THREE.MeshStandardMaterial({ color: cap, roughness: 0.7 })); c.position.y = 0.64; g.add(c); }
  for (const s of [-1, 1]) { const a = mesh(limbGeo(0.045, 0.035, 0.5, 0, 8), MAT.skin); a.position.set(s * 0.2, 0.42, 0); a.rotation.x = -2.0; a.rotation.z = -s * 0.15; g.add(a); }
  return g;
}

export function makeSpeedboat(seed) {
  const r = rng(seed);
  const palette = [
    { top: 0xf4f4f2, bottom: 0x1a2a44, deck: 0xdcd6c8, stripe: 0xc02a2a, stripeY: 0.45 },
    { top: 0x202a3a, bottom: 0xf0f0ee, deck: 0xd8d2c4, stripe: 0xf0f0ee, stripeY: 0.4 },
    { top: 0xf6f6f4, bottom: 0xf6f6f4, deck: 0xcfc8b8, stripe: 0x1e6fb8, stripeY: 0.42 },
    { top: 0x9e1e22, bottom: 0xf2f2f0, deck: 0xddd6c6, stripe: 0x111111, stripeY: 0.45 },
  ][r.int(0, 3)];
  const L = r.range(7.5, 9.5), B = L * 0.32, D = 1.25;
  const g = new THREE.Group();
  const h = hull({ L, B, D, deadrise: 0.42, bowRise: 0.5, flare: 0.1, well: (s) => smooth(0.33, 0.4, s) * (1 - smooth(0.9, 0.95, s)), colors: { ...palette, boot: 0x0c0c0c } });
  g.add(mesh(h.geo, MAT.gel));
  const sz = (s) => lerp(-L / 2, L / 2, s);
  // windscreen
  const wsg = new THREE.CylinderGeometry(B * 0.48, B * 0.48, 0.45, 20, 1, true, -1.25, 2.5);
  const ws = mesh(wsg, MAT.glass, false, false); ws.material = MAT.glass; ws.rotation.y = Math.PI; ws.position.set(0, h.sheer(0.36) + 0.2, sz(0.42)); ws.scale.set(1, 1, 0.55); g.add(ws);
  // console, seats, engine(s)
  const con = mesh(roundedBox(0.7, 0.7, 0.6, 0.08), MAT.white); con.position.set(0.35, h.sheer(0.5) - 0.45, sz(0.47)); g.add(con);
  const wheel = mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 18), MAT.blackPlastic); wheel.position.set(0.35, h.sheer(0.5) - 0.02, sz(0.5)); wheel.rotation.x = -0.6; g.add(wheel);
  for (const sx of [-0.45, 0.45]) {
    const seat = mesh(roundedBox(0.55, 0.35, 0.55, 0.1), MAT.offWhite); seat.position.set(sx, h.sheer(0.6) - 0.5, sz(0.6)); g.add(seat);
    const back = mesh(roundedBox(0.55, 0.5, 0.15, 0.06), MAT.offWhite); back.position.set(sx, h.sheer(0.6) - 0.15, sz(0.65)); g.add(back);
  }
  const bench = mesh(roundedBox(B * 0.8, 0.35, 0.6, 0.1), MAT.offWhite); bench.position.set(0, h.sheer(0.85) - 0.5, sz(0.86)); g.add(bench);
  const drv = figureSeated(r.pick([0x2a5a8a, 0xe8e2d0, 0x333333, 0xb83a2a]), r.chance(0.6) ? r.pick([0x111111, 0xf2f2f2, 0x1a3a6a]) : null);
  drv.position.set(0.35, h.sheer(0.6) - 0.35, sz(0.6)); g.add(drv);
  if (r.chance(0.5)) { const p2 = figureSeated(r.pick([0xf2c8a0, 0x7ab0d0, 0xe85a5a]), null); p2.position.set(-0.45, h.sheer(0.6) - 0.35, sz(0.6)); g.add(p2); }
  const twin = r.chance(0.5);
  for (const sx of twin ? [-0.38, 0.38] : [0]) {
    const cowl = mesh(roundedBox(0.42, 0.62, 0.55, 0.12), twin ? MAT.white : MAT.satinBlack); cowl.position.set(sx, h.sheer(1) - 0.05, L / 2 + 0.12); g.add(cowl);
    const leg = mesh(new THREE.BoxGeometry(0.12, 0.9, 0.22), MAT.satinBlack); leg.position.set(sx, h.sheer(1) - 0.7, L / 2 + 0.18); g.add(leg);
  }
  g.userData = { L, B, H: 1.9, draft: 0.25 };
  return compact(g);
}

export function makeFishingBoat(seed) {
  const r = rng(seed);
  const pal = r.pick([
    { top: 0x2a4a7a, bottom: 0x7a2018, deck: 0x6a5a48, stripe: 0xe8e4da, stripeY: 0.55 },
    { top: 0xe6e0d0, bottom: 0x1d3b2a, deck: 0x5d5346, stripe: 0x2a6a4a, stripeY: 0.5 },
    { top: 0x8a2a22, bottom: 0x1a1a1a, deck: 0x5a4c3e, stripe: 0xe8e2d0, stripeY: 0.55 },
  ]);
  const L = r.range(11, 14), B = L * 0.33, D = 2.0;
  const g = new THREE.Group();
  const h = hull({ L, B, D, deadrise: 0.25, bowRise: 0.45, flare: 0.06, bowFine: 0.5, transom: 0.85, well: (s) => smooth(0.15, 0.2, s) * 0.55, wellW: 0.9, colors: { ...pal, boot: 0x101010 } });
  g.add(mesh(h.geo, MAT.hullPaint));
  const sz = (s) => lerp(-L / 2, L / 2, s);
  const deckY = h.sheer(0.4) - D * 0.75 * 0.55;
  const whMat = new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.6 });
  const wh = mesh(roundedBox(B * 0.62, 2.0, L * 0.24, 0.08), whMat); wh.position.set(0, deckY + 1.0, sz(0.36)); g.add(wh);
  const win = mesh(new THREE.BoxGeometry(B * 0.63, 0.5, L * 0.245), MAT.darkGlass); win.position.set(0, deckY + 1.55, sz(0.36)); g.add(win);
  const roof = mesh(roundedBox(B * 0.7, 0.12, L * 0.28, 0.04), whMat); roof.position.set(0, deckY + 2.05, sz(0.36)); g.add(roof);
  const mast = mesh(new THREE.CylinderGeometry(0.07, 0.09, 6, 8), MAT.offWhite); mast.position.set(0, deckY + 4, sz(0.3)); g.add(mast);
  const radar = mesh(new THREE.BoxGeometry(0.8, 0.12, 0.2), MAT.blackPlastic); radar.position.set(0, deckY + 5.2, sz(0.3)); g.add(radar);
  for (const s of [-1, 1]) {
    const out = mesh(new THREE.CylinderGeometry(0.035, 0.05, 7, 6), MAT.alu);
    out.position.set(s * 2.4, deckY + 4.3, sz(0.32)); out.rotation.z = -s * 0.85; g.add(out);
  }
  const boom = mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 6), MAT.rust); boom.position.set(0, deckY + 2.0, sz(0.86)); boom.rotation.x = -0.7; g.add(boom);
  for (let i = 0; i < 6; i++) {
    const c = mesh(new THREE.BoxGeometry(0.6, 0.35, 0.45), new THREE.MeshStandardMaterial({ color: r.pick([0x2a6ab0, 0xe07a20, 0xd0d0c0, 0x30a060]), roughness: 0.7 }));
    c.position.set(r.range(-B * 0.3, B * 0.3), deckY + 0.18 + (i % 2) * 0.35, sz(r.range(0.62, 0.9))); c.rotation.y = r.range(-0.3, 0.3); g.add(c);
  }
  const net = mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3d4a3a, roughness: 1 })); net.scale.set(1.4, 0.45, 1); net.position.set(-B * 0.15, deckY + 0.2, sz(0.8)); g.add(net);
  g.userData = { L, B, H: 3.2, draft: 0.5 };
  return compact(g);
}

export function makeYacht(seed) {
  const r = rng(seed);
  const L = r.range(22, 32), B = L * 0.24, D = 2.6;
  const dark = r.chance(0.3);
  const g = new THREE.Group();
  const h = hull({ L, B, D, deadrise: 0.3, bowRise: 0.55, flare: 0.12, bowFine: 0.5, transom: 0.95, colors: { top: dark ? 0x1b2433 : 0xf5f5f2, bottom: dark ? 0xf0f0ee : 0xf5f5f2, deck: 0xb08a5c, stripe: 0x10161c, stripeY: 0.42, boot: 0x223a5a } });
  g.add(mesh(h.geo, MAT.gel));
  const sz = (s) => lerp(-L / 2, L / 2, s);
  const deck = h.sheer(0.5);
  // superstructure tiers: lofted rounded slabs with sloped fronts
  const tier = (z0, z1, w, y0, hgt, slope, mat) => {
    const rings = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      const z = lerp(z0, z1, t);
      const front = smooth(0, 0.3, t);
      const ring = [];
      const N = 16;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const cx = Math.cos(a), cy = Math.sin(a);
        const px = Math.sign(cx) * Math.pow(Math.abs(cx), 0.3) * w * 0.5 * lerp(0.75, 1, front);
        const ht = hgt * lerp(slope, 1, front);
        const py = (Math.sign(cy) * Math.pow(Math.abs(cy), 0.3) * 0.5 + 0.5) * ht;
        ring.push(V(px, y0 + py, z));
      }
      rings.push(ring);
    }
    return mesh(loft(rings, { capStart: true, capEnd: true }), mat);
  };
  const sup = MAT.white;
  g.add(tier(sz(0.28), sz(0.86), B * 0.86, deck - 0.05, 2.2, 0.35, sup));
  const band1 = tier(sz(0.3), sz(0.84), B * 0.87, deck + 0.75, 1.0, 0.3, MAT.darkGlass); g.add(band1);
  g.add(tier(sz(0.4), sz(0.78), B * 0.72, deck + 2.1, 1.9, 0.4, sup));
  const band2 = tier(sz(0.42), sz(0.76), B * 0.73, deck + 2.6, 0.9, 0.3, MAT.darkGlass); g.add(band2);
  g.add(tier(sz(0.5), sz(0.72), B * 0.55, deck + 3.95, 0.5, 0.5, sup));
  // radar arch
  const arch = mesh(new THREE.TorusGeometry(B * 0.22, 0.12, 6, 14, Math.PI), sup); arch.position.set(0, deck + 4.4, sz(0.66)); arch.scale.set(1, 1.2, 1); g.add(arch);
  const dome = mesh(new THREE.SphereGeometry(0.35, 12, 10), MAT.white); dome.position.set(0, deck + 5.6, sz(0.66)); g.add(dome);
  const ant = mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 4), MAT.white); ant.position.set(0.5, deck + 6, sz(0.67)); g.add(ant);
  // hull window strip
  for (const s of [-1, 1]) {
    const hw = mesh(roundedBox(0.04, 0.35, L * 0.22, 0.03), MAT.darkGlass); hw.position.set(s * (h.W(0.45) * 1.12 + 0.01), D * 0.25, sz(0.45)); hw.rotation.z = -s * 0.1; g.add(hw);
  }
  const plat = mesh(new THREE.BoxGeometry(B * 0.9, 0.15, 1.6), MAT.teak); plat.position.set(0, 0.35, L / 2 + 0.7); g.add(plat);
  g.userData = { L, B, H: 7, draft: 1.0 };
  return compact(g);
}

export function makeSailboat(seed) {
  const r = rng(seed);
  const L = r.range(9, 13), B = L * 0.32, D = 1.4;
  const g = new THREE.Group();
  const h = hull({ L, B, D, deadrise: 0.5, bowRise: 0.4, flare: 0.05, bowFine: 0.55, transom: 0.75, colors: { top: r.pick([0xf5f5f2, 0x1d2b44, 0xe6dccb]), bottom: 0x8a1f1a, deck: 0xd8d0c0, boot: 0x1d2b44 } });
  g.add(mesh(h.geo, MAT.gel));
  const cab = mesh(roundedBox(B * 0.55, 0.6, L * 0.3, 0.12), MAT.white); cab.position.set(0, h.sheer(0.4) + 0.15, lerp(-L / 2, L / 2, 0.45)); g.add(cab);
  const mastH = L * 1.35;
  const mast = mesh(new THREE.CylinderGeometry(0.06, 0.09, mastH, 8), MAT.alu); mast.position.set(0, h.sheer(0.35) + mastH / 2, lerp(-L / 2, L / 2, 0.35)); g.add(mast);
  const boom = mesh(new THREE.CylinderGeometry(0.05, 0.05, L * 0.42, 6), MAT.alu); boom.rotation.x = Math.PI / 2; boom.position.set(0, h.sheer(0.35) + 1.2, lerp(-L / 2, L / 2, 0.35) + L * 0.21); g.add(boom);
  const sail = mesh(new THREE.CylinderGeometry(0.16, 0.12, L * 0.4, 8), new THREE.MeshStandardMaterial({ color: r.pick([0x1d3a6a, 0xe8e4d8, 0x2a5a3a]), roughness: 0.8 })); sail.rotation.x = Math.PI / 2; sail.position.copy(boom.position).add(V(0, 0.18, 0)); g.add(sail);
  g.userData = { L, B, H: mastH, draft: 0.4 };
  return compact(g);
}

// --- hazards & collectibles -------------------------------------------------
export function makeBuoy(kind) {
  const g = new THREE.Group();
  const mat = kind === 'red' ? MAT.buoyRed : kind === 'green' ? MAT.buoyGreen : MAT.buoyYellow;
  const float = mesh(new THREE.CylinderGeometry(0.75, 0.6, 0.7, 18), mat); float.position.y = 0.1; g.add(float);
  const band = mesh(new THREE.CylinderGeometry(0.77, 0.77, 0.12, 18), MAT.pylonWhite); band.position.y = 0.38; g.add(band);
  let topY = 0.45;
  if (kind === 'red') { const can = mesh(new THREE.CylinderGeometry(0.42, 0.45, 1.3, 14), mat); can.position.y = 1.1; g.add(can); topY = 1.75; }
  else if (kind === 'green') { const cone = mesh(new THREE.ConeGeometry(0.5, 1.4, 14), mat); cone.position.y = 1.15; g.add(cone); topY = 1.85; }
  else { const sph = mesh(new THREE.SphereGeometry(0.55, 16, 12), mat); sph.position.y = 0.95; g.add(sph); const x = mesh(new THREE.BoxGeometry(0.7, 0.1, 0.1), mat); x.position.y = 1.7; x.rotation.z = 0.78; const x2 = x.clone(); x2.rotation.z = -0.78; g.add(x, x2); topY = 1.75; }
  const cage = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 4), MAT.alu); cage.position.y = topY + 0.2; g.add(cage);
  const lamp = mesh(new THREE.SphereGeometry(0.08, 8, 6), kind === 'green' ? MAT.lampGreen : kind === 'red' ? MAT.lampRed : MAT.lampRed); lamp.position.y = topY + 0.48; g.add(lamp);
  return compact(g);
}

const rockGeos = [];
export function rockGeo(i) {
  if (!rockGeos.length) {
    for (let k = 0; k < 6; k++) {
      const g = new THREE.IcosahedronGeometry(1, 3);
      const p = g.attributes.position;
      const r = rng(100 + k);
      const ox = r() * 50, oz = r() * 50;
      const strata = r.range(2, 5);
      const v = new THREE.Vector3();
      const col = [];
      for (let j = 0; j < p.count; j++) {
        v.fromBufferAttribute(p, j);
        const n = noise2(v.x * 1.6 + ox, v.z * 1.6 + v.y * 1.3 + oz) * 0.28 + noise2(v.x * 4 + oz, v.y * 4 + ox) * 0.09;
        let s = 1 + n;
        v.multiplyScalar(s);
        v.y = v.y > 0 ? v.y * 0.8 + Math.sin(v.y * strata) * 0.04 : v.y * 0.6;
        // flatten into blocky facets
        v.x = Math.round(v.x * 7) / 7 * 0.35 + v.x * 0.65;
        p.setXYZ(j, v.x, v.y, v.z);
        const t = clamp(0.5 + n, 0, 1);
        const wet = v.y < 0.25 ? 0.55 : 1;
        const base = [0.2 + t * 0.1, 0.18 + t * 0.08, 0.16 + t * 0.06];
        col.push(base[0] * wet, base[1] * wet, base[2] * wet * 1.02);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      rockGeos.push(g);
    }
  }
  return rockGeos[i % rockGeos.length];
}

export function makeRock(seed, size) {
  const r = rng(seed);
  const g = new THREE.Group();
  const m = mesh(rockGeo(r.int(0, 5)), MAT.rock);
  m.scale.set(size * r.range(0.8, 1.3), size * r.range(0.45, 0.85), size * r.range(0.8, 1.3));
  m.rotation.y = r() * 6.28;
  m.position.y = -size * 0.12;
  g.add(m);
  if (r.chance(0.6)) {
    const m2 = mesh(rockGeo(r.int(0, 5)), MAT.rock);
    const s2 = size * r.range(0.35, 0.6);
    m2.scale.set(s2, s2 * 0.7, s2);
    m2.position.set(r.range(-1, 1) * size * 0.8, -s2 * 0.2, r.range(-1, 1) * size * 0.8);
    g.add(m2);
  }
  return g;
}

export function makeDebris(kind, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  if (kind === 'log') {
    const l = r.range(3, 5.5);
    const c = mesh(new THREE.CylinderGeometry(0.22, 0.26, l, 10), MAT.woodDark); c.rotation.z = Math.PI / 2; g.add(c);
    const stub = mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.6, 6), MAT.woodDark); stub.position.set(l * 0.2, 0.2, 0); stub.rotation.z = -0.6; g.add(stub);
    g.userData = { hw: l / 2, hl: 0.3, h: 0.35 };
  } else if (kind === 'pallet') {
    for (let i = 0; i < 5; i++) { const p = mesh(new THREE.BoxGeometry(1.2, 0.03, 0.16), MAT.crate); p.position.set(0, 0.12, -0.5 + i * 0.25); g.add(p); }
    for (const x of [-0.5, 0, 0.5]) { const b = mesh(new THREE.BoxGeometry(0.12, 0.1, 1.2), MAT.crate); b.position.set(x, 0.05, 0); g.add(b); }
    g.rotation.z = 0.08;
    g.userData = { hw: 0.65, hl: 0.65, h: 0.3 };
  } else if (kind === 'barrel') {
    const b = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14), r.chance(0.5) ? MAT.barrel : MAT.rust); b.rotation.z = Math.PI / 2; b.position.y = 0.05; g.add(b);
    for (const x of [-0.3, 0.3]) { const ring = mesh(new THREE.TorusGeometry(0.305, 0.02, 4, 16), MAT.alu); ring.rotation.y = Math.PI / 2; ring.position.set(x, 0.05, 0); g.add(ring); }
    g.userData = { hw: 0.5, hl: 0.35, h: 0.4 };
  } else {
    const c = mesh(roundedBox(0.9, 0.6, 0.7, 0.04), MAT.crate); c.position.y = 0.05; g.add(c);
    g.userData = { hw: 0.5, hl: 0.4, h: 0.45 };
  }
  return compact(g);
}

export function makePylon() {
  const g = new THREE.Group();
  const prof = [[0, 0.62], [0.2, 0.66], [1.0, 0.6], [2.0, 0.48], [2.9, 0.32], [3.3, 0.18], [3.45, 0.01]];
  const lg = new THREE.LatheGeometry(prof.map(([y, r]) => new THREE.Vector2(r, y)), 20);
  const p = mesh(lg, MAT.pylon); p.position.y = -0.2; g.add(p);
  for (const y of [1.1, 2.2]) { const b = mesh(new THREE.CylinderGeometry(0.585 - (y - 1) * 0.12, 0.6 - (y - 1) * 0.12, 0.22, 20), MAT.pylonWhite); b.position.y = y - 0.2; g.add(b); }
  const pole = mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 4), MAT.alu); pole.position.y = 3.7; g.add(pole);
  const flagG = new THREE.PlaneGeometry(0.6, 0.38, 6, 1); flagG.translate(0.3, 0, 0);
  const flag = mesh(flagG, new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8 }), false);
  flag.position.y = 4.05; flag.userData.keep = true; g.add(flag);
  const c = compact(g);
  c.userData.flag = flag;
  return c;
}

export function makeToken() {
  const g = new THREE.Group();
  const disc = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.09, 32), MAT.gold, true, false); disc.rotation.x = Math.PI / 2; g.add(disc);
  const rim = mesh(new THREE.TorusGeometry(0.5, 0.07, 10, 36), MAT.goldDark, true, false); g.add(rim);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const rr = i % 2 ? 0.14 : 0.32; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i) star.lineTo(x, y); else star.moveTo(x, y); }
  const sg = new THREE.ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
  sg.translate(0, 0, 0.04);
  const s1 = mesh(sg, MAT.goldDark, false, false); g.add(s1);
  const s2 = mesh(sg.clone().rotateY(Math.PI), MAT.goldDark, false, false); g.add(s2);
  const glow = new THREE.Sprite(MAT.glowGold); glow.scale.set(3.2, 3.2, 1); g.add(glow);
  g.scale.setScalar(1.3);
  const c = compact(g);
  c.scale.setScalar(1.3);
  return c;
}

export function makeBoostRing() {
  const g = new THREE.Group();
  const ring = mesh(new THREE.TorusGeometry(1.5, 0.11, 12, 48), MAT.boost, false, false); g.add(ring);
  const ring2 = mesh(new THREE.TorusGeometry(1.25, 0.03, 6, 48), MAT.boostCore, false, false); g.add(ring2);
  // chevrons
  const sh = new THREE.Shape();
  sh.moveTo(-0.4, -0.15); sh.lineTo(0, 0.2); sh.lineTo(0.4, -0.15); sh.lineTo(0.4, 0.05); sh.lineTo(0, 0.4); sh.lineTo(-0.4, 0.05); sh.closePath();
  const cg = new THREE.ShapeGeometry(sh);
  for (let i = 0; i < 2; i++) { const c = mesh(cg, MAT.boostCore, false, false); c.position.y = -0.35 + i * 0.45; g.add(c); }
  const glow = new THREE.Sprite(MAT.glowCyan); glow.scale.set(5, 5, 1); g.add(glow);
  // float collar on the water
  const fl = mesh(new THREE.TorusGeometry(0.5, 0.18, 8, 20), MAT.satinBlack); fl.rotation.x = Math.PI / 2; fl.position.y = -1.6; g.add(fl);
  return compact(g);
}
