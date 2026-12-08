"""Build the game's rifle model from the KSR-29 parts (3dhaupt, free3d.com, personal use license).

Input : assets-src/sniper/Sniper_Rifle.glb, Sniper_Scope.glb, Sniper_Stand.glb
        (17 MB each because of 4K textures; not committed: put the originals there to rebuild)
Output: web/assets/rifle.glb - the three meshes as one model sharing a 1024 px colour texture.
        Units: metres, barrel along +Z, origin at the pistol grip.
The sound assets-src/sniper/sniper-rifle.mp3 is split with ffmpeg into the shot and the
bolt-action reload.
"""
import io, json, struct, subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets-src/sniper'
# part -> node transform inside the model (file units; the whole model is scaled at the end)
PARTS = {
    'Sniper_Rifle': {'translation': [0, 0, 0]},
    'Sniper_Scope': {'translation': [0.6, 1.25, 0]},
    'Sniper_Stand': {'translation': [3.3, -0.66, 0], 'rotation': [0, 0.70710678, 0, 0.70710678], 'scale': [0.8, 0.8, 0.8]},
}

def load(name):
    src = (SRC / f'{name}.glb').read_bytes()
    jl = struct.unpack('<I', src[12:16])[0]
    return json.loads(src[20:20 + jl]), src[20 + jl + 8:]

out = bytearray(); views = []; accessors = []; meshes = []; nodes = []
def add_view(data, target=None):
    while len(out) % 4: out.append(0)
    v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}
    if target: v['target'] = target
    views.append(v); out.extend(data)
    return len(views) - 1

tex = None
for name, tr in PARTS.items():
    g, blob = load(name)
    def view(i):
        bv = g['bufferViews'][i]; o = bv.get('byteOffset', 0)
        return blob[o:o + bv['byteLength']], bv.get('target')
    if tex is None:
        mat = g['materials'][0]
        img = g['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
        im = Image.open(io.BytesIO(view(g['images'][img]['bufferView'])[0])).convert('RGB').resize((1024, 1024), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, 'JPEG', quality=80); tex = b.getvalue()
    prims = []
    for p in g['meshes'][0]['primitives']:
        def acc(i):
            a = dict(g['accessors'][i]); data, target = view(a['bufferView'])
            a['bufferView'] = add_view(data, target); accessors.append(a); return len(accessors) - 1
        prims.append({'attributes': {k: acc(v) for k, v in p['attributes'].items() if k in ('POSITION', 'NORMAL', 'TEXCOORD_0')},
                      'indices': acc(p['indices']), 'material': 0})
    meshes.append({'name': name, 'primitives': prims})
    nodes.append({'name': name, 'mesh': len(meshes) - 1, **tr})

img_view = add_view(tex)
while len(out) % 4: out.append(0)
S = 1.15 / 9.8   # the rifle is 9.8 units long in the files; make it 1.15 m
root = {'name': 'Rifle', 'children': list(range(len(nodes))), 'scale': [S, S, S],
        # file: barrel along +X, up +Y  ->  game: barrel along +Z
        'rotation': [0, -0.70710678, 0, 0.70710678]}
nodes.append(root)
g = {
    'asset': {'version': '2.0', 'copyright': 'KSR-29 by Dennis Haupt (3DHaupt.com)'},
    'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes,
    'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}],
    'images': [{'bufferView': img_view, 'mimeType': 'image/jpeg'}], 'textures': [{'source': 0}],
    'materials': [{'name': 'ksr29', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.35, 'roughnessFactor': 0.55}}],
}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + out
(ROOT / 'web/assets/rifle.glb').write_bytes(glb)
print('rifle.glb', len(glb) // 1024, 'KB')

snd = SRC / 'sniper-rifle.mp3'
for name, start, dur, fade in [('rifle-reload', 0.38, 1.14, 0.08), ('rifle-shot', 1.98, 1.8, 0.6)]:
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(start), '-t', str(dur), '-i', str(snd),
                    '-af', f'afade=t=in:d=0.01,afade=t=out:st={dur - fade}:d={fade}', '-ac', '1', '-b:a', '96k',
                    str(ROOT / f'web/assets/{name}.mp3')], check=True)
