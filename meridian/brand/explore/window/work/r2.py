from lib import *
def halfcut(x0,x1,y,R,side):
    """region to KEEP-REMOVE: below an arc that takes a leg x0..x1 to a point on `side`"""
    w=x1-x0; # arc centre on level y, from inner edge at y curving to outer edge lower
    h=math.sqrt(R*R-(R-w)**2)
    if side=='R': c=x0+R; tip=x1       # arc starts at x0 (level y), goes down to tip x1
    else: c=x1-R; tip=x0
    keep=disc(c,y,R)
    return box(x0-1,y,x1+1,y+999).difference(keep)
def M(a=30,s=40,w=20,Rk=2,Ro=None,top=None,leg=110,tail=60,hole=0,hy=0,boss=0,by=None,spr=0,tipk=3,cut=None,cutR=3,ox=0,To=None):
    """lights: half width a, arcs Rk*a. outer: separate lancets, half width Ao=a+s.. on own centres"""
    xc=w+a
    inn=U([lancet(x,a,spr,Rk*a,999) for x in(-xc,xc)])
    if To is None: out=U([lancet(x,a,spr,Rk*a,leg,s) for x in(-xc,xc)])
    else:
        # extrados: from outer edge X=xc+a+s to apex (px,py): arc with centre at level spr ; inner arc to valley (0,vy)
        X=xc+a+s; px,py,vy,bul=To
        out=shell(X,spr,px,py,vy,bul,leg)
    g=out.difference(inn)
    core=[needle(w,spr-1 if To else spr-1,leg+tail,tipk*w)]
    g=U([g]+core)
    if cut:
        X=xc+a+s
        g=g.difference(U([halfcut(X-s,X,leg-cut,cutR*s,'R'),halfcut(-X,-X+s,leg-cut,cutR*s,'L')]))
    if boss: g=U([g,disc(0,by,boss)])
    if hole: g=g.difference(disc(0,hy,hole))
    return g
def arcpts(p,q,sag,n=200):
    """arc from p to q bulging by sag to the left of travel (y-down: use sign)"""
    p=np.array(p,float);q=np.array(q,float);d=q-p;L=np.hypot(*d);
    if abs(sag)<1e-6: return [tuple(p),tuple(q)]
    r=(L*L/4+sag*sag)/(2*abs(sag)); n_=np.array([d[1],-d[0]])/L*np.sign(sag)
    c=(p+q)/2+n_*(abs(sag)-r); a0=math.atan2(*(p-c)[::-1]); a1=math.atan2(*(q-c)[::-1])
    da=(a1-a0+math.pi)%(2*math.pi)-math.pi
    return [tuple(c+r*np.array([math.cos(a0+da*t),math.sin(a0+da*t)])) for t in np.linspace(0,1,n)]
def shell(X,spr,px,py,vy,bul,leg):
    # outer arc tangent to vertical at (X,spr) through (px,py): centre at (X-r,spr)
    dx=X-px; dy=spr-py; r=(dx*dx+dy*dy)/(2*dx)
    c=X-r; a1=math.atan2(py-spr,px-c)
    o=[(c+r*math.cos(t),spr+r*math.sin(t)) for t in np.linspace(0,a1,200)]
    i=arcpts((px,py),(0,vy),-bul)
    h=Polygon([(X,leg)]+o+i[1:]+[(0,leg)]).buffer(0).intersection(box(0,-999,999,999))
    return U([h.buffer(1e-6),sscale(h,-1,1,origin=(0,0)).buffer(1e-6)])
