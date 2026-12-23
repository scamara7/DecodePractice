"""metal.py: silversmith and stone setter (2.5D, ray-reflected, no Blender).

Everything is lit by one of three procedural photo studios (key light top-left) through the same
reflection shader, so silver, chain, stones, screws and dials sit together in one photograph.
All sizes are millimetres unless a name says _cm; every call takes ppcm. See docs/METAL.md.
"""
import os, math, functools
os.environ.setdefault('OMP_WAIT_POLICY', 'PASSIVE')   # be polite on shared cores
import numpy as np, cv2
from numba import njit, prange
from .core import *
from .core import hex2rgb as _rgb

_F = dict(parallel=True, fastmath=True, cache=True)
_f = dict(fastmath=True, cache=True)

# ============================================================ geometry: exact distance + inflation
@njit(**_F)
def _edt(mask, out):
    """signed distance (px, + inside) to the 0.5 contour, sub-pixel exact so normals stay clean"""
    H, W = mask.shape
    row = np.full((H, W), -1, np.int32)
    sx = np.zeros((H, W), np.float32); sy = np.zeros((H, W), np.float32); seed = np.zeros((H, W), np.uint8)
    nxs = np.zeros((H, W), np.float32); nys = np.zeros((H, W), np.float32)
    for y in prange(H):
        for x in range(W):
            m = mask[y, x]; ins = m >= .5
            e = (x > 0 and (mask[y, x-1] >= .5) != ins) or (x < W-1 and (mask[y, x+1] >= .5) != ins) or \
                (y > 0 and (mask[y-1, x] >= .5) != ins) or (y < H-1 and (mask[y+1, x] >= .5) != ins)
            if e:
                x0, x1 = max(x-1, 0), min(x+1, W-1); y0, y1 = max(y-1, 0), min(y+1, H-1)
                gx = (mask[y, x1]-mask[y, x0])*.5+(mask[y0, x1]-mask[y0, x0]+mask[y1, x1]-mask[y1, x0])*.25
                gy = (mask[y1, x]-mask[y0, x])*.5+(mask[y1, x0]-mask[y0, x0]+mask[y1, x1]-mask[y0, x1])*.25
                g = math.sqrt(gx*gx+gy*gy)+1e-6; gn = g*.5
                ux = gx/g; uy = gy/g; t = 0.
                for it in range(4):   # Newton on the bilinear interpolant
                    px = min(max(x+ux*t, 0.), W-1.001); py = min(max(y+uy*t, 0.), H-1.001); ix = int(px); iy = int(py); fx = px-ix; fy = py-iy
                    v = (mask[iy, ix]*(1-fx)+mask[iy, ix+1]*fx)*(1-fy)+(mask[iy+1, ix]*(1-fx)+mask[iy+1, ix+1]*fx)*fy
                    t += (.5-v)/gn; t = max(-1.3, min(1.3, t))
                sx[y, x] = x+ux*t; sy[y, x] = y+uy*t; seed[y, x] = 1; nxs[y, x] = ux; nys[y, x] = uy
    for b in prange(0, (W+63)//64):
        a, c = b*64, min(W, b*64+64)
        for x in range(a, c):
            last = -1
            for y in range(H):
                if seed[y, x]: last = y
                row[y, x] = last
            last = -1
            for y in range(H-1, -1, -1):
                if seed[y, x]: last = y
                r = row[y, x]
                if last >= 0 and (r < 0 or last-y < y-r): row[y, x] = last
    for y in prange(H):
        v = np.empty(W, np.int32); z = np.empty(W+1, np.float64); k = -1
        for q in range(W):
            if row[y, q] < 0: continue
            fq = float((y-row[y, q])**2)+q*q
            while k >= 0:
                p = v[k]; s = (fq-(float((y-row[y, p])**2)+p*p))/(2.*(q-p))
                if s <= z[k]: k -= 1
                else: break
            k += 1; v[k] = q
            z[k] = -1e18 if k == 0 else s
            z[k+1] = 1e18
        if k < 0:
            for x in range(W): out[y, x] = 1e6 if mask[y, x] >= .5 else -1e6
            continue
        n = k; k = 0
        bq = 0; br = 0
        for x in range(W):
            while k < n and z[k+1] < x: k += 1
            best = 1e18
            for j in range(max(0, k-1), min(n, k+1)+1):
                q = v[j]; r = row[y, q]; d = (x-sx[r, q])**2+(y-sy[r, q])**2
                if d < best: best = d; bq = q; br = r
            ex = x-sx[br, bq]; ey = y-sy[br, bq]
            d = abs(ex*nxs[br, bq]+ey*nys[br, bq]) if abs(ey*nxs[br, bq]-ex*nys[br, bq]) < 1. else math.sqrt(best)
            out[y, x] = d if mask[y, x] >= .5 else -d

def _dist(mask):
    out = np.empty(mask.shape, np.float32); _edt(np.ascontiguousarray(cv2.GaussianBlur(mask, (0, 0), 1.25), np.float32), out)
    b = cv2.GaussianBlur(out, (0, 0), 2.2); t = smoothstep(.12, .45, np.abs(out-b)); return (b*(1-t)+out*t).astype(np.float32)

@njit(**_F)
def _relaxp(u, d, L, it, om):
    """red-black SOR of  lap(u) - u/L^2 = -1, u=0 on the sub-pixel contour d=0"""
    H, W = u.shape; k = 1./(L*L)
    for n in range(it*2):
        for y in prange(1, H-1):
            for x in range(1+((y+n) & 1), W-1, 2):
                dc = d[y, x]
                if dc <= 0: u[y, x] = 0; continue
                if dc > 1.5:
                    v = (u[y, x-1]+u[y, x+1]+u[y-1, x]+u[y+1, x]+1.)/(4.+k)
                else:
                    a = d[y, x-1]; b = d[y, x+1]; e = d[y-1, x]; f = d[y+1, x]
                    hl = 1. if a > 0 else max(.12, dc/(dc-a+1e-6)); hr = 1. if b > 0 else max(.12, dc/(dc-b+1e-6))
                    ht = 1. if e > 0 else max(.12, dc/(dc-e+1e-6)); hb = 1. if f > 0 else max(.12, dc/(dc-f+1e-6))
                    cx = 2./(hl+hr); cy = 2./(ht+hb)
                    s = 1.; w = k
                    if a > 0: s += cx/hl*u[y, x-1]
                    if b > 0: s += cx/hr*u[y, x+1]
                    if e > 0: s += cy/ht*u[y-1, x]
                    if f > 0: s += cy/hb*u[y+1, x]
                    v = s/(w+cx/hl+cx/hr+cy/ht+cy/hb)
                u[y, x] = max(0., u[y, x]+om*(v-u[y, x]))

@njit(**_f)
def _relax1(u, d, L, it, om):
    """red-black SOR of  lap(u) - u/L^2 = -1, u=0 on the sub-pixel contour d=0"""
    H, W = u.shape; k = 1./(L*L)
    for n in range(it*2):
        for y in range(1, H-1):
            for x in range(1+((y+n) & 1), W-1, 2):
                dc = d[y, x]
                if dc <= 0: u[y, x] = 0; continue
                if dc > 1.5:
                    v = (u[y, x-1]+u[y, x+1]+u[y-1, x]+u[y+1, x]+1.)/(4.+k)
                else:
                    a = d[y, x-1]; b = d[y, x+1]; e = d[y-1, x]; f = d[y+1, x]
                    hl = 1. if a > 0 else max(.12, dc/(dc-a+1e-6)); hr = 1. if b > 0 else max(.12, dc/(dc-b+1e-6))
                    ht = 1. if e > 0 else max(.12, dc/(dc-e+1e-6)); hb = 1. if f > 0 else max(.12, dc/(dc-f+1e-6))
                    cx = 2./(hl+hr); cy = 2./(ht+hb)
                    s = 1.; w = k
                    if a > 0: s += cx/hl*u[y, x-1]
                    if b > 0: s += cx/hr*u[y, x+1]
                    if e > 0: s += cy/ht*u[y-1, x]
                    if f > 0: s += cy/hb*u[y+1, x]
                    v = s/(w+cx/hl+cx/hr+cy/ht+cy/hb)
                u[y, x] = max(0., u[y, x]+om*(v-u[y, x]))

def _relax(u, d, L, it, om):   # small grids serial: thread barriers cost more than the work on a busy machine
    (_relaxp if u.size > 3e6 else _relax1)(u, d, L, it, om)

def _inflate(d, L):
    """screened-Poisson inflation: sqrt(2u) is a true half-round on strips, a soft plateau (1.41 L) on wide areas"""
    lev = [d]; l = L
    while l > 5 and min(lev[-1].shape) > 24:
        p = lev[-1]; lev.append(cv2.resize(p, ((p.shape[1]+1)//2, (p.shape[0]+1)//2), interpolation=cv2.INTER_AREA)*.5); l /= 2
    u = np.zeros_like(lev[-1]); _relax(u, lev[-1], l, 60, 1.6)
    for p in lev[-2::-1]:
        l *= 2; u = np.maximum(cv2.resize(u, (p.shape[1], p.shape[0]), interpolation=cv2.INTER_CUBIC), 0)*4
        _relax(u, p, l, 9, 1.25)
    return np.maximum(u, 0)

def _upsmooth(c, W, H):
    """enlarge by repeated doubling + blur: smooth to the second derivative, so mirrors stay clean"""
    while c.shape[1] < W or c.shape[0] < H:
        w, h = (W, H) if c.shape[1]*2.2 >= W else (c.shape[1]*2, c.shape[0]*2)
        c = cv2.GaussianBlur(cv2.resize(c, (w, h), interpolation=cv2.INTER_LINEAR), (0, 0), 1.35)
    return c

def _crown(d, L):
    """very soft dome over the whole shape (keeps wide faces from going dead flat); solved coarse, C2 smooth"""
    k = max(1, int(L/12)); H, W = d.shape; q = (max(8, W//k), max(8, H//k)); l = L/k
    u = _inflate(cv2.resize(d, q, interpolation=cv2.INTER_AREA)/k, l); e = .6*l
    c = cv2.GaussianBlur(np.sqrt(2*u+e*e)-e, (0, 0), max(.8, l*.16))*k
    return _upsmooth(c, W, H) if k > 1 else c

def _snoise(w, h, scale, seed, octaves=1, gain=.4):
    """-1..1 noise whose slope is smooth (core.noise is too steppy to bend a mirror with)"""
    out = np.zeros((h, w), np.float32); amp = 1.
    for o in range(octaves):
        c = max(1., scale/5); gw, gh = int(w/c)+4, int(h/c)+4; g = rng(seed*13+o).standard_normal((gh, gw)).astype(np.float32)
        g = cv2.GaussianBlur(g, (0, 0), 2.2); g /= g.std()+1e-6
        m = _upsmooth(g, int(round(gw*c)), int(round(gh*c)))
        out += m[:h, :w]*amp*.5; amp *= gain; scale /= 2
    return out

def _height_px(mask, d, bevel, profile):
    """height in px for a work-resolution mask; bevel in px"""
    if profile == 'round':
        return np.sqrt(2*_inflate(d, bevel))+.42*_crown(d, bevel*5)
    if profile == 'pillow':
        e = bevel*.55; return np.sqrt(2*_inflate(d, bevel*2.4)+e*e)-e
    if profile == 'chisel':
        k = bevel*.10; t = np.maximum(d, 0)
        # smooth-min roof: crisp medial ridge, softly broken table edge
        return .82*(bevel-k*np.logaddexp(0, (bevel-t)/k).astype(np.float32))+.30*_crown(d, bevel*4)
    if profile == 'flat':
        r = bevel*.6; t = np.clip(d/r, 0, 1); edge = r*np.sqrt(np.maximum(1-(1-t)**2, 0))
        return edge+.42*_crown(d, bevel*6)
    raise ValueError('profile must be round|chisel|flat|pillow')

# ============================================================ studios (light probes)
_P = 1024
def _nrm(v): v = np.asarray(v, float); return v/np.linalg.norm(v)
def _box(R, c, up, a, b, L, soft=.02, hot=.35, rad=.0):
    """rectangular softbox aimed at the object: centre direction c, half sizes a,b (tangents), radiance L"""
    c = _nrm(c); u = _nrm(np.cross(up, c)); v = np.cross(c, u)
    k = R@c.astype(np.float32); s = np.maximum(k, 1e-3); x = (R@u.astype(np.float32))/s; y = (R@v.astype(np.float32))/s
    qx = np.abs(x)-a+rad; qy = np.abs(y)-b+rad
    dd = np.minimum(np.maximum(qx, qy), 0)+np.sqrt(np.maximum(qx, 0)**2+np.maximum(qy, 0)**2)-rad
    m = smoothstep(soft, -soft, dd)*(k > 0)
    fall = 1-hot*np.clip((x/a)**2*.5+(y/b)**2*.5, 0, 1)-hot*.35*(x/a)
    return m*L*np.clip(fall, .05, 2), m
@functools.lru_cache(maxsize=8)
def probe(env='studio'):
    """mirror-ball photograph of the studio, linear HDR, indexed by surface normal (nx,ny) in -1..1"""
    t = (np.arange(_P, dtype=np.float32)+.5)/_P*2-1; X, Y = np.meshgrid(t, t)
    r2 = X*X+Y*Y; s = np.sqrt(np.maximum(r2, 1e-9)); lim = np.minimum(1, .9995/s); X, Y = X*lim, Y*lim
    Z = np.sqrt(np.maximum(1-X*X-Y*Y, 0)); R = np.stack([2*Z*X, 2*Z*Y, 2*Z*Z-1], -1).astype(np.float32)
    up = np.array([0, -1, 0.]); out = np.zeros((_P, _P, 3), np.float32)
    x, y, z = R[..., 0], R[..., 1], R[..., 2]
    def add(c, a, b, L, col=(1, 1, 1), upv=up, replace=True, **k):
        v, m = _box(R, c, upv, a, b, L, **k)
        for i in range(3): out[..., i] = (out[..., i]*(1-m) if replace else out[..., i])+v*col[i]
    if env == 'studio':
        base = .035+.10*smoothstep(-.2, 1, -y)+.05*smoothstep(.2, 1, y)
        out[...] = base[..., None]*np.array([.95, 1, 1.08], np.float32)
        add((-.16, -.20, 1), 1.05, .34, 1.12, upv=(-.55, -1, 0), hot=1.15, soft=.016)        # frontal scrim, falls off
        add((.30, .33, 1), .85, .055, .62, upv=(-.55, -1, 0), hot=.6, soft=.014)            # its thin echo under a black gap
        add((-.62, -.70, .62), .50, .40, 5.2, upv=(-1, .9, 0), hot=.45, soft=.012)          # key
        add((-.62, -.70, .62), .035, .60, .03, upv=(-1, .9, 0), soft=.012)                 # black flag through the key
        add((.95, -.30, .34), .13, .95, 3.4, hot=.3, soft=.015)                            # strip right
        add((.10, .95, .42), 1.15, .20, 1.15, (1, .97, .93), hot=.5, soft=.03)             # floor bounce
        add((-.98, .34, -.05), .16, .8, 1.5, (.92, .97, 1.05), hot=.3, soft=.02)           # kicker
        add((.35, -.95, -.15), .7, .14, 2.0, hot=.3, soft=.02)                             # top rim
        add((.72, .62, .25), .22, .10, .9, hot=.2, soft=.02)
    elif env == 'church':
        st = noise(_P, _P, 60, 3, 5); out[...] = ((.012+.05*st*smoothstep(1, -.6, y)))[..., None]*np.array([1.25, 1, .78], np.float32)
        def lancet(c, w, h, L, col, mull=True):
            cc = _nrm(c); u = _nrm(np.cross(up, cc)); v = np.cross(cc, u); k = np.maximum(R@cc.astype(np.float32), 1e-3)
            px = (R@u.astype(np.float32))/k; py = -(R@v.astype(np.float32))/k   # py down
            front = (R@cc.astype(np.float32)) > .05
            rr = 2*w; top = -h+rr*.866
            body = np.minimum(w-np.abs(px), h-py); arch = np.minimum(rr-np.hypot(np.abs(px)+w, py-top), h-py)
            dd = np.where(py > top, body, arch); m = smoothstep(-.012, .012, dd)*front
            g = L*(.65+.5*np.clip(-(py)/h, -1, 1)*.5+.5*noise(_P, _P, 34, int(abs(c[0])*100)+5, 2))
            if mull:
                bars = np.minimum(np.abs(px)-.018, np.abs((py/h*3.0+.5) % 1-.5)*h/3-.010)
                m = m*smoothstep(0, .012, bars)
            for i in range(3): out[..., i] = out[..., i]*(1-m)+g*m*col[i]
        lancet((-.60, -.62, .60), .26, .70, 7.5, (1, .93, .80)); lancet((-.98, -.30, .22), .20, .70, 4.2, (1, .84, .62))
        lancet((.02, -.92, .50), .17, .50, 4.0, (.86, .93, 1.05)); lancet((.86, -.52, .30), .17, .75, 3.0, (.72, .84, 1.08))
        lancet((.0, -.06, 1), .40, .62, .36, (1, .86, .66), False)
        add((0, .97, .30), 1.2, .13, .75, (1, .62, .28), hot=.6, soft=.06)
        for i in range(22):
            a = i/21*2-1; add((a*1.0, .80+.05*math.sin(i*2.4), .50-.25*abs(a)), .020, .040, 11, (1, .62, .24), soft=.012, rad=.02, hot=.1)
    elif env == 'sunset':
        el = -y; sky = ramp(np.clip(el, 0, 1), [(0, '#ffb765'), (.10, '#ff8a4d'), (.28, '#e0607a'), (.55, '#6a4fa3'), (1, '#1b2350')])**2.2*1.35
        gr = ramp(np.clip(-el, 0, 1), [(0, '#160c10'), (.25, '#2a1512'), (1, '#6b3a22')])**2.2*.9
        az = np.arctan2(x, z+1.0001); hor = .02+.05*noise(_P, _P, 40, 9, 3)
        k = smoothstep(-.008, .008, el-hor)[..., None]; out[...] = gr*(1-k)+sky*k
        cl = smoothstep(.52, .70, noise(_P, _P, 150, 4, 5))*smoothstep(.05, .3, el)*(1-smoothstep(.6, .95, el))
        out += cl[..., None]*np.array([.55, .26, .18], np.float32)
        sd = _nrm((-.72, -.34, .60)); c = R@sd.astype(np.float32)
        out += (smoothstep(.978, .984, c)*26+np.exp((c-1)*22)*2.6)[..., None]*np.array([1, .72, .40], np.float32)
        add((.0, -.12, 1), .55, .30, .62, (1, .74, .72), hot=.6, soft=.12)
    elif env == 'sparkle':   # jeweller's spotlights, used by the stones
        out[...] = .012
        g = np.random.default_rng(11); n = 150
        z0 = g.uniform(-.1, .97, n); az = g.uniform(0, 2*np.pi, n)
        for i in range(n):
            c = np.array([math.sqrt(1-z0[i]**2)*math.cos(az[i]), math.sqrt(1-z0[i]**2)*math.sin(az[i]), z0[i]], np.float32)
            wgt = 1.4 if c[0]+c[1] < 0 else .55; rad = g.uniform(.035, .10); d = np.arccos(np.clip(R@c, -1, 1))
            t_ = g.uniform(-.12, .12); out += (smoothstep(rad, rad*.7, d)*(.5+7.5*g.random()**2)*wgt)[..., None]*np.array([1+t_, 1, 1-t_], np.float32)
        add((-.60, -.70, .45), .34, .26, 9.0, upv=(-1, .9, 0), soft=.02)
        add((.95, -.25, .25), .10, .7, 5.0, soft=.02); add((.1, .95, .2), .8, .12, 2.2, soft=.03)
        add((0, 0, 1), .16, .16, .02, soft=.05, rad=.15)
    else: raise ValueError('env must be studio|church|sunset')
    out = cv2.GaussianBlur(out, (0, 0), 1.2)
    return np.ascontiguousarray(out, np.float32)

@functools.lru_cache(maxsize=8)
def _hazeprobe(env):
    p = cv2.resize(probe(env), (256, 256), interpolation=cv2.INTER_AREA); return np.ascontiguousarray(cv2.GaussianBlur(p, (0, 0), 13)*.8, np.float32)

@functools.lru_cache(maxsize=8)
def _softprobe(env):   # second bounce: slightly out of focus, which also keeps it free of pixel noise
    p = cv2.resize(probe(env), (384, 384), interpolation=cv2.INTER_AREA); return np.ascontiguousarray(cv2.GaussianBlur(p, (0, 0), 7), np.float32)

# ============================================================ the reflection shader
@njit(**_f)
def _probe(P, nx, ny, o):
    n = P.shape[0]; r = nx*nx+ny*ny
    if r > .996: s = math.sqrt(.996/r); nx *= s; ny *= s
    fx = (nx*.5+.5)*n-.5; fy = (ny*.5+.5)*n-.5
    ix = int(fx); iy = int(fy)
    if ix < 0: ix = 0
    if iy < 0: iy = 0
    if ix > n-2: ix = n-2
    if iy > n-2: iy = n-2
    ax = fx-ix; ay = fy-iy
    for c in range(3):
        o[c] = (P[iy, ix, c]*(1-ax)+P[iy, ix+1, c]*ax)*(1-ay)+(P[iy+1, ix, c]*(1-ax)+P[iy+1, ix+1, c]*ax)*ay
@njit(**_f)
def _probe_dir(P, rx, ry, rz, o):
    x, y, z = rx, ry, rz+1.; l = math.sqrt(x*x+y*y+z*z)+1e-6; _probe(P, x/l, y/l, o)

@njit(**_F)
def _shade(h, a, ox, P, tint, oxcol, ground, cx, cy, par, hmax, mode, ang, aw, ns, streak, maxd, sc, Pb, Ps, out):
    """h,a,ox: HxW (h in px). mode 0 mirror, 1 linear grain, 2 radial grain, 3 circular (lathe) grain. out: linear HDR"""
    H, W = h.shape; hs = streak.size > 1; hc = sc.size > 1
    for y in prange(H):
        o = np.zeros(3, np.float32); acc = np.zeros(3, np.float32); o2 = np.zeros(3, np.float32)
        y0, y1 = max(y-1, 0), min(y+1, H-1)
        for x in range(W):
            if a[y, x] <= .002: continue
            x0, x1 = max(x-1, 0), min(x+1, W-1)
            nx = -(h[y, x1]-h[y, x0])/(x1-x0); ny = -(h[y1, x]-h[y0, x])/(y1-y0); nz = 1./math.sqrt(1+nx*nx+ny*ny); nx *= nz; ny *= nz
            bx = 0.; by = 0.
            if mode == 1: bx = -math.sin(ang); by = math.cos(ang)
            elif mode == 2:
                dx = x-cx; dy = y-cy; l = math.sqrt(dx*dx+dy*dy)+1e-3; bx = -dy/l; by = dx/l
            elif mode == 3:
                dx = x-cx; dy = y-cy; l = math.sqrt(dx*dx+dy*dy)+1e-3; bx = dx/l; by = dy/l
            m = ns if mode > 0 else 4
            sx = -(h[y, x1]-h[y, x0])/(x1-x0); sy = -(h[y1, x]-h[y0, x])/(y1-y0); hxx = h[y, x1]-2*h[y, x]+h[y, x0]; hyy = h[y1, x]-2*h[y, x]+h[y0, x]; hxy = (h[y1, x1]-h[y1, x0]-h[y0, x1]+h[y0, x0])*.25
            acc[:] = 0; tw = 0.
            px = (x-cx)*par; py = (y-cy)*par
            occ = 0.
            for s in range(m):
                if mode > 0:
                    t = (s+.5)/m*2-1; w = math.exp(-2.2*t*t); dl = t*aw
                    if hs: dl += streak[y, x]
                    mx = nx+bx*dl; my = ny+by*dl; l = 1./math.sqrt(mx*mx+my*my+nz*nz); mx *= l; my *= l; mz = nz*l
                else:      # four taps across the pixel, slopes from the local curvature
                    w = 1.; ex = .27 if s & 1 else -.27; ey = .27 if s & 2 else -.27; mx = sx-hxx*ex-hxy*ey; my = sy-hyy*ey-hxy*ex; mz = 1./math.sqrt(1+mx*mx+my*my); mx *= mz; my *= mz
                rx = 2*mz*mx+px; ry = 2*mz*my+py; rz = 2*mz*mz-1; l = 1./math.sqrt(rx*rx+ry*ry+rz*rz); rx *= l; ry *= l; rz *= l
                _probe_dir(P, rx, ry, rz, o)
                for c in range(3): acc[c] += min(o[c], 4.)*w
                tw += w
            if hc and sc[y, x] > .003:
                _probe(Pb, nx, ny, o); k = sc[y, x]
                for c in range(3): acc[c] = acc[c]*(1-k)+o[c]*k*tw
            # one bounce against neighbouring metal / the cloth
            fr = 1-nz; fr = fr*fr*fr*fr*fr
            rx = 2*nz*nx; ry = 2*nz*ny; rz = 2*nz*nz-1
            rh = math.sqrt(rx*rx+ry*ry); hit = 0.
            if rh > .12 and rz < .985:
                ux = rx/rh; uy = ry/rh; sl = rz/rh; st = 1.5; z0 = h[y, x]
                while st < maxd:
                    z = z0+sl*st
                    if z > hmax: break
                    qx = x+ux*st; qy = y+uy*st; ix = int(qx+.5); iy = int(qy+.5)
                    if ix < 1 or iy < 1 or ix > W-2 or iy > H-2:
                        if sl < 0: hit = 1.; o2[:] = ground[:]
                        break
                    hz = h[iy, ix]
                    if a[iy, ix] < .5:
                        if z < 0:
                            hit = 1.
                            for c in range(3): o2[c] = ground[c]
                            break
                    elif z < hz-.35:
                        gx = -(h[iy, ix+1]-h[iy, ix-1])*.5; gy = -(h[iy+1, ix]-h[iy-1, ix])*.5; gz = 1./math.sqrt(1+gx*gx+gy*gy); gx *= gz; gy *= gz
                        dt = rx*gx+ry*gy+rz*gz
                        _probe_dir(Ps, rx-2*dt*gx, ry-2*dt*gy, abs(rz-2*dt*gz), o2)
                        ob = 1-.85*ox[iy, ix]
                        for c in range(3): o2[c] = min(o2[c], 2.5)*tint[c]*.72*ob
                        hit = min(1., (hz-z)/(.6+.05*st)); break
                    st = st*1.28+.35
            ob = ox[y, x]
            for c in range(3):
                e = acc[c]/tw; e = e*(1-hit)+o2[c]*hit
                f = tint[c]+(1-tint[c])*fr
                v = e*f
                out[y, x, c] = v*(1-ob)+(oxcol[c]*(.25+.55*min(e, 2.))+.012*e)*ob

METALS = {  # linear reflectance, oxide colour (linear)
    'sterling':  ((.95, .935, .90), (.016, .015, .017)),
    'gold':      ((1.0, .64, .22), (.050, .022, .006)),
    'rose_gold': ((1.0, .56, .40), (.045, .018, .012)),
    'brass':     ((.80, .63, .30), (.035, .024, .008)),
    'gunmetal':  ((.30, .315, .35), (.008, .008, .010)),
    'blackened': ((.105, .105, .115), (.004, .004, .005)),
    'tarnished': ((.93, .90, .85), (.010, .010, .018)),
}
# interference colours of a sulphide film as it thickens (reflectance multipliers, linear)
_TARN = [(0, (1, 1, 1)), (.14, (1.0, .90, .62)), (.28, (.98, .66, .26)), (.42, (.88, .30, .28)), (.56, (.52, .17, .52)), (.72, (.13, .20, .74)), (.86, (.10, .42, .62)), (1, (.05, .07, .10))]

def _tone(L):
    """film curve, linear HDR -> sRGB (in place friendly)"""
    x = np.maximum(L, 0)*.92
    x = (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14)
    return np.clip(x, 0, 1)**(1/2.2)

@njit(**_F)
def _bright(lin, a, k, out):
    h, w, _ = out.shape; H, W = a.shape
    for y in prange(h):
        for x in range(w):
            for j in range(y*k, min(H, y*k+k)):
                for i in range(x*k, min(W, x*k+k)):
                    if a[j, i] > 0:
                        for c in range(3):
                            v = lin[j, i, c]-1.6
                            if v > 0: out[y, x, c] += v*a[j, i]
            for c in range(3): out[y, x, c] /= k*k
def _bloom(lin, a, r):
    """lens glow around blown highlights (in place)"""
    if r <= .3: return lin
    H, W = a.shape; k = max(1, int(r/2)); s = np.zeros((-(-H//k), -(-W//k), 3), np.float32); _bright(lin, a, k, s); s = cv2.GaussianBlur(s, (0, 0), r/k)
    for c in range(3):
        q = s[..., c]
        if k > 1: q = cv2.resize(q, (s.shape[1]*k, s.shape[0]*k), interpolation=cv2.INTER_LINEAR)[:H, :W]
        lin[..., c] += q*.22
    return lin

def _lnoise(w, h, scale, seed=0, octaves=4, gain=.5):
    """core.noise computed no finer than it needs to be"""
    f = max(1, int(scale/2**(octaves-1)/2.5))
    if f == 1: return noise(w, h, scale, seed, octaves, gain)
    return cv2.resize(noise(w//f+2, h//f+2, scale/f, seed, octaves, gain), ((w//f+2)*f, (h//f+2)*f), interpolation=cv2.INTER_LINEAR)[:h, :w]

def _cast_shadow(a, hpx, opacity):
    """contact + cast shadow of a piece of thickness hpx px lying on cloth, light from top-left"""
    if opacity <= 0: return None
    H, W = a.shape; o = np.zeros_like(a)
    for d, s, w in ((.10, .12, .95), (.45, .38, .62), (1.0, .95, .34)):
        dx, sg = d*hpx, max(.4, s*hpx); f = max(1, int(sg/2.5)); q = (max(2, W//f), max(2, H//f))
        b = cv2.resize(a, q, interpolation=cv2.INTER_AREA) if f > 1 else a
        b = cv2.GaussianBlur(cv2.warpAffine(b, np.float32([[1, 0, dx*q[0]/W], [0, 1, dx*1.1*q[1]/H]]), q), (0, 0), sg/f)
        if f > 1: b = cv2.resize(b, (W, H), interpolation=cv2.INTER_LINEAR)
        o = 1-(1-o)*(1-b*w)
    return np.clip(o*opacity, 0, 1)

def _ss(ppcm, px=0):
    """working supersample: at least 78 px/cm (58 on big pieces), and 2x on anything that fits ~9 Mpx"""
    lo = max(1, int(math.ceil((78 if px < 160*ppcm*ppcm else 58)/ppcm-1e-6))); hi = int(max(125, 2*ppcm)/ppcm)
    return max(lo, min(hi, int(math.sqrt(9e6/max(px, 1)))))
def _up(m, s): return m if s == 1 else np.clip(cv2.resize(m, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC), 0, 1)
def _down(im, w, h):
    p = im.copy(); p[..., :3] *= p[..., 3:4]; p = cv2.resize(p, (w, h), interpolation=cv2.INTER_AREA)
    p[..., :3] = np.where(p[..., 3:4] > 1e-5, p[..., :3]/np.maximum(p[..., 3:4], 1e-5), 0); return np.clip(p, 0, 1)

def _bbox(m, pad):
    ys = np.flatnonzero(m.max(1) > .004); xs = np.flatnonzero(m.max(0) > .004)
    if not len(ys): return None
    return max(0, ys[0]-pad), min(m.shape[0], ys[-1]+pad+1), max(0, xs[0]-pad), min(m.shape[1], xs[-1]+pad+1)

def _scratches(w, h, pp, amount, seed):
    """hairline wear 0..1: swirled polishing lines in loose families plus a few longer nicks; mixes in the blurred studio"""
    out = np.zeros((h, w), np.float32); area = w*h/pp/pp; g = rng(seed+77); n = int(min(26000, area*90*amount)); wd = pp/118
    fam = g.uniform(0, 3.14, 5)
    for i in range(n):
        L = min(g.gamma(1.5, .28), 2.2)*pp; an = g.normal(fam[i % 5], .16) if i % 6 else g.uniform(0, 3.14); c = g.normal(0, .35)/max(L, 1)
        x, y = g.uniform(0, w), g.uniform(0, h); t = np.linspace(-.5, .5, 7)*L
        pts = np.stack([x+t*math.cos(an)-c*t*t*math.sin(an), y+t*math.sin(an)+c*t*t*math.cos(an)], -1)
        v = g.uniform(.05, .24) if i % 40 else g.uniform(.3, .6)
        cv2.polylines(out, [(pts*16).astype(np.int32)], False, float(v*min(1, .55/wd if wd < .55 else 1)), 1, cv2.LINE_AA, 4)
    return out*(.55+.45*min(1, wd))

def _metal(name, tint):
    if name[:1] == '#': name, tint = 'sterling', name      # any hex works as a metal (blued steel, titanium, anodised)
    if name not in METALS: raise ValueError('metal must be one of '+', '.join(METALS))
    t, o = METALS[name]; t = np.array(t, np.float32); o = np.array(o, np.float32)
    if tint is not None: t = np.clip(_rgb(tint)**2.2*1.05, 0, 1).astype(np.float32); o = t*t*.03
    return t, o

def _finish(h, a, pp, metal, tint, env, finish, oxide, scratches, wobble, seed, eng=None, ox=None, sweep=.45, grain_deg=0, centre=None, mode=None, aw=None, bloom=1.0, wob=8., pit=4., ground=(.012, .012, .014)):
    """h (px), a -> linear HDR rgb; the common path for every metal object"""
    H, W = h.shape; t, oc = _metal(metal, tint); mm = pp/10
    h = h.astype(np.float32, copy=True)
    m0, aw0, ns, stk = 0, 0., 1, np.zeros((1, 1), np.float32)
    if wobble > 0: h += _snoise(W, H, wob*mm, seed+1)*(.0055*wob*mm*wobble)
    if finish == 'hammered':
        g = rng(seed+5); pit = pit*mm; nx, ny = int(W/pit)+3, int(H/pit)+3
        jx = (np.arange(nx)-1)[None]+g.uniform(-.1, 1.1, (ny, nx)); jy = (np.arange(ny)-1)[:, None]+g.uniform(-.1, 1.1, (ny, nx))
        h += _dimple(H, W, jx.astype(np.float32)*pit, jy.astype(np.float32)*pit, float(pit), g.uniform(-.03, .03, (ny, nx, 2)).astype(np.float32))*.55
    if finish == 'brushed':
        m0, aw0, ns = 1, .20, 7
        n = grain(W+8, H+8, seed+3); L = 5*mm; k = max(3, int(L)|1); n = cv2.blur(cv2.blur(n, (k, 1)), (k//2|1, 1))
        n = (n-n.mean())/(n.std()+1e-6)
        if grain_deg % 180:
            big = int(math.hypot(W, H))+8; n = grain(big, big, seed+3); n = cv2.blur(cv2.blur(n, (k, 1)), (k//2|1, 1)); n = (n-n.mean())/(n.std()+1e-6)
            M = cv2.getRotationMatrix2D((big/2, big/2), -grain_deg, 1); M[0, 2] += W/2-big/2; M[1, 2] += H/2-big/2; n = cv2.warpAffine(n, M, (W, H), flags=cv2.INTER_LINEAR)
        stk = np.ascontiguousarray(n[:H, :W]*.055, np.float32)
    if mode: m0, aw0, ns = {'linear': 1, 'radial': 2, 'lathe': 3}[mode], aw or .2, 9
    if finish == 'antiqued': scratches = max(scratches, .9)*1.6
    sc = _scratches(W, H, pp, scratches, seed) if scratches > 0 and finish != 'brushed' else np.zeros((1, 1), np.float32)
    O = np.zeros_like(h) if ox is None else ox.astype(np.float32, copy=True)
    if oxide > 0 or metal == 'tarnished':
        am = np.maximum(a, 0); rec = np.zeros_like(h)
        for r in (.35, 1.1, 2.6):
            s = r*mm; f = max(1, int(s/2)); q = (max(2, W//f), max(2, H//f))
            A = cv2.GaussianBlur(cv2.resize(am, q, interpolation=cv2.INTER_AREA), (0, 0), s/f); B = cv2.GaussianBlur(cv2.resize(h*am, q, interpolation=cv2.INTER_AREA), (0, 0), s/f)
            v = cv2.resize(B/np.maximum(A, .02), (W, H), interpolation=cv2.INTER_LINEAR)*smoothstep(.35, .8, cv2.resize(A, (W, H)))-h
            rec = np.maximum(rec, v/(r*mm))
        mott = .75+.5*_lnoise(W, H, 3*mm, seed+9, 4)
        k = {'antiqued': 1.7}.get(finish, 1.0)*oxide
        O = np.maximum(O, smoothstep(.10, .42, rec*mott)*min(1, k))
        if finish == 'antiqued': O = np.maximum(O, .42*smoothstep(.45, .85, _lnoise(W, H, 5*mm, seed+21, 5))*smoothstep(-.06, .12, rec))
    if eng is not None: O = np.maximum(O, np.clip(eng*1.25, 0, 1)*min(1, .55+.45*oxide) if oxide > 0 else 0)
    film = None
    if metal == 'tarnished':
        n = _lnoise(W, H, 16*mm, seed+31, 3); f2 = np.clip(.10+.72*np.clip(rec*2.0+.12, 0, 1)+(n-.5)*.75+.42*smoothstep(0, 1, 1-np.clip(h/max(np.percentile(h[a > .5], 80), 1e-3), 0, 1)), 0, .97)
        xs = [q[0] for q in _TARN]; film = np.stack([np.interp(f2, xs, [q[1][c] for q in _TARN]) for c in range(3)], -1).astype(np.float32)
        O *= .8
    out = np.zeros((H, W, 3), np.float32); hm = float(h.max()) if h.size else 1.
    c = centre or (W/2, H/2); half = max(W, H)/2
    _shade(np.ascontiguousarray(h), np.ascontiguousarray(a, np.float32), O, probe(env), t, oc, np.array(ground, np.float32), float(c[0]), float(c[1]), float(sweep/half), hm, m0, math.radians(grain_deg), float(aw0), ns, stk, float(max(12, 9*mm)), sc, _hazeprobe(env), _softprobe(env), out)
    if film is not None: out *= film
    if bloom: out = _bloom(out, a, .45*mm*bloom)
    return out

@njit(**_F)
def _dimple(H, W, jx, jy, pit, tl):
    out = np.empty((H, W), np.float32); ny, nx = jx.shape
    for y in prange(H):
        for x in range(W):
            i, j = int(x/pit)+1, int(y/pit)+1; b = 0.; k = 26./pit
            for q in range(max(0, j-2), min(ny, j+3)):
                for p in range(max(0, i-2), min(nx, i+3)):
                    dx = x-jx[q, p]; dy = y-jy[q, p]; v = (dx*dx+dy*dy)/(3.4*pit)+dx*tl[q, p, 0]+dy*tl[q, p, 1]+tl[q, p, 0]*pit*.4
                    b += math.exp(-k*v)
            b = -math.log(b+1e-30)/k
            out[y, x] = b
    return out

@njit(**_F)
def _packn(L, a, sh, out):
    H, W = a.shape; s1 = sh.size > 1
    for y in prange(H):
        for x in range(W):
            s = sh[y, x] if s1 else 0.; oa = a[y, x]+s*(1-a[y, x]); out[y, x, 3] = oa
            if a[y, x] <= 0 or oa < 1e-5: out[y, x, 0] = out[y, x, 1] = out[y, x, 2] = 0.; continue
            for c in range(3):
                v = max(L[y, x, c], 0.)*.92; v = (v*(2.51*v+.03))/(v*(2.43*v+.59)+.14); out[y, x, c] = min(v, 1.)**(1/2.2)*(a[y, x]/oa)
def _pack(lin, a, sh):
    out = np.empty(a.shape+(4,), np.float32); _packn(lin, np.ascontiguousarray(a, np.float32), np.zeros((1, 1), np.float32) if sh is None else np.ascontiguousarray(sh, np.float32), out); return out

# ============================================================ 1. silver()
def relief(mask, ppcm, bevel_mm=2.0, profile='round', scale=1.0):
    """height map in MILLIMETRES for a mask; build stacked castings with np.maximum / + and give the sum to silver(height=)"""
    mm = ppcm/10; return _height_px(mask, _dist(mask), max(.6, bevel_mm*mm), profile)*(scale/mm)

def silver(mask, ppcm, bevel_mm=2.0, profile='round', env='studio', finish='polished', metal='sterling', tint=None, height=None, relief_scale=1.0,
           engrave=None, engrave_mm=.30, oxide=.8, scratches=.35, wobble=1.0, sweep=.45, grain_deg=0, shadow=.6, seed=0):
    """Cast metal from a mask (or from height= in mm). See docs/METAL.md"""
    H0, W0 = mask.shape; out = blank(W0, H0)
    pad = int(max(3, (3.2*bevel_mm+2)*ppcm/10)); bb = _bbox(mask, pad)
    if bb is None: return out
    y0, y1, x0, x1 = bb; s = _ss(ppcm, (y1-y0)*(x1-x0)); pp = ppcm*s; mm = pp/10; m = np.ascontiguousarray(mask[y0:y1, x0:x1], np.float32); mw = _up(m, s)
    if s > 1: mw = np.clip((cv2.GaussianBlur(mw, (0, 0), s*.45)-.5)*s*.9+.5, 0, 1)
    if height is None:
        h = _height_px(mw, _dist(mw), max(.8, bevel_mm*mm), profile)*relief_scale
    else:
        h = cv2.resize(height[y0:y1, x0:x1], (mw.shape[1], mw.shape[0]), interpolation=cv2.INTER_CUBIC)*mm*relief_scale
    h = blur(h.astype(np.float32), max(.55, .055*mm))
    e = None
    if engrave is not None:
        e = _up(np.ascontiguousarray(engrave[y0:y1, x0:x1], np.float32), s); h = h-blur(e, max(.5, .06*mm))*engrave_mm*mm
    lin = _finish(h, mw, pp, metal, tint, env, finish, oxide, scratches, wobble, seed, eng=e, sweep=sweep, grain_deg=grain_deg, wob=5+1.6*bevel_mm, pit=float(np.clip(bevel_mm*1.3, 1.8, 5)))
    top = float(np.percentile(h[mw > .5], 90)) if (mw > .5).any() else 1.
    sh = _cast_shadow(mw, max(top, .5*mm), shadow); im = _pack(lin, mw, sh)
    out[y0:y1, x0:x1] = _down(im, x1-x0, y1-y0) if s > 1 else im
    return out

# ============================================================ 2. stones
def _plane(az, slope, r, z):
    """facet facing azimuth az, tilted `slope` deg from horizontal (sign of z = up/down), through (r,z)"""
    s = math.radians(slope); up = 1 if slope > 0 else -1; s = abs(s); n = (math.sin(s)*math.cos(az), math.sin(s)*math.sin(az), up*math.cos(s))
    return (*n, n[0]*r*math.cos(az)+n[1]*r*math.sin(az)+n[2]*z)
@functools.lru_cache(maxsize=16)
def _cut(name):
    """convex facet planes (nx,ny,nz,d), girdle radius 1"""
    P = []; q = math.pi/4; T = 2*math.pi
    if name == 'brilliant':
        P += [(0, 0, 1, .335)]
        for k in range(8):
            P += [_plane(k*q, 34.5, 1, .02), _plane((k+.5)*q, 21.5, .565, .322), _plane(k*q, -40.9, 1, -.02)]
            for j in (-.25, .25): P += [_plane((k+j)*q, 40.5, 1.0, .02), _plane((k+j)*q, -42.4, 1.0, -.02)]
    elif name == 'hotfix':       # flat-back crystal: deep crown, foiled shallow cone behind
        P += [(0, 0, 1, .42)]
        for k in range(8):
            P += [_plane(k*q, 37., 1, .03), _plane((k+.5)*q, 41., 1., .03), _plane((k+.5)*q, 25, .50, .40)]
            P += [_plane((k+.25)*q, -31., 1, -.04), _plane((k+.75)*q, -26., 1, -.06)]
        P += [(0, 0, -1, .40)]
    elif name == 'rose':
        for k in range(6):
            P += [_plane((k+.5)*T/6, 17, 0, .62)]
            for j in (.25, .75): P += [_plane((k+j)*T/6, 44, 1, .02)]
            P += [_plane((k+.1)*T/6, -34, 1, -.03), _plane((k+.6)*T/6, -40, 1, -.03)]
    elif name in ('emerald', 'baguette'):
        w, h = (1, .74) if name == 'emerald' else (1, .42); c = .30 if name == 'emerald' else .0
        P += [(0, 0, 1, .30)]
        for sl, off, z in ((52, 0, .02), (40, -.10, .135), (27, -.23, .24)):
            for az, r in ((0, w), (math.pi, w), (math.pi/2, h), (-math.pi/2, h)): P += [_plane(az, sl, r+off, z)]
            if c:
                for sx in (1, -1):
                    for sy in (1, -1): a = math.atan2(sy, sx); P += [_plane(a, sl, (w+h-c)/math.sqrt(2)+off*.9, z)]
        for sl, off, z in ((58, 0, -.02), (46, -.12, -.21), (38, -.32, -.40)):
            for az, r in ((0, w), (math.pi, w), (math.pi/2, h), (-math.pi/2, h)): P += [_plane(az, -sl, r+off, z)]
            if c:
                for sx in (1, -1):
                    for sy in (1, -1): a = math.atan2(sy, sx); P += [_plane(a, -sl, (w+h-c)/math.sqrt(2)+off*.9, z)]
        P += [(0, 0, -1, .60)]
    else: raise ValueError('cut must be brilliant|hotfix|rose|emerald|baguette')
    return np.array(P, np.float32)

@njit(**_f)
def _trace(F, x, y, P, ior, foil, sig, disp, px, py, ab, o, tmp, sb):
    """one camera ray through a faceted stone; adds HDR rgb to o; returns False when it misses"""
    n = F.shape[1]; z = 1e9; e = -1; lo = -1e9; F0 = F[0]; F1 = F[1]; F2 = F[2]; F3 = F[3]
    for i in range(n):
        c = F2[i]; v = F3[i]-F0[i]*x-F1[i]*y
        if c > 1e-4:
            t = v/c
            if t < z: z = t; e = i
        elif c < -1e-4:
            t = v/c
            if t > lo: lo = t
        elif v < 0: return False
    if z < lo or e < 0: return False
    nx, ny, nz = F0[e], F1[e], F2[e]
    f0 = ((ior-1)/(ior+1))**2; fr = f0+(1-f0)*(1-nz)**5
    _probe_dir(P, 2*nz*nx+px, 2*nz*ny+py, 2*nz*nz-1, tmp)
    for c in range(3): o[c] += tmp[c]*fr*(1.+ab*(1.2*math.cos(6.28*(nz*1.3+c*.33))))
    th = 1-fr; k = 1/ior; ci = nz; ct = math.sqrt(max(0., 1-k*k*(1-ci*ci)))
    dx = (k*ci-ct)*nx; dy = (k*ci-ct)*ny; dz = -k+(k*ci-ct)*nz
    X = x; Y = y; Z = z; path = 0.
    for b in range(8):
        t = np.float32(1e9); q = -1; fx = np.float32(dx); fy = np.float32(dy); fz = np.float32(dz); XX = np.float32(X); YY = np.float32(Y); ZZ = np.float32(Z)
        for i in range(n):          # kept branch-free so it vectorises
            c = F0[i]*fx+F1[i]*fy+F2[i]*fz
            sb[i] = (F3[i]-F0[i]*XX-F1[i]*YY-F2[i]*ZZ)/c if c > np.float32(1e-5) else np.float32(1e9)
        for i in range(n):
            if sb[i] < t: t = sb[i]; q = i
        if q < 0: break
        t = max(t, 0.); X += dx*t; Y += dy*t; Z += dz*t; path += t
        nx, ny, nz = F0[q], F1[q], F2[q]; ci = dx*nx+dy*ny+dz*nz
        if foil and nz < 0: R = 1.; th *= .90
        else:
            s2 = ior*ior*(1-ci*ci)
            if s2 >= 1: R = 1.
            else:
                ct = math.sqrt(1-s2); R = f0+(1-f0)*(1-ct)**5
                for c in range(3):
                    io = ior+disp*(c-1); s2 = io*io*(1-ci*ci)
                    if s2 >= 1: continue
                    ct = math.sqrt(1-s2); m = ct-io*ci
                    ex = io*dx+m*nx; ey = io*dy+m*ny; ez = io*dz+m*nz
                    a = th*(1-R)*math.exp(-sig[c]*path)
                    if ez > -.2: _probe_dir(P, ex+px, ey+py, ez, tmp); L = tmp[c]
                    else: L = .16
                    o[c] += a*L*(1.+ab*(1.0*math.cos(6.28*(ci*1.1+c*.33+.2))))
        th *= R
        if th < .035: break
        dx -= 2*ci*nx; dy -= 2*ci*ny; dz -= 2*ci*nz
    return True

@njit(**_F)
def _gems(S, col, F, P, ior, foil, disp, ab, ns, cx, cy, par, lin, cov, idm, ids):
    """S: x,y,r,rot,tiltx,tilty per stone (px, rad). lin gets premultiplied HDR, cov coverage"""
    H, W = cov.shape; n = S.shape[0]; clip = idm.size > 1
    for i in prange(n):
        x0, y0, r, rot, tx, ty = S[i, 0], S[i, 1], S[i, 2], S[i, 3], S[i, 4], S[i, 5]
        G = np.empty((4, F.shape[0]), np.float32); sb = np.empty(F.shape[0], np.float32); c, s = math.cos(rot), math.sin(rot)
        for j in range(F.shape[0]):   # spin then tilt
            a = F[j, 0]*c-F[j, 1]*s; b = F[j, 0]*s+F[j, 1]*c; z = F[j, 2]
            a2 = a+z*tx; z -= a*tx; b2 = b+z*ty; z -= b*ty; l = 1/math.sqrt(a2*a2+b2*b2+z*z)
            G[0, j] = a2*l; G[1, j] = b2*l; G[2, j] = z*l; G[3, j] = F[j, 3]
        o = np.zeros(3, np.float32); t = np.zeros(3, np.float32); sig = col[i]
        px = (x0-cx)*par; py = (y0-cy)*par
        for y in range(max(0, int(y0-r-1)), min(H, int(y0+r+2))):
            for x in range(max(0, int(x0-r-1)), min(W, int(x0+r+2))):
                if clip and idm[y, x] != ids[i]: continue
                o[:] = 0; k = 0
                for v in range(ns):
                    for u in range(ns):
                        X = (x+(u+.5)/ns-x0)/r; Y = (y+(v+.5)/ns-y0)/r
                        if X*X+Y*Y > 1: continue
                        if _trace(G, X, Y, P, ior, foil, sig, disp, px, py, ab, o, t, sb): k += 1
                if k:
                    w = 1./(ns*ns)
                    for c_ in range(3): lin[y, x, c_] += o[c_]*w
                    cov[y, x] = min(1., cov[y, x]+k*w)

def _absorb(c, k=.55): return -np.log(np.clip(_rgb(c)**2.2, .004, .985)).astype(np.float32)*k

def _dots(H, W, A):
    m = np.ones((H, W), np.uint8); m[np.clip(A[:, 1], 0, H-1).astype(int), np.clip(A[:, 0], 0, W-1).astype(int)] = 0; return m

def layout(mask, ppcm, pitch_mm, kind='contour', size_mm=None, single=True, graduated=False):
    """stone / stud positions inside a mask -> float array [[x_px, y_px, angle_rad], ...] (graduated=True adds a 4th column, size 0.5..1).
    contour = rows that follow the edge, exact stone at every corner; hex = honeycomb; rows = justified straight rows"""
    size = size_mm or pitch_mm
    f = max(1, int(pitch_mm*ppcm/10/14)); m = cv2.resize(mask, (mask.shape[1]//f, mask.shape[0]//f), interpolation=cv2.INTER_AREA) if f > 1 else mask
    u = 1
    if pitch_mm*ppcm/10/f < 9: u = int(math.ceil(9/(pitch_mm*ppcm/10/f))); m = _up(m, u)
    sc = u/f; p = pitch_mm*ppcm/10*sc; r = size*ppcm/20*sc; d = _dist(np.pad(m, 2))[2:-2, 2:-2]; H, W = d.shape; pts = []
    if kind == 'hex':
        best = None
        for oy in (0, .33, .66):
            for ox in (0, .25, .5, .75):
                ys = np.arange(oy*p, H, p*.8660254); P = np.concatenate([np.stack([np.arange((ox+(j % 2)*.5)*p % p, W, p), np.full(len(np.arange((ox+(j % 2)*.5)*p % p, W, p)), y)], -1) for j, y in enumerate(ys)])
                q = P[d[np.minimum(P[:, 1].astype(int), H-1), np.minimum(P[:, 0].astype(int), W-1)] >= r*.93]
                if best is None or len(q) > len(best): best = q
        pts = np.concatenate([best, np.zeros((len(best), 1))], 1)
    elif kind == 'rows':
        ys = np.flatnonzero((d >= r).any(1))
        if len(ys):
            n = max(1, int(round((ys[-1]-ys[0])/p))+1)
            for y in np.linspace(ys[0], ys[-1], n):
                row = d[int(y)] >= r*.97; e = np.flatnonzero(np.diff(np.r_[0, row.astype(np.int8), 0]))
                for a, b in zip(e[::2], e[1::2]-1):
                    c = max(1, int((b-a)/p+1.02)); pts += [(x, y, 0) for x in (np.linspace(a, b, c) if c > 1 else [(a+b)/2])]
        keep = []
        for q in pts:
            if all((q[0]-k[0])**2+(q[1]-k[1])**2 > (.9*p)**2 for k in keep[-160:]): keep.append(q)
        pts = np.array(keep).reshape(-1, 3)
    else:
        from skimage.measure import find_contours
        ds = cv2.GaussianBlur(d, (0, 0), 1.0); G = {}; out = []
        def ok(x, y, t):
            i, j = int(x/p), int(y/p)
            for a in range(i-1, i+2):
                for b in range(j-1, j+2):
                    for q in G.get((a, b), ()):
                        if (q[0]-x)**2+(q[1]-y)**2 < t*t: return False
            return True
        def put(x, y, a, z=1.): G.setdefault((int(x/p), int(y/p)), []).append((x, y)); out.append((x, y, a, z))
        if single:   # strokes too narrow for two rows get one clean centred row
            from skimage.morphology import skeletonize
            sk = skeletonize(d > 0) & (d >= r*(.50 if graduated else .88)) & (d < r+.52*p)
            nb = cv2.filter2D(sk.astype(np.uint8), -1, np.ones((3, 3), np.uint8), borderType=cv2.BORDER_CONSTANT)-1
            nl, lab = cv2.connectedComponents((sk & (nb <= 2)).astype(np.uint8), connectivity=8)
            order = np.argsort(lab[sk & (nb <= 2)], kind='stable'); yy, xx = np.nonzero(sk & (nb <= 2)); yy, xx = yy[order], xx[order]
            cuts = np.flatnonzero(np.diff(lab[yy, xx]))+1
            for ys_, xs_ in zip(np.split(yy, cuts), np.split(xx, cuts)):
                if len(ys_) < p*.6: continue
                P = {(int(a), int(b)) for a, b in zip(xs_, ys_)}; N8 = [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]
                ends = [q for q in P if sum((q[0]+a, q[1]+b) in P for a, b in N8) <= 1]; q = min(ends or P); path = [q]; P.discard(q)
                while True:
                    q2 = next(((q[0]+a, q[1]+b) for a, b in N8 if (q[0]+a, q[1]+b) in P), None)
                    if q2 is None: break
                    path.append(q2); P.discard(q2); q = q2
                t = np.array(path, np.float32); t = cv2.blur(t.reshape(-1, 1, 2), (1, 2*int(p*.3)+1), borderType=cv2.BORDER_REPLICATE).reshape(-1, 2) if len(t) > p else t
                s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(t, axis=0).T))]; sz = np.clip(d[np.clip(t[:, 1].astype(int), 0, H-1), np.clip(t[:, 0].astype(int), 0, W-1)]/r, .5, 1) if graduated else np.ones(len(t))
                cum = np.r_[0, np.cumsum(np.diff(s_)/(p*(sz[1:]+sz[:-1])/2))]; k = max(1, int(cum[-1]+.15))   # one unit = one local stone
                for v in np.linspace(0, cum[-1], k+1):
                    x, y = np.interp(v, cum, t[:, 0]), np.interp(v, cum, t[:, 1]); i = min(int(np.searchsorted(cum, v)), len(t)-2); z = float(sz[i])
                    if ok(x, y, p*.9*z): put(x, y, math.atan2(t[i+1, 1]-t[i, 1], t[i+1, 0]-t[i, 0]), min(z, .9999))   # <1 marks a centred row: later passes leave it alone
        lev = r*1.02; top = float(ds.max())
        while lev < top:
            for c in find_contours(ds, lev):
                c = c[:, ::-1]; seg = np.hypot(*np.diff(c, axis=0).T); s = np.r_[0, np.cumsum(seg)]; L = s[-1]
                if L < p*.8: continue
                closed = np.hypot(*(c[0]-c[-1])) < 1e-3
                n = max(8, int(L/1.0)); t = np.linspace(0, L, n, endpoint=not closed); cx, cy = np.interp(t, s, c[:, 0]), np.interp(t, s, c[:, 1])
                w = max(2, int(p*.45*n/L))
                if closed: ax, ay = np.roll(cx, w), np.roll(cy, w); bx, by = np.roll(cx, -w), np.roll(cy, -w)
                else: I = np.arange(n); ax, ay = cx[np.maximum(I-w, 0)], cy[np.maximum(I-w, 0)]; bx, by = cx[np.minimum(I+w, n-1)], cy[np.minimum(I+w, n-1)]
                turn = np.abs(np.angle(((bx-cx)+1j*(by-cy))*np.conj((cx-ax)+1j*(cy-ay)))); cor = []
                for i in np.argsort(-turn):
                    if turn[i] < .75: break
                    if all(min(abs(i-j), n-abs(i-j) if closed else n) > w*2 for j in cor): cor.append(int(i))
                cor = sorted(cor)
                if closed:
                    if not cor: cor = [int(np.argmin(cx+cy))]
                    spans = [(cor[i], cor[(i+1) % len(cor)]+(n if i == len(cor)-1 else 0)) for i in range(len(cor))]
                else: cor = sorted(set([0]+cor+[n-1])); spans = list(zip(cor[:-1], cor[1:]))
                for a, b in spans:
                    l = (b-a)*L/n; k = max(1, int(l/p+.18))
                    for i in np.linspace(a, b, k+1)[:-1] if closed or b != n-1 else np.linspace(a, b, k+1):
                        j = int(round(i)) % n; j2 = (j+2) % n
                        if ok(cx[j], cy[j], p*.94): put(cx[j], cy[j], math.atan2(cy[j2]-cy[j], cx[j2]-cx[j]))
            lev += p*.93
        # keep the edge rows, let the inner stones settle so no channel is left down the middle, then fill the holes
        from scipy.spatial import cKDTree
        A = np.array(out, float).reshape(-1, 4); lim = r*.97; gdy, gdx = np.gradient(ds); smp = lambda M, q: M[np.clip(q[:, 1], 0, H-1).astype(int), np.clip(q[:, 0], 0, W-1).astype(int)]
        for rnd in range(4):
            if len(A):
                fix = (smp(d, A) < r+.42*p) | (A[:, 3] < 1)
                for it in range(28):
                    T = cKDTree(A[:, :2]); I, J = T.query_pairs(1.30*p, output_type='ndarray').T if len(A) > 1 else (np.zeros(0, int),)*2; v = A[I, :2]-A[J, :2]; l = np.hypot(*v.T)+1e-6; f_ = (v/l[:, None])*((1.30*p-l)*.20)[:, None]
                    F_ = np.zeros((len(A), 2)); np.add.at(F_, I, f_); np.add.at(F_, J, -f_); F_[fix] = 0; A[:, :2] += np.clip(F_, -.12*p, .12*p)
                    q = smp(d, A); low = (q < lim) & ~fix; gx_, gy_ = smp(gdx, A), smp(gdy, A); A[low, 0] += (gx_*(lim-q))[low]; A[low, 1] += (gy_*(lim-q))[low]
            G.clear(); out.clear()
            if len(A):
                for q in A[np.argsort(~fix, kind='stable')]:
                    if ok(q[0], q[1], p*.88*q[3]): put(*q)
            n0 = len(out); free = d >= lim
            if len(A): free &= cv2.distanceTransform(_dots(H, W, A), cv2.DIST_L2, 5) > p*.92
            yy, xx = np.nonzero(free); o = np.argsort(d[yy, xx], kind='stable')
            for i in o[::max(1, len(o)//40000)]:
                if ok(xx[i], yy[i], p*.955): put(float(xx[i]), float(yy[i]), 0.)
            A = np.array(out, float).reshape(-1, 4)
            if len(out) == n0 and rnd > 0: break
        A = np.array(out, float).reshape(-1, 4)
        if len(A) > 2:      # a few squeezed strays in a channel too narrow for a row look like mistakes: drop them
            from scipy.sparse import coo_matrix
            from scipy.sparse.csgraph import connected_components
            mv = np.flatnonzero((smp(d, A) >= r+.30*p) & (A[:, 3] >= 1)); T = cKDTree(A[:, :2]); near = T.query(A[:, :2], 2)[0][:, 1]
            if len(mv) > 1:
                pr = cKDTree(A[mv, :2]).query_pairs(1.4*p, output_type='ndarray'); nc, lb = connected_components(coo_matrix((np.ones(len(pr)), (pr[:, 0], pr[:, 1])), (len(mv),)*2), directed=False)
                bad = [mv[lb == c] for c in range(nc) if (lb == c).sum() <= 4 and near[mv[lb == c]].min() < .985*p]
                if bad: A = np.delete(A, np.concatenate(bad), 0)
        pts = A
    pts = np.array(pts, np.float64); pts = pts.reshape(-1, 4) if kind == 'contour' else pts.reshape(-1, 3)
    if not graduated: pts = pts[:, :3]
    elif pts.shape[1] == 3: pts = np.c_[pts, np.ones(len(pts))]
    pts[:, :2] = (pts[:, :2]+.5)/sc-.5; return pts.astype(np.float32)

def layout_path(points_cm, ppcm, pitch_mm, closed=False):
    """evenly spaced positions along a polyline given in cm -> [[x_px,y_px,angle],...]"""
    c = np.asarray(points_cm, float)*ppcm
    if closed: c = np.r_[c, c[:1]]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; n = max(1, int(round(s[-1]/(pitch_mm*ppcm/10)))); v = np.linspace(0, s[-1], n+1)[:n if closed else n+1]
    x, y = np.interp(v, s, c[:, 0]), np.interp(v, s, c[:, 1]); e = 1e-3*s[-1]; vv = np.clip(v, e, s[-1]-e)
    a = np.arctan2(np.interp(vv+e, s, c[:, 1])-np.interp(vv-e, s, c[:, 1]), np.interp(vv+e, s, c[:, 0])-np.interp(vv-e, s, c[:, 0]))
    return np.stack([x-.5, y-.5, a], -1).astype(np.float32)

def _pick(colors, weights, pts, g, mask):
    """colors: hex | [hex...] | HxWx3/4 image sampled at each stone"""
    n = len(pts)
    if isinstance(colors, np.ndarray) and colors.ndim == 3:
        im = cv2.GaussianBlur(colors[..., :3].astype(np.float32), (0, 0), max(1, mask.shape[1]/600)); H, W = im.shape[:2]
        return im[np.clip(pts[:, 1].astype(int), 0, H-1), np.clip(pts[:, 0].astype(int), 0, W-1)]
    if isinstance(colors, str): colors = [colors]
    c = np.stack([_rgb(q) for q in colors]); w = None if weights is None else np.array(weights, float)/sum(weights)
    return c[g.choice(len(c), n, p=w)]

SS_MM = {5: 1.8, 6: 2.0, 8: 2.4, 10: 2.8, 12: 3.1, 16: 4.0, 20: 4.7, 30: 6.4, 34: 7.1, 40: 8.5}

def _stones(pts, size_mm, cols, W, H, ppcm, cut, tilt, sparkle, aurora, seed, foil, ior, disp, spin=None, k=.55, env='sparkle', idm=None, ids=None):
    g = rng(seed); n = len(pts); S = np.zeros((n, 6), np.float32); S[:, :2] = pts[:, :2]+.5
    S[:, 2] = np.broadcast_to(size_mm, n)*ppcm/20; S[:, 3] = g.uniform(0, 6.28, n) if spin is None else pts[:, 2]+spin
    td = np.radians(tilt)*(1+3.0*(g.random(n) < .07)); S[:, 4] = g.normal(0, 1, n)*td; S[:, 5] = g.normal(0, 1, n)*td
    A = np.stack([_absorb(c, k) for c in cols]) if n else np.zeros((0, 3), np.float32)
    lin = np.zeros((H, W, 3), np.float32); cov = np.zeros((H, W), np.float32)
    ns = int(np.clip(math.ceil(170/max(ppcm*min(1.6, max(.6, float(np.mean(size_mm))/3)), 1)), 2, 5))
    if n: _gems(S, A, _cut(cut), probe(env), ior, foil, disp, aurora, ns, W/2, H/2, .30/max(W, H)*2, lin, cov, np.zeros((1, 1), np.float32) if idm is None else idm, np.zeros(1, np.float32) if ids is None else ids)
    return lin*sparkle, cov

def rhinestones(mask, ppcm, ss=10, gap_mm=.35, colors='#ffffff', weights=None, layout_='contour', cut='hotfix', tilt=3.0, sparkle=1.0, aurora=0.0,
                shadow=.55, points=None, seed=0):
    """Hot-fix crystals ray-traced one by one. ss = stone number (6,10,16,20..) or a float size in mm"""
    H, W = mask.shape; d = SS_MM.get(ss, ss) if isinstance(ss, int) else float(ss); g = rng(seed+1)
    pts = layout(mask, ppcm, d+gap_mm, layout_, d) if points is None else np.asarray(points, np.float32)
    if pts.shape[1:] == (2,): pts = np.c_[pts, np.zeros(len(pts), np.float32)]
    lin, cov = _stones(pts, d, _pick(colors, weights, pts, g, mask), W, H, ppcm, cut, tilt, sparkle, aurora, seed, True, 1.60, .020)
    lin = lin/np.maximum(cov, 1e-3)[..., None]
    lin = _bloom(lin, cov, .10*d*ppcm/10)
    return _pack(lin, cov, _cast_shadow(cov, d*.30*ppcm/10, shadow))

# ============================================================ 3. studs, screws, rivets
KINDS = ('dome', 'pyramid', 'cone', 'dodeca', 'rivet', 'screw', 'lancet')
def _stamp_h(kind, D, ang):
    """height (px) and alpha of one head of diameter D px, on its own little canvas"""
    n = int(D*1.10)+7; y, x = np.mgrid[0:n, 0:n].astype(np.float32); x -= (n-1)/2; y -= (n-1)/2; R = D/2; c, s = math.cos(ang), math.sin(ang); u, v = x*c+y*s, -x*s+y*c
    rr = np.hypot(x, y); aa = lambda q: np.clip(q+.5, 0, 1).astype(np.float32); hole = None
    sm = lambda a, b, k: -k*np.logaddexp(-a/k, -b/k)
    if kind == 'dome': a = aa(R-rr); h = .62*np.sqrt(np.maximum(R*R*1.02-rr*rr, 0))+.05*R
    elif kind == 'pyramid':
        q = R*.90; m = np.maximum(np.abs(u), np.abs(v)); a = aa(q-m); roof = (q-np.logaddexp(np.abs(u)/(.012*D), np.abs(v)/(.012*D))*.012*D)*.80
        h = sm(np.maximum(roof, 0)+.10*R, np.full_like(roof, .62*R), .03*R)
    elif kind == 'cone': a = aa(R-rr); h = .66*(R-np.sqrt(rr*rr+(.10*R)**2))+.12*R
    elif kind == 'dodeca':
        th = np.arctan2(v, u); w = math.pi/6; f = rr*np.cos((th % w)-w/2); a = aa(R*math.cos(w/2)-f); t = R*math.cos(w/2)-f
        h = sm(t*.95+.06*R, .34*R+t*.10, .02*R)
    elif kind == 'rivet':
        a = aa(R-rr); fl = .16*R*np.sqrt(np.clip(1-np.clip((rr-R*.82)/(R*.18), 0, 1)**2, 0, 1)); b = R*.66
        h = np.maximum(fl, .12*R+.70*np.sqrt(np.maximum(b*b-rr*rr, 0)))
    else:
        a = aa(R-rr); t = R-rr; h = sm(t*1.0+.10*R, .34*R+.10*(R*R-rr*rr)/R, .035*R)
        if kind == 'screw': q = np.abs(v)-.105*R
        elif kind == 'lancet':   # three lancet arches cut in from the rim, points toward the centre
            q = np.full_like(rr, 1e6)
            for k in range(3):
                b = ang+k*2*math.pi/3; U, V = x*math.cos(b)+y*math.sin(b), np.abs(-x*math.sin(b)+y*math.cos(b)); w = .155*R; spring = .60*R; r2 = 2.6*w
                body = V-w; tip = np.hypot(spring-U, V+r2-w)-r2; q = np.minimum(q, np.where(U > spring, body, tip))
        else: raise ValueError('kind must be one of '+', '.join(KINDS))
        hole = smoothstep(.030*R+.5, -.030*R-.5, q).astype(np.float32); h = h-hole*.26*R
    return h.astype(np.float32), a, hole

def studs(points, w_px, h_px, ppcm, kind='dome', size_mm=6, metal='sterling', env='studio', finish='polished', tint=None, angle=None, shadow=.65, oxide=.8, scratches=.12, seed=0):
    """Row of heads on a transparent canvas. points: [[x,y,angle]] px, e.g. from layout() / layout_path()"""
    s = min(6, max(2 if ppcm > 60 and size_mm < 40 else _ss(ppcm, 1e9), int(math.ceil(70/(size_mm*ppcm/10))))); pp = ppcm*s; out = blank(w_px, h_px); g = rng(seed+3)
    if len(points) == 0: return blank(w_px, h_px)
    P = np.asarray(points, np.float32); P = np.c_[P, np.zeros(len(P))] if P.shape[1] == 2 else P; D = size_mm*pp/10; W, H = out.shape[1], out.shape[0]; items = []; cov = np.zeros((H, W), np.float32)
    lathe = kind in ('screw', 'lancet')
    for i, (x, y, a0) in enumerate(P):
        an = a0+(math.radians(angle) if angle is not None else (g.uniform(0, 3.14) if lathe else 0))
        fx, fy = float((x+.5)*s % s), float((y+.5)*s % s); h, a, ho = _stamp_h(kind, D, an); n = h.shape[0]
        N = int(math.ceil((n+s)/s)+1)*s; X0, Y0 = int(math.floor(((x+.5)*s-n/2)/s)), int(math.floor(((y+.5)*s-n/2)/s)); ox, oy = (x+.5)*s-n/2-X0*s, (y+.5)*s-n/2-Y0*s
        M = np.float32([[1, 0, ox], [0, 1, oy]]); h, a = cv2.warpAffine(h, M, (N, N)), cv2.warpAffine(a, M, (N, N))
        if ho is not None: ho = cv2.warpAffine(ho, M, (N, N))
        h = blur(h, max(.6, .012*D)); c = (ox+(n-1)/2, oy+(n-1)/2)
        lin = _finish(h, a, pp, metal, tint, env, finish, oxide*(0 if kind != 'rivet' and not lathe else 1), 0 if lathe else scratches, .6, seed+i, sweep=.30, ox=ho*.8 if ho is not None else None, mode='lathe' if lathe and finish == 'polished' else None, aw=.10, centre=c, wob=size_mm*1.2, bloom=1)
        items.append((X0, Y0, _down(_pack(lin, a, None), N//s, N//s)))
        im = items[-1][2]; y0, y1, x0, x1 = max(Y0, 0), min(Y0+N//s, H), max(X0, 0), min(X0+N//s, W)
        if x1 > x0 and y1 > y0: cov[y0:y1, x0:x1] = np.maximum(cov[y0:y1, x0:x1], im[y0-Y0:y1-Y0, x0-X0:x1-X0, 3])
    sh = _cast_shadow(cov, size_mm*.36*ppcm/10, shadow)
    if sh is not None: out[..., 3] = sh
    for X0, Y0, im in items: over(out, im, X0, Y0)
    return out

# ============================================================ 4. pave
def pave(mask, ppcm, stone_mm=1.5, gap_mm=.12, metal='sterling', colors='#ffffff', weights=None, rim_mm=.9, prong_mm=.42, millgrain=False, layout_='contour', env='studio', tint=None, sparkle=1.15, shadow=.6, seed=0):
    """Diamond-set metal: polished rim, blackened bed, brilliant cuts, bead prongs in every gap"""
    H, W = mask.shape; s = _ss(ppcm, mask.size); pp = ppcm*s; mm = pp/10; mw = _up(np.ascontiguousarray(mask, np.float32), s)
    if s > 1: mw = np.clip((cv2.GaussianBlur(mw, (0, 0), s*.45)-.5)*s*.9+.5, 0, 1)
    d = _dist(mw); inner = grow(mask, -rim_mm*ppcm/10) if ppcm > 60 else cv2.resize(np.clip(d-rim_mm*mm+.5, 0, 1), (W, H), interpolation=cv2.INTER_AREA)
    pts = layout(inner, ppcm, stone_mm+gap_mm, layout_, stone_mm*.94, graduated=True) if rim_mm > 0 else layout(mask, ppcm, stone_mm+gap_mm, layout_, stone_mm, graduated=True)
    # bed: half-round rim falling into a blackened floor
    rw = max(rim_mm, .3)*mm; t = np.clip(d/rw, 0, 1); rim = .62*rw*np.sqrt(np.maximum(1-(2*t-1)**2, 0))+np.where(t < .5, 0, .0); floor = np.where(d > rw*.92, -.15*rw, 0)
    h = np.where(d > rw, floor, np.maximum(rim, 0))+.35*mm*(d > 0); hx = np.clip((d-rw*.95)/(.1*mm), 0, 1)
    if millgrain:
        q = layout_contour(d, .5*rw, .62*mm)
        for x, y in q: _bump(h, x, y, .30*mm, .30*mm+.35*mm)
    lin = _finish(blur(h.astype(np.float32), .06*mm), mw, pp, metal, tint, env, 'polished', .5, .2, .6, seed, ox=(hx*.95).astype(np.float32), wob=6)
    if s > 1: lin = cv2.resize(np.minimum(lin, 2.5)*mw[..., None], (W, H), interpolation=cv2.INTER_AREA); al = cv2.resize(mw, (W, H), interpolation=cv2.INTER_AREA); lin /= np.maximum(al, 1e-3)[..., None]
    else: al = mw
    g = rng(seed+1); gl, cov = _stones(pts, stone_mm*pts[:, 3], _pick(colors, weights, pts, g, mask), W, H, ppcm, 'brilliant', 2.2, sparkle, 0, seed, False, 2.38, .030, k=.42)
    lin = lin*(1-cov[..., None])+gl
    if prong_mm > 0 and len(pts) > 3:
        from scipy.spatial import Delaunay
        T = Delaunay(pts[:, :2]).simplices; A = pts[T][:, :, :2]; e = np.stack([np.hypot(*(A[:, i]-A[:, (i+1) % 3]).T) for i in range(3)], 1); pt = (stone_mm+gap_mm)*ppcm/10
        c = A.mean(1)[e.max(1) < 1.62*pt]
        q = np.c_[c, np.zeros(len(c))]
        if len(q):
            pr = _beads(q, W, H, ppcm, prong_mm, metal, tint, env, seed); a = pr[..., 3:4]; lin = lin*(1-a)+pr[..., :3]*a
    lin = _bloom(lin, al, .16*stone_mm*ppcm/10)
    return _pack(lin, al, _cast_shadow(al, 1.4*ppcm/10, shadow))

def _beads(pts, W, H, ppcm, d_mm, metal, tint, env, seed):
    """many tiny polished beads, returned as LINEAR rgb + alpha"""
    s = max(1, int(math.ceil(9/(d_mm*ppcm/10)))); s = min(s, 5); D = d_mm*ppcm*s/10; n = int(D)+3; im = np.zeros((H, W, 4), np.float32)
    y, x = np.mgrid[0:n*4, 0:n*4].astype(np.float32); x = (x+.5)/4-n/2; y = (y+.5)/4-n/2; R = D/2; r = np.hypot(x, y); nx, ny = x/R*.93, y/R*.93; P = probe(env)
    mx, my = (nx*.5+.5)*_P-.5, (ny*.5+.5)*_P-.5; t, _ = _metal(metal, tint); sp = cv2.remap(P, mx, my, cv2.INTER_LINEAR)*t; a = np.clip((R-r)*4+.5, 0, 1)
    k = cv2.resize(np.dstack([sp*a[..., None], a]), (n, n), interpolation=cv2.INTER_AREA); m = int(math.ceil(n/s))+1
    for i in range(len(pts)):
        X, Y = pts[i, 0]+.5-n/s/2, pts[i, 1]+.5-n/s/2; ix, iy = int(math.floor(X)), int(math.floor(Y))
        if ix < 0 or iy < 0 or ix+m > W or iy+m > H: continue
        q = cv2.warpAffine(k, np.float32([[1, 0, (X-ix)*s], [0, 1, (Y-iy)*s]]), (m*s, m*s)); q = cv2.resize(q, (m, m), interpolation=cv2.INTER_AREA) if s > 1 else q
        b = im[iy:iy+m, ix:ix+m]; b[:] = q+b*(1-q[..., 3:4])
    im[..., :3] /= np.maximum(im[..., 3:4], 1e-3); return im

def layout_contour(d, lev, p):
    from skimage.measure import find_contours
    f = max(1, int(p/6)); q = cv2.resize(d, (d.shape[1]//f, d.shape[0]//f), interpolation=cv2.INTER_AREA) if f > 1 else d; out = []
    for c in find_contours(q, lev):
        c = c[:, ::-1]*f+(f-1)/2; s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; n = max(3, int(round(s[-1]/p))); v = np.linspace(0, s[-1], n, endpoint=False)
        out += list(zip(np.interp(v, s, c[:, 0]), np.interp(v, s, c[:, 1])))
    return out
def _bump(h, x, y, r, top):
    a, b = int(max(0, x-r-1)), int(min(h.shape[1], x+r+2)); c, e = int(max(0, y-r-1)), int(min(h.shape[0], y+r+2))
    if b <= a or e <= c: return
    Y, X = np.mgrid[c:e, a:b]; q = r*r-(X-x)**2-(Y-y)**2; v = np.sqrt(np.maximum(q, 0))+top-r*.55; h[c:e, a:b] = np.where(q > 0, np.maximum(h[c:e, a:b], v), h[c:e, a:b])

# ============================================================ 5. cabochon and foil
GEMS = {'ruby': '#b0051f', 'sapphire': '#0b2f9e', 'emerald': '#04693f', 'amber': '#d46a08', 'amethyst': '#5b1f9b', 'moonstone': '#c9d6e6', 'onyx': '#060607', 'turquoise': '#2ba7a5'}
def cabochon(mask, ppcm, stone='ruby', dome_mm=4.0, metal='sterling', bezel_mm=1.4, star=False, env='studio', shadow=.6, seed=0):
    """Polished domed stone in a rolled bezel. stone = a GEMS name or any hex. star=True adds a six-ray asterism"""
    H, W = mask.shape; s = _ss(ppcm, mask.size); pp = ppcm*s; mm = pp/10; mw = _up(np.ascontiguousarray(mask, np.float32), s)
    if s > 1: mw = np.clip((cv2.GaussianBlur(mw, (0, 0), s*.45)-.5)*s*.9+.5, 0, 1)
    d = _dist(mw); hh, ww = mw.shape; b = bezel_mm*mm; ds = d-b*.82; sm = np.clip(ds+.5, 0, 1); L = dome_mm*mm
    h = np.sqrt(2*_inflate(ds, L))*.80+.25*_crown(ds, L*3); h = blur(h, max(.6, .06*mm)); hy, hx = np.gradient(h); nz = 1/np.sqrt(1+hx*hx+hy*hy); nx, ny = -hx*nz, -hy*nz
    col = _rgb(GEMS.get(stone, stone))**2.2; opaque = stone in ('onyx', 'turquoise'); top = max(float(h.max()), 1.); hn = h/top
    X, Y = np.meshgrid(np.arange(ww, dtype=np.float32), np.arange(hh, dtype=np.float32))
    # looking through the dome: the view ray bends, so inclusions and the back of the stone are magnified
    sx, sy = X-nx*h*.55, Y-ny*h*.55; n1 = _lnoise(ww, hh, 5*mm, seed+3, 5); n2 = _lnoise(ww, hh, 1.6*mm, seed+4, 4)
    inc = cv2.remap(n1, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); silk = cv2.remap(n2, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    k = nx*.62+ny*.72                                  # light enters top-left and pools at bottom-right
    pool = np.clip(k, 0, 1)**1.25*2.6*smoothstep(1.02, .80, np.hypot(nx, ny)); core = .16+.34*smoothstep(.2, 1, 1-hn)+.10*np.clip(-k, 0, 1)
    if opaque:
        body = np.repeat(col[None, None], hh, 0).repeat(ww, 1)*(.42+.5*np.clip(-k*.9+nz*.35, 0, 1.4))[..., None]
        if stone == 'turquoise':
            r = np.abs(_lnoise(ww, hh, 4.5*mm, seed+8, 4)-.5+.10*(silk-.5)); v = smoothstep(.030, .008, r)*smoothstep(.35, .6, _lnoise(ww, hh, 9*mm, seed+9, 3))
            body = body*(.8+.5*inc)[..., None]; body = body*(1-v[..., None])+np.array([.035, .022, .012], np.float32)*v[..., None]
    else:
        lum = core*(.72+.56*inc)+pool*(.80+.4*silk); t = np.clip(1.75-.62*lum, .80, 2.2)[..., None]     # Beer-Lambert: thin light path = hot colour
        body = np.power(np.maximum(col, .0015), t*.62)*(lum*1.15)[..., None]
        if stone == 'moonstone': body = body*.55+np.array([.25, .55, 1.4], np.float32)*(np.clip(-k+.25, 0, 1)**2*hn*.55)[..., None]
    P = probe(env); half = max(ww, hh)/2; px, py = (X-ww/2)/half*.25, (Y-hh/2)/half*.25
    rx, ry, rz = 2*nz*nx+px, 2*nz*ny+py, 2*nz*nz-1; q = 1/np.sqrt(rx*rx+ry*ry+(rz+1)**2+1e-6)
    ref = cv2.remap(P, (rx*q*.5+.5)*_P-.5, (ry*q*.5+.5)*_P-.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    f = .060+.94*(1-nz)**5; hot = ref*smoothstep(1.2, 3.0, ref.max(-1))[..., None]*.55       # softboxes clip on film even at 6 %
    lin = body+ref*np.minimum(f, .5)[..., None]*(.15+.85*smoothstep(.9, 2.2, ref.max(-1)))[..., None]+hot
    if star:
        a = np.arctan2(ny+.24, nx+.22); rr = np.hypot(nx+.22, ny+.24); st = np.zeros_like(rr)
        for i in range(3): e = np.abs(np.sin(a-i*math.pi/3-.2))*rr; st += np.exp(-(e/(.012+.030*rr))**2)*np.exp(-rr*2.3)
        lin += (st*.95)[..., None]*(col**.35*.8+.25)
    lin *= (1-.80*smoothstep(.55*mm, 0, ds))[..., None]                                       # shadow line under the bezel lip
    lin = _bloom(lin.astype(np.float32), sm, .5*mm)
    if bezel_mm > 0:
        t = np.clip(d/b, 0, 1); hb = .46*b*np.sin(math.pi*t)+.5*b*(d > 0); ring = mw*np.clip(b-d+.5, 0, 1)
        ml = _finish(blur(hb.astype(np.float32), .06*mm), ring, pp, metal, None, env, 'polished', 0, .25, .6, seed, wob=6)
        lin = lin*(1-ring[..., None])+ml*ring[..., None]
    a = mw if bezel_mm > 0 else sm; im = _pack(lin, a, _cast_shadow(a, 2.2*mm, shadow)); return _down(im, W, H) if s > 1 else im

def foil(mask, ppcm, metal='gold', crinkle=1.0, wear=.25, env='studio', tint=None, seed=0):
    """Hot-stamped / crumpled metal leaf pressed into cloth: planar facets with sharp creases, pinholes and cracks"""
    from scipy.spatial import Delaunay
    H, W = mask.shape; s = _ss(ppcm, mask.size); pp = ppcm*s; mm = pp/10; mw = _up(np.ascontiguousarray(mask, np.float32), s); h, w = mw.shape; g = rng(seed)
    gx = np.zeros((h, w), np.float32); gy = np.zeros((h, w), np.float32)
    wx, wy = _snoise(w, h, 9*mm, seed+2, 2)*1.4*mm, _snoise(w, h, 9*mm, seed+3, 2)*1.4*mm; X, Y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    for size, amp in ((13., .17), (5.5, .13), (2.4, .075)):
        c = size*mm; n = int(w*h/c/c)+12; p = np.c_[g.uniform(-c, w+c, n), g.uniform(-c, h+c, n)]; p = np.r_[p, [[-3*c, -3*c], [w+3*c, -3*c], [-3*c, h+3*c], [w+3*c, h+3*c]]]
        z = g.normal(0, 1, len(p))*c*amp*crinkle; T = Delaunay(p).simplices; A, B, C = p[T[:, 0]], p[T[:, 1]], p[T[:, 2]]; za, zb, zc = z[T[:, 0]], z[T[:, 1]], z[T[:, 2]]
        det = (B[:, 0]-A[:, 0])*(C[:, 1]-A[:, 1])-(C[:, 0]-A[:, 0])*(B[:, 1]-A[:, 1]); det = np.where(np.abs(det) < 1e-3, 1e-3, det)
        dx = ((zb-za)*(C[:, 1]-A[:, 1])-(zc-za)*(B[:, 1]-A[:, 1]))/det; dy = ((B[:, 0]-A[:, 0])*(zc-za)-(C[:, 0]-A[:, 0])*(zb-za))/det
        ix = np.zeros((h, w), np.int32)
        for i in range(len(T)): cv2.fillConvexPoly(ix, (p[T[i]]*8).astype(np.int32), i, cv2.LINE_8, 3)
        lx, ly = np.clip(dx, -.8, .8).astype(np.float32)[ix], np.clip(dy, -.8, .8).astype(np.float32)[ix]; bl = max(.6, size*.030*mm); lx, ly = cv2.GaussianBlur(lx, (0, 0), bl), cv2.GaussianBlur(ly, (0, 0), bl)
        gx += cv2.remap(lx, X+wx, Y+wy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); gy += cv2.remap(ly, X+wx, Y+wy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    nz = 1/np.sqrt(1+gx*gx+gy*gy); nx, ny = -gx*nz, -gy*nz; half = max(w, h)/2; rx, ry, rz = 2*nz*nx+(X-w/2)/half*.4, 2*nz*ny+(Y-h/2)/half*.4, 2*nz*nz-1
    q = 1/np.sqrt(rx*rx+ry*ry+(rz+1)**2+1e-6); lin = cv2.remap(probe(env), (rx*q*.5+.5)*_P-.5, (ry*q*.5+.5)*_P-.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    t, _ = _metal(metal, tint); lin = (lin*.94+.030)*t
    a = mw
    if wear > 0:
        weave = .5+.25*np.sin(X/mm*2*math.pi*2.1)+.25*np.sin(Y/mm*2*math.pi*2.1); n = _lnoise(w, h, 7*mm, seed+11, 6); a = a*(1-smoothstep(.0, .05, n*.72+weave*.16+.14*grain_soft(w, h, .25*mm, seed)-(1.0-.36*wear)))
        r = np.abs(_lnoise(w, h, 6*mm, seed+12, 5)-.5); a = a*(1-smoothstep(.0035, .0012, r)*smoothstep(.45, .6, _lnoise(w, h, 12*mm, seed+13, 2))*min(1, wear*3))
    im = _pack(_bloom(lin.astype(np.float32), a, .4*mm), a, None); return _down(im, W, H) if s > 1 else im
def grain_soft(w, h, s, seed): g = cv2.GaussianBlur(grain(w, h, seed+5), (0, 0), max(.5, s)); return np.clip((g-.5)/(g.std()*4+1e-6)+.5, 0, 1)

# ============================================================ 6. chain (true 3-D links, z-buffered)
@njit(**_f)
def _tube(Z, NX, NY, FLT, V, r, zcut, x0, y0, c, s, lift, ida, ha, hb, tw, tilt):
    """splat one closed link exactly (sphere-swept wire): V centre-line in link frame, r wire radius.
    Above zcut the wire is diamond-cut to a domed table that follows the twist of the link"""
    H, W = Z.shape; n = V.shape[0]; rr = r*r
    for i in range(n):
        ax, ay, az = V[i]; bx, by, bz = V[(i+1) % n]
        Ax = x0+ax*c-ay*s; Ay = y0+ax*s+ay*c; dx = (bx-ax)*c-(by-ay)*s; dy = (bx-ax)*s+(by-ay)*c; dz = bz-az; Az = az+lift; L2 = dx*dx+dy*dy+dz*dz+1e-9; qa = 1-dz*dz/L2
        for y in range(max(0, int(min(Ay, Ay+dy)-r-1)), min(H, int(max(Ay, Ay+dy)+r+2))):
            for x in range(max(0, int(min(Ax, Ax+dx)-r-1)), min(W, int(max(Ax, Ax+dx)+r+2))):
                ox = x-Ax; oy = y-Ay; best = -1e9; cz = 0.; px = 0.; py = 0.
                if qa > 1e-4:                      # wall of the cylinder
                    m = (ox*dx+oy*dy)/L2; qb = -m*dz; qc = ox*ox+oy*oy-m*m*L2-rr; D = qb*qb-qa*qc
                    if D > 0:
                        z = (-qb+math.sqrt(D))/qa; t = m+z*dz/L2
                        if 0 <= t <= 1: best = z; cz = t*dz; px = ox-t*dx; py = oy-t*dy
                if best < -1e8:                    # ball joints between segments
                    q = rr-ox*ox-oy*oy
                    if q > 0: best = math.sqrt(q); px = ox; py = oy; cz = 0.
                    q = rr-(ox-dx)**2-(oy-dy)**2
                    if q > 0 and dz+math.sqrt(q) > best: best = dz+math.sqrt(q); px = ox-dx; py = oy-dy; cz = dz
                if best < -1e8: continue
                z = Az+best; nx = px/r; ny = py/r; f = 0.
                if zcut < 1e5:
                    X = (x-x0)*c+(y-y0)*s; Y = -(x-x0)*s+(y-y0)*c; u = max(-1., min(1., X/ha)); v = max(-1., min(1., Y/hb)); m = zcut+lift+tw*r*u*v
                    if z > m and Az+2*cz-best < m:
                        z = m; f = ida; gx = .30*u-tw*r*v/ha; gy = .42*v-tw*r*u/hb+tilt; nx = gx*c-gy*s; ny = gx*s+gy*c
                if z > Z[y, x]: Z[y, x] = z; NX[y, x] = nx; NY[y, x] = ny; FLT[y, x] = f

def _link_curve(L, Wd, r, twist, n=110):
    """stadium centre line; twist lifts opposite corners so equal links interlock flat"""
    a, b = L/2-r, Wd/2-r; e = 2.5; t = np.linspace(0, 2*math.pi, n, endpoint=False); c, s = np.cos(t), np.sin(t)
    x = a*np.sign(c)*np.abs(c)**(2/e); y = b*np.sign(s)*np.abs(s)**(2/e); z = twist*r*np.clip(x/a*1.15, -1, 1)*np.clip(y/b*1.15, -1, 1); return np.stack([x, y, z], -1).astype(np.float32)

def chain(path_cm, w_px, h_px, ppcm, link='curb', size_mm=8, metal='sterling', env='studio', closed=False, iced=False, stones='#ffffff', tint=None, shadow=.7, scratches=.15, oxide=.7, seed=0):
    """Real interlocking links along a polyline (cm). size_mm = chain width. iced=True sets the faces of curb links with stones"""
    W, H = int(round(w_px)), int(round(h_px)); q = np.ptp(np.asarray(path_cm, float), axis=0)+.2*size_mm; s = min(6, max(_ss(ppcm, float(q[0]*q[1])*ppcm*ppcm), int(math.ceil(56/(size_mm*ppcm/10))))); pp = ppcm*s; mm = pp/10; S = size_mm*mm
    c = np.asarray(path_cm, float)
    for _ in range(3):     # round the corners a little: chain cannot turn a hard angle
        if len(c) > 2: q = np.empty((2*len(c), 2)); nxt = np.roll(c, -1, 0); q[0::2] = .75*c+.25*nxt; q[1::2] = .25*c+.75*nxt; c = q if closed else np.r_[c[:1], q[:-2], c[-1:]]
    c = c*pp
    if closed: c = np.r_[c, c[:1]]
    sl = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; keep = np.r_[True, np.diff(sl) > 1e-6]; c, sl = c[keep], sl[keep]; T = sl[-1]
    at = lambda v: (np.interp(v, sl, c[:, 0]), np.interp(v, sl, c[:, 1]))
    def ang(v, e): a, b = max(0, v-e), min(T, v+e); (xa, ya), (xb, yb) = at(a), at(b); return math.atan2(yb-ya, xb-xa)
    x0, y0, x1, y1 = c[:, 0].min(), c[:, 1].min(), c[:, 0].max(), c[:, 1].max(); pad = int(S*1.3)+4*s
    X0, Y0 = max(0, int((x0-pad)//s*s)), max(0, int((y0-pad)//s*s)); X1, Y1 = min(W*s, int(-(-(x1+pad)//s)*s)), min(H*s, int(-(-(y1+pad)//s)*s)); hh, ww = Y1-Y0, X1-X0
    Z = np.full((hh, ww), -1e6, np.float32); NX = np.zeros((hh, ww), np.float32); NY = np.zeros_like(NX); FL = np.zeros_like(NX); BIG = 1e6
    items = []       # (curve, r, zcut, pitch)
    if link == 'curb':
        r = .155*S; V = _link_curve(1.18*S, S, r, .95); items = [(V, r, .62*r, 1.18*S-2*r-1.42*r)]
    elif link == 'figaro':
        r = .150*S; V = _link_curve(1.18*S, S, r, .95); V2 = _link_curve(2.15*S, 1.0*S, r, .95); a = 1.18*S-3.42*r; b = 2.15*S-3.42*r
        items = [(V, r, .72*r, a), (V, r, .72*r, (a+b)/2), (V2, r, .72*r, (a+b)/2), (V, r, .72*r, a)]
    elif link == 'cable':
        r = .125*S; V = _link_curve(1.35*S, S, r, 0); E = V.copy(); e_, c_ = math.sin(1.22), math.cos(1.22); E[:, 1], E[:, 2] = V[:, 1]*c_, V[:, 1]*e_
        F = V.copy(); e2, c2 = math.sin(-.20), math.cos(-.20); F[:, 1], F[:, 2] = V[:, 1]*c2, V[:, 1]*e2; items = [(F, r, BIG, 1.35*S-3.9*r), (E, r, BIG, 1.35*S-3.9*r)]
    elif link == 'rope':
        r = .105*S; V = _link_curve(.86*S, .62*S, r, 0); items = [(V, r, BIG, .150*S)]
    elif link == 'ball': items = [(None, .5*S, BIG, 1.10*S)]
    else: raise ValueError('link must be curb|cable|figaro|ball|rope')
    per = sum(i[3] for i in items); reps = max(1, int(round(T/per))); k = T/(reps*per); v = 0.; g0 = rng(seed+8); ice = []
    N = reps*len(items)+(0 if closed else 1)
    for i in range(N):
        V, r, zc, p = items[i % len(items)]; x, y = at(min(v, T)); a = ang(min(v, T), max(p*.6, S*.3)); x -= X0; y -= Y0
        if link == 'ball':
            a2 = ang(min(v+p*k/2, T), S*.2); xm, ym = at(min(v+p*k/2, T)); bar = np.array([[-.3*S, 0, -.12*S], [.3*S, 0, -.12*S], [-.3*S, 0, -.12*S]], np.float32)
            if i < N-1 or closed: _tube(Z, NX, NY, FL, bar, .10*S, BIG, xm-X0, ym-Y0, math.cos(a2), math.sin(a2), 0., 1., 1., 1., 0., 0.)
            _tube(Z, NX, NY, FL, np.array([[0, 0, 0], [.01, 0, 0]], np.float32), r, BIG, x, y, 1., 0., 0., 1., 1., 1., 0., 0.)
        elif link == 'rope':   # two strands of rings wound round each other
            for q in (0, math.pi):
                th = 2*math.pi*v/(1.62*S)+q; R = .185*S; cy_, cz = R*math.cos(th), R*math.sin(th); w = V.copy()
                tl = th+math.pi/2; w[:, 2] = V[:, 1]*math.sin(tl); w[:, 1] = V[:, 1]*math.cos(tl); sk = .62; X_ = w[:, 0]*math.cos(sk)-w[:, 1]*math.sin(sk)*1.; Y_ = w[:, 0]*math.sin(sk)*math.sin(th)*-1.+w[:, 1]*math.cos(sk)
                w[:, 0], w[:, 1] = X_*.72, Y_+cy_; w[:, 2] += cz+w[:, 0]*math.cos(th)*.45; _tube(Z, NX, NY, FL, w.astype(np.float32), r, BIG, x, y, math.cos(a), math.sin(a), 0., 1., 1., 1., 0., 0.)
        else: _tube(Z, NX, NY, FL, V, r, zc, x, y, math.cos(a), math.sin(a), 0., float(i+1), float(V[:, 0].max()+r), float(V[:, 1].max()+r), .92, float(g0.normal(0, .035)))
        if iced and zc < BIG:
            sl_ = np.r_[0, np.cumsum(np.hypot(*np.diff(np.r_[V, V[:1]][:, :2], axis=0).T))]; m_ = max(6, int(round(sl_[-1]/(size_mm*.178*mm*1.06)))); q_ = np.linspace(0, sl_[-1], m_, endpoint=False)
            u_, v_ = np.interp(q_, sl_, np.r_[V[:, 0], V[0, 0]]), np.interp(q_, sl_, np.r_[V[:, 1], V[0, 1]]); ice += [(X0+x+a_*math.cos(a)-b_*math.sin(a), Y0+y+a_*math.sin(a)+b_*math.cos(a), a, float(i+1)) for a_, b_ in zip(u_, v_)]
        v += p*k
    al = (Z > -1e5).astype(np.float32); zmin = -.5*S; h = np.where(al > 0, Z-zmin, 0).astype(np.float32); al = np.clip(cv2.GaussianBlur(al, (0, 0), .7)*1.6-.5, 0, 1)*(al > 0)
    lin = _chain_shade(h, NX, NY, FL, al, pp, S, metal, tint, env, scratches, oxide, seed, items)
    cov = None
    if iced and link in ('curb', 'figaro'):
        fm = np.zeros((hh//s, ww//s), np.float32); st = size_mm*.178; pts = np.array(ice, np.float32).reshape(-1, 4); ids = pts[:, 3].copy(); pts = pts[:, :3]; idm = cv2.resize(FL, (ww//s, hh//s), interpolation=cv2.INTER_NEAREST)
        pts[:, 0] = (pts[:, 0]-X0+.5)/s-.5; pts[:, 1] = (pts[:, 1]-Y0+.5)/s-.5
        g = rng(seed+1); gl, cov = _stones(pts, st, _pick(stones, None, pts, g, fm), ww//s, hh//s, ppcm, 'brilliant', 2.5, 1.2, 0, seed, False, 2.38, .03, k=.42, idm=idm, ids=ids)
        dark = np.clip(cv2.GaussianBlur(cov, (0, 0), .12*ppcm/10*st)*1.0, 0, 1)
    rgb = cv2.resize(np.minimum(lin, 1.9)*al[..., None], (ww//s, hh//s), interpolation=cv2.INTER_AREA); A = cv2.resize(al, (ww//s, hh//s), interpolation=cv2.INTER_AREA); rgb /= np.maximum(A, 1e-3)[..., None]
    if cov is not None: rgb = rgb*(1-cov[..., None])*(1-.55*dark*(1-cov))[..., None]+gl
    out = blank(W, H); rgb = _bloom(rgb, A, .05*size_mm*ppcm/10); full = np.zeros((H, W), np.float32); yy, xx = Y0//s, X0//s; full[yy:yy+hh//s, xx:xx+ww//s] = A
    sh = _cast_shadow(full, .42*size_mm*ppcm/10, shadow); L = np.zeros((H, W, 3), np.float32); L[yy:yy+hh//s, xx:xx+ww//s] = rgb; return _pack(L, full, sh)

@njit(**_F)
def _shade_n(h, NX, NY, FL, a, P, Pb, Ps, tint, oxide, par, S, sc, wob, out):
    """like _shade but with exact link normals, true occlusion between links and one metal bounce"""
    H, W = h.shape; hc = sc.size > 1; hm = h.max()
    for y in prange(H):
        o = np.zeros(3, np.float32); o2 = np.zeros(3, np.float32)
        for x in range(W):
            if a[y, x] <= .002: continue
            nx = NX[y, x]+wob[y, x]; ny = NY[y, x]+wob[y, x]*.6; q = nx*nx+ny*ny
            if q > .98: l = math.sqrt(.98/q); nx *= l; ny *= l; q = .98
            nz = math.sqrt(1-q); rx = 2*nz*nx+(x-W*.5)*par; ry = 2*nz*ny+(y-H*.5)*par; rz = 2*nz*nz-1; l = 1/math.sqrt(rx*rx+ry*ry+rz*rz); rx *= l; ry *= l; rz *= l
            _probe_dir(P, rx, ry, rz, o)
            if hc and sc[y, x] > .003:
                _probe(Pb, nx, ny, o2); k = sc[y, x]
                for c in range(3): o[c] = o[c]*(1-k)+o2[c]*k
            hit = 0.; rh = math.sqrt(rx*rx+ry*ry)
            if rh > .10:
                ux = rx/rh; uy = ry/rh; sl = rz/rh; st = 1.5; z0 = h[y, x]
                while st < S*1.6:
                    z = z0+sl*st
                    if z > hm: break
                    ix = int(x+ux*st+.5); iy = int(y+uy*st+.5)
                    if ix < 0 or iy < 0 or ix >= W or iy >= H or (z < 0 and a[iy, ix] < .5):
                        if sl < 0: hit = 1.; o2[:] = .010
                        break
                    if a[iy, ix] > .5 and z < h[iy, ix]-.03*S and z > h[iy, ix]-.55*S:
                        lo = max(0., (st-.4)/1.22); hi = st       # refine the hit so reflections of neighbours have clean edges
                        for q_ in range(5):
                            md = .5*(lo+hi); jx = int(x+ux*md+.5); jy = int(y+uy*md+.5)
                            if a[jy, jx] > .5 and z0+sl*md < h[jy, jx]-.01*S: hi = md; ix = jx; iy = jy
                            else: lo = md
                        gx, gy = NX[iy, ix], NY[iy, ix]; gz = math.sqrt(max(.02, 1-gx*gx-gy*gy)); dt = rx*gx+ry*gy+rz*gz
                        _probe_dir(Ps, rx-2*dt*gx, ry-2*dt*gy, abs(rz-2*dt*gz), o2)
                        for c in range(3): o2[c] = min(o2[c], 2.2)*tint[c]*.55
                        hit = 1.; break
                    st = st*1.22+.4
            # ambient occlusion: how much higher are the neighbours
            oc = 0.; R = S*.16
            for k in range(12):
                an = k*.5235988+.13
                for m in range(1, 4):
                    ix = int(x+math.cos(an)*R*m*.66+.5); iy = int(y+math.sin(an)*R*m*.66+.5)
                    if 0 <= ix < W and 0 <= iy < H and a[iy, ix] > .5:
                        v = (h[iy, ix]-h[y, x])/(R*m*.66)-.5
                        if v > 0: oc += min(v, 1.)
            oc = min(1., oc/15.); fr = (1-nz)**5; g = (1-oc)**1.6*(1-oxide)+oxide*(1-oc)**4
            for c in range(3):
                e = o[c]*(1-hit)+o2[c]*hit; out[y, x, c] = e*(tint[c]+(1-tint[c])*fr)*g

def _chain_shade(h, NX, NY, FL, al, pp, S, metal, tint, env, scratches, oxide, seed, items):
    H, W = h.shape; t, _ = _metal(metal, tint); sc = _scratches(W, H, pp, scratches, seed) if scratches > 0 else np.zeros((1, 1), np.float32); out = np.zeros((H, W, 3), np.float32)
    _shade_n(h, NX, NY, FL, al.astype(np.float32), probe(env), _hazeprobe(env), _softprobe(env), t, float(oxide), .45/(max(H, W)/2), float(S), sc, _snoise(W, H, S*.8, seed+4)*.035, out); return out

# ============================================================ 7. engine-turned dial
DIALS = ('sunray', 'clous', 'barley', 'flinque', 'noon')
def guilloche(w_px, h_px, ppcm, pattern='flinque', pitch_mm=.9, radius_cm=None):
    """engine-turned relief in MILLIMETRES, centred on the canvas; feed it to silver(height=) or use dial()"""
    X, Y = grid(w_px, h_px, ppcm); X, Y = X*10, Y*10; R = (radius_cm*10 if radius_cm else min(w_px, h_px)/ppcm*5); r = np.hypot(X, Y)+1e-4; th = np.arctan2(X, -Y); p = pitch_mm
    tri = lambda q: 1-2*np.abs(q % 1-.5); ri = lambda q: np.sin(math.pi*(q % 1))      # V-cut ridge / rounded ridge
    if pattern == 'clous': u, v = (X+Y)/math.sqrt(2)/p, (X-Y)/math.sqrt(2)/p; h = np.minimum(tri(u), tri(v))*p*.42
    elif pattern == 'barley':
        N = max(24, int(round(2*math.pi*R*.60/p/12))*12); L = N*np.log(r/R+.02)/(2*math.pi)*1.35; a = N*th/(2*math.pi); h = np.minimum(tri(a+L), tri(a-L)); h = np.sqrt(np.maximum(h, 0))*p*.40*np.clip(r/R*1.7, .1, 1)
    elif pattern == 'flinque': h = ri(r/p+1.05*np.sin(12*th)*np.clip(r/R*1.4, 0, 1)**1.3*(R/p/14))*p*.17*np.clip(r/R*7-.35, 0, 1)
    elif pattern == 'noon':           # rays thrown from the hole in the roof at twelve o'clock
        dy = Y+R*.80; ph = np.arctan2(X, dy); q = np.hypot(X, dy); N = max(20, int(round(2*math.pi*R*1.0/p/2)*2)); h = np.minimum(tri(N*ph/(2*math.pi)+.5), 1)*p*.36*np.clip(q/R*1.4, .06, 1)*(.72+.28*ri(q/(p*3.2)))
    elif pattern == 'sunray': h = np.zeros_like(r)
    else: raise ValueError('pattern must be '+'|'.join(DIALS))
    return h.astype(np.float32)

def dial(diam_cm, ppcm, pattern='flinque', metal='sterling', color=None, pitch_mm=None, bezel='dodecagon', bezel_metal=None, markers='lancet', hands=(12, 0), hand_metal=None, env='studio', shadow=.6, seed=0):
    """Sterile (nameless) Meridian watch face: engine-turned plate, applied lancet markers, twelve-sided bezel with lancet notches.
    color = translucent enamel over the engraving (hex). bezel='dodecagon'|'round'|None, markers='lancet'|'baton'|None, hands=(h,m)|None"""
    n = int(round(diam_cm*1.12*ppcm)); s = _ss(ppcm, n*n); s = max(s, min(5, int(math.ceil(420/(diam_cm*ppcm))))); N = n*s; pp = ppcm*s; mm = pp/10; Ro = diam_cm*5*mm; Rd = Ro*(.80 if bezel else 1.); bm = bezel_metal or metal; hm = hand_metal or (bm if color else '#16357f')
    X, Y = grid(N, N); r = np.hypot(X, Y); th = np.arctan2(X, -Y); aa = lambda q: np.clip(q+.5, 0, 1).astype(np.float32); C = (N/2-.5, N/2-.5)
    lin = np.zeros((N, N, 3), np.float32); A = np.zeros((N, N), np.float32)
    def lay(L, a, sh=0., hpx=0.):
        nonlocal lin, A
        if sh: q = _cast_shadow(a, hpx, sh); lin *= (1-q)[..., None]; A = np.maximum(A, a)
        lin = lin*(1-a[..., None])+L*a[..., None]; A = np.maximum(A, a)
    # plate
    p = pitch_mm or max(.7, diam_cm*10*.022)*(1.6 if pattern == 'barley' else 1); plate = aa(Rd-r); track = Rd*.86
    if pattern == 'sunray':
        stk = _streak1(4096, 9, seed); k = stk[((th/(2*math.pi)+.5)*4095).astype(np.int32)]
        h = _snoise(N, N, Rd*.8, seed)*.004*Rd*.2; L = _finish(h, plate, pp, metal, None, env, 'polished', 0, 0, .15, seed, mode='radial', aw=.36, sweep=.10, centre=C, bloom=0, wob=diam_cm*5); L = np.power(np.maximum(L, 0)*1.25, 1.55)*(1+k*.20)[..., None]
    else:
        g = guilloche(N, N, pp, pattern, p, Rd/pp); inner = aa(track*.985-r) if markers else 1.; g = blur(g*inner, .03*mm)
        cut = np.clip(1-g/(np.percentile(g[plate > .5], 92)+1e-6), 0, 1)**3
        L = _finish(g*mm, plate, pp, metal, None, env, 'polished', 0, 0, .1, seed, sweep=.55, ox=(cut*.45*inner).astype(np.float32), centre=C, bloom=.4, wob=diam_cm*5)
        ring = plate*aa(r-track*.985)
        L2 = _finish(np.zeros((N, N), np.float32), plate, pp, metal, None, env, 'polished', 0, 0, 0, seed, mode='lathe', aw=.24, sweep=.18, centre=C, bloom=0); L = L*(1-ring[..., None])+L2*ring[..., None]
    if color is not None: c = _rgb(color)**2.2; L = L*(c*1.25+.004)+np.clip(L-1.6, 0, 3)*.10; f = np.clip(r/Rd, 0, 1); L *= (1.12-.62*f**3)[..., None]
    lay(L.astype(np.float32), plate)
    # printed minute track, one tick per minute
    if markers:
        tk = np.abs(((th/(2*math.pi)*60+.5) % 1)-.5)*2*math.pi/60*r; five = np.abs(((th/(2*math.pi)*12+.5) % 1)-.5)*2*math.pi/12*r; w = max(.055*mm, Rd*.0035)
        t = np.maximum(aa(w-tk)*aa(r-Rd*.925), aa(w*1.9-five)*aa(r-Rd*.915))*aa(Rd*.975-r); dark = float(np.mean(lin[(r < Rd) & (r > track)])) < .22
        pc = np.array([.80, .80, .78] if dark else [.012, .012, .014], np.float32); lin = lin*(1-t[..., None])+pc*t[..., None]
    # flange: polished step throwing a shadow on the plate
    if bezel:
        w = Rd*.035; q = smoothstep(0, Rd*.10, Rd-r+(X+Y)*.030); lin *= (.22+.78*q)[..., None]
    def lancet(cx, cy, ang, l, w):    # pointed arch outline: +px inside
        k = int(l/2+w+6); i0, j0 = int(cy+N/2), int(cx+N/2); sl = (slice(max(0, i0-k), i0+k), slice(max(0, j0-k), j0+k)); out = np.full((N, N), -1e6, np.float32)
        c_, s_ = math.cos(ang), math.sin(ang); dx, dy = X[sl]-cx, Y[sl]-cy; u = np.abs(dx*c_+dy*s_); v = dx*s_-dy*c_; R2 = 2.7*w; top = l/2-math.sqrt(R2**2-(R2-w)**2)
        out[sl] = np.where(v > top, R2-np.hypot(u+R2-w, v-top), np.minimum(w-u, v+l/2)); return out
    def applied(q, w, hgt, metal_, sh=.75, cap=.62):
        m = aa(q); bb = _bbox(m, int(hgt*4+8))
        if bb is None: return
        y0, y1, x0, x1 = bb; a = m[y0:y1, x0:x1]; k = .10*w; t = np.maximum(q[y0:y1, x0:x1], 0); h = np.minimum(t*.80, w*cap).astype(np.float32); h = blur(h, max(.5, .05*w))+.4*w*(a > 0)
        L = _finish(h, a, pp, metal_, None, env, 'polished', 0, 0, 0, seed, sweep=.5, centre=(C[0]-x0, C[1]-y0), bloom=.6, wob=6)
        sd = _cast_shadow(a, hgt, sh); lin[y0:y1, x0:x1] = lin[y0:y1, x0:x1]*(1-sd[..., None])*(1-a[..., None])+L*a[..., None]
    if markers:
        for i in range(12):
            an = i*math.pi/6; l, w = Rd*(.19 if i % 3 else .235), Rd*(.024 if i % 3 else .030)
            for off in ((-1.25*w, 1.25*w) if i == 0 else (0,)):
                rc = Rd*.87-l/2; cx, cy = C[0]+.5+math.sin(an)*rc+math.cos(an)*off-N/2, C[1]+.5-math.cos(an)*rc+math.sin(an)*off-N/2
                q = lancet(cx, cy, an, l, w) if markers == 'lancet' else np.minimum(w*.8-np.abs((X-cx)*math.cos(an)+(Y-cy)*math.sin(an)), l/2-np.abs((X-cx)*math.sin(an)-(Y-cy)*math.cos(an))); applied(q, w, .05*Rd, hm)
    if hands:
        hr, mi = hands; hp = .075*Rd
        for an, l, w in (((hr % 12+mi/60)*math.pi/6, .50*Rd, .062*Rd), (mi*math.pi/30, .78*Rd, .044*Rd)):
            c_, s_ = math.cos(an), math.sin(an); u = np.abs(X*c_+Y*s_); v = X*s_-Y*c_; tail = .14*Rd     # faceted sword: widest a third out, needle tip
            half = np.interp(v, [-tail, 0, l*.62, l], [w*.45, w*.55, w, 0]).astype(np.float32); applied(np.minimum((half-u)*.985, np.minimum(v+tail, l-v)), w*.8, hp, hm, .75, 9.); hp *= 1.5
        applied(.055*Rd-r, .055*Rd, .06*Rd, hm)
    if bezel:
        ap = Ro*math.cos(math.pi/12) if bezel == 'dodecagon' else Ro; f = r*np.cos(((th+math.pi/12) % (math.pi/6))-math.pi/12) if bezel == 'dodecagon' else r
        di, do = r-Rd, ap-f; a = aa(np.minimum(di, do)); wd = ap-Rd; ch = .13*wd; e = np.minimum(di*.9, do)
        q = np.full_like(r, -1e6)
        for i in range(12):           # lancet notch in the middle of every side, point toward the dial
            an = i*math.pi/6; rc = ap-wd*.25; q = np.maximum(q, lancet(math.sin(an)*rc, -math.cos(an)*rc, an+math.pi, wd*.62, wd*.115)) if bezel == 'dodecagon' else q
        e = np.minimum(e, np.where(q > -ch*1.2, np.maximum(-q, 0), 1e6)); h = np.minimum(e*.9, ch*.9)+.02*wd*np.clip(1-((di/(di+do+1e-3))*2-1)**2, 0, 1); h = h-np.clip(q/(.03*wd)+.5, 0, 1)*.30*wd; h = blur(h.astype(np.float32), max(.5, .012*wd))+.5*wd
        stk = _streak1(8192, 5, seed+4)[((th/(2*math.pi)+.5)*8191).astype(np.int32)]
        kw = dict(sweep=.35, centre=C, wob=diam_cm*2); Lp = _finish(h, a, pp, bm, None, env, 'polished', 0, .15, .25, seed, **kw); Lb = _finish(h, a, pp, bm, None, env, 'polished', 0, 0, .15, seed, mode='radial', aw=.26, bloom=0, **kw); Lb *= (1+.10*stk)[..., None]
        top = smoothstep(ch*.95, ch*1.15, e)*(1-np.clip(q+.5, 0, 1)); L = Lp*(1-top[..., None])+Lb*top[..., None]; nt = np.clip(q+.5, 0, 1)[..., None]; L = L*(1-.55*nt)
        lay(L, a, .75, .10*wd)
    lin = _bloom(lin, A, .25*mm); im = _pack(lin, A, _cast_shadow(A, .05*Ro, shadow)); return _down(im, n, n) if s > 1 else im

def _streak1(n, k, seed):
    g = rng(seed+17).standard_normal(n).astype(np.float32); g = g+cv2.blur(np.tile(g, 3).reshape(1, -1), (k*7, 1)).ravel()[n:2*n]*4; return np.clip(g/(g.std()+1e-6), -2.5, 2.5)
