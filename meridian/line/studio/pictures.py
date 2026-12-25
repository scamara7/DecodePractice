"""Store pictures from the artwork code, one rendering per colorway.
  python3 pictures.py <studio folder> <out folder> [garment/hour ...]
i/<code>-<n>-f|b.webp  product photo 1200x1500, transparent      s/<code>.webp  card sheet, 5 colors across, front over back, 440x550 each
t/<code>-<n>.webp      cloth texture for the 3D view (see atlas()) atlas.json    where each cloth panel sits in that texture"""
import sys, os, json, time, functools, numpy as np, cv2
S, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); sys.path[:0] = [S, S+'/site']; os.environ.setdefault('MERIDIAN', S); os.chdir(S)
import studio as st, mock; from atelier.core import hex2rgb
CODE = dict(zip('essential-tee youth-tee walking-tee oversized-tee cotton-shorts wide-leg-pants wide-leg-unisex basketball-jersey football-jersey sweatshirt hoodie oversized-hoodie button-up'.split(), 'et yt wt ot cs wp wu bj fj sw hd oh bu'.split()))
lin, srgb = mock.lin, mock.srgb; W, H, CW, CH = 1200, 1500, 440, 550
@functools.lru_cache(None)
def atlas(gid, top=2048, kmax=16.):
    """panels stacked or side by side, whichever keeps more pixels per centimeter"""
    c = {p: (q['w'], q['h']) for p, q in st.spec(gid)['canvas'].items()}; f, b = c['front'], c['back']; hood = [p for p in c if p.startswith('hood')]
    best = None
    for side in (0, 1):
        pos = {'front': (0, 0), 'back': (f[0], 0) if side else (0, f[1])}; w = f[0]+b[0] if side else max(f[0], b[0]); h = max(f[1], b[1]) if side else f[1]+b[1]; x = 0; y0 = h
        for p in hood: pos[p] = (x, y0); x += c[p][0]; h = max(h, y0+c[p][1]); w = max(w, x)
        k = min(top/w, top/h, kmax)
        if best is None or k > best[0]+1e-6: best = (k, w, h, pos)
    k, w, h, pos = best; R = {p: [int(round(pos[p][0]*k)), int(round(pos[p][1]*k)), int(round(c[p][0]*k)), int(round(c[p][1]*k))] for p in c}
    return dict(w=int(np.ceil(w*k/4)*4), h=int(np.ceil(h*k/4)*4), k=round(k, 4), panels=R)
def cloth(sh, nm, c, A, w, h):
    """one whole panel, linear light: garment colour, coloured zones, trim, artwork"""
    o = np.empty((h, w, 3), np.float32); o[:] = lin(hex2rgb(c['garment']))
    T = sh.trim.get(nm); z = [(n, x) for n, x in (c.get('zones') or {}).items() if x and T is not None and n in sh.spec.get('zones', [])]; z = [(sh.spec['zones'].index(n), x) for n, x in z]+([(0, c['trim'])] if c.get('trim') and T is not None else [])
    for bit, x in z: t = cv2.resize(((T >> bit) & 1).astype(np.float32), (w, h), interpolation=cv2.INTER_AREA if T.shape[1] > w else cv2.INTER_LINEAR)[..., None]; o = o*(1-t)+lin(hex2rgb(x))*t
    if A is not None: q = np.dstack([lin(A[..., :3])*A[..., 3:4], A[..., 3]]).astype(np.float32); q = cv2.resize(q, (w, h), interpolation=cv2.INTER_AREA if A.shape[1] > w else cv2.INTER_CUBIC); q = np.clip(q, 0, 1); o = o*(1-q[..., 3:4])+q[..., :3]
    return o
@functools.lru_cache(None)
def label(): return cv2.resize(lin(cv2.imread(f'{S}/brand/label.png')[..., ::-1].astype(np.float32)/255).astype(np.float32), (324, 150), interpolation=cv2.INTER_AREA)
def photo(sh, P, c):
    """mock.Shot.compose at twice its size: the artwork is looked up at full resolution, only the soft shading is enlarged"""
    H_, W_ = sh.c.shape; k = sh.c.astype(int); base = lin(hex2rgb(c['garment'])); alb = np.empty((H_, W_, 3), np.float32); alb[:] = base; ins = lin(hex2rgb(c['inside'])) if c.get('inside') else base*.9
    for i, nm in enumerate(sh.names):
        alb[k == 2*(i+1)+1] = ins; yy, xx = np.where(k == 2*(i+1))
        if len(yy): alb[yy, xx] = mock.samp(P[nm], sh.u[yy, xx], sh.v[yy, xx])
    for code, v in ((20, c.get('cord') or c['garment']), (22, c.get('button') or c['garment']), (24, '#c9ccd0'), (28, c['garment'])): alb[k == code] = lin(hex2rgb(v))
    m = k == 26; alb[m] = mock.samp(label(), sh.u[m], sh.v[m]) if m.any() else 0          # the woven label in the neck, with the name on it
    alb[k == 23] = .01; up = lambda q: np.maximum(cv2.resize(q.astype(np.float32), (W_, H_), interpolation=cv2.INTER_CUBIC), 0); a = np.clip(up(sh.a), 0, 1); bad = k == 0
    _, ix = cv2.distanceTransformWithLabels(bad.astype(np.uint8), cv2.DIST_L2, 3, labelType=cv2.DIST_LABEL_PIXEL); ys, xs = np.where(~bad); o = np.zeros((ix.max()+1, 3), np.float32); o[ix[ys, xs]] = alb[ys, xs]; e = bad & (a > 0); alb[e] = o[ix[e]]
    # light is stored multiplied by coverage: enlarge both, then divide, so edge pixels keep the cloth's own light
    d = np.maximum(a, .02); D = up(np.maximum(sh.w-sh.k, 0))/d/.75; K = up(sh.k)/d*c.get('sheen', .55); q = alb*D[..., None]+K[..., None]; pk = q.max(-1, keepdims=True); tm = np.where(pk > .72, .72+.28*(1-np.exp(-(pk-.72)/.28)), pk); return np.dstack([np.clip(srgb(q*(tm/np.maximum(pk, 1e-5))), 0, 1), a]).astype(np.float32)
def lining(sh, inside=False):
    """hood pixels seen from inside show the lining, not the print on the outside; with inside=True the print is the lining and the outside is plain"""
    def side(s, i):
        m = (s.c == 2*(i+1)) | (s.c == 2*(i+1)+1); u, v = (np.where(m, q.astype(np.float32), 0) for q in (s.u, s.v)); g = lambda q, ax: np.roll(q, -3, ax)-np.roll(q, 3, ax); ok = cv2.erode(m.astype(np.uint8), np.ones((9, 9))) > 0
        j = np.where(ok, np.sign(g(u, 1)*g(v, 0)-g(u, 0)*g(v, 1)), 0).astype(np.float32); return m, cv2.blur(j, (15, 15))
    for i, nm in enumerate(sh['front'].names):
        if not nm.startswith('hood'): continue
        mb, jb = side(sh['back'], i); m, j = side(sh['front'], i); out = np.sign(jb[mb].sum()); s = sh['front'].c; s[m & (j*out < 0)] = 2*(i+1)+(not inside); s[m & (j*out > 0)] = 2*(i+1)+inside; sh['back'].c[mb] = 2*(i+1)+inside
def fresh():
    """designs may reuse a helper's file name: forget the last design's modules"""
    for k, m in list(sys.modules.items()):
        if '/designs/' in (getattr(m, '__file__', None) or ''): del sys.modules[k]
    sys.path[:] = [p for p in sys.path if '/designs/' not in p]
def frame(im, w, h):
    ys, xs = np.where(im[..., 3] > .02); q = im[ys.min():ys.max()+1, xs.min():xs.max()+1]; s = min(w*.90/q.shape[1], h*.88/q.shape[0]); p = np.dstack([q[..., :3]*q[..., 3:], q[..., 3:]]); p = np.clip(cv2.resize(p, (int(round(q.shape[1]*s)), int(round(q.shape[0]*s))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC), 0, 1); o = np.zeros((h, w, 4), np.float32); y, x = (h-p.shape[0])//2, (w-p.shape[1])//2; o[y:y+p.shape[0], x:x+p.shape[1]] = p; return o   # premultiplied
def put(path, p, q):
    """premultiplied float in, straight webp out"""
    a = p[..., 3:]; s = np.where(a > 1e-3, p[..., :3]/np.maximum(a, 1e-3), 0); b = (np.clip(np.dstack([s[..., ::-1], a]), 0, 1)*255+.5).astype(np.uint8); cv2.imwrite(path+'.webp', b, [cv2.IMWRITE_WEBP_QUALITY, q])
def one(d):
    gid, hr = d.split('/'); code = CODE[gid]+hr; mk = f'{OUT}/mk/{code}'; src = max(os.path.getmtime(f'{S}/designs/{d}/{f}') for f in os.listdir(f'{S}/designs/{d}') if f.endswith('.py'))
    if os.path.exists(mk) and os.path.getmtime(mk) > src: return
    t = time.time(); fresh(); m = st.load_design(d); sh = {v: mock.Shot(gid, v) for v in ('front', 'back')}; lining(sh, m.META.get('hood') == 'lining'); b = sh['back']; i = b.names.index('back')+1 if 'back' in b.names else 0; b.c[(b.c == 2*i+1) & (i > 0)] = 2*i; Q = atlas(gid); ps = st.panels(gid); pp = min(2400/max(max(st.size(gid, p, 1)) for p in ps), 30); sheet = np.zeros((2*CH, 5*CW, 4), np.float32)
    for n, c in enumerate(m.META['colors']):
        A = {p: st.render(m, p, c, pp) for p in ps}; A = {p: None if a is None else np.array(a, np.float32) for p, a in A.items()}; tex = np.empty((Q['h'], Q['w'], 3), np.float32); tex[:] = lin(hex2rgb(c['garment'])); P = {}
        for p in ps: w, h = st.size(gid, p, pp); P[p] = cloth(sh['front'], p, c, A[p], w, h); x, y, w, h = Q['panels'][p]; tex[y:y+h, x:x+w] = cv2.resize(P[p], (w, h), interpolation=cv2.INTER_AREA)[:Q['h']-y, :Q['w']-x]
        cv2.imwrite(f'{OUT}/t/{code}-{n}.webp', (np.clip(srgb(tex), 0, 1)[..., ::-1]*255+.5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 74])
        for r, v in enumerate(('front', 'back')): im = photo(sh[v], P, c); f = frame(im, W, H); put(f'{OUT}/i/{code}-{n}-{v[0]}', f, 82); sheet[r*CH:(r+1)*CH, n*CW:(n+1)*CW] = frame(im, CW, CH)
    put(f'{OUT}/s/{code}', sheet, 80); open(mk, 'w').write(''); print(code, round(time.time()-t, 1), 's', flush=True)
if __name__ == '__main__':
    for q in 'istm': os.makedirs(f'{OUT}/{q if q != "m" else "mk"}', exist_ok=True)
    json.dump({CODE[g]: atlas(g) for g in CODE}, open(f'{OUT}/atlas.json', 'w'), separators=(',', ':')); cv2.setNumThreads(1)
    for d in sys.argv[3:]:
        try: one(d)
        except Exception as e: print('FAILED', d, type(e).__name__, e, flush=True)
