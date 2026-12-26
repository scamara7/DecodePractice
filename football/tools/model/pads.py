"""Shoulder pads as a signed distance field around a body in the bind pose: what the jersey is stretched over.

Modern pads sit high and level: beside the neck they reach the chin, they lose about six centimetres to the outer edge and
drop off there in a cup over the deltoid. Under a tight jersey that box is what makes a man look like a football player."""
import os
import numpy as np
from scipy.spatial.transform import Rotation as R
import field as F
import rig
from body import WORK

LO, HI = (-0.50, 0.90, -0.30), (0.50, 1.72, 0.36)
SHO = rig.BIND_P[rig.B['upperArmL']]
ELB = rig.BIND_P[rig.B['forearmL']]
ARM = (ELB - SHO) / np.linalg.norm(ELB - SHO)
UP = np.array([-ARM[1], ARM[0], 0.0])      # away from the arm, out and up
VEE = 1.530                                # the point of the collar: twelve centimetres under the chin


def ramp(x, a, b):
    """0 at a, 1 at b, smooth."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _ring(x, z, side, front, back):
    zz = z + 0.004
    return np.hypot(x / side, zz / np.where(zz > 0, front, back))


def neck_ring(x, z):
    """Around the neck, seen from above: his skin goes on to 1.22 of this, well under the pads."""
    return _ring(x, z, 0.108, 0.118, 0.106)


def hole(x, z):
    """1 on the edge of the pads' neck hole, smaller inside."""
    return _ring(x, z, 0.094, 0.106, 0.096)


def collar(x, y, z):
    """Metres to the edge of the jersey's collar, positive on the cloth: close around the neck, a small V in front."""
    x = np.abs(x)
    ring, vee = (_ring(x, z, 0.084, 0.100, 0.080) - 1.0) * 0.082, (VEE + 1.40 * x - y) * 0.58
    return ring + (vee - ring) * ramp(z, -0.010, 0.030)


def torso_grid(step=0.005):
    return F.Grid(LO, HI, step)


def body_sdf(grid, v, faces):
    return F.mesh_sdf(grid, v, F.triangulate(faces))


def add_pads(grid, d, size=1.0):
    """Union of the body field with front and back plates, epaulets and shoulder cups. size 1 = athletic, 1.2 = lineman."""
    X, Y, Z = np.abs(grid.X), grid.Y, grid.Z
    p = np.stack([X, Y, Z], -1)
    # Plates: a thickness on top of the body, inside an outline drawn in (|x|, y), front and back separately.
    front = Z > 0.0
    low_f = 1.352 + 0.22 * np.maximum(X - 0.125, 0) + 0.05 * np.maximum(0.040 - X, 0) / 0.040
    low_b = 1.302 + 0.26 * np.maximum(X - 0.130, 0)
    low = np.where(front, low_f, low_b)
    m = ramp(Y, low - 0.010, low + 0.012)
    nk = hole(X, Z)
    m *= np.maximum(ramp(nk, 0.97, 1.10), 1 - ramp(Y, np.where(front, 1.505, 1.44), np.where(front, 1.560, 1.52)))
    along = (p - SHO) @ ARM
    m *= 1 - ramp(along, 0.060, 0.095)
    # nothing in the armpit
    m *= ramp(Y - (1.515 - 1.15 * np.maximum(X - 0.10, 0)), -0.10, -0.02) * 0.55 + 0.45 * ramp(Y, 1.40, 1.46)
    # Gaussian-smoothed body so the plates do not copy every muscle
    s = F.blur(d, 0.012, grid.step)
    out = np.where(m > 1e-3, F.smin(d, s - 0.025 * size * m, 0.005), d)
    # The arch from the neck to the outer edge, nearly level, and the cup over the deltoid.
    arch = F.rbox(p, (0.172, 1.570, -0.012), (0.112 * size, 0.056, 0.112 * size), 0.052, R.from_euler('z', -8.0, degrees=True))
    arch = F.smax(arch, (1.0 - nk) * 0.09, 0.010)
    cup = F.ellipsoid(p, SHO + ARM * 0.026 + UP * 0.044, (0.084 * size, 0.048 * size, 0.096 * size), R.from_euler('z', -50, degrees=True))
    out = F.smin(F.smin(out, arch, 0.030), cup, 0.030)
    # What shows under a tight jersey is the pads with every hollow between their pieces bridged.
    full = F.blur(F.close(out, 0.050, grid.step), 0.004, grid.step)
    t = ramp(Y, 1.36, 1.43) * (1 - ramp(along, 0.050, 0.090)) * ramp(nk, 1.15, 1.50)
    return out + (np.minimum(full, out) - out) * t


def build(kind, size, step=0.005):
    b = np.load(os.path.join(WORK, 'body.npz'))
    g = torso_grid(step)
    d = body_sdf(g, b[kind], b['faces'])
    return g, d, add_pads(g, d, size)


if __name__ == '__main__':
    g, d, p = build('athletic', 1.0)
    np.savez_compressed(os.path.join(WORK, 'pads_athletic.npz'), body=d.astype(np.float32), pads=p.astype(np.float32))
