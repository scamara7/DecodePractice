import cv2,numpy as np
from fast import gb
def heal(a,m,dx,dy=0,s=20,sm=None):
    """takes away what lies under mask m (0..1): the light comes from around it, the yarn from the cloth dx,dy beside it. m must be a little larger than the thing"""
    al=(a[...,3]>200).astype(np.float32); hole=(m>.02).astype(np.float32); w=al*(1-hole); c=a[...,:3]; B=lambda q:gb(q,s)
    k=B(w); lo=B(c*w[...,None])/np.maximum(k,1e-4)[...,None]
    if (k[hole>0]<1e-3).any():                          # wide holes: fill from farther away
        k2=gb(w,s*4); far=gb(c*w[...,None],s*4)/np.maximum(k2,1e-5)[...,None]; t=np.clip(k/.05,0,1)[...,None]; lo=lo*t+far*(1-t)
    hi=(c-lo)*w[...,None]; M=np.float32([[1,0,dx],[0,1,dy]]); hs=cv2.warpAffine(hi,M,(a.shape[1],a.shape[0]),flags=cv2.INTER_NEAREST); ok=cv2.warpAffine(w,M,(a.shape[1],a.shape[0]),flags=cv2.INTER_NEAREST)
    hs2=cv2.warpAffine(hi,np.float32([[1,0,-dx],[0,1,-dy]]),(a.shape[1],a.shape[0]),flags=cv2.INTER_NEAREST); hs=np.where(ok[...,None]>.5,hs,hs2)
    o=a.copy(); q=(m if sm is None else cv2.GaussianBlur(m,(0,0),sm))[...,None]; o[...,:3]=c*(1-q)+(lo+hs)*q; return o
