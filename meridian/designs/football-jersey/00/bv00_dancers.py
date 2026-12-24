"""Little people seen from a blimp. Every dancer is a posed 3D body (inverse kinematics on real proportions, metres), ray-marched from straight above; their stadium shadows are projected from the same body."""
import numpy as np, cv2, os, hashlib
from numba import njit
PXM=136; SPAN=2.5; N=int(PXM*SPAN)               # sprite pixels per metre, sprite width in metres
SKIN,HAIR,TOP,LEG,SHOE,SKIRT,HAT,TRIM=range(8)
# pose: pelvis, chest offset from pelvis, head offset from chest, handR, handL, footR, footL (x right, y forward, z up)
P=lambda *a: np.array(a,np.float32)
POSES=dict(
 star  =P((0,0,.93),(0,0,.42),(0,.03,.33),(.76,.05,1.50),(-.76,.05,1.50),(.36,0,.05),(-.36,0,.05)),
 vee   =P((0,0,.95),(0,-.04,.42),(0,-.05,.32),(.56,.22,1.92),(-.56,.22,1.92),(.24,.05,.05),(-.24,-.05,.05)),
 lunge =P((.12,.10,.72),(.10,.12,.40),(.02,.08,.31),(.45,.88,1.45),(-.55,-.52,1.35),(.62,.42,.05),(-.52,-.50,.05)),
 kick  =P((0,-.05,.95),(-.03,-.16,.40),(0,-.03,.32),(.70,-.10,1.42),(-.72,.02,1.55),(.16,.88,1.18),(-.06,-.05,.05)),
 bend  =P((0,.12,.86),(0,-.30,.30),(0,-.26,.10),(.58,-.52,1.25),(-.58,-.52,1.25),(.30,.18,.05),(-.30,.18,.05)),
 crouch=P((0,-.10,.48),(.04,.20,.34),(0,.16,.22),(.26,.66,.08),(-.74,-.20,1.12),(.38,.22,.05),(-.56,-.24,.05)),
 leap  =P((0,0,1.25),(0,.10,.40),(0,.06,.31),(.72,.30,1.98),(-.72,-.30,1.80),(.24,.92,1.20),(-.20,-.90,1.15)),
 disco =P((-.06,0,.92),(-.06,.02,.42),(-.02,.03,.32),(.66,.52,1.98),(-.36,-.10,1.00),(.34,.06,.05),(-.30,0,.05)),
 swing =P((.05,0,.88),(.14,.02,.39),(.05,.02,.31),(.82,.12,1.22),(-.40,.60,1.62),(.44,-.12,.05),(-.36,.20,.05)),
 spin  =P((0,0,.98),(0,0,.42),(0,0,.33),(.42,.42,1.52),(-.42,-.42,1.52),(.05,.02,.05),(-.12,-.26,.42)),
 spin2 =P((0,0,.98),(0,0,.42),(0,.02,.33),(.62,.10,1.66),(-.62,-.10,1.40),(.05,.02,.05),(-.12,-.26,.42)),
 run   =P((0,.05,.92),(.02,.20,.38),(0,.14,.29),(.22,.62,1.32),(-.40,-.28,1.12),(-.10,-.80,.42),(.10,.62,.18)),
 walk  =P((0,0,.94),(0,.05,.42),(0,.05,.32),(.30,.24,.95),(-.30,-.20,.95),(.10,-.34,.08),(-.10,.34,.05)))
def blend(a,b,t): return POSES[a]*(1-t)+POSES[b]*t
def ik(a,b,l1,l2,pole):
    d=b-a; L=np.linalg.norm(d)+1e-6; M=(l1+l2)*.995
    if L>M: b=a+d/L*M; d=b-a; L=M
    x=(L*L+l1*l1-l2*l2)/(2*L); h=np.sqrt(max(l1*l1-x*x,0)); u=d/L; p=pole-u*np.dot(pole,u); p/=np.linalg.norm(p)+1e-6
    return a+u*x+p*h,b
def body(pose,skirt=0,head=0):
    """-> round cones [ax ay az ra bx by bz rb mat blend]"""
    pel,ch,hd,hR,hL,fR,fL=[v.astype(np.float64) for v in pose]; ch=pel+ch; hd=ch+hd; up=(ch-pel)/np.linalg.norm(ch-pel)
    tw=(hR-hL); tw[2]*=.35; tw-=up*np.dot(tw,up); tw/=np.linalg.norm(tw)+1e-6; ax=np.array([1,0,0])*.6+tw*.6; ax/=np.linalg.norm(ax)
    sR,sL=ch+ax*.185+up*.05,ch-ax*.185+up*.05; pR,pL=pel+np.array([.10,0,-.05]),pel-np.array([.10,0,.05])
    eR,hR=ik(sR,hR,.29,.29,np.array([.5,-.8,-.5])); eL,hL=ik(sL,hL,.29,.29,np.array([-.5,-.8,-.5])); kR,fR=ik(pR,fR,.45,.45,np.array([.35,1,.1])); kL,fL=ik(pL,fL,.45,.45,np.array([-.35,1,.1]))
    c=[]; fat={TOP:1.24,LEG:1.22,TRIM:1.24,SHOE:1.2,SKIN:1.1,HAIR:1.05,HAT:1.1}; A=lambda a,ra,b,rb,m,k=.03: c.append([*a,ra*fat[m],*b,rb*fat[m],m,k])
    A(pel,.135,ch,.150,TOP,.05); A(sR,.085,sL,.085,TOP,.06); A(ch+up*.1,.055,hd,.05,SKIN,.02)
    for s,e,h in ((sR,eR,hR),(sL,eL,hL)):
        A(s,.082,e,.068,TOP,.04); w=e+(h-e)*.72; A(e,.066,w,.062,TOP,.03); A(w,.066,w+(h-e)*.05,.064,TRIM,.0); A(w,.036,h,.040,SKIN,.0); A(h,.043,h+(h-e)/.29*.05,.032,SKIN,.02)
    for p,k,f in ((pR,kR,fR),(pL,kL,fL)):
        A(p,.115,k,.092,LEG,.05); A(k,.092,f+(k-f)*.10,.098,LEG,.03); d=np.array([np.sign(f[0])*.25,1,0.]) if f[2]<.3 else (f-k)+np.array([0,.5,-.2]); d/=np.linalg.norm(d); A(f+[0,0,.0],.055,f+d*.17,.046,SHOE,.0)
    f=np.array([0,1,0.])
    A(hd,.108,hd+up*.03+f*.01,.104,SKIN,.02)
    if head==0: A(hd+up*.035-f*.02,.120,hd+up*.05-f*.03,.112,HAIR,.0)
    if head==1: A(hd+up*.03-f*.02,.119,hd+up*.05,.108,HAIR,.0); A(hd-f*.13+up*.09,.058,hd-f*.14+up*.09,.05,HAIR,.0)          # bun
    if head==2: A(hd+up*.05-f*.01,.165,hd+up*.07-f*.02,.16,HAIR,.02)                                                       # afro
    if head==3: A(hd+up*.03-f*.02,.119,hd+up*.05,.108,HAIR,.0); A(hd-f*.12+up*.05,.045,hd-f*.36+np.array([.12,0,-.14]),.022,HAIR,.03)   # ponytail in flight
    if head==4: A(hd+up*.05,.124,hd+up*.07,.112,HAT,.0); A(hd+up*.02+f*.10,.070,hd+up*.01+f*.19,.058,HAT,.0)                  # cap
    if head==5: A(hd+up*.07,.112,hd+up*.10,.100,HAT,.0)                                                                       # bucket hat (brim below)
    return np.array(c,np.float64),pel,hd,up
@njit(cache=True,fastmath=True)
def _sd(px,py,pz,c,n):
    best=1e9; mat=0; d=1e9; bt=0.
    for i in range(n):
        q=c[i]; bx,by,bz=q[4]-q[0],q[5]-q[1],q[6]-q[2]; ax,ay,az=px-q[0],py-q[1],pz-q[2]; l=bx*bx+by*by+bz*bz+1e-9; t=(ax*bx+ay*by+az*bz)/l; t=min(max(t,0.),1.)
        e=np.sqrt((ax-bx*t)**2+(ay-by*t)**2+(az-bz*t)**2)-(q[3]*(1-t)+q[7]*t); k=q[9]
        if e<best: best=e; mat=int(q[8]); bt=t
        if k>0 and d<1e8: h=min(max(.5+.5*(d-e)/k,0.),1.); d=d*(1-h)+e*h-k*h*(1-h)
        elif e<d: d=e
    return d,mat,bt
@njit(cache=True,fastmath=True)
def _cloth(x,y,z,s): return .0042*(np.sin(15*x+9*z+s+2.6*np.sin(11*y+s))+np.sin(13*y-17*z+2*s+2.4*np.sin(12*x+s)))
@njit(cache=True,fastmath=True)
def _render(c,N,span,skirt,pel,hd,brim,seed):
    o=np.zeros((N,N,6),np.float32); n=len(c); px=span/N; R0=.13; R1=skirt
    for j in range(N):
        for i in range(N):
            x=(i+.5)*px-span/2; y=span/2-(j+.5)*px; z=2.45; hit=False; m=0; bt=0.
            for s in range(60):
                d,m,bt=_sd(x,y,z,c,n)
                if d<.0015: hit=True; break
                z-=d*.92
                if z<0: break
            nx=ny=0.; a=0.; h=0.
            if hit:
                e=.004; f=[0.,0.,0.]
                for k in range(3):
                    dx,dy,dz=(e if k==0 else 0.),(e if k==1 else 0.),(e if k==2 else 0.); u=_sd(x+dx,y+dy,z+dz,c,n)[0]; v=_sd(x-dx,y-dy,z-dz,c,n)[0]
                    if m==2 or m==3: u+=_cloth(x+dx,y+dy,z+dz,seed); v+=_cloth(x-dx,y-dy,z-dz,seed)
                    f[k]=u-v
                l=np.sqrt(f[0]**2+f[1]**2+f[2]**2)+1e-9; nx,ny=f[0]/l,f[1]/l; a=1.; h=z
            if skirt>0:
                ux,uy=x-pel[0],y-pel[1]; r=np.sqrt(ux*ux+uy*uy); th=np.arctan2(uy,ux); sw=th*13+r*9+seed; edge=R1*(1+.035*np.sin(sw)+.03*np.sin(3*th+seed))
                if R0*.6<r<edge:
                    q=(r-R0)/(R1-R0); zs=pel[2]+.02-.24*q*q+.030*q*np.sin(sw)
                    if zs>h:
                        h=zs; a=1.; m=5 if r<edge*.90 else 7; bt=q; dr=-.48*q/(R1-R0)+.030/(R1-R0)*np.sin(sw)+.03*q*np.cos(sw)*9; dt=.030*q*np.cos(sw)*13/r
                        gx,gy=dr*ux/r-dt*uy/r,dr*uy/r+dt*ux/r; l=np.sqrt(gx*gx+gy*gy+1); nx,ny=-gx/l,-gy/l
            if brim>0:
                ux,uy=x-hd[0],y-hd[1]; r=np.sqrt(ux*ux+uy*uy)
                if .095<r<brim:
                    zb=hd[2]+.10-.5*(r-.09)
                    if zb>h: h=zb; a=1.; m=6; l=np.sqrt(1.3); nx,ny=.5*ux/r/l,.5*uy/r/l
            o[j,i,0]=a; o[j,i,1]=nx; o[j,i,2]=ny; o[j,i,3]=h; o[j,i,4]=m; o[j,i,5]=bt
    return o
SEQ=['star','vee','disco','swing','lunge','crouch','leap','kick','bend']          # the eight-count (and one) that travels down the line
def roster():
    """every distinct sprite: (pose, skirt radius, head)"""
    R=[]; n=len(SEQ)
    for i in range(n*3): k=i//3; t=(i%3)/3; R.append((blend(SEQ[k],SEQ[(k+1)%n],t),0,(i*5+k)%6))
    for i in range(n*3): k=i//3; t=(i%3)/3; R.append((blend(SEQ[k],SEQ[(k+1)%n],t),0,(i*5+k+3)%6))
    for i in range(12): R.append((blend('spin','spin2',(i%4)/3),.425+.015*(i%3),(i*5)%4))
    R.append((POSES['run'],0,3)); R.append((POSES['walk'],0,4)); R.append((POSES['walk'],0,0)); return R
NB=len(SEQ)*3; SKIRTS=range(NB*2,NB*2+12); RUN,CREW,CREW2=NB*2+12,NB*2+13,NB*2+14
_B=None
def bodies():
    global _B
    if _B is None: _B=[(body(p,s,h),s,h) for p,s,h in roster()]
    return _B
def sprites():
    k=hashlib.md5(open(__file__).read().split('# --- end of sprite code')[0].encode()).hexdigest()[:10]; f=os.path.dirname(os.path.abspath(__file__))+'/cache/sprites.npz'
    if os.path.exists(f):
        z=np.load(f)
        if str(z['k'])==k: return z['s'].astype(np.float32)
    S=[]
    for i,((c,pel,hd,up),s,h) in enumerate(bodies()): S.append(_render(c,N,SPAN,float(s),pel,hd,.215 if h==5 else 0.,i*1.7).astype(np.float16))
    S=np.array(S); os.makedirs(os.path.dirname(f),exist_ok=True); np.savez_compressed(f,k=k,s=S); return S.astype(np.float32)
# --- end of sprite code
def shadows(inst,W,H,P,cm,az,elev):
    """inst rows: x y rot sprite (cm, radians). One floodlight from azimuth az (direction the shadow falls, screen radians), elevation in degrees."""
    m=np.zeros((H,W),np.uint8); ct=1/np.tan(np.radians(elev)); se=1/np.sin(np.radians(elev)); d=np.array([np.cos(az),np.sin(az)]); q=np.array([-d[1],d[0]]); T=np.linspace(0,2*np.pi,14,endpoint=False); C=np.cos(T)[:,None]*d*se+np.sin(T)[:,None]*q; B=bodies(); D=np.stack([np.cos(np.linspace(0,2*np.pi,30)),np.sin(np.linspace(0,2*np.pi,30))],1)
    def put(p): cv2.fillConvexPoly(m,cv2.convexHull(np.round(p*P*16).astype(np.int32)),255,cv2.LINE_AA,4)
    for x,y,r,s in inst:
        (c,pel,hd,up),sk,h=B[int(s)]; cr,sr=np.cos(r),np.sin(r)
        def g(px,py,pz): return np.array([x,y])+cm*(np.array([px*cr+py*sr,px*sr-py*cr])+d*pz*ct)
        for a in c: put(np.vstack([g(a[0],a[1],a[2])+C*a[3]*cm,g(a[4],a[5],a[6])+C*a[7]*cm]))
        if sk: put(g(pel[0],pel[1],pel[2]-.12)+D*sk*cm)
        if h==5: put(g(*hd)+D*.21*cm)
    return m
@njit(cache=True,fastmath=True)
def draw(out,inst,pal,S,P,cm,pxm,L,amb,sel):
    """inst x y rot sprite; pal [i,mat,rgb] linear; L rows: dx dy (towards the lamp, screen) dz r g b"""
    H,W=out.shape[:2]; n=S.shape[1]; h2=n/2
    for k in range(len(inst)):
        x,y,r,s=inst[k]; s=int(s); cr,sr=np.cos(r),np.sin(r); R=n/2/pxm*cm*1.2; j0,j1,i0,i1=max(int((y-R)*P),0),min(int((y+R)*P)+1,H),max(int((x-R)*P),0),min(int((x+R)*P)+1,W); sc=pxm/cm
        for j in range(j0,j1):
            for i in range(i0,i1):
                dx,dy=((i+.5)/P-x)*sc,((j+.5)/P-y)*sc; u=dx*cr+dy*sr+h2-.5; v=-dx*sr+dy*cr+h2-.5
                if u<1 or v<1 or u>n-3 or v>n-3: continue
                iu,iv=int(u),int(v); fu,fv=u-iu,v-iv; a=0.;nx=0.;ny=0.;h=0.
                for q in range(4):
                    w=(fu if q&1 else 1-fu)*(fv if q>>1 else 1-fv); t=S[s,iv+(q>>1),iu+(q&1)]; a+=w*t[0]; nx+=w*t[1]*t[0]; ny+=w*t[2]*t[0]; h+=w*t[3]*t[0]
                if a<.02: continue
                nx/=a; ny/=a; h/=a; t=S[s,iv+(fv>.5),iu+(fu>.5)]
                if t[0]<.5:
                    for q in range(4):
                        w=S[s,iv+(q>>1),iu+(q&1)]
                        if w[0]>.5: t=w
                m=int(t[4]); X=nx*cr+ny*sr; Y=nx*sr-ny*cr; Z=np.sqrt(max(1-X*X-Y*Y,0.)); ao=.45+.55*min(max(h/1.45,0.),1.); c0=amb*ao*(.55+.45*Z); e0=e1=e2=c0
                for l in range(len(L)):
                    b=L[l]; dd=X*b[0]+Y*b[1]+Z*b[2]
                    if dd<=0: continue
                    vis=1.; lu,lv=b[0]*cr+b[1]*sr,-b[0]*sr+b[1]*cr; lh=np.sqrt(b[0]**2+b[1]**2)+1e-6; st=pxm*.03
                    for q in range(1,16):
                        uu,vv=int(u+lu/lh*st*q+.5),int(v+lv/lh*st*q+.5)
                        if uu<0 or vv<0 or uu>=n or vv>=n: break
                        hh=h+.03*q*b[2]/lh; g=S[s,vv,uu]
                        if g[0]>.5 and g[3]>hh+.03: vis=.12; break
                    e0+=dd*vis*b[3]; e1+=dd*vis*b[4]; e2+=dd*vis*b[5]
                rim=1-Z; o=out[j,i]; p=pal[k,m]; g0,g1,g2=p[0]*e0,p[1]*e1,p[2]*e2
                if m==5: q=.86+.14*np.sin(t[5]*22); g0*=q; g1*=q; g2*=q
                o[0]=o[0]*(1-a)+g0*a; o[1]=o[1]*(1-a)+g1*a; o[2]=o[2]*(1-a)+g2*a; o[3]=o[3]*(1-a)+a
# --- fast ink layers
@njit(cache=True,fastmath=True)
def _lay(cv,m,r,g,b,k):
    H,W=m.shape
    for j in range(H):
        for i in range(W):
            a=m[j,i]*k
            if a<=.002: continue
            if a>1: a=1.
            o=cv[j,i]; A=a+o[3]*(1-a); t=a/A; o[0]+=(r-o[0])*t; o[1]+=(g-o[1])*t; o[2]+=(b-o[2])*t; o[3]=A
@njit(cache=True,fastmath=True)
def _figs(cv,f):
    H,W=f.shape[:2]; e=1/2.2
    for j in range(H):
        for i in range(W):
            q=f[j,i]; a=min(q[3],1.)
            if a<=.002: continue
            o=cv[j,i]; A=a+o[3]*(1-a); t=a/A
            for k in range(3): v=min(max(q[k]/q[3],0.),1.)**e; o[k]+=(v-o[k])*t
            o[3]=A
