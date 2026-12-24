"""flat drawings -> soft relief -> copper-plate line. cm everywhere, y down."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import engrave as E
from scipy import sparse; from scipy.sparse.linalg import spsolve
LX,LY=-.62,-.78
def cr(p,closed=True,n=14):
    """smooth curve through points; a third value of 1 marks a hard corner"""
    P=[(a[0],a[1]) for a in p]; C=[len(a)>2 and a[2]==1 for a in p]; N=len(P); out=[]; P=np.array(P,float)
    for i in range(N if closed else N-1):
        p1,p2=P[i],P[(i+1)%N]; p0=P[i-1] if (closed or i>0) else p1*2-p2; p3=P[(i+2)%N] if (closed or i+2<N) else p2*2-p1
        if C[i]: p0=p1-(p2-p1)*.5
        if C[(i+1)%N]: p3=p2+(p2-p1)*.5
        d=lambda a,b:max(np.hypot(*(b-a))**.5,1e-4); t0=0; t1=t0+d(p0,p1); t2=t1+d(p1,p2); t3=t2+d(p2,p3); t=np.linspace(t1,t2,n,endpoint=False)[:,None]
        A1=(t1-t)/(t1-t0)*p0+(t-t0)/(t1-t0)*p1; A2=(t2-t)/(t2-t1)*p1+(t-t1)/(t2-t1)*p2; A3=(t3-t)/(t3-t2)*p2+(t-t2)/(t3-t2)*p3; B1=(t2-t)/(t2-t0)*A1+(t-t0)/(t2-t0)*A2; B2=(t3-t)/(t3-t1)*A2+(t-t1)/(t3-t1)*A3; out.append((t2-t)/(t2-t1)*B1+(t-t1)/(t2-t1)*B2)
    if not closed: out.append(P[-1:])
    return np.vstack(out)
def ell(cx,cy,rx,ry,rot=0,n=90,a0=0,a1=360):
    t=np.radians(np.linspace(a0,a1,n,endpoint=a1-a0<360)); c,s=np.cos(np.radians(rot)),np.sin(np.radians(rot)); x,y=rx*np.cos(t),ry*np.sin(t); return np.c_[cx+x*c-y*s,cy+x*s+y*c]
def limb(p,r,n=16):
    """tapered limb outline from joints p and radii r"""
    from shapely.geometry import Point,Polygon; from shapely.ops import unary_union
    c=cr(p,False,n); rr=np.interp(np.linspace(0,len(p)-1,len(c)),range(len(p)),r); 
    t=np.gradient(c,axis=0); t/=np.maximum(np.hypot(*t.T),1e-6)[:,None]; nn=np.c_[-t[:,1],t[:,0]]; g=[Polygon(np.vstack([c[i]+nn[i]*rr[i],c[i+1]+nn[i+1]*rr[i+1],c[i+1]-nn[i+1]*rr[i+1],c[i]-nn[i]*rr[i]])).buffer(.004) for i in range(len(c)-1)]+[Point(*c[i]).buffer(rr[i]) for i in range(len(c))]
    u=unary_union(g); u=u if u.geom_type=='Polygon' else max(u.geoms,key=lambda a:a.area); return np.array(u.exterior.coords)[:-1]
class Fig:
    def __init__(s,w,h,q): s.w,s.h,s.q=w,h,q; n=(int(round(h*q)),int(round(w*q))); s.n=n; z=lambda v=0.:np.full(n,v,np.float32); s.z,s.ang,s.alb,s.ol,s.sil,s.wash=z(),z(),z(),z(),z(),z(); s.id=np.zeros(n,np.int32); s.k=0; s.angs=[]; s.stars=[]; s.links=[]
    def poly(s,p,holes=()):
        m=np.zeros(s.n,np.uint8); f=lambda a:np.round(np.asarray(a)*s.q*16-8).astype(np.int32); cv2.fillPoly(m,[f(p)]+[f(h) for h in holes],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
    def puff(s,m,flat=0):
        """balloon the outline (a real membrane), so forms are round without ridges. flat .. 1 turns it into a plateau"""
        ys,xs=np.where(m>.5); 
        if len(ys)<9: return m*0,(0,0,0,0)
        y0,y1,x0,x1=max(ys.min()-2,0),ys.max()+3,max(xs.min()-2,0),xs.max()+3; c=m[y0:y1,x0:x1]; f=max(1.,max(c.shape)/170); r=cv2.resize(c,(max(8,int(c.shape[1]/f)),max(8,int(c.shape[0]/f))),interpolation=cv2.INTER_AREA); r=np.pad(r,2); ins=r>.45; idx=-np.ones(r.shape,int); idx[ins]=np.arange(ins.sum()); N=ins.sum(); yy,xx=np.where(ins); px=f/s.q; R=[],[],[]
        dg=np.full(N,4.+flat*(px**2)*60)
        for dy,dx in((0,1),(0,-1),(1,0),(-1,0)):
            j=idx[yy+dy,xx+dx]; k=j>=0; R[0].append(np.arange(N)[k]); R[1].append(j[k]); R[2].append(-np.ones(k.sum()))
        A=sparse.csc_matrix((np.concatenate(R[2]+[dg]),(np.concatenate(R[0]+[np.arange(N)]),np.concatenate(R[1]+[np.arange(N)]))),shape=(N,N)); u=spsolve(A,np.full(N,px*px)); g=np.zeros(r.shape,np.float32); g[ins]=np.sqrt(np.maximum(u,0)); g=cv2.resize(g[2:-2,2:-2],(c.shape[1],c.shape[0]),interpolation=cv2.INTER_CUBIC); d=cv2.distanceTransform((c>.5).astype(np.uint8),2,5)/s.q; e=np.sqrt(np.clip(d/(1.6*px),0,1)); g=blur(np.maximum(g,0),.02*s.q)*e*(c>.02); o=m*0; o[y0:y1,x0:x1]=g; return o,(y0,y1,x0,x1)
    def add(s,p,H=1.,ang=0,lift=.12,flat=0,alb=1.,line=1.,wash=1,holes=(),on=None,base=None,shape=None):
        m=s.poly(p,holes) if not isinstance(p,np.ndarray) or p.ndim==2 and p.shape[1]==2 else p
        if on is not None: m=m*on
        g,_=s.puff(m,flat); b=(np.median(s.z[(m>.5)&(s.sil>.5)]) if ((m>.5)&(s.sil>.5)).any() else 0) if base is None else base
        under=s.z if base is None and shape!='own' else np.full(s.n,b,np.float32); under=np.where(s.sil>.5,under,0); Z=(under if shape=='drape' else b)+lift+g*1.75*H; k=m>.5; s.z=np.where(k,Z,s.z); s.ang[k]=ang; s.alb=np.where(k,alb,s.alb).astype(np.float32); s.k+=1; s.id[k]=s.k; s.wash=np.where(k,wash,s.wash).astype(np.float32); s.sil=np.maximum(s.sil,m); s.ol*=1-m
        if line: s.ol=np.maximum(s.ol,s.rim(m,line))
        return m
    def rim(s,m,line):
        d=sdf(m)/s.q; gx,gy=cv2.Sobel(blur(m,1.2*s.q/50),-1,1,0),cv2.Sobel(blur(m,1.2*s.q/50),-1,0,1); nn=np.maximum(np.hypot(gx,gy),1e-5); lit=-(gx*LX+gy*LY)/nn; w=(.036+.034*smoothstep(-.5,.9,-lit*-1 if False else lit*-1*-1*-1*-1))*line; w=(.034+.040*np.clip(.5-.5*(-(gx*LX+gy*LY)/nn),0,1))*line; w=blur(w.astype(np.float32),1.5*s.q/50); return np.clip((w/2-np.abs(d-w/2))*s.q+.5,0,1).astype(np.float32)
    def line(s,p,w=.05,taper=1,depth=.03,on=None,smooth=True):
        """an engraved seam: swells in the middle, runs out at both ends"""
        c=cr(p,False,10) if smooth and len(p)>2 else np.array([a[:2] for a in p],float); c=E.strokes([np.c_[c,np.clip(np.sin(np.linspace(0,np.pi,len(c)))**.6 if taper else np.ones(len(c)),.35,1)*w*10]],s.n[1],s.n[0],s.q); c=c if on is None else c*on; s.ol=np.maximum(s.ol,c); s.z=s.z-c*depth
    def star(s,x,y,m): s.stars.append((x,y,m)); return len(s.stars)-1
    def render(s,lpcm=9.,amb=.2,cross=(.52,.80),light=False):
        g=E.from_height(s.z,s.q,mask=(s.sil>.5).astype(np.float32),ambient=amb,cast=.8); s.gray=g; g=np.clip(g,0,1)**.9*np.clip(s.alb,.05,1.6); g=np.clip(g*1.06,0,1); out=np.zeros(s.n,np.float32); outL=out.copy()
        for a in np.unique(s.ang[s.id>0]):
            m=((s.ang==a)&(s.id>0)).astype(np.float32); ys,xs=np.where(m>0); y0,y1,x0,x1=max(ys.min()-6,0),ys.max()+7,max(xs.min()-6,0),xs.max()+7; sl=np.s_[y0:y1,x0:x1]; e=E.line_engrave(np.ascontiguousarray(g[sl]),'form',lpcm,s.q,height=np.ascontiguousarray(s.z[sl]),bend=1.15,angle=float(a),cross=cross,mask=np.ascontiguousarray(m[sl]),min_mm=.2); out[sl]=np.maximum(out[sl],e*m[sl])
            if light: e=E.line_engrave(np.ascontiguousarray(np.clip(g[sl]*.92,0,1)),'form',lpcm,s.q,height=np.ascontiguousarray(s.z[sl]),bend=1.15,angle=float(a),cross=(.45,.78),mask=np.ascontiguousarray(m[sl]),min_mm=.2,invert=True); outL[sl]=np.maximum(outL[sl],e*m[sl])
        s.inkL=outL*(1-s.ol)*s.sil; s.ink=np.maximum(out,s.ol)*np.clip(s.sil*1.0,0,1); return s.ink
