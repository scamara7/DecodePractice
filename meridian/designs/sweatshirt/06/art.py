import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand, lettering as Lt
import studio as st, importlib.util, functools, math, cv2
sp_=importlib.util.spec_from_file_location('clockface_06',f'{HERE}/clockface.py'); K=importlib.util.module_from_spec(sp_); sp_.loader.exec_module(K); lin,unlin=K.lin,K.unlin
G='sweatshirt'; I=st.spec(G)['landmarks']['front']; CX,CY=I['centre_x']-1.35,32.; SIZE=dict(h=15.2,w=8.25,t=2.16,gap=.32,slant=8.,space=1.40,colon=2.1)
from inks import COLORS
META=dict(id='sweatshirt-06', garment=G, hour='06', name='5:59', line='One minute to six on the front. On the back it goes off, and you are already up.',
  story='A bedside clock, stopped at the only minute that matters. The digits are built like the real thing: molded bars lit from inside, the unlit ones still showing, the glow falling on the cloth around them. The back is one minute later with the alarm light on and two words under it. There is a snooze key on the left cuff. Nobody has ever pressed it.',
  technique='Bars in three-pass high-density screen print under a clear gel, so each one stands off the cloth; the unlit bars are the gel alone over a dark base. The glow is soft-hand water-based print with no underbase. Snooze key: molded silicone, sewn to the cuff.',
  print='Front: digits 15.2 cm tall, centered, top edge 13 cm below the collar rib. Back: the same size, top edge 19 cm below. Snooze key 6.4 x 2.2 cm, left cuff.', colors=COLORS)
def straight(target,a): return np.dstack([unlin(target),np.clip(a,0,1)]).astype(np.float32)
def light_on_cloth(E,cloth):
    """light added to cloth of one colour, as straight alpha that lands on exactly that sum"""
    T=1-(1-np.clip(cloth,0,1))*np.exp(-E); T=np.maximum(T,cloth); d=(T-cloth).max(-1); a=np.clip(1-np.exp(-d*26),0,1); a=np.where(d<.0012,a*np.clip(d/.0012,0,1),a); C=cloth+(T-cloth)/np.maximum(a,1e-3)[...,None]; return np.dstack([unlin(C),a]).astype(np.float32)
def glow(E1,pp,spec):
    """wide soft bleed of the lit bars, computed small"""
    f=max(1,int(pp/8)); H,W=E1.shape[:2]; q=cv2.resize(E1,(W//f,H//f),interpolation=cv2.INTER_AREA); s=sum(k*blur(q,r*pp/f) for r,k in spec); return cv2.resize(s,(W,H),interpolation=cv2.INTER_LINEAR)
def lamp(cv,text,c,pp):
    """LED: cast tinted bars with a lamp in them, light bleeding on the cloth"""
    H,W=cv.shape[:2]; F=K.fields(text,W,H,CX,CY,pp,**SIZE); cloth=lin(c['garment']); yy,xx=np.mgrid[0:H,0:W].astype(np.float32); yy=(yy+.5)/pp; xx=(xx+.5)/pp
    on,off=F['on'],F['off']; e=F['em']*on; g=glow(e,pp,c.get('halo',((.30,.42),(1.1,.16),(3.6,.34),(9.,.55)))); fibre=.90+.20*noise(W,H,max(2.,.10*pp),5,2)
    cv=K.over(cv,light_on_cloth(g[...,None]*lin(c['glow'])*c.get('bleed',1.)*fibre[...,None],cloth)) if False else over(cv,light_on_cloth((g*fibre)[...,None]*lin(c['glow'])*c.get('bleed',1.),cloth))
    z,gx,gy,d=K.relief(F['d'],pp); bev,pane=K.gloss(gx,gy,xx-CX,yy-CY)
    milk=noise(W,H,max(2.,.05*pp),8,2)-.5; streak=noise(W,H,max(2.,.5*pp),9,3)-.5
    # lit bars: hot at the die, falling to deep colour at the walls, then a thin bright rim where light leaks round the moulding
    wall=1-np.exp(-d/.20); v=F['em']*(.42+.58*wall)*(1+.05*milk+.12*streak)+.22*np.exp(-((d-.10)/.05)**2); R=c['ramp']; stops=[(0,lin(R[0])),(.45,lin(R[1])),(.80,lin(R[2])),(1.18,lin(R[3]))]; X=np.stack([np.interp(v,[s for s,_ in stops],[q[i] for _,q in stops]) for i in range(3)],-1).astype(np.float32)
    X=X+(bev*.30+pane*c.get('gloss',.035))[...,None]*lin(c.get('window','#dfe8f2')); cv=over(cv,straight(X,on))
    # unlit bars: the same plastic asleep. a little light leaks in from the neighbours
    leak=glow(e,pp,((.6,.5),(1.6,.35))); B=lin(c['asleep']); U=B*(.62+.5*np.clip(1-d/1.1,0,1)+.12*streak)[...,None]+lin(c['glow'])*(leak*c.get('leak',.35)*(.6+.8*np.exp(-d/.18)))[...,None]; U=U+(bev*c.get('bevel',.16)+pane*c.get('sheen',.05))[...,None]*lin(c.get('window','#dfe8f2')); return over(cv,straight(U,off*c.get('off_a',.92)))
def small(E,f): H,W=E.shape[:2]; return cv2.resize(E,(W//f,H//f),interpolation=cv2.INTER_AREA)
def sweep(m,pp,L,b0,b1,n=26):
    """shadow of an upright thing in low sun: the shape dragged along the light, sharp at its foot and soft at its tip"""
    f=max(1,int(pp/14)); q=small(m,f); H,W=q.shape; out=np.zeros_like(q); wt=0
    for i in range(n):
        t=i/(n-1); M=np.float32([[1,0,K.SUN[0]*L*t*pp/f],[0,1,K.SUN[1]*L*t*pp/f]]); s=blur(cv2.warpAffine(q,M,(W,H)),max(.4,(b0+(b1-b0)*t)*pp/f)); out=np.maximum(out,s*(1-.42*t**1.4))
    return cv2.resize(out,(m.shape[1],m.shape[0]),interpolation=cv2.INTER_LINEAR)
def acrylic(cv,text,c,pp):
    """daylight: bars cut from tinted acrylic standing on pale cloth, sun coming through them and staining the cloth"""
    H,W=cv.shape[:2]; F=K.fields(text,W,H,CX,CY,pp,**SIZE); yy,xx=np.mgrid[0:H,0:W].astype(np.float32); yy=(yy+.5)/pp; xx=(xx+.5)/pp; on,off,d,far=F['on'],F['off'],F['d'],F['far']
    s=sweep(on,pp,c['throw'],.05,.55); g=sweep(off,pp,c['throw']*.9,.05,.5); cv=over(cv,ink(np.clip(g*.20,0,1),c['grey'])); T1,T2=lin(c['cast'][0]),lin(c['cast'][1]); edge=np.clip(s*(1-blur(s,.35*pp))*3.2,0,1)[...,None]; cv=over(cv,straight(T1*(1-edge)+T2*edge,np.clip(s*c.get('cast_a',.62),0,1)))
    # bright line where the bar focuses the sun on the cloth
    M=np.float32([[1,0,K.SUN[0]*1.05*pp],[0,1,K.SUN[1]*1.05*pp]]); ca=cv2.warpAffine(np.exp(-((d-.55)/.12)**2)*on,M,(W,H)); cv=over(cv,ink(np.clip(blur(ca,.09*pp)*.55,0,1),c['caustic']))
    z,gx,gy,_=K.relief(d,pp,edge=.26,top=.18); bev,pane=K.gloss(gx,gy,xx-CX,yy-CY); st_=noise(W,H,max(2.,.5*pp),9,3)-.5; R=[lin(r) for r in c['ramp']]
    v=np.clip(.16+.60*smoothstep(.05,1.,far)**1.2+.10*st_,0,1); v=v+.50*np.exp(-((d-.10)/.07)**2)*(.35+.65*far); stops=[0,.38,.74,1.15]; X=np.stack([np.interp(v,stops,[q[i] for q in R]) for i in range(3)],-1).astype(np.float32)*(1-.35*np.exp(-(d/.035)**2))[...,None]
    X=X+(bev*.55+pane*.10)[...,None]; cv=over(cv,straight(X,on)); G=lin(c['clear'])*(1-.34*np.exp(-((d-.03)/.05)**2)-.16*np.exp(-((d-.30)/.10)**2)+.10*far)[...,None]+(bev*.5+pane*.22)[...,None]; al=np.clip(.40+.55*np.exp(-(d/.10)**2)+.4*bev+.35*pane,0,.96); return over(cv,straight(G,off*al))
def lcd(cv,text,c,pp):
    """liquid crystal: no light of its own. Dark bars floating over a reflector, each with its soft double just below"""
    H,W=cv.shape[:2]; F=K.fields(text,W,H,CX,CY,pp,**SIZE); on,off,d=F['on'],F['off'],F['d']; sh=lambda m,dx,dy,b: blur(np.roll(m,(int(round(dy*pp)),int(round(dx*pp))),(0,1)),b*pp)
    cv=over(cv,ink(np.clip(sh(on,.42,.50,.16)*.30+sh(on,.42,.5,.7)*.10,0,1),c['double'])); cv=over(cv,ink(sh(off,.42,.50,.2)*.045,c['double'])); yy=(np.mgrid[0:H,0:W][0]/pp-CY).astype(np.float32)
    cv=over(cv,ink(off*(.105+.05*np.exp(-(d/.05)**2)),c['bar'])); k=np.clip(.955-.035*np.clip(yy/8+.5,0,1)+.03*(noise(W,H,max(2.,.8*pp),4,2)-.5),0,1); return over(cv,ink(on*k,c['bar']))
MODES=dict(lamp=lamp,acrylic=acrylic,lcd=lcd)
def text_mask(t,fam,wt,cap,pp,tr=.06):
    o=Lt.outline(t,fam,wt,cap/.7,tracking=tr,optical=.5); o=o.fit(h=cap); return o
def label(cv,c,pp):
    """the one printed word, in the place and the face of every clock radio's ALARM legend, with its own lamp on"""
    H,W=cv.shape[:2]; o=text_mask('ALREADY UP','Michroma',400,.92,pp,.09); x1=CX+15.2; y=CY+SIZE['h']/2+2.45; m=Lt.raster(o.at(0,0),pp,box=(-o.width/2-.3,-.8,o.width/2+.3,.8)); cv=place(cv,ink(m,c['print']),(x1-o.width/2)*pp,y*pp); lx=x1-o.width-1.25; r=.40
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32); D=np.hypot((xx+.5)/pp-lx,(yy+.5)/pp-y); m=np.clip((r-D)*pp+.5,0,1)
    if c['mode']=='lamp':
        e=m*1.; g=np.exp(-(D/.55)**2)*.7+np.exp(-(D/1.3)**2)*.25; cv=over(cv,light_on_cloth(g[...,None]*lin(c['glow'])*c.get('bleed',1.),lin(c['garment']))); R=[lin(q) for q in c['ramp']]; v=1.15-.62*(D/r)**2; X=np.stack([np.interp(v,[0,.45,.8,1.18],[q[i] for q in R]) for i in range(3)],-1).astype(np.float32); hx=np.exp(-(((xx+.5)/pp-lx+.13)**2+((yy+.5)/pp-y+.15)**2)/.006); return over(cv,straight(X+hx[...,None]*.5,m))
    return over(cv,ink(m,c.get('dot',c['print'])))
def key(cv,c,pp):
    """SNOOZE: a clean white key on the left cuff. Nobody has ever pressed it"""
    H,W=cv.shape[:2]; ex,ey=I['cuff_centres_left_right'][1]; an=math.radians(I['sleeve_angle_from_vertical']); ax=(math.sin(an),math.cos(an)); kx,ky=ex-ax[0]*KEY['up'],ey-ax[1]*KEY['up']; w,h=KEY['w'],KEY['h']; p=1.2; n,mh=int((w+2*p)*pp),int((h+2*p)*pp); y,x=np.mgrid[0:mh,0:n].astype(np.float32); x=(x+.5)/pp-w/2-p; y=(y+.5)/pp-h/2-p; r=.42
    qx,qy=np.abs(x)-w/2+r,np.abs(y)-h/2+r; d=-(np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r); m=np.clip(d*pp+.5,0,1); well=np.clip((d+.10)*pp+.5,0,1); u=np.clip(d/.26,0,1); z=.20*np.sqrt(np.clip(1-(1-u)**2,0,1))-.05*np.exp(-(x/(w*.36))**4-(y/(h*.42))**2); gy,gx=np.gradient(blur(z,max(.5,.02*pp)),1/pp)
    nn=1/np.sqrt(1+gx*gx+gy*gy); l=np.array([-.42,-.60,.68]); s=np.clip((-gx*l[0]-gy*l[1]+l[2])*nn,0,1.2)/l[2]; base=lin(c['keycap']); X=base*(.30+.70*s)[...,None]*(1+.03*(noise(n,mh,max(2.,.06*pp),3,2)-.5))[...,None]; sp=np.clip((s-1.16)/.25,0,1)**2; X=X+sp[...,None]*.5
    o=text_mask('SNOOZE','Michroma',400,.58,pp,.10); t=Lt.raster(o.at(0,0),pp,box=(-w/2-p,-h/2-p,-w/2-p+n/pp,-h/2-p+mh/pp)); t=t[:mh,:n]; t=np.pad(t,((0,mh-t.shape[0]),(0,n-t.shape[1]))); X=X*(1-t[...,None])+lin(c['keyprint'])*t[...,None]
    im=blank(n,mh); drop=blur(np.roll(well,(int(.16*pp),int(.10*pp)),(0,1)),.14*pp); im=over(im,ink(drop*c.get('keydrop',.55),'#000000')); im=over(im,ink(well*.9,c.get('keywell','#0a0a0a'))); im=over(im,straight(X,m)); return place(cv,im,kx*pp,ky*pp,rot=KEY['rot'])
KEY=dict(w=6.4,h=2.2,up=3.4,rot=42)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel=='front': return key(MODES[c['mode']](cv,' 5:59',c,pp),c,pp)
    if panel=='back': return label(MODES[c['mode']](cv,' 6:00',c,pp),c,pp)
    return None
