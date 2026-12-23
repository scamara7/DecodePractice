"""Core raster helpers shared by every module and every design.

Conventions (please keep to them):
  image : np.float32 HxWx4, STRAIGHT alpha, sRGB values 0..1
  mask  : np.float32 HxW 0..1
  size  : centimetres; `ppcm` = pixels per centimetre (preview 24-40, print 100-118)
"""
import os, io, re, math, functools
import numpy as np, cv2
from PIL import Image
import resvg_py

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, 'fonts')
Image.MAX_IMAGE_PIXELS = None

# ---------- colour
def hex2rgb(h):
    if not isinstance(h, str): return np.asarray(h, np.float32)[:3]
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(c*2 for c in h)
    return np.array([int(h[i:i+2], 16)/255 for i in (0, 2, 4)], np.float32)
def rgb2hex(c): return '#%02x%02x%02x' % tuple(int(round(float(np.clip(v, 0, 1))*255)) for v in c[:3])
def mix(a, b, t):
    """mix two colours (hex or rgb) in linear-ish space"""
    a, b = hex2rgb(a)**2.2, hex2rgb(b)**2.2
    return np.clip(a*(1-t)+b*t, 0, 1)**(1/2.2)
def ramp(t, stops):
    """map array t (0..1) through colour stops [(pos,hex),...] or [hex,...]; returns HxWx3"""
    if not isinstance(stops[0], (tuple, list)): stops = [(i/(len(stops)-1), s) for i, s in enumerate(stops)]
    xs = [s[0] for s in stops]; cs = np.stack([hex2rgb(s[1]) for s in stops])
    return np.stack([np.interp(t, xs, cs[:, k]) for k in range(3)], -1).astype(np.float32)

# ---------- canvases and compositing
def blank(w, h): return np.zeros((int(round(h)), int(round(w)), 4), np.float32)
def solid(w, h, color, alpha=1.0):
    a = blank(w, h); a[..., :3] = hex2rgb(color); a[..., 3] = alpha; return a
def ink(mask, color, alpha=1.0):
    """flat ink through a mask"""
    m = np.asarray(mask, np.float32); out = np.empty(m.shape+(4,), np.float32)
    out[..., :3] = hex2rgb(color); out[..., 3] = np.clip(m*alpha, 0, 1); return out
def tone(gray, stops, alpha=None):
    """gradient-map a greyscale array through colour stops; alpha optional mask"""
    out = np.empty(gray.shape+(4,), np.float32); out[..., :3] = ramp(gray, stops)
    out[..., 3] = 1 if alpha is None else alpha; return out
def _blend(b, s, mode):
    if mode == 'normal': return s
    if mode == 'multiply': return b*s
    if mode == 'screen': return 1-(1-b)*(1-s)
    if mode == 'add': return np.minimum(1, b+s)
    if mode == 'overlay': return np.where(b < .5, 2*b*s, 1-2*(1-b)*(1-s))
    if mode == 'softlight': return (1-2*s)*b*b+2*s*b
    if mode == 'darken': return np.minimum(b, s)
    if mode == 'lighten': return np.maximum(b, s)
    raise ValueError(mode)
def over(dst, src, x=0, y=0, opacity=1.0, mode='normal'):
    """composite src over dst IN PLACE at integer pixel offset (crops safely). Returns dst."""
    H, W = dst.shape[:2]; h, w = src.shape[:2]; x, y = int(round(x)), int(round(y))
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x+w, W), min(y+h, H)
    if x1 <= x0 or y1 <= y0: return dst
    d = dst[y0:y1, x0:x1]; s = src[y0-y:y1-y, x0-x:x1-x]
    sa = s[..., 3:4]*opacity; da = d[..., 3:4]
    sc = s[..., :3] if mode == 'normal' else (1-da)*s[..., :3]+da*_blend(d[..., :3], s[..., :3], mode)
    oa = sa+da*(1-sa)
    d[..., :3] = np.where(oa > 1e-6, (sc*sa+d[..., :3]*da*(1-sa))/np.maximum(oa, 1e-6), 0)
    d[..., 3:4] = oa; return dst
def knock(img, mask):
    """multiply alpha by mask"""
    out = img.copy(); out[..., 3] *= mask; return out
def shadow(img_or_mask, dx, dy, sigma, color='#000000', opacity=.5):
    m = img_or_mask[..., 3] if img_or_mask.ndim == 3 else img_or_mask
    M = np.float32([[1, 0, dx], [0, 1, dy]]); s = cv2.warpAffine(m, M, (m.shape[1], m.shape[0]))
    return ink(blur(s, sigma), color, opacity)

# ---------- mask operations (radii in pixels)
def blur(a, sigma): return a if sigma <= 0 else cv2.GaussianBlur(a, (0, 0), float(sigma))
def sdf(mask):
    """signed distance in pixels, positive inside, sub-pixel at the edge"""
    b = (mask >= .5).astype(np.uint8)
    di = cv2.distanceTransform(b, cv2.DIST_L2, 5); do = cv2.distanceTransform(1-b, cv2.DIST_L2, 5)
    d = di-do; near = np.abs(d) <= 1.5
    d = np.where(near, (mask-.5)*1.0+np.where(mask >= .5, di-.5-.0, -(do-.5))*0 + (mask-.5), d)
    return d.astype(np.float32)
def grow(mask, r):
    """expand (r>0) or shrink (r<0) a mask with an anti-aliased edge"""
    b = (mask >= .5).astype(np.uint8)
    di = cv2.distanceTransform(b, cv2.DIST_L2, 5); do = cv2.distanceTransform(1-b, cv2.DIST_L2, 5)
    return np.clip(di-do+r+.5, 0, 1).astype(np.float32)
def outline(mask, inner, outer=0): return np.clip(grow(mask, outer)-grow(mask, -inner), 0, 1)
def smoothstep(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

# ---------- geometry
def grid(w, h, ppcm=None, center=True):
    """pixel-centre coordinate arrays X,Y (in cm if ppcm given), origin at centre by default"""
    y, x = np.mgrid[0:int(h), 0:int(w)].astype(np.float32)+.5
    if center: x -= w/2; y -= h/2
    return (x/ppcm, y/ppcm) if ppcm else (x, y)
def resize(a, w, h):
    w, h = int(round(w)), int(round(h)); down = w < a.shape[1]
    if a.ndim == 3 and a.shape[2] == 4:   # premultiply so edges stay clean
        p = a.copy(); p[..., :3] *= p[..., 3:4]
        p = cv2.resize(p, (w, h), interpolation=cv2.INTER_AREA if down else cv2.INTER_CUBIC)
        p = np.clip(p, 0, 1); p[..., :3] = np.where(p[..., 3:4] > 1e-5, p[..., :3]/np.maximum(p[..., 3:4], 1e-5), 0); return np.clip(p, 0, 1)
    return np.clip(cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA if down else cv2.INTER_CUBIC), 0, 1)
def warp(img, mapx, mapy):
    """sample img at pixel coords (mapx,mapy); transparent outside"""
    if img.ndim == 3 and img.shape[2] == 4:
        p = img.copy(); p[..., :3] *= p[..., 3:4]
        r = cv2.remap(p, mapx.astype(np.float32), mapy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
        r[..., :3] = np.where(r[..., 3:4] > 1e-5, r[..., :3]/np.maximum(r[..., 3:4], 1e-5), 0); return r
    return cv2.remap(img, mapx.astype(np.float32), mapy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
def rotate(img, deg, expand=True):
    h, w = img.shape[:2]; M = cv2.getRotationMatrix2D((w/2, h/2), deg, 1); W, H = w, h
    if expand:
        c, s = abs(M[0, 0]), abs(M[0, 1]); W, H = int(h*s+w*c)+2, int(h*c+w*s)+2; M[0, 2] += W/2-w/2; M[1, 2] += H/2-h/2
    p = img.copy()
    if img.ndim == 3: p[..., :3] *= p[..., 3:4]
    r = cv2.warpAffine(p, M, (W, H), flags=cv2.INTER_LINEAR)
    if img.ndim == 3: r[..., :3] = np.where(r[..., 3:4] > 1e-5, r[..., :3]/np.maximum(r[..., 3:4], 1e-5), 0)
    return r
def place(canvas, art, cx, cy, w=None, h=None, rot=0, opacity=1, mode='normal'):
    """scale art to w or h (px), rotate, centre it at (cx,cy) px"""
    if w or h:
        s = (w/art.shape[1]) if w else (h/art.shape[0]); art = resize(art, art.shape[1]*s, art.shape[0]*s)
    if rot: art = rotate(art, rot)
    return over(canvas, art, cx-art.shape[1]/2, cy-art.shape[0]/2, opacity, mode)

# ---------- vector -> raster
@functools.lru_cache(maxsize=1)
def _fontfiles(): return [os.path.join(FONTS, f) for f in sorted(os.listdir(FONTS)) if f.endswith('.ttf')]
def svg(src, w, h, fonts=False):
    """rasterise an SVG string to an image of w x h px. Prefer outlined paths (atelier.type) to <text>; set fonts=True if you use <text>."""
    src = src.strip()
    if src.endswith('.svg') and len(src) < 1000: src = open(src).read().strip()
    if not src.startswith('<svg'): src = f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {w} {h}">{src}</svg>'
    kw = dict(svg_string=src, width=int(round(w)), height=int(round(h)))
    if fonts: kw['font_files'] = _fontfiles()
    im = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(**kw)))).convert('RGBA')
    a = np.asarray(im, np.float32)/255
    if a.shape[:2] != (int(round(h)), int(round(w))): a = resize(a, w, h)
    return a.copy()
def svg_mask(src, w, h): return svg(src, w, h)[..., 3]
def path_mask(d, w, h, viewbox=None, stroke=None, rule='nonzero', cap='round', join='round'):
    """mask from an SVG path string. stroke=None fills it, else strokes with that width (viewBox units)"""
    vb = viewbox or (0, 0, w, h)
    st = f'fill="#000" fill-rule="{rule}"' if stroke is None else f'fill="none" stroke="#000" stroke-width="{stroke}" stroke-linecap="{cap}" stroke-linejoin="{join}"'
    return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]} {vb[1]} {vb[2]} {vb[3]}" preserveAspectRatio="none"><path d="{d}" {st}/></svg>', w, h)[..., 3]

# ---------- noise
def rng(seed=0): return np.random.default_rng(seed)
def noise(w, h, scale, seed=0, octaves=4, gain=.5):
    """smooth fractal value noise 0..1; `scale` = feature size in px of the first octave"""
    r = rng(seed); out = np.zeros((int(h), int(w)), np.float32); amp = 1; tot = 0; s = float(scale)
    for _ in range(octaves):
        gw, gh = max(2, int(math.ceil(w/s))+3), max(2, int(math.ceil(h/s))+3)
        g = r.random((gh, gw)).astype(np.float32)
        X, Y = np.meshgrid((np.arange(int(w))+.5)/s+1, (np.arange(int(h))+.5)/s+1)
        out += amp*cv2.remap(g, X.astype(np.float32), Y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT); tot += amp
        amp *= gain; s = max(1.0, s/2)
    o = out/tot; return np.clip((o-.5)*1.25+.5, 0, 1)
def grain(w, h, seed=0): return rng(seed).random((int(h), int(w)), dtype=np.float32)

# ---------- io
def save(path, a, ppcm=None):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    im = Image.fromarray((np.clip(a, 0, 1)*255+.5).astype(np.uint8))
    im.save(path, **({'dpi': (ppcm*2.54, ppcm*2.54)} if ppcm else {}), compress_level=4) if path.endswith('.png') else im.convert('RGB').save(path, quality=90)
    return path
def load(path):
    a = np.asarray(Image.open(path).convert('RGBA'), np.float32)/255; return a.copy()
def on(img, color):
    """flatten onto a colour for viewing"""
    b = solid(img.shape[1], img.shape[0], color); return over(b, img)
def contact(images, cols, bg='#808080', pad=16, cell=None):
    """tile images (flattened or not) into one sheet for review"""
    ims = [i if cell is None else resize(i, cell, i.shape[0]*cell/i.shape[1]) for i in images]
    cw = max(i.shape[1] for i in ims); ch = max(i.shape[0] for i in ims); rows = -(-len(ims)//cols)
    s = solid(cols*(cw+pad)+pad, rows*(ch+pad)+pad, bg)
    for k, i in enumerate(ims): over(s, i, pad+(k % cols)*(cw+pad)+(cw-i.shape[1])//2, pad+(k//cols)*(ch+pad)+(ch-i.shape[0])//2)
    return s
