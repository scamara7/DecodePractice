"""A DOZEN: a small watercolour box. Every object is white gouache with transparent washes multiplied over it; light from top left."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
Q=48.                                                         # px per cm of the paintings
RG=np.random.default_rng
def sh(m,dx,dy): return cv2.warpAffine(m,np.float32([[1,0,dx*Q],[0,1,dy*Q]]),(m.shape[1],m.shape[0]))
class Sheet:
    """w x h cm. rgb starts as white gouache, a is where there is paint"""
    def __init__(s,w,h,seed=1):
        s.w,s.h=w,h; s.W,s.H=int(round(w*Q)),int(round(h*Q)); s.rgb=np.ones((s.H,s.W,3),np.float32); s.a=np.zeros((s.H,s.W),np.float32); y,x=np.mgrid[0:s.H,0:s.W].astype(np.float32); s.x=(x+.5)/Q; s.y=(y+.5)/Q
        s.pool=noise(s.W,s.H,1.7*Q,seed+1,3)-.5; s.run=noise(s.W,s.H,.55*Q,seed+2,3)-.5; g=RG(seed).random((s.H,s.W),dtype=np.float32); g=cv2.GaussianBlur(g,(0,0),1.1); s.gr=(g-g.mean())/g.std(); s.wob=[noise(s.W,s.H,.32*Q,seed+3,3)-.5,noise(s.W,s.H,.32*Q,seed+4,3)-.5]
    def wash(s,m,col,d=1.,edge=.9,pool=.9,gran=.10,es=.05):
        """a wet wash: pigment runs to the edge, pools, and settles in the grain"""
        m=np.clip(m,0,1); e=np.clip(m-blur(m,es*Q),0,1)*2.; D=np.clip(m*d*(1+pool*s.pool*1.3+pool*.6*s.run+gran*s.gr)+m*e*d*edge,0,4); s.rgb*=np.exp(np.log(np.clip(hex2rgb(col),.02,1))[None,None]*D[...,None]); return s
    def cover(s,m,col='#ffffff',o=1.):
        """opaque gouache"""
        m=np.clip(m*o,0,1)[...,None]; s.rgb=s.rgb*(1-m)+hex2rgb(col)*m; s.a=np.maximum(s.a,m[...,0]); return s
    def brush(s,m,col='#ffffff',o=.95):
        """dry gouache: skips on the tooth of the paper"""
        k=np.clip(m*1.25-.18*np.clip(s.gr*.5+.4,0,1)*(1-blur(m,.03*Q))*2,0,1); return s.cover(k,col,o)
    def img(s): return np.dstack([np.clip(s.rgb,0,1),np.clip(s.a,0,1)]).astype(np.float32)
    def put(s,im,cx,cy,shadow=None,sd=(.28,.36),sb=.16,so=.8):
        h,w=im.shape[:2]; x,y=int(round(cx*Q-w/2)),int(round(cy*Q-h/2))
        if shadow:
            m=np.zeros((s.H,s.W),np.float32); x0,y0=max(x,0),max(y,0); x1,y1=min(x+w,s.W),min(y+h,s.H); m[y0:y1,x0:x1]=im[y0-y:y1-y,x0-x:x1-x,3]; m=sh(blur(m,sb*Q),*sd)*s.a; s.wash(m,shadow,so,.3,.5)
        c=np.dstack([s.rgb,s.a]); over(c,im,x,y); s.rgb,s.a=c[...,:3].copy(),c[...,3].copy(); return s
def soft(t,lo,hi): return smoothstep(lo,hi,t)
def harm(r,ks,amp): 
    ph=r.uniform(0,6.28,len(ks)); a=r.normal(0,1,len(ks))*amp; return lambda th:sum(A*np.cos(k*th+p) for A,k,p in zip(a,ks,ph))
def svgm(s,d,sw=None,tr=''):
    """mask from path data in cm on this sheet"""
    st=f'fill="none" stroke="#fff" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"' if sw else 'fill="#fff"'
    return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {s.w} {s.h}"><g transform="{tr}"><path d="{d}" {st}/></g></svg>',s.W,s.H)[...,3]
# ---------- an oyster
def oyster(L,rot,seed,P,state='full'):
    """L cm from hinge to lip, rot degrees clockwise (0 = lip up). state full | empty | pearl"""
    r=RG(seed); s=Sheet(L*1.16,L*1.16,seed*7); a=math.radians(rot); X,Y=s.x-s.w/2,s.y-s.h/2; u=(X*math.cos(a)+Y*math.sin(a))/L; v=(X*math.sin(a)-Y*math.cos(a))/L        # u across, v towards the lip
    u=u+s.wob[0]*.018; v=v+s.wob[1]*.018; u=u-r.uniform(-.28,.28)*(v**2-.08)
    t=np.linspace(0,2*np.pi,721); tx=np.sin(t)*np.abs(np.sin(t/2))**.62*r.uniform(.40,.445); ty=-np.cos(t)*.5; th0=np.arctan2(tx,ty-.05); rr=np.hypot(tx,ty-.05); o=np.argsort(th0); th=np.arctan2(u,v-.05); R=np.interp(th,th0[o],rr[o],period=2*np.pi); d=np.hypot(u,v-.05)
    lo=harm(r,[2,3,4,5],.022); f1=harm(r,range(7,26),.0085); f2=harm(r,range(6,22),.008); f3=harm(r,range(6,20),.009); f4=harm(r,range(3,11),.012); R=R*(1+lo(th))
    lip=.35+.65*np.clip(np.cos(th)*.7+.5,0,1); ro=lambda f,k=1:d/(R*(1+k*f(th)*lip))
    A,B,C,N=ro(f1,1.5),ro(f2,1.4)/.945,ro(f3,1.4)/.885,ro(f4,.7)/.80; aa=1.4/Q/L*2.6; I=lambda q,w=1:smoothstep(1+aa*w,1-aa*w,q)
    l=np.array([-.52,-.62,.59]); 
    def light(h,k=1.):
        gy,gx=np.gradient(h*L*Q*k); n=1/np.sqrt(gx*gx+gy*gy+1); return (-gx*l[0]-gy*l[1]+l[2])*n
    m=I(A); s.cover(m); S1,S2,S3,S4=P['shell']; band=np.sin(d/R*46+f3(th)*60+s.run*3)
    s.wash(m,S1,.60,1.1); s.wash(m*soft(s.pool+.12*np.sin(th*3+seed),-.02,.16),S3,.42); s.wash(m*soft(-s.pool+.1*np.cos(th*2+seed),0,.16),S4,.42); s.wash(m*soft(band,.35,.85)*(N>1),S2,.42,1.3,es=.03)
    for q in (B,C): s.wash(I(A)*(1-I(q))*soft(q,1.10,1.0),S2,.55,1.1,es=.03)                    # each flake throws a little shade on the one below
    for q,o_ in ((B,.45),(C,.6)): s.brush((np.abs(q-.985)<.012).astype(np.float32)*soft(s.run,-.05,.12)*soft(-np.cos(th-a*0-2.4),-.4,.3),'#ffffff',o_)
    # nacre
    n=I(N); s.cover(n,'#fffdf8'); hb=-np.sqrt(np.clip(1-np.clip(N,0,1)**2*.92,0,1))*.17; Lb=light(hb+.004*np.sin(N*30+f2(th)*30)*smoothstep(.2,.5,N),1.)
    hue=noise(s.W,s.H,L*.20*Q,seed+50,2); hu=np.clip((hue-.5)*2.6+.5+.22*np.sin(N*7+th*smoothstep(.1,.5,N)),0,1); T=P['nacre']
    for i,c in enumerate(T): s.wash(n*np.clip(1-np.abs(hu*(len(T)-1)-i)*1.15,0,1),c,P.get('nk',.72),.4,.7)
    s.wash(n*soft(-Lb,-.62,-.26),P['sh'],.38,.8,.8); s.wash(n*soft(-Lb,-.44,-.06),P['sh'],.50,.9,.8)
    s.wash(n*soft(N,.90,1.0)*soft(s.run,-.2,.1),S4,.35,.6)
    for k in (.55,.7,.84): s.wash((np.abs(N-k-.02*f1(th)*20)<.007).astype(np.float32)*soft(s.pool,-.1,.12),T[2],.8,.2)
    sx,sv=(.13 if seed%2 else -.13),.02
    if state!='full':                                         # the scar where the muscle held on, the only dark thing in an empty shell
        e=np.hypot((u-sx)/.085,(v-sv+.25*(u-sx))/.12)+.10*f1(th)*20; s.wash(smoothstep(1.06,.94,e),P['scar'],.75,1.3,.8,es=.06); s.wash(smoothstep(1.04,.9,e)*soft(e,.35,.9),P['scar'],.45,1.)
        s.brush((np.abs(e-1.10)<.035).astype(np.float32)*soft(Y-X*0,-9,9)*soft((X+Y)/L,-.1,.12),'#ffffff',.8)
        s.wash(n*smoothstep(.62,.40,np.hypot(u*1.4,v+.06))*soft(s.run,-.1,.2),T[1],.45,.8)      # a little liquor left
    else:
        # the meat: a plump body and a dark ruffled mantle round it
        g1=harm(r,range(2,8),.024); g2=harm(r,range(9,34),.010); dm=np.hypot(u*1.02,v+.015); Rm=R*.69*(1+g1(th)+g2(th)*.65); M=dm/Rm; mm=smoothstep(1+aa*1.6,1-aa*1.6,M)
        s.wash(sh(blur(mm,.07*Q),.07,.10)*n,P['sh'],1.1,.4,.4); s.cover(mm,P['meat'][0]); body=dm/(R*.565*(1+g1(th)*1.4)); bm=smoothstep(1.05,.93,body); hm=np.sqrt(np.clip(1-np.clip(body,0,1)**2,0,1))*.115+(noise(s.W,s.H,L*.13*Q,seed+9,2)-.5)*.040*bm; Lm=light(hm,1.)
        ruff=np.sin(th*46+f2(th)*70+body*2)*.5+.5; s.wash(mm*(1-bm*.96)*(.5+.5*ruff),P['meat'][2],1.15,.8,.7,es=.03); s.wash(mm*(1-bm)*soft(M,.80,.97),P['meat'][2],1.25,1.,.6,es=.025); s.brush(mm*(1-bm)*soft(ruff,.86,.98)*soft(M,.99,.86)*soft((-X-Y)/L,-.25,.15),'#ffffff',.55)
        s.wash(bm*soft(-Lm,-.56,-.36),P['meat'][1],.30,.9,.8); s.wash(bm*soft(-Lm,-.40,-.10),P['meat'][1],.62,1.,.8); s.wash(bm*soft(s.pool,.0,.16),P['meat'][3],.30,.6)
        e=np.hypot((u-sx*.62)/.052,(v-.03)/.075)+.05*f1(th)*20; s.wash(smoothstep(1.08,.92,e),P['meat'][1],.55,1.4,.5); s.cover(smoothstep(.86,.70,e),P['meat'][0],.8)
        s.brush(bm*soft(Lm,.885,.95)*soft(s.run,-.16,.02),'#ffffff',.98); s.brush(bm*soft(Lm,.80,.86)*soft(noise(s.W,s.H,.10*Q,seed+77,2),.60,.68),'#ffffff',.85)
        gl=soft(-light(hb,1.),-.42,-.2)*n*(1-mm)*soft(N,.70,.80)*soft(-N,-.93,-.86); s.brush(gl*soft(s.run,-.02,.10),'#ffffff',.9)
    # wet line of light along the near lip of the nacre
    s.brush((np.abs(N-.965)<.016).astype(np.float32)*soft((X+Y)/L,.02,.22)*soft(s.run,-.14,.04),'#ffffff',.95)
    if state=='pearl':
        px,py=s.w/2+math.sin(a)*(-.17)*L+.05,s.h/2+math.cos(a)*.17*L; rad=.52; q=np.hypot(s.x-px,s.y-py)/rad; pm=smoothstep(1.03,.97,q); s.wash(smoothstep(1.4,.7,np.hypot(s.x-px-.24,(s.y-py-.30)*1.2)/rad)*(1-pm),P['sh'],1.5,.4); s.cover(pm,'#fffaf0'); b=np.hypot(s.x-px+.18,s.y-py+.2)/rad; s.wash(pm*soft(b,.62,1.35),P['sh'],.8,.5); s.wash(pm*soft(b,.95,1.35)*soft(-b,-1.5,-1.2),T[0],.7,.4); s.wash(pm*soft(b,.4,.8)*soft(-b,-1.0,-.8),T[1],.4,.4); s.brush(smoothstep(.24,.14,np.hypot(s.x-px+.17,s.y-py+.18)),'#ffffff',1)
    # a few loaded-brush lines of the darkest pigment, broken, never a full outline
    ln=(np.abs(A-.985)<.012+.010*np.clip(s.run*3+.3,0,1)).astype(np.float32); s.wash(blur(ln,.7)*soft(s.pool+.25*(X+Y)/L,-.06,.10),P['line'],1.5,.3,.4); ln=(np.abs(N-1.005)<.009).astype(np.float32); s.wash(blur(ln,.7)*soft(s.run-.3*(X+Y)/L,-.05,.10),P['line'],1.0,.3,.4)
    return s.img()
def lemon(D,P,seed=3,n=12):
    """half a lemon face up. this one happens to have twelve segments"""
    s=Sheet(D*1.2,D*1.2,seed); X,Y=s.x-s.w/2,s.y-s.h/2; th=np.arctan2(X,-Y); r=RG(seed); R=D/2*(1+harm(r,[2,3,5],.008)(th)); d=np.hypot(X,Y)/R+s.wob[0]*.012; I=lambda k,w=.012:smoothstep(k+w,k-w,d); Z=P['lemon']
    s.cover(I(1.)); s.wash(I(1.),Z[1],.7,.8); s.wash(I(1.)*soft((X+Y)/D,.05,.45),Z[2],.6); s.cover(I(.905),'#fffbea'); s.wash(I(.905)*soft((X+Y)/D,-.1,.5),Z[0],.35)
    ph=(th/(2*np.pi)*n+.5+s.wob[1]*.05)%1-.5; w=np.abs(ph)*2*np.pi*d/n*1.; seg=smoothstep(.03,.055,(.5-np.abs(ph))*2*np.pi/n*np.clip(d,.02,1))*smoothstep(.835,.80,d+.03*np.cos(ph*6.28)*-1)*smoothstep(.10,.15,d)
    s.wash(seg,Z[0],.85,1.0,.7,es=.05); st=noise(s.W,s.H,3,seed+5,2); ang=np.sin(th*70+s.run*9)*.5+.5; s.wash(seg*soft(ang,.45,.95)*soft(d,.2,.6),Z[1],.30,.8,.9); s.wash(seg*soft(s.pool+.3*(X+Y)/D,.02,.25),Z[1],.32); s.brush(seg*soft(np.sin(th*41+s.run*14),.90,.99)*soft(d,.3,.5)*soft((-X-Y)/D,-.1,.2),'#ffffff',.8)
    for a,b in ((5,.5),(3,.35)): s.wash(seg*smoothstep(.05,.02,np.hypot(ph*.5,(d-b)*.6)*(1))*(np.floor(th/(2*np.pi)*n+.5)%4==a%4),Z[2],.9,1.)
    ln=(np.abs(d-.99)<.012).astype(np.float32); s.wash(blur(ln,.7)*soft(s.pool+.25*(X+Y)/D,-.05,.1),P['line'],.9,.3); return s.img()
def forkpath(L):
    """cocktail fork pointing up, handle end at 0,0"""
    b=-L; hy=-min(2.3,L-3.7); return f'M-.17 0 Q-.26 -.02 -.30 -.45 Q-.33 -1.2 -.15 {hy} L-.10 {b+3.3} Q-.12 {b+2.9} -.40 {b+2.5} Q-.50 {b+2.2} -.50 {b+1.5} L-.52 {b+.12} Q-.45 {b-.1} -.38 {b+.12} L-.27 {b+1.35} Q-.2 {b+1.6} -.12 {b+1.35} L-.09 {b} Q0 {b-.2} .09 {b} L.12 {b+1.35} Q.2 {b+1.6} .27 {b+1.35} L.38 {b+.12} Q.45 {b-.1} .52 {b+.12} L.50 {b+1.5} Q.50 {b+2.2} .40 {b+2.5} Q.12 {b+2.9} .10 {b+3.3} L.15 {hy} Q.33 -1.2 .30 -.45 Q.26 -.02 .17 0Z'
def fork(s,x,y,L,rot,P,k=1.3):
    d=forkpath(L/k); tr=f'translate({x} {y}) rotate({rot}) scale({k})'; m=svgm(s,d,None,tr); s.wash(sh(blur(m,.10*Q),.24,.34)*s.a,P['sh'],2.2,.3,.4); s.cover(m,'#fdfefe'); M=P['metal']
    s.wash(m,M[0],.75,.8); lo=np.clip(m-sh(m,-.09,-.07),0,1); s.wash(lo,M[1],1.15,.8,.5,es=.03); s.wash(np.clip(m-sh(m,-.06,-.045),0,1),M[2],1.3,.4,.3,es=.02); s.wash(np.clip(blur(m,.03*Q)*(1-m)*2.2,0,1)*s.a,M[2],1.3,.2,.3); a=math.radians(rot); t=((s.x-x)*math.sin(a)-(s.y-y)*math.cos(a)); s.wash(m*soft(np.sin(t*1.7+s.run*3),.45,.95),M[1],.38,.7); hi=np.clip(m-sh(m,.06,.05),0,1); s.brush(hi*soft(s.run,-.2,.02),'#ffffff',1)
def ice(s,m,P,seed=5,size=1.15):
    """crushed ice: broken facets, blue in the gaps"""
    r=RG(seed); w,h=s.w,s.h; g=[(x+r.uniform(-.42,.42)*size,y+r.uniform(-.42,.42)*size) for i,y in enumerate(np.arange(0,h,size*.86)) for x in np.arange((i%2)*size/2,w,size)]; pt=np.array(g,np.float32)
    from scipy.spatial import cKDTree
    step=2; X=(s.x+s.wob[0]*.16)[::step,::step]; Y=(s.y+s.wob[1]*.16)[::step,::step]; D,I=cKDTree(pt).query(np.stack([X.ravel(),Y.ravel()],1),k=2); up=lambda a:cv2.resize(a.reshape(X.shape).astype(np.float32),(s.W,s.H),interpolation=cv2.INTER_LINEAR); gap=up(D[:,1]-D[:,0]); n=r.normal(0,1,(len(pt),3)); q=pt[I[:,0]]; lx,ly=X.ravel()-q[:,0],Y.ravel()-q[:,1]
    an=r.uniform(0,6.28,len(pt))[I[:,0]]; side=lx*np.cos(an)+ly*np.sin(an); t0=r.uniform(-.1,.2,len(pt))[I[:,0]]; f1=up((side>t0).astype(np.float32)); f2=up((lx*np.cos(an+2.1)+ly*np.sin(an+2.1)>t0+.08).astype(np.float32)); tv=up(r.random(len(pt))[I[:,0]]); V=P['ice']
    s.wash(m*soft(tv,.35,.6),V[0],.35,.6,.9); s.wash(m*f1*soft(tv,.1,.3),V[0],.55,.9,.9); s.wash(m*f2*soft(tv,.55,.7),V[1],.28,.9,.9); s.wash(m*smoothstep(.17,.05,gap),V[1],.42,.8,.8); s.wash(m*smoothstep(.07,.02,gap)*soft(s.pool,.0,.16),V[2],.55,.4)
    s.brush(m*smoothstep(.30,.20,gap)*smoothstep(.10,.18,gap)*(1-f1)*soft(s.run,-.02,.10),'#ffffff',.95)
def platter(P,D=42.,seed=2,h=2):
    """twelve on ice. the two that lunch has already got through are 12 and 1"""
    s=Sheet(D+2.4,D+2.4,seed); c=s.w/2; X,Y=s.x-c,s.y-c; d=np.hypot(X,Y)+.05*s.pool; th=np.arctan2(X,-Y); R=D/2; I=lambda r,w=.03:smoothstep(r+w,r-w,d); B=P['plate']
    s.cover(I(R),P.get('china','#fffdf6')); q=(X+Y)/R; s.wash(I(R)*soft(q,-.2,1.3),P['sh'],.40,.7); s.wash(I(R)*soft(d,R-.55,R)*soft(q,.0,.9),P['sh'],.6,.8)
    ring=lambda r,w,k:smoothstep(w+.03,w-.03,np.abs(d-r-.05*np.sin(th*3+k)-.03*np.sin(th*8+k)-.10*s.run)); dk='rim' in P; pt=(lambda m,d,*a:s.brush(m,P['rim'],.95).wash(m*soft(s.pool,-.1,.2),B,.5,.8)) if dk else (lambda m,d,*a:s.wash(m,B,d,*a)); pt(ring(R-.52,.27,0)*(.85+.3*np.sin(th*2+1)*(not dk)),1.25,.9,.9); pt(ring(R-1.12,.06,2),1.1,.5,.7)
    for i in range(60):                                      # sixty small strokes round the rim, minute marks if you want them to be
        if i%5: continue
        a=i*math.pi/30; r1,r2=R-1.42,R-2.02; m=svgm(s,f'M{c+r1*math.sin(a):.3f} {c-r1*math.cos(a):.3f} L{c+r2*math.sin(a):.3f} {c-r2*math.cos(a):.3f}',.26 if i%15 else .40); pt(m,1.2,.8,.8)
    ri=R-2.45; e=I(ri); s.wash(e*soft(d,ri-.8,ri)*soft(-q,-.2,.7),P['sh'],1.1,.5); s.wash(np.clip(I(ri+.05)-I(ri-.07),0,1),P['line'],.6,.4); r=RG(5); rj=ri-.35+.28*np.sin(th*11+1)+.22*np.sin(th*23+2)+.2*np.sin(th*17); im=smoothstep(rj+.05,rj-.05,d); s.wash(sh(im,.16,.2)*e*(1-im),P['sh'],.9,.5); s.cover(im,'#ffffff'); ice(s,im,P)
    s.wash(im*smoothstep(8.8,5.,d),P['ice'][1],.45,.3)
    for k in (6,7,5,8,4,9,3,10,2,11,1,12):
        a=k*30; o=oyster([8.9,9.3,8.7,9.1,9.4,8.8][k%6],a+[-4,5,-3,2,6,-5][(k*5)%6],100+k*13+(0 if h else 7),P,'full' if not h else 'empty' if k==12 else 'pearl' if k==1 else 'full'); rr=12.55+[.2,-.15,.1,-.2][k%4]; s.put(o,c+rr*math.sin(math.radians(a)),c-rr*math.cos(math.radians(a)),P['sh'],so=1.5)
    [fork(s,c,c+.2*(h>0),*q,P,2.0) for q in ((15.2,0),(11.0,60 if h else 0))[::-1]]; s.put(lemon(6.6,P),c,c,P['sh'],so=1.5); return s.img()

# ---------- what else is on the table
def cut(im,ang,off=0):
    """slice a painted round in half: keep the part above a line through it"""
    h,w=im.shape[:2]; y,x=np.mgrid[0:h,0:w].astype(np.float32); a=math.radians(ang); k=((x-w/2)*math.sin(a)-(y-h/2)*math.cos(a))/Q+off; return knock(im,smoothstep(-.02,.03,k+.03*np.sin((x+y)/Q*3)))
def leafm(s,x,y,L,W,a):
    X,Y=s.x-x,s.y-y; a=math.radians(a); v=X*math.sin(a)-Y*math.cos(a); u=X*math.cos(a)+Y*math.sin(a); t=np.clip(v/L,0,1); b=W*np.clip(np.sin(np.pi*t**.85),0,1)**.9; u=u-.12*L*t*t; return smoothstep(b+.03,b-.03,np.abs(u)+.03*s.run)*(v>0)*(v<L),u,t,b
def whole_lemon(P,seed=6):
    s=Sheet(16,14,seed); s.y=s.y-2.2; Z=P['lemon']; G=P['leaf']
    for a,l,w in ((-62,6.2,1.45),(14,5.4,1.3)):
        m,u,t,b=leafm(s,9.6,4.9,l,w,a); s.cover(m); s.wash(m,G[0],.95,1.,.9); s.wash(m*(u>0),G[1],.7,.7,.9); s.wash(m*smoothstep(.05,.02,np.abs(u)),G[2],.8,.2); v=np.sin((t*l*1.0-np.abs(u)*.9)*6.5); s.wash(m*soft(v,.80,.97),G[1],.7,.5); s.brush(m*soft(-v,.86,.98)*(u<0)*soft(s.run,-.04,.08),'#ffffff',.55)
    st=svgm(s,'M9.5 7.2 Q10.4 6.6 11.4 6.7',.34); s.cover(st); s.wash(st,G[1],1.1)
    X,Y=(s.x-6.0),(s.y-6.6); a=math.radians(-18); u=X*math.cos(a)+Y*math.sin(a); v=-X*math.sin(a)+Y*math.cos(a); e=np.hypot(u/4.1,v/3.05)+s.wob[0]*.015; nub=np.exp(-((v/ .85)**2))*.36*(1/(1+np.exp(-(np.abs(u)-3.3)*5))); f=e-nub; m=smoothstep(1.012,.988,f); s.cover(m); h=np.sqrt(np.clip(1-np.clip(f,0,1)**2,0,1)); gy,gx=np.gradient(h*2.6*Q); n=1/np.sqrt(gx*gx+gy*gy+1); L=(-gx*-.52-gy*-.62+.59)*n
    s.wash(m,Z[0],.95,.5,.7); s.wash(m*soft(-L,-.86,-.55),Z[1],.55,.7); s.wash(m*soft(-L,-.60,-.25),Z[1],.48,.8); s.wash(m*soft(-L,-.32,.05),Z[2],.36,.8); pore=noise(s.W,s.H,.13*Q,seed+8,1); s.wash(m*soft(pore,.66,.76)*soft(-L,-.95,-.5),Z[1],.55,.4,es=.02); s.brush(m*soft(L,.955,.985)*soft(s.run,-.15,.02),'#ffffff',.95); s.brush(m*soft(pore,.70,.78)*soft(L,.82,.93),'#ffffff',.7)
    ln=np.clip(blur(m,.035*Q)-sh(m,-.03,-.03)*0,0,1)*m*(1-blur(m,.03*Q))*2.4; s.wash(ln*soft(s.pool+.2*(X+Y)/6,-.05,.1),P['line'],.8,.2); return s.img()
def bottle(P,seed=8):
    """hot sauce. sterile: no label, no name, nothing to sell you"""
    s=Sheet(8,20,seed); c=4.0; C=P['sauce']; body='M3.35 4.6 L3.30 7.2 Q3.25 8.3 2.2 9.3 Q1.55 10.0 1.55 11.2 L1.55 17.6 Q1.55 18.7 2.6 18.8 L5.4 18.8 Q6.45 18.7 6.45 17.6 L6.45 11.2 Q6.45 10.0 5.8 9.3 Q4.75 8.3 4.70 7.2 L4.65 4.6Z'; m=svgm(s,body); s.cover(m); s.wash(m,P['glass'],.55,1.5,.6,es=.10)
    lv=8.0+.05*np.sin(s.x*3); q=np.clip(blur(m,.17*Q)*2.0-1.10,0,1); q=smoothstep(.1,.5,q)*(s.y>lv); s.wash(q,C[0],1.0,.7,.9); s.wash(q*soft(s.x,4.4,6.1),C[1],.8,.6,.8); s.wash(q*soft(s.y+s.pool*3,15.4,18.0),C[1],.65,.6); s.wash(q*smoothstep(2.6,1.9,s.x),C[1],.5,.5); s.wash(((s.y>lv)&(s.y<lv+.16)).astype(np.float32)*q,C[1],1.,.2)
    hi=svgm(s,'M2.45 10.4 Q2.05 11.0 2.1 12.2 L2.1 15.6',.36)+svgm(s,'M2.12 16.4 L2.14 17.2',.30)+svgm(s,'M3.75 5.2 L3.72 7.3',.20)+svgm(s,'M5.95 11.4 L5.97 13.2',.12); s.brush(np.clip(hi,0,1)*soft(s.run,-.25,-.02),'#ffffff',.98)
    cap=svgm(s,'M3.05 1.2 Q3.05 .8 3.5 .8 L4.5 .8 Q4.95 .8 4.95 1.2 L5.0 4.3 L3.0 4.3Z'); s.cover(cap); s.wash(cap,P['cap'][0],1.,.9,.7); s.wash(cap*soft(s.x,4.1,4.8),P['cap'][1],.8,.6); s.wash(cap*soft(np.sin(s.x*22),.55,.95)*(s.y>1.5),P['cap'][1],.75,.5); s.brush(svgm(s,'M3.45 1.5 L3.42 3.9',.13),'#ffffff',.8); col=svgm(s,'M2.95 4.25 L5.05 4.25 L5.05 4.75 L2.95 4.75Z'); s.cover(col); s.wash(col,P['glass'],.9,.8); s.wash(col*soft(s.x,4.2,5),P['line'],.35)
    e=np.clip(m+cap+col,0,1); ln=np.clip(e*(1-blur(e,.03*Q))*2.4,0,1); s.wash(ln*soft(s.pool+(s.x-3.6)*.09,-.1,.08),P['line'],1.2,.2); return s.img()
def kelp(P,seed=11,L=21.,W=2.3,bend=1.):
    """one blade of sugar kelp: a flat frond with a frilled edge, laid down in a single loaded stroke"""
    from scipy.interpolate import CubicSpline
    r=RG(seed); s=Sheet(L*1.05,L*.62,seed); w,h=s.w,s.h; K=np.array([(.6,h*.72),(L*.22,h*.42),(L*.48,h*.56),(L*.74,h*(.36+.12*bend)),(L*1.0,h*.26)]); q=np.r_[0,np.cumsum(np.hypot(*np.diff(K,axis=0).T))]; c=CubicSpline(q/q[-1],K); n=700; T=np.linspace(0,1,n); p=c(T); d=c(T,1); N=np.stack([-d[:,1],d[:,0]],1)/np.hypot(*d.T)[:,None]
    env=np.clip(.09+.91*smoothstep(.07,.26,T)*np.sin(np.pi*np.clip((T-.02)/.98,0,1)**.8)**.55,0,1)*W; env[-1]=.03; f=lambda a:np.sin(np.cumsum(r.uniform(.6,1.4,n))*.085+a)+.45*np.sin(np.cumsum(r.uniform(.5,1.5,n))*.19+a*2)
    e1=env*(1+.17*f(0)*(T>.12)); e2=env*(1+.17*f(2.1)*(T>.12)); A=p+N*e1[:,None]; B=p-N*e2[:,None]; pd=lambda q,z='Z':'M'+' L'.join(f'{a:.3f} {b:.3f}' for a,b in q)+z; V=P['weed']; m=svgm(s,pd(list(A)+list(B[::-1]))); s.cover(m,'#fbfaea'); s.wash(m,V[0],.95,1.2,1.3); s.wash(svgm(s,pd(list(A)+list((p+N*(e1*.42)[:,None])[::-1]))),V[1],.50,.9,1.); s.wash(svgm(s,pd(list(p-N*(e2*.62)[:,None])+list(B[::-1]))),V[1],.38,.9,1.); s.wash(svgm(s,pd(p[:-60],''),.22),V[1],.8,.5)
    k=''
    for i in range(100,n-20,15):
        for sg,e in ((1,e1),(-1,e2)):
            u=i+int(r.uniform(-4,4)); a=p[u]+N[u]*sg*e[u]*r.uniform(.86,1.); b=p[u-14]+N[u-14]*sg*e[u]*r.uniform(.40,.62); g=(a+b)/2+d[u]/np.hypot(*d[u])*.10; k+=f'M{a[0]:.2f} {a[1]:.2f} Q{g[0]:.2f} {g[1]:.2f} {b[0]:.2f} {b[1]:.2f}'
    s.wash(blur(svgm(s,k,.16),2.2)*m,V[1],.42,.3); s.brush(svgm(s,pd((p+N*(e1*.16)[:,None])[110:520],''),.09)*soft(s.run,-.02,.08),'#ffffff',.75); s.wash(np.clip(m*(1-blur(m,.03*Q))*2.2,0,1)*soft(s.pool+(s.y-h/2)*.05,-.06,.08),P['line'],.9,.2); return s.img()
