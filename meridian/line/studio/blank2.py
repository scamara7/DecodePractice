"""the back of the jersey long sleeve: its own front turned over, with the nape of the sweater, reworked in jersey"""
import sys
import cv2,numpy as np
from blank import *
def rd(f): return cv2.imread(D+f,cv2.IMREAD_UNCHANGED).astype(np.float32)
def top(a): return np.argmax(a[...,3]>128,0).astype(np.float32)
def graft(a,b,m,s=60,ring=(.08,.6),cap=14):
    """b into a under mask m; the light of b is bent until it meets the light of a at the rim"""
    E=lambda q:cv2.erode((q[...,3]>250).astype(np.uint8),np.ones((3,3),np.uint8),iterations=22)>0
    ok=(E(a)&E(b)&(m>ring[0])&(m<ring[1])).astype(np.float32); la,lb=low(a,12),low(b,12); G=lambda q,k:gb(q.astype(np.float32),k)
    d=np.clip(la-lb,-cap,cap)*ok[...,None]; n=G(ok,s); e=G(d,s)/np.maximum(n,1e-5)[...,None]; n2=G(ok,s*3); e2=G(d,s*3)/np.maximum(n2,1e-6)[...,None]; t=np.clip(n/.02,0,1)[...,None]; c=b.copy(); c[...,:3]=b[...,:3]+e*t+e2*(1-t)
    ok=((a[...,3]>200)&(b[...,3]>200)&(m>.02)&(m<.7)).astype(np.float32); r=(low(a,5)-low(c,5))*ok[...,None]; c[...,:3]+=G(r,11)/np.maximum(G(ok,11),.22)[...,None]        # what is left right at the rim
    return mix(a,c,m)
if __name__=='__main__':
    tf,kb=rd('blank/tf.png'),rd('blank/kb.png'); a=hflip(tf)
    # the neck band of the front ends on the shoulders: there the shoulder itself is drawn on, up along its own slope, with its own edge light
    from cv2 import erode
    o=top(a); s0,s1=int(X(225)),int(X(275)); sl=np.polyfit(np.arange(s0,s1),o[s0:s1],1)[0]; dx=int(44/.452)
    L=shift(a,dx,int(round(sl*dx))); m1=poly([(270,60),(330,60),(336,170),(330,250),(296,236),(280,190)],4); a=mix(a,L,m1)
    R=shift(a,-dx,int(round(sl*dx))); m2=poly([(530,60),(470,60),(464,170),(470,250),(504,236),(520,190)],4); a=mix(a,R,m2)
    # bend the sweater so that its shoulders lie exactly on the shoulders of the jersey
    ta,tb=top(a),top(kb); d=cv2.GaussianBlur((ta-tb)[None],(0,0),6)[0]; x=np.arange(W); inner=np.clip((np.abs(x-X(400))-(X(495)-X(400)))/40,0,1); d=d*inner
    gx,gy=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); fall=np.clip(1-(gy-Y(150))/(Y(420)-Y(150)),0,1); k=cv2.remap(kb,gx,gy-d[None].astype(np.float32)*fall,cv2.INTER_LINEAR)
    # jersey instead of mohair, below the rib
    rib=poly([(296,100),(318,118),(345,146),(400,154),(455,146),(482,118),(504,100)],3); s=5; lo=low(k,s); src=shift(a,0,-(Y(300)-Y(190))); hi=src[...,:3]-low(src,s); j=k.copy(); q=rib[...,None]; j[...,:3]=(lo+hi)*(1-q)+k[...,:3]*q
    m=poly([(303,84),(303,128),(309,185),(336,236),(400,250),(464,236),(491,185),(497,128),(497,84)],5); B=graft(a,j,m)
    cv2.imwrite(D+'blank/tb.png',np.clip(B,0,255).astype(np.uint8))
    # the noon line and the eyelet on their own, to lay on any back
    b=load('ph/seq-4.2.png'); np.save(D+'blank/noon.npy',(b[...,:3]-kb[...,:3])[int(Y(150)):int(Y(860)),int(X(370)):int(X(436))].astype(np.float16)); print(int(Y(150)),int(Y(860)),int(X(370)),int(X(436)))
