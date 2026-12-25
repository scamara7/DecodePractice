"""Shoulder pads as a signed distance field around a body in the bind pose: what the jersey is stretched over."""
import os
import numpy as np
from scipy.spatial.transform import Rotation as R
import field as F
import rig
from body import WORK

LO, HI = (-0.50, 0.90, -0.30), (0.50, 1.70, 0.36)
SHO = rig.BIND_P[rig.B['upperArmL']]
ELB = rig.BIND_P[rig.B['forearmL']]
ARM = (ELB - SHO) / np.linalg.norm(ELB - SHO)


def ramp(x, a, b):
    """0 at a, 1 at b, smooth."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def neck_ring(x, z):
    """1 on the edge of the pads' neck hole, seen from above; smaller inside."""
    zz = z + 0.004
    return np.hypot(x / 0.090, zz / np.where(zz > 0, 0.106, 0.090))


def torso_grid(step=0.005):
    return F.Grid(LO, HI, step)


def body_sdf(grid, v, faces):
    return F.mesh_sdf(grid, v, F.triangulate(faces))


def add_pads(grid, d, size=1.0):
    """Union of the body field with front and back plates, epaulets and shoulder caps. size 1 = athletic, 1.2 = lineman."""
    X, Y, Z = np.abs(grid.X), grid.Y, grid.Z
    p = np.stack([X, Y, Z], -1)
    # Plates: a thickness on top of the body, inside an outline drawn in (|x|, y), front and back separately.
    front = Z > 0.0
    low_f = 1.345 + 0.30 * np.maximum(X - 0.135, 0) + 0.10 * np.maximum(0.035 - X, 0) / 0.035 * 0.6
    low_b = 1.300 + 0.28 * np.maximum(X - 0.130, 0)
    low = np.where(front, low_f, low_b)
    m = ramp(Y, low - 0.012, low + 0.016)
    nk = neck_ring(X, Z)
    m *= np.maximum(ramp(nk, 0.97, 1.13), 1 - ramp(Y, 1.44, 1.52))
    m *= 1 - ramp(Y, 1.600, 1.630)
    along = (p - SHO) @ ARM
    m *= 1 - ramp(along, 0.085, 0.115)
    # nothing in the armpit
    m *= ramp(Y - (1.515 - 1.15 * np.maximum(X - 0.10, 0)), -0.10, -0.02) * 0.55 + 0.45 * ramp(Y, 1.40, 1.46)
    thick = 0.026 * size
    # Gaussian-smoothed body so the plates do not copy every muscle
    s = F.blur(d, 0.012, grid.step)
    plate = s - thick * m
    out = np.where(m > 1e-3, F.smin(d, plate, 0.006), d)
    tilt = R.from_euler('z', -13, degrees=True)
    ep = F.rbox(p, (0.196, 1.557, -0.018), (0.086 * size, 0.027, 0.096 * size), 0.026, tilt)
    cap_rot = R.from_euler('z', -52, degrees=True)
    cap_c = SHO + ARM * 0.052 + np.array([0.77, 0.64, 0]) * (0.060 + 0.012 * (size - 1) * 5)
    cap = F.ellipsoid(p, cap_c, (0.098 * size, 0.036 * size, 0.088 * size), cap_rot)
    out = F.smin(out, ep, 0.030)
    out = F.smin(out, cap, 0.030)
    return out


def build(kind, size, step=0.005):
    b = np.load(os.path.join(WORK, 'body.npz'))
    g = torso_grid(step)
    d = body_sdf(g, b[kind], b['faces'])
    return g, d, add_pads(g, d, size)


if __name__ == '__main__':
    import sys
    import view
    g, d, p = build('athletic', 1.0)
    np.savez_compressed(os.path.join(WORK, 'pads_athletic.npz'), body=d.astype(np.float32), pads=p.astype(np.float32))
    c = F.close(p, 0.05, g.step)
    v, f = g.mesh(F.blur(c, 0.004, g.step) - 0.007)
    b = np.load(os.path.join(WORK, 'body.npz'))
    view.reset()
    view.mesh_object('b', b['athletic'], b['faces'], color=(0.35, 0.22, 0.15), rough=0.45)
    vp, fp = g.mesh(p)
    view.mesh_object('p', vp, fp, color=(0.5, 0.5, 0.52))
    out = sys.argv[1]
    for az in (0, 40, 90, 180):
        view.shoot(f'{out}_{az}.png', target=(0, 1.35, 0), azim=az, samples=10, size=(520, 520), dist=3.2)
