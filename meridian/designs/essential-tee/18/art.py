import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util
_k='fitting18_bench'
if _k in sys.modules: B=sys.modules[_k]
else: _s=importlib.util.spec_from_file_location(_k,f'{HERE}/bench.py'); B=importlib.util.module_from_spec(_s); sys.modules[_k]=B; _s.loader.exec_module(B)
G='essential-tee'
META=dict(id='essential-tee-18', garment=G, hour='18', name='First Fitting',
  line='A bespoke dinner jacket, forty hours before it is finished. The tailor has left notes.',
  story='Life size, on the body it is meant for. One side is still raw canvas, the lapel pad-stitched by hand; the other side is only chalk, basting thread and opinion. Turn round and he has one more note about your posture.',
  technique='High-resolution water-based digital print on a white underbase; the basting is finished on every piece with real cotton thread, run by hand through the printed holes.',
  print='Front: full-size jacket, shoulder to hem, lapel peak 16.6 cm down. Back: centre seam, vent and one 54 cm chalk arrow. Sleeves: grain lines, pitch marks and a basted cuff.',
  colors=[dict(lat='66N', name='Morning Grey', garment='#cfd4d6', swatch=['#173a96','#c9b184','#1b2238'], canvas='#cdb78d', lapel='#e2d2ae', pad='#3a2f26', tape='#fbf8ef', chalk='#173a96', baste='#1b2238', head='#c9281f'),
          dict(lat='23N', name='Tobacco Linen', garment='#d9b27a', swatch=['#560d19','#f4ecd8','#20190f'], canvas='#f0e6cf', lapel='#fbf5e6', pad='#8c2a22', tape='#c3a36c', chalk='#560d19', baste='#2a1a10', head='#1f7a6a'),
          dict(lat='0',   name='Smoking Room', garment='#a80f38', swatch=['#fff4ea','#ffcf2e','#d9c08c'], canvas='#d6bd8b', lapel='#ecdab0', pad='#7b1226', tape='#fffaf0', chalk='#fff1ea', baste='#ffd23a', baste2='#8a0f2c', head='#17b3c4'),
          dict(lat='23S', name='Billiard Green', garment='#26392c', swatch=['#f3e3c4','#f08a3c','#a98d62'], canvas='#a68a5e', lapel='#c4a97b', pad='#2c2218', tape='#efe3c8', chalk='#f3e6cd', baste='#f4893a', baste2='#1d3a2c', head='#f2c230'),
          dict(lat='66S', name='Midnight Blue', garment='#0f1422', swatch=['#eef0f2','#c8b286','#ffffff'], canvas='#b9a478', lapel='#d8c69e', pad='#2b2a2e', tape='#f7f3e8', chalk='#e9edf2', baste='#ffffff', head='#d2231e')],
  hero='front', lead=4, crop=('front',20,16))
def _dye(L,h,w,H,gain=1.,g=1.):
    L=cv2.resize(L,(w,H),interpolation=cv2.INTER_AREA if w<L.shape[1] else cv2.INTER_CUBIC).astype(np.float32)/255; return np.dstack([np.clip(hex2rgb(h)*np.clip(L[...,:1]*1.7,0,1.7)*gain,0,1),np.clip(L[...,1],0,1)**g]).astype(np.float32)
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; dark=hex2rgb(c['garment']).mean()<.45
    on=np.zeros((H,W,1),np.float32)
    for n,L in B.passes(panel):
        d=_dye(L,c[n],W,H,g=1. if n!='chalk' else (.82 if dark else .40))
        if n in ('canvas','lapel','tape'): on=np.maximum(on,d[...,3:])
        if n=='baste' and c.get('baste2'): d[...,:3]=d[...,:3]*(1-on)+_dye(L,c['baste2'],W,H)[...,:3]*on          # the same hand, a second reel: thread that shows on canvas
        cv=over(cv,d)
    if panel=='front': cv[...,3]*=1-st.zone(G,panel,'trim',pp)          # the rib stays a T-shirt
    P=max(pp,30.)
    def drop(im,q,x,y,rot=0): k=pp/q; return place(cv,im if abs(k-1)<1e-3 else resize(im,max(1,round(im.shape[1]*k)),max(1,round(im.shape[0]*k))),x*pp,y*pp,rot=rot)
    if panel=='front':
        cv=drop(B.tab(P,dark),60.,51.6,30.6,-7); cv=drop(B.pin(P,5.4,c['head'],62,(.36,.60)),P,51.4,26.7); cv=drop(B.pin(P,6.2,c['head'],-58,(.40,.66)),P,39.8,57.4); cv=drop(B.pin(P,5.6,c['head'],20,(.42,.62)),P,24.4,8.6)
    else: cv=drop(B.pin(P,6.2,c['head'],74,(.40,.62)),P,39.8,49.0)
    return cv
