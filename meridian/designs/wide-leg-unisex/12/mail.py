"""CHAINMAIL: European 4-in-1, every ring a real torus with its own lean, rivet and tarnish. Centimetres, y down, z towards the eye."""
import numpy as np, cv2, math, os, hashlib
from numba import njit
from atelier.core import noise, smoothstep
HERE = os.path.dirname(os.path.abspath(__file__)); C = HERE+'/cache'
S = 1.55; R0, W0 = .50*S, .094*S; PX, PY = .80*S, .60*S; LEAN = math.radians(33); W, H = 77.0, 109.0; MID = 38.5; TOP = 5.6
ip = lambda pts: (lambda x: np.interp(x, *np.array(pts, float).T))
# where the maker stopped: length of the mail for each x on the canvas, two different fronts
EDGE = dict(front=ip([(0, 57), (4, 62), (8, 71), (11, 77), (14, 72), (17, 66), (21, 69), (24, 60), (28, 52), (33, 45), (38, 38), (42, 35), (47, 39), (51, 37), (55, 33), (59, 37), (63, 45), (67, 41), (71, 35), (77, 31)]),
            back=ip([(0, 31), (5, 36), (9, 33), (13, 40), (17, 47), (21, 42), (26, 37), (31, 40), (36, 37), (41, 38), (46, 45), (50, 52), (54, 61), (58, 56), (62, 64), (66, 73), (69, 68), (73, 60), (77, 57)]))
def sag(x, y):
    """rows hang from the two hips: straight at the waist, deeper as the weight adds up; below the crotch each leg carries its own"""
    k = np.clip((y-TOP)/30, 0, 1.5); u = (x-MID)/MID; a = 5.6*k**1.15*(1-u*u); q = (np.abs(x-MID)-19.5)/19.5; b = 4.2*k**1.2*(1-np.clip(q*q, 0, 1.6)); t = smoothstep(26, 40, y); return a*(1-t)+(b+3.4*0)*t+a*.25*t
def geometry(panel):
    g = np.random.default_rng(12 if panel == 'front' else 21); ed = EDGE[panel]; nx = int(W/PX)+4; ny = int(82/PY); wob = noise(400, 400, 9, 5 if panel == 'front' else 6, 4)-.5; alive = np.zeros((ny, nx), bool); Xs = np.zeros((ny, nx)); Ys = np.zeros((ny, nx)); out = []
    cut = lambda x: ed(x)+wob[40, np.clip((x*5).astype(int), 0, 399)]*7+wob[90, np.clip((x*2).astype(int), 0, 399)]*3
    ragged = noise(nx, ny, 3.2, 31, 3)-.5
    for j in range(ny):
        i = np.arange(nx); x = (i-1.5)*PX+(j % 2)*PX/2; y = TOP-.35+j*PY-0; Xs[j] = x; Ys[j] = y; d = cut(x)-y-sag(x, y); p = np.clip(.5+d/5.0+ragged[j]*2.6, 0, 1); keep = (p > .5)
        if j > 0:   # a ring only hangs if something above holds it
            up = alive[j-1]; oth = np.roll(up, 1) if j % 2 == 0 else np.roll(up, -1); par = up.astype(int)+oth.astype(int); near = d < 5.5; keep &= (par > 0) & ((par == 2) | (g.random(nx) < .62)); keep &= ~(near & (g.random(nx) < .10)); keep |= (par > 0) & (d > 7) & (d < 60)
        alive[j] = keep
    # a few holes that somebody never mended
    for hx, hy, r in ((21, 45, 1.7), (13.5, 57, 1.2), (52.5, 27.5, 1.4), (30.5, 38, 1.1)) if panel == 'front' else ((56, 43, 1.7), (64, 56, 1.2), (24, 28, 1.4), (48, 34, 1.1)):
        q = np.hypot((Xs-hx), (Ys-hy)*1.1)+(g.random(Xs.shape)-.5)*1.1; alive &= ~(q < r)
    for sweep in range(3):
        for j in range(1, ny): up = alive[j-1]; oth = np.roll(up, 1) if j % 2 == 0 else np.roll(up, -1); alive[j] &= (up | oth)
    for j in range(ny):
        for i in range(nx):
            if not alive[j, i]: continue
            x, y = Xs[j, i], Ys[j, i]
            if x < -1.5 or x > W+1.5: continue
            i2 = i-1 if j % 2 == 0 else i+1; par = 2 if j == 0 else int(alive[j-1, i])+int(alive[j-1, i2] if 0 <= i2 < nx else 0); ch = 0 if j == ny-1 else int(alive[j+1, i])+int(alive[j+1, i2] if 0 <= i2 < nx else 0)
            s = 1 if j % 2 == 0 else -1; loose = (par == 1)*.55+(ch == 0)*.45; ln = s*LEAN+g.normal(0, .045+.20*loose); tx = g.normal(0, .04+.16*loose); yy = y+sag(x, y)+g.normal(0, .025); xx = x+g.normal(0, .02+.06*loose)
            if par == 1: up_ = i if alive[j-1, i] else i2; xx = x+(Xs[j-1, up_]-x)*.62; yy += .20*S; ln = s*g.uniform(.7, 1.15)*(1 if g.random() < .8 else -1)
            out.append((xx, yy, .32*S+.05*math.sin(x*.9+j), ln, tx, 0, g.random(), 0))
    # drop chains: rings that hold on by one link
    low = {}
    for r in out:
        k = int(r[0]/2.2)
        if k not in low or r[1] > low[k][1]: low[k] = r
    ks = [k for k in sorted(low) if 4 < low[k][0] < W-4]; g.shuffle(ks)
    for k in ks[:13]:
        x, y = low[k][:2]; n = int(g.choice([2, 3, 3, 4, 5, 7, 9, 12])); s = 1
        for m in range(n): y += 1.55*R0; x += g.normal(0, .04); s = -s; out.append((x, y, .32*S, s*g.uniform(.72, .95), g.normal(0, .06), 0, g.random(), 0))
    # falling: thinner and thinner to the hem, each one turning in the air
    legs = [(8, 30, 1.0), (47, 69, 1.0)]; pts = []; tries = 0; base = np.array([(r[0], r[1]) for r in out]); N = 60
    while len(pts) < N and tries < 9000:
        tries += 1; l = legs[int(g.random() < (.60 if panel == 'front' else .42))]; x = g.uniform(l[0], l[1]); e = float(cut(np.array([x]))[0]); y = e+2+min(g.exponential(13) if g.random() < .8 else g.uniform(10, 55), 75); 
        if y > 101.0 or (y > 48 and abs(x-MID) < 4.5+(y-48)*.10): continue
        if np.min(np.hypot(base[:, 0]-x, base[:, 1]-y)) < 1.7*S or any(math.hypot(x-a, y-b) < (1.25+max(0, y-e)*.075) for a, b in pts): continue
        pts.append((x, y)); out.append((x, y, .75*S+g.uniform(0, .5), g.uniform(-1.25, 1.25), g.uniform(-1.25, 1.25), 1, g.random(), 0))
    A = np.array(out); tgt = (57.5, 88.0) if panel == 'front' else (-99, -99); f = np.where(A[:, 5] == 1)[0]
    if panel == 'front': d = np.hypot(A[f, 0]-tgt[0], A[f, 1]-tgt[1]); b = f[np.argmin(d)]; keep = np.ones(len(A), bool); keep[f[(np.hypot(A[f, 0]-tgt[0], A[f, 1]-tgt[1]) < 5.5)]] = False; keep[b] = True; A[b, :5] = (*tgt, 1.0, .50, -.42); A[b, 7] = 1; A = A[keep]      # the odd one, with room round it
    return A
@njit(fastmath=True, cache=True)
def _raster(A, x0, y0, w, h, q, R0, W0):
    """z-buffer of tori. returns nx ny nz z id wear"""
    o = np.zeros((h, w, 6), np.float32); o[..., 3] = 0.; o[..., 4] = -1
    for n in range(A.shape[0]):
        cx, cy, cz, a, b, fall, rnd, sp = A[n]; Rr = R0*(1+.03*(rnd-.5)); wr = W0*(1+.10*((rnd*7.3) % 1.-.5)); m = Rr+wr*1.7
        i0 = max(0, int((cx-m-x0)*q)); i1 = min(w, int((cx+m-x0)*q)+2); j0 = max(0, int((cy-m-y0)*q)); j1 = min(h, int((cy+m-y0)*q)+2)
        if i0 >= i1 or j0 >= j1: continue
        # frame: lean a about y, then b about x
        ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b); e1x, e1y, e1z = ca, 0., sa; nx_, ny_, nz_ = -sa*cb, sb, ca*cb; e2x = ny_*e1z-nz_*e1y; e2y = nz_*e1x-nx_*e1z; e2z = nx_*e1y-ny_*e1x
        ph = rnd*37.7; rvx, rvy = math.cos(ph), math.sin(ph); riv = (rnd*13.7) % 1. < .85
        for j in range(j0, j1):
            py = y0+(j+.5)/q-cy
            for i in range(i0, i1):
                px = x0+(i+.5)/q-cx; r2 = px*px+py*py
                if r2 > m*m: continue
                z = Rr+wr*1.6; hit = False
                for s in range(26):
                    u = px*e1x+py*e1y+z*e1z; v = px*e2x+py*e2y+z*e2z; t = px*nx_+py*ny_+z*nz_; l = math.sqrt(u*u+v*v)+1e-9; c = (u*rvx+v*rvy)/l; fl = 0. if c < .90 else (c-.90)*10; fl = fl*fl*(3-2*fl) if riv else 0.
                    qx = (l-Rr)/(1+.55*fl); qz = t*(1+.18*fl); d = math.sqrt(qx*qx+qz*qz)-wr
                    if riv: ru = u-Rr*rvx; rv = v-Rr*rvy; d2 = math.sqrt(ru*ru+rv*rv+(abs(t)-wr*.80)**2)-wr*.80; k = .25*wr; hh = max(k-abs(d-d2), 0.)/k; d = min(d, d2)-hh*hh*k*.25
                    if d < .0016: hit = True; break
                    z -= d*.9
                    if z < -Rr-wr*1.6: break
                if not hit: continue
                zz = z+cz
                if zz <= o[j, i, 3]: continue
                # normal: analytic on the torus, rivet as a small dome
                gx = (l-Rr)/l; NX, NY, NZ = (u*e1x+v*e2x)*gx+t*nx_, (u*e1y+v*e2y)*gx+t*ny_, (u*e1z+v*e2z)*gx+t*nz_
                if riv and d2 < d+.12*wr and d2 < .02: sg = 1. if t > 0 else -1.; NX, NY, NZ = ru*e1x+rv*e2x+(t-sg*wr*.80)*nx_, ru*e1y+rv*e2y+(t-sg*wr*.80)*ny_, ru*e1z+rv*e2z+(t-sg*wr*.80)*nz_
                L = math.sqrt(NX*NX+NY*NY+NZ*NZ)+1e-9; o[j, i, 0] = NX/L; o[j, i, 1] = NY/L; o[j, i, 2] = NZ/L; o[j, i, 3] = zz; o[j, i, 4] = n; o[j, i, 5] = rnd
    return o
def _box(rx, ry, rz, c, u, hu, v, hv, s):      # a softbox: direction c, half sizes along u and v, edge softness s
    d = rx*c[0]+ry*c[1]+rz*c[2]; d = np.maximum(d, 1e-3); a = np.abs((rx*u[0]+ry*u[1]+rz*u[2])/d); b = np.abs((rx*v[0]+ry*v[1]+rz*v[2])/d); return smoothstep(hu+s, hu-s, a)*smoothstep(hv+s, hv-s, b)*(d > .02)
n_ = lambda v: np.array(v, float)/np.linalg.norm(v)
def shade(o, q, seed):
    nx, ny, nz, z, idn, rnd = (o[..., k] for k in range(6)); m = idn >= 0; g = np.random.default_rng(3); j = (rnd*991 % 1-.5); nx = nx+.05*j; rz = 2*nz*nz-1; rx = 2*nz*nx; ry = 2*nz*ny
    c1 = n_((-.52, -.66, .55)); u1 = n_(np.cross(c1, (0, 0, 1.))); v1 = np.cross(c1, u1); c2 = n_((.80, .10, .42)); u2 = n_(np.cross(c2, (0, 1., 0))); v2 = np.cross(c2, u2); c3 = n_((-.1, .82, .30)); u3 = n_(np.cross(c3, (0, 0, 1.))); v3 = np.cross(c3, u3)
    e = .17+.30*smoothstep(.6, -.8, ry)+.20*smoothstep(-.4, .9, rz); e = e+1.55*_box(rx, ry, rz, c1, u1, .62, v1, .46, .10)+.55*_box(rx, ry, rz, c2, u2, .20, v2, .9, .08)+.26*_box(rx, ry, rz, c3, u3, .9, v3, .22, .12); e = e*(1-.55*np.exp(-((ry-.12)/.10)**2)*(rz < .55))
    kx, ky, kz = -.50, -.62, .60; lx = math.hypot(kx, ky); sh = np.zeros_like(z)
    for d in (.05, .09, .14, .20, .28, .38, .50, .66, .84, 1.05):
        dx, dy = int(round(kx/lx*d*q)), int(round(ky/lx*d*q)); zs = cv2.warpAffine(z, np.float32([[1, 0, -dx], [0, 1, -dy]]), (z.shape[1], z.shape[0]), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE); ex = zs-(z+d*kz/lx*.95); sh = np.maximum(sh, smoothstep(-.02, .05+.10*d, ex)*(1-.42*d))
    zb = cv2.GaussianBlur(z, (0, 0), .16*S*q); zb2 = cv2.GaussianBlur(z, (0, 0), .45*S*q); ao = np.clip(1-1.15*np.clip(zb-z+.05, 0, 1)-.55*np.clip(zb2-z, 0, 1), .06, 1)
    sm = cv2.GaussianBlur(sh, (0, 0), .035*q); tone = e*(1-.72*sm)*(.34+.66*ao)*(1+.26*j)*1.12; tar = np.clip(1.25-ao*1.15+.35*sh+.45*(rnd*317 % 1)-.35, 0, 1)
    cs = np.clip(.78*cv2.GaussianBlur(sh, (0, 0), .06*q)+.55*np.clip(zb*1.3, 0, 1), 0, .92)*(~m)   # what the metal does to the cloth
    return tone.astype(np.float32), m.astype(np.float32), tar.astype(np.float32), cs.astype(np.float32), (idn).astype(np.int32)
def soften(t, m, ta): f = lambda v: cv2.GaussianBlur(v, (0, 0), .6); M = f(m); return f(t*m)/np.maximum(M, 1e-3), M, f(ta*m)/np.maximum(M, 1e-3)      # antialias when drawn 1:1
def window(panel, x0, y0, x1, y1, q):
    A = geometry(panel); k = (A[:, 0] > x0-3) & (A[:, 0] < x1+3) & (A[:, 1] > y0-3) & (A[:, 1] < y1+3); o = _raster(A[k], float(x0), float(y0), int((x1-x0)*q), int((y1-y0)*q), float(q), R0, W0); t, m, ta, cs, i = shade(o, q, 1); return np.minimum(t, 1.6)/1.6, m, ta, cs, (A[k][:, 7][np.clip(i, 0, None)]*(i >= 0)).astype(np.float32)
def passes(panel, pp):
    """tone, metal mask, tarnish, cloth shadow, odd-ring mask at pp px/cm; drawn finer inside, in tiles"""
    src = hashlib.md5(open(__file__, 'rb').read()).hexdigest()[:8]; fn = f'{C}/{panel}_{pp:g}.npz'
    if os.path.exists(fn):
        z = np.load(fn)
        if str(z['key']) == src: return [z[k].astype(np.float32)/255 for k in 'tmasb']
    A = geometry(panel); wpx, hpx = int(round(W*pp)), int(round(H*pp)); ss = max(1, math.ceil(30/pp)) if pp < 30 else 1; q = pp*ss; out = [np.zeros((hpx, wpx), np.uint8) for _ in range(5)]; th = max(8, int(14*pp)); mg = int(2.2*pp); odd = A[:, 7] == 1
    for y0 in range(0, hpx, th):
        a, b = max(0, y0-mg), min(hpx, y0+th+mg); B = A[(A[:, 1] > a/pp-2) & (A[:, 1] < b/pp+2)]; ids = np.where((A[:, 1] > a/pp-2) & (A[:, 1] < b/pp+2))[0]
        if not len(B): continue
        o = _raster(B, 0., a/pp, wpx*ss, (b-a)*ss, float(q), R0, W0); t, m, ta, cs, idn = shade(o, q, 1); t, m, ta = (t, m, ta) if ss > 1 or pp < 30 else soften(t, m, ta); sp = (np.where(idn >= 0, odd[ids][np.clip(idn, 0, None)], False)).astype(np.float32); ds = (lambda v: cv2.resize(v, (wpx, b-a), interpolation=cv2.INTER_AREA)) if ss > 1 else (lambda v: v); M = ds(m); t = ds(np.minimum(t, 1.6)/1.6*m)/np.maximum(M, 1e-3); ta = ds(ta*m)/np.maximum(M, 1e-3); e = min(hpx, y0+th)
        for k, v in enumerate((t, M, ta, ds(cs)/np.maximum(1-M*0, 1e-3), ds(sp))): out[k][y0:e] = np.clip(v[y0-a:e-a]*255+.5, 0, 255)
    if pp <= 26: np.savez_compressed(fn, key=src, **dict(zip('tmasb', out)))
    return [v.astype(np.float32)/255 for v in out]
