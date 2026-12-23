"""Wrap artwork onto a rendered garment.
  shot = Shot('oversized-tee','front'); img = shot.compose(art={'front':RGBA,'back':RGBA,...}, color='#hex', trim='#hex', cord='#hex', inside=None) -> RGBA float (straight alpha)
Art images cover the WHOLE panel canvas (any resolution, aspect = canvas w:h)."""
import os, sys, json, numpy as np, cv2, functools
ROOT = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ROOT)
from atelier.core import hex2rgb, load, save, over, solid, resize
def exr(p):
    import OpenEXR
    with OpenEXR.File(p) as f:
        ch = f.channels(); k = 'RGBA' if 'RGBA' in ch else 'RGB'
        if k in ch: return np.asarray(ch[k].pixels, np.float32)
        return np.stack([np.asarray(ch[c].pixels, np.float32) for c in 'RGBA' if c in ch], -1)
lin = lambda c: np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4)
srgb = lambda c: np.where(c <= .0031308, c*12.92, 1.055*np.maximum(c, 1e-9)**(1/2.4)-.055)
def pack(gid):
    """convert raw EXR passes into one compact npz per view"""
    d = f'{ROOT}/garments/{gid}'; raw = f'{d}/raw'
    for vw in ('front', 'back'):
        if not os.path.exists(f'{raw}/{vw}_w.exr'): continue
        w, k, u = exr(f'{raw}/{vw}_w.exr'), exr(f'{raw}/{vw}_k.exr'), exr(f'{raw}/{vw}_uv.exr'); a = w[..., 3]
        np.savez_compressed(f'{d}/{vw}.npz', w=np.clip(w[..., :3].mean(-1), 0, 8).astype(np.float16), k=np.clip(k[..., :3].mean(-1), 0, 8).astype(np.float16), a=(np.clip(a, 0, 1)*255).astype(np.uint8), u=(np.clip(u[..., 0], 0, 1)*65535).astype(np.uint16), v=(np.clip(1-u[..., 1], 0, 1)*65535).astype(np.uint16), c=np.round(u[..., 2]*40).astype(np.uint8)*(u[..., 3] > .5))
def samp(T, u, v, mode=cv2.INTER_LINEAR):
    """sample image T at canvas coords u,v (0..1), in chunks (OpenCV remap is limited to 32767 columns)"""
    h, w = T.shape[:2]; return np.concatenate([cv2.remap(T, (u[j:j+30000]*w-.5)[None], (v[j:j+30000]*h-.5)[None], mode, borderMode=cv2.BORDER_CONSTANT)[0] for j in range(0, len(u), 30000)])
class Shot:
    def __init__(self, gid, view):
        self.gid, self.view = gid, view; d = f'{ROOT}/garments/{gid}'; z = np.load(f'{d}/{view}.npz'); self.spec = json.load(open(f'{d}/spec.json')); self.w = z['w'].astype(np.float32); self.k = z['k'].astype(np.float32); self.a = z['a'].astype(np.float32)/255; self.u = z['u'].astype(np.float32)/65535; self.v = z['v'].astype(np.float32)/65535; self.c = z['c']; self.names = self.spec['panels']
        t = f'{d}/trim.npz'; self.trim = {k: v for k, v in np.load(t).items()} if os.path.exists(t) else {}
    def compose(self, art=None, color='#888888', trim=None, cord=None, button=None, inside=None, label=None, exposure=1.0, contrast=1.0, sheen=1.0, zones=None):
        art = art or {}; H, W = self.c.shape; base = lin(hex2rgb(color)); alb = np.empty((H, W, 3), np.float32); alb[:] = base; n = len(self.names); c = self.c.astype(int)
        ins = lin(hex2rgb(inside)) if inside else base*.9
        for i, nm in enumerate(self.names):
            m = c == 2*(i+1); yy, xx = np.where(m); mi = c == 2*(i+1)+1; alb[mi] = ins
            if len(yy) == 0: continue
            u, v = self.u[yy, xx], self.v[yy, xx]; col = np.broadcast_to(base, (len(yy), 3)).copy()
            for z, zc in (zones or {}).items():
                if zc and nm in self.trim and z in self.spec.get('zones', []):
                    T = self.trim[nm]; bit = 1 << self.spec['zones'].index(z); t = samp(((T & bit) > 0).astype(np.float32), u, v)[:, None]; col = col*(1-t)+lin(hex2rgb(zc))*t
            if trim and nm in self.trim:
                T = self.trim[nm]; t = samp(((T & 1) > 0).astype(np.float32), u, v)[:, None]; col = col*(1-t)+lin(hex2rgb(trim))*t
            A = art.get(nm)
            if A is not None:
                h, w = A.shape[:2]; k = W/2/ (self.spec['canvas'][nm]['w']*1.0) ; p = A if A.dtype == np.float32 else A.astype(np.float32)/255; q = np.dstack([lin(p[..., :3])*p[..., 3:4], p[..., 3]]).astype(np.float32); sc = w/self.spec['canvas'][nm]['w']/self.spec['pxcm']/2
                if sc > 1.25: q = cv2.resize(q, (int(w/sc), int(h/sc)), interpolation=cv2.INTER_AREA); h, w = q.shape[:2]
                s = samp(q, u, v); col = col*(1-s[:, 3:4])+s[:, :3]
            alb[yy, xx] = col
        for code, val, dflt in ((20, cord, color), (22, button, color), (24, None, '#c9ccd0'), (28, None, color)): alb[c == code] = lin(hex2rgb(val or dflt))
        alb[c == 23] = .01
        lab = c == 26
        if lab.any() and label is not None: yy, xx = np.where(lab); h, w = label.shape[:2]; s = label[np.clip((self.v[yy, xx]*h).astype(int), 0, h-1), np.clip((self.u[yy, xx]*w).astype(int), 0, w-1)]; alb[yy, xx] = lin(s[:, :3])
        elif lab.any(): alb[lab] = lin(hex2rgb('#141414'))
        wt = (c > 0).astype(np.float32); A2 = cv2.resize(alb*wt[..., None], (W//2, H//2), interpolation=cv2.INTER_AREA); w2 = cv2.resize(wt, (W//2, H//2), interpolation=cv2.INTER_AREA)
        bad = w2 < .5; A2 = A2/np.maximum(w2, 1e-4)[..., None]
        if bad.any():   # rim pixels: borrow the nearest covered colour
            _, idx = cv2.distanceTransformWithLabels(bad.astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); ys, xs = np.where(~bad); L = idx[ys, xs]; o = np.zeros((idx.max()+1, 3), np.float32); o[L] = A2[ys, xs]; e = bad & (self.a > 0); A2[e] = o[idx[e]]
        a = np.maximum(self.a, 1e-4); D = np.maximum(self.w-self.k, 0)/a/.75; K = self.k/a*sheen; out = (A2*D[..., None]+K[..., None])*exposure; pk = out.max(-1, keepdims=True); tm = np.where(pk > .72, .72+.28*(1-np.exp(-(pk-.72)/.28)), pk); out = out*(tm/np.maximum(pk, 1e-5)); s = srgb(out)   # soft shoulder on the brightest channel only, so hue never drifts
        if contrast != 1: s = np.clip(.5+(s-.5)*contrast, 0, 1)
        return np.dstack([np.clip(s, 0, 1), self.a]).astype(np.float32)
def on_bg(img, bg='#d9dad7', shadow=.0):
    b = solid(img.shape[1], img.shape[0], bg); return over(b, img)
