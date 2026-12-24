"""The Gargoyle Club mascot, drawn as inked parts: each part = outline, flat colour, relief for the burin, brush weight. 40 x 49 cm design space."""
import os,sys; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np,cv2,importlib.util
from atelier import *
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
from shapely import affinity
sp=importlib.util.spec_from_file_location('garg_pen',f'{HERE}/pen.py'); P_=importlib.util.module_from_spec(sp); sp.loader.exec_module(P_); spl,tube=P_.spl,P_.tube
W,H=40.,50.; X0=20.
mir=lambda P:[(2*X0-x,y) for x,y in P]
STONE,SHADE,LIGHT,SKIN,TONGUE,EYE,STEEL,DIAL,INK,LEDGE,LEDGE2,TOOTH,LETTER=range(1,14)
class Ink:
    def __init__(s,q,seed=4):
        s.q=q; s.h,s.w=int(round(H*q)),int(round(W*q)); s.col=np.zeros((s.h,s.w),np.uint8); s.a=np.zeros((s.h,s.w),np.float32); s.ink=np.zeros((s.h,s.w),np.float32); s.puff=np.zeros((s.h,s.w),np.float32); s.yy,s.xx=np.mgrid[0:s.h,0:s.w].astype(np.float32)/q; r=np.random.default_rng(seed); s.n=[r.random(4)*6.28 for _ in range(400)]; s.k=0; s.nz=noise(s.w,s.h,1.1*q,9); s.nz2=noise(s.w,s.h,.22*q,11)
    def poly(s,P):
        m=np.zeros((s.h,s.w),np.uint8); cv2.fillPoly(m,[np.round(np.asarray(P,float)*s.q*16).astype(np.int32)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
    def brush(s,P,w,closed=False,taper=True,light=True):
        """a loaded-brush line: heavier where the form turns from the light, a little alive"""
        P=np.asarray(P,float); P=np.vstack([P,P[:1]]) if closed else P; l=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]); n=max(8,int(l[-1]/.10)); u=np.linspace(0,l[-1],n); C=np.stack([np.interp(u,l,P[:,i]) for i in (0,1)],1); d=np.gradient(C,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9; m=np.stack([-d[:,1],d[:,0]],1); o=s.n[s.k%400]; s.k+=1
        ww=np.full(n,float(w))*(1+.13*np.sin(u*1.7+o[0])+.08*np.sin(u*4.1+o[1]))
        if closed and light: ar=np.sum(C[:-1,0]*C[1:,1]-C[1:,0]*C[:-1,1]); N=-m*np.sign(ar); ww*=.74+.62*np.clip(N@np.array([.55,.80]),0,1)
        if taper and not closed: t=u/l[-1]; ww*=np.clip(np.minimum(t/.28,(1-t)/.28),.0,1)**.6
        M=np.zeros((s.h,s.w),np.uint8); A,B=C+m*ww[:,None]/2,C-m*ww[:,None]/2; k=lambda Z:np.round(Z*s.q*16).astype(np.int32)
        for i in range(n-1): cv2.fillConvexPoly(M,k(np.array([A[i],A[i+1],B[i+1],B[i]])),255,cv2.LINE_AA,4)
        for i in range(0,n,2): cv2.circle(M,tuple(int(v) for v in np.round(C[i]*s.q*16)),max(1,int(ww[i]*s.q*8)),255,-1,cv2.LINE_AA,4)
        return M.astype(np.float32)/255
    def line(s,P,w,**k): s.ink=np.maximum(s.ink,s.brush(P,w,**k)); return s
    def part(s,P,col,w=.42,r=2.,th=60,lp=5.2,bend=1.6,dark=1.,lift=0.,cast=.45,shade=None,edge=True,hatch=True,flatsh=.56):
        """P closed outline; r roundness in cm; th direction the burin lines run; lp lines per cm; dark strength"""
        P=np.asarray(P,float); q=s.q; m=s.poly(P); d=np.maximum(sdf(m),0)/q; h=r*np.sqrt(np.clip(1-(1-np.clip(d/r,0,1))**2,0,1)); h=blur(h,.22*q); gy,gx=np.gradient(h*q); nn=np.sqrt(gx**2+gy**2+1); lam=(gx*.52+gy*.62+.60)/nn; g=.30+.62*lam+lift
        if cast:                                                                                   # what is in front throws a soft shadow on what is behind
            c=blur(np.roll(np.roll(m,int(.55*q),0),int(.35*q),1),.45*q)*(1-m)*(s.a>.5); s.ink=np.maximum(s.ink,s._cut(c*cast*1.5-.12,np.zeros_like(h),38,lp)*(c>.12))
        s.col=np.where(m>.5,col,s.col).astype(np.uint8); s.a=np.maximum(s.a,m); s.ink*=1-m; s.puff*=1-m
        if shade: s.col[(m>.5)&(g+.06*(s.nz-.5)<flatsh)]=shade
        if hatch: D=np.clip((.66-g)*1.75*dark,0,1); s.ink=np.maximum(s.ink,s._cut(D,h*bend,th,lp)*m); D2=np.clip((.40-g)*2.2*dark,0,1); s.ink=np.maximum(s.ink,s._cut(D2,h*bend,th+58,lp)*m)
        if edge: s.ink=np.maximum(s.ink,s.brush(P,w,closed=True)); s.a=np.maximum(s.a,s.brush(P,w,closed=True))
        return m,g
    def _cut(s,D,h,th,lp):
        """swelling burin lines: width follows darkness D, phase bends over relief h"""
        a=np.radians(th); ph=(-(s.xx)*np.sin(a)+(s.yy)*np.cos(a)+h+.16*(s.nz-.5))*lp; f=np.abs(ph-np.floor(ph)-.5)*2; gy,gx=np.gradient(ph); per=2*np.sqrt(gx**2+gy**2)+1e-6; ww=np.clip(D*1.05,0,.86)*(1+.25*(s.nz2-.5)); mn=.024*2*lp/1.; ww=np.where(ww<mn*.8,0,np.maximum(ww,mn)); return np.clip((ww-f)/per+.5,0,1)*(ww>0)*(per<1.1)
    def hi(s,P): m=np.clip((blur(s.poly(P),.11*s.q)-.5)*4.5*max(1,s.q/20)*.6+.5,0,1); s.puff=np.maximum(s.puff*(1),m); return s
    def clearpuff(s,m): s.puff*=1-m
# ------------------------------------------------------------------ hand-cut capitals: lancets and slabs, every letter from one knife
def _lan(w,h,x=0,y=0,k=.42):                                                                       # pointed arch block, base at y=0 going up (negative y)
    n=14; sh=h-w*k*1.25; t=np.linspace(0,1,n); L=[(x,y),(x,y-sh)]+[(x+w/2*(1-np.cos(a*np.pi/2)*1),y-sh-(h-sh)*np.sin(a*np.pi/2)**.9) for a in t[1:]]; R=[(2*x+w-px,py) for px,py in L[::-1][1:]]; return Polygon(L+R).buffer(0)
def glyph(c,w,h,st):
    f=lambda x0,y0,x1,y1:box(x0,-y1,x1,-y0); O=_lan(w,h); I=lambda b=st*.95,t=st*1.25:_lan(w-2*st,h-b-t,st,-b)
    vesica=lambda W_,H_:_lan(W_,H_/2+.001,0,-H_/2).union(affinity.scale(_lan(W_,H_/2+.001,0,-H_/2),1,-1,origin=(W_/2,-H_/2)))
    if c=='O': o=vesica(w,h); return o.difference(affinity.scale(o,(w-2*st)/w,(h-2.5*st)/h))
    if c in 'CG':
        o=vesica(w,h).difference(affinity.scale(vesica(w,h),(w-2*st)/w,(h-2.5*st)/h)); o=o.difference(Polygon([(w*.52,-h*.60),(w*1.1,-h*.70),(w*1.1,-h*(.30 if c=='C' else .40)),(w*.52,-h*.42)]))
        if c=='G': o=o.union(Polygon([(w*.46,-h*.47),(w,-h*.49),(w,-h*.2),(w-st,-h*.24),(w-st,-h*.36),(w*.46,-h*.36)]))
        return o
    if c=='A': return _lan(w,h).difference(I(-.1,st*1.35).union(Polygon())).union(f(st*.5,h*.24,w-st*.5,h*.24+st*.72))
    if c=='U': return affinity.scale(_lan(w,h).difference(_lan(w-2*st,h-st*1.25,st,.1)),1,-1,origin=(w/2,-h/2))
    if c=='L': return f(0,0,st,h).union(Polygon([(0,0),(w,0),(w*.98,-st*1.5),(w*.80,-st*.98),(0,-st*.98)])).union(Polygon([(-st*.22,-h),(st*1.22,-h),(st,-h+st*.6),(0,-h+st*.6)]))
    if c=='E': return f(0,0,st,h).union(Polygon([(0,0),(w,0),(w*.98,-st*1.5),(w*.8,-st*.92),(0,-st*.92)])).union(Polygon([(0,-h),(w*.98,-h),(w*.94,-h+st*1.4),(w*.78,-h+st*.92),(0,-h+st*.92)])).union(Polygon([(0,-h*.44),(w*.74,-h*.40),(w*.86,-h*.52),(w*.74,-h*.62),(0,-h*.60)]))
    if c=='Y': s=st*.98; return f(w/2-s/2,0,w/2+s/2,h*.52).union(Polygon([(-st*.1,-h),(st*1.12,-h),(w/2,-h*.55),(w-st*1.12,-h),(w+st*.1,-h),(w/2+s/2,-h*.40),(w/2-s/2,-h*.40)]))
    top=_lan(w*.96,h*.60,0,-h*.44+.0,k=.34)
    bowl=lambda y0,y1,ww:Polygon([(0,-y0),(ww*.62,-y0),(ww,-(y0+y1)/2),(ww*.62,-y1),(0,-y1)]).buffer(-.0)
    def B(y0,y1,ww): o=Polygon(spl([(0,-y0),(ww*.55,-y0),(ww*.92,-y0-(y1-y0)*.25),(ww,-(y0+y1)/2),(ww*.92,-y1+(y1-y0)*.25),(ww*.55,-y1),(0,-y1)],corner=(0,1,5,6,3))); i=affinity.scale(o,(ww-2*st)/ww,((y1-y0)-1.85*st)/(y1-y0),origin=o.envelope.centroid); return o.buffer(0).difference(i.buffer(0))
    if c=='R': return f(0,0,st,h).union(B(h*.42,h,w*.94)).union(Polygon([(w*.38,-h*.46),(w*.38+st*.95,-h*.46),(w*1.06,0),(w*1.06-st*1.12,0)]))
    if c=='B': return f(0,0,st,h).union(B(h*.50,h,w*.92)).union(B(0,h*.57,w))
def words(t,width,h,seed=2):
    WD=dict(G=1,A=1,R=1,O=1,Y=.98,L=.80,E=.82,C=.94,U=.98,B=.98); KN={'RG':-.04,'GO':-.02,'OY':-.06,'YL':.03,'LE':.02,'GA':-.03,'AR':-.01}; g=np.random.default_rng(seed); x=0; out=[]; w0=2.9; st=.92
    for i,c in enumerate(t):
        if c==' ': x+=1.25; continue
        w=w0*WD[c]; s=glyph(c,w,5.6,st); s=affinity.rotate(s,float(g.uniform(-1.6,1.6)),origin='center'); s=affinity.translate(s,x,float(g.uniform(-.10,.10))); out.append(s); x+=w+.46+KN.get(t[i:i+2],0)*3
    u=unary_union(out); a=u.bounds; k=width/(a[2]-a[0]); ky=h/(a[3]-a[1]); return [affinity.scale(affinity.translate(o,-(a[0]+a[2])/2,-a[3]),k,ky,origin=(0,0)) for o in out]
def rings(g):
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        yield np.array(p.exterior.coords),[np.array(i.coords) for i in p.interiors]
# ------------------------------------------------------------------ him
def claw(S,x,y,a,l=1.15,w=.62):
    P=np.array(spl([(-w/2,0),(-w*.42,l*.5),(w*.05,l),(w*.5,l*.45),(w/2,0)],corner=(0,2,4))); a=np.radians(a); R=np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]); S.part(P@R.T+(x,y),TOOTH,w=.24,r=.4,dark=.6,cast=.3,hatch=False)
def draw(q):
    S=Ink(q); B=S.brush
    # wings, folded like an umbrella
    wing=spl([(12,21),(9.6,16.6),(7.6,13.6),(6.6,10.6),(5.2,13.4),(3.4,17.2),(1.5,22.6),(.7,28.4),(1.4,33.2),(1.0,36.2),(4,36.4),(12,36)],corner=(3,8,9,10,11))
    for k,f in enumerate((lambda P:P,mir)):
        S.part(f(wing),SHADE,.46,r=1.5,th=75 if k==0 else 105,dark=1.15,lift=-.16,shade=None)
        for a,b in (((6.7,12.4),[(5.2,20),(3.9,28),(3.4,35.6)]),((7.1,12.8),[(7.0,20),(6.4,27),(6.2,34)]),((6.5,12.2),[(3.4,19.5),(1.9,27),(1.4,33)])): S.line(f(spl([a]+b,False)),.40)
        S.part(f(spl([(6.0,12.8),(5.0,11.6),(5.6,9.6),(7.0,8.4),(6.9,10.2),(7.7,12.2),(7.0,13.2)],corner=(3,))),TOOTH,.3,r=.6,hatch=False)
    S.part(spl([(13,19),(9.8,24),(8.4,30),(9,36),(31,36),(31.6,30),(30.2,24),(27,19)]),STONE,.46,r=4.5,th=20,shade=SHADE)
    belly=spl([(20,22),(24.4,24.5),(25,30),(23.6,36.5),(16.4,36.5),(15,30),(15.6,24.5)]); S.part(belly,LIGHT,.3,r=3.2,th=8,dark=.8,edge=False,cast=0,lift=.02)
    for y,w in ((27.6,4.0),(29.9,4.3),(32.2,4.2),(34.4,3.8)): S.line(spl([(20-w,y-.5),(20,y+.45),(20+w,y-.5)],False),.26)
    hn=spl([(4.0,28.2),(5.6,24.0),(9.0,22.7),(12.2,24.8),(13.4,29.4),(12.2,34.2),(8,36),(4.4,34.2),(3.4,31.2)])
    for k,f in enumerate((lambda P:P,mir)): S.part(f(hn),STONE,.46,r=3.6,th=40 if k==0 else 25,shade=SHADE)
    ledge(S)
    ft=spl([(2.9,35.4),(3.1,33.4),(5.2,32.3),(8.6,32.5),(11.0,33.8),(11.3,35.8),(10.0,37.3),(8.6,36.9),(7.1,37.5),(5.6,36.9),(4.0,37.2)])
    for k,f in enumerate((lambda P:P,mir)):
        S.part(f(ft),STONE,.42,r=1.7,th=15,shade=SHADE)
        for x,y in ((4.05,36.55),(7.1,36.8),(9.95,36.6)): c=f([(x,y)])[0]; claw(S,c[0],c[1],6 if k==0 else -6,1.5,.95)
        for x in (5.6,8.55): S.line(f(spl([(x+.1,34.7),(x-.15,35.8),(x,37.0)],False)),.34,taper=False)
    tl=tube([(1.9,34.6),(.95,36.6),(1.2,39.6),(3.0,42.0),(5.8,42.3),(7.6,40.8)],[1.9,1.75,1.55,1.35,1.1,.8]); S.part(tl,STONE,.42,r=.9,th=70,shade=SHADE,cast=.7); S.part(spl([(7.2,41.6),(6.5,40.2),(7.6,38.0),(9.4,36.9),(10.2,38.9),(9.7,41.2),(8.4,40.9)],corner=(0,3,5,6)),STONE,.40,r=1.0,th=30,cast=.7)
    # near arms, straight as downpipes, dog paws over the edge
    arm=spl([(12.9,21.6),(12.3,26),(12.9,30.5),(12.6,33.6),(16.9,33.9),(17.1,30),(17.9,25.6),(17.6,21.4)],corner=(3,4)); paw=spl([(11.9,36.2),(12.0,34.2),(13.6,32.9),(16.2,32.9),(18.0,34.2),(18.3,36.4),(17.2,38.0),(15.9,37.5),(14.9,38.2),(13.9,37.5),(12.7,37.9)])
    for k,f in enumerate((lambda P:P,mir)):
        S.part(f(arm),STONE,.46,r=2.1,th=12,shade=SHADE); 
        if k==1: strap(S,'back')
        S.part(f(paw),STONE,.44,r=1.8,th=12,shade=SHADE)
        for x,y in ((12.85,37.15),(14.95,37.45),(17.05,37.25)): c=f([(x,y)])[0]; claw(S,c[0],c[1],5 if k==0 else -5,1.6,1.0)
        for x in (14.05,16.05): S.line(f(spl([(x+.1,35.4),(x-.12,36.5),(x,37.7)],False)),.36,taper=False)
        S.line(f(spl([(13.2,33.6),(13.9,33.0),(15,32.8)],False)),.26)
    chain(S); watch(S); head(S); return S
def ledge(S):
    S.part([(3.2,39.0),(36.8,39.0),(36.2,43.2),(3.8,43.2)],LEDGE2,.40,r=.6,th=90,dark=.7,lift=.0)
    n=12; w=31.2/n
    for i in range(n):                                                                             # blind arcade: twelve lancets
        x=4.4+i*w; o=np.array(_lan(w*.74,3.0,x+w*.13,42.75,k=.62).exterior.coords); m=S.poly(o); S.col[m>.5]=INK; S.ink=np.maximum(S.ink,m*0); j=np.array(_lan(w*.74-.34,2.62,x+w*.13+.30,42.75,k=.62).exterior.coords); m=S.poly(j); S.col[m>.5]=LEDGE; S.ink*=1-m; D=np.clip(.75-.5*(S.xx-x)/w,0,1)*m; S.ink=np.maximum(S.ink,S._cut(D*.8,np.zeros_like(D),90,6)*m); S.ink=np.maximum(S.ink,S.brush(o,.16,closed=True,light=False))
    S.part(spl([(2.4,37.9),(37.6,37.9),(37.2,38.7),(36.4,39.3),(3.6,39.3),(2.8,38.7)],corner=(0,1,3,4)),LEDGE2,.36,r=.6,th=0,dark=1.3,lift=-.10)
    top=[(1.2,35.7),(6,35.5),(14,35.6),(21,35.5),(30,35.6),(34.4,35.5),(35.0,36.0),(36.2,35.7),(38.8,35.8),(38.9,37.0),(38.5,38.1),(28,38.2),(27.3,37.7),(26.6,38.2),(12,38.15),(1.4,38.1),(1.0,37.0)]; S.part(top,LEDGE,.46,r=.9,th=0,dark=1.,lift=.05)
    for P in ([(34.9,36.1),(34.5,36.7),(34.9,37.2),(34.6,37.9)],[(20.3,35.7),(20.6,36.5),(20.1,37.0)],[(30.8,38.0),(31.2,37.3),(30.9,36.9)]): S.line(P,.20)
def chain(S):
    C=spl([(11.9,23.0),(14,26.0),(17,27.9),(20,28.5),(23,27.9),(26,26.0),(28.1,23.0)],False); l=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]); n=15
    for j in range(n):
        u=(j+.5)/n*l[-1]; p=np.array([np.interp(u,l,C[:,i]) for i in (0,1)]); v=np.array([np.interp(u+.1,l,C[:,i]) for i in (0,1)])-p; a=np.arctan2(v[1],v[0]); t=np.linspace(0,2*np.pi,30); rx,ry=(.98,.60) if j%2==0 else (.95,.24); e=np.stack([rx*np.cos(t),ry*np.sin(t)],1)@np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]])+p; S.part(e,STEEL,.24,r=.5,hatch=False,cast=.5)
        if j%2==0: i=(e-p)*[.5,.5]+p; m=S.poly(i); S.col[m>.5]=INK; S.ink=np.maximum(S.ink,m)
WC,WR,WA=np.array([28.0,31.4]),4.7,-14
def _wt(P,): a=np.radians(WA); P=np.asarray(P,float); return np.stack([P[:,0]*np.cos(a)-P[:,1]*np.sin(a),P[:,0]*np.sin(a)+P[:,1]*np.cos(a)],1)+WC
def strap(S,which):
    pass
def watch(S):
    # bracelet far too big: it leans on the paw and gapes behind the wrist
    for sg,n in ((-1,5),(1,4)):
        for j in range(n,0,-1):
            y0=sg*(3.7+(j-1)*1.22); w=2.75-.17*j; o=lambda x0,x1,b=0:_wt([(x0,y0),(x1,y0),(x1*(1-.02),y0+sg*1.30),(x0*(1-.02),y0+sg*1.30)]); bend=np.array([-.10*j*j*(1 if sg<0 else -.6),0])
            for x0,x1,c in ((-w,-w*.38,STEEL),(w*.38,w,STEEL),(-w*.38,w*.38,TOOTH)): S.part(o(x0,x1)+bend,c,.24,r=.45,th=90+WA,dark=.9,cast=.35,lp=6)
    t=np.radians(15+30*np.arange(12)); dod=lambda r:_wt(np.stack([r*np.sin(t),-r*np.cos(t)],1)); S.part(_wt([(WR*.92,-.72),(WR+1.0,-.62),(WR+1.0,.62),(WR*.92,.72)]),STEEL,.3,r=.6,hatch=False)
    S.part(dod(WR),STEEL,.46,r=1.0,th=40,dark=1.1,lp=6,cast=.8)
    for a in np.radians(30*np.arange(12)): S.line(_wt([(np.sin(a+.26)*(WR-.05),-np.cos(a+.26)*(WR-.05)),(np.sin(a+.26)*(WR-1.02),-np.cos(a+.26)*(WR-1.02))]),.15,taper=False)
    ci=np.linspace(0,2*np.pi,72); cir=lambda r,c=(0,0):_wt(np.stack([c[0]+r*np.cos(ci),c[1]+r*np.sin(ci)],1)); S.part(cir(WR-1.0),DIAL,.30,r=.3,hatch=False,cast=0,edge=True)
    m=S.poly(cir(WR-1.15)); sh=(1-S.poly(cir(WR-1.05)+np.array([.32,.38])))*m; S.ink=np.maximum(S.ink,S._cut(sh*.55,np.zeros_like(sh),45,7)*m)
    R=WR-1.0
    for k in range(12):
        a=np.radians(30*k); L=.95 if k%3==0 else .62; w=.30 if k%3==0 else .19; f=lambda r,o:(np.sin(a)*r+np.cos(a)*o,-np.cos(a)*r+np.sin(a)*o); r1=R-.32; m=S.poly(_wt([f(r1,-w/2),f(r1,w/2),f(r1-L,w/2),f(r1-L,-w/2)])); S.ink=np.maximum(S.ink,m)
    for a,l,w,b in ((0,1.75,.62,.45),(0,2.75,.30,.6)): S.ink=np.maximum(S.ink,S.poly(_wt([(-w/2,b),(w/2,b),(w/2,-l+.4),(0,-l),(-w/2,-l+.4)])))
    m=S.poly(_wt([(-.13,-1.35),(.13,-1.35),(.13,-.55),(-.13,-.55)])); S.ink*=1-m
    a=np.radians(208); p=S.brush(_wt([(-np.sin(a)*.8,np.cos(a)*.8),(np.sin(a)*2.9,-np.cos(a)*2.9)]),.13,taper=False); S.col[p>.5]=TONGUE; S.ink*=1-p; S.ink=np.maximum(S.ink,S.poly(cir(.32)))
    S.hi(_wt(spl([(-3.9,-1.2),(-3.0,-2.9),(-1.6,-3.8),(-1.5,-3.55),(-2.7,-2.6),(-3.5,-1.1)],corner=(0,2,3,5))))
def head(S):
    f0=lambda P:P
    ear=[(14.8,8.2),(13.2,4.6),(9.6,2.0),(5.6,.8),(2.0,.9),(2.4,3.6),(3.6,5.0),(3.9,7.2),(5.5,8.4),(6.2,10.6),(8.0,11.6),(9.6,14.6)]
    chip=[(14.8,8.2),(13.2,4.6),(10.6,2.6),(8.2,1.55),(7.5,2.9),(6.5,2.3),(5.9,3.3),(4.9,1.0),(2.0,.9),(2.4,3.6),(3.6,5.0),(3.9,7.2),(5.5,8.4),(6.2,10.6),(8.0,11.6),(9.6,14.6)]
    inn=[(13.0,8.2),(11.6,5.4),(8.6,3.4),(4.2,2.2),(4.9,4.6),(5.6,6.6),(7.3,8.0),(8.0,10.0),(9.6,11.4)]
    S.part(mir(spl(chip,corner=(0,3,4,5,6,7,8,10,12,14))),STONE,.48,r=1.6,th=150,shade=SHADE); S.part(spl(ear,corner=(0,4,6,8,10)),STONE,.48,r=1.6,th=30,shade=SHADE)
    for k,f in enumerate((f0,mir)):
        P=inn if k==0 else [(13.0,8.2),(11.6,5.4),(9.4,3.9),(7.4,4.1),(6.0,4.6),(5.3,5.0),(5.6,6.6),(7.3,8.0),(8.0,10.0),(9.6,11.4)]; S.part(f(spl(P,corner=(0,3))),SKIN,.28,r=1.5,th=35 if k==0 else 145,dark=1.,lift=-.08,cast=0)
        for b in ([(12,8.8),(9.4,6.6),(6.2,4.9)],[(11,9.8),(9,8.4),(7.0,7.2)]): S.line(f(spl(b,False)),.24)
        S.part(f(spl([(14.6,8.0),(14.5,5.4),(13.4,3.3),(12.9,2.5),(15.2,3.2),(16.9,4.9),(17.6,7.6)],corner=(0,3,6))),TOOTH,.38,r=1.1,th=10,dark=1.1,lp=5.2)
    hd=spl([(20,6.6),(24.6,6.9),(28.6,8.9),(30.7,12.4),(30.9,15.8),(32.2,18.6),(31.6,21.4),(28.8,23.4),(24.8,24.4),(20,24.7),(15.2,24.4),(11.2,23.4),(8.4,21.4),(7.8,18.6),(9.1,15.8),(9.3,12.4),(11.4,8.9),(15.4,6.9)]); S.part(hd,STONE,.54,r=5.0,th=35,shade=SHADE,cast=.8,lp=5.)
    for k,f in enumerate((f0,mir)):                                                                # jowls and cheek folds
        S.line(f(spl([(10.0,16.6),(9.6,18.6),(10.6,20.6)],False)),.30); S.line(f(spl([(11.0,17.0),(10.8,18.4),(11.5,19.6)],False)),.22)
    eye(S)
    for y,w in ((12.0,.9),(13.1,1.25),(14.2,1.5)): S.line(spl([(20-w,y+.25),(20,y-.22),(20+w,y+.25)],False),.27)
    # underbite: jaw slab in front, lip line over it
    S.part(spl([(10.9,19.5),(13.4,21.3),(16.8,21.3),(20,20.9),(23.2,21.3),(26.6,21.3),(29.1,19.5),(30.0,21.6),(28.6,24.4),(25,26.0),(20,26.5),(15,26.0),(11.4,24.4),(10.0,21.6)],corner=(0,6)),STONE,.50,r=2.6,th=5,shade=SHADE,cast=.6,lift=.03)
    lip=[(10.9,19.5),(13.4,21.3),(16.8,21.3),(20,20.9),(23.2,21.3),(26.6,21.3),(29.1,19.5)]; up=[(29.1,19.5),(26.4,20.3),(23.2,20.2),(20,19.6),(16.8,20.2),(13.6,20.3),(10.9,19.5)]; mo=np.vstack([spl(lip,False),spl(up,False)]); m=S.poly(mo); S.col[m>.5]=INK; S.ink=np.maximum(S.ink,m)
    for x,h,w,a in ((13.9,4.0,2.0,-5),(26.1,3.3,1.9,6)):                                             # tusks, one better than the other
        t=np.array(spl([(-w/2,.1),(-w*.46,-h*.45),(-w*.05,-h),(w*.40,-h*.5),(w/2,.1)],corner=(0,2,4))); r=np.radians(a); t=t@np.array([[np.cos(r),np.sin(r)],[-np.sin(r),np.cos(r)]])+(x,21.75); S.part(t,TOOTH,.34,r=.9,th=0,dark=1.,lp=5.5,cast=.5)
    for x,h in ((17.0,.95),(18.3,.8),(24.2,.8)): S.part(spl([(x-.5,21.4),(x-.42,21.3-h),(x+.42,21.3-h),(x+.5,21.4)],corner=(0,3)),TOOTH,.22,r=.4,hatch=False,cast=0)
    tg=spl([(19.3,21.0),(19.0,23.6),(19.2,26.6),(20.4,28.9),(22.2,29.0),(23.4,26.9),(23.6,23.6),(23.3,20.9)],corner=(0,7)); S.part(tg,TONGUE,.46,r=1.9,th=5,dark=1.15,cast=.9,lift=-.02); S.line(spl([(21.3,21.4),(21.15,24),(21.3,26.6)],False),.32); S.hi(spl([(19.85,23.0),(19.9,25.6),(20.4,27.3),(20.75,27.0),(20.5,25.4),(20.45,23.0)]))
    # nose like a doorknob
    S.part(spl([(16.3,17.7),(17.1,15.9),(20,15.0),(22.9,15.9),(23.7,17.7),(22.4,19.3),(20,19.7),(17.6,19.3)]),SHADE,.48,r=1.9,th=0,dark=.9,cast=.7,lift=.02)
    for f in (f0,mir): m=S.poly(f(spl([(17.4,18.2),(18.2,17.3),(19.2,17.9),(18.8,18.7),(17.9,18.8)]))); S.ink=np.maximum(S.ink,m)
    S.line([(20,18.2),(20,20.4)],.3,taper=False); S.hi(spl([(17.9,16.9),(18.5,16.0),(20.2,15.65),(20.9,15.95),(19.6,16.35),(18.5,17.1)]))
    # wear: chips, pits, one honest crack
    S.line([(25.6,7.4),(25.1,8.5),(26.0,9.3),(25.5,10.2)],.24); S.line([(26.0,9.3),(26.8,9.7)],.18)
    for x,y,r in ((12.6,22.9,.17),(13.4,23.6,.12),(14.1,22.7,.10),(27.0,23.4,.16),(26.1,24.1,.11),(18.0,8.2,.13),(21.4,8.7,.17),(22.3,8.0,.1),(6.4,27.6,.15),(7.2,28.6,.11),(6.2,29.4,.1),(14.3,28.0,.12),(15.0,29.0,.1)): S.ink=np.maximum(S.ink,S.poly([(x+r*np.cos(t)*1.2,y+r*np.sin(t)) for t in np.linspace(0,6.28,14)]))
    S.hi(tube([(11.6,10.0),(12.7,8.7),(14.2,7.9)],[.3,.75,.3])); S.hi(tube([(15.2,7.65),(15.9,7.5)],[.42,.42])); S.hi(tube([(4.75,28.4),(5.3,26.2),(6.7,24.6)],[.25,.7,.3])); S.hi(tube([(7.6,24.1),(8.2,23.9)],[.36,.36])); S.hi(tube([(33.0,25.0),(34.2,26.2)],[.3,.5])); S.hi(tube([(13.45,27.2),(13.5,29.2),(13.45,31.0)],[.25,.55,.25]))
SHUT=False
def eye(S):
    for cx,lid,k in ((15.1,.26,0),(24.9,.60,1)) if not SHUT else ((15.1,.80,2),(24.9,.80,2)):
        c=np.array([cx,14.6]); t=np.linspace(0,2*np.pi,60,endpoint=False); e=lambda r,o=(0,0):np.stack([c[0]+o[0]+r*np.cos(t),c[1]+o[1]+r*np.sin(t)*.96],1); S.part(e(3.15),SHADE,.30,r=1.6,th=20,dark=1.2,cast=0,lift=-.1); S.part(e(2.65),STONE if SHUT else EYE,.42,r=2.4,th=30,dark=.9,cast=0,lift=.14)
        if k==2: y=c[1]+.55; L=np.vstack([spl([(c[0]-2.95,y-.6),(c[0]-1.5,y+.75),(c[0],y+1.1),(c[0]+1.5,y+.75),(c[0]+2.95,y-.6)],False),spl([(c[0]+2.6,c[1]-1.9),(c[0],c[1]-3.0),(c[0]-2.6,c[1]-1.9)],False)]); S.part(L,STONE,.62,r=2.4,th=15,dark=1.,shade=SHADE,cast=.7); continue
        p=np.array([.95,.85]) if k==0 else np.array([.75,1.05]); m=S.poly(e(1.12,p)); S.ink=np.maximum(S.ink,m); g=S.poly(e(.38,p+[-.40,-.42])); S.ink*=1-g; S.col[g>.5]=TOOTH; S.puff=np.maximum(S.puff,g)
        y=c[1]-2.65*.96+lid*5.1; L=np.vstack([spl([(c[0]-2.95,y-.1+(.3 if k else .5)),(c[0],y+.42),(c[0]+2.95,y-.1)],False),[(c[0]+3.0,c[1]-1.2)],spl([(c[0]+2.4,c[1]-2.3),(c[0],c[1]-3.2),(c[0]-2.4,c[1]-2.3)],False),[(c[0]-3.0,c[1]-1.2)]]); S.part(L,STONE,.44,r=2.0,th=15,dark=1.1,shade=SHADE,cast=.7)
    for k,f in enumerate((lambda P:P,mir)):
        dy=0 if k==0 else 1.0; b=[(10.4,12.8+dy),(11.6,10.4+dy*.8),(15.0,9.3+dy*.8),(18.2,10.6+dy*.6),(19.5,12.6),(18.6,13.4),(16.6,12.2+dy*.8),(14.0,11.6+dy),(11.8,12.4+dy)]; S.part(f(spl(b)),STONE,.46,r=1.3,th=20,dark=1.15,shade=SHADE,cast=.8)
def lettering(S,y,w=37.,h=5.2):
    G=words('GARGOYLE CLUB',w,h); m=np.zeros((S.h,S.w),np.float32)
    for g in G:
        g=affinity.translate(g,X0,y)
        for e,I in rings(g):
            k=S.poly(e)
            for i in I: k*=1-S.poly(i)
            m=np.maximum(m,k)
    return m
def nap(q):
    """the same face at noon: both eyes shut"""
    global H,SHUT; h0=H; H=41.; SHUT=True
    try: S=Ink(q,7); head(S)
    finally: H=h0; SHUT=False
    return S
if __name__=='__main__':
    import time; q=int(sys.argv[1]); t=time.process_time(); S=draw(q); L=lettering(S,49.4); print(time.process_time()-t); c={0:'#e8e2d2',STONE:'#9db0ad',SHADE:'#6f8a8a',LIGHT:'#c9d3c6',SKIN:'#e58a7c',TONGUE:'#e2453c',EYE:'#ffd23e',STEEL:'#c2ccd0',DIAL:'#fbf4e2',INK:'#17181c',LEDGE:'#c9bda4',LEDGE2:'#a89a80',TOOTH:'#fbf4e2'}; im=np.zeros((S.h,S.w,3),np.float32)
    for k,v in c.items(): im[S.col==k]=hex2rgb(v)
    i=np.maximum(S.ink,L)[...,None]; im=im*(1-i)+hex2rgb('#17181c')*i; p=S.puff[...,None]; im=im*(1-p)+p; save((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/../mine18/garg.png',np.dstack([im,np.ones((S.h,S.w),np.float32)]))
