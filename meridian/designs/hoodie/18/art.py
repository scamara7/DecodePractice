import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import thread as T, lettering as LT
import studio as st, importlib.util, functools, math
def _mod(n):
    k='sb18_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
R=_mod('rug'); K=_mod('tack'); G='hoodie'; CX=80.
META=dict(id='hoodie-18', garment=G, hour='18', name='Stable Blanket', hero='front', lead=4, crop=('front',82.0,14.0),
  line="A hoodie cut from a horse's night rug, buckled shut. The name plate says he does not share.",
  story="Heavy herringbone twill in our own stable check, bound in tape at the hem, cuffs and hood. Two leather straps run right round the body, close in front on brass roller buckles, and pass behind a saddler's pad blocked with the stall number. The plate belongs to Noon, the borzoi. The horse has been told.",
  technique='Woven twelve-ounce brushed twill look, all-over photographic print matched at every seam on 480 g fleece; straps, pad and plate as raised high-density print with a clear gloss pass on brass and leather creases.',
  print='All over: front, back, sleeves and hood, check centred on the body and turned with the sleeves. Straps 4.8 cm, 29 and 41 cm below the shoulder point. Name plate 11.4 cm on the left chest. Twelve-sided back pad 29 x 28 cm, centred.',
  colors=[   # check = ground, second ground, line, band
   dict(lat='66N',name='Frost Rug',cord='#1e3358',garment='#dfdccf',swatch=['#1e3358','#b3322c','#a9bccb'],sheen=.3,inside='#c9c5b6',check=['#ebe6d8','#aebfcb','#b3322c','#1e3358'],tape='#1e3358',thread='#ebe6d8',hide='#a8632c',hthread='#f3e6c6',edge='#4a2712'),
   dict(lat='23N',name='Best Jute',cord='#6d1624',garment='#c79a58',swatch=['#6d1624','#f3e4c0','#1f3a30'],sheen=.3,inside='#96713c',check=['#d0a35e','#b98744','#f6e8c6','#6d1624'],tape='#6d1624',thread='#f3e4c0',hide='#713412',hthread='#f0d79c',edge='#241009'),
   dict(lat='0',name='Ladies First',cord='#f45c98',garment='#0c8a57',swatch=['#f45c98','#ffffff','#086343'],sheen=.3,inside='#065c3b',check=['#0f9a62','#07603f','#fff4e4','#f45c98'],tape='#f45c98',thread='#fff4e4',hide='#b8622a',hthread='#fff0cf',edge='#4a200e'),
   dict(lat='23S',name='Muck Out',cord='#8f9150',garment='#5a3b25',swatch=['#8f9150','#e07a2e','#e9d9b0'],sheen=.3,inside='#3c2616',check=['#66442b','#432b1a','#e58436','#8f9150'],tape='#8f9150',thread='#2e1c10',hide='#c88a48',hthread='#3a2010',edge='#5a3216'),
   dict(lat='66S',name='Lights Out',cord='#e9dfc8',garment='#1c1d21',swatch=['#e9dfc8','#b5352c','#7a3b1c'],sheen=.3,inside='#101114',check=['#202126','#34363d','#b5352c','#e9dfc8'],tape='#0f1012',thread='#e9dfc8',hide='#8a4420',hthread='#f0dcb0',edge='#2c1208')])
A48=math.radians(48); SA,CA=math.sin(A48),math.cos(A48)
def maps():
    """cloth axes per region: body and hood square to the garment, each sleeve cut along the arm"""
    v0=-((50-6.2)*-SA+(26-58.1)*CA)+26; b=[1,0,-CX,0,1,0.]
    L=[CA,SA,-(6.2*CA+58.1*SA),-SA,CA,(6.2*SA-58.1*CA)+v0]; Rr=[-CA,SA,(153.8*CA-58.1*SA),SA,CA,-(153.8*SA)-58.1*CA+v0]; return [b,L,Rr]
@functools.lru_cache(8)
def regions(panel,pp):
    W,H=st.size(G,panel,pp); o=cv2.dilate((st.outline(G,panel,pp)>.01).astype(np.uint8),np.ones((3,3),np.uint8),iterations=max(1,int(.4*pp/1))); r=np.full((H,W),255,np.uint8); s=blur(st.zone(G,panel,'sleeves',pp),.25*pp)>.5; x=np.arange(W)/pp
    r[o>0]=0; r[(o>0)&s&(x[None]<CX)]=1; r[(o>0)&s&(x[None]>=CX)]=2; return r
def sew(cv,paths,col,pp):
    """stitch each line on its own small canvas"""
    H,W=cv.shape[:2]
    for q in paths:
        q=np.asarray(q,float); x0,y0=np.floor(np.maximum(q.min(0)-.6,0)*pp).astype(int); x1,y1=np.ceil((q.max(0)+.6)*pp).astype(int); x1,y1=min(x1,W),min(y1,H)
        if x1>x0+2 and y1>y0+2: over(cv,T.running_stitch([q-np.array([x0,y0])/pp],col,x1-x0,y1-y0,pp,stitch_mm=3.4,gap_mm=1.2,thread_mm=.8,strands=1,wander=.3),x0,y0)
    return cv
def tape(cv,m,c,pp,ang):
    ys=np.where(m.max(1)>.002)[0]; xs=np.where(m.max(0)>.002)[0]
    if not len(ys): return cv
    y0,x0=ys[0],xs[0]; return over(cv,_tape(m[y0:ys[-1]+1,x0:xs[-1]+1],c,pp,ang,x0/pp,y0/pp),x0,y0)
def _tape(m,c,pp,ang,ox,oy):
    """binding tape over the edge: close diagonal rib"""
    H,W=m.shape; yy,xx=np.mgrid[0:H,0:W].astype(np.float32)/pp; xx+=ox; yy+=oy; a=math.radians(ang); t=(xx*math.cos(a)+yy*math.sin(a))/.17; f=t%1; k=min(1,pp*.17/3.2); sh=1+k*(.30*np.sin(6.283*f)-.10); n=K.fbm(xx+9,yy+9,1.6,3,3); col=np.maximum(hex2rgb(c['tape']),.03)**2.2; im=np.clip(col*(sh*(.92+.16*n))[...,None]+.012*k*(np.sin(6.283*f)[...,None]+1),0,1)**(1/2.2); return np.dstack([im,m]).astype(np.float32)
def line(p,q): return 'M%.3f %.3f L%.3f %.3f'%(*p,*q)
@functools.lru_cache(4)
def hw(n): return load(f'{HERE}/cache/{n}.png')
def metal(cv,n,x,y,pp,w=None,h=None,lift=2.2):
    im=hw(n); s=(w/im.shape[1] if w else h/im.shape[0])*pp; a=im.copy(); a[...,:3]*=a[...,3:]; a=cv2.resize(a,(max(2,round(im.shape[1]*s)),max(2,round(im.shape[0]*s))),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC); a=np.clip(a,0,1); a[...,:3]/=np.maximum(a[...,3:],1e-4); p=int(.8*pp); m=np.pad(a[...,3],p); place(cv,K.shadow_of(m,pp,lift,.95),x*pp,y*pp); return place(cv,np.clip(a,0,1),x*pp,y*pp)
SW=4.8; YS=(29.6,41.6); BX=86.
def hide(cv,d,box,c,pp,seed,lift=1.8,fold=None,emboss=None,st_=None,**k):
    """one piece of leather: path d in garment cm, drawn inside box"""
    x0,y0,x1,y1=box; ix,iy=int(x0*pp),int(y0*pp); w,h=int((x1-x0)*pp),int((y1-y0)*pp); vb=(ix/pp,iy/pp,w/pp,h/pp); m=path_mask(d,w,h,viewbox=vb); yy,xx=np.mgrid[0:h,0:w].astype(np.float32)/pp; f=fold(xx+ix/pp,yy+iy/pp) if fold else None
    e=emboss(w,h,vb) if emboss else None; im=K.leather(m,pp,c['hide'],vb[0],vb[1],seed,fold=f,emboss=e,edgehex=c['edge'],**k); over(cv,K.shadow_of(m,pp,lift,.9),ix,iy); over(cv,im,ix,iy)
    if st_: s=K.stitches(f'M0 0',c['hthread'],w,h,pp) if False else T.running_stitch([np.asarray(q,float)-np.array([vb[0],vb[1]]) for q in st_],c['hthread'],w,h,pp,stitch_mm=4.2,gap_mm=1.5,thread_mm=.95,strands=1,material='cotton',wander=.3); over(cv,s,ix,iy)
    return cv
def seg(x0,y0,x1,y1): n=max(2,int(abs(x1-x0)+abs(y1-y0))); return np.stack([np.linspace(x0,x1,n),np.linspace(y0,y1,n)],1)
def strap_fold(cx,amp=.10):
    return lambda X,Y: amp*np.exp(-((X-cx)/1.1)**2)-.05*np.exp(-((X-cx-1.8+.12*np.sin(Y*2))/.16)**2)-.035*np.exp(-((X-cx+2.3-.1*np.sin(Y*3))/.13)**2)
def front_straps(cv,c,pp):
    h=SW/2
    for i,y in enumerate(YS):
        # buckle side: folded back on itself and sewn
        x=BX+1.5; hide(cv,f'M118 {y-h} H{x+.4} Q{x} {y-h} {x} {y-h+.4} V{y+h-.4} Q{x} {y+h} {x+.4} {y+h} H118Z',(BX-1,y-4,118,y+4),c,pp,11+i,st_=[seg(BX+3.4,y-h+.62,118,y-h+.62),seg(BX+3.4,y+h-.62,118,y+h-.62)])
        # long end
        tip=BX+19.5; d=f'M42 {y-h} H{tip-2.2} Q{tip-.6} {y-h+.3} {tip} {y} Q{tip-.6} {y+h-.3} {tip-2.2} {y+h} H42Z'
        holes=[BX+1.25+k*3.0 for k in range(-3,5)]; hf=strap_fold(BX-2.2)
        def fold(X,Y,hf=hf,holes=holes,y=y):
            f=hf(X,Y)+.10*np.exp(-((X-BX+.2)/2.2)**2)
            for q in holes: r=np.hypot(X-q,Y-y); f=f-.25*smoothstep(.26,.16,r)+.03*np.exp(-((r-.34)/.08)**2)
            return f
        hide(cv,d,(42,y-4,tip+1.2,y+4),c,pp,21+i,fold=fold,st_=[seg(42,y-h+.62,tip-2.6,y-h+.62),seg(42,y+h-.62,tip-2.6,y+h-.62)])
        for q in holes: r=path_mask(f'M{q-.19} {y}a.19 .19 0 1 0 .38 0a.19 .19 0 1 0 -.38 0Z',int(1.2*pp),int(1.2*pp),viewbox=(q-.6,y-.6,int(1.2*pp)/pp,int(1.2*pp)/pp)); place(cv,ink(r*.92,'#120906'),q*pp,y*pp)
        for q in (BX+7.6,BX+11.75): hide(cv,f'M{q-.65} {y-h-.42} h1.3 q.2 0 .2 .2 v{SW+.44} q0 .2 -.2 .2 h-1.3 q-.2 0 -.2 -.2 v{-SW-.44} q0 -.2 .2 -.2Z',(q-2,y-4,q+2,y+4),c,pp,31+i,crease=.24,edge=.3,thick=.34,lift=2.4)
        metal(cv,'buckle',BX+.1,y,pp,h=6.35)
    return cv
def plate(cv,c,pp):
    x,y=94.4,18.4; w,h=14.4,6.4; a,b=w/2,h/2; d=f'M{x-a+1} {y-b} H{x+a-1} Q{x+a} {y-b} {x+a} {y-b+1} V{y+b-1} Q{x+a} {y+b} {x+a-1} {y+b} H{x-a+1} Q{x-a} {y+b} {x-a} {y+b-1} V{y-b+1} Q{x-a} {y-b} {x-a+1} {y-b}Z'; i=.68
    hide(cv,d,(x-a-1,y-b-1,x+a+1,y+b+1),c,pp,41,st_=[np.vstack([seg(x-a+i+.4,y-b+i,x+a-i-.4,y-b+i),seg(x+a-i,y-b+i+.4,x+a-i,y+b-i-.4),seg(x+a-i-.4,y+b-i,x-a+i+.4,y+b-i),seg(x-a+i,y+b-i-.4,x-a+i,y-b+i+.4),seg(x-a+i+.4,y-b+i,x-a+i+1.6,y-b+i)])]); return metal(cv,'plate',x,y,pp,w=11.4,lift=1.6)
def back(cv,c,pp):
    h=SW/2; my=(YS[0]+YS[1])/2
    for i,y in enumerate(YS): hide(cv,f'M42 {y-h} H118 V{y+h} H42Z',(42,y-4,118,y+4),c,pp,51+i,st_=[seg(42,y-h+.62,118,y-h+.62),seg(42,y+h-.62,118,y+h-.62)])
    # saddler's pad, twelve-sided, stretched to hold both straps; ring at the top for the rope
    hide(cv,f'M{CX-1.9} {my-18.4} h3.8 v7 h-3.8Z',(CX-4,my-20,CX+4,my-9),c,pp,61,thick=.3); metal(cv,'ring',CX,my-18.8,pp,w=5.6)
    hide(cv,f'M{CX-1.9} {my-17.7} h3.8 v7 h-3.8Z',(CX-4,my-19.5,CX+4,my-9),c,pp,62,thick=.3)
    P=[(14.6*math.sin(math.radians(k*30+15)),-14.1*math.cos(math.radians(k*30+15))) for k in range(12)]; d='M'+' L'.join(f'{CX+a:.2f} {my+b:.2f}' for a,b in P)+'Z'
    def rnd(k): 
        q=[]; n=len(P)
        for j in range(n): a,b=np.array(P[j])*k,np.array(P[(j+1)%n])*k; q+= [a+(b-a)*t for t in np.linspace(.06,.94,10)]
        q.append(q[0]); return np.array(q)+[CX,my]
    num=LT.numerals('12',14.0,width=.60,stroke=.24,gap=.12).at(CX,my)
    def emb(w,hh,vb): return path_mask(num.d,w,hh,viewbox=vb,rule='evenodd')
    dome=lambda X,Y: .30*np.sqrt(np.clip(1-((X-CX)/15)**2-((Y-my)/14)**2,0,1))
    hide(cv,d,(CX-16.5,my-16,CX+16.5,my+16),c,pp,71,lift=3.2,fold=dome,emboss=emb,thick=.42,edge=.34,crease=.5,st_=[rnd(.915),rnd(.865)])
    # blocked in gold leaf, worn where a rope has rubbed it
    x0,y0,w,hh=CX-10,my-9,int(20*pp),int(18*pp); vb=(int(x0*pp)/pp,int(y0*pp)/pp,w/pp,hh/pp); m=path_mask(LT.grow_shape(num,-.09).d,w,hh,viewbox=vb); yy,xx=np.mgrid[0:hh,0:w].astype(np.float32)/pp; n=K.fbm(xx+3,yy+3,.9,8,5); p=K.fbm(xx+3,yy+3,.10,9,2); wear=1-.75*smoothstep(.60,.72,n*.35+K.fbm(xx+3,yy+3,.05,15,2)*.65)*smoothstep(.45,.62,n)-.5*np.exp(-(cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5)/pp/.05)**2)*smoothstep(.5,.6,p); g=ramp(np.clip(.25+.5*K.fbm(xx+20,yy*1.4,5.,12,3)+.35*(1-yy/18)+(p-.5)*.18,0,1),['#7a5420','#c99a45','#f0d48c','#fff2c8']); g=g[...,:3] if g.ndim==3 else g
    e=blur(m,.05*pp); gy,gx=np.gradient(e); lit=np.clip((gx*.45+gy*.58)*pp*.10,-.4,.4)[...,None]; over(cv,np.dstack([np.clip(g+lit,0,1),m*np.clip(wear,0,1)*.97]).astype(np.float32),int(x0*pp),int(y0*pp))
    for a,b in ((-12.05,0),(12.05,0)): pass
    return cv
def face_edge(panel):
    P=np.array(st.spec(G)['outline'][panel]); x=P[:,0]; s=1 if panel=='hoodR' else -1; ys=np.linspace(P[:,1].min()+.2,P[:,1].max()-.4,60); o=[]
    for y in ys:
        q=[]; n=len(P)
        for i in range(n):
            a,b=P[i],P[(i+1)%n]
            if (a[1]-y)*(b[1]-y)<=0 and a[1]!=b[1]: q.append(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]))
        o.append((min(q) if s>0 else max(q),y))
    return np.array(o),s
def art(panel,c,pp):
    W,H=st.size(G,panel,pp); cv=st.canvas(G,panel,pp)
    if panel in ('hoodR','hoodL'):
        r=np.zeros((H,W),np.uint8); E,s=face_edge(panel); x0=E[-1,0]; cv[...,:3]=R.cloth(W,H,pp,r,[[1,0,-x0-s*7.2,0,1,-29.]],c['check']); cv[...,3]=1
        yy,xx=np.mgrid[0:H,0:W].astype(np.float32)/pp; e=np.interp(yy[:,0],E[:,1],E[:,0])[:,None]; d=(xx-e)*s; m=smoothstep(3.3+.5/pp,3.3-.5/pp,d); sh=np.exp(-np.maximum(d-3.3,0)/.22)*(1-m)*.42; over(cv,ink(sh.astype(np.float32),'#0a0806')); tape(cv,m.astype(np.float32),c,pp,35*s)
        return over(cv,T.running_stitch([E+[s*2.75,0],E+[s*.75,0]],c['thread'],W,H,pp,stitch_mm=3.4,gap_mm=1.2,thread_mm=.8,strands=1,wander=.3))
    r=regions(panel,pp); cv[...,:3]=R.cloth(W,H,pp,r,maps(),c['check']); cv[...,3]=(r<255)
    body=(1-smoothstep(.4,.6,blur(st.zone(G,panel,'sleeves',pp),.25*pp))).astype(np.float32); B=blank(W,H)
    if panel=='front': front_straps(B,c,pp)
    else: back(B,c,pp)
    B[...,3]*=body; over(cv,B)
    if panel=='front': plate(cv,c,pp)
    # binding: hem and cuffs
    v=[(65.4,None)]; yy,xx=np.mgrid[0:H,0:W].astype(np.float32)/pp; m=smoothstep(65.4-.5/pp,65.4+.5/pp,yy)*body; ds=65.4-yy; over(cv,ink((np.exp(-np.maximum(ds,0)/.22)*(1-m)*body*.42*(ds<3)).astype(np.float32),'#0a0806')); tape(cv,m,c,pp,35)
    P=[seg(44,66.1,116,66.1),seg(44,71.0,116,71.0)]
    for sx,cx in ((1,6.2),(-1,153.8)):
        al=((xx-cx)*-SA*sx+(yy-58.1)*CA); m2=smoothstep(CUFF-.5/pp,CUFF+.5/pp,al)*(xx<CX if sx>0 else xx>=CX); d=CUFF-al; over(cv,ink((np.exp(-np.maximum(d,0)/.22)*(1-m2)*(d<3)*(xx<CX if sx>0 else xx>=CX)*.42).astype(np.float32),'#0a0806')); tape(cv,m2.astype(np.float32),c,pp,-13 if sx>0 else 83)
        for q in (CUFF+.65,2.6): o=np.array([cx-SA*sx*q,58.1+CA*q]); e=np.array([CA*sx,SA]); P.append(np.stack([o+e*t for t in np.linspace(-9.5,9.5,30)]))
    sew(cv,P,c['thread'],pp); cv[...,3]*=(r<255); return cv
CUFF=-4.4

import hashlib,glob; _SRC=''.join(open(f).read() for f in sorted(glob.glob(HERE+'/*.py')))     # read once, with the code that draws
_draw=art
def art(panel,c,pp):
    """catalogue sizes are drawn once and kept"""
    if pp>26: return _draw(panel,c,pp)
    k=hashlib.md5((_SRC+repr(sorted(c.items(),key=str))+panel+f'{pp:g}').encode()).hexdigest()[:14]; f=f"{HERE}/cache/done_{panel}_{c['lat']}_{pp:g}_{k}.png"
    if os.path.exists(f): return load(f)
    a=_draw(panel,c,pp)
    if a is None: return None
    for o in glob.glob(f"{HERE}/cache/done_{panel}_{c['lat']}_{pp:g}_*.png"): os.remove(o)
    b=(np.clip(a,0,1)*255+.5).astype(np.uint8); cv2.imwrite(f,cv2.cvtColor(b,cv2.COLOR_RGBA2BGRA),[cv2.IMWRITE_PNG_COMPRESSION,1]); return np.asarray(a,np.float32)
