"""Every piece of a player and of the staff as a detailed mesh in the bind pose, with what the renderer needs to paint
it. parts() returns {name: Part}; export.py thins them out, binds them to the skeleton and writes the game file."""
import json
import os
import numpy as np
from scipy.spatial import cKDTree
import cloth
import field as F
import helmet as H
import mh
import pads
import pants as PN
import rig
from body import WORK, NB
from rig import B, BIND_P, BIND_R

# Paint ids, shared with src/render/athlete-shader.js.
SKIN, JERSEY, PANTS, SOCK, SHOE, SHELL, MASK, STRAP, VISOR, BELT, EYE, TOWEL, CAP, SHIRT, SLACKS, BULL, HAIR, LOCKS, HEADSET = range(19)

HEM = PN.HEM


class Part:
    """v, tri: the detailed mesh. paint: id. uv: two painting coordinates in metres (see the shader). tris: triangle
    budget for the three levels of detail. fine: triangles of the extra level that only big screens load (cloth and shoes). bind: how it follows the skeleton. hem: depth of the turned-in edge.
    edge: says for points on an open edge what becomes of it: 1 turned in, 2 the same for one that hangs free, 0 nothing, it lies under the belt."""

    def __init__(self, v, tri, paint, uv, tris, bind='body', hem=0.0, levels=None, morph=1.0, edge=None):
        self.v, self.tri, self.paint, self.uv = np.asarray(v, float), np.asarray(tri), paint, np.asarray(uv, float)
        self.tris, self.bind, self.hem, self.levels, self.morph, self.edge = tris, bind, hem, levels, morph, edge


_body = np.load(os.path.join(WORK, 'body.npz'))
BODY = _body['athletic']
QUADS = _body['faces']
BTRI = F.triangulate(QUADS)
_groups = [str(g) for g in _body['groups']]


def gw(*names):
    return sum(_body['gw'][:, _groups.index(n)] for n in names)


def mirror(v):
    return v * [-1, 1, 1]


def arm_coord(v):
    """Distance down the arm from the shoulder joint, following the bend at the elbow, and roll around it."""
    p = np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    S, E, W = (BIND_P[B[n]] for n in ('upperArmL', 'forearmL', 'handL'))
    a, b = np.linalg.norm(E - S), np.linalg.norm(W - E)
    t1, t2 = (p - S) @ (E - S) / a, (p - E) @ (W - E) / b
    return np.where(t2 > 0, a + t2, np.minimum(t1, a))


def leg_coord(v):
    """Distance down the leg from the hip joint and the position around it: 0 on the outer seam, metres."""
    p = np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    T, K, A = (BIND_P[B[n]] for n in ('thighL', 'shinL', 'footL'))
    a, b = np.linalg.norm(K - T), np.linalg.norm(A - K)
    t1, t2 = (p - T) @ (K - T) / a, (p - K) @ (A - K) / b
    u = np.where(t2 > 0, a + t2, np.minimum(t1, a))
    lower = np.clip(t2, 0, b)[:, None] / b
    axis = np.where(t2[:, None] > 0, K + (A - K) * lower, T + (K - T) * np.minimum(t1, a)[:, None] / a)
    # The seam faces outward and turns with the thigh; above the hip it runs straight up the side of the pelvis.
    side = np.array([1.0, 0, 0.10])
    r = p - axis
    ang = np.arctan2(r[:, 2] - 0.10 * r[:, 0], r @ side)
    radius = np.hypot(r[:, 0], r[:, 2])
    seam = np.where(v[:, 1] > 0.99, p[:, 2] - 0.012, ang * np.minimum(radius, 0.10))
    return u, seam


def shin_along(v, s='L'):
    p = v if s == 'L' else mirror(v)
    K, A = BIND_P[B['shinL']], BIND_P[B['footL']]
    return (p - K) @ (A - K) / np.linalg.norm(A - K)


def cut(v, tri, f):
    v, tri = cloth.clip(v, tri, f)
    return v, tri


def both(v, tri):
    """A left-hand mesh together with its mirror image."""
    return np.concatenate([v, mirror(v)]), np.concatenate([tri, tri[:, ::-1] + len(v)])


# --- skin -----------------------------------------------------------------------------------------------------------
def head():
    """uv: -1 and the number of the vertex / 10000, counted through all levels from 2 on: the column in heads.webp (face.py)."""
    ring = pads.neck_ring(BODY[:, 0], BODY[:, 2])
    v = BODY - np.outer(0.024 * pads.ramp(ring, 1.0, 1.2) * (BODY[:, 1] < 1.60), [0, 1, 0])      # beyond the collar it sinks: a raised shoulder must not come through the jersey
    v, tri = cut(v, BTRI, np.where(BODY[:, 1] > 1.60, 1.0, np.minimum(BODY[:, 1] - 1.455, (1.22 - ring) * 0.09)))   # nothing under the pads
    v, tri = cloth.largest_piece(v, tri)
    # the face keeps more triangles than the skull, which a helmet or hair covers
    face = pads.ramp(v[:, 2], 0.045, 0.085) * pads.ramp(v[:, 1], 1.625, 1.655) * (1 - pads.ramp(v[:, 1], 1.800, 1.825))
    face = np.maximum(face, 0.6 * pads.ramp(np.abs(v[:, 0]), 0.076, 0.082) * pads.ramp(v[:, 1], 1.70, 1.72))      # ears
    face = np.maximum(face, 0.35 * pads.ramp(v[:, 1], 1.79, 1.82))
    lv, o, skull = [], 2, (v, F.vertex_normals(v, tri), cKDTree(v))
    for n in (2300, 600, 190):
        a, t = thin(v, tri, n, face)
        good = np.linalg.norm(np.cross(a[t[:, 1]] - a[t[:, 0]], a[t[:, 2]] - a[t[:, 0]]), axis=1) > 1e-10
        a, t = cloth.compact(a, t[good])
        a = np.where(a[:, 1:2] > 1.74, _out(a, skull, 0.0, 1.0), a)             # few triangles have corners outside the skull, which would come through the helmet
        lv.append((a, t, np.stack([np.full(len(a), -1.0), (o + np.arange(len(a))) / 10000], 1)))
        o += len(a)
    return Part(lv[0][0], lv[0][1], SKIN, lv[0][2], None, 'head', levels=lv)


def ripped():
    """The same man with next to no fat on him, in the same pose: his arms are the arms of everybody, the builds differ by the morphs."""
    import body
    h = mh.Human().macro(muscle=1.0, weight=0.45, height=0.6, proportions=0.6, race={'african': 0.55, 'caucasian': 0.35, 'asian': 0.10})
    for n in ('upperarm-shoulder-muscle', 'upperarm-muscle', 'lowerarm-muscle'):
        h.both('arms/{s}-' + n + '-incr', 0.8)
    adj, w = body.adjacency(QUADS, NB), body.group_weights()
    for k in w:
        for _ in range(6):
            w[k] = 0.5 * w[k] + 0.5 * (adj @ w[k])
    return body.warp(h, w, body.adjacency(QUADS, body.NB))


def arms():
    # from below the sleeve to the wrist the shape of a man without fat, the hand as it is
    u = arm_coord(BODY)
    k = np.where(np.abs(BODY[:, 0]) > 0.15, pads.ramp(u, 0.10, 0.20) * (1 - pads.ramp(u, 0.50, 0.57)), 0)[:, None] * 0.75
    v = BODY + (ripped() - BODY) * k
    # inside the sleeve it runs on to the joint and grows thin: nobody looks past a stump into the jersey, and nothing comes through the cloth
    S, E = BIND_P[B['upperArmL']], BIND_P[B['forearmL']]
    d, out, p = (E - S) / np.linalg.norm(E - S), np.abs(BODY[:, 0]) > 0.15, np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    t = (p - S) @ d
    axis = S + t[:, None] * d
    p = axis + (p - axis) * np.interp(t, [0, 0.06, 0.10, 0.14, 0.18], [0.60, 0.75, 0.88, 0.96, 1.0])[:, None]
    v = np.where((out & (t < 0.18))[:, None], np.stack([np.where(v[:, 0] < 0, -1, 1) * p[:, 0], p[:, 1], p[:, 2]], 1), v)
    f = np.where(out, u, -1)
    limb = sum(gw(g + s) for g in ('acro', 'uarm', 'farm1', 'farm2', 'hand') for s in 'LR')
    f = np.where((np.abs(v[:, 0]) < 0.15) | (limb < 0.3), -1, f)
    v, tri = cut(v, BTRI, f)
    return Part(v, tri, SKIN, np.stack([arm_coord(v), 0 * v[:, 0]], 1), (1900, 760, 240), 'body')


def eyes():
    h = mh.Human() if not hasattr(eyes, 'h') else eyes.h
    import body
    h = body.shape('athletic')
    raw = h.verts()
    lo, hi = raw[:NB, 1].min(), raw[:NB, 1].max()
    k = 1.875 / (hi - lo)
    meta = json.load(open(os.path.join(mh.DATA, 'mesh_metadata/basemesh_vertex_groups.json')))
    ids = np.concatenate([np.arange(a, b + 1) for a, b in _find(meta, 'helper-l-eye')])
    e = (raw[ids] - [0, lo, 0]) * k + [0, 0.005, -0.024]
    c = (e.min(0) + e.max(0)) / 2
    r = (e.max(0) - e.min(0))[0] / 2
    c = c * [1 if c[0] > 0 else -1, 1, 1]
    print('eye', c, r)
    v, tri = sphere(14, 10)
    v = v[:, [0, 2, 1]] * [1, 1, 1]
    v = v * r * 1.0 + c
    tri = tri[:, ::-1]
    v, tri = both(v, tri)
    uv = np.stack([np.abs(v[:, 0]) - c[0], v[:, 1] - c[1]], 1)
    return Part(v, tri, EYE, uv, (180, 40, 0), 'head')


def _find(meta, name):
    if isinstance(meta, dict):
        if name in meta:
            return meta[name]
        for x in meta.values():
            r = _find(x, name)
            if r is not None:
                return r
    return None


def sphere(nu, nv):
    """Unit sphere, poles on z."""
    v = [[0, 0, 1]]
    for j in range(1, nv):
        t = np.pi * j / nv
        for i in range(nu):
            a = 2 * np.pi * i / nu
            v.append([np.sin(t) * np.cos(a), np.sin(t) * np.sin(a), np.cos(t)])
    v.append([0, 0, -1])
    tri = []
    last = len(v) - 1
    for i in range(nu):
        j = (i + 1) % nu
        tri.append([0, 1 + i, 1 + j])
        for r in range(nv - 2):
            a, b = 1 + r * nu + i, 1 + r * nu + j
            c, d = a + nu, b + nu
            tri += [[a, c, b], [b, c, d]]
        a = 1 + (nv - 2) * nu
        tri.append([a + i, last, a + j])
    return np.array(v, float), np.array(tri)


# --- cloth ----------------------------------------------------------------------------------------------------------
def waist(v):
    """Middle of the waistband: a little lower in front."""
    return 1.036 - 0.055 * v[:, 2]


def tuck(v, top):
    """Below top a shirt goes under the pants."""
    g, s = _hips()
    t = pads.ramp(v[:, 1], top + 0.026, top)
    k = t > 0
    v[k] -= g.gradient(s, v[k]) * (np.maximum(g.sample(s, v[k]) + 0.002, 0) * t[k])[:, None]
    return v


def bags(v):
    """1 in front, where a jersey hangs over the waistband, 0 behind, where it goes into the pants."""
    return 1 - pads.ramp(np.abs(np.arctan2(v[:, 0], v[:, 2] + 0.01)), 0.95, 1.65)


def over_belt(v, h):
    """Leads the lower end of a jersey: in front the bag lies outside the waistband with its hem against the pants, behind the
    cloth is tucked in and rolls over the belt."""
    g, s = _hips()
    d, w, k = g.sample(s, v), pads.ramp(np.abs(v[:, 1] - waist(v) + 0.004), 0.050, 0.028), bags(v)
    out = v + g.gradient(s, v) * (np.maximum(0.0115 + 0.0035 * pads.ramp(h, 1.040, 1.050) - d, 0) * w)[:, None]
    return tuck(v, waist(v) + 0.004) * (1 - k)[:, None] + out * k[:, None]


def edge_shirt(v):
    return np.where(v[:, 1] > 1.15, 1, 0)


def edge_jersey(v):
    return np.where(v[:, 1] > 1.15, 1, np.where(bags(v) > 0.1, 2, 0))


def edge_legs(v):
    return np.where(v[:, 1] < 0.80, 1, 0)


def draped(name):
    """A garment with its big folds only and the same without any, so that both are cut alike."""
    j = np.load(os.path.join(WORK, name + '_sim.npz'))
    return cloth.relaxed(j['v'], j['tri'], 9), cloth.relaxed(j['v'], j['tri']), j['tri']


def jersey():
    loose, v, tri = draped('jersey')
    # The sleeve ends in an elastic hem that lies on the arm.
    g = pads.torso_grid(0.005)
    d = np.load(os.path.join(WORK, 'pads_athletic.npz'))['body']
    for x in (loose, v):
        w = pads.ramp(pads_along(x), 0.070, 0.112) * pads.ramp(x[:, 1], 1.34, 1.38)
        k = w > 0
        gap = g.sample(d, x[k])
        x[k] -= g.gradient(d, x[k]) * ((gap - 0.0065) * w[k] * np.where(gap > 0.0065, 0.75, 1.0))[:, None]
    # Cut off at the end: in front at the lowest point of the bag (h: how high the cloth was before it sagged), behind inside the pants.
    h = np.load(os.path.join(WORK, 'jersey_sim.npz'))['start'][:, 1:2]
    k = bags(v)
    m, tri = cut(np.hstack([v, loose, h]), tri, (h[:, 0] - 1.040) * k + (v[:, 1] - waist(v) + 0.012) * (1 - k))
    m, tri = cloth.largest_piece(m, tri)
    v, loose = (over_belt(x.copy(), m[:, 6]) for x in (m[:, :3], m[:, 3:6]))
    neck = np.where((v[:, 1] > 1.46) & (np.abs(v[:, 0]) < 0.17), np.clip(pads.collar(v[:, 0], v[:, 1], v[:, 2]), 0, 0.05), 0.05)
    p = Part(v, tri, JERSEY, np.stack([pads_along(v), neck], 1), (2950, 1160, 540), 'jersey', hem=0.012, edge=edge_jersey)
    p.loose = loose
    return p


def pads_along(v):
    p = np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    return np.where(p[:, 0] > 0.17, (p - pads.SHO) @ pads.ARM, -0.2)


def _legs():
    if not hasattr(_legs, 'c'):
        g = PN.grid()
        _legs.c = g, F.mesh_sdf(g, BODY, BTRI)
    return _legs.c


def _hips():
    """What a waistband lies on: the body with its hollows bridged."""
    if not hasattr(_hips, 'c'):
        g, d = _legs()
        _hips.c = g, F.blur(F.close(d, 0.020, g.step), 0.007, g.step)
    return _hips.c


def pants():
    loose, v, tri = draped('pants')
    m, tri = cut(np.hstack([v, loose]), tri, waist(v) - 0.004 - v[:, 1])      # ends under the waistband: above it the jersey lies closer to him than they do
    g, s = _hips()      # and not a hair of it lies on the waistband, or the coarser meshes show through its edge
    under = lambda x, y: x - g.gradient(s, x) * (np.maximum(g.sample(s, x) - 0.0015 + 0.0080 * pads.ramp(y, -0.024, -0.010), 0) * pads.ramp(y, -0.036, -0.018))[:, None]
    v, loose = (under(x, x[:, 1] - waist(x)) for x in (m[:, :3], m[:, 3:]))
    u, seam = leg_coord(v)
    # behind the knee the cloth is squeezed when he runs: folds that are there already would cross each other
    loose = loose + (v - loose) * (np.exp(-((u - 0.455) / 0.075) ** 2) * pads.ramp(v[:, 2], 0.030, -0.020))[:, None]
    p = Part(v, tri, PANTS, np.stack([u, seam], 1), (2500, 820, 300), 'legs', hem=0.012, edge=edge_legs)
    p.loose = loose
    return p


def belt():
    """The elastic waistband of the pants, swept so the coarse levels stay clean, and the ends of its draw string."""
    g, s = _hips()
    lv = []
    for l, n in enumerate((40, 24, 12, 96)):
        a = 2 * np.pi * np.arange(n) / n
        D = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
        rows, uv = [], []
        for y, off in ((-0.0190, 0.0050), (-0.0165, 0.0092), (0.0000, 0.0102), (0.0165, 0.0092), (0.0190, 0.0035)):
            lo, hi = np.full(n, 0.02), np.full(n, 0.30)
            for _ in range(24):
                r = (lo + hi) / 2
                q = D * r[:, None] + [0, 0, -0.01]
                q[:, 1] = waist(q) + y
                k = g.sample(s, q) < off
                lo, hi = np.where(k, r, lo), np.where(k, hi, r)
            q = D * lo[:, None] + [0, 0, -0.01]
            q[:, 1] = waist(q) + y
            rows.append(q)
            uv.append(np.stack([0 * a, 0 * a + y], 1))
        v, uv, tri = np.concatenate(rows), np.concatenate(uv), []
        for r in range(len(rows) - 1):
            for i in range(n):
                j = (i + 1) % n
                p, q, e, f = r * n + i, r * n + j, (r + 1) * n + i, (r + 1) * n + j
                tri += [[p, q, e], [q, f, e]]
        tri = np.array(tri)
        front = rows[2][0]
        if l != 2:
            for x, k in ((0.0075, 1.0), (-0.0085, 0.82)):
                bow = np.array([[x * 0.4, -0.004, -0.0060], [x * 1.1, -0.018, -0.0050], [x * 1.4, -0.044, 0.0030], [x * 1.9, -0.044 - 0.040 * k, 0.0070], [x * 1.5, -0.044 - 0.070 * k, 0.0110]])      # they come out from under the hem of the jersey
                a, t = tube(front + bow, 0.0024, (5, 3, 0, 6)[l], (9, 4, 0, 16)[l])
                tri = np.concatenate([tri, t + len(v)])
                v, uv = np.concatenate([v, a]), np.concatenate([uv, np.stack([np.ones(len(a)), a[:, 1] - front[1]], 1)])
        lv.append((v, tri, uv))
    p = Part(*lv[0][:2], BELT, lv[0][2], None, 'legs', levels=lv)
    p.front = front
    return p


def towel():
    """A hand towel that comes out from under the jersey: gathered where it is tucked in, two big folds, a straight hem. It lies on
    the front of his left thigh and is bound like the trousers under it (export.py), so that no pose brings the leg through it."""
    q = cached('pants').v
    q = q[(q[:, 2] > 0.02) & (np.abs(q[:, 0]) < 0.17) & (q[:, 1] > 0.72)]
    near = cKDTree(q[:, :2])
    lv = []
    for nx, ny in ((7, 8), (4, 5), (3, 3), (25, 27)):
        tri = []
        t, s = np.linspace(0, 1, ny)[:, None], np.linspace(-0.5, 0.5, nx)[None]
        x, y = 0.076 + 0.004 * t + s * (0.058 + 0.040 * t ** 0.8), 1.012 - 0.236 * t + 0.006 * s * t
        lies = q[near.query(np.stack([x, y], 2), k=12)[1], 2].max(2) + 0.0005 + 0.007 * np.minimum(1, t * 7.5)
        lies = np.maximum.accumulate(lies)      # it falls straight down from whatever sticks out
        fold = 0.5 - 0.5 * np.cos(4 * np.pi * (s + 0.035 * np.sin(3 * t + 1)))
        fold = (0.0105 * fold * (1.15 - 0.3 * s) + 0.0025 * (0.5 - 0.5 * np.cos(12 * np.pi * s + 1.2 * t)) * (1 - 0.6 * t)) * (0.55 + 0.45 * t)
        v = np.stack([x + 0 * t, y, lies + fold * np.minimum(1, 0.10 + 4 * t)], 2).reshape(-1, 3)
        for j in range(ny - 1):
            for i in range(nx - 1):
                a = j * nx + i
                tri += [[a, a + nx, a + 1], [a + 1, a + nx, a + nx + 1]]
        tri = np.array(tri)
        w = np.concatenate([v, v - F.vertex_normals(v, tri) * 0.0035])
        n = len(v)
        edge = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
        key = np.sort(edge, 1)
        u, inv, c = np.unique(key[:, 0] * n + key[:, 1], return_inverse=True, return_counts=True)
        e = edge[c[inv] == 1]
        tri = np.concatenate([tri, tri[:, ::-1] + n, np.stack([e[:, 1], e[:, 0], e[:, 0] + n], 1), np.stack([e[:, 1], e[:, 0] + n, e[:, 1] + n], 1)])
        hang = np.tile((-0.016 - 0.236 * t + 0 * s).ravel(), 2)      # the stripe runs along the hem
        lv.append((w, tri, np.stack([w[:, 0], hang], 1)))
    return Part(*lv[0][:2], TOWEL, lv[0][2], None, 'towel', levels=lv)


def socks():
    n = F.vertex_normals(BODY, BTRI)
    v = BODY + n * 0.0022
    s = np.where(v[:, 0] > 0, shin_along(v), shin_along(v, 'R'))
    # behind the knee it starts lower: there the pants fold up when the knee bends, and the sock must not look out
    f = np.minimum(s - (HEM - 0.026 + 0.020 * pads.ramp(v[:, 2], -0.015, -0.050)), 0.424 - s)
    f = np.where((np.abs(v[:, 0]) < 0.05) | (v[:, 1] > 0.6), -1, f)
    v, tri = cut(v, BTRI, f)
    s = np.where(v[:, 0] > 0, shin_along(v), shin_along(v, 'R'))
    # its top disappears under the hem of the pants, deep enough for a bent knee, which presses them flat there
    v = v - F.vertex_normals(v, tri) * (0.011 * pads.ramp(s, HEM + 0.014, HEM - 0.004) + 0.007 * pads.ramp(s, HEM - 0.002, HEM - 0.014))[:, None]
    for _ in range(2):
        tri, (v,) = cloth.finer(tri, v)
    A, rim = cloth.neighbours(tri, len(v)), cloth.boundary_vertices(tri, len(v))
    for _ in range(12):
        for k in (0.5, -0.52):
            v = np.where(rim[:, None], v, v + k * (A @ v - v))
    u, seam = leg_coord(v)
    p = Part(v, tri, SOCK, np.stack([u, seam], 1), (640, 200, 84), 'legs')
    # slack knit gathers in rings above the shoe
    s, n = np.where(v[:, 0] > 0, shin_along(v), shin_along(v, 'R')), F.vertex_normals(v, tri)
    a = np.arctan2(v[:, 2] + 0.01, np.abs(v[:, 0]) - 0.17)
    ring = np.sin((s + 0.004 * np.sin(a * 2 + 1) + 0.0025 * np.sin(a * 5)) * 2 * np.pi / 0.0165) * 0.0016 * np.exp(-((s - 0.372) / 0.028) ** 2)
    p.loose = v + n * np.maximum(ring, -0.0010)[:, None]
    return p


# --- shoes ----------------------------------------------------------------------------------------------------------
GROUND = -0.083        # the ground in the frame of the left foot, whose ankle is the origin, z forward and x outward


def foot_field(g, body):
    """Distance to a foot with its sock, in the foot's own frame."""
    k = (gw('footL', 'toeL', 'shinL') > 0.5)[BTRI].all(1)
    v0, t0 = cloth.compact(body, BTRI[k])
    q = BIND_R[B['footL']].inv().apply(v0 - BIND_P[B['footL']])
    q, t0 = cloth.compact(q, t0[(q[t0][:, :, 1] < 0.16).all(1)])
    return F.mesh_sdf(g, q, t0, workers=2)


def shoe_panels(x, y, z):
    """Pieces sewn onto the upper, 0..1: bumper around the toe, heel counter, stays beside the laces, quarter panel. y above the ground.
    paintCleat in src/render/athlete-cloth.js has the same outlines."""
    st = lambda d: pads.ramp(d, -0.0012, 0.0012)
    toe = st(0.024 + 0.16 * np.maximum(z - 0.10, 0) - y) * st(z - 0.05)
    heel = st(-0.016 + 0.38 * (y - 0.02) - z) * st(0.072 - y)
    throat = 0.017 + 0.10 * np.maximum(z - 0.05, 0)
    stay = st(throat + 0.011 - np.abs(x)) * st(np.abs(x) - throat) * st(z - 0.020) * st(0.118 - z) * st(y - 0.045)
    lean = z - 0.016 - 0.85 * (y - 0.02)
    quarter = st(lean) * st(0.030 - lean) * st(y - 0.018) * (1 - st(0.019 - np.abs(x)))
    return toe, heel, stay, quarter


def shoes():
    """A modern cleat, modelled in the left foot's own frame. uv: height above the ground plus 1 where the laces are real, 2 on the
    laces themselves; place from heel to toe. The heavy body wears a high cut, the others a low one."""
    i = B['footL']
    G = GROUND
    g = F.Grid((-0.085, -0.104, -0.115), (0.095, 0.125, 0.262), 0.0024)
    P = np.stack([g.X, g.Y, g.Z], -1)
    d = foot_field(g, BODY)
    s = F.blur(F.close(d, 0.012, g.step), 0.0050, g.step)
    upper = s - 0.0045
    # The toe box: round and low, longest at the big toe
    upper = F.smin(upper, F.ellipsoid(P, (-0.002, G + 0.037, 0.150), (0.048, 0.034, 0.060)), 0.018)
    upper = F.smax(upper, (g.Z + 0.25 * g.X - 0.206) * 0.9, 0.024)
    tongue = F.rbox(P, (0.000, -0.012, 0.060), (0.021, 0.007, 0.060), 0.006, rig._e([1, 0, 0], 35))
    heel = F.ellipsoid(P, (0.0, -0.034, -0.057), (0.025, 0.040, 0.018))
    upper = F.smin(upper, heel, 0.014)
    # Collar line: a tab at the back, scooped under the ankle bones, up again to the tongue.
    top = -0.014 + 0.024 * np.clip(-(g.Z + 0.022) / 0.035, 0, 1) + 0.026 * np.clip((g.Z - 0.005) / 0.05, 0, 1)
    padded = 0.0030 * np.exp(-((g.Y - top + 0.012) / 0.008) ** 2) * (g.Z < 0.03)      # the cushion around the collar
    upper = F.smax(upper - padded, g.Y - top, 0.004)
    upper = F.smin(upper, F.smax(tongue, g.Y - top - 0.012, 0.003), 0.003)
    # Sole plate: the outline of the foot from below, thin and springy, raised under the arch, with a rim that grips the upper.
    spring = 0.011 * np.clip((g.Z - 0.12) / 0.10, 0, 1) ** 2 + 0.0055 * np.exp(-((g.Z - 0.045) / 0.026) ** 2)
    lowest = upper[:, (np.abs(g.Y[0, :, 0] - (G + 0.026)) < 0.004), :].min(1)
    outline = F.gaussian_filter(lowest, 1.2)[:, None, :] - 0.0032
    plate = F.smax(np.broadcast_to(outline, upper.shape), np.abs(g.Y - (G + 0.0155 + spring)) - 0.0070, 0.0025)
    body = F.smax(upper, (G + 0.012 + spring) - g.Y, 0.002)
    studs = np.full(upper.shape, 1.0)
    for x, z in ((-0.022, 0.182), (0.022, 0.172), (-0.032, 0.152), (0.036, 0.142), (-0.032, 0.116), (0.039, 0.106), (-0.004, 0.190), (0.003, 0.140), (-0.021, -0.050), (0.021, -0.052), (-0.022, -0.012), (0.025, -0.010)):
        up = 0.011 * np.clip((z - 0.12) / 0.10, 0, 1) ** 2
        rad = np.hypot(g.X - x, (g.Z - z) * 0.8) - (0.0045 + 0.22 * np.clip(g.Y - G - up * 0.7, 0, 0.02))       # moulded blades, wide where they leave the plate
        studs = np.minimum(studs, F.smax(rad, np.abs(g.Y - (G + 0.004 + up * 0.7)) - 0.010, 0.0015))
    bottom = F.smin(plate, studs, 0.002)
    fine = F.Grid(g.lo, g.lo + (np.array(g.shape) - 1) * g.step, 0.0017)
    q = fine.points()
    body = g.sample(body, q).reshape(fine.shape)
    bottom = g.sample(bottom, q).reshape(fine.shape)
    toe, back, stay, quarter = shoe_panels(fine.X, fine.Y - G, fine.Z)
    body = body - 0.0013 * np.maximum(np.maximum(toe, back), np.maximum(stay, quarter))
    v, tri = fine.mesh(F.smin(body, bottom, 0.0012))
    v, tri = cloth.largest_piece(v, tri)
    uv = np.stack([v[:, 1] - G, v[:, 2]], 1)
    into = lambda a: BIND_R[i].apply(a) + BIND_P[i]
    # Laces: bars from stay to stay over the tongue and a bow, as geometry for the finest level only.
    def over(x, z, lift):
        y = np.arange(0.03, G - 0.001, -0.0008)
        on = g.sample(upper, np.stack([np.full(len(y), x), y, np.full(len(y), z)], 1)) < 0
        return np.array([x, y[np.argmax(on)] + lift, z])
    strings = []
    for n, z in enumerate(np.linspace(0.030, 0.104, 7)):
        w = 0.0195 + 0.10 * max(z - 0.05, 0)
        for m in ((1, -1) if n < 6 else (1,)):
            z2 = z + (0.0123 if m > 0 and n < 6 else 0)
            pts = [over(m * a * w, z + (z2 - z) * (a + 1) / 2, h) for a, h in ((-1.12, 0.0006), (-0.8, 0.0024 + 0.0008 * m), (0, 0.0030 + 0.0010 * m), (0.8, 0.0024 + 0.0008 * m), (1.12, 0.0006))]
            strings.append(tube(pts, 0.0019, 4, 6, out=[[0, 1, 0]] * 5, flat=0.55))
    knot = over(0, 0.024, 0.004)
    for m in (1, -1):
        loop = [knot, knot + [m * 0.012, 0.006, 0.004], knot + [m * 0.026, 0.001, 0.012], knot + [m * 0.028, -0.006, 0.004], knot + [m * 0.014, 0.000, -0.002], knot + [0, 0.001, 0]]
        strings.append(tube(loop, 0.0015, 4, 12, out=[[0, 1, 0]] * 6))
        end = [knot, knot + [m * 0.010, 0.002, 0.012], knot + [m * 0.021, -0.008, 0.024], knot + [m * 0.026, -0.017, 0.030]]
        strings.append(tube(end, 0.0015, 4, 6, out=[[0, 1, 0]] * 4))
    lv, lt, _ = join(strings)
    p = Part(*both(into(v), tri), SHOE, np.concatenate([uv, uv]), (1500, 440, 130), 'foot', morph=0)
    a, t = both(into(lv), lt)
    luv = np.stack([lv[:, 1] - G + 2, lv[:, 2]], 1)
    p.extra = a, t, np.concatenate([luv, luv])
    # High cut on the heavy body: the collar moves up the shin and stays outside the sock.
    big = foot_field(g, _body['heavy'])

    def high(q):
        t = pads.ramp(q[:, 1], -0.034, 0.010) * (1 - pads.ramp(q[:, 2], 0.060, 0.100))
        out = q + np.stack([0 * t, 0.048 * t, -0.006 * t], 1)
        gap = g.sample(big, out)
        want = np.maximum(g.sample(d, q), 0.004)
        return out - g.gradient(big, out) * ((gap - want) * t)[:, None] - q
    turn = lambda m: BIND_R[i].apply(m)
    up = [turn(high(x)) for x in (v, lv)]
    p.own, p.extra_own = ([np.zeros((2 * len(m), 3)), np.concatenate([m, mirror(m)])] for m in up)
    return p


# --- helmet ---------------------------------------------------------------------------------------------------------
def dome(l):
    """The helmet of the middle (1) and the far (2) model: a net on its smooth skin with the opening for the face, and in the
    middle also the cushions. Thinned from its vents and walls it would have dents at the brow and a point on top."""
    M, K = ((26, 15), (16, 9))[l - 1]
    el, az = np.meshgrid(np.linspace(np.pi / 2, -np.pi / 2, K + 1), np.arange(M) * 2 * np.pi / M, indexing='ij')
    d, r = np.stack([np.cos(el) * np.sin(az), np.sin(el), np.cos(el) * np.cos(az)], -1).reshape(-1, 3), np.full(((K + 1) * M, 1), 0.13)
    for _ in range(30):
        r -= H.skin(*(H.C + d * r).T)[:, None]
    a, v = np.arange(K * M), H.C + d * r
    b = a // M * M + (a + 1) % M
    tri = np.concatenate([np.stack([a, a + M, b], 1), np.stack([b, a + M, b + M], 1)])
    tri = tri[np.linalg.norm(np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]), axis=1) > 1e-10]
    v, tri = cloth.compact(*cut(v, tri, -H.opening(v[:, 1], v[:, 2])))
    u = np.zeros(len(v))
    if l == 1:
        p = cached('shell')
        w, t = cloth.compact(*thin(p.v, p.tri[(p.uv[p.tri, 0] < -0.04).all(1)], 190))
        v, tri, u = np.concatenate([v, w]), np.concatenate([tri, t + len(v)]), np.concatenate([u, np.full(len(w), -0.05)])
    return v, tri, np.stack([u, np.abs(v[:, 0])], 1)


def shell():
    """uv: distance to the smooth outer skin (0 outside, negative within the wall, -0.05 = a cushion), distance from the middle."""
    g, s, o = H.shell_field()
    v, tri = cloth.largest_piece(*g.mesh(s))
    u = g.sample(o, v)
    gp, p, _ = H.pads_field()
    vp, tp = gp.mesh(p)
    v, tri, u = np.concatenate([v, vp]), np.concatenate([tri, tp + len(v)]), np.concatenate([u, np.full(len(vp), -0.05)])
    return Part(v, tri, SHELL, np.stack([u, np.abs(v[:, 0])], 1), (2900, 760, 230), 'rigid', morph=0)


def tube(points, radius, sides, segs, flat=1.0, out=None, caps=False):
    """A swept bar through points; 'flat' squashes the section along the outward direction (out: one per point, or away from the head)."""
    from scipy.interpolate import CubicSpline
    P = np.array(points, float)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    s = CubicSpline(t, P)
    # more cuts where the bar bends
    tt = np.linspace(0, t[-1], 400)
    k = np.cumsum(0.35 / segs * 0 + np.r_[0, np.linalg.norm(np.diff(s(tt, 1) / np.linalg.norm(s(tt, 1), axis=1, keepdims=True), axis=0), axis=1)] + 0.6 / 400)
    tt = np.interp(np.linspace(k[0], k[-1], segs + 1), k, tt)
    c, d = s(tt), s(tt, 1)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    o = c - np.array([0, 1.735, 0.03]) if out is None else CubicSpline(t, np.array(out, float))(tt)
    o = o - d * np.einsum('ij,ij->i', o, d)[:, None]
    o /= np.linalg.norm(o, axis=1, keepdims=True)
    b = np.cross(d, o)
    v, tri = [], []
    for k in range(segs + 1):
        for i in range(sides):
            a = 2 * np.pi * (i + 0.5) / sides
            v.append(c[k] + radius * (np.cos(a) * o[k] * flat + np.sin(a) * b[k]))
    for k in range(segs):
        for i in range(sides):
            j = (i + 1) % sides
            a, e = k * sides, (k + 1) * sides
            tri += [[a + i, a + j, e + i], [a + j, e + j, e + i]]
    if caps:
        for i in range(1, sides - 1):
            tri += [[0, i + 1, i], [segs * sides, segs * sides + i, segs * sides + i + 1]]
    return np.array(v), np.array(tri)


def join(list_):
    """Meshes in one, each (v, tri) or (v, tri, uv)."""
    v, t, w, o = [], [], [], 0
    for a, b, *c in list_:
        v.append(a); t.append(b + o); w.append(c[0] if c else np.zeros((len(a), 2))); o += len(a)
    return np.concatenate(v), np.concatenate(t), np.concatenate(w)


def tag(mesh, a, b=0.0):
    return mesh[0], mesh[1], np.tile([a, b], (len(mesh[0]), 1)).astype(float)


# Face masks. One mesh holds the wires of every cage; each wire knows which cages it belongs to and the shader hides the
# rest: 1 quarterback and kicker (two bars, open), 2 receiver and corner, 4 back, end and linebacker, 8 lineman.
# Half a wire, from the clip on the shell to the middle of the face: (x, y, z).
WIRES = [
    (15, [(0.1130, 1.7560, 0.0840), (0.1100, 1.7655, 0.1110), (0.0975, 1.7765, 0.1420), (0.0710, 1.7850, 0.1665), (0.0340, 1.7886, 0.1800), (0.0, 1.7893, 0.1835)]),      # brow
    (15, [(0.1115, 1.7480, 0.0840), (0.1110, 1.7380, 0.1100), (0.1010, 1.7240, 0.1465), (0.0720, 1.7135, 0.1800), (0.0330, 1.7092, 0.1965), (0.0, 1.7085, 0.2005)]),      # nose
    (12, [(0.1075, 1.7010, 0.0850), (0.1065, 1.6975, 0.1120), (0.0950, 1.6915, 0.1480), (0.0660, 1.6868, 0.1810), (0.0300, 1.6845, 0.1972), (0.0, 1.6840, 0.2010)]),      # lip
    (14, [(0.1060, 1.6935, 0.0850), (0.1020, 1.6815, 0.1150), (0.0880, 1.6695, 0.1500), (0.0600, 1.6610, 0.1800), (0.0280, 1.6568, 0.1935), (0.0, 1.6560, 0.1970)]),      # mouth
    (15, [(0.1040, 1.6860, 0.0850), (0.0965, 1.6630, 0.1130), (0.0800, 1.6420, 0.1420), (0.0530, 1.6280, 0.1660), (0.0250, 1.6212, 0.1785), (0.0, 1.6200, 0.1810)]),      # chin
]
# Wires that run up and down, on both sides unless x = 0.
UPRIGHT = [
    (15, [(0.0870, 1.7805, 0.1545), (0.0940, 1.7520, 0.1580), (0.0930, 1.7205, 0.1575), (0.0875, 1.6900, 0.1575), (0.0800, 1.6640, 0.1580), (0.0690, 1.6355, 0.1540)]),    # beside the eyes
    (14, [(0.0290, 1.7090, 0.1975), (0.0290, 1.6845, 0.1978), (0.0282, 1.6568, 0.1938), (0.0262, 1.6213, 0.1785)]),
    (8, [(0.0590, 1.7110, 0.1875), (0.0585, 1.6860, 0.1865), (0.0555, 1.6602, 0.1833), (0.0500, 1.6272, 0.1680)]),
    (1, [(0.0, 1.7085, 0.2005), (0.0, 1.6830, 0.2015), (0.0, 1.6560, 0.1965), (0.0, 1.6200, 0.1810)]),
    (8, [(0.0, 1.7893, 0.1835), (0.0, 1.7640, 0.1950), (0.0, 1.7350, 0.2000), (0.0, 1.7085, 0.2005)]),
]


def screw(z, y, l, lift):
    """A clip on the shell: a rounded block with a groove for the wires, and the head of its screw."""
    p, n = H.side_point(z, y)
    n = n * [1, 0.25, 1]
    n /= np.linalg.norm(n)
    t = np.array([0, 1.0, 0]) - n * n[1]
    t /= np.linalg.norm(t)
    f = np.cross(t, n)
    M = np.stack([f, t, n])                    # along the head, up, out
    if l == 2:
        return []
    k = np.array([[a, b] for a, b in ((1, .55), (.55, 1), (-.55, 1), (-1, .55), (-1, -.55), (-.55, -1), (.55, -1), (1, -.55))]) if l == 0 else np.array([[1, 1], [-1, 1], [-1, -1], [1, -1]], float)
    m = len(k)
    rings = [np.c_[k * [0.0145, 0.0125], np.full(m, -0.002)], np.c_[k * [0.0145, 0.0125], np.full(m, lift * 0.72)], np.c_[k * [0.0118, 0.0100], np.full(m, lift)]]
    v = np.concatenate(rings) @ M + p
    tri = [[a, b, c] for r in range(2) for i in range(m) for a, b, c in ((r * m + i, r * m + (i + 1) % m, (r + 1) * m + i), (r * m + (i + 1) % m, (r + 1) * m + (i + 1) % m, (r + 1) * m + i))]
    tri += [[2 * m, 2 * m + i, 2 * m + i + 1] for i in range(1, m - 1)]
    out = [tag((v, np.array(tri)), 0.15, 0.1)]
    if l == 0:                                 # uv of the screw head: 0.2 and more = steel, how far round
        a = 2 * np.pi * np.arange(8) / 8
        c = np.c_[np.cos(a), np.sin(a)]
        w = np.concatenate([np.c_[c * 0.0066, np.full(8, lift - 0.001)], np.c_[c * 0.0056, np.full(8, lift + 0.0016)], [[0, 0, lift + 0.0022]]]) @ M + p
        q = [[i, (i + 1) % 8, 8 + i] for i in range(8)] + [[(i + 1) % 8, 8 + (i + 1) % 8, 8 + i] for i in range(8)] + [[8 + i, 8 + (i + 1) % 8, 16] for i in range(8)]
        out.append(tag((w, np.array(q)), 0.15, 0.2))
    return out


def mask_level(l):
    sides, seg, vs, r = ((5, 15, 7, 0.0034), (3, 9, 3, 0.0039), (3, 5, 2, 0.0050))[l]
    out = []
    for bits, half in WIRES:
        if l == 2 and bits == 12:
            continue
        out.append(tag(tube(half + [(-x, y, z) for x, y, z in half[-2::-1]], r, sides, seg), bits * 0.01))
    for bits, p in UPRIGHT:
        if l == 2 and bits != 15:
            continue
        for m in (1, -1) if p[0][0] else (1,):
            out.append(tag(tube([(m * x, y, z) for x, y, z in p], r, sides, vs + 2 if bits == 15 and l < 2 else vs), bits * 0.01))
    for z, y in H.SCREWS:
        for v, t, uv in screw(z - 0.012, y, l, 0.0085):
            out += [(v, t, uv), (mirror(v), t[:, ::-1], uv)]
    for m in (1, -1):                          # two loops hold the brow wire under the bumper
        if l < 2:
            out.append(tag(tube([(m * 0.036, 1.7985, 0.1630), (m * 0.036, 1.7955, 0.1765), (m * 0.036, 1.7885, 0.1842), (m * 0.036, 1.7830, 0.1775), (m * 0.036, 1.7850, 0.1620)], 0.0066, (5, 3)[l], (6, 4)[l], flat=0.38), 0.15, 0.1))
    return join(out)


def mask():
    """uv: 0.01 * the cages a wire belongs to; 0 wire, 0.1 plastic clip, 0.2 steel."""
    lv = [mask_level(l) for l in range(3)]
    return Part(lv[0][0], lv[0][1], MASK, lv[0][2], None, 'rigid', levels=lv, morph=0)


def strap():
    """Chin cup, the four straps that hold it and their buckles. uv: 0 webbing, 0.1 cup, 0.2 plastic, 0.3 steel; across the webbing."""
    from scipy.interpolate import PchipInterpolator
    g = F.Grid((-0.064, 1.612, 0.030), (0.064, 1.710, 0.176), 0.0022)
    k = (gw('head', 'neck') > 0.5)[BTRI].all(1)
    v0, t0 = cloth.compact(BODY, BTRI[k])
    s = F.blur(F.close(F.mesh_sdf(g, v0, t0), 0.014, g.step), 0.0050, g.step)
    P = np.stack([np.abs(g.X), g.Y, g.Z], -1)
    rim = 1.6835 - 0.0060 * np.exp(-(g.X / 0.016) ** 2) - 0.10 * np.maximum(P[..., 0] - 0.030, 0)
    zone = F.smax(F.ellipsoid(P, (0, 1.6560, 0.1240), (0.0480, 0.0400, 0.0500)), g.Y - rim, 0.006)
    edge = 0.0016 * np.exp(-(zone / 0.0035) ** 2)          # a rolled rim
    cup = F.smax(F.smax(s - 0.0085 - edge, -(s - 0.0010), 0.0030), zone, 0.0035)
    v, tri = cloth.largest_piece(*g.mesh(cup))
    lv = []
    for l in range(3):
        parts = [tag(thin(v, tri, (420, 96, 0)[l]), 0.1)] if l < 2 else []
        for path in STRAPS if l < 2 else []:
            pts, n = [], []
            for q in path:
                if len(q) == 3 and q[2] > 0.02:    # in front of the shell: a point in space
                    pts.append(np.array(q)); n.append(np.array([q[0], 0, 0.55 * (q[2] - 0.05)]))
                else:
                    p, m = H.side_point(q[0], q[1], q[2])
                    pts.append(p); n.append(m)
            t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            tt = np.linspace(0, t[-1], (19, 7)[l])
            pts = PchipInterpolator(t, np.array(pts))(tt)
            n = PchipInterpolator(t, np.array([q / np.linalg.norm(q) for q in n]))(tt)
            w = tube(pts, 0.0135, 4, (10, 5)[l], flat=0.13, out=n, caps=True)
            across = np.tile([0.5, -0.5, -0.5, 0.5], len(w[0]) // 4)
            uv = np.stack([0 * across, across], 1)
            parts += [(w[0], w[1], uv), (mirror(w[0]), w[1][:, ::-1], uv)]
            if l == 0:                         # the buckle: a small plate with a press stud
                p, m = H.side_point(path[-1][0], path[-1][1], 0.0050)
                a = 2 * np.pi * (np.arange(8) + 0.5) / 8
                t = np.cross(m, [0, 1.0, 0]); t /= np.linalg.norm(t)
                b = np.cross(t, m)
                for r, h, kind in ((0.0100, 0.0, 0.2), (0.0050, 0.0022, 0.3)):
                    ring = lambda q, o: p + m * o + q * (np.cos(a)[:, None] * t + np.sin(a)[:, None] * b)
                    c = np.concatenate([ring(r, h - 0.0045), ring(r * 0.93, h), [p + m * (h + 0.0004)]])
                    q = np.array([[i, (i + 1) % 8, 8 + i] for i in range(8)] + [[(i + 1) % 8, 8 + (i + 1) % 8, 8 + i] for i in range(8)] + [[8 + i, 8 + (i + 1) % 8, 16] for i in range(8)])
                    if np.dot(np.cross(c[q[0][1]] - c[q[0][0]], c[q[0][2]] - c[q[0][0]]), c[0] - p - m * np.dot(c[0] - p, m)) < 0:
                        q = q[:, ::-1]
                    parts += [tag((c, q), kind), tag((mirror(c), q[:, ::-1]), kind)]
        lv.append(join(parts) if parts else (np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 2))))
    return Part(lv[0][0], lv[0][1], STRAP, lv[0][2], None, 'rigid', levels=lv, morph=0)


# The straps from the cup over the jaw flap to their studs: points in space (x, y, z) in front of the shell, then (z, y, height over the skin).
STRAPS = [
    [(0.0330, 1.6700, 0.1420), (0.0480, 1.6740, 0.1310), (0.0650, 1.6800, 0.1190), (0.0830, 1.6885, 0.1070), (0.0880, 1.7050, 0.0060), (0.0680, 1.7300, 0.0052), (0.0420, 1.7600, 0.0048), (H.SNAPS[0][0], H.SNAPS[0][1], 0.0048)],
    [(0.0350, 1.6500, 0.1330), (0.0500, 1.6495, 0.1220), (0.0660, 1.6510, 0.1120), (0.0830, 1.6560, 0.1000), (0.0820, 1.6660, 0.0056), (0.0550, 1.6800, 0.0050), (0.0200, 1.6980, 0.0048), (H.SNAPS[1][0], H.SNAPS[1][1], 0.0048)],
]


def visor():
    """A curved shield behind the brow wire, over the eyes."""
    from scipy.interpolate import CubicSpline
    lv = []
    top, low = np.array(WIRES[0][1]), np.array(WIRES[1][1])
    for nx, ny in ((16, 4), (6, 2), (4, 1)):
        v, tri = [], []
        for j in range(ny + 1):
            t = j / ny
            half = (low * (1 - t) + top * t)[1:] * [0.965, 1, 1] - [0, 0.002 * (1 - 2 * t), 0.0065 - 0.0050 * 4 * t * (1 - t)]
            pts = np.concatenate([half, (half * [-1, 1, 1])[-2::-1]])
            s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
            v += list(CubicSpline(s, pts)(np.linspace(0, s[-1], nx + 1)))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                b = a + nx + 1
                tri += [[a, b, a + 1], [a + 1, b, b + 1]]
        v = np.array(v)
        lv.append((v, np.array(tri), np.stack([v[:, 0], v[:, 1] - 1.75], 1)))
    return Part(lv[0][0], lv[0][1], VISOR, lv[0][2], None, 'rigid', levels=lv, morph=0)


# --- officials and coaches ------------------------------------------------------------------------------------------
def crumple(v, tri, size):
    """Cloth is never flat; besides, thinning turns a perfectly smooth tube into long slivers."""
    A, bump = cloth.neighbours(tri, len(v)), np.random.default_rng(1).normal(size=len(v))
    for _ in range(30):
        bump = 0.5 * bump + 0.5 * (A @ bump)
    return v + F.vertex_normals(v, tri) * (bump / bump.std() * size)[:, None]


def shirt():
    """A polo: it hangs from the shoulders and the belly, not on every muscle, with a turned-down collar and sleeves to the elbow."""
    g = pads.torso_grid(0.006)
    d = pads.body_sdf(g, BODY, QUADS)
    # wide bridges over chest and belly, narrow ones at the neck: the cloth must not climb up to the ears
    neck = pads.ramp(np.hypot(g.X, g.Z), 0.17, 0.11) * pads.ramp(g.Y, 1.48, 1.54)
    s = F.blur(F.close(d, 0.055, g.step), 0.016, g.step)
    s = s + (F.blur(F.close(d, 0.018, g.step), 0.008, g.step) - s) * neck
    p = np.stack([np.abs(g.X), g.Y, g.Z], -1)
    sl = F.capsule(p, pads.SHO, pads.SHO + pads.ARM * 0.34, 0.066, 0.079)
    out = s - 0.009 + 0.001 * neck - 0.016 * pads.ramp(g.Y, 1.34, 1.14) * pads.ramp(g.Y, 1.045, 1.09)
    out = F.smin(out, np.where(np.abs(g.X) > 0.16, sl, 1.0), 0.03)
    v, tri = g.mesh(out)

    # the collar is sewn on where these lines meet the neck: level at the throat, climbing at the sides, or it would lie on the shoulders. a: 0 in front
    low, climb = 1.546, lambda a: np.interp(a, [0.40, 1.57, 2.30, 2.80, 3.14], [0, 0.75, 0.90, 1.08, 1.15])
    x = np.abs(v[:, 0])
    al = pads_along(v)
    f = v[:, 1] - 1.000
    f = np.where((x > 0.2) & (v[:, 1] < 1.62) & ((x - pads.SHO[0]) * pads.ARM[1] - (v[:, 1] - pads.SHO[1]) * pads.ARM[0] < 0.120), np.minimum(f, 0.226 - al), f)
    top = np.minimum(low + 0.004 + climb(np.arctan2(x, v[:, 2])) * np.hypot(x, v[:, 2]) - v[:, 1], np.where(v[:, 2] > 0, (1.512 + 2.0 * x - v[:, 1]) * 0.45, 1.0))
    v, tri = cut(v, tri, np.where((x < 0.15) & (v[:, 1] > 1.46), np.minimum(f, top), f))
    v, tri = cloth.largest_piece(v, tri)
    n = F.vertex_normals(v, tri)
    fold = np.sin((v[:, 1] * 0.9 + np.abs(v[:, 0]) * 0.8) * 90 + v[:, 2] * 25) * 0.0026 * pads.ramp(v[:, 1], 1.30, 1.12)
    v = crumple(v + n * fold[:, None], tri, 0.0012)
    v = tuck(v, waist(v) + 0.004)
    p = Part(v, tri, SHIRT, np.stack([pads_along(v), np.full(len(v), 0.05)], 1), (2000, 740, 330), 'shirt', hem=0.012, edge=edge_shirt)
    # the collar: up along the neck and turned down over the shirt, open in front, its points lying on the chest
    a = np.radians(np.linspace(11, 349, 41))
    b = np.minimum(a, 2 * np.pi - a)
    ray = np.stack([np.sin(a), climb(b), np.cos(a)], 1)
    foot = [0, low, 0] + ray * 0.045
    for _ in range(60):
        foot += ray * np.clip(0.003 - g.sample(d, foot), 0, 0.004)[:, None]
    even = lambda q: np.concatenate([q[:1], q[1:-1] * 0.5 + q[:-2] * 0.25 + q[2:] * 0.25, q[-1:]])
    for _ in range(4):
        foot = even(foot)
    out_ = g.gradient(d, foot) * [1, 0.35, 1]
    out_ /= np.linalg.norm(out_, axis=1, keepdims=True)
    up = np.array([0, 1.0, 0]) - out_ * out_[:, 1:2]
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    point = pads.ramp(b, 0.62, 0.20)
    rows = []
    for high, off, lies in ((-0.012, -0.002, 0), (0.012, 0.001, 0), (0.027, 0.002, 0), (0.032, 0.006, 0), (0.026, 0.011, 1), (0.004, 0.015, 1), (-0.016, 0.017, 1)):
        q = foot + up * (high - 0.022 * point * (high < 0) * lies)[:, None] + out_ * off + np.outer(np.sign(np.sin(a)) * 0.010 * point * (high < 0) * lies, [1, 0, 0])
        for _ in range(12):
            if lies:
                m = 0.0050 - g.sample(out, q)
                q = q + g.gradient(out, q) * np.clip(m, 0, 0.004)[:, None]
        rows.append(even(even(q)))
    m, w = len(a), np.concatenate(rows)
    t = np.array([q for k in range(len(rows) - 1) for i in range(m - 1) for q in ([k * m + i, k * m + i + 1, (k + 1) * m + i], [k * m + i + 1, (k + 1) * m + i + 1, (k + 1) * m + i])])
    p.collar = w, t[:, ::-1], np.tile([-0.2, 0.010], (len(w), 1))
    return p


def slacks():
    """Straight trousers with a break over the shoe."""
    g, d = _legs()
    P = np.stack([np.abs(g.X), g.Y, g.Z], -1)
    T, K, A = (BIND_P[B[n]] for n in ('thighL', 'shinL', 'footL'))
    s = F.blur(F.close(d, 0.030, g.step), 0.012, g.step) - 0.007
    leg = F.smin(F.capsule(P, T + (K - T) * 0.30, K + [0, 0, -0.012], 0.096, 0.086), F.capsule(P, K + [0, 0, -0.012], A + (K - A) * 0.02 + [0, 0, 0.004], 0.086, 0.080), 0.03)
    out = F.smin(s, leg, 0.035)
    out = np.where(g.Y < 0.775, F.smax(out, 0.004 - np.abs(g.X), 0.004), out)
    v, tri = g.mesh(out)
    a = np.where(v[:, 0] > 0, shin_along(v), shin_along(v, 'R'))
    v, tri = cut(v, tri, np.minimum(np.where(v[:, 1] < 0.7, np.minimum(0.462 - a, v[:, 1] - 0.070 - 0.35 * np.maximum(v[:, 2], 0)), 1), waist(v) + 0.012 - v[:, 1]))
    v, tri = cloth.largest_piece(v, tri)
    n = F.vertex_normals(v, tri)
    a = np.where(v[:, 0] > 0, shin_along(v), shin_along(v, 'R'))
    p = np.abs(v[:, 0])
    f = np.sin(a * 85 + v[:, 2] * 30) * 0.0050 * np.exp(-((a - 0.41) / 0.05) ** 2) + np.sin(a * 80 + p * 40) * 0.0030 * np.exp(-(a / 0.07) ** 2)
    v = crumple(v + n * f[:, None], tri, 0.0014)
    u, seam = leg_coord(v)
    return Part(v, tri, SLACKS, np.stack([u, seam], 1), (1700, 700, 260), 'legs', hem=0.012, edge=edge_legs)


def cap():
    """A fitted ball cap with a curved bill."""
    g = F.Grid((-0.108, 1.755, -0.118), (0.108, 1.925, 0.270), 0.0024)
    k = (gw('head') > 0.5)[BTRI].all(1)
    v0, t0 = cloth.compact(BODY, BTRI[k])
    d = F.mesh_sdf(g, v0, t0)
    s = F.blur(F.close(d, 0.02, g.step), 0.006, g.step)
    line = 1.800 - 0.10 * (g.Z - 0.12)
    crown = F.smax(F.smax(s - 0.0085 - 0.007 * pads.ramp(g.Z, 0.02, 0.10) * pads.ramp(g.Y, 1.82, 1.86), -(s - 0.003), 0.002), line - g.Y, 0.003)
    z0 = 0.095
    r = (np.abs(g.X / 0.081) ** 2.3 + np.abs((g.Z - z0) / 0.113) ** 2.3) ** (1 / 2.3)
    y = 1.8095 - 4.6 * g.X ** 2 - 0.12 * (g.Z - 0.11)
    bill = F.smax((r - 1) * 0.085, np.abs(g.Y - y) - 0.0022, 0.002)
    bill = F.smax(bill, -(s - 0.004), 0.002)
    out = F.smin(crown, bill, 0.003)
    v, tri = g.mesh(out)
    v, tri = cloth.largest_piece(v, tri)
    return Part(v, tri, CAP, np.stack([v[:, 1] - 1.80, v[:, 2]], 1), (1300, 380, 110), 'rigid', morph=0)


# --- hair -----------------------------------------------------------------------------------------------------------
def hairline(a):
    """Height of the edge of the hair at the angle a from the nose (0..pi)."""
    return np.interp(a, [0, 0.40, 0.62, 0.72, 0.95, 1.12, 1.20, 1.34, 1.42, 1.55, 1.90, 2.10, 2.40, np.pi], [1.8350, 1.8365, 1.8380, 1.8260, 1.8120, 1.8000, 1.7760, 1.7560, 1.7540, 1.7950, 1.7900, 1.7300, 1.6880, 1.6740])


LAYERS = 9


def hair():
    """The scalp in layers, outermost first; the shader keeps a hair here and there in each. uv: 0..1 from the skin to the tips,
    number of the vertex as in head(), counted on behind it."""
    a = np.abs(np.arctan2(BODY[:, 0], BODY[:, 2] - 0.020))
    v, tri = cut(BODY, BTRI, np.where(BODY[:, 1] > 1.60, BODY[:, 1] - hairline(a) + 0.006, -1))
    v, tri = cloth.largest_piece(v, tri)
    v, tri = cloth.compact(*thin(v, tri, 520))
    first = 2 + sum(len(l[0]) for l in cached('head').levels)
    lv = [(v, tri, np.stack([np.full(len(v), k / LAYERS), (first + np.arange(len(v))) / 10000], 1)) for k in range(LAYERS, 0, -1)]
    lv = join(lv)
    return Part(lv[0], lv[1], HAIR, lv[2], None, 'head', levels=[lv])


def _out(p, mesh, gap, hug=0.0):
    """Pushes points out of a closed surface until they are gap away from it, and draws those that stand off back to it by up to hug."""
    v, n, tree = mesh
    d, i = tree.query(p, k=6)
    w = np.exp(-(d / 0.010) ** 2) + 1e-9
    w /= w.sum(1, keepdims=True)
    h = np.einsum('ij,ij->i', w, np.einsum('ijk,ijk->ij', p[:, None] - v[i], n[i]))
    m = np.einsum('ij,ijk->ik', w, n[i])
    m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    return p + m * np.where(np.abs(h) < 0.05, np.maximum(gap - h, -hug), 0)[:, None]


def locks():
    """Dreadlocks. Those of the nape fall out of the helmet onto the shoulders, those of the crown are for bare heads.
    uv: 0..1 from root to tip, number of the lock / 100, crown: + 1."""
    solid = []
    for m in (cached('jersey'), None):
        v, tri = (BODY, BTRI) if m is None else (m.v, m.tri)
        solid.append((v, F.vertex_normals(v, tri), cKDTree(v)))
    rng = np.random.default_rng(12)
    skin = (BODY[:, 1] > 1.66) & (np.abs(BODY[:, 0]) < 0.082)
    tree, S = cKDTree(BODY[skin]), BODY[skin]
    out = [[], []]
    for crown, count in ((0, 64), (1, 84)):
        for k in range(count):
            side = 1 if k % 2 else -1
            if crown:                             # rooted all over the scalp, combed back from the brow and lying on it
                a, up = side * np.pi * ((k // 2 * 0.618) % 1.0), ((k // 2 + 0.5) / (count // 2)) ** 0.75
                y = (low := hairline(np.abs(a)) + 0.008) + (1.8755 - low) * up
            else:
                a, y = side * (1.95 + 1.18 * ((k // 2 + 0.5) / (count // 2)) + rng.normal(0, 0.03)), rng.uniform(1.700, 1.735)
            d = np.array([np.sin(a), 0, np.cos(a)])
            flat = np.sqrt(max(1 - ((y - 1.775) / 0.106) ** 2, 0.02)) if crown else 1 - 0.6 * (y > 1.84)
            p = S[tree.query([0.09 * d[0] * flat, y, 0.02 + 0.11 * d[2] * flat])[1]].copy()
            front = np.interp(p[2], [-0.03, 0.07], [0, 1]) if crown else 0
            size, steps = (rng.uniform(0.17, 0.24) + 0.10 * front if crown else rng.uniform(0.10, 0.19) + 0.03 * (np.abs(a) > 2.6)), 14 + 6 * crown
            sway, wave = np.array([0.12 * d[0], 0, -0.55]), rng.uniform(0, 6.28, 2)
            comb = np.array([side * rng.uniform(-0.10, 0.50), 0.0, -1.0]) * (0.35 + front)
            path, go = [p], (comb if crown else d * 0.5 + [0, -1, 0]) + rng.normal(0, 0.12, 3)
            for _ in range(steps):
                lies = np.interp(path[-1][1], [1.765, 1.80], [0, 1]) if crown else 0
                go = go * 0.70 + np.array([0.10 * np.sin(wave[0] + 0.9 * _), -0.55, 0.06 * np.sin(wave[1] + 0.8 * _)]) + sway * 0.25 * (1 - lies) + comb * 0.6 * lies * np.interp(path[-1][2], [-0.07, 0.0], [0, 1]) + rng.normal(0, 0.05, 3)
                go /= np.linalg.norm(go)
                q = (path[-1] + go * size / steps)[None]
                rest = 0.0040 + 0.0045 * (k // 2 % 3) if crown else 0.0070 + 0.0050 * (k % 3)
                for _ in range(2):
                    q = _out(_out(q, solid[1], rest, 0.010 * lies), solid[0], 0.0085 + 0.0060 * (k % 3))
                go = q[0] - path[-1]
                go /= np.linalg.norm(go)
                path.append(q[0])
            path = np.array(path)
            r = rng.uniform(0.0056, 0.0076) if crown else rng.uniform(0.0046, 0.0066)
            for l, (sides, segs, wide) in enumerate(((4, 6, 1.0), (3, 3, 1.7))):
                if l and (crown or k % 2 != (k // 2) % 2):
                    continue
                v, tri = tube(path, 1.0, sides, segs, out=path - [0, 1.75, 0.02] + 1e-4)
                along = np.repeat(np.linspace(0, 1, segs + 1), sides)
                c = v.reshape(segs + 1, sides, 3).mean(1).repeat(sides, 0)
                v = c + (v - c) * (r * wide * np.interp(along, [0, 0.15, 0.85, 1], [0.8, 1, 0.9, 0.45]))[:, None]
                n = len(v)
                tip = np.array([[n - sides + i, n - sides + (i + 1) % sides, n - sides + (i + 2) % sides] for i in range(0, sides - 2)]) if sides < 4 else np.array([[n - 4, n - 3, n - 2], [n - 4, n - 2, n - 1]])
                out[l].append((v, np.concatenate([tri, tip]), np.stack([along, np.full(n, crown + k / 100)], 1)))
    lv = [join(o) for o in out]
    return Part(lv[0][0], lv[0][1], LOCKS, lv[0][2], None, 'locks', levels=lv, morph=0)


def headset():
    """What coaches talk into: a band over the cap, one cup on the left ear, a pad on the right temple, a boom to the mouth. uv: 0 band, 0.1 cup, 0.2 foam."""
    from scipy.spatial import cKDTree
    c = cached('cap')
    solid = (c.v, F.vertex_normals(c.v, c.tri), cKDTree(c.v))
    a = np.radians(np.linspace(8, 172, 13))
    band = _out(np.stack([0.095 * np.cos(a), 1.775 + 0.098 * np.sin(a), np.full(13, -0.008)], 1), solid, 0.0055)
    band[0], band[-1] = [0.0960, 1.785, -0.004], [-0.0900, 1.795, -0.004]
    level = []
    for sides, segs, n in ((6, 22, 16), (4, 10, 8)):
        out = [tag(tube(band, 0.0042, sides, segs, 1.9, out=np.tile([0, 0, 1.0], (13, 1))), 0.0)]
        for x, r, w in ((0.0875, 0.0300, 0.017), (-0.0860, 0.0150, 0.008)):
            s = 1 if x > 0 else -1
            ring = np.linspace(0, 2 * np.pi, n, endpoint=False)
            v = [np.stack([np.full(n, x + s * h * w), 1.7640 + (0 if s > 0 else 0.028) + r * k * np.sin(ring), 0.002 + r * k * np.cos(ring)], 1) for h, k in ((-0.35, 0.86), (0.35, 1.0), (0.80, 0.95), (1.0, 0.70))] + [np.array([[x + s * w, 1.7640 + (0 if s > 0 else 0.028), 0.002]])]
            tri = [q for j in range(3) for i in range(n) for q in ([j * n + i, (j + 1) * n + i, j * n + (i + 1) % n], [j * n + (i + 1) % n, (j + 1) * n + i, (j + 1) * n + (i + 1) % n])] + [[3 * n + i, 4 * n, 3 * n + (i + 1) % n] for i in range(n)]
            tri = np.array(tri)
            out.append(tag((np.concatenate(v), tri if s < 0 else tri[:, ::-1]), 0.1))
        boom = [(0.1015, 1.758, 0.012), (0.1030, 1.735, 0.050), (0.0830, 1.708, 0.096), (0.0480, 1.694, 0.1310)]
        out.append(tag(tube(boom, 0.0017, 4 if sides > 4 else 3, 10 if sides > 4 else 5), 0.0))
        out.append(tag(tube([(0.0560, 1.6965, 0.1255), (0.0470, 1.6935, 0.1325), (0.0370, 1.6905, 0.1385)], 0.0065, 6 if sides > 4 else 4, 4 if sides > 4 else 2, caps=True), 0.2))
        level.append(join(out))
    level.append((np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 2))))
    return Part(level[0][0], level[0][1], HEADSET, level[0][2], None, 'rigid', levels=level, morph=0)


# --- thinning -------------------------------------------------------------------------------------------------------
def thin(v, tri, count, keep=None):
    """Quadric edge collapse down to about count triangles, symmetric left to right. keep: 0..1 per vertex, more stays where it is 1."""
    import bpy
    if len(tri) <= count:
        return np.array(v), np.array(tri)
    me = bpy.data.meshes.new('t')
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', np.asarray(v, np.float32).ravel())
    me.loops.add(len(tri) * 3)
    me.polygons.add(len(tri))
    me.loops.foreach_set('vertex_index', np.asarray(tri, np.int32).ravel())
    me.polygons.foreach_set('loop_start', np.arange(len(tri), dtype=np.int32) * 3)
    me.update(calc_edges=True)
    ob = bpy.data.objects.new('t', me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = count / len(tri)
    m.use_symmetry = True
    if keep is not None:
        g = ob.vertex_groups.new(name='keep')
        for q in range(11):
            g.add(np.flatnonzero(np.round(keep * 10) == q).tolist(), q * 0.09, 'REPLACE')
        m.vertex_group, m.invert_vertex_group, m.vertex_group_factor = 'keep', True, 0.03
    m.symmetry_axis = 'X'
    m.use_collapse_triangulate = True
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    r = ev.to_mesh()
    r.calc_loop_triangles()
    vo = np.empty(len(r.vertices) * 3, np.float32)
    r.vertices.foreach_get('co', vo)
    to = np.empty(len(r.loop_triangles) * 3, np.int32)
    r.loop_triangles.foreach_get('vertices', to)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return vo.reshape(-1, 3).astype(float), to.reshape(-1, 3).astype(np.int64)


PLAYER = ['head', 'arms', 'eyes', 'jersey', 'pants', 'belt', 'towel', 'socks', 'shoes', 'shell', 'mask', 'strap', 'visor']
STAFF = ['head', 'arms', 'eyes', 'shirt', 'slacks', 'belt', 'shoes', 'cap', 'headset']


def cached(name):
    """Detailed parts take a while; keep each until its source changes."""
    import hashlib
    import inspect
    import pickle
    src = inspect.getsource(globals()[name]) + ''.join(inspect.getsource(o) for o in (_legs, _hips, waist, draped, tuck, bags, over_belt, tube, screw, mask_level, thin, foot_field, shoe_panels, crumple) + ((ripped,) if name == 'arms' else (pants,) if name == 'towel' else (hairline, _out, cap, head) if name in ('hair', 'locks', 'headset') else ())) + repr((WIRES, UPRIGHT, STRAPS))
    files = [os.path.join(WORK, f) for f in ('body.npz', 'jersey_sim.npz', 'pants_sim.npz')] + [H.__file__ if name in ('shell', 'mask', 'strap', 'visor') else pads.__file__]
    key = hashlib.md5((src + ''.join(str(os.path.getmtime(f)) for f in files)).encode()).hexdigest()[:12]
    path = os.path.join(WORK, f'part_{name}_{key}.pkl')
    if os.path.exists(path):
        return pickle.load(open(path, 'rb'))
    part = globals()[name]()
    pickle.dump(part, open(path, 'wb'))
    return part


def build(names):
    import time
    out = {}
    for n in names:
        t = time.time()
        out[n] = cached(n)
        print(f'{n:8s} {len(out[n].v):7d} verts {len(out[n].tri):7d} tris {time.time() - t:5.1f} s', flush=True)
    return out
