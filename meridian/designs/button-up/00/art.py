import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, functools, importlib.util
G='button-up'
def pal(**k): return k
# inks: G cloth, K key line, H hill and road, D M L leaf dark/mid/uplit, W S whites, V U petal and its shade, N O moon and its shade, B headlight beam, A lamp, P pool, C coral
META=dict(id='button-up-00', garment=G, hour='00', name='Nocturne', hero='back', lead=4, crop=('back',34,30),
  line='An aloha shirt for people who are never up at sunset. The flower on it only opens after midnight.',
  story='Every aloha shirt is set at sunset. This one is set at 3 a.m.: the taco stand is shut until noon, the pool light is still on, the moon has parked on the water tower, and a coyote has walked out in front of the only car on the road. The bloom is queen of the night, the flower that opens after dark and is finished by sunrise.',
  technique='Flat-colour print from fourteen hand-cut separations, crisp edges and no halftones, on washed rayon with a soft drape; coconut-shell buttons.',
  print='All-over, 45 cm half-drop repeat, front and back; pattern runs unbroken across the placket. Sleeves cut from the same lay.',
  colors=[dict(lat='66N',name='White Night',garment='#dfe7e6',swatch=['#152a47','#5f93a6','#ee6a4c'],button='#f4efe2',
               ink=pal(K='#152a47',H='#c3d4d8',D='#2b4f6b',M='#5f93a6',L='#bcd9d3',W='#fffdf4',S='#a9c1cb',V='#ffffff',U='#b9d3dd',N='#ffd268',O='#f2a94a',B='#fff3b8',A='#f7b733',P='#49b6d1',C='#ee6a4c')),
          dict(lat='23N',name='Sodium Light',garment='#d99236',swatch=['#3a1c10','#fff0cf','#1f9aa0'],button='#3a1c10',
               ink=pal(K='#3a1c10',H='#c67a25',D='#5a3117',M='#8b5a1e',L='#f4cf6b',W='#fff0cf',S='#e2b57a',V='#fff4dc',U='#edc48c',N='#fff0cf',O='#f0c07a',B='#ffe08a',A='#ffd24a',P='#1f9aa0',C='#b7351f')),
          dict(lat='0',name='Red Eye',garment='#c3152a',swatch=['#0d7a58','#fff1d6','#ffc02a'],button='#fff1d6',
               ink=pal(K='#2c0612',H='#a30e24',D='#07402f',M='#0d7a58',L='#5fcf86',W='#fff1d6',S='#f0b9a6',V='#fff6e2',U='#ffb9a0',N='#ffd45a',O='#f79a2c',B='#ffd45a',A='#ffc02a',P='#17b9cc',C='#ff6a3a')),
          dict(lat='23S',name='Santa Ana',garment='#43203a',swatch=['#e0b24c','#f8dfc6','#de5230'],button='#c99a5e',
               ink=pal(K='#200d1d',H='#5d2d49',D='#4c3a24',M='#8d7430',L='#e0b24c',W='#f8dfc6',S='#cf9c90',V='#fbe6d2',U='#e0a08c',N='#f8b06a',O='#df7c48',B='#f3a35e',A='#f59b34',P='#62b8a4',C='#de5230')),
          dict(lat='66S',name='Three in the Morning',garment='#0b1224',swatch=['#2f7564','#f6ecd2','#3fc0c4','#d9543f'],button='#e9dfc6',
               ink=pal(K='#070b17',H='#16303f',D='#1c4149',M='#2f7564',L='#93c57c',W='#f6ecd2',S='#b4cbcd',V='#fbf2da',U='#b9cfd0',N='#f6ecd2',O='#b9cfd0',B='#f3e3b0',A='#efa93a',P='#3fc0c4',C='#d9543f'))])
@functools.lru_cache(1)
def _T(): sp=importlib.util.spec_from_file_location('noct_tile',HERE+'/tile.py'); sys.path.insert(0,HERE); m=importlib.util.module_from_spec(sp); sp.loader.exec_module(m); sys.path.remove(HERE); return m
@functools.lru_cache(1)
def index(): return _T().index()
@functools.lru_cache(3)
def repeat(lat,q):
    """one 45 cm repeat in this colourway at q px/cm"""
    c=next(x for x in META['colors'] if x['lat']==lat); I={'G':c['garment'],**c['ink']}; lut=np.stack([hex2rgb(I[k]) for k in _T().KEYS]).astype(np.float32); ix=index(); n=ix.shape[0]; m=int(round(45*q)); out=np.zeros((m,m,3),np.float32)
    if m<n: return cv2.resize(lut[ix],(m,m),interpolation=cv2.INTER_AREA)
    for k in range(3): out[...,k]=cv2.resize(lut[ix][...,k],(m,m),interpolation=cv2.INTER_LINEAR)
    return out
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; T=repeat(c['lat'],pp); m=T.shape[0]; ox,oy=(OX+63,OY-1.2) if panel=='back' else (OX,OY)          # back carries on from the wearer's left side seam
    x=(np.arange(W)+.5)/pp+ox; y=(np.arange(H)+.5)/pp+oy; col=np.floor(x/45).astype(int); xi=np.clip(((x-45*col)*m/45).astype(int),0,m-1)
    for k in np.unique(col):
        s=np.where(col==k)[0]; yi=np.clip((((y-22.5*k)%45)*m/45).astype(int),0,m-1); cv[:,s,:3]=T[yi][:,xi[s]]
    # a hand-pulled screen: the film thins by a breath here and there, and rayon twill shows in it
    n=noise(W,H,3.2*pp,41,3)[...,None]-.5; cv[...,:3]=np.clip(cv[...,:3]*(1+.05*n),0,1)
    if pp>=40: yy,xx=np.mgrid[0:H,0:W].astype(np.float32); cv[...,:3]*=(1-.035*(.5+.5*np.sin((xx+yy)*2*np.pi/(.055*pp*1.414))))[...,None]
    cv[...,3]=1
    return cv.astype(np.float32)
OX,OY=-9.,0.
