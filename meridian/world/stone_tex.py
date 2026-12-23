"""Stone textures for the Meridian architecture: height in metres (float), albedo (linear). python3 stone_tex.py"""
import numpy as np, cv2, os
D=os.path.dirname(os.path.abspath(__file__))+'/_cache'; cv2.setNumThreads(2)
def noise(n,cells,r,aniso=(1,1)):
    """tileable value noise, 0 mean, unit-ish"""
    cy,cx=max(2,int(cells*aniso[0])),max(2,int(cells*aniso[1])); g=r.standard_normal((cy,cx)).astype(np.float32); g=np.pad(g,2,mode='wrap'); k=cv2.resize(g,(int(n*(cx+4)/cx),int(n*(cy+4)/cy)),interpolation=cv2.INTER_CUBIC); oy,ox=int(n*2/cy),int(n*2/cx); return k[oy:oy+n,ox:ox+n]
def fbm(n,c,r,o=5,g=.55,aniso=(1,1)):
    a=0;w=1;s=0
    for i in range(o):
        if c*max(aniso)>n/2: break
        a=a+w*noise(n,c,r,aniso); s+=w*w; w*=g; c*=2
    return (a/np.float32(np.sqrt(s))).astype(np.float32)
def rows(total,lo,hi,r):
    while 1:
        k=int(round(total/((lo+hi)/2))); h=r.uniform(lo,hi,k); h*=total/h.sum()
        if h.min()>lo*.85 and h.max()<hi*1.15: return h
def blocks(n,size,course,length,r,wob=.004):
    """distance to nearest joint (m), block id, local coords"""
    px=size/n; yy,xx=np.mgrid[0:n,0:n].astype(np.float32)*px
    wx=fbm(n,24,r,5)*wob; wy=fbm(n,24,r,5)*wob; x=(xx+wx)%size; y=(yy+wy)%size
    d=np.full((n,n),9.,np.float32); bid=np.zeros((n,n),np.int32); U=np.zeros((n,n),np.float32); Vv=U.copy(); hs=rows(size,*course,r); y0=0; b=0; prev=r.uniform(0,size)
    for h in hs:
        m=(y>=y0)&(y<y0+h); ws=rows(size,*length,r); off=r.uniform(0,size); e=np.r_[0,np.cumsum(ws)]; X=(x[m]-off)%size; i=np.clip(np.searchsorted(e,X,side='right')-1,0,len(ws)-1); a=X-e[i]; w=ws[i]; v=y[m]-y0
        cr=.012; qx=np.minimum(a,w-a); qy=np.minimum(v,h-v); dd=np.minimum(qx,qy); c=(qx<cr)&(qy<cr); dd=np.where(c,cr-np.hypot(cr-qx,cr-qy),dd); d[m]=dd; bid[m]=b+i; U[m]=a/w-.5; Vv[m]=v/h-.5; b+=len(ws); y0+=h
    return d,bid,b,U,Vv,px
def ashlar():
    r=np.random.default_rng(12); n=3072; size=6.; d,bid,nb,U,V,px=blocks(n,size,(.26,.40),(.45,.95),r,.0035)
    fine=fbm(n,300,r,4,.7); mid=fbm(n,40,r,5); big=fbm(n,3,r,5)
    chip=np.clip(fbm(n,60,r,5)-.9,0,2)*.006; dd=d-chip
    j=1-np.clip((dd-.0025)/.004,0,1); j=j*j*(3-2*j)
    tilt=r.normal(0,.0022,(nb,3)); H=tilt[bid,0]+tilt[bid,1]*U*1.6+tilt[bid,2]*V*1.2
    pits=np.clip(fbm(n,220,r,3,.6)-1.5,0,2)
    ang=(r.integers(0,2,nb)*2-1)[bid]*.6+r.normal(0,.12,nb)[bid]; yy,xx=np.mgrid[0:n,0:n].astype(np.float32)*px; tool=np.sin((xx*np.sin(ang)+yy*np.cos(ang)+.003*mid)*2*np.pi/.016)*np.clip(.5+.6*fbm(n,14,r,4),0,1)
    H=H+.0009*mid+.00035*fine-.0022*pits+.00028*tool-.006*j-.004*np.exp(-np.clip(dd,0,1)/.006)
    tone=r.normal(0,.075,nb)[bid]+.05*mid+.07*big+.03*fine-.30*np.clip(pits,0,1); L=np.clip(.50*(1+tone),.12,.8)
    warm=(r.normal(0,.018,nb)[bid]+.02*big)[...,None]; A=L[...,None]*(np.array([1.0,.955,.875])+warm*np.array([.6,0,-1.])); jc=np.array([.40,.37,.32])*(1+.12*mid[...,None]); A=A*(1-j[...,None]*.85)+jc*j[...,None]*.85
    np.savez(D+'/ashlar.npz',h=H.astype(np.float32),a=np.clip(A,.02,.9).astype(np.float32)); prev('ashlar',A,H,px)
def floor():
    r=np.random.default_rng(1655); n=2560; size=9.; d,bid,nb,U,V,px=blocks(n,size,(.55,.95),(.6,1.35),r,.004)
    fine=fbm(n,420,r,4,.7); mid=fbm(n,60,r,5); big=fbm(n,5,r,6); vb=fbm(n,2,r,3)
    chip=np.clip(fbm(n,50,r,5)-.8,0,2)*.010; dd=d-chip; j=1-np.clip((dd-.002)/.004,0,1); j=j*j*(3-2*j)
    t=r.normal(0,1,(nb,3))*np.array([.0011,.0028,.0024]); H=t[bid,0]+t[bid,1]*U+t[bid,2]*V
    pits=np.clip(fbm(n,260,r,3,.6)-1.45,0,2); veins=np.exp(-(fbm(n,7,r,6,.62)/.02)**2)
    H=H+.0011*big+.00045*mid+.00012*fine-.0016*pits-.0055*j-.0022*np.exp(-np.clip(dd,0,1)/.014)
    scr=np.zeros((n,n),np.float32)
    for i in range(900):
        p=r.uniform(0,n,2); a=r.uniform(0,2*np.pi); l=r.exponential(90)+10; q=p+l*np.array([np.cos(a),np.sin(a)]); cv2.line(scr,tuple(np.int32(p*8)),tuple(np.int32(q*8)),float(r.uniform(.2,1)),1,cv2.LINE_AA,3)
    H-=scr*.0002
    tone=r.normal(0,.12,nb)[bid]+.05*mid+.10*big+.03*fine-.35*np.clip(pits,0,1)-.10*veins+.05*scr; L=np.clip(.42*(1+tone),.06,.75)
    warm=(r.normal(0,.022,nb)[bid]+.02*vb)[...,None]; A=L[...,None]*(np.array([1.0,.95,.865])+warm*np.array([.6,0,-1.])); A=A*(1-j[...,None]*.8)+np.array([.10,.09,.08])*j[...,None]*.8
    stain=np.clip(fbm(n,9,r,6,.6)-.75,0,1.2)[...,None]; A=A*(1-.42*stain)
    R=np.clip(.40+.10*mid+.10*big+.35*np.clip(pits,0,1)+.35*j+.18*stain[...,0]+r.normal(0,.05,nb)[bid],.2,.9)
    np.savez(D+'/floor.npz',h=H.astype(np.float32),a=np.clip(A,.02,.9).astype(np.float32),r=R.astype(np.float32)); prev('floor',A,H,px)
def prev(k,A,H,px):
    gy,gx=np.gradient(H,px); s=np.clip(.75-.9*gx-.7*gy,0,2); im=np.clip(A*s[...,None],0,1)**(1/2.2); im=im[:1536,:1536]; cv2.imwrite(D+f'/{k}.png',cv2.resize((im[...,::-1]*255).astype(np.uint8),(900,900),interpolation=cv2.INTER_AREA))
if __name__=='__main__':
    import sys
    for k in sys.argv[1:] or ('ashlar','floor'): globals()[k]()
