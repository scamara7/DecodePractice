"""
Packs the photographed people into assets/stadium/: people-L.webp (own colours), people-L-m.webp (three and a half grey panels
under each other: coverage, light on the main dye, light on the second dye, and at half size the normal's x and y), the same
again at half size (people-S), and people.json with the place of every picture.

  python pack.py [pixels per metre of the large file]
"""
import json
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from crowd import CAST  # noqa: E402
OUT = os.path.join(HERE, '../../assets/stadium')
WORK = os.environ.get('CROWD_WORK', '/tmp/claude-0/s/702652787206/scratchpad/wave7/stadium/work')
SLOTS = 14
VIEWS = (0, 42, 86, 180)
GAIN = 1.25                                                          # brightest white cloth ends just under full scale
PAD = 6


def shrink(a, k):
    """Area average by the factor k (k >= 1), channels last."""
    if abs(k - 1) < 1e-3:
        return a
    h, w = a.shape[:2]
    H, W = max(1, int(round(h / k))), max(1, int(round(w / k)))
    return np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32), 'F').resize((W, H), Image.BOX if k > 1.6 else Image.LANCZOS)) for c in range(a.shape[2])], -1)


def grow(a, cov, steps=6):
    """Let the colours run out over the edge, then fade to the average: nothing foreign gets into the smaller mip levels, and it packs well."""
    v, w = a * cov[..., None], cov.copy()
    out, done = np.where(cov[..., None] > .05, a, 0), cov > .05
    s = 1.
    for _ in range(steps):
        bv = np.stack([nd.gaussian_filter(v[..., c], s) for c in range(a.shape[2])], -1)
        bw = nd.gaussian_filter(w, s)
        new = (bw > 1e-3) & ~done
        out[new] = (bv / np.maximum(bw, 1e-6)[..., None])[new]
        done |= new
        s *= 2
    m = (v.sum((0, 1)) / max(1e-6, w.sum()))
    out[~done] = m
    return out


def cells(ppm):
    """Every picture, cut out: dict per (person, slot, view) with metres and planes."""
    out, people = {}, []
    files = sorted(f for f in os.listdir(WORK) if f.endswith('.npz') and f.startswith(('fan-', 'side-')))
    for p, f in enumerate(files):
        o = np.load(os.path.join(WORK, f))
        step, tall, src = (float(x) for x in o['stage']) if 'stage' in o else (1.9, 2.62, 112.)
        n = int(o['slots']) if 'slots' in o else SLOTS
        views = [int(k[3:]) for k in o.files if k.startswith('own')]
        fan = f.startswith('fan')
        c = CAST[int(f[4:6])] if fan else {}
        people.append(dict(top=c['top'], often=c.get('often', 1)) if fan else dict(role=str(o['role']), often=0))
        for a in views:
            own, dye, nrm = (o[f'{k}{a}'].astype(np.float32) for k in ('own', 'dye', 'nrm'))
            res = own.shape[0] / tall
            zero = (tall / 2 + (tall / 2 - .1) * np.cos(np.radians(5))) * res   # row of the floor
            for i in range(n):
                c = (i + .5) * step * res
                x0, x1 = int(round(c - step / 2 * res)), int(round(c + step / 2 * res))
                y1 = int(round(zero - (-.03 if not fan else .28 if i < 6 else .42) * res))   # the row in front hides a fan's legs
                A = own[:y1, x0:x1, 3]
                hit = nd.binary_opening(A > .12, iterations=1)
                ys, xs = np.nonzero(hit.any(1))[0], np.nonzero(hit.any(0))[0]
                t, b, l, r = ys[0] - 1, min(y1, ys[-1] + 2), max(0, xs[0] - 1), min(x1 - x0, xs[-1] + 2)
                t = max(0, t)
                part = lambda q: q[t:b, x0 + l:x0 + r]
                q = np.concatenate([part(own)[..., :3] * GAIN, part(own)[..., 3:], part(dye) * GAIN, part(nrm)[..., :2]], -1)
                q = shrink(q, res / ppm * (2 if fan and a == 180 else 1))     # few ever see a fan from behind
                out[p, i, a] = dict(q=q, x=(x0 + l - c) / res, y=(zero - b) / res, w=(r - l) / res, h=(b - t) / res)
    return out, people


def place(sizes, width):
    """Skyline packing, tallest first. Returns positions and the height."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    sky = np.zeros(width, int)
    pos = [None] * len(sizes)
    for i in order:
        w, h = sizes[i][0] + PAD, sizes[i][1] + PAD
        m = nd.maximum_filter1d(sky, w, origin=-(w // 2) if w % 2 else -(w // 2) + 0)[:width - w + 1] if w > 1 else sky
        x = int(np.argmin(m))
        y = int(sky[x:x + w].max())
        sky[x:x + w] = y + h
        pos[i] = (x + PAD // 2, y + PAD // 2)
    return pos, int(sky.max())


def main():
    ppm = float(sys.argv[1]) if len(sys.argv) > 1 else 84.
    os.makedirs(OUT, exist_ok=True)
    C, people = cells(ppm)
    keys = list(C)
    width = 4096
    pos, height = place([(C[k]['q'].shape[1], C[k]['q'].shape[0]) for k in keys], width)
    height = (height + 7) // 8 * 8
    print(len(keys), 'pictures', width, 'x', height)
    cov = np.zeros((height, width), np.float32)
    col = np.zeros((height, width, 7), np.float32)                     # r g b dye1 dye2 nx ny, all divided by coverage
    for k, (x, y) in zip(keys, pos):
        q = C[k]['q']
        h, w = q.shape[:2]
        a = np.clip(q[..., 3], 0, 1)
        d = np.concatenate([q[..., :3], q[..., 4:]], -1) / np.maximum(a, .04)[..., None]
        e = PAD // 2
        a2, d2 = np.pad(a, e), np.pad(d, ((e, e), (e, e), (0, 0)))
        g = grow(d2, a2)
        cov[y - e:y + h + e, x - e:x + w + e] = np.maximum(cov[y - e:y + h + e, x - e:x + w + e], a2)
        col[y - e:y + h + e, x - e:x + w + e] = g
    enc = lambda v: np.clip(v, 0, 1) ** .5
    byte = lambda v: (np.clip(v, 0, 1) * 255 + .5).astype(np.uint8)
    half = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, *a.shape[2:]).mean((1, 3))
    size = {}
    for name, f, q1, q2 in (('L', lambda a: a, 74, 62), ('S', half, 78, 66)):
        c, a, m = f(col[..., :3]), f(cov), f(col[..., 3:])
        Image.fromarray(byte(enc(c))).save(os.path.join(OUT, f'people-{name}.webp'), quality=q1, method=6)
        n = np.concatenate([half(m[..., 2]) * .5 + .5, half(m[..., 3]) * .5 + .5], 1)
        grey = np.concatenate([a, enc(m[..., 0]), enc(m[..., 1]), n], 0)
        Image.fromarray(byte(grey)).save(os.path.join(OUT, f'people-{name}-m.webp'), quality=q2, method=6)
        size[name] = [os.path.getsize(os.path.join(OUT, f'people-{name}{s}.webp')) for s in ('', '-m')]
    table = {'ppm': ppm, 'size': [width, height], 'gain': GAIN, 'people': people, 'cells': []}
    for k, (x, y) in zip(keys, pos):
        c = C[k]
        h, w = c['q'].shape[:2]
        table['cells'].append([k[0], k[1], k[2], x, y, w, h, round(c['x'], 3), round(c['y'], 3), round(c['w'], 3), round(c['h'], 3)])
    with open(os.path.join(OUT, 'people.json'), 'w') as fh:
        json.dump(table, fh, separators=(',', ':'))
    print('bytes', size, 'json', os.path.getsize(os.path.join(OUT, 'people.json')))


if __name__ == '__main__':
    main()
