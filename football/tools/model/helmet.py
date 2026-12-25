"""The helmet: shell, liner, face mask, chin strap, visor and hardware. An original generic design, no maker's shape.

Shell and liner are signed distance fields sampled at 1.6 mm (bevels and vents come out clean and the field gradient
gives perfect normals); mask bars and straps are swept curves so every level of detail keeps clean tubes.
All positions are in the bind pose, where the head bone is upright: head joint at rig.REST['head'].
"""
import os
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
import field as F
from body import WORK

STEP = 0.0016
LO, HI = (-0.146, 1.612, -0.150), (0.146, 1.934, 0.196)
C = np.array([0, 1.772, 0.027])


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def outer(X, Y, Z):
    """Outer skin of the shell without openings, as an approximate distance in metres (exact on the surface)."""
    ax = np.abs(X)
    y, z = Y - C[1], Z - C[2]
    up = y > 0
    bz = np.where(z > 0, 0.1375, 0.1400)
    # Below the widest line the sides drop almost straight; the back bulges low, over the occipital bone.
    by = np.where(up, 0.1430, 0.262)
    wx = 0.1175 - 0.004 * ramp(z, 0.02, 0.14)
    p, q = 2.35, np.where(up, 2.42, 2.18)
    h = ((ax / wx) ** p + (np.abs(z) / bz) ** p) ** (q / p) + (np.abs(y) / by) ** q
    h = h ** (1 / q)
    r = np.sqrt(ax ** 2 + y ** 2 + z ** 2)
    d = r * (1 - 1 / np.maximum(h, 1e-6))
    # Raised centre panel from the brow over the crown to the nape, with soft shoulders.
    top = ramp(Y, 1.74, 1.80)
    d -= 0.0030 * (1 - ramp(ax, 0.030, 0.036)) * top
    # A character line sweeping from the temple back to the ear: the crown sits 2 mm proud of the side panel.
    line = 1.808 - 0.030 * ramp(z, 0.10, -0.10) + 0.012 * ramp(z, 0.05, 0.13)
    d -= 0.0022 * ramp(Y, line - 0.004, line + 0.004) * ramp(ax, 0.040, 0.060)
    # Rear bumper flare
    back = ramp(-z, 0.075, 0.115)
    d -= 0.0055 * back * np.exp(-((Y - 1.676) / 0.020) ** 2)
    return d


def _polygon_distance(px, py, poly):
    """Signed distance to a closed polygon in the plane (negative inside)."""
    a = poly
    b = np.roll(poly, -1, 0)
    best = np.full(px.shape, 1e9)
    wind = np.zeros(px.shape, int)
    for (x0, y0), (x1, y1) in zip(a, b):
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((px - x0) * ex + (py - y0) * ey) / (ex * ex + ey * ey + 1e-18), 0, 1)
        best = np.minimum(best, np.hypot(px - x0 - t * ex, py - y0 - t * ey))
        cr = ex * (py - y0) - ey * (px - x0)
        wind += np.where((y0 <= py) & (y1 > py) & (cr > 0), 1, 0) - np.where((y0 > py) & (y1 <= py) & (cr < 0), 1, 0)
    return np.where(wind != 0, -best, best)


# Side view outline (z, y) of what is kept, clockwise from the brow: face opening, jaw flap, lower edge, back.
_FACE = [(0.200, 1.8135), (0.150, 1.8120), (0.118, 1.8070), (0.094, 1.7920), (0.082, 1.7700), (0.079, 1.7450), (0.0835, 1.7200),
         (0.0935, 1.6960), (0.1020, 1.6760), (0.1030, 1.6600), (0.0930, 1.6470), (0.0700, 1.6420), (0.0400, 1.6430),
         (0.0100, 1.6490), (-0.0200, 1.6580), (-0.0500, 1.6640), (-0.0900, 1.6640), (-0.1600, 1.6600)]


def opening(Y, Z):
    pts = np.array(_FACE)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    tt = np.linspace(0, t[-1], 180)
    cz, cy = PchipInterpolator(t, pts[:, 0])(tt), PchipInterpolator(t, pts[:, 1])(tt)
    # light smoothing of the outline
    for _ in range(12):
        cz[1:-1] = 0.5 * cz[1:-1] + 0.25 * (cz[:-2] + cz[2:])
        cy[1:-1] = 0.5 * cy[1:-1] + 0.25 * (cy[:-2] + cy[2:])
    poly = np.concatenate([np.stack([cz, cy], 1), [[-0.30, 1.66], [-0.30, 2.1], [0.30, 2.1], [0.30, 1.8135]]])
    zz, yy = Z[0], Y[0]
    d2 = _polygon_distance(zz, yy, poly)
    return np.broadcast_to(d2, Y.shape)


def on_shell(azim, elev, lift=0.0):
    """Point on the outer skin in a direction from the shell centre: azimuth from the front toward his left, degrees."""
    a, e = np.radians(azim), np.radians(elev)
    d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
    lo, hi = 0.05, 0.25
    for _ in range(40):
        m = (lo + hi) / 2
        p = C + d * m
        if outer(p[0], p[1], p[2]) < 0:
            lo = m
        else:
            hi = m
    return C + d * (lo + lift)


def normal_at(p):
    e = 0.0015
    g = np.array([outer(*(p + e * np.eye(3)[i])) - outer(*(p - e * np.eye(3)[i])) for i in range(3)])
    return g / np.linalg.norm(g)


# Vents as short runs over the skin: (azimuth, elevation) from, to, half width at each end. Mirrored left to right.
VENTS = [
    ((21, 34), (27, 50), 0.0066, 0.0046),      # brow
    ((38, 63), (75, 70), 0.0046, 0.0060),      # crown, front
    ((112, 69), (140, 62), 0.0060, 0.0046),    # crown, back
    ((157, 46), (161, 30), 0.0050, 0.0066),    # rear
    ((101, 8), (118, 13), 0.0046, 0.0062),     # side gills
    ((106, -3), (122, 2), 0.0040, 0.0056),
]


def vents(P):
    s = np.full(P.shape[:-1], 1.0)
    for a, b, ra, rb in VENTS:
        s = np.minimum(s, F.capsule(P, on_shell(*a), on_shell(*b), ra, rb))
    return s


EAR = (1.742, 0.012)


def shell_field():
    g = F.Grid(LO, HI, STEP)
    X, Y, Z = np.abs(g.X), g.Y, g.Z
    P = np.stack([X, Y, Z], -1)
    o = outer(X, Y, Z)
    cut = opening(Y, Z)
    ear = np.hypot(Y - EAR[0], (Z - EAR[1])) - 0.0175
    ear = np.where(X > 0.05, ear, 1.0)
    solid = F.smax(o, -ear, 0.0035)
    solid = F.smax(solid, -vents(P), 0.0025)
    # Edge roll: the last centimetre before the opening is a touch thicker, like a moulded lip.
    solid = solid - 0.0012 * np.exp(-(np.minimum(cut, 0) / 0.0045) ** 2)
    solid = F.smax(solid, cut, 0.0045)
    inner = o + 0.0052
    shell = F.smax(solid, -inner, 0.0018)
    return g, shell, o, cut


if __name__ == '__main__':
    import sys
    import time
    import view
    t = time.time()
    g, shell, o, cut = shell_field()
    v, f = g.mesh(shell)
    print('shell', len(v), len(f), 'seconds', round(time.time() - t, 1), 'bounds', v.min(0), v.max(0))
    b = np.load(os.path.join(WORK, 'body.npz'))
    view.reset()
    view.mesh_object('b', b['athletic'], b['faces'], color=(0.35, 0.22, 0.15), rough=0.45)
    view.mesh_object('h', v, f, color=(0.02, 0.09, 0.07), rough=0.3, coat=1.0)
    out = sys.argv[1]
    for az, el in ((0, 5), (45, 12), (90, 5), (180, 15), (30, 55)):
        view.shoot(f'{out}_{az}_{el}.png', target=(0, 1.76, 0.02), azim=az, elev=el, samples=16, size=(420, 420), dist=1.6)
