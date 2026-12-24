"""Geometry of the robe: every piece is a layer of neutral light, cached per resolution."""
from rw_cloth import *
CX=70.4
def layer(role,z,m,box,pp,sh=.5,r=.35,grain=1,**k):
    t,g=lit(z,m,pp,grain,**k); return dict(role=role,t=t,g=g,m=m,box=box,s=drop(m,pp,r=r,a=sh) if sh else None)
def rs(A,B,n=160):
    """closed polygon between two curves"""
    return np.vstack([spline(A,n),spline(B,n)[::-1]])
def bx(P,pad=1.): P=np.vstack(P) if isinstance(P,list) else P; a=P.min(0)-pad; b=P.max(0)+pad; return tuple(np.floor(a*2)/2)+tuple(np.ceil(b*2)/2)
def mir(P): P=np.array(P,float); P[:,0]=2*CX-P[:,0]; return P
# ---- lapels (canvas right = wearer's left, on top)
IN=[(81.4,-1),(79.8,5.2),(76.0,9.4),(70.6,13.6),(66.0,21),(63.0,31),(61.6,48)]
OUT=[(90.2,1.6),(91.4,8),(90.8,15.5),(86.6,24),(79.4,34),(70.6,48)]
UIN=mir([(81.4,-1),(79.8,5.2),(76.0,9.4),(70.6,13.6),(68.4,20),(68.0,31),(70,40)]); UOUT=mir([(90.2,1.6),(91.4,8),(90.8,15.5),(86.6,24),(79.0,34),(74,40)])
def lapel(P_in,P_out,pp,seed):
    A,B=spline(P_in,200),spline(P_out,200); mid=(A+B)/2; P=np.vstack([A,B[::-1]]); box=bx(P,1.2); m=poly(P,box,pp); s,t,L=st_field(mid[::4],box,pp)
    h,da,db,a,b=quilt(s,t,3.9,1.25,.66,seed); e=edge_dist(m,pp); h=h*smoothstep(0,.9,e)+.30*np.sqrt(np.clip(1-(1-np.clip(e/.55,0,1))**2,0,1)); h=h+.55*n2(s*.11+3,t*.06,seed+9)
    return h,m,box,B,A,(a,b,da,db)
def ribbon(curve,width,pp,box=None,folds=(),dome=.35,seed=1,ends=(0,0),edge=.35,wob=.05,rnd=(0,0)):
    """a strip of heavy satin. width(s/L)->cm. folds = (t0,w,amp,s0,s1,drift) long ridges; amp may be negative"""
    C=np.asarray(curve,float); box=box or bx(C,max(width(np.linspace(0,1,9)))/2+1.2); s,t,L=st_field(C[::max(1,len(C)//70)],box,pp); u=s/L; w=width(u)/2*(1+wob*n1(s*.45,seed)); v=t/w
    rr=np.ones_like(s)
    for q,r in ((s,rnd[0]),(L-s,rnd[1])):
        if r: rr=rr*np.sqrt(np.clip(1-(1-np.clip(q/r,0,1))**2.4,0,1))
    w=w*(.25+.75*rr) if max(rnd) else w; v=t/w
    m=np.clip((1-np.abs(v))*w*pp+.5,0,1)*np.clip((s-ends[0])*pp+.5,0,1)*np.clip((L-ends[1]-s)*pp+.5,0,1)
    z=dome*np.sqrt(np.clip(1-v**2,0,1)); 
    for i,(t0,fw,amp,s0,s1,dr) in enumerate(folds):
        c=t0+dr*n1(u*2.3+i*3.1,seed+i)+.0; g=smoothstep(s0-.12,s0+.12,u)*(1-smoothstep(s1-.12,s1+.12,u)); q=(v-c)/fw; z=z+amp*g*np.where(q<0,np.exp(-(q*1.7)**2),np.exp(-(q*.75)**2))
    z=z+.035*n2(s*.8,v*2.2,seed+31)+.012*n2(s*2.6+v*3,v*7,seed+32); z=z*rr; e=np.minimum((1-np.abs(v))*w,9); z=z+edge*.22*np.exp(-((e-.16)/.10)**2)-edge*.16*np.exp(-((e-.42)/.05)**2)*(.7+.3*np.sign(np.sin(s*2*np.pi/.34)))
    return z,m,box,(s,t,L,v)
def front(pp):
    out=[]
    hU,mU,bU,oU,iU,_=lapel(UIN,UOUT,pp,40); hT,mT,bT,oT,iT,_=lapel(IN,OUT,pp,11)
    out.append(layer('satin',hU,mU,bU,pp,.45)); 
    for c in (oU,): z,m,_,_=tube(c,.30,b:=bx(c,1),pp); out.append(layer('pipe',z,m,b,pp,.35,.12,0))
    out.append(layer('satin',hT,mT,bT,pp,.6,.5))
    for c in (oT,iT): z,m,_,_=tube(c,.30,b:=bx(c,1),pp); out.append(layer('pipe',z,m,b,pp,.35,.12,0))
    # belt round the body
    by=lambda x:45.0+1.2*np.sin((x-35)/70*np.pi)
    xs=np.linspace(33,108,120); C=np.stack([xs,by(xs)],1); k=(67-33)/75
    f=[(-.55,.20,.30,.0,.40,.25),(.0,.22,.42,.12,.45,.3),(.50,.16,.36,.05,.5,.25),(-.2,.10,.34,.36,.46,.2),(.25,.08,.34,.38,.46,.15),(-.62,.09,.3,.38,.46,.15),(.02,.08,.36,.45,.54,.15),(-.42,.09,.32,.45,.55,.15),(-.6,.2,.38,.5,.85,.3),(.05,.18,.36,.46,.9,.35),(.55,.2,.3,.52,1.1,.2),(.3,.09,.12,.44,.62,.2),(-.3,.09,.14,.44,.6,.2)]
    z,m,b,(s,t,L,v)=ribbon(C,lambda u:6.8-2.0*np.exp(-((u-k)/.055)**2),pp,folds=f,dome=.25,seed=5,wob=.03); belt=layer('belt',z,m,b,pp,.6,.5)
    out+=[belt]+knot(pp); return out
def knot(pp):
    out=[]
    def tail(P,w0,w1,seed,folds):
        c=spline(P,160); return ribbon(c,lambda u:w0+(w1-w0)*smoothstep(0,.5,u)-(w1-2.2)*smoothstep(.74,1.03,u),pp,folds=folds,dome=.42,seed=seed,wob=.015),c
    (z,m,b,_),c=tail([(69.0,46.5),(72.4,50.0),(75.0,54.5),(75.6,59.0),(75.0,63.0)],3.2,6.2,21,[(-.55,.18,.42,-1,1.2,.25),(.05,.2,.55,-1,1.2,.3),(.55,.16,.4,-1,1.2,.2)]); out+=[layer('belt',z,m,b,pp,.6,.5),dict(tassel=c[-1],ang=c[-1]-c[-12],seed=5)]
    (z,m,b,_),c=tail([(66.5,46.5),(64.4,50.2),(62.8,54),(62.9,58.2)],3.2,6.2,22,[(-.55,.2,.42,-1,1.2,.2),(0,.17,.55,-1,1.2,.3),(.5,.2,.4,-1,1.2,.25)]); out+=[layer('belt',z,m,b,pp,.65,.5),dict(tassel=c[-1],ang=c[-1]-c[-12],seed=6)]
    c=spline([(62.6,48.2),(66.2,47.8),(70.0,47.0),(73.0,45.2)],80); z,m,b,_=ribbon(c,lambda u:4.8+1.0*np.sin(np.pi*np.clip(u,0,1)),pp,folds=[(-.45,.18,.4,-1,2,.2),(.05,.2,.5,-1,2,.2),(.6,.14,.3,-1,2,.1)],dome=.8,seed=24,edge=0,rnd=(1.2,1.2)); out.append(layer('belt',z,m,b,pp,.7,.45))
    c=spline([(72.3,41.3),(70.9,43.6),(68.0,46.9),(65.2,49.0),(63.2,50.6)],80); z,m,b,_=ribbon(c,lambda u:7.4-3.0*smoothstep(0,1,u),pp,folds=[(-.66,.13,.40,-1,2,.25),(-.30,.15,.66,-1,2,.35),(.10,.12,.42,-1,.8,.35),(.36,.12,.6,.2,2,.25),(.70,.10,.45,-1,2,.12)],dome=1.25,seed=27,edge=0,wob=.03,rnd=(1.5,1.3)); out.append(layer('belt',z,m,b,pp,.9,.6))
    return out
def cuff(pp,side):
    """turned-back quilted cuff; side 0 = canvas left"""
    u=np.array([.743,-.669]); e0=np.array([1.0,43.5]); e1=np.array([11.5,55.2]); n=(e1-e0)/np.hypot(*(e1-e0)); a=e0-n*2-u*1; b=e1+n*2-u*1; D=10.6; P=np.array([a,a+u*D,b+u*D,b]); e=np.array([a+u*D,b+u*D])
    if side: P=mir(P); e=mir(e)
    box=bx(P,1); m=poly(P,box,pp); c=np.array([P[0]*.5+P[1]*.5,P[3]*.5+P[2]*.5]); s,t,_=st_field(spline(c,8),box,pp); h,*_=quilt(s,t,3.9,1.25,.62,60+side); h=h+.4*n2(s*.13,t*.08,71+side); ee=spline(np.vstack([e[0],e.mean(0)+.0,e[1]]),40)
    z,mm,_,_=tube(ee,.30,b2:=bx(ee,1),pp); r=[layer('satin',h,m,box,pp,.5,.45),layer('pipe',z,mm,b2,pp,.35,.12,0)]; [l.update(cuff=side) for l in r]; return r
def beltback(pp):
    xs=np.linspace(33,108,120); C=np.stack([xs,45.0+1.2*np.sin((xs-35)/70*np.pi)],1)
    f=[(-.5,.2,.34,-.2,.5,.3),(.1,.2,.4,.0,.62,.35),(.55,.16,.3,.2,.8,.25),(-.2,.12,.2,.5,1.1,.3),(-.62,.2,.3,.6,1.3,.25),(.4,.2,.36,.7,1.3,.3)]
    z,m,b,_=ribbon(C,lambda u:6.8+0*u,pp,folds=f,dome=.25,seed=15,wob=.03); return [layer('belt',z,m,b,pp,.6,.5)]
def collarback(pp):
    o=[(50.2,1.0),(53.5,5.2),(60,7.9),(70.4,8.9)]; o=o+[(2*CX-x,y) for x,y in o[-2::-1]]; i=[(59.6,-2),(62,1.4),(66,2.6),(70.4,2.9)]; i=i+[(2*CX-x,y) for x,y in i[-2::-1]]
    A,B=spline(i,160),spline(o,160); P=np.vstack([A,B[::-1]]); box=bx(P,1.2); m=poly(P,box,pp); s,t,_=st_field(((A+B)/2)[::4],box,pp); h,*_=quilt(s,t,3.9,1.25,.62,80); h=h*smoothstep(0,.9,edge_dist(m,pp))+.45*n2(s*.11,t*.08,81)
    z,mm,_,_=tube(B,.30,b2:=bx(B,1),pp); return [layer('satin',h,m,box,pp,.5,.45),layer('pipe',z,mm,b2,pp,.35,.12,0)]
def hoodedge(pp,right):
    """quilted band along the face opening; right hood has its face edge at canvas left"""
    A=[(3.2,-1),(1.6,8),(.6,18),(.7,28),(1.4,37.5)]; B=[(8.6,-1),(7.2,8),(6.4,18),(6.9,28),(8.6,37.5)]
    if not right: A=[(30.1-x,y) for x,y in A]; B=[(30.1-x,y) for x,y in B]
    A=np.array(A,float); A[:,0]+=-1.5 if right else 1.5; A,B=spline(A,120),spline(B,120); P=np.vstack([A,B[::-1]]); box=bx(P,1); m=poly(P,box,pp); s,t,_=st_field(((A+B)/2)[::4],box,pp); h,*_=quilt(s,t,3.9,1.25,.62,90+right); h=h+.45*n2(s*.11,t*.08,91+right)
    z,mm,_,_=tube(B,.30,b2:=bx(B,1),pp); return [layer('satin',h,m,box,pp,.5,.45),layer('pipe',z,mm,b2,pp,.35,.12,0)]
def bellrope(pp,x,y):
    """the lanyard of the bell"""
    c=spline([(x,y),(x+.5,y+6),(x-.7,y+12),(x+.2,y+17.5)],120); z,m,b,_=(*tube(c,.52,b0:=bx(c,1.2),pp,twist=1.05)[:2],b0,0); return [layer('rope',z,m,b,pp,.6,.3,0),dict(tassel=c[-1],ang=c[-1]-c[-8],seed=9,rope=1)]

def hoodlining(pp,right):
    """the hood is lined in the lapel satin, quilted edge to edge; the seam to the face opening is corded"""
    box=(-1.,-1.,31.,37.5); P=np.array([(-1,-1),(31,-1),(31,37.5),(-1,37.5)],float); m=poly(P,box,pp); C=spline([(15,-2),(14.6,12),(14.8,26),(15.4,39)] if right else [(15.1,-2),(15.5,12),(15.3,26),(14.7,39)],60)
    s,t,_=st_field(C[::3],box,pp); h,*_=quilt(s,t,3.9,1.25,.62,90+right); h=h+.45*n2(s*.11,t*.08,91+right); return [layer('satin',h,m,box,pp,0)]
