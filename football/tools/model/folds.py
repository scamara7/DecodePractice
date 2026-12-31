"""What the cloth does when a man moves. Jersey and pants are draped again in the poses that matter most (trunk bent, chest
turned, arms up, hips and knees bent), carried back into the modelling pose and compared with the same cloth without its
folds. What is left over are the folds, as pictures unrolled around the trunk, the sleeve and the leg: red and green the
slope around and down the cloth, blue how open a spot lies. assets/models/folds.jpg holds one tile per pose;
src/render/athlete-folds.js unrolls in the same three ways and mixes the tiles by how a man stands.

    python tools/model/folds.py        after jersey.py and pants.py
"""
import os
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
import cloth
import field as F
import jersey as J
import pads
import pants as PN
import rig
import weights as wt
from body import WORK
from pads import ramp, SHO, ARM, UP
from rig import _e, _mirror, B, BIND_LOCAL

W, H = 1024, 512                       # one tile
R, Z0, YC, RR, Y0, TALL = 0.17, -0.005, 1.30, 0.26, 1.00, 0.68          # trunk: nominal radius, axis, where the dome of the shoulders begins and its radius, lowest point, height on the picture
SLEEVE = (-0.05, 0.20)                 # sleeve: start along the arm, length
LEG = (-0.10, 0.66)                    # leg: start above the hip joint, length
WIDE = 0.050                           # folds broader than this belong to the figure
BEND = 0.10                            # half length of the knee's bend on the axis
OUT = os.path.join(rig.ROOT, 'assets/models/folds.jpg')


# --- three ways to unroll: 0..1 around, 0..1 down, distance from the axis, direction away from it --------------------
def trunk(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2] - Z0
    r, dome = np.hypot(x, z), y > YC
    e = np.where(dome, np.arctan2(y - YC, r), 0)
    a = np.arctan2(x, z)
    d = np.stack([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)], 1)
    return a / (2 * np.pi) + 0.5, (np.where(dome, YC + RR * e, y) - Y0) / TALL, np.where(dome, np.hypot(r, y - YC), r), d


def sleeve(p):
    q = p - SHO
    t = q @ ARM
    r = q - t[:, None] * ARM
    a = np.arctan2(r[:, 2], r @ UP)
    n = np.linalg.norm(r, axis=1)
    return a / (2 * np.pi) + 0.5, (t - SLEEVE[0]) / SLEEVE[1], n, r / np.maximum(n, 1e-9)[:, None]


def leg(p):
    d1, d2 = (PN.KNEE - PN.HIP) / PN.FORE, (PN.ANKLE - PN.KNEE) / PN.AFT
    n, m = (d1 + d2) / np.linalg.norm(d1 + d2), (d1 - d2) / np.linalg.norm(d1 - d2)
    q = p - PN.KNEE
    k = np.clip(q @ n / BEND, -1, 1)
    u = PN.FORE + (q @ n) * (d1 @ n) - (q @ m) * (d1 @ m) * k
    d = d1 + (d2 - d1) * (0.5 + 0.5 * k)[:, None]
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    r = q - np.einsum('ij,ij->i', q, d)[:, None] * d
    l = np.linalg.norm(r, axis=1)
    return np.arctan2(r[:, 2] - 0.10 * r[:, 0], r[:, 0] + 0.10 * r[:, 2]) / (2 * np.pi) + 0.5, (u - LEG[0]) / LEG[1], l, r / np.maximum(l, 1e-9)[:, None]


# --- poses ----------------------------------------------------------------------------------------------------------
def pose(**turns):
    """The modelling pose with some joints replaced; a name without its side stands for both."""
    loc = list(BIND_LOCAL)
    for k, r in turns.items():
        if k in B:
            loc[B[k]] = r
        else:
            loc[B[k + 'L']], loc[B[k + 'R']] = r, _mirror(r)
    return loc


def spine(axis, deg):
    return {k: _e(axis, deg / 3) for k in ('spine1', 'spine2', 'chest')}


POSES = dict(
    bend=('jersey', pose(**spine([1, 0, 0], 52), upperArm=_e([0, 1, 0], -40) * _e([0, 0, 1], -58))),
    turn=('jersey', pose(**spine([0, 1, 0], 36))),
    reach=('jersey', pose(clavicle=_e([0, 0, 1], 16), upperArm=_e([0, 1, 0], -20) * _e([0, 0, 1], 42))),
    stride=('pants', pose(thigh=_e([0, 0, 1], 6) * _e([1, 0, 0], -82), shin=_e([1, 0, 0], 96))))


def hard_solid(kind):
    if kind == 'jersey':
        g, _, _, hard = J.solids(0.005)
    else:
        g, d = PN.legs()
        hard = PN.solid(g, d)
    return g.mesh(hard)


class Bind:
    def __init__(self, kind):
        self.bind, self.paint = 'jersey' if kind == 'jersey' else 'legs', None


def drape(name, binder):
    """The garment in another pose, already carried back into the modelling pose."""
    path = os.path.join(WORK, f'fold_{name}.npz')
    kind, loc = POSES[name]
    src = os.path.join(WORK, kind + '_sim.npz')
    if os.path.exists(path) and os.path.getmtime(path) > os.path.getmtime(src):
        return np.load(path)['v']
    j, b = np.load(src), Bind(kind)
    sv, st = hard_solid(kind)
    posed = wt.skin(sv, binder.weights(b, sv, st), loc)
    v0, t0 = j['v0'], j['tri0']
    start = wt.skin(v0, binder.weights(b, v0, t0), loc)
    lo, hi = start.min(0) - 0.05, start.max(0) + 0.05
    keep = ((posed > lo - 0.05) & (posed < hi + 0.05)).all(1)[st].all(1)
    g = F.Grid(lo, hi, 0.0055)
    hard = F.mesh_sdf(g, *cloth.compact(posed, st[keep]))
    r = cloth.hang(kind, start, t0, j['rest0'], (J if kind == 'jersey' else PN).held, g, hard, bind=j['start0'], steps=(1000, 550))
    A, t = wt.matrices(binder.weights(b, cloth.relaxed(j['v'], j['tri']), j['tri']), loc)
    v = np.einsum('nij,nj->ni', np.linalg.inv(A), r['v'] - t)
    np.savez_compressed(path, v=v, posed=r['v'])
    return v


# --- pictures -------------------------------------------------------------------------------------------------------
def unroll(v, tri, how, *more):
    """Radius and further values per vertex, drawn into a tile; the outermost layer wins."""
    a, d, r, _ = how(v)
    x, y = a[tri] * W, d[tri] * H
    x = np.where(np.ptp(x, axis=1)[:, None] > W / 2, np.where(x < W / 2, x + W, x), x)
    values = np.stack([r, *more], 1)[tri]
    over = x.max(1) > W
    x, y, values, r = np.concatenate([x, x[over] - W]), np.concatenate([y, y[over]]), np.concatenate([values, values[over]]), np.concatenate([r[tri], r[tri][over]])
    return cloth.flatten(np.stack([x.ravel(), y.ravel()], 1), np.arange(x.size).reshape(-1, 3), -r.ravel(), values.reshape(x.size, -1), W, H)


def fill(h):
    """Heights where no cloth lies, because the finished garment reaches a little past the draped one: the edge goes on for a
    few pixels, then it calms down to no fold at all. The value of the next cloth alone would draw fans of streaks."""
    far, i = distance_transform_edt(np.isnan(h), return_indices=True)
    h = h[tuple(i)]
    soft = gaussian_filter(h, 7, mode=('nearest', 'wrap')) * np.exp(-(far / 40) ** 2)
    return h + (soft - h) * ramp(far, 0, 9)


def blur(h, tall, size):
    return gaussian_filter(h, (size * H / tall, size * W / (2 * np.pi * R)), mode=('nearest', 'wrap'))


def heights(smooth, folded, tri, how, tall, lift, hold, calm=None):
    """Heights of the folds over the smooth cloth, metres. calm: how much of them stays, per vertex. The solver's cloth is
    thinner than a jersey: hold is what stays of the creases narrower than a finger, lift raises the folds as wide as a hand."""
    n = F.vertex_normals(smooth, tri)
    base = unroll(smooth, tri, how, np.einsum('ij,ij->i', n, how(smooth)[3]))
    h = (unroll(folded, tri, how)[..., 0] - base[..., 0]) * np.clip(base[..., 1], 0.2, 1)
    if calm is not None:
        h = h * unroll(smooth, tri, how, calm)[..., 1]
    h = fill(np.clip(h, -0.03, 0.03))
    # where one layer ends over another stands a cliff and no fold: it becomes a soft edge
    steep = np.hypot((np.roll(h, -1, 1) - np.roll(h, 1, 1)) * W / (4 * np.pi * R), np.gradient(h, tall / H, axis=0)) > 1.8
    h += (gaussian_filter(h, 6, mode=('nearest', 'wrap')) - h) * np.clip(gaussian_filter(steep * 4.0, 3, mode=('nearest', 'wrap')), 0, 1)
    h -= blur(h, tall, WIDE)
    broad = blur(h, tall, 0.006)
    return broad * lift + (gaussian_filter(h, 0.7, mode=('nearest', 'wrap')) - broad) * hold


def tile(h, tall):
    """Heights as slopes and openness."""
    du, dv = 2 * np.pi * R / W, tall / H
    sx, sy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * du), np.gradient(h, dv, axis=0)
    # openness: how high the cloth around a spot stands in sixteen directions
    sky = np.zeros_like(h)
    for a in np.arange(16) * np.pi / 8:
        top = np.zeros_like(h)
        for s in (0.0025, 0.005, 0.009, 0.014, 0.021, 0.030):
            i, k = int(round(np.sin(a) * s / dv)), int(round(np.cos(a) * s / du))
            q = np.roll(h, -k, 1)[np.clip(np.arange(H) + i, 0, H - 1)]
            top = np.maximum(top, (q - h) / s)
        sky += 1 - top / np.sqrt(1 + top * top)
    enc = lambda s: s / np.sqrt(1 + s * s) * 0.5 + 0.5
    return np.stack([enc(sx), enc(sy), sky / 16], -1)


def main(only=()):
    from export import Binder
    binder = Binder()
    tiles = {}
    for kind, names in (('jersey', ('stand', 'bend', 'turn', 'reach')), ('pants', ('legs', 'stride'))):
        j = np.load(os.path.join(WORK, kind + '_sim.npz'))
        tri, smooth = j['tri'], cloth.relaxed(j['v'], j['tri'])
        mid = smooth[tri].mean(1)
        # beside the collar the puckers of a seam: at full strength they look like smudges on dark cloth
        neck = np.exp(-(np.hypot(smooth[:, 0], smooth[:, 2] - 0.03) / 0.125) ** 6) * ramp(smooth[:, 1], 1.40, 1.46)
        for n in names:
            v = j['v'] if n in ('stand', 'legs') else drape(n, binder)
            if kind == 'pants':
                # a tight crotch pulls into a few long folds, not into a bundle of small ones
                fork = np.exp(-(np.abs(smooth[:, 0]) / 0.060) ** 2 - ((smooth[:, 1] - PN.FORK + 0.010) / 0.075) ** 2)
                # a hip that bends draws the cloth tight over the seat: the fold under it, which bones alone leave there, is gone
                seat = (n == 'stride') * (1 - ramp(smooth[:, 2], -0.060, -0.005)) * ramp(smooth[:, 1], 0.690, 0.760)
                tiles[n] = heights(smooth, v, tri[mid[:, 0] > -0.004], leg, LEG[1], 1.6, 0.25, (1 - 0.65 * fork) * (1 - 0.92 * seat))
                continue
            along, ribs = J.along(mid), J.toward_ribs(mid)
            tiles[n] = heights(smooth, v, tri[(along < 0.070) | (ribs > 0.085) | (np.abs(mid[:, 0]) < 0.19)], trunk, TALL, 1.5, 0.5, 1 - 0.8 * neck)
            if n in ('stand', 'reach'):
                tiles['sleeve ' + n] = heights(smooth, v, tri[(mid[:, 0] > 0.12) & (along > -0.02) & (ribs < 0.11) & (mid[:, 1] > 1.33)], sleeve, SLEEVE[1], 1.3, 0.35)
        print(kind, 'unrolled', flush=True)
    tiles['stand'] += 0.45 * blur(tiles['turn'], TALL, 0.010)            # nobody stands quite square: a few long folds run from one shoulder to the other hip
    for n in tiles:
        tiles[n] = tile(tiles[n], dict(legs=LEG[1], stride=LEG[1]).get(n, SLEEVE[1] if 'sleeve' in n else TALL))
    for n, t in tiles.items():
        Image.fromarray(np.uint8(np.clip(t, 0, 1) * 255 + 0.5)).save(os.path.join(WORK, f'tile_{n.replace(" ", "_")}.png'))
    order = [['stand', 'bend'], ['turn', 'reach'], ['legs', 'stride'], ['sleeve stand', 'sleeve reach']]
    sheet = np.concatenate([np.concatenate([tiles[n] for n in row], 1) for row in order])
    Image.fromarray(np.uint8(np.clip(sheet, 0, 1) * 255 + 0.5)).save(OUT, quality=88, subsampling=0, optimize=True)
    print('wrote', OUT, os.path.getsize(OUT))


if __name__ == '__main__':
    main()
