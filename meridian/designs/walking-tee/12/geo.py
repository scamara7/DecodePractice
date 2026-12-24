"""BANDOLIER: one closed loop of 12 cast links, flattened on to the two panels. cm, y down."""
import numpy as np, math
N=12
def spline(p,n=4000):
    from scipy.interpolate import CubicSpline
    p=np.asarray(p,float); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p[:,:2],axis=0),axis=1))]; return s,p
def bez(P,n=3000):
    from scipy.interpolate import CubicHermiteSpline
    # P: list of (x,y,dx,dy) hermite knots, chord-length parameter
    P=np.asarray(P,float); d=P[:,2:]/np.linalg.norm(P[:,2:],axis=1,keepdims=True); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[:,:2],axis=0),axis=1)*1.02)]
    f=CubicHermiteSpline(s,P[:,:2],d); return f(np.linspace(0,s[-1],n))
def extend(q,l=20):
    a=q[0]-q[1]; b=q[-1]-q[-2]; a/=np.linalg.norm(a); b/=np.linalg.norm(b); t=np.linspace(l,0,200,endpoint=False)[:,None]
    return np.vstack([q[0]+a*t,q,q[-1]+b*t[::-1]])
SH=(.316,.949)
FRONT=bez([(33.0,3.9,*SH),(54.5,33.5,.62,.79),(83.0,64.5,1,.10)])             # wearer's right shoulder to left hip
BACK =bez([(20.0,63.3,1,-.10),(49.0,38.0,.68,-.73),(70.0,3.9,.316,-.949)])   # and back up
ln=lambda q:float(np.linalg.norm(np.diff(q,axis=0),axis=1).sum())
LF,LB=ln(FRONT),ln(BACK); PITCH=(LF+LB)/N; K=PITCH/13.8
LOCK_S=None
def at(q,s):
    e=extend(q); c=np.r_[0,np.cumsum(np.linalg.norm(np.diff(e,axis=0),axis=1))]-20
    p=np.array([np.interp(s,c,e[:,0]),np.interp(s,c,e[:,1])]); h=.8*3; a=np.array([np.interp(s+h,c,e[:,k])-np.interp(s-h,c,e[:,k]) for k in (0,1)]); return p,a/np.linalg.norm(a)
# phase: a flat link is centred where the front path is at LX
LX=46.9
def phase():
    c=np.r_[0,np.cumsum(np.linalg.norm(np.diff(FRONT,axis=0),axis=1))]; return float(np.interp(LX,FRONT[:,0],c))
PH=phase()
def links(panel):
    """[(kind, index, x, y, dirx, diry)] kind 0 = flat lancet link, 1 = rope link"""
    q,off,L=(FRONT,0,LF) if panel=='front' else (BACK,LF,LB); out=[]
    for i in range(-14,38):
        s=PH+i*PITCH/2-off
        if -9<s<L+9: p,d=at(q,s); out.append((i%2,i,p[0],p[1],d[0],d[1]))
    return out
def lockxy():
    p,d=at(FRONT,PH); return p,d
# ---- the lock
LOCKR=8.7; _p,_d=lockxy(); _n=np.array([-_d[1],_d[0]]); RING=tuple(_p+_n*3.75+np.array([-.5,1.7])); SHY=1.7
LOCK=(RING[0],RING[1]+2.3+LOCKR*.985+SHY+LOCKR*.56*.92-.2)
