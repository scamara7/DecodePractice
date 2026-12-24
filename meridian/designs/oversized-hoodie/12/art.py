import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, importlib.util, functools
def _mod(n):
    k='oh12_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
paint=_mod('paint'); G='oversized-hoodie'
def inks(steel,gold,blue,ruby,plate,zipp,lining,tape): return dict(steel=steel,gold=gold,blue=blue,ruby=ruby,plate=plate,zip=zipp,cloth='#ffffff',lining=lining,tape=tape)
META=dict(id='oversized-hoodie-12', garment=G, hour='12', name='Open Heart', hero='front', lead=2, crop=('front',80.5,17),
  line='Unzip it and there is no chest. The ribs are watch bridges and the heart is a balance wheel.',
  story='A heavy silver zip runs open from neck to pocket and the cloth falls back on its own lining. Inside, a steel rib vault is screwed to a jewelled sternum over a running gear train, and the balance beats on the left, where a heart does. Turn around: the twelve-sided window in the back sits exactly behind it.',
  technique='Photoreal 3D artwork, full-colour digital print with a white underbase under metal and lining only; the outer folds are a transparent shadow printed straight on to the fleece.',
  print='Front: 45 x 75 cm, from the shoulder and neck seam to the hem rib, centred, printed across the pocket. Back: 17 cm twelve-sided window, centred 6 cm left of the spine, 27 cm down, directly behind the balance on the front.',
  colors=[
    dict(lat='66N',name='Cold Open',garment='#d5dce0',swatch=['#c3ccd4','#274a86','#8ea6b8'],ink=inks('#e9eef5','#cfd6de','#2a55b0','#c01c34','#4d5c70','#eef2f6','#6f8ba3','#33475c'),glow='#9fc6ff',glowk=.35,deep=.22,exp=.12,shadow='#1a2734',sha=1.1),
    dict(lat='23N',name='Tobacco and Gilt',garment='#c39a62',swatch=['#e0a94a','#5a2b16','#f0dcb4'],ink=inks('#f0c06a','#ffd592','#5a3ac0','#b3122a','#5a3a1e','#f3d9a0','#a04a2a','#2a140b'),glow='#ffb35a',glowk=.6,deep=.20,exp=.08,shadow='#2a1405'),
    dict(lat='0',name='Arterial',garment='#c4141d',swatch=['#dfe3e8','#e9a93c','#120608'],ink=inks('#eceef2','#f5b545','#3a5cc8','#ff1f38','#3a1214','#f4f5f7','#63525a','#181012'),glow='#ff8a3c',glowk=.9,deep=.22,exp=.15,shadow='#200003'),
    dict(lat='23S',name='Moss and Blush',garment='#3f4a33',swatch=['#eeb2b0','#e0a088','#cfd0c4'],ink=inks('#d6d3c9','#f0b096','#8a3550','#a50f2e','#3b3a30','#e9c0aa','#e39c9d','#8c4c52'),glow='#ff9f86',glowk=.6,deep=.22,exp=.1,shadow='#080b05',sheenk=.10,hicol='#c8d0a8'),
    dict(lat='66S',name='Blackout',garment='#101113',swatch=['#d6dade','#ff9a2e','#3a3d43'],ink=inks('#cfd5dc','#ffc163','#28469c','#e0142c','#2c2e34','#f2f4f6','#8d939c','#24262b'),glow='#ff8f28',glowk=1.7,deep=.18,exp=.1,sheenk=.26,hicol='#aab2bd')])
NP=1344
@functools.lru_cache(16)
def pic(part,lat,W): return paint.paint(part,W,next(c for c in META['colors'] if c['lat']==lat))
def art(panel,c,pp):
    if panel not in('front','back'): return None
    cv=st.canvas(G,panel,pp); fw=paint.FW[panel]; B=paint.best(panel); W=int(round(fw*pp)); N=min(B,NP if panel=='front' else 640) if W<=NP*1.02 and pp<=24.5 else min(B,2800); im=pic(panel,c['lat'],N); p=im.copy(); p[...,:3]*=p[...,3:]; H=int(round(W*im.shape[0]/im.shape[1])); p=cv2.resize(p,(W,H),interpolation=cv2.INTER_AREA if W<N else cv2.INTER_LANCZOS4); p=p+.4*(p-cv2.GaussianBlur(p,(0,0),max(.7,.7*W/N))); p=p.clip(0,1); p[...,:3]/=np.maximum(p[...,3:],1e-3); p=p.clip(0,1).astype(np.float32)
    if panel=='front': return place(cv,p,82*pp,37*pp)
    cx,cy=(82-6.1)*pp,27.0*pp; m=np.zeros(cv.shape[:2],np.float32); place_=np.zeros((*m.shape,4),np.float32); place_=place(place_,p,cx,cy); a=place_[...,3]; s=np.clip(blur(np.roll(np.roll(a,int(.35*pp),0),int(.2*pp),1),.5*pp)*.75+blur(np.roll(a,int(.9*pp),0),1.4*pp)*.35,0,.9)
    cv=over(cv,ink(s,c.get('shadow','#000000')),0,0); return over(cv,place_,0,0)
