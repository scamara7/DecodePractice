# Dyes a photo of a black garment: folds, stitches, light and metal stay, only the cloth takes a colour.
#   clean(a)            -> takes the haze off a cut-out (BGRA uint8)
#   dye(a, hex, ...)    -> BGRA uint8
import cv2,numpy as np
def lin(x): return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def enc(x): x=np.clip(x,0,1); return np.where(x<=.0031308,x*12.92,1.055*x**(1/2.4)-.055)
def hexlin(h): h=h.lstrip('#'); return lin(np.array([int(h[i:i+2],16) for i in (4,2,0)])/255.)   # b g r
W=np.array([.0722,.7152,.2126])
def clean(a,lo=26,hi=236):
    """keeps the garment only: everything that does not hang together with it goes, soft edge stays"""
    al=a[...,3]; core=(al>150).astype(np.uint8); n,lab,st,_=cv2.connectedComponentsWithStats(core,8)
    k=1+int(np.argmax(st[1:,4])); m=cv2.dilate((lab==k).astype(np.uint8),np.ones((7,7),np.uint8)).astype(bool)
    f=np.clip((al.astype(np.float32)-lo)/(hi-lo),0,1); f[~m]=0; o=a.copy(); o[...,3]=(f*255+.5).astype(np.uint8); o[o[...,3]==0]=0; return o
def base_of(a):
    m=a[...,3]>250; return float(np.percentile((lin(a[...,:3][m]/255.)*W).sum(-1),55))
def dye(a,hx,base=None,lift=.8,tint=.42,knee=2.6,keep=None,cool=0.,metal=(1.,1.,1.)):
    """the cloth's own light (up to `knee` times its even brightness) is multiplied by the dye, everything above is sheen: mostly white light, a little of the dye"""
    f=a[...,:3].astype(np.float32)/255.; L=lin(f); Y=(L*W).sum(-1); b=base or base_of(a); d=hexlin(hx)*lift
    c=b*knee; q=Y/c; body=c*(q/(1+q**3)**(1/3.)); sheen=Y-body                               # smooth split
    hue=d/max((d*W).sum(),1e-6); hue=hue/(1+.0*hue); s=(1-tint)+tint*np.minimum(hue,3.2)
    s=s/((s*W).sum()); out=body[...,None]*(d/b)+sheen[...,None]*s*.92
    if keep is not None: out=out*(1-keep[...,None])+L*np.float32(metal)*keep[...,None]
    n=np.random.default_rng(1).normal(0,.4/255,f.shape[:2])[...,None]; o=a.copy()
    o[...,:3]=np.clip((enc(out)+n)*255+.5,0,255).astype(np.uint8); return o
