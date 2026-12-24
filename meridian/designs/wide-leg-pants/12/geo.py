"""one leg of the pants as a clustered gothic pier, modelled in cm as real surfaces, then cut as a line engraving"""
import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import engrave as E
import studio as st, functools
HERE=os.path.dirname(os.path.abspath(__file__)); W,Hh=38.5,109.0          # leg canvas (cm): panel half plus 1 cm over the centre line
D=8.0; EYE=62.
@functools.lru_cache(1)
def edges():
    o=st.outline('wide-leg-pants','front',10)>.5; ys=np.arange(o.shape[0])/10.; L=np.full(len(ys),np.nan); R=L.copy()
    for i in range(o.shape[0]):
        r=np.where(o[i,:375])[0]
        if len(r)>50: L[i]=r[0]/10; R[i]=(r[-1]+1)/10
    ok=~np.isnan(L); p=np.polyfit(ys[ok],L[ok],4); q=np.polyfit(ys[ok],R[ok],5); y=np.linspace(0,109,220)
    a,b=np.polyval(p,np.clip(y,1,108)),np.minimum(np.polyval(q,np.clip(y,1,108)),37.5); return y,(a+b)/2,(b-a)/2
RIGHT=[False]      # is this the leg on the right of the canvas? its frame starts at the centre line
def cxhw(y): Y,c,h=edges(); c=np.interp(y,Y,c); return (37.5-c if RIGHT[0] else c),np.interp(y,Y,h)
def hull(x): return D*np.sqrt(np.clip(1-(x/20.5)**2,.02,1))
SH=[(0,4.35,1),(-8.5,2.65,1),(8.5,2.65,1),(-13.45,1.45,0),(13.45,1.45,0),(-17.5,1.75,0),(17.5,1.75,0)]
def shafts(x,g=0.):
    z=hull(x)-2.6+g*2.6
    for c,r,f in SH:
        q=np.clip(r*r-(x-c)**2,0,None); s=hull(np.float64(c))-r*.62+np.sqrt(q)*1.08; s=np.where(np.abs(x-c)<r,s,-9)
        if f: w=.16*r; s=np.where(np.abs(x-c)<w,hull(np.float64(c))+r*.46+.34,s)
        z=np.maximum(z,s)
    return z
def torus(y,c,r,a=1.): return a*np.sqrt(np.clip(1-((y-c)/r)**2,0,1))
def pier(chips,seed):
    x=np.linspace(-20.4,20.4,1100); yy=np.unique(np.concatenate([np.arange(-6,34,.07),np.arange(34,58,.12),np.arange(58,66,.06),np.arange(66,86,.12),np.arange(86,116,.06)])); X,Y=np.meshgrid(x,yy); AA=smoothstep(6.,34.,Y); hu=hull(X)*AA+(D-1.1)*(1-AA);      # towards the waist the two piers flatten into one entablature
    sh=np.broadcast_to(shafts(x)[None],X.shape)
    Z=np.where((Y>29)&(Y<91),sh,hu-1.2)
    # ---- capital: bell under the leaves, then the abacus that is the waistband
    bell=hu-1.0+1.6*np.clip((29-Y)/23,0,1)**2.2; Z=np.where(Y<=29.2,bell,Z)
    ab=np.where(Y<6.4,hu+1.9,-9); ab=np.maximum(ab,np.where(np.abs(Y-5.2)<1.05,hu+2.1+torus(Y,5.2,1.05,1.0),-9)); ab=np.where((Y>2.75)&(Y<4.15),hu+2.2-torus(Y,3.45,.75,.9),ab); ab=np.where(Y<=2.75,hu+3.1+torus(Y,1.2,1.5,.9),ab); Z=np.maximum(Z,ab)
    Z=np.where(np.abs(Y-29.9)<1.25,np.maximum(Z,sh*.45+(hu+1.35)*.55+torus(Y,29.9,1.25,1.15)),Z); Z=np.where(np.abs(Y-31.55)<.4,np.maximum(Z,sh+.35),Z)
    # ---- shaft ring at the knee: fillet, hollow, great roll, hollow, fillet
    def ring(y0,s=1.):
        nonlocal Z
        mm=lambda k:sh*(1-k)+(hu+1.4)*k
        for c,r,a,k in ((0,1.35,1.35,.62),(-2.15,.55,.75,.45),(2.15,.55,.75,.45)): Z=np.where(np.abs(Y-y0-c*s)<r*s,np.maximum(Z,mm(k)+.35+torus(Y,y0+c*s,r*s,a)),Z)
        Z=np.where(np.abs(Y-y0)<1.65*s,np.maximum(Z,mm(.45)+.1),Z)
    ring(62.)
    # ---- base: small roll, water-holding hollow, great roll, plinth
    mm=lambda k:sh*(1-k)+(hu+1.4)*k
    Z=np.where(np.abs(Y-88.9)<.45,np.maximum(Z,sh+.4),Z); Z=np.where(np.abs(Y-90.4)<1.05,mm(.5)+.5+torus(Y,90.4,1.05,1.05),Z)
    Z=np.where((Y>=91.45)&(Y<93.7),mm(.8)+.7-torus(Y,92.5,1.3,1.5),Z); Z=np.where((Y>=93.7)&(Y<94.2),mm(.9)+1.5,Z)
    Z=np.where((Y>=94.2)&(Y<98.6),hu+1.7+torus(Y,96.4,2.2,1.9),Z); Z=np.where((Y>=98.6)&(Y<99.3),hu+1.9,Z)
    ap=np.minimum(19.5-.0*X,1e9); f=np.max([ (np.cos(a)*(ap)-np.sin(a)*X)/np.cos(a)*1. for a in (0,)],0)
    fac=np.minimum(D+3.6,np.minimum((13.8-np.abs(X))*.75+D+1.6,D+4)); Z=np.where(Y>=99.3,np.maximum(fac,hu+1.)+np.where(Y<100.2,-.9*(1-(Y-99.3)/.9),0),Z); Z=np.where(Y>105.6,Z+.7,Z)
    # ---- broken edges: planes struck off with real angles
    r=np.random.default_rng(seed)
    for (cx,cy,R) in chips:
        i=np.argmin(np.abs(yy-cy)); j=np.argmin(np.abs(x-cx)); z0=float(Z[i,j]); an=np.arctan2(Y-cy,X-cx); ra=np.zeros_like(an); 
        for k in range(1,8): ra+=r.normal()*np.cos(k*an+r.uniform(0,6.28))/k**.75
        rr=np.hypot((X-cx)/R,(Y-cy)/(R*1.9))/(1+.16*ra); tx,ty=r.uniform(-.25,.25,2); pl=z0-R*.34+tx*(X-cx)+ty*(Y-cy)+R*.55*rr**2+.05*np.cos(rr*13)*R*.5
        Z=np.where(rr<1.6,np.minimum(Z,pl),Z)          # a spall: a shallow scoop with ripples, whose rim is wherever it leaves the surface
    c,h=cxhw(Y); U=np.cumsum(np.hypot(np.gradient(x)[None],np.gradient(Z,axis=1)*.0),1); V=np.cumsum(np.minimum(np.hypot(np.gradient(yy)[:,None],np.gradient(Z[:,550])[:,None]),.35),0)*np.ones_like(X)
    return dict(X=c+X*h/17.5-W/2,Y=Y-kk(Y)*(Z-D)-Hh/2,Z=Z,U=U-20.4,V=V)
def kk(y): return (EYE-y)/EYE*.30
def lobe(L,Wd,h,curl,bend=0.,n=90,m=81):
    """one fat clover lobe of a stiff leaf: along, across, towards you, vein coordinate"""
    q,s=np.meshgrid(np.linspace(0,1,n),np.linspace(-1,1,m),indexing='ij'); t=1-(1-q)**2.; s=np.sin(s*np.pi/2)
    w=Wd/2*(.24+.76*smoothstep(0,.62,t))*np.sqrt(np.clip(1-(np.clip(t-.60,0,1)/.40)**2,0,1))*(1-.30*np.exp(-((t-.47)/.075)**2)); b=s*w; a=L*(t-.17*np.exp(-(s/.26)**2)*t**5)
    prof=(1-np.abs(s)**3)*.75+.42*np.exp(-((np.abs(s)-.60)/.24)**2)-.95*np.exp(-(s/.15)**2)*(1-.75*t**5)-.20*np.exp(-((np.abs(s)-.36-.12*t)/.055)**2)*smoothstep(.2,.5,t)
    c=h*prof*(.45+.55*np.sin(np.pi*np.clip(t*.95,0,1))); c=c+L*curl*(.42*np.sin(np.pi*np.clip(t*.78,0,1))-.55*np.clip(t-.70,0,1)**1.6)
    a2=a*(1-.18*curl*t*t); b2=b+bend*L*(a/L)**2; return a2,b2,c,L*t+.75*np.abs(b)
def head(x,y,z,S,rot,out,mir=1):
    """trefoil head: two hooked side lobes, the middle lobe over them, a bud where they join"""
    P=[]; r0=np.radians(rot)
    for ang,L,Wd,h,cu,dz,bd in ((-72*1.,1.0,.86,.17,.75,0.,-.34),(72,.96,.86,.17,.75,.02,.34),(0,1.12,1.0,.20,1.15,.17,.10)):
        a,b,c,v=lobe(L*S,Wd*S,h*S,cu,bd); th=r0+np.radians(ang); ca,sa=np.cos(th),np.sin(th); P.append((x+a*sa+b*ca,y-a*ca+b*sa,z+c*out+dz*S,b,v))
    t,s=np.meshgrid(np.linspace(0,np.pi/2,26),np.linspace(0,2*np.pi,49),indexing='ij'); q=.085*S; P.append((x+q*np.sin(t)*np.cos(s),y+q*np.sin(t)*np.sin(s)*1.05,z+.24*S+q*np.cos(t)*1.2,q*s,q*t*2)); return P
def stalk(x0,y0,x1,y1,z0,z1,r0,r1,rot=0):
    t,s=np.meshgrid(np.linspace(0,1,140),np.linspace(-1,1,49),indexing='ij'); r=r0+(r1-r0)*t**1.5; k=np.tan(np.radians(rot))*(y0-y1); cx=x0+(x1-k*.55-x0)*(3*t*t-2*t**3)+k*.55*t**3; cz=z0+(z1-z0)*t**2.; cy=y0+(y1-y0)*t; a=s*np.pi/2
    return (cx+r*np.sin(a),cy+.35*r*np.sin(a)*np.tan(np.radians(rot))*t,cz+r*np.cos(a)*(1-.40*np.exp(-(s/.2)**2)),r*a,(y0-cy)*1.0+.45*np.abs(s)*r)
def capital(seed):
    r=np.random.default_rng(seed); j=lambda k=1.:r.uniform(-1,1)*k; P=[]; AY=lambda y:float(smoothstep(6.,34.,np.float32(y))); hz=lambda x,y=30.:float(hull(np.float64(np.clip(x,-19,19))))*AY(y)+(D-1.1)*(1-AY(y)); R0=24
    def side(x,y,z,S,ang): a,b,c,v=lobe(S,S*.42,S*.12,.6,.22*np.sign(ang)); th=np.radians(ang); ca,sa=np.cos(th),np.sin(th); P.append((x+a*sa+b*ca,y-a*ca+b*sa,z+c,b,v))
    U=(-26.25,-17.5,-8.75,0,8.75,17.5); L=(-30.6,-21.9,-13.1,-4.4,4.4,13.1,21.9)
    for x in U: side(x-1.2,27.5,hz(x,24)-.2,7.5,-20); side(x+.4,27.0,hz(x,24)-.2,6.5,34)
    for x in U: e=abs(x)>17; P.append(stalk(x-2.6,30,x-.3,13.6,hz(x)-.5,hz(x,14)+1.6,1.1,1.45,R0)); P[len(P):]=head(x,13.4+(0 if e else j(.35)),hz(x,13.4)+1.7,6.1,R0+(0 if e else j(6)),1.0)
    for x in L: e=abs(x)>20; P.append(stalk(x-1.9,30,x-.2,23.6,hz(x)-.2,hz(x,23.6)+2.2,1.0,1.35,R0)); P[len(P):]=head(x,23.5+(0 if e else j(.4)),hz(x,23.5)+2.3,5.5,R0-2+(0 if e else j(7)),1.05)
    out=[]
    for p in P:
        X,Y,Z,U,V=[np.asarray(q,float) for q in p]; c,h=cxhw(Y); out.append(dict(X=c+X*h/17.5-W/2,Y=Y-kk(Y)*(Z-D)-Hh/2,Z=Z,U=U*1.2,V=V*1.2))
    return out
def form(leg,side):
    RIGHT[0]=side+leg in ('fL','bR')
    ch={'fR':[(-9.6,43,1.1)],'fL':[(-10.4,70,1.3),(3.6,81.5,1.5)],'bR':[(10.4,52,1.2),(-3.9,46,1.6)],'bL':[(-3.8,62.6,1.5),(10.2,78,1.2)]}[side+leg]; sd=hash_(leg+side)
    li=(-.70,-.44,.56) if side=='f' else (.70,-.44,.56)
    return E.Form([pier(ch,sd)]+capital(sd+1),W,Hh,light=li,ambient=.12,ao=1.,cast=.85,bounce=.13,rim=.15,reach_cm=7,ao_cm=1.9)
def hash_(s): return sum(ord(c)*(i*31+7) for i,c in enumerate(s))

# ---------------------------------------------------------------- the cutting
PP=72; LP=5.2
CRACK={'fR':None,'fL':[(3.0,33.2),(2.2,36.5),(3.6,39.6),(2.6,43.4),(.9,46.5),(1.5,50.2),(-.4,54.6),(-1.4,58.0),(-1.0,61.6),(-2.6,65.4),(-2.2,69.8),(-4.2,73.2),(-5.4,77.6),(-7.6,80.4),(-8.4,84.8),(-9.9,87.6)],'bR':None,'bL':[(-9.2,99.8),(-8.2,95.2),(-9.6,91.0),(-8.2,86.6),(-8.9,82.4),(-7.4,79.0)]}
CRAMP={'fL':[(2.9,41.6,-22),(-.1,54.0,18),(-5.0,76.4,28)],'bL':[(-8.7,88.4,8)]}
def crackpath(k):
    p=np.array(CRACK[k],float); r=np.random.default_rng(5); 
    for a in (.16,.10,.06):
        m=(p[1:]+p[:-1])/2; d=np.diff(p,axis=0); n=np.stack([-d[:,1],d[:,0]],1); m=m+n*r.normal(0,a,(len(m),1)); q=np.empty((len(p)+len(m),2)); q[0::2]=p; q[1::2]=m; p=q
    return p
def world(p): c,h=cxhw(p[:,1]); return np.stack([c+p[:,0]*h/17.5,p[:,1]],1)
MARKS=[  # builders' marks, our own, cut with a chisel: unit boxes, y down
 [[(-1,-1),(1,-1),(-1,1),(1,1),(-1,-1)]],                                        # hourglass
 [[(-1,1),(0,-1),(1,1)],[(-.5,1),(0,0),(.5,1)]],  # two gables
 [[(0,-1.15),(0,1.15)],[(np.cos(t)*.75,np.sin(t)*.75) for t in np.linspace(0,2*np.pi,25)]],  # the meridian: a circle and its noon line
 [[(-1,-1),(-1,1),(1,1)],[(-1,-.15),(.15,1)]],                                   # set square
 [[(-1,1),(-1,-1),(0,.1),(1,-1),(1,1)]]]                                         # M
def marks_paths(cx=2.55):
    P=[]; y=67.4
    for i,m in enumerate(MARKS):
        s=.98; dx=(.1,-.12,.05,-.05,.08)[i]; a=np.radians((3,-4,2,-3,4)[i])
        for l in m: l=np.array(l,float)*s*np.array([1,1.12]); l=l@np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]]); P.append(l+[cx+dx,y])
        y+=3.25
    for l in ([(-1.45,-1),(-.35,1)],[(-.35,-1),(-1.45,1)],[(.35,-1),(.35,1)],[(1.15,-1),(1.15,1)]): P.append(np.array(l,float)*[1.0,1.15]+[cx+.1,y+.3])
    return P
def cut(leg,side,pp=PP,y0=0.,y1=109.,pad=4.5):
    """-> dark (ink on light cloth), light (ink on dark cloth), leaf (gilding), gold (crack + cramps): all masks"""
    key=side+leg; f=form(leg,side); a=max(0,y0-pad); b_=min(109,y1+pad); hs=b_-a
    for s in f.surfaces: s['Y']=s['Y']+Hh/2-a-hs/2
    f.surfaces=[s for s in f.surfaces if s['Y'].max()>-hs/2-1 and s['Y'].min()<hs/2+1]; f.h=hs; ids=len([1 for s in f.surfaces if s['X'].shape[0]>900]); b=f.render(pp); g=b.gray.copy(); n=int(round(W*pp)),int(round(hs*pp))
    yp=(np.arange(g.shape[0])[:,None]+.5)/pp+a; ys=yp+kk(yp)*(b.height-D); c,h=cxhw(ys); xs=((np.arange(g.shape[1])[None]+.5)/pp-c)*17.5/h; leaf=(b.id>=1).astype(np.float32); st_=1-leaf
    ink_=np.zeros_like(g)
    for x0,x1,yj in ((-5.6,5.6,45.5),(-5.6,5.6,75.8),(-11.6,-5.6,39.8),(-11.6,-5.6,54.2),(-11.6,-5.6,82),(5.6,11.6,50.5),(5.6,11.6,70.2),(-15.6,-11.6,48),(-15.6,-11.6,73.),(11.6,15.6,43.),(11.6,15.6,79.),(15.6,21,56.),(-21,-15.6,56.),(15.6,21,71.),(-21,-15.6,71.)):
        ink_=np.maximum(ink_,(np.clip((.028-np.abs(ys-yj))*pp+.5,0,1)*(xs>x0)*(xs<x1)*st_).astype(np.float32))
    for x0,yj0,yj1 in ((-7,98.8,112),(2.5,98.8,105.3),(10,105.3,112),(-2.2,105.3,112)): ink_=np.maximum(ink_,(np.clip((.028-np.abs(xs-x0))*pp+.5,0,1)*(ys>yj0)*(ys<yj1)*st_).astype(np.float32))
    # tooling: the mason's claw chisel, faint, so the big faces are not computer smooth
    r=noise(g.shape[1],g.shape[0],1.1*pp,3,4); g=np.clip(g+(r-r.mean())*.11*st_,0,1); g=np.clip((g-.04)*1.10,0,1)**.92
    if key=='bR':
        m=E.strokes([np.asarray(world(q)-[0,a],np.float64) for q in marks_paths()],n[0],n[1],pp,3.0); hh=np.minimum(blur(m,.07*pp),m)*.16*pp; gy,gx=np.gradient(blur(hh,.02*pp)); L=f.light; sd=.38+1.0*(-(gx*L[0]+gy*L[1])); g=np.where(m>.5,np.clip(sd,0,1),g); e=outline(m,.012*pp,.018*pp); ink_=np.maximum(ink_,e)
    gold=np.zeros_like(g)
    if CRACK[key] is not None:
        p=crackpath(key); q=world(p)-[0,a]; t=np.linspace(0,1,len(q)); wd=(1.5+1.5*np.sin(np.pi*t)+.7*np.sin(t*41)*np.sin(np.pi*t))*np.clip(np.minimum(t,1-t)*14,.25,1); pk=np.c_[q,wd]; br=[]; r=np.random.default_rng(8)
        for i in range(9,len(p)-6,max(6,len(p)//10)):
            z=p[i].copy(); an=np.arctan2(*(p[i+2]-p[i])[::-1])+r.choice([-1,1])*r.uniform(.5,1.); z_=[z.copy()]
            for k in range(r.integers(6,13)): an+=r.normal(0,.45); z=z+.32*np.array([np.cos(an),np.sin(an)]); z_.append(z.copy())
            z_=np.array(z_); br.append(np.c_[world(z_)-[0,a],np.linspace(.9,.28,len(z_))])
        C=E.strokes([pk]+br,n[0],n[1],pp); wide=grow(C,.05*pp); ink_=np.maximum(ink_,np.clip(wide-C,0,1)); gold=C
        for x,y,ang in CRAMP[key]:
            w0=world(np.array([[x,y]]))[0]-[0,a]; aa=np.radians(ang); R=np.array([[np.cos(aa),-np.sin(aa)],[np.sin(aa),np.cos(aa)]]); pts=np.array([(-1.9,-.78),(0,-.27),(1.9,-.78),(1.9,.78),(0,.27),(-1.9,.78)])@R.T+w0
            K=np.zeros_like(g); 
            if pts[:,1].min()>-3 and pts[:,1].max()<hs+3: cv2.fillPoly(K,[np.round(pts*pp*16).astype(np.int32)],1.,cv2.LINE_AA,4)
            ink_=np.maximum(ink_*(1-K),np.clip(grow(K,.055*pp)-K,0,1)); gold=np.maximum(gold*(1-K)*(1-0),K*1.0)
            li=np.clip(K-grow(K,-.13*pp),0,1)*(1-np.clip(K-grow(K,-.085*pp),0,1)); gold*=1-li*.0; ink_=np.maximum(ink_,li)
    out=[]; sil=np.maximum(E.silhouette(b,(.32,.85)),0); an=lambda q:(np.radians(q))
    for inv in (0,1):
        Dk=E._prep(g,b.mask,bool(inv),1.18 if inv else 1.0,.012*pp); cr=(.60,.86) if inv else (.52,.78)
        ph=[(lambda q:(lambda:b.u*np.float32(-np.sin(np.radians(q))*LP)+b.v*np.float32(np.cos(np.radians(q))*LP)))(q) for q in (0,52,-52)]
        o=E._phase_engrave(ph,Dk,pp,LP,.26,.86,cr,False,'taper',1.1,None,b.mask)*b.mask; k=np.maximum(sil,ink_); o=np.maximum(o,k) if not inv else o*(1-np.clip(k*1.1,0,1)); out.append(np.maximum(o*(1-gold),ink_*gold if not inv else 0*o))
    i0=int(round((y0-a)*pp)); i1=i0+int(round((y1-y0)*pp)); return [q[i0:i1] for q in out+[leaf,gold]]
def master(leg,side):
    import hashlib; k=hashlib.md5(open(__file__).read().encode()).hexdigest()[:8]; f=f'{HERE}/cache/m_{side}{leg}.png'; kf=f+'.key'
    if not os.path.exists(f):
        ys=[0,16,32,48,64,80,95,109]; R=[np.dstack(cut(leg,side,PP,a,b)) for a,b in zip(ys[:-1],ys[1:])]; cv2.imwrite(f,(np.vstack(R)*255+.5).astype(np.uint8)); open(kf,'w').write(k)
    return cv2.imread(f,-1)
def patch(k,y0,y1):
    f=f'{HERE}/cache/m_{k}.png'; m=cv2.imread(f,-1); q=np.dstack(cut(k[1],k[0],PP,y0,y1)); a=int(round(y0*PP)); m[a:a+q.shape[0]]=(q[:len(m)-a]*255+.5).astype(np.uint8); cv2.imwrite(f,m)
if __name__=='__main__' and sys.argv[1]=='patch':
    for k,a,b in (('fR',74,92),('fR',92,109),('fL',92,109),('bR',92,109),('bL',92,109)): patch(k,a,b); print('patched',k,flush=True)
elif __name__=='__main__':
    for a in sys.argv[1:]: master(a[1],a[0]); print(a,flush=True)
