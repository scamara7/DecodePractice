"""Ringside slab: our own twelve letters, drawn as cut felt. Units: cell height 14, stem 2.9, slab 2.3. The O is the bell."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import lettering as L
from shapely.geometry import Polygon, LineString, box, Point
from shapely.ops import unary_union as U
from shapely import affinity as AF
import numpy as np
H=14.; S=3.0; B=2.5; F=.75    # stem, slab, flare of the slab ends
def P(*p): return Polygon(p)
def slab(x0,x1,top=True):
    """slab serif with a cut (sloping) shoulder"""
    y=0 if top else H; d=1 if top else -1; return P((x0,y),(x1,y),(x1,y+d*(B-.35)),(x1-F,y+d*B),(x0+F,y+d*B),(x0,y+d*(B-.35)))
def spur(x,y,s=.62): return P((x-S/2-s,y),(x-S/2,y-1.15),(x+S/2,y-1.15),(x+S/2+s,y),(x+S/2,y+1.15),(x-S/2,y+1.15))
def rr(x0,y0,x1,y1,r): 
    c=r*.42; return P((x0,y0),(x1-r,y0),(x1-c*.7,y0+c*.7*1.0),(x1,y0+r),(x1,y1-r),(x1-c*.7,y1-c*.7),(x1-r,y1),(x0,y1))
def T():
    w=10.4; m=w/2; return U([box(0,0,w,2.9),P((0,0),(2.5,0),(2.5,2.9),(2.2,5.0),(.35,5.0),(0,4.6)),P((w,0),(w-2.5,0),(w-2.5,2.9),(w-2.2,5.0),(w-.35,5.0),(w,4.6)),box(m-S/2,0,m+S/2,H),slab(m-S/2-1.35,m+S/2+1.35,False),spur(m,8.6)])
def W_():
    w=16.2; t=2.95; 
    d=lambda a,b: P((a-t/2,0),(a+t/2,0),(b+t/2,H),(b-t/2,H)); return U([d(2.6,5.0),d(8.1,5.6),d(8.1,10.6),d(13.6,11.2),slab(.2,5.0),slab(5.9,10.3),slab(11.2,16.0)])
def V():
    w=12.4; t=3.2; d=lambda a,b: P((a-t/2,0),(a+t/2,0),(b+t/2,H),(b-t/2,H)); return U([d(2.9,5.9),d(9.5,6.5),slab(.2,5.6),slab(6.8,12.2)])
def E():
    w=9.8; return U([box(1,0,1+S,H),slab(0,5,True),slab(0,5,False),box(1,0,w,2.7),box(1,H-2.7,w,H),P((w,0),(w,5.2),(w-.4,5.2),(w-2.3,2.7),(w-2.3,0)),P((w,H),(w,H-5.4),(w-.4,H-5.4),(w-2.3,H-2.7),(w-2.3,H)),box(3,5.75,7.0,8.25),P((5.7,5.75),(7.3,4.7),(7.3,9.3),(5.7,8.25))])
def L_():
    w=9.4; return U([box(1.2,0,1.2+S,H),slab(0,5.4,True),slab(0,5,False),box(1,H-2.7,w,H),P((w,H),(w,H-5.8),(w-.4,H-5.8),(w-2.5,H-2.7),(w-2.5,H)),spur(1.2+S/2,6.4)])
def R():
    o=rr(1.2,0,10.2,8.4,2.7); i=rr(4.2,2.5,7.3,5.9,1.0); leg=P((4.6,7.4),(8.0,7.4),(9.4,9.4),(9.9,11.5),(11.6,11.5),(11.6,14),(8.2,14),(6.9,12.9),(6.4,9.6),(4.6,8.4)); return U([o.difference(i),box(1.2,0,1.2+S,H),slab(0,5,True),slab(0,5.4,False),leg])
def Ur():
    w=12.2; o=P((1.1,0),(w-1.1,0),(w-1.1,H-3.2),(w-1.75,H-1.2),(w-3.8,H),(3.8,H),(1.75,H-1.2),(1.1,H-3.2)); i=P((4.1,-1),(w-4.1,-1),(w-4.1,H-3.8),(w-4.7,H-2.75),(4.7,H-2.75),(4.1,H-3.8)); return U([o.difference(i),slab(0,5.1),slab(w-5.1,w),]).difference(box(5.1,-1,w-5.1,H-4.2))
def N():
    w=12.6; return U([box(1.2,0,1.2+S,H),box(w-1.2-S,0,w-1.2,H),P((1.2,0),(4.7,0),(w-1.2,H),(w-4.7,H)),slab(0,4.6,True),slab(0,5.2,False),slab(w-5.2,w,True)])
def D():
    o=rr(1.2,0,11.2,H,3.4); i=rr(4.2,2.6,8.15,H-2.6,1.5); return U([o.difference(i),slab(0,5),slab(0,5,False)])
def S_(): return P((9.7,0),(9.7,5.3),(9.2,5.3),(7.3,2.9),(6.7,2.7),(4.2,2.7),(3.5,3.3),(3.5,4.5),(4.2,5.2),(7.9,6.2),(10,8.2),(10,11.8),(7.9,14),(3.4,14),(2.6,13.3),(1.6,14),(.3,14),(.3,8.7),(.8,8.7),(2.7,11.1),(3.3,11.3),(6.2,11.3),(7.0,10.6),(7.0,9.5),(6.3,8.8),(2.5,7.8),(.5,5.8),(.5,2.4),(2.6,0),(6.6,0),(7.4,.7),(8.4,0))
def Oh(d=15.4): return Point(d/2,H/2).buffer(d/2,64)
def line(items,gap):
    """letters set by the distance between their nearest edges, then nudged by eye (k)"""
    out=[]; 
    for f,k in items:
        g=f(); b=g.bounds; g=AF.translate(g,-b[0],0)
        if not out: out.append(g); continue
        x=out[-1].bounds[2]-6; q=AF.translate(g,x,0)
        while q.distance(out[-1])<gap+k or q.intersects(out[-1]) or q.bounds[0]<out[-1].bounds[0]+4: x+=.05; q=AF.translate(g,x,0)
        out.append(q)
    return out
def build(cx=70.4,ybase=26.2,gap=1.2,W=38.5,h0=7.9,rise=4.0,O_d=12.6):      # 38.5 wide: anything wider wraps out of sight round the sides
    """two lines bent into one drum: the top line arches up, the lower one hangs"""
    a=line([(T,0),(W_,0),(E,0),(L_,0),(V,0),(E,0)],1.12); wd=a[-1].bounds[2]; k=W/wd
    top=lambda u:h0+rise*np.sin(np.pi*np.clip(u,0,1))**.9
    def bend(g,kk,up):
        def f(x,y):
            X=x*kk; u=X/W; hh=top(u); v=y/H; return (cx-W/2+X, (ybase-gap/2-hh*(1-v)) if up else (ybase+gap/2+hh*v))
        return L.map_points(L.shape(g),f)
    A=[bend(g,k,True) for g in a]; kb=k
    for _ in range(4): b=line([(R,0),(lambda:Point(0,H/2).buffer(O_d/2/kb,64),-1.6),(Ur,-1.0),(N,0),(D,0),(S_,0)],1.12); kb=W/b[-1].bounds[2]
    ob=b[1].bounds; X=(ob[0]+ob[2])/2*kb; Bn=[bend(g,kb,False) for i,g in enumerate(b) if i!=1]
    return A,Bn,(cx-W/2+X,ybase+gap/2+top(X/W)/2+.55,O_d/2)
if __name__=='__main__':
    from atelier import *
    A,Bn,o=build(); print(o,[tuple(round(v,1) for v in g.bbox) for g in A+Bn]); j=A[0]
    for g in A[1:]+Bn: j=j+g
    m=L.raster(j,14,box=(40,4,101,44)); m=np.maximum(m,L.raster(L.shape(Point(o[0],o[1]).buffer(o[2]).difference(Point(o[0],o[1]).buffer(2))),14,box=(40,4,101,44))); g=L.raster(L.grow_shape(j,.6,corner='mitre'),14,box=(40,4,101,44))
    save('cache/letters.png',over(over(solid(m.shape[1],m.shape[0],'#c4161c'),ink(g,'#22060a')),ink(m,'#f3ead6')))
