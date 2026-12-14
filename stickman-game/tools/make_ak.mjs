// AK-47 assets.
//
// Input : assets-src/ak/ak-47.glb          ("AK-47" by lokeig, Sketchfab, CC BY-NC 4.0; 65 parts, 2k textures)
//         assets-src/ak/m4-fps-anims.glb   ("M4 - FPS Weapon Animations Pack" by BarcodeGames, Sketchfab,
//                                           CC BY 4.0: first-person arms + reload animations)
//         assets-src/ak/ak-fire.mp3        (a burst of shots, microsammy / Pixabay)
//         assets-src/ak/ak-sfx.mp3         (reload clicks then bursts, freesound_community / Pixabay)
// Output: web/assets/ak47.glb     - two meshes, 'body' and 'mag', in metres: barrel along +z, up +y,
//                                   origin at the top of the pistol grip; the mag's origin is the top of
//                                   the magazine (where it clicks in)
//         web/assets/fps_arms.glb - the arms rig with its animations; the M4 itself is removed (the
//                                   game hangs the AK on the M4's joints)
//         web/assets/ak-*.mp3     - one shot, mag out, mag in, bolt
// run: node tools/make_ak.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, join, transformPrimitive, quantize, resample, dedup } from '@gltf-transform/functions';
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join as pjoin, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = pjoin(dirname(fileURLToPath(import.meta.url)), '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const shrink = (doc, keepMR = false) => {
  for (const t of doc.getRoot().listTextures()) {
    const out = execFileSync('python3', ['-I', '-c', `
import sys, io
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.thumbnail((512, 512), Image.LANCZOS)
b = io.BytesIO(); im.save(b, 'JPEG', quality=84); sys.stdout.buffer.write(b.getvalue())`], { input: Buffer.from(t.getImage()), maxBuffer: 1 << 27 });
    t.setImage(new Uint8Array(out)).setMimeType('image/jpeg');
  }
};

// ---- the AK: bake every part into one frame, split into body + magazine ----
{
  const doc = await io.read(pjoin(ROOT, 'assets-src/ak/ak-47.glb'));
  const root = doc.getRoot();
  // source frame (after node transforms): barrel along +x, up +y, 1.92 units long
  const S = 0.88 / 1.917, GX = 4.33, GY = 0.06, GZ = 0.3945, MAGX = 4.70, MAGY = 0.19;
  const toGame = (dx, dy) => new THREE.Matrix4().set(   // x -> z, y -> y, z -> -x, scaled, grip at origin
    0, 0, -S, S * GZ,
    0, S, 0, -S * (GY + dy),
    S, 0, 0, -S * (GX + dx),
    0, 0, 0, 1);
  const G = toGame(0, 0), Gmag = toGame(MAGX - GX, MAGY - GY);
  const body = doc.createMesh('body'), mag = doc.createMesh('mag');
  for (const n of root.listNodes()) {
    const m = n.getMesh(); if (!m) continue;
    const isMag = /magazine/i.test(m.getName());
    const W = new THREE.Matrix4().fromArray(n.getWorldMatrix());
    const M = (isMag ? Gmag : G).clone().multiply(W);
    for (const p of m.listPrimitives()) { transformPrimitive(p, M.toArray()); (isMag ? mag : body).addPrimitive(p); }
  }
  for (const s of root.listScenes()) s.dispose();
  for (const n of root.listNodes()) n.dispose();
  for (const m of root.listMeshes()) if (m !== body && m !== mag) m.dispose();
  const scene = doc.createScene('ak');
  const magNode = doc.createNode('mag').setMesh(mag).setTranslation([0, S * (MAGY - GY), S * (MAGX - GX)]);
  scene.addChild(doc.createNode('body').setMesh(body)); scene.addChild(magNode);
  root.setDefaultScene(scene);
  for (const mt of root.listMaterials()) mt.setMetallicRoughnessTexture(null).setMetallicFactor(0.35).setRoughnessFactor(0.55);
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TANGENT', null);   // the normal map works without them
  await doc.transform(prune(), join({ keepNamed: true }), dedup(), quantize());
  shrink(doc);
  root.getAsset().copyright = 'AK-47 by lokeig (Sketchfab), CC BY-NC 4.0';
  await io.write(pjoin(ROOT, 'web/assets/ak47.glb'), doc);
  console.log('ak47.glb', Math.round(readFileSync(pjoin(ROOT, 'web/assets/ak47.glb')).length / 1024), 'KB');
}

// ---- the arms: drop the M4's own meshes, keep the rig, joints and animations ----
{
  const doc = await io.read(pjoin(ROOT, 'assets-src/ak/m4-fps-anims.glb'));
  const root = doc.getRoot();
  for (const n of root.listNodes()) {
    const m = n.getMesh();
    if (m && !/^Hand_Mesh/.test(m.getName())) n.setMesh(null);
    else if (m) n.setName(m.getName());   // name the arm and glove nodes after their meshes (the game looks for them)
  }
  for (const mt of root.listMaterials()) mt.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
  // the bare hands go: the tactical gloves (tools/make_gloves.mjs) cover them; the forearms stay
  {
    const names = root.listSkins()[0].listJoints().map((j) => j.getName());
    const pr = root.listMeshes().find((m) => m.getName() === 'Hand_Mesh_Hand_D_0').listPrimitives()[0];
    const J = pr.getAttribute('JOINTS_0'), W = pr.getAttribute('WEIGHTS_0'), I = pr.getIndices().getArray();
    const isHand = (i) => { const j = J.getElement(i, []), w = W.getElement(i, []); return /^(Right|Left)Hand/.test(names[j[w.indexOf(Math.max(...w))]]); };
    const keep = [];
    for (let t = 0; t < I.length; t += 3) if (!(isHand(I[t]) || isHand(I[t + 1]) || isHand(I[t + 2]))) keep.push(I[t], I[t + 1], I[t + 2]);
    pr.getIndices().setArray(new Uint32Array(keep));
  }
  for (const a of root.listAnimations()) if (!['Reload', 'Reload_Empty', 'Draw'].includes(a.getName())) a.dispose();   // recoil is done by the game
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TANGENT', null);
  // (not quantized: the gloves from tools/make_gloves.mjs are bound in the hand meshes' own space)
  await doc.transform(prune({ keepLeaves: true }), resample(), dedup());
  shrink(doc);
  root.getAsset().copyright = 'M4 - FPS Weapon Animations Pack by BarcodeGames (Sketchfab), CC BY 4.0';
  await io.write(pjoin(ROOT, 'web/assets/fps_arms.glb'), doc);
  console.log('fps_arms.glb', Math.round(readFileSync(pjoin(ROOT, 'web/assets/fps_arms.glb')).length / 1024), 'KB');
}

// ---- sounds: the last shot of the burst (clean tail), and the reload clicks ----
const cut = (src, from, len, out, fade = 0.06) => {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(from), '-t', String(len), '-i', pjoin(ROOT, src),
    '-af', `afade=t=in:st=0:d=0.004,afade=t=out:st=${(len - fade).toFixed(3)}:d=${fade}`, '-ac', '1', '-b:a', '96k', pjoin(ROOT, 'web/assets', out)]);
  console.log(out, Math.round(readFileSync(pjoin(ROOT, 'web/assets', out)).length / 1024), 'KB');
};
cut('assets-src/ak/ak-fire.mp3', 1.83, 0.31, 'ak-shot.mp3', 0.1);
cut('assets-src/ak/ak-sfx.mp3', 1.50, 0.32, 'ak-magout.mp3');
cut('assets-src/ak/ak-sfx.mp3', 2.98, 0.50, 'ak-magin.mp3');
cut('assets-src/ak/ak-sfx.mp3', 4.32, 0.46, 'ak-bolt.mp3');
