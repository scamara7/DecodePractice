import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/work')
from geo import *
import re
D=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/'
def sm(n,h):
    s=open(D+n).read(); vb=[float(v) for v in re.search('viewBox="([^"]+)"',s)[1].split()]; d=re.search(' d="([^"]+)"',s)[1]
    # box the mark in a square of side h
    S=max(vb[2],vb[3]); return path_mask(d,h,h,(vb[0]+vb[2]/2-S/2,vb[1]+vb[3]/2-S/2,S,S))
def put(C,m,x,y,col):
    h,w=m.shape; x,y=int(x),int(y); C[y:y+h,x:x+w]=C[y:y+h,x:x+w]*(1-m[...,None])+hex2rgb(col)*m[...,None]
C=np.ones((1200,1800,3),np.float32)
for i,n in enumerate(('option1.svg','option2.svg','option3.svg')):
    x=i*400; C[460:920,x:x+400]=hex2rgb('#0b0b0b'); C[1060:1200,x:x+400]=hex2rgb('#0b0b0b')
    put(C,sm(n,370),x+15,45,'#000'); put(C,sm(n,370),x+15,505,'#f6f4ef')
    for y0,h,c in ((920,140,'#000'),(1060,140,'#f6f4ef')):
        xx=x+30
        for s in (96,48,24,16): put(C,sm(n,s),xx,y0+(h-s)//2,c); xx+=s+36
# --- context: 45 cm back, 7 px/cm
rng=np.random.default_rng(3)
def cloth(h,w,col,amp=.02,sc=140,seed=1):
    f=noise(w,h,sc,seed,3); f=(f-f.mean())/(f.std()+1e-6); g=rng.normal(0,.012,(h,w)).astype(np.float32)
    return np.clip(hex2rgb(col)*(1+amp*f[...,None]*3)+g[...,None],0,1)
C[0:640,1200:]=hex2rgb('#d9d5cc')
tee='M222 50C262 66 338 66 378 50L468 78C492 90 506 112 516 140L594 296L520 330L508 300C510 400 511 500 510 580C400 588 200 588 90 580C89 500 90 400 92 300L80 330L6 296L84 140C94 112 108 90 132 78Z'
tm=path_mask(tee,600,640,(0,0,600,640)); cl=cloth(640,600,'#17181c',.035,200,5)
R=C[0:640,1200:]; R[:]=R*(1-tm[...,None])+cl*tm[...,None]
S=round(45*7*1.12); mk=sm('best.svg',S); y=128; x=300-S//2
sub=R[y:y+S,x:x+S]; inkc=hex2rgb('#ece7da')*(.93+.07*(cl[y:y+S,x:x+S]/hex2rgb('#17181c')).clip(0,2)/1)
sub[:]=sub*(1-mk[...,None])+np.clip(inkc,0,1)*mk[...,None]
# --- context: 30 mm embroidery at 72 px/cm, single thread, satin columns
h,w=320,600; B=cloth(h,w,'#e9e4d8',.008,300,9)
yy,xx=np.mgrid[0:h,0:w].astype(np.float32); B*=1-.035*((np.sin(xx*2.1)>0)&(np.sin(yy*1.05+np.floor(xx/3)*1.57)>0))[...,None]
S=round(3*72*1.12); mk=sm('best.svg',S*4); wob=np.sin(np.arange(S*4)/2.6)*1.6
mk=np.stack([np.roll(r,int(round(k))) for r,k in zip(mk,wob)]); mk=resize(mk,S,S)
ht=np.clip(sdf(mk)/7,0,1); ht=np.sin(ht*pi/2); full=np.zeros((h,w),np.float32); mf=full.copy(); X,Y=95,40; full[Y:Y+S,X:X+S]=ht; mf[Y:Y+S,X:X+S]=mk
thr=.5+.5*np.cos(yy*2*pi/3.0+np.sin(xx/9)*.3); gx=cv2.Sobel(blur(full,1.2),cv2.CV_32F,1,0); gy=cv2.Sobel(blur(full,1.2),cv2.CV_32F,0,1)
sh=np.roll(blur(mf,3),(4,3),(0,1))*(1-mf); B*=1-.45*sh[...,None]
lum=np.clip(.62+.30*thr-.35*gx-.35*gy,0.25,1.6); em=hex2rgb('#1d2440')*lum[...,None]*1.25+np.clip(lum-.9,0,1)[...,None]*.16
B=B*(1-mf[...,None])+np.clip(em,0,1)*mf[...,None]
# same embroidery at true chest scale (8 px/cm) as a wearer sees it from 2 m, and an 8 mm etched pull at 72 px/cm
put(B,sm('best.svg',27),400,60,'#1d2440')
pl=path_mask('M0 14C0 6 6 0 14 0H78C86 0 92 6 92 14V150C92 170 72 186 46 186S0 170 0 150Z',92,186,(0,0,92,186)); g=np.tile(np.linspace(.86,.66,92,dtype=np.float32),(186,1))+rng.normal(0,.012,(186,1)).astype(np.float32)
e=np.clip(sdf(pl)/5,0,1); g=g*(.72+.28*e); hole=path_mask('M46 18m-13 0a13 13 0 1 0 26 0a13 13 0 1 0 -26 0',92,186,(0,0,92,186))
m8=sm('best.svg',round(.8*72*1.12)); 
P_=np.repeat(g[...,None],3,2)*np.array([1,.985,.96]); q=P_[72:72+m8.shape[0],14:14+m8.shape[0]]; q[:]=q*(1-.80*m8[...,None])
a_=(pl*(1-hole))[...,None]; B[100:286,440:532]=B[100:286,440:532]*(1-a_)+P_*a_
C[640:960,1200:]=B
# --- 25 mm silver cast at 90 px/cm
h,w=240,600; K=np.ones((h,w,3),np.float32)*hex2rgb('#101012'); S=round(2.5*82*1.08); mk=sm('best.svg',S*3)
hh=np.clip(sdf(mk)/16,0,1); hh=hh*(2-hh); hh=blur(hh,1.6); gx=cv2.Sobel(hh,cv2.CV_32F,1,0,ksize=3)*2.2; gy=cv2.Sobel(hh,cv2.CV_32F,0,1,ksize=3)*2.2
nz=1/np.sqrt(1+gx*gx+gy*gy); nx,ny=-gx*nz,-gy*nz; r_=ny*.8+nx*.45; yy=np.linspace(0,1,S*3)[:,None]
env=.60+.13*np.sin(yy*5+nx*3+.6)-.55*r_; env=np.clip(env+.03*noise(S*3,S*3,60,4,3),.08,1); env=resize(env.astype(np.float32),S,S); mk=resize(mk,S,S)
for X in (190,): K[8:8+S,X:X+S]=K[8:8+S,X:X+S]*(1-mk[...,None])+(np.repeat(env[...,None],3,2)*np.array([1,.99,.965]))*mk[...,None]
C[960:1200,1200:]=K
C[:,1198:1200]=.75
cv2.imwrite(D+'sheet.png',(np.clip(C[...,::-1],0,1)*255).astype(np.uint8))
