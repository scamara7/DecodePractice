"""plain garments out of the photos we have: a jersey long sleeve (front, back), a knit sweater (front, back). 1680x2240 BGRA float32, straight alpha.
card (800 wide) -> photo: x/.452-44.96, y/.452+28"""
import sys
import cv2,numpy as np
from dye import clean
from heal import heal
from fast import gb
D=''
W,H=1680,2240
X=lambda x:x/.452-44.96
Y=lambda y:y/.452+28
P=lambda q:np.array([[X(a),Y(b)] for a,b in q],np.float32)
def load(f): return clean(cv2.imread(D+f,cv2.IMREAD_UNCHANGED)).astype(np.float32)
def poly(q,soft,shape=(H,W)):
    m=np.zeros(shape,np.float32); cv2.fillPoly(m,[np.round(P(q)*16).astype(np.int32)],1.,cv2.LINE_AA,4); return cv2.GaussianBlur(m,(0,0),soft)
def mix(a,b,m):
    """b over a where m=1, with straight alpha"""
    m=m[...,None]; aa,ba=a[...,3:]/255.,b[...,3:]/255.; al=aa*(1-m)+ba*m; c=a[...,:3]*aa*(1-m)+b[...,:3]*ba*m
    return np.dstack([np.where(al>1e-4,c/np.maximum(al,1e-4),0),al*255])
def hflip(a): return cv2.flip(a,1)
def shift(a,dx,dy): return cv2.warpAffine(a,np.float32([[1,0,dx],[0,1,dy]]),(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def elastic(a,amp,sig,seed):
    r=np.random.default_rng(seed); q=[cv2.GaussianBlur(r.standard_normal((H//8,W//8)).astype(np.float32),(0,0),sig/8) for _ in range(2)]; q=[cv2.resize(v/np.abs(v).max()*amp,(W,H),interpolation=cv2.INTER_CUBIC) for v in q]
    gx,gy=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); return cv2.remap(a,gx+q[0],gy+q[1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
def grey(a): return a[...,:3]@np.float32([.114,.587,.299])
def low(a,s):
    """blur that does not pull in what lies outside the garment"""
    w=gb((a[...,3]>200).astype(np.float32),s)+1e-3; return gb((a[...,:3]*(a[...,3:]>200)).astype(np.float32),s)/w[...,None]
def pit(a):
    """the gap under the mirrored arm: the smear of the join goes, both edges stay sharp"""
    o=a.copy(); al=o[...,3]
    for y in range(1036,1262):
        xl=float(np.interp(y,[1036,1048,1060,1080,1092,1104,1116,1128,1152,1176,1200,1240,1262],[1285,1277,1270,1262,1259,1256,1254,1252,1247,1244,1240,1235,1233])); x=1350
        while al[y,x-1]>=128: x-=1
        i=int(xl); al[y,i+1:x-1]=0; al[y,i]=min(al[y,i],255*(xl-i+.15)) if x-1>i else al[y,i]
    return o
if __name__=='__main__':
    t=load('ph/seq-9.1.png'); f=hflip(t)
    # everything the snake touches: the whole arm on the viewer's right, and the shoulder up to the neck
    arm=[(412,120),(412,190),(424,214),(436,240),(520,258),(560,262),(574,300),(580,360),(588,420),(594,452),(592,470),(700,1000),(800,1000),(800,100)]
    m=poly(arm,7); F=pit(mix(t,elastic(f,5,150,3),m)); cv2.imwrite(D+'blank/tf.png',np.clip(F,0,255).astype(np.uint8))
    # the sweater: the disc goes, the chest comes from the back of the same sweater
    k=load('ph/seq-4.1.png'); b=load('ph/seq-4.2.png')
    # 1. the line on the back goes, 2. the eyelet goes
    line=np.zeros((H,W),np.float32); cx=int(round(X(403))); line[int(Y(176)):int(Y(850)),cx-26:cx+27]=1; line=cv2.GaussianBlur(line,(0,0),4); g=heal(b,line,-62,3,22)
    eye=np.zeros((H,W),np.float32); cv2.circle(eye,(int(X(402.5)),int(Y(182))),44,1.,-1,cv2.LINE_AA); eye=cv2.GaussianBlur(eye,(0,0),5); g=heal(g,eye,-104,6,34)
    cv2.imwrite(D+'blank/kb.png',np.clip(g,0,255).astype(np.uint8))
    disc=np.zeros((H,W),np.float32); cv2.circle(disc,(int(X(400)*16),int(Y(380)*16)),int(128/.452*16),1.,-1,cv2.LINE_AA,4); disc=cv2.GaussianBlur(disc,(0,0),10)
    lk,lb=low(k,60),low(g,60); g2=g.copy(); q=poly([(250,262),(560,262),(560,500),(250,500)],40)
    ring=((np.hypot(np.arange(W)[None]-X(400),np.arange(H)[:,None]-Y(380))-300)); band=np.exp(-(ring/30)**2)*(k[...,3]>250); off=[(k[...,i]*band).sum()/band.sum()-(g[...,i]*band).sum()/band.sum() for i in range(3)]
    g2[...,:3]=g[...,:3]+np.float32(off); S=mix(k,g2,disc); cv2.imwrite(D+'blank/kf.png',np.clip(S,0,255).astype(np.uint8)); print('offset',np.round(off,2))
