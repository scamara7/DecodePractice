"""NOON, the house borzoi. One drawing: outlines as splines (cm), relief per limb, coat painted lock by lock. Used by NOON and HOUSE ARMS."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import numpy as np, cv2
def spl(P,closed=True,n=14,corner=()):
    """Catmull-Rom (centripetal feel) through P; indices in `corner` stay sharp"""
    P=np.asarray(P,float); N=len(P); out=[]
    for i in range(N if closed else N-1):
        a,b=P[i],P[(i+1)%N]; p=P[(i-1)%N] if closed or i>0 else a; q=P[(i+2)%N] if closed or i<N-2 else b; L=np.linalg.norm(b-a)
        def tan(l,m,r):
            v=r-l; k=np.linalg.norm(v)+1e-9; return v/k
        ta=np.zeros(2) if i%N in corner else tan(p,a,b); tb=np.zeros(2) if (i+1)%N in corner else tan(a,b,q); ta=ta*L*.95; tb=tb*L*.95
        t=np.linspace(0,1,n,endpoint=False)[:,None]; out.append((2*t**3-3*t**2+1)*a+(t**3-2*t**2+t)*ta+(-2*t**3+3*t**2)*b+(t**3-t**2)*tb)
    if not closed: out.append(P[-1:])
    return np.concatenate(out)
def tube(P,w,n=16):
    """closed outline round an open spine with a width at every point"""
    C=spl(P,False,n); t=np.linspace(0,len(P)-1,len(C)); r=np.interp(t,np.arange(len(P)),w)/2; d=np.gradient(C,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9; m=np.stack([-d[:,1],d[:,0]],1)*r[:,None]
    return np.concatenate([C+m,(C-m)[::-1]])
# ---- head, drawn on its own axis: nose at 0, occiput at 11.4, facing left, y down
HEAD=[(.05,.25),(.30,-.18),(.85,-.34),(1.9,-.52),(3.4,-.98),(5.0,-1.42),(6.3,-1.80),(7.4,-2.28),(8.6,-2.58),(9.9,-2.52),(11.0,-2.05),(11.7,-1.0),(11.6,1.0),(10.4,2.5),(8.9,2.45),(7.4,2.02),(5.6,1.72),(3.8,1.60),(2.2,1.60),(1.25,1.50),(.95,1.18),(.62,.98),(.22,.80)]
EAR=[(8.7,-2.1),(9.5,-2.75),(10.6,-2.85),(11.9,-2.2),(13.1,-1.1),(13.75,-.05),(12.9,-.1),(11.7,-.45),(10.5,-.75),(9.4,-1.1)]
def headmap(at,deg,s=1.,flip=False,ref=(11.3,-2.)):
    a=np.radians(deg); c,k=np.cos(a),np.sin(a)
    def f(P):
        P=np.asarray(P,float)-ref; x=P[:,0]*c+P[:,1]*k; y=-P[:,0]*k+P[:,1]*c
        return np.stack([(-x if flip else x)*s+at[0],y*s+at[1]],1)
    return f

EAR=[(8.9,-1.75),(9.6,-2.6),(10.7,-2.95),(12.0,-2.35),(13.3,-1.15),(14.2,.35),(14.3,.9),(13.2,.55),(12.0,-.05),(10.8,-.45),(9.6,-.85)]
SIT=dict(size=(44,36.5),head_at=(17.2,3.3),head_deg=8,head_s=1.06,flip=False,
 body=[(15.0,7.4),(14.4,9.6),(13.4,12.2),(12.1,15.0),(11.2,17.4),(11.2,20.0),(12.6,23.4),(15.4,25.8),(18.6,26.2),(20,30),(21,34),(27.4,34),(29.0,32.6),(29.4,29.6),(28.7,26.0),(27.1,22.2),(24.9,18.4),(22.5,15.3),(20.6,12.4),(19.5,9.2),(19.1,6.2),(18.3,3.8),(16.0,3.4)],
 fore=[(15.2,16.0),(13.4,19.4),(13.0,23.6),(12.75,27.6),(12.5,30.8),(11.7,32.3),(10.4,33.2),(10.1,34.0),(13.4,34.15),(14.4,33.2),(14.35,31.0),(14.7,28.0),(15.5,25.4),(17.6,22.4),(18.6,19.0),(17.8,16.2)],
 far=(-2.75,.988),
 thigh=[(17.6,27.6),(18.8,25.0),(21.4,23.4),(24.6,23.9),(27.4,26.6),(29.1,30.0),(28.7,33.2),(25.6,33.6),(22.6,32.6),(20.2,31.4),(18.4,29.8)],
 foot=[(27.6,32.4),(24.5,31.9),(20.9,32.2),(18.0,31.9),(16.3,32.5),(15.4,33.4),(15.7,34.1),(21,34.2),(27.6,34.2)],
 tail=([(27.6,31.4),(29.6,32.9),(31.9,33.2),(33.8,31.8),(34.3,29.4),(33.3,27.0),(33.7,24.6)],[1.6,1.9,2.2,2.4,2.2,1.6,.3]))
BACK=dict(size=(44,36.5),head_at=(20.4,3.3),head_deg=6,head_s=1.02,flip=True,
 body=[(19.0,3.4),(18.5,6.4),(18.3,9.4),(17.6,12.2),(15.9,15.0),(14.8,18.6),(14.1,22.4),(12.6,26.4),(11.6,30.4),(12.2,33.6),(15,34.3),(21,34.5),(27,34.3),(29.8,33.6),(30.4,30.4),(29.4,26.4),(27.9,22.4),(27.2,18.6),(26.1,15.0),(24.4,12.2),(23.7,9.4),(23.4,7.0),(22.6,4.4),(20.8,3.0)],
 tail=([(20.8,29.6),(20.4,32.0),(18.2,33.9),(14.4,34.7),(11.0,35.0),(8.4,36.4),(7.3,39.4),(7.7,42.4),(9.2,44.4)],[.4,1.9,2.3,2.7,3.0,3.2,3.0,2.0,.3]))
FLESH,NOSE,EYE,GLINT,DARK=1,2,3,4,5
class Painter:
    """tone (0 dark..1 light), mark (coloured hair or white), id, and hair direction, painted back to front"""
    def __init__(s,w,h,q,seed=12):
        s.q=q; s.H,s.W=int(h*q),int(w*q); z=lambda:np.zeros((s.H,s.W),np.float32); s.T=z()+.5; s.K=z(); s.I=np.zeros((s.H,s.W),np.uint8); s.A=z(); s.P=np.zeros((s.H,s.W),np.uint8); s.g=np.random.default_rng(seed); s.yy,s.xx=np.mgrid[0:s.H,0:s.W].astype(np.float32)/q
    def poly(s,P):
        m=np.zeros((s.H,s.W),np.uint8); cv2.fillPoly(m,[np.round(np.asarray(P)*s.q*16).astype(np.int32)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
    def form(s,M,round_cm,lift=0.,amb=.60,k=.36,ao=.24):
        """rounded limb: light from top left, soft occlusion on whatever lies below it"""
        q=s.q; d=np.maximum(sdf(M),0)/q; r=round_cm; h=r*np.sqrt(np.clip(1-(1-np.clip(d/r,0,1))**2,0,1)); h=blur(h,.28*q); gy,gx=np.gradient(h*q); n=np.sqrt(gx**2+gy**2+1); l=(.52*gx*1.+.55*gy*1.)*-1; l=(-(gx*-.50)-(gy*-.58))*-1
        lam=(gx*.50+gy*.58+.64)/n; t=amb+k*(lam-.64)*1.45+lift
        if ao:
            sh=blur(np.roll(np.roll(M,int(.35*q),0),int(.25*q),1),.6*q)*(1-M); s.T=s.T*(1-ao*sh)
        a=M>.5; s.T=np.where(a,t,s.T); s.I[a]=FLESH; s.K[a]=0; return t
    def field(s,guides):
        """hair direction at any point from hand-drawn guide strokes"""
        P=[];D=[]
        for g in guides:
            c=spl(g,False,8); d=np.gradient(c,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; P.append(c); D.append(d)
        P=np.concatenate(P); D=np.concatenate(D)
        def f(p):
            w=1/(((p[:,None]-P[None])**2).sum(-1)+.15)**1.7; v=(w[...,None]*D[None]).sum(1); return v/np.linalg.norm(v,axis=1)[:,None]
        return f
    def coat(s,M,t,f,length,width,mark=None,dens=1.,rnd=.13,line=.24,over_edge=True,order=None,wave=.12,lim=None):
        """lay locks root to tip; length/width are callables of (n,2) points in cm"""
        q=s.q; g=s.g; ys,xs=np.where(M>.5); area=len(xs)/q/q; wm=float(np.mean(width(np.stack([xs,ys],1)[::max(1,len(xs)//400)]/q))); lm=float(np.mean(length(np.stack([xs,ys],1)[::max(1,len(xs)//400)]/q))); n=int(area/(wm*lm)*3.6*dens); i=g.integers(0,len(xs),n); p=np.stack([xs[i],ys[i]],1)/q+g.random((n,2))/q
        o=np.argsort(-(p@np.asarray(order if order is not None else (0,1.)))); p=p[o]; L=length(p)*g.uniform(.7,1.25,n); Wd=width(p)*g.uniform(.7,1.3,n); c=p.copy(); C=[c]; ph=g.random(n)*6.3
        for j in range(8): v=f(c); a=wave*np.sin(ph+j*.8); v=np.stack([v[:,0]*np.cos(a)-v[:,1]*np.sin(a),v[:,0]*np.sin(a)+v[:,1]*np.cos(a)],1); c=c+v*(L/8)[:,None]; C.append(c)
        C=np.stack(C,1); prof=np.array([.35,.75,1,1,.92,.78,.58,.33,.04]); T0=t[(p[:,1]*q).astype(int).clip(0,s.H-1),(p[:,0]*q).astype(int).clip(0,s.W-1)]
        if hasattr(mark,'P'): s.K[(s.poly(mark.P)>.5)&(M>.5)]=1
        for j in range(n):
            c=C[j]; d=np.gradient(c,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9; m=np.stack([-d[:,1],d[:,0]],1)*(prof*Wd[j]/2)[:,None]; P=np.concatenate([c+m,(c-m)[::-1]])
            tip=c[-1]; xi,yi=int(np.clip(tip[0]*q,0,s.W-1)),int(np.clip(tip[1]*q,0,s.H-1))
            if M[yi,xi]<.5 and not (over_edge if isinstance(over_edge,bool) else over_edge(p[j])): continue
            k=0. if mark is None else float(mark(p[j])); v=float(T0[j]+g.normal(0,rnd)); ang=np.arctan2(d[4,1],d[4,0]); I=lambda A:[np.round(A*q*16).astype(np.int32)]
            B=P+np.array([.35,.9])*Wd[j]*.24
            for A,vv in ((B,v-line),(P,v)):
                cv2.fillPoly(s.T,I(A),vv,8,4)
            for A in (P,): cv2.fillPoly(s.K,I(A),k,8,4); cv2.fillPoly(s.I,I(A),FLESH,8,4); cv2.fillPoly(s.A,I(A),float(ang),8,4)
    def flat(s,P,i,t):
        m=s.poly(P)>.5; s.I[m]=i; s.T[m]=t
    def shade(s,P,dt,soft):
        s.T+=dt*blur(s.poly(P),soft*s.q)
def _in(P):
    c=np.round(np.asarray(P)*100).astype(np.float32); f=lambda p:cv2.pointPolygonTest(c,(float(p[0]*100),float(p[1]*100)),True)>0
    f.P=P; return f
const=lambda v:(lambda p:np.full(len(p),float(v)))
def zones(base,Z):
    """a length or width that swells near given points: (x,y,radius,value)"""
    def f(p):
        o=np.full(len(p),float(base))
        for x,y,r,v in Z: k=np.exp(-(((p[:,0]-x)**2+(p[:,1]-y)**2)/r**2)); o=o*(1-k)+v*k
        return o
    return f
def head(S,h,s,flip,blaze=True):
    """long narrow skull, Roman nose, folded ear. h maps head axis to the page"""
    M=S.poly(spl(h(HEAD))); t=S.form(M,1.9*s,.05,k=.30,ao=.30); H=lambda *a:h(np.array(a,float)); sg=-1 if flip else 1
    cap=_in(spl(H((4.6,-.75),(5.2,-1.8),(7.5,-3.2),(10,-3.4),(13,-2.6),(13,1.6),(11.2,2.6),(9.6,1.7),(8.2,.9),(6.8,.35),(5.4,-.05))))
    g=[H((.4,0),(3,-.5),(6,-1.4),(9,-2.0),(12,-1.4)),H((1,.7),(4,.6),(7,.4),(10,.6),(12,1.2)),H((1.2,1.3),(4,1.4),(7,1.7),(10,2.1),(12,2.4))]
    S.coat(M,t,S.field(g),const(.85*s),const(.20*s),mark=cap,rnd=.05,line=.07,over_edge=False,order=(-1*sg,.3),wave=.05)
    # modelling: eye socket, cheekbone, lip fold, bridge light
    S.shade(spl(H((5.2,-.55),(6.6,-1.35),(7.9,-1.2),(7.9,-.4),(6.6,-.05),(5.4,-.1))),-.15,.22*s); S.shade(spl(H((7.6,.7),(9.4,.4),(10.6,1.2),(9.2,2.2),(7.8,1.7))),.10,.35*s); S.shade(spl(H((2,.55),(5,.35),(7,.9),(5,1.0),(2,1.0))),-.09,.25*s); S.shade(spl(H((1.2,-.3),(4,-.95),(6,-1.5),(6,-1.1),(4,-.6),(1.2,0))),.14,.14*s)
    m=spl(H((.62,1.02),(1.5,1.12),(3,1.10),(4.6,1.02),(5.5,1.22)),False); m2=np.concatenate([m,(m+np.array([0,.20*s]))[::-1]]); S.flat(m2,DARK,.42)
    S.flat(spl(H((.02,.28),(.25,-.2),(.75,-.38),(1.25,-.30),(1.35,.12),(1.05,.52),(.62,.86),(.2,.78))),NOSE,.35); S.flat(spl(H((.35,-.1),(.8,-.24),(1.05,-.15),(.75,-.02))),NOSE,.85)
    e=spl(H((5.85,-.52),(6.3,-1.02),(6.95,-1.14),(7.6,-.92),(7.35,-.55),(6.7,-.38)),corner=(0,3)); S.flat(e,EYE,.3); S.flat(spl(H((6.35,-.92),(6.75,-1.02),(6.8,-.76),(6.45,-.72))),GLINT,1.)
    b=spl(H((5.7,-.95),(6.4,-1.42),(7.3,-1.5),(8.0,-1.15)),False); S.flat(np.concatenate([b,(b+np.array([0,-.22*s]))[::-1]]),FLESH,.80)
    E=S.poly(spl(h(EAR))); t=S.form(E,.8*s,-.06,k=.42,ao=.5); S.K[E>.5]=1; g=[H((9,-1.6),(11,-2.0),(13,-.6),(14.4,1.4)),H((9.4,-1),(11,-.8),(13,.2),(14.3,1.6))]
    S.coat(E,t,S.field(g),zones(.9*s,[(*H((13.6,.2))[0],1.6*s,2.3*s)]),const(.26*s),mark=lambda p:1,rnd=.10,line=.16,over_edge=True,order=(sg,.3)); c=spl(H((9.7,-1.35),(11.2,-1.55),(12.6,-.75),(13.6,.2)),False); S.shade(np.concatenate([c,(c+np.array([0,.34*s]))[::-1]]),-.26,.10*s)
def sit(q=32,marks=True):
    """seated, seen from its left-facing side"""
    p=SIT; S=Painter(*p['size'],q); h=headmap(p['head_at'],p['head_deg'],p['head_s']); G=S.field
    # tail: long silky sickle, fringe hanging
    M=S.poly(tube(*p['tail'])); t=S.form(M,1.0,-.05); c=np.array(p['tail'][0]); g=[c,c+[-.6,.9],[(28.6,32.4),(31.4,34.2),(35,33.6),(36,30)],[(33.8,31),(35.4,29.0),(34.8,26.6),(34.6,24)]]
    S.coat(M,t,G(g),zones(1.6,[(33,32.6,2.4,2.4),(34.4,28.5,2.6,2.6)]),const(.44),mark=lambda a:0,rnd=.12,order=(1,-.5))
    # far foreleg
    dx,ky=p['far']; F=np.array(p['fore'])*[1,ky]+[dx,0]; M=S.poly(spl(F)); t=S.form(M,.9,-.17,k=.28); g=[F[1:6],F[9:14][::-1]]; S.coat(M,t,G(g),const(1.1),const(.26),rnd=.06,line=.10,over_edge=False)
    # trunk and neck
    M=S.poly(spl(p['body'])); t=S.form(M,4.2,0,k=.34,ao=.2)
    g=[[(18.6,4.5),(20.0,9.5),(21.6,13),(25,18),(28,24.5),(29.4,31)],[(17.4,6),(18,10),(18.8,14),(21.5,20),(24.5,25)],[(15.4,8),(14.6,11.5),(13.4,15.5),(12.6,19.5),(13.4,24.5)],[(16.6,8),(16.4,12),(16,17),(16.2,22),(17,27)],[(14.8,8),(13.2,12.6),(11.3,16.6),(10.6,20.5),(11.2,24)],[(19,20),(20.5,24),(21,28)]]
    sad=_in(spl([(20.2,12.6),(18.6,14.8),(18.8,17.8),(20.8,20.4),(22.2,23.4),(24.4,24.8),(26.8,28.2),(31,31),(32,24),(26,14.5),(22,11)]))
    ln=zones(1.7,[(11.5,18.5,3.4,3.3),(13.2,13.5,2.6,2.6),(15.5,25,3,3.2),(18.5,26,2.4,2.8),(17,8,3,1.5)]); wd=zones(.44,[(12,19,4,.55),(16,25.5,3,.5)])
    S.coat(M,t,G(g),ln,wd,mark=sad,rnd=.105,line=.22,over_edge=lambda a:a[0]<16.6 or a[0]<19 and a[1]>24 or a[0]>21 and a[1]<31,wave=.2)
    # hindquarter: thigh, hock and long hare foot
    M=S.poly(spl(p['foot'])); t=S.form(M,.95,.03,k=.36,ao=.34); S.coat(M,t,G([[(27,32.6),(22,32.8),(17,33.0),(15.4,33.6)],[(27,33.8),(20,33.8),(16,33.9)]]),const(1.0),const(.26),rnd=.06,line=.12,over_edge=False,order=(-1,.2))
    M=S.poly(spl(p['thigh'])); t=S.form(M,3.0,.02,k=.38,ao=.30); g=[[(22,24),(19.4,25.4),(18.2,28.0),(19.5,30.6),(22.4,32.6)],[(24,24.4),(22,27),(22.4,30),(25,33)],[(26,25.5),(27,28.5),(27.2,31.5),(26.6,34)],[(27.6,27),(29,30.4),(28.6,33.6)]]; sad2=_in(spl([(24.4,22.5),(24.6,25.4),(26.4,28.6),(27.4,31.4),(31,32),(31,24)]))
    S.coat(M,t,G(g),zones(1.8,[(27.8,32,2.6,2.6),(24,31.5,2.4,2.3)]),const(.44),mark=sad2,rnd=.10,line=.22,over_edge=lambda a:a[0]>27 and a[1]<31.6)
    for x in (16.0,16.9,17.8): S.shade(tube([(x+.55,32.5),(x+.2,33.2),(x+.15,34)],[.12,.2,.2]),-.34,.05)
    # near foreleg with feathering down the back
    M=S.poly(spl(p['fore'])); keep=[x.copy() for x in (S.T,S.K,S.I,S.A)]; t=S.form(M,1.15,.05,k=.38,ao=.26); F=np.array(p['fore']); up=smoothstep(17.5,22.5,S.yy); t=t*up+keep[0]*(1-up); t=blur(t,.25*S.q); hi=S.yy<21
    for X,x in zip((S.T,S.K,S.I,S.A),keep): X[hi]=x[hi]
    g=[[(15.4,17),(14,20),(13.6,25),(13.3,30),(12.4,32.6),(10.6,33.6)],[(17.6,17.5),(17.6,21),(15.8,25.6),(15.0,29),(15.0,32)]]
    S.coat(M*(S.yy>18.8),t,G(g),zones(1.2,[(16.4,24.6,2.2,2.8),(15,28.5,1.6,1.9)]),zones(.30,[(16.4,23,2.6,.42)]),rnd=.07,line=.15,over_edge=lambda a:a[0]>14.4 and a[1]<31)
    for x in (10.9,11.75,12.6): S.shade(tube([(x+.4,32.7),(x+.05,33.3),(x,34)],[.12,.2,.2]),-.34,.05)
    for x in (8.2,9.05,9.9): S.shade(tube([(x+.4,32.4),(x+.05,32.9),(x,33.5)],[.12,.2,.2]),-.25,.05)
    head(S,h,p['head_s'],False); return S
def back(q=32,H=47):
    """the same dog from behind, still sitting, looking the other way"""
    p=BACK; S=Painter(44,H,q,seed=5); h=headmap(p['head_at'],p['head_deg'],p['head_s'],True); G=S.field
    for sx in (1,-1):
        X=lambda P:[(21+sx*(x-21),y) for x,y in P]; M=S.poly(spl(X([(26,33),(29,32.2),(31.6,32.8),(32.6,33.8),(31.8,34.7),(27,34.9)]))); t=S.form(M,.9,0); S.coat(M,t,G([X([(26,33.4),(32.4,33.8)])]),const(.9),const(.26),rnd=.06,line=.12,over_edge=False,order=(sx,.2))
        for x in (30.2,31.1,31.9): S.shade(tube(X([(x-.3,33.0),(x,33.6),(x,34.6)]),[.12,.2,.2]),-.3,.05)
    M=S.poly(spl(p['body'])); t=S.form(M,5.0,0,k=.36,ao=.25); t=t-.13*np.exp(-((S.xx-21)/.55)**2)*smoothstep(12,16,S.yy)+.06*np.exp(-((np.abs(S.xx-21)-1.4)/.8)**2)*smoothstep(12,16,S.yy)
    for sx in (1,-1): t=t-.16*np.exp(-((np.abs(np.hypot((S.xx-21-sx*5.6)/1.0,(S.yy-29.8)/1.15)-5.0))/.45)**2)*((S.xx-21)*sx<5.5)*smoothstep(23,27,S.yy)*(np.abs(S.xx-21)>.3)
    g=[]
    for sx in (1,-1): g+=[[(21+sx*x,y) for x,y in P] for P in ([(.4,8),(.5,14),(.8,20),(1.2,27),(1.4,33)],[(1.4,7),(2.2,11.5),(4.2,16),(5.6,22),(7,27),(8.4,33)],[(2.6,10),(5.4,16.2),(7.2,23),(9.4,29.5),(8.8,34)],[(1.5,15),(2.8,22),(4,28),(4.4,34)])]
    sad=_in(spl([(17.0,12.6),(21.2,11.4),(25.2,12.8),(28,17),(28.4,22.4),(26,24.2),(25,28),(22.6,31),(20,30.8),(17,28.4),(16.2,25),(13.8,23.2),(14.2,16.6)]))
    S.coat(M,t,G(g),zones(1.9,[(14,32,3,2.6),(28,32,3,2.6),(21,8,4,1.4)]),const(.46),mark=sad,rnd=.10,line=.21,wave=.2,over_edge=lambda a:a[1]<31.4)
    c=np.array(p['tail'][0]); M=S.poly(tube(*p['tail'])); t=S.form(M,1.3,.02,k=.38,ao=.36); g=[c,[(20,32.6),(16,35.4),(11.6,36.0),(9.6,38),(9,41.4),(10.2,45)],[(19,33),(13,33.8),(9,34.4),(6,37),(5.6,41),(7.4,45)]]
    S.coat(M,t,G(g),zones(1.9,[(12,35,5,2.8),(6.5,40,4,3.0)]),const(.48),mark=lambda a:float(a[0]>17.5),rnd=.11,line=.24,order=(-.8,1))
    head(S,h,p['head_s'],True); return S
if __name__=='__main__':
    A=sit(24); B=back(24); o=[]
    for S in (A,B):
        t=np.clip(S.T,0,1); m=S.I>0; w=np.where(S.K>.5,t*.62,t*.5+.5)*(S.I==FLESH)+(S.I==GLINT)*.95+(S.I==NOSE)*(t*.3)+(S.I==DARK)*.25+(S.I==EYE)*.05; o.append(np.where(m,w,.36)); o.append((~m).astype(np.float32))
    h=max(i.shape[0] for i in o); o=[np.pad(i,((0,h-i.shape[0]),(0,0)),constant_values=.36) for i in o]; o[1::2]=[cv2.resize(i,None,fx=.35,fy=.35,interpolation=cv2.INTER_AREA) for i in o[1::2]]; side=np.vstack([o[1],o[3]]); side=np.pad(side,((0,h-side.shape[0]),(0,0)),constant_values=1); cv2.imwrite((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../dog.png',np.hstack([o[0],o[2],side])*255)
