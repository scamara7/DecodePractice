"""The leather and the brass. Leather is a height map (cut edge, crease, pores, folds) under one lamp; the buckle is a real 3-D model."""
import numpy as np, cv2, math
from atelier.core import *
from atelier import thread as T, lettering as LT
def fbm(X,Y,s,seed,o=4):
    """noise fixed to centimetres, not pixels"""
    g=rng(seed); out=0; a=1; tot=0
    for k in range(o):
        t=g.random((256,256)).astype(np.float32); fx=(X/s*2**k)%255; fy=(Y/s*2**k)%255; i=np.floor(fx); j=np.floor(fy); u=fx-i; v=fy-j; u=u*u*(3-2*u); v=v*v*(3-2*v); i=i.astype(int); j=j.astype(int); out=out+a*((t[j,i]*(1-u)+t[j,(i+1)%256]*u)*(1-v)+(t[(j+1)%256,i]*(1-u)+t[(j+1)%256,(i+1)%256]*u)*v); tot+=a; a*=.5
    return (out/tot).astype(np.float32)
def leather(mask,pp,hexc,x0=0.,y0=0.,seed=5,thick=.28,edge=.22,crease=.38,wear=1.,fold=None,emboss=None,gloss=1.,edgehex=None):
    """mask -> leather. fold: extra height in cm. emboss: mask pressed in. x0,y0 = cm offset so the hide does not repeat"""
    H,W=mask.shape; yy,xx=np.mgrid[0:H,0:W].astype(np.float32)/pp; X=xx+x0+50; Y=yy+y0+50; m=(mask>.5).astype(np.uint8); d=cv2.distanceTransform(cv2.copyMakeBorder(m,2,2,2,2,cv2.BORDER_CONSTANT),cv2.DIST_L2,5)[2:-2,2:-2]/pp
    h=thick*np.sqrt(np.clip(1-(1-np.clip(d/edge,0,1))**2,0,1)); 
    if crease: h-=.045*np.exp(-((d-crease)/.045)**2)                       # the hot creasing iron run along the edge
    pore=fbm(X,Y,.11,seed,3); big_=fbm(X,Y*1.6,2.4,seed+1,4); wr=fbm(X*1.0+big_*1.5,Y*.35,.5,seed+2,4); h+=.012*(pore-.5)*2+.05*(big_-.5)-.014*np.exp(-((wr-.5)/.05)**2)*smoothstep(.45,.75,fbm(X,Y,3.1,seed+3,3))
    if fold is not None: h=h+fold
    if emboss is not None: e=blur(emboss,.05*pp); h-=.12*e; h+=.03*(blur(emboss,.22*pp)-e)*(1-emboss)
    h=blur(h,.012*pp) if pp>40 else h; gy,gx=np.gradient(h*pp); gx*=1.25; gy*=1.25; nz=1/np.sqrt(1+gx*gx+gy*gy); nx,ny=-gx*nz,-gy*nz; L=np.float32([-.45,-.58,.68]); L/=np.linalg.norm(L); df=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1); Hh=L+np.float32([0,0,1]); Hh/=np.linalg.norm(Hh); nh=np.clip(nx*Hh[0]+ny*Hh[1]+nz*Hh[2],0,1)
    c=np.maximum(hex2rgb(hexc),.015)**2.2; w=(big_-.5)*.5; al=1+w+(pore-.5)*.28; dark=1-.50*np.exp(-(d/.16)**2); base=c*(al*dark)[...,None]
    base=base+(np.clip(c*1.9+.02,0,1)-base)*(wear*.35*smoothstep(.52,.78,fbm(X,Y,1.3,seed+4,4))*np.exp(-((d-.16)/.12)**2))[...,None]
    if emboss is not None: base*=(1-.42*emboss)[...,None]
    if edgehex: k=np.exp(-(d/.055)**2)[...,None]; base=base*(1-k)+(hex2rgb(edgehex)**2.2)*k
    im=base*(.24+1.05*df)[...,None]+gloss*(.16*nh**26+.10*nh**120*(.6+.8*pore)+.055*nh**6)[...,None]*np.clip(.45*np.float32([1,.93,.82])+.55*(c/c.max())**.6,0,1); return np.dstack([np.clip(im,0,1)**(1/2.2),mask]).astype(np.float32)
def shadow_of(mask,pp,lift,op=.8): out=blank(mask.shape[1],mask.shape[0]); out[...,3]=T._contact((mask>.5).astype(np.float32),pp,lift,op); return out
def stitches(d,col,W,H,pp,mm=3.4,th=.75): return T.running_stitch(d,col,W,H,pp,stitch_mm=mm,gap_mm=1.0,thread_mm=th,strands=1,material='cotton',wander=.35)
def buckle_scene():
    pts=[(-1.0,2.55),(1.6,2.55),(1.95,2.2),(1.95,-2.2),(1.6,-2.55),(-1.0,-2.55)]
    import numpy as np
    def arc(cx,cy,r,a0,a1,n=10): return [(cx+r*np.cos(np.radians(a)),cy+r*np.sin(np.radians(a)),0) for a in np.linspace(a0,a1,n)]
    p=[(2.35,2.62,0)]+[(x,2.62,0) for x in np.linspace(2.2,-1.2,12)]+arc(-1.35,1.97,.65,90,180)+[(-2.0,1.7,0),(-2.0,-1.7,0)]+arc(-1.35,-1.97,.65,180,270)+[(x,-2.62,0) for x in np.linspace(-1.2,2.2,12)]+[(2.35,-2.62,0)]
    tube(p,.30); 
    for s in (1,-1): put(sphere(.40),2.35,s*2.62,0)
    r=[(0,-1.92),(.40,-1.92),(.46,-1.86),(.46,1.86),(.40,1.92),(0,1.92)]; put(lathe(r),-2.0,0,.02)               # the roller
    tube([(1.35,0,-.10),(1.2,0,.42),(.6,0,.62),(-.6,0,.66),(-1.5,0,.64),(-2.05,0,.56),(-2.42,0,.42)],[.24,.25,.24,.22,.20,.19,.14])
def buckle(w_px,h_px,mat='brass',samples=40):
    from atelier import three as R
    src=__import__('inspect').getsource(buckle_scene).replace("tube(p,.30)",f"tube(p,.30,mat='{mat}')").replace("sphere(.40)",f"sphere(.40,mat='{mat}')").replace("lathe(r)",f"lathe(r,mat='{mat}')").replace(".14])",f".14],mat='{mat}')")
    return R.render(src+"\nbuckle_scene()",w_px,h_px,samples=samples,cam='front',lights='product',fit=.96)
def ring_scene():
    import numpy as np
    tube([(2.2*np.cos(a),2.2*np.sin(a)-.2,0) for a in np.linspace(np.radians(-25),np.radians(205),40)]+[(x,-1.13-.0*x,0) for x in np.linspace(-1.9,1.9,16)],.27,closed=True,mat='brass')
def plate_scene():
    from shapely.geometry import box as sb, Point
    from shapely import affinity as sa
    p=sb(-5.1,-1.65,5.1,1.65).buffer(.35); a=outline_text('NOON','Gloock-400',1.62,tracking=.16); b=outline_text('DOES NOT SHARE','SpecialGothicExpandedOne-400',.50,tracking=.16)
    def at(g,x,y): c=g.bounds; return sa.translate(g,x-(c[0]+c[2])/2,y-(c[1]+c[3])/2)
    t=at(a,0,.42).union(at(b,0,-1.17)); holes=Point(-4.75,0).buffer(.12).union(Point(4.75,0).buffer(.12))
    solid(p.difference(t),.34,.07,mat=('brass',dict(rough=.22))); put(solid(p.buffer(-.1),.10,.02,mat=('enamel',dict(color='#1a100a'))),0,0,.02)
    for s in (-1,1): put(screw(.26,22*s,mat='brass'),s*4.72,0,.36)
def shot(fn,w,h,samples=48):
    import inspect; from atelier import three as R
    return R.render(inspect.getsource(fn)+f"\n{fn.__name__}()",w,h,samples=samples,cam='front',lights='product',fit=.96)
