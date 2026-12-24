"""The knitting. Every stitch of the vest is a real tube; panel-sized, built once in millimetres, rasterised in strips.
passes(panel,pp) -> L (light on mid wool, linear), W (coverage of stripe yarn A and B; the rest is the body wool). Cached in cache/."""
import os, functools, types, numpy as np, cv2
from atelier import thread as T
from atelier import lettering as LT
from atelier.core import rng, smoothstep, grow
import studio as st
G='basketball-jersey'; SW=5.4; SH=SW*.74; CREF=.35; BASE=40; VER='v2'; HERE=os.path.dirname(os.path.abspath(__file__))
CX=320.; BALL=(320.,478.,166.); HEM=768.
NB=57.; AB=27.                                  # depth of the ribbed neck and arm bands, mm
NSTR=[(20,31.5,1),(38,45,2)]; ASTR=[(10.5,16.5,1)]; HSTR=[(HEM+17,HEM+34,1),(HEM+43,HEM+53,2)]
NUM=(320.,400.,302.)                            # back number: centre x, centre y, height
CODE=np.float32([[1,0,0],[1,1,0],[1,0,1],[1,1,1]])*CREF         # body, stripe A, stripe B, the ball's leather
def rs(a,w,h): return cv2.resize(a,(int(w),int(h)),interpolation=cv2.INTER_AREA if w<a.shape[1] else cv2.INTER_LINEAR)
def ol(panel): return np.array(st.spec(G)['outline'][panel],np.float64)*10
def neck(panel):
    """neck edge as one or two limbs (N,2) mm, running left to right, with the body on the +normal side"""
    P=ol(panel); k=P[(P[:,1]<165)&(P[:,0]>=223)&(P[:,0]<=417)]; k=k[np.argsort(k[:,0],kind='stable')] if panel=='back' else k
    if panel=='back': return [k]
    a=k[k[:,0]<=320.01]; a=a[np.argsort(a[:,1])]; b=a.copy(); b[:,0]=640-b[:,0]; return [a,b]
def arms(panel):
    P=ol(panel); a=P[(P[:,0]<140)&(P[:,1]>=45)&(P[:,1]<=285.5)]; a=a[np.argsort(a[:,1])]; b=a.copy(); b[:,0]=640-b[:,0]; return [a,b]
def ext(P,a,b):
    """run a polyline on past both ends, resample to 1 mm"""
    u=P[0]-P[1]; v=P[-1]-P[-3]; P=np.vstack([P[0]+u/np.hypot(*u)*a,P,P[-1]+v/np.hypot(*v)*b]); d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(P,axis=0).T))]); s=np.arange(0,d[-1],1.); Q=np.stack([np.interp(s,d,P[:,0]),np.interp(s,d,P[:,1])],1)
    k=9; Q[k:-k]=np.stack([np.convolve(Q[:,i],np.ones(2*k+1)/(2*k+1),'valid') for i in (0,1)],1); return Q
@functools.lru_cache(4)
def fields(panel):
    """1 px per mm: distance into the body from the neck edge and from the arm edges"""
    w,h=st.size(G,panel,10); o=[]
    for ps in (neck(panel),arms(panel)):
        m=np.full((h+100,w+200),255,np.uint8)
        for P in ps: cv2.polylines(m,[np.round((ext(P,40 if ps is not None else 0,1 if panel=='front' and len(ps)==2 and P[-1,1]<200 else 40)+[100,50])*16).astype(np.int32)],False,0,1,cv2.LINE_8,4)
        o.append(cv2.distanceTransform(m,cv2.DIST_L2,5)[50:-50,100:-100])
    return o
def at(F,x,y): return F[np.clip(np.round(y).astype(int),0,F.shape[0]-1),np.clip(np.round(x).astype(int),0,F.shape[1]-1)]
class Knit(T._Knit):
    def __init__(s,h,seed,sw=SW,sh=SH): super().__init__(types.SimpleNamespace(mm=1.,h=h,ss=1),sw,sh,np.float32([1,1,1]),seed)
    def strand3(s,x,y,z,m,width,dome=.34,**k):
        """m wales side by side following any path"""
        dx=np.gradient(x); dy=np.gradient(y); l=np.hypot(dx,dy)+1e-6; nx,ny=dy/l,-dx/l; ww=width/m
        for i in range(m):
            b=(i-(m-1)/2)*ww; q=b/(width/2+1e-6); s.wale(y+ny*b,x+nx*b,z+dome*width*np.sqrt(max(0,1-q*q*1.05)),sw=ww*1.09,phase=(i*.37)%1,**k)
    def rope(s,x,y,m,wd,per,sg=1,z=0.,lift=1.,ph=0.):
        """two strands of m wales twisting round any path"""
        d=np.concatenate([[0],np.cumsum(np.hypot(np.diff(x),np.diff(y)))]); dx=np.gradient(x); dy=np.gradient(y); l=np.hypot(dx,dy)+1e-6; nx,ny=dy/l,-dx/l
        for k in (0,1):
            th=2*np.pi*d/per+np.pi*k+ph; c=sg*wd*.235*np.tanh(1.5*np.cos(th))/np.tanh(1.5); s.strand3(x+nx*c,y+ny*c,z+lift*SW*(.55+.85*np.sin(th)),m,wd*.56,.30)
    def braid3(s,cx,Y,m,wd,per,z=0.):
        for k in range(3): th=2*np.pi*((Y-400)/per+k/3); s.strand3(cx+wd*.31*np.sin(th)*(1.12-.12*np.sin(th)**2),Y,z+SW*(.60-.80*np.sin(2*th)),m,wd*.42,.30)
    def honey2(s,x0,wd,cols,Y):
        cw=wd/cols; per=8*SH*1.55; tri=lambda v: np.tanh(2.1*np.cos(2*np.pi*v))/np.tanh(2.1)
        for i in range(cols):
            for e in (0,1):
                a=x0+(i+.5)*cw+(e*2-1)*cw*.26; s.strand3(a+(e*2-1)*cw*.155*tri((Y-400)/per),Y,SW*(.42+.22*tri((Y-400)/per+.25*(1 if e else -1))),2,cw*.29,.42)
            s.wale(Y,np.full_like(Y,x0+(i+.5)*cw),np.full_like(Y,-.10*SW),sw=SW*.9)
    def take(s,keep=None):
        """hand over the tubes made so far, keep(x,y) filters by tube centre"""
        o=[]
        for p,r,c,g,ph,sf in s.tb.b:
            k=np.ones(len(p),bool) if keep is None else keep(p[...,0].mean(1),p[...,1].mean(1))
            if k.any(): o.append([p[k],np.broadcast_to(r,p.shape[:2])[k],np.zeros(k.sum(),int),g[k],ph[k]])
        s.tb.b=[]; return o
def ribband(path,depth,stripes,seed,clip=None,sw=2.9,lift=.55):
    """rib whose wales stand square to an edge: knit flat in (along, depth), then bent round the path"""
    k=Knit(depth,seed,sw,sw*.8); n=len(path); Y=np.arange(-2,depth+.1,.45); pk=2*sw*.98; pp=2*sw*.78; x=2.; ki=0
    while x<n-6:
        for i in range(2): k.wale(Y,np.full_like(Y,x+(i+.5)*sw*.98),np.full_like(Y,.68*sw),sw=sw*1.04,phase=i*.02)
        t=k.sw; k.sw=pp/2; k.purl(x+pk,2,-.22*t); k.sw=t; x+=pk+pp
    d=np.gradient(path,axis=0); d/=np.hypot(*d.T)[:,None]+1e-9; N=np.stack([-d[:,1],d[:,0]],1); d2=np.stack([cv2.GaussianBlur(N[:,i:i+1].astype(np.float32),(1,0+31),6).ravel() for i in (0,1)],1); N=d2/np.hypot(*d2.T)[:,None]; out=[]
    s=np.arange(n)
    for p,r,c,g,ph,sf in k.tb.b:
        o=(p[...,1].mean(1)>0)&(p[...,1].mean(1)<depth); p,r,g,ph=p[o],np.broadcast_to(r,p.shape[:2])[o],g[o],ph[o]
        if not len(p): continue
        yc=p[...,1].mean(1); idx=np.zeros(len(p),int)
        for a,b,i in stripes: idx[(yc>=a)&(yc<b)]=i
        u,v=p[...,0],p[...,1]; q=p.copy(); q[...,0]=np.interp(u,s,path[:,0])+np.interp(u,s,N[:,0])*v; q[...,1]=np.interp(u,s,path[:,1])+np.interp(u,s,N[:,1])*v; q[...,2]+=lift*SW
        m=np.ones(len(q),bool) if clip is None else clip(q[...,0].mean(1),q[...,1].mean(1))
        if m.any(): out.append([q[m],r[m],idx[m],g[m],ph[m]])
    return out
def ringd(x,y): return np.hypot(x-BALL[0],y-BALL[1])
@functools.lru_cache(2)
def cloth(panel):
    H=st.spec(G)['canvas'][panel]['h']*10; dn,da=fields(panel); o=cv2.dilate((st.outline(G,panel,10)>.5).astype(np.float32),np.ones((25,25))); ball=panel=='front'; R=BALL[2]
    body=lambda x,y: (at(o,x,y)>0)&(at(dn,x,y)>NB-2)&(at(da,x,y)>AB-2)&(y<HEM+2)
    outb=(lambda x,y: body(x,y)&(ringd(x,y)>R-3)) if ball else body; inb=lambda x,y: body(x,y)&(ringd(x,y)<R)
    Y=np.arange(-20,HEM+12,.5); B=[]; k=Knit(H,3)
    # grounds
    for a,b,z,sd in ((26,38,0,0),(53,94,.05,1),(129,135,0,0),(208,214,0,0),(240,248,0,0),(248,330,.05,1)):
        n=max(1,int(round((b-a)/SW))); 
        for sg in (1,-1): t=k.sw; k.sw=(b-a)/n; k.purl(CX+a if sg>0 else CX-b,n,z*SW,seed=bool(sd)); k.sw=t
    for a,b in ((-26,26),(36,54),(94,130),(134,209),(213,241)):
        for sg in ((1,) if a<0 else (1,-1)): n=int(round((b-a)/SW)); t=k.sw; k.sw=(b-a)/n; k.purl(CX+a if sg>0 else CX-b,n,-.30*SW); k.sw=t
    for sg in (1,-1):
        k.rope(np.full_like(Y,CX+sg*45),Y,2,18,4*SH*2.5,sg); k.honey2(CX+134 if sg>0 else CX-209,75,2,Y); k.rope(np.full_like(Y,CX+sg*227),Y,3,27,6*SH*2.3,-sg)
    B+=k.take(outb)
    if ball:                                                     # inside: seed stitch, the pebble of the leather
        k.purl(CX-32*SW,64,.02*SW,seed=True); q=k.take(inb)
        for b in q: b[2][:]=3
        B+=q
        t=np.linspace(-1,1,900); k.rope(CX+t*(R+2),np.full_like(t,BALL[1]),3,27,6*SH*2.3,1,z=.25*SW,lift=.8,ph=.9); B+=k.take(body)       # equator, passes under the uprights
    dy=np.sqrt(R*R-112**2); w=(Y-BALL[1])/dy; bow=np.where(np.abs(w)<1,(np.sqrt(np.clip(1.9**2-w*w,0,None))-np.sqrt(1.9**2-1))/(1.9-np.sqrt(1.9**2-1)),0)*46 if ball else 0*Y
    k.braid3(CX,Y,4,54,12*SH*2.5,.55*SW)
    for sg in (1,-1): k.rope(CX+sg*(112-bow),Y,4,35,8*SH*2.3,sg,z=.45*SW+(.35*SW*(bow>0)),ph=.6)
    B+=k.take(body)
    if ball:
        a=np.linspace(0,2*np.pi,2400)-np.pi/2; k.rope(BALL[0]+R*np.cos(a),BALL[1]+R*np.sin(a),3,29,2*np.pi*R/22,1,z=1.9*SW,lift=1.05); B+=k.take(body)
    if panel=='back':                                            # the number is only a change of yarn: the cables run straight through it
        cx,cy,h=NUM; n=LT.numerals('12',h/10,width=.62,stroke=.235,gap=.15); x0,y0,x1,y1=n.bbox; bx=(x0-3,y0-3,x1+3,y1+3); m=LT.raster(n,10,box=bx); mo=grow(m,11.); m=grow(m,-1.); ox=cx-(x0+x1)*5+bx[0]*10; oy=cy-(y0+y1)*5+bx[1]*10
        for b in B:
            x=b[0][...,0].mean(1)-ox; y=b[0][...,1].mean(1)-oy; ins=(x>0)&(y>0)&(x<m.shape[1]-1)&(y<m.shape[0]-1); b[2]=np.where(ins&(at(m,x,y)>.5),1,np.where(ins&(at(mo,x,y)>.5),2,0))
    # bands
    for i,P in enumerate(neck(panel)):
        if panel=='front':
            Q=ext(P,14,80); Q=Q if i==0 else Q; left=i==0
            L=ribband(Q if not left else Q,NB,NSTR,20+i,(lambda x,y: x<CX-1.5) if left else (lambda x,y: x>CX+1.5)) if left else None
            if not left: Q=Q[::-1]; L=ribband(Q,NB,NSTR,20+i,lambda x,y: x>CX+1.5)
            B+=L
        else: B+=ribband(ext(P,14,14),NB,NSTR,20)
    if panel=='front': k.sw,k.sh=3.1,2.5; yy=np.arange(160,160+NB*1.36,.5); [k.wale(yy,np.full_like(yy,CX+e*1.6),np.full_like(yy,SW*.55+3.0),sw=3.3) for e in (-1,1)]; q=k.take(); k.sw,k.sh=SW,SH; B+=mitre(q)
    for i,P in enumerate(arms(panel)): Q=ext(P,14,20); Q=Q[::-1] if i==0 else Q; B+=ribband(Q,AB,ASTR,30+i)
    yy=np.arange(0,int(H-HEM)+14,.5); path=np.stack([np.arange(0,640.),np.full(640,HEM)],1); B+=ribband(path,H-HEM+6,[(a-HEM,b-HEM,i) for a,b,i in HSTR],40,sw=3.3)
    return B
def mitre(q):
    """the centre stitches of the V take the stripe they cross"""
    c=np.cos(np.arctan2(1.,.87)); 
    for b in q:
        d=(b[0][...,1].mean(1)-160)*.755
        for a,e,i in NSTR: b[2][(d>=a)&(d<e)]=i
    return q
def _finish(s,ao,cast,reach,soft,form,fmm):
    Z=s.Z; occ=np.zeros_like(Z); L=T._L
    for sg,q0 in ao: p=sg*s.mm; q=T._gblur(Z,p)-Z; q*=q0/(p*1.1); np.clip(q,0,q0,out=q); occ+=q
    hyp=np.hypot(L[0],L[1]); sh=T._cast(Z,L[0]/hyp,L[1]/hyp,L[2]/hyp,max(3.,reach*s.mm),16,soft); sh=cv2.GaussianBlur(sh,(0,0),max(.5,.06*s.mm)); lm=1.15*occ-np.log(np.maximum(1-cast*sh,.05))
    f=max(1,int(s.mm//3)); zs=T._gblur(cv2.resize(Z,(Z.shape[1]//f,Z.shape[0]//f),interpolation=cv2.INTER_AREA),fmm*s.mm/f); gy,gx=np.gradient(zs); q=np.tanh(-(gx*L[0]+gy*L[1])/f*1.3)*form; lm-=cv2.resize(q.astype(np.float32),(Z.shape[1],Z.shape[0])); return np.exp(-lm*.86)
def strip(panel,pp,ya,yb):
    B=cloth(panel); pad=1.8; y0=max(ya-pad,0); w=st.size(G,panel,pp)[0]; h=int(round((yb+pad-y0)*pp)); ss=min(6,max(1,int(np.ceil(72/pp)))); s=T._Stage(w,h,pp,ss=ss); s.A[:]=1; s.RGB[...,0]=CREF*.16; s.Z[:]=-.9*SW*s.mm; tb=T._Tubes(); lo,hi=y0*10-8,(yb+pad)*10+8
    for p,r,i,g,ph in B:
        yc=p[...,1].mean(1); k=(yc>lo)&(yc<hi)
        if k.any(): q=p[k].copy(); q[...,1]-=y0*10; tb.add(q*s.mm,r[k]*s.mm,CODE[i[k]],gain=g[k],phase=ph[k])
    s.draw(tb,'wool'); g=rng(9); a=np.concatenate([b[0].reshape(-1,3) for b in tb.b]); c=np.concatenate([np.repeat(b[2],b[0].shape[1],0) for b in tb.b]); n=int(len(a)*.14); q=g.integers(0,len(a),n); j=g.normal(size=(n,2))*.6*s.mm
    s.hairs(a[q,0]+j[:,0],a[q,1]+j[:,1],a[q,2]+1.1*s.mm,c[q]*1.1,2.3,.22,1.9,3)
    f=_finish(s,((.07*SW,.5),(.25*SW,.55),(.9*SW,.75)),.60,1.9*SW,1.4,.55,.30*SW); R=np.maximum(s.RGB[...,0],1e-3); A=np.clip(s.RGB[...,1]/R,0,1); Bb=np.clip(s.RGB[...,2]/R,0,1); C=np.minimum(A,Bb); a=int(round((ya-y0)*pp)); b=a+int(round(yb*pp))-int(round(ya*pp))
    return (rs(R*f,w,h)/CREF)[a:b],np.dstack([rs(A-C,w,h),rs(Bb-C,w,h),rs(C,w,h)])[a:b]
def compute(panel,pp):
    w,h=st.size(G,panel,pp); L=np.ones((h,w),np.float32); W=np.zeros((h,w,3),np.float32); e=np.linspace(0,h/pp,9)
    for a,b in zip(e[:-1],e[1:]): l,ww=strip(panel,pp,a,b); y=int(round(a*pp)); m=min(len(l),h-y); L[y:y+m]=l[:m]; W[y:y+m]=ww[:m]; print('.',end='',flush=True)
    return L,W
def passes(panel,pp,base=None):
    base=base or BASE
    if pp>base: return compute(panel,pp)
    f=f'{HERE}/cache/{VER}_{panel}_{pp:g}.npz'
    if os.path.exists(f): z=np.load(f); return z['L'].astype(np.float32)/140,z['W'].astype(np.float32)/255
    if pp==base: L,W=compute(panel,pp)
    else: L,W=passes(panel,base); w,h=st.size(G,panel,pp); L=rs(L,w,h); W=rs(W,w,h)
    np.savez(f,L=np.clip(L*140,0,255).astype(np.uint8),W=np.clip(W*255,0,255).astype(np.uint8)); return L,W
