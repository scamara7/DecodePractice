"""three long sleeves made on the plain jersey: Headlights, Every Noon, Last Light. Everything is drawn in centimeters on the picture's own light"""
import sys
import cv2,numpy as np,math
from scipy.spatial import cKDTree
from scipy.interpolate import splprep,splev
from blank import *
from dye import lin,enc,hexlin,W as LW,base_of
CM=23.5                                                             # photo pixels per centimeter: 67 cm from shoulder to hem, 66 cm of sleeve
def rd(f): return cv2.imread(D+f,cv2.IMREAD_UNCHANGED).astype(np.float32)
def light(a,s=7):
    """how much light falls on the cloth here, 1 = the even part of it"""
    g=np.maximum((low(a,s)/255.),1e-3); y=(lin(g)*LW).sum(-1); return y/base_of(a.astype(np.uint8))
def curve(q,n=1400,s=0.,card=True):
    q=P(q) if card else np.asarray(q,np.float32); t,_=splprep(q.T,s=s,k=min(3,len(q)-1)); return np.stack(splev(np.linspace(0,1,n),t),1).astype(np.float32)
def band(c,half):
    """for every pixel within `half` of the curve: where along it, and how far beside it"""
    x0,y0=np.floor(c.min(0)-half-3).astype(int); x1,y1=np.ceil(c.max(0)+half+3).astype(int); x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,W-1),min(y1,H-1)
    near=np.zeros((y1-y0+1,x1-x0+1),np.uint8); cv2.polylines(near,[np.round(c-np.float32([x0,y0])).astype(np.int32)],False,1,int(2*half+7)); jy,jx=np.nonzero(near); p=np.stack([jx+x0,jy+y0],1).astype(np.float32); d,i=cKDTree(c).query(p,distance_upper_bound=half+2,workers=4); ok=np.isfinite(d); i=np.where(ok,i,0)
    t=np.gradient(c,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9; v=p-c[i]; side=t[i,0]*v[:,1]-t[i,1]*v[:,0]; l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]
    off=np.full((H,W),1e6,np.float32); al=np.zeros((H,W),np.float32); off[jy+y0,jx+x0]=np.where(ok,side,1e6); al[jy+y0,jx+x0]=np.where(ok,l[i],0); return off,al
def put(a,col,m):
    """linear color col (H,W,3) over the cloth, m 0..1"""
    f=lin(a[...,:3]/255.); o=a.copy(); o[...,:3]=enc(f*(1-m[...,None])+col*m[...,None])*255; return o
def shade(a,m):
    f=lin(a[...,:3]/255.); o=a.copy(); o[...,:3]=enc(f*(1-m[...,None]))*255; return o
SIL=hexlin('#d8dadc'); GLD=hexlin('#c9993f')
def settle(c,mir):
    """where the outline of the sleeve dips into a fold, the strip dips with it"""
    a=rd('blank/tf.png')[...,3]>128; a=a[:,::-1] if mir else a; left=np.argmax(a,1).astype(np.float32); y0,y1=int(Y(250)),int(Y(800)); e=left[y0:y1]; k=e-np.convolve(np.pad(e,90,mode='edge'),np.hanning(181)/np.hanning(181).sum(),'valid')
    k=cv2.GaussianBlur(k[None],(0,0),5)[0]; f=lambda e0,e1,v:np.clip((v-e0)/(e1-e0),0,1); g=np.interp(c[:,1],np.arange(y0,y1),k)*.75*f(Y(300),Y(380),c[:,1])*f(Y(803),Y(770),c[:,1]); o=c.copy(); o[:,0]+=-g if mir else g; return o
def tape(a,c,w,lum=.42,col=SIL,edge=1.):
    """a flat strip bonded to the cloth: it takes the folds, but it is much lighter than black jersey"""
    off,al=band(c,w/2+6); m=np.clip(w/2+.5-np.abs(off),0,1); L=np.clip(light(a,6),.2,3.4)**.62; grain=np.random.default_rng(4).normal(0,.05,(H,W)).astype(np.float32); grain=cv2.GaussianBlur(grain,(0,0),.8)*1.6
    drop=np.clip(1-np.abs(off-(w/2+2.2))/3.,0,1)*.55*edge; a=shade(a,drop*(1-m)); k=(lum*L*(1+grain))[...,None]*(col/col.max()); lip=np.clip(1-np.abs(off+(w/2-1.2))/1.4,0,1)[...,None]*.10; return put(a,np.clip(k+lip,0,.98),m)
def eyelet(a,cx,cy,noon=None):
    """the silver eyelet, taken from the photo of the sweater's back"""
    b=load('ph/seq-4.2.png'); ex,ey=int(round(X(402.5))),int(round(Y(182))); r=27; yy,xx=np.mgrid[-r:r+1,-r:r+1]; m=np.clip((24.5-np.hypot(xx,yy))/2.,0,1)[...,None].astype(np.float32); o=a.copy(); x,y=int(round(X(cx))),int(round(Y(cy)))
    o[y-r:y+r+1,x-r:x+r+1,:3]=o[y-r:y+r+1,x-r:x+r+1,:3]*(1-m)+b[ey-r:ey+r+1,ex-r:ex+r+1,:3]*m; return o
# ——— Headlights
ARM=[(297,150),(280,159),(250,174),(215,190),(182,205),(155,226),(137,256),(126,292),(118,332),(109,380),(100,430),(92,476),(84,520),(77,566),(70,610),(65,656),(62,700),(62,744),(64,776),(64,803)]
def headlights(back=False):
    a=rd('blank/tb.png' if back else 'blank/tf.png'); q=ARM if not back else [(311,147),(294,153),(270,165)]+ARM[3:]
    for mir in (0,1): c=curve([(800-x if mir else x,y) for x,y in q],s=0); a=tape(a,settle(c,mir),.48*CM)
    if back: a=tape(a,curve([(400,196),(400,300),(400,500),(400,700),(400,826)]),.48*CM); a=eyelet(a,400,184)
    return a
# ——— Every Noon
def sun(d):
    """declination in degrees and the equation of time in minutes at noon of day d (0 = 1 January)"""
    M=math.radians(357.529+.98560028*(d-.5)); q=280.459+.98564736*(d-.5); l=math.radians(q+1.915*math.sin(M)+.020*math.sin(2*M)); e=math.radians(23.439); ra=math.degrees(math.atan2(math.cos(e)*math.sin(l),math.cos(l))); E=(q-ra+180)%360-180; return math.degrees(math.asin(math.sin(e)*math.sin(l))),4*E
def analemma(tall=33.,wide=1.85):
    S=np.array([sun(d) for d in range(365)]); k=tall/(S[:,0].max()-S[:,0].min()); return np.stack([S[:,1]/4*k*wide,(S[:,0].max()-S[:,0])*k],1),int(S[:,0].argmax())
def bead(a,x,y,r,lum=.62,col=SIL,stud=False):
    """one raised dot of silver ink, or the polished stud"""
    n=int(r+5); yy,xx=np.mgrid[-n:n+1,-n:n+1].astype(np.float32); ix,iy=int(math.floor(x)),int(math.floor(y)); xx-=x-ix; yy-=y-iy; R=np.hypot(xx,yy); m=np.clip(r+.5-R,0,1); s=np.s_[iy-n:iy+n+1,ix-n:ix+n+1]
    u=xx/r; v=yy/r; z=np.sqrt(np.clip(1-(u*u+v*v)*(.96 if stud else .7),0.04,1)); l=np.array([-.45,-.62,.64]); d=np.clip(-(u*-l[0]+v*-l[1])+z*l[2],0,1)
    if stud:                                                            # a small dome that mirrors a studio: dark, with one big window and one strip
        t=np.clip(1-np.hypot((u+.36)/.42,(v+.40)/.30),0,1); w2=np.clip(1-np.abs(np.hypot(u,v)-.86)/.09,0,1)*(v>.1); k=.05+.85*np.clip(t*3,0,1)+.35*w2+.16*np.clip(-v,0,1)
    else: k=lum*(.35+.75*d)+.25*np.clip(d,0,1)**14
    sh=np.clip(1-np.hypot(xx-1.6,yy-2.2)/(r+3.),0,1)**.7*.75; f=lin(a[s][...,:3]/255.); f=f*(1-(sh*(1-m))[...,None]); f=f*(1-m[...,None])+(np.clip(k,0,1)[...,None]*(col/col.max()))*m[...,None]; a[s][...,:3]=enc(f)*255
def noon(back=True):
    a=rd('blank/tb.png' if back else 'blank/tf.png').copy(); L=np.clip(light(a,9),.4,2.4)**.4
    if not back: bead(a,X(462),Y(318),.22*CM); return a
    q,top=analemma(); a=eyelet(a,400,184); x0,y0=X(400),Y(222); r=.098*CM
    for i,(x,y) in enumerate(q):
        if i==top: continue
        px,py=x0+x*CM,y0+y*CM; bead(a,px,py,r,.60*float(L[int(py),int(px)]))
    px,py=x0+q[top][0]*CM,y0+q[top][1]*CM; bead(a,px,py-2,.27*CM,stud=True); return a
# ——— Last Light
def mixh(p,q,t): return p*(1-t)+q*t
def horizon(back,sky,line=366):
    """cloth dyed twice: the color burns just above one gold thread and is gone before the collar"""
    a=rd('blank/tb.png' if back else 'blank/tf.png'); yy,xx=np.mgrid[0:H,0:W].astype(np.float32); cx=(xx+44.96)*.452; cy=(yy-28)*.452
    # the sleeves hang a little away from the body, so the line tips up towards the outside
    hole=lambda y:np.interp(y,[200,270,340,400,455,520],[158,173,187,198,201,190]); l=cx<hole(cy); r=cx>800-hole(cy); bow=((cx-400)/200)**2*2.2
    h=np.where(l,line+2.2+(cx-hole(np.float32(line)))*.155,np.where(r,line+2.2-(cx-(800-hole(np.float32(line))))*.155,line+bow)); rng=np.random.default_rng(8)
    blot=cv2.resize(cv2.GaussianBlur(rng.standard_normal((H//10,W//10)).astype(np.float32),(0,0),5),(W,H),interpolation=cv2.INTER_CUBIC); blot/=blot.std(); wick=cv2.GaussianBlur(rng.standard_normal((H,W)).astype(np.float32),(0,0),sigmaX=2.2,sigmaY=26); wick/=wick.std()
    t=(h-cy)/7.5                                                        # centimeters above the thread
    u=t+blot*.35+wick*.16*np.clip(t,0,2)/2; s=hexlin(sky); hot=mixh(s,hexlin('#f0a040'),.42)*.95; deep=s*np.float32([.55,.35,.62]); g=lambda e0,e1:np.clip((u-e0)/(e1-e0),0,1)
    sm=lambda v:v*v*(3-2*v); c=mixh(hot[None,None],s[None,None],sm(g(.0,2.2))[...,None]); c=mixh(c,(deep*.62)[None,None],sm(g(1.2,7.2))[...,None]); al=1-sm(g(3.2,14.)); al=np.where(t>0,al,0); al*=np.clip((t*7.5)/1.2+.5,0,1); inside=np.zeros((H,W),np.float32)
    if not back: inside=poly([(309,124),(318,150),(336,178),(362,194),(400,199),(438,194),(464,178),(482,150),(491,124),(470,140),(400,150),(330,140)],2.)
    f=lin(a[...,:3]/255.); Y0=(f*LW).sum(-1); b=base_of(a.astype(np.uint8)); q=Y0/(b*2.6); body=q/(1+q**3)**(1/3.)*2.6; sheen=np.maximum(Y0-body*b,0); dyed=(np.clip(body,0,2.6)**.95)[...,None]*c*.44+sheen[...,None]*.8; al=al*(1-inside*.85)
    o=a.copy(); o[...,:3]=enc(f*(1-al[...,None])+dyed*al[...,None])*255
    # the thread
    d=np.abs(h-cy)/.452; m=np.clip(2.3-d,0,1)*(a[...,3]>40); tw=.5+.5*np.sin((xx*1.0+(yy-(h/.452+28))*1.6)*2*np.pi/7.); L=np.clip(light(a,5),.3,3)**.5; k=(.42+.5*tw)*L; o=shade(o,np.clip(1-np.abs((cy-h)/.452-3.2)/2.4,0,1)*.6*(1-m)); o=put(o,np.clip(k,0,1)[...,None]*(GLD/GLD.max()),m)
    return eyelet(o,400,184) if back else o
SKIES=['#5a5d9a','#b8742e','#c0341d','#a8842a','#8e9296']
if __name__=='__main__':
    import concurrent.futures as cf
    sv=lambda n,a:cv2.imwrite(D+f'done/{n}.png',np.clip(a+.5,0,255).astype(np.uint8))
    J={'ls06-f':lambda:headlights(),'ls06-b':lambda:headlights(True),'ls12-f':lambda:noon(False),'ls12-b':lambda:noon(True),**{f'ls18-{i}-{s}':(lambda i=i,s=s:horizon(s=='b',SKIES[i])) for i in range(5) for s in 'fb'}}
    pick=sys.argv[1:] or list(J)
    for n in pick: sv(n,J[n]()); print(n,flush=True)
