"""the needlepoint chart: dog, watch, cushion and NOON reduced to yarn, one stitch per cell"""
import os,sys; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
import numpy as np,cv2,hashlib,functools
from atelier import *; from atelier import lettering as L
import borzoi as B
CELL=.25; q=32; OX,OY=1.,0.                          # chart is 46 x 47 cm
W,H=46,47.5
CUSH,PIPE,TOP,LET,STEEL,DIAL,HAND,LETE=10,11,12,13,14,15,16,17
NLEV={1:6,51:5,2:2,3:1,4:1,5:1,10:5,11:4,12:5,13:2,14:4,15:2,16:1,17:1}
def cushion(I,T,S,xc=22.):
    """box cushion with pinched ears, piped edges and a pair of tassels. (S = painter for its polygon tools)"""
    z=.845; X=lambda P:[(xc+x*z,y) for x,y in P]; o=[(-20.6,35.0),(-14,33.4),(-5,32.7),(5,32.7),(14,33.4),(20.6,35.0),(20.0,37.0),(19.6,40.0),(20.2,43.6),(13,44.4),(0,44.7),(-13,44.4),(-20.2,43.6),(-19.6,40.0),(-20.0,37.0)]
    out=B.spl(X(o),corner=(0,5,8,12)); M=S.poly(out)>.5; yy,xx=S.yy,(S.xx-xc)/z; seam=36.3+.75*(1-(xx/20)**2)-.55; hl=np.abs(xx)/20.5
    top=M&(yy<seam); I[M]=CUSH; I[top]=TOP; T[M]=(.70-.42*np.clip((yy-38)/8,0,1)**1.4-.30*hl**5+.10*np.exp(-((yy-38.6)/1.3)**2)-.06*xx/20)[M]
    st=((xx*.80+(yy-33)*1.7)%2.6)<1.3; T[top]=np.where(st,.80,.30)[top]-.14*(hl**4)[top]
    for k in range(-5,6): S_=np.exp(-((xx-k*3.7-.5*np.sin(k*2.))/.30)**2-((yy-37.0)/.9)**2); T[M&~top]-=(.16*S_)[M&~top]
    sx=np.linspace(-20.2,20.2,120); a=np.stack([xc+sx*z,36.3+.75*(1-(sx/20)**2)-.55],1); b=B.spl(X([(-20.2,43.6),(-13,44.4),(0,44.7),(13,44.4),(20.2,43.6)]),False)
    for P,w in ((a,.62),(b,.62)):
        m=S.poly(B.tube(P[::4],[w]*len(P[::4])))>.5; I[m]=PIPE; T[m]=np.where(((xx+yy*.9)%1.0)<.5,.85,.42)[m]
    for sg in (-1,1):                                                                              # tassels off the front corners
        cx=xc+sg*20.6*z; k=S.poly(B.tube([(cx-sg*.4,36.0),(cx+sg*.4,37.4)],[.7,.7]))>.5; I[k]=PIPE; T[k]=.5
        bx=cx+sg*.55; m=np.hypot(S.xx-bx,(yy-38.4))<.95; I[m]=PIPE; T[m]=(.75-.45*np.hypot(S.xx-bx+.4,yy-38.0))[m].clip(.1,1)
        m=S.poly([(bx-.62,39.1),(bx+.62,39.1),(bx+.72,39.9),(bx+1.3,44.0),(bx+.7,44.3),(bx+.2,44.0),(bx-.4,44.4),(bx-1.3,44.0),(bx-.72,39.9)])>.5; I[m]=PIPE; fr=(S.xx-bx)/(.55+.17*(yy-39)); T[m]=(.55+.40*np.cos(fr*9.5+.4)-.12*fr)[m]
        m=(np.abs(S.xx-bx)<.85)&(np.abs(yy-39.55)<.27); I[m]=PIPE; T[m]=1.
def strap(I,T,S,path,w,head=None,r=2.05,clasp=None):
    """steel bracelet round the neck: three rows of links; `head` = twelve-sided watch at noon"""
    P=B.spl(path,False,24); s=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]); d=np.gradient(P,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]
    x0,y0=(P.min(0)-3);x1,y1=(P.max(0)+3); sl=(slice(int(y0*q),int(y1*q)),slice(int(x0*q),int(x1*q))); X,Y=S.xx[sl],S.yy[sl]; dd=np.full(X.shape,1e9); u=np.zeros(X.shape); v=np.zeros(X.shape)
    for p,t,k in zip(P,d,s): e=(X-p[0])**2+(Y-p[1])**2; m=e<dd; dd[m]=e[m]; u[m]=k; v[m]=((X-p[0])*-t[1]+(Y-p[1])*t[0])[m]
    along=((X-P[0,0])*d[0,0]+(Y-P[0,1])*d[0,1]>0)&((X-P[-1,0])*d[-1,0]+(Y-P[-1,1])*d[-1,1]<0); In=I[sl]; Tn=T[sl]
    ed=(np.abs(v)<w/2+.22)&along; m=(np.abs(v)<w/2)&along; In[ed]=STEEL; Tn[ed]=.0
    mid=np.abs(v)<w*.19; pitch=1.5; a=((u+np.where(mid,pitch/2,0))%pitch); cyl=.62+.30*np.cos((u/s[-1]-.28)*4.4)
    t=np.where(mid,.95,np.where(cyl>.62,.62,.36)); t=np.where(a<.27,.05,t); Tn[m]=t[m]
    if clasp is not None: c=(np.abs(u-clasp)<1.5)&(np.abs(v)<w/2); Tn[c]=(cyl+.18)[c]; Tn[c&(np.abs(np.abs(u-clasp)-1.5)<.25)]=.1; Tn[c&(np.abs(u-clasp)<.14)]=.1
    if head is not None:
        cx,cy=head; poly=lambda R,a0=15:[(cx+R*np.sin(np.radians(a0+30*k)),cy-R*np.cos(np.radians(a0+30*k))) for k in range(12)]
        m=S.poly(poly(r+.26))>.5; I[m]=STEEL; T[m]=0; m=S.poly(poly(r))>.5; an=np.arctan2(S.yy-cy,S.xx-cx); T[m]=(.70-.36*np.sin(an+.9)*-1*-1)[m]; m=S.poly(poly(r*.74))>.5; T[m]=.05
        m=np.hypot(S.xx-cx,S.yy-cy)<r*.67; I[m]=DIAL; T[m]=np.where((S.xx-cx)+(S.yy-cy)<.2,.8,.2)[m]; m=(np.abs(S.xx-cx)<.13)&(S.yy<cy+.25)&(S.yy>cy-r*.58); I[m]=HAND; T[m]=.5
        m=(np.abs(S.yy-cy)<.3)&(np.abs(S.xx-cx-r-.42)<.28); I[m]=STEEL; T[m]=.9
@functools.lru_cache(4)
def chart(view):
    key=hashlib.md5((open(f'{HERE}/borzoi.py').read()+open(__file__).read()).encode()).hexdigest(); f=f'{HERE}/cache/chart_{view}.npz'
    if os.path.exists(f):
        z=np.load(f)
        if str(z['key'])==key: return z['g']
    S=B.Painter(W,H,q); I=np.zeros_like(S.I); T=np.zeros_like(S.T)
    D=B.sit(q) if view=='front' else B.back(q,H); dx=int((3.2 if view=='front' else 2.)*q); dy=0; hh=D.I.shape[0]; w=min(D.I.shape[1],S.W-dx); xc=23.
    cushion(I,T,S,xc)
    if view=='front':                                                                              # his name on the cushion, in yarn capitals
        o=L.outline('NOON','AlfaSlabOne',400,8,tracking=.05).fit(w=25.6); k=5.6/o.height; o=L.map_points(o,lambda x,y:(x,y*k)); o=o.at(xc,40.45); m=L.raster(o,q,box=(0,0,W,H)); m=cv2.resize(m,(S.W,S.H))>.5; I[m]=LET; T[m]=.9
        e=(np.roll(np.roll(m,int(CELL*q),0),int(CELL*q),1))&~m&(I==CUSH); I[e]=LETE; T[e]=.5
    dm=np.zeros((S.H,S.W),np.float32); sub=(slice(0,min(hh,S.H)),slice(dx,dx+w)); d=D.I[:S.H,:w]>0; dm[sub]=d; sh=blur(np.roll(dm,int(.5*q),0),.5*q); T-=np.where(sh>0,.42*sh,0)*(I>0)
    I[sub]=np.where(d,np.where((D.I[:S.H,:w]==1)&(D.K[:S.H,:w]>.5),51,D.I[:S.H,:w]),I[sub]); T[sub]=np.where(d,D.T[:S.H,:w],T[sub])
    keepI=I.copy(); keepT=T.copy()
    if view=='front': strap(I,T,S,[(17.3,11.1),(18.5,12.1),(20.4,12.6),(22.3,12.3),(23.7,11.5)],2.1,(20.3,12.5),1.95)
    else: strap(I,T,S,[(20.1,10.4),(21.4,11.1),(23.0,11.3),(24.6,11.1),(26.0,10.4)],2.1,None,clasp=3.3)
    n=int(CELL*q); gh,gw=S.H//n,S.W//n; Ib=I[:gh*n,:gw*n].reshape(gh,n,gw,n).transpose(0,2,1,3).reshape(gh,gw,-1); Tb=T[:gh*n,:gw*n].reshape(gh,n,gw,n).transpose(0,2,1,3).reshape(gh,gw,-1)
    ids=np.array(sorted(set(np.unique(I))|{0})); cnt=np.stack([(Ib==i).mean(-1) for i in ids],-1); wt=np.ones(len(ids)); 
    for j,i in enumerate(ids): wt[j]={0:1.0,5:2.2,3:1.35,4:1.5,16:1.7,2:1.15,17:.8}.get(int(i),1.)
    g=ids[np.argmax(cnt*wt,-1)]; m=(Ib==g[...,None]); t=(Tb*m).sum(-1)/np.maximum(m.sum(-1),1)
    fur=np.isin(g,(1,51)); tb=cv2.GaussianBlur(np.where(fur,t,.5).astype(np.float32),(0,0),1.6); t=np.where(fur,t+.55*(t-tb),t)
    lev=np.zeros_like(g)
    for i in ids:
        if i==0: continue
        n_=NLEV[int(i)]; lo,hi={1:(.24,.80),51:(.24,.80)}.get(int(i),(0,1)); lev=np.where(g==i,np.clip(((t-lo)/(hi-lo)*n_),0,n_-1).astype(int),lev)
    g=g.astype(int); out=g*10+lev
    for _ in range(2):                                                                             # no orphan stitches in the coat
        for y in range(1,gh-1):
            for x in range(1,gw-1):
                if g[y,x] in (1,51) :
                    nb=out[y-1:y+2,x-1:x+2].ravel(); nb=np.delete(nb,4)
                    if (nb==out[y,x]).sum()==0: u,c=np.unique(nb[np.isin(nb//10,(1,51))],return_counts=True); out[y,x]=u[c.argmax()] if len(u) else out[y,x]
    out=out.astype(np.int32); np.savez(f,g=out,key=key); return out
def fairisle(ncol,seed=0):
    """bones and clocks between two peerie rows. values: 0 ground, 1 light, 2 accent, 3 second ground"""
    bone=["0110000000110","1111000001111","1111111111111","0111111111110","1111111111111","1111000001111","0110000000110"]
    clock=["00011111000","00111211100","01112221110","11122222111"]
    c=np.zeros((11,11),int); yy,xx=np.mgrid[-5:6,-5:6]; r=np.maximum.reduce([np.abs(xx*np.cos(a)+yy*np.sin(a)) for a in np.radians([0,30,60,90,120,150])]); c[r<5.5]=1; c[r<4.2]=3; c[1:6,5]=1; c[2:4,5]=1; c[5,5]=1; c[r>=5.5]=0
    H=23; G=np.zeros((H,ncol),int); per=30; off=(ncol-per*(ncol//per))//2
    G[0]=G[-1]=2; G[1]=G[-2]=2
    for x in range(ncol):
        if x%4<2: G[3,x]=G[-4,x]=1
        if (x+2)%4<2: G[4,x]=G[-5,x]=1
    b=np.array([[int(k) for k in r] for r in bone])
    for x0 in range(off-per,ncol,per):
        for A,ox,y0 in ((b,1,8),(c,17,6)):
            for y in range(A.shape[0]):
                for x in range(A.shape[1]):
                    X=x0+ox+x
                    if 0<=X<ncol and A[y,x]: G[y0+y,X]=A[y,x]
    return G
