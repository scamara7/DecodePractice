import cv2,numpy as np
def gb(q,s):
    """a wide blur, done small: same look, a fraction of the time"""
    if s<9: return cv2.GaussianBlur(q,(0,0),s)
    k=max(2,int(s/4)); h,w=q.shape[:2]; h2,w2=(h+k-1)//k,(w+k-1)//k; p=cv2.copyMakeBorder(q,0,h2*k-h,0,w2*k-w,cv2.BORDER_REPLICATE); d=cv2.resize(p,(w2,h2),interpolation=cv2.INTER_AREA); d=cv2.GaussianBlur(d,(0,0),(s*s-k*k/6.)**.5/k); return cv2.resize(d,(w2*k,h2*k),interpolation=cv2.INTER_CUBIC)[:h,:w]
