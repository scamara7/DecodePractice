"""Signal bunting: real panels, seamed and stitched, hanging off a halyard in a breeze. Lengths in cm.
A flag is a surface P(u,v)=(x,y,z); the wind is a travelling wave that grows away from the hoist. We invert it per pixel, so it is sharp at any size."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *
import numpy as np, cv2
_L={}
def vn(x,y,seed=0):
    r=_L.setdefault(seed,np.random.default_rng(seed+5).uniform(-1,1,(256,256)).astype(np.float32)); i=np.floor(x); j=np.floor(y); f=(x-i).astype(np.float32); g=(y-j).astype(np.float32); f=f*f*(3-2*f); g=g*g*(3-2*g); i=i.astype(np.int64)&255; j=j.astype(np.int64)&255; a=lambda q,p:r[p&255,q&255]
    return (a(i,j)*(1-f)+a(i+1,j)*f)*(1-g)+(a(i,j+1)*(1-f)+a(i+1,j+1)*f)*g
class Flag:
    """w,h cut size; wind = dict(amp, lam, ph, slant, sag, seed)"""
    def __init__(s,w,h,amp=1.0,lam=8.,ph=0.,slant=.35,sag=.5,lift=0.,persp=.42,seed=1): s.__dict__.update(locals()); del s.__dict__['s']
    def z(s,u,v):
        g=np.clip(u/s.w,0,1); k=2*np.pi/s.lam; p=k*(u+s.slant*(v-s.h/2))-s.ph; A=s.amp*g**.8
        c=np.sin(p+.45*np.sin(p)); z=A*c+.30*A*np.sin(p*1.73+2.1+s.seed)*(v/s.h)+.16*s.amp*vn(u*.23+7,v*.35,s.seed)*np.minimum(1,g*3)
        for (cv0,sg) in ((0,1),(s.h,-1)):       # tension creases fan out of the two lashed corners
            d=np.hypot(u,v-cv0)+1e-3; a=np.arctan2(sg*(v-cv0),u); z=z+.10*np.sin(a*15+s.seed*2.+.5*d**.5)*np.exp(-d/4.2)*smoothstep(0,1.2,d)
        return z
    def y(s,u,v,z): g=u/s.w; return v+s.persp*z*np.clip(g*2.5,0,1)+s.sag*g**1.6*1.0+s.lift*g
    def x(s,u,v,z): return u
    def solve(s,X,Y):
        """pixel -> cloth. horizontal foreshortening comes from arc length of the wave"""
        n=600; uu=np.linspace(0,s.w,n); V=np.linspace(-.5,s.h+.5,40); zz=s.z(uu[None].repeat(40,0),V[:,None].repeat(n,1)); du=np.gradient(zz,uu,axis=1); fx=np.cumsum(np.sqrt(np.clip(1-np.clip(du*.72,-.93,.93)**2,.1,1)),1)*(uu[1]-uu[0]); fx-=fx[:,:1]; s.X1=fx[:,-1].max()
        v=Y.copy(); xs=np.linspace(0,s.X1,n); inv=np.stack([np.interp(xs,fx[i],uu,right=s.w+9) for i in range(40)]); inv=np.where(inv>s.w,s.w+(xs[None]-fx[:,-1:]),inv).astype(np.float32)
        def U(X,v): 
            q=cv2.remap(inv,(np.clip(X,0,None)/s.X1*(n-1)).astype(np.float32),((v+.5)/(s.h+1)*39).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); q=np.where(X>s.X1,s.w+.5+X-s.X1,q); return np.where(X<0,X,q).astype(np.float32)
        u=U(X,v)
        for _ in range(9): v=v-.85*(s.y(np.clip(u,0,s.w),v,s.z(np.clip(u,0,s.w),v))-Y); u=U(X,v)
        return u,v.astype(np.float32)
# ---- the eight cloths. returns role index image + signed seam distance list. Roles: W B R Y K
def seams_to(d): return np.abs(d)
def cloth(letter,u,v,w,h):
    """(role map, seams) : seams = list of (distance field cm, mask, side) for lap seams"""
    W,B,R,Y,K=range(5); r=np.zeros(u.shape,np.int8); S=[]
    if letter=='M':
        r[:]=B; t=.115*min(w,h)*1.0; L=np.hypot(w,h); d1=(u*h-v*w)/L; d2=(u*h+v*w-w*h)/L; m=(np.abs(d1)<t)|(np.abs(d2)<t); r[m]=W; e1=np.abs(d1)-t; e2=np.abs(d2)-t; S.append((np.minimum(e1,e2),1)); S.append((np.where(np.abs(d2)<t,np.abs(d1)-t,9.),1))
    elif letter=='E': r[:]=np.where(v<h/2,B,R); S.append((v-h/2,1))
    elif letter=='R':
        r[:]=R; t=h*.11; m=(np.abs(u-w/2)<t)|(np.abs(v-h/2)<t); r[m]=Y; S.append((np.minimum(np.abs(u-w/2),np.abs(v-h/2))-t,1)); S.append((np.where(np.abs(u-w/2)<t,np.abs(v-h/2)-t,9.),1))
    elif letter=='I': r[:]=Y; d=np.hypot(u-w/2,v-h/2)-h*.27; r[d<0]=K; S.append((d,-1))
    elif letter=='D': r[:]=np.where((v>h/4)&(v<h*.75),B,Y); S.append((np.abs(v-h/2)-h/4,-1))
    elif letter=='A': r[:]=np.where(u<w/2,W,B); S.append((u-w/2,1))
    elif letter=='N': i=np.floor(np.clip(u/w,0,.999)*4)+np.floor(np.clip(v/h,0,.999)*4); r[:]=np.where(i%2==0,B,W); f=lambda q,s:np.abs(q-np.clip(np.round(q/s),1,3)*s); S.append((f(u,w/4),0)); S.append((f(v,h/4),0))
    return r,S
def edge(letter,u,v,w,h):
    """distance inside the cut outline"""
    d=np.minimum(np.minimum(u,w-u),np.minimum(v,h-v))
    if letter=='A': n=np.hypot(h/2,w*.30); q=((np.abs(v-h/2)/(h/2))*w*.30-(u-w*.70))*(h/2)/n; d=np.minimum(d,q)
    return d
def render(letter,F,pp,tab=1.5):
    """neutral passes: role map, light, alpha, stitch masks. canvas starts at (-pad,-pad) from the top of the hoist"""
    pad=2.2; W,H=int(round((F.w+2*pad)*pp)),int(round((F.h+2*pad+1)*pp)); X,Y=np.meshgrid(((np.arange(W)+.5)/pp-pad).astype(np.float32),((np.arange(H)+.5)/pp-pad).astype(np.float32)); u,v=F.solve(X,Y); w,h=F.w,F.h
    e=edge(letter,u,v,w,h); gy,gx=np.gradient(e); gm=np.maximum(np.hypot(gx,gy),1e-4/pp); a=np.clip(e/gm+.5,0,1); a=np.where(e<-.3,0,a)
    role,S=cloth(letter,np.clip(u-tab,0,None),v,w-tab,h); S=[(np.where(u<tab+.02,9.,d),sd) for d,sd in S]; role=np.where(u<tab,5,role).astype(np.int8); S=S+[(np.where(True,u-tab,0),1)]
    uc,vc=np.clip(u,0,w),np.clip(v,-.3,h+.3); z=F.z(uc,vc); base=z.copy(); st=np.zeros_like(z)          # small relief on top of the wave
    t=np.zeros_like(z); fade=min(1,max(0,(pp-10)/30))
    alt=lambda s:(np.sin(s*2*np.pi/.30)>-.35)
    for d,sd in S:
        ad=np.abs(d); lap=.40; t=t+.035*smoothstep(lap,lap-.10,ad if sd==0 else np.where(d*(-sd)>-.02,ad,9))*1.0; t=t-.05*np.exp(-(d/.045)**2)
        for q in ((.10,.30) if sd else (.12,)):
            o=np.exp(-((ad-q)/.038)**2) if sd==0 else np.exp(-((d*(-sd)-q)/.038)**2); gy,gx=np.gradient(np.where(np.abs(d)>8,8,d)); st=np.maximum(st,o)
    hem=.32; st=np.maximum(st,np.exp(-((e-hem)/.038)**2)); t=t+.03*smoothstep(hem+.07,hem-.03,e); t=t-.022*st+.03*vn(u*1.3,v*1.3,F.seed+3)*np.exp(-np.maximum(np.minimum(e,np.min([np.abs(d) for d,_ in S],0)),0)/.5)     # pucker near sewing

    st=st*(.35+.65*np.where(np.abs(np.sin((u*1.0+v*1.0)*np.pi/.28))>.33,1,0))
    zz=(base+t).astype(np.float32); gx=cv2.Sobel(zz,cv2.CV_32F,1,0,ksize=3)*pp/8; gy=cv2.Sobel(zz,cv2.CV_32F,0,1,ksize=3)*pp/8; ok=(a>0); gx=np.where(ok,gx,0); gy=np.where(ok,gy,0); q=1/np.sqrt(1+gx*gx+gy*gy); nx,ny,nz=-gx*q,-gy*q,q
    key=np.clip(-.60*nx-.38*ny+.70*nz,0,1); fill=np.clip(.75*nx+.1*ny+.5*nz,0,1); L=.80*key+.17*fill+.10; L=L*(1+.10*np.clip(base/max(F.amp,.3),-1,1))
    wv=vn(u*34,v*7,31)*.5+vn(u*6,v*34,32)*.5; L=L+.050*fade*wv+.03*fade*np.sin(u*2*np.pi/.055)*np.sin(v*2*np.pi/.055)*(pp>55)       # yarn slubs of the bunting
    sh=1-np.clip(np.exp(-np.maximum(e,0)/.16)*.14,0,1); hd=np.clip(np.exp(-((np.hypot(u-.75,v-.75)-.0)/.01)**2),0,1)
    return dict(role=role,L=np.clip(L*sh,0,1.4).astype(np.float32),a=a.astype(np.float32),st=st.astype(np.float32),z=base.astype(np.float32),pad=pad,u=u,v=v)
def dye(p,cols,thread,seedtone=.0):
    """cols = [W,B,R,Y,K,tabling] hexes"""
    C=np.stack([hex2rgb(c) for c in cols]).astype(np.float32)[p['role']]; L=p['L'][...,None]; lum=L/.76
    q=np.clip(1-lum,0,1); dark=np.power(np.clip(C,.004,1),1+1.5*q)*np.clip(lum,0,1)**.95+np.float32([.0,.004,.02])*q; hi=C+(np.float32([1,.985,.95])-C)*np.clip((lum-1)*.95,0,.6); c=np.where(lum<1,dark,hi)
    th=hex2rgb(thread) if isinstance(thread,str) else None; tc=(np.clip(C*.55+.45*np.float32([.96,.94,.88]),0,1) if th is None else th); c=c+(tc*np.clip(lum,.45,1.1)-c)*p['st'][...,None]*.75
    return np.dstack([np.clip(c,0,1),p['a']]).astype(np.float32)
