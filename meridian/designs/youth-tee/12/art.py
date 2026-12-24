import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *; from atelier import lettering as L; import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='garg12_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
g=_mod('garg'); G='youth-tee'; CX=42.; K=.93                    # K: design space to garment cm
def ks(stone,shade,light,skin,tongue,eye,steel,dial,ledge,ledge2,tooth,letter,ink): return dict(flat={1:stone,2:shade,3:light,4:skin,5:tongue,6:eye,7:steel,8:dial,9:ink,10:ledge,11:ledge2,12:tooth},letter=letter,ink=ink)
META=dict(id='youth-tee-12',garment=G,hour='12',name='Gargoyle Club',
  line='A gargoyle on the night shift, in a watch four sizes too big. He is taking it very seriously.',
  story="Every cathedral has one who never goes home. Ours has an underbite, one chipped ear, dog feet and a grown man's watch, and he has not looked away from it since midnight. On the back he naps at noon, eyes shut, mid shift.",
  technique='Drawn in brush and burin line, seven-colour water-based screen print with a black key plate; highlights and lettering in raised puff ink you can feel.',
  print='Front: 37 x 46 cm, centred, top edge 3 cm below the collar seam. Back: 16 cm wide, centred, 6 cm below the collar seam.',
  hero='front',lead=2,crop=('front',34.,22.),
  colors=[dict(lat='66N',name='Frost Watch',garment='#e2eaee',swatch=['#13233c','#9dbdd0','#ff4d6d','#ffd23e'],**ks('#a6c4d5','#6b92ac','#d9e7ee','#ff9fae','#ff4d6d','#ffd23e','#c8d4db','#ffffff','#c5d1d7','#93a7b2','#ffffff','#13233c','#13233c')),
          dict(lat='23N',name='Terracotta',garment='#f0dfb8',swatch=['#2b120c','#d8764a','#58b79a','#fff6df'],**ks('#dd7f52','#ab4e2f','#f0b88a','#f6b9a0','#c4203a','#7fd6b8','#d3c7b0','#fff9e8','#e0b384','#bd8752','#fff6df','#2b120c','#2b120c')),
          dict(lat='0',name='Grape on Tangerine',garment='#ff6a1a',swatch=['#1d0c40','#8d62f2','#d9ff3e','#ff3f86'],**ks('#9a72f7','#6237c4','#c6b0ff','#ff9ec4','#ff2f78','#d9ff3e','#cfd6ea','#fffbe6','#ffd9a8','#f0a25c','#fffbe6','#1d0c40','#1d0c40')),
          dict(lat='23S',name='Moss and Bone',garment='#3d4a2b',swatch=['#efe2bd','#c8bea2','#e2553c','#ffb52e'],**ks('#cbc1a5','#918868','#e9e0c6','#d98a72','#e2482e','#ffb52e','#b9bdb4','#fbf3dc','#a39c78','#777354','#fbf3dc','#f1e4bf','#14180e')),
          dict(lat='66S',name='Night Shift',garment='#121215',swatch=['#eef1f4','#8b95a1','#b9ff4d','#ff3b3b'],**ks('#949eaa','#59626e','#c3cad1','#a3646a','#ff3b3b','#b9ff4d','#d5dbe0','#f6f8f9','#69717d','#454b55','#f3f5f7','#eef1f4','#08080a'))])
@functools.lru_cache(4)
def plates(what,q):
    """the separations: flat-colour map, key plate, puff plate, lettering"""
    q=max(q,40.); key=hashlib.md5(open(f'{HERE}/garg.py').read().encode()).hexdigest()[:10]; f=f'{HERE}/cache/{what}_{q:.0f}_{key}.npz'
    if q<=44:
        q=44.
        f=f'{HERE}/cache/{what}_44_{key}.npz'
        if os.path.exists(f): z=np.load(f); return z['col'],z['a'].astype(np.float32)/255,z['ink'].astype(np.float32)/255,z['puff'].astype(np.float32)/255,z['let'].astype(np.float32)/255
    if what=='front': S=g.draw(q); let=g.lettering(S,49.5)
    else:
        S=g.nap(q); let=np.zeros((S.h,S.w),np.float32)
        for i,t in enumerate(('we watch all night','we nap at noon')): o=L.outline(t,'GrenzeGotisch',800,5,tracking=.02).fit(w=36 if i==0 else 31.).at(20,32.4+i*5.6); m=L.raster(o,q,box=(0,0,40,41)); let=np.maximum(let,m if m.shape==let.shape else cv2.resize(m,(S.w,S.h)))
    let=let*(1-S.a)
    if q==44: b=lambda x:(x*255).round().astype(np.uint8); np.savez_compressed(f,col=S.col,a=b(S.a),ink=b(S.ink),puff=b(S.puff),let=b(let))
    return S.col,S.a,S.ink,S.puff,let
def plate(what,c,k,pp):
    col,a,ink_,puff,let=plates(what,round(pp*k,3)); ink_,puff=(ink_*a,puff*a) if what=='nap' else (ink_,puff); lut=np.zeros((14,3),np.float32)
    for i,h in c['flat'].items(): lut[i]=hex2rgb(h)
    im=lut[np.minimum(col,13)]; i=ink_[...,None]; im=im*(1-i)+hex2rgb(c['ink'])*i
    q=col.shape[1]/40.
    def puffed(m,hx,base):                                          # raised ink: rounded, catches light top left
        z=np.minimum(blur(m,.10*q),1); gy,gx=np.gradient(z*q*.20); s=np.clip(1-(gx*.5+gy*.6)*-1*0-(gx*-.5+gy*-.6)*.55*-1,0,2); l=np.clip(1+.38*(gx*.6+gy*.7),.70,1.12)[...,None]; return base*(1-m[...,None])+np.clip(hex2rgb(hx)*l,0,1)*m[...,None]
    im=puffed(puff,'#ffffff',im); A=np.maximum(np.maximum(a,ink_),puff); im=np.where((let>A)[...,None],puffed(let,c['letter'],np.broadcast_to(hex2rgb(c['letter']),im.shape)),im); A=np.maximum(A,let)
    w,h=int(round(40*k*pp)),int(round(col.shape[0]/q*k*pp)); p=np.dstack([im*A[...,None],A]).astype(np.float32); p=cv2.resize(p,(w,h),interpolation=cv2.INTER_AREA); al=p[...,3:]; return np.concatenate([np.where(al>1e-3,p[...,:3]/np.maximum(al,1e-3),0),al],-1).clip(0,1).astype(np.float32)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel=='front': return place(cv,plate('front',c,K,pp),CX*pp,(14.2+25*K)*pp)
    if panel=='back': return place(cv,plate('nap',c,.40,pp),CX*pp,17.4*pp)
