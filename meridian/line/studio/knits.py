"""Knurl on the plain sweater, the back of Vault from its front"""
import sys
from sleeves import *
def sleeve(a,pit=480,hy=(196,215,270,340,400,452,480),hx=(150,160,173,187,198,201,197),end=802):
    """cylinder coordinates of both arms: s down the arm in cm, th around it, mask"""
    al=a[...,3]>128; yy,xx=np.mgrid[0:H,0:W].astype(np.float32); cy=(yy-28)*.452; cx=(xx+44.96)*.452
    hole=np.interp(cy[:,0],hy,hx); out=[]
    for mir in (0,1):
        A=al[:,::-1] if mir else al; e0=np.argmax(A,1).astype(np.float32); run=np.zeros(H,np.float32)
        for y in range(H):
            r=A[y]; 
            if not r.any(): continue
            i=int(e0[y]); q=np.argmin(r[i:]) ; run[y]=i+q if q>0 else W
        e1=np.where(np.arange(H)<Y(pit),np.minimum(run,hole/.452-44.96),run); from scipy.signal import medfilt; e0=cv2.GaussianBlur(medfilt(e0,41).astype(np.float32)[None],(0,0),6)[0]; e1=cv2.GaussianBlur(medfilt(e1.astype(np.float32),41).astype(np.float32)[None],(0,0),6)[0]
        x=W-1-xx if mir else xx; u=np.clip((x-e0[:,None])/np.maximum(e1-e0,1)[:,None]*2-1,-.985,.985); half=(e1-e0)/2; m=((x>=e0[:,None]-3)&(x<=e1[:,None])&(cy>hy[0])&(cy<end)).astype(np.float32)
        s=((yy-Y(196))-(x-(e0+half)[:,None])*.16)/CM; out.append((s,np.arcsin(u)*half[:,None]/CM,m,u))
    return out
def knurl(back=False):
    a=rd('blank/kb.png' if back else 'blank/kf.png'); s5=low(a,3.2); o=a.copy(); tf=rd('blank/tf.png'); hi=a[...,:3]-s5
    # compact merino instead of mohair: half of the fluff goes
    rib=np.zeros((H,W),np.float32); rib[int(Y(776)):]=1; rib=cv2.GaussianBlur(rib,(0,0),8); neck=np.zeros((H,W),np.float32); cv2.ellipse(neck,(int(X(400)),int(Y(140))),(int(118/.452),int(92/.452)),0,0,360,1.,-1); neck=cv2.GaussianBlur(neck,(0,0),5) if not back else poly([(296,100),(318,118),(345,152),(400,158),(455,152),(482,118),(504,100)],3); keep=np.maximum(rib,neck)[...,None]
    o[...,:3]=a[...,:3]*keep+(s5+hi*.42)*(1-keep); base=o.copy(); L=light(base,6)
    for s,c,m,u in sleeve(a):
        wob=(np.clip(cv2.GaussianBlur(np.log(np.maximum(L,.05)),(0,0),4),-1.5,1.5))*.10; s=s+wob; p=.62; ph=math.radians(31); q=c*math.cos(ph); r=s*math.sin(ph)*1.0; A=(q+r)/p; B=(q-r)/p; tri=lambda v:np.abs((v%1)*2-1); ha,hb=1-tri(A),1-tri(B); hgt=np.minimum(ha,hb)                    # pyramids
        lod=np.clip((1-np.abs(u))*3.2,0,1)                              # at the rim the diamonds run together
        gx=cv2.Sobel(hgt.astype(np.float32),cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(hgt.astype(np.float32),cv2.CV_32F,0,1,ksize=3)/8; lx,ly=(-.55,-.7); rel=np.clip(1+(-(gx*lx+gy*ly))*7.5*lod,.12,2.6)
        rings=np.zeros((H,W),np.float32); 
        for at in (25.,52.): rings=np.maximum(rings,np.clip((1.05-np.abs(s-at))/.07,0,1))
        end=np.clip((s-1.6)/.5,0,1)*np.clip((57.4-s)/.3,0,1); mk=cv2.GaussianBlur(m,(0,0),1.6)*end
        f=lin(base[...,:3]/255.); peak=np.clip((hgt-.34)/.4,0,1); rng=np.random.default_rng(6); yarn=cv2.GaussianBlur(rng.standard_normal((H,W)).astype(np.float32),(0,0),1.); yarn/=yarn.std(); steel=hexlin('#8b9198')
        lum=np.clip(L,.18,4)**.8; k=(.012+.135*peak*(1+.28*yarn))*rel*lum; kn=k[...,None]*(steel/steel.max()); kn=np.maximum(kn,f*.55)
        # the rings: a smooth satin tube around the arm
        z=np.zeros((H,W),np.float32); 
        for at in (25.,52.): v=(s-at)/1.05; z=np.maximum(z,np.where(np.abs(v)<1,np.exp(-((v+.32)/.26)**2)*.9+np.exp(-((v-.6)/.2)**2)*.12,0))
        glow=.35+.9*np.exp(-((u+.35)/.32)**2)+.5*np.exp(-((u-.62)/.2)**2); rg=(.010+.17*z*glow)[...,None]*np.float32([1.03,1.,.98]); gap=np.zeros((H,W),np.float32)
        for at in (25.,52.): gap=np.maximum(gap,np.clip(1-np.abs(np.abs(s-at)-1.12)/.12,0,1))
        cloth=kn*(1-rings[...,None])+rg*rings[...,None]; cloth*=(1-.7*gap)[...,None]; o=put(o,np.clip(cloth,0,1),mk)
    if back: o=noonline(o)
    return o
def noonline(a,top=190,end=842,lum=.115,w=.46):
    """the raised noon line and its eyelet"""
    c=curve([(402,top),(402,(top+end)/2),(402,end)],s=0) if False else np.stack([np.full(900,X(402.5)),np.linspace(Y(top),Y(end),900)],1).astype(np.float32); off,al=band(c,w*CM/2+7); hw=w*CM/2; m=np.clip(hw+.5-np.abs(off),0,1); v=np.clip(-off/hw,-1,1); L=np.clip(light(a,9),.3,3)**.8
    # off<0 lies to the right of a line that runs down; the light comes from the left
    k=lum*(.30+1.1*np.clip(.25-v*.9,0,1.2))*L; sh=np.clip(1-np.abs(-off-(hw+2.4))/3.6,0,1)*.62; o=shade(a,sh*(1-m)); o=put(o,k[...,None]*np.float32([1.02,1,.98]),m); return eyelet(o,402.5,182)
def vault_back():
    a=hflip(load('ph/seq-7.1.png')); r=30; cx,cy=X(400),Y(305)
    # inside the collar you see its far side from the front; from behind the collar is simply taller
    gx,gy=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); return a
if __name__=='__main__':
    sv=lambda n,a:cv2.imwrite(D+f'done/{n}.png',np.clip(a+.5,0,255).astype(np.uint8)); J={'kn06-f':lambda:knurl(),'kn06-b':lambda:knurl(True)}
    for n in sys.argv[1:] or list(J): sv(n,J[n]()); print(n,flush=True)
