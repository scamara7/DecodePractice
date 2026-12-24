import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *; from atelier import brand
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='gc12_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
paint=_mod('paint'); S=_mod('schemes').S
G='oversized-tee'; CX,CY,DIA=52.0,31.5,41.0            # window: 41 cm across, centre 31.5 cm down the back; wider than this it wraps into the side folds
META=dict(id='oversized-tee-12', garment=G, hour='12', name='Grand Complication',
  line='A cathedral rose window with a watch movement for a skeleton. All 24 wheels are in mesh.',
  story='At two metres it is a rose window. At twenty centimetres the tracery is horology: steel bridges for mullions, twelve wheels turning on ruby bearings, a sprung balance where the altar light would be. The twelve medallions keep the moon, full at noon and new at the bottom, and the brightest pane is always twelve.',
  technique='Full-colour water-based digital print on a white discharge underbase, over pre-shrunk heavyweight jersey; the glow round the window is printed with no underbase so it sinks into the cloth.',
  print='Back: 41 cm rose window, centred, top edge 5 cm below the collar seam, with soft coloured light falling a further 10 cm below. Front: one 5.4 cm roundel at centre chest, 9 cm below the collar.',
  colors=[dict(lat='66N',name='Ice and Pearl',swatch=['#17396f','#3f93bd','#fbf4e2'],**S['66N']),
          dict(lat='23N',name='Smoke and Rust',swatch=['#5a4438','#b04a1c','#fff0cc'],**S['23N']),
          dict(lat='0',name='Ruby at Noon',swatch=['#c8142a','#1a35b4','#ffb01c'],**S['0']),
          dict(lat='23S',name='Sea Green Vespers',swatch=['#1d8f7c','#e8982e','#ffeec2'],**S['23S']),
          dict(lat='66S',name='One Lit Pane',swatch=['#c9cfd8','#ffb02e','#1b1e24'],**S['66S'])])
@functools.lru_cache(12)
def picture(lat,name,N):
    c=S[lat]; key=hashlib.md5((open(f'{HERE}/paint.py').read()+open(f'{HERE}/geo.py').read()+repr({k:v for k,v in c.items() if k!='bay'})+name+str(paint._best(name,'beauty'))+str(N)).encode()).hexdigest()[:12]; f=f'{HERE}/cache/pic_{lat}_{name}_{N}.npz'
    if os.path.exists(f):
        z=np.load(f)
        if str(z['key'])==key: return z['im'].astype(np.float32)/65535, z['lit'].astype(np.float32)
    im,lit=paint.window(N,c,name); q=cv2.resize(lit,(520,520),interpolation=cv2.INTER_AREA); np.savez(f,key=key,im=(im*65535).astype(np.uint16),lit=q.astype(np.float16)); return im,q
def spill(lat,W,H,pp):
    """the window's own light landing on the cloth below it: one projection, stretched and slipping to the right, so each patch keeps the colour and the shape of the pane it came through"""
    c=S[lat]; sp=c.get('spill',{}); q=14.; w,h=int(W/pp*q),int(H/pp*q); lit=picture(lat,'full',NPREV)[1]; s0=DIA/.985/520; sy,sx=1.20,1.0; dy=sp.get('dy',12.5); dx=sp.get('dx',2.0)
    if sp.get('only'):          # a single lit pane throws a single patch of sun
        v,u=np.mgrid[0:520,0:520]; an=np.degrees(np.arctan2(u-259.5,259.5-v)); rr=np.hypot(u-259.5,v-259.5)*2*paint.g.R/.985/520; lit=lit*((np.abs(an)<14.5)&(rr<18.4)&(rr>7.6))[...,None]; sy,sx=sp['sy'],sp['sx']
    sk=sp.get('skew',0); M=np.float32([[1/(s0*sx*q),-sk/(s0*sx*q),260-(CX+dx)/(s0*sx)+sk*(CY+dy-13)/(s0*sx)],[0,1/(s0*sy*q),260-(CY+dy)/(s0*sy)]]); L=cv2.warpAffine(np.minimum(lit,3.),M,(w,h),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP)
    A=np.stack([blur(L[...,i],sp.get('soft',.38)*q) for i in range(3)],-1); B=np.stack([blur(L[...,i],1.5*q) for i in range(3)],-1); yy,xx=np.mgrid[0:h,0:w]/q; t=smoothstep(60,76,yy)[...,None]; t=t*(0 if sp.get('only') else 1); E=(A*(1-t)+B*t)*.8+B*sp.get('glow',.2)
    E*=(smoothstep(*sp.get('fade',(79.5,62)),yy)*np.clip(1-((xx-CX-dx)/27)**6,0,1))[...,None]; cl=hex2rgb(c['garment'])**2.2; k=sp.get('k',1.); m=E.max(-1,keepdims=True); hue=(E/np.maximum(m,1e-4))**sp.get('sat',1.5)*np.float32(sp.get('tint',(1,1,1))); a=np.clip(m/sp.get('ref',.5),0,1)**sp.get('pow',.7)
    body=sp.get('body',.35); T=np.clip(cl*(1-body)+body*k,0,1)*(sp.get('keep',.12)+(1-sp.get('keep',.12))*hue); a=np.clip(a*sp.get('amt',.8)-.015,0,1)
    im=np.dstack([np.clip(T,0,1)**(1/2.2),a]).astype(np.float32); return cv2.resize(im,(W,H),interpolation=cv2.INTER_CUBIC).clip(0,1)
NPREV=1400
def fitpic(im,n):
    p=im.copy(); p[...,:3]*=p[...,3:4]; p=cv2.resize(p,(n,n),interpolation=cv2.INTER_AREA if n<im.shape[0] else cv2.INTER_LANCZOS4)
    if n<im.shape[0]*1.0: p=p+.35*(p-cv2.GaussianBlur(p,(0,0),.7))
    a=np.clip(p[...,3:4],0,1); return np.concatenate([np.clip(p[...,:3]/np.maximum(a,1e-3),0,1)*(a>1e-3),a],-1).astype(np.float32)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; lat=c['lat']
    if panel=='back':
        n=int(round(DIA/.985*pp)); N=NPREV if n<=NPREV*1.05 else NFULL; cv=over(cv,spill(lat,W,H,pp)); return place(cv,fitpic(picture(lat,'full',N)[0],n),CX*pp,CY*pp)
    if panel=='front':
        n=int(round(5.4/.985*pp)); return place(cv,fitpic(picture(lat,'roundel',1000)[0],n),CX*pp,24.5*pp)
NFULL=4096
