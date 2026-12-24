import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='ot00_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
G='oversized-tee'; CX,TOP,SC=52.0,10.0,.82
META=dict(id='oversized-tee-00', garment=G, hour='00', name='Must Be This Late to Ride',
  line='A roller coaster shaped like an M that opens at midnight. You must be this late to ride.',
  story='A wooden coaster in the desert, one car over the top, everybody screaming except the man in the hat and the dog. The queue is standing on the sign. On the front, a ride-height board measures you in hours.',
  technique='Three-colour water-based screen print with a coarse 10 line-per-inch halftone, trapped by eye and left a hair out of register so the inks overprint. On dark cloth the timber is bare fabric: no black ink is used.',
  print='Back: 38 x 47 cm, centred, top edge 6 cm below the collar. Front: 9 x 18 cm at left chest.',
  hero='back', lead=4, crop=('back',34.0,13.0),
  colors=[dict(lat='66N',name='Cold Front',garment='#dbe6ee',dark=False,inks=('#161f4d','#ffe23d','#3d86ea'),swatch=['#161f4d','#ffe23d','#3d86ea']),
          dict(lat='23N',name='Heat Lightning',garment='#e8cc98',dark=False,inks=('#34101f','#ff7a2e','#cf2350'),swatch=['#34101f','#ff7a2e','#cf2350']),
          dict(lat='0',name='Cotton Candy',garment='#4413b4',dark=True,inks=('#ffe95a','#ff3f86','#19dcc6'),swatch=['#ffe95a','#ff3f86','#19dcc6']),
          dict(lat='23S',name='Clay Pit',garment='#6e2c1c',dark=True,inks=('#f7dfb4','#f09a2c','#3c8a86'),swatch=['#f7dfb4','#f09a2c','#3c8a86']),
          dict(lat='66S',name='One Minute Past',garment='#101116',dark=True,inks=('#f3e3bd','#f0502a','#1f9fa8'),swatch=['#f3e3bd','#f0502a','#1f9fa8'])])
@functools.lru_cache(2)
def plates(n,pp):
    ride=_mod('ride'); f=f'{HERE}/cache/{n}_{pp}.npz'; key=hashlib.md5((open(f'{HERE}/ride.py').read()+open(f'{HERE}/{n}.py').read()).encode()).hexdigest()[:12]
    if os.path.exists(f):
        z=np.load(f)
        if str(z['_h'])==key: return {k:z[k].astype(np.float32)/255 for k in z.files if k!='_h'}
    o=_mod(n).plates(pp); np.savez_compressed(f,_h=key,**{k:(np.clip(v,0,1)*255+.5).astype(np.uint8) for k,v in o.items()}); return o
@functools.lru_cache(6)
def back(lat,pp): c=next(c for c in META['colors'] if c['lat']==lat); return _mod('press').pull(plates('ride',pp),c,pp)
@functools.lru_cache(6)
def front(lat,pp): c=next(c for c in META['colors'] if c['lat']==lat); return _mod('press').board(plates('height',pp),c,pp)
def art(panel,c,pp):
    if panel=='back':
        cv=st.canvas(G,panel,pp); q=24 if pp*SC<=26 else 88; im=back(c['lat'],q); k=pp*SC/q; a=resize(im,im.shape[1]*k,im.shape[0]*k); return over(cv,a,(CX-23*SC)*pp,TOP*pp)
    if panel=='front':
        cv=st.canvas(G,panel,pp); q=60 if pp<=30 else 120; s=.86; im=front(c['lat'],q); k=pp*s/q; return place(cv,resize(im,im.shape[1]*k,im.shape[0]*k),65.0*pp,30.5*pp)
    return None
