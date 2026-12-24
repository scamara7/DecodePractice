import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, functools
lerp=lambda a,b,t:(np.asarray(hex2rgb(a) if isinstance(a,str) else a))*(1-t)+(np.asarray(hex2rgb(b) if isinstance(b,str) else b))*t
G='button-up'
GILT=['#1c0d02','#6b3d0a','#c98d22','#f4cd5e','#fff6cf']
META=dict(id='button-up-12', garment=G, hour='12', name='Gates',
  line='A pair of wrought iron gates across the chest. They open when you unbutton the shirt.',
  story='The placket is the gap between two forged leaves, hung on hinges at the side seams and clasped in the middle by one twelve-sided lock. The lock is a dial and its keyhole is both hands at noon, so undoing the shirt opens it exactly in half. Turn round and you are looking through the railings, down the garden, at where the light is.',
  technique='Full-colour water-based digital print on viscose twill, cut and sewn; gates matched across the placket to within 1 mm; spear tips, bosses and lock rim over-printed in metallic gold.',
  print='Front: both leaves, 57 cm across, from the shoulder to 1 cm above the hem, meeting stiles exactly on the placket, lock centred between the third and fourth buttons. Back: railings side to side, garden path to a vanishing point 38 cm down.',
  hero='front', lead=2, crop=('front',44,37),
  colors=[dict(lat='66N',name='First Snow',garment='#a9bccb',swatch=['#171b22','#ffffff','#c98d22'],iron=['#050609','#161a21','#343b46','#6f7a88','#dfe8f0'],gilt=GILT,shadow=('#44566a',.62),snow=1,tree=['#0f1a24','#2b3f4e','#5c7585','#a4b9c6','#eef5f9'],path='#dfe9f0',joint='#6d8598',sun='#ffffff',haze='#c3d2dd',button='#1b2028'),
          dict(lat='23N',name='Hot Wall',garment='#efc9a0',swatch=['#1a1512','#c98d22','#a4562a'],iron=['#070504','#1a1512','#3b322c','#7c6e63','#f3e6d8'],gilt=GILT,shadow=('#9a4a20',.60),tree=['#1d2412','#3c4a1f','#6c7a31','#a9ac52','#f0e3a0'],path='#f9e2c4',joint='#c08552',sun='#fffdf2',haze='#f1cfa8',button='#1a1512'),
          dict(lat='0',name='Bougainvillea',garment='#e4287c',swatch=['#fff6ea','#0e6b4a','#ffd23a'],iron=['#5a2f4e','#a98aa4','#e2d3dc','#fff8f4','#ffffff'],gilt=['#5a2400','#c06a00','#ffb91c','#ffe26a','#fffbe0'],shadow=('#7a0a48',.70),tree=['#032a20','#0b5238','#17855a','#5cc07a','#e6f7a0'],path='#ff9cc0',joint='#a81058',sun='#fff9d8',haze='#4aa58c',button='#fff6ea'),
          dict(lat='23S',name='Rust and Olive',garment='#4a4a2c',swatch=['#c2622a','#e9b45c','#23240f'],iron=['#1c0803','#5e220b','#a94a1c','#e08a4a','#ffdcae'],gilt=['#241604','#7a5414','#d2a03a','#f6d884','#fff8dc'],shadow=('#15160a',.72),rust=1,tree=['#11140a','#23290f','#3d4619','#7d7a32','#eec46a'],path='#77703f',joint='#25260f',sun='#ffe2a0',haze='#5e5a34',button='#c2622a'),
          dict(lat='66S',name='Locked Up',garment='#0e0f12',swatch=['#dfe4ea','#7b8490','#e0a83a'],iron=['#0a0c10','#3a414b','#8a94a1','#dfe5ec','#ffffff'],gilt=['#1c0d02','#7a480c','#dc9c28','#ffd970','#fffbe0'],shadow=('#000000',.85),tree=['#050608','#0d1114','#1b2226','#46525a','#d5dee4'],path='#20242a',joint='#454d57',sun='#fff3cf',haze='#171a1f',button='#c9d0d8')])
@functools.lru_cache(4)
def master(n): z=np.load(f'{HERE}/cache/{n}.npz'); return z['P'],z['m']
@functools.lru_cache(6)
def layers(n,w,h,mats=3):
    P,m=master(n); q=cv2.INTER_AREA if w<=P.shape[1] else cv2.INTER_CUBIC; R=lambda a:np.clip(cv2.resize(a.astype(np.float32),(w,h),interpolation=q),0,1); al=R(m>0); k=np.maximum(al,1e-3)
    A=np.dstack([R(P[...,i]/np.float32(255)*(m>0))/k if n!='garden' or i in(0,2) else R(P[...,i]/np.float32(255)) for i in range(P.shape[2])]); return A,np.dstack([R(m==i) for i in range(1,6)]),al
stops=lambda p:[(x,y) for x,y in zip((0,.24,.50,.78,1.),p)]
def forged(n,c,pp,w,h):
    P,M,al=layers(n,w,h); g=np.clip(P[...,0]*.92,0,1); sp=np.clip(P[...,1],0,1); t=np.clip(g*.80+sp*.55,0,1); ir=ramp(t**1.06,stops(c['iron']))
    if c.get('rust'):
        r=noise(w,h,1.3*pp,9,5); r2=noise(w,h,.18*pp,12,3); q=np.clip((r-.5)*3.2+.5+(r2-.5)*1.2,0,1)[...,None]; ir=ir*(.62+.38*q)+hex2rgb('#2a1a12')*(1-q)*.30*(.4+t[...,None])
    gi=ramp(np.clip(g*.95+sp*.6,0,1),stops(c['gilt'])); tot=M[...,:3].sum(-1,keepdims=True)+1e-4; rgb=(ir*M[...,:1]+gi*M[...,1:2]+hex2rgb(c['iron'][0])*.5*M[...,2:3])/tot; im=np.dstack([np.clip(rgb,0,1),al]).astype(np.float32)
    mv=lambda a,dx,dy:cv2.warpAffine(a,np.float32([[1,0,dx*pp],[0,1,dy*pp]]),(w,h)); hx,k=c['shadow']; s=1-(1-blur(mv(al,1.15,1.75),.13*pp)*.92)*(1-blur(mv(al,.25,.35),.12*pp)*.55); s=s if n=='front' else blur(mv(al,.10,.12),.10*pp)*.7; out=over(ink(np.clip(s*k,0,1),hx),im)
    if c.get('snow'):      # it settled in the night: on every rail, every curl and every spear, and nowhere else
        nz=noise(w,h,1.1*pp,21,2); sn=np.zeros_like(al)
        for d in np.linspace(.06,.52,8): sn=np.maximum(sn,mv(al,0,-d)*(nz>.28+d*.55))
        top=np.clip(al-mv(al,0,.20),0,1); body=np.clip(blur(np.clip(sn-al*1.,0,1)+top*.9,.07*pp)*2.6-.75,0,1); lo=np.clip(blur(body,.10*pp)-blur(mv(body,0,-.16),.10*pp),-1,1); col=lerp('#ffffff','#8fa9c0',np.clip(-lo*1.5+.02,0,1)[...,None]); out=over(out,np.dstack([col,body]).astype(np.float32))
    return out
def view(c,pp,w,h):
    P,M,al=layers('garden',w,h); y,x=np.mgrid[0:h,0:w].astype(np.float32); x=(x+.5)/pp-33; y=(y+.5)/pp; r=np.hypot(x,(y-35.2)); cv=np.zeros((h,w,4),np.float32); S=hex2rgb(c['sun'])
    gl=np.clip(.95*np.exp(-(r/5.)**2)+.42*np.exp(-(r/13.)**2),0,1); cv=over(cv,np.dstack([np.broadcast_to(S,(h,w,3)),gl*.9]).astype(np.float32))
    on=P[...,3]; far=np.clip((y-38)/43,0,1); pc=hex2rgb(c['path'])*(1-.0)+0; a=np.clip(on*1.25,0,1)*(on>0); cv=over(cv,np.dstack([np.broadcast_to(lerp(S,pc,.75),(h,w,3))*(.86+.14*np.clip(on,0,1))[...,None]*1.0+0*pc,np.clip((on>.02)*(.55+.40*on),0,1)]).astype(np.float32)); cv=over(cv,ink(P[...,1]*.85*np.clip(far*2.6-.08,0,1),c['joint'])); cv=over(cv,ink((on>.02)*np.clip(.95-far*2.0,0,1)*.9,c['sun'])); ax=np.abs(x)
    # the light comes from the far gate, so every tub throws its shadow straight at you
    sh=np.zeros((h,w),np.float32); hx,_=c['shadow']
    for z in (1.22,1.62,2.15,2.85,3.8,5.05,6.7,9.0):
        for sd in (-1,1):
            k=1/z; b=np.array([sd*21.5*k,43.*k]); q=[(b[0]-3.3*k,b[1]),(b[0]+3.3*k,b[1]),((b[0]+5.2*k)*1.75,b[1]*1.75),((b[0]-5.2*k)*1.75,b[1]*1.75)]; m=np.zeros((h,w),np.float32); cv2.fillPoly(m,[np.round((np.array(q)+[33,38.])*pp*16).astype(np.int32)],1.,cv2.LINE_AA,4); sh=np.maximum(sh,blur(m,.16*pp)*np.clip(1.75-((y-38)/np.maximum(43.*k,1e-3)),0,.75)/.75*(y>38+43*k-.4*k))
    cv=over(cv,ink(np.clip(sh*.55,0,1),hx))
    dep=P[...,2][...,None]; g=np.clip(P[...,0],0,1); tc=ramp(g,stops(c['tree'])); tub=ramp(np.clip(g*.85,0,1),stops(c['gilt'] if False else [c['tree'][0],c['joint'],c['path'],c['path'],c['sun']])); tot=M[...,3:5].sum(-1,keepdims=True)+1e-4; tr=(tc*M[...,3:4]+tub*M[...,4:5])/tot; hz=np.clip(1-dep*1.35,0,.86); tr=tr*(1-hz)+(hex2rgb(c['haze'])*.55+S*.45)*hz
    # the far hedge: clipped yew with one tall opening, and noon standing in it
    n=noise(w,h,.10*pp,31,3); hh=(ax<10.2+.12*np.sin(y*9))&(y<39.3)&(y>30.2-1.6*np.exp(-(ax/3.4)**2)*1.6+.10*np.sin(x*11)); hh=blur(hh.astype(np.float32),.035*pp); e=1.9; op=np.where(y<34.2,np.hypot(ax+e,(34.2-y))-e-1.12,ax-1.12); hg=np.clip(.12+.55*(n-.35)+.45*np.exp(-np.clip(op,0,9)/.55)+.20*np.clip((31.6-y)/2,0,1),0,1); hc=lerp(ramp(hg,stops(c['tree'])),c['haze'],.16)
    cv=over(cv,np.dstack([hc,hh*np.clip(op*pp*.8+.5,0,1)]).astype(np.float32)); inn=np.clip(.5-op*pp*.8,0,1)*(y<39.35); cv=over(cv,ink(inn,c['sun'])); cv=over(cv,ink(np.clip(np.exp(-np.clip(op,0,9)/.9)*.55*(1-inn),0,1),c['sun']))
    cv=over(cv,np.dstack([tr,al]).astype(np.float32)); return cv
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel=='front': im=forged('front',c,pp,int(round(64*pp)),int(round(84*pp))); return over(cv,im,int(round(20*pp)),0)
    w,h=int(round(66*pp)),int(round(84*pp)); im=over(view(c,pp,w,h),forged('rail',{**c,'snow':c.get('snow')},pp,w,h)); return place(over(cv,im,int(round(19*pp)),0),brand.noonstitch(1.6,pp),52*pp,8.2*pp)
