import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *
from atelier import lettering as L, thread as T
import studio as st, numpy as np, pickle, functools
import cf_flag as FL, cf_cloth as C
G='cotton-shorts'
META=dict(id='cotton-shorts-18', garment=G, hour='18', name='Code Flags',
  line='Eight real signal flags, two legs, one name. If you can read them, you are already on the boat.',
  story='M, E, R, I down one leg and D, I, A, N down the other, in the international code that ships still use. Each flag is pieced from cotton bunting, lap-seamed, toggled to its halyard and flying in the same light breeze. Turn round for the signal nobody has to look up.',
  technique='Photographic water-based print of pieced cotton bunting on garment-dyed twill; or real pieced bunting, lap-seamed and tacked at the hoist. Tape on the back: herringbone cotton with satin-stitched letters, sewn on.',
  print='Front: a four-flag hoist on each leg, each flag 17 x 10.2 cm, from 1.5 cm under the waistband to 1 cm above the hem. Back: one 19 x 2.6 cm tape on the wearer\'s right hip.',
  colors=[   # flags = white, blue, red, yellow, black, tabling
    dict(lat='66N', name='Regatta White', garment='#e9eeee', trim='#dfe6e7', cord='#143a86', swatch=['#143a86','#c9202b','#f3bb1c'], flags=['#fdfcf6','#143a86','#c9202b','#f3bb1c','#15161a','#d9d2bd'], rope=('#6d6a60','#d8cfb6','#fffaf0'), tape='#143a86', ink='#fdfcf6', sew='#fdfcf6', shade='#2a3a4a', sh=.75),
    dict(lat='23N', name='Sun Bleached',  garment='#e2cfa6', trim='#d8c294', cord='#f6eed9', swatch=['#5c86a3','#d8694c','#f0c867'], flags=['#fbf4e2','#5c86a3','#d8694c','#f0c867','#4b4038','#efe2c3'], rope=('#7d6a48','#f2e6c8','#ffffff'), tape='#d8694c', ink='#fbf4e2', sew='#fbf4e2', shade='#5a4120', sh=.8),
    dict(lat='0',   name='Man Overboard', garment='#ff4a12', trim='#f03e08', cord='#ffffff', swatch=['#1a22c8','#ff5fae','#ffe11f'], flags=['#ffffff','#1a22c8','#ff5fae','#ffe11f','#12123a','#ffffff'], rope=('#1b2060','#e9ecff','#ffffff'), tape='#1a22c8', ink='#ffffff', sew='#ffe11f', shade='#5a0c00', sh=.9),
    dict(lat='23S', name='Low Tide',      garment='#4c4a30', trim='#3f3e27', cord='#d9c79a', swatch=['#3e6f73','#b4512b','#d8a13a'], flags=['#ecdfc0','#3e6f73','#b4512b','#d8a13a','#231d15','#d9c79a'], rope=('#6b5836','#d9c79a','#f7ecd0'), tape='#b4512b', ink='#ecdfc0', sew='#ecdfc0', shade='#12120a', sh=1.),
    dict(lat='66S', name='Night Watch',   garment='#0f1218', trim='#0b0d12', cord='#f0ede2', swatch=['#f0ede2','#5d6b7d','#ff4a1c'], flags=['#f3f0e6','#46566b','#ff4a1c','#cfd3d2','#0b0c10','#aab0b4'], rope=('#6f7478','#dcdcd4','#ffffff'), tape='#f0ede2', ink='#0f1218', sew='#ff4a1c', shade='#000000', sh=1.)])
W,H,PITCH,TOP=17.,10.2,10.95,7.35
HOIST=[('MERI',10.4),('DIAN',54.0)]
WIND={0:(1.0,8.6,.4,.30,.35),1:(1.1,9.4,2.2,.42,.55),2:(.95,7.8,3.6,.25,.40),3:(1.15,9.0,5.2,.38,.65),4:(1.05,8.2,1.3,.36,.40),5:(1.0,9.6,4.4,.28,.60),6:(1.1,8.8,2.9,.44,.35),7:(1.05,9.2,.2,.33,.55)}
def passes(i,l,pp):
    a,lam,ph,sl,sag=WIND[i]; F=FL.Flag(W,H,amp=a,lam=lam,ph=ph,slant=sl,sag=sag,seed=i+1); return FL.render(l,F,pp)
def flags(pp):
    f=f'{HERE}/cache/flags_{pp:g}.pkl'; src=max(os.path.getmtime(f'{HERE}/{k}.py') for k in ('cf_flag','art'))
    if os.path.exists(f) and os.path.getmtime(f)>src: return pickle.load(open(f,'rb'))
    ss=2 if pp<50 else 1; out=[]
    for i,(l,(x,y)) in enumerate((l,(X,TOP+k*PITCH)) for t,X in HOIST for k,l in enumerate(t)):
        p=passes(i,l,pp*ss); p={k:p[k] for k in('role','L','a','st','pad')}; p.update(L=p['L'].astype(np.float16),a=(p['a']*255).astype(np.uint8),st=(p['st']*255).astype(np.uint8)); out.append((l,x,y,ss,p))
    if pp<=40: pickle.dump(out,open(f,'wb'))
    return out
def rig(pp):
    """halyard, eyes and toggles as lit height fields: list of (role, tone, gloss, mask, shadow, x, y)"""
    out=[]; r=.30
    def add(role,z,m,box,sh=.5,gr=0): t,g=C.lit(z,m,pp,gr); out.append((role,t,g,m,C.drop(m,pp,.14,.12,.16,sh),box[0],box[1]))
    for _,X in HOIST:
        c=C.spline([(X-.30,5.2),(X-.36,16),(X-.24,28),(X-.36,40),(X-.28,54)],90); b=(X-1.5,4.6,X+1.2,54.6); z,m,_,_=C.tube(c,r,b,pp,twist=.62); add('rope',z,m,b)
    return out
def toggles(pp):
    out=[]
    def add(role,z,m,box,sh=.6): t,g=C.lit(z,m,pp,0); out.append((role,t,g,m,C.drop(m,pp,.12,.10,.16,sh),box[0],box[1]))
    for _,X in HOIST:
        for k in range(4):
            for y,kind in ((TOP+k*PITCH+.55,0),(TOP+k*PITCH+H-.5,1)):
                x=X+.55; b=(x-2.2,y-1.6,x+1.8,y+1.6)
                a=np.linspace(0,2*np.pi,60); c=np.stack([x-.45+.62*np.cos(a),y+.34*np.sin(a)],1); z,m,_,_=C.tube(c,.13,b,pp,twist=.3); add('rope',z,m,b)   # lashing through the tabling
                if not kind:      # turned wooden toggle, waisted where the line grips it
                    Xx,Yy=np.meshgrid(b[0]+(np.arange(z.shape[1])+.5)/pp,b[1]+(np.arange(z.shape[0])+.5)/pp); q=np.radians(-16); s=(Xx-x+.45)*np.cos(q)+(Yy-y)*np.sin(q); t=-(Xx-x+.45)*np.sin(q)+(Yy-y)*np.cos(q); hl=1.02; rad=.30*np.sqrt(np.clip(1-(np.abs(s)/hl)**3.2,0,1))-.075*np.exp(-(s/.13)**2); d=rad-np.abs(t); m=np.clip(d*pp+.5,0,1)*(np.abs(s)<hl); z=np.sqrt(np.clip(rad**2-t**2,0,None)); add('wood',z.astype(np.float32),m.astype(np.float32),b)
                    c=np.stack([x-.45+np.array([-.02,.03,.06]),y+np.array([-.33,0,.33])],1); z,m,_,_=C.tube(C.spline(c,12),.10,b,pp); add('rope',z,m,b,.3)
    return out
def put(cv,items,c,pp):
    for role,t,g,m,s,x,y in items:
        x,y=int(round(x*pp)),int(round(y*pp)); cv=over(cv,ink(s*c['sh'],c['shade']),x,y); cv=over(cv,C.colour(t,g,m,c[role],.55),x,y)
    return cv
def front(c,pp):
    cv=st.canvas(G,'front',pp); cv=put(cv,rig(pp),c,pp)
    for l,x,y,ss,p in flags(pp):
        q=dict(role=p['role'],L=p['L'].astype(np.float32),a=p['a'].astype(np.float32)/255,st=p['st'].astype(np.float32)/255); a=FL.dye(q,c['flags'],None)
        if ss>1: h,w=a.shape[:2]; al=a[...,3:]; a=np.dstack([a[...,:3]*al,al]); a=cv2.resize(a,(int(round(w/ss)),int(round(h/ss))),interpolation=cv2.INTER_AREA); a[...,:3]=np.clip(a[...,:3]/np.maximum(a[...,3:],1e-4),0,1)
        X,Y=int(round((x-p['pad'])*pp)),int(round((y-p['pad'])*pp)); far=np.linspace(0,1,a.shape[1],dtype=np.float32)[None]      # the fly stands off the cloth, so its shadow is softer and further away
        s1=C.drop(a[...,3],pp,.22,.18,.28,.5); s2=C.drop(a[...,3],pp,.75,.75,1.05,.42); cv=over(cv,ink((s1*(1-far)+s2*far)*c['sh'],c['shade']),X,Y); cv=over(cv,a,X,Y)
    return put(cv,toggles(pp),c,pp)
def back(c,pp):
    cv=st.canvas(G,'back',pp); w,h=21,5; box=(0,0,w,h); from shapely.geometry import box as B; from shapely import affinity as AF
    rot=lambda g:AF.rotate(g,-3,origin=(w/2,h/2)); R=lambda g:L.raster(L.shape(rot(g)),pp,box=box); m=R(B(1,1.2,20,3.8)); t=T.twill(m,c['tape'],pp,yarn_mm=.36,kind='herringbone')
    o=L.outline('SIGNAL: WE ARE AT LUNCH','BarlowCondensed',700,2,.06,optical=.4).fit(w=16.2).at(w/2,h/2); t=over(t,T.satin(R(o.geom),c['ink'],pp,thread_mm=.32,raise_mm=.6))
    def ln(p): p=np.array(p,float)-[w/2,h/2]; q=np.radians(-3); return np.stack([p[:,0]*np.cos(q)-p[:,1]*np.sin(q)+w/2,p[:,0]*np.sin(q)+p[:,1]*np.cos(q)+h/2],1)
    t=over(t,T.running_stitch([ln([(1.3,1.45),(19.7,1.45),(19.7,3.55),(1.3,3.55),(1.3,1.45)])],c['sew'],int(round(w*pp)),int(round(h*pp)),pp,stitch_mm=2.4,gap_mm=.9,thread_mm=.45,strands=1,wander=.15))
    s=C.drop(m,pp,.12,.08,.12,.5); x,y=int(47*pp),int(11.2*pp); cv=over(cv,ink(s*c['sh'],c['shade']),x,y); return over(cv,t,x,y)
def art(panel,c,pp):
    c=dict(c); c.setdefault('wood',('#5a3515','#b9793a','#f0c080')); return kept(panel,c,pp,front if panel=='front' else back)
def kept(panel,c,pp,fn):
    """finished previews are kept, print sizes are always drawn fresh"""
    import hashlib; src=''.join(open(f'{HERE}/{k}.py').read() for k in ('cf_flag','cf_cloth')) + open(f'{HERE}/art.py').read().split('swatch',1)[0]+open(f'{HERE}/art.py').read().split("\nW,H,PITCH",1)[1]; f=f"{HERE}/cache/art_{panel}_{c['lat']}_{pp:g}_{hashlib.md5((src+repr(sorted(c.items()))).encode()).hexdigest()[:8]}.npz"
    if pp<=30 and os.path.exists(f): return np.load(f)['a'].astype(np.float32)/255
    a=fn(c,pp)
    if pp<=30:
        import glob; [os.remove(q) for q in glob.glob(f"{HERE}/cache/art_{panel}_{c['lat']}_{pp:g}_*.npz")]; np.savez_compressed(f,a=(np.clip(a,0,1)*255+.5).astype(np.uint8))
    return a
