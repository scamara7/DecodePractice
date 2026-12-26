"""A dressed, posed person from the CC0 MakeHuman data, as plain vertex arrays: the raw material of the crowd pictures.

Shape targets make the body, clothes and hair are fitted to it the way their .mhclo files say, and everything is posed
together with the base mesh's own bone weights. Frame: metres, y up, the person faces +z, his left is at +x, floor y = 0.
"""
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '../model'))
import mh  # noqa: E402

SYSTEM = os.environ.get('MH_SYSTEM', '/tmp/claude-0/s/702652787206/scratchpad/athlete/dl/system')
MORE = os.environ.get('MH_SKINS', '/tmp/claude-0/s/702652787206/scratchpad/athlete/dl/skins02/skins')
NB = 13380                                     # vertices of the visible body; helpers and joint cubes come after


def unit(a):
    a = np.asarray(a, float)
    return a / max(1e-9, np.linalg.norm(a))


def rot(v):
    """Rotation matrix of a rotation vector in radians."""
    v = np.asarray(v, float)
    t = np.linalg.norm(v)
    if t < 1e-9:
        return np.eye(3)
    x, y, z = v / t
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def frame(x, up):
    """Rows: x, up made square to it, and their cross product."""
    x = unit(x)
    u = unit(np.asarray(up, float) - x * (x @ np.asarray(up, float)))
    return np.stack([x, u, np.cross(x, u)])


def swing(a, b):
    """The shortest rotation that takes direction a to direction b."""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    s, d = np.linalg.norm(c), a @ b
    if s < 1e-9:
        return np.eye(3) if d > 0 else rot(np.pi * unit(np.cross(a, [0.31, 0.7, 0.2])))
    return rot(c / s * np.arctan2(s, d))


def halfway(A, B, k):
    """Rotation a fraction k of the way from A to B."""
    D = B @ A.T
    t = np.arccos(np.clip((np.trace(D) - 1) / 2, -1, 1))
    if t < 1e-6:
        return A
    ax = np.array([D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1]]) / (2 * np.sin(t))
    return rot(ax * t * k) @ A


# ---- the body ----------------------------------------------------------------------------------------------------
AGES = [(0.0, 'baby'), (0.1875, 'child'), (0.5, 'young'), (1.0, 'old')]


def _mix(x, lo, mid, hi):
    return [(lo, 1 - 2 * x), (mid, 2 * x)] if x <= 0.5 else [(mid, 2 - 2 * x), (hi, 2 * x - 1)]


def shape(gender='male', age=0.5, race=(1, 0, 0), muscle=0.5, weight=0.5, height=0.5, proportions=0.6, cup=0.5, firm=0.55, more=()):
    """MakeHuman's own sliders. race: caucasian, african, asian. more: extra targets [(name, weight)]; {s} means both sides."""
    h = mh.Human()
    race = np.array(race, float) / sum(race)
    for (a0, n0), (a1, n1) in zip(AGES, AGES[1:]):
        if a0 <= age <= a1:
            ages = [(n0, (a1 - age) / (a1 - a0)), (n1, (age - a0) / (a1 - a0))]
            break
    for an, aw in ages:
        for rn, rw in zip(('caucasian', 'african', 'asian'), race):
            h.add(f'macrodetails/{rn}-{gender}-{an}', aw * rw)
        for mn, mw in _mix(muscle, 'minmuscle', 'averagemuscle', 'maxmuscle'):
            for wn, ww in _mix(weight, 'minweight', 'averageweight', 'maxweight'):
                k = aw * mw * ww
                if k < 1e-4:
                    continue
                base = f'{gender}-{an}-{mn}-{wn}'
                h.add(f'macrodetails/universal-{base}', k)
                h.add(f'macrodetails/height/{base}-{"maxheight" if height > .5 else "minheight"}', k * abs(height - .5) * 2)
                h.add(f'macrodetails/proportions/{base}-{"idealproportions" if proportions > .5 else "uncommonproportions"}', k * abs(proportions - .5) * 2)
                if gender == 'female' and an != 'baby':
                    for cn, cw in _mix(cup, 'mincup', 'averagecup', 'maxcup'):
                        for fn, fw in _mix(firm, 'minfirmness', 'averagefirmness', 'maxfirmness'):
                            f = f'breast/{base}-{cn}-{fn}'
                            if cw * fw > 1e-4 and os.path.exists(os.path.join(mh.DATA, 'targets', f + '.target.gz')):
                                h.add(f, k * cw * fw)
    for name, w in more:
        for s in 'lr' if '{s}' in name else ' ':
            h.add(name.replace('{s}', s), w)
    return h


def expression(h, kind, k=1.0, race='caucasian'):
    """Faces: smile, shout, talk, sad, wow."""
    U = {
        'smile': [('mouth-corner-puller', .75), ('mouth-part-later', .35), ('mouth-elevation', .25), ('eye-{x}-slit', .35), ('eyebrows-{x}-up', .15)],
        'grin': [('mouth-corner-puller', .9), ('mouth-open', .28), ('mouth-elevation', .35), ('eye-{x}-slit', .45), ('eyebrows-{x}-up', .25)],
        'shout': [('mouth-open', .95), ('mouth-corner-puller', .45), ('mouth-elevation', .3), ('eye-{x}-slit', .3), ('eyebrows-{x}-up', .5)],
        'talk': [('mouth-open', .3), ('mouth-part-later', .3), ('eyebrows-{x}-up', .3)],
        'sad': [('mouth-depression', .7), ('mouth-compression', .3), ('eyebrows-{x}-inner-up', .8), ('eyebrows-{x}-down', .3)],
        'wow': [('mouth-open', .6), ('eyebrows-{x}-up', .9), ('eye-{x}-opened-up', .6)],
    }.get(kind, [])
    for n, w in U:
        for x in ('left', 'right') if '{x}' in n else ('',):
            h.add(f'expression/units/{race}/' + n.replace('{x}', x), w * k)
    return h


# ---- pose --------------------------------------------------------------------------------------------------------
def _segments():
    """{segment: weight vector over all base vertices}. Bones of one limb share a segment, split where it twists."""
    S = {}

    def seg(bone):
        b, s = (bone[:-2], bone[-1]) if bone[-2:] in ('.L', '.R') else (bone, '')
        if b in ('root', 'pelvis', 'spine05'):
            return 'hips'
        if b in ('spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03'):
            return b
        if b == 'breast':
            return 'spine02'
        if b in ('clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot'):
            return b + s
        if b == 'wrist' or b.startswith('metacarpal'):
            return 'hand' + s
        if b.startswith('finger'):
            return b + s
        return 'foot' + s if b.startswith('toe') else 'head'
    n = 0
    raw = mh.rig_weights('default')
    n = max(i.max() for i, _ in raw.values()) + 1
    for bone, (i, w) in raw.items():
        np.add.at(S.setdefault(seg(bone), np.zeros(n)), i, w)
    return S


SEGMENTS = _segments()


class Rig:
    """Joints of one body and the affine map of every segment for a pose."""

    def __init__(self, h):
        J = lambda n: h.joint(n)
        self.ground = h.v[:NB, 1].min() * mh.SCALE
        self.J = {}
        for n in ('pelvis', 'spine-4', 'spine-3', 'spine-2', 'spine-1', 'neck', 'head', 'head-2'):
            self.J[n] = J(n)
        for s in 'lr':
            for n in ('clavicle', 'scapula', 'shoulder', 'elbow', 'hand', 'upper-leg', 'knee', 'ankle', 'foot-1', 'eye') + tuple(f'finger-{k}-{j}' for k in range(1, 6) for j in range(1, 5)):
                self.J[f'{s}-{n}'] = J(f'{s}-{n}')
        for j in self.J.values():
            j[1] -= self.ground
        self.arm = np.linalg.norm(self.J['l-elbow'] - self.J['l-shoulder']), np.linalg.norm(self.J['l-hand'] - self.J['l-elbow'])
        self.leg = np.linalg.norm(self.J['l-knee'] - self.J['l-upper-leg']), np.linalg.norm(self.J['l-ankle'] - self.J['l-knee'])

    def solve(self, P):
        """
        P: hips (x, y, z of the pelvis) and hipsR; chest, head: rotation vectors relative to the hips and to the chest, degrees;
        armL/armR = {to: wrist in chest space (metres from the shoulder, x outward, y up, z forward), pole: where the elbow points,
        hand: (finger direction, palm direction) in world, curl: 0..1 or five of them}; legL/legR = {to: ankle in the world, pole, toe}.
        """
        J, T = self.J, {}
        k = np.pi / 180
        Rh = rot(np.array(P.get('hipsR', (0, 0, 0))) * k)
        o = np.array(P['hips'], float)
        T['hips'] = (Rh, o - Rh @ J['pelvis'])
        at = lambda t, p: t[0] @ p + t[1]
        c = np.array(P.get('chest', (0, 0, 0)), float) * k
        prev, chain = T['hips'], [('spine04', 'spine-4', .28), ('spine03', 'spine-3', .55), ('spine02', 'spine-2', .85), ('spine01', 'spine-1', 1.)]
        for n, j, f in chain:
            R = Rh @ rot(c * f)
            p = at(prev, J[j])
            prev = T[n] = (R, p - R @ J[j])
        chest = prev
        q = np.array(P.get('head', (0, 0, 0)), float) * k
        yaw = np.array([0, q[1], 0])
        prev = chest
        for n, j, f in [('neck01', 'neck', .3), ('neck02', None, .55), ('neck03', None, .8), ('head', 'head', 1.)]:
            R = chest[0] @ rot(yaw * f) @ rot(np.array([q[0], 0, 0]) * f) @ rot(np.array([0, 0, q[2]]) * f)
            p0 = J['neck'] + (J['head'] - J['neck']) * {'neck01': 0, 'neck02': .33, 'neck03': .66, 'head': 1}[n]
            p = at(prev, p0)
            prev = T[n] = (R, p - R @ p0)
        self.wrist = {}
        for s, S, m in (('l', 'L', 1), ('r', 'R', -1)):
            self._leg(T, s, S, m, P.get('leg' + S, {}), Rh)
        for s, S, m in (('l', 'L', 1), ('r', 'R', -1)):
            self._arm(T, chest, s, S, m, P.get('arm' + S, {}))
        return T

    def point(self, T, on, s, S, m):
        """A place in the world: ('knee' | 'thigh' | 'face' | 'other', (outward, up, forward))."""
        name, d = on
        d = np.array(d, float) * [m, 1, 1]
        J = self.J
        if name in ('knee', 'thigh'):
            R, t = T['upperleg02' + S]
            q = J[f'{s}-knee'] if name == 'knee' else J[f'{s}-upper-leg'] * .45 + J[f'{s}-knee'] * .55
            return R @ q + t + d
        if name == 'face':
            R, t = T['head']
            return R @ ((J['l-eye'] + J['r-eye']) / 2 + d) + t
        return self.wrist['L' if S == 'R' else 'R'][0] + d

    def _arm(self, T, chest, s, S, m, a):
        J, R = self.J, chest[0]
        sh, el, wr = J[f'{s}-shoulder'], J[f'{s}-elbow'], J[f'{s}-hand']
        to = np.array(a.get('to', (.10, -.50, .08)), float) * [m, 1, 1]
        pole = np.array(a.get('pole', (.5, -.4, -.8)), float) * [m, 1, 1]
        size = (self.arm[0] + self.arm[1]) / .55                       # targets are written for an arm of 55 cm
        to = to * size
        if 'on' in a:                                                  # reach for something: a knee, the face, the other hand
            to = R.T @ (self.point(T, a['on'], s, S, m) - (R @ sh + chest[1]))
        lift = np.clip((unit(to)[1] + .35) / 1.35, 0, 1)              # raising the arm lifts the collar bone and shoulder blade
        shrug = a.get('shrug', 0) * .35
        cl = J[f'{s}-clavicle']
        Rc = R @ rot([0, 0, m * (lift * .42 + shrug)])
        p = R @ cl + chest[1]
        T['clavicle' + S] = (Rc, p - Rc @ cl)
        p = Rc @ sh + T['clavicle' + S][1]
        Rs = R @ rot([0, 0, m * (lift * .75 + shrug)])
        T['shoulder01' + S] = (Rs, p - Rs @ sh)
        W = p + R @ to                                                # two-bone reach
        A, B = self.arm
        d = np.linalg.norm(W - p)
        d2 = np.clip(d, abs(A - B) + .02, (A + B) * .995)
        ax = (W - p) / max(d, 1e-6)
        W = p + ax * d2
        ca = (A * A + d2 * d2 - B * B) / (2 * A * d2)
        side = R @ pole
        side = unit(side - ax * (side @ ax))
        E = p + ax * A * ca + side * A * np.sqrt(max(0, 1 - ca * ca))
        hinge0 = np.cross(el - sh, wr - el)
        hinge1 = np.cross(E - p, W - E)
        if np.linalg.norm(hinge1) < .01 * A * B:
            hinge1 = np.cross(ax, -side) * -1
            hinge1 = np.cross(E - p, side * -1)
        Fu = frame(E - p, hinge1).T @ frame(el - sh, hinge0)
        Sw = swing(R @ (el - sh), E - p) @ R
        Ru = halfway(Sw, Fu, .5)
        T['upperarm01' + S] = (Ru, p - Ru @ sh)
        mid = sh + (el - sh) * .3
        pm = Ru @ mid + T['upperarm01' + S][1]
        T['upperarm02' + S] = (Fu, pm - Fu @ mid)
        E = Fu @ el + T['upperarm02' + S][1]
        W = E + unit(W - E) * B
        Ff = frame(W - E, hinge1).T @ frame(wr - el, hinge0)
        T['lowerarm01' + S] = (Ff, E - Ff @ el)
        kn = J[f'{s}-finger-3-1']                                     # hand: finger direction and palm
        palm0 = np.cross(J[f'{s}-finger-2-1'] - wr, J[f'{s}-finger-5-1'] - wr) * -m
        h = a.get('hand')
        if h is None:
            Rhand = Ff
        else:
            f, n = (np.array(v, float) * [m, 1, 1] for v in h)
            Rhand = frame(f, n).T @ frame(kn - wr, palm0)
        W = Ff @ wr + T['lowerarm01' + S][1]
        T['hand' + S] = (Rhand, W - Rhand @ wr)
        Rl = halfway(Ff, frame(W - E, Rhand @ palm0).T @ frame(wr - el, palm0), .55)
        T['lowerarm02' + S] = (Rl, W - Rl @ wr)
        self.wrist[S] = (W, Rhand, Rhand @ unit(kn - wr), Rhand @ unit(palm0))
        curl = a.get('curl', .35)
        curl = [curl] * 5 if np.isscalar(curl) else curl
        spread = a.get('spread', 0)
        for i in range(1, 6):
            prev = T['hand' + S]
            f = J[f'{s}-finger-{i}-2'] - J[f'{s}-finger-{i}-1']
            axis = unit(np.cross(unit(f), palm0 if i > 1 else unit(np.cross(palm0, f)) * 0 + palm0))
            for j in range(1, 4):
                g = curl[i - 1] * (1.25 if i > 1 else .65) * (1, 1.05, .7)[j - 1]
                R0 = Rhand if j == 1 else prev[0]
                extra = rot(unit(palm0) * spread * (i - 3.2) * -.13 * m) if j == 1 and i > 1 else np.eye(3)
                Rf = R0 @ extra @ rot(axis * g)
                q = J[f'{s}-finger-{i}-{j}']
                p = prev[0] @ q + prev[1]
                prev = T[f'finger{i}-{j}{S}'] = (Rf, p - Rf @ q)

    def _leg(self, T, s, S, m, a, Rh):
        J = self.J
        hp, kn, an = J[f'{s}-upper-leg'], J[f'{s}-knee'], J[f'{s}-ankle']
        p = Rh @ hp + T['hips'][1]
        W = np.array(a.get('to', (.11, an[1], .0)), float) * [m, 1, 1]
        pole = np.array(a.get('pole', (.12, .1, 1)), float) * [m, 1, 1]
        A, B = self.leg
        d = np.linalg.norm(W - p)
        d2 = np.clip(d, abs(A - B) + .02, (A + B) * .998)
        ax = (W - p) / max(d, 1e-6)
        ca = (A * A + d2 * d2 - B * B) / (2 * A * d2)
        side = unit(pole - ax * (pole @ ax))
        K = p + ax * A * ca + side * A * np.sqrt(max(0, 1 - ca * ca))
        W = K + unit(p + ax * d2 - K) * B
        hinge1 = unit(np.cross(side, ax))                             # knees bend backward: the hinge points to his left
        fwd0 = np.array([0, 0, 1.])
        front1 = lambda dr: np.cross(hinge1, unit(dr)) * -1
        Ft = frame(K - p, front1(K - p)).T @ frame(kn - hp, fwd0)
        if (Ft @ fwd0) @ side < 0 and np.linalg.norm(np.cross(K - p, W - K)) > 1e-3:
            Ft = frame(K - p, -front1(K - p)).T @ frame(kn - hp, fwd0)
        Sw = swing(Rh @ (kn - hp), K - p) @ Rh
        R1 = halfway(Sw, Ft, .5)
        T['upperleg01' + S] = (R1, p - R1 @ hp)
        mid = hp + (kn - hp) * .3
        q = R1 @ mid + T['upperleg01' + S][1]
        T['upperleg02' + S] = (Ft, q - Ft @ mid)
        K = Ft @ kn + T['upperleg02' + S][1]
        f1 = front1(W - K)
        f1 = f1 if f1 @ (Ft @ fwd0) > -.2 and f1 @ np.array([0, .3, 1]) > -.3 else -f1
        Fs = frame(W - K, f1).T @ frame(an - kn, fwd0)
        T['lowerleg01' + S] = T['lowerleg02' + S] = (Fs, K - Fs @ kn)
        W = Fs @ an + T['lowerleg01' + S][1]
        toe = np.array(a.get('toe', (.22, 0, 1)), float) * [m, 1, 1]
        flat = (J[f'{s}-foot-1'] - an) * [1, 0, 1]
        Rf = frame(toe, (0, 1, 0)).T @ frame(flat, (0, 1, 0))
        T['foot' + S] = (Rf, W - Rf @ an)


def skin(v, W, T):
    """Linear blend skinning. W: {segment: weights}."""
    out = np.zeros_like(v)
    for k, w in W.items():
        i = np.nonzero(w > 1e-4)[0]
        if len(i):
            R, t = T[k]
            out[i] += w[i, None] * (v[i] @ R.T + t)
    return out


# ---- clothes, hair, shoes ----------------------------------------------------------------------------------------
class Garment:
    """A .mhclo and its .obj: where each vertex hangs on the base mesh, faces, uv and the skin it hides."""
    cache = {}

    def __new__(cls, path):
        if path not in cls.cache:
            cls.cache[path] = super().__new__(cls)
            cls.cache[path]._read(path)
        return cls.cache[path]

    def _read(self, path):
        ref, w, off, hide, mode, obj = [], [], [], [], '', None
        self.scale = []
        for line in open(path, encoding='utf8'):
            t = line.split()
            if not t or t[0].startswith('#'):
                continue
            if t[0] in ('x_scale', 'y_scale', 'z_scale'):
                self.scale.append(('xyz'.index(t[0][0]), int(t[1]), int(t[2]), float(t[3])))
            elif t[0] == 'obj_file':
                obj = t[1]
            elif t[0] == 'verts':
                mode = 'v'
            elif t[0] == 'delete_verts':
                mode = 'd'
            elif mode == 'v' and t[0].lstrip('-').isdigit():
                if len(t) == 1:
                    ref.append([int(t[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
                else:
                    ref.append([int(x) for x in t[:3]]); w.append([float(x) for x in t[3:6]]); off.append([float(x) for x in t[6:9]] if len(t) >= 9 else [0, 0, 0])
            elif mode == 'd' and t[0].isdigit():
                i = 0
                while i < len(t):
                    if i + 2 < len(t) and t[i + 1] == '-':
                        hide += range(int(t[i]), int(t[i + 2]) + 1); i += 3
                    else:
                        hide.append(int(t[i])); i += 1
        self.ref, self.w, self.off, self.hide = np.array(ref), np.array(w, float), np.array(off, float), np.array(hide, int)
        _, self.uv, self.faces, self.fuv, _ = mh._read_obj(os.path.join(os.path.dirname(path), obj))

    def fit(self, h):
        """Rest position on this body, metres above its own ground, and weights per segment."""
        v = h.v
        s = np.ones(3)
        for ax, a, b, d in self.scale:
            s[ax] = abs(v[a, ax] - v[b, ax]) / d
        x = (v[self.ref] * self.w[..., None]).sum(1) + self.off * s
        W = {k: np.maximum(0, (w[self.ref] * self.w).sum(1)) for k, w in SEGMENTS.items()}
        W = {k: w for k, w in W.items() if w.max() > 1e-3}
        tot = np.maximum(1e-6, sum(W.values()))
        return x * mh.SCALE, {k: w / tot for k, w in W.items()}


def garment(kind, name):
    d = os.path.join(SYSTEM, kind, name)
    return Garment(os.path.join(d, next(f for f in sorted(os.listdir(d)) if f.endswith('.mhclo'))))


def normals(v, faces):
    """Smooth vertex normals of a quad mesh."""
    n = np.zeros_like(v)
    fn = np.cross(v[faces[:, 2]] - v[faces[:, 0]], v[faces[:, 3]] - v[faces[:, 1]])
    for k in range(4):
        np.add.at(n, faces[:, k], fn)
    return n / np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]


def islands(faces, n):
    """Label of the connected part each face belongs to."""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 3]]])
    g = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n))
    _, lab = connected_components(g, directed=False)
    return lab[faces[:, 0]]
