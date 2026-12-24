"""Little embroidery drafting table: draw in millimetres (y down, centre 0,0), stitch with atelier.thread."""
import sys, os, hashlib, functools, numpy as np, cv2
sys.path.insert(0, (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import thread as T, lettering as L
from shapely.geometry import Polygon, LineString, Point, MultiPolygon, box as sbox
from shapely.ops import unary_union
from shapely import affinity as A
HERE = os.path.dirname(os.path.abspath(__file__))

# ---- drawing
def spl(p, closed=True, n=14):
    """Catmull-Rom through points; a point with a third value 1 is a hard corner"""
    P = [np.array(q[:2], float) for q in p]; K = [len(q) > 2 and q[2] for q in p]; N = len(P); out = []
    rng_ = range(N if closed else N-1)
    def tan(i, side):
        if K[i % N] or (not closed and i in (0, N-1)):
            a, b = (P[i % N], P[(i+1) % N]) if side > 0 else (P[(i-1) % N], P[i % N]); return (b-a)
        return (P[(i+1) % N]-P[(i-1) % N])/2
    for i in rng_:
        a, b = P[i], P[(i+1) % N]; m0, m1 = tan(i, 1), tan((i+1), -1); l = np.hypot(*(b-a))
        for m in (0, 1):
            pass
        k0 = min(1, 1.6*l/max(np.hypot(*m0), 1e-6)); k1 = min(1, 1.6*l/max(np.hypot(*m1), 1e-6)); m0, m1 = m0*k0, m1*k1
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append((2*t**3-3*t*t+1)*a+(t**3-2*t*t+t)*m0+(-2*t**3+3*t*t)*b+(t**3-t*t)*m1)
    if not closed: out.append(P[-1])
    return np.array(out)
def sp(p, closed=True): g = Polygon(spl(p, True)); return g if g.is_valid else g.buffer(0)
def poly(*p): return Polygon(p)
def ln(p, w=1.2, w1=None, smooth=True, wm=None):
    """a stroke; w -> w1 taper, wm = width in the middle"""
    q = spl(p, False) if smooth and len(p) > 2 else np.array([a[:2] for a in p], float)
    if w1 is None and wm is None: return LineString(q).buffer(w/2, 12)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; t = d/d[-1]; w1 = w if w1 is None else w1
    n = max(8, int(d[-1]/.6)); u = np.linspace(0, 1, n); X = np.interp(u, t, q[:, 0]); Y = np.interp(u, t, q[:, 1]); W = w+(w1-w)*u if wm is None else np.interp(u, [0, .5, 1], [w, wm, w1])
    c = [Point(x, y).buffer(max(k, .12)/2, 10) for x, y, k in zip(X, Y, W)]; return unary_union([a.union(b).convex_hull for a, b in zip(c, c[1:])])
def ci(x, y, r, ry=None, rot=0): g = Point(0, 0).buffer(1, 40); return A.translate(A.rotate(A.scale(g, r, ry or r), rot, origin=(0, 0)), x, y)
def rr(w, h, r=3, x=0, y=0): return sbox(x-w/2+r, y-h/2+r, x+w/2-r, y+h/2-r).buffer(r, 12)
def rim(g, w=1.2, o=.5): return g.buffer(w*o, 10).difference(g.buffer(-w*(1-o), 10))
def flip(g): return A.scale(g, -1, 1, origin=(0, 0))
def both(g): return unary_union([g, flip(g)])
def mv(g, x=0, y=0, rot=0, s=1): return A.translate(A.scale(A.rotate(g, rot, origin=(0, 0)), s, s, origin=(0, 0)), x, y)
def ngon(n, r, ph=0): return Polygon([(r*np.sin(2*np.pi*(i+ph)/n), -r*np.cos(2*np.pi*(i+ph)/n)) for i in range(n)])
def word(t, fam, wt, w=None, h=None, x=0, y=0, tr=.02, opt=.7, kerns=None, bend=None):
    o = L.outline(t, fam, wt, 5, tracking=tr, optical=opt, kerns=kerns)
    if bend: o = bend(o)
    o = o.fit(w=w) if w else o.fit(h=h)
    return A.translate(o.at(0, 0).geom, x, y)
# ---- stitch layers: (kind, geom, colour role, flow, extra)
def S(g, c, flow='auto', **k): return ('satin', g, c, flow, k)          # shiny satin
def F(g, c, flow=20, **k): return ('tatami', g, c, flow, k)             # flat brick fill
def R(p, c, **k): return ('run', p, c, None, k)                          # running stitch along points
def rasterise(g, pp, w, h):
    m = np.zeros((h, w), np.uint8); gs = [g] if isinstance(g, Polygon) else [q for q in getattr(g, 'geoms', []) if isinstance(q, Polygon)]
    r = []
    for q in gs:
        for c in (q.exterior, *q.interiors): r.append(np.round((np.asarray(c.coords)*pp/10+[w/2-.5, h/2-.5])*256).astype(np.int32))
    if r: cv2.fillPoly(m, r, 255, cv2.LINE_AA, 8)
    return m.astype(np.float32)/255
def key(*a): return hashlib.md5(repr(a).encode()).hexdigest()[:14]
def _wk(L_): return [(k, (g.wkt if hasattr(g, 'wkt') else str(np.round(g, 3).tolist())), c, str(f), sorted((a, str(b)) for a, b in kw.items())) for k, g, c, f, kw in L_]
CDIR = os.path.join(HERE, 'cache'); os.makedirs(CDIR, exist_ok=True); VER = 1
def cached(k, fn):
    p = f'{CDIR}/{k}.npz'
    if os.path.exists(p):
        try: return np.load(p)['a'].astype(np.float32)/255
        except Exception: pass
    a = fn(); np.savez_compressed(p+f'.{os.getpid()}.npz', a=(np.clip(a, 0, 1)*255+.5).astype(np.uint8)); os.replace(p+f'.{os.getpid()}.npz', p); return a
def stitch(shape, layers, pal, pp, base='twill', base_c='b', border='y', bw=3.4, tilt=0, scale=1., lift=1.1, pad=8, base_kw=None, shadow=.7, qmin=44):
    """one finished patch as RGBA at pp px/cm. shape/layers in mm. pal maps roles to hex."""
    q = max(pp, qmin); C = lambda c: pal.get(c, c) if isinstance(c, str) else c
    tr = lambda g: A.rotate(A.scale(g, scale, scale, origin=(0, 0)), tilt, origin=(0, 0))
    def go():
        g = tr(shape); r = max(abs(v) for v in g.bounds)+pad; n = int(round(2*r*q/10)); M = rasterise(g, q, n, n); art = []
        for i, (k, gg, c, f, kw) in enumerate(layers):
            kw = dict(kw); sm = kw.pop('clip', True)
            if k == 'run':
                p = np.asarray(gg, float)*scale; t = np.radians(tilt); p = p@np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]]); art.append(T.running_stitch((p+r)/10, C(c), n, n, q, seed=i+3, **kw)); continue
            m = rasterise(tr(gg), q, n, n)
            if sm: m = np.minimum(m, grow(M, -.09*q) if border else M)
            if m.max() < .3: continue
            if callable(c):   # colour field in mm coordinates
                X, Y = grid(n, n, q); X, Y = X*10, Y*10; t = np.radians(-tilt); col = c((X*np.cos(t)-Y*np.sin(t))/scale, (X*np.sin(t)+Y*np.cos(t))/scale, pal).astype(np.float32)
            else: col = C(c)
            fl = f if isinstance(f, str) else (f+tilt)
            if callable(f): X, Y = grid(n, n, q); fl = (f(X*10/scale, Y*10/scale)+tilt).astype(np.float32)
            art.append((T.satin if k == 'satin' else T.tatami)(m, col, q, flow=fl, seed=i+3, **kw))
        return T.patch(M, q, base, C(base_c), art, C(border) if border else None, border_mm=bw, lift_mm=lift, shadow=shadow, base_kw=base_kw)
    colf = [c for _, _, c, _, _ in layers if callable(c)]
    a = cached('p_'+key(VER, shape.wkt, _wk([(k, g, (C(c) if not callable(c) else c.__name__+str(sorted(pal.items()))), (f if not callable(f) else f.__name__), kw) for k, g, c, f, kw in layers]), C(base_c), base, C(border), bw, tilt, scale, lift, pad, base_kw, shadow, round(q, 2)), go)
    return a if q == pp else resize(a, a.shape[1]*pp/q, a.shape[0]*pp/q)
