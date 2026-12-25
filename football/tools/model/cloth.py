"""Garment draping. The solver is cloth_solver.cpp (small-step XPBD against a signed distance grid); this file builds
it, prepares meshes and turns 'how much spare cloth is where' into rest lengths."""
import ctypes
import os
import subprocess
import numpy as np
import scipy.sparse as sp
import field as F
from body import WORK

HERE = os.path.dirname(os.path.abspath(__file__))


def _lib():
    src, so = os.path.join(HERE, 'cloth_solver.cpp'), os.path.join(WORK, 'cloth_solver.so')
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src):
        subprocess.run(['g++', '-O3', '-march=native', '-shared', '-fPIC', '-o', so, src], check=True)
    return ctypes.CDLL(so)


# --- mesh helpers ---------------------------------------------------------------------------------------------------
def edges_of(tri):
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
    return np.unique(e, axis=0)


def neighbours(tri, n):
    e = edges_of(tri)
    m = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    m = m + m.T
    return sp.diags(1 / np.maximum(np.asarray(m.sum(1)).ravel(), 1)) @ m


def boundary_vertices(tri, n):
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
    u, c = np.unique(e[:, 0] * n + e[:, 1], return_counts=True)
    b = u[c == 1]
    out = np.zeros(n, bool)
    out[b // n] = True
    out[b % n] = True
    return out


def bend_pairs(tri):
    """Vertices facing each other across every inner edge, with the edge: (c, d, a, b)."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    opp = np.concatenate([tri[:, 2], tri[:, 0], tri[:, 1]])
    s = np.sort(e, 1)
    key = s[:, 0] * (tri.max() + 1) + s[:, 1]
    o = np.argsort(key, kind='stable')
    same = key[o][1:] == key[o][:-1]
    i, j = o[:-1][same], o[1:][same]
    return np.stack([opp[i], opp[j], s[i, 0], s[i, 1]], 1)


def compact(v, tri):
    used = np.unique(tri)
    m = np.full(len(v), -1)
    m[used] = np.arange(len(used))
    return v[used], m[tri]


def clip(v, tri, f, snap=0.22):
    """Cut a mesh along f = 0 and keep f > 0, with clean edges: vertices close to the line are moved onto it and the
    triangles it crosses are split."""
    v, f = v.copy(), f.copy()
    e = edges_of(tri)
    a, b = e[:, 0], e[:, 1]
    cross = (f[a] > 0) != (f[b] > 0)
    a, b = a[cross], b[cross]
    t = f[a] / (f[a] - f[b])
    # snap: the nearest crossing along any edge wins
    best = np.full(len(v), 9.0)
    tgt = v.copy()
    for i, j, s in ((a, b, t), (b, a, 1 - t)):
        k = s < snap
        o = np.argsort(-s[k])
        i, j, s = i[k][o], j[k][o], s[k][o]
        tgt[i] = v[i] + (v[j] - v[i]) * s[:, None]
        best[i] = s
    moved = best < 9
    v[moved] = tgt[moved]
    f[moved] = 0
    sign = np.sign(f).astype(int)
    out, new, cache = [], [], {}

    def mid(i, j):
        key = (min(i, j), max(i, j))
        if key not in cache:
            s = f[i] / (f[i] - f[j])
            cache[key] = len(v) + len(new)
            new.append(v[i] + (v[j] - v[i]) * s)
        return cache[key]
    st = sign[tri]
    keep = (st >= 0).all(1) & (st > 0).any(1)
    out.append(tri[keep])
    split = (st > 0).any(1) & (st < 0).any(1)
    extra = []
    for q in tri[split]:
        poly = []
        for k in range(3):
            i, j = int(q[k]), int(q[(k + 1) % 3])
            if sign[i] >= 0:
                poly.append(i)
            if sign[i] * sign[j] < 0:
                poly.append(mid(i, j))
        for k in range(1, len(poly) - 1):
            extra.append([poly[0], poly[k], poly[k + 1]])
    if extra:
        out.append(np.array(extra))
    vv = np.concatenate([v, np.array(new)]) if new else v
    return compact(vv, np.concatenate(out))


def largest_piece(v, tri):
    from scipy.sparse.csgraph import connected_components
    n = len(v)
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]]])
    k, lab = connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)
    if k == 1:
        return v, tri
    best = np.bincount(lab[tri[:, 0]]).argmax()
    return compact(v, tri[lab[tri[:, 0]] == best])


def even_out(v, tri, project, rounds=12):
    """Slide vertices along the surface until the triangles are regular. project(v) puts them back on the surface."""
    n0 = len(v)
    A = neighbours(tri, n0)
    edge = boundary_vertices(tri, n0)
    # along an edge, vertices slide only along that edge
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
    u, c = np.unique(e[:, 0] * n0 + e[:, 1], return_counts=True)
    b = u[c == 1]
    i, j = b // n0, b % n0
    R = sp.coo_matrix((np.ones(2 * len(b)), (np.r_[i, j], np.r_[j, i])), (n0, n0)).tocsr()
    R = sp.diags(1 / np.maximum(np.asarray(R.sum(1)).ravel(), 1)) @ R
    for _ in range(rounds):
        n = F.vertex_normals(v, tri)
        d = A @ v - v
        d -= n * np.einsum('ij,ij->i', d, n)[:, None]
        if len(b):
            r = R @ v - v
            d[edge] = r[edge]
        v = project(v + 0.6 * d)
    return v


# --- the solver -----------------------------------------------------------------------------------------------------
def drape(v, tri, rest, held, sdf_grid, sdf, goal=None, goal_steps=0, steps=1500, dt=1 / 500, thick=0.003,
          stretch=2e-7, compress=1.5e-6, bend=2e-4, friction=0.35, gravity=9.81, damping=2.5, self_radius=0.004,
          wind=0.0, seed=3, report=300, tight=None):
    """v start positions, rest = positions whose edge lengths are the garment's real lengths, held = mask of vertices
    moved by hand toward goal. tight: optional per-vertex factor on the rest lengths (elastic below 1)."""
    lib = _lib()
    e = edges_of(tri)
    L = np.linalg.norm(rest[e[:, 0]] - rest[e[:, 1]], axis=1)
    if tight is not None:
        L = L * (tight[e[:, 0]] + tight[e[:, 1]]) / 2
    b = bend_pairs(tri)

    def dist(i, j):
        return np.linalg.norm(rest[b[:, i]] - rest[b[:, j]], axis=1)
    # length across the hinge when the two triangles lie flat
    ab, ca, cb, da, db = dist(2, 3), dist(0, 2), dist(0, 3), dist(1, 2), dist(1, 3)
    xc, xd = (ca ** 2 - cb ** 2 + ab ** 2) / (2 * ab), (da ** 2 - db ** 2 + ab ** 2) / (2 * ab)
    yc, yd = np.sqrt(np.maximum(ca ** 2 - xc ** 2, 0)), np.sqrt(np.maximum(da ** 2 - xd ** 2, 0))
    flat = np.hypot(xc - xd, yc + yd)
    x = np.ascontiguousarray(v, np.float64).copy()
    w = np.where(held, 0.0, 1.0)
    g = np.ascontiguousarray(v if goal is None else goal, np.float64)
    s = np.ascontiguousarray(sdf, np.float32)
    ks = np.full(len(e), float(stretch)) if np.isscalar(stretch) else np.asarray(stretch, float)
    kb = np.full(len(b), float(bend)) if np.isscalar(bend) else (bend[b[:, 0]] + bend[b[:, 1]]) / 2
    ei, bi = np.ascontiguousarray(e, np.int32), np.ascontiguousarray(b[:, :2], np.int32)
    P = lambda a: a.ctypes.data_as(ctypes.c_void_p)
    D = ctypes.c_double
    lo = np.array(sdf_grid.lo, float)
    lib.drape(len(x), P(x), P(w), P(g), int(goal_steps), len(ei), P(ei), P(L), P(ks), D(compress), len(bi), P(bi),
              P(flat), P(kb), *map(int, sdf_grid.shape), P(lo), D(sdf_grid.step), P(s), D(thick), D(friction),
              int(steps), D(dt), D(gravity), D(damping), D(self_radius), D(wind), int(seed), int(report))
    return x
