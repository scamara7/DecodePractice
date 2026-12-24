"""The point paper: one 40.5 x 27 cm repeat, 324 x 216 tufts, eight yarns. Everything is drawn as dense outlines in cm so it can melt, then graphed one tuft at a time."""
import numpy as np, cv2, os, functools, hashlib
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
F=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/fonts/'
TW,TH,P=40.5,27.0,.125; NX,NY=324,216; SS=8            # tile cm, tuft pitch cm, px per tuft while graphing
GR,TN,DK,CR,HT,GD,CL,PK=range(8)                        # ground, tone, dark, cream, hot, gold, cool, pink
tau=2*np.pi
def circ(x,y,r,n=160): t=np.linspace(0,tau,n,endpoint=False); return np.c_[x+r*np.sin(t),y-r*np.cos(t)]
def pol(x,y,r,a): a=np.radians(a); return np.stack([x+r*np.sin(a),y-r*np.cos(a)],-1)     # a = clock degrees
def sector(x,y,r0,r1,a0,a1,n=24): a=np.linspace(a0,a1,n); return np.r_[pol(x,y,r1,a),pol(x,y,r0,a[::-1])]
def dens(p,step=.06,close=True):
    p=np.asarray(p,float); q=np.r_[p,p[:1]] if close else p; out=[]
    for a,b in zip(q[:-1],q[1:]): k=max(1,int(np.hypot(*(b-a))/step)); out.append(a+(b-a)*np.linspace(0,1,k,endpoint=False)[:,None])
    return np.concatenate(out)
def band(c,w0,w1):
    """strip between offsets w0..w1 of centre line c (scalars or arrays)"""
    d=np.gradient(c,axis=0); n=np.c_[-d[:,1],d[:,0]]/np.maximum(np.hypot(d[:,0],d[:,1]),1e-9)[:,None]; a=np.broadcast_to(np.asarray(w0,float),len(c))[:,None]; b=np.broadcast_to(np.asarray(w1,float),len(c))[:,None]
    return np.r_[c+n*a,(c+n*b)[::-1]]
@functools.lru_cache(None)
def face(f): t=TTFont(F+f); return t,t.getGlyphSet(),t.getBestCmap()
@functools.lru_cache(None)
def contours(font,ch,n=14):
    t,gs,cm=face(font); g=gs[cm[ord(ch)]]; pen=DecomposingRecordingPen(gs); g.draw(pen); out=[]; cur=[]
    for op,a in pen.value:
        if op=='moveTo': cur=[a[0]]
        elif op=='lineTo': cur.append(a[0])
        elif op=='qCurveTo':
            q=list(a)
            if q[-1] is None: m=tuple((np.array(q[-2])+np.array(q[0]))/2.); cur=[m]; q[-1]=m
            p0=np.array(cur[-1],float)
            for i in range(len(q)-1):
                c=np.array(q[i],float); e=np.array(q[i+1],float) if i==len(q)-2 else (np.array(q[i],float)+np.array(q[i+1],float))/2
                for u in np.linspace(0,1,n)[1:]: cur.append(tuple((1-u)**2*p0+2*u*(1-u)*c+u*u*e))
                p0=e
        elif op=='curveTo':
            p0,c1,c2,e=[np.array(v,float) for v in (cur[-1],)+tuple(a)]
            for u in np.linspace(0,1,n)[1:]: cur.append(tuple((1-u)**3*p0+3*u*(1-u)**2*c1+3*u*u*(1-u)*c2+u**3*e))
        elif op in('closePath','endPath') and len(cur)>2: out.append(np.array(cur,float)*[1,-1]); cur=[]
    return out,g.width
def glyphs(s,font,cap,track=0):
    """outlines of a word, cap height `cap` cm, centred on 0,0"""
    H=np.ptp(np.concatenate(contours(font,'H')[0])[:,1]); k=cap/H; x=0; out=[]
    for ch in s:
        c,w=contours(font,ch); out+=[q*k+[x,0] for q in c]; x+=w*k+track
    a=np.concatenate(out); c=(a.min(0)+a.max(0))/2; return [o-c for o in out]
def rot(p,deg,x=0,y=0,s=1.): a=np.radians(deg); c,q=np.cos(a),np.sin(a); p=np.asarray(p)*s; return np.c_[p[:,0]*c-p[:,1]*q+x,p[:,0]*q+p[:,1]*c+y]
def bez(*P,n=40):
    t=np.linspace(0,1,n)[:,None]; a,b,c,d=map(np.asarray,P); return (1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d
def pip(k,s=1.):
    """card suit, height about 2*s, centred"""
    def sym(h): h=np.concatenate(h); return np.r_[h,h[::-1]*[-1,1]]
    if k=='d': return [sym([bez((0,-1.12),(.25,-.6),(.45,-.3),(.8,0)),bez((.8,0),(.45,.3),(.25,.6),(0,1.12))])*s]
    if k=='h': return [sym([bez((0,-.5),(.12,-1.02),(.98,-1.12),(.98,-.36)),bez((.98,-.36),(.98,.2),(.32,.55),(0,1.1))])*s]
    st=sym([bez((0,.1),(.06,.6),(.12,.9),(.48,1.1)),np.array([[.0,1.1]])])*s
    if k=='s': return [sym([bez((0,-1.12),(.22,-.6),(1.0,-.25),(1.0,.28)),bez((1.,.28),(1.0,.86),(.22,.84),(0,.42))])*s,st]
    return [circ(0,-.62,.48)*s,circ(-.52,.18,.48)*s,circ(.52,.18,.48)*s,circ(0,0,.3)*s,st]
class Tile:
    def __init__(s): s.a=np.zeros((NY*SS,NX*SS),np.uint8); s.k=SS/P; s.f=None
    def fill(s,polys,col,clip=None,warp=True,step=.06,eo=False):
        if isinstance(polys,np.ndarray): polys=[polys]
        ps=[]
        for q in polys:
            q=dens(q,step)
            if s.f and warp: q=s.f(q)
            ps.append(q*s.k)
        al=np.concatenate(ps); lo,hi=al.min(0),al.max(0); W,H=NX*SS,NY*SS
        for i in range(int(np.floor(-hi[0]/W)),int(np.ceil((W-lo[0])/W))+1):
            for j in range(int(np.floor(-hi[1]/H)),int(np.ceil((H-lo[1])/H))+1):
                if hi[0]+i*W<0 or lo[0]+i*W>W or hi[1]+j*H<0 or lo[1]+j*H>H: continue
                z=[np.round((q+[i*W,j*H])*16).astype(np.int32) for q in ps]
                for grp in ([z] if eo else [[q] for q in z]): cv2.fillPoly(s.a,grp,int(col),cv2.LINE_8,4)
    def edge(s,polys,col,w,back=None):
        """fill plus a drawn outline w cm outside"""
        from shapely.geometry import Polygon; from shapely.ops import unary_union
        if isinstance(polys,np.ndarray): polys=[polys]
        g=unary_union([Polygon(s.f(dens(q)) if s.f else q).buffer(0) for q in polys]).buffer(w); g=[g] if g.geom_type=='Polygon' else g.geoms; f=s.f; s.f=None; s.fill([np.array(a.exterior.coords) for a in g],col); s.f=f
    def text(s,t,font,cap,x,y,col,rotd=0,track=0,sx=1.):
        gl=[rot(g*[sx,1],rotd,x,y) for g in glyphs(t,font,cap,track)]
        s.fill(gl,col,step=.05,eo=True)
    def graph(s):
        n=[(s.a==i).reshape(NY,SS,NX,SS).mean((1,3)) for i in range(8)]; return np.argmax(np.stack(n)*np.array([.96,1.,1.05,1.12,1,1.05,1,1])[:,None,None],0).astype(np.uint8)
# ---------------------------------------------------------------- motifs
def spade_hand(T,x,y,a,L,w,suit,col,ol=.16,ps=.2):
    """a watch hand that ends in a card suit"""
    parts=[np.array([[-w*.5,0],[w*.5,0],[w*.32,-L*.66],[-w*.32,-L*.66]])]+[q+[0,-L*(1-ps)] for q in pip(suit,L*ps)]+[np.array([[-w*.4,0],[w*.4,0],[w*.55,L*.2],[-w*.55,L*.2]])]
    parts=[rot(dens(q),a,x,y) for q in parts]
    if ol: T.edge(parts,DK if col!=DK else CR,ol)
    T.fill(parts,col)
def burst(T,x,y,r0,r1,n,cols,twist=0,ph=0,wave=0.,short=.72):
    """firework behind a dial: a flame, a spark, a flame"""
    for lay in (1,0):
        for i in range(n):
            a=360/n*(i+.5*lay)+ph; L=(r1 if lay==0 else r0+(r1-r0)*short)-r0; t=np.linspace(0,1,26); c=pol(x,y,r0+L*t,a+twist*np.sin(t*np.pi*1.25)); W=np.radians(360/n)*r0*(.36 if lay==0 else .2)
            hw=W*np.where(t<.45,1-.35*np.sin(t/.45*np.pi)*.6,1-(np.maximum(t-.45,0)/.55)**1.6); T.fill(band(c,-hw-.15,hw+.15),DK,step=.1); T.fill(band(c,-hw,hw),cols[i%2] if lay==0 else cols[2],step=.1)
            if lay==0: T.fill(band(c[:15],-hw[:15]*.28,hw[:15]*.28),cols[3],step=.1)
            else: q=pol(x,y,r0+L+.75,a); T.fill(circ(*q,.42,30),DK); T.fill(circ(*q,.29,30),cols[3])
def roulette(T,x,y,R):
    k=R/8.; T.fill(circ(x,y,R+.18),DK); T.fill(circ(x,y,R),GD); T.fill(circ(x,y,R-.34*k),DK)
    for i in range(60): T.fill(circ(*pol(x,y,R-.66*k,i*6),.13*k if i%5 else .24*k,24),CR if i%5 else GD)
    T.fill(circ(x,y,R-.98*k),GD)
    for h in range(1,13): T.fill(sector(x,y,3.7*k,R-1.2*k,h*30-14.3,h*30+14.3),CL if h==12 else (HT if h%2 else DK))
    for h in range(1,13): q=pol(x,y,5.55*k,h*30); T.text(str(h),'AlfaSlabOne-400.ttf',1.5*k,q[0],q[1],CR,h*30,track=-.02)
    T.fill(circ(x,y,3.85*k),GD); T.fill(circ(x,y,3.6*k),DK)
    for i in range(12): T.fill(sector(x,y,1.2*k,3.35*k,i*30-9,i*30+9),HT if i%2 else PK)
    for i in range(12): T.fill(circ(*pol(x,y,3.0*k,i*30+15),.2*k,20),GD)
    T.fill(circ(x,y,1.5*k),DK); T.fill(circ(x,y,1.3*k),GD)
    spade_hand(T,x,y,-2.5,3.7*k,.62*k,'h',CR,.18,.27); spade_hand(T,x,y,-30,5.9*k,.6*k,'s',CR,.2,.2); T.fill(circ(x,y,.55*k),HT); T.fill(circ(x,y,.24*k),CR)
    b=pol(x,y,R-1.75*k,7.5); T.fill(circ(*b,.52*k),DK); T.fill(circ(*b,.4*k),CR)
def melting(T,x,y,R,drips,rows):
    """a dial that has had enough. everything below its waist runs"""
    ks=np.array([d[0] for d in drips]); 
    def f(p):
        dx=p[:,0]-x; dy=p[:,1]-y; g=np.zeros(len(p))
        for cx,w,l in drips: g=g+l*np.exp(-(np.abs(dx-cx)/w)**2.2)
        t=np.clip((dy+R*.25)/(R*1.25),0,1.2); q=p.copy(); q[:,1]+=g*t**2.6; q[:,0]+=.35*np.sin(q[:,1]*.55)*np.clip(t,0,1); return q
    T.f=f; k=R/7.
    T.edge(circ(x,y,R,700),DK,.2); T.fill(circ(x,y,R,700),GD); T.edge(circ(x,y,R-.62*k,700),DK,.1); T.fill(circ(x,y,R-.62*k,700),CR)
    for i in range(60): T.fill(sector(x,y,R-1.22*k,R-.86*k,i*6-(.9 if i%5 else 1.9),i*6+(.9 if i%5 else 1.9),4),DK if i%5 else HT)
    N='XII I II III IIII V VI VII VIII IX X XI'.split()
    for h,s in enumerate(N): q=pol(x,y,R-2.35*k,h*30); T.text(s,'AlfaSlabOne-400.ttf',1.62*k,q[0],q[1],HT if h==0 else DK,h*30,track=-.04,sx=.86 if len(s)<3 else .74)
    T.fill(circ(x,y,2.75*k),DK); T.fill(circ(x,y,2.6*k),CL)
    for i in range(24): T.fill(sector(x,y,.9*k,2.35*k,i*15-3.4,i*15+3.4,4),DK if i%2 else CR)
    spade_hand(T,x,y,128,3.9*k,.62*k,'c',HT,.2,.27); spade_hand(T,x,y,70,5.7*k,.6*k,'d',HT,.2,.2); T.fill(circ(x,y,.6*k),DK); T.fill(circ(x,y,.36*k),GD); T.f=None
def chip(T,x,y,r,a,col,suit='s',pc=CR,face_=CR):
    T.fill(circ(x,y,r+.16),DK); T.fill(circ(x,y,r),col)
    for i in range(6): T.fill(sector(x,y,r*.76,r,i*60+a-13,i*60+a+13,5),CR if col!=CR else HT)
    T.fill(circ(x,y,r*.7),DK); T.fill(circ(x,y,r*.6),face_); T.fill([rot(q,a*.3,x,y) for q in pip(suit,r*.42)],DK if suit in 'sc' else HT)
def tiny(T,x,y,r,h,m,rim,fc,hd):
    T.fill(circ(x,y,r+.13,60),DK); T.fill(circ(x,y,r,60),rim); T.fill(circ(x,y,r*.76,60),fc)
    for a,l,w in ((h,.4,.16),(m,.62,.13)): T.fill(rot(np.array([[-w,.0],[w,.0],[w*.7,-l*r],[-w*.7,-l*r]]),a,x,y),hd)
    T.fill(circ(x,y,.13,20),hd)
def coupe(T,x,y,s,a):
    """champagne coupe, the bowl is the lower half of a dial; it spills minutes"""
    R=lambda q: rot(q,a,x,y,s)
    bowl=np.r_[bez((-2.7,-1.1),(-2.5,1.3),(-.9,1.9),(0,2.0)),bez((0,2.0),(.9,1.9),(2.5,1.3),(2.7,-1.1))]; stem=np.r_[bez((-.42,1.8),(-.12,2.6),(-.13,4.2),(-.2,4.9)),bez((-.2,4.9),(-.5,5.35),(-1.7,5.3),(-1.9,5.7)),bez((1.9,5.7),(1.7,5.3),(.5,5.35),(.2,4.9)),bez((.2,4.9),(.13,4.2),(.12,2.6),(.42,1.8))]
    wine=np.r_[bez((-2.36,-.45),(-2.1,1.1),(-.8,1.55),(0,1.62)),bez((0,1.62),(.8,1.55),(2.1,1.1),(2.36,-.45))]
    T.edge([R(dens(bowl)),R(dens(stem))],DK,.2); T.fill([R(bowl),R(stem)],CR); T.fill(R(wine),GD)
    for i in range(1,12): t=90+i*15; T.fill(R(np.array([pol(0,-.55,1.98,t-2.6),pol(0,-.55,1.98,t+2.6),pol(0,-.55,1.5 if i%3 else 1.15,t+2.6),pol(0,-.55,1.5 if i%3 else 1.15,t-2.6)])),DK)
    T.fill(R(rot(np.array([[-.12,0],[.12,0],[.05,1.5],[-.05,1.5]]),28,0,-.45)),HT); T.fill(R(circ(0,-.45,.24)),HT)
    T.fill(R(np.array([[-2.7,-1.15],[2.7,-1.15],[2.72,-.95],[-2.72,-.95]])),CR)
def card(T,x,y,a,n,suit,w=4.2,h=6.0,court=None):
    r=.45; b=np.array([[-w/2+r,-h/2],[w/2-r,-h/2],[w/2-.13,-h/2+.13],[w/2,-h/2+r],[w/2,h/2-r],[w/2-.13,h/2-.13],[w/2-r,h/2],[-w/2+r,h/2],[-w/2+.13,h/2-.13],[-w/2,h/2-r],[-w/2,-h/2+r],[-w/2+.13,-h/2+.13]]); R=lambda q: rot(q,a,x,y)
    T.edge(R(b),DK,.18); T.fill(R(b),CR); ink=HT if suit in 'hd' else DK
    for q,z in (((-w/2+.92,-h/2+1.05),0),((w/2-.92,h/2-1.05),180)): T.text(n,'AlfaSlabOne-400.ttf',1.15,*R(np.array([q]))[0],ink,a+z,track=-.03,sx=.85)
    T.fill([R(q+[.28,.62]) for q in pip(suit,1.0)],ink)
def ribbon(T,c,W,stripes,ticks=True):
    """five-stripe satin ribbon; the gold edge is a minute track"""
    T.fill(band(c,-W-.2,W+.2),DK,step=.2)
    for a,b,col in stripes: T.fill(band(c,a*W,b*W),col,step=.2)
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; n=int(round(d[-1]/.62/5))*5
    if ticks:
        for i in range(n):
            u=d[-1]*(i+.5)/n; g=lambda v: np.array([np.interp(v,d,c[:,0]),np.interp(v,d,c[:,1])]); p,q=g(u-.02),g(u+.02); t=(q-p)/np.hypot(*(q-p)); m=np.array([-t[1],t[0]]); w=.2 if i%5==0 else .085; o0,o1=(.60 if i%5==0 else .74)*W,.94*W; e=g(u); T.fill(np.array([e+m*o0-t*w,e+m*o0+t*w,e+m*o1+t*w,e+m*o1-t*w]),DK)
def volute(x,y,r,a0,turns,sgn=1,n=160):
    t=np.linspace(0,1,n); return pol(x,y,r*(1-t)**.85+.25,a0+sgn*360*turns*t), t
def build(v=None):
    T=Tile()
    # ground: every dot is a small clock and every one of them is wrong, twelve minutes later per column
    gx,gy=2.25,2.25
    for i in range(18):
        for j in range(12):
            x,y=(i+.5)*gx,(j+.5+(i%2)*.5)*gy; m=(i*60+j*36)%360; T.fill(circ(x,y,.94,60),TN); T.fill(circ(x,y,.68,60),GR)
            for a,l in ((m/12+j*30,.38),(m,.56)): T.fill(rot(np.array([[-.1,.1],[.1,.1],[.09,-l],[-.09,-l]]),a,x,y),TN)
    t=np.linspace(0,1,700); X=t*TW; A=7.6
    wave=lambda off,am=A,ph=0: np.c_[X,off-am*np.sin(tau*(X/TW+ph))-1.1*np.sin(2*tau*(X/TW+ph))*0]
    # fireworks
    burst(T,10.1,6.6,6.6,12.4,15,[HT,PK,CR,GD],twist=5,ph=4,short=.5); burst(T,30.4,20.6,7.6,12.8,18,[CL,GD,CR,HT],twist=-5,short=.45)
    # thin ribbon, half a turn out of step
    c=wave(2.2,9.4,.0); 
    # the big one
    c=wave(0,A); W=2.55; ribbon(T,c,W,[(-1,-.62,HT),(-.62,-.22,PK),(-.22,.02,CR),(.02,.5,CL),(.5,1,GD)])
    return T
def finish(T):
    # ribbon curls that break off the big one
    for x,y,r,a,tn,s,cs in ((20.9,9.6,3.3,150,1.55,1,(CL,CR,PK)),(.6,17.6,3.3,-30,1.55,1,(HT,CR,GD))):
        c,t=volute(x,y,r,a,tn,s); w=.95*(1-t)**.75+.06; T.fill(band(c,-w-.18,w+.18),DK,step=.1); T.fill(circ(*c[-1],.72),DK); T.fill(band(c,-w,-w*.25),cs[0],step=.1); T.fill(band(c,-w*.25,w*.2),cs[1],step=.1); T.fill(band(c,w*.2,w),cs[2],step=.1); T.fill(circ(*c[-1],.54),GD)
    roulette(T,30.4,20.6,7.9)
    melting(T,10.1,6.4,7.1,[(-4.6,1.25,2.6),(-1.7,1.55,7.8),(1.5,1.3,1.6),(4.2,1.4,5.2)],None)
    for x,y,a,n,s in ((16.5,19.2,-24,'11','c'),(21.4,18.9,20,'1','s'),(18.9,18.3,-2,'12','h')): card(T,x,y,a,n,s,3.6,5.2)
    coupe(T,.4,6.9,.95,14)
    for x,y,r,h,m in ((.9,3.1,.95,120,60),(2.7,1.3,.7,300,200),(38.9,2.0,.75,40,330),(1.2,-.6,.55,80,180)): tiny(T,x,y,r,h,m,GD,CR,DK)
    chip(T,17.9,24.6,1.75,10,HT,'s'); chip(T,3.2,24.0,1.75,30,CL,'h'); chip(T,37.4,9.4,1.6,0,PK,'c'); chip(T,22.4,3.0,1.6,20,HT,'d')
    return T
@functools.lru_cache(4)
def point_paper(v=0):
    src=open(__file__).read().split('# ---- WEAVE')[0]; f=os.path.dirname(os.path.abspath(__file__))+f'/cache/paper_{v}_{hashlib.md5(src.encode()).hexdigest()[:10]}.npy'
    if os.path.exists(f): return np.load(f)
    g=finish(build(v)).graph(); np.save(f,g); return g
# ---- WEAVE (nothing below changes the drawing)
from numba import njit
@njit(cache=True,fastmath=True)
def _tuft(pap,col,bk,W,H,pp,P,ao,wear):
    NY,NX=pap.shape; out=np.empty((H,W,3),np.float32)
    def h(i,j,k):
        n=(i*374761393+j*668265263+k*2147483647)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffff)/65535.
    for y in range(H):
        Y=(y+.5)/pp/P
        for x in range(W):
            X=(x+.5)/pp/P; bi=int(np.floor(X)); bj=int(np.floor(Y)); best=9.; sec=9.; ti=tj=0; dx=dy=0.
            for j in range(bj-1,bj+2):
                for i in range(bi-1,bi+2):
                    cx=i+.5+.30*(h(i,j,1)-.5); cy=j+.5+.30*(h(i,j,2)-.5); ux=X-cx; uy=Y-cy; d=ux*ux+uy*uy
                    if d<best: sec=best; best=d; ti=i; tj=j; dx=ux; dy=uy
                    elif d<sec: sec=d
            e=np.sqrt(sec)-np.sqrt(best); r=np.sqrt(best); a=h(ti,tj,3)*6.283; s=dx*np.cos(a)+dy*np.sin(a); u=-dx*np.sin(a)+dy*np.cos(a)
            dome=1.-1.9*r*r; crease=1.-.46*np.exp(-(s+.15*np.sin(u*7.))**2/.0045)*(.35+.65*min(1.,r*3.)); lit=.5-.95*(dx*.62+dy*.78)
            fib=0.86+.26*h(int(np.floor(X*9)),int(np.floor(Y*9)),5)
            g=min(1.,e/.24); L=(.52+.62*lit*1.05)*(.72+.28*dome)*crease*fib*(.84+.28*h(ti,tj,4)); L*=1.12
            q=ao[tj%NY,ti%NX]; w=wear[min(max(tj,0),wear.shape[0]-1),min(max(ti,0),wear.shape[1]-1)]; c=pap[tj%NY,ti%NX]
            L*=q*w; f=.26+.74*g*(1.6-.6*g)
            for k in range(3): out[y,x,k]=(col[c,k]*L*f+bk[k]*(1-f)*.35)
    return out
def carpet(W,H,pp,pal,v=0,gain=1.2):
    """W x H px of real pile. The repeat repeats; the yarn never does."""
    k=max(1,int(np.ceil(36/pp))); q=pp*k; pap=point_paper(v); n=np.stack([(pap==np.roll(pap,(a,b),(0,1))) for a in (-1,0,1) for b in (-1,0,1)]).mean(0); ao=(.80+.20*n).astype(np.float32)
    nx,ny=int(W/pp/P)+2,int(H/pp/P)+2; r=np.random.default_rng(7); wr=cv2.resize(r.random((7,9)).astype(np.float32),(nx,ny),interpolation=cv2.INTER_CUBIC); st=np.sin((np.arange(nx)*P)*tau/9.5+.5); wr=(1+.07*(wr-.5)+.022*np.tanh(st*5)[None]).astype(np.float32)
    lin=np.float32(pal)**2.2; im=_tuft(pap,lin,lin[np.argmin(lin.sum(1))],W*k,H*k,q,P,ao,wr); im=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA) if k>1 else im
    return np.clip(im*gain*1.4,0,1)**(1/2.2)
