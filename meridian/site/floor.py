"""The noon floor: limestone slabs, one brass line, lit twice. shade = what the room does, sun = what the beam does."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
import numpy as np, cv2; from atelier.core import *
W,H=2000,1500; rng=np.random.default_rng(12); cx=W/2
def fb(sc,seed,o=5): return noise(W,H,scale=sc,seed=seed,octaves=o)
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
h=np.zeros((H,W),np.float32); tone=np.zeros((H,W),np.float32); joint=np.full((H,W),99.,np.float32); sid=np.zeros((H,W),np.int32)
# slabs: courses of different depth, broken joints, mirrored loosely about the line
ys=[-240,235,700,1165,1640]; n=0; wob=(fb(120,3,3)-.5)*1.6; BAND=150
for j in range(len(ys)-1):
    y0,y1=ys[j],ys[j+1]
    for side in (-1,1):
        x=cx+side*BAND; k=0
        while 0<=x<=W or k==0:
            w=(290 if (k==0 and j%2==0) else 580)+rng.uniform(-14,14); x2=x+side*w; a,b=min(x,x2),max(x,x2)
            m=(xx>=a)&(xx<b)&(yy>=y0)&(yy<y1); d=np.minimum(np.minimum(xx-a,b-xx),np.minimum(yy-y0,y1-yy))+wob; joint=np.where(m,d,joint); n+=1; sid[m]=n
            t=rng.normal(0,1); tilt=rng.normal(0,.0035,2); tone=np.where(m,t,tone); h=np.where(m,h+(xx-(a+b)/2)*tilt[0]+(yy-(y0+y1)/2)*tilt[1]+rng.normal(0,.25),h); x=x2; k+=1
band=(np.abs(xx-cx)<BAND); yb=np.array([-200,420,1040,1660])
for j in range(3):
    m=band&(yy>=yb[j])&(yy<yb[j+1]); d=np.minimum(np.minimum(BAND-np.abs(xx-cx),1e3),np.minimum(yy-yb[j],yb[j+1]-yy))+wob; joint=np.where(m,d,joint); tone=np.where(m,1.4+rng.normal(0,.2),tone)
edge=np.clip(joint/4.2,0,1); edge=1-(1-edge)**2.2; h+=edge*2.6
pit=np.clip((fb(6,5,3)-.765)*8,0,1)*np.clip((fb(130,6,3)-.56)*5,0,1); h-=pit*.7; h+=(fb(420,7,3)-.5)*9+(fb(60,8,3)-.5)*.8+(fb(3,9,2)-.5)*.16
wear=np.exp(-((xx-cx)/300)**2); h-=wear*2.2*fb(300,10,2)
off=(sid*37%97)*13.; tri=lambda v,n: np.abs((v+n)%(2*n)-n)
mv=lambda A,q: cv2.remap(A.astype(np.float32),np.clip(tri(xx+off*q,W-1),0,W-1).astype(np.float32),np.clip(tri(yy+off*.7*q,H-1),0,H-1).astype(np.float32),cv2.INTER_LINEAR)
vein=np.exp(-np.abs(mv(fb(420,11,6),1)-.5)*95)*np.clip((mv(fb(380,12,2),2)-.38)*3,0,1)+.5*np.exp(-np.abs(mv(fb(170,21,5),1.7)-.5)*60)*np.clip((mv(fb(300,22,2),1)-.5)*3,0,1); cloud=mv(fb(230,23,5),1.3); shell=np.clip((fb(11,13,3)-.70)*8,0,1)
alb=np.array([.755,.735,.690],np.float32)*(1+tone[...,None]*np.array([.030,.034,.042],np.float32)); alb=alb*(1-.16*(cloud-.5)[...,None])*(1+.05*(fb(7,15,3)-.5)[...,None]); alb=alb*(1-.26*vein[...,None]*np.array([.75,.95,1.1],np.float32))*(1+.09*shell[...,None]); alb=alb*(1-.14*pit[...,None]); dirt=np.exp(-np.maximum(joint,0)/2.6); alb=alb*(1-.66*dirt[...,None])
alb*=1-.10*wear[...,None]*np.array([.2,.6,1.0],np.float32)
# the line: a brass bar let into the stone, slightly proud, scratched by four centuries of shoes
hw=6.5; ln=np.clip(hw-np.abs(xx-cx)+.5,0,1); gap=np.exp(-((np.abs(xx-cx)-hw-1.4)/1.6)**2)*(1-ln); hb=np.sqrt(np.clip(1-((xx-cx)/(hw+1))**2,0,1))*2.0; h=np.where(ln>.5,hb+h.mean()+2,h)-gap*4
scr=cv2.GaussianBlur(rng.normal(0,1,(H,W)).astype(np.float32),(0,0),sigmaX=.7,sigmaY=26); scr/=scr.std(); brass=np.array([.70,.50,.205],np.float32); alb=alb*(1-ln[...,None])+brass*(1+.06*scr[...,None])*ln[...,None]; alb*=1-.75*gap[...,None]
h=h.astype(np.float32)
def light(L,s): gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)/8; N=np.dstack([-gx*s,-gy*s,np.ones_like(h)]); N/=np.linalg.norm(N,axis=2,keepdims=True); L=np.array(L,np.float32); L/=np.linalg.norm(L); return np.clip(N@L,0,None)/L[2],N,L
S,N,L=light((-.62,-.50,.60),.85); S=np.clip(S,0,1.9)**.92
lin=lambda c: c**2.2
bl=np.clip(((N@((L+np.array([0,0,1]))/np.linalg.norm(L+np.array([0,0,1]))))),0,1)**60*ln; streak=np.clip(.55+.5*np.sin(yy/H*9+1)+.35*scr*.3,0,1.6)
sun=lin(alb)*S[...,None]*1.22; sun=sun*(1-ln[...,None]*.25)+ln[...,None]*(np.array([1.0,.80,.42])*(.32*streak*S+1.1*bl)[...,None]); sun=np.clip(1-np.exp(-sun*1.65),0,1)**(1/2.2)
S2,N2,L2=light((-.18,-.75,1.0),.9); ao=1-.30*np.exp(-np.maximum(joint,0)/7)*(1-ln); vg=1-.42*np.clip(np.hypot((xx-cx)/W*1.15,(yy-H*.42)/H*1.1)*1.35,0,1)**1.8
sh=lin(alb)*np.array([.112,.130,.160],np.float32)*(S2*ao*vg)[...,None]; sh=sh*(1-ln[...,None]*.3)+ln[...,None]*np.array([.20,.145,.06])*(.42*vg*streak)[...,None]; sh=np.clip(1-np.exp(-sh*1.7),0,1)**(1/2.2)
one=np.ones((H,W,1),np.float32); save('floor-sun.png',np.dstack([sun,one])); save('floor-shade.png',np.dstack([sh,one]))
# soft window: the logo as sunlight sees it, with a penumbra
from atelier import brand
mh=900; m=brand.mask('symbol',mh); m=np.pad(m,((70,70),(70,70))); s=.55*blur(m,4.5)+.45*blur(m,14); save('window.png',np.dstack([np.ones(m.shape+(3,),np.float32),np.clip(s*1.04,0,1)])); print(m.shape)
# proof
P=np.zeros((H,W),np.float32); y=int(H*.10); x=int(cx+260-m.shape[1]/2); P[y:y+m.shape[0],x:x+m.shape[1]]=np.clip(s,0,1); im=sh*(1-P[...,None])+sun*P[...,None]*np.array([1,.93,.80]); save('floor-proof.png',np.dstack([im,one]))

import os; os.makedirs('dist/img',exist_ok=True)
for n,q in (('floor-sun',66),('floor-shade',62)): cv2.imwrite(f'dist/img/{n}.webp',cv2.imread(n+'.png')[:,:,:3],[cv2.IMWRITE_WEBP_QUALITY,q]); print(n,os.path.getsize(f'dist/img/{n}.webp')//1024,'KB')
w=cv2.imread('window.png',-1); w=cv2.resize(w,None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA); cv2.imwrite('dist/img/window.webp',w,[cv2.IMWRITE_WEBP_QUALITY,90]); print('window',w.shape,os.path.getsize('dist/img/window.webp')//1024,'KB')
