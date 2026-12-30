"""The jersey: cut from the offset surface of body plus pads, given its real lengths, draped, then draped again as a finer
cloth. Modern jerseys are stretch fabric: smooth and tight over the pads, with pulling folds out of the armpits. Below the
pads they hang in small upright folds, and the spare length bags over the waistband.

The rest lengths come from the same garment with the arms raised, which is how a jersey is really cut."""
import os
import numpy as np
import field as F
import cloth
import pads
import rig
import weights as wt
from body import WORK
from pads import ramp, SHO, ARM

SLEEVE = 0.116   # sleeve length along the upper arm from the shoulder joint, metres: a tight cap that ends under the pad
BELT = 1.036     # height of the waistband's middle
TUCK = 1.012     # the jersey disappears into the pants here


def side(v):
    return np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)


def along(v):
    return (side(v) - SHO) @ ARM


def toward_ribs(v):
    """Distance from the arm's axis toward the body, in the plane of the arms."""
    return (side(v) - SHO) @ np.array([ARM[1], -ARM[0], 0.0])


def outline(v):
    """Positive where the jersey exists, zero on its hems."""
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    f = y - 0.985
    # the sleeve is what lies around the arm; the side of the chest is just as far 'down the arm' and must stay
    arm = (x > 0.19) & (y < 1.62)
    f = np.where(arm, np.minimum(f, SLEEVE - along(v) + 0.4 * ramp(toward_ribs(v), 0.082, 0.120)), f)
    return np.where((y > 1.46) & (x < 0.16), np.minimum(f, pads.collar(x, y, z)), f)


def solids(step, kind='athletic'):
    g, body, pad = pads.build(kind, step)
    body, pad = np.maximum(body, g.Y - 1.648), np.maximum(pad, g.Y - 1.660)     # without his head: the collar lies on the pads, not on the jaw
    # The waistband holds the jersey off the body.
    hard = np.minimum(F.blur(pad, 0.003, step), F.close(body, 0.012, step))
    r = F.close(body, 0.03, step)
    band = F.smax(r - 0.005, np.abs(g.Y - BELT) - 0.018, 0.006)
    hard = np.minimum(hard, np.where(np.abs(g.X) < 0.30, band, 1.0))
    return g, body, pad, hard


def spanned(g, pad, hard):
    """What a tight cloth lies on: pads and body with the hollows bridged."""
    return F.blur(F.close(np.minimum(pad, hard), 0.026, g.step), 0.005, g.step)


def start_mesh(step):
    g, body, pad, hard = solids(0.005)
    lvl = spanned(g, pad, hard) - 0.004

    def project(p):
        return p - g.gradient(lvl, p) * g.sample(lvl, p)[:, None]
    c = F.Grid(pads.LO, pads.HI, step)
    v, tri = c.mesh(g.sample(lvl, c.points()).reshape(c.shape))
    v = cloth.even_out(v, tri, project, 8)
    v, tri = cloth.clip(v, tri, outline(v))
    v, tri = cloth.largest_piece(v, tri)
    v = cloth.even_out(v, tri, project, 6)
    return v, tri, g, hard


def raised(v, tri, degrees=30):
    """The garment with the arms lifted, by skinning with rough smooth weights."""
    src = wt.Source()
    W = wt.skeleton_weights(v, src.at(v, k=32, blur=0.03))
    W = wt.smooth_on(tri, W, 30)
    W /= W.sum(1, keepdims=True)
    loc = list(rig.BIND_LOCAL)
    lift = rig._e([0, 0, 1], -50 + degrees)
    loc[rig.B['upperArmL']], loc[rig.B['upperArmR']] = lift, rig._mirror(lift)
    return wt.skin(v, W, loc)


def rest_shape(v, tri, slack=0.15, belly=0.05, sleeve=0.90, lift=34):
    """Positions whose edge lengths are the garment's real lengths."""
    x, y = v[:, 0], v[:, 1]
    # The sleeve narrows to an elastic hem around the arm.
    axis = SHO + np.maximum(along(v), 0)[:, None] * ARM
    axis[:, 0] *= np.sign(x)
    k = 1 - (1 - sleeve) * ramp(along(v), 0.055, SLEEVE - 0.010) * (np.abs(x) > 0.19)
    r = axis + (v - axis) * k[:, None]
    # Spare length between the pads and the waistband, a little spare width around the ribs.
    hi = 1.33
    r = raised(r, tri, lift)
    r[:, 1] += np.where(y < hi, -(hi - np.maximum(y, BELT)) * slack, 0)
    w = 1 + ramp(y, 1.36, 1.24) * belly
    r[:, 0] *= w
    r[:, 2] *= w
    return r


def held(start, tri):
    """Hems that do not move: the tucked end and the collar."""
    return (start[:, 1] < TUCK) | (cloth.boundary_vertices(tri, len(start)) & (np.abs(start[:, 0]) < 0.15) & (start[:, 1] > 1.46))


def drape(step=0.0076, shape=None):
    start, tri, g, hard = start_mesh(step)
    goal, low = start.copy(), start[:, 1] < TUCK
    goal[low] -= g.gradient(hard, start[low]) * 0.004     # the end goes inside the pants
    return cloth.hang('jersey', start, tri, rest_shape(start, tri, **(shape or {})), held, g, hard, goal=goal)


if __name__ == '__main__':
    np.savez_compressed(os.path.join(WORK, 'jersey_sim.npz'), **drape())
