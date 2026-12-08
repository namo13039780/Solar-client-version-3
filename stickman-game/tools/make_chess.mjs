// King Chess item assets (models by MarshallHall, Sketchfab, CC BY 4.0).
//
// Input : assets-src/chess/chess_pawn.glb  (Sketchfab "Chess pawn", 1k texture)
//         assets-src/chess/chess_king.glb  (Sketchfab "Chess King", 107k triangles, 8 MB; not committed,
//                                           only used to render web/assets/king.png, the item icon)
//         assets-src/chess/teleport.mp3    (the sound played when the skill is used)
// Output: web/assets/pawn.glb      - the pawn with its wood texture shrunk to 512 px
//         web/assets/teleport.mp3  - mono, 96 kbps
// run: node tools/make_chess.mjs
import { NodeIO } from '@gltf-transform/core';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const io = new NodeIO();
const doc = await io.read(join(ROOT, 'assets-src/chess/chess_pawn.glb'));
for (const t of doc.getRoot().listTextures()) {
  const out = execFileSync('python3', ['-I', '-c', `
import sys, io
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.thumbnail((512, 512), Image.LANCZOS)
b = io.BytesIO(); im.save(b, 'JPEG', quality=82); sys.stdout.buffer.write(b.getvalue())`], { input: Buffer.from(t.getImage()) });
  t.setImage(new Uint8Array(out)).setMimeType('image/jpeg');
}
doc.getRoot().getAsset().copyright = 'Chess pawn by MarshallHall (Sketchfab), CC BY 4.0';
await io.write(join(ROOT, 'web/assets/pawn.glb'), doc);
console.log('pawn.glb', Math.round(readFileSync(join(ROOT, 'web/assets/pawn.glb')).length / 1024), 'KB');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(ROOT, 'assets-src/chess/teleport.mp3'), '-ac', '1', '-b:a', '96k', join(ROOT, 'web/assets/teleport.mp3')]);
console.log('teleport.mp3', Math.round(readFileSync(join(ROOT, 'web/assets/teleport.mp3')).length / 1024), 'KB');
