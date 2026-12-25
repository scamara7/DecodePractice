import sys
import cv2,numpy as np
from dye import clean
from card import card
out=sys.argv[1]; I=[]
for f in sys.argv[2:]:
    a=card(clean(cv2.imread(f,cv2.IMREAD_UNCHANGED)),800); al=a[...,3:]/255.; c=np.clip((a[...,:3]/255.)**.62*1.5,0,1)*255; c=(c*al+110*(1-al)).astype(np.uint8)
    for v in range(0,1001,50):
        k=(90,190,255) if v%100==0 else (120,120,120)
        if v<=800: cv2.line(c,(v,0),(v,1000),k,1); 
        cv2.line(c,(0,v),(800,v),k,1)
        if v%100==0: cv2.putText(c,str(v),(2,v+12),0,.4,(255,255,255),1); cv2.putText(c,str(v),(v+2,10),0,.4,(255,255,255),1) if v<=800 else 0
    I.append(c)
cv2.imwrite(out,np.hstack(I))
