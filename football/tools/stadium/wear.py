"""What the people in the stands wear and carry: MakeHuman's CC0 clothes cut into tops and bottoms, padded out into jerseys,
hoodies and jackets, and caps, beanies, hoods, scarves, beards and hand props built from scratch around each head and hand.

A part is a dict: v (rest position), W ({segment: weight}), f (quads), uv/fuv, uv2 (planar paint space, per vertex), mat.
"""
import numpy as np
import human as H
from human import unit, rot

UP = np.array([0, 1., 0])


def cut(g, v, W, want):
    """The connected pieces of a garment whose height range passes the test."""
    lab = H.islands(g.faces, len(v))
    keep = np.zeros(len(g.faces), bool)
    for l in np.unique(lab):
        p = v[np.unique(g.faces[lab == l])]
        keep |= (lab == l) & bool(want(p))
    used = np.unique(g.faces[keep])
    new = np.full(len(v), -1)
    new[used] = np.arange(len(used))
    return dict(v=v[used], W={k: w[used] for k, w in W.items()}, f=new[g.faces[keep]], uv=g.uv, fuv=g.fuv[keep], used=used)


def garment_part(h, rig, name, want, kind='clothes'):
    g = H.garment(kind, name)
    v, W = g.fit(h)
    return cut(g, v - [0, rig.ground, 0], W, want)


def body_scale(rig):
    """Height of the neck joint over the one of the average man: paint and padding are written for him."""
    return rig.J['neck'][1] / 1.407


def armness(part, side=None):
    w = np.zeros(len(part['v']))
    for k, x in part['W'].items():
        if k.startswith(('upperarm', 'lowerarm', 'hand')) and (side is None or k.endswith(side)):
            w += x
    return w


def pad(part, rig, torso=.012, belly=0., sleeve=.010, cuff=None, hem=0., drop=0.):
    """Blow a shirt up into something thicker: metres along the normal, more round the belly, sleeves looser than the shoulders."""
    s = body_scale(rig)
    v = part['v']
    n = H.normals(v, part['f'])
    y = v[:, 1] / s
    a = np.clip(armness(part), 0, 1)
    t = np.clip((1.38 - y) / .45, 0, 1)
    amt = (torso * (.35 + .65 * np.clip((1.42 - y) / .12, 0, 1)) + belly * np.exp(-((y - 1.02) / .16) ** 2)) * (1 - a)
    along = arm_t(part, rig)
    amt += a * sleeve * (.6 + .6 * np.clip(along, 0, 1)) * (1 if cuff is None else np.where(along > cuff, .25, 1))
    out = v + n * (amt * s)[:, None]
    low = np.clip((1.12 - y) / .22, 0, 1) * (1 - a)                    # longer in the body
    out[:, 1] -= drop * s * low
    out[:, [0, 2]] *= (1 + hem * low * low)[:, None]
    part['v'] = out
    return part


def arm_t(part, rig):
    """0 at the shoulder, .5 at the elbow, 1 at the wrist; negative on the trunk."""
    v = part['v']
    t = np.full(len(v), -1.)
    for s, S in ((1, 'l'), (-1, 'r')):
        a, b, c = (rig.J[f'{S}-{n}'] for n in ('shoulder', 'elbow', 'hand'))
        m = v[:, 0] * s > abs(a[0]) * .92
        up = ((v - a) @ unit(b - a)) / np.linalg.norm(b - a)
        lo = ((v - b) @ unit(c - b)) / np.linalg.norm(c - b)
        t[m] = np.where(up[m] < 1, up[m] * .5, .5 + .5 * np.clip(lo[m], 0, 1.2))
    return t


def planar(part, rig):
    """Paint space: [0, 1/3] front, [1/3, 2/3] back, [2/3, 1] sleeves (up = along the arm). One metre high, two thirds wide, per face corner."""
    s = body_scale(rig)
    v, f = part['v'], part['f']
    fn = np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]])
    arm = armness(part)
    t = arm_t(part, rig)
    isarm = (arm[f].mean(1) > .55) & (t[f].mean(1) > .06)
    back = fn[:, 2] < 0
    co = v[f]                                                         # (faces, 4, 3)
    x, y = co[..., 0] / s, co[..., 1] / s - .72
    u = np.where(back[:, None], 1 / 2 - x / 2.0, 1 / 6 + x / 2.0)     # seen from outside, reading direction kept
    ang = .5 + co[..., 2] * .9
    u = np.where(isarm[:, None], 5 / 6 + (ang - .5) / 3, u)
    w = np.where(isarm[:, None], np.clip(t[f], 0, 1), y)
    part['uv2'] = np.stack([u.ravel(), w.ravel()], 1)
    part['fuv2'] = np.arange(f.size).reshape(f.shape)
    return part


# ---- things round the head -----------------------------------------------------------------------------------------
class Skull:
    """The head as a distance in every direction from a centre a little above the eyes."""

    def __init__(self, rig, body, head_w):
        J = rig.J
        self.eye = (J['l-eye'] + J['r-eye']) / 2
        p = body[(head_w > .95) & (body[:, 1] > self.eye[1] - .015)]
        self.c = np.array([0, self.eye[1] + .012, (p[:, 2].min() + p[:, 2].max()) / 2 - .004])
        d = p - self.c
        self.r = np.linalg.norm(d, axis=1)
        self.d = d / self.r[:, None]

    def reach(self, dirs, wide=.22):
        """Support of the skull along each direction."""
        c = dirs @ self.d.T
        w = np.exp(-((1 - c) / (wide * wide / 2)))
        return (w * self.r).sum(1) / np.maximum(w.sum(1), 1e-9)


def dirs(az, el):
    return np.stack([np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el)], -1)


def grid_faces(nu, nv, wrap=True):
    f = []
    for j in range(nv - 1):
        for i in range(nu if wrap else nu - 1):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            f.append([a, b, b + nu, a + nu])
    return np.array(f)


def head_part(v, f, uv=None, mat=None, seg='head'):
    uv = np.zeros((len(v), 2)) if uv is None else uv
    return dict(v=v, W={seg: np.ones(len(v))}, f=f, uv=uv, fuv=f, mat=mat)


def dome(sk, off, front, side, back, top=0., nu=40, nv=12, lift=0.):
    """A cap over the skull; its rim runs at the given angles (degrees above the centre) in front, at the sides and behind."""
    az = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    c = np.cos(az)
    rim = np.radians(np.where(c > 0, side + (front - side) * c ** 2, side + (back - side) * c ** 2))
    v = []
    for j in range(nv):
        k = j / (nv - 1)
        el = rim + (np.pi / 2 - rim) * k
        d = dirs(az, el)
        r = sk.reach(d) + off * np.minimum(1, .5 + 2 * k) + top * np.sin(el) ** 6
        v.append(sk.c + d * r[:, None])
    v = np.concatenate(v)
    v[-nu:] = v[-nu:].mean(0)
    v[:, 1] += lift
    return v, grid_faces(nu, nv), rim


def cap(sk, mats, backward=False):
    v, f, rim = dome(sk, .011, *((15, 12, 8) if backward else (21, 14, 2)), top=.006)
    parts = [head_part(v, f, np.stack([np.tile(np.linspace(0, 1, 40, endpoint=False), 12), np.repeat(np.linspace(0, 1, 12), 40)], 1), mats[0])]
    a = np.linspace(-1.12, 1.12, 17)                                 # the brim
    lo, hi = (8, 9) if backward else (14, 21)
    base = dirs(a, np.radians(lo + (hi - lo) * np.cos(a) ** 2)) * (sk.reach(dirs(a + np.pi * backward, np.radians(np.full(17, hi)))) + .010)[:, None]
    rows = []
    for k in (0, .5, 1):
        out = .074 * k * np.sqrt(np.maximum(0, 1 - (a / 1.14) ** 2)) ** .8
        rows.append(base + np.stack([np.sin(a) * out * .25, -.10 * out - .018 * k * (np.sin(a) ** 2) * 1.6, np.ones(17) * out], 1))
    top = np.concatenate(rows) @ (rot([0, np.pi, 0]).T if backward else np.eye(3)) + sk.c
    parts.append(head_part(np.concatenate([top, top - [0, .004, 0]]), np.concatenate([grid_faces(17, 3, False), grid_faces(17, 3, False)[:, ::-1] + 51]), None, mats[1]))
    up = np.array([[0, 1., 0]])
    parts.append(ball(sk.c + up[0] * (sk.reach(up)[0] + .019), .006, mats[0]))
    return parts


def ball(c, r, mat, nu=14, nv=8, seg='head', squash=1.):
    az = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    v = np.concatenate([np.asarray(c) + dirs(az, np.full(nu, e)) * r * [1, squash, 1] for e in np.linspace(-np.pi / 2, np.pi / 2, nv)])
    return head_part(v, grid_faces(nu, nv), None, mat, seg)


def beanie(sk, mats, pom=False, slack=.022):
    v, f, _ = dome(sk, .013, 17, 4, -14, top=slack, nv=14)
    parts = [head_part(v, f, np.stack([np.tile(np.linspace(0, 1, 40, endpoint=False), 14), np.repeat(np.linspace(0, 1, 14), 40)], 1), mats[0])]
    az = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    c = np.cos(az)
    rim = np.where(c > 0, 4 + 13 * c ** 2, 4 - 18 * c ** 2)
    rows = []
    for e, o in ((-1.5, .010), (-2, .019), (8, .023), (20, .022), (24, .013)):
        d = dirs(az, np.radians(rim + e))
        rows.append(sk.c + d * (sk.reach(d) + o)[:, None])
    parts.append(head_part(np.concatenate(rows), grid_faces(40, 5), np.stack([np.tile(az / 6.283, 5), np.repeat(np.linspace(0, 1, 5), 40)], 1), mats[1 if pom else 0]))
    if pom:
        parts.append(ball(v[-1] + [0, .028, -.004], .034, mats[1], seg='head'))
    return parts


def lay(hair, rig, thick):
    """Long hair lies on the clothes, not in them."""
    v = hair['v']
    k = np.clip((rig.J['neck'][1] + .07 - v[:, 1]) / .10, 0, 1)
    v[:, 2] += np.where(v[:, 2] < rig.J['neck'][2] + .02, -1, 1) * k * thick
    v[:, 0] *= 1 + k * .12
    return hair


def tuck(hair, sk, rim_front=18., rim_back=0., off=.004):
    """Press hair flat where a hat sits on it."""
    d = hair['v'] - sk.c
    r = np.linalg.norm(d, axis=1)
    u = d / np.maximum(r, 1e-6)[:, None]
    el = np.degrees(np.arcsin(np.clip(u[:, 1], -1, 1)))
    c = u[:, 2] / np.maximum(1e-6, np.hypot(u[:, 0], u[:, 2]))
    rim = np.where(c > 0, 10 + (rim_front - 10) * c ** 2, 10 + (rim_back - 10) * c ** 2)
    lim = sk.reach(u) + off
    k = np.clip((el - rim + 8) / 8, 0, 1)
    hair['v'] = sk.c + u * (r + (np.minimum(r, lim) - r) * k)[:, None]
    return hair


def glasses(sk, eye_l, eye_r, face_z, mat, big=1.):
    """Dark lenses and arms; face_z is the front of the eye socket."""
    parts = []
    for e, s in ((eye_l, 1), (eye_r, -1)):
        a = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        ring = np.stack([e[0] + s * .002 + np.cos(a) * .026 * big, e[1] - .002 + np.sin(a) * .019 * big, face_z + .012 - np.abs(np.cos(a) * .5 + s * .5) * .008], 1)
        v = np.concatenate([ring, ring * 0 + ring.mean(0) + [0, 0, .004]])
        parts.append(head_part(v, grid_faces(14, 2), None, mat))
        x = e[0] + s * .028
        tz = sk.c[2] - .01
        ye = e[1] + .004
        q = np.array([[x, ye - .004, face_z + .004], [x, ye + .004, face_z + .004], [s * (abs(x) + .018), ye + .004, tz], [s * (abs(x) + .018), ye - .004, tz]])
        parts.append(head_part(np.concatenate([q, q + [s * .002, 0, 0]]), np.array([[0, 1, 2, 3], [4, 7, 6, 5]]), None, mat))
    b = np.array([[eye_r[0] + .024, eye_r[1] + .002, face_z + .012], [eye_l[0] - .024, eye_l[1] + .002, face_z + .012], [eye_l[0] - .024, eye_l[1] + .007, face_z + .012], [eye_r[0] + .024, eye_r[1] + .007, face_z + .012]])
    parts.append(head_part(b, np.array([[0, 1, 2, 3]]), None, mat))
    return parts


def beard(rig, body, faces, W, thick, mat, style='full'):
    """A shell over the jaw. style: full, goatee, stubble (thin, same shape)."""
    J = rig.J
    eye = (J['l-eye'] + J['r-eye']) / 2
    head = W['head'] > .6
    y, x = body[:, 1] - eye[1], np.abs(body[:, 0])
    zf = body[:, 2] - eye[2]
    mouth = np.exp(-((y + .068) / .0095) ** 2 - (x / .024) ** 2)
    line = np.interp(x, [0, .018, .034, .050, .062, .075], [-.0535, -.056, -.062, -.048, -.026, -.004])   # moustache, cheek, sideburn
    m = head & (y < line) & (y > -.135) & (zf > -.085) & (mouth < .45)
    if style == 'goatee':
        m &= x < .028
    n = H.normals(body[:H.NB], faces)
    sel = m[faces].all(1)
    used = np.unique(faces[sel])
    new = np.full(len(body), -1)
    new[used] = np.arange(len(used))
    edge = np.ones(len(body))
    cnt = np.zeros(len(body)); np.add.at(cnt, faces.ravel(), np.repeat(sel, 4)); tot = np.zeros(len(body)); np.add.at(tot, faces.ravel(), 1)
    edge = np.where(cnt >= tot, 1., .35)
    v = body[used] + n[used] * (thick * edge[used])[:, None]
    f = new[faces[sel]]
    return dict(v=v, W={k: w[used] for k, w in W.items() if w[used].max() > 1e-3}, f=f, uv=np.stack([v[:, 0] * 9, v[:, 1] * 9], 1), fuv=f, mat=mat)


# ---- round the neck ------------------------------------------------------------------------------------------------
def tube(path, radius, mat, seg='spine01', nu=12, closed=False, W=None, flat=1.):
    """A round (or flattened) tube along a path; radius per point."""
    path = np.asarray(path, float)
    n = len(path)
    t = np.gradient(path, axis=0) if not closed else np.roll(path, -1, 0) - np.roll(path, 1, 0)
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    v = []
    for i in range(n):
        d = unit(t[i])
        ref = UP if abs(d @ UP) < .85 else np.array([0, 0, 1.])
        s = unit(np.cross(ref, d))
        u = np.cross(d, s)
        r = radius[i] if np.ndim(radius) else radius
        v.append(path[i] + np.cos(a)[:, None] * s * r + np.sin(a)[:, None] * u * r * flat)
    v = np.concatenate(v)
    f = grid_faces(nu, n)
    if closed:
        f = np.concatenate([f, np.array([[(n - 1) * nu + i, (n - 1) * nu + (i + 1) % nu, (i + 1) % nu, i] for i in range(nu)])])
    uv = np.stack([np.repeat(np.linspace(0, 1, n), nu), np.tile(a / (2 * np.pi), n)], 1)
    p = head_part(v, f, uv, mat, seg)
    if W:
        p['W'] = {k: np.full(len(v), w) for k, w in W.items()}
    return p


def hood(rig, mat):
    """A hood lying on the back and shoulders."""
    s = body_scale(rig)
    c = rig.J['neck'] + np.array([0, .040, -.012]) * s
    a = np.linspace(-2.75, 2.75, 27)                                  # 0 = behind
    back = np.cos(a / 2) ** 2
    path = c + np.stack([np.sin(a) * (.082 + .018 * back), -.040 + .050 * back - .030 * (1 - back) ** 2, -np.cos(a) * (.085 + .030 * back)], 1) * s
    p = tube(path, (.020 + .030 * back) * s, mat, flat=1.15, nu=14)
    p['v'][:, 1] -= .012 * np.exp(-((p['v'][:, 2] - path[:, 2].min()) / .03) ** 2)
    return p


def scarf(rig, chest, mat, ends=True):
    """Wound once round the neck, two ends down the chest. chest: vertices of the garment under it."""
    s = body_scale(rig)
    c = rig.J['neck'] + np.array([0, .050, .006]) * s
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    path = c + np.stack([np.sin(a) * .086, -.020 * np.cos(a) - .012, np.cos(a) * .092], 1) * s
    ring = tube(path, .034 * s, mat, closed=True, nu=12, flat=1.35)
    ring['uv'][:, 0] *= 1.4
    parts = [ring]
    if ends:
        for x0, l, dz in ((.050, .42, .004), (-.040, .34, .012)):
            y = np.linspace(c[1] - .02, c[1] - l * s, 10)
            rows = []
            for i, yy in enumerate(y):
                xs = (x0 + np.linspace(-.055, .055, 5)) * s
                z = [max([c[2] + .06] + list(chest[(np.abs(chest[:, 0] - x) < .05) & (np.abs(chest[:, 1] - yy) < .05)][:, 2])) + .010 + dz + .004 * np.sin(i * 1.3 + k) for k, x in enumerate(xs)]
                rows.append(np.stack([xs, np.full(5, yy), z], 1))
            v = np.concatenate(rows)
            p = head_part(v, grid_faces(5, 10, False), np.stack([np.repeat(np.linspace(0, 1.1, 10), 5), np.tile(np.linspace(0, 1, 5), 10)], 1), mat, 'spine02')
            parts.append(p)
    return parts


# ---- in the hands: built in the world after the pose ---------------------------------------------------------------
def box(c, R, size, uv=False):
    s = np.array(size) / 2
    v = np.array([[x, y, z] for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)], float) * s
    f = np.array([[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]])
    return np.asarray(c) + v @ np.asarray(R).T, f


def cylinder(c, axis, r0, r1, length, n=14):
    axis = unit(axis)
    s = unit(np.cross(axis, [.3, .1, .95]))
    u = np.cross(axis, s)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    ring = lambda r, t: np.asarray(c) + axis * t + (np.cos(a)[:, None] * s + np.sin(a)[:, None] * u) * r
    v = np.concatenate([ring(1e-3, -length / 2), ring(r0, -length / 2), ring(r1, length / 2), ring(r1 * .9, length / 2), ring(1e-3, length / 2 - .008)])
    return v, grid_faces(n, 5), np.stack([np.tile(a / 6.2832, 5), np.repeat([0, 0, 1, 1, 1.], n)], 1)


def ribbon(a, b, width, down, sag=.0, waves=0., n=24, m=5, phase=0.):
    """A strip of cloth from a to b, hanging along 'down'."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.linspace(0, 1, n)
    side = unit(np.cross(b - a, down))
    rows = []
    for k in np.linspace(0, 1, m):
        p = a + (b - a) * t[:, None] - UP * (sag * 4 * t * (1 - t))[:, None] + unit(down) * width * k
        p = p + side * (waves * np.sin(t * 9 + phase + k * 1.5) * (.3 + .7 * t))[:, None]
        rows.append(p)
    v = np.concatenate(rows)
    return v, grid_faces(n, m, False), np.stack([np.tile(t, m), np.repeat(np.linspace(0, 1, m), n)], 1)


def crease(v, f, amp, seed):
    """Folds in posed cloth: a few long ridges in random directions, along the normal. Their valleys are narrow, as in cotton."""
    q = np.random.default_rng(seed)
    n = H.normals(v, f)
    h = np.zeros(len(v))
    for i in range(7):
        d = unit(q.normal(size=3) * [1, .75, 1])
        k = q.uniform(28, 75)
        bend = np.sin(v @ (unit(q.normal(size=3)) * q.uniform(8, 16)) + q.uniform(0, 6)) * 1.1
        w = np.sin(v @ (d * k) + bend + q.uniform(0, 6))
        mask = np.clip(.5 + np.sin(v @ (unit(q.normal(size=3)) * q.uniform(6, 13)) + q.uniform(0, 6)), 0, 1)
        h += (1 - np.abs(w)) ** 1.5 * mask
    return v + n * ((h / 2.2 - .55) * amp)[:, None]


def finger(c, up, front):
    """The big foam hand with one finger up."""
    up = unit(up)
    z = unit(np.asarray(front) - up * (up @ np.asarray(front)))
    x = np.cross(up, z)
    out = np.array([[-.10, -.12], [.10, -.12], [.125, .02], [.12, .15], [.055, .19], [.05, .42], [.02, .47], [-.02, .46], [-.045, .41], [-.05, .20], [-.11, .15], [-.17, .16], [-.185, .10], [-.13, .03]])
    n = len(out)
    pts = lambda k, s: np.asarray(c) + (out[:, :1] * s) * x + (out[:, 1:] * (s if s < 1 else 1)) * up + z * k
    mid = lambda k: np.asarray(c) + np.repeat((z * k + up * .1)[None], n, 0)
    v = np.concatenate([mid(-.05), pts(-.05, .9), pts(-.03, 1), pts(.03, 1), pts(.05, .9), mid(.05)])
    f = grid_faces(n, 6)
    return v, f, np.stack([np.tile(out[:, 0] * 2 + .5, 6), np.tile(out[:, 1] * 1.5 + .25, 6)], 1)
