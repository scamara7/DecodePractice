import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
from atelier.ink import rubber_stamp
from atelier import lettering as L
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='customs18_'+n; sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
S=_mod('stamps'); G='walking-tee'; PR=72                    # stamps are inked once at PR px/cm and kept
META=dict(id='walking-tee-18', garment=G, hour='18', name='Customs',
  line='A passport full of countries that only exist at lunchtime. Every stamp says 12:00.',
  story='Twenty-five border posts that cannot be found on a map: the High Noon Frontier, the Island of Second Thoughts, a republic run entirely by lunch. Each stamp was drawn from scratch and hit by a different bored hand, so some are crooked, some are half dry and one was stamped twice.',
  technique='Four-colour water-based screen print with overprinting inks (white discharge base on the dark cloths). Every stamp has its own pressure, ink starvation and squeeze-out ring.',
  print='All-over, front, back and both sleeves, 25 stamps from 5 to 39 cm plus one line of ballpoint. Heavy at the right shoulder and the opposite hip, bare between; the 39 cm visa sits on the back.',
  hero='front', lead=1, crop=('front',40.,24.),
  colors=[
   dict(lat='66N',name='Air Mail',garment='#e4ebee',swatch=['#1f3f9e','#d0283a','#2a7f86'],inks=['#1c3c9c','#cf2437','#16707c','#20283e','#20283e'],mode='mul'),
   dict(lat='23N',name='Passport Paper',garment='#ecd9b0',swatch=['#5a2f8c','#0f5a3c','#b81f2e','#1b2440'],inks=['#48208a','#0b5236','#b5142a','#1a2344','#1a2344'],mode='mul'),
   dict(lat='0',name='Diplomatic Bag',garment='#e8542a',swatch=['#fff1d2','#160b4c'],inks=['#fff1d2','#160b4c','#160b4c','#fff1d2','#160b4c'],mode='mix'),
   dict(lat='23S',name='Overland',garment='#26443a',swatch=['#f0b7a0','#e6d79a','#8fd0b4'],inks=['#f2b5a4','#ead88f','#84cdb2','#f5ecd6','#ffffff'],mode='over'),
   dict(lat='66S',name='Night Border',garment='#131318',swatch=['#b79cff','#ff5a4e','#f3eee0','#52c79a'],inks=['#ad92ff','#ff574a','#4fc896','#f1ecdf','#ffffff'],mode='over')])
# name, x, y (cm on the panel), rotation, scale, ink index, pressure, tilt, seed
FRONT=[('daylight',56.2,35.6,12,1.16,1,.74,.7,6),('frontier',43.6,25.4,-14,1.5,0,.70,.75,1),('late',39.6,39.8,8,1.3,2,.78,.7,2),('dog',61.0,20.6,21,1.12,3,.72,.6,4),
       ('bar',17.6,27.0,-36,1.12,1,.74,.7,3),('heart',10.4,38.0,40,.9,2,.72,.7,5),('ferry',25.4,11.8,-30,.9,3,.7,.8,8),
       ('diamond',81.0,62.6,8,1.0,3,.7,.8,15),
       ('seen',34.0,62.6,-19,1.0,3,.7,.5,7),
       ('shadow',57.6,53.6,11,1.36,0,.8,.6,9),('lunch',53.4,72.0,-7,1.36,1,.8,.6,10),('unlikely',77.2,74.8,-12,1.1,2,.74,.8,12),('oneway',80.5,47.2,-19,1.1,2,.76,.7,11),
       ('window',89.5,31.4,-32,1.15,0,.74,.7,13)]
BACK=[('island',33.2,52.6,-17,1.36,1,.76,.7,23),('visa',49.2,31.4,-8,1.27,0,.70,.75,21),('overstayed',50.0,49.8,6,1.12,2,.82,.55,22),('note',55.6,37.6,-14,1.3,4,.86,.2,33),
      ('closed',22.0,14.8,-35,.95,3,.74,.8,24),('suitcase',14.0,31.5,-42,1.05,2,.72,.7,25),('siesta',90.5,31.8,38,1.05,3,.72,.7,27),
      ('charmed',30.4,66.2,14,1.0,2,.74,.8,14),('pass_',37.6,75.0,-7,1.25,3,.74,.7,30),
      ('transit',82.6,14.6,33,1.05,0,.72,.8,31),
      ('cross',76.8,68.4,12,1.2,1,.74,.7,28),('surprise',84.0,54.8,-14,1.0,3,.7,.8,29)]
@functools.lru_cache(64)
def inked(n,press,tilt,seed):
    """alpha and density of one impression, once, at print size; cached on disk"""
    f=f'{HERE}/cache/{n}_{seed}.png'; key=hashlib.md5((open(f'{HERE}/stamps.py').read()+f'{n}{press}{tilt}{seed}v6').encode()).hexdigest()[:10]; k=f.replace('.png','_'+key+'.png')
    if os.path.exists(k): return cv2.imread(k,-1)[...,:2].astype(np.float32)/255
    g=S.ALL[n](); b=g.bounds; m=L.raster(L.shape(g),PR,(b[0]-.6,b[1]-.6,b[2]+.6,b[3]+.6)); H,W=m.shape; y,x=np.mgrid[0:H,0:W].astype(np.float32)/PR; r=np.random.default_rng(seed)
    a=rubber_stamp(m,PR,'#808080',pressure=press,ink=.74,tilt=tilt,ghost=.16 if seed%3==1 else 0,seed=seed)
    al=a[...,3]; den=a[...,:3].mean(-1); 
    # a tired pad: one side goes dry, and a thumb-sized miss where the cloth was creased
    th=r.uniform(0,6.28); d=((x-W/PR/2)*math.cos(th)/(W/PR)+(y-H/PR/2)*math.sin(th)/(H/PR))*2; dry=smoothstep(.62,1.35,d+noise(W,H,PR*2.2,seed,4)*.5)*.75*tilt; tooth=noise(W,H,PR*.05,seed+3,3); al=al*np.clip(1-dry*(.55+tooth*1.2),0,1)
    if n=='overstayed': M=cv2.getRotationMatrix2D((W*.1,H*.6),-3.2,1); al=np.maximum(al,cv2.warpAffine(al,M,(W,H))*(.16+.45*noise(W,H,PR*1.5,5,4)).clip(0,.42))        # hit twice, crooked
    o=np.zeros((H,W,3),np.uint8); o[...,0]=np.clip(al*255,0,255); o[...,1]=np.clip(den*255,0,255); [os.remove(f'{HERE}/cache/{q}') for q in os.listdir(f'{HERE}/cache') if q.startswith(f'{n}_{seed}_')]; cv2.imwrite(k,o); return o[...,:2].astype(np.float32)/255
def lay(cv,items,c,pp):
    """inks go down one after the other. mul = transparent inks on pale cloth; over = opaque discharge inks; mix = light over dark"""
    H,W=cv.shape[:2]; T=np.ones((H,W,3),np.float32); A=np.zeros((H,W),np.float32); C=np.zeros((H,W,3),np.float32); cloth=hex2rgb(c['garment'])
    for n,x,y,rot,s,i,p,t,seed in items:
        q=inked(n,p,t,seed); k=pp/PR*s; h,w=q.shape[:2]
        if k<.75: h2,w2=max(2,int(round(h*k))),max(2,int(round(w*k))); q=cv2.resize(q,(w2,h2),interpolation=cv2.INTER_AREA); k=w2/w; h,w=h2,w2; k1=1.
        else: k1=k
        a=math.radians(-rot); ca,sa=math.cos(a)*k1,math.sin(a)*k1; M=np.float32([[ca,sa,x*pp-ca*w/2-sa*h/2],[-sa,ca,y*pp+sa*w/2-ca*h/2]]); R=max(w,h)*k1*.75+4; x0,x1=int(max(0,x*pp-R)),int(min(W,x*pp+R)); y0,y1=int(max(0,y*pp-R)),int(min(H,y*pp+R)); M[0,2]-=x0; M[1,2]-=y0
        if x1<=x0 or y1<=y0: continue
        z=cv2.warpAffine(q,M,(x1-x0,y1-y0),flags=cv2.INTER_LINEAR if k1<1.3 else cv2.INTER_CUBIC); al=np.clip(z[...,0],0,1); de=np.clip(z[...,1]/np.maximum(al,.05) if 0 else z[...,1]*2,.4,1.4); col=hex2rgb(c['inks'][i%len(c['inks'])]); 
        sl=(slice(y0,y1),slice(x0,x1))
        if c['mode']=='mul': d=al*np.clip(.74+.30*de,0,1.0); T[sl]*=(1-d[...,None])+d[...,None]*np.clip(col/np.maximum(cloth,.2),0,1)**(.9)
        else:
            op=(.94 if c['mode']=='over' else .93); d=(al*op*np.clip(.6+.4*de,0,1))[...,None]; A0=A[sl][...,None]; An=d+A0*(1-d); 
            cc=col if c['mode']!='over' else np.where(A0>.3,1-(1-col)*(1-C[sl]*.30),col)                      # pale inks brighten slightly where they cross
            C[sl]=np.where(An>1e-4,(cc*d+C[sl]*A0*(1-d))/np.maximum(An,1e-4),0); A[sl]=An[...,0]
    if c['mode']=='mul':                                      # turn the transparent stack into one printable layer
        f=cloth*T; al=np.clip(1-T.min(-1),0,1); al=np.clip(al*1.25,0,1); C=np.where(al[...,None]>1e-3,np.clip((f-cloth*(1-al[...,None]))/np.maximum(al[...,None],1e-3),0,1),0); A=al
    return np.dstack([np.clip(C,0,1),np.clip(A,0,1)]).astype(np.float32)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); return lay(cv,FRONT if panel=='front' else BACK,c,pp)
