"""Where the sun lands. Renders once, neutral, at 36 px/cm over front + wrap to the back, and is cached; art.py colours it."""
from window import *
from window import _lan
from atelier import light as Lt
import os, hashlib
HERE=os.path.dirname(os.path.abspath(__file__)); Q=36.; EX=(-2.,98.); EY=(-3.,85.)      # cm on the front canvas; x runs on past the side seam
PIGEON='M12 33L20 29C20 20 26 15 33 15C41 15 45 21 46 29C48 36 58 41 67 48C78 57 90 71 98 82L92 87C86 83 80 81 75 80C70 85 64 88 57 88L57 95L62 97L48 97L52 94L52 89L46 88L46 95L50 97L37 97L41 94L41 86C27 81 19 70 20 57C20 50 24 44 24 39C21 36 17 35 12 33Z'
def _leaves(W,H,q,seed,n=26):
    """a branch outside the window: overlapping leaf blades on arcs, in window space"""
    r=np.random.default_rng(seed); d=[]
    for x,y,a,n,k in ((-4,1,.32,20,1.),(-3,17,-.12,12,1.),(8,-3,.80,15,.95),(-4,30,.0,7,.9)):
        for i in range(n):
            x+=1.7*math.cos(a); y+=1.7*math.sin(a); a+=r.normal(0,.12)+.018; tp=1-.45*i/n
            for sg in (-1,1):
                if r.random()<.18: continue
                t=a+sg*r.uniform(.45,1.2); L=r.uniform(2.6,4.4)*tp*k; w=L*r.uniform(.30,.42); ex,ey=x+L*math.cos(t),y+L*math.sin(t); px,py=-math.sin(t)*w,math.cos(t)*w; mx,my=x+.42*L*math.cos(t),y+.42*L*math.sin(t)
                d.append(f'M{x*20:.1f} {y*20:.1f}Q{(mx+px)*20:.1f} {(my+py)*20:.1f} {ex*20:.1f} {ey*20:.1f}Q{(mx-px)*20:.1f} {(my-py)*20:.1f} {x*20:.1f} {y*20:.1f}Z')
    m=path_mask(''.join(d),W,H,(0,0,W/q*20,H/q*20)); return m
def field(quad, pen=(2.2,8.5), glass=None, seed=5, stone=False, leaves=0, bird=True, clear=None, old=.8):
    key=hashlib.md5(repr((quad,pen,glass,seed,leaves,bird,clear,old,stone,'v15')).encode()).hexdigest()[:10]; f=f'{HERE}/cache/field_{key}.npz'
    if os.path.exists(f): return np.load(f)['L'].astype(np.float32)
    (x0,y0),(wx,wy),(hx,hy)=quad; q=Q; ww=int(math.hypot(wx,wy)*q); wh=int(math.hypot(hx,hy)*q); g,lab=window(1400); r=np.random.default_rng(seed); n=lab.max()
    if stone:                                              # the shaded opening between the panes, never outside them
        L=field(quad,pen,seed=seed,leaves=0,bird=False,clear=clear,old=old); a=cv2.resize(np.clip(L*1.6,0,1),None,fx=1/3,fy=1/3,interpolation=cv2.INTER_AREA); k=int(5.6*q/3)|1; a=cv2.morphologyEx(a,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k))); L=cv2.resize(cv2.GaussianBlur(a,(0,0),1.5),(L.shape[1],L.shape[0]),interpolation=cv2.INTER_LINEAR); np.savez_compressed(f,L=L.astype(np.float16)); return L
    g=cv2.resize(g,(ww,wh),interpolation=cv2.INTER_AREA); lb=lab.astype(np.float32); lb=cv2.dilate(lb,np.ones((13,13))); lab=cv2.resize(lb,(ww,wh),interpolation=cv2.INTER_NEAREST).astype(int)
    # hand-made panes: each its own density and its own ripples, a few crown-glass bullions
    gain=np.r_[1,r.uniform(1-.36*old,1.05,n)].astype(np.float32); off=np.r_[0,r.uniform(0,30,n)].astype(np.float32); cl=[lab[int(v*wh),int(u*ww)] for u,v in (clear or [])]
    ph=noise(ww+int(31*q),wh,5.2*q,seed+1,2); ph=cv2.GaussianBlur(ph,(0,0),.24*q); yy,xx=np.mgrid[0:wh,0:ww].astype(np.float32); ph=cv2.remap(ph,xx+off[lab]*q,yy,cv2.INTER_LINEAR); dg=lambda f,a,b: cv2.Scharr(f,-1,a,b)/32*q
    gx,gy=dg(ph,1,0),dg(ph,0,1); k=2.6*old; det=(1+k*dg(gx,1,0))*(1+k*dg(gy,0,1))-(k*dg(gx,0,1))**2; ca=np.minimum(1/(np.abs(det)+.20),3.); ed=np.abs(cv2.Laplacian(lab.astype(np.float32),-1))>0; ca=np.where(ed,1,ca); ca/=ca.mean(); ca=1+(ca-1)*.34*old; ca=np.where(ca>1.18,1.18+(ca-1.18)*.35,ca); ca=cv2.GaussianBlur(ca,(0,0),.03*q)
    for c in cl: ca[lab==c]=1; gain[c]=1.30
    a=g*ca*gain[lab]
    if bird:
        s=.185*ww; by=bars()[1]/ASP*wh-.012*ww; bx=(X0[1]+A*.40)*ww; m=path_mask(PIGEON,int(s),int(s),(0,0,100,100)); m=np.pad(m,1); X=int(bx-s/2); Y=int(by-s*.97); a[Y:Y+m.shape[0],X:X+m.shape[1]]*=1-m
    if glass is not None:
        pal=np.stack([Lt.lin(c) for c in glass['colors']]); pk=r.choice(len(pal),n,p=glass.get('p')); pk=np.r_[0,pk]; col=pal[pk]*r.uniform(.8,1.15,(n+1,1)); 
        for c in cl: col[c]=[1.1,1.05,.9]
        dn=noise(ww,wh,3.2*q,seed+9,2)-.5; a=a[...,None]*np.maximum(col[lab].astype(np.float32),1e-3)**(1+.5*dn+.08)[...,None]
    pad=int(1.2*q); a=cv2.copyMakeBorder(a,pad,pad,pad,pad,cv2.BORDER_CONSTANT); hh,wd=a.shape[:2]; t=(1-np.linspace(0,1,hh))[:,None].astype(np.float32); lo,hi=pen[0]/20*q,pen[1]/20*q; rad=lo*(hi/lo)**t; lv=np.geomspace(lo,hi,6); pos=np.clip(np.log(rad/lo)/math.log(hi/lo)*5,0,5); I=np.zeros_like(a)
    for j in range(6):
        wt=np.clip(1-np.abs(pos-j),0,1); wt=wt[...,None] if a.ndim==3 else wt; I+=(Lt._disc(a,lv[j])*wt).astype(np.float32)
    if leaves:                                             # leaves are far from the wall, so their shadow is an overlap of sun discs
        lf=1-_leaves(wd//2,hh//2,q/2,seed+20); lf=Lt._disc(lf.astype(np.float32),.62*q/2); lf=cv2.resize(lf,(wd,hh),interpolation=cv2.INTER_LINEAR); lf=1-leaves*(1-smoothstep(.05,.95,lf)); I*=lf[...,None] if a.ndim==3 else lf
    W,H=int((EX[1]-EX[0])*q),int((EY[1]-EY[0])*q); o=np.array([x0-EX[0],y0-EY[0]]); P=np.float32([o,o+[wx,wy],o+[wx+hx,wy+hy],o+[hx,hy]])*q; src=np.float32([[pad,pad],[wd-pad,pad],[wd-pad,hh-pad],[pad,hh-pad]])
    L=cv2.warpPerspective(I,cv2.getPerspectiveTransform(src,P),(W,H),flags=cv2.INTER_LINEAR); np.savez_compressed(f,L=L.astype(np.float16)); return L
if __name__=='__main__':
    import time; t=time.time(); L=field(((9,1),(31,6),(30,77)),clear=[(.36,.60)]); print(L.shape,L.max(),time.time()-t); save('cache/field.png',tone(np.clip(L[::3,::3],0,1.4)/1.4,['#000000','#7a3a10','#ffcf80','#fff6e0']))
