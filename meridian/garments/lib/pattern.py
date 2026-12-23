"""Flat patterns: closed outlines with named edges -> matched triangulated panels. Units cm; pattern x right, z up (same z as body)."""
import numpy as np, triangle
from shapely.geometry import Polygon, Point

def bez(p0, p1, p2, p3, n=40):
    t = np.linspace(0, 1, n)[:, None]; p0, p1, p2, p3 = map(np.asarray, (p0, p1, p2, p3)); return (1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3
def line(a, b): return np.array([a, b], float)
def resample(pts, h, n=None):
    pts = np.asarray(pts, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    n = n or max(1, int(round(s[-1]/h))); u = np.linspace(0, s[-1], n+1); return np.stack([np.interp(u, s, pts[:, k]) for k in (0, 1)], 1)
def mirror(pts): p = np.asarray(pts, float)[::-1].copy(); p[:, 0] *= -1; return p

class Panel:
    """edges: list of (name, points) going round the outline once; each edge's last point is the next edge's first"""
    def __init__(self, name, edges, h=1.0, counts=None, holes=()):
        self.name = name; pts = []; self.edge = {}; self.h = h; counts = counts or {}
        for nm, p in edges:
            r = resample(p, h, counts.get(nm)); i0 = len(pts); pts += list(r[:-1]); self.edge[nm] = (i0, len(r)-1)
        B = np.array(pts); n = len(B)
        for nm, (i0, c) in self.edge.items(): self.edge[nm] = np.array([(i0+k) % n for k in range(c+1)])
        seg = np.stack([np.arange(n), (np.arange(n)+1) % n], 1); poly = Polygon(B)
        inner = self._fill(poly, h); V = np.vstack([B, inner])
        t = triangle.triangulate(dict(vertices=V, segments=seg), 'pQ'); self.v = t['vertices']; self.f = t['triangles'].astype(np.int32)
        assert len(self.v) == len(V), 'triangulation added points'
        self.nb = n; self.poly = poly; self.used = np.unique(self.f)
    @staticmethod
    def _fill(poly, h):
        x0, z0, x1, z1 = poly.bounds; rows = np.arange(z0, z1+h, h*.866); pts = []
        import shapely
        for i, z in enumerate(rows): xs = np.arange(x0-h, x1+h, h)+(h/2 if i % 2 else 0); pts.append(np.stack([xs, np.full_like(xs, z)], 1))
        P = np.vstack(pts); rs = np.random.default_rng(3); P += rs.uniform(-.13*h, .13*h, P.shape)   # break the lattice so folds do not follow it
        g = poly.buffer(-h*.62); return P[shapely.contains_xy(g, P[:, 0], P[:, 1])]
