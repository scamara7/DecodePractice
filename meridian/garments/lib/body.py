"""Ghost mannequin as a signed-distance body -> mesh, with pose blending. Units: cm. x right, y depth (front = -y), z up (floor 0)."""
import numpy as np
from skimage import measure
from scipy.ndimage import gaussian_filter

def smin(a, b, k):
    h = np.clip(.5+.5*(b-a)/k, 0, 1); return b*(1-h)+a*h-k*h*(1-h)
def capsule(P, a, b, ra, rb):
    a, b = np.asarray(a, float), np.asarray(b, float); ab = b-a
    t = np.clip(((P-a)@ab)/(ab@ab), 0, 1); d = np.linalg.norm(P-(a+t[..., None]*ab), axis=-1); return d-(ra+(rb-ra)*t)
def ellipsoid(P, c, r):
    q = (P-np.asarray(c, float))/np.asarray(r, float); k0 = np.linalg.norm(q, axis=-1); k1 = np.linalg.norm(q/np.asarray(r, float), axis=-1)
    return k0*(k0-1)/np.maximum(k1, 1e-6)

TORSO = np.array([  # z, half width, half depth, y centre
 [82,16.5,11.0,.8],[88,17.6,11.8,.8],[94,17.6,11.8,.5],[101,16.4,11.0,0],[108,15.2,10.4,-.2],[116,15.9,10.9,-.2],[124,17.4,11.8,-.3],
 [131,18.8,12.3,-.4],[137,19.4,11.8,0],[142,18.8,10.6,.7],[146,16.8,9.2,1.2],[150,13.0,7.8,1.6],[154,8.6,6.9,1.6],[158,6.4,6.4,1.0]])

def torso(P, girth=1.0):
    z = P[..., 2]; a = np.interp(z, TORSO[:, 0], TORSO[:, 1])*girth; b = np.interp(z, TORSO[:, 0], TORSO[:, 2])*girth; c = np.interp(z, TORSO[:, 0], TORSO[:, 3])
    n = 2.35; q = (np.abs(P[..., 0]/a)**n+np.abs((P[..., 1]-c)/b)**n)**(1/n)
    d = (q-1)*np.minimum(a, b); return np.maximum(d, np.maximum(TORSO[0, 0]-z, z-TORSO[-1, 0]))

def arm_points(side, ang, elbow=6., fwd=4., elbow_fwd=10., hand=0., upper=29.5):
    """side -1/+1; ang = degrees from vertical; fwd = degrees the upper arm swings forward"""
    S = np.array([side*18.2, .8, 145.6]); a, f = np.radians(ang), np.radians(fwd)
    d = np.array([side*np.sin(a), -np.cos(a)*np.sin(f), -np.cos(a)*np.cos(f)]); E = S+upper*d
    a2, f2 = np.radians(ang-elbow), np.radians(fwd+elbow_fwd)
    d2 = np.array([side*np.sin(a2), -np.cos(a2)*np.sin(f2), -np.cos(a2)*np.cos(f2)]); return S, E, E+(26+hand)*d2
def leg_points(side, spread=6.):
    H = np.array([side*9.2, .6, 88.]); s = np.radians(spread); d = np.array([side*np.sin(s), 0, -np.cos(s)]); K = H+42*d; return H, K, K+40*np.array([side*np.sin(s*.8), .03, -np.cos(s*.8)])

def body(kind='top', arm=34., girth=1.0, head=False, spread=6., step=1.15, arm_girth=1.0, leg_girth=1.0, elbow=6., grid_only=False, arms=None, head_r=(8.0, 10.0, 12.2), head_c=(0, -1.6, 177), glute=1.0, wrist=3.2, leg_wide=0.):
    """returns dict(verts, faces, normals, skin weights for arms)"""
    if kind == 'top': lo, hi = (np.array([-92, -52, 48]), np.array([92, 30, 196 if head else 172])) if arms else (np.array([-75, -26, 60]), np.array([75, 30, 196 if head else 172]))
    else: lo, hi = np.array([-36, -24, 2]), np.array([36, 24, 118])
    n = np.ceil((hi-lo)/step).astype(int); ax = [lo[i]+step*np.arange(n[i]+1) for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).astype(np.float32)
    if kind == 'top':
        d = torso(P, girth)
        # lower trunk continues so long garments hang free
        d = np.minimum(d, np.maximum(capsule(P, (0, .8, 66), (0, .8, 90), 11.2*girth, 12*girth), P[..., 2]-92))
        d = smin(d, capsule(P, (0, 1.2, 148), (0, -.6, 170), 6.1, 5.9), 3.)
        for s in (-1, 1):
            d = smin(d, capsule(P, (s*6, 2., 153.5), (s*17.2, 1.2, 147.0), 4.6, 6.2), 4.)       # trapezius to deltoid
            S, E, W = arm_points(s, **(arms[0 if s < 0 else 1] if arms else dict(ang=arm, elbow=elbow))); a = np.minimum(capsule(P, S, E, 6.3*arm_girth, 4.9*arm_girth), capsule(P, E, W, 4.8*arm_girth, wrist)); d = smin(d, a, 2.6)
            d = smin(d, ellipsoid(P, (s*8.6, -8.6, 131.5), (9.4, 4.6, 6.6)), 3.2)                # pecs
        if head: d = smin(d, ellipsoid(P, head_c, head_r), 2.5)
    else:
        d = torso(P, girth); d = np.maximum(d, P[..., 2]-116)
        for s in (-1, 1):
            H, K, A = leg_points(s, spread); l = None
            for o in ((-leg_wide*.55, leg_wide) if leg_wide else (0.,)):      # two parallel legs = a flat, wide leg that spreads the trouser
                q = np.array([s*o, 0, 0]); c = np.minimum(capsule(P, H+q*.45, K+q, 9.6*leg_girth, 6.6*leg_girth), capsule(P, K+q, A+q, 6.3*leg_girth, 5.2*leg_girth)); l = c if l is None else smin(l, c, 3.)
            d = smin(d, l, 3.)
            d = smin(d, ellipsoid(P, (s*7.6, 7.2*glute, 90), (8.6*glute, 6.6*glute, 9)), 3.) if glute > 0 else d
    d = gaussian_filter(d, .8)
    if grid_only: return d.astype(np.float64), lo.astype(float), float(step)
    v, f, _, _ = measure.marching_cubes(d, 0, spacing=(step,)*3); v = v+lo
    f = f[:, ::-1] if _outward(v, f) < 0 else f
    return dict(v=v.astype(np.float32), f=f.astype(np.int32), n=normals(v, f))
def _outward(v, f): t = v[f]; return np.einsum('ij,ij->', np.cross(t[:, 1]-t[:, 0], t[:, 2]-t[:, 0]), t[:, 0]-v.mean(0))
def normals(v, f):
    t = v[f]; fn = np.cross(t[:, 1]-t[:, 0], t[:, 2]-t[:, 0]); n = np.zeros_like(v)
    for k in range(3): np.add.at(n, f[:, k], fn)
    return (n/np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)).astype(np.float32)

def rot(axis, ang):
    a = np.asarray(axis, float); a /= np.linalg.norm(a); t = np.radians(ang); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
def pose_arm(v, side, arm, R_shoulder, R_elbow=None, elbow=6., soft=7.):
    """re-pose one arm of a body mesh by smooth skinning (used for the walking tee)"""
    S, E, W = arm_points(side, arm, elbow); d = (E-S)/np.linalg.norm(E-S); t = (v-S)@d; lat = np.abs(v[:, 0]) > 15
    w = np.clip((t+soft*.55)/soft, 0, 1); w = w*w*(3-2*w)*lat*(v[:, 0]*side > 0)*(np.linalg.norm(v-S-np.clip(t, 0, 60)[:, None]*d, axis=1) < 17)
    out = v.copy()
    if R_elbow is not None:
        d2 = (W-E)/np.linalg.norm(W-E); t2 = (v-E)@d; we = np.clip((t2+4)/8, 0, 1); we = we*we*(3-2*we)*(w > .99); out = v+we[:, None]*((v-E)@R_elbow.T+E-v)
    return out+w[:, None]*((out-S)@R_shoulder.T+S-out)
