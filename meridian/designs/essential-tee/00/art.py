import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L, engrave as E
import studio as st, functools
from shapely.geometry import Polygon, box as sbox
from shapely.ops import unary_union
from shapely import affinity as af
G='essential-tee'; CX,CY=39.6,30.0; R=20.2; K=.915            # drawn 40.4 cm across, printed at K = 37 cm
META=dict(id='essential-tee-00', garment=G, hour='00', name='Headliner TBA',
  line='A tour that plays 24 cities in one night, all at midnight. The back print is a working world timer.',
  story='The tour poster is a world-timer dial. Its city ring is set to the instant London strikes noon and Auckland strikes midnight, so every city sits beside its correct hour, with the date line cut between Auckland and Pago Pago. Where a watch puts its maker, this one says headliner, and nobody has been booked.',
  technique='Six-colour water-based screen print: two flats that break into engraved lines at dawn and dusk, metallic ink with halftone modelling, high-density clear on the TBA. Bare cloth is used as one of the colours.',
  print='Back: 37 cm dial with one line of type under it, 37 x 42 cm overall, top edge 6.5 cm below the collar. Front: 00:00, 8.6 cm wide, wearer’s left chest, 13 cm below the collar.',
  hero="back", lead=3, crop=('back',31.0,10.5),
  colors=[
   dict(lat='66N', name='Blued Steel', garment='#dde5ea', swatch=['#1737a6','#0d1840','#f7fbff'], night='#10204f', day=None, ink_n='#f1f6fa', ink_d='#10204f', gt_n='#2c4a9c', gt_d='#aebfd0', accent='#ff4a1c', type='#10204f',
        metal=['#071347','#1236b4','#2f6cf5','#8fbcff','#f4faff'], bez=['#1d2a3e','#4f6178','#8ea0b4','#d5dfe8','#ffffff'], edge='#0a1234'),
   dict(lat='23N', name='Salmon Dial', garment='#eda78c', swatch=['#2a1b1c','#f8e6d6','#8d8f94'], night='#33201f', day=None, ink_n='#ffe3d2', ink_d='#33201f', gt_n='#6b4139', gt_d='#d4826a', accent='#fff4e6', type='#33201f',
        metal=['#2a2024','#6a6066','#b3adb3','#ece9ec','#ffffff'], bez=['#3a2c2d','#7a6a6b','#beb2b2','#f3ebe9','#ffffff'], edge='#22130f'),
   dict(lat='0', name='Strobe', garment='#5a21e6', swatch=['#d8ff2e','#1b0750','#f4f0ff'], night='#1c0754', day='#d8ff2e', ink_n='#d8ff2e', ink_d='#1c0754', gt_n='#4a1fc0', gt_d='#a3c800', accent='#ff4fa3', type='#d8ff2e',
        metal=['#1f0a48','#7d6bb4','#b9b2dc','#f1eeff','#ffffff'], bez=['#2a1560','#7a6bb8','#bdb4ea','#f1eeff','#ffffff'], edge='#12043a'),
   dict(lat='23S', name='Bronze Case', garment='#4a2219', swatch=['#d98a4a','#86cdb9','#f6dfc0'], night=None, day='#86cdb9', ink_n='#f3cfa6', ink_d='#2c120c', gt_n='#7a4030', gt_d='#4fa08c', accent='#86cdb9', type='#f0c294',
        metal=['#2a0f08','#7a3a1a','#c87a3a','#f6c98a','#fff2d8'], bez=['#3a1a10','#8a4a26','#cc8a4c','#f4cf98','#fff3dc'], edge='#1c0a06'),
   dict(lat='66S', name='Full Lume', garment='#121315', swatch=['#c4f7c0','#c9ced6','#ff5a2a'], night=None, day='#c4f7c0', ink_n='#c4f7c0', ink_d='#121315', gt_n='#39513f', gt_d='#86c98c', accent='#ff5a2a', type='#c4f7c0',
        metal=['#15171b','#5f666f','#b2b9c2','#eef1f5','#ffffff'], bez=['#1a1c20','#5a6068','#a4abb5','#e6eaef','#ffffff'], edge='#08090a')])
CITIES='AUCKLAND|PAGO PAGO|HONOLULU|ANCHORAGE|LOS ANGELES|DENVER|MEXICO CITY|NEW YORK|CARACAS|RIO|NORONHA|PRAIA|LONDON|PARIS|CAIRO|NAIROBI|DUBAI|KARACHI|DHAKA|BANGKOK|HONG KONG|TOKYO|SYDNEY|NOUMEA'.split('|')   # clockwise = eastward, hour 0 at the top
def lancet(cx,y0,y1,w,k=1.0,n=28):
    """pointed window: apex y0, sill y1, width w; k 1 = equilateral arch, above 1 = sharper"""
    r=w*k; h=np.sqrt(max(r*r-(r-w/2)**2,1e-6)); sp=y0+h; t=np.linspace(0,np.arcsin(h/r),n); right=np.c_[cx-w/2+w-r+r*np.cos(t), sp-r*np.sin(t)]; right=np.c_[cx+w/2-r+r*np.cos(t),sp-r*np.sin(t)]; left=np.c_[2*cx-right[::-1,0],right[::-1,1]]
    return Polygon(np.vstack([[(cx+w/2,y1)],right,left,[(cx-w/2,y1)]])).buffer(0)
HW,HH=11.75,6.7; ZT=1.0
def tba():
    b=HH
    # T: a column with two hanging fangs
    T=unary_union([Polygon([(-11.75,-b),(-4.25,-b),(-4.25,-b+5.6),(-5.55,-b+4.3),(-5.55,-b+3.0),(-10.45,-b+3.0),(-10.45,-b+4.3),(-11.75,-b+5.6)]), Polygon([(-9.6,-b),(-6.4,-b),(-6.4,b-1.7),(-5.3,b-.6),(-5.3,b),(-10.7,b),(-10.7,b-.6),(-9.6,b-1.7)])])
    # B: a tower with two lancet windows
    B=Polygon([(-3.9,-b),(2.0,-b),(3.55,-b+1.55),(3.55,-1.75),(2.35,-.4),(3.95,1.35),(3.95,b-1.55),(2.4,b),(-3.9,b)]).difference(lancet(.05,-b+2.0,-1.75,1.75,1.25)).difference(lancet(.15,1.15,b-2.0,1.95,1.25))
    A=lancet(8.02,-b,b,7.46,.98).difference(lancet(8.02,-b+3.35,.35,2.2,1.3)).difference(lancet(8.02,2.35,b+1,2.5,1.0))
    return unary_union([T,B,A])
def swell(o,k=.43): return L.map_points(o,lambda x,y:(x*ZT,y*ZT*(1+k*(1-(x/HW)**2))))
@functools.lru_cache(8)
def word(pp,span): return L.raster(*span)
def cut(img,q,pp,W,H,x,y):
    """premultiplied resample of a square centred image to pp, placed in cm"""
    p=img.copy(); p[...,:3]*=p[...,3:4]; h,w=img.shape[:2]; n=(max(1,round(w*pp/q)),max(1,round(h*pp/q))); p=cv2.resize(p,n,interpolation=cv2.INTER_AREA) if n[0]<w else p; a=p[...,3:4]; p[...,:3]=np.where(a>1e-4,p[...,:3]/np.maximum(a,1e-4),0); return p.clip(0,1)
def polish(nx,ny,stops,rough=0):
    """studio-lit metal: two soft boxes and a dark flag, by facing angle"""
    a=np.arctan2(ny,nx); v=.42+.42*np.cos(a+2.2)+.22*np.cos(2*a+1.0)+.14*np.cos(5*a+.4); return tone(np.clip(v+rough,0,1),list(stops))
B0=21.4
@functools.lru_cache(2)
def geo(q):
    import hashlib,inspect; key=hashlib.md5((inspect.getsource(geo_)+inspect.getsource(tba)+repr(CITIES)).encode()).hexdigest()[:10]; f=f'{HERE}/cache/geo_{key}.npz'
    W=swell(L.shape(tba().segmentize(.15)))
    if abs(q-36)>1e-6: g=geo_(q); g['W']=W; return g
    if os.path.exists(f): z=np.load(f); g={k:(z[k].astype(np.float32)/255 if z[k].dtype==np.uint8 else z[k]) for k in z.files}; g['n']=int(g['n']); g['W']=W; return g
    g=geo_(q); g.pop('W'); np.savez(f,**{k:((v*255+.5).astype(np.uint8) if k not in('ap','fa','al','r','th','x','y','n') else v) for k,v in g.items()}); return geo(q) if 0 else {**g,'W':W}
def geo_(q):
    """everything that does not change with latitude, as masks at q px/cm"""
    n=int(round(2*B0*q)); y,x=(np.mgrid[0:n,0:n].astype(np.float32)+.5)/q-B0; r=np.hypot(x,y); th=np.arctan2(x,-y)%(2*np.pi); g=dict(n=n)
    aa=lambda d:np.clip(d*q+.5,0,1).astype(np.float32); bx=(-B0,-B0,B0,B0)
    k=np.round(th/(np.pi/6)); fa=k*np.pi/6; ap=x*np.sin(fa)-y*np.cos(fa); al=x*np.cos(fa)+y*np.sin(fa)        # facet angle, distance along facet normal, along facet
    g['bez']=aa(R-ap)*aa(r-18.35); g['ap'],g['fa'],g['al'],g['r'],g['th']=ap,fa,al,r,th
    nt=unary_union([af.rotate(af.translate(af.scale(lancet(0,0,2.0,.95,1.25),1,-1,origin=(0,0)),0,-R+1.42).union(sbox(-.475,-R-1,.475,-R)),i*30,origin=(0,0)) for i in range(12)])
    g['notch']=L.raster(L.shape(nt),q,bx); g['disc']=aa(18.35-r)
    night=((th<np.pi/2)|(th>3*np.pi/2)); g['up']=np.clip(-y*q+.5,0,1)
    cit=[]
    for i,c in enumerate(CITIES):
        o=L.outline(c,'LeagueGothic',400,1.72,tracking=.03 if len(c)>8 else .09); lim=3.5
        if o.width>lim: o=L.map_points(o,lambda X,Y,s=lim/o.width:(X*s,Y))
        cit.append(L.arc(o,16.1,i*15))
    g['cit']=L.raster(L.join(*cit),q,bx)
    num=L.join(*[L.arc(L.outline(str(i),'BarlowCondensed',700,1.92),13.62,i*15) for i in range(1,24)]); g['num']=L.raster(num,q,bx)
    tri=Polygon([(-.95,-14.95),(.95,-14.95),(0,-13.35)]); g['tri']=L.raster(L.shape(tri),q,bx)
    d=((th+np.pi/24)%(np.pi/12))-np.pi/24; g['tick']=aa(.055-np.abs(((th+0)%(np.pi/12)-np.pi/24)*r))*aa(r-15.42)*aa(17.95-r)
    m=((th/(2*np.pi)*96+.5)%1-.5)*2*np.pi*r/96; h4=np.abs(((th/(2*np.pi)*24+.5)%1)-.5)<.1
    g['rail']=np.maximum(aa(.05-np.abs(m))*aa(r-12.95)*aa(13.3-r),0)
    g['line']=np.maximum.reduce([aa(.05-np.abs(r-15.42)),aa(.05-np.abs(r-12.95)),aa(.045-np.abs(r-18.0))])
    et=E.engine_turn(25.8,q,'lancet',pitch_mm=2.2,n=24,output='line') if True else None; e=np.zeros((n,n),np.float32); s=et.shape[0]; o=(n-s)//2; e[o:o+s,o:o+s]=et; g['turn']=e*aa(12.9-r)
    W=swell(L.shape(tba().segmentize(.15))); g['W']=W; g['tba']=L.raster(W,q,bx); g['x'],g['y']=x,y
    top=L.arc(L.outline('HEADLINER','Michroma',400,1.02,tracking=.16),11.3,0); bot=L.outline('DOORS 23:59','Michroma',400,.82,tracking=.12).at(0,11.35); g['top']=L.raster(top,q,bx); g['bot']=L.raster(bot,q,bx); return g
def dial(c,q):
    g=geo(q); n=g['n']; r,th,ap=g['r'],g['th'],g['ap']; im=np.zeros((n,n,4),np.float32); up=g['up']; dn=1-up; D=g['disc']; put=lambda m,h:over(im,ink(np.clip(m,0,1),h))
    if c['night']: im=put(D*up,c['night'])
    if c['day']: im=put(D*dn,c['day'])
    # dawn and dusk: the day ink breaks into engraved lines as it climbs into the night
    Y=g['y']; p=.42; hgt=np.clip(1+Y/4.4,0,1); ln=np.clip((hgt**1.3*p*.5-np.abs((Y%p)-p/2))*q+.5,0,1)*(Y<0)*(Y>-4.2)*(r<12.9); im=put(ln,c['day'] or c['garment'])
    # engine turning
    im=put(g['turn']*up,c['gt_n']); im=put(g['turn']*dn,c['gt_d'])
    for k in ('num','cit','line','rail','tick'): im=put(g[k]*up,c['ink_n']); im=put(g[k]*dn,c['ink_d'])
    dl=np.clip(.11-np.abs((th-np.pi/24)*r),0,.05)*q*(r>15.42)*(r<18.0); im=put(dl,c['accent']); im=put(g['tri'],c['accent']); im=put(g['top']*up,c['ink_n']); im=put(g['bot']*dn,c['ink_d'])
    # bezel: bevel out, brushed flat, bevel in
    out=R-ap; inn=r-18.35; al=g['al']; br=noise(n,n,(2.2*q/6),7,3) if False else 0
    sx,sy=np.sin(g['fa']),-np.cos(g['fa']); f1=polish(sx,sy,c['bez']); f2=polish(-np.sin(th),np.cos(th),c['bez'])
    v=np.clip(.62+.30*np.cos(g['fa']+.7)+.10*np.sin(al*1.1+g['fa']*2),0,1); face=tone(v,c['bez']); sm=lambda d:np.clip(d*q+.5,0,1)[...,None]; b=face; t=sm(.42-out); b=b*(1-t)+f1*t; t=sm(.26-inn); b=b*(1-t)+f2*t; b[...,3]=g['bez']*(1-g['notch']); im=over(im,b)
    im=put(np.clip(.045-np.abs(out-.42),0,.03)*q*1.2*g['bez']*(1-g['notch']),c['bez'][0])
    return im
def letters(W,c,q,bx,bevel=None): return L.chisel(W,q,c['metal'],bevel=bevel) 
def zero(cx,w=3.0,h=7.6):
    """midnight's own numeral: a mandorla, two lancets foot to foot"""
    up=lambda c,y,w,k:lancet(c,-y,0,w,k); z=unary_union([up(cx,h/2,w,1.15),af.scale(up(cx,h/2,w,1.15),1,-1,origin=(cx,0))]); i=unary_union([up(cx,h/2-1.75,w*.27,2.4),af.scale(up(cx,h/2-1.75,w*.27,2.4),1,-1,origin=(cx,0))]); return z.difference(i)
@functools.lru_cache(2)
def zeros():
    dm=lambda y:Polygon([(0,y-.75),(.5,y),(0,y+.75),(-.5,y)]); return L.shape(unary_union([zero(x) for x in (-5.75,-2.4,2.4,5.75)]+[dm(-1.4),dm(1.4)]))
b_h=lambda t:t.height
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); q=float(max(pp,36))
    if panel=='back':
        q=float(max(pp*K,36)); P=pp*K; g=geo(q); im=dial(c,q); W=g['W']; ch=L.chisel(W,q,c['metal'],bevel=None,wear=.25); bb=W.bbox
        edge=L.raster(L.grow_shape(W,.24,'mitre'),q,(-B0,-B0,B0,B0)); im=over(im,ink(edge,c['edge']))
        im=place(im,ch,(B0+(bb[0]+bb[2])/2)*q,(B0+(bb[1]+bb[3])/2)*q); cv=place(cv,cut(im,q,P,0,0,0,0),CX*pp,CY*pp)
        o=[L.outline(x,'LeagueGothic',400,3.1,tracking=.05) for x in ('ONE NIGHT','24 CITIES','ALL AT MIDNIGHT')]; g_=1.5; x=0; parts=[]
        for k,t in enumerate(o):
            b=t.bbox; parts.append(t.at(x+t.width/2,0)); x+=t.width
            if k<2: parts.append(L.shape(sbox(x+g_-.05,-b_h(t)/2,x+g_+.05,b_h(t)/2))); x+=2*g_
        ty=L.join(*parts).fit(w=26.5).at(0,0); t=ink(L.raster(ty,q),c['type']); return place(cv,cut(t,q,pp,0,0,0,0),CX*pp,(CY+R*K+2.1+ty.height/2)*pp)
    if panel=='front':
        q=float(max(pp,60)); z=zeros().fit(w=8.6); e=ink(L.raster(L.grow_shape(z,.09,'mitre'),q),c['edge']); im=place(e,L.chisel(z,q,c['metal'],wear=.2),e.shape[1]/2,e.shape[0]/2); return place(cv,cut(im,q,pp,0,0,0,0),49.3*pp,25*pp)
