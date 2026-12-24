"""TOTALITY's own corona engine: a perfect conductor in the shape of anything (a ball, a numeral), its field lines solved, plasma hung on them."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
import numpy as np, cv2, math, os
from scipy.ndimage import gaussian_filter1d as gf
from atelier import *
D=os.path.dirname(os.path.abspath(__file__)); C=D+'/cache'
def resamp(p,step):
    p=np.r_[p,p[:1]]; d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; n=int(round(d[-1]/step)); t=np.arange(n)*d[-1]/n; return np.stack([np.interp(t,d,p[:,i]) for i in (0,1)],1)
def tab(k0,oc,seed,g=.72,tn=1<<14):
    out=np.zeros(tn); amp=1; rr=np.random.default_rng(seed)
    for o in range(oc):
        k=k0*2**o; c=rr.random(k); c=np.r_[c[-2:],c,c[:3]]; f=np.arange(tn)/tn*k; i=f.astype(int); t=f-i; p0,p1,p2,p3=c[i+1],c[i+2],c[i+3],c[i+4]
        out+=amp*(p1+.5*t*(p2-p0+t*(2*p0-5*p1+4*p2-p3+t*(3*(p1-p2)+p3-p0))))-amp*.5; amp*=g
    return (out/out.std()).astype(np.float32)
def solve(name,bodies,w,h,seed,R,layers=4,depth=.5,step=.55,gp=7,loops=1.):
    """bodies: closed outlines (cm). returns low-res phi (log-distance like, 0 on the surface) and psi per layer + anchor points. R = typical radius in cm, for scale."""
    f=f'{C}/field_{name}.npz'
    if os.path.exists(f): return dict(np.load(f))
    import shapely; Z=[];B=[];own=[]; r=np.random.default_rng(seed)
    for i,b in enumerate(bodies):
        P=shapely.Polygon(b); In=P.buffer(-depth,join_style=1); In=max(In.geoms,key=lambda g:g.area) if hasattr(In,'geoms') else In
        q=resamp(np.asarray(In.exterior.coords)[:-1],step); s=resamp(np.asarray(P.exterior.coords)[:-1],step*.8); Z.append(q@[1,1j]); B.append(s@[1,1j]); own+= [i]*len(q)
    own=np.array(own); z=np.concatenate(Z); b=np.concatenate(B); bo=np.concatenate([[i]*len(x) for i,x in enumerate(B)]); n=len(z); nb=len(bodies)
    # charges so each body sits at one constant potential and carries one unit of flux
    A=np.log(np.abs(b[:,None]-z[None])); M=np.zeros((len(b)+nb,n+nb)); M[:len(b),:n]=A
    for i in range(nb): M[:len(b),n+i]=-1.*(bo==i); M[len(b)+i,:n]=(own==i)*50
    rhs=np.zeros(len(b)+nb); rhs[len(b):]=50; reg=1e-3*np.eye(n+nb); sol=np.linalg.lstsq(np.vstack([M,reg]),np.r_[rhs,np.zeros(n+nb)],rcond=None)[0]; q0=sol[:n]; V=sol[n:]
    Q=[q0]
    for l in range(layers):
        q=q0.copy()
        for i in range(nb):
            m=own==i; k=m.sum(); g=np.zeros(k); L=k*step
            for _ in range(int(max(6,L/7))): c=r.uniform(0,k); s_=r.uniform(.5,1.6)/step; g+=r.choice([-1,1],p=[.4,.6])*r.uniform(.4,1.)*np.exp(-(((np.arange(k)-c+k/2)%k-k/2)/s_)**2)/s_
            g-=g.mean(); q[m]+=g*loops*.10*(L/(2*math.pi*R))**0
        Q.append(q)
    Q=np.array(Q); gw,gh=int(w*gp),int(h*gp); X,Y=np.meshgrid((np.arange(gw)+.5)*w/gw,(np.arange(gh)+.5)*h/gh); W=X+1j*Y; phi=np.zeros((gh,gw)); psi=np.zeros((layers,gh,gw)); an=[]; off=0
    phi=np.zeros((gh,gw))
    for i in range(nb):
        zz=Z[i]; qq=Q[:,off:off+len(zz)]; S=np.cumsum(qq,axis=1); prev=None
        for j in range(len(zz)):
            d=W-zz[j]; phi+=qq[0,j]*np.log(np.abs(d)+1e-9)
            if prev is not None: a=np.angle(prev/d); psi+=S[1:,j-1][:,None,None]*a
            prev=d
        an.append((zz[-1].real,zz[-1].imag)); off+=len(zz)
    phi=phi-V.min(); np.savez(f,phi=phi.astype(np.float32),psi=psi.astype(np.float32),anchor=np.array(an)); return dict(np.load(f))
def corona(name,w,h,pp,F,dist,seed=7,R=20.,streamers=((0.,1.,.2),),fil=1.,base=.10,decay=(2.6,3.6),nb=1,nbq=1.):
    """dist = distance to the surface in cm (positive outside), at pp. returns L (relative light)"""
    W,H=dist.shape[1],dist.shape[0]; X=((np.arange(W)+.5)*w/W)[None]; Y=((np.arange(H)+.5)*h/H)[:,None]; tn=1<<14; up=lambda a:cv2.resize(a,(W,H),interpolation=cv2.INTER_CUBIC)
    phi=np.maximum(up(F['phi']),0); th=sum(np.arctan2(Y-a[1],X-a[0]) for a in F['anchor']).astype(np.float32); L=np.zeros((H,W),np.float32); r=np.random.default_rng(seed); lay=len(F['psi']); vv=np.arange(tn)/tn*2*math.pi; ang=lambda v:(v+math.pi)%(2*math.pi)-math.pi
    for l in range(lay):
        v=th+up(F['psi'][l]); gx=np.abs(np.diff(v,axis=1,append=v[:,-1:])); gy=np.abs(np.diff(v,axis=0,append=v[-1:])); gm=np.minimum(np.hypot(gx,gy),1)*pp; ix=((v/(2*math.pi))%1*tn).astype(np.float32); look=lambda T:cv2.remap(np.r_[T,T[:1]][None],ix,np.zeros_like(ix),cv2.INTER_LINEAR)
        fine=look(tab(60*nb,5,seed*31+l*7)); mid=look(tab(20*nb,3,seed*31+l*7+1)); aa=np.clip(.55*R/20*9/(gm*R/2+3),0,1.35); near=smoothstep(-.02,.45,phi)
        fl=np.exp((fine*.62*aa+mid*.40)*fil*(.25+.75*near)); env=np.zeros(tn)
        for a,s,wd in streamers: env+=s*r.uniform(.75,1.2)*np.exp(-(np.abs(ang(vv-a-r.normal(0,.10)))/(wd*r.uniform(.75,1.25)))**1.7)
        e=look(env.astype(np.float32)); pin=e**(1+2.6*np.clip(phi,0,1.2)); plume=base+.16*np.clip(mid*.5+.5,0,1.5)
        L+=fl*(pin*np.exp(-phi*decay[0])*1.25+plume*np.exp(-phi*decay[1])); del v,ix,fine,mid,fl,e,pin,plume,gm
    L*=.24*4/lay; d=np.maximum(dist,0)/R; gy,gx=np.gradient(cv2.GaussianBlur(phi,(0,0),.12*pp)); fx=np.hypot(gx,gy)*pp*R/nbq*np.exp(phi/nbq); del gx,gy; L=L*np.clip(fx,0,1.25)**.9; L=L/(1+L/.60)+.95*np.exp(-d*42)+.16*np.exp(-d*9); L*=np.clip(dist*pp+.5,0,1)
    return L,phi

def ball(px=2800):
    """a real basketball seen by earthshine: pebbled hide, eight panels, sunk channels, an air valve. returns normals-based light passes on a unit disc"""
    f=f'{C}/ball.npz'
    if os.path.exists(f): return dict(np.load(f))
    from scipy.spatial import cKDTree
    g=((np.arange(px)+.5)/px*2-1)*1.004; X,Y=np.meshgrid(g,g); r2=X*X+Y*Y; ins=r2<1.0; x,y=X[ins],Y[ins]; z=np.sqrt(1-x*x-y*y); P=np.stack([x,-y,z],1)
    def rot(ax,a): c,s=math.cos(a),math.sin(a); return np.array({'x':[[1,0,0],[0,c,-s],[0,s,c]],'y':[[c,0,s],[0,1,0],[-s,0,c]],'z':[[c,-s,0],[s,c,0],[0,0,1]]}[ax])
    Rm=rot('z',math.radians(-24))@rot('x',math.radians(17))@rot('y',math.radians(-13)); q=(P@Rm).astype(np.float64)
    d1=np.abs(np.arcsin(q[:,0])); d2=np.abs(np.arcsin(q[:,1])); rho=np.maximum(q[:,1]**2+q[:,2]**2,1e-6); fn=lambda p:np.abs(p[:,0])-(.585-.150*(p[:,2]**2-p[:,1]**2)/np.maximum(p[:,1]**2+p[:,2]**2,1e-6)); e=1e-3; f0=fn(q); G=np.stack([(fn(q+np.eye(3)[i]*e)-f0)/e for i in range(3)],1); G-=(G*q).sum(1,keepdims=True)*q; d3=np.abs(f0)/np.maximum(np.linalg.norm(G,axis=1),.3)
    ds=np.minimum(np.minimum(d1,d2),d3); sw=.0265; seam=1-smoothstep(sw*.80,sw*1.12,ds); vd=np.linalg.norm(q-np.array([.215,.235,math.sqrt(1-.215**2-.235**2)]),axis=1)
    n=30000; i=np.arange(n)+.5; ph=np.arccos(1-2*i/n); t=math.pi*(1+5**.5)*i; rr=np.random.default_rng(5); N=np.stack([np.cos(t)*np.sin(ph),np.sin(t)*np.sin(ph),np.cos(ph)],1)+rr.normal(0,.0030,(n,3)); dd,ii=cKDTree(N).query(q,k=2,workers=1); sp=.0205; gap=(dd[:,1]-dd[:,0])/sp; hi=np.clip(gap*1.9,0,1); peb=(1-(1-hi)**2)*(.8+.4*rr.random(n)[ii[:,0]])
    h=.0052*peb*(1-smoothstep(sw*1.5,sw*.9,ds))-.017*(1-smoothstep(sw*.30,sw*1.25,ds)**1.0); va=smoothstep(.030,.022,vd); h=h*(1-va)-.004*va-.02*smoothstep(.0085,.006,vd)+.004*np.exp(-((vd-.0245)/.0035)**2)
    Hm=np.zeros((px,px),np.float32); Hm[ins]=h; Hm=cv2.GaussianBlur(Hm,(0,0),px/2800*1.1); s=px/2/1.004; gy,gx=np.gradient(Hm); gx,gy=gx[ins]*s,gy[ins]*s; nx,ny,nz=x-gx*1.,y-gy*1.,z; l=np.sqrt(nx*nx+ny*ny+nz*nz); nx/=l;ny/=l;nz/=l
    out={}
    def put(v): a=np.zeros((px,px),np.float32); a[ins]=v; return a.astype(np.float16)
    # earthshine: huge soft source up left of the viewer; rim: the sun's own corona grazing the limb from behind
    Ld=np.array([-.42,-.55,.72]); Ld/=np.linalg.norm(Ld); dif=np.clip(nx*Ld[0]+ny*Ld[1]+nz*Ld[2],0,1); hv=Ld+[0,0,1]; hv/=np.linalg.norm(hv); spc=np.clip(nx*hv[0]+ny*hv[1]+nz*hv[2],0,1)**26
    ao=1-.55*seam-.35*(1-np.clip(hi,0,1))*(1-seam); rad=np.sqrt(x*x+y*y); out['earth']=put((dif**1.3*.9+.08)*ao); out['spec']=put(spc*(1-seam*.8)); ro=np.clip((nx*x+ny*y)/np.maximum(rad,1e-3),0,1); out['rim']=put(np.clip(ro-.80,0,.2)*5*smoothstep(.86,1.,rad)*(1-.5*seam)); 
    up=np.clip(-ny,0,1); out['top']=put(np.clip(-ny*.95+.25*nz-.35,0,1)*np.exp(-((x**2+(y+1)**2)/.42))); out['seam']=put(seam); np.savez(f,**out); return dict(np.load(f))

def prominences(w,h,pp,outs,seed,scale,size=1.):
    """loops and torn jets of hydrogen standing on the limb. outs = [(x,y,nx,ny)] feet and normals"""
    r=np.random.default_rng(seed); P=[]
    for (x,y,nx,ny) in outs:
        hg=r.uniform(.05,.13)*scale*size; wd=r.uniform(.03,.075)*scale*size; ln=r.uniform(-1.,1.)
        for j in range(int(r.integers(16,28))):
            t=np.linspace(0,1,60); c0=r.uniform(-.8,.8)*wd; w1=wd*r.uniform(.25,1); h1=hg*r.uniform(.3,1)*(1-.5*abs(c0)/wd)
            if r.random()<.6: a=c0+w1*(t*2-1); u=h1*np.sin(math.pi*t)**.75
            else: a=c0+w1*.5*t**2*r.choice([-1,1]); u=h1*1.15*t
            a=a+ln*u*.7+.006*scale*np.sin(t*r.uniform(8,20)+j)*.5; u=u-.012*scale+.003*scale*np.sin(t*17+j); P.append(dict(pts=np.stack([x+nx*u-ny*a,y+ny*u+nx*a],1),width=np.full(60,max(.018,r.uniform(.006,.016)*scale*.8)),power=r.uniform(.3,1.)*(.6+.4*np.sin(t*9+j)),taper=.12))
    from atelier import light as Lt
    m=Lt._strands(P,int(round(w*pp)),int(round(h*pp)),pp,1,.12,1.8)[...,0]*.5; return m+Lt.soft(m,.012*scale*pp)*.6
