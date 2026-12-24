import sys,os; import cv2, numpy as np; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import studio as st; m=st.load_design('wide-leg-pants/18'); G='wide-leg-pants'; v=sys.argv[1]; pp=int(sys.argv[2]); o=[]
for c in m.META['colors']:
    if len(sys.argv)>3 and c['lat'] not in sys.argv[3:]: continue
    A={v:st.render(m,v,c,pp)}; i=st.mockup(G,v,A,c); a=st.on if 0 else i; ys,xs=np.where(np.abs(i[...,:3]-i[2,2,:3]).sum(-1)>.05); o.append(i[ys.min()-10:ys.max()+10,xs.min()-10:xs.max()+10,:3])
H=1000 if len(o)>2 else 1500; o=[cv2.resize(i,(int(i.shape[1]*H/i.shape[0]),H),interpolation=cv2.INTER_AREA) for i in o]; o=np.hstack(o); save('cache/v.png',np.clip(o,0,1)); print(o.shape)
