// Whip item assets.
//
// Input : assets-src/whip/barbed_whip.glb  ("Barbed whip" by zmodpix, Sketchfab, CC BY 4.0; 8.6 MB,
//                                           four rigged copies, 2k textures; not committed)
//         assets-src/whip/whip-snap.mp3    (whoosh + crack; the crack is 0.41 s in)
//         assets-src/whip/electric.mp3     (crackling electricity, freesound_community / Pixabay)
// Output: web/assets/whip.glb  - one clean copy as a plain mesh lying along +x (the game bends it
//                                itself along a simulated rope), colour + normal maps at 512 px
//         web/assets/whip-snap.mp3 - mono, trimmed to start 0.15 s in, so the crack is at 0.26 s
// run: node tools/make_whip.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(join(ROOT, 'assets-src/whip/barbed_whip.glb'));
const root = doc.getRoot();
const keep = root.listMeshes().find((m) => m.getName() === 'SpikedWhip01_SpikedWhip01Mat_0');
// a fresh scene with just that mesh, unskinned, at the origin (its own space: along x, ~3.5 m)
for (const s of root.listScenes()) s.dispose();
for (const n of root.listNodes()) n.dispose();
for (const sk of root.listSkins()) sk.dispose();
for (const a of root.listAnimations()) a.dispose();
for (const m of root.listMeshes()) if (m !== keep) m.dispose();
for (const p of keep.listPrimitives()) {
  for (const sem of ['JOINTS_0', 'WEIGHTS_0', 'TANGENT', 'TEXCOORD_1', 'TEXCOORD_2']) p.setAttribute(sem, null);
  p.getMaterial().setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(0.65);
}
const scene = doc.createScene('whip');
scene.addChild(doc.createNode('whip').setMesh(keep));
root.setDefaultScene(scene);
await doc.transform(prune());
for (const t of root.listTextures()) {
  const out = execFileSync('python3', ['-I', '-c', `
import sys, io
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.thumbnail((512, 512), Image.LANCZOS)
b = io.BytesIO(); im.save(b, 'JPEG', quality=84); sys.stdout.buffer.write(b.getvalue())`], { input: Buffer.from(t.getImage()), maxBuffer: 1 << 26 });
  t.setImage(new Uint8Array(out)).setMimeType('image/jpeg');
}
root.getAsset().copyright = 'Barbed whip by zmodpix (Sketchfab), CC BY 4.0';
await io.write(join(ROOT, 'web/assets/whip.glb'), doc);
console.log('whip.glb', Math.round(readFileSync(join(ROOT, 'web/assets/whip.glb')).length / 1024), 'KB');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.15', '-t', '1.1', '-i', join(ROOT, 'assets-src/whip/whip-snap.mp3'), '-af', 'afade=t=out:st=0.85:d=0.25', '-ac', '1', '-b:a', '96k', join(ROOT, 'web/assets/whip-snap.mp3')]);
console.log('whip-snap.mp3', Math.round(readFileSync(join(ROOT, 'web/assets/whip-snap.mp3')).length / 1024), 'KB');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-t', '3.3', '-i', join(ROOT, 'assets-src/whip/electric.mp3'), '-af', 'afade=t=out:st=2.9:d=0.4', '-ac', '1', '-b:a', '80k', join(ROOT, 'web/assets/electric.mp3')]);
console.log('electric.mp3', Math.round(readFileSync(join(ROOT, 'web/assets/electric.mp3')).length / 1024), 'KB');
