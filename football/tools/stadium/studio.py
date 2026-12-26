"""The photo studio of the crowd: Blender's Cycles on the CPU, an orthographic lens, and light that comes from where a
floodlit stadium has it (above and in front of the person, a little from everywhere). Meshes come in the game's frame."""
import math
import os
import sys
import numpy as np
import bpy

sys.path.append(os.environ.get('EXR_PATH', '/tmp/claude-0/s/702652787206/scratchpad/wave7/stadium/py'))
import OpenEXR  # noqa: E402

WORK = os.environ.get('CROWD_WORK', '/tmp/claude-0/s/702652787206/scratchpad/wave7/stadium/work')
os.makedirs(WORK, exist_ok=True)


def reset(threads=2):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 2
    sc.cycles.diffuse_bounces = 1
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    sc.cycles.filter_width = 1.4
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = threads
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    sc.render.image_settings.color_depth = '16'
    vl = sc.view_layers[0]
    vl.use_pass_normal = vl.use_pass_diffuse_direct = vl.use_pass_diffuse_indirect = True
    aov = vl.aovs.add()
    aov.name, aov.type = 'dye', 'COLOR'
    sc.render.use_persistent_data = False
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    return sc


def world(img):
    """img (H, W): radiance over the sphere. Row 0 is straight down; column 0 looks at -x, the middle at +x, a quarter at the viewer's -y."""
    H, W = img.shape
    w = bpy.context.scene.world
    nt = w.node_tree
    nt.nodes.clear()
    im = bpy.data.images.get('_env') or bpy.data.images.new('_env', W, H, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((H, W, 4), np.float32)
    px[..., :3] = img[..., None]
    im.pixels.foreach_set(px.ravel())
    im.update()
    e, b, o = nt.nodes.new('ShaderNodeTexEnvironment'), nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeOutputWorld')
    e.image = im
    nt.links.new(e.outputs[0], b.inputs[0])
    nt.links.new(b.outputs[0], o.inputs[0])


def directions(H=64, W=128):
    """Elevation and azimuth (degrees, 0 = toward the lens of a frontal picture, + = the picture's right) of every world pixel."""
    el = (np.arange(H) + .5) / H * 180 - 90
    # Blender's equirectangular: u = 0.5 looks along -y (which is our +z, the front), u grows toward -x ... seen from inside
    az = ((np.arange(W) + .5) / W - .5) * 360
    return np.meshgrid(el, az, indexing='ij')


def mesh(name, v, faces, uv=None, fuv=None, mat=None, smooth=True, uv2=None, fuv2=None):
    """v in game axes (y up) becomes (x, -z, y)."""
    f = np.asarray(faces, np.int32)
    tri = f[:, 3] == f[:, 2] if f.shape[1] == 4 else np.ones(len(f), bool)
    size = np.where(tri, 3, 4)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).astype(np.float32).ravel())
    keep = np.ones((len(f), f.shape[1]), bool)
    if f.shape[1] == 4:
        keep[tri, 3] = False
    me.loops.add(int(size.sum()))
    me.loops.foreach_set('vertex_index', f[keep].ravel())
    me.polygons.add(len(f))
    start = np.concatenate([[0], np.cumsum(size)[:-1]]).astype(np.int32)
    me.polygons.foreach_set('loop_start', start)
    for n, u, fu in (('uv', uv, fuv), ('uv2', uv2, fuv2)):
        if u is not None:
            l = me.uv_layers.new(name=n)
            l.data.foreach_set('uv', np.asarray(u, np.float32)[np.asarray(fu)[keep]].ravel())
    me.update(calc_edges=True)
    me.validate()
    if smooth:
        me.shade_smooth()
    me.materials.append(mat.m)
    return me


def place(me, x=0., y=0., z=0., yaw=0., visible=True):
    ob = bpy.data.objects.new(me.name, me)
    ob.location = (x, -z, y)
    ob.rotation_euler = (0, 0, yaw)
    if not visible:
        ob.visible_camera = False
    bpy.context.scene.collection.objects.link(ob)
    return ob


def image(path, srgb=True):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    return im


def painted(name, px, srgb=True):
    """An image from an array (H, W, 3 or 4), row 0 at the bottom, values 0..1 as displayed (srgb) or as they are."""
    H, W = px.shape[:2]
    im = bpy.data.images.new(name, W, H, alpha=True, float_buffer=False)
    im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    a = np.ones((H, W, 4), np.float32)
    a[..., :px.shape[2]] = px
    im.pixels.foreach_set(a.ravel())
    im.update()
    return im


DYED = .5                                      # dyed cloth is photographed in this grey


class Mat:
    """
    One material. paint (H, W, 3 as an image over uv2) or code: how much of the main dye (red) and of the second dye (green) a
    point takes; the rest of it keeps its own colour. The code leaves the renderer in a pass of its own ("dye").
    """

    def __init__(self, name, color=(.5, .5, .5), tex=None, uv='uv', normal=None, ao=None, rough=.8, spec=.25, alpha=False, code=None, paint=None, folds=0., quilt=0., emit=0., sheen=0.):
        m = self.m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        N, L = nt.nodes, nt.links
        b = N['Principled BSDF']
        b.inputs['Roughness'].default_value = rough
        b.inputs['Specular IOR Level'].default_value = spec
        b.inputs['Sheen Weight'].default_value = sheen

        def picture(im, layer):
            t = N.new('ShaderNodeTexImage'); t.image = im
            u = N.new('ShaderNodeUVMap'); u.uv_map = layer
            L.new(u.outputs[0], t.inputs['Vector'])
            return t

        def mix(a, c, f=1., how='MULTIPLY'):
            x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = how
            for sock, val in (('A', a), ('B', c)):
                if hasattr(val, 'links'):
                    L.new(val, x.inputs[sock])
                else:
                    x.inputs[sock].default_value = (*val, 1)
            if hasattr(f, 'links'):
                L.new(f, x.inputs['Factor'])
            else:
                x.inputs['Factor'].default_value = f
            return x.outputs['Result']

        own = tuple(color)
        if tex is not None:
            t = picture(tex, uv)
            if alpha:
                g = N.new('ShaderNodeMapRange'); g.inputs['From Min'].default_value = .2; g.inputs['From Max'].default_value = .7
                L.new(t.outputs['Alpha'], g.inputs['Value']); L.new(g.outputs['Result'], b.inputs['Alpha'])
            own = mix(t.outputs['Color'], tuple(color))
        dye = None
        if paint is not None:
            dye = picture(paint, 'uv2').outputs['Color']
        elif code is not None:
            r = N.new('ShaderNodeRGB'); r.outputs[0].default_value = (*code, 1); dye = r.outputs[0]
        base = own
        if dye is not None:
            sep = N.new('ShaderNodeSeparateColor'); L.new(dye, sep.inputs[0])
            add = N.new('ShaderNodeMath'); add.operation = 'ADD'; add.use_clamp = True
            L.new(sep.outputs[0], add.inputs[0]); L.new(sep.outputs[1], add.inputs[1])
            base = mix(own, (DYED,) * 3, add.outputs[0], 'MIX')
            out = N.new('ShaderNodeOutputAOV'); out.aov_name = 'dye'
            shade = dye if ao is None else mix(dye, picture(ao, 'uv').outputs['Color'], .8)
            L.new(shade, out.inputs['Color'])
        if ao is not None:
            base = mix(base, picture(ao, 'uv').outputs['Color'], .8)
        if hasattr(base, 'links'):
            L.new(base, b.inputs['Base Color'])
        else:
            b.inputs['Base Color'].default_value = (*base, 1)
        n = None
        if normal is not None:
            t = picture(normal, 'uv'); k = N.new('ShaderNodeNormalMap'); k.uv_map = 'uv'
            L.new(t.outputs['Color'], k.inputs['Color']); n = k.outputs['Normal']
        if folds:                                                      # creases: stretched noise that follows the posed cloth
            c = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (7, 9, 3.6); mp.inputs['Rotation'].default_value = (.5, .4, .3)
            t = N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 1.; t.inputs['Detail'].default_value = 2.5; t.inputs['Distortion'].default_value = 1.6
            t.noise_type = 'RIDGED_MULTIFRACTAL' if 'RIDGED_MULTIFRACTAL' in [e.identifier for e in t.bl_rna.properties['noise_type'].enum_items] else t.noise_type
            L.new(c.outputs['Object'], mp.inputs[0]); L.new(mp.outputs[0], t.inputs['Vector'])
            k = N.new('ShaderNodeBump'); k.inputs['Strength'].default_value = folds; k.inputs['Distance'].default_value = .03
            L.new(t.outputs[0], k.inputs['Height'])
            if n is not None:
                L.new(n, k.inputs['Normal'])
            n = k.outputs['Normal']
        if quilt:                                                      # the stitched chambers of a down jacket
            u = N.new('ShaderNodeUVMap'); u.uv_map = 'uv2'
            x = N.new('ShaderNodeSeparateXYZ'); L.new(u.outputs[0], x.inputs[0])
            w = N.new('ShaderNodeMath'); w.operation = 'MULTIPLY'; w.inputs[1].default_value = quilt; L.new(x.outputs[1], w.inputs[0])
            q = N.new('ShaderNodeMath'); q.operation = 'SINE'; L.new(w.outputs[0], q.inputs[0])
            q2 = N.new('ShaderNodeMath'); q2.operation = 'ABSOLUTE'; L.new(q.outputs[0], q2.inputs[0])
            q3 = N.new('ShaderNodeMath'); q3.operation = 'POWER'; q3.inputs[1].default_value = .5; L.new(q2.outputs[0], q3.inputs[0])
            k = N.new('ShaderNodeBump'); k.inputs['Strength'].default_value = .9; k.inputs['Distance'].default_value = .022
            L.new(q3.outputs[0], k.inputs['Height'])
            if n is not None:
                L.new(n, k.inputs['Normal'])
            n = k.outputs['Normal']
        if n is not None:
            L.new(n, b.inputs['Normal'])
        if emit:
            b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = emit


def camera(cx, cy, width, height, elev=5.):
    """Orthographic lens looking along -z of the game at the point (cx, cy), slightly from above."""
    sc = bpy.context.scene
    cam = bpy.data.objects.get('_cam')
    if not cam:
        cam = bpy.data.objects.new('_cam', bpy.data.cameras.new('_cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(width, height)
    cam.data.clip_start, cam.data.clip_end = .1, 60
    e = math.radians(elev)
    cam.location = (cx, -20 * math.cos(e), cy + 20 * math.sin(e))
    cam.rotation_euler = (math.pi / 2 - e, 0, 0)
    return cam


def shoot(px_w, px_h, samples=32, name='shot'):
    """Render. Returns own (H, W, 4: its own colour in the baked light, premultiplied, and coverage), dye (H, W, 2: light on the
    main and the second dye) and normal (H, W, 3: to the picture's right, up, toward the lens), all weighted by coverage, row 0 at the top."""
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = px_w, px_h, 100
    sc.cycles.samples = samples
    path = os.path.join(WORK, f'_{name}_{os.getpid()}.exr')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    ch = {}
    for p in OpenEXR.File(path, separate_channels=True).parts:
        for k, c in p.channels.items():
            ch[k.split('.', 1)[1]] = np.asarray(c.pixels, np.float32)
    os.remove(path)
    st = lambda n, c: np.stack([ch[f'{n}.{x}'] for x in c], -1)
    all_, dye = st('Combined', 'RGBA'), st('dye', 'RG')
    light = (st('Diffuse Direct', 'RGB') + st('Diffuse Indirect', 'RGB')).mean(-1, keepdims=True)
    lit = dye * light
    own = all_.copy()
    own[..., :3] = np.maximum(0, own[..., :3] - DYED * lit.sum(-1, keepdims=True))
    n = st('Normal', 'XYZ')
    e = bpy.data.objects['_cam'].rotation_euler[0]                      # world z up, lens looks along +y, tilted down a little
    y, z = -n[..., 1], n[..., 2]
    up = z * math.sin(e) - y * math.cos(e)
    to = z * math.cos(e) + y * math.sin(e)
    return own, lit, np.stack([n[..., 0], up, to], -1)


def clear():
    """Empty the stage but keep textures."""
    for ob in list(bpy.data.objects):
        if ob.name != '_cam':
            bpy.data.objects.remove(ob)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
