import sys, os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, (__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import studio as st, importlib.util
def _mail():
    k = 'chain_mail12'
    if k not in sys.modules: sp = importlib.util.spec_from_file_location(k, HERE+'/mail.py'); m = importlib.util.module_from_spec(sp); sys.modules[k] = m; sp.loader.exec_module(m)
    return sys.modules[k]
G = 'wide-leg-unisex'; OFF = (0., 0.)
SILVER = [(0, '#060709'), (.12, '#1d2126'), (.28, '#636b75'), (.44, '#a9b2bb'), (.60, '#dfe4e8'), (.74, '#f8fafb'), (1, '#ffffff')]
OXIDE = [(0, '#050608'), (.14, '#12161c'), (.32, '#2b333d'), (.50, '#56626f'), (.66, '#a9b6c2'), (.80, '#eef4f8'), (1, '#ffffff')]
GOLD = [(0, '#1c0c03'), (.10, '#4a2408'), (.26, '#8a4c0b'), (.44, '#c98415'), (.62, '#f0b83c'), (.74, '#ffe795'), (1, '#fffbe6')]
COPPER = [(0, '#140604'), (.10, '#431509'), (.24, '#8f3a1c'), (.40, '#cf6a3c'), (.58, '#f2a077'), (.74, '#ffd9bf'), (1, '#fff6ee')]
P = {'66N': dict(garment='#dcdfdd', metal=OXIDE, tar=('#0c0f14', .35), odd=GOLD, gm=1.02, sh=('#2a3138', .50), sheen=.6),
     '23N': dict(garment='#eadcc0', metal=GOLD, tar=('#5a2c08', .45), odd=OXIDE, gm=.80, sh=('#6b4520', .50), sheen=.5),
     '0': dict(garment='#c30f1e', metal=SILVER, tar=('#24262c', .45), odd=GOLD, gm=.62, sh=('#3c0410', .80), sheen=.75),
     '23S': dict(garment='#3b2722', metal=COPPER, tar=('#3f9c86', .85), odd=SILVER, gm=.70, sh=('#0d0605', .90), sheen=.45),
     '66S': dict(garment='#0d0e10', metal=SILVER, tar=('#1a1c20', .50), odd=GOLD, gm=.62, sh=('#000000', .95), sheen=.55)}
META = dict(id='wide-leg-unisex-12', garment=G, hour='12', name='Chainmail',
  line='Armour, unfinished. The rings break off at the thigh and fall. One of them is the wrong metal.',
  story='European four-in-one, the weave that kept people alive for a thousand years: every ring passes through four others and closes with its own rivet. The maker stopped halfway down the leg, so the edge hangs in strings and the last rings are still falling. The odd one out is on the left shin.',
  technique='Photographic digital pigment print on heavy brushed cotton, cut and sewn after printing; metal highlights lifted with a clear high-density gel.',
  print='Full panel front and back, from the waistband seam to a broken edge between thigh and knee; loose rings to the hem. Each ring 1.8 cm.',
  hero='front', lead=4, crop=('front', 8.0, 52.0),
  colors=[dict(lat='66N', name='Blackened on Bone', swatch=['#12161c', '#56626f', '#cf8f1f'], **P['66N']), dict(lat='23N', name='Gilded', swatch=['#cf8f1f', '#ffe795', '#4a2408'], **P['23N']),
          dict(lat='0', name='Sterling on Blood', swatch=['#d5dbe0', '#59616b', '#cf8f1f'], **P['0']), dict(lat='23S', name='Copper Gone Green', swatch=['#cf6a3c', '#3f9c86', '#ffd9bf'], **P['23S']),
          dict(lat='66S', name='Sterling at Night', swatch=['#d5dbe0', '#59616b', '#cf8f1f'], **P['66S'])])
def art(panel, c, pp):
    if panel not in ('front', 'back'): return None
    M = _mail(); w, h = st.size(G, panel, pp); t, m, ta, s, b = M.passes(panel, pp); lut = lambda st_: ramp(np.linspace(0, 1, 1024), st_)[..., :3].astype(np.float32); 
    x = (np.arange(t.shape[1])+.5)/pp+OFF[0]; yy = (np.arange(t.shape[0])+.5)/pp+OFF[1]; lx, rx = np.exp(-((x-15.5)/7.5)**2), np.exp(-((x-54.5)/7.5)**2); mac = .80+.50*np.outer(np.exp(-((yy-40)/30)**2), lx)+.50*np.outer(np.exp(-((yy-30)/24)**2), rx)+.10*np.outer(np.exp(-((yy-12)/7)**2), np.ones_like(x)); t = (np.clip(t*np.where(yy[:, None] > 86, 1.15, mac), 0, 1)**c.get('gm', .72)).astype(np.float32)      # the whole sheet turns with the thigh
    i = np.clip(t*1023, 0, 1023).astype(np.int32); rgb = lut(c['metal'])[i]
    k = (ta*c['tar'][1]*np.clip(1.25-t*1.5, 0, 1))[..., None]; rgb = rgb*(1-k)+k*hex2rgb(c['tar'][0])*(.35+1.1*np.clip(t*2.2, 0, 1))[..., None]
    if b.max() > 0: b3 = b[..., None]/np.maximum(m[..., None], 1e-3); b3 = np.clip(b3, 0, 1); rgb = rgb*(1-b3)+lut(c['odd'])[i]*b3
    sa = s*c['sh'][1]*(1-m); a = m+sa; out = np.empty((*t.shape, 4), np.float32); out[..., :3] = (rgb*m[..., None]+hex2rgb(c['sh'][0])*sa[..., None])/np.maximum(a, 1e-4)[..., None]; y = yy; out[..., 3] = np.clip(a, 0, 1)*smoothstep(5.45, 5.60, y)[:, None]
    out[..., :3] = np.clip(out[..., :3], 0, 1); return out if out.shape[:2] == (h, w) else cv2.resize(out, (w, h))
