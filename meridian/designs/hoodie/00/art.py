import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *; import studio as st, functools, vv_video as V
from PIL import Image, ImageDraw, ImageFont
G='hoodie'; CX=80.0; SW,SH=26.0,56.33; K=.885          # the interface is laid out on a 26 x 56.3 cm screen, printed at K = 23 x 49.9 cm so the whole phone clears the rib
BZ,FR=.55,.42; RS=3.3                                                # black bezel, metal frame, screen corner radius (cm)
SRC='vv'
def rrect(xx,yy,x0,y0,x1,y1,r): dx=np.abs(xx-(x0+x1)/2)-(x1-x0)/2+r; dy=np.abs(yy-(y0+y1)/2)-(y1-y0)/2+r; return np.hypot(np.maximum(dx,0),np.maximum(dy,0))+np.minimum(np.maximum(dx,dy),0)-r
def aa(d,pp): return np.clip(.5-d*pp,0,1).astype(np.float32)
def text(s,cap,pp,font='SpaceGrotesk-600',track=0.,tab=None):
    """mask of a line of type; cap height in cm, tracking in em; tab = fixed advance for figures so a clock does not wobble"""
    f=ImageFont.truetype(f'{st.S}/fonts/{font}.ttf',1000); b=f.getbbox('H'); k=cap*pp/(b[3]-b[1]); f=ImageFont.truetype(f'{st.S}/fonts/{font}.ttf',max(k*1000,4)); em=k*1000; x=0.; pos=[]
    for ch in s: a=f.getlength(ch); w=tab*em if tab and ch.isdigit() else a; pos.append((x+(w-a)/2,ch)); x+=w+track*em
    im=Image.new('L',(int(x+em*.3)+2,int(cap*pp*1.8)+2)); d=ImageDraw.Draw(im)
    for p,ch in pos: d.text((p+em*.05,cap*pp*1.4),ch,255,f,anchor='ls')
    a=np.asarray(im,np.float32)/255; ys,xs=np.where(a>.1); return a[ys.min():ys.max()+1,xs.min():xs.max()+1]
def stamp(cv,m,x,y,hx,pp,k=1.,ax=0.,ay=1.):
    """x,y in cm = anchor (ax 0 left .5 middle 1 right; ay 1 = baseline/bottom)"""
    h,w=m.shape; X=int(round(x*pp-w*ax)); Y=int(round(y*pp-h*ay)); a0,b0=max(-Y,0),max(-X,0); s=cv[Y+a0:Y+h,X+b0:X+w]; m=m[a0:a0+s.shape[0],b0:b0+s.shape[1]]*k; a=m+s[...,3]*(1-m); c=hex2rgb(hx); s[...,:3]=np.where(a[...,None]>1e-4,(c*m[...,None]+s[...,:3]*(s[...,3]*(1-m))[...,None])/np.maximum(a[...,None],1e-4),s[...,:3]); s[...,3]=a
def full(cv,m,hx,k=1.): stamp(cv,m,0,0,hx,1,k,0,0)
# ------------------------------------------------ the crack: one drop, bottom right corner
@functools.lru_cache(1)
def crack():
    """polylines in screen cm with a width, plus shard labels at 20 px/cm"""
    g=rng(21); C=np.array([SW-1.5,SH-3.2]); n=17; an=np.sort((np.arange(n)+g.uniform(-.33,.33,n))*2*np.pi/n); ray=[]; L=[]
    lens=[float(g.choice([5,8,12,20,34,60],p=[.2,.25,.2,.15,.12,.08])) for _ in range(n)]
    for i,a in enumerate(an):
        p=C.copy(); pts=[p.copy()]; h=a; t=0; 
        if 3.9<a<5.1 or a>5.9: lens[i]=max(lens[i],14)
        while t<lens[i]: s=float(g.uniform(.5,1.5))*(1+t*.06); h=a+(h-a)*.72+g.normal(0,.13); p=p+np.array([np.cos(h),np.sin(h)])*s; pts.append(p.copy()); t+=s
        ray.append(np.array(pts)); L.append((np.array(pts),.062,1.))
        if lens[i]>10:
            for _ in range(int(1+lens[i]//14)):
                j=int(g.integers(2,len(pts)-1)); q=pts[j].copy(); hh=a+g.choice([-1,1])*g.uniform(.35,.8); b=[q.copy()]
                for _ in range(int(g.integers(3,9))): hh+=g.normal(0,.12); q=q+np.array([np.cos(hh),np.sin(hh)])*g.uniform(.6,1.6); b.append(q.copy())
                L.append((np.array(b),.040,.8))
    def at(r,R): d=np.r_[0,np.cumsum(np.hypot(*np.diff(r,axis=0).T))]; return np.array([np.interp(R,d,r[:,0]),np.interp(R,d,r[:,1])]) if R<d[-1] else None
    for R in (.45,.85,1.5,2.7,4.6,8.5,13.):
        for i in range(n):
            if g.random()<(.9 if R<1 else .6 if R<2 else .42 if R<5 else .3): a,b=at(ray[i],R*g.uniform(.66,1.4)),at(ray[(i+1)%n],R*g.uniform(.66,1.4)); L.append((np.array([a,(a+b)/2+g.normal(0,.04*R,2)*.5,b]),.038,.7)) if a is not None and b is not None else None
    q=20; m=np.full((int(SH*q),int(SW*q)),255,np.uint8)
    for p,_,_ in L: cv2.polylines(m,[np.round(p*q*16).astype(np.int32)],False,0,1,cv2.LINE_8,4)
    k,lab=cv2.connectedComponents(m,connectivity=4); _,ix=cv2.distanceTransformWithLabels(255-(m>0).astype(np.uint8)*255,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); t=np.zeros(ix.max()+1,np.int32); t[ix[m>0]]=lab[m>0]; lab=t[ix]; sz=np.bincount(lab.ravel()); big=sz.argmax(); off=g.normal(0,.20,(k,2)); br=g.normal(0,.20,k); off[big]=0; br[big]=0; far=sz>60000; off[far]*=.35; br[far]*=.3
    return L,lab,off.astype(np.float32),br.astype(np.float32),C
def screen(c,pp):
    """the screen as an opaque picture, SW x SH cm"""
    v=V.video(c['lat'],c['look'],SRC); h,w=int(round(SH*pp)),int(round(SW*pp)); L,lab,off,br,C=crack(); yy,xx=np.mgrid[0:h,0:w].astype(np.float32); lb=cv2.resize(lab.astype(np.float32),(w,h),interpolation=cv2.INTER_NEAREST).astype(np.int32); s=v.shape[1]/w
    if s>1.3: v=cv2.GaussianBlur(v,(0,0),.42*s)
    im=cv2.remap(v,(xx+.5+off[lb,0]*pp)*s-.5,(yy+.5+off[lb,1]*pp)*v.shape[0]/h-.5,cv2.INTER_LINEAR if s>1 else cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT); im=np.clip(im*(1+br[lb])[...,None]+np.maximum(br[lb],0)[...,None]*.10,0,1); X,Y=xx/pp,yy/pp
    # camera interface: ours, not any phone's
    cv=np.dstack([im,np.ones((h,w),np.float32)]); full(cv,(smoothstep(6.4,0,Y)*.50+smoothstep(43.5,50,Y)*.62).astype(np.float32),'#050507'); wh='#ffffff'; red='#ff2a1f'
    full(cv,aa(np.hypot(X-2.35,Y-3.15)-.48,pp),red); stamp(cv,text('00:00:12',1.12,pp,'SpaceGrotesk-600',.01,.62),3.35,3.71,wh,pp)
    stamp(cv,text('1%',1.12,pp,'SpaceGrotesk-600',.01),20.75,3.71,wh,pp,1,1); d=rrect(X,Y,21.3,2.62,23.6,3.68,.30); full(cv,aa(np.abs(d+.06)-.06,pp),wh); full(cv,aa(rrect(X,Y,23.72,2.95,23.92,3.35,.09),pp),wh); full(cv,aa(rrect(X,Y,21.5,2.82,21.72,3.48,.06),pp),red)
    for i,(t,x) in enumerate((('1',9.2),('3',11.9),('12×',15.4))):
        on=t=='12×'; full(cv,aa(np.hypot(X-x,Y-45.4)-(1.5 if on else 1.0),pp),'#0a0a0c',.55); stamp(cv,text(t,.92 if on else .72,pp,'SpaceGrotesk-600'),x,45.4,'#ffd84a' if on else wh,pp,1,.5,.5)
    a=np.radians(np.arange(12)*30+15); 
    def dode(r): u=np.stack([13+r*np.sin(a),50.9+r*np.cos(a)],1); m=np.zeros((h,w),np.uint8); cv2.fillPoly(m,[np.round(u*pp*16-8).astype(np.int32)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
    full(cv,np.clip(dode(2.62)-dode(2.30),0,1),wh); full(cv,aa(rrect(X,Y,13-1.02,50.9-1.02,13+1.02,50.9+1.02,.36),pp),red)
    d=rrect(X,Y,3.0,49.4,6.0,52.4,.62); q=np.hypot((X-3.6)/2.6,(Y-52.2)/2.9); th=np.stack([np.interp(q,[0,.6,1.1],[.93,.62,.10]),np.interp(q,[0,.6,1.1],[.50,.20,.03]),np.interp(q,[0,.6,1.1],[.40,.13,.04])],-1).astype(np.float32); m=aa(d,pp)[...,None]; cv[...,:3]=cv[...,:3]*(1-m)+th*m; full(cv,aa(np.abs(d)-.055,pp),wh)          # last picture taken: a thumb
    r=np.hypot(X-21.4,Y-50.9); t=np.degrees(np.arctan2(Y-50.9,X-21.4))%180; full(cv,aa(np.abs(r-1.05)-.10,pp)*((t>28)&(t<172)),wh)
    for sg in (1,-1): a0=np.radians(28 if sg>0 else 208); p=np.array([21.4+1.05*np.cos(a0),50.9+1.05*np.sin(a0)]); u=np.array([np.sin(a0),-np.cos(a0)]); v2=np.array([np.cos(a0),np.sin(a0)]); m=np.zeros((h,w),np.uint8); cv2.fillPoly(m,[np.round(np.array([p+u*.62,p+v2*.40-u*.02,p-v2*.40-u*.02])*pp*16).astype(np.int32)],255,cv2.LINE_AA,4); full(cv,m.astype(np.float32)/255,wh)
    # glass: a grey sky somewhere above, and the crack
    full(cv,(smoothstep(.0,1.,(X*.9-Y*.55+13)/16)*smoothstep(1.,.96,(X*.9-Y*.55+13)/16)*.075*smoothstep(42,5,Y)).astype(np.float32),'#dfe8f5')
    hi,lo,gl=[np.zeros((h,w),np.uint8) for _ in range(3)]
    for p,wd,k in L:
        n=len(p)
        for i in range(n-1): z=wd*(1-.65*i/n)*(1.25 if i==0 else 1); t=max(int(round(z*pp)),1); P=[tuple(np.round((p[j])*pp*16).astype(int)) for j in (i,i+1)]; Q=[tuple(np.round((p[j]+[.045,.055])*pp*16).astype(int)) for j in (i,i+1)]; cv2.line(lo,Q[0],Q[1],int(255*k),t+1,cv2.LINE_AA,4); cv2.line(hi,P[0],P[1],int(255*k*(1-.45*i/n)),t,cv2.LINE_AA,4); cv2.line(gl,P[0],P[1],int(200*k),max(int(.32*pp),1),cv2.LINE_AA,4)
    f=lambda m:m.astype(np.float32)/255; full(cv,blur(f(gl),.13*pp),'#cfe0f2',.20); full(cv,f(lo),'#04060a',.62); full(cv,f(hi),'#f4f8ff',.92)
    g=rng(8); m=np.zeros((h,w),np.uint8)                                                         # powdered glass where it landed
    for _ in range(150): r=abs(g.normal(0,.62)); t=g.uniform(0,6.3); q=C+r*np.array([np.cos(t),np.sin(t)]); u=np.sort(g.uniform(0,6.3,4)); z=g.uniform(.05,.20)*(1.1-min(r,1)*.5); cv2.fillPoly(m,[np.round((q+z*np.stack([np.cos(u),np.sin(u)],1))*pp*16).astype(np.int32)],int(g.uniform(110,255)),cv2.LINE_AA,4)
    full(cv,f(m),'#eef4fc',.9); return cv[...,:3]
X0,Y0=(CX-SW*K/2)/K,5.0/K
def halo(c,W,H,pp):
    """the screen lights the cloth it is printed on"""
    q=6.; w,h=int(W/pp*q),int(H/pp*q); v=cv2.resize(V.video(c['lat'],c['look'],SRC),(int(SW*q),int(SH*q)),interpolation=cv2.INTER_AREA)**2.2; E=np.zeros((h,w,3),np.float32); x,y=int(X0*q),int(Y0*q); E[y:y+v.shape[0],x:x+v.shape[1]]=v+.05; g=blur(E,2.2*q)*.6+blur(E,5*q)*.5; g=cv2.resize(g,(W,H),interpolation=cv2.INTER_CUBIC); m=g.max(-1,keepdims=True); a=np.clip(m*c['halo']*2.2-.012,0,.75); return np.concatenate([np.clip(g/np.maximum(m,1e-4),0,1)**(1/2.2),a],-1).astype(np.float32)
def back(c,pp):
    cv=st.canvas(G,'back',pp); H,W=cv.shape[:2]; pp=pp*K; CX=80./K
    if c.get('halo'): cv=halo(c,W,H,pp)
    e=BZ+FR+.5; x0,y0=int((X0-e)*pp),int((Y0-e)*pp); w,h=int((SW+2*e)*pp),int((SH+2*e)*pp); L=np.zeros((h,w,4),np.float32); yy,xx=np.mgrid[0:h,0:w].astype(np.float32); X=(xx+.5+x0)/pp; Y=(yy+.5+y0)/pp; X1,Y1=X0+SW,Y0+SH
    for ya,yb,s in ((17,20.4,-1),(21.4,24.8,-1),(18.6,24.0,1)): xe=X0-BZ-FR if s<0 else X1+BZ+FR; full(L,aa(rrect(X,Y,xe-.20,ya,xe+.20,yb,.10),pp),c['metal'][1]); full(L,aa(rrect(X,Y,xe-.20+(.0 if s<0 else .28),ya+.08,xe-.20+(.12 if s<0 else .40),yb-.08,.05),pp),c['metal'][0])
    d=rrect(X,Y,X0-BZ-FR,Y0-BZ-FR,X1+BZ+FR,Y1+BZ+FR,RS+BZ+FR); t=-d/FR; a=np.arctan2(Y-(Y0+Y1)/2,(X-CX)*2.1); sh=.5+.5*np.sin(a*2-.7)*.6+.16*np.sin(a*7+1); tone=np.interp(t,[0,.12,.30,.62,.86,1.0],[.25,.95,.62,.40,.80,.05])*(.55+.75*sh); m0,m1=[hex2rgb(x) for x in c['metal']]; col=m1+(m0-m1)*np.clip(tone,0,1)[...,None]; k=aa(d,pp)[...,None]; L=over(L,np.concatenate([col*np.ones_like(k),k],-1).astype(np.float32))
    full(L,aa(rrect(X,Y,X0-BZ,Y0-BZ,X1+BZ,Y1+BZ,RS+BZ),pp),'#050506'); s=screen(c,pp); sx,sy=int(round(X0*pp))-x0,int(round(Y0*pp))-y0; m=aa(rrect(X,Y,X0,Y0,X1,Y1,RS),pp)[sy:sy+s.shape[0],sx:sx+s.shape[1],None]; R=L[sy:sy+s.shape[0],sx:sx+s.shape[1]]; R[...,:3]=R[...,:3]*(1-m)+s*m
    r=np.hypot(X-CX,Y-Y0-1.55); full(L,aa(r-.62,pp),'#020203'); full(L,aa(np.abs(r-.36)-.05,pp),'#27324a'); full(L,aa(np.hypot(X-CX+.12,Y-Y0-1.43)-.09,pp),'#9fb6e8'); return over(cv,L,x0,y0)
def front(c,pp):
    """STORAGE FULL, on the heart"""
    cv=st.canvas(G,'front',pp); w,h=10.4,6.3; x0,y0=CX+10.4,17.2; k=c['card']; H,W=cv.shape[:2]; a,b=int((y0-1)*pp),int((x0-1)*pp); L=np.zeros((int((h+2)*pp),int((w+2)*pp),4),np.float32); yy,xx=np.mgrid[0:L.shape[0],0:L.shape[1]].astype(np.float32); X,Y=(xx+.5)/pp-1,(yy+.5)/pp-1; d=rrect(X,Y,0,0,w,h,1.25)
    full(L,aa(d,pp),k['bg']); full(L,aa(np.abs(d+.05)-.05,pp),k['line']); cx=w/2+1
    stamp(L,text('STORAGE FULL',.86,pp,'SpaceGrotesk-700',.035),cx,3.02,k['ink'],pp,1,.5); stamp(L,text('You will have to remember it.',.42,pp,'SpaceGrotesk-500',.012),cx,3.98 if False else 3.95,k['ink'],pp,.86,.5,.78); full(L,aa(np.abs(Y-4.25)-.03,pp)*aa(d,pp),k['line']); stamp(L,text('OK',.62,pp,'SpaceGrotesk-700',.03),cx,1+5.30,k['ok'],pp,1,.5,.5); return over(cv,L,b,a)
def art(panel,c,pp):
    if panel=='back': return back(c,pp)
    if panel=='front': return front(c,pp)
META=dict(id='hoodie-00', garment=G, hour='00', name='Vertical Video',
  line='You were there. You watched it on this. One percent battery, twelve seconds, storage full.',
  story='A phone the size of your back films the show from the crowd, and every phone in the crowd is filming the same picture. The headliner is so overexposed there is nobody there. Look at the last photo taken: it is a thumb.',
  technique='Full-colour digital print on a white base, high-gloss clear gel over the screen area so the cloth reads as glass; the light around the phone is printed without a base so it sinks into the fleece.',
  print='Back: phone 25 x 52 cm, centred, 1 cm below the hood seam, ending 10 cm above the rib. Front: alert 10.4 x 6.3 cm on the wearer\'s left chest, 7 cm below the neck.',
  hero='back', lead=4, crop=('back',78,42),
  colors=[
  dict(lat='66N',name='White Out',garment='#d9e3ec',swatch=['#1d3a63','#8fb6d8','#ff2a1f'],metal=('#ffffff','#7d8c9c'),halo=0,card=dict(bg='#0d1626',line='#38506f',ink='#ffffff',ok='#8fc4ff'),look=dict(a='#5fb4ff',b='#9ad8ff',key='#e4f2ff',haze='#a9d2f2',ring='#ffffff',star='#ffffff',fog=.62,air=10.,wk=1.1,wa=.7,wb=.7,beam=.9,ev=.8,bloom=.8)),
  dict(lat='23N',name='Golden Slot',garment='#e0b79c',swatch=['#ff7a1c','#7a1f3c','#ffe3b0'],metal=('#fff0dc','#8a5f45'),halo=0,card=dict(bg='#2a1018',line='#7a4038',ink='#fff1de',ok='#ff9d4a'),look=dict(a='#ff6a10',b='#ff2f5a',key='#ffd9a0',haze='#ff7a2a',ring='#ffe0a8',star='#fff2d8',fog=.15,air=22.)),
  dict(lat='0',name='Fluorescent',garment='#d3f01c',swatch=['#ff1fb0','#4a1fff','#0a0a0c'],metal=('#fdfdfd','#3a3a44'),halo=0,card=dict(bg='#0b0910',line='#0b0910',ink='#ffffff',ok='#d3f01c'),look=dict(a='#4a18ff',b='#ff128f',key='#ffd8f4',haze='#c01cff',ring='#ffc4f0',star='#ffffff',fog=.085)),
  dict(lat='23S',name='Second Encore',garment='#1d393e',swatch=['#ffab2e','#19b8a6','#fff0d0'],metal=('#e8dcc4','#5d5644'),halo=.42,card=dict(bg='#f2e8d2',line='#f2e8d2',ink='#12262a',ok='#c2560c'),look=dict(a='#ff9a14',b='#10b8a0',key='#ffe2b0',haze='#d98a1c',ring='#fff0c8',star='#fff4dc',fog=.07)),
  dict(lat='66S',name='House Lights Off',garment='#0c0c0e',swatch=['#ff1c14','#ffffff','#3a3d44'],metal=('#d8dde4','#3c4046'),halo=.42,card=dict(bg='#f4f5f7',line='#f4f5f7',ink='#0c0c0e',ok='#e0190f'),look=dict(a='#ff1408',b='#ff2a10',key='#fff0ea',haze='#e01408',ring='#ffffff',star='#ffffff',fog=.05)),
  ])
