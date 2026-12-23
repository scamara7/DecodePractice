"""Small-step XPBD cloth. CGS units: cm, g, s. Panels keep their own flat rest lengths; seams are welded vertices.
Bending is the quadratic (Bergou) model with per-triangle rest angles, so a seam between two panels rests smooth, not creased."""
import numpy as np, time
from numba import njit
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components

@njit(cache=True, fastmath=True)
def _sdf(S, o, h, p, off, G):
    nx, ny, nz = S.shape; a = (p[0]-o[0])/h; b = (p[1]-o[1])/h; c = (p[2]-o[2])/h
    if a < 0 or b < 0 or c < 0 or a >= nx-1.001 or b >= ny-1.001 or c >= nz-1.001: return 1e3
    i, j, k = int(a), int(b), int(c); u, v, w = a-i, b-j, c-k
    c000, c100, c010, c110, c001, c101, c011, c111 = S[i, j, k], S[i+1, j, k], S[i, j+1, k], S[i+1, j+1, k], S[i, j, k+1], S[i+1, j, k+1], S[i, j+1, k+1], S[i+1, j+1, k+1]
    x00 = c000*(1-u)+c100*u; x10 = c010*(1-u)+c110*u; x01 = c001*(1-u)+c101*u; x11 = c011*(1-u)+c111*u
    y0 = x00*(1-v)+x10*v; y1 = x01*(1-v)+x11*v; d = y0*(1-w)+y1*w
    G[0] = ((c100-c000)*(1-v)*(1-w)+(c110-c010)*v*(1-w)+(c101-c001)*(1-v)*w+(c111-c011)*v*w)
    G[1] = (x10-x00)*(1-w)+(x11-x01)*w; G[2] = y1-y0
    n = np.sqrt(G[0]**2+G[1]**2+G[2]**2)+1e-9; G[0] /= n; G[1] /= n; G[2] /= n
    return d+off

@njit(cache=True, fastmath=True)
def _steps(X, V, im, E, L0, ea, ec, B, BW, bk, S, so, sh, off0, off1, thick, mu, g, dt, nsub, damp, PI, PT, SP, sr, T, TL, flip0):
    n = len(X); P = X.copy(); G = np.zeros(3); idt2 = 1/(dt*dt); flip = flip0
    for s in range(nsub):
        off = off0+(off1-off0)*(s+1)/nsub; kd = max(0., 1-damp*dt)
        for i in range(n):
            for k in range(3): P[i, k] = X[i, k]
            if im[i] > 0:
                V[i, 0] = (V[i, 0]+g[0]*dt)*kd; V[i, 1] = (V[i, 1]+g[1]*dt)*kd; V[i, 2] = (V[i, 2]+g[2]*dt)*kd
                for k in range(3): X[i, k] += V[i, k]*dt
        m = len(E)
        for q in range(m):
            e = q if flip else m-1-q; i, j = E[e, 0], E[e, 1]; w = im[i]+im[j]
            if w == 0: continue
            dx = X[i, 0]-X[j, 0]; dy = X[i, 1]-X[j, 1]; dz = X[i, 2]-X[j, 2]; l = np.sqrt(dx*dx+dy*dy+dz*dz)+1e-9; C = l-L0[e]
            a = (ea[e] if C > 0 else ec[e])*idt2; lam = -C/(w+a)/l
            X[i, 0] += im[i]*lam*dx; X[i, 1] += im[i]*lam*dy; X[i, 2] += im[i]*lam*dz; X[j, 0] -= im[j]*lam*dx; X[j, 1] -= im[j]*lam*dy; X[j, 2] -= im[j]*lam*dz
        m = len(T)
        for e in range(m):       # long-range tethers: only act when over-stretched (kills rubbery sag)
            i, j = T[e, 0], T[e, 1]; dx = X[i, 0]-X[j, 0]; dy = X[i, 1]-X[j, 1]; dz = X[i, 2]-X[j, 2]; l = np.sqrt(dx*dx+dy*dy+dz*dz)+1e-9
            if l > TL[e] and im[i]+im[j] > 0:
                lam = -(l-TL[e])/(im[i]+im[j])/l*.9
                X[i, 0] += im[i]*lam*dx; X[i, 1] += im[i]*lam*dy; X[i, 2] += im[i]*lam*dz; X[j, 0] -= im[j]*lam*dx; X[j, 1] -= im[j]*lam*dy; X[j, 2] -= im[j]*lam*dz
        m = len(B)
        for q in range(m):
            e = q if flip else m-1-q; ws = 0.
            for r in range(4): ws += im[B[e, r]]*BW[e, r]**2
            if ws == 0 or bk[e] <= 0: continue
            den = 1/(ws+idt2/bk[e])
            for k in range(3):
                C = BW[e, 0]*X[B[e, 0], k]+BW[e, 1]*X[B[e, 1], k]+BW[e, 2]*X[B[e, 2], k]+BW[e, 3]*X[B[e, 3], k]; lam = -C*den
                for r in range(4): X[B[e, r], k] += im[B[e, r]]*BW[e, r]*lam
        for e in range(len(SP)):
            i, j = SP[e, 0], SP[e, 1]; dx = X[i, 0]-X[j, 0]; dy = X[i, 1]-X[j, 1]; dz = X[i, 2]-X[j, 2]; l2 = dx*dx+dy*dy+dz*dz
            if l2 < sr*sr and im[i]+im[j] > 0:
                l = np.sqrt(l2)+1e-9; lam = (sr-l)/(im[i]+im[j])/l*.6
                X[i, 0] += im[i]*lam*dx; X[i, 1] += im[i]*lam*dy; X[i, 2] += im[i]*lam*dz; X[j, 0] -= im[j]*lam*dx; X[j, 1] -= im[j]*lam*dy; X[j, 2] -= im[j]*lam*dz
        for i in range(n):
            if im[i] == 0: continue
            d = _sdf(S, so, sh, X[i], off, G)-thick
            if d < 0:
                for k in range(3): X[i, k] -= d*G[k]
                tx = X[i, 0]-P[i, 0]; ty = X[i, 1]-P[i, 1]; tz = X[i, 2]-P[i, 2]; nn = tx*G[0]+ty*G[1]+tz*G[2]; tx -= nn*G[0]; ty -= nn*G[1]; tz -= nn*G[2]
                tl = np.sqrt(tx*tx+ty*ty+tz*tz)+1e-12; f = min(1., mu*(-d)/tl); X[i, 0] -= f*tx; X[i, 1] -= f*ty; X[i, 2] -= f*tz
        for e in range(len(PI)):
            for k in range(3): X[PI[e], k] = PT[e, k]
        for i in range(n):
            for k in range(3): V[i, k] = (X[i, k]-P[i, k])/dt
        flip = 1-flip
    return flip

def _stencils(faces, tri_rest):
    """bending stencils from per-triangle rest geometry. tri_rest: Fx3x2 flat coords of each triangle corner."""
    F = faces; m = len(F); he = np.concatenate([F[:, [1, 2]], F[:, [2, 0]], F[:, [0, 1]]]); op = np.concatenate([F[:, 0], F[:, 1], F[:, 2]]); tid = np.tile(np.arange(m), 3); loc = np.repeat([0, 1, 2], m)
    key = np.sort(he, 1); k = key[:, 0].astype(np.int64)*(F.max()+1)+key[:, 1]; o = np.argsort(k, kind='stable'); k2 = k[o]; same = np.where(k2[1:] == k2[:-1])[0]; a, b = o[same], o[same+1]
    R = tri_rest
    def cots(ix, i0, i1):   # cot of angles at edge ends i0,i1 in that triangle, and its area
        t, l = tid[ix], loc[ix]; P = R[t]; c = P[np.arange(len(t)), l]; f = F[t]; a0 = np.argmax(f == i0[:, None], 1); a1 = np.argmax(f == i1[:, None], 1); p0 = P[np.arange(len(t)), a0]; p1 = P[np.arange(len(t)), a1]
        cr = np.abs((p1-p0)[:, 0]*(c-p0)[:, 1]-(p1-p0)[:, 1]*(c-p0)[:, 0])+1e-9; return np.einsum('ij,ij->i', p1-p0, c-p0)/cr, np.einsum('ij,ij->i', p0-p1, c-p1)/cr, cr/2
    i0, i1 = key[a, 0], key[a, 1]; c01, c03, A0 = cots(a, i0, i1); c02, c04, A1 = cots(b, i0, i1)
    W = np.stack([c03+c04, c01+c02, -c01-c03, -c02-c04], 1)*np.sqrt(3/(A0+A1))[:, None]; return np.stack([i0, i1, op[a], op[b]], 1).astype(np.int64), W, a % m, b % m

class Cloth:
    def __init__(self): self.pos = []; self.rest = []; self.F = []; self.off = {}; self.n = 0; self.W = []; self.attr = {}; self.panel_of_face = []; self.names = []
    def add(self, name, pos, flat, faces, stiff=1., shrink=None, sdir=None):
        """pos Nx3 start; flat Nx2 pattern coords; stiff: scalar or per-vertex bending multiplier; shrink: per-vertex rest-length multiplier (1 = none)"""
        n = len(pos); self.off[name] = (self.n, n); self.pos.append(np.asarray(pos, float)); self.rest.append(np.asarray(flat, float)); self.F.append(np.asarray(faces)+self.n); self.names.append(name); self.panel_of_face += [len(self.names)-1]*len(faces)
        self.attr.setdefault('stiff', []).append(np.broadcast_to(np.asarray(stiff, float), (n,)).copy()); self.attr.setdefault('shrink', []).append(np.ones(n) if shrink is None else np.asarray(shrink, float)); self.attr.setdefault('sdir', []).append(np.tile([1., 0.], (n, 1)) if sdir is None else np.asarray(sdir, float)); self.n += n
    def weld(self, a, ia, b, ib): self.W.append(np.stack([np.asarray(ia)+self.off[a][0], np.asarray(ib)+self.off[b][0]], 1))
    @staticmethod
    def _len(a, b, f, d):
        v = b-a; t = np.einsum('ij,ij->i', v, d); n = v-t[:, None]*d; return np.sqrt((t*f)**2+np.einsum('ij,ij->i', n, n))
    def build(self, gsm=240, bend=90., seam_bend=1.0, stretch=2e-7, compress=1.5e-6, tether=()):
        n = self.n; pos = np.vstack(self.pos); rest = np.vstack(self.rest); F = np.vstack(self.F); st = np.concatenate(self.attr['stiff']); sh = np.concatenate(self.attr['shrink']); sd = np.vstack(self.attr['sdir'])
        if self.W: e = np.vstack(self.W); _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False)
        else: lab = np.arange(n)
        _, first, mp = np.unique(lab, return_index=True, return_inverse=True); m = len(first); self.map = mp; c = np.bincount(mp, minlength=m)
        self.X = np.stack([np.bincount(mp, pos[:, k], m)/c for k in range(3)], 1); self.V = np.zeros_like(self.X); f = mp[F]; self.faces = f
        T = rest[F]; A = .5*np.abs((T[:, 1]-T[:, 0])[:, 0]*(T[:, 2]-T[:, 0])[:, 1]-(T[:, 1]-T[:, 0])[:, 1]*(T[:, 2]-T[:, 0])[:, 0]); mass = np.zeros(m)
        for k in range(3): np.add.at(mass, f[:, k], A/3*gsm*1e-4)
        self.im = 1/np.maximum(mass, 1e-6); self.mass = mass
        ed = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); L = self._len(rest[ed[:, 0]], rest[ed[:, 1]], .5*(sh[ed[:, 0]]+sh[ed[:, 1]]), sd[ed[:, 0]]); g = np.sort(mp[ed], 1); key = g[:, 0]*m+g[:, 1]; u, idx, inv = np.unique(key, return_index=True, return_inverse=True)
        self.E = g[idx].astype(np.int64); self.L0 = np.bincount(inv, L)/np.bincount(inv); r = np.random.default_rng(1).permutation(len(self.E)); self.E = self.E[r]; self.L0 = self.L0[r]; self.ea = np.full(len(r), stretch); self.ec = np.full(len(r), compress)
        self.B, self.BW, ta, tb = _stencils(f, T*(.5*(sh[F][..., None]+1)*0+1)); sm = np.zeros(m); np.maximum.at(sm, mp, st); pf = np.array(self.panel_of_face); k = bend*sm[self.B].mean(1); k[pf[ta] != pf[tb]] *= seam_bend
        r = np.random.default_rng(2).permutation(len(self.B)); self.B, self.BW, self.bk = self.B[r], self.BW[r], k[r]
        self.T = np.zeros((0, 2), np.int64); self.TL = np.zeros(0); self.pin_i = np.zeros(0, np.int64); self.pin_t = np.zeros((0, 3)); self.SP = np.zeros((0, 2), np.int64); self.flip = 0
        A1 = csr_matrix((np.ones(len(self.E)*2, np.int8), (np.r_[self.E[:, 0], self.E[:, 1]], np.r_[self.E[:, 1], self.E[:, 0]])), shape=(m, m)); K = A1+A1@A1; K = K+K@A1; K = K.tocoo(); self.near = np.unique(K.row.astype(np.int64)*m+K.col); return self
    def tether(self, name, poly, lengths=(4., 11., 26.), dirs=(90, 0, 45, 135), slack=1.0):
        """unilateral 'threads': two points of cloth can never be further apart in 3D than along the flat piece"""
        import shapely; o, n = self.off[name]; k = self.names.index(name); v = self.rest[k]; sh = self.attr['shrink'][k]; tr = cKDTree(v); g = poly.buffer(.05); Ts = []; Ls = []
        for L in lengths:
            for a in np.radians(dirs):
                q = v+L*np.array([np.cos(a), np.sin(a)]); d, j = tr.query(q); i = np.where(d < .75)[0]; j = j[i]; seg = shapely.linestrings(np.stack([v[i], v[j]], 1)); ok = shapely.covers(g, seg); i, j = i[ok], j[ok]
                Ts.append(np.stack([self.map[i+o], self.map[j+o]], 1)); m5 = [tr.query(v[i]+(v[j]-v[i])*q)[1] for q in (.1, .3, .5, .7, .9)]; fm = np.mean([sh[q] for q in m5], 0); Ls.append(self._len(v[i], v[j], fm, self.attr['sdir'][k][m5[2]])*slack)
        T = np.vstack(Ts).astype(np.int64); L = np.concatenate(Ls); r = np.random.default_rng(4).permutation(len(T)); keep = T[:, 0] != T[:, 1]; r = r[keep[r]]
        self.T = np.vstack([self.T, T[r]]); self.TL = np.r_[self.TL, L[r]]; return self
    def idx(self, panel, i): return self.map[np.asarray(i)+self.off[panel][0]]
    def pin(self, panel, i, target=None):
        ii = self.idx(panel, i); u, j = np.unique(ii, return_index=True); t = self.X[u] if target is None else np.asarray(target)[j]; self.pin_i = np.r_[self.pin_i, u].astype(np.int64); self.pin_t = np.vstack([self.pin_t, t]); self.im[u] = 0
    def unpin(self): self.im[self.pin_i] = 1/np.maximum(self.mass[self.pin_i], 1e-6); self.pin_i = np.zeros(0, np.int64); self.pin_t = np.zeros((0, 3))
    def self_pairs(self, r):
        p = cKDTree(self.X).query_pairs(r*1.8, output_type='ndarray').astype(np.int64)
        if len(p) == 0: self.SP = p.reshape(-1, 2); return
        m = len(self.X); self.SP = p[~np.isin(p[:, 0]*m+p[:, 1], self.near)]
    def run(self, sdf, frames, off=(0, 0), thick=.45, mu=.25, damp=2.5, sub=16, g=(0, 0, -981.), fps=30., self_r=0., verbose=True, load=.2):
        """load scales gravity AND bending together: same resting shape, far less solver stretch. sdf = (grid, origin, step); off = body offset at start/end (positive shrinks the body)"""
        t = time.time(); S, o, h = sdf; g = np.asarray(g, float)*load; dt = 1/fps/sub
        for f in range(frames):
            if self_r and f % 2 == 0: self.self_pairs(self_r)
            a = off[0]+(off[1]-off[0])*f/frames; b = off[0]+(off[1]-off[0])*(f+1)/frames; X0 = self.X.copy()
            self.flip = _steps(self.X, self.V, self.im, self.E, self.L0, self.ea, self.ec, self.B, self.BW, self.bk*load, S, np.asarray(o, float), float(h), a, b, thick, mu, g, dt, sub, damp, self.pin_i, self.pin_t, self.SP, self_r, self.T, self.TL, self.flip)
        if verbose:
            l = np.linalg.norm(self.X[self.E[:, 0]]-self.X[self.E[:, 1]], axis=1)/self.L0; print(f'  {frames:3d} fr {time.time()-t:5.1f}s  z[{self.X[:,2].min():6.1f},{self.X[:,2].max():6.1f}] |x|<{np.abs(self.X[:,0]).max():5.1f} move/frame {np.linalg.norm(self.X-X0,axis=1).mean():.3f} stretch p50 {np.percentile(l,50):.3f} p99 {np.percentile(l,99):.3f} p1 {np.percentile(l,1):.3f}', flush=True)
        return self
    def panel(self, name): o, n = self.off[name]; return self.X[self.map[o:o+n]].copy()
