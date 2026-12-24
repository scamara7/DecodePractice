import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *; import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='house18_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
A=_mod('arms'); C=_mod('inks').C; G='oversized-tee'; CX=52.
META=dict(id='oversized-tee-18',garment=G,hour='18',name='House Arms',
  line='A full coat of arms for a family that got rich last Tuesday. The crest is a croissant.',
  story='Granted to nobody, in proper heraldic order: an espresso martini, a sneaker on a cushion, a car key and a padel racket, quartered. The helm is a motorcycle helmet, the mantling is gift ribbon, and the supporters are two borzois wearing their watches. The motto means late but surely.',
  technique='Dense machine embroidery on a tatami ground: silk-finish rayon thread painting for the dogs, satin for the charges, couched metallic bullion cord for every edge, on a cut-away backing.',
  print='Front: 38 x 42 cm, centred, top edge 4.5 cm below the collar seam. Back: one 4 cm embroidered croissant at the nape, 3 cm below the collar seam.',
  hero='front',lead=3,crop=('front',44.,33.),
  colors=[dict(lat='66N',name='New Silver',garment='#dfe6ea',swatch=['#17305f','#c22434','#b98a34','#ffffff']),
          dict(lat='23N',name='Sand and Racing Green',garment='#d3b483',swatch=['#1d4a36','#c8481c','#fff1d6','#d9a441']),
          dict(lat='0',name='Ultraviolet Money',garment='#3a1d8f',swatch=['#d61f5a','#ffc21a','#0fa396','#ffffff']),
          dict(lat='23S',name='Forest and Claret',garment='#22382b',swatch=['#7a1c26','#dcb25c','#24487c','#fbf1dc']),
          dict(lat='66S',name='Old Pewter',garment='#141518',swatch=['#c3cad2','#ffffff','#4a4f59','#cf7f2a'])])
MASTER=26
@functools.lru_cache(4)
def piece(what,lat,pp):
    def mk(q):
        if what=='arms': return A.build(q,C[lat])
        return A.croissant(blank(6*q,6*q),q,C[lat],at=(3.,3.),s=.62)
    if pp>MASTER+.5: return mk(pp)
    key=hashlib.md5((open(f'{HERE}/arms.py').read()+repr(C[lat])).encode()).hexdigest()[:10]; f=f'{HERE}/cache/{what}_{lat}_{key}.png'
    if not os.path.exists(f): save(f,mk(MASTER))
    im=load(f); w,h=int(round(im.shape[1]*pp/MASTER)),int(round(im.shape[0]*pp/MASTER)); p=im.copy(); p[...,:3]*=p[...,3:]; p=cv2.resize(p,(w,h),interpolation=cv2.INTER_AREA); a=p[...,3:]; return np.concatenate([np.where(a>1e-3,p[...,:3]/np.maximum(a,1e-3),0),a],-1).clip(0,1).astype(np.float32)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel=='front': return place(cv,piece('arms',c['lat'],pp),CX*pp,(16.6+21.5)*pp)
    if panel=='back': return place(cv,piece('nape',c['lat'],pp),CX*pp,11.*pp)
