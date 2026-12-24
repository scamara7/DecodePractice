"""HOUSE ARMS, 38 x 43 cm. Everything is a drawing first (mask + thread colour + stitch direction), then sewn in passes, back to front."""
import os,sys; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np,cv2,functools
from atelier import *; from atelier import thread as T, lettering as L
import importlib.util
def _m(n):
    k='arms18_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
B=_m('borzoi'); W,H=38.,43.; CX=19.
class Pass:
    def __init__(s,q,w=W,h=H): s.q=q; s.w,s.h=int(round(w*q)),int(round(h*q)); s.M=np.zeros((s.h,s.w),np.float32); s.C=np.zeros((s.h,s.w,3),np.float32); s.F=np.zeros((s.h,s.w),np.float32)
    def poly(s,P):
        m=np.zeros((s.h,s.w),np.uint8); cv2.fillPoly(m,[np.round(np.asarray(P,float)*s.q*16).astype(np.int32)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
    def add(s,P,col,flow=0.,gap=0.):
        """P polygon in cm or a mask; col hex or callable(x,y)->rgb; flow degrees, array or callable"""
        m=P if isinstance(P,np.ndarray) and P.shape==s.M.shape else s.poly(P)
        if gap: g=grow(m,gap*s.q); s.M*=1-g
        ys,xs=np.where(m>.02)
        if not len(ys): return s
        sl=(slice(ys.min(),ys.max()+1),slice(xs.min(),xs.max()+1)); y,x=np.mgrid[sl]; x=x/s.q; y=y/s.q; a=m[sl]; k=a>.5; s.M[sl]=np.maximum(s.M[sl],a)
        c=col(x,y) if callable(col) else np.broadcast_to(hex2rgb(col),x.shape+(3,)); s.C[sl]=np.where((a>.02)[...,None],c,s.C[sl]); f=flow(x,y) if callable(flow) else flow; f=np.broadcast_to(np.asarray(f,np.float32),x.shape); s.F[sl]=np.where(a>.02,f,s.F[sl]); return s
    def sew(s,cv,**k):
        k={'thread_mm':.38,'max_mm':5.,'raise_mm':.6,**k}; return over(cv,T.satin(s.M,s.C,s.q,flow=k.pop('flow',s.F),**k)) if s.M.max()>.3 else cv
def arr(P,*o): return np.asarray(P,float)
def mir(P): P=np.asarray(P,float).copy(); P[...,0]=2*CX-P[...,0]; return P
def cords(cv,q,items,col,mat='metallic',raise_mm=1.3,**k):
    """couched bullion: list of (polyline cm, width cm)"""
    p=Pass(q)
    for P,w in items: p.M=np.maximum(p.M,p.poly(B.tube(P,[w]*len(P),4) if len(P)<40 else _strip(P,w)))
    return over(cv,T.satin(p.M,col,q,material=mat,thread_mm=.36,raise_mm=raise_mm,**k))
def _strip(P,w):
    P=np.asarray(P,float); d=np.gradient(P,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9; m=np.stack([-d[:,1],d[:,0]],1)*w/2; return np.concatenate([P+m,(P-m)[::-1]])
def rm(stops): return lambda t:ramp(np.clip(t,0,1).astype(np.float32),stops)
# ------------------------------------------------------------------ silk ribbon that turns over
def ribbon(p,path,w,face,back,twist,phase=0.,tail=True,n=26,edges=None):
    C=B.spl(path,False,n); s=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]); u=s/s[-1]; d=np.gradient(C,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; nn=np.stack([-d[:,1],d[:,0]],1); a=phase+u*twist*np.pi; c=np.cos(a); hw=w/2*np.sign(c)*np.maximum(np.abs(c),.16)*(1-.12*u)
    A,Z=C+nn*hw[:,None],C-nn*hw[:,None]; order=range(len(C)-1); F=rm(face); K=rm(back)
    for i in order:
        q4=np.array([A[i],A[i+1],Z[i+1],Z[i]]); q4=q4+(q4-q4.mean(0))*.04; lit=.52+.38*np.sin(a[i]*1.+.8)*(1 if c[i]>0 else -1)-.42*(1-abs(c[i]))**1.5+.18*np.dot(nn[i],(-.5,-.6)); col=(F if c[i]>0 else K)(np.array([lit]))[0]
        if tail and i>=len(C)-6: k=(i-(len(C)-6))/5.; mid=C[i]; nx=C[i+1]
        p.add(q4,rgb2hex(col),float(np.degrees(np.arctan2(nn[i,1],nn[i,0]))))
    if tail:                                             # swallow tail
        e=C[-1]; t=d[-1]; v=nn[-1]*abs(hw[-1]); col=(F if c[-1]>0 else K)(np.array([.62]))[0]
        for sg in (1,-1): p.add([e+sg*v-t*.1,e+sg*v*1.12+t*w*.62,e+t*.05,e-sg*v*.05-t*.1],rgb2hex(col),float(np.degrees(np.arctan2(nn[-1,1],nn[-1,0]))))
    if edges is not None: edges+= [(A[::2],.10),(Z[::2],.10)]
    return p
MANT=[([(21.6,8.3),(24.2,5.6),(27.4,4.0),(30.6,5.2),(32.6,8.2),(35.2,8.8),(36.8,6.6),(35.6,4.4)],2.5,3.2,.25),
      ([(21.8,8.6),(24.8,8.6),(27.6,8.0),(29.6,9.6),(28.8,12.0),(26.6,12.0),(26.3,10.4)],2.3,2.4,-.5),
      ([(21.2,8.0),(22.6,5.0),(24.8,2.4),(28.0,1.5),(31.0,2.6),(33.0,1.9)],1.9,2.3,.5)]
SH=[(12.2,16.9),(15.6,17.35),(19,17.0),(22.4,17.35),(25.8,16.9),(25.75,21),(25.5,25.2),(24.2,28.8),(21.9,31.6),(19,33.7),(16.1,31.6),(13.8,28.8),(12.5,25.2),(12.25,21)]
def shield(cv,q,c):
    out=B.spl(SH,corner=(0,2,4,9)); p=Pass(q); M=p.poly(out); yy,xx=np.mgrid[0:p.h,0:p.w]/q
    def field(col,col2,f):
        A,B_=hex2rgb(col),hex2rgb(col2)
        def g(x,y):
            u=(x-19)/1.12;v=(y-23.9)/1.12; a=(u+v)%1.; b=(u-v)%1.; e=np.minimum(np.minimum(a,1-a),np.minimum(b,1-b))<.075; dot=(np.hypot(a-.5,b-.5)<.10); return np.where((e|dot)[...,None],B_,A)
        return g
    im=None
    for j,(x0,x1,y0,y1) in enumerate(((0,19,0,23.9),(19,38,0,23.9),(0,19,23.9,43),(19,38,23.9,43))):
        m=M*((xx>=x0)&(xx<x1)&(yy>=y0)&(yy<y1)); a=j in(0,3); k=c['fieldA'] if a else c['fieldB']; g=field(*k,0)(xx,yy).astype(np.float32); cv=over(cv,T.tatami(m.astype(np.float32),g,q,flow=[28,-28,-28,28][j],thread_mm=.40,sheen=.75))
    return cv,out
def rot(P,a,at,s=1.): a=np.radians(a); P=np.asarray(P,float)*s; return np.stack([P[:,0]*np.cos(a)-P[:,1]*np.sin(a)+at[0],P[:,0]*np.sin(a)+P[:,1]*np.cos(a)+at[1]],1)
def ell(cx,cy,rx,ry,n=40): t=np.linspace(0,2*np.pi,n,endpoint=False); return np.stack([cx+rx*np.cos(t),cy+ry*np.sin(t)],1)
def charges(cv,q,c):
    S=c['silver']; ST=rm(S); a,b,d=Pass(q),Pass(q),Pass(q); cord=[]; thin=[]
    # 1 espresso martini
    at=(15.65,20.45); R=lambda P,k=0:rot(P,k,at,1.06); bowl=R([(-2.3,-2.1),(2.3,-2.1),(1.5,-1.0),(.22,.45),(-.22,.45),(-1.5,-1.0)]); cof=rm(['#2a120a','#4a2212','#8a4a22'])
    a.add(R([(-2.05,-1.75),(2.05,-1.75),(1.45,-.95),(.12,.3),(-.12,.3),(-1.45,-.95)]),lambda x,y:cof(.75-.35*np.abs(x-at[0]+.6)/1.5-.1*(y-at[1])),72)
    a.add(R([(-2.2,-1.95),(2.2,-1.95),(1.72,-1.28),(1.0,-1.12),(0,-1.2),(-1.0,-1.08),(-1.72,-1.28)]),lambda x,y:rm(['#a8713c','#d9a86c','#f3d8ac'])((y-at[1]+2.2)*-.4+.75),90,gap=.02)
    b.add(R(ell(0,-2.05,2.2,.46)),lambda x,y:rm(['#d2a067','#ecca98','#fbeacb'])(.7-.2*(x-at[0])/2),4)
    for x,y,k in ((-.62,-2.10,-18),(.12,-1.90,8),(.72,-2.14,30)): d.add(rot(ell(0,0,.36,.21),k,(at[0]+x*1.06,at[1]+y*1.06)),'#2a120a',k+90); thin.append((rot([(-.3,0),(.3,.02)],k,(at[0]+x*1.06,at[1]+y*1.06)),.055,'#8a5a30'))
    b.add(R([(-.13,.35),(.13,.35),(.10,1.0),(.09,2.1),(-.09,2.1),(-.10,1.0)]),S[2],0); b.add(R(ell(0,2.28,1.25,.27)),lambda x,y:ST(.65-.35*(x-at[0])),0,gap=.02)
    cord+=[(R([(-2.3,-2.05),(-1.55,-1.0),(-.2,.5)]),.13),(R([(2.3,-2.05),(1.55,-1.0),(.2,.5)]),.13),(R(ell(0,-2.05,2.28,.52,41)),.12)]
    thin.append((R([(-1.72,-1.45),(-1.25,-.85),(-.6,-.18)]),.12,'#fff6e6'))
    # 2 a sneaker on a cushion
    at=(22.2,20.0); k=.95; R=lambda P:rot(P,0,at,k); cu=rm(c['cushion']); cs=B.spl([(-2.95,1.0),(-1.5,1.22),(0,1.18),(1.5,1.22),(2.95,1.0),(2.55,1.95),(2.95,3.0),(1.5,2.72),(0,2.82),(-1.5,2.72),(-2.95,3.0),(-2.55,1.95)],corner=(0,4,6,10))
    a.add(R(cs),lambda x,y:cu(.98-.62*np.abs((y-at[1]-1.75)/1.0)**1.6-.10*np.abs(x-at[0])),lambda x,y:90+7*(x-at[0])); gcord=[(R(np.array(list(cs)+[cs[0]])[::3]),.12)]
    for sg in (-1,1): d.add(R([(sg*2.80,2.95),(sg*3.08,2.85),(sg*3.30,3.55),(sg*2.75,3.65)]),c['gold2'],0); d.add(R(ell(sg*2.93,2.95,.17,.17)),c['gold2'],40)
    sh=rm(c['shoe']); up=B.spl([(-2.45,.55),(-2.5,.05),(-1.95,-.28),(-1.2,-.50),(-.45,-.98),(.05,-1.55),(.25,-1.98),(.78,-1.95),(1.0,-1.35),(1.55,-1.08),(2.05,-1.35),(2.4,-1.62),(2.52,-.9),(2.45,.55)],corner=(0,13,6,7,11))
    b.add(R(up),lambda x,y:sh(.78-.16*(y-at[1])-.06*(x-at[0])),lambda x,y:np.where(x-at[0]<-1.05,35,80),gap=.03); sole=B.spl([(-2.6,.50),(0,.42),(2.55,.50),(2.68,.95),(2.4,1.18),(0,1.12),(-2.3,1.18),(-2.72,.95)],corner=(0,2)); d.add(R(sole),c['sole'],90)
    d.add(R(B.spl([(.55,.36),(.7,-.35),(1.15,-.95),(1.6,-.35),(1.75,.36)],corner=(0,2,4))),c['accent'],0); d.add(R([(2.02,-1.32),(2.42,-1.55),(2.52,-.9),(2.48,-.3),(2.1,-.4)]),c['accent'],0)
    thin+=[(R([(-1.35,.42),(-1.2,-.05),(-1.28,-.42)]),.07,c['ink']),(R([(-2.6,.80),(0,.74),(2.6,.80)]),.07,c['accent'])]+[(R([(-.75+.27*i,-.72-.31*i),(-.28+.27*i,-.52-.27*i)]),.13,c['ink'] if i%5==9 else '#ffffff') for i in range(4)]
    thin+=[(R([(-1.02,-.48),(-.42,-.18),(.2,-.8),(.72,-1.5)]),.07,c['ink'])]
    # 3 a car key
    at=(16.45,26.9); R=lambda P:rot(P,-24,at,1.0); fob=B.spl([(-1.1,-.9),(-.95,-1.25),(.95,-1.25),(1.1,-.9),(1.22,1.3),(.85,2.15),(0,2.35),(-.85,2.15),(-1.22,1.3)]); fb=rm(['#08090b','#1b1d22','#3c4048'])
    b.add(R([(-.30,-1.2),(-.30,-3.0),(0,-3.35),(.32,-3.0),(.32,-2.75),(.16,-2.6),(.32,-2.4),(.32,-2.1),(.14,-1.95),(.32,-1.75),(.32,-1.2)]),lambda x,y:ST(.72+.3*np.sin((x-at[0])*3)),-24)
    b.add(R(fob),lambda x,y:fb(.62-.22*(x-at[0])-.2*(y-at[1])),66,gap=.03); cord+=[(np.vstack([R(fob),R(fob)[:1]])[::3],.13)]
    for y,cc in ((-.62,S[3]),(.18,S[3]),(.98,c['accent'])): d.add(R(ell(0,y,.52,.31)),cc,-24)
    cord+=[(R(ell(0,2.75,.52,.52,31)),.13)]
    # 4 a padel racket and its ball
    at=(21.75,27.0); R=lambda P:rot(P,27,at,.98); hd=B.spl([(0,-3.05),(1.15,-2.75),(1.78,-1.75),(1.72,-.6),(1.0,.45),(.34,1.0),(-.34,1.0),(-1.0,.45),(-1.72,-.6),(-1.78,-1.75),(-1.15,-2.75)]); rk=rm(c['racket'])
    a.add(R(hd),lambda x,y:rk(.72-.17*(x-at[0])-.1*(y-at[1]+1)),27+90); cord+=[(np.vstack([R(hd),R(hd)[:1]])[::3],.13)]; hole=[(x*.46+(j%2)*.23,-1.35+j*.40) for j in range(-3,4) for x in range(-3,4)]
    for x,y in hole:
        if (x/1.30)**2+((y+1.35)/1.32)**2<1: d.add(R(ell(x,y,.115,.115,14)),c['ink'],27)
    d.add(R([(-.42,.42),(.42,.42),(.0,.86)]),c['ink'],27); b.add(R([(-.27,1.0),(.27,1.0),(.27,2.75),(-.27,2.75)]),c['ink'],27); d.add(R([(-.34,2.7),(.34,2.7),(.34,2.95),(-.34,2.95)]),c['accent'],27); thin+=[(R([(-.27,1.2+.32*i),(.27,1.36+.32*i)]),.07,S[2]) for i in range(5)]
    e=(23.25,28.15); d.add(ell(*e,.52,.52),'#d8e84a',40); thin+=[([(e[0]-.38,e[1]-.36),(e[0]-.02,e[1]-.02),(e[0]-.36,e[1]+.38)],.06,'#ffffff')]
    cv=a.sew(cv,sheen=1.0); cv=b.sew(cv,sheen=1.1); cv=cords(cv,q,cord,S[3],raise_mm=.8); cv=cords(cv,q,gcord,c['gold'],raise_mm=.8); cv=d.sew(cv,raise_mm=.9); return threads(cv,q,thin)
def threads(cv,q,thin):
    by={}
    for P,w,k in thin: by.setdefault(k,[]).append((P,w))
    for k,it in by.items(): cv=cords(cv,q,it,k,mat='rayon',raise_mm=.7)
    return cv
def helm(cv,q,c):
    o=(14.05,7.75); s=.94; R=lambda P:np.asarray(P,float)*s+o; h=rm(c['helm']); p=Pass(q); v=Pass(q); cx,cy=R([(5.6,5.0)])[0]
    shell=B.spl([(5.6,.15),(8.2,.95),(9.8,3.2),(10.05,5.8),(9.5,8.0),(8.7,9.35),(6.6,9.75),(4.2,9.6),(2.3,9.35),(.8,8.6),(.2,7.3),(.55,6.1),(1.1,5.2),(1.0,3.7),(1.7,2.0),(3.3,.65)],corner=(5,))
    def col(x,y):
        d=np.hypot((x-cx+1.6)/5.4,(y-cy+2.2)/5.6); t=.98-.80*d; t+=.22*np.exp(-((np.hypot(x-cx+.4,y-cy)-4.1)/.35)**2)*(x>cx); r=h(t); b=((y-cy)*.9+(x-cx)*.12); an=np.hypot(x-cx-.6,(y-cy-1.4)*1.02); st=(np.abs(an-4.62)<.30)|(np.abs(an-3.9)<.13); st&=False; return np.where(st[...,None],hex2rgb(c['stripe'])*(.72+.4*t[...,None]).clip(.5,1.12),r).clip(0,1)
    p.add(R(shell),col,lambda x,y:np.degrees(np.arctan2(y-cy+7.5,(x-cx+1.0)))+90); cv=over(cv,T.tatami(p.M,p.C,q,flow=p.F,thread_mm=.36,stitch_mm=4.6,sheen=1.1,raise_mm=.7)); tt=np.radians(np.linspace(-118,2,40)); p2=Pass(q); in_=p.poly(R(shell))
    for r_,w_ in ((4.55,.62),(3.86,.24)): z=_strip(np.stack([cx+.6+r_*np.cos(tt),cy+1.4+r_*np.sin(tt)],1),w_); m_=p2.poly(z)*in_; p2.add(m_,lambda x,y:hex2rgb(c['stripe'])*np.clip(1.08-.10*np.hypot(x-cx+2,y-cy+3),.55,1.1)[...,None].clip(0,1),lambda x,y:np.degrees(np.arctan2(y-cy-1.4,x-cx-.6)))
    p2.C=p2.C.clip(0,1); cv=p2.sew(cv,sheen=1.2,raise_mm=.8)
    vis=B.spl([(.95,3.6),(1.9,2.6),(4.2,2.2),(6.2,2.6),(7.1,3.7),(6.9,5.0),(5.6,5.75),(3.2,6.0),(1.5,6.0),(.55,5.6),(.65,4.6)]); vs=rm(c['visor'])
    v.add(R(vis),lambda x,y:vs((y-o[1]-2.2*s)/(3.9*s)+.10*np.sin((x-o[0])*1.4)),lambda x,y:90-6*(x-cx)); v.add(R(ell(7.55,4.25,.62,.62)),c['silver'][2],30,gap=.05)
    cv=v.sew(cv,sheen=1.4); g=Pass(q); g.add(R(B.spl([(1.7,3.6),(2.6,3.05),(3.7,2.85),(3.3,3.4),(2.4,3.75),(1.7,4.2)])),c['glint'],-20)
    for i in range(3): g.add(R([(1.1+i*.95,7.35+i*.12),(1.75+i*.95,7.42+i*.12),(1.55+i*.95,7.95+i*.12),(.95+i*.95,7.85+i*.12)]),c['ink'],10)
    cv=g.sew(cv,raise_mm=.9); ring=np.vstack([R(vis),R(vis)[:1]])[::2]; rim=R(B.spl([(.75,8.75),(2.3,9.5),(4.2,9.75),(6.6,9.9),(8.75,9.5)],False)); return cords(cv,q,[(ring,.17),(rim[::3],.26),(R(ell(7.55,4.25,.62,.62,31)),.10)],c['gold'])
def croissant(cv,q,c,at=(18.7,3.72),s=1.,tilt=-14):
    p=Pass(q,cv.shape[1]/q,cv.shape[0]/q); R0=2.02*s; yy,xx=np.mgrid[0:p.h,0:p.w]/q; a=np.radians(tilt); X=(xx-at[0])*np.cos(a)+(yy-at[1])*np.sin(a); Y=-(xx-at[0])*np.sin(a)+(yy-at[1])*np.cos(a); X=X+R0*.42
    th=np.degrees(np.arctan2(Y,X)); r=np.hypot(X,Y); TM=128.; v0=(r-R0); n=7; lean=v0/s*7.0; u=(th+lean*np.sign(th)*.9+TM)/(2*TM); k=np.floor(u*n); f=u*n-k; w=(3.25*np.cos(np.radians(np.clip(th,-TM,TM)/TM*78))**.72+.30)*s; puff=1+.10*np.sqrt(np.clip(1-(2*f-1)**2,0,1))-.05; hw=w/2*puff
    inside=(np.abs(th)<TM)&(v0<hw*1.06)&(v0>-hw*.92); v=v0/hw; M=np.clip(.5+np.minimum(np.minimum((hw*1.06-v0),(v0+hw*.92)),(TM-np.abs(th))*r*.0175)*q,0,1); M*=(np.abs(th)<TM+3)
    nx=np.cos(np.radians(th+tilt))*v; ny=np.sin(np.radians(th+tilt))*v; fd=np.where(k<n/2-.5,f,1-f); t=.60-.30*nx-.34*ny-.20*np.abs(v)**3+.24*np.sin(np.pi*np.clip(fd*1.05,0,1))-.34*np.exp(-(fd/.13)**2)-.10*np.exp(-((1-fd)/.1)**2)+.05*noise(p.w,p.h,.35*q,4)
    col=ramp(np.clip(t,0,1).astype(np.float32),c['pastry']); fl=th+tilt+18*np.sign(th)*(1-0*v)+np.where(k%2>0,5,-5); p.M=M.astype(np.float32); p.C=col.astype(np.float32); p.F=fl.astype(np.float32); cv=p.sew(cv,max_mm=4.,sheen=.85,raise_mm=1.1,thread_mm=.34)
    d=Pass(q,cv.shape[1]/q,cv.shape[0]/q); e=np.clip(1-np.abs(fd*w/n*2.2)*10/1.1,0,1)*(np.abs(v)<.93)*(np.abs(k-(n-1)/2)>.1); return cv
def torse(cv,q,c):
    p=Pass(q); f,b=rm(c['mantF']),rm(c['mantB'])
    for i in range(7):
        x=15.9+i*.89; K=f if i%2==0 else b; P=B.spl([(x-.12,8.42),(x+.12,7.5),(x+.75,7.12),(x+1.12,7.3),(x+.92,8.2),(x+.3,8.72)]); P[:,1]+=.045*(x+.45-19)**2*.55; p.add(P,lambda x_,y_,x=x,K=K:K(.95-.62*np.abs((x_-x-.3)*.5+(y_-7.7)*.55)-.15*(y_-7.4)),-52,gap=.03)
    return p.sew(cv,raise_mm=1.5,sheen=1.2)
@functools.lru_cache(2)
def dogmaps(q0=34):
    f=f'{HERE}/cache/ramp_{q0}.npz'
    if os.path.exists(f): z=np.load(f); return z['T'],z['K'],z['I'],z['A']
    S=_m('rampant').ramp_dog(q0); np.savez(f,T=S.T,K=S.K,I=S.I,A=S.A); return S.T,S.K,S.I,S.A
DS=.53; DX,DY=25.0,13.35
def dogs(cv,q,c):
    Tt,K,I,A=dogmaps(); w,h=int(24.5*DS*q),int(42*DS*q); rs=lambda a,m=cv2.INTER_AREA:cv2.resize(a,(w,h),interpolation=m); t=rs(Tt); k=rs(K,cv2.INTER_NEAREST); i=rs(I,cv2.INTER_NEAREST); m=rs((I>0).astype(np.float32)); an=rs(A,cv2.INTER_NEAREST)
    col=np.where((k>.5)[...,None],ramp(((t-.18)/.68).clip(0,1),c['coatD']),ramp(((t-.18)/.68).clip(0,1),c['coatL'])); 
    for j,hx in ((2,'#141110'),(3,'#0d0a09'),(4,'#ffffff'),(5,'#3a2a24')): col[i==j]=hex2rgb(hx)
    p=Pass(q); 
    for side in (0,1):
        X=DX if side==0 else 2*CX-DX-w/q; f=(lambda z:z) if side==0 else (lambda z:z[:,::-1]); x0,y0=int(round(X*q)),int(round(DY*q)); sl=(slice(y0,min(y0+h,p.h)),slice(max(x0,0),min(x0+w,p.w))); hh,ww=sl[0].stop-sl[0].start,sl[1].stop-sl[1].start; ox=max(0,-x0)
        g=lambda z:f(z)[:hh,ox:ox+ww]; a=np.degrees(g(an)); a=a if side==0 else 180-a; p.M[sl]=np.maximum(p.M[sl],g(m)); p.C[sl]=np.where((g(m)>.02)[...,None],g(col),p.C[sl]); p.F[sl]=a
    cv=p.sew(cv,thread_mm=.30,max_mm=4.5,sheen=.55,raise_mm=.5,density=1.1)
    # steel bracelets, with the watch on them
    eyes=[]; b=Pass(q); e=Pass(q); cd=[]; Sv=c['silver']
    for M_ in (lambda P:P,mir):
        U=lambda P:M_(np.asarray(P,float)*DS+(DX,DY)); C=B.spl([(10.2,10.5),(11.5,11.1),(13.0,11.3),(14.5,11.0),(15.8,10.3)],False,20); d=np.gradient(C,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; nn=np.stack([-d[:,1],d[:,0]],1); n=len(C)-1; seg=8
        b.add(U(_strip(C,2.0)),Sv[0],0)
        for j in range(seg):
            ii=np.linspace(j*n/seg+1.6,(j+1)*n/seg-1.6,4).astype(int); lit=.62+.36*np.cos((j/seg-.3)*4.6)
            for a0,a1,dl in ((-.92,-.40,-.05),(-.27,.27,.3),(.40,.92,-.2)): e.add(U(np.concatenate([C[ii]+nn[ii]*a0,(C[ii]+nn[ii]*a1)[::-1]])),rgb2hex(ramp(np.array([np.clip(lit+dl,0,1)],np.float32),Sv)[0]),0)
        ce=np.array((12.7,11.35)); e.add(U(ell(*ce,1.85,1.85,12)),Sv[2],20,gap=.02); cd.append((np.vstack([U(ell(*ce,1.85,1.85,12)),U(ell(*ce,1.85,1.85,12))[:1]]),.11)); dl=Pass(q)
        hd=B.headmap((12.6,3.4),10,.9); ey=hd([(5.55,-.45),(6.2,-1.15),(7.0,-1.3),(7.85,-.95),(7.4,-.42),(6.6,-.2)]); eyes.append((U(B.spl(ey,corner=(0,3))),U(ell(*hd([(6.5,-.92)])[0],.17,.16,14)),U(B.spl(hd([(5.2,-.35),(6.1,-1.4),(7.0,-1.6),(8.3,-1.05),(7.6,-.12),(6.5,.12)]),corner=(0,3)))))
        cd_=(U(ell(*ce,1.32,1.32)),U([(ce[0]-.17,ce[1]-1.05),(ce[0]+.17,ce[1]-1.05),(ce[0]+.17,ce[1]+.2),(ce[0]-.17,ce[1]+.2)])); b.dial=getattr(b,'dial',[])+[cd_]
    cv=b.sew(cv,raise_mm=.3); cv=e.sew(cv,material='metallic',raise_mm=.8,thread_mm=.3); k=Pass(q); g=Pass(q)
    for a_,b_ in b.dial: k.add(a_,c['dial'],35); g.add(b_,'#ffffff',0)
    cv=k.sew(cv,raise_mm=.9); cv=g.sew(cv,raise_mm=1.2,thread_mm=.3)
    for z,w_,rim in eyes: k.M*=0; k.add(rim,rgb2hex(ramp(np.array([.55],np.float32),c['coatL'])[0]),0); cv=k.sew(cv,raise_mm=.6,thread_mm=.3); k.M*=0; k.add(z,'#0d0907',0); cv=k.sew(cv,raise_mm=.8,thread_mm=.3); g.M*=0; g.add(w_,'#ffffff',20); cv=g.sew(cv,raise_mm=.8,thread_mm=.3)
    return cv
def motto(cv,q,c):
    f,b=rm(c['mottoF']),rm(c['mottoB']); yc=lambda x:39.2-.0105*(x-19)**2*-1*-1*1.; h=3.0; xs=np.linspace(4.9,33.1,60); cen=np.stack([xs,37.6+1.9*np.cos((xs-19)/14.1*np.pi/2)],1); tail=Pass(q); fold=Pass(q); main=Pass(q); cd=[]
    for M_ in (lambda P:P,mir):
        t=B.spl([(34.4,36.0),(36.4,35.0),(37.5,33.4)],False,20); a=B.spl([(29.6,35.0),(32.6,35.1),(35.4,34.3),(37.55,32.2)],False,20); z=B.spl([(37.0,35.0),(35.4,37.2),(32.6,38.3),(29.6,38.4)],False,20); P=np.concatenate([a,[(36.55,34.0)],z]); tail.add(M_(P),lambda x,y:f(.72-.30*np.sin((np.abs(x-19)-10.6)*.9)-.75*np.exp(-((np.abs(x-19)-10.6)/.9)**2)),lambda x,y,s=(1 if M_([(0,0)])[0][0]==0 else -1):90-s*12); cd+=[(M_(a)[::3],.12),(M_(z)[::3],.12),(M_([a[-1],(36.55,34.0),z[0]]),.12),(M_([(29.65,35.0),(29.65,38.4)]),.12)]
        fl=np.array([(33.05,37.6),(33.05,39.35),(29.75,38.5),(29.75,37.6)]); fold.add(M_(fl),lambda x,y:b(.15+.6*(np.abs(x-19)-10.7)/3.4),90)
    main.add(_strip(cen,h),lambda x,y:f(.80-.42*np.abs((x-19)/15)**2.4+.10*np.cos((x-19)*.75)),lambda x,y:90+(x-19)*1.0*-1)
    cv=tail.sew(cv,sheen=1.,max_mm=6.5); cv=cords(cv,q,cd,c['gold'],raise_mm=1.1); cd=[]; cv=fold.sew(cv); cv=over(cv,T.tatami(main.M,main.C,q,flow=main.F.astype(np.float32),thread_mm=.38,stitch_mm=5,sheen=1.)); d=np.gradient(cen,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; nn=np.stack([-d[:,1],d[:,0]],1); cd+=[((cen+nn*h/2)[::2],.15),((cen-nn*h/2)[::2],.15),(np.array([cen[0]-nn[0]*h/2,cen[0]+nn[0]*h/2]),.13),(np.array([cen[-1]-nn[-1]*h/2,cen[-1]+nn[-1]*h/2]),.13)]
    cv=cords(cv,q,cd,c['gold'],raise_mm=1.1); o=L.outline('SERO SED CERTE',FONT[0],FONT[1],2.4,tracking=.05,optical=.5); o=o.fit(w=24.6); o=o.at(0,0); hh=o.height
    def mp(x,y): X=19+x; s=-np.sin(x/14.1*np.pi/2)*1.9*np.pi/2/14.1; return X-y*s,37.6+1.9*np.cos(x/14.1*np.pi/2)+y+.02
    o=L.map_points(o,mp); m=L.raster(o,q,box=(0,0,W,H)); m=m if m.shape==cv.shape[:2] else cv2.resize(m,(cv.shape[1],cv.shape[0])); return over(cv,T.satin(m.astype(np.float32),c['mottoT'],q,thread_mm=.32,raise_mm=1.2,sheen=.9))
FONT=('PlayfairDisplay',800)
def build(q,c,only=None):
    cv=blank(W*q,H*q); on=lambda k:only is None or k in only
    if on('mantle'):
        for path,w,tw,ph in (MANT[2],MANT[0],MANT[1]):
            e=[]; p=Pass(q); ribbon(p,path,w,c['mantF'],c['mantB'],tw,ph,edges=e); ribbon(p,mir(path),w,c['mantF'],c['mantB'],-tw,-ph,edges=e); cv=p.sew(cv,sheen=1.2,max_mm=9,raise_mm=.5); cv=cords(cv,q,e,c['gold'],raise_mm=.7)
    if on('motto'): cv=motto(cv,q,c)
    if on('shield'): cv,out=shield(cv,q,c)
    if on('charges'): cv=charges(cv,q,c)
    if on('shield'):
        o=np.vstack([out,out[:1]]); cv=cords(cv,q,[(np.array([(19,17.1),(19,33.5)]),.26),(np.array([(12.3,23.9),(25.6,23.9)]),.26)],c['gold']); cv=cords(cv,q,[(o[::3],.62),(np.array([o[0]+(-.31,.0),o[0]+(.5,.03)]),.60)],c['gold'],raise_mm=1.8); M_=Pass(q).poly(out); cv=over(cv,T.satin(outline(grow(M_,-.44*q),.14*q),c['silver'][3],q,material='metallic',thread_mm=.34,raise_mm=.8))
    if on('dogs'): cv=dogs(cv,q,c)
    if on('helm'): cv=helm(cv,q,c)
    if on('crest'): cv=torse(cv,q,c); cv=croissant(cv,q,c)
    return cv
def _inset(out,d,q):
    t=np.gradient(out,axis=0); t/=np.linalg.norm(t,axis=1)[:,None]+1e-9; n=np.stack([-t[:,1],t[:,0]],1); c=out.mean(0); s=np.sign(((c-out)*n).sum(1)); return np.vstack([out+n*s[:,None]*d,(out+n*s[:,None]*d)[:1]])
