"""The crowd: people seen from behind, built as distance fields on real proportions (metres, z up, y towards the stage) and turned into meshes. Hands have fingers because hands are what you see at a concert."""
import numpy as np
from numba import njit
from skimage.measure import marching_cubes
@njit(cache=True,fastmath=True)
def field(c,n,x0,y0,z0,h,nx,ny,nz,hair,hc,seed):
    o=np.full((nx,ny,nz),.2,np.float32)
    for i in range(nx):
        for j in range(ny):
            for k in range(nz):
                px,py,pz=x0+i*h,y0+j*h,z0+k*h; d=1e6
                for q in range(n):
                    a=c[q]; bx,by,bz=a[4]-a[0],a[5]-a[1],a[6]-a[2]; ax,ay,az=px-a[0],py-a[1],pz-a[2]; l=bx*bx+by*by+bz*bz+1e-9; t=min(max((ax*bx+ay*by+az*bz)/l,0.),1.); e=np.sqrt((ax-bx*t)**2+(ay-by*t)**2+(az-bz*t)**2)-(a[3]*(1-t)+a[7]*t); w=a[8]
                    if d>1e5: d=e
                    elif w>0: g=min(max(.5+.5*(d-e)/w,0.),1.); d=d*(1-g)+e*g-w*g*(1-g)
                    elif e<d: d=e
                if hair>0 and d<.05: th=np.arctan2(py-hc[1],px-hc[0]); d+=hair*(np.sin(34*th+3*np.sin(14*pz+seed)+seed)*.6+np.sin(71*th+5*np.sin(9*pz+seed))*.4+.5*np.sin(40*pz+7*th+seed))
                if hair<0 and d<.05: d+=hair*(np.sin(16*px+9*pz+seed+2*np.sin(8*pz+seed))+np.sin(13*pz-7*px+2.5*np.sin(11*px+seed)))*.5
                o[i,j,k]=d
    return o
def mesh(c,h,hair=0.,hc=(0,0,0),seed=0.):
    c=np.array(c,np.float64); r=np.maximum(c[:,3],c[:,7]).max()+.03; P=np.vstack([c[:,:3],c[:,4:7]]); lo,hi=P.min(0)-r,P.max(0)+r; n=np.ceil((hi-lo)/h).astype(int)+1
    v,f,_,_=marching_cubes(field(c,len(c),*lo,h,*n,hair,np.array(hc,np.float64),seed),0.); return v*h+lo,f[:,::-1]
V=lambda *a: np.array(a,np.float64)
nrm=lambda v: v/(np.linalg.norm(v)+1e-9)
def ik(a,b,l1,l2,pole):
    d=b-a; L=np.linalg.norm(d)+1e-6; M=(l1+l2)*.99
    if L>M: b=a+d/L*M; d=b-a; L=M
    x=(L*L+l1*l1-l2*l2)/(2*L); h=np.sqrt(max(l1*l1-x*x,0)); u=d/L; p=nrm(pole-u*np.dot(pole,u)); return a+u*x+p*h,b
def hand(w,d,n,kind,side):
    """w wrist, d where the fingers go, n palm normal, side +1 right -1 left -> round cones"""
    d=nrm(d); n=nrm(n-d*np.dot(n,d)); s=np.cross(d,n)*side; c=[]; A=lambda a,ra,b,rb,k: c.append([*a,ra,*b,rb,k])
    curl=dict(open=(8,10,8),relax=(28,34,20),fist=(78,95,60),grip=(30,62,50),point=(78,95,60))[kind]; spread=dict(open=.24,relax=.12,fist=.0,grip=.05,point=.0)[kind]
    A(w-d*.05,.026,w,.024,.0)
    for i,(o,l) in enumerate(((-.031,.90),(-.0105,1.0),(.0105,.95),(.030,.76))):
        k=w+d*.088*(1-.04*abs(i-1.4))+s*o*1.08; A(w+s*o*.55+d*.012,.0165,k,.0125,.018); a=np.radians(np.array(curl if not (kind=='point' and i==0) else (2,4,3))); th=0.; p=k; dd=nrm(d+s*(o/.031)*spread)
        for m,(sl,r) in enumerate(((.046,.0102),(.030,.0092),(.024,.0084))): th+=a[m]; q=p+(dd*np.cos(th)+n*np.sin(th))*sl*l; A(p,r+.0006,q,r-.0004,.004); p=q
    t0=w+d*.022-s*.022+n*.008; t=dict(open=nrm(-s*.95+d*.65),relax=nrm(-s*.7+d*.8+n*.3),fist=nrm(s*.5+n*.8+d*.45),grip=nrm(-s*.75+d*.55+n*.45),point=nrm(s*.5+n*.8+d*.4))[kind]
    p=t0+nrm(-s*.5+d*.8+n*.3)*.036; A(t0,.0175,p,.0145,.018); q=p+t*.034; A(p,.0130,q,.0112,.005); A(q,.0112,q+nrm(t+d*.25)*.027,.0092,.004); return c
def person(g,top='tee',head='short',aR=None,aL=None,hR='open',hL='open',scale=1.,turn=0.):
    """one person standing at the origin, facing +y. aR/aL = wrist target or None (arm down). returns [(kind,verts,faces)]"""
    H=1.0; sh=V(0,0,1.44); out=[]; body=[]; B=lambda a,ra,b,rb,k=.05: body.append([*a,ra,*b,rb,k]); th=1.18 if top!='tee' else 1.0
    B(V(0,0,.75),.17*th,V(0,0,1.10),.155*th); B(V(-.05,0,1.10),.14*th,V(-.06,.01,1.34),.12*th,.08); B(V(.05,0,1.10),.14*th,V(.06,.01,1.34),.12*th,.08); B(V(-.165,0,1.40),.068*th,V(.165,0,1.40),.068*th,.08); B(V(0,-.005,1.42),.075,V(0,.005,1.52),.058,.05)
    skin=[]
    for sd,w,hk in ((1,aR,hR),(-1,aL,hL)):
        s=V(sd*.185,0,1.40)
        if w is None: w=V(sd*.27,.10,.88)
        w=np.asarray(w,float); up=w[2]>1.45
        if up: s=s+V(-sd*.012,0,.045)
        e,w=ik(s,w,.295,.265,V(sd*.75,.35,-.25) if up else V(sd*.3,-1,0)); fd=nrm(w-e)
        if top=='tee': m=s+(e-s)*.62; B(s,.070,m,.074,.05); skin+= [[*(s+(e-s)*.45),.050,*e,.043,.0],[*e,.043,*(e+(w-e)*.35),.044,.02],[*(e+(w-e)*.35),.044,*w,.027,.02]]
        else: B(s,.082,e,.070,.05); B(e,.070,e+(w-e)*.86,.056,.03); B(e+(w-e)*.86,.048,e+(w-e)*.95,.044,.0); skin+=[[*(e+(w-e)*.8),.03,*w,.026,.0]]
        if hk!='none' and up: out.append(('hand',hand(w,fd*1.0+V(0,.12,.35) if hk!='grip' else V(sd*-.30,0,.95),V(0,1,.15) if hk in('open','relax') else V(0,1,-.2),'open' if hk=='grip' else hk,sd)))
    hd=V(0,.035,1.635); f=V(0,1,0); u=V(0,0,1); skull=[[*(hd+u*.012-f*.012),.088,*(hd+u*.02+f*.010),.090,.03],[*(hd-u*.03+f*.045),.060,*(hd-u*.065+f*.055),.045,.05],[*V(0,.0,1.45),.056,*(hd-u*.05),.052,.04]]
    for sd in (1,-1): skull.append([*(hd+V(sd*.082,-.0,-.018)),.013,*(hd+V(sd*.087,-.012,.012)),.015,.008])
    skin+=skull; hair=[]; am=.0035; hh=lambda a,ra,b,rb,k=.03: hair.append([*a,ra,*b,rb,k])
    cap=lambda r: hh(hd+u*.026-f*.018,r,hd+u*.030+f*.012,r-.002)
    if head=='short': cap(.0965); am=.0022
    if head=='bun': cap(.0955); hh(hd-f*.085+u*.085,.046,hd-f*.095+u*.10,.043,.012); am=.0028
    if head=='afro': hh(hd+u*.045-f*.02,.135,hd+u*.06,.130); am=.007
    if head=='long': cap(.099); hh(hd-f*.055-u*.02,.086,hd-f*.085-u*.30,.080,.05); hh(hd-f*.03+V(.06,0,-.06),.045,hd-f*.05+V(.09,0,-.28),.040,.05); hh(hd-f*.03+V(-.06,0,-.06),.045,hd-f*.05+V(-.09,0,-.27),.040,.05); am=.0050
    if head=='pony': cap(.0955); hh(hd-f*.10+u*.055,.028,hd-f*.155-u*.02,.036,.02); hh(hd-f*.155-u*.02,.036,hd-f*.135-u*.20,.020,.03); am=.0038
    if head=='cap': cap(.0985); hh(hd+u*.030+f*.085,.030,hd+u*.018+f*.155,.022,.02); hh(hd+u*.125,.008,hd+u*.128,.008,.004); am=0.
    if head=='beanie': hh(hd+u*.035-f*.015,.1035,hd+u*.055,.098); hh(hd+u*.012-f*.02,.104,hd+u*.013+f*.01,.104,.004); am=.0008
    if head=='hood': hh(hd+u*.018-f*.025,.125,hd+u*.025+f*.03,.118,.05); hh(hd-u*.05-f*.03,.115,V(0,-.03,1.47),.105,.06); am=-.006
    M=lambda v: (v*scale)@np.array([[np.cos(turn),np.sin(turn),0],[-np.sin(turn),np.cos(turn),0],[0,0,1]]); sd=float(g.uniform(0,9)); R=[]
    v,fc=mesh(body,.011,-.010,seed=sd); R.append(('cloth',M(v),fc)); v,fc=mesh(skin,.008); R.append(('skin',M(v),fc)); v,fc=mesh(hair,.0055 if head!='afro' else .007,am,tuple(hd),sd); R.append(('hood' if head=='hood' else 'hat' if head in('cap','beanie') else 'hair',M(v),fc))
    for _,c in out: v,fc=mesh(c,.0032); R.append(('skin',M(v),fc))
    return R
