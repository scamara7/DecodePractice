import sys, math, numpy as np
sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
from shapely.geometry import Polygon, Point, box, MultiPolygon
from shapely.ops import unary_union as U
from shapely.affinity import scale as sscale, translate as mv
Q=256
def disc(x,y,r): return Point(x,y).buffer(r,quad_segs=Q)
def lancet(xc,a,spring,R,bottom,t=0):
    """pointed arch, half width a, arc centres on the springing line, offset t (concentric)"""
    c1,c2=xc-a+R,xc+a-R
    head=disc(c1,spring,R+t).intersection(disc(c2,spring,R+t)).intersection(box(-9999,-9999,9999,spring))
    return U([head,box(xc-a-t,spring-.01,xc+a+t,bottom)]) if bottom>spring else head
def apex(a,R,t=0): return math.sqrt((R+t)**2-(R-a)**2)
def needle(w,top,y1,R,xc=0):
    """bar, half width w, ending at y1 in an inverted lancet of radius R"""
    h=apex(w,R); L=y1-h
    return U([box(xc-w,top,xc+w,L+.01), sscale(lancet(xc,w,L,R,L),1,-1,origin=(xc,L))])
def polyd(g):
    ps=g.geoms if hasattr(g,'geoms') else [g]
    s=''
    for p in ps:
        for r in [p.exterior,*p.interiors]:
            s+='M'+'L'.join('%.3f %.3f'%c for c in r.coords[:-1])+'Z'
    return s
def vb(g,m=.06):
    x0,y0,x1,y1=g.bounds; k=m*max(x1-x0,y1-y0); return x0-k,y0-k,x1-x0+2*k,y1-y0+2*k
def rast(g,h,fg='#000',d=None,square=False):
    v=vb(g)
    if square:
        s=max(v[2],v[3]); v=(v[0]-(s-v[2])/2,v[1]-(s-v[3])/2,s,s)
    w=h*v[2]/v[3]
    return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{v[0]} {v[1]} {v[2]} {v[3]}"><path fill="{fg}" fill-rule="evenodd" d="{d or polyd(g)}"/></svg>',round(w),h)
def sheet(gs,path,cols=4,H=560,W=430):
    from PIL import Image, ImageDraw
    rows=-(-len(gs)//cols); S=solid(cols*W,rows*(H+110),'#ffffff')
    for i,g in enumerate(gs):
        x=(i%cols)*W; y=(i//cols)*(H+110)
        a=rast(g,H-30); 
        if a.shape[1]>W-20: a=resize(a,W-20,a.shape[0]*(W-20)/a.shape[1])
        over(S,a,x+(W-a.shape[1])/2,y+15)
        px=x+20
        for s in (64,32,16):
            over(S,rast(g,s,square=True),px,y+H+10); px+=s+14
        b=solid(100,90,'#000'); k=rast(g,80,'#ffffff',square=True); over(b,k,10,5); over(S,b,px+30,y+H+5)
    im=Image.fromarray((np.clip(S[...,:3],0,1)*255).astype('uint8')); dr=ImageDraw.Draw(im)
    for i in range(len(gs)): dr.text(((i%cols)*W+6,(i//cols)*(H+110)+4),str(i+1),fill=(220,0,0))
    im.save(path)
