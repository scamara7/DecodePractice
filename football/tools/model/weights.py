"""Skin weights in the bind pose, for the 28 skeleton bones plus the renderer's helper bones.

Helpers are computed every frame from the skeleton (src/render/athlete-rig.js has the same list and formulas). They
exist because plain linear blending collapses elbows, knees, hips and twisted forearms, and because shoulder pads do
not move like shoulders. Order matters: it is the bone index in the vertex data.
"""
import os
import numpy as np
from scipy.spatial import cKDTree
import rig
import field as F
from body import WORK, adjacency
from rig import B, BIND_P, BIND_R

HELPERS = ['elbowL', 'elbowR', 'kneeL', 'kneeR', 'hipL', 'hipR', 'fore1L', 'fore1R', 'fore2L', 'fore2R',
           'arm0L', 'arm0R', 'arm1L', 'arm1R', 'padL', 'padR', 'towel']
ALL = rig.NAMES + HELPERS
I = {n: i for i, n in enumerate(ALL)}
NA = len(ALL)


def ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _hinge(p, joint, d0, d1, r):
    """Weights (before, middle, after) across a hinge whose bones point along d0 then d1; r = half width of the bend."""
    n = d0 / np.linalg.norm(d0) + d1 / np.linalg.norm(d1)
    n /= np.linalg.norm(n)
    s = (p - joint) @ n / r
    up = 1 - ss(s, -1.0, -0.05)
    lo = ss(s, 0.05, 1.0)
    return up, np.maximum(1 - up - lo, 0), lo


def skeleton_weights(p, base):
    """(n, NA) weights for points p. base = dict of smooth MakeHuman group weights at those points."""
    n = len(p)
    W = np.zeros((n, NA))
    y = p[:, 1]
    # torso: three spine joints, split by height
    trunk = base['hips'] + base['spine'] + base['chest']
    s1, s2, s3 = ss(y, 1.06, 1.15), ss(y, 1.165, 1.285), ss(y, 1.29, 1.41)
    W[:, I['hips']] += trunk * (1 - s1)
    W[:, I['spine1']] += trunk * s1 * (1 - s2)
    W[:, I['spine2']] += trunk * s2 * (1 - s3)
    W[:, I['chest']] += trunk * s3
    nk = ss(y, 1.60, 1.69)
    neck = base['neck']
    W[:, I['neck']] += neck * (1 - 0.6 * nk)
    W[:, I['head']] += neck * 0.6 * nk + base['head']
    for s in 'LR':
        S, E, H = BIND_P[B['upperArm' + s]], BIND_P[B['forearm' + s]], BIND_P[B['hand' + s]]
        K, T, A = BIND_P[B['shin' + s]], BIND_P[B['thigh' + s]], BIND_P[B['foot' + s]]
        W[:, I['clavicle' + s]] += base['clav' + s] + 0.45 * base['acro' + s]
        W[:, I['arm0' + s]] += 0.55 * base['acro' + s]
        arm = base['uarm' + s] + base['farm1' + s] + base['farm2' + s]
        up, mid, lo = _hinge(p, E, E - S, H - E, 0.052)
        t = (p - S) @ (E - S) / np.dot(E - S, E - S)
        a0, a1 = 1 - ss(t, 0.18, 0.50), ss(t, 0.50, 0.88)
        W[:, I['arm0' + s]] += arm * up * a0
        W[:, I['arm1' + s]] += arm * up * np.maximum(1 - a0 - a1, 0)
        W[:, I['upperArm' + s]] += arm * up * a1
        W[:, I['elbow' + s]] += arm * mid
        t = (p - E) @ (H - E) / np.dot(H - E, H - E)
        f0, f2 = 1 - ss(t, 0.18, 0.52), ss(t, 0.52, 0.92)
        W[:, I['forearm' + s]] += arm * lo * f0
        W[:, I['fore1' + s]] += arm * lo * np.maximum(1 - f0 - f2, 0)
        W[:, I['fore2' + s]] += arm * lo * f2
        _hand(W, p, base['hand' + s], s)
        th = base['thigh' + s] + base['shin' + s]
        up, mid, lo = _hinge(p, K, K - T, A - K, 0.075)
        W[:, I['thigh' + s]] += th * up
        W[:, I['knee' + s]] += th * mid
        W[:, I['shin' + s]] += th * lo
        W[:, I['foot' + s]] += base['foot' + s]
        W[:, I['toe' + s]] += base['toe' + s]
        # Half of the hip crease goes to the half-way hip helper: weight where thigh and pelvis are mixed.
        h, t = W[:, I['hips']], W[:, I['thigh' + s]]
        tot = h + t
        f = np.where(tot > 1e-6, t / np.maximum(tot, 1e-6), 0) * (t > 1e-4)
        m = np.clip(1 - np.abs(2 * f - 1), 0, 1)
        m = m * m * (3 - 2 * m)
        W[:, I['hip' + s]] += tot * m
        W[:, I['hips']] = h * (1 - m)
        W[:, I['thigh' + s]] = t * (1 - m)
    return W


def _hand(W, p, w, s):
    """Hand, two finger joints and the thumb, by position in the hand's own frame."""
    i = B['hand' + s]
    m = 1 if s == 'L' else -1
    q = BIND_R[i].inv().apply(p - BIND_P[i]) * [m, 1, 1]
    wrist = ss(q[:, 0], -0.030, 0.020)
    # the thumb: everything on the thumb side of a slanted plane through its root
    f1 = BIND_R[i].inv().apply(BIND_P[B['fingers' + s]] - BIND_P[i]) * [m, 1, 1]
    f2 = BIND_R[i].inv().apply(BIND_P[B['fingers2' + s]] - BIND_P[i]) * [m, 1, 1]
    side = (q[:, 2] - 0.036) + 0.55 * np.minimum(0.055 - q[:, 0], 0) * -0.0 - np.maximum(q[:, 0] - 0.075, 0) * 2.0
    th = ss(side - 0.35 * np.maximum(q[:, 1] + 0.004, 0), -0.010, 0.012) * ss(q[:, 0], 0.012, 0.036)
    a = ss(q[:, 0], f1[0] - 0.014, f1[0] + 0.014) * (1 - th)
    b = ss(q[:, 0], f2[0] - 0.010, f2[0] + 0.010) * (1 - th)
    W[:, I['fore2' + s]] += w * (1 - wrist)
    W[:, I['thumb' + s]] += w * wrist * th
    W[:, I['fingers2' + s]] += w * wrist * b
    W[:, I['fingers' + s]] += w * wrist * np.maximum(a - b, 0)
    W[:, I['hand' + s]] += w * wrist * (1 - th - a) * ((1 - th - a) > 0)


class Source:
    """MakeHuman group weights carried from the reference body to any nearby surface."""

    def __init__(self, kind='athletic'):
        b = np.load(os.path.join(WORK, 'body.npz'))
        self.v = b[kind]
        self.groups = [str(g) for g in b['groups']]
        gw = b['gw']
        adj = adjacency(b['faces'], len(self.v))
        self.sharp = gw
        for _ in range(10):
            gw = 0.4 * gw + 0.6 * (adj @ gw)
        self.gw = gw
        # finer sampling than the vertices: quad centres
        f = b['faces']
        self.pts = np.concatenate([self.v, self.v[f].mean(1)])
        self.w = np.concatenate([self.gw, self.gw[f].mean(1)])
        self.tree = cKDTree(self.pts)

    def at(self, p, k=24, blur=0.02, only=None):
        d, i = self.tree.query(p, k=k)
        w = np.exp(-((d - d[:, :1]) / blur) ** 2)
        w /= w.sum(1, keepdims=True)
        g = np.einsum('ij,ijk->ik', w, self.w[i])
        g /= np.maximum(g.sum(1, keepdims=True), 1e-9)
        return {n: g[:, j] for j, n in enumerate(self.groups)}


def smooth_on(tri, W, rounds, lam=0.5):
    import cloth
    A = cloth.neighbours(tri, len(W))
    for _ in range(rounds):
        W = (1 - lam) * W + lam * (A @ W)
    return W


def limit(W, k=4):
    """Keep the k largest influences and renormalise."""
    i = np.argsort(-W, axis=1)[:, :k]
    w = np.take_along_axis(W, i, 1)
    w[w < 0.004] = 0
    w /= w.sum(1, keepdims=True)
    return i.astype(np.uint8), w


# --- the helpers' pose, the same formulas as the renderer ----------------------------------------------------------
from scipy.spatial.transform import Rotation as R


def slerp(a, b, t):
    d = a.inv() * b
    return a * R.from_rotvec(d.as_rotvec() * t)


def swing_twist(q, axis):
    """q = swing * twist, twist about axis."""
    x, y, z, w = q.as_quat()
    p = np.dot([x, y, z], axis)
    t = np.array([*(np.asarray(axis) * p), w])
    n = np.linalg.norm(t)
    tw = R.identity() if n < 1e-9 else R.from_quat(t / n)
    return q * tw.inv(), tw


def helper_pose(rot, pos):
    """World rotation and position of every bone incl. helpers, given fk() output (lists of 28)."""
    rr, pp = list(rot), [p for p in pos]
    g = lambda n: rot[B[n]]
    P = lambda n: pos[B[n]]
    out = {}
    for s, m in (('L', 1), ('R', -1)):
        ax = np.array([m, 0, 0.0])
        out['elbow' + s] = (slerp(g('upperArm' + s), g('forearm' + s), 0.5), P('forearm' + s))
        out['knee' + s] = (slerp(g('thigh' + s), g('shin' + s), 0.5), P('shin' + s))
        out['hip' + s] = (slerp(g('hips'), g('thigh' + s), 0.5), P('thigh' + s))
        rel = g('forearm' + s).inv() * g('hand' + s)
        _, tw = swing_twist(rel, ax)
        out['fore1' + s] = (g('forearm' + s) * R.from_rotvec(tw.as_rotvec() * 0.5), P('forearm' + s))
        out['fore2' + s] = (g('forearm' + s) * tw, P('forearm' + s))
        rel = g('clavicle' + s).inv() * g('upperArm' + s)
        sw, tw = swing_twist(rel, ax)
        out['arm0' + s] = (g('clavicle' + s) * sw, P('upperArm' + s))
        out['arm1' + s] = (g('clavicle' + s) * sw * R.from_rotvec(tw.as_rotvec() * 0.5), P('upperArm' + s))
        out['pad' + s] = (g('chest'), P('clavicle' + s))
    out['towel'] = (g('hips'), P('hips'))
    for n in HELPERS:
        rr.append(out[n][0]); pp.append(out[n][1])
    return rr, np.array(pp)


BIND_RA, BIND_PA = helper_pose(BIND_R, BIND_P)


def matrices(W, local, root=None):
    """What moves every vertex from the bind pose into another one: its own 3x3 matrix and offset."""
    rot, pos = rig.fk(local, root)
    rr, pp = helper_pose(rot, pos)
    M = np.stack([(rr[i] * BIND_RA[i].inv()).as_matrix() for i in range(NA)])
    t = pp - np.einsum('ijk,ik->ij', M, BIND_PA)
    return np.einsum('ni,ijk->njk', W, M), W @ t


def skin(v, W, local, root=None):
    A, t = matrices(W, local, root)
    return np.einsum('nij,nj->ni', A, v) + t


if __name__ == '__main__':
    src = Source()
    W = skeleton_weights(src.v, {n: src.gw[:, j] for j, n in enumerate(src.groups)})
    print('sum range', W.sum(1).min(), W.sum(1).max())
    np.savez_compressed(os.path.join(WORK, 'body_weights.npz'), W=W)
