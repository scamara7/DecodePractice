"""profile pictures, 1080 x 1080: the symbol on garnet, on soot in lume, on limestone"""
import sys,os,json,re,cv2,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); S=os.path.dirname(H); sys.path[:0]=[S]
import atelier.three as T
hx=lambda c: np.array([int(c[i:i+2],16) for i in (1,3,5)],np.float32)
m=json.load(open(S+'/brand/logo/marks.json'))['symbol']; g=T.outline_svg(m['d'],'evenodd'); b=g.bounds; N=1080; ss=4; k=N*ss*.64/(b[3]-b[1]); ox=N*ss/2-(b[0]+b[2])/2*k; oy=N*ss*.495+(b[1]+b[3])/2*k
M=np.zeros((N*ss,N*ss),np.uint8); P=[np.round((np.array(r.coords)[:,:2]*[k,-k]+[ox,oy])*16).astype(np.int32) for q in getattr(g,'geoms',[g]) for r in [q.exterior,*q.interiors]]; cv2.fillPoly(M,P,255,cv2.LINE_AA,4); M=cv2.resize(M,(N,N),interpolation=cv2.INTER_AREA).astype(np.float32)[...,None]/255
for n,bg,fg in (('garnet','#4A0714','#DADCD8'),('night','#111214','#C9F2CF'),('stone','#DADCD8','#14161A')): cv2.imwrite(f'{H}/dist/img/avatar-{n}.png',(hx(bg)*(1-M)+hx(fg)*M).astype(np.uint8)[...,::-1])
