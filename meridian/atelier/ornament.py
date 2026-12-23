"""ornament: gothic and decorative drawing as clean vector geometry.

Units are centimetres, y points DOWN (like the canvas), origin is the centre of the ornament unless said otherwise.
Everything returns an `Art`: an ordered stack of vector items, each with a ROLE name ('bar', 'glass', 'fill', 'ink' ...).
    art.render(ppcm, {'fill': '#eee', 'ink': '#111'})   flat colour image
    art.mask('ink', ppcm)                               what is visible of a role (a print separation)
    art.d('ink')                                        SVG path string        art.geom('fill')  shapely geometry
    relief(art, ppcm, 'silver')                         the same drawing cast, carved or forged
Light always comes from the top left, also after you rotate, flip or bend a drawing.
"""
import math
import numpy as np, cv2, shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box as _box
from shapely.ops import unary_union
from shapely import STRtree
from numba import njit
from . import core
from .core import hex2rgb, ramp, blur, noise, over, smoothstep

PI = math.pi
def _soft(a, s):
    """wide blur done small, for speed"""
    if s < 9: return blur(a, s)
    f = int(s/4); h, w = a.shape; b = cv2.resize(a, (max(1, w//f), max(1, h//f)), interpolation=cv2.INTER_AREA); return cv2.resize(blur(b, s/f), (w, h), interpolation=cv2.INTER_LINEAR)
LIGHT = np.array([-.52, -.62, .59])            # top left, in front of the sheet

# ============================================================ small curve kit
def _noise(W, H, s, seed, o):
    """core.noise, evaluated small when its finest grain is many pixels wide (same pattern, a fraction of the time and memory)"""
    f = int(s/2**(o-1)/3)
    if f < 2: return noise(W, H, s, seed, o).astype(np.float32)
    return cv2.resize(noise(math.ceil(W/f), math.ceil(H/f), s/f, seed, o).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
def _ramp(t, stops):
    T = ramp(np.linspace(0, 1, 2048), stops); return T[np.clip(t*2047+.5, 0, 2047).astype(np.uint16)]
def _res(P, step=None, n=None):
    """resample a polyline evenly"""
    P = np.asarray(P, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    n = n or max(3, int(math.ceil(s[-1]/step))+1); t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])], 1)
def _len(P): return float(np.hypot(*np.diff(P, axis=0).T).sum())
def _tan(P):
    d = np.gradient(P, axis=0); return d/np.maximum(np.hypot(d[:, 0], d[:, 1])[:, None], 1e-12)
def _nor(P): t = _tan(P); return np.stack([-t[:, 1], t[:, 0]], 1)      # left-hand normal in y-down = to the right of travel
def _arc(cx, cy, r, a0, a1, n=None):
    n = n or max(8, int(abs(a1-a0)*r/.02), int(abs(a1-a0)*24)); n = min(n, 1500)
    a = np.linspace(a0, a1, n); return np.stack([cx+r*np.cos(a), cy+r*np.sin(a)], 1)
def circle(r, cx=0, cy=0): return Polygon(_arc(cx, cy, r, 0, 2*PI)[:-1])
def _head(L, th, n=160):
    """integrate a heading function th(u), u 0..1, to a curve of length L starting at 0,0"""
    u = np.linspace(0, 1, n); a = th(u); d = np.stack([np.cos(a), np.sin(a)], 1)
    return np.r_[[[0, 0]], np.cumsum((d[1:]+d[:-1])/2, 0)]*L/(n-1)
def spline(points, step=.03, closed=False):
    """smooth curve through a few hand-placed points (centripetal-looking cubic)"""
    from scipy.interpolate import CubicSpline
    P = np.asarray(points, float)
    if closed: P = np.r_[P, P[:1]]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T)**.6)]
    c = CubicSpline(s, P, bc_type='periodic' if closed else 'natural'); return _res(c(np.linspace(0, s[-1], 60*len(P))), step)
def _rot(P, a): c, s = math.cos(a), math.sin(a); return P@np.array([[c, s], [-s, c]])
def _rings(g):
    if isinstance(g, np.ndarray): return [g]
    if isinstance(g, (list, tuple)): return [r for x in g for r in _rings(x)]
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [np.asarray(g.exterior.coords)[:-1]]+[np.asarray(i.coords)[:-1] for i in g.interiors]
    if hasattr(g, 'geoms'): return [r for x in g.geoms for r in _rings(x)]
    return []
def _polys(g, amin=1e-5):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g] if g.area > amin else []
    return [p for x in getattr(g, 'geoms', []) for p in _polys(x, amin)]
def _ribbon(C, hw):
    """outline ring of a band of half-width hw(t) round a centre line"""
    N = _nor(C); hw = np.broadcast_to(hw, len(C))[:, None]; return np.r_[C+N*hw, (C-N*hw)[::-1]]
def _solid(ring):
    """valid shapely polygon from a possibly self-touching ring (non-zero sense)"""
    p = Polygon(ring)
    if p.is_valid: return p
    n = len(ring)//2; a, b = ring[:n], ring[::-1][:n]
    q = [Polygon([a[i], a[i+1], b[i+1], b[i]]) for i in range(n-1)]
    return unary_union([x if x.is_valid else x.convex_hull for x in q]).buffer(1e-4)
def _d(rings):
    out = []
    for r in rings:
        f = ' '.join(['%.4f %.4f']*len(r)) % tuple(np.asarray(r, float).ravel()); out.append('M'+f+'Z')
    return ''.join(out)

def _svg(body, b, w, h):      # explicit width/height: resvg rounds the size of a small viewBox up to whole units otherwise
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{int(w)}" height="{int(h)}" viewBox="{b[0]:.5f} {b[1]:.5f} {b[2]-b[0]:.5f} {b[3]-b[1]:.5f}" preserveAspectRatio="none">{body}</svg>'
def path_mask(d, w, h, vb, rule='nonzero'):
    return core.svg(_svg(f'<path d="{d}" fill="#000" fill-rule="{rule}"/>', (vb[0], vb[1], vb[0]+vb[2], vb[1]+vb[3]), w, h), w, h)[..., 3]

def _fastmask(rings, w, h, x0, y0, k, rule):
    """small pieces: OpenCV's sub-pixel polygon fill is 20x faster than an SVG round trip"""
    if w*h > 9e5 or (rule == 'nonzero' and (len(rings) > 1 or not Polygon(rings[0]).is_valid)): return path_mask(_d(rings), w, h, (x0, y0, w/k, h/k), rule)
    m = np.zeros((h, w), np.uint8); cv2.fillPoly(m, [np.round(((r-[x0, y0])*k-.5)*256).astype(np.int32) for r in rings], 255, cv2.LINE_AA, 8); return m.astype(np.float32)/255

# ============================================================ Art
class Item:
    __slots__ = ('role', 'rings', 'rule', 'z', 'prof', 'bev', 'amp', 'tag')
    def __init__(s, role, rings, rule='evenodd', z=0., prof='round', bev=None, amp=None, tag=None):
        s.role, s.rings, s.rule, s.z, s.prof, s.bev, s.amp, s.tag = role, rings, rule, z, prof, bev, amp, tag
    def copy(s, rings): return Item(s.role, rings, s.rule, s.z, s.prof, s.bev, s.amp, s.tag)

class Art:
    """ordered stack of vector items (see module docstring). Useful fields: items, panes, info (anchor points, text paths)"""
    def __init__(s, items=None, box=None, info=None): s.items = items or []; s._box = box; s.panes = []; s.info = info or {}; s.strokes = None
    def add(s, role, g, **k): s.items.append(Item(role, _rings(g), **k)); return s
    @property
    def box(s):
        """(x0,y0,x1,y1) in cm: the area that mask/render cover"""
        if s._box: return s._box
        m = np.array([(r.min(0), r.max(0)) for i in s.items for r in i.rings if len(r)])
        a, b = m[:, 0].min(0)-.05, m[:, 1].max(0)+.05; return (a[0], a[1], b[0], b[1])
    def crop(s, x0, y0, x1, y1): s._box = (x0, y0, x1, y1); return s
    def pad(s, p): x0, y0, x1, y1 = s.box; s._box = (x0-p, y0-p, x1+p, y1+p); return s
    @property
    def size(s): x0, y0, x1, y1 = s.box; return (x1-x0, y1-y0)
    def px(s, ppcm): w, h = s.size; return int(round(w*ppcm)), int(round(h*ppcm))
    def map(s, f):
        """new Art with every point sent through f(Nx2)->Nx2"""
        a = Art([i.copy([f(r) for r in i.rings]) for i in s.items], None, dict(s.info))
        a.panes = [dict(p, geom=shapely.transform(p['geom'], f)) for p in s.panes]; return a
    def move(s, dx, dy): return s.map(lambda P: P+[dx, dy])
    def rot(s, deg): return s.map(lambda P: _rot(P, math.radians(deg)))
    def scale(s, k, ky=None): return s.map(lambda P: P*[k, ky or k])
    def flip(s, x=True, y=False): return s.map(lambda P: P*[-1 if x else 1, -1 if y else 1])
    def __add__(s, o): a = Art(s.items+o.items, None, {**s.info, **o.info}); a.panes = s.panes+o.panes; return a
    def roles(s): return list(dict.fromkeys(i.role for i in s.items))
    def pick(s, *roles): return Art([i for i in s.items if i.role in roles], s.box, s.info)
    def rename(s, **m):
        for i in s.items: i.role = m.get(i.role, i.role)
        return s
    def d(s, role=None): return _d([r for i in s.items if role in (None, i.role) for r in i.rings])
    def geom(s, role=None):
        g = []
        for i in s.items:
            if role in (None, i.role):
                if i.rule == 'evenodd':
                    p = Polygon()
                    for r in i.rings:
                        if len(r) > 2: p = p.symmetric_difference(shapely.make_valid(Polygon(r)))
                    g.append(p)
                else: g += [_solid(r) for r in i.rings if len(r) > 3]
        return unary_union(g)
    def svg(s, colors, box=None, width=None, height=None):
        """complete SVG document; colors {role: hex or None}; roles not named are skipped"""
        x0, y0, x1, y1 = box or s.box; out = []; k = 0
        while k < len(s.items):
            i = s.items[k]; r = list(i.rings); k += 1
            while i.rule == 'nonzero' and k < len(s.items) and s.items[k].role == i.role and s.items[k].rule == i.rule: r += s.items[k].rings; k += 1
            c = colors.get((i.role, i.tag), colors.get(i.role))
            if c is None: continue
            c = c if isinstance(c, str) else core.rgb2hex(c); out.append(f'<path d="{_d(r)}" fill="{c}" fill-rule="{i.rule}"/>')
        w = width or round((x1-x0)*100); h = round(w*(y1-y0)/(x1-x0)) if height is None else height
        return _svg(''.join(out), (x0, y0, x1, y1), w, h)
    def _wh(s, ppcm, box): x0, y0, x1, y1 = box or s.box; return max(1, int(round((x1-x0)*ppcm))), max(1, int(round((y1-y0)*ppcm)))
    def render(s, ppcm, colors, box=None):
        """flat colours. A role called 'void' (if present) cuts through everything below it to the garment"""
        if 'void' in s.roles():
            w, h = s._wh(ppcm, box); rs = [r for r in s.roles() if colors.get(r)]; out = np.zeros((h, w, 4), np.float32)
            for k in range(0, len(rs), 3):
                g = rs[k:k+3]; ch = ('#ff0000', '#00ff00', '#0000ff'); cm = {r: '#000000' for r in s.roles()}; cm.update(zip(g, ch)); im = core.svg(s.svg(cm, box, w, h), w, h)
                for q, r in enumerate(g): m = im[..., q]*im[..., 3]; out[..., :3] += m[..., None]*hex2rgb(colors[r]); out[..., 3] += m
            a = out[..., 3:4]; out[..., :3] = np.where(a > 1e-4, out[..., :3]/np.maximum(a, 1e-4), 0); return np.clip(out, 0, 1)
        w, h = s._wh(ppcm, box); return core.svg(s.svg(colors, box, w, h), w, h)
    def mask(s, roles, ppcm, box=None, hidden=True):
        """visible part of one role or several (later items knock it out). hidden=False ignores overlaps: the whole silhouette"""
        roles = [roles] if isinstance(roles, str) else list(roles or s.roles())
        if not hidden: return s.render(ppcm, {r: '#fff' for r in roles}, box)[..., 3]
        im = s.render(ppcm, {r: '#ffffff' if r in roles else '#000000' for r in s.roles()}, box); return im[..., 0]*im[..., 3]
    def silhouette(s, ppcm, box=None): return s.render(ppcm, {r: '#fff' for r in s.roles()}, box)[..., 3]

# ============================================================ relief: carve / cast / forge any Art
_PROF = {'round': lambda t: np.sqrt(np.clip(1-(1-t)**2, 0, 1)), 'bevel': lambda t: t, 'soft': lambda t: t*t*(3-2*t),
         'cove': lambda t: 1-np.sqrt(np.clip(1-t*t, 0, 1)), 'flat': lambda t: np.clip(t*4, 0, 1)}
def _dist_h(i, m, ppcm):
    bw = np.zeros((m.shape[0]+2, m.shape[1]+2), np.uint8); bw[1:-1, 1:-1] = m >= .5
    d = cv2.distanceTransform(bw, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)[1:-1, 1:-1]; d = np.where(bw[1:-1, 1:-1] > 0, np.maximum(d-.5, 0), 0)/ppcm; bev = i.bev or max(float(d.max()), 1e-3)
    if isinstance(i.prof, str): return _PROF[i.prof](np.clip(d/bev, 0, 1))*(bev if i.amp is None else i.amp)
    q = np.asarray(i.prof, float); return np.interp(d, q[:, 0], q[:, 1])
@njit(cache=True)
def _strip_h(ring, x0, y0, k, w, h):
    """rounded height of a band given as ring = left edge + reversed right edge: half width x sqrt(1-v^2), exact and jag free"""
    n = len(ring)//2; out = np.zeros((h, w), np.float32)
    for i in range(n-1):
        a = ring[i]; b = ring[i+1]; c = ring[2*n-1-i]; d = ring[2*n-2-i]
        h0 = .5*math.hypot(a[0]-c[0], a[1]-c[1]); h1 = .5*math.hypot(b[0]-d[0], b[1]-d[1])
        for q in range(2):
            if q == 0: X = (a[0], c[0], b[0]); Y = (a[1], c[1], b[1]); V = (-1., 1., -1.); G = (h0, h0, h1)
            else: X = (c[0], d[0], b[0]); Y = (c[1], d[1], b[1]); V = (1., 1., -1.); G = (h0, h1, h1)
            px = ((X[0]-x0)*k-.5, (X[1]-x0)*k-.5, (X[2]-x0)*k-.5); py = ((Y[0]-y0)*k-.5, (Y[1]-y0)*k-.5, (Y[2]-y0)*k-.5)
            D = (px[1]-px[0])*(py[2]-py[0])-(px[2]-px[0])*(py[1]-py[0])
            if abs(D) < 1e-9: continue
            for y in range(max(0, int(min(py))), min(h, int(max(py))+2)):
                for x in range(max(0, int(min(px))), min(w, int(max(px))+2)):
                    l1 = ((x-px[0])*(py[2]-py[0])-(px[2]-px[0])*(y-py[0]))/D; l2 = ((px[1]-px[0])*(y-py[0])-(x-px[0])*(py[1]-py[0]))/D; l0 = 1-l1-l2
                    if l0 < -.02 or l1 < -.02 or l2 < -.02: continue
                    v = l0*V[0]+l1*V[1]+l2*V[2]; r = (l0*G[0]+l1*G[1]+l2*G[2])*math.sqrt(max(0., 1-v*v))
                    if r > out[y, x]: out[y, x] = r
    return out
def height(art, ppcm, box=None, groups=None):
    """height field in cm (0 = ground) and silhouette. Each item uses its z, profile, bevel width and amplitude; later items lie on top."""
    b = box or art.box; W, H = art._wh(ppcm, b); Z = np.zeros((H, W), np.float32); A = np.zeros((H, W), np.float32); G = [np.zeros((H, W), np.float32) for _ in range(max(groups.values())+1)] if groups else None
    for i in art.items:
        if not i.rings: continue
        lo = np.min([r.min(0) for r in i.rings], 0); hi = np.max([r.max(0) for r in i.rings], 0)
        x0 = max(0, int((lo[0]-b[0])*ppcm)-2); y0 = max(0, int((lo[1]-b[1])*ppcm)-2)
        x1 = min(W, int((hi[0]-b[0])*ppcm)+3); y1 = min(H, int((hi[1]-b[1])*ppcm)+3)
        if x1-x0 < 2 or y1-y0 < 2: continue
        m = _fastmask(i.rings, x1-x0, y1-y0, b[0]+x0/ppcm, b[1]+y0/ppcm, ppcm, i.rule)
        s = np.s_[y0:y1, x0:x1]
        if i.prof == 'strip': h = _strip_h(np.ascontiguousarray(i.rings[0], dtype=np.float64), b[0]+x0/ppcm, b[1]+y0/ppcm, ppcm, x1-x0, y1-y0)*i.amp
        else: h = _dist_h(i, m, ppcm)
        Z[s] = Z[s]*(1-m)+m*(i.z+h).astype(np.float32); A[s] = np.maximum(A[s], m)
        if G:
            for q, g in enumerate(G): g[s] = g[s]*(1-m)+(m if q == groups[i.role] else 0)
    return (Z, A, G) if groups else (Z, A)
@njit(cache=True)
def _cast(Z, slope):
    """height-field shadow for light from the top left: returns how far each pixel is below the shadow plane"""
    H, W = Z.shape; S = Z.copy(); D = np.zeros_like(Z)
    for y in range(1, H):
        for x in range(1, W):
            v = S[y-1, x-1]-slope
            if v > Z[y, x]: S[y, x] = v; D[y, x] = v-Z[y, x]
    return D
MATERIALS = {  # stops dark->light, gloss, metal, texture depth cm, texture size cm
 'stone':  dict(stops=['#1b1714', '#5d5044', '#a89a86', '#e2d8c5', '#fbf5e8'], gloss=.06, metal=0, tex=.010, size=.10, k=.8),
 'slate':  dict(stops=['#07080a', '#1d2126', '#454c54', '#8b949c', '#dfe6ea'], gloss=.18, metal=0, tex=.007, size=.12, k=.85),
 'iron':   dict(stops=['#050506', '#121315', '#2b2d31', '#6d7178', '#e6ebf0'], gloss=.75, metal=.25, tex=.006, size=.16, k=.9),
 'silver': dict(stops=['#060607', '#26282b', '#7d8287', '#d3d7da', '#ffffff'], gloss=1., metal=1., tex=.0012, size=.12, k=1.),
 'gilt':   dict(stops=['#1a0c02', '#5b3206', '#b57a1c', '#f0c763', '#fffbe0'], gloss=1., metal=1., tex=.0015, size=.14, k=1.),
 'bronze': dict(stops=['#0a0604', '#33200f', '#7a5228', '#c79a5c', '#ffedc8'], gloss=.7, metal=.8, tex=.003, size=.14, k=.95)}
def relief(art, ppcm, material='stone', box=None, cut=None, depth=.02, shadow=1.0, seed=0, stops=None):
    """photographic carving of a drawing. material: stone slate iron silver gilt bronze, or a dict {role: material, '*': default} for mixed work
    (gilded leaves on an iron gate). stops=[5 hex, dark to light] recolours it. cut = role (e.g. 'ink') engraved as grooves `depth` cm deep."""
    b = box or art.box; src = art
    if ppcm < 70:                                                    # previews are drawn at twice the size so they match the print
        return core.resize(relief(art, ppcm*2, material, b, cut, depth, shadow, seed, stops), *art._wh(ppcm, b))
    if cut: src = Art([i for i in art.items if i.role != cut], b)
    mats = {}
    for r in src.roles(): mats.setdefault(material if isinstance(material, str) else material.get(r, material.get('*', 'stone')), []).append(r)
    if len(mats) > 1: Z, A, G = height(src, ppcm, b, {r: k for k, rs in enumerate(mats.values()) for r in rs})
    else: Z, A = height(src, ppcm, b)
    H, W = Z.shape
    if cut: Z = Z-depth*blur(art.pick(cut).mask(cut, ppcm, b), .006*ppcm)
    ns = lambda s, k, o=3: _noise(W, H, max(2., s*ppcm), seed+k, o)
    ao = np.ones_like(Z)
    for s, k in ((.05, 5.), (.16, 2.6), (.5, 1.1)): ao *= np.clip(1-k*np.maximum(_soft(Z, s*ppcm)-Z, 0), .12, 1)
    D = np.zeros_like(Z)
    for sl in (.55, .75, 1.0): D += np.clip(_cast(Z, sl*1.414/ppcm)*22, 0, 1)/3
    lit = (1-.78*shadow*blur(D, .015*ppcm)).astype(np.float32); Zb = blur(Z, .011*ppcm); out = np.zeros((H, W, 4), np.float32); del D
    for k, mat in enumerate(mats):
        M = MATERIALS[mat]; t = M['tex']; stone = mat in ('stone', 'slate')
        if stone: n = ns(M['size'], 1, 4); p = ns(M['size']*2.2, 2, 3); tex = t*(n-.5)*1.6-t*2.2*smoothstep(.68, .8, p)*n; del n, p
        else: tex = t*(ns(M['size']*2.5, 1, 2)-.5)*2+t*.25*(ns(.03, 2, 1)-.5)
        gy, gx = np.gradient(Zb+tex*(A > .5)); gx *= ppcm; gy *= ppcm; nz = 1/np.sqrt(1+gx*gx+gy*gy); nx, ny = -gx*nz, -gy*nz; del gx, gy, tex
        lam = np.clip(nx*LIGHT[0]+ny*LIGHT[1]+nz*LIGHT[2], 0, 1); hx = 2*nz*nx; hy = 2*nz*ny                    # hx,hy = reflected viewer ray
        spec = np.clip(hx*LIGHT[0]+hy*LIGHT[1]+(2*nz*nz-1)*LIGHT[2], 0, 1)
        if M['metal']:
            e = -(hx*.55+hy*.83)                                    # a photographer's tent: soft box up-left, dark horizon, a little floor bounce
            env = .15+.80*smoothstep(-.42, .56, e)-.20*np.exp(-((e+.33)/.12)**2)+.30*np.exp(-((e+.74)/.17)**2)
            env *= .9+.2*ns(1.2, 5, 2); body = (1-M['metal'])*(.12+.8*lam)+M['metal']*env
        else: body = .10+.86*lam+.10*np.clip(-ny*.4+nz*.6, 0, 1)
        tone = body*(.35+.65*lit)*(ao**(1.25 if M['metal'] else .9))*M['k']+M['gloss']*(.75*spec**38+.22*spec**7)*lit*ao
        if stone: tone = tone*(.86+.26*ns(1.4, 7, 4))+.02*(core.grain(W, H, seed)-.5)
        c = _ramp(tone, stops or M['stops']); del tone, body, spec, lam, hx, hy, nx, ny, nz
        if len(mats) == 1: out[..., :3] = c
        else: m = G[k][..., None]; out[..., :3] += c*m; out[..., 3] += m[..., 0]
    if len(mats) > 1: out[..., :3] /= np.maximum(out[..., 3:4], 1e-4)
    out[..., 3] = A; return np.clip(out, 0, 1)

# ============================================================ gothic tracery
def _foliate(P, breaks, depth, closed=False):
    """push an opening's edge inward in foils: true cusps at `breaks` (arclength fractions), edge untouched at mid-foil.
    P runs with the opening on its RIGHT in y-down travel (clockwise on screen). None at an end = that foil dies into the jamb."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; s /= s[-1]; f = np.zeros(len(P))
    b = sorted(breaks); segs = [(b[i], b[i+1], 0) for i in range(len(b)-1)]
    e = min(b[1]-b[0] if len(b) > 1 else .3, 1.0)*1.0
    segs = [(b[0]-e, b[0], 1)]+segs+[(b[-1], b[-1]+e, 2)]
    for a, c, end in segs:
        m = (s >= a) & (s <= c); u = 2*(s[m]-a)/(c-a)-1; v = 1-np.sqrt(np.clip(1-u*u, 0, 1))
        if end == 1: v = np.where(u < 0, 0, v)
        if end == 2: v = np.where(u > 0, 0, v)
        f[m] = np.maximum(f[m], v)
    return P+_nor(P)*(depth*f)[:, None]
def _dense(P, s_breaks, step):
    """resample with extra points crowded at cusps so that they stay needle sharp"""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; L = s[-1]; t = [np.linspace(0, L, max(60, int(L/step)))]
    for b in s_breaks: t.append(b*L+np.concatenate([-np.geomspace(1e-5, .1, 40), [0], np.geomspace(1e-5, .1, 40)])*L)
    t = np.unique(np.clip(np.concatenate(t), 0, L)); return np.stack([np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])], 1)
def rise(w, acute=1.0):
    """height of a pointed arch above its springing. acute: .5 round, .8 drop arch, 1 equilateral, 1.4 lancet, 2 needle"""
    return math.sqrt(max(0, acute*w*w-w*w/4))
def _archpath(w, acute, n=90):
    """left springing -> apex -> right springing, springing on y=0"""
    R = acute*w; a = math.acos(np.clip((R-w/2)/R, -1, 1)); l = _arc(R-w/2, 0, R, PI, PI+a, n); return np.r_[l, (l*[-1, 1])[::-1][1:]]
def lancet(w, jamb=0, acute=1.0):
    """closed pointed-arch polygon: width w, straight sides of length jamb below the springing line (y=0), apex up"""
    P = _archpath(w, acute); return Polygon(np.r_[P, [[w/2, jamb], [-w/2, jamb]]] if jamb else P)
def foil(n=4, r=1.0, open=.5, rot=0, cx=0, cy=0, pointed=0.):
    """trefoil (3), quatrefoil (4), cinquefoil (5)... inscribed in radius r, with true cusps. open 0..1: 0 = shallow petals, 1 = deep horseshoe
    foils. pointed 0..1 turns round foils into barbed/ogee points."""
    s = math.sin(PI/n); k = s/(1+s); rf = r*(k*(1.27-.22*open)); rf = min(rf, .62*r); d = r-rf
    ds = [_arc(d*math.cos(rot+i*2*PI/n-PI/2), d*math.sin(rot+i*2*PI/n-PI/2), rf, 0, 2*PI, 240)[:-1] for i in range(n)]
    if pointed:
        for i in range(n):
            a = rot+i*2*PI/n-PI/2; c = np.array([d*math.cos(a), d*math.sin(a)]); v = ds[i]-c; q = np.arctan2(v[:, 1], v[:, 0])-a
            q = np.abs((q+PI) % (2*PI)-PI); ds[i] = c+v*(1+pointed*.55*np.exp(-(q/.34)))[:, None]
    g = unary_union([Polygon(x) for x in ds]+[circle(d*math.cos(PI/n)*.98)]); return shapely.affinity.translate(g, cx, cy)
def _foiled(P, cusps, depth, step=.02):
    P = _dense(P, cusps, step); return _foliate(P, cusps, depth)
def _lancet_open(w, jamb, acute, b, foils, depth):
    """glass opening of a light whose centre lines are w apart, bar width b. foils 1 plain, 3 trefoil head, 5 cinquefoil head"""
    R = acute*w-b/2; c = acute*w-w/2; a = math.acos(np.clip(c/R, -1, 1)); l = _arc(c, 0, R, PI, PI+a, 120); P = np.r_[l, (l*[-1, 1])[::-1][1:]]
    wi = w-b
    if foils > 1:
        ext = min(jamb*.8, wi*.55); P = np.r_[[[-wi/2, ext]], P, [[wi/2, ext]]]; L = _len(P); h = _len(l)
        cu = [ext+h*.50] if foils == 3 else [ext+h*.16, ext+h*.62]
        cu = [c/L for c in cu]; cu = sorted(cu+[1-c for c in cu]); P = _foiled(P, cu, depth*wi)
    if jamb: P = np.r_[P, [[wi/2, jamb-b/2], [-wi/2, jamb-b/2]]]
    return shapely.make_valid(Polygon(P)).buffer(0)
def _cusp_poly(g, start, cusps, depth):
    """foliate a closed opening; start = function(xy)->index of the point where arclength 0 sits"""
    E = np.asarray(shapely.geometry.polygon.orient(g, 1).exterior.coords)[:-1]; E = np.roll(E, -int(start(E)), 0); E = np.r_[E, E[:1]]
    q = shapely.make_valid(Polygon(_foliate(_dense(E, cusps, .02), cusps, depth))).buffer(0); return max(_polys(q.intersection(g)), key=lambda z: z.area)
def _band(g, b, j=2):
    if j == 1: return g.exterior.buffer(b/2)
    return g.buffer(b/2, join_style=2, mitre_limit=12).difference(g.buffer(-b/2, join_style=2, mitre_limit=12))
def _tidy(g, r): return g.buffer(-r, join_style=2, mitre_limit=8).buffer(r, join_style=2, mitre_limit=8)

ROLL = lambda b: [(0, 0), (b*.10, b*.20), (b*.17, b*.20), (b*.30, b*.40), (b*.42, b*.50), (b*.5, b*.53)]    # moulded section of a stone bar
class _Net:
    """collects centre-line cells -> bars, cusps, panes"""
    def __init__(s): s.cells = []; s.bands = []
    def cell(s, kind, poly, b, opening=None, order=1, tier=0, idx=0, ax=None, band=True, join=2):
        s.cells.append(dict(kind=kind, poly=poly, b=b, opening=opening, order=order, tier=tier, i=idx, axis=ax))
        if band: s.bands.append((order, _band(poly, b, join)))
    def art(s, outer, outer_b, min_eye=.06):
        bars = [unary_union([g for o, g in s.bands if o == k]) for k in sorted({o for o, _ in s.bands})]
        rim = _band(outer, outer_b); allb = unary_union(bars+[rim]); hole = outer.difference(allb); a = Art(); n = 0; cus = []
        used = []; pan = []
        for c in s.cells:
            if c['opening'] is not None:
                o = max(_polys(c['opening'].intersection(hole.buffer(1e-3))) or [Polygon()], key=lambda q: q.area)
                if o.is_empty: continue
                o = max(_polys(o.buffer(.025).buffer(-.025).intersection(hole)), key=lambda q: q.area)      # blunt the last hair of each cusp so it prints
                pan.append(dict(kind=c['kind'], tier=c['tier'], i=c['i'], axis=c['axis'], geom=o))
            used.append(c['poly'] if c['kind'] != 'group' else Polygon())
        left = hole.difference(unary_union([u.buffer(-1e-3) for u in used if not u.is_empty])) if used else hole
        for p in _polys(_tidy(left, min_eye/2), min_eye**2):
            pan.append(dict(kind='eyelet', tier=-1, i=0, axis=None, geom=p))
        pane_u = unary_union([p['geom'] for p in pan]); solid = outer.buffer(outer_b/2, join_style=2, mitre_limit=12).difference(pane_u)
        for p in pan:
            q = p['geom'].representative_point(); p['id'] = n; p['xy'] = (q.x, q.y); a.add('glass', p['geom'], tag=n, prof='flat', bev=.05, amp=.0, z=-.3); n += 1
        mb = min(c['b'] for c in s.cells)
        a.add('cusp', solid, z=0, prof='soft', bev=mb*.30, amp=mb*.22)
        for k, g in sorted(zip(sorted({o for o, _ in s.bands}), bars), key=lambda t: -t[0]):
            b = max(c['b'] for c in s.cells if c['order'] == k); a.add('bar', g, z=mb*.10, prof=ROLL(b), tag=k)
        a.add('bar', rim, z=mb*.12, prof=ROLL(outer_b), tag=0); a.panes = pan; return a

def window(w=16, h=30, lights=2, acute=1.0, bar=.6, foils=5, head_foils=6, sub_acute=None, cusp=.23):
    """traceried window: a pointed arch divided into 1, 2, 4 or 8 lights with nested sub-arches and foiled circles.
    Origin: centre of the springing line. Roles: 'glass' (panes, tag=id), 'cusp' (thin inner order), 'bar' (moulded bars)."""
    N = _Net(); rs = rise(w, acute); jamb = h-rs; lv = int(round(math.log2(max(1, lights)))); sa = sub_acute or acute
    def go(cx, W, ac, k, b, first):
        body = shapely.affinity.translate(lancet(W, jamb, ac), cx); o = lv-k
        if k == 0:
            op = _lancet_open(W, jamb, ac, b, foils if W-b > 6*.12 else 3, cusp)
            N.cell('light', body, b, shapely.affinity.translate(op, cx), o, o, len([c for c in N.cells if c['kind'] == 'light']), ((cx, jamb), (cx, -rise(W, ac))), band=not first); return
        if not first: N.cell('group', body, b, None, o, o)
        b2 = b*.74; R = ac*W; q = sa*W/2
        r = (R*R-(W/2-R)**2)/(2*(R+q)); yc = -math.sqrt(max(0, (R-r)**2-(W/2-R)**2))
        for sg in (-1, 1): go(cx+sg*W/4, W/2, sa, k-1, b2, False)
        op = foil(head_foils if k > 1 or lv == 1 else 4, r-b2/2-b2*.18, .55, cx=cx, cy=yc)
        N.cell('oculus', circle(r, cx, yc), b2, op, o+1, o+1, 0)
    go(0, w, acute, lv, bar, True); A = N.art(lancet(w, jamb, acute), bar*1.25)
    A.info.update(apex=(0, -rs), sill=jamb, spring=0, width=w); return A

def _wedge(n, r0, r1, acute, inset=0.):
    """pointed petal between two rays 2pi/n apart, axis +x. returns C(centre of right arc), rho, rs, head path, gamma"""
    g = PI/n; k = acute*math.tan(g); c = np.array([math.cos(g)+k*math.sin(g), math.sin(g)-k*math.cos(g)])
    ap = c[0]+math.sqrt(max(0, k*k-c[1]**2)); rs = r1/ap; return c*rs, k*rs, rs, g
def _petal(n, r0, r1, acute, b=0., foils=1, depth=.22, base=0.):
    C, rho, rs, g = _wedge(n, r0, r1, acute); rr = rho-b/2; a1 = -math.asin(np.clip(C[1]/rr, -1, 1)); a0 = g+PI/2
    A = _arc(C[0], C[1], rr, a0, a1, 140); bk = r0+base/2; nin = np.array([math.sin(g), -math.cos(g)])*b/2
    lo = bk*np.array([math.cos(g), math.sin(g)])+nin; half = np.r_[[lo], A]            # +y side, base -> apex
    P = np.r_[half*[1, -1], half[::-1][1:]]                                             # travel: opening on the right
    if foils > 1:
        P2 = _res(half, .01); L = _len(P); ja = _len(np.r_[[lo], A[:1]]); h = _len(A)
        w = 2*rs*math.sin(g)-b; cu = [ja+h*.52] if foils == 3 else [ja+h*.22, ja+h*.66]; cu = [c/L for c in cu]; cu = sorted(cu+[1-c for c in cu])
        Q = _dense(P, cu, .02); Q = _foliate(Q, cu, depth*w)
        if Polygon(Q).buffer(0).area > Polygon(P).buffer(0).area*1.0: Q = _foliate(_dense(P, cu, .02), cu, -depth*w)
        P = Q
    bs = _arc(0, 0, bk, math.atan2(P[-1][1], P[-1][0]), math.atan2(P[0][1], P[0][0]), 30)[1:-1] if bk > .01 else np.zeros((0, 2))
    return shapely.make_valid(Polygon(np.r_[P, bs])).buffer(0)
def _solve(f, a, b, n=60):
    fa = f(a)
    for _ in range(n):
        m = (a+b)/2; fm = f(m)
        if (fm > 0) == (fa > 0): a = m
        else: b = m
    return (a+b)/2
def _turn(g, a): return shapely.affinity.rotate(g, a, origin=(0, 0), use_radians=True)

def rose(r=15, tiers=None, bar=.42, rim=.8, phase=0):
    """circular rose window built from the middle outwards. tiers = list of dicts, radii as fractions of r:
      dict(kind='eye', to=.18, foils=12)                          central foiled oculus
      dict(kind='petals', to=.6, n=12, acute=1.3, foils=3)        radiating lights with pointed heads; eyes=4 adds foiled circles between the heads
      dict(kind='split', to=.8, n=12, acute=1.2, foils=3, eye=5)  each petal holds two sub-lights and a foiled circle
      dict(kind='ring', to=.95, n=24, foils=4)                    ring of kissing foiled circles (n=None picks the snug number)
      dict(kind='swirl', to=.5, n=6, foils=1)                     turning mouchettes (yin-yang daggers)
    each tier also takes bar= (cm), phase= (fraction of one bay). n=12 is a clock face. Roles 'glass','cusp','bar'; art.panes lists every pane."""
    tiers = tiers or [dict(kind='eye', to=.17, foils=12), dict(kind='petals', to=.50, n=12, acute=1.25, foils=3, eyes=3),
                      dict(kind='split', to=.86, n=12, acute=1.15, foils=3, eye=5, phase=.5), dict(kind='ring', to=.975, n=48, foils=4)]
    N = _Net(); r0 = 0.
    for ti, t in enumerate(tiers):
        r1 = t['to']*r; b = t.get('bar', bar); k = t['kind']; n = t.get('n'); f = t.get('foils', 3); ph = -PI/2+phase+(t.get('phase', 0)*2*PI/n if n else 0)
        N.cell('group', circle(r1), b*1.15, None, 1, ti)
        if k == 'eye': N.cell('eye', circle(r1), b, foil(f, r1-b*.75, .5), 2, ti, 0, band=False)
        elif k in ('petals', 'split'):
            ac = t.get('acute', 1.2); C, rho, rs, g = _wedge(n, r0, r1, ac); pet = _petal(n, r0, r1, ac)
            if k == 'split':
                b2 = b*.72; d = t.get('drop', .80); ra = r0+(r1-r0)*d; C2, rho2, rs2, g2 = _wedge(2*n, r0, ra, ac); sub = _petal(2*n, r0, ra, ac)
                sop = _petal(2*n, r0, ra, ac, b2, f, base=b*1.2)
                C2r = _rot(C2, g2)                                   # upper arc of the +side sub light; the circle rests on its inner arc
                Cin = _rot(C2*[1, -1], g2)
                def gap(x):
                    q = rho-np.hypot(x-C[0], C[1]); return np.hypot(x-Cin[0], Cin[1])-rho2-q
                xs = np.linspace(rs, r1, 400); gg = [gap(x) for x in xs]; j = next((i for i in range(len(gg)-1) if gg[i] <= 0 < gg[i+1]), None)
                xc = _solve(gap, xs[j], xs[j+1]) if j is not None else None
            else: op = _petal(n, r0, r1, ac, b, f, base=b*1.2)
            ge = PI/n
            if t.get('eyes'):
                u = np.array([math.cos(ge), math.sin(ge)]); e = _solve(lambda x: np.hypot(*(u*x-C))-rho-(r1-x), rs, r1); re = r1-e
            for i in range(n):
                a = ph+i*2*PI/n; ax = lambda x0, x1, aa=a: ((x0*math.cos(aa), x0*math.sin(aa)), (x1*math.cos(aa), x1*math.sin(aa)))
                if k == 'petals': N.cell('petal', _turn(pet, a), b, _turn(op, a), 2, ti, i, ax(r0, r1))
                else:
                    N.cell('group', _turn(pet, a), b, None, 2, ti)
                    for q, sg in enumerate((-1, 1)): N.cell('petal', _turn(sub, a+sg*g2), b2, _turn(sop, a+sg*g2), 3, ti, 2*i+q, ax(r0, ra, a+sg*g2))
                    if xc:
                        rc = rho-np.hypot(xc-C[0], C[1]); p = (xc*math.cos(a), xc*math.sin(a))
                        N.cell('oculus', circle(rc, *p), b2, foil(t.get('eye', 5), rc-b2*.68, .5, rot=a+PI/2, cx=p[0], cy=p[1]), 3, ti, i)
                if t.get('eyes') and re > b*.9:
                    p = u*e; p = _rot(p, a); N.cell('eyelet', circle(re, *p), b*.72, foil(t['eyes'], re-b*.5, .5, rot=a+ge+PI/2, cx=p[0], cy=p[1]), 3, ti, i)
        elif k == 'ring':
            rc = (r1-r0)/2; rm = (r1+r0)/2; n = n or int(PI/math.asin(min(1, rc/rm)));
            for i in range(n):
                a = ph+i*2*PI/n; p = (rm*math.cos(a), rm*math.sin(a)); N.cell('roundel', circle(rc, *p), b*.72, foil(f, rc-b*.5, .5, rot=a+PI/2, cx=p[0], cy=p[1]), 3, ti, i)
        elif k == 'swirl':
            R = r1; half = _arc(R/2, 0, R/2, PI, 2*PI, 200)          # centre -> rim, bulging one way
            g = 2*PI/n; edge = _rot(half, g); cell = Polygon(np.r_[half, _arc(0, 0, R, 0, g, 60)[1:-1], edge[::-1]]).buffer(0)
            opn = cell.buffer(-b/2, join_style=2, mitre_limit=6)
            if r0 > 0: opn = opn.difference(circle(r0+b*.6)); cell = cell.difference(circle(r0))
            opn = max(_polys(opn), key=lambda q: q.area)
            if f > 1:                                                # cusp the head of the dagger
                L = opn.exterior.length; hw = math.sqrt(opn.area)*.42; st = lambda E: (np.argmax(np.hypot(*E.T))+len(E)//2) % len(E)
                opn = _cusp_poly(opn, st, [.5-hw/L, .5+hw/L], hw*.42)
            for i in range(n): N.cell('mouchette', _turn(cell, ph+i*g), b, _turn(opn, ph+i*g), 2, ti, i, join=1)
        r0 = r1
    A = N.art(circle(r), rim); A.info.update(r=r, r_in=r-rim/2); return A

def tracery_net(w, h, cell=4.0, bar=.35, foils=4, kind='ogee'):
    """all-over window net filling w x h. kind 'ogee' (reticulated, curvy), 'quatre' (foiled circles in a square grid)"""
    N = _Net(); full = _box(-w/2, -h/2, w/2, h/2); c = cell; nx = int(w/c/2)+2
    if kind == 'ogee':
        ch = c*1.45; q = lambda t: np.sin(t*PI-PI/2)*.5+.5; t = np.linspace(0, 1, 70)
        e = np.stack([c/2*q(t), -ch/2*(1-t)], 1); P = np.r_[e, (e*[1, -1])[::-1][1:], (e*[-1, -1])[1:], (e*[-1, 1])[::-1][1:-1]]
        base = Polygon(P).buffer(0); cs = [(i*c+(j % 2)*c/2, j*ch/2) for i in range(-nx*1, nx+1) for j in range(-int(h/ch)-2, int(h/ch)+3)]
        op0 = max(_polys(base.buffer(-bar/2, join_style=2)), key=lambda z: z.area)
        op = _cusp_poly(op0, lambda E: np.argmax(E[:, 1]), [.20, .355, .645, .80], c*.13)
    else: base = circle(c/2); op = foil(foils, c/2-bar*.7, .5); cs = [(i*c, j*c) for i in range(-nx, nx+1) for j in range(-int(h/c/2)-2, int(h/c/2)+3)]
    for k, (x, y) in enumerate(cs):
        if abs(x) < w/2+c and abs(y) < h/2+c*1.5: T = lambda g: shapely.affinity.translate(g, x, y); N.cell('net', T(base), bar, T(op), 2, 0, k, join=1 if kind == 'ogee' else 2)
    A = N.art(full, bar*1.4); A._box = (-w/2, -h/2, w/2, h/2); A.info['pitch'] = (c, {'ogee': c*1.45, 'quatre': c}[kind]); return A

# ============================================================ stained glass
def leaded(win, fillet=.34, came=.075, piece=1.5, seed=0):
    """cut every pane of a window/rose into glazier's pieces: a pearled border fillet, medallions on the axis, shaped field pieces, all held by lead.
    Returns a new Art: roles 'g:edge','g:field','g:ground','g:medal','g:core','g:head' (glass, tag = pane id), 'paint' (vitreous line painting), 'lead', then the stone."""
    r = np.random.default_rng(seed); a = Art(info=dict(win.info)); leads = []; paint = []
    for p in win.panes:
        g = p['geom']; b = g.bounds; inr = 0; ip = Point(p['xy'])
        ip = shapely.maximum_inscribed_circle(g, tolerance=.02); inr = ip.length; c0 = ip.coords[0]; A = lambda role, q: [a.add('g:'+role, x, tag=p['id'], prof='flat') for x in _polys(q, came**2)]
        if inr < fillet*1.5: A('core' if p['kind'] == 'eyelet' and p['axis'] is None else 'edge', g.buffer(came)); continue
        f = fillet if inr > fillet*3.2 else fillet*.72; parts = sorted(_polys(g.buffer(-f, join_style=2, mitre_limit=4), .02), key=lambda q: -q.area); inner = parts[0]; heads = parts[1:]; cut = [_band(q, came) for q in parts]
        ring = g.buffer(came).difference(unary_union(parts)); E = g.exterior; n = max(6, int(round(E.length/(piece*1.15)))); lines = []
        for i in range(n):
            q0 = E.interpolate((i+.5)/n, True); q1 = inner.exterior.interpolate(inner.exterior.project(q0))
            v = np.array([q1.x-q0.x, q1.y-q0.y]); lines.append(LineString([(q0.x-v[0]*.4, q0.y-v[1]*.4), (q0.x+v[0]*1.15, q0.y+v[1]*1.15)]).buffer(came/2))
        for q in heads: A('head', q.buffer(-came/2)); paint.append(_band(q.buffer(-came*1.6), came*.4)); leads.append(_band(q, came))
        cut += lines; A('edge', ring.difference(unary_union(cut)))
        mid = g.buffer(-f*.5)                                                               # pearls scratched out of black paint
        pearls = [Point(q.exterior.interpolate(i/m, True)).buffer(f*.255) for q in _polys(mid) for m in [max(6, int(q.exterior.length/(f*.66)))] for i in range(m)]
        paint.append(ring.buffer(-came*.5).difference(unary_union(pearls+lines)).buffer(0))
        field = inner; cut = []
        if p['axis'] and p['kind'] in ('petal', 'light'):
            q0, q1 = np.array(p['axis'][0]), np.array(p['axis'][1]); L = np.hypot(*(q1-q0)); u = (q1-q0)/L; v = np.array([-u[1], u[0]]); ts = np.linspace(0, 1, 120)
            wd = np.array([inner.exterior.distance(Point(q0+u*L*t)) if inner.contains(Point(q0+u*L*t)) else 0 for t in ts]); wm = float(np.median(wd[wd > 0])) if (wd > 0).any() else inr
            pos = []; t = (np.argmax(wd > 0)/119)*L+.1
            while t < L:                                                                    # stack kissing medallions that fill the width
                for t2 in np.arange(t, min(L, t+wm*2), .04):
                    w2 = np.interp(t2/L, ts, wd)*.94
                    if w2 > .45*wm and t2-w2 >= t: break
                else: break
                pos.append((t2, w2)); t = t2+w2+came*1.5
            med = unary_union([Point(q0+u*x).buffer(w) for x, w in pos]) if pos else Polygon(); cut.append(_band(med, came) if pos else med)
            cr = []
            for x, w in pos:
                c = q0+u*x; k = w*.52
                if w > .42: A('medal', Point(c).buffer(w-came/2).difference(shapely.affinity.translate(shapely.affinity.rotate(foil(4, w*.66, .6), math.degrees(math.atan2(u[1], u[0])), origin=(0, 0)).buffer(came/2), *c))); fo = shapely.affinity.translate(shapely.affinity.rotate(foil(4, w*.66, .6), math.degrees(math.atan2(u[1], u[0])), origin=(0, 0)), *c); A('core', fo.buffer(-came/2)); leads.append(_band(fo, came)); paint.append(_band(Point(c).buffer(w*.22), came*.55)); paint += [_band(Point(c).buffer(w*.88), came*.45)]
                else: A('medal', Point(c).buffer(w-came/2)); paint.append(_band(Point(c).buffer(w*.5), came*.45))
                cr.append(LineString([c-v*w*3, c+v*w*3]).buffer(came/2))
            cr.append(LineString([q0, q1]).buffer(came/2)); rest = field.difference(unary_union([med]+cut+cr)); A('field', rest)
            for z in _polys(rest, .05): paint.append(_band(z.buffer(-came*1.3), came*.4)) if z.buffer(-came*2).area > .02 else None
            leads.append(unary_union(cut+cr).intersection(inner))
        else:                                                                               # centred pane: a boss inside foils
            c = np.array(c0); m = 6; R = inr-f; fo = shapely.affinity.translate(foil(m, R*.80, .5), *c) if R > .8 else Point(c).buffer(R*.52); boss = Point(c).buffer(R*.30) if R > .8 else Polygon()
            sp = [LineString([c+R*.3*np.array([math.cos(t), math.sin(t)]), c+9*R*np.array([math.cos(t), math.sin(t)])]).buffer(came/2) for t in np.arange(m)*2*PI/m]
            A('field', field.difference(unary_union([fo.buffer(came/2)]+sp))); A('medal', fo.buffer(-came/2).difference(unary_union([boss.buffer(came/2)]+sp))); A('core', boss.buffer(-came/2) if R > .8 else Polygon())
            if R > .8: paint += [_band(Point(c).buffer(R*.20), came*.5), _band(fo.buffer(-came*1.6), came*.4)]
            leads.append(unary_union([_band(fo, came)]+sp+([_band(boss, came)] if R > .8 else [])).intersection(inner))
        leads += [_band(q, came) for q in _polys(inner)]+lines
    a.add('paint', unary_union([q for q in paint if q is not None and not q.is_empty])); a.add('lead', unary_union(leads).intersection(unary_union([q['geom'] for q in win.panes]).buffer(.02)), prof='round')
    st = [i for i in win.items if i.role != 'glass']; a.items += st; a.panes = win.panes; a._box = win.box; return a

def glass(lead_art, ppcm, colors, box=None, stone=('#0b0a0b', '#1d1b1e', '#3a363a', '#726a68', '#cfc3b2'), light=(.5, .42), glow=1., seed=0, stone_material='slate'):
    """photographic stained glass, lit from behind. colors maps 'edge','field','medal','core','head' to a hex or a list of hexes (cycled round the bays);
    a key may also be a pane kind or (kind, role), e.g. ('oculus','core'). light = where the sun sits behind the window (fractions)."""
    b = box or lead_art.box; W, H = lead_art._wh(ppcm, b); r = np.random.default_rng(seed); kinds = {p['id']: p for p in lead_art.panes}
    def pickc(role, tag, k):
        p = kinds.get(tag, {}); c = colors.get((p.get('kind'), role), colors.get(p.get('kind') if p.get('kind') in colors and role in ('field', 'edge') else role, colors.get(role, '#88aacc')))
        return c if isinstance(c, str) else c[(p.get('i', 0)+k) % len(c)]
    A1, A2 = [], []; sv = lambda body: _svg(body, b, W, H)
    for i in lead_art.items:
        if not i.role.startswith('g:'): continue
        d = _d(i.rings); c = hex2rgb(pickc(i.role[2:], i.tag, 0)); q = r.normal(size=3); c = np.clip(c*(1-.12*abs(q[0]))+.012*q[1]*np.array([1, .2, -1]), 0, 1)
        A1.append(f'<path d="{d}" fill="{core.rgb2hex(c)}" stroke="{core.rgb2hex(c)}" stroke-width=".05"/>'); v = r.random(3); A2.append(f'<path d="{d}" fill="{core.rgb2hex(v)}" stroke="{core.rgb2hex(v)}" stroke-width=".05"/>')
    G = core.svg(sv(''.join(A1)), W, H); cov = G[..., 3].copy(); C = G[..., :3]**2.2; del G; V = core.svg(sv(''.join(A2)), W, H)[..., :3].copy()
    ns = lambda s, k, o=3: _noise(W, H, max(2., s*ppcm), seed+k, o); row = np.arange(H, dtype=np.float32)[:, None]; col = np.arange(W, dtype=np.float32)[None]
    th = V[..., 2]*np.float32(PI); st = (col+V[..., 0]*W*.7)*np.cos(th)+(row+V[..., 1]*H*.7)*np.sin(th); st *= 7/ppcm; st += (ns(.9, 1, 3)-.5)*16; del th      # streaks run a different way in every piece
    st = np.sin(st, out=st)*.275+.275+ns(.22, 3, 2)*.45; lum = .68+.5*st; del st
    lum *= (.62+.8*np.exp(-(((col/W-light[0])/.62)**2+((row/H-light[1])/.62)**2))*glow).astype(np.float32); lum *= .88+.3*ns(3.2, 4, 2)
    br = max(1, round(.016*ppcm)); n = int(W*H/ppcm**2*1.6); px, py = r.integers(0, W, n), r.integers(0, H, n); bub = np.zeros((H, W), np.float32)                 # seeds: air caught in the glass
    for i in range(n): cv2.ellipse(bub, (int(px[i]), int(py[i])), (br+int(r.integers(0, br+1)), br), float(V[py[i], px[i], 2]*180), 0, 360, 1., -1, cv2.LINE_AA)
    del V; lead = lead_art.mask('lead', ppcm, b, hidden=False); stone_m = lead_art.pick('cusp', 'bar').silhouette(ppcm, b); dark = np.maximum(lead, stone_m)
    lum *= (1-.30*_soft(dark, .10*ppcm))*(1-.22*_soft(dark, .3*ppcm)); lum += .25*blur(bub, .006*ppcm)-.12*blur(np.roll(bub, br, 0), .01*ppcm); del bub
    lum *= 1-smoothstep(.55, .8, ns(1.6, 8, 4))*.22
    if 'paint' in lead_art.roles(): lum *= 1-.90*lead_art.mask('paint', ppcm, b, hidden=False)*(.86+.14*ns(.12, 9, 2))
    la = Art([i for i in lead_art.items if i.role == 'lead'], b); Z = blur(height(la, ppcm, b)[0], .008*ppcm); gy, gx = np.gradient(Z); s = np.clip(-(gx*LIGHT[0]+gy*LIGHT[1])*ppcm, 0, 1)*lead; del Z, gx, gy
    lc = (.012+.10*s+.018*ns(.05, 11, 2)).astype(np.float32); del s
    for y in range(0, H, 256):                                                               # Beer-Lambert: thicker, darker glass is also deeper in colour
        q = np.s_[y:y+256]; l = lum[q][..., None]; L = C[q]**(1+.55*np.clip(.95-l, -.4, .8))*l*1.62; C[q] = L+np.clip(l-.95, 0, 1)*.16*L.max(-1, keepdims=True)
    del lum; f = max(1, int(.03*ppcm)); sm = cv2.resize(C*(1-dark)[..., None], (max(1, W//f), max(1, H//f)), interpolation=cv2.INTER_AREA)
    bl = sum(np.stack([blur(sm[..., k], s*ppcm/f) for k in range(3)], -1) for s in (.12, .5))*.5; bloom = cv2.resize(bl.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR); del sm, bl
    out = np.zeros((H, W, 4), np.float32); edge = .30*np.exp(-np.clip(cv2.distanceTransform((stone_m > .5).astype(np.uint8), cv2.DIST_L2, 5)/ppcm/.13, 0, 9)).astype(np.float32); tint = np.array([.95, 1., 1.08], np.float32)
    for y in range(0, H, 256):
        q = np.s_[y:y+256]; m = lead[q][..., None]; B = bloom[q]; g = 1-np.exp(-1.18*C[q])   # film shoulder keeps saturated glass from clipping
        out[q][..., :3] = np.clip(g*(1-m)+m*(lc[q][..., None]*tint+.10*B)+.05*B, 0, 1)**(1/2.2); bloom[q] = np.clip(B, 0, 1)**(1/2.2)*edge[q][..., None]
    out[..., 3] = np.maximum(cov, lead); del C, lead, lc, cov, dark, stone_m, edge
    sa = lead_art.pick('cusp', 'bar'); sa._box = b; S = relief(sa, ppcm, stone_material, b, stops=list(stone), seed=seed)
    S[..., :3] = np.clip(S[..., :3]+bloom, 0, 1); del bloom
    for y in range(0, H, 256): over(out[y:y+256], S[y:y+256])
    return out

# ============================================================ the engraver: pieces of form shaded with swelling lines
class _Stroke:
    __slots__ = ('P', 'N', 'bias', 'w0', 'w1', 'sp')
    def __init__(s, P, N, bias, w0, w1, sp=None): s.P, s.N, s.bias, s.w0, s.w1, s.sp = P, N, np.broadcast_to(bias, len(P)).astype(float), w0, w1, sp
class Engraving:
    """stack of overlapping pieces (petals, leaves, stems, cloth) that know their own form, so a burin line can follow it.
    Build with the ornament functions, transform or `bend` freely, then `.finish()` to get an Art with roles 'fill' (paper/first colour) and 'ink'.
    `.pieces()` gives an Art with one item per piece (role = its tag) for foil, embroidery, colouring or `relief`."""
    def __init__(s, pitch=.055): s.L = []; s.pitch = pitch; s.info = {}
    def __add__(s, o): e = Engraving(min(s.pitch, o.pitch)); e.L = s.L+o.L; e.info = {**s.info, **o.info}; return e
    def map(s, f, eps=1e-3):
        e = Engraving(s.pitch); e.info = {k: (f(np.atleast_2d(np.asarray(v, float))) if np.asarray(v).ndim and np.asarray(v).shape[-1] == 2 else v) for k, v in s.info.items()}
        for ring, st, tag, ht in s.L:
            q = []
            for t in st:
                P = f(t.P); D = f(t.P+t.N*eps)-P; l = np.hypot(*D.T)[:, None]; k = np.hypot(*t.N.T)[:, None]
                sp = None if t.sp is None else t.sp*np.clip(l[:, 0]/np.maximum(k[:, 0]*eps, 1e-12), .2, 5); q.append(_Stroke(P, D/np.maximum(l, 1e-12)*k, t.bias, t.w0, t.w1, sp if (k > .02).all() else t.sp))
            e.L.append((f(ring), q, tag, ht))
        return e
    def move(s, dx, dy): return s.map(lambda P: P+[dx, dy])
    def rot(s, deg): return s.map(lambda P: _rot(P, math.radians(deg)))
    def flip(s, x=True, y=False): return s.map(lambda P: P*[-1 if x else 1, -1 if y else 1])
    def scale(s, k, ky=None): return s.map(lambda P: P*[k, ky or k])
    def bend(s, path, x0=None, x1=None):
        """wrap the drawing's x axis along a curve (Nx2 cm). x0..x1 (default: its own extent) is stretched to the curve's length; +y goes to the right of travel"""
        b = s.box(); x0 = b[0] if x0 is None else x0; x1 = b[2] if x1 is None else x1; Q = _res(path, n=2000); T = _nor(Q)
        for _ in range(3): T = (T+np.roll(T, 1, 0)+np.roll(T, -1, 0))/3 if np.allclose(Q[0], Q[-1]) else T
        def f(P):
            u = (P[:, 0]-x0)/(x1-x0)*(len(Q)-1); i = np.arange(len(Q)); return np.stack([np.interp(u, i, Q[:, k])+np.interp(u, i, T[:, k])*P[:, 1] for k in (0, 1)], 1)
        return s.map(f)
    def box(s): m = np.array([(r.min(0), r.max(0)) for r, *_ in s.L]); return (*m[:, 0].min(0), *m[:, 1].max(0))
    def flat(s, C, hw, tag='stem', curve=1., bias=0., lw=None, lines=True, dens=1., ridge=0., open_base=False, tone=0.):
        """add a band of form: centre line C, half width hw(t). curve 1 = round like a rod, 0 = flat, -1 = hollow like a gouge; ridge = strength of a centre crease"""
        p = s.pitch; lw = lw or p*.62; C = np.asarray(C, float); n = max(24, min(700, int(_len(C)/(p*.42)))); t0 = np.linspace(0, 1, len(C)); C = _res(C, n=n)
        hw = np.interp(np.linspace(0, 1, n), t0, np.broadcast_to(hw, len(t0))); bias = np.interp(np.linspace(0, 1, n), t0, np.broadcast_to(bias, len(t0)))
        N = _nor(C); ring = np.r_[C+N*hw[:, None], (C-N*hw[:, None])[::-1]]; on = np.r_[N, -N[::-1]]; st = [_Stroke(np.r_[ring, ring[:1]], np.r_[on, on[:1]]*.9, .10, lw*.55, lw*1.45)]
        if lines:
            m = max(1, int(np.max(hw)*2/p*dens)); m += m % 2; q = np.arange(1, m)
            for j in q:
                v = 2*j/m-1; sp = hw*2/m; o = j-m//2; rank = 1 if o % 2 else (2 if o % 4 else (4 if o % 8 else 8))
                keep = (sp*rank >= .55*p); eff = np.where(sp >= .55*p, 1, np.where(sp*2 >= .55*p, 2, np.where(sp*4 >= .55*p, 4, 8)))*sp
                if ridge: vv = (abs(v)-.5)*1.7*np.sign(v)*curve*ridge+v*curve*(1-ridge)
                else: vv = v*curve
                q_ = _Stroke(C+N*(hw*v)[:, None], N*np.clip(vv, -.97, .97), bias+tone, 0, .94, np.where(keep, eff, 0)); st.append(q_)
        s.L.append((ring, st, tag, 1.)); return s
    def piece(s, ring, strokes=(), tag='fill', lw=None, bias=.1):
        """add any outline (Nx2) with plain contour; strokes = extra polylines drawn at an even weight"""
        lw = lw or s.pitch*.62; ring = np.asarray(ring, float); R = np.r_[ring, ring[:1]]; sg = np.sign(_area(ring)); N = _nor(R)*(-sg)
        s.L.append((ring, [_Stroke(R, N*.9, bias, lw*.55, lw*1.45)]+[_Stroke(np.asarray(q, float), 0*np.asarray(q, float), .1, lw, lw) for q in strokes], tag, 1.)); return s
    def finish(s, contour=0., light=LIGHT, gain=1.12, floor=.10, merge=True):
        """resolve overlaps and light. contour = extra outer keyline in cm; gain up = darker, more contrast; floor up = more bare highlight"""
        F = [_solid(r) if len(r) > 3 else Polygon() for r, *_ in s.L]; tree = STRtree(F); p = s.pitch; rings = []; a = Art(info=dict(s.info))
        for i, (ring, st, tag, ht) in enumerate(s.L):
            up = [F[j] for j in tree.query(F[i].buffer(p)) if j > i and not F[j].is_empty]; [shapely.prepare(u) for u in up]
            for t in st:
                P = t.P; nz = np.sqrt(np.clip(1-(t.N**2).sum(1), 0, 1)); lam = t.N@light[:2]+nz*light[2]; dk = np.clip((.70-lam)*gain/1.3+t.bias, 0, 1)
                if t.sp is None: w = t.w0+(t.w1-t.w0)*dk; vis = np.ones(len(P), bool)
                else: dk = np.clip((dk-floor)/(1-floor), 0, 1)**.85; w = dk*t.w1*t.sp; vis = (w > .20*p) & (t.sp > 0)
                for u in up: vis &= ~shapely.contains_xy(u, P[:, 0], P[:, 1])
                if not vis.any(): continue
                e = np.flatnonzero(np.diff(np.r_[0, vis.astype(int), 0])); N = _nor(P)
                for x0, x1 in zip(e[::2], e[1::2]):
                    if x1-x0 < 4: continue
                    q = w[x0:x1].copy(); m = x1-x0; k = min(7, m//2)
                    if t.sp is not None: tp = np.linspace(.12, 1, k); q[:k] *= tp; q[-k:] *= tp[::-1]
                    h = N[x0:x1]*q[:, None]/2; rings.append(np.r_[P[x0:x1]+h, (P[x0:x1]-h)[::-1]])
        g = [x if x.is_valid else x.buffer(0) for x in F if not x.is_empty]; u = shapely.union_all(g, grid_size=1e-4)
        if contour: a.add('key', u.buffer(contour))
        a.add('fill', u); a.items.append(Item('ink', rings, 'nonzero')); return a
    def pieces(s):
        a = Art(info=dict(s.info))
        for r, _, tag, ht in s.L: a.items.append(Item(tag, [r], 'nonzero', prof='round'))
        return a
    def solid(s, role=None, amp=.5, z=0., engrave=False):
        """Art for `relief`: every piece a rounded form whose height is amp x its half width, lifted by z. role renames all pieces"""
        a = s.pieces()
        for i in a.items:
            r = i.rings[0]; n = len(r)//2; hw = float(np.max(np.hypot(*(r[:n]-r[::-1][:n]).T))/2) if len(r) > 6 else .1; strip = len(r) % 2 == 0 and len(r) > 40; i.prof = 'strip' if strip else 'round'; i.bev = max(hw*.95, .02); i.amp = amp*1.15 if strip else hw*amp; i.role = role or i.role; i.z = z
        if engrave: a.items += [i for i in s.finish().items if i.role == 'ink']
        return a
    def cast(s, ppcm, material='silver', amp=.5, engrave=.018, box=None, **k):
        """the drawing as solid metal or stone, with the burin lines cut `engrave` cm deep"""
        a = s.solid('fill', amp, 0, engrave > 0); b = a.box; a._box = box or (b[0]-.1, b[1]-.1, b[2]+.1, b[3]+.1); return relief(a, ppcm, material, cut='ink' if engrave else None, depth=engrave, **k)
def _area(r): x, y = r[:, 0], r[:, 1]; return .5*np.sum(x*np.roll(y, -1)-np.roll(x, -1)*y)

# ------------------------------------------------------------ acanthus
_T = np.linspace(0, 1, 70)
def _fw(base=.30, belly=.56, tip=.62):
    """width profile of an acanthus finger: slim at the root, swelling, closing in a point (tip small = sharper)"""
    t = _T; b = belly; up = base+(1-base)*np.sin(np.clip(t/b, 0, 1)*PI/2)**1.3; x = np.clip((t-b)/(1-b), 0, 1); dn = np.clip(1-x**(1.75), 0, 1)**(1.25-tip*.5); return np.where(t < b, up, dn)*np.clip(t/.07, 0, 1)**.5
def _finger(e, p0, a0, side, turn, L, w, tag, curl=.5, bias0=.5, curve=.95, ridge=.55, vein=True):
    th = lambda u: a0+side*(turn*(1-(1-u)**1.5)*(1.12-.12*u)+curl*u**3)
    C = _head(L, th, 70)+p0; e.flat(C, w*_fw(), tag, curve, bias=bias0*(1-_T)**1.6-.03, ridge=ridge)
    if vein and w > e.pitch*2: st = e.L[-1][1]; q = _res(C, step=e.pitch*.42); q = q[:max(5, int(len(q)*.80))]; k = np.linspace(1, 0, len(q))**.6; st.append(_Stroke(q, 0*q, 0., 1e-6, 1e-6, None)); st[-1].w0 = st[-1].w1 = e.pitch*.62*k
def acanthus_leaf(spine, width, side='both', lobes=None, fingers=7, pitch=.055, tag='leaf', e=None, curl=.6, taper=.7, start=.03, terminal=True, rib=True, lean=1.0, fat=1.0):
    """acanthus leaf grown along a spine (Nx2 cm, base to tip). width = reach of the longest lobe. side 'both' | 'left' | 'right' of travel
    (half leaves clothe a scroll). lobes 2-9 (default: set by the proportions), fingers 3-9 per lobe, curl = how far the tips roll back, fat = plumpness. Returns an Engraving."""
    e = e or Engraving(pitch); S = _res(spine, n=400); L = _len(S); lobes = lobes or max(2, round(L/width/.62)); lobes = max(lobes, math.ceil(.75*L/(.8*width))+1) if terminal else lobes; T = _tan(S); th = np.unwrap(np.arctan2(T[:, 1], T[:, 0])); sides = {'both': (1, -1), 'left': (-1,), 'right': (1,)}[side]
    at = lambda t: (np.array([np.interp(t*399, np.arange(400), S[:, k]) for k in (0, 1)]), float(np.interp(t*399, np.arange(400), th)))
    env = lambda t: width*(.62+.38*math.sin(PI*min(1, t*1.2+.12)))*(1-taper*max(0, t-.35)**1.3/.65**1.3)
    if terminal:
        top = .86; p, a = at(top-.02); W = max(env(.90)*1.5, width*.62)
        for f in sorted(np.linspace(-1, 1, 7), key=lambda f: -abs(f)): _finger(e, p, a+.06*f, np.sign(f) or 1, abs(f)*1.15, W*(1.25-.50*abs(f)), W*.135*fat, tag, curl*abs(f)*.7)
    for j in range(lobes-1, -1, -1):
        t = start+(.78-start)*j/max(1, lobes-1) if terminal else start+(.86-start)*j/lobes; E = env(t+.4/lobes); gap = .86/lobes
        for sg in sides:
            K = fingers if E > width*.5 else max(3, fingers-2); f = np.linspace(0, 1, K)
            for k in sorted(range(K), key=lambda k: -abs(f[k]-.52)):                 # outside fingers first, the long middle one on top
                q = f[k]; p, a = at(min(.97, t+q*gap*.30)); ang = lean*(1.72*(1-q)+.30*q); l = E*(.50+.55*math.sin(PI*(q*.74+.10))**1.2)
                _finger(e, p, a+sg*.10, sg, ang, l, max(.03, l*1.02/K*fat), tag, curl*(1.2-.9*q))
    if rib: w = width*.075; e.flat(S[:368], w*np.interp(np.linspace(0, 1, 368), [0, .12, 1], [1.0, 1, .25]), tag+'rib', 1., bias=0.)
    return e
def rosette(r=1.4, petals=6, rings=2, pitch=.055, e=None, cx=0, cy=0, rot=0, tag='flower'):
    """engraved flower boss: rings of overlapping petals round a beaded heart"""
    e = e or Engraving(pitch)
    for k in range(rings):
        R = r*(1-.36*k); off = rot+k*PI/petals; m = petals
        for i in range(m):
            a = off+i*2*PI/m; w = R*math.sin(PI/m)*.80; C = np.stack([cx+np.cos(a)*R*_T, cy+np.sin(a)*R*_T], 1); e.flat(C, w*_fw(.4, .66)*np.where(_T > .93, 1-.18*((_T-.93)/.07), 1), tag, .9, bias=.55*(1-_T)**1.2-.05, ridge=.75)
    rb = r*.23; d = np.linspace(-1, 1, 40); e.flat(np.stack([cx+rb*d, cy+0*d], 1), rb*np.sqrt(np.clip(1-d*d, 0, 1)), tag+'heart', 1., bias=.12*np.abs(d)**3)
    return e
def _spiral(c, r0, r1, a0, turns, sg, n=260):
    t = np.linspace(0, 1, n); a = a0+sg*turns*2*PI*t; r = r0*(r1/r0)**(t**.95); return np.stack([c[0]+r*np.cos(a), c[1]+r*np.sin(a)], 1)
def _smooth(P, k, keep=3):
    from scipy.ndimage import gaussian_filter1d
    Q = gaussian_filter1d(P, k, axis=0, mode='nearest'); w = np.clip(np.minimum(np.arange(len(P)), np.arange(len(P))[::-1])/(k*2), 0, 1)[:, None]; return P*(1-w)+Q*w
def frieze(length=36, height=8, pitch=.055, units=None, fingers=7, boss=True):
    """mirrored rinceau growing out of a central palmette: the finished border. units = volutes per side. Centred on 0,0"""
    r = rinceau(length/2, height, units, None, pitch, fingers=fingers); r = r.move(height*.03, 0); e = r+r.flip()
    if boss:
        k = height; t = np.linspace(0, 1, 90)
        for sg in (-1, 1):
            for s in (-1, 1): acanthus_leaf(_head(k*.44, lambda u: sg*PI/2+s*sg*(-.95+2.2*u**1.6), 90), k*.13, 'both', 2, 7, pitch, 'leaf', e, .8, .3)
            acanthus_leaf(np.stack([0*t, sg*k*.50*t], 1), k*.17, 'both', 3, 7, pitch, 'leaf', e, .8, .45)
        rosette(k*.135, 8, 2, pitch, e)
    return e
def tendril(p, ang, size=1.5, turn=1, turns=1.35, w=.07, e=None, pitch=.055, bud=True, tag='tendril'):
    """thin curling shoot ending in a bud. p start point, ang heading (radians), size = length of the reach in cm, turn = +1 clockwise / -1"""
    e = e or Engraving(pitch); a = lambda u: ang+turn*(-.45*np.sin(u*PI)*(1-u)+turns*2*PI*u**2.6); C = _head(size*1.9, a, 160)+np.asarray(p, float)
    e.flat(C, w*np.interp(np.linspace(0, 1, 160), [0, .08, .6, 1], [1.5, 1.1, .85, .5]), tag, 1., bias=.05, dens=.8)
    if bud: r = w*1.9; d = np.linspace(-1, 1, 30); e.flat(C[-1]+np.stack([r*d, 0*d], 1), r*np.sqrt(np.clip(1-d*d, 0, 1)), tag, 1.)
    return e
def rinceau(length=30, height=8, units=None, stem=None, pitch=.055, flower=True, start_up=True, tendrils=True, fingers=7):
    """running acanthus scroll, x from 0 to `length`, centred on y=0. units = number of volutes (default: as many as sit naturally). For a mirrored
    frieze: r + r.flip(); `.bend(path)` runs it round a neckline, an arch or a circle (use an even number of units there)."""
    units = units or max(1, round(length/(height*.74))); e = Engraving(pitch); lam = length/units; R = min(height*.335, lam*.44); yo = height*.5-R*1.40; stem = stem or height*.028
    cs = [np.array([lam*(i+.5), yo if (i % 2 == 0) == start_up else -yo]) for i in range(units)]; stems = []
    for i, c in enumerate(cs):
        s = -1 if (i % 2 == 0) == start_up else 1; s = -s; cp = cs[i-1] if i else np.array([-lam*.5, -c[1]])
        d = c-cp; b = math.atan2(d[1], d[0]); g = math.acos(np.clip(2*R/np.hypot(*d), -1, 1)); a0 = b+s*g; a1 = a0+PI
        P0 = cp+R*np.array([math.cos(a0), math.sin(a0)]); P1 = c+R*np.array([math.cos(a1), math.sin(a1)])
        lead = _arc(cp[0], cp[1], R, a0+s*.9, a0, 40); path = np.r_[lead[:-1], np.linspace(P0, P1, 40)[:-1], _spiral(c, R, R*.36, a1, 1.38, s)]
        if i == 0: path = path[np.argmax(path[:, 0] >= 0):]
        stems.append((_smooth(_res(path, n=700), 22), c, s, i))
    for path, c, turn, i in stems[::-1]:
        L = _len(path); u = np.linspace(0, 1, 700); out, inn = ('left', 'right') if turn > 0 else ('right', 'left'); sg = R/L
        x0 = 0 if i == 0 else .9*sg; seg = lambda a, b: path[int(min(1, a)*699):int(min(1, b)*699)+1]                      # x0 = where the branch is born; sg = one radius of travel
        w = stem*np.interp(u, [0, x0+1e-6, x0+sg, .6, 1], [0 if i else 1, 1.05, 1.2, .95, .45]); at = lambda t: (path[int(t*699)], float(np.arctan2(*_tan(path)[int(t*699)][::-1])))
        if tendrils:
            for t, k, z in ((x0+1.5*sg, .25, .78), (x0+3.0*sg, .35, .62)):
                p, a = at(min(.95, t)); tendril(p, a-turn*k, R*z, -turn, 1.25, stem*.42, e, pitch)
        acanthus_leaf(seg(x0+5.2*sg, 1), R*.36, out, 4, 5, pitch, 'leaf', e, .6, .55, terminal=False, rib=False)
        acanthus_leaf(seg(x0+3.2*sg, x0+6.4*sg), R*.42, inn, 3, 5, pitch, 'leaf', e, .7, .8, terminal=False, rib=False)
        e.flat(path, w, 'stem', 1., bias=.10)
        if flower: rosette(R*.46, 6, 2, pitch, e, c[0], c[1], rot=.3+i*.35)
        acanthus_leaf(seg(x0+3.6*sg, x0+6.0*sg), R*.55, out, 4, fingers, pitch, 'leaf', e, .6, .6, terminal=False, rib=False)
        acanthus_leaf(seg(x0+1.35*sg, x0+4.0*sg), R*.72, out, 4, fingers, pitch, 'leaf', e, .6, .45, terminal=False, rib=False)
    for path, c, turn, i in stems[::-1]:
        L = _len(path); sg = R/L; x0 = 0 if i == 0 else .9*sg; T = _tan(path); j = int((x0+.15*sg)*699); a = math.atan2(T[j][1], T[j][0]); out, inn = ('left', 'right') if turn > 0 else ('right', 'left')
        if i:                                                                                                                 # leaf thrown into the empty corner
            sp = _head(R*1.12, lambda x: a+turn*(.55+1.75*x**1.1), 120)+path[j]-T[j]*R*.06; acanthus_leaf(sp, R*.50, 'both', 3, fingers, pitch, 'leaf', e, .7, .55, fat=1.05)
        k = int((x0+1.75*sg)*699); acanthus_leaf(path[j:k], R*.42, inn, 2, fingers, pitch, 'leaf', e, .8, .6, terminal=False, rib=False)
        acanthus_leaf(path[j:k], R*.44, out, 2, fingers, pitch, 'leaf', e, .8, .6, terminal=False, rib=False)
        q = path[j]; n = np.array([-T[j][1], T[j][0]]); v = np.linspace(-1, 1, 40)[:, None]
        for dx, z in ((-.30, .62), (0, 1.)): e.flat(q+T[j]*stem*dx*4+n*v*stem*1.75*z, stem*.52*z*(1-v[:, 0]**6)**.5, 'collar', 1.)
    e.info.update(centres=np.array(cs), R=R); return e

# ============================================================ wrought iron
def _curl(kind, turns, g, k0, n=420):
    u = np.linspace(-1, 1, n); m = np.expm1(g*np.abs(u)); m /= m.max(); k = np.sign(u)*(m) if kind == 'S' else m+k0
    k = k*turns*2*PI/(np.abs(k)[n//2:].mean()); a = np.cumsum(k)*(2/n); a -= np.interp(0, u, a); a += PI/2
    d = np.stack([np.cos(a), np.sin(a)], 1); P = np.cumsum(d, 0); return P-(P.min(0)+P.max(0))/2
def scroll_line(kind='C', w=4, h=8, turns=1.3):
    """centre line of a blacksmith's scroll that exactly fills a w x h box (centred on 0,0). 'C' opens to the right, 'S' starts top right."""
    best = None
    for g in ((2.2, 2.8, 3.4, 4.4, 5.6) if kind == 'C' else (2.2, 2.8, 3.6)):
        for q in np.linspace(0, .34, 18) if kind == 'C' else np.linspace(-1.2, 1.2, 25):
            P = _curl(kind, turns, g, q if kind == 'C' else 0)
            if kind == 'S': P = _rot(P, q)
            s = P.max(0)-P.min(0); e = abs(math.log((s[0]/s[1])/(w/h)))
            if kind == 'C': m = np.abs(P[:, 1])[np.abs(np.linspace(-1, 1, len(P))) > .4].min(); e += 6*max(0, .13-m/s[1])       # eyes must not run into each other
            if best is None or e < best[0]-1e-3: best = (e, P)
    P = best[1]; lo, hi = P.min(0), P.max(0); P = (P-(lo+hi)/2)*[w/(hi-lo)[0], h/(hi-lo)[1]]
    if kind == 'C' and P[len(P)//2, 0] > P[0, 0]: P = P*[-1, 1]
    return P
def scroll(kind='C', w=4, h=8, bar=.42, turns=1.3, end='fishtail', cx=0, cy=0, flip=False, z=0., role='iron'):
    """forged C or S scroll filling a w x h box edge to edge, so neighbours in a grid of boxes truly touch. end: 'fishtail' (split and flared),
    'bud' (ball), 'snub', 'leaf'. The bar tapers toward the eyes. info['touch'] = the points where it kisses the sides of its box."""
    P = _res(scroll_line(kind, w-bar, h-bar, turns), n=520)
    if flip: P = P*[-1, 1]
    P = P+[cx, cy]; u = np.abs(np.linspace(-1, 1, 520)); a = Art(); hw = bar/2*(1-.42*u**2.2)
    if end == 'fishtail': hw = hw*(1+1.25*smoothstep(.955, 1., u)); g = _solid(_ribbon(P, hw))
    else: g = _solid(_ribbon(P, hw))
    for q, t in ((P[0], P[0]-P[6]), (P[-1], P[-1]-P[-7])):
        t = t/np.hypot(*t); v = np.array([-t[1], t[0]]); r = bar*.62
        if end == 'fishtail': g = g.difference(Polygon([q+t*bar*.2+v*r*.62, q-t*bar*.75, q+t*bar*.2-v*r*.62]))
        elif end == 'bud': g = g.union(circle(bar*.66, *(q+t*bar*.3)))
        elif end == 'snub': g = g.union(circle(bar*.36, *q))
        elif end == 'leaf': L = _head(bar*3.2, lambda x: math.atan2(t[1], t[0]), 70)+q-t*bar*.3; g = g.union(_solid(_ribbon(L, bar*.72*_fw(.45, .45))))
    a.add(role, g, z=z, prof='round', bev=bar/2, amp=bar*.42); lo, hi = P.min(0), P.max(0)
    a.info['touch'] = dict(left=P[np.argmin(P[:, 0])], right=P[np.argmax(P[:, 0])], top=P[np.argmin(P[:, 1])], bottom=P[np.argmax(P[:, 1])]); return a
def bar(p, q, w=.42, twist=0, role='iron', z=0., square=True):
    """straight forged bar from p to q. twist = number of turns of a twisted square bar in the middle third"""
    p, q = np.array(p, float), np.array(q, float); a = Art(); C = np.stack([p, q]); a.add(role, _ribbon(_res(C, n=3), w/2), z=z, prof='bevel' if square else 'round', bev=w*.24 if square else w/2, amp=w*.2 if square else w*.42)
    if twist:
        L = np.hypot(*(q-p)); u = (q-p)/L; v = np.array([-u[1], u[0]]); l0, l1 = L*.30, L*.70; n = int(twist*4); st = (l1-l0)/n; a.add(role, _ribbon(np.stack([p+u*(l0-st*.4), p+u*(l1+st*.4)]), w*.60), z=z, prof='round', amp=w*.3)
        for i in range(n): x = l0+st*(i+.5); m = np.linspace(-1, 1, 24)[:, None]; C = p+u*(x+m*st*.62)+v*w*.60*np.sin(m*PI/2); a.add(role, _ribbon(C, st*.40*(1-np.abs(m[:, 0])**5*.6)), z=z+w*.18, prof='round', amp=st*.35)
    return a
def collar(p, ang=0, w=1.0, h=.42, z=.16, role='iron'):
    """forged collar binding two bars at p; w across the bars, h along them, ang in degrees"""
    a = Art()
    for dy, k in ((-.36, .52), (.36, .52), (0, 1.)):
        g = shapely.affinity.translate(shapely.affinity.rotate(shapely.affinity.translate(_box(-w/2*(.90+.1*k), -h*.30*k-.02, w/2*(.90+.1*k), h*.30*k+.02).buffer(h*.06), 0, dy*h), ang, origin=(0, 0)), *p); a.add(role, g, z=z+.03*k, prof='round', amp=h*.18)
    return a
def spear(p, h=2.2, w=.8, role='iron', z=.05, down=False):
    """lance-head finial standing on p"""
    t = _T; pr = np.interp(t, [0, .06, .12, .2, .28, .34, .5, .75, 1], [.30, .62, .30, .22, .50, .72, 1, .52, .0]); sg = 1 if down else -1
    from scipy.ndimage import gaussian_filter1d
    C = np.stack([0*t, sg*h*t], 1)+np.asarray(p, float); pr = gaussian_filter1d(np.interp(np.linspace(0, 1, 280), t, pr), 5, mode='nearest'); pr[-8:] *= np.linspace(1, 0, 8); C = _res(C, n=280)
    return Art().add(role, _ribbon(C, w/2*pr), z=z, prof='bevel', bev=w/2, amp=w*.36)
def gate(w=24, h=38, bar_w=.42, frame=.85, top='round', leaf=True, rays=12):
    """symmetrical wrought-iron gate: spear-headed dog bars, a lyre of C and S scrolls bound with collars, and a sunray lunette of `rays` bars.
    top 'round' | 'flat'. Roles: 'frame','iron','collar','leaf' (repousse acanthus; gild it with relief(g, ppcm, {'leaf':'gilt','*':'iron'}))."""
    a = Art(); W = w-frame*2; X = W/2; R = w/2 if top == 'round' else 0; y0 = -h/2+R; y1 = h/2; b = bar_w; F = lambda g, z=.12: a.add('frame', g, z=z, prof='bevel', bev=frame*.2, amp=frame*.14)
    body = Polygon(np.r_[_arc(0, y0, w/2, PI, 2*PI), [[w/2, y1], [-w/2, y1]]]) if R else _box(-w/2, -h/2, w/2, y1); hin = body.buffer(-frame, join_style=2)
    yk = y1-(y1-y0)*.20; rail = lambda y, t=frame*.8: _box(-X-.1, y-t/2, X+.1, y+t/2); lay = []
    def mir(x): a.items += x.items; f = x.flip(); a.items += f.items
    # dog bars
    n = 13; sp = W/(n+1)
    for i in range(1, n+1):
        x = -X+i*sp; long = i % 2 == 0; lay.append(bar((x, y1-frame), (x, yk if long else yk+(y1-yk)*.36), b*.62))
        if not long: lay.append(spear((x, yk+(y1-yk)*.38), (y1-yk)*.30, sp*.52)); lay.append(collar((x, yk+(y1-yk)*.40), 0, b*1.3, b*.7, .08, 'collar'))
    for l in lay: a.items += l.items
    # lyre panel
    ym0, ym1 = y0+frame*.4, yk-frame*.4; Hm = ym1-ym0; c = W*.30; s = X-c; cb = b*.8
    a.items += bar((0, ym0), (0, ym1), b*.9, twist=0).items
    mir(bar((c, ym0), (c, ym1), b*.8, twist=5))
    cw = c-b*.45-b*.4; x = b*.45+cw/2; hc = min(Hm*.29, cw*1.25); near = shapely.ops.nearest_points
    line = lambda kind, hh, bb, cy, tr=1.3: scroll_line(kind, cw-bb, hh-bb, tr)+[x, cy]
    yt, yb_ = ym0+hc/2, ym1-hc/2; T_, B_ = LineString(line('C', hc, b, yt)), LineString(line('C', hc, b, yb_)); bm = b*1.12; need = (b+bm)/2
    def fit(hh):                                                     # slide the S up until it kisses the lower C, report its gap to the upper one
        S_ = scroll_line('S', cw-bm, hh-bm, 1.35)+[x, 0]; cy = _solve(lambda y: LineString(S_+[0, y]).distance(B_)-need, (yt+yb_)/2, yb_, 24) if LineString(S_+[0, (yt+yb_)/2]).distance(B_) > need else (yt+yb_)/2
        return S_+[0, cy], cy
    lo_, hi_ = (yb_-yt)*.45, (yb_-yt)*1.25
    for _ in range(16):
        m = (lo_+hi_)/2; S_, cy = fit(m)
        if LineString(S_).distance(T_) > need: lo_ = m
        else: hi_ = m
    hm = lo_; S_, cy = fit(hm); up = scroll('C', cw, hc, b, cx=x, cy=yt); mid = scroll('S', cw, hm, bm, 1.35, cx=x, cy=cy); lo = scroll('C', cw, hc, b, cx=x, cy=yb_)
    for q in (up, mid, lo): mir(q)
    for y in (yt, yb_): a.items += collar((0, y), 0, b*3.3, b*1.15, .16, 'collar').items
    for O in (T_, B_):
        p1, p2 = near(LineString(S_), O); d = np.array([p2.x-p1.x, p2.y-p1.y]); mir(collar(((p1.x+p2.x)/2, (p1.y+p2.y)/2), math.degrees(math.atan2(d[1], d[0])), b*2.7, b*.85, .14, 'collar'))
    sw = s-b*.4; xs = c+b*.4+sw/2; m = max(2, round(Hm/(sw*1.75))); hh = Hm/m
    for i in range(m):
        q = scroll('S', sw, hh, b*.86, 1.3, cx=xs, cy=ym0+hh*(i+.5), flip=i % 2 == 1)
        if i: mir(collar((q.info['touch']['top'][0], ym0+hh*i), 90, b*2.3, b*.8, .14, 'collar'))
        mir(q)
    # lunette
    if R:
        r1 = R-frame; r0 = r1*.27; yb = y0-frame*.4; N = rays; hub = _arc(0, yb, r0, PI, 2*PI); a.add('iron', _ribbon(hub, b*.5), z=.02, prof='round', amp=b*.4); ri = r1*.70; a.add('iron', _ribbon(_arc(0, yb, ri, PI, 2*PI), b*.42), z=.02, prof='round', amp=b*.4)
        for i in range(1, N): t = PI+i*PI/N; u = np.array([math.cos(t), math.sin(t)]); a.items += bar(u*r0+[0, yb], u*(ri)+[0, yb], b*.7).items
        for i in range(N):                                                                  # small C scrolls like a halo between the ring and the frame
            t = PI+(i+.5)*PI/N; dr = r1-ri; q = scroll('C', dr-b*.3, 2*ri*math.sin(PI/N/2)*1.16, b*.62, .95, 'bud'); g = q.rot(math.degrees(t)).move((ri+dr/2)*math.cos(t), (ri+dr/2)*math.sin(t)+yb)
            a.items += g.items
        for i in range(1, N, 1): t = PI+i*PI/N; u = np.array([math.cos(t), math.sin(t)]); p = u*(r0+(ri-r0)*.55)+[0, yb]; a.items += collar(p, math.degrees(t)+90, b*1.35, b*.8, .06, 'collar').items
        a.add('collar', _solid(np.r_[_arc(0, yb, r0*.55, PI, 2*PI)]), z=.05, prof='round', amp=.35)
    F(body.difference(hin)); F(rail(y0), .14); F(rail(yk), .14)
    if leaf:
        L = Engraving(); k = Hm*.085
        for y in (yt, yb_):
            for sx in (-1, 1):
                for sg in (-1, 1): sp_ = _head(k*1.7, lambda q: PI/2*sg+sx*sg*(-.30-1.3*q**1.5), 90)+[sx*b*.6, y+sg*b*.6]; acanthus_leaf(sp_, k*.80, 'both', 2, 5, .05, 'leaf', L, .7, .25)
        C = _res(S_, n=800); j_ = 400
        for sx in (-1, 1):
            for A1 in (560, 240): acanthus_leaf(C[400:A1:1 if A1 > 400 else -1]*[sx, 1], k*.80, 'both', 2, 5, .05, 'leaf', L, .7, .25)
            L.flat((C[400]+(_tan(C)[400]@np.array([[0, 1], [-1, 0]]))*np.linspace(-1, 1, 30)[:, None]*b*1.1)*[sx, 1], b*.36*np.sqrt(1-np.linspace(-1, 1, 30)**4), 'leaf')
        a.items += L.solid('leaf', .55, .16).items
    a.info.update(frame=body, inner=hin); return a

# ============================================================ gothic architecture (relief-ready, in stone roles)
def along(path, make, spacing=1.2, side=1, offset=0., ends=True, closed=False):
    """repeat an Engraving along a curve. make(i, n) returns a motif drawn at 0,0 growing UP (toward -y); it is turned to stand on the curve.
    side +1 stands it to the left of travel, -1 to the right"""
    P = _res(path, n=1500); L = _len(P); n = max(1, round(L/spacing)); T = _tan(P); e = None
    for i in range(n if closed else n+1):
        if not ends and i in (0, n): continue
        k = int(i/n*1499); a = math.atan2(T[k][1], T[k][0]); m = make(i, n); m = m if side > 0 else m.flip(False, True); nn = np.array([T[k][1], -T[k][0]])*side
        m = m.rot(math.degrees(a)).move(*(P[k]+nn*offset)); e = m if e is None else e+m
    return e
def crocket(size=1.0, turn=1, pitch=.05, e=None):
    """gothic hook leaf, foot at 0,0, growing up and rolling over to the right (turn=1) or left"""
    e = e or Engraving(pitch); C = _head(size*1.55, lambda u: -PI/2-turn*.45+turn*(2.55*u**1.9), 90)
    acanthus_leaf(C, size*.62, 'left' if turn > 0 else 'right', 2, 5, pitch, 'leaf', e, .5, .25, terminal=False, rib=False); e.flat(C, size*.13*np.linspace(1.2, .8, 90), 'leaf', 1.)
    r = size*.20; d = np.linspace(-1, 1, 30); e.flat(C[-1]+np.stack([r*d, 0*d], 1), r*np.sqrt(np.clip(1-d*d, 0, 1)), 'leaf'); return e
def finial(h=3.0, w=None, rows=5, pitch=.05):
    """leafed poppy-head finial: overlapping leaves on a moulded neck, foot at 0,0, growing up"""
    e = Engraving(pitch); w = w or h*.46; t = np.linspace(-1, 1, 40)
    def ring(y, a, b): e.flat(np.stack([t*a, 0*t+y], 1), b*np.sqrt(np.clip(1-t**6, 0, 1)), 'neck', 1.)
    e.flat(np.stack([0*t, -h*.20*(t+1)/2], 1), w*.17*(1.3-.3*(t+1)/2), 'neck'); body = lambda y: w/2*np.sin(np.clip((y+.10)/1.10, 0, 1)**.8*PI)**.75
    y0, H = -h*.20, h*.72
    for r in range(rows, -1, -1):
        y = r/(rows+.9); n = 5 if r < rows-1 else 3; hw = body(y+.12); q = np.linspace(-1, 1, n) if r % 2 == 0 else np.linspace(-.72, .72, n-1)
        for f in sorted(q, key=lambda z: -abs(z)): L = H*(.36-.05*r/rows); C = _head(L, lambda u: -PI/2+f*(.95*(1-y)*(1-u)**.8-.55*u*(1-y*.3)*(-.6 if r == 0 else .55)), 70)+[f*hw*.60, y0-y*H]; e.flat(C, w*.17*(1-.25*y)*_fw(.75, .42, .75), 'leaf', .95, bias=.45*(1-_T)**2-.02, ridge=.5)
    ring(y0, w*.34, h*.035); ring(y0+h*.055, w*.24, h*.022); return e
def _shaft(x, y0, y1, r, z, role='stone', cap=True):
    """jamb colonnette with leaf capital, neck ring and stepped base"""
    a = Art(); ch = r*3.4 if cap else 0; bh = r*2.6; a.add(role, _box(x-r, y0+ch, x+r, y1-bh), z=z, prof='round', bev=r, amp=r*.9)
    for k, (rr, hh) in enumerate(((1.28, .5), (1.12, .32), (1.55, .75), (1.75, .95))): y = y1-bh+sum((.5, .32, .75, .95)[:k])*r*1.03; a.add(role, _box(x-r*rr, y, x+r*rr, y+hh*r).buffer(r*.06), z=z+.02*k, prof='round' if k < 3 else 'bevel', bev=hh*r/2 if k < 3 else r*.2, amp=r*(.30+.25*(k == 2)))
    if cap:
        e = Engraving(.05); a.add(role, _solid(np.array([[x-r, y0+ch], [x-r*1.7, y0+r*.8], [x+r*1.7, y0+r*.8], [x+r, y0+ch]])), z=z, prof='round', bev=r*1.2, amp=r*.7)
        for q in (-1., 1., -.5, .5, 0.): C = _head(r*3.1, lambda u: -PI/2+q*(.28+.0*u)+np.sign(q)*1.5*np.clip(u-.62, 0, 1)*abs(q)*2, 70)+[x+q*r*.8, y0+ch]; e.flat(C, r*.42*_fw(.7, .55, .9), 'leaf', .95, ridge=.6)
        a.items += e.solid('leaf', .55, z+r*.55).items; a.add(role, _box(x-r*1.15, y0+ch-r*.16, x+r*1.15, y0+ch+r*.22).buffer(r*.1), z=z+r*.5, prof='round', amp=r*.3)
        a.add(role, _box(x-r*1.85, y0-r*.1, x+r*1.85, y0+r*.75), z=z+r*.5, prof='bevel', bev=r*.18, amp=r*.3)
    return a
def archivolts(w=11, jamb=14, acute=1.0, orders=('roll', 'leaf', 'roll', 'flower', 'roll'), step=1.05, rise_z=.22, role='stone'):
    """recessed portal arch: concentric moulded orders stepping outward from an opening of width w. orders from the inside: 'roll' (sits on a
    colonnette), 'leaf' (stiff-leaf carving), 'flower' (rosettes in a hollow), 'plain'. Origin: centre of springing line. info: inner, outer, width"""
    a = Art(); inner = lancet(w, jamb, acute); d = 0; cut = _box(-99, -99, 99, jamb); g0 = inner; cols = []
    R = acute*w; cx = w/2-R
    def arc(dd):                                                     # arch line offset outward by dd, left springing -> right springing
        rr = R+dd; th = math.acos(np.clip(-cx/rr, -1, 1)); l = _arc(-cx, 0, rr, PI, PI+th, 220); return np.r_[l, (l*[-1, 1])[::-1][1:]]
    st = len(orders)*step
    for k, o in enumerate(orders):
        d0, d1 = k*step, (k+1)*step; z = k*rise_z; band = Polygon(np.r_[arc(d1), [[w/2+d1, jamb], [-w/2-d1, jamb]]]).difference(Polygon(np.r_[arc(d0), [[w/2+d0, jamb+1], [-w/2-d0, jamb+1]]])).intersection(cut)
        a.add(role, band, z=z, prof=[(0, 0), (step*.10, step*.10), (step*.16, step*.10), (step*.30, step*.04), (step*.5, -.02)], tag=k); m = arc((d0+d1)/2); up = m
        if o == 'roll':
            r = step*.30; a.add(role, _ribbon(m, r), z=z+.02, prof='round', bev=r, amp=r*.95)
            for q in (.40, -.40): a.add(role, _ribbon(arc((d0+d1)/2+q*step), step*.055), z=z+step*.10, prof='round', amp=step*.05)
            for sx in (-1, 1): cols.append(_shaft(sx*(w/2+(d0+d1)/2), -r*.4, jamb, r*.92, z+.02, role))
        elif o in ('leaf', 'flower'):
            sp = step*(.92 if o == 'leaf' else 1.12); full = np.r_[[[-(w/2+(d0+d1)/2), jamb-step*.6]], m, [[w/2+(d0+d1)/2, jamb-step*.6]]]
            if o == 'flower': e = along(full, lambda i, n: rosette(step*.36, 5, 2, .05, rot=-PI/2), sp)
            else:
                def mk(i, n):
                    q = Engraving(.05)
                    for f in (-1, 1, -.5, .5, 0): q.flat(_head(step*.86, lambda u: -PI/2+f*(.75-.5*u)+f*1.3*u**3, 70)+[f*step*.16, step*.42], step*.15*_fw(.5, .55, .8), 'leaf', .95, bias=.4*(1-_T)**2, ridge=.6)
                    return q
                e = along(full, mk, sp)
            a.items += e.solid('leaf', .62, z+.02).items
    for c in cols: a.items += c.items
    a.info.update(inner=inner, outer=w/2+st, apex=-math.sqrt((R+st)**2-cx**2), step=st, jamb=jamb); return a
def pinnacle(w=2.0, h=16, z=.9, role='stone'):
    """crocketed pinnacle on a panelled buttress shaft, foot centred at 0,0, growing up"""
    a = Art(); hs = h*.50; sp = h*.36; f = lambda g, z_=z, p='bevel', b=w*.07, am=w*.07: a.add(role, g, z=z_, prof=p, bev=b, amp=am)
    f(_box(-w/2, -hs, w/2, 0)); L = lancet(w*.52, hs*.62, 1.1); L = shapely.affinity.translate(L, 0, -hs*.72); a.add(role, L, z=z-.20, prof='flat', bev=.05, amp=.02); lo = _lancet_open(w*.52, hs*.62, 1.1, w*.10, 3, .24); a.add(role, L.difference(shapely.affinity.translate(lo, 0, -hs*.72)), z=z-.12, prof='round', amp=w*.06)
    for y, k in ((0, 1.34), (-w*.24, 1.2), (-hs, 1.22)): f(_box(-w/2*k, y-w*.22, w/2*k, y), z+.06, 'round', w*.11, w*.13)
    y = -hs-w*.22; tip = y-sp; f(Polygon([[-w*.42, y], [0, tip], [w*.42, y]]), z-.02, 'bevel', w*.42, w*.42)
    e = Engraving(.05); n = max(4, int(sp/(w*.48)))
    for i in range(n):
        t = (i+.35)/n; k = w*.40*(1-.45*t); x = w*.42*(1-t)
        for s in (-1, 1): c = crocket(k, s, .05).rot(s*38).move(s*x*.96, y-sp*t); e.L += c.L
    e.L += finial(w*1.35, w*.66).move(0, tip+w*.18).L; g = Polygon([[-w*.62, y+w*.05], [0, y-w*1.25], [w*.62, y+w*.05]]); f(g, z+.10, 'bevel', w*.12, w*.10); a.add(role, foil(3, w*.24, .6, cy=y-w*.30), z=z-.1, prof='flat', amp=.0)
    a.items += e.solid('leaf', .6, z+.12).items; return a
def portal(w=10, jamb=13, acute=1.0, orders=('roll', 'leaf', 'roll', 'flower', 'roll'), step=1.05, gable=True, pinnacles=True, doors=True, steps=3):
    """complete cathedral doorway in relief: archivolts on colonnettes, traceried tympanum, crocketed gable with finial, pinnacles, panelled doors.
    Roles: 'stone','leaf' (carving), 'door','stud'. relief(p, ppcm, {'door':'bronze','stud':'gilt','*':'stone'}). doors=False leaves the opening
    empty, so the garment itself is the darkness inside."""
    a = Art(); A = archivolts(w, jamb, acute, orders, step); X = A.info['outer']; ap = A.info['apex']; W2 = w/2; z1 = .22*len(orders)
    if gable:
        y0 = -step*.4; gh = -ap+w*.62; e = 1.05; gx = X+e*.2; tri = Polygon([[-gx, y0], [0, -gh], [gx, y0]]); hole_ = lancet(w, jamb, acute); out = tri.buffer(e*.55, join_style=2, mitre_limit=8); a.add('stone', tri.difference(hole_), z=.15, prof='flat', amp=.03); a.add('stone', _band(tri, e).intersection(_box(-99, -99, 99, y0+e)), z=z1-.1, prof=ROLL(e))
        yc = ap-(gh+ap)*.40; rr = (gh+ap)*.24; a.add('stone', _band(circle(rr, 0, yc), .42), z=.3, prof=ROLL(.42)); a.add('stone', foil(3, rr-.25, .6, cy=yc), z=-.05, prof='flat', amp=.0); a.info['oculus'] = (0, yc, rr)
        ln = np.array([[-gx, y0], [0, -gh]]); v = (ln[1]-ln[0])/np.hypot(*(ln[1]-ln[0])); ln = ln+np.array([v[1], -v[0]])*e*.42
        m = along(np.stack([ln[0]*(1-t)+ln[1]*t for t in (.30, .93)]), lambda i, n: crocket(1.0, 1, .05), 1.25); m = m+m.flip()
        m.L += finial(3.6).move(0, -gh-e*.35).L; a.items += m.solid('leaf', .6, z1-.05).items
    if pinnacles:
        pw = 1.9; P = pinnacle(pw, jamb+(-ap)*1.25, z1+.05)
        for s in (-1, 1): a.items += P.move(s*(X+pw*.70), jamb).items
    a.items += A.items
    # tympanum
    r = w*.255; yc = -math.sqrt(max(.01, (acute*w-r-.2)**2-(acute*w-W2)**2))*.985; tym = lancet(w, 0, acute)
    N = rose(r, [dict(kind='eye', to=.30, foils=6), dict(kind='petals', to=.98, n=12, acute=1.2, foils=3)], .27, .40).move(0, yc)
    fl = tym.difference(circle(r+.1, 0, yc)); a.add('stone', fl, z=-.55, prof='flat', amp=.02)
    for q in _polys(fl.buffer(-.35, join_style=2, mitre_limit=3), .5): a.add('stone', _band(q, .16), z=-.5, prof='round', amp=.10)
    a.items += [Item('stone', i.rings, i.rule, i.z-.35, i.prof, i.bev, i.amp) for i in N.items if i.role != 'glass']
    a.add('stone', _box(-W2, -.1, W2, .85), z=-.35, prof='bevel', bev=.2, amp=.14); B = along(np.array([[-W2+.5, .38], [W2-.5, .38]]), lambda i, n: rosette(.30, 5, 1, .05), .95); a.items += B.solid('leaf', .5, -.25).items
    if doors:
        a.add('door', _box(-W2, .85, W2, jamb), z=-.85, prof='flat', amp=.0); dw = W2-.12; rows = max(3, int(round((jamb-.85)/(dw/2*1.05)))); ph = (jamb-1.0)/rows; pw = dw/2
        for s in (-1, 1):
            a.add('door', _box(min(s*.05, s*W2), .9, max(s*.05, s*W2), jamb), z=-.82, prof='bevel', bev=.12, amp=.08)
            for i in range(rows):
                for j in range(2):
                    x = s*(.10+pw*(j+.5)); y = .98+ph*(i+.5); hx, hy = pw/2-.13, ph/2-.13; fr = _box(x-hx, y-hy, x+hx, y+hy); a.add('door', fr.difference(fr.buffer(-.13, join_style=2)), z=-.75, prof='round', amp=.09); rr = min(hx, hy)-.24; a.add('door', _band(foil(4, rr, .55, cx=x, cy=y), .11), z=-.74, prof='round', amp=.08)
                    a.items += rosette(rr*.42, 6, 1, .05, cx=x, cy=y).solid('stud', .6, -.72).items
                    for ex in (-1, 1): a.add('stud', circle(.075, x+ex*hx*1.0+ex*.11, y-hy-.11), z=-.72, prof='round', amp=.06)
            a.add('stud', _band(circle(.42, s*.62, jamb*.56), .13), z=-.45, prof='round', amp=.10); a.add('stud', circle(.17, s*.62, jamb*.56-.44), z=-.42, prof='round', amp=.14)
        a.add('door', _box(-.13, .85, .13, jamb), z=-.7, prof='round', amp=.14)
    for k in range(steps): e = X+(2.9 if pinnacles else .5)+k*.7; a.add('stone', _box(-e, jamb+k*.62, e, jamb+(k+1)*.62), z=z1+.12+.16*k, prof='bevel', bev=.09, amp=.09)
    a.info.update(A.info); return a

# ============================================================ paisley and the bandana  (roles 'light', 'dark', 'void')
def boteh_line(h=8, curl=1.0, fat=.30):
    """centre line and half width of a paisley drop, bulb at the bottom, tip rolling to the right. curl 0 = upright drop, 1 = classic, 1.6 = hooked"""
    n = 260; C = _head(1., lambda u: -PI/2-.45*curl*np.sin(u*PI*.9)*(1-u)+curl*2.35*u**2.6, n); t = np.linspace(0, 1, n); b = .33
    w = np.where(t < b, np.sqrt(np.clip(1-((t-b)/b)**2, 0, 1)), np.clip(1-(np.maximum(t-b, 0)/(1-b))**1.55, 0, 1)**1.25); P = _ribbon(C, fat*w); s = h/(P[:, 1].max()-P[:, 1].min()); c = (P.max(0)+P.min(0))/2; return (C-c)*s, fat*w*s
def _petalshape(L, w, point=.7): return _ribbon(np.stack([0*_T, -L*_T], 1), w/2*np.sin(np.clip(_T, 0, 1)**point*PI)**.9)
def _ringpts(poly, sp, phase=0., room=.78):
    out = []; kept = []
    for q in _polys(poly):
        P = _res(np.asarray(shapely.geometry.polygon.orient(q, 1).exterior.coords), n=1200); n = max(5, int(round(_len(P)/sp))); T = _tan(P)
        from scipy.ndimage import gaussian_filter1d
        T = gaussian_filter1d(T, 6, axis=0, mode='wrap')
        for i in range(n):
            k = int(((i+phase)/n % 1)*1199)
            if kept and np.hypot(*(np.array(kept)-P[k]).T).min() < room*_len(P)/n: continue           # skip pile-ups in a narrow tip
            kept.append(P[k]); out.append((P[k], math.atan2(T[k, 1], T[k, 0]), _len(P)/n))
    return out
def _stamp(g, p, a): return _rot(g, a)+p
def bloom(r=1., n=8, cx=0, cy=0, rot=0, a=None):
    """flat printed flower: petals, dark heart, dotted eye"""
    a = a or Art(); w = 2*r*math.sin(PI/n)*.80
    for i in range(n): a.add('light', _rot(_petalshape(r, w, .62), rot+i*2*PI/n)+[cx, cy])
    for i in range(n): a.add('dark', _rot(_petalshape(r*.52, w*.34, .8)+[0, -r*.26], rot+i*2*PI/n)+[cx, cy])
    a.add('void', circle(r*.36, cx, cy)); a.add('light', circle(r*.29, cx, cy)); a.add('dark', circle(r*.19, cx, cy)); a.add('light', circle(r*.085, cx, cy)); return a
RINGS = {'classic': [('fill', 'light', 0), ('line', 'dark', .30, .055), ('petals', 'dark', .36, .62), ('line', 'dark', 1.06, .05), ('fill', 'void', 1.14), ('beads', 'light', 1.36, .13), ('fill', 'light', 1.60), ('line', 'dark', 1.70, .06)],
         'lace':    [('fill', 'light', 0), ('fill', 'void', .16), ('scallop', 'light', .16, .50), ('beads', 'light', .92, .12), ('fill', 'light', 1.16), ('fill', 'void', 1.26), ('fill', 'light', 1.36), ('petals', 'dark', 1.42, .52)],
         'simple':  [('fill', 'light', 0), ('fill', 'void', .16), ('beads', 'light', .40, .13), ('fill', 'light', .64), ('line', 'dark', .76, .06)]}
def boteh(h=8, curl=1.0, fat=.30, rings='classic', core_='sprig', fringe=True, k=None, a=None, flip=False, rot=0, cx=0, cy=0):
    """paisley drop with a full interior. rings: 'classic' | 'lace' | 'simple' or your own list of (kind, role, inset, size) in units of k
    (kinds: fill line petals beads scallop). core_: 'sprig' (stem, leaves, flower), 'nest' (a smaller drop), 'scales', None. fringe = petals outside.
    k = scale of the ornament in cm (default h/8), so big drops get richer rather than coarser if you lower it."""
    C, hw = boteh_line(h, curl, fat); k = k or h/8; body = _solid(_ribbon(C, hw)).buffer(.02*k); o = Art()
    if fringe:
        for p, g, s in _ringpts(body.buffer(.13*k), .50*k):
            o.add('light', _stamp(_petalshape(.62*k, .40*k, .6), p, g)); o.add('dark', _stamp(_petalshape(.34*k, .13*k)+[0, -.12*k], p, g))
        o.add('void', body.buffer(.13*k))
    last = body
    for r in (RINGS[rings] if isinstance(rings, str) else rings):
        q = body.buffer(-r[2]*k)
        if q.is_empty: continue
        q = _tidy(q, .05*k)
        if r[0] == 'fill': o.add(r[1], q); last = q
        elif r[0] == 'line': o.add(r[1], _band(q, r[3]*k, 1) if q.geom_type == 'Polygon' else unary_union([_band(z, r[3]*k, 1) for z in _polys(q)])); last = q
        elif r[0] == 'petals':
            for p, g, s in _ringpts(q, r[3]*k*.62):
                L = r[3]*k; o.add(r[1], _stamp(_petalshape(L*.92, L*.46, .6), p, g+PI)); o.add('light', _stamp(_petalshape(L*.52, L*.17)-[0, L*.14], p, g+PI))
        elif r[0] == 'beads':
            for p, g, s in _ringpts(q, r[3]*k*2.7): o.add(r[1], circle(r[3]*k, *p))
        elif r[0] == 'scallop':
            for p, g, s in _ringpts(q, r[3]*k): o.add(r[1], _stamp(_ribbon(_arc(0, .02*k, s*.46, 0, PI), .055*k), p, g)); o.add(r[1], circle(.075*k, *_stamp(np.array([[0, .13*k]]), p, g)[0]))
    room = last.buffer(-.16*k)
    if core_ == 'nest' and not room.is_empty:
        b = boteh(h*.46, curl, fat, 'simple', 'dot', False, k*.62); q = b.move(*(C[95]-[0, h*.03])); o.add('void', last.buffer(-.05*k)); o.items += q.items
        for p, g, s in _ringpts(last.buffer(-.46*k), .42*k): p_ = Point(p); o.add('light', circle(.10*k, *p)) if b.geom('light').buffer(.2*k).disjoint(shapely.affinity.translate(p_, *(-(C[95]-[0, h*.03])))) else None
    elif core_ == 'dot': c = C[80]; o.add('dark', circle(max(.1, .5*k), *c)); o.add('light', circle(.26*k, *c))
    elif core_ == 'scales' and not room.is_empty:
        x0, y0, x1, y1 = room.bounds; s = .62*k; row = 0; o.add('dark', room)
        for y in np.arange(y0-s, y1+s, s*.55):
            for x in np.arange(x0-s, x1+s, s)+(row % 2)*s/2:
                g = circle(s*.50, x, y).intersection(room)
                if not g.is_empty: o.add('dark', circle(s*.56, x, y).intersection(room)); o.add('light', g); o.add('dark', circle(s*.17, x, y+s*.18).intersection(room))
            row += 1
    elif core_ == 'sprig':
        S = C[18:225]; ok = [i for i in range(len(S)) if room.contains(Point(S[i]))]
        if len(ok) > 30:
            S = S[ok[0]:ok[-1]]; T = _tan(S); o.add('dark', _ribbon(S, .055*k*np.linspace(1.3, .7, len(S)))); L = _len(S); n = max(3, int(L/(.62*k)))
            for i in range(1, n):
                j = int(i/n*(len(S)-1)); a0 = math.atan2(T[j, 1], T[j, 0])+PI/2; wd = room.exterior.distance(Point(S[j])) if room.geom_type == 'Polygon' else .3*k
                for sg in (-1, 1): l = min(1.25*k, wd*1.02); D = _head(l, lambda u: -PI/2+sg*(.95-.5*u), 70); o.add('dark', _stamp(_ribbon(D, l*.17*np.sin(_T**.75*PI)), S[j], a0)); o.add('light', _stamp(_ribbon(D[14:58], l*.045*np.sin(np.linspace(0, PI, 44))), S[j], a0)) if l > .5*k else None
            bloom(.80*k, 7, *S[int(len(S)*.13)], a=o); [setattr(i, 'role', {'light': 'dark', 'dark': 'light'}.get(i.role, 'light')) for i in o.items[-18:]]
    if flip: o = o.flip()
    if rot: o = o.rot(rot)
    o = o.move(cx, cy)
    if a is None: return o
    a.items += o.items; return a
def fillers(region, avoid, rmin=.09, rmax=.32, gap=.12, n=4000, seed=1, mirror=None):
    """horror vacui: pack the empty ground of `region` with dots, rings and tiny flowers that respect `avoid`. mirror=f(xy) keeps a symmetry."""
    r = np.random.default_rng(seed); x0, y0, x1, y1 = region.bounds; X = r.uniform((x0, y0), (x1, y1), (n, 2)); X = X[shapely.contains_xy(region, X[:, 0], X[:, 1])]; shapely.prepare(avoid)
    d = np.minimum(shapely.distance(avoid, shapely.points(X)), shapely.distance(region.boundary, shapely.points(X))); a = Art(); P = np.zeros((0, 2)); R = np.zeros(0)
    for i in np.argsort(-np.minimum(d, rmax+gap)):
        q = min(d[i]-gap, rmax)
        if len(P): q = min(q, (np.hypot(*(P-X[i]).T)-R).min()-gap)
        if q < rmin: continue
        pts = [X[i]]
        if mirror is not None:
            m = np.asarray(mirror(X[i])); g = np.hypot(*(m-X[i]))
            if g < 1e-6: pass
            elif g < 2*q+gap:
                if g < q*.8: pts = [(X[i]+m)/2]
                else: continue
            else: pts.append(m)
        for p in pts:
            P = np.r_[P, [p]]; R = np.r_[R, q]
            if q > .24: bloom(q, 6, *p, rot=.3, a=a)
            elif q > .17: a.add('light', circle(q, *p)); a.add('dark', circle(q*.48, *p))
            else: a.add('light', circle(q*.82, *p))
    return a
def bandana_quarter(w=26, k=1., seed=3):
    """one quarter of a bandana: corner of the cloth at (0,0), centre of the cloth at (w,w), symmetrical about its diagonal.
    k = scale of the small ornament. `bandana()` mirrors it into the whole square."""
    q = Art(); sw = lambda a: a.map(lambda P: P[:, ::-1].copy()); m = k*.5; both = lambda a: (q.items.extend(a.items), q.items.extend(sw(a).items)); box_ = lambda a, b, c, d: _box(a, b, c, d)
    def L(d, t, role='light'): q.add(role, _box(d, d, w, w).difference(_box(d+t, d+t, w+9, w+9)).intersection(_box(0, 0, w, w)))
    L(.55*k, .16*k); L(.92*k, .07*k); b0, b1 = 1.45*k, 4.25*k; L(b0-.22*k, .10*k); L(b1+.12*k, .10*k); L(b1+.40*k, .22*k)
    # running border: small drops nose to tail with blooms between
    n = max(2, round((w-b1)/(3.1*k))); sp = (w-b1)/n; mid = (b0+b1)/2; t = Art()
    for i in range(n):
        x = b1+sp*(i+.5)-.1*k; boteh(2.15*k, 1.15, .30, 'simple', 'dot', False, .34*k, a=t, rot=90, cx=x+.05*k, cy=mid+.06*k, flip=False)
        if i: bloom(.42*k, 6, b1+sp*i-.0, mid+.55*k, a=t); bloom(.30*k, 6, b1+sp*i, mid-.62*k, a=t)
    both(t); bloom(1.05*k, 10, mid, mid, a=q)
    F = w-b1-.75*k; e = b1+.75*k; s = F/21.; at = lambda x, y: np.array([e+x*F, e+y*F]); edge = _box(e, e, w-.12*k, w-.12*k); occ = []
    sil = lambda a: unary_union([_solid(r) for i in a.items if i.role != 'void' for r in i.rings if len(r) > 3])
    def put(make, c, size, pair=True, gap=.22):                       # shrink a motif until it clears its neighbours, its own mirror image and the border
        for _ in range(26):
            a = make(size).move(*c); g = sil(a).buffer(gap*k/2); m = shapely.transform(g, lambda P: P[:, ::-1])
            if edge.contains(g) and all(g.disjoint(o) for o in occ) and (not pair or g.disjoint(m)): break
            size *= .955
        occ.append(g); q.items += a.items
        if pair: occ.append(m); q.items += sw(a).items
    put(lambda z: bloom(z, 12, rot=.13), at(.085, .085), 1.9*s, False); put(lambda z: boteh(z, 1.2, .29, 'classic', 'sprig', True, z*.095, rot=-24), at(.245, .485), 12.2*s)
    put(lambda z: bloom(z, 10), at(.345, .345), 1.5*s, False)
    c0 = np.array([w, w]); bl = Art()
    for i in range(7): t_ = i*PI/12; bl.add('light', circle(.13*s, *(c0-3.05*s*np.array([math.cos(t_), math.sin(t_)]))))
    for a_ in (0, PI/6, PI/3, PI/2): bl.items += Art().add('light', _petalshape(3.3*s, 1.45*s, .62)).add('void', _petalshape(2.75*s, 1.0*s, .62)-[0, .2*s]).add('light', _petalshape(2.0*s, .6*s, .62)-[0, .45*s]).add('dark', _petalshape(1.2*s, .22*s, .7)-[0, .8*s]).rot(math.degrees(a_)-90).move(*(c0-3.45*s*np.array([math.cos(a_), math.sin(a_)]))).items
    bloom(2.6*s, 12, w, w, a=bl); [bloom(.62*s, 7, *(c0-5.4*s*np.array([math.cos(a_), math.sin(a_)])), a=bl) for a_ in (PI/12, PI/4, 5*PI/12)]
    q.items += bl.items; occ.append(sil(bl).buffer(.1*k))
    u = lambda deg, r: c0-r*F*np.array([math.cos(math.radians(deg)), math.sin(math.radians(deg))])
    put(lambda z: boteh(z, 1.1, .30, 'lace', 'nest', True, z*.088, rot=-8), at(.19, .87), 8.2*s); put(lambda z: boteh(z, 1.0, .30, 'classic', 'scales', True, z*.125, rot=-66), u(24, .485), 6.6*s)
    put(lambda z: boteh(z, .55, .30, 'simple', 'sprig', True, z*.15, rot=-45), u(45, .60), 4.6*s, False)
    field = _box(b1+.95*k, b1+.95*k, w+2, w+2); occ = sil(q)
    f = fillers(field, occ.buffer(.02), .09*k, .46*s, .15*k, 9000, seed, lambda p: p[::-1]); q.items += f.items; bd = _box(b1, b0, w, b1); f2 = fillers(bd, occ, .08*k, .2*k, .13*k, 1500, seed); both(f2)
    q._box = (0, 0, w, w); return q
def bandana(w=52, k=1., seed=3):
    """whole bandana, w x w cm, centred on 0,0. Print it with b.render(ppcm, {'light': ink, 'dark': second ink}); the cloth shows through the rest"""
    h = w/2; q = bandana_quarter(h, k, seed).move(-h, -h); a = Art()
    for fx, fy in ((1, 1), (-1, 1), (1, -1), (-1, -1)): a.items += q.map(lambda P: P*[fx, fy]).items
    a._box = (-h, -h, h, h); return a

# ============================================================ wreaths, thorns, rope, cloth (all Engravings)
def _leafat(e, p, a, L, w, kind='laurel', bend=0., tag='leaf'):
    C = _head(L, lambda u: a+bend*u, 70)+p
    if kind == 'oak': hw = w*np.sin(np.clip(_T*1.02, 0, 1)**1.25*PI)**.55*(.70+.30*np.cos((_T*3.6-.30)*2*PI))*(.35+.65*np.clip(_T*2.2, 0, 1)); hw = np.maximum(hw, w*.10*(1-_T))
    elif kind == 'olive': hw = w*.62*np.sin(_T**.9*PI)**.9
    else: hw = w*np.sin(_T**.82*PI)**.95
    e.flat(C, hw, tag, .9, bias=.35*(1-_T)**2-.02, ridge=.85); q = _res(C[:66], step=e.pitch*.5); st = _Stroke(q, 0*q, 0., e.pitch*.75, e.pitch*.75); k = np.linspace(1.3, .4, len(q)); st.w0 = st.w1 = e.pitch*.72*k; e.L[-1][1].append(st)
    if kind == 'oak':
        for j in range(1, 4):
            for s in (-1, 1): i = int((.12+.21*j)*69); v = _head(w*.72*(1.05-.12*j), lambda u: a+bend*i/69+s*(.95-.35*u), 24)+C[i]; k = np.linspace(1, .2, 24); t = _Stroke(v, 0*v, 0., 0, 0); t.w0 = t.w1 = e.pitch*.6*k; e.L[-1][1].append(t)
def spray(path, kind='laurel', size=2.0, spacing=.55, berries=True, pitch=.05, e=None, seed=2):
    """leafy branch along a curve, base to tip. kind 'laurel' | 'olive' | 'oak' (with acorns). size = leaf length cm"""
    e = e or Engraving(pitch); r = np.random.default_rng(seed); P = _res(path, n=800); L = _len(P); T = _tan(P); n = max(2, int(L/(size*spacing))); stem = size*.055; w = size*(.17 if kind != 'oak' else .27)
    for i in range(n, -1, -1):                                       # tip first so every leaf tucks under the next
        k = int(min(1, i/n)*799); a = math.atan2(T[k][1], T[k][0]); z = 1-.28*(i/n)**2
        if i == n: _leafat(e, P[k], a, size*z, w*z, kind); continue
        for s in (-1, 1): j = r.normal(0, .05); _leafat(e, P[k], a+s*(.62+j), size*z*(1+j), w*z, kind, -s*.35)
        if kind != 'oak' or i % 2: _leafat(e, P[k], a+r.normal(0, .16), size*.92*z, w*z, kind, r.normal(0, .12))
        if berries and i % (2 if kind != 'oak' else 3) == 1:
            for s in ((-1, 1) if kind != 'oak' else (1 if i % 2 else -1,)):
                q = P[k]+_rot(np.array([[size*.34, 0]]), a+s*1.25)[0]
                if kind == 'oak': acorn(size*.62, e, *q, rot=math.degrees(a)+90+s*62)
                else: rr = size*.085; d = np.linspace(-1, 1, 36); e.flat(np.stack([P[k]*(1-t)+q*t for t in np.linspace(0, 1, 20)]), stem*.35, 'stem'); e.flat(q+np.stack([rr*d, 0*d], 1), rr*np.sqrt(1-d*d), 'berry', 1.)
        e.flat(P[max(0, k-int(799/n*1.0)):k+2], stem, 'stem', 1.) if k > 4 else None
    return e
def acorn(size=1.2, e=None, cx=0, cy=0, rot=0, pitch=.05):
    """acorn pointing up"""
    e = e or Engraving(pitch); q = Engraving(e.pitch); t = _T; q.flat(np.stack([0*t, -size*(.30+.62*t)], 1), size*.25*np.clip(1-np.clip((t-.25)/.75, 0, 1)**2.4, 0, 1)**.6, 'nut', 1., bias=.25*(1-t)**3); q.flat(np.stack([0*t, -size*(.90+.13*t)], 1), size*.03*(1-t), 'nut')
    d = np.linspace(-1, 1, 50); q.flat(np.stack([size*.30*d, 0*d-size*.30+size*.03*d*d], 1), size*.17*np.sqrt(np.clip(1-np.abs(d)**2.6, 0, 1)), 'cup', 1., bias=.25)
    for y in (-.09, -.03, .03, .09): x = np.linspace(-.27, .27, 40)*(1-abs(y)*1.4); v = np.stack([size*x, size*(-.30+y+.03*np.cos(x*9))], 1); q.L[-1][1].append(_Stroke(v, 0*v, 0., e.pitch*.6, e.pitch*.6))
    q.flat(np.stack([size*.05*t**2, size*(-.16+.24*t)], 1), size*.035, 'stem'); e.L += q.rot(rot).move(cx, cy).L; return e
def wreath(r=8, kind='laurel', size=2.4, gap=24, pitch=.05, tie=True, seed=2):
    """two mirrored branches rising from a tied foot. gap = opening at the top in degrees"""
    a1 = -PI/2+math.radians(gap/2); P = _arc(0, 0, r, PI/2+.02, a1, 500); e = spray(P, kind, size, pitch=pitch, seed=seed); e = e+e.flip()
    if tie:
        d = np.linspace(-1, 1, 40)
        for s in (-1, 1): e.flat(_head(size*1.35, lambda u: PI/2-s*(.35+.75*u-.9*u*u), 70)+[0, r], size*.10*(1+.5*_T), 'ribbon', .6, bias=.35*np.abs(np.sin(_T*5)))
        for s in (-1, 1): t = np.linspace(0, 2*PI, 90); q = np.stack([s*size*.95*np.sin(t/2)**1.0*np.cos((t-PI)/2*.55)*1.0, -size*.34*np.sin(t)], 1); e.flat(q+[0, r], size*.10, 'ribbon', .7, bias=.25*np.cos(t/2)**4)
        e.flat(np.stack([size*.17*d, 0*d+r], 1), size*.15*np.sqrt(np.clip(1-d**4, 0, 1)), 'ribbon', 1.)
    e.info['r'] = r; return e
def thorns(path, strands=2, w=.22, amp=.38, wave=3.2, spike=1.0, every=1.0, pitch=.05, seed=4, closed=None, gnarl=.10):
    """thorn cane(s) twisted along a curve, thorns alternating and curving forward. strands 1-4, w = cane half-width-ish cm, amp = how far they weave,
    wave = length of one twist, spike = thorn length, every = spacing. A closed path makes a crown."""
    r = np.random.default_rng(seed); e = Engraving(pitch); P = _res(path, step=pitch*.8); closed = np.hypot(*(P[0]-P[-1])) < w*3 if closed is None else closed; L = _len(P); n = len(P); N = _nor(P); s = np.linspace(0, L, n)
    if closed: N[0] = N[-1] = (N[1]+N[-2])/2; wave = L/max(1, round(L/wave))
    segs = []; ns = np.interp(s, np.linspace(0, L, int(L/.7)+2), r.normal(0, gnarl*w, int(L/.7)+2))
    for k in range(strands):
        ph = 2*PI*k/strands; f = 2*PI*s/wave+ph; C = P+N*(amp*np.sin(f)+ns)[:, None] if strands > 1 else P+N*(amp*.6*np.sin(f)+ns)[:, None]; dep = np.cos(f); hw = w*(.88+.16*np.sin(s*2.3+k)+.22*np.exp(-((s/every+k*.5) % 1-.5)**2/.012))
        if not closed: hw = hw*np.clip(np.minimum(s, L-s)/(1.2*spike)+.25, 0, 1)
        cut = np.flatnonzero(np.diff(np.sign(dep))); cut = [0]+list(cut)+[n-1]
        for a, b in zip(cut[:-1], cut[1:]):
            if b-a < 6: continue
            z = dep[(a+b)//2]; a_, b_ = max(0, a-3), min(n, b+4); segs.append((z if strands > 1 else 0, 'cane', C[a_:b_], hw[a_:b_], np.clip(.42-.55*np.abs(dep[a_:b_]), 0, 1)*(z < 0)+.04))
        m = int(L/every)
        for i in range(m):
            x = (i+.5+.5*k/strands+r.normal(0, .06))/m*L; j = int(np.clip(x/L*(n-1), 5, n-6)); T = _tan(C[j-4:j+5])[4]; sg = 1 if i % 2 else -1; a = math.atan2(T[1], T[0]); l = spike*r.uniform(.78, 1.15); R_ = np.array([-T[1], T[0]])*sg
            D = _head(l, lambda u: a+sg*(1.42-.62*u**1.3), 60)+C[j]+R_*w*.30; h = np.linspace(0, 1, 60); segs.append((dep[j]+.02 if strands > 1 else .02, 'thorn', D, w*.95*(1-h)**1.35*(1+.5*np.exp(-(h/.10)**2)), .28*(1-h)**3))
    for z, tag, C, hw, b in sorted(segs, key=lambda q: q[0]): e.flat(C, hw, tag, 1., bias=b)
    return e
def rope(path, w=.5, lay=1.1, pitch=.05, e=None, tag='rope'):
    """laid rope (three-strand look). w = full thickness cm, lay = strand pitch / thickness"""
    e = e or Engraving(pitch); P = _res(path, n=3000); L = _len(P); N = _nor(P); T = _tan(P); st = w*lay*.52; m = int(L/st); q = np.linspace(-1, 1, 44); r = w/2; s0 = np.linspace(0, L, 3000)
    ip = lambda s: (np.stack([np.interp(s, s0, P[:, k]) for k in (0, 1)], 1), np.stack([np.interp(s, s0, N[:, k]) for k in (0, 1)], 1))
    for i in range(m+1):
        s = np.clip((i)*st+q*w*.62*lay, 0, L); y = r*np.sin(q*PI/2)*.86; c, nn = ip(s); e.flat(c+nn*y[:, None], st*.60*np.clip(1-np.abs(q)**4*.75, 0, 1), tag, 1., bias=.45*np.abs(q)**4)
    return e
def tassel(h=5, w=1.6, pitch=.05, threads=17, seed=1):
    """cord tassel hanging from 0,0"""
    e = Engraving(pitch); r = np.random.default_rng(seed); hd = h*.24; d = np.linspace(-1, 1, 50)
    for row in (0, 1):
        n = threads-row*3
        for i in sorted(range(n), key=lambda i: -abs(i-(n-1)/2)):
            f = (i/(n-1)*2-1); x0 = f*w*.30; x1 = f*w*(.62-.08*row)+r.normal(0, w*.02); L = h-hd; t = _T; C = np.stack([x0+(x1-x0)*t**.75+w*.02*np.sin(t*7+i), hd+L*t*(1-.05*f*f+r.normal(0, .012)-.03*row)], 1); e.flat(C, w*.055*(1-.25*(t > .97)), 'thread', 1., bias=.45*np.exp(-t*7)+.18*(row == 0)+.12*abs(f))
    for y, rx, ry in ((hd*.98, .36, .10), (hd*1.16, .33, .06)): e.flat(np.stack([w*rx*d, 0*d+y], 1), w*ry*np.sqrt(np.clip(1-d**6, 0, 1)), 'band')
    H = Engraving(pitch); H.flat(np.stack([0*_T, hd*(.12+.86*_T)], 1), w*.40*np.sin(np.clip(_T*.93+.05, 0, 1)*PI)**.6, 'head', 1., dens=1.0); e.L += H.L; e.flat(np.stack([w*.13*d, 0*d+hd*.12], 1), w*.07*np.sqrt(np.clip(1-d**6, 0, 1)), 'band'); return e
def banner(w=20, h=2.6, arch=2.0, tail=5.0, drop=.42, pitch=.05, notch=.9, trim=True):
    """ribbon scroll: arched front panel, folded behind, fishtail ends. arch > 0 bows up, < 0 smiles. Leaves the panel clean for lettering:
    info['text'] is the centre line to set type on (left to right), info['text_h'] the clear height."""
    e = Engraving(pitch); x = np.linspace(-w/2, w/2, 200); y = arch*(2*x/w)**2-arch/2; H = h; dr = drop*h*np.sign(arch or 1)
    def panel(P, tag, d0, d1, n0=0., n1=0., tone=0.):                 # P mid line; d0,d1 darkness at its ends; n0,n1 notch depth
        P = _res(P, n=max(30, int(_len(P)/(pitch*.45)))); L = _len(P); u = np.linspace(0, L, len(P)); T = _tan(P); top, bot = P-[0, H/2], P+[0, H/2]; ring = np.r_[top, ([P[-1]-T[-1]*n1] if n1 else np.zeros((0, 2))), bot[::-1], ([P[0]+T[0]*n0] if n0 else np.zeros((0, 2)))]
        st = []; m = int(H/pitch); g = lambda q, d: d*np.exp(-(q/(H*.42))**1.3)
        for j in range(1, m):
            v = 2*j/m-1; a, b = n0*(1-abs(v)), L-n1*(1-abs(v)); k = (u >= a) & (u <= b); jit = 1+.16*math.sin(j*2.4)+.10*math.sin(j*5.1)
            if k.sum() < 5: continue
            st.append(_Stroke(P[k]+[0, v*H/2], 0*P[k], (g(u[k]*jit, d0)+g((L-u[k])*jit, d1)+tone), 0, .94, np.full(k.sum(), H/m)))
        if trim:
            for v in (-.80, .80): a, b = n0*(1-abs(v)), L-n1*(1-abs(v)); k = (u > a+.0) & (u < b-.0); q = P[k]+[0, v*H/2]; st.append(_Stroke(q, 0*q, 0., pitch*.8, pitch*.8))
        R = np.r_[ring, ring[:1]]; N = _nor(R)*(-np.sign(_area(ring))); e.L.append((ring, [_Stroke(R, N*.9, .12, pitch*.42, pitch*1.1)]+st, tag, 1.))
    sl = arch*4/w
    for s in (-1, 1):
        E = np.array([s*w/2, y[-1]]); f = h*.95                        # the fold: back piece returns inward, then the tail runs out behind it
        inn = E+np.array([-s*f, dr*1.25-sl*f*.35]); o_ = inn+np.array([s*tail, (sl*.55)*tail+dr*.35]); t = np.linspace(0, 1, 80)[:, None]
        tl = inn*(1-t)+o_*t+np.stack([0*t[:, 0], -.22*h*np.sin(t[:, 0]*PI*1.5)], 1); tl = tl if s > 0 else tl[::-1]
        panel(tl, 'tail', .9 if s > 0 else .0, .0 if s > 0 else .9, notch*h*.55 if s < 0 else 0, notch*h*.55 if s > 0 else 0, .06)
        bk = E*(1-t)+inn*t+np.stack([0*t[:, 0], .06*h*np.sin(t[:, 0]*PI)], 1); bk = bk if s < 0 else bk[::-1]; panel(bk, 'back', .75, .75, tone=.55)
    panel(np.stack([x, y], 1), 'front', .62, .62); e.info['text'] = np.stack([x, y], 1)[12:-12]; e.info['text_h'] = h*.62; return e
def mantling(w=22, h=18, pitch=.055, layers=3):
    """heraldic cloth torn into acanthus, pouring from a helm at 0,0 down both sides"""
    e = Engraving(pitch)
    S = [([(.02, .06), (.13, .16), (.22, .34), (.20, .56), (.11, .72), (.13, .90), (.24, .93)], .150), ([(.02, 0), (.20, .02), (.36, .18), (.38, .42), (.30, .60), (.36, .74), (.46, .70)], .150), ([(.02, -.05), (.18, -.17), (.36, -.12), (.47, .05), (.47, .24), (.41, .34)], .125)][:layers]
    for pts, k in S: P = spline(np.array(pts)*[w, h], .05); acanthus_leaf(P, k*w, 'both', max(4, round(_len(P)/(k*w)/.80)), 7, pitch, 'mantle', e, .8, .45, fat=1.12)
    return e+e.flip()
def sunburst(r0=3, r1=9, n=24, style='alternate', span=(0, 360), pitch=.055, wave=.16, fat=1.0, short=.72):
    """engraved sun rays. style 'straight', 'flame', 'alternate' (straight + flame), 'lance' (long and short). span in degrees, 0 = right, clockwise;
    span=(180, 360) is a rising half sun. Rays are faceted: light side, dark side."""
    e = Engraving(pitch); a0, a1 = map(math.radians, span); full = abs(span[1]-span[0]) >= 359; it = []
    for i in range(n if full else n+1):
        a = a0+(a1-a0)*i/n-(PI/2 if full else 0); alt = i % 2; fl = style == 'flame' or (style == 'alternate' and alt); R = r1*(short if alt and style in ('lance', 'alternate') else 1); L = R-r0; w = r0*math.tan((a1-a0)/n/2)*1.06*fat; t = np.linspace(0, 1, 160); y = wave*L*.35*np.sin(t*PI*2.6)*t**.8 if fl else 0*t
        it.append((alt, _rot(np.stack([r0+L*t, y], 1), a), w*(1-t)**(.62 if fl else 1.0)*(1+.55*np.sin(t*PI)*(.8 if fl else .0)), .30*np.exp(-t*6)))
    for alt, C, hw, b in sorted(it, key=lambda q: -q[0]): e.flat(C, hw, 'ray', .95, bias=b, ridge=1.)
    return e
def rays(w, h, n=24, cx=0, cy=0, duty=.5, r0=0, twist=0.):
    """flat poster rays filling a w x h box from a point. Roles 'a' and 'b'"""
    b = _box(-w/2, -h/2, w/2, h/2); R = math.hypot(w, h)*1.3; a = Art().add('b', b); g = []
    for i in range(n): c = 2*PI*i/n; k = PI/n*2*duty; q = np.linspace(0, 1, 40 if twist else 2)[:, None]; l = lambda z: np.c_[np.cos(z+twist*q), np.sin(z+twist*q)]*(r0+(R-r0)*q)+[cx, cy]; g.append(Polygon(np.r_[l(c-k/2), l(c+k/2)[::-1]]).buffer(0))
    a.add('a', unary_union(g).intersection(b)); return a.crop(-w/2, -h/2, w/2, h/2)
def feather(spine, width=1.6, clumps=13, pitch=.05, e=None, splits=2, seed=3, tag='vane'):
    """quill feather from a spine curve (quill end first). width = reach of the vane each side; splits = natural breaks in the vane"""
    e = e or Engraving(pitch); r = np.random.default_rng(seed); S = _res(spine, n=500); L = _len(S); T = _tan(S); th = np.unwrap(np.arctan2(T[:, 1], T[:, 0])); br = {(int(r.integers(3, clumps-2)), int(r.choice([-1, 1]))) for _ in range(splits)}
    for i in range(clumps, -1, -1):
        t = .17+.80*i/clumps; j = int(t*499)
        for s in (-1, 1):
            W = width*(.55+.45*math.sin(PI*min(1, (t-.10)*1.05)**.8))*(1. if s > 0 else .74)*(1-.55*max(0, t-.75)/.25); op = .22 if (i, s) in br else 0; a = .92-.52*t+op; l = W/math.sin(a)*(.92 if op else 1)
            C = _head(l, lambda u: th[j]+s*(a-.42*u**1.5), 70)+S[j]; e.flat(C, L/clumps*.46*np.interp(_T, [0, .1, .6, .9, 1], [.35, .85, 1.0, .62, .06]), tag, .55, bias=.42*(1-_T)**3+(.16 if s > 0 else .02), dens=1.15)
    for k in range(7):                                                # loose down at the foot of the vane
        for s in (-1, 1): j = int((.10+.012*k)*499); C = _head(width*(.35+.07*k), lambda u: th[j]+s*(1.5-1.1*u+.6*math.sin(k*2.1)*u*u), 70)+S[j]; e.flat(C, pitch*.55*(1-_T*.8), 'down', 1., lines=False)
    e.flat(S, width*.055*np.interp(np.linspace(0, 1, 500), [0, .03, .15, 1], [.55, 1.25, 1.15, .22]), 'quill', 1., bias=.02); return e
def scales(w=16, h=16, size=1.4, kind='round', pitch=.055, jitter=.0):
    """overlapping scales filling w x h (crop is set). kind 'round' | 'point' | 'feather'. Cast it in silver for hide or roof-tile armour."""
    e = Engraving(pitch); r = np.random.default_rng(1); dy = size*.62; ny = int(h/dy)+3; nx = int(w/size)+3; t = _T
    for j in range(ny, -2, -1):
        for i in range(-1, nx):
            x = -w/2+(i+(j % 2)/2)*size; y = -h/2+(j-1)*dy; hw = {'round': np.sqrt(np.clip(1-np.clip((t-.45)/.55, 0, 1)**2, 0, 1)), 'point': np.clip(1-np.clip((t-.42)/.58, 0, 1)**1.7, 0, 1), 'feather': np.sin(np.clip(t*.9+.1, 0, 1)**.7*PI)**.6}[kind]*size*.51
            C = np.stack([0*t+x, y-size*.35+size*1.30*t], 1); e.flat(C, hw, 'scale', .85, bias=.75*np.exp(-((t-.0)/.42)**2), ridge=0. if kind == 'round' else .8)
    e.info['crop'] = (-w/2, -h/2, w/2, h/2); return e

# ============================================================ shields and heraldic fields
def shield(kind='heater', w=10):
    """shield outline as a shapely polygon, width w, centred. 'heater', 'tournament' (lance notch), 'twelve' (Meridian's twelve sides), 'swiss' (scooped top)"""
    if kind == 'heater': P = _archpath(w, 1.08)*[1, -1]; g = Polygon(np.r_[P[::-1], [[-w/2, -w*.26], [w/2, -w*.26]]])
    elif kind == 'swiss': P = _archpath(w, 1.0)*[1, -1]; t = np.linspace(0, 1, 60)[:, None]; dip = lambda a, b: np.array(a)*(1-t)+np.array(b)*t+np.c_[0*t, np.sin(t*PI)*w*.07]; g = Polygon(np.r_[P[::-1], dip([-w/2, -w*.30], [0, -w*.27]), dip([0, -w*.27], [w/2, -w*.30])])
    elif kind == 'tournament':
        top = spline([(-w*.30, -w*.62), (0, -w*.575), (w*.25, -w*.60), (w*.5, -w*.66)], .05); rt = spline([(w*.5, -w*.66), (w*.445, -w*.25), (w*.47, w*.15), (w*.34, w*.50), (0, w*.70)], .05); lf = spline([(0, w*.70), (-w*.34, w*.50), (-w*.47, w*.15), (-w*.445, -w*.12), (-w*.5, -w*.30)], .05)
        n = _arc(-w*.40, -w*.44, w*.135, PI*.86, -PI*.36, 80); g = Polygon(np.r_[top, rt[1:], lf[1:], n]).buffer(0)
    else: a = np.arange(12)*PI/6+PI/12; g = Polygon(np.stack([np.cos(a), np.sin(a)], 1)*w/2/math.cos(PI/12))
    b = g.bounds; return shapely.affinity.translate(g, -(b[0]+b[2])/2, -(b[1]+b[3])/2)
def heraldic(kind, poly, n=6, angle=45):
    """fill a polygon with a heraldic field in roles 'a' and 'b'. kinds: barry (n bars), paly, bendy, chequy (n across), lozengy, gyronny (n wedges, use 12),
    vair (n bells across), scaly"""
    x0, y0, x1, y1 = poly.bounds; W, H = x1-x0, y1-y0; cx, cy = (x0+x1)/2, (y0+y1)/2; g = []; s = W/n
    if kind == 'barry': g = [_box(x0, y0+H/n*(i+.5)*1.0, x1, y0+H/n*(i+1)) for i in range(n)]
    elif kind == 'paly': g = [_box(x0+s*(i+.5), y0, x0+s*(i+1), y1) for i in range(n)]
    elif kind == 'bendy': R = math.hypot(W, H); s = R/n; g = [shapely.affinity.rotate(_box(cx-R, cy-R/2+s*i, cx+R, cy-R/2+s*(i+.5)), angle, origin=(cx, cy)) for i in range(n)]
    elif kind == 'chequy': g = [_box(x0+s*i, y0+s*j, x0+s*(i+1), y0+s*(j+1)) for i in range(n) for j in range(int(H/s)+2) if (i+j) % 2]
    elif kind == 'lozengy': h = s*1.5; g = [Polygon([(x, y-h/2), (x+s/2, y), (x, y+h/2), (x-s/2, y)]) for i in range(-1, n+2) for j in range(-1, int(H/h)+3) for x, y in [(cx+(i-n/2)*s, cy+(j-int(H/h/2)-1)*h)]]
    elif kind == 'gyronny': R = W+H; g = [Polygon([(cx, cy), (cx+R*math.cos(a), cy+R*math.sin(a)), (cx+R*math.cos(a+2*PI/n), cy+R*math.sin(a+2*PI/n))]) for i in range(0, n, 2) for a in [i*2*PI/n-PI/2]]
    elif kind == 'scaly': dy = s*.5; out = Art(); out.add('b', poly); [out.add(q, circle(z, x0+(i+(j % 2)/2)*s, y0+j*dy-dy).intersection(poly)) for j in range(int(H/dy)+4, -1, -1) for i in range(-1, n+2) for q, z in (('b', s*.50), ('a', s*.42))]; return out
    elif kind == 'vair':
        h = s*1.15; bell = np.array([(-.5, .5), (-.5, .30), (-.30, .10), (-.30, -.18), (0, -.5), (.30, -.18), (.30, .10), (.5, .30), (.5, .5)])
        sm = np.r_[[[-.5, .5]], spline([(-.5, .5), (-.44, .26), (-.27, .06), (-.24, -.22), (0, -.5)], .02), spline([(0, -.5), (.24, -.22), (.27, .06), (.44, .26), (.5, .5)], .02)]
        g = [Polygon(sm*[s, h]+[x0+s*(i+.5*(j % 2)), y0+h*(j+.5)]).buffer(0) for i in range(-1, n+2) for j in range(int(H/h)+2)]
    return Art().add('b', poly).add('a', unary_union(g).intersection(poly))

# ============================================================ repeats
def repeat(motif, w, h, layout='halfdrop'):
    """turn a motif (Art, centred on 0,0) into ONE seamless repeat. layout: 'grid', 'halfdrop' (tile is 2w x h), 'brick' (w x 2h), 'mirror' (2w x 2h).
    Overhanging parts wrap round. Feed the rendered tile to `cover`, or use `spread` for vector coverage."""
    W, H = {'grid': (w, h), 'halfdrop': (2*w, h), 'brick': (w, 2*h), 'mirror': (2*w, 2*h)}[layout]; at = {'grid': [(0, 0, 1, 1)], 'halfdrop': [(0, 0, 1, 1), (w, h/2, 1, 1)], 'brick': [(0, 0, 1, 1), (w/2, h, 1, 1)], 'mirror': [(0, 0, 1, 1), (w, 0, -1, 1), (0, h, 1, -1), (w, h, -1, -1)]}[layout]
    b = motif.box; a = Art(); mx, my = max(-b[0], b[2]), max(-b[1], b[3])
    for x, y, sx, sy in at:
        m = motif.map(lambda P: P*[sx, sy]) if (sx, sy) != (1, 1) else motif
        for i in range(-int((x+mx)/W)-1, int((W-x+mx)/W)+2):
            for j in range(-int((y+my)/H)-1, int((H-y+my)/H)+2):
                X, Y = x+i*W, y+j*H
                if X+mx > 0 and X-mx < W and Y+my > 0 and Y-my < H: a.items += m.move(X, Y).items
    a._box = (0, 0, W, H); a.info['tile'] = (W, H); return a
def cover(tile_img, w_px, h_px, tile_w_px=None, dx=0, dy=0, rot=0):
    """flood a w_px x h_px canvas with a seamless tile image; tile_w_px rescales the repeat (may be fractional), rot in degrees"""
    H, W = tile_img.shape[:2]; k = W/(tile_w_px or W); y, x = np.mgrid[0:h_px, 0:w_px].astype(np.float32)+.5; c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); x -= dx; y -= dy
    if k > 1.5: tile_img = core.resize(tile_img, W/k, H/k); H, W = tile_img.shape[:2]; k = W/tile_w_px
    p = tile_img.copy(); p[..., :3] *= p[..., 3:]; p = cv2.copyMakeBorder(p, 2, 2, 2, 2, cv2.BORDER_WRAP); r = cv2.remap(p, ((x*c+y*s)*k-.5) % W+2, ((-x*s+y*c)*k-.5) % H+2, cv2.INTER_LINEAR); r[..., :3] /= np.maximum(r[..., 3:], 1e-5); return np.clip(r, 0, 1)
def damask(w=7, h=20, pitch=.06):
    """palace damask: ogival leafy frames round a flowering palmette. Returns the Engraving of one motif made for
    repeat(m.finish(), w, h, 'halfdrop'), where the frames join up. Keep h at 2.4-3.2 x w. Use 'fill' alone for tone-on-tone weaving."""
    e = Engraving(pitch); t = np.linspace(0, 1, 200); k = w/7
    for sx in (-1, 1):
        for sy in (-1, 1):
            C = np.stack([sx*w*.5*(1-np.cos(t*PI)), sy*h/2*(1-t)], 1); lf = 'left' if sx*sy > 0 else 'right'; rt = 'right' if lf == 'left' else 'left'
            for a, b, sd in ((10, 80, lf), (46, 116, rt), (92, 162, lf), (128, 190, rt)): acanthus_leaf(C[a:b], 1.25*k, sd, 3, 7, pitch, 'frame', e, .8, .25, terminal=False, rib=False)
            e.flat(C, .12*k, 'frame', 1., bias=.05)
    y0 = h*.12
    acanthus_leaf(np.stack([0*t, np.linspace(y0+.9*k, y0+4.6*k, 200)], 1), 1.5*k, 'both', 3, 7, pitch, 'leaf', e, .8, .4)
    for s in (-1, 1):
        for L, f, wl, rr in ((7.2, lambda u: PI/2-s*(.55+5.9*u**1.55), 1.05, .55), (10.6, lambda u: -PI/2+s*(1.25-2.1*u+7.6*u**2.6), 1.5, .72)):
            C = _head(L*k, f, 240)+[s*.3*k, y0]; out = 'left' if s > 0 else 'right'; out = ('right' if s > 0 else 'left') if L < 9 else out
            acanthus_leaf(C[150:225], wl*.62*k, out, 3, 5, pitch, 'leaf', e, .7, .5, terminal=False, rib=False); e.flat(C, .13*k*np.linspace(1.2, .7, 240), 'stem', 1., bias=.05); rosette(rr*k, 6, 2, pitch, e, *C[-1])
            acanthus_leaf(C[8:170], wl*k, out, 4, 7, pitch, 'leaf', e, .8, .3, terminal=False, rib=False)
    for s in (-1, 1):                                                # a fan of five leaves, so the figure never reads as a lily
        for a_, L, wl in ((1.02, 5.0, 1.5), (.50, 6.3, 1.7)): acanthus_leaf(_head(L*k, lambda u: -PI/2+s*(a_*.75+.75*u**2), 90)+[0, y0], wl*k, 'both', None, 7, pitch, 'leaf', e, .8, .4)
    acanthus_leaf(np.stack([0*t, y0-7.4*k*t], 1), 2.5*k, 'both', 3, 9, pitch, 'leaf', e, .8, .45); rosette(1.45*k, 8, 3, pitch, e, 0, y0); rosette(.7*k, 6, 2, pitch, e, 0, h*.5); rosette(.7*k, 6, 2, pitch, e, 0, -h*.5); return e

# ============================================================ broad-nib penwork
def nib(path, w=.35, angle=40, a=None, role='ink', gap=0.):
    """what a broad pen of width w held at `angle` degrees leaves along a path: true thick and thin. gap > 0 first cuts a 'void' halo so crossings weave"""
    a = a or Art(); P = _res(path, step=.02); v = np.array([math.cos(math.radians(angle)), -math.sin(math.radians(angle))])*w/2; T = _tan(P); c = T[:, 0]*v[1]-T[:, 1]*v[0]; k = [0]+list(np.flatnonzero(np.diff(np.sign(c)))+1)+[len(P)-1]; th = w*.045
    g = [np.r_[P[i:j+1]+v, (P[i:j+1]-v)[::-1]] for i, j in zip(k[:-1], k[1:]) if j-i > 0]; u = unary_union([shapely.make_valid(Polygon(r)) for r in g if len(r) > 3]+[LineString(P).buffer(th)])
    if gap: a.add('void', u.buffer(gap))
    a.add(role, u); return a
def weave(path, w=.3, angle=40, pieces=40, taper=0., gap=None, a=None):
    """one continuous pen stroke that passes over itself: every crossing is cut with a sliver of ground, as scribes did in cadel capitals"""
    a = a or Art(); P = _res(path, n=pieces*40+1); gap = w*.22 if gap is None else gap; near = []
    for i in range(pieces):
        g = nib(P[i*40:(i+1)*40+2], w*(1-taper*i/pieces), angle).geom(); prev = unary_union(near[-2:]) if near else Polygon(); a.add('void', g.buffer(gap).difference(prev.buffer(1e-3))); a.add('ink', g.buffer(.002)); near.append(g)
    return a
def line_filler(length=16, h=1.4, style='cadel', nib_w=None, angle=42):
    """blackletter line fillers, x from 0 to length, centred on y=0. 'cadel' (woven loops), 'lozenge' (diamonds and hairline curls), 'minim' (broken strokes),
    'flourish' (one long pen swash that decays to the right)"""
    a = Art(); w = nib_w or h*.19
    if style == 'cadel':
        n = max(2, round(length/(h*.95))); p = length/(n+.9); t = np.linspace(0, n, 260*n); f = lambda o: np.stack([p*(t+.45)+p*.62*np.sin(2*PI*t), -(h/2-w*.5)*np.cos(2*PI*t)+o*0], 1); C = f(0)
        weave(C, w, angle, n*7, a=a)
        for i in range(n): x = p*(i+.95); a.add('ink', Polygon([(x, -w*.62), (x+w*.46, 0), (x, w*.62), (x-w*.46, 0)]))
    elif style == 'lozenge':
        n = max(2, round(length/(h*1.35))); p = length/n; d = h*.30
        for i in range(n): x = p*(i+.5); [a.add('ink', Polygon([(x+q*d*1.0, -d*k+r_), (x+q*d+d*.62*k, r_), (x+q*d, d*k+r_), (x+q*d-d*.62*k, r_)])) for q, k, r_ in ((0, 1., 0), (0, .42, -d*1.55), (0, .42, d*1.55))]
        for i in range(n-1):
            for s in (-1, 1): t = np.linspace(0, 1, 160); C = _head(p*1.55, lambda u: s*-1.0+s*(5.6*u**1.6), 160)+[p*(i+.5)+d*.75, 0]; nib(C, w*.32, angle, a)
    elif style == 'minim':
        n = round(length/(w*2.35)); p = length/n; y = h*.30
        for i in range(n): x = p*(i+.5); nib(np.array([[x-w*.55, -y-w*.10], [x, -y+w*.42], [x, y-w*.42], [x+w*.55, y+w*.10]]), w, angle, a)
    else:
        t = np.linspace(0, 1, 3000); k = max(4, length/(h*.95)); am = (h/2-w*.4)*(1-t)**.6; q = 2*PI*k*t**.8; C = np.stack([length*(.03+.94*t**1.02)+am*1.15*np.sin(q), -am*np.cos(q)], 1); weave(C, w*.9, angle, int(k*8), .5, a=a)
    return a
