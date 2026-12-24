import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import three as T
import studio as st, functools, glob, re, importlib.util
_s=importlib.util.spec_from_file_location('bando12_geo',HERE+'/geo.py'); g=importlib.util.module_from_spec(_s); _s.loader.exec_module(g)
G='walking-tee'; BOX=dict(front=(18.,-10.,98.,74.),back=(3.,-10.,83.,74.))
# metal ramps, dark to light: every colorway is its own alloy and its own polish
STER=[(0,'#040508'),(.2,'#181b21'),(.42,'#585e67'),(.64,'#b9bec5'),(.86,'#eef0f2'),(1,'#ffffff')]
META=dict(id='walking-tee-12', garment=G, hour='12', name='Bandolier', hero='front', lead=4, crop=('front',35.6,36.0),
  line='A thorned silver chain worn like a bandolier, twelve links round you, with a lock that opens at noon.',
  story='Twelve cast lancet links, one for each hour, joined by rope links and carried over the right shoulder, down to the left hip and all the way up the back. The links meet at the shoulder and side seams, so it really does go round. The padlock is a clock with no hands: the hours are the letters OPENS AT NOON, and twelve is the gold one.',
  technique='Full-colour water-based digital print on a discharge underbase with a soft contact shadow printed straight into the cloth; the twelve o\'clock lancet on the lock is hot-stamped foil.',
  print='Front and back, cut-and-sew: one chain 12 cm across the thorns, wearer\'s right shoulder seam to left side seam at 64 cm on both panels. Padlock 16 cm wide, centred 45 cm down the front.',
  colors=[dict(lat='66N',name='Ice Chapel',garment='#d3dde4',swatch=['#15191f','#7f8a96','#c08a2a'],ramp=[(0,'#04060a'),(.25,'#141a22'),(.5,'#3c4652'),(.74,'#8996a3'),(.9,'#dfe7ee'),(1,'#ffffff')],gam=1.0,sh=('#1c2a3a',.62),noon=['#4a2d04','#c98a1c','#fff0b8']),
          dict(lat='23N',name='Gun Oil and Sand',garment='#dcb98a',swatch=['#17140f','#5d5a55','#e2d6c2'],ramp=[(0,'#050403'),(.25,'#17140f'),(.5,'#3d3a36'),(.74,'#837c74'),(.9,'#e2d8ca'),(1,'#fffdf6')],gam=1.05,sh=('#3a2008',.60),noon=['#5a1206','#d8431c','#ffd9b0']),
          dict(lat='0',name='Loud Blue',garment='#1d33d6',swatch=['#f4f6fa','#8d97b5','#ffc21c'],ramp=[(0,'#03061c'),(.2,'#141c4a'),(.44,'#6a76a8'),(.66,'#bcc4dc'),(.85,'#f1f3f8'),(1,'#ffffff')],gam=.95,sh=('#040a3c',.72),noon=['#7a3a00','#ffb400','#fff3b0']),
          dict(lat='23S',name='Oxblood and Gold',garment='#4c0f1a',swatch=['#f2c25a','#a86a1c','#fff2c4'],ramp=[(0,'#0c0302'),(.2,'#3a1a05'),(.42,'#96601a'),(.64,'#dba63c'),(.85,'#fbe198'),(1,'#fffbe6')],gam=.95,sh=('#140206',.75),noon=['#2a2c30','#c9ced6','#ffffff']),
          dict(lat='66S',name='Sterling on Black',garment='#121316',swatch=['#f2f3f5','#8b9199','#d99a2b'],ramp=STER,gam=.95,sh=('#000000',.8),noon=['#6a3a04','#f0ad2a','#fff2bc'])])
def _files(panel):
    f=[(float(re.search(r'_([\d.]+)\.npy$',p).group(1)),p) for p in glob.glob(f'{HERE}/cache/{panel}_*.npy')]; return sorted(f)
@functools.lru_cache(6)
def base(panel,W,H):
    """neutral luminance + alpha at output size (linear light, premultiplied resize)"""
    q,f=_files(panel)[-1]; a=np.load(f).astype(np.float32); l=np.minimum((a[...,:3]*np.float32([.2126,.7152,.0722])).sum(-1),6); al=np.clip(a[...,3],0,1); im=T.grade(np.dstack([np.repeat(l[...,None],3,2),al]))
    p=np.dstack([im[...,0]*al,al]); n=(W,H); s=W/a.shape[1]
    p=cv2.resize(p,n,interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_LANCZOS4); r=max(.7,.75*s); p[...,0]+=(.5 if s>1 else .35)*(p[...,0]-cv2.GaussianBlur(p[...,0],(0,0),r)); p=np.clip(p,0,1); return np.where(p[...,1]>1e-3,p[...,0]/np.maximum(p[...,1],1e-3),0).clip(0,1),p[...,1]
def paint(l,stops,gam=1.): return ramp(np.clip(l,0,1)**gam,stops)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; x0,y0,x1,y1=BOX[panel]; w,h=int(round((x1-x0)*pp)),int(round((y1-y0)*pp)); l,a=base(panel,w,h)
    rgb=paint(l,c['ramp'],c['gam'])
    if panel=='front':       # twelve o'clock is the only other metal on the piece
        lx,ly=g.LOCK; u=((np.arange(w)+.5)/pp+x0-lx); v=((np.arange(h)+.5)/pp+y0-(ly-g.LOCKR+2.42)); U,V=np.meshgrid(u,v); hw=.56*np.clip(np.minimum(1,(V+1.12)/1.05),0,1)**.62; m=smoothstep(-.05,.05,hw-np.abs(U))*smoothstep(1.04,.96,V)*smoothstep(-1.13,-1.05,V)
        m=m[...,None]; rgb=rgb*(1-m)+m*ramp(np.clip(l*1.05,0,1),[(0,c['noon'][0]),(.55,c['noon'][1]),(1,c['noon'][2])])
    col,k=c['sh']; s=pp; pad=lambda q,dx,dy:cv2.warpAffine(q,np.float32([[1,0,dx*pp],[0,1,dy*pp]]),(w,h))
    sh=1-(1-.80*blur(pad(a,.18,.25),.16*s))*(1-.62*blur(pad(a,.75,1.05),.55*s))*(1-.34*blur(pad(a,1.7,2.5),1.7*s)); sh=np.clip(sh*k,0,1)
    A=a+sh*(1-a); C=(rgb*a[...,None]+hex2rgb(col)*(sh*(1-a))[...,None])/np.maximum(A,1e-4)[...,None]
    return over(cv,np.dstack([C,A]).astype(np.float32),int(round(x0*pp)),int(round(y0*pp)))
