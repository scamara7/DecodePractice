"""twenty-six rubber stamps, drawn as vectors in cm. Every one says 12:00. None of these places exist."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import lettering as L
import numpy as np, math, functools
from shapely.geometry import Polygon, Point, LineString, box as Box, MultiPolygon
from shapely.ops import unary_union as U
from shapely import affinity as A
BC=('BarlowCondensed',700); BS=('BarlowCondensed',600); SX=('SairaExtraCondensed',700); LG=('LeagueGothic',400); AN=('ArchivoNarrow',700); OS=('OldStandardTT',700); OW=('Oswald',700); AL=('AllertaStencil',400); GR=('Graduate',400); B6=('ArchivoNarrow',700); AR=('ArchivoBlack',400); LB=('LibreBaskerville',700); SE=('SpecialGothicExpandedOne',400); SF=('SofiaSansExtraCondensed',800); LI=('Limelight',400); FE=('Federant',400); CK=('ChakraPetch',700)
@functools.lru_cache(64)
def _cap(f): b=L.outline('H',f[0],f[1],10).bbox; return (b[3]-b[1])/10
def raw(s,f,h,tr=.02): return L.outline(s,f[0],f[1],h/_cap(f),tr,optical=.4)
def T(s,f,h,w=None,tr=.02,x=0,y=0,rot=0,mx=None):
    """one line, cap height h, centred; w = exact width (set by tracking first, then a little condensing); mx = widest allowed"""
    o=raw(s,f,h,tr)
    if w and len(s)>1:
        for _ in range(3): tr+=(w-o.width)/(len(s)-1)/(h/_cap(f)); tr=min(max(tr,-.01),.42); o=raw(s,f,h,tr)
    g=o.geom; b=g.bounds; m=w or mx; k=m/(b[2]-b[0]) if (w or (mx and b[2]-b[0]>mx)) else 1
    g=A.scale(g,k,1,origin=(0,0)); b=g.bounds; g=A.translate(g,-(b[0]+b[2])/2,h/2); return A.rotate(A.translate(g,x,y),rot,origin=(0,0))
def R(s,f,h,r,ang=0,under=False,tr=.06,span=None):
    """on a circle; r = radius at mid cap height; span = degrees to fill"""
    base=r-h/2 if not under else r+h/2; o=raw(s,f,h,tr)
    if span:
        w=math.radians(span)*r
        for _ in range(3): tr=min(max(tr+(w-o.width)/(len(s)-1)/(h/_cap(f)),0),.6); o=raw(s,f,h,tr)
    return L.arc(o,base,ang,under=under).geom
def ell(rx,ry): return A.scale(Point(0,0).buffer(1,128),rx,ry)
def ring(g,w,inset=0): g=g.buffer(-inset,join_style=2) if inset else g; return g.difference(g.buffer(-w,join_style=2))
def ngon(n,r,rot=0): return Polygon([(r*math.sin(2*math.pi*i/n+math.radians(rot)),-r*math.cos(2*math.pi*i/n+math.radians(rot))) for i in range(n)])
def rr(w,h,r=.4): return Box(-w/2+r,-h/2+r,w/2-r,h/2-r).buffer(r)
def ln(x0,y0,x1,y1,w=.09): return LineString([(x0,y0),(x1,y1)]).buffer(w/2,cap_style=2)
def path(p,w,close=False,cap=1): return LineString(list(p)+([p[0]] if close else [])).buffer(w/2,cap_style=cap,join_style=1)
def at(g,x=0,y=0,rot=0,s=1): return A.translate(A.scale(A.rotate(g,rot,origin=(0,0)),s,s,origin=(0,0)),x,y)
def oval(g,rx,ry,r=10.): return A.scale(g,rx/r,ry/r,origin=(0,0))
def wavy(x0,x1,y,a,l,w): t=np.linspace(x0,x1,160); return path(np.c_[t,y+a*np.sin((t-x0)/l*2*np.pi)],w,cap=2)
NOON='12:00'
def frontier():                                             # the flagship: oval, double rule
    r=10.; return U([ring(ell(r,6.4),.28),ring(ell(r,6.4),.10,.5),oval(R('HIGH NOON FRONTIER',BC,1.5,8.05,0,tr=.05,span=126),1,.63,1),oval(R('IMMIGRATION OFFICE',BC,1.35,8.05,180,True,span=106),1,.63,1),at(ngon(12,.34),-8.1,0),at(ngon(12,.34),8.1,0),
        ln(-6.6,-1.62,6.6,-1.62,.12),ln(-6.6,1.62,6.6,1.62,.12),T(NOON,OW,2.35,tr=.07),T('ADMITTED FOR LUNCH',SX,.72,w=6.2,y=2.45),T('ON FOOT',SX,.72,w=2.6,y=-2.42)])
def late(): f=rr(14,6.4,.5); return U([ring(f,.36),T('ARRIVED',SF,2.0,w=12.2,y=-1.62),T('LATE',SF,1.9,x=-3.35,y=1.35,mx=5.6,tr=.05),Box(-.1,.4,6.1,2.3).difference(T(NOON,B6,1.05,mx=5.0,x=3,y=1.35))])
def lunch():
    o=[ring(Box(-7.4,-5,7.4,5),.16),ln(-7.4,-2.75,7.4,-2.75,.12),ln(-7.4,3.1,7.4,3.1,.12),T('PURPOSE OF VISIT',BC,1.15,w=12.6,y=-3.88),T(NOON,B6,.85,x=4.7,y=4.05),T('OFFICER: ASLEEP',BS,.72,mx=7.6,x=-2.7,y=4.05)]
    for i,s in enumerate(('BUSINESS','PLEASURE','LUNCH')): y=-1.55+i*1.75; g=T(s,AN if i<2 else AR,1.0 if i<2 else 1.15,y=y); b=g.bounds; o+=[A.translate(g,-3.9-b[0],0),ring(Box(-6.4,y-.55,-5.3,y+.55),.1)]
    o+=[path([(-6.9,1.2),(-6.2,1.75),(-5.7,2.6),(-4.6,.3)],.24),path([(-6.75,2.75),(-4.9,.95)],.20)]; return U(o)
def daylight(): h=A.scale(ngon(6,6.6,30),1.28,.92); return U([ring(h,.3),ring(h,.09,.52),T('DAYLIGHT',LG,2.3,w=9.6,y=-1.55),ln(-6.6,.05,6.6,.05,.10),T('NOTHING TO DECLARE',BC,.98,w=10.4,y=1.0),T(NOON,B6,1.0,y=2.8),T('GREEN CHANNEL',BS,.66,w=5.2,y=-3.95)])
def oneway():
    a=Polygon([(-9,-2.3),(4.6,-2.3),(4.6,-4.1),(9.6,0),(4.6,4.1),(4.6,2.3),(-9,2.3)]); return U([a.difference(U([T('ONE WAY',AR,2.05,w=11.4,x=-2.2,y=-.35),T(NOON,B6,.78,x=6.6,y=0),T('NO HARD FEELINGS',BC,.62,w=9.4,x=-2.2,y=1.52)])),ring(a.buffer(.42,join_style=2),.13)])
def bar():
    W,H=8.4,12.; o=Box(-W/2,-H/2+W/2,W/2,H/2).union(Point(0,-H/2+W/2).buffer(W/2,96)); d=Box(-1.55,-1.9,1.55,3.1).union(Point(0,-1.9).buffer(1.55,64)); glass=U([Polygon([(-1.05,-1.9),(1.05,-1.9),(.08,-.4),(-.08,-.4)]),ln(0,-.5,0,1.35,.15),ln(-.65,1.4,.65,1.4,.17),Point(.42,-1.55).buffer(.2)]); r=W/2
    return U([ring(o,.26),ring(o,.09,.46),A.translate(R('EXIT THROUGH',BC,.98,r-1.18,0,span=158),0,-H/2+W/2),d.difference(glass),T('THE BAR',AR,1.05,w=6.3,y=3.92),T(NOON,B6,.66,y=4.97)])
def shadow(): t=ngon(3,8.2); t=A.scale(t,1.05,.98); return U([ring(t,.34),ring(t,.10,.62),Point(0,-3.9).buffer(.75).difference(Point(0,-3.9).buffer(.28)),ln(0,-3.1,0,-2.3,.16),T('SHADOW',LG,1.55,w=4.7,y=-1.05),T('CONTROL',LG,1.25,w=6.2,y=.75),T('NONE FOUND',BC,.78,w=6.6,y=1.85),T(NOON,B6,.74,y=2.87)])
def overstayed(): return U([ring(Box(-10,-2.5,10,2.5),.42),T('OVERSTAYED',AR,2.7,w=18.0,y=-.45),T('BY POPULAR DEMAND',BC,.66,w=10,x=-3.6,y=1.6),T(NOON,B6,.7,x=7,y=1.6)])
def cross(): # port of the line itself
    r=5.4; return U([ring(Point(0,0).buffer(r,128),.24),ring(Point(0,0).buffer(r-1.75,128),.10),R('CROSSED THE LINE',BC,1.0,r-1.0,0,span=205),R('ON PURPOSE',BC,.86,r-1.0,180,True,span=96),Box(-r+1.8,-.72,r-1.8,.72).difference(T(NOON,OW,.92,tr=.05)),ln(0,-3.5,0,-.9,.12),ln(0,.9,0,3.5,.12),T('E',LB,.85,x=1.5,y=-1.7),T('W',LB,.85,x=-1.5,y=-1.7),T('HOME',BC,.6,x=1.6,y=1.7),T('AWAY',BC,.6,x=-1.6,y=1.7)])
def charmed(): return U([T('REFUSED',LG,3.0,w=10.6,y=-1.4),path([(-5.8,-.7),(-1,-1.35),(5.9,-2.1)],.42),path([(-5.5,-1.5),(1,-1.0),(5.6,-.75)],.26),T('THEN CHARMED',OS,1.15,w=10.6,y=1.35),ln(-5.3,2.5,-1.7,2.5,.1),ln(1.7,2.5,5.3,2.5,.1),T(NOON,B6,.7,y=2.5)])
def window(): f=rr(6.4,8.8,2.6); return U([ring(f,.3),ring(f,.12,.75),T('WINDOW',BC,1.0,w=3.9,y=-2.15),T('SEAT',BC,1.0,w=2.9,y=-.75),wavy(-2.1,2.1,.42,.13,1.4,.11),wavy(-2.1,2.1,.78,.13,1.4,.11),T('GRANTED',BC,.72,w=3.7,y=1.65),T(NOON,B6,.68,y=2.8)])
def island():
    r=5.9; w=[wavy(-2.9+abs(i)*.35,2.9-abs(i)*.35,1.35+i*.52,.16,1.85,.13) for i in range(3)]; palm=Point(0,-.2).buffer(1.,64).intersection(Box(-2,-2,2,.35)); return U([ring(Point(0,0).buffer(r,128),.16),ring(Point(0,0).buffer(r-.42,128),.16),R('ISLAND OF SECOND THOUGHTS',SX,1.15,r-1.35,0,span=248),R('DEPARTED',SX,.95,r-1.35,180,True,span=62),palm,T(NOON,B6,.95,y=-1.95)]+w)
def ferry(): r=ell(7.6,4.5); hull=Polygon([(-3.6,.2),(3.9,.2),(2.9,1.25),(-3.0,1.25)]); cab=Box(-1.9,-.6,1.4,.1); fun=Polygon([(-.6,-1.35),(.1,-1.35),(.2,-.7),(-.6,-.7)]); return U([ring(r,.26),oval(R('LAST FERRY',BC,1.35,6.0,0,span=98),1,.56,1),hull,cab.difference(U([Point(-1.3+i*.75,-.25).buffer(.17) for i in range(4)])),fun,wavy(-4.4,4.4,1.62,.11,1.1,.12),T('MISSED '+NOON,BC,.86,w=6.0,y=2.6)])
def siesta():
    s=Point(0,0).buffer(5.6,128).intersection(Box(-6,-6,6,0)); rays=[at(Box(-.12,-3.35,.12,-2.35),rot=a) for a in range(-80,81,20)]; return U([ring(s,.24),R('SIESTA IN PROGRESS',BC,.95,4.35,0,span=150),Point(0,-.24).buffer(1.9,64).intersection(Box(-3,-3,3,-.24)).difference(T(NOON,B6,.62,y=-.85)),*rays,T('KNOCK SOFTLY, OR JOIN US',BC,.72,w=11,y=.85)])
def suitcase(): b=rr(9.6,6.4,.7); h=path([(-1.5,-3.2),(-1.5,-4.25),(1.5,-4.25),(1.5,-3.2)],.34); return U([ring(b,.28),h,ln(-3.6,-3.1,-3.6,3.1,.12),ln(3.6,-3.1,3.6,3.1,.12),T('ONE BAG',LG,1.45,w=6.0,y=-1.45),T('NO PLANS',LG,1.45,w=6.0,y=.45),T(NOON,B6,.75,y=2.1),*[Point(x,y).buffer(.17) for x in (-4.2,4.2) for y in (-2.55,2.55)]])
def dog():
    r=4.3; paw=U([A.translate(ell(1.15,.95),0,.75),*[A.translate(A.rotate(ell(.42,.62),a,origin=(0,0)),x,y) for x,y,a in ((-1.25,-.25,-24),(-.48,-.98,-8),(.48,-.98,8),(1.25,-.25,24))]]); return U([ring(Point(0,0).buffer(r,128),.22),R('INSPECTED BY',BC,.8,r-.95,0,span=170),R('THE DOG '+NOON,BC,.8,r-.95,180,True,span=142),paw])
def closed(): return U([Box(-7.6,-3.6,7.6,3.6).difference(U([T('BORDER CLOSED',BC,1.5,w=13.4,y=-2.0),T('BACK AFTER LUNCH',OS,.98,w=12.2,y=-.05),Box(-6.9,.95,6.9,1.06),T(NOON,OW,1.2,x=-3.7,y=2.2),T('ISH',OW,1.2,x=.2,y=2.2),T('NO EXCEPTIONS',BC,.66,x=4.5,y=2.2,mx=4)])),ring(Box(-7.95,-3.95,7.95,3.95),.12)])
def unlikely(): return U([ln(-6.8,-2.1,6.8,-2.1,.3),ln(-6.8,-1.7,6.8,-1.7,.09),T('RETURN',SE,1.15,w=13.0,y=-.65),T('UNLIKELY',SE,1.15,w=13.0,y=1.05),ln(-6.8,2.1,6.8,2.1,.09),ln(-6.8,3.6,6.8,3.6,.3),T(NOON+'  GATE 12',B6,.8,y=2.85)])
def heart():
    t=np.linspace(0,2*np.pi,300); h=Polygon(np.c_[16*np.sin(t)**3,-(13*np.cos(t)-5*np.cos(2*t)-2*np.cos(3*t)-np.cos(4*t))]*.30); return U([ring(h,.26),ring(h,.09,.5),T('SECOND',LI,.98,w=5.6,y=-1.02),T('HONEYMOON',BC,.9,w=6.0,y=.36),T('SAME HOTEL',BC,.6,w=4.0,y=1.43),T(NOON,B6,.58,y=2.35)])
def seen(): return U([ring(Point(0,0).buffer(2.5,96),.2),T('SEEN',AR,1.0,w=3.6,y=-.3),T(NOON,B6,.52,y=.95)])
def pass_(): m=Polygon([(-6.6,4.0),(-2.1,-3.6),(.1,-.7),(1.9,-2.7),(6.6,4.0)]); snow=Polygon([(-2.1,-3.6),(-.85,-1.95),(-1.55,-1.35),(-2.1,-1.9),(-2.7,-1.2),(-3.4,-1.45)]); return U([ring(m,.24),snow.buffer(-.05),T('MOUNTAIN PASS',BC,.95,w=9.0,y=2.95),T('NOT ISSUED',BC,.8,w=5.6,y=1.5),T(NOON,B6,.72,x=.2,y=.35)])
def surprise(): p=[(-5.6,-4.6),(5.6,-4.6),(5.6,1.2)]; s=Polygon([(-5.6,-4.4),(5.6,-4.4),(5.6,.8),(4.6,3.0),(2.4,4.7),(0,5.7),(-2.4,4.7),(-4.6,3.0),(-5.6,.8)]); return U([ring(s,.3),ring(s,.09,.52),T('STATE OF',BC,.95,w=5.2,y=-3.05),T('MILD',FE,1.75,w=6.8,y=-1.05),T('SURPRISE',FE,1.3,w=8.6,y=1.25),T(NOON,B6,.8,y=3.05)])
def transit(): return U([ring(rr(12.4,4.6,2.3),.24),ring(rr(12.4,4.6,2.3),.08,.42),T('IN TRANSIT',CK,1.25,w=8.6,y=-.85),T('HOTEL BAR ONLY',BC,.74,w=7.6,y=.42),T(NOON,B6,.6,y=1.42)])
def diamond(): d=A.scale(ngon(4,6.0),1.45,.92); return U([ring(d,.28),T('DUTY',LG,1.7,mx=4.6,y=-2.05,tr=.06),T('FREE, MOSTLY',BC,1.15,w=9.4,y=.05),T(NOON,B6,.95,y=1.75),T('ONE BOTTLE',BC,.55,mx=3,y=3.05)])
def postmark():
    r=4.4; return U([ring(Point(0,0).buffer(r,128),.2),ring(Point(0,0).buffer(r-1.5,128),.12),R('SOMEWHERE WARM',BC,.82,r-.86,0,span=190),R('NO REPLY',BC,.74,r-.86,180,True,span=80),T(NOON,OW,1.15,tr=.05),*[wavy(r+.35,r+11.5,-2.4+i*1.2,.30,3.4,.22) for i in range(5)]])
def extended(): return U([T('EXTENDED',AL,1.7,w=12,y=-1.0),T('UNTIL ASKED TO LEAVE',BC,.92,w=12,y=.75),ln(-6,1.75,6,1.75,.12),T(NOON,B6,.72,y=2.55)])
def guilloche(w,h,r0,n,k,amp,lw,m=1):
    t=np.linspace(0,2*np.pi,1400); o=[]
    for i in range(n): p=2*np.pi*i/n; r=1+amp*np.sin(k*t+p)*(1+.35*np.sin(m*t)); o.append(path(np.c_[w*r*np.cos(t),h*r*np.sin(t)],lw,cap=2))
    return o
def visa():
    """the big one: engine-turned rosette, engraved border bands, blanks filled in by an officer who was also hungry"""
    W,H=31.,21.; fr=Box(-W/2,-H/2,W/2,H/2); o=[ring(fr,.34),ring(fr,.10,1.75)]
    for s in (-1,1):                                        # engine-turned bands inside the double frame
        for ph in range(4): p=ph*np.pi/2; x=np.linspace(-W/2+.75,W/2-.75,700); o.append(path(np.c_[x,s*(H/2-1.05)+.50*np.sin(x*2*np.pi/2.46+p)],.055,cap=2)); y=np.linspace(-H/2+.75,H/2-.75,500); o.append(path(np.c_[s*(W/2-1.05)+.50*np.sin(y*2*np.pi/2.43+p),y],.055,cap=2))
    rx,ry=8.6,1.2; cx,cy=8.2,1.55; ros=[at(g,cx,cy) for g in guilloche(3.45,3.45,0,6,12,.30,.075)+guilloche(2.35,2.35,0,4,12,.24,.075)]; disc=Point(cx,cy).buffer(1.32,64); o+=[U(ros).difference(disc.buffer(.12)),ring(Point(cx,cy).buffer(4.72,128),.16),disc.difference(T('12',OW,1.25,x=cx,y=cy))]
    l=-W/2+2.7; 
    def lf(s,f,h,y,mx=None,x=l,tr=.02): g=T(s,f,h,mx=mx,y=y,tr=tr); return A.translate(g,x-g.bounds[0],0)
    o+=[T('REPUBLIC OF THE LONG LUNCH',BC,1.25,w=W-5.4,y=-7.35),ln(l,-6.25,-l,-6.25,.14),lf('VISA',LB,4.1,-3.35,mx=14,tr=.03)]
    for i,(a,b) in enumerate((('VALID','NOON TO NOON'),('ENTRIES','SEVERAL'),('OCCUPATION','GUEST'),('ISSUED',NOON))): y=.35+i*1.72; o+=[lf(a,BS,.55,y+.12),lf(b,BC,1.05,y,mx=9.2,x=l+4.3),ln(l,y+.86,3.0,y+.86,.07)]
    o+=[T('THIS VISA IS NOT VALID BEFORE COFFEE',BC,.72,w=W-5.6,y=7.75)]; return U(o)
def note():                                                 # the officer's own hand, ballpoint, underlined twice
    from atelier.ink import handwriting
    q=[p for p in handwriting('fine. let him in.',1.5,'marker',seed=11)]; g=U([path(np.asarray(p)[:,:2],.17) for p in q if len(p)>1]); b=g.bounds; g=A.translate(g,-(b[0]+b[2])/2,-(b[1]+b[3])/2); w=(b[2]-b[0])/2
    return U([g,path([(-w,1.35),(-w*.2,1.22),(w*.95,1.02)],.15),path([(w*.9,1.1),(0,1.42),(-w*.55,1.62)],.13)])
ALL=dict(note=note,frontier=frontier,late=late,lunch=lunch,daylight=daylight,oneway=oneway,bar=bar,shadow=shadow,overstayed=overstayed,cross=cross,charmed=charmed,window=window,island=island,ferry=ferry,siesta=siesta,suitcase=suitcase,dog=dog,closed=closed,unlikely=unlikely,heart=heart,seen=seen,pass_=pass_,surprise=surprise,transit=transit,diamond=diamond,postmark=postmark,extended=extended,visa=visa)
if __name__=='__main__':
    from atelier import *; ims=[]; pp=16
    for n,f in ALL.items():
        g=f(); b=g.bounds; m=L.raster(L.shape(g),pp,(b[0]-.4,b[1]-.4,b[2]+.4,b[3]+.4)); ims.append(m)
    X=np.ones((1500,1900),np.float32); x=y=rh=0
    for m in sorted(ims,key=lambda m:-m.shape[0]):
        h,w=m.shape
        if x+w>1900: x=0; y+=rh; rh=0
        X[y:y+h,x:x+w]=1-m[:max(0,1500-y)]; x+=w; rh=max(rh,h)
    cv2.imwrite(sys.argv[1],X*255); print(y+rh)
