"""A cut-and-sewn sash: ribbons of real cloth with folds, bound edges and light from the top left."""
from kit import *
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
LIT = np.array([-.47, -.55, .69]); LIT /= np.linalg.norm(LIT)
def vn(x, y, seed):
    """smooth value noise at any coordinates (feature size 1)"""
    g = rng(seed).random((64, 64)).astype(np.float32); return map_coordinates(g, [np.asarray(y) % 60+2, np.asarray(x) % 60+2], order=3, mode='wrap')-.5
class Ribbon:
    """spine: points in cm. width(s01)->cm. folds: list of (t0, amp cm, sigma, s0, s1, drift) ridges running along the cloth. """
    def __init__(self, spine, width, folds=(), dome=0, seed=1, ripple=.35, ends=(0, 0), crease=.05, z=0):
        self.P = spl(spine, False, 24); d = np.r_[0, np.cumsum(np.hypot(*np.diff(self.P, axis=0).T))]; n = int(d[-1]/.12); u = np.linspace(0, d[-1], n); self.P = np.stack([np.interp(u, d, self.P[:, k]) for k in (0, 1)], 1); self.S = u; self.len = d[-1]
        T_ = np.gradient(self.P, axis=0); self.T = T_/np.hypot(*T_.T)[:, None]; self.w, self.folds, self.dome, self.seed, self.ripple, self.ends, self.crease = width, folds, dome, seed, ripple, ends, crease
    def cache(self, k, fn):
        u = np.linspace(0, 1, 40); p = f"{CDIR}/r_{key(k, self.P[::9].round(3).tolist(), np.round(self.w(u), 3).tolist(), np.round(np.array(self.folds, float), 4).tolist(), self.dome, self.seed, self.ripple, self.ends, self.crease)}.npz"
        if os.path.exists(p): z = np.load(p); return [z[a].astype(np.float32) for a in 'abcde']
        r = fn(); np.savez(p+f'.{os.getpid()}.npz', **{a: v.astype(np.float16) for a, v in zip('abcde', r)}); os.replace(p+f'.{os.getpid()}.npz', p); return r
    def at(self, s, t):
        i = np.clip(np.searchsorted(self.S, s), 0, len(self.S)-1); p, q = self.P[i], self.T[i]; return p+t*np.array([-q[1], q[0]]), np.degrees(np.arctan2(q[1], q[0]))
    def field(self, W, H, q):
        """(s, t, edge distance, height) on a W x H cm canvas at q px/cm"""
        X, Y = grid(W*q, H*q, q, center=False); pts = np.stack([X.ravel(), Y.ravel()], 1); r = 9.; lo, hi = self.P.min(0)-r, self.P.max(0)+r; j = np.where((pts > lo).all(1) & (pts < hi).all(1))[0]; i = np.zeros(len(pts), int); i[j] = cKDTree(self.P[::3]).query(pts[j])[1]*3; i = i.reshape(X.shape); v = np.stack([X, Y], -1)-self.P[i]; T_ = self.T[i]
        s = self.S[i]+(v*T_).sum(-1); t = -v[..., 0]*T_[..., 1]+v[..., 1]*T_[..., 0]; w = self.w(np.clip(s/self.len, 0, 1))/2
        rp = self.ripple*(vn(s/5.5, t*0+(t > 0)*9, self.seed)+.5*vn(s/2.1, t*0+(t > 0)*17, self.seed+1)); e = w+rp-np.abs(t); e = np.where(((X > lo[0]) & (Y > lo[1]) & (X < hi[0]) & (Y < hi[1])), e, -9); e = np.minimum(e, np.minimum(s-self.ends[0]*t, self.len-s-self.ends[1]*t))
        tn = t/np.maximum(w, .1); h = np.zeros_like(s)
        for t0, amp, sg, s0, s1, dr in self.folds:
            u = np.clip((s-s0)/(s1-s0), 0, 1); env = np.sin(np.pi*np.clip(u, 0, 1))**.7 if s0 > 0 and s1 < self.len else ((1-u)**1.3 if s0 <= 0 else u**1.3)
            c = t0+dr*(u-.5)+.10*vn(s/4, s*0+t0*7, self.seed+5); h += amp*env*np.exp(-((tn-c)/sg)**2)
        h += self.crease*3.4*vn(s/9+t*.10, t/1.5+s*.16, self.seed+2)+self.crease*1.2*vn(s/2.6, t/.8+s*.3, self.seed+3)
        if self.dome: h += self.dome*np.sqrt(np.clip(1-tn**2*.96, .02, 1))
        return s.astype(np.float32), t.astype(np.float32), e.astype(np.float32), h.astype(np.float32)
def up(a, W, H, pp): return cv2.resize(a, (int(round(W*pp)), int(round(H*pp))), interpolation=cv2.INTER_CUBIC)
def sew(cv, paths, pp, fn, *a, pad=.6, mask=None, **k):
    """run a thread function on a small window of the canvas only"""
    P = [np.asarray(p, float) for p in (paths if isinstance(paths, list) else [paths])]; Z = np.concatenate(P); x0, y0 = [int(np.floor((v-pad)*pp)) for v in Z.min(0)]; x1, y1 = [int(np.ceil((v+pad)*pp)) for v in Z.max(0)]
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, cv.shape[1]), min(y1, cv.shape[0])
    if x1-x0 < 3 or y1-y0 < 3: return
    im = fn([p-[x0/pp, y0/pp] for p in P], *a, x1-x0, y1-y0, pp, **k); over(cv, im if mask is None else knock(im, mask[y0:y1, x0:x1]), x0, y0)
def ribbon(R, W, H, pp, cloth, bind=None, bind_w=.95, thread=None, relief=1., wale=.095, sheen=.10, q=12, notch=False):
    """-> RGBA of the cloth, and the shade field (1 = flat light) for anything sewn on it"""
    def light():
        s, t, e, h = R.field(W, H, q); lip = np.clip(e/.35, 0, 1); hh = h+.10*np.sqrt(np.clip(lip*(2-lip), 0, 1)); hh = blur(hh, .10*q)
        gx = cv2.Sobel(hh, cv2.CV_32F, 1, 0, ksize=3)/8*q*relief; gy = cv2.Sobel(hh, cv2.CV_32F, 0, 1, ksize=3)/8*q*relief; nz = 1/np.sqrt(1+gx*gx+gy*gy); L_ = (-gx*LIT[0]-gy*LIT[1]+LIT[2])*nz
        ao = np.clip((blur(hh, 1.1*q)-hh)*1.1, 0, .45); hv = np.array([LIT[0], LIT[1], LIT[2]+1]); hv /= np.linalg.norm(hv); sp_ = np.clip((-gx*hv[0]-gy*hv[1]+hv[2])*nz, 0, 1)**22
        sh = np.clip(L_/LIT[2], .10, 1.5)*(1-ao); sh = np.clip(.20+.80*sh, .16, 1.35)
        return s, t, e, sh.astype(np.float32), sp_.astype(np.float32)
    s, t, e, sh, sp_ = R.cache(('v1', W, H, q, relief), light)
    S_, T_, E, SH, SP = [up(a, W, H, pp) for a in (s, t, e, sh, sp_)]
    k = np.clip((pp-14)/30, 0, 1)*.85+.15; ph = (S_*.72+T_*.70)/wale; wv = np.cos(2*np.pi*ph); fine = np.cos(2*np.pi*(S_*.70-T_*.72)/(wale*.62)); tx = 1+k*(.115*wv+.055*fine*np.clip(wv, 0, 1))
    n = noise(SH.shape[1], SH.shape[0], max(2, .5*pp), 11, 3); tx *= .97+.06*n
    M = np.clip(E*pp+.5, 0, 1); col = np.empty(SH.shape+(3,), np.float32); col[:] = hex2rgb(cloth)
    if bind:
        b = np.clip((bind_w-E)*pp+.5, 0, 1); rb = 1+k*.10*np.cos(2*np.pi*S_/.12); col = col*(1-b[..., None])+hex2rgb(bind)*b[..., None]; tx = tx*(1-b)+rb*b
        g = np.exp(-((E-bind_w)/.055)**2)*.34; ed = np.exp(-((E-.12)/.1)**2)*.10; SH = SH*(1-g*(E < bind_w+.2))+ed
    if thread:                             # topstitching on the binding: machine dashes that sink at both ends
        y = (E-bind_w+.17)/.034; f = (S_ % .37)/.37; d = np.clip((1-np.abs(y))*.034*pp+.5, 0, 1)*np.clip((.40-np.abs(f-.5))*.37*pp+.5, 0, 1); hole = np.clip(1.2-np.hypot(y*.034, (np.minimum(f, 1-f))*.37)/.04, 0, 1); SH = SH*(1-.35*hole)
        SH = SH*(1-.22*np.exp(-(y/2.6)**2)*(1-d)); col = col*(1-d[..., None])+hex2rgb(thread)*d[..., None]; SH = SH*(1-d)+SH*(1.12-.4*y*(y > 0))*d; tx = tx*(1-d)+d
    lin = np.power(col, 2.2)*(SH*tx)[..., None]+(sheen*(SP-SP.mean()*.2))[..., None]*np.power(col, 1.1); out = np.dstack([np.power(np.clip(lin, 0, 1), 1/2.2), M]).astype(np.float32)
    return out, SH
def cast(mask, pp, dx=.22, dy=.42, s=.45, op=.5, color='#000000'):
    a = shadow(mask, dx*pp, dy*pp, s*pp, color, op); b = shadow(mask, .05*pp, .10*pp, .10*pp, color, op*.6); return over(a, b)
