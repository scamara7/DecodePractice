"""one gothic portal as a height map in cm: the front of the hoodie (jambs, arch, oak doors) and the hood (the orders round the face)"""
import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import engrave as E
import studio as st
HERE=os.path.dirname(os.path.abspath(__file__))
PP=56; X0,Y0,FW,FH=47.,-1.,66.,69.; EC,SP=24.,32.            # front window on the canvas; arc-centre offset, springing line
R0=13.2; ORD=dict(roll1=(1.55,1.45),hol1=(4.35,1.35),roll2=(6.75,1.05),figs=(10.2,2.4),roll3=(13.6,1.0),hood=(15.3,.75))    # centre, half width from the opening
def sm(a,b,k): h=np.clip(.5+.5*(a-b)/k,0,1); return b*(1-h)+a*h+k*h*(1-h)      # smooth max
def ell(u,v,cu,cv,a,b,h,z=0.,rot=0.):
    c,s=np.cos(rot),np.sin(rot); U=(u-cu)*c+(v-cv)*s; V=-(u-cu)*s+(v-cv)*c; q=1-(U/a)**2-(V/b)**2; return np.where(q>0,z+h*np.sqrt(np.clip(q,0,1)),-9.)
def cap(u,v,p,q,r0,r1,z0=0.,z1=0.):
    p=np.array(p,float); q=np.array(q,float); d=q-p; t=np.clip(((u-p[0])*d[0]+(v-p[1])*d[1])/(d@d),0,1); r=r0+(r1-r0)*t; D=np.hypot(u-p[0]-t*d[0],v-p[1]-t*d[1]); return np.where(D<r,z0+(z1-z0)*t+np.sqrt(np.clip(r*r-D*D,0,None)),-9.)
def dogtooth(u,v,w,p):
    """row of four-leaved pyramids, pitch p along v"""
    b=((v/p+.5)%1-.5)*p; a=u; m=np.maximum(np.abs(a),np.abs(b))/w; k=np.minimum(np.abs(a),np.abs(b))/w; an=np.arctan2(b,a); r=np.hypot(a,b)/w; pet=np.abs(np.sin(2*an))      # petals to the corners
    lim=.62+.80*pet**1.1; q=np.clip(1-r/lim,0,1); z=.95*w*q**.75*(1-.42*np.exp(-((pet-1)/.09)**2)*np.clip(r*2.2,0,1)); return np.where(r<lim,z,-9.)
def beads(u,v,w,p): b=((v/p+.5)%1-.5)*p; q=1-(u/w)**2-(b/w)**2; return np.where(q>0,w*np.sqrt(np.clip(q,0,1)),-9.)
def watchman(u,v,kind,seed):
    """a hooded man on a stone seat under a canopy, 9.6 cm tall. v runs down from the canopy tip"""
    Z=np.full(u.shape,-9.); M=np.maximum; tilt=.42 if kind=='asleep' else (.10,-.08,.05,-.12)[seed%4]
    # canopy: a solid gable cut by a trefoil arch, a roll along its edge and a bud on top
    e=v-np.abs(u)*.80-.05; g=(e>0)&(v<2.75)&(np.abs(u)<2.3); tre=np.minimum(np.minimum(np.hypot(u,v-1.75)/.72,np.hypot(u-.86,v-2.55)/.80),np.minimum(np.hypot(u+.86,v-2.55)/.80,np.abs(u)/1.2+(v<2.3)*9))
    Z=M(Z,np.where(g&(tre>1),1.95+.35*np.sqrt(np.clip(1-((e-.22)/.22)**2,0,1))-.25*np.exp(-((tre-1.18)/.07)**2),-9.)); Z=M(Z,ell(u,v,0,.0,.36,.46,.5,1.9))
    for s in (-1,1): Z=M(Z,cap(u,v,(s*2.05,2.7),(s*2.05,3.5),.26,.12,1.5,.8))
    # seat with a moulded front edge, and the bracket under it
    Z=M(Z,np.where((np.abs(u)<2.05)&(v>6.7)&(v<8.8),.55,-9.)); Z=M(Z,np.where((np.abs(u)<2.25)&(np.abs(v-9.05)<.30),1.95+.28*np.sqrt(np.clip(1-((v-9.05)/.3)**2,0,1)),-9)); t=np.clip((v-9.3)/.8,0,1); Z=M(Z,np.where((v>=9.3)&(v<10.1)&(np.abs(u)<2.1-1.7*t**1.5),1.8-1.2*t,-9))
    # the man. heavy cloak: shoulders, chest, two sleeves; lap and knees; skirt falling in tube folds; feet
    B=ell(u,v,0,5.75,1.55,2.05,1.25,.55); 
    for s in (-1,1): B=sm(B,ell(u,v,s*1.22,5.35,.74,1.42,.95,.75,-s*.20),.20)
    f=.12*np.cos(4.6*np.hypot(u*1.0,(v-3.6)*.8)); B=np.where(B>-5,B+f,B)                       # folds hanging from the neck
    for s in (-1,1): B=M(B,ell(u,v,s*.74,7.05,.82,.66,1.25,1.05))
    w=1.52+.12*(v-7); sk=np.where((v>6.9)&(v<8.95)&(np.abs(u)<w),1.62+.30*np.sqrt(np.clip(1-(u/w)**2,0,1))+.20*np.abs(np.cos(u*3.55+.35*np.sin(v*1.7+seed)))*smoothstep(6.9,7.8,v)-.30*np.exp(-(u/.20)**2)*smoothstep(7.0,7.6,v)-.06*(v-7),-9.); B=M(B,sk)
    for s in (-1,1): B=M(B,ell(u,v,s*.62,8.86,.42,.26,.55,1.7))
    # head: cowl with a rolled edge; inside it a face with brow, nose, beard
    hx=.95*np.sin(tilt); hy=3.95+(.25 if kind=='asleep' else 0); c,s_=np.cos(tilt),np.sin(tilt); a=(u-hx)*c+(v-hy)*s_; b=-(u-hx)*s_+(v-hy)*c
    H=ell(a,b,0,-.05,1.12,1.22,1.35,1.05); H=M(H,cap(a,b,(0,-.55),(0,-1.42),.72,.16,1.45,1.15)); H=sm(H,ell(a,b,0,1.05,1.05,.50,1.0,1.0),.15); fq=(a/.70)**2+((b-.12)/.88)**2
    F=1.30+.55*np.sqrt(np.clip(1-(a/.80)**2-((b-.12)/1.05)**2,0,1)); F=F+.22*np.exp(-(a/.13)**2-((b-.16)/.30)**2)*(1+.5*np.clip((b-.0)/.3,-1,1))+.10*np.exp(-((b+.20)/.10)**2)*(np.abs(a)<.52)-.17*np.exp(-((np.abs(a)-.27)/.15)**2-((b-.02)/.11)**2)-.10*np.exp(-(a/.25)**2-((b-.55)/.05)**2)+(.10+.05*np.cos(a*22))*smoothstep(.42,.62,b+.5*np.abs(a)); H=np.where(fq<1,F,H); H=M(H,np.where(np.abs(np.sqrt(fq)-1.09)<.14,2.30+.12*np.sqrt(np.clip(1-((np.sqrt(fq)-1.09)/.14)**2,0,1))-.28*np.clip(b,0,1),-9.)); B=M(B,H)
    hands={'asleep':((-.42,6.62),(.42,6.66)),'lantern':((-.52,6.5),(1.22,5.95))}.get(kind,((-.92,6.22),(.92,6.22)))
    for s,h in ((-1,hands[0]),(1,hands[1])): B=M(B,cap(u,v,(s*1.42,5.75),h,.52,.40,1.35,2.10)); B=M(B,ell(u,v,h[0]-s*.22,h[1]+.02,.30,.24,.34,2.28))
    if kind=='dial': q=np.hypot(u,v-6.05); an=np.arctan2(u,6.05-v); B=M(B,np.where(q<.98,2.55+.16*smoothstep(.98,.90,q)-.16*smoothstep(.80,.75,q)+.14*((q>.58)&(q<.74)&(np.abs(((an/(np.pi/6)+.5)%1)-.5)<.17))+.18*((np.abs(u)<.075)&(v<6.12)&(v>5.45)),-9.))
    if kind=='lantern': U=np.abs(u-1.28); B=M(B,np.where((U<.52)&(v>6.35)&(v<7.75),2.5-.42*((np.abs(U-.24)<.15)&(v>6.55)&(v<7.5)),-9.)); B=M(B,np.where((v>5.78)&(v<=6.36)&(U<.52*(v-5.78)/.55+.06),2.52,-9.))
    if kind=='book': B=M(B,np.where((np.abs(u)<1.15)&(np.abs(v-6.05+.10*np.cos(u*2.7))<.68),2.35+.26*np.abs(np.sin(u*2.4))-.05*((v*5)%1<.3)*(np.abs(np.abs(u)-.58)<.38),-9.))
    return M(Z,B)
def capital(u,v,w):
    """little bell with two rows of curled leaves; v 0..3.4 from the top"""
    Z=np.where((v>0)&(v<.75)&(np.abs(u)<w*1.42),w*.95+.16*np.cos((v-.37)*8),-9.); bw=w*(1.28-.40*smoothstep(.7,3.0,v)); Z=np.maximum(Z,np.where((v>=.75)&(v<3.1)&(np.abs(u)<bw),w*.95*np.sqrt(np.clip(1-(u/bw)**2,0,1))-.15,-9.))
    for k,(cv,sg) in enumerate(((1.25,1.),(2.15,.82))):
        for cu in ((-.95,0,.95) if k==0 else (-.52,.52)): Z=np.maximum(Z,ell(u,v,cu*w,cv,.40*w*sg+.1,.50*sg,.55,w*.70*np.sqrt(max(0,1-(cu*.8)**2)))); Z=np.maximum(Z,cap(u,v,(cu*w,cv+.1),(cu*w*.8,3.0),.16,.10,w*.62,w*.6))
    return np.maximum(Z,np.where((np.abs(v-3.2)<.22)&(np.abs(u)<w*1.12),w*1.05*np.sqrt(np.clip(1-(u/(w*1.12))**2,0,1))+.12,-9.))
def base(u,v,w):
    """v 0 at the top of the base, 5 at the floor"""
    Z=np.full(u.shape,-9.)
    for c,h,k in ((.3,.3,1.08),(1.45,.55,1.30)): Z=np.maximum(Z,np.where((np.abs(v-c)<h)&(np.abs(u)<w*k),w*k*np.sqrt(np.clip(1-(u/(w*k))**2,0,1))+.30*np.sqrt(np.clip(1-((v-c)/h)**2,0,1)),-9.))
    Z=np.maximum(Z,np.where((v>.5)&(v<1.0)&(np.abs(u)<w*1.05),w*.98*np.sqrt(np.clip(1-(u/(w*1.05))**2,0,1)),-9.)); return np.maximum(Z,np.where((v>2.0)&(np.abs(u)<w*1.36),w*1.05-.12*(np.abs(u)>w*.75)*(np.abs(u)-w*.75)/w*4,-9.))
def orders(r,s,jamb,figs,vous=6.2):
    """r = distance from the opening, s = run along the moulding (jamb: down the front, positive below the springing). returns height; -9 = no stone"""
    Z=np.where((r>-.4)&(r<16.1),-2.6+.115*r,-9.); step=np.floor(np.clip(r,0,16)/5.6); Z=np.where(Z>-5,Z+.35*step,Z)                      # splayed bed the mouldings sit in
    def add(z): nonlocal Z; Z=np.maximum(Z,z)
    z0=lambda c:-2.2+.12*c
    for k in ('roll1','roll2','roll3'):
        c,w=ORD[k]; u=r-c; sh=np.where(np.abs(u)<w,z0(c)+.55+1.15*np.sqrt(np.clip(w*w-u*u,0,None)),-9.)
        if k=='roll1': sh=np.maximum(sh,np.where(np.abs(u)<.24,z0(c)+.55+1.15*w+.13,-9.))                      # keel
        if k=='roll2': sh=np.where(np.abs(u)<w,sh+.20*np.cos((s*2.1+u*1.6)*np.pi/1.5)*np.sqrt(np.clip(1-(u/w)**2,0,1)),sh)  # twisted
        if jamb:
            v=s+0.; C=capital(u,v+1.2,w); sh=np.where((v>-1.2)&(v<2.2),-9.,sh); add(np.where(C>-5,C+z0(c)+.55,-9.)); 
            Bz=base(u,v-28.4,w); sh=np.where(v>30.4,-9.,sh); add(np.where(Bz>-5,Bz+z0(c)+.55,-9.))
            add(np.where((np.abs(v-15.2)<.42)&(np.abs(u)<w*1.16),z0(c)+.62+1.2*np.sqrt(np.clip((w*1.16)**2-u*u,0,None))+.22*np.sqrt(np.clip(1-((v-15.2)/.42)**2,0,1)),-9.))     # shaft ring
        add(sh)
    c,w=ORD['hol1']; u=r-c; add(np.where(np.abs(u)<w+.25,z0(c)-.5-.85*np.sqrt(np.clip(1-(u/(w+.25))**2,0,1)),-9.)); d=dogtooth(u,s,w*.98,2.62); lo=(s<27.8) if jamb else np.ones_like(s,bool); add(np.where((d>-5)&lo,d+z0(c)-.75,-9.))
    c,w=ORD['roll3']; b=beads(r-(c+1.28),s,.22,.52); add(np.where((b>-5)&lo,b+z0(c)+.55,-9.)); b=beads(r-(ORD['roll1'][0]+1.62),s,.20,.50); add(np.where((b>-5)&lo,b+z0(2)+.2,-9.))
    c,w=ORD['figs']; u=r-c; add(np.where(np.abs(u)<w+.05,z0(c)-1.15*np.sqrt(np.clip(1-(u/(w+.1))**2,0,1))-.1,-9.))
    for s0,kind,sd in figs: v=s-s0; m=(v>-.6)&(v<10.2)&(np.abs(u)<2.4); F=np.full(r.shape,-9.); F[m]=watchman(u[m],v[m],kind,sd); add(np.where(F>-5,F*.92+z0(c)-.95,-9.))
    c,w=ORD['hood']; u=r-c; add(np.where(np.abs(u)<w,z0(c)+.75+.75*np.sqrt(np.clip(1-(u/w)**2,0,1))-.45*np.exp(-((u+.35)/.13)**2),-9.))
    if jamb: add(np.where((s>28.4+2.)&(r>-.4)&(r<16.4),.75-.05*np.abs(r-8)+.20*(np.floor(r/3.3)%2),-9.))
    return Z
def crockets(r,s,p,Z,lo=None):
    b=((s/p+.5)%1-.5)*p; u=r-16.05; q=np.full(r.shape,-9.)
    q=np.maximum(q,cap(u,b,(-.4,.75),(.75,.10),.34,.30,-.15,.35)); q=np.maximum(q,ell(u,b,1.05,-.28,.62,.44,.75,.05,-.7)); q=np.maximum(q,ell(u,b,.62,-.62,.52,.36,.65,.05,-1.5)); q=np.maximum(q,ell(u,b,1.22,.32,.50,.34,.62,0,.25)); q=np.where(q>-5,q-.10*np.cos((u*3+b*5)*2.4),q)
    if lo is not None: q=np.where(lo,q,-9.)
    return np.maximum(Z,q)
KINDS_R=[(-26.6,'dial',1),(-14.4,'book',2),(3.0,'lantern',3),(16.4,'dial',4)]; KINDS_L=[(-26.6,'lantern',5),(-14.4,'dial',6),(3.0,'asleep',7),(16.4,'book',8)]
TINT={}
def blocks(r,s,js,k):
    band=np.digitize(r,[2.95,5.6,7.8,12.6,14.55]); h=np.sin(k*12.9898+band*78.233)*43758.5453; return (h-np.floor(h)-.5).astype(np.float32)
def front(pp=PP):
    """-> height, id (0 stone, 1 oak, 2 iron, 3 light), mask"""
    W,H=int(round(FW*pp)),int(round(FH*pp)); y,x=np.mgrid[0:H,0:W].astype(np.float32); x=(x+.5)/pp+X0-80; y=(y+.5)/pp+Y0; ax=np.abs(x); up=np.clip(SP-y,0,None); q=np.hypot(ax+EC,up); r=np.where(y<SP,q-EC-R0,ax-R0); s=np.where(y<SP,-np.arctan2(up,ax+EC)*(R0+EC+8),y-SP)
    Z=np.where(x<0,orders(r,s,True,KINDS_R),orders(r,s,True,KINDS_L)); Z=crockets(r,s,4.15,Z,s<27.5); Z=np.where(y>66.6,-9,Z); idm=np.zeros(Z.shape,np.uint8)
    # ---- the doors: planks, straps, studs, one leaf pushed open
    dm=(r<=-.35)&(y<66.4); left=x<0; hinge=np.where(left,x+R0,R0-x); Wd=R0-.35
    open_=2.75; gap=(x>-.06)&(x<open_-.62); jam=(x>=open_-.62)&(x<open_)      # the leaf on the wearer's left stands ajar
    lu=np.where(left,x+Wd,Wd-(x-open_)*Wd/(Wd-open_)); lu=np.clip(lu,0,Wd); pl=Wd/5; k=np.floor(lu/pl); f=lu/pl-k; rs=np.random.default_rng(4).normal(size=(2,8)); kk=np.clip(k,0,5).astype(int); li=left.astype(int)
    depth=-4.2+np.where(left,0,-1.1*(1-np.clip((x-open_)/(Wd-open_),0,1)))
    n1=noise(W,H,1.0*pp,11,4)-.5; g1=np.sin((lu*9+4.5*n1+rs[li,kk]*9)*2.2+.18*y*np.sin(k*3)+1.6*np.sin(y*.21+k*2.3)); pk=depth+.05*rs[li,kk]-.42*np.exp(-(np.minimum(f,1-f)/.045)**2)+.030*g1+.05*n1
    dz=pk; di=np.ones(Z.shape,np.uint8)
    edge=np.where(Wd-lu<1.15,depth+.38-.25*np.exp(-((Wd-lu-1.15)/.06)**2),-9); dz=np.maximum(dz,edge)
    dz=np.where(jam,-5.6+(x-open_+.62)*2.1+.05*np.sin(y*3.1+2*np.sin(y*.7)),dz)          # the thickness of the open leaf, catching the light
    for yy in (24.6,40.6,56.2):       # strap hinges: a bar that splits into two scrolls and ends in a spear
        b=y-yy; L=Wd*.86; w=.62*(1-.30*lu/L); bar=np.where((np.abs(b)<w)&(lu<L*.80),.52+.10*np.sqrt(np.clip(1-(b/w)**2,0,1)),-9)
        tip=np.where((lu>=L*.80)&(lu<L)&(np.abs(b)<.95*np.clip((L-lu)/(L*.20),0,1)**.8*np.clip((lu-L*.78)/.5,0,1)**.5),.52+.28*(1-np.abs(b)/.95),-9); bar=np.maximum(bar,tip)
        for sg in (-1,1):
            for cu,R in ((L*.30,2.55),(L*.62,1.85)):
                t=np.linspace(0,1,64); an=-np.pi/2+t*4.3; rr=R*(1-.66*t); px=cu+R*.55*t*1.1+rr*np.cos(an)*1.0; py=(R+0*t)+rr*np.sin(an); D=np.full(Z.shape,9.,np.float32); m=(np.abs(b*sg-R)<R+.6)&(np.abs(lu-cu)<R*2.1)&dm
                if m.any():
                    A,B=lu[m],b[m]*sg; d_=np.full(A.shape,9.); tw=np.zeros(A.shape)
                    for i in range(0,63): 
                        ex,ey=px[i+1]-px[i],py[i+1]-py[i]; tt=np.clip(((A-px[i])*ex+(B-py[i])*ey)/(ex*ex+ey*ey+1e-9),0,1); dd=np.hypot(A-px[i]-tt*ex,B-py[i]-tt*ey)/(.36-.16*t[i]+.16*np.exp(-((t[i]-1)/.05)**2)); d_=np.minimum(d_,dd)
                    D[m]=d_
                bar=np.maximum(bar,np.where(D<1,.44+.16*np.sqrt(np.clip(1-D**2,0,1)),-9))
        for cu in np.arange(1.0,L*.8,1.75): q=1-((lu-cu)**2+b**2)/.075; bar=np.maximum(bar,np.where(q>0,.62+.22*np.sqrt(np.clip(q,0,1)),-9))
        m=bar>-5; dz=np.where(m,np.maximum(dz,depth+bar),dz); di=np.where(m,2,di)
    for yy in (16.6,20.4,28.8,32.6,36.4,44.8,48.4,52.0,60.4,64.):                         # nails in rows
        for i in range(5): q=1-((lu-pl*(i+.5))**2+(y-yy)**2)/.050; m=(q>0)&(lu<Wd-1.1); dz=np.where(m,np.maximum(dz,depth+.12+.26*np.sqrt(np.clip(q,0,1))),dz); di=np.where(m,2,di)
    for sgn in (0,1):     # ring handles on twelve-sided roses
        cx,cy=(2.35,48.6); a=Wd-cx-lu; b=y-cy; an=np.arctan2(b,a); rd=np.hypot(a,b); poly=rd*np.cos((an+np.pi/12)%(np.pi/6)-np.pi/12); m=(poly<1.05)&(left if sgn else ~left); dz=np.where(m,np.maximum(dz,depth+.50+.16*smoothstep(1.05,.8,poly)+.3*np.sqrt(np.clip(1-(rd/.42)**2,0,1))),dz); rg=np.abs(np.hypot(a,b-1.55)-1.42); m2=(rg<.24)&(left if sgn else ~left); dz=np.where(m2,np.maximum(dz,depth+.86+np.sqrt(np.clip(.0576-rg*rg,0,1))),dz); di=np.where(m|m2,2,di)
    Z=np.where(dm,dz,Z); idm=np.where(dm,di,idm); g=dm&gap; Z=np.where(g,-6.2,Z); idm=np.where(g,3,idm); 
    # wear: soft pits and a few bruised edges on the stone, joints between the blocks
    st_=(idm==0)&(Z>-5); n2=noise(W,H,.55*pp,5,5)-.5; Z=np.where(st_,Z+.10*n2,Z); js=np.where(y<SP,(s+100)%7.1,(y+1.2)%6.9); jt=np.where((r>-.4)&(r<16.),np.exp(-((js-.5)/.045)**2),0); Z=np.where(st_,Z-.11*jt,Z)
    TINT['t']=blocks(r,s,js,np.where(y<SP,np.floor((s+100)/7.1),60+np.floor((y+1.2)/6.9)))+np.where(idm==1,0.,0); TINT['t']=np.where(idm==1,(rs[li,kk]*.16),TINT['t'])
    return Z.astype(np.float32),idm,(Z>-8)
def hood(pp=PP):
    """hoodR (face edge on the left). mirror it for hoodL"""
    W,H=st.size('hoodie','hoodR',pp); o=st.outline('hoodie','hoodR',10)>.5; ys=[];es=[]
    for i in range(16,o.shape[0]-14): q=np.where(o[i])[0]; ys.append(i/10); es.append(q[0]/10)
    p=np.polyfit(ys,es,5); y,x=np.mgrid[0:H,0:W].astype(np.float32); x=(x+.5)/pp; y=(y+.5)/pp; r=x-np.polyval(p,np.clip(y,1.6,35.2)); s=y-.2
    return r,s
def hoodz(side,pp=PP):
    r,s=hood(pp); f=[(3.6,'dial',9),(19.6,'lantern',10)] if side=='R' else [(3.6,'book',11),(19.6,'dial',12)]
    if side=='L': r,s=r[:,::-1],s[:,::-1]; r,s=r[:,::-1],s[:,::-1]
    Z=orders(r,s,False,f); Z=crockets(r,s,4.15,Z); n2=noise(Z.shape[1],Z.shape[0],.55*pp,5,5)-.5; js=(s+100)%7.1; Z=np.where(Z>-5,Z+.10*n2-.11*np.exp(-((js-.5)/.045)**2)*(r<16),Z); Z=np.where(r<-.0,np.where(r>-3,-2.4,Z),Z); TINT['t']=blocks(r,s,js,np.floor((s+100)/7.1)); return Z.astype(np.float32),np.zeros(Z.shape,np.uint8),Z>-5
def lights(Z,idm,mask,pp,gapx=None):
    """neutral light passes: noon from top left, low sun from the right, and the light that escapes between the doors"""
    z=np.where(mask,Z,-9.); bg=np.where(mask,Z,-3.2).astype(np.float32); kw=dict(ambient=.20,ao=1.,rim=.12,ao_cm=1.7)
    noon=E.from_height(bg,pp,light=(-.52,-.60,.60),cast=.9,reach_cm=5,bounce=.16,**kw); low=E.from_height(bg,pp,light=(.80,-.30,.44),cast=.9,reach_cm=6,bounce=.10,**kw); amb=E.from_height(bg,pp,light=(0,-.2,1),cast=0.,**kw); P=[noon,low,amb]
    if gapx is not None:
        H,W=Z.shape; y,x=np.mgrid[0:H,0:W].astype(np.float32); x=(x+.5)/pp-gapx; y=(y+.5)/pp+Y0; b=blur(bg,.03*pp); gy,gx=np.gradient(b*pp); nz=1/np.sqrt(1+gx*gx+gy*gy); lx=-(x-1.05); lz=np.where(np.abs(x-1.05)<13.6,1.2,2.6)-(b+4.)*.55; d=np.hypot(lx,lz)+1e-3; L=np.clip((-gx*nz*lx/d+nz*np.clip(lz,.0,9)/d),0,1); fall=1/(1+(np.abs(x-1.05)/4.6)**2)+1.2*((x>2.1)&(x<2.76)); P.append((L*fall*(.35+.65*amb/np.maximum(blur(amb,2*pp),.2)).clip(0,1.3)).astype(np.float32))
    else: P.append(np.zeros_like(noon))
    return np.dstack(P)
BX0,BY0,BW,BH=68.,11.,24.,44.
def window(pp=PP):
    """the back: one lancet in a plain wall"""
    W,H=int(round(BW*pp)),int(round(BH*pp)); y,x=np.mgrid[0:H,0:W].astype(np.float32); x=(x+.5)/pp+BX0-80; y=(y+.5)/pp+BY0; ax=np.abs(x); w,e,sp=2.7,3.6,25.5; up=np.clip(sp-y,0,None); r=np.where(y<sp,np.hypot(ax+e,up)-e-w,ax-w); bot=47.; r=np.where(y>bot,np.maximum(r,y-bot),r)
    c=np.floor((y-sp)/3.55); L=np.where(c%2==0,5.9,4.2); an=np.degrees(np.arctan2(up,ax+e)); vs=np.floor(an/17.5); arch=y<sp; out=np.where(arch,4.9+.0*vs,L-.0); side=(ax-w<out)&(y<bot+.0)&(y>=sp)|((r<out)&arch); Z=np.full(x.shape,-9.,np.float32); idm=np.zeros(Z.shape,np.uint8)
    Z=np.where(side&(r>=2.1),.55,Z); Z=np.where((r>=0)&(r<2.1)&(y<bot),-2.4+2.95*(r/2.1)**.9,Z); Z=np.where((r>=2.1)&(r<2.55)&(y<bot),.55+.28*np.sqrt(np.clip(1-((r-2.32)/.23)**2,0,1)),Z)
    hm=(np.abs(r-5.25)<.55)&(y<sp+1.2); Z=np.where(hm,1.0+.7*np.sqrt(np.clip(1-((r-5.25)/.55)**2,0,1))-.3*np.exp(-((r-4.95)/.1)**2),Z)
    for s_ in (-1,1): 
        for d in (dogtooth(x-s_*(w+5.25),y-sp-2.0,.95,99.),): Z=np.where((d>-5)&(np.abs(y-sp-2.0)<1.6)&(np.abs(x-s_*(w+5.25))<1.6),np.maximum(Z,d+.75),Z)
    sill=(y>=bot)&(y<bot+2.0)&(ax<7.1); Z=np.where(sill,1.5-.55*(y-bot)/2.0+.25*np.exp(-((y-bot-1.5)/.18)**2),Z)
    g=(r<0)&(y<bot); p,q=(x*1.0+y*.62)/1.32,(x*1.0-y*.62)/1.32; fp,fq=np.abs((p+.5)%1-.5),np.abs((q+.5)%1-.5); lead=np.minimum(np.minimum(fp,fq)*1.12,np.abs(r)); bar=np.min([np.abs(y-yy) for yy in (24.2,30.2,36.2,42.2)],0); Z=np.where(g,-2.9,Z); idm=np.where(g,3,idm); L_=g&((lead<.085)|(bar<.16)); Z=np.where(L_,-2.6,Z); idm=np.where(L_,2,idm)
    stn=(idm==0)&(Z>-5); n2=noise(W,H,.55*pp,5,5)-.5; j=np.where(arch,np.abs((an/17.5+.5)%1-.5)*17.5*np.pi/180*(ax+e+.01),np.abs(((y-sp)/3.55+.5)%1-.5)*3.55); j=np.where(r>=.1,j,9); Z=np.where(stn,Z+.10*n2-.13*np.exp(-(j/.05)**2)*(r<4.7)*(y<bot),Z)
    h=np.sin((p//1)*12.9+(q//1)*78.2)*43758.5; t=(h-np.floor(h)-.5); h2=np.sin(np.where(arch,vs+40,c)*12.9898+np.sign(x)*7.7)*43758.5; TINT['t']=np.where(g,t,h2-np.floor(h2)-.5).astype(np.float32); return Z.astype(np.float32),idm,(Z>-5)
def build(name,pp=PP):
    f=f'{HERE}/cache/{name}.npz'
    if name=='front': Z,i,m=front(pp); L=lights(Z,i,m,pp,80-X0)
    elif name=='back': Z,i,m=window(pp); L=lights(Z,i,m,pp); g=(i>=2)*1.; L[...,3]=np.clip(blur(g.astype(np.float32),1.1*pp)*1.7*(L[...,2]+.2),0,1)*(i<2)
    else: Z,i,m=hoodz(name[-1],pp); L=lights(Z,i,m,pp)
    np.savez(f,L=(np.clip(L,0,1)*255).astype(np.uint8),i=i,m=m,t=(np.clip(TINT['t']+.5,0,1)*255).astype(np.uint8),z=(np.clip(Z+7,0,12)*20).astype(np.uint8)); return L,i,m
if __name__=='__main__':
    pp=float(sys.argv[2]) if len(sys.argv)>2 else PP
    for n in sys.argv[1].split(','): 
        L,i,m=build(n,pp); print(n,L.shape,flush=True)
