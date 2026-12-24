"""the receipt as a real sheet: a flat strip rolled isometrically around oblique axes, then rasterised with its own uv"""
import numpy as np, math, numba as nb
W,LEN=14.4,86.0                          # width and length of the paper, cm
SLOT=(48.6,20.4); ROT=5.0                # where it leaves the cloth (front canvas cm), lean of the whole strip in degrees
# (v0 along strip, axis tilt deg, radius, angle deg; + rolls towards the viewer)
BENDS=[(1.6,0,5,26),(6.0,-3,7,-42),(11.5,4,9,22),(16.6,11,2.25,356),(33.0,-5,6,20),(37.5,-9,9,-40),(46,8,8,34),(53.6,-6,.08,-15),(54.4,-6,1.2,16),(58,7,9,-30),(67,-7,7,26),(74,4,8,-20)]
def noise1(u,v,seed,scale):
    g=np.random.default_rng(seed); s=0
    for i in range(9):
        a=g.uniform(0,6.28); k=6.28/scale*g.uniform(.6,1.8); s=s+np.sin((u*np.cos(a)+v*np.sin(a))*k+g.uniform(0,6.28))*g.uniform(.4,1)
    return s/4
def mesh(nu=66,nv=1500):
    u,v=np.meshgrid(np.linspace(-W/2,W/2,nu),np.linspace(0,LEN,nv)); 
    # soft pocket creases: a few ridges, distance based
    z=.055*noise1(u,v*.6,3,9)
    g=np.random.default_rng(12)
    for i in range(15):
        cu,cv,a=g.uniform(-W/2,W/2),g.uniform(2,LEN-3),g.uniform(-1.1,1.1); 
        if 14<cv<31: continue
        du=(u-cu)*np.cos(a)+(v-cv)*np.sin(a); dn=-(u-cu)*np.sin(a)+(v-cv)*np.cos(a); ln=g.uniform(1.5,4.5); z=z+g.choice([-1,1])*g.uniform(.03,.085)*np.exp(-(du/ln)**2)*np.exp(-np.abs(dn)/g.uniform(.5,1.1))
    P=np.stack([u,v,z],-1)
    for v0,ph,R,th in BENDS[::-1]:
        s=np.sign(th); T=math.radians(abs(th)); f=math.radians(ph); a=np.array([math.cos(f),math.sin(f)]); p=np.array([-math.sin(f),math.cos(f)])
        X,Y,Z=P[...,0],P[...,1]-v0,P[...,2]*s; al=X*a[0]+Y*a[1]; fd=u*p[0]+(v-v0)*p[1]; d=X*p[0]+Y*p[1]; t=np.clip(fd/R,0,T); rest=np.where(fd>R*T,d-R*T,np.where(fd<0,d,0.))
        # local frame: centre at height R; tangent rotates by t
        dd=np.where(fd<0,d,(R-Z)*np.sin(t)+rest*np.cos(t)); zz=np.where(fd<0,Z,R-(R-Z)*np.cos(t)+rest*np.sin(t))
        P=np.stack([al*a[0]+dd*p[0],al*a[1]+dd*p[1]+v0,zz*s],-1)
    r=math.radians(ROT); x=P[...,0]*math.cos(r)-P[...,1]*math.sin(r); y=P[...,0]*math.sin(r)+P[...,1]*math.cos(r)
    return np.stack([x+SLOT[0],y+SLOT[1],P[...,2]],-1).astype(np.float64),u,v
@nb.njit(cache=True)
def _tri(P,U,V,W_,H_,pp,x0,y0):
    zb=np.full((H_,W_),-1e9,np.float32); uv=np.zeros((H_,W_,3),np.float32); nv,nu=P.shape[:2]
    for j in range(nv-1):
        for i in range(nu-1):
            for k in range(2):
                if k==0: a=(j,i);b=(j,i+1);c=(j+1,i)
                else: a=(j+1,i+1);b=(j+1,i);c=(j,i+1)
                ax=(P[a[0],a[1],0]-x0)*pp-.5;ay=(P[a[0],a[1],1]-y0)*pp-.5;bx=(P[b[0],b[1],0]-x0)*pp-.5;by=(P[b[0],b[1],1]-y0)*pp-.5;cx=(P[c[0],c[1],0]-x0)*pp-.5;cy=(P[c[0],c[1],1]-y0)*pp-.5
                D=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
                if abs(D)<1e-9: continue
                for y in range(max(0,int(np.ceil(min(ay,by,cy)))),min(H_-1,int(np.floor(max(ay,by,cy))))+1):
                    for x in range(max(0,int(np.ceil(min(ax,bx,cx)))),min(W_-1,int(np.floor(max(ax,bx,cx))))+1):
                        q=((x-ax)*(cy-ay)-(cx-ax)*(y-ay))/D; r=((bx-ax)*(y-ay)-(x-ax)*(by-ay))/D; 
                        if q<-1e-6 or r<-1e-6 or q+r>1+1e-6: continue
                        z=P[a[0],a[1],2]*(1-q-r)+P[b[0],b[1],2]*q+P[c[0],c[1],2]*r
                        if z>zb[y,x]:
                            zb[y,x]=z; uv[y,x,0]=U[a[0],a[1]]*(1-q-r)+U[b[0],b[1]]*q+U[c[0],c[1]]*r; uv[y,x,1]=V[a[0],a[1]]*(1-q-r)+V[b[0],b[1]]*q+V[c[0],c[1]]*r; uv[y,x,2]=1. if D>0 else -1.
    return zb,uv
BOX=(31.,19.,63.,81.)                     # window of the front canvas the receipt lives in
def raster(pp):
    P,u,v=mesh(); return _tri(P,u,v,int(round((BOX[2]-BOX[0])*pp)),int(round((BOX[3]-BOX[1])*pp)),float(pp),BOX[0],BOX[1])

if __name__=='__main__':
    P,u,v=mesh(); c=P[:,33]
    for k in range(0,1500,60): print(round(v[k,0],1),c[k].round(1))
