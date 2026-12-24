"""TWELVE FRAMES: one hurdler built from bone, muscle and cloth, posed by hand on twelve frames, ray-marched. Metres. X = direction of travel, Y up, Z towards the lens (runner's right)."""
import numpy as np, math, os, hashlib
from numba import njit
from scipy.interpolate import CubicSpline
D = os.path.dirname(os.path.abspath(__file__)); C = D+'/cache'; YAW = math.radians(20)
#        X     y     lean  R:H   K    A    ft   L:H   K    A    ft   aR:S  E    aL:S  E
KEY = np.array([
 (-2.68, None,  12,   -27,  12,  2, 38,   58, 100,  2,  0,    52,  84,  -58,  72),
 (-2.26, 1.00,  11,    -6, 112,  2, 20,   30,  26,  2,  5,     4,  92,   -8,  90),
 (-1.76, None,  15,    92, 104,  3,  0,  -27,   4,  2, 48,   -52,  70,   78,  52),
 (-1.06, 1.23,  33,   101,  40,  4,  5,  -44,  38, 12, 45,   -58,  82,  108,  14),
 (-0.30, 1.33,  47,    88,   9,  4,  8,   -8,  86, 58, 20,   -46,  98,  101,  12),
 ( 0.52, 1.24,  42,    49,   7,  3, 22,   50, 112, 60, 10,     2, 100,   40,  62),
 ( 1.17, None,  24,     9,   5,  2, 36,   86, 108, 22,  5,    50,  84,  -34,  84),
 ( 1.66, None,  17,   -33,  14,  2, 44,   64,  76,  5,  0,    58,  82,  -60,  70),
 ( 2.16, None,  14,    12, 124,  2, 20,    6,  24,  2,  2,    -2,  92,    0,  92),
 ( 2.68, None,  13,    76,  98,  2,  0,  -31,   8,  2, 46,   -60,  68,   60,  86),
 ( 3.22, 0.985, 11,    27,  24,  2,  4,  -12, 116,  2, 20,   -10,  94,    8,  92),
 ( 3.92, None,  10,   -31,   6,  2, 48,   84, 104,  2,  0,    66,  88,  -62,  66)], dtype=object)
_T = np.arange(1, 13)
_pin = np.array([k is None for k in KEY[:, 1]]); _K = KEY.copy(); _K[_pin, 1] = .95; _K = _K.astype(float)
_sp = CubicSpline(_T, np.delete(_K, 1, 1)); 
n_ = lambda v: v/np.linalg.norm(v)
def sag(a, ab, side): a, ab = math.radians(a), math.radians(ab); return np.array([math.sin(a)*math.cos(ab), -math.cos(a)*math.cos(ab), side*math.sin(ab)])
def rotax(v, ax, a): c, s = math.cos(a), math.sin(a); return v*c+np.cross(ax, v)*s+ax*np.dot(ax, v)*(1-c)
def joints(t, y=None):
    p = _sp(t); X, T = p[0], p[1]; r = math.radians(T); u = np.array([math.sin(r), math.cos(r), 0]); f = np.array([math.cos(r), -math.sin(r), 0]); s = np.array([0, 0, 1.]); J = dict(u=u, f=f)
    legs = dict(R=(p[2:6], 1), L=(p[6:10], -1)); arms = dict(R=(p[10:12], 1), L=(p[12:14], -1)); P = np.array([X, 0, 0]); tw = math.radians(np.clip((arms['R'][0][0]-arms['L'][0][0])*.17, -24, 24)); hp = math.radians(np.clip((legs['R'][0][0]-legs['L'][0][0])*.10, -13, 13))
    J['pel'] = P; hs = rotax(s, np.array([0, 1., 0]), 0)+0; hs = n_(np.array([math.sin(hp), 0, math.cos(hp)])); ss = n_(s*math.cos(tw)+f*math.sin(tw)); J['hs'] = hs; J['ss'] = ss; ju = n_(np.array([math.sin(r*.55), math.cos(r*.55), 0])); J['pu'] = ju
    for k, ((H, Kn, A, ft), sd) in legs.items():
        h = P+hs*sd*.088-ju*.03; d1 = sag(H, A, sd); d2 = sag(H-Kn, A*(.12 if A > 10 else .3), sd); kn = h+d1*.435; an = kn+d2*.425; fa = H-Kn+92-ft; fd = sag(fa, 4, sd); up = n_(-d2-np.dot(-d2, fd)*fd); toe = an+fd*.165-up*.05; heel = an-fd*.055-up*.052
        J[k] = dict(h=h, k=kn, a=an, d1=d1, d2=d2, fd=fd, up=up, toe=toe, heel=heel, tip=toe+fd*.06+up*.012, sd=sd)
    ch = P+ju*.20+u*.10; J['chest'] = ch+u*.12; J['neck'] = nb = ch+u*.285-f*.012; hr = r*.35; hu = np.array([math.sin(hr), math.cos(hr), 0]); hf = np.array([math.cos(hr), -math.sin(hr), 0]); J['hu'], J['hf'] = hu, hf; J['head'] = nb+n_(u+hu)*.082+hu*.115+hf*.035
    for k, ((S, E), sd) in arms.items():
        sh = nb-u*.055+ss*sd*.183; a1 = sag(S, 15 if abs(S) < 80 else 6, sd); a2 = sag(S+E, -14 if E > 40 else 2, sd); el = sh+a1*.295; wr = el+a2*.255; J['a'+k] = dict(s=sh, e=el, w=wr, d1=a1, d2=a2, sd=sd)
    i = min(11, max(0, int(round(t))-1)); lo = min(min(J[k][q][1]-(.030 if q != 'tip' else .02) for q in ('toe', 'heel', 'tip')) for k in 'RL')
    if y is None: y = _ypel(t)
    J['P'] = np.array([0, y, 0]); return J
_yk = None
def _ypel(t):
    global _yk
    if _yk is None:
        ys = []
        for i in range(12):
            if _pin[i]: J = joints(i+1, 0.); ys.append(-min(min(J[k][q][1]-(.030 if q != 'tip' else .02) for q in ('toe', 'heel', 'tip')) for k in 'RL'))
            else: ys.append(KEY[i, 1])
        _yk = CubicSpline(_T, ys); print('pelvis', np.round(ys, 2))
    return float(_yk(t))
SKIN, VEST, SHORT, SHOE, HAIR, BIB = range(6)
def body(t):
    """prims: kind, ax ay az, bx by bz, ra, rb, k, mat, + frame for ellipsoids"""
    J = joints(t); off = J['P']; O = []
    def cone(a, b, ra, rb, k=.02, m=SKIN): a = a+off; b = b+off; O.append([0, *a, *b, ra, rb, k, m, *([0]*9)])
    def ell(c, e1, e2, r1, r2, r3, k=.02, m=SKIN): c = c+off; e1 = n_(e1); e2 = n_(e2-np.dot(e2, e1)*e1); e3 = np.cross(e1, e2); O.append([1, *c, 0, 0, 0, r1, r2, k, m, r3, *e1, *e2, 0, 0]); O[-1] = O[-1][:20]
    u, f, ss, hs, pu = J['u'], J['f'], J['ss'], J['hs'], J['pu']; P = J['pel']; nb = J['neck']; ch = J['chest']; s0 = np.array([0, 0, 1.])
    # trunk
    ell(P+pu*.02, pu, hs, .125, .150, .108, .05, SHORT); ell(P+pu*.15, u+pu, ss+hs, .15, .128, .092, .06, VEST); ell(ch-u*.02+f*.006, u, ss, .205, .158, .112, .06, VEST)
    for sd in (1, -1):
        ell(ch+u*.062+f*.060+ss*sd*.07, ss*sd+u*.25, u, .088, .070, .034, .045, VEST); ell(ch-u*.03-f*.055+ss*sd*.088, u+ss*sd*.25, ss, .150, .058, .046, .04, VEST)      # pec, lat
        cone(nb+u*.045-f*.012+ss*sd*.028, nb-u*.022-f*.016+ss*sd*.125, .044, .046, .04, SKIN)                                       # trapezius
        ell(P-pu*.045-f*.070+hs*sd*.075, pu, hs, .105, .080, .078, .04, SHORT)                                                    # glute
    cone(nb-u*.03-f*.004, J['head']-J['hu']*.05-J['hf']*.018, .074, .060, .035); hd, hu, hf = J['head'], J['hu'], J['hf']
    ell(hd+hu*.034-hf*.022, hf-hu*.22, hu, .097, .082, .0755, .012, HAIR); ell(hd-hu*.012+hf*.012, hu*1+hf*.12, hf, .108, .078, .068, .012); cone(hd-hu*.085+hf*.052+0, hd-hu*.045-hf*.03, .030, .042, .035); cone(hd+hu*.012+hf*.088, hd-hu*.022+hf*.100, .009, .013, .02)
    for sd in (1, -1): ell(hd-hu*.012-hf*.012+s0*sd*.069, hu+hf*-.15, hf, .031, .018, .009, .006)
    # legs
    for k in 'RL':
        L = J[k]; h, kn, an, d1, d2, sd = L['h'], L['k'], L['a'], L['d1'], L['d2'], L['sd']; bend = d1-d2; fr = bend-np.dot(bend, d1)*d1; fr = n_(fr) if np.linalg.norm(fr) > .06 else n_(np.cross(np.array([0, 0, 1.]), d1)); fr0 = n_(np.cross(np.array([0, 0, 1.]), d1)); fr = n_(fr+.35*fr0*(1 if np.dot(fr, fr0) > -.2 else 0)); lt = n_(np.cross(d1, fr))*1.; lt = lt if np.dot(lt, hs)*sd > 0 or abs(np.dot(lt, hs)) < .2 else -lt
        l1, l2 = .435, .425; cone(h, kn, .086, .051, .03); ell(h+d1*l1*.42+fr*.046, d1, fr, .185, .056, .064, .022); ell(h+d1*l1*.74+fr*.022-lt*.032, d1, fr, .082, .042, .034, .014); ell(h+d1*l1*.52+fr*.020+lt*.044, d1, fr, .170, .056, .040, .016); ell(h+d1*l1*.50-fr*.046+lt*.010, d1, fr, .185, .046, .050, .02); cone(h+d1*l1*.6-fr*.04+lt*.022, kn-fr*.026+lt*.028+d2*.02, .026, .012, .016)
        ell(kn+fr*.022+d1*.004, d1, lt, .040, .034, .034, .02); f2 = bend-np.dot(bend, d2)*d2; f2 = n_(f2) if np.linalg.norm(f2) > .06 else n_(np.cross(np.array([0, 0, 1.]), d2)); f20 = n_(np.cross(np.array([0, 0, 1.]), d2)); f2 = n_(f2+.35*f20*(1 if np.dot(f2, f20) > -.2 else 0)); l_ = n_(np.cross(d2, f2)); l_ = l_ if np.dot(l_, lt) > 0 else -l_
        cone(kn, an, .049, .032, .025); cone(kn+d2*.03+f2*.014, kn+d2*l2*.7+f2*.007, .037, .026, .02); ell(kn+d2*l2*.32-f2*.036-l_*.020, d2, f2, .125, .044, .036, .012); ell(kn+d2*l2*.27-f2*.034+l_*.022, d2, f2, .110, .040, .034, .012); ell(kn+d2*l2*.5-f2*.016, d2, f2, .15, .036, .046, .02); cone(kn+d2*l2*.4-f2*.012, an-f2*.022, .030, .013, .025); ell(an+l_*.026, d2, f2, .018, .016, .012, .01); ell(an-l_*.026-d2*.008, d2, f2, .018, .017, .012, .01)
        fd, up, toe, heel = L['fd'], L['up'], L['toe'], L['heel']; cone(an+d2*.012, heel+up*.022, .036, .036, .02, SHOE); cone(heel+up*.012, toe-fd*.015+up*.006, .034, .034, .02, SHOE); cone(an+fd*.045-up*.012, toe-fd*.02+up*.004, .034, .029, .02, SHOE); ell(toe+fd*.02, fd, np.cross(fd, up), .058, .044, .029, .02, SHOE); cone(heel-up*.012, toe-up*.012, .024, .026, .006, SHOE); cone(an-d2*.035, an-d2*.005, .036, .037, .004, SHOE)
        cone(h-d1*.02, h+d1*.200+fr*.010, .106, .1005, .025, SHORT); cone(h-fr*.035, h+d1*.195-fr*.028, .084, .080, .02, SHORT)
        # arms
        A = J['a'+k]; sh, el, wr, a1, a2 = A['s'], A['e'], A['w'], A['d1'], A['d2']; b = a2-np.dot(a2, a1)*a1; b = n_(b) if np.linalg.norm(b) > .08 else n_(np.cross(np.array([0, 0, 1.]), a1)); sl = ss*sd
        ell(sh+a1*.030+sl*.012, a1, sl, .096, .060, .064, .022); cone(sh, el, .049, .037, .02); ell(sh+a1*.170+b*.026, a1, b, .098, .037, .040, .014); ell(sh+a1*.150-b*.028+sl*.010, a1, b, .110, .036, .042, .014)
        q = -a1-np.dot(-a1, a2)*a2; q = n_(q) if np.linalg.norm(q) > .08 else b; w_ = n_(np.cross(a2, q)); cone(el, wr, .038, .0245, .02); ell(el+a2*.075+q*.014, a2, q, .105, .036, .034, .014); cone(el+a2*.03-q*.012, el+a2*.15-q*.006, .031, .024, .018)
        pm = wr+a2*.052; ell(pm, a2, q, .052, .040, .017, .012); fold = .35 if k == 'R' else .15
        for i in range(4):
            o = (i-1.5)*.019; g0 = pm+a2*.040+q*o*.95; g1 = g0+n_(a2+w_*sd*-.25*0+q*o*2)*.040; dn = n_(a2*(1-fold)-w_*sd*fold*1.3); g2 = g1+dn*.042; cone(g0, g1, .0105, .0095, .006); cone(g1, g2, .0095, .0078, .004)
        cone(wr+a2*.025+q*.030, wr+a2*.062+q*.058, .013, .0105, .012); cone(wr+a2*.062+q*.058, wr+a2*.092+q*.062, .0105, .0085, .004)
    return np.array([r[:20] for r in O], np.float64), J
@njit(fastmath=True, cache=True)
def _prim(B, i, x, y, z):
    if B[i, 0] == 0:
        ax, ay, az = B[i, 1], B[i, 2], B[i, 3]; bx, by, bz = B[i, 4]-ax, B[i, 5]-ay, B[i, 6]-az; px, py, pz = x-ax, y-ay, z-az; l = bx*bx+by*by+bz*bz; h = (px*bx+py*by+pz*bz)/l; h = 0. if h < 0 else (1. if h > 1 else h); px -= h*bx; py -= h*by; pz -= h*bz; return math.sqrt(px*px+py*py+pz*pz)-(B[i, 7]*(1-h)+B[i, 8]*h)
    px, py, pz = x-B[i, 1], y-B[i, 2], z-B[i, 3]; r1, r2, r3 = B[i, 7], B[i, 8], B[i, 11]; a1, a2, a3, b1, b2, b3 = B[i, 12], B[i, 13], B[i, 14], B[i, 15], B[i, 16], B[i, 17]
    u = px*a1+py*a2+pz*a3; v = px*b1+py*b2+pz*b3; w = px*(a2*b3-a3*b2)+py*(a3*b1-a1*b3)+pz*(a1*b2-a2*b1); k0 = math.sqrt((u/r1)**2+(v/r2)**2+(w/r3)**2); k1 = math.sqrt((u/r1/r1)**2+(v/r2/r2)**2+(w/r3/r3)**2)+1e-9; return k0*(k0-1)/k1
@njit(fastmath=True, cache=True)
def _map(B, x, y, z):
    d = 1e3
    for i in range(B.shape[0]):
        e = _prim(B, i, x, y, z); k = B[i, 9]; h = k-abs(d-e); d = min(d, e)-(h*h/(4*k) if h > 0 else 0.)
    return d
@njit(fastmath=True, cache=True)
def _mat(B, x, y, z):
    d = 1e3; m = 0.
    for i in range(B.shape[0]):
        e = _prim(B, i, x, y, z)
        if e < d: d = e; m = B[i, 10]
    return m
@njit(fastmath=True, cache=True)
def _march(B, x0, y1, q, w, h, cy, sy, lx, ly, lz):
    """orthographic, camera yawed. returns normal(3) depth ao shadow mat"""
    o = np.zeros((h, w, 7), np.float32); mb = B
    for j in range(h):
        for i in range(w):
            sx = x0+(i+.5)/q; yy = y1-(j+.5)/q; s = -1.0; hit = False; near = 9.
            for n in range(90):          # screen x,y,s -> world; camera looks along -s
                X = sx*cy-s*sy; Z = -sx*sy-s*cy
                d = _map(B, X, yy, Z); near = min(near, d)
                if d < .0006: hit = True; break
                s += d*.93
                if s > 1.0: break
            if not hit: continue
            X = sx*cy-s*sy; Z = -sx*sy-s*cy; e = .0012
            nx = _map(B, X+e, yy, Z)-_map(B, X-e, yy, Z); ny = _map(B, X, yy+e, Z)-_map(B, X, yy-e, Z); nz = _map(B, X, yy, Z+e)-_map(B, X, yy, Z-e); l = math.sqrt(nx*nx+ny*ny+nz*nz)+1e-12; nx /= l; ny /= l; nz /= l
            ao = 0.; g = 1.
            for a in range(1, 6): r = .012*a*a**.35; ao += g*(r-_map(B, X+nx*r, yy+ny*r, Z+nz*r)); g *= .72
            sh = 1.; r = .012
            if nx*lx+ny*ly+nz*lz > 0:
                for a in range(26):
                    d = _map(B, X+nx*.004+lx*r, yy+ny*.004+ly*r, Z+nz*.004+lz*r); sh = min(sh, 11*d/r); r += max(d, .012)
                    if sh < .01 or r > .8: break
            else: sh = 0.
            o[j, i, 0] = nx; o[j, i, 1] = ny; o[j, i, 2] = nz; o[j, i, 3] = s; o[j, i, 4] = max(0., 1-3.2*ao); o[j, i, 5] = max(0., sh); o[j, i, 6] = _mat(B, X, yy, Z)+1
    return o
KEYL = n_(np.array([.62, .62, .55]))
def screen(p): return p[0]*math.cos(YAW)-p[2]*math.sin(YAW)      # world -> picture x (metres)
def frame(i, q):
    """one exposure; q px per metre. returns (passes HxWx7, x0, y1): picture metres of the top left corner"""
    B, J = body(i); key = hashlib.md5(np.round(B, 5).tobytes()+str(q).encode()+b'v3').hexdigest()[:10]; f = f'{C}/f{i:02d}_{q}.npz'
    if os.path.exists(f):
        z = np.load(f)
        if str(z['key']) == key: return z['o'].astype(np.float32), float(z['x0']), float(z['y1'])
    cx = screen(J['pel']); xs = [screen(B[n, 1:4]) for n in range(len(B))]+[screen(B[n, 4:7]) for n in range(len(B)) if B[n, 0] == 0]; ys = list(B[:, 2])+[B[n, 5] for n in range(len(B)) if B[n, 0] == 0]; x0, x1 = min(xs)-.13, max(xs)+.13; y0, y1 = min(ys)-.13, max(ys)+.14
    # shift world so the figure marches near s=0
    B2 = B.copy(); px = J['pel'][0]; B2[:, 1] -= px; m = B2[:, 0] == 0; B2[m, 4] -= px; dx = px*math.cos(YAW)
    o = _march(B2, x0-dx, y1, float(q), int((x1-x0)*q), int((y1-y0)*q), math.cos(YAW), math.sin(YAW), *KEYL); np.savez_compressed(f, key=key, o=o.astype(np.float16), x0=x0, y1=y1); return o, x0, y1
