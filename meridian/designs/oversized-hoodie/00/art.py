import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import light as Lt, brand
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='ohd00_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
G='oversized-hoodie'; CX,TOP,SC=83.0,14.6,.80      # sign: 38 cm wide, posts planted in the hem rib
WHITE='#fff0cf'
C={ # night colourways light themselves; daylight ones are switched off, sun-faded, and one has been snowed on
 '66N':dict(fob=dict(plastic='#b3322c',foil='#fff6e2'),garment='#dfe6ea',day=True,snow=True,rust=.45,amb=(.62,.70,.84),swatch=['#1f3f6e','#b3322c','#f2ead6'],paint=dict(post='#5b6670',arrow='#c23b2e',trim='#dfe3e2',blade='#1f3f6e',tiles=['#f0e7d2','#c23b2e'],letter='#1b2c49',pool='#5fa3b8',tv='#f0e7d2',tvc=['#c23b2e','#1f3f6e','#2d7f8c'],tvb='#1b2c49',vac='#1f3f6e',board='#8d9aa3',script='#b3322c',face='#f6efdd',faceside='#1b2c49',red='#b01f1c'),neon=dict(script='#ff5a48',the='#e8f2ff',rim='#cfe4f2',motel='#e9eef2',diver='#fdf4e6',suit='#ff4a3c',wave='#d3f0ff',vac='#ffd9c8',no='#cfd6da',burst='#ffe2a0',bulb='#ffe9c0',plexi='#fbf8ee')),
 '23N':dict(fob=dict(plastic='#1c7f7a',foil='#ffeec4'),garment='#d9b987',day=True,rust=.95,amb=(.98,.86,.66),swatch=['#1f8a86','#d4552f','#f5e6c4'],paint=dict(post='#7d5a3f',arrow='#e0a02c',trim='#efe0bd',blade='#d4552f',tiles=['#f5e6c4','#1f8a86'],letter='#4a2114',pool='#2f9c98',tv='#4a2114',tvc=['#f0b43c','#f5e6c4','#e2694a'],tvb='#f5e6c4',vac='#4a2114',board='#8a6a4a',script='#167672',face='#f8ebcb',faceside='#4a2114',red='#b5301a'),neon=dict(script='#ff7a50',the='#fff0d8',rim='#ffd9a8',motel='#fff0d8',diver='#fff3dc',suit='#ff6a48',wave='#d8fff6',vac='#ffb090',no='#d8cdb8',burst='#ffdf90',bulb='#ffe0a0',plexi='#fff5da')),
 '0':dict(fob=dict(plastic='#d61f4a',foil='#fff3d6'),garment='#0a8fa8',rust=.4,amb=(.10,.17,.21),spillk=1.,halo=.05,swatch=['#ff3d6e','#ffc62e','#101a3c'],paint=dict(post='#2a3a55',arrow='#f0a81e',trim='#e8e2cf',blade='#141f4a',tiles=['#c81f44','#b01a3c'],letter='#fff4dc',pool='#101a3c',tv='#101a3c',tvc=['#ff5a7a','#ffc62e','#58e0e6'],tvb='#fff4dc',vac='#101a3c',board='#33415f',script='#141f4a',face='#e9dfc8',faceside='#5a1030',red='#d3123a'),neon=dict(script='#ff2f62',the='#ffd23c',rim='#ffc02a',motel='#ff4a64',diver='#ffe9c4',suit='#ff2f62',wave='#4fe6ff',vac='#ff3038',no='#ff3038',burst='#ffd23c',bulb='#ffb648',plexi=WHITE)),
 '23S':dict(fob=dict(plastic='#d9761e',foil='#3a120c'),garment='#4b1f1b',rust=.7,amb=(.17,.11,.09),halo=.09,swatch=['#ff7a2a','#e8c9a0','#1f5a52'],paint=dict(post='#5a4034',arrow='#c9962e',trim='#e6cfa4',blade='#1f5a52',tiles=['#a83a18','#7a2410'],letter='#ffe9c0',pool='#16403c',tv='#e6cfa4',tvc=['#b8431f','#1f5a52','#8a5a14'],tvb='#35120d',vac='#26100d',board='#6a5240',script='#16403c',face='#efd9b0',faceside='#6a2412',red='#b02a12'),neon=dict(script='#ff6a1f',the='#ffe0a0',rim='#5fe0b8',motel='#ff9a3a',diver='#ffe2b0',suit='#ff5a28',wave='#5fe0b8',vac='#ff4a20',no='#ff4a20',burst='#ffb03a',bulb='#ffac48',plexi='#ffe9bd')),
 '66S':dict(fob=dict(plastic='#d61f5c',foil='#fff0e0'),garment='#0e0e11',rust=.55,amb=(.07,.09,.14),halo=.13,swatch=['#ff2f7e','#4fd8ff','#ffd07a'],paint=dict(post='#46505c',arrow='#c42a34',trim='#cfd6d6',blade='#12646e',tiles=['#e9e0c8','#d8455c'],letter='#141a26',pool='#14304a',tv='#e9e0c8',tvc=['#d02c3c','#12646e','#c07a10'],tvb='#141a26',vac='#161a24',board='#59636b',script='#5c1836',face='#ead9d4',faceside='#2a0c1c',red='#c81a2a'),neon=dict(script='#ff2a74',the='#7fe6ff',rim='#45d4ff',motel='#ff5a4a',diver='#fff0d6',suit='#ff2a74',wave='#45d4ff',vac='#ff3428',no='#ff3428',burst='#ffc24a',bulb='#ffb04a',plexi=WHITE))}
META=dict(id='oversized-hoodie-00', garment=G, hour='00', name='Checkout Is Noon',
  line='A 1950s motel sign at 2 a.m. with vacancy. The house rule is on the letter board.',
  story='A roadside motel sign, bent in glass and bolted to painted steel, standing on the hem of your hoodie. A diver goes in at the pool, one letter of MOTEL has given up, and the letter board says when the night is over. The room key is on the front.',
  technique='Full-colour water-based digital print over a white underbase; neon halo printed without underbase so it sinks into the fleece. Daylight colourways carry no glow at all: glass off, paint faded.',
  print='Back: 38 x 56 cm, centred, top edge 12 cm below the neck seam, posts running into the hem rib. Front: 11 cm key and fob at left chest.',
  hero='back', lead=4, crop=('back',64.5,39.5),
  colors=[dict(lat=k,name=n,**C[k]) for k,n in (('66N','Closed for Snow'),('23N','High Desert'),('0','Deep End'),('23S','Red Dirt'),('66S','Two A.M.'))])
LO,HI=26,72
def _cache(name,f,key):
    p=f'{HERE}/cache/{name}.npz'
    if os.path.exists(p):
        z=np.load(p)
        if str(z['key'])==key: return z['im'].astype(np.float32)/65535
    im=f(); np.savez(p,key=key,im=(np.clip(im,0,1)*65535).astype(np.uint16)); return im
def _key(n,c): return hashlib.md5((open(f'{HERE}/{n}.py').read()+repr({k:v for k,v in sorted(c.items()) if k not in('name','swatch')})).encode()).hexdigest()[:12]
def _night(c,pp):
    s=_mod('sign'); im,E=s.finish(c,pp); H,W=im.shape[:2]; m=int(6*pp); out=np.zeros((H+2*m,W+2*m,4),np.float32)
    if not c.get('day'):
        q=10; e=np.pad(E,((6*q,)*2,(6*q,)*2,(0,0))); e=cv2.GaussianBlur(e,(0,0),1.6*q)*.9+cv2.GaussianBlur(e,(0,0),3.6*q)*.55; yy,xx=np.mgrid[0:e.shape[0],0:e.shape[1]]/q; e*=(smoothstep(0,5,xx)*smoothstep(0,5,W/pp+12-xx)*smoothstep(0,5,yy)*smoothstep(0,5,H/pp+12-yy))[...,None]
        e=cv2.resize(e.astype(np.float32),(W+2*m,H+2*m),interpolation=cv2.INTER_CUBIC).clip(0)*c.get('halo',.16)*3; out=Lt.emit(e,c['garment'])
    return over(out,im,m,m)
@functools.lru_cache(4)
def picture(lat,pp): return _cache(f'sign_{lat}_{pp}',lambda:_night(C[lat],pp),_key('sign',C[lat]))
@functools.lru_cache(4)
def fob(lat,pp): return _cache(f'fob_{lat}_{pp}',lambda:_mod('fob').fob(C[lat],pp),_key('fob',C[lat]['fob']))
def art(panel,c,pp):
    lat=c['lat']
    if panel=='back':
        cv=st.canvas(G,panel,pp); src=LO if pp*SC<=LO*1.15 else HI; im=picture(lat,src); k=pp*SC/src; a=resize(im,im.shape[1]*k,im.shape[0]*k); return over(cv,a,(CX-30*SC)*pp,(TOP-6*SC)*pp)
    if panel=='front' and os.path.exists(f'{HERE}/fob.py'):
        cv=st.canvas(G,panel,pp); im=fob(lat,120); k=pp/120; return place(cv,resize(im,im.shape[1]*k,im.shape[0]*k),95.0*pp,29.5*pp)
    return None
