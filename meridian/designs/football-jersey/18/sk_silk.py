"""Cut and sewn satin: flat pattern pieces in, a sewn panel out. Lengths in cm. Every seam has a fold, a pucker, a needle line."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *
import numpy as np, cv2
from sk_satin import n1, n2
def rings(g):
    if g.is_empty: return []
    return [np.asarray(r.coords) for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' for r in [p.exterior,*p.interiors]]
def sew(W,H,pp,pieces,cols,x0=0.,y0=0.):
    """pieces: (shapely geom, colour key, grain degrees, pipe key|None), later ones lie on top. returns RGB for the W x H px window at x0,y0"""
    lab=np.zeros((H,W),np.uint8); P=lambda q:np.round((q-[x0,y0])*pp*16-8).astype(np.int32)
    for i,(g,*_) in enumerate(pieces): 
        r=[P(q) for q in rings(g)]
        if r: cv2.fillPoly(lab,r,i+1,cv2.LINE_8,4)
    hi=cv2.dilate(lab,np.ones((3,3),np.uint8)); lo=cv2.erode(lab,np.ones((3,3),np.uint8)); edge=(hi!=lo)&(lo>0)
    n=len(pieces)+1; rng=np.random.default_rng(12); C=np.zeros((n,3),np.float32); G=np.zeros(n,np.float32); J=np.zeros(n,np.float32); Q=np.zeros((n,3),np.float32); has=np.zeros(n,bool)
    for i,(g,k,a,pk) in enumerate(pieces): C[i+1]=hex2rgb(cols[k]); G[i+1]=np.radians(a); J[i+1]=rng.uniform(-1,1); 
    for i,(g,k,a,pk) in enumerate(pieces):
        if pk: Q[i+1]=hex2rgb(cols[pk]); has[i+1]=True
    Y,X=np.mgrid[0:H,0:W].astype(np.float32); X=X/pp+x0; Y=Y/pp+y0
    if edge.any():
        d,idx=cv2.distanceTransformWithLabels((~edge).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); ys,xs=np.where(edge); L=idx[ys,xs]; ex=np.zeros(idx.max()+1,np.float32); ey=ex.copy(); eh=np.zeros(idx.max()+1,np.uint8); ex[L]=xs/pp+x0; ey[L]=ys/pp+y0; eh[L]=hi[ys,xs]
        d=d.astype(np.float32)/pp; sx,sy,top=ex[idx],ey[idx],eh[idx]; del idx
    else: d=np.full((H,W),9.,np.float32); sx=X; sy=Y; top=lab
    s=np.where(lab==top,d,-d)                                      # + on the piece that lies on top
    pk=n2(sx*1.15+3,sy*1.15,5)+.7*n2(sx*2.6,sy*2.6+7,6)
    z=.075*smoothstep(-.03,.07,s)*np.exp(-np.maximum(s,0)/.5)+.030*pk*np.exp(-(d/.50)**1.4)*smoothstep(.02,.22,d)
    z-=.022*np.exp(-((s-.30)/.055)**2)                             # the needle line sinks in
    z+=.10*n2(X*.16+2,Y*.09+1,21)+.030*n2(X*.42+Y*.12,Y*.20,22)       # cloth that has been worn once
    gx=cv2.Sobel(z,cv2.CV_32F,1,0,ksize=3)*pp/8; gy=cv2.Sobel(z,cv2.CV_32F,0,1,ksize=3)*pp/8; k=-.50*gx-.62*gy
    g=G[lab]; a=X*np.cos(g)+Y*np.sin(g); b=-X*np.sin(g)+Y*np.cos(g)
    sheen=.5+.5*n2(a*.045+lab*3.3,b*.17+lab*1.7,31); sheen=sheen*.7+.3*(.5+.5*n2(a*.10,b*.6+lab,32))     # floats catch the light in long bars
    if pp>22: q=min(1,(pp-22)/30); w=n2(a*1.5,b*20,7)+.7*n2(a*2.3,b*43,8)*min(1,pp/90); sheen=sheen+.16*q*w; k=k+.018*q*w
    c=C[lab]; tone=1+.055*J[lab]+.95*np.clip(k,-.5,.45)+.14*(sheen-.5); hiL=np.clip(.10*(sheen-.42)+.42*np.clip(k,0,1)**1.1,0,.6)
    occ=1-.34*np.exp(-np.maximum(-s,0)/.13)*(s<=0); c=c*(tone*occ)[...,None]; lum=c.max(-1,keepdims=True); c=c+hiL[...,None]*(1.-c)*(.55+.45*C[lab])
    pp_=has[top]&edge_ok(d)
    if pp_.any():                                                   # corded piping caught in the seam
        r=.21; u=np.clip(s/r,-1,1); m=np.clip((r-d)*pp+.5,0,1)*has[top]; h=np.sqrt(np.clip(1-u*u,0,1)); lay=.5+.5*np.sin(2*np.pi*(sx+sy)*1.2)*0
        gxs=cv2.Sobel(blur(h*m,.5),cv2.CV_32F,1,0,ksize=3); gys=cv2.Sobel(blur(h*m,.5),cv2.CV_32F,0,1,ksize=3); kk=np.clip((-.5*gxs-.62*gys)*pp*r/8*.9,-.5,.5); pc=Q[top]*(.86+.16*h+kk)[...,None]; pc=pc+np.clip(kk,0,1)[...,None]*.55*(1-pc); sh=np.exp(-np.maximum(d-r,0)/.12)*.38*has[top]*(d<1.2); c=c*(1-sh[...,None]); c=c*(1-m[...,None])+pc*m[...,None]
    c=np.clip(c,0,1).astype(np.float32); return np.dstack([cv2.GaussianBlur(c[...,i],(0,0),.55) for i in range(3)])
def edge_ok(d): return d<.8
def stitches(W,H,pp,geoms,inset=.30,x0=0.,y0=0.,L=.30,gap=.10,w=.05):
    """machine needle line, one dash at a time -> mask"""
    m=np.zeros((H,W),np.uint8); th=max(1,int(round(w*pp)))
    for g in geoms:
        for r in rings(g.buffer(-inset)):
            q=np.r_[0,np.cumsum(np.hypot(*np.diff(r,axis=0).T))]; a=np.arange(0,q[-1]-L,L+gap); f=lambda t:np.stack([np.interp(t,q,r[:,0]),np.interp(t,q,r[:,1])],1); A,B=f(a),f(a+L); K=np.round((np.stack([A,B],1)-[x0,y0])*pp*16).astype(np.int32); cv2.polylines(m,list(K),False,255,th,cv2.LINE_AA,4)
    m=m.astype(np.float32)/255; return m*min(1,w*pp/th)
