"""Meridian studio driver. One design = designs/<garment>/<hour>/art.py exposing META and art(panel, c, pp).
  python3 studio.py preview <garment>/<hour> [lat ...] [--pp 14] [--guides] [--zoom]   -> preview.png (5 colorways, front + back, on the garment)
  python3 studio.py flat <garment>/<hour> [lat] [--pp 30]                               -> flat.png (one colorway, artwork flat on the pattern, 10 cm grid)
  python3 studio.py crop <garment>/<hour> <panel> x0 y0 x1 y1 [lat] [--pp 80]           -> crop.png (print-scale detail, cm)
  python3 studio.py check <garment>/<hour>                                              -> validates META and measures the art"""
import sys, os, json, time, importlib.util, functools, traceback
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'NUMBA_NUM_THREADS'): os.environ.setdefault(k, '1')
import numpy as np, cv2; cv2.setNumThreads(1)
S = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, S)
from atelier.core import *
LATS = ['66N', '23N', '0', '23S', '66S']; HOURS = {'06': 'First Light', '12': 'High Noon', '18': 'Golden Hour', '00': 'Dead of Night'}
@functools.lru_cache(None)
def spec(gid): return json.load(open(f'{S}/garments/{gid}/spec.json'))
def size(gid, panel, pp): c = spec(gid)['canvas'][panel]; return int(round(c['w']*pp)), int(round(c['h']*pp))
def canvas(gid, panel, pp): w, h = size(gid, panel, pp); return np.zeros((h, w, 4), np.float32)
def outline(gid, panel, pp):
    """garment silhouette of a panel as a mask"""
    w, h = size(gid, panel, pp); m = np.zeros((h, w), np.uint8); cv2.fillPoly(m, [np.round(np.array(spec(gid)['outline'][panel])*pp*16).astype(np.int32)], 255, cv2.LINE_AA, 4); return m.astype(np.float32)/255
def zone(gid, panel, name, pp):
    """mask of a garment zone: trim sleeves yoke pocket collar placket waistband cuffs"""
    w, h = size(gid, panel, pp); z = np.load(f'{S}/garments/{gid}/trim.npz')[panel]; return cv2.resize(((z >> spec(gid)['zones'].index(name)) & 1).astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
def panels(gid): return list(spec(gid)['canvas'])
def load_design(d):
    d = d.strip('/'); d = d if d.startswith('/') else f'{S}/designs/{d}'; p = f'{d}/art.py'; os.path.exists(p) and os.makedirs(f'{d}/cache', exist_ok=True); sys.path.insert(0, d); sp = importlib.util.spec_from_file_location('art_'+d.replace('/', '_').replace('-', '_'), p); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); m.dir = d; return m
def render(m, panel, c, pp):
    a = m.art(panel, c, pp)
    if a is None: return None
    w, h = size(m.META['garment'], panel, pp); a = np.asarray(a, np.float32)
    if a.shape[:2] != (h, w):
        if abs(a.shape[0]-h) > 3 or abs(a.shape[1]-w) > 3: raise ValueError(f'art({panel!r}) returned {a.shape[1]}x{a.shape[0]} px, canvas at pp={pp} is {w}x{h}')
        a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    return a
def flat(gid, panel, a, c, pp, guides=False):
    o = outline(gid, panel, pp); base = solid(o.shape[1], o.shape[0], c['garment'])
    for z, k in (('trim', 'trim'),): 
        if c.get(k): base = over(base, ink(zone(gid, panel, z, pp), c[k]))
    for z, hx in (c.get('zones') or {}).items(): base = over(base, ink(zone(gid, panel, z, pp), hx))
    if a is not None: base = over(base, a)
    base[..., 3] *= o; bg = solid(o.shape[1], o.shape[0], '#c9cbc9'); im = over(bg, base); e = cv2.Canny((o*255).astype(np.uint8), 50, 150)
    if guides:
        lab = (im[..., :3]*255).astype(np.uint8).copy(); H, W = o.shape; I = spec(gid)['landmarks'][panel]
        for i in range(0, int(W/pp)+1, 10): cv2.line(lab, (int(i*pp), 0), (int(i*pp), H), (255, 90, 90) if i % 50 else (255, 0, 0), 1); cv2.putText(lab, str(i), (int(i*pp)+2, 11), 0, .38, (255, 0, 0), 1, cv2.LINE_AA)
        for i in range(0, int(H/pp)+1, 10): cv2.line(lab, (0, int(i*pp)), (W, int(i*pp)), (255, 90, 90) if i % 50 else (255, 0, 0), 1); cv2.putText(lab, str(i), (2, int(i*pp)-2), 0, .38, (255, 0, 0), 1, cv2.LINE_AA)
        for k in ('armhole',):
            for q in I.get(k, []): cv2.polylines(lab, [np.round(np.array(q)*pp).astype(np.int32)], False, (0, 90, 255), 1, cv2.LINE_AA)
        if I.get('pocket_polygon'): cv2.polylines(lab, [np.round(np.array(I['pocket_polygon'])*pp).astype(np.int32)], True, (0, 90, 255), 1, cv2.LINE_AA)
        for k in ('neck_body_y', 'yoke_seam_y', 'rib_top_y', 'waistband_bottom_y', 'hem_y'):
            if I.get(k) is not None: y = int(I[k]*pp); cv2.line(lab, (0, y), (W, y), (0, 90, 255), 1); cv2.putText(lab, k, (W-130, y-3), 0, .4, (0, 60, 200), 1, cv2.LINE_AA)
        im = np.dstack([lab.astype(np.float32)/255, np.ones((H, W), np.float32)])
    return im
def mockup(gid, view, arts, c, bg='#d4d6d3', full=False):
    import mock; s = mock.Shot(gid, view); im = s.compose(arts, color=c['garment'], trim=c.get('trim'), cord=c.get('cord'), button=c.get('button'), inside=c.get('inside'), zones=c.get('zones'), sheen=c.get('sheen', .55)); return im if full else mock.on_bg(im, bg)
def has_shot(gid): return all(os.path.exists(f'{S}/garments/{gid}/{v}.npz') for v in ('front', 'back'))
def colour(m, lat): return next(c for c in m.META['colors'] if c['lat'] == lat)
def preview(d, lats=None, pp=14, guides=False):
    m = load_design(d); gid = m.META['garment']; cols = []; t = time.time()
    for c in m.META['colors']:
        if lats and c['lat'] not in lats: continue
        A = {p: render(m, p, c, pp) for p in panels(gid)}
        if has_shot(gid): ims = [mockup(gid, v, A, c) for v in ('front', 'back')]
        else: ims = [flat(gid, v, A[v], c, pp, guides) for v in ('front', 'back')]
        H = 760 if not lats or len(lats) > 2 else 1100; ims = [resize(i, int(i.shape[1]*H/i.shape[0]), H) for i in ims]; col = np.vstack(ims); lab = np.full((26, col.shape[1], 3), 242, np.uint8); cv2.putText(lab, f"{c['lat']}  {c['name']}", (6, 18), 0, .5, (20, 20, 20), 1, cv2.LINE_AA); cols.append(np.vstack([np.dstack([lab.astype(np.float32)/255, np.ones(lab.shape[:2], np.float32)]), col]))
    out = f'{m.dir}/preview.png'; save(out, np.hstack(cols)); print(out, np.hstack(cols).shape, 'mockup' if has_shot(gid) else 'FLAT (garment photo not ready yet)', round(time.time()-t, 1), 's')
def main(a):
    f = {k: a.pop(a.index(k)) and True for k in ('--guides', '--zoom') if k in a}; pp = float(a.pop(a.index('--pp')+1)) if '--pp' in a else None; a = [x for x in a if x != '--pp']; cmd, d, *r = a
    if cmd == 'preview': preview(d, r or None, pp or 14, '--guides' in f)
    if cmd == 'flat':
        m = load_design(d); c = colour(m, r[0] if r else '0'); g = m.META['garment']; ims = [flat(g, p, render(m, p, c, pp or 24), c, pp or 24, '--guides' in f) for p in panels(g)]; H = max(i.shape[0] for i in ims); save(f'{m.dir}/flat.png', np.hstack([np.pad(i, ((0, H-i.shape[0]), (0, 8), (0, 0)), constant_values=1) for i in ims])); print(f'{m.dir}/flat.png')
    if cmd == 'crop':
        m = load_design(d); p, x0, y0, x1, y1 = r[0], *map(float, r[1:5]); c = colour(m, r[5] if len(r) > 5 else '0'); q = pp or 80; im = flat(m.META['garment'], p, render(m, p, c, q), c, q); save(f'{m.dir}/crop.png', im[int(y0*q):int(y1*q), int(x0*q):int(x1*q)]); print(f'{m.dir}/crop.png', int((x1-x0)*q), 'x', int((y1-y0)*q), 'px')
    if cmd == 'check': check(d)
    if cmd == 'print':   # transparent artwork for a printer: studio.py print <garment/hour> [latitude] --pp 60 (150 dpi) or 118 (300 dpi)
        m = load_design(d); c = colour(m, r[0] if r else '0'); g = m.META['garment']; q = pp or 60; os.makedirs(f'{m.dir}/print', exist_ok=True)
        for p in panels(g):
            a_ = render(m, p, c, q)
            if a_ is None or a_[..., 3].max() < .02: continue
            f_ = f"{m.dir}/print/{c['lat']}-{p}.png"; save(f_, a_); w_, h_ = size(g, p, 1); print(f_, a_.shape[1], 'x', a_.shape[0], 'px,', round(w_, 1), 'x', round(h_, 1), 'cm')
def check(d):
    m = load_design(d); M = m.META; g = M['garment']; bad = []
    for k in ('id', 'garment', 'hour', 'name', 'line', 'story', 'technique', 'print', 'colors'): 
        if not M.get(k): bad.append('META missing '+k)
    if [c.get('lat') for c in M['colors']] != LATS: bad.append('colors must be in order '+' '.join(LATS))
    for c in M['colors']:
        for k in ('name', 'garment', 'swatch'):
            if not c.get(k): bad.append(f"{c.get('lat')}: missing {k}")
    if len({c['garment'].lower() for c in M['colors']}) < 5: bad.append('garment colours repeat')
    if len(M['line']) > 110: bad.append('line longer than 110 characters')
    import re
    if re.search(r'rolex|audemars|\bAP\b|royal oak|chrome hearts|ralph lauren|\bpolo\b|young ?la|travis|drake|kendrick|cactus|nike|jordan|lakers|\bNBA\b|\bNFL\b|yankee|supreme|louis|gucci', repr(M), re.I): bad.append('real brand or person named in META')
    c = M['colors'][2]
    for p in panels(g):
        a = render(m, p, c, 10)
        if a is None: print(' ', p, 'blank'); continue
        ys, xs = np.where(a[..., 3] > .05); print(' ', p, f'art covers {xs.min()/10:.1f}-{xs.max()/10:.1f} cm across, {ys.min()/10:.1f}-{ys.max()/10:.1f} cm down' if len(xs) else 'EMPTY')
        if not len(xs): bad.append(p+' is empty')
        if not np.isfinite(a).all() or a.min() < -.01 or a.max() > 1.01: bad.append(p+' has values outside 0..1')
    print('PASS' if not bad else 'FIX: '+'; '.join(bad)); return not bad
if __name__ == '__main__': main(sys.argv[1:])
