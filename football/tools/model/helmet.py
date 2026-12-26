"""The helmet: shell, pads, face masks, chin strap and hardware. An original design, no maker's shape.

The shell is one smooth form (skin(): polynomials only, so that athlete-head.js can work out the same normal in every
pixel and lamps draw clean dots on it at any size) with everything that breaks it up as a height on top (relief()):
ridges, bumpers, vents, the ear hole, screws. The mesh carries only what shows in the outline; relief, dirt in corners and
marks of old hits go into two pictures, assets/models/helmet-relief.webp and helmet-marks.webp:

    python tools/model/helmet.py assets/models

Pictures are laid out as a stereographic view from his left ear (see place()), the right side is the mirror image.
All positions are in the bind pose, where the head bone is upright: head joint at rig.REST['head'].
"""
import os
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
import field as F
from body import WORK

STEP = 0.0016
LO, HI = (-0.146, 1.612, -0.150), (0.146, 1.934, 0.196)
C = np.array([0, 1.772, 0.027])
WALL = 0.0050                                   # thickness of the shell

# Half axes of the smooth form: side, up, down, front, back; how much the nape tucks in; how square the corners are.
# The same numbers are in athlete-head.js.
AX, UP, DOWN, FRONT, BACK, NAPE, SQUARE = 0.1200, 0.1440, 0.250, 0.1365, 0.1400, 52.0, 0.20


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _form(X, Y, Z):
    """f = 1 on the smooth skin, and its gradient."""
    x, y, z = np.abs(X), Y - C[1], Z - C[2]
    tu, tf = np.clip(y / 0.06 + 0.5, 0, 1), np.clip(z / 0.06 + 0.5, 0, 1)
    su, sf = tu * tu * (3 - 2 * tu), tf * tf * (3 - 2 * tf)
    ku, kf = 1 / DOWN ** 2 + (1 / UP ** 2 - 1 / DOWN ** 2) * su, 1 / BACK ** 2 + (1 / FRONT ** 2 - 1 / BACK ** 2) * sf
    dku, dkf = (1 / UP ** 2 - 1 / DOWN ** 2) * 6 * tu * (1 - tu) / 0.06, (1 / FRONT ** 2 - 1 / BACK ** 2) * 6 * tf * (1 - tf) / 0.06
    low = np.minimum(y, 0)
    tuck, dtuck = 1 + NAPE * low * low * (1 - sf), 2 * NAPE * low * (1 - sf)
    dtz = -NAPE * low * low * 6 * tf * (1 - tf) / 0.06
    A, B, D = x * x / AX ** 2, y * y * ku, z * z * kf * tuck
    f = A + B + D - SQUARE * A * (D + B)
    gA, gB, gD = 1 - SQUARE * (D + B), 1 - SQUARE * A, 1 - SQUARE * A
    gx = gA * 2 * x / AX ** 2
    gy = gB * (2 * y * ku + y * y * dku) + gD * z * z * kf * dtuck
    gz = gD * (2 * z * kf * tuck + z * z * dkf * tuck + z * z * kf * dtz)
    return f, np.stack([gx * np.where(X < 0, -1, 1), gy, gz], -1)


def skin(X, Y, Z):
    """Distance to the smooth form, metres (good near the surface)."""
    f, g = _form(X, Y, Z)
    s = np.sqrt(np.maximum(f, 1e-9))
    return (s - 1) * 2 * s / np.maximum(np.linalg.norm(g, axis=-1), 1e-6)


def skin_normal(p):
    g = _form(p[..., 0], p[..., 1], p[..., 2])[1]
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)


# --- outlines -------------------------------------------------------------------------------------------------------
def _polygon_distance(px, py, poly):
    """Signed distance to a closed polygon in the plane (negative inside)."""
    a, b = poly, np.roll(poly, -1, 0)
    best, wind = np.full(px.shape, 1e9), np.zeros(px.shape, int)
    for (x0, y0), (x1, y1) in zip(a, b):
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((px - x0) * ex + (py - y0) * ey) / (ex * ex + ey * ey + 1e-18), 0, 1)
        best = np.minimum(best, np.hypot(px - x0 - t * ex, py - y0 - t * ey))
        cr = ex * (py - y0) - ey * (px - x0)
        wind += np.where((y0 <= py) & (y1 > py) & (cr > 0), 1, 0) - np.where((y0 > py) & (y1 <= py) & (cr < 0), 1, 0)
    return np.where(wind != 0, -best, best)


# Side view outline (z, y) of what is kept, clockwise from the brow: face opening, jaw flap, lower edge, back.
_FACE = [(0.200, 1.8000), (0.150, 1.7992), (0.124, 1.7960), (0.1030, 1.7850), (0.0900, 1.7680), (0.0850, 1.7480), (0.0875, 1.7260),
         (0.0960, 1.7030), (0.1035, 1.6820), (0.1040, 1.6630), (0.0940, 1.6485), (0.0720, 1.6415), (0.0420, 1.6410),
         (0.0120, 1.6470), (-0.0180, 1.6590), (-0.0480, 1.6720), (-0.0900, 1.6800), (-0.1600, 1.6820)]


def _outline(points, n=180, smooth=12):
    pts = np.array(points)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    tt = np.linspace(0, t[-1], n)
    c = np.stack([PchipInterpolator(t, pts[:, k])(tt) for k in (0, 1)], 1)
    for _ in range(smooth):
        c[1:-1] = 0.5 * c[1:-1] + 0.25 * (c[:-2] + c[2:])
    return c


def _sideways(f):
    """f(y, z) is the same for every x: work it out once on a fine sheet and read it off."""
    step, z0, y0 = 0.0004, -0.16, 1.60
    sheet = {}

    def read(Y, Z):
        if 'a' not in sheet:
            y, z = np.meshgrid(y0 + np.arange(850) * step, z0 + np.arange(950) * step, indexing='ij')
            sheet['a'] = f(y, z)
        Y, Z = np.broadcast_arrays(Y, Z)
        at = np.stack([(Y.ravel() - y0) / step, (Z.ravel() - z0) / step])
        r = [map_coordinates(a, at, order=1, mode='nearest').reshape(Y.shape) for a in np.array(sheet['a'], ndmin=3)]
        return r[0] if len(r) == 1 else r
    return read


@_sideways
def opening(Y, Z):
    """Negative where there is shell, seen from the side."""
    return _polygon_distance(Z, Y, np.concatenate([_outline(_FACE), [[-0.30, 1.682], [-0.30, 2.1], [0.30, 2.1], [0.30, 1.8000]]]))


def _path(px, py, pts):
    """Distance to an open line in the plane, and how far along it (0..1) the nearest point lies."""
    c = _outline(pts, 48, 3)
    best, at = np.full(px.shape, 1e9), np.zeros(px.shape)
    for k in range(len(c) - 1):
        (x0, y0), (x1, y1) = c[k], c[k + 1]
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((px - x0) * ex + (py - y0) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.hypot(px - x0 - t * ex, py - y0 - t * ey)
        at = np.where(d < best, (k + t) / (len(c) - 1), at)
        best = np.minimum(best, d)
    return best, at


# --- what sits on the smooth form -----------------------------------------------------------------------------------
EAR = np.array([1.7430, 0.0060])               # y, z of the ear hole
SCREWS = [(0.0990, 1.7560), (0.0985, 1.6890)]  # z, y of the clips that hold the mask, and their screws
SNAPS = [(0.012, 1.7900), (-0.022, 1.7130)]    # z, y where the straps are snapped on
# Vents: (azimuth, elevation) from, to, half width at each end. Degrees from the centre, azimuth from the front.
VENTS = [((27, 27), (44, 36), 0.0042, 0.0030), ((30, 58), (62, 71), 0.0052, 0.0038), ((118, 68), (150, 57), 0.0040, 0.0052), ((152, 36), (163, 24), 0.0036, 0.0050), ((136, 30), (149, 20), 0.0036, 0.0044)]


def _toward(az, el):
    a, e = np.radians(az), np.radians(el)
    return np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])


def on_shell(azim, elev, lift=0.0):
    """Point on the smooth skin in a direction from the shell centre: azimuth from the front toward his left, degrees."""
    d = _toward(azim, elev)
    lo, hi = 0.05, 0.25
    for _ in range(40):
        m = (lo + hi) / 2
        p = C + d * m
        lo, hi = (m, hi) if skin(*p) < 0 else (lo, m)
    return C + d * (lo + lift)


def side_point(z, y, lift=0.0):
    """Point on the left side of the skin at this height and depth, and the normal there."""
    lo, hi = 0.0, 0.2
    for _ in range(40):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if skin(np.array(m), np.array(y), np.array(z)) < 0 else (lo, m)
    p = np.array([lo, y, z])
    n = skin_normal(p)
    return p + n * lift, n


def bumper(X, Y, Z):
    """Plates at the brow (his team's word goes there) and at the nape: (front, back), negative inside, metres."""
    ax = np.abs(X)
    front = F.smax(ax - 0.0490, np.abs(Y - (1.8085 - 0.9 * ax * ax)) - 0.0135, 0.010)
    back = F.smax(ax - 0.0600, np.abs(Y - (1.6990 + 1.0 * ax * ax)) - 0.0115, 0.010)
    return np.where(Z > 0.05, front, 1.0), np.where(Z < -0.02, back, 1.0)


def relief(X, Y, Z, fine=True):
    """Height over the smooth form in metres. fine=False: only what is broad enough for the mesh."""
    ax, soft = np.abs(X), 0.0012 if fine else 0.0035
    h = np.zeros(np.broadcast(X, Y, Z).shape)
    # A raised spine from the brow over the crown to the nape; it narrows toward the back.
    wide = 0.0395 - 0.012 * ramp(Z, 0.08, -0.11)
    h += 0.0024 * (1 - ramp(ax, wide - 0.0035, wide + 0.0035)) * ramp(Y, 1.71, 1.75)
    # A shoulder line: it leaves the temple, climbs over the logo and falls to the nape; above it the crown stands proud.
    line = PchipInterpolator([-0.20, -0.115, -0.075, -0.025, 0.030, 0.080, 0.115, 0.140, 0.20], [1.770, 1.804, 1.843, 1.866, 1.8665, 1.847, 1.824, 1.809, 1.790])(np.clip(Z, -0.2, 0.2))
    over = ramp(Y - line, -0.0030, 0.0030) * ramp(ax, 0.034, 0.050)
    h += 0.0020 * over * (0.35 + 0.65 * np.maximum(ramp(Z, 0.02, 0.07), ramp(Z, -0.02, -0.07)))
    # The cheek: the panel round the ear hole stands out, and a step runs from it along the jaw to the front.
    h += 0.0030 * (1 - ramp(np.hypot((Y - EAR[0]) * 0.92, Z - EAR[1]), 0.026, 0.052)) * (ax > 0.05)
    jaw, along = jaw_step(Y, Z)
    h += 0.0016 * ramp(jaw, 0.0085, 0.0030) * (ax > 0.05) * ramp(along, 0.0, 0.1) * ramp(along, 1.0, 0.8)
    # The rear is stepped like a shelf above its bumper.
    h += 0.0022 * ramp(Y, 1.7220 + soft, 1.7185 - soft) * ramp(-Z, 0.045, 0.070)
    front, back = bumper(X, Y, Z)
    e = 0.0010 if fine else 0.0025
    h += 0.0036 * ramp(front, e, -e) + 0.0034 * ramp(back, e, -e)
    if fine:
        P = np.stack(np.broadcast_arrays(ax, Y, Z), -1)
        for a, b, ra, rb in VENTS:
            d = F.capsule(P, on_shell(*a), on_shell(*b), ra, rb)
            h += 0.0011 * np.exp(-((d - 0.0016) / 0.0016) ** 2) - 0.0060 * ramp(d, 0.0004, -0.0014)
        d = ear_hole(Y, Z)
        h += np.where(ax > 0.05, 0.0013 * np.exp(-((d - 0.0022) / 0.0020) ** 2) - 0.0070 * ramp(d, 0.0005, -0.0018), 0)
        for z, y in SNAPS:                      # a press stud on a small washer
            d = np.where(ax > 0.05, np.hypot(Z - z, Y - y), 1)
            h += 0.0010 * ramp(d, 0.0068, 0.0056) + 0.0017 * np.sqrt(np.clip(1 - (d / 0.0046) ** 2, 0, 1))
        for x, y in ((0.041, 1.8085), (0.052, 1.7010)):      # rivets that hold the bumpers
            d = np.hypot(ax - x, Y - y) + np.where((Z > 0.05) == (y > 1.75), 0, 1)
            h += 0.0008 * np.sqrt(np.clip(1 - (d / 0.0030) ** 2, 0, 1)) - 0.0009 * ramp(d, 0.0042, 0.0034) * ramp(d, 0.0028, 0.0034)
        # the hollow line where a bumper lies on the shell
        for q in (front, back):
            h -= 0.0008 * np.exp(-((q - 0.0014) / 0.0009) ** 2)
    return h


@_sideways
def jaw_step(Y, Z):
    return _path(Z, Y, [(0.098, 1.720), (0.070, 1.712), (0.040, 1.700), (0.005, 1.692), (-0.040, 1.697)])


@_sideways
def ear_hole(Y, Z):
    """A slot with three soft corners."""
    y, z = Y - EAR[0], Z - EAR[1]
    pts = np.array([(-0.0095, 0.0035), (0.0115, 0.0075), (0.0060, -0.0120)])
    return _polygon_distance(z, y, pts) - 0.0052


def outer(X, Y, Z):
    """Outer skin of the shell without openings, with the broad relief: what export.py takes the normals from."""
    return skin(X, Y, Z) - relief(X, Y, Z, False)


def shell_field(fine=False):
    """The shell for the mesh: (grid, distance, distance to the smooth skin)."""
    g = F.Grid(LO, HI, STEP)
    X, Y, Z = np.abs(g.X), g.Y, g.Z
    o = skin(X, Y, Z)
    cut = opening(Y, Z)
    solid = o - relief(X, Y, Z, fine)
    # The last centimetre before the opening is a touch thicker, like a moulded lip.
    solid = solid - 0.0012 * np.exp(-(np.minimum(cut, 0) / 0.0050) ** 2)
    solid = F.smax(solid, cut, 0.0040)
    # The brow bumper hangs a little over the edge.
    front = bumper(X, Y, Z)[0]
    solid = F.smin(solid, F.smax(F.smax(front, o - 0.0036, 0.0020), -(o + 0.0030), 0.0015), 0.0015)
    return g, F.smax(solid, -(o + WALL), 0.0018), o


def pads_field():
    """The cushions inside that can be seen: two at the jaw, one over the brow."""
    g = F.Grid((-0.122, 1.628, 0.000), (0.122, 1.862, 0.172), 0.0022)
    X, Y, Z = np.abs(g.X), g.Y, g.Z
    o = skin(X, Y, Z)
    room = lambda a, b: F.smax(o + a, -(o + b), 0.010)             # between a and b metres under the skin
    c, s = np.cos(np.radians(-12)), np.sin(np.radians(-12))
    u, v = (Z - 0.0660) * c - (Y - 1.7060) * s, (Z - 0.0660) * s + (Y - 1.7060) * c
    side = F.smax(np.abs(u) - 0.0330, np.abs(v) - 0.0540, 0.030)
    seam = 0.0025 * np.exp(-(v / 0.0030) ** 2)                      # stitched across the middle
    jaw = F.smax(room(WALL, 0.0300 - 0.006 * ramp(Y, 1.70, 1.665) - seam), side, 0.012)
    jaw = np.where(X > 0.03, jaw, 1.0)
    brow = F.smax(room(WALL, 0.0250), F.smax(np.abs(Y - 1.8330) - 0.0270, 0.095 - Z, 0.012), 0.010)
    return g, np.minimum(jaw, brow), o


# --- the two pictures -----------------------------------------------------------------------------------------------
SIZE, DISC = 1024, 0.485        # pixels, radius of the half helmet in the picture (0.5 = up to the edge)


def place(d):
    """Unit direction from C (x >= 0) to picture coordinates 0..1."""
    k = DISC / (1 + d[..., 0])
    return np.stack([0.5 + d[..., 2] * k, 0.5 - d[..., 1] * k], -1)


def frame(n):
    """Two tangents of a normal, turned over from the y and z axes without twist. The shader does the same."""
    e = np.stack([n[..., 0] + 1, n[..., 1], n[..., 2]], -1)
    k = 1 / np.maximum(e[..., :1], 1e-6)
    return np.stack([0 * n[..., 0], 0 * n[..., 0] + 1, 0 * n[..., 0]], -1) - e * n[..., 1:2] * k, np.stack([0 * n[..., 0], 0 * n[..., 0], 0 * n[..., 0] + 1], -1) - e * n[..., 2:3] * k


def _surface(over=2):
    """For every pixel of the picture: the point on the smooth skin below it and its height."""
    n = SIZE * over
    t = (np.arange(n) + 0.5) / n - 0.5
    u, v = np.meshgrid(t / DISC, -t / DISC)
    r2 = u * u + v * v
    d = np.stack([(1 - r2) / (1 + r2), 2 * v / (1 + r2), 2 * u / (1 + r2)], -1)
    lo, hi = np.full(r2.shape, 0.05), np.full(r2.shape, 0.27)
    for _ in range(26):
        m = (lo + hi) / 2
        inside = skin(d[..., 0] * m, C[1] + d[..., 1] * m, C[2] + d[..., 2] * m) < 0
        lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
    return d, C + d * lo[..., None]


def _shrink(a, k):
    return a.reshape(a.shape[0] // k, k, a.shape[1] // k, k, *a.shape[2:]).mean((1, 3))


def scars(p, seed=7):
    """Marks of other helmets, streaks at brow, temple and crown: 1 = there from the start, lower = comes later, 0 = clean."""
    from scipy.ndimage import gaussian_filter
    from PIL import Image, ImageDraw
    rng = np.random.default_rng(seed)
    n = p.shape[0]
    out = np.zeros((n, n), np.float32)
    k = n / SIZE
    for i in range(420):
        az, el = rng.normal(34, 30), rng.normal(24, 20)
        if rng.random() < 0.18:
            az, el = rng.normal(140, 20), rng.normal(18, 12)
        q = np.array(_toward(abs(az), el))
        c = place(q) * n
        a, l, w = rng.uniform(0, np.pi), rng.gamma(2.0, 7) * k, rng.choice([1, 1, 1, 2, 3, 5]) * k * 0.6
        im = Image.new('L', (n // 4, n // 4)) if l < n / 10 else Image.new('L', (n, n))
        o = np.array(im.size) / 2 if im.size[0] < n else c
        dr = ImageDraw.Draw(im)
        for _ in range(rng.integers(1, 7)):     # a scuff is a bundle of strokes side by side
            s = o + rng.normal(0, 3.0 * k, 2)
            e = np.array([np.cos(a), np.sin(a)]) * l * rng.uniform(0.4, 1)
            b = rng.normal(0, 0.12) * l
            m = s + np.array([-np.sin(a), np.cos(a)]) * b
            dr.line([tuple(s - e), tuple(m), tuple(s + e)], fill=255, width=max(1, int(w * rng.uniform(0.5, 1.3))))
        layer = np.zeros((n, n), np.float32)
        x0, y0 = (np.round(c - o)).astype(int) if im.size[0] < n else (0, 0)
        a_ = np.asarray(im, np.float32) / 255
        xs, ys = max(0, x0), max(0, y0)
        xe, ye = min(n, x0 + a_.shape[1]), min(n, y0 + a_.shape[0])
        if xe <= xs or ye <= ys:
            continue
        layer = a_[ys - y0:ye - y0, xs - x0:xe - x0]
        age = rng.uniform(0.05, 1.0) ** 0.7     # few marks are there from the start
        out[ys:ye, xs:xe] = np.maximum(out[ys:ye, xs:xe], layer * (1 - age * 0.92))
    grain = gaussian_filter(rng.random((n, n)).astype(np.float32), 1.2 * k)
    grain = (grain - grain.mean()) / grain.std()
    out = np.where(grain > -0.6, out, out * 0.35)       # paint rubs off unevenly
    return gaussian_filter(out, 0.55 * k)


def paint(folder, over=2):
    from scipy.ndimage import gaussian_filter
    from PIL import Image
    d, p = _surface(over)
    X, Y, Z = p[..., 0], p[..., 1], p[..., 2]
    n = skin_normal(p)
    e = 0.00025
    ty, tz = frame(np.concatenate([np.abs(n[..., :1]), n[..., 1:]], -1) * np.where(X[..., None] < 0, [-1, 1, 1], [1, 1, 1]))
    lip = lambda q: 0.0012 * np.exp(-(np.minimum(opening(q[..., 1], q[..., 2]), 0) / 0.0050) ** 2)
    H = lambda q: relief(q[..., 0], q[..., 1], q[..., 2]) + lip(q)
    h = H(p)
    tilt = [np.clip(-(H(p + t * e) - H(p - t * e)) / (2 * e), -1, 1) for t in (ty, tz)]
    px = 2 * 0.135 / (SIZE * over) / DISC / 2 * 1.4      # metres per pixel, about
    hollow = np.clip(1 - np.maximum(gaussian_filter(h, 0.0035 / px) - h, 0) / 0.0032, 0, 1) * np.clip(1 - np.maximum(gaussian_filter(h, 0.0011 / px) - h, 0) / 0.0026, 0, 1)
    img = np.stack([tilt[0] * 127 + 128, tilt[1] * 127 + 128, hollow * 255], -1)
    Image.fromarray(np.clip(np.round(_shrink(img, over)), 0, 255).astype(np.uint8)).save(os.path.join(folder, 'helmet-relief.webp'), lossless=True, method=6, exact=True)
    front, back = bumper(X, Y, Z)
    plate = np.maximum(ramp(front, 0.0004, -0.0004), ramp(back, 0.0004, -0.0004))
    metal = np.zeros(X.shape)
    for z, y in SNAPS:
        metal = np.maximum(metal, np.where(X > 0.05, ramp(np.hypot(Z - z, Y - y), 0.0070, 0.0064), 0))
    for x, y in ((0.041, 1.8085), (0.052, 1.7010)):
        metal = np.maximum(metal, np.where((Z > 0.05) == (y > 1.75), ramp(np.hypot(np.abs(X) - x, Y - y), 0.0034, 0.0029), 0))
    img = np.stack([plate, metal, scars(p)], -1) * 255
    Image.fromarray(np.clip(np.round(_shrink(img, over)), 0, 255).astype(np.uint8)).save(os.path.join(folder, 'helmet-marks.webp'), quality=90, method=6)


if __name__ == '__main__':
    import sys
    paint(sys.argv[1])
    for f in ('helmet-relief.webp', 'helmet-marks.webp'):
        print(f, os.path.getsize(os.path.join(sys.argv[1], f)))
