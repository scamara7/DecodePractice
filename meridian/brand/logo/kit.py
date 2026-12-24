import sys,math,numpy as np
sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
from shapely.geometry import Polygon,Point,MultiPolygon,LineString,box
from shapely.ops import unary_union
from shapely.affinity import scale as sc,translate as tr,rotate as ro
P=lambda *p:Polygon(p)
U=lambda *g:unary_union(g)
M=lambda g:sc(g,-1,1,origin=(0,0))
R=lambda g,c=(0,0):ro(g,180,origin=c)
S=lambda g:U(g,M(g))
def curve(p0,c,p1,n=40):
    t=np.linspace(0,1,n)[:,None];p0,c,p1=map(np.array,(p0,c,p1))
    return [tuple(q) for q in ((1-t)**2*p0+2*t*(1-t)*c+t*t*p1)]
def bow(p0,p1,k):
    "curve between points with sagitta k (positive = to the left of travel, y down)"
    dx,dy=p1[0]-p0[0],p1[1]-p0[1];L=math.hypot(dx,dy)
    return curve(p0,((p0[0]+p1[0])/2+dy/L*2*k,(p0[1]+p1[1])/2-dx/L*2*k),p1)
def path(*pts):
    o=[]
    for p in pts:
        if isinstance(p,list): o+=p
        else:o.append(p)
    return Polygon(o).buffer(0)
def nib(pts,w,ang=45):
    "broad nib sweep"
    a=math.radians(ang);v=(w/2*math.cos(a),-w/2*math.sin(a));out=[]
    for p,q in zip(pts,pts[1:]):
        out.append(Polygon([(p[0]-v[0],p[1]-v[1]),(p[0]+v[0],p[1]+v[1]),(q[0]-v[0],q[1]-v[1]),(q[0]+v[0],q[1]+v[1])]).convex_hull)
    return U(*out).buffer(.01,join_style=2)
def dia(x,y,w,h):return P((x,y-h/2),(x+w/2,y),(x,y+h/2),(x-w/2,y))
def geoms(g):return list(g.geoms) if hasattr(g,'geoms') else [g]
def d(g):
    s=''
    for p in geoms(g):
        if p.geom_type!='Polygon':continue
        for r in [p.exterior,*p.interiors]:
            s+='M'+'L'.join('%.2f %.2f'%c for c in list(r.coords)[:-1])+'Z'
    return s
def ras(g,size,pad=.06,fit=None):
    x0,y0,x1,y1=g.bounds;w=max(x1-x0,y1-y0)*(1+2*pad);cx,cy=(x0+x1)/2,(y0+y1)/2
    k=max(1,int(256/size)) if size<256 else 1
    return svg_mask(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{cx-w/2} {cy-w/2} {w} {w}"><path fill-rule="evenodd" d="{d(g)}"/></svg>',size,size)
def row(items,out,big=440):
    n=len(items);W=big*n;c=solid(W,big+110,'#ffffff')
    for i,g in enumerate(items):
        over(c,ink(ras(g,big),'#000'),i*big,0)
        x=i*big+20
        for s in(96,48,32,16):
            over(c,ink(ras(g,s),'#000'),x,big+8);x+=s+16
    save(out,c)
