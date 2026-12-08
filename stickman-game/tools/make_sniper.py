"""Shrink the sniper rifle model for the game.

Input : assets-src/sniper/Sniper_Stand.glb (17 MB, not committed: put the original file there to rebuild)
Output: web/assets/sniper.glb  - same mesh, base color only, downscaled to 512 px
The sound assets-src/sniper/sniper-rifle.mp3 is split with ffmpeg into the shot and the
bolt-action reload (see the commands at the bottom).
"""
import io, json, struct, subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
src = (ROOT / 'assets-src/sniper/Sniper_Stand.glb').read_bytes()
jl = struct.unpack('<I', src[12:16])[0]
g = json.loads(src[20:20 + jl])
bin0 = 20 + jl + 8
blob = src[bin0:]

def view(i):
    bv = g['bufferViews'][i]
    o = bv.get('byteOffset', 0)
    return blob[o:o + bv['byteLength']]

mat = g['materials'][0]
color_img = g['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
img = Image.open(io.BytesIO(view(g['images'][color_img]['bufferView']))).convert('RGB').resize((512, 512), Image.LANCZOS)
jpg = io.BytesIO(); img.save(jpg, 'JPEG', quality=82); jpg = jpg.getvalue()

# rebuild: copy every accessor's buffer view, then the new image
out, views = bytearray(), []
used = sorted({a['bufferView'] for a in g['accessors']})
remap = {}
for i in used:
    while len(out) % 4: out.append(0)
    bv = dict(g['bufferViews'][i]); data = view(i)
    bv['byteOffset'] = len(out); bv['byteLength'] = len(data); bv['buffer'] = 0
    remap[i] = len(views); views.append(bv); out += data
while len(out) % 4: out.append(0)
views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(jpg)}); out += jpg
while len(out) % 4: out.append(0)
for a in g['accessors']: a['bufferView'] = remap[a['bufferView']]
g['bufferViews'] = views
g['images'] = [{'bufferView': len(views) - 1, 'mimeType': 'image/jpeg'}]
g['textures'] = [{'source': 0}]
g['materials'] = [{'name': 'rifle', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.3, 'roughnessFactor': 0.6}}]
g['buffers'] = [{'byteLength': len(out)}]
js = json.dumps(g, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + out
(ROOT / 'web/assets/sniper.glb').write_bytes(glb)
print('sniper.glb', len(glb) // 1024, 'KB')

snd = ROOT / 'assets-src/sniper/sniper-rifle.mp3'
for name, start, dur, fade in [('sniper-reload', 0.38, 1.14, 0.08), ('sniper-shot', 1.98, 1.8, 0.6)]:
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(start), '-t', str(dur), '-i', str(snd),
                    '-af', f'afade=t=in:d=0.01,afade=t=out:st={dur - fade}:d={fade}', '-ac', '1', '-b:a', '96k',
                    str(ROOT / f'web/assets/{name}.mp3')], check=True)
    print(name, (ROOT / f'web/assets/{name}.mp3').stat().st_size // 1024, 'KB')
