"""turns the lit anatomy into burin strokes: three separations (dark, light, meridianus), all vector, cached."""
from anatomy import *
import os
C=os.path.join(os.path.dirname(os.path.abspath(__file__)),'cache'); PB=24
def curve_dark(c): return np.interp(c,[0,.10,.18,.38,.60,.80,1],[0,0,.15,.32,.50,.68,.80])
def curve_light(g): return np.interp(g,[0,.20,.32,.50,.70,.85,1],[0,0,.12,.27,.48,.70,.84])
def curve_high(g): return np.interp(g,[0,.50,.62,.75,.90,1],[0,0,.16,.36,.62,.76])
def lines_along(P, wid, ten, G, vis, mt, r, mn, phase=0., boost=1., light=False, edge=None):
    """strokes with constant u. P [v,u,2] fine grids; wid local width per unit u (cm)."""
    nv,nu=P.shape[:2]; out=[]; wmax=np.percentile(wid,90); p=mt['pitch']; n=max(2,int(round(wmax/p))); n=2**int(np.ceil(np.log2(n))) if False else n
    vv=np.arange(nv)
    for k in range(n+1):
        u=(k+.5*(phase>0)+ (r.normal(0,.05)))/n
        if not 0<=u<=1: continue
        f=u*(nu-1); a=int(min(f,nu-2)); t=f-a; q=P[:,a]*(1-t)+P[:,a+1]*t; w=wid[:,a]*(1-t)+wid[:,a+1]*t
        s=w/n                                            # true spacing here
        kk=k if k else 64; lv=0
        while kk%2==0 and lv<6: kk//=2; lv+=1
        l=np.log2(np.maximum(p/np.maximum(s,1e-3),1e-3)); l=np.clip(g1(l,3),0,6); Lf=np.floor(l); od=1-smoothstep(.30,1.,l-Lf); keep=np.where(lv<Lf,0,np.where(lv==Lf,od,1.))      # crowded lines bow out one by one
        eff=np.minimum(s*2.0**Lf*2/(1+od),p*1.9)*np.where(lv==Lf,1,1)
        g=bil(G,q[:,0],q[:,1],PB); vi=bil(vis,q[:,0],q[:,1],PB)>.55
        g=np.clip(g+mt['tone']+.30*ten[:,a]+g1(r.normal(0,1,nv),5)*.055,0,1)
        if mt.get('fade'): fd=1-smoothstep(mt['fade'][0]+float(np.clip(r.normal(0,1.2),-2,2)),mt['fade'][1]+float(np.clip(r.normal(0,2.0),-4,4)),q[:,1])
        else: fd=1.
        cov=(curve_high(g*fd) if light==2 else curve_light(g*fd) if light else curve_dark((1-g)*fd))*boost
        ww=minw(cov*eff*10,mn)*keep*vi
        if mt.get('fade'): ww=np.minimum(ww,mn+(ww-mn)*fd) if np.ndim(fd) else ww
        ww[ww<.10]=0; nrm=np.gradient(q,axis=0); nrm=np.c_[-nrm[:,1],nrm[:,0]]/(np.linalg.norm(nrm,axis=1)[:,None]+1e-9)
        q=q+nrm*(g1(r.normal(0,1,nv),9)*.018)[:,None]; out+=dash(q,ww*(1+g1(r.normal(0,1,nv),4)*.10))
    return out
def lines_across(P, wid, V, ten, G, vis, mt, r, mn, slope=.55, light=False, lo=.52, pitch=None):
    """second cut, crossing the fibres on a slant, only where the shade (or the light) is deep"""
    nv,nu=P.shape[:2]; out=[]; p=pitch or mt['pitch']*1.08; ui=np.linspace(0,nu-1,90).astype(int); us=ui/(nu-1); W0=np.percentile(wid,60)
    Lm=V[-1].max(); c=-slope*W0*1.0
    while c<Lm+abs(slope)*W0:
        tgt=c+slope*us*W0; c+=p*r.uniform(.93,1.07); q=np.full((len(ui),2),np.nan); tn=np.zeros(len(ui))
        for i,(j,t) in enumerate(zip(ui,tgt)):
            Lj=V[:,j]
            if 0<=t<=Lj[-1]: f=np.interp(t,Lj,np.arange(nv)); q[i]=[np.interp(f,np.arange(nv),P[:,j,d]) for d in (0,1)]; tn[i]=ten[int(f),j]
        ok=np.isfinite(q[:,0])
        if ok.sum()<8: continue
        q=q[ok]; tn=tn[ok]; g=bil(G,q[:,0],q[:,1],PB); vi=bil(vis,q[:,0],q[:,1],PB)>.55; g=np.clip(g+mt['tone']+.3*tn,0,1)
        x=g if light else 1-g
        if mt.get('fade'): x=x*(1-smoothstep(mt['fade'][0]-1,mt['fade'][1]-4,q[:,1]))
        cov=np.clip((x-lo)/(1-lo),0,1)*.62; ww=minw(cov*p*10,mn)*vi; ww[ww<.10]=0; out+=dash(q,ww)
    return out
def rim_lines(I, G, vis, mt, r, w=(.42,1.15)):
    """contours: the border of each muscle, heavier away from the light"""
    X,Y=I['X'],I['Y']; out=[]
    for on,xy,inn in ((mt['contour'][0],(X[:,0],Y[:,0]),(X[:,3],Y[:,3])),(mt['contour'][1],(X[:,-1],Y[:,-1]),(X[:,-4],Y[:,-4])),(mt['contour'][2],(X[0],Y[0]),(X[3],Y[3])),(mt['contour'][3],(X[-1],Y[-1]),(X[-4],Y[-4]))):
        if not on: continue
        q=np.stack(xy,1); d=q-np.stack(inn,1); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9; sh=np.clip(.5+.5*(d[:,0]*.67+d[:,1]*.74),0,1)
        i=np.stack(inn,1); vi=bil(vis,i[:,0]-d[:,0]*.10,i[:,1]-d[:,1]*.10,PB)>.4; ww=(w[0]+(w[1]-w[0])*sh**1.4)*(1+g1(r.normal(0,1,len(q)),6)*.35)
        if mt.get('fade'): ww=ww*(1-smoothstep(mt['fade'][1]-4.5,mt['fade'][1]+3.5,q[:,1]))
        ww=ww*vi; ww[ww<.2]=0; out+=dash(q,ww)
    return out
def make():
    b,info=buffers(PB); D,LT,MD,ML,HI=[],[],[],[],[]
    for k,I in enumerate(info):
        mt=I['m']; r=rng(500+k); vis=(b.id==k).astype(np.float32); P=np.stack([I['X'],I['Y']],-1); nu=P.shape[1]
        G=b.gray.copy(); near=cv2.erode(vis,np.ones((3,3)))                     # keep neighbours' tone out of this muscle's edge
        s=1.0; G=np.where(vis>0,G,cv2.GaussianBlur(G*near,(0,0),1.2)/np.maximum(cv2.GaussianBlur(near,(0,0),1.2),1e-3)).astype(np.float32)
        Tu=np.gradient(P,axis=1)*(nu-1); Tv=np.gradient(P,axis=0); Tv/=np.linalg.norm(Tv,axis=2,keepdims=True)+1e-9; wid=np.abs(Tu[...,0]*Tv[...,1]-Tu[...,1]*Tv[...,0])
        dk,lt=(MD,ML) if mt['name']=='meridianus' else (D,LT)
        if mt['name']=='meridianus': pass
        dk+=lines_along(P,wid,I['ten'],G,vis,mt,r,.27); dk+=lines_across(P,wid,I['V'],I['ten'],G,vis,mt,r,.25); dk+=rim_lines(I,G,vis,mt,r)
        lt+=lines_along(P,wid,I['ten'],G,vis,mt,r,.27,phase=1,light=True); lt+=lines_across(P,wid,I['V'],I['ten'],G,vis,mt,r,.25,light=True,lo=.74)
        if dk is D: HI+=lines_along(P,wid,I['ten'],G,vis,mt,r,.27,phase=1,light=2)
    pk={}
    for n,L in dict(D=D,L=LT,H=HI,MD=MD,ML=ML).items(): a,o=E._pack(L); pk[n+'p']=a.astype(np.float32); pk[n+'o']=o
    hip=np.isin(b.id,[i for i,I in enumerate(info) if I['m']['name'].startswith('gluteus')]); low=np.arange(b.mask.shape[0])[:,None]>58.6*PB; pk['hips']=hip|(low&~np.isin(b.id,[i for i,I in enumerate(info) if I['m']['name'] in ('fascia','meridianus')])&(np.abs(np.arange(b.mask.shape[1])[None]-CX*PB)>5*PB)); pk['body']=(b.mask>0)&~pk['hips']; np.savez_compressed(f'{C}/plate.npz',**pk); print({k:v.shape for k,v in pk.items()})
@functools.lru_cache(1)
def load_plate():
    if not os.path.exists(f'{C}/plate.npz'): make()
    return dict(np.load(f'{C}/plate.npz'))
def sep(name, pp, gain=1.0, y0=0, w=None, h=None):
    p=load_plate(); a=p[name+'p'].astype(np.float64); a[:,2]*=gain; a[:,1]-=y0; return E.strokes(None,w or W*pp,h or H*pp,pp,packed=(a,p[name+'o']))
@functools.lru_cache(1)
def _soft(): d=load_plate(); return [cv2.GaussianBlur(d[k].astype(np.float32),(0,0),2.0) for k in ('body','hips')]
def body(pp,w,h,y0=0):
    M=np.float32([[PB/pp,0,.5*PB/pp-.5],[0,PB/pp,y0*PB+.5*PB/pp-.5]]); return [smoothstep(.44,.56,cv2.warpAffine(m,M,(w,h),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP)).astype(np.float32) for m in _soft()]
if __name__=='__main__': make()
