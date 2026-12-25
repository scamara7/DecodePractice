import sys,cv2,numpy as np
"""zoom.py out.jpg file x y w h [file x y w h]…   (photo pixels), brightened"""
out=sys.argv[1]; A=sys.argv[2:]; I=[]
for i in range(0,len(A),5):
    a=cv2.imread(A[i],cv2.IMREAD_UNCHANGED); x,y,w,h=map(int,A[i+1:i+5]); c=a[y:y+h,x:x+w]
    al=c[...,3:]/255. if c.shape[2]==4 else 1.; o=((np.clip((c[...,:3]/255.)**.62*1.5,0,1)*255)*al+110*(1-al)).astype(np.uint8); s=900/h; I.append(cv2.resize(o,(int(w*s),900),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC))
cv2.imwrite(out,np.hstack(I))
