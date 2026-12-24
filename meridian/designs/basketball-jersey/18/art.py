import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools, hashlib, json, math
def _mod(n):
    k='mh18_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
A=_mod('aran'); X=_mod('extras'); G='basketball-jersey'
def CR(felt,border,ball='#d9622b',text='#efe6d2',**q): return {**dict(felt=felt,border=border,wood='#c98a45',grip=border,string='#efe6d2',ball=ball,line='#1a1414',stave='#e3b877',stave2='#d6a45f',hoop='#a56a35',text=text),**q}
META=dict(id='basketball-jersey-18', garment=G, hour='18', name="Members' Hoops", hero='front', lead=0, crop=('front',36.0,17.0),
  line='A country-club cricket vest that turned out to be a basketball jersey. The ball is in the cables.',
  story='An aran vest, stripes, crest and all, knitted for a club with twelve members. Look at the front again: the cables swing out of their columns and close into a basketball. On the back the 12 is only a change of yarn, so the cables run straight through it. A moth got in at the hem; somebody mended it in the wrong wool.',
  technique='Full-coverage photographic sublimation of a stitch-by-stitch knitted artwork on heavy matte mesh, neck, arm and hem ribs included; felt crest and the darn are sewn on in thread.',
  print='All over, front and back, edge to edge. Basketball 33 cm across, centred 48 cm down. Crest 7.4 cm on the left chest. Back number 30 cm tall. Darn 3 cm, right hem.',
  colors=[
   dict(lat='66N',name='First Eleven',garment='#e9e4d6',swatch=['#1d2c56','#8c2230'],sheen=.25,inside='#cfc8b6',wool='#efe9db',a='#1d2c56',b='#a02a35',ball='#cf9159',darn='#3f9a78',crest=CR('#1b2747','#8c2230')),
   dict(lat='23N',name='Pavilion Tea',garment='#c99a63',swatch=['#fbf0d8','#5a2417'],sheen=.25,inside='#9c7447',wool='#cf9f67',a='#fdf3dd',b='#5a2417',ball='#a8622f',darn='#5d8fc4',crest=CR('#5a2417','#fbf0d8',ball='#e0762f',grip='#8c2230')),
   dict(lat='0',name='New Balls Please',garment='#d3dc2c',swatch=['#ffffff','#14315e'],sheen=.25,inside='#9ca61e',wool='#d9e22e',a='#14315e',b='#fbfaf0',ball='#a9bd1c',darn='#ef5fa0',crest=CR('#14315e','#fbfaf0',grip='#c8322f')),
   dict(lat='23S',name='Groundsman',garment='#24503a',swatch=['#c9d6a0','#0f2a1e'],sheen=.25,inside='#173627',wool='#2a5c43',a='#c9d3a2',b='#7f9f5c',ball='#1b4430',darn='#e0592f',crest=CR('#122a1f','#c9a24a',grip='#7c2230')),
   dict(lat='66S',name='After the Bar Shuts',garment='#2f3138',swatch=['#ece2cc','#9c2433'],sheen=.25,inside='#1c1d22',wool='#363942',a='#efe5cf',b='#a3283a',ball='#8f4a2a',darn='#e6b32e',crest=CR('#7a1c2b','#ece2cc',grip='#1d2230',ball='#e0702c'))])
SPOT=dict(crest=(45.9,24.8,7.4),darn=(44.6,73.6,3.6))
@functools.lru_cache(16)
def sewn(kind,key,q):
    c=json.loads(key); f=f'{HERE}/cache/{kind}_{hashlib.md5((key+str(q)+open(HERE+"/extras.py").read()).encode()).hexdigest()[:10]}.npz'
    if os.path.exists(f): return np.load(f)['i'].astype(np.float32)/255
    im=X.crest(q,dict(crest=c)) if kind=='crest' else X.darn(q,c); np.savez(f,i=(np.clip(im,0,1)*255).astype(np.uint8)); return im
def rs4(im,n):
    a=im.copy(); a[...,:3]*=a[...,3:]; a=cv2.resize(a,n,interpolation=cv2.INTER_AREA); a[...,:3]/=np.maximum(a[...,3:],1e-4); return a
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    L,W=A.passes(panel,pp); g=2.2; f=lambda h: np.maximum(hex2rgb(h),.012)**g; w=f(c['wool']); col=w+W[...,:1]*(f(c['a'])-w)+W[...,1:2]*(f(c['b'])-w)+W[...,2:3]*(f(c['ball'])-w)
    lu=(col@np.float32([.3,.59,.11]))[...,None]; gain=c.get('gain',1.12); v=np.power(np.maximum(L[...,None]*gain,1e-4),1.0-.22*np.clip(lu,0,1))   # pale wool passes light on, so its shade is softer
    x=col*v; x=np.where(x>.72,.72+.28*(1-np.exp(-(x-.72)/.28)),x); cv=np.dstack([np.clip(x,0,1)**(1/g),np.ones(L.shape,np.float32)]).astype(np.float32)
    if panel=='front':
        for k,val in (('crest',c['crest']),('darn',c['darn'])):
            x,y,s=SPOT[k]; q=60 if pp<=50 else pp*1.0; im=sewn(k,json.dumps(val),q); s0=8.0 if k=='crest' else 3.0; r=s/s0*pp/q; cv=place(cv,rs4(im,(max(2,round(im.shape[1]*r)),max(2,round(im.shape[0]*r)))),x*pp,y*pp)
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
