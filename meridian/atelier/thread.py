"""atelier.thread : embroidery, patches and knit, built from REAL thread geometry.

Every stitch, loop, yarn and weave float is a 3-D tube (polyline with height, radius, ply twist). One numba
rasteriser z-buffers the tubes and shades them with a fibre (anisotropic) highlight; one finishing pass adds
contact occlusion and a cast shadow. Light is top-left everywhere. See docs/THREAD.md.
"""
import math
import numpy as np, cv2, numba as nb
from .core import hex2rgb, over, blank, solid, noise, rng, smoothstep, resize, blur, grow

_L = np.array([-.47, -.55, .69], np.float64); _L /= np.linalg.norm(_L)      # to light (x right, y DOWN, z to viewer)
_H = _L+np.array([0, 0, 1.]); _H /= np.linalg.norm(_H)
_G = 2.2

# material: amb, kd, wrap, k_white, sig_white, k_tint, sig_tint, plies, pitch/diam, ply_depth, fibre, fuzz, flat
_MAT = {
    'rayon':    (.17, .46, .30, .62, .095, 1.05, .23, 2, 3.2, .22, .10, 0.0, .80),
    'cotton':   (.40, .66, .45, .05, .160, .22, .34, 2, 2.6, .42, .16, 0.0, .85),
    'wool':     (.40, .74, .50, .00, .200, .13, .42, 3, 2.9, .50, .30, 1.0, .90),
    'metallic': (.07, .24, .10, 1.9, .110, 1.75, .22, 2, 1.7, .60, .32, 0.0, .85),
    'cloth':    (.42, .70, .50, .02, .200, .14, .34, 2, 2.4, .25, .22, 0.0, .70),
}
def _mat(m, **k):
    n = ('amb', 'kd', 'wrap', 'kw', 'sw', 'kt', 'st', 'ply', 'pitch', 'plyd', 'fib', 'fuzz', 'flat')
    d = dict(zip(n, _MAT[m] if isinstance(m, str) else m)); d.update({a: b for a, b in k.items() if b is not None})
    return np.array([d[x] for x in n], np.float64)
def _lin(c): return np.power(np.clip(hex2rgb(c) if isinstance(c, str) else np.asarray(c, np.float32), 0, 1), _G).astype(np.float32)

# ===================================================================== tube engine
class _Tubes:
    """batches of polylines, each batch (n,k,3) in INTERNAL px (x right, y down, z up)"""
    def __init__(s): s.b = []
    def add(s, pts, r, col, gain=None, phase=None, shift=None, seed=0):
        pts = np.asarray(pts, np.float32); n, k = pts.shape[:2]
        if n == 0: return s
        g = rng(seed)
        r = np.broadcast_to(np.asarray(r, np.float32).reshape((-1, 1) if np.ndim(r) == 1 else np.shape(r) or (1, 1)), (n, k))
        col = np.broadcast_to(np.asarray(col, np.float32), (n, 3))
        f = lambda v, d: np.broadcast_to(np.asarray(d if v is None else v, np.float32), (n,))
        s.b.append((pts, r, col, f(gain, 1.), f(phase, g.random(n)), f(shift, 0.))); return s
    def pack(s):
        P = np.concatenate([b[0].reshape(-1, 3) for b in s.b]); R = np.concatenate([b[1].reshape(-1) for b in s.b])
        T = []; S = []; last = []
        for b in s.b:
            p = b[0]; d = np.diff(p, axis=1); l = np.sqrt((d**2).sum(-1))+1e-6
            t = np.empty_like(p); t[:, 1:-1] = d[:, 1:]/l[:, 1:, None]+d[:, :-1]/l[:, :-1, None]; t[:, 0] = d[:, 0]; t[:, -1] = d[:, -1]
            if p.shape[1] > 2: t[:, 0] = 2*d[:, 0]/l[:, 0, None]-t[:, 1]*.5; t[:, -1] = 2*d[:, -1]/l[:, -1, None]-t[:, -2]*.5
            t /= np.sqrt((t**2).sum(-1, keepdims=True))+1e-6
            T.append(t.reshape(-1, 3)); S.append(np.concatenate([np.zeros((len(p), 1), np.float32), np.cumsum(l, 1)], 1).reshape(-1))
            e = np.zeros(p.shape[:2], bool); e[:, -1] = True; last.append(e.reshape(-1))
        own = np.repeat(np.arange(sum(len(b[0]) for b in s.b)), np.concatenate([[b[0].shape[1]]*len(b[0]) for b in s.b]))
        seg = np.nonzero(~np.concatenate(last))[0]
        A = np.concatenate([np.stack([b[3], b[4], b[5]], 1) for b in s.b]); C = np.concatenate([b[2] for b in s.b])
        return P.astype(np.float32), R.astype(np.float32), np.concatenate(T).astype(np.float32), np.concatenate(S).astype(np.float32), own.astype(np.int64), seg.astype(np.int64), C.astype(np.float32), A.astype(np.float32)

@nb.njit(cache=True, fastmath=True, inline='always')
def _hash(i, j):
    h = (i*374761393+j*668265263) & 0x7fffffff; h = ((h ^ (h >> 13))*1274126177) & 0x7fffffff
    return ((h ^ (h >> 16)) & 0xffff)/65535.
@nb.njit(cache=True, fastmath=True, inline='always')
def _vn(x, y):
    i = int(math.floor(x)); j = int(math.floor(y)); u = x-i; v = y-j; u = u*u*(3-2*u); v = v*v*(3-2*v)
    return (_hash(i, j)*(1-u)+_hash(i+1, j)*u)*(1-v)+(_hash(i, j+1)*(1-u)+_hash(i+1, j+1)*u)*v

@nb.njit(cache=True, fastmath=True, parallel=True)
def _raster(P, R, T, S, own, seg, C, A, Z, RGB, AL, m, L, Hv, unit):
    H, W = Z.shape; nbnd = 24; amb, kd, wrap, kw, sw, kt, st, ply, pitch, plyd, fib, fuzz, flat = m
    ph = Hv; tau = 2*math.pi
    for b in nb.prange(nbnd):
        y0b = H*b//nbnd; y1b = H*(b+1)//nbnd
        for q in range(seg.shape[0]):
            i = seg[q]; r0 = R[i]; r1 = R[i+1]; rm = max(r0, r1)+1.
            ay = P[i, 1]; by = P[i+1, 1]
            ylo = int(max(y0b, math.floor(min(ay, by)-rm))); yhi = int(min(y1b, math.ceil(max(ay, by)+rm)))
            if yhi <= ylo: continue
            ax = P[i, 0]; bx = P[i+1, 0]
            xlo = int(max(0, math.floor(min(ax, bx)-rm))); xhi = int(min(W, math.ceil(max(ax, bx)+rm)))
            if xhi <= xlo: continue
            dx = bx-ax; dy = by-ay; l2 = dx*dx+dy*dy+1e-9; il = 1/math.sqrt(l2)
            o = own[i]; g = A[o, 0]; phs = A[o, 1]*tau; shf = A[o, 2]; cr = C[o, 0]; cg = C[o, 1]; cb = C[o, 2]; hid = o*7919
            for y in range(ylo, yhi):
                for x in range(xlo, xhi):
                    px = x+.5-ax; py = y+.5-ay; t = (px*dx+py*dy)/l2
                    t = 0. if t < 0 else (1. if t > 1 else t)
                    ex = px-t*dx; ey = py-t*dy; d = math.sqrt(ex*ex+ey*ey); r = r0+(r1-r0)*t
                    s = S[i]+(S[i+1]-S[i])*t
                    if fuzz > 0: r *= 1+.10*fuzz*(_vn(s/r*1.3+hid, (1. if (dx*py-dy*px) > 0 else 7.)+hid)-.5)
                    c = r-d+.5
                    if c <= 0: continue
                    if c > 1: c = 1.
                    u = d/r
                    if u > .995: u = .995
                    nz = math.sqrt(1-u*u); z = P[i, 2]+(P[i+1, 2]-P[i, 2])*t+r*flat*nz
                    zb = Z[y, x]
                    if z < zb and AL[y, x] > .995: continue
                    # frame
                    tx = T[i, 0]+(T[i+1, 0]-T[i, 0])*t; ty = T[i, 1]+(T[i+1, 1]-T[i, 1])*t; tz = T[i, 2]+(T[i+1, 2]-T[i, 2])*t
                    k = 1/math.sqrt(tx*tx+ty*ty+tz*tz+1e-9); tx *= k; ty *= k; tz *= k
                    hl = math.sqrt(tx*tx+ty*ty)+1e-6; lx = -ty/hl; ly = tx/hl           # lateral unit
                    su = (dx*py-dy*px)*il/r                                            # signed cross position
                    if su > .995: su = .995
                    if su < -.995: su = -.995
                    if abs(su) < u*.5: su = u if su >= 0 else -u
                    bxn = -tz*tx/1.; byn = -tz*ty; bzn = 1-tz*tz; k = 1/math.sqrt(bxn*bxn+byn*byn+bzn*bzn+1e-9); bxn *= k; byn *= k; bzn *= k
                    nx = lx*su+bxn*nz; ny = ly*su+byn*nz; nzz = bzn*nz
                    # ply twist
                    fx = tx; fy = ty; fz = tz; gro = 1.
                    psi = ply*math.asin(su)+tau*s/(pitch*2*r)*ply*.5+phs
                    pq = psi/tau; pq -= math.floor(pq); pu = 2*pq-1
                    gs = ply*math.pi/(pitch*2*r); gl = ply/(r*max(nz, .25)); k = 1/math.sqrt(gs*gs+gl*gl); gs *= k; gl *= k
                    # surface lateral axis
                    sx = lx*nz-bxn*su; sy = ly*nz-byn*su; sz = -bzn*su
                    if plyd > 0:
                        w = plyd*pu*(.35+.65*pu*pu)
                        nx += (tx*gs+sx*gl)*w; ny += (ty*gs+sy*gl)*w; nzz += (tz*gs+sz*gl)*w
                        fx = tx*gl-sx*gs; fy = ty*gl-sy*gs; fz = tz*gl-sz*gs
                        p4 = pu*pu; p4 *= p4; gro = 1-plyd*.85*p4*p4
                    # fibre streaks along the ply
                    fn = _vn(psi*5.+hid, s/unit*.9+hid*.37)*.65+_vn(psi*13.+hid, s/unit*2.3+hid*.11)*.35-.5
                    nx += sx*fn*fib*1.2; ny += sy*fn*fib*1.2; nzz += sz*fn*fib*1.2
                    k = 1/math.sqrt(nx*nx+ny*ny+nzz*nzz+1e-9); nx *= k; ny *= k; nzz *= k
                    ndl = nx*L[0]+ny*L[1]+nzz*L[2]; df = (ndl+wrap)/(1+wrap)
                    if df < 0: df = 0.
                    nh = ndl if ndl > 0 else 0.
                    th = fx*ph[0]+fy*ph[1]+fz*ph[2]+shf+fn*.10
                    s1 = math.exp(-(th/sw)**2)*(.25+.75*nh)*nz; s2 = math.exp(-(th/st)**2)*(.35+.65*nh)
                    if fib > .25 and kw > .5:                                           # metallic glint
                        gl2 = _vn(s/(pitch*r)*2.+hid, pq*3+hid); s1 *= .15+2.1*gl2*gl2; s2 *= .45+1.1*gl2
                    base = (amb*(.55+.45*nzz)+kd*df)*g*gro*(1+fn*fib*1.1)+kt*s2*gro
                    wsp = kw*s1*gro
                    lb = math.log(base+1e-4); w = .42 if base < 1 else 0.                     # coloured inter-reflection keeps shade warm
                    fr = cr*math.exp(lb*(1-w*cr))+wsp*(.45+.55*cr); fg = cg*math.exp(lb*(1-w*cg))+wsp*(.45+.55*cg); fb = cb*math.exp(lb*(1-w*cb))+wsp*(.45+.55*cb)
                    a = AL[y, x]
                    if z >= zb:
                        ic = 1-c; RGB[y, x, 0] = fr*c+RGB[y, x, 0]*ic; RGB[y, x, 1] = fg*c+RGB[y, x, 1]*ic; RGB[y, x, 2] = fb*c+RGB[y, x, 2]*ic
                        AL[y, x] = c+a*ic
                        if c > .5 or zb <= 0: Z[y, x] = z
                    else:
                        k = c*(1-a); RGB[y, x, 0] += fr*k; RGB[y, x, 1] += fg*k; RGB[y, x, 2] += fb*k; AL[y, x] = a+k

@nb.njit(cache=True, fastmath=True, parallel=True)
def _hairs(X, Y, Zh, C, a0, Z, RGB, AL):
    """fine loose fibres: polylines (n,k), blended over with thin AA coverage"""
    H, W = Z.shape; nbnd = 24; n, k = X.shape
    for b in nb.prange(nbnd):
        y0b = H*b//nbnd; y1b = H*(b+1)//nbnd
        for i in range(n):
            for j in range(k-1):
                ax = X[i, j]; ay = Y[i, j]; bx = X[i, j+1]; by = Y[i, j+1]
                ylo = int(max(y0b, math.floor(min(ay, by)-1.2))); yhi = int(min(y1b, math.ceil(max(ay, by)+1.2)))
                if yhi <= ylo: continue
                xlo = int(max(0, math.floor(min(ax, bx)-1.2))); xhi = int(min(W, math.ceil(max(ax, bx)+1.2)))
                dx = bx-ax; dy = by-ay; l2 = dx*dx+dy*dy+1e-9; fade = 1-.75*(j+.5)/(k-1)
                for y in range(ylo, yhi):
                    for x in range(xlo, xhi):
                        t = ((x+.5-ax)*dx+(y+.5-ay)*dy)/l2
                        if t < 0 or t >= 1: continue
                        ex = x+.5-ax-t*dx; ey = y+.5-ay-t*dy; c = (1-math.sqrt(ex*ex+ey*ey))
                        if c <= 0 or Z[y, x] > Zh[i]+3: continue
                        c *= a0[i]*fade
                        for q in range(3): RGB[y, x, q] = C[i, q]*c+RGB[y, x, q]*(1-c)
                        AL[y, x] = c+AL[y, x]*(1-c)

@nb.njit(cache=True, fastmath=True, parallel=True)
def _cast(Z, lx, ly, tanel, smax, n, soft):
    """soft height-field shadow (0 lit .. 1 shadowed)"""
    H, W = Z.shape; out = np.zeros((H, W), np.float32)
    st = np.empty(n)
    for k in range(n): st[k] = 1.2*(smax/1.2)**(k/(n-1))
    for y in nb.prange(H):
        for x in range(W):
            z = Z[y, x]; o = 0.
            for k in range(n):
                xx = int(x+lx*st[k]+.5); yy = int(y+ly*st[k]+.5)
                if xx < 0 or yy < 0 or xx >= W or yy >= H: break
                v = (Z[yy, xx]-z-st[k]*tanel)/(soft*(.35*st[k]+1.5))
                if v > o: o = v
            out[y, x] = o if o < 1 else 1.
    return out

def _gblur(a, s):
    """gaussian blur, pyramid-accelerated for big sigma"""
    if s < .3: return a
    f = int(s//4)
    if f < 2: return cv2.GaussianBlur(a, (0, 0), s)
    h, w = a.shape; b = cv2.resize(a, (max(1, w//f), max(1, h//f)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(b, (0, 0), s/f), (w, h), interpolation=cv2.INTER_LINEAR)

def _ss(ppcm, area_cm2, target=112, cap=26e6):
    s = max(1, math.ceil(target/ppcm-1e-3))
    if s == 1 and area_cm2*(ppcm*2)**2 < cap/2: s = 2
    while s > 1 and area_cm2*(ppcm*s)**2 > cap*1.6: s -= 1
    return s

class _Stage:
    """internal supersampled buffers. w,h = output px"""
    def __init__(s, w, h, ppcm, ss=None, area=None):
        s.w, s.h, s.ppcm = int(round(w)), int(round(h)), float(ppcm)
        s.ss = ss or _ss(ppcm, (area or s.w*s.h/ppcm**2)); s.pp = s.ppcm*s.ss; s.mm = s.pp/10
        W, H = s.w*s.ss, s.h*s.ss
        s.Z = np.zeros((H, W), np.float32); s.RGB = np.zeros((H, W, 3), np.float32); s.A = np.zeros((H, W), np.float32)
    def up(s, m, interp=cv2.INTER_LINEAR): return m if s.ss == 1 else cv2.resize(m, (s.w*s.ss, s.h*s.ss), interpolation=interp)
    def base(s, mask, col, z=0.):
        """flat ground under the threads (mask internal res)"""
        for k in range(3): s.RGB[..., k] = col[k]*mask+s.RGB[..., k]*(1-mask)
        s.A[:] = mask+s.A*(1-mask); s.Z[:] = np.maximum(s.Z, z*(mask > .5)); return s
    def draw(s, tubes, mat='rayon', **k):
        if tubes.b: _raster(*tubes.pack(), s.Z, s.RGB, s.A, _mat(mat, **k), _L, _H, float(s.mm)); 
        return s
    def hairs(s, x, y, z, col, length_mm, alpha=.35, curl=1.2, seed=0, k=6):
        """loose fibres starting at (x,y) px"""
        g = rng(seed); n = len(x)
        if n == 0: return s
        a = g.random(n)*2*np.pi; c = (g.random(n)-.5)*2*curl; L = length_mm*s.mm*(.4+.9*g.random(n))
        X = np.empty((n, k), np.float32); Y = np.empty((n, k), np.float32); X[:, 0] = x; Y[:, 0] = y
        for j in range(1, k):
            X[:, j] = X[:, j-1]+np.cos(a)*L/(k-1); Y[:, j] = Y[:, j-1]+np.sin(a)*L/(k-1); a = a+c/(k-1)*2+(g.random(n)-.5)*.5
        al = alpha*min(1., s.pp/112)*(.5+g.random(n)*.8)
        _hairs(X, Y, np.broadcast_to(np.asarray(z, np.float32), (n,)).copy(), np.broadcast_to(np.asarray(col, np.float32), (n, 3)).copy(), al.astype(np.float32), s.Z, s.RGB, s.A); return s
    def finish(s, ao=((.14, .55), (.45, .45), (1.5, .35)), cast=.55, reach=2.2, ground=.5, soft=1., form=0., form_mm=1.):
        """ao: (sigma_mm, strength) list; cast strength; reach mm; ground = opacity of the shadow left on the garment"""
        Z = s.Z; occ = np.zeros_like(Z)
        for sg, st in ao:
            p = sg*s.mm; q = _gblur(Z, p); q -= Z; q *= st/(p*1.1); np.clip(q, 0, st, out=q); occ += q
        sh = 0
        if cast > 0:
            hyp = math.hypot(_L[0], _L[1]); sh = _cast(Z, _L[0]/hyp, _L[1]/hyp, _L[2]/hyp, max(3., reach*s.mm), 16, soft)
            sh = cv2.GaussianBlur(sh, (0, 0), max(.5, .06*s.mm))
        lm = 1.15*occ-np.log(np.maximum(1-cast*sh, .05))
        if form > 0:                                                              # broad light over the big shapes
            f = max(1, int(s.mm//3)); zs = _gblur(cv2.resize(Z, (Z.shape[1]//f, Z.shape[0]//f), interpolation=cv2.INTER_AREA), form_mm*s.mm/f)
            gy, gx = np.gradient(zs); q = np.tanh(-(gx*_L[0]+gy*_L[1])/f*1.3)*form; lm -= cv2.resize(q.astype(np.float32), (Z.shape[1], Z.shape[0]))
        for k in range(3): c = s.RGB[..., k]; c *= np.exp(-lm*(1-.45*np.minimum(c, 1)))
        if ground > 0:
            ga = np.clip(1-np.exp(-1.3*occ)*(1-.9*(sh if cast > 0 else 0)), 0, 1)*ground
            a = s.A; s.A = a+ga*(1-a)
        if s.ss > 1:
            s.RGB = cv2.resize(s.RGB, (s.w, s.h), interpolation=cv2.INTER_AREA); s.A = cv2.resize(s.A, (s.w, s.h), interpolation=cv2.INTER_AREA)
        out = np.empty((s.h, s.w, 4), np.float32); a = np.maximum(s.A, 1e-5)
        for k in range(3):
            c = s.RGB[..., k]/a; c = np.where(c > .7, .7+.3*(1-np.exp(-(c-.7)/.3)), c); out[..., k] = np.power(np.clip(c, 0, 1), 1/_G)
        out[..., 3] = np.clip(s.A, 0, 1); out[out[..., 3] < 1e-3] = 0; return out

# ===================================================================== mask utilities
def _bbox(mask, pad):
    ys = np.nonzero(mask.max(1) > .02)[0]; xs = np.nonzero(mask.max(0) > .02)[0]
    if len(ys) == 0: return None
    return max(0, ys[0]-pad), min(mask.shape[0], ys[-1]+1+pad), max(0, xs[0]-pad), min(mask.shape[1], xs[-1]+1+pad)
def _cropped(fn):
    """run fn on the mask's bounding box only and paste back"""
    import functools
    @functools.wraps(fn)
    def g(mask, *a, **k):
        mask = np.asarray(mask, np.float32); ppcm = k.get('ppcm', a[1] if len(a) > 1 else None)
        bb = _bbox(mask, int(math.ceil((.45+.16*k.get('fray_mm', 0))*ppcm))+2)
        out = np.zeros(mask.shape+(4,), np.float32)
        if bb is None: return out
        y0, y1, x0, x1 = bb; k['_off'] = (x0/ppcm, y0/ppcm); a = list(a)
        def cut(c): return c[y0:y1, x0:x1] if isinstance(c, np.ndarray) and c.ndim >= 2 and c.shape[:2] == mask.shape else c
        a = [cut(c) for c in a]; k = {q: cut(c) for q, c in k.items()}
        out[y0:y1, x0:x1] = fn(mask[y0:y1, x0:x1], *a, **k); return out
    return g
def _sd(mask):
    """signed distance in px with a sub-pixel edge, positive inside"""
    m = np.pad(mask, 1); b = (m >= .5).astype(np.uint8)
    d = cv2.distanceTransform(b, cv2.DIST_L2, 5)-cv2.distanceTransform(1-b, cv2.DIST_L2, 5)
    s = np.where(b > 0, d-.5, d+.5); e = np.clip(m-.5, -.5, .5); w = np.clip(1.6-np.abs(s), 0, 1)
    w = w*((m > .01) & (m < .99)); return (s*(1-w)+e*w)[1:-1, 1:-1].astype(np.float32)
@nb.njit(cache=True, fastmath=True, inline='always')
def _bl(a, x, y):
    H, W = a.shape; x -= .5; y -= .5
    if x < 0: x = 0.
    if y < 0: y = 0.
    if x > W-1.001: x = W-1.001
    if y > H-1.001: y = H-1.001
    i = int(x); j = int(y); u = x-i; v = y-j
    return (a[j, i]*(1-u)+a[j, i+1]*u)*(1-v)+(a[j+1, i]*(1-u)+a[j+1, i+1]*u)*v

@nb.njit(cache=True, fastmath=True, parallel=True)
def _chord(sd, nd, lim):
    """orientation tensor (cos2,sin2)*confidence of the SHORTEST chord through each pixel"""
    H, W = sd.shape; out = np.zeros((H, W, 2), np.float32)
    for y in nb.prange(H):
        ln = np.empty(nd)
        for x in range(W):
            if sd[y, x] <= .3: continue
            mn = 1e9
            for k in range(nd):
                a = math.pi*k/nd; c = math.cos(a); s = math.sin(a); tot = 0.
                for sg in (-1., 1.):
                    t = max(sd[y, x]*.9, .5)
                    while t < lim:
                        xx = x+.5+sg*c*t; yy = y+.5+sg*s*t
                        if xx < 0 or yy < 0 or xx >= W or yy >= H: break
                        v = _bl(sd, xx, yy)
                        if v <= 0: break
                        t += max(v*.9, .5)
                    tot += t
                ln[k] = tot
                if tot < mn: mn = tot
            sc = 0.; ss = 0.; w = 0.
            for k in range(nd):
                e = math.exp(-(ln[k]/mn-1)/.10); a = 2*math.pi*k/nd; sc += e*math.cos(a); ss += e*math.sin(a); w += e
            q = sd[y, x]/(mn*.5); q = q**12
            out[y, x, 0] = sc/w*q; out[y, x, 1] = ss/w*q
    return out
@nb.njit(cache=True, fastmath=True)
def _diffuse(T, w, sd, n):
    """screened diffusion (red-black SOR): confident directions (|T| near 1, on the spine of a stroke) spread through the
    shape and never across a gap"""
    H, W = sd.shape; A = T.copy(); om = 1.85
    for it in range(n):
        o = om if it < n-6 else 1.
        for par in range(2):
            for y in range(1, H-1):
                for x in range(1+((y+par) & 1), W-1, 2):
                    if sd[y, x] <= -1: continue
                    s0 = 0.; s1 = 0.; c = 1e-6
                    if sd[y-1, x] > -1: s0 += A[y-1, x, 0]; s1 += A[y-1, x, 1]; c += 1
                    if sd[y+1, x] > -1: s0 += A[y+1, x, 0]; s1 += A[y+1, x, 1]; c += 1
                    if sd[y, x-1] > -1: s0 += A[y, x-1, 0]; s1 += A[y, x-1, 1]; c += 1
                    if sd[y, x+1] > -1: s0 += A[y, x+1, 0]; s1 += A[y, x+1, 1]; c += 1
                    t0 = T[y, x, 0]; t1 = T[y, x, 1]; k = 1/(1+1.5*w*math.sqrt(t0*t0+t1*t1))
                    A[y, x, 0] += o*((s0/c+1.5*w*t0)*k-A[y, x, 0]); A[y, x, 1] += o*((s1/c+1.5*w*t1)*k-A[y, x, 1])
    return A
def auto_flow(mask, ppcm, fallback=0., smooth=1.):
    """stitch direction (degrees, image coords) that crosses every stroke at its narrowest, turned smoothly through bends"""
    g0 = min(1., 40/ppcm); m0 = cv2.resize(mask, None, fx=g0, fy=g0, interpolation=cv2.INTER_AREA) if g0 < 1 else mask; s0 = _sd(m0); v = s0[s0 > .5]
    hw = float(np.percentile(v, 97)) if len(v) else 1.; g = g0*min(1., max(20/max(hw, 1), .22))       # work at ~20 px per half stroke
    h, w = mask.shape; gw, gh = max(4, round(w*g)), max(4, round(h*g))
    sd = _sd(cv2.resize(mask, (gw, gh), interpolation=cv2.INTER_AREA) if g < 1 else mask)
    T = _chord(sd, 24, 3.*max(gw, gh)); half = max(2., hw*g/g0)
    T = _diffuse(T, .12*(12/half)/max(smooth, .05), sd, int(np.clip(half*6, 40, 260)))
    f = math.radians(2*fallback); mg = np.hypot(T[..., 0], T[..., 1]); e = 1e-4
    c = T[..., 0]+e*math.cos(f); s = T[..., 1]+e*math.sin(f); a = np.degrees(np.arctan2(s, c))/2
    if g < 1:
        c2, s2 = (cv2.resize(v.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) for v in (np.cos(np.radians(2*a)), np.sin(np.radians(2*a))))
        a = np.degrees(np.arctan2(s2, c2))/2
    return a.astype(np.float32)

# ===================================================================== thread paths
@nb.njit(cache=True, fastmath=True)
def _scan(sd, ca, sa, sp, minl, phase):
    """parallel lines at spacing sp clipped to the shape -> [x0,y0,x1,y1,line,edge0]"""
    H, W = sd.shape; R = math.hypot(H, W)/2; cx = W/2; cy = H/2; n = int(2*R/sp)+2
    cap = 1 << 14; out = np.empty((cap, 5), np.float32); m = 0
    for j in range(n):
        o = -R+(j+phase)*sp; bx = cx-sa*o; by = cy+ca*o; inside = False; s0 = 0.; t = -R; pv = -1.
        while t <= R:
            x = bx+ca*t; y = by+sa*t
            v = _bl(sd, x, y) if (0 <= x < W and 0 <= y < H) else -2.
            if v > 0 and not inside: s0 = t-.5*v/(v-pv+1e-9) if pv < 0 else t; inside = True
            elif v <= 0 and inside:
                s1 = t-.5*(-v)/(pv-v+1e-9); inside = False
                if s1-s0 > minl:
                    if m == cap: q = np.empty((cap*2, 5), np.float32); q[:cap] = out; out = q; cap *= 2
                    out[m, 0] = bx+ca*s0; out[m, 1] = by+sa*s0; out[m, 2] = bx+ca*s1; out[m, 3] = by+sa*s1; out[m, 4] = j; m += 1
            pv = v; t += .5 if v > -3 else max(.5, -v*.8)
    return out[:m].copy()

@nb.njit(cache=True, fastmath=True)
def _stream(sd, C2, S2, sp, step, dt, minl, maxpts):
    """evenly spaced streamlines of the direction field, packed side by side from seed to seed"""
    H, W = sd.shape; GW = int(W/sp)+2; GH = int(H/sp)+2
    head = -np.ones((GH, GW), np.int64); PX = np.empty((maxpts, 2), np.float32); nxt = np.empty(maxpts, np.int64); m = 0
    off = [0]; flg = [(0, 0)]; flg.pop()
    buf = np.empty((2, 20000, 2), np.float32); qi = 0; scan = 0; NS = H*W; stride = 1
    def near(x, y, r):
        cx = int(x/sp); cy = int(y/sp); r2 = r*r
        for j in range(max(0, cy-1), min(GH, cy+2)):
            for i in range(max(0, cx-1), min(GW, cx+2)):
                k = head[j, i]
                while k >= 0:
                    if (PX[k, 0]-x)**2+(PX[k, 1]-y)**2 < r2: return True
                    k = nxt[k]
        return False
    cand = [(0., 0.)]; cand.pop(); ci = 0
    best = 0.; bx = by = -1.
    while True:
        # next seed: queue first, then raster scan for uncovered area
        found = False
        while ci < len(cand):
            x, y = cand[ci]; ci += 1
            if _bl(sd, x, y) > .15 and not near(x, y, sp*.93): found = True; break
        if not found:
            while scan < NS:
                yy = scan//W; xx = scan-yy*W; scan += 1
                if sd[yy, xx] > .4 and not near(xx+.5, yy+.5, sp*.74): x = xx+.5; y = yy+.5; found = True; break
        if not found: break
        fl = [1, 1]; cnt = [0, 0]
        for sgn in range(2):
            px = x; py = y; n = 0; a = .5*math.atan2(_bl(S2, x, y), _bl(C2, x, y)); ux = math.cos(a); uy = math.sin(a)
            if sgn: ux = -ux; uy = -uy
            v0 = _bl(sd, x, y)
            while n < 19999:
                mx = px+ux*step*.5; my = py+uy*step*.5
                a = .5*math.atan2(_bl(S2, mx, my), _bl(C2, mx, my)); vx = math.cos(a); vy = math.sin(a)
                if vx*ux+vy*uy < 0: vx = -vx; vy = -vy
                nx = px+vx*step; ny = py+vy*step
                v = _bl(sd, nx, ny) if (0 < nx < W and 0 < ny < H) else -1.
                if v <= 0:
                    f = v0/(v0-v+1e-9); buf[sgn, n, 0] = px+vx*step*f; buf[sgn, n, 1] = py+vy*step*f; n += 1; break
                if near(nx, ny, sp*dt): fl[sgn] = 0; break
                buf[sgn, n, 0] = nx; buf[sgn, n, 1] = ny; n += 1; px = nx; py = ny; ux = vx; uy = vy; v0 = v
            cnt[sgn] = n
        N = cnt[0]+cnt[1]+1
        if m+N >= maxpts: break
        s0 = m
        for q in range(cnt[1]-1, -1, -1): PX[m] = buf[1, q]; m += 1
        PX[m, 0] = x; PX[m, 1] = y; m += 1
        for q in range(cnt[0]): PX[m] = buf[0, q]; m += 1
        for k in range(s0, m):
            i = int(PX[k, 0]/sp); j = int(PX[k, 1]/sp); i = min(max(i, 0), GW-1); j = min(max(j, 0), GH-1); nxt[k] = head[j, i]; head[j, i] = k
        off.append(m); flg.append((fl[1], fl[0]))
        for k in range(s0, m, 2):
            k1 = min(k+1, m-1); k0 = max(k1-2, s0); dx = PX[k1, 0]-PX[k0, 0]; dy = PX[k1, 1]-PX[k0, 1]; l = math.hypot(dx, dy)+1e-9
            nx = -dy/l*sp; ny = dx/l*sp; cand.append((float(PX[k, 0]+nx), float(PX[k, 1]+ny))); cand.append((float(PX[k, 0]-nx), float(PX[k, 1]-ny)))
    return PX[:m].copy(), np.array(off), np.array(flg) if len(flg) else np.zeros((0, 2), np.int64)

@nb.njit(cache=True, fastmath=True)
def _pieces(PX, off, flg, lane, K, maxl, brick, jit, hi, Rr, edge, dip, straight, seed):
    """cut lines into stitches; sample K points each; give height. all in one px unit. returns pts(n,K,3), line id, end flags"""
    np.random.seed(seed); nl = len(off)-1; tot = 0
    L = np.zeros(nl)
    for i in range(nl):
        for k in range(off[i]+1, off[i+1]): L[i] += math.hypot(PX[k, 0]-PX[k-1, 0], PX[k, 1]-PX[k-1, 1])
        tot += int(L[i]/(maxl*.5))+3
    out = np.empty((tot, K, 3), np.float32); lid = np.empty(tot, np.int64); m = 0; cuts = np.empty(100000)
    for i in range(nl):
        l = L[i]; a = off[i]; b = off[i+1]
        if b-a < 2 or l < 1e-3: continue
        nc = 1; cuts[0] = 0.
        if l > maxl*1.25:
            o = (lane[i]*brick) % 1.; o0 = PX[a, 0]*0.
            p = (o+.02)*maxl
            while p < l:
                q = p+(np.random.random()-.5)*2*jit*maxl
                if q-cuts[nc-1] > .3*maxl and l-q > .3*maxl: cuts[nc] = q; nc += 1
                p += maxl
        cuts[nc] = l; e0 = np.random.normal()*edge if flg[i, 0] else 0.; e1 = np.random.normal()*edge if flg[i, 1] else 0.
        half = min(l*.5, Rr); hh = hi*(half/Rr)**.75
        for c in range(nc):
            s0 = cuts[c]; s1 = cuts[c+1]; k = a; acc = 0.; seg = math.hypot(PX[a+1, 0]-PX[a, 0], PX[a+1, 1]-PX[a, 1])
            for q in range(K):
                t = q/(K-1); t = t*.45+.55*(.5-.5*math.cos(math.pi*t)); s = s0+(s1-s0)*t
                while acc+seg < s and k < b-2: acc += seg; k += 1; seg = math.hypot(PX[k+1, 0]-PX[k, 0], PX[k+1, 1]-PX[k, 1])
                f = (s-acc)/(seg+1e-9); x = PX[k, 0]+(PX[k+1, 0]-PX[k, 0])*f; y = PX[k, 1]+(PX[k+1, 1]-PX[k, 1])*f
                # edge jitter: stretch ends slightly past / short of the line
                ex = (PX[b-1, 0]-PX[a, 0])/l; ey = (PX[b-1, 1]-PX[a, 1])/l
                w0 = max(0., 1-s/half)*e0 if c == 0 else 0.; w1 = max(0., 1-(l-s)/half)*e1 if c == nc-1 else 0.
                x += ex*(w1-w0); y += ey*(w1-w0)
                if straight > 0:
                    fx = PX[a, 0]+(PX[b-1, 0]-PX[a, 0])*s/l; fy = PX[a, 1]+(PX[b-1, 1]-PX[a, 1])*s/l; x += (fx-x)*straight; y += (fy-y)*straight
                d0 = s if flg[i, 0] else 1e9; d1 = l-s if flg[i, 1] else 1e9; d = min(d0, d1)/half; d = min(d, 1.)
                z = hh*(1-(1-d)**2.4)**(1/2.)
                ds = min(s-s0, s1-s); z -= dip*math.exp(-(ds/(dip*1.6))**2) if (nc > 1 or not (flg[i, 0] and flg[i, 1])) else 0.
                out[m, q, 0] = x; out[m, q, 1] = y; out[m, q, 2] = z
            lid[m] = i; m += 1
    return out[:m], lid[:m]

def _samplecol(color, x, y, W, H):
    """linear thread colour per stitch; colour may be hex or an image aligned with the mask. x,y in 0..1"""
    if isinstance(color, np.ndarray) and color.ndim == 3:
        h, w = color.shape[:2]; f = max(1, min(h, w)//900)
        i = np.clip((x*w).astype(int), 0, w-1); j = np.clip((y*h).astype(int), 0, h-1); return _lin(color[j, i, :3])
    return np.broadcast_to(_lin(color), (len(x), 3))

def _fill(mask, color, ppcm, flow, thread_mm, sheen, max_mm, brick, jit, raise_mm, density, edge_mm, material, shadow, seed, straight, dip, K, dark=.36, tension=1., fallback=0., smooth=1., round_mm=1.7, mat={}):
    h, w = mask.shape; st = _Stage(w, h, ppcm); pp = st.pp; mm = st.mm
    sp_mm = thread_mm*.86/density; g = rng(seed)
    if isinstance(flow, str) or isinstance(flow, np.ndarray):
        ang = auto_flow(mask, ppcm, fallback, smooth) if isinstance(flow, str) else np.broadcast_to(np.asarray(flow, np.float32), mask.shape)
        gs = 1. if ppcm < 62 else 60/ppcm; gp = ppcm*gs
        if ppcm < 40: gs = 40/ppcm; gp = 40.
        gw, gh = max(4, round(w*gs)), max(4, round(h*gs)); it = cv2.INTER_AREA if gs < 1 else cv2.INTER_LINEAR
        sd = _sd(cv2.resize(mask, (gw, gh), interpolation=it) if gs != 1 else mask)
        C2, S2 = (cv2.resize(v.astype(np.float32), (gw, gh), interpolation=cv2.INTER_LINEAR) for v in (np.cos(np.radians(2*ang)), np.sin(np.radians(2*ang))))
        sp = sp_mm*gp/10; step = max(.35, .22*gp/10)
        mp = int((sd > 0).sum()/(sp*step)*2.2+60000)
        PX, off, flg = _stream(sd, C2, S2, sp, step, .52, .2*gp/10, mp); sc = np.array([w*st.ss/gw, h*st.ss/gh], np.float32); PX = PX*sc
        lane = g.random(max(1, len(off)-1))/max(brick, 1e-3)
        keep = np.diff(off) > 1
    else:
        sd = _sd(mask); a = math.radians(flow); L = _scan(sd, math.cos(a), math.sin(a), sp_mm*ppcm/10, .25*ppcm/10, .5)*np.float32([st.ss]*4+[1])
        PX = L[:, :4].reshape(-1, 2).copy(); off = np.arange(len(L)+1)*2; flg = np.ones((len(L), 2), np.int64)
        # joints on a common lattice, so a tatami shows its brick
        lane = L[:, 4]+0.; s0 = (L[:, 0]*math.cos(a)+L[:, 1]*math.sin(a))/(max_mm*mm); lane = ((lane*brick-s0) % 1.)/max(brick, 1e-3)
    if len(off) < 2: return st.finish()
    P, lid = _pieces(PX.astype(np.float32), off.astype(np.int64), flg.astype(np.int64), lane.astype(np.float64), K, max_mm*mm, brick, jit, raise_mm*mm, round_mm*mm, edge_mm*mm, dip*mm, straight, seed+1)
    n = len(P); cx, cy = P[:, K//2, 0], P[:, K//2, 1]
    # lateral wander + height jitter: threads are never perfectly laid
    d = P[:, -1, :2]-P[:, 0, :2]; d = d/(np.sqrt((d**2).sum(1, keepdims=True))+1e-6); nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    tt = np.linspace(0, np.pi, K)[None]; wob = (g.normal(size=(n, 1))*.10*np.sin(tt)+g.normal(size=(n, 1))*.07*np.cos(tt))*thread_mm*mm*tension
    P[:, :, 0] += nrm[:, :1]*wob; P[:, :, 1] += nrm[:, 1:]*wob
    P[:, :, 2] += (g.normal(size=(n, 1))*.10*thread_mm*mm*tension+.25*thread_mm*mm)
    col = _samplecol(color, cx/(w*st.ss), cy/(h*st.ss), w, h)
    bc = _lin(color) if not (isinstance(color, np.ndarray) and color.ndim == 3) else np.float32(col.mean(0))
    M = st.up(mask); st.base(np.clip((M-.5)*2, 0, 1), bc*dark)
    r = np.full((n, K), thread_mm*.5*1.06*mm, np.float32)*(1+g.normal(size=(n, 1))*.035).astype(np.float32); r[:, 0] *= .8; r[:, -1] *= .8
    lf = noise(256, 256, 40, seed+5, 3); li = lf[np.clip((cy/(20*mm)*30 % 256).astype(int), 0, 255), np.clip((cx/(20*mm)*30 % 256).astype(int), 0, 255)]
    tb = _Tubes().add(P, r, col, gain=1+g.normal(size=n)*.045+(li-.5)*.10, shift=g.normal(size=n)*.030*tension+(li-.5)*.07, seed=seed+2)
    m = _MAT[material]; st.draw(tb, material, kw=m[3]*sheen, kt=m[5]*(.35+.65*sheen), **mat)
    return st.finish(ao=((.12, .45), (.5, .35), (1.6, .25)), cast=.45, reach=1.8, ground=.55*shadow)

@_cropped
def satin(mask, color, ppcm, flow='auto', thread_mm=.40, sheen=1., raise_mm=.8, max_mm=9., density=1., edge_mm=.05, material='rayon', shadow=1., fallback=0., smooth=1., seed=1, _off=None):
    """satin stitch: every thread runs edge to edge across the shape"""
    return _fill(mask, color, ppcm, flow, thread_mm, sheen, max_mm, .618, .22, raise_mm, density, edge_mm, material, shadow, seed, .0, .20, 13, fallback=fallback, smooth=smooth, round_mm=4.)
@_cropped
def tatami(mask, color, ppcm, flow=20., thread_mm=.40, sheen=.8, stitch_mm=3.6, brick=.25, raise_mm=.28, density=1., edge_mm=.05, material='rayon', shadow=1., seed=1, _off=None):
    """tatami / ceding fill: short stitches in a brick offset, for big areas"""
    return _fill(mask, color, ppcm, flow, thread_mm, sheen, stitch_mm, brick, .05, raise_mm, density, edge_mm, material, shadow, seed, 0., .15, 9)

# ===================================================================== paths (coordinates in CM from the canvas top-left)
def _paths(path):
    """SVG path string, (N,2) array, or a list of either -> list of (pts cm, closed)"""
    if isinstance(path, str):
        from fontTools.svgLib.path import parse_path
        from fontTools.pens.recordingPen import RecordingPen
        pen = RecordingPen(); parse_path(path, pen); out = []; cur = []; t = np.linspace(0, 1, 49)[1:, None]
        for op, a in pen.value:
            if op == 'moveTo':
                if len(cur) > 1: out.append((np.array(cur), False))
                cur = [a[0]]
            elif op == 'lineTo': cur.append(a[0])
            elif op == 'curveTo':
                p0, p1, p2, p3 = (np.array(q, float) for q in (cur[-1],)+tuple(a)); cur += list((1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3)
            elif op == 'qCurveTo':
                pts = [np.array(q, float) for q in a]; p0 = np.array(cur[-1], float)
                for i, q in enumerate(pts[:-1]):
                    e = pts[-1] if i == len(pts)-2 else (q+pts[i+1])/2; cur += list((1-t)**2*p0+2*(1-t)*t*q+t*t*e); p0 = e
            elif op == 'closePath':
                if np.hypot(*(np.array(cur[0])-np.array(cur[-1]))) > 1e-6: cur.append(cur[0])
                out.append((np.array(cur, float), True)); cur = []
        if len(cur) > 1: out.append((np.array(cur, float), False))
        return out
    if isinstance(path, np.ndarray): path = [path]
    out = []
    for p in path:
        if isinstance(p, tuple) and len(p) == 2 and isinstance(p[1], bool): out.append((np.asarray(p[0], float), p[1])); continue
        if isinstance(p, str): out += _paths(p); continue
        p = np.asarray(p, float); out.append((p, bool(np.hypot(*(p[0]-p[-1])) < 1e-3)))
    return out
def contour_paths(mask, ppcm, inset_mm=0., smooth_mm=.4):
    """outline of a mask as closed paths in cm (inset_mm > 0 goes inside, < 0 outside). Feed to running_stitch / zigzag."""
    from skimage.measure import find_contours
    g = min(1., 60/ppcm); m = resize(mask, mask.shape[1]*g, mask.shape[0]*g) if g < 1 else mask; q = ppcm*g; pad = int(max(0, -inset_mm)*q/10+3)
    sd = _sd(np.pad(m, pad)); sd = blur(sd, .06*q/10*3); out = []
    for c in find_contours(sd, inset_mm*q/10):
        if len(c) < 8: continue
        c = (c[:, ::-1]-pad+.5)/q; closed = np.hypot(*(c[0]-c[-1])) < 2/q; L = np.hypot(*np.diff(c, axis=0).T).sum()
        if L < .15: continue
        n = max(12, int(L/.02)); c = _resample(c, n+1)
        if closed:
            k = max(1, int(smooth_mm/10/(L/n))); w = np.hanning(2*k+3)[1:-1]; w /= w.sum(); c = c[:-1]
            c = np.stack([np.convolve(np.concatenate([v[-k:], v, v[:k]]), w, 'valid') for v in c.T], 1); c = np.concatenate([c, c[:1]])
        out.append((c, bool(closed)))
    return out
def _resample(p, n=None, s=None):
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    if s is None: s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1])], -1)
def _length(p): return float(np.hypot(*np.diff(p, axis=0).T).sum())
def _frame(p, s, eps, closed):
    """points, unit tangents at arclengths s"""
    L = _length(p); f = (lambda v: np.mod(v, L)) if closed else (lambda v: np.clip(v, 0, L))
    a = _resample(p, s=f(s-eps)); b = _resample(p, s=f(s+eps)); t = b-a; t /= np.hypot(t[..., 0], t[..., 1])[..., None]+1e-9
    return _resample(p, s=f(s)), t
def _holes(st, x, y, r, a=.55):
    H, W = st.A.shape
    lay = np.zeros((H, W), np.uint8)
    for i, j in zip(np.round(x*16).astype(int), np.round(y*16).astype(int)): cv2.circle(lay, (int(i), int(j)), max(1, int(r*16)), 255, -1, cv2.LINE_AA, 4)
    st.A = np.maximum(st.A, cv2.GaussianBlur(lay, (0, 0), max(.4, r*.35)).astype(np.float32)/255*a)

def running_stitch(path, color, w, h, ppcm, stitch_mm=3.2, gap_mm=1.4, thread_mm=.55, strands=2, material='cotton', wander=1., holes=True, mask=None, seed=1, shadow=1.):
    """hand running stitch along a path given in CM"""
    st = _Stage(w, h, ppcm); mm = st.mm; pp = st.pp; tb = _Tubes(); g = rng(seed); hx = []; hy = []; K = 11
    for q, (p, closed) in enumerate(_paths(path)):
        L = _length(p)*10; per = stitch_mm+gap_mm
        if L < stitch_mm*.6: continue
        n = max(1, round((L+(0 if closed else gap_mm))/per)); per2 = (L+(0 if closed else gap_mm))/n; sl = per2*stitch_mm/per
        s0 = np.arange(n)*per2+g.normal(size=n)*.045*per*wander+(per2-sl)*.5*closed; ln = sl*(1+g.normal(size=n)*.05*wander)
        if not closed: s0[0] = max(0, s0[0]); ln = np.minimum(ln, L-s0)
        t = np.linspace(0, 1, K); tt = t*.4+.6*(.5-.5*np.cos(np.pi*t)); s = s0[:, None]+ln[:, None]*tt
        P, T = _frame(p, s/10, .02, closed); N = np.stack([-T[..., 1], T[..., 0]], -1)
        P = P*pp; o = g.normal(size=(n, 1))*.10*wander*thread_mm+(t[None]-.5)*g.normal(size=(n, 1))*.35*wander*thread_mm
        if mask is not None:
            c = (P[:, K//2]/st.ss).astype(int); ok = (c[:, 0] >= 0) & (c[:, 1] >= 0) & (c[:, 0] < mask.shape[1]) & (c[:, 1] < mask.shape[0]); keep = ok.copy(); keep[ok] = mask[c[ok, 1], c[ok, 0]] > .5
        else: keep = np.ones(n, bool)
        arch = np.sin(np.pi*tt)**.55
        col = _samplecol(color, P[:, K//2, 0]/(w*st.ss), P[:, K//2, 1]/(h*st.ss), w, h)
        for k in range(strands):
            u = (k-(strands-1)/2)*thread_mm*.80; pin = .55+.45*np.sin(np.pi*tt)**.5
            xy = P+N*((o+u*pin[None]+g.normal(size=(n, 1))*.05*thread_mm)*mm)[..., None]
            z = (arch*thread_mm*.75-.45*thread_mm+g.normal(size=(n, 1))*.05*thread_mm)*mm
            r = np.broadcast_to((thread_mm*.5*(.72+.28*np.sin(np.pi*tt)**.5)*mm)[None], (n, K))
            tb.add(np.concatenate([xy, z[..., None]], -1)[keep], r[keep], col[keep], gain=(1+g.normal(size=n)*.05)[keep], seed=seed*31+k+q*7)
        hx += [P[keep, 0, 0], P[keep, -1, 0]]; hy += [P[keep, 0, 1], P[keep, -1, 1]]
    if holes and hx: _holes(st, np.concatenate(hx), np.concatenate(hy), .5*thread_mm*(1+.35*(strands-1))*mm)
    st.draw(tb, material, plyd=.32 if strands > 1 else None)
    return st.finish(ao=((.15, .5), (.5, .4)), cast=.55, reach=2., ground=.6*shadow)

def zigzag(path, color, w, h, ppcm, width_mm=3., pitch_mm=1.6, thread_mm=.45, sheen=.8, material='rayon', raise_mm=.35, seed=1, shadow=1.):
    """zigzag along a path in CM. pitch_mm 1.6 = tackle-twill zigzag, .38 = dense satin edge"""
    st = _Stage(w, h, ppcm); mm = st.mm; pp = st.pp; tb = _Tubes(); g = rng(seed); K = 9; hx = []; hy = []
    t = np.linspace(0, 1, K); tt = t*.4+.6*(.5-.5*np.cos(np.pi*t))
    for q, (p, closed) in enumerate(_paths(path)):
        L = _length(p)*10; n = max(2, 2*round(L/pitch_mm)); s = np.arange(n+1)*L/n
        P, T = _frame(p, s/10, min(.06, width_mm/20), closed); N = np.stack([-T[..., 1], T[..., 0]], -1)
        side = np.where(np.arange(n+1) % 2 == 0, 1, -1); 
        if closed: side[-1] = side[0]
        E = (P*10+N*(side*(width_mm/2)+g.normal(size=n+1)*.05)[:, None])*mm; a = E[:-1]; b = E[1:]
        xy = a[:, None]+(b-a)[:, None]*tt[None, :, None]; z = np.broadcast_to((raise_mm*np.sin(np.pi*tt)**.6+.15*thread_mm)*mm, (n, K))+g.normal(size=(n, 1))*.05*mm
        r = np.broadcast_to(thread_mm*.5*mm*(.8+.2*np.sin(np.pi*tt)), (n, K)); col = _samplecol(color, xy[:, K//2, 0]/(w*st.ss), xy[:, K//2, 1]/(h*st.ss), w, h)
        tb.add(np.concatenate([xy, z[..., None]], -1), r, col, gain=1+g.normal(size=n)*.05, shift=g.normal(size=n)*.03, seed=seed+q); hx.append(E[:, 0]); hy.append(E[:, 1])
    if pitch_mm > .6 and hx: _holes(st, np.concatenate(hx), np.concatenate(hy), .45*thread_mm*mm)
    m = _MAT[material]; st.draw(tb, material, kw=m[3]*sheen, kt=m[5]*(.35+.65*sheen))
    return st.finish(ao=((.14, .5), (.5, .35)), cast=.5, reach=1.6, ground=.55*shadow)

def sashiko(w, h, ppcm, color='#f2ede0', pattern='rings', size_cm=3., mask=None, stitch_mm=4., gap_mm=2., thread_mm=.95, seed=1):
    """all-over sashiko: thick matte cotton running stitch. pattern: rings | waves | hemp | hex. For anything else pass your own path to running_stitch"""
    W, Hh = w/ppcm, h/ppcm; S = size_cm; P = []; ins = .055*S
    def seg(a, b): a, b = np.asarray(a, float), np.asarray(b, float); u = (b-a)/np.hypot(*(b-a))*ins; P.append((np.array([a+u, b-u]), False))
    if pattern != 'rings': f = min(1., S*{'waves': .62, 'hemp': .72, 'hex': .9}[pattern]/stitch_mm); stitch_mm *= f; gap_mm *= f; thread_mm *= max(.7, f)
    if pattern == 'rings':
        R = S/2; _ = 0
        for j in range(-1, int(Hh/R)+2):
            for i in range(-1, int(W/R)+2):
                if (i+j) % 2 == 0:
                    for q in range(4): e = gap_mm/20/R; t = np.linspace(q*np.pi/2+e, (q+1)*np.pi/2-e, 40); P.append((np.stack([i*R+R*np.cos(t), j*R+R*np.sin(t)], 1), False))
    elif pattern == 'waves':
        for j in range(-1, int(Hh/(S/4))+4):
            for i in range(-1, int(W/S)+2):
                cx = (i+.5*(j % 2))*S; cy = j*S/4+S/4
                for k in (1., .68, .36):
                    # visible part of each fan only (nearer rows lie on top)
                    t = np.linspace(np.pi, 2*np.pi, 91); q = np.stack([cx+S/2*k*np.cos(t), cy+S/2*k*np.sin(t)], 1); ok = np.ones(len(q), bool)
                    for dj, off in ((1, (-.5, .5)), (2, (0, -1, 1))):
                        for o in off: ok &= np.hypot(q[:, 0]-(cx+o*S), q[:, 1]-(cy+dj*S/4)) > S/2*1.0
                    e = np.nonzero(np.diff(np.concatenate([[0], ok, [0]]).astype(int)))[0]
                    for a, b in zip(e[::2], e[1::2]):
                        if b-a > 6: P.append((q[a:b], False))
    elif pattern in ('hemp', 'hex'):
        s = S/2; hh = s*math.sqrt(3)/2; V = lambda i, j: np.array([(i+.5*(j % 2))*s*1., j*hh])
        for j in range(-1, int(Hh/hh)+2):
            for i in range(-1, int(W/s)+2):
                a = V(i, j); b = a+[s, 0]; c = a+[s/2, hh]; d = c+[s, 0]
                for tri in ((a, b, c), (b, d, c)):
                    g = sum(tri)/3
                    if pattern == 'hemp':
                        for v in tri: seg(v, g)
                if pattern == 'hemp': seg(a, b); seg(a, c); seg(b, c)
                else:
                    g1 = (a+b+c)/3; g2 = (b+c+d)/3; g0 = (a+c+(c-[s, 0]))/3; seg(g1, g2); seg(g1, g0); seg(g1, g1-[0, 2*(hh/3)*1.0])
    return running_stitch(P, color, w, h, ppcm, stitch_mm, gap_mm, thread_mm, 1, 'cotton', .6, True, mask, seed)

# ===================================================================== cloth, felt, edges, patches
def _weave_tubes(W, H, p, mm, kind, cw, cf, g, th=0.):
    """interlaced floats. W,H internal px; p yarn pitch px"""
    ni, nj = int(W/p)+3, int(H/p)+3; I, J = np.meshgrid(np.arange(-1, ni), np.arange(-1, nj)); I = I.ravel(); J = J.ravel(); tb = _Tubes()
    if kind == 'plain': up, un, sh = 1, 1, lambda i: i
    elif kind == 'herringbone': up, un, sh = 2, 2, lambda i: np.where((i//12) % 2 == 0, i % 12, 11-(i % 12))
    elif kind == 'denim': up, un, sh = 3, 1, lambda i: i
    else: up, un, sh = 2, 1, lambda i: i
    n = up+un; k = np.linspace(0, 1, 7)
    a = (J+sh(I)) % n == 0; i, j = I[a], J[a]; m = len(i)                        # warp float covering `up` picks from j
    jx = g.normal(size=(m, 1))*.06*p; y0 = (j-.35)*p; y1 = (j+up+.35)*p
    pts = np.stack([np.broadcast_to((i[:, None]+.5)*p+jx, (m, 7)), y0[:, None]+(y1-y0)[:, None]*k, np.broadcast_to((.55*np.sin(np.pi*k)**.6-.25)*p, (m, 7))+g.normal(size=(m, 1))*.05*p], -1)
    rg = 1+.10*(g.random(ni+4)[i+1]-.5)*2; tb.add(pts, (.56*p*rg).astype(np.float32)[:, None]*np.float32(.86+.14*np.sin(np.pi*k)), cw, gain=1+g.normal(size=m)*.05+(rg-1)*.8, seed=11)
    a = (J+sh(I)) % n >= up; b = a & ((J+sh(I-1)) % n < up) if un > 1 and kind != 'herringbone' else a; i, j = I[b], J[b]; m = len(i)
    x0 = (i-.40)*p; x1 = (i+(un if kind != 'herringbone' and un > 1 else 1)+.40)*p
    pts = np.stack([x0[:, None]+(x1-x0)[:, None]*k, np.broadcast_to((j[:, None]+.5)*p+g.normal(size=(m, 1))*.05*p, (m, 7)), np.broadcast_to((.42*np.sin(np.pi*k)**.6-.22)*p, (m, 7))], -1)
    tb.add(pts, np.broadcast_to(np.float32(.54*p*(.86+.14*np.sin(np.pi*k))), (m, 7)), cf, gain=.95+g.normal(size=m)*.05, seed=12); return tb

@_cropped
def twill(mask, color, ppcm, color2=None, yarn_mm=.42, kind='twill', fray_mm=0., thickness_mm=.5, shadow=1., seed=1, _off=None):
    """woven cloth cut to the mask. kind: twill | denim (3/1) | herringbone | plain. color2 = weft. fray_mm > 0 leaves a raw fringed edge"""
    h, w = mask.shape; st = _Stage(w, h, ppcm); mm = st.mm; g = rng(seed); H, W = st.A.shape; M = np.clip((st.up(mask)-.5)*1.6+.5, 0, 1); p = yarn_mm*mm
    cw = _lin(color); cf = _lin(color2) if color2 else cw*.92
    st.base(np.ones((H, W), np.float32), cw*.35); st.draw(_weave_tubes(W, H, p, mm, kind, cw, cf, g), 'cloth')
    lf = noise(max(8, W//8), max(8, H//8), max(2, 6*mm/8), seed, 3); st.RGB *= (.93+.14*cv2.resize(lf, (W, H)))[..., None]
    st.RGB *= M[..., None]; st.A = M.copy(); st.Z = (st.Z+thickness_mm*mm)*M
    if fray_mm > 0:
        sd = _sd(mask); gy, gx = np.gradient(blur(sd, .1*ppcm)); tb = _Tubes(); K = 7; k = np.linspace(0, 1, K)
        c = np.nonzero(np.abs(sd) < .8); sel = g.random(len(c[0])) < min(1., 10/yarn_mm/1.25/ppcm*1.6); y, x = c[0][sel], c[1][sel]; nx, ny = -gx[y, x], -gy[y, x]; l = np.hypot(nx, ny)+1e-6; nx /= l; ny /= l
        hz = (np.abs(nx) > np.abs(ny)) ^ (g.random(len(x)) < .04); dx = np.where(hz, np.sign(nx), 0)*1.; dy = np.where(hz, 0, np.sign(ny))*1.
        L = fray_mm*mm*(.35+.75*g.random(len(x)))*np.where(hz, np.abs(nx), np.abs(ny)); X = (x+.5+g.random(len(x))-.5)*st.ss; Y = (y+.5+g.random(len(x))-.5)*st.ss
        X = np.where(hz, X, (np.floor(X/p)+.5)*p); Y = np.where(hz, (np.floor(Y/p)+.5)*p, Y); cu = np.cumsum(g.normal(size=(len(x), K))*.05+g.normal(size=(len(x), 1))*.035, 1)*k
        s = (k*1.12-.12)[None]*L[:, None]; pts = np.stack([X[:, None]+dx[:, None]*s-dy[:, None]*cu*L[:, None], Y[:, None]+dy[:, None]*s+dx[:, None]*cu*L[:, None], np.broadcast_to(thickness_mm*mm*(1-.7*k), s.shape)+g.random((len(x), 1))*.25*mm], -1)
        tb.add(pts, np.float32(p*.34*(1-.35*k))[None]*np.float32(.7+.5*g.random((len(x), 1))), np.where(hz[:, None], cf, cw), gain=1.05+g.normal(size=len(x))*.08, seed=9); st.draw(tb, 'cloth', fuzz=1.)
        q = g.integers(0, max(1, len(x)), len(x)*2); e = pts[q, -3+g.integers(0, 3, len(q))]; st.hairs(e[:, 0], e[:, 1], e[:, 2], np.minimum(1, cw*1.15), 1.6, .3, seed=5)
    return st.finish(ao=((.10, .40), (.6, .3)), cast=.35, reach=1.6, ground=.6*shadow)

@_cropped
def felt(mask, color, ppcm, thickness_mm=1.4, fuzz=1., shadow=1., seed=1, _off=None):
    """pressed wool felt cut to the mask: matted fibres, soft edge"""
    h, w = mask.shape; st = _Stage(w, h, ppcm); mm = st.mm; g = rng(seed); H, W = st.A.shape; M = np.clip((st.up(mask)-.5)*1.4+.5, 0, 1); c = _lin(color)
    f = max(1, int(round(mm/6))); rel = noise(W//f+1, H//f+1, .9*mm/f, seed, 4); rel = cv2.resize(rel, (W, H), interpolation=cv2.INTER_CUBIC); b = _gblur(rel, .12*mm)
    dx = np.roll(b, 1, 1)-b; dy = np.roll(b, 1, 0)-b; lum = 1+(dx*_L[0]+dy*_L[1])*-1.*mm*.45; big = noise(W//f+1, H//f+1, 7*mm/f, seed+3, 2); lum *= .90+.2*cv2.resize(big, (W, H))
    lum *= .82
    for k in range(3): st.RGB[..., k] = c[k]*lum*M
    st.A = M.copy(); sd = _sd(st.up(mask)) if st.ss > 1 else _sd(mask); e = np.clip(sd/(.7*mm), 0, 1); st.Z = (thickness_mm*mm*(.45+.55*np.sqrt(1-(1-e)**2))+b*.12*mm)*(M > .5)
    area = float(mask.sum())/ppcm**2; ys, xs = np.nonzero(mask > .5); n = int(area*900)
    if n and len(ys):
        q = g.integers(0, len(ys), n); v = g.random((n, 1)); cc = np.clip(c*(.35+1.25*v)+.045*v**3, 0, 1)
        st.hairs((xs[q]+g.random(n))*st.ss, (ys[q]+g.random(n))*st.ss, 1e6, cc, 2.6, .42, 1.6, seed+1, 7)
        ed = np.nonzero(np.abs(_sd(mask)) < 1.2); m = int(len(ed[0])*fuzz*.75*(30/ppcm)); q = g.integers(0, len(ed[0]), m); st.hairs((ed[1][q]+g.random(m))*st.ss, (ed[0][q]+g.random(m))*st.ss, 1e6, np.clip(c*1.05+.01, 0, 1), 1.0, .34, 2.2, seed+2)
    return st.finish(ao=((.5, .25), (1.5, .3)), form=.5, form_mm=.3, cast=.5, reach=2.5, ground=.6*shadow)

def merrow_border(mask, color, ppcm, width_mm=3.6, thread_mm=.62, slant=.28, raise_mm=1.1, sheen=.6, material='rayon', seed=1, shadow=1.):
    """overlocked patch edge: thick thread rolled over the rim of the mask. The roll sits ON the edge (70 % inside)"""
    h, w = mask.shape; st = _Stage(w, h, ppcm); mm = st.mm; tb = _Tubes(); g = rng(seed); K = 13; t = np.linspace(0, 1, K); ro = _lin(color)
    for q, (p, closed) in enumerate(contour_paths(mask, ppcm, width_mm*.20, 1.2)):
        L = _length(p)*10; n = max(6, round(L/(thread_mm*.80))); s = np.arange(n)*L/n; ang = np.pi*t; across = -np.cos(ang)*width_mm/2; lead = (across/width_mm)*slant*width_mm+.12*thread_mm*np.sin(ang*2)
        P, T = _frame(p, (s[:, None]+lead[None])/10, .035, closed); P0, T0 = _frame(p, s/10, .06, closed); N = np.stack([-T0[..., 1], T0[..., 0]], -1)
        area = .5*np.sum(p[:-1, 0]*p[1:, 1]-p[1:, 0]*p[:-1, 1]); ac = across[None]*(1+g.normal(size=(n, 1))*.03)+g.normal(size=(n, 1))*.05
        xy = (P*10+N[:, None]*ac[..., None])*mm; z = (raise_mm*np.sin(ang)**.75+.12)[None]*mm*(1+g.normal(size=(n, 1))*.03)+g.normal(size=(n, 1))*.03*mm
        # the over-lock chain: a second thread lying along the inner foot
        tb.add(np.concatenate([xy, z[..., None]], -1), np.broadcast_to(np.float32(thread_mm*.5*mm*(.88+.12*np.sin(ang))), (n, K)), ro, gain=1+g.normal(size=n)*.045, shift=g.normal(size=n)*.03, seed=seed+q)
        m = max(6, round(L/(thread_mm*2.4))); s2 = np.arange(m)*L/m; k = np.linspace(-.15, 1.15, 7)
        for sg in (1, -1):
            P, T = _frame(p, (s2[:, None]+k[None]*L/m)/10, .06, closed); N = np.stack([-T[..., 1], T[..., 0]], -1)
            xy = (P*10+N*(sg*width_mm*.47+.16*np.sin(np.pi*2*k)[None]*thread_mm)[..., None])*mm; tb.add(np.concatenate([xy, np.broadcast_to((.10+.32*np.sin(np.pi*np.clip(k, 0, 1)))*mm, (m, 7))[..., None]], -1), thread_mm*.40*mm, ro*.92, seed=seed+50+q)
        st_p = (p*10*mm*16).astype(np.int32); lay = np.zeros(st.A.shape, np.uint8); cv2.polylines(lay, [st_p], closed, 255, max(1, int(width_mm*.86*mm)), cv2.LINE_AA, 4); lm = lay.astype(np.float32)/255
        for c in range(3): st.RGB[..., c] = np.maximum(st.RGB[..., c], lm*ro[c]*.3)
        st.A = np.maximum(st.A, lm)
    mt = _MAT[material]; st.draw(tb, material, kw=mt[3]*sheen, kt=mt[5]*(.35+.65*sheen), plyd=.34)
    return st.finish(ao=((.16, .5), (.6, .35), (1.6, .2)), cast=.5, reach=2.2, ground=.55*shadow)

def _contact(mask, ppcm, lift_mm, opacity):
    mm = ppcm/10; a = np.zeros_like(mask)
    for d, sg, o in ((.35, .35, .55), (1., 1.1, .4), (2.2, 3., .28)):
        M = np.float32([[1, 0, d*lift_mm*mm*.55], [0, 1, d*lift_mm*mm*.7]]); s = blur(cv2.warpAffine(mask, M, mask.shape[::-1]), sg*lift_mm*mm); a = 1-(1-a)*(1-s*o)
    return np.clip(a*opacity, 0, 1)
def patch(mask, ppcm, base='twill', base_color='#1a2238', art=(), border='#e8c36a', border_mm=3.6, lift_mm=1.2, shadow=.75, base_kw=None, border_kw=None):
    """assemble a sewn patch: cloth or felt base cut to mask + stitched RGBA layers (same canvas size) + merrow edge + soft contact shadow.
    base may also be a ready RGBA image."""
    b = base if isinstance(base, np.ndarray) else (felt if base == 'felt' else twill)(mask, base_color, ppcm, shadow=0., **(base_kw or {}))
    top = b.copy()
    for a in ([art] if isinstance(art, np.ndarray) else art): over(top, a)
    if border: over(top, merrow_border(mask, border, ppcm, width_mm=border_mm, shadow=.8, **(border_kw or {})))
    out = blank(mask.shape[1], mask.shape[0]); out[..., 3] = _contact((top[..., 3] > .6).astype(np.float32), ppcm, lift_mm, shadow); return over(out, top)
def tackle_twill(mask, color, edge, ppcm, width_mm=2.8, pitch_mm=.42, kind='twill', yarn_mm=.32, thread_mm=.42, shadow=.7):
    """jersey lettering: twill cut to the mask, edge sewn with zigzag (pitch 1.1) or dense satin (pitch .42)"""
    z = zigzag(contour_paths(mask, ppcm, width_mm*.30, .8), edge, mask.shape[1], mask.shape[0], ppcm, width_mm, pitch_mm, thread_mm)
    return patch(mask, ppcm, kind if kind == 'felt' else twill(mask, color, ppcm, kind=kind, yarn_mm=yarn_mm, shadow=0.), color, [z], None, lift_mm=.7, shadow=shadow)

@_cropped
def chenille(mask, color, ppcm, yarn_mm=1.05, loop_mm=1.7, pile_mm=2.6, edge_row=True, fuzz=1., shadow=1., seed=1, _off=None):
    """varsity chenille: a dense pile of curled yarn loops, pillowed, with one chain row round the edge"""
    h, w = mask.shape; st = _Stage(w, h, ppcm); mm = st.mm; g = rng(seed); sd = _sd(mask)*st.ss/mm; tb = _Tubes()          # sd in mm
    p = yarn_mm*.98; W, H = w*st.ss/mm, h*st.ss/mm; ni, nj = int(W/p)+3, int(H/(p*.87))+3; I, J = np.meshgrid(np.arange(-1, ni), np.arange(-1, nj)); ph = g.random(2)
    X = ((I+.5*(J % 2)+ph[0])*p+g.normal(size=I.shape)*.20*p).ravel(); Y = ((J+ph[1])*p*.87+g.normal(size=I.shape)*.20*p).ravel()
    def sv(x, y): return cv2.remap(sd, (x*mm/st.ss-.5).astype(np.float32).reshape(1, -1), (y*mm/st.ss-.5).astype(np.float32).reshape(1, -1), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=-9)[0]
    def many(x, y):
        o = [sv(x[i:i+30000], y[i:i+30000]) for i in range(0, len(x), 30000)]; return np.concatenate(o)
    d = many(X, Y); inn = yarn_mm*(1.35 if edge_row else .55); k = d > inn; X, Y, d = X[k], Y[k], d[k]; pill = lambda q: pile_mm*np.sqrt(1-(1-np.clip(q/(pile_mm*1.5), 0, 1))**2)
    n = len(X); K = 9; t = np.linspace(0, 1, K); c = _lin(color) if not isinstance(color, np.ndarray) else None
    co = lambda x, y: np.broadcast_to(c, (len(x), 3)) if c is not None else _samplecol(color, x/W, y/H, w, h)
    if n:
        a0 = g.random(n)*2*np.pi; span = np.radians(150+110*g.random(n))*np.where(g.random(n) < .5, 1, -1); R = loop_mm*.5*(.65+.5*g.random(n)); a = a0[:, None]+span[:, None]*(t-.5)
        x = X[:, None]+R[:, None]*(np.cos(a)-.55*np.cos(a0)[:, None]); y = Y[:, None]+R[:, None]*(np.sin(a)-.55*np.sin(a0)[:, None])
        z = pill(d)[:, None]*.8+(np.sin(np.pi*t)**.7*(.9+.5*g.random((n, 1)))-.35)*yarn_mm*1.0+g.normal(size=(n, 1))*.16*yarn_mm
        pts = np.stack([x*mm, y*mm, z*mm], -1); tb.add(pts, yarn_mm*.5*mm*np.float32(.80+.20*np.sin(np.pi*t))[None]*np.float32(1+g.normal(size=(n, 1))*.07), co(X, Y), gain=1+g.normal(size=n)*.07, seed=seed+3)
    ex = []
    if edge_row:
        for q, (pa, cl) in enumerate(contour_paths(mask, ppcm, yarn_mm*.55, .8)):
            L = _length(pa)*10; m = max(5, round(L/(yarn_mm*1.25))); s = np.arange(m)*L/m; kk = np.linspace(-.30, 1.30, K); P, T = _frame(pa, (s[:, None]+kk*L/m)/10, .06, cl); N = np.stack([-T[..., 1], T[..., 0]], -1)
            ac = (.42*yarn_mm*np.sin(np.pi*(kk-.5))+0)[None]; xy = P*10+N*ac[..., None]; z = yarn_mm*(.15+.75*np.sin(np.pi*np.clip((kk+.3)/1.6, 0, 1))**.7)[None]+g.normal(size=(m, 1))*.05
            pts = np.concatenate([xy*mm, np.broadcast_to(z, (m, K))[..., None]*mm], -1); tb.add(pts, yarn_mm*.47*mm, co(xy[:, 4, 0], xy[:, 4, 1]), gain=1+g.normal(size=m)*.06, seed=seed+20+q); ex.append(pts)
    M = np.clip((st.up(mask)-.5)*2, 0, 1); cb = c if c is not None else np.float32(color[..., :3][mask > .5].mean(0))**_G; st.base(M, cb*.34)
    st.draw(tb, 'wool', ply=2, pitch=2.6, plyd=.26, fib=.42, amb=.46)
    if fuzz > 0 and tb.b:
        al = np.concatenate([b[0].reshape(-1, 3) for b in tb.b]); cl = np.concatenate([np.repeat(b[2], b[0].shape[1], 0) for b in tb.b]); m = int(len(al)*1.3*fuzz); q = g.integers(0, len(al), m); o = g.normal(size=(m, 2))*yarn_mm*.3*mm
        st.hairs(al[q, 0]+o[:, 0], al[q, 1]+o[:, 1], al[q, 2]+yarn_mm*.5*mm, np.minimum(1, cl[q]*1.12+.01), 1.1, .34, 2.4, seed+4)
    return st.finish(ao=((.22, .40), (.8, .45), (2.4, .35)), form=.5, form_mm=.9, cast=.42, reach=3.5, ground=.6*shadow)

# ===================================================================== counted work
def _gridcol(grid, palette):
    """-> (rows, cols, linear colours) of filled cells"""
    G = np.asarray(grid)
    if G.ndim == 2:
        J, I = np.nonzero(G >= 0); return G.shape, J, I, np.stack([_lin(c) for c in palette])[G[J, I].astype(int)]
    G = G.astype(np.float32); ok = G[..., 3] > .5 if G.shape[2] == 4 else np.ones(G.shape[:2], bool); J, I = np.nonzero(ok); c = G[J, I, :3]
    if palette is not None: P = np.stack([hex2rgb(q) for q in palette]); c = P[np.argmin(((c[:, None]-P[None])**2).sum(-1), 1)] if len(c)*len(P) < 4e7 else c
    return G.shape[:2], J, I, _lin(c)

def cross_stitch(grid, palette=None, cell_mm=2., ppcm=40, stitch='cross', canvas='#e9dfc6', fill=1., material='wool', fuzz=1., seed=1):
    """needlepoint. grid = 2-D index array (-1 empty) + palette, or an RGB(A) pixel image. stitch 'cross' | 'tent'"""
    (gh, gw), J, I, C = _gridcol(grid, palette); w, h = round(gw*cell_mm*ppcm/10), round(gh*cell_mm*ppcm/10); st = _Stage(w, h, ppcm); mm = st.mm; g = rng(seed); q = cell_mm*mm; n = len(I); H, W = st.A.shape
    if canvas:
        cc = _lin(canvas); tb = _Tubes(); K = 5; k = np.linspace(0, 1, K); u = q*.5
        for ax in (0, 1):
            a, b = np.meshgrid(np.arange(gw+1 if ax else gh+1), np.arange(-1, (gh if ax else gw)+1)); a = a.ravel(); b = b.ravel(); up = ((a+b+ax) % 2)*2-1
            for o in (0,):
                s = (b[:, None]+k-.0)*q; f = np.broadcast_to((a[:, None]+.0)*q, s.shape); z = up[:, None]*np.sin(np.pi*k)*.10*q-.12*q
                # canvas threads run between the holes: hole centres are the cell corners offset by half a thread
                f = f+q*.5; pts = np.stack([f, s, z] if ax else [s, f, z], -1); tb.add(pts, q*.25, cc, seed=ax+3, gain=1+g.normal(size=len(a))*.04)
        st.draw(tb, 'cloth')
        # stitched cells: gaps between strands read as shaded yarn, not as bare canvas
        lay = np.zeros((gh, gw, 4), np.float32); lay[J, I, :3] = C*.30; lay[J, I, 3] = 1; f = cv2.resize(lay[..., 3], (W, H), interpolation=cv2.INTER_NEAREST)*.86; fc = cv2.resize(lay[..., :3], (W, H), interpolation=cv2.INTER_NEAREST)
        st.RGB = st.RGB*(1-f[..., None])+fc*f[..., None]; st.A = np.maximum(st.A, f)
    K = 11; t = np.linspace(0, 1, K); tt = t*.5+.5*(.5-.5*np.cos(np.pi*t)); tb = _Tubes(); th = q*(.262 if stitch == 'cross' else .345)*fill
    legs = [((0, 0), (1, 1), 0.), ((0, 1), (1, 0), 1.)] if stitch == 'cross' else [((0, 1), (1, 0), .3)]
    for L, (a, b, lv) in enumerate(legs):
        e = .035 if stitch == 'cross' else .03; j = g.normal(size=(n, 4))*.035; x0 = I+a[0]*(1-2*e)+e+j[:, 0]; y0 = J+a[1]*(1-2*e)+e+j[:, 1]; x1 = I+b[0]*(1-2*e)+e+j[:, 2]; y1 = J+b[1]*(1-2*e)+e+j[:, 3]
        x = x0[:, None]+(x1-x0)[:, None]*tt; y = y0[:, None]+(y1-y0)[:, None]*tt; bow = g.normal(size=(n, 1))*.02*np.sin(np.pi*tt); x = x+bow; y = y+bow
        z = np.sin(np.pi*tt)**.6*(.22+.03*lv)-.13+lv*.22*np.exp(-((tt-.5)/.17)**2)+g.normal(size=(n, 1))*.015
        r = th*np.float32((.84+.16*np.sin(np.pi*tt)**.6) if stitch == 'cross' else (.62+.38*np.sin(np.pi*tt)**.6))*np.float32(1+g.normal(size=(n, 1))*.05); tb.add(np.stack([x*q, y*q, z*q], -1), r, C, gain=1+g.normal(size=n)*.05, seed=seed+L*5)
    st.draw(tb, material, flat=.75, pitch=3.4)
    if fuzz > 0 and material == 'wool' and n:
        a = np.concatenate([b[0].reshape(-1, 3) for b in tb.b]); c = np.concatenate([np.repeat(b[2], K, 0) for b in tb.b]); m = int(n*5*fuzz); k = g.integers(0, len(a), m); o = g.normal(size=(m, 2))*th*.45
        st.hairs(a[k, 0]+o[:, 0], a[k, 1]+o[:, 1], a[k, 2]+th, np.minimum(1, c[k]*1.15+.012), cell_mm*.45, .22, 1.8, seed+7)
    return st.finish(ao=((.10*cell_mm, .55), (.35*cell_mm, .45)), cast=.5, reach=cell_mm*.7, ground=.5)

# ===================================================================== knit
_VT = np.linspace(0, 1, 10)
def _vleg(sg):
    """one leg of a knit V in stitch units: across, along (up +), height"""
    t = _VT; b = sg*(.085+.205*smoothstep(0, .8, t)-.03*smoothstep(.75, 1, t)); a = -.62+1.42*t; c = .30*np.sin(np.pi*np.clip(.10+.86*t, 0, 1))**.8-.16-.10*t; return b, a, c
def _knit_yarn(st, tb, w_mm, fuzz, seed, material='wool', **k):
    mm = st.mm; st.draw(tb, material, **k)
    if fuzz > 0 and tb.b:
        g = rng(seed+77); a = np.concatenate([b[0].reshape(-1, 3) for b in tb.b]); c = np.concatenate([np.repeat(b[2], b[0].shape[1], 0) for b in tb.b]); r = float(tb.b[0][1].max())
        ar = st.A.size/mm**2; m = int(min(len(a)*3, fuzz*ar*1.6)); q = g.integers(0, len(a), m); o = g.normal(size=(m, 2))*r*.6
        st.hairs(a[q, 0]+o[:, 0], a[q, 1]+o[:, 1], a[q, 2]+r, np.minimum(1, c[q]*1.12+.012), min(2.4, .35*w_mm+.4), .20, 1.9, seed+8)

def intarsia(grid, palette=None, stitch_w_mm=4., stitch_h_mm=3.2, ppcm=40, fuzz=1., yarn=1., material='wool', seed=1):
    """stockinette: one V per grid cell. grid = index array (-1 empty) + palette, or RGB(A) pixel image"""
    (gh, gw), J, I, C = _gridcol(grid, palette); w, h = round(gw*stitch_w_mm*ppcm/10), round(gh*stitch_h_mm*ppcm/10); st = _Stage(w, h, ppcm); mm = st.mm; g = rng(seed); n = len(I); sw, sh = stitch_w_mm*mm, stitch_h_mm*mm; tb = _Tubes(); H, W = st.A.shape
    m = np.zeros((gh, gw), np.float32); m[J, I] = 1; dk = np.zeros((gh, gw, 3), np.float32); dk[J, I] = C*.14
    if m.min() > 0:
        for k in range(3): st.RGB[..., k] = cv2.resize(dk[..., k], (W, H), interpolation=cv2.INTER_NEAREST)
        st.A[:] = 1; st.Z[:] = -.7*sw
    tens = noise(gw+2, gh+2, 7, seed+2, 2)[J, I]-.5; jx = g.normal(size=n)*.018; jy = g.normal(size=n)*.02
    for sg in (-1, 1):
        b, a, c = _vleg(sg); x = (I[:, None]+.5+b*(1+tens[:, None]*.12)+jx[:, None])*sw; y = (J[:, None]+.5-a*1.0+jy[:, None])*sh; z = np.broadcast_to(c*sw, x.shape)+g.normal(size=(n, 1))*.012*sw
        r = sw*.232*yarn*np.float32(.80+.20*np.sin(np.pi*np.clip(_VT*1.1, 0, 1))**.7)*np.float32(1+tens[:, None]*.14+g.normal(size=(n, 1))*.03); tb.add(np.stack([x, y, z], -1), r, C, gain=1+g.normal(size=n)*.04, seed=seed+sg+3)
    _knit_yarn(st, tb, stitch_w_mm, fuzz, seed, material)
    return st.finish(ao=((.07*stitch_w_mm, .5), (.22*stitch_w_mm, .5), (.6*stitch_w_mm, .2)), cast=.5, reach=.5*stitch_w_mm, ground=.4)

class _Knit:
    """places knit stitches along arbitrary 3-D wales. all mm, y down"""
    def __init__(s, st, sw, sh, col, seed): s.st, s.sw, s.sh, s.c, s.g, s.tb, s.k = st, sw, sh, col, rng(seed), _Tubes(), 0
    def _add(s, x, y, z, r, gain=1.):
        n = len(x); m = s.st.mm; s.k += 1; k = (y.max(1) > -3*s.sw) & (y.min(1) < s.st.h*s.st.ss/m+3*s.sw)
        if k.any(): s.tb.add(np.stack([x, y, z], -1)[k]*m, (np.broadcast_to(r, x.shape)*m)[k], s.c, gain=(gain*(1+s.g.normal(size=n)*.035))[k], seed=s.k+100)
    def wale(s, Y, X, Zz, sw=None, sh=None, phase=0., half=None, z0=0.):
        """knit column following x=X(y), z=Z(y) sampled on increasing Y"""
        sw = sw or s.sw; sh = sh or s.sh; d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(X), np.diff(Y)))]); n = int(d[-1]/sh); a = (np.arange(n)+.5+phase)*sh
        for sg in (-1, 1):
            b, al, c = _vleg(sg); sa = np.clip(a[:, None]-al*sh, 0, d[-1]); x = np.interp(sa, d, X); y = np.interp(sa, d, Y); z = np.interp(sa, d, Zz); e = .8*sh
            tx = np.interp(sa+e, d, X)-np.interp(sa-e, d, X); ty = np.interp(sa+e, d, Y)-np.interp(sa-e, d, Y); l = np.hypot(tx, ty)+1e-6; nx, ny = ty/l, -tx/l
            j = s.g.normal(size=(n, 1))*.02*sw; s._add(x+nx*b*sw+j, y+ny*b*sw+j*.5, z+c*sw+z0+s.g.normal(size=(n, 1))*.012*sw, sw*.236*np.float32(.80+.20*np.sin(np.pi*np.clip(_VT*1.1, 0, 1))**.7))
    def purl(s, x0, nx, z=0., rows=None, seed=False):
        """reverse stockinette (or seed stitch) ground of nx wales from x0"""
        Hm = s.st.h*s.st.ss/s.st.mm; nr = int(Hm/s.sh)+3; I, J = np.meshgrid(np.arange(nx), np.arange(-1, nr)); I = I.ravel(); J = J.ravel(); t = np.linspace(0, 1, 9); sw, sh = s.sw, s.sh; g = s.g
        if seed:
            par = int(math.floor(x0/sw+.5)); k = (I+J+par) % 2 == 0; i, j = I[k], J[k]; n = len(i); cx = x0+(i+.5)*sw; cy = (j+.5)*sh; u = (t-.5)*2
            s._add(cx[:, None]+u*.66*sw, cy[:, None]+(-.30+.62*u**2)*sh+g.normal(size=(n, 1))*.03*sh, z+np.broadcast_to((.62*np.cos(u*np.pi/2)**.7-.30)*sw, (n, 9)), sw*.285*np.float32(.84+.16*np.cos(u*np.pi/2)), 1.03)
            i, j = I[~k], J[~k]; n = len(i); cx = x0+(i+.5)*sw; cy = (j+.5)*sh
            for sg in (-1, 1):
                b, a, c = _vleg(sg); s._add(cx[:, None]+b*sw*.95, cy[:, None]-a*sh, z+np.broadcast_to((c-.10)*sw, (n, len(b))), sw*.255, .96)
            return
        n = len(I); cx = x0+(I+.5)*sw; cy = (J+.5)*sh; u = (t-.5)*2; f = np.cos(u*np.pi/2)
        s._add(cx[:, None]+u*.50*sw*(1-.12*np.cos(u*np.pi)), cy[:, None]+(-.42*f+.18)*sh, z+np.broadcast_to((.30*f**.7-.18)*sw, (n, 9)), sw*.225*np.float32(.86+.14*f))
        I2, J2 = np.meshgrid(np.arange(nx+1), np.arange(-1, nr)); I2 = I2.ravel(); J2 = J2.ravel(); m = len(I2); cx = x0+I2*sw; cy = (J2+.5)*sh
        s._add(cx[:, None]+u*.50*sw*(1-.12*np.cos(u*np.pi)), cy[:, None]+(.42*f+.02)*sh, z+np.broadcast_to((.22*f**.7-.20)*sw, (m, 9)), sw*.225*np.float32(.86+.14*f), .97)
    def strand(s, Y, C, Zc, m, width, dome=.35, squeeze=1., **k):
        """cable strand of m wales whose centre follows C(y), height Zc(y)"""
        ww = width/m; dx = np.gradient(C, Y); l = np.sqrt(1+dx**2); nx, ny = 1/l, -dx/l
        for i in range(m):
            b = (i-(m-1)/2)*ww; q = b/(width/2+1e-6); z = Zc+dome*width*math.sqrt(max(0, 1-q*q*1.05))
            x = C+nx*b; y = Y+ny*b; o = np.argsort(y, kind='stable'); y2 = np.maximum.accumulate(y[o]); s.wale(y2, x[o], z[o], sw=ww*1.08, sh=s.sh, phase=(i*.37) % 1, **k)

CHARTS = {'aran': 'seed 5, purl 1, rope 6, purl 2, diamond 15, purl 2, rope 6 R, purl 1, seed 5', 'honey': 'purl 1, rope 4, purl 1, honey 24, purl 1, rope 4 R, purl 1',
          'braid': 'purl 2, braid 9, purl 2, rope 4, purl 2, braid 9, purl 2', 'rope': 'purl 3, rope 8, purl 3', 'classic': 'seed 4, purl 1, rope 4, purl 1, honey 16, purl 1, braid 9, purl 1, honey 16, purl 1, rope 4 R, purl 1, seed 4'}
def cable_knit(w, h, color, ppcm, chart='aran', stitch_mm=5., row_mm=None, relief=1., fuzz=1., margin='seed', material='wool', seed=1):
    """aran panel, w x h px. chart: a name from CHARTS or your own 'seed 5, rope 6 R, purl 2, diamond 15, braid 9, honey 16, knit 3'.
    numbers are stitch counts; the chart is centred and the leftover width is filled with `margin`"""
    st = _Stage(w, h, ppcm); mm = st.mm; W, H = w*st.ss/mm, h*st.ss/mm; sw = stitch_mm; sh = row_mm or sw*.74; c = _lin(color); kn = _Knit(st, sw, sh, c, seed); st.RGB[:] = c*.18; st.A[:] = 1; st.Z[:] = -.9*sw*mm
    items = [q.split() for q in CHARTS.get(chart, chart).replace(';', ',').split(',') if q.strip()]; eff = {'rope': .80, 'braid': .80, 'honey': .86}
    wid = [int(q[1])*eff.get(q[0], 1.)*sw for q in items]; x = W/2-sum(wid)/2; side = max(0, int(math.ceil(x/sw)))
    Y = np.arange(-4*sw, H+4*sw, .5)
    if side: kn.purl(x-side*sw, side, 0., seed=margin == 'seed'); kn.purl(x+sum(wid), side, 0., seed=margin == 'seed')
    for q, wd in zip(items, wid):
        k = q[0]; n = int(q[1]); sg = -1 if 'R' in q[2:] else 1; cx = x+wd/2; mid = H/2; under = lambda: kn.purl(x, max(1, round(wd/sw)), -.25*sw)
        if k == 'purl': kn.purl(x, n)
        elif k == 'seed': kn.purl(x, n, .10*sw, seed=True)
        elif k == 'knit':
            for i in range(n): kn.wale(Y, np.full_like(Y, x+(i+.5)*sw), np.zeros_like(Y)+.25*sw)
        elif k == 'rope':
            m = max(2, n//2); under(); per = n*sh*2.3; sk = wd*.56
            for s in (0, 1):
                th = 2*np.pi*(Y-mid)/per+np.pi*s; C = cx+sg*wd*.235*np.tanh(1.5*np.cos(th))/np.tanh(1.5); kn.strand(Y, C, relief*sw*(.55+.85*np.sin(th)), m, sk, .30)
        elif k == 'braid':
            m = max(2, n//3); under(); per = n*sh*2.5; sk = wd*.42
            for s in range(3):
                th = 2*np.pi*((Y-mid)/per+s/3); kn.strand(Y, cx+wd*.31*np.sin(th)*(1.12-.12*np.sin(th)**2), relief*sw*(.60-.80*np.sin(2*th)*sg), m, sk, .30)
        elif k == 'honey':
            cols = max(1, round(n/8)); m = 2; cw = wd/cols; kn.purl(x, round(wd/sw), -.35*sw); per = 8*sh*1.55; tri = lambda v: np.tanh(2.1*np.cos(2*np.pi*v))/np.tanh(2.1)
            for i in range(cols):
                for e in (0, 1):
                    # each strand swings from the centre of its cell column to the column's border
                    a = x+(i+.5)*cw+(e*2-1)*cw*.26; C = a+(e*2-1)*cw*.155*tri((Y-mid)/per+.5*0); kn.strand(Y, C, relief*sw*(.42+.22*tri((Y-mid)/per+.25*(1 if e else -1))), m, cw*.29, .42)
                kn.wale(Y, np.full_like(Y, x+(i+.5)*cw), np.full_like(Y, -.10*sw), sw=sw*.9)
        elif k == 'diamond':
            per = n*sh*2.1; ph = 2*np.pi*(Y-mid)/per; tri = 2/np.pi*np.arcsin(np.sin(ph+np.pi/2)*.94); A = wd/2-sw*1.15; kn.purl(x, n, -.10*sw)
            # seed stitch heart inside each diamond
            g2 = _Knit(st, sw, sh, c, seed+5); g2.purl(x, n, .12*sw, seed=True); amp = lambda y: np.interp(y, Y, np.abs(tri)*A)
            for b in g2.tb.b:
                p = b[0]/mm; ok = (np.abs(p[..., 0].mean(1)-cx) < amp(p[..., 1].mean(1))-sw*.4); r = b[1]
                if ok.any(): kn.tb.b.append(tuple(v[ok] for v in b))
            for s in (1, -1): kn.strand(Y, cx+s*A*tri, relief*sw*(.50+.62*s*np.sin(ph)*np.exp(-(tri/.30)**2)), 2, sw*1.9, .34)
        else: raise ValueError(f'unknown chart item {k}')
        x += wd
    _knit_yarn(st, kn.tb, sw, fuzz, seed, material)
    return st.finish(ao=((.07*sw, .5), (.25*sw, .55), (.9*sw, .75)), cast=.60, reach=1.9*sw, ground=0, soft=1.4, form=.55, form_mm=.30*sw)

def rib(w, h, color, ppcm, knit=2, purl=2, stitch_mm=2.6, relief=1., fuzz=.7, material='wool', seed=1, stripes=None):
    """rib knit for cuffs, collars, hems. stripes = [(y0_cm, y1_cm, hex), ...] knits colour bands across it"""
    st = _Stage(w, h, ppcm); mm = st.mm; W, H = w*st.ss/mm, h*st.ss/mm; sw = stitch_mm; sh = sw*.80; c = _lin(color); kn = _Knit(st, sw, sh, c, seed); st.RGB[:] = c*.15; st.A[:] = 1; st.Z[:] = -.9*sw*mm; Y = np.arange(-3*sw, H+3*sw, .5*sw/3)
    pk, pp_ = knit*sw*.98, purl*sw*.78; per = pk+pp_; n = int(W/per)+2; x0 = W/2-(n//2)*per-pk/2
    for i in range(n+1):
        x = x0+i*per
        for k in range(knit):
            q = (k+.5)/knit*2-1; kn.wale(Y, np.full_like(Y, x+(k+.5)*sw*.98)+.04*sw*np.sin(Y/9+i), np.full_like(Y, relief*sw*(.35+.40*math.sqrt(max(0, 1-q*q)))), sw=sw*1.04, phase=(i*.0+k*.02))
        t = kn.sw; kn.sw = pp_/purl; kn.purl(x+pk, purl, -.22*t); kn.sw = t
    if stripes:
        for j, b in enumerate(kn.tb.b):
            y = b[0][..., 1].mean(1)/mm; C = np.array(b[2])
            for a, e, hx in stripes: ks = np.round(np.array([a, e])*10/sh)*sh; C[(y >= ks[0]) & (y < ks[1])] = _lin(hx)
            kn.tb.b[j] = b[:2]+(C,)+b[3:]
    _knit_yarn(st, kn.tb, sw, fuzz, seed, material)
    return st.finish(ao=((.07*sw, .5), (.25*sw, .55), (.8*sw, .6)), cast=.55, reach=1.5*sw, ground=0, soft=1.3, form=.45, form_mm=.30*sw)
