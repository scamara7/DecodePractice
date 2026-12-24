"""renders every figure once, at 100 px per printed cm, into cache/. python3 build.py [names]"""
import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
from figs import *
SC=.80
for k in sys.argv[1:] or ALL:
    f=ALL[k](100*SC); f.render(lpcm=8.6*SC,light=True); b=lambda m:(np.clip(m,0,1)*255+.5).astype(np.uint8); np.savez_compressed(f'{HERE}/cache/fig_{k}.npz',ink=b(f.ink),light=b(f.inkL),rim=b(f.ol*f.sil),sil=b(f.sil),wash=b(f.sil*(f.wash==2)),stars=np.array(f.stars,float),links=np.array(f.links)); print(k,flush=True)
