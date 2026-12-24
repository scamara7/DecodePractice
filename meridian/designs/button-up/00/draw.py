"""NOCTURNE: every motif, drawn once in centimetres as SVG. Inks are tokens: G cloth, D dark leaf, M mid leaf, L uplit leaf, W paper white, S white's shade, A lamp, P pool, C coral."""
import numpy as np, math
R=lambda s:np.random.default_rng(s)
def f(*v): return ' '.join(f'{x:.3f}' for x in v)
def poly(p,fill,st=None,sw=0,close=True,extra=''): 
    s=f' stroke="{{{st}}}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"' if st else ''
    return f'<path d="M{" L".join(f(*q) for q in p)}{"Z" if close else ""}" fill="{"none" if fill is None else "{"+fill+"}"}"{s} {extra}/>'
def cr(p,close=True,t=.5):
    """smooth curve through points -> path data. A point given as (x,y,1) is a corner."""
    P=[np.array(q[:2],float) for q in p]; K=[len(q)>2 for q in p]; n=len(P); d='M'+f(*P[0])
    for i in range(n if close else n-1):
        a,b,c,e=P[(i-1)%n],P[i],P[(i+1)%n],P[(i+2)%n]
        if not close: a=P[max(i-1,0)]; e=P[min(i+2,n-1)]
        t1=(c-a)*t/3*1.0*2*.5*2*.5*2; t2=(e-b)*t/3*2*.5
        t1=(c-a)/6*2*t; t2=(e-b)/6*2*t
        if K[i]: t1=(c-b)/3
        if K[(i+1)%n]: t2=(c-b)/3
        d+=' C'+f(*(b+t1),*(c-t2),*c)
    return d+('Z' if close else '')
def P_(d,fill,st=None,sw=0,extra=''):
    s=f' stroke="{{{st}}}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"' if st else ''
    return f'<path d="{d}" fill="{"none" if fill is None else "{"+fill+"}"}"{s} {extra}/>'
def el(x,y,rx,ry,fill,st=None,sw=0,extra=''):
    s=f' stroke="{{{st}}}" stroke-width="{sw}"' if st else ''
    return f'<ellipse cx="{x:.3f}" cy="{y:.3f}" rx="{rx:.3f}" ry="{ry:.3f}" fill="{"none" if fill is None else "{"+fill+"}"}"{s} {extra}/>'
def rc(x,y,w,h,fill,r=0,st=None,sw=0,extra=''):
    s=f' stroke="{{{st}}}" stroke-width="{sw}"' if st else ''
    return f'<rect x="{x:.3f}" y="{y:.3f}" width="{w:.3f}" height="{h:.3f}" rx="{r}" fill="{"none" if fill is None else "{"+fill+"}"}"{s} {extra}/>'
def ln(p,st,sw,extra=''): return poly(p,None,st,sw,False,extra)
def tf(s,x=0,y=0,k=1,r=0,fx=1): return f'<g transform="translate({x} {y}) rotate({r}) scale({k*fx} {k})">'+(''.join(s) if isinstance(s,list) else s)+'</g>'
def blade(p,a,l,w,droop=0,side=0):
    """one leaflet: a lens that leaves at angle a and falls; side=+-1 gives only that half"""
    p=np.array(p,float); d=np.array([math.cos(a),math.sin(a)]); n=np.array([-d[1],d[0]]); tip=p+d*l+np.array([0,droop*l]); m=p+d*l*.45+np.array([0,droop*l*.12])
    A=m+n*w; B=m-n*w
    if side>0: B=m
    if side<0: A=m
    return 'M'+f(*p)+' Q'+f(*A,*tip)+' Q'+f(*B,*p)+'Z'
def frond(b,a,L,g=.5,lw=4.6,n=21,seed=0,key=.17,tone=('D','M','L')):
    """a feather palm frond, lit from below: the leaflets that hang are bright, the ones on top are dark"""
    r=R(seed); b=np.array(b,float); d=np.array([math.cos(a),math.sin(a)]); up=[];lo=[]; sx=1 if d[0]>=0 else -1
    pt=lambda t:b+L*(np.array([d[0]*t+sx*.16*t*t*(1-abs(d[0])),d[1]*t*(1-.22*t)]))+np.array([0,g*L*t**2.7])
    rib=[pt(t) for t in np.linspace(0,1,50)]; w=lw*.064+.05
    for i in range(n):
        t=.16+.84*(i/(n-1))**.95; p=pt(t); q=pt(min(t+.02,1.02))-pt(t-.02); ra=math.atan2(q[1],q[0]); l=lw*(min(1,.45+1.5*(t-.16)))*(1-.62*max(t-.45,0)**1.1/.55**1.1*.9)*r.uniform(.95,1.05); sp=math.radians(58-34*t)
        for s in (-1,1):
            an=ra+s*sp; dn=s*sx>0; dr=.36 if dn else .16; hs=-1 if math.cos(an)>0 else 1
            (lo if dn else up).append((blade(p,an,l,w,dr),blade(p,an,l,w,dr,side=hs)))
    j=lambda q,k:' '.join(z[k] for z in q); o=[P_(j(up,0)+' '+j(lo,0),'K','K',key*2),P_(j(up,0),tone[0]),P_(j(up,1),tone[1]),P_(j(lo,0),tone[1]),P_(j(lo,1),tone[2])]
    W=np.linspace(.20,.05,50); Q=np.array(rib); D=np.gradient(Q,axis=0); N=np.stack([-D[:,1],D[:,0]],1)/np.hypot(*D.T)[:,None]
    o.append(poly(rib,None,'K',.42,False)); o.append(poly(list(Q+N*W[:,None])+list((Q-N*W[:,None])[::-1]),tone[2])); return ''.join(o)
def trunk(p,w0,w1,rings=26,tone=('D','M','L'),lit=.5):
    """p = centreline points bottom to top; ring scars, side light"""
    from numpy import interp
    p=np.array(p,float); s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; s/=s[-1]; T=np.linspace(0,1,60)
    # smooth
    t2=np.linspace(0,1,len(p)); from scipy.interpolate import CubicSpline; c=CubicSpline(s,p); q=c(T); d=c(T,1); n=np.stack([-d[:,1],d[:,0]],1)/np.hypot(*d.T)[:,None]; w=w0+(w1-w0)*T**.6; w=w+ (w0*.55)*np.exp(-T*14)
    a=q+n*w[:,None]/2; b=q-n*w[:,None]/2; o=[poly(list(a)+list(b[::-1]),tone[0],'K',.3)]; o.append(poly(list(q+n*w[:,None]*.05)+list(b[::-1]),tone[1])); k=int(60*lit)
    e=q-n*w[:,None]*(.24+.26*np.clip(T/lit,0,1))[:,None]; o.append(poly(list(e[:k])+list(b[:k][::-1]),tone[2])); L=np.linspace(.02,.98,rings); C=c(L); Dd=c(L,1); N=np.stack([-Dd[:,1],Dd[:,0]],1)/np.hypot(*Dd.T)[:,None]; W=np.interp(L,T,w)
    for x,m,v in zip(C,N,W):
        u=np.array([m[1],-m[0]]); u=u*(1 if u[1]>0 else -1); o.append(P_('M'+f(*(x+m*v/2))+' Q'+f(*(x+u*v*.30),*(x-m*v/2)),None,'K',.10))
    return ''.join(o)
def crown(x,y,L,angs,seed=0,n=21,lw=4.6,g=.62,nuts=True,tone=('D','M','L')):
    r=R(seed); o=[]
    for i,(a,k) in enumerate(angs): 
        aa=math.radians(a); gg=g*(.75+.35*abs(math.cos(aa)))*r.uniform(.85,1.15); o.append(frond((x+.5*math.cos(aa),y+.4*math.sin(aa)),aa,L*k,gg,lw*(.8+.2*k),n,seed*31+i,tone=tone))
    if nuts:
        for dx,dy,q in ((-.95,.75,.78),(.85,.9,.74),(0,1.35,.86)): o+= [el(x+dx,y+dy,q,q*1.12,tone[0],'K',.2),P_('M'+f(x+dx-q*.72,y+dy+q*.35)+' Q'+f(x+dx,y+dy+q*1.55,x+dx+q*.72,y+dy+q*.35)+' Q'+f(x+dx,y+dy+q*.85,x+dx-q*.72,y+dy+q*.35)+'Z','A')]
    return ''.join(o)
def fan(x,y,a,L,k=12,seed=0,tone=('D','M','L')):
    """one fan leaf of a Washingtonia, on its own stalk"""
    r=R(seed); sp=math.radians(172); hub=np.array([x,y])+np.array([math.cos(a),math.sin(a)*.94])*L*.82; al=[];hf=[];lit=[]
    for i in range(k):
        t=i/(k-1)-.5; b=a+t*sp; l=L*(1.0-.95*t*t)*r.uniform(.93,1.06); dn=math.sin(b)>-.1; dr=.22 if dn else .05; al.append(blade(hub,b,l,L*.105,dr)); (lit if dn else hf).append(blade(hub,b,l,L*.105,dr,side=1 if math.cos(b)<0 else -1))
    al.append('M'+' L'.join(f(*(hub+np.array([math.cos(a+u),math.sin(a+u)])*L*.42)) for u in np.linspace(-1.35,1.35,9))+' L'+f(*(hub-np.array([math.cos(a),math.sin(a)])*L*.1))+'Z')
    return ln([(x,y),hub],'K',.3)+ln([(x,y),hub],tone[2],.13)+P_(' '.join(al),tone[0],'K',.26)+P_(' '.join(al),tone[0])+P_(' '.join(hf) or 'M0 0',tone[1])+P_(' '.join(lit) or 'M0 0',tone[2])
def fanpalm(x,y,h,k=1,lean=.6,seed=0,tone=('D','M','L')):
    """x,y foot. the tall skinny one"""
    r=R(seed); tx,ty=x+lean,y-h; o=[trunk([(x,y),(x+lean*.15,y-h*.35),(x+lean*.55,y-h*.7),(tx,ty)],.62*k,.40*k,int(h*2.4),tone,.62)]
    sk=[]                                                     # skirt of dead leaves
    for i in range(34): 
        t=r.random(); s=r.uniform(-1,1); sk.append(blade((tx+s*.32*k-lean*.02,ty+t*2.0*k-.2),math.pi/2+s*.38,r.uniform(1.0,1.7)*k,.13*k,0))
    o+=[P_(' '.join(sk),tone[0],'K',.2),P_(' '.join(sk[:24]),tone[0]),P_(' '.join(sk[24:]),'A')]
    A=[-90,-60,-120,-35,-145,-15,-165,5,175,25,155,-75,-105]
    A=[-92,-52,-133,-18,-163,14,166,44,137]
    for i,a in enumerate(A): o.append(fan(tx,ty,math.radians(a+r.uniform(-6,6)),1.85*k*r.uniform(.94,1.08),seed=seed*17+i,tone=tone))
    return ''.join(o)
def petal(a,l,w,sq,cx=0,cy=0,r0=0,tipk=.16,curl=0):
    """returns outline points of a pointed petal seen at a tilt (sq squashes y)"""
    T=np.linspace(0,1,60); prof=T**.72*(1-T)**.82; prof=prof/prof.max()*w
    x=r0+T*l; off=curl*T**2*l; L=np.stack([x,off+prof],1); Q=np.stack([x,off-prof],1); M=np.stack([x,off],1); c,s=math.cos(a),math.sin(a); m=np.array([[c,-s],[s,c]]).T
    g=lambda z:(z@m)*np.array([1,sq])+np.array([cx,cy]); return g(L),g(M),g(Q)
def pet(a,l,w,sq,cx,cy,r0,curl=0,base='V',sh='U',key=.17,veins=2,light=(-.4,-1),depth=.5):
    A,M,B=petal(a,l,w,sq,cx,cy,r0,curl=curl); nA=(A-M).mean(0); far=A if nA@np.array(light)<0 else B; o=poly(list(A)+list(B[::-1]),base,'K',key*2)+poly(list(A)+list(B[::-1]),base)
    k=np.linspace(0,1,60)[:,None]; inner=M+(far-M)*(.05+.62*np.sin(np.pi/2*k)**1.6); o+=poly(list(inner)+list(far[::-1]),sh)
    for v in np.linspace(-.42,.42,veins+1)[:]:
        s=A if v>0 else B; q=M+(s-M)*abs(v); o+=poly(list(q[6:40 if abs(v)>.2 else 46]),None,'U',.07,False)
    return o
def bloom(k=1,sq=.86,seed=1,open_=1.):
    """queen of the night, Epiphyllum oxypetalum: opens after dark, finished by sunrise"""
    r=R(seed); o=[]
    for i in range(17):                                       # thin outer sepals
        a=2*math.pi*(i+.3*r.random())/17; o.append(pet(a,6.9*r.uniform(.93,1.07),.40,sq,0,.35,1.0,r.uniform(-.10,.10),'C','A',.13,0))
    for ring,(n,l,w,cy,ph) in enumerate(((11,6.3,1.18,.15,.1),(10,5.3,1.22,-.05,.42),(8,4.2,1.12,-.2,.15))):
        idx=sorted(range(n),key=lambda i:math.sin(2*math.pi*(i+ph)/n)); 
        for i in idx: 
            a=2*math.pi*(i+ph)/n+r.uniform(-.06,.06); k2=1+.10*math.sin(a); o.append(pet(a,l*k2*r.uniform(.95,1.05),w,sq,0,cy,.55,r.uniform(-.06,.06)))
    # throat and stamens
    o.append(el(0,-.15,1.62,1.35,'U','K',.12)); o.append(el(0,.05,1.15,.95,'L'));o.append(el(0,.22,.72,.55,'M')); q=[];dots=[]
    for i in range(52):
        a=r.uniform(0,2*math.pi); l=r.uniform(1.2,2.35); e=(l*math.cos(a),l*math.sin(a)*sq*.95-.2); b=(.55*math.cos(a),.42*math.sin(a)+.1); mid=(b[0]*.5+e[0]*.5,b[1]*.5+e[1]*.5-.28); q.append('M'+f(*b)+' Q'+f(*mid,*e)); dots.append(e)
    o.append(P_(' '.join(q),None,'K',.13)); o.append(P_(' '.join(q),None,'W',.055))
    for e in dots: o.append(el(*e,.155,.115,'A','K',.05))
    o.append(P_('M0 .3 Q-.2 1.2 .25 1.95',None,'K',.34)); o.append(P_('M0 .3 Q-.2 1.2 .25 1.95',None,'W',.2))
    for i in range(9): a=2*math.pi*i/9; o.append(P_('M.25 1.95 L'+f(.25+.52*math.cos(a),1.95+.45*math.sin(a)),None,'K',.24))
    for i in range(9): a=2*math.pi*i/9; o.append(P_('M.25 1.95 L'+f(.25+.52*math.cos(a),1.95+.45*math.sin(a)),None,'W',.12))
    return tf(o,k=k)
def stemleaf(pts,w=1.5,n=9,seed=0,tone=('D','M','L')):
    """the flat scalloped stem-leaf this cactus really has"""
    from scipy.interpolate import CubicSpline
    p=np.array(pts,float); s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; s/=s[-1]; c=CubicSpline(s,p); T=np.linspace(0,1,n*12+1); q=c(T); d=c(T,1); nn=np.stack([-d[:,1],d[:,0]],1)/np.hypot(*d.T)[:,None]
    env=np.clip(np.sin(np.pi*np.clip(T*.93+.03,0,1)),0,1)**.55; sc=.80+.20*np.abs(np.sin(np.pi*n*T))**.6; ww=w*env*sc; a=q+nn*ww[:,None]; b=q-nn*ww[:,None]; o=[poly(list(a)+list(b[::-1]),tone[1],'K',.34)]; up=a if (a-q)[:,1].mean()<0 else b
    lo=b if up is a else a; o.append(poly(list(up)+list(q[::-1]),tone[0])); 
    o.append(poly(list(q+(lo-q)*.55)+list(lo[::-1]),tone[2])); o.append(poly(list(q),None,'K',.26,False)); o.append(poly(list(q),None,tone[2],.12,False))
    for i in range(1,n): 
        j=i*12
        for e in (a,b): o.append(P_('M'+f(*q[max(j-9,0)])+' Q'+f(*(q[j-3]+(e[j-3]-q[j-3])*.45),*(q[j]+(e[j]-q[j])*.86)),None,'K',.09))
    return ''.join(o)
def bud(x,y,a,k=1):
    """closed flower on its long curved tube"""
    o=[]; 
    o.append(P_('M0 0 C2.4 1.6 3.4 .8 4.6 -1.2',None,'K',.95)); o.append(P_('M0 0 C2.4 1.6 3.4 .8 4.6 -1.2',None,'C',.6)); o.append(P_('M0 .12 C2.4 1.75 3.5 .95 4.75 -1.1',None,'A',.16))
    for q,b,s,w in ((-.34,'C','C',.3),(.34,'C','C',.3),(-.18,'W','S',.62),(.18,'W','S',.62),(0,'W','S',.66)): o.append(tf(pet(-1.02+q,4.3-abs(q)*2,w,1,0,0,0,0,b.replace('W','V'),s.replace('S','U'),.13,0 if b=='C' else 2),4.5,-1.05))
    return tf(o,x,y,k,a)
def moon(x,y,r):
    o=[el(x,y,r+.22,r+.22,'K'),el(x,y,r,r,'N')]
    o.append(P_(f'M{f(x+r*.35,y-r*.937)} A{r} {r} 0 0 1 {f(x+r*.35,y+r*.937)} A{r*1.22} {r*1.22} 0 0 0 {f(x+r*.35,y-r*.937)}Z','O'))
    maria=[(-.35,-.38,.30,.24,-20),(.05,-.46,.22,.16,10),(-.10,-.10,.20,.15,0),(-.50,.02,.17,.27,8),(.32,-.16,.17,.13,30),(-.20,.30,.13,.09,0),(.10,.12,.10,.07,20)]
    for a,b,p,q,t in maria: 
        s=R(int(abs(a*100+b*37))); pts=[(x+r*(a+p*math.cos(u)*s.uniform(.8,1.15)),y+r*(b+q*math.sin(u)*s.uniform(.8,1.15))) for u in np.linspace(0,2*math.pi,9)[:-1]]; o.append(P_(cr(pts),'O'))
    for a,b,q in ((-.02,.66,.07),(.18,.52,.04),(-.42,.52,.05),(-.62,-.28,.035)): o.append(el(x+r*a,y+r*b,r*q,r*q,'N',None))
    o.append(el(x-r*.02,y+r*.66,r*.085,r*.075,None,'O',.09)); return ''.join(o)
def tower(x,y,k=1,moon_r=4.1):
    """foot centre at x,y. The moon has stopped on the roof like an egg in a cup"""
    o=[]; tw,th=6.0,4.3; ty=-14.6; legs=[(-4.2,-2.55),(4.2,2.55),(-1.7,-1.05),(1.7,1.05)]
    zz=lambda t,a,b:a+(b-a)*t
    for (b0,t0) in legs: o.append(ln([(b0,0),(t0,ty+th)],'K',.62))
    H=0-(ty+th)
    for i,(t0,t1) in enumerate(((0,.36),(.36,.68),(.68,.96))):
        l0,l1=zz(t0,-4.2,-2.55),zz(t1,-4.2,-2.55); y0,y1=-H*t0,-H*t1; o+=[ln([(l0,y0),(-l1,y1)],'M',.13),ln([(-l0,y0),(l1,y1)],'M',.13),ln([(l1,y1),(-l1,y1)],'L',.2)]
    o.append(rc(-.28,ty+th,.56,H,'D')); o.append(rc(-.28,ty+th,.2,H,'M'))
    for j,(b0,t0) in enumerate(legs): o.append(ln([(b0,0),(t0,ty+th)],'L' if j<2 else 'M',.36 if j<2 else .24)); 
    for b0 in (-4.2,4.2,-1.7,1.7): o.append(rc(b0-.4,-.22,.8,.4,'S'))
    # tank
    by=ty+th; o.append(P_(f'M{-tw/2} {ty} L{-tw/2} {by} Q0 {by+1.7} {tw/2} {by} L{tw/2} {ty}Z','M','K',.35)); o.append(P_(f'M{.9} {ty} L{.9} {by+.8} Q2.2 {by+.6} {tw/2} {by} L{tw/2} {ty}Z','D')); o.append(P_(f'M{-tw/2} {ty} L{-tw/2} {by} Q-2 {by+.55} -1.5 {by+.7} L-1.5 {ty}Z','L')); 
    o.append(P_(f'M{-tw/2} {by} Q0 {by+1.7} {tw/2} {by} Q0 {by+.75} {-tw/2} {by}Z','A'))
    for u in (-2.35,-1.5,-.5,.55,1.6,2.45): o.append(ln([(u,ty),(u,by+.75-abs(u)*.16)],'K',.07))
    for v in (1.4,2.8): o.append(P_(f'M{-tw/2} {ty+v} Q0 {ty+v+.35} {tw/2} {ty+v}',None,'K',.07))
    o.append(P_(f'M{-tw/2-.45} {by-.15} Q0 {by+.35} {tw/2+.45} {by-.15}',None,'K',.42)); o.append(P_(f'M{-tw/2-.45} {by-.15} Q0 {by+.35} {tw/2+.45} {by-.15}',None,'W',.17))
    rail=''.join(f'M{f(u,by-.08+.22*(1-(u/3.4)**2))} v-.75 ' for u in np.linspace(-3.4,3.4,15)); o.append(P_(rail,None,'W',.075)); o.append(P_(f'M-3.4 {by-.83} Q0 {by-.38} 3.4 {by-.83}',None,'W',.1))
    lx=2.2; o.append(P_(f'M{lx} {ty+.45} V{by}M{lx+.38} {ty+.45} V{by}'+''.join(f'M{lx} {ty+.5+i*.33} h.38' for i in range(12)),None,'S',.06))
    o.append(moon(0,ty-1.35-moon_r+.18,moon_r)); 
    o.append(P_(f'M{-tw/2-.3} {ty+.05} Q-1.1 {ty-.75} -.45 {ty-1.45} Q0 {ty-1.7} .45 {ty-1.45} Q1.1 {ty-.75} {tw/2+.3} {ty+.05} Q0 {ty+.5} {-tw/2-.3} {ty+.05}Z','D','K',.3)); o.append(P_(f'M{-tw/2-.3} {ty+.05} Q-1.1 {ty-.75} -.45 {ty-1.45} Q-.3 {ty-1.58} -.1 {ty-1.6} Q-.5 {ty-.6} -1.3 {ty+.24} Q-2.4 {ty+.16} {-tw/2-.3} {ty+.05}Z','L'))
    return tf(o,x,y,k)
def coyote(x,y,k=1,fx=1):
    """trotting, head low, looking straight into the headlights. drawn facing left, feet on y=0, about 9.6 x 5.6"""
    o=[]
    far=[P_(cr([(2.95,-2.6),(2.75,-1.9),(3.05,-1.35),(3.55,-.75),(3.75,-.2),(3.6,0,1),(3.05,0,1),(3.12,-.25),(3.05,-.65),(2.55,-1.2),(2.05,-1.9),(1.95,-2.7)]),'D'),P_(cr([(6.7,-3.0),(6.9,-2.2),(6.5,-1.5),(5.75,-.95),(5.35,-.35),(5.0,-.05,1),(4.6,-.2,1),(5.0,-.75),(5.3,-1.35),(5.75,-1.95),(5.75,-2.9)]),'D')]
    o+=far
    tail=[(8.0,-3.55),(8.75,-3.1),(9.4,-2.35),(9.85,-1.5),(9.95,-.75,1),(9.35,-.95),(8.75,-1.45),(8.25,-2.15),(7.75,-2.75)]
    o.append(P_(cr(tail),'M','K',.2)); o.append(P_(cr([(9.45,-2.25),(9.85,-1.5),(9.95,-.75,1),(9.35,-.95),(8.95,-1.28),(9.2,-1.5,1),(9.1,-1.8,1)]),'D'))
    body=[(.35,-3.42),(.95,-3.72),(1.3,-4.05),(1.42,-4.45),(1.3,-5.35,1),(1.85,-4.72),(2.0,-4.55,1),(2.12,-4.72),(2.42,-5.4,1),(2.62,-4.65),(2.75,-4.25),(3.3,-4.1),(4.1,-4.02),(5.3,-3.86),(6.5,-3.92),(7.5,-3.88),(8.1,-3.5),(8.35,-2.85),(8.15,-2.2),(7.95,-1.75),(8.35,-1.2),(8.3,-.6),(8.05,-.15),(7.7,0,1),(7.15,0,1),(7.35,-.3),(7.6,-.75),(7.45,-1.2),(6.85,-1.65),(6.5,-2.15),(6.2,-2.3),(5.2,-2.05),(4.2,-1.85),(3.6,-1.8),(3.2,-1.55),(2.6,-1.1),(1.95,-.7),(1.7,-.25),(1.35,-.02,1),(.95,-.12,1),(1.2,-.5),(1.5,-1.0),(2.15,-1.5),(2.4,-1.95),(2.2,-2.45),(1.95,-2.85),(1.45,-2.95),(.95,-2.95),(.5,-2.98),(.28,-3.15)]
    o.append(P_(cr(body),'S','K',.24)); o.append(P_(cr(body),'S'))
    saddle=[(2.75,-4.25),(3.3,-4.1),(4.1,-4.02),(5.3,-3.86),(6.5,-3.92),(7.5,-3.88),(8.1,-3.5),(8.3,-2.9),(7.8,-3.0,1),(7.6,-2.6,1),(7.2,-3.05,1),(6.8,-2.72,1),(6.3,-3.1,1),(5.8,-2.75,1),(5.3,-3.1,1),(4.8,-2.78,1),(4.4,-3.15,1),(3.8,-2.85,1),(3.5,-3.3,1),(3.0,-3.1,1),(2.95,-3.6)]
    o.append(P_(cr(saddle),'M')); o.append(P_(cr([(3.0,-4.17,1),(4.1,-4.02),(5.3,-3.86),(6.5,-3.92),(7.5,-3.88),(8.0,-3.55,1),(7.2,-3.6),(6.4,-3.42,1),(6.1,-3.6,1),(5.4,-3.4,1),(5.1,-3.58,1),(4.4,-3.5,1),(4.1,-3.68,1)]),'D'))
    o.append(P_(cr([(.3,-3.12),(.5,-2.98),(.95,-2.95),(1.45,-2.95),(1.95,-2.85),(2.3,-2.3),(2.4,-1.95,1),(2.75,-2.2,1),(2.7,-2.6,1),(2.45,-2.75,1),(2.2,-3.15,1),(1.6,-3.2),(.95,-3.2)]),'W'))
    o.append(P_(cr([(3.3,-1.63),(4.2,-1.85),(5.2,-2.05),(6.1,-2.28,1),(5.2,-2.3),(4.2,-2.12),(3.5,-1.95)]),'W'))
    o.append(P_(cr([(1.42,-4.45),(1.36,-5.05,1),(1.7,-4.6,1)]),'C')); o.append(P_(cr([(2.12,-4.6),(2.38,-5.1,1),(2.45,-4.6,1)]),'C'))
    o.append(P_(cr([(.35,-3.42),(.95,-3.72),(1.3,-4.0),(1.45,-4.3,1),(1.75,-4.0,1),(1.35,-3.75),(.85,-3.5),(.5,-3.35)]),'M'))
    o.append(el(.36,-3.3,.2,.16,'K')); o.append(P_('M.55 -3.07 Q.95 -3.02 1.3 -3.12',None,'K',.075)); o.append(P_('M1.18 -3.66 Q1.42 -3.9 1.72 -3.72 Q1.45 -3.5 1.18 -3.66Z','K')); o.append(el(1.45,-3.7,.12,.12,'A')); o.append(el(1.45,-3.7,.05,.05,'W'))
    for a in ((2.62,-4.1,2.85,-3.45),(2.35,-3.9,2.6,-3.3),(6.95,-2.75,6.75,-2.1),(7.35,-2.5,7.25,-1.85)): o.append(ln([a[:2],a[2:]],'M',.08))
    return tf(o,x,y,k,fx=fx)
def car(x,y,k=1,fx=1):
    """a long low sedan of no make, facing left, stopped. wheels on y=0, 13.6 long"""
    o=[]; o.append(el(6.9,.02,6.7,.32,'K'))
    b=[(.25,-1.0),(.1,-1.75),(.35,-2.12,1),(2.6,-2.42),(4.35,-2.55,1),(5.6,-3.75),(6.3,-4.0),(8.8,-4.02),(9.6,-3.78),(10.6,-2.62,1),(12.6,-2.5),(13.65,-2.3,1),(13.5,-1.5),(13.55,-.95),(13.3,-.62,1),(.55,-.62,1)]
    o.append(P_(cr(b),'C','K',.3)); o.append(P_(cr(b),'C'))
    o.append(P_(cr([(.13,-1.5,1),(4.2,-1.72),(9,-1.72),(13.5,-1.5,1),(13.55,-.95),(13.3,-.62,1),(.55,-.62,1),(.25,-1.0)]),'D')); o.append(P_(f'M.12 -1.52 Q4.2 -1.78 9 -1.76 T13.5 -1.54',None,'W',.12))
    o.append(P_('M4.95 -2.62 L5.9 -3.6 Q6.2 -3.78 6.6 -3.78 L7.35 -3.78 L7.35 -2.64Z','P')); o.append(P_('M7.6 -2.64 L7.6 -3.78 L8.7 -3.78 Q9.3 -3.76 9.6 -3.4 L10.15 -2.64Z','P')); o.append(P_('M5.6 -2.62 L6.5 -3.78 L6.95 -3.78 L6.1 -2.62Z','W')); o.append(P_('M8.1 -2.64 L8.75 -3.78 L8.98 -3.76 L8.4 -2.64Z','W'))
    o.append(P_('M7.48 -2.6 V-.95 M4.75 -2.5 Q4.6 -1.7 5.0 -.75 M10.35 -2.5 Q10.2 -1.6 9.7 -.95 M8.55 -2.18 h.55 M5.95 -2.18 h.55',None,'K',.075)); o.append(P_('M.4 -2.12 Q2.6 -2.42 4.35 -2.55 L10.6 -2.62 Q12.6 -2.5 13.5 -2.3',None,'W',.09))
    for cx in (2.75,10.95): o+=[el(cx,-.92,1.12,1.02,'K'),el(cx,-.82,.86,.86,'D'),el(cx,-.82,.60,.60,'W'),el(cx,-.82,.40,.40,'S'),el(cx,-.82,.15,.15,'K')]
    o+=[el(.33,-1.83,.22,.30,'W','K',.09),rc(12.95,-2.12,.6,.22,'A'),rc(-.02,-1.18,.75,.2,'W',.08),rc(12.95,-1.12,.72,.2,'W',.08)]
    return tf(o,x,y,k,fx=fx)
def pool(x,y,k=1,seed=4):
    r=R(seed); out=[(-9.2,-.3),(-7.8,-3.0),(-3.8,-3.9),(-.2,-3.1),(3.0,-2.6),(6.2,-3.6),(9.0,-2.3),(9.6,.6),(7.6,3.2),(3.4,4.0),(-.6,3.2),(-4.2,3.5),(-7.6,2.6)]
    O=np.array(out); sc=lambda s,dy=0:[(a*(1-(1-s)*.42),b*s+dy) for a,b in out]; o=[P_(cr([(a*1.13,b*1.25+.1) for a,b in out]),'H'),P_(cr([(a*1.055,b*1.115) for a,b in out]),'W','K',.2)]
    # coping joints
    o.append(P_(cr(sc(.985,.28)),'S')); wat=cr(sc(.95,.34)); cid=f'pw{seed}'; o.append(f'<clipPath id="{cid}"><path d="{wat}"/></clipPath>'); g=[P_(wat,'P')]
    # deep end, and the lamp under the board
    g.append(P_(cr([(3.8,-3.8),(9.6,-3.8),(10,1),(8.2,4),(4.6,4.2),(3.0,1.6),(4.2,-.6)]),'M')); g.append(P_(cr([(5.6,-3.4),(10,-3.2),(10,1.4),(7.7,2.6),(5.8,1.2),(6.6,-.8)]),'D'))
    g.append(P_('M-8.2 -.7 L-1.4 -2.4 L.4 1.8 L-7.6 1.1Z','W' ,extra='opacity=".28"')) if False else None
    cc=[]                                                      # caustic net: a relaxed voronoi, drawn as wobbling cells
    from scipy.spatial import Voronoi
    q=np.stack([r.uniform(-12,12,150),r.uniform(-6,6,150)],1)
    for _ in range(3):
        v=Voronoi(q); c=[]
        for i,p in enumerate(v.point_region):
            z=v.regions[p]; c.append(v.vertices[z].mean(0) if z and -1 not in z and np.abs(v.vertices[z]).max()<16 else q[i])
        q=np.array(c)
    v=Voronoi(q*[1,1]); 
    for a,b in v.ridge_vertices:
        if a<0 or b<0: continue
        A,B=v.vertices[a],v.vertices[b]
        if max(abs(A).max(),abs(B).max())>14: continue
        m=(A+B)/2+r.uniform(-.22,.22,2); s=f(*A)+' Q'+f(*m,*B); cc.append('M'+s)
    g.append(P_(' '.join(cc),None,'S',.13)); g.append(P_(' '.join(cc[::2]),None,'W',.10)); 
    g+= [el(-8.0,-.6,.55,.75,'A'),el(-8.0,-.6,.34,.5,'W')]
    o.append(f'<g clip-path="url(#{cid})">'+''.join(g)+'</g>')
    jt=''.join('M'+f(a*.99*1,b*.985)+'L'+f(a*1.055,b*1.115) for a,b in [(np.interp(t,np.arange(14),np.r_[O[:,0],O[0,0]]),np.interp(t,np.arange(14),np.r_[O[:,1],O[0,1]])) for t in np.linspace(0,13,40)]); o.append(P_(jt,None,'S',.06))
    # board
    o+=[P_('M10.9 -1.7 L6.0 -.55 L6.1 -.05 L11.2 -1.05Z','K'),P_('M10.8 -2.1 L5.9 -1.0 L6.0 -.55 L11.1 -1.45Z','W','K',.12),P_('M10.0 -1.92 L9.2 -1.74 L9.4 -1.2 L10.2 -1.34Z','C'),P_('M10.75 -1.35 v1.1 M10.2 -1.25 v.95',None,'S',.16)]
    # ladder
    o+=[P_('M-3.7 4.2 V2.7 Q-3.7 2.2 -3.3 2.2 Q-3.0 2.2 -3.0 2.6 M-2.6 4.2 V2.7 Q-2.6 2.2 -2.2 2.2 Q-1.9 2.2 -1.9 2.6',None,'K',.36),P_('M-3.7 4.2 V2.7 Q-3.7 2.2 -3.3 2.2 Q-3.0 2.2 -3.0 2.6 M-2.6 4.2 V2.7 Q-2.6 2.2 -2.2 2.2 Q-1.9 2.2 -1.9 2.6',None,'W',.18)]
    return tf(o,x,y,k)
def lounger(x,y,k=1,fx=1,c='C'):
    o=[P_('M0 0 L.35 -1.15 M4.0 0 L3.8 -.9 M2.5 .1 L2.4 -.9',None,'S',.17),P_('M-1.7 -2.6 L.3 -1.2 L4.6 -.95 L5.1 -1.35 L.75 -1.65 L-1.1 -3.0Z',c,'K',.2),P_('M-1.1 -2.55 L.45 -1.42 L4.7 -1.14',None,'W',.12,'stroke-dasharray=".42 .3"')]; return tf(o,x,y,k,fx=fx)
def taco(x,y,k=1,text='',shut=''):
    """walk-up stand, shut. 13 wide, feet on y=0. text and shut are ready path data"""
    o=[]; o.append(P_('M-.6 .35 L13.8 .35 L13.2 0 L0 0Z','K'))
    o.append(rc(0,-6.2,13,6.2,'S',st='K',sw=.3)); o.append(rc(0,-6.2,13,6.2,'S')); o.append(rc(9.9,-6.2,3.1,6.2,'M')); o.append(rc(0,-1.9,9.9,1.9,'C')); o.append(rc(9.9,-1.9,3.1,1.9,'D'))
    o.append(P_('M0 -1.9 H13 M0 -.95 H9.9 '+''.join(f'M{u+(.5 if j else 0):.2f} {-1.9+.95*j} v.95' for j in (0,1) for u in np.arange(.5,9.5,1.0)),None,'K',.055))
    # shutter
    o.append(rc(1.1,-4.75,7.6,2.75,'D',st='K',sw=.14)); o.append(P_(''.join(f'M1.1 {-4.75+i*.275:.3f} h7.6' for i in range(1,10)),None,'M',.075)); o.append(shut)
    o.append(rc(.7,-2.05,8.4,.32,'W',st='K',sw=.1)); 
    # door
    o+=[rc(10.5,-4.7,1.9,4.7,'D',st='K',sw=.1),rc(10.75,-4.4,1.4,1.5,'K'),el(10.8,-2.2,.1,.1,'A')]
    # awning
    aw=[]; n=11
    for i in range(n): 
        x0,x1=.4+i*.86,.4+(i+1)*.86; X0,X1=-.35+i*.98,-.35+(i+1)*.98; aw.append(P_(f'M{f(x0,-6.0)} L{f(x1,-6.0)} L{f(X1,-4.75)} Q{f((X0+X1)/2+.28,-4.2,(X0+X1)/2,-4.3)} Q{f((X0+X1)/2-.28,-4.2,X0,-4.75)}Z','W' if i%2 else 'A','K',.08))
    o+=aw
    # roof and sign
    o+=[rc(-.5,-6.75,14,.62,'W',.1,'K',.16),rc(-.5,-6.42,14,.29,'S',.05),P_('M1.6 -6.75 V-7.6 M9.6 -6.75 V-7.6',None,'S',.2),P_('M.3 -10.5 Q.3 -11.0 .8 -11.0 L10.2 -11.0 Q10.6 -11.0 10.9 -10.7 L13.3 -9.2 L10.9 -7.7 Q10.6 -7.4 10.2 -7.4 L.8 -7.4 Q.3 -7.4 .3 -7.9Z','C','K',.32),P_('M.55 -10.4 Q.55 -10.75 .9 -10.75 L10.15 -10.75 L12.85 -9.2 L10.15 -7.65 L.9 -7.65 Q.55 -7.65 .55 -8.0Z',None,'W',.09)]
    o.append(text)
    # lamp over the door, stools
    o+=[P_('M11.45 -5.75 v.35',None,'W',.1),P_('M10.95 -5.05 Q11.45 -5.85 11.95 -5.05Z','A','K',.08)]
    for u in (2.4,4.6,6.8): o+=[P_(f'M{u} 0 V-1.3',None,'K',.34),P_(f'M{u} 0 V-1.3',None,'W',.16),P_(f'M{u-.45} .02 h.9',None,'W',.2),el(u,-1.42,.62,.2,'A','K',.12)]
    return tf(o,x,y,k)
def city(w=25,seed=3,cid='ct'):
    """the grid seen from the hills: a lens of streets running to one vanishing point, 25 x 11, origin top left"""
    r=R(seed); shape=[(0,6.6),(2.2,4.4),(5.4,3.5),(9,3.05),(14,3.0),(19,3.2),(22.5,4.2),(25,6.2),(23.5,8.4),(19.5,10.2),(14,11.2),(8,10.6),(3.2,9.0)]; d=cr(shape); hy=2.7; vx=12.6
    o=[P_(d,'H','K',.3),f'<clipPath id="{cid}"><path d="{d}"/></clipPath>']; g=[]; rows=[hy+.45*1.33**i for i in range(12)]; cols=np.arange(-26,27)
    X=lambda u,y:vx+u*(y-hy)*.36
    for y in rows: g.append(ln([(0,y),(w,y)],'M',.035+.012*(y-hy)))
    for u in cols: 
        b=u%5==0; g.append(ln([(vx+u*.02,hy),(X(u,12),12)],'A' if b else 'M',.15 if b else .05))
    ds={'A':[],'W':[],'C':[],'P':[]}
    for i,y in enumerate(rows):
        for u in np.arange(-26,26.01,.5):
            x=X(u,y)
            if not -1<x<w+1: continue
            s=.028+.0165*(y-hy)
            if r.random()<.93: ds[r.choice(list('AAAAWWCP'))].append((x,y,s*r.uniform(.8,1.25)))
        if i<11:
            for u in cols:                                  # lights along the avenues
                for t in (.33,.66):
                    y2=y+(rows[i+1]-y)*t; x=X(u,y2)
                    if -1<x<w+1 and r.random()<.62: ds['W' if u%5 else 'A'].append((x,y2,(.022+.0135*(y2-hy))*r.uniform(.8,1.3)))
    for k,v in ds.items(): g+= [el(a,b,s*1.25,s,k) for a,b,s in v]
    o.append(f'<g clip-path="url(#{cid})">'+''.join(g)+'</g>')
    # downtown, a small tight cluster on the horizon
    for i,(u,h,wd) in enumerate(((9.3,.9,.7),(10.0,1.6,.75),(10.8,1.2,.6),(11.35,2.4,.8),(12.2,3.3,.95),(13.2,2.0,.7),(13.85,2.8,.75),(14.65,1.5,.8),(15.5,1.0,.7))):
        o.append(rc(u,3.5-h,wd,h+.1,'M' if i%2 else 'D',st='K',sw=.12)); q=''.join(f'M{u+.14+c*.17:.3f} {3.5-h+.22+j*.24:.3f}h.09' for c in range(int((wd-.2)/.17)) for j in range(int((h-.2)/.24)) if r.random()<.6); o.append(P_(q or 'M0 0',None,'A' if i%3 else 'W',.10))
    o.append(P_('M12.67 .2 V-.7',None,'S',.08)); o.append(el(12.67,-.72,.12,.12,'C')); return ''.join(o)
def bush(x,y,w,h,seed=0,tone=('D','M','L')):
    """agave: a rosette of swords"""
    r=R(seed); o=[]
    for i,t in enumerate(sorted(np.linspace(-1,1,13),key=lambda v:-(1-abs(v))) if True else []):
        a=-math.pi/2+t*1.35; l=h*(1-.28*abs(t))*r.uniform(.92,1.05); o.append((abs(t),a,l))
    for _,a,l in sorted(o,key=lambda q:q[0]): pass
    L=[]; 
    for _,a,l in sorted(o,key=lambda q:q[0]):
        L.append(P_(blade((x+math.cos(a)*.3,y),a,l,w*.075,.0),tone[1],'K',.2)); L.append(P_(blade((x+math.cos(a)*.3,y),a,l,w*.075,0,side=-1 if math.cos(a)<0 else 1),tone[2] if abs(math.cos(a))>.55 else tone[0]))
    return ''.join(L)
def cloud(x,y,w,seed=0,c='D',c2=None):
    """long flat 1940s cloud bar"""
    r=R(seed); n=5; o=[]
    for i in range(3): 
        ww=w*(1-.26*i)*r.uniform(.9,1.05); xx=x+r.uniform(-.12,.12)*w; yy=y+i*.85-.9; h=.30; o.append(f'M{f(xx-ww/2,yy)} Q{f(xx-ww*.2,yy-h*2.1,xx,yy-h*.9)} T{f(xx+ww/2,yy)} Q{f(xx+ww*.15,yy+h*1.3,xx-ww*.12,yy+h*.8)} T{f(xx-ww/2,yy)}Z')
    return P_(' '.join(o),c)
def hill(pts,cid,lines=7,step=.95):
    """a dark slope with brushed contours following its own edge"""
    p=cr(pts); c=np.mean(np.array(pts,float),0); o=[P_(p,'H'),f'<clipPath id="{cid}"><path d="{p}"/></clipPath>']; r=R(len(pts)*7); g=[]
    for i in range(1,lines):
        P=np.array(pts,float); v=P-c; l=np.hypot(*v.T)[:,None]; q=c+v*(1-i*step/l*(1+.12*np.sin(np.arange(len(P))*1.7+i)[:,None])); d=' '.join(f'{r.uniform(1.2,5):.2f} {r.uniform(.5,2.2):.2f}' for _ in range(7)); g.append(P_(cr(q),None,'M',.09+.05*(i%2),f'stroke-dasharray="{d}"'))
    return ''.join(o)+f'<g clip-path="url(#{cid})">'+''.join(g)+'</g>'
def house(x,y,k=1,on=1,fx=1):
    o=[P_('M0 0 V-1.5 L1.6 -2.5 L3.2 -1.5 V0Z','M','K',.16),P_('M3.2 0 V-1.5 L1.6 -2.5 L5.4 -2.5 L6.4 -1.5 V0Z','D','K',.16),P_('M-.3 -1.35 L1.6 -2.6 L5.5 -2.6 L6.8 -1.4 L3.45 -1.4 L1.6 -2.45 L-.1 -1.2Z','S','K',.1),rc(1.05,-1.25,1.05,.75,'A' if on else 'K',0,'K',.07),rc(4.1,-1.05,1.3,.6,'K' if on else 'A',0,'M',.06),P_('M1.57 -1.25 v.75',None,'K',.07),rc(5.5,-3.0,.45,.9,'M',0,'K',.1)]
    return tf(o,x,y,k,fx=fx)
def pole(x,y,h=11):
    return ''.join([ln([(x,y),(x,y-h)],'K',.62),ln([(x,y),(x,y-h)],'S',.26),ln([(x-1.7,y-h+.7),(x+1.7,y-h+.7)],'K',.5),ln([(x-1.7,y-h+.7),(x+1.7,y-h+.7)],'S',.2)]+[rc(x+u-.1,y-h+.28,.2,.35,'A') for u in (-1.5,-.7,.7,1.5)])
