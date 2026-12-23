"""nave_grade.py draft|final : adds the beam from the real 3D positions, then develops the picture"""
import sys, os, math, numpy as np, cv2
W=os.path.dirname(os.path.abspath(__file__)); M=sys.argv[1]; z=np.load(f'{W}/_cache/nave_{M}.npz'); a=z['a'].astype(np.float32); H,Wd=a.shape[:2]; cam,hole,patch=z['cam'],z['hole'],z['patch']; F,sx,sy,yaw,R=[float(z[k]) for k in('f','sx','sy','yaw','R')]
fw=np.array([-math.sin(yaw),math.cos(yaw),0]); rt=np.array([math.cos(yaw),math.sin(yaw),0]); up=np.array([0,0,1.])
def proj(P): d=np.asarray(P)-cam; k=d@fw; u=d@rt/k*F/36-sx; v=d@up/k*F/36-sy; return (u+.5)*Wd,H/2-v*Wd,k
jj,ii=np.mgrid[0:H,0:Wd].astype(np.float32); u=((ii+.5)/Wd-.5+sx)*36/F; v=((H/2-(jj+.5))/Wd+sy)*36/F; D=u[...,None]*rt+v[...,None]*up+fw; D/=np.linalg.norm(D,axis=2,keepdims=True)
ax=patch-hole; L=np.linalg.norm(ax); ax=ax/L; w0=cam-hole; b=D@ax; d=D@w0; e=ax@w0; den=np.maximum(1-b*b,1e-4); t=(b*e-d)/den; s=(e-b*d)/den; s=np.clip(s,0,L); t=np.maximum(np.einsum('ijk,ijk->ij',D,(hole+s[...,None]*ax-cam)),.1); X=cam+t[...,None]*D; off=X-(hole+s[...,None]*ax); dist=np.linalg.norm(off,axis=2); rr=.10+(R-.10)*s/L
sn=np.sqrt(den); edge=np.clip((1-(dist/rr)**2),0,1); core=2*rr*np.sqrt(edge)/sn; soft=np.exp(-(dist/(rr*2.1))**2)*rr*1.1/sn; wide=np.exp(-(dist/(rr*3+1.3))**1.25)*1.0
r=np.random.default_rng(6)
def nz(sz,seed): g=np.random.default_rng(seed).standard_normal((sz,sz)).astype(np.float32); return g
def fbm3(P,sc,seed):
    out=0; am=1
    for o in range(4):
        g=nz(64,seed+o); q=P*sc*2**o; x=q[...,0]*.8+q[...,1]*.35; y=q[...,2]+q[...,1]*.25; out=out+am*cv2.remap(g,np.mod(x,64).astype(np.float32),np.mod(y,64).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP); am*=.55
    return out/1.6
n=fbm3(X.astype(np.float32)+[7,3,20],.55,3); dust=np.clip(1+.34*n,.25,2.2); cth=-(D@ax); g=.55; ph=(1-g*g)/(1+g*g-2*g*cth)**1.5; ph=ph/2.2
along=.62+.55*np.exp(-s/5.)+.22*np.exp(-(L-s)/3.); fade=np.clip(s/.3,0,1)*np.clip((L-s)/.12,0,1)
beam=(core*.115+soft*.050)*dust*along*fade*ph+wide*.0065*np.clip(1+.5*n,0,3)*ph*np.clip(s/L+.25,0,1)
warm=np.array([1.,.90,.72],np.float32); im=a+beam[...,None]*warm
# motes
P=hole+ax*(r.uniform(.35,.995,260)[:,None]*L); q=r.normal(0,1,(260,3)); q-=(q@ax)[:,None]*ax; P=P+q*(.26*(.10+(R-.1)*(np.linalg.norm(P-hole,axis=1)/L))[:,None])*1.3; m=np.zeros((H,Wd),np.float32); k=Wd/1800
for p in P:
    x,y,zc=proj(p); 
    if 3<x<Wd-3 and 3<y<H-3: rad=max(.55,r.lognormal(-.35,.4)*1.25*k*14/zc); cv2.circle(m,(int(x*16),int(y*16)),int(rad*16),float(min(2.5,r.lognormal(-1.5,.8))),-1,cv2.LINE_AA,4)
m=cv2.GaussianBlur(m,(0,0),.7*max(k,.5)); im+=m[...,None]*warm*.10
x,y,zc=proj(hole); hd=np.hypot(ii-x,(jj-y)*1.0); im+=(np.exp(-(hd/(5.5*k))**2)*9+np.exp(-(hd/(26*k))**1.2)*.55)[...,None]*np.array([1,.97,.9],np.float32)
# lens and film
br=np.minimum(np.clip(im-.55,0,None),9); 
for sg_,am in((3,.10),(14,.07),(60,.045),(170,.03)): im=im+am*cv2.GaussianBlur(br,(0,0),sg_*k)
EV=float(os.environ.get('EV','.95')); x=im*2**EV
def curve(x): return x*(2.51*x+.03)/(x*(2.43*x+.59)+.14)
lum=(x@np.array([.2126,.7152,.0722],np.float32))[...,None]; y=.6*curve(x*.7)+.4*np.clip(x/np.maximum(lum,1e-6)*curve(lum*.7),0,1); y=np.clip(y,0,1); y=np.where(y<=.0031308,12.92*y,1.055*np.power(np.maximum(y,1e-7),1/2.4)-.055)
Y=(y@np.array([.2126,.7152,.0722],np.float32))[...,None]; y=Y+(y-Y)*.92; lo=np.clip(1-Y/.42,0,1); y=y+lo*np.clip(Y/.06,0,1)*np.array([-.012,.0,.016],np.float32); y=np.clip((y-.012)/.988,0,1)
y=y+.35*(y-cv2.GaussianBlur(y,(0,0),1.0*max(k,.6))); g=r.standard_normal((H,Wd,1)).astype(np.float32); g=cv2.GaussianBlur(g,(0,0),.6)[...,None]; y=np.clip(y+g*.017*(.4+Y*(1-Y)*3),0,1)
cv2.imwrite(f'{W}/nave_{M}.png',(y[...,::-1]*255+.5).astype(np.uint8)); print('patch at',[round(float(v)) for v in proj(patch)[:2]],'hole at',[round(float(v)) for v in proj(hole)[:2]],'black',(Y<.02).mean().round(3),'mean',y.mean().round(3))
