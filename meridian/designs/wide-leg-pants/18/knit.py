"""Neutral knit passes for the trousers: every stitch is a real tube, wales bend and courses stretch with the melt.
passes(panel, pp) -> L (light on mid wool, linear), W (HxWx3 coverage of yarns A, B, C; the rest is ground), both float32. Cached."""
import os, numpy as np, cv2, functools
from atelier import thread as T
from atelier.core import rng, noise, smoothstep
import studio as st, melt
G='wide-leg-pants'; SW,SH=3.2,2.55            # stitch, mm
WB=5.4; CREF=.35; HERE=os.path.dirname(os.path.abspath(__file__)); VER='v2'
STRIPES=[(1.75,2.75,0),(3.35,3.85,2)]          # waistband: cuff of a sock. (y0,y1,yarn)
def rs(a,w,h): return cv2.resize(a,(int(w),int(h)),interpolation=cv2.INTER_AREA if w<a.shape[1] else cv2.INTER_LINEAR)
def bil(F,x,y,q):
    x=np.asarray(x,np.float32); y=np.asarray(y,np.float32); sh=x.shape; x=x.ravel(); y=y.ravel(); n=len(x); m=-(-n//4096)*4096; a=np.zeros(m,np.float32); b=a.copy(); a[:n]=x*q-.5; b[:n]=y*q-.5
    o=[cv2.remap(F,a[k:k+4096*20000].reshape(-1,4096),b[k:k+4096*20000].reshape(-1,4096),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).ravel() for k in range(0,m,4096*20000)]; return np.concatenate(o)[:n].reshape(sh)
@functools.lru_cache(4)
def stitches(panel):
    """-> dict of stitch arrays: wale paths sampled in cm, colour index (-1 ground, 0 A, 1 B, 2 C)"""
    q=10; w,h=st.size(G,panel,q); Y,X=np.mgrid[0:h,0:w].astype(np.float32); X=(X+.5)/q; Y=(Y+.5)/q; a,b,s=melt.lozenges(panel,X,Y); S,B=melt.strings(panel)
    s=cv2.GaussianBlur(np.float32(s),(0,0),.55*q); s*=smoothstep(36,52,Y); s=np.float32(s); gx=cv2.Sobel(cv2.GaussianBlur(s,(0,0),.7*q),cv2.CV_32F,1,0,ksize=3)*q/8; dx=np.clip(.75*gx,-.42,.42)        # wales crowd into the necks
    c=80//q; m=np.zeros((h*3,w*3),np.uint8); q3=q*3
    for p in S:
        k=np.clip((p[:,1]-50)/30,0,1); 
        cv2.polylines(m,[np.round(p*q3*16).astype(np.int32)],False,255,int(round(.34*q3)),cv2.LINE_AA,4)
        i=int(np.argmax(p[:,1])); 
        if p[i,1]>58: 
            for r in (.24,.19): cv2.polylines(m,[np.round(p[max(0,i-(26 if r<.2 else 14)):i+(26 if r<.2 else 14)]*q3*16).astype(np.int32)],False,255,int(round(2*r*q3)),cv2.LINE_AA,4)
    for x,y,r,l in B: cv2.line(m,(int(x*q3),int(y*q3)),(int(x*q3),int((y+l)*q3)),255,int(.34*q3),cv2.LINE_AA); cv2.circle(m,(int(x*q3),int((y+l)*q3)),int(r*q3),255,-1,cv2.LINE_AA)
    M=cv2.resize(cv2.blur(m.astype(np.float32)/255,(int(SW/10*q3*.8),int(SH/10*q3*.8))),(w,h),interpolation=cv2.INTER_AREA)
    n=int(75*10/SW)+1; ys=np.arange(WB,110.5,.05,np.float32); out=[]
    for i in range(n):
        x0=(i+.5)*SW/10; xx=np.full_like(ys,x0); sx=bil(s,xx,ys,q).ravel(); d=np.cumsum(.05*10/(SH*(1+1.9*sx))); d-=d[0]; J=np.arange(int(d[-1])-1); cy=np.interp(J+.5,d,ys)
        out.append((i,ys,d,cy,x0))
    I=np.concatenate([np.full(len(o[3]),o[0]) for o in out]); Jj=np.concatenate([np.arange(len(o[3])) for o in out]); D=np.stack([o[2] for o in out]); cy=np.concatenate([o[3] for o in out]); x0=(I+.5)*SW/10; cx=x0+bil(dx,x0,cy,q).ravel()
    fa=bil(a,cx,cy,q).ravel(); fb=bil(b,cx,cy,q).ravel(); fm=bil(M,cx,cy,q).ravel(); idx=np.where(fm>.50,2,np.where(fb>0,1,np.where(fa>0,0,-1)))
    return dict(I=I,J=Jj,D=D,ys=ys,cx=cx,cy=cy,idx=idx,dx=dx,s=s,q=q)
def _finish(s,ao,cast,reach,soft=1.):
    Z=s.Z; occ=np.zeros_like(Z); L=T._L
    for sg,q0 in ao: p=sg*s.mm; q=T._gblur(Z,p)-Z; q*=q0/(p*1.1); np.clip(q,0,q0,out=q); occ+=q
    hyp=np.hypot(L[0],L[1]); sh=T._cast(Z,L[0]/hyp,L[1]/hyp,L[2]/hyp,max(3.,reach*s.mm),16,soft); sh=cv2.GaussianBlur(sh,(0,0),max(.5,.06*s.mm)); return np.exp(-(1.15*occ-np.log(np.maximum(1-cast*sh,.05)))*.86)
def _tubes(tb,mm,y0,cols):
    P=[]
    for (p,r,c,g,ph,sf),col in zip(tb,cols): P.append((p,r,np.broadcast_to(np.asarray(col,np.float32),(len(p),3)),g,ph,sf))
    t=T._Tubes(); t.b=P; return t
def _render(stg,tubes_fn,hair,ao,cast,reach,floor):
    """one rasterisation: red = light on mid wool, green/blue = which yarn"""
    s=T._Stage(stg[0],stg[1],stg[2],ss=stg[3]); s.A[:]=1; tb,base=tubes_fn(s); s.RGB[...,0]=base; s.Z[:]=floor*s.mm; s.draw(tb,'wool')
    if hair:
        g=rng(5); a=np.concatenate([b[0].reshape(-1,3) for b in tb.b]); c=np.concatenate([np.repeat(b[2],b[0].shape[1],0) for b in tb.b]); n=int(hair*len(a)/10); q=g.integers(0,len(a),n); o=g.normal(size=(n,2))*.4*s.mm
        s.hairs(a[q,0]+o[:,0],a[q,1]+o[:,1],a[q,2]+.8*s.mm,c[q]*1.1,1.7,.24,1.9,3)
    f=_finish(s,ao,cast,reach); R=np.maximum(s.RGB[...,0],1e-3); a=np.clip(s.RGB[...,1]/R,0,1); b=np.clip(s.RGB[...,2]/R,0,1); c=np.minimum(a,b)       # yarn code: A=(1,0) B=(0,1) C=(1,1)
    return rs(R*f,s.w,s.h)/CREF,np.dstack([rs(a-c,s.w,s.h),rs(b-c,s.w,s.h),rs(c,s.w,s.h)])
CODE=np.float32([[1,0,0],[1,1,0],[1,0,1],[1,1,1]])*CREF        # index+1 -> tube colour
def body(panel,pp,ya,yb):
    """strip ya..yb cm"""
    d=stitches(panel); pad=1.2; y0=max(ya-pad,0); w=st.size(G,panel,pp)[0]; h=int(round((yb+pad-y0)*pp)); ss=max(1,int(np.ceil(90/pp))); ss=min(ss,8)
    k=(d['cy']>y0-1)&(d['cy']<yb+pad+1); I=d['I'][k]; J=d['J'][k]; idx=d['idx'][k]; n=len(I); g=rng(11); D=d['D']; ys=d['ys']
    # per-stitch noise keyed on the stitch so every strip and resolution draws the same cloth
    hs=lambda a: np.sin(I*127.1+J*311.7+a*74.7)*43758.5453; rnd=lambda a: (hs(a)-np.floor(hs(a)))-.5
    sxy=bil(d['s'],d['cx'][k],d['cy'][k],d['q']).ravel(); B=[]
    legs=[]
    for sg in (-1,1):
        b,a,c=T._vleg(sg); jj=J[:,None]+.5-a; Yc=np.empty_like(jj,np.float32)
        for i in np.unique(I): z=I==i; Yc[z]=np.interp(jj[z],D[i],ys,left=ys[0]-.3)
        x0=(I[:,None]+.5)*SW/10; xc=x0+bil(d['dx'],np.broadcast_to(x0,Yc.shape).astype(np.float32),Yc,d['q']); t=(rnd(1)*.10)[:,None]; sq=1-.16*sxy[:,None]
        X=xc+b*1.13*SW/10*sq*(1+t)+(rnd(2)*.05*SW/10)[:,None]; Y=Yc-y0+(rnd(3)*.06*SH/10)[:,None]; z=np.broadcast_to(c*SW,X.shape)+(rnd(4)*.05*SW)[:,None]
        r=SW*.246*np.float32(.80+.20*np.sin(np.pi*np.clip(T._VT*1.1,0,1))**.7)*(1+(rnd(5)*.10)[:,None]+t*.8)*(1-.13*sxy[:,None]); legs.append((X,Y,z,r,1+rnd(6)*.13+rnd(7+0*sg)*.05,rnd(8+sg)+.5))
    ci=CODE[idx+1]
    def fn(s):
        t=T._Tubes()
        for X,Y,z,r,gn,ph in legs: t.add(np.stack([X*10,Y*10,z],-1)*s.mm,r*s.mm,ci,gain=gn,phase=ph)
        return t,CREF*.13
    L,W=_render((w,h,pp,ss),fn,1.1,((.07*SW,.5),(.22*SW,.5),(.6*SW,.2)),.5,.5*SW,-.7*SW)
    # the dark between stretched stitches keeps its neighbour's yarn colour
    a=int(round((ya-y0)*pp)); b=a+int(round(yb*pp))-int(round(ya*pp)); return L[a:b],W[a:b]
def band(panel,pp):
    """ribbed waistband, knitted like the cuff of a sock"""
    w=st.size(G,panel,pp)[0]; h=int(round(WB*pp)); ss=min(8,max(1,int(np.ceil(90/pp)))); sw=2.7; sh=sw*.8
    def fn(s):
        kn=T._Knit(s,sw,sh,np.float32([CREF]*3),4); Wm,Hm=75.,WB*10; Wm*=10; Y=np.arange(-9,Hm+9,.45); pk=2*sw*.98; per=pk+2*sw*.78; n=int(Wm/per)+2; x0=Wm/2-(n//2)*per-pk/2
        for i in range(n+1):
            x=x0+i*per
            for k in range(2): kn.wale(Y,np.full_like(Y,x+(k+.5)*sw*.98)+.04*sw*np.sin(Y/9+i),np.full_like(Y,sw*.68),sw=sw*1.04,phase=k*.02)
            t=kn.sw; kn.sw=.78*sw; kn.purl(x+pk,2,-.22*t); kn.sw=t
        for j,b in enumerate(kn.tb.b):
            y=b[0][...,1].mean(1)/s.mm; C=np.zeros(len(y),int)
            for a,e,i in STRIPES: q=np.round(np.array([a,e])*10/sh)*sh; C[(y>=q[0])&(y<q[1])]=i+1
            kn.tb.b[j]=b[:2]+(CODE[C],)+b[3:]
        return kn.tb,CREF*.13
    return _render((w,h,pp,ss),fn,.8,((.07*sw,.5),(.25*sw,.55),(.8*sw,.6)),.55,1.5*sw,-.9*sw)
def compute(panel,pp):
    w,h=st.size(G,panel,pp); L=np.ones((h,w),np.float32); W=np.zeros((h,w,3),np.float32); l,ww=band(panel,pp); L[:len(l)]=l; W[:len(l)]=ww
    e=np.linspace(WB,109,11)
    for a,b in zip(e[:-1],e[1:]):
        l,ww=body(panel,pp,a,b); y=int(round(a*pp)); m=min(len(l),h-y); L[y:y+m]=l[:m]; W[y:y+m]=ww[:m]; print('.',end='',flush=True)
    return L,W
BASE=40
def passes(panel,pp):
    if pp>BASE: return compute(panel,pp)
    f=f'{HERE}/cache/{VER}_{panel}_{pp:g}.npz'
    if os.path.exists(f): z=np.load(f); return z['L'].astype(np.float32)/160,z['W'].astype(np.float32)/255
    if pp==BASE: L,W=compute(panel,pp)
    else: L,W=passes(panel,BASE); w,h=st.size(G,panel,pp); L=rs(L,w,h); W=rs(W,w,h)
    np.savez(f,L=np.clip(L*160,0,255).astype(np.uint8),W=np.clip(W*255,0,255).astype(np.uint8)); return L,W
