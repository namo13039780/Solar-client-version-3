// First-person gloves: fit the "Tactical Combat Gloves" model onto the hands of the FPS arms rig and
// give every glove vertex the bone weights of the nearest point of the rig's own hands, so the
// gloves bend with the fingers when the hands grip and reload.
//
// Input : assets-src/glove/tactical_gloves.glb  (by Exactly / txyrm70, Sketchfab, CC BY 4.0: a pair of
//                                               flat gloves, fingers along +y, side by side along z)
//         assets-src/ak/m4-fps-anims.glb        (the arms rig; its bind pose has flat open hands)
// Output: web/assets/gloves.glb - one mesh per hand, in the rig's hand-mesh space, with JOINTS_0 /
//                                 WEIGHTS_0 pointing at the rig's skin (the game binds them to it)
// run: node tools/make_gloves.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// ---- the rig: hand vertices (bind pose, mesh space) with their skin weights ----
const rig = await io.read(join(ROOT, 'assets-src/ak/m4-fps-anims.glb'));
const jointNames = rig.getRoot().listSkins()[0].listJoints().map((j) => j.getName());
const rigVerts = [];                       // { p, j: [4], w: [4], side: 'R'|'L'|'' }
for (const name of ['Hand_Mesh_Glove_D_0', 'Hand_Mesh_Hand_D_0']) {
  const pr = rig.getRoot().listMeshes().find((m) => m.getName() === name).listPrimitives()[0];
  const P = pr.getAttribute('POSITION'), J = pr.getAttribute('JOINTS_0'), W = pr.getAttribute('WEIGHTS_0');
  for (let i = 0; i < P.getCount(); i++) {
    const j = J.getElement(i, []), w = W.getElement(i, []), top = jointNames[j[w.indexOf(Math.max(...w))]];
    rigVerts.push({ p: new THREE.Vector3(...P.getElement(i, [])), j, w, side: /^RightHand/.test(top) ? 'R' : /^LeftHand/.test(top) ? 'L' : '', glove: name.includes('Glove') });
  }
}
const handPts = (s) => rigVerts.filter((v) => v.side === s && v.glove).map((v) => v.p);

// ---- the gloves: simplify a little, split the pair ----
const doc = await io.read(join(ROOT, 'assets-src/glove/tactical_gloves.glb'));
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: 0.002 }));
const gnode = doc.getRoot().listNodes().find((n) => n.getMesh());
const GW = new THREE.Matrix4().fromArray(gnode.getWorldMatrix());
const gprim = gnode.getMesh().listPrimitives()[0];
const GP = gprim.getAttribute('POSITION'), GN = gprim.getAttribute('NORMAL'), GUV = gprim.getAttribute('TEXCOORD_0'), GI = gprim.getIndices();
const gpts = [], gnrm = [];
const NM = new THREE.Matrix3().getNormalMatrix(GW);
for (let i = 0; i < GP.getCount(); i++) { gpts.push(new THREE.Vector3(...GP.getElement(i, [])).applyMatrix4(GW)); gnrm.push(new THREE.Vector3(...GN.getElement(i, [])).applyMatrix3(NM).normalize()); }
const gloveOf = (i) => (gpts[i].z < -0.05 ? 0 : 1);   // the two gloves sit either side of z = -0.05

// ---- fit: 24 axis rotations x scale from length x translation refined by nearest points ----
const rotations = [];
const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
for (const a of axes) for (const b of axes) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  if (Math.abs(A.dot(B)) > 0.5) continue;
  const C = new THREE.Vector3().crossVectors(A, B);
  rotations.push(new THREE.Matrix4().makeBasis(A, B, C));   // user x,y,z -> these pack directions
}
const nearest = (p, pts) => { let d = Infinity; for (const q of pts) { const e = p.distanceToSquared(q); if (e < d) d = e; } return Math.sqrt(d); };
const centroid = (pts) => pts.reduce((c, p) => c.add(p), new THREE.Vector3()).divideScalar(pts.length);
const fits = [];
for (const gi of [0, 1]) {
  const idx = [...gpts.keys()].filter((i) => gloveOf(i) === gi);
  const hand = idx.filter((i) => gpts[i].y > -0.22);                  // the glove without its cuff
  const hc = centroid(hand.map((i) => gpts[i]));
  const sample = hand.filter((_, k) => k % 6 === 0).map((i) => gpts[i]);
  for (const side of ['R', 'L']) {
    const target = handPts(side), tc = centroid(target), tsample = target.filter((_, k) => k % 3 === 0);
    const tb = new THREE.Box3().setFromPoints(target), tsize = tb.getSize(new THREE.Vector3());
    for (const R of rotations) {
      const rot = sample.map((p) => p.clone().sub(hc).applyMatrix4(R));
      const rb = new THREE.Box3().setFromPoints(rot), rs = rb.getSize(new THREE.Vector3());
      const s = Math.max(tsize.x, tsize.y, tsize.z) / Math.max(rs.x, rs.y, rs.z) * 1.04;   // a glove is a bit bigger than the hand
      let off = tc.clone();
      let pts = rot.map((p) => p.clone().multiplyScalar(s).add(off));
      for (let it = 0; it < 6; it++) {   // move it so the hand sits inside the glove
        const shift = new THREE.Vector3();
        for (const q of tsample) { let best = null, bd = Infinity; for (const p of pts) { const e = p.distanceToSquared(q); if (e < bd) { bd = e; best = p; } } shift.add(q.clone().sub(best)); }
        shift.divideScalar(tsample.length); off.add(shift); pts = pts.map((p) => p.add(shift));
      }
      const score = tsample.reduce((a, q) => a + nearest(q, pts), 0) / tsample.length + pts.filter((_, k) => k % 3 === 0).reduce((a, p) => a + nearest(p, tsample), 0) / Math.ceil(pts.length / 3);
      fits.push({ gi, side, R, s, off, hc, score });
    }
  }
}
const best = (gi, side) => fits.filter((f) => f.gi === gi && f.side === side).sort((a, b) => a.score - b.score)[0];
const pairA = best(0, 'R').score + best(1, 'L').score, pairB = best(0, 'L').score + best(1, 'R').score;
const pick = pairA <= pairB ? [best(0, 'R'), best(1, 'L')] : [best(0, 'L'), best(1, 'R')];
for (const f of pick) console.log(`glove ${f.gi} -> ${f.side} hand, scale ${f.s.toFixed(1)}, fit ${f.score.toFixed(2)} cm`);

// ---- bone weights from the nearest rig vertices (4 nearest, by distance) ----
const out = new (await import('@gltf-transform/core')).Document();
const buf = out.createBuffer();
const tex = (() => {
  const t = doc.getRoot().listTextures()[0];
  const img = execFileSync('python3', ['-I', '-c', `
import sys, io
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.thumbnail((512, 512), Image.LANCZOS)
b = io.BytesIO(); im.save(b, 'JPEG', quality=84); sys.stdout.buffer.write(b.getvalue())`], { input: Buffer.from(t.getImage()), maxBuffer: 1 << 26 });
  return out.createTexture('glove').setImage(new Uint8Array(img)).setMimeType('image/jpeg');
})();
const mat = out.createMaterial('glove').setBaseColorTexture(tex).setRoughnessFactor(0.85).setMetallicFactor(0).setDoubleSided(true);
const scene = out.createScene('gloves');
const tri = GI.getArray();
for (const f of pick) {
  const idx = [...gpts.keys()].filter((i) => gloveOf(i) === f.gi), remap = new Map(idx.map((i, k) => [i, k]));
  const pos = [], nor = [], uv = [], jo = [], we = [];
  const sideVerts = rigVerts.filter((v) => v.side === f.side || v.side === '');
  for (const i of idx) {
    const p = gpts[i].clone().sub(f.hc).applyMatrix4(f.R).multiplyScalar(f.s).add(f.off);
    const n = gnrm[i].clone().applyMatrix4(f.R).normalize();
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(...GUV.getElement(i, []));
    // the 4 closest rig vertices, weighted by inverse distance, mixed into one set of 4 joints
    const near = sideVerts.map((v) => [v.p.distanceToSquared(p), v]).sort((a, b) => a[0] - b[0]).slice(0, 4);
    const acc = new Map();
    for (const [d2, v] of near) { const k = 1 / (Math.sqrt(d2) + 0.3); for (let c = 0; c < 4; c++) if (v.w[c] > 0) acc.set(v.j[c], (acc.get(v.j[c]) || 0) + v.w[c] * k); }
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, e) => a + e[1], 0);
    for (let c = 0; c < 4; c++) { jo.push(top[c] ? top[c][0] : 0); we.push(top[c] ? top[c][1] / sum : 0); }
  }
  const ind = [];
  for (let t = 0; t < tri.length; t += 3) if (remap.has(tri[t]) && remap.has(tri[t + 1]) && remap.has(tri[t + 2])) ind.push(remap.get(tri[t]), remap.get(tri[t + 1]), remap.get(tri[t + 2]));
  const acc = (type, arr, ctor) => out.createAccessor().setType(type).setArray(new ctor(arr)).setBuffer(buf);
  const prim = out.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', pos, Float32Array)).setAttribute('NORMAL', acc('VEC3', nor, Float32Array))
    .setAttribute('TEXCOORD_0', acc('VEC2', uv, Float32Array))
    .setAttribute('JOINTS_0', acc('VEC4', jo, Uint16Array)).setAttribute('WEIGHTS_0', acc('VEC4', we, Float32Array))
    .setIndices(acc('SCALAR', ind, Uint32Array)).setMaterial(mat);
  scene.addChild(out.createNode('glove_' + f.side).setMesh(out.createMesh('glove_' + f.side).addPrimitive(prim)));
}
out.getRoot().getAsset().copyright = 'Tactical Combat Gloves by Exactly (Sketchfab), CC BY 4.0';
await io.write(join(ROOT, 'web/assets/gloves.glb'), out);
console.log('gloves.glb', Math.round(readFileSync(join(ROOT, 'web/assets/gloves.glb')).length / 1024), 'KB');
