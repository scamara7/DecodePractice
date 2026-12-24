import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools, hashlib, inspect
_k='chalk06_hands'
if _k in sys.modules: E=sys.modules[_k]
else: _s=importlib.util.spec_from_file_location(_k,f'{HERE}/hands.py'); E=importlib.util.module_from_spec(_s); sys.modules[_k]=E; _s.loader.exec_module(E)
G='oversized-hoodie'
META=dict(id='oversized-hoodie-06', garment=G, hour='06', name='Chalk',
  line='No logo, no slogan. Just the handprints you leave on yourself after a heavy set.',
  story='Nothing on this hoodie was designed; it was left there. Two palms wiped down the hem, four fingers dragged across the chest, and one slap between the shoulders from whoever was spotting. Count the finger marks on the left sleeve: twelve.',
  technique='Water-based screen print, one opaque powder-matte ink through a 65-line stochastic screen, soft-hand additive so it sits in the brushed face of the fleece like dust.',
  print='Front: life-size palms wiped on to the hem and over the rib; one 44 cm finger wipe across the chest (23N: a snapped chalk line; 0: a 40 cm clap; 23S: a palm on the heart). Left sleeve: tally, 23 cm. Back: one 23 cm palm on the right shoulder blade (23S: the finger wipe).',
  colors=[dict(lat='66N', name='Charcoal on Ice', garment='#dce2e4', swatch=['#1d2126','#6b7379'], ink='#1d2126', amt=.50),
          dict(lat='23N', name='Carpenter Blue', garment='#e9dcc3', swatch=['#1740b0','#6d86c9'], ink='#1740b0', amt=.50),
          dict(lat='0',   name='Competition Red', garment='#e2350f', swatch=['#fff6ea','#f39a7c'], ink='#fff8ee', amt=.80),
          dict(lat='23S', name='Clay Court', garment='#43281f', swatch=['#f0a070','#96593c'], ink='#f2a271', amt=.80),
          dict(lat='66S', name='Blackout', garment='#101113', swatch=['#f3f1ea','#77787a'], ink='#f4f2ec', amt=.84)],
  hero='back', lead=4, crop=('back',86,17))
PC=float(os.environ.get('CHALK_P',64))
W5=[(-3.45,.86,.80,2.4,.74),(-1.18,1.0,1.,.2,1.),(1.18,1.02,1.,-.4,1.04),(3.4,.95,.86,1.0,.88)]
def tally(P):
    """twelve, drawn with one finger down the forearm: strokes run across the sleeve, two bundles of five and two over"""
    g=np.random.default_rng(12); S=[]; y=3.
    for n in (4,4,2):
        y0=y
        for i in range(n): S.append(E.K.lines([(2.9+g.normal(0,.4),y+g.normal(0,.14),.75),(5.6,y+g.normal(.12,.12),1.),(8.3+g.normal(0,.45),y+g.normal(.1,.2),.55)])); y+=1.75
        if n==4: S.append(E.K.lines([(1.2,y-1.75+.75+g.normal(0,.2),.9),(5.6,(y0+y-1.75)/2+.1,1.),(10.1,y0-1.0,.6)]))
        y+=1.7
    return E.K.chalk(S,12,26,P,.74,'#ffffff',.72,.7,seed=5)[...,3]
HAND_R=lambda P:E.press(20.5,.95,2,P,40,48,20,27,170,.70,(.05,.1,.05,0,-.1,.0,.1),drag=15,ang=277)
HAND_L=lambda P:E.press(20.5,.95,2,P,40,48,20,27,187,.60,(-.05,.0,.12,.08,-.15,.05,.12),drag=11,ang=262,flip=True)
SLAP=lambda P:np.maximum(E.press(23,.95,4,P,48,48,24,26,9,.80,(.0,.12,.08,.0,-.08,.05,.10),dust=.8),E.clap(P,48,48,24,25,15,8,.36,1.)*.8)
# sheet: (x, y of its top left corner in cm, rotation about its centre, builder)
MARKS=dict(chest=(43,6,0,lambda P:E.swipe(P,66,42,(3,-72,103,56.5,1),44,W5,3,.72)), right=(43.5,32,0,HAND_R), left=(80,31,0,HAND_L), tally=(134.5,44.5,-42,tally), slap=(70.5,7.5,0,SLAP), clap=(56,3,0,lambda P:E.clap(P,52,52,26,26,16,34,.66,1.)), snap=(61,-1,0,lambda P:E.snap(P,80,12,7).T))
# every latitude is a different session: which marks are where. (mark, panel, dx, dy)
SET={'66N':[('chest','front',0,0),('right','front',0,0),('left','front',0,0),('tally','front',0,0),('slap','back',0,0)],
     '23N':[('snap','front',0,0),('right','front',0,0),('left','front',0,0),('tally','front',0,0),('snap','back',29,0),('slap','back',1,5)],
     '0'  :[('clap','front',0,0),('right','front',0,0),('left','front',0,0),('tally','front',0,0),('slap','back',0,0)],
     '23S':[('slap','front',0,1),('right','front',0,0),('tally','front',0,0),('chest','back',0,12)],
     '66S':[('chest','front',0,0),('right','front',0,0),('tally','front',0,0),('slap','back',0,0)]}
@functools.lru_cache(16)
def mark(name):
    b=MARKS[name][-1]; key=hashlib.md5((inspect.getsource(b)+(repr(W5)+inspect.getsource(E.swipe) if name=='chest' else inspect.getsource(E.press)+inspect.getsource(E.contact) if name in('right','left','slap') else '')).encode()).hexdigest()[:10]; f=f'{HERE}/cache/{name}_{PC:g}_{key}.png'
    if not os.path.exists(f): cv2.imwrite(f,(b(PC)*255+.5).astype(np.uint8))
    return cv2.imread(f,0).astype(np.float32)/255
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    H,W=st.canvas(G,panel,pp).shape[:2]; A=np.zeros((H,W),np.float32); k=pp/PC
    for n,p,dx,dy in SET[c['lat']]:
        if p!=panel: continue
        x,y,rot,_=MARKS[n]; x+=dx; y+=dy
        m=mark(n); h,w=m.shape
        if k<1: m=cv2.resize(m,(max(1,round(w*k)),max(1,round(h*k))),interpolation=cv2.INTER_AREA); s=1.
        else: s=k
        h,w=m.shape
        if rot: a=np.radians(rot); M=np.float32([[s*np.cos(a),-s*np.sin(a),x*pp-s*(np.cos(a)*w/2-np.sin(a)*h/2)],[s*np.sin(a),s*np.cos(a),y*pp-s*(np.sin(a)*w/2+np.cos(a)*h/2)]])
        else: M=np.float32([[s,0,x*pp],[0,s,y*pp]])
        L=cv2.warpAffine(m,M,(W,H),flags=cv2.INTER_LINEAR if s==1 else cv2.INTER_CUBIC); A=1-(1-A)*(1-np.clip(L,0,1))
    out=np.empty((H,W,4),np.float32); out[...,:3]=hex2rgb(c['ink']); out[...,3]=np.clip(A,0,1)**c['amt']; return out
