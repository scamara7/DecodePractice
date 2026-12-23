"""MERIDIAN lettering engine: real outlines, warps, layered varsity, block shade, chisel, cuts, scoreboards.

Units: everything is in CENTIMETRES, y DOWN, baseline at y=0. Renderers take `ppcm` and return an RGBA image
that covers `box` = (x0,y0,x1,y1) in cm (default: the artwork plus the bleed it needs). Pass the same box to
several renderers and the images register pixel for pixel. Light comes from the top left everywhere.
"""
import os, re, math, functools, itertools, warnings
import numpy as np, cv2, shapely, shapely.geometry as sg, shapely.affinity as sa
from shapely.ops import unary_union, polygonize
from numba import njit
from .core import (FONTS, hex2rgb, mix, ramp, blank, ink, over, blur, smoothstep, noise, rng, resize)

TOL = 0.0008                       # flattening tolerance in cm (a tenth of a 300 dpi pixel)
LIGHT = np.array([-.52, -.62, .59], np.float32); LIGHT /= np.linalg.norm(LIGHT)

# =====================================================================================================
#  fonts
# =====================================================================================================
@functools.lru_cache(maxsize=1)
def _fontindex():
    ix = {}
    for f in os.listdir(FONTS):
        m = re.match(r'(.+)-(\d+)\.ttf$', f)
        if m: ix.setdefault(m[1].lower(), {})[int(m[2])] = os.path.join(FONTS, f)
    return ix
def font(family, weight=400):
    """path of the font file for a family ('Barlow Condensed' or 'BarlowCondensed'), nearest weight available"""
    ix = _fontindex(); k = family.replace(' ', '').lower()
    if k not in ix:
        near = [n for n in ix if k[:4] in n]
        raise KeyError(f'no font family "{family}". Close: {near[:8]}')
    w = ix[k]; return w[min(w, key=lambda a: (abs(a-weight), a))]
@functools.lru_cache(maxsize=64)
def _hb(path):
    import uharfbuzz as hb
    f = hb.Font(hb.Face(hb.Blob.from_file_path(path))); return f, f.face.upem

class _Pen:                        # collects cubic segments
    def __init__(s): s.c = []; s.cur = None
    def moveTo(s, p): s.closePath(); s.cur = []; s.p = s.s = p
    def lineTo(s, p):
        if p != s.p: a, b = np.array(s.p, float), np.array(p, float); s.cur.append((a, a+(b-a)/3, a+(b-a)*2/3, b, True))
        s.p = p
    def curveTo(s, a, b, p): s.cur.append(tuple(np.array(v, float) for v in (s.p, a, b, p))+(False,)); s.p = p
    def qCurveTo(s, a, p):
        z, a_, p_ = (np.array(v, float) for v in (s.p, a, p)); s.cur.append((z, z+(a_-z)*2/3, p_+(a_-p_)*2/3, p_, False)); s.p = p
    def closePath(s):
        if s.cur:
            s.lineTo(s.s)
            s.c.append((np.array([[q[0], q[1], q[2], q[3]] for q in s.cur]), np.array([q[4] for q in s.cur])))
        s.cur = None
    endPath = closePath

# =====================================================================================================
#  the lettering object
# =====================================================================================================
def _flatten(contour, tol=TOL):
    P, line = contour
    dd = np.maximum(np.linalg.norm(P[:, 0]-2*P[:, 1]+P[:, 2], axis=1), np.linalg.norm(P[:, 1]-2*P[:, 2]+P[:, 3], axis=1))
    n = np.where(line, 1, np.maximum(1, np.ceil(np.sqrt(.75*dd/tol)))).astype(int); n = np.minimum(n, 400)
    # a real curve never gets fewer than 5 pieces so tiny type stays smooth
    n = np.where((~line) & (dd > tol*.5), np.maximum(n, 5), n)
    i = np.repeat(np.arange(len(P)), n); k = np.arange(n.sum())-np.repeat(np.cumsum(n)-n, n)
    t = (k/n[i])[:, None]; Q = P[i]; u = 1-t
    return u**3*Q[:, 0]+3*u*u*t*Q[:, 1]+3*u*t*t*Q[:, 2]+t**3*Q[:, 3]
@njit(cache=True)
def _wind(px, py, X, Y, off):
    w = 0
    for r in range(len(off)-1):
        a, b = off[r], off[r+1]
        for i in range(a, b):
            j = i+1 if i+1 < b else a
            if (Y[i] <= py) != (Y[j] <= py):
                x = X[i]+(py-Y[i])*(X[j]-X[i])/(Y[j]-Y[i])
                if x > px: w += 1 if Y[j] > Y[i] else -1
    return w
def _nonzero(polys):
    """exact non-zero-winding region of a set of closed polylines (handles overlapping and self-crossing contours)"""
    rs = []
    for p in polys:
        if len(p) > 2:
            q = p[np.r_[True, np.abs(np.diff(p, axis=0)).sum(1) > 1e-9]]
            if np.abs(q[0]-q[-1]).sum() < 1e-9: q = q[:-1]
            if len(q) > 2: rs.append(q)
    if not rs: return sg.MultiPolygon()
    ml = sg.MultiLineString([np.vstack([r, r[:1]]) for r in rs])
    noded = ml if ml.is_simple else shapely.unary_union(ml)
    faces = list(polygonize(noded))
    X = np.concatenate([r[:, 0] for r in rs]); Y = np.concatenate([r[:, 1] for r in rs]); off = np.r_[0, np.cumsum([len(r) for r in rs])]
    keep = []
    for f in faces:
        q = f.representative_point()
        if _wind(q.x, q.y, X, Y, off): keep.append(f)
    return _mp(unary_union(keep)) if keep else sg.MultiPolygon()
def _mp(g):
    if g.geom_type == 'Polygon': return sg.MultiPolygon([g]) if not g.is_empty else sg.MultiPolygon()
    if g.geom_type == 'MultiPolygon': return g
    return sg.MultiPolygon([p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon' and p.area > 1e-9])
def _contours_of(geom):
    out = []
    for p in _mp(geom).geoms:
        p = sg.polygon.orient(p)
        for r in [p.exterior, *p.interiors]:
            c = np.asarray(r.coords)[:, :2]; a, b = c[:-1], c[1:]
            out.append((np.stack([a, a+(b-a)/3, a+(b-a)*2/3, b], 1), np.ones(len(a), bool)))
    return out

_serial = itertools.count()
class _Shape:
    def _bump(s): s.__dict__.pop('_g', None); s.v = next(_serial)
    # these MOVE THE PIECE IN PLACE and return it, so designers can nudge letters
    def shift(s, dx=0, dy=0): return s._map(lambda P: P+np.array([dx, dy]))
    def scale(s, sx=1, sy=None, about=None):
        c = np.array(about if about is not None else s.anchor); k = np.array([sx, sx if sy is None else sy]); return s._map(lambda P: (P-c)*k+c)
    def spin(s, deg, about=None):
        c = np.array(about if about is not None else s.anchor); a = math.radians(deg); R = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])
        return s._map(lambda P: (P-c)@R+c)
    def skew(s, deg):
        """slant to the right around the baseline, degrees"""
        k = math.tan(math.radians(deg)); return s._map(lambda P: np.stack([P[..., 0]-k*P[..., 1], P[..., 1]], -1))
    @property
    def anchor(s): b = s.bbox; return ((b[0]+b[2])/2, (b[1]+b[3])/2)

class Glyph(_Shape):
    """one letter; .char, .contours, .geom, .bbox. shift/scale/spin/skew edit it in place"""
    def __init__(s, char, contours, x=0, adv=0): s.char = char; s.contours = contours; s.x = x; s.adv = adv; s.v = next(_serial)
    def _map(s, f): s.contours = [(f(P), l) for P, l in s.contours]; s._bump(); return s
    def copy(s): return Glyph(s.char, [(P.copy(), l.copy()) for P, l in s.contours], s.x, s.adv)
    @property
    def polys(s): return [_flatten(c) for c in s.contours]
    @property
    def geom(s):
        if '_g' not in s.__dict__: s._g = _nonzero(s.polys)
        return s._g
    @property
    def bbox(s): return tuple(s.geom.bounds) if s.contours and not s.geom.is_empty else (s.x, 0, s.x, 0)
    @property
    def d(s): return _svgd(s.contours)

def _svgd(contours):
    o = []
    for P, l in contours:
        o.append('M%.4f %.4f' % tuple(P[0, 0]))
        for q, ln in zip(P, l): o.append('L%.4f %.4f' % tuple(q[3]) if ln else 'C%.4f %.4f %.4f %.4f %.4f %.4f' % (*q[1], *q[2], *q[3]))
        o.append('Z')
    return ' '.join(o)

class Lettering(_Shape):
    """.d SVG path; .bbox (x0,y0,x1,y1); .width .height; .polys flattened contours; .geom shapely; .glyphs letters"""
    def __init__(s, glyphs, size=1.0): s.glyphs = list(glyphs); s.size = size
    def _map(s, f):
        for g in s.glyphs: g._map(f)
        return s
    def copy(s): return Lettering([g.copy() for g in s.glyphs], s.size)
    def __add__(s, o): return Lettering([g.copy() for g in s.glyphs]+[g.copy() for g in o.glyphs], s.size)
    def __getitem__(s, k):
        """obj[2:5] -> those letters as their own lettering (shared, so edits stick)"""
        return Lettering(s.glyphs[k] if isinstance(k, slice) else [s.glyphs[k]], s.size)
    @property
    def d(s): return ' '.join(g.d for g in s.glyphs if g.contours)
    @property
    def polys(s): return [p for g in s.glyphs for p in g.polys]
    @property
    def geom(s):
        k = tuple(g.v for g in s.glyphs)
        if s.__dict__.get('_k') != k: s._gg = _mp(unary_union([g.geom for g in s.glyphs if not g.geom.is_empty])); s._k = k
        return s._gg
    @property
    def bbox(s): return tuple(s.geom.bounds) if not s.geom.is_empty else (0, 0, 0, 0)
    @property
    def width(s): b = s.bbox; return b[2]-b[0]
    @property
    def height(s): b = s.bbox; return b[3]-b[1]
    # these return NEW objects
    def at(s, cx=0, cy=0):
        """copy, ink box centred on (cx,cy)"""
        a = s.anchor; return s.copy().shift(cx-a[0], cy-a[1])
    def fit(s, w=None, h=None):
        """copy scaled uniformly so the ink is w cm wide and/or fits h cm high; keeps the baseline at 0"""
        k = min([v for v in ((w/s.width if w else None), (h/s.height if h else None)) if v]); o = s.copy().scale(k, about=(0, 0)); o.size = s.size*k
        return o.shift(-o.bbox[0], 0)
def shape(geom, char=''):
    """wrap any shapely geometry (or SVG-free drawing of your own) as Lettering, one piece per polygon"""
    return Lettering([Glyph(char, _contours_of(p)) for p in _mp(geom).geoms])
def join(*objs):
    """merge several letterings (they keep their positions)"""
    return Lettering([g.copy() for o in objs for g in o.glyphs])

def outline(text, family='Anton', weight=400, size=5.0, tracking=0.0, kerns=None, features=None, optical=0.0):
    """set one line of type. size = em size in cm. tracking and kerns are in em ({'AV':-.04}). features = {'ss01':1} or
    'ss01,liga=0'. optical 0..1 evens out the white between letters by area (use .6-1 for big display words)."""
    import uharfbuzz as hb
    path = font(family, weight); f, upm = _hb(path)
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
    fe = {}
    if isinstance(features, str):
        for t in features.replace(',', ' ').split(): k, _, v = t.partition('='); fe[k] = int(v or 1)
    elif features: fe = dict(features)
    if tracking and 'liga' not in fe: fe['liga'] = 0
    hb.shape(f, buf, fe); k = size/upm; x = 0; gl = []; miss = []
    info, pos = buf.glyph_infos, buf.glyph_positions
    for i, (g, p) in enumerate(zip(info, pos)):
        ch = text[g.cluster:(info[i+1].cluster if i+1 < len(info) and info[i+1].cluster > g.cluster else g.cluster+1)]
        if g.codepoint == 0 and ch.strip(): miss.append(ch)
        pen = _Pen(); f.draw_glyph_with_pen(g.codepoint, pen); pen.closePath()
        ox, oy = x+p.x_offset*k, -p.y_offset*k
        gl.append(Glyph(ch, [(P*np.array([k, -k])+np.array([ox, oy]), l) for P, l in pen.c], x, p.x_advance*k))
        x += p.x_advance*k+tracking*size
        if kerns and i+1 < len(info): x += kerns.get(ch+text[info[i+1].cluster:info[i+1].cluster+1], 0)*size
    if miss: warnings.warn(f'{family} has no glyph for {miss}')
    o = Lettering(gl, size)
    return _optical(o, optical, tracking*size) if optical else o
def _profile(g, ys, side, reach):
    b = g.bbox; r = np.full(len(ys), np.nan)
    for p in _mp(g.geom).geoms:
        c = np.asarray(p.exterior.coords); a, d = c[:-1], c[1:]
        for i, y in enumerate(ys):
            m = (a[:, 1] <= y) != (d[:, 1] <= y)
            if m.any():
                x = a[m, 0]+(y-a[m, 1])*(d[m, 0]-a[m, 0])/(d[m, 1]-a[m, 1]); v = x.max()-b[2] if side else b[0]-x.min()
                r[i] = v if np.isnan(r[i]) else max(r[i], v)
    return np.where(np.isnan(r), -reach, np.maximum(r, -reach))       # <=0: how far the ink sits back from the side
def _optical(o, amt, extra):
    vis = [g for g in o.glyphs if g.contours]
    if len(vis) < 3: return o
    top = min(g.bbox[1] for g in vis); bot = max(min(g.bbox[3], 0.0) for g in vis); H = bot-top; reach = H*.16
    ys = top+H*(np.arange(28)+.5)/28; ar = []; gaps = []; near = []
    for a, b in zip(vis[:-1], vis[1:]):
        gap = b.bbox[0]-a.bbox[2]; pr = np.minimum(_profile(a, ys, 1, reach)+_profile(b, ys, 0, reach), 0); e = -np.mean(pr); near.append(-pr.max()); ar.append(gap+e); gaps.append((gap, e))
    words = [' ' in ''.join(g.char for g in o.glyphs[o.glyphs.index(a):o.glyphs.index(b)+1]) for a, b in zip(vis[:-1], vis[1:])]
    mn = .55*np.median([max(g+n, 0) for (g, _), n, w in zip(gaps, near, words) if not w] or [0])          # letters never close up tighter than this
    t = np.median([v for v, w in zip(ar, words) if not w] or ar); shift = 0; ix = {id(g): 0. for g in o.glyphs}
    for (gap, e), n, w, b in zip(gaps, near, words, vis[1:]):
        if not w:
            want = max(t-e, -H*.16, mn-n); shift += (want-gap)*amt
        ix[id(b)] = shift
    for g in vis: g.shift(ix[id(g)], 0)
    return o

# =====================================================================================================
#  warps: every one returns a NEW lettering
# =====================================================================================================
def _subdivide(contour, step):
    P, line = contour; L = np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1); n = np.clip(np.ceil(L/step), 1, 400).astype(int)
    i = np.repeat(np.arange(len(P)), n); k = np.arange(n.sum())-np.repeat(np.cumsum(n)-n, n); a = (k/n[i])[:, None]; b = ((k+1)/n[i])[:, None]; Q = P[i]
    ev = lambda t: (1-t)**3*Q[:, 0]+3*(1-t)**2*t*Q[:, 1]+3*(1-t)*t*t*Q[:, 2]+t**3*Q[:, 3]
    dv = lambda t: 3*((1-t)**2*(Q[:, 1]-Q[:, 0])+2*(1-t)*t*(Q[:, 2]-Q[:, 1])+t*t*(Q[:, 3]-Q[:, 2]))
    h = (b-a)/3; p0, p3 = ev(a), ev(b); return np.stack([p0, p0+dv(a)*h, p3-dv(b)*h, p3], 1)
def map_points(obj, fn, step=None):
    """bend lettering with any function: fn(x, y) -> (x, y) on arrays, in cm. Curves are subdivided first so they stay curves."""
    b = obj.bbox; step = step or max(b[2]-b[0], b[3]-b[1], 1e-6)/90; o = obj.copy()
    def f(P): X, Y = fn(P[..., 0], P[..., 1]); return np.stack(np.broadcast_arrays(X, Y), -1).astype(float)
    for g in o.glyphs:
        cs = []
        for c in g.contours: Q = f(_subdivide(c, step)); cs.append((Q, np.zeros(len(Q), bool)))
        g.contours = cs; g._bump()
    return o
def arch(obj, rise=None, base='arched', shape='arc'):
    """varsity arch: stems stay vertical. rise = cm lifted at the centre (default 22% of width; negative sags).
    base 'arched' (whole word rides the curve), 'straight' (flat baseline, tall middle), 'flat_top' (flat cap line, outer
    letters grow DOWN by `rise`) or a number 0..1 between straight and arched. shape 'arc' | 'roof' (straight pitched) | 'gothic' (pointed lancet)."""
    x0, y0, x1, y1 = obj.bbox; W, H = x1-x0, y1-y0; rise = .22*W if rise is None else rise
    def c(u):
        a = np.clip(abs(u), 0, 1.0)
        if shape == 'roof': return 1-a
        if shape == 'gothic': return (1-a)*(1+.55*a)
        R = (1+1*.45**2)/(2*.45); return (np.sqrt(np.maximum(R*R-a*a, 0))-(R-.45))/.45       # true circular segment
    def fn(x, y):
        k = rise*c(2*(x-x0)/W-1); v = (y1-y)/H
        if base == 'flat_top': return x, y+(rise-k)*(1-v)
        s = {'arched': 1., 'straight': 0.}.get(base, base); return x, y-k*(s+(1-s)*v)
    return map_points(obj, fn)
def arc(obj, radius, angle=0, under=False, bend=True):
    """text on a true circle centred on (0,0). radius = baseline radius in cm, angle = clock position of the middle of the text in
    degrees (0 = 12 o'clock, 90 = 3 o'clock). under=True reads left to right along the BOTTOM (use angle=180).
    bend=True curves the letters themselves (seals, dials); False keeps each letter rigid."""
    b = obj.bbox; m = (b[0]+b[2])/2; a0 = math.radians(angle)
    def pt(x, y):
        if under: t = a0-(x-m)/radius; r = radius+y
        else: t = a0+(x-m)/radius; r = radius-y
        return r*np.sin(t), -r*np.cos(t)
    if bend: return map_points(obj, pt)
    o = obj.copy()
    for g in o.glyphs:
        if not g.contours: continue
        c = (g.bbox[0]+g.bbox[2])/2; X, Y = pt(c, 0.0); th = a0+(-(c-m) if under else (c-m))/radius+(math.pi if under else 0)
        g.shift(-c, 0).spin(math.degrees(th), about=(0, 0)).shift(X, Y)
    return o
def bulge(obj, amount=.35, centre=None, radius=None):
    """fisheye: amount >0 swells the middle, <0 pinches it. radius defaults to the word (elliptical)."""
    if centre is None and radius is None:                  # whole word as a barrel
        x0, y0, x1, y1 = obj.bbox; cx, cy, r = (x0+x1)/2, (y0+y1)/2, (x1-x0)/2; b = amount*.45
        return map_points(obj, lambda x, y: (cx+r*((x-cx)/r)*(1+b)/(1+b*abs((x-cx)/r)), cy+(y-cy)*(1+amount*(1-np.minimum(1, ((x-cx)/r)**2)))))
    x0, y0, x1, y1 = obj.bbox; cx, cy = centre or ((x0+x1)/2, (y0+y1)/2); rx, ry = (radius, radius) if radius else ((x1-x0)/2*1.0, max((y1-y0)/2*1.35, (x1-x0)*.22))
    def fn(x, y):
        r2 = ((x-cx)/rx)**2+((y-cy)/ry)**2; k = 1+amount*np.maximum(1-r2, 0)**1.0; return cx+(x-cx)*(1+(k-1)*.45), cy+(y-cy)*k
    return map_points(obj, fn)
def wave(obj, amp=.6, length=None, phase=0):
    """sine baseline, stems stay vertical. length = cm per wave (default the word)."""
    x0, _, x1, _ = obj.bbox; L = length or (x1-x0); return map_points(obj, lambda x, y: (x, y+amp*np.sin(2*np.pi*(x-x0)/L+math.radians(phase))))
def flag(obj, amp=.9, folds=1.4, phase=20, pole=.35, squash=.5):
    """cloth in wind: folds grow away from the pole on the left and the letters compress as the cloth turns away."""
    x0, y0, x1, y1 = obj.bbox; W = x1-x0; ph = math.radians(phase); w = 2*np.pi*folds
    def fn(x, y):
        u = (x-x0)/W; g = pole+(1-pole)*np.clip(u, 0, 1); v = (y-y0)/(y1-y0)
        t = w*u+ph+.35*v                                  # folds lean a little
        return x-squash*amp*g*np.cos(t)*.9+squash*amp*pole*math.cos(ph)*.9, y+amp*g*np.sin(t)-amp*pole*math.sin(ph)*(1-u)
    return map_points(obj, fn)
def perspective(obj, top=1.0, bottom=1.0, left=1.0, right=1.0, quad=None):
    """true projective view. Give relative edge lengths (top=.45 makes a road running away; right=1.6 swings towards you)
    or quad = four target corners [tl,tr,br,bl] in cm."""
    x0, y0, x1, y1 = obj.bbox; cx, cy, W, H = (x0+x1)/2, (y0+y1)/2, x1-x0, y1-y0
    src = np.float32([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])
    if quad is None:
        a, b, c, d = W/2*top, W/2*bottom, H/2*left, H/2*right; quad = [[cx-a, cy-c], [cx+a, cy-d], [cx+b, cy+d], [cx-b, cy+c]]
    M = cv2.getPerspectiveTransform((src-np.float32([cx, cy])).astype(np.float32), np.float32(quad)).astype(float)
    def fn(x, y): x, y = x-cx, y-cy; w = M[2, 0]*x+M[2, 1]*y+M[2, 2]; return (M[0, 0]*x+M[0, 1]*y+M[0, 2])/w, (M[1, 0]*x+M[1, 1]*y+M[1, 2])/w
    return map_points(obj, fn, step=max(W, H)/140)
def envelope(obj, top, bottom, cap=None):
    """squeeze the word between two curves. top(u), bottom(u): u 0..1 left to right -> y in cm (or arrays, evenly spaced)."""
    x0, y0, x1, y1 = obj.bbox
    f = lambda q: q if callable(q) else (lambda u, q=np.asarray(q, float): np.interp(u, np.linspace(0, 1, len(q)), q))
    T, B = f(top), f(bottom)
    def fn(x, y): u = np.clip((x-x0)/(x1-x0), 0, 1); v = (y-y0)/(y1-y0); return x, T(u)*(1-v)+B(u)*v
    return map_points(obj, fn)
def on_path(obj, path, start=0.0, align='left', offset=0.0, smooth=0.0, bend=False):
    """run type along a polyline [(x,y),...] in cm. align 'left'|'centre'|'right'|'justify' (justify opens the tracking to fill the
    path). offset lifts the baseline off the path. smooth = cm of corner rounding. bend=True curves letters with the path."""
    p = np.asarray(path, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = 2000; S = np.linspace(0, s[-1], n)
    q = np.stack([np.interp(S, s, p[:, 0]), np.interp(S, s, p[:, 1])], 1)
    if smooth > 0:
        from scipy.ndimage import gaussian_filter1d
        e = q[0], q[-1]; q = gaussian_filter1d(q, smooth/s[-1]*n/2, axis=0, mode='nearest'); q[0], q[-1] = e
        s2 = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; S = np.linspace(0, s2[-1], n); q = np.stack([np.interp(S, s2, q[:, 0]), np.interp(S, s2, q[:, 1])], 1)
    L = S[-1]; o = obj.copy(); b = o.bbox; vis = [g for g in o.glyphs if g.contours]
    if align == 'justify' and len(vis) > 1:
        e = (L-start-o.width)/(len(o.glyphs)-1)
        for i, g in enumerate(o.glyphs): g.shift(i*e, 0)
        x0 = b[0]-start
    else: x0 = b[0]-start-{'left': 0, 'centre': (L-o.width)/2, 'center': (L-o.width)/2, 'right': L-o.width}[align]
    d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]
    def pos(t):
        X = np.interp(t, S, q[:, 0]); Y = np.interp(t, S, q[:, 1]); lo, hi = np.minimum(t, 0), np.maximum(t-L, 0)      # run straight on past the ends
        return X+lo*d[0, 0]+hi*d[-1, 0], Y+lo*d[0, 1]+hi*d[-1, 1]
    if bend:
        def fn(x, y):
            t = x-x0; X, Y = pos(t); dx = np.interp(t, S, d[:, 0]); dy = np.interp(t, S, d[:, 1]); m = np.hypot(dx, dy); y = y-offset; return X-y*dy/m, Y+y*dx/m
        return map_points(o, fn)
    for g in vis:
        l, r = g.bbox[0]-x0, g.bbox[2]-x0; ax, ay = pos(l); cx, cy = pos(r); th = math.degrees(math.atan2(cy-ay, cx-ax)); m = (l+r)/2; mx, my = pos(m)
        mx, my = (mx+(ax+cx)/2)/2, (my+(ay+cy)/2)/2
        g.shift(-m-x0, -offset).spin(th, about=(0, 0)).shift(mx, my)
    return o
def justify(lines, width=30.0, gap=.8, family='Anton', weight=400, tracking=0.0, **kw):
    """poster stack: every line scaled so its INK is exactly `width`, lines `gap` cm apart ink to ink. A line is a string,
    (text, family, weight[, options]) or a Lettering. Returns one lettering, top left ink corner at (0,0); .rows holds the lines."""
    y = 0; rows = []
    for ln in lines:
        if isinstance(ln, str): o = outline(ln, family, weight, 5, tracking, **kw)
        elif isinstance(ln, Lettering): o = ln.copy()
        else: t, fa, we, *r = ln; o = outline(t, fa, we, 5, **{**dict(tracking=tracking, **kw), **(r[0] if r else {})})
        o = o.fit(w=width); b = o.bbox; o.shift(-b[0], y-b[1]); y += o.height+gap; rows.append(o)
    r = Lettering([g for o in rows for g in o.glyphs]); r.rows = rows; return r

# =====================================================================================================
#  exact-area rasteriser (shapely geometry -> mask); no jaggies, no bitmap round trip
# =====================================================================================================
@njit(cache=True)
def _accum(A, X, Y, off):
    H, W = A.shape[0], A.shape[1]-2
    for r in range(len(off)-1):
        for i in range(off[r], off[r+1]-1):
            x0, y0, x1, y1 = X[i], Y[i], X[i+1], Y[i+1]
            if y0 == y1: continue
            sgn = 1.0
            if y0 > y1: x0, y0, x1, y1 = x1, y1, x0, y0; sgn = -1.0
            if y1 <= 0 or y0 >= H: continue
            k = (x1-x0)/(y1-y0); x = x0
            if y0 < 0: x -= y0*k; y0 = 0.0
            for y in range(int(y0), min(H, int(math.ceil(y1)))):
                dy = min(y+1.0, y1)-max(float(y), y0); xn = x+k*dy; d = dy*sgn
                a, b = (x, xn) if x < xn else (xn, x); x = xn
                a = min(max(a, 0.0), float(W)); b = min(max(b, 0.0), float(W)); ia = int(a); ib = int(math.ceil(b))
                if ib <= ia+1:
                    m = .5*(a+b)-ia; A[y, ia] += d*(1-m); A[y, ia+1] += d*m
                else:
                    s = 1/(b-a); f0 = a-ia; a0 = .5*s*(1-f0)**2; fb = b-ib+1; am = .5*s*fb*fb; A[y, ia] += d*a0
                    if ib == ia+2: A[y, ia+1] += d*(1-a0-am)
                    else:
                        a1 = s*(1.5-f0); A[y, ia+1] += d*(a1-a0)
                        for q in range(ia+2, ib-1): A[y, q] += d*s
                        a2 = a1+(ib-ia-3)*s; A[y, ib-1] += d*(1-a2-am)
                    A[y, ib] += d*am
@njit(cache=True)
def _sum(A, W):
    for y in range(A.shape[0]):
        s = 0.0
        for x in range(W): s += A[y, x]; v = abs(s); A[y, x] = 1.0 if v > 1 else (0.0 if v < 1e-4 else v)
def _g(o): return o.geom if isinstance(o, _Shape) else _mp(o)
def _box(o, box, pad=0):
    if box is not None: return tuple(box)
    b = _g(o).bounds; p = pad+.05; return (b[0]-p, b[1]-p, b[2]+p, b[3]+p)
def frame(w, h):
    """a w x h cm box centred on the origin, to pass as box= to every renderer"""
    return (-w/2, -h/2, w/2, h/2)
def _dims(box, ppcm): return max(1, int(round((box[2]-box[0])*ppcm))), max(1, int(round((box[3]-box[1])*ppcm)))
def raster(obj, ppcm, box=None, pad=0):
    """mask of a lettering (or shapely geometry) at ppcm over box"""
    g = _g(obj); box = _box(g, box, pad); W, H = _dims(box, ppcm); A = np.zeros((H, W+2), np.float32)
    if not g.is_empty:
        g = _mp(shapely.make_valid(g)) if not g.is_valid else g; g = shapely.multipolygons([sg.polygon.orient(p) for p in g.geoms])
        _, c, of = shapely.to_ragged_array(np.array([g])); _accum(A, (c[:, 0]-box[0])*ppcm, (c[:, 1]-box[1])*ppcm, np.asarray(of[0], np.int64)); _sum(A, W)
    return A[:, :W].copy()
def mask(obj, w, h, fit='contain', pad=0):
    """mask of w x h PIXELS with the lettering centred. fit 'contain'|'width'|'height'|'stretch'. pad in pixels."""
    b = _g(obj).bounds; bw, bh = b[2]-b[0], b[3]-b[1]; kx, ky = (w-2*pad)/bw, (h-2*pad)/bh
    k = {'contain': (min(kx, ky),)*2, 'width': (kx, kx), 'height': (ky, ky), 'stretch': (kx, ky)}[fit]
    g = sa.scale(_g(obj), k[0], k[1], origin=(0, 0)); c = g.bounds; cx, cy = (c[0]+c[2])/2, (c[1]+c[3])/2
    return raster(g, 1, (cx-w/2, cy-h/2, cx+w/2, cy+h/2))

# =====================================================================================================
#  layered varsity
# =====================================================================================================
def grow_shape(obj, r, corner='mitre', limit=2.2):
    """vector offset in cm (+ out, - in) with crisp corners. corner 'mitre'|'round'|'bevel'"""
    return shape(_grow(_g(obj), r, corner, limit))
def _grow(g, r, corner='mitre', limit=2.2):
    if r == 0: return _mp(g)
    return _mp(g.buffer(r, join_style={'mitre': 2, 'round': 1, 'bevel': 3}[corner], mitre_limit=limit, quad_segs=24).simplify(TOL*.4))
def _closed(g, c, corner='mitre'):
    if c <= 0: return g
    q = _mp(_grow(_grow(g, c, corner), -c, corner).union(g)); return sg.MultiPolygon([sg.Polygon(p.exterior, [i for i in p.interiors if sg.Polygon(i).area > (3*c)**2]) for p in q.geoms])
def varsity(obj, ppcm, fill='#f3ead6', outlines=(), inline=None, split=None, shade=None, corner='mitre', close=None, box=None):
    """flat, razor-edged layered lettering.
    outlines = [(cm, colour), ...] from the letter outwards; colour None leaves a see-through gap (garment shows).
    inline   = (inset_cm, line_cm, colour) or a list of them.
    split    = (colour, at) lower half of every letter in another colour, at 0..1 from the top; or (colour, at, wave_cm); add a 4th value for
               a hairline gap in cm.
    close    = cm; slits and pinholes narrower than about twice this are filled in the outer rings, as an embroiderer would. Default .10, or
               0 when a ring is see-through (filled pockets would show there).
    shade    = (dx, dy, colour) hard drop copy of the whole stack, or (dx, dy, colour, gap_cm)."""
    g = _g(obj); tot = sum(o[0] for o in outlines); close = (0 if any(o[1] is None for o in outlines) else .10) if close is None else close; gr = lambda q: _closed(_grow(g, q, corner), close*min(1, q/.2), corner); pad = tot*1.8+(max(abs(shade[0]), abs(shade[1])) if shade else 0)
    box = _box(g, box, pad); W, H = _dims(box, ppcm); out = blank(W, H); r = tot
    if shade:
        s = gr(tot); m = sa.translate(s, shade[0], shade[1])
        m = m.difference(_grow(s, shade[3], corner) if len(shade) > 3 and shade[3] else s.buffer(-.01)); over(out, ink(raster(m, ppcm, box), shade[2]))
    # each ring is its own shape, tucked 0.02 mm under its neighbour, so stacked edges never halo
    for w, c in list(outlines)[::-1]:
        if c is not None:
            m = gr(r); inner = gr(r-w) if r-w > 1e-9 else g; below = [o for o in outlines][:list(outlines).index((w, c))]
            hole = inner if (below and below[-1][1] is None) else inner.buffer(-.006); over(out, ink(raster(m.difference(hole), ppcm, box), c))
        r -= w
    if fill is not None and not split: over(out, ink(raster(g, ppcm, box), fill))
    if split:
        b = g.bounds; y = b[1]+(b[3]-b[1])*split[1]; xs = np.linspace(b[0]-1, b[2]+1, 600); a = split[2] if len(split) > 2 else 0
        ys = y+a*np.sin((xs-b[0])/(b[2]-b[0])*2*np.pi)
        low = sg.Polygon([*zip(xs, ys), (b[2]+1, b[3]+1), (b[0]-1, b[3]+1)]); up = g.difference(low.buffer(-.004)); over(out, ink(raster(up, ppcm, box), fill)) if fill else None; over(out, ink(raster(g.intersection(low), ppcm, box), split[0]))
        if len(split) > 3:
            m = raster(sg.LineString([*zip(xs, ys)]).buffer(split[3]/2, cap_style=2).intersection(g.buffer(.01)), ppcm, box); out[..., 3] *= 1-m
    for i in (inline if isinstance(inline, list) else [inline] if inline else []):
        a = _grow(g, -i[0], corner); m = raster(a.difference(_grow(g, -i[0]-i[1], corner)), ppcm, box)
        if i[2] is None: out[..., 3] *= 1-m
        else: over(out, ink(m, i[2]))
    return out

# =====================================================================================================
#  cuts
# =====================================================================================================
def slices(obj, at=(.5,), shift=(0, .5), angle=0, gap=.05):
    """knife cuts. at = cut heights 0..1 measured down the middle of the word (int n = n equal bands), shift = sideways slide in cm of each band (cycled),
    angle = slope of the cut in degrees (+ rises to the right), gap = blade width in cm. Each band is one editable piece."""
    g = _g(obj); x0, y0, x1, y1 = g.bounds; cx, cy = (x0+x1)/2, (y0+y1)/2; R = math.hypot(x1-x0, y1-y0)
    r = sa.rotate(g, angle, origin=(cx, cy)); a0, b0, a1, b1 = r.bounds
    cut = [y0+(y1-y0)*(i+1)/at for i in range(at-1)] if isinstance(at, int) else [y0+(y1-y0)*v for v in at]
    e = [cy-2*R, *cut, cy+2*R]; out = []; c, s = math.cos(math.radians(angle)), -math.sin(math.radians(angle))
    for i in range(len(e)-1):
        band = r.intersection(sg.box(cx-3*R, e[i]+(gap/2 if i else 0), cx+3*R, e[i+1]-(gap/2 if i < len(e)-2 else 0)))
        if band.is_empty: continue
        k = shift[i % len(shift)]; band = sa.translate(sa.rotate(band, -angle, origin=(cx, cy)), k*c, k*s); out.append(Glyph(str(i), [q for p in _mp(band).geoms for q in _contours_of(p)]))
    return Lettering(out)
def stencil(obj, bridge=.18, angle=0, solid=False):
    """real stencil: every counter gets a bridge so the plate would hold together. bridge = cm. angle leans the bridges.
    solid=True also splits letters that have no counter. Letters stay separate glyphs."""
    out = []; src = obj.glyphs if isinstance(obj, Lettering) else shape(obj).glyphs
    for g in src:
        m = g.geom
        if m.is_empty: out.append(g.copy()); continue
        b = m.bounds; hs = [sg.Polygon(i) for p in m.geoms for i in p.interiors]; hs = [h for h in hs if h.area > .0015*(b[3]-b[1])**2]; cs = []
        for h in hs:                                     # round letters are bridged in the middle; D P R B keep a clean stem beside the bowl
            x = h.centroid.x; hb = h.bounds; cs.append(hb[0]+bridge/2 if g.char in 'BDPRbpk' else hb[2]-bridge/2 if g.char in 'dqga' else x)
        if not cs and solid: cs = [(b[0]+b[2])/2]
        used = []
        for c, h in zip(cs, hs or [None]):
            if any(abs(c-u) < bridge*2.2 for u in used): continue          # B, 8: one bar serves both counters
            used.append(c); y = h.centroid.y if h else (b[1]+b[3])/2
            m = _mp(m.difference(sa.rotate(sg.box(c-bridge/2, b[1]-9, c+bridge/2, b[3]+9), -angle, origin=(c, y))))
        out.append(Glyph(g.char, _contours_of(m), g.x, g.adv))
    return Lettering(out)

# =====================================================================================================
#  block shade
# =====================================================================================================
def _rings(g):
    for p in _mp(g).geoms:
        p = sg.polygon.orient(p)
        for r in [p.exterior, *p.interiors]:
            c = np.asarray(r.coords)[:-1, :2]; c = c[np.linalg.norm(c-np.roll(c, 1, 0), axis=1) > 1e-7]
            if len(c) > 2: yield c
def _edges(g):
    """arrays per edge: a, b, outward normals at both ends (smoothed along curves), arc length at a"""
    A = []; B = []; N0 = []; N1 = []; S = []; R = []; NE = []; off = 0
    for c in _rings(g):
        e = np.roll(c, -1, 0)-c; l = np.linalg.norm(e, axis=1); n = np.stack([e[:, 1], -e[:, 0]], 1)/l[:, None]
        pv = np.roll(n, 1, 0); turn = np.degrees(np.arccos(np.clip((n*pv).sum(1), -1, 1))); mx = np.maximum(l, np.roll(l, 1))
        sm = (turn < 10) | ((turn < 32) & (mx < .16)); v = n+pv; v /= np.maximum(np.linalg.norm(v, axis=1), 1e-9)[:, None]
        A.append(c); B.append(np.roll(c, -1, 0)); N0.append(np.where(sm[:, None], v, n)); smn = np.roll(sm, -1); vn = np.roll(v, -1, 0); N1.append(np.where(smn[:, None], vn, n))
        S.append(np.r_[0, np.cumsum(l)[:-1]]); NE.append(n); k = len(c); R.append(np.stack([off+(np.arange(k)-1) % k, off+(np.arange(k)+1) % k], 1)); off += k
    if not A: return [np.zeros((0, 2))]*4+[np.zeros(0), np.zeros((0, 2)), np.zeros((0, 2), int)]
    return [np.concatenate(v) for v in (A, B, N0, N1, S, NE, R)]
@njit(cache=True)
def _sweep(A, B, T0, T1, S, vx, vy, k, depth, vis, W, H, ss, ppcm, pitch, across, weight):
    """z-buffered side planes; returns coverage, mean tone, mean depth, mean ruling"""
    cov = np.zeros((H, W), np.float32); tn = np.zeros((H, W), np.float32); dp = np.zeros((H, W), np.float32); ln = np.zeros((H, W), np.float32)
    band = 128; ws = W*ss; zb = np.empty((band*ss, ws), np.float32); tb = np.empty((band*ss, ws), np.float32); sb = np.empty((band*ss, ws), np.float32)
    n = len(A); Q = np.empty((n, 4, 2))
    for i in range(n):
        Q[i, 0] = A[i]; Q[i, 1] = B[i]
        if k > 0:
            for j in range(2):
                p = A[i] if j == 0 else B[i]; Q[i, 3-j, 0] = vx+(p[0]-vx)*(1-k); Q[i, 3-j, 1] = vy+(p[1]-vy)*(1-k)
        else: Q[i, 3, 0] = A[i, 0]+vx; Q[i, 3, 1] = A[i, 1]+vy; Q[i, 2, 0] = B[i, 0]+vx; Q[i, 2, 1] = B[i, 1]+vy
    for y0 in range(0, H, band):
        hb = min(band, H-y0); zb[:] = 9.0; oy = y0*ss
        for i in range(n):
            if not vis[i]: continue
            lo = min(Q[i, 0, 1], Q[i, 1, 1], Q[i, 2, 1], Q[i, 3, 1])*ss-oy; hi = max(Q[i, 0, 1], Q[i, 1, 1], Q[i, 2, 1], Q[i, 3, 1])*ss-oy
            if hi < 0 or lo > hb*ss: continue
            ax, ay = A[i, 0], A[i, 1]; ex, ey = B[i, 0]-ax, B[i, 1]-ay; L = math.hypot(ex, ey)/ppcm
            for y in range(max(0, int(lo-1)), min(hb*ss, int(hi)+2)):
                py = y+.5; xl = 1e9; xr = -1e9
                for (qy) in (py-.5, py+.5):
                    for j in range(4):
                        x1, y1 = Q[i, j, 0]*ss, Q[i, j, 1]*ss-oy; j2 = (j+1) % 4; x2, y2 = Q[i, j2, 0]*ss, Q[i, j2, 1]*ss-oy
                        if (y1 <= qy) != (y2 <= qy): x = x1+(qy-y1)*(x2-x1)/(y2-y1); xl = min(xl, x); xr = max(xr, x)
                        if abs(y1-py) <= .5: xl = min(xl, x1); xr = max(xr, x1)
                PY = (y+oy+.5)/ss
                for x in range(max(0, int(xl-1)), min(ws, int(xr)+2)):
                    PX = (x+.5)/ss
                    if k > 0:
                        qx, qy_ = PX-vx, PY-vy; rx, ry = ax-vx, ay-vy; de = rx*ey-ry*ex
                        if abs(de) < 1e-9: continue
                        m = (qx*ey-qy_*ex)/de
                        if m <= 1e-6: continue
                        t = (1-m)/k; u = ((qx/m-rx)*ex+(qy_/m-ry)*ey)/(ex*ex+ey*ey)
                    else:
                        de = ex*vy-ey*vx
                        if abs(de) < 1e-9: continue
                        qx, qy_ = PX-ax, PY-ay; u = (qx*vy-qy_*vx)/de; t = (ex*qy_-ey*qx)/de
                    if u < -1e-4 or u > 1+1e-4 or t < -1e-4 or t > 1+1e-4: continue
                    if t < zb[y, x]: zb[y, x] = t; tb[y, x] = T0[i]+(T1[i]-T0[i])*u; sb[y, x] = S[i]+u*L
        for y in range(hb):
            for x in range(W):
                c = 0; a = 0.0; b = 0.0; r = 0.0
                for j in range(ss):
                    for q in range(ss):
                        z = zb[y*ss+j, x*ss+q]
                        if z < 2:
                            T = tb[y*ss+j, x*ss+q]; c += 1; a += T; b += z
                            if pitch > 0:
                                w = (z*depth if across else sb[y*ss+j, x*ss+q])/pitch; f = w-math.floor(w); wd = min(max((1-T)*weight, .12), .86); r += 1.0 if abs(f-.5) < wd/2 else 0.0
                if c: cov[y0+y, x] = c/(ss*ss); tn[y0+y, x] = a/c; dp[y0+y, x] = b/c; ln[y0+y, x] = r/c
    return cov, tn, dp, ln
def _block(g, dx, dy, vanish, k):
    """silhouette of the solid block"""
    A, B, *_ , N, _r = _edges(g); mid = (A+B)/2
    mv = np.tile([dx, dy], (len(A), 1)).astype(float) if vanish is None else (np.array(vanish)-mid); vis = (N*mv).sum(1) > 1e-9
    f = (lambda p: p+np.array([dx, dy])) if vanish is None else (lambda p: np.array(vanish)+(p-np.array(vanish))*(1-k))
    q = np.stack([A[vis], B[vis], f(B[vis]), f(A[vis])], 1); pol = shapely.make_valid(shapely.polygons(q)) if len(q) else np.array([])
    back = sg.MultiPolygon([sg.Polygon(f(np.asarray(p.exterior.coords)), [f(np.asarray(i.coords)) for i in p.interiors]) for p in _mp(g).geoms])
    return _mp(unary_union([_mp(g), back, *[p for p in pol if p.area > 0]]).buffer(.0006, join_style=2)), vis, mv, f
def extrude(obj, ppcm, depth=1.2, angle=40, face='#f3ead6', side=('#c0392b', '#4a0f14'), vanish=None, fade=.18, line=None,
            rule=None, base=None, box=None):
    """solid block letters with true hidden surfaces.
    depth cm at `angle` (degrees below the horizon, 0 = right, 90 = straight down, 140 = down left). vanish=(x,y) sends the block to a
    vanishing point instead, depth then being 0..1 of the way there.
    face = colour, or an image from another renderer made with the SAME box, or None (hollow face, garment shows).
    side = (lit colour, shadow colour): each plane is toned by where it faces. fade darkens towards the back.
    line = (cm, colour) keyline on every visible edge. rule = (pitch_cm, colour[, 'along'|'across']) engraver's lines on the sides,
    thick where dark. base = the outer lettering to extrude if the face is a layered varsity (pass grow_shape(obj, total_outline))."""
    g = _mp(_g(base if base is not None else obj).simplify(TOL*.5)); a = math.radians(angle); dx, dy = (depth*math.cos(a), depth*math.sin(a)) if vanish is None else (0, 0); k = depth if vanish is not None else 0
    full, vis, mv, f = _block(g, dx, dy, vanish, k); lw = line[0] if line else 0; box = _box(full, box, lw); W, H = _dims(box, ppcm); o = np.array(box[:2])
    A, B, N0, N1, S, N, R = _edges(g); tone = lambda n: np.clip(.50-.42*n[:, 1]-.16*n[:, 0], .02, 1)
    P = lambda p: (np.asarray(p, float)-o)*ppcm; ss = 4 if ppcm < 60 else 3; v = P(vanish) if vanish is not None else np.array([dx, dy])*ppcm
    dl = depth if vanish is None else depth*float(np.linalg.norm(np.array(vanish)-np.array(g.centroid.coords[0])))
    pit = rule[0] if rule else 0; cov, tn, dp, ln = _sweep(P(A), P(B), tone(N0), tone(N1), S, float(v[0]), float(v[1]), float(k), float(dl), vis, W, H, ss, float(ppcm), float(pit), bool(rule and len(rule) > 2 and rule[2] == 'across'), .95)
    if isinstance(side, str): side = (mix(side, '#ffffff', .12), mix(side, '#000000', .55))
    fd = 1-fade*smoothstep(0, 1, dp); out = np.empty((H, W, 4), np.float32); out[..., :3] = ramp(tn, [side[1], mix(side[1], side[0], .45), side[0]])*fd[..., None]
    if rule: out[..., :3] = out[..., :3]*(1-ln[..., None])+hex2rgb(rule[1])*ln[..., None]
    near = cov <= 0; al = raster(full, ppcm, box)
    if near.any():                              # carry side colour under the face and the outer rim so seams never open
        pm = np.where(near[..., None], 0, out[..., :3]); w = (~near).astype(np.float32); bl = cv2.blur(np.dstack([pm, w]), (5, 5)); out[..., :3] = np.where(near[..., None], np.where(bl[..., 3:] > 1e-4, bl[..., :3]/np.maximum(bl[..., 3:], 1e-4), 0), out[..., :3])
    out[..., 3] = al; fm = raster(g, ppcm, box)
    if face is None: out[..., 3] = np.clip((al-fm-.06)/.94, 0, 1)
    elif isinstance(face, np.ndarray):
        assert face.shape[:2] == (H, W), 'face image must be rendered with the same box and ppcm'
        q = np.clip(face[..., 3:]/np.maximum(al[..., None], 1e-4), 0, 1); c = np.where(face[..., 3:] > 0, face[..., :3], 0); out[..., :3] = out[..., :3]*(1-q)+c*q
    else: q = np.clip(fm/np.maximum(al, 1e-4), 0, 1)[..., None]; out[..., :3] = out[..., :3]*(1-q)+hex2rgb(face)*q
    if line:
        L = [full.boundary, g.boundary]; prev = R[:, 0]; turn = np.degrees(np.arccos(np.clip((N*N[prev]).sum(1), -1, 1))); gb = g.buffer(-1e-4); pr = shapely.prepared.prep(gb)
        for i in np.nonzero(((turn > 26) & (vis | vis[prev])) | (vis != vis[prev]))[0]:
            p = A[i]; q = f(p); r = sg.LineString([p+(q-p)*.002, q])
            if pr.intersects(r):
                h = r.intersection(gb); t = min(np.linalg.norm(np.asarray(c)-p) for pt in getattr(h, 'geoms', [h]) for c in pt.coords); t /= max(np.linalg.norm(q-p), 1e-9)
                if t < .01: continue
                q = p+(q-p)*t
            L.append(sg.LineString([p, q]))
        over(out, ink(raster(unary_union([l.buffer(lw/2, join_style=2, cap_style=1, mitre_limit=2) for l in L]), ppcm, box), line[1]))
    return out
def block_shape(obj, depth=1.2, angle=40, vanish=None):
    """silhouette of the extruded block as lettering, e.g. to outline or underlay the whole thing"""
    a = math.radians(angle); g = _mp(_g(obj).simplify(TOL*.5)); return shape(_block(g, depth*math.cos(a), depth*math.sin(a), vanish, depth if vanish is not None else 0)[0])

def _tight(pad):
    """when a big shared box is asked for, only compute around the ink and paste it back on the same pixel grid"""
    def deco(fn):
        @functools.wraps(fn)
        def run(obj, ppcm, *a, box=None, **k):
            if box is None: return fn(obj, ppcm, *a, box=None, **k)
            W, H = _dims(box, ppcm); b = _g(obj).bounds; p = pad(*a, **k)+.06
            x0, y0 = max(0, int((b[0]-p-box[0])*ppcm)), max(0, int((b[1]-p-box[1])*ppcm)); x1, y1 = min(W, int((b[2]+p-box[0])*ppcm)+1), min(H, int((b[3]+p-box[1])*ppcm)+1)
            if x1 <= x0 or y1 <= y0: return blank(W, H)
            if (x1-x0)*(y1-y0) > .92*W*H: return fn(obj, ppcm, *a, box=box, **k)
            r = fn(obj, ppcm, *a, box=(box[0]+x0/ppcm, box[1]+y0/ppcm, box[0]+x1/ppcm, box[1]+y1/ppcm), **k); out = blank(W, H); out[y0:y0+r.shape[0], x0:x0+r.shape[1]] = r; return out
        return run
    return deco

# =====================================================================================================
#  exact bevel field + chisel
# =====================================================================================================
@njit(cache=True)
def _owners(A, B, W, H):
    o = np.full((H, W), -1, np.int32)
    for i in range(len(A)):
        L = math.hypot(B[i, 0]-A[i, 0], B[i, 1]-A[i, 1]); n = int(L*2)+1
        for k in range(n+1):
            x = int(math.floor(A[i, 0]+(B[i, 0]-A[i, 0])*k/n)); y = int(math.floor(A[i, 1]+(B[i, 1]-A[i, 1])*k/n))
            if 0 <= x < W and 0 <= y < H: o[y, x] = i
    return o
@njit(cache=True)
def _spread(o):
    """for every pixel the owner of the nearest marked pixel (exact Euclidean, two passes)"""
    H, W = o.shape; near = np.full((H, W), -1, np.int32); out = np.full((H, W), -1, np.int32)
    for x in range(W):
        l = -1
        for y in range(H):
            if o[y, x] >= 0: l = y
            near[y, x] = l
        l = -1
        for y in range(H-1, -1, -1):
            if o[y, x] >= 0: l = y
            if l >= 0 and (near[y, x] < 0 or l-y < y-near[y, x]): near[y, x] = l
    v = np.empty(W, np.int32); z = np.empty(W+1)
    for y in range(H):
        k = -1
        for x in range(W):
            if near[y, x] < 0: continue
            f = float((near[y, x]-y)**2)+x*x
            while k >= 0:
                q = v[k]; s = (f-(float((near[y, q]-y)**2)+q*q))/(2*(x-q))
                if s <= z[k]: k -= 1
                else: break
            k += 1; v[k] = x; z[k] = -1e18 if k == 0 else s
        if k < 0: continue
        n = k; k = 0
        for x in range(W):
            while k < n and z[k+1] < x: k += 1
            out[y, x] = o[near[y, v[k]], v[k]]
    return out
@njit(cache=True)
def _probe(px, py, cand, nc, A, B, N0, N1, N, R):
    """height above the outline and facet normal. Sharp inner corners are mitred like cut stone, gentle ones are rounded."""
    best = 1e18; bx = 0.0; by = 0.0
    for c in range(nc):
        i = cand[c]; ax, ay = A[i, 0], A[i, 1]; ex, ey = B[i, 0]-ax, B[i, 1]-ay; u = ((px-ax)*ex+(py-ay)*ey)/(ex*ex+ey*ey); w = min(max(u, 0.0), 1.0)
        d = math.hypot(px-ax-w*ex, py-ay-w*ey); nx = N0[i, 0]+(N1[i, 0]-N0[i, 0])*w; ny = N0[i, 1]+(N1[i, 1]-N0[i, 1])*w
        if (u < 0 or u > 1) and d > 1e-6:
            j = R[i, 0] if u < 0 else R[i, 1]; vx, vy = (ax, ay) if u < 0 else (B[i, 0], B[i, 1])
            if -.35 < N[i, 0]*N[j, 0]+N[i, 1]*N[j, 1] < .87:
                a = abs((px-vx)*N[i, 0]+(py-vy)*N[i, 1]); b = abs((px-vx)*N[j, 0]+(py-vy)*N[j, 1])
                if (px-vx)*(B[j, 0]-A[j, 0])*(1 if u < 0 else -1)+(py-vy)*(B[j, 1]-A[j, 1])*(1 if u < 0 else -1) >= 0:        # inside the fan of both edges
                    if b > a: nx, ny = N[j, 0], N[j, 1]; d = b
                    else: nx, ny = N[i, 0], N[i, 1]; d = a
            elif d > .3: nx = (vx-px)/d; ny = (vy-py)/d
        if d < best-1e-7: best = d; bx = nx; by = ny
    l = math.hypot(bx, by); return best, bx/l, by/l
@njit(cache=True)
def _wedges(D, m, A, B, N, R, V):
    """let every sharp inner corner claim the ground its mitre really covers"""
    H, W = D.shape; top = 0.0
    for y in range(H):
        for x in range(W): top = max(top, D[y, x])
    for i in range(len(A)):
        j = R[i, 0]; dot = N[i, 0]*N[j, 0]+N[i, 1]*N[j, 1]
        if dot >= .87 or dot < -.35: continue
        e1x, e1y = B[i, 0]-A[i, 0], B[i, 1]-A[i, 1]; e0x, e0y = B[j, 0]-A[j, 0], B[j, 1]-A[j, 1]
        if e0x*e1y-e0y*e1x >= 0: continue                    # only corners that point into the letter
        vx, vy = A[i, 0], A[i, 1]; r = top*1.5+2
        for y in range(max(0, int(vy-r)), min(H, int(vy+r)+1)):
            for x in range(max(0, int(vx-r)), min(W, int(vx+r)+1)):
                if m[y, x] <= 0: continue
                qx, qy = x+.5-vx, y+.5-vy
                if qx*e1x+qy*e1y > 0 or qx*e0x+qy*e0y < 0: continue
                a = max(abs(qx*N[i, 0]+qy*N[i, 1]), abs(qx*N[j, 0]+qy*N[j, 1])); d = D[y, x]
                if a < d+1.5:
                    # do not reach across a counter: walk back to the corner
                    ok = True; n = int(math.hypot(qx, qy)/3)
                    for k in range(1, n):
                        if m[int(vy+qy*k/n), int(vx+qx*k/n)] < .5: ok = False; break
                    if ok:
                        V[y, x] = i
                        if a < d: D[y, x] = a
@njit(cache=True)
def _bevel(m, own, A, B, N0, N1, N, R, r):
    H, W = m.shape; D = np.zeros((H, W), np.float32); NX = np.zeros((H, W), np.float32); NY = np.zeros((H, W), np.float32); cand = np.empty(40, np.int64); V = np.full((H, W), -1, np.int32)
    for step in range(2):
        for y in range(H):
            for x in range(W):
                if m[y, x] <= 0 or (step and V[y, x] < 0): continue
                nc = 0
                if step: cand[0] = V[y, x]; cand[1] = R[V[y, x], 0]; nc = 2
                for (dy, dx) in ((0, 0), (-r, 0), (r, 0), (0, -r), (0, r), (-r, -r), (r, r), (-r, r), (r, -r)):
                    i = np.int64(own[min(max(y+dy, 0), H-1), min(max(x+dx, 0), W-1)])
                    if i < 0: continue
                    for j in (i, R[i, 0], R[i, 1]):
                        ok = True
                        for c in range(nc):
                            if cand[c] == j: ok = False; break
                        if ok: cand[nc] = j; nc += 1
                if nc == 0: continue
                d, a, b = _probe(x+.5, y+.5, cand, nc, A, B, N0, N1, N, R); split = False
                for c in range(nc):
                    if N[cand[c], 0]*a+N[cand[c], 1]*b < .97: split = True; break
                if split:
                    d = 0.0; a = 0.0; b = 0.0
                    for j in range(4):
                        for i in range(4): q, s, t = _probe(x+.125+.25*i, y+.125+.25*j, cand, nc, A, B, N0, N1, N, R); d += q; a += s; b += t
                    d /= 16; a /= 16; b /= 16
                D[y, x] = d; NX[y, x] = a; NY[y, x] = b
        if step == 0: _wedges(D, m, A, B, N, R, V)
    return D, NX, NY
def bevel_field(obj, ppcm, box=None):
    """for other renderers: (mask, depth_cm, nx, ny, box). depth = exact distance to the outline, (nx,ny) = unit vector pointing out of
    the letter, with clean mitred ridges. Build your own metal from it."""
    g = _g(obj); box = _box(g, box); W, H = _dims(box, ppcm); m = raster(g, ppcm, box); A, B, N0, N1, S, N, R = _edges(g); o = np.array(box[:2])
    if not len(A): return m, m*0, m*0, m*0, box
    a, b = (A-o)*ppcm, (B-o)*ppcm; own = _spread(_owners(a, b, W, H)); D, X, Y = _bevel(m, own, a, b, N0, N1, N, R.astype(np.int64), 2); return m, D/ppcm, X, Y, box
MATERIALS = {   # tone 0..1 -> colour
    'gold':   ['#1d0d03', '#4a2607', '#8a5412', '#c98f2e', '#efc867', '#fff0bd', '#fffdf0'],
    'silver': ['#0a0b0d', '#2a2d32', '#5b6067', '#969ca3', '#c9ced3', '#f1f3f5', '#ffffff'],
    'brass':  ['#1a1206', '#45330f', '#7d6322', '#b19241', '#d9bf72', '#f4e5ae', '#fffbe6'],
    'steel':  ['#05070a', '#18202a', '#3a4756', '#6b7b8b', '#a9b7c3', '#e2ebf1', '#ffffff'],
    'stone':  ['#4b443a', '#7c7364', '#a79c8a', '#c6bba8', '#ddd4c3', '#efe8da', '#faf6ee'],
    'jet':    ['#020202', '#0c0c0e', '#1a1b1f', '#33353b', '#676b74', '#c3c8d0', '#ffffff'],
}
_METAL = np.array([[0, .10], [.16, .20], [.30, .12], [.44, .40], [.55, .62], [.66, .50], [.80, .76], [.90, .90], [1, .97]], np.float32)
@_tight(lambda *a, **k: 0)
def chisel(obj, ppcm, material='gold', bevel=None, cut=False, slope=48, wear=.5, rim=.012, seed=3, box=None):
    """letters with chisel-sharp facets, lit from the top left.
    material = a MATERIALS name, a list of colour stops dark->light, or 'overlay' (only shadow and light, to cut or raise letters in ANY
    artwork underneath, e.g. a marble or chrome plate).
    bevel = None (facets meet in a ridge) or cm width of the bevel around a flat face. cut=True carves INTO the surface.
    slope = facet angle in degrees (30 soft .. 60 hard). wear 0..1 = hand of the tool. rim = polished arris in cm."""
    m, D, nx, ny, box = bevel_field(obj, ppcm, box); H, W = m.shape; e = -1.0 if cut else 1.0; a = math.radians(slope); sz = _g(obj).bounds; hgt = max(sz[3]-sz[1], .1); px = 1/ppcm
    inn = np.ones_like(D) if bevel is None else 1-smoothstep(bevel-max(.012, .8*px), bevel+max(.012, .8*px), D)
    metal = material not in ('stone', 'overlay')
    if wear > 0:                                          # tool: long ripple in the facet plus file marks running along the edge
        w1 = noise(W, H, max(3, .55*ppcm), seed, 3)-.5; w2 = noise(W, H, max(3, .55*ppcm), seed+1, 3)-.5
        k = (.34 if metal else .20)*wear; nx = nx+w1*k*inn; ny = ny+w2*k*inn
    s, c = math.sin(a)*inn, np.sqrt(1-(math.sin(a)*inn)**2); Nx, Ny = e*nx*s, e*ny*s; dif = Nx*LIGHT[0]+Ny*LIGHT[1]+c*LIGHT[2]
    lo, hi = -math.sin(a)*.809+math.cos(a)*.588, 1.0; t = np.clip((dif-lo)/(hi-lo), 0, 1)
    y = (np.arange(H, dtype=np.float32)[:, None]+.5)/ppcm+box[1]; x = (np.arange(W, dtype=np.float32)[None]+.5)/ppcm+box[0]
    if metal:
        # the room reflected: soft sweep across each facet from edge to ridge and down the letter
        sweep = .11*np.sin((y*1.0+x*.45)/hgt*5.2+nx*2.2)+.10*np.clip(D/(.13*hgt), 0, 1)*-np.tanh((t-.5)*7); t = np.clip(t*.92+.04+sweep*inn, 0, 1)
        flat = 1-inn; t = t*(1-flat)+flat*(.60+.16*np.sin((y*1.3-x*.55)/hgt*4.0+.6)); t = np.interp(t, _METAL[:, 0], _METAL[:, 1]).astype(np.float32)
    if wear > 0 and metal:
        pit = max(.018, 2.2*px); q = noise(1, 4096, 1, seed+5, 1)[:, 0]; L = q[(np.clip(D/pit*2.0, 0, 4000)).astype(np.int32)]*.6+.4*q[(np.clip(D/pit*3.7+900, 0, 4000)).astype(np.int32)]
        t = t+(L-.5)*.10*wear*inn*min(1, ppcm*.02+.2)
    if material == 'stone' and wear > 0:
        g1 = noise(W, H, max(1.2, .018*ppcm), seed+7, 1)-.5; g2 = noise(W, H, max(3, 1.6*ppcm), seed+8, 4)-.5; g3 = np.abs(noise(W, H, max(4, 2.6*ppcm), seed+9, 5)-.5); t = np.clip(t+g1*.10*wear+g2*.12*wear-.16*wear*np.exp(-(g3/.012)**2), 0, 1)
    if cut:                                               # the upper left lip shades the floor of the cut
        dd = max(float(np.percentile(D[m > .5], 92))*1.1, 2*px) if bevel is None else bevel*1.4; M = np.float32([[1, 0, .55*dd*ppcm], [0, 1, .66*dd*ppcm]]); sh = 1-cv2.warpAffine(m, M, (W, H), borderValue=0); sh = blur(sh, .16*dd*ppcm)
        t = t*(1-.55*sh)
    if rim > 0:                                           # bright arris where the edge catches light, dark where it turns away
        r = np.exp(-(D/max(rim, .7*px))**2)*min(1, rim/(.7*px)); lit = np.clip((nx*LIGHT[0]+ny*LIGHT[1])*e, -1, 1); t = t+r*np.where(lit > 0, .30*lit, .22*lit)
    t = np.clip(t, 0, 1)
    if material == 'overlay':
        v = (t-(.63 if cut else .52))*(1.7 if cut else 1.9); out = np.zeros((H, W, 4), np.float32); out[..., :3] = np.where(v[..., None] > 0, hex2rgb('#fffaf0'), hex2rgb('#0a0806')); out[..., 3] = np.clip(np.where(v > 0, v*.80, -v*.86), 0, 1)*m
    else:
        out = np.empty((H, W, 4), np.float32); out[..., :3] = ramp(t, MATERIALS.get(material, material) if isinstance(material, str) else material); out[..., 3] = m
    return out
@_tight(lambda *a, **k: 0)
def engrave(obj, ppcm, ink_color='#1a1a1a', paper=None, pitch=.07, style='flat', angle=0, outline_cm=.03, light=.10, dark=.80, bevel=None, cut=False, box=None):
    """banknote engraving in ONE ink: the chisel facets are drawn only with swelling lines.
    style 'flat' = parallel rules at `angle`; 'contour' = lines follow the letter edge; 'cross' = second rule in the shadows.
    light/dark = line weight (0..1 of the pitch) on lit and shaded facets. paper = colour behind the lines or None (garment shows)."""
    m, D, nx, ny, box = bevel_field(obj, ppcm, box); H, W = m.shape; e = -1 if cut else 1; f = np.clip(.5+.5*e*(nx*-.64+ny*-.77), 0, 1)
    if bevel: k = smoothstep(bevel-.02, bevel+.02, D); f = f*(1-k)+k*.93
    y = (np.arange(H, dtype=np.float32)[:, None]+.5)/ppcm+box[1]; x = (np.arange(W, dtype=np.float32)[None]+.5)/ppcm+box[0]; b = _g(obj).bounds; hgt = b[3]-b[1]
    sw = .10*np.clip(D/(.15*hgt), 0, 1); w = dark+(light-dark)*smoothstep(.05, .95, f)+np.where(f > .5, sw, -sw)
    def rule(u, w): v = np.abs(u/pitch-np.floor(u/pitch)-.5)*pitch*ppcm; return np.clip(w*pitch*ppcm/2-v+.5, 0, 1)
    A = math.radians(angle); u = -x*math.sin(A)+y*math.cos(A)
    if style == 'contour': u = np.broadcast_to(D, m.shape)
    l = rule(u, np.clip(w, .06, .93))
    if style == 'cross': u2 = x*math.cos(A+.9)+y*math.sin(A+.9); l = np.maximum(l, rule(u2, np.clip((.42-f)*1.5, 0, .7)))
    k = np.clip((outline_cm-D)*ppcm+.5, 0, 1) if outline_cm else 0; l = np.maximum(l, k)*m
    out = ink(m, paper) if paper else blank(W, H); return over(out, ink(l, ink_color))

# =====================================================================================================
#  jersey numerals (drawn here, not a font) and tackle twill
# =====================================================================================================
def _digit(ch, W, S, c):
    H = 100.; ci = max(c-.586*S, 0); ci = min(ci, (W-2*S)*.34); P = sg.Polygon; box = sg.box; m = 50.; n = .30*S                                   # n = waist notch
    octo = lambda x0, y0, x1, y1, q, only=None: P([(x0+q, y0), (x1-q, y0), (x1, y0+q), (x1, y1-q), (x1-q, y1), (x0+q, y1), (x0, y1-q), (x0, y0+q)])
    ring = octo(0, 0, W, H, c).difference(octo(S, S, W-S, H-S, ci)); b = S*.94                                              # b = bar height
    if ch == '0': return ring
    if ch == '1':
        l = W*.5-S*.42; r = l+S; f = S*.86; return P([(l+S*.18, 0), (r, 0), (r, H-f), (W*.98, H-f), (W*.98, H), (W*.06, H), (W*.06, H-f), (l, H-f), (l, S*1.16), (W*.10, S*1.16), (W*.10, S*.62)])
    top = S+ci+2; gap = 13.                                                                                       # hook length, mouth height
    if ch == '2':
        yl = H-b-S*.30; sl = (yl-top)/(W-S); vt = S*math.hypot(1, sl)*1.02; yr = yl-sl*W+vt; xb = (yl+vt-(H-b))/sl
        return P([(0, top), (0, c), (c, 0), (W-c, 0), (W, c), (W, yr), (xb, H-b), (W, H-b), (W, H), (0, H), (0, yl), (W-S, top), (W-S, S+ci), (W-S-ci, S), (S+ci, S), (S, S+ci), (S, top)])
    if ch in '38':
        o = P([(c, 0), (W-c, 0), (W, c), (W, m-n), (W-n, m), (W, m+n), (W, H-c), (W-c, H), (c, H), (0, H-c), (0, m+n), (n, m), (0, m-n), (0, c)])
        if ch == '8': return o.difference(unary_union([octo(S, S, W-S, m-b/2, ci), octo(S, m+b/2, W-S, H-S, ci)]))
        t = P([(S, S+ci), (S+ci, S), (W-S-ci, S), (W-S, S+ci), (W-S, m-b/2-ci), (W-S-ci, m-b/2), (S, m-b/2)]); u = P([(x, H-y) for x, y in t.exterior.coords])
        return o.difference(unary_union([t, u, box(-1, S+ci, S+.01, H-S-ci), box(-1, m-b/2-.01, S*1.12, m+b/2+.01)]))
    if ch == '4':
        r = W*.92; l = r-S; y1 = 62.; y2 = y1+b*.92; xt = l-S*.42; q = (y1-0)/(xt); w = S*1.06*math.hypot(1, 1/q)                # diagonal of even weight
        o = P([(xt, 0), (r, 0), (r, y1), (W*1.06, y1), (W*1.06, y2), (r, y2), (r, H), (l, H), (l, y2), (0, y2), (0, y1-4), ]); k = (y1-4)/xt
        cx = lambda y: (y1-4-y)/k+w; ytop = (y1-4)-(l-w)*k; return o.difference(P([(cx(y1), y1), (l, y1), (l, ytop)]))
    if ch == '5':
        y0 = 38.; ys = y0+S*.90; hk = H-S-ci; return P([(0, 0), (W*.96, 0), (W*.96, b), (S, b), (S, y0), (W-c, y0), (W, y0+c), (W, H-c), (W-c, H), (c, H), (0, H-c), (0, hk), (S, hk), (S, H-S-ci), (S+ci, H-S), (W-S-ci, H-S), (W-S, H-S-ci),
            (W-S, ys+ci), (W-S-ci, ys), (0, ys)])
    if ch in '69':
        y0 = S+ci+gap; hk = S+ci; o = P([(c, 0), (W-c, 0), (W, c), (W, hk), (W-S, hk), (W-S, S+ci), (W-S-ci, S), (S+ci, S), (S, S+ci), (S, y0), (W-c, y0), (W, y0+c), (W, H-c), (W-c, H), (c, H), (0, H-c), (0, c)]).difference(octo(S, y0+b, W-S, H-S, ci))
        return o if ch == '6' else sa.rotate(o, 180, origin=(W/2, m))
    if ch == '7':
        s = S*1.12; return P([(0, 0), (W, 0), (W, b*1.30), (W*.36+s*.56, H), (W*.36-s*.56, H), (W-S*1.16, b), (S*.62, b), (S*.62, b+S*.34), (0, b+S*.34)])
    raise ValueError(f'numerals() draws 0-9 only, got {ch!r}')
def numerals(text, height=25.0, width=.66, stroke=.215, chamfer=.20, gap=.085):
    """MERIDIAN block numbers: drawn for tackle twill, heavy, every outer corner chamfered at 45 degrees. All proportions are of the height.
    width .55 (basketball) .. .72 (football); stroke .19 .. .26. Baseline 0. Returns lettering: use varsity(), twill(), extrude()..."""
    k = height/100; x = 0; o = []
    for ch in str(text):
        if ch == ' ': x += width*60; continue
        g = _digit(ch, width*100, stroke*100, chamfer*100); b = g.bounds; g = sa.translate(g, x-b[0], -100); o.append(Glyph(ch, _contours_of(sa.scale(g, k, k, origin=(0, 0))), x*k, (b[2]-b[0])*k)); x += b[2]-b[0]+gap*100
    return Lettering(o, height)
@njit(cache=True)
def _threads(C, Z, P0, D, L, R, col, jit, lx, ly, lz):
    """paint short satin threads one after another; C rgb premult image, Z alpha"""
    H, W = Z.shape
    for i in range(len(P0)):
        dx, dy = D[i]; l = L[i]; r = R; x0, y0 = P0[i]; e = l+r+1
        ax = abs(dx)*l+abs(dy)*r+1.5; ay = abs(dy)*l+abs(dx)*r+1.5
        for y in range(max(0, int(y0-ay)), min(H, int(y0+ay)+1)):
            for x in range(max(0, int(x0-ax)), min(W, int(x0+ax)+1)):
                u = (x+.5-x0)*dx+(y+.5-y0)*dy; v = -(x+.5-x0)*dy+(y+.5-y0)*dx; au = abs(u)-l
                q = math.hypot(max(au, 0.0), v); a = min(max(r-q+.5, 0.0), 1.0)
                if a <= 0: continue
                s = u/l; w = min(max(v/r, -1.0), 1.0); nz = math.sqrt(max(0.0, 1-w*w*.92)); k = .62*s*abs(s)
                nx = -dy*w+dx*k; ny = dx*w+dy*k; n = math.sqrt(nx*nx+ny*ny+nz*nz); dif = max((nx*lx+ny*ly+nz*lz)/n, 0.0)
                th = dx*lx+dy*ly; sp = max(0.0, 1-(th+k*.9)**2); sp = sp**18*max(nz, 0.0)**3                       # satin sheen across the thread
                sh = (.46+.66*dif)*(1-.42*max(0.0, abs(s)-.62)/.38)*jit[i]; sp *= .42
                for c in range(3): C[y, x, c] = C[y, x, c]*(1-a)+min(1.0, col[c]**(1+.9*max(0.0, 1-sh))*sh+sp*(.35+.65*col[c]))*a
                Z[y, x] = Z[y, x]*(1-a)+a
@_tight(lambda width=.34, *a, **k: width+abs(k.get('offset', 0)))
def satin(obj, ppcm, width=.34, color='#f3ead6', pitch=.042, offset=0.0, zigzag=.10, seed=1, box=None):
    """a satin (zigzag) stitched edge that rides the outline: thousands of individually shaded threads. offset cm moves the seam in(-)/out(+)."""
    g = _g(obj); box = _box(g, box, width); W, H = _dims(box, ppcm); C = np.zeros((H, W, 3), np.float32); Z = np.zeros((H, W), np.float32); r = rng(seed); c = _mp(_grow(g, offset)).buffer(-width*.22, join_style=2).buffer(width*.44, join_style=1).buffer(-width*.22, join_style=1)
    for ring in _rings(c):
        q = np.vstack([ring, ring[:1]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; n = max(8, int(s[-1]/pitch)); t = (np.arange(n)+.5)*s[-1]/n
        f = lambda t: np.stack([np.interp(t % s[-1], s, q[:, 0]), np.interp(t % s[-1], s, q[:, 1])], 1)
        w = width*.30; d = f(t+w)-f(t-w); d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]; nn = np.stack([d[:, 1], -d[:, 0]], 1)
        nn = nn+d*(zigzag*np.where(np.arange(n) % 2, 1, -1)+r.normal(0, .025, n))[:, None]; nn /= np.linalg.norm(nn, axis=1)[:, None]
        ln = (width/2-pitch*.55)*(1+r.normal(0, .035, n)); p = f(t)+nn*r.normal(0, width*.012, n)[:, None]
        _threads(C, Z, (p-np.array(box[:2]))*ppcm, nn, ln*ppcm, float(max(pitch*.62*ppcm, .75)), hex2rgb(color).astype(np.float64), 1+r.normal(0, .045, n), *[float(v) for v in LIGHT])
    return np.dstack([C/np.maximum(Z, 1e-4)[..., None], Z]).astype(np.float32)
def _cloth(W, H, ppcm, color, box, seed, sheen=.06):
    """polyester twill: fine diagonal wales"""
    y = (np.arange(H, dtype=np.float32)[:, None]+.5)/ppcm+box[1]; x = (np.arange(W, dtype=np.float32)[None]+.5)/ppcm+box[0]; p = .072; f = min(1, max(0, p*ppcm/2.6-.45))
    wob = (noise(W, H, 1.8*ppcm, seed, 2)-.5)*.05; u = (x*.80+y*.60+wob)/p; v = (y*.80-x*.60)/(p*1.9); fr = u-np.floor(u)
    w = np.sin(np.pi*fr)**.8*(.80+.20*np.sin(2*np.pi*(v+.5*np.floor(u)))); lum = 1+f*(w-.62)*.34+(noise(W, H, 5*ppcm, seed+2, 3)-.5)*sheen*1.4+(noise(W, H, max(1.2, .03*ppcm), seed+4, 1)-.5)*.05
    c = hex2rgb(color); q = np.empty((H, W, 4), np.float32); q[..., :3] = np.clip(c**(1+1.2*np.clip(1-lum, 0, 1)[..., None])*lum[..., None]+np.clip(lum-1, 0, 1)[..., None]*.10, 0, 1); q[..., 3] = 1; return q
@_tight(lambda layers=(('', 0.), ('', .55)), thread=None, stitch=.30, *a, **k: sum(l[1] for l in layers)*1.6+stitch+.15)
def twill(obj, ppcm, layers=(('#f3ead6', 0.0), ('#0b1f3a', .55)), thread=None, stitch=.30, pucker=.5, seed=2, box=None):
    """photographic tackle twill. layers from the TOP down: (cloth colour, cm it shows past the layer above). thread = one colour, a list (one
    per layer) or None (matches each cloth). stitch = satin width in cm. Each layer sits on the next with a real contact shadow."""
    g = _g(obj); tot = sum(l[1] for l in layers); box = _box(g, box, tot*1.6+stitch+.15); W, H = _dims(box, ppcm); out = blank(W, H); r = tot; n = len(layers)
    th = [thread]*n if isinstance(thread, str) or thread is None else list(thread)
    for i in range(n-1, -1, -1):
        color, _ = layers[i]; s = _closed(_grow(g, r), .24) if r > 0 else g; m = raster(s, ppcm, box); sw = stitch
        if i < n-1:                                     # contact shadow on the cloth below, thrown down-right
            e = raster(_grow(s, sw*.45, 'round'), ppcm, box); sh = cv2.warpAffine(e, np.float32([[1, 0, .045*ppcm], [0, 1, .060*ppcm]]), (W, H)); sh = blur(sh, .045*ppcm)*out[..., 3]; out[..., :3] *= 1-.55*sh[..., None]
        q = _cloth(W, H, ppcm, color, box, seed+i*11)
        inner = raster(_grow(s, -sw*.5), ppcm, box); d = blur(inner, .16*ppcm); M = np.float32([[1, 0, .10*ppcm], [0, 1, .12*ppcm]]); rel = d-cv2.warpAffine(d, M, (W, H), flags=cv2.INTER_LINEAR)      # cloth rolls up from under the stitching
        q[..., :3] = np.clip(q[..., :3]*(1+pucker*.55*np.clip(rel, -1, 1))[..., None]*(1-.22*pucker*(1-d))[..., None], 0, 1); q[..., 3] = m; over(out, q)
        over(out, satin(s, ppcm, sw, th[i] or color, seed=seed+i, box=box)); r = sum(l[1] for l in layers[:i])
    return out

# =====================================================================================================
#  scoreboards and displays
# =====================================================================================================
_SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', '_': 'd', ' ': '',
        'A': 'abcefg', 'b': 'cdefg', 'C': 'adef', 'c': 'deg', 'd': 'bcdeg', 'E': 'adefg', 'F': 'aefg', 'G': 'acdef', 'H': 'bcefg', 'h': 'cefg', 'I': 'ef', 'J': 'bcde', 'L': 'def', 'n': 'ceg', 'N': 'abcef', 'O': 'abcdef', 'o': 'cdeg',
        'P': 'abefg', 'r': 'eg', 'S': 'afgcd', 't': 'defg', 'U': 'bcdef', 'u': 'cde', 'Y': 'bcdfg'}
def seven_seg_shapes(text, height=6.0, slant=8, thick=.125, gap=.016, track=.20):
    """(lit, ghost) as two letterings: the burning segments and every unlit one. Pure vector, for cutting, stitching, extruding."""
    H = 1.; W = .54; t = thick; m = .5; h = t/2; P = sg.Polygon; k = t*.42
    seg = {'a': P([(k, 0), (W-k, 0), (W-k*.35, k*.35), (W-t, t), (t, t), (k*.35, k*.35)]), 'g': P([(h, m), (t, m-h), (W-t, m-h), (W-h, m), (W-t, m+h), (t, m+h)]), 'f': P([(0, k), (k*.35, k*.35), (t, t), (t, m-h), (h, m), (0, m-h*.55)])}
    fx = lambda p: P([(W-x, y) for x, y in p.exterior.coords]); fy = lambda p: P([(x, H-y) for x, y in p.exterior.coords])
    seg['d'] = fy(seg['a']); seg['b'] = fx(seg['f']); seg['e'] = fy(seg['f']); seg['c'] = fx(seg['e']); seg = {q: v.buffer(-gap/2-.010, join_style=2).buffer(.010, quad_segs=6) for q, v in seg.items()}
    x = 0; L = []; G = []; tn = math.tan(math.radians(slant))
    def put(p, lst, ch): q = sa.affine_transform(p, [height, -tn*height, 0, height, x*height+tn*height*0, -height]); q = sa.translate(q, 0, 0); lst.append(Glyph(ch, _contours_of(q)))
    for i, ch in enumerate(text):
        if ch in ':.':
            r = t*.52; ys = (.31, .69) if ch == ':' else (1-r,); w = t*1.05
            for y in ys: put(sg.box(w/2-r, y-r, w/2+r, y+r).buffer(-r*.35).buffer(r*.35), L, ch)
            x += w+track*.75; continue
        on_ = _SEG.get(ch, _SEG.get(ch.upper(), _SEG.get(ch.lower())))
        if on_ is None: raise ValueError(f'seven segments cannot write {ch!r}')
        for q, p in seg.items(): put(p, L if q in on_ else G, q)
        x += W+track*(.75 if i+1 < len(text) and text[i+1] in ':.' else 1)
    # the slant leans to the right going up
    f = lambda l: Lettering(l, height)
    return f(L), f(G)
def _glow(m, color, size, amt):
    """light bleeding into the dark: three stacked halos"""
    h, w = m.shape; f = max(1, int(size/6)); s = cv2.resize(m, (max(1, w//f), max(1, h//f)), interpolation=cv2.INTER_AREA) if f > 1 else m
    g = .55*blur(s, .22*size/f)+.50*blur(s, .75*size/f)+.45*blur(s, 2.0*size/f); g = cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC) if f > 1 else g; return ink(np.clip(1-np.exp(-1.25*np.clip(g, 0, None)*amt), 0, 1), color)
def _fade(g, ppcm, cm):
    """bring a halo to zero before the edge of its image so it never shows a box"""
    H, W = g.shape[:2]; n = max(2, cm*ppcm); f = lambda k: smoothstep(0, n, np.minimum(np.arange(k), np.arange(k)[::-1]).astype(np.float32)); g[..., 3] *= f(H)[:, None]*f(W)[None]; return g
def _panel(W, H, ppcm, color, radius, box, gloss=.10):
    g = sg.box(*box).buffer(-radius-.03).buffer(radius, quad_segs=32); m = raster(g, ppcm, box); p = ink(m, color); y = np.linspace(0, 1, H, dtype=np.float32)[:, None]; x = np.linspace(0, 1, W, dtype=np.float32)[None]
    s = gloss*np.clip(1-(x*.55+y*1.25), 0, 1)**1.6; e = m-raster(g.buffer(-.05), ppcm, box); s = s+e*.22*np.clip(1-1.6*(x*.5+y*.7), -.4, 1); p[..., :3] = np.clip(p[..., :3]+s[..., None], 0, 1); return p
def seven_seg(text, ppcm, height=6.0, color='#ff2a12', ghost=.13, glow=.8, slant=8, thick=.125, style='led', panel=None, pad=None, radius=.35, box=None):
    """LED digits: moulded segments with a hot core, unlit ghosts, real bloom. style 'led' | 'lcd' (dark crystal with its parallax shadow, colour
    then being the segment ink, e.g. '#1b2119'). ghost 0..1 visibility of unlit segments. panel = colour of a smoked face behind (None =
    garment shows). Accepts 0-9 : . - and A b C d E F G H I J L n O P r S t U Y."""
    L, G = seven_seg_shapes(text, height, slant, thick); pad = (height*.30 if panel else height*.55 if glow else .1) if pad is None else pad; allg = shape(unary_union([L.geom, G.geom]))
    box = _box(allg, box, pad); W, H = _dims(box, ppcm); out = _panel(W, H, ppcm, panel, radius, box, .10 if style == 'led' else .05) if panel else blank(W, H); pm = out[..., 3].copy() if panel else None
    gm = raster(G, ppcm, box); m, D, nx, ny, _ = bevel_field(L, ppcm, box); T = height*thick
    if style == 'lcd':
        if panel: out[..., :3] = np.clip(out[..., :3]+(noise(W, H, max(1.2, .02*ppcm), 4, 1)-.5)[..., None]*.02, 0, 1)
        over(out, ink(gm, color, ghost*.55)); sh = blur(cv2.warpAffine(m, np.float32([[1, 0, T*.20*ppcm], [0, 1, T*.26*ppcm]]), (W, H)), T*.07*ppcm); over(out, ink(sh, color, .22))
        q = ink(m, color, .94); q[..., :3] = np.clip(q[..., :3]+(.05*smoothstep(0, .5*T, D))[..., None], 0, 1); return over(out, q)
    if ghost > 0:                                         # unlit: milky plastic, recessed, faintly tinted
        gc = mix(mix(color, '#000000', .35), '#8a8078', .25); g = ink(gm, gc, ghost*1.5); _, gd, gx, gy, _ = bevel_field(G, ppcm, box); e = np.exp(-gd/(T*.10))*(gx*.64+gy*.77); g[..., :3] = np.clip(g[..., :3]*(1+.9*e[..., None]), 0, 1); over(out, g)
    if glow > 0:
        h = _glow(m, color, height*.13*ppcm, glow*.55)
        if pm is not None: h[..., 3] *= pm
        else: _fade(h, ppcm, pad*.9)
        over(out, h)
    core = smoothstep(.02*T, .46*T, D); y = (np.arange(H, dtype=np.float32)[:, None]+.5)/ppcm+box[1]; x = (np.arange(W, dtype=np.float32)[None]+.5)/ppcm+box[0]
    dies = .5+.5*np.cos((x+y*math.tan(math.radians(slant)))/height*2*np.pi/.27+.6)*np.cos((y/height)*2*np.pi/.25); v = .42+.46*core+.12*core*dies
    b = ink(m, color); b[..., :3] = ramp(np.clip(v, 0, 1), [(0, mix(color, '#000000', .55)), (.42, mix(color, '#000000', .06)), (.70, color), (.90, mix(color, '#ffe9c8', .16)), (1, mix(color, '#fff4e0', .46))]); return over(out, b)

_F57 = {k: bytes.fromhex(v) for k, v in dict(zip(' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ', '''0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0000070000 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0000602000 0808080808 0000606000 2010080402
3E4141413E 00427F4000 4261514946 2241494936 1814127F10 2745454539 3C4A494930 0171090503 3649494936 064949291E 0000360000 0040340000 0008142241 1414141414 4122140800 0201510906 3E415D594E
7E1111117E 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E4149497A 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F020C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 01017F0101 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6151494543'''.split())).items()}
def dots(text, spacing=1, proportional=True):
    """text (use \\n for rows) -> 0/1 array in the classic 5x7 matrix font; edit it, or build your own array, then hand it to dot_matrix"""
    rows = []
    for ln in text.upper().split('\n'):
        cols = []
        for ch in ln:
            a = np.array([[(b >> r) & 1 for b in _F57.get(ch, _F57['?'])] for r in range(7)], np.float32)
            if proportional and ch != ' ': u = np.nonzero(a.any(0))[0]; a = a[:, u[0]:u[-1]+1]
            elif ch == ' ': a = a[:, :3]
            cols += [a, np.zeros((7, spacing), np.float32)]
        rows.append(np.hstack(cols[:-1]))
    w = max(r.shape[1] for r in rows); out = []
    for r in rows: l = (w-r.shape[1])//2; out += [np.pad(r, ((0, 0), (l, w-r.shape[1]-l))), np.zeros((2, w), np.float32)]
    return np.vstack(out[:-1])
def dot_matrix(text, ppcm, pitch=.5, color='#ffb000', style='bulb', margin=1, ghost=1.0, glow=.8, board=None, seed=5):
    """scoreboard. text or a 2-D array of brightness 0..1 (any picture in lamps). pitch = cm between lamps.
    style 'bulb' (stadium incandescent), 'led' (domed diodes), 'flip' (electromagnetic flip discs, no light). margin = rows of unlit lamps
    around the message. ghost 0..1 = how visible the unlit lamps are. board = colour of the housing (None = garment shows)."""
    A = dots(text) if isinstance(text, str) else np.asarray(text, np.float32); A = np.pad(A, margin); r, c = A.shape; ex = (pitch*3.0 if glow and style != 'flip' else .0) if board is None else pitch*.7
    box = (-ex, -ex, c*pitch+ex, r*pitch+ex); W, H = _dims(box, ppcm); q = rng(seed); jit = q.normal(0, 1, A.shape).astype(np.float32); jx = q.normal(0, 1, A.shape).astype(np.float32)
    out = np.zeros((H, W, 4), np.float32) if board is None else _panel(W, H, ppcm, board, pitch*.5, box, .05); hc = hex2rgb(color); L = np.zeros((H, W), np.float32); aa = .7/(pitch*ppcm)
    X = ((np.arange(W, dtype=np.float32)+.5)/ppcm+box[0])/pitch; ci = np.floor(X).astype(int); inx = (ci >= 0) & (ci < c); ci = np.clip(ci, 0, c-1); fx0 = (X-ci-.5)[None]; bn = 256
    hot = [(0, mix(color, '#000000', .72)), (.25, mix(color, '#000000', .25)), (.5, color), (.74, mix(color, '#fff0c8', .55)), (.9, '#fffbee'), (1, '#ffffff')]; dark = board or '#17171a'
    if style == 'led': hot = [(0, mix(color, '#000000', .72)), (.3, mix(color, '#000000', .30)), (.58, color), (.82, mix(color, '#ffe9c8', .30)), (1, mix(color, '#fff6e8', .80))]
    for y0 in range(0, H, bn):
        Y = ((np.arange(y0, min(H, y0+bn), dtype=np.float32)+.5)/ppcm+box[1])/pitch; ri = np.floor(Y).astype(int); ok = ((ri >= 0) & (ri < r))[:, None] & inx[None]; ri = np.clip(ri, 0, r-1); fy = (Y-ri-.5)[:, None]; ix = np.ix_(ri, ci)
        v = A[ix]; j = jit[ix]; k = jx[ix]; fx = fx0+0*fy; d = np.sqrt(fx*fx+fy*fy); o = blank(W, len(Y))
        if style == 'flip':
            R = .43; hole = np.clip((.485-np.maximum(abs(fx), abs(fy)))/aa/2+.5, 0, 1)*ok; m = np.clip((R-d)/aa+.5, 0, 1)*ok; notch = np.clip((np.hypot(fx-.37, fy-.37)-.115)/aa+.5, 0, 1); m = m*notch
            lean = np.clip(-(fx*.52+fy*.62)/R, -1, 1); rimh = smoothstep(R-.07, R-.015, d)*lean; hinge = np.exp(-((fx-fy)/.018)**2)*.10*np.clip((R-d)*20, 0, 1); T = .88+.10*lean+.03*j+rimh*.35-hinge+.05*np.cos((fx+fy)*3+k)
            col = np.where((v > .5)[..., None], hc*np.clip(T, 0, 1.25)[..., None]+np.clip(rimh, 0, 1)[..., None]*.18, hex2rgb('#1d1d20')*np.clip(.9+.5*lean+rimh*1.6+.10*j, .2, 3)[..., None])
            sh = np.clip((R+.02-np.hypot(fx-.035, fy-.05))/aa/3+.5, 0, 1); o[..., :3] = hex2rgb(dark)*(1-.75*sh)[..., None]; o[..., 3] = hole*(.96 if board else ghost)*(1 if board else np.where(v > .5, 1, 1)); o[..., :3] = o[..., :3]*(1-m[..., None])+np.clip(col, 0, 1)*m[..., None]; o[..., 3] = np.maximum(o[..., 3], m*np.where(v > .5, 1, ghost))
        else:
            R = .44 if style == 'bulb' else .37; m = np.clip((R-d)/aa+.5, 0, 1)*ok; u = np.clip(d/R, 0, 1); hl = np.exp(-(((fx+.15)/.075)**2+((fy+.17)/.055)**2)); back = np.exp(-(((fx-.13)/.12)**2+((fy-.15)/.09)**2))
            if style == 'bulb':
                b = np.clip(.98-.60*u**1.7+.05*j+.10*np.exp(-(d/.13)**2), 0, 1)*np.clip(v, 0, 1)**.6
                un = np.array([.20, .185, .165])*(1-.62*u**3)[..., None]+(hl*.55+back*.16+.07*smoothstep(.80, .95, u)*(1-smoothstep(.95, 1, u)))[..., None]; fil = np.exp(-(np.abs(d-.10)/.020)**2)*(fy < .03); un = un+fil[..., None]*np.array([.16, .13, .09])
            else:
                b = np.clip(.98-.42*u**1.6+.03*j, 0, 1)*np.clip(v, 0, 1)**.6; un = hc*.16*(1.1-.7*u**2)[..., None]+.035+(hl*.38+back*.07)[..., None]
            lit = ramp(b, hot)+hl[..., None]*.12; w = smoothstep(.02, .25, v)[..., None]; o[..., :3] = np.clip(un*(1-w)+lit*w, 0, 1); o[..., 3] = m*np.where(v > .02, 1, ghost)
            sock = np.clip((R+.045-d)/aa+.5, 0, 1)*ok
            if board: s = blank(W, len(Y)); s[..., 3] = np.clip(sock-m, 0, 1)*.8; o = over(s, o)
            L[y0:y0+len(Y)] = m*v
        out[y0:y0+len(Y)] = over(out[y0:y0+len(Y)].copy(), o)
    if glow > 0 and style != 'flip':
        g = _glow(L, mix(color, '#ff7a00', .12) if style == 'bulb' else color, pitch*1.15*ppcm, glow*.42)
        if board: g[..., 3] *= out[..., 3]
        else: _fade(g, ppcm, pitch*2.6)
        # screen the bloom so lit lamps stay white-hot and the dark between them warms up
        a = g[..., 3:]*(1-.75*L[..., None]); oa = a+out[..., 3:]*(1-a); c0 = 1-(1-out[..., :3])*(1-g[..., :3]*.85); base = out[..., 3:]
        col = c0*a*base+g[..., :3]*a*(1-base)+out[..., :3]*base*(1-a); out[..., :3] = np.where(oa > 1e-5, col/np.maximum(oa, 1e-5), 0); out[..., 3:] = oa
    return np.clip(out, 0, 1)

def split_flap(text, ppcm, height=3.4, aspect=.66, family='Archivo Narrow', weight=600, color='#f4efe2', flap='#17181a', gap=.16, rowgap=.42, flip=None, housing=None, seed=8):
    """departure-board panels. text = rows split by \\n, one character per panel (pad with spaces yourself).
    color / flap = one hex, or a function (row, col, char) -> hex. flip = {(row, col): ('B', .45)} catches that panel mid-turn, showing the falling
    leaf of the character before; .1 just started .. .9 nearly down. housing = colour of the board behind (None = garment shows)."""
    rows = text.split('\n'); nc = max(map(len, rows)); cw = height*aspect; pad = .35 if housing else .12; Wc = nc*(cw+gap)-gap+2*pad; Hc = len(rows)*(height+rowgap)-rowgap+2*pad; W, H = int(round(Wc*ppcm)), int(round(Hc*ppcm))
    out = _panel(W, H, ppcm, housing, .25, (0, 0, Wc, Hc), .05) if housing else blank(W, H); r = rng(seed); w, h = int(round(cw*ppcm)), int(round(height*ppcm)); hh = h//2; cg = lambda f, *a: f(*a) if callable(f) else f
    cap = outline('H', family, weight, 10).height/10; size = height*.66/cap; bx = (0, 0, w/ppcm, h/ppcm); rad = height*.045; slot = max(1, int(round(height*.011*ppcm))); yy = np.arange(h, dtype=np.float32)[:, None]/h
    A = bx[2]; B = bx[3]; nh, nw = height*.052, height*.030                             # axle notches at both ends of the hinge
    leaf = sg.box(0, 0, A, B).buffer(-rad).buffer(rad, quad_segs=12).difference(unary_union([sg.box(-1, B/2-nh, nw, B/2+nh), sg.box(A-nw, B/2-nh, A+1, B/2+nh)])); lm = raster(leaf, ppcm, bx); axle = raster(unary_union([sg.box(nw*.15, B/2-nh*.62, nw*1.05, B/2+nh*.62), sg.box(A-nw*1.05, B/2-nh*.62, A-nw*.15, B/2+nh*.62)]), ppcm, bx)
    fibre = noise(w, h, max(1.3, .025*ppcm), seed, 1)-.5; edge = np.clip(lm-raster(leaf.buffer(-max(.018, .8/ppcm)), ppcm, bx), 0, 1)
    @functools.lru_cache(None)
    def gl(ch):
        if not ch.strip(): return np.zeros((h, w), np.float32)
        o = outline(ch, family, weight, size); k = min(1, cw*.79/max(o.width, .01)); o = o.scale(k, 1, about=(0, 0)); b = o.bbox; return raster(o.shift(A/2-(b[0]+b[2])/2, B/2+height*.33), ppcm, bx)
    def face(ch, i, j):
        q = solid_(w, h, cg(flap, i, j, ch)); t = r.normal(0, .035); up = yy < .5; v = np.where(up, 1.22-.42*(yy*2), 1.10-.30*((yy-.5)*2)); q[..., :3] *= (v+t+fibre*.10)[..., None]; q[..., :3] += (np.where(up, .030*(1-yy*2), .022*(1-(yy-.5)*2)))[..., None]
        g = gl(ch)[..., None]; c = hex2rgb(cg(color, i, j, ch)); q[..., :3] = q[..., :3]*(1-g)+c*np.where(up, .96+.06*(1-yy*2), 1.0-.12*((yy-.5)*2))[..., None]*(1+t*.6)*g
        lit = np.where(yy < .25, 1, np.where((yy > .5) & (yy < .6), .8, -.35)); q[..., :3] += edge[..., None]*lit[..., None]*.10; q[..., 3] = lm; q[..., :3] = np.clip(q[..., :3], 0, 1); return q
    def solid_(w, h, c): a = np.empty((h, w, 4), np.float32); a[..., :3] = hex2rgb(c); a[..., 3] = 1; return a
    for i, ln in enumerate(rows):
        for j, ch in enumerate(ln.ljust(nc)):
            x, y = int(round((pad+j*(cw+gap))*ppcm)), int(round((pad+i*(height+rowgap))*ppcm)); fc = hex2rgb(cg(flap, i, j, ch))
            for n in (3, 2, 1):                          # the stack of leaves waiting behind, seen as thin edges at the bottom
                dy = int(round(n*height*.0105*ppcm)); e = ink(lm, np.clip(fc*(.55+.35*(n % 2))+.02, 0, 1)); over(out, e[hh:], x, y+hh+dy)
            q = face(ch, i, j)
            sh = np.exp(-np.clip((yy-.5)*h/ppcm, 0, None)/(height*.035))*(yy >= .5)*.45; q[..., :3] *= 1-sh[..., None]        # the top leaf overhangs the bottom one
            q[hh-slot//2:hh-slot//2+slot, :, :3] = .012; a0 = hh-slot//2+slot; q[a0:a0+max(1, slot//2), :, :3] = np.clip(q[a0:a0+max(1, slot//2), :, :3]+.13, 0, 1)
            f = (flip or {}).get((i, j))
            if f:
                old = face(f[0], i, j); p = f[1]; an = p*math.pi
                if p < .5: src = old[:hh]; low = old[hh:]; q[hh+slot:, :, :3] = low[slot:, :, :3]*.80; q[:hh, :, :3] *= .45+.4*p
                else: src = q[hh:].copy(); q[hh+slot:, :, :3] = old[hh+slot:, :, :3]*(.35+.35*(1-p))
                over(out, q, x, y); k = abs(math.cos(an)); fh = max(2, int(hh*k)); ov = int(round(w*.055*math.sin(an))); s = cv2.resize(np.dstack([src[..., :3]*src[..., 3:], src[..., 3:]]), (w, fh), interpolation=cv2.INTER_AREA)
                P0 = np.float32([[0, 0], [w, 0], [w, fh], [0, fh]]); far = [[0, 0], [w+2*ov, 0], [w+ov, fh], [ov, fh]] if p < .5 else [[ov, 0], [w+ov, 0], [w+2*ov, fh], [0, fh]]
                s = cv2.warpPerspective(s, cv2.getPerspectiveTransform(P0, np.float32(far)), (w+2*ov, fh), flags=cv2.INTER_LINEAR); s[..., :3] = np.where(s[..., 3:] > 1e-4, s[..., :3]/np.maximum(s[..., 3:], 1e-4), 0)
                s[..., :3] = np.clip(s[..., :3]*(.62+.38*k if p < .5 else 1.0+.35*(1-k)), 0, 1); e = max(1, slot//2)
                if p < .5: s[:e, :, :3] = np.clip(s[:e, :, :3]+.35, 0, 1); over(out, s, x-ov, y+hh-fh)
                else:
                    d = blur(np.pad(s[..., 3], int(.3*ppcm)), .07*height*ppcm*.5); over(out, ink(d, '#000000', .55), x-ov-int(.3*ppcm), y+hh+int(.05*height*ppcm)-int(.3*ppcm)); s[-e:, :, :3] = np.clip(s[-e:, :, :3]+.35, 0, 1); over(out, s, x-ov, y+hh)
            else: over(out, q, x, y)
            ax = ink(axle, '#6d7178'); ax[..., :3] *= (1.35-1.1*np.clip((yy-.5+nh/B)/(2*nh/B), 0, 1))[..., None]; ax[..., :3] = np.clip(ax[..., :3], 0, 1); over(out, ax, x, y)
    return out
