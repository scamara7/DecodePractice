"""The stock at the neck, the saddle-cloth with the number, the race card along the hem."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *
from atelier import lettering as L, thread as T
import numpy as np, cv2
from sk_satin import *
from sk_silk import stitches
from shapely.geometry import Polygon, box as bxx
CX=54.2
def put(cv,im,box,pp):
    """over(), but only the touched window is copied: the print file is large"""
    x,y=int(round(box[0]*pp)),int(round(box[1]*pp)); H,W=cv.shape[:2]; x0,y0,x1,y1=max(x,0),max(y,0),min(x+im.shape[1],W),min(y+im.shape[0],H)
    if x1>x0 and y1>y0: cv[y0:y1,x0:x1]=over(cv[y0:y1,x0:x1],im[y0-y:y1-y,x0-x:x1-x],0,0)
    return cv
def lay(cv,z,m,box,pp,hexes,shade,extra=None,sh=.5,r=.3,gloss=.7,grain=.6):
    t,g=lit(z,m,pp,grain); im=colour(t,g,m,hexes,gloss)
    if extra is not None: k,hx=extra; im[...,:3]=im[...,:3]*(1-k[...,None])+np.clip(hex2rgb(hx)*(.45+.75*np.clip(t,0,1)[...,None]),0,1)*k[...,None]
    if sh: cv=put(cv,ink(drop(m,pp,r=r,a=sh),shade),box,pp)
    return put(cv,im,box,pp)
def spots(s,t,pp,p=1.2,r=.15):
    """woven pin spots that ride the folds"""
    a=(s/p); j=np.floor(a); b=t/p+.5*(j%2); dx=(b-np.floor(b)-.5)*p; dy=(a-j-.5)*p; return np.clip((r-np.hypot(dx,dy))*pp+.5,0,1)
# ---- stock
NECK=[(65.9,-1.2),(64.6,2.6),(62.9,8.0),(60.0,12.6),(56.6,16.2),(54.0,18.6)]
def pleat(u,seed,n=5): return 1.25*sum(a*n1(u*f+seed*1.7+i*5,seed+i) for i,(a,f) in enumerate(((.30,1.6),(.17,3.3),(.06,7.))))
def tail(P,w0,w1,pp,seed,cut):
    """one end of the stock: gathered at the knot, opening into pleats, cut on the slant and hemmed"""
    C=spline(P,160); b=bx(C,w1/2+2.2); s,t,Ln=st_field(C[::3],b,pp); q=np.clip(s/Ln,0,1); w=(w0+(w1-w0)*(1-(1-q)**1.9))/2; v=t/w; end=Ln-1.2+cut*v*w*.55
    m=np.clip((1-np.abs(v))*w*pp+.5,0,1)*np.clip((s+.2)*pp+.5,0,1)*np.clip((end-s)*pp+.5,0,1)
    f=pleat(v*1.25+.10*n1(s*.22,seed+40),seed); z=f*(1.25-.62*q)*1.0+.30*np.sqrt(np.clip(1-v**2,0,1)); z+=.05*n2(s*.55,v*2,seed+9)
    e=np.minimum((1-np.abs(v))*w,end-s); z+=.05*np.exp(-((e-.42)/.10)**2)-.05*np.exp(-((e-.62)/.05)**2)
    st=np.exp(-((e-.52)/.030)**2)*(np.sin(s*2*np.pi/.42)>-.3)*(pp>18)
    return z,m,b,(s,t,v),st
def stock(cv,c,pp,back=False):
    K,sh,sp=c['stock'],c['shade'],c['spot']
    if back:
        P=spline([(41.0,-1.6),(43.6,1.8),(48,4.1),(54.2,4.9),(60.4,4.1),(64.8,1.8),(67.4,-1.6)],140); z,m,b,(s,t,Ln,v)=ribbon(P,lambda u:np.full_like(np.asarray(u,float),4.7),pp,folds=((-.45,.20,.16,-.2,1.2,.08),(.10,.22,.18,-.2,1.2,.10),(.55,.18,.14,-.2,1.2,.06)),dome=.35,seed=5); return lay(cv,z,m,b,pp,K,sh,(spots(s,t,pp)*m,sp),.45)
    for sgn,seed in ((-1,3),(1,8)):
        P=np.array(NECK); P[:,0]=CX+sgn*(P[:,0]-CX); P=spline(P,140); z,m,b,(s,t,Ln,v)=ribbon(P,lambda u:4.9-1.7*np.clip(np.asarray(u,float),0,1)**2,pp,folds=((-.5,.2,.18,-.2,1.2,.10),(.0,.22,.2,-.2,1.2,.12),(.5,.18,.16,-.2,1.2,.08)),dome=.36,seed=seed); cv=lay(cv,z,m,b,pp,K,sh,(spots(s,t,pp)*m,sp),.45)
    for P,w0,w1,seed,cut in (([(54.6,19.6),(56.6,24.5),(58.9,31),(59.6,39.5)],3.0,8.6,21,-.8),([(53.7,19.6),(52.6,25),(50.2,32),(50.0,42.5)],3.2,9.4,34,.8)):
        z,m,b,(s,t,v),st=tail(P,w0,w1,pp,seed,cut); cv=lay(cv,z,m,b,pp,K,sh,(np.maximum(spots(s,t,pp)*m,0),sp),.55,.4)
    # knot: a turn of cloth pulled over itself
    P=spline([(50.2,18.1),(52.6,20.0),(55.8,20.4),(58.2,19.0)],90); z,m,b,(s,t,Ln,v)=ribbon(P,lambda u:4.0+1.9*np.sin(np.pi*np.clip(np.asarray(u,float),0,1)),pp,folds=((-.55,.2,.30,-.2,1.2,.2),(-.1,.24,.32,-.2,1.2,-.2),(.42,.2,.28,-.2,1.2,.15)),dome=1.0,seed=77,rnd=(1.3,1.3),edge=0); cv=lay(cv,z,m,b,pp,K,sh,(spots(s,t,pp)*m,sp),.7,.35)
    # the pin
    P=np.array([(49.4,25.6),(58.2,24.5)]); P=np.linspace(P[0],P[1],30); z,m,b,_=((*tube(P,.21,bx(P,1.2),pp)[:2],bx(P,1.2),0)); cv=lay(cv,z*1.0,m,b,pp,c['pin'],sh,None,.6,.12,1.2,0)
    for x,y,r in ((49.4,25.6,.46),(58.2,24.5,.46)):
        b=(x-1.5,y-1.5,x+1.5,y+1.5); n=int(round(3*pp)); yy,xx=(np.mgrid[0:n,0:n]+.5)/pp-1.5; q=np.hypot(xx,yy); m=np.clip((r-q)*pp+.5,0,1); cv=lay(cv,np.sqrt(np.clip(r*r-q*q,0,1)),m,b,pp,c['pin'],sh,None,.6,.12,1.2,0)
    return cv
# ---- saddle-cloth
def clothshape(g=0):
    """a cloth cut to hang: straight on the yoke, wider at the hem, round at the corners"""
    y0,y1=19.6,63.5; a=[(CX-16.6,y0),(CX+16.6,y0),(CX+18.6,y1-7)]; t=np.radians(np.arange(3,88,3)); r=7.2; ctr=(CX+18.6-r,y1-r); a+=[(ctr[0]+r*np.cos(q),ctr[1]+r*np.sin(q)) for q in t]; xb=np.linspace(11.0,-11.0,41); a+=[(CX+x,y1+.4*np.cos(np.pi/2*x/11.4)) for x in xb]; a+=[(2*CX-x,y) for x,y in a[3:3+len(t)][::-1]]; a+=[(CX-18.6,y1-7)]; return Polygon(a).buffer(g,join_style=1)
def number():
    o=L.outline('12','Ultra',400,30); o.glyphs[1].shift(-.55,0); o=o.fit(w=29.2); return L.map_points(o,lambda x,y:(x,y*1.42))
def drill(m,hx,pp,X,Y):
    """tackle twill: diagonal wales, a soft edge, no gloss"""
    e=np.maximum(sdf(m),0)/pp; q=min(1,max(0,(pp-14)/22)); w=(X*.92+Y*1.1)/.115; a=np.sin(2*np.pi*w); b=n2(X*9,Y*9,4); tone=1+q*(.10*a+.05*b)-.05*(1-q)+.05*n2(X*.3,Y*.2,8)-.10*np.exp(-(e-.36)/.12)*(e>.3)
    c=np.clip(hex2rgb(hx)*tone[...,None]+q*.03*np.clip(a,0,1)[...,None],0,1); return np.dstack([c,m]).astype(np.float32)
def saddlecloth(cv,c,pp):
    """the cloth itself carries nothing finer than half a millimetre, so it is laid at 50 px/cm at most; the stitched number is always drawn at full size"""
    q=min(pp,50.); b=(CX-24,18,CX+24,70); base=cloth(np.zeros((int(round((b[3]-b[1])*q)),int(round((b[2]-b[0])*q)),4),np.float32),c,q,b)
    if q<pp: a=base[...,3:4]; base=cv2.resize(np.concatenate([base[...,:3]*a,a],-1),(int(round((b[2]-b[0])*pp)),int(round((b[3]-b[1])*pp))),interpolation=cv2.INTER_CUBIC); a=np.clip(base[...,3:4],0,1); base=np.concatenate([np.clip(base[...,:3]/np.maximum(a,1e-3),0,1),a],-1)
    cv=put(cv,base,b,pp); del base; return digits(cv,c,pp)
def falls(X,Y): return n1((X-CX)*.115*(1-.10*(Y-20)/45)+4.3,3)*smoothstep(18,58,Y)*1.7+.10*n2(X*.22,Y*.07,14)+.16*n2(X*.09+Y*.05,Y*.12,15)
def cloth(cv,c,pp,b):
    g=clothshape(); o0=(0,0,b[2]-b[0],b[3]-b[1]); W,H=int(round((b[2]-b[0])*pp)),int(round((b[3]-b[1])*pp)); R=lambda q:L.raster(L.shape(q),pp,box=b)[:H,:W]; M=R(g); fit=lambda m:m if m.shape==(H,W) else cv2.resize(m,(W,H)); M=fit(M)
    Y,X=(np.mgrid[0:H,0:W].astype(np.float32)+.5)/pp; X+=b[0]; Y+=b[1]; e=cv2.GaussianBlur((np.maximum(sdf(M),0)/pp).astype(np.float32),(0,0),max(.6,.045*pp)); rim=1.05
    # the cloth hangs from the yoke: long soft falls, a lift at the lower corners
    fall=falls(X,Y)
    z=.40*np.sqrt(np.clip(1-(1-np.clip(e/1.3,0,1))**2,0,1))+fall-.05*np.exp(-((e-rim-.30)/.05)**2)+.05*n2(e*.2+X*.9,Y*.9,16)*np.exp(-((e-rim-.3)/.45)**2)
    if pp>20: z+=.004*min(1,(pp-20)/20)*np.sin((X+Y)*2*np.pi/.16)
    sh=ink(np.clip(drop(M,pp,r=.9,dx=.35,dy=.75,a=.62)*smoothstep(20.8,26,Y)+drop(M,pp,r=.2,dx=.06,dy=.12,a=.3),0,.8),c['shade']); cv=put(cv,sh,o0,pp)
    cv=lay(cv,z,M,o0,pp,c['cloth'],c['shade'],None,0,gloss=.35)
    # bound edge
    B=M*np.clip((rim-e)*pp+.5,0,1); zb=.34*np.sqrt(np.clip(1-((e-rim/2)/(rim/2))**2,0,1))+fall+.02*n2(X*2.3,Y*2.3,18); cv=lay(cv,zb,B,o0,pp,c['bind'],c['shade'],None,.25,.10,gloss=.8)
    gs=[g]; s1=stitches(W,H,pp,gs,rim-.14,b[0],b[1],.26,.10,.05); cv=put(cv,ink(s1*.85,c['needle']),o0,pp); s2=stitches(W,H,pp,gs,rim+1.0,b[0],b[1],.32,.12,.055); cv=put(cv,ink(s2*.9,c['bind'][1]),o0,pp)
    return cv
def digits(cv,c,pp):
    b=(CX-17,25,CX+17,58); W,H=int(round((b[2]-b[0])*pp)),int(round((b[3]-b[1])*pp)); R=lambda q:L.raster(L.shape(q),pp,box=b)[:H,:W]; fit=lambda m:m if m.shape==(H,W) else cv2.resize(m,(W,H))
    Y,X=(np.mgrid[0:H,0:W].astype(np.float32)+.5)/np.float32(pp); X+=b[0]; Y+=b[1]; fall=falls(X,Y).astype(np.float32)
    # number: twill on twill, satin edge
    n=number().at(CX,41.6); lo=L.grow_shape(n,.72,corner='round')
    dn=ink(np.clip(drop(fit(R(lo.geom)),pp,r=.35,dx=.10,dy=.18,a=.42),0,.6),c['shade']); cv=put(cv,dn,b,pp)
    f=(1+.32*np.clip(-cv2.Sobel(fall,cv2.CV_32F,1,0,ksize=3)*pp/8*.9,-.6,.6))[...,None]
    for o,k,e2,wd in ((lo,'num2','edge2',.30),(n,'num','edge',.34)):
        m=fit(R(o.geom)); t=drill(m,c[k],pp,X,Y); t[...,:3]=np.clip(t[...,:3]*f,0,1); cv=put(cv,t,b,pp); q=T.satin(np.clip(m-fit(R(L.grow_shape(o,-wd,corner='round').geom)),0,1),c[e2],pp,raise_mm=.9,max_mm=6); q[...,:3]=np.clip(q[...,:3]*f,0,1); cv=put(cv,q,b,pp)
    return cv
# ---- race card
CARD='NOON (12) 5 YRS.  DISTANCE: ALL DAY.  FORM: LATE, LATE, 1ST'
def racecard(cv,c,pp,w,y,box):
    o=L.outline(CARD,'PlayfairDisplay',900,2,.045,features={'lnum':1})
    for q in o.glyphs: q.skew(12)
    o=o.fit(w=w).at(CX,y); return put(cv,T.satin(L.raster(L.grow_shape(o,.022,corner='round'),pp,box=box),c['card'],pp,thread_mm=.3,raise_mm=.8,sheen=.9),box,pp)
