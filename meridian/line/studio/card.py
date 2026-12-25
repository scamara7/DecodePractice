"""photo (1680x2240) -> card. card(img, w) keeps every garment at the same scale and place: 1200x1500 for the shop, 800x1000 for the drawings"""
import cv2,numpy as np
K=.678; X0=840-600/K; Y0=28.
def card(a,w=1200,h=None):
    h=h or int(w*1.25); s=K*w/1200.; f=1680./a.shape[1]; M=np.array([[s*f,0,-X0*s],[0,s*f,-Y0*s]],np.float32)
    b=a.astype(np.float32)
    if a.shape[2]==4: b[...,:3]*=b[...,3:]/255.
    r=min(1.,s*f)
    if r<.8:                                                # soften first, so that nothing flickers when it gets small
        k=.45/r; b=cv2.GaussianBlur(b,(0,0),k*.62)
    o=cv2.warpAffine(b,M,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0)); 
    if a.shape[2]==4: al=np.clip(o[...,3:],0,255); o[...,:3]=np.where(al>0,o[...,:3]*255./np.maximum(al,1e-3),0)
    return np.clip(o+.5,0,255).astype(np.uint8)
