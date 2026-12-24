"""The foulard: one 38.5 x 30 cm repeat plus a hem border, drawn as flat separations at 120 px/cm. 0 ground 1 tone 2 light 3 colour A 4 colour B 5 dark 6 accent"""
import numpy as np, cv2, os, functools, hashlib
from scipy.spatial import cKDTree
Q=120; TW,TH=38.5,30.; HERE=os.path.dirname(os.path.abspath(__file__)); tau=2*np.pi
GR,TN,LT,A,B,DK,AC=range(7)
def pol(x,y,r,a): a=np.radians(a); return np.stack([x+r*np.sin(a),y-r*np.cos(a)],-1)
def circ(x,y,r,n=None): n=n or int(24+r*60); return pol(x,y,r,np.linspace(0,360,n,endpoint=False))
def sector(x,y,r0,r1,a0,a1,n=16): a=np.linspace(a0,a1,n); return np.r_[pol(x,y,r1,a),pol(x,y,r0,a[::-1])]
def rot(p,deg,x=0,y=0,s=1.): a=np.radians(deg); c,q=np.cos(a),np.sin(a); p=np.asarray(p,float)*s; return np.c_[p[:,0]*c-p[:,1]*q+x,p[:,0]*q+p[:,1]*c+y]
def box(w,h,r=.1): 
    r=min(r,w/2,h/2); o=[]
    for cx,cy,a in ((w/2-r,-h/2+r,0),(w/2-r,h/2-r,90),(-w/2+r,h/2-r,180),(-w/2+r,-h/2+r,270)): o.append(pol(cx,cy,r,np.linspace(a,a+90,7)))
    return np.concatenate(o)
def spline(P,n=40):
    P=np.asarray(P,float); P=np.r_[[2*P[0]-P[1]],P,[2*P[-1]-P[-2]]]; o=[]; t=np.linspace(0,1,n,endpoint=False)[:,None]
    for i in range(1,len(P)-2): a,b,c,d=P[i-1:i+3]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.r_[np.concatenate(o),P[-2:-1]]
def band(c,w0,w1):
    d=np.gradient(c,axis=0); n=np.c_[-d[:,1],d[:,0]]/np.maximum(np.hypot(*d.T),1e-9)[:,None]; w0=np.broadcast_to(np.asarray(w0,float),len(c))[:,None]; w1=np.broadcast_to(np.asarray(w1,float),len(c))[:,None]; return np.r_[c+n*w0,(c+n*w1)[::-1]]
def walk(c,step):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; u=np.arange(step/2,d[-1],step); p=np.c_[np.interp(u,d,c[:,0]),np.interp(u,d,c[:,1])]; g=np.gradient(c,axis=0); a=np.unwrap(np.arctan2(g[:,1],g[:,0])); return p,np.degrees(np.interp(u,d,a)),u/d[-1]
class Tile:
    def __init__(s,w=TW,h=TH): s.w,s.h=w,h; s.W,s.H=int(round(w*Q)),int(round(h*Q)); s.a=np.zeros((s.H,s.W),np.uint8)
    def f(s,p,col):
        q=np.asarray(p)*Q; lo,hi=q.min(0),q.max(0)
        for i in range(int(np.floor(-hi[0]/s.W)),int(np.ceil((s.W-lo[0])/s.W))+1):
            for j in range(int(np.floor(-hi[1]/s.H)),int(np.ceil((s.H-lo[1])/s.H))+1):
                if hi[0]+i*s.W<0 or lo[0]+i*s.W>s.W or hi[1]+j*s.H<0 or lo[1]+j*s.H>s.H: continue
                cv2.fillPoly(s.a,[np.round((q+[i*s.W,j*s.H])*16).astype(np.int32)],int(col),cv2.LINE_8,4)
    def line(s,c,w,col): s.f(band(np.asarray(c,float),-w/2,w/2),col)
    def paste(s,im,x,y):
        """im: int8 index picture, -1 = nothing; x,y cm of its top left corner"""
        yy,xx=np.nonzero(im>=0); s.a[(yy+int(round(y*Q)))%s.H,(xx+int(round(x*Q)))%s.W]=im[yy,xx]
# ------------------------------------------------------------------ hardware
def knob(T,x,y,r,a,cap=A,ring=LT,n=11,petal=True):
    """a mixer knob that thinks it is a flower: its scale is the petals"""
    if petal:
        for i in range(n):
            t=-135+270*i/(n-1); q=pol(x,y,r*.80,t); T.f(rot(np.c_[r*.135*np.sin(np.linspace(0,tau,20)),-r*.21*np.cos(np.linspace(0,tau,20))],t,*q),AC if i>=n-2 else ring)
        k=r*.55
    else: k=r
    T.f(circ(x,y,k),DK); m=14 if k>.45 else 10; e=np.linspace(0,tau,m*8,endpoint=False); rr=k*.88+k*.05*np.sign(np.sin(e*m)); T.f(np.c_[x+rr*np.sin(e),y-rr*np.cos(e)],cap); T.f(circ(x,y,k*.62),DK); T.f(circ(x,y,k*.52),cap); T.f(rot([[-k*.10,-k*.05],[k*.10,-k*.05],[k*.09,-k*.84],[-k*.09,-k*.84]],a,x,y),LT)
def socket(T,x,y,r,col=LT):
    T.f(circ(x,y,r),col); T.f(circ(x,y,r*.68),DK); T.f(circ(x,y,r*.30),col)
def vu(T,x,y,w,a=0,face=LT,rim=A,lit=False):
    """VU meter as palmette. the needle stands at five to midnight, one breath from the red"""
    R=lambda p: rot(p,a,x,y,w/4.); f=lambda p,c: T.f(R(p),c)
    arch=lambda r,b: np.r_[pol(0,0,r,np.linspace(-90,90,50)),pol(r-.35,b-.35,.35,np.linspace(90,180,8)),pol(-r+.35,b-.35,.35,np.linspace(180,270,8))]
    f(arch(2.16,1.0),DK); f(arch(2.0,.84),rim); f(arch(1.72,.56),DK); f(arch(1.62,.46),face)
    f(sector(0,0,1.22,1.30,-62,34,30),DK); f(sector(0,0,1.14,1.38,34,64,16),AC)
    for i in range(12): t=-62+126*i/11; L=.22 if i%3 else .32; f(sector(0,0,1.22,1.30+L*.6,t-1.6,t+1.6,3),DK if t<34 else AC)
    f(rot([[-.075,0],[.075,0],[.035,-1.46],[-.035,-1.46]],-30),DK); f(pol(0,0,.42,np.linspace(-90,90,20)),DK); f(np.array([[-1.2,.02],[1.2,.02],[1.2,.14],[-1.2,.14]]),DK)
    for i in range(5): f(circ(-.8+i*.4,.68,.075),LT if i<4 else AC)
def fader(T,x,y,L,a,pos,cap=B,ticks=True):
    R=lambda p: rot(p,a,x,y); w=L*.17
    if ticks:
        for i in range(9): t=-L*.42+L*.84*i/8; o=w*(1.7 if i%4==0 else 1.35); T.f(R([[-o,t-.03],[-w*.75,t-.03],[-w*.75,t+.03],[-o,t+.03]]),LT); T.f(R([[w*.75,t-.03],[o,t-.03],[o,t+.03],[w*.75,t+.03]]),LT)
    T.f(R(box(w*.62,L,.2)),DK); T.f(R(box(w*.24,L*.92,.1)),LT); y0=L*(.40-.8*pos); T.f(R(box(w*1.9,L*.26,.09)+[0,y0]),DK); T.f(R(box(w*1.62,L*.21,.07)+[0,y0]),cap); T.f(R(box(w*1.62,L*.04,.01)+[0,y0]),LT)
def cable(T,c,w=.36,col=A,plug=True,twist=True):
    c=np.asarray(c); T.line(c,w+.2,DK); T.line(c,w,col)
    if twist:
        p,a,u=walk(c,w*.62)
        for q,b in zip(p,a): T.f(rot([[-w*.16,-w*.40],[w*.06,-w*.40],[w*.18,w*.40],[-w*.04,w*.40]],b,*q),LT)
    if plug:
        d=c[-1]-c[-6]; a=np.degrees(np.arctan2(d[1],d[0]))+90; k=w/.36; R=lambda p: rot(np.asarray(p,float)*k,a,*c[-1])
        T.f(R(box(.62,1.25,.12)+[0,-.55]),DK); T.f(R(box(.44,1.07,.08)+[0,-.55]),AC); T.f(R(box(.44,.10,.0)+[0,-.3]),DK); T.f(R(box(.44,.10,.0)+[0,-.52]),DK)
        T.f(R(np.array([[-.2,-1.1],[-.2,-2.0],[-.13,-2.1],[-.18,-2.28],[0,-2.56],[.18,-2.28],[.13,-2.1],[.2,-2.0],[.2,-1.1]])),DK); T.f(R(np.array([[-.10,-1.2],[-.10,-2.02],[-.05,-2.12],[-.08,-2.26],[0,-2.42],[.08,-2.26],[.05,-2.12],[.10,-2.02],[.10,-1.2]])),LT); T.f(R(box(.3,.07,0)+[0,-1.62]),DK)
# ------------------------------------------------------------------ the drop
def drop(spine,rad,n=260):
    """union of circles running up a curling spine: rho is 1 on the skin and 0 on the spine, so every inner contour is the same drop again"""
    c=spline(spine,80); d=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; u=np.linspace(0,1,n); c=np.c_[np.interp(u*d[-1],d,c[:,0]),np.interp(u*d[-1],d,c[:,1])]; k_=np.hanning(61); k_/=k_.sum(); c=np.c_[[np.convolve(np.r_[2*c[0,i]-c[30:0:-1,i],c[:,i],2*c[-1,i]-c[-2:-32:-1,i]],k_,'valid') for i in (0,1)]].T; r=rad(u); lo=(c-r[:,None]).min(0)-1.2; hi=(c+r[:,None]).max(0)+1.2; W,H=np.ceil((hi-lo)*Q).astype(int); q=Q/8; w,h=int(np.ceil(W/8))+1,int(np.ceil(H/8))+1
    X,Y=np.meshgrid((np.arange(w)*8+3.5)/Q+lo[0],(np.arange(h)*8+3.5)/Q+lo[1]); rho=np.full(X.shape,9.); sd=np.full(X.shape,99.); 
    for (cx,cy),rr in zip(c,r): dd=np.hypot(X-cx,Y-cy); rho=np.minimum(rho,dd/rr); sd=np.minimum(sd,dd-rr)
    up=lambda a: cv2.resize(a.astype(np.float32),(w*8,h*8),interpolation=cv2.INTER_CUBIC)[:H,:W]; rho,sd=up(rho),up(sd)
    k=max(cv2.findContours((sd<0).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0],key=len)[:,0].astype(float); tip=(c[-1]-lo)*Q; k=np.roll(k,-np.argmin(np.hypot(*(k-tip).T)),0); hw=np.hanning(143); hw/=hw.sum(); k=np.c_[[np.convolve(np.r_[k[-71:,i],k[:,i],k[:71,i]],hw,'valid') for i in (0,1)]].T; e_=np.r_[0,np.cumsum(np.hypot(*np.diff(k,axis=0).T))]; k=np.c_[[np.interp(np.arange(0,e_[-1],.25),e_,k[:,i]) for i in (0,1)]].T; s=np.r_[0,np.cumsum(np.hypot(*np.diff(k,axis=0).T))]/Q
    z=(sd<.9)&(rho>.45); yy,xx=np.nonzero(z); _,j=cKDTree(k).query(np.c_[xx,yy]); S=np.zeros_like(sd); S[z]=s[j]; return dict(lo=lo,rho=rho,sd=sd,S=S,L=s[-1],c=c,r=r,X=(np.arange(W)+.5)/Q+lo[0],Y=((np.arange(H)+.5)/Q+lo[1]))
def audio(n,seed):
    """a take: phrases, breaths, one loud chorus. values .12-1"""
    r=np.random.default_rng(seed); t=np.arange(n)/n; e=.35+.3*np.sin(t*tau*3+seed)**2+.45*np.exp(-((t-.5)/.16)**2); return np.clip(e*(.35+.9*r.random(n)),.13,1)
def skin(d,cols,seed,bar=.27,halo=True):
    """the outer courses of a drop. cols: dict of colours"""
    rho,sd,S,L=d['rho'],d['sd'],d['S'],d['L']; im=np.full(rho.shape,-1,np.int8)
    if halo:
        n=int(L/.62); f=(S*n/L)%1-.5; g=np.hypot(f*L/n,sd-.50); im[(sd<.8)&(g<.20)]=cols['bead']; im[(sd<.8)&(g<.085)]=DK
    im[sd<.17]=DK; im[sd<0]=cols['line']
    a0,a1=.955,.775; im[rho<a0]=cols['wave_bg']; n=int(L/bar); i=np.floor(S*n/L).astype(int)%n; f=(S*n/L)%1-.5; am=audio(n,seed)[i]*.47*(a0-a1); mid=(a0+a1)/2; z=(np.abs(f)<.33)&(np.abs(rho-mid)<am)&(rho<a0)&(rho>a1); im[z]=cols['wave']; im[z&(np.abs(rho-mid)<am*.38)]=cols['core']
    im[rho<a1]=cols['line']; im[rho<a1-.03]=cols['band']; n=int(L*.82/.46); f=(S*n/L)%1-.5; g=np.hypot(f*L/n*.86,(rho-.70)*float(d['r'].max())); im[(g<.135)&(rho<a1-.03)&(rho>.655)]=cols['bead2']; im[rho<.655]=cols['line']; im[rho<.632]=cols['field']; im[rho<.585]=cols['line']; im[rho<.565]=cols['field']; return im
def beads(T,d,u0,u1,k,draw):
    s,r=d['c'],d['r']; L=np.r_[0,np.cumsum(np.hypot(*np.diff(s,axis=0).T))]; t=u0*L[-1]
    while t<u1*L[-1]:
        i=int(np.argmin(np.abs(L-t))); R=r[i]*k; draw(*s[i],R); t+=R*1.0+.16+r[min(i+int(R/L[-1]*len(s)),len(s)-1)]*k
def grooves(T,x,y,R,lab,seed=1,shine=(-52,128)):
    T.f(circ(x,y,R+.12),LT); T.f(circ(x,y,R),DK); r=R-.2; k=0; rs=np.random.default_rng(seed); gaps={7,8,15,16,22}
    while r>R*.40:
        if k not in gaps: T.f(circ(x,y,r+.028),B if k%6 else LT); T.f(circ(x,y,r-.028),DK)
        r-=.135; k+=1
    for a in shine:
        for i,rr in enumerate(np.arange(R*.43,R-.18,.135)): w=11*(.55+.45*np.sin(i*.9+a)); T.f(sector(x,y,rr,rr+.085,a-w,a+w,12),LT)
    l=R*.36; T.f(circ(x,y,l+.1),DK); T.f(circ(x,y,l),lab); T.f(circ(x,y,l*.86),DK); T.f(circ(x,y,l*.81),lab)
    for h in range(12): T.f(sector(x,y,l*.58,l*.74,h*30-(6 if h==0 else 3),h*30+(6 if h==0 else 3),4),LT)
    T.f(circ(x,y,l*.36),LT); T.f(circ(x,y,l*.28),lab); T.f(circ(x,y,l*.11),DK)
def turntable(T,x,y,sc,fl,seed=3):
    """the big one: bulb = platter, curl = tonearm"""
    sp=np.array([(0,5.2),(.1,1.6),(-1.0,-2.6),(-2.0,-6.4),(-.6,-10.2),(3.0,-11.4),(5.4,-9.4)])*[fl,1]*sc+[x,y]; rad=lambda u: sc*7.6*np.clip(1-u**1.25,0,1)**.92*(1-.10*np.sin(np.pi*u))+.12
    d=drop(sp,rad); im=skin(d,dict(line=LT,wave_bg=DK,wave=A,core=LT,band=B,bead2=LT,field=A,bead=LT),seed); T.paste(im,*d['lo'])
    c=sp[0]; R=sc*4.55; grooves(T,c[0],c[1],R,AC,seed)
    # tail: a row of channel lights climbing the spine, then the arm lies over everything
    s=d['c']; r=d['r']; 
    def lamp(x,y,k): T.f(circ(x,y,k),DK); T.f(circ(x,y,k*.86),LT); T.f(circ(x,y,k*.66),DK); T.f(circ(x,y,k*.54),AC); T.f(circ(x,y,k*.20),DK)
    beads(T,d,.53,.93,.40,lamp)
    i=int(.41*(len(s)-1)); pv=s[i]+np.array([1.0*fl,.35])*sc; e=c+np.array([1.7*fl,-1.55])*sc; arm=spline([pv+np.array([.1*fl,-1.3])*sc,pv,pv+np.array([.75*fl,2.0])*sc,pv+np.array([1.05*fl,3.9])*sc,e+np.array([.42*fl,-1.1])*sc,e])
    T.f(circ(*pv,.98*sc),DK); T.f(circ(*pv,.82*sc),LT); T.f(circ(*pv,.62*sc),DK); T.line(arm,.50*sc,DK); T.line(arm,.27*sc,LT); T.f(circ(*pv,.40*sc),AC)
    q=arm[0]-arm[4]; T.f(rot(box(.78,1.05,.12)*sc,np.degrees(np.arctan2(q[1],q[0]))+90,*arm[0]),DK); T.f(rot(box(.54,.8,.08)*sc,np.degrees(np.arctan2(q[1],q[0]))+90,*arm[0]),LT)
    q=arm[-1]-arm[-5]; a=np.degrees(np.arctan2(q[1],q[0]))+90; T.f(rot(np.array([[-.38,.3],[.38,.3],[.34,-.95],[-.34,-.95]])*sc,a,*arm[-1]),DK); T.f(rot(np.array([[-.24,.16],[.24,.16],[.21,-.80],[-.21,-.80]])*sc,a,*arm[-1]),AC)
    return d
def speaker(T,x,y,sc,fl,seed=5,up=1):
    sp=np.array([(0,4.6),(0,1.4),(-.9,-2.2),(-1.2,-5.4),(.6,-8.2),(3.6,-8.4),(4.9,-6.3)])*[fl,up]*sc+[x,y]; rad=lambda u: sc*6.5*np.clip(1-u**1.25,0,1)**.92*(1-.10*np.sin(np.pi*u))+.12
    d=drop(sp,rad); im=skin(d,dict(line=LT,wave_bg=A,wave=LT,core=DK,band=DK,bead2=AC,field=B,bead=A),seed); T.paste(im,*d['lo']); c=sp[0]; R=sc*3.75
    T.f(circ(*c,R+.12),DK); T.f(circ(*c,R),LT)
    for i in range(8): q=pol(*c,R*.905,i*45+22.5); T.f(circ(*q,R*.055),DK)
    T.f(circ(*c,R*.83),DK); n=24; e=np.linspace(0,tau,n*20,endpoint=False); rr=R*(.755+.035*np.sin(e*n)); T.f(np.c_[c[0]+rr*np.sin(e),c[1]-rr*np.cos(e)],A); T.f(circ(*c,R*.66),DK)
    for i in range(36): T.f(sector(*c,R*.30,R*.63,i*10-2.6,i*10+2.6,4),LT if i%3 else AC)
    T.f(circ(*c,R*.33),DK); T.f(circ(*c,R*.29),A)
    for k_,cc in ((.23,DK),(.20,LT),(.13,DK),(.10,AC)): T.f(circ(*c,R*k_),cc)
    s=d['c']; r=d['r']
    def tw(x,y,k): T.f(circ(x,y,k),DK); T.f(circ(x,y,k*.86),LT); T.f(circ(x,y,k*.64),DK); T.f(circ(x,y,k*.50),AC); T.f(circ(x,y,k*.20),LT)
    beads(T,d,.45,.93,.44,tw)
    return d
def small(T,x,y,sc,a,fl,seed):
    """a seed: waveform outside, one knob inside"""
    sp=rot(np.array([(0,2.6),(0,.8),(-.5,-1.2),(-.5,-2.9),(.8,-4.1),(2.2,-3.6)])*[fl,1]*sc,a,x,y); rad=lambda u: sc*3.0*np.clip(1-u**1.2,0,1)**.9+.08; d=drop(sp,rad); rho,sd,S,L=d['rho'],d['sd'],d['S'],d['L']; im=np.full(rho.shape,-1,np.int8); im[sd<.15]=DK; im[sd<0]=LT; im[rho<.92]=B if seed%2 else A; n=int(L/.26); i=np.floor(S*n/L).astype(int)%n; f=(S*n/L)%1-.5; am=audio(n,seed)[i]; z=(np.abs(f)<.30)&(rho<.92)&(rho>.92-.30*am); im[z]=LT; im[rho<.60]=DK; im[rho<.55]=A if seed%2 else B; T.paste(im,*d['lo']); knob(T,*sp[0],1.42*sc,-30,AC,LT,petal=True); s=d['c']; r=d['r']
    for u in (.55,.70,.82): i=int(u*(len(s)-1)); T.f(circ(*s[i],r[i]*.30),LT)
    return d
def fill(T,least=.12,gap=.20,seed=2,on=0,mask=None,big=9.):
    """whatever cloth is left gets knobs, sockets and lights, largest hole first"""
    r=np.random.default_rng(seed); k=6; n=0
    while n<700:
        m=(T.a[k//2::k,k//2::k]==on).astype(np.uint8)
        if mask is not None: m&=mask[k//2::k,k//2::k]
        p=int(3*Q/k); m=np.pad(m,p,mode='wrap'); D=cv2.distanceTransform(m,cv2.DIST_L2,5)[p:-p,p:-p]*k/Q; j=int(np.argmax(D)); y,x=np.unravel_index(j,D.shape); R=D[y,x]-gap; x=(x*k+k/2)/Q; y=(y*k+k/2)/Q; n+=1
        if R<least: break
        if on: R=min(R,big)
        if on: T.f(circ(x,y,R),DK if n%3 else LT); continue
        if R>1.0: R=min(R,1.75); knob(T,x,y,R,float(r.choice([-120,-60,-30,30,75])),[A,B][n%2])
        elif R>.55: knob(T,x,y,min(R,.95),-30,[B,A][n%2],[A,B,LT,AC,A,B][n%6]) if n%4 else socket(T,x,y,min(R,.6))
        elif R>.32: socket(T,x,y,R*.9,[A,B,AC][n%3])
        else: T.f(circ(x,y,min(R,.17)),[B,A,A,AC,LT][n%5])
def main_tile():
    T=Tile(); d1=turntable(T,18.6,15.9,1.0,1); d2=speaker(T,3.0,3.3,.80,-1,up=1)
    for d in (d1,d2):   # the drops are planted too: small lights between the arm and the wall
        k=np.zeros_like(T.a); yy,xx=np.nonzero(d['rho']<.565); k[(yy+int(round(d['lo'][1]*Q)))%T.H,(xx+int(round(d['lo'][0]*Q)))%T.W]=1; fill(T,.15,.30,5,on=A if d is d1 else B,mask=k,big=.24)
    c=spline([(24.0,6.4),(25.6,8.4),(27.4,8.0),(27.8,5.6),(26.2,3.6),(24.4,1.2),(25.4,-1.8)]); cable(T,c,.36,B)
    c=spline([(37.55,28.4),(36.3,29.9),(34.5,29.0),(34.7,26.0),(36.1,23.4),(35.6,20.6)]); cable(T,c,.36,A)
    small(T,32.6,9.0,1.12,172,1,6); small(T,31.6,20.4,.84,-14,-1,3); small(T,6.0,20.9,.80,-24,1,3)
    vu(T,30.2,26.9,4.3,10); vu(T,5.4,15.6,3.9,-12); fader(T,28.0,14.0,3.2,22,.72); fader(T,36.6,17.0,3.0,-10,.45,A)
    fill(T); return T.a
def border_tile():
    """meter bridge: rope of cable, meters and knobs in alternation, the last take of the night along the bottom"""
    U=7.7; T=Tile(U,10.5); W=U
    T.f([[-1,0],[W+1,0],[W+1,10.5],[-1,10.5]],DK)
    for y0,y1,c in ((.0,.22,LT),(.40,1.35,A),(1.53,1.68,LT),(1.9,6.75,B),(6.97,7.12,LT),(9.75,9.9,LT),(10.1,10.5,A)): T.f([[-1,y0],[W+1,y0],[W+1,y1],[-1,y1]],c)
    n=11
    for i in range(n): x=(i+.5)*W/n; T.f([[x-.26,.46],[x-.02,.46],[x+.26,1.29],[x+.02,1.29]],LT)
    vu(T,W*.5,4.85,4.9); knob(T,0,4.35,1.35,-30,A,LT)
    for sx in (-1,1): socket(T,sx*1.02,2.5,.24); socket(T,sx*1.02,6.2,.24)
    n=28; am=audio(n,8)
    for i in range(n): x=(i+.5)*W/n; h=1.12*am[i]; T.f([[x-.088,8.43-h],[x+.088,8.43-h],[x+.088,8.43+h],[x-.088,8.43+h]],LT if i%7 else AC); T.f([[x-.088,8.43-h*.36],[x+.088,8.43-h*.36],[x+.088,8.43+h*.36],[x-.088,8.43+h*.36]],A)
    return T.a
@functools.lru_cache(2)
def tiles():
    key=hashlib.md5(open(__file__).read().split('# ---- CLOTH')[0].encode()).hexdigest()[:10]; f=f'{HERE}/cache/tile_{key}.npz'
    if os.path.exists(f): z=np.load(f); return z['m'],z['b']
    m,b=main_tile(),border_tile(); np.savez_compressed(f,m=m,b=b); return m,b
# ---- CLOTH
def level(t,pp):
    """tile separations at about pp px/cm, one plane per silk, antialiased"""
    h,w=t.shape; k=min(1.,pp/Q); W,H=int(np.ceil(w*k)),int(np.ceil(h*k)); return [cv2.resize((t==i).astype(np.float32),(W,H),interpolation=cv2.INTER_AREA) for i in range(7)] if k<1 else [(t==i).astype(np.float32) for i in range(7)]
_LV={}
def dye(t,pal,W,H,pp,x0=0.,y0=0.):
    """colour the separations and lay them on a W x H canvas, wrapping"""
    h,w=t.shape; key=(w,round(pp,3)); P=_LV.get(key)
    if P is None:
        P=level(t,pp)
        if pp<=32: _LV[key]=P
    im=np.zeros(P[0].shape+(3,),np.float32)
    for i in range(7): im+=P[i][...,None]*pal[i]**1.5
    b,a=im.shape[:2]; mx=(((np.arange(W)+.5)/pp-x0)*Q/w*a-.5)%a; my=(((np.arange(H)+.5)/pp-y0)*Q/h*b-.5)%b; im=im**(2.2/1.5); im=np.pad(im,((0,1),(0,1),(0,0)),mode='wrap'); mx,my=np.meshgrid(mx.astype(np.float32),my.astype(np.float32)); return cv2.remap(im,mx,my,cv2.INTER_LINEAR)
