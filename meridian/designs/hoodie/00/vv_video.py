"""From light to a phone's idea of it: relight, haze, beams, overexposure, lens ghost, sharpening, noise and real block compression."""
import numpy as np, cv2, os, hashlib
HERE=os.path.dirname(os.path.abspath(__file__))
B=lambda a,s: cv2.GaussianBlur(a,(0,0),float(s))
def lin(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16)/255 for i in (0,2,4)],np.float32)**2.2
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def fbm(w,h,s,seed,o=4):
    g=np.random.default_rng(seed); r=np.zeros((h,w),np.float32); A=1.
    for i in range(o): q=max(s/2**i,2.); n=g.random((int(h/q)+3,int(w/q)+3)).astype(np.float32); r+=A*cv2.resize(n,(w,h),interpolation=cv2.INTER_CUBIC); A*=.5
    return (r-r.min())/(r.max()-r.min())
def frame(look,SRC='vv',screens=None):
    z=dict(np.load(f'{HERE}/cache/{SRC}.npz')); bg=np.clip((z['z']>50).astype(np.float32),0,1)[...,None]; z.update({n:np.maximum(z[n]-.050*bg-.018*(1-bg),0) for n in ('key','a','b','phone')}); pt=np.load(f'{HERE}/cache/{SRC}_pts.npz'); H,W=z['key'].shape[:2]; yy,xx=np.mgrid[0:H,0:W].astype(np.float32); k=W/540.; Z=np.minimum(z['z'],60.); P=lambda p: np.array([p[0]*W,(1-p[1])*H],np.float32)
    ca,cb,ck,ch=[lin(look[n]) for n in ('a','b','key','haze')]; S=P(pt['star'][1]); far=smooth(9.75,10.1,Z); T=np.array([P(p) for p in pt['truss']]); R=np.array([P(p) for p in pt['ring']])
    nr=smooth(1.2,4.2,Z)[...,None]*.74+.26; crowd=nr*(z['key']*ck*look.get('wk',2.4)+z['a']*ca*look.get('wa',1.5)+z['b']*cb*look.get('wb',1.5))+z['phone']*3.0
    top=(yy<T[:,1].max()+22*k)[...,None]; lamps=np.minimum(z['lamps'],60)/60; E=crowd+lamps*top*(ca+cb)*7+lamps*(~top)*lin(look['ring'])*look.get('wr',12.)
    # smoke, lit from the stage; and the beams in it
    r=np.hypot(xx-S[0],(yy-S[1])*.85)/W; n=fbm(W,H,170*k,4); n2=fbm(W,H,60*k,9); smoke=(.55+.9*n)*(.8+.4*n2); hz=ch*(look.get('fog',.07)*2.1*(.35/(r+.16))**1.15*smoke)[...,None]
    beams=np.zeros((H,W,3),np.float32); g=np.random.default_rng(5)
    def beam(s,ang,wd,col,p,L=1.7):
        d=np.array([np.sin(ang),np.cos(ang)]); u=(xx-s[0])*d[0]+(yy-s[1])*d[1]; v=np.abs((xx-s[0])*d[1]-(yy-s[1])*d[0]); w=(3.*k+np.maximum(u,0)*wd); e=np.exp(-(v/w)**2*1.6)+.35*np.exp(-(v/w*2.6)**2); return col*(p*(u>0)*e*(9*k/(w+7*k))**.75*np.exp(-np.maximum(u,0)/(L*W))*(.55+.75*n2)*(.6+.6*n))[...,None]
    for i,s in enumerate(T): t=i-(len(T)-1)/2; beams+=beam(s,-t*.085+.02*((i%2)*2-1),.050,ca if i%2 else cb,look.get('beam',1.)*1.9)
    for j,t in enumerate(np.linspace(-1,1,look.get('fan',7))): beams+=beam((S[0]+t*W*.62,S[1]+30*k),np.pi-t*look.get('open',.66),.030,cb if j%2 else ca,look.get('beam',1.)*2.0,2.4)
    air=1-np.exp(-Z/look.get('air',30.)); E=E*(1-far*look.get('veil',0.))[...,None]+(hz+beams)*(far+(1-far)*air*.8)[...,None]
    st=np.minimum(z['star'],40)/40; E+=st*lin(look['star'])*look.get('ws',26.); 
    if screens is not None:
        m=np.clip(z['screen'].mean(-1),0,1)[...,None]; scr=np.zeros((H,W,3),np.float32); h,w=screens.shape[:2]
        for q in pt['phones']:
            d=np.float32([P(p) for p in q]); M=cv2.getPerspectiveTransform(np.float32([[0,h],[w,h],[w,0],[0,0]]),d); 
            if np.linalg.norm(d[1]-d[0])>np.linalg.norm(d[2]-d[1]): pass
            x0,y0=np.maximum(d.min(0)-3,0).astype(int); x1,y1=np.minimum(d.max(0)+3,[W,H]).astype(int)
            if x1<=x0 or y1<=y0: continue
            small=max(np.linalg.norm(d[3]-d[0])/h,.02); s2=B(screens,.45/small) if small<1 else screens; o=cv2.warpPerspective(s2,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT); c=cv2.warpPerspective(np.ones((h,w),np.float32),M,(W,H)); scr=np.where(c[...,None]>.3,o,scr)
        E=E*(1-m)+m*np.clip(scr*look.get('scr',2.6)+.035,0,3.2)
    E*=look.get('ev',.8); hot=np.minimum(E,look.get('clip',30.))
    tn=.25+.75*ch/ch.max(); bl=sum(w*B(hot,s*k)*(1 if s<10 else tn) for s,w in ((2.2,.12),(7,.07),(22,.034),(62,.016),(150,.007)))*look.get('bloom',.42); mel=sum(w*B(st[...,0],q*k)[...,None] for q,w in ((4,16.),(11,9.),(30,7.),(70,3.5)))*lin(look['star'])*look.get('melt',1.); E=E*.88+bl+mel*(.4*far+.6)[...,None]
    sm=cv2.GaussianBlur(B(np.minimum(st*30,3),2*k),(0,0),sigmaX=95*k,sigmaY=.8*k)+.35*cv2.GaussianBlur(np.minimum(lamps*(~top)*30,3),(0,0),sigmaX=38*k,sigmaY=.8*k); E+=sm*look.get('smear',.55)*lin(look['star'])                       # the bright line sensors draw
    C=np.array([W/2,H/2],np.float32); gh=2*C-S; h1=np.maximum(lamps*(~top),0)[...,:1]*3; fl=B(np.repeat(cv2.flip(h1,-1)[...,None] if h1.ndim==2 or h1.shape[-1]!=1 else cv2.flip(h1[...,0],-1)[...,None],3,-1),2.2*k); fl=fl if fl.ndim==3 else fl[...,None]; E+=fl*lin(look.get('ghost','#2bff9a'))*.07
    for rr,cc,q in ((44,'#ff7a3c',.028),(19,'#6a7cff',.05)): c=C+(gh-C)*(.52 if rr>30 else 1.45); d=np.hypot(xx-c[0],yy-c[1])/k; E+=lin(cc)*(q*smooth(rr,rr-5,d)*(.4+.6*smooth(rr*.4,rr,d)))[...,None]*look.get('ghosts',1.)
    I=1-np.exp(-E*1.35); I=np.clip(I*1.06,0,1)**(1/2.2); I=np.clip(I+look.get('con',.10)*np.sin((I-.5)*np.pi)*np.cos((I-.5)*np.pi)*.6,0,1); I=I+look.get('lift',.012)*(1-I)
    return I.astype(np.float32)
def phonecam(I,look,seed=3):
    """what survives the codec"""
    H,W=I.shape[:2]; g=np.random.default_rng(seed); L=I.mean(-1,keepdims=True); I=.72*I+.28*np.roll(np.roll(I,2,1),1,0); I=I+.75*(I-B(I,1.5)); dk=(1-np.clip(L,0,1))**1.5
    I+=B(g.normal(0,1,(H,W,1)).astype(np.float32),.7).reshape(H,W,1)*.050*dk; c=np.stack([cv2.resize(g.normal(0,1,(H//5,W//5)).astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC) for _ in range(3)],-1); I+=(c-c.mean(-1,keepdims=True))*.018*dk
    u=(np.clip(I,0,1)*255).astype(np.uint8)
    for q,(ox,oy) in ((26,(0,0)),(17,(3,5))): t=cv2.imdecode(cv2.imencode('.jpg',np.roll(u,(oy,ox),(0,1))[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,q,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,0x411111])[1],1)[...,::-1]; u=np.roll(t,(-oy,-ox),(0,1)).copy()
    for i in range(46):                                                                       # blocks that never got their update
        x,y=int(g.integers(0,W//16-3))*16,int(g.integers(H//16*.60,H//16-1))*16; w=16*int(g.integers(1,4)); dx,dy=int(g.integers(-7,8)),int(g.integers(-4,5)); X,Y=np.clip(x+dx,0,W-w),np.clip(y+dy,0,H-16); u[y:y+16,x:x+w]=u[Y:Y+16,X:X+w]
    return u.astype(np.float32)/255
def video(lat,look,SRC='vv'):
    f=f'{HERE}/cache/video_{lat}.png'; key=hashlib.md5((open(__file__).read()+repr(sorted(look.items()))+str(os.path.getmtime(f'{HERE}/cache/{SRC}.npz'))).encode()).hexdigest()[:10]; kf=f+'.key'
    if os.path.exists(f) and os.path.exists(kf) and open(kf).read()==key: return cv2.imread(f)[...,::-1].astype(np.float32)/255
    a=frame(look,SRC); I=frame(look,SRC,np.clip(a,0,1)**2.2); I=phonecam(I,look); cv2.imwrite(f,(I[...,::-1]*255).astype(np.uint8)); open(kf,'w').write(key); return I
