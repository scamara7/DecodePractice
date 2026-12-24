import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import numpy as np, cv2
from math import *
from shapely.geometry import Polygon,LineString,Point,box,MultiPolygon
from shapely.ops import unary_union
from shapely import affinity as A
def P(*p): return Polygon(p)
def hr(h,r=1,c=(0,0)): a=radians(h*30); return (c[0]+r*sin(a),c[1]+r*cos(a))
def dodec(r=1,off=0,c=(0,0)): return Polygon([hr(i+off,r,c) for i in range(12)])
def mir(g): return unary_union([g,A.scale(g,-1,1,origin=(0,0))])
def line(pts,w,**k): return LineString(pts).buffer(w/2,cap_style=k.get('cap',2),join_style=2,mitre_limit=20)
def parts(g):
    if g.geom_type=='Polygon': return [g]
    return [q for q in g.geoms if q.geom_type=='Polygon' and q.area>1e-7]
def path(g,s=1000,dec=2):
    o=''
    for p in parts(g):
        for r in [p.exterior]+list(p.interiors):
            o+='M'+'L'.join(f'{x*s:.{dec}f} {-y*s:.{dec}f}' for x,y in list(r.coords)[:-1])+'Z'
    return o
def mask(g,h,pad=.06,square=False):
    x0,y0,x1,y1=g.bounds; W,H=x1-x0,y1-y0; m=max(W,H)*pad
    if square: S=max(W,H)+2*m; vb=[(x0+x1)/2-S/2,-(y0+y1)/2-S/2,S,S]
    else: vb=[x0-m,-y1-m,W+2*m,H+2*m]
    vb=[v*1000 for v in vb]; w=round(h*vb[2]/vb[3])
    return path_mask(path(g),w,h,tuple(vb))
def contact_marks(gs,fn,cell=380,cols=5,small=(48,24,16)):
    L=[]; n=len(gs); rows=ceil(n/cols); C=np.ones((rows*(cell+70),cols*cell,3),np.float32)
    for i,(k,g) in enumerate(gs):
        r,c=divmod(i,cols); y,x=r*(cell+70),c*cell
        m=mask(g,cell-30,square=True); h,w=m.shape
        C[y+10:y+10+h,x+15:x+15+w]*=1-m[...,None]
        xx=x+20
        for s in small:
            m=mask(g,s,square=True); C[y+cell:y+cell+s,xx:xx+s]*=1-m[...,None]; xx+=s+14
        L.append((k,(xx,y+cell+20)))
    C=(C*255).astype(np.uint8).copy()
    for k,p in L: cv2.putText(C,k,p,0,.55,(30,30,200),1,16)
    cv2.imwrite(fn,C)
