"""Satin, drawn as a height field and lit. All lengths in cm. Each piece returns neutral passes; colour() dresses them per latitude."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *
import numpy as np, cv2
def spline(P, n=240):
    P=np.asarray(P,float); d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T)**.5)]; Q=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); D=np.r_[-d[1],d,2*d[-1]-d[-2]]; out=[]
    for x in np.linspace(0,d[-1],n):
        i=min(max(np.searchsorted(d,x,side='right')-1,0),len(P)-2)+1; t0,t1,t2,t3=D[i-1:i+3]; p0,p1,p2,p3=Q[i-1:i+3]
        A1=(t1-x)/(t1-t0)*p0+(x-t0)/(t1-t0)*p1; A2=(t2-x)/(t2-t1)*p1+(x-t1)/(t2-t1)*p2; A3=(t3-x)/(t3-t2)*p2+(x-t2)/(t3-t2)*p3
        B1=(t2-x)/(t2-t0)*A1+(x-t0)/(t2-t0)*A2; B2=(t3-x)/(t3-t1)*A2+(x-t1)/(t3-t1)*A3; out.append((t2-x)/(t2-t1)*B1+(x-t1)/(t2-t1)*B2)
    return np.array(out)
def st_field(curve, box, pp, cp=10.):
    """arc length s and signed side distance t of every pixel from a curve; solved coarse, upsampled smooth"""
    x0,y0,x1,y1=box; W,H=int(round((x1-x0)*pp)),int(round((y1-y0)*pp)); w,h=int((x1-x0)*cp)+3,int((y1-y0)*cp)+3
    X,Y=np.meshgrid(x0+(np.arange(w)-1)/cp,y0+(np.arange(h)-1)/cp); C=np.asarray(curve,float); L=np.r_[0,np.cumsum(np.hypot(*np.diff(C,axis=0).T))]
    P=np.stack([X.ravel(),Y.ravel()],1); best=np.full(len(P),1e9); S=np.zeros(len(P)); T=np.zeros(len(P)); n=len(C)-1
    for i in range(n):
        a,b=C[i],C[i+1]; d=b-a; l2=d@d+1e-12; q=(P-a)@d/l2; lo=-1e9 if i==0 else 0; hi=1e9 if i==n-1 else 1; q=np.clip(q,lo,hi); r=P-a-q[:,None]*d; e=(r**2).sum(1); m=e<best
        best[m]=e[m]; S[m]=L[i]+q[m]*np.sqrt(l2); T[m]=np.sign(d[0]*r[m,1]-d[1]*r[m,0])*np.sqrt(e[m])
    mx=((np.arange(W)+.5)/pp*cp+1).astype(np.float32); my=((np.arange(H)+.5)/pp*cp+1).astype(np.float32); MX,MY=np.meshgrid(mx,my)
    f=lambda A: cv2.remap(cv2.GaussianBlur(A.reshape(h,w).astype(np.float32),(0,0),1.2),MX,MY,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    if pp>20: k=lambda A: cv2.GaussianBlur(A,(0,0),.045*pp); return k(f(S)),k(f(T)),L[-1]      # remap works in 1/32 px steps; this takes the steps out
    return f(S),f(T),L[-1]
_LUT={}
def n1(x, seed=0):
    """smooth 1-d noise -1..1 at unit frequency"""
    if seed not in _LUT: r=np.random.default_rng(seed).uniform(-1,1,1024); _LUT[seed]=r.astype(np.float32)
    r=_LUT[seed]; i=np.floor(x); f=(x-i).astype(np.float32); i=i.astype(np.int64)&1023; f=f*f*(3-2*f); return r[i]*(1-f)+r[(i+1)&1023]*f
def n2(x,y,seed=0):
    j=np.floor(y); f=(y-j).astype(np.float32); f=f*f*(3-2*f); j=j.astype(np.int64); r=_LUT.setdefault(('2',seed),np.random.default_rng(seed+77).uniform(-1,1,(256,256)).astype(np.float32))
    i=np.floor(x); g=(x-i).astype(np.float32); g=g*g*(3-2*g); i=i.astype(np.int64); a=lambda ii,jj:r[jj&255,ii&255]
    return (a(i,j)*(1-g)+a(i+1,j)*g)*(1-f)+(a(i,j+1)*(1-g)+a(i+1,j+1)*g)*f
def poly(P, box, pp):
    x0,y0,x1,y1=box; W,H=int(round((x1-x0)*pp)),int(round((y1-y0)*pp)); m=np.zeros((H,W),np.uint8); P=P if isinstance(P,list) else [P]
    cv2.fillPoly(m,[np.round((np.asarray(p)-[x0,y0])*pp*16-8).astype(np.int32) for p in P],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
def edge_dist(m, pp): return np.maximum(sdf(m),0)/pp
def quilt(s,t,p=3.0,k=1.0,H=.42,seed=1):
    """diamond quilting with thread pucker"""
    a=(s+t*k)/p+.5; b=(s-t*k)/p+.5; a=a+.03*n2(s*.35,t*.35,seed); b=b+.03*n2(s*.35+9,t*.35,seed+1)
    da=np.abs(a-np.round(a)); db=np.abs(b-np.round(b)); f=lambda d:1-(1-np.clip(d*2,0,1))**2.6
    h=H*np.sqrt(f(da)*f(db)+1e-5)*(1+.13*n2(np.round(a-.5)*3.1+np.round(b-.5)*7.7,np.round(b-.5)*5.3,seed+3))
    ia,ib=np.floor(a),np.floor(b); ra=lambda q:np.random.default_rng(seed+q).uniform(-1,1,(128,128)).astype(np.float32)[ia.astype(int)&127,ib.astype(int)&127]   # every pillow sits at its own angle
    h=h*(1+.75*ra(50)*(a-ia-.5)+.75*ra(51)*(b-ib-.5)+.16*ra(52))
    c=p/np.sqrt(1+k*k)                      # seam distance in cm = d*c
    pk=lambda u,d,sd:(n1(u*p*2.3+1.2*n1(u*3,sd+5),sd)+.6*n1(u*p*5.1,sd+1))*np.exp(-(d*c/.42)**1.2)*(1-np.exp(-(d*c/.07)**2))
    h=h+.035*(pk(b,da,seed+10)+pk(a,db,seed+20))+.03*n2(a*2.3+b,b*2.3-a,seed+4)
    st=lambda d,u:.05*np.exp(-(d*c/.05)**2)*np.clip(.5+2.2*np.sin(u*p*np.hypot(1,1/k)*.8*2*np.pi/.36),0,1)   # the quilting thread itself
    h=h+st(da,b)+st(db,a)
    return h,da*c,db*c,a,b
def lit(z,m,pp,grain=1.,ax=.30,ay=.55,sharp=1.):
    """light a height field: key soft box top left, fill right, long satin highlight. returns tone 0..1 and gloss"""
    z=z.astype(np.float32); gx=cv2.Sobel(z,cv2.CV_32F,1,0,ksize=3)*pp/8; gy=cv2.Sobel(z,cv2.CV_32F,0,1,ksize=3)*pp/8
    q=1/np.sqrt(1+gx*gx+gy*gy); nx,ny,nz=-gx*q,-gy*q,q
    if grain and pp>22:                     # warp floats of the satin weave
        hh,ww=z.shape; Y,X=np.mgrid[0:hh,0:ww].astype(np.float32); k=min(1,(pp-22)/30); w=n2(X/pp*1.6,Y/pp*21,7)+.7*n2(X/pp*2.4,Y/pp*44,8)*min(1,pp/90); ny=ny+.03*grain*k*w
    key=np.clip(-.46*nx-.52*ny+.72*nz,0,1); fill=np.clip(.7*nx-.1*ny+.6*nz,0,1); rim=np.clip(.35*nx+.75*ny+.45*nz,0,1)
    ao=np.clip(1+(z-blur(z,.55*pp))*1.7,.35,1.12)*np.clip(1+(z-blur(z,.16*pp))*2.2,.55,1.1)
    H_,W_=z.shape; yy,xx=np.mgrid[0:H_,0:W_].astype(np.float32)/pp; room=1+.13*n2(xx*.085+yy*.05+3,yy*.10-xx*.04+5,99)   # the room is never evenly lit
    tone=(.74*key**1.35+.20*fill**2+.10*rim**3)*ao*room
    def lobe(lx,ly,lz,a,b):
        v=np.array([lx,ly,lz]); v=v/np.linalg.norm(v); h=v+[0,0,1]; h=h/np.linalg.norm(h); hx=nx-h[0]; hy=ny-h[1]; return np.exp(-((hx/a)**2+(hy/b)**2)/(2*sharp**-2))
    gl=.95*lobe(-.62,-.70,.55,ax*.62,ay*.42)+.34*lobe(.75,.10,.5,ax*.35,ay*.7)+.22*lobe(-.1,.9,.35,ax*.9,ay*.22)
    return np.clip(tone,0,1.2),np.clip(gl*np.clip(ao,.5,1),0,1.2)
def colour(tone,gl,m,hexes,gloss=1.,hi=None):
    """hexes = dark, mid, light of the satin"""
    d,b,l=[hex2rgb(h) for h in hexes]; hi=hex2rgb(hi) if hi else np.clip(l*.45+.6,0,1); T=tone[...,None]
    c=np.where(T<.56,d*.62+(d-d*.62)*smoothstep(.0,.24,T)+(b-d)*smoothstep(.22,.56,T),b+(l-b)*smoothstep(.56,.84,T)); g=np.clip(gl*gloss,0,1)[...,None]; c=c+(hi-c)*g*.82
    return np.dstack([np.clip(c,0,1).astype(np.float32),np.clip(m,0,1).astype(np.float32)])
def drop(m,pp,r=.35,dx=.18,dy=.28,a=.5):
    M=np.float32([[1,0,dx*pp],[0,1,dy*pp]]); s=cv2.warpAffine(m,M,(m.shape[1],m.shape[0])); return np.clip(blur(s,r*pp)*a+blur(s,r*pp*.3)*a*.35,0,.85)
def tube(curve,r,box,pp,twist=0,seed=3):
    """piping / cord: height + mask. twist = lay length in cm for a rope"""
    s,t,L=st_field(curve,box,pp,cp=12); u=t/r; ends=smoothstep(-.02,.06,s)*smoothstep(-.02,.06,L-s) if np.hypot(*(np.asarray(curve[0])-curve[-1]))>.3 else 1
    m=np.clip((1-np.abs(u))*r*pp+.5,0,1)*ends; z=r*np.sqrt(np.clip(1-u*u,0,1))
    if twist: ph=(s/twist+u*.55); z=z+r*.42*np.sqrt(np.abs(np.sin(np.pi*ph))+1e-4)*np.sqrt(np.clip(1-u*u,0,1))-r*.25
    else: z=z+r*.05*n2(s*2.4+u*1.2,u*1.1+4,seed)*np.sqrt(np.clip(1-u*u,0,1))
    return z,m,s,u
def layer(role,z,m,box,pp,sh=.5,r=.35,grain=1,**k):
    t,g=lit(z,m,pp,grain,**k); return dict(role=role,t=t,g=g,m=m,box=box,s=drop(m,pp,r=r,a=sh) if sh else None)
def bx(P,pad=1.): P=np.vstack(P) if isinstance(P,list) else P; a=P.min(0)-pad; b=P.max(0)+pad; return tuple(np.floor(a*2)/2)+tuple(np.ceil(b*2)/2)
def ribbon(curve,width,pp,box=None,folds=(),dome=.35,seed=1,ends=(0,0),edge=.35,wob=.05,rnd=(0,0)):
    """a strip of heavy satin. width(s/L)->cm. folds = (t0,w,amp,s0,s1,drift) long ridges; amp may be negative"""
    C=np.asarray(curve,float); box=box or bx(C,max(width(np.linspace(0,1,9)))/2+1.2); s,t,L=st_field(C[::max(1,len(C)//70)],box,pp); u=s/L; w=width(u)/2*(1+wob*n1(s*.45,seed)); v=t/w
    rr=np.ones_like(s)
    for q,r in ((s,rnd[0]),(L-s,rnd[1])):
        if r: rr=rr*np.sqrt(np.clip(1-(1-np.clip(q/r,0,1))**2.4,0,1))
    w=w*(.25+.75*rr) if max(rnd) else w; v=t/w
    m=np.clip((1-np.abs(v))*w*pp+.5,0,1)*np.clip((s-ends[0])*pp+.5,0,1)*np.clip((L-ends[1]-s)*pp+.5,0,1)
    z=dome*np.sqrt(np.clip(1-v**2,0,1)); 
    for i,(t0,fw,amp,s0,s1,dr) in enumerate(folds):
        c=t0+dr*n1(u*2.3+i*3.1,seed+i)+.0; g=smoothstep(s0-.12,s0+.12,u)*(1-smoothstep(s1-.12,s1+.12,u)); q=(v-c)/fw; z=z+amp*g*np.where(q<0,np.exp(-(q*1.7)**2),np.exp(-(q*.75)**2))
    z=z+.035*n2(s*.8,v*2.2,seed+31)+.012*n2(s*2.6+v*3,v*7,seed+32); z=z*rr; e=np.minimum((1-np.abs(v))*w,9); z=z+edge*.22*np.exp(-((e-.16)/.10)**2)-edge*.16*np.exp(-((e-.42)/.05)**2)*(.7+.3*np.sign(np.sin(s*2*np.pi/.34)))
    return z,m,box,(s,t,L,v)
