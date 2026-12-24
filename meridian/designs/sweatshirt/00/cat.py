"""the panther, modelled as muscle over bone (smooth-joined solids) and seen from in front and below. returns light, normals and hair direction"""
import numpy as np
from numba import njit, prange
def cone(a,b,ra,rb,k=.12,g=0): return ('c',a,b,ra,rb,k,g)
def ell(c,r,ax=None,k=.12,g=0): return ('e',c,r,ax,k,g)
def rot(yaw,pitch,roll):
    y,p,r=np.radians([yaw,pitch,roll]); Y=np.array([[np.cos(y),0,np.sin(y)],[0,1,0],[-np.sin(y),0,np.cos(y)]]); P=np.array([[1,0,0],[0,np.cos(p),-np.sin(p)],[0,np.sin(p),np.cos(p)]]); R=np.array([[np.cos(r),-np.sin(r),0],[np.sin(r),np.cos(r),0],[0,0,1]]); return Y@P@R
HEAD=np.array([-.64,.98,1.25]); HR=rot(-8,8,5); HS=1.27
def h2w(p): return HEAD+HR@(np.asarray(p,float)*HS)
def frame(d,up=(0,1,0)):
    d=np.asarray(d,float); d/=np.linalg.norm(d); x=np.cross(up,d); x/=np.linalg.norm(x); y=np.cross(d,x); return np.stack([x,y,d],1)
def model():
    V=lambda *a:np.array(a,float); C=V(.38,1.42,-.55); Q=V(1.75,2.62,-3.5); F=frame(C-Q); L=[]
    body=[ell(C,(.70,.86,1.02),F,.25,1),ell(C+F@V(0,-.12,-1.2),(.62,.72,1.1),F,.3,1),ell(C+F@V(0,-.02,-2.2),(.56,.62,1.0),F,.3,1),ell(Q,(.70,.74,.85),F,.3,1),cone(C+F@V(0,.62,-.5),C+F@V(0,.62,-2.9),.16,.2,.3,1)]
    # shoulder blades: one loaded, one dropped
    body+=[cone(C+F@V(-.36,.84,-.30),C+F@V(-.60,.20,.25),.26,.36,.42,2),cone(C+F@V(.36,.66,-.35),C+F@V(.64,.05,.20),.26,.36,.42,3)]
    n0=C+F@V(0,.30,.55); body+=[cone(n0,h2w((0,-.02,-.42)),.56,.40,.22,1),cone(C+F@V(0,.62,.1),h2w((0,.20,-.40)),.26,.26,.25,1),cone(C+F@V(0,-.45,.7),h2w((0,-.22,-.30)),.36,.26,.22,1)]
    # near leg, reaching down the rock (viewer's left)
    S=C+F@V(-.62,.05,.25); E=V(-.62,.42,-.22); W=V(-1.02,-.72,.42); P=V(-1.10,-1.20,.78)
    leg=[cone(S,E,.40,.31,.25,2),cone(E,W,.30,.19,.12,2),ell((E*.72+W*.28)+V(-.04,0,.03),(.235,.38,.25),frame(W-E,(0,0,1)),.16,2),cone(W,P+V(.02,.10,-.18),.19,.20,.10,2),ell(P,(.275,.165,.30),None,.08,2)]
    leg+=[ell(P+V(dx,-.05,.21-.05*abs(dx)*4),(.092,.095,.15),None,.03,2) for dx in (-.195,-.066,.066,.195)]
    S2=C+F@V(.66,.0,.2); E2=V(1.22,.52,-.62); W2=V(.92,-.42,-.12); P2=V(.86,-.86,.20)
    leg+=[cone(S2,E2,.39,.30,.25,3),cone(E2,W2,.28,.18,.12,3),ell(E2*.7+W2*.3,(.20,.33,.21),frame(W2-E2,(0,0,1)),.12,3),cone(W2,P2+V(0,.1,-.16),.18,.19,.10,3),ell(P2,(.255,.155,.28),None,.08,3)]
    leg+=[ell(P2+V(dx,-.05,.20-.05*abs(dx)*4),(.085,.09,.14),None,.03,3) for dx in (-.18,-.06,.06,.18)]
    # hind leg folded on the ridge
    H=Q+F@V(.45,-.05,.1); Kn=V(2.55,1.62,-2.6); Hk=V(2.95,1.02,-3.5); Pp=V(2.80,.62,-2.8)
    leg+=[cone(H,Kn,.60,.34,.35,4),cone(Kn,Hk,.27,.15,.12,4),cone(Hk,Pp,.15,.17,.08,4),ell(Pp+V(0,-.03,.15),(.2,.13,.27),None,.08,4)]
    # tail
    t=[V(1.55,2.95,-4.2),V(1.35,3.35,-4.9),V(1.45,4.0,-5.2),V(1.95,4.55,-5.2),V(2.55,4.72,-5.1),V(2.95,4.45,-5.0),V(2.92,4.05,-4.95)]; from scipy.interpolate import CubicSpline; cs=CubicSpline(range(7),t); T=cs(np.linspace(0,6,20)); tail=[cone(T[i],T[i+1],.155-.002*i,.153-.002*i,.05,5) for i in range(19)]
    # head
    e=lambda c,r,k=.08,tilt=None:ell(h2w(c),np.array(r)*HS,HR if tilt is None else HR@tilt,k,6); cc=lambda a,b,ra,rb,k=.08:cone(h2w(a),h2w(b),ra*HS,rb*HS,k,6)
    head=[e((0,.06,-.10),(.40,.36,.48),.10)]
    for s in (-1,1):
        head+=[e((.30*s,-.07,.06),(.17,.20,.26),.12),e((.27*s,-.20,.0),(.17,.20,.24),.12),cc((.115*s,.135,.40),(.34*s,.235,.12),.075,.085,.10),e((.105*s,-.155,.60),(.125,.115,.145),.05),e((.335*s,.375,-.12),(.125,.155,.07),.08,rot(18*s,-12,-18*s))]
    head+=[cc((0,.20,.26),(0,.015,.62),.115,.085,.09),e((0,-.13,.46),(.19,.16,.24),.09),e((0,-.30,.50),(.125,.085,.16),.05),e((0,-.035,.715),(.075,.05,.05),.03)]
    return body+leg+tail+head
def pack(M):
    n=len(M); T=np.zeros(n,np.int64); A=np.zeros((n,3)); B=np.zeros((n,3)); R=np.zeros((n,3)); X=np.zeros((n,3,3)); K=np.zeros(n); G=np.zeros(n,np.int64)
    for i,m in enumerate(M):
        if m[0]=='c': _,a,b,ra,rb,k,g=m; A[i]=a; B[i]=b; R[i,:2]=ra,rb
        else: _,c,r,ax,k,g=m; T[i]=1; A[i]=c; R[i]=r; X[i]=np.eye(3) if ax is None else ax
        K[i]=k; G[i]=g
    return T,A,B,R,X,K,G
@njit(fastmath=True)
def prim(i,p0,p1,p2,T,A,B,R,X):
    if T[i]==0:
        b0,b1,b2=B[i,0]-A[i,0],B[i,1]-A[i,1],B[i,2]-A[i,2]; q0,q1,q2=p0-A[i,0],p1-A[i,1],p2-A[i,2]; h=(q0*b0+q1*b1+q2*b2)/(b0*b0+b1*b1+b2*b2); h=min(1.,max(0.,h)); return np.sqrt((q0-b0*h)**2+(q1-b1*h)**2+(q2-b2*h)**2)-(R[i,0]*(1-h)+R[i,1]*h)
    q0,q1,q2=p0-A[i,0],p1-A[i,1],p2-A[i,2]; a=X[i,0,0]*q0+X[i,1,0]*q1+X[i,2,0]*q2; b=X[i,0,1]*q0+X[i,1,1]*q1+X[i,2,1]*q2; c=X[i,0,2]*q0+X[i,1,2]*q1+X[i,2,2]*q2
    u,v,w=a/R[i,0],b/R[i,1],c/R[i,2]; k0=np.sqrt(u*u+v*v+w*w); u,v,w=u/R[i,0],v/R[i,1],w/R[i,2]; k1=np.sqrt(u*u+v*v+w*w); return k0*(k0-1)/max(k1,1e-6)
@njit(fastmath=True)
def field(p0,p1,p2,T,A,B,R,X,K,G):
    d=1e3; g=0; best=1e3
    for i in range(len(T)):
        e=prim(i,p0,p1,p2,T,A,B,R,X)
        if e<best: best=e; g=i
        k=K[i]; h=max(k-abs(d-e),0.)/k; d=min(d,e)-h*h*k*.25
    return d,g
@njit(parallel=True,fastmath=True)
def march(W,H,cam,f,cx,cy,T,A,B,R,X,K,G):
    N=np.zeros((H,W,3),np.float32); Z=np.full((H,W),99.,np.float32); I=np.full((H,W),-1,np.int64); P=np.zeros((H,W,3),np.float32); AO=np.ones((H,W),np.float32)
    for y in prange(H):
        for x in range(W):
            d0,d1,d2=(x+.5-cx)/f,-(y+.5-cy)/f,-1.; l=np.sqrt(d0*d0+d1*d1+1); d0/=l; d1/=l; d2/=l; t=4.; hit=False
            for _ in range(110):
                d,g=field(cam[0]+d0*t,cam[1]+d1*t,cam[2]+d2*t,T,A,B,R,X,K,G)
                if d<.0015: hit=True; break
                t+=d*.85
                if t>19: break
            if not hit: continue
            p0,p1,p2=cam[0]+d0*t,cam[1]+d1*t,cam[2]+d2*t; e=.006; a=field(p0+e,p1,p2,T,A,B,R,X,K,G)[0]-field(p0-e,p1,p2,T,A,B,R,X,K,G)[0]; b=field(p0,p1+e,p2,T,A,B,R,X,K,G)[0]-field(p0,p1-e,p2,T,A,B,R,X,K,G)[0]; c=field(p0,p1,p2+e,T,A,B,R,X,K,G)[0]-field(p0,p1,p2-e,T,A,B,R,X,K,G)[0]; m=np.sqrt(a*a+b*b+c*c)+1e-9
            N[y,x,0]=a/m; N[y,x,1]=b/m; N[y,x,2]=c/m; Z[y,x]=t; I[y,x]=g; P[y,x,0]=p0; P[y,x,1]=p1; P[y,x,2]=p2; o=0.
            for s in (.06,.14,.28,.5): o+=max(0.,s-field(p0+a/m*s,p1+b/m*s,p2+c/m*s,T,A,B,R,X,K,G)[0])*(.9/s)*.25
            AO[y,x]=max(0.,1-o)
    return N,Z,I,P,AO
CAM=np.array([-.5,.75,9.5])
def render(w,h,scale,cx,cy):
    """scale = px per unit at z=0; cx,cy = px of world (0,0,0)-ish axis"""
    M=model(); k=pack(M); f=scale*CAM[2]; N,Z,I,P,AO=march(w,h,CAM,f,cx+CAM[0]*scale,cy-CAM[1]*scale,*k); return N,Z,I,P,AO,k
def project(p,scale,cx,cy): p=np.asarray(p,float); q=scale*CAM[2]/(CAM[2]-p[...,2]); return np.stack([cx+CAM[0]*scale+(p[...,0]-CAM[0])*q,cy-CAM[1]*scale-(p[...,1]-CAM[1])*q],-1)
