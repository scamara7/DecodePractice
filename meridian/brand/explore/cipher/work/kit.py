import sys, math, numpy as np
sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
from atelier.core import *
from shapely.geometry import Polygon, LineString, Point, box, MultiPolygon
from shapely.ops import unary_union as U
from shapely import affinity as AF
def bez(p0,p1,p2,p3=None,n=60):
    t=np.linspace(0,1,n)[:,None]; P=[np.array(p,float) for p in (p0,p1,p2)]
    if p3 is None: return (1-t)**2*P[0]+2*t*(1-t)*P[1]+t*t*P[2]
    p3=np.array(p3,float); return (1-t)**3*P[0]+3*t*(1-t)**2*P[1]+3*t*t*(1-t)*P[2]+t**3*p3
def arc(cx,cy,r,a0,a1,n=180,ry=None):
    a=np.radians(np.linspace(a0,a1,n)); return np.c_[cx+r*np.cos(a),cy+(ry or r)*np.sin(a)]
def join(*segs): 
    out=[]
    for s in segs:
        for p in np.atleast_2d(np.array(s,float)):
            if not out or np.hypot(*(p-out[-1]))>1e-6: out.append(p)
    return np.array(out)
def poly(*segs): return Polygon(join(*segs)).buffer(0)
def st(pts,w,cap=2,js=2): return LineString(join(pts)).buffer(w/2,cap_style=cap,join_style=js,mitre_limit=20,resolution=64)
def rings(g):
    for p in getattr(g,'geoms',[g]):
        if p.geom_type!='Polygon' or p.area<1: continue
        yield np.array(p.exterior.coords)[:-1]
        for i in p.interiors: yield np.array(i.coords)[:-1]
# ---- Schneider fit, corner aware
def _fit(P,t0,t1,err,out):
    n=len(P); d=np.hypot(*(P[-1]-P[0]))
    if n==2: out.append((P[0],P[0]+t0*d/3,P[-1]+t1*d/3,P[-1])); return
    u=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; u/=u[-1]
    for it in range(12):
        b0=(1-u)**3;b1=3*u*(1-u)**2;b2=3*u*u*(1-u);b3=u**3
        A1=b1[:,None]*t0;A2=b2[:,None]*t1;R=P-(b0+b1)[:,None]*P[0]-(b2+b3)[:,None]*P[-1]
        C=np.array([[np.sum(A1*A1),np.sum(A1*A2)],[np.sum(A1*A2),np.sum(A2*A2)]]);X=np.array([np.sum(A1*R),np.sum(A2*R)])
        try: a=np.linalg.solve(C,X)
        except Exception: a=np.array([d/3,d/3])
        if a[0]<d*1e-3 or a[1]<d*1e-3: a=np.array([d/3,d/3])
        c=(P[0],P[0]+t0*a[0],P[-1]+t1*a[1],P[-1])
        Q=b0[:,None]*c[0]+b1[:,None]*c[1]+b2[:,None]*c[2]+b3[:,None]*c[3]
        e=np.hypot(*(Q-P).T); k=int(np.argmax(e))
        if e[k]<err: out.append(c); return
        D1=3*((1-u)**2)[:,None]*(c[1]-c[0])+6*(u*(1-u))[:,None]*(c[2]-c[1])+3*(u*u)[:,None]*(c[3]-c[2])
        D2=6*(1-u)[:,None]*(c[2]-2*c[1]+c[0])+6*u[:,None]*(c[3]-2*c[2]+c[1])
        den=np.sum(D1*D1,1)+np.sum((Q-P)*D2,1); num=np.sum((Q-P)*D1,1)
        u=np.clip(u-np.where(np.abs(den)>1e-9,num/np.where(np.abs(den)>1e-9,den,1),0),0,1)
        if np.any(np.diff(u)<=0): break
    k=min(max(k,1),n-2); t=P[k+1]-P[k-1]; t=t/np.hypot(*t)
    _fit(P[:k+1],t0,-t,err,out); _fit(P[k:],t,t1,err,out)
def ringpath(P,err=.12,corner=9,f='%.2f'):
    keep=np.hypot(*(P-np.roll(P,1,0)).T)>.02; P=P[keep]; n=len(P)
    a=P-np.roll(P,1,0); b=np.roll(P,-1,0)-P
    la=np.hypot(*a.T); lb=np.hypot(*b.T)
    ang=np.degrees(np.abs(np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],np.sum(a*b,1))))
    long_=lambda L: L>45
    c=np.where((ang>corner)|(((la>45)|(lb>45))&(ang>.05)) )[0]
    # merge collinear
    if len(c)==0: c=np.array([0,n//2])
    s=''; F=lambda p:(f%p[0]).rstrip('0').rstrip('.')+' '+(f%p[1]).rstrip('0').rstrip('.')
    s='M'+F(P[c[0]])
    for i in range(len(c)):
        i0,i1=c[i],c[(i+1)%len(c)]
        if i1<=i0: i1+=n
        S=P[np.arange(i0,i1+1)%n]
        ch=S[-1]-S[0]; L=np.hypot(*ch)
        dev=np.max(np.abs((S-S[0])@np.array([-ch[1],ch[0]])/max(L,1e-9)))
        if len(S)==2 or dev<.06: s+='L'+F(S[-1]); continue
        # tangents: use neighbours; if corner follows long line smoothly use that dir
        t0=S[1]-S[0]; t1=S[-2]-S[-1]
        if ang[i0%n]<corner and la[i0%n]>45: t0=a[i0%n]
        if ang[i1%n]<corner and lb[i1%n]>45: t1=-b[i1%n]
        t0=t0/np.hypot(*t0); t1=t1/np.hypot(*t1); out=[]; _fit(S,t0,t1,err,out)
        for q in out: s+='C'+F(q[1])+' '+F(q[2])+' '+F(q[3])
    return s+'Z'
def topath(g,**k): return ''.join(ringpath(r,**k) for r in rings(g))
def rawpath(g): return ''.join('M'+'L'.join('%.2f %.2f'%tuple(p) for p in r)+'Z' for r in rings(g))
def vb(g,m=.06,square=True):
    x0,y0,x1,y1=g.bounds; w,h=x1-x0,y1-y0; s=max(w,h)*(1+2*m)
    if not square: 
        q=max(w,h)*m; return x0-q,y0-q,w+2*q,h+2*q
    return (x0+x1)/2-s/2,(y0+y1)/2-s/2,s,s
def tile(g,px,fg='#000000',bg='#ffffff',path=None,m=.06):
    v=vb(g,m); mk=path_mask(path or rawpath(g),px,px,v,rule='evenodd'); return on(ink(mk,fg),bg)
