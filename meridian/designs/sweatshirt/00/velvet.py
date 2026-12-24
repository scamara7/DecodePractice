"""blacklight poster: fluorescent inks under raised black flock. sheet 42 x 50 cm"""
import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); HERE=os.path.dirname(os.path.abspath(__file__))
from atelier import *; from atelier import lettering as L; import importlib, importlib.util, hashlib; K=importlib.import_module('atelier.ink')
import shapely, shapely.geometry as sg, shapely.affinity as sa
from numba import njit, prange
def _m(n):
    k='ss00_'+n
    if k not in sys.modules: sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m)
    return sys.modules[k]
W,H=42.,50.; U,OX,OY=8.7,18.2,33.4      # cm per unit, and where the cat's origin sits
MOON=(24.6,14.6,13.2)
def buffers(q):
    cat=_m('cat'); f=f'{HERE}/cache/cat_{q}.npz'; key=hashlib.md5((open(f'{HERE}/cat.py').read()+repr((W,H,U,OX,OY))).encode()).hexdigest()[:12]
    if os.path.exists(f):
        z=np.load(f)
        if str(z['h'])==key: return z['N'],z['Z'],z['I'],z['AO']
    N,Z,I,P,AO,k=cat.render(int(W*q),int(H*q),U*q,OX*q,OY*q); np.savez(f,h=key,N=N,Z=Z,I=I,AO=AO); return N,Z,I,AO
@njit(parallel=True,fastmath=True)
def lic(n,vx,vy,L_):
    H,W=n.shape; o=np.zeros_like(n)
    for y in prange(H):
        for x in range(W):
            s=n[y,x]; c=1.
            for d in (-1.,1.):
                a,b=x+.5,y+.5
                for _ in range(L_):
                    i,j=int(b),int(a)
                    if i<0 or j<0 or i>=H or j>=W: break
                    a+=vx[i,j]*d; b+=vy[i,j]*d; i,j=int(b),int(a)
                    if i<0 or j<0 or i>=H or j>=W: break
                    s+=n[i,j]; c+=1
            o[y,x]=s/c
    return o
def catplates(q):
    """light on the animal at q px/cm: three tones cut with a fur edge"""
    cat=_m('cat'); N,Z,I,AO=buffers(q); m=(I>=0).astype(np.float32); M=cat.model(); pr=lambda p:cat.project(p,U,OX,OY); G=np.array([x[-1] for x in M]); ax=[]
    nose=pr(cat.h2w((0,-.02,.7)))
    for x in M:
        if x[0]=='c': a,b=pr(x[1]),pr(x[2])
        else: a=pr(x[1]); d=x[3][:,2] if x[3] is not None else np.array([0,-.3,1.]); b=pr(x[1]+d*.4)
        v=b-a; ax.append(v/max(np.hypot(*v),1e-6))
    ax=np.array(ax); h,w=I.shape; yy,xx=np.mgrid[0:h,0:w]; X,Y=(xx+.5)/q,(yy+.5)/q; V=ax[np.maximum(I,0)]; hd=(G[np.maximum(I,0)]==6)&(I>=0); r=np.stack([X-nose[0],Y-nose[1]-.0],-1); r/=np.maximum(np.linalg.norm(r,axis=-1,keepdims=True),.2); V=np.where(hd[...,None],r,V)
    c2,s2=(V[...,0]**2-V[...,1]**2)*m,(2*V[...,0]*V[...,1])*m; g=lambda a:cv2.GaussianBlur(a.astype(np.float32),(0,0),.45*q); an=.5*np.arctan2(g(s2),g(c2)); vx,vy=np.cos(an).astype(np.float32),np.sin(an).astype(np.float32)
    n=np.random.default_rng(3).normal(0,1,(h,w)).astype(np.float32); n=cv2.GaussianBlur(n,(0,0),.034*q); n/=n.std(); fu=lic(n,vx,vy,int(.62*q)); fu/=fu.std()
    lk=lambda v:np.array(v,float)/np.linalg.norm(v); moon=np.clip(N@lk((.25,.85,-.25)),0,1); key=np.clip(N@lk((-.62,.55,.55)),0,1); cool=np.clip(N@lk((.80,-.18,.45)),0,1)
    sg_=lambda a,s:cv2.GaussianBlur(a.astype(np.float32),(0,0),s*q)/np.maximum(cv2.GaussianBlur(m,(0,0),s*q),1e-3)
    a1=np.maximum(key**1.25*1.05,moon**1.6*.95)*(.35+.65*AO); fr=np.clip(N@lk((-.18,.42,.88)),0,1)**2.7*(.62+.38*AO); a1=np.where(hd,np.maximum(a1*.92,fr*1.02),a1); a1=np.where(m>0,a1,0); a1=sg_(a1,.05); a2=sg_(np.where(m>0,cool**1.7*(.3+.7*AO),0),.05)
    # contours: where one mass passes in front of another
    zz=np.where(I>=0,Z,Z.max()*0+14); dz=np.zeros_like(zz)
    for dx,dy in ((1,0),(0,1),(1,1),(1,-1)): M_=np.float32([[1,0,dx],[0,1,dy]]); zs=cv2.warpAffine(zz,M_,(w,h),borderMode=cv2.BORDER_REPLICATE); dz=np.maximum(dz,np.abs(zs-zz)/np.hypot(dx,dy))
    e=((dz*q*U/ (q*U)>.055)).astype(np.float32); return dict(m=m,a1=a1.astype(np.float32),a2=a2.astype(np.float32),fur=fu.astype(np.float32),edge=e,hd=hd.astype(np.float32))
# ---- flowers, leaves, rock
def petal(cx,cy,a,l,w,bend=0,tip=.12):
    t=np.linspace(0,1,40); wd=w*np.sin(np.pi*np.clip(t,0,1)**.78)**.85*(1-tip*t); ang=np.radians(a)+np.radians(bend)*t; dx,dy=np.cumsum(np.cos(ang))*l/40,np.cumsum(np.sin(ang))*l/40; nx,ny=-np.sin(ang),np.cos(ang); q=np.r_[np.c_[cx+dx+nx*wd,cy+dy+ny*wd],np.c_[cx+dx-nx*wd,cy+dy-ny*wd][::-1]]; return sg.Polygon(q).buffer(0),np.c_[cx+dx,cy+dy]
def flower(cx,cy,r,rot=0,sq=.8,seed=1,n=11):
    """night-blooming cereus, three-quarter view: long pointed outer petals behind, cupped inner ones in front"""
    g=np.random.default_rng(seed); O=[]; I_=[]; S=[]
    def T(p): x,y=(p-[cx,cy]).T; y=y*sq; c,s=np.cos(np.radians(rot)),np.sin(np.radians(rot)); return np.c_[cx+x*c-y*s,cy+x*s+y*c]
    f=lambda P:(sg.Polygon(T(np.array(P[0].exterior.coords))).buffer(0),T(P[1]))
    for i in range(n+3): a=360/(n+3)*i+g.uniform(-6,6); O.append(f(petal(cx,cy,a,r*g.uniform(.93,1.10),r*.135,g.uniform(-20,20),.22)))
    for i in range(n+1): a=360/(n+1)*(i+.5)+g.uniform(-5,5); I_.append(f(petal(cx,cy,a,r*g.uniform(.72,.80),r*.175,g.uniform(-12,12),.05)))
    for i in range(n-3): a=360/(n-3)*(i+.2)+g.uniform(-6,6); I_.append(f(petal(cx,cy,a,r*g.uniform(.44,.52),r*.15,g.uniform(-12,12),.0)))
    for i in range(30): a=g.uniform(0,2*np.pi); l=r*g.uniform(.16,.36); S.append(T(np.array([[cx+np.cos(a)*r*.05,cy+np.sin(a)*r*.05],[cx+np.cos(a)*l*.6,cy+np.sin(a)*l*.6-.1],[cx+np.cos(a)*l,cy+np.sin(a)*l]])))
    return O,I_,S,sg.Point(cx,cy).buffer(r*.13)
ROCK=[ # ridge falling from the right. each: outline, which plane it is (0 lit top, 1 face, 2 dark face)
 ([(28.6,27.2),(34.6,25.7),(40.6,26.6),(41.4,28.8),(33.8,29.7),(29.4,29.2)],0),([(29.4,29.2),(33.8,29.7),(32.6,35.4),(28.3,34.2)],1),([(33.8,29.7),(41.4,28.8),(40.9,37.8),(36.2,39.5),(32.6,35.4)],2),
 ([(20.3,40.3),(23.0,38.6),(28.3,38.3),(31.6,39.6),(29.6,42.0),(23.4,42.4)],0),([(28.3,34.2),(32.6,35.4),(36.2,39.5),(31.6,39.6),(28.3,38.3)],1),([(23.4,42.4),(29.6,42.0),(29.0,48.7),(24.4,49.2)],1),([(20.3,40.3),(23.4,42.4),(24.4,49.2),(20.0,48.9),(18.4,44.8)],2),
 ([(4.6,45.3),(7.6,43.4),(13.8,43.0),(18.4,44.8),(15.8,46.9),(8.4,47.3)],0),([(8.4,47.3),(15.8,46.9),(18.4,44.8),(20.0,48.9),(14.6,49.7),(9.2,49.4)],1),([(4.6,45.3),(8.4,47.3),(9.2,49.4),(5.2,48.4)],2)]
def scene():
    s={}; g=np.random.default_rng(5); jag=[]
    for P,k in ROCK:
        P=np.array(P); e=[]; 
        for a,b in zip(P,np.roll(P,-1,0)): n=max(2,int(np.hypot(*(b-a))/.9)); t=np.linspace(0,1,n,endpoint=False)[:,None]; q=a*(1-t)+b*t; h=int(abs(a[0]*31+a[1]*17+b[0]*31+b[1]*17)*10)%9973; r=np.random.default_rng(h).normal(0,.13,(n,2)); r[0]=0; r=r if tuple(a)<tuple(b) else np.r_[r[:1],r[1:][::-1]]; e.append(q+r)
        jag.append((sg.Polygon(np.concatenate(e)).buffer(0),k))
    s['rock']=jag; s['fl']=[flower(33.4,42.2,8.0,-14,.86,3),flower(6.7,33.4,5.7,24,.84,8,10)]
    lv=[]
    for x,y,a,l,w,b in ((28,44.5,165,9.5,1.7,22),(29,47.3,188,8.5,1.25,-18),(38.6,37.5,-72,7.0,1.45,-26),(8.4,37.5,66,8.4,1.45,-10),(5.4,37,100,6.8,1.25,22),(6.0,29.5,-108,7.4,1.3,-6),(9.6,30,-52,5.4,1.1,26)): lv.append(petal(x,y,a,l,w,b,.3))
    s['leaf']=lv; return s
def render(c,pp):
    q0=24; cp=catplates(q0); S=scene(); cat=_m('cat'); h,w=int(H*pp),int(W*pp); X,Y=grid(w,h,pp,False); bx=(0,0,W,H)
    m=lambda g:np.pad(r:=L.raster(L.shape(g),pp,bx)[:h,:w],((0,h-r.shape[0]),(0,w-r.shape[1]))) if not g.is_empty else np.zeros((h,w),np.float32)
    up=lambda a:cv2.resize(a,(w,h),interpolation=cv2.INTER_CUBIC); cut=lambda f,t,wd=.05:np.clip((f-t)/wd*.5+.5,0,1)      # hard edge from an upsampled field
    aa=lambda f,t:np.clip((f-t)/np.maximum(np.hypot(cv2.Sobel(f,cv2.CV_32F,1,0,scale=.125),cv2.Sobel(f,cv2.CV_32F,0,1,scale=.125)),1e-4)+.5,0,1)
    rgb=np.zeros((h,w,3),np.float32); ink_=np.zeros((h,w),np.float32); F=lambda x:hex2rgb(x)**2.2
    def lay(mask,col): nonlocal rgb,ink_; a=mask[...,None]; rgb=rgb*(1-a)+col*a; ink_=np.maximum(ink_,mask)
    def fl(mask): nonlocal ink_,rgb; ink_=ink_*(1-mask); rgb=rgb*(1-mask[...,None])
    def win(g,p=.4):
        x0,y0,x1,y1=g.bounds; a,b,c_,d=max(int((x0-p)*pp),0),max(int((y0-p)*pp),0),min(int((x1+p)*pp)+1,w),min(int((y1+p)*pp)+1,h); return (slice(b,d),slice(a,c_)),(a/pp,b/pp,a/pp+(c_-a+.5)/pp,b/pp+(d-b+.5)/pp)
    def mw(g,S_,B): r=L.raster(L.shape(g),pp,B); hh,ww=S_[0].stop-S_[0].start,S_[1].stop-S_[1].start; r=r[:hh,:ww]; return np.pad(r,((0,hh-r.shape[0]),(0,ww-r.shape[1])))
    def flw(k,S_): ink_[S_]*=(1-k); rgb[S_]*=(1-k[...,None])
    def layw(k,col,S_): q=k[...,None]; rgb[S_]=rgb[S_]*(1-q)+col*q; ink_[S_]=np.maximum(ink_[S_],k)
    ln=.17
    # moon: a dial nobody signed
    mx,my,mr=MOON; R=np.hypot(X-mx,Y-my); an=np.degrees(np.arctan2(X-mx,my-Y))%360; disc=sg.Point(mx,my).buffer(mr,128); sun=.5+.5*np.cos(np.radians(an*2-70)); t=np.clip((Y-my+mr)/(2*mr)*1.05+.10*(sun-.5)*(R/mr),0,1); mc=ramp(t,c['moon'])**2.2; moon=np.clip((mr-R)*pp+.5,0,1); lay(moon,mc)
    ring=lambda r,wd:np.clip((wd/2-np.abs(R-r))*pp+.5,0,1); fl(ring(mr-1.15,.10)); mi=np.abs((an+3)%6-3)*np.pi/180*R; fl(np.clip((.045-mi)*pp+.5,0,1)*np.clip((R-(mr-1.15))*pp+.5,0,1)*moon)
    for i in range(12): a=30*i; w_,l_=(.46,2.9) if i%3==0 else (.30,2.1); g=sa.rotate(sg.Polygon([(mx-w_,my-mr+1.75),(mx+w_,my-mr+1.75),(mx+w_*.72,my-mr+1.75+l_),(mx,my-mr+1.75+l_+w_),(mx-w_*.72,my-mr+1.75+l_)]),a,origin=(mx,my)); fl(m(g)); gi=g.buffer(-.13); lay(m(gi),F(c['index']))
    sil=[disc]
    # leaves
    for g,sp in S['leaf']:
        fl(m(g.buffer(.24))); a=m(g); t=np.clip((Y-g.bounds[1])/(g.bounds[3]-g.bounds[1]),0,1); lay(a,ramp(t,c['leaf'])**2.2); rib=sg.LineString(sp).buffer(.09); v=[]; n=len(sp)
        for i in range(6,n-5,4):
            d=sp[i+1]-sp[i]; d/=np.hypot(*d); nn=np.array([-d[1],d[0]]); 
            for s_ in (-1,1): v.append(sg.LineString([sp[i],sp[i]+d*.7+nn*s_*.7,sp[i]+d*1.2+nn*s_*1.6]).buffer(.05))
        fl(m(shapely.union_all([rib]+v).intersection(g))); sil.append(g)
    # rock
    al=shapely.union_all([g for g,_ in S['rock']]); fl(m(al.buffer(.22))); sil.append(al); sn=K.fbm(W,H,pp,(3.2,.5),4,angle=-24); s2=K.fbm(W,H,pp,(2.8,.4),9,angle=64); fs=K.fbm(W,H,pp,.35,12)
    for g,k in S['rock']:
        a=m(g.buffer(-.10)); b=g.bounds; t=np.clip((Y-b[1])/(b[3]-b[1]),0,1); f=(s2 if k else sn)*.8+fs*.25; lay(a*aa(f,[.36,.47,.60][k]),ramp(np.clip(t*.9+.1*fs,0,1),c['rock'][k])**2.2)
    # the cat goes over everything but the front flowers
    cm=up(cp['m']); cmm=aa(blur(cm,.03*pp),.5); fl(np.clip(aa(cv2.GaussianBlur(cm,(0,0),.11*pp),.10),0,1)); fur=up(cp['fur']); a1,a2=up(cp['a1']),up(cp['a2']); ed=up(cv2.GaussianBlur(cv2.dilate(cp['edge'],np.ones((3,3),np.uint8)),(0,0),.7)); inn=aa(blur(cm,.10*pp),.80)
    fa=.055; f1=a1+fur*fa; f2=a2+fur*fa*.9; cb=c['cat']; gy=np.clip((Y-8)/38,0,1); tone_=lambda st:ramp(gy,st)**2.2; lim=inn*(1-np.clip(ed*2.2,0,1))
    hd=up(cp['hd']); f2=f2-.10*hd; ch=cat.project(cat.h2w((0,-.315,.62)),U,OX,OY); f1=f1+.42*np.exp(-((X-ch[0])/1.15)**2-((Y-ch[1])/.62)**2); f1=f1.astype(np.float32); lay(aa(f2,.62)*lim,tone_(cb[3])*.42); lay(aa(f2,.76)*lim,tone_(cb[3])); lay(aa(f1,.56)*lim,tone_(cb[0])); lay(aa(f1,.72)*lim,tone_(cb[1])); lay(aa(f1,.88)*lim,tone_(cb[2]))
    # the face, by hand
    pj=lambda *p:cat.project(cat.h2w(p),U,OX,OY); line=lambda pts,wd:sg.LineString([pj(*p) for p in pts]).buffer(wd,cap_style='round'); poly=lambda pts:sg.Polygon([pj(*p) for p in pts])
    def sm(pts,n=60):
        P=np.array([pj(*p) for p in pts]); P=np.r_[P,P[:1]]; from scipy.interpolate import CubicSpline; return CubicSpline(np.arange(len(P)),P,bc_type='periodic')(np.linspace(0,len(P)-1,n))
    nose=sg.Polygon(sm([(-.095,.035,.74),(0,.05,.76),(.095,.035,.74),(.07,-.03,.76),(0,-.075,.77),(-.07,-.03,.76)])); nost=shapely.union_all([sa.rotate(sa.scale(sg.Point(*pj(s*.055,-.012,.77)).buffer(.13),1.5,.75),-s*24) for s in (-1,1)]); nl=(m(nose.buffer(.16)),m(nose.buffer(-.02)),m(nost))
    mouth=shapely.union_all([line([(0,-.07,.77),(0,-.17,.75)],.07)]+[line([(0,-.17,.75),(s*.07,-.235,.71),(s*.15,-.255,.64),(s*.215,-.225,.54)],.09) for s in (-1,1)]); fl(m(mouth))
    sp=[sg.Point(*pj(s*(.07+.045*j),-.115-.035*i-.006*j,.735-.028*j)).buffer(.055) for s in (-1,1) for i in range(3) for j in range(3)]; fl(m(shapely.union_all(sp)))
    eyes=[]; halo=np.zeros((h,w),np.float32)
    for s in (-1,1):
        z=.415; inr=(s*.095,.035,z+.03); out=(s*.285,.125,z-.09); up_=[(s*.15,.095,z+.02),(s*.215,.135,z-.02)]; dn=[(s*.225,.070,z-.03),(s*.155,.035,z+.01)]; P=np.array([pj(*p) for p in [inr]+up_+[out]+dn]); from scipy.interpolate import CubicSpline
        U1=CubicSpline([0,1,2,3],P[:4])(np.linspace(0,3,30)); D1=CubicSpline([0,1,2,3],np.r_[P[3:],P[:1]])(np.linspace(0,3,30)); e=sg.Polygon(np.r_[U1,D1[1:-1]]).buffer(0); sock=e.buffer(.30).union(line([inr,(s*.082,-.01,z+.12),(s*.105,-.06,z+.17)],.13)); fl(m(sock)); ct=np.array(pj(s*.185,.082,z)); eyes.append((e,ct)); halo=np.maximum(halo,np.exp(-(np.hypot(X-ct[0],(Y-ct[1])*1.25)/1.5)**2))
    for e,ct in eyes:
        d=np.hypot(X-ct[0],Y-ct[1]); a=m(e); lay(a,ramp(np.clip(d/.95,0,1),c['eye'])**2.2); fl(np.clip((.24-d)*pp+.5,0,1)*a); fl(np.clip((.05-np.abs(d-.80))*pp+.5,0,1)*a); lay(m(sg.Point(ct[0]-.24,ct[1]-.24).buffer(.10))*a,F('#ffffff'))
    fl(nl[0]); lay(nl[1],F(c['nose'])); fl(nl[2])
    for e,_ in eyes: halo*=1-m(e.buffer(.06))
    r=np.random.default_rng(7); wh=[]
    for s in (-1,1):
        for i in range(6):
            a=np.array(pj(s*(.10+.04*(i%3)),-.115-.026*(i//2),.71)); L_=r.uniform(5.2,7.4); th=np.radians(-14+11*i+r.uniform(-3,3)); d=np.array([s*np.cos(th),np.sin(th)]); t=np.linspace(0,1,24)[:,None]; p=a+d*L_*t+np.array([0,1.5])*t**2; w_=(.062*(1-t[:,0])**.6+.018)*np.clip(t[:,0]/.10+.25,0,1); n_=np.array([-d[1],d[0]]); wh.append(sg.Polygon(np.r_[p+n_*w_[:,None],(p-n_*w_[:,None])[::-1]]).buffer(0))
    wh=shapely.union_all(wh); fl(m(wh.buffer(.05))*.0); lay(m(wh),F(c['whisker']))
    # flowers last, in front
    for O,I_,St,core in S['fl']:
        allp=shapely.union_all([g for g,_ in O+I_]); fl(m(allp.buffer(.26))); sil.append(allp); cx,cy=core.centroid.coords[0]; rr=np.sqrt(allp.area/np.pi)
        for P,cc,wd in ((O,c['outer'],.12),(I_,c['inner'],.13)):
            for g,spn in P:
                g0=sg.box(*g.bounds).buffer(1).bounds; S_,B=win(g); flw(mw(g.buffer(wd),S_,B),S_); a=mw(g.buffer(-.02),S_,B); d=np.hypot(X[S_]-cx,Y[S_]-cy)/(rr*1.45); layw(a,ramp(np.clip(d,0,1),cc)**2.2,S_); n=len(spn); flw(mw(shapely.union_all([sg.LineString(spn[4:int(n*.86)]).buffer(.055)]+[sg.LineString(spn[8:int(n*.6)]+o).buffer(.032) for o in ((spn[20]-spn[19])[::-1]*[-1,1]/np.hypot(*(spn[20]-spn[19]))*k for k in (-.36,.36))]).intersection(g),S_,B),S_)
        fl(m(core.buffer(.14))); 
        fl(m(shapely.union_all([sg.LineString(q).buffer(.12) for q in St])))
        lay(m(shapely.union_all([sg.LineString(q).buffer(.05) for q in St]+[sg.Point(*q[-1]).buffer(.15) for q in St])),F(c['stamen'])); lay(m(core),F(c['stamen']))
    catg=(cv2.GaussianBlur(cm,(0,0),.3*pp)>.05).astype(np.float32); sm_=m(shapely.union_all([g.buffer(.42) for g in sil])); flock=np.maximum(sm_,np.maximum(aa(cv2.GaussianBlur(cm,(0,0),.22*pp),.06),m(wh.buffer(.0)))); 
    # stars: flat dots on bare cloth, each with its own velvet washer
    r=np.random.default_rng(21); st=[]; tries=0; base=shapely.union_all([g.buffer(1.0) for g in sil]); cg=sg.Polygon([(2,20),(22,14),(38,20),(38,30),(14,46),(4,44)])
    while len(st)<26 and tries<4000:
        tries+=1; p=(r.uniform(1,41),r.uniform(1,31)); s_=r.choice([.11,.16,.26],p=[.5,.33,.17]); P=sg.Point(*p)
        if base.distance(P)<.5 or cg.buffer(.5).contains(P) or any(P.distance(o[0])<2.0 for o in st): continue
        st.append((P,s_))
    sw=m(shapely.union_all([p.buffer(s_+.12) for p,s_ in st])); flock=np.maximum(flock,sw); sm2=m(shapely.union_all([p.buffer(s_) for p,s_ in st])); lay(sm2,F(c['star']))
    ink_=(ink_*np.clip(flock,0,1)).astype(np.float32); flock=flock.astype(np.float32)
    # ---- printing: inks lie flat, flock stands up
    fk=np.clip(flock-ink_,0,1); hgt=blur(fk,.035*pp).astype(np.float32); gx,gy_=cv2.Sobel(hgt,cv2.CV_32F,1,0),cv2.Sobel(hgt,cv2.CV_32F,0,1); lit=(gx*.6+gy_*.8)*min(1.,pp/40)*.5
    pile=K.fbm(W,H,pp,.045,31); lay_=K.fbm(W,H,pp,(5.,1.6),33,angle=35); v=np.clip(.16+.75*(pile-.5)*min(1,pp/36)+.55*np.maximum(lay_-.52,0)*1.4+np.clip(lit,0,1)*.9,0,1); fc=ramp(v,c['flock'])**2.2
    fc=fc+(np.clip(halo*1.0,0,1)**1.4*.50)[...,None]*F(c['eye'][2])*(.6+.8*pile)[...,None]
    sh=np.clip(blur(np.roll(fk,(int(.05*pp),int(.035*pp)),(0,1)),.05*pp),0,1); gr=K.fbm(W,H,pp,.05,41); col=rgb*(1-.42*sh*ink_)[...,None]*(1+.10*(gr-.5))[...,None]
    a=np.clip(flock,0,1); k=(ink_/np.maximum(a,1e-3)).clip(0,1)[...,None]; out=col*k+fc*(1-k); return np.dstack([np.clip(out,0,1)**(1/2.2),a]).astype(np.float32)

def eyes(c,pp):
    """the back: the same animal, much closer, with everything but the eyes left out. 26 x 9 cm"""
    w,h=int(26*pp),int(9*pp); X,Y=grid(w,h,pp,False); a=np.zeros((h,w),np.float32); rgb=np.zeros((h,w,3),np.float32); F=lambda x:hex2rgb(x)**2.2; m=lambda g:np.pad(r:=L.raster(L.shape(g),pp,(0,0,26,9))[:h,:w],((0,h-r.shape[0]),(0,w-r.shape[1]))); from scipy.interpolate import CubicSpline
    pile=K.fbm(26,9,pp,.045,31); fc=ramp(np.clip(.2+.75*(pile-.5)*min(1,pp/36),0,1),c['flock'])**2.2
    for s_ in (-1,1):
        q=lambda x,y:(13+s_*x,4.6+y); U1=CubicSpline(range(5),[q(2.55,1.05),q(3.7,-.55),q(5.4,-1.55),q(7.2,-1.55),q(8.6,-.85)])(np.linspace(0,4,50)); D1=CubicSpline(range(5),[q(8.6,-.85),q(7.7,.35),q(6.2,1.05),q(4.4,1.05),q(2.55,1.05)])(np.linspace(0,4,50)); e=sg.Polygon(np.r_[U1,D1[1:-1]]).buffer(0); ct=q(5.75,-.35)
        tear=sg.Polygon(CubicSpline(range(5),[q(3.0,.4),q(2.2,.9),q(1.35,2.75),q(2.5,2.2),q(3.6,1.2)])(np.linspace(0,4,40))).buffer(.12); lid=e.buffer(.50).union(tear).union(sg.Polygon(CubicSpline(range(4),[q(7.8,-1.6),q(9.9,-1.9),q(9.2,-.7),q(8.0,-.2)])(np.linspace(0,3,30))).buffer(.1))
        k=m(lid); rgb=rgb*(1-k[...,None])+(fc*(.8+0*pile)[...,None])*k[...,None]; a=np.maximum(a,k); d=np.hypot(X-ct[0],Y-ct[1]); an=np.arctan2(Y-ct[1],X-ct[0]); ry=np.sin(an*46+3*np.sin(an*7))*.5+.5; t=np.clip(d/3.0+.10*(ry-.5)*(d>.7)*(d<1.75),0,1); col=ramp(t,c['eye'])**2.2; b=m(e); col=col*(1-.45*np.clip(blur(m(sg.Polygon(np.r_[U1,[U1[-1]-[0,2.5],U1[0]-[0,2.5]]]).buffer(0)),.22*pp),0,1))[...,None]
        pu=np.clip((.62-d)*pp+.5,0,1); li=np.clip((.055-np.abs(d-1.78-.05*ry))*pp+.5,0,1); col=col*(1-np.maximum(pu,li))[...,None]+fc*np.maximum(pu,li)[...,None]; gl=np.maximum(m(sa.rotate(sg.Point(ct[0]-.62,ct[1]-.62).buffer(.27),0)),m(sg.Point(ct[0]+.55,ct[1]+.6).buffer(.11))); col=col*(1-gl[...,None])+gl[...,None]
        rgb=rgb*(1-b[...,None])+col*b[...,None]
    return np.dstack([np.clip(rgb,0,1)**(1/2.2),a]).astype(np.float32)
