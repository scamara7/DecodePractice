"""Turn draped panels into a render-ready garment: subdivision, welded mesh with per-panel canvas UVs, sewn-on patches, cords, buttons, stitch/rib height maps."""
import numpy as np, trimesh, cv2, json, os
from scipy.spatial import cKDTree
from shapely.geometry import Polygon, LineString
import shapely, triangle

def loop(v, uv, f, it=2):
    p, f2 = trimesh.remesh.subdivide_loop(v, f, iterations=it); q, _ = trimesh.remesh.subdivide_loop(np.c_[uv, np.zeros(len(uv))], f, iterations=it); return p, q[:, :2], f2
def vnormals(v, f):
    t = v[f]; fn = np.cross(t[:, 1]-t[:, 0], t[:, 2]-t[:, 0]); n = np.zeros_like(v)
    for k in range(3): n += np.stack([np.bincount(f[:, k], fn[:, j], len(v)) for j in range(3)], 1)
    return n/np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

class Flat:
    """maps flat pattern points to the draped surface"""
    def __init__(self, uv, f, v, n): self.uv, self.f, self.v, self.n = uv, f, v, n; self.tree = cKDTree(uv[f].mean(1))
    def __call__(self, q):
        q = np.atleast_2d(np.asarray(q, float)); _, c = self.tree.query(q, k=24); best = np.full(len(q), -1e9); tri = np.zeros(len(q), int); bar = np.zeros((len(q), 3))
        for k in range(c.shape[1]):
            T = self.uv[self.f[c[:, k]]]; a, b, d = T[:, 0], T[:, 1], T[:, 2]; den = (b[:, 1]-d[:, 1])*(a[:, 0]-d[:, 0])+(d[:, 0]-b[:, 0])*(a[:, 1]-d[:, 1]); den = np.where(np.abs(den) < 1e-12, 1e-12, den)
            w0 = ((b[:, 1]-d[:, 1])*(q[:, 0]-d[:, 0])+(d[:, 0]-b[:, 0])*(q[:, 1]-d[:, 1]))/den; w1 = ((d[:, 1]-a[:, 1])*(q[:, 0]-d[:, 0])+(a[:, 0]-d[:, 0])*(q[:, 1]-d[:, 1]))/den; w = np.stack([w0, w1, 1-w0-w1], 1); m = w.min(1); up = m > best; best = np.where(up, m, best); tri = np.where(up, c[:, k], tri); bar[up] = w[up]
        bar = np.clip(bar, -.25, 1.25); bar /= bar.sum(1, keepdims=True); F = self.f[tri]; p = np.einsum('ij,ijk->ik', bar, self.v[F]); n = np.einsum('ij,ijk->ik', bar, self.n[F]); return p, n/np.linalg.norm(n, axis=1, keepdims=True)

def tri_poly(poly, h):
    """clean triangulation of a polygon (cm)"""
    c = np.asarray(poly.exterior.coords)[:-1]; L = LineString(np.vstack([c, c[:1]])); n = int(L.length/h); B = np.array([L.interpolate(i/n, normalized=True).coords[0] for i in range(n)])
    from pattern import Panel; I = Panel._fill(poly, h); V = np.vstack([B, I]); s = np.stack([np.arange(n), (np.arange(n)+1) % n], 1); t = triangle.triangulate(dict(vertices=V, segments=s), 'pQ'); return t['vertices'], t['triangles']

class Garment:
    """collects panels -> one welded mesh. Canvas: per panel, cm, origin top-left, y down."""
    def __init__(self, gid): self.id = gid; self.parts = []; self.canvas = {}; self.maps = {}; self.extra = []; self.meta = {}
    def frame(self, name, poly, margin=1.0, flip=False):
        """declare an artwork canvas from the flat outline"""
        x0, z0, x1, z1 = poly.bounds; self.canvas[name] = dict(x0=x0-margin, z1=z1+margin, w=x1-x0+2*margin, h=z1-z0+2*margin, flip=bool(flip)); self.meta.setdefault('outline', {})[name] = self.to_canvas(name, np.asarray(poly.exterior.coords)).round(2).tolist(); return self
    def panel(self, name, X, flat, faces, canvas=None, it=2):
        v, uv, f = loop(X, flat, faces, it); self.parts.append(dict(name=name, canvas=canvas or name, v=v, uv=uv, f=f)); return self
    def to_canvas(self, name, p): c = self.canvas[name]; p = np.asarray(p, float); x = p[:, 0]-c['x0']; return np.stack([c['w']-x if c['flip'] else x, c['z1']-p[:, 1]], 1)
    def weld(self, smooth_seam=1):
        off = 0; V = []; F = []; M = []; UV = []
        for i, p in enumerate(self.parts): V.append(p['v']); F.append(p['f']+off); M += [i]*len(p['f']); q = self.to_canvas(p['canvas'], p['uv'])/[self.canvas[p['canvas']]['w'], self.canvas[p['canvas']]['h']]; UV.append(q[p['f']]); off += len(p['v'])
        V = np.vstack(V); F = np.vstack(F); UV = np.vstack(UV); k = cKDTree(V); pairs = k.query_pairs(2e-3, output_type='ndarray'); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
        _, lab = connected_components(coo_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(V),)*2), directed=False); c = np.bincount(lab); self.V = np.stack([np.bincount(lab, V[:, j])/c for j in range(3)], 1); self.F = lab[F]; self.UV = UV; self.M = np.array(M); self.N = vnormals(self.V, self.F); o = 0
        for p in self.parts: n = len(p['v']); self.maps[p['name']] = Flat(p['uv'], p['f'], self.V[lab[o:o+n]], self.N[lab[o:o+n]]); o += n
        return self
    def patch(self, on, poly, lift, h=.35, code=None, name='patch', thick=.12, post=None, own_uv=False):
        """sewn-on cloth: `poly` in pattern coords of panel `on`; lift(flat_pts)->cm above the surface"""
        v2, f = tri_poly(poly, h); p, n = self.maps[on](v2); l = lift(v2) if callable(lift) else np.full(len(v2), lift); q = self.to_canvas(on, v2)/[self.canvas[on]['w'], self.canvas[on]['h']]; v = p+n*l[:, None]
        if post is not None: v = post(v2, v, p, n)
        if own_uv: a0, b0 = v2.min(0), v2.max(0); q = np.stack([(v2[:, 0]-a0[0])/(b0[0]-a0[0]), (b0[1]-v2[:, 1])/(b0[1]-a0[1])], 1)
        fl = f if np.einsum('ij,ij->', np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]), n[f[:, 0]]) > 0 else f[:, ::-1]; self.extra.append(dict(kind='mesh', name=name, v=v, f=fl, uv=q[fl], panel=on, code=code, thick=thick)); return self
    def cord(self, on, pts, r=.28, lift=.3, code='cord', z_hang=None, name='cord'):
        p, n = self.maps[on](pts); self.extra.append(dict(kind='tube', name=name, p=p+n*(r+lift), r=r, code=code)); return self
    def button(self, on, pt, r=.57, lift=.12, code='button'):
        p, n = self.maps[on]([pt]); self.extra.append(dict(kind='button', p=p[0]+n[0]*lift, n=n[0], r=r, code=code)); return self

class Height:
    """height map (cm) drawn in canvas space of one panel"""
    def __init__(self, g, name, ppcm=44): self.c = g.canvas[name]; self.k = ppcm; self.W, self.H = int(self.c['w']*ppcm), int(self.c['h']*ppcm); self.a = np.zeros((self.H, self.W), np.float32); self.g = g; self.name = name
    def px(self, pts): return self.g.to_canvas(self.name, pts)*self.k
    def dist(self, pts, closed=False):
        im = np.full((self.H, self.W), 255, np.uint8); cv2.polylines(im, [np.round(self.px(pts)*8).astype(np.int32)], closed, 0, 1, cv2.LINE_8, 3); return cv2.distanceTransform(im, cv2.DIST_L2, 5)/self.k
    def seam(self, pts, depth=.05, width=.12, ridge=.02): d = self.dist(pts); self.a -= depth*np.exp(-(d/width)**2); self.a += ridge*np.exp(-((d-.35)/.22)**2); return self
    def stitches(self, pts, length=.30, gap=.10, depth=.035, w=.045):
        L = LineString(pts); n = int(L.length/(length+gap)); im = np.zeros((self.H, self.W), np.float32)
        for i in range(n):
            a = L.interpolate(i*(length+gap)); b = L.interpolate(i*(length+gap)+length); q = np.round(self.px([a.coords[0], b.coords[0]])*8).astype(np.int32); cv2.line(im, tuple(map(int, q[0])), tuple(map(int, q[1])), 1., max(1, int(w*2*self.k)), cv2.LINE_AA, 3)
        self.a += cv2.GaussianBlur(im, (0, 0), .6)*depth; d = self.dist(pts); self.a -= .018*np.exp(-(d/.10)**2); return self
    def offset(self, pts, r, side=1):
        """parallel curve; side=+1 left of travel"""
        L = LineString(pts).parallel_offset(abs(r), 'left' if side > 0 else 'right', join_style=1); L = max(L.geoms, key=lambda x: x.length) if L.geom_type == 'MultiLineString' else L; return np.asarray(L.coords)
    def ribs(self, pts, r0, r1, pitch=.34, amp=.045):
        """rib knit running across a band r0..r1 cm away from edge `pts`; ribs are perpendicular to the edge"""
        p = np.asarray(pts, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = max(2, int(s[-1]/.08)); u = np.linspace(0, s[-1], n); q = np.stack([np.interp(u, s, p[:, k]) for k in (0, 1)], 1); d = self.dist(pts); m = (d >= r0-.02) & (d <= r1); yy, xx = np.where(m)
        if len(yy) == 0: return self
        P = np.stack([(self.c['w']-xx/self.k if self.c['flip'] else xx/self.k)+self.c['x0'], self.c['z1']-yy/self.k], 1); dd, ii = cKDTree(q).query(P); poly = getattr(self, 'poly', None); self.a[yy, xx] += amp*(np.cos(u[ii]/pitch*2*np.pi)*.5+.5)*np.clip((r1-d[yy, xx])/.15, 0, 1); return self
    def knit(self, amp=.006, seed=0):
        r = np.random.default_rng(seed); g = r.standard_normal((self.H//2+1, self.W//2+1)).astype(np.float32); g = cv2.GaussianBlur(g, (0, 0), sigmaX=.7, sigmaY=1.6); g = cv2.resize(g, (self.W, self.H)); self.a += amp*g; return self
