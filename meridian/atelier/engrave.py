"""atelier.engrave: engraving, relief cutting, etching, stipple, halftone, guilloche and contour lines.

Every size is in cm or mm; `ppcm` only decides how finely the same drawing is sampled.
Tone convention: `gray` is 1 = light, 0 = dark. Results are INK masks (1 = ink), except where stated.
"""
from .core import *
import numba as nb
from numba import njit, prange
from scipy import ndimage as _ndi

LIGHT = (-.50, -.62, .60)          # top-left, towards the viewer (x right, y DOWN, z out of the page)

# =====================================================================================
#  low-level kernels
# =====================================================================================
@njit(parallel=True, cache=True, fastmath=True)
def _stroke_k(out, P, off, y0s, y1s):
    H, W = out.shape; B = 32
    for b in prange(B):
        ya = b*H//B; yb = (b+1)*H//B
        for s in range(len(off)-1):
            if y1s[s] < ya or y0s[s] > yb: continue
            for i in range(off[s], off[s+1]-1):
                x0 = P[i, 0]; y0 = P[i, 1]; r0 = P[i, 2]*.5; x1 = P[i+1, 0]; y1 = P[i+1, 1]; r1 = P[i+1, 2]*.5
                if r0 <= 0 and r1 <= 0: continue
                m = max(r0, r1)+1.0
                iy0 = max(int(min(y0, y1)-m), ya); iy1 = min(int(max(y0, y1)+m)+1, yb)
                if iy1 <= iy0: continue
                ix0 = max(int(min(x0, x1)-m), 0); ix1 = min(int(max(x0, x1)+m)+1, W)
                dx = x1-x0; dy = y1-y0; L2 = dx*dx+dy*dy+1e-12
                for y in range(iy0, iy1):
                    py = y+.5-y0
                    for x in range(ix0, ix1):
                        px = x+.5-x0; t = (px*dx+py*dy)/L2
                        t = 0. if t < 0 else (1. if t > 1 else t)
                        ex = px-t*dx; ey = py-t*dy; d = math.sqrt(ex*ex+ey*ey); r = r0+(r1-r0)*t
                        c = min(1., max(0., r-d+.5))-min(1., max(0., -r-d+.5))
                        if c > out[y, x]: out[y, x] = c

def _pack(paths):
    off = np.zeros(len(paths)+1, np.int64); off[1:] = np.cumsum([len(p) for p in paths])
    return (np.concatenate(paths).astype(np.float64) if len(paths) else np.zeros((0, 3))), off

def strokes(paths, w, h, ppcm, width_mm=.3, packed=None):
    """draw polylines given in cm. paths: list of Nx2 (constant width) or Nx3 arrays (third column = width in mm).
    w,h = canvas size in px. Returns an ink mask with analytic anti-aliasing."""
    ss = 1 if ppcm >= 75 else 2 if ppcm >= 38 else 3        # so a preview has the same tone as the print file
    if ss > 1:
        w, h = int(round(w)), int(round(h)); return cv2.resize(_strokes1(paths, w*ss, h*ss, ppcm*ss, width_mm, packed), (w, h), interpolation=cv2.INTER_AREA)
    return _strokes1(paths, w, h, ppcm, width_mm, packed)
def _strokes1(paths, w, h, ppcm, width_mm=.3, packed=None):
    out = np.zeros((int(round(h)), int(round(w))), np.float32)
    if packed is None:
        if not len(paths): return out
        P, off = _pack(paths)
    else: P, off = packed
    if P.shape[1] == 2: P = np.c_[P, np.full(len(P), width_mm)]
    P = P*np.array([ppcm, ppcm, ppcm/10.])
    if len(off) < 2 or not len(P): return out
    ne = off[1:] > off[:-1]; off = np.r_[off[:-1][ne], off[-1]]
    m = P[:, 2].max()/2+1
    _stroke_k(out, P, off, np.minimum.reduceat(P[:, 1], off[:-1])-m, np.maximum.reduceat(P[:, 1], off[:-1])+m)
    return out

@njit(parallel=True, cache=True, fastmath=True)
def _grad_k(phi, out):
    """|grad| from the calmer one-sided difference, so seams and occlusion edges never spike"""
    H, W = phi.shape
    for y in prange(H):
        for x in range(W):
            c = phi[y, x]
            a = abs(phi[y, x+1]-c) if x+1 < W else 1e9
            b = abs(c-phi[y, x-1]) if x > 0 else 1e9
            gx = min(a, b)
            a = abs(phi[y+1, x]-c) if y+1 < H else 1e9
            b = abs(c-phi[y-1, x]) if y > 0 else 1e9
            gy = min(a, b)
            out[y, x] = math.sqrt(gx*gx+gy*gy)

@njit(parallel=True, cache=True, fastmath=True)
def _lines_k(phi, g, lod, cov, along, ga, pitch, minw, maxfill, dots, rag, out):
    """swelling iso-lines of phi. g=|grad phi| per px, lod=log2 crowding, cov=ink wanted 0..1"""
    H, W = phi.shape; hasb = along.shape[0] == H
    for y in prange(H):
        for x in range(W):
            cv = cov[y, x]
            if cv <= .004: continue
            gg = g[y, x]
            if gg < 1e-7: continue
            l = lod[y, x]; L = math.floor(l); f = l-L; s = 2.0**L
            q = phi[y, x]/s; p = s/gg
            if p > 4*pitch: p = 4*pitch
            w = (f-.35)/.65; w = 0. if w < 0 else w; w = 1-w*w*(3-2*w)
            k0 = math.floor(q); best = 0.
            for kk in range(2):
                k = k0+kk; odd = int(abs(k)) & 1; wk = w if odd else 1.
                if wk <= .02: continue
                full = min(cv, maxfill)*p*2/(1+w); u = full/minw
                if u >= 1: wd = full
                else:
                    t = (u-.30)/.70; t = 0. if t < 0 else t; wd = minw*(t*t*(3-2*t))**.5
                wd *= wk
                if wd <= 0: continue
                d = abs(q-k)*p
                if dots > 0 and hasb and u < 1.9:
                    duty = (u-.75)/1.15; duty = 0. if duty < 0 else duty
                    per = dots; bb = along[y, x]/per+.5*odd; tb = (bb-math.floor(bb)-.5)
                    pp = per/max(ga[y, x], 1e-6)
                    if pp > 1.4*per: pp = 1.4*per
                    da = (abs(tb)-duty*.5)*pp
                    if u < 1: wd = minw*1.25*wk*min(1., max(0., (u-.22)/.5))
                    else: wd = wd*(1+.25*(1-duty))
                    if da > 0: d = math.sqrt(d*d+da*da)
                r = wd*.5
                c = min(1., max(0., r-d+.5))-min(1., max(0., -r-d+.5))
                if c > best: best = c
            if best > 0: out[y, x] = 1-(1-out[y, x])*(1-best)

@njit(parallel=True, cache=True, fastmath=True)
def _loz_k(p1, p2, g1, g2, l1, l2, amt, rad, out):
    """a dot in the heart of every lozenge between two crossing line families"""
    H, W = p1.shape
    for y in prange(H):
        for x in range(W):
            a = amt[y, x]
            if a <= .02 or g1[y, x] < 1e-7 or g2[y, x] < 1e-7: continue
            s1 = 2.0**math.floor(l1[y, x]); s2 = 2.0**math.floor(l2[y, x])
            q1 = p1[y, x]/s1; q2 = p2[y, x]/s2
            d1 = abs(q1-math.floor(q1)-.5)*s1/g1[y, x]; d2 = abs(q2-math.floor(q2)-.5)*s2/g2[y, x]
            r = rad*a; c = r-math.sqrt(d1*d1+d2*d2)+.5
            if c > 0: out[y, x] = max(out[y, x], min(1., c)*min(1., 2*r))

def _lod(g, pitch_px, ppcm, mask=None):
    """smoothed log2 crowding of a line family"""
    ok = (g > 1e-7) & (g < 50/pitch_px)
    if mask is not None: ok &= mask > .5
    ok = ok.astype(np.float32); l = np.where(ok > 0, np.log2(np.maximum(g, 1e-7)*pitch_px), 0).astype(np.float32)
    f = max(1, int(ppcm/20)); H, W = g.shape     # crowding is a slow field: smooth it small
    if f > 1:
        n = (max(2, W//f), max(2, H//f)); l = cv2.resize(l*ok, n, interpolation=cv2.INTER_AREA); o = cv2.resize(ok, n, interpolation=cv2.INTER_AREA)
    else: l = l*ok; o = ok
    s = .10*ppcm/f; l = cv2.GaussianBlur(l, (0, 0), s); o = cv2.GaussianBlur(o, (0, 0), s); l = l/np.maximum(o, 1e-3)
    return cv2.resize(l, (W, H), interpolation=cv2.INTER_LINEAR) if f > 1 else l

# =====================================================================================
#  forms: little 3D models that know their own surface, for engraving that truly follows form
# =====================================================================================
@njit(parallel=True, cache=True, fastmath=True)
def _raster_k(V, T, tid, Z, A, ID):
    """V: verts x,y,z,nx,ny,nz,u,v (px). A: HxWx5 -> nx,ny,nz,u,v"""
    H, W = Z.shape; B = 32; n = len(T)
    ymin = np.empty(n, np.float32); ymax = np.empty(n, np.float32)
    for i in prange(n):
        a = V[T[i, 0], 1]; b = V[T[i, 1], 1]; c = V[T[i, 2], 1]; ymin[i] = min(a, b, c); ymax[i] = max(a, b, c)
    for b in prange(B):
        ya = b*H//B; yb = (b+1)*H//B
        for i in range(n):
            if ymax[i] < ya or ymin[i] > yb: continue
            a0 = T[i, 0]; a1 = T[i, 1]; a2 = T[i, 2]
            x0 = V[a0, 0]; y0 = V[a0, 1]; x1 = V[a1, 0]; y1 = V[a1, 1]; x2 = V[a2, 0]; y2 = V[a2, 1]
            D = (x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
            if abs(D) < 1e-9: continue
            for y in range(max(ya, int(ymin[i])), min(yb, int(ymax[i])+1)):
                py = y+.5
                for x in range(max(0, int(min(x0, x1, x2))), min(W, int(max(x0, x1, x2))+1)):
                    px = x+.5
                    w1 = ((px-x0)*(y2-y0)-(x2-x0)*(py-y0))/D; w2 = ((x1-x0)*(py-y0)-(px-x0)*(y1-y0))/D; w0 = 1-w1-w2
                    if w0 < -1e-5 or w1 < -1e-5 or w2 < -1e-5: continue
                    z = w0*V[a0, 2]+w1*V[a1, 2]+w2*V[a2, 2]
                    if z > Z[y, x]:
                        Z[y, x] = z; ID[y, x] = tid[i]
                        for k in range(5): A[y, x, k] = w0*V[a0, 3+k]+w1*V[a1, 3+k]+w2*V[a2, 3+k]

@njit(parallel=True, cache=True, fastmath=True)
def _occl_k(Z, z, sc, dirs, radii, lx, ly, lz, reach, soft, ao, sh):
    """ambient occlusion and soft cast shadow. Z full-res height (px), z low-res copy (same units), sc=lowres/fullres"""
    H, W = Z.shape; h, w = z.shape; nd = len(dirs); nr = len(radii)
    ln = math.sqrt(lx*lx+ly*ly); ux = lx/ln; uy = ly/ln; slope = lz/ln; ns = 44 if reach > 0 else 0
    for y in prange(H):
        for x in range(W):
            z0 = Z[y, x]
            if z0 < -1e8: ao[y, x] = 1; sh[y, x] = 1; continue
            occ = 0.
            for i in range(nd):
                hm = 0.
                for j in range(nr):
                    r = radii[j]; a = (x+.5+dirs[i, 0]*r)*sc-.5; b = (y+.5+dirs[i, 1]*r)*sc-.5
                    ia = int(a); ib = int(b)
                    if a < 0 or b < 0 or ia >= w-1 or ib >= h-1: continue
                    fa = a-ia; fb = b-ib; z00 = z[ib, ia]; z01 = z[ib, ia+1]; z10 = z[ib+1, ia]; z11 = z[ib+1, ia+1]
                    zz = max(max(z00, z01), max(z10, z11)) if min(min(z00, z01), min(z10, z11)) < -1e8 else (z00*(1-fa)+z01*fa)*(1-fb)+(z10*(1-fa)+z11*fa)*fb
                    dz = zz-z0-.06*r-.5
                    if dz > 0:
                        s = dz/math.sqrt(dz*dz+r*r)*(1-.5*j/nr)
                        if s > hm: hm = s
                occ += hm
            ao[y, x] = 1-occ/nd
            m = 1.
            for i in range(1, ns+1):
                t = reach*(i/ns)**1.5; a = (x+.5+ux*t)*sc-.5; b = (y+.5+uy*t)*sc-.5
                ia = int(a); ib = int(b)
                if a < 0 or b < 0 or ia >= w-1 or ib >= h-1: break
                fa = a-ia; fb = b-ib; z00 = z[ib, ia]; z01 = z[ib, ia+1]; z10 = z[ib+1, ia]; z11 = z[ib+1, ia+1]
                zz = max(max(z00, z01), max(z10, z11)) if min(min(z00, z01), min(z10, z11)) < -1e8 else (z00*(1-fa)+z01*fa)*(1-fb)+(z10*(1-fa)+z11*fa)*fb
                c = (z0+t*slope-zz)/(soft*t+.8)+.75; e = t/reach; c += e*e*e*1.2
                if c < m:
                    m = c
                    if m <= 0: m = 0.; break
            sh[y, x] = m

@njit(parallel=True, cache=True, fastmath=True)
def _joint_k(Z, zc, a, b, k, tol, A, B):
    """bring half-size light maps back to full size without bleeding over depth edges"""
    H, W = Z.shape; h, w = zc.shape
    for y in prange(H):
        for x in range(W):
            z = Z[y, x]
            if z < -1e8: A[y, x] = 1; B[y, x] = 1; continue
            fy = (y-k//2)/k; fx = (x-k//2)/k; iy = int(math.floor(fy)); ix = int(math.floor(fx)); sa = 0.; sb = 0.; sw = 0.
            for j in range(2):
                for i in range(2):
                    yy = min(h-1, max(0, iy+j)); xx = min(w-1, max(0, ix+i)); wt = (abs(1-j-(fy-iy))+.01)*(abs(1-i-(fx-ix))+.01)/(1+((zc[yy, xx]-z)/tol)**2)**2+1e-12
                    sa += wt*a[yy, xx]; sb += wt*b[yy, xx]; sw += wt
            A[y, x] = sa/sw; B[y, x] = sb/sw

def _light(N, Z, ppcm, light=LIGHT, ambient=.16, ao=1., cast=1., rim=.25, bounce=.22, reach_cm=6., ao_cm=1.6):
    """engraver's lighting: diffuse + occlusion + soft cast shadow + a darkened turning edge. Z in px, -1e9 = empty."""
    L = np.array(light, np.float32); L /= np.linalg.norm(L); H, W = Z.shape; reach_cm = reach_cm if cast > 0 else 0
    f = max(1, int(round(ppcm/36.))); z = np.ascontiguousarray(Z[f//2::f, f//2::f])
    A = np.linspace(0, 2*np.pi, 12, endpoint=False)+.2; dirs = np.stack([np.cos(A), np.sin(A)], 1).astype(np.float32)
    rad = (np.array([.06, .14, .3, .55, 1.])*ao_cm*ppcm).astype(np.float32)
    oa = np.empty_like(Z); sh = np.empty_like(Z)
    k = 1 if ppcm < 50 else 2 if ppcm < 100 else 3
    if k == 1: _occl_k(Z, z, 1/f, dirs, rad, L[0], L[1], L[2], reach_cm*ppcm, .22, oa, sh)
    else:
        zc = np.ascontiguousarray(Z[k//2::k, k//2::k]); a, b = np.empty_like(zc), np.empty_like(zc); q = zc/k; q[zc < -1e8] = -1e9; zz = z/k; zz[z < -1e8] = -1e9
        _occl_k(q, zz.astype(np.float32), k/f, dirs, rad/k, L[0], L[1], L[2], reach_cm*ppcm/k, .22, a, b); _joint_k(Z, zc, a, b, k, .05*ppcm, oa, sh)
    dif = np.clip(N[..., 0]*L[0]+N[..., 1]*L[1]+N[..., 2]*L[2], 0, 1)
    dif *= 1-cast+cast*smoothstep(0, 1, sh); oa = 1-ao*(1-oa)
    g = ambient*oa*(.65+.35*N[..., 2])+(1-ambient)*1.10*dif*(.35+.65*oa)
    if bounce:           # light thrown back from the ground: the glow on the shadow side every engraver leaves in
        b = np.clip(N[..., 0]*.62+N[..., 1]*.66+N[..., 2]*.10, 0, 1); g += bounce*b*b*oa*oa
    if rim: g *= 1-rim*np.clip(1-N[..., 2], 0, 1)**3
    return np.clip(g, 0, 1)

class Buffers:
    """what a form looks like at one resolution: gray, mask, height (cm), u, v (cm on the surface), id, normal"""

class Form:
    """A model built from surface patches; engrave_form() draws it at any resolution.
    surfaces: list of dicts X,Y,Z,U,V (2D arrays, cm; x right, y DOWN, z to viewer; origin = canvas centre)."""
    def __init__(s, surfaces, w_cm, h_cm, period=(None, None), light=LIGHT, **shade):
        s.surfaces = surfaces; s.w = w_cm; s.h = h_cm; s.period = period; s.light = light; s.shade = shade
    def render(s, ppcm):
        """-> Buffers with .gray .mask .height .u .v .id .normal .edge"""
        W, H = int(round(s.w*ppcm)), int(round(s.h*ppcm)); Vs, Ts, Is, o = [], [], [], 0
        for i, f in enumerate(s.surfaces):
            X, Y, Zz = [np.asarray(f[k], np.float64) for k in 'XYZ']; n, m = X.shape
            P = np.stack([X, Y, Zz], -1); du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0); N = np.cross(du, dv)
            for ax, c in ((1, f.get('close_u')), (0, f.get('close_v'))):      # weld normals over closed seams
                if c and ax == 1: N[:, 0] = N[:, -1] = N[:, 0]+N[:, -1]
                elif c: N[0] = N[-1] = N[0]+N[-1]
            N /= np.linalg.norm(N, axis=-1, keepdims=True)+1e-12
            V = np.stack([X*ppcm+W/2, Y*ppcm+H/2, Zz*ppcm, N[..., 0], N[..., 1], N[..., 2], f['U'], f['V']], -1).reshape(-1, 8)
            ix = np.arange(n*m).reshape(n, m); a, b, c, d = ix[:-1, :-1].ravel(), ix[:-1, 1:].ravel(), ix[1:, :-1].ravel(), ix[1:, 1:].ravel()
            Ts.append(np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, c], 1)])+o); Is.append(np.full(2*len(a), i, np.int32)); Vs.append(V); o += n*m
        Z = np.full((H, W), -1e9, np.float32); A = np.zeros((H, W, 5), np.float32); ID = np.full((H, W), -1, np.int32)
        _raster_k(np.concatenate(Vs).astype(np.float32), np.concatenate(Ts), np.concatenate(Is), Z, A, ID)
        b = Buffers(); N = A[..., :3]; N *= np.where(N[..., 2:3] < 0, -1, 1); N /= np.linalg.norm(N, axis=-1, keepdims=True)+1e-9
        b.mask = (ID >= 0).astype(np.float32); b.normal = N; b.u = A[..., 3].copy(); b.v = A[..., 4].copy(); b.id = ID; b.ppcm = ppcm
        b.gray = np.where(ID >= 0, _light(N, Z, ppcm, s.light, **s.shade), 1).astype(np.float32); b.height = np.where(ID >= 0, Z/ppcm, 0).astype(np.float32); b._z = Z
        return b

@njit(parallel=True, cache=True, fastmath=True)
def _edge_k(Z, ID, thr, thr2, out):
    """1 where this pixel is the NEAR side of a depth step (silhouettes and overlaps)"""
    H, W = Z.shape
    for y in prange(H):
        for x in range(W):
            z = Z[y, x]
            if z < -1e8: continue
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                a = y+dy; b = x+dx
                if a < 0 or b < 0 or a >= H or b >= W: continue
                dz = z-Z[a, b]
                if ID[a, b] != ID[y, x] and dz > thr2: out[y, x] = 1; break
                if dz > thr:
                    a2 = y-dy; b2 = x-dx           # ignore steep but continuous slopes
                    if 0 <= a2 < H and 0 <= b2 < W and (z-Z[a, b]) < 2.5*(Z[a2, b2]-z): continue
                    out[y, x] = 1; break

def silhouette(buf, w_mm=(.25, .7), step_cm=.10):
    """swelling contour line where a form ends or overlaps itself; heavier on the shadow side. buf = form.render(ppcm)"""
    e = np.zeros(buf.mask.shape, np.uint8); _edge_k(buf._z, buf.id, step_cm*buf.ppcm, .03*buf.ppcm, e)
    d = cv2.distanceTransform(1-e, cv2.DIST_L2, 5); near = buf._z > -1e8
    s = .12*buf.ppcm; dark = cv2.GaussianBlur((1-buf.gray)*buf.mask, (0, 0), s)/np.maximum(cv2.GaussianBlur(buf.mask, (0, 0), s), 1e-3)
    r = (w_mm[0]+(w_mm[1]-w_mm[0])*smoothstep(.15, .85, dark))*buf.ppcm/10
    return np.clip(r-d+.5, 0, 1).astype(np.float32)*near

def _uv(f, closeu=False, closev=False, first=False):
    """add arc-length-like U,V (cm) to a patch from its own geometry"""
    P = np.stack([f['X'], f['Y'], f['Z']], -1)
    du = np.linalg.norm(np.diff(P, axis=1), axis=-1).mean(0); dv = np.linalg.norm(np.diff(P, axis=0), axis=-1); dv = dv[:, 0] if first else dv.mean(1)
    f['U'] = np.broadcast_to(np.r_[0, np.cumsum(du)][None], P.shape[:2]); f['V'] = np.broadcast_to(np.r_[0, np.cumsum(dv)][:, None], P.shape[:2])
    f['close_u'] = closeu; f['close_v'] = closev; return f

def _rot(P, rx=0, ry=0, rz=0):
    rx, ry, rz = np.radians([rx, ry, rz]); c, s = np.cos, np.sin
    R = np.array([[c(rz), -s(rz), 0], [s(rz), c(rz), 0], [0, 0, 1]])@np.array([[1, 0, 0], [0, c(rx), -s(rx)], [0, s(rx), c(rx)]])@np.array([[c(ry), 0, s(ry)], [0, 1, 0], [-s(ry), 0, c(ry)]])
    return P@R.T
def _patch(P, rot=(0, 0, 0), at=(0, 0, 0), **k):
    P = _rot(P, *rot)+np.asarray(at, float); return _uv(dict(X=P[..., 0], Y=P[..., 1], Z=P[..., 2]), **k)

def sphere(d_cm=10, rot=(25, 0, -20), margin=.6):
    """ball with a tilted pole, so parallels read as latitude lines"""
    v, u = np.mgrid[1e-3:np.pi-1e-3:181j, 0:2*np.pi:361j]; r = d_cm/2
    P = r*np.stack([np.sin(v)*np.sin(u), -np.cos(v), np.sin(v)*np.cos(u)], -1); f = _patch(P, rot, closeu=True)
    f['U'] = u*r; f['V'] = v*r; return Form([f], d_cm+2*margin, d_cm+2*margin, (2*np.pi*r, None))
def torus(d_cm=12, tube=.3, rot=(58, 0, -18), margin=.6):
    """ring; `tube` = tube radius as a fraction of the outer radius"""
    R = d_cm/2*(1-tube); r = d_cm/2*tube; v, u = np.mgrid[0:2*np.pi:241j, 0:2*np.pi:721j]
    P = np.stack([(R+r*np.cos(v))*np.cos(u), r*np.sin(v), (R+r*np.cos(v))*np.sin(u)], -1); f = _patch(P, rot, closeu=True, closev=True)
    f['U'] = u*R; f['V'] = v*r; return Form([f], d_cm+2*margin, d_cm+2*margin, (2*np.pi*R, 2*np.pi*r))
def tube(curve, radius, w_cm, h_cm, closed=False, sides=96, **shade):
    """solid rope/pipe along a 3D curve (Nx3, cm). radius: number or array of N. Returns a Form."""
    C = np.asarray(curve, float); n = len(C)
    if closed and np.linalg.norm(C[0]-C[-1]) > 1e-6: C = np.vstack([C, C[:1]]); n += 1
    T = np.gradient(C, axis=0)
    if closed: T[0] = T[-1] = C[1]-C[-2]
    T /= np.linalg.norm(T, axis=1, keepdims=True); N = np.zeros_like(C); a = np.array([0, 0, 1.]); a = a-T[0]*(a@T[0]); N[0] = a/np.linalg.norm(a)
    for i in range(1, n): a = N[i-1]-T[i]*(N[i-1]@T[i]); N[i] = a/np.linalg.norm(a)
    Bn = np.cross(T, N)
    if closed:   # spread the frame's leftover twist along the loop
        ang = math.atan2(N[-1]@Bn[0], N[-1]@N[0]); t = np.linspace(0, -ang, n)[:, None]; N, Bn = N*np.cos(t)+Bn*np.sin(t), Bn*np.cos(t)-N*np.sin(t)
    th = np.linspace(0, 2*np.pi, sides+1)[:, None, None]; rr = np.broadcast_to(np.asarray(radius, float), (n,))[None, :, None]
    P = C[None]+rr*(np.cos(th)*N[None]+np.sin(th)*Bn[None]); f = _patch(P, closeu=closed, closev=True)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]; f['U'] = np.broadcast_to(s[None], P.shape[:2]); f['V'] = np.broadcast_to(th[..., 0]*float(np.mean(radius)), P.shape[:2])
    return Form([f], w_cm, h_cm, (s[-1] if closed else None, 2*np.pi*float(np.mean(radius))), **shade)
def torus_knot(d_cm=16, p=2, q=3, tube_r=.17, rot=(0, 0, 0), margin=.8):
    """(p,q) torus knot; tube_r as a fraction of the outer radius"""
    t = np.linspace(0, 2*np.pi, 1441); R = d_cm/2/(1+.42+tube_r)
    P = np.stack([(1+.42*np.cos(q*t))*np.cos(p*t), (1+.42*np.cos(q*t))*np.sin(p*t), .5*np.sin(q*t)], 1)*R
    return tube(_rot(P, *rot), tube_r*d_cm/2, d_cm+2*margin, d_cm+2*margin, closed=True)

def _revolve(prof, rmod=None, n=720, tilt=0, at=(0, 0, 0), a=(-100, 100), lift=0):
    """surface of revolution about the vertical axis. prof: Mx2 (radius,y). rmod(theta)->radius factor"""
    prof = np.asarray(prof, float); th = np.radians(np.linspace(a[0], a[1], n))[None]; r = prof[:, :1]*(1 if rmod is None else rmod(th)); y = np.repeat(prof[:, 1:2], n, 1)
    f = _patch(np.stack([r*np.sin(th), y, r*np.cos(th)], -1), (tilt, 0, 0), at)
    f['U'] = th*prof[:, 0].mean()*np.ones_like(r); return f
def _smooth_curve(p, n=200, closed=False):
    from scipy.interpolate import splprep, splev
    p = np.asarray(p, float); t, _ = splprep(p.T, s=0, per=closed, k=min(3, len(p)-1)); return np.stack(splev(np.linspace(0, 1, n), t), -1)

def column(w_cm=16, h_cm=24, flutes=24, tilt=11, shaft=.60):
    """fluted Ionic column: capital with two rolled volutes, egg moulding, abacus. shaft = shaft width / canvas width"""
    S = []; R = w_cm*.5*shaft; cap = 0.; bot = h_cm+4
    def ring(r, yy, a, b, n=60): t = np.linspace(-np.pi/2, np.pi/2, n); return np.c_[r+a*np.cos(t), yy+b*np.sin(t)]
    # shaft: round-headed flutes between thin fillets
    y0 = cap+.20*R; y = np.r_[np.linspace(y0, y0+.55*R, 90), np.linspace(y0+.56*R, bot, 90)]; yt = y0+.10*R; hw = np.pi*R/flutes*.80
    def fl(th):
        q = np.abs(((th*flutes/(2*np.pi)) % 1)-.5)*2/.80; e = np.clip((yt+hw-y[:, None])/hw, 0, 1); a = np.where(y[:, None] < yt, 0, 1-np.sqrt(q*q+e*e)**3.2)
        return 1-.115*np.clip(a, 0, 1)**.8
    S.append(_revolve(np.c_[R*(.93+.09*np.clip((y-y0)/h_cm, 0, 1)), y], fl, 1800))
    S.append(_revolve(ring(R*.93, cap+.17*R, .085*R, .055*R))); S.append(_revolve(ring(R*.92, cap+.075*R, .15*R, .065*R)))
    # echinus: a row of eggs in their shells
    t = np.linspace(0, 1, 90); prof = np.c_[R*(1.0+.26*np.sin(t*np.pi/2)), cap+.02*R-.42*R*t]
    def eggs(th):
        n = 20; q = np.abs(((th*n/(2*np.pi)) % 1)-.5)*2; T = t[:, None]; d = np.sqrt((q/.66)**2+((T-.62)/.56)**2)
        return 1+.085*np.sqrt(np.clip(1-(d/.80)**2, 0, 1))+.045*np.exp(-((d-1.02)/.085)**2)+.06*np.clip(1-(1-q)/.10, 0, 1)*(1-T)**.5
    S.append(_revolve(prof, eggs, 1600))
    yv = cap-.10*R; x0 = R*1.10; zf = R*1.10; band = lambda k: np.where(np.abs(k) > .64, np.sqrt(np.clip(1-((np.abs(k)-.82)/.18)**2, 0, 1)), .10+.30*(np.abs(k)/.64)**2)
    for sg in (-1, 1):     # volutes: a channelled band rolled along a tightening spiral, rising toward the eye
        th = np.linspace(0, 2*np.pi*2.85, 1500); rr = R*.62*np.exp(-th*.108); k = np.linspace(-1, 1, 49)[:, None]; wd = rr*.247
        a = -np.pi/2+th; q = rr-wd*(1-k); lift = .20*R*(1-np.exp(-th*.12))
        S.append(_patch(np.stack([sg*(x0+q*np.cos(a)), yv+q*np.sin(a), zf+.15*R*(.35+.65*np.exp(-th*.06))*band(k)+lift], -1), first=True))
        v, u = np.mgrid[0:np.pi/2:50j, 0:2*np.pi:160j]; e = R*.105
        S.append(_patch(np.stack([sg*x0+e*np.sin(v)*np.cos(u), yv+e*np.sin(v)*np.sin(u), zf+.17*R+e*.8*np.cos(v)], -1)))
        v, u = np.mgrid[0:1:14j, 0:2*np.pi:300j]; rr = R*.60*np.exp(-u*.108); a = -np.pi/2+u      # edge going back into the stone
        S.append(_patch(np.stack([sg*(x0+rr*np.cos(a)), yv+rr*np.sin(a), zf+.03*R-v*.5*R], -1)))
    x = np.linspace(-x0, x0, 240)[None]; k = np.linspace(-1, 1, 49)[:, None]; wd = R*.62*.247       # the channel that links them, sagging like cloth
    S.append(_patch(np.stack([x+0*k, yv-R*.62+wd*(1+k)+R*.06*(1-(x/x0)**2)**2-.108*x0*(1-np.abs(x/x0))*(x/x0)**4, zf+.15*R*band(k)+0*x], -1), first=True))
    v, u = np.mgrid[0:1:12j, -1:1:200j]; S.append(_patch(np.stack([u*x0*.98, yv-R*.68+v*R*.62, zf-.05*R+0*v], -1)))
    X = x0*1.10; x = np.linspace(-X, X, 400)[None]          # abacus: cyma, fillet, slab
    pr = np.array([[0, .00], [.02, .02], [.05, .13], [.12, .20], [.17, .21], [.171, .27], [.33, .27], [.331, .22], [.36, .22]])*R; t = np.linspace(0, len(pr)-1, 90); yy = np.interp(t, range(len(pr)), pr[:, 0]); zz = np.interp(t, range(len(pr)), pr[:, 1])
    S.append(_patch(np.stack([x*(1+zz[:, None]/X*.8), yv-R*.585-yy[:, None]+0*x, zf+zz[:, None]+0*x], -1)))
    for f in S:       # seen from slightly below, so every horizontal ring becomes an arc
        P = _rot(np.stack([f['X'], f['Y'], f['Z']], -1), tilt); f['X'], f['Y'], f['Z'] = P[..., 0], P[..., 1], P[..., 2]
    dy = -h_cm/2+.04*h_cm-min(f['Y'].min() for f in S)
    for f in S: f['Y'] = f['Y']+dy
    return Form(S, w_cm, h_cm, light=(-.50, -.55, .72), ambient=.20, cast=.86, reach_cm=.55*w_cm/2, ao_cm=.09*w_cm)

def rose(d_cm=20, petals=40, tilt=34, seed=5, open=1.0):
    """garden rose seen three-quarters from above; every petal knows its own grain (U across, V base to lip)"""
    r = rng(seed); S = []; R = d_cm/2
    for i in range(petals):
        t = (i+.5)/petals; az = i*2.39996+r.normal(0, .10); size = R*(.30+.60*t**.8)
        a0 = np.radians(3+38*t**1.3*open); a1 = np.radians(-18+118*t**1.15*open+r.normal(0, 5)); lip = np.radians(18+62*t+r.normal(0, 8))
        half = np.radians(92-34*t**.7+r.normal(0, 4)); v = np.linspace(0, 1, 90)[:, None]; u = np.linspace(-1, 1, 121)[None]
        ln = size*(1-.12*np.abs(u)**2.5-.42*np.abs(u)**9-.035*np.exp(-(u/.16)**2)*t)             # heart-shaped lip
        roll = 1+.55*np.abs(u)**2.5
        al = a0+(a1-a0)*v**1.4+lip*roll*smoothstep(.70, 1.0, v)**1.5
        al = np.broadcast_to(al, (90, 121)); dv = np.diff(v[:, 0], prepend=0)[:, None]
        rho = R*.045+R*.05*t+np.cumsum(np.sin(al)*dv, 0)*ln; h = np.cumsum(np.cos(al)*dv, 0)*ln
        wid = np.sin(np.clip(.16+v*.98, 0, 1)*np.pi/2)**.8*np.sqrt(np.clip(1-.50*smoothstep(.55, 1.04, v)**2, 0, 1))
        ps = az+u*half*wid; ph = r.random(3)*6.28
        ruf = (.020+.035*t)*size*smoothstep(.45, 1, v)*(np.sin(u*3.1+ph[0])+.6*np.sin(u*6.3+ph[1])); dish = -.05*size*(1-u*u)*np.sin(v*np.pi)*t
        rho = rho+ruf*np.cos(al)+dish; h = h-ruf*np.sin(al)-R*.36*t**1.6+(1-t)*R*.02
        P = np.stack([rho*np.cos(ps), rho*np.sin(ps), h], -1)
        f = _patch(P, (tilt, 0, 0)); f['U'] = u*half*wid*np.maximum(rho.mean(1, keepdims=True), .1*R)*1.0; S.append(f)
    v, u = np.mgrid[0:1:10j, 0:2*np.pi:90j]; f = _patch(np.stack([.42*R*v*np.cos(u), .42*R*v*np.sin(u), -.12*R-.1*R*v], -1), (tilt, 0, 0)); S.append(f)
    A = np.concatenate([np.stack([f['X'], f['Y']], -1).reshape(-1, 2) for f in S]); lo, hi = A.min(0), A.max(0); c = (lo+hi)/2; k = (d_cm-.8)/max(hi-lo)
    for f in S:
        f['X'] = (f['X']-c[0])*k; f['Y'] = (f['Y']-c[1])*k; f['Z'] = f['Z']*k; f['U'] = f['U']*k; f['V'] = f['V']*k
    return Form(S, d_cm, d_cm, ambient=.20, reach_cm=2.2, ao_cm=1.5, rim=.35)

def drapery(w, h, ppcm, folds=7, seed=3, pins=((.16, -.04), (.80, -.06)), depth_cm=1.6):
    """height map (cm) of cloth hung from pins (fractions of the canvas): radiating pleats plus swags between them"""
    W, H = w/ppcm, h/ppcm; X, Y = grid(w, h, ppcm, center=False); r = rng(seed); out = 0; wsum = 0
    n1 = noise(w, h, 5*ppcm, seed, 2)-.5
    for px, py in pins:
        dx, dy = X-px*W, Y-py*H; R = np.hypot(dx, dy); a = np.arctan2(dx, dy)+n1*.5*smoothstep(1, 12, R)
        f = np.sin(a*folds*1.9+r.random()*6)+.45*np.sin(a*folds*4.1+r.random()*6)*smoothstep(2, 9, R)
        k = np.exp(-(R/(.62*max(W, H)))**2); out = out+k*(1-np.abs(f*.72))**1*1.0*smoothstep(0, 3, R)**.5; wsum = wsum+k
    out = out/np.maximum(wsum, .15)
    x0, x1 = sorted((pins[0][0]*W, pins[-1][0]*W)); m = np.clip((X-x0)/(x1-x0+1e-6), 0, 1); s = 4*m*(1-m)
    q = (Y-s*.34*H)/(.085*H)+n1*1.2; sw = (.5+.5*np.cos(q*2*np.pi*.62))**1.6
    k = smoothstep(.25, .95, s)*np.exp(-((Y-.36*H)/(.36*H))**2); z = out*(1-.75*k)+sw*k*.9
    return blur((z*depth_cm).astype(np.float32), .16*ppcm)

# =====================================================================================
#  shading and direction fields
# =====================================================================================
def from_height(height, ppcm, mask=None, light=LIGHT, exaggerate=1., **shade):
    """engraver's shading (gray 0..1) of any height map in cm. shade: ambient ao cast rim reach_cm ao_cm"""
    z = (height*exaggerate*ppcm).astype(np.float32); gy, gx = np.gradient(z); N = np.stack([-gx, -gy, np.ones_like(z)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)
    if mask is not None: z = np.where(mask > .5, z, -1e9).astype(np.float32)
    kw = dict(rim=0., ambient=.16); kw.update(shade); g = _light(N, z, ppcm, light, **kw)
    return g if mask is None else np.where(mask > .5, g, 1).astype(np.float32)

def _fill(c, s, wgt, passes=9):
    """spread a sparse double-angle field smoothly over the canvas (pull-push), return theta"""
    P = [(c*wgt, s*wgt, wgt)]
    while min(P[-1][0].shape) > 3 and len(P) < passes: P.append(tuple(cv2.pyrDown(a)*(1 if k < 3 else 1) for k, a in enumerate(P[-1])))
    a, b, w = P[-1]; a, b = a/(w+1e-9), b/(w+1e-9)
    for A, B, Wt in reversed(P[:-1]):
        a = cv2.pyrUp(a, dstsize=(A.shape[1], A.shape[0])); b = cv2.pyrUp(b, dstsize=(A.shape[1], A.shape[0]))
        k = np.clip(Wt*3, 0, 1); a = a*(1-k)+k*A/(Wt+1e-9); b = b*(1-k)+k*B/(Wt+1e-9)
    return a, b
def dir_angle(w, h, deg=0): return np.full((int(h), int(w)), np.radians(deg), np.float32)
def dir_turn(theta, deg): return theta+np.float32(np.radians(deg))
def dir_mix(a, b, t):
    """blend two direction fields (t may be an array)"""
    return .5*np.arctan2(np.sin(2*a)*(1-t)+np.sin(2*b)*t, np.cos(2*a)*(1-t)+np.cos(2*b)*t).astype(np.float32)
def dir_smooth(theta, sigma_px): return .5*np.arctan2(blur(np.sin(2*theta), sigma_px), blur(np.cos(2*theta), sigma_px))
def dir_from_gradient(gray, ppcm, smooth_cm=.35, across=False):
    """strokes run ALONG the edges of a picture (across=True: over them, like ribs). Flat areas borrow from their neighbours."""
    f = max(1, ppcm/20); H, W = gray.shape; g = cv2.resize(gray.astype(np.float32), (int(W/f), int(H/f)), interpolation=cv2.INTER_AREA); pp = ppcm/f
    g = blur(g, .06*pp); gx = cv2.Sobel(g, cv2.CV_32F, 1, 0); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1)
    a, b, w = [blur(q, smooth_cm*pp) for q in (gx*gx-gy*gy, 2*gx*gy, gx*gx+gy*gy)]; n = np.hypot(a, b)+1e-12
    a, b = _fill(a/n, b/n, np.clip(n/(np.percentile(n, 70)+1e-9), 0, 1)**1.0+1e-5)
    t = .5*np.arctan2(blur(b, .15*pp), blur(a, .15*pp))+(0 if across else np.pi/2)
    c, s = [cv2.resize(q, (W, H), interpolation=cv2.INTER_LINEAR) for q in (np.cos(2*t), np.sin(2*t))]; return (.5*np.arctan2(s, c)).astype(np.float32)
def dir_from_form(buf, along='v', turn=0):
    """direction of the surface lines of a rendered Form (buf = form.render(ppcm)): feed woodcut, etch or line_engrave with it"""
    p = buf.u if along == 'u' else buf.v; k = max(1, int(buf.ppcm/30)); q = p[::k, ::k]; m = np.pad(q, 1, mode='edge'); a, b, c, d = m[1:-1, 2:]-q, q-m[1:-1, :-2], m[2:, 1:-1]-q, q-m[:-2, 1:-1]
    gx = np.where(np.abs(a) < np.abs(b), a, b); gy = np.where(np.abs(c) < np.abs(d), c, d); n = gx*gx+gy*gy+1e-12; w = buf.mask[::k, ::k]; pp = buf.ppcm/k
    A, B = _fill(((gx*gx-gy*gy)/n*w).astype(np.float32), (2*gx*gy/n*w).astype(np.float32), w+1e-5); A, B = blur(A, .05*pp), blur(B, .05*pp); H, W = p.shape
    A, B = [cv2.resize(z, (W, H), interpolation=cv2.INTER_LINEAR) for z in (A, B)]; return (.5*np.arctan2(B, A)+np.pi/2+np.radians(turn)).astype(np.float32)
def dir_from_skeleton(mask, ppcm, smooth_cm=.25, across=False):
    """strokes run along the limbs of a flat shape or letter (across=True: ribs over them)"""
    d = np.maximum(sdf(mask), 0)/ppcm; return dir_from_gradient(d/(d.max()+1e-6)*3, ppcm, smooth_cm, across)
def dir_from_curves(curves, w, h, ppcm):
    """direction field combed from a few hand-drawn guide curves (each Nx2, cm, top-left origin)"""
    f = max(1, ppcm/12); hh, ww = int(h/f), int(w/f); k = ppcm/f; c = np.zeros((hh, ww), np.float32); s = c.copy(); n = c.copy()
    for q in curves:
        q = _smooth_curve(q, 600)*k if len(q) > 2 else np.linspace(q[0], q[-1], 600)*k; t = np.gradient(q, axis=0); a = np.arctan2(t[:, 1], t[:, 0]); x, y = q[:, 0].astype(int), q[:, 1].astype(int)
        ok = (x >= 0) & (y >= 0) & (x < ww) & (y < hh); np.add.at(c, (y[ok], x[ok]), np.cos(2*a[ok])); np.add.at(s, (y[ok], x[ok]), np.sin(2*a[ok])); np.add.at(n, (y[ok], x[ok]), 1)
    m = n > 0; c[m] /= n[m]; s[m] /= n[m]; a, b = _fill(c, s, m.astype(np.float32)); a, b = blur(a, .5*k), blur(b, .5*k)
    a, b = [cv2.resize(q, (int(w), int(h)), interpolation=cv2.INTER_LINEAR) for q in (a, b)]; return (.5*np.arctan2(b, a)).astype(np.float32)

# =====================================================================================
#  evenly spaced streamlines: the draughtsman's hand
# =====================================================================================
@njit(cache=True, fastmath=True)
def _sl_k(th, mask, sep, dtest, step, maxn, order):
    H, W = th.shape; cs = sep; gh = int(H/cs)+2; gw = int(W/cs)+2
    head = np.full((gh, gw), -1, np.int64); nxt = np.full(maxn, -1, np.int64); P = np.empty((maxn, 2)); own = np.empty(maxn, np.int64); n = 0
    offs = [0]; ln = 0; buf = np.empty((200000, 2)); so = 0; line_q = 0; pq = 0; phase = 0
    while True:
        # next seed: beside existing lines first, then any uncovered spot
        found = False; sx = 0.; sy = 0.
        while not found:
            if pq < n*2:
                i = pq//2; sg = 1. if pq & 1 else -1.; pq += max(1, 1)
                a = P[i, 0]; b = P[i, 1]
                if a < 0 or b < 0 or a >= W or b >= H: continue
                t = th[int(b), int(a)]; sx = a-math.sin(t)*sep*sg; sy = b+math.cos(t)*sep*sg
            elif so < len(order):
                sx = order[so, 0]; sy = order[so, 1]; so += 1
            else: break
            if sx < 0 or sy < 0 or sx >= W or sy >= H or mask[int(sy), int(sx)] < .5: continue
            gx = int(sx/cs); gy = int(sy/cs); ok = True
            for yy in range(max(0, gy-1), min(gh, gy+2)):
                for xx in range(max(0, gx-1), min(gw, gx+2)):
                    j = head[yy, xx]
                    while j >= 0:
                        if (P[j, 0]-sx)**2+(P[j, 1]-sy)**2 < (sep*.98)**2: ok = False; break
                        j = nxt[j]
                    if not ok: break
                if not ok: break
            found = ok
        if not found: break
        cnt = [0, 0]; mid = 100000
        for side in range(2):
            x = sx; y = sy; t = th[int(y), int(x)]; ux = math.cos(t); uy = math.sin(t)
            if side: ux = -ux; uy = -uy
            m = 0
            while m < 99990:
                # midpoint step with bilinear double-angle-free sampling (sign aligned)
                ok = True
                for hs in range(2):
                    qx = x+ux*step*.5*hs-.5; qy = y+uy*step*.5*hs-.5
                    ix = int(qx); iy = int(qy)
                    if qx < 0 or qy < 0 or ix >= W-1 or iy >= H-1: ok = False; break
                    fx = qx-ix; fy = qy-iy; ax = 0.; ay = 0.
                    for jj in range(2):
                        for ii in range(2):
                            tt = th[iy+jj, ix+ii]; c = math.cos(tt); s = math.sin(tt)
                            if c*ux+s*uy < 0: c = -c; s = -s
                            wt = (fx if ii else 1-fx)*(fy if jj else 1-fy); ax += wt*c; ay += wt*s
                    nn = math.sqrt(ax*ax+ay*ay)
                    if nn < .3: ok = False; break
                    ax /= nn; ay /= nn
                    if hs == 1 and ax*ux+ay*uy < .80: ok = False; break
                    ux2 = ax; uy2 = ay
                if not ok: break
                ux = ux2; uy = uy2; x += ux*step; y += uy*step
                if x < 0 or y < 0 or x >= W or y >= H or mask[int(y), int(x)] < .5: break
                gx = int(x/cs); gy = int(y/cs)
                for yy in range(max(0, gy-1), min(gh, gy+2)):
                    for xx in range(max(0, gx-1), min(gw, gx+2)):
                        j = head[yy, xx]
                        while j >= 0:
                            if (P[j, 0]-x)**2+(P[j, 1]-y)**2 < dtest*dtest: ok = False; break
                            j = nxt[j]
                        if not ok: break
                    if not ok: break
                if ok and m > 0 and m % 4 == 0:      # do not spiral onto yourself
                    back = int(3*sep/step)
                    for k in range(0, m-back, 2):
                        kk = mid+(k+1 if side == 0 else -(k+1))
                        if (buf[kk, 0]-x)**2+(buf[kk, 1]-y)**2 < dtest*dtest: ok = False; break
                    if ok and side == 1:
                        for k in range(max(0, back-m), cnt[0], 2):
                            if (buf[mid+k+1, 0]-x)**2+(buf[mid+k+1, 1]-y)**2 < dtest*dtest: ok = False; break
                if not ok: break
                m += 1
                if side == 0: buf[mid+m, 0] = x; buf[mid+m, 1] = y
                else: buf[mid-m, 0] = x; buf[mid-m, 1] = y
            cnt[side] = m
        buf[mid, 0] = sx; buf[mid, 1] = sy; tot = cnt[0]+cnt[1]+1
        if tot < 3: continue
        if n+tot >= maxn: break
        for k in range(mid-cnt[1], mid+cnt[0]+1):
            P[n, 0] = buf[k, 0]; P[n, 1] = buf[k, 1]; own[n] = ln; gx = int(P[n, 0]/cs); gy = int(P[n, 1]/cs); nxt[n] = head[gy, gx]; head[gy, gx] = n; n += 1
        offs.append(n); ln += 1
    return P[:n].copy(), np.array(offs)

def streamlines(theta, ppcm, pitch_cm=.12, mask=None, merge=.55, min_len_cm=.4):
    """evenly spaced flowing lines through a direction field (angles in radians). Returns list of Nx2 arrays in cm.
    merge = how close (x pitch) two lines may drift before one stops."""
    H, W = theta.shape; k = 12/pitch_cm/ppcm*.5            # trace on a grid where one pitch = 6 cells
    k = min(k, 3000/max(H, W)); hh, ww = int(round(H*k)), int(round(W*k)); pp = ppcm*k
    c, s = [cv2.resize(q, (ww, hh), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR) for q in (np.cos(2*theta), np.sin(2*theta))]
    t = (.5*np.arctan2(s, c)).astype(np.float64); m = np.ones((hh, ww), np.float32) if mask is None else cv2.resize(mask.astype(np.float32), (ww, hh), interpolation=cv2.INTER_AREA)
    sep = pitch_cm*pp; q = max(1, int(sep)); yy, xx = np.mgrid[q//2:hh:q, q//2:ww:q]; o = np.stack([xx.ravel()+.5, yy.ravel()+.5], 1).astype(float)
    d = np.argsort(np.hypot(o[:, 0]-ww/2, o[:, 1]-hh/2), kind='stable'); st = max(.5, sep/6)
    P, off = _sl_k(t, m, sep, sep*merge, st, int(3.2*hh*ww/sep/st)+20000, o[d])
    P /= pp; L = min_len_cm/(st/pp); out = []
    for a, b in zip(off[:-1], off[1:]):
        if b-a < L: continue
        q = P[a:b]; u, v = q[1]-q[0], q[-1]-q[-2]
        if b-a > 40 and np.hypot(*(q[0]-q[-1])) < 1.6*pitch_cm and u@v > .7*np.hypot(*u)*np.hypot(*v):      # a loop that met its own start: join it smoothly
            c = 0
            while c < 24 and np.hypot(*(q[0]-q[-1-c])) < 1.3*pitch_cm or (q[0]-q[-1-c])@v < 0 and c < 24: c += 1
            q = q[:len(q)-c]; g = np.hypot(*(q[0]-q[-1])); v = q[-1]-q[-2]; n = max(3, int(g/(st/pp))+1); t = np.linspace(0, 1, n+1)[1:, None]
            m0, m1 = v/np.hypot(*v)*g, u/np.hypot(*u)*g; q = np.vstack([q, (2*t**3-3*t*t+1)*q[-1]+(t**3-2*t*t+t)*m0+(3*t*t-2*t**3)*q[0]+(t**3-t*t)*m1]); q[-1] = q[0]
        out.append(q)
    return out

def _sample(img, P, ppcm):
    """bilinear sample at cm points"""
    x = (P[:, 0]*ppcm-.5).astype(np.float32); y = (P[:, 1]*ppcm-.5).astype(np.float32); n = len(x); r = -(-n//4096)*4096
    X = np.pad(x, (0, r-n)).reshape(-1, 4096); Y = np.pad(y, (0, r-n)).reshape(-1, 4096)
    return cv2.remap(img, X, Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).ravel()[:n]
def _s1(a, s): return _ndi.gaussian_filter1d(a, s, mode='nearest') if len(a) > 3 else a

@njit(cache=True)
def _gap_k(P, off, sep, W, H):
    """mean distance to the neighbouring lines at every point (cm)"""
    gw = int(W/sep)+3; gh = int(H/sep)+3; head = np.full((gh, gw), -1, np.int64); n = len(P); nxt = np.empty(n, np.int64); own = np.empty(n, np.int64); out = np.empty(n)
    for s in range(len(off)-1):
        for i in range(off[s], off[s+1]):
            own[i] = s; gx = int(P[i, 0]/sep)+1; gy = int(P[i, 1]/sep)+1; nxt[i] = head[gy, gx]; head[gy, gx] = i
    for s in range(len(off)-1):
        for i in range(off[s], off[s+1]):
            a = max(off[s], i-1); b = min(off[s+1]-1, i+1); tx = P[b, 0]-P[a, 0]; ty = P[b, 1]-P[a, 1]; d0 = (1.35*sep)**2; d1 = d0
            gx = int(P[i, 0]/sep)+1; gy = int(P[i, 1]/sep)+1
            for yy in range(max(0, gy-2), min(gh, gy+3)):
                for xx in range(max(0, gx-2), min(gw, gx+3)):
                    j = head[yy, xx]
                    while j >= 0:
                        if own[j] != s:
                            ex = P[j, 0]-P[i, 0]; ey = P[j, 1]-P[i, 1]; d = ex*ex+ey*ey
                            if tx*ey-ty*ex > 0: d0 = min(d0, d)
                            else: d1 = min(d1, d)
                        j = nxt[j]
            out[i] = .5*(math.sqrt(d0)+math.sqrt(d1))
    return out

# =====================================================================================
#  LINE ENGRAVING
# =====================================================================================
def _cover(D, cross):
    """split wanted darkness into per-layer coverages so the crossed layers add back up to the right tone"""
    covs = []; rest = 1-D
    for t in reversed(cross):
        b = np.clip((D-t)/(1-t+1e-6), 0, 1)*.62; covs.append(b); rest = rest/(1-b)
    return [np.clip(1-rest, 0, 1)]+covs[::-1]

def _phase_engrave(phases, D, ppcm, lpcm, min_mm, max_fill, cross, lozenge, fade, dash_mm, along=None, mask=None):
    """phases: list of functions/arrays (cm units) for each hatch level"""
    H, W = D.shape; out = np.zeros((H, W), np.float32); pitch = ppcm/lpcm; keep = []; e = np.zeros((0, 0), np.float32)
    covs = _cover(D, cross)
    for k, (ph, cv) in enumerate(zip(phases, covs)):
        ph = (ph() if callable(ph) else ph); g = np.empty_like(D); _grad_k(ph, g); l = _lod(g, pitch, ppcm, mask)
        al, ga, dots = e, e, 0.
        if k == 0 and fade == 'dots' and along is not None: al = (along() if callable(along) else along)/ppcm*1.; ga = np.empty_like(D); al = al*ppcm; _grad_k(al, ga); dots = dash_mm*ppcm/10; al = al*ppcm; ga *= ppcm
        _lines_k(ph, g, l, cv.astype(np.float32), al, ga, pitch, max(min_mm*ppcm/10, .35), max_fill, dots, 0., out)
        if lozenge and k < 2: keep.append((ph, g, l))
    if lozenge and len(keep) == 2:
        amt = (smoothstep(.0, .10, covs[1])*(1-smoothstep(.55, .8, D))).astype(np.float32)
        _loz_k(keep[0][0], keep[1][0], keep[0][1], keep[1][1], keep[0][2], keep[1][2], amt, max(.13*pitch, min_mm*ppcm/20*1.15), out)
    return out

def _prep(gray, mask, invert, curve, blur_px):
    D = np.asarray(gray, np.float32) if invert else 1-np.asarray(gray, np.float32)
    if curve != 1: D = np.clip(D, 0, 1)**curve
    if blur_px > .3: D = blur(D, blur_px)
    return np.clip(D, 0, 1) if mask is None else np.clip(D, 0, 1)*(mask > .02)

def line_engrave(gray, direction='form', lpcm=9, ppcm=40, *, height=None, bend=1.1, angle=0, cross=(.50, .76), cross_angle=52, min_mm=.24,
                 max_fill=.86, lozenge=False, fade='taper', dash_mm=1.1, mask=None, invert=False, curve=1., centre=None):
    """Steel engraving of any grey image. Lines swell with darkness, taper to points in the light, cross in the shadow.
    direction : 'form'   parallel lines that bend over the relief (height map in cm, or guessed from the picture)
                number   straight ruling at that many degrees
                'rings' | 'spiral' | 'rays'  concentric about centre=(x,y) px ('spiral' is ONE unbroken line)
                array    HxW angles in radians (see dir_* helpers): freehand flowing lines
    cross     : darkness levels where 2nd / 3rd hatch layers begin; () = single line only
    invert    : True to print LIGHT ink on a dark garment (ink where the picture is light)"""
    H, W = gray.shape; ss = 2 if ppcm < 60 else 1
    if ss > 1:
        up = lambda a: None if a is None else (cv2.resize(np.asarray(a, np.float32), (W*ss, H*ss), interpolation=cv2.INTER_LINEAR))
        if isinstance(direction, np.ndarray): c, s = up(np.cos(2*direction)), up(np.sin(2*direction)); direction = .5*np.arctan2(s, c)
        r = line_engrave(up(gray), direction, lpcm, ppcm*ss, height=up(height), bend=bend, angle=angle, cross=cross, cross_angle=cross_angle, min_mm=min_mm, max_fill=max_fill, lozenge=lozenge,
                         fade=fade, dash_mm=dash_mm, mask=up(mask), invert=invert, curve=curve, centre=None if centre is None else (centre[0]*ss, centre[1]*ss))
        return cv2.resize(r, (W, H), interpolation=cv2.INTER_AREA)
    D = _prep(gray, mask, invert, curve, .012*ppcm); angs = [0]+[cross_angle*(1 if k % 2 == 0 else -1)*(1 if k < 2 else .5) for k in range(len(cross))]
    if isinstance(direction, np.ndarray):
        out = np.zeros((H, W), np.float32); covs = _cover(D, cross)
        for a, cv in zip(angs, covs):
            cs = blur(cv.astype(np.float32), .035*ppcm); need = cs > min_mm*lpcm/10*.30
            if not need.any(): continue
            L = streamlines(direction+np.float32(np.radians(a)), ppcm, 1/lpcm, cv2.dilate(need.astype(np.float32), np.ones((3, 3)), iterations=max(1, int(.04*ppcm)))*(1 if mask is None else mask > .5), min_len_cm=.35 if a == 0 else .7)
            if not L: continue
            P, off = _pack(L); gap = _gap_k(P, off, 1/lpcm, W/ppcm, H/ppcm); c = _sample(cs, P, ppcm); N = []
            for i, j in zip(off[:-1], off[1:]):
                q = L[len(N)]; gp = _s1(gap[i:j], 5); w = np.minimum(c[i:j], max_fill)*gp*10; u = w/min_mm; w = np.where(u >= 1, w, min_mm*np.sqrt(smoothstep(.3, 1., u)))
                s = np.arange(j-i)*np.hypot(*(q[1]-q[0])); e = np.minimum(s, s[-1]-s)/(.16+1.2*w/10); w = w if (q[0] == q[-1]).all() else w*np.sqrt(np.clip(e, 0, 1)); N.append(np.c_[q, _s1(w, 1.2)])
            out = 1-(1-out)*(1-strokes(N, W, H, ppcm))
    else:
        cx, cy = centre if centre is not None else (W/2, H/2)
        X = (np.arange(W, dtype=np.float32)+.5-cx)/ppcm; Y = ((np.arange(H, dtype=np.float32)+.5-cy)/ppcm)[:, None]
        if direction in ('rings', 'spiral', 'rays'):
            r = np.hypot(X, Y); th = np.arctan2(Y, X)
            if direction == 'spiral': D = np.maximum(D, min_mm*lpcm/10*1.02) if mask is None else np.where(mask > .02, np.maximum(D, min_mm*lpcm/10*1.02), D)
            if direction == 'rays': n = round(2*np.pi*min(W, H)/ppcm*.33*lpcm); ph = [th/(2*np.pi)*n]; cross = (); al = lambda: r
            else: ph = [r*lpcm-(th/(2*np.pi) if direction == 'spiral' else 0)]; cross = (); al = None
        else:
            if direction == 'form':
                h = pseudo_height(gray, ppcm) if height is None else height; h = np.asarray(h, np.float32)*bend; sy, sx = np.gradient(h[::4, ::4]*ppcm/4)
                sl = max(float(np.percentile(np.abs(sx*np.sin(np.radians(angle+a))-sy*np.cos(np.radians(angle+a))), 98.5)) for a in angs[:1]); h = h*min(1., .82/max(sl, 1e-6))     # steeper than this and lines would curl into eddies
            else: h = 0.; angle = direction
            def mk(a):
                a = np.radians(angle+a); return lambda: ((-X*np.sin(a)+Y*np.cos(a)+h)*lpcm).astype(np.float32)
            ph = [mk(a) for a in angs]; al = lambda: (X*np.cos(np.radians(angle))+Y*np.sin(np.radians(angle)))*np.ones((1, 1), np.float32)
        out = _phase_engrave(ph, D, ppcm, lpcm, min_mm, max_fill, cross, lozenge, fade, dash_mm, al, mask)
    return out if mask is None else out*np.clip(mask, 0, 1)

def pseudo_height(gray, ppcm, depth_cm=.5, smooth_cm=.5):
    """a believable relief guessed from tone, enough to make ruling lines bend around a picture"""
    g = gray.astype(np.float32); f = max(1, int(ppcm/12)); s = cv2.resize(g, (max(2, g.shape[1]//f), max(2, g.shape[0]//f)), interpolation=cv2.INTER_AREA); k = ppcm/f
    z = .5*blur(s, smooth_cm*.5*k)+.8*blur(s, smooth_cm*k)+blur(s, smooth_cm*2.2*k); z = (z-z.min())/(z.max()-z.min()+1e-6)*depth_cm
    return cv2.resize(z, (g.shape[1], g.shape[0]), interpolation=cv2.INTER_CUBIC)

def engrave_form(form, ppcm=40, lpcm=9, *, along='v', angle=0, cross=(.50, .76), cross_angle=52, min_mm=.24, max_fill=.86, lozenge=False, fade='taper', dash_mm=1.1,
                 contour_mm=(.25, .75), invert=False, curve=1., gray=None, buf=None):
    """The best-looking engraver: lines wrap the REAL surface of a Form (sphere, torus_knot, column, rose, tube...).
    along='v' : lines hold V constant (ALONG a tube, latitude on a ball); along='u' : the other way (RINGS round a tube).
    angle     : turns the ruling on the surface, degrees.   contour_mm=None removes the outline."""
    pp = ppcm
    while pp < 60: pp *= 2
    b = form.render(pp); D = _prep(b.gray if gray is None else gray(b), b.mask, invert, curve, 0)
    per = form.period; angs = [0]+[cross_angle*(1 if k % 2 == 0 else -1)*(1 if k < 2 else .5) for k in range(len(cross))]
    def mk(a):
        a = np.radians(a+angle+(0 if along == 'v' else 90)); cu, cv = -np.sin(a)*lpcm, np.cos(a)*lpcm
        if per[0]: cu = round(cu*per[0])/per[0]           # whole number of lines round a closed form: no seam
        if per[1]: cv = round(cv*per[1])/per[1]
        return lambda: b.u*np.float32(cu)+b.v*np.float32(cv)
    out = _phase_engrave([mk(a) for a in angs], D, pp, lpcm, min_mm, max_fill, cross, lozenge, fade, dash_mm, lambda: (b.u if along == 'v' else b.v), b.mask)
    out *= b.mask
    if contour_mm and not invert: out = np.maximum(out, silhouette(b, contour_mm))
    W, H = int(round(form.w*ppcm)), int(round(form.h*ppcm)); return out if pp == ppcm else np.clip(cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA), 0, 1)

# =====================================================================================
#  WOODCUT and ETCHING: cut and scratched by hand
# =====================================================================================
def _wob(n, step_cm, scale_cm, r):
    """smooth random wobble along a stroke, resolution independent"""
    m = max(4, int(n*step_cm/scale_cm)+4); return np.interp(np.arange(n)*step_cm/scale_cm, np.arange(m), r.standard_normal(m))

def woodcut(gray, ppcm=40, direction=None, *, pitch_mm=1.9, light=.18, clear=.96, stroke_cm=(1.0, 4.5), chatter=.6, rough_mm=.10, outline=None, mask=None, invert=False, seed=1):
    """Relief print: a solid black block with light carved out by a gouge. Every cut enters as a point, swells, and lifts out.
    direction : angle field (dir_*), number of degrees, or None = follow the form
    light     : tones darker than this stay solid black;  clear: tones lighter than this are fully cleared
    outline   : mask of lines the cutter must leave standing, e.g. silhouette(form.render(ppcm), (.5, 1.3))
    chatter   : 0..1, how many slivers of wood the gouge leaves standing in cleared areas
    Returns the INK (what the block prints). invert=True returns the cuts instead: light ink on a dark garment."""
    H, W = gray.shape; g = np.clip(gray, 0, 1).astype(np.float32); r = rng(seed); p = pitch_mm/10
    if direction is None: direction = dir_from_gradient(g, ppcm, .5)
    elif not isinstance(direction, np.ndarray): direction = dir_angle(W, H, direction)
    B = np.clip((blur(g, .03*ppcm)-light)/(clear-light), 0, 1.25)
    if outline is not None: B = B*(1-blur(cv2.dilate(outline, np.ones((3, 3))), .010*ppcm))
    m = (B > .01).astype(np.float32) if mask is None else (B > .01)*(mask > .5)
    L = streamlines(direction, ppcm, p, m.astype(np.float32), merge=.62, min_len_cm=.15); out = []
    for q in L:
        n = len(q); st = float(np.hypot(*(q[1]-q[0]))); b = _sample(B, q, ppcm); i = 0
        N = np.gradient(q, axis=0); N = np.c_[-N[:, 1], N[:, 0]]/st; q = q+N*(_wob(n, st, .55, r)*p*.07)[:, None]
        while i < n-3:
            v = float(np.clip(b[i:i+max(3, int(.3/st))].mean(), 0, 1)); ln = stroke_cm[0]+(stroke_cm[1]-stroke_cm[0])*v**1.3*r.uniform(.35, 1.0); e = min(n, i+max(5, int(ln/st)))
            if n-e < .35/st: e = n
            k = e-i; t = np.linspace(0, 1, k); a = min(.55, r.uniform(.30, .75)/(k*st)); z = min(.42, r.uniform(.14, .42)/(k*st))
            env = np.sin(np.pi/2*np.clip(t/a, 0, 1))**.9*np.clip(1-np.clip((t-1+z)/z, 0, 1)**1.7, 0, 1)
            w = np.clip(b[i:e], 0, 1.25)**.9*.93*pitch_mm*(.97+.05*r.standard_normal())*(1+.07*_wob(k, st, .16, r)); w = np.minimum(w, pitch_mm*.97)*env
            out.append(np.c_[q[i:e], np.where(w < .10, 0, w)]); i = e+max(1, int(r.uniform(.0, .07)*(1.4-v)/st))
    cut = strokes(out, W, H, ppcm)
    if clear < 1:      # cleared ground, except the slivers the gouge skipped
        c = smoothstep(1.0, 1.10, B)
        if chatter > 0:
            S = []
            for q in L:
                n = len(q); st = float(np.hypot(*(q[1]-q[0]))); i = int(r.uniform(0, 1.5)/st)
                while i < n-4:
                    k = min(n-i, int(r.uniform(.12, .75)/st)); t = np.linspace(0, 1, max(k, 3))[:k]
                    if r.random() < chatter*.55: S.append(np.c_[q[i:i+k]+N[0]*0+r.normal(0, .02, 2), np.sin(np.pi*t**.7)*r.uniform(.15, .5)*pitch_mm*.5])
                    i += k+int(r.uniform(.5, 3.0)/st)
            c = c*(1-strokes(S, W, H, ppcm))*1.; 
        cut = np.maximum(cut, c if outline is None else c*(1-outline))
    if rough_mm > 0:   # hand-cut edges and a breath of end grain
        a = rough_mm/10*ppcm*2.2; X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
        cut = cv2.remap(cut, X+(noise(W, H, .11*ppcm, seed+5, 2)-.5)*a, Y+(noise(W, H, .11*ppcm, seed+6, 2)-.5)*a, cv2.INTER_LINEAR)
    if invert: return cut if mask is None else cut*mask
    return (1-cut) if mask is None else (1-cut)*mask

def etch(gray, ppcm=40, direction=None, *, lpcm=9, levels=(.22, .42, .60, .78), angles=(0, 38, -32, 74), width_mm=(.22, .42), stroke_cm=(.8, 2.6), wobble=1., mask=None, invert=False, seed=2):
    """Etching needle: thin freehand hatching laid in passes, each deeper tone adds a pass at a new angle.
    direction None = 45 degree studio hatching; or number, or angle field."""
    H, W = gray.shape; D = _prep(gray, mask, invert, 1., .02*ppcm); r = rng(seed); out = np.zeros((H, W), np.float32); p = 1/lpcm
    if direction is None: direction = -48
    if not isinstance(direction, np.ndarray): direction = dir_angle(W, H, direction)
    sway = (noise(W, H, 6*ppcm, seed, 1)-.5)*np.float32(np.radians(26*wobble))
    for k, (lv, an) in enumerate(zip(levels, angles)):
        m = (D > lv-.05).astype(np.float32)
        if m.sum() < 9: continue
        S = []
        for q in streamlines(direction+np.float32(np.radians(an))+sway*(1 if k % 2 else -1), ppcm, p*(1+.10*k), m, merge=.5, min_len_cm=.2):
            n = len(q); st = float(np.hypot(*(q[1]-q[0]))); d = _sample(D, q, ppcm); N = np.gradient(q, axis=0); N = np.c_[-N[:, 1], N[:, 0]]/st; i = 0
            while i < n-3:
                e = min(n, i+max(5, int(r.uniform(*stroke_cm)/st)));
                if n-e < .3/st: e = n
                c = e-i; t = np.linspace(0, 1, c); s = q[i:e]+N[i:e]*((_wob(c, st, .8, r)*.10+r.normal(0, .12)+(t-.5)*r.normal(0, .22))*p*wobble)[:, None]
                x = np.clip((d[i:e]-lv+.05)/.28, 0, 1); w = (width_mm[0]+(width_mm[1]-width_mm[0])*x)*(.92+.12*_wob(c, st, .5, r)); L = c*st
                w = w*np.clip(t*L/.10, .35, 1)*np.clip((1-t)*L/.32, 0, 1)**.7; S.append(np.c_[s, np.maximum(w, 0)])
                i = e-int(r.uniform(-.06, .10)/st) if e < n else e
        out = 1-(1-out)*(1-strokes(S, W, H, ppcm))
    return out if mask is None else out*np.clip(mask+0, 0, 1)

# =====================================================================================
#  STIPPLE and HALFTONE
# =====================================================================================
@njit(parallel=True, cache=True)
def _own_k(lab, P, out):
    """polish a Voronoi labelling: each cell re-checks its neighbours' owners with exact distances"""
    H, W = lab.shape
    for y in prange(H):
        for x in range(W):
            b = lab[y, x]; bd = (P[b, 0]-x-.5)**2+(P[b, 1]-y-.5)**2
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    a = y+dy; c = x+dx
                    if a < 0 or c < 0 or a >= H or c >= W: continue
                    l = lab[a, c]; d = (P[l, 0]-x-.5)**2+(P[l, 1]-y-.5)**2
                    if d < bd: bd = d; b = l
            out[y, x] = b
@njit(parallel=True, cache=True, fastmath=True)
def _dots_k(out, X, Y, R, order_y):
    H, W = out.shape; B = 32
    for b in prange(B):
        ya = b*H//B; yb = (b+1)*H//B
        for i in range(len(X)):
            r = R[i]
            if Y[i]+r+1 < ya or Y[i]-r-1 > yb: continue
            for y in range(max(ya, int(Y[i]-r-1)), min(yb, int(Y[i]+r+2))):
                for x in range(max(0, int(X[i]-r-1)), min(W, int(X[i]+r+2))):
                    c = r-math.sqrt((x+.5-X[i])**2+(y+.5-Y[i])**2)+.5; c = min(c, 1.)*min(1., 2*r)
                    if c > out[y, x]: out[y, x] = c

def stipple(gray, ppcm=40, *, dot_mm=(.36, .85), density=1., iters=18, white=.035, max_dots=260000, mask=None, invert=False, curve=1., seed=3, points=False):
    """Blue-noise stippling: thousands of single dots, evenly spaced, never clumping, bigger and closer in the dark.
    dot_mm : smallest and largest dot diameter;  white: tones lighter than this get no dots at all
    points=True returns an Nx3 array (x cm, y cm, diameter mm) instead of the mask."""
    H, W = gray.shape; D = _prep(gray, mask, invert, curve, .02*ppcm); D = np.where(D < white, 0, D); wc, hc = W/ppcm, H/ppcm
    dia = lambda d: dot_mm[0]+(dot_mm[1]-dot_mm[0])*np.clip(d, 0, 1)**1.2
    q = min(40., (5.5e6/(wc*hc))**.5); w, h = int(round(wc*q)), int(round(hc*q)); d = np.clip(cv2.resize(D, (w, h), interpolation=cv2.INTER_AREA), 0, 1)
    rho = np.where(d > 0, -np.log(1-np.minimum(d, .93))*1.05/(np.pi/4*dia(d)**2/100)/q/q*density, 0).astype(np.float64)      # dots per cell
    n = int(rho.sum()); 
    if n > max_dots: rho *= max_dots/n; n = max_dots
    if n < 1: return np.zeros((0, 3)) if points else np.zeros((H, W), np.float32)
    r = rng(seed); c = np.cumsum(rho.ravel()); c /= c[-1]; ix = np.minimum(np.searchsorted(c, (np.arange(n)+r.random(n))/n), w*h-1)
    P = np.stack([ix % w+r.random(n), ix//w+r.random(n)], 1); yy, xx = np.mgrid[0:h, 0:w]; xx = xx.ravel()+.5; yy = yy.ravel()+.5; wt = (rho+rho.max()*1e-5).ravel(); wx, wy = wt*xx, wt*yy
    for it in range(iters):
        im = np.full((h, w), 255, np.uint8); px, py = np.clip(P[:, 0].astype(int), 0, w-1), np.clip(P[:, 1].astype(int), 0, h-1); im[py, px] = 0
        _, lab = cv2.distanceTransformWithLabels(im, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        lut = np.zeros(lab.max()+1, np.int64); lut[lab[py, px]] = np.arange(n); lab = lut[lab]; o = np.empty_like(lab); _own_k(lab, P, o); o = o.ravel()
        m = np.bincount(o, wt, n); ok = m > 0; C = np.stack([np.bincount(o, wx, n), np.bincount(o, wy, n)], 1); P[ok] = P[ok]+(C[ok]/m[ok, None]-P[ok])*(1.35 if it < iters-4 else 1)
        P[:, 0] = np.clip(P[:, 0], .01, w-.01); P[:, 1] = np.clip(P[:, 1], .01, h-.01)
    dd = d[np.clip(P[:, 1].astype(int), 0, h-1), np.clip(P[:, 0].astype(int), 0, w-1)]; ok = dd > 0; P = P[ok]/q; dm = dia(dd[ok])*(1+.05*r.standard_normal(ok.sum()))
    if points: return np.c_[P, dm]
    ss = 1 if ppcm >= 75 else 2 if ppcm >= 38 else 3; pp = ppcm*ss; out = np.zeros((H*ss, W*ss), np.float32); _dots_k(out, P[:, 0]*pp, P[:, 1]*pp, dm*pp/20, P[:, 1])
    return out if ss == 1 else cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA)

@njit(parallel=True, cache=True, fastmath=True)
def _ht_k(D, cell, ca, sa, shape, wamp, wlen, mind, out, lut):
    H, W = D.shape; n = len(lut)-1
    for y in prange(H):
        for x in range(W):
            d = D[y, x]
            if d <= mind: continue
            px = x+.5-W*.5; py = y+.5-H*.5; u = (px*ca+py*sa)/cell; v = (-px*sa+py*ca)/cell; k = 1.
            if shape == 3:
                f = 2*math.pi/wlen; v = v+wamp*math.sin(u*f); k = math.sqrt(1+(wamp*f*math.cos(u*f))**2)
            if shape == 1 or shape == 3:
                dist = abs(v-math.floor(v+.5)); r = .5*d; c = (r-dist)*cell/k+.5
            else:
                a = u-math.floor(u+.5); b = v-math.floor(v+.5)
                if shape == 0:
                    if d <= .5: r = lut[int(d*n)]; c = (r-math.sqrt(a*a+b*b))*cell+.5
                    else: r = lut[int((1-d)*n)]; a = .5-abs(a); b = .5-abs(b); c = .5-(r-math.sqrt(a*a+b*b))*cell
                else:
                    a = abs(a)*.86; b = abs(b); 
                    s = a/.86+b; t = math.sqrt(d*.5) if d <= .5 else 1-math.sqrt((1-d)*.5); c = (t-s)*cell*.7071+.5
            out[y, x] = min(1., max(0., c))

def halftone(gray, ppcm=40, *, lpi=25, angle=45, shape='round', min_dot=.03, max_dot=.985, wave=(.55, 5.), soft_cm=None, mask=None, invert=False, curve=1.):
    """Printer's screen with true tone. shape: 'round' (Euclidean: dots, then holes), 'line', 'diamond', 'wave'.
    lpi: lines per inch (12-20 bold graphic, 25-35 chest print, 45-55 photo).  wave = (height, length) in cells."""
    H, W = gray.shape; ss = 2 if ppcm < 60 else 1
    if ss > 1:
        up = lambda a: None if a is None else cv2.resize(np.asarray(a, np.float32), (W*2, H*2), interpolation=cv2.INTER_LINEAR)
        r = halftone(up(gray), ppcm*2, lpi=lpi, angle=angle, shape=shape, min_dot=min_dot, max_dot=max_dot, wave=wave, soft_cm=soft_cm, mask=up(mask), invert=invert, curve=curve); return cv2.resize(r, (W, H), interpolation=cv2.INTER_AREA)
    cell = ppcm*2.54/lpi; D = _prep(gray, mask, invert, curve, (.18*cell if soft_cm is None else soft_cm*ppcm)); D = np.where(D > max_dot, 1.05, D).astype(np.float32); a = np.radians(angle); out = np.zeros((H, W), np.float32)
    _ht_k(D, cell, np.cos(a), np.sin(a), dict(round=0, line=1, diamond=2, wave=3)[shape], wave[0], wave[1], min_dot, out, np.sqrt(np.linspace(0, 1, 2049)/np.pi)); return out if mask is None else out*np.clip(mask, 0, 1)

# =====================================================================================
#  CONTOUR (topographic) lines
# =====================================================================================
def contour(field, ppcm=40, *, levels=18, line_mm=.32, index_every=5, index_mm=.65, even=.7, smooth_cm=.25, min_len_cm=1.2, taper=False, labels=0, label_gap_cm=.9, mask=None):
    """Topographic lines of any field. even: 0 = true heights, 1 = lines spread evenly over the picture.
    Returns (ink mask, paths). Each path: dict(level=int, index=bool, closed=bool, pts=Nx2 cm, labels=[(x_cm,y_cm,deg,level),...]).
    labels=n leaves n clean gaps on each index line, where it runs straightest, ready for lettering."""
    from skimage.measure import find_contours
    H, W = field.shape; q = min(30., ppcm); w, h = int(round(W/ppcm*q)), int(round(H/ppcm*q)); f = cv2.resize(field.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA); f = blur(f, smooth_cm*q)
    M = None if mask is None else cv2.resize(mask.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) > .5; v = f if M is None else f[M]
    z = (f-v.min())/(np.ptp(v)+1e-9); qs = np.quantile((v-v.min())/(np.ptp(v)+1e-9), np.linspace(0, 1, 257)); z = (1-even)*z+even*np.interp(z, qs, np.linspace(0, 1, 257)); z = blur(z.astype(np.float32), .5*smooth_cm*q); paths = []; D = []
    for k in range(1, levels+1):
        for c in find_contours(z, k/(levels+1), mask=M):
            p = (c[:, ::-1]+.5)/q; s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
            if s[-1] < min_len_cm: continue
            cl = np.hypot(*(p[0]-p[-1])) < 1e-6; n = max(8, int(s[-1]/.035)); t = np.linspace(0, s[-1], n); p = np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], 1)
            p = _ndi.gaussian_filter1d(p[:-1] if cl else p, 2.5, axis=0, mode='wrap' if cl else 'nearest'); p = np.vstack([p, p[:1]]) if cl else p
            ix = index_every and k % index_every == 0; P = dict(level=k, index=bool(ix), closed=bool(cl), pts=p, labels=[]); lw = index_mm if ix else line_mm; wv = np.full(len(p), lw)
            if labels and ix and s[-1] > 6*label_gap_cm:
                st = s[-1]/(len(p)-1); g = int(label_gap_cm/st/2); tg = np.gradient(p, axis=0); an = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0])); bend = np.array([np.ptp(an[max(0, i-g):i+g+1]) for i in range(0, len(p), max(1, g//4))]); pos = np.arange(0, len(p), max(1, g//4)); used = []
                for i in pos[np.argsort(bend+np.where((pos < 2*g) | (pos > len(p)-2*g), 9, 0))]:
                    if len(used) >= labels or i < 2*g or i > len(p)-2*g: break
                    if any(abs(i-u) < 8*g for u in used): continue
                    used.append(i); a = np.degrees(an[i]) % 360; a = a-360 if a > 180 else a; a = a-180 if a > 90 else a+180 if a <= -90 else a
                    P['labels'].append((float(p[i, 0]), float(p[i, 1]), float(a), k)); wv[i-g:i+g+1] = 0
            if taper and not cl: wv = wv*np.clip(np.minimum(np.arange(len(p)), np.arange(len(p))[::-1])*.035/.5, 0, 1)
            paths.append(P); D.append(np.c_[p, wv])
    m = strokes(D, W, H, ppcm); return (m if mask is None else m*np.clip(mask, 0, 1)), paths

# =====================================================================================
#  GUILLOCHE: lathe work
# =====================================================================================
ROSETTES = {
    # r0,r1 = band as fraction of the radius; n = waves; strands; lobes,dep=(in,out) scalloped edges; h = 2nd harmonic; sw = strokes swell toward the outer (+) or inner (-) edge; lw = weight
    'banknote': [dict(r0=.755, r1=1., n=36, strands=10, lobes=12, dep=(.03, .03), h=.40, sw=.9, lw=1.1), dict(r0=.725, r1=.755, n=72, strands=2, lobes=12, dep=(.03, .03), h=0, lw=1.),
                 dict(r0=.44, r1=.725, n=24, strands=14, lobes=12, dep=(.055, .03), h=.30, sw=-.7), dict(r0=.44, r1=.60, n=48, strands=4, lobes=12, dep=(.055, -.045), h=0, lw=1.2),
                 dict(r0=.41, r1=.44, n=72, strands=2, lobes=12, dep=(.055, .055), h=0), dict(r0=.13, r1=.41, n=12, strands=20, lobes=12, dep=(.0, .055), h=.35, sw=.8), dict(r0=.13, r1=.20, n=36, strands=6, lobes=12, dep=(0, .02), h=0, lw=1.2)],
    'noon': [dict(r0=.60, r1=1., n=12, strands=26, lobes=12, dep=(0, .055), h=.42, sw=.9), dict(r0=.60, r1=.70, n=48, strands=6, lobes=12, dep=(0, .02), h=0, lw=1.1), dict(r0=.565, r1=.60, n=96, strands=2, lobes=12, dep=(0, 0), h=0),
             dict(r0=.25, r1=.565, n=24, strands=16, lobes=12, dep=(.05, .0), h=.25, sw=-.8), dict(r0=.10, r1=.25, n=12, strands=12, lobes=12, dep=(0, .05), h=0)],
    'lace': [dict(r0=.84, r1=1., n=60, strands=6, lobes=20, dep=(.02, .025), h=.3, sw=1.), dict(r0=.56, r1=.82, n=40, strands=10, lobes=20, dep=(.03, .02), h=.35, sw=-.8), dict(r0=.32, r1=.54, n=20, strands=14, lobes=20, dep=(.02, .03), h=.4, sw=.9), dict(r0=.32, r1=.41, n=60, strands=4, lobes=20, dep=(.02, .01), h=0), dict(r0=.08, r1=.30, n=20, strands=12, lobes=20, dep=(0, .02), h=.3, sw=-.6)],
}
def rosette(d_cm, ppcm=40, rings='banknote', *, line_mm=.20, edge_mm=.36, strands=1., rot=0., margin_cm=.2, seed=None, paths=False):
    """Banknote rosette. rings: a preset name or a list of ring dicts (see ROSETTES). seed=int invents a new one every time.
    strands scales density. Returns a square ink mask of d_cm + 2*margin_cm (or cm polylines with paths=True)."""
    R = d_cm/2; c = R+margin_cm; out = []
    if seed is not None:
        g = rng(seed); L = int(g.choice([8, 10, 12, 12, 16, 18])); e = np.cumsum(np.r_[0, g.uniform(.6, 1.4, int(g.integers(3, 6)))]); e0 = g.uniform(.08, .16); e = e0+(1-e0)*e/e[-1]; rings = []
        for a, b in zip(e[:-1], e[1:]):
            dp = g.uniform(.0, .055, 2)*g.choice([-1, 1, 1], 2); n = int(L*g.choice([1, 2, 2, 3])); rings.append(dict(r0=a, r1=min(1., b+.015)-(abs(dp[1]) if b > .99 else 0), n=n, strands=int(np.clip(330*(.35+a)/n, 5, 20)), lobes=L, dep=tuple(dp), h=g.choice([0, .25, .4]), sw=g.choice([-.8, .8, .9])))
            if g.random() < .7: rings.append(dict(r0=a, r1=a+(b-a)*g.uniform(.5, .8), n=n*2, strands=int(g.integers(4, 7)), lobes=L, dep=(dp[0], g.uniform(-.03, .03)), h=0))
    for k in (ROSETTES[rings] if isinstance(rings, str) else rings):
        th = np.linspace(0, 2*np.pi, int(max(2400, 90*max(k['n'], k['lobes'])))+1); lo = np.cos(k['lobes']*th); a = k['r0']+k['dep'][0]*lo; b = k['r1']+k['dep'][1]*(lo-1 if k['r1'] > .98 else lo); mid, hf = (a+b)/2, (b-a)/2; S = max(2, int(round(k['strands']*strands)))
        for j in range(S):
            p = 2*np.pi*j/S; w = np.cos(k['n']*th+p); hh = k.get('h', 0)
            if hh: w = (w+hh*np.cos(2*(k['n']*th+p)+np.pi/2+k.get('tw', 0)))/(1+hh*.62)
            w = np.clip(w, -1, 1); r = R*(mid+hf*w); q = th+np.radians(rot)-np.pi/2; out.append(np.c_[c+r*np.cos(q), c+r*np.sin(q), line_mm*k.get('lw', 1)*np.clip(1+k.get('sw', 0)*w, .55, 2.2)])
        if edge_mm:
            for e in (a, b): q = th+np.radians(rot)-np.pi/2; out.append(np.c_[c+R*e*np.cos(q), c+R*e*np.sin(q), np.full(len(th), edge_mm)])
    if paths: return out
    n = int(round(2*c*ppcm)); return strokes(out, n, n, ppcm)

def spirograph(d_cm, ppcm=40, *, teeth=(96, 35), pen=.75, repeats=1, spread=.12, line_mm=.25, rot=0., margin_cm=.2):
    """hypotrochoid: fixed ring and wheel tooth counts, pen = hole position 0..1.2. repeats nests copies with the pen moved by `spread` in total."""
    a, b = teeth; g = math.gcd(a, b); out = []; c = d_cm/2+margin_cm; t = np.linspace(0, 2*np.pi*(b//g), int(260*(a//g))+1)
    for j in range(repeats):
        p = pen-(spread*j/max(1, repeats-1) if repeats > 1 else 0); k = (a-b)/b; x = (a-b)*np.cos(t)+p*b*np.cos(k*t); y = (a-b)*np.sin(t)-p*b*np.sin(k*t); s = d_cm/2/((a-b)+pen*b); q = np.radians(rot); out.append(np.c_[c+s*(x*np.cos(q)-y*np.sin(q)), c+s*(x*np.sin(q)+y*np.cos(q)), np.full(len(t), line_mm)])
    n = int(round(2*c*ppcm)); return strokes(out, n, n, ppcm)

def guilloche_band(path, w, h, ppcm=40, *, band_cm=1.2, wave_cm=2.4, strands=12, harmonic=.14, bulge=0., line_mm=.20, edge_mm=.40, closed=None):
    """woven lathe band that follows any path (Nx2 cm). A whole number of waves is fitted so closed borders join perfectly.
    bulge>0 swells the band once per wave."""
    p = np.asarray(path, float); closed = np.hypot(*(p[0]-p[-1])) < 1e-4 if closed is None else closed; p = np.vstack([p, p[:1]]) if closed and np.hypot(*(p[0]-p[-1])) > 1e-4 else p
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; L = s[-1]; n = max(200, int(L/.02)); t = np.linspace(0, L, n); q = np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], 1)
    q = _ndi.gaussian_filter1d(q[:-1] if closed else q, 6, axis=0, mode='wrap' if closed else 'nearest'); q = np.vstack([q, q[:1]]) if closed else q
    T = np.gradient(q, axis=0)
    if closed: T[0] = T[-1] = q[1]-q[-2]
    T /= np.linalg.norm(T, axis=1, keepdims=True); N = np.c_[T[:, 1], -T[:, 0]]; k = 2*np.pi*max(1, round(L/wave_cm))*t/L; hf = band_cm/2*(1-bulge*.5*(1+np.cos(k))); out = []
    for j in range(strands):
        a = k+2*np.pi*j/strands; y = (np.cos(a)+harmonic*np.cos(3*a))/(1+harmonic); out.append(np.c_[q+N*(hf*np.clip(y, -1, 1))[:, None], line_mm*(1+.9*np.abs(np.clip(y, -1, 1))**3)])
    if edge_mm:
        for e in (-1, 1): out.append(np.c_[q+N*(hf*e)[:, None], np.full(len(q), edge_mm)])
    return strokes(out, w, h, ppcm)
def round_rect(w_cm, h_cm, r_cm, inset=0., n=900):
    """closed rounded-rectangle path in cm for guilloche_band"""
    x0, y0, x1, y1 = inset, inset, w_cm-inset, h_cm-inset; P = []
    for cx, cy, a in ((x1-r_cm, y0+r_cm, -90), (x1-r_cm, y1-r_cm, 0), (x0+r_cm, y1-r_cm, 90), (x0+r_cm, y0+r_cm, 180)): t = np.radians(np.linspace(a, a+90, 60)); P.append(np.c_[cx+r_cm*np.cos(t), cy+r_cm*np.sin(t)])
    P = np.vstack(P+[P[0][:1]]); return P

@njit(parallel=True, cache=True, fastmath=True)
def _turn_k(H, W, ppcm, cx, cy, kind, p, n, amp, out):
    """distance (cm) to the nearest V-cut and signed side, for each engine-turning pattern"""
    for y in prange(H):
        for x in range(W):
            X = (x+.5-cx)/ppcm; Y = (y+.5-cy)/ppcm; r = math.sqrt(X*X+Y*Y)+1e-9; t = math.atan2(X, -Y); best = 1e9
            if kind == 0 or kind == 1:      # barleycorn: rosette ring flips phase each step; flinque: phase advances slowly, waves radiate
                k0 = int(r/p)
                for k in range(k0-2, k0+4):
                    ph = (k & 1)*math.pi if kind == 0 else k*amp[1]
                    rk = k*p+amp[0]*p*math.cos(n*t+ph); dr = -amp[0]*p*n*math.sin(n*t+ph)/r
                    d = abs(r-rk)/math.sqrt(1+dr*dr)
                    if d < best: best = d
            elif kind == 2:                   # sunburst: radial cuts, doubled each time they spread too far
                a = t*n/(2*math.pi); best = abs(a-math.floor(a+.5))*2*math.pi*r/n
            elif kind == 3:                   # basket: over-under reeds in rings of sectors
                k = int(r/(4*p)); rc = (k+.5)*4*p; m = max(3, 2*int(math.pi*rc/(4*p)+.5)); a = t*m/(2*math.pi); s = math.floor(a); fa = a-s
                if (int(s)+k) & 1: q = r/p; best = abs(q-math.floor(q+.5))*p; e = min(fa, 1-fa)*2*math.pi*r/m
                else: q = fa*4; best = abs(q-math.floor(q+.5))/4*2*math.pi*r/m; e = min(r-k*4*p, (k+1)*4*p-r)
                best = min(best, e)
            elif kind == 4:                   # lancet: rose-window rings of pointed arches, each cut with nested grooves (log-polar, so arches grow outward)
                sc = 2*math.pi*r/n; a = t*n/(2*math.pi); b = math.log(r)*n/(2*math.pi); RH = .72; k0 = math.floor(b/RH)
                for k in range(int(k0)-1, int(k0)+3):
                    v = b-k*RH; u = a+(.5 if k & 1 else 0.); u = u-math.floor(u)-.5
                    if v > 0:
                        d = 1-max(math.sqrt((u-.5)**2+v*v), math.sqrt((u+.5)**2+v*v))
                        if d < 0: continue
                    else: d = .5-abs(u)
                    q = d/amp[1]; best = abs(q-math.floor(q+.5))*amp[1]*sc; break
            out[y, x] = best

def engine_turn(d_cm, ppcm=40, pattern='barleycorn', *, pitch_mm=1.2, n=48, amp=.5, drift=.35, inner=0., line_mm=.28, output='height'):
    """Rose-engine turning for watch dials. pattern: 'barleycorn' 'flinque' 'sunburst' 'basket' 'lancet'.
    pitch_mm = distance between cuts, n = waves, rays or arches round the dial (multiples of 12; lancet looks best at 24-36), amp = wave height in pitches, drift = phase step per ring (flinque).
    output='height': V-cut relief 0..1 (0 = bottom of the cut) for a metal shader;  'line': ink mask of the cuts, line_mm wide.  inner = blank centre (fraction)."""
    ss = 2 if d_cm*ppcm < 2400 else 1; ppcm = ppcm*ss
    n_ = int(round(d_cm*ppcm)); out = np.empty((n_, n_), np.float32); p = pitch_mm/10; 
    if pattern == 'sunburst': n = max(1, round(np.pi*d_cm/p/n))*n
    if pattern == 'lancet': n = n if n % 2 == 0 else n+1; drift = .5/int(np.clip(round(.5*np.pi*d_cm*.7/n/p), 2, 9))
    _turn_k(n_, n_, ppcm, n_/2, n_/2, dict(barleycorn=0, flinque=1, sunburst=2, basket=3, lancet=4)[pattern], p, n, np.array([amp, drift]), out)
    X, Y = grid(n_, n_, ppcm); r = np.hypot(X, Y); m = np.clip((d_cm/2-r)*ppcm+.5, 0, 1)*(np.clip((r-inner*d_cm/2)*ppcm+.5, 0, 1) if inner else 1)
    z = np.clip(out/(p*.5), 0, 1)*m if output == 'height' else np.clip(line_mm/20*ppcm-out*ppcm+.5, 0, 1)*m
    return z.astype(np.float32) if ss == 1 else cv2.resize(z.astype(np.float32), (int(round(n_/2)),)*2, interpolation=cv2.INTER_AREA)

def medal_lines(height, ppcm=40, *, lpcm=11, bend=.9, angle=0, line_mm=.30, swell=.9, light=LIGHT, mask=None):
    """Medal ruling, as on old banknotes and coin plates: one set of parallel lines whose bending alone models a relief.
    height in cm (lettering puffed with an sdf works beautifully). swell adds shadow-side weight."""
    g = from_height(height, ppcm, light=light, cast=0, ao=.4, ambient=.1, bounce=0); flat = 1/(1+1e-9); f = float(np.median(g[::8, ::8])); base = line_mm/10*lpcm
    D = np.clip(base*(1+swell*3*(f-g)), .3*base, .86); return line_engrave(1-D, 'form', lpcm, ppcm, height=height, bend=bend, angle=angle, cross=(), min_mm=.12, mask=mask)

if __name__ == '__main__':
    import sys
    O = os.path.join(ROOT, 'demos', 'engrave_'); pp = 60; want = sys.argv[1:]; P = lambda n: not want or n in want
    if P('column'): save(O+'column.png', on(ink(engrave_form(column(20, 27), pp, 8), '#14161c'), '#efe9db'), pp)
    if P('knot'):
        K = torus_knot(24); a = engrave_form(K, pp, 6, along='u', lozenge=True, cross_angle=58); b = engrave_form(K, pp, 7, along='v', invert=True)
        save(O+'knot.png', contact([on(ink(a, '#161616'), '#efe9db'), on(ink(b, '#e9e4d6'), '#0c0d10')], 2, '#808080', 0), pp)
    if P('rosette'):
        c = solid(27*pp, 27*pp, '#ece7d8'); over(c, ink(rosette(26, pp, 'lace', line_mm=.17, edge_mm=.3, margin_cm=.5), '#b9713a', .85)); m = rosette(19, pp, 'banknote'); X, Y = grid(m.shape[1], m.shape[0], pp)
        q = (c.shape[0]-m.shape[0])//2; over(c, ink((np.hypot(X, Y) < 9.5*(1-.03+.03*np.cos(12*(np.arctan2(Y, X)+np.pi/2)))).astype(np.float32), '#ece7d8'), q, q); over(c, ink(m, '#12352c'), q, q); save(O+'rosette.png', c, pp)
    if P('halftone'):
        R = rose(24); b = R.render(pp); sh = b.gray*b.mask; a = halftone(sh, pp, lpi=20, invert=True, curve=.85, mask=b.mask); d = halftone(b.gray, pp, lpi=13, angle=0, shape='wave', mask=b.mask)
        save(O+'halftone.png', contact([on(ink(a, '#f1ede2'), '#101113'), on(ink(d, '#7c1420'), '#e9dfcb')], 2, '#808080', 0), pp)
    if P('sheet'):
        pp = 50; R = rose(16); b = R.render(pp); g, m = b.gray, b.mask; n = g.shape[0]; dr = dir_from_form(b, 'u'); ol = silhouette(b, (.5, 1.2)); z = drapery(n, n, pp); C = []
        C.append(('#f0eadc', '#15161a', woodcut(g**.8, pp, dr, outline=ol, mask=m, pitch_mm=1.7))); C.append(('#f0eadc', '#2a2320', np.maximum(etch(g, pp, dr, mask=m), silhouette(b, (.2, .45))))); C.append(('#f0eadc', '#15161a', stipple(g, pp, mask=m, dot_mm=(.33, .75))))
        C.append(('#101114', '#e8e2d2', line_engrave(g*m, 'spiral', 5.5, pp, invert=True, min_mm=.2))); C.append(('#22301f', '#e3d9bd', line_engrave(from_height(z, pp), 'form', 8, pp, height=z, invert=True))); t = noise(n, n, 6*pp, 4, 3); C.append(('#d9582b', '#140f0c', contour(t, pp, levels=22)[0]))
        for q, k in (('barleycorn', 48), ('lancet', 24), ('basket', 48)): h = engine_turn(15.4, pp, q, n=k, pitch_mm=1.6); s_ = from_height(h*.05, pp, cast=0, ao=.6, bounce=0); w = solid(n, n, '#ece7da'); X, Y = grid(h.shape[1], h.shape[0], pp); over(w, tone(np.clip((s_-.05)*1.15, 0, 1), ['#0b0c0f', '#4b4d52', '#b9bab8', '#ffffff'], np.clip((7.7-np.hypot(X, Y))*pp+.5, 0, 1)), (n-h.shape[1])//2, (n-h.shape[0])//2); C.append((None, None, w))
        save(O+'sheet.png', contact([on(ink(i, f), p) if p else i for p, f, i in C], 3, '#808080', 12), pp)
