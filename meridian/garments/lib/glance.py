"""python3 glance.py gid out.png [x0,x1,z0,z1]  -- instant shaded view of a finished mesh (front | back), no ray tracing"""
import sys, os, numpy as np, numba as nb, cv2
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
@nb.njit(cache=True)
def ras(P,N,W,H):
    zb=np.full((H,W),-1e9,np.float32); im=np.zeros((H,W,3),np.float32)
    for t in range(P.shape[0]):
        a,b,c=P[t]; x0=max(int(min(a[0],b[0],c[0])),0); x1=min(int(max(a[0],b[0],c[0]))+1,W-1); y0=max(int(min(a[1],b[1],c[1])),0); y1=min(int(max(a[1],b[1],c[1]))+1,H-1); d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d)<1e-9: continue
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                u=((b[0]-x)*(c[1]-y)-(c[0]-x)*(b[1]-y))/d; v=((c[0]-x)*(a[1]-y)-(a[0]-x)*(c[1]-y))/d; w=1-u-v
                if u<-1e-4 or v<-1e-4 or w<-1e-4: continue
                z=u*a[2]+v*b[2]+w*c[2]
                if z>zb[y,x]:
                    zb[y,x]=z
                    for k in range(3): im[y,x,k]=u*N[t,0,k]+v*N[t,1,k]+w*N[t,2,k]
    return im,zb
def view(V,F,back,box,k):
    s=-1 if back else 1; x0,x1,z0,z1=box; W,H=int((x1-x0)*k),int((z1-z0)*k); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); vn=np.zeros_like(V)
    for i in range(3): np.add.at(vn,F[:,i],fn)
    vn/=np.maximum(np.linalg.norm(vn,axis=1,keepdims=True),1e-9); q=np.stack([(s*V[:,0]-x0)*k,(z1-V[:,2])*k,-s*V[:,1]],1); im,zb=ras(q[F].astype(np.float64),vn[F].astype(np.float64),W,H); n=im/np.maximum(np.linalg.norm(im,axis=2,keepdims=True),1e-6); n=n*[s,s,1]; n=np.where((n[...,1:2]>0),-n,n); L=np.array([-.55,-.62,.56]); d=np.clip(n@L,0,1)*.8+.2*np.clip(n[...,2]*.5+.5,0,1); zz=np.where(zb<-1e8,zb.min() if (zb>-1e8).sum()==0 else zb[zb>-1e8].min(),zb); ao=np.clip(1-.10*np.maximum(cv2.GaussianBlur(zz,(0,0),1.1*k)-zz,0),.45,1); return np.where((zb<-1e8)[...,None],.82,(d*ao)[...,None]*np.array([.80,.86,.84]))
def load(gid):
    z=np.load(f'{G}/{gid}/mesh.npz',allow_pickle=True); V,F=z['V'],z['F']; Vs,Fs=[V],[F]; n=len(V)
    for e in z['extra']:
        if e['kind']=='mesh': Vs.append(e['v']); Fs.append(e['f']+n); n+=len(e['v'])
    return np.vstack(Vs).astype(float),np.vstack(Fs).astype(int)
if __name__=='__main__':
    V,F=load(sys.argv[1]); a=[float(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 else [V[:,0].min()-3,V[:,0].max()+3,V[:,2].min()-3,V[:,2].max()+3]; k=900/(a[1]-a[0])
    cv2.imwrite(sys.argv[2],(np.clip(np.hstack([view(V,F,b,a,k) for b in (0,1)]),0,1)*255).astype(np.uint8)); print('top z',V[:,2].max().round(1),'box',np.round(a,1))
