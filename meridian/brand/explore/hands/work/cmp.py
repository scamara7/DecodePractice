from geo import *
import re
D=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/'
C=np.ones((900,1800,3),np.float32); C[450:]=.04
def sm(n,h):
    s=open(D+n).read(); vb=[float(v) for v in re.search('viewBox="([^"]+)"',s)[1].split()]; d=re.search(' d="([^"]+)"',s)[1]
    return path_mask(d,round(h*vb[2]/vb[3]),h,tuple(vb))
for r in (0,1):
  x=20
  for n in ('option1.svg','option2.svg','option3.svg'):
    for h in (420,64,32):
        m=sm(n,h); C[r*450+15:r*450+15+h,x:x+m.shape[1]]=C[r*450+15:r*450+15+h,x:x+m.shape[1]]*(1-m[...,None])+(0 if r==0 else .97)*m[...,None]; x+=m.shape[1]+12
cv2.imwrite(D+'work/cmp.png',(C*255).astype(np.uint8))
