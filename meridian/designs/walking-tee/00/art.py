import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
import functools, math
from atelier import *
from atelier import brand, lettering as L, light as Lt
import studio as st
G='walking-tee'; BW=63.0            # body width: back canvas x = unwrapped x + BW, so every trail crosses the side seam unbroken
HEAD,TAIL,AMB,EXIT=range(4)
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.ndimage import gaussian_filter1d as gf

# ------------------------------------------------------------------ the road, on one unwrapped plane round the body (front canvas cm)
KN=np.array([ # x, y, scale cm per metre
 (103,50,.20),(95,39.5,.24),(87,29.5,.30),(77,22.4,.42),(64,22.8,.68),(51,31,1.10),(39,45,1.62),(26,62,2.15),(10,76,2.35),(-8,78.5,2.05),(-24,68,1.42),(-35,51,.88),(-42,37,.56),(-48.5,31,.38),(-55,35,.28),(-62,45,.22)],float)
@functools.lru_cache(None)
def road(n=2600):
    k=np.r_[0,np.cumsum(np.hypot(*np.diff(KN[:,:2],axis=0).T)**.5)]; t=np.linspace(0,k[-1],n)
    p=np.stack([CubicSpline(k,KN[:,0])(t),CubicSpline(k,KN[:,1])(t)],1); s=np.exp(PchipInterpolator(k,np.log(KN[:,2]))(t)); s=np.exp(gf(np.log(s),40))
    d=np.hypot(*np.diff(p,axis=0).T); q=np.r_[0,np.cumsum(d)]; u=np.linspace(0,q[-1],n); p=np.stack([np.interp(u,q,p[:,i]) for i in (0,1)],1); s=np.interp(u,q,s)
    g=np.gradient(p,axis=0); g/=np.hypot(*g.T)[:,None]; N=np.stack([-g[:,1],g[:,0]],1); N=np.stack([gf(N[:,i],150,mode='nearest') for i in (0,1)],1)
    b=.9*smoothstep(58,-2,p[:,0])*smoothstep(-46,-20,p[:,0]); N[:,0]*=1-b; N[:,1]=N[:,1]*(1-b)+np.sign(N[:,1])*b*np.clip(np.abs(N[:,1])*1.15,0,1); N=np.stack([gf(N[:,i],60,mode='nearest') for i in (0,1)],1)   # low on the back the lanes stack vertically, so the inside of the bend never pinches
    z=np.r_[0,np.cumsum(np.diff(u)/s[1:])]                                        # metres driven
    return p,s,N,z
def wob(r,z,amp,per):
    v=np.zeros_like(z)
    for i in range(3): v+=np.sin(z/(per/(1+i*.8))*6.283+r.uniform(0,6.28))/(1+i)
    return v*amp
@functools.lru_cache(None)
def strands():
    p,s,N,z=road(); n=len(p); r=rng(341); S=[]
    def lamp(u,h,w,I,cls,a=0,b=n,lead=None,dash=None):
        """u metres across the road, h metres above it, w lamp width in metres"""
        P=p+N*(np.asarray(u)*s)[:,None]-np.stack([np.zeros(n),np.asarray(h)*s],1); I=np.broadcast_to(I,(n,)).copy()
        if dash: ph=(z/dash[0])%1; I*=smoothstep(0,.05,ph)*(1-smoothstep(dash[1],dash[1]+.05,ph))
        S.append(dict(pts=P[a:b],width=np.maximum(np.asarray(w)*s,.020)[a:b] if np.ndim(w) else np.maximum(w*s,.020)[a:b],power=I[a:b],taper=.004,cls=cls,s=s[a:b]))
    def car(lane,cls,big=1.,bright=1.,a=0,b=n,truck=False,blink=False):
        c=lane+r.normal(0,.35)+wob(r,z,.16,r.uniform(35,80)); bump=wob(r,z,.018,r.uniform(3,6)); tr=r.uniform(.62,.80); hh=r.uniform(.55,.85)*(1.25 if truck else 1)
        fl=1+.10*np.sin(z/r.uniform(3,6)+r.uniform(0,6))+.06*np.sin(z*1.7+r.uniform(0,6)); k=r.integers(2,5)
        for sd in (-1,1):
            if cls==HEAD:
                lamp(c+sd*tr,hh+bump,.105*big*r.uniform(.8,1.2),1.35*bright*fl,cls,a,b)
                for j in range(k): lamp(c+sd*(tr+r.uniform(-.17,.17)),hh+bump+r.uniform(-.13,.13),r.uniform(.012,.035),r.uniform(.4,1.1)*bright*fl,cls,a,b)
            else:
                br=1+1.3*np.exp(-((z-r.uniform(.2,.85)*z[-1])/r.uniform(8,16))**4)*(r.random()<.45)
                lamp(c+sd*tr,hh+bump,.075*big*r.uniform(.7,1.3),.85*bright*fl*br,cls,a,b)
                for j in range(k): lamp(c+sd*(tr+r.uniform(-.20,.14)),hh+bump+r.uniform(-.10,.14),r.uniform(.010,.03),r.uniform(.35,.9)*bright*fl*br,cls,a,b)
        if cls==TAIL and r.random()<.6: lamp(c,hh+.42+bump,.022,.5*bright*fl,cls,a,b)
        if truck:
            for j in np.linspace(-1,1,5): lamp(c+j*.95,3.1+bump*2,.030,.75*bright,AMB if cls==HEAD else TAIL,a,b)
            for sd in (-1,1): lamp(c+sd*1.05,1.3+bump,.03,.55*bright,AMB,a,b)
        if blink: lamp(c+blink*(tr+.17),hh+bump+.02,.085,1.3,AMB,a,b,dash=(9.5,.5))
    for i in range(15):
        ln=-(2.6+[0,3.4,6.9][i%3]); a,b=0,n
        if i in (4,9): a=int(n*r.uniform(.30,.38))
        if i in (6,): b=int(n*r.uniform(.52,.60))
        car(ln,HEAD,math.exp(r.normal(-.12,.42)),[1.25,.55,.8,.35,1.7,.6,1.1,.75,1.9,.4,.9,1.35,.5,1.5,.7][i],a,b,truck=i in (7,))
    for i in range(17):
        ln=2.6+[0,3.4,6.9][i%3]; a,b=0,n
        if i in (3,10): b=int(n*r.uniform(.48,.58))
        if i in (8,): a=int(n*r.uniform(.24,.34))
        car(ln,TAIL,math.exp(r.normal(0,.40)),math.exp(r.normal(-.25,.45)),a,b,truck=i in (5,),blink=[0,0,0,0,1,0,0,0,0,0,0,-1][i%12])
    return S
DBG=0
SIGN=(51.5,20.5)
@functools.lru_cache(None)
def exit_car():
    """one pair of lamps takes the exit on the back and climbs to twelve o'clock"""
    p,s,N,z=road(); n=len(p); m=lambda x:x-BW; ix=lambda x:int(np.argmin(np.abs(p[:,0]-x)+1e3*(np.arange(n)<n*.35))); c=p+N*(8.6*s)[:,None]
    K=[tuple(c[i])+(s[i],) for i in (ix(28),ix(19),ix(10))]; print(K) if DBG else None
    K=np.array(K+[(m(62.5),58.2,1.75),(m(55.5),52.5,1.2),(m(52.4),44.5,.78),(m(51.6),37.5,.48),(m(51.5),32.5,.33),(m(51.5),29,.24),(m(51.5),27,.20)])
    k=np.r_[0,np.cumsum(np.hypot(*np.diff(K[:,:2],axis=0).T)**.6)]; t=np.linspace(0,k[-1],900); P=np.stack([CubicSpline(k,K[:,0])(t),CubicSpline(k,K[:,1])(t)],1); P=np.stack([gf(P[:,j],22,mode='nearest') for j in (0,1)],1); sc=gf(PchipInterpolator(k,K[:,2])(t),20,mode='nearest')
    g=np.gradient(P,axis=0); g/=np.hypot(*g.T)[:,None]; Nn=np.stack([-g[:,1],g[:,0]],1); S=[]
    for sd in (-1,1):
        for o,w,I in ((0,.12,1.5),(.13,.03,.9),(-.12,.02,.7)): S.append(dict(pts=P+Nn*((sd*.7+o)*sc)[:,None],width=np.maximum(w*sc,.05),power=I*smoothstep(0,.22,np.linspace(0,1,len(P))),taper=0,cls=EXIT))
    return S
# ------------------------------------------------------------------ the exit sign: button copy (glass reflectors set in enamel letters)
SW,SH=16.6,9.9
def _letter(ch,h,st_):
    """our own highway capitals. returns svg skeleton, points for the buttons, advance width. y down, top-left 0,0, skeleton inset by half a stroke"""
    q=st_/2; k=h/3.7
    if ch=='N': w=2.72*k; P=[[(q,h),(q,0)],[(q*1.25,q*.2),(w-q*1.25,h-q*.2)],[(w-q,h),(w-q,0)]]
    if ch=='E': w=2.20*k; P=[[(q,h),(q,0)],[(q,q),(w,q)],[(q,h/2),(w*.92,h/2)],[(q,h-q),(w,h-q)]]
    if ch=='X': w=2.70*k; P=[[(q*1.15,0),(w-q*1.15,h)],[(w-q*1.15,0),(q*1.15,h)]]
    if ch=='T': w=2.30*k; P=[[(0,q),(w,q)],[(w/2,0),(w/2,h)]]
    if ch=='I': w=st_; P=[[(q,0),(q,h)]]
    if ch=='O':
        w=2.98*k; t=np.linspace(0,2*np.pi,241); e=2/2.75; f=lambda v:np.sign(v)*np.abs(v)**e; P=[np.stack([w/2+(w/2-q)*f(np.sin(t)),h/2-(h/2-q)*f(np.cos(t))],1)]
    return P,w
@functools.lru_cache(None)
def sign_plan():
    out=[]
    for txt,h,s_,y,gap in (('NEXT EXIT',1.42,.27,1.45,.42),('NOON',3.75,.66,4.55,.66)):
        kern={'XT':-.08,'EX':-.06,'XI':-.02,'IT':.0,'OO':-.12,'NO':-.03,'ON':-.03}; x=0; G_=[]
        for i,ch in enumerate(txt):
            if ch==' ': x+=.95; continue
            P,w=_letter(ch,h,s_); G_.append((x,P)); nx=txt[i+1] if i+1<len(txt) else ''; x+=w+(gap+kern.get(ch+nx,0)*h/1.42*.6 if nx and nx!=' ' else 0)
        out.append((x,h,s_,y,G_))
    return out
@functools.lru_cache(2)
def sign(pp):
    """light coming back off the sign: lin panel mask etc, all in cm so every resolution matches"""
    ss=2 if pp<40 else 1; p=pp*ss; W,H=int(round(SW*p)),int(round(SH*p)); X=((np.arange(W)+.5)/p)[None].astype(np.float32); Y=((np.arange(H)+.5)/p)[:,None].astype(np.float32)
    rr=lambda i,r:np.clip((r-(np.hypot(np.maximum(np.abs(X-SW/2)-(SW/2-i-r),0),np.maximum(np.abs(Y-SH/2)-(SH/2-i-r),0))))*p+.5,0,1)
    body=rr(.02,.95); bord=rr(.38,.68)-rr(.38+.24,.68-.24); d=''; B=[]
    for x,h,s_,y,G_ in sign_plan():
        ox=(SW-x)/2
        for gx,P in G_:
            for q in P:
                q=np.asarray(q,float)+[ox+gx,y]; L_=np.hypot(*np.diff(q,axis=0).T).sum(); closed=len(q)>4; ins=0 if closed else s_*.52; n=int(round((L_-2*ins)/(s_*.90))); t=(np.arange(n)+.5)/n*L_ if closed else ins+np.arange(n+1)/max(n,1)*(L_-2*ins)
                cs=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; B+=[(np.interp(v,cs,q[:,0]),np.interp(v,cs,q[:,1]),s_*.33) for v in t]
    m=np.zeros((H,W),np.float32)
    for x,h,s_,y,G_ in sign_plan():
        ox=(SW-x)/2; dd=' '.join('M'+' L'.join(f'{(a+ox+gx)*p:.2f} {(b+y)*p:.2f}' for a,b in q)+('Z' if len(q)>4 else '') for gx,P in G_ for q in P)
        clip=np.clip((Y-y)*p+.5,0,1)*np.clip((y+h-Y)*p+.5,0,1); m=np.maximum(m,path_mask(dd,W,H,stroke=s_*p,cap='butt',join='miter')*clip)
    # drop buttons that would collide where strokes meet
    keep=[]
    for b in B:
        if all(math.hypot(b[0]-k[0],b[1]-k[1])>b[2]*2.15 for k in keep): keep.append(b)
    r=rng(12); lens=np.zeros((H,W),np.float32); ring=np.zeros((H,W),np.float32); lx=lambda bx,by:math.exp(-(((bx-SW/2)/8.6)**2+((by-SH*.95)/8.5)**2))
    for i,(bx,by,br) in enumerate(keep):
        R=br*1.2; x0,x1,y0,y1=[int(v) for v in ((bx-R)*p,(bx+R)*p+2,(by-R)*p,(by+R)*p+2)]; x_,y_=X[0,x0:x1]-bx,Y[y0:y1,0]-by; x_,y_=np.meshgrid(x_,y_); rad=np.hypot(x_,y_); th=np.arctan2(y_,x_)
        a=np.clip((br-rad)*p+.5,0,1); fac=np.abs(((th/(np.pi/3)+r.random()) % 1)-.5)*2; u=rad/br; hot=np.exp(-((x_+.12*br)**2+(y_-.2*br)**2)/(.45*br)**2)
        lit=(.55+.75*lx(bx,by))*r.uniform(.82,1.12); 
        if i in (23,61): lit=.06
        v=lit*(.16+2.3*np.exp(-((x_+.05*br)**2+(y_-.12*br)**2)/(.30*br)**2)+(.10+.75*(fac>.5)*(.4+.6*fac))*smoothstep(.22,.5,u))*(1-.8*smoothstep(.84,1.,u)); lens[y0:y1,x0:x1]=lens[y0:y1,x0:x1]*(1-a)+v*a; ring[y0:y1,x0:x1]=np.maximum(ring[y0:y1,x0:x1],np.clip((R-rad)*p+.5,0,1)*.999-0*a)
        ring[y0:y1,x0:x1]=np.where(a>.01,np.maximum(ring[y0:y1,x0:x1],a),ring[y0:y1,x0:x1])
    fall=.42+.75*np.exp(-(((X-SW/2)/8.2)**2+((Y-SH*1.02)/6.6)**2)); nz=noise(W,H,.55*p,5,4); fall=fall*(.90+.2*nz)
    seam=1-.42*np.exp(-((Y-SH*.418)/.022)**2)+.12*np.exp(-((Y-SH*.418-.045)/.02)**2)
    bev=cv2.GaussianBlur(m,(0,0),.035*p); gy=np.gradient(bev,axis=0)*p*.055; edge=body-rr(.075,.9)
    f=lambda a:cv2.resize(a.astype(np.float32),(W//ss,H//ss),interpolation=cv2.INTER_AREA) if ss>1 else a.astype(np.float32)
    bolt=np.zeros((H,W),np.float32)
    white=np.maximum(m,bord); bgrim=np.clip(bev-m,0,1)
    return dict(body=f(body),white=f(white),lens=f(lens),ring=f(ring),fall=f(fall*seam),bev=f(np.clip(-gy,-.5,.5)*m),rim=f(bgrim),edge=f(edge))
def sign_light(c,pp):
    """HxWx3 linear light leaving the sign, and its mask"""
    q=sign(pp); g=Lt.lin(c['sign'][0]); w=Lt.lin(c['sign'][1]); b=Lt.lin(c['sign'][2]); e=lambda k:q[k][...,None]
    E=g*e('fall')*(1-.45*e('rim')); wh=w*(e('fall')*.80+.10)*(1+1.1*e('bev')); E=E*(1-e('white'))+wh*e('white'); E=E*(1-e('ring'))+(wh*.12+e('lens')*b*1.5)*e('ring'); E=E*(1-e('edge'))+w*.5*e('fall')*e('edge'); return E.astype(np.float32),q['body']
def field(panel,pp):
    W,H=st.size(G,panel,pp); dx=0 if panel=='front' else BW; Q=[]; C=[]
    for q in strands()+exit_car():
        x=q['pts'][:,0]+dx
        if x.max()<-6 or x.min()>W/pp+6: continue
        Q.append(dict(pts=np.c_[x,q['pts'][:,1]],width=q['width'],power=q['power'],taper=q['taper'])); C.append(np.eye(4,dtype=np.float32)[q['cls']])
    return Lt._strands(Q,W,H,pp,1,0,3.0,C)
def light(A,c,pp):
    """class energies to linear HDR light with film halation"""
    cols=[Lt.lin(c['lamps'][i]) for i in range(4)]; g=c.get('gain',(1,1,1,1)); H,W=A.shape[:2]
    E=np.zeros((H,W,3),np.float32); B=np.zeros((H,W,3),np.float32); gc=[Lt.lin(x) for x in c.get('glow',c['lamps'])]
    for i in range(4):
        a=np.minimum(A[...,i]*g[i],5); k=cols[i]/cols[i].max(); a=a[...,None]; B+=a*gc[i]/gc[i].max(); w_=smoothstep(.35,1.25,a); E+=a*(k*w_+(.45*k+.55*gc[i]/gc[i].max())*(1-w_))*1.7+np.minimum(a,2.2)**3*(.55*k**.5+.10)*c.get('hot',1.)
    m=B.max(-1); hal=np.maximum(m-.55,0)
    hc=Lt.lin(c['halation']); hl=c.get('halo',1.)
    gl=Lt.soft(B,.07*pp)*.32+Lt.soft(B,.24*pp)*.20+Lt.soft(B,.8*pp)*.15+Lt.soft(B,2.6*pp)*.10
    if pp>=24: gl*=(.80+.40*Lt.noise(W,H,.030*pp,77,2))[...,None]                                       # film grain lives in the glow
    E+=gl*hl+(Lt.soft(hal,.13*pp)*.55+Lt.soft(hal,.42*pp)*.30)[...,None]*hc*hl
    return E
def negative(E,cloth,k=(1.,1.,1.),deep='#0a0d16'):
    """the same exposure as a film negative: each lamp subtracts its own colour from the cloth. White burns to ink, red to cyan, amber to blue."""
    b=hex2rgb(cloth); d=hex2rgb(deep); T=np.exp(-E*np.float32(k)); R=d+(b-d)*T**.8; a=np.clip(((b-R)/(b-d+1e-6)).max(-1),0,1); a[a<.004]=0
    return np.dstack([np.clip((R-b*(1-a[...,None]))/np.maximum(a,1e-4)[...,None],0,1),a]).astype(np.float32)
META=dict(id='walking-tee-00', garment=G, hour='00', name='3:41 AM',
  line='A long exposure of the highway home at 3:41 in the morning, wrapped once around you.',
  story="The shutter stayed open and the cars are gone. What is left is their light: headlights coming up one side of you, taillights going down the other, every trail crossing the side seam without a break. On the back one car leaves the stream and climbs to an exit sign set with glass reflectors. The exit is noon.",
  technique="Water-based digital print on the cut panels before sewing, so the trails meet at the seam. On dark cloth the light sits on a discharge base; on light cloth it is printed as a film negative, in ink. The letters on the sign carry a reflective glass-bead ink and light up in a car's headlights.",
  print="Front and back: edge to edge across one side seam, shoulder to hem. Exit sign 16.6 x 9.9 cm on the upper back.",
  colors=[
    dict(lat='66N', name='Fog Line', garment='#dfe4e6', swatch=['#10131c','#1b8fa0'], neg=1, lamps=['#fff4e2','#ff3020','#ff9a1e','#ffffff'], halation='#ff4a1c', halo=.55, gain=(1.7,1.9,1.4,1.4), signk=2.6, sign=['#00a85c','#f4f4ea','#fffbe6']),
    dict(lat='23N', name='Film Base', garment='#dd8c45', swatch=['#1a1030','#7a0f2a'], neg=1, lamps=['#ffffff','#38ffff','#ff9a1e','#ffffff'], halation='#7ab0c0', halo=.4, gain=(1.9,2.,1.5,1.5), deep='#140f26', sign_pos=1, signglow=.6, sign=['#6a0d22','#ffe9c8','#fff6e0']),
    dict(lat='0', name='Hi-Vis', garment='#d9ee1e', swatch=['#0b0d10','#e8261c'], neg=1, lamps=['#ffffff','#2effff','#ffffff','#ffffff'], halation='#208080', halo=.45, gain=(2.1,1.8,1.5,1.5), deep='#0a0c10', sign_pos=1, signglow=.6, sign=['#1c2022','#dcf01c','#fbffd0']),
    dict(lat='23S', name='Sodium Vapor', garment='#3a2a20', swatch=['#ffb347','#ff6a14'], lamps=['#ffd08a','#ff5a10','#ff9a1e','#fff0c8'], glow=['#ff9a3a','#ff5a10','#ff9a1e','#ffb860'], halation='#ff5a10', sign=['#7a4a12','#ffe2ac','#ffd98a']),
    dict(lat='66S', name='Lights Out', garment='#0b0b0e', swatch=['#fff4e0','#ff2618'], lamps=['#fff0d8','#ff2012','#ff8a10','#ffd48a'], glow=['#ff9d62','#ff2012','#ff8a10','#ffa840'], halation='#ff3a12', sign=['#00603a','#f4f4ea','#fff6dc'])])
def art(panel,c,pp):
    A=field(panel,pp); H,W=A.shape[:2]; X=(np.arange(W)+.5)/pp
    A*=(smoothstep(19.4,20.6,X) if panel=='front' else 1-smoothstep(82.4,83.6,X)).astype(np.float32)[None,:,None]     # the right sleeve stays dark
    E=light(A,c,pp); del A; E*=(smoothstep(17.,20.6,X) if panel=='front' else 1-smoothstep(82.4,86.,X)).astype(np.float32)[None,:,None]; sg=None
    if panel=='back':
        S,m=sign_light(c,pp); h,w=m.shape; x0,y0=int(round(SIGN[0]*pp-w/2)),int(round((SIGN[1])*pp-h/2)); sl=(slice(y0,y0+h),slice(x0,x0+w)); g=np.zeros((H,W,3),np.float32); g[sl]=S*m[...,None]; E+=(Lt.soft(g,.5*pp)*.16+Lt.soft(g,1.9*pp)*.16)*c.get('signglow',1.)
    if c.get('neg'):
        out=negative(E,c['garment'],deep=c.get('deep','#0a0d16'))
        if panel=='back' and c.get('sign_pos'): out[sl]=over(out[sl].copy(),np.dstack([(1-np.exp(-S*1.35))**.4545,m]).astype(np.float32))
        elif panel=='back': R=negative(S*c.get('signk',1.6),c['garment'],deep=c.get('deep','#0a0d16')); b=hex2rgb(c['garment']); R=R[...,:3]*R[...,3:]+b*(1-R[...,3:]); out[sl]=over(out[sl].copy(),np.dstack([R,m]).astype(np.float32))
    else:
        out=Lt.emit(E,c['garment'])
        if panel=='back': R=(1-np.exp(-S*1.35))**.4545; out[sl]=over(out[sl].copy(),np.dstack([R,m]).astype(np.float32))
    return np.clip(out,0,1)
