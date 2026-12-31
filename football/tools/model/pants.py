"""The pants: stretch fabric over thigh boards and knee cups, cut a little too narrow and a little too long, draped like the
jersey. The pads are plates that follow the leg; the cloth spans from their edges to the skin by itself."""
import os
import numpy as np
import field as F
import cloth
import rig
from body import WORK
from pads import ramp
from rig import B, BIND_P, BIND_R

HEM = 0.088      # how far below the knee joint the pants end, along the shin
TOP = 1.052      # upper edge, under the waistband
FORK = 0.862     # height of the crotch, two fingers under the man's own: below it the legs are two, however close the thighs are

HIP, KNEE, ANKLE = (BIND_P[B[n]] for n in ('thighL', 'shinL', 'footL'))
FORE, AFT = np.linalg.norm(KNEE - HIP), np.linalg.norm(ANKLE - KNEE)


def grid(step=0.005):
    return F.Grid((-0.36, 0.06, -0.26), (0.36, 1.16, 0.30), step)


def leg(p):
    """Distance down the leg from the hip joint and angle around its axis, 0 outward, positive toward the front. p: |x|, y, z."""
    t1, t2 = (p - HIP) @ (KNEE - HIP) / FORE, (p - KNEE) @ (ANKLE - KNEE) / AFT
    low = t2 > 0
    axis = np.where(low[..., None], KNEE + np.clip(t2, 0, AFT)[..., None] / AFT * (ANKLE - KNEE), HIP + np.minimum(t1, FORE)[..., None] / FORE * (KNEE - HIP))
    r = p - axis
    return np.where(low, FORE + t2, np.minimum(t1, FORE)), np.arctan2(r[..., 2] - 0.10 * r[..., 0], r[..., 0] + 0.10 * r[..., 2])


def plate(u, a, at, angle, half, wide, corner, soft):
    """1 on a pad worn under the cloth, falling to 0 over its bevelled edge: a rounded rectangle on the unrolled leg."""
    dx, dy = np.abs((a - angle) * 0.088) - (wide - corner), np.abs(u - at) - (half - corner)
    q = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - corner
    return ramp(-q, -soft * 0.5, soft * 0.5)


def solid(g, d):
    """Body field with the pads on it."""
    p = np.stack([np.abs(g.X), g.Y, g.Z], -1)
    u, a = leg(p)
    s = F.blur(F.close(d, 0.014, g.step), 0.0045, g.step)
    # these men push with their seats: two full halves with a valley between them. And a cup in front
    s = F.smin(s, F.ellipsoid(p, (0.080, 0.930, -0.068), (0.070, 0.100, 0.066)), 0.040)
    s = F.smin(s, F.ellipsoid(p, (0, 0.925, 0.092), (0.042, 0.062, 0.046)), 0.030)
    board = plate(u, a, 0.222, 1.16, 0.084, 0.060, 0.026, 0.011) * (0.86 + 0.14 * np.cos((u - 0.228) * 30))
    cup = plate(u, a, FORE + 0.004, 1.42, 0.072, 0.058, 0.036, 0.012)
    k = np.abs(d) < 0.06
    out = s.copy()
    out[k] -= 0.0155 * board[k] + 0.0145 * cup[k]
    hip = plate(u, a, 0.015, 0.25, 0.060, 0.050, 0.030, 0.030)
    out[k] -= 0.008 * hip[k]
    return fork(g, out)


def fork(g, d):
    """Parts the thighs below the crotch."""
    return np.where(g.Y < FORK, F.smax(d, 0.0045 - np.abs(g.X), 0.004), d)


def legs(step=0.005):
    b = np.load(os.path.join(WORK, 'body.npz'))
    g = grid(step)
    return g, F.mesh_sdf(g, b['athletic'], F.triangulate(b['faces']))


def shin_along(v, s='L'):
    p = v if s == 'L' else v * [-1, 1, 1]
    return (p - KNEE) @ (ANKLE - KNEE) / AFT


def outline(v):
    s = np.where(v[:, 0] > 0, shin_along(v), shin_along(v, 'R'))
    return np.minimum(np.where(v[:, 1] < 0.70, HEM - s, 1.0), TOP - v[:, 1])


def start_mesh(step, d=None):
    g, d = legs() if d is None else d
    hard = solid(g, d)
    lvl = fork(g, F.blur(F.close(hard, 0.016, g.step), 0.004, g.step) - 0.0035)

    def project(p):
        return p - g.gradient(lvl, p) * g.sample(lvl, p)[:, None]
    c = F.Grid(g.lo, g.lo + (np.array(g.shape) - 1) * g.step, step)
    v, tri = c.mesh(g.sample(lvl, c.points()).reshape(c.shape))
    v = cloth.even_out(v, tri, project, 8)
    v, tri = cloth.clip(v, tri, outline(v))
    v, tri = cloth.largest_piece(v, tri)
    v = cloth.even_out(v, tri, project, 6)
    return v, tri, g, hard


def rest_shape(v, narrow=-0.055, long=0.012, crease=0.05, gather=0.03):
    """Narrower around the leg and longer down it where a leg bends: that is what lies in folds in the crotch and around the
    knee, while the cloth over the thigh board stays tight. Under the waistband it is wider than the man and gathers."""
    p = np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    t1, t2 = (p - HIP) @ (KNEE - HIP) / FORE, (p - KNEE) @ (ANKLE - KNEE) / AFT
    axis = np.where(t2[:, None] > 0, KNEE + t2[:, None] / AFT * (ANKLE - KNEE), HIP + np.maximum(t1, 0)[:, None] / FORE * (KNEE - HIP))
    w = (ramp(t1, 0.02, 0.12) * np.maximum(ramp(p[:, 0], 0.01, 0.06), 1 - ramp(p[:, 1], FORK - 0.03, FORK)))[:, None]
    r = p + (p - axis) * narrow * w
    along = np.where(t2 > 0, FORE + t2, np.maximum(t1, -0.02))
    u = np.linspace(-0.02, 0.60, 311)
    spare = long + crease * (np.exp(-((u - 0.065) / 0.045) ** 2) + np.exp(-((u - FORE + 0.075) / 0.028) ** 2) + 0.4 * np.exp(-((u - FORE - 0.070) / 0.022) ** 2))
    down = np.where(t2[:, None] > 0, (ANKLE - KNEE) / AFT, (KNEE - HIP) / FORE)
    r = r + down * np.interp(along, u, np.cumsum(spare) * (u[1] - u[0]))[:, None]
    top = 1 + gather * ramp(p[:, 1], TOP - 0.100, TOP - 0.030)
    r[:, 0], r[:, 2] = r[:, 0] * top, (r[:, 2] - 0.015) * top + 0.015
    r[:, 0] *= np.where(v[:, 0] < 0, -1, 1)
    return r


def held(start, tri):
    """The waistband, the hems, and behind the seam that is sewn into the valley of the seat: a tight cloth would span it."""
    s = np.where(start[:, 0] > 0, shin_along(start), shin_along(start, 'R'))
    seam = (np.abs(start[:, 0]) < 0.0045) & (start[:, 2] < -0.02) & (start[:, 1] > FORK - 0.01)
    return (start[:, 1] > TOP - 0.012) | ((s > HEM - 0.008) & (start[:, 1] < 0.7)) | seam


def drape(step=0.0072, shape=None):
    start, tri, g, hard = start_mesh(step)
    return cloth.hang('pants', start, tri, rest_shape(start, **(shape or {})), held, g, hard)


if __name__ == '__main__':
    np.savez_compressed(os.path.join(WORK, 'pants_sim.npz'), **drape())
