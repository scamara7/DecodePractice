"""The jersey: cut from the offset surface of body plus pads, given spare cloth, draped, then finished with hems.

The rest lengths come from the same garment with the arms raised 30 degrees, which is how a jersey is really cut: with
the arms down the spare cloth gathers in the armpit and fans out over chest and back, and the length between the pads
and the belt blouses over the waist."""
import os
import time
import numpy as np
import field as F
import cloth
import pads
import rig
import weights as wt
from body import WORK
from pads import ramp, SHO, ARM

SLEEVE = 0.160   # sleeve length along the upper arm from the shoulder joint, metres: middle of the biceps
BELT = 1.062     # height of the belt's middle
TUCK = 1.030     # the jersey disappears into the pants here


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
    f = y - 1.000
    # the sleeve is what lies around the arm; the side of the chest is just as far 'down the arm' and must stay
    arm = (x > 0.20) & (y < 1.60)
    f = np.where(arm, np.minimum(f, SLEEVE - along(v) + 0.4 * ramp(toward_ribs(v), 0.080, 0.125)), f)
    neck = (pads.neck_ring(x, z) - 1.03) * 0.095
    f = np.where((y > 1.46) & (x < 0.16), np.minimum(f, neck), f)
    return f


def solids(step):
    g, body, pad = pads.build('athletic', 1.0, step)
    # The belt and the bunched pants top hold the jersey off the body at the waist.
    hard = np.minimum(F.blur(pad, 0.004, step), F.close(body, 0.012, step))
    r = F.close(body, 0.03, step)
    belt = F.smax(r - 0.006, np.abs(g.Y - BELT) - 0.022, 0.006)
    hard = np.minimum(hard, np.where(np.abs(g.X) < 0.30, belt, 1.0))
    return g, body, pad, hard


def start_mesh(step=0.0055):
    g, body, pad, hard = solids(step)
    solid = F.blur(F.close(np.minimum(pad, hard), 0.022, step), 0.005, step)
    lvl = solid - 0.005

    def project(p):
        return p - g.gradient(lvl, p) * g.sample(lvl, p)[:, None]
    v, tri = g.mesh(lvl)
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


def rest_shape(v, tri, slack=0.13, belly=-0.035, sleeve=0.80):
    """Positions whose edge lengths are the garment's real lengths."""
    r = v.copy()
    x, y = v[:, 0], v[:, 1]
    # The sleeve narrows to an elastic hem around the arm.
    sg = np.sign(x)
    axis = np.stack([SHO[0] + 0 * x, SHO[1] + 0 * x, SHO[2] + 0 * x], 1) + np.maximum(along(v), 0)[:, None] * ARM
    axis[:, 0] *= sg
    k = 1 - (1 - sleeve) * ramp(along(v), 0.05, SLEEVE - 0.012) * (np.abs(x) > 0.2)
    r = axis + (r - axis) * k[:, None]
    # Spare length between the pads and the belt (blousing) in a cloth that is snug around the belly.
    hi = 1.34
    lift = raised(r, tri)
    lift[:, 1] += np.where(y < hi, -(hi - np.maximum(y, BELT)) * slack, 0)
    w = 1 + ramp(y, 1.36, 1.24) * belly
    lift[:, 0] *= w
    lift[:, 2] *= w
    return lift


def drape(step=0.0055, steps=1400, shape=None, **kw):
    v, tri, g, hard = start_mesh(step)
    n = len(v)
    edge = cloth.boundary_vertices(tri, n)
    held = (v[:, 1] < TUCK) | (edge & (v[:, 1] > 1.44))
    goal = v.copy()
    # Tuck: the hem goes inside the pants
    low = v[:, 1] < TUCK
    goal[low] -= g.gradient(hard, v[low]) * 0.004
    t = time.time()
    a = dict(bend=4e-3, stretch=2e-7, compress=6e-7, wind=4.0, self_radius=0.0042, friction=0.35, gravity=4.0)
    a.update(kw)
    out = cloth.drape(v, tri, rest_shape(v, tri, **(shape or {})), held, g, hard, goal=goal, goal_steps=200, steps=steps, **a)
    print('jersey', n, 'verts', len(tri), 'tris', 'drape seconds', round(time.time() - t, 1), flush=True)
    return v, tri, out


if __name__ == '__main__':
    v, tri, out = drape()
    np.savez_compressed(os.path.join(WORK, 'jersey_sim.npz'), start=v, tri=tri, v=out)
