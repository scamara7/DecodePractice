"""Writes assets/models/athlete.bin: players and staff, three levels of detail each, bound and ready to draw.

    python tools/model/body.py && python tools/model/jersey.py && python tools/model/export.py

File: uint32 length of the JSON header, header, then 4-byte aligned arrays it points to. See src/render/athlete-mesh.js.
"""
import json
import os
import struct
import sys
import numpy as np
from scipy.spatial import cKDTree
import bpy
import cloth
import field as F
import helmet
import jersey as J
import parts as PT
import rig
import squat
import weights as wt
from body import WORK
from pads import ramp
from rig import B, BIND_P
from weights import I, NA

OUT = os.path.join(rig.ROOT, 'assets/models/athlete.bin')
# Big screens load a second file with finer cloth and shoes; everything else of a man stays as it is in the first.
FINE_OUT, FINE = os.path.join(rig.ROOT, 'assets/models/athlete-fine.bin'), dict(jersey=8200, pants=6400, belt=0, towel=0, socks=2000, shoes=7600)
CENTRE, REACH, MORPH = (0.0, 0.95, 0.0), 1.0, 0.12


def fan(v, tri, inset, depth, edge):
    """Turn the open edges in: a rolled edge and a band of inside cloth, so nobody looks through a sleeve. edge: see Part."""
    n = F.vertex_normals(v, tri)
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    key = np.sort(e, 1)
    u, inv, c = np.unique(key[:, 0] * len(v) + key[:, 1], return_inverse=True, return_counts=True)
    kind = edge(v)
    open_ = (c[inv] == 1) & (kind[e] > 0).all(1)
    b = e[open_]
    ids = np.unique(b)
    # inward direction along the cloth: away from the edge, averaged over the triangles that own it
    opp = np.zeros_like(v)
    own = np.concatenate([tri[:, 2], tri[:, 0], tri[:, 1]])[open_]
    for k in (0, 1):
        np.add.at(opp, b[:, k], v[own] - v[b[:, k]])
    opp -= n * np.einsum('ij,ij->i', opp, n)[:, None]
    opp /= np.maximum(np.linalg.norm(opp, axis=1, keepdims=True), 1e-9)
    # keep the direction smooth round the edge
    m = np.full(len(v), -1)
    m[ids] = np.arange(len(ids))
    for _ in range(4):
        s = opp.copy()
        np.add.at(s, b[:, 0], opp[b[:, 1]]); np.add.at(s, b[:, 1], opp[b[:, 0]])
        opp = s / np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    hang = kind == 2      # the bag of a jersey: its end looks down, so the band goes up behind it and the edge toward the man
    n, opp = np.where(hang[:, None], v * [1, 0, 1] / np.linalg.norm(v[:, [0, 2]], axis=1, keepdims=True), n), np.where(hang[:, None], [0, 1, 0], opp)
    r1 = v[ids] - n[ids] * inset
    r2 = v[ids] - n[ids] * inset * 1.8 + opp[ids] * depth
    n0 = len(v)
    a, d = m[b[:, 0]], m[b[:, 1]]
    k = len(ids)
    new = []
    for x0, x1, y0, y1 in ((b[:, 0], b[:, 1], n0 + a, n0 + d), (n0 + a, n0 + d, n0 + k + a, n0 + k + d)):
        new += [np.stack([x1, x0, y0], 1), np.stack([x1, y0, y1], 1)]
    return np.concatenate([v, r1, r2]), np.concatenate([tri] + new), np.concatenate([np.arange(n0), ids, ids]), np.r_[np.zeros(n0), np.full(k, 0.4), np.ones(k)]


class Binder:
    def __init__(self):
        self.src = wt.Source()
        b = np.load(os.path.join(WORK, 'body.npz'))
        self.body = b['athletic']
        adj = wt.adjacency(b['faces'], len(self.body))
        self.d = []
        for k in ('lean', 'heavy'):
            d = b[k] - b['athletic']
            for _ in range(8):
                d = 0.5 * d + 0.5 * (adj @ d)
            self.d.append(d)
        self.tree = cKDTree(self.body)

    def under(self, v, what):
        """what(trousers, points) of the trousers beneath v, averaged over the nearest points."""
        p = self.trousers
        d, i = p.tree.query(v, k=8)
        w = np.exp(-((d - d[:, :1]) / 0.008) ** 2)
        x = what(p, i)
        return np.einsum('ij,ijk->ik', w / w.sum(1, keepdims=True), x)

    def weights(self, part, v, tri):
        n = len(v)
        W = np.zeros((n, NA))
        if part.bind == 'rigid':
            W[:, I['head']] = 1
            return W
        if part.bind == 'locks':          # the roots turn with the head, the tips lie on the shoulders
            t = 0.72 * ramp(1.70 - v[:, 1], 0, 0.18)
            W[:, I['head']], W[:, I['chest']] = 1 - t, t
            return W
        if part.bind == 'towel':          # it goes with the cloth it lies on; what is the thigh's there is its own bone's, which starts as the thigh and may swing off it
            W = self.under(v, lambda p, i: p.W[i])
            for a in ('thigh', 'hip'):
                W[:, I[a + 'L']] += W[:, I[a + 'R']]; W[:, I[a + 'R']] = 0
            W[:, I['towel']], W[:, I['thighL']] = W[:, I['thighL']], 0
            return W / W.sum(1, keepdims=True)
        if part.bind == 'foot':
            for s, m in (('L', 1), ('R', -1)):
                k = v[:, 0] * m > 0
                q = rig.BIND_R[B['foot' + s]].inv().apply(v - BIND_P[B['foot' + s]])
                t = wt.ss(q[:, 2], 0.118, 0.182)
                a = wt.ss(q[:, 1], 0.004, 0.045) * 0.35     # the collar gives a little with the ankle
                W[k, I['toe' + s]] = t[k]
                W[k, I['foot' + s]] = ((1 - t) * (1 - a))[k]
                W[k, I['shin' + s]] = ((1 - t) * a)[k]
            return W
        if part.bind == 'head':
            t = wt.ss(v[:, 1], 1.575, 1.665) if n else 0
            jaw = wt.ss(v[:, 2] - 0.55 * (1.66 - v[:, 1]), 0.045, 0.075)      # the chin belongs to the head
            t = np.maximum(t, jaw * wt.ss(v[:, 1], 1.60, 1.63))
            c = 1 - wt.ss(v[:, 1], 1.485, 1.565)
            trap = wt.ss(np.hypot(v[:, 0], v[:, 2] + 0.012), 0.070, 0.098) * (1 - wt.ss(v[:, 1], 1.665, 1.700)) * (1 - jaw)      # the slope from the neck to the shoulder stays when he looks around
            t, c = t * (1 - trap), np.maximum(c, trap)
            W[:, I['head']] = t
            W[:, I['chest']] = (1 - t) * c
            W[:, I['neck']] = (1 - t) * (1 - c)
            return W
        blur = 0.030 if part.bind in ('jersey', 'shirt', 'legs', 'headset') else 0.012
        W = wt.skeleton_weights(v, self.src.at(v, k=32 if blur > 0.02 else 12, blur=blur))
        W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        if part.bind == 'legs':
            W = wt.smooth_on(tri, W, 12)
            # The crotch is the pelvis' own: where the four seams meet the cloth stays when the thighs go forward or apart. Shared
            # with the thighs, a man in his stance wore a hammock.
            if part.paint != PT.SLACKS:
                y = v[:, 1] - PT.PN.FORK
                mid = (np.exp(-(v[:, 0] / 0.045) ** 2) * ramp(y, -0.045, -0.005) * (1 - ramp(y, 0.025, 0.085)))[:, None]
                W = wt.smooth_on(tri, W * (1 - mid) + np.eye(NA)[I['hips']] * mid, 10)
            # Hem and sock overlap just below the knee; there both ride on the shin, or a bent knee opens a gap between them.
            for m, k in (('L', v[:, 0] > 0), ('R', v[:, 0] <= 0)):
                t = ramp(PT.shin_along(v, m), 0.040, 0.066) * k * (v[:, 1] < 0.62) * (1 - W[:, I['foot' + m]] - W[:, I['toe' + m]])
                on = np.zeros(NA)
                on[I['shin' + m]] = 1
                W = W * (1 - t[:, None]) + on * t[:, None]
        if part.bind == 'shirt':
            W = wt.smooth_on(tri, W, 25)
        if part.bind == 'headset':     # his head carries it, the cable hangs down his back, the box sits on the belt
            t, low = wt.ss(v[:, 1], 1.60, 1.70)[:, None], wt.ss(v[:, 1], 1.09, 1.07)[:, None]
            head, hips = np.eye(NA)[I['head']], np.eye(NA)[I['hips']]
            W = (W * (1 - t) + head * t) * (1 - low) + hips * low
        if part.bind == 'jersey':
            W = wt.smooth_on(tri, W, 40)
            # Over the plates the cloth goes where the pads go: two stiff halves, laced together over the spine and the breastbone.
            # The numbers stay with the trunk, or a man who lifts an arm tears them: the halves part above them, and at their sides.
            x, y = np.abs(v[:, 0]), v[:, 1]
            along = PT.pads_along(v)
            plate = ramp(y, 1.30, 1.40) * (1 - 0.85 * ramp(along, 0.050, 0.120))
            side = np.maximum(ramp(x, 0.0, 0.05) * ramp(y, 1.46, 1.49), ramp(x, 0.145, 0.195))
            P = np.zeros((n, NA))
            P[:, I['chest']] = 1 - side
            left = v[:, 0] > 0
            P[left, I['padL']] = side[left]
            P[~left, I['padR']] = side[~left]
            W = W * (1 - plate[:, None]) + P * plate[:, None]
            W = wt.smooth_on(tri, W, 10)
            # The armpit: ribs and sleeve pull apart when the arm goes up, so the cloth shares that over a hand's width.
            pit = np.exp(-(((x - 0.215) / 0.075) ** 2 + ((y - 1.295) / 0.085) ** 2))[:, None]
            W = W * (1 - pit) + wt.smooth_on(tri, W, 220) * pit
        return W / np.maximum(W.sum(1, keepdims=True), 1e-9)

    def squat(self, part, v):
        """What the cloth does when he crouches and no bone says, per vertex: shift, change of normal, open sky, see squat.py."""
        if part.paint == PT.TOWEL:
            return self.under(v, lambda p, i: p.s[i]) * [1, 1, 1, 0, 0, 0, 0]
        if part.paint != PT.PANTS:
            return np.zeros((len(v), 7))
        if not hasattr(self, 'crouch'):
            here, *more = squat.corrective(self)
            self.crouch = cKDTree(here), np.hstack(more)
        d, i = self.crouch[0].query(v, k=8)
        w = np.exp(-((d - d[:, :1]) / 0.004) ** 2)
        return np.einsum('ij,ijk->ik', w / w.sum(1, keepdims=True), self.crouch[1][i])

    def padded(self, v, tri):
        """Where the jersey lies on a lean man with small pads and on a heavy man with big ones, minus where it lies here."""
        if not hasattr(self, 'solids'):
            self.solids = {}
            for k in ('athletic', 'lean', 'heavy'):
                g, _, pad, hard = J.solids(0.006, k)
                self.solids[k] = g, J.spanned(g, pad, hard)
        g, here = self.solids['athletic']
        gap, A, out = g.sample(here, v), cloth.neighbours(tri, len(v)), []
        for k in ('lean', 'heavy'):
            there, p = self.solids[k][1], v.copy()
            for _ in range(12):
                p -= g.gradient(there, p) * (0.7 * (g.sample(there, p) - gap))[:, None]
            d = p - v
            for _ in range(60):
                d = 0.5 * d + 0.5 * (A @ d)
            out.append(d)
        return np.stack(out)

    def morphs(self, part, v, tri=None):
        if hasattr(part, 'own'):
            return np.stack(part.own)
        if not part.morph:
            return np.zeros((2, len(v), 3))
        if part.bind == 'towel':
            return np.stack([self.under(v, lambda p, i: p.m[k][i]) for k in range(2)])
        d, i = self.tree.query(v, k=24)
        blur = 0.028 if part.bind in ('jersey', 'shirt', 'legs') else 0.008
        w = np.exp(-((d - d[:, :1]) / blur) ** 2)
        w /= w.sum(1, keepdims=True)
        out = np.stack([np.einsum('ij,ijk->ik', w, m[i]) for m in self.d])
        if part.bind == 'jersey':   # the pads make his shoulders, the waistband holds the end
            t = ramp(v[:, 1], 1.045, 1.110)[None, :, None]
            out = out * (1 - t) + self.padded(v, tri) * t
        if part.bind == 'head':     # a thicker neck, but a face that still fits the helmet
            out *= (1 - 0.75 * ramp(v[:, 1], 1.62, 1.70))[None, :, None]
        return out


def level(part, l, binder, fine=0):
    """One part at one level of detail: dict of arrays. fine: triangles in the file for big screens, where the big folds are real."""
    if part.levels is not None:
        v, tri, uv = (part.levels[l] if not fine else part.levels[-1])[:3]
        if not len(v):
            return None
        return dict(v=v, tri=tri, n=F.vertex_normals(v, tri), uv=uv, inside=np.zeros(len(v)), W=binder.weights(part, v, tri), m=binder.morphs(part, v), s=binder.squat(part, v))
    if not (fine or part.tris[l]):
        return None
    shape = getattr(part, 'loose', part.v) if fine else part.v
    dome = PT.dome(l) if l and part.paint == PT.SHELL else None
    v, tri = dome[:2] if dome else PT.thin(shape, part.tri, fine or part.tris[l])
    good = np.linalg.norm(np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]), axis=1) > 1e-10
    v, tri = cloth.compact(v, tri[good])
    own = F.vertex_normals(v, tri)
    d, i = (cKDTree(shape) if fine else part.tree).query(v, k=8)
    hn = part.n[i]
    w = np.exp(-(d / (0.004 + 0.003 * l)) ** 2) * np.clip(np.einsum('ijk,ik->ij', hn, own), 0, 1) ** 2 + 1e-9 * (d == d[:, :1])
    n = np.einsum('ij,ijk->ik', w, hn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    n = np.where(np.einsum('ij,ij->i', n, own)[:, None] > 0.2, n, own)
    if l:  # coarse meshes carry their own shape, detailed folds would only sparkle
        n = n + own * (0.5 if l == 1 else 1.0)
    size = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.where(size > 1e-6, n / np.maximum(size, 1e-6), [0, 1, 0])
    uv = part.uv[i[:, 0]]
    if part.paint in (PT.SHOE, PT.SHELL):
        uw = np.exp(-(d / 0.004) ** 2) + 1e-12
        uv = np.einsum('ij,ijk->ik', uw / uw.sum(1, keepdims=True), part.uv[i])
        uv = dome[2] if dome else uv
    if part.paint == PT.SHELL:   # openings must not dent the reflections around them: the outer skin knows its own normal
        e = 0.0015 * np.eye(3)
        g = np.stack([helmet.outer(*(v + e[k]).T) - helmet.outer(*(v - e[k]).T) for k in range(3)], 1)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        n = np.where(((uv[:, 0] > -0.0045) & (np.einsum('ij,ij->i', n, g) > 0.1))[:, None], g, n)
    if part.paint == PT.PANTS:      # in front, above the fork, the cloth looks forward: light from above would leave a dark spot there
        n = n + lap(v)[:, None] * ramp(n[:, 2], -0.2, 0.2)[:, None] * [0, 0.25, 0.55]
        n /= np.linalg.norm(n, axis=1, keepdims=True)
    W = part.W[i[:, 0]]
    m, s = part.m[:, i[:, 0]], part.s[i[:, 0]]
    inside = np.zeros(len(v))
    if part.hem and l < 2:
        v2, tri, src, inside = fan(v, tri, 0.0030, part.hem, part.edge)
        n2 = n[src]
        n2[inside > 0.5] *= -1
        s = s[src]
        s[inside > 0.5, 3:6] *= -1
        n, uv, W, m, v = n2, uv[src], W[src], m[:, src], v2
    if hasattr(part, 'collar') and l < 2:
        ev, et, eu = part.collar
        v, tri, n, uv, W, m, inside = np.concatenate([v, ev]), np.concatenate([tri, et + len(v)]), np.concatenate([n, F.vertex_normals(ev, et)]), np.concatenate([uv, eu]), \
            np.concatenate([W, binder.weights(part, ev, et)]), np.concatenate([m, binder.morphs(part, ev)], 1), np.concatenate([inside, np.zeros(len(ev))])
        s = np.concatenate([s, np.zeros((len(ev), 7))])
    if fine and hasattr(part, 'extra'):     # laces
        uv = uv + [1, 0]
        ev, et, eu = part.extra
        v, tri, n, uv, W, m, inside = np.concatenate([v, ev]), np.concatenate([tri, et + len(v)]), np.concatenate([n, F.vertex_normals(ev, et)]), np.concatenate([uv, eu]), \
            np.concatenate([W, binder.weights(part, ev, et)]), np.concatenate([m, np.stack(part.extra_own)], 1), np.concatenate([inside, np.zeros(len(ev))])
        s = np.concatenate([s, np.zeros((len(ev), 7))])
    return dict(v=v, tri=tri, n=n, uv=uv, inside=inside, W=W, m=m, s=s)


def occlusion(v, n, occluder, rays=96, reach=0.30, lift=0.005):
    """Share of the open sky each point sees, against the finished figure."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromPolygons([Vector(p) for p in occluder[0]], occluder[1].tolist())
    k = np.arange(rays) + 0.5
    ph, z = np.pi * (1 + 5 ** 0.5) * k, np.sqrt(1 - k / rays)          # cosine weighted
    r = np.sqrt(1 - z * z)
    dirs = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)
    out = np.ones(len(v))
    for a in range(len(v)):
        w = n[a]
        t = np.cross(w, [0, 1, 0] if abs(w[1]) < 0.9 else [1, 0, 0])
        t /= np.linalg.norm(t)
        D = dirs @ np.stack([t, np.cross(w, t), w])
        o = Vector(v[a] + w * lift)
        s = 0.0
        for q in D:
            hit = bvh.ray_cast(o, Vector(q), reach)[3]
            s += 1.0 if hit is None else min(1.0, (hit / reach) ** 1.0) * 0.8
        out[a] = s / rays
    return out


def lap(v):
    """Where his trousers close in front above the fork, 0..1."""
    x, y = np.abs(v[:, 0]), v[:, 1] - PT.PN.FORK
    return np.exp(-(x / 0.075) ** 2) * ramp(y, -0.055, -0.010) * (1 - ramp(y, 0.055, 0.115)) * ramp(v[:, 2], 0.030, 0.085)


def valley(v, ao):
    """The sky over the trousers, put right where the rays of a man who stands still mislead. Between the halves of the seat and up between
    the thighs it is darker: in his stance he closes it with his own body. In front it is brighter: on photos white trousers hardly get
    darker there, and a soft dark spot looks like a stain."""
    x, y = np.abs(v[:, 0]), v[:, 1] - PT.PN.FORK
    seat = np.exp(-(x / 0.020) ** 2) * ramp(y, -0.02, 0.01) * (1 - ramp(y, 0.110, 0.170)) * (1 - ramp(v[:, 2], -0.03, 0.02))
    fork = np.exp(-(x / 0.055) ** 2 - (np.where(y > 0, y / 0.035, y / 0.060)) ** 2) * (1 - ramp(v[:, 2], -0.030, 0.045))
    return (1 - (1 - ao) * (1 - 0.6 * lap(v))) * (1 - 0.35 * seat) * (1 - 0.45 * fork)


def merge(chunks):
    o, acc = 0, {k: [] for k in ('v', 'n', 'uv', 'inside', 'W', 's', 'part', 'ao')}
    tri, ml = [], []
    for paint, c in chunks:
        for k in acc:
            acc[k].append(np.full(len(c['v']), paint) if k == 'part' else c[k])
        ml.append(c['m']); tri.append(c['tri'] + o); o += len(c['v'])
    out = {k: np.concatenate(a) for k, a in acc.items()}
    out['tri'], out['m'] = np.concatenate(tri), np.concatenate(ml, 1)
    return out


def cache_order(tri):
    """Greedy reorder for the GPU's vertex cache."""
    from collections import defaultdict
    use = defaultdict(list)
    for t, q in enumerate(tri):
        for i in q:
            use[int(i)].append(t)
    done = np.zeros(len(tri), bool)
    out, stack, cur = [], [], 0
    while len(out) < len(tri):
        while stack:
            t = stack.pop()
            if not done[t]:
                break
        else:
            while done[cur]:
                cur += 1
            t = cur
        done[t] = True
        out.append(t)
        for i in tri[t]:
            stack += [x for x in use[int(i)] if not done[x]]
        if len(stack) > 200:
            stack = stack[-200:]
    return tri[out]


def pack(g):
    n = len(g['v'])
    i, w = wt.limit(g['W'])
    q = np.floor(w * 255 + 0.5).astype(int)
    q[:, 0] += 255 - q.sum(1)
    pos = np.zeros((n, 4), np.int16)
    pos[:, :3] = np.round((g['v'] - CENTRE) / REACH * 32767)
    nor = np.zeros((n, 4), np.int8)
    nor[:, :3] = np.round(g['n'] / np.linalg.norm(g['n'], axis=1, keepdims=True) * 127)
    paint = np.zeros((n, 4), np.int16)
    paint[:, 0] = g['part']
    paint[:, 1:3] = np.round(np.clip(g['uv'], -3, 3) * 10000)
    # open sky in the low byte, how far inside the garment (0..100) above it
    paint[:, 3] = np.round(np.where(g['part'] == PT.VISOR, 1, np.clip(g['ao'], 0, 1)) * 255) + 256 * np.round(g['inside'] * 100)      # the cage in front shades no mirror
    m = np.zeros((2, n, 4), np.int8)
    m[:, :, :3] = np.clip(np.round(g['m'] / MORPH * 127), -127, 127)
    # the crouch: his shift, the change of his normal in what is left of three rows, and the open sky his trousers see then, in the
    # low byte of the way around the leg, for which two millimetres are fine enough
    on = g['part'] == PT.PANTS
    paint[on, 2] = np.clip(np.round(g['uv'][on, 1] / 0.002), -128, 127) * 256 + np.round(np.clip(g['s'][on, 6], 0, 1) * 255)
    s = np.zeros((n, 4), np.int8)
    s[:, :3] = np.clip(np.round(g['s'][:, :3] / squat.REACH * 127), -127, 127)
    s[:, 3], m[0, :, 3], m[1, :, 3] = np.clip(np.round(g['s'][:, 3:6].T / squat.TURN * 127), -127, 127)
    return dict(position=pos, normal=nor, bones=i.astype(np.uint8), weights=q.astype(np.uint8), paint=paint, lean=m[0], heavy=m[1], squat=s,
                index=cache_order(g['tri']).astype(np.uint16).ravel())


def main():
    binder = Binder()
    parts = PT.build(sorted(set(PT.PLAYER + PT.STAFF), key=(PT.PLAYER + PT.STAFF).index) + ['hair', 'locks'])
    for p in parts.values():
        p.n = F.vertex_normals(p.v, p.tri)
        p.tree = cKDTree(p.v)
        if p.levels is None:
            p.W, p.m = binder.weights(p, p.v, p.tri), binder.morphs(p, p.v, p.tri)
    binder.trousers = parts['pants']
    for p in sorted(parts.values(), key=lambda p: p.paint != PT.PANTS):
        if p.levels is None:
            p.s = binder.squat(p, p.v)
    print('bound', flush=True)
    header = dict(format=1, centre=CENTRE, reach=REACH, morph=MORPH, crouch=[squat.REACH, squat.TURN, squat.BENT], bones=wt.ALL,
                  joints=dict(arm=[[round(float(x), 5) for x in BIND_P[B[n]]] for n in ('upperArmL', 'forearmL', 'handL')], leg=[[round(float(x), 5) for x in BIND_P[B[n]]] for n in ('thighL', 'shinL', 'footL')],
                              footX=[round(float(x), 5) for x in rig.BIND_R[B['footL']].apply([1, 0, 0])]),
                  bind=[[float(f'{x:.6f}') for x in r.as_quat()] for r in rig.BIND_LOCAL], paint=dict((n, getattr(PT, n)) for n in
                  'SKIN JERSEY PANTS SOCK SHOE SHELL MASK STRAP VISOR BELT EYE TOWEL CAP SHIRT SLACKS BULL HAIR LOCKS HEADSET'.split()), models={})
    def store(g, blob):
        rec = dict(vertices=len(g['v']), triangles=len(g['tri']), arrays={})
        size = sum(map(len, blob))
        for k, x in pack(g).items():
            b = x.tobytes()
            b += b'\0' * (-len(b) % 4)
            rec['arrays'][k] = [size, x.size]
            blob.append(b); size += len(b)
        return rec

    def write(path, header, blob):
        h = json.dumps(header, separators=(',', ':')).encode()
        h += b' ' * (-len(h) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<I', len(h)) + h + b''.join(blob))
        print('wrote', path, os.path.getsize(path), flush=True)

    # A polo lies close: skin that it covers sinks into him, or a neck that bends would push it through the cloth.
    polo = parts['shirt']
    e, once = np.unique(np.sort(np.concatenate([polo.tri[:, [0, 1]], polo.tri[:, [1, 2]], polo.tri[:, [2, 0]]]), axis=1), axis=0, return_counts=True)
    rim = polo.v[np.unique(e[once == 1])]
    rim = cKDTree(rim[(rim[:, 1] > 1.45) & (np.abs(rim[:, 0]) < 0.16)])

    def sunk(c):
        d, i = polo.tree.query(c['v'])
        k = 0.034 * ramp(rim.query(polo.v[i])[0], 0.0, 0.018) * (d < 0.04)
        return {**c, 'v': c['v'] - c['n'] * k[:, None]}

    blob = []
    for name, names in (('player', PT.PLAYER), ('staff', PT.STAFF), ('hair', ['hair']), ('locks', ['locks'])):
        levels = [[(parts[k], level(parts[k], l, binder)) for k in names] for l in range(dict(hair=1, locks=2).get(name, 3))]
        if name == 'staff':
            levels = [[(p, sunk(c) if c is not None and p.bind == 'head' else c) for p, c in lv] for lv in levels]
        occ = [c for p, c in levels[0] if c is not None and p.paint not in (PT.VISOR, PT.TOWEL)]
        off = np.cumsum([0] + [len(c['v']) for c in occ])
        body = np.concatenate([c['v'] for c in occ]), np.concatenate([c['tri'] + o for c, o in zip(occ, off)])
        first = {}
        header['models'][name] = []
        for l, lv in enumerate(levels):
            for p, c in lv:
                if c is None:
                    continue
                if l == 0:
                    c['ao'] = occlusion(c['v'], c['n'], body)
                    first[p.paint, id(p)] = c
                else:
                    f = first[p.paint, id(p)]
                    f = {**f, 'ao': f.get('open', f['ao'])}
                    d, i = cKDTree(np.c_[f['v'], f['n'] * 0.03]).query(np.c_[c['v'], c['n'] * 0.03], k=4)
                    c['ao'] = f['ao'][i].mean(1)
                if p.paint == PT.PANTS:
                    c['open'], c['ao'] = c['ao'], valley(c['v'], c['ao'])
            g = merge([(p.paint, c) for p, c in lv if c is not None])
            rec = store(g, blob)
            header['models'][name].append(rec)
            print(name, l, rec['vertices'], 'verts', rec['triangles'], 'tris', {k: int((g['part'] == getattr(PT, k)).sum()) for k in header['paint'] if (g['part'] == getattr(PT, k)).any()}, flush=True)
            np.savez(os.path.join(WORK, f'{name}{l}.npz'), **g)
        if name == 'player':
            sky, chunks = np.concatenate([first[p.paint, id(p)].get('open', first[p.paint, id(p)]['ao']) for p, c in levels[0] if c is not None and (p.paint, id(p)) in first]), []
            f = {k: np.concatenate([c[k] for p, c in levels[0] if c is not None]) for k in 'vn'}
            for k, count in FINE.items():
                c = level(parts[k], 0, binder, count or 1)
                _, i = cKDTree(np.c_[f['v'], f['n'] * 0.03]).query(np.c_[c['v'], c['n'] * 0.03], k=4)
                chunks.append((parts[k].paint, {**c, 'ao': valley(c['v'], sky[i].mean(1)) if k == 'pants' else sky[i].mean(1)}))
            g = merge(chunks)
            np.savez(os.path.join(WORK, 'fine.npz'), **g)
            blob2 = []
            fine = dict(format=1, bones=wt.ALL, models=dict(fine=[store(g, blob2)]))
            print('fine', len(g['v']), 'verts', len(g['tri']), 'tris')
            write(FINE_OUT, fine, blob2)
    write(OUT, header, blob)


if __name__ == '__main__':
    main()
