"""Signed distance fields on regular grids: the modelling clay for pads, garments, helmet and shoes."""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes


class Grid:
    def __init__(self, lo, hi, step):
        self.lo = np.array(lo, float)
        self.step = float(step)
        self.shape = tuple(int(np.ceil((b - a) / step)) + 1 for a, b in zip(lo, hi))
        ax = [self.lo[i] + np.arange(self.shape[i]) * step for i in range(3)]
        self.X, self.Y, self.Z = np.meshgrid(*ax, indexing='ij')

    def points(self):
        return np.stack([self.X.ravel(), self.Y.ravel(), self.Z.ravel()], 1)

    def sample(self, d, p, order=1):
        c = ((np.asarray(p) - self.lo) / self.step).T
        return map_coordinates(d, c, order=order, mode='nearest')

    def gradient(self, d, p):
        e = self.step * 0.75
        g = np.stack([self.sample(d, p + np.eye(3)[i] * e) - self.sample(d, p - np.eye(3)[i] * e) for i in range(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)

    def mesh(self, d, level=0.0):
        """Zero surface as (vertices, triangles), triangles facing outward (toward positive distance)."""
        v, f, _, _ = marching_cubes(d, level, gradient_direction='ascent')
        f = f.astype(np.int64)
        return v * self.step + self.lo, f[:, ::-1] if _inward(v, f, d, level) else f


def _inward(v, f, d, level):
    k = np.linspace(0, len(f) - 1, min(len(f), 4000)).astype(int)
    a, b, c = v[f[k, 0]], v[f[k, 1]], v[f[k, 2]]
    n = np.cross(b - a, c - a)
    m = (a + b + c) / 3
    ln = np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    out = map_coordinates(d, (m + n / ln * 0.8).T, order=1, mode='nearest')
    inn = map_coordinates(d, (m - n / ln * 0.8).T, order=1, mode='nearest')
    return np.mean(out - inn) < 0


def triangulate(faces):
    faces = np.asarray(faces)
    if faces.shape[1] == 3:
        return faces
    a = faces[:, [0, 1, 2]]
    b = faces[:, [0, 2, 3]]
    t = np.concatenate([a, b])
    return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]


def vertex_normals(v, tri):
    n = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
    out = np.zeros_like(v)
    for k in range(3):
        np.add.at(out, tri[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def surface_samples(v, tri, spacing):
    """Evenly spread points on a triangle mesh with smooth normals."""
    n = vertex_normals(v, tri)
    a, b, c = v[tri[:, 0]], v[tri[:, 1]], v[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    cnt = np.maximum(1, np.ceil(area / spacing ** 2 * 1.3)).astype(int)
    idx = np.repeat(np.arange(len(tri)), cnt)
    rng = np.random.default_rng(1)
    r1, r2 = np.sqrt(rng.random(len(idx))), rng.random(len(idx))
    w = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    t = tri[idx]
    p = np.einsum('ij,ijk->ik', w, v[t])
    m = np.einsum('ij,ijk->ik', w, n[t])
    p, m = np.concatenate([p, v]), np.concatenate([m, n])
    return p, m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-12)


def mesh_sdf(grid, v, tri, spacing=0.003, band=0.05, workers=2):
    """Signed distance of a closed mesh on a grid: nearest surface sample, point to plane close to the surface.
    Exact inside the band; further away it is interpolated from every fourth grid point."""
    p, n = surface_samples(v, tri, spacing)
    tree = cKDTree(p)

    def query(q):
        dist, idx = tree.query(q, workers=workers)
        r = q - p[idx]
        side = np.einsum('ij,ij->i', r, n[idx])
        return np.where(dist < spacing * 2.5, np.abs(side), dist) * np.where(side < 0, -1, 1)

    k = 4
    cs = tuple((s - 1) // k + 2 for s in grid.shape)
    ax = [grid.lo[i] + np.arange(cs[i]) * grid.step * k for i in range(3)]
    c = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    coarse = query(c).reshape(cs)
    ijk = np.stack(np.meshgrid(*[np.arange(s) / k for s in grid.shape], indexing='ij'), 0)
    d = map_coordinates(coarse, ijk, order=1, mode='nearest')
    near = np.abs(d) < band
    q = np.stack([grid.X[near], grid.Y[near], grid.Z[near]], 1)
    d[near] = query(q)
    return d


# --- shapes and operators -------------------------------------------------------------------------------------------
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ellipsoid(p, c, r, rot=None):
    q = _local(p, c, rot)
    r = np.asarray(r, float)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / r ** 2, axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def rbox(p, c, half, rad, rot=None):
    q = np.abs(_local(p, c, rot)) - (np.asarray(half, float) - rad)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - rad


def capsule(p, a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[..., None] * ab), axis=-1) - (ra + (rb - ra) * t)


def _local(p, c, rot):
    q = p - np.asarray(c, float)
    return q if rot is None else q @ (rot.as_matrix() if hasattr(rot, 'as_matrix') else rot)


def close(d, r, step):
    """Morphological closing on a distance grid: bridges hollows narrower than about 2 r, as stretched cloth does."""
    from scipy.ndimage import distance_transform_edt as edt
    big = d - r
    inside = big < 0
    # exact-ish distance to the dilated solid's boundary, then shrink back
    e = np.where(inside, -edt(inside), edt(~inside)) * step
    e = gaussian_filter(e, 1.0)
    return np.minimum(d, e + r)


def blur(d, sigma, step):
    return gaussian_filter(d, sigma / step)
