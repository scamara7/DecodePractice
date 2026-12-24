"""Garment as a light 3D model, step 1: studio light per vertex.   python3 bake3d.py <studio folder> <out folder> <garment> [threads] [samples]
Two lightings are baked, one with the lamps in front and one with the lamps behind; the viewer blends them as the garment turns, so 0 and 180 degrees look like the photos."""
import sys, os, json, math, time, numpy as np
S, OUT, GID = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3]; TH = int(sys.argv[4]) if len(sys.argv) > 4 else 2; SPP = int(sys.argv[5]) if len(sys.argv) > 5 else 160
sys.path[:0] = [S+'/garments/lib', S]; os.chdir(S); import bpy, mathutils, shoot
t0 = time.time(); d = np.load(f'garments/{GID}/mesh.npz', allow_pickle=True); V, F, UV, M, names, extra = d['V'], d['F'], d['UV'], d['M'], [str(n) for n in d['names']], list(d['extra'])
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; mat = shoot._fabric('cloth', None, sheen=0, rough=.9); mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.75, .75, .75, 1)
objs = [('cloth', shoot._mesh('cloth', V, F, None, [mat]))]; info = [dict(kind='cloth')]
def tube(p, r, n=10):
    p = np.asarray(p, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; from scipy.interpolate import make_interp_spline
    keep = np.r_[True, np.diff(s) > 1e-6]; p, s = p[keep], s[keep]; c = make_interp_spline(s, p, k=min(3, len(p)-1)); u = np.linspace(0, s[-1], max(4, int(s[-1]/.6))); q = c(u); T = np.gradient(q, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; a = np.cross(T[0], [0, 0, 1]); a = a if np.linalg.norm(a) > .1 else np.cross(T[0], [1, 0, 0]); v = []
    for i in range(len(q)): a = a-T[i]*(a@T[i]); a /= np.linalg.norm(a); b = np.cross(T[i], a); w = np.arange(n)/n*2*np.pi; v.append(q[i]+r*(np.cos(w)[:, None]*a+np.sin(w)[:, None]*b))
    m = len(q); v = np.vstack(v+[q[:1], q[-1:]]); f = []
    for i in range(m-1):
        for j in range(n): k = (j+1) % n; f += [[i*n+j, i*n+k, (i+1)*n+k], [i*n+j, (i+1)*n+k, (i+1)*n+j]]
    for j in range(n): k = (j+1) % n; f += [[m*n, k, j], [m*n+1, (m-1)*n+j, (m-1)*n+k]]
    return v, np.array(f)
def disc(p, nrm, r, h=.14, n=28):
    N = np.asarray(nrm, float); N /= np.linalg.norm(N); a = np.cross(N, [0, 0, 1]); a /= np.linalg.norm(a); b = np.cross(N, a); w = np.arange(n)/n*2*np.pi; ring = np.cos(w)[:, None]*a+np.sin(w)[:, None]*b; p = np.asarray(p, float); v = np.vstack([p+ring*r-N*h, p+ring*r+N*h*.6, p+ring*r*.88+N*h, p+ring*r*.66+N*h, p+ring*r*.6+N*h*.7, [p+N*h*.7]]); f = []
    for i in range(4):
        for j in range(n): k = (j+1) % n; f += [[i*n+j, i*n+k, (i+1)*n+k], [i*n+j, (i+1)*n+k, (i+1)*n+j]]
    f += [[4*n+j, 4*n+(j+1) % n, 5*n] for j in range(n)]; f = np.array(f); c = np.cross(v[f[0, 1]]-v[f[0, 0]], v[f[0, 2]]-v[f[0, 0]]); return v, f if c@(v[f[0]].mean(0)-p) > 0 else f[:, ::-1]
for e in extra:
    if e['kind'] == 'mesh': v, f, x = np.asarray(e['v'], float), np.asarray(e['f']), dict(kind='label' if e.get('code') == 'label' else 'patch', panel=e['panel'], uv=np.asarray(e['uv'], float).reshape(-1, 3, 2), name=str(e.get('name', '')), thick=float(e.get('thick') or 0))
    elif e['kind'] == 'tube': v, f = tube(e['p'], e['r']); x = dict(kind=e.get('code') or 'cord')
    else: v, f = disc(e['p'], e['n'], e['r']); x = dict(kind='button')
    objs.append((x['kind'], shoot._mesh('x%d' % len(objs), v, f, None, [mat]))); x.update(v=v, f=f); info.append(x)
lo, hi = V.min(0)*.01, V.max(0)*.01; C = (lo+hi)/2; H = (hi-lo)[2]; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background'].inputs; bg[0].default_value = (1, 1, 1, 1); bg[1].default_value = .20
r = sc.render; r.engine = 'CYCLES'; r.threads_mode = 'FIXED'; r.threads = TH; sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 3; sc.cycles.samples = SPP; sc.cycles.use_denoising = False; sc.render.bake.target = 'VERTEX_COLORS'; sc.render.bake.use_clear = True
def bake(o):
    me = o.data; a = me.color_attributes.get('L') or me.color_attributes.new('L', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = a
    for q in bpy.context.selected_objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}); b = np.empty(len(me.vertices)*4, np.float32); me.color_attributes['L'].data.foreach_get('color', b); return b.reshape(-1, 4)[:, :3].mean(1)
L = [dict() for _ in objs]
for nm, sg in (('front', -1), ('back', 1)):
    lamps = shoot.rig(C, sg, S=max(.8, H/.80))
    for i, (k, o) in enumerate(objs): L[i][nm] = bake(o); print(GID, nm, k, len(L[i][nm]), round(float(np.median(L[i][nm])), 3), round(time.time()-t0), 's', flush=True)
    o = objs[0][1]; o.data.flip_normals(); sc.cycles.samples = max(12, SPP//3); L[0]['in_'+nm] = bake(o); sc.cycles.samples = SPP; o.data.flip_normals(); print(GID, nm, 'inside', round(time.time()-t0), 's', flush=True)
    for i, (k, o) in enumerate(objs):                                              # a collar is seen from inside the neck too
        if info[i].get('name', '').startswith(('collar', 'stand', 'lapel')): o.data.flip_normals(); L[i]['in_'+nm] = bake(o); o.data.flip_normals()
    for l in lamps: bpy.data.objects.remove(l)
out = dict(V=V.astype(np.float32), F=F, UV=UV.astype(np.float32), M=M, names=names, extra=np.array(info, object)); [out.update({f'L{i}_{k}': v for k, v in q.items()}) for i, q in enumerate(L)]; os.makedirs(OUT, exist_ok=True); np.savez(f'{OUT}/{GID}.npz', **out); print(GID, 'baked', round(time.time()-t0), 's', flush=True)
