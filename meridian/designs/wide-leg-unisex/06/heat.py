"""THERMAL: the temperature field. Two runner's legs built muscle by muscle in centimetres, then everything that touched them.
field(panel) -> float32 0..1 at R px/cm (0 = garment, 1 = hottest)."""
import os, numpy as np, cv2, math
from scipy.interpolate import splprep, splev, PchipInterpolator as P1
from atelier.core import noise, rng, smoothstep
D = os.path.dirname(os.path.abspath(__file__)); C = D+'/cache'; os.makedirs(C, exist_ok=True)
R = int(os.environ.get("HEAT_R", 20)); CW, CH = 77.0, 109.0; W, H = int(CW*R), int(CH*R); MID = 38.5
B = lambda a, s: cv2.GaussianBlur(a.astype(np.float32), (0, 0), s*R) if s > 0 else a
Y, X = np.mgrid[0:H, 0:W].astype(np.float32); X = (X+.5)/R; Y = (Y+.5)/R
f = lambda pts: P1(*np.array(pts, float).T, extrapolate=True)
CX = f([(0, 19.5), (30, 20.4), (50, 21.4), (65, 21.3), (78, 20.6), (92, 18.8), (109, 16.9)])
LAT = f([(18, 13.5), (30, 14.2), (40, 14.0), (50, 12.7), (58, 10.4), (64, 8.6), (70, 8.0), (77, 9.3), (86, 8.0), (95, 5.9), (103, 4.7), (109, 4.8)])
MED = f([(18, 15.5), (30, 13.4), (40, 12.2), (50, 10.8), (57, 10.0), (63, 8.8), (70, 7.8), (79, 9.7), (87, 8.0), (95, 5.7), (102, 4.9), (109, 5.0)])
yy = Y[:, 0]; cx, la, me = (g(yy)[:, None].astype(np.float32) for g in (CX, LAT, MED))
T0 = cx-X   # leg coordinate for the leg on canvas left: + lateral, - medial
def poly(pts, closed=True, n=240):
    p = np.array(pts, float); p = np.vstack([p, p[:1]]) if closed else p; t, _ = splprep(p.T, s=0, per=closed, k=3); return np.array(splev(np.linspace(0, 1, n), t)).T
def to_px(p): x = CX(p[:, 1])-p[:, 0]; return np.stack([x*R, p[:, 1]*R], 1)
def fill(pts): m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.round(to_px(poly(pts))*16).astype(np.int32)], 255, cv2.LINE_AA, 4); return m
def swell(pts, k=1.13, ky=1.035):
    p = np.array(pts, float); c = p.mean(0); return (p-c)*[k, ky]+c
def belly(pts, power=.62):
    """0..1 swell of one muscle: rounded across, fading at the tendons"""
    m = fill(swell(pts)); d = cv2.distanceTransform((m > 127).astype(np.uint8), cv2.DIST_L2, 5)/R; k = min(d.max(), 3.2); return np.clip(d/k, 0, 1)**power
def stroke(a, pts, w0, w1, v0=1., v1=1., closed=False):
    p = to_px(poly(pts, closed, 160)) if len(pts) > 3 else to_px(np.array([np.interp(np.linspace(0, len(pts)-1, 80), range(len(pts)), np.array(pts, float)[:, i]) for i in (0, 1)]).T)
    for i in range(len(p)-1):
        t = i/(len(p)-1); q = np.zeros(1); cv2.line(a, tuple(np.round(p[i]*16).astype(int).tolist()), tuple(np.round(p[i+1]*16).astype(int).tolist()), float(v0+(v1-v0)*t), max(1, int(round((w0+(w1-w0)*t)*R))), cv2.LINE_AA, 4)
    return a
FRONT = {  # (t, y) + = outside of the leg; heat after 42 km
 'rectus femoris': (.40, [(3.4, 30), (4.6, 36), (4.3, 45), (2.7, 54), (1.1, 59.6), (-.9, 59.2), (-2.4, 53), (-2.7, 44), (-.6, 34), (1.2, 29)]),
 'vastus lateralis': (.47, [(8.2, 34), (11.6, 38), (12.6, 45), (11.2, 53), (8.0, 59.4), (5.0, 61.2), (3.6, 58.6), (4.8, 51), (5.7, 43), (6.0, 36.5)]),
 'vastus medialis': (.56, [(-3.7, 45), (-6.2, 46.4), (-8.9, 51.4), (-9.4, 57), (-7.8, 61.6), (-5.2, 63.4), (-3.4, 60.6), (-2.5, 56), (-3.0, 50)]),
 'adductors': (.30, [(-6.0, 31), (-11.6, 33), (-11.4, 40), (-9.4, 46), (-7.0, 45.4), (-4.4, 42.6), (-3.6, 37)]),
 'tensor': (.26, [(9.2, 26), (12.2, 28), (12.4, 34), (10.4, 36), (8.4, 32)]),
 'tibialis anterior': (.46, [(2.2, 71.6), (5.0, 72.4), (6.2, 77), (5.4, 84), (3.0, 92), (.9, 98.6), (.1, 97), (.9, 88), (1.3, 79)]),
 'gastrocnemius': (.50, [(-4.4, 70.6), (-7.6, 72.6), (-9.3, 78), (-8.7, 83.6), (-6.2, 88.6), (-4.6, 86.6), (-3.6, 79)]),
 'soleus': (.33, [(-5.6, 88.8), (-7.0, 88), (-6.0, 94), (-4.2, 99.6), (-3.2, 97), (-3.8, 92)]),
 'peroneus': (.34, [(6.9, 73), (8.7, 76), (8.3, 83), (6.4, 91), (4.8, 95.6), (4.4, 93), (6.0, 86), (7.0, 79)])}
BACK = {
 'biceps femoris': (.46, [(2.6, 36), (6.8, 36.6), (9.4, 44), (9.2, 53), (8.0, 61), (6.6, 66.4), (5.2, 65), (4.0, 57), (2.0, 48), (1.2, 41)]),
 'semitendinosus': (.48, [(-.2, 37), (-4.6, 36.6), (-7.6, 44), (-8.4, 53), (-7.8, 61), (-6.6, 66.2), (-4.9, 65), (-3.2, 57), (-.5, 48), (.2, 42)]),
 'vastus lateralis': (.34, [(10.6, 36), (13.2, 40), (12.9, 47), (11.0, 56), (9.6, 60), (9.8, 52), (10.4, 44)]),
 'adductor magnus': (.32, [(-6.6, 34), (-11.8, 35.5), (-11.3, 43), (-9.6, 51), (-8.6, 47), (-7.4, 40)]),
 'gastroc lateral': (.50, [(1.0, 70.4), (4.6, 68.8), (8.0, 72.4), (8.9, 78), (7.8, 84), (4.8, 87.6), (1.7, 85.6), (.7, 78)]),
 'gastroc medial': (.58, [(-1.0, 70.8), (-4.8, 68.6), (-8.4, 72.8), (-9.4, 79.4), (-8.0, 86.4), (-4.8, 90.8), (-1.8, 88), (-.7, 79)]),
 'soleus': (.31, [(-6.9, 89), (-5.6, 96), (-2.6, 101.4), (-1.3, 97), (-3.6, 93.6)]), 'soleus 2': (.31, [(6.7, 86.8), (5.6, 95), (2.6, 101), (1.3, 97), (3.4, 91)])}
def veins(panel, seed, n=26):
    """superficial veins: the long saphenous, then side branches that split and thin out"""
    a = np.zeros((H, W), np.float32); r = rng(seed)
    main = [[(-4.6, 105), (-5.2, 96), (-6.6, 86), (-8.0, 76), (-7.7, 67), (-8.6, 58), (-7.6, 48), (-5.4, 38), (-4.0, 29)], [(1.8, 104), (3.2, 94), (4.4, 84), (6.6, 74), (7.4, 66), (8.2, 58)], [(3.5, 57), (4.9, 50), (5.0, 42), (3.6, 33)]] if panel == 'front' else \
           [[(1.4, 103), (.4, 94), (-.3, 84), (.2, 74), (.4, 67), (-1.4, 60), (-.4, 50), (.9, 40)], [(-5.0, 104), (-6.4, 92), (-8.6, 80), (-8.2, 68), (-9.2, 58), (-8.8, 46)], [(5.6, 95), (7.6, 82), (7.2, 72), (8.8, 62)]]
    for p in main: stroke(a, p, .30, .22, 1, .8)
    src = [q for p in main for q in poly(p, False, 60)[4:-4]]
    for _ in range(n):
        p = np.array(src[r.integers(len(src))]); g = r.uniform(0, 2*np.pi); g = (np.pi/2*r.choice([-1, 1])+r.normal(0, .75)); st = [(p.copy(), g, .20, .75, 0)]
        while st:
            p, g, w, v, dep = st.pop(); L = r.uniform(3, 7)*(.8**dep); pts = [p.copy()]
            for _ in range(7): g += r.normal(0, .26); p = p+np.array([np.cos(g), np.sin(g)])*L/7; pts.append(p.copy())
            stroke(a, pts, w, w*.75, v, v*.7)
            if dep < 3 and v > .25: st.append((p, g+r.uniform(.3, .75), w*.78, v*.7, dep+1)); st.append((p, g-r.uniform(.3, .75), w*.78, v*.62, dep+1))
    return a
def perforators(panel, seed, n=26):
    """hot spots where small arteries come up through the muscle: what a real post-race thermogram is covered in"""
    a = np.zeros((H, W), np.float32); r = rng(seed); k = 0
    while k < n:
        y = r.uniform(36, 97); t = r.uniform(-.85, .85)*float(LAT(y)); 
        if 60 < y < 71: continue
        s = r.uniform(.45, 1.05); x = float(CX(y))-t; d2 = ((X-x)/s)**2+((Y-y)/(s*1.35))**2; a = np.maximum(a, np.exp(-d2)*r.uniform(.5, 1)); k += 1
        for _ in range(3): g = r.uniform(0, 6.28); stroke(a, [(t, y), (t+np.cos(g)*1.2, y+np.sin(g)*1.4), (t+np.cos(g+.3)*2.4, y+np.sin(g+.3)*2.6)], .16, .1, .5, .15)
    return a
LEGV = 2   # bump when the anatomy changes
def leg(panel, seed):
    fn = f'{C}/leg_{panel}_{seed}_{R}_v{LEGV}.npz'
    if not os.path.exists(fn): t, i = _leg(panel, seed); np.savez(fn, t=t.astype(np.float32), i=i.astype(np.float32))
    z = np.load(fn); return z['t'], z['i']
def _leg(panel, seed):
    M = FRONT if panel == 'front' else BACK; hw = np.where(T0 > 0, la, me); u = np.abs(T0)/hw; ins = B((u < 1).astype(np.float32), .07); cyl = np.sqrt(np.clip(1-np.clip(u, 0, 1)**2.3, 0, 1))
    core = f([(0, .46), (30, .54), (46, .58), (58, .48), (65, .30), (71, .33), (80, .42), (90, .33), (98, .22), (104, .14), (109, .10)])(yy)[:, None]
    t = core*(.34+.66*cyl); mus = np.zeros((H, W), np.float32); r = rng(seed)
    for k, (nm, (amp, pts)) in enumerate(M.items()):
        b = belly(pts); fib = noise(W, H, .55*R, seed+k, 3); p = to_px(poly(pts)); v = np.linalg.svd(p-p.mean(0), full_matrices=False)[2][0]; ang = math.degrees(math.atan2(v[1], v[0]))   # fibres run along the belly
        K = np.zeros((61, 61), np.float32); c, s = math.cos(math.radians(ang)), math.sin(math.radians(ang)); cv2.line(K, (int(30-29*c), int(30-29*s)), (int(30+29*c), int(30+29*s)), 1., 1, cv2.LINE_AA); fib = cv2.filter2D(fib, -1, K/K.sum()); fib = (fib-fib.mean())/max(fib.std(), 1e-4)
        mus = np.maximum(mus, B(b, .24)*amp*(1+.075*fib)*r.uniform(.96, 1.04))
    t = t+mus*(.55+.45*cyl)*.86
    if panel == 'front':   # bone and tendon have no engine
        d = np.hypot(T0/3.3, (Y-65.2)/3.7); t -= .17*np.exp(-(np.maximum(d-.55, 0)/.42)**2)*(d < 3); t += .10*np.exp(-((d-1.45)/.28)**2)
        a = np.zeros((H, W), np.float32); stroke(a, [(.2, 69), (.3, 71), (.2, 74)], 1.5, 1.0); t -= .10*B(a, .25)
        a = np.zeros((H, W), np.float32); stroke(a, [(-1.2, 73.5), (-1.9, 82), (-2.2, 92), (-2.6, 103)], 1.7, 1.2); t -= .13*B(a, .28)
    else:
        a = np.zeros((H, W), np.float32); stroke(a, [(0, 60), (.1, 65), (0, 70)], 1.5, 1.7); t += .30*B(a, .75)
        a = np.zeros((H, W), np.float32); stroke(a, [(0, 93), (.1, 100), (0, 109)], 1.5, 1.8); t -= .15*B(a, .22)
        for s in (-1, 1): a = np.zeros((H, W), np.float32); stroke(a, [(s*5.6, 58), (s*5.9, 64), (s*6.2, 69)], .7, .5); t += .06*B(a, .15)
    t += (.085*B(veins(panel, seed+50), .07)+.07*B(veins(panel, seed+50), .28)+.13*perforators(panel, seed+70))*(.4+.6*cyl)
    t += (noise(W, H, 3.2*R, seed+9, 4)-.5)*.12*cyl
    return np.maximum(t, .02)*ins, ins
def hand_mask(px, py, rot, scale=1., flip=1):
    """a palm print: pads and phalanges that touched, hollows that did not. returns pressure 0..1"""
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); x0, y0 = (X-px)/scale, (Y-py)/scale; x = (x0*c+y0*s)*flip; y = -x0*s+y0*c   # y up the hand is negative
    def cap(a, b, ra, rb): ax, ay = a; bx, by = b; vx, vy = bx-ax, by-ay; h = np.clip(((x-ax)*vx+(y-ay)*vy)/(vx*vx+vy*vy), 0, 1); return np.hypot(x-ax-h*vx, y-ay-h*vy)-(ra+(rb-ra)*h)
    def el(cx_, cy_, rx, ry, a): c2, s2 = math.cos(math.radians(a)), math.sin(math.radians(a)); u = ((x-cx_)*c2+(y-cy_)*s2)/rx; v = (-(x-cx_)*s2+(y-cy_)*c2)/ry; q = np.hypot(u, v); return (q-1)*min(rx, ry)
    sm = lambda a, b, k: (lambda h: b*(1-h)+a*h-k*h*(1-h))(np.clip(.5+.5*(b-a)/k, 0, 1))
    d = el(-2.25, 2.5, 2.25, 3.7, -24)            # thumb pad
    d = sm(d, el(2.45, 2.2, 1.95, 4.1, 8), .7)    # heel of the little finger
    for cx_, cy_ in ((-2.95, -2.7), (-1.0, -3.35), (1.0, -3.2), (2.9, -2.4)): d = sm(d, el(cx_, cy_, 1.35, 1.5, 0), 1.1)
    d = sm(d, cap((3.3, -1.6), (3.1, 1.6), 1.0, 1.2), .9); d = sm(d, cap((-3.2, -1.9), (-2.9, .3), 1.0, 1.1), .9); d = sm(d, cap((-1.6, 5.4), (1.9, 5.4), .8, .8), 1.2)
    hol = el(.35, .5, 1.25, 1.9, -8)
    fingers = [((-3.3, -4.5), -10, (2.75, 2.05, 1.8)), ((-1.12, -5.1), -2.5, (3.1, 2.4, 1.95)), ((1.12, -4.95), 5, (2.85, 2.3, 1.9)), ((3.2, -3.9), 16, (2.25, 1.65, 1.65))]; fd = None
    for (bx, by), a, seg in fingers:
        p = np.array([bx, by]); g = math.radians(a); v = np.array([math.sin(g), -math.cos(g)]); w = 1.12 if a < 15 else .96; ph = None
        for i, l in enumerate(seg): q = p+v*l; w1 = w*(1, .95, .92)[i]; e = cap(p+v*(.55 if i else .45), q-v*(.50 if i < 2 else .1), w1*.93, w1*(1. if i < 2 else 1.03)); ph = e if ph is None else sm(ph, e, .9); p = q+v*.06
        fd = ph if fd is None else np.minimum(fd, ph)
    t0 = np.array([-3.8, 1.2]); v = np.array([-.76, -.65]); fd = np.minimum(fd, sm(cap(t0, t0+v*2.0, 1.15, 1.0), cap(t0+v*3.05, t0+v*4.6, .98, 1.02), .5))
    d = np.minimum(d, fd); prs = np.clip(-d/.8, 0, 1)**.5; prs *= 1-.55*np.clip(-hol/.9, 0, 1)
    crease = np.zeros_like(d)   # head, heart and life lines
    for a_, b_, c_ in (((-3.9, -1.0), (-.6, -.6), (3.4, 1.6)), ((3.9, -1.5), (1.2, -2.0), (-1.7, -3.0)), ((-3.6, -.6), (-.7, 1.4), (-.7, 5.2))):
        q0 = np.array([np.array(a_)*(1-u)**2+2*np.array(b_)*u*(1-u)+np.array(c_)*u*u for u in np.linspace(0, 1, 14)]); m = np.minimum.reduce([cap(q0[n_], q0[n_+1], 0, 0) for n_ in range(13)]); crease = np.maximum(crease, np.exp(-(m/.10)**2))
    return B(np.where(d < 0, .50+.50*prs, 0).astype(np.float32)*(1-.32*crease), .05), d
def splash_mask(px, py, seed):
    """cold water thrown at a shin from the outside: a slap, short fingers, drops that broke off, and what ran down"""
    r = rng(seed); wob = (noise(W, H, 3.0*R, seed, 5)-.5)*5.0; c0, s0 = math.cos(-.35), math.sin(-.35); xr, yr = (X-px)*c0+(Y-py)*s0, -(X-px)*s0+(Y-py)*c0; d = np.hypot(xr/1.30, yr/1.12)-3.5+wob*1.25
    sm = lambda a, b, k: (lambda h: b*(1-h)+a*h-k*h*(1-h))(np.clip(.5+.5*(b-a)/k, 0, 1))
    def cap(a, b, ra, rb): ax, ay = a; vx, vy = b[0]-ax, b[1]-ay; h = np.clip(((X-ax)*vx+(Y-ay)*vy)/(vx*vx+vy*vy+1e-6), 0, 1); return np.hypot(X-ax-h*vx, Y-ay-h*vy)-(ra+(rb-ra)*h)
    def drop(x, y, ra, ang, el): c, s = math.cos(ang), math.sin(ang); return np.hypot(((X-x)*c+(Y-y)*s)/el, -(X-x)*s+(Y-y)*c)-ra
    for i in range(9):   # fingers lean the way the water was going (inwards and up)
        a = i/9*2*np.pi+r.normal(0, .35); c, s = math.cos(a), math.sin(a); L = r.uniform(.5, 2.0)+1.5*max(0, -c)*r.random(); w = r.uniform(.5, 1.0); L *= .55; b0 = (px+c*3.6, py+s*2.6); b1 = (px+c*(5.2+L), py+s*(3.4+L*.8)); d = sm(d, cap(b0, b1, w*1.5, w*.95), 1.5)
        for j in range(r.integers(1, 5)): e = r.uniform(1.0, 4.6); q = a+r.normal(0, .22); d = np.minimum(d, drop(px+math.cos(q)*(5.4+L+e), py+math.sin(q)*(3.5+L*.8+e*.8), abs(r.normal(0, .22))+.10, q, r.uniform(1.0, 1.9)))
    for i, (ox, L, w) in enumerate(((-4.1, 10, .42), (-2.4, 18.5, .62), (-.6, 8, .40), (.9, 22.5, .74), (2.7, 13, .50), (4.2, 6, .38))):   # runs
        pts = [(px+ox, py+1.0)]; n = 12
        for j in range(n): pts.append((pts[-1][0]+r.normal(0, .15)-.16*L/n*np.sign(pts[-1][0]-px+.01)*.6+.10*L/n, py+1+L*(j+1)/n))
        for j in range(n): ww = w*(1.25-.5*math.sin(j/n*np.pi)+r.normal(0, .07)); d = sm(d, cap(pts[j], pts[j+1], ww, ww), .35)
        d = sm(d, np.hypot(X-pts[-1][0], (Y-pts[-1][1])*.72)-w*1.45, .3)
    return d
def key_sdf(px, py, rot, k=1.):
    """one house key, straight from the freezer of a pre-dawn car"""
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); x = ((X-px)*c+(Y-py)*s)/k; y = (-(X-px)*s+(Y-py)*c)/k; bx = lambda cx_, cy_, w, h, r_=.1: np.hypot(np.maximum(np.abs(x-cx_)-w+r_, 0), np.maximum(np.abs(y-cy_)-h+r_, 0))-r_+np.minimum(np.maximum(np.abs(x-cx_)-w+r_, np.abs(y-cy_)-h+r_), 0)
    a = np.floor((np.arctan2(y+2.3, x)+np.pi/12)/(np.pi/6))*(np.pi/6); bow = x*np.cos(a)+(y+2.3)*np.sin(a)-1.18; hole = .34-np.hypot(x, y+2.85); blade = bx(-.06, .75, .40, 2.1, .06); cut = np.interp(y, [-1, -.35, -.1, .15, .45, .7, .95, 1.2, 1.5, 1.75, 2.05, 2.3, 2.85], [.5, .42, .12, .34, .02, .30, .30, .06, .38, .10, .32, .06, -.35]); return np.minimum(np.maximum(bow, hole), np.maximum(np.maximum(blade, x-cut), bx(0, -.9, .62, .3, .05)*0+blade))
def field(panel):
    fn = f'{C}/field_{panel}_{R}.npy'
    if os.path.exists(fn) and os.path.getmtime(fn) > os.path.getmtime(__file__): return np.load(fn)
    a, ia = leg(panel, 3 if panel == 'front' else 13); b, ib = leg(panel, 23 if panel == 'front' else 33); t = np.maximum(a, b[:, ::-1]); ins = np.maximum(ia, ib[:, ::-1]); skin = t
    # running shorts: cloth hides skin, warm only where it lies on it
    xx = np.abs(X-MID); hem = 41.0-4.6*smoothstep(22, 35, xx)+.55*np.sin(X*.31+1.2)+.30*np.sin(X*.83)+.12*np.sin(X*1.9+.5); body_w = np.full((H, 1), 60.)
    split = np.clip((36.2-xx)-np.maximum(Y-27, 0)*.36-.035*np.maximum(Y-27, 0)**2, -1, 1); g = f([(5, 0), (30, .15), (36, 1.3), (44, 3.2)])(yy)[:, None]; crotch = np.where(Y > 35, xx-g, 9)
    sd = np.minimum.reduce([hem-Y, body_w-xx, split*2, crotch]); m = B(np.clip(sd*R+.5, 0, 1), .035)
    contact = B(skin, 1.1); fold = noise(W, int(H), 2.4*R, 41, 4); fx = cv2.GaussianBlur(fold, (0, 0), .5*R, sigmaY=4*R); fx = (fx-fx.mean())/fx.std()
    cloth = .135+(.62 if panel == 'front' else .80)*np.clip(contact-.30, 0, 1)*(1+.16*fx)+.034*fx; hemline = np.exp(-((hem-Y-.9)/.09)**2)*.035+np.exp(-((hem-Y)/.35)**2)*.05; cloth = cloth-hemline
    t = np.where(m > 0, t*(1-m)+np.clip(cloth, .02, 1)*m, t); t = t-.12*np.exp(-np.clip(Y-hem, 0, 9)/.35)*(Y > hem)*ins*(1-m)   # shade under the hem
    if panel == 'front':
        hm, hd = hand_mask(22.6, 23.4, 166, 1.08, 1); r = noise(W, H, .9*R, 5, 4); r2 = noise(W, H, 2.6*R, 15, 3); fade_ = 1-.24*smoothstep(28, 40, Y+.12*(X-22)); rnd = np.clip(B(hm, .75)/.80, 0, 1.05)**1.3; hot = np.maximum(t, .13+.80*B(hm, .10)*(.16+.60*rnd+.20*r+.16*r2)*fade_); bn = (hm > .2).astype(np.uint8); cn, _ = cv2.findContours(bn, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); full = np.zeros_like(bn); cv2.drawContours(full, [max(cn, key=len)], -1, 1, -1); t = np.maximum(t, (.50+.22*(r-.5))*B((full > bn).astype(np.float32), .30)*1.15); k = np.clip(B(hm, .06)*2.0, 0, 1); t = t*(1-k)+hot*k; t = np.maximum(t, (t+.17*np.exp(-(np.maximum(hd, 0)/.95)**1.3)*(hd < 5)))
        kd = key_sdf(52.6, 24.5, -24, 1.12); t = t+.13*np.exp(-((X-52.6)/3.4)**2-((Y-24.8)/5.0)**2); w = B(np.clip(-kd/.08+.5, 0, 1), .05); t = t*(1-w)+.045*w; t = t+.07*np.exp(-np.maximum(kd, 0)/.55)*(kd > 0)*(Y < 36)
        sd = splash_mask(57.6, 80.5, 8); w = np.clip(-sd/.10+.5, 0, 1); dep = np.clip(-sd/1.8, 0, 1)**.6; cold = .30-.21*dep; w = B(w, .03); t = np.where(ins*(1-m) > 0, t*(1-w)+np.minimum(t, cold)*w, t); t = t-.10*np.exp(-np.maximum(sd, 0)/.8)*(sd > 0)*ins*np.clip(t*2, 0, 1)
    else:   # the bench they sat down on: three cold slats
        for y0 in (26.4, 33.6, 42.2):
            ua = np.minimum(np.abs(T0)/np.where(T0 > 0, la, me), np.abs(T0[:, ::-1])/np.where(T0[:, ::-1] > 0, la, me)); y = Y-.0022*(xx-19)**2; hw_ = 2.3*np.clip(1-(ua/(.93 if y0 > 30 else .80))**4, 0, 1)**.42+.16*(noise(W, H, 1.1*R, int(y0), 3)-.5); d = np.where(ua < .93, hw_, -.4)-np.abs(y-y0-2.2); k = B(np.clip(d/.34+.5, 0, 1), .08)*(1-.75*smoothstep(.52, .95, ua)); grain_ = noise(W, H, 1.0*R, 7, 4); grain_ = cv2.GaussianBlur(grain_, (0, 0), 3.2*R, sigmaY=.10*R); grain_ = (grain_-grain_.mean())/grain_.std(); press = np.clip(.90+.055*grain_, 0, 1); t = t*(1-k*press)+(.05+.24*t)*k*press; t = t+.07*np.exp(-np.clip(-d, 0, 9)/.4)*(d < 0)*(ua < 1)*.8
    # warm air leaving the skin
    t = np.maximum(t, .20*np.clip(B(np.maximum(ins, m*.6), 1.1)-.25, 0, 1)); t *= smoothstep(5.2, 9.5, Y); t *= 1-.55*smoothstep(99, 106, Y)
    t = np.clip(t, 0, 1.08).astype(np.float32); np.save(fn, t); return t
