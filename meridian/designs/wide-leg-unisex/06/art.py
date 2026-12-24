import sys, os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import studio as st, functools, importlib.util
from PIL import Image, ImageDraw, ImageFont
def _heat():
    k = 'thermal_heat'
    if k not in sys.modules: sp = importlib.util.spec_from_file_location(k, HERE+'/heat.py'); m = importlib.util.module_from_spec(sp); sys.modules[k] = m; sp.loader.exec_module(m)
    return sys.modules[k]
G = 'wide-leg-unisex'
# ramp: temperature -> ink. The first stop is always the cloth itself: cold is bare trouser.
P = {'66N': dict(garment='#e3eaec', ramp=[(0, '#e3eaec'), (.10, '#c9dde4'), (.24, '#93c3d6'), (.42, '#3f93bf'), (.60, '#1b56a3'), (.76, '#15307f'), (.91, '#0f1a55'), (1, '#0a0f36')], line=-1, spot='#0b0f33', sheen=.6),
     '23N': dict(garment='#e0c193', ramp=[(0, '#e0c193'), (.12, '#dba968'), (.27, '#d67f35'), (.43, '#bd4a1c'), (.60, '#86221b'), (.78, '#4a1020'), (.93, '#210914'), (1, '#12050b')], line=-1, spot='#3a0c18', sheen=.5),
     '0': dict(garment='#23108c', ramp=[(0, '#23108c'), (.12, '#4a12a8'), (.26, '#9a11a6'), (.40, '#e3147c'), (.55, '#ff4a2a'), (.70, '#ff9410'), (.85, '#ffdd2e'), (1, '#fffbe0')], line=1, spot='#fffbe0', sheen=.8),
     '23S': dict(garment='#3a3a22', ramp=[(0, '#3a3a22'), (.13, '#46502a'), (.28, '#5d7330'), (.44, '#8aa032'), (.60, '#c3c63f'), (.77, '#ecdf7d'), (.92, '#fbf4cf'), (1, '#fffdf2')], line=1, spot='#fbf4cf', sheen=.5),
     '66S': dict(garment='#101113', ramp=[(0, '#101113'), (.12, '#26282b'), (.28, '#53565a'), (.45, '#8b8e92'), (.62, '#c3c5c7'), (.755, '#f4f4f2'), (.775, '#ff8a1e'), (.90, '#ff4a12'), (1, '#e01c0c')], line=1, spot='#ff6a18', sheen=.55)}
META = dict(id='wide-leg-unisex-06', garment=G, hour='06', name='Thermal',
  line='What a heat camera sees when it looks at legs that just ran a marathon.',
  story='The trouser disappears and the runner shows up: quads and calves still burning, kneecaps already cold, veins open. Everything that touched them left a temperature: a palm on the right thigh, a cup of water on the left shin, three slats of a cold bench across the back. And there is a house key in the pocket.',
  technique='All-over digital pigment print, cut and sewn after printing. The cold end of every scale is the cloth itself, so the print has no edge.',
  print='Full panel, front and back, waistband seam to hem. 41.7 reading 1.3 cm high beside the left thigh.',
  hero='front', lead=2, crop=('front', 44.0, 41.0),
  colors=[dict(lat='66N', name='Black Ice', swatch=['#0b0f33', '#1b56a3', '#93c3d6'], **P['66N']),
          dict(lat='23N', name='Burnt Clay', swatch=['#210914', '#bd4a1c', '#d67f35'], **P['23N']),
          dict(lat='0', name='Ironbow', swatch=['#fffbe0', '#ff9410', '#e3147c'], **P['0']),
          dict(lat='23S', name='Moss Fever', swatch=['#fbf4cf', '#c3c63f', '#5d7330'], **P['23S']),
          dict(lat='66S', name='White Hot, Alarm On', swatch=['#ff4a12', '#f4f4f2', '#53565a'], **P['66S'])])
@functools.lru_cache(4)
def temp(panel):
    h = _heat(); f = np.clip(h.field(panel), 0, 1.0); R = h.R; g = rng(5 if panel == 'front' else 6); H, W = f.shape
    q = f+.30*(f-blur(f, .30*R)); n = g.normal(0, .0115, f.shape)+g.normal(0, .0035, (H, 1)); q = q+n*smoothstep(.03, .12, f)     # detector noise, row drift
    return np.clip(q, 0, 1).astype(np.float32), blur(f, .22*R), R
ISO = (.17, .33, .50, .68, .85)
def text(s, h_cm, pp, track=.06):
    k = 4; f = ImageFont.truetype((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/fonts/'+FONT, int(h_cm*pp*k/.72)); x = 0; g = []
    for ch in s: g.append((ch, x)); x += f.getlength(ch)+track*h_cm*pp*k
    im = Image.new('L', (int(x+20), int(h_cm*pp*k*1.6))); d = ImageDraw.Draw(im)
    for ch, x0 in g: d.text((x0+4, h_cm*pp*k*1.3), ch, 255, f, anchor='ls')
    a = np.asarray(im, np.float32)/255; ys, xs = np.where(a > .3); a = a[ys.min():ys.max()+1, xs.min():xs.max()+1]; return cv2.resize(a, (max(1, round(a.shape[1]/k)), max(1, round(a.shape[0]/k))), interpolation=cv2.INTER_AREA)
FONT = 'ChakraPetch-600.ttf'; SPOT = (50.7, 51.2); TXT = (54.6, 51.2)
def art(panel, c, pp):
    W, H = st.size(G, panel, pp); q, s, R = temp(panel); lut = ramp(np.linspace(0, 1, 4096), c['ramp']).astype(np.float32); out = np.empty((H, W, 4), np.float32); up = pp > R*1.3
    if not up: q = cv2.resize(q, (W, H), interpolation=cv2.INTER_AREA)
    for y0 in range(0, H, 1024):      # strips, so a print file fits in memory
        y1 = min(H, y0+1024)
        if up:
            my, mx = np.mgrid[y0:y1, 0:W].astype(np.float32); mx = (mx+.5)*q.shape[1]/W-.5; my = (my+.5)*q.shape[0]/H-.5
            v = .6*cv2.remap(q, mx, my, cv2.INTER_NEAREST)+.4*cv2.remap(q, mx, my, cv2.INTER_LINEAR); sm = cv2.remap(s, mx, my, cv2.INTER_CUBIC)
        else: v = q[y0:y1]; sm = None
        rgb = lut[np.clip(v*4095, 0, 4095).astype(np.int32)]
        if sm is None: sm = cv2.resize(s, (W, H), interpolation=cv2.INTER_AREA)[y0:y1]
        gy, gx = np.gradient(sm); gm = np.hypot(gx, gy)+1e-5; L = np.zeros_like(sm)
        for lv in ISO: L = np.maximum(L, np.clip(.016*pp-np.abs(sm-lv)/gm+.5, 0, 1)*min(1, .032*pp+.1)*smoothstep(.02, .10, gm*pp))
        L = L[..., None]*.42; dark = c['line'] > 0; rgb = rgb*(1-L)+L*(rgb*.35 if dark else 1-(1-rgb)*.45)
        out[y0:y1, :, :3] = np.clip(rgb, 0, 1); out[y0:y1, :, 3] = smoothstep(.012, .07, v)
    if panel == 'front':
        k = 4 if pp < 40 else 2; r = 1.35; n = int(round(2*(r+.7)*pp))*k; g = (np.mgrid[0:n, 0:n].astype(np.float32)+.5)/k/pp-r-.7; d = np.hypot(g[0], g[1]); a = np.clip((.06-np.abs(d-r))*pp*k+.5, 0, 1)
        dot = np.clip((.12-d)*pp*k+.5, 0, 1); a = np.maximum(a, dot); a = cv2.resize(a, (n//k, n//k), interpolation=cv2.INTER_AREA)
        ringc = '#0c0610' if c['line'] > 0 else '#ffffff'; out = place(out, ink(a, ringc), SPOT[0]*pp, SPOT[1]*pp)
        t = text('41.7', 1.3, pp); out = place(out, ink(t, ringc), TXT[0]*pp, TXT[1]*pp)
    return out
