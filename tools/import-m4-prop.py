"""One-off import of the licensed OpenGameArt PBR *render-only game prop*.

Run with Blender in background, using the original art archive extracted into
a local work directory. Prepared 512px render maps must be in that directory.
Only exterior appearance and the decorative reload piece are retained; all
game parameters and animation logic remain in Countertops.
"""
import bpy, sys
from pathlib import Path
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
folder, output = Path(args[0]), Path(args[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(folder / 'M4A1.fbx'))
objects = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert objects and all(o.data.uv_layers for o in objects), 'Missing game art UVs'

# Coordinates here are arbitrary view-rig artwork units. They align the
# already-authored mesh to the virtual glove composition, not a physical scale.
pose = Matrix.Scale(83.8, 4) @ Matrix.Translation(Vector((0, .086, .010)))
root = bpy.data.objects.new('m4', None)
bpy.context.collection.objects.link(root)
root['visualTip'] = [0.0, 3.8, -52.1]
root['visualSupport'] = [0.0, -0.75, -28.0]
root['texturedExternal'] = True

material = bpy.data.materials.new('M4 / matte charcoal game art')
material.use_nodes = True
n = material.node_tree.nodes
l = material.node_tree.links
bsdf = n.get('Principled BSDF')
def tex(name, color_space):
    t = n.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(str(folder / name), check_existing=True)
    t.image.colorspace_settings.name = color_space
    t.image.pack()
    return t
base = tex('view-base.png', 'sRGB')
mr = tex('view-mr.png', 'Non-Color')
normal = tex('view-normal.png', 'Non-Color')
channels = n.new('ShaderNodeSeparateColor')
channels.mode = 'RGB'
normal_map = n.new('ShaderNodeNormalMap')
normal_map.inputs['Strength'].default_value = .73
l.new(base.outputs['Color'], bsdf.inputs['Base Color'])
l.new(mr.outputs['Color'], channels.inputs['Color'])
l.new(channels.outputs['Green'], bsdf.inputs['Roughness'])
l.new(channels.outputs['Blue'], bsdf.inputs['Metallic'])
l.new(normal.outputs['Color'], normal_map.inputs['Color'])
l.new(normal_map.outputs['Normal'], bsdf.inputs['Normal'])

for o in objects:
    transform = pose @ o.matrix_world
    o.parent = None
    o.data = o.data.copy()
    o.data.transform(transform)
    o.matrix_world = Matrix.Identity(4)
    o.animation_data_clear()
    o.data.materials.clear()
    o.data.materials.append(material)
    for polygon in o.data.polygons:
        polygon.material_index = 0
    o.parent = root

# One static render mesh + one removable, already-drawn visual piece; no
# source mechanism/rig/animation is shipped, and no new geometry is authored.
mag = next(o for o in objects if o.name.lower() == 'magazine')
body = [o for o in objects if o != mag]
bpy.ops.object.select_all(action='DESELECT')
for o in body:
    o.select_set(True)
bpy.context.view_layer.objects.active = body[0]
bpy.ops.object.join()
body[0].name = 'M4 matte body'
mag.name = 'mag'
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
mag.select_set(True)
bpy.context.view_layer.objects.active = mag
bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')

for o in list(bpy.context.scene.objects):
    if o not in (root, body[0], mag):
        bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB',
    export_extras=True, export_animations=False, export_cameras=False,
    export_lights=False)
