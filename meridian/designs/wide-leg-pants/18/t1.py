import sys,os; os.environ['OMP_NUM_THREADS']='1'; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import knit, time
t=time.time(); L,W=knit.body('front',48,70,86); print(L.shape,L.max(),L.mean(),W.max(),time.time()-t)
C=np.stack([hex2rgb(c)**2.2 for c in ('#1d3b2f','#e9b7c0','#e8dcc0','#c8322b')]); g=np.clip(1-W.sum(-1),0,1); c=g[...,None]*C[0]+W@C[1:].astype(np.float32)
o=np.clip(c*np.exp(np.log(np.maximum(L,1e-3))[...,None]*(1-.42*c)/(1-.42*.35)),0,1)**(1/2.2); save('cache/t.png',o[:,300:1700].astype(np.float32))
