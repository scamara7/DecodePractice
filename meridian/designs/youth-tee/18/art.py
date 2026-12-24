import sys, os; sys.path.insert(0, (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atelier import *; from atelier import brand, thread as T
import studio as st
from kit import *; from cloth import *; import badges as BG
G = 'youth-tee'
def pal(**k): return {**BG.PAL0, **k}
META = dict(id='youth-tee-18', garment=G, hour='18', name='Merit Badges',
  line='A full sash of badges for things nobody gives you a badge for.',
  story='Eleven merrow-edged badges on a bound twill sash: held breath for sixty seconds, burnt toast, first double knot, found a good stick. The twelfth, for not crying (much), is on the back where nobody was meant to look. One stitched circle is still empty.',
  technique='Trompe-l\'oeil sash, high-resolution water-based print with every thread drawn. Collector version: real twill sash with embroidered, merrow-edged badges, hand tacked.',
  print='Front: sash 13.5 cm wide from right shoulder seam to left side seam, badges 6 to 8 cm. Back: sash continues from the shoulder to a knot at the left hip, tails to 2 cm above the hem.',
  colors=[dict(lat=l, name=n, garment=g, swatch=s, trim=t, sash=sa, bind=b, thr=th, pal=p, wait=w, tack=tk) for l, n, g, s, t, sa, b, th, p, w, tk in (
    ('66N', 'Snow Day', '#dfe7ea', ['#22345a', '#ff6a2b', '#8fc3da'], None, '#22345a', '#f2efe6', '#22345a', pal(), '#ff6a2b', ['#ff6a2b','#f2efe6']),
    ('23N', 'Lost Property', '#e6d3a8', ['#55632f', '#c8451f', '#f1e6cc'], None, '#55632f', '#c8451f', '#f1e6cc', pal(), '#f1e6cc', ['#f1e6cc','#d8412c','#eba92c']),
    ('0', 'Best Summer', '#0d8f56', ['#f45a9b', '#ffd23a', '#fff4df'], None, '#f45a9b', '#fff0dc', '#d62c70', pal(), '#fff4df', ['#0d8f56','#fff4df']),
    ('23S', 'Hand Me Down', '#54293a', ['#cf962f', '#f0e2c2', '#7d2f3d'], None, '#cf962f', '#54293a', '#f0e2c2', pal(), '#fff0cf', ['#54293a','#fff0cf']),
    ('66S', 'After Lights Out', '#131416', ['#2a2c31', '#d9d4c6', '#b9bdc2'], None, '#2a2c31', '#cfc9ba', '#131416', pal(), '#e9e4d6', ['#e9e4d6']))])
W_ = 13.6
def mx(p): return [(84-x, y) for x, y in p]
FRONT = [(23.6, -3), (31.4, 11), (43.5, 31), (56.4, 48), (68.6, 62.5), (80, 77)]
#        t0   amp  sigma s0  s1  drift
F_FOLD = [(-.62, .95, .16, 0, 19, .25), (-.12, 1.1, .14, 0, 24, .1), (.36, .9, .15, 0, 17, -.2), (.80, .7, .12, 0, 13, 0), (-.7, .6, .2, 18, 50, .8), (.66, .55, .2, 24, 58, -.8), (.05, .8, .15, 54, 84, -.5), (-.45, .95, .15, 60, 84, .2), (.55, .9, .14, 64, 84, .1)]
# badge, s along the sash, t across, tilt, scale, hand-tack thread
LAY = [('knot', 10.6, -2.2, -9, .94, None), ('stick', 14.8, 4.75, -29, 1.02, 'tack'), ('tooth', 19.2, -2.0, 8, 1.0, None), ('breath', 24.6, 3.2, -8, 1.05, None), ('toast', 30.2, -3.2, 9, 1.1, 'tack'), ('dog', 34.7, 2.8, -5, 1.08, None),
       ('cousin', 41.2, -3.4, 8, 1.05, None), ('cereal', 45.4, 3.3, -11, 1.07, 'tack'), ('window', 52.2, -2.9, 7, 1.0, None), ('midnight', 56.0, 3.5, -7, 1.05, None), ('cannon', 62.6, -3.0, 10, 1.05, 'pin')]
EMPTY = (66.4, 2.9, 3.35)
def tacks(cv, name, x, y, a, k, col, pp, seed):
    """mum's stitches: uneven, over the merrowed edge"""
    g = A.rotate(A.scale(BG.B[name]['shape'], k, k, origin=(0, 0)), a, origin=(0, 0)); r = rng(seed); L_ = g.exterior.length; d = r.uniform(0, 5); out = []
    while d < L_-3:
        p, q = g.exterior.interpolate(d), g.exterior.interpolate(d+.5); n = np.array([q.y-p.y, p.x-q.x]); n = n/max(np.hypot(*n), 1e-6); c = np.array([p.x, p.y]); lean = np.array([q.x-p.x, q.y-p.y])/.5*r.uniform(-1.2, 1.2)
        out.append(np.stack([(c-n*r.uniform(2.6, 3.8)-lean)/10, (c+n*r.uniform(1.7, 2.8)+lean)/10])+[x, y]); d += r.uniform(6.5, 11)
    sew(cv, out, pp, T.running_stitch, col, stitch_mm=9, gap_mm=.2, thread_mm=.75, strands=2, wander=.6, seed=seed)
def tube(cv, pts, w, pp, stops, w1=None, sh=.5):
    """a polished wire or needle, points in cm"""
    H, W = cv.shape[:2]; g = ln([(p[0]*10, p[1]*10) for p in pts], w*10, None if w1 is None else w1*10, smooth=len(pts) > 2); b = g.bounds; m = 4; x0, y0 = int((b[0]-m)*pp/10), int((b[1]-m)*pp/10); q = 4 if pp < 60 else 2
    w_, h_ = int((b[2]-b[0]+2*m)*pp/10*q)//q*q, int((b[3]-b[1]+2*m)*pp/10*q)//q*q; M = rasterise(A.translate(g, -x0*10/pp, -y0*10/pp), pp*q, w_, h_) if False else None
    M = np.zeros((h_, w_), np.uint8); cv2.fillPoly(M, [np.round((np.asarray(c.coords)*pp/10-[x0, y0])*q*256).astype(np.int32) for c in (g.exterior, *g.interiors)], 255, cv2.LINE_AA, 8); M = M.astype(np.float32)/255
    d = cv2.distanceTransform((M > .5).astype(np.uint8), cv2.DIST_L2, 5)/(w*pp*q/2); z = blur(np.sqrt(np.clip(1-(1-np.clip(d, 0, 1))**2, 0, 1)), .12*w*pp*q); gx, gy = cv2.Sobel(z, 5, 1, 0), cv2.Sobel(z, 5, 0, 1); e = np.maximum(np.hypot(gx, gy), 1e-6); l = np.clip(.5+.5*(-(gx*LIT[0]+gy*LIT[1])/e*(1-z**3)), 0, 1)
    im = np.dstack([ramp(np.clip(l*.8+.25*z, 0, 1), stops), M]); im = resize(im, w_//q, h_//q); over(cv, shadow(im, .05*pp, .09*pp, .05*pp, '#000', sh), x0, y0); over(cv, im, x0, y0)
STEEL = ['#23262b', '#5b626b', '#c9ced2', '#7f878f', '#f4f6f6', '#ffffff']; BRASS = ['#3a2408', '#8a5f1d', '#e3b75a', '#b07f2a', '#fbe9b0', '#fffdf0']
def pin(cv, x, y, a, pp, stops=STEEL):
    t = np.radians(a); f = lambda P: [(x+p*np.cos(t)-q*np.sin(t), y+p*np.sin(t)+q*np.cos(t)) for p, q in P]
    tube(cv, f([(-1.75, .28), (-.6, .36), (.6, .34), (1.55, .16)]), .095, pp, stops)
    tube(cv, f([(1.5, -.22), (0, -.27), (-1.5, -.27), (-1.95, -.24), (-2.16, 0), (-1.98, .22), (-1.7, .27)]), .10, pp, stops)
    tube(cv, f([(1.45, .13), (1.62, -.02), (1.5, -.2)]), .30, pp, stops)
def front(c, pp):
    cv = st.canvas(G, 'front', pp); W, H = 84., 72.8; R = Ribbon(FRONT, lambda u: W_+0*u, F_FOLD, seed=3, crease=.13)
    im, sh = ribbon(R, W, H, pp, c['sash'], c['bind'], thread=c['thr']); over(cv, cast(im[..., 3], pp, op=.42)); 
    p, ang = R.at(*EMPTY[:2]); X, Y = grid(im.shape[1], im.shape[0], pp, center=False); d = np.hypot(X-p[0], Y-p[1]); m = np.clip((EMPTY[2]-.12-d)*pp*.6+.5, 0, 1)
    im[..., :3] *= (1-(m*c.get('fresh', .20))[..., None]); over(cv, im); P = c['pal']                      # cloth under the empty place never faded
    a = np.linspace(-.5, 2*np.pi-1.05, 120); cp = np.stack([p[0]+EMPTY[2]*np.cos(a), p[1]+EMPTY[2]*np.sin(a)], 1); w, h = im.shape[1], im.shape[0]
    sew(cv, cp, pp, T.running_stitch, c['wait'], stitch_mm=5, gap_mm=2.6, thread_mm=.95, strands=2, wander=.8, seed=4); e = cp[-1]
    tail = spl([tuple(e), (e[0]+1.3, e[1]-1.2), (e[0]+3.1, e[1]-.6), (e[0]+3.3, e[1]+1.5), (e[0]+1.7, e[1]+2.3), (e[0]+.2, e[1]+1.9)], False)
    sew(cv, tail, pp, T.zigzag, c['wait'], width_mm=.5, pitch_mm=.42, thread_mm=.42)
    n0 = tail[-1]; dr = np.array([-.80, .60]); tube(cv, [n0-dr*.25, n0+dr*3.4], .15, pp, STEEL, w1=.03)
    tube(cv, [n0-dr*.05, n0+dr*.28], .035, pp, ['#15171a']*2, sh=0)
    for i, (n, s, t, a, k, tk) in enumerate(LAY):
        q, ang = R.at(s, t); b = BG.make(n, P, pp, tilt=a, scale=k, **c.get('ov', {}).get(n, {})); lay(cv, b, q[0]*pp-b.shape[1]/2, q[1]*pp-b.shape[0]/2, sh)
        if tk == 'tack': tacks(cv, n, q[0], q[1], a, k, c['tack'][i % len(c['tack'])], pp, i+1)
        if tk == 'pin': pin(cv, q[0]+2.35, q[1]-2.35, 62, pp)
    return cv
def lay(cv, b, x, y, sh, k=.55):
    """sew a badge on: it takes the light of the cloth below it"""
    x, y = int(round(x)), int(round(y)); h, w = b.shape[:2]; H, W = sh.shape; x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x+w), min(H, y+h)
    if x1 <= x0 or y1 <= y0: return
    b = b[y0-y:y1-y, x0-x:x1-x].copy(); f = 1+(blur(sh[y0:y1, x0:x1], .003*w)-1)*k; b[..., :3] = np.clip(b[..., :3]*np.clip(f, .55, 1.12)[..., None], 0, 1); over(cv, b, x0, y0)
KN = np.array([25.6, 52.4])
def back(c, pp):
    cv = st.canvas(G, 'back', pp); W, H = 84., 71.; sz = dict(cloth=c['sash'], bind=c['bind'], thread=c['thr']); kx, ky = KN
    pl = lambda n, amp, s0, s1, seed: [(t+.05*np.sin(i*2.3+seed), amp*(.75+.35*np.sin(i*1.7+seed)), .75/n, s0, s1, .15*np.sin(i+seed)) for i, t in enumerate(np.linspace(-.82, .82, n))]
    ease = lambda u, a, b: a+(b-a)*(u*u*(3-2*u))
    A_ = Ribbon(mx([(23.6, -3), (31.4, 11), (43.5, 31), (52, 43.4)])+[(kx+.4, ky-.6)], lambda u: np.where(u < .72, W_, ease(np.clip((u-.72)/.28, 0, 1), W_, 5.6)), pl(5, .85, 44, 64.5, 1)+[(-.55, .9, .16, 0, 20, .2), (0, 1., .15, 0, 25, .1), (.5, .85, .15, 0, 17, -.2), (-.6, .5, .2, 16, 48, .8), (.6, .45, .2, 20, 50, -.7)], seed=21, crease=.13)
    S_ = Ribbon([(kx+.6, ky+.4), (20.5, 57.4), (15, 62), (4, 71)], lambda u: ease(np.clip(u/.45, 0, 1), 5.4, W_), pl(5, .9, 0, 22, 2), seed=22, crease=.13)
    T1 = Ribbon([(kx-.2, ky+.5), (24.4, 57.5), (25.6, 63), (24.4, 68.4)], lambda u: ease(np.clip(u/.8, 0, 1), 4.2, 10.6), pl(4, 1.0, 0, 17, 3), seed=23, crease=.15, ends=(0, .22))
    T2 = Ribbon([(kx+.6, ky+.2), (29.4, 56.2), (33.8, 60.8), (35.4, 66.6)], lambda u: ease(np.clip(u/.8, 0, 1), 4.0, 10.2), pl(4, 1.0, 0, 16, 5), seed=24, crease=.15, ends=(0, -.25))
    K1 = Ribbon([(kx-3.0, ky-3.0), (kx-1.4, ky-1.0), (kx+1.0, ky+1.4), (kx+2.6, ky+4.2)], lambda u: 7.6*np.sqrt(np.clip(1-np.abs(2*u-1)**3.4, .02, 1)), [(-.62, .75, .15, .01, 9.6, .3), (-.15, .95, .13, .01, 9.6, -.25), (.30, .8, .14, .01, 9.6, .3), (.72, .6, .12, .01, 9.6, -.1)], dome=1.9, seed=25, ripple=.3, crease=.16)
    K2 = Ribbon([(kx-3.7, ky+.6), (kx-1.6, ky+1.7), (kx+.6, ky+3.4), (kx+1.6, ky+5.2)], lambda u: 3.4*np.sqrt(np.clip(1-np.abs(2*u-1)**3, .02, 1)), [(-.3, .5, .2, .01, 7, .2), (.35, .4, .18, .01, 7, -.2)], dome=1.0, seed=26, ripple=.2, crease=.12)
    ims = []; sh0 = None
    for R, op in ((S_, .4), (A_, .42), (T2, .5), (T1, .55), (K2, .6), (K1, .8)):
        im, sh = ribbon(R, W, H, pp, **(sz if R not in (K1, K2) else {**sz, 'bind_w': .8})); 
        if R is A_: sh0 = sh
        cs = cast(im[..., 3], pp, op=op, dx=.2, dy=.45, s=.4); over(cv, cs); over(cv, im)
    q, _ = A_.at(26.5, -.2); b = BG.make('cry', c['pal'], pp, tilt=8, scale=1.0, **c.get('ov', {}).get('cry', {})); lay(cv, b, q[0]*pp-b.shape[1]/2, q[1]*pp-b.shape[0]/2, sh0)
    n = brand.noonstitch(1.6, pp, c.get('noon', '#b08d3e')); over(cv, n, 42*pp-n.shape[1]/2, 6.6*pp)
    return cv
def art(panel, c, pp): return front(c, pp) if panel == 'front' else back(c, pp)
