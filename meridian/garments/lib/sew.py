"""Cloth assembly and drape in Blender. All inputs in cm."""
import bpy, numpy as np, time
from scipy.ndimage import maximum_filter, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

def depth_maps(v, f, x0=-80, x1=80, z0=0, z1=200, res=1.0):
    """front (max -y) and back (max +y) depth of the body over an x,z grid; 0 where empty"""
    W, H = int((x1-x0)/res), int((z1-z0)/res); F = np.zeros((H, W)); B = np.zeros((H, W)); M = np.zeros((H, W), bool); t = v[f]
    for a in np.linspace(0, 1, 5):
        for b in np.linspace(0, 1-a, 4):
            p = t[:, 0]*(1-a-b)+t[:, 1]*a+t[:, 2]*b; i = np.clip(((p[:, 0]-x0)/res).astype(int), 0, W-1); j = np.clip(((p[:, 2]-z0)/res).astype(int), 0, H-1)
            np.maximum.at(F, (j, i), -p[:, 1]); np.maximum.at(B, (j, i), p[:, 1]); M[j, i] = True
    return F, B, M, (x0, z0, res)
def sample(D, meta, x, z): x0, z0, r = meta; return map_coordinates(D, [(z-z0)/r-.5, (x-x0)/r-.5], order=1, mode='nearest')

def envelope(panel, side, maps, clear=2.0, sewn=(), taper=7., grow=2):
    """initial y for each panel vertex so the flat piece is already puffed around the body"""
    F, B, M, meta = maps; D = F if side < 0 else B; D = np.where(M, np.maximum(D, 0)+clear, 0); D = gaussian_filter(maximum_filter(D, size=2*grow+1), 1.6)
    y = sample(D, meta, panel.v[:, 0], panel.v[:, 1]); y = np.maximum(y, .6)
    if sewn:
        P = np.vstack([panel.v[panel.edge[e]] for e in sewn]); d, _ = cKDTree(P).query(panel.v); t = np.clip(d/taper, 0, 1); y = y*np.sqrt(np.clip(1-(1-t)**2, 0, 1))+.15
    return side*y

class Drape:
    def __init__(self):
        bpy.ops.wm.read_factory_settings(use_empty=True); self.sc = bpy.context.scene; self.V = []; self.R = []; self.F = []; self.S = []; self.off = {}; self.n = 0; self.w = {}
    def add(self, name, pos, rest, faces):
        """pos: Nx3 start (cm); rest: Nx3 flat rest shape (cm)"""
        self.off[name] = (self.n, len(pos)); self.V.append(pos); self.R.append(rest); self.F.append(faces+self.n); self.n += len(pos)
    def seam(self, a, ia, b, ib): self.S.append(np.stack([np.asarray(ia)+self.off[a][0], np.asarray(ib)+self.off[b][0]], 1))
    def weld(self, a, ia, b, ib): self.W = getattr(self, 'W', []); self.W.append(np.stack([np.asarray(ia)+self.off[a][0], np.asarray(ib)+self.off[b][0]], 1))
    def _merge(self):
        n = self.n; self.map = np.arange(n); W = getattr(self, 'W', [])
        if W:
            from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
            e = np.vstack(W); _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False); first = {}; new = []
            for i, l in enumerate(lab):
                if l not in first: first[l] = len(new); new.append(i)
                self.map[i] = first[l]
            welded = np.zeros(n, bool); welded[e.ravel()] = True
        else: new = list(range(n)); welded = np.zeros(n, bool)
        V = np.vstack(self.V); R = np.vstack(self.R); m = len(new); c = np.bincount(self.map, minlength=m); Vm = np.stack([np.bincount(self.map, V[:, k], m)/c for k in range(3)], 1)
        F = self.map[np.vstack(self.F)]; hinge = np.zeros(m, bool); hinge[self.map[welded]] = True
        return Vm, R[new], F, hinge
    def weight(self, group, name, idx, w):
        g = self.w.setdefault(group, {}); o = self.off[name][0]
        for i, x in zip(np.atleast_1d(idx), np.broadcast_to(w, np.shape(np.atleast_1d(idx)))): g[int(i)+o] = float(x)
    def run(self, body0, body1, frames=120, grow_frames=28, fabric=None, body_faces=None, gravity=1.0, quality=7, coll_q=3, dist=.35, self_coll=False, wind=None, sew=6., pin_group=None, morph=None, body_friction=6., on_frame=None, verbose=True):
        fab = dict(mass=.32, tension=18, compression=18, shear=6, bending=1.0, damping=6, air=2.0, friction=8.); fab.update(fabric or {})
        t0 = time.time(); sc = self.sc; V, R, F, hinge = self._merge(); V = V*.01; R = R*.01; S = self.map[np.vstack(self.S)] if self.S else np.zeros((0, 2), int)
        me = bpy.data.meshes.new('cloth'); me.from_pydata(V.tolist(), S.tolist(), F.tolist()); me.update(); ob = bpy.data.objects.new('cloth', me); sc.collection.objects.link(ob)
        ob.shape_key_add(name='Basis'); k = ob.shape_key_add(name='rest'); k.data.foreach_set('co', R.astype(np.float32).ravel()); k.value = 0
        for g, d in self.w.items():
            vg = ob.vertex_groups.new(name=g)
            for i, w in d.items(): vg.add([int(self.map[i])], w, 'REPLACE')
        if hinge.any() and 'bend' not in self.w:
            vg = ob.vertex_groups.new(name='bend'); vg.add(np.where(~hinge)[0].tolist(), 1., 'REPLACE'); self.w['bend'] = {}; fab.setdefault('bend_max', fab['bending']); fab['bending'] = min(.03, fab['bending'])
        # body with shape keys: start (thin / other pose) -> end
        bm = bpy.data.meshes.new('body'); bm.from_pydata((body1*.01).tolist(), [], body_faces.tolist()); bo = bpy.data.objects.new('body', bm); sc.collection.objects.link(bo)
        bo.shape_key_add(name='Basis'); keys = [(1, body0)]+[(f, m) for f, m in (morph or [])]
        if morph is None:
            s = bo.shape_key_add(name='s0'); s.data.foreach_set('co', (body0*.01).astype(np.float32).ravel()); s.value = 1; s.keyframe_insert('value', frame=1); s.value = 0; s.keyframe_insert('value', frame=grow_frames)
        else:   # keys: list of (frame, verts); final = body1
            seq = keys+[(morph[-1][0]+1e-3 if False else None, None)]
            for j, (f, m) in enumerate(keys):
                s = bo.shape_key_add(name=f's{j}'); s.data.foreach_set('co', (m*.01).astype(np.float32).ravel())
                prev = keys[j-1][0] if j else None; nxt = keys[j+1][0] if j+1 < len(keys) else self.final_frame
                if prev is not None: s.value = 0; s.keyframe_insert('value', frame=prev)
                s.value = 1; s.keyframe_insert('value', frame=f); s.value = 0; s.keyframe_insert('value', frame=nxt)
        for a in bpy.data.actions:
            try:
                for fc in a.fcurves:
                    for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
            except Exception: pass
        c = bo.modifiers.new('col', 'COLLISION'); bo.collision.thickness_outer = .004; bo.collision.thickness_inner = .03; bo.collision.cloth_friction = body_friction; bo.collision.use_culling = True; bo.collision.damping = .2
        m = ob.modifiers.new('cloth', 'CLOTH'); st = m.settings; cs = m.collision_settings
        st.quality = quality; st.mass = fab['mass']; st.tension_stiffness = fab['tension']; st.compression_stiffness = fab['compression']; st.shear_stiffness = fab['shear']; st.bending_stiffness = fab['bending']
        st.tension_damping = st.compression_damping = fab['damping']; st.shear_damping = fab['damping']*.7; st.bending_damping = .8; st.air_damping = fab['air']
        st.use_sewing_springs = len(S) > 0; st.sewing_force_max = sew; st.rest_shape_key = k
        if 'shrink' in self.w: st.vertex_group_shrink = 'shrink'; st.shrink_min = 0; st.shrink_max = fab.get('shrink', .3)
        if 'bend' in self.w: st.vertex_group_bending = 'bend'; st.bending_stiffness_max = fab.get('bend_max', 12)
        if 'stiff' in self.w: st.vertex_group_structural_stiffness = 'stiff'; st.tension_stiffness_max = fab.get('stiff_max', 60); st.compression_stiffness_max = fab.get('stiff_max', 60)
        if pin_group: st.vertex_group_mass = pin_group; st.pin_stiffness = 1.
        cs.use_collision = True; cs.collision_quality = coll_q; cs.distance_min = dist*.01; cs.friction = fab['friction']; cs.use_self_collision = self_coll; cs.self_distance_min = .003; cs.self_friction = 5
        st.effector_weights.gravity = gravity
        if wind:
            e = bpy.data.objects.new('wind', None); sc.collection.objects.link(e); bpy.context.view_layer.objects.active = e; e.select_set(True); bpy.ops.object.forcefield_toggle() if False else None
        sc.frame_start = 1; sc.frame_end = frames; m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
        P = None
        for f in range(1, frames+1):
            sc.frame_set(f)
            if on_frame: on_frame(f, st, cs, ob, bo)
            if verbose and f in (1, 10, 25, 50, 80, frames):
                e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; P2 = np.empty(len(e.vertices)*3, np.float32); e.vertices.foreach_get('co', P2); P2 = P2.reshape(-1, 3)*100
                mv = 0 if P is None else np.linalg.norm(P2-P, axis=1).max(); P = P2; print(f'  frame {f:3d}  z[{P[:,2].min():6.1f},{P[:,2].max():6.1f}] x[{P[:,0].min():6.1f},{P[:,0].max():6.1f}] moved {mv:5.1f} gap {np.linalg.norm(P[S[:,0]]-P[S[:,1]],axis=1).max() if len(S) else 0:4.2f}  {time.time()-t0:5.1f}s', flush=True)
        e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; P = np.empty(len(e.vertices)*3, np.float32); e.vertices.foreach_get('co', P); P = P.reshape(-1, 3)*100
        # close the seams exactly
        import networkx as nx
        if len(S):
            G = nx.Graph(); G.add_edges_from(S.tolist())
            for comp in nx.connected_components(G): c = list(comp); P[c] = P[c].mean(0)
        self.P = P; self.faces = F; return {n: P[self.map[o:o+c]].copy() for n, (o, c) in self.off.items()}
