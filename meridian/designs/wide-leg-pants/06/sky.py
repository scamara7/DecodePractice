"""ONE DAY: the sky, computed. A single-scattering spherical atmosphere (Rayleigh, haze, ozone) looking toward the sun's azimuth.
sky(kind) -> 1440 x 128 x 3 sRGB: one row per minute of the day, columns = sunward horizon (0), straight overhead (64), far horizon (127)"""
import os, numpy as np, functools
D = os.path.dirname(os.path.abspath(__file__)); C = D+'/cache'; os.makedirs(C, exist_ok=True)
R = 6360.; TOP = 6460.; NV = 128
LAM = np.array([680, 550, 440.])/1000
BR = np.array([5.8, 13.5, 33.1])*1e-3; BO = np.array([.65, 1.881, .085])*1e-3   # per km (Chappuis ozone: why twilight is blue)
VIEW = np.radians(np.linspace(1.0, 179, NV))
SUNS = np.radians(np.concatenate([np.linspace(-20, 12, 129), np.linspace(13, 90, 78)]))
def dens(h, mie): return np.exp(-h/8.), np.exp(-h/mie), np.maximum(0, 1-np.abs(h-25)/15.)
def path(x, y, dx, dy, r): b = x*dx+y*dy; c = x*x+y*y-r*r; q = b*b-c; return b, q
@functools.lru_cache(None)
def table(mie_b=4e-3, mie_h=1.2, g=.76, tint=(1, 1, 1), ms=.10):
    """HDR radiance [sun][view][rgb]"""
    out = np.zeros((len(SUNS), NV, 3)); tint = np.array(tint)*mie_b; y0 = R+.3; N, M = 40, 24
    for i, s in enumerate(SUNS):
        sx, sy = np.cos(s), np.sin(s); dx, dy = np.cos(VIEW), np.sin(VIEW); b, q = path(0, y0, dx, dy, TOP); L = -b+np.sqrt(q)
        t = (np.linspace(0, 1, N+1)[None]**2)*L[:, None]; dt = np.diff(t, axis=1); tm = (t[:, 1:]+t[:, :-1])/2; X = tm*dx[:, None]; Y = y0+tm*dy[:, None]; h = np.hypot(X, Y)-R
        a = dens(h, mie_h); od = [np.cumsum(k*dt, 1)-k*dt/2 for k in a]
        bs, qs = path(X, Y, sx, sy, TOP); Ls = -bs+np.sqrt(np.maximum(qs, 0)); be, qe = path(X, Y, sx, sy, R); lit = 1-((qe > 0) & (be < 0)); close = np.sqrt(np.maximum((X*X+Y*Y)-be**2, 0)); soft = np.where(be < 0, np.clip((close-R+1.5)/3., 0, 1), 1)
        u = ((np.arange(M)+.5)/M)[None, None]; tl = u*Ls[..., None]; hx = np.hypot(X[..., None]+tl*sx, Y[..., None]+tl*sy)-R; dl = dens(np.maximum(hx, 0), mie_h); ol = [k.sum(-1)*Ls/M for k in dl]
        tau = (od[0]+ol[0])[..., None]*BR+(od[1]+ol[1])[..., None]*tint*1.1+(od[2]+ol[2])[..., None]*BO; T = np.exp(-np.minimum(tau, 60))*soft[..., None]
        c = np.cos(VIEW-s); pr = .0597*(1+c*c); pm = .1194*(1-g*g)*(1+c*c)/((2+g*g)*(1+g*g-2*g*c)**1.5)
        direct = (T*(a[0][..., None]*BR*pr[:, None, None]+a[1][..., None]*tint*pm[:, None, None])*dt[..., None]).sum(1)
        # second bounce: sky light scattered again, slowly dying after sunset
        Tv = np.exp(-(od[0][..., None]*BR+od[1][..., None]*tint)); amb = np.exp(-np.maximum(0, -np.degrees(s))/3.1)*np.array([.75, 1.0, 1.35]) if s < 0 else np.array([.75, 1, 1.35])
        out[i] = direct+ms*.08*((a[0][..., None]*BR+a[1][..., None]*tint)*Tv*dt[..., None]).sum(1)*amb*(max(np.sin(s), 0)*1.2+.12)
    return out*20
def elev(lat, dec, n=1440):
    H = np.radians(((np.arange(n)+.5)/n*24-12)*15); a, d = np.radians(lat), np.radians(dec); return np.arcsin(np.clip(np.sin(a)*np.sin(d)+np.cos(a)*np.cos(d)*np.cos(H), -1, 1))
def sunrise(lat, dec):
    c = (np.sin(np.radians(-.83))-np.sin(np.radians(lat))*np.sin(np.radians(dec)))/(np.cos(np.radians(lat))*np.cos(np.radians(dec)))
    return None if abs(c) >= 1 else 12-np.degrees(np.arccos(c))/15
def hdr(lat, dec, **k):
    T = table(**k); e = elev(lat, dec); idx = np.interp(e, SUNS, np.arange(len(SUNS))); i = np.clip(idx.astype(int), 0, len(SUNS)-2); f = (idx-i)[:, None, None]; return np.exp(np.log(T[i]+1e-7)*(1-f)+np.log(T[i+1]+1e-7)*f), e

from atelier.core import noise, rng, hex2rgb
import cv2
B = lambda a, sx, sy: cv2.GaussianBlur(a.astype(np.float32), (0, 0), sx, sigmaY=sy)
DAYS = {  # latitude, declination (date), air
 '66N': dict(lat=66.5, dec=-23.44, air={}, cloud=.45, seed=5, ev=1.55, sat=1.75, gain=.86),
 '23N': dict(lat=23.44, dec=8.0, air=dict(mie_b=11e-3, tint=(1, .90, .74), mie_h=1.6), cloud=.10, seed=2, ev=1.35, sat=1.65, gain=.80),
 '0':   dict(lat=0, dec=0, air=dict(mie_b=5e-3), cloud=.75, seed=9, ev=1.40, sat=2.6, gain=.74),
 '23S': dict(lat=-23.44, dec=23.44, air=dict(mie_b=24e-3, tint=(1, .70, .40), mie_h=2.2), cloud=.35, seed=12, ev=1.25, sat=1.5, gain=.74)}
def night_stars(n, seed, m=1440):
    r = rng(seed); a = np.zeros((m, NV*4), np.float32)
    for _ in range(n):
        y, x, w, b = r.integers(0, m), r.integers(0, NV*4), r.integers(3, 9), r.random()**3
        a[y, x:x+w] = np.maximum(a[y, x:x+w], .35+.65*b)
        if b > .55: a[min(y+1, m-1), x:x+w] = np.maximum(a[min(y+1, m-1), x:x+w], .6*b)
    return a
def grade(L, ev, sat, gain, ed):
    m = L.mean((1, 2)); m = B(m[:, None], .1, 12)[:, 0]; ex = gain*(m+2.0e-4)**-.70; L = L*(1-.55*np.clip((-ed-10)/8, 0, 1))[:, None, None]; X = L*ex[:, None, None]*ev
    # expose for the blue of the sky and let only noon burn out; keep the low sun warm for an hour, not ten minutes
    v = np.degrees(VIEW)[None]; t = np.arange(1440); noon = np.exp(-((t-720)/95.)**2)*np.clip(ed.max()/50, 0, 1); dayl = np.clip((ed-1)/12, 0, 1); X = X*(1-dayl*.60*(1-noon)+noon*.55)[:, None, None]
    low = (np.exp(-np.maximum(ed-1, 0)/9)*np.clip((ed+7)/6, 0, 1))[:, None]*(.25+.75*np.exp(-v/38)); am = np.array([1.22, .92, .40]); pmc = np.array([1.35, .74, .42]); k = np.clip((t-600)/240, 0, 1)[:, None, None]; X = X*(1-low[..., None]*(1-(am*(1-k)+pmc*k)))
    g = X.mean(-1, keepdims=True)+1e-6; chroma = np.where(X/g < 1, sat, 1+(sat-1)*.75); X = g*(X/g)**chroma; X = 1-np.exp(-X); return np.where(X < .0031, X*12.92, 1.055*np.maximum(X, 1e-6)**(1/2.4)-.055)
def day(k):
    P = DAYS[k]; L, e = hdr(P['lat'], P['dec'], **P['air'])
    pm = dict(P['air']); pm['mie_b'] = pm.get('mie_b', 4e-3)*1.7; pm['tint'] = tuple(np.array(pm.get('tint', (1, 1, 1)))*np.array([1, .84, .74])); L2, _ = hdr(P['lat'], P['dec'], **pm)   # afternoon air has a day of dust in it
    w = np.clip((np.arange(1440)-700)/240, 0, 1)[:, None, None]; L = (L*(1-w)+L2*w).astype(np.float32); ed = np.degrees(e)
    # glare of the sun in the lens and in the air: what makes noon white
    v = np.degrees(VIEW); d = np.abs(v[None]-ed[:, None]); up = np.clip((ed+1.2)/2.4, 0, 1)[:, None]; white = np.stack([np.ones(1440), .95-.52*np.exp(-np.maximum(ed, 0)/13), .88-.80*np.exp(-np.maximum(ed, 0)/16)], -1)[:, None]
    hi = np.clip(ed/max(ed.max(), 30), 0, 1)[:, None]; L += ((.42*np.exp(-(d/4.5)**2)+(.34+.4*np.exp(-np.maximum(ed, 0)/12)[:, None])*np.exp(-d/15)+(.05+2.0*np.exp(-((np.arange(1440)-720)/125.)**2)[:, None]*np.clip(ed.max()/60, .35, 1))*np.exp(-d/(24+50*hi)))*up)[..., None]*white*L.mean((1, 2))[:, None, None]*2.2
    # clouds: streaks drifting through the slit
    r = P['seed']; n = np.stack([noise(NV*4, 1440, 130, r, 6), noise(NV*4, 1440, 40, r+1, 4)]); X, Y = np.meshgrid(np.arange(NV*4), np.arange(1440)); sh = lambda a, k: cv2.remap(a, (X*.45+Y*k).astype(np.float32) % (NV*4-1), Y.astype(np.float32), 1)
    c = np.clip((sh(n[0], .23)*.7+sh(n[1], .31)*.3-.52)*4.2, 0, 1); c = cv2.resize(B(c, 2, .8), (NV, 1440), interpolation=cv2.INTER_AREA)*P['cloud']
    lit = L[:, 2:16].mean(1)*.75+L.mean(1)*.65; body = L*.62+lit[:, None]*.62; L = L*(1-c[..., None])+body*c[..., None]
    im = grade(L, P['ev'], P['sat'], P['gain'], ed); im = np.repeat(im, 4, 1).astype(np.float32); im = B(im, 3, .1)
    dark = np.clip((-ed-9)/7, 0, 1)[:, None, None]; floor = np.array([.012, .020, .060]); im = 1-(1-im)*(1-floor*np.clip((-ed-3)/9, 0, 1)[:, None, None])
    st = night_stars(300, r)[..., None]*dark*(1-np.repeat(c, 4, 1)[..., None]*.8)*np.array([.86, .90, 1.0]); return np.clip(np.maximum(im, st), 0, 1).astype(np.float32)
def aurora():
    """66S, past the circle in June: no sunrise. A keogram of one 24 h night: quiet arcs drift, brighten, break up, pulse."""
    W = NV*4; T = np.arange(1440); out = np.zeros((1440, W, 3), np.float32); v = np.linspace(0, 1, W)[None]; r = rng(4)
    from numpy import exp
    n1 = lambda sc, sd: noise(4, 1440, sc, sd, 3)[:, 1]*2-1
    def arc(c, w, I, up=.10, red=.35):
        d = (v-c[:, None]); low = 1/(1+exp(-d/(w[:, None]*.22))); body = low*exp(-np.maximum(d, 0)/w[:, None]); top = low*exp(-np.maximum(d-.02, 0)/(w[:, None]*2.6)); a = body[..., None]*np.array([.16, 1., .52]); a = a+top[..., None]*np.array([.42, .06, .55])*red; return a*I[:, None, None]
    def pulse(t0, rise, fall, p=1): x = T-t0; return np.where(x < 0, exp(x/rise), exp(-x/fall))*p
    # two substorms either side of noon, quiet arcs elsewhere
    I = .52+.14*n1(60, 3)+pulse(395, 18, 95, 1.5)+pulse(905, 14, 120, 1.8)+pulse(610, 20, 40, .5)+pulse(1180, 10, 50, .7); I *= np.clip(1+.55*n1(9, 7), .2, 2)
    c = .125+.06*n1(140, 9)+.022*n1(25, 10)-.035*np.sin(T/1440*6.28*2); w = .055+.02*n1(40, 4)
    out += arc(c, np.maximum(w, .02), I)
    for k, (t0, sp) in enumerate([(395, .0042), (905, .0036), (1180, .003)]):
        x = np.clip(T-t0, 0, 90); on = pulse(t0, 5, 75, 1.35)*np.clip(1+.8*n1(7, 20+k), .1, 2); out += arc(c+.06+x*sp, .05+.05*np.clip(x/60, 0, 1), on, red=.7)
        for j in range(5): on = pulse(t0+14*j, 6, 45, .6)*np.clip(1+.9*n1(5, 40+7*k+j), 0, 2); out += arc(c+.17*j+.05*n1(20, 60+j+k*9), .03+.02*r.random()+0*c, on, red=.5)
    pat = np.clip(noise(W, 1440, 26, 77, 3)*2.4-1.35, 0, 1)*np.clip((np.sin(T*1.9)[:, None]+1.2)/2.2, 0, 1); out += (pat*(pulse(560, 60, 90, .34)+pulse(1040, 40, 110, .5))[:, None]*exp(-((v-.5)/.35)**2))[..., None]*np.array([.12, 1, .62])
    # the poleward arc, low on the far horizon: what you see from behind
    I2 = np.clip(.30+.22*n1(80, 91)+pulse(430, 25, 130, 1.0)+pulse(945, 20, 150, 1.25)+pulse(1190, 12, 70, .6), .05, 3)*np.clip(1+.5*n1(8, 92), .2, 2); m2 = out[:, ::-1]*0; m2 += arc(.17+.05*n1(110, 93)+.02*n1(22, 94), .05+.02*n1(50, 95), I2, red=.8); out += m2[:, ::-1]
    out = B(out, 5, .7)
    tw = exp(-((T-720)/105.)**2)[:, None]*(.55*exp(-v/.20)+.30); out += tw[..., None]*np.array([.12, .34, .78])*.62     # noon, the sun just under the edge of the world
    g = 1-exp(-out*1.45); g = g**.72; base = np.array([.020, .034, .085]); im = 1-(1-g)*(1-base); st = night_stars(1250, 31)[..., None]*np.array([.90, .94, 1.])*(1-.6*g.max(-1, keepdims=True))
    return np.clip(np.maximum(im, st), 0, 1).astype(np.float32)
def get(k):
    f = f'{C}/sky_{k}.npy'
    if os.path.exists(f) and os.path.getmtime(f) > os.path.getmtime(__file__): return np.load(f)
    a = aurora() if k == '66S' else day(k); np.save(f, a); return a
