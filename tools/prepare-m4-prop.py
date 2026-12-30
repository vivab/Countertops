"""Build the M4 *visual* replacement from the local licensed art archive.

Usage: python tools/prepare-m4-prop.py /tmp/ct073-m4/M4A1 /tmp/m4-candidate.glb
The optional --install-existing flag validates and installs an already-built
candidate byte-for-byte, useful once the in-game visual review is complete.
Dependencies: Python Pillow + Blender. Does not access the network.
"""
import hashlib, json, subprocess, sys, struct
from pathlib import Path
from PIL import Image

folder = Path(sys.argv[1]).resolve()
output = Path(sys.argv[2]).resolve()
tool = Path(__file__).resolve().with_name('import-m4-prop.py')
project = tool.parent.parent
size = (512, 512)
def image(what, mode='RGB'):
    with Image.open(folder / ('M4A1_' + what + '.png')) as im:
        return im.convert(mode).resize(size, Image.Resampling.LANCZOS)

# Preserve the artist's surface details, adjust finish solely for this game's
# bright environment, and pack the metallic/roughness texture channels.
if '--install-existing' not in sys.argv:
    base = image('Base_Color')
    base = base.point(lambda x: round(min(255, x * 1.12 + 6)))
    base.save(folder / 'view-base.png', optimize=True)
    rough = image('Roughness', 'L').point(lambda x: round(105 + x * .49))
    metal = image('Metallic', 'L').point(lambda x: round(x * .48 + 13))
    Image.merge('RGB', (Image.new('L', size, 255), rough, metal)).save(folder / 'view-mr.png', optimize=True)
    image('Normal').save(folder / 'view-normal.png', optimize=True)
    subprocess.run(['blender', '-b', '-t', '2', '-P', str(tool), '--', str(folder), str(output)], check=True)

data = output.read_bytes()
assert data[:4] == b'glTF'
doc = json.loads(data[20:20+struct.unpack_from('<I', data, 12)[0]])
nodes = {n.get('name'): n for n in doc['nodes']}
assert 'm4' in nodes and 'mag' in nodes and nodes['m4']['extras']['texturedExternal']
assert not doc.get('animations') and not doc.get('skins')
assert doc.get('images') and doc.get('materials')
tris = sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])
assert 0 < tris < 20000 and len(data) < 1_000_000, (tris, len(data))
sha = hashlib.sha256(data).hexdigest()
print('M4 GAME ART', len(data), 'bytes', tris, 'triangles', sha, flush=True)
if '--install' not in sys.argv and '--install-existing' not in sys.argv:
    sys.exit(0)
weapons = project / 'public/third-party/weapons'
manifest = weapons / 'manifest.json'
info = json.loads(manifest.read_text())
entry = next(a for a in info['assets'] if a['id'] == 'm4')
entry.clear()
entry.update(title='M4A1 Assault Rifle (OpenGameArt / 3DModelsCC0)',
    author='3DModelsCC0, listed by nisu on OpenGameArt',
    source='https://opengameart.org/content/m4a1-assault-rifle',
    download='https://opengameart.org/sites/default/files/m4a1_0.zip',
    license='CC0 1.0 Universal',
    licenseUrl='https://creativecommons.org/publicdomain/zero/1.0/',
    sourceSha256='ed5779ec82718861964227e2aad2a900978ea087081154365d6d86246be62f0d',
    style='textured artist model, independent visual alternative',
    exactLabel=False, id='m4', file='m4.glb', bytes=len(data), sha256=sha, triangles=tris,
    changes='Static licensed exterior render mesh, normalized to the Countertops hand rig. Cosmetic reload piece retained, source rigs/actions omitted; 512px artist PBR textures and muted matte charcoal finish. No real equipment model or gameplay values modified.')
(weapons / 'm4.glb').write_bytes(data)
manifest.write_text(json.dumps(info, ensure_ascii=False, indent=2)+'\n')
credits=weapons/'CREDITS.md'
text=credits.read_text().replace('The seven textured artist models were retrieved',
    'Seven of the eight textured artist models were retrieved')
if 'The alternate M4 prop' not in text:
    text=text.replace('Only their rendered exterior artwork was retained.',
        'The alternate M4 prop is separately sourced from [OpenGameArt / 3DModelsCC0](https://opengameart.org/content/m4a1-assault-rifle), listed by nisu and released under CC0 1.0. Only their rendered exterior artwork was retained.')
rows=text.splitlines()
for i,row in enumerate(rows):
    if row.startswith('| m4 |'):
        rows[i]='| m4 | [M4A1 Assault Rifle (alternate artwork)](https://opengameart.org/content/m4a1-assault-rifle) | 3DModelsCC0, listed by nisu | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) |'
credits.write_text('\n'.join(rows)+'\n')
