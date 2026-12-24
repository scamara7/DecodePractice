"""plates for a three-colour ride poster. sheet 46 x 58 cm. everything is a hard mask or a real halftone"""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L; import importlib; K=importlib.import_module('atelier.ink')
import shapely, shapely.geometry as sg, shapely.affinity as sa
from scipy.interpolate import CubicSpline
W,H=46.,58.; GY=39.6; MX,MY,MR=23.,23.6,20.4
CAM=np.array([-3.,5.,78.])
def proj(p): p=np.asarray(p,float); k=(CAM[2]+2)/(CAM[2]-p[...,2]); return np.stack([23+CAM[0]+(p[...,0]-CAM[0])*k,GY-CAM[1]-(p[...,1]-CAM[1])*k],-1)
def track():
    h=[(-20.2,2.4),(-18.0,5.6),(-15.9,14.5),(-14.1,23.4),(-12.6,29.4),(-11.2,31.),(-9.7,29.0),(-7.4,22.4),(-4.6,14.0),(-2.0,8.2),(0,6.6)]
    m=[(x,y,-2) for x,y in h]+[(-x,y,-2) for x,y in h[-2::-1]]
    r=[(20.9,2.6,1.2),(19.6,4.2,4.6),(17.0,5.6,7.2),(13.8,3.9,8),(10,6.8,8),(5.2,3.0,8),(0,5.8,8),(-5.2,2.8,8),(-10,5.6,8),(-14.4,3.0,8),(-17.4,4.4,7.2),(-19.8,3.6,4.6),(-20.8,2.4,1)]
    P=np.array(m+r+[m[0]],float); t=np.r_[0,np.cumsum(np.sqrt(np.linalg.norm(np.diff(P,axis=0),axis=1)))]; cs=CubicSpline(t,P,bc_type='periodic'); u=np.linspace(0,t[-1],9000); q=cs(u); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]; g=np.linspace(0,s[-1],int(s[-1]/.02)); q=np.stack([np.interp(g,s,q[:,i]) for i in range(3)],-1); return q
class Plate:
    def __init__(s,pp): s.pp=pp; s.a=np.zeros((int(H*pp),int(W*pp)),np.uint8)
    def line(s,p,w): p=np.asarray(p); w=max(w,.05); cv2.polylines(s.a,[np.round(p*s.pp*16-8).astype(np.int32)],False,255,max(1,int(round(w*s.pp))),cv2.LINE_AA,4)
    def geom(s,g,v=255):
        for q in getattr(g,'geoms',[g]):
            if q.is_empty or q.geom_type!='Polygon': continue
            cv2.fillPoly(s.a,[np.round(np.array(c.coords)*s.pp*16-8).astype(np.int32) for c in (q.exterior,*q.interiors)],v,cv2.LINE_AA,4)
    @property
    def m(s): return s.a.astype(np.float32)/255
def cap(p,r0,r1=None):
    r1=r0 if r1 is None else r1; n=len(p); g=[sg.Point(*q).buffer(r0+(r1-r0)*i/max(n-1,1),12) for i,q in enumerate(p)]; return shapely.union_all([g[i].union(g[i+1]).convex_hull for i in range(n-1)])
def rider(k,r):
    """seated, facing right, origin at the seat. everyone screams except two"""
    b=[cap([(0,.1),(.08,-.62)],.27,.30),cap([(.08,-.7),(.14,-1.05)],.13),sg.Point(.17,-1.22).buffer(.255,16),sg.Polygon([(.36,-1.30),(.50,-1.18),(.36,-1.10)])]; j=lambda a:r.uniform(-a,a)
    if k=='dog':   # one passenger is a borzoi, and has done this before
        return shapely.union_all([cap([(-.12,.1),(.0,-.7)],.25,.2),cap([(.0,-.7),(.14,-1.3)],.17,.13),cap([(.14,-1.42),(.45,-1.36),(.98,-1.16)],.17,.055),cap([(.05,-1.5),(-.25,-1.42),(-.42,-1.2)],.08,.05)])
    if k=='calm':  # arms folded, hat on
        return shapely.union_all(b+[cap([(.05,-.6),(.42,-.35),(.1,-.28)],.11,.09),sg.box(-.22,-1.62,.42,-1.38).buffer(.03),cap([(-.26,-1.36),(.66,-1.34)],.045)])
    arms=[]
    for s in (-1,1):
        e=(.34*s+.06+j(.05),-1.18+j(.08)); w=(.66*s+.10+j(.12),-1.86+j(.16)); arms.append(cap([(.05+.12*s,-.70),e,w],.12,.08)); a0=np.arctan2(w[1]-e[1],w[0]-e[0])
        for f in (-.75,-.25,.2,.65): arms.append(cap([w,(w[0]+.26*np.cos(a0+f),w[1]+.26*np.sin(a0+f))],.055,.045))
    if k=='hair':
        for i in range(6): y=-1.42+.07*i; arms.append(cap([(.05,y),(-.35,y-.10+j(.05)),(-.72-.2*r.random(),y-.05+j(.14))],.07,.03))
    if k=='tail': arms.append(cap([(-.05,-1.3),(-.35,-1.52),(-.75,-1.4+j(.1))],.09,.035))
    return shapely.union_all(b+arms)
def car(front):
    g=sg.Polygon([(-1.36,-.62),(-1.2,-.7),(-.95,-.42),(-.12,-.38),(.0,-.66),(.16,-.42),(1.0,-.36),(1.32,-.52),(1.52,-.1),(1.42,.42),(-1.34,.42)]).buffer(-.06).buffer(.12).buffer(-.06)
    if front: g=g.union(sg.Polygon([(1.1,-.5),(1.6,-.45),(2.15,.02),(2.2,.3),(1.9,.42),(1.1,.42)]).buffer(.05))
    return g
def standing(r,x,y,h):
    """someone in the queue"""
    s=h/1.75; f=r.choice([-1,1],p=[.25,.75]); k=r.integers(0,7); lean=r.uniform(-.04,.06); st=r.uniform(.05,.17); P=lambda *q:[(a,-b) for a,b in q]
    g=[cap(P((-st,0),(-st*.6,.45),(-.02,.86)),.055,.085),cap(P((st,0),(st*.8,.45),(.02,.86)),.055,.085),cap(P((0,.88),(lean,1.36)),.12,.155),sg.Point(lean*1.4,-1.62).buffer(.115,12),cap(P((lean,1.4),(lean*1.3,1.55)),.05),cap(P((-st,.02),(-st+.09*f,.02)),.045),cap(P((st,.02),(st+.09*f,.02)),.045)]
    if k==0: g+=[cap(P((.02,1.38),(.2,1.12),(.32,1.3)),.05,.04),sg.box(.30,-1.42,.37,-1.26)]
    elif k==1: g+=[cap(P((.0,1.38),(.16,1.62),(.12,1.95)),.05,.035),cap(P((0,1.38),(-.2,1.6),(-.2,1.92)),.05,.035)]
    elif k==2: g+=[cap(P((-.1,1.38),(-.22,1.1),(-.08,.92)),.05),cap(P((.1,1.38),(.22,1.1),(.1,.92)),.05),sg.Polygon([(-.16,-1.66),(.22,-1.66),(.22,-1.70),(.1,-1.76),(-.12,-1.76)])]
    elif k==3: g+=[cap(P((0,1.38),(.12,1.08),(.14,.82)),.05,.04),sg.Polygon([(-.17,-.95),(.17,-.95),(.25,-.55),(-.25,-.55)]),cap(P((-.06,1.66),(-.12,1.45),(-.1,1.25)),.08,.05)]
    elif k==4: g+=[cap(P((-.05,1.38),(-.16,1.1),(-.14,.84)),.05,.04),cap(P((.05,1.38),(.16,1.1),(.14,.84)),.05,.04),sg.box(-.36,-1.35,-.12,-.98).buffer(.03)]
    elif k==5: g+=[cap(P((-.05,1.38),(-.14,1.1),(-.12,.84)),.05,.04),cap(P((-.06,1.95),(.06,1.95)),.12,.1),sg.Point(0,-2.2).buffer(.095,12),cap(P((-.05,1.98),(-.2,2.35)),.035),cap(P((.05,1.98),(.2,2.35)),.035)]
    else: g+=[cap(P((-.05,1.38),(-.16,1.1),(-.14,.84)),.05,.04),cap(P((.05,1.38),(.2,1.16),(.3,1.02)),.05,.04)]
    return sa.translate(sa.scale(shapely.union_all(g),s*f,s,origin=(0,0)),x,y)
def title():
    a=L.outline('MIDNIGHT','HoltwoodOneSC',400,8,.018,optical=.55); k=43.4/a.width; a=L.map_points(a,lambda x,y:(x*k,y*k*1.36)); a=L.arch(a,2.1,'flat_top'); a=a.at(22.5,46.05); b=L.outline('LAND','HoltwoodOneSC',400,6,.03,optical=.6); k2=17.2/b.width; b=L.map_points(b,lambda x,y:(x*k2,y*k2*1.22)); b=b.at(22.7,54.1); return a,b
def halft(t,pp,cell,ang):
    """real round-dot screen: tone 0..1 to hard dots"""
    h,w=t.shape; y,x=np.mgrid[0:h,0:w].astype(np.float32); c,s=np.cos(np.radians(ang)),np.sin(np.radians(ang)); u=(x*c+y*s)/(cell*pp); v=(-x*s+y*c)/(cell*pp); d=.5+.25*(np.cos(2*np.pi*u)+np.cos(2*np.pi*v)); k=np.pi*.5*cell*pp*.5*.55; th=1-np.clip(t,0,1); return np.where(t<.015,0,np.where(t>.985,1,np.clip((d-_inv(th))*k+.5,0,1))).astype(np.float32)
_T=None
def _inv(q):
    global _T
    if _T is None: z=np.linspace(0,1,512); a,b=np.meshgrid(z,z); _T=np.quantile(.5+.25*(np.cos(2*np.pi*a)+np.cos(2*np.pi*b)),np.linspace(0,1,257))
    return np.interp(q,np.linspace(0,1,257),_T).astype(np.float32)
def plates(pp):
    q=track(); n=len(q); d=np.gradient(q,axis=0); hd=d.copy(); hd[:,1]=0; hd/=np.maximum(np.linalg.norm(hd,axis=1,keepdims=True),1e-6); nr=np.stack([-hd[:,2],0*hd[:,0],hd[:,0]],-1); o={}
    fr,rr,tr,tm,bl=Plate(pp),Plate(pp),Plate(pp),Plate(pp),Plate(pp); main=q[:,2]<-1.5
    # bents every 1.2 cm along the ground
    gs=np.r_[0,np.cumsum(np.hypot(np.diff(q[:,0]),np.diff(q[:,2])))]; idx=[int(np.searchsorted(gs,k)) for k in np.arange(.3,gs[-1],1.18)]; idx=[i for i in idx if i<n]; prev=None
    def post(i,s,y): b=.075*(q[i,1]-y)*s; return np.array([q[i,0]+nr[i,0]*(.62*s+b),y,q[i,2]+nr[i,2]*(.62*s+b)])
    for j,i in enumerate(idx):
        t=q[i,1]-.15
        for s,pl in ((-1,rr),(1,fr)): pl.line(proj([post(i,s,t),post(i,s,0)]),.165 if s>0 else .09)
        lv=np.arange(2.1,t-.2,2.1)
        for y in lv: fr.line(proj([post(i,-1,y),post(i,1,y)]),.08)
        if prev is not None and np.hypot(*(q[i]-q[prev])[[0,2]])<1.6:
            tp=q[prev,1]-.15; lo,hi=min(t,tp),max(t,tp); L_=[0]+[y for y in np.arange(2.1,lo+2.0,2.1)]
            for a,b in zip(L_[:-1],L_[1:]):
                for s,pl,w in ((-1,rr,.06),(1,fr,.10)):
                    if b<=lo+.1: pl.line(proj([post(prev,s,b),post(i,s,b)]),w); A,B=(a,b) if (j+int(a/2.1))%2 else (b,a); pl.line(proj([post(prev,s,A),post(i,s,B)]),w)
        prev=i
    # track: laminated rails, ties, catwalk rail
    for s,w in ((-.42,.13),(.42,.17)): tr.line(proj(q+nr*s),w); tm.line(proj(q+nr*s),w)
    lam=q-np.array([0,.22,0]); tr.line(proj(lam+nr*.42),.30)
    ss=np.arange(0,n,int(.36/.02)); 
    for i in ss: tr.line(proj([q[i]-nr[i]*.72,q[i]+nr[i]*.72]),.085)
    hr=q+nr*.95+np.array([0,.62,0]); tr.line(proj(hr),.06)
    for i in ss[::3]: tr.line(proj([q[i]+nr[i]*.95,hr[i]]),.055)
    # lamps along the M only
    mi=np.where(main)[0]; mi=mi[(q[mi,1]>1.5)]; lamps=[proj(q[i]+nr[i]*.95+[0,.72,0]) for i in mi[::int(.92/.02)]]
    cp=int(np.argmin(np.hypot(q[:,0]+11.2,q[:,1]-31)+np.where(main,0,99))); r=np.random.default_rng(12)
    # the train: tops the first hill, front two cars already gone over
    body,peo,trim=[],[],[]; kinds=[('hair','up'),('up','tail'),('calm','up'),('dog','up')]
    for c in range(4):
        i=cp+int((6.3-c*3.62)/.02); u=proj(q[i]+[0,0,0]); v=proj(q[i+40])-proj(q[i-40]); an=np.degrees(np.arctan2(v[1],v[0])); k=1.0; T=lambda g:sa.translate(sa.rotate(sa.scale(sa.translate(g,0,-.62),1.22,1.22,origin=(0,0)),an,origin=(0,0)),*u)
        body.append(T(car(c==0))); trim.append(T(shapely.union_all([sg.box(-1.2,-.02,1.35,.10),sg.Point(-.62,.42).buffer(.0)]))); peo.append(T(shapely.union_all([sg.Point(x,.5).buffer(.2,16) for x in (-.85,.85)]+([sg.box(-1.95,.18,-1.3,.30)] if c<4 else []))))
        for x,kd in ((.72,kinds[c][0]),(-.62,kinds[c][1])): peo.append(T(sa.translate(sa.rotate(sa.scale(rider(kd,r),1.04,1.04,origin=(0,0)),-min(max(an,-30),40)*.12,origin=(0,0)),x-.1,-.45)))
    B,PE,TM=(shapely.union_all(z) for z in (body,peo,trim)); hal=shapely.union_all([B,PE]).buffer(.13)
    lamps=[l for l in lamps if hal.distance(sg.Point(*l))>.12]
    for l in lamps: bl.geom(sg.Point(*l).buffer(.19,16))
    tr2=Plate(pp); tr2.geom(shapely.union_all([sg.Point(*l).buffer(.29,16) for l in lamps]))
    pb,ppe,ptm,ph=Plate(pp),Plate(pp),Plate(pp),Plate(pp); pb.geom(B); ppe.geom(PE); ptm.geom(TM); ph.geom(hal)
    o['front']=fr.m; o['rear']=rr.m; o['track']=np.maximum(tr.m,tr2.m); o['lamps']=bl.m; o['car']=pb.m; o['people']=ppe.m; o['trim']=ptm.m; o['halo']=ph.m
    # queue, standing on the sign
    a,b=title(); ga=shapely.make_valid(a.geom); qs=[]; x=1.7
    while x<44.0:
        ray=ga.intersection(sg.LineString([(x,38),(x,52)])); top=ray.bounds[1] if not ray.is_empty else None
        if top is not None and top-ga.bounds[1]<.6: qs.append(standing(r,x,ga.bounds[1]-.14,r.uniform(1.38,1.72)))
        x+=r.uniform(.50,1.02)
    qp=Plate(pp); [qp.geom(g) for g in qs]; o['queue']=qp.m; qh=Plate(pp); [qh.geom(g.buffer(.13)) for g in qs]; o['qhalo']=qh.m
    X,Y=grid(int(W*pp),int(H*pp),pp,False); R=np.hypot(X-MX,Y-MY); n1,n2,n3=K.fbm(W,H,pp,7.,21),K.fbm(W,H,pp,2.2,5),K.fbm(W,H,pp,(9,1.6),9)
    fade=smoothstep(GY+.2,GY-.9,Y); o['moon']=np.clip((MR-R)*pp+.5,0,1)*halft(smoothstep(GY+.4,GY-2.6,Y+1.4*(n2-.5)),pp,.27,75)
    mar=smoothstep(.40,.72,n1*.76+n2*.24)*.60; cr=np.zeros_like(R)
    for cx,cy,rr_,k in ((31.5,34,1.5,1.),(17.2,31,1.0,.8),(35.2,17.5,1.25,.8),(23.8,12.2,1.6,.9),(28.5,20.5,.7,.7),(14.5,20,.8,.7),(20.5,26.5,.55,.6)):
        z=np.hypot(X-cx,Y-cy)/rr_; an=np.arctan2(Y-cy,X-cx); cr+=k*(.6*np.exp(-((z-.78)/.2)**2)*(.6-.5*np.cos(an-.9))-.5*np.exp(-((z-1.15)/.16)**2)); cr-=k*.35*np.clip(np.cos(an*9+cx)*.5+.5,0,1)**4*np.exp(-z/2.2)*(z>1.1)
    base=.80*smoothstep(19,GY+1,Y)**1.5+.16*smoothstep(.72,1.,R/MR); o['shade']=halft(np.clip(mar*.75+cr*.5+base,0,.93),pp,.27,45)*o['moon']
    gl=np.exp(-np.maximum(R-MR,0)/2.6)*.80*(.75+.5*n2)*smoothstep(2.9,.9,R-MR+.9*(n2-.5)); gl*=smoothstep(GY+1.2,GY-3.,Y)*smoothstep(0,1.6,X)*smoothstep(0,1.6,W-X); o['glow']=halft(np.where(R>MR,gl,0),pp,.27,45)*np.clip((R-MR-.16)*pp,0,1)
    du=smoothstep(35.0,39.6,Y+2.6*(n3-.5)+1.5*(n2-.5))*smoothstep(42.6,40.4,Y+.8*(n2-.5))*(.45+.8*n3)*smoothstep(0,5,X)*smoothstep(0,5,W-X); o['dust']=halft(np.clip(du,0,.86),pp,.27,75)
    o['fade']=halft(np.clip(smoothstep(GY+.1,GY-3.2,Y+1.6*(n2-.5)),0,1),pp,.16,30)
    # far mesas
    xs=np.linspace(-1,47,900); rg=np.random.default_rng(4); prof=np.zeros_like(xs)
    for c,w,h in ((3.2,2.6,2.1),(8.6,1.3,1.2),(37.8,1.7,1.5),(43,2.7,2.5)): prof=np.maximum(prof,h*smoothstep(w+.5,w,np.abs(xs-c))+.35*smoothstep(w+1.7,w,np.abs(xs-c)))
    prof+=np.interp(xs,np.linspace(-1,47,240),rg.normal(0,.05,240)); mp=Plate(pp); mp.geom(sg.Polygon(np.r_[np.c_[xs,GY+.1-prof],[(47,GY+.1),(-1,GY+.1)]]).buffer(0).intersection(sg.box(.6,0,45.4,60))); o['mesa']=mp.m*halft(smoothstep(GY+.2,GY-1.6,Y),pp,.27,75)
    # lettering
    bx=(0,0,W,H); hh,ww=o['moon'].shape; F=lambda im:np.pad(im,((0,max(0,hh-im.shape[0])),(0,max(0,ww-im.shape[1]))))[:hh,:ww]; ms=lambda g:F(L.raster(g if isinstance(g,L.Lettering) else L.shape(g),pp,bx))
    gb=shapely.make_valid(b.geom); full=ga.union(gb); o['face']=ms(full); 
    blk=shapely.union_all([shapely.make_valid(L._g(L.block_shape(L.grow_shape(z,.16,'round'),dp,58))) for z,dp in ((a,1.15),(b,.85))]); o['block']=ms(blk); o['rim']=ms(shapely.make_valid(L._g(L.grow_shape(L.join(a,b),.16,'round')))); ins=full.buffer(-.27).difference(full.buffer(-.345)); o['inline']=ms(ins)
    o['split']=halft(np.where(Y<51.0,smoothstep(43.4,49.4,Y),smoothstep(52.4,56.0,Y))*.95,pp,.2,45)*o['face']*ms(full.buffer(-.345))
    lines=(np.mod((X*.53+Y*.85)/.16,1)<.42).astype(np.float32); o['hatch']=lines*o['block']
    sm=[]
    for t,cx,cy,h in (('GATES AT',6.3,53.3,1),('TWELVE',6.3,55.1,1),('LAST CAR',39.3,53.3,1),('5:59 AM',39.3,55.1,1)):
        z=L.outline(t,'SpecialGothicExpandedOne',400,2,.02,optical=.5); z=z.fit(w=9.6); sm.append(shapely.make_valid(z.at(cx,cy).geom))
    o['small']=ms(shapely.union_all(sm)); return o
