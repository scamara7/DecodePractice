"""Arms and hands closer than the mesh: muscles, veins, tendons, knuckles, nails, and what a glove is sewn from.

    python tools/model/arms.py assets/models

Writes ink.webp (512 x 1024, see ink(); only this one with 'ink' as second argument) and arms.webp (1024 x 2560), made from the skins of the MakeHuman community (CC0, docs/credits/athlete.md) and from drawn
veins, creases and seams. Left arm; the right one is its mirror image. Every pixel of the shader finds its place in it from
where it sits on the body in the bind pose (arm_place, hand_place; the same numbers are in athlete-head.js), so the mesh
needs no texture coordinates and every level of detail shows the same arm.

  x    y     size        shows
  0    0     512 x 1024  the arm unrolled, shoulder at the top: slope around, slope along, open sky
  512  0     512 x 512   back of the hand from above: slope to the fingertips, slope to the thumb, open sky
  512  512   512 x 512   the palm from below
  0    1024  512 x 512   skin of the arm as a factor on the man's own tone, root of half the factor
  0    1536  256 x 256   the same for the back of a light hand, right of it a dark one, below them the palms
  512  1024  512 x 512   glove, back: seams, panels in the second colour, sky
  512  1536  512 x 512   glove, palm: seams, printed grip, sky
  0    2048  512 x 512   the lower leg unrolled, knee at the top: slopes and sky as for the arm; right of it its skin, 512 x 512
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import cg
import parts as PT
from face import SKINS, S1, S2, fill
from helmet import ramp
from rig import B, BIND_P, BIND_R

NRM = S1 + 'mindfront_skin_male_african_middleage/skin_male_african_middleage_NRM.png'
SHOULDER, ELBOW, WRIST = (BIND_P[B[n]] for n in ('upperArmL', 'forearmL', 'handL'))
D0, D1 = (ELBOW - SHOULDER) / np.linalg.norm(ELBOW - SHOULDER), (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
E1 = np.array([0, 0, 1.0]) - (D0 + D1) * (D0 + D1)[2] / ((D0 + D1) @ (D0 + D1))
E1 /= np.linalg.norm(E1)
E2 = np.cross(D0 + D1, E1)
E2 /= np.linalg.norm(E2)
ARM = FROM, TO = -0.30, 0.29
SLOPE = 1.4                # what the arm's cell shows, metres from the elbow; the slope at full scale
KNEE, D2 = BIND_P[B['shinL']], BIND_P[B['footL']] - BIND_P[B['shinL']]
D2 = D2 / np.linalg.norm(D2)
L1 = np.array([0, 0, 1.0]) - D2 * D2[2]
L1 /= np.linalg.norm(L1)
L2 = np.cross(D2, L1)
LEG = (-0.06, 0.36)                               # what the leg's cell shows, metres from the knee
HAND = BIND_R[B['handL']].as_matrix()
HAND_BOX = (-0.030, 0.190, -0.058, 0.098)         # metres in the hand's frame: along the fingers, toward the thumb


def arm_place(p):
    """Angle around the arm (-1..1, 0 = front) and metres along it from the elbow."""
    q = p - ELBOW
    a, b = q @ D0, q @ D1
    k = ramp(a + b, -0.08, 0.08)
    s = a * (1 - k) + b * k
    r = q - s[..., None] * (D0 * (1 - k[..., None]) + D1 * k[..., None])
    return np.arctan2(r @ E2, r @ E1) / np.pi, s


def leg_place(p):
    q = p - KNEE
    s = q @ D2
    r = q - s[..., None] * D2
    return np.arctan2(r @ L2, r @ L1) / np.pi, s


def hand_place(p):
    q = (p - WRIST) @ HAND
    return (q[..., 0] - HAND_BOX[0]) / (HAND_BOX[1] - HAND_BOX[0]), (q[..., 2] - HAND_BOX[2]) / (HAND_BOX[3] - HAND_BOX[2]), q[..., 1]


class Skin:
    """A left limb of the reference body, every quad cut in sixteen, with its place in the skin pictures and what the relief picture says."""

    def __init__(self, leg=False):
        q, fq = PT.QUADS, PT._body['fuv']
        limb = sum(PT.gw(g + 'L') for g in (('thigh', 'shin', 'foot') if leg else ('acro', 'uarm', 'farm1', 'farm2', 'hand')))
        along = PT.shin_along(PT.BODY) + 0.10 if leg else np.where(PT.BODY[:, 0] > 0.13, PT.arm_coord(PT.BODY) + 0.02, -1)
        ok = (limb[q] > 0.3).all(1) & (along[q] > 0).all(1) & (PT.BODY[q][:, :, 0] > 0).all(1)
        q, fq = q[ok], fq[ok]
        n = PT.F.vertex_normals(PT.BODY, PT.BTRI)
        P, T, N = PT.BODY[q], PT._body['uv'][fq], n[q]
        img = np.asarray(Image.open(os.path.join(SKINS, NRM)).convert('RGB'), float) / 127.5 - 1
        g = np.linspace(0, 1, 5)
        w = np.array([[(1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b] for b in g for a in g])
        cell = lambda x: np.einsum('ck,qkd->qcd', w, x)
        self.p, self.t, self.n = (cell(x).reshape(-1, x.shape[-1]) for x in (P, T, N))
        self.n /= np.linalg.norm(self.n, axis=1, keepdims=True)
        a = np.array([5 * j + i for j in range(4) for i in range(4)])
        quad = np.stack([a, a + 1, a + 6, a + 5], 1)
        quads = (quad[None] + 25 * np.arange(len(q))[:, None, None]).reshape(-1, 4)
        self.tri = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
        # the normal map is written along the picture's own axes: carry them over to the body, quad by quad
        e = np.stack([P[:, 1] - P[:, 0], P[:, 3] - P[:, 0]], 1)
        d = np.stack([T[:, 1] - T[:, 0], T[:, 3] - T[:, 0]], 1)
        det = d[:, 0, 0] * d[:, 1, 1] - d[:, 0, 1] * d[:, 1, 0]
        inv = np.stack([np.stack([d[:, 1, 1], -d[:, 0, 1]], 1), np.stack([-d[:, 1, 0], d[:, 0, 0]], 1)], 1) / np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None, None]
        ax = np.einsum('qij,qjd->qid', inv, e)
        ax /= np.maximum(np.linalg.norm(ax, axis=-1, keepdims=True), 1e-9)
        h, wd = img.shape[:2]
        m = np.stack([map_coordinates(gaussian_filter(img[..., k], 1.0), [(1 - self.t[:, 1]) * h - 0.5, self.t[:, 0] * wd - 0.5], order=1) for k in range(3)], 1).reshape(len(q), 25, 3)
        self.g = (-(m[..., 0:1] * ax[:, None, 0] + m[..., 1:2] * ax[:, None, 1]) / np.maximum(m[..., 2:], 0.3)).reshape(-1, 3)      # rise in metres per metre, as a direction on the body

    def raster(self, x, y, z, size, data, facing=None, wrap=False):
        """Draws data (per corner) where x, y (pixels) say; z decides who is on top."""
        W, H = size
        out, top = np.zeros((H, W, data.shape[1])), np.full((H, W), -1e9)
        for t in self.tri if facing is None else self.tri[facing]:
            X, Y = x[t], y[t]
            if wrap and X.max() - X.min() > W / 2:          # round the back of the arm
                X = np.where(X < W / 2, X + W, X)
            i0, i1, j0, j1 = int(np.ceil(X.min() - 0.5)), int(np.floor(X.max() - 0.5)), max(0, int(np.ceil(Y.min() - 0.5))), min(H - 1, int(np.floor(Y.max() - 0.5)))
            den = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2])
            if i1 < i0 or j1 < j0 or abs(den) < 1e-9:
                continue
            px, py = np.meshgrid(np.arange(i0, i1 + 1), np.arange(j0, j1 + 1))
            a = ((Y[1] - Y[2]) * (px + 0.5 - X[2]) + (X[2] - X[1]) * (py + 0.5 - Y[2])) / den
            b = ((Y[2] - Y[0]) * (px + 0.5 - X[2]) + (X[0] - X[2]) * (py + 0.5 - Y[2])) / den
            c = 1 - a - b
            k = (a > -1e-6) & (b > -1e-6) & (c > -1e-6) & (wrap | ((px >= 0) & (px < W)))
            px, py, a, b, c = px[k] % W, py[k], a[k], b[k], c[k]
            h = a * z[t[0]] + b * z[t[1]] + c * z[t[2]]
            k = h > top[py, px]
            px, py, w = px[k], py[k], np.stack([a[k], b[k], c[k]], 1)
            top[py, px] = h[k]
            out[py, px] = w @ data[t]
        return out, top > -1e8


def heights(gx, gy, wrap):
    """The surface that rises by gx from column to column and by gy from row to row, as nearly as there is one."""
    H, W = gx.shape
    n = np.arange(H * W).reshape(H, W)
    if wrap:
        ix, jx, bx = n, np.roll(n, -1, 1), 0.5 * (gx + np.roll(gx, -1, 1))
    else:
        ix, jx, bx = n[:, :-1], n[:, 1:], 0.5 * (gx[:, :-1] + gx[:, 1:])
    i, j = np.r_[ix.ravel(), n[:-1].ravel()], np.r_[jx.ravel(), n[1:].ravel()]
    b, m = np.r_[bx.ravel(), 0.5 * (gy[:-1] + gy[1:]).ravel()], len(i)
    A = coo_matrix((np.r_[np.full(m, -1.0), np.ones(m)], (np.tile(np.arange(m), 2), np.r_[i, j])), (m, H * W)).tocsr()
    return cg(A.T @ A + diags(np.full(H * W, 1e-6)), A.T @ b, maxiter=600)[0].reshape(H, W)


def slopes(img, hit, wrap, limit=3.0):
    """img: rise as a direction on the body and position. Returns the height in metres."""
    mode = 'wrap' if wrap else 'nearest'
    G, p = img[..., :3], img[..., 3:6]
    d = [np.roll(p, -1, k) - np.roll(p, 1, k) for k in (1, 0)]
    out = []
    for e in d:
        e = e * 0.5
        size = np.linalg.norm(e, axis=-1)
        ok = hit & (size < limit * np.median(size[hit]))
        out.append(np.where(ok, np.einsum('ijk,ijk->ij', G, e), 0))
    return heights(*out, wrap)


def sky(h, sizes, k, mode):
    """How much of the sky a hollow still sees."""
    out = np.ones(h.shape)
    for s in sizes:
        out *= np.exp(-k / s * np.maximum(gaussian_filter(h, s, mode=mode) - h, 0))
    return out


def lines(size, paths, over=2):
    """Paths of (points, width) in pixels, drawn soft."""
    im = Image.new('L', (size[0] * over, size[1] * over))
    d = ImageDraw.Draw(im)
    for pts, w in paths:
        t = np.linspace(0, len(pts) - 1, 24 * len(pts))
        c = np.arange(len(pts))
        xy = CubicSpline(c, np.asarray(pts, float) * over)(t) if len(pts) > 2 else np.stack([np.interp(t, c, np.asarray(pts, float)[:, k] * over) for k in (0, 1)], 1)
        d.line([tuple(q) for q in xy], fill=255, width=max(1, round(w * over)), joint='curve')
    return np.asarray(im, float).reshape(size[1], over, size[0], over).mean((1, 3)) / 255


def look(picture, uv, hit, reach):
    """A skin picture seen in a cell, what lies outside the arm filled from its rim."""
    at = [(1 - uv[..., 1]) * picture.shape[0] - 0.5, uv[..., 0] * picture.shape[1] - 0.5]
    q = np.stack([map_coordinates(picture[..., k], at, order=1) for k in range(3)], -1)
    q[~hit] = 0
    q = fill(q, ~hit, reach)
    q[q.sum(-1) <= 0] = np.median(q[hit], 0)
    return q


def ratio(skin, img, hit, wrap):
    """A skin picture as a factor on its own middle tone, the light of its photographer taken out."""
    r = img / np.maximum(np.median(img[hit], 0), 1e-3)
    broad = np.stack([gaussian_filter(r[..., k], 24, mode=('nearest', 'wrap' if wrap else 'nearest')) for k in range(3)], -1)
    return r / np.maximum(broad, 0.05) ** 0.4


# veins of the arm: (angle / pi, metres from the elbow)
VEINS = [([(0.30, -0.24), (0.26, -0.17), (0.20, -0.09), (0.24, -0.03), (0.20, 0.03), (0.30, 0.09), (0.36, 0.16), (0.40, 0.24)], 1.0),
         ([(0.20, 0.03), (0.08, 0.07), (0.02, 0.13), (0.06, 0.20), (0.02, 0.27)], 0.8), ([(0.24, -0.03), (0.06, 0.00), (-0.05, 0.05), (-0.14, 0.12), (-0.12, 0.20)], 0.8),
         ([(0.30, 0.09), (0.46, 0.11), (0.58, 0.17), (0.56, 0.25)], 0.7), ([(0.02, 0.13), (0.14, 0.16), (0.22, 0.22), (0.20, 0.28)], 0.6),
         ([(-0.14, 0.12), (-0.28, 0.15), (-0.36, 0.21)], 0.5), ([(0.58, 0.17), (0.72, 0.19), (0.78, 0.26)], 0.5), ([(0.26, -0.17), (0.36, -0.13), (0.42, -0.07)], 0.5)]
LEG_VEINS = [([(0.62, 0.05), (0.66, 0.11), (0.60, 0.17), (0.66, 0.24), (0.60, 0.33)], 0.8), ([(0.66, 0.11), (0.78, 0.15), (0.80, 0.22)], 0.6), ([(-0.70, 0.08), (-0.62, 0.15), (-0.66, 0.24)], 0.6)]
# middle lines of the fingers in the hand's cell, from the knuckle to the tip, little finger first, thumb last
FINGERS = [((272, 96), (372, 38)), ((305, 146), (452, 106)), ((316, 238), (494, 228)), ((302, 318), (450, 374)), ((186, 372), (264, 478))]


def across(k, t, reach):
    """A short line across finger k at the share t of its length, reach = half its length in pixels."""
    a, b = np.array(FINGERS[k], float)
    d = (b - a) / np.linalg.norm(b - a)
    c, n = a + (b - a) * t, np.array([-d[1], d[0]])
    return [tuple(c - n * reach), tuple(c + d * 2.5), tuple(c + n * reach)]


def unrolled(skin, pictures, leg=False):
    """Relief and skin of the arm or of the lower leg."""
    W, H, FROM, TO, veins, radius = (496, 512, *LEG, LEG_VEINS, 0.055) if leg else (496, 1024, *ARM, VEINS, 0.045)
    a, s = (leg_place if leg else arm_place)(skin.p)
    x, y = (a * 0.5 + 0.5) * W, (s - FROM) / (TO - FROM) * H
    near = np.zeros(len(a))
    img, hit = skin.raster(x, y, near, (W, H), np.c_[skin.g, skin.p, skin.t], wrap=True)
    small = lambda q: q.reshape(H // 2, 2, W // 2, 2, -1).mean((1, 3))
    h = slopes(small(img[..., :6]), small(hit[..., None].astype(float))[..., 0] > 0.99, True)
    h = np.stack([np.interp(np.arange(H), np.arange(0.5, H, 2), c) for c in h.T], 1)
    h = np.stack([np.interp(np.arange(W), np.arange(-0.5, W + 1, 2), np.r_[c[-1], c, c[0]][:W // 2 + 1]) for c in h], 0)
    h -= gaussian_filter(h, (H // 6, 90), mode=('nearest', 'wrap'))
    vein = lines((W, H), [([((p[0] * 0.5 + 0.5) * W, (p[1] - FROM) / (TO - FROM) * H) for p in v], 7 * w) for v, w in veins])
    yy, xx = np.mgrid[0:H, 0:W]
    away = np.minimum(xx, W - xx) / W * 2                           # 0 at the back of the arm, where the elbow is
    back = np.exp(-(away / 0.26) ** 2) * np.exp(-((yy / H * (TO - FROM) + FROM - 0.005) / 0.035) ** 2)
    wob = gaussian_filter(np.random.default_rng(4).normal(0, 1, (H, W)), (3, 14), mode=('nearest', 'wrap'))
    back *= not leg
    crease = np.sin(yy * 0.55 + wob / wob.std() * 1.3) * back
    fine = [look(p, img[..., 6:8], hit, 4.0) for p in pictures]
    detail = sum(q.mean(-1) / gaussian_filter(q.mean(-1), 6, mode=('nearest', 'wrap')) - 1 for q in fine) / len(fine)
    h = h * 1.35 + 0.00065 * gaussian_filter(vein, 2.2, mode=('nearest', 'wrap')) + 0.00016 * crease + 0.0006 * gaussian_filter(np.clip(detail, -0.3, 0.3), 1.0)
    ground = (TO - FROM) / H, radius * 2 * np.pi / W
    gx, gy = np.gradient(np.pad(h, ((0, 0), (1, 1)), 'wrap'), axis=1)[:, 1:-1] / ground[1], np.gradient(h, axis=0) / ground[0]
    rel = np.stack([0.5 + 0.5 * np.clip(gx / SLOPE, -1, 1), 0.5 + 0.5 * np.clip(gy / SLOPE, -1, 1), sky(h, (5, 14, 30), 5000, ('nearest', 'wrap'))], -1)
    tone = sum(ratio(skin, q, hit, True) for q in fine) / len(fine)
    tone *= (1 - 0.30 * back * (1 + 0.5 * crease))[..., None] * [1, 0.94, 0.92]
    tone *= 1 - gaussian_filter(vein, 2.0)[..., None] * [0.10, 0.04, 0.0]
    return rel, tone if leg else tone.reshape(H // 2, 2, W, 3).mean(1)


def hand(skin, pictures, palm):
    N = 512
    x, z, up = hand_place(skin.p)
    n = skin.n @ HAND
    side = -1 if palm else 1
    face = (n[skin.tri][:, :, 1].mean(1) * side > -0.05) & (x[skin.tri].min(1) > -0.3)
    img, hit = skin.raster(x * N, z * N, side * up, (N, N), np.c_[skin.g, skin.p, skin.t], face)
    h = slopes(img, hit, False)
    h -= gaussian_filter(h, 40)
    fine = [look(p, img[..., 6:8], hit, 3.0) for p in pictures]
    detail = np.mean([gaussian_filter(q.mean(-1), 0.7) / gaussian_filter(q.mean(-1), 5) - 1 for q in fine], 0)
    folds = [(across(k, t + o, r), w) for k in range(5) for t, r, w in (((0.36, 12, 2.0), (0.68, 10, 1.6)) if k < 4 else ((0.50, 12, 2.0),)) for o in ((-0.03, 0, 0.03) if not palm else (0, 0.02))]
    crease = gaussian_filter(lines((N, N), folds), 1.0)
    h = h + 0.0011 * gaussian_filter(np.clip(detail, -0.35, 0.35), 0.8) - 0.0005 * crease
    d = (HAND_BOX[1] - HAND_BOX[0]) / N, (HAND_BOX[3] - HAND_BOX[2]) / N
    inside = np.clip(distance_transform_edt(hit) / 5, 0, 1)
    rel = np.stack([0.5 + 0.5 * np.clip(np.gradient(h, axis=1) / d[0] * inside / SLOPE, -1, 1), 0.5 + 0.5 * np.clip(np.gradient(h, axis=0) / d[1] * inside / SLOPE, -1, 1), sky(h, (3, 8, 20), 5000, 'nearest')], -1)
    tones = []
    for q in fine:
        r = q / np.maximum(np.median(pictures[0 if q is fine[0] else 1][PALE].reshape(-1, 3), 0), 1e-3)
        tones.append((np.where(r > 1, 1 + 0.9 * np.tanh((r - 1) / 0.9), r) * (1 - 0.25 * crease)[..., None]).reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3)))
    return rel, tones, hit


def glove(hit, rel, palm):
    """Seams, second colour, sky."""
    N = 512
    rim = distance_transform_edt(hit)
    seam, panel = np.zeros((N, N)), np.zeros((N, N))
    paths = []
    if palm:
        yy, xx = np.mgrid[0:N, 0:N]
        # printed grip: chevrons over the palm and the fingers, bare where the hand folds
        u, v = xx + 0.6 * np.abs((yy - 210) % 44 - 22), yy
        print_ = ramp(np.sin(u * 0.42), -0.10, 0.25)
        fold = lines((N, N), [([(120, 330), (165, 300), (215, 215), (225, 110)], 9), ([(228, 330), (258, 250), (252, 160), (238, 100)], 8)] + [(across(k, t, 15), 8) for k in range(4) for t in (0.06, 0.36, 0.68)])
        panel = print_ * ramp(rim, 7, 10) * ramp(xx, 112, 122) * (1 - gaussian_filter(fold, 1.5) * 1.0)
        paths = [([(105, 330), (150, 330), (190, 352), (222, 352)], 2.2)]
    else:
        paths = [([(150, 118), (215, 116), (262, 112)], 2.0), ([(160, 180), (225, 178), (290, 172)], 2.0), ([(165, 250), (230, 260), (296, 276)], 2.0), ([(132, 330), (172, 344), (205, 352), (236, 352)], 2.2)]
        paths += [(across(k, t, 12), 1.8) for k in range(4) for t in (0.10, 0.36)] + [(across(4, 0.45, 13), 1.8)]
        # the second colour runs over the knuckles and down the fingers
        k = [(p, 15) for p in (FINGERS[0], FINGERS[1], FINGERS[2], FINGERS[3])]
        panel = lines((N, N), [((np.array(a) + (np.array(b) - a) * 0.12, np.array(a) + (np.array(b) - a) * 0.94), w) for (a, b), w in k])
        panel = np.maximum(panel, lines((N, N), [([(236, 84), (246, 160), (258, 240), (240, 330)], 26)])) * (1 - lines((N, N), [([(236, 84), (246, 160), (258, 240), (240, 330)], 9)]))
    edge = np.exp(-((rim - 5.5) / 1.1) ** 2) * ramp(np.mgrid[0:N, 0:N][1], 95, 120)
    seam = np.clip(np.maximum(gaussian_filter(lines((N, N), paths), 0.6) * 1.3, edge * 0.9), 0, 1)
    shade = np.sqrt(np.clip(rel[..., 2], 0, 1)) * (1 - 0.45 * gaussian_filter(seam, 2.0))
    return np.stack([seam, np.clip(panel, 0, 1), shade], -1)


# --- ink ------------------------------------------------------------------------------------------------------------
class Ink:
    """A picture on the skin of the arm, drawn in metres: x around the arm (0 = front, -0.07 = outside), y from the elbow. 0..1 dark."""

    def __init__(self, seed):
        self.W, self.H, self.rng = 496, 1024, np.random.default_rng(seed)
        y, x = np.mgrid[0:self.H, 0:self.W]
        self.x, self.y = ((x + 0.5) / self.W * 2 - 1) * 0.142, FROM + (y + 0.5) / self.H * (TO - FROM)
        self.a = np.zeros((self.H, self.W))

    def local(self, x, y, turn=0.0):
        u, v = (self.x - x + 0.142) % 0.284 - 0.142, self.y - y
        c, s = np.cos(turn), np.sin(turn)
        return u * c + v * s, v * c - u * s

    def add(self, k, dark=1.0):
        self.a = np.maximum(self.a, np.clip(k, 0, 1) * dark)

    def clear(self, k):
        self.a *= 1 - np.clip(k, 0, 1)

    def stroke(self, d, w):
        return ramp(w - np.abs(d), -0.00035, 0.00035)

    def rose(self, x, y, r, turn):
        u, v = self.local(x, y, turn)
        q, t = np.hypot(u, v) / r, np.arctan2(v, u)
        edge = 1 + 0.10 * np.abs(np.sin(2.5 * t)) - 0.05
        self.clear(ramp(edge * 1.05 - q, 0, 0.04))
        for k, (n, s) in enumerate(((5, 1.0), (5, 0.80), (4, 0.60), (3, 0.41), (3, 0.24))):
            e = s * (1 + 0.13 * np.abs(np.sin(n * 0.5 * t + k * 1.1)) - 0.06)
            self.add(self.stroke((q - e) * r, 0.00055))
            self.add(ramp(q, e * 0.60, e) * (q < e) * (0.35 + 0.65 * np.abs(np.cos(n * 0.5 * t + k * 1.1)) ** 2), 0.62)
        for a in (0.6, 2.7, 4.6):
            cu, cv = u - np.cos(a) * r * 1.45, v - np.sin(a) * r * 1.45
            p, h = cu * np.cos(a) + cv * np.sin(a), cv * np.cos(a) - cu * np.sin(a)
            half = 0.30 * r * np.clip(1 - (p / (0.55 * r)) ** 2, 0, 1)
            free = ramp(q - edge * 1.02, 0, 0.03)
            self.add(self.stroke(np.abs(h) - half, 0.0005) * (np.abs(p) < 0.55 * r) * free)
            self.add((np.abs(h) < half) * (0.25 + 0.55 * (h > 0)) * free * (0.6 + 0.4 * np.sin(p / r * 34 + np.abs(h) / r * 40)), 0.75)

    def mandala(self, x, y, r, n):
        u, v = self.local(x, y)
        q, t = np.hypot(u, v) / r, np.arctan2(v, u)
        self.clear(ramp(1.08 - q, 0, 0.05))
        for k, s in enumerate((0.98, 0.74, 0.50, 0.28)):
            e = s * (1 - 0.17 * np.abs(np.sin(n * 0.5 * t + k * np.pi / 2)) ** 1.5)
            self.add(self.stroke((q - e) * r, 0.0006))
            self.add((q < e) * ramp(q, e - 0.10, e), 0.85 if k % 2 else 0.45)
            self.add(self.stroke((q - s * 0.80) * r, 0.0004))
        self.add(self.stroke(np.hypot((q - 0.63) * r, np.sin(n * t) * 0.63 * r / n) - 0.0016, 0.0005))
        self.add(ramp(0.10 - q, 0, 0.02))

    def horn(self, x, y, r, fat, turn, dark=1.0):
        """A crescent with two points."""
        u, v = self.local(x, y, turn)
        k = np.minimum(r - np.hypot(u, v), np.hypot(u - r * fat, v) - r * (1 - 0.35 * fat))
        self.add(ramp(k, 0, 0.0005), dark)

    def band(self, y, h, kind):
        v = self.y - y + 0.003 * np.sin(self.x / 0.142 * np.pi * 2)
        self.clear(np.abs(v) < h * 1.15)
        u = self.x / 0.284
        self.add(self.stroke(np.abs(v) - h, 0.0010))
        if kind == 0:
            self.add(ramp(h * 0.72 - np.abs(v + h * 1.3 * (np.abs((u * 14) % 1 - 0.5) - 0.25) * 2), 0, 0.0005) * (np.abs(v) < h * 0.86))
        elif kind == 1:
            self.add((np.abs((u * 18 + v / h * 0.5) % 1 - 0.5) < 0.24) * (np.abs(v) < h * 0.8))
        else:
            self.add(ramp(0.5 - np.abs((u * 12) % 1 - 0.5) * 1.0 - np.abs(v) / h * 0.45, 0.10, 0.14) * (np.abs(v) < h))

    def smoke(self, y0, y1, dark):
        n = gaussian_filter(self.rng.normal(0, 1, self.a.shape), (17, 12), mode=('nearest', 'wrap'))
        n /= n.std()
        m = gaussian_filter(self.rng.normal(0, 1, self.a.shape), (5, 4), mode=('nearest', 'wrap'))
        k = ramp(n + 0.35 * m / m.std(), -0.1, 1.3) * ramp(self.y, y0, y0 + 0.03) * (1 - ramp(self.y, y1 - 0.03, y1))
        self.a = np.maximum(self.a, k * dark)

    def script(self, x, y, length, turn, size):
        """Handwriting nobody can read."""
        n = int(length / size * 1.5)                              # letters, a gap after every fifth or so
        each = np.stack([self.rng.uniform(0.5, 1.0, n) * np.where(self.rng.uniform(0, 1, n) < 0.22, 2.0, 1), self.rng.uniform(0.7, 1.4, n)], 1)
        gaps = np.cumsum(self.rng.integers(4, 8, n))
        each[gaps[gaps < n]] = [0.04, 1.2]
        k = np.linspace(0, n - 1e-6, n * 24)
        high, wide = each[k.astype(int)].T
        px = np.cumsum(wide) / wide.sum() * length + 0.36 * size * np.sin(k * 2 * np.pi + 0.8)
        py = size * np.sin(k * 2 * np.pi) * np.convolve(high, np.ones(9) / 9, 'same')
        im = Image.new('L', (self.W * 3, self.H * 3))
        c, s = np.cos(turn), np.sin(turn)
        X, Y = x + px * c - py * s, y + px * s + py * c
        ImageDraw.Draw(im).line([((a / 0.284 + 0.5) * self.W * 3, (b - FROM) / (TO - FROM) * self.H * 3) for a, b in zip(X, Y)], fill=255, width=4, joint='curve')
        self.add(np.asarray(im, float).reshape(self.H, 3, self.W, 3).mean((1, 3)) / 255 * 1.4)


def ink():
    """Three arms full: a sleeve of roses and rosettes in smoke, bold horns, and single pieces."""
    k = Ink(7)
    k.smoke(-0.30, 0.235, 0.55)
    for x, y, r, t in ((-0.080, -0.105, 0.036, 0.4), (0.030, -0.055, 0.028, 2.0), (-0.030, 0.050, 0.030, 1.1), (-0.125, 0.010, 0.026, 3.0), (0.085, 0.030, 0.026, 0.2), (-0.095, 0.135, 0.024, 5.0), (0.010, 0.150, 0.022, 2.5), (0.110, -0.120, 0.030, 4.0)):
        k.rose(x, y, r, t)
    k.mandala(-0.050, -0.215, 0.052, 12)
    k.mandala(0.075, 0.110, 0.027, 10)
    k.mandala(-0.045, 0.205, 0.022, 8)
    b = Ink(9)
    for y, m, n in ((-0.19, 1.15, 4), (-0.10, 0.9, 4), (0.075, 0.9, 3), (0.140, 0.6, 5)):
        for i in range(n):
            x, z, s = -0.142 + 0.284 * (i + b.rng.uniform(-0.18, 0.18)) / n, y + b.rng.uniform(-0.018, 0.018), 1 if (i + (n > 3) * (y > -0.15)) % 2 else -1
            for r, fat, o, turn in ((0.044, 0.30, (0, 0), 0.5), (0.034, 0.26, (0.016, 0.006), 0.9), (0.021, 0.40, (-0.014, -0.024), 2.4), (0.014, 0.34, (0.020, -0.030), -0.6)):
                b.horn(x + o[0] * m * s, z + o[1] * m, r * m, fat, s * (turn + b.rng.uniform(-0.35, 0.35)) + (1.57 if s < 0 else 0))
    b.band(0.195, 0.008, 2)
    p = Ink(11)
    p.band(-0.105, 0.012, 0)
    p.band(-0.075, 0.005, 1)
    p.mandala(-0.075, 0.075, 0.034, 9)
    p.script(-0.055, 0.135, 0.085, 1.45, 0.0075)
    p.script(0.070, 0.045, 0.150, 1.60, 0.0085)
    p.script(0.052, 0.050, 0.110, 1.60, 0.0070)
    p.rose(0.010, -0.170, 0.036, 1.0)
    p.rose(-0.085, -0.185, 0.030, 2.0)
    q = np.stack([gaussian_filter(np.clip(i.a, 0, 1), 0.7) for i in (k, b, p)], -1)
    return np.concatenate([q[:, -8:], q, q[:, :8]], 1)


PALE = (slice(1850, 1910), slice(1290, 1350))      # plain skin of the back of the hand in the 2048 pictures


def main(folder):
    save = lambda name, q, **kw: (Image.fromarray(np.round(np.clip(q, 0, 1) * 255).astype(np.uint8)).save(os.path.join(folder, name), method=6, **kw), print(name, q.shape, os.path.getsize(os.path.join(folder, name))))
    save('ink.webp', ink(), quality=72)
    if 'ink' in sys.argv:
        return
    skin = Skin()
    load = lambda f: (np.asarray(Image.open(os.path.join(SKINS, f)).convert('RGB').resize((2048, 2048)), float) / 255) ** 2.2
    light, dark = load(S2 + 'middleage_caucasian_male/middleage_lightskinned_male_diffuse.png'), load(S1 + 'mindfront_skin_male_african_middleage/skin_male_african_middleage.png')
    out = np.zeros((2560, 1024, 3))
    rel, tone = unrolled(skin, [light, dark])
    round_ = lambda q: np.concatenate([q[:, -8:], q, q[:, :8]], 1)      # the picture goes on past the seam at the back of the arm
    out[:1024, :512] = round_(rel)
    out[1024:1536, :512] = round_(np.sqrt(np.clip(tone / 2, 0, 1)))
    rel, tone = unrolled(Skin(True), [light, dark], True)
    out[2048:, :512], out[2048:, 512:] = round_(rel), round_(np.sqrt(np.clip(tone / 2, 0, 1)))
    for k, palm in enumerate((False, True)):
        rel, tones, hit = hand(skin, [light, dark], palm)
        out[512 * k:512 * k + 512, 512:] = rel
        out[1024 + 512 * k:1536 + 512 * k, 512:] = glove(hit, rel, palm)
        for j, t in enumerate(tones):
            out[1536 + 256 * k:1792 + 256 * k, 256 * j:256 * j + 256] = np.sqrt(np.clip(t / 2, 0, 1))
    save('arms.webp', out, quality=90)


if __name__ == '__main__':
    main(sys.argv[1])
