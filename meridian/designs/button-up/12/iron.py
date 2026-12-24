"""the gates, forged as real surfaces in cm: bars, scrolls, collars, quatrefoils, spears, one shared lock. and the garden behind them"""
import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import engrave as E
HERE=os.path.dirname(os.path.abspath(__file__)); CX=52.
class Gate:
    def __init__(s,w,h): s.P=[]; s.mat=[]; s.w=w; s.h=h; s.mx=1
    def add(s,X,Y,Z,m): s.P.append(dict(X=s.mx*X,Y=Y-s.h/2,Z=Z,U=X*0.,V=Y*0.)); s.mat.append(m)
    def ribbon(s,c,w,h,z=0.,prof='sq',m=1,twist=0,n=13,ds=.09):
        c=np.asarray(c,float); L=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; k=max(3,int(L[-1]/ds)); q=np.linspace(0,L[-1],k); p=np.stack([np.interp(q,L,c[:,i]) for i in (0,1)],1); T=np.gradient(p,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9; N=np.stack([-T[:,1],T[:,0]],1); t=np.sin(np.linspace(-1,1,n)*np.pi/2)
        w=np.interp(np.linspace(0,1,k),np.linspace(0,1,len(w)),w) if np.ndim(w) else np.full(k,w); wd=w[:,None]/2; r=np.sqrt(np.clip(1-t*t,0,1))[None]
        if prof=='sq': f=np.minimum(1,(1-np.abs(t))/.30)[None]*np.ones((k,1))
        elif prof=='ridge': f=(1-.75*np.abs(t))[None]*np.ones((k,1))
        elif prof=='leaf': f=(.35+.65*r)-.55*np.exp(-(t/.13)**2)[None]+.22*np.cos((q[:,None]*5.5-np.abs(t)[None]*3.2))*(np.abs(t)[None]>.12)
        elif prof=='twist': a=np.arcsin(t)[None]+q[:,None]*2*np.pi/twist; f=.55+.45*np.abs(np.cos(2*a))*r-.35*(1-r)
        else: f=r*np.ones((k,1))
        s.add(p[:,:1]+N[:,:1]*t*wd,p[:,1:]+N[:,1:]*t*wd,z+h*f*(np.clip(w/np.max(w),.25,1)[:,None]),m)
    def bar(s,x0,y0,x1,y1,w=1.,h=.8,z=0.,prof='sq',m=1,twist=0): s.ribbon([(x0,y0),(x1,y1)],w,h,z,prof,m,twist)
    def dome(s,x,y,r,h,z=0.,m=1,sy=1.):
        a,b=np.meshgrid(np.linspace(0,np.pi/2,20),np.linspace(0,2*np.pi,41),indexing='ij'); s.add(x+r*np.sin(a)*np.cos(b),y+r*sy*np.sin(a)*np.sin(b),z+h*np.cos(a),m)
    def collar(s,x,y,ang,w=1.7,h=1.05,z=.75,m=1):
        a=np.radians(ang); d=np.array([np.cos(a),np.sin(a)]); n=np.array([-d[1],d[0]]); 
        for o,k in ((-.30,.88),(0,1.),(.30,.88)): c=np.array([x,y])+n*h*o; s.ribbon([c-d*w/2,c+d*w/2],h*.42,.42*k,z,'round',m)
    def scroll(s,box,kind='C',flip=1,w=.95,turns=1.32,z=.15,m=1,leaf=None,vflip=1):
        """a bar rolled at both ends: curvature grows smoothly towards the tips (a true smith's scroll). box=(x0,y0,x1,y1)"""
        u=np.linspace(0,1,1400); v=np.abs(2*u-1); sg=np.sign(2*u-1) if kind=='S' else 1.; k=(.13+.040*(np.exp(4.3*v**1.25)-1))*sg; k=k+(.0 if kind=='S' else .03); th=np.cumsum(k); tot=2*np.pi*turns*2; th*=tot/np.sum(np.abs(k)); th-=th[700]; p=np.c_[np.cumsum(np.sin(th)*flip),np.cumsum(np.cos(th))*vflip]; a,b=p.min(0),p.max(0); hw=w/2; x0,y0,x1,y1=box; lo=np.array([x0+hw,y0+hw]); hi=np.array([x1-hw,y1-hw]); p=(p-a)/(b-a)*(hi-lo)+lo
        W=w*(1-.46*v**3.); s.ribbon(p,W,.72,z,'sq' if w>.7 else 'round',m)
        for e in (p[0],p[-1]): s.dome(e[0],e[1],w*.50,.80,z+.1,m)
        if leaf:                                   # a beaten leaf laid over the belly of the scroll
            for (f0,f1,side) in leaf:
                q=p[int(min(f0,f1)*1399):int(max(f0,f1)*1399)]; q=q[::-1] if f0>f1 else q; T=np.gradient(q,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True); N=np.stack([-T[:,1],T[:,0]],1); t=np.linspace(0,1,len(q)); curl=(side*(.15+.95*t**3))[:,None]; q=q+N*curl*w; s.ribbon(q,1.9*np.sin(np.pi*np.clip(t*.93+.07,0,1))**.7*(.84+.16*np.abs(np.sin(t*np.pi*5))),.55,z+.72,'leaf',2,n=25,ds=.06)
        return p
    def quatre(s,x,y,R,w=.62,boss=True):
        t=np.linspace(0,2*np.pi,160); s.ribbon(np.c_[x+R*np.cos(t),y+R*np.sin(t)],w,.62,.1,'sq'); r=R*.40; d=R*.46
        for i in range(4): a=i*np.pi/2+np.pi/4; q=np.linspace(-2.15,2.15,60)+a; s.ribbon(np.c_[x+d*np.cos(a)+r*np.cos(q),y+d*np.sin(a)+r*np.sin(q)],w*.62,.42,.1,'round')
        if boss: s.dome(x,y,R*.20,.55,.35,2)
    def spear(s,x,yb,h=7.,w=.95,tip=4.6):
        s.bar(x,yb,x,yb-h+tip*.72,w*.8,.7,.0,'ridge'); y=yb-h+tip; t=np.linspace(0,1,60); W=1.9*np.where(t<.38,(.42+.58*np.sin(t/.38*np.pi/2)**1.4),np.cos((t-.38)/.62*np.pi/2)**.85); s.ribbon(np.c_[np.full(60,x),y-t*tip],np.maximum(W,.10),.85,.25,'ridge',2,n=17); 
        for dy,r in ((.12,.72),(.62,.52)): s.ribbon([(x-r,y+dy),(x+r,y+dy)],.46,.62,.45,'round',2)
def top(x): u=np.clip((np.asarray(x,float)-1.)/25.6,0,1); return 26.6-12.2*(u*u*(3-2*u))
LOW=0.
def front():
    g=Gate(64.,84.)
    for mx in (-1,1):
        g.mx=mx; xs=np.linspace(.3,27.4,80); V=(1.05,13.83,26.6)
        g.bar(1.02,top(1.)-1.6,1.02,81.6,1.75,1.0,.0,'sq'); g.bar(26.6,top(26.6)-1.0,26.6,81.8,1.9,1.05,.0,'sq'); g.bar(13.83,top(13.8),13.83,79,1.15,.85,0,'twist',1,3.4)
        g.ribbon(np.c_[xs,top(xs)],1.25,.85,.25,'sq'); x2=xs; g.ribbon(np.c_[x2,top(x2)+6.1],.95,.75,.2,'sq')
        for y,w in ((43.0,1.15),(50.4,1.15),(66.2,1.1),(78.9,1.7)): g.bar(.3,y,27.4,y,w,.85,.25,'sq')
        xf=np.linspace(1.9,25.7,600); al=np.r_[0,np.cumsum(np.hypot(np.diff(xf),np.diff(top(xf))))]
        for i in range(6): q=float(np.interp(al[-1]*(i+.5)/6,al,xf)); sl=float(top(q+.05)-top(q-.05))/.1; g.quatre(q,float(top(q))+3.05,3.05/np.hypot(1,sl)-.72,.50)
        for x in (7.2,13.83,20.4): g.spear(x,float(top(x)),7.6)
        for x in (4.0,10.5,17.1,23.6): g.spear(x,float(top(x)),5.2,.8,3.4)
        g.dome(26.6,float(top(26.6))-2.4,1.35,1.3,.3,2); g.ribbon([(25.5,float(top(26.6))-1.05),(27.7,float(top(26.6))-1.05)],.55,.7,.6,'round',2)
        # upper panel: back-to-back C scrolls, clasped; tops follow the swept rail
        for a,b in ((2.05,13.1),(14.55,25.5)):
            m=(a+b)/2; ya=float(max(top(a+1.5),top(m-1)))+7.0; yb=float(max(top(b-1.5),top(m+1)))+7.0
            for x0,x1,yt,fl in ((a,m+.42,ya,-1),(m-.42,b,yb,1)):
                g.scroll((x0,yt,x1,42.35),'C',fl,.92,1.42,leaf=[(.40,.20,-fl),(.60,.77,fl)])
            yy=(max(ya,yb)+42.3)/2+(.6 if ya!=yb else 0); g.collar(m,yy,0,2.5,1.5); g.bar(m,float(top(m))+6.4,m,float(top(m))+8.6,.6,.5,0,'round'); g.dome(m,float(top(m))+9.1,.62,.6,.2,2); g.bar(m,40.6,m,42.6,.6,.5,0,'round'); g.dome(m,40.2,.62,.6,.2,2)
        # lock band
        for x in (9.35,20.2): g.quatre(x,46.7,2.95,.62)
        for x0,x1,fl in ((12.75,16.6,1),): g.scroll((14.45,43.75,17.0,49.65),'C',1,.58,1.25,z=.1); g.scroll((23.3,43.75,25.75,49.65),'C',-1,.58,1.25,z=.1)
        # lower panel: two C scrolls holding a quatrefoil between them
        for a,b in ((2.05,13.1),(14.55,25.5)):
            m=(a+b)/2
            for x0,x1,fl in ((a+.1,m-.75,1),(m+.75,b-.1,-1)): g.scroll((x0,51.3,x1,65.4),'C',fl,.92,1.36)
            g.quatre(m,58.35,2.75,.62); 
            for q in (-1,1): g.collar(m+q*(m-a-.62-.42)*1.0-q*.55,58.35,90,1.5,1.15)
        # dog bars: close-set at the bottom, to keep the dog in
        for i,x in enumerate(np.linspace(1.05,26.6,11)[1:-1]):
            if abs(x-13.83)>.3: g.bar(x,64.9 if i%2 else 66.2,x,78.9,.70,.62,.05,'ridge')
            if i%2==0 and abs(x-13.83)>.3: g.dome(x,72.5,.78,.75,.25,1); g.ribbon([(x-.6,71.6),(x+.6,71.6)],.35,.5,.3,'round'); g.ribbon([(x-.6,73.4),(x+.6,73.4)],.35,.5,.3,'round')
        for x in V:                                 # rivets where members cross
            for y in (43.,50.4,66.2,78.9): 
                if not(x<2 and 42<y<51): g.dome(x,y,.40,.38,1.05,1)
        for y in (24.5,74.0): g.bar(23.6,y,28.6,y,1.5,.5,.95,'sq'); g.dome(24.5,y,.36,.32,1.4,1); g.dome(26.6,y,.36,.32,1.4,1)
    g.mx=1; lock(g,0.,46.7,5.05); return g
def lock(g,x,y,R):
    """the lock: twelve sides, twelve lancet hours, and a keyhole that is both hands at noon. the opening of the shirt runs through the middle of it"""
    a=np.linspace(0,2*np.pi,385); poly=np.cos(np.pi/12)/np.cos((a+np.pi/12)%(np.pi/6)-np.pi/12)
    for r0,r1,h0,h1,z,m in ((1.0,.965,0,.75,.9,1),(.965,.84,.75,.95,.9,1),(.84,.79,.95,.70,.9,1)): pass
    prof=[(1.0,.4,1),(1.0,1.55,1),(.955,1.85,1),(.86,1.85,1),(.82,1.62,1)]; r=np.array([p[0] for p in prof]); z=np.array([p[1] for p in prof]); q=np.interp(np.linspace(0,1,41),np.linspace(0,1,5),r); zz=np.interp(np.linspace(0,1,41),np.linspace(0,1,5),z); g.add(x+R*q[:,None]*np.sin(a)*poly,y-R*q[:,None]*np.cos(a)*poly,zz[:,None]*np.ones_like(a)[None],2)
    q=np.linspace(.83,0,60)[:,None]; an=((a/(np.pi/6)+.5)%1-.5); lan=np.clip((.150*np.sqrt(np.clip((q-.50)/.28,0,1))*np.sqrt(np.clip((.80-q)/.05,0,1))-np.abs(an)*q*.55)/.03,0,1); 
    f=1.55+0*lan+.10*np.exp(-((q-.44)/.018)**2)+.10*np.exp(-((q-.47)/.018)**2)+.05*np.sin(q*170)*(q<.43); g.add(x+R*q*np.sin(a)*(poly*q/.83+1-q/.83),y-R*q*np.cos(a)*(poly*q/.83+1-q/.83),f*np.ones_like(a)[None],1)
    q=np.linspace(.45,0,40)[:,None]; f=1.74+.05*np.sin(q*170)+.06*np.exp(-((q-.44)/.02)**2); g.add(x+R*q*np.sin(a),y-R*q*np.cos(a),f*np.ones_like(a)[None],2)
    for i in range(12): t=i*np.pi/6; e=np.linspace(0,1,24); rr=.53+.25*e; W=.50*np.sqrt(np.clip(e/.55,0,1))*np.sqrt(np.clip((1-e)/.18,0,1)) if False else (.80 if i==0 else .66)*np.sin(np.pi*np.clip(e*.9+.06,0,1)**1.5)**.7; g.ribbon(np.c_[x+R*rr*np.sin(t),y-R*rr*np.cos(t)],np.maximum(W,.06),.34,1.62,'ridge',2)
    # keyhole: a tall lancet over a round, sunk
    e=np.linspace(0,1,50); g.ribbon(np.c_[np.full(50,x),y+1.25-e*3.2],1.12*np.where(e<.30,np.sqrt(np.clip(1-((e-.17)/.17)**2,0.02,1))*1.0,1)*np.where(e>=.30,.62*(1-((e-.3)/.7)**1.6)+.04,1),.03,1.95,'sq',3)
def rail(g):
    """the railings across the back: same iron, a rail that lifts over the light"""
    xs=np.linspace(-32,32,160); t=lambda x:21.5+5.2*(np.abs(np.asarray(x,float))/30)**1.7
    g.mx=1; g.ribbon(np.c_[xs,t(xs)],1.2,.85,.3,'sq'); g.ribbon(np.c_[xs,t(xs)+3.4],.85,.7,.3,'sq'); g.bar(-32,76.6,32,76.6,1.5,.85,.3,'sq'); g.bar(-32,72.9,32,72.9,.85,.7,.3,'sq')
    for i in range(-5,6):
        x=(i)*6.6+3.3
        if abs(x)>33: continue
        g.bar(x,float(t(x)),x,80.6,.92,.8,0,'ridge'); g.spear(x,float(t(x)),7.2 if i%2 else 6.0,.95,4.4 if i%2 else 3.6)
        for y in (float(t(x)),float(t(x))+3.4,72.9,76.6): g.dome(x,y,.36,.34,1.05,1)
        m=x+3.3; 
        if abs(m)<31: g.quatre(m,float(t(m))+1.7,1.22,.40,True); g.quatre(m,74.75,1.42,.42,True)
def passes(g,pp,seed=2):
    """neutral passes: diffuse, highlight, up-facing, material"""
    L=np.array([-.56,-.58,.59]); f=E.Form(g.P,g.w,g.h,light=tuple(L),ambient=.20,ao=.9,cast=.75,bounce=.18,rim=.1,reach_cm=3.5,ao_cm=1.2); b=f.render(pp); H,W=b.mask.shape; ids=np.r_[g.mat,0]; mat=np.where(b.id>=0,ids[b.id],0).astype(np.uint8)
    n1=noise(W,H,.62*pp,seed,1)-.5; n2=noise(W,H,.13*pp,seed+4,2)-.5; h=(n1*.13+n2*.012)*pp; gy,gx=np.gradient(h.astype(np.float32)); N=b.normal.copy(); N[...,0]-=gx*.95; N[...,1]-=gy*.95; N/=np.linalg.norm(N,axis=-1,keepdims=True); d0=np.clip(b.normal@L.astype(np.float32),.05,1); d=np.clip(N@L.astype(np.float32),0,1); g_=np.clip(b.gray*(.35+.65*d/d0),0,1)
    hv=L+np.array([0,0,1.]); hv/=np.linalg.norm(hv); sp=np.clip(N@hv.astype(np.float32),0,1)**26*np.clip(b.gray*1.7,0,1); h2=np.array([.75,-.15,.62]); sp2=np.clip(N@(h2/np.linalg.norm(h2)).astype(np.float32),0,1)**18*.35; up=np.clip(-b.normal[...,1],0,1)
    return np.dstack([g_,np.clip(sp+sp2,0,1),up]),mat,b.height
def garden(pp):
    """clipped trees in tubs down both sides of a path, one vanishing point. passes: diffuse (light comes from the far end), rim, depth"""
    HZ=38.; F=43.; g=Gate(66.,84.); D=[]
    r=np.random.default_rng(3); zs=[1.22,1.62,2.15,2.85,3.8,5.05,6.7,9.0]
    for i in range(len(zs)-1,-1,-1):
        z=zs[i]; k=1/z
        for sd in (-1,1):
            x=sd*21.5*k; y=HZ+F*k; dz=-z*30; ball=(i%2==0)
            def rev(prof,mat,lump=0.):
                p=np.array(prof,float); t=np.linspace(0,1,90); q=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; q/=q[-1]; R=np.interp(t,q,p[:,0]); Yh=np.interp(t,q,p[:,1]); a=np.linspace(-np.pi/2,np.pi/2,91); 
                if lump: R=R[:,None]*(1+lump*(np.sin(a[None]*13+Yh[:,None]*3.1+i)*np.sin(Yh[:,None]*4.7+a[None]*5+sd)+.8*np.sin(a[None]*29+Yh[:,None]*9)*np.sin(Yh[:,None]*11+i*3)))
                else: R=R[:,None]*np.ones((1,91))
                g.add(x+R*k*np.sin(a)[None],y-Yh[:,None]*k*np.ones((1,91))-0*R,dz+R*k*np.cos(a)[None],mat); D.append(z)
            rev([(0.01,5.2),(4.1,5.2),(4.1,4.4),(3.7,4.3),(3.2,.5),(3.4,.4),(3.4,0)],5)
            if ball:
                rev([(.55,13.5),(.55,5)],5); q=np.linspace(0.02,np.pi-.02,40); rev([(6.3*np.sin(v),19.+6.3*np.cos(v)) for v in q],4,.022); q=np.linspace(.02,np.pi-.02,30); rev([(3.5*np.sin(v),28.2+3.5*np.cos(v)) for v in q],4,.026)
            else: rev([(.05,32.5),(1.2,29.5),(4.9,9.5),(5.1,7.6),(4.2,6.4),(.6,6.2)],4,.022)
    f=E.Form(g.P,g.w,g.h,light=(-.35,-.62,.70),ambient=.22,ao=.6,cast=0.,bounce=.05,rim=.1,ao_cm=1.); b=f.render(pp); H,W=b.mask.shape; ids=np.r_[g.mat,0]; mat=np.where(b.id>=0,ids[b.id],0).astype(np.uint8); dep=np.where(b.id>=0,np.r_[D,99.][b.id],99.).astype(np.float32)
    n=noise(W,H,.15*pp,6,3)-.5; h=n*.075*pp; gy,gx=np.gradient(h.astype(np.float32)); N=b.normal; tw=np.sign(np.arange(W)/pp-g.w/2)[None]*-1.; lat=np.clip(N[...,0]*tw*.9-N[...,1]*.45,0,1)      # the sun is at the end of the path: it lights the sides that face the middle
    g_=np.clip(.30*b.gray+.85*lat**1.4+(gx*tw*.9-gy*.6)*(mat==4),0,1)
    y,x=np.mgrid[0:H,0:W].astype(np.float32); x=(x+.5)/pp-g.w/2; y=(y+.5)/pp; k=np.clip((y-HZ)/F,1e-4,9); X=x/k; Zd=1/k; on=(y>HZ+.55)&(np.abs(X)<13.6)&(y<83); jz=np.abs((np.log(Zd)*0+Zd*2.2)%1-.5); row=np.floor(Zd*2.2); jx=np.abs(((X/6.8+.5*(row%2))%1)-.5); wx=.5-.20*k**0*.12/np.maximum(k,.05)*0; lj=np.minimum((.5-jz)/2.2*F*k*k,(.5-jx)*6.8*k); joint=on*np.clip(1-(lj/.085),0,1); edge=on*np.clip(1-np.abs(np.abs(X)-13.0)*k/.14,0,1); 
    h2=np.sin(row*12.9+np.floor(X/6.8+.5*(row%2))*78.2)*43758.5; tint=h2-np.floor(h2)
    return np.dstack([g_,np.clip(joint+edge,0,1),np.clip(1/dep,0,1),on*(.55+.45*tint)]),mat
def build(n,pp):
    if n=='front': P,m,z=passes(front(),pp); np.savez(f'{HERE}/cache/front.npz',P=(np.clip(P,0,1)*255).astype(np.uint8),m=m)
    if n=='rail': g=Gate(66.,84.); rail(g); P,m,z=passes(g,pp,5); np.savez(f'{HERE}/cache/rail.npz',P=(np.clip(P,0,1)*255).astype(np.uint8),m=m)
    if n=='garden': P,m=garden(pp); np.savez(f'{HERE}/cache/garden.npz',P=(np.clip(P,0,1)*255).astype(np.uint8),m=m)
if __name__=='__main__':
    for n in sys.argv[1].split(','): build(n,float(sys.argv[2])); print(n,flush=True)
