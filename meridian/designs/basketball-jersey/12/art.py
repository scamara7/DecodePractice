import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import three as T, metal as M
import studio as st, functools, glob, re, importlib.util
_s=importlib.util.spec_from_file_location('reliq12_geo',HERE+'/geo.py'); g=importlib.util.module_from_spec(_s); _s.loader.exec_module(g)
G='basketball-jersey'; BOX=g.BOX
SIL=[(0,'#05060a'),(.18,'#22262d'),(.42,'#6d737c'),(.66,'#b9bec5'),(.86,'#eef0f2'),(1,'#ffffff')]
GOLD=[(0,'#0e0502'),(.2,'#43210a'),(.42,'#a0691c'),(.64,'#e2ae44'),(.85,'#fde7a4'),(1,'#fffdee')]
DARK=[(0,'#040506'),(.25,'#15181d'),(.5,'#3c424a'),(.74,'#8b939d'),(.9,'#e2e7ec'),(1,'#ffffff')]
def stone(c,hi='#ffffff'): c=hex2rgb(c); k=lambda t:rgb2hex(np.clip(c*t,0,1)); return [(0,k(.12)),(.28,k(.5)),(.55,k(1.)),(.78,rgb2hex(np.clip(c*.45+.55,0,1))),(.93,hi),(1,'#ffffff')]
ICE=[(0,'#10141c'),(.22,'#4c5566'),(.45,'#a9b4c4'),(.68,'#e4eaf2'),(.85,'#ffffff'),(1,'#ffffff')]
META=dict(id='basketball-jersey-12', garment=G, hour='12', name='Reliquary', hero='front', lead=4, crop=('front',15.,37.),
  line='A jersey number kept in a cathedral treasury: 12, set in stones, inside its own silver chapel.',
  story='Churches built gold houses for a single bone. This one is for a number nobody has worn yet. The arch carries the name one letter to a block and closes on a keystone at noon; the rose above has twelve petals. The back drops the building and keeps the jewel.',
  technique='Photographic sublimation on polyester mesh, number and arch over-set by hand with hot-fix crystals (SS16 front, SS20 back) and ten acrylic cabochons in claw settings.',
  print='Front: shrine 45 x 53 cm, from 1 cm below the neck point to 72 cm. Back: numerals 34 cm tall, 40 cm wide, top edge 21 cm down. One row of 5 mm beads inside the neck and arm binding.',
  colors=[dict(lat='66N',name='Winter Treasury',garment='#e9edf0',trim='#1a2536',swatch=['#1a1e25','#ffffff','#1746b8'],sheen=.8,m1=DARK,m2=SIL,ps=stone('#3f78d8'),cab='#0b2f9c',g=(1.0,1.08,.95),sh=('#1c2a3c',.55)),
          dict(lat='23N',name='Rose Dust',garment='#e6bfae',trim='#4b1020',swatch=['#1d1a1c','#8c0f28','#fff4ea'],sheen=.8,m1=DARK,m2=GOLD,ps=stone('#a3122e'),cab='#0f1016',g=(1.0,.9,.92),sh=('#4a1a14',.55)),
          dict(lat='0',name='Emerald Mass',garment='#00804f',trim='#ff5fa8',swatch=['#eef1f4','#ffffff','#ff2f8e'],sheen=1.0,m1=SIL,m2=SIL,ps=ICE,cab='#f01478',g=(.95,.85,.88),sh=('#00180e',.7)),
          dict(lat='23S',name='Terracotta Crypt',garment='#a63f22',trim='#1c1a1c',swatch=['#e9ecef','#12a7a0','#1b1a1c'],sheen=.8,m1=SIL,m2=SIL,ps=stone('#14a89e'),cab='#f3e3c2',g=(1.0,.85,.9),sh=('#2a0a03',.7)),
          dict(lat='66S',name='Black Sacristy',garment='#111216',trim='#0a0a0c',swatch=['#eef0f2','#ffffff','#c40d1e'],sheen=1.0,m1=SIL,m2=GOLD,ps=ICE,cab='#c00a1c',g=(.98,.9,.85),sh=('#000000',.8))])
def _best(panel,mode):
    f=sorted((float(re.search(r'_([\d.]+)\.npy$',p).group(1)),p) for p in glob.glob(f'{HERE}/cache/{panel}_{mode}_*.npy')); return f[-1][1]
def _rs(p,w,h): s=w/p.shape[1]; return cv2.resize(p,(w,h),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_LANCZOS4)
@functools.lru_cache(6)
def base(panel,w,h):
    a=np.load(_best(panel,'beauty')).astype(np.float32); al=np.clip(a[...,3],0,1); l=np.minimum((a[...,:3]*np.float32([.2126,.7152,.0722])).sum(-1),6); im=T.grade(np.dstack([np.repeat(l[...,None],3,2),al]))[...,0]
    p=_rs(np.dstack([im*al,al]),w,h); s=w/a.shape[1]; r=max(.7,.75*s); p[...,0]+=(.5 if s>1 else .35)*(p[...,0]-cv2.GaussianBlur(p[...,0],(0,0),r)); p=np.clip(p,0,1)
    d=np.load(_best(panel,'id')).astype(np.float32); d=_rs(np.clip(d[...,:3],0,1),w,h).clip(0,1); d/=np.maximum(d.sum(-1,keepdims=True),.02)
    return np.where(p[...,1]>1e-3,p[...,0]/np.maximum(p[...,1],1e-3),0).clip(0,1),p[...,1],d
def cabs(panel):
    c=list(g.cabs(panel))
    if panel=='front': c+=[(g.OCU[0],g.OCU[1],g.OCU[3]),(g.CX,g.on_arch(g.BW/2-.35,g.math.acos(g.OFF/(g.RO-g.BW/2+.35)),1)[0][1]-.15,1.05)]
    return c
def paint_cabs(rgb,l,panel,c,pp):
    """a domed stone lit from top left: dark where the lamp enters, burning where it leaves"""
    x0,y0=BOX[panel][:2]; col=hex2rgb(c['cab'])**2.2
    for x,y,r in cabs(panel):
        cx,cy,R=(x-x0)*pp,(-y-y0)*pp,r*pp; a,b=int(cy-R-3),int(cy+R+3); e,f=int(cx-R-3),int(cx+R+3); V,U=np.mgrid[a:b,e:f]+.5; u,v=(U-cx)/R,(V-cy)/R; rr=np.hypot(u,v); m=np.clip((.985-rr)*R+.5,0,1)[...,None]
        q=np.hypot(u-.34,v-.42); glow=np.exp(-(q/.52)**2)*1.5+.55*np.exp(-((np.hypot(u,v)-.80)/.13)**2)*smoothstep(-.2,.9,(u+v)*.7); t=(.16+glow)*(1-.55*smoothstep(.86,1.,rr)); q=l[a:b,e:f]
        s=smoothstep(.62,.95,q)[...,None]; C=np.clip(col*t[...,None]*1.25+.10*np.clip(glow-1.05,0,1)[...,None],0,1)*(1-s)+s*.95; rgb[a:b,e:f]=rgb[a:b,e:f]*(1-m)+C**(1/2.2)*m
    return rgb
@functools.lru_cache(4)
def beadline(panel):
    """points (cm) 1.0 cm inside the neck and arm binding"""
    from skimage.measure import find_contours
    q=12; o=st.outline(G,panel,q); t=st.zone(G,panel,'trim',q); o,t=[z if z.ndim==2 else z[...,-1] for z in (o,t)]; H,W=o.shape; t=t.copy(); t[int(45*q):]=0
    d=cv2.distanceTransform((t<.5).astype(np.uint8),cv2.DIST_L2,5)/q; pts=[]
    for c in find_contours(d,.95):
        c=c[:,::-1]/q; k=o[np.clip((c[:,1]*q).astype(int),0,H-1),np.clip((c[:,0]*q).astype(int),0,W-1)]>.5; run=[]
        for p,ok in list(zip(c,k))+[(None,False)]:
            if ok: run.append(p)
            else:
                if len(run)>60: r=np.array(run); s=np.r_[0,np.cumsum(np.hypot(*np.diff(r,axis=0).T))]; n=int(s[-1]/.62); v=(np.arange(n)+.5)*s[-1]/n; pts+=list(zip(np.interp(v,s,r[:,0]),np.interp(v,s,r[:,1])))
                run=[]
    return np.array(pts)
@functools.lru_cache(4)
def beads(panel,W,H,pp): b=M.studs(beadline(panel)*pp,W,H,pp,'dome',5.0,shadow=.5).astype(np.float32); b[...,0]=b[...,:3].mean(-1); return b
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel not in BOX: return None
    H,W=cv.shape[:2]; P=beadline(panel)
    if len(P): b=beads(panel,W,H,pp).copy(); b[...,:3]=ramp(b[...,0],c['m2']); over(cv,b,0,0)
    x0,y0,x1,y1=BOX[panel]; w,h=int(round((x1-x0)*pp)),int(round((y1-y0)*pp)); l,a,d=base(panel,w,h); k1,k2,k3=c['g']
    rgb=ramp(l**k1,c['m1'])*d[...,:1]+ramp(l**k2,c['m2'])*d[...,1:2]+ramp(l**k3,c['ps'])*d[...,2:]; rgb=paint_cabs(rgb,l,panel,c,pp)
    col,k=c['sh']; pad=lambda q,dx,dy:cv2.warpAffine(q,np.float32([[1,0,dx*pp],[0,1,dy*pp]]),(w,h))
    sh=1-(1-.75*blur(pad(a,.12,.18),.12*pp))*(1-.5*blur(pad(a,.45,.65),.4*pp))*(1-.25*blur(pad(a,1.0,1.5),1.1*pp)); sh=np.clip(sh*k,0,1)
    A=a+sh*(1-a); C=(rgb*a[...,None]+hex2rgb(col)*(sh*(1-a))[...,None])/np.maximum(A,1e-4)[...,None]
    return over(cv,np.dstack([C,A]).astype(np.float32),int(round(x0*pp)),int(round(y0*pp)))
