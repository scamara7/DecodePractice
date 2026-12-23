"""atelier.ink: THE PRINTER AND THE STREET.
Screen print, chalk, marker, brush, pencil, paper, tape, marbling. Everything is in cm, seeded and resolution independent:
noise is evaluated in cm from a hash, and fine textures are rendered at >= 58 px/cm internally and area-averaged down.

  subject first, then sizes in cm, then ppcm.   Light always comes from the top left.
"""
import sys, types, math
import numpy as np, cv2
from numba import njit, prange
from . import core
from .core import (hex2rgb, mix, ramp, blank, solid, over, blur, sdf, grow, smoothstep, resize, warp, rotate, noise, shadow, knock)

__all__ = ['fbm', 'curl', 'flow_warp', 'domain_warp', 'handwriting', 'fit', 'bounds', 'length', 'lines', 'marker', 'pen', 'pencil', 'brush', 'chalk',
           'chalk_fill', 'chalk_dust', 'handprint', 'splatter', 'plastisol', 'crack', 'distress', 'bleach', 'sun_fade', 'sun_print', 'riso',
           'photocopy', 'rubber_stamp', 'paper', 'tape', 'suminagashi', 'knit']

# `atelier.ink` is also the name of the core function ink(mask, color). Importing this module must not break it, so the module itself is callable.
class _Mod(types.ModuleType):
    def __call__(self, *a, **k): return core.ink(*a, **k)
sys.modules[__name__].__class__ = _Mod

# =====================================================================================================  noise in cm
@njit(inline='always')
def _hash(ix, iy, s):
    h = (ix*374761393+iy*668265263+s*1274126177) & 0xffffffff
    h = ((h ^ (h >> 13))*1274126177) & 0xffffffff
    h = ((h ^ (h >> 16))*2246822519) & 0xffffffff
    return (h ^ (h >> 13)) & 0xffffffff
@njit(inline='always')
def _r01(ix, iy, s): return _hash(ix, iy, s)/4294967296.0
_GX = np.cos(np.arange(256)*2*np.pi/256).astype(np.float64); _GY = np.sin(np.arange(256)*2*np.pi/256).astype(np.float64)
@njit(inline='always', fastmath=True)
def _pn(x, y, s):
    """gradient noise, about -0.7..0.7"""
    fx = math.floor(x); fy = math.floor(y); ix = int(fx); iy = int(fy); x -= fx; y -= fy
    u = x*x*x*(x*(x*6-15)+10); v = y*y*y*(y*(y*6-15)+10)
    a = _hash(ix, iy, s) & 255; b = _hash(ix+1, iy, s) & 255; c = _hash(ix, iy+1, s) & 255; d = _hash(ix+1, iy+1, s) & 255
    n0 = _GX[a]*x+_GY[a]*y; n1 = _GX[b]*(x-1)+_GY[b]*y; n2 = _GX[c]*x+_GY[c]*(y-1); n3 = _GX[d]*(x-1)+_GY[d]*(y-1)
    return (n0+u*(n1-n0))*(1-v)+(n2+u*(n3-n2))*v
@njit(inline='always', fastmath=True)
def _f(x, y, s, octaves, gain, fpx):
    """fbm at unit-lattice coords; fpx = pixels per first-octave feature (octaves finer than ~2 px fade out). mean 0, sd ~0.25"""
    a = 1.0; t = 0.0; n = 0.0; x, y = .819*x-.574*y, .574*x+.819*y      # every octave is turned, so no lattice shows
    for o in range(octaves):
        f = min(1.0, max(0.0, (fpx-1.2)/1.3))
        if f > 0: t += a*f*_pn(x, y, s+o*101)
        n += a*a; a *= gain; x, y = 1.6*x-1.2*y+17.3, 1.2*x+1.6*y-9.1; fpx *= .5
    return t/math.sqrt(n)
@njit(parallel=True, fastmath=True, cache=True)
def _fbm_grid(W, H, px, sx, sy, ca, sa, seed, octaves, gain, ox, oy):
    o = np.empty((H, W), np.float32); fp = min(sx, sy)/px
    for j in prange(H):
        y = (j+.5)*px+oy
        for i in range(W):
            x = (i+.5)*px+ox
            o[j, i] = _f((x*ca+y*sa)/sx, (y*ca-x*sa)/sy, seed, octaves, gain, fp)
    return o
@njit(parallel=True, fastmath=True, cache=True)
def _fbm_xy(X, Y, M, seed, octaves, gain, fp):
    o = np.zeros(X.shape, np.float32)
    for j in prange(X.shape[0]):
        for i in range(X.shape[1]):
            if M[j, i] > 0: o[j, i] = _f(X[j, i], Y[j, i], seed, octaves, gain, fp)
    return o
def _n(W, H, P, scale, seed=0, oct=4, gain=.5, ang=0, ox=0., oy=0.):
    """signed fbm (sd ~.25). scale = cm, or (cm along, cm across) with ang in degrees"""
    sx, sy = scale if isinstance(scale, (tuple, list)) else (scale, scale); a = math.radians(ang)
    W, H = int(W), int(H); q = min(16, int(min(sx, sy)*P/2**(int(oct)-1)/6))
    if q >= 2:                                                         # smooth noise: evaluate coarse, interpolate up
        w, h = -(-W//q), -(-H//q); o = _fbm_grid(w, h, q/P, float(sx), float(sy), math.cos(a), math.sin(a), int(seed)*7919+13, int(oct), float(gain), float(ox), float(oy))
        return cv2.resize(o, (w*q, h*q), interpolation=cv2.INTER_CUBIC)[:H, :W].copy() if min(w, h) > 3 else cv2.resize(o, (w*q, h*q))[:H, :W].copy()
    return _fbm_grid(int(W), int(H), 1./P, float(sx), float(sy), math.cos(a), math.sin(a), int(seed)*7919+13, int(oct), float(gain), float(ox), float(oy))
def fbm(w, h, ppcm, scale=2., seed=0, octaves=5, gain=.5, angle=0):
    """fractal noise 0..1 on a w x h cm sheet. scale in cm (or (along, across) for stretched grain)"""
    return np.clip(_n(round(w*ppcm), round(h*ppcm), ppcm, scale, seed, octaves, gain, angle)*1.15+.5, 0, 1)
@njit(parallel=True, fastmath=True, cache=True)
def _white(W, H, seed, cell):
    o = np.empty((H, W), np.float32)
    for j in prange(H):
        for i in range(W): o[j, i] = _r01(int(i*cell), int(j*cell), seed)
    return o

def _k(P): return max(1, int(math.ceil(58./P-1e-6)))
def _up(a, k): return a if k == 1 else np.clip(cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_LINEAR), 0, 1)
def _down(a, k):
    if k == 1: return a
    h, w = a.shape[0]//k, a.shape[1]//k
    if a.ndim == 3:
        p = a.copy(); p[..., :3] *= p[..., 3:4]; p = cv2.resize(p, (w, h), interpolation=cv2.INTER_AREA)
        p[..., :3] = np.where(p[..., 3:4] > 1e-5, p[..., :3]/np.maximum(p[..., 3:4], 1e-5), 0); return p
    return cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
def _bl(a, s):
    """gaussian blur that stays fast at print scale: big radii run on a reduced copy"""
    a = np.asarray(a, np.float32)
    if s <= .3: return a
    f = int(s//6)
    if f < 2: return cv2.GaussianBlur(a, (0, 0), float(s))
    h, w = a.shape[:2]; r = cv2.resize(a, (max(2, w//f), max(2, h//f)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(r, (0, 0), s/f), (w, h), interpolation=cv2.INTER_CUBIC if s/f > 2 else cv2.INTER_LINEAR)
def _relief(hm, strength):
    """light from the top left on a height map given in PIXELS of height. returns signed shade (0 = flat)"""
    hm = np.asarray(hm, np.float32); gx = cv2.Sobel(hm, cv2.CV_32F, 1, 0, ksize=3, scale=.125); gy = cv2.Sobel(hm, cv2.CV_32F, 0, 1, ksize=3, scale=.125)
    s = (gx+gy)*.7071*strength; return s/np.sqrt(1+s*s)
def _sg(s, up, dn): return np.where(s > 0, np.float32(up), np.float32(dn))      # lit side / shaded side
def _out(rgb, a):
    o = np.empty(a.shape+(4,), np.float32); o[..., :3] = np.clip(rgb, 0, 1); o[..., 3] = np.clip(a, 0, 1); return o

# =====================================================================================================  flow fields
def curl(w, h, ppcm, scale=6., seed=0, octaves=2):
    """divergence-free flow field (smoke, marbling, hair). returns vx, vy with rms ~1"""
    W, H = round(w*ppcm), round(h*ppcm); p = _bl(_fbm_grid(W, H, 1./ppcm, float(scale), float(scale), 1., 0., int(seed)*7919+13, int(octaves), .42, 0., 0.), scale*.03*ppcm)
    vy = -cv2.Sobel(p, cv2.CV_32F, 1, 0, ksize=3); vx = cv2.Sobel(p, cv2.CV_32F, 0, 1, ksize=3)
    s = math.sqrt(float((vx*vx+vy*vy).mean()))+1e-9; return vx/s, vy/s
def flow_warp(img, ppcm, amount=1., scale=6., seed=0, steps=12, octaves=2):
    """carry an image or mask along a curl field: liquid distortion that never tears or folds. amount = cm travelled"""
    H, W = img.shape[:2]; q = 4 if W*H > 4e6 else 2 if W*H > 5e5 else 1; w, h = -(-W//q), -(-H//q)
    vx, vy = curl(w*q/ppcm, h*q/ppcm, ppcm/q, scale, seed, octaves); x, y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    st = amount*ppcm/q/steps
    for _ in range(steps):
        dx = cv2.remap(vx, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); dy = cv2.remap(vy, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        x = x-dx*st; y = y-dy*st
    if q > 1:
        gx, gy = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/q-.5, (np.arange(H, dtype=np.float32)+.5)/q-.5)
        x = cv2.remap(x, gx, gy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)*q+(q-1)/2; y = cv2.remap(y, gx, gy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)*q+(q-1)/2
    return warp(img, x, y)
def domain_warp(img, ppcm, amount=.5, scale=3., seed=0, octaves=3):
    """push an image around with plain noise: heat haze, wobble, melted type. amount = cm of displacement"""
    H, W = img.shape[:2]; x, y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)); a = amount*ppcm*2.2
    return warp(img, x+_n(W, H, ppcm, scale, seed+1, octaves)*a, y+_n(W, H, ppcm, scale, seed+2, octaves)*a)

# =====================================================================================================  strokes
# a stroke is an Nx2 or Nx3 array: x, y in cm from the top left, optional pressure (1 = normal). A drawing is a list of strokes.
def _arc(p): return np.concatenate([[0], np.cumsum(np.hypot(np.diff(p[:, 0]), np.diff(p[:, 1])))])
def _resample(p, step):
    p = np.asarray(p, np.float64)
    if len(p) < 2: p = np.concatenate([p, p+1e-3])
    s = _arc(p); L = s[-1]
    if L < 1e-6: p = p.copy(); p[-1, 0] += 1e-3; s = _arc(p); L = s[-1]
    t = np.linspace(0, L, max(2, int(math.ceil(L/step))+1)); return np.stack([np.interp(t, s, p[:, k]) for k in range(p.shape[1])], 1)
def _spline(pts, corner, step=.35):
    """centripetal-ish Catmull-Rom through pts, broken at corners"""
    out = []; cut = [0]+[i for i in range(1, len(pts)-1) if corner[i]]+[len(pts)-1]
    for a, b in zip(cut[:-1], cut[1:]):
        q = pts[a:b+1]
        if len(q) == 2: seg = q[0]+(q[1]-q[0])*np.linspace(0, 1, max(2, int(np.hypot(*(q[1]-q[0]))/step)+1))[:, None]
        else:
            e = np.concatenate([[2*q[0]-q[1]*1.0], q, [2*q[-1]-q[-2]]]); seg = []
            for i in range(1, len(e)-2):
                p0, p1, p2, p3 = e[i-1:i+3]; d1 = max(np.hypot(*(p1-p0))**.5, 1e-3); d2 = max(np.hypot(*(p2-p1))**.5, 1e-3); d3 = max(np.hypot(*(p3-p2))**.5, 1e-3)
                m1 = ((p1-p0)/d1-(p2-p0)/(d1+d2)+(p2-p1)/d2)*d2; m2 = ((p2-p1)/d2-(p3-p1)/(d2+d3)+(p3-p2)/d3)*d2
                n = max(3, int(np.hypot(*(p2-p1))/step)+2); t = np.linspace(0, 1, n)[(1 if i > 1 else 0):, None]
                seg.append((2*t**3-3*t**2+1)*p1+(t**3-2*t**2+t)*m1+(-2*t**3+3*t**2)*p2+(t**3-t**2)*m2)
            seg = np.concatenate(seg)
        out.append(seg if not out else seg[1:])
    return np.concatenate(out)
def lines(points, smooth=True):
    """turn a few hand-placed points [(x,y) or (x,y,pressure), ...] in cm into one smooth stroke"""
    p = np.asarray(points, np.float64)
    if not smooth or len(p) < 3: return _resample(p, .05)
    s = _arc(p); q = _spline(p[:, :2], [False]*len(p), max(.02, s[-1]/400))
    if p.shape[1] == 3: q = np.concatenate([q, np.interp(np.linspace(0, 1, len(q)), s/s[-1], p[:, 2])[:, None]], 1)
    return q
def bounds(strokes):
    a = np.concatenate([np.asarray(s)[:, :2] for s in strokes]); return tuple(a.min(0))+tuple(a.max(0))
def length(strokes): return sum(_arc(np.asarray(s))[-1] for s in strokes)
def fit(strokes, w, h, margin=1., rotate=0, align='center'):
    """scale (and optionally rotate, degrees anticlockwise) strokes to sit inside a w x h cm canvas with a margin"""
    a = math.radians(-rotate); R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
    st = [np.concatenate([np.asarray(s)[:, :2]@R.T, np.asarray(s)[:, 2:]], 1) for s in strokes]
    x0, y0, x1, y1 = bounds(st); k = min((w-2*margin)/max(x1-x0, 1e-6), (h-2*margin)/max(y1-y0, 1e-6))
    ox = {'center': (w-(x1-x0)*k)/2, 'left': margin, 'right': w-margin-(x1-x0)*k}[align]; oy = (h-(y1-y0)*k)/2
    return [np.concatenate([(s[:, :2]-[x0, y0])*k+[ox, oy], s[:, 2:]], 1) for s in st]

@njit(fastmath=True, cache=True)
def _stroke_k(x, y, r, s, rw, u, d, S, R, cov, acc, pas, x0, y0, gap):
    """nearest-segment fields for one stroke into a tile. cov = coverage, acc = coverage by second passes (the stroke crossing itself)"""
    H, W = u.shape; n = len(x)
    for i in range(n-1):
        ax = x[i]-x0; ay = y[i]-y0; bx = x[i+1]-x0; by = y[i+1]-y0; dx = bx-ax; dy = by-ay; L2 = dx*dx+dy*dy
        if L2 < 1e-12: continue
        L = math.sqrt(L2); m = max(r[i], r[i+1])*1.35+3
        xa = max(0, int(min(ax, bx)-m)); xb = min(W, int(max(ax, bx)+m)+1); ya = max(0, int(min(ay, by)-m)); yb = min(H, int(max(ay, by)+m)+1)
        for j in range(ya, yb):
            py = j+.5-ay
            for k in range(xa, xb):
                px = k+.5-ax; t = (px*dx+py*dy)/L2; tc = min(1., max(0., t)); ex = px-tc*dx; ey = py-tc*dy; dist = math.sqrt(ex*ex+ey*ey)
                rr = r[i]+(r[i+1]-r[i])*tc; c = rr+rw[j, k]-dist+.5
                if c <= -2: continue
                c = min(1., max(0., c)); lat = (px*dy-py*dx)/L
                ss = s[i]+(t if (i == 0 and t < 0) or (i == n-2 and t > 1) else tc)*L
                if c > .5 and ss-S[j, k] > gap*max(rr, 1.) and cov[j, k] > .5:
                    pas[j, k] = min(1., (ss-S[j, k])/(gap*max(rr, 1.))-1)+1e-3; d[j, k] = 1e9
                if pas[j, k] > 0: acc[j, k] = max(acc[j, k], c*min(1., pas[j, k]))
                q = dist/max(rr, 1e-3)
                if q < d[j, k]: d[j, k] = q; u[j, k] = lat; S[j, k] = ss; R[j, k] = rr
                elif c > 0: S[j, k] = max(S[j, k], ss)
                if c > cov[j, k]: cov[j, k] = c
def _tile(st, rad, W, H, P, seed, wob=0., pad=.1, gap=2.6, wobscale=.18):
    """rasterise one resampled stroke (cm) with radii rad (cm). returns x0,y0 and dict of fields in cm, or None if off canvas"""
    x = st[:, 0]*P; y = st[:, 1]*P; r = np.maximum(rad*P, .2); m = r.max()*1.35+pad*P+4
    x0 = max(0, int(x.min()-m)); y0 = max(0, int(y.min()-m)); x1 = min(W, int(x.max()+m)+1); y1 = min(H, int(y.max()+m)+1)
    if x1 <= x0+1 or y1 <= y0+1: return None
    h, w = y1-y0, x1-x0; rw = np.zeros((h, w), np.float32)
    if wob: rw = _n(w, h, P, wobscale, seed+5, 4, .62, ox=x0/P, oy=y0/P)*(wob*2*P)
    f = [np.zeros((h, w), np.float32) for _ in range(7)]; u, d, S, R, cov, acc, pas = f; d[:] = 1e9; S[:] = 0
    _stroke_k(x, y, r, _arc(st)*P, rw, u, d, S, R, cov, acc, pas, float(x0), float(y0), gap)
    return x0, y0, dict(u=u/P, d=np.minimum(d, 9), s=S/P, r=R/P, cov=cov, acc=acc)
def _along(u, s, m, seed, across, along, oct=3, gain=.6, P=100.):
    """noise that runs ALONG a stroke: bristles, streaks"""
    return _fbm_xy(u/across, s/along, m, seed*7919+7, oct, gain, across*P)
def _dims(w, h, P): k = _k(P); return k, int(round(w*P))*k, int(round(h*P))*k, P*k

def _ink_col(color, D, paper=1.0):
    """Beer-Lambert ink: density 1 = the exact colour, more ink = deeper, less = a touch lighter"""
    c = np.maximum(hex2rgb(color), .004); D = np.clip(np.asarray(D, np.float32), .55, 1.9)[..., None]; return np.exp(np.log(c)*D).astype(np.float32)
def marker(strokes, w, h, ppcm, width=.55, color='#111111', dry=.35, opacity=.93, chisel=0, bleed=.35, seed=0):
    """felt-tip marker. width in cm; dry 0..1 streaks as the felt runs out; chisel 0..1 flattens the nib to a 35 degree edge; overlaps and pen lifts go darker"""
    k, W, H, P = _dims(w, h, ppcm); D = np.zeros((H, W), np.float32); A = np.zeros((H, W), np.float32); g = np.random.default_rng(seed); step = max(.012, width*.09)
    for n, st in enumerate(strokes):
        st = _resample(st, step); L = float(_arc(st)[-1]); p = st[:, 2] if st.shape[1] > 2 else np.ones(len(st)); rad = width/2*(.80+.20*p); sd = seed*131+n
        if chisel:
            t = np.arctan2(np.gradient(st[:, 1]), np.gradient(st[:, 0])); rad = rad*(1-chisel*.72*(1-np.abs(np.sin(t+math.radians(35)))**1.2)); rad = np.convolve(np.pad(rad, 6, 'edge'), np.ones(13)/13, 'valid')
        t = _tile(st, rad, W, H, P, sd, wob=.0055*bleed/.35, wobscale=.05)
        if t is None: continue
        x0, y0, f = t; d, cov = f['d'], f['cov']
        ring = np.exp(-((1-np.clip(d, 0, 1))*f['r']/.022)**1.2)*.30                                     # ink creeps to the edge of the stroke
        if L > width*.6:
            T = f['s']/max(L, 1e-3); run = np.clip((f['s']-width*3)/max(width*26, 1e-3), 0, 1); fast = np.interp(f['s'], _arc(st), 1-np.clip(p, 0, 1.2)).astype(np.float32)
            dr = np.clip(dry*(.15+.95*run+1.5*fast*np.clip(f['s']/(width*3), 0, 1)), 0, 1.5); q = np.clip(d, 0, 1)
            nz = _along(f['u'], f['s'], cov, sd, .055, 1.6, 3, .8, P)*1.15+_n(cov.shape[1], cov.shape[0], P, .035, sd+3, 3, .7)*.95+.16*q**3
            streak = smoothstep(.86-dr*.62, 1.12-dr*.50, nz+.12)
        else: streak = 0*cov
        ends = np.minimum(np.hypot(f['s'], np.minimum(d, 1)*f['r']*.8), np.hypot(L-f['s'], np.minimum(d, 1)*f['r']*.8)*1.0)
        blob = np.exp(-(np.maximum(ends, 0)/(width*.42))**2.2)*g.uniform(.22, .5)                         # the pen rests before it lifts
        soak = 1+_n(cov.shape[1], cov.shape[0], P, .35, sd+9, 3)*.32
        dens = (.88*soak+ring+blob)*(1-.72*streak); sl = (slice(y0, y0+cov.shape[0]), slice(x0, x0+cov.shape[1]))
        D[sl] += dens*cov+f['acc']*.75; a = cov*(1-streak*(.55+.35*dry)); A[sl] = 1-(1-A[sl])*(1-a)*(1-f['acc']*.6)
    fib = _n(W, H, P, .03, seed+77, 3, .7)*.16
    a = A*(1-(1-opacity)*np.clip(1.35-D*.55+fib*2, 0, 2)); return _down(_out(_ink_col(color, .62+.42*D+fib*.5), a), k)
def pen(strokes, w, h, ppcm, width=.045, color='#1b2a6b', skip=.25, seed=0):
    """ballpoint / fine liner for receipts and ledgers. width in cm (0.03-0.08)"""
    k, W, H, P = _dims(w, h, ppcm); A = np.zeros((H, W), np.float32); D = np.zeros((H, W), np.float32)
    for n, st in enumerate(strokes):
        st = _resample(st, .012); p = st[:, 2] if st.shape[1] > 2 else np.ones(len(st)); t = _tile(st, width/2*(.72+.33*p), W, H, P, seed+n, wob=width*.06, wobscale=.03)
        if t is None: continue
        x0, y0, f = t; c = f['cov']; sl = (slice(y0, y0+c.shape[0]), slice(x0, x0+c.shape[1]))
        sk = smoothstep(.62-skip*.35, .80-skip*.2, _along(f['u'], f['s'], c, seed+n, width*.5, .28, 3, .7, P)*1.6+.45)*.75*skip*2
        gr = 1-.22*np.exp(-(f['d']*1.6)**2); D[sl] = np.maximum(D[sl], gr)+c*.0; A[sl] = 1-(1-A[sl])*(1-c*(1-np.clip(sk, 0, .85))*.95)
    return _down(_out(_ink_col(color, .8+.35*D), A), k)

# =====================================================================================================  handwriting
# skeletons: cap height 10, x-height ~6, baseline 0, y up. "x,y" smooth point, "x,y/" corner, ";" lifts the pen.
_CLERK = r"""
a 4.6,5.1 3,6 1.2,4.8 .4,2.2 1.4,.2 3.2,1.3 4.7,5.5/ 4.4,2 4.9,.2 6,.8
b 1.1,10 .8,5 .6,.7/ 1,3.6 2.8,5.8 4.6,4.8 4.7,2.2 3.2,.2 1.4,.2 .6,1.2
c 4.5,4.8 3.2,6 1.3,4.9 .4,2.6 1.3,.4 3.1,.1 4.8,1.2
d 4.5,5 3,6 1.2,4.8 .4,2.2 1.4,.2 3.2,1.2 4.5,4; 5.4,10 4.9,5 4.7,1.2 5.2,.1 6.2,.7
e .6,2.8 2.8,3.2 4.4,4.5 3.4,5.9 1.7,5.3 .5,3 1.1,.7 2.9,.1 4.9,1.3
f 4.6,9 3.6,10.1 2.4,8.8 2,5 1.7,-.2; .5,5.7 4.1,6
g 4.6,5.1 3,6 1.2,4.8 .5,2.5 1.6,.6 3.3,1.7 4.7,5.6/ 4.6,1 4,-2.4 2.3,-3.6 .5,-2.6
h 1.2,10 .9,5 .6,0/ 1.1,3.2 3,5.8 4.4,5 4.2,2 4.5,.2 5.6,.6
i .9,5.8 .7,2 1.1,.1 2.2,.7; 1.2,8.2 1.35,8.3
j 1.9,5.8 1.8,0 1.2,-2.8 -.2,-3.5 -1.3,-2.6; 2.1,8.2 2.25,8.3
k 1.2,10 .9,5 .6,0; 4.4,5.9 2.8,4 1,2.8/ 2.6,2.2 3.6,.5 5,.2
l 1.3,10 .9,5 .9,1 1.5,.1 2.4,.6
m .9,5.8 .8,3 .6,0/ 1,3.6 2.5,5.8 3.6,4.9 3.4,0/ 3.8,3.5 5.3,5.8 6.5,4.9 6.3,1.4 6.7,.1 7.8,.7
n .9,5.8 .8,3 .6,0/ 1.1,3.4 2.9,5.8 4.3,4.9 4.1,1.4 4.5,.1 5.6,.7
o 3.2,5.9 1.3,5 .4,2.6 1.4,.3 3.4,.3 4.8,2.8 4.3,5.1 2.9,6 2.2,5.6
p 1,5.9 .8,1 .5,-3.6/ .9,3.5 2.7,5.8 4.6,4.8 4.7,2.1 3.2,.1 1.5,.3 .8,1.3
q 4.6,5 3,6 1.2,4.8 .5,2.4 1.6,.3 3.3,1.4 4.7,5.6/ 4.5,0 4.5,-3.3 5.8,-2.2
r .9,5.8 .8,3 .6,0/ 1,3.4 2.3,5.5 3.8,5.6
s 4,5 2.8,6 1.3,5.2 1.6,3.7 3.3,2.6 3.9,1.2 2.6,0 .6,.8
t 2.2,8.6 1.8,4 1.8,.9 2.7,.1 3.9,.9; .5,5.7 3.9,6.1
u .9,5.8 .6,2.6 1.3,.3 2.8,.6 4.2,3 4.6,5.9/ 4.3,1.6 4.7,.1 5.8,.7
v .5,5.8 1.5,2.6 2.1,.1/ 3.4,3 4.6,6
w .6,5.8 .9,2.4 1.8,.1/ 3,2.4 3.7,4.8/ 4.1,2 5,.1/ 6.3,3 7,6
x .7,5.7 2.2,3.4 4.5,.1; 4.6,5.8 2.5,3 .2,.1
y .9,5.8 .7,2.9 1.7,1.2 3.2,2 4.6,5.8/ 4.3,1 3.6,-2.5 2,-3.6 .3,-2.7
z .8,5.6 2.6,5.7 4.4,5.6/ 2.3,2.7 .3,.2/ 2.5,.4 4.7,.2
A 4,10/ 2.2,5 .1,0; 4,10/ 5.4,5 6.8,0; 1.6,3.5 6,3.8
B 1.3,9.7 1,5 .8,.1; .4,9.2 3.6,10 5.6,8.2 4.5,6 1.7,5.2/ 4.7,5.2 6,3 4.6,.5 2.4,-.1 .3,.4
C 6.4,8.3 5,9.9 2.5,9 .6,5.4 1.1,1.5 3.4,0 6.3,1.7
D 1.4,9.7 1.1,5 .9,.1; .3,9.3 3.6,9.8 6.6,7.6 6.8,4 5,.9 2.5,-.1 .3,.3
E 5.6,9.6 3.4,9.9 1.3,9.6/ 1,5 .8,.3/ 2.8,0 5.5,.5; 1,5.1 4.5,5.4
F 6,9.9 3.6,9.8 1.3,9.5/ 1,5 .7,-.1; 1,5.1 4.5,5.4
G 6.4,8.4 4.8,9.9 2.4,9 .6,5.3 1.1,1.4 3.4,0 5.7,1.4 6.3,4.4/ 4,4.3
H 1.3,9.9 1,5 .8,0; 6.7,10 6.3,5 6.2,0; .9,5 6.5,5.4
I 1.5,9.9 1.2,5 1,.1
J 4.4,9.9 4.2,4 3.5,.9 2,0 .3,1.5
K 1.3,9.9 1,5 .8,0; 6.2,10 3.9,6.9 1.1,4.5; 2.6,5.6 4.2,3 6.5,0
L 1.4,9.9 1.1,5 .9,.3/ 3,0 5.5,.6
M .5,0 1.1,5 1.6,9.9/ 3.1,5.6 4.4,2.6/ 6,6 7.5,10/ 7.6,5 7.9,0
N .8,0 1.1,5 1.3,9.9/ 3.8,5 6.2,.3/ 6.4,5 6.7,10
O 4.1,9.9 1.8,8.7 .5,5 1.5,1.1 4,0 6.5,2 7.1,5.6 5.9,9 3.8,10 2.8,9.6
P 1.3,9.7 1,5 .8,0; .4,9.2 3.8,10 5.8,8 4.8,5.4 1.4,4.6
Q 4.1,9.9 1.8,8.7 .5,5 1.5,1.1 4,0 6.5,2 7.1,5.6 5.9,9 3.8,10 2.8,9.6; 4.4,2.5 5.8,.7 7.6,-.8
R 1.3,9.7 1,5 .8,0; .4,9.2 3.8,10 5.7,8.1 4.7,5.7 1.5,5; 2.9,5.1 4.5,2.4 6.6,-.1
S 5.6,8.6 4,10 1.7,9.1 1.5,7 3.5,5.2 5.4,3.5 5.1,1.1 3,0 .5,1.5
T .4,9.5 3.6,9.8 7,10; 3.7,9.8 3.4,5 3.2,0
U 1.2,9.9 .7,4.4 1.5,.7 3.5,0 5.5,1.4 6.3,5 6.6,9.9
V .7,9.9 2.1,4.6 3.3,.1/ 5.1,5 7,10.1
W .7,9.9 1.5,4.6 2.4,.1/ 4,4 5.1,7.4/ 5.9,3.8 7,.1/ 8.6,5 9.8,10.1
X 1.1,9.9 3.1,5.8 6.2,0; 6.3,10 3.4,5 .2,0
Y .8,9.9 2.2,7 3.7,4.9; 6.8,10.1 4.8,6.6 3.5,3.6 2.7,0
Z 1,9.6 3.6,9.8 6.4,9.7/ 3.4,5 .3,.3/ 3.3,.3 6.4,.3
0 3.2,9.9 1.4,8.6 .6,5 1.2,1.3 2.9,0 4.7,1.6 5.5,5.2 4.8,8.8 3.1,9.9
1 .9,7.8 2.8,10/ 2.4,5 2.1,0
2 1,7.8 1.9,9.6 3.7,9.9 5,8.2 4,5 .4,.2/ 2.6,.5 5.4,.3
3 1.1,9 2.9,10 4.8,8.7 4.2,6.5 2.4,5.5/ 4.4,4.9 5.2,2.9 3.9,.5 2.1,0 .4,1
4 4.2,9.9 2.4,6.4 .5,3.1/ 3,3 5.9,3.3; 4.5,6.2 4.2,3 4,-.1
5 1.8,9.7 1.4,7.4 1.1,5.5/ 2.9,6.1 4.9,4.8 4.9,2 3.1,.1 .4,.7; 1.8,9.7 5.4,10
6 4.8,9.9 2.5,7.9 .8,4.4 .9,1.3 2.6,0 4.6,1.2 4.9,3.7 3.4,5.1 1.7,4.3 .8,2.6
7 .8,9.5 3.2,9.7 5.7,9.8/ 3.8,5.4 2.1,0; 1.8,5 4.9,5.3
8 5,8.7 3.5,9.9 1.6,9.1 1.5,7.2 3.2,5.5 5,3.4 4.5,.9 2.7,0 .8,1.1 .9,3.3 2.8,5 4.7,6.9 5,8.6
9 5,7.6 4.1,9.6 2.3,9.8 .9,7.9 1.3,5.6 3.1,5.2 4.9,7.4/ 4.6,4 3.9,0
"""
_MARK = r"""
a 4.5,5.6 2.8,6.5 .9,5 .2,2.2 1.1,.2 2.8,1.4 4.6,5.8/ 4.3,2.2 4.9,-.1
b 1.4,10.3 .8,5 .4,.2/ 1.4,3.9 3.2,5.7 4.6,4 4,1 2,-.2 .3,.6
c 4.6,5.4 2.8,6.3 .8,4.5 .4,1.6 1.9,0 4.7,1.1
d 4.4,5.3 2.6,6 .7,4 .5,1.1 2.2,.2 4.2,3; 5.6,10.5 4.8,5 4.7,-.2
e .6,3 3,3.4 4.2,4.9 2.8,6.2 1,4.7 .4,2 1.9,0 4.9,1.3
f 5,9.4 3.6,10.3 2.5,8.6 2,4 1.5,-.6; .1,5.2 4.6,6.1
g 4.6,5.6 2.8,6.4 .9,4.8 .6,2.3 2.2,1.3 4.6,5.7/ 4.3,.6 3,-3 .9,-3.9 -.7,-2.7
h 1.4,10.3 .8,5 .3,-.2/ 1.4,3.6 3.4,5.9 4.4,4.2 4.2,-.2
i 1,5.9 .6,2.8 .5,-.1; 1.2,8.3 1.7,8.8
j 2.2,5.9 1.7,.4 .6,-3 -1.4,-3.6; 2.4,8.3 2.9,8.8
k 1.4,10.3 .8,5 .3,-.3; 4.8,6.4 2.7,4.3 .8,2.9/ 2.8,2 5.2,-.4
l 1.4,10.3 .9,5 .7,-.1
m .8,5.9 .6,3 .3,-.1/ 1.4,4 2.8,5.7 3.6,4.3 3.3,.3/ 4.3,4 5.8,5.8 6.7,4.2 6.7,-.2
n .8,5.9 .6,3 .3,-.1/ 1.5,3.9 3.3,5.8 4.4,4.2 4.4,-.2
o 3,6.2 1.1,5 .3,2.3 1.5,.1 3.6,.6 4.7,3.5 3.7,5.9 2,6.3 1.4,5.4
p 1,6 .7,1 .2,-4/ 1.1,3.8 3,6 4.8,4.5 4.2,1.2 2.2,-.1 .7,.9
q 4.6,5.5 2.8,6.4 .9,4.7 .5,1.9 1.9,.5 4.6,5.6/ 4.3,0 4,-4.2 5.8,-2.6
r .9,6 .6,3 .3,-.1/ 1.2,3.8 2.6,5.6 4.3,5.5
s 4.3,5.7 2.4,6.4 1,5 2.3,3.4 3.8,1.9 2.6,.1 .1,.4
t 2.4,8.8 1.8,4 1.6,-.2; .1,5.5 4.6,6.5
u .9,6 .5,2.6 1.3,.1 3,1 4.6,5.9/ 4.4,2.4 4.6,-.2
v .4,6 1.2,2.8 1.9,0/ 3.2,3.3 5,6.6
w .5,6 .8,2.4 1.7,0/ 2.9,2.6 3.5,4.6/ 3.9,1.8 4.8,0/ 6.2,3.3 7.4,6.6
x .7,6.1 2.2,3.4 4.6,-.3; 4.9,6.3 2.4,2.8 -.2,-.3
y .7,6 .8,3.2 2,2.2 4.6,5.9/ 3.6,1 1.8,-2.4 -.7,-3.9
z .5,5.8 2.4,6.1 4.6,6.1/ 2.2,2.8 .1,.1/ 2.4,0 5.2,.5
A -.2,-.4 1.9,4.9 4.1,10.2/ 5,5 6.2,-.6; .6,3 3.4,3.4 7,4.4
B 1.2,9.8 .8,4.6 .3,-.3; -.1,8.9 3,10.3 5,8.8 4.1,6.4 1.3,5/ 4.4,5.3 5.5,3.2 3.9,.6 .1,-.2
C 6,8.8 4.7,10.1 2.2,8.8 .3,4.9 .7,1.1 2.9,-.1 6,1.5
D 1.3,9.8 .9,5 .5,0; -.3,9 3.3,10 6.4,7.4 6,3.3 3.5,.4 -.1,-.3
E 5.6,10.2 3,9.9 1.2,9.2/ .7,5 .4,.2/ 2.8,-.1 5.6,.7; .6,4.9 2.6,5.1 4.9,5.8
F 6.4,10.6 3,9.9 1,9/ .8,5 .2,-.6; .7,4.9 4.8,5.9
G 6.1,8.9 4.4,10.2 2,8.8 .3,4.7 1,.8 3.2,0 5.2,1.8 5.7,4.3/ 3,3.9 7.2,4.8
H 1.3,10.1 .8,5 .3,-.4; 6.5,10.5 5.8,5 5.5,-.6; .1,4.4 3.2,4.8 6.9,5.7
I 1.4,10.2 .9,5 .5,-.3
J 4.6,10.2 4.2,4 3.3,.7 1.6,-.2 -.2,1.7; 1.6,9.6 6.9,10.5
K 1.3,10.2 .8,5 .3,-.4; 6.2,10.6 3.4,6.9 .7,4.5/ 3,3.1 6.3,-.8
L 1.4,10.2 .8,5 .4,.3/ 2.6,-.1 5.8,.7
M 0,-.5 .9,5 1.6,10.1/ 2.7,6 3.7,3.4/ 5.4,6.8 7.3,10.6/ 7.2,5 7.5,-.7
N .1,-.5 .8,5 1.2,10.1/ 3.1,5.2 5.3,.2/ 6,5 6.9,10.9
O 3.8,10.1 1.5,8.6 .2,4.6 1.2,.7 3.5,-.1 5.7,2.3 6.2,6.4 4.8,9.6 2.4,10.3 1.4,9.1
P 1.3,9.8 .8,5 .3,-.6; -.2,8.9 3.2,10.4 5.5,8.3 4.4,5.5 .8,4.2
Q 3.8,10.1 1.5,8.6 .2,4.6 1.2,.7 3.5,-.1 5.7,2.3 6.2,6.4 4.8,9.6 2.4,10.3 1.4,9.1; 3.4,3 5,1.2 7.6,-1.6
R 1.3,9.8 .8,5 .3,-.5; -.1,9 3.2,10.4 5.3,8.5 4,6 .9,4.8/ 3.1,3.1 6.4,-.8
S 5.8,9 4,10.3 1.6,9.2 1.5,7 3.7,5.3 5,3.5 4,1 2,-.1 -.2,1.1
T -.3,9.2 3,9.8 7.4,10.7; 3.6,9.9 3.1,5 2.6,-.6
U 1.1,10.2 .5,4.6 1.2,.8 2.9,0 4.9,1.7 5.9,5.4 6.5,10.5
V .5,10.2 1.5,4.8 2.5,0/ 4.6,5.4 7.2,10.9
W .5,10.2 1,4.8 1.8,.1/ 3.4,4 4.5,7/ 5,3.6 5.9,.1/ 7.7,5 9.8,10.9
X .9,10.2 2.8,5.7 6,-.5; 6.4,10.6 3,5 -.4,-.7
Y .5,10.2 1.8,7.2 3.2,5; 6.9,10.8 4.4,6 1.9,-.8
Z .6,9.4 3,9.9 6.2,10.1/ 3.1,5 -.1,.1/ 2.8,0 6.6,.8
0 3.2,10.1 1.3,8.4 .3,4.6 1,1 2.7,-.1 4.6,2 5.3,6 4.4,9.2 2.5,10.2 1.6,9.4
1 .4,7.8 2.4,10.3/ 2,5 1.5,-.4
2 .5,8 1.9,10 3.9,9.9 4.6,7.8 3.1,4.4 -.1,.1/ 2.6,.1 5.7,.8
3 .5,9.3 2.6,10.3 4.6,9 3.8,6.6 1.8,5.4/ 4.3,4.9 5,2.8 3.4,.4 1.5,-.2 -.3,.9
4 1.6,10.1 .9,6.6 .4,4.2/ 3,4 5.8,4.6; 5,9.9 4.4,5 4,-.6
5 1.5,9.6 1.1,7.4 .8,5.5/ 2.7,6 4.7,4.8 4.5,1.9 2.5,-.1 -.2,.7; 1.4,9.5 3.4,9.8 5.9,10.5
6 4.4,10.4 2,7.7 .4,4.1 .6,1 2.3,-.2 4.3,1 4.6,3.6 3.1,4.8 1.3,3.8 .5,2.2
7 .1,9.4 2.8,9.7 5.6,10/ 3.6,5.4 1.7,-.6; 1.4,4.6 4.9,5.5
8 4.8,9 3.2,10.2 1.3,9.2 1.4,7.2 3.2,5.4 4.6,3.3 4,.8 2.2,-.1 .4,1 .6,3.2 2.7,5.2 4.6,7.2 4.7,9.2
9 4.8,8 3.7,10 1.8,10 .5,8 1.1,5.8 2.9,5.6 4.8,8.2/ 4.3,4 3.3,-.6
"""
_DRAFT = r"""
A 0,0 3.1,10/ 6,0; 1,3.2 5.2,3.2
B .4,10 .4,0; .1,10 3.4,10 5,8.6 4.4,5.9 3,5.5/ .4,5.4; 3,5.5 5.3,4.4 5.4,1.4 3.4,0 .1,0
C 5.8,8.4 4.2,9.9 1.8,9.2 .5,6 .8,2 2.6,.1 4.6,.4 5.9,1.8
D .4,10 .4,0; .1,10 3,10 5.4,8 5.8,4.6 4.6,1.3 2.4,0 .1,0
E .4,10 .4,0; .1,10 4.6,10; .4,5.3 3.9,5.3; .1,0 4.9,0
F .4,10 .4,-.1; .1,10 4.8,10; .4,5.2 4,5.2
G 5.8,8.4 4.2,9.9 1.8,9.2 .5,6 .8,2 2.6,.1 4.6,.4 5.8,2; 3.6,4.3 5.9,4.3/ 5.8,0
H .4,10 .4,0; 5.6,10 5.6,0; .2,5.3 5.8,5.3
I .5,10 .5,0
J 3.8,10 3.8,2.4 2.7,.2 1,.2 .1,1.8
K .4,10 .4,0; 5.2,10 .5,4.4; 2,6.2 5.6,0
L .4,10 .4,0/ 4.8,0
M .3,0 .6,10/ 3.7,2.6/ 6.8,10/ 7.1,0
N .4,0 .4,10/ 5.6,0/ 5.6,10
O 3.2,10 1.2,8.9 .3,5 1.2,1.1 3.2,0 5.2,1.1 6.1,5 5.2,8.9 3.1,10
P .4,10 .4,-.1; .1,10 3.4,10 5.1,8.5 4.6,5.5 3,4.8 .4,4.8
Q 3.2,10 1.2,8.9 .3,5 1.2,1.1 3.2,0 5.2,1.1 6.1,5 5.2,8.9 3.1,10; 3.9,2.4 6.2,-.6
R .4,10 .4,0; .1,10 3.4,10 5.1,8.6 4.6,5.8 3,5.2 .4,5.2; 2.8,5.2 5.4,0
S 5,8.7 3.6,10 1.4,9.5 .7,7.5 2.4,5.7 4.4,4.4 5,2 3.3,.1 1.2,.3 .1,1.7
T 0,10 5.8,10; 2.9,10 2.9,0
U .4,10 .4,3 1.5,.4 3.1,0 4.7,.5 5.7,3 5.7,10
V 0,10 2.9,0/ 5.8,10
W 0,10 2,0/ 4.1,8/ 6.2,0/ 8.2,10
X .2,10 5.6,0; 5.5,10 0,0
Y 0,10 2.9,5.2; 5.8,10 2.9,5.2/ 2.9,0
Z .3,10 5.4,10/ .1,0/ 5.6,0
0 2.9,10 1.1,8.9 .3,5 1.1,1.1 2.9,0 4.7,1.1 5.5,5 4.7,8.9 2.8,10
1 .2,8.2 1.7,10/ 1.7,0
2 .4,8 1.4,9.8 3.6,9.8 4.6,7.8 3.6,5 .1,0/ 4.9,0
3 .6,9 2.2,10 4.3,9.2 4.2,6.6 2,5.5/ 4.4,4.7 4.8,1.7 2.8,0 .2,1
4 3.8,-.1 3.8,10/ .1,3.2/ 5.3,3.2
5 4.7,10 1.1,10/ .7,5.8/ 2.8,6.3 4.8,4.6 4.6,1.4 2.4,0 .2,.9
6 4.2,10 1.8,7.2 .4,3.8 1,.8 2.8,0 4.6,1 4.9,3.6 3.4,5.4 1.4,4.8 .5,3
7 .1,10 5,10/ 1.9,0
8 2.6,5.4 .9,7 1.1,9.2 2.7,10 4.3,9.2 4.4,7 2.6,5.4 .5,3.5 .6,1 2.7,0 4.8,1 4.8,3.5 2.5,5.4
9 4.8,7 3.9,5.2 1.8,4.7 .4,6.4 .8,9 2.6,10 4.4,9 4.8,6.2 3.4,2.8 1.2,0
"""
_PUNC = r"""
. .6,.1 .8,.25
, .9,.5 .7,-.8 0,-1.9
: .7,.6 .9,.75; .9,5 1.1,5.15
; .9,.6 .7,-.7 0,-1.9; 1.1,5 1.3,5.15
! 1.3,10.1 .9,3; .6,.1 .8,.25
? .5,8.2 1.7,9.9 3.8,9.6 4.2,7.4 2.5,5.2 2.1,3; 1.8,.1 2,.25
' 1,10.2 .7,7.6
" .9,10.2 .7,7.6; 2.5,10.3 2.2,7.7
` .3,10.2 1.3,8.4
- .4,3.9 3.2,4.1
_ 0,-1 6,-1
/ 4.6,10.8 0,-1.4
\ 0,10.8 4.6,-1.4
| .5,11 .5,-2
( 2.8,11 1,7.6 .7,3 2.4,-1.6
) .4,11 2,7.6 2,3 .2,-1.6
[ 2.6,10.8 .6,10.8/ .5,-1.2/ 2.5,-1.2
] .2,10.8 2.2,10.8/ 2.1,-1.2/ .1,-1.2
+ .4,4.4 5,4.6; 2.7,7 2.6,2
= .4,5.8 4.6,6; .4,3.2 4.6,3.4
* 2,9.8 1.9,5.8; .3,8.9 3.7,6.7; 3.6,9 .4,6.6
# 2.4,9 1.2,1; 4.8,9.1 3.6,1.1; .5,6.4 5.8,6.7; .1,3.3 5.4,3.6
$ 4.9,8.2 3.4,9.4 1.4,8.6 1.3,6.7 3.1,5.2 4.8,3.6 4.4,1.4 2.7,.6 .5,1.8; 3.3,10.9 2.6,-.9
% 5.8,10 .6,0; 1.7,9.9 .5,8.6 .8,6.7 2,6.3 3,7.9 2.6,9.6 1.6,9.9; 5,3.8 3.8,2.5 4.1,.6 5.3,.2 6.3,1.8 5.9,3.5 4.9,3.8
& 6.2,3.8 4.4,.9 2.2,0 .5,1.5 1.2,3.8 3.6,6.2 4,8.7 2.6,9.9 1.4,8.4 2.4,5.4 6,0
@ 5.2,5.6 3.8,6.4 2.5,4.8 2.8,2.9 4.3,3 5.4,6/ 5.3,3.3 6.6,2.9 7.5,5 6.4,8.4 3.8,9.2 1,7.3 .5,3.4 2.4,.2 6,-.2
° 1.4,10.1 .5,9.2 .8,7.9 2,7.7 2.7,8.9 2.2,10 1.3,10.1
× .5,6.4 4.2,2.2; 4.1,6.6 .4,2
→ .2,4.5 3.5,4.6 7,4.6; 4.9,6.6 7,4.6/ 5,2.4
✓ .3,4 1.8,.8/ 3.6,5.4 6.6,11
~ .3,4 1.5,5.2 3.2,4.2 4.8,3.6 6,4.8
< 4.2,7.4 .4,4.4/ 4.3,1.6
> .4,7.4 4.2,4.6/ .3,1.6
"""
def _parse(src):
    out = {}
    for ln in src.strip().split('\n'):
        ch, _, body = ln.partition(' '); st = []
        for s in body.split(';'):
            pts, cor = [], []
            for tok in s.split(): cor.append(tok.endswith('/')); pts.append([float(v) for v in tok.rstrip('/').split(',')])
            st.append((np.array(pts), cor))
        out[ch] = st
    return out
_HANDS = {}
_CFG = dict(clerk=dict(src=_CLERK, slant=.13, jit=.10, rot=.7, size=.018, base=.10, gap=1.3, space=4.3, soft=.0, speed=.35),
            marker=dict(src=_MARK, slant=.05, jit=.24, rot=2.0, size=.055, base=.30, gap=1.9, space=5.0, soft=.6, speed=.75),
            draft=dict(src=_DRAFT, slant=.0, jit=.07, rot=.5, size=.012, base=.05, gap=1.8, space=5.2, soft=.0, speed=.2))
def _hand(style):
    if style not in _HANDS: g = _parse(_PUNC); g.update(_parse(_CFG[style]['src'])); g['–'] = g['—'] = [(np.array([[.2, 4], [5.6, 4.2]]), [0, 0])]; g['’'] = g['‘'] = g["'"]; g['“'] = g['”'] = g['"']; _HANDS[style] = g
    return _HANDS[style]
def _profile(st, side, lo=-4, hi=11, n=30):
    p = np.concatenate([_resample(s, .2) for s in st]); b = np.clip(((p[:, 1]-lo)/(hi-lo)*n).astype(int), 0, n-1)
    o = np.full(n, np.nan)
    for i in range(n):
        q = p[np.abs(b-i) <= 1, 0]
        if len(q): o[i] = q.max() if side else q.min()
    return o
def handwriting(text, height=1., style='clerk', seed=0, width=None, align='left', leading=1.75, tracking=0., slant=None, wild=1., x=0., y=0.):
    """single-stroke handwriting -> list of strokes (x, y, pressure) in cm, ready for pen/marker/pencil/brush/chalk.
    style: 'clerk' neat bookkeeper, 'marker' fast tag-writer, 'draft' draughtsman capitals. height = capital height in cm. width wraps lines (cm).
    (x, y) = left end (or centre/right with align) of the first BASELINE. wild scales all human error (0 = robot, 2 = in a moving car)"""
    c = _CFG[style]; G = _hand(style); g = np.random.default_rng(seed); u = height/10; sl = c['slant'] if slant is None else math.tan(math.radians(slant))
    if style == 'draft': text = text.upper()
    def word(wd):
        """one word -> strokes in glyph units starting at x=0, plus its width"""
        res = []; prev = None; last = ''
        for ch in wd:
            if ch not in G: ch = ch.upper() if ch.upper() in G else '?'
            j = c['jit']*wild; sc = 1+g.normal(0, c['size']*wild); sy = sc*(1+g.normal(0, c['size']*.6*wild)); th = math.radians(g.normal(0, c['rot']*wild)); dy = g.normal(0, c['base']*.45*wild); st = []
            for pts, cor in G[ch]:
                q = pts.copy(); 
                if len(q) > 2 or np.hypot(*(q[-1]-q[0])) > 1: q = q+g.normal(0, j*.62, q.shape)
                q = q+g.normal(0, j*.45, 2); mid = np.array([2.5, 3.]); r = q-mid; r = np.stack([r[:, 0]*math.cos(th)-r[:, 1]*math.sin(th), r[:, 0]*math.sin(th)+r[:, 1]*math.cos(th)], 1)
                q = (r+mid)*[sc, sy]+[0, dy]; crv = _spline(q, cor)
                if len(q) == 2 and np.hypot(*(q[1]-q[0])) > 2:      # nobody draws a dead straight line
                    t = np.linspace(0, 1, len(crv)); d = q[1]-q[0]; crv = crv+np.outer(np.sin(np.pi*t)*g.normal(0, .035*wild)+np.sin(2*np.pi*t)*g.normal(0, .012*wild), [-d[1], d[0]])
                if c['soft'] and len(crv) > 8:                          # a fast hand rounds its corners
                    n = int(2+c['soft']*2); ker = np.ones(2*n+1)/(2*n+1); pd = np.pad(crv, ((n, n), (0, 0)), 'edge'); sm = np.stack([np.convolve(pd[:, k], ker, 'valid') for k in (0, 1)], 1); sm[0] = crv[0]; sm[-1] = crv[-1]; crv = sm
                crv = crv.copy(); crv[:, 0] += crv[:, 1]*sl; st.append(crv)
            L = _profile(st, 0)
            if prev is None: adv = -np.nanmin(L)
            else:
                R = prev; ok = ~np.isnan(R) & ~np.isnan(L); lone = np.nanmax(R)-np.nanmin(L)
                if ok.sum(): dd = (R-L)[ok]; tight = dd.max(); adv = max(tight+c['gap'], np.mean(dd)*.55+tight*.45+c['gap']*1.35 if ok.sum() > 3 else 0, lone*.72+c['gap']*.2)
                else: adv = lone+c['gap']*.35
                if ch in '-–—=+→×~.,:;' or last in '-–—=+→×~:': adv = max(adv, lone+c['gap']*(.35 if ch in '.,:;' else .75))
                adv += tracking/u+g.normal(0, .12*wild*c['jit']/.1*.6)
            st = [s+[adv, 0] for s in st]; res += st; prev = _profile(st, 1); last = ch
        return res, (max(s[:, 0].max() for s in res) if res else 0)
    rows = []
    for para in text.split('\n'):
        row, rx = [], 0.
        for wd in para.split(' '):
            if not wd: rx += c['space']*.6; continue
            st, ww = word(wd)
            if width and row and (rx+ww)*u > width: rows.append((row, rx-c['space'])); row, rx = [], 0.
            row += [s+[rx, 0] for s in st]; rx += ww+c['space']*(1+g.normal(0, .10*wild))+tracking/u
        rows.append((row, rx-c['space']))
    out = []; ph = g.uniform(0, 6)
    for r, (row, rw) in enumerate(rows):
        off = {'left': 0, 'center': -rw/2, 'right': -rw}[align]; tilt = g.normal(0, .006*wild*(c['base']/.2))
        for s in row:
            d = np.hypot(np.gradient(s[:, 0]), np.gradient(s[:, 1])); a = np.unwrap(np.arctan2(np.gradient(s[:, 1]), np.gradient(s[:, 0]))); k = np.abs(np.gradient(a))/np.maximum(d, .05)
            n = min(9, len(k)); k = np.convolve(np.pad(k, n//2, 'edge'), np.ones(n)/n, 'valid')[:len(s)]; ln = _arc(s); T = ln/max(ln[-1], 1e-6)
            sp = 1/(1+1.6*k); sp *= np.clip(np.minimum(ln, (ln[-1]-ln)*1.4)/2.2, 0, 1)**.6; sp *= min(1, ln[-1]/6)        # slow in curves and at both ends
            p = np.clip(1.08-c['speed']*.62*sp-(.18*c['speed'])*T, .3, 1.15)
            xx = s[:, 0]+off; yy = s[:, 1]+c['base']*wild*math.sin(ph+r+(xx.mean() if len(xx) else 0)*.09)+tilt*xx
            out.append(np.stack([x+xx*u, y-yy*u+r*leading*height, p], 1))
    return out

# =====================================================================================================  specks and powder
@njit(fastmath=True, cache=True)
def _splat(A, xs, ys, rs, al, seed):
    H, W = A.shape
    for n in range(len(xs)):
        r = rs[n]; q = 1.0
        if r < .55: q = (r/.55)**2; r = .55
        m = r*1.4+1; h1 = _r01(n, 1, seed)*6.283; h2 = _r01(n, 2, seed)*6.283; el = .55+.45*_r01(n, 3, seed)
        for j in range(max(0, int(ys[n]-m)), min(H, int(ys[n]+m)+2)):
            for i in range(max(0, int(xs[n]-m)), min(W, int(xs[n]+m)+2)):
                dx = i+.5-xs[n]; dy = j+.5-ys[n]; a = math.atan2(dy, dx); d = math.sqrt(dx*dx+dy*dy)
                R = r*(1+(.20*math.sin(2*a+h1)+.13*math.sin(3*a+h2)+.07*math.sin(5*a+h1*2))*(1-el*.6)) if r > 1 else r
                c = min(1., max(0., R-d+.5))*q*al[n]; A[j, i] = 1-(1-A[j, i])*(1-c)
def _specks(A, P, density, rmin, rmax, seed, field=None, power=2.6, alpha=(.6, 1.)):
    """scatter irregular dots: density per cm2, radii in cm with a power law, accepted against an optional 0..1 probability field"""
    H, W = A.shape; w, h = W/P, H/P; N = int(density*w*h)
    if N < 1: return A
    q = np.random.default_rng(seed+4321).random((N, 5)); x, y = q[:, 0]*W, q[:, 1]*H
    if field is not None: keep = q[:, 2] < field[np.minimum(y.astype(int), H-1), np.minimum(x.astype(int), W-1)]; q, x, y = q[keep], x[keep], y[keep]
    r = rmin*(1-q[:, 3]*(1-(rmin/rmax)**(power-1)))**(-1/(power-1)); _splat(A, x, y, r*P, alpha[0]+(alpha[1]-alpha[0])*q[:, 4], seed); return A
def splatter(w, h, ppcm, x=None, y=None, radius=None, amount=1., size=.09, drag=0., angle=90, seed=0):
    """flicked drops of ink, bleach or paint as a MASK. (x,y) centre and radius in cm; size = typical drop radius; drag 0..1 throws tails along angle (degrees, 90 = down)"""
    k, W, H, P = _dims(w, h, ppcm); x = w/2 if x is None else x; y = h/2 if y is None else y; radius = min(w, h)*.4 if radius is None else radius
    g = np.random.default_rng(seed); N = int(260*amount); a = g.random(N)*2*np.pi; d = radius*np.abs(g.normal(0, .42, N))*(1+g.random(N)*.4); r = size*.22*(1-g.random(N)*.985)**(-.62); r = np.minimum(r, size*3.4)
    px, py = x+np.cos(a)*d, y+np.sin(a)*d; A = np.zeros((H, W), np.float32); _splat(A, px*P, py*P, r*P, np.ones(N), seed)
    if drag > 0:
        th = math.radians(angle); t = np.linspace(0, 1, 71)[1:]; big = r > size*.3
        for i in np.where(big)[0]:
            L = r[i]*(2+9*g.random())*drag; w0 = g.normal(0, .06); _splat(A, (px[i]+np.cos(th+w0)*L*t)*P, (py[i]+np.sin(th+w0)*L*t)*P, r[i]*np.maximum(.10, (1-t)**1.5*.8)*P, np.ones(70), seed+i)
            if g.random() < .5: _splat(A, np.array([(px[i]+np.cos(th+w0)*L*1.12)*P]), np.array([(py[i]+np.sin(th+w0)*L*1.12)*P]), np.array([r[i]*.22*P]), np.ones(1), seed+i)
    return _down(A, k)

def pencil(strokes, w, h, ppcm, width=.09, color='#3a3b3f', soft=.55, seed=0):
    """graphite or coloured pencil on toothy paper. width in cm (0.05-0.25); soft 0 = 4H, 1 = 6B"""
    k, W, H, P = _dims(w, h, ppcm); A = np.zeros((H, W), np.float32); tooth = _n(W, H, P, .034, seed+1, 3, .85)*1.25+_n(W, H, P, .11, seed+2, 2)*.35+.5
    for n, st in enumerate(strokes):
        st = _resample(st, .02); p = st[:, 2] if st.shape[1] > 2 else np.ones(len(st)); T = _tile(st, width/2*(.7+.35*p), W, H, P, seed+n, wob=width*.12, wobscale=.03)
        if T is None: continue
        x0, y0, f = T; c = f['cov']; sl = (slice(y0, y0+c.shape[0]), slice(x0, x0+c.shape[1])); pr = np.interp(f['s'], _arc(st), p).astype(np.float32)*(.42+.42*soft)
        lean = 1-.35*np.clip(f['u']/np.maximum(f['r'], 1e-3)*.7+.3, 0, 1)                                 # the lead leans: one side of the line is softer
        pr = pr*lean*(1-.45*np.clip(f['d'], 0, 1)**3)*(1+_along(f['u'], f['s'], c, seed+n, width*.3, .8, 2, .6, P)*.5); a = smoothstep(1.02-pr, 1.42-pr*1.05, tooth[sl]+.30)
        A[sl] = 1-(1-A[sl])*(1-c*a*(.62+.33*soft))*(1-f['acc']*a*.3)
    return _down(core.ink(A, color), k)
def brush(strokes, w, h, ppcm, width=1.6, color='#0d0d0f', dry=.6, bristle=.6, splash=.4, opacity=1., seed=0):
    """loaded ink brush. width in cm at full pressure. dry 0 = dripping wet, 1 = scrubbing the last ink out. A third stroke column drives the width; without it the brush presses, swells and lifts by itself"""
    k, W, H, P = _dims(w, h, ppcm); A = np.zeros((H, W), np.float32); D = np.zeros((H, W), np.float32); g = np.random.default_rng(seed); tooth = _n(W, H, P, .030, seed+1, 3, .8)
    for n, st in enumerate(strokes):
        st = _resample(st, width*.05); L = float(_arc(st)[-1]); t = _arc(st)/L; sd = seed*97+n
        p = st[:, 2] if st.shape[1] > 2 else np.interp(t, [0, .03, .10, .45, .78, .93, 1], [.62, .98, .84, .78, .92, .6, .30])
        p = p*(1+_n(len(st), 1, 1/(width*.05), width*3, sd, 2)[0]*.22); T = _tile(st, width/2*p, W, H, P, sd, wob=width*.018, wobscale=width*.3, gap=3)
        if T is None: continue
        x0, y0, f = T; c = f['cov']; h0, w0 = c.shape; sl = (slice(y0, y0+h0), slice(x0, x0+w0)); q = f['u']/np.maximum(f['r'], 1e-3); v = q*width/2; m = (c > 0).astype(np.float32)
        fine = _along(v, f['s'], m, sd, .022+.010*width, width*7, 2, .7, P); clump = _along(v, f['s'], m, sd+50, .16*width, width*9, 3, .6, P); tt = f['s']/L; pr = np.interp(f['s'], _arc(st), p).astype(np.float32)
        dr = dry*(np.clip(tt, 0, 1.1)**1.5*1.05*min(1.25, (L/(width*7))**.35)+np.clip(.8-pr, 0, 1)*.6)
        wet = .80-dr*1.12+bristle*(fine*1.35+clump*1.5)*(.18+dr*1.1)+tooth[sl]*(.10+1.0*dr)-np.abs(q)**5*.38*dr
        a = smoothstep(-.03, .10+.10*dr, wet)
        tail = 1.02-(.03+.16*bristle)*np.clip(.5+fine*1.6+clump*1.4, 0, 1.4); a *= 1-smoothstep(tail-.004, tail+.012, tt)          # bristles leave the paper one by one
        head = -.004+.02*bristle*np.clip(.3+fine*1.2, 0, 1)*width/max(L, .1)*4; a *= smoothstep(head-.002, head+.006*width/max(L, .1)*4, tt+f['r']/L*.8)
        den = 1-.20*np.clip(tt, 0, 1)*dry+fine*.35+np.exp(-((1-np.clip(f['d'], 0, 1))*f['r']/.03)**1.3)*.14*(1-np.minimum(dr, 1)); D[sl] = np.where(a*c > .05, np.maximum(D[sl]*.6, den), D[sl]); A[sl] = 1-(1-A[sl])*(1-c*a)*(1-f['acc']*a)
        if splash > 0:
            N = int(splash*(14+L*1.6)); i = g.integers(0, len(st), N); far = np.abs(g.normal(0, 1, N))*width*.55+width*.42*p[i]; ang = g.random(N)*2*np.pi; r = .010*width**.5*(1-g.random(N)*.97)**(-.75)
            _splat(A, (st[i, 0]+np.cos(ang)*far)*P, (st[i, 1]+np.sin(ang)*far)*P, np.minimum(r, .11*width)*P, np.ones(N), sd)
    return _down(_out(_ink_col(color, np.where(D > 0, .55+.45*D, 1)), A*opacity), k)

# ------------------------------------------------------------------------------------- chalk
def _tooth(W, H, P, seed): return _n(W, H, P, .050, seed+1, 4, .85)*1.1+_n(W, H, P, .30, seed+2, 3)*.55
def _powder(A, P, color, dust, seed, fall=1., shift=.5):
    """turn a deposit map into powder: haze, gravity fallout, crumbs, faint tint variation"""
    H, W = A.shape; 
    if dust > 0:
        n1 = np.clip(.5+_n(W, H, P, 1.4, seed+31, 4, .6)*1.7, 0, 1.4); gr = np.clip(.5+_n(W, H, P, .022, seed+32, 2, .9)*2.2, 0, 1.6)
        near = _bl(A, .10*P); far = _bl(A, .62*P); M = np.float32([[1, 0, 0], [0, 1, shift*P]]); far2 = cv2.warpAffine(far, M, (W, H))
        haze = dust*(near*.26+(far*.45+far2*.55)*.75*n1)*gr
        spot = np.zeros((H, W), np.float32); fld = np.clip((far*.5+far2*.9)*.9*n1+near*.35, 0, 1)
        _specks(spot, P, 130*dust*fall, .006, .040, seed+33, fld*.8, 3.1, (.25, .85)); _specks(spot, P, 4*dust*fall, .025, .075, seed+34, fld, 3., (.5, .95))
        A = 1-(1-A)*(1-np.clip(haze, 0, .6))*(1-spot*.9)
    v = _n(W, H, P, .5, seed+35, 4)*.05; return _out(hex2rgb(color)*(1+v[..., None]*1.2-.02), A)
def chalk(strokes, w, h, ppcm, width=.7, color='#f4f1e8', pressure=.62, dust=.5, seed=0):
    """stick of chalk dragged over cloth or board. width in cm; pressure .3 (ghost) - .9 (packed)"""
    k, W, H, P = _dims(w, h, ppcm); A = np.zeros((H, W), np.float32); tooth = _tooth(W, H, P, seed)
    for n, st in enumerate(strokes):
        st = _resample(st, width*.07); p = st[:, 2] if st.shape[1] > 2 else np.ones(len(st)); T = _tile(st, width/2*(.86+.14*p), W, H, P, seed+n, wob=.035, wobscale=.10)
        if T is None: continue
        x0, y0, f = T; c = f['cov']; sl = (slice(y0, y0+c.shape[0]), slice(x0, x0+c.shape[1])); q = np.clip(f['d'], 0, 1); pr = pressure*(.62+.42*np.interp(f['s'], _arc(st), p).astype(np.float32))
        lat = _along(f['u'], f['s'], c, seed*31+n, width*.13, 2.6, 4, .75, P); pr = pr+lat*.36-.22*q**6-.10*(1-q)*(1-pressure)
        A[sl] = 1-(1-A[sl])*(1-c*smoothstep(.40-pr, .74-pr*.80, tooth[sl])*np.clip(.70+pr*.4, 0, .97))
    return _down(_powder(A, P, color, dust, seed), k)
def chalk_fill(mask, ppcm, color='#f4f1e8', pressure=.6, angle=-32, width=.55, dust=.5, seed=0):
    """fill any mask with scribbled chalk: visible to-and-fro strokes at `angle`, broken edges, dust. width = stick width in cm"""
    k = _k(ppcm); m = _up(mask, k); H, W = m.shape; P = ppcm*k; X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/P, (np.arange(H, dtype=np.float32)+.5)/P); a = math.radians(angle); u = X*math.cos(a)+Y*math.sin(a); v = Y*math.cos(a)-X*math.sin(a)
    v = v+_n(W, H, P, 3.5, seed+3, 3)*width*1.1+np.abs(((u/9+_n(W, H, P, 2., seed+4, 2)*.15) % 1)-.5)*width*1.2; one = np.ones_like(m)
    band = np.abs((v/(width*.86)) % 1-.5)*2; lat = _fbm_xy(v/.085, u/3.2, one, seed*31+5, 4, .75, .085*P); e = m+_n(W, H, P, .07, seed+6, 3, .8)*.35*(m > .02)*(m < .98); d = sdf(m)/P
    edge = np.exp(-(np.maximum(d, 0)/.10)**1.5); pr = pressure+lat*.45-.34*band**5+.20*edge*(.6+_n(W, H, P, .5, seed+7, 3)*1.4)
    d2 = d+_n(W, H, P, .09, seed+8, 4, .75)*.085; c = np.clip(d2*P+.5, 0, 1); A = c*smoothstep(.40-pr, .74-pr*.80, _tooth(W, H, P, seed))*np.clip(.70+pr*.4, 0, .97)
    return _down(_powder(A, P, color, dust, seed), k)
def chalk_dust(w, h, ppcm, x=None, y=None, radius=5., amount=.7, color='#f4f1e8', burst=.6, seed=0):
    """a clap of chalk: billowing settled cloud. (x,y) and radius in cm; burst 0 = soft puff, 1 = radial slap"""
    k, W, H, P = _dims(w, h, ppcm); x = w/2 if x is None else x; y = h/2 if y is None else y; X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/P-x, (np.arange(H, dtype=np.float32)+.5)/P-y)
    wx = _n(W, H, P, radius*.8, seed+1, 3, .5); wy = _n(W, H, P, radius*.8, seed+2, 3, .5); R = np.hypot(X+wx*radius*.5, Y+wy*radius*.5)/radius; th = np.arctan2(Y+wy*radius*.06, X+wx*radius*.06); one = np.ones_like(X)
    ray = _fbm_xy(np.cos(th)*7+3, np.sin(th)*7+R*.9, one, seed+3, 4, .7, 200.)*smoothstep(.10, .9, R); bil = _fbm_xy(X/radius*2.6+wx*.7, Y/radius*2.6+wy*.7, one, seed+4, 6, .58, radius/2.6*P)
    puff = np.exp(-(R*(1.10-ray*.85*burst))**1.5*1.7); dens = puff*np.clip(.72+bil*1.15+ray*burst*.7, .05, 1.5)*amount*1.55; gr = _n(W, H, P, .026, seed+5, 3, .9)
    A = np.clip(smoothstep(.72-dens*.95, 1.05-dens*.62, .5+gr*1.5)*np.clip(dens*1.9, 0, 1)*.86+dens*.16, 0, .95); f = np.clip(dens*1.1+_bl(puff, .8*P)*.35, 0, 1)
    _specks(A, P, 170*amount, .005, .040, seed+6, f*.9, 3., (.3, .95)); _specks(A, P, 1.6*amount, .02, .07, seed+7, f, 3., (.6, 1.))
    return _down(_out(hex2rgb(color)*(1+_n(W, H, P, .8, seed+8, 3)[..., None]*.05-.01), A), k)

# ------------------------------------------------------------------------------------- the hand
@njit(parallel=True, fastmath=True, cache=True)
def _gabor(I, th, M, K, r, nk):
    H, W = I.shape; o = np.zeros_like(I)
    for j in prange(H):
        for i in range(W):
            if M[j, i] <= 0: continue
            k = int(th[j, i]/math.pi*nk+.5) % nk; s = 0.0
            for b in range(-r, r+1):
                y = min(H-1, max(0, j+b))
                for a in range(-r, r+1): s += K[k, b+r, a+r]*I[y, min(W-1, max(0, i+a))]
            o[j, i] = math.tanh(s*3.2)
    return o
_HC = {}
def _hand_maps(size, spread, seed):
    """contact height, ridge pattern and creases of a right hand (thumb left) at a fixed 90 px/cm. cached"""
    key = (round(size, 2), round(spread, 2), seed)
    if key in _HC: return _HC[key]
    P = 90.; L = size; W, H = int(L*1.16*P), int(L*1.20*P); g = np.random.default_rng(seed+11); ox, oy = .60, .075
    X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/P/L-ox, (np.arange(H, dtype=np.float32)+.5)/P/L-oy)          # hand units, middle fingertip near (0,0), wrist y=1
    wob = [_n(W, H, P, L*.09, seed+i, 3)*.012 for i in (1, 2)]; Xw, Yw = X+wob[0], Y+wob[1]; h = np.full((H, W), -1., np.float32); C = np.zeros((H, W), np.float32); S = np.zeros((H, W), np.float32); wt = np.full((H, W), 1e-4, np.float32)
    crease = np.zeros((H, W), np.float32)
    def dome(cx, cy, rx, ry, a=0, k=1., p=2.): a = math.radians(a); x, y = Xw-cx, Yw-cy; u = (x*math.cos(a)+y*math.sin(a))/rx; v = (y*math.cos(a)-x*math.sin(a))/ry; return k*(1-(np.abs(u)**p+np.abs(v)**p)**(2/p))
    def smax(a, b, k=.18): d = np.clip(.5+.5*(a-b)/k, 0, 1); return b*(1-d)+a*d+k*d*(1-d)
    def orient(th, w):
        nonlocal C, S, wt; C += np.cos(2*th)*w; S += np.sin(2*th)*w; wt += w
    def cut(pts, width, depth=1.):
        nonlocal crease
        st = lines([(a*L, b*L) for a, b in pts]); st = _resample(st, .05); n = len(st); st = st+np.stack([_n(n, 1, 20, .45, seed+int(1e4*abs(pts[0][0]))+q, 4, .6)[0]*.09 for q in (0, 1)], 1); st += [ox*L, oy*L]
        t = np.linspace(0, 1, n); T = _tile(st, width/2*np.minimum(1, np.minimum(t*6+.25, (1-t)*4+.1)), W, H, P, seed+3, wob=.012, wobscale=.05)
        if T is not None: x0, y0, f = T; c = f['cov']*depth; crease[y0:y0+c.shape[0], x0:x0+c.shape[1]] = np.maximum(crease[y0:y0+c.shape[0], x0:x0+c.shape[1]], c)
    # palm: six pads that merge, and a hollow in the middle that barely touches
    pads = [dome(-.128, .535, .066, .058, -12), dome(-.028, .512, .058, .056, -4), dome(.070, .528, .057, .056, 8), dome(.158, .578, .054, .062, 20), dome(.145, .770, .088, .205, 7, 1.12, 2.3), dome(-.092, .800, .098, .185, 24, 1.15, 2.2), dome(.03, .955, .125, .050, 0, .5)]
    palm = pads[0]
    for q in pads[1:]: palm = smax(palm, q, .30)
    palm = smax(palm, dome(.015, .690, .150, .150, 0, .44), .22); h = np.maximum(h, palm)
    pw = lambda q: np.exp(np.clip(q, -6, 1.2)*3.5); orient(np.arctan2(X+.255, -(Y-.70)), pw(pads[5])*1.3); orient(np.full_like(X, math.radians(-24))+(Y-.77)*1.1, pw(pads[4])*1.2)
    for q, a in zip(pads[:4], (12, 2, -8, -20)): orient(np.full_like(X, math.radians(a))+(X-.02)*1.2, pw(q)*.8)
    orient(np.radians(-10)+X*1.6, pw(pads[6])*.5)
    for q, w_, d_ in (([(.222, .612), (.13, .628), (.03, .606), (-.050, .552), (-.075, .508)], .125, 1), ([(-.206, .600), (-.10, .628), (.02, .690), (.125, .770)], .115, 1), ([(-.206, .592), (-.10, .640), (-.028, .730), (-.004, .84), (-.030, .955)], .135, 1), ([(.022, .92), (.018, .80), (.026, .69), (.012, .60)], .06, .7), ([(.10, .93), (.115, .84), (.13, .78)], .04, .5)): cut(q, w_*size/19, d_)
    for _ in range(26): a = g.uniform(-.17, .2); b = g.uniform(.55, .93); t = g.uniform(0, 3.14); l = g.uniform(.02, .06); cut([(a, b), (a+math.cos(t)*l*.5+g.normal(0, .004), b+math.sin(t)*l*.5), (a+math.cos(t)*l, b+math.sin(t)*l)], g.uniform(.018, .034), g.uniform(.3, .75))
    # fingers: base x,y / angle / length of proximal, middle, distal contact / half width
    F = [(-.128, .455, -10, (.118, .100, .140), .0475), (-.020, .425, -1.5, (.132, .115, .145), .0490), (.082, .448, 7, (.122, .108, .142), .0465), (.172, .512, 19, (.092, .080, .122), .0400), (-.195, .700, -47, (.0, .118, .172), .0580)]
    for i, (bx, by, an, seg, hw) in enumerate(F):
        an = math.radians((an+1.5)*spread-1.5+g.normal(0, .8)) if i < 4 else math.radians(an*(.75+.25*spread)); bend = (0.10, .03, -.05, -.16, .30)[i]; dx, dy = math.sin(an), -math.cos(an); pos = .008; tot = sum(seg)
        U = (X-bx)*math.cos(an)+(Y-by)*math.sin(an); V = (X-bx)*dx+(Y-by)*dy; U = U+bend*np.clip(V, 0, 1)**2-bend*tot*np.clip(V, 0, 1)*.55; Uw, Vw = U+wob[0]*.6, V+wob[1]*.6; loc = lambda u, v: (bx+(u-bend*v*v+bend*tot*v*.55)*math.cos(an)+v*dx, by+(u-bend*v*v+bend*tot*v*.55)*math.sin(an)+v*dy)
        for j, sl in enumerate(seg):
            if sl == 0: continue
            c = pos+sl/2; w_ = hw*(.97, .93, 1.0)[j]; e = 2.7 if j < 2 else 2.25; v = (Vw-c)/(sl/2*1.0); 
            wtap = 1-.10*np.clip(v, 0, 1)**2 if j == 2 else 1-.05*(1-v*v)*0; q = (1-np.abs(Uw/(w_*wtap))**e-np.abs(v)**(6 if j < 2 else 2.6+2.2*(v < 0)))*(1.0, .92, 1.18)[j]; h = smax(h, q, .22) if j else smax(h, q, .10)
            w0 = pw(q)
            if j == 2:                                                              # whorl or loop: orientation from its cores and deltas
                x, y = U/hw, (V-(pos+sl*.52))/hw; two = i in (1, 3, 4); th = np.zeros_like(X); lp = [(0., .30), (.05, -.22)] if two else [(.06*(-1)**i, .12)]; dl = [(-1.15, -1.0), (1.15, -1.05)] if two else [(1.1*(-1)**i, -.95)]
                for px, py in dl: th -= .5*np.arctan2(y-py, x-px)
                for px, py in lp: th += .5*np.arctan2(y-py, x-px)
                orient(an-th, w0*2.5)
            else: orient(an+np.radians((-7, 9)[j]*(1 if i < 2 else -1))-U/hw*.22, w0*1.4)
            pos += sl
            if j < 2 and (i < 4 or j == 1):
                for e_, wd in ((-.0025, .055), (.0075, .030)): cut([loc(-hw*1.05, pos+e_-.002), loc(0, pos+e_+.0015), loc(hw*1.05, pos+e_-.002)], wd*size/19, .95)
        cut([loc(-hw*1.05, .004), loc(0, .007), loc(hw*1.05, .003)], .06*size/19, .9)
    th = (.5*np.arctan2(S, C)) % math.pi; M = (h > -.5).astype(np.float32); per = .054*(size/19)**.5*P; r = 7; nk = 48; yy, xx = np.mgrid[-r:r+1, -r:r+1]; K = np.empty((nk, 2*r+1, 2*r+1), np.float32)
    for i in range(nk):
        a = math.pi*i/nk; al = xx*math.cos(a)+yy*math.sin(a); ac = yy*math.cos(a)-xx*math.sin(a); q = np.exp(-(al/3.6)**2/2-(ac/2.5)**2/2)*np.cos(2*np.pi*ac/per); q -= q.mean(); K[i] = q/np.abs(q).sum()*2.2
    I = _n(W, H, P, .05, seed+21, 2, .7)*2
    for _ in range(7): I = _gabor(I, th.astype(np.float32), M, K, r, nk)
    _HC.clear(); _HC[key] = (h, I, crease, P, W, H); return _HC[key]
def handprint(ppcm, size=19., hand='right', color='#f4f1e8', pressure=.6, smear=.25, smear_angle=80, dust=.55, spread=1., ridges=1., rotate=0, seed=0):
    """a real chalked palm print on its own transparent canvas (about 1.35 x size wide). size = wrist to middle fingertip in cm.
    pressure .35 light touch .. .85 full slap; smear 0..1 drags parts of it along smear_angle (90 = down); spread .3 closed .. 1.4 splayed fingers"""
    k = _k(ppcm); P = ppcm*k; h, I, cr, P0, W0, H0 = _hand_maps(size, spread, seed); mg = int(round(size*.09*ppcm))*k; w, hh = int(round(W0/P0*ppcm))*k, int(round(H0/P0*ppcm))*k; W, H = w+2*mg, hh+2*mg
    def r(a, bg=0.): b = np.full((H, W), bg, np.float32); b[mg:mg+hh, mg:mg+w] = cv2.resize(a, (w, hh), interpolation=cv2.INTER_CUBIC if P > P0 else cv2.INTER_AREA); return b
    h, I, cr = r(h, -1.), r(I), r(cr); big = _n(W, H, P, size*.13, seed+41, 3); mid = _n(W, H, P, .55, seed+42, 4, .65); tooth = _tooth(W, H, P, seed+43)
    touch = h+mid*.22+big*.42-(.50-pressure*.62); body = smoothstep(-.06, .20, touch); pr = np.clip(.10+pressure*.62+np.clip(touch, 0, 1)*.42+big*.55+mid*.30, 0, 1.25)      # how hard this spot pressed
    rim = np.exp(-((touch-.05)/.09)**2)*.16                                                                                                                    # powder is squeezed to the edge of each pad
    dep = body*smoothstep(.58-pr*.62, .98-pr*.52, .36+I*.30*ridges*(1.18-pr*.45)+tooth*.62+rim)*(1-cr*np.clip(1.1-pr*.35, 0, 1))
    if smear > 0:
        a = math.radians(smear_angle); lm = np.clip(.5+_n(W, H, P, size*.22, seed+44, 2)*1.7-(.70-smear*.6), 0, 1)*1.5; lm = np.minimum(lm, 1); n = 22; L = size*.16*(.35+smear)*P; acc = np.zeros_like(dep); X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)); tot = 0; src = _bl(dep, .02*P)
        for i in range(n): t = i/(n-1); wt_ = (1-t)**1.2+.02; acc += cv2.remap(src, X-math.cos(a)*L*t*lm, Y-math.sin(a)*L*t*lm, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)*wt_; tot += wt_
        u = X/P*math.cos(a)+Y/P*math.sin(a); v = Y/P*math.cos(a)-X/P*math.sin(a); st = _fbm_xy(v/.09, u/4., np.ones_like(u), seed+45, 4, .75, .09*P); acc = acc/tot; drag = np.clip(acc*1.5*np.clip(.62+st*1.5+tooth*.5, 0, 1.5), 0, 1)
        dep = dep*(1-lm*.75)+drag*np.minimum(1, lm*1.15)*(1-dep*(1-lm*.75))
    out = _powder(np.clip(dep, 0, 1)*np.clip(.72+pr*.25, 0, .97), P, color, dust, seed+46, 1.1, .35)
    if hand == 'left': out = out[:, ::-1].copy()
    out = _down(out, k); return core.rotate(out, -rotate) if rotate else out

# =====================================================================================================  print on cloth
def _split(art, color):
    """accept a mask + colour, or an RGBA image. returns mask, rgb array (HxWx3 or 1x1x3)"""
    if art.ndim == 3: return art[..., 3], (art[..., :3] if color is None else hex2rgb(color)[None, None])
    return art, hex2rgb(color or '#f4f1ea')[None, None]
def _up_rgb(c, k): return c if k == 1 or c.shape[0] == 1 else cv2.resize(c, None, fx=k, fy=k, interpolation=cv2.INTER_LINEAR)
def _uni(n): s = float(n.std())+1e-6; return (.5+.5*np.tanh(n/s*.86)).astype(np.float32)       # noise -> roughly uniform 0..1
@njit(parallel=True, fastmath=True, cache=True)
def _knit_k(W, H, px, wx, wy, pw, pc, seed):
    o = np.empty((H, W), np.float32); fade = min(1., max(0., (pc/px-1.6)/1.6))
    for j in prange(H):
        for i in range(W):
            x = ((i+.5)*px+wx[j, i])/pw; y = ((j+.5)*px+wy[j, i])/pc; c = math.floor(x); f = x-c-.5; a = abs(f); v = y+a*1.35; n = math.floor(v); g = v-n-.5
            leg = max(0., 1-((a-.25)/.26)**2); st = max(0., 1-(g/.62)**2); t = .82+.36*(_r01(int(c), int(n), seed)-.5)+.25*(_r01(int(c), 7, seed)-.5)
            o[j, i] = (leg**.7*(.35+.65*st)*t-.5)*fade+.5
    return o
def knit(w, h, ppcm, wale=.072, seed=0):
    """height map 0..1 of the face of cotton jersey (V stitches). w,h in cm. multiply, threshold or light it"""
    return _knit(int(round(w*ppcm)), int(round(h*ppcm)), ppcm, wale, seed)
def _knit(W, H, P, wale=.072, seed=0): return _knit_k(W, H, 1./P, _n(W, H, P, 5., seed+61, 3)*.18, _n(W, H, P, 5., seed+62, 3)*.18, wale, wale*.80, seed)

def plastisol(art, ppcm, color=None, thickness=.018, gloss=.35, weave=.5, texture=.5, seed=0):
    """screen-printed plastisol that sits ON the cloth: rolled edge, orange peel, jersey telegraphing through. art = mask + color, or an RGBA image.
    thickness in cm: .010 thin, .018 normal, .06 high-density, .14 puff"""
    k = _k(ppcm); m, c = _split(art, color); m = _up(m, k); c = _up_rgb(c, k); P = ppcm*k; H, W = m.shape; puff = smoothstep(.05, .13, np.float32(thickness)); d = sdf(m)/P; kn = _knit(W, H, P, seed=seed)
    bev = .022+thickness*1.05; t = np.clip(d/bev, 0, 1); prof = np.sqrt(np.maximum(1-(1-t)**2, 0)); hm = _bl(prof*thickness*P, .010*P)
    peel = _n(W, H, P, .13, seed+1, 3, .55)*.0062*texture*(1+puff*.9)+_n(W, H, P, .035, seed+2, 2)*.0011*texture*(1+puff*1.5)+_n(W, H, P, 2.2, seed+3, 2)*.02*weave; hm = hm+peel*P+(_bl(kn, .012*P)-.5)*.0085*weave*(1-puff*.8)*P
    s = _relief(hm, 1.15); lit = 1+s*_sg(s, .30, .52)*(1+.25*puff); sp = np.clip(s*1.25-.02, 0, 1); spec = gloss*(sp**2*.55+np.clip(.5+_n(W, H, P, 9., seed+4, 2)*1.6, 0, 1)*np.clip(.035+s*.5, 0, .2))
    pin = np.zeros((H, W), np.float32); _specks(pin, P, .10*texture, .006, .013, seed+5); a = np.clip(m+(m > .02)*(m < .98)*(kn-.5)*.5*weave*(1-puff), 0, 1)*(1-pin*.85); v = 1+_n(W, H, P, 3.5, seed+6, 3)*.05
    dark = float(np.mean(c)) < .18; rgb = (c+(.045 if dark else 0))*(lit*v)[..., None]+spec[..., None]*(.55 if dark else .8); return _down(_out(rgb, a), k)

@njit(parallel=True, fastmath=True, cache=True)
def _voro(X, Y, M, seed, jit):
    """distance to the nearest cell border, and a random number per cell"""
    H, W = X.shape; D = np.full((H, W), np.float32(9)); C = np.zeros((H, W), np.float32)
    for j in prange(H):
        for i in range(W):
            if M[j, i] <= 0: continue
            x = X[j, i]; y = Y[j, i]; ix = int(math.floor(x)); iy = int(math.floor(y)); b = 1e9; bx = 0.; by = 0.; ci = 0; cj = 0
            for q in range(-1, 2):
                for p in range(-1, 2):
                    a = ix+p; c = iy+q; dx = a+.5+(_r01(a, c, seed)-.5)*jit-x; dy = c+.5+(_r01(a, c, seed+1)-.5)*jit-y; r = dx*dx+dy*dy
                    if r < b: b = r; bx = dx; by = dy; ci = a; cj = c
            e = 1e9
            for q in range(-2, 3):
                for p in range(-2, 3):
                    a = ci+p; c = cj+q
                    if p == 0 and q == 0: continue
                    dx = a+.5+(_r01(a, c, seed)-.5)*jit-x; dy = c+.5+(_r01(a, c, seed+1)-.5)*jit-y; ex = dx-bx; ey = dy-by; L = math.sqrt(ex*ex+ey*ey)
                    if L > 1e-6: e = min(e, (.5*(bx+dx)*ex+.5*(by+dy)*ey)/L)
            D[j, i] = e; C[j, i] = _r01(ci, cj, seed+2)
    return D, C
def crack(img, ppcm, amount=.5, stretch=0., size=.5, stress=None, folds=3, seed=0):
    """aged plastisol that has been worn and washed for ten years. Cracks open ACROSS the pull of the cloth: stretch = angle of the pull in degrees (0 = sideways, so cracks run vertical).
    size = typical flake in cm; stress = optional 0..1 map of where it is worst; folds = number of long wash creases"""
    k = _k(ppcm); a0 = _up(img[..., 3], k); c = _up_rgb(img[..., :3], k); P = ppcm*k; H, W = a0.shape; w, h = W/P, H/P; g = np.random.default_rng(seed); M = (cv2.dilate(a0, np.ones((3, 3), np.uint8)) > 0).astype(np.float32)
    X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/P, (np.arange(H, dtype=np.float32)+.5)/P); th = math.radians(stretch)
    st = np.clip(.42+_n(W, H, P, max(w, h)*.28, seed+1, 4, .55)*1.7, 0, 1.2)
    if stress is not None: st = st*.45+_up(stress, k)*.75
    for _ in range(folds):
        a = th+math.pi/2+g.normal(0, .55); x0, y0 = g.random()*w, g.random()*h; dd = (X-x0)*math.sin(a)-(Y-y0)*math.cos(a)+_n(W, H, P, 5., seed+int(g.integers(1e6)), 3)*1.2; al = (X-x0)*math.cos(a)+(Y-y0)*math.sin(a); st = st+np.exp(-(dd/.28)**2)*np.exp(-(al/(h*.38))**2)*.45
    # cracks: three generations, each narrower, warped so they never read as cells
    wx = _n(W, H, P, size*1.7, seed+2, 4, .48)*size*.55+_n(W, H, P, .10, seed+6, 2)*.022; wy = _n(W, H, P, size*1.7, seed+3, 4, .48)*size*.55+_n(W, H, P, .10, seed+7, 2)*.022; U = (X+wx)*math.cos(th)+(Y+wy)*math.sin(th); V = (Y+wy)*math.cos(th)-(X+wx)*math.sin(th); gap = np.full((H, W), -9., np.float32); lip = np.zeros((H, W), np.float32)
    for i, (sc, asp, wd, off, need) in enumerate(((1., 1.9, .034, 0., -.04), (.43, 1.6, .017, 3.3, .20), (.18, 1.3, .009, 7.7, .46))):
        s = size*sc; D, C = _voro(U/s+off, V/(s*asp)+off, M, seed*17+i*5+3, .92); D = D*s
        ww = wd*(size/.5)**.4*np.clip((st+_n(W, H, P, s*3.2, seed+10+i, 3)*1.25)*(.35+1.15*amount)-need-.12+amount*.12, -.25, .85)*(1+_n(W, H, P, .12, seed+20+i, 3, .7)*.7); gap = np.maximum(gap, ww-D); lip = np.maximum(lip, np.exp(-np.maximum(D-ww, 0)/.028)*np.clip(ww/.02, 0, 1))
        if i == 1: chip = np.clip((C-(1.10-amount*.36*st))*9, 0, 1)*np.clip((D+_n(W, H, P, .08, seed+30, 3, .8)*.09-.005)*P*.7, 0, 1)
    fine = _n(W, H, P, .035, seed+31, 3, .8); op = np.clip(gap*P+.5+np.clip(fine, -.3, .3)*.5*(gap > -.004), 0, 1); kn = _knit(W, H, P, seed=seed+5); chip = chip*smoothstep(.15, .45, st*amount*1.3); wear = smoothstep(1.12, 1.42, kn*.42+fine*.35+st*amount*.75+lip*.18*amount)
    a = a0*(1-op)*(1-chip*np.clip(.86+(kn-.5)*-.8, 0, 1))*(1-wear*.85); hm = (lip*.016*(.4+amount)-op*.012-chip*.014)*P; s = _relief(_bl(hm, .008*P), 1.1); rgb = c*(1+s*_sg(s, .32, .55))[..., None]; L = rgb.mean(-1, keepdims=True); f = .10*amount; rgb = rgb*(1-f)+(L*.8+.16)*f
    return _down(_out(rgb, a), k)
def distress(img, ppcm, amount=.45, weave=.6, patch=5., edges=.5, seed=0):
    """washed-out print: ink survives in the valleys of the knit and dies on its peaks, in patches of `patch` cm. weave 0 = powdery rub, 1 = every stitch shows. edges = extra wear at the outline"""
    k = _k(ppcm); a0 = _up(img[..., 3], k); c = _up_rgb(img[..., :3], k); P = ppcm*k; H, W = a0.shape; kn = _knit(W, H, P, seed=seed+5); hz = _n(W, H, P, patch, seed+1, 6, .56)*1.9; fine = _n(W, H, P, .045, seed+2, 4, .85)
    row = _n(W, H, P, (3.5, .10), seed+3, 3, .7)*.35+_n(W, H, P, (.10, 6.), seed+4, 3, .7)*.35; e = np.exp(-np.maximum(sdf(a0)/P, 0)/.16)*edges*.32 if edges else 0
    q = (kn-.5)*1.15*weave+fine*(1.15-.5*weave)+row*weave+hz*.62+e+(amount-.5)*1.75; lost = smoothstep(-.02, .34, q); thin = smoothstep(-.75, .25, hz*.6+(amount-.5)*1.6+(kn-.5)*.5*weave)*.30
    rgb = c*(1-.10*amount)+c.mean(-1, keepdims=True)*.10*amount; return _down(_out(rgb*(1+(kn[..., None]-.5)*.10*weave), a0*(1-lost)*(1-thin)), k)

def bleach(mask, ppcm, garment='#17171a', strength=.75, halo=.35, stops=None, seed=0):
    """dye taken OUT of the cloth. A mask becomes garment -> rust -> orange -> bone, soaked along the yarns. strength .3 rusty .. 1 bone white;
    halo in cm: .06-.12 = discharge print (crisp, no hand feel), .3-.8 = bleach pen or spray. stops = your own colours from edge to centre"""
    k = _k(ppcm); m = _up(mask, k); P = ppcm*k; H, W = m.shape; kn = _knit(W, H, P, seed=seed+5); d = sdf(m)/P if m.max() > .5 else np.full_like(m, -9.); soft = _bl(m, halo*.55*P)
    n = _n(W, H, P, halo*3.+.12, seed+1, 3, .5)*halo*min(1., .25+halo*2.2)+_n(W, H, P, (.035, .22), seed+2, 2, .6)*halo*.20+_n(W, H, P, (.22, .035), seed+3, 2, .6)*halo*.16; d = _bl(d, halo*.22*P)
    core_ = smoothstep(-halo*1.1, halo*.95, d+n)*np.clip(.45+soft*.9, 0, 1); con = np.clip(core_*(1+_n(W, H, P, 2.4, seed+4, 4)*.26)+(kn-.5)*.26*core_*(1.25-core_), 0, 1)
    g = hex2rgb(garment); L = float(g.mean()); warm = mix(garment, '#b4501a', .80); st = stops or [mix(garment, '#5a1d0c', .70), mix(garment, '#8f3512', .80), warm, '#dc8f4e', '#efc79b', '#f7ead6']
    top = .30+.70*strength; rgb = ramp(con**(1 if halo > .2 else .62)*top, [(i/(len(st)-1), s) for i, s in enumerate(st)])*(1+(kn[..., None]-.5)*.12); return _down(_out(rgb, smoothstep(.0, .34, con)), k)
def _expose(W, H, P, angle, folds, shade, seed):
    g = np.random.default_rng(seed+71); w, h = W/P, H/P; X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/P, (np.arange(H, dtype=np.float32)+.5)/P); a = math.radians(angle); u = (X-w/2)*math.cos(a)-(Y-h/2)*math.sin(a); R = abs(w*math.cos(a))/2+abs(h*math.sin(a))/2
    E = .80+.28*u/R+_n(W, H, P, 7., seed+72, 4)*.35
    for i in range(folds):
        b = g.choice([0, math.pi/2])+g.normal(0, .07); c = g.uniform(-.36, .36)*(h if abs(math.cos(b)) > .5 else w); t = (Y-h/2)*math.cos(b)-(X-w/2)*math.sin(b)-c+_n(W, H, P, 9., seed+80+i, 3)*.45; along = _n(W, H, P, 6., seed+90+i, 2)
        E = E-np.clip(.62+along*1.3, 0, 1)*(np.exp(-np.maximum(t, 0)/1.5)*smoothstep(-.05, .06, t)*.55-np.exp(-(t+.10)**2/.018)*.28)
    if shade is not None: E = E*(1-.94*_bl(shade, .014*P))
    return np.clip(E, 0, 1.15)
def _faded(c, F, tint):
    L = (c@np.float32([.3, .55, .15]))[..., None]; t = hex2rgb(tint); goal = .66*(c+(1-c)*.64)+.34*(.78+.22*L)*t; q = np.clip(F, 0, 1)[..., None]*np.float32([1., .96, .91]); q = np.clip(q, 0, 1); return c*(1-q)+goal*q
def sun_fade(img, ppcm, amount=.55, angle=45, folds=3, shade=None, tint='#f2e3c4', seed=0):
    """years in a shop window. Colours bleach toward warm bone from the direction `angle` (45 = top right), with crisp unfaded folds. shade = mask of something that lay on top and kept its colour"""
    H, W = img.shape[:2]; F = _expose(W, H, ppcm, angle, folds, shade, seed)*amount; o = img.copy(); o[..., :3] = np.clip(_faded(img[..., :3], F, tint), 0, 1); return o
def sun_print(mask, ppcm, garment='#2b3a4a', amount=.75, spread=2.5, tint='#f2e3c4', folds=0, seed=0):
    """an object left on the garment in the sun: the CLOTH around it fades, its silhouette keeps the dye. spread = how far (cm) the fade carries before it dissolves"""
    H, W = mask.shape; P = ppcm; d = -sdf(mask)/P; E = _expose(W, H, P, 45, folds, mask, seed); fall = 1-smoothstep(spread*.35, spread*1.15, np.maximum(_bl(d, spread*.12*P), 0)+_n(W, H, P, spread*2.2, seed+1, 3, .45)*spread*.9); X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)); e = np.minimum(np.minimum(X, W-1-X), np.minimum(Y, H-1-Y))/P
    e = e+_n(W, H, P, 5., seed+2, 2)*spread*.4; a = E*fall*smoothstep(.1, max(.4, spread*.5), e); c = _faded(hex2rgb(garment)[None, None], np.float32([[amount*1.15]]), tint)[0, 0]; k = _knit(W, H, P, seed=seed+5); return _out(c*(1+(k[..., None]-.5)*.06), np.clip(a*1.1, 0, 1))

# =====================================================================================================  print shop
def _lum(a):
    """darkness 0..1 of a mask (1 = black) or of an RGBA image on white"""
    return a if a.ndim == 2 else 1-((a[..., :3]@np.float32([.3, .59, .11]))*a[..., 3]+1-a[..., 3])
def riso(layers, ppcm, misregister=.07, grain=.55, solid=.93, seed=0):
    """risograph: layers = [(mask or darkness map, '#ink'), ...] printed one drum at a time, soy ink multiplying where they overlap. Continuous tones become grain-touch.
    misregister in cm (.03 good shop, .15 drunk). Prints as ink with alpha; on dark garments put a pale solid underneath"""
    k = _k(ppcm); P = ppcm*k; H, W = layers[0][0].shape[:2]; H, W = H*k, W*k; g = np.random.default_rng(seed); T = np.ones((H, W, 3), np.float32); A = np.ones((H, W), np.float32)
    for i, (m, col) in enumerate(layers):
        m = _up(_lum(m), k); a = g.uniform(0, 2*np.pi); r = misregister*(.65+.5*g.random())*(i > 0 or len(layers) == 1)*P; Mx = cv2.getRotationMatrix2D((W/2, H/2), g.normal(0, .09*misregister/.07)*(i > 0), 1); Mx[0, 2] += math.cos(a)*r; Mx[1, 2] += math.sin(a)*r; m = cv2.warpAffine(m, Mx.astype(np.float32), (W, H), flags=cv2.INTER_LINEAR)
        n = _uni(_n(W, H, P, .034, seed*7+i, 3, .9, ang=31)); hard = smoothstep(.90, 1., m); dot = smoothstep(n-.13, n+.13, m*1.02); cov = m*(1-grain)+dot*grain; cov = cov*(1-hard)+hard
        mot = _n(W, H, P, .07, seed*7+i+20, 4, .8)*.42*grain+_n(W, H, P, (.5, 9.), seed*7+i+30, 3)*.20+_n(W, H, P, 5., seed*7+i+40, 3)*.22; pit = smoothstep(.985-.05*grain, 1., n+mot*.12)*.8*grain; cov = cov*np.clip(solid+mot*.55, 0, 1)*(1-pit*hard)
        T *= 1-cov[..., None]*(1-hex2rgb(col)); A *= 1-cov
    A = 1-A; return _down(_out((T-(1-A)[..., None])/np.maximum(A, 1e-3)[..., None], A), k)
def photocopy(art, ppcm, color='#141414', contrast=.7, generations=3, streaks=.5, dirt=.5, seed=0):
    """copy of a copy. art = mask (1 = black) or an image read on white. Returns toner only (transparent where the paper was): burnt contrast, starved solids, drum lines, dirt"""
    k = _k(ppcm); P = ppcm*k; g = _up(_lum(art), k); H, W = g.shape; rough = _n(W, H, P, .020, seed+1, 3, .9)
    g = np.clip(g+1.1*(g-_bl(g, .22*P)), 0, 1)
    for i in range(generations): g = _bl(g, .0065*P); q = .60-.30*contrast; g = smoothstep(.5-q, .5+q, g+_n(W, H, P, .030, seed+2+i, 3, .85)*(.20+.25*contrast)*1.0)
    big = smoothstep(.55, 1., _bl(g, .30*P))*smoothstep(.3, 1., _bl(g, 1.*P)+.25); st = _n(W, H, P, (.045, 14.), seed+9, 4, .75)*1.1+_n(W, H, P, (.9, 5.), seed+10, 4)*1.3; mott = _n(W, H, P, .06, seed+11, 5, .85)
    starve = big*streaks*smoothstep(.02, .75, st+mott*.8+.24+.22*(generations > 2)); a = g*(1-smoothstep(-.05, .18, starve*.62+rough*.55-.24)*.9*np.clip(starve*2.5, 0, 1))*(1-np.clip(mott-.32, 0, 1)*1.5*big); a = a*np.clip(.96+rough*.35, 0, 1)
    if dirt: _specks(a, P, 5*dirt, .005, .045, seed+12, None, 3., (.4, .95)); X = _n(W, 1, P, (.03, 1), seed+13, 2)[0]; ln = np.clip((X-(.52-.06*dirt))*9, 0, 1)*.40*dirt; a = 1-(1-a)*(1-ln[None]*np.clip(.5+_n(W, H, P, (.03, 5.), seed+14, 4, .8)*2.4, 0, 1))
    return _down(core.ink(a, color), k)
def rubber_stamp(mask, ppcm, color='#8c1c24', pressure=.6, ink=.6, tilt=.5, ghost=.3, seed=0):
    """hand stamp: heavier on one side, solids mottle where the film splits, ink squeezed into an outline, pooled in places. pressure and ink 0..1; tilt = how crooked the hand was; ghost = marks from the edge of the rubber block"""
    k = _k(ppcm); m = _up(mask, k); P = ppcm*k; H, W = m.shape; g = np.random.default_rng(seed); X, Y = core.grid(W, H); a = g.uniform(0, 6.28); pl = (X*math.cos(a)/W+Y*math.sin(a)/H)*2; pr = pressure+pl*.42*tilt+_n(W, H, P, max(W, H)/P*.35, seed+1, 3)*.75*tilt
    d = np.clip(sdf(m)/P, -50, 50); tooth = _n(W, H, P, .032, seed+2, 4, .85); d = d+_n(W, H, P, .07, seed+3, 4, .7)*.020+(pr-.55)*.016; c = np.clip(d*P+.5, 0, 1); film = _n(W, H, P, .11, seed+4, 4, .72)
    ring = np.exp(-((d-.012)/.016)**2); moat = np.exp(-((d-.055)/.028)**2); pool = smoothstep(.22, .50, _n(W, H, P, .55, seed+5, 3))*ink; D = .20+pr*.75+ink*.28+film*.95*(1.25-pr*.7)+tooth*.75*(1.15-pr*.65)+ring*.36*ink-moat*.16+pool*.42
    al = smoothstep(.10, .66, D)*c; 
    if ghost: ys, xs = np.nonzero(m > .5); bx = np.array([xs.min(), xs.max(), ys.min(), ys.max()])/P if len(xs) else np.array([0, 1, 0, 1]); bx = bx.astype(np.float32); pad = .28; Xc, Yc = X/P+W/P/2, Y/P+H/P/2; q = np.maximum(np.abs(Xc-(bx[0]+bx[1])/2)-(bx[1]-bx[0])/2-pad, np.abs(Yc-(bx[2]+bx[3])/2)-(bx[3]-bx[2])/2-pad)+pl*.05; gh = np.exp(-(q/.028)**2)*smoothstep(.30-.1*ghost, .62, .30+_n(W, H, P, 1.6, seed+6, 4, .7)*1.1+tooth*.5)*ghost*1.5; al = 1-(1-al)*(1-np.clip(gh, 0, .8)); D = np.maximum(D, gh*.8)
    return _down(_out(_ink_col(color, .58+.42*np.clip(D, 0, 1.9)), al*np.clip(.70+.30*D, 0, .97)), k)

# =====================================================================================================  paper and tape
def _facets(W, H, P, cell, seed, ink_lines=True):
    """crumpled sheet: random triangles with their own tilt. returns gx, gy (slope units ~1) and a crease map"""
    from scipy.spatial import Delaunay
    p = min(P, 56.); w, h = W/P, H/P; iw, ih = int(math.ceil(W*p/P)), int(math.ceil(H*p/P)); g = np.random.default_rng(seed); nx, ny = int(w/cell)+4, int(h/cell)+4
    q = np.stack(np.meshgrid(np.arange(nx), np.arange(ny)), -1).reshape(-1, 2)*1.-1.5; q = (q+g.uniform(-.48, .48, q.shape))*cell; z = g.normal(0, .5, len(q))*cell; tri = Delaunay(q); gx = np.zeros((ih, iw), np.float32); gy = gx.copy(); cr = gx.copy(); G = []
    for t in tri.simplices: A = np.c_[q[t], np.ones(3)]; a, b, _ = np.linalg.solve(A, z[t]); G.append((max(-1.6, min(1.6, a)), max(-1.6, min(1.6, b))))
    for t, (a, b) in zip(tri.simplices, G): v = np.round(q[t]*p*16).astype(np.int32); cv2.fillConvexPoly(gx, v, float(a), cv2.LINE_8, 4); cv2.fillConvexPoly(gy, v, float(b), cv2.LINE_8, 4)
    for i, nb in enumerate(tri.neighbors):
        for e in range(3):
            j = nb[e]
            if j > i:
                d = math.hypot(G[i][0]-G[j][0], G[i][1]-G[j][1]); a, b = [tri.simplices[i][m] for m in range(3) if m != e]
                if d > .75: cv2.line(cr, tuple(int(v) for v in np.round(q[a]*p*16)), tuple(int(v) for v in np.round(q[b]*p*16)), min(1., (d-.75)*.8), 1, cv2.LINE_AA, 4)
    sz = (W, H); return [cv2.resize(_bl(a, s*p), sz, interpolation=cv2.INTER_LINEAR) for a, s in ((gx, cell*.030), (gy, cell*.030), (cr, .006))]
def _fibres(W, H, P, n, lo, hi, seed, ang=None, curl_=.5):
    A = np.zeros((H, W), np.uint8); g = np.random.default_rng(seed); q = g.random((int(n*W*H/P/P), 6))
    for x, y, a, l, b, v in q:
        a = a*2*math.pi if ang is None else math.radians(ang)+(a-.5)*1.1; L = (lo+(hi-lo)*l*l)*P; t = np.linspace(0, 1, 6); th = a+(b-.5)*curl_*4*t; pt = np.stack([x*W+np.cumsum(np.cos(th))*L/6, y*H+np.cumsum(np.sin(th))*L/6], 1); cv2.polylines(A, [np.round(pt*8).astype(np.int32)], False, int(90+165*v), 1, cv2.LINE_AA, 3)
    return A.astype(np.float32)/255
_FOLDS = {'half': [('h', .5)], 'letter': [('h', 1/3), ('h', 2/3)], 'quarters': [('h', .5), ('v', .5)], 'pocket': [('h', .25), ('h', .5), ('h', .75), ('v', .5)], 'vertical': [('v', .5)], 'none': []}
def paper(w, h, ppcm, kind='ledger', art=None, folds='quarters', crumple=.25, tear='', age=.35, color=None, opaque=False, shadow=.35, margin=.8, rule=.70, seed=0):
    """a photographed sheet of paper, w x h cm, on a transparent canvas with `margin` cm all round. kind: receipt | ledger | kraft | newsprint | photo
    art = RGBA image printed on it BEFORE it was folded and torn (stretched to the sheet; multiply, or opaque=True for white ink). folds: half, letter, quarters, pocket, vertical, none, or [('h', .3), ('v', .6)]
    tear = which sides are ripped, any of 't','b','l','r'. age yellows and foxes it. shadow = contact shadow for light garments (0 for none)"""
    k = _k(ppcm); P = ppcm*k; mg = int(round(margin*ppcm))*k; w0, h0 = int(round(w*ppcm))*k, int(round(h*ppcm))*k; W, H = w0+2*mg, h0+2*mg; g = np.random.default_rng(seed); X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5-mg)/P, (np.arange(H, dtype=np.float32)+.5-mg)/P); x1, y1 = w0/P, h0/P
    fine = _n(W, H, P, .030, seed+1, 3, .8); mid = _n(W, H, P, .8, seed+2, 5, .55); cloud = _n(W, H, P, 7., seed+3, 4)
    # silhouette
    ed = np.full((H, W), 99., np.float32); top = ed.copy(); saw = lambda t: np.abs((t/.21) % 1-.5)*2*.075
    for i, (side, dist, t) in enumerate((('t', Y, X), ('b', y1-Y, X), ('l', X, Y), ('r', x1-X, Y))):
        if side in tear:
            j = _n(W, H, P, (2.6, 14.) if side in 'tb' else (14., 2.6), seed+10+i, 6, .52)*.95+_n(W, H, P, .05, seed+20+i, 3, .8)*.035; d = dist-.42+j; ed = np.minimum(ed, d); top = np.minimum(top, d-np.clip(.10+_n(W, H, P, 1.1, seed+30+i, 5, .62)*.52, .008, .6))
        else:
            d = dist-_n(W, H, P, 6., seed+10+i, 2)*.03-(saw(t+.03*i) if (kind == 'receipt' and side in 'tb') or (kind == 'newsprint' and side in 'tb') else 0); ed = np.minimum(ed, d); top = np.minimum(top, d)
    cx, cy = np.minimum(X, x1-X), np.minimum(Y, y1-Y); rc = .10 if kind != 'photo' else .05; cor = rc-np.hypot(np.maximum(rc-cx, 0), np.maximum(rc-cy, 0)); ed = np.where((cx < rc) & (cy < rc), np.minimum(ed, cor+fine*.02), ed)+fine*.004
    a = np.clip(ed*P+.5, 0, 1); corebare = np.clip(.5-top*P, 0, 1)*(1 if tear else 0)
    # stock
    base = dict(receipt='#e9e6de', ledger='#f0e5cb', kraft='#b48f68', newsprint='#d9d2c3', photo='#f4f0e6')[kind] if color is None else color; c = np.empty((H, W, 3), np.float32); c[:] = hex2rgb(base); tex = {'receipt': .020, 'ledger': .040, 'kraft': .07, 'newsprint': .085, 'photo': .008}[kind]
    c *= (1+fine*tex*1.5+mid*tex*.9+cloud*.05)[..., None]
    if kind in ('kraft', 'newsprint', 'ledger'):
        n = {'kraft': 34, 'newsprint': 22, 'ledger': 5}[kind]; f1 = _fibres(W, H, P, n, .05, .42, seed+4, 0 if kind == 'kraft' else None); f2 = _fibres(W, H, P, n*.8, .05, .35, seed+5, 0 if kind == 'kraft' else None); st = {'kraft': .20, 'newsprint': .11, 'ledger': .05}[kind]*min(1.1, .0095*P); c = c*(1-f1*st)[..., None]; c = c+(1-c)*(f2*st*.8)[..., None]
        if kind == 'kraft': c *= (1+_n(W, H, P, (2.2, .16), seed+6, 4, .7)*.03)[..., None]
    old = age*np.clip(np.exp(-np.maximum(ed, 0)/1.1)*.55+.22+cloud*.9+mid*.25, 0, 1); c = c*(1-old[..., None]*np.float32([.10, .24, .52])*(.55 if kind == 'receipt' else 1))
    if kind == 'ledger':
        ln = lambda q, wd: np.clip((wd-np.abs(q))*P+.5, 0, 1); q = (Y-2.1+rule*50) % rule-rule/2; bl = ln(q, .011)*(Y > 2.1-rule*.2)*(.80+mid*.7); rd = np.maximum(ln(X-w*.13, .012), ln(X-w*.13-.10, .012)); rd = np.maximum(rd, ln(X-w*.80, .012)); rd = np.maximum(rd, np.maximum(ln(Y-1.62, .012), ln(Y-1.74, .012)))
        c = c*(1-np.clip(bl, 0, 1)[..., None]*.62*(1-hex2rgb('#5f8fae'))); c = c*(1-(rd*(.8+mid*.6))[..., None]*.75*(1-hex2rgb('#b8433a')))
    if age > .15 and kind != 'photo': fx = np.zeros((H, W), np.float32); _specks(fx, P, .30*age, .02, .22, seed+7, None, 2.2, (.12, .45)); c = c*(1-_bl(fx, .03*P)[..., None]*np.float32([.22, .42, .62]))
    if kind == 'photo':
        b = .42*min(1, w/8); inn = np.clip((np.minimum(cx, cy)-b)*P+.5, 0, 1)[..., None]
        if art is None: im = ramp(np.clip(.30+.45*Y/y1+cloud*.5+mid*.12, 0, 1), ['#171412', '#4a423b', '#a69a88'])
        else:
            pw_, ph_ = int(round((w-2*b)*P)), int(round((h-2*b)*P)); im = np.ones((H, W, 3), np.float32); A_ = core.resize(core.on(art, '#f4f0e6'), pw_, ph_)[..., :3]; o = mg+int(round(b*P)); im[o:o+ph_, o:o+pw_] = A_
        c = c*(1-inn)+im*(1-old[..., None]*np.float32([.02, .10, .28]))*inn; art = None
    if art is not None:
        A_ = core.resize(art, w0, h0) if art.shape[:2] != (h0, w0) else art; q = np.zeros((H, W, 4), np.float32); q[mg:mg+h0, mg:mg+w0] = A_; al = q[..., 3:4]*np.clip(.97+fine*(.5 if kind in ('kraft', 'newsprint') else .2), 0, 1)[..., None]
        c = c*(1-al)+(q[..., :3] if opaque else q[..., :3]*c)*al
    f1 = f2 = bl = rd = q = al = inn = im = cx = cy = cor = None      # keep print scale under 3 GB
    # relief: crumple facets, folds, a gentle belly
    gx = _n(W, H, P, max(w, h)*.6, seed+8, 2)*.35; gy = _n(W, H, P, max(w, h)*.6, seed+9, 2)*.35; white = np.zeros((H, W), np.float32)
    if crumple > 0:
        for i, (cell, wt) in enumerate(((3.4, .34), (1.35, .20), (.6, .07))):
            fx_, fy_, cr = _facets(W, H, P, cell, seed+40+i); env = np.clip(.62+_n(W, H, P, 6., seed+50+i, 2)*1.4, .1, 1.2); gx += fx_*wt*crumple*2.2*env; gy += fy_*wt*crumple*2.2*env; white = np.maximum(white, cr*env*min(1, crumple*1.2)*(.75, .5, .25)[i])
    fx_ = fy_ = cr = env = None
    fl = _FOLDS[folds] if isinstance(folds, str) else folds
    for i, (ax, pos) in enumerate(fl):
        L = (h if ax == 'h' else w)*pos; t = (Y if ax == 'h' else X)-L+_n(W, H, P, 8., seed+60+i, 3)*.10+_n(W, H, P, .12, seed+70+i, 3)*.018+(g.normal(0, .004)*(X-w/2) if ax == 'h' else g.normal(0, .004)*(Y-h/2)); sg = float(g.choice([-1, 1])); at = np.abs(t); sl = np.tanh(t/.022)*(.34*np.exp(-at/1.7)+.10*np.exp(-at/6)+.55*np.exp(-at/.10))*sg
        if ax == 'h': gy += sl*np.float32(.85)
        else: gx += sl*np.float32(.85)
        white = np.maximum(white, np.exp(-(t/(.020+.02*np.clip(mid+.3, 0, 1)))**2)*np.clip(.45+_n(W, H, P, .25, seed+80+i, 4, .75)*2.4, 0, 1))
    t = at = sl = None
    gx += cv2.Sobel(fine, cv2.CV_32F, 1, 0, ksize=3)*tex*.35; gy += cv2.Sobel(fine, cv2.CV_32F, 0, 1, ksize=3)*tex*.35
    s = (gx+gy)*.7071; del gx, gy; lit = 1+_sg(s, .22, .42)*np.tanh(s*1.25)*(1.15 if kind == 'kraft' else 1); bone = np.clip(hex2rgb(base)*.35+.68, 0, 1)
    c = c*(1-(white*(.75 if kind == 'photo' else .42))[..., None])+bone*(white*(.75 if kind == 'photo' else .42))[..., None]
    if tear: cf = .93+fine*.20+_n(W, H, P, .10, seed+90, 3)*.14; c = c*(1-corebare[..., None])+(np.clip(hex2rgb(base)*(.30 if kind != 'kraft' else .85)+(.70 if kind != 'kraft' else .20), 0, 1)*cf[..., None])*corebare[..., None]; lit = lit*(1-.10*np.exp(-np.maximum(top, 0)/.03)*(top > 0))
    c *= lit[..., None]; del lit, white, top
    if kind in ('photo', 'receipt'): u = (X+Y*.55)/w; gl = np.exp(-((u-.42+s*.9+cloud*.25)/.16)**2)*(.20 if kind == 'photo' else .05)+np.clip(s-.18, 0, 1)*(.45 if kind == 'photo' else .08); c = c+(1-c)*np.clip(gl, 0, .8)[..., None]
    out = _out(c, a); del c, s, X, Y, mid, fine, cloud, ed, old, corebare
    if shadow > 0:
        lift = 1+.8*np.clip(_n(W, H, P, 9., seed+95, 2)*2, -.6, 1); M1 = np.float32([[1, 0, .05*P], [0, 1, .06*P]]); M2 = np.float32([[1, 0, .16*P], [0, 1, .20*P]]); s1 = _bl(cv2.warpAffine(a, M1, (W, H)), .05*P); s2 = _bl(cv2.warpAffine(a, M2, (W, H)), min(.22, margin*.27)*P); sh = np.clip((s1*.55+s2*.62*lift)*shadow, 0, .8); out = over(core.ink(sh, '#0a0806'), out)
    return _down(out, k)

def tape(w, h, ppcm, kind='gaffer', color=None, wrinkle=.4, shadow=.35, margin=.5, seed=0):
    """a torn strip of tape, w long x h wide cm, on a transparent canvas with `margin` cm round it. kind: gaffer (matte cloth) | masking (crepe paper) | clear (yellowing cellophane) | athletic (zinc-oxide cotton).
    Real widths: gaffer 5, masking 2.5, clear 1.9, athletic 3.8. Write on it with marker(...) composited after"""
    k = _k(ppcm); P = ppcm*k; mg = int(round(margin*ppcm))*k; w0, h0 = int(round(w*ppcm))*k, int(round(h*ppcm))*k; W, H = w0+2*mg, h0+2*mg; g = np.random.default_rng(seed); X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5-mg)/P, (np.arange(H, dtype=np.float32)+.5-mg)/P); y1 = h0/P; x1 = w0/P
    fine = _n(W, H, P, .025, seed+1, 3, .8); wob = _n(W, H, P, 6., seed+2, 2)*.05; Yw = Y+wob; pit = {'gaffer': .048, 'athletic': .062}.get(kind, 0); hm = np.zeros((H, W), np.float32); thread = np.zeros((H, W), np.float32)
    # silhouettes
    if pit:
        row = np.floor(Yw/pit); rr = _fbm_xy(row*.37, row*0+.5, np.ones_like(row), seed+3, 3, .8, 99.); u = np.sin(row*12.9898+seed)*43758.547; u = u-np.floor(u); u2 = np.sin(row*78.233+seed+4)*24634.63; u2 = u2-np.floor(u2)
        cen = np.abs(Yw/pit-row-.5)*2; el = .22+rr*.75+(u-.5)*.07+(u > .86)*(u2-.2)*.26+(Yw-y1/2)*.05*g.normal(); er = .22-rr*.70+(u2-.5)*.07+(u2 > .86)*(u-.2)*.26; fr = (cen > .74)*.05*(1 if kind == 'gaffer' else 1.6); dx = np.minimum(X-el-fr, x1-er-X-fr); endd = np.minimum(X-el, x1-er-X)
    elif kind == 'clear': z = np.abs((Yw/.16) % 1-.5)*2*.085; dx = np.minimum(X-.12-z, x1-.12-z-X); endd = dx
    else: j = _n(W, H, P, (6., 1.0), seed+5, 5, .5); j2 = _n(W, H, P, (6., 1.0), seed+6, 5, .5); sk = (Yw-y1/2)*g.normal(0, .28, 2)[:, None, None]; dx = np.minimum(X-.38-j*.62-sk[0], x1-.38-j2*.62-sk[1]-X); endd = dx
    side = np.minimum(Yw, y1-Yw)-(np.abs((X/.17) % 1-.5)*2*.045 if kind == 'athletic' else 0)+fine*.004; ed = np.minimum(dx, side); a = np.clip(ed*P+.5, 0, 1)
    # surface
    if pit:
        px, py = X/pit, Yw/pit; ck = (np.floor(px)+np.floor(py)) % 2; bx, by = np.sin(np.pi*(px % 1)), np.sin(np.pi*(py % 1)); hw = np.where(ck > .5, by**.7*(.55+.45*bx), bx**.7*(.55+.45*by)).astype(np.float32); hm = hw*pit*.20*(.72 if kind == 'gaffer' else 1.0)*(1+_n(W, H, P, (2.5, .05), seed+7, 2)*.9)
        base = hex2rgb(color or ('#17181a' if kind == 'gaffer' else '#ece6d8')); c = base*(1+(hw-.5)*(.10 if kind == 'gaffer' else .13)+fine*.10+_n(W, H, P, 1.5, seed+8, 4)*.10)[..., None]
        bare = np.exp(-np.maximum(endd, 0)/.07)*(.55 if kind == 'gaffer' else .25)*np.clip(.6+fine*2+_n(W, H, P, .3, seed+9, 3)*2, 0, 1); c = c*(1-bare[..., None])+hex2rgb('#cfc8b8' if kind == 'gaffer' else '#ffffff')*bare[..., None]; amp, gl, al = (1.0, .06, 1.) if kind == 'gaffer' else (.85, .0, 1.)
    elif kind == 'masking':
        cr = _n(W, H, P, (.036, .30), seed+7, 3, .62)+_n(W, H, P, (.075, .8), seed+8, 3)*.5; hm = cr*.0105+fine*.0010; base = hex2rgb(color or '#dcc592'); c = base*(1+cr*.10+_n(W, H, P, 2.2, seed+9, 4)*.12)[..., None]; bare = np.exp(-np.maximum(endd, 0)/.05)[..., None]*.45; c = c*(1-bare)+np.float32([.96, .92, .80])*bare; amp, gl, al = .95, .03, .955+cr*.05
    else:
        hm = _n(W, H, P, (5., .5), seed+7, 3)*.03; base = hex2rgb(color or '#e2c878'); c = np.ones((H, W, 3), np.float32)*base; amp, gl, al = 1.1, .75, .20+_n(W, H, P, 3., seed+8, 3)*.10+np.exp(-np.maximum(ed, 0)/.022)*.22
    for i in range(int(2+wrinkle*(4+w*.55))):                            # handling wrinkles: sharp little ridges that start at an edge
        xc = g.uniform(0, w); an = g.normal(math.pi/2, .55); yc = g.choice([0, y1, g.uniform(0, y1)]); t = (X-xc)*math.sin(an)-(Y-yc)*math.cos(an)+_n(W, H, P, 1.6, seed+100+i, 3)*.35; q = (X-xc)*math.cos(an)+(Y-yc)*math.sin(an); wd = g.uniform(.018, .055); hm = hm+np.exp(-np.abs(t)/wd)*np.exp(-(q/(h*g.uniform(.25, .7)))**2)*wrinkle*g.uniform(.02, .075)*(1 if kind != 'clear' else .7)
    hm = hm+_n(W, H, P, 3.5, seed+12, 2)*.09*wrinkle; s = _relief(_bl(hm*P, .006*P), 1.25*amp); lit = 1+_sg(s, .34 if kind != 'gaffer' else .9, .50)*s; c = c*lit[..., None]
    if kind == 'gaffer': c = c+(np.clip(s, 0, 1)**1.5*.10+gl*np.clip(.5+_n(W, H, P, 5., seed+13, 2)*2, 0, 1)*.45)[..., None]
    if kind == 'clear':
        bub = np.zeros((H, W), np.float32); _specks(bub, P, 2.2, .012, .16, seed+14, np.clip(_n(W, H, P, 1.5, seed+15, 3)*3+.2, 0, 1), 2.1, (.5, 1)); rim = np.clip(bub-_bl(bub, .02*P), 0, 1)*2; band = np.exp(-((Y/y1-.30+_n(W, H, P, (7., 1.5), seed+16, 3)*.55)/.10)**2)*np.clip(.35+_n(W, H, P, (3., .6), seed+17, 4)*2, 0, 1); sp = np.clip(np.clip(s, 0, 1)*1.5*gl+band*.50+rim*.45, 0, .85); al = np.clip(al-bub*.05+np.clip(-s, 0, 1)*.30, 0, 1); A_ = 1-(1-al)*(1-sp); c = (c*(al*(1-sp))[..., None]+sp[..., None]*np.float32([1, .985, .94]))/np.maximum(A_, 1e-3)[..., None]; al = A_
    if kind == 'athletic': c = c*(1-np.clip(_n(W, H, P, 1.8, seed+18, 5, .6)*.9-.12, 0, 1)[..., None]*np.float32([.10, .16, .28]))
    out = _out(c, a*np.clip(al, 0, 1))
    if shadow > 0 and kind != 'clear': M1 = np.float32([[1, 0, .035*P], [0, 1, .045*P]]); sh = (_bl(cv2.warpAffine(a, M1, (W, H)), .035*P)*.6+_bl(a, .12*P)*.4)*shadow; out = over(core.ink(np.clip(sh, 0, .7), '#0a0806'), out)
    return _down(out, k)

# =====================================================================================================  suminagashi
@njit(inline='always', fastmath=True)
def _sumi_at(x, y, cx, cy, r2, n):
    for i in range(n-1, -1, -1):
        dx = x-cx[i]; dy = y-cy[i]; d2 = dx*dx+dy*dy
        if d2 < r2[i]: return i, math.sqrt(d2/r2[i])
        f = math.sqrt(1-r2[i]/d2); x = cx[i]+dx*f; y = cy[i]+dy*f
    return -1, 1.0
@njit(parallel=True, fastmath=True, cache=True)
def _sumi(mx, my, cx, cy, r2, col, npal, ss):
    H, W = mx.shape; n = len(cx); ID = np.empty((H, W), np.int32); Q = np.empty((H, W), np.float32); out = np.zeros((H, W, npal), np.float32); den = np.zeros((H, W), np.float32)
    for j in prange(H):
        for i in range(W): ID[j, i], Q[j, i] = _sumi_at(mx[j, i], my[j, i], cx, cy, r2, n)
    for j in prange(H):
        for i in range(W):
            k = ID[j, i]; a = min(i+1, W-1); b = min(j+1, H-1); a0 = max(i-1, 0); b0 = max(j-1, 0); q = Q[j, i]; den[j, i] = q
            if ID[j, a] == k and ID[b, i] == k and ID[j, a0] == k and ID[b0, i] == k:
                if k >= 0: out[j, i, col[k]] = 1
                continue
            ux = (mx[j, a]-mx[j, a0])/(a-a0); uy = (my[j, a]-my[j, a0])/(a-a0); vx = (mx[b, i]-mx[b0, i])/(b-b0); vy = (my[b, i]-my[b0, i])/(b-b0)
            for s in range(ss*ss):
                p = ((s % ss)+.5)/ss-.5; t = ((s//ss)+.5)/ss-.5; kk, _ = _sumi_at(mx[j, i]+ux*p+vx*t, my[j, i]+uy*p+vy*t, cx, cy, r2, n)
                if kk >= 0: out[j, i, col[kk]] += 1./(ss*ss)
    return out, den
def suminagashi(w, h, ppcm, palette=('#14161c', None), centres=4, rings=26, band=.36, blow=.8, comb=0., comb_angle=0, scale=None, tone=.35, seed=0):
    """floating-ink marbling. Real drop physics: every drop pushes the older rings outward, then breath and combs drag the bath. Bands stay razor sharp at any size.
    palette = colours dripped in turn; None = clear water, so the garment shows through. centres = number of drip points, or [(x,y), ...] in cm; rings per centre; band = mean ring width in cm;
    blow = cm the breath carries the ink; scale = size of its eddies in cm; comb = cm a comb is pulled through at comb_angle; tone = pigment gathering at band edges"""
    W, H = int(round(w*ppcm)), int(round(h*ppcm)); P = ppcm; g = np.random.default_rng(seed); scale = scale or max(w, h)*.42
    pts = [(g.uniform(.12, .88)*w, g.uniform(.12, .88)*h) for _ in range(centres)] if isinstance(centres, int) else list(centres); R = rings*band; ops = []
    for r in range(rings):
        for i, (x, y) in enumerate(pts): j = band*.16; v = g.lognormal(0, .42); ops.append((x+g.normal(0, j), y+g.normal(0, j), R*R*(2*(rings-r)-1)/rings**2*v, (r+i) % len(palette)))
    cx, cy, r2, col = [np.array(q) for q in zip(*ops)]
    q = 4 if W*H > 1.5e6 else 2; pd = int(math.ceil((blow+2)*P/q)); gw, gh = -(-W//q)+2, -(-H//q)+2; x, y = np.meshgrid((np.arange(gw, dtype=np.float32)*q+q/2-q)/P, (np.arange(gh, dtype=np.float32)*q+q/2-q)/P)
    if comb: a = math.radians(comb_angle); d = (x*-math.sin(a)+y*math.cos(a)); s = comb*(1-2*np.abs((d/2.4) % 1-.5))**1.8*np.where(np.floor(d/2.4) % 2 > .5, 1, -1); x = x-math.cos(a)*s; y = y-math.sin(a)*s
    if blow:
        n = 24; st = blow/n; sd = seed*7919+300; e = scale*.004; one = np.ones_like(x)
        for _ in range(n):
            f = lambda X, Y: _fbm_xy(X/scale+7, Y/scale+3, one, sd, 2, .42, 99.); p0 = f(x, y); vx = (f(x, y+e)-p0)/e; vy = -(f(x+e, y)-p0)/e; k_ = scale*.95; x = x-vx*k_*st; y = y-vy*k_*st
    if blow: x = x+_n(gw, gh, P/q, 1.6, seed+5, 3, .5)*.10*min(1, blow); y = y+_n(gw, gh, P/q, 1.6, seed+6, 3, .5)*.10*min(1, blow)
    GX, GY = np.meshgrid((np.arange(W, dtype=np.float32)+.5-q/2+q)/q, (np.arange(H, dtype=np.float32)+.5-q/2+q)/q); mx = cv2.remap(x, GX, GY, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); my = cv2.remap(y, GX, GY, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    cov, den = _sumi(mx, my, cx, cy, r2, col.astype(np.int64), len(palette), 3); solidp = [i for i, c in enumerate(palette) if c is not None]; A = sum(cov[..., i] for i in solidp); C = sum(cov[..., i:i+1]*hex2rgb(palette[i]) for i in solidp)/np.maximum(A, 1e-4)[..., None]
    D = 1-tone*.55*(1-np.clip(den, 0, 1)**5)*np.clip(.65+_n(W, H, P, 2.4, seed+8, 4)*1.8, 0, 1.3)+_n(W, H, P, .03, seed+9, 3, .8)*tone*.16; return _out(np.exp(np.log(np.maximum(C, .004))*(1+(D[..., None]-1)*.5)), A*np.clip(D+.12*tone, 0, 1))
