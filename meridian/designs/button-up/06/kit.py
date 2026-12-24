"""The embroidery room: vector shapes in cm round a patch centre, turned first and stitched after, so the light never turns with them."""
import numpy as np, cv2
from atelier.core import *
from atelier import thread as T, lettering as LT
C=lambda x,y,r: f'M{x-r} {y}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z'
EL=lambda x,y,a,b: f'M{x-a} {y}a{a} {b} 0 1 0 {2*a} 0a{a} {b} 0 1 0 {-2*a} 0Z'
R=lambda x,y,w,h,r: f'M{x+r} {y}h{w-2*r}a{r} {r} 0 0 1 {r} {r}v{h-2*r}a{r} {r} 0 0 1 {-r} {r}h{-(w-2*r)}a{r} {r} 0 0 1 {-r} {-r}v{-(h-2*r)}a{r} {r} 0 0 1 {r} {-r}Z'
def PL(pts,close=True): return 'M'+' L'.join(f'{a:.3f} {b:.3f}' for a,b in pts)+('Z' if close else '')
def pol(r,deg,x=0,y=0): a=np.radians(deg-90); return x+r*np.cos(a),y+r*np.sin(a)
class Q:
    """one patch: w x h cm, drawn round 0,0, turned by rot degrees"""
    def __init__(s,pp,w,h,rot=0,k=1.):
        a=np.radians(rot); s.W=abs(w*np.cos(a))+abs(h*np.sin(a))+3.0; s.H=abs(h*np.cos(a))+abs(w*np.sin(a))+3.0; s.pp=pp; s.rot=rot; s.k=k; s.n=(int(round(s.W*pp)),int(round(s.H*pp))); s.L=[]
    def m(s,d,stroke=None,cap='round',join='round',rule='evenodd'):
        d=d if isinstance(d,str) else d.d
        st=f'fill="#000" fill-rule="{rule}"' if stroke is None else f'fill="none" stroke="#000" stroke-width="{stroke}" stroke-linecap="{cap}" stroke-linejoin="{join}"'
        w,h=s.n; return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-w/s.pp/2} {-h/s.pp/2} {w/s.pp} {h/s.pp}"><g transform="rotate({s.rot}) scale({s.k})"><path d="{d}" {st}/></g></svg>',w,h)[...,3]
    def _d(s,d,k): 
        z={q:k.pop(q) for q in ('stroke','cap','join','rule') if q in k}; clip=k.pop('clip',None); m=d if isinstance(d,np.ndarray) else s.m(d,**z); return m if clip is None else np.minimum(m,clip if isinstance(clip,np.ndarray) else s.m(clip))
    def flow(s,k):
        if isinstance(k.get('flow'),(int,float)): k['flow']=float(k['flow']+s.rot)
        return k
    # every layer is stitched once in a coded thread (dark, middle, light in the three channels); role() dyes it afterwards
    def sat(s,d,col,**k): m=s._d(d,k); s.L.append((col,T.satin(m,CODE,s.pp,**s.flow({**dict(thread_mm=.36,raise_mm=.8),**k})))); return s
    def tat(s,d,col,**k): m=s._d(d,k); s.L.append((col,T.tatami(m,CODE,s.pp,**s.flow({**dict(thread_mm=.36,flow=20.),**k})))); return s
    def ch(s,d,col,**k): m=s._d(d,k); s.L.append((col,T.tatami(m,CODE,s.pp,flow=s.rot+35.,thread_mm=.5,raise_mm=.2))); s.L.append((col,chain(m,CODE,s.pp,**k))); return s
    def done(s,shape,base,border,bmm=3.6,kind='twill',lift=1.5,**kw):
        M=s.m(shape,**kw); b=T.twill(M,CODE,s.pp,shadow=0.); e=T.merrow_border(M,CODE,s.pp,width_mm=bmm,shadow=.8,sheen=.75); L=[(base,b)]+s.L+[(border,e)]
        al=np.zeros_like(M)
        for _,q in L: al=np.maximum(al,q[...,3])
        sh=blank(*s.n); sh[...,3]=T._contact((al>.6).astype(np.float32),s.pp,lift,.8); return [(None,sh)]+L
CODE='#009bff'; C1=float(hex2rgb(CODE)[1]**2.2)
def dye(im,hx):
    """turn a coded layer into thread of any colour"""
    if hx is None: return im
    v=np.clip(im[...,:3],0,1)**2.2; c=hex2rgb(hx)**2.2; o=np.empty_like(im); o[...,3]=im[...,3]
    for i in range(3): x=float(c[i]); o[...,i]=np.clip(v[...,0]*(x-C1)*(x-1)/C1+v[...,1]*x*(x-1)/(C1*(C1-1))+v[...,2]*x*(x-C1)/(1-C1),0,1)**(1/2.2)
    return o
def hexof(role,c):
    if role is None or (isinstance(role,str) and role[0]=='#'): return role
    if isinstance(role,tuple): return rgb2hex(mix(hex2rgb(hexof(role[0],c)),hex2rgb(hexof(role[1],c)),role[2]))
    return c[role]
def compose(L,c):
    h,w=L[0][1].shape[:2] if len(L[0])==2 else L[0][3]; out=blank(w,h)
    for l in L:
        im=l[1]; x,y=(l[2] if len(l)>2 else (0,0)); over(out,dye(im.astype(np.float32)/65535 if im.dtype==np.uint16 else im,hexof(l[0],c)),x,y)
    return out
def pack(L):
    o=[]
    for r,im in L:
        a=im[...,3]; ys=np.where(a.max(1)>.002)[0]; xs=np.where(a.max(0)>.002)[0]
        if not len(ys): continue
        y0,y1,x0,x1=ys[0],ys[-1]+1,xs[0],xs[-1]+1; o.append((r,(np.clip(im[y0:y1,x0:x1],0,1)*65535).astype(np.uint16),(int(x0),int(y0)),im.shape[:2]))
    return o
def chain(mask,color,pp,row=2.1,stitch=2.9,yarn=.80,rows=(0,99),seed=3,shadow=1.,fuzz=.25,sheen='rayon'):
    """hand-guided chain stitch: rows of linked loops following the outline inwards until the shape is full. rows = which rows to sew"""
    ys,xs=np.where(mask>.02)
    if not len(xs): return blank(mask.shape[1],mask.shape[0])
    pad=int(.4*pp)+3; y0,y1,x0,x1=max(ys.min()-pad,0),min(ys.max()+pad,mask.shape[0]),max(xs.min()-pad,0),min(xs.max()+pad,mask.shape[1]); m=mask[y0:y1,x0:x1]; h,w=m.shape
    st=T._Stage(w,h,pp); mm=st.mm; tb=T._Tubes(); g=rng(seed); c=T._lin(color); K=9; t=np.linspace(0,1,K); top=float(cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5).max()/pp*10); i=0
    i=rows[0]
    while row*(.5+i)<top+row*.30 and i<min(60,rows[1]):
        for q,(pa,cl) in enumerate(T.contour_paths(m,pp,min(row*(.5+i),top-.12),.5)):
            Ln=T._length(pa)*10
            if Ln<stitch*1.6: continue
            n=max(3,round(Ln/stitch)); s0=np.arange(n)*Ln/n; kk=np.linspace(-.22,1.08,K); P,Tn=T._frame(pa,(s0[:,None]+kk*Ln/n)/10,.05,cl); N=np.stack([-Tn[...,1],Tn[...,0]],-1)
            wd=np.sin(np.pi*np.clip(t,0,1)**.62)**.8; jit=1+g.normal(size=(n,1))*.06; z=(.25+.95*np.clip(1-t*1.0,0,1)**.8*np.sin(np.pi*np.clip(t*1.6+.12,0,1))+.35*t)*yarn; z=np.broadcast_to(z,(n,K))+g.normal(size=(n,1))*.03
            for sd in (-1,1):
                xy=P*10+N*(sd*wd*row*.30*jit)[...,None]; pts=np.concatenate([xy*mm,(z[...,None]+(.10 if sd>0 else 0))*mm],-1); tb.add(pts,yarn*.5*mm,c,gain=1+g.normal(size=n)*.05,seed=seed+i*7+q)
        i+=1
    B=np.clip((st.up(m)-.5)*2,0,1); st.base(0*B,c); st.draw(tb,sheen,ply=2,pitch=2.0,plyd=.22); o=st.finish(ao=((.2,.5),(.7,.45),(2.,.3)),cast=.5,reach=2.6,ground=.55*shadow); out=blank(mask.shape[1],mask.shape[0]); out[y0:y1,x0:x1]=o; return out
def text(s,fam,wt=400,w=None,h=None,x=0,y=0,tr=.02,opt=.7,**k):
    o=LT.outline(s,fam,wt,3,tracking=tr,optical=opt,**k); o=o.fit(w=w) if w else o.fit(h=h); return o.at(x,y)
def arc(s,fam,wt,size,r,under=False,tr=.06,x=0,y=0,opt=.6,span=None):
    o=LT.outline(s,fam,wt,size,tracking=tr,optical=opt); o=LT.arc(o,r,180,under=True) if under else LT.arc(o,r); return LT.map_points(o,lambda a,b:(a+x,b+y))
