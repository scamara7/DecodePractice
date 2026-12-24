"""the sign: painted steel cans, glass, bulbs, all lit by its own neon. units cm on a 48 x 57 sheet"""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import light as Lt, lettering as L; import importlib; K=importlib.import_module("atelier.ink")
import copy, shapely, shapely.geometry as sg, shapely.affinity as sa, functools
W,H=48.,71.
def P(d): return sg.Polygon(np.concatenate(Lt.strokes(d))).buffer(0)
def rr(x,y,w,h,r=.8): return sg.box(x+r,y+r,x+w-r,y+h-r).buffer(r)
def limb(pts,F=1.22):            # (x,y,radius) hull chain = a muscled limb
    g=[sg.Point(a[0],a[1]).buffer(a[2]*F,32) for a in pts]; return shapely.union_all([g[i].union(g[i+1]).convex_hull for i in range(len(g)-1)])
def ring(g,smooth=.17):
    g=g.buffer(smooth).buffer(-2*smooth).buffer(smooth); g=max(getattr(g,'geoms',[g]),key=lambda q:q.area); return np.array(g.exterior.coords)
# ---- divers, drawn as solid bodies then bent in glass
def d1():   # up on her toes, arms already gone
    arm=limb([(0,1.45,.38),(1.05,.1,.27),(1.95,-1.35,.2),(2.35,-2.05,.15)]); b=limb([(-.05,1.2,.3),(.1,1.75,.7),(-.02,3.0,.5),(-.22,4.1,.7)]); leg=limb([(-.22,4.1,.68),(.0,5.6,.5),(.12,6.6,.33),(-.08,7.5,.35),(-.05,8.7,.18),(.4,9.25,.13)])
    return shapely.union_all([limb([(-.1,-.05,.60),(-.05,.8,.3)]),b,arm,leg]),sg.Polygon([(-1.6,2.15),(1.6,1.75),(1.4,4.2),(-1.6,5.2)]),sg.box(-1,-1,1,-.12),(-.1,-.05)
def d2():   # swan: chest high, back arched, arms wide
    return shapely.union_all([limb([(4.85,-1.55,.60),(4.05,-.8,.31)]),limb([(3.9,-.62,.38),(3.0,-.05,.72),(1.6,.35,.55),(.55,.35,.7)]),limb([(.5,.35,.70),(-1.3,.2,.48),(-2.9,-.35,.31),(-3.6,-.55,.34),(-5.0,-1.3,.17),(-5.85,-1.75,.12)]),
        limb([(3.35,-.3,.4),(2.5,-1.8,.26),(1.45,-3.1,.19),(.95,-3.7,.14)]),limb([(3.4,.1,.4),(4.3,1.5,.26),(4.75,2.9,.19),(4.85,3.6,.14)])]),sg.Polygon([(-.5,1.6),(-.1,-1.2),(2.55,-1.05),(3.0,1.5)]),sg.Polygon([(4.4,-2.6),(6,-2.6),(6,-.9),(5.35,-.9)]),(4.85,-1.55)
def d3():   # the entry
    return shapely.union_all([limb([(-.25,.1,.58),(-.1,-.8,.3)]),limb([(0,-1.1,.32),(.08,-1.75,.7),(-.02,-3.0,.5),(-.18,-4.1,.7)]),limb([(-.18,-4.1,.68),(.0,-5.7,.48),(.22,-6.9,.31),(.2,-7.6,.34),(.6,-8.9,.17),(.95,-9.7,.11)]),
        limb([(.15,-1.45,.38),(.72,.2,.27),(.82,1.9,.2),(.7,2.8,.15)])]),sg.Polygon([(-1.6,-2.1),(1.6,-1.75),(1.4,-4.2),(-1.6,-5.1)]),sg.box(-1.4,.15,.42,1.2),(-.25,.1)
def fig(d,x,y,r,k):
    b,su,cap,h=d(); f=lambda g:pose(g,x,y,r,k); return f(b),f(b.buffer(-.02).intersection(su)),f(sg.Point(h).buffer(.6*1.22+.03).intersection(cap))
def pose(g,x,y,r=0,s=1.): return sa.translate(sa.scale(sa.rotate(g,r,origin=(0,0)),s,s,origin=(0,0)),x,y)
# ---- layout
BLADE=P('M28.0 11L37.4 11L36.5 47.4C36.4 48.6 35.7 49.2 34.7 49.2L30.4 49.2C29.4 49.2 28.7 48.6 28.6 47.4Z')
SCRIPT=P('M1.2 14.4C1.2 11.6 3.4 10.4 6.4 10.1L41.6 5.9C45.2 5.5 47.2 7.2 46.8 10.2L46.2 15.0C45.9 17.6 44.2 18.8 41.6 19.1L22 21.3C17 21.9 14.5 23.2 9.6 23.0C3.6 22.8 1.2 20.0 1.2 14.4Z')
POOL=P('M1.2 31.5C1.2 26.6 5 25.2 9.4 25.0C14 24.8 15.6 23.4 19.4 23.2C24.8 22.9 27.6 25.8 27.6 31.2C27.6 37.4 25.2 41.4 19.6 41.5C15.4 41.6 14.4 39.0 10.4 39.8C4.6 41 1.2 37.2 1.2 31.5Z')
BOARD=rr(.8,41.0,27.2,9.6,.45); GLASS=rr(1.45,41.65,25.9,8.3,.25); VACB=rr(9.6,51.3,18.4,4.3,.9); TVB=P('M1.0 51.9C3.2 51.2 6.2 51.2 8.4 51.9C8.9 53 8.9 54.4 8.4 55.3C6.2 56 3.2 56 1.0 55.3C.5 54.4 .5 53 1.0 51.9Z')
ACL=np.concatenate(Lt.strokes('M42.2 16.5C44.6 21 44.8 28 44.2 34C43.4 42.6 42.2 49.6 36.6 52.2'))
def arrow():
    p=ACL; t=np.linspace(0,1,len(p)); d=np.gradient(p,axis=0); n=np.c_[-d[:,1],d[:,0]]/np.hypot(*d.T)[:,None]; w=(1.05+.75*(1-t))[:,None]; body=sg.Polygon(np.r_[p+n*w,(p-n*w)[::-1]]).buffer(0)
    e=p[-1]; u=np.array([-1.,.22]); u/=np.hypot(*u); v=np.array([-u[1],u[0]]); return body.union(sg.Polygon([e-u*.9+v*2.7,e+u*6.0,e-u*.9-v*2.7,e+u*.3])).buffer(-.12).buffer(.24).buffer(-.12)
ARROW=arrow(); TILES=[(32.6,24.9,-5),(32.35,30.05,4),(32.7,35.2,-3),(32.35,40.35,5),(32.6,45.5,-4)]
def tile(i,s=4.95): x,y,r=TILES[i]; return sa.rotate(sg.box(x-s/2,y-s/2,x+s/2,y+s/2),r)
BC=(37.6,6.9)
def arrow_bulbs():
    g=ARROW.buffer(-.55); g=max(getattr(g,'geoms',[g]),key=lambda q:q.area); e=g.exterior; n=int(e.length/1.18); return [np.array(e.interpolate((i+.5)/n,normalized=True).coords[0]) for i in range(n)]
@functools.lru_cache(None)
def words():
    o=L.outline('Meridian','Yesteryear',400,14); o=o.fit(w=38.5); x0,y0,x1,y1=o.bbox; t,_=Lt.tubes_from_font('Meridian','Yesteryear',y1-y0,0,0,smooth=1.6); q=np.concatenate(t); s=(x1-x0-.9)/(q[:,0].max()-q[:,0].min()); t=[(p-q.min(0))*[s,1]+[x0+.45,y0+.0] for p in t]; t=[Lt._resample(np.concatenate(Lt.strokes('M.2 8.7C.4 10.3 1.9 10.5 2.6 8.7C3.4 6.4 4.0 3.4 4.5 .9C4.7 .1 5.0 .1 5.1 .9C5.4 3.6 5.7 5.8 6.1 7.6C6.25 8.2 6.5 8.2 6.7 7.6C7.5 5.2 8.4 3.0 9.2 1.0C9.5 .3 9.9 .4 9.8 1.2C9.3 3.6 8.9 6.0 8.9 8.0C8.9 9.9 10.1 10.0 11.0 8.8')),.08)+[x0,y0]]+t[3:]
    A=np.radians(-6.7); R=np.array([[np.cos(A),np.sin(A)],[-np.sin(A),np.cos(A)]]); c=np.array([(x0+x1)/2,(y0+y1)/2]); T=np.array([24.6,14.6]); m=lambda p:(np.asarray(p)-c)@R+T
    face=o.copy().map_(m) if hasattr(o,'map_') else L.map_points(o,lambda x,y:tuple(((np.stack([np.asarray(x),np.asarray(y)],-1)-c)@R+T).T))
    th,_=Lt.tubes_from_font('the','Yesteryear',2.9,0,0,smooth=1.4); th=[(p-[0,0])@R+[4.3,12.4] for p in th]
    return face,[m(p) for p in t],th
# ---- the paint shop
class Shop:
    def __init__(s,c,pp):
        s.c=c; s.pp=pp; s.w,s.h=int(W*pp),int(H*pp); s.box=(0,0,W,H); s.day=c.get('day',False); s.rgb=np.zeros((s.h,s.w,3),np.float32); s.a=np.zeros((s.h,s.w),np.float32)
        s.n1=K.fbm(W,H,pp,3.,3); s.n2=K.fbm(W,H,pp,.5,5); s.run=K.fbm(W,H,pp,(6.,.28),8,angle=90); s.fine=K.fbm(W,H,pp,.09,11); s.lights=[]; s.E=None
    def m(s,g): q=L.raster(g if isinstance(g,L.Lettering) else L.shape(g),s.pp,s.box)[:s.h,:s.w]; return q if q.shape==(s.h,s.w) else np.pad(q,((0,s.h-q.shape[0]),(0,s.w-q.shape[1])))
    def add_light(s,paths,color,wd,k=1.): s.lights.append((paths,color,wd,k))
    def bake(s):
        q=10; w,h=int(W*q),int(H*q); E=np.zeros((h,w,3),np.float32)
        for paths,color,wd,k in s.lights:
            m=np.zeros((h,w),np.uint8); cv2.polylines(m,[np.round(np.asarray(p)*q*16).astype(np.int32) for p in paths],False,255,max(1,int(round(wd*q))),cv2.LINE_AA,4); E=np.maximum(E,(m/255.)[...,None].astype(np.float32)*Lt.lin(color)*k)
        s.E0=E; near=cv2.GaussianBlur(E,(0,0),.55*q)*1.5+cv2.GaussianBlur(E,(0,0),1.5*q)*1.5+cv2.GaussianBlur(E,(0,0),5*q)*1.0; s.E=cv2.resize(near,(s.w,s.h),interpolation=cv2.INTER_CUBIC).clip(0)
    def sub(s,g,pad):
        x0,y0,x1,y1=(g.bbox if isinstance(g,L.Lettering) else g.bounds); X0,Y0=max(int((x0-pad)*s.pp),0),max(int((y0-pad)*s.pp),0); X1,Y1=min(int((x1+pad)*s.pp)+1,s.w),min(int((y1+pad)*s.pp)+1,s.h); c=copy.copy(s); q=(slice(Y0,Y1),slice(X0,X1)); c.w,c.h=X1-X0,Y1-Y0
        for k in ('rgb','a','n1','n2','run','fine','E'): setattr(c,k,getattr(s,k)[q])
        c.box=(X0/s.pp,Y0/s.pp,X0/s.pp+(c.w+.5)/s.pp,Y0/s.pp+(c.h+.5)/s.pp); return c
    def put(s,rgb,a): a=a[...,None]; s.rgb[:]=s.rgb*(1-a)+rgb*a; s.a[:]=s.a*(1-a[...,0])+a[...,0]
    def paint(s,m,color,wear=1.,seed=0,edge=.5):
        """albedo of old enamel on steel: chalked, streaked, chipped to primer and rust at the edges"""
        c=Lt.lin(color); w=s.c.get('rust',.5)*wear; r=np.roll; o=int(seed*1.7*s.pp)%s.h; n1,n2,run=r(s.n1,o,0),r(s.n2,o,1),r(s.run,(o*3)%s.w,1)
        a=c*(1+(n1-.5)*.5+(run-.5)*.35)[...,None]; a=a+(.35*(a.mean(-1,keepdims=True)+.04)-.3*a)*(smoothstep(.45,.8,n1)*w*.8)[...,None]           # chalking
        q=max(1,int(s.pp//12)); d=cv2.resize(cv2.distanceTransform((m[::q,::q]>.5).astype(np.uint8),2,5),(s.w,s.h))*q/s.pp; e=np.exp(-d/edge)*.34
        rf=n2*.62+n1*.2+e+run*.12; t=.96-.24*w; ru=smoothstep(t,t+.03,rf); st=smoothstep(t-.09,t+.02,rf)*.45*(.4+run); rc=ramp(s.fine*.7+n2*.3,['#2a1109','#5f2710','#8f4119','#b56a34'])**2.2
        a=a*(1-st[...,None])+a*np.float32([.75,.38,.2])*st[...,None]; a=a*(1-ru[...,None])+rc*ru[...,None]; s.chip=ru; return a
    def light(s,alb,k=1.,amb=1.):
        A=np.float32(s.c.get('amb',(.05,.06,.09)))*amb; return alb*(A+(0 if s.day else 1)*s.E*k*s.c.get('spillk',1.))
    def can(s,g,color,depth=1.2,wear=1.,seed=0,trim=None,tw=.28,side=None,k=1.,sh=.55):
        """a sheet-metal can: returns with sides swept down and away from us, a rolled lip, dirt and paint"""
        s=s.sub(g,depth*2.6+.6); m=s.m(g); pp=s.pp; dx,dy=s.c.get('sweep',(.30,.95)); n=max(2,int(depth*pp)); 
        if s.a.max()>0:                                            # shade on what is behind
            o=(.55,1.0) if s.day else (.1,.5); b=blur(cv2.warpAffine(m,np.float32([[1,0,o[0]*depth*pp],[0,1,(o[1]+.5)*depth*pp]]),(s.w,s.h)),(.10 if s.day else .8)*pp); s.rgb*=(1-(sh if s.day else sh*.9)*b)[...,None]
        step=max(1,n//24); cov=np.zeros_like(m); T=np.zeros_like(m); gx=cv2.Sobel(blur(m,.12*pp),cv2.CV_32F,1,0); G=np.zeros_like(m); 
        for i in range(n,0,-step):
            M=np.float32([[1,0,dx*i],[0,1,dy*i]]); mi=cv2.warpAffine(m,M,(s.w,s.h)); T=T*(1-mi)+mi*(i/n); G=G*(1-mi)+mi*cv2.warpAffine(gx,M,(s.w,s.h)); cov=np.maximum(cov,mi)
        sc=s.paint(cov,side or color,wear*1.1,seed+3,.3); under=(.34 if s.day else .5)*(1-.45*T)*(1+np.clip(G*6*(pp/20)**0,-.6,.5)*(-1 if s.day else 1)); s.put(s.light(sc,k*.75,.9)*under[...,None],cov)
        al=s.paint(m,color,wear,seed); f=s.light(al,k); 
        lip=blur(m,.05*pp); nx=cv2.Sobel(lip,cv2.CV_32F,1,0); ny=cv2.Sobel(lip,cv2.CV_32F,0,1); e=np.clip((nx*.5+ny)*2.2,-1,1); f=f*(1+.55*np.maximum(e,0)-.0)[...,None]+np.maximum(e,0)[...,None]*.05*(4 if s.day else 1); f*=(1-.45*np.maximum(-e,0))[...,None]
        s.put(f,m)
        if trim:
            r=s.m(g.buffer(-.02)); i=s.m(g.buffer(-tw)); t=np.clip(r-i,0,1); s.put(s.light(s.paint(m,trim,wear*.7,seed+5,.15),k*1.1),t); s.rgb*=(1-.4*np.clip(blur(t,.12*pp)*i*2,0,1))[...,None]
    def flat(s,g,color,wear=.8,seed=1,k=1.,al=1.,edge=.15):
        s=s.sub(g,.4); m=s.m(g); s.put(s.light(s.paint(m,color,wear,seed,edge),k),m*al)
    def rivets(s,pts,r=.13):
        for x,y in pts:
            R=int(r*3*s.pp)+2; x0,y0=int(x*s.pp)-R,int(y*s.pp)-R
            if x0<0 or y0<0 or x0+2*R>s.w or y0+2*R>s.h: continue
            v,u=np.mgrid[0:2*R,0:2*R].astype(np.float32); u=(u+x0+.5)/s.pp-x; v=(v+y0+.5)/s.pp-y; d=np.hypot(u,v)/r; c=s.rgb[y0:y0+2*R,x0:x0+2*R]; sh=np.exp(-(np.hypot(u-.4*r,v-.6*r)/r)**2*1.6)*.55; c*=(1-sh*(d>=1))[...,None]; l=np.clip(1+(-u*.5-v)/r*.8,.2,2.); k=np.clip((1-d)*r*s.pp+.5,0,1); c*=(1-k+k*l)[...,None]
    def tubes(s,paths,color,mm=5.,lit=True,glow=.30,dim=1.):
        q=np.concatenate([np.asarray(p) for p in paths]); g=4.2; x0,y0=np.maximum(q.min(0)-g,0); x1,y1=np.minimum(q.max(0)+g,[W,H]); x0,y0=np.floor(x0*s.pp)/s.pp,np.floor(y0*s.pp)/s.pp
        if s.day: lit=False
        # shadow / reflection of the glass on the enamel
        sh=np.zeros((s.h,s.w),np.uint8); o=(.42,.62) if s.day else (.0,.0)
        if s.day or not lit:
            cv2.polylines(sh,[np.round((np.asarray(p)+(o if s.day else (.2,.3)))*s.pp*16).astype(np.int32) for p in paths],False,255,max(1,int(mm/10*s.pp)),cv2.LINE_AA,4); s.rgb*=(1-.62*blur(sh/255.,.05*s.pp).astype(np.float32))[...,None]
        im=Lt.neon([np.asarray(p)-[x0,y0] for p in paths],x1-x0,y1-y0,s.pp,color=color,tube_mm=mm,glow=glow if lit else 0,glow_cm=1.3,electrodes='all' if len(paths)<3 else 'outer',lit=lit,cloth='#0a0a0c')
        rgb=im[...,:3]**2.2
        if not lit:
            t=np.float32(Lt.lin(color)); g_=rgb.mean(-1,keepdims=True); sat=rgb.max(-1)-rgb.min(-1)
            rgb=np.where(im[...,3:4]>0,g_*(.28+1.05*t/ max(t.max(),.05)) if s.day else g_*(.35+.4*t)*(.35+s.E[int(y0*s.pp):int(y0*s.pp)+im.shape[0],int(x0*s.pp):int(x0*s.pp)+im.shape[1]]*1.2),0)
            if s.day: rgb=rgb*1.45
        elif dim<1: rgb=rgb*dim
        X,Y=int(round(x0*s.pp)),int(round(y0*s.pp)); h,w=min(im.shape[0],s.h-Y),min(im.shape[1],s.w-X); a=im[:h,:w,3:4]; s.rgb[Y:Y+h,X:X+w]=s.rgb[Y:Y+h,X:X+w]*(1-a)+rgb[:h,:w]*a; s.a[Y:Y+h,X:X+w]=s.a[Y:Y+h,X:X+w]*(1-a[...,0])+a[...,0]
    def bulbs(s,pts,color,r=.30,off=()):
        for i,(x,y) in enumerate(pts):
            on=not s.day and i not in off; R=int((r*3.4)*s.pp)+2; x0,y0=int(x*s.pp)-R,int(y*s.pp)-R
            if x0<0 or y0<0 or x0+2*R>s.w or y0+2*R>s.h: continue
            v,u=np.mgrid[0:2*R,0:2*R].astype(np.float32); u=(u+x0+.5)/s.pp-x; v=(v+y0+.5)/s.pp-y; d=np.hypot(u,v); A=lambda rr_:np.clip((rr_-d)*s.pp+.5,0,1)[...,None]; S=s.rgb[y0:y0+2*R,x0:x0+2*R]; al=s.a[y0:y0+2*R,x0:x0+2*R]; c=Lt.lin(color)
            if s.day: S*=(1-.55*np.exp(-(np.hypot(u-r*.9,v-r*1.3)/r)**4))[...,None]
            k=A(r*1.32); S[:]=S*(1-k)+k*(np.float32([.03,.028,.025]) if not s.day else np.float32([.12,.1,.08])); al[:]=np.maximum(al,k[...,0]); k=A(r); q=d/r
            if on: S[:]=S*(1-k)+k*(c*(1.15-.35*q**2)[...,None]+(np.exp(-(q/.62)**2)*1.1)[...,None]*np.float32([1,.9,.66])); S+=(np.exp(-(d/(r*1.1))**1.3)*.34)[...,None]*c*(1-k)*al[...,None]
            else:
                g=np.clip(.55-.5*(u*.5+v)/r,.1,1.2)*(.62 if s.day else .12); S[:]=S*(1-k)+k*(g[...,None]*(np.float32([.95,.88,.72])*.7+.3*c)+(np.exp(-(np.hypot(u+.35*r,v+.42*r)/(.22*r))**2))[...,None]*(1. if s.day else .25))
def starpts(cx,cy,n=16,r0=1.35,tilt=0):
    out=[]
    for i in range(n):
        a=np.radians(360/n*i+tilt); l=[5.2,3.0,4.1,3.0][i%4]; l=6.5 if i==0 else 4.2 if i==8 else l; out.append((cx+np.sin(a)*r0,cy-np.cos(a)*r0,cx+np.sin(a)*l,cy-np.cos(a)*l,i))
    return out
def snowcap(s,g,t=.62,seed=1):
    """what sat there all night: snow on every top edge"""
    m=s.m(g); pp=s.pp; r=np.random.default_rng(seed); xs=np.arange(s.w)/pp; top=np.argmax(m>.5,axis=0).astype(np.float32); has=(m>.5).any(0); ys=top/pp; xp=np.arange(0,W+1,.8); n=np.interp(xs,xp,r.uniform(.35,1.2,len(xp))); n=cv2.GaussianBlur(n.astype(np.float32)[None],(0,0),.35*pp)[0]
    d=cv2.GaussianBlur(np.where(has,ys,0).astype(np.float32)[None],(0,0),.15*pp)[0]/np.maximum(cv2.GaussianBlur(has.astype(np.float32)[None],(0,0),.15*pp)[0],1e-3); slope=np.abs(np.gradient(d)*pp); hw=cv2.GaussianBlur(has.astype(np.float32)[None],(0,0),.25*pp)[0]; k=t*n*np.clip(1.25-slope*.8,0,1)*smoothstep(.5,.98,hw)
    Y=((np.arange(s.h)+.5)/pp)[:,None]; up=d-k*.85; lo=d+k*.42; a=np.clip((Y-up)*pp+.5,0,1)*np.clip((lo-Y)*pp+.5,0,1)*(k>.03); v=np.clip((Y-up)/np.maximum(lo-up,.02),0,1)
    b=blur(np.roll(a.astype(np.float32),int(.3*pp),0),.1*pp); s.rgb*=(1-.45*b*(1-a))[...,None]; c=ramp(np.clip(v*.9+(s.fine-.5)*.12,0,1).astype(np.float32),['#ffffff','#f7fafd','#dbe6f0','#a9bfd2'])**2.2; s.put(c.astype(np.float32),a.astype(np.float32))
def build(c,pp):
    s=Shop(c,pp); face,mt,tht=words(); p=c['paint']; n=c['neon']
    fg3=[fig(d1,5.0,30.4,4,.74),fig(d2,13.4,30.2,-8,.88),fig(d3,22.6,35.4,2,.76)]; div=[ring(q[0]) for q in fg3]
    wav=[np.c_[t:=np.linspace(x0,x1,90),y+.34*np.sin((t-x0)*2.35)] for x0,x1,y in ((15.6,26.0,38.2),(17.6,24.6,39.4))]
    board=[np.array([(3.1,36.95),(7.4,36.95)]),np.array([(4.3,37.4),(4.3,38.6)])]
    star=starpts(*BC); rays=[np.array([(a,b),(x,y)]) for a,b,x,y,i in star]; ab=arrow_bulbs()
    let=[L.outline(ch,'AlfaSlabOne',400,5).fit(h=3.35).at(0,0) for ch in 'MOTEL']; let=[(lambda l,i:l.spin(TILES[i][2]).shift(*TILES[i][:2]) or l)(l.copy(),i) for i,l in enumerate(let)]
    lt=[[np.array(q.exterior.coords)]+[np.array(k.coords) for k in q.interiors] for l in let for q in [l.geom.buffer(.02)] for q in [max(getattr(q,'geoms',[q]),key=lambda z:z.area)]]
    vac,vw=Lt.tube_text('VACANCY',1.75,0,0,track=.30); vac=[q+[14.9,52.55] for q in vac]; no,_=Lt.tube_text('NO',1.75,0,0,track=.30); no=[q+[10.55,52.55] for q in no]
    out=[ring(SCRIPT.buffer(-.75)),]; flick=c.get('flick',3)
    # the light first
    s.add_light(mt,n['script'],.9,1.25); s.add_light(tht,n['the'],.5); s.add_light(out,n['rim'],.35,.8); s.add_light(div[2:],n['diver'],.4); s.add_light(div[1:2],n['diver'],.4,.7); s.add_light(div[:1],n['diver'],.4,.4); s.add_light(wav,n['wave'],.4); s.add_light(vac,n['vac'],.4,1.1)
    for i,q in enumerate(lt): s.add_light(q,n['motel'],.35,.25 if i==flick else 1.)
    s.add_light(rays,n['burst'],.4,.9); s.add_light([np.array([q,q+.02]) for q in ab],n['bulb'],.5,.75); s.add_light([np.array([(2,43.7),(27,43.7)]),np.array([(2,48,),(27,48)])],n['plexi'],2.,.35); s.add_light([np.array([(2.5,51.4),(7,51.4)])],n['plexi'],.8,1.0); s.bake()
    # posts, struts, conduit
    for x in (30.7,34.1): s.can(sg.box(x-.62,9,x+.62,70.4),p['post'],.5,1.4,seed=x)
    for g in (sg.LineString([(9,40),(9,52.5)]).buffer(.35),sg.LineString([(22,39),(22,52.5)]).buffer(.35),sg.LineString([(20,33),(33,33)]).buffer(.4),sg.LineString([(20,54.6),(33,54.6)]).buffer(.35),sg.LineString([(33,28),(45,28)]).buffer(.35),sg.LineString([(33,42),(43,42)]).buffer(.35)): s.can(g,p['post'],.3,1.3)
    s.can(BLADE,p['blade'],1.6,1.,4,trim=p['trim'],tw=.25)
    for y in (13.5,22.3,27.5,32.6,37.8,43,48.0): s.rivets([(29.35,y),(35.75,y)],.12)
    for i in range(5):
        s.can(tile(i),p['tiles'][i%len(p['tiles'])],.7,.8,10+i,trim=p['trim'],tw=.2); s.flat(let[i],p['letter'],.7,20+i,1.1)
    for i,q in enumerate(lt): s.tubes(q,n['motel'],3.3,lit=i!=flick)
    s.can(ARROW,p['arrow'],1.4,1.,2,trim=p['trim'],tw=.22); s.bulbs(ab,n['bulb'],.29,off=(5,23))
    s.can(POOL,p['pool'],1.4,1.,6,trim=p['trim'],tw=.3)
    pr=np.array(POOL.buffer(-.75).exterior.coords); e=sg.LineString(pr); s.rivets([e.interpolate(t,normalized=True).coords[0] for t in np.linspace(0,1,22,endpoint=False)],.1)
    s.tubes(board,n['wave'],3.4); 
    for i,(b_,su,cp) in enumerate(fg3): s.flat(b_,p.get('skin','#e8d3b4'),.35,40+i,.8); s.flat(su,p.get('suit','#c8242e'),.35,44+i,1.); s.flat(cp,p.get('suit','#c8242e'),.35,47+i,1.); s.tubes(div[i:i+1],n['diver'],2.8,dim=(.42,.75,1.)[i],glow=(.1,.2,.35)[i])
    s.tubes(wav,n['wave'],3.8,glow=.4)
    # COLOR TV: painted, not lit. everyone has seen one
    s.can(TVB,p['tv'],.8,1.,7,trim=p['trim'],tw=.18)
    a=L.outline('COLOR','Oswald',700,2,.02).fit(h=1.05); b=L.outline('TV','AlfaSlabOne',400,2,.02).fit(h=1.45); a=a.at(4.7,52.85); b=b.at(4.7,54.35)
    for k,g in enumerate(a.glyphs): s.flat(g.geom if hasattr(g,'geom') else L.Lettering([g]),p['tvc'][k%3],.5,30+k)
    s.flat(b,p['tvb'],.5,36)
    s.can(VACB,p['vac'],1.0,1.,8,trim=p['trim'],tw=.2); s.tubes(no,n['no'],3.6,lit=False); s.tubes(vac,n['vac'],3.6,glow=.4)
    # letter box: opal acrylic, four lamps behind it, black letters slid on by hand
    s.can(BOARD,p['board'],1.6,1.,9,trim=p['trim'],tw=.22); g=s.m(GLASS); X,Y=grid(s.w,s.h,pp,False); lamp=.60+.40*sum(np.exp(-((Y-y)/1.0)**2) for y in (43.0,45.0,47.1,49.0)); lamp*=1-.20*smoothstep(10.,13.5,np.abs(X-14.4)); lamp*=.94+.12*s.n1; lamp=np.where(np.abs(X-20.3)<.03,lamp*.72,lamp)
    col=Lt.lin(n['plexi']); s.put((col*(.84 if s.day else 1.0)*(np.clip(lamp,0,1.1) if not s.day else .9+.1*lamp)[...,None]*(1-.22*smoothstep(.5,.8,s.run))[...,None]).astype(np.float32),g); s.rgb*=(1-.35*np.clip(g-blur(s.m(GLASS.buffer(-.22)),.12*pp),0,1))[...,None]
    r=np.random.default_rng(12)
    for y in (45.58,49.35): 
        for yy in (y,y-3.52): s.put(np.float32([.32,.31,.29])*np.ones_like(s.rgb)*(col*.8+.1),s.m(sg.box(1.5,yy,27.3,yy+.07))*.55)
    for t,y,w in (('CHECKOUT',45.6,22.6),('IS NOON',49.37,17.6)):
        o=L.outline(t,'SpecialGothicCondensedOne',400,4,.085).fit(h=3.32); k=w/o.width; o=o.at(14.4,y-1.70)
        o=L.map_points(o,lambda x,yy:((x-14.4)*k+14.4,yy))
        for i,gl in enumerate(o.glyphs):
            if not len(getattr(gl,'polys',[1])): continue
            gl.shift(r.uniform(-.09,.09),r.uniform(-.04,.04)); gl.spin(r.uniform(-1.3,1.3)); m=s.m(L.Lettering([gl])); s.rgb*=(1-.30*blur(np.roll(m,int(.12*pp),0),.12*pp))[...,None]; red=(t[0]=='I' and i==len(o.glyphs)-2)
            s.put((Lt.lin(p['red'] if red else '#0c0c0e')*(1+.5*(s.n1-.5))[...,None]).astype(np.float32),m*.985)
    # the name, across the front of everything
    s.can(SCRIPT,p['script'],2.2,1.,12,trim=p['trim'],tw=.34); e=sg.LineString(np.array(SCRIPT.buffer(-1.35).exterior.coords)); s.rivets([e.interpolate(t,normalized=True).coords[0] for t in np.linspace(0,1,46,endpoint=False)],.11); s.tubes(out,n['rim'],3.0,glow=.2)
    fg=shapely.union_all([sg.LineString(q).buffer(.80) for q in mt]); s.can(fg,p['face'],.5,.55,13,side=p['faceside']); s.tubes(tht,n['the'],3.4); s.tubes(mt,n['script'],6.4,glow=.45)
    # starburst: twelve o'clock is the long one
    for a_,b_,x,y,i in star: s.can(sg.LineString([(a_,b_),(x,y)]).buffer(.20),p['post'],.35,.6)
    s.tubes(rays,n['burst'],3.4,glow=.35); s.can(sg.Point(BC).buffer(1.55),p['arrow'],.7,.7,15,trim=p['trim'],tw=.2); s.bulbs([(x,y) for _,_,x,y,_ in star],n['bulb'],.36); s.bulbs([BC],n['bulb'],.8)
    if c.get('snow'):
        for i,g in enumerate((SCRIPT,BOARD,VACB,POOL)): snowcap(s,g.intersection(sg.box(0,0,27.2,60)) if i in (1,3) else g,.8,i+1)
        for i in range(5): snowcap(s,tile(i),.4,i+9)
    E=s.E0; return s.rgb,s.a,E
def finish(c,pp):
    rgb,a,E=build(c,pp); x=np.maximum(rgb*c.get('exp',1.),0); L_=x.max(-1,keepdims=True); g=np.where(L_>.7,.7+.3*(1-np.exp(-(L_-.7)/.3)),L_)/np.maximum(L_,1e-5); x=x*g; w=np.clip(L_-1.0,0,1)*.35; x=x*(1-w)+w
    im=np.dstack([np.clip(x,0,1)**(1/2.2),np.clip(a,0,1)]).astype(np.float32); return im,E
