import sys, os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand; import studio as st, functools, importlib.util, math
from PIL import Image, ImageDraw, ImageFont
def _run():
    k = 'twelve_runner'
    if k not in sys.modules: sp = importlib.util.spec_from_file_location(k, HERE+'/runner.py'); m = importlib.util.module_from_spec(sp); sys.modules[k] = m; sp.loader.exec_module(m)
    return sys.modules[k]
G = 'walking-tee'; Q = int(os.environ.get('RUN_Q', 640)); SC = 18.0; HX = 52.0; GY = 58.6; WRAP = 63.0      # cm per metre, hurdle x, ground y, front side seam -> back side seam
OP = (.34, .42, .52, .64, .74, .82, .88, .90, .90, .92, .95, 1.0)
# g = shade, mid, light of the exposures; a0 = how much the shaded side still covers; f = the final frame
P = {'66N': dict(garment='#e4e8e8', g=('#061230', '#1f5594', '#eef6fa'), a=(1, .97, .97), f=('#5a0d06', '#ff4a1c', '#ffd9c2'), ln='#0f2d57', op=.32, gm=1.2, sheen=.6),
     '23N': dict(garment='#d9bc8c', g=('#22100b', '#8a4f2b', '#fff6e0'), a=(1, .85, .95), f=('#0a1346', '#1f4bd6', '#d5e4ff'), ln='#2e160d', op=.5, gm=.92, sheen=.5),
     '0': dict(garment='#ef3a16', g=('#2a040c', '#a3101a', '#fff4e6'), a=(.97, .92, 1), op=.55, gm=.72, f=('#5c2a00', '#ffd400', '#fffbd0'), ln='#2a040c', sheen=.6),
     '23S': dict(garment='#43212b', g=('#1a0a12', '#b9716f', '#ffe8d6'), a=(.70, .92, 1), op=.7, gm=.74, f=('#5e1c04', '#ff9a1a', '#fff0c4'), ln='#eab9a6', sheen=.5),
     '66S': dict(garment='#0f1012', g=('#08090a', '#7f868e', '#f6f8fa'), a=(.70, .92, 1), op=.8, gm=.88, f=('#2e3d00', '#c9f527', '#fbffdc'), ln='#c4cad1', sheen=.55)}
META = dict(id='walking-tee-06', garment=G, hour='06', name='Twelve Frames',
  line='One hurdler, twelve exposures, one shirt. He takes off on the front and gets away on the back.',
  story='In the 1880s the first motion photographs put a whole run on a single glass plate. This is that plate, wrapped round a body: takeoff at the right sleeve, over the bar at the chest, landing at the side seam, gone across the back. The fine lines between the figures are the joints, tracked ten times per frame. Only the last exposure is in colour.',
  technique='Two-ink collotype-grain screen print on the cut panels before sewing, plus one spot colour for frame twelve.',
  print='Front and back, full width, running through the left side seam and across the sleeves; between 18 and 60 cm down. Ground line 58.6 cm down.',
  hero='back', lead=4, crop=('back', 48.0, 23.0),
  colors=[dict(lat='66N', name='Cyanotype', swatch=['#0f2d57', '#2b5f96', '#ff4a1c'], **P['66N']), dict(lat='23N', name='Albumen and Cobalt', swatch=['#22100b', '#fff6e0', '#1f4bd6'], **P['23N']),
          dict(lat='0', name='Track Red', swatch=['#3a0610', '#fff1e2', '#ffd400'], **P['0']), dict(lat='23S', name='Oxblood Dusk', swatch=['#ffe0cc', '#b0686a', '#ff9a1a'], **P['23S']),
          dict(lat='66S', name='Glass Plate', swatch=['#f6f8fa', '#7f868e', '#c9f527'], **P['66S'])])
@functools.lru_cache(16)
def light(i):
    """the lit figure, kept on disk as 16 bit so a preview costs seconds"""
    fn = f'{HERE}/cache/lit{i:02d}_{Q}.npz'; src = [f'{HERE}/cache/f{i:02d}_{Q}.npz', f'{HERE}/runner.py']
    if os.path.exists(fn) and all(not os.path.exists(a) or os.path.getmtime(fn) > os.path.getmtime(a) for a in src): z = np.load(fn); return z['L'].astype(np.float32)/65535, z['m'].astype(np.float32)/255, float(z['x0']), float(z['y1'])
    L, m, x0, y1 = _light(i); np.savez(fn, L=(L*65535).astype(np.uint16), m=(m*255).astype(np.uint8), x0=x0, y1=y1); return L, m, x0, y1
def _light(i):
    """light on the athlete, neutral: hard key from the front, thin rim from behind, no fill. returns lum, mask, x0, y1"""
    r = _run(); o, x0, y1 = r.frame(i, Q); N = o[..., :3]; m = (o[..., 6] > 0).astype(np.float32); key = np.clip(N@r.KEYL, 0, 1)*o[..., 5]; rim = np.clip(N@r.n_(np.array([-.80, .42, -.25])), 0, 1)**1.6; vx = np.clip(N[..., 0]*math.sin(r.YAW)+N[..., 2]*math.cos(r.YAW), 0, 1)
    alb = np.array([0, .56, 1.12, .20, 1.0, .20, 1.])[np.clip(o[..., 6], 0, 6).astype(int)]; hm = blur((np.round(o[..., 6]) == 5).astype(np.float32)*m, .011*Q)/np.maximum(blur(m, .011*Q), .05); hn = noise(m.shape[1], m.shape[0], .012*Q, i+40, 2)-.5; hm = smoothstep(.30, .72, hm+hn*.30); head = np.isin(np.round(o[..., 6]), (1, 5)); alb = np.where(head, .56*(1-hm)+.17*hm, alb); w = noise(m.shape[1], m.shape[0], .045*Q, i, 3)-.5; cloth = np.isin(np.round(o[..., 6]), (2, 3)); key = key*(1+cloth*w*.45)
    L = (1.75*key**1.35+.62*rim+.05*(.6+.4*N[..., 1])+.10*(1-vx)**2)*alb*(.35+.65*o[..., 4]); L = np.clip(L, 0, 2.); L = 1-np.exp(-1.6*L); L = L/.93; k = Q/600.
    return cv2.GaussianBlur(np.clip(L, 0, 1).astype(np.float32)*m, (0, 0), .8*k+.01), cv2.GaussianBlur(m, (0, 0), .8*k+.01), x0, y1
def digits(s, h, pp):
    k = 4; f = ImageFont.truetype((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/fonts/B612Mono-400.ttf', max(4, int(h*pp*k/.72))); im = Image.new('L', (int(len(s)*h*pp*k*1.3+20), int(h*pp*k*2))); ImageDraw.Draw(im).text((4, h*pp*k*1.5), s, 255, f, anchor='ls'); a = np.asarray(im, np.float32)/255; ys, xs = np.where(a > .2); a = a[ys.min():ys.max()+1, xs.min():xs.max()+1]; return cv2.resize(a, (max(1, round(a.shape[1]/k)), max(1, round(a.shape[0]/k))), interpolation=cv2.INTER_AREA)
class Pen:      # antialiased vector strokes in cm, any resolution
    def __init__(s, W, H, pp): s.m = np.zeros((H, W), np.uint8); s.pp = pp
    def line(s, pts, w, v=1.):
        t = w*s.pp; v = v*min(1, t/1.0); t = max(1, int(round(t))); p = np.round(np.asarray(pts, float)*s.pp*16).astype(np.int32); q = np.zeros_like(s.m) if False else None; cv2.polylines(s.m, [p], False, int(255*min(1, v)), t, cv2.LINE_AA, 4)
    def poly(s, pts, v=1.): cv2.fillPoly(s.m, [np.round(np.asarray(pts, float)*s.pp*16).astype(np.int32)], int(255*v), cv2.LINE_AA, 4)
    def dot(s, p, r, v=1.): cv2.circle(s.m, tuple(int(round(a*s.pp*16)) for a in p), int(max(r*s.pp, .6)*16), int(255*v), -1, cv2.LINE_AA, 4)
    def out(s): return s.m.astype(np.float32)/255
@functools.lru_cache(1)
def tracks():
    r = _run(); T = []
    for n in range(0, 111):
        t = 1+n/10.; J = r.joints(t); o = J['P']; pt = lambda p: ((HX+SC*r.screen(p+o)), GY-SC*(p+o)[1]); D = {}
        for k in 'RL': L = J[k]; A = J['a'+k]; D[k] = [[pt(L[q]) for q in ('h', 'k', 'a', 'tip')], [pt(A[q]) for q in ('s', 'e', 'w')]]
        D['head'] = pt(J['head']); D['spine'] = [pt(J['neck']), pt(J['pel'])]; T.append((t, D))
    return T
def hurdle(W, H, pp, dx, c):
    """round steel tube and a painted board, lit by the same lamp as the runner"""
    r = _run(); S = lambda X, y, Z: (HX-dx+SC*(X*math.cos(r.YAW)-Z*math.sin(r.YAW)), GY-SC*y); im = blank(W, H); g0, g1, g2 = c['g']
    def tube(im, pts, w):
        for k_, (dw, off, col) in enumerate(((1., 0, g0), (.74, -.06, mix(g0, g1, .8)), (.42, -.15, mix(g1, g2, .55)), (.17, -.20, g2))): p = Pen(W, H, pp); p.line([(x+off*w, y+off*w) for x, y in pts], w*dw); im = over(im, ink(p.out(), col))
        return im
    im = tube(im, [S(.02, .52, -.58), S(.02, .52, .58)], .17)
    for Z in (-.58, .58): im = tube(im, [S(-.70, .022, Z), S(-.05, .022, Z), S(.012, .05, Z), S(.02, .10, Z), S(.02, .93, Z)], .34)
    b = lambda z0, z1, e=0: [S(0, .900+e, z0), S(0, .900+e, z1), S(0, 1.0-e, z1), S(0, 1.0-e, z0)]; p = Pen(W, H, pp); p.poly(b(-.64, .64)); im = over(im, ink(p.out(), g0)); p = Pen(W, H, pp); p.poly(b(-.63, .63, .005)); bd = p.out(); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)/pp; t = np.clip((xx-S(0, 1, .64)[0])/(S(0, 1, -.64)[0]-S(0, 1, .64)[0]), 0, 1); u = np.clip((yy-S(0, 1., 0)[1])/(SC*.1), 0, 1); im = over(im, ink(bd, mix(g1, g2, .80))); p = Pen(W, H, pp); p.poly(b(-.63, .63, .005)); im = over(im, ink(bd*np.clip(.10+.30*t+.25*u**3, 0, 1), g1)); p = Pen(W, H, pp)
    for z0, z1 in ((-.40, -.135), (.135, .40)): p.poly(b(z0, z1, .005))
    im = over(im, ink(p.out(), mix(g0, g1, .25))); gr = grainmap(20, pp, W, H); im[..., :3] = np.clip(im[..., :3]*(1+.10*gr[..., None]), 0, 1); im[..., 3] *= np.clip(.93+.07*gr, 0, 1); return im
def art(panel, c, pp):
    if panel not in ('front', 'back'): return None
    W, H = st.size(G, panel, pp); cv = blank(W, H); dx = 0. if panel == 'front' else WRAP; r = _run(); q = SC*0+pp*SC/Q      # px of canvas per px of render
    # 1. the tracked joints
    for side, w, v in (('L', .030, .42), ('R', .042, .85)):
        p = Pen(W, H, pp)
        for t, D in tracks():
            f = v*(.45+.55*(t-1)/11)
            for li in D[side]: p.line([(x-dx, y) for x, y in li], w, f)
            if side == 'R':
                for li in D[side]:
                    for x, y in li: p.dot((x-dx, y), .075, f)
        cv = over(cv, ink(p.out(), c['ln']))
    p = Pen(W, H, pp); T = tracks()
    for j in range(len(T)-1): p.line([(T[j][1]['head'][0]-dx, T[j][1]['head'][1]), (T[j+1][1]['head'][0]-dx, T[j+1][1]['head'][1])], .03, .7)
    # 2. ground line, one tick per 10 cm of track
    p.line([(-2, GY), (W/pp+2, GY)], .05)
    for n in range(-60, 100):
        x = HX+n*SC*.1-dx
        if -1 < x < W/pp+1: L = .95 if n % 10 == 0 else (.55 if n % 5 == 0 else .3); p.line([(x, GY+.12), (x, GY+.12+L)], .05 if n % 10 == 0 else .035)
    cv = over(cv, ink(p.out(), c['ln'])); cv = over(cv, hurdle(W, H, pp, dx, c))
    # 3. the exposures
    for i in range(1, 13):
        L, m, x0, y1 = light(i); X0, Y0 = HX+SC*x0-dx, GY-SC*y1; w, h = L.shape[1]/Q*SC, L.shape[0]/Q*SC
        if X0 > W/pp or X0+w < 0: continue
        a0, a1 = int(max(0, X0*pp)), int(min(W, (X0+w)*pp)); b0, b1 = int(max(0, Y0*pp)), int(min(H, (Y0+h)*pp)); k = Q/SC/pp
        if a1-a0 < 2: continue
        if k > 1: s_ = .42*math.sqrt(max(k*k-1, 0)); L2, m2 = blur(L, s_), blur(m, s_)
        else: L2, m2 = L, m
        A = np.float32([[k, 0, (a0+.5-X0*pp)*k-.5], [0, k, (b0+.5-Y0*pp)*k-.5]]); L2 = cv2.warpAffine(L2, A, (a1-a0, b1-b0), flags=(cv2.INTER_CUBIC if k < 1 else cv2.INTER_LINEAR) | cv2.WARP_INVERSE_MAP); m2 = np.clip(cv2.warpAffine(m2, A, (a1-a0, b1-b0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP), 0, 1); l = np.clip(L2/np.maximum(m2, .15), 0, 1); l = l if i == 12 else l**c.get('gm', 1.)
        gr = grainmap(i, pp, a1-a0, b1-b0); l = np.clip(l+gr*.16*(1-np.abs(2*l-1)*.4), 0, 1); last = i == 12; st3 = c['f'] if last else c['g']; md = .42 if last else .46
        rgb = ramp(l, [(0, st3[0]), (md*.5, mix(st3[0], st3[1], .55)), (md, st3[1]), (.97, st3[2])]); al = np.ones_like(l) if last else np.interp(l, (0, md, 1), c['a']).astype(np.float32)
        im = np.dstack([rgb[..., :3], m2*al*OP[i-1]**c.get('op', 1.)]).astype(np.float32); cv[b0:b1, a0:a1] = over(cv[b0:b1, a0:a1], im)
    # 4. frame numbers
    for i in range(1, 13):
        J = r.joints(float(i)); hd = J['head']+J['P']; x = HX+SC*r.screen(hd)-dx+.2; y = GY-SC*hd[1]-3.3
        if -2 < x < W/pp+2: d = digits(str(i), .72, pp); cv = place(cv, ink(d, c['f'][1] if i == 12 else c['ln']), x*pp, y*pp)
    if panel == 'back': pass
    return np.clip(cv, 0, 1)
@functools.lru_cache(1)
def _g(): n = rng(77).normal(0, 1, (1800, 1800)).astype(np.float32); return n*.6+cv2.GaussianBlur(n, (0, 0), .9)*1.5
def grainmap(i, pp, w, h):
    """collotype reticulation, 0.18 mm cells, same grain at every resolution"""
    k = 55./pp; g = _g(); s = .45*math.sqrt(max(k*k-1, 0)); g = blur(g, s) if s > .3 else g; A = np.float32([[k, 0, i*131.], [0, k, i*71.]]); return cv2.warpAffine(g, A, (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_WRAP)
