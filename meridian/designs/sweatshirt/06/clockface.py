"""5:59. A bedside clock's display, built bar by bar as cast tinted plastic with a lamp inside. All cm."""
import sys, math, functools, numpy as np, cv2
sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *
import shapely.geometry as sg
SUN=(.80,.60)                 # the way daylight travels across the cloth
SEG={'0':'abcdef','1':'bc','5':'acdfg','6':'acdefg','9':'abcdfg','8':'abcdefg',' ':''}
lin=lambda c: np.asarray(hex2rgb(c),np.float32)**2.2
unlin=lambda x: np.clip(x,0,1)**(1/2.2)
def bars(h,w,t,gap,cut=.10):
    """seven bars of one digit, origin top left, outer bars are trapezoids mitred at 45 degrees, middle one is a hexagon"""
    m=h/2; g=gap/2; k=g*math.sqrt(2)            # mitre gap measured square to the cut
    a=[(k+cut,0),(w-k-cut,0),(w-t-k*.0-g*.42,t-g*.0-.0),(t+g*.42,t)]
    a=[(k+cut*.0+.0,0),(w-k,0),(w-t-k,t),(t+k,t)]; d=[(x,h-y) for x,y in a]
    q=t/2; f=[(0,k),(t,t+k),(t,m-q-k*.35),(q,m-k*.62),(0,m-k*.62-q*.0)]
    f=[(0,k),(t,t+k),(t,m-q-g*.8),(q*.96,m-g*1.15),(0,m-g*1.15-q*.52)]
    e=[(x,h-y) for x,y in f]; b=[(w-x,y) for x,y in f]; c=[(w-x,h-y) for x,y in f]
    G=[(q+k*.9,m),(t+k*.55,m-q),(w-t-k*.55,m-q),(w-q-k*.9,m),(w-t-k*.55,m+q),(t+k*.55,m+q)]
    return dict(a=a,b=b,c=c,d=d,e=e,f=f,g=G)
def layout(text,h=19.,w=10.4,t=2.55,gap=.42,slant=8.,space=2.0,colon=2.5,one=True):
    """[(polygon, lit, axis)], bbox width. The leading place is a bare 1, as on every twelve hour clock"""
    x=0.; out=[]; s=math.tan(math.radians(slant)); sh=lambda P,x0: np.array([(x0+px+(h/2-py)*s,py) for px,py in P])
    for ch in text:
        if ch==':':
            r=t*.50
            for cy in (h*.30,h*.70):
                P=[(colon/2-r+c0*r,cy-r+c1*r) for c0,c1 in ((0,0),(2,0),(2,2),(0,2))]; out.append((sh(P,x),True,'dot'))
            x+=colon+space; continue
        only=one and x==0.; B=bars(h,w,t,gap)
        for k,P in B.items():
            if only and k not in 'bc': continue
            P=[(px-(w-t) if only else px,py) for px,py in P]; out.append((sh(P,x),k in SEG[ch],k))
        x+=(t if only else w)+space
    P=np.vstack([p for p,*_ in out]); x0,x1=P[:,0].min(),P[:,0].max(); return [(p-[(x0+x1)/2,h/2],l,k) for p,l,k in out],x1-x0,h
def raster(polys,W,H,cx,cy,pp,rd=.16):
    """anti-aliased mask of rounded polygons on a WxH px canvas"""
    m=np.zeros((H,W),np.uint8)
    for P in polys:
        q=sg.Polygon(P).buffer(-rd,join_style='mitre').buffer(rd,quad_segs=8); cv2.fillPoly(m,[np.round(((np.array(q.exterior.coords)+[cx,cy])*pp-.5)*64).astype(np.int32)],255,cv2.LINE_AA,6)
    return m.astype(np.float32)/255
def inside_dist(m,pp):
    d=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5)/pp; return blur(np.maximum(d-.5/pp,0),max(.6,.012*pp))
def local(P,W,H,cx,cy,pp,yy,xx):
    """coordinates along and across one bar, -1..1"""
    c=P.mean(0); u=P-c; w,v=np.linalg.eigh(u.T@u); ax=v[:,1]; L=np.abs(u@ax).max(); T=np.abs(u@v[:,0]).max(); dx,dy=xx-cx-c[0],yy-cy-c[1]; return (dx*ax[0]+dy*ax[1])/L,(dx*v[0,0]+dy*v[1,0])/T,L,T
def poly_dist(P,x,y,k=.10):
    """exact inside distance to a convex bar, corners eased by a soft minimum"""
    c=P.mean(0); q=[]
    for a,b in zip(P,np.roll(P,-1,0)):
        e=b-a; n=np.array([-e[1],e[0]])/np.hypot(*e); n=n if n@(c-a)>0 else -n; q.append((x-a[0])*n[0]+(y-a[1])*n[1])
    m=np.min(q,0); return np.maximum(m-k*np.log(sum(np.exp(-np.clip(v-m,0,3)/k) for v in q)),0).astype(np.float32)
def window_of(P,cx,cy,pp,W,H,pad=.3):
    x0,y0=np.floor((P.min(0)+[cx,cy]-pad)*pp).astype(int); x1,y1=np.ceil((P.max(0)+[cx,cy]+pad)*pp).astype(int); return slice(max(0,y0),min(H,y1)),slice(max(0,x0),min(W,x1))
def fields(text,W,H,cx,cy,pp,**kw):
    """per-pixel description of the display: mask lit/unlit, emission, normal, height"""
    L,w,h=layout(text,**kw); on=raster([p for p,l,_ in L if l],W,H,cx,cy,pp); off=raster([p for p,l,_ in L if not l],W,H,cx,cy,pp); em=np.zeros((H,W),np.float32); far=np.zeros((H,W),np.float32); D=np.zeros((H,W),np.float32); core=np.zeros((H,W),np.float32)
    for P,l,k in L:
        s=window_of(P,cx,cy,pp,W,H); yy,xx=np.mgrid[s].astype(np.float32); yy=(yy+.5)/pp; xx=(xx+.5)/pp; D[s]=np.maximum(D[s],poly_dist(P,xx-cx,yy-cy)); c_=P.mean(0); pr=(P-c_)@np.array(SUN); m_=raster([P],W,H,cx,cy,pp)[s] if False else (poly_dist(P,xx-cx,yy-cy)>0); far[s]=np.where(m_,((xx-cx-c_[0])*SUN[0]+(yy-cy-c_[1])*SUN[1]-pr.min())/np.ptp(pr),far[s])
        if not l: continue
        a,b,LL,T=local(P,W,H,cx,cy,pp,yy,xx)
        n=1 if k=='dot' else 2; e=0
        if k=='dot': c_=P.mean(0); a=(xx-cx-c_[0])/LL; b=(yy-cy-c_[1])/T
        for j in range(n): p=0 if n==1 else (-.42,.42)[j]; e=e+np.exp(-(((a-p)*LL/1.55)**2+(b*T/.92)**2))       # two dies behind every bar
        em[s]=np.maximum(em[s],.50+.62*np.minimum(e,1.25)); core[s]=np.maximum(core[s],e)
    return dict(L=L,on=on,off=off,em=em,core=core,d=D,far=far,w=w,h=h)
def relief(d,pp,edge=.42,top=.20):
    """pillow of a cast bar: rounded shoulders, nearly flat top. returns height cm, nx, ny, d"""
    u=np.clip(d/edge,0,1); z=top*np.sqrt(np.clip(1-(1-u)**2,0,1))+.02*np.clip(d,0,1.4); z=blur(z,max(.5,.02*pp)); gy,gx=np.gradient(z,1/pp); return z,gx,gy,d
def gloss(gx,gy,x,y):
    """what the plastic mirrors: a bright line along the shoulders that face the window, and the window itself lying across all the flat faces as one picture"""
    n=1/np.sqrt(1+gx*gx+gy*gy); l=np.array([-.50,-.62,.60]); l/=np.linalg.norm(l); s=np.clip((-gx*l[0]-gy*l[1]+l[2])*n,0,1); tilt=np.clip(1-n*n,0,1); bev=np.clip((s-.80)/.2,0,1)**2*smoothstep(.12,.45,tilt)
    u=x+.34*y+1.6*gx+9.5; v=y+.10*x+1.6*gy+2.6; e=.10; w=0
    for a0,a1 in((-6.2,-.35),(.35,6.2)):
        for b0,b1 in((-5.4,-.28),(.28,7.0)): w=w+smoothstep(a0-e,a0+e,u)*smoothstep(a1+e,a1-e,u)*smoothstep(b0-e,b0+e,v)*smoothstep(b1+e,b1-e,v)
    return bev.astype(np.float32),(w*np.clip(1.15-.07*(v+5),.25,1)*(1-smoothstep(.05,.35,tilt))).astype(np.float32)
