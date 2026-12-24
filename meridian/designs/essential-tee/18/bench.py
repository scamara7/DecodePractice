"""the tailor's bench. Everything is drawn in cm on the panel, rendered once as (shade, alpha) passes, cached, and dyed per latitude"""
import sys, os, math, hashlib, inspect; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *; import importlib; K=importlib.import_module('atelier.ink'); T=importlib.import_module('atelier.thread')
import numpy as np, cv2, studio as st
G='essential-tee'; PC=58.; CX=39.6; N='#b4b4b4'; NV=180/255.
def mir(p): return [(2*CX-q[0],*q[1:]) for q in p]
def sp(p,step=.3): return K._resample(K.lines(p),step)[:,:2]
# ---- the coat, wearer's left front (canvas right); mirror for the other side
ROLL=[(47.4,8.0),(46.0,18.),(43.4,36.),(40.5,53.6)]
GORGE=[(46.1,16.2),(50.2,18.5),(54.0,21.2)]
PEAK=[(54.0,21.2),(56.6,18.7),(59.8,16.7)]
BELLY=[(59.8,16.7),(58.7,24.),(55.0,34.),(49.2,44.5),(43.4,51.6),(40.5,54.2)]
COLLAR=[(53.4,3.2),(54.6,10.),(54.6,17.),(54.0,21.2)]
FRONT=[(40.5,54.2),(40.9,60.),(42.9,67.),(47.4,74.),(54.,81.)]
ARM=[(60.4,5.2),(60.9,12.),(59.8,20.),(61.8,26.),(66.4,30.)]
LAPEL=np.concatenate([sp(ROLL)[27:],sp(BELLY)[::-1],sp(PEAK)[::-1],sp(GORGE)[::-1]])
# ---- the canvas on the other side, from shoulder to hem
CANV=np.concatenate([sp([(29.4,1.),(31.9,8.),(33.2,18.),(35.8,36.),(38.7,53.6)]),sp(mir(FRONT)),sp([(20.,81.),(23.8,72.),(25.2,62.),(24.2,51.),(20.8,41.),(16.6,34.),(14.4,30.6)]),sp([(16.,28.4),(18.6,24.),(19.4,19.),(18.3,12.),(18.8,4.)]),sp([(18.8,3.),(29.4,-.5)])])
CHEST=np.concatenate([sp([(24.4,5.),(30.,9.),(32.6,22.),(34.4,34.),(33.,41.)]),sp([(33.,41.),(27.,40.6),(21.6,35.),(18.6,29.6)]),sp([(19.6,26.),(21.2,19.),(20.2,11.),(21.4,5.8)])])
class Pass:
    def __init__(s,panel): c=st.spec(G)['canvas'][panel]; s.W,s.H=int(round(c['w']*PC)),int(round(c['h']*PC)); s.v=np.ones((s.H,s.W),np.float32); s.a=np.zeros((s.H,s.W),np.float32)
    def box(s,P,m=1.2): P=np.concatenate([np.asarray(p)[:,:2] for p in P]); x0,y0=np.maximum(((P.min(0)-m)*PC).astype(int),0); x1,y1=((P.max(0)+m)*PC).astype(int); return x0,y0,min(x1,s.W)-x0,min(y1,s.H)-y0
    def put(s,im,x,y,shade=None):
        h,w=im.shape[:2]; w=min(w,s.W-x); h=min(h,s.H-y); a=im[:h,:w,3]; v=(im[:h,:w,1]/NV if shade is None else shade[:h,:w]); sl=(slice(y,y+h),slice(x,x+w)); A=s.a[sl]; o=a+A*(1-a); s.v[sl]=np.where(o>1e-3,(v*a+s.v[sl]*A*(1-a))/np.maximum(o,1e-3),1.); s.a[sl]=o
    def stitch(s,paths,**k):
        x,y,w,h=s.box(paths); s.put(T.running_stitch([np.asarray(p)[:,:2]-np.array([x,y])/PC for p in paths],N,w,h,PC,**k),x,y)
    def chalk(s,S,wd,pressure=.72,dust=.55,seed=1):
        g={}
        for q in S: q=np.asarray(q,float); g.setdefault((int(q[:,0].mean()//18),int(q[:,1].mean()//18)),[]).append(q)
        for i,(_,Q) in enumerate(sorted(g.items())): x,y,w,h=s.box(Q,1.6); s.put(K.chalk([q-np.array([x/PC,y/PC]+[0]*(q.shape[1]-2)) for q in Q],w/PC,h/PC,PC,wd,'#ffffff',pressure,dust,seed=seed+i),x,y,np.ones((h+3,w+3),np.float32))
    def cloth(s,poly,shadow=1.,lift=0,**k):
        x,y,w,h=s.box([poly],1.); m=np.zeros((h,w),np.uint8); cv2.fillPoly(m,[np.round((poly*PC-[x,y])*16).astype(np.int32)],255,cv2.LINE_AA,4); m=m.astype(np.float32)/255
        im=T.twill(m,N,PC,**k)
        if lift: sh=np.clip(cv2.warpAffine(blur(m,.45*PC),np.float32([[1,0,.30*PC],[0,1,.42*PC]]),(w,h))-m,0,1)*lift; b=blank(w,h); b[...,3]=sh; s.put(b,x,y,np.zeros((h,w),np.float32))
        s.put(im,x,y); return x,y,m
    def shade(s,x,y,f): h,w=f.shape; s.v[y:y+h,x:x+w]*=f
def off(p,d):
    p=np.asarray(p)[:,:2]; t=np.gradient(p,axis=0); n=np.stack([-t[:,1],t[:,0]],1)/np.maximum(np.hypot(*t.T),1e-6)[:,None]; return p+n*(np.asarray(d)[:,None] if np.ndim(d) else d)
def twice(p,g,o=.27,over=.9):
    """a tailor strikes a line, looks at it, and strikes it again"""
    out=[]
    for i in range(2):
        q=K._resample(K.lines(p),.5); n=len(q); t=np.linspace(0,1,n); q=np.column_stack([off(q,(g.normal(0,o)+np.interp(t,np.linspace(0,1,4),g.normal(0,o*.8,4)))),np.interp(t,[0,.12,.8,1],[1,.95,.85,.55])*(1 if i==0 else .72)]); d=(q[-1,:2]-q[-2,:2]); q[-1,:2]+=d*over*g.uniform(.2,1.6); out.append(q if i==0 else q[int(g.uniform(0,.2)*n):int(g.uniform(.7,1)*n)])
    return out
def arrow(p,l=1.6,g=None): q=sp(p); d=q[-1]-q[-4]; a=math.atan2(d[1],d[0]); e=q[-1]; return [K.lines(p)]+[K.lines([(*e,1.),(e[0]+l*math.cos(a+b),e[1]+l*math.sin(a+b),.7)]) for b in (2.62,-2.66)]
def words(t,h,x,y,rot=0,seed=1,style='clerk',**k):
    a=math.radians(rot); out=[]
    for q in K.handwriting(t,h,style,seed=seed,x=0,y=0,**k): q=np.array(q,float); X,Y=q[:,0].copy(),q[:,1].copy(); q[:,0]=X*math.cos(a)-Y*math.sin(a)+x; q[:,1]=X*math.sin(a)+Y*math.cos(a)+y; out.append(q)
    return out
def front_canvas():
    g=np.random.default_rng(18); cv=Pass('front'); lp=Pass('front'); pad=Pass('front'); tp=Pass('front')
    cv.cloth(CANV,yarn_mm=.62,kind='plain',color2='#a2a2a2',fray_mm=2.2,seed=3); x,y,m=cv.cloth(CHEST,yarn_mm=.5,kind='herringbone',color2='#8e8e8e',fray_mm=0,seed=5,lift=.35)
    L=np.array(mir(LAPEL)); x,y,m=lp.cloth(L,yarn_mm=.55,kind='plain',color2='#a8a8a8',seed=7,lift=.62)
    yy,xx=np.mgrid[0:m.shape[0],0:m.shape[1]].astype(np.float32); R=np.array(mir(sp(ROLL))); rx=np.interp((yy[:,0]+y)/PC,R[:,1],R[:,0]); d=rx[:,None]-(xx+x)/PC; lp.shade(x,y,np.clip(.72+.42*smoothstep(0,1.6,d)-.10*smoothstep(2.,9.,d),.4,1.2))     # the roll: the canvas turns over a soft edge
    # pad stitching: rows parallel to the roll line, each row slants the other way
    rows=[]; from_=np.array([[q[0],q[1]] for q in L]).astype(np.float32); c=from_[:,None]
    for i in range(1,24):
        o=.35+i*.72
        for j,yy_ in enumerate(np.arange(16,54,1.12)):
            xm=np.interp(yy_+(i%2)*.5,R[:,1],R[:,0])-o+g.normal(0,.05); ym=yy_+(i%2)*.5+g.normal(0,.06); s_=(1 if i%2 else -1)*.17
            if cv2.pointPolygonTest(c,(float(xm),float(ym)),True)>.95: rows.append(np.array([(xm-s_,ym-.33),(xm+s_*.1,ym),(xm+s_,ym+.33)]))
    pad.stitch(rows,stitch_mm=7.0,gap_mm=1,thread_mm=.62,strands=1,wander=.7,seed=4)
    # chest: the haircloth is held down in long zigzags
    Z=[]
    for k in range(7):
        a=np.array((22.+k*.9,8.+k*4.6)); 
        z=[a+np.array((t*1.15,(.62 if t%2 else -.62)+t*.18)) for t in range(12)]; z=[p for p in z if cv2.pointPolygonTest(CHEST.astype(np.float32)[:,None],(float(p[0]),float(p[1])),True)>.5 and cv2.pointPolygonTest(c,(float(p[0]),float(p[1])),True)<-.5]
        Z+=[np.array([p,(p+q)/2,q]) for p,q in zip(z[:-1],z[1:])]
    pad.stitch(Z,stitch_mm=14,gap_mm=.6,thread_mm=.62,strands=1,wander=.6,seed=9)
    # linen stay tape down the front edge and round the lapel
    for P,w in ((np.concatenate([np.array(mir(sp(PEAK))),np.array(mir(sp(BELLY)))]),.95),(np.array(mir(sp(FRONT))),.95)):
        q=off(P,.62); tp.cloth(np.concatenate([off(q,w/2),off(q,-w/2)[::-1]]),yarn_mm=.34,kind='twill',seed=11); 
        for e in (w/2-.12,-w/2+.12): tp.stitch([off(q,e)],stitch_mm=2.2,gap_mm=4.4,thread_mm=.5,strands=1,seed=5)
    return dict(canvas=cv,lapel=lp,pad=pad,tape=tp)
def front_chalk():
    g=np.random.default_rng(19); ch=Pass('front'); S=[]
    for p in (ROLL,GORGE,PEAK,BELLY,FRONT): S+=twice(p,g)
    S+=twice(COLLAR,g); S+=twice(ARM,g); S+=twice(mir(COLLAR),g); S+=twice(mir(GORGE),g,.1)
    ch.chalk(S,.33,.66,.20,1); M=[]
    pk=[(56.6,33.6),(64.6,31.6)]; M+=twice(pk,g,.05)+twice([(p[0]+.25,p[1]+2.3) for p in pk],g,.05)+twice([(64.6,31.4),(64.9,34.2)],g,.03)            # breast pocket welt
    for dy in (0,.85): M+=twice([(47.6,61.2+dy),(56,60.5+dy),(63.8,60.7+dy)],g,.05)                                                                          # jetted pocket
    for px in (47.4,64.0): M.append(K.lines([(px,59.8),(px+.05,63.2)]))
    M+=twice([(56.2,38.4),(55.2,48.),(56.0,60.)],g,.04)+twice([(56.4,38.2),(57.3,48.),(56.6,60.)],g,.04)                                                      # front dart
    M+=[K.lines([(41.5,54.6),(44.3,54.4)]),K.lines([(41.5,53.9),(41.6,55.3)]),K.lines([(44.3,53.7),(44.4,55.1)])]; M+=[K.lines([(55.4,20.9),(57.8,19.5)]),K.lines([(55.1,20.3),(55.7,21.5)]),K.lines([(57.5,18.9),(58.1,20.1)])]      # buttonholes: front, lapel
    for (a,b),d in (((60.9,12.4),(1.5,.25)),((60.8,13.5),(1.5,.25)),((18.2,11.4),(-1.5,.2)),((59.9,21.),(1.4,-.2))): M.append(K.lines([(a-.5*d[0],b-.5*d[1]),(a+d[0],b+d[1])]))    # pitch marks: two at the front, one at the back
    M+=twice([(14.8,8.4),(10.4,14.2),(5.8,21.6)],g,.05)                # grain line down each sleeve
    M+=twice([(23.6,60.9),(16.0,61.5)],g,.05)+twice([(23.6,61.8),(16.0,62.4)],g,.05); ch.chalk(M,.23,.74,.16,40)
    W=words('he will',2.3,47.4,68.0,-5,seed=5)+words('grow into it',2.3,49.0,72.3,-5,seed=9); W+=words('let out 1/4',1.55,46.2,57.3,-4,seed=3)+arrow([(58.8,55.4),(61.4,54.9),(64.2,55.3)],1.2); W+=words('more shoulder',1.72,62.3,10.9,49,seed=7)+[K.lines([(50.4,74.3,.8),(56,73.5,1.),(61.6,73.0,.6)])]
    ch.chalk(W,.23,.88,.16,70)
    return dict(chalk=ch)
def front_baste():
    g=np.random.default_rng(20); ba=Pass('front')
    B=[off(sp(BELLY),1.05)[4:],off(sp(PEAK),1.05),off(sp(FRONT),-1.1),off(sp(ROLL),-.55)[24:]]
    ba.stitch(B,stitch_mm=13,gap_mm=6.5,thread_mm=1.05,wander=1.5,seed=21)
    ba.stitch([off(sp(ARM),.9),off(sp(mir(ARM)),-.9)],stitch_mm=11,gap_mm=6,thread_mm=1.05,wander=1.6,seed=22)
    ba.stitch([off(np.array(mir(sp(FRONT))),2.3),sp([(31.2,20),(33.4,36),(36.,50),(35.6,60),(31.5,70),(27.,79)])],stitch_mm=17,gap_mm=8,thread_mm=1.05,wander=1.7,seed=23)
    D=[]                                                                             # diagonal basting holds canvas to cloth
    for r,(x0,y0,x1,y1,n) in enumerate(((24.4,43.5,27.6,70.,12),(29.6,45.,33.2,68.,11))):
        for i in range(n): t=i/(n-1); px=x0+(x1-x0)*t+1.4*math.sin(t*2.6); py=y0+(y1-y0)*t; D.append(np.array([(px-1.05,py+.75),(px,py),(px+1.05,py-.75)])+g.normal(0,.08,(1,2)))
    ba.stitch(D,stitch_mm=24,gap_mm=.8,thread_mm=1.05,wander=.8,seed=24)
    ba.stitch([sp([(70.2,27.0),(73.,23.9),(76.2,20.4)]),sp([(9.,27.0),(6.2,23.9),(3.,20.4)]),sp([(47.,59.9),(56,59.4),(64.4,59.6)])],stitch_mm=10,gap_mm=6,thread_mm=.95,wander=1.6,seed=25)
    return dict(baste=ba)
CB=[(39.5,8.6),(39.9,24.),(39.2,40.),(39.6,54.)]; SIDE=[(60.4,21.),(56.4,30.),(54.2,43.),(55.6,58.),(57.4,79.)]; AR=[(60.4,3.4),(61.,11.),(60.2,18.),(62.2,25.),(66.4,29.4)]
def back_chalk():
    g=np.random.default_rng(81); ch=Pass('back'); S=[]; S+=twice(CB,g)+twice([(39.6,54.),(39.5,66.),(39.7,79.)],g)+twice([(39.6,54.),(43.6,56.6),(44.0,66.),(44.1,79.)],g)
    S+=twice(SIDE,g)+twice(mir(SIDE),g)
    S+=twice(AR,g)+twice(mir(AR),g); S+=twice([(29.6,5.6),(34.,8.2),(39.6,9.),(45.2,8.2),(49.6,5.6)],g)
    ch.chalk(S,.33,.66,.20,1); M=[]
    for sx in (0,1): q=[(48.4,34.),(47.6,44.),(48.2,55.)],[(48.6,34.),(49.4,44.),(48.6,55.)]; M+=sum([twice(mir(p) if sx else p,g,.04) for p in q],[])
    M+=[K.lines([(37.6,30.6),(41.6,30.4)]),K.lines([(37.6,43.6),(41.6,43.4)])]; M+=twice([(64.6,7.6),(69.,13.4),(73.6,20.8)],g,.05)+twice([(14.8,7.4),(10.4,13.2),(5.8,20.6)],g,.05)
    M+=[K.lines([(60.3,14.4),(62.2,14.6)]),K.lines([(18.9,14.4),(17.,14.6)])]; ch.chalk(M,.23,.74,.16,40)
    A=arrow([(35.6,71.,.8),(34.6,56.,1.),(34.7,38.,1.),(35.5,14.6,.9)],3.); ch.chalk(A+[np.asarray(A[0])+np.array([.25,.8]+[0]*(np.asarray(A[0]).shape[1]-2))],.46,.62,.30,90)
    ch.chalk(words('stand up',2.7,43.2,20.6,-4,seed=5)+words('straight',2.7,43.6,25.4,-4,seed=6)+words('vent',1.7,45.4,61.2,-3,seed=4),.25,.88,.16,120)
    return dict(chalk=ch)
def back_baste():
    ba=Pass('back')
    ba.stitch([off(sp(CB),.0),off(sp(CB),1.2)],stitch_mm=15,gap_mm=7.5,thread_mm=1.1,wander=1.6,seed=31); ba.stitch([off(sp([(39.6,54.5),(39.5,66.),(39.7,79.)]),-1.1)],stitch_mm=11,gap_mm=6,thread_mm=1.05,wander=1.6,seed=32)
    ba.stitch([np.array([(38.6+(i%2)*2,yv),(39.8,yv+1.),(41.2-(i%2)*2,yv+2.)]) for i,yv in enumerate((52.2,52.2))],stitch_mm=26,gap_mm=.6,thread_mm=1.1,wander=.6,seed=33)
    ba.stitch([off(sp(AR),.9),off(sp(mir(AR)),-.9)],stitch_mm=11,gap_mm=6,thread_mm=1.05,wander=1.6,seed=34); ba.stitch([off(sp(SIDE),.8),off(sp(mir(SIDE)),-.8)],stitch_mm=16,gap_mm=8,thread_mm=1.05,wander=1.6,seed=35)
    ba.stitch([sp([(70.2,25.6),(73.,22.5),(76.2,19.)]),sp([(9.,25.6),(6.2,22.5),(3.,19.)])],stitch_mm=10,gap_mm=6,thread_mm=.95,wander=1.6,seed=36)
    return dict(baste=ba)
GEO=repr((ROLL,GORGE,PEAK,BELLY,COLLAR,FRONT,ARM,CB,SIDE,AR,PC))+inspect.getsource(Pass)
STEPS=dict(front=[(front_canvas,('canvas','lapel','pad','tape')),(front_chalk,('chalk',)),(front_baste,('baste',))],back=[(back_chalk,('chalk',)),(back_baste,('baste',))])
_mem={}
def passes(panel):
    if panel in _mem: return _mem[panel]
    out=[]
    for fn,names in STEPS[panel]:
        k=hashlib.md5((inspect.getsource(fn)+GEO).encode()).hexdigest()[:8]; F=[f'{HERE}/cache/{panel}_{n}_{k}.png' for n in names]
        if not all(map(os.path.exists,F)):
            for f,p in zip(F,fn().values()): cv2.imwrite(f,np.dstack([np.clip(p.v/1.7,0,1)*255,p.a*255,p.a*0]).astype(np.uint8))
        out+=[(n,cv2.imread(f)[...,:2]) for n,f in zip(names,F)]
    _mem[panel]=out; return out
def pin(P,length=5.6,head='#c02a24',rot=0,hide=(.44,.62)):
    """a dressmaker's pin: steel shaft that dives under the cloth and comes back, glass head with a window in it. canvas 8 x 8 cm, head up"""
    n=int(8*P); y,x=(np.mgrid[0:n,0:n].astype(np.float32)+.5)/P-4; a=math.radians(rot); u=x*math.cos(a)+y*math.sin(a); v=y*math.cos(a)-x*math.sin(a); top=-length/2; r=.052*np.clip((length/2-v)/.9,.12,1); t=(v-top)/length; vis=1-smoothstep(hide[0],hide[0]+.012,t)*(1-smoothstep(hide[1]-.012,hide[1],t)); on=np.clip((r-np.abs(u))*P+.5,0,1)*(v>top)*(v<length/2)*vis
    nx=np.clip(u/np.maximum(r,1e-3),-1,1); l=nx*math.cos(a)*-.6+np.sqrt(1-nx*nx)*.55; sh=np.clip(.30+.9*np.clip(l,0,1)+.6*np.exp(-((nx+.35)/.22)**2),0,1.15); im=blank(n,n)
    d=np.hypot(x-.10-(u*0),y-.16); so=np.exp(-((np.abs(u-.09*math.cos(a)-.14*math.sin(a)))/.09)**2)*(v>top)*(v<length/2)*vis*.42; hx,hy=x+math.sin(a)*-top*-1*-1,y
    px,py=-top*math.sin(a),top*math.cos(a); hx,hy=x-px,y-py; R=.30; hs=np.exp(-(np.hypot(hx-.16,hy-.22)/.30)**2.5)*.5; im=over(im,ink(np.clip(np.maximum(so,hs),0,1),'#0a0a0c'))
    puck=sum(np.exp(-(((v-(top+length*h))/.10)**2+(u/.55)**2)) for h in hide)*.35; im=over(im,ink(puck,'#0a0a0c')); im=over(im,np.dstack([np.clip(np.float32([.80,.82,.86])*sh[...,None],0,1),on]).astype(np.float32))
    q=np.hypot(hx,hy)/R; nz=np.sqrt(np.clip(1-q*q,0,1)); c=hex2rgb(head); lam=np.clip(-.45*hx/R-.55*hy/R+.62*nz,0,1); rgb=c*(.28+.75*lam)[...,None]+c*(np.clip(.5*hx/R+.6*hy/R,0,1)**2*.9)[...,None]; w=np.clip(1-np.maximum(np.abs(hx/R+.36)/.17,np.abs(hy/R+.40)/.20)**4,0,1); rgb=rgb*(1-w[...,None]*.9)+w[...,None]*.95; return over(im,np.dstack([np.clip(rgb,0,1),np.clip((R*(1)-np.hypot(hx,hy))*P+.5,0,1)]).astype(np.float32))
def tab(P,dark):
    """the paper tab every coat wears until it has an owner"""
    f=f'{HERE}/cache/tab_{int(dark)}.png'
    if not os.path.exists(f):
        Q=60; w,h=6.4,9.6; a=blank(int(w*Q),int(h*Q)); I='#1b1b22'
        S=words('No. 12',1.55,.75,3.6,-1.5,seed=6)+words('1st fitting',.86,.75,5.4,-1.5,seed=2); a=over(a,K.pen(S,w,h,Q,.075,I)); a=over(a,K.pen(words('Noon, sharp',.80,.75,7.7,-1.5,seed=4)+[K.lines([(.8,8.15),(3.,8.0),(5.4,8.06)])],w,h,Q,.075,'#a3231c')); im=K.paper(w,h,Q,'kraft',art=a,folds='none',crumple=.16,tear='b',age=.2,color='#e2cfa2',shadow=.0 if dark else .3,margin=.8,seed=4); save(f,im,Q)
    return load(f)
