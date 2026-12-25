"""Lost Cord on the plain hoodie: two laid ropes, whipped ends, pouch, ribbed bands"""
import sys
from goldin import *
def seam(a,c,w=1.5,dark=.62,lit=1.1,stitch=False):
    """a sewn line: a groove with a lit lip on its lower right side"""
    off,al=band(c,14); g=np.exp(-(off/w)**2)*dark; o=shade(a,np.clip(g,0,1)); l=np.exp(-((off+w*2.0)/(w*1.1))**2); L=light(a,5); b=base_of(a.astype(np.uint8)); f=lin(o[...,:3]/255.); o[...,:3]=enc(f*(1+l*lit*.6)[...,None])*255
    if stitch: q=(np.abs((al/11.)%1-.5)<.33)*np.exp(-((off-6.5)/1.5)**2); f=lin(o[...,:3]/255.); o[...,:3]=enc(f*(1+q*.75)[...,None])*255
    return o
def rope(a,c,half,end_gold=2.0,pitch=3.6,strands=3,tone=1.,shadow=.62):
    """c runs from the top to the loose end; half = half its width in pixels"""
    c=np.asarray(c,np.float32); off,al=band(c,half+26); T=float(np.linalg.norm(np.diff(c,axis=0),axis=1).sum()); u=off/half; s=al
    bx=np.interp(al,np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))],np.arange(len(c))); t=np.gradient(c,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); i=np.clip(np.round(bx).astype(int),0,len(c)-1); tx,ty=t[i,0],t[i,1]
    P_=pitch*half; rho=.46; r=1-rho; Z=np.full((H,W),-9.,np.float32); K=np.zeros((H,W),np.float32); loc=np.zeros((H,W),np.float32)
    for k in range(strands):
        ph=2*np.pi*(s/P_+k/strands); xk=rho*np.cos(ph); zk=rho*np.sin(ph); d=(u-xk)/(r*1.12); q=np.where(np.abs(d)<1,zk+r*np.sqrt(np.clip(1-d*d,0,1)),-9); m=q>Z; Z=np.where(m,q,Z); K=np.where(m,k,K); loc=np.where(m,d,loc)
    inside=np.clip(half*.985+.5-np.abs(off),0,1); Z=np.where(Z<-1,-.6,Z); zz=cv2.GaussianBlur(Z,(0,0),1.1); gx=cv2.Sobel(zz,cv2.CV_32F,1,0,ksize=3)/8*half; gy=cv2.Sobel(zz,cv2.CV_32F,0,1,ksize=3)/8*half; n=np.stack([-gx,-gy,np.ones_like(gx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)
    key=np.clip(n@np.float32([-.50,-.62,.60]),0,1); rim=np.clip(n@np.float32([.92,-.25,.12]),0,1)**2; ao=np.clip((Z+.55)/1.1,.06,1)**1.15; L=np.clip(light(a,40),.35,2.); b=base_of(a.astype(np.uint8))
    # the knit runs along each strand: small slanted stitches
    st=np.sin(2*np.pi*(s/8.5+np.abs(loc)*1.15))*np.cos(np.pi*loc*2.); fib=1+.20*st*np.clip(1-np.abs(loc),0,1); y=b*tone*(.22+3.1*key**1.5+1.0*rim)*ao*fib*L
    o=a.copy(); sh=cv2.GaussianBlur(np.roll(np.roll(inside*(al>4)*(T-al>4),9,0),7,1),(0,0),9)*shadow; o=shade(o,sh*(1-inside)); col=y[...,None]*np.float32([1.02,1,.99])
    e=T-s; G=end_gold*CM
    if G:                                                               # whipping: a tight coil of gold thread, and a short brush below it
        cap=(e<G+.55*half)&(e>.55*half); w=np.clip(np.minimum(e-.55*half,G+.55*half-e)/1.5+.5,0,1)*(cap|False); v=np.clip(u/1.03,-1,1); nz=np.sqrt(1-v*v*.97); turn=.5+.5*np.cos(2*np.pi*e/5.6); q=tx*0; lx=(-.5*ty*-1); kx=np.clip(nz*.62+(-v)*.55,0,1); g=hexlin('#b98a36'); g=g/g.max(); yy_=(.03+.46*kx**1.6+.75*np.exp(-((v+.42)/.13)**2))*(.35+.75*turn)
        col=col*(1-w[...,None])+(yy_[...,None]*g)*w[...,None]; brush=np.clip((.55*half-e)/2,0,1); col=col*(1-.0*brush[...,None])
    tail=np.sqrt(np.clip(1-u*u,0,1))*.45*half; endfade=np.clip((e-(.45*half-tail))/1.5,0,1)*(e>.6); m=inside*endfade*(al>0)*np.clip(s/2.,0,1); col=col*np.clip(s/70.+.02,0,1)[...,None]**.8; return put(o,np.clip(col,0,1),m)
def bands(a,p=.95*CM):
    """2x2 rib on the hem and the cuffs"""
    xx,yy,cx,cy=gridc(); fac=np.ones((H,W),np.float32); R=200/.452; u=np.clip((xx-X(400))/R,-.985,.985); c=np.arcsin(u)*R; bow=((cx-400)/200)**2*-5; body=np.clip((cy-(866+bow))/2,0,1)*(np.abs(cx-400)<206)
    pr=lambda c,k:1+k*(np.clip(np.cos(2*np.pi*c/p),-.55,1)*.62-.12); fac=fac*(1-body)+pr(c,np.clip(np.sqrt(1-u*u)*2.4,0,1))*body
    for mir in (0,1):
        x=800-cx if mir else cx; ctr=74-(cy-868)*.03; hw=37; v=np.clip((x-ctr)/hw,-.985,.985); m=(np.abs(x-ctr)<hw+3)*np.clip((cy-(874+(x-74)*.02))/2,0,1)*(cy<917+np.abs(v)*-6); fac=fac*(1-m)+pr(np.arcsin(v)*hw/.452,np.clip(np.sqrt(1-v*v)*2.2,0,1))*m
    f=lin(a[...,:3]/255.); o=a.copy(); o[...,:3]=enc(np.clip(f*fac[...,None],0,1))*255; return o
def lost():
    a=rd('blank/hf.png'); a=bands(a)
    # pouch: top seam and two slanted openings
    a=seam(a,curve([(296,650),(330,651),(400,652),(470,651),(504,650)],s=0),1.5,.55,.9); 
    for mir in (0,1): a=seam(a,curve([(800-x if mir else x,y) for x,y in [(296,650),(280,690),(262,732),(244,772),(232,800)]],s=0),2.6,.8,1.5,True); a=seam(a,curve([(800-x if mir else x,y) for x,y in [(232,800),(229,825),(227,858)]],s=0),1.4,.5,.8)
    hw=.5*2.7*CM; mx=lambda q:[(800-x,y) for x,y in q]
    under=curve([(506,158),(503,182),(492,206),(470,226),(440,245),(410,262),(385,282),(368,308),(360,340),(357,380),(356,430),(355,480),(355,528)],s=0); over=curve([(294,158),(297,182),(308,206),(330,226),(360,245),(390,262),(415,282),(432,308),(440,340),(443,380),(444,430),(445,480),(445,560)],s=0)
    a=rope(a,under,hw); a=rope(a,over,hw); return a
if __name__=='__main__': cv2.imwrite(D+'done/ho18-f.png',np.clip(lost()+.5,0,255).astype(np.uint8))
