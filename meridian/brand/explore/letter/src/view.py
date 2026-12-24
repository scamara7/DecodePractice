import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import re
def look(fn,out,W=1800,small=(300,150,96)):
    s=open(fn).read(); vb=[float(v) for v in re.search(r'viewBox="([^"]+)"',s)[1].split()]; r=vb[3]/vb[2]
    big=on(svg(s,W,W*r),'#fff'); H=int(W*r)
    cv=np.ones((H+int(300*r)+40,W,3),np.float32); cv[:H]=big[:H,:,:3]; x=20
    for w in small:
        a=on(svg(s,w,w*r),'#fff'); h=a.shape[0]; cv[H+20:H+20+h,x:x+w]=a[...,:3]; x+=w+60
    save(out,cv)
if __name__=='__main__': look(sys.argv[1],sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 1800)
