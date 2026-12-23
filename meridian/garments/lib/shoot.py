"""Studio: renders shading (white and black albedo) and UV/part-code passes for each view."""
import bpy, numpy as np, math, os, mathutils, json, time
CODES = dict(cord=.50, button=.55, metal=.60, label=.65, tie=.70)
def _mesh(name, v, f, uv=None, mats=(), mi=None, smooth=True):
    me = bpy.data.meshes.new(name); v = np.asarray(v, np.float32)*.01; f = np.asarray(f, np.int32); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, f.shape[1], dtype=np.int32))
    for m in mats: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set('material_index', np.asarray(mi, np.int32))
    me.update(calc_edges=True); me.validate()
    if uv is not None: l = me.uv_layers.new(name='UV'); q = np.asarray(uv, np.float32).reshape(-1, 2).copy(); q[:, 1] = 1-q[:, 1]; l.data.foreach_set('uv', q.ravel())
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def _fabric(name, height=None, hw=1., hh=1., bump=1., sheen=.35, rough=.88):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = .22; b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = .45
    if height is not None:
        im = bpy.data.images.new(name+'_h', height.shape[1], height.shape[0], float_buffer=True, is_data=True); a = np.ones(height.shape+(4,), np.float32); a[..., :3] = height[::-1, :, None]; im.pixels.foreach_set(a.ravel()); im.update()
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Cubic'; bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = .01*bump; bp.inputs['Strength'].default_value = 1.; nt.links.new(t.outputs['Color'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m
def _solid(name, metal=0., rough=.4): m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough; return m
def _uvmat(name, code, uv=True):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission'); c = nt.nodes.new('ShaderNodeCombineColor'); c.inputs[2].default_value = code
    if uv: t = nt.nodes.new('ShaderNodeUVMap'); t.uv_map = 'UV'; s = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(t.outputs[0], s.inputs[0]); nt.links.new(s.outputs[0], c.inputs[0]); nt.links.new(s.outputs[1], c.inputs[1])
    nt.links.new(c.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); return m
def light(loc, target, energy, size, size_y=None, shape='RECTANGLE', spread=180):
    l = bpy.data.lights.new('L', 'AREA'); l.energy = energy; l.shape = shape; l.size = size; l.size_y = size_y or size; l.spread = math.radians(spread); o = bpy.data.objects.new('L', l); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = (mathutils.Vector(target)-mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def rig(C, sg, S=1., mood=1.):
    """C centre (m); sg=-1 camera in front (-y), +1 behind; camera-left key"""
    L = -sg*-1; x = (lambda v: C[0]+v*S*(1 if sg < 0 else -1)); y = (lambda v: C[1]+sg*v*S); z = (lambda v: C[2]+v*S)
    return [light((x(-1.55), y(1.75), z(1.15)), C, 78*S*S, 1.5*S, 1.9*S), light((x(1.9), y(1.5), z(-.15)), C, 9*S*S, 1.6*S, 2.0*S), light((x(1.55), y(-1.15), z(.75)), C, 42*S*S, .7*S, 1.9*S), light((x(-1.6), y(-1.1), z(.5)), C, 26*S*S, .6*S, 1.8*S), light((x(0), y(.2), z(2.1)), C, 26*S*S, 1.5*S, 1.*S)]
def shoot(npz, outdir, views=('front', 'back'), res=(1200, 1500), samples=48, uvscale=2, azim=None, thick=.16, center=None, height_cm=None, heights=None, bump=1., sheen=.35, only=None, threads=4):
    d = np.load(npz, allow_pickle=True); extra = list(d['extra']); names = list(d['names']); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; n = len(names); os.makedirs(outdir, exist_ok=True)
    fab = [_fabric(f'fab{i}', None if heights is None else heights.get(nm), bump=bump, sheen=sheen) for i, nm in enumerate(names)]; inn = [_fabric(f'in{i}', None, sheen=sheen) for i in range(n)]; uvm = [_uvmat(f'uv{i}', (i+1)/20) for i in range(n)]+[_uvmat(f'uvi{i}', (i+1+10)/20 if False else (i+1)/20+.025) for i in range(n)]
    objs = []; g = _mesh('garment', d['V'], d['F'], d['UV'], fab+inn, d['M']); s = g.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick*.01; s.offset = -1; s.material_offset = n; s.material_offset_rim = 0; s.use_even_offset = False; objs.append((g, fab+inn, uvm))
    for k, e in enumerate(extra):
        if e['kind'] == 'mesh':
            i = names.index(e['panel']); o = _mesh(e['name'], e['v'], e['f'], e['uv'], [fab[i]]); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = e['thick']*.01; s.offset = -1; objs.append((o, [fab[i]], [uvm[i] if e['code'] is None else _uvmat('c%d' % k, CODES.get(e['code'], .5))]))
        elif e['kind'] == 'tube':
            cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = e['r']*.01; cu.bevel_resolution = 4; sp = cu.splines.new('NURBS'); P = np.asarray(e['p'])*.01; sp.points.add(len(P)-1); sp.points.foreach_set('co', np.c_[P, np.ones(len(P))].astype(np.float32).ravel()); sp.use_endpoint_u = True; sp.order_u = 4; cu.use_fill_caps = True; o = bpy.data.objects.new('t', cu); sc.collection.objects.link(o); m = _solid('mt', 1, .22) if e['code'] == 'metal' else _fabric('cd', None, sheen=.2, rough=.8); cu.materials.append(m); objs.append((o, [m], [_uvmat('c%d' % k, CODES.get(e['code'], .5), False)]))
        elif e['kind'] == 'button':
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=e['r']*.01, depth=.0028); o = bpy.context.object; o.location = np.asarray(e['p'])*.01; o.rotation_euler = mathutils.Vector(e['n']).to_track_quat('Z', 'Y').to_euler(); bv = o.modifiers.new('b', 'BEVEL'); bv.width = .0009; bv.segments = 3; m = _solid('bt', 0, .22); o.data.materials.append(m); bpy.ops.object.shade_smooth(); objs.append((o, [m], [_uvmat('c%d' % k, CODES.get(e['code'], .55), False)]))
            for (a, b) in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
                bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=e['r']*.0011, depth=.0034); h = bpy.context.object; h.parent = o; h.location = (a*e['r']*.0022, b*e['r']*.0022, 0); mh = _solid('hole', 0, 1.); h.data.materials.append(mh); objs.append((h, [mh], [_uvmat('ch%d' % k, .58, False)]))
    V = np.asarray(d['V'])*.01; lo, hi = V.min(0), V.max(0); C = (lo+hi)/2 if center is None else np.asarray(center)*.01; H = (hi-lo)[2] if height_cm is None else height_cm*.01; asp = res[0]/res[1]; span = max(H/.84, (hi-lo)[0]/asp/.90)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .20
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 100; cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 36; dist = span*100/36
    r = sc.render; r.engine = 'CYCLES'; r.film_transparent = True; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '32'; r.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Raw'; r.threads_mode = 'FIXED'; r.threads = threads; sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 3
    def setmats(k):
        for o, a, b in objs:
            for i, m in enumerate(a if k == 'shade' else b): o.data.materials[i] = m if i < len(o.data.materials) else m
    def albedo(v):
        for o, a, _ in objs:
            for m in a: m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (v, v, v, 1)
    span_info = {}
    for vw in views:
        if only and vw not in only: continue
        sg = -1 if vw == 'front' else 1; az = math.radians((azim or {}).get(vw, 0)); L = rig(C, sg, S=max(.8, H/.80)); d3 = mathutils.Vector((math.sin(az)*dist*(1 if sg < 0 else -1), sg*dist*math.cos(az), 0)); cam.location = mathutils.Vector(C)+d3; cam.rotation_euler = (-d3).to_track_quat('-Z', 'Y').to_euler(); t = time.time()
        r.resolution_x, r.resolution_y = res; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.5; setmats('shade')
        for nm, a in (('w', .75), ('k', 0.)): albedo(a); r.filepath = f'{outdir}/{vw}_{nm}.exr'; bpy.ops.render.render(write_still=True)
        for l in L: l.hide_render = True
        r.resolution_x, r.resolution_y = res[0]*uvscale, res[1]*uvscale; sc.cycles.samples = 1; sc.cycles.use_denoising = False; sc.cycles.pixel_filter_type = 'BOX'; sc.cycles.filter_width = .01; setmats('uv'); r.filepath = f'{outdir}/{vw}_uv.exr'; bpy.ops.render.render(write_still=True)
        for l in L: bpy.data.objects.remove(l)
        print(f'  shot {vw} {time.time()-t:.1f}s', flush=True)
