from lib import *
def circ_int(c1,r1,c2,r2):
    c1,c2=np.array(c1,float),np.array(c2,float);d=np.hypot(*(c2-c1));a=(r1*r1-r2*r2+d*d)/(2*d);h=math.sqrt(r1*r1-a*a)
    u=(c2-c1)/d;n=np.array([-u[1],u[0]]);m=c1+a*u;return m+h*n,m-h*n
class Half:
    """right half of a mirror-symmetric outline, from the axis back to the axis. segments: L or A(centre)"""
    def __init__(s,p): s.p=[tuple(map(float,p))]; s.seg=[]
    def L(s,x,y): s.seg.append(('L',)); s.p.append((float(x),float(y))); return s
    def A(s,x,y,c,cw): s.seg.append(('A',tuple(map(float,c)),cw)); s.p.append((float(x),float(y))); return s
    def full(s):
        mp=[(-x,y) for x,y in s.p][::-1]; ms=[]
        for q in s.seg[::-1]: ms.append(q if q[0]=='L' else ('A',(-q[1][0],q[1][1]),q[2]))
        return s.p+mp[1:], s.seg+ms
def d_of(half,ox=0,oy=0):
    P,S=half.full(); f=lambda v:('%.3f'%v).rstrip('0').rstrip('.')
    o='M%s %s'%(f(P[0][0]+ox),f(P[0][1]+oy))
    for p,q,g in zip(P,P[1:],S):
        if g[0]=='L':
            if abs(p[0]-q[0])<1e-9 and abs(p[1]-q[1])<1e-9: continue
            o+='L%s %s'%(f(q[0]+ox),f(q[1]+oy))
        else:
            r=math.hypot(p[0]-g[1][0],p[1]-g[1][1]); r2=math.hypot(q[0]-g[1][0],q[1]-g[1][1]); assert abs(r-r2)<1e-6,(r,r2)
            a0=math.atan2(p[1]-g[1][1],p[0]-g[1][0]);a1=math.atan2(q[1]-g[1][1],q[0]-g[1][0])
            da=(a1-a0)%(2*math.pi) if g[2] else (a0-a1)%(2*math.pi)
            o+='A%s %s 0 %d %d %s %s'%(f(r),f(r),da>math.pi,g[2],f(q[0]+ox),f(q[1]+oy))
    return o+'Z'
def poly_of(half,n=160):
    P,S=half.full(); o=[]
    for p,q,g in zip(P,P[1:],S):
        if g[0]=='L': o+=[p]
        else:
            r=math.hypot(p[0]-g[1][0],p[1]-g[1][1]);a0=math.atan2(p[1]-g[1][1],p[0]-g[1][0]);a1=math.atan2(q[1]-g[1][1],q[0]-g[1][0])
            da=(a1-a0)%(2*math.pi) if g[2] else -((a0-a1)%(2*math.pi))
            o+=[(g[1][0]+r*math.cos(a0+da*t),g[1][1]+r*math.sin(a0+da*t)) for t in np.linspace(0,1,n,endpoint=False)]
    g=Polygon(o); assert g.is_valid; return g
def outer(X,px,py):  # arc tangent to vertical at (X,0) through (px,py): centre on y=0
    r=((X-px)**2+py*py)/(2*(X-px)); return (X-r,0),r
def tipc(w,h):       # needle flank radius for half width w, taper height h
    return (h*h+w*w)/(2*w)
def lights(H,w,a,Rk):
    R=Rk*a; xc=w+a; h=apex(a,R)
    H.A(xc,-h,(xc+a-R,0),0); H.A(w,0,(xc-a+R,0),0); return H
def valley_arc(px,py,x1,y1):
    """arc through peak that is vertical at (x1,y1): centre on y=y1, to the right"""
    r=((px-x1)**2+(py-y1)**2)/(2*(px-x1)); return (x1+r,y1),r
def trap(a=28,s=46,w=22,Rk=3.2,px=54,py=-128,vx=0,vy=-46,hy=-74,hr=18,leg=86,slope=0,tip=150,th=70):
    X=w+2*a+s; cv,rv=valley_arc(px,py,vx,vy); co,ro=outer(X,px,py)
    cu=[p for p in circ_int(cv,rv,(0,hy),hr) if p[1]<hy and p[0]>0][0]
    H=Half((0,hy+hr)); H.A(*cu,(0,hy),0); H.A(px,py,cv,1); H.A(X,0,co,1)
    H.L(X,leg).L(X-s,leg-slope).L(X-s,0); lights(H,w,a,Rk)
    H.L(w,tip-th); r=tipc(w,th); H.A(0,tip,(w-r,tip-th),1)
    H.gap=2*cu[0]; return H
def blade(a=22,s=42,w=20,Rk=3.2,px=44,py=-130,vy=-56,leg=96,fh=64,tip=172,th=84):
    X=w+2*a+s; cv,rv=valley_arc(px,py,0,vy); co,ro=outer(X,px,py)
    H=Half((0,vy)); H.A(px,py,cv,1); H.A(X,0,co,1); H.L(X,leg)
    R=(fh*fh+s*s)/(2*s); H.A(X-s,leg-fh,(X-s+R,leg-fh),1)
    H.L(X-s,0); lights(H,w,a,Rk); H.L(w,tip-th); r=tipc(w,th); H.A(0,tip,(w-r,tip-th),1); return H
