import sys, os, functools; sys.path.insert(0, (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atelier import *
from atelier import brand, thread as T
import studio as st, sky
G = 'wide-leg-pants'
META = dict(id='wide-leg-pants-06', garment=G, hour='06', name='One Day',
  line='A stripe woven from 1,440 threads. One for every minute of the day.',
  story='One tape down each leg, midnight at the waistband to midnight at the hem, one thread per minute. Each thread is a slice of sky modelled from the sun\'s real path at that latitude: sunward horizon at the front edge, straight up at the seam, the far horizon round the back. The tab is sewn on at noon, a metallic thread marks sunrise and another sunset, and the black pair gets neither, only stars and aurora.',
  technique='Jacquard-woven satin tape, 14 picks per cm, digitally dyed weft, corded selvedges, topstitched over the outseam; bar-tacked hour ticks in cotton; one woven brass fold tab.',
  print='Both outseams, waistband seam to hem: 20 x 102.6 cm tape, 11.5 cm on the front and 8.5 cm on the back. Hour ticks every 4.28 cm on the front edge. Tab 2 x 2.4 cm at noon, 56.7 cm down, wearer\'s left.',
  colors=[
    dict(lat='66N', name='Civil Twilight', garment='#dde3ea', swatch=['#0a1a4a', '#b98fb4', '#ff9a4a', '#dde3ea'], tick='#16224a', edge='#101c46', tab='#c9a24a', tabink='#141d3c'),
    dict(lat='23N', name='Zero Shade', garment='#d6b483', swatch=['#0b1a3c', '#fffaf0', '#4f86c4', '#e8892c'], tick='#3a2414', edge='#2c1c14', tab='#3a2414', tabink='#f2dfbd'),
    dict(lat='0', name='Six to Six', garment='#f2400f', swatch=['#06103c', '#3f87e0', '#ffffff', '#ffb52e'], tick='#fff3df', edge='#0a1030', tab='#0a1030', tabink='#ffffff'),
    dict(lat='23S', name='Dust Season', garment='#4a2118', swatch=['#0c1228', '#e9a862', '#fff3de', '#8b8f9c'], tick='#e3a566', edge='#14100f', tab='#d9a24e', tabink='#2a120c'),
    dict(lat='66S', name='No Sunrise', garment='#0b0c10', swatch=['#3fdc9c', '#5a2a86', '#1b3a78', '#e6ecff'], tick='#7f8b98', edge='#23262e', tab='#46d79c', tabink='#0b0c10')])
Y0, Y1 = 5.4, 108.0; H = Y1-Y0; WF, WB = 11.5, 8.5; PITCH = H/1440
yh = lambda h: Y0+H*h/24

@functools.lru_cache(1)
def tape(lat, q, edge):
    """the woven tape as uint8 RGB, cached on disk at the working resolution"""
    f = f'{sky.C}/tape_{lat}_{edge[1:]}_{q:.0f}.npy'
    if not os.path.exists(f) or os.path.getmtime(f) < max(os.path.getmtime(sky.__file__), os.path.getmtime(__file__)):
        a = weave(lat, q, edge)
        if q > 62: return a
        np.save(f, a)
    return np.load(f)
def weave(lat, q, edge):
    """flat tape: columns = 0 front edge .. WF seam .. WF+WB back edge (cm), rows = the day. Woven in short lengths to keep memory low."""
    S = sky.get(lat); w, h = int(round((WF+WB)*q)), int(round(H*q)); out = np.empty((h, w, 3), np.uint8)
    lw, lh = int((WF+WB)*24), int(H*24); W1 = noise(lw, lh, 1.1*24, 3, 3); W2 = noise(lw, lh, 3.2*24, 11, 2); jit = rng(8).normal(0, 1, (1440, 2)).astype(np.float32); step = int(6*q)
    x = (np.arange(w, dtype=np.float32)+.5)/q; ang1 = np.where(x < WF, 92*(np.minimum(x, WF)/WF)**1.15, 180-88*(np.clip(WF+WB-x, 0, None)/WB)**1.15).astype(np.float32)
    for y0 in range(0, h, step):
        y = (np.arange(y0, min(y0+step, h), dtype=np.float32)+.5)/q; X, Y = np.meshgrid(x, y); sm = lambda a: cv2.remap(a, X*24-.5, Y*24-.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        row = (Y+(sm(W1)-.5)*.34*PITCH)/PITCH; r = np.clip(np.floor(row), 0, 1439); f = row-np.floor(row); ri = r.astype(np.int32)
        col = cv2.remap(S, np.repeat(ang1[None], len(y), 0)/180*(S.shape[1]-1), r, cv2.INTER_LINEAR)   # colour changes only from pick to pick: no gradient across a thread
        # yarn: rounded, lit from above, twisted, tied down in an eight-end satin
        z = 2*f-1; body = np.sqrt(np.clip(1-z*z*.96, 0, 1)); spec = np.exp(-((z+.36)/.30)**2)
        tw = .5+.5*np.cos(2*np.pi*(X/.042+f*.55+jit[ri, 1])); E = .115; k = np.floor(X/E); tie = ((ri*3+k.astype(np.int32)) % 8 == 0)*np.exp(-((X/E-k-.5)/.27)**2)
        lum = (.50+.50*body)*(1+.030*jit[ri, 0])*(1-.07*tw)*(1-.40*tie)
        sp = spec*(.075+.10*col.mean(-1))*(.5+.5*sm(W2))*(1-.8*tie)*(.6+.4*tw)
        c = np.clip(col*lum[..., None]*1.10+sp[..., None]*(.45+.55*col/np.maximum(col.max(-1, keepdims=True), .05)), 0, 1)
        e = hex2rgb(edge)
        for d in (X, WF+WB-X):   # corded selvedges
            m = np.clip((.30-d)*q+.5, 0, 1); cz = (d/.15 % 1)*2-1; cl = (.45+.55*np.sqrt(np.clip(1-cz*cz*.95, 0, 1)))*(.86+.14*np.cos(2*np.pi*(Y/.062+cz*.22))); cc = np.clip(e*cl[..., None]*1.25+.09*np.exp(-((cz+.3)/.35)**2)[..., None], 0, 1); c = c*(1-m[..., None])+cc*m[..., None]
        P = sky.DAYS.get(lat)
        if P and lat != '66N':   # one metallic pick at sunrise, one at sunset
            t = sky.sunrise(P['lat'], P['dec'])
            for hh in (t, 24-t): zz = (Y-H*hh/24)/(PITCH*.95); m = np.clip((1-np.abs(zz))*3, 0, 1)*(X > .3)*(X < WF+WB-.3); gl = (.55+.45*np.sqrt(np.clip(1-zz*zz, 0, 1)))*(.72+.28*np.cos(2*np.pi*(X/.05+zz*.3))); c = c*(1-m[..., None])+np.clip(gl[..., None]*np.array([1.0, .78, .36])*1.15, 0, 1)*m[..., None]
        for d in (X-.52, WF+WB-X-.52):   # topstitch holding the tape to the trouser
            per = .30; p = (Y/per) % 1; m = np.clip((.036-np.abs(d))*q+.5, 0, 1)*np.clip((.40-np.abs(p-.5))*per*q+.5, 0, 1); sh = np.exp(-(np.abs(d)/.07)**2)*np.clip((.47-np.abs(p-.5))*per*q+.5, 0, 1)*.35; c = c*(1-sh[..., None]); c = c*(1-m[..., None])+(np.clip(e*1.5+.10, 0, 1)*(.75+.35*np.exp(-((d+.012)/.02)**2))[..., None])*m[..., None]
        out[y0:y0+len(y)] = np.round(np.clip(c, 0, 1)*255)
    return out

@functools.lru_cache(8)
def tab(cloth, inkc, q):
    """damask-woven fold tab, 2.0 x 2.4 cm: folded edge left, sewn edge right, held by two rows of stitches"""
    w, h, p = 2.0, 2.4, .25; W, Hh = int((w+2*p)*q), int((h+2*p)*q); X, Y = np.meshgrid((np.arange(W, dtype=np.float32)+.5)/q-p, (np.arange(Hh, dtype=np.float32)+.5)/q-p)
    wav = .012*np.sin(Y*9)+.008*np.sin(Y*23+1); r = .16; dx = np.maximum(r-(X+wav*.6), 0); dy = np.maximum(r-np.minimum(Y+.01*np.sin(X*7), h-Y), 0)
    m = np.clip((r-np.hypot(dx, dy))*q+.5, 0, 1)*np.clip((w-X)*q+.5, 0, 1)
    # the mark, woven: every edge steps on the thread grid
    a, b = .0145, .019; gw, gh = int(round(1.42*brand.aspect('symbol')/a)), int(round(1.42/b)); M = brand.mask('symbol', gh*8, gw*8); M = cv2.resize(M, (gw, gh), interpolation=cv2.INTER_AREA) > .5
    i = np.floor((X-.86)/a+gw/2).astype(int); r2 = np.floor(Y/b); j = (r2-np.floor(h/2/b-gh/2)).astype(int); ok = (i >= 0) & (i < gw) & (j >= 0) & (j < gh); on_ = np.zeros(X.shape, bool); on_[ok] = M[j[ok], i[ok]]
    fy = Y/b-r2; col = np.where(on_[..., None], hex2rgb(inkc), hex2rgb(cloth)); ii = np.floor(X/a)
    flo = .62+.38*np.sqrt(np.clip(1-(2*fy-1)**2*.95, 0, 1)); tie = np.where(on_, ((ii+r2*3) % 8 == 0)*.22, ((ii*2+r2) % 5 == 0)*.16); sp = np.exp(-((fy-.32)/.18)**2)*np.where(on_, .09, .055)
    L = 1+.34*np.exp(-((X-.13)/.07)**2)-.38*np.exp(-(np.maximum(X, 0)/.05)**2)-.45*np.exp(-((X-1.50)/.05)**2)-.12*np.exp(-((X-w)/.12)**2)+.05*np.sin(X*3+Y*.8)
    c = np.clip(col*(flo*(1-tie)*L*1.10)[..., None]+(sp*L)[..., None], 0, 1)
    for x0 in (1.60, 1.76):
        per = .20; ph = (Y+(.1 if x0 > 1.7 else 0))/per % 1; t = np.clip((.026-np.abs(X-x0))*q+.5, 0, 1)*np.clip((.40-np.abs(ph-.5))*per*q+.5, 0, 1); hole = np.exp(-((X-x0)/.035)**2-((np.abs(ph-.5)-.5)*per/.03)**2)*.6; c = c*(1-hole[..., None]); c = c*(1-t[..., None])+np.clip(hex2rgb(inkc)*(.72+.3*np.exp(-((X-x0+.008)/.014)**2))[..., None], 0, 1)*t[..., None]
    out = np.dstack([np.clip(c, 0, 1), m]).astype(np.float32); return over(shadow(m.astype(np.float32), -.01*q, .07*q, .06*q, '#000000', .45), out)

def art(panel, c, pp):
    cv = st.canvas(G, panel, pp); h, w = cv.shape[:2]; q = max(pp, 62); tp = tape(c['lat'], q, c['edge'])
    # leg edge at every height, smoothed, read from the pattern itself
    a = 14; O = st.outline(G, panel, a) > .5; n = O.shape[0]; y1 = (np.arange(n)+.5)/a; g = O.any(1) & (y1 < 107.6); ys = (np.arange(h)+.5)/pp; ker = np.ones(21)/21
    sm = lambda v: np.interp(ys, y1, np.convolve(np.pad(np.interp(y1, y1[g], v[g]), 10, mode='edge'), ker, 'valid')).astype(np.float32)
    lo = sm(O.argmax(1)/a); hi = sm((O.shape[1]-O[:, ::-1].argmax(1))/a)
    if q > pp*1.05: tp = cv2.resize(tp, (int(round((WF+WB)*pp)), int(round(H*pp))), interpolation=cv2.INTER_AREA)
    W = WF if panel == 'front' else WB
    for side in (0, 1):
        x0, x1 = (0, int((lo.max()+W+4)*pp)) if side == 0 else (int((hi.min()-W-4)*pp), w); x = (np.arange(x0, x1, dtype=np.float32)+.5)/pp
        for b in range(0, h, int(8*pp)):
            sl = slice(b, min(b+int(8*pp), h)); X, Y = np.meshgrid(x, ys[sl].astype(np.float32)); d = (X-lo[sl, None]) if side == 0 else (hi[sl, None]-X)
            u = (W-d) if panel == 'front' else (WF+d); al = np.clip((W-d)*pp+.5, 0, 1)*np.clip((Y-Y0)*pp+.5, 0, 1)
            s = cv2.remap(tp, u*pp-.5, (Y-Y0)*pp-.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)/255
            lay = np.zeros(X.shape+(4,), np.float32); lay[..., 3] = np.exp(-np.clip(d-W, 0, None)/.11)*(d >= W-.1)*.30*np.clip((Y-Y0)*pp, 0, 1); over(lay, np.dstack([s, al])); over(cv, lay, x0, b)
    if panel == 'front':
        for hh in range(1, 24):   # hour ticks: bar tacks standing off the front edge
            y = yh(hh); L = 1.9 if hh % 6 == 0 else .95; th = .085 if hh % 6 == 0 else .062; i = int(y*pp)
            for side in (0, 1):
                if hh == 12 and side: continue
                xs = (lo[i]+W+.28) if side == 0 else (hi[i]-W-.28-L); px, py = int((xs-.3)*pp), int((y-.3)*pp); tw, tth = int((L+.6)*pp), int(.6*pp); X, Y = np.meshgrid((np.arange(tw)+.5+px)/pp, (np.arange(tth)+.5+py)/pp)
                m = (np.clip((th-np.abs(Y-y))*pp+.5, 0, 1)*np.clip(np.minimum(X-xs, xs+L-X)*pp+.5, 0, 1)).astype(np.float32); t = ink(m, c['tick']); t[..., :3] *= ((.80+.20*np.cos(2*np.pi*X/.045))*(1-.25*((Y-y)/th)**2))[..., None]
                over(cv, shadow(m, 0, .03*pp, .03*pp, '#000000', .30), px, py); over(cv, t, px, py)
        i = int(yh(12)*pp); tb = tab(c['tab'], c['tabink'], q); tb = resize(tb, tb.shape[1]*pp/q, tb.shape[0]*pp/q) if q != pp else tb; over(cv, tb, (hi[i]-W-2.0-.25+.28)*pp, (yh(12)-1.2-.25)*pp)
    return cv
