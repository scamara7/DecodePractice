"""What the trousers of a man in his stance need besides bones. A hip that bends a hundred degrees leaves the seat flat and the
crotch a hammock, however the weights are chosen. So the cloth is draped once more over a man in the stance of a blocker and
carried back into the modelling pose; what is left there, the shift of every point and of its normal, goes into the file, and
the shader adds as much of it as that hip is bent (see athlete() in src/render/athlete-shader.js).

    python tools/model/squat.py [picture.png]
"""
import os
import sys
import numpy as np
from scipy.spatial.transform import Rotation as R
import cloth
import field as F
import pants as PN
import weights as wt
from body import WORK
from pads import ramp
from rig import B, BIND_LOCAL, BIND_P, BIND_R, _mirror

# Thigh against pelvis and shin against thigh, the mean of five blockers of the game before the snap: 117 degrees forward, 33 apart
THIGH, SHIN = R.from_quat([-0.8117, 0.2500, 0.1384, 0.5093]), R.from_quat([0.6296, 0.0014, 0.0017, 0.7769])
REACH, TURN = 0.125, 2.0               # no point of the cloth is shifted further, metres; no normal changes by more
BENT = 1.558                           # what stance() in src/render/athlete-folds.js says of a hip bent like this


def pose(knees=1.0):
    loc = list(BIND_LOCAL)
    for s, m in (('L', lambda r: r), ('R', _mirror)):
        loc[B['thigh' + s]] = m(THIGH)
        loc[B['shin' + s]] = m(BIND_LOCAL[B['shinL']] * R.from_rotvec((BIND_LOCAL[B['shinL']].inv() * SHIN).as_rotvec() * knees))
    return loc


def share(v):
    """How much of the hip's turn a point makes, 0 with the pelvis, 1 with the thigh. Outside it begins above the joint, inside at
    the crotch: the flesh between crotch and thigh is drawn out into one line, it does not hang there like the end of a sausage."""
    q = np.stack([np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    down = (q - PN.HIP) @ (PN.KNEE - PN.HIP) / PN.FORE
    start = 0.085 - 0.145 * ramp(q[:, 0], 0.0, 0.150)
    return wt.ss(down, start, start + 0.150)


def turned(v, W, loc=None):
    """The solid man in that stance, or in another one with his hips bent. Around the hip he goes along arcs: his seat keeps its distance from the joint, where blended
    matrices would flatten it. Inside, from the crotch down, he goes straight across."""
    loc, bent = loc or pose(), list(BIND_LOCAL)
    for s in 'LR':
        bent[B['shin' + s]] = loc[B['shin' + s]]
    p, u = wt.skin(v, W, bent), share(v)
    out = p.copy()
    for s, side in (('L', v[:, 0] > 0), ('R', v[:, 0] <= 0)):
        J, turn = BIND_P[B['thigh' + s]], (loc[B['thigh' + s]] * BIND_R[B['thigh' + s]].inv()).as_rotvec()
        q, k = p[side] - J, u[side, None]
        x, down = np.abs(v[side, 0]), PN.leg(np.stack([np.abs(v[side, 0]), v[side, 1], v[side, 2]], 1))[0]
        straight = ((1 - ramp(x, 0.035, 0.100)) * ramp(down, 0.02, 0.08))[:, None]
        arc, chord = R.from_rotvec(turn * k).apply(q), q * (1 - k) + R.from_rotvec(turn).apply(q) * k
        out[side] = J + arc + (chord - arc) * straight
    return out


class Legs:
    bind, paint = 'legs', None


def give(tri, rest, there, share=0.97):
    """How much longer the cloth is at every vertex than it was cut: these trousers stretch with the seat and do not slide on it."""
    e = cloth.edges_of(tri)
    k = np.maximum(share * np.linalg.norm(there[e[:, 0]] - there[e[:, 1]], axis=1) / np.maximum(np.linalg.norm(rest[e[:, 0]] - rest[e[:, 1]], axis=1), 1e-9), 1)
    n = len(rest)
    s = np.bincount(e[:, 0], k, n) + np.bincount(e[:, 1], k, n)
    s /= np.maximum(np.bincount(e[:, 0], minlength=n) + np.bincount(e[:, 1], minlength=n), 1)
    near = cloth.neighbours(tri, n)
    for _ in range(6):
        s = 0.5 * s + 0.5 * (near @ s)
    return np.clip(s, 1, 1.6)


def rim(bind):
    """Waistband and hems hold. The seam behind does not: in a crouch the cloth is drawn across the valley."""
    return PN.held(bind, None) & ((bind[:, 1] > PN.TOP - 0.012) | (bind[:, 1] < 0.7))


def drape(binder):
    """The cloth in that stance. Where it has too much length it gives instead of folding: the folds are in folds.py."""
    j = np.load(os.path.join(WORK, 'pants_sim.npz'))
    g, d = PN.legs()
    sv, st = g.mesh(PN.solid(g, d))
    posed = turned(sv, binder.weights(Legs, sv, st))
    tri, rest, bind, v = j['tri0'], j['rest0'], j['start0'], cloth.relaxed(j['v0'], j['tri0'])
    start = turned(v, binder.weights(Legs, v, tri))
    lo, hi = start.min(0) - 0.05, start.max(0) + 0.05
    keep = ((posed > lo - 0.05) & (posed < hi + 0.05)).all(1)[st].all(1)
    g = F.Grid(lo, hi, 0.0055)
    hard = F.mesh_sdf(g, *cloth.compact(posed, st[keep]))
    hard = F.blur(F.close(hard, 0.034, g.step), 0.0060, g.step)
    f = {**cloth.FABRIC['pants'], 'report': 0, 'friction': 0.5, 'compress': 2e-4, 'wind': 0.0}
    bend = f.pop('bend')
    f.pop('self_radius')
    v = cloth.drape(start, tri, rest, rim(bind), g, hard, steps=900, bend=bend[0], self_radius=0.001, tight=give(tri, rest, start), **f)
    tri, (v,) = cloth.finer(tri, v)
    assert len(tri) == len(j['tri']) and (tri == j['tri']).all()
    np.savez_compressed(os.path.join(WORK, 'squat_sim.npz'), posed=v, tri=tri, solid=posed, solid_tri=st)


def back(A, x, soft=0.02):
    """What becomes x under the matrices A. Where two bones pull apart they are nearly flat: there the answer stays small."""
    return np.linalg.solve(np.einsum('nji,njk->nik', A, A) + soft * np.eye(3), np.einsum('nji,nj->ni', A, x)[..., None])[..., 0]


def corrective(binder):
    """Of every vertex of the draped trousers: where it lies smooth, its shift and the change of its normal in the modelling pose,
    and how much open sky it sees in the crouch."""
    from export import occlusion
    j, s = np.load(os.path.join(WORK, 'pants_sim.npz')), np.load(os.path.join(WORK, 'squat_sim.npz'))
    tri = j['tri']
    here, there = cloth.relaxed(j['v'], tri), cloth.relaxed(s['posed'], tri)
    i, w = wt.limit(binder.weights(Legs, here, tri))
    W = np.zeros((len(here), wt.NA))
    np.put_along_axis(W, i.astype(int), w, 1)
    A, t = wt.matrices(W, pose())
    was = np.einsum('nij,nj->ni', A, here) + t
    D, n = back(A, there - was), F.vertex_normals(here, tri)
    turn = back(A, F.vertex_normals(there, tri))
    turn /= np.maximum(np.linalg.norm(turn, axis=1, keepdims=True), 1e-6)
    keep = (ramp(here[:, 1], 0.640, 0.760) * (1 - ramp(here[:, 1], PN.TOP - 0.090, PN.TOP - 0.032)))[:, None]
    size = np.linalg.norm(D, axis=1, keepdims=True)
    D *= np.minimum(1, REACH / np.maximum(size, 1e-9)) * keep
    dn = (turn - n) * keep
    near = cloth.neighbours(tri, len(here))
    for k in range(60):
        D = 0.5 * D + 0.5 * (near @ D)
        if k < 25:
            dn = 0.5 * dn + 0.5 * (near @ dn)
    crotch = np.exp(-(here[:, 0] / 0.050) ** 2 - ((here[:, 1] - PN.FORK) / 0.050) ** 2)[:, None]
    for k in range(120):
        D, dn = D + 0.5 * crotch * (near @ D - D), dn + 0.5 * crotch * (near @ dn - dn)
    belt = 1 - ramp(here[:, 1], PN.TOP - 0.060, PN.TOP - 0.032)[:, None]       # the waistband does not move, and no cloth climbs over it
    D, dn = D * belt, dn * belt
    j = np.load(os.path.join(WORK, 'jersey_sim.npz'))
    sky = occlusion(there, F.vertex_normals(there, tri), (np.concatenate([there, j['v']]), np.concatenate([tri, j['tri'] + len(there)])))
    for _ in range(20):
        sky = 0.5 * sky + 0.5 * (near @ sky)
    return here, D, dn, sky[:, None]


if __name__ == '__main__':
    from export import Binder
    drape(Binder())
