"""MakeHuman base mesh and shape targets (CC0) read straight from the MPFB data folder.

Everything leaves this module in the game's frame: metres, y up, facing +z, the character's left at +x.
MPFB itself is never run; only its CC0 mesh, target, weight and joint tables are read.
"""
import gzip
import json
import os
import numpy as np

DATA = os.environ.get('MPFB_DATA', '/tmp/claude-0/s/702652787206/scratchpad/athlete/mpfb/data')
SCALE = 0.1  # MakeHuman works in decimetres


class Human:
    def __init__(self):
        self.v, self.uv, self.faces, self.fuv, self.groups = _read_obj(os.path.join(DATA, '3dobjs/base.obj'))
        self.base = self.v.copy()
        with open(os.path.join(DATA, 'mesh_metadata/basemesh_vertex_groups.json')) as f:
            raw = json.load(f)
        self.vgroups = {k: np.concatenate([np.arange(a, b + 1) for a, b in r]) for k, r in raw.items()}

    def add(self, name, weight=1.0):
        """Add one shape target. name is relative to data/targets, without the extension."""
        if abs(weight) < 1e-6:
            return self
        idx, d = _read_target(os.path.join(DATA, 'targets', name + '.target.gz'))
        self.v[idx] += d * weight
        return self

    def macro(self, muscle=0.5, weight=0.5, height=0.5, proportions=0.5, race=None):
        """The 'macro' sliders of MakeHuman for a young man. All 0..1."""
        race = race or {'african': 1 / 3, 'asian': 1 / 3, 'caucasian': 1 / 3}
        for r, w in race.items():
            self.add(f'macrodetails/{r}-male-young', w)
        for mn, mw in _split(muscle, 'muscle'):
            for wn, ww in _split(weight, 'weight'):
                k = mw * ww
                self.add(f'macrodetails/universal-male-young-{mn}-{wn}', k)
                h = 'maxheight' if height > 0.5 else 'minheight'
                self.add(f'macrodetails/height/male-young-{mn}-{wn}-{h}', k * abs(height - 0.5) * 2)
                p = 'idealproportions' if proportions > 0.5 else 'uncommonproportions'
                self.add(f'macrodetails/proportions/male-young-{mn}-{wn}-{p}', k * abs(proportions - 0.5) * 2)
        return self

    def both(self, name, weight):
        """Left and right version of a limb target: name uses {s} for the side letter."""
        for s in 'lr':
            self.add(name.format(s=s), weight)
        return self

    def joint(self, name):
        """Centre of a joint cube, e.g. 'l-elbow'."""
        return self.v[self.vgroups['joint-' + name]].mean(0) * SCALE

    def verts(self):
        return self.v * SCALE

    def body_faces(self):
        """Quads of the visible skin only (no helper geometry)."""
        return self.faces[self.groups == 'body'], self.fuv[self.groups == 'body']


def _split(x, kind):
    lo, mid, hi = 'min' + kind, 'average' + kind, 'max' + kind
    if x <= 0.5:
        return [(lo, 1 - x * 2), (mid, x * 2)]
    return [(mid, 2 - x * 2), (hi, x * 2 - 1)]


def _read_obj(path):
    v, vt, f, ft, g, cur = [], [], [], [], [], ''
    with open(path) as fh:
        for line in fh:
            t = line.split()
            if not t:
                continue
            if t[0] == 'v':
                v.append([float(x) for x in t[1:4]])
            elif t[0] == 'vt':
                vt.append([float(x) for x in t[1:3]])
            elif t[0] == 'g':
                cur = t[1]
            elif t[0] == 'f':
                a = [p.split('/') for p in t[1:]]
                vi = [int(p[0]) - 1 for p in a]
                ti = [int(p[1]) - 1 if len(p) > 1 and p[1] else 0 for p in a]
                if len(vi) == 3:
                    vi.append(vi[2]); ti.append(ti[2])
                f.append(vi); ft.append(ti); g.append(cur)
    return np.array(v, np.float64), np.array(vt, np.float64), np.array(f, np.int64), np.array(ft, np.int64), np.array(g)


_cache = {}


def _read_target(path):
    if path not in _cache:
        idx, d = [], []
        with gzip.open(path, 'rt') as fh:
            for line in fh:
                if line.startswith('#') or not line.strip():
                    continue
                a = line.split()
                idx.append(int(a[0])); d.append([float(x) for x in a[1:4]])
        _cache[path] = (np.array(idx, np.int64), np.array(d, np.float64).reshape(-1, 3))
    return _cache[path]


def rig_weights(rig='default'):
    """{bone: (vertex indices, weights)} of a MakeHuman rig."""
    with open(os.path.join(DATA, f'rigs/standard/weights.{rig}.json')) as f:
        raw = json.load(f)['weights']
    out = {}
    for k, pairs in raw.items():
        if pairs:
            a = np.array(pairs, np.float64)
            out[k] = (a[:, 0].astype(np.int64), a[:, 1])
    return out
