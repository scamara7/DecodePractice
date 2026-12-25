"""Clay previews of work in progress with Cycles on the CPU. Only used while modelling."""
import math
import numpy as np
import bpy


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_object(name, v, faces, color=(0.62, 0.6, 0.57), smooth=True, rough=0.55, metal=0.0, coat=0.0, vcol=None):
    """v in game axes (y up). Blender wants z up, so (x, y, z) goes in as (x, -z, y)."""
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, np.float64)
    me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], [list(map(int, _dedupe(f))) for f in faces])
    me.update()
    if smooth:
        me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    b = mat.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.05
    if vcol is not None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        c = np.ones((len(v), 4), np.float32)
        c[:, :3] = vcol
        a.data.foreach_set('color', c.ravel())
        n = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        n.layer_name = 'Col'
        mat.node_tree.links.new(n.outputs['Color'], b.inputs['Base Color'])
    me.materials.append(mat)
    return ob


def _dedupe(f):
    out = []
    for i in f:
        if i not in out:
            out.append(i)
    return out


def shoot(path, target=(0, 1.0, 0), dist=5.0, azim=25, elev=5, lens=85, size=(700, 900), samples=24, threads=2):
    """azim 0 looks at his front (+z side), 90 looks from his left (+x side)."""
    sc = bpy.context.scene
    for o in [o for o in sc.collection.objects if o.name.startswith('_v')]:
        bpy.data.objects.remove(o)
    t = np.array([target[0], -target[2], target[1]])
    a, e = math.radians(azim), math.radians(elev)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    cam = bpy.data.objects.new('_vcam', bpy.data.cameras.new('_vcam'))
    cam.data.lens = lens
    cam.location = t + d * dist
    import mathutils
    cam.rotation_euler = mathutils.Vector(-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.clip_start = 0.01
    sc.collection.objects.link(cam)
    sc.camera = cam
    for i, (az, el, en, sz) in enumerate([(azim - 50, 45, 110, 1.5), (azim + 65, 25, 30, 2.0), (azim + 170, 50, 90, 1.0)]):
        l = bpy.data.lights.new(f'_vl{i}', 'AREA')
        l.energy = en; l.size = sz
        o = bpy.data.objects.new(f'_vl{i}', l)
        aa, ee = math.radians(az), math.radians(el)
        dd = np.array([math.sin(aa) * math.cos(ee), -math.cos(aa) * math.cos(ee), math.sin(ee)])
        o.location = t + dd * 3.5
        o.rotation_euler = mathutils.Vector(-dd).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.4, 0.48, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = threads
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
