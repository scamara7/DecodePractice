import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import three as T
import studio as st, functools, glob, re
G='cotton-shorts'; BOX=dict(front=(-6.,-4.,36.,48.),back=(52.,-4.,88.,48.))
SIL=[(0,'#05060a'),(.18,'#22262d'),(.42,'#6d737c'),(.66,'#b9bec5'),(.86,'#eef0f2'),(1,'#ffffff')]
GOLD=[(0,'#0e0502'),(.2,'#43210a'),(.42,'#a0691c'),(.64,'#e2ae44'),(.85,'#fde7a4'),(1,'#fffdee')]
DARK=[(0,'#040506'),(.25,'#15181d'),(.5,'#3c424a'),(.74,'#8b939d'),(.9,'#e2e7ec'),(1,'#ffffff')]
ROSE=[(0,'#0e0403'),(.2,'#4a1f16'),(.42,'#a6604a'),(.64,'#e3a88e'),(.85,'#fbdfd0'),(1,'#fffaf5')]
META=dict(id='cotton-shorts-12', garment=G, hour='12', name='Valet', hero='front', lead=0, crop=('front',9.5,1.),
  line='The keys to everything you do not own, hung off one hip in silver.',
  story='A chatelaine is the clip a housekeeper wore at the waist: whoever carried it ran the house. Ours spells VALET, one letter for each thing it carries: a whistle, a hotel fob, the church key, a window, somebody else\'s car. The chain goes round the hip to the back pocket, where the key to room 12 hangs by itself.',
  technique='Full-colour water-based digital print on a discharge underbase with a printed contact shadow; the enamel fields are finished with a clear gloss pass.',
  print='Front: chatelaine 19 x 39 cm hung from the waistband on the wearer\'s right leg. Chain crosses the right side seam 29.5 cm below the waist and climbs to the back right hip. Back: one key, 15 cm, at the right hip. The left leg is empty.',
  colors=[dict(lat='66N',name='Lilac Frost',garment='#d3cbe8',swatch=['#1b1d24','#b98a35','#2a1a6e'],m1=DARK,m2=GOLD,en='#3216a0',g1=1.0,g2=1.0,sh=('#2a1c55',.60)),
          dict(lat='23N',name='Butter and Iron',garment='#f2d67e',swatch=['#17191c','#d9dde2','#8c1420'],m1=DARK,m2=SIL,en='#7e0d1a',g1=1.0,g2=.66,sh=('#5a3405',.55)),
          dict(lat='0',name='Hot Pink, Real Silver',garment='#e8186e',swatch=['#f3f5f7','#101218','#ffd23a'],m1=SIL,m2=GOLD,en='#0c0f1c',g1=.92,g2=.92,sh=('#3a0018',.68)),
          dict(lat='23S',name='Cocoa and Gold',garment='#3b2318',swatch=['#f1c869','#fff3cf','#19a69a'],m1=GOLD,m2=ROSE,en='#08746e',g1=.92,g2=.72,sh=('#0c0402',.75)),
          dict(lat='66S',name='Night Porter',garment='#101114',swatch=['#eef0f2','#9aa0a8','#c9141f'],sheen=1.0,m1=SIL,m2=SIL,en='#a60a16',g1=.95,g2=.56,sh=('#000000',.8))])
def _best(panel,mode):
    f=sorted((float(re.search(r'_([\d.]+)\.npy$',p).group(1)),p) for p in glob.glob(f'{HERE}/cache/{panel}_{mode}_*.npy')); return f[-1][1]
def _rs(p,w,h):
    s=w/p.shape[1]; return cv2.resize(p,(w,h),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_LANCZOS4)
@functools.lru_cache(6)
def base(panel,w,h):
    a=np.load(_best(panel,'beauty')).astype(np.float32); al=np.clip(a[...,3],0,1); l=np.minimum((a[...,:3]*np.float32([.2126,.7152,.0722])).sum(-1),6); im=T.grade(np.dstack([np.repeat(l[...,None],3,2),al]))[...,0]
    p=_rs(np.dstack([im*al,al]),w,h); s=w/a.shape[1]; r=max(.7,.75*s); p[...,0]+=(.5 if s>1 else .35)*(p[...,0]-cv2.GaussianBlur(p[...,0],(0,0),r)); p=np.clip(p,0,1)
    d=np.load(_best(panel,'id')).astype(np.float32); d=_rs(np.clip(d[...,:3],0,1),w,h).clip(0,1); d/=np.maximum(d.sum(-1,keepdims=True),.02)
    return np.where(p[...,1]>1e-3,p[...,0]/np.maximum(p[...,1],1e-3),0).clip(0,1),p[...,1],d
def enamel(l,hexc,x0,y0,pp):
    """poured glass: deep in the shade, pure in the middle, white only where the lamp is"""
    h,w=l.shape; Y,X=np.mgrid[0:h,0:w].astype(np.float32)/pp; X+=x0; Y+=y0                       # wave engraving under the glass, and one slow window reflection over it
    f=(Y+.09*np.sin(X*2*np.pi/.62))/.155; fl=np.sin(2*np.pi*f)*np.clip((pp*.155-2.2)/3,0,1); sh=.5+.5*np.sin((X*.8+Y*1.25)*.95+.6)
    c=hex2rgb(hexc)**2.2; t=np.clip(l,0,1)[...,None]; m=(1+.30*fl)*(.62+.85*sh**1.6); v=(c*(.30+.95*smoothstep(.1,.85,t))+.012*t)*m[...,None]+(.10*sh**7)[...,None]; g=smoothstep(.90,1.0,t)*.7; return np.clip(v*(1-g)+g,0,1)**(1/2.2)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); x0,y0,x1,y1=BOX[panel]; w,h=int(round((x1-x0)*pp)),int(round((y1-y0)*pp)); l,a,d=base(panel,w,h)
    rgb=ramp(l**c['g1'],c['m1'])*d[...,:1]+ramp(l**c['g2'],c['m2'])*d[...,1:2]+enamel(l,c['en'],x0,y0,pp)*d[...,2:]
    col,k=c['sh']; pad=lambda q,dx,dy:cv2.warpAffine(q,np.float32([[1,0,dx*pp],[0,1,dy*pp]]),(w,h))
    sh=1-(1-.80*blur(pad(a,.14,.20),.13*pp))*(1-.58*blur(pad(a,.55,.80),.42*pp))*(1-.30*blur(pad(a,1.3,1.9),1.3*pp)); sh=np.clip(sh*k,0,1)
    A=a+sh*(1-a); C=(rgb*a[...,None]+hex2rgb(col)*(sh*(1-a))[...,None])/np.maximum(A,1e-4)[...,None]
    return over(cv,np.dstack([C,A]).astype(np.float32),int(round(x0*pp)),int(round(y0*pp)))
