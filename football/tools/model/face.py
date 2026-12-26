"""Twelve different men: the shape of their heads, their skin and their hair.

    python tools/model/face.py assets/models

Writes three pictures, all made from CC0 material of the MakeHuman community (docs/credits/athlete.md):
faces.webp  one cell per man, the head unrolled around its middle (see unroll()): his skin as a factor on his own tone,
            half brightness = unchanged; brows, lashes, lids, lips, wrinkles and pores are in it
hair.webp   the same view, three cells for all men: beards (stubble, full, round the mouth), hair on the head (short all
            over, faded at the sides, sparse), and the fine shape of lids, lips and nose as a tilt of the normal
heads.webp  no picture but numbers: how every vertex of the head moves from the head in athlete.bin to his (upper row of
            each pair) and the normal there (lower row). Column = the vertex number in the paint coordinate v; the first
            two columns move the eyes. The last row is the open sky each vertex sees when the head is bare.
"""
import os
import sys
import numpy as np
import bpy  # noqa: F401  (brings mathutils with it)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
import body
import field as F
import mh
import parts as PT
from helmet import ramp

SKINS = os.environ.get('SKINS', '/tmp/claude-0/s/702652787206/scratchpad/athlete/dl')
REACH = 0.032                                    # metres that the numbers 1..255 of heads.webp cover to each side
CELL, COLS, ROWS = 512, 4, 3
TOP, BOTTOM, AXIS, BEND = 1.866, 1.610, 0.020, 2.7      # what a cell shows; the same numbers are in athlete-head.js

S1, S2 = 'skins02/skins/', 'system/skins/'
# race: shares of african, caucasian, asian. brow: thickness. ref: how dark his skin picture is meant to be read.
MEN = [
    dict(race=(1.0, 0, 0), skin=S1 + 'mindfront_skin_male_african_middleage/skin_male_african_middleage.png', brow=1.0,
         to={'head/head-oval': 0.5, 'nose/nose-scale-horiz-incr': 0.4, 'cheek/{s}-cheek-bones-incr': 0.5, 'chin/chin-prominent-incr': 0.3}),
    dict(race=(0.85, 0.15, 0), skin=S2 + 'young_african_male/young_darkskinned_male_diffuse.png', brow=0.9,
         to={'head/head-square': 0.7, 'chin/chin-width-incr': 0.6, 'nose/nose-flaring-incr': 0.5, 'mouth/mouth-lowerlip-volume-incr': 0.4, 'eyebrows/eyebrows-trans-down': 0.4}),
    dict(race=(0.9, 0, 0.1), skin=S2 + 'middleage_african_male/middleage_darkskinned_male_diffuse.png', brow=1.2,
         to={'head/head-round': 0.6, 'head/head-fat-incr': 0.7, 'nose/nose-scale-horiz-incr': 0.8, 'nose/nose-volume-incr': 0.5, 'chin/chin-height-decr': 0.4, 'mouth/mouth-scale-horiz-incr': 0.4}),
    dict(race=(0.8, 0.2, 0), skin=S2 + 'old_african_male/old_darkskinned_male_diffuse.png', brow=1.1,
         to={'head/head-rectangular': 0.8, 'nose/nose-hump-incr': 0.4, 'nose/nose-scale-vert-incr': 0.5, 'chin/chin-height-incr': 0.5, 'cheek/{s}-cheek-volume-decr': 0.6, 'eyes/{s}-eye-bag-incr': 0.5, 'head/head-age-incr': 0.35}),
    dict(race=(0.6, 0.4, 0), skin=S1 + 'mindfront_skin_male_african_middleage/skin_male_african_middleage.png', brow=1.3,
         to={'head/head-diamond': 0.6, 'nose/nose-width2-decr': 0.5, 'nose/nose-point-down': 0.4, 'chin/chin-triangle': 0.5, 'eyes/{s}-eye-height2-decr': 0.5, 'mouth/mouth-scale-horiz-decr': 0.3}),
    dict(race=(0.25, 0.1, 0.65), skin=S1 + 'onlytheghosts_old_eurasian_male/old_eurasian_male_diffuse.png', brow=1.2,
         to={'head/head-round': 0.5, 'head/head-fat-incr': 0.6, 'head/head-scale-horiz-incr': 0.4, 'nose/nose-scale-horiz-incr': 0.6, 'chin/chin-width-incr': 0.7, 'neck/neck-double-incr': 0.4}),
    dict(race=(0, 1.0, 0), skin=S1 + 'jartur69_middleage_slavic_male_with_genitals_and_beard/Jartur_mid_old_Slavic_Male_with_Genitals_and_Beard_lsdif_lighter.png', brow=1.2,
         to={'head/head-square': 0.6, 'chin/chin-prominent-incr': 0.5, 'chin/chin-cleft-incr': 0.6, 'nose/nose-hump-incr': 0.5, 'eyebrows/eyebrows-trans-down': 0.5}),
    dict(race=(0, 1.0, 0), skin=S1 + 'jartur69_old_slavic_male_with_genitals_and_beard/Jartur_old_Slavic_Male_with_Genitals_and_beard_lsdif.png', brow=1.5,
         to={'head/head-rectangular': 0.7, 'nose/nose-scale-depth-incr': 0.6, 'nose/nose-scale-vert-incr': 0.4, 'cheek/{s}-cheek-volume-decr': 0.7, 'forehead/forehead-scale-vert-incr': 0.4, 'head/head-age-incr': 0.4}),
    dict(race=(0.1, 0.9, 0), skin=S2 + 'middleage_caucasian_male/middleage_lightskinned_male_diffuse.png', brow=1.0,
         to={'head/head-triangular': 0.6, 'nose/nose-greek-incr': 0.6, 'nose/nose-scale-horiz-decr': 0.4, 'chin/chin-jaw-drop-incr': 0.4, 'mouth/mouth-scale-horiz-incr': 0.4, 'eyes/{s}-eye-trans-in': 0.4}),
    dict(race=(0, 0.95, 0.05), skin=S2 + 'young_caucasian_male/young_lightskinned_male_diffuse.png', brow=0.8,
         to={'head/head-oval': 0.6, 'nose/nose-point-up': 0.5, 'nose/nose-curve-concave': 0.4, 'cheek/{s}-cheek-bones-incr': 0.4, 'chin/chin-height-decr': 0.2}),
    dict(race=(0.15, 0.6, 0.25), skin=S2 + 'young_asian_male/young_lightskinned_male_diffuse3.png', brow=1.4,
         to={'head/head-invertedtriangular': 0.5, 'nose/nose-hump-incr': 0.6, 'nose/nose-volume-incr': 0.3, 'mouth/mouth-lowerlip-volume-incr': 0.3, 'chin/chin-prominent-incr': 0.4}),
    dict(race=(0, 1.0, 0), skin=S1 + 'toigo_light_skin_male_freckles/young_lightskinned_male_diffuse_Freckles.png', brow=1.0,
         to={'head/head-round': 0.5, 'head/head-fat-incr': 0.5, 'nose/nose-volume-incr': 0.5, 'nose/nose-point-width-incr': 0.6, 'chin/chin-width-incr': 0.5, 'cheek/{s}-cheek-volume-incr': 0.5}),
]


# --- shapes ---------------------------------------------------------------------------------------------------------
def raw_head(race, to):
    h = mh.Human().macro(muscle=1.0, weight=0.60, height=0.6, proportions=0.6, race=dict(zip(('african', 'caucasian', 'asian'), race)))
    h.add('neck/measure-neck-circ-incr', 0.35)
    for name, w in to.items():
        h.both(name, w) if '{s}' in name else h.add(name, w)
    return h.verts()


def shapes():
    """Offsets of all body vertices and of the two eyes for every man, metres in the bind pose: (men, 13380, 3), (men, 2, 3)."""
    ref = raw_head((0.55, 0.35, 0.10), {})
    lo, hi = ref[:body.NB, 1].min(), ref[:body.NB, 1].max()
    k = 1.875 / (hi - lo)
    at = (ref[:body.NB] - [0, lo, 0]) * k + [0, 0.005, -0.024]
    skull = (at[:, 1] > 1.78) & (at[:, 2] < 0.10)
    eye = [mh.Human().vgroups['helper-%s-eye' % s] for s in 'lr']
    y = PT.BODY[:, 1]
    fade = (ramp(y + 0.35 * np.maximum(PT.BODY[:, 2], 0), 1.585, 1.665) * (1 - 0.45 * ramp(y, 1.800, 1.865)))[:, None]
    out, eyes = [], []
    for m in MEN:
        d = (raw_head(m['race'], m['to']) - ref) * k
        move = np.median(d[:body.NB][skull], 0) * [0, 1, 1]
        out.append((d[:body.NB] - move) * fade)
        eyes.append([d[e].mean(0) - move for e in eye])
    return np.array(out), np.array(eyes)


def smooth_normals(v):
    return F.vertex_normals(v, PT.BTRI)


# --- the unrolled view ----------------------------------------------------------------------------------------------
def unroll(p):
    """Where a point of the reference head lies in a cell, 0..1 from the top left; more room for the face than for the back."""
    t = np.arctan2(p[..., 0], p[..., 2] - AXIS) / np.pi
    return 0.5 + 0.5 * np.sign(t) * (1 - (1 - np.abs(t)) ** BEND), (TOP - p[..., 1]) / (TOP - BOTTOM)


def rays(n):
    """For every pixel of an n x n cell: angle and height."""
    c = (np.arange(n) + 0.5) / n
    s = 2 * c - 1
    return np.meshgrid(np.sign(s) * (1 - (1 - np.abs(s)) ** (1 / BEND)) * np.pi, TOP - c * (TOP - BOTTOM))


class View:
    """The reference head seen from all around: for every pixel the triangle and the place in it."""

    def __init__(self, n):
        self.n = n
        q, fq = PT.QUADS, PT._body['fuv']
        tri, tuv = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.concatenate([fq[:, [0, 1, 2]], fq[:, [0, 2, 3]]])
        ok = (PT.BODY[tri][:, :, 1] > 1.56).all(1) & (tri[:, 0] != tri[:, 2])
        self.tri, self.tuv = tri[ok], tuv[ok]
        bvh = BVHTree.FromPolygons([Vector(p) for p in PT.BODY], self.tri.tolist())
        self.angle, self.y = rays(n)
        self.k, self.w = np.full((n, n), -1), np.zeros((n, n, 3))
        self.p = np.zeros((n, n, 3))
        for j in range(n):
            for i in range(n):
                a, y = self.angle[j, i], self.y[j, i]
                d = np.array([np.sin(a), 0, np.cos(a)])
                p, _, k, _ = bvh.ray_cast(Vector(np.array([0, y, AXIS]) + d * 0.3), Vector(-d), 0.4)
                if k is not None:
                    self.k[j, i], self.p[j, i] = k, p
        A, B, D = (PT.BODY[self.tri[self.k, c]] for c in range(3))
        e0, e1, e2 = B - A, D - A, self.p - A
        dot = lambda a, b: np.einsum('ijk,ijk->ij', a, b)
        den = dot(e0, e0) * dot(e1, e1) - dot(e0, e1) ** 2
        s = (dot(e1, e1) * dot(e2, e0) - dot(e0, e1) * dot(e2, e1)) / den
        t = (dot(e0, e0) * dot(e2, e1) - dot(e0, e1) * dot(e2, e0)) / den
        self.w = np.stack([1 - s - t, s, t], -1)
        # what lies behind an eyeball is no skin
        eye = [mh.Human().vgroups['helper-%s-eye' % s] for s in 'lr']
        self.hit = self.k >= 0
        self.eye = np.zeros((n, n), bool)
        for c in EYES:
            q = self.p - c
            self.eye |= (np.hypot(q[..., 0], q[..., 1]) < 0.024) & (np.linalg.norm(q, axis=-1) < EYE_R * 1.02)

    def texture(self, uv, img):
        """A MakeHuman skin picture seen in this view (linear light)."""
        at = np.einsum('ijk,ijkl->ijl', self.w, uv[self.tuv[self.k]])
        h, w = img.shape[:2]
        c = [(1 - at[..., 1]) * h - 0.5, at[..., 0] * w - 0.5]
        return np.stack([map_coordinates(img[..., k], c, order=1, mode='nearest') for k in range(3)], -1)


EYES, EYE_R = np.array([[0.03039, 1.76732, 0.10942], [-0.03039, 1.76732, 0.10942]]), 0.01526


def fill(img, bad, reach=3.0):
    """Replaces the bad pixels by what lies around them."""
    ok = (~bad).astype(float)
    out = img.copy()
    for s in (reach, reach * 3, reach * 10):
        w = gaussian_filter(ok, s)
        est = np.stack([gaussian_filter(img[..., k] * ok, s) for k in range(img.shape[-1])], -1) / np.maximum(w, 1e-6)[..., None]
        m = bad & (w > 0.02)
        out[m] = est[m]
        bad = bad & ~m
    return out


# --- skin -----------------------------------------------------------------------------------------------------------
def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x < 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


class Strokes:
    """Single hairs, drawn at three times the size of a cell. Positions on the reference head in metres, one side; mirrored."""

    def __init__(self, view, seed):
        from PIL import ImageDraw
        self.o, self.rng, self.view = 3, np.random.default_rng(seed), view
        self.im = Image.new('L', (CELL * self.o,) * 2)
        self.draw = ImageDraw.Draw(self.im)

    def lines(self, a, y, da, dy, width, alpha):
        """From (angle, height) by a step (metres along the skin, metres up)."""
        r = 0.095
        n = CELL * self.o
        to = lambda a, y: (0.5 + 0.5 * np.sign(a) * (1 - (1 - np.minimum(np.abs(a) / np.pi, 1)) ** BEND)) * n, lambda a, y: (TOP - y) / (TOP - BOTTOM) * n
        for m in (1, -1):
            j = self.rng.normal(0, 1, (len(a), 2))
            x0, y0 = to[0](m * a, y), to[1](a, y)
            bend = 0.18 * self.rng.normal(0, 1, len(a))
            xm, ym = to[0](m * (a + (0.5 * da - bend * dy) / r), 0), to[1](0, y + 0.5 * dy + bend * da)
            x1, y1 = to[0](m * (a + da / r), 0), to[1](0, y + dy)
            for k in range(len(a)):
                self.draw.line([(x0[k], y0[k]), (xm[k], ym[k]), (x1[k], y1[k])], fill=int(alpha[k]), width=int(max(1, width[k])))

    def cell(self, blur=0.5):
        a = gaussian_filter(np.asarray(self.im, np.float32) / 255, blur)
        return a.reshape(CELL, self.o, CELL, self.o).mean((1, 3))


def brows(view, thick, seed):
    st = Strokes(view, seed)
    n = int(270 * thick)
    t = st.rng.beta(1.1, 1.35, n)
    # inner end, arch, outer end: flat and heavy, a little closer to the eye than on a painted face
    x = np.interp(t, [0, 0.35, 0.68, 1], [0.0115, 0.0265, 0.0425, 0.0570])
    y = np.interp(t, [0, 0.35, 0.68, 1], [1.7835, 1.7855, 1.7868, 1.7822]) - 0.0010
    half = np.interp(t, [0, 0.2, 0.6, 1], [0.0032, 0.0042, 0.0036, 0.0020]) * (0.75 + 0.25 * thick)
    y = y + half * np.clip(st.rng.normal(0, 0.62, n), -1.4, 1.4)
    ang = np.radians(np.interp(t, [0, 0.12, 0.4, 0.7, 1], [78, 52, 24, 4, -16]) + st.rng.normal(0, 15, n))
    size = np.interp(t, [0, 0.3, 1], [0.0045, 0.0070, 0.0058]) * st.rng.uniform(0.5, 1.2, n)
    a = np.arcsin(np.clip(x / 0.112, -1, 1))
    st.lines(a, y, np.cos(ang) * size, np.sin(ang) * size, np.full(n, 1), st.rng.uniform(70, 215, n))
    return np.clip(gaussian_filter(st.cell(), 0.45) * 1.75, 0, 0.92)


def skin(view, uv, m, seed):
    img = np.asarray(Image.open(os.path.join(SKINS, m['skin'])).convert('RGB'), float) / 255
    tex = view.texture(uv, img ** 2.2)
    from scipy.ndimage import binary_dilation
    tex = fill(tex, binary_dilation(view.eye | ~view.hit, iterations=3))
    x, y = view.p[..., 0], view.p[..., 1]
    ref = ((np.abs(x) < 0.056) & (np.abs(x) > 0.030) & (y > 1.716) & (y < 1.744)) | ((np.abs(x) < 0.030) & (y > 1.797) & (y < 1.815))
    tone = np.median(tex[ref & view.hit & (view.p[..., 2] > 0.05)], 0)
    r = tex / tone
    # the broad shading of the picture belongs to its photographer's lamps: keep half of it
    broad = np.stack([gaussian_filter(r[..., k], 40) for k in range(3)], -1)
    r = r / np.maximum(broad, 0.05) ** 0.55
    r = np.clip(r, 0.02, 2)
    b = brows(view, m['brow'], seed)[..., None]
    r = r * (1 - b) + np.array([0.20, 0.16, 0.15]) * b
    # lashes: a dark line where the upper lid meets the eye, a faint one below
    e = view.eye.astype(np.float32)
    up = np.clip(np.roll(e, -3, 0) - e, 0, 1), np.clip(np.roll(e, 3, 0) - e, 0, 1)
    lash = np.clip(gaussian_filter(up[0], 0.9) * 1.1 + gaussian_filter(up[1], 0.9) * 0.45, 0, 0.9)[..., None]
    return r * (1 - lash) + 0.10 * lash


def beards(view):
    """Stubble, a full beard, hair round the mouth."""
    a, y = np.abs(view.angle), view.y
    cheek = np.interp(a, [0, 0.22, 0.32, 0.55, 0.85, 1.10, 1.32, 1.42], [1.679, 1.680, 1.6990, 1.6985, 1.7060, 1.7300, 1.7700, 1.7850])
    neck = np.interp(a, [0, 0.5, 0.9, 1.25, 1.45], [1.6330, 1.6360, 1.6450, 1.6640, 1.7000])
    lip = np.interp(a, [0, 0.10, 0.20, 0.27], [1.7042, 1.7050, 1.7020, 1.6955])      # upper edge of the lip
    nose = np.interp(a, [0, 0.10, 0.24, 0.34], [1.7105, 1.7118, 1.7105, 1.7025])
    side = np.interp(y, [1.66, 1.700], [0.285, 0.246])                               # how far the mouth reaches
    wob = gaussian_filter(np.random.default_rng(3).normal(0, 1, y.shape), 3)
    wob *= 0.0009 / wob.std()
    jaw = ramp(cheek + wob - y, 0, 0.0040) * ramp(y - neck + wob, 0, 0.0060) * ramp(1.50 - a, 0, 0.06)
    mouth = ramp(side - a, 0, 0.03) * ramp(y - 1.6845, -0.001, 0.001)
    jaw *= 1 - mouth
    tash = ramp(nose - y + wob * 0.4, 0, 0.0012) * ramp(y - lip + wob * 0.4, -0.0004, 0.0010) * ramp(0.330 - a, 0, 0.05)
    full = np.maximum(jaw, tash)
    ring = np.maximum(jaw * ramp(0.40 - a + wob * 8, 0, 0.05), tash)
    out = []
    for kind, (mask, n, size, width, light) in enumerate(((full, 15000, 0.0011, 1, (60, 150)), (full, 17000, 0.0052, 2, (50, 190)), (ring, 7000, 0.0046, 2, (50, 190)))):
        st = Strokes(view, 20 + kind)
        w = (mask * np.clip(np.gradient(view.angle, axis=1), 0, 0.02))[:, CELL // 2:].ravel()      # as many hairs per square centimetre everywhere
        k = st.rng.choice(len(w), n, p=w / w.sum())
        j, i = np.unravel_index(k, (CELL, CELL // 2))
        aa, yy = view.angle[j, i + CELL // 2] + st.rng.normal(0, 0.004, n), view.y[j, i] + st.rng.normal(0, 0.0003, n)
        d = np.radians(st.rng.normal(-84, 26, n))
        z = size * st.rng.uniform(0.5, 1.2, n)
        keep = aa > 0
        st.lines(aa[keep], yy[keep], (np.cos(d) * z)[keep], (np.sin(d) * z)[keep], np.full(keep.sum(), width), st.rng.uniform(*light, keep.sum()))
        c = st.cell(0.7)
        out.append(np.clip(c * (0.9 if kind == 0 else 1.0) + (0 if kind == 0 else 0.30) * gaussian_filter(mask, 1.2), 0, 1) * (gaussian_filter(mask, 2.0) > 0.02))
    return np.stack(out, -1)


def scalp(view):
    """Hair on the head: short all over, faded toward ears and nape, thin and receding."""
    a, y = np.abs(view.angle), view.y
    rng = np.random.default_rng(5)
    wob = gaussian_filter(rng.normal(0, 1, y.shape), 2.5)
    wob *= 0.0009 / wob.std()
    line = np.interp(a, [0, 0.40, 0.62, 0.72, 0.95, 1.12, 1.20, 1.34, 1.42, 1.55, 1.90, 2.10, 2.40, np.pi], [1.8350, 1.8365, 1.8380, 1.8260, 1.8120, 1.8000, 1.7760, 1.7560, 1.7540, 1.7950, 1.7900, 1.7300, 1.6880, 1.6740])
    edge = ramp(y - line + wob, -0.0008, 0.0022)
    low = np.interp(a, [0, 0.62, 0.95, 1.30, 1.9, 2.4, np.pi], [1.70, 1.70, 1.780, 1.768, 1.752, 1.728, 1.722])
    fade = edge * (0.06 + 0.94 * ramp(y, low, low + 0.050))
    back = line + np.interp(a, [0, 0.3, 0.6, 0.9, 1.2], [0.012, 0.020, 0.040, 0.022, 0])
    thin = ramp(y - back + wob * 2, -0.004, 0.014) * 0.6
    out = []
    for kind, (mask, n, base) in enumerate(((edge, 30000, 0.55), (fade, 30000, 0.50), (thin, 15000, 0.25))):
        st = Strokes(view, 40 + kind)
        w = (mask * np.clip(np.gradient(view.angle, axis=1), 0, 0.03))[:, CELL // 2:].ravel()
        j, i = np.unravel_index(st.rng.choice(len(w), n, p=w / w.sum()), (CELL, CELL // 2))
        aa, yy = view.angle[j, i + CELL // 2] + st.rng.normal(0, 0.003, n), view.y[j, i] + st.rng.normal(0, 0.0003, n)
        d = np.radians(np.interp(aa, [0, 0.7, 1.2, np.pi], [80, 60, -70, -88]) + st.rng.normal(0, 24, n))      # forward at the front, down at the sides
        z = 0.0030 * st.rng.uniform(0.5, 1.2, n)
        keep = aa > 0
        st.lines(aa[keep], yy[keep], (np.cos(d) * z)[keep], (np.sin(d) * z)[keep], np.full(keep.sum(), 2), st.rng.uniform(50, 200, keep.sum()))
        out.append(np.clip(st.cell(0.7) + base * gaussian_filter(mask, 0.8) ** 1.5, 0, 1) * (gaussian_filter(mask, 1.5) > 0.02))
    return np.stack(out, -1)


def relief(view):
    """What the thinned mesh loses: the normal of the full head against a softened one, as tilt around the head and upward."""
    n = smooth_normals(PT.BODY)
    fine = np.einsum('ijk,ijkl->ijl', view.w, n[view.tri[view.k]])
    fine = fill(fine / np.maximum(np.linalg.norm(fine, axis=-1, keepdims=True), 1e-6), view.eye | ~view.hit)
    broad = np.stack([gaussian_filter(fine[..., k], 9) for k in range(3)], -1)
    broad /= np.maximum(np.linalg.norm(broad, axis=-1, keepdims=True), 1e-6)
    d = fine - broad * np.einsum('ijk,ijk->ij', fine, broad)[..., None]
    side = np.stack([broad[..., 2], 0 * broad[..., 0], -broad[..., 0]], -1)
    side /= np.maximum(np.linalg.norm(side, axis=-1, keepdims=True), 1e-6)
    up = np.cross(broad, side)
    t = [np.einsum('ijk,ijk->ij', d, v) for v in (side, up)]
    return np.stack([0.5 + 0.5 * np.clip(gaussian_filter(q, 0.7), -1, 1) for q in t] + [np.full(t[0].shape, 0.5)], -1)


def numbers(levels):
    """heads.webp: see the top of this file."""
    from scipy.spatial import cKDTree
    off, eyes = shapes()
    v = np.concatenate([l[0] for l in levels])
    tree = cKDTree(PT.BODY)
    d, i = tree.query(v, k=6)
    w = np.exp(-(d / 0.0022) ** 2) + 1e-9 * (d == d[:, :1])
    w /= w.sum(1, keepdims=True)
    own = F.vertex_normals(PT.BODY, PT.BTRI)
    at = np.einsum('ij,ijk->ik', w, own[i])
    w = w * np.clip(np.einsum('ijk,ik->ij', own[i], at), 0.02, 1) ** 2      # not from the other lip or the other side of an ear
    w /= w.sum(1, keepdims=True)
    img = np.zeros((len(MEN) * 2 + 1, len(v) + 2, 3))
    from export import occlusion
    img[-1, 2:] = occlusion(v, at / np.linalg.norm(at, axis=1, keepdims=True), (PT.BODY, PT.BTRI))[:, None] * 255
    for m in range(len(MEN)):
        n = smooth_normals(PT.BODY + off[m])
        img[m * 2, 2:] = np.einsum('ij,ijk->ik', w, off[m][i]) / REACH * 127 + 128
        img[m * 2, :2] = eyes[m] / REACH * 127 + 128
        q = np.einsum('ij,ijk->ik', w, n[i])
        img[m * 2 + 1, 2:] = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9) * 127 + 128
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


def main(folder):
    uv = PT._body['uv']
    view = View(CELL)
    sheet = np.zeros((ROWS * CELL, COLS * CELL, 3))
    for k, m in enumerate(MEN):
        sheet[k // COLS * CELL:(k // COLS + 1) * CELL, k % COLS * CELL:(k % COLS + 1) * CELL] = skin(view, uv, m, 100 + k)
    save = lambda name, a, **kw: (Image.fromarray(a).save(os.path.join(folder, name), method=6, **kw), print(name, a.shape, os.path.getsize(os.path.join(folder, name))))
    save('faces.webp', np.round(srgb(sheet / 2) * 255).astype(np.uint8), quality=86)
    save('hair.webp', np.round(np.concatenate([beards(view), scalp(view), relief(view)], 1) * 255).astype(np.uint8), quality=88)
    save('heads.webp', numbers(PT.cached('head').levels), lossless=True, exact=True)


if __name__ == '__main__':
    main(sys.argv[1])
