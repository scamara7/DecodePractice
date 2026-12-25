import cv2,numpy as np,sys,json
S='../../store/pictures/'; H={'06':'#1b2229,#5b6d7c','12':'#232425,#6b6e70','18':'#241811,#84583a','00':'#0f1014,#43464f'}
out,row=sys.argv[1],int(sys.argv[2]); R=[]
for c in sys.argv[3:]:
    a=cv2.imread(S+f's/{c}.webp',-1).astype(np.float32)[row*550:row*550+550]; s,l=[np.array([int(h[i:i+2],16) for i in (5,3,1)],np.float32) for h in H[c[2:]].split(',')]; y,x=np.mgrid[0:550,0:440].astype(np.float32); t=np.clip(np.hypot((x/440-.5)/.9,(y/550-.42)/.78)/.78,0,1)[...,None]; b=np.hstack([l*(1-t)+s*t]*5); al=a[...,3:]/255; R.append((a[...,:3]*al+b*(1-al)).astype(np.uint8))
cv2.imwrite(out,np.vstack(R),[1,90])
