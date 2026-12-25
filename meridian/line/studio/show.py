import sys,cv2,numpy as np
from card import card
"""show.py out.jpg height glow files… : on the store's own studio light"""
out,h=sys.argv[1],int(sys.argv[2]); g=sys.argv[3]; G={'06':('#1b2229','#5b6d7c'),'12':('#232425','#6b6e70'),'18':('#241811','#84583a'),'00':('#0f1014','#43464f')}
def bg(w,h,k):
    s,l=[np.array([int(c[i:i+2],16) for i in (5,3,1)],np.float32) for c in G[k]]; y,x=np.mgrid[0:h,0:w].astype(np.float32); t=np.clip(np.hypot((x/w-.5)/.9,(y/h-.42)/.78)/.78,0,1)[...,None]; return l*(1-t)+s*t
I=[]
for f in sys.argv[4:]:
    k=g
    if ':' in f: f,k=f.split(':')
    a=cv2.imread(f,cv2.IMREAD_UNCHANGED); w=int(h*.8); c=card(a,w,h).astype(np.float32) if a.shape[0]>1600 and a.shape[1]==1680 else cv2.resize(a,(w,h),interpolation=cv2.INTER_AREA).astype(np.float32); al=c[...,3:]/255.; I.append((c[...,:3]*al+bg(w,h,k)*(1-al)).astype(np.uint8))
n=len(I); per=n if n<=4 else (n+1)//2
while len(I)%per: I.append(I[0]*0)
cv2.imwrite(out,np.vstack([np.hstack(I[i:i+per]) for i in range(0,len(I),per)]),[cv2.IMWRITE_JPEG_QUALITY,92])
