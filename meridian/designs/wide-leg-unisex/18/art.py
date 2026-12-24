import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='scrap18_'+n
    if k in sys.modules: return sys.modules[k]
    s=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(s); sys.modules[k]=m; s.loader.exec_module(m); return m
Q=_mod('quilt'); G='wide-leg-unisex'
META=dict(id='wide-leg-unisex-18', garment=G, hour='18', name='Scrap Room',
  line='Everything the mill threw away, sewn back together by someone who refused to.',
  story='Thirty-odd offcuts per side: madras, seersucker, houndstooth, corduroy, foulard silk, one garden and one piece of old racing sail that still wears its number. Edges are left raw and stitched down where you can see it, and the thin places are mended with sashiko in the wrong colour on purpose.',
  technique='Cut-and-sew patchwork of deadstock woven cloth on a cotton drill base; raw edges, 3 mm visible topstitch, hand sashiko mending, one stencilled sailcloth panel.',
  print='All over, front and back, no two legs alike; the 23 x 31 cm sail panel sits on the thigh, wearer\'s left in three colorways and right in two. If printed: all-over sublimation or digital pigment at 300 dpi.',
  hero='front', lead=1, crop=('front',44.5,29.0),
  colors=Q.COLORS)
def art(panel,c,pp):
    if panel not in('front','back'): return None
    W,H=st.size(G,panel,pp); key=hashlib.md5(b''.join(open(f'{HERE}/{n}.py','rb').read() for n in('quilt','mill'))).hexdigest()[:8]; f=f"{HERE}/cache/{panel}_{c['lat']}_{W}_{key}.jpg"
    if pp<=32 and os.path.exists(f): im=cv2.imread(f)[...,::-1].astype(np.float32)/255
    else:
        im=Q.sew(panel,c,W,H,pp)
        if pp<=32: cv2.imwrite(f,(im[...,::-1]*255+.5).astype(np.uint8),[1,97])
    return np.dstack([im,(1-st.zone(G,panel,'trim',pp))]).clip(0,1).astype(np.float32)
