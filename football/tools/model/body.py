"""Three nude reference bodies (athletic, heavy, lean) in the bind pose, all with the same vertices.

MakeHuman's base mesh stands in its own A-pose with its own limb lengths. Each limb is moved onto our joints with a
rotation, a translation and a stretch along the bone only, blended with MakeHuman's own weights, so muscles keep
their shape. Output: work/body.npz.
"""
import os
import numpy as np
import scipy.sparse as sp
import mh
import rig

WORK = os.environ.get('ATHLETE_WORK', '/tmp/claude-0/s/702652787206/scratchpad/athlete/work')
os.makedirs(WORK, exist_ok=True)
NB = 13380  # vertices of the visible body in the MakeHuman base mesh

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
        h.both('arms/{s}-upperarm-shoulder-muscle-incr', 0.5)
        h.both('legs/{s}-upperleg-muscle-incr', 0.40).both('legs/{s}-lowerleg-muscle-incr', 0.35)
        h.add('torso/torso-vshape-incr', 0.35).add('torso/torso-muscle-dorsi-incr', 0.4).add('neck/measure-neck-circ-incr', 0.20)
        h.add('torso/measure-waist-circ-incr', 0.25).add('torso/measure-underbust-circ-incr', 0.25)
        h.add('torso/measure-hips-circ-incr', 0.20).add('buttocks/buttocks-volume-incr', 0.65)
    elif kind == 'heavy':       # 145 kg: linemen, strong first and round second
        h.macro(muscle=0.90, weight=1.0, height=0.6, proportions=0.6, race=race)
        h.add('stomach/stomach-pregnant-incr', 0.70).add('stomach/stomach-tone-decr', 0.5).add('stomach/stomach-navel-down', 0.4)
        h.add('torso/measure-waist-circ-incr', 1.0).add('torso/measure-underbust-circ-incr', 1.0)
        h.add('torso/measure-hips-circ-incr', 0.9).add('torso/torso-scale-depth-incr', 0.4)
        h.both('arms/{s}-upperarm-fat-incr', 0.4).both('arms/{s}-upperarm-muscle-incr', 0.3).both('arms/{s}-lowerarm-fat-incr', 0.3)
        h.both('legs/{s}-upperleg-fat-incr', 0.6).both('legs/{s}-upperleg-muscle-incr', 0.5).both('legs/{s}-lowerleg-fat-incr', 0.5).both('legs/{s}-lowerleg-muscle-incr', 0.7)
        h.add('neck/measure-neck-circ-incr', 0.6).add('buttocks/buttocks-volume-incr', 0.9).add('head/head-fat-incr', 0.5)
    elif kind == 'lean':        # 85 kg: receivers and corners
        h.macro(muscle=1.0, weight=0.60, height=0.6, proportions=0.6, race=race)
        h.both('arms/{s}-upperarm-shoulder-muscle-incr', 0.5).both('arms/{s}-upperarm-muscle-incr', 0.25)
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


def adjacency(faces, n):
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 3]], faces[:, [3, 0]]])
    e = e[e[:, 0] != e[:, 1]]
    m = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    m = ((m + m.T) > 0).astype(float)
    return sp.diags(1 / np.maximum(np.asarray(m.sum(1)).ravel(), 1)) @ m


def warp(h, weights, smooth):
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
    return out


def build():
    ref = shape('athletic')
    faces, fuv = ref.body_faces()
    adj = adjacency(faces, NB)
    w = group_weights()
    for k in w:  # soften the source weights so the blends between limbs have no creases
        for _ in range(6):
            w[k] = 0.5 * w[k] + 0.5 * (adj @ w[k])
    out, face = {}, warp(shape('face'), w, None)
    for kind in ('athletic', 'heavy', 'lean'):
        out[kind] = warp(shape(kind), w, None)
    # Linemen are wide where others have a waist: MakeHuman's heavy man only grows a belly.
    v, y = out['heavy'], out['heavy'][:, 1]
    step = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((y - a) / (b - a), 0, 1))
    trunk = np.clip(w['hips'] + w['spine'] + w['chest'], 0, 1)
    v[:, 0] *= 1 + 0.17 * trunk * step(0.84, 1.02) * (1 - step(1.18, 1.40))
    v[:, 2] -= 0.016 * trunk * step(0.98, 1.10) * (1 - step(1.16, 1.36)) * np.clip(-v[:, 2] / 0.05, 0, 1)
    top = np.clip(w['head'] * 1.25 - 0.125, 0, 1)[:, None]
    move = (face - out['athletic']) * top
    for kind in out:            # everybody carries the same skull; what differs between the bodies stays as it is
        out[kind] = out[kind] + move
    np.savez_compressed(os.path.join(WORK, 'body.npz'), faces=faces, fuv=fuv, uv=ref.uv,
                        groups=np.array(list(w)), gw=np.stack(list(w.values()), 1), **out)
    return out, faces


if __name__ == '__main__':
    out, faces = build()
    for k, v in out.items():
        print(k, np.round(v.min(0), 3), np.round(v.max(0), 3))
