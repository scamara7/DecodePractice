"""Exact line+arc geometry: draw with arcs, boolean with shapely, export true SVG arcs. y is up."""
import math, sys
from shapely.geometry import Polygon, MultiPolygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely import affinity
STEP=0.004  # rad
class Pen:
    """collects circles so booleans can be written back as arcs"""
    def __init__(s): s.C=[]
    def _arc(s,p,q,cx,cy,r,ccw):
        s.C.append((cx,cy,r))
        a=math.atan2(p[1]-cy,p[0]-cx); b=math.atan2(q[1]-cy,q[0]-cx)
        if ccw:
            while b<a: b+=2*math.pi
        else:
            while b>a: b-=2*math.pi
        n=max(2,int(abs(b-a)/STEP)); return [(cx+r*math.cos(a+(b-a)*i/n),cy+r*math.sin(a+(b-a)*i/n)) for i in range(1,n)]+[q]
    def shape(s,*seg):
        """points; ('v',x,y): arc leaving tangent to vertical; ('w',x,y): arc arriving tangent to vertical;
        ('h',x,y)/('k',x,y): leaving / arriving tangent to horizontal; ('b',x,y,sag): chord with signed sagitta (+ = left of travel)"""
        P=[seg[0]]
        for t in seg[1:]:
            p=P[-1]
            if not isinstance(t[0],str): P.append(t); continue
            q=(t[1],t[2]); dx,dy=q[0]-p[0],q[1]-p[1]; k=t[0]
            if k in 'vw' and abs(dx)<1e-6 or k in 'hk' and abs(dy)<1e-6: P.append(q); continue
            if k=='v': cx=p[0]+(dx*dx+dy*dy)/(2*dx); cy=p[1]; ccw=(dx<0)==(dy>0)
            elif k=='w': cx=q[0]-(dx*dx+dy*dy)/(2*dx); cy=q[1]; ccw=(dx>0)==(dy>0)
            elif k=='h': cy=p[1]+(dx*dx+dy*dy)/(2*dy); cx=p[0]; ccw=(dx>0)==(dy>0)
            elif k=='k': cy=q[1]-(dx*dx+dy*dy)/(2*dy); cx=q[0]; ccw=(dx<0)==(dy>0)
            elif k=='b':
                g=t[3]; L=math.hypot(dx,dy)
                if abs(g)<1e-6: P.append(q); continue
                R=(L*L/4+g*g)/(2*abs(g)); nx,ny=-dy/L,dx/L; d=(R-abs(g))*(-1 if g>0 else 1)
                cx=(p[0]+q[0])/2+nx*d; cy=(p[1]+q[1])/2+ny*d; ccw=g<0
            r=math.hypot(p[0]-cx,p[1]-cy); P+=s._arc(p,q,cx,cy,r,ccw)
        g=Polygon(P)
        return g if g.is_valid else g.buffer(0)
    def rings(s,g):
        gs=list(g.geoms) if hasattr(g,'geoms') else [g]
        for p in gs:
            if p.geom_type!='Polygon' or p.area<1: continue
            p=orient(p)
            yield list(p.exterior.coords)[:-1]
            for h in p.interiors:
                if Polygon(h).area>1: yield list(h.coords)[:-1]
    def path(s,g,dx=0,dy=0,k=1,H=0,prec=2):
        """svg path d. output x=(x+dx)*k, y=(H-(y+dy))*k"""
        f=lambda p:f'{round((p[0]+dx)*k,prec):g} {round((H-(p[1]+dy))*k,prec):g}'
        out=[]
        for R in s.rings(g):
            n=len(R); tag=[]
            for i in range(n):
                p,q=R[i],R[(i+1)%n]; t=None; L=math.hypot(q[0]-p[0],q[1]-p[1])
                for j,(cx,cy,r) in enumerate(s.C):
                    if L<=r*STEP*2.1 and abs(math.hypot(p[0]-cx,p[1]-cy)-r)<.02 and abs(math.hypot(q[0]-cx,q[1]-cy)-r)<.02: t=j;break
                tag.append(t)
            # start at a tag change
            st=next((i for i in range(n) if tag[i]!=tag[i-1] or tag[i] is None),0)
            i=0; d='M'+f(R[st])
            while i<n:
                a=(st+i)%n; t=tag[a]; j=i+1
                if t is not None:
                    while j<n and tag[(st+j)%n]==t: j+=1
                    p,q,m=R[a],R[(st+j)%n],R[(a+1)%n]; cx,cy,r=s.C[t]
                    cr=(p[0]-cx)*(m[1]-cy)-(p[1]-cy)*(m[0]-cx)
                    d+=f'A{round(r*k,prec):g} {round(r*k,prec):g} 0 0 {0 if cr>0 else 1} {f(q)}'
                else:
                    q=R[(st+j)%n]; p=R[a]
                    # merge collinear
                    while j<n and tag[(st+j)%n] is None:
                        z=R[(st+j+1)%n]
                        if abs((q[0]-p[0])*(z[1]-q[1])-(q[1]-p[1])*(z[0]-q[0]))<.5: q=z; j+=1
                        else: break
                    if j<n or True: d+='L'+f(q)
                i=j
            out.append(d+'Z')
        return ''.join(out)
U=lambda *a: unary_union(a)
def mv(g,dx,dy=0): return affinity.translate(g,dx,dy)
def word(glyphs,gaps):
    """glyphs: [(pen,geom)], gaps: list of advance adjustments between glyph advance boxes -> [(pen,geom,dx)]"""
def write(fn,items,margin=.06,title=None,minmargin=None):
    """items: [(pen,geom,dx,dy)] -> tight-viewBox svg"""
    al=unary_union([mv(g,dx,dy) for _,g,dx,dy in items]); x0,y0,x1,y1=al.bounds
    m=margin*min(x1-x0,y1-y0) if minmargin is None else minmargin
    m=max(m,margin*max(x1-x0,y1-y0)*.35)
    W,H=x1-x0+2*m,y1-y0+2*m
    ds=[p.path(g,dx-x0+m,dy-y0,1,H-m) for p,g,dx,dy in items]
    s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.2f} {H:.2f}">'+(f'<title>{title}</title>' if title else '')+'<g fill="#000">'+''.join(f'<path d="{d}"/>' for d in ds)+'</g></svg>'
    open(fn,'w').write(s); return W,H,al
