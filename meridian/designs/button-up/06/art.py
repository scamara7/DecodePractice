import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import thread as T
import studio as st, importlib.util, functools, math
def _mod(n):
    k='pc06_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sys.modules.setdefault(n,m); sp.loader.exec_module(m); return m
K=_mod('kit'); A=_mod('logos'); G='button-up'; CX=52.
def P(k,w,r,y,b,p,g,**q): return dict(k=k,w=w,r=r,y=y,b=b,p=p,g=g,**q)
META=dict(id='button-up-06', garment=G, hour='06', name='Pit Crew', hero='back', lead=2, crop=('front',53.0,33.0),
  line='A racing team sponsored entirely by things that waste your time.',
  story='Fourteen sponsors, none of them in a hurry: an airline called Late, a fuel company run by a snail, an oil brand called Tomorrow. Each logo was drawn from nothing and sewn as its own patch. On the back the team name is the car, up on a trolley jack with one wheel to go, and the note underneath says when we will get to you.',
  technique='Cut and sewn in two tones of light woven cotton with corded piping. Merrow-edged twill patches in satin and tatami stitch; TOMORROW OIL and the whole back in hand-guided chain stitch with satin outlines.',
  print='Front: 12 patches from 9.5 to 18 cm and a 48 cm chain-stitched TOMORROW across the placket. Back: 48 x 60 cm chain stitch, top edge 12 cm below the collar, plus one patch on the back of each sleeve.',
  colors=[
   dict(lat='66N',name='Cold Start',garment='#e6ebea',swatch=['#1f3f86','#e2492b','#f1b52f'],zones=dict(collar='#1f3f86',cuffs='#1f3f86'),button='#1f3f86',yk='#1f3f86',pi='#e2492b',
     **P('#172038','#f7f2e4','#dd3f24','#f2b530','#2a6fb0','#9dbb96','#7f8aa0',s='#dd3f24',so='#172038',m='#1f3f86',mo='#dd3f24',t='#20263a',jk='#dd3f24',j='#aab4c2',jd='#39435c',l='#1f3f86')),
   dict(lat='23N',name='Pink Slip',garment='#eeb1ae',swatch=['#6a1526','#f6ead2','#2f7f78'],zones=dict(collar='#6a1526',cuffs='#6a1526'),button='#f6ead2',yk='#6a1526',pi='#f6ead2',
     **P('#4a0f1c','#f9efda','#c8322f','#f0b844','#2f7f78','#e79a8c','#a8797a',s='#6a1526',so='#f9efda',m='#c8322f',mo='#4a0f1c',t='#4a0f1c',jk='#2f7f78',j='#f3dcc0',jd='#8a3a44',l='#6a1526')),
   dict(lat='0',name='Red Mist',garment='#d8301c',swatch=['#f6ead0','#14233f','#ffc02e'],zones=dict(collar='#f6ead0',cuffs='#f6ead0'),button='#14233f',yk='#f6ead0',pi='#14233f',
     **P('#14203a','#faf0da','#e23a20','#ffc02e','#1f7fae','#8cc0a0','#7a86a0',s='#faf0da',so='#14203a',m='#ffc02e',mo='#14203a',t='#14203a',jk='#1f7fae',j='#dfe2e2',jd='#54607a',l='#faf0da')),
   dict(lat='23S',name='Barn Find',garment='#2c4a38',swatch=['#e3b45c','#d9622b','#f2e6c8'],zones=dict(collar='#d9b779',cuffs='#d9b779'),button='#3a2416',yk='#d9b779',pi='#d9622b',
     **P('#2a1c14','#f2e6c8','#c9502a','#e8ae3c','#3f7f78','#a9b36c','#8d7d68',s='#f2e6c8',so='#c9502a',m='#e8ae3c',mo='#2a1c14',t='#2a1c14',jk='#c9502a',j='#d8cbb0',jd='#6b5a48',l='#f2e6c8')),
   dict(lat='66S',name='Night Stint',garment='#17181b',swatch=['#c9f04a','#f2f0e6','#8f6fe0'],zones=dict(collar='#2b2d33',cuffs='#c9f04a'),button='#c9f04a',yk='#2b2d33',pi='#c9f04a',
     **P('#17181d','#f2f0e6','#ff5a3c','#c9f04a','#7a63d8','#e7a0c8','#6d727e',s='#c9f04a',so='#7a63d8',m='#f2f0e6',mo='#ff5a3c',t='#5b606c',jk='#ff5a3c',j='#cdd2da',jd='#4a4e58',l='#c9f04a'))])
# name, x, y, turn
FRONT=[('noon',37.2,25.2,0),('buffer_',64.6,25.4,0),('tyre',34.4,40.8,0),('coffee',45.2,43.2,0),('late',62.9,38.4,0),('snooze',62.6,48.9,-3),
       ('tomorrow',52.4,60.6,-5),('sock',45.6,75.2,8),('maps',31.7,74.4,-4),('rain',63.6,74.8,0),('pot',75.2,72.4,4),('snail',12.4,28.2,43),('hold',91.4,28.4,-43)]
BACK=[('word',52,28.4,-7),('pit',50.7,51.4,0),('script',52,61.6,0),('sorry',52,72.8,0),('roundel',12.4,28.2,43),('traffic',91.2,28.2,-43)]
def half(L):
    """the same stitches at half size, for small pictures"""
    o=[]
    for r,im,(x,y),(H,W) in L:
        px,py=x%2,y%2; a=np.pad(im.astype(np.float32),((py,(im.shape[0]+py)%2),(px,(im.shape[1]+px)%2),(0,0))); a[...,:3]*=a[...,3:]/65535; a=cv2.resize(a,(a.shape[1]//2,a.shape[0]//2),interpolation=cv2.INTER_AREA); a[...,:3]*=65535/np.maximum(a[...,3:],1); o.append((r,np.clip(a,0,65535).astype(np.uint16),((x-px)//2,(y-py)//2),((H+1)//2,(W+1)//2)))
    return o
@functools.lru_cache(4)
def stitched(name,rot,q):
    f=f'{HERE}/cache/{name}_{rot}_{q}.npz'
    if os.path.exists(f):
        z=np.load(f,allow_pickle=True); return [(r,z[f'i{i}'],xy,sh) for i,(r,xy,sh) in enumerate(z['meta'])]
    L=half(stitched(name,rot,30)) if q==15 else K.pack(getattr(A,name)(q,rot)); m=np.empty(len(L),object)
    for i,l in enumerate(L): m[i]=(l[0],l[2],l[3])
    np.savez(f,meta=m,**{f'i{i}':l[1] for i,l in enumerate(L)}); return L
def piece(name,rot,c,pp):
    q=15 if pp<=15 else 30 if pp<=30 else int(math.ceil(pp)); im=K.compose(stitched(name,rot,q),c); h,w=im.shape[:2]; n=(max(1,round(w*pp/q)),max(1,round(h*pp/q)))
    if n==(w,h): return im
    im[...,:3]*=im[...,3:]; im=cv2.resize(im,n,interpolation=cv2.INTER_AREA); im[...,:3]/=np.maximum(im[...,3:],1e-4); im[...,:3]=np.clip(im[...,:3]+.4*(im[...,:3]-cv2.GaussianBlur(im[...,:3],(0,0),.8)),0,1); return im
YOKE=dict(front=[[(20,21.5),(27.6,24.6),(49.2,34.4),(52,35.0),(54.8,34.4),(76.4,24.6),(84,21.5)],30],back=[[(20,20.5),(27.6,19.0),(45,14.6),(52,14.0),(59,14.6),(76.4,19.0),(84,20.5)],30])
def panelled(panel,c,pp,cv):
    """the yoke as a second cloth: cut to a soft chevron, corded piping in the seam, a row of topstitching under it"""
    H,W=cv.shape[:2]; pts=np.float32(YOKE[panel][0]); d='M%.2f %.2f'%tuple(pts[0])+''.join(' L%.2f %.2f'%tuple(p) for p in pts[1:]); body=1-smoothstep(.42,.58,blur(st.zone(G,panel,'sleeves',pp),.4*pp))
    m=path_mask(d+' V-2 H20Z',W,H,viewbox=(0,0,W/pp,H/pp))*body; over(cv,ink(m,c['yk']))
    x0,y0,x1,y1=int(19*pp),int((pts[:,1].min()-1)*pp),int(85*pp),int((pts[:,1].max()+2)*pp); o=np.float32([x0/pp,y0/pp]); w,h=x1-x0,y1-y0; D=lambda dy: 'M'+' L'.join('%.3f %.3f'%tuple(p-o+[0,dy]) for p in pts); kw=dict(stitch_mm=2.6,gap_mm=1.0,thread_mm=.4,wander=.2)
    for a in (T.running_stitch(D(.65),c['pi'],w,h,pp,**kw),T.zigzag(D(0),c['pi'],w,h,pp,3.4,.44,.42,raise_mm=1.2)): a[...,3]*=body[y0:y1,x0:x1]; over(cv,a,x0,y0)
    return cv
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    cv=panelled(panel,c,pp,st.canvas(G,panel,pp))
    for n,x,y,r in (FRONT if panel=='front' else BACK): im=piece(n,r,c,pp); place(cv,im,x*pp,y*pp)
    return cv

import hashlib,glob; _SRC=''.join(open(f).read() for f in sorted(glob.glob(HERE+'/*.py')))     # read once, with the code that draws
_draw=art
def art(panel,c,pp):
    """catalogue sizes are drawn once and kept"""
    if pp>26: return _draw(panel,c,pp)
    k=hashlib.md5((_SRC+repr(sorted(c.items(),key=str))+panel+f'{pp:g}').encode()).hexdigest()[:14]; f=f"{HERE}/cache/done_{panel}_{c['lat']}_{pp:g}_{k}.png"
    if os.path.exists(f): return load(f)
    a=_draw(panel,c,pp)
    if a is None: return None
    for o in glob.glob(f"{HERE}/cache/done_{panel}_{c['lat']}_{pp:g}_*.png"): os.remove(o)
    b=(np.clip(a,0,1)*255+.5).astype(np.uint8); cv2.imwrite(f,cv2.cvtColor(b,cv2.COLOR_RGBA2BGRA),[cv2.IMWRITE_PNG_COMPRESSION,1]); return np.asarray(a,np.float32)
