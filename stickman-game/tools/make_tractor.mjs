// Build the game's tractor from the Case Magnum SketchUp export (sent by the player).
//
// Input : assets-src/tractor/case-magnum.glb   (13 MB, 200k triangles, includes a diorama:
//                                               ground, trees and a photo backdrop; not committed)
//         assets-src/tractor/tractor-sound.mp3  (4 min engine + farm ambience; not committed)
// Output: web/assets/tractor.glb  - only the tractor, flat-coloured, about 19k triangles.
//                                   Units: metres, front along +Z, centred, wheels on y = 0.
//         web/assets/tractor-engine.mp3 - a 12 s engine loop (see LOOP below).
//
// run: node tools/make_tractor.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, flatten, join, weld, simplify, getBounds } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pjoin, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = pjoin(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = pjoin(ROOT, 'assets-src/tractor');

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(pjoin(SRC, 'case-magnum.glb'));
const root = doc.getRoot();
const scene = root.listScenes()[0];

// the file's top node holds the tractor (group_0) next to the diorama and the photo plane
const top = scene.listChildren()[0];
for (const c of top.listChildren()) if (c.getName() !== 'group_0') c.dispose();
await doc.transform(prune());

// The textures are small tiling materials (metal, rubber, carpet...): replace each with its
// average colour. Without UVs and normals the mesh can be simplified ~10x and stays crisp
// with flat shading.
const tmp = mkdtempSync(pjoin(tmpdir(), 'tractor-'));
const textures = root.listTextures();
const files = textures.map((t, i) => { const f = pjoin(tmp, `${i}.${t.getMimeType().split('/')[1]}`); writeFileSync(f, t.getImage()); return f; });
const avg = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json
from PIL import Image
out = []
for path in sys.argv[1:]:
    im = Image.open(path).convert('RGBA').resize((16, 16))
    px = [im.getpixel((x, y)) for y in range(16) for x in range(16)]
    px = [p for p in px if p[3] > 20] or [(128, 128, 128, 255)]
    out.append([sum(p[i] for p in px) / len(px) / 255 for i in range(3)])
print(json.dumps(out))`, ...files]).toString());
rmSync(tmp, { recursive: true });
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
for (const m of root.listMaterials()) {
  const t = m.getBaseColorTexture();
  let f = m.getBaseColorFactor();
  if (t) { const a = avg[textures.indexOf(t)].map(toLinear); f = [f[0] * a[0], f[1] * a[1], f[2] * a[2], 1]; m.setBaseColorTexture(null); }
  // glass and grilles were alpha-masked: the cab is left open so the driver can be seen
  m.setAlphaMode('OPAQUE');
  m.setBaseColorFactor(f.map((v, i) => (i < 3 ? Math.round(v * 40) / 40 : 1)));   // near-equal colours merge
  m.setMetallicFactor(0.1); m.setRoughnessFactor(0.6); m.setDoubleSided(true);
}
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) for (const s of p.listSemantics()) if (s !== 'POSITION') p.setAttribute(s, null);
const tris = () => root.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);
await doc.transform(dedup(), flatten(), join(), weld({ tolerance: 0.0005 }));
const before = tris();
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0.05, error: 0.004, lockBorder: false }), prune());

// centre it: front of the tractor (the -X end in the file) becomes +Z, wheels stand on y = 0
const b = getBounds(scene);
const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2, by = b.min[1];
const holder = doc.createNode('Tractor').setRotation([0, Math.SQRT1_2, 0, Math.SQRT1_2]).setTranslation([-cz, -by, cx]);
for (const n of scene.listChildren()) { scene.removeChild(n); holder.addChild(n); }
scene.addChild(holder);
const nb = getBounds(scene);
console.log(`triangles ${before} -> ${tris()}, materials ${root.listMaterials().length}`);
console.log('size (m)', nb.max.map((v, i) => +(v - nb.min[i]).toFixed(2)), 'min', nb.min.map((v) => +v.toFixed(2)));
doc.getRoot().getAsset().copyright = 'Case Magnum tractor model (SketchUp export), simplified';
await io.write(pjoin(ROOT, 'web/assets/tractor.glb'), doc);
console.log('tractor.glb', Math.round(readFileSync(pjoin(ROOT, 'web/assets/tractor.glb')).length / 1024), 'KB');

// ---- engine loop: 12 s of steady engine (66-78 s) made seamless by cross-fading its end into its
// start; 0.1 s lead-in and 0.25 s tail around it so mp3 padding never lands inside the loop
// (the game loops from LOOP.start to LOOP.start + LOOP.len)
const LOOP = { from: 66, len: 12, fade: 0.6, pre: 0.1, post: 0.25 };
const sr = 44100;
const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(LOOP.from), '-t', String(LOOP.len + LOOP.fade + 0.1),
  '-i', pjoin(SRC, 'tractor-sound.mp3'), '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const x = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
const L = Math.round(LOOP.len * sr), F = Math.round(LOOP.fade * sr);
const loop = new Float32Array(L);
for (let i = 0; i < L; i++) loop[i] = x[i];
for (let i = 0; i < F; i++) { const k = i / F; loop[i] = x[i] * Math.sin(k * Math.PI / 2) + x[L + i] * Math.cos(k * Math.PI / 2); }
const P = Math.round(LOOP.pre * sr), Q = Math.round(LOOP.post * sr);
const out = new Float32Array(P + L + Q);
for (let i = 0; i < P; i++) out[i] = loop[L - P + i];
out.set(loop, P);
for (let i = 0; i < Q; i++) out[P + L + i] = loop[i];
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(sr), '-ac', '1', '-i', '-', '-b:a', '80k',
  pjoin(ROOT, 'web/assets/tractor-engine.mp3')], { input: Buffer.from(out.buffer) });
console.log('tractor-engine.mp3', Math.round(readFileSync(pjoin(ROOT, 'web/assets/tractor-engine.mp3')).length / 1024), 'KB');
