import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, importlib.util, functools
def _mod(n):
    k='sw12_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
paint=_mod('paint'); G='sweatshirt'
META=dict(id='sweatshirt-12', garment=G, hour='12', name='The Works', hero='back', lead=2, crop=('front',69.7,34),
  line='The hands off a cathedral clock, life size, both stopped at noon. Sparrows have the great wheel.',
  story='A tower clock taken down for repair and laid out on the cloth. Two forged hands lie one over the other at twelve, riveted, counterweighted, the gold leaf worn through to red clay and iron. On the back is the great wheel that drove them, half in shadow. It has not turned in a while: there is a sparrow\'s nest on the rim, four eggs.',
  technique='Photoreal 3D artwork, full-colour digital print on a white underbase; cast shadows are a single transparent black printed without underbase so they stay soft.',
  print='Front: 25 x 60 cm, centred, from 2 mm below the collar rib to the hem rib. Back: great wheel, 54 cm across, centred, 37 cm down.',
  colors=[
    dict(lat='66N',name='Lead and Frost',garment='#cdd6db',swatch=['#5a6876','#eef1f2','#8c3f2c'],leaf='#eef2f5',leaf2='#d6dde4',iron='#7f8fa2',rust='#8a5a44',bole='#9c4a34',wear=.12,hour=.17,wear_b=.0,rusty=.25,gain=1.0,irongain=.75,sun='#ffffff',cool='#a9c0dc',sunk=.42,amb=.62,exp=-.05,shadow='#16222e'),
    dict(lat='23N',name='Limewash',garment='#e6d6b4',swatch=['#c98f2d','#5b2d1c','#2c2622'],leaf='#f2b446',leaf2='#d98f2a',iron='#6b5a50',rust='#7a3a1c',bole='#a8321a',wear=.12,hour=.17,wear_b=.0,rusty=.6,gain=1.1,irongain=.7,sun='#ffe6b8',cool='#c8b8a8',sunk=.6,amb=.7,exp=-.05,shadow='#2b1a0c'),
    dict(lat='0',name='Belfry Blue',garment='#1735b8',swatch=['#ffc23a','#d8451f','#0b1230'],leaf='#ffc548',leaf2='#ffab2c',iron='#5d6484',rust='#8a3a22',bole='#e0401c',wear=.08,wear_b=.0,rusty=.3,gain=1.55,irongain=1.1,sun='#fff0c8',cool='#a8b4f0',sunk=.6,amb=.62,exp=.12,shadow='#020624'),
    dict(lat='23S',name='Verdigris',garment='#6e2f22',swatch=['#6fc0a2','#e3a062','#2a1712'],leaf='#7fd0b0',leaf2='#4f9f8c',iron='#e09a68',rust='#8a4a2a',bole='#f0b080',wear=.12,hour=.18,wear_b=.0,rusty=.25,gain=1.15,irongain=1.6,sun='#ffe9cc',cool='#c0a8a0',sunk=.7,amb=.65,exp=.1,shadow='#140503'),
    dict(lat='66S',name='After Vespers',garment='#121214',swatch=['#e8b654','#7d8289','#a33a1e'],leaf='#ffd070',leaf2='#e8a63c',iron='#8b919b',rust='#8a5236',bole='#c23c1c',wear=.12,hour=.15,wear_b=.0,rusty=.35,gain=1.35,irongain=1.35,sun='#ffdca0',cool='#b0b4bc',sunk=.6,amb=.55,exp=.15,shadow='#000000')])
NP=dict(front=864,back=1280)
@functools.lru_cache(16)
def pic(part,lat,W): return paint.paint(part,W,next(c for c in META['colors'] if c['lat']==lat))
def fit(im,W,N):
    p=im.copy(); p[...,:3]*=p[...,3:]; H=int(round(W*im.shape[0]/im.shape[1])); p=cv2.resize(p,(W,H),interpolation=cv2.INTER_AREA if W<N else cv2.INTER_LANCZOS4); p=p+.4*(p-cv2.GaussianBlur(p,(0,0),max(.7,.7*W/N))); p=p.clip(0,1); p[...,:3]/=np.maximum(p[...,3:],1e-3); return p.clip(0,1).astype(np.float32)
def art(panel,c,pp):
    if panel not in('front','back'): return None
    cv=st.canvas(G,panel,pp); W=int(round(paint.FW[panel]*pp)); B=paint.best(panel); N=min(B,NP[panel]) if W<=NP[panel]*1.02 else B; p=fit(pic(panel,c['lat'],N),W,N)
    return place(cv,p,77.7*pp,(41 if panel=='front' else 37.5)*pp)
