"""Three nude reference bodies (athletic, heavy, lean) in the bind pose, all with the same vertices.

MakeHuman's base mesh stands in its own A-pose with its own limb lengths. Each limb is moved onto our joints with a
rotation, a translation and a stretch along the bone only, blended with MakeHuman's own weights, so muscles keep
their shape. Then every level of the trunk and the legs is brought to the girth of a football player (TRUNK and LEG
below: measured in photos against the helmet, docs/PLAYERS.md). Output: work/body.npz.
"""
import os
import numpy as np
import scipy.sparse as sp
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation as R
import mh
import rig

WORK = os.environ.get('ATHLETE_WORK', '/tmp/claude-0/s/702652787206/scratchpad/athlete/work')
os.makedirs(WORK, exist_ok=True)
NB = 13380  # vertices of the visible body in the MakeHuman base mesh
Z0 = -0.012 # depth of the axis of the trunk

HAND_SCALE = 0.93


def shape(kind):
    """The three body types as MakeHuman slider settings."""
    h = mh.Human()
    race = {'african': 0.55, 'caucasian': 0.35, 'asian': 0.10}
    if kind == 'face':          # only his head is used: the face picture and the helmet are fitted to it
        h.macro(muscle=1.0, weight=0.60, height=0.6, proportions=0.6, race=race)
        h.add('neck/measure-neck-circ-incr', 0.35)
    elif kind == 'athletic':    # 109 kg: linebackers, tight ends, big backs
        h.macro(muscle=1.0, weight=0.88, height=0.6, proportions=0.6, race=race)
        h.both('arms/{s}-upperarm-shoulder-muscle-incr', 0.5).both('arms/{s}-upperarm-muscle-incr', 0.5).both('arms/{s}-lowerarm-muscle-incr', 0.6)
        h.both('legs/{s}-upperleg-muscle-incr', 0.40).both('legs/{s}-lowerleg-muscle-incr', 0.35)
        h.add('torso/torso-vshape-incr', 0.35).add('torso/torso-muscle-dorsi-incr', 0.4).add('neck/measure-neck-circ-incr', 0.20)
        h.add('torso/measure-waist-circ-incr', 0.25).add('torso/measure-underbust-circ-incr', 0.25)
        h.add('torso/measure-hips-circ-incr', 0.20).add('buttocks/buttocks-volume-incr', 0.65)
    elif kind == 'heavy':       # 145 kg: linemen, strong first and round second
        h.macro(muscle=0.90, weight=1.0, height=0.6, proportions=0.6, race=race)
        h.add('stomach/stomach-pregnant-incr', 0.70).add('stomach/stomach-tone-decr', 0.5).add('stomach/stomach-navel-down', 0.4)
        h.add('torso/measure-waist-circ-incr', 1.0).add('torso/measure-underbust-circ-incr', 1.0)
        h.add('torso/measure-hips-circ-incr', 0.9).add('torso/torso-scale-depth-incr', 0.4)
        h.both('arms/{s}-upperarm-fat-incr', 0.4).both('arms/{s}-upperarm-muscle-incr', 0.6).both('arms/{s}-lowerarm-fat-incr', 0.3).both('arms/{s}-lowerarm-muscle-incr', 0.7)
        h.both('legs/{s}-upperleg-fat-incr', 0.6).both('legs/{s}-upperleg-muscle-incr', 0.5).both('legs/{s}-lowerleg-fat-incr', 0.5).both('legs/{s}-lowerleg-muscle-incr', 0.7)
        h.add('neck/measure-neck-circ-incr', 0.6).add('buttocks/buttocks-volume-incr', 0.9).add('head/head-fat-incr', 0.5)
    elif kind == 'lean':        # 85 kg: receivers and corners
        h.macro(muscle=1.0, weight=0.60, height=0.6, proportions=0.6, race=race)
        h.both('arms/{s}-upperarm-shoulder-muscle-incr', 0.5).both('arms/{s}-upperarm-muscle-incr', 0.35).both('arms/{s}-lowerarm-muscle-incr', 0.35)
        h.both('legs/{s}-upperleg-muscle-incr', 0.30).both('legs/{s}-lowerleg-muscle-incr', 0.15).add('torso/torso-vshape-incr', 0.35)
        h.add('torso/measure-waist-circ-incr', 0.10).add('torso/measure-underbust-circ-incr', 0.10).add('buttocks/buttocks-volume-incr', 0.4)
    return h


def _frame(x, up):
    """Rows: unit axis x, then 'up' made perpendicular, then their cross product."""
    x = x / np.linalg.norm(x)
    u = up - x * (x @ up)
    u /= np.linalg.norm(u)
    return np.stack([x, u, np.cross(x, u)])


def _limb(s0, s1, sup, t0, t1, tup):
    """Affine map: segment s0-s1 onto t0-t1, stretched along the segment only."""
    Fs, Ft = _frame(s1 - s0, sup), _frame(t1 - t0, tup)
    k = np.linalg.norm(t1 - t0) / np.linalg.norm(s1 - s0)
    A = Ft.T @ np.diag([k, 1, 1]) @ Fs
    return A, t0 - A @ s0


def _shift(d):
    return np.eye(3), np.asarray(d, float)


GROUPS = {
    'hips': ['root', 'pelvis', 'spine05'], 'spine': ['spine04', 'spine03'], 'chest': ['spine02', 'spine01', 'breast'],
    'neck': ['neck01', 'neck02', 'neck03'], 'clav': ['clavicle'], 'acro': ['shoulder01'],
    'uarm': ['upperarm01', 'upperarm02'], 'farm1': ['lowerarm01'], 'farm2': ['lowerarm02'],
    'hand': ['wrist', 'metacarpal', 'finger'], 'thigh': ['upperleg01', 'upperleg02'],
    'shin': ['lowerleg01', 'lowerleg02'], 'foot': ['foot'], 'toe': ['toe'],
}


def group_weights():
    """{group or groupL/groupR: weight vector}, normalised; anything unlisted (face) goes to 'head'."""
    out = {}
    for bone, (idx, w) in mh.rig_weights('default').items():
        k = idx < NB
        idx, w = idx[k], w[k]
        base, side = (bone[:-2], bone[-1]) if bone[-2:] in ('.L', '.R') else (bone, '')
        name = 'head'
        for g, pre in GROUPS.items():
            if any(base == p or (p in ('finger', 'metacarpal', 'toe') and base.startswith(p)) for p in pre):
                name = g
        if name in ('hips', 'spine', 'chest', 'neck', 'head'):
            side = ''
        a = out.setdefault(name + side, np.zeros(NB))
        np.add.at(a, idx, w)
    total = sum(out.values())
    for k in out:
        out[k] = out[k] / np.maximum(total, 1e-9)
    return out


# Metres from the axis: of the trunk by height (half the width, front, back), of the leg by the distance down from the hip joint
# (outer side, inner side, front, back). A photographed waist is nearly as wide as the chest above it, and the outer line of
# a leg in trousers runs straight from the hip to the knee: no wasp waist, no cyclist's thigh, no egg on two sticks.
TRUNK = dict(
    lean=[(0.86, .190, .160, .048), (0.93, .181, .140, .092), (1.00, .170, .137, .094), (1.06, .161, .136, .078), (1.13, .156, .136, .070), (1.20, .155, .139, .084), (1.27, .164, .143, .102), (1.34, .188, .143, .112), (1.41, .178, .134, .118)],
    athletic=[(0.86, .206, .172, .066), (0.93, .197, .153, .108), (1.00, .187, .151, .110), (1.06, .180, .152, .092), (1.13, .177, .153, .086), (1.20, .178, .158, .100), (1.27, .189, .168, .122), (1.34, .214, .169, .132), (1.41, .190, .150, .138)],
    heavy=[(0.86, .236, .188, .096), (0.93, .230, .180, .134), (1.00, .224, .200, .134), (1.06, .221, .215, .122), (1.13, .221, .220, .118), (1.20, .222, .216, .130), (1.27, .226, .206, .146), (1.34, .232, .194, .154), (1.41, .200, .166, .156)])
LEG = dict(
    lean=[(0.10, .086, .100, .122, .078), (0.17, .086, .100, .121, .070), (0.24, .079, .094, .115, .068), (0.31, .067, .082, .099, .064), (0.38, .059, .072, .080, .058), (0.45, .058, .060, .062, .070), (0.52, .066, .050, .045, .092), (0.60, .074, .058, .036, .100), (0.68, .067, .046, .030, .083), (0.76, .050, .028, .029, .062), (0.84, .037, .021, .041, .052)],
    athletic=[(0.10, .096, .106, .134, .093), (0.17, .099, .112, .132, .086), (0.24, .093, .109, .126, .082), (0.31, .079, .098, .110, .075), (0.38, .068, .084, .088, .067), (0.45, .066, .068, .068, .078), (0.52, .074, .062, .050, .104), (0.60, .085, .071, .041, .118), (0.68, .076, .057, .034, .101), (0.76, .055, .033, .033, .073), (0.84, .040, .025, .046, .056)],
    heavy=[(0.10, .118, .110, .147, .112), (0.17, .119, .121, .142, .104), (0.24, .114, .123, .134, .100), (0.31, .101, .114, .120, .092), (0.38, .088, .099, .097, .080), (0.45, .080, .080, .074, .088), (0.52, .085, .075, .056, .112), (0.60, .093, .083, .049, .131), (0.68, .083, .067, .039, .114), (0.76, .062, .042, .038, .084), (0.84, .045, .029, .049, .061)])


def _reach(at, r, edges, levels, wide=0.012):
    """How far r reaches where the surface crosses each of the levels of `at` (mean of three cuts close together)."""
    i, j = edges.T
    out = []
    for m in levels:
        cuts = []
        for h in (m - wide, m, m + wide):
            k = (at[i] - h) * (at[j] - h) < 0
            f = (h - at[i][k]) / (at[j][k] - at[i][k])
            q = r[i][k] + (r[j][k] - r[i][k]) * f
            if len(q) > 2:
                cuts.append(q.max())
        out.append(np.mean(cuts) if cuts else np.nan)
    return np.array(out)


def _factors(rows, at, rs, edges, first=None):
    """For each column of the table the factor that brings the surface to it, a smooth curve along `at`."""
    rows = np.array(rows)
    out = []
    for c, r in enumerate(rs):
        now = _reach(at, r, edges, rows[:, 0])
        if first and c in first:                               # above the crotch a leg has no inner side
            now[:first[c]] = np.nan
        k = rows[:, 1 + c] / now
        good = ~np.isnan(k)
        out.append(PchipInterpolator(rows[good, 0], k[good])(np.clip(at, rows[good, 0][0], rows[good, 0][-1])))
    return out


def girth(v, w, kind, faces):
    """The body with the girths of the tables above. The shape between them (muscles, hollows) stays MakeHuman's."""
    ramp = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 3]], faces[:, [3, 0]]])
    pick = lambda k: edges[k[edges].all(1)]
    x, y = v[:, 0], v[:, 1]
    d = np.zeros_like(v)
    # trunk
    t = np.clip(w['hips'] + w['spine'] + w['chest'], 0, 1)
    z = v[:, 2] - Z0
    fx, ff, fb = _factors(TRUNK[kind], y, (np.abs(x), z, -z), pick(t + w['thighL'] + w['thighR'] > 0.6))
    on = t * (1 - ramp(y, 1.36, 1.46))
    d[:, 0] = x * (fx - 1) * on
    d[:, 2] = z * (fb + (ff - fb) * ramp(z, -0.05, 0.05) - 1) * on
    # legs, in a frame that follows the bones: down, outward, forward
    P, B = rig.BIND_P, rig.B
    H, K, A = (P[B[n]] for n in ('thighL', 'shinL', 'footL'))
    fore, aft = np.linalg.norm(K - H), np.linalg.norm(A - K)
    d1, d2 = (K - H) / fore, (A - K) / aft
    for s, m in (('L', 1), ('R', -1)):
        q, lw = v * [m, 1, 1], np.clip(w['thigh' + s] + w['shin' + s] + w['foot' + s], 0, 1)
        # place along the leg: the plane between thigh and shin halves the knee
        cut = (q - K) @ ((d1 + d2) / np.linalg.norm(d1 + d2))
        u = np.where(cut > 0, fore + (q - K) @ d2, (q - H) @ d1)
        axis = np.where((cut > 0)[:, None], K + ((q - K) @ d2)[:, None] * d2, H + ((q - H) @ d1)[:, None] * d1)
        down = d1 + (d2 - d1) * ramp(cut, -0.08, 0.08)[:, None]
        down /= np.linalg.norm(down, axis=1, keepdims=True)
        ahead = np.cross(down, [1.0, 0, 0])
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
        out_ = np.cross(ahead, down)
        r = q - axis
        a, f = np.einsum('ij,ij->i', r, out_), np.einsum('ij,ij->i', r, ahead)
        fo, fi, ff, fb = _factors(LEG[kind], u, (a, -a, f, -f), pick((lw + t > 0.6) & (q[:, 0] > -0.001)), {1: 1})
        on = lw * (1 - ramp(u, 0.80, 0.875))
        d += (((a * (fi + (fo - fi) * ramp(a, -0.04, 0.04) - 1))[:, None] * out_
               + (f * (fb + (ff - fb) * ramp(f, -0.04, 0.04) - 1))[:, None] * ahead) * on[:, None]) * [m, 1, 1]
    return v + d


def volume(v, faces):
    """Litres."""
    a, b, c, e = (v[faces[:, i]] for i in range(4))
    return abs(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() + np.einsum('ij,ij->i', a, np.cross(c, e)).sum()) / 6 * 1000


def adjacency(faces, n):
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 3]], faces[:, [3, 0]]])
    e = e[e[:, 0] != e[:, 1]]
    m = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    m = ((m + m.T) > 0).astype(float)
    return sp.diags(1 / np.maximum(np.asarray(m.sum(1)).ravel(), 1)) @ m


def warp(h, weights, adj):
    """One MakeHuman body moved into our bind pose. Returns (NB, 3) positions."""
    v = h.verts()[:NB]
    lo, hi = v[:, 1].min(), v[:, 1].max()
    k = 1.875 / (hi - lo)
    v = (v - [0, lo, 0]) * k
    J = lambda n: (h.joint(n) - [0, lo, 0]) * k
    P, Rb, B = rig.BIND_P, rig.BIND_R, rig.B
    T = {}
    dh = P[B['thighL']][1] - J('l-upper-leg')[1]                # hips move down or up to our hip joints ...
    ds = P[B['upperArmL']][1] + 0.012 - J('l-scapula')[1]       # ... shoulders to ours, the spine stretches between
    T['hips'] = _shift([0, dh, 0.004])
    T['spine'] = _shift([0, dh * 0.62 + ds * 0.38, -0.014])
    T['chest'] = _shift([0, dh * 0.12 + ds * 0.88, -0.030])
    T['neck'] = _shift([0, ds * 0.5 + 0.0025, -0.030])
    T['head'] = _shift([0, 0.005, -0.024])
    for s, m in (('L', 1), ('R', -1)):
        q = s.lower()
        j = lambda n: J(f'{q}-{n}')
        S, E, W = j('shoulder'), j('elbow'), j('hand')
        S2, E2, W2 = P[B['upperArm' + s]], P[B['forearm' + s]], P[B['hand' + s]]
        T['clav' + s] = _shift([m * -0.004, ds, -0.034])
        T['acro' + s] = _shift(S2 - S)
        flex_s = np.cross(E - S, W - E)
        flex_t = np.cross(E2 - S2, W2 - E2)
        T['uarm' + s] = _limb(S, E, flex_s, S2, E2, flex_t)
        T['farm1' + s] = _limb(E, W, flex_s, E2, W2, flex_t)
        # Hand: rigid with a slight shrink, knuckle row on our finger joint, palm down in the bone's frame.
        M = [j(f'finger-{k}-1') for k in (2, 3, 4, 5)]
        mid = np.mean(M, 0)
        Fs = _frame(mid - W, M[0] - M[3])
        Rh = Rb[B['hand' + s]].as_matrix()
        Ft = _frame(Rh @ np.array([m, -0.03, 0.0]), Rh @ np.array([0, 0, 1.0]))
        A = Ft.T @ (Fs * HAND_SCALE)
        T['hand' + s] = (A, P[B['fingers' + s]] - A @ mid)
        # The wrist end of the forearm follows the hand's roll.
        T['farm2' + s] = _limb(E, W, M[0] - M[3], E2, W2, Rh @ np.array([0, 0, 1.0]))
        H, K, An = j('upper-leg') * [0.90, 1, 1], j('knee'), j('ankle')
        H2, K2, A2 = P[B['thigh' + s]], P[B['shin' + s]], P[B['foot' + s]]
        fwd = np.array([0, 0, 1.0])
        T['thigh' + s] = _limb(H, K, fwd, H2, K2, Rb[B['thigh' + s]].apply(fwd))
        T['shin' + s] = _limb(K, An, fwd, K2, A2, Rb[B['shin' + s]].apply(fwd))
        toe = j('foot-1')
        Fs = _frame(np.array([0, 0, 1.0]), np.array([0, 1.0, 0]))
        Rf = Rb[B['foot' + s]].as_matrix()
        Ft = _frame(Rf @ np.array([0, 0, 1.0]), Rf @ np.array([0, 1.0, 0]))
        A = Ft.T @ Fs
        T['foot' + s] = (A, A2 - A @ An)
        T['toe' + s] = T['foot' + s]
    out = np.zeros_like(v)
    for g, w in weights.items():
        A, t = T[g]
        out += w[:, None] * (v @ A.T + t)
    for s, m in (('L', 1), ('R', -1)):
        close_hand(out, s, Rb[B['hand' + s]].as_matrix() * [m, 1, 1], lambda k, i: T['hand' + s][0] @ J(f'{s.lower()}-finger-{k}-{i}') + T['hand' + s][1], adj)
    return out


def digit(k, s, adj):
    """How much every point belongs to one finger (1 the thumb) of one hand, 0..1."""
    w = np.zeros(NB)
    for bone, (idx, bw) in mh.rig_weights('default').items():
        if bone.startswith(f'finger{k}-') and bone.endswith('.' + s):
            np.add.at(w, idx[idx < NB], bw[idx < NB])
    for _ in range(4):
        w = 0.5 * w + 0.5 * (adj @ w)
    return np.clip(w, 0, 1)


def close_hand(v, s, axes, joint, adj):
    """The source hand is spread like a star. A player's fingers lie side by side and the thumb beside the palm: every finger
    turns around its own knuckle. axes: columns along the fingers, out of the back of the hand, toward the thumb."""
    x, y, z = axes.T
    for k in range(1, 6):
        a, d = joint(k, 1), joint(k, 4) - joint(k, 1)
        spread = np.arctan2(d @ z, d @ x)
        turn = np.cross(z, x) * (spread * 0.75 if k > 1 else np.radians(27)) + np.cross(z, -y) * (0 if k > 1 else np.radians(10))
        v += digit(k, s, adj)[:, None] * (R.from_rotvec(turn).apply(v - a) + a - v)


def build():
    ref = shape('athletic')
    faces, fuv = ref.body_faces()
    adj = adjacency(faces, NB)
    w = group_weights()
    for k in w:  # soften the source weights so the blends between limbs have no creases
        for _ in range(6):
            w[k] = 0.5 * w[k] + 0.5 * (adj @ w[k])
    out, face = {}, warp(shape('face'), w, adj)
    for kind in ('athletic', 'heavy', 'lean'):
        out[kind] = warp(shape(kind), w, adj)
        out[kind] = girth(out[kind], w, kind, faces)
    top = np.clip(w['head'] * 1.25 - 0.125, 0, 1)[:, None]
    move = (face - out['athletic']) * top
    for kind in out:            # everybody carries the same skull; what differs between the bodies stays as it is
        out[kind] = out[kind] + move
    np.savez_compressed(os.path.join(WORK, 'body.npz'), faces=faces, fuv=fuv, uv=ref.uv,
                        groups=np.array(list(w)), gw=np.stack(list(w.values()), 1), thumb=digit(1, 'L', adj) + digit(1, 'R', adj), **out)
    return out, faces


if __name__ == '__main__':
    out, faces = build()
    for k, v in out.items():
        print(f'{k:9s}{volume(v, faces):6.1f} litres')
