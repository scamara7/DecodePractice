"""The game skeleton for the modelling scripts: rest table read from src/anim/skeleton-data.js, plus the BIND pose.

The meshes are modelled, simulated and bound in a relaxed athletic pose (arms 50 degrees down, elbows and knees a
little bent) because that sits in the middle of what football does to a body; the renderer multiplies the inverse of
this pose into its bone matrices, so the T-pose contract of the skeleton is untouched. BIND is exported to the game.
"""
import os
import re
import numpy as np
from scipy.spatial.transform import Rotation as R

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../..'))


def _read():
    src = open(os.path.join(ROOT, 'src/anim/skeleton-data.js')).read()
    block = src[src.index('export const BONES'):src.index('];')]
    rows = re.findall(r"\['(\w+)',\s*(null|'\w+'),\s*\[([^\]]+)\]\]", block)
    names = [r[0] for r in rows]
    parent = [-1 if r[1] == 'null' else names.index(r[1].strip("'")) for r in rows]
    rest = np.array([[float(x) for x in r[2].split(',')] for r in rows])
    return names, parent, rest


NAMES, PARENT, REST = _read()
N = len(NAMES)
B = {n: i for i, n in enumerate(NAMES)}


def _e(axis, deg):
    return R.from_rotvec(np.array(axis, float) * np.radians(deg))


# Local rotations of the bind pose, left side; the right side is the mirror image.
_LEFT = {
    'upperArmL': _e([0, 0, 1], -50),
    'forearmL': _e([0, -1, 0], 22),
    'fingersL': _e([0, 0, 1], -17),   # the natural curl of the source hand
    'fingers2L': _e([0, 0, 1], -11),
    'thighL': _e([0, 0, 1], 9) * _e([1, 0, 0], -13),
    'shinL': _e([1, 0, 0], 22),
    'footL': _e([1, 0, 0], -9) * _e([0, 0, 1], -7),
}


def _mirror(r):
    q = r.as_quat()
    return R.from_quat([q[0], -q[1], -q[2], q[3]])


BIND_LOCAL = [R.identity() for _ in range(N)]
for k, r in _LEFT.items():
    BIND_LOCAL[B[k]] = r
    BIND_LOCAL[B[k[:-1] + 'R']] = _mirror(r)


def fk(local, root=None):
    """World rotations and joint positions for a list of local rotations."""
    rot, pos = [None] * N, np.zeros((N, 3))
    for i in range(N):
        p = PARENT[i]
        if p < 0:
            rot[i] = local[i]
            pos[i] = REST[i] if root is None else root
        else:
            rot[i] = rot[p] * local[i]
            pos[i] = pos[p] + rot[p].apply(REST[i] - REST[p])
    return rot, pos


BIND_R, BIND_P = fk(BIND_LOCAL)


def to_bind(bone, pts):
    """Points given relative to the T-pose rest frame of a bone, placed in the bind pose."""
    i = B[bone]
    return BIND_R[i].apply(np.asarray(pts, float)) + BIND_P[i]


def skin(v, W, local, root=None):
    """Linear blend skinning of bind-pose points with a (n, N) weight matrix. Used for checks."""
    rot, pos = fk(local, root)
    out = np.zeros_like(v)
    for i in range(N):
        w = W[:, i]
        k = w > 1e-6
        if k.any():
            rel = rot[i] * BIND_R[i].inv()
            out[k] += w[k, None] * (rel.apply(v[k] - BIND_P[i]) + pos[i])
    return out


if __name__ == '__main__':
    for n, p in zip(NAMES, BIND_P):
        print(f'{n:12s}', np.round(p, 3))
