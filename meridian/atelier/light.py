"""light: the gaffer. Everything that glows, built for print on cloth.

All light is computed in LINEAR HDR (E), exposed like film (1-exp(-E)) and only then turned into straight-alpha
colour by `emit`, so a halo fades to true transparency and hot cores roll to white on their own.
fabric='dark' prints light. fabric='light' prints the same object in daylight: glow becomes tinted shadow.
Coordinates and sizes are cm (tube, pitch in mm), origin TOP-LEFT of the canvas; canvas = w_cm x h_cm at ppcm.
"""
import math, re
import numpy as np, cv2, numba as nb
from .core import *
from .core import _fontfiles

# ------------------------------------------------------------------ light plumbing
def lin(c):
    """sRGB colour or array to linear light"""
    return (hex2rgb(c) if isinstance(c, str) else np.asarray(c, np.float32))**2.2
def _px(w_cm, h_cm, ppcm): return int(round(w_cm*ppcm)), int(round(h_cm*ppcm))
def soft(a, sigma):
    """Gaussian blur of any size in constant time (works on a reduced copy when sigma is large). Black outside."""
    if sigma <= .3: return a
    f = int(sigma/4)
    if f < 2: return cv2.GaussianBlur(a, (0, 0), float(sigma), borderType=cv2.BORDER_CONSTANT)
    H, W = a.shape[:2]; w, h = max(2, -(-W//f)), max(2, -(-H//f))
    s = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    s = cv2.GaussianBlur(s, (0, 0), float(sigma/f), borderType=cv2.BORDER_CONSTANT)
    return np.maximum(cv2.resize(s, (W, H), interpolation=cv2.INTER_CUBIC), 0)
def _vignette(E, m, toe=.03):
    """force light to reach zero before the canvas edge (m = margin px) and give the long tail a photographic toe"""
    if toe: E *= (E.max(-1, keepdims=True) if E.ndim == 3 else E)/((E.max(-1, keepdims=True) if E.ndim == 3 else E)+toe)
    H, W = E.shape[:2]; m = max(2., float(min(m, W/2, H/2)))
    fx = smoothstep(0, m, np.minimum(np.arange(W)+.5, W-.5-np.arange(W))).astype(np.float32)
    fy = smoothstep(0, m, np.minimum(np.arange(H)+.5, H-.5-np.arange(H))).astype(np.float32)
    E *= (fx[None, :, None] if E.ndim == 3 else fx[None]); E *= (fy[:, None, None] if E.ndim == 3 else fy[:, None]); return E

@nb.njit(parallel=True, fastmath=True, cache=True)
def _emit(E, bg, dith, out):
    H, W = E.shape[:2]; bl = bg**2.2
    for y in nb.prange(H):
        for x in range(W):
            t0 = t1 = t2 = 0.; a = 0.
            t = (0., 0., 0.)
            v0 = (1-math.exp(-E[y, x, 0])); v1 = (1-math.exp(-E[y, x, 1])); v2 = (1-math.exp(-E[y, x, 2]))
            # light adds to what the cloth already reflects
            t0 = (bl[0]+(1-bl[0])*v0)**.4545; t1 = (bl[1]+(1-bl[1])*v1)**.4545; t2 = (bl[2]+(1-bl[2])*v2)**.4545
            a = max((t0-bg[0])/(1-bg[0]), (t1-bg[1])/(1-bg[1]), (t2-bg[2])/(1-bg[2]))
            if a < .0035:
                out[y, x, 0] = out[y, x, 1] = out[y, x, 2] = out[y, x, 3] = 0; continue
            out[y, x, 0] = min(1., max(0., (t0-bg[0]*(1-a))/a)); out[y, x, 1] = min(1., max(0., (t1-bg[1]*(1-a))/a)); out[y, x, 2] = min(1., max(0., (t2-bg[2]*(1-a))/a))
            # 1-bit-ish dither on alpha so long fades never band in an 8-bit file
            h = (x*73856093) ^ (y*19349663); h = (h ^ (h >> 13))*1274126177; h = (h ^ (h >> 16)) & 0xffff
            a = a+(h/65535.-.5)*dith*min(1., a*60)
            out[y, x, 3] = min(1., max(0., a))
def emit(E, cloth='#000000', exposure=1.0, dither=1/255.):
    """HDR linear light (HxWx3) to a straight-alpha image. `cloth` = garment colour it will sit on: exact light addition for that colour (black is a safe universal default)."""
    E = np.asarray(E, np.float32)
    if exposure != 1: E = E*exposure
    out = np.empty(E.shape[:2]+(4,), np.float32)
    _emit(E, np.minimum(hex2rgb(cloth).astype(np.float32), .97), dither, out); return out
def tint_shadow(E, color, deep=None, strength=.85):
    """the light-fabric twin of emit(): the same energy printed as translucent dye instead of light. color = dye tint, deep = colour where it is densest."""
    L = E if E.ndim == 2 else E.max(-1); c = hex2rgb(color); lum = float(c@np.float32([.3, .59, .11]))
    c = np.clip(c*min(1., .62/max(lum, .05)), 0, 1)
    d = hex2rgb(deep) if deep is not None else c*.42
    t = (1-np.exp(-L*1.1))**.8; out = np.empty(L.shape+(4,), np.float32)
    k = smoothstep(.35, 1., t)[..., None]; out[..., :3] = c*(1-k)+d*k; a = t*strength; a[a < .004] = 0
    out[..., 3] = a; return out
def _body_over(base, rgb_lin, a):
    """opaque material (linear rgb, already exposed) with coverage a over a straight-alpha image, in place"""
    m = a > 0; s = np.empty((int(m.sum()), 4), np.float32); s[:, :3] = np.clip(rgb_lin[m], 0, 1)**.4545; s[:, 3] = a[m]
    d = base[m]; oa = s[:, 3]+d[:, 3]*(1-s[:, 3])
    d[:, :3] = (s[:, :3]*s[:, 3:4]+d[:, :3]*(d[:, 3]*(1-s[:, 3]))[:, None])/np.maximum(oa, 1e-6)[:, None]; d[:, 3] = oa; base[m] = d; return base
def noise(w, h, scale, seed=0, octaves=4, gain=.5):
    """core.noise with a lattice that does not change when the pixel size does, so preview and print get the same blotches"""
    r = np.random.default_rng(seed); w, h = int(w), int(h); out = np.zeros((h, w), np.float32); amp = 1.; tot = 0.; s = float(scale); p2 = lambda v: 2**int(math.ceil(math.log2(v)))
    for _ in range(octaves):
        g = np.random.default_rng(r.integers(1 << 30)).random((p2(h/s+4), p2(w/s+4)), dtype=np.float32)
        X = np.broadcast_to(((np.arange(w)+.5)/s+1).astype(np.float32), (h, w)); Y = np.broadcast_to(((np.arange(h)+.5)/s+1).astype(np.float32)[:, None], (h, w))
        out += amp*cv2.remap(g, np.ascontiguousarray(X), np.ascontiguousarray(Y), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT); tot += amp; amp *= gain; s = max(1., s/2)
    return np.clip((out/tot-.5)*1.25+.5, 0, 1)

# ------------------------------------------------------------------ paths
def _resample(p, step):
    p = np.asarray(p, np.float64); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
    k = np.r_[True, np.diff(s) > 1e-9]; p, s = p[k], s[k]; n = max(2, int(math.ceil(s[-1]/step))+1); t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, p[:, i]) for i in range(p.shape[1])], 1)
def _smooth_poly(p, sig):
    from scipy.ndimage import gaussian_filter1d
    if sig <= 0 or len(p) < 5: return p
    if np.hypot(*(p[0]-p[-1])) < 1e-6: q = gaussian_filter1d(p[:-1], sig, axis=0, mode='wrap'); return np.r_[q, q[:1]]
    # odd reflection keeps the end points where they are
    n = min(len(p)-1, int(4*sig)+1); a = 2*p[0]-p[n:0:-1]; b = 2*p[-1]-p[-2:-n-2:-1]
    return gaussian_filter1d(np.r_[a, p, b], sig, axis=0)[n:n+len(p)]
def strokes(d, scale=1.0, dx=0., dy=0., step=.03):
    """SVG path data (M L H V C S Q A Z, absolute or relative) to a list of polylines in cm"""
    tok = re.findall(r'[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?', d); i = 0; out = []; cur = []; p = np.zeros(2); st = p; cmd = ''; lc = None
    def num(n):
        nonlocal i; v = [float(t) for t in tok[i:i+n]]; i += n; return v
    while i < len(tok):
        if tok[i].isalpha(): cmd = tok[i]; i += 1
        r = cmd.islower(); C = cmd.upper(); o = p if r else np.zeros(2)
        if C == 'M':
            if len(cur) > 1: out.append(np.array(cur))
            p = o+num(2); st = p; cur = [p]; cmd = 'l' if r else 'L'
        elif C == 'Z': cur.append(st); p = st; out.append(np.array(cur)); cur = [p]
        elif C == 'L': p = o+num(2); cur.append(p)
        elif C == 'H': p = np.array([num(1)[0]+(p[0] if r else 0), p[1]]); cur.append(p)
        elif C == 'V': p = np.array([p[0], num(1)[0]+(p[1] if r else 0)]); cur.append(p)
        elif C in 'CSQT':
            if C == 'C': a, b, e = [o+num(2) for _ in range(3)]
            elif C == 'S': a = 2*p-lc if lc is not None else p; b, e = o+num(2), o+num(2)
            elif C == 'Q': q, e = o+num(2), o+num(2); a, b = p+(q-p)*2/3, e+(q-e)*2/3
            else: q = 2*p-lc if lc is not None else p; e = o+num(2); a, b = p+(q-p)*2/3, e+(q-e)*2/3
            t = np.linspace(0, 1, 40)[1:, None]; cur += list((1-t)**3*p+3*(1-t)**2*t*a+3*(1-t)*t*t*b+t**3*e); lc = b if C in 'CS' else q; p = e; continue
        elif C == 'A':
            rx, ry, ph, fa, fs, x, y = num(7); e = o+[x, y]; ph = math.radians(ph); c, s = math.cos(ph), math.sin(ph); R = np.array([[c, s], [-s, c]])
            q = R@((p-e)/2); l = (q[0]/rx)**2+(q[1]/ry)**2
            if l > 1: rx *= l**.5; ry *= l**.5
            k = max(0, (rx*ry)**2-(rx*q[1])**2-(ry*q[0])**2)/max(1e-12, (rx*q[1])**2+(ry*q[0])**2); k = (1 if fa != fs else -1)*k**.5
            cc = k*np.array([rx*q[1]/ry, -ry*q[0]/rx]); a0 = math.atan2((q[1]-cc[1])/ry, (q[0]-cc[0])/rx); a1 = math.atan2((-q[1]-cc[1])/ry, (-q[0]-cc[0])/rx)
            da = a1-a0; da += 2*math.pi*(fs and da < 0)-2*math.pi*((not fs) and da > 0); t = np.linspace(0, 1, 60)[1:]
            pts = np.stack([rx*np.cos(a0+da*t), ry*np.sin(a0+da*t)])+cc[:, None]; cur += list((R.T@pts).T+(p+e)/2); p = e
        lc = None
    if len(cur) > 1: out.append(np.array(cur))
    return [_resample(np.array(q)*scale+[dx, dy], step) for q in out]

# single-stroke sign-writer's capitals, bent the way a tube bender would: unit height 0(top)..1(base)
_G = {
'A': (.74, 'M0 1L.33 .06Q.37 -.03 .41 .06L.74 1M.13 .66H.61'), 'B': (.62, 'M0 1V0H.34A.24 .24 0 0 1 .34 .48H.05M.34 .48A.26 .26 0 0 1 .34 1H0'),
'C': (.76, 'M.74 .2A.42 .5 0 1 0 .74 .8'), 'D': (.7, 'M.02 0H.24A.46 .5 0 0 1 .24 1H0V.06'), 'E': (.54, 'M.54 0H.08Q0 0 0 .08V.92Q0 1 .08 1H.54M.06 .48H.46'),
'F': (.54, 'M.54 0H.08Q0 0 0 .08V1M.06 .48H.46'), 'G': (.8, 'M.75 .19A.42 .5 0 1 0 .8 .56H.5'), 'H': (.66, 'M0 0V1M.66 0V1M.06 .48H.6'), 'I': (.0, 'M0 0V1'),
'J': (.46, 'M.46 0V.77A.23 .23 0 0 1 0 .77V.7'), 'K': (.62, 'M0 0V1M.6 0L.07 .54M.22 .4L.62 1'), 'L': (.5, 'M0 0V.92Q0 1 .08 1H.5'),
'M': (.84, 'M0 1V.05Q.01 -.04 .06 .04L.42 .7L.78 .04Q.83 -.04 .84 .05V1'), 'N': (.68, 'M0 1V.06Q.01 -.05 .07 .04L.61 .96Q.67 1.05 .68 .94V0'), 'O': (.86, 'M.43 0A.43 .5 0 1 1 .42 0'),
'P': (.58, 'M0 1V.08Q0 0 .08 0H.3A.27 .27 0 0 1 .3 .54H.06'), 'Q': (.86, 'M.43 0A.43 .5 0 1 1 .42 0M.54 .74L.84 1.04'), 'R': (.62, 'M0 1V.08Q0 0 .08 0H.32A.26 .26 0 0 1 .32 .52H.06M.34 .57L.62 1'),
'S': (.6, 'M.57 .16C.5 -.05 .04 -.06 .04 .25C.04 .56 .6 .42 .6 .74C.6 1.07 .08 1.06 0 .82'), 'T': (.64, 'M0 0H.64M.32 .06V1'), 'U': (.66, 'M0 0V.67A.33 .33 0 0 0 .66 .67V0'),
'V': (.7, 'M0 0L.31 .94Q.35 1.03 .39 .94L.7 0'), 'W': (1.0, 'M0 0L.23 .95Q.26 1.03 .29 .95L.5 .2L.71 .95Q.74 1.03 .77 .95L1 0'), 'X': (.66, 'M0 0L.66 1M.66 0L.36 .45M.3 .55L0 1'), 'Y': (.68, 'M0 0L.34 .5L.68 0M.34 .56V1'),
'Z': (.62, 'M0 0H.55Q.64 0 .6 .07L.02 .93Q-.02 1 .06 1H.62'),
'0': (.62, 'M.31 0C.5 0 .62 .2 .62 .5C.62 .8 .5 1 .31 1C.12 1 0 .8 0 .5C0 .2 .12 0 .3 0'), '1': (.2, 'M0 .17L.2 0V1'), '2': (.58, 'M.02 .26C.02 -.08 .56 -.09 .56 .27C.56 .5 .2 .66 .02 .94Q-.02 1 .06 1H.58'),
'3': (.56, 'M.02 .2C.08 -.06 .52 -.08 .52 .24C.52 .4 .4 .47 .24 .47C.42 .47 .56 .56 .56 .73C.56 1.08 .06 1.08 0 .78'), '4': (.64, 'M.46 1V.04L.02 .66Q0 .72 .06 .72H.64'), '5': (.58, 'M.54 0H.1L.05 .46C.2 .34 .58 .34 .58 .68C.58 1.06 .08 1.08 0 .82'),
'6': (.6, 'M.5 .02C.2 .2 0 .5 0 .7A.3 .3 0 1 0 .04 .55'), '7': (.56, 'M0 0H.5Q.58 0 .55 .07L.17 1'), '8': (.58, 'M.29 .46A.23 .23 0 1 1 .3 .46A.27 .27 0 1 1 .28 .46'), '9': (.6, 'M.1 .98C.4 .8 .6 .5 .6 .3A.3 .3 0 1 0 .56 .45'),
'.': (.0, 'M0 .97V1'), ':': (.0, 'M0 .28V.33M0 .74V.79'), '-': (.3, 'M0 .5H.3'), "'": (.0, 'M0 0V.16'), '/': (.4, 'M.4 0L0 1'), '&': (.7, 'M.7 1L.16 .3C.02 .1 .2 0 .3 0C.42 0 .5 .1 .46 .22C.4 .42 0 .46 0 .74C0 1.1 .5 1.08 .68 .6'), '!': (.0, 'M0 0V.7M0 .97V1'), ' ': (.34, '')}
def tube_text(text, h_cm, x=0., y=0., track=.2, width=1.0, slant=0.):
    """single-stroke capitals and figures as tube paths. h_cm = cap height, (x,y) = top-left in cm, track = gap between letters / height. Returns (paths, total_width_cm)."""
    out = []; cx = 0.
    for ch in text.upper():
        gw, d = _G[ch]
        for p in (strokes(d, 1, step=.01) if d else []):
            p = p*[width, 1]; p[:, 0] += cx-(p[:, 1]-1)*slant
            out.append(_smooth_poly(_resample(p*h_cm+[x, y], .02), .018*h_cm/.02*.6))
        cx += gw*width+track
    return out, (cx-track)*h_cm
def tubes_from_font(text, font, h_cm, x=0., y=0., smooth=1.0, min_len=.12, track=0.):
    """bend any MONOLINE font into tube paths by tracing its centre line (scripts work best: Pacifico, Yesteryear, KaushanScript). h_cm = height of the inked word. Returns (paths, width_cm)."""
    import glob, os
    from PIL import ImageFont, ImageDraw, Image
    from skimage.morphology import skeletonize
    fp = font if os.path.exists(font) else sorted(glob.glob(os.path.join(FONTS, font+'*.ttf')))[0]
    f = ImageFont.truetype(fp, 420); b = f.getbbox(text); W, H = b[2]-b[0]+80, b[3]-b[1]+80; im = Image.new('L', (W, H)); ImageDraw.Draw(im).text((40-b[0], 40-b[1]), text, 255, font=f)
    m = cv2.GaussianBlur(np.asarray(im, np.float32)/255, (0, 0), 3) > .5; ys, xs = np.where(m); hpx = ys.max()-ys.min(); wid = 2*np.median(cv2.distanceTransform(m.astype(np.uint8), 2, 5)[skeletonize(m)])
    sk = skeletonize(m); P = set(map(tuple, np.argwhere(sk))); N8 = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    def nb_(p):
        r = [(p[0]+a, p[1]+b_) for a, b_ in N8 if (p[0]+a, p[1]+b_) in P]
        return [q for q in r if not (q[0] != p[0] and q[1] != p[1] and ((q[0], p[1]) in P or (p[0], q[1]) in P))]
    A = {p: nb_(p) for p in P}; nodes = {p for p in P if len(A[p]) != 2}
    # graph edges
    E = []; seen = set()
    for n in nodes:
        for q in A[n]:
            if (n, q) in seen: continue
            path = [n, q]; seen.add((n, q))
            while path[-1] not in nodes:
                c = [r for r in A[path[-1]] if r != path[-2]]
                if not c: break
                path.append(c[0])
            seen.add((path[-1], path[-2])); E.append(path)
    vis = {p for e in E for p in e}
    for p in P:
        if p in vis or p in nodes: continue
        path = [p]; vis.add(p); q = A[p][0] if A[p] else None
        while q and q not in vis: path.append(q); vis.add(q); c = [r for r in A[q] if r not in vis]; q = c[0] if c else None
        if len(path) > 20: E.append(path+[p])
    # prune spurs, then join edges through junctions along the straightest continuation
    deg = {}
    for e in E: deg[e[0]] = deg.get(e[0], 0)+1; deg[e[-1]] = deg.get(e[-1], 0)+1
    E = [e for e in E if not ((deg[e[0]] == 1) != (deg[e[-1]] == 1) and len(e) < wid*.75)]
    E = [np.array(e, float) for e in E if len(e) > 1]
    short = [e for e in E if len(e) < wid*.6]; E = [e for e in E if len(e) >= wid*.6]
    def tang(e, end): k = min(len(e)-1, int(wid*.9)); return (e[0]-e[k] if end == 0 else e[-1]-e[-1-k])/k
    changed = True
    while changed:
        changed = False; best = (-.55, None)
        for i in range(len(E)):
            for j in range(i, len(E)):
                for a in (0, 1):
                    for c in (0, 1):
                        if i == j and (a == c or len(E[i]) < wid*4): continue
                        pa, pc = E[i][-a], E[j][-c]; g = np.hypot(*(pa-pc))
                        if g > wid*.62: continue
                        if i == j and g < 1e-9: continue
                        ta, tc = tang(E[i], a), tang(E[j], c); v = float(ta@tc/(np.hypot(*ta)*np.hypot(*tc)+1e-9))
                        if v < best[0]: best = (v, (i, j, a, c))
        if best[1]:
            i, j, a, c = best[1]
            if i == j: E[i] = np.r_[E[i], E[i][:1]]
            else:
                A1 = E[i] if a == 1 else E[i][::-1]; B1 = E[j] if c == 0 else E[j][::-1]; k = int(wid*.35); k1, k2 = min(k, len(A1)//3), min(k, len(B1)//3)
                n = np.r_[A1[:len(A1)-k1], B1[k2:]]; E = [e for q, e in enumerate(E) if q not in (i, j)]+[n]
            changed = True
    s = h_cm/hpx; out = []
    for e in E:
        p = e[:, ::-1]
        if len(p)*s < min_len*h_cm or len(p) < wid*1.1: continue
        cl = np.hypot(*(p[0]-p[-1])) < 1e-6; p = _resample(p, 2.); p = _smooth_poly(p, smooth*wid*.16)
        if cl: p[-1] = p[0]
        out.append(p)
    # dots of i and j, full stops: a short stub of tube
    nl, lab, st, cen = cv2.connectedComponentsWithStats(m.astype(np.uint8))
    for k in range(1, nl):
        if max(st[k, 2], st[k, 3]) < wid*2.1 and st[k, 4] > 30: out.append(_resample(np.array([[cen[k][0]+wid*.08, cen[k][1]-wid*.26], [cen[k][0]-wid*.08, cen[k][1]+wid*.26]]), 2.))
    allp = np.concatenate(out); mn = allp.min(0); s = h_cm/np.ptp(allp[:, 1])
    out = [(p-mn)*s+[x, y] for p in out]; out.sort(key=lambda p: p[:, 0].min()); return out, float(np.ptp(allp[:, 0])*s)

# ------------------------------------------------------------------ neon
@nb.njit(fastmath=True, cache=True)
def _tube_field(seg, R, r, H, W):
    """nearest centre line per pixel. Later strands cross OVER earlier ones."""
    D = np.full((H, W), 1e9, np.float32); S = np.zeros((H, W), np.float32); I = np.full((H, W), -1, np.int16); NX = np.zeros((H, W), np.float32); NY = np.zeros((H, W), np.float32)
    for k in range(seg.shape[0]):
        x0, y0, x1, y1, s0, sl, pid = seg[k]; dx = x1-x0; dy = y1-y0; L2 = dx*dx+dy*dy+1e-12
        for y in range(max(0, int(min(y0, y1)-R)), min(H, int(max(y0, y1)+R)+2)):
            for x in range(max(0, int(min(x0, x1)-R)), min(W, int(max(x0, x1)+R)+2)):
                qx = x+.5-x0; qy = y+.5-y0; t = min(1., max(0., (qx*dx+qy*dy)/L2)); ex = qx-t*dx; ey = qy-t*dy; d = math.sqrt(ex*ex+ey*ey)
                if d > R: continue
                s = s0+t*sl; other = I[y, x] >= 0 and (I[y, x] != pid or abs(S[y, x]-s) > 6*r)
                if d < D[y, x] or (other and d < r+.7):
                    if other and D[y, x] < r and d >= r+.7: continue
                    D[y, x] = d; S[y, x] = s; I[y, x] = int(pid); NX[y, x] = ex; NY[y, x] = ey
    return D, S, I, NX, NY
def _norm_paths(paths):
    P = []
    for p in paths:
        q = dict(p) if isinstance(p, dict) else dict(pts=p); q['pts'] = np.asarray(q['pts'], np.float64); q.setdefault('off', []); q.setdefault('color', None); q.setdefault('ends', None)
        q['len'] = float(np.hypot(*np.diff(q['pts'], axis=0).T).sum()); q['closed'] = bool(np.hypot(*(q['pts'][0]-q['pts'][-1])) < .02); P.append(q)
    return P
def _electrode_ends(P, mode, Dm):
    """which path ends carry an electrode: 'outer' = first and last end of the whole sign, 'all', or False; dict paths may force ends=(bool,bool)"""
    EL = np.zeros((len(P), 2), bool)
    if mode:
        ok = [i for i, q in enumerate(P) if not q['closed'] and q['len'] > (7 if mode == 'outer' else 9)*Dm]
        if mode == 'all': EL[ok] = True
        elif ok:
            X = np.concatenate([q['pts'][:, 0] for q in P]); lo, hi = X.min(), X.max(); c = [(P[i]['pts'][-k][0], i, k) for i in ok for k in (0, 1)]; a, b = min(c), max(c)
            if a[0] < lo+.12*(hi-lo): EL[a[1], a[2]] = True
            if b[0] > hi-.12*(hi-lo): EL[b[1], b[2]] = True
    for i, q in enumerate(P):
        if q['ends'] is not None: EL[i] = q['ends']
    return EL
def neon(paths, w_cm, h_cm, ppcm, color='#ff2d2d', tube_mm=6., glow=1.0, glow_cm=1.9, core=1.0, electrodes='outer', standoff_cm=7., lit=True, fabric='dark', cloth=None, seed=1):
    """real glass tubing. paths: polylines in cm, or dict(pts=, color=, off=[(s0,s1)..] blacked-out lengths in cm, ends=(True,False) to force/hide electrodes at start/end). electrodes='outer'|'all'|False.."""
    W, H = _px(w_cm, h_cm, ppcm); P = _norm_paths(paths); r = tube_mm/20*ppcm; Dm = tube_mm/10; cols = np.stack([lin(q['color'] or color) for q in P]).astype(np.float32)
    seg = []
    for i, q in enumerate(P):
        p = _resample(q['pts'], max(Dm*.12, 1.2/ppcm)); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        seg.append(np.c_[p[:-1], p[1:], s[:-1], np.diff(s), np.full(len(p)-1, i/ppcm)]*ppcm)
    D, S, I, NX, NY = _tube_field(np.concatenate(seg), r*1.75+3, r, H, W)
    near = D < r*1.75+2; yy, xx = np.where(near); d = D[near]; s = S[near]/ppcm; pid = I[near]; nx, ny = NX[near]/r, NY[near]/r; del D, S, I, NX, NY
    u = d/r; L = np.array([q['len'] for q in P], np.float32)[pid]; EL = _electrode_ends(P, electrodes, Dm)
    e = np.minimum(np.where(EL[pid, 0], s, 1e3), np.where(EL[pid, 1], L-s, 1e3))         # distance to an electrode, cm
    closed = np.array([q['closed'] for q in P])[pid]; tip = np.where(closed, 1e3, np.minimum(np.where(EL[pid, 0], 1e3, s), np.where(EL[pid, 1], 1e3, L-s)))
    turn = .42+.58*smoothstep(-.1*Dm, 1.1*Dm, tip)                                        # every other end bends away into the wall
    boot, elec = 1.25*Dm, 2.3*Dm; aa = lambda v: np.clip(v*ppcm+.5, 0, 1).astype(np.float32)
    lamp = smoothstep(elec-.12*Dm, elec+.5*Dm, e).astype(np.float32); paint = np.zeros_like(u)
    for i, q in enumerate(P):
        for a, b in q['off']:
            m = pid == i; paint[m] = np.maximum(paint[m], aa(s[m]-a)*aa(b-s[m]))
    cap = aa(boot-e); rad = 1+.24*cap; cov = np.clip((rad-u)*r+.5, 0, 1); ub = np.clip(u/rad, 0, 1)
    on_ = lamp*(1-paint)*(1-cap)*(1. if lit else 0.)
    # ---- light
    c = cols[pid]; hue = c/np.maximum(c.max(1, keepdims=True), 1e-4); wob = 1+.06*np.sin(s*2.1+pid*3)+.04*np.sin(s*5.3+pid)
    chord = np.sqrt(np.clip(1-ub**2, 0, 1)); gas = np.exp(-(ub/.50)**2)
    E = (hue*(.10+1.5*chord[:, None]**.9)+hue**.6*(1.5*gas*core)[:, None]+(2.1*core*np.exp(-(ub/.33)**2.2))[:, None])*(on_*wob*turn)[:, None]
    # ---- glass, paint, rubber: lit from the top left
    n = np.maximum(u, 1e-3); hx, hy = nx/n, ny/n; lob = -(hx*.42+hy*.62); refl = lambda c0, w: np.exp(-((ub-lob*c0/.75)/w)**2)*(lob > 0)
    spec = refl(.62, .075)+.35*refl(.45, .2); rim = np.exp(-((ub-.93)/.05)**2); lob2 = np.clip(hx*.5+hy*.6, 0, 1)
    glassy = np.zeros((len(u), 3), np.float32); glass_a = np.zeros(len(u), np.float32)
    clear = (1-cap)*(1-paint)*(1-on_)
    body = (.055+.10*(1-ub)[:, None]**.5)*np.float32([.92, .97, 1.]) + (.16*rim+.05*lob2*chord)[:, None]
    if not lit: body = np.float32([.60, .62, .60])*(.35+.75*chord)[:, None]*(.72+.28*hue)
    metal = (1-smoothstep(elec-.55*Dm, elec-.3*Dm, e))*(ub < .72); body = np.where((metal > 0)[:, None], (np.float32([.17, .165, .16])*(.5+1.3*np.clip(lob*ub+.55, 0, 1))[:, None]), body)
    mat = clear[:, None]*body+paint[:, None]*(.010+.03*lob2*ub)[:, None]+cap[:, None]*(.012+.02*lob2*ub)[:, None]
    ring = cap*(np.exp(-((e-boot+.10*Dm)/(.05*Dm))**2)+np.exp(-((e-boot+.34*Dm)/(.05*Dm))**2)); mat -= (ring*.010)[:, None]
    # ---- glow on the wall
    M = np.zeros((H, W, 3), np.float32); M[yy, xx] = hue**1.5*(on_*turn*np.clip((1-u)*r+.5, 0, 1))[:, None]
    g = glow*(1. if lit else 0.); hal = soft(M, .55*r)*.5+soft(M, 1.6*r)*.55; wall = np.zeros_like(M)
    for sg, wt in ((.22, .55), (.5, .62), (1.0, .52), (1.7, .16)): wall += soft(M, sg*glow_cm*ppcm)*(wt*g)
    _vignette(wall, .9*glow_cm*ppcm); h_at = hal[yy, xx]+wall[yy, xx]*.5
    # reflections of the glow in painted glass and rubber, bloom over everything near a hot tube
    mat += h_at*(paint+cap+.8*clear)[:, None]*(.10+.55*rim+.25*chord*0)[:, None]
    mat += (spec*(.55*cap+.8*paint+.55*clear+.16*on_))[:, None]
    gl = 1-(.45*np.exp(-((ub-.90)/.045)**2)*on_)[:, None]                              # dark line of the glass wall
    col = 1-np.exp(-(E*gl+mat*1.25+h_at*.28*glow+hue*(on_*.55*np.exp(-((ub-.985)/.03)**2))[:, None]))
    if fabric == 'light':
        lum = wall.max(-1)*.8; out = tint_shadow(lum, color, strength=.6)
        if any(q['color'] for q in P):
            hc = wall/np.maximum(wall.max(-1, keepdims=True), 1e-5); out[..., :3] = np.clip(hc, 0, 1)**.4545*.8
        T = np.zeros((H, W), np.float32); T[yy, xx] = cov; o = .55*Dm*ppcm
        Mx = np.float32([[1, 0, o], [0, 1, o*1.25]]); sh = cv2.warpAffine(soft(T, .28*r), Mx, (W, H)); st = ink(sh, '#1d1512', .42); over(out, st)
        if lit: inner = cv2.warpAffine(soft(M, .25*r), Mx, (W, H)); cc = tint_shadow(inner.max(-1)*.8, color, color, .55); cc[..., :3] = np.clip(inner/np.maximum(inner.max(-1, keepdims=True), 1e-5), 0, 1)**.4545; over(out, cc)
    else: out = emit(wall+hal*.8*g, cloth or '#000000')
    # ---- standoffs: glass post behind, twisted wire in front
    if standoff_cm:
        r_ = rng(seed); posts = []
        for i, q in enumerate(P):
            n_ = int(q['len']/standoff_cm)+(0 if q['closed'] else 1)
            if q['len'] < 5*Dm: continue
            for k in range(n_):
                sc = q['len']*(k+.5)/n_; ps = np.r_[0, np.cumsum(np.hypot(*np.diff(q['pts'], axis=0).T))]      # clip on the straightest bit nearby
                ca = np.clip(sc+np.linspace(-.18, .18, 9)*q['len']/n_, 1.2*Dm, max(1.2*Dm, q['len']-1.2*Dm)); at = lambda v: np.stack([np.interp(v, ps, q['pts'][:, 0]), np.interp(v, ps, q['pts'][:, 1])], 1)
                sc = float(ca[np.argmin(np.hypot(*(at(ca-Dm)+at(ca+Dm)-2*at(ca)).T)+r_.uniform(0, .02, 9)*Dm)])
                if any(a-.5*Dm < sc < b+.5*Dm for a, b in q['off']) or (not q['closed'] and min(sc, q['len']-sc) < 3.2*Dm): continue
                posts.append((i, sc))
        for i, sc in posts:
            m = (pid == i) & (np.abs(s-sc) < 1.2*Dm) & (u < 1.1)
            if not m.any(): continue
            for off in (-.17*Dm, .15*Dm):
                wv = np.clip((.030+.02*0-np.abs(s[m]-sc-off-.05*Dm*nx[m]))*ppcm*1.0+.5, 0, 1)*np.clip((1.04-u[m])*r+.5, 0, 1); tone_ = (.05+.5*np.exp(-((ub[m]-.55*lob[m])/.18)**2))[:, None]*np.float32([1, .95, .88])
                col[m] = col[m]*(1-.9*wv[:, None])+(tone_+col[m]*.12)*(.9*wv[:, None])
    B = np.zeros((H, W, 3), np.float32); A = np.zeros((H, W), np.float32); B[yy, xx] = col; A[yy, xx] = cov
    if standoff_cm and posts: _posts(out, P, posts, Dm, ppcm, wall if lit else None, A)
    return _body_over(out, B, A)
def _posts(out, P, posts, Dm, ppcm, wall, A):
    R = .82*Dm*ppcm
    for i, sc in posts:
        p = P[i]['pts']; s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; cx = np.interp(sc, s, p[:, 0])*ppcm; cy = np.interp(sc, s, p[:, 1])*ppcm; k = int(R+3); x0, y0 = int(cx)-k, int(cy)-k
        if x0 < 0 or y0 < 0 or x0+2*k > out.shape[1] or y0+2*k > out.shape[0]: continue
        X, Y = np.meshgrid(np.arange(2*k)+.5+x0-cx, np.arange(2*k)+.5+y0-cy); q = np.hypot(X, Y)/R; th = np.arctan2(Y, X)
        a = np.clip((1-q)*R+.5, 0, 1).astype(np.float32); ring = np.exp(-((q-.9)/.07)**2)*(.45+.55*np.cos(th+2.2)**2)+.5*np.exp(-((q-.66)/.06)**2)*np.clip(np.cos(th-.9), 0, 1)
        g = wall[y0:y0+2*k, x0:x0+2*k] if wall is not None else np.full((2*k, 2*k, 3), .12, np.float32)
        gn = g/max(float(g.max()), 1e-4); L = gn*(ring*.75)[..., None]+(ring*.10)[..., None]
        t = np.empty((2*k, 2*k, 4), np.float32); t[..., :3] = np.clip(L, 0, 1)**.4545; t[..., 3] = a*np.clip(.10+ring*.6, 0, 1); over(out, t, x0, y0)

# ------------------------------------------------------------------ scoreboards
_D57 = {'A': '0E11111F111111', 'B': '1E11111E11111E', 'C': '0E11101010110E', 'D': '1E11111111111E', 'E': '1F10101E10101F', 'F': '1F10101E101010', 'G': '0E11101711110F', 'H': '1111111F111111', 'I': '0E04040404040E', 'J': '0702020202120C', 'K': '11121418141211', 'L': '1010101010101F', 'M': '111B1515111111',
 'N': '11111915131111', 'O': '0E11111111110E', 'P': '1E11111E101010', 'Q': '0E11111115120D', 'R': '1E11111E141211', 'S': '0F10100E01011E', 'T': '1F040404040404', 'U': '1111111111110E', 'V': '11111111110A04', 'W': '11111115151B11', 'X': '11110A040A1111', 'Y': '1111110A040404', 'Z': '1F01020408101F',
 '0': '0E11111111110E', '1': '040C040404040E', '2': '0E11010204081F', '3': '1F02040201110E', '4': '02060A121F0202', '5': '1F101E0101110E', '6': '0608101E11110E', '7': '1F010204080808', '8': '0E11110E11110E', '9': '0E11110F01020C',
 '-': '0000001F000000', '.': '00000000000C0C', ',': '000000000C0408', ':': '000C0C000C0C00', '/': '00010204081000', '!': '04040404040004', '?': '0E110102040004', "'": '0C040800000000', '+': '0004041F040400', '&': '0C12140815120D', ' ': '00000000000000', '%': '18190204081303', '#': '0A0A1F0A1F0A0A'}
def dot_text(text, rows=7, font=None, gap=1, cell=5):
    """text to a dot array. rows=7 uses the classic 5x7 scoreboard face; other sizes rasterise `font` (file name stem in fonts/) so its caps fill `rows` dots."""
    if font is None:
        k = max(1, rows//7); g = []
        for ch in text.upper():
            h = _D57[ch]; a = np.array([[int(h[2*r:2*r+2], 16) >> (4-c) & 1 for c in range(5)] for r in range(7)], np.float32)
            if ch in ".:,'!": a = a[:, 1:4]
            g += [a, np.zeros((7, gap), np.float32)]
        return np.kron(np.concatenate(g[:-1], 1), np.ones((k, k), np.float32))
    import glob, os
    from PIL import ImageFont, ImageDraw, Image
    fp = font if os.path.exists(font) else sorted(glob.glob(os.path.join(FONTS, font+'*.ttf')))[-1]; f = ImageFont.truetype(fp, 400); b = f.getbbox(text); im = Image.new('L', (b[2]-b[0], b[3]-b[1])); ImageDraw.Draw(im).text((-b[0], -b[1]), text, 255, font=f)
    a = np.asarray(im, np.float32)/255; a = cv2.resize(a, (max(1, round(a.shape[1]*rows/a.shape[0])), rows), interpolation=cv2.INTER_AREA); return smoothstep(.3, .62, a).astype(np.float32)
def led_matrix(src, ppcm, pitch_mm=4., color='#ff4a1a', cols=None, rows=7, font=None, margin=5, housing=False, off=.5, dead=0., bloom=1., gain=1., fabric='dark', cloth=None, seed=1):
    """stadium scoreboard. src: text, a dot array, or any picture (gray HxW or RGB/RGBA HxWx3/4; give cols = lamps across). margin in lamps leaves room for the bloom. Canvas size follows from lamps x pitch."""
    if isinstance(src, str): g = dot_text(src, rows, font)
    else:
        g = np.asarray(src, np.float32)
        if cols: g = cv2.resize(g, (cols, max(1, round(g.shape[0]*cols/g.shape[1]))), interpolation=cv2.INTER_AREA)
    if g.ndim == 2: C = g[..., None]**2.0*(lin(color)/lin(color).max())[None, None]
    else: C = lin(np.clip(g[..., :3], 0, 1))*(g[..., 3:4] if g.shape[2] == 4 else 1)
    n_r, n_c = C.shape[:2]; r_ = rng(seed); C = C*(r_.normal(1, .06, (n_r, n_c, 1)).clip(.8, 1.2)); C = C*(r_.random((n_r, n_c, 1)) >= dead); C = C.astype(np.float32)
    p = pitch_mm/10*ppcm; W, H = int(round((n_c+2*margin)*p)), int(round((n_r+2*margin)*p)); m = margin*p
    ax = (np.arange(W)+.5-m)/p; ay = (np.arange(H)+.5-m)/p; ix, iy = np.floor(ax).astype(int), np.floor(ay).astype(int); ok = np.float32((ix >= 0) & (ix < n_c))[None]*np.float32((iy >= 0) & (iy < n_r))[:, None]
    X, Y = np.meshgrid((ax-ix-.5).astype(np.float32), (ay-iy-.5).astype(np.float32)); R = np.hypot(X, Y); K = C[np.clip(iy, 0, n_r-1)][:, np.clip(ix, 0, n_c-1)]*ok[..., None]*gain
    L = K.max(-1, keepdims=True); rad = .37; aa = lambda v: np.clip(v*p+.5, 0, 1); lens = aa(rad-R)*ok; u = np.clip(R/rad, 0, 1)
    sp = np.hypot(X, Y-.02); E = K*((.55+.9*(1-u**2))[..., None])*lens[..., None]*1.5 + (K+.42*L)*(5.0*np.exp(-(sp/.16)**2.4))[..., None]
    # lamp body when dark: a tinted epoxy dome that catches the sky top left
    hue = lin(color)/lin(color).max(); dome = (.012+.03*np.clip(1-u, 0, 1)+.05*np.clip((X+Y)/rad*.7, 0, 1)*u**2)[..., None]*(.35+.65*hue)
    dome = dome+(.20*np.exp(-(((X+.13)/.05)**2+((Y+.14)/.04)**2)))[..., None]; body = dome*off*2
    W1 = np.minimum(K, 1.5)*(R < .3)[..., None]; hal = soft(W1, .42*p)*.55+soft(W1, 1.3*p)*.42+soft(W1, 3.4*p)*.22
    hal = _vignette(hal*bloom, margin*p*.9, .02)
    if housing:
        lip = np.clip((Y+.5)/.12, 0, 1); board = (.0035+.006*np.exp(-((Y+.40)/.05)**2)*(np.abs(X) < .47)+.0015*lip); vis = np.exp(-((R-.42)/.035)**2)*np.clip(-(Y)/.3, -.2, 1); board = np.maximum(board+.012*np.clip(vis, 0, 1)-.008*np.clip(-vis, 0, 1), .0012)
        board = np.repeat((board*ok)[..., None], 3, -1)+hal*.35*(1+np.clip(vis, -.5, 1)*1.2)[..., None]; cov = np.maximum(aa(np.minimum(np.minimum(ax+.35, n_c+.35-ax)[None], np.minimum(ay+.35, n_r+.35-ay)[:, None])), 0).astype(np.float32)
    else: board = hal*0; cov = lens.astype(np.float32)*(off > 0 if off else (L[..., 0] > .02))
    col = 1-np.exp(-((board if housing else 0)+(body+E+hal*.6)*lens[..., None]+(hal*.3*(1-lens[..., None]) if housing else 0)))
    if fabric == 'light':
        col = 1-np.exp(-(K*(1.15+1.1*(1-u**2))[..., None]*lens[..., None]+(.5*np.exp(-(((X+.12)/.06)**2+((Y+.13)/.05)**2)))[..., None]+body)); dk = smoothstep(.02, .2, L[..., 0]); cov = cov if housing else cov*(dk+(1-dk)*.16*min(1, off*2)); col = np.where((L > .02) | housing, col, .05+body); out = tint_shadow(hal.max(-1)*.9, color, strength=.7)
        if g.ndim == 3: out[..., :3] = np.clip(hal/np.maximum(hal.max(-1, keepdims=True), 1e-5), 0, 1)**.4545*.75
    else: out = emit(hal, cloth or '#000000')
    return _body_over(out, col.astype(np.float32), cov)
_SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '', 'A': 'abcefg', 'P': 'abefg', 'C': 'adef', 'E': 'adefg', 'F': 'aefg', 'H': 'bcefg', 'L': 'def', 'U': 'bcdef', 'O': 'abcdef', 'S': 'afgcd', 'D': 'bcdeg', 'B': 'cdefg', 'T': 'defg', 'N': 'ceg', 'R': 'eg', 'Y': 'bcdfg', 'G': 'acdef', 'I': 'ef', 'J': 'bcde'}
def seven_segment(text, h_cm, ppcm, color='#ff2a12', slant=8., weight=.125, ghost=.5, bloom=1., margin_cm=2.5, housing=False, fabric='dark', cloth=None):
    """LED clock digits (0-9 : . - and AbCdEFGHIJLnOPrStUY). h_cm = digit height. ghost = visibility of unlit segments."""
    t, w, g = weight, .56, .018; h = 1.; hw = t/2; pol = {}
    def hs(x0, x1, y): return [(x0+g, y), (x0+hw+g, y-hw), (x1-hw-g, y-hw), (x1-g, y), (x1-hw-g, y+hw), (x0+hw+g, y+hw)]
    def vs(x, y0, y1): return [(x, y0+g), (x+hw, y0+hw+g), (x+hw, y1-hw-g), (x, y1-g), (x-hw, y1-hw-g), (x-hw, y0+hw+g)]
    l, r, a, b, c = hw, w-hw, hw, .5, 1-hw
    pol = dict(a=hs(l, r, a), g=hs(l, r, b), d=hs(l, r, c), f=vs(l, a, b), b=vs(r, a, b), e=vs(l, b, c), c=vs(r, b, c)); sl = math.tan(math.radians(slant)); cx = 0.; on_d = off_d = ''; hot = []
    P2 = lambda P, x: 'M'+'L'.join(f'{(px+x+(.5-py)*sl)*h_cm+margin_cm:.5f} {py*h_cm+margin_cm:.5f}' for px, py in P)+'Z'
    for ch in text.upper():
        if ch in ':.':
            for y in ((.30, .70) if ch == ':' else (1-hw,)):
                q = [(hw*1.05*math.cos(v)+hw, y+hw*1.05*math.sin(v)) for v in np.linspace(0, 2*math.pi, 40)[:-1]]; on_d += P2(q, cx); hot.append((cx+hw, y, .04, .04))
            cx += t+.12
        else:
            for k in 'abcdefg':
                if k in _SEG[ch]:
                    on_d += P2(pol[k], cx); q = np.array(pol[k]); m_ = q.mean(0); hot.append((m_[0]+cx, m_[1], .17 if k in 'agd' else .055, .055 if k in 'agd' else .17))
                elif ghost: off_d += P2(pol[k], cx)
            cx += w+.14
    Wc, Hc = (cx-.14)*h_cm+2*margin_cm, h_cm+2*margin_cm; W, H = _px(Wc, Hc, ppcm); vb = (0, 0, W/ppcm, H/ppcm); A = path_mask(on_d, W, H, vb); G = path_mask(off_d, W, H, vb) if off_d else A*0
    hue = lin(color)/lin(color).max(); d = sdf(A)/ppcm/h_cm; X, Y = grid(W, H, ppcm, False); hs_ = np.zeros((H, W), np.float32)
    for x, y, sx, sy in hot:
        px, py = (x+(.5-y)*sl)*h_cm+margin_cm, y*h_cm+margin_cm; hs_ += np.exp(-((X-px)/(sx*h_cm))**2-((Y-py)/(sy*h_cm))**2)
    prof = np.clip(d/(hw*.62), 0, 1); prof = 1-(1-prof)**2.2; n = noise(W, H, .12*h_cm*ppcm, 3, 2)-.5
    E = ((.85+.75*prof+1.5*hs_*prof+.18*n)[..., None]*hue+(.03*prof+1.15*hs_**1.5*prof**2)[..., None]*(hue*.55+.45))*A[..., None]
    M = A[..., None]*hue; hal = _vignette((soft(M, .035*h_cm*ppcm)*.42+soft(M, .11*h_cm*ppcm)*.42+soft(M, .28*h_cm*ppcm)*.30)*bloom, margin_cm*ppcm*.9, .025)
    dg = sdf(G)/ppcm/h_cm; gh = np.where(G[..., None] > 0, (.030+.03*np.exp(-(dg/.012)**2))[..., None]*(.3+.7*hue)*ghost*2, 0)
    cov = np.maximum(A, G)
    if fabric == 'light':
        out = tint_shadow(hal.max(-1)*.9, color, strength=.65); return _body_over(out, 1-np.exp(-(E*1.05+gh)), np.maximum(A, G*.13*ghost*2))
    out = emit(hal, cloth or '#000000')
    return _body_over(out, 1-np.exp(-(E+gh+hal*.5)), cov)

# ------------------------------------------------------------------ sunlight through a window
def lancet_window(w_px, bars=True, lead=1.0, quarry=.155, glass=None, aspect=2.05, seed=3):
    """gothic double lancet under a twelve-lobed roundel. Returns a mask (1 = glass) of width w_px, or an RGB picture if glass = [hex,...] pane colours."""
    W = int(w_px); H = int(round(W*aspect)); sp = .872; a = .425; g = .05; o = .05; hy = sp-.548; ls = hy+.512
    def lan(x, y0, y1, w): return f'M{x} {y1}V{y0}A{w} {w} 0 0 1 {x+w/2} {y0-w*.8660}A{w} {w} 0 0 1 {x+w} {y0}V{y1}Z'
    vb = (0, 0, 1, aspect); d = lan(o, ls, aspect-.03, a)+lan(o+a+g, ls, aspect-.03, a); glassm = path_mask(d, W, H, vb)
    R = .165; ro = ''.join(f'M{.5+R*math.cos(t)+.052} {hy+R*math.sin(t)}A.052 .052 0 1 1 {.5+R*math.cos(t)+.0519} {hy+R*math.sin(t)-.001}Z' for t in np.arange(12)*math.pi/6)+f'M{.5+R} {hy}A{R} {R} 0 1 1 {.5+R-.0001} {hy-.001}Z'; rose = path_mask(ro, W, H, vb)
    arch = path_mask(lan(.0, sp, aspect, 1.), W, H, vb); solid_ = np.minimum(np.minimum(sdf(arch)/W-.034, -sdf(np.maximum(glassm, rose))/W-.030), 1); solid_[int((ls-.02)*H/aspect):] = -1; solid_[:, int(.36*W):int(.64*W)] = -1
    eye = grow((solid_ > .012).astype(np.float32), .012*W)                                # little spandrel lights between the lancets, the roundel and the arch
    m = np.maximum(np.maximum(glassm, rose), eye); X, Y = grid(W, H, W, False); D = sdf(glassm)/W; L = np.zeros_like(X); aa = lambda v: np.clip(v*W+.5, 0, 1); lw = .0052*lead
    c, s_ = math.cos(math.radians(57)), math.sin(math.radians(57)); xc = np.where(X < .5, X-o-a/2, X-o-a-g-a/2)
    for q in (xc*s_+(Y-ls)*c, xc*s_-(Y-ls)*c): f = np.abs(((q/quarry*1.0+.5) % 1)-.5)*quarry; L = np.maximum(L, aa(lw-f)*(D > .030))
    L = np.maximum(L, aa(lw-np.abs(D-.030))*(glassm > 0))
    rr = np.hypot(X-.5, Y-hy); th = np.arctan2(Y-hy, X-.5); L = np.where(rose > 0, 0, L)
    sector = np.abs(((th/(math.pi/6)+.5) % 1)-.5)*(math.pi/6)*rr; sector2 = np.abs((((th/(math.pi/6)) % 1)-.5))*(math.pi/6)*rr
    Lr = np.maximum(np.maximum(aa(lw-np.abs(rr-.058)), aa(lw-np.abs(rr-R+.028))), aa(lw-sector2)*(rr > .058)*(rr < R+.06)); L = np.maximum(L, Lr*(rose > 0))
    if bars:
        for y in np.arange(aspect-.03-.29, ls-.2, -.29): L = np.maximum(L, aa(.0085*lead-np.abs(Y-y))*(glassm > 0))
    m = m*(1-L)
    if glass is None: return m.astype(np.float32)
    n, lab = cv2.connectedComponents((m > .5).astype(np.uint8), connectivity=4); pal = np.stack([lin(c) for c in glass]); r_ = rng(seed); pick = np.r_[[[0, 0, 0]], pal[r_.integers(0, len(pal), n-1)]*r_.uniform(.7, 1.1, (n-1, 1))]
    lab = cv2.dilate(lab.astype(np.float32), np.ones((3, 3))).astype(int)
    return (np.clip(pick[lab], 0, 1)**.4545*m[..., None]).astype(np.float32)
def _disc(a, r):
    """blur by the image of the sun (a disc), radius r px"""
    if r < .6: return a
    f = max(1, int(r/7)); s = a if f == 1 else cv2.resize(a, (max(4, -(-a.shape[1]//f)), max(4, -(-a.shape[0]//f))), interpolation=cv2.INTER_AREA); q = r/f; k = int(q+2); y, x = np.mgrid[-k:k+1, -k:k+1]; rr = np.hypot(x, y)
    K = np.clip(q-rr+.5, 0, 1)*(.45+.55*np.sqrt(np.clip(1-(rr/(q+.5))**2, 0, 1))); s = cv2.filter2D(s, -1, (K/K.sum()).astype(np.float32), borderType=cv2.BORDER_CONSTANT)
    s = cv2.GaussianBlur(s, (0, 0), .7) if f > 1 else s
    return s if f == 1 else np.maximum(cv2.resize(s, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_CUBIC), 0)
def cast_quad(cx, cy, w, h, slope=16., lean=0., taper=.0):
    """four corners (tl,tr,br,bl) in cm of an upright window thrown on a wall: slope = degrees the horizontals drop to the right, lean = degrees the verticals lean, taper = how much the top narrows (0-.3)"""
    dy = math.tan(math.radians(slope))*w/2; dx = math.tan(math.radians(lean))*h/2; t = w*taper/2
    return [(cx-w/2+dx+t, cy-h/2-dy), (cx+w/2+dx-t, cy-h/2+dy), (cx+w/2-dx, cy+h/2+dy), (cx-w/2-dx, cy+h/2-dy)]
def window_light(window, w_cm, h_cm, ppcm, quad=None, penumbra_mm=(1., 8.), soft_end='top', color='#ffe2b0', edge='#e0661c', strength=1.0, old_glass=.6, dust=.5, spill=.15, fabric='dark', cloth=None, seed=5):
    """a patch of real sunlight. window: mask (1 = glass) or RGB stained glass. quad: 4 corners in cm (tl,tr,br,bl), see cast_quad. penumbra_mm: edge softness at the near and far end; soft_end = 'top'|'bottom'|'left'|'right' is the far end. fabric='light' prints the shadow around the patch instead."""
    W, H = _px(w_cm, h_cm, ppcm); quad = quad or cast_quad(w_cm/2, h_cm/2, w_cm*.48, h_cm*.62); Q = np.float32(quad)*ppcm
    ww = max(np.hypot(*(Q[1]-Q[0])), np.hypot(*(Q[2]-Q[3]))); wh = max(np.hypot(*(Q[3]-Q[0])), np.hypot(*(Q[2]-Q[1]))); stain = window.ndim == 3; pmax = max(penumbra_mm)/10*ppcm; pad = int(pmax*1.6+4)
    a = cv2.resize(lin(window[..., :3]) if stain else window.astype(np.float32), (int(ww), int(wh)), interpolation=cv2.INTER_AREA if window.shape[1] > ww else cv2.INTER_LINEAR); hh, wd = a.shape[:2]
    # hand-blown panes: each one its own brightness, with caustic ripples
    m = a.max(-1) if stain else a; ml = (cv2.resize(m, (int(round(wd/ppcm*36)), int(round(hh/ppcm*36))), interpolation=cv2.INTER_AREA if ppcm > 36 else cv2.INTER_LINEAR) > .3).astype(np.uint8); n, lab = cv2.connectedComponents(ml, connectivity=4); r_ = rng(seed); gain = np.r_[1, r_.uniform(1-.30*old_glass, 1+.06*old_glass, max(n-1, 1))].astype(np.float32); off = np.r_[0, r_.uniform(0, 40, max(n-1, 1))].astype(np.float32)
    lab = cv2.dilate(lab.astype(np.float32), np.ones((5, 5))).astype(int); sh, sw = lab.shape
    if old_glass:
        q = 36.; ph = noise(sw+int(41*q), sh, 2.4*q, seed+1, 3, .42); ph = cv2.GaussianBlur(ph, (0, 0), .07*q); yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32); ph = cv2.remap(ph, xx+off[lab]*q, yy, cv2.INTER_LINEAR)
        ph = cv2.resize(ph, (sw, sh)); dg = lambda f, dx, dy: cv2.Scharr(f, -1, dx, dy)/32*q; gx, gy = dg(ph, 1, 0), dg(ph, 0, 1); k = .85*old_glass; det = (1+k*dg(gx, 1, 0))*(1+k*dg(gy, 0, 1))-(k*dg(gx, 0, 1))**2
        ca = np.minimum(1/(np.abs(det)+.22), 2.8); ca = np.where(np.abs(cv2.Laplacian(lab.astype(np.float32), -1)) > 0, 1, ca); ca = ca/ca.mean(); ca = 1+(ca-1)*.55*old_glass; tex = cv2.resize(ca*gain[lab], (wd, hh), interpolation=cv2.INTER_LINEAR)
        a = a*(tex[..., None] if stain else tex)
    a = cv2.copyMakeBorder(a, pad, pad, pad, pad, cv2.BORDER_CONSTANT); hh, wd = a.shape[:2]
    t = {'top': 1-np.linspace(0, 1, hh)[:, None], 'bottom': np.linspace(0, 1, hh)[:, None], 'left': 1-np.linspace(0, 1, wd)[None], 'right': np.linspace(0, 1, wd)[None]}[soft_end].astype(np.float32)
    lo, hi = max(min(penumbra_mm), .05)/20*ppcm, max(penumbra_mm)/20*ppcm; rad = lo*(hi/lo)**t if hi > lo*1.02 else t*0+lo; lv = np.geomspace(lo, max(hi, lo*1.001), 6); I = np.zeros_like(a)
    pos = np.clip(np.log(rad/lo)/max(math.log(lv[-1]/lo), 1e-6)*5, 0, 5)
    for k in range(6):
        wt = np.clip(1-np.abs(pos-k), 0, 1); I += (_disc(a, lv[k])*(wt[..., None] if a.ndim == 3 else wt)).astype(np.float32)
    src = np.float32([[pad, pad], [wd-pad, pad], [wd-pad, hh-pad], [pad, hh-pad]]); P = cv2.warpPerspective(I, cv2.getPerspectiveTransform(src, Q), (W, H), flags=cv2.INTER_LINEAR); L = P.max(-1) if stain else P
    # surface and air
    if dust:
        nz = noise(W, H, .035*ppcm, seed+2, 2); gr = cv2.GaussianBlur(nz, (0, 0), max(.4, .008*ppcm)); rel = np.roll(gr, (max(1, round(.02*ppcm)),)*2, (0, 1))-gr; big = noise(W, H, 5*ppcm, seed+3, 4)
        su = 1+dust*(rel*.34*min(1., ppcm/90)+(big-.5)*.55); P = P*(su[..., None] if stain else su); mo = _motes(W, H, ppcm, int(w_cm*h_cm*.10*dust), seed+4); P = P+(mo*L)[..., None]*.5 if stain else P+mo*L*.5; L = P.max(-1) if stain else P
    if fabric == 'light':
        box = np.clip(soft(L, .9*ppcm)*2.6, 0, 1); reg = soft(box, 1.7*ppcm)*.55+soft(box, 3.4*ppcm)*.75; reg = _vignette(1-np.exp(-reg*1.3), 3.*ppcm, .08); lit = np.clip(L*1.05, 0, 1)
        out = np.empty((H, W, 4), np.float32); S = reg*(1-lit)*.34*strength; k = lit[..., None]; gold = hex2rgb('#f3b63f'); deep = hex2rgb(edge); lt = lit**.8*(.60 if not stain else 0)*strength*np.clip(1.18-.35*np.maximum(L-.75, 0)/.4, .7, 1.2)
        a_ = S+lt*(1-S); out[..., :3] = (hex2rgb('#3a3c58')*S[..., None]+(deep*(1-k)+gold*k)*(lt*(1-S))[..., None])/np.maximum(a_, 1e-5)[..., None]; out[..., 3] = np.clip(a_, 0, 1)      # beam = washed gold dye, shade = thin cool grey
        if stain: gl = np.empty_like(out); gl[..., :3] = np.clip(P/np.maximum(P.max(-1, keepdims=True), 1e-4), 0, 1)**.4545*.92; gl[..., 3] = np.clip(L, 0, 1)**.5*.72; out = over(out, gl)
        return out
    if stain: E = P*2.3
    else:
        # penumbra runs warm, the full beam almost white
        k = np.clip(L, 0, 1)[..., None]; E = (lin(edge)*(1-k)**1.2+lin(color)*k)*np.maximum(L, 0)[..., None]*1.9
    sp_ = _vignette(soft(E, 1.4*ppcm)*.05+soft(E, 3.2*ppcm)*.05, 3*ppcm, .02)*spill*2; return emit((E+sp_)*strength, cloth or '#000000')
@nb.njit(fastmath=True, cache=True)
def _splat(A, xs, ys, rs, am, hard):
    H, W = A.shape
    for k in range(len(xs)):
        R = rs[k]*(1.8 if hard else 2.6)+1
        for y in range(max(0, int(ys[k]-R)), min(H, int(ys[k]+R)+2)):
            for x in range(max(0, int(xs[k]-R)), min(W, int(xs[k]+R)+2)):
                d2 = (x+.5-xs[k])**2+(y+.5-ys[k])**2
                if hard: v = min(1., max(0., rs[k]-math.sqrt(d2)+.5))*am[k]; A[y, x] = A[y, x]+v*(1-A[y, x])
                else: A[y, x] += am[k]*math.exp(-d2/(rs[k]*rs[k]))
def _gauss(u):
    from scipy.special import ndtri
    return ndtri(np.clip(u, 1e-6, 1-1e-6))
def _motes(W, H, ppcm, n, seed):
    u_ = rng(seed).random((n, 3)); A = np.zeros((H, W), np.float32); r = np.exp(math.log(.018)+.5*_gauss(u_[:, 2]))*ppcm; _splat(A, u_[:, 0]*W, u_[:, 1]*H, np.maximum(r, .4), np.minimum(1.6, .5*(.018*ppcm/r))*np.minimum(1, r/.4)**2, False); return A

# ------------------------------------------------------------------ total eclipse
def corona(size_cm, moon_cm, ppcm, color='#eaf1ff', tint='#8fb4ff', seed=7, streamers=6, reach=1.0, filaments=1.0, diamond=None, diamond_size=1.0, prominences=5, prom_color='#ff3f6e', moon='#050507', center=None, fabric='dark', cloth=None):
    """total solar eclipse. size_cm = canvas (number or (w,h)), moon_cm = DIAMETER of the moon. diamond = clock position in hours (e.g. 1.5) of the diamond ring or None. moon=None leaves the disc as bare cloth. fabric='light' prints it as an astronomer's glass-plate negative."""
    wc, hc = (size_cm, size_cm) if np.isscalar(size_cm) else size_cm; W, H = _px(wc, hc, ppcm); cx, cy = center or (wc/2, hc/2); R = moon_cm/2; r_ = rng(seed)
    X, Y = grid(W, H, ppcm, False); X = (X-cx)/R; Y = (Y-cy)/R; r = np.sqrt(X*X+Y*Y); th = np.arctan2(Y, X); lv = np.log(np.maximum(r, 1.))
    # potential field from charges just under the surface; field lines = contours of psi, smooth so solved small
    f = max(1, int(R*ppcm/160)); sw, sh = -(-W//f), -(-H//f); xs = ((np.arange(sw)+.5)*W/sw/ppcm-cx)/R; ys = ((np.arange(sh)+.5)*H/sh/ppcm-cy)/R; z = xs[None]+1j*ys[:, None]; az = np.abs(z); z = z/np.maximum(az, 1e-6)*np.maximum(az, .995)
    Rm = max(1.4, min(cx, wc-cx, cy, hc-cy)/R); ax0 = r_.uniform(0, 2*math.pi); st_a = ax0+np.arange(streamers)*2*math.pi/streamers+r_.normal(0, .55/streamers*2, streamers); 
    c_ = max(1., ppcm/62); FW, FH = W, H; W, H = max(8, int(round(W/c_))), max(8, int(round(H/c_))); full = (r, th, lv)
    if c_ > 1: gx_, gy_ = np.meshgrid(((np.arange(W)+.5)*wc/W-cx)/R, ((np.arange(H)+.5)*hc/H-cy)/R); gx_, gy_ = gx_.astype(np.float32), gy_.astype(np.float32); r = np.hypot(gx_, gy_); th = np.arctan2(gy_, gx_); lv = np.log(np.maximum(r, 1.)); del gx_, gy_
    L = np.zeros((H, W), np.float32)
    tn = 1<<14; ang = lambda v: (v+math.pi) % (2*math.pi)-math.pi
    for ly in range(4):
        n = 26; a = np.sort(r_.uniform(0, 2*math.pi, n)); q = np.where(r_.random(n) < .36, -1., 1.)*r_.uniform(.5, 1.6, n); zk = r_.uniform(.80, .95, n)*np.exp(1j*a); q += (9-q.sum())/n; Qn = 9
        psi = np.zeros_like(az)
        for qk, zz in zip(q, zk): psi += qk*np.angle(1-zz/z)
        gy, gx = np.gradient(psi); gm = np.hypot(gx, gy)*sw/wc*R/Qn; psi = cv2.resize(psi.astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)/Qn; gm = cv2.resize(gm.astype(np.float32), (W, H))+1/np.maximum(r, 1)
        v = th+psi; ix = (v/(2*math.pi) % 1)*tn
        # filament tables: band-limited noise around the full turn, coarse-to-fine mips
        def tab(k0, oc, sd, g=.72):
            out = np.zeros(tn); amp = 1; rr = rng(seed*31+ly*7+sd)
            for o in range(oc):
                k = k0*2**o; c = rr.random(k); c = np.r_[c[-2:], c, c[:3]]; from_ = np.arange(tn)/tn*k; i = from_.astype(int); t_ = from_-i; p0, p1, p2, p3 = c[i+1], c[i+2], c[i+3], c[i+4]
                out += amp*(p1+.5*t_*(p2-p0+t_*(2*p0-5*p1+4*p2-p3+t_*(3*(p1-p2)+p3-p0))))-amp*.5; amp *= g
            return (out/out.std()).astype(np.float32)
        def look(T): return cv2.remap(np.r_[T, T[:1]][None], ix, np.zeros_like(ix), cv2.INTER_LINEAR)
        fine = look(tab(48, 5, 1)); mid = look(tab(24, 3, 2)); aaf = np.clip(9/(gm*1.0+3), 0, 1.3)
        fil = np.exp((fine*.34*aaf+mid*.26)*filaments*smoothstep(-.02, .5, lv+.12)); 
        env = np.zeros(tn); vv = np.arange(tn)/tn*2*math.pi
        for sa in st_a: env += r_.uniform(.45, 1.15)*np.exp(-(np.abs(ang(vv-sa-r_.normal(0, .12)))/r_.uniform(.16, .36))**1.7)
        e = look(env.astype(np.float32)); pinch = e**(1+1.5*np.clip(lv, 0, 1.2)); plume = .10+.16*np.clip(mid*.5+.5, 0, 1.5)
        ln_ = np.clip(1.95-.50*look(tab(20, 2, 5))-.55*np.minimum(e, 1.6), .75, 2.9); fil *= np.exp(-(np.maximum(r-1, 0)/(Rm-1)*ln_)**2)
        L += fil*(pinch*np.exp(-lv*(2.75/reach))*1.25+plume*np.exp(-lv*(3.6/reach))); del ix, v, fine, mid, fil, e, pinch, psi, gm
    W, H = FW, FH; r, th, lv = full
    if c_ > 1: L = np.maximum(cv2.resize(L, (W, H), interpolation=cv2.INTER_CUBIC), 0)
    L = L*.21+.62*np.exp(-lv*17)+.27*np.exp(-lv*6.); fall = 1-smoothstep(.70, 1., (np.abs(X*R/min(cx, wc-cx))**2.4+np.abs(Y*R/min(cy, hc-cy))**2.4)**(1/2.4)); L = L*fall/(1+.010/np.maximum(L, 1e-6))
    disc = np.clip((1-r)*R*ppcm+.5, 0, 1); L *= (1-disc)
    k = np.clip(np.exp(-lv*3.2), 0, 1)[..., None]; E = L[..., None]*(lin(tint)*(1-k)+lin(color)*k)*2.2; del k
    # chromosphere and prominences
    pc = lin(prom_color); limb = np.zeros_like(L)
    if prominences:
        da = (diamond/12*2*math.pi-math.pi/2) if diamond is not None else r_.uniform(0, 6.28); loops = []
        for i in range(prominences):
            a0 = da+r_.choice([-1, 1])*r_.uniform(.35, 1.7) if i < prominences*.6 else r_.uniform(0, 2*math.pi); hgt = r_.uniform(.055, .15); wdt = r_.uniform(.03, .075); lean = r_.uniform(-1.2, 1.2)
            for j in range(int(r_.integers(14, 26))):
                t = np.linspace(0, 1, 70); c0 = r_.uniform(-.8, .8)*wdt; w1 = wdt*r_.uniform(.25, 1.); h1 = hgt*r_.uniform(.3, 1.)*(1-.5*abs(c0)/wdt); fr = r_.uniform(1.5, 4); 
                if r_.random() < .55: aa_ = c0+w1*(t*2-1); hh = h1*np.sin(math.pi*t)**.75              # closed loop
                else: aa_ = c0+w1*.5*t**2*r_.choice([-1, 1]); hh = h1*1.15*t                             # jet, torn off at the top
                aa_ = aa_+lean*hh*.7+.006*np.sin(t*fr*6+j)+.003*np.sin(t*23+j*2); hh = hh-.012+.004*np.sin(t*17+j); rr = 1+hh
                loops.append(dict(pts=np.stack([cx+R*rr*np.cos(a0+aa_), cy+R*rr*np.sin(a0+aa_)], 1), width=np.full(70, r_.uniform(.006, .018)*R), power=r_.uniform(.3, 1.)*(.6+.4*np.sin(t*9+j)), taper=.12))
        limb = _strands(loops, W, H, ppcm, 1, .12, 1.7)[..., 0]*.34; limb = limb+soft(limb, .010*R*ppcm)*.45
        nz = noise(W, H, .05*R*ppcm, seed+5, 3, .55); limb += np.exp(-np.maximum(r-1, 0)/(.004+.007*nz))*np.exp(-(ang(th-da)/1.05)**4)*(.5+nz)*1.3
        limb *= (1-disc); k = np.clip(limb*1.5, 0, .97)[..., None]; E = E*(1-k)+limb[..., None]*(pc*1.7+.012)
    if diamond is not None:
        a0 = diamond/12*2*math.pi-math.pi/2; px, py = math.cos(a0)*1.0, math.sin(a0)*1.0; X_, Y_ = np.meshgrid(((np.arange(int(W/c_))+.5)*wc/int(W/c_)-cx)/R, ((np.arange(int(H/c_))+.5)*hc/int(H/c_)-cy)/R); X_, Y_ = X_.astype(np.float32), Y_.astype(np.float32); dx, dy = X_-px, Y_-py; d = np.hypot(dx, dy)/diamond_size; ph = np.arctan2(dy, dx)
        sp = np.zeros_like(d); 
        for j in range(6): sp += np.exp(-np.abs(np.sin(ph-a0-j*math.pi/6-.13))*d/.0045)*(.5+.5*math.sin(j*2.3+1)**2)
        dd = np.hypot(X_-px*1.025, Y_-py*1.025)/diamond_size; st = 16*np.exp(-(dd/.105)**2)+1.7*np.exp(-(dd/.20)**2)+.030/(dd*dd+.014)*np.exp(-dd*2.0)+.9*sp*np.exp(-d/.20)
        for j, (o, g_) in enumerate(((.13, .8), (.19, .35), (.245, .5), (-.12, .6), (-.17, .22), (.31, .16), (-.25, .10))):
            bx, by = X_-math.cos(a0+o), Y_-math.sin(a0+o); st += 5*g_*np.exp(-(bx*bx+by*by)/(.013+.012*g_)**2)
        st = np.maximum(cv2.resize(st.astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC), 0); dd = np.hypot(X-px*1.025, Y-py*1.025)/diamond_size
        st = (st*fall/(1+.012/np.maximum(st, 1e-6))).astype(np.float32); E += st[..., None]*np.float32([1., .965, .90])*1.05
    else: st = 0
    if fabric == 'light':
        Li = L*1.7+limb*.9+(np.minimum(st, 3)*(1-disc) if diamond is not None else 0); Li = Li**.8*1.7; return tint_shadow(Li, mix(color, tint, .75), mix(mix(color, tint, .8), '#05060c', .86), .96)
    if moon is None:
        out = emit(E*(1-disc)[..., None], cloth or '#000000'); return out
    out = emit(E*(1-disc)[..., None], cloth or '#000000'); mo = np.zeros((H, W, 3), np.float32); mo[:] = lin(moon)
    mo += (np.exp(-np.maximum(1-r, 0)/.02)*.012)[..., None]*lin(tint)
    if diamond is not None: mo += (9*np.exp(-(dd/.078)**2)+.02*np.exp(-(dd/.2)**2))[..., None]*np.float32([1., .965, .90])
    return _body_over(out, 1-np.exp(-mo), disc.astype(np.float32))

# ------------------------------------------------------------------ thermal camera
PALETTES = {
 'ironbow': ['#02000f', '#1c0459', '#5a0b8f', '#a3128a', '#dc2f55', '#f4692a', '#fca51c', '#fde04a', '#fffbe0'],
 'arctic': ['#02040f', '#0a1f6b', '#0f5fc4', '#18b4d8', '#7fe3d6', '#d8d6a0', '#f7b23c', '#ffe08a', '#fffdf2'],
 'whitehot': ['#060708', '#1c1f22', '#4a4e52', '#85898c', '#bfc2c2', '#f0efe9', '#ffffff'],
 'gilt': ['#070402', '#24130a', '#53301a', '#8a5a26', '#bf8a3c', '#e2bd70', '#f8e6b8', '#fffaf0'],
 'glacier': ['#020610', '#0a1c33', '#12405c', '#1f7488', '#5fb0b4', '#b4dcd6', '#f0fbf7', '#ffffff'],
 'infra': ['#07010a', '#3a0326', '#80063a', '#c91338', '#f0452e', '#ff8a5c', '#ffd0b8', '#fff6f0'],
 'acid': ['#030806', '#06302a', '#0a6b48', '#39a834', '#a8d820', '#f2f23c', '#fffde0']}
def heat_field(mask, ppcm, core_cm=1.6, spread_cm=.35, patch=.35, seed=2):
    """believable body heat from a silhouette: hot where it is thick, cooler at thin ends, blotchy, bleeding past its edge. Returns field 0..1."""
    H, W = mask.shape; d = np.maximum(sdf(mask)/ppcm, 0); t = 1-np.exp(-1.6*d/core_cm); t = soft(t.astype(np.float32), .22*core_cm*ppcm); n = noise(W, H, 2.6*core_cm*ppcm, seed, 3)-.5; n2 = noise(W, H, .7*core_cm*ppcm, seed+1, 2)-.5
    b = soft(mask, spread_cm*ppcm)*.62+soft(mask, spread_cm*3*ppcm)*.38; v = b*(.42+.58*t)*(1+patch*1.5*n+patch*.45*n2); return np.clip(v*(.95/max(float(v.max()), .05)), 0, 1).astype(np.float32)
def heat_map(field, ppcm, palette='ironbow', isotherms=7, line_mm=.35, line='dark', halo=.5, sensor_mm=0., noise_amt=.35, lo=.06, alpha=None, fabric='dark'):
    """thermal-camera picture of a field 0..1. palette = name in PALETTES or list of hexes. isotherms = contour count (0 none). sensor_mm > 0 shows the bolometer grid. lo = temperature that becomes transparent (use alpha=mask or 1 for a full rectangle)."""
    H, W = field.shape; q = np.asarray(field, np.float32)
    if halo: q = np.clip(q+halo*.35*(q-soft(q, .28*ppcm)), 0, 1)
    if sensor_mm: s_ = sensor_mm/10*ppcm; q = cv2.resize(cv2.resize(q, (max(2, round(W/s_)), max(2, round(H/s_))), interpolation=cv2.INTER_AREA), (W, H), interpolation=cv2.INTER_NEAREST if sensor_mm >= 1.2 else cv2.INTER_CUBIC)
    v = q
    if noise_amt:                                                    # sensor noise and faint row drift, in 0.3 mm cells
        c = .03*ppcm; gw, gh = max(2, round(W/c)), max(2, round(H/c)); r_ = rng(9); g = r_.normal(0, .010, (gh, gw))+r_.normal(0, .006, (gh, 1)); v = q+cv2.resize(g.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA if gw > W else cv2.INTER_LINEAR)*noise_amt*2
    st = PALETTES[palette] if isinstance(palette, str) else palette; lut = ramp(np.linspace(0, 1, 2048), st); rgb = lut[np.clip(v*2047, 0, 2047).astype(np.int32)]
    if isotherms:
        f = cv2.GaussianBlur(q, (0, 0), .13*ppcm); gy, gx = np.gradient(f*isotherms); gm = np.hypot(gx, gy)+1e-6; ph = f*isotherms; dist = np.abs(ph-np.round(ph))/gm; w = max(line_mm/20*ppcm, .3); a = np.clip(w-dist+.5, 0, 1)*np.clip(gm*ppcm/.12, 0, 1)*(np.round(ph) > 0)*min(1, w/.5)
        a = a[..., None]*.62; rgb = rgb*(1-a)+a*(rgb*.22 if line == 'dark' else 1-(1-rgb)*.25)
    out = np.empty((H, W, 4), np.float32); out[..., :3] = np.clip(rgb, 0, 1)
    if alpha is None: a = smoothstep(lo, lo+.16, q)
    else: a = np.broadcast_to(np.asarray(alpha, np.float32), (H, W))
    if fabric == 'light': a = smoothstep(lo, lo+.10, q) if alpha is None else a
    out[..., 3] = a; return out

# ------------------------------------------------------------------ airbrush
def _spray(D, ppcm, speckle, seed, spit=1.):
    """turn a paint density (0..1) into atomised paint: fine mist grain, droplets where the cone thins out, a few spits"""
    H, W = D.shape; D = np.clip(D, 0, 1); r_ = rng(seed)
    if not speckle: return D
    c = max(1., .016*ppcm); vis = min(1., .016*ppcm/1.0); gw, gh = -(-W//c), -(-H//c); g = r_.random((int(gh), int(gw)), dtype=np.float32); g = cv2.resize(g, (W, H), interpolation=cv2.INTER_CUBIC) if c > 1 else g[:H, :W]
    n = np.clip(g, .02, .98); th = smoothstep(n-.42, n+.42, D*1.02-.01+0); k = speckle*vis*.75*np.clip(4*D*(1-D), 0, 1)**.7; A = D*(1-k)+th*k
    # droplets by rejection sampling on the thin part of the cone
    P = np.clip(D, 0, 1)**.8*(1-D)**1.2; n_ = int(W*H/ppcm**2*420*speckle); u_ = np.random.default_rng(seed+101).random((n_, 4)); x = u_[:, 0]*W; y = u_[:, 1]*H; keep = u_[:, 2] < P[y.astype(int).clip(0, H-1), x.astype(int).clip(0, W-1)]*1.6; x, y = x[keep], y[keep]; rad = np.exp(math.log(.0085)+.42*_gauss(u_[keep, 3]))*ppcm; am = np.minimum(1, (rad/.55)**2); A = A.astype(np.float32); _splat(A, x, y, np.maximum(rad, .55), (am*.85).astype(np.float64), True)
    m = int(W*H/ppcm**2*2.2*speckle*spit); u_ = np.random.default_rng(seed+202).random((m, 4)); x = u_[:, 0]*W; y = u_[:, 1]*H; keep = u_[:, 2] < P[y.astype(int).clip(0, H-1), x.astype(int).clip(0, W-1)]*1.3; x, y = x[keep], y[keep]; rad = np.exp(math.log(.024)+.45*_gauss(u_[keep, 3]))*ppcm; _splat(A, x, y, np.maximum(rad, .55), np.minimum(1, (rad/.55)**2)*.9, True)
    A[A < .004] = 0; return np.clip(A, 0, 1)
def airbrush(mask, ppcm, color='#111111', softness_cm=.5, speckle=.6, edge='soft', coverage=1., seed=1):
    """spray a shape. edge='soft' freehand; 'stencil' crisp mask edge with paint thinning toward the middle; 'overspray' paint only OUTSIDE the shape (a stencil lifted off); 'under' leaks a little under a lifted stencil. color may be a hex or an HxWx3 picture."""
    H, W = mask.shape; sg = softness_cm*ppcm; mott = 1-.055*(noise(W, H, 2.4*ppcm, seed+2, 2)-.2)
    if edge == 'soft': D = soft(mask, sg*.6)*.7+soft(mask, sg*1.5)*.3
    elif edge == 'stencil': D = np.clip(soft(1-mask, sg)*1.75, 0, 1)*mask
    elif edge == 'overspray': D = np.clip(soft(mask, sg)*.75+soft(mask, sg*2.2)*.6, 0, 1)*(1-mask)
    elif edge == 'under': D = np.maximum(mask, soft(mask, sg*.5)*.8)*.92+soft(mask, sg*1.6)*.25
    else: raise ValueError(edge)
    A = _spray(D*mott*coverage, ppcm, speckle, seed)
    if edge == 'stencil': A = A*mask
    if edge == 'overspray': A = A*(1-mask)
    out = np.empty((H, W, 4), np.float32); out[..., :3] = hex2rgb(color) if isinstance(color, str) else color; out[..., 3] = A; return out
def airbrush_lines(paths, w_cm, h_cm, ppcm, color='#111111', width_cm=.5, speckle=.6, taper=.35, coverage=1., seed=1):
    """freehand airbrush strokes: soft dagger lines. paths: polylines in cm or dict(pts=, width=scalar or per-point cm, power=). taper = share of the length that thins at each end."""
    W, H = _px(w_cm, h_cm, ppcm); acc = _strands(paths, W, H, ppcm, width_cm*10, taper, 1.6)[..., 0]; D = 1-np.exp(-1.9*acc*coverage); D = soft(D, .02*ppcm); return ink(_spray(D, ppcm, speckle, seed), color)
def airbrush_fade(w_cm, h_cm, ppcm, stops, angle=90., speckle=.6, mask=None, seed=1):
    """sprayed colour blend. stops = [(pos 0..1, hex or None),...]; None = bare cloth. angle 90 runs top to bottom. Colours meet as crossing mists, not as a computed gradient."""
    W, H = _px(w_cm, h_cm, ppcm); X, Y = grid(W, H); a = math.radians(angle); c, s_ = math.cos(a), math.sin(a); t = (X*c+Y*s_)/(abs(W*c)+abs(H*s_))+.5; t = t+(noise(W, H, 6*ppcm, seed, 2)-.5)*.06; st = sorted(stops, key=lambda q: q[0]); out = blank(W, H)
    for i, (p, col) in enumerate(st):
        if col is None: continue
        D = np.ones_like(t)
        if i > 0: D *= smoothstep(st[i-1][0], p, t)
        for j in range(i+1, len(st)):
            if st[j][1] is None: D *= 1-smoothstep(st[j-1][0], st[j][0], t); break
        A = _spray(D, ppcm, speckle, seed+i*7, .5); over(out, ink(A if mask is None else A*mask, col))
    return out

# ------------------------------------------------------------------ long exposure
@nb.njit(fastmath=True, cache=True)
def _strand_fill(seg, col, acc, pw):
    H, W, C = acc.shape; cur = np.zeros((H, W), np.float32); own = np.full((H, W), -1, np.int32)
    for k in range(seg.shape[0]):
        x0, y0, x1, y1, w0, w1, i0, i1, pid = seg[k]; p = int(pid); dx = x1-x0; dy = y1-y0; L2 = dx*dx+dy*dy+1e-12; R = max(w0, w1)*2.6+1
        for y in range(max(0, int(min(y0, y1)-R)), min(H, int(max(y0, y1)+R)+2)):
            for x in range(max(0, int(min(x0, x1)-R)), min(W, int(max(x0, x1)+R)+2)):
                qx = x+.5-x0; qy = y+.5-y0; t = min(1., max(0., (qx*dx+qy*dy)/L2)); ex = qx-t*dx; ey = qy-t*dy; w = w0+(w1-w0)*t; u = math.sqrt(ex*ex+ey*ey)/w
                if u > 2.6: continue
                v = math.exp(-u**pw)*(i0+(i1-i0)*t)
                if own[y, x] != p:
                    if own[y, x] >= 0:
                        for c in range(C): acc[y, x, c] += cur[y, x]*col[own[y, x], c]
                    own[y, x] = p; cur[y, x] = v
                elif v > cur[y, x]: cur[y, x] = v
    for y in range(H):
        for x in range(W):
            if own[y, x] >= 0:
                for c in range(C): acc[y, x, c] += cur[y, x]*col[own[y, x], c]
def _strands(paths, W, H, ppcm, width_mm, taper, pw, colors=None):
    S = []; cols = []
    for i, q in enumerate(paths):
        q = q if isinstance(q, dict) else dict(pts=q); p = np.asarray(q['pts'], np.float64); n = len(p); w = np.broadcast_to(np.asarray(q.get('width', width_mm/10), np.float64), (n,)); g = np.broadcast_to(np.asarray(q.get('power', 1.), np.float64), (n,)); t = _resample(np.c_[p[:, :2], w, g], .06)
        if t[:, 2].max() > .16:                                                     # wide soft beams need far fewer segments
            ks = [0]; run = 0.
            for j in range(1, len(t)-1):
                run += .06
                if run >= max(.06, .4*t[j, 2]): ks.append(j); run = 0.
            t = t[ks+[len(t)-1]]
        m = len(t); s = np.r_[0, np.cumsum(np.hypot(*np.diff(t[:, :2], axis=0).T))]; sl = s[-1]
        tp = q.get('taper', taper); e = np.clip(np.minimum(s, sl-s)/max(sl*tp, 1e-6), 0, 1) if tp else np.ones(m); wpx = t[:, 2]*ppcm/2*(.25+.75*e if tp else 1); amp = t[:, 3]*e**.7
        if q.get('dash'): per, du = q['dash']; f = (s/per) % 1; amp = amp*smoothstep(0, .12, f)*(1-smoothstep(du, min(1, du+.12), f))
        we = np.maximum(wpx, .62); amp = amp*np.minimum(1, wpx/we); S.append(np.c_[t[:-1, :2]*ppcm, t[1:, :2]*ppcm, we[:-1], we[1:], amp[:-1], amp[1:], np.full(m-1, i)]); cols.append(colors[i] if colors is not None else [1.])
    acc = np.zeros((H, W, len(cols[0])), np.float32); _strand_fill(np.concatenate(S), np.asarray(cols, np.float32), acc, pw); return acc
def light_trails(paths, w_cm, h_cm, ppcm, colors='#ff2418', width_mm=1.2, power=1., halo=1., streak=.25, streak_angle=0., taper=.06, edge_cm=2.5, fabric='dark', cloth=None):
    """long-exposure lamps. paths: polylines in cm, or dict(pts=, color=, width=cm scalar/array, power=scalar/array, dash=(period_cm, duty), taper=). colors = hex or list cycled over paths. streak = anamorphic lens smear off the hottest parts. edge_cm = fade before the canvas edge (0 lets trails run off for a bleed print)."""
    W, H = _px(w_cm, h_cm, ppcm); cs = [colors] if isinstance(colors, str) else list(colors); C = []
    for i, q in enumerate(paths):
        c = lin(q['color'] if isinstance(q, dict) and q.get('color') else cs[i % len(cs)]); c = c/c.max(); C.append(c)
    A = _strands(paths, W, H, ppcm, width_mm, taper, 1.9, C)*power; m = A.max(-1, keepdims=True)
    m2 = np.minimum(m, 2.5); h_ = A/np.maximum(m, 1e-5); warm = np.clip(h_[..., :1]-h_[..., 2:3], 0, 1)*np.clip(1-2.2*h_[..., 1:2], 0, 1)*np.float32([0, .5, -.55])+1; E = A*2.1+m2**3*(1.15*h_**(.4+.8*np.clip(h_[..., 1:2]/.3, 0, 1))*warm+.13*m2)                          # overexposed core rolls to white
    B = np.minimum(A, 4); g = soft(B, .06*ppcm)*.30+soft(B, .20*ppcm)*.24+soft(B, .65*ppcm)*.20+soft(B, 1.9*ppcm)*.12
    if streak:
        hot = np.maximum(B-1.1, 0); f = max(1, int(ppcm*.02)); h = cv2.resize(hot, (max(2, W//f), max(2, H//f)), interpolation=cv2.INTER_AREA) if f > 1 else hot; M = cv2.getRotationMatrix2D((h.shape[1]/2, h.shape[0]/2), streak_angle, 1); h = cv2.warpAffine(h, M, (h.shape[1], h.shape[0])) if streak_angle else h; q = ppcm/f
        z = cv2.GaussianBlur(h, (0, 0), sigmaX=1.1*q, sigmaY=max(.4, .012*q), borderType=cv2.BORDER_CONSTANT)*.6+cv2.GaussianBlur(h, (0, 0), sigmaX=2.8*q, sigmaY=max(.4, .02*q), borderType=cv2.BORDER_CONSTANT)*.6
        z = cv2.warpAffine(z, cv2.invertAffineTransform(M), (h.shape[1], h.shape[0])) if streak_angle else z; g += cv2.resize(z, (W, H), interpolation=cv2.INTER_LINEAR)*streak*2.
    g = g*halo; g /= (1+.02/np.maximum(g.max(-1, keepdims=True), 1e-6))
    if edge_cm: g = _vignette(g, edge_cm*ppcm, 0); E = _vignette(E, edge_cm*ppcm, 0)
    if fabric == 'light':
        T = E*.8+g*.55; hue = T/np.maximum(T.max(-1, keepdims=True), 1e-5); out = tint_shadow(T.max(-1), '#808080', strength=.97); k = smoothstep(1.2, 4., m[..., 0])[..., None]; c = np.clip(hue, 0, 1)**.4545; lum = (c@np.float32([.3, .59, .11]))[..., None]; c = c*np.minimum(1, .52/np.maximum(lum, .05)); ne = smoothstep(.25, .62, hue.min(-1))[..., None]; c = c*(1-ne)+hex2rgb('#18203a')*ne; out[..., :3] = c*(1-k)+(1-(1-c)*.10)*k; return out
    return emit(E+g, cloth or '#000000')
def highway(w_cm, h_cm, cars=16, bend=1., horizon=.24, vanish=.60, seed=4, near=2.4, away='#ff2212', toward='#fff0d2', signal='#ff7208'):
    """ready-made light_trails paths: a two-way night road seen from a bridge. bend = curve strength (sign = direction), horizon/vanish = where the road ends (0..1 of canvas)."""
    r_ = rng(seed); z = np.geomspace(near*.55, 420, 460); F = h_cm*(1-horizon)*near/5.2; curve = bend*(z**1.6/95-9*(1-np.exp(-(z/45)**2))); hill = .9*np.clip((z-18)/90, 0, 1)**1.5; out = []
    def add(lx, ht, col, wd, pw, **k):
        x = w_cm*vanish+F*(lx+curve-curve[0]*0)/z; y = h_cm*horizon+F*(5.2-ht-hill)/z; ok = (x > -w_cm*.3) & (x < 1.3*w_cm) & (y < 1.45*h_cm); p = np.stack([x, y], 1)[ok]
        if len(p) > 8: out.append(dict(pts=p, color=col, width=np.maximum(F*wd/z, .016)[ok], power=(pw*(.55+.45*np.clip(z/30, 0, 1)))[ok] if np.isscalar(pw) else pw[ok], taper=0, **k))
    for i in range(cars):
        aw = i % 2 == 0; lane = (3.4 if aw else -3.4)+(r_.integers(0, 2)*3.3 if aw else -r_.integers(0, 2)*3.3); drift = lane+r_.normal(0, .28)+.35*np.sin(z/r_.uniform(35, 90)+r_.uniform(0, 6))*np.clip(z/20, 0, 1); tr = r_.uniform(.66, .84); hh = r_.uniform(.62, .95); col = away if aw else toward; b = r_.uniform(.45, 1.7)*(1+.12*np.sin(z/7+i)+.10*np.sin(z/2.7+i*2))
        if not aw: col = rgb2hex(mix(toward, '#cfe4ff', r_.random()*.8))
        for sd in (-1, 1): add(drift+sd*tr, hh, col, r_.uniform(.055, .10), b*(1.25 if not aw else .95)*r_.uniform(.8, 1.1))
        if aw and r_.random() < .4: add(drift, hh+.5, col, .035, .5*b)
        if r_.random() < .22: add(drift+tr*1.25*(1 if aw else -1), hh+.05, signal, .06, 1.1*np.where((np.log(z)*3.2) % 1 < .5, 1., .0))
        if r_.random() < .16:
            for sd in (-1, 1): add(drift+sd*1.15, 3.1, signal if aw else '#fff6e6', .045, .55*b)
    return out

# ------------------------------------------------------------------ glass: bokeh and flare
def _poly_r(X, Y, blades, rot, rnd):
    """radius-like distance of a bladed iris (1 = edge); rnd 0 straight blades, 1 circle"""
    r = np.hypot(X, Y)
    if not blades: return r
    a = math.pi/blades; t = np.mod(np.arctan2(Y, X)+rot, 2*a)-a; p = r*np.cos(t)/math.cos(a)*math.cos(a); return p*(1-rnd)/math.cos(a)*math.cos(a)+r*rnd
def bokeh(w_cm, h_cm, ppcm, n=70, size_cm=(.25, 3.4), colors=('#ffa040', '#ff4a20', '#ffd08a', '#5a96ff'), points=None, blades=12, brightness=1., cat_eye=.5, band=None, fabric='dark', cloth=None, seed=3):
    """out-of-focus lights through a twelve-blade iris. points = [(x_cm, y_cm, diameter_cm, hex)] to place them yourself; band=(y0,y1) in 0..1 keeps random ones in a strip."""
    W, H = _px(w_cm, h_cm, ppcm); r_ = rng(seed); E = np.zeros((H, W, 3), np.float32)
    if points is None:
        points = []; b = band or (0, 1)
        for i in range(n): d = size_cm[0]+(size_cm[1]-size_cm[0])*r_.random()**2.4; points.append((r_.uniform(d*.6, w_cm-d*.6), np.clip(h_cm*r_.uniform(*b), d*.6, h_cm-d*.6), d, colors[r_.choice(len(colors), p=np.arange(len(colors), 0, -1)/sum(range(len(colors)+1)))]))
    nz = noise(512, 512, 60, seed, 4); big = max(p[2] for p in points)
    for k, (x, y, d, c) in enumerate(points):
        R = d/2*ppcm; m = int(R*1.12+3); x0, y0 = int(x*ppcm)-m, int(y*ppcm)-m; X, Y = np.meshgrid((np.arange(2*m)+.5+x0-x*ppcm)/R, (np.arange(2*m)+.5+y0-y*ppcm)/R); q = _poly_r(X, Y, blades, .13, .35); ofx, ofy = (x/w_cm-.5)*cat_eye, (y/h_cm-.5)*cat_eye; q = np.maximum(q, np.hypot(X+ofx, Y+ofy)/1.06); es = max(1., .05*R+.012*ppcm)
        a = np.clip((1-q)*R/es+.5, 0, 1); a = a*a*(3-2*a); hue = lin(c)/lin(c).max(); rim = np.exp(-((q-.945)/.030)**2); rim2 = np.exp(-((q-.985)/.022)**2); on_ = .045*np.cos(q*42)*np.exp(-q*1.2); t = nz[(np.abs(Y*90+k*37)).astype(int) % 512, (np.abs(X*90+k*61)).astype(int) % 512]
        lv = brightness*(.34+1.3*r_.random()**2)*(big/d)**.55; dr = X*math.cos(k*2.4)+Y*math.sin(k*2.4); rim = rim*np.clip(.55+.75*dr, .1, 1.3); e = ((.42+.42*q**2.5+on_*1.3+.30*(t-.5))*(1+.38*dr))[..., None]*hue+rim[..., None]*(hue*.55+.10)+(rim2*.5)[..., None]*hue*np.float32([.7, .15, .35]); e = e*(a*lv)[..., None]
        ya, yb, xa, xb = max(y0, 0), min(y0+2*m, H), max(x0, 0), min(x0+2*m, W)
        if yb > ya and xb > xa: E[ya:yb, xa:xb] += e[ya-y0:yb-y0, xa-x0:xb-x0].astype(np.float32)
    g = _vignette(soft(E, .5*ppcm)*.10, .6*ppcm, .02)
    if fabric == 'light': T = E+g; out = tint_shadow(T.max(-1)*1.3, '#808080', strength=.8); c = np.clip(T/np.maximum(T.max(-1, keepdims=True), 1e-5), 0, 1)**.4545; c = c*c; out[..., :3] = c*np.minimum(1, .60/np.maximum(c@np.float32([.3, .59, .11]), .05))[..., None]; return out
    return emit(E+g, cloth or '#000000')
def lens_flare(w_cm, h_cm, ppcm, src=(6, 6), axis=None, color='#fff1d6', size=1., ghosts=6, ghost_level=.5, spikes=12, ring=.4, fabric='dark', cloth=None, seed=2):
    """one hard lamp seen through real glass: overexposed core, iris star (even blade count = that many spikes), faint coated-lens ghosts strung through the optical axis. src and axis in cm (axis default = canvas centre)."""
    FW, FH = _px(w_cm, h_cm, ppcm); full_pp = ppcm; ppcm = min(ppcm, 56); W, H = _px(w_cm, h_cm, ppcm); X, Y = grid(W, H, ppcm, False); ax = axis or (w_cm/2, h_cm/2); dx, dy = X-src[0], Y-src[1]; d = np.hypot(dx, dy)/size; ph = np.arctan2(dy, dx); r_ = rng(seed); c = lin(color)
    v = 18*np.exp(-(d/.26)**2)+2.2*np.exp(-(d/.62)**2)+.22/(d*d+.14)*np.exp(-d/3.0); E = v[..., None]*(c*.72+.28*np.exp(-d/.5)[..., None])
    if spikes:
        for j in range(spikes//2 if spikes % 2 == 0 else spikes):
            a = j*2*math.pi/spikes*(1 if spikes % 2 else 1)+.21; u = dx*math.cos(a)+dy*math.sin(a); t = np.abs(-dx*math.sin(a)+dy*math.cos(a))/size; u = np.abs(u)/size if spikes % 2 == 0 else np.maximum(u, 0)/size; ln = r_.uniform(.75, 1.5); w = .012+.030*np.exp(-u/.3)
            e = 3.2*np.exp(-t/w)*np.exp(-u/(.62*ln))*(.8+.2*np.sin(u*26)*np.exp(-u/1.5)); E += e[..., None]*(c+np.stack([.10*np.clip(u-.6, 0, 1), 0*u, .12*np.clip(.7-u, 0, 1)], -1))
    vx, vy = ax[0]-src[0], ax[1]-src[1]; tints = [lin(h) for h in ('#7fe0b0', '#c070ff', '#ffb060', '#6aa8ff', '#ff7a8a', '#9ff0ff', '#ffe08a')]; ks = [.55, 1.32, 1.62, 1.86, .78, 2.12, 2.3]; rs = [.32, .75, .22, 1.45, .16, .5, .95]
    for i in range(min(ghosts, 7)):
        gx, gy, rr = src[0]+vx*ks[i], src[1]+vy*ks[i], rs[i]*size*r_.uniform(.85, 1.15); q = _poly_r((X-gx)/rr, (Y-gy)/rr, 12, .21, .15); q2 = _poly_r((X-gx-.02*vx*rr*.3)/rr, (Y-gy-.02*vy*rr*.3)/rr, 12, .21, .15); ed = lambda q_: smoothstep(0, .07, 1-q_); lv = .12*ghost_level*(1.6-.5*min(rr/size, 1.6)); E += (ed(q)*(.55+.6*q**3)*lv)[..., None]*tints[i]+(ed(q2)*q2**8*lv*.9)[..., None]*tints[(i+2) % 7]
    if ring:
        R0 = 3.1*size; g = (d*size-R0)/(.16*size); arc = .5+.5*np.cos(ph-math.atan2(vy, vx)); E += (np.stack([np.exp(-(g-.8)**2), np.exp(-g**2), np.exp(-(g+.8)**2)], -1)*(arc**3*.05*ring)[..., None])
    E = _vignette(E.astype(np.float32), 1.5*ppcm, .012); E = E if (FW, FH) == (W, H) else np.maximum(cv2.resize(E, (FW, FH), interpolation=cv2.INTER_CUBIC), 0)
    if fabric == 'light': return tint_shadow(E, color, strength=.8)
    return emit(E, cloth or '#000000')

# ------------------------------------------------------------------ x-ray
def thickness(mask, ppcm, depth_mm=6., round_mm=None, wall_mm=None):
    """depth map (mm of material along the beam) from a silhouette. round_mm = edge radius (default fully round = tube or pebble, 0 = flat plate). wall_mm = hollow shell with that wall."""
    if round_mm == 0: return mask*depth_mm
    d = np.maximum(sdf(mask)/ppcm*10+.0, 0); R = round_mm or max(float(d.max()), .1); f = lambda v: np.sqrt(np.clip(1-(1-np.clip(v/R, 0, 1))**2, 0, 1)); t = depth_mm*f(d)
    if wall_mm: Ri = max(R-wall_mm, .1); t = t-np.maximum(depth_mm-2*wall_mm, 0)*np.sqrt(np.clip(1-(1-np.clip((d-wall_mm)/Ri, 0, 1))**2, 0, 1))*(d > wall_mm)
    return (np.clip(t, 0, None)*np.clip(mask*2, 0, 1)).astype(np.float32)
def xray(maps, ppcm, tones=('#06121c', '#1d4a66', '#6fa9c4', '#d6ecf3', '#ffffff'), exposure=1., blur_mm=.25, scatter=.12, grain_amt=.5, film=0., fabric='dark', seed=1):
    """radiograph. maps = one thickness map in mm or [(map, density)...]: flesh .02, bone .08, glass .10, steel .28, gold .8. Dense = white. film > 0 lays the shape in a faint fogged halo. fabric='light' prints dense = dark."""
    if not isinstance(maps, (list, tuple)): maps = [(maps, .1)]
    t = sum(np.asarray(m, np.float32)*mu for m, mu in maps)*exposure; H, W = t.shape; t = cv2.GaussianBlur(t, (0, 0), max(.3, blur_mm/20*ppcm)); T = np.exp(-t); D = 1-T; D = D*(1-scatter)+scatter*soft(D, .5*ppcm)*.8 if scatter else D
    if film: D = np.maximum(D, film*np.clip(soft((t > .02).astype(np.float32), .8*ppcm)*1.4, 0, 1)*.25)
    if grain_amt:
        c = .022*ppcm; gw, gh = max(2, round(W/max(c, 1))), max(2, round(H/max(c, 1))); g = rng(seed).normal(0, 1, (gh, gw)).astype(np.float32); g = cv2.GaussianBlur(cv2.resize(g, (W, H), interpolation=cv2.INTER_LINEAR), (0, 0), max(.4, .4*c)); g /= g.std()+1e-6; D = D+g*.030*grain_amt*min(1, c**.5)*np.sqrt(np.clip(D, 0, 1))*(1.15-D)
    D = np.clip(D, 0, 1); a = smoothstep(.015, .42, D); q = np.clip(D, 0, 1)**1.15
    st = list(tones) if fabric == 'dark' else ['#8fb0c4', '#4d7690', '#1f4257', '#0b1c28', '#04090d']
    return tone(q, st, np.clip(a, 0, 1).astype(np.float32))

# ------------------------------------------------------------------ haze
def haze_rays(w_cm, h_cm, ppcm, src=(None, -2.), color='#ffb85a', occluder=None, length_cm=None, rays=1., spread=None, aim=90., haze=.5, dust=.5, level=1., fabric='dark', cloth=None, seed=6):
    """shafts of sun in smoke. src = lamp in cm (may lie off canvas). Without occluder: free rays; spread = cone width in degrees around `aim` (90 = straight down). occluder = mask HxW of what blocks the light: rays pour through its gaps (gothic tracery, lettering)."""
    W, H = _px(w_cm, h_cm, ppcm); sx = w_cm/2 if src[0] is None else src[0]; sy = src[1]; f = max(1, int(ppcm/30)); w, h = -(-W//f), -(-H//f); q = ppcm*w/W; X, Y = np.meshgrid((np.arange(w)+.5)/q, (np.arange(h)+.5)/q); X = X.astype(np.float32); Y = Y.astype(np.float32); dx, dy = X-sx, Y-sy; r = np.hypot(dx, dy); th = np.arctan2(dy, dx); Lc = length_cm or .9*float(r.max())
    if occluder is None:
        n = 4096; T = np.zeros(n, np.float32); r_ = rng(seed)
        for k, am in ((40, 1.), (95, .8), (230, .55), (610, .32)): T += am*(np.interp(np.arange(n)/n*k, np.arange(k+1), np.r_[(v := r_.random(k)), v[:1]])-.5)
        T = T/T.std(); fine = cv2.GaussianBlur(np.r_[T, T, T][None], (0, 0), 6)[0][n:2*n]; crs = cv2.GaussianBlur(np.r_[T, T, T][None], (0, 0), 30)[0][n:2*n]; crs = crs/crs.std()
        ix = (th/(2*math.pi) % 1)*(n-1); k = np.clip(r/Lc, 0, 1); z = np.zeros_like(ix); v = cv2.remap(fine[None], ix, z, cv2.INTER_LINEAR)*(1-k)+cv2.remap(crs[None], ix, z, cv2.INTER_LINEAR)*k; S = np.clip(.42+.42*rays*v, 0, None)**1.5
    else:
        o = 1-cv2.resize(np.asarray(occluder, np.float32), (w, h), interpolation=cv2.INTER_AREA); S = o; n = 7; reach = .78; c_ = 4.2                       # radial smear by repeated halving: 2^7 samples along each ray
        for i in range(n):
            k = 1-reach/2**(i+1); S = .5*(S+math.exp(-c_/2**(i+1))*cv2.remap(S, ((sx+dx*k)*q-.5), ((sy+dy*k)*q-.5), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT))
        S = S*4.6
    fall = np.exp(-(r/Lc)*2.2)*(1-smoothstep(.62*Lc, 1.05*Lc, r))
    if spread: a = np.abs((np.degrees(th)-aim+180) % 360-180); fall = fall*(1-smoothstep(spread*.28, spread*.5, a))
    hz = 1+haze*1.5*(noise(w, h, 5*q, seed+1, 5, .55)-.5)*np.clip(r/Lc*2, .3, 1); L = S*fall*hz*(1.7 if occluder is None else 1.15); L = _vignette(L.astype(np.float32), 1.6*q, .03); L = np.maximum(cv2.resize(L, (W, H), interpolation=cv2.INTER_CUBIC), 0) if f > 1 else L
    if occluder is not None: gap = 1-np.asarray(occluder, np.float32); L = np.maximum(L*(1-.0*gap), gap*(2.4*cv2.resize(fall.astype(np.float32), (W, H))+.55))
    if dust: L = L*(1+_motes(W, H, ppcm, int(w_cm*h_cm*.5*dust), seed+2)*2.2)
    if fabric == 'light': return tint_shadow(L*1.2, color, strength=.7)
    k = np.clip(L*.8, 0, 1)[..., None]; E = L[..., None]*(lin(color)**1.25*(1-k*.4)+k*.4)*level; return emit(E, cloth or '#000000')

# ------------------------------------------------------------------ luminous paint
def lume(mask, ppcm, color='#6dffc0', state='dark', paste='#ece7cf', charge=1., halo_cm=.35, grit=.5, dome_mm=.5, fabric='dark', cloth=None, seed=8):
    """watch lume. state='dark': glowing, thicker (brighter) in the middle, granular, soft halo. state='day': the same marker as creamy domed paste. Print one shirt with 'day' and it matches its glow-ink twin."""
    H, W = mask.shape; d = np.maximum(sdf(mask)/ppcm*10, 0); u = np.clip(d/max(dome_mm, .05), 0, 1); hgt = np.sqrt(np.clip(1-(1-u)**2, 0, 1)); c = .018*ppcm; gr = noise(W, H, max(1., c*1.6), seed, 2)-.5; gr *= min(1., c*1.6/1.2); cl = noise(W, H, .25*ppcm, seed+1, 3)-.5; hue = lin(color)/lin(color).max()
    if state == 'day':
        z = cv2.GaussianBlur((hgt*dome_mm/10*ppcm).astype(np.float32), (0, 0), max(.5, .012*ppcm))+gr*grit*.012*ppcm*1.2; gx, gy = cv2.Sobel(z, -1, 1, 0)/8, cv2.Sobel(z, -1, 0, 1)/8; nl = 1/np.sqrt(1+gx*gx+gy*gy); sh = np.clip((gx*.45+gy*.55+.75)*nl, 0, 1.4)/.75; b = lin(paste)*(1-.10)+hue*.05; col = b*(np.clip(sh, .25, 1.35)*(1+cl*.10+gr*grit*.25))[..., None]
        s_ = .035*ppcm; out = shadow(mask, s_, s_*1.3, .03*ppcm, '#000000', .45); out[..., 3] *= 1-mask*.0; return _body_over(out, np.clip(col, 0, 1), mask)
    lv = (.50+.62*hgt)*(1+cl*.30)*(1+gr*grit*.9)*charge; E = (lv*mask)[..., None]*hue*1.55+(np.clip(lv-.55, 0, 1)*mask*.55)[..., None]*(hue*.4+.6)
    M = (mask*charge).astype(np.float32); g = soft(M, .22*halo_cm*ppcm)*.30+soft(M, .7*halo_cm*ppcm)*.28+soft(M, 2.*halo_cm*ppcm)*.16; g /= (1+.02/np.maximum(g, 1e-6)); g = _vignette(g, halo_cm*ppcm, 0)
    if fabric == 'light': out = tint_shadow(g, color, strength=.6); return _body_over(out, 1-np.exp(-E*1.1), mask)
    out = emit(g[..., None]*hue, cloth or '#000000'); return _body_over(out, 1-np.exp(-(E+g[..., None]*hue*.4)), mask)
