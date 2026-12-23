"""fast clay preview of any set of meshes (cm) from front and back"""
import bpy, numpy as np, math
def clay(meshes, path, w=600, h=750, views=('front', 'back'), center=None, span=None, samples=12, azim=0):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; allv = np.vstack([m[0] for m in meshes]); lo, hi = allv.min(0), allv.max(0); c = (lo+hi)/2 if center is None else np.array(center); H = span or max((hi-lo)[2]*1.12, (hi-lo)[0]*1.12*h/w)
    mat = bpy.data.materials.new('m'); mat.use_nodes = True; b = mat.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.62, .62, .63, 1); b.inputs['Roughness'].default_value = .85
    for v, f in meshes:
        me = bpy.data.meshes.new('x'); me.from_pydata((v*.01).tolist(), [], np.asarray(f).tolist()); me.shade_smooth(); o = bpy.data.objects.new('x', me); o.data.materials.append(mat); sc.collection.objects.link(o)
        s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .002; s.offset = -1
    def area(loc, e, size, target):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = size; o = bpy.data.objects.new('l', l); o.location = loc; sc.collection.objects.link(o); import mathutils; o.rotation_euler = (mathutils.Vector(target)-mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.35, .35, .36, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .55
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = H*.01*max(1, w/h)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.resolution_x = w; sc.render.resolution_y = h; sc.view_settings.view_transform = 'Standard'; sc.render.film_transparent = False
    out = []
    for i, vw in enumerate(views):
        sg = -1 if vw == 'front' else 1; a = math.radians(azim); C = c*.01; ls = [area((C[0]-1.6*(1 if sg < 0 else -1), C[1]+sg*1.9, C[2]+1.0), 60, 1.2, C), area((C[0]+2.0*(1 if sg < 0 else -1), C[1]+sg*1.2, C[2]+.2), 14, 1.5, C)]
        cam.location = (C[0]+math.sin(a)*4*(1 if sg < 0 else -1), C[1]+sg*4*math.cos(a), C[2]); cam.rotation_euler = (math.pi/2, 0, (0 if sg < 0 else math.pi)+a); sc.render.filepath = path.replace('.png', f'_{vw}.png'); bpy.ops.render.render(write_still=True); out.append(sc.render.filepath)
        for l in ls: bpy.data.objects.remove(l)
    import cv2; cv2.imwrite(path, np.hstack([cv2.imread(p) for p in out])); return path
