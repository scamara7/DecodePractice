"""the board: the number is the play. Strokes in cm on the panel; rendered once per tool (chalk or marker) and cached, then coloured per latitude"""
import sys, os, math, hashlib, functools; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *; import importlib; K=importlib.import_module('atelier.ink')
import numpy as np, cv2, studio as st
G='football-jersey'
class Hand:
    """a coach drawing fast: nothing closes, everything overshoots. sheets: main, acc, ghost = lists of (width, stroke)"""
    def __init__(s,seed): s.g=np.random.default_rng(seed); s.main=[]; s.acc=[]; s.ghost=[]
    def j(s,a): return s.g.normal(0,a)
    def put(s,L,w,pts): L.append((w,K.lines(pts)))
    def seg(s,L,w,a,b,bow=.02,over=0):
        a=np.float64(a); b=np.float64(b); d=b-a; n=np.array([-d[1],d[0]]); a=a-d*over; b=b+d*over*1.4; m=(a+b)/2+n*(bow+s.j(.02)); s.put(L,w,[(*a,.85),(*m,1.),(*b,.7)])
    def O(s,L,x,y,r,w):
        t0=s.g.uniform(-2.4,-1.4); t=np.linspace(0,2*math.pi*1.07,12); k=1+.10*np.sin(t+s.g.uniform(0,6)); rr=r*(1.06-.10*t/6.3); s.put(L,w,[(x+rr[i]*k[i]*math.cos(t0-t[i])*.96,y+rr[i]*k[i]*math.sin(t0-t[i]),1-.3*i/11) for i in range(12)])
    def X(s,L,x,y,r,w):
        s.seg(L,w,(x-r+s.j(.1*r),y-r+s.j(.1*r)),(x+r,y+r+s.j(.12*r)),.05); s.seg(L,w,(x+r+s.j(.1*r),y-r*1.05),(x-r*1.05,y+r+s.j(.1*r)),-.05)
    def head(s,L,x,y,ang,l,w):
        for q in (152,-148): a=math.radians(ang+q+s.j(4)); s.seg(L,w,(x,y),(x+math.cos(a)*l,y+math.sin(a)*l),.04*np.sign(q))
    def route(s,L,pts,w,end='arrow',l=2.):
        """polyline route with sharp cuts; ends in an arrowhead or a blocking T"""
        pts=[np.float64(p) for p in pts]
        for a,b in zip(pts[:-1],pts[1:]): s.seg(L,w,a,b,.012)
        d=pts[-1]-pts[-2]; an=math.degrees(math.atan2(d[1],d[0]))
        if end=='arrow': s.head(L,*pts[-1],an,l,w)
        if end=='T': n=np.array([-d[1],d[0]])/np.hypot(*d)*l*.62; s.seg(L,w*1.1,pts[-1]-n,pts[-1]+n,.03)
    def curve(s,L,pts,w,l=2.):
        s.put(L,w,pts); a,b=np.float64(pts[-2][:2]),np.float64(pts[-1][:2]); s.head(L,*b,math.degrees(math.atan2(*(b-a)[::-1])),l,w)
    def dots(s,L,pts,w,dash=1.1,gap=1.0,l=1.8,head=True):
        p=K._resample(K.lines(pts),.05); n=int((dash+gap)/.05); m=int(dash/.05)
        for i in range(0,len(p)-m,n): L.append((w,p[i:i+m][::max(1,m//6)]))
        if head: d=p[-1]-p[-24]; s.head(L,p[-1,0],p[-1,1],math.degrees(math.atan2(d[1],d[0])),l,w)
    def twelve(s,x1,x2,y,h,w,passes):
        """1 = a comeback route: straight up, plant, back towards the ball. 2 = the long way round, then the drag across. Both start at a player and end in an arrow."""
        f=lambda ox,P:[(ox+a*h,y+b*h,*r) for a,b,*r in P]
        one=[(.0,.955,.8),(.012,.5,1.),(.0,.0,.95)]; flag=[(.0,.0,1.),(-.09,.10,1.),(-.215,.215,.8)]
        two=[(.012,.25,.8),(.05,.115,1.),(.17,.02,1.),(.31,.005,1.),(.45,.075,1.),(.505,.22,1.),(.45,.385,1.),(.31,.555,1.),(.14,.75,1.),(-.005,.945,.95)]; foot=[(-.005,.945,1.),(.25,.932,1.),(.545,.940,.8)]
        for i in range(passes):
            o=(i-(passes-1)/2)*w*.62
            for ox,P,nx in ((x1,one,1.),(x1,flag,.55),(x2,two,1.),(x2,foot,0)):
                q=K._resample(K.lines(f(ox,P)),1.0); d=np.gradient(q[:,:2],axis=0); n=np.stack([-d[:,1],d[:,0]],1)/np.maximum(np.hypot(*d.T),1e-6)[:,None]; t=np.linspace(0,1,len(q)); wob=np.interp(t,np.linspace(0,1,5),s.g.normal(0,w*.24,5)); q[:,:2]+=n*(o+wob)[:,None]; q[:,0]-=(q[:,1]-y-h/2)*.045
                e=s.g.uniform(-.4,1.3,2)*w*.8; q[0,:2]-=d[0]*e[0]; q[-1,:2]+=d[-1]*e[1]; s.main.append((w,q))
        for q in range(2):
            k=q*w*.55; s.head(s.main,x1-.225*h-k*.4,y+.225*h+k*.4,133,h*.135,w*.8); s.head(s.main,x2+.565*h+k*.6,y+.94*h,0,h*.145,w*.8)
def words(t,h,x,y,rot=0,seed=1,style='marker',wild=1.,tracking=.04):
    S=K.handwriting(t,h,style,seed=seed,x=0,y=0,wild=wild,tracking=tracking); a=math.radians(rot); out=[]
    for q in S: q=np.array(q,float); X=q[:,0]*math.cos(a)-q[:,1]*math.sin(a)+x; Y=q[:,0]*math.sin(a)+q[:,1]*math.cos(a)+y; q[:,0]=X; q[:,1]=Y; out.append(q)
    return out
def front():
    s=Hand(6); s.twelve(43.7,50.2,24.5,34,1.25,3); m,a=s.main,s.acc
    s.O(m,43.6,59.6,1.7,.55); s.O(m,49.4,35.2,1.6,.55)
    for x,y in ((37.2,45.5),(57.4,40.6),(66.6,50.4),(33.6,29.2)): s.X(a,x+s.j(.4),y+s.j(.4),1.35,.55)
    s.route(a,[(35.6,45.0),(31.2,41.4)],.42,'arrow',1.5); s.route(a,[(65.2,49.2),(62.4,46.8)],.42,'T',2.4); s.dots(a,[(57.8,43.2),(59.4,47.6),(56.6,51.8)],.42,.8,.8,1.5)
    t=np.linspace(0,2*math.pi*1.12,26); u=t/t[-1]; s.put(m,.46,[(48.6+math.cos(-2.5-b)*(22.4-1.8*k)*(1+.02*math.sin(3*b)),67.2+math.sin(-2.5-b)*(5.6-.9*k)+math.cos(-2.5-b)*-.5,.9-.35*k) for b,k in zip(t,u)])
    e=words('EVERYBODY',2.7,29.4,69.0,-1.2,seed=4,tracking=.035); go=words('GO',2.7,0,68.6,-1.2,seed=6,tracking=.035); lo=words('LONG',2.85,57.3,68.5,-1.2,seed=8,tracking=.035); r=max(q[:,0].max() for q in go); go=[q+np.array([53.2-r]+[0]*(q.shape[1]-1)) for q in go]; m+=[(.44,q) for q in e+go+lo]
    w=words('ON TWO.',3.0,85.0,16.8,42,seed=3); m+=[(.42,q) for q in w]; s.seg(a,.5,(84.6,15.0),(95.2,24.8),.03); a+=[(.44,q) for q in words('NO, ON ONE.',2.7,83.6,20.6,42,seed=5)]
    s.ghost+=[(1.4,K.lines([(34,30),(46,24),(66,29),(72,44)])),(1.4,K.lines([(70,56),(52,48),(33,52)]))]; [s.O(s.ghost,x,54+s.j(1),1.6,.6) for x in (31,37,62,68,74)]; s.ghost+=[(.5,q) for q in words('PUNT?',5.4,55,79.2,-5,seed=2)]
    return s
def back():
    s=Hand(12); s.twelve(43.0,50.4,12.5,43,1.55,3); m,a=s.main,s.acc
    s.O(m,42.4,57.3,1.9,.62); s.O(m,49.6,25.2,1.9,.62)
    # five on the line and what each one blocks; the quarterback behind them
    for i,x in enumerate((38.2,46.2,54.2,62.2,70.2)):
        yy=65.6+s.j(.25); s.O(m,x,yy,1.65,.55)
        if i!=2: s.route(m,[(x+(-.5,0,0,0,.6)[i],yy-2.0),(x+(-3.2,-1.6,0,1.4,3.4)[i],yy-(4.6,3.9,0,3.7,4.9)[i])],.46,'T',2.5)
    s.seg(m,.5,(52.2,63.6),(56.2,63.8)); s.seg(m,.5,(52.3,67.6),(56.3,67.5)); s.seg(m,.5,(52.2,63.4),(52.4,67.8)); s.seg(m,.5,(56.2,63.5),(56.1,67.8))
    s.O(m,54.4,73.6,1.75,.55); s.dots(m,[(54.4,71.4),(54.3,70.6),(54.2,68.6)],.42,.6,.5,1.2,False)
    s.dots(a,[(57.0,73.4),(67,73.0),(75.2,67.4),(77.2,60.2)],.55,1.2,1.05,2.2); s.route(m,[(36.6,67.4),(33.4,70.6),(32.4,61.6)],.5,'arrow',2.1)
    for x,y in ((35.0,33.4),(48.4,38.6),(61.8,29.4),(72.0,43.2),(35.8,13.2),(74.6,13.0)): s.X(a,x+s.j(.4),y+s.j(.4),1.6,.62)
    s.dots(a,[(48.2,41.4),(47.0,46.0),(48.6,50.4)],.46,.9,.8,1.7); s.route(a,[(35.0,36.2),(35.6,42.0),(32.6,46.6)],.46,'arrow',1.8); s.route(a,[(61.8,32.2),(61.8,35.6)],.46,'T',2.8); s.route(a,[(73.2,41.0),(75.6,36.0)],.46,'arrow',1.8)
    s.ghost+=[(1.7,K.lines([(33,24),(50,15),(70,20),(77,38)])),(1.5,K.lines([(33,58),(50,47),(74,54)])),(.7,K.lines([(28,61),(54,60),(81,61)]))]; [s.X(s.ghost,x,50+s.j(1.5),1.7,.6) for x in (33,57,64,78)]; s.ghost+=[(.55,q) for q in words('PUNT?',5.2,30.5,79.2,-3,seed=2)]
    return s
PC=58.
def side(S,w,h,P,wd,seed):
    """chalk laid on its side and leant on: grooves run with the stroke, the cloth only shows where the hand let up"""
    W,H=int(w*P),int(h*P); A=np.zeros((H,W),np.float32); T=K._n(W,H,P,.045,seed+1,3,.8)*.9+K._n(W,H,P,.8,seed+2,3)*.55
    for n,q in enumerate(S):
        q=K._resample(q,wd*.06); t=K._tile(q,wd/2*(.84+.16*(q[:,2] if q.shape[1]>2 else np.ones(len(q)))),W,H,P,seed+n,wob=.07,wobscale=.16)
        if t is None: continue
        x0,y0,f=t; c=f['cov']; sl=(slice(y0,y0+c.shape[0]),slice(x0,x0+c.shape[1])); L=K._arc(q)[-1]; e=f['s']/L; lat=K._along(f['u'],f['s'],c,seed*31+n,.085,5.,4,.75,P); lat2=K._along(f['u'],f['s'],c,seed*37+n,.42,9.,3,.6,P)
        pr=.70-.26*smoothstep(.25,1.,e)+lat*.75+lat2*.75-.30*np.clip(f['d'],0,1)**7; A[sl]=1-(1-A[sl])*(1-c*smoothstep(.42-pr*.62,.86-pr*.62,.36+T[sl]*.55)*.93)
    return K._powder(A,P,'#ffffff',.75,seed+9)[...,3]
def layer(panel,tool,which):
    s=(front if panel=='front' else back)(); L=getattr(s,which); key=hashlib.md5((repr([(w,np.round(q,2).tolist()) for w,q in L])+tool+'v3').encode()).hexdigest()[:10]; f=f'{HERE}/cache/{panel}_{tool}_{which}_{key}.png'
    if os.path.exists(f): return cv2.imread(f,-1).astype(np.float32)/255
    c=st.spec(G)['canvas'][panel]; W,H=int(round(c['w']*PC)),int(round(c['h']*PC)); A=np.zeros((H,W),np.float32); D=np.ones((H,W),np.float32)
    groups={}
    for w_,q in L: groups.setdefault((w_,) if w_>1.2 else (w_,int(q[:,0].mean()//17),int(q[:,1].mean()//17)),[]).append(q)       # small tiles: less memory, no empty cloth to compute
    for k,((wd,*_),Q) in enumerate(sorted(groups.items())):
        x0=min(q[:,0].min() for q in Q)-2.6; x1=max(q[:,0].max() for q in Q)+2.6; y0=max(0,min(q[:,1].min() for q in Q)-2.6); y1=min(c['h'],max(q[:,1].max() for q in Q)+3.2); ix,iy=int(x0*PC),int(y0*PC); w,h=min(int((x1-x0)*PC),W-ix),min(int((y1-y0)*PC),H-iy)
        S=[q-np.array([ix/PC,iy/PC]+[0]*(q.shape[1]-2)) for q in Q]; big=wd> 1.2
        if tool=='chalk': a=side(S,w/PC,h/PC,PC,wd,20+k) if big and which=='main' else K.chalk(S,w/PC,h/PC,PC,wd,'#ffffff',.80,.45,seed=20+k)[...,3]; d=None
        else: r=K.marker(S,w/PC,h/PC,PC,wd,'#808080',dry=.45 if big else .30,opacity=.95,chisel=.35,seed=20+k); a=r[...,3]; d=np.clip(np.log(np.clip(r[...,1],.02,.99))/np.log(.502),.6,2.4)
        a=a[:h,:w]; sl=(slice(iy,iy+a.shape[0]),slice(ix,ix+a.shape[1]))
        if d is not None: D[sl]=np.where(a>.05,D[sl]*np.where(A[sl]>.3,.6,0)+d[:h,:w]*np.where(A[sl]>.3,.75,1),D[sl])
        A[sl]=1-(1-A[sl])*(1-a)
    o=np.dstack([(np.clip(D/3,0,1)*255),A*255,A*0]).astype(np.uint8); cv2.imwrite(f,o); return o.astype(np.float32)/255
def rubbed(panel):
    """what the eraser left: the play before this one, dragged sideways, and the arcs of the felt itself. 24 px/cm is plenty for a smear"""
    f=f'{HERE}/cache/{panel}_rub3.png'
    if os.path.exists(f): return cv2.imread(f,0).astype(np.float32)/255
    P=24.; g=layer(panel,'chalk','ghost')[...,1]; c=st.spec(G)['canvas'][panel]; W,H=int(round(c['w']*P)),int(round(c['h']*P)); g=cv2.resize(g,(W,H),interpolation=cv2.INTER_AREA); X,Y=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); acc=np.zeros_like(g)
    for i in range(24): e=i/23; acc+=cv2.remap(g,X-e*3.4*P*np.clip(1.7-Y/P/70,.25,1.4),Y+(e-e*e)*2.0*P-e*.5*P,cv2.INTER_LINEAR)*(1-e)**.7
    acc=acc/8.; rng=np.random.default_rng(3); x,y=X/P,Y/P; haze=np.zeros_like(g); n=0
    for cy in np.arange(12,76,8.5):
        cx=54+rng.normal(0,4); R=rng.uniform(46,70); y0=cy+R+rng.normal(0,1.5); r=np.hypot(x-cx,y-y0)-R; th=np.arctan2(x-cx,y0-y)*R; hw=rng.uniform(3.6,5.); L=rng.uniform(16,25)
        sk=K._fbm_xy(r/.22,th/16,np.ones_like(r),int(cy*10),5,.72,.22*P); b=smoothstep(hw,hw*.86,np.abs(r)+sk*.8)*smoothstep(L,L*.6,np.abs(th-rng.normal(0,5))+sk*9); edge=np.exp(-((np.abs(r)-hw*.93)/.22)**2)*.5; haze=np.maximum(haze,b*np.clip(.34+sk*.85+edge*(.4+sk),0,1))
    n1=np.clip(.5+K._n(W,H,P,13,5,3)*2.0,0,1); A=np.clip(acc*.72+haze*.30*n1**1.6+np.clip(g-.25,0,1)*.17,0,.8); cv2.imwrite(f,(A*255).astype(np.uint8)); return A
def fall(W,H,P,hem,cx):
    """chalk dust that has come down the board and gathered at the hem"""
    x,y=np.meshgrid((np.arange(W,dtype=np.float32)+.5)/P,(np.arange(H,dtype=np.float32)+.5)/P); v=K._n(W,H,P,(16,7),9,4,.6,ang=90); d=smoothstep(24,-3,hem-y+v*20)*np.clip(1-(np.abs(x-cx)/31)**8,0,1); gr=K._n(W,H,P,.045,7,3,.9); f=.5+K._n(W,H,P,(3.,7.),8,4,.55,ang=90)*1.3
    return np.clip(d**1.7*.50*np.clip(.82+(f-.5)*.55,.4,1.3)*np.clip(.75+gr*1.6,.1,1.6)+smoothstep(.98-d*.42,1.12-d*.40,.5+gr*1.25)*d*.7,0,.85)
