import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
from atelier import light as Lt
import studio as st, functools
G='basketball-jersey'
META=dict(id='basketball-jersey-06', garment=G, hour='06', name='Three Tenths',
  line='The whole jersey is the scoreboard, the clock is all but gone, and it is your ball.',
  story='Every hole in the mesh is a lamp and the number is simply the lamps that are on. The front stops at 0:00.3, the least time in which you can still catch and shoot. The back reads 0:00.0, and the backboard lights are on around the neck and arms.',
  technique='All-over sublimation on cut mesh panels, then a raised clear gel dome on every lit lamp. Silicone light-strip binding is printed, heat-bonded and gloss coated.',
  print='Front: 12 is 38 x 35 cm, top edge 11 cm below the neck; clock 22 cm wide above it, BONUS 23 cm below. Back: MERIDIAN 31 cm, 12 at 38 x 35 cm, clock under it. Unlit lamps on a 0.8 cm grid run off every edge.',
  colors=[
    dict(lat='66N', name='Cold Start', garment='#c9dbe2', swatch=['#0b1222','#8fa9b4','#ff3b22'], mode='lcd', on='#0a1020', on2='#0a1020', off='#7d99a6', strip='#ff3b22', dead=.35),
    dict(lat='23N', name='Maple', garment='#d99a4e', swatch=['#17100d','#fff4dc','#c22a1a'], mode='flip', on='#17100d', on2='#fff4dc', off='#c98740', strip='#e0301a', plank=True),
    dict(lat='0', name='Live Feed', garment='#1433d6', swatch=['#e6ff2e','#ff4fa0','#0a1c86'], mode='led', on=['#4a7a00','#b4ee00','#e2ff1e','#faffa8'], on2=['#7a0040','#ff2f8a','#ff7cbc','#ffe2f0'], glow='#c8ff20', glow2='#ff3f98', off='#0d238f', strip='#ff3f98'),
    dict(lat='23S', name='Last Minute', garment='#4a0f14', swatch=['#ff3a20','#fff0e0','#2b070b'], mode='led', on=['#5a0400','#ff2a10','#ff5a3a','#ffe2d4'], on2=['#6a4a3a','#e8c8b0','#fff0e0','#ffffff'], glow='#ff2a10', glow2='#e8b496', off='#2b070b', strip='#ff3a20'),
    dict(lat='66S', name='Lights Out', garment='#0d0e11', swatch=['#ffae1a','#ff3a1a','#2a2b30'], mode='led', on=['#4a1600','#ff7a00','#ffb52a','#fff6d8'], on2=['#4a1600','#ff7a00','#ffb52a','#fff6d8'], glow='#ff8410', glow2='#ff8410', off='#24262c', strip='#ff2a18')])
P=.80; CX=32.                                   # lamp pitch in cm, centre line
F={'0':'.###.|#...#|#...#|#...#|#...#|#...#|.###.','3':'#####|...#.|..#..|...#.|....#|#...#|.###.',':':'.|.|#|.|#|.|.','.':'.|.|.|.|.|.|#','B':'####.|#...#|#...#|####.|#...#|#...#|####.','O':'.###.|#...#|#...#|#...#|#...#|#...#|.###.','N':'#...#|##..#|##..#|#.#.#|#..##|#..##|#...#','U':'#...#|#...#|#...#|#...#|#...#|#...#|.###.','S':'.####|#....|#....|.###.|....#|....#|####.',
   'M':'#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#','E':'#####|#....|#....|####.|#....|#....|#####','R':'####.|#...#|#...#|####.|#.#..|#..#.|#...#','I':'#|#|#|#|#|#|#','D':'####.|#...#|#...#|#...#|#...#|#...#|####.','A':'..#..|.#.#.|#...#|#...#|#####|#...#|#...#'}
def line(s): g=[np.array([[ch=='#' for ch in r] for r in F[k].split('|')]) for k in s]; sp=np.zeros((7,1),bool); return np.hstack([x for k in g for x in (k,sp)][:-1])
ONE=[(7,0),(15,0),(15,44),(7,44),(7,14),(0,14),(0,7)]
TWO=[(8,0),(20,0),(28,8),(28,21),(13,36),(28,36),(28,44),(0,44),(0,37),(20,17),(20,10),(18,8),(10,8),(8,10),(8,14),(0,14),(0,8)]
def twelve():
    """our own numerals, set lamp by lamp"""
    Y,X=np.mgrid[0:44,0:47]+.5; m=np.zeros((44,47),bool)
    from shapely.geometry import Polygon, Point
    for pts,dx in ((ONE,0),(TWO,19)):
        q=Polygon(pts).buffer(.02)
        for j in range(44):
            for i in range(47): m[j,i]|=q.contains(Point(X[j,i]-dx,Y[j,i]))
    return m
@functools.lru_cache(None)
def board(panel):
    """lamp states on the shared grid: 0 off, 1 number, 2 clock and words. Row 0 starts at the top of the canvas, column 40 sits on the centre line"""
    B=np.zeros((112,81),np.uint8)
    def put(m,y,v): r=int(round(y/P)); c=40-m.shape[1]//2; B[r:r+m.shape[0],c:c+m.shape[1]][m]=v
    if panel=='front': put(line('0:00.3'),21.6,2); put(twelve(),29.6,1); put(line('BONUS'),68.,2)
    else: put(line('MERIDIAN'),17.6,2); put(twelve(),26.4,1); put(line('0:00.0'),64.8,2)
    return B
def geometry(panel,pp):
    W,H=st.size(G,panel,pp); X,Y=np.meshgrid((np.arange(W,dtype=np.float32)+.5)/pp,(np.arange(H,dtype=np.float32)+.5)/pp); gx=(X-CX)/P+40.5; gy=Y/P; i=np.clip(np.floor(gx).astype(int),0,80); j=np.clip(np.floor(gy).astype(int),0,111); return (gx-np.floor(gx)-.5)*P,(gy-np.floor(gy)-.5)*P,i,j
def halo(B,v,panel,pp,sig):
    """light from the lamps in state v, blurred on a coarse grid; sig in cm"""
    q=8; m=(B==v).astype(np.float32); m=cv2.resize(m,None,fx=q,fy=q,interpolation=cv2.INTER_NEAREST); m=cv2.GaussianBlur(m,(0,0),sig/P*q,borderType=cv2.BORDER_CONSTANT); W,H=st.size(G,panel,pp); X=(((np.arange(W)+.5)/pp-CX)/P+40.5)*q-.5; Y=(np.arange(H)+.5)/pp/P*q-.5; X,Y=np.meshgrid(X.astype(np.float32),Y.astype(np.float32)); return cv2.remap(m,X,Y,cv2.INTER_LINEAR)
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    B=board(panel); u,v,i,j=geometry(panel,pp); S=B[j,i]; W,H=S.shape[1],S.shape[0]; aa=lambda d: np.clip(d*pp+.5,0,1); r=np.hypot(u,v); a=np.zeros((H,W,4),np.float32); SL=strip_light(panel,pp); rnd=np.random.default_rng(12); jit=rnd.uniform(-1,1,B.shape+(3,)).astype(np.float32); mode=c['mode']
    if mode=='led':
        R=.325; n1,n2=halo(B,1,panel,pp,.45),halo(B,2,panel,pp,.45); w1,w2=halo(B,1,panel,pp,2.6),halo(B,2,panel,pp,2.6)
        E=Lt.lin(c['glow'])*(n1*.42+w1*.22)[...,None]+Lt.lin(c['glow2'])*(n2*.34+w2*.22)[...,None]
        if SL is not None: E=E+Lt.lin(c['strip'])*(SL*1.15)[...,None]
        a=Lt.emit(E.astype(np.float32),c['garment'])
        # unlit lamp: smoked dome in a black seat
        dome=np.clip(1-(r/R)**2,0,1)**.5; sh=.34+.30*(-(u+v)/R*.5)+.22*dome; spec=np.exp(-((u+.10)**2+(v+.11)**2)/.0021); body=hex2rgb(c['off'])*(.45+sh)[...,None]+spec[...,None]*.20; body+=np.clip(E,0,1)**.45*(.25*dome+.35*np.clip((r-.15)/.15,0,1))[...,None]*.6
        off=np.dstack([np.clip(body,0,1),aa(R-r)]).astype(np.float32); seat=ink(aa(R+.035-r)*.75,mix(c['garment'],'#000000',.72)); a=over(a,seat); a=over(a,off)
        for k,(st_,gl) in enumerate(((c['on'],n1),(c['on2'],n2))):
            m=S==k+1
            if not m.any(): continue
            g=1+.05*jit[j,i,0]; t=np.clip((.40+.62*np.exp(-(r/.19)**2)+.10*np.exp(-((r-.215)/.03)**2))*g,0,1); lay=np.dstack([ramp(t,[(0,st_[0]),(.34,st_[1]),(.60,st_[2]),(1,st_[3])]),aa(R-r)*m]).astype(np.float32); a=over(a,lay)
    elif mode=='flip':
        a=flip(a,S,u,v,r,i,j,jit,c,pp,aa)
    else: a=lcd(a,S,panel,u,v,i,j,jit,c,pp,aa)
    if SL is not None and mode!='led': b=ink(np.clip(SL*1.0,0,.8),c['strip']); a=over(a,b,mode='multiply') if 0 else over(b,a)
    tr=np.clip((RIB-binding(panel,pp)[0])*pp+.5,0,1); keep=1-np.clip(tr*1.0,0,1); a[...,3]*=keep; return np.clip(over(a,strip(panel,c,pp,tr)),0,1)
def plank():
    """unlit discs are toned like maple boards on a court: 5 lamps wide, staggered ends"""
    r=np.random.default_rng(4); T=np.ones((112,81),np.float32)
    for b in range(17):
        y=-int(r.integers(0,30))
        while y<112: L=int(r.integers(22,46)); T[max(y,0):max(y+L,0),b*5:b*5+5]=r.uniform(.86,1.10); y+=L
    return T
def flip(a,S,u,v,r,i,j,jit,c,pp,aa):
    """electromechanical discs: a lit one shows its enamel face, an unlit one its back; each hangs at its own small angle"""
    R=.345; tilt=jit[j,i,1]*.5; notch=aa(.085-np.hypot(u-.27,v+.27)); disc=aa(R-r)*(1-notch); a=over(a,ink(aa(R+.03-r)*.55,'#3a1c08'))
    sh=.5+.5*np.clip((-(u*.7+v)/R)*.55+tilt*.5,-1,1); ax=np.exp(-((u-v)/.012)**2)*0
    if c.get('plank'):                                    # the joints between boards run in the gaps between discs
        T=plank(); W=S.shape[1]; e=np.maximum(aa(.022-np.abs(P/2-np.abs(u)))*(np.where(u>0,T[j,i]!=T[j,np.minimum(i+1,80)],T[j,i]!=T[j,np.maximum(i-1,0)])),aa(.022-np.abs(P/2-np.abs(v)))*(np.where(v>0,T[j,i]!=T[np.minimum(j+1,111),i],T[j,i]!=T[np.maximum(j-1,0),i]))); a=over(a,ink(e.astype(np.float32)*.85,'#4a2408'))
    for k,(col) in enumerate((c['off'],c['on'],c['on2'])):
        m=(S==k)
        if not m.any(): continue
        b=hex2rgb(col); b=b if k or not c.get('plank') else b*plank()[j,i][...,None]; hi=.10 if k==1 else .16; rgb=b*(.78+.34*sh)[...,None]+hi*(np.clip(sh-.62,0,1)*1.6)[...,None]; edge=np.clip(1-np.abs(r-R+.02)*pp/max(1,.018*pp),0,1)*np.where(u+v<0,.16,-.12); a=over(a,np.dstack([np.clip(rgb+edge[...,None],0,1),disc*m]).astype(np.float32))
    return a
def lcd(a,S,panel,u,v,i,j,jit,c,pp,aa):
    """liquid crystal: square cells that float a millimetre above their own shadow"""
    h=.372; q=np.maximum(np.abs(u),np.abs(v)); cell=aa(h-q); a=over(a,ink(cell*(S==0)*.36,c['off'])); W,H=S.shape[1],S.shape[0]
    on=(cell*(S>0)).astype(np.float32); d=.22; M=np.float32([[1,0,d*pp],[0,1,d*1.25*pp]]); s=cv2.GaussianBlur(cv2.warpAffine(on,M,(W,H)),(0,0),max(.05*pp,.3)); a=over(a,ink(s*.50,'#486673'))
    g=1+.03*jit[j,i,0]; col=hex2rgb(c['on'])*(1+.35*np.clip((-(u+v)/h)*.4+.2,-1,1))[...,None]*g[...,None]; a=over(a,np.dstack([np.clip(col,0,1),on*.97]).astype(np.float32)); return a
RIB=2.2; HERE=os.path.dirname(os.path.abspath(__file__)); TQ=40
@functools.lru_cache(4)
def _tube(panel):
    """distance (cm) from the free edge of the binding, drawn from the pattern outline so the strip runs true, plus the way the surface faces"""
    f=f'{HERE}/cache/tube_{panel}.npz'
    if os.path.exists(f): z=np.load(f); return z['d'].astype(np.float32),z['f'].astype(np.float32)
    o=np.array(st.spec(G)['outline'][panel]); z=st.zone(G,panel,'trim',12); H,W=z.shape; t=np.array([z[max(0,int(y*12)-3):min(H,int(y*12)+4),max(0,int(x*12)-3):min(W,int(x*12)+4)].max(initial=0) for x,y in o])>.5
    k=int(np.where(~t)[0][0]); o=np.roll(o,-k,0); t=np.roll(t,-k); e=np.flatnonzero(np.diff(np.r_[0,t.astype(int),0])); c=np.full((int(H/12*TQ),int(W/12*TQ)),255,np.uint8)
    for a,b in zip(e[::2],e[1::2]):
        p=o[a:b]; s_=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; u=np.arange(0,s_[-1],.05); q=np.stack([np.interp(u,s_,p[:,m]) for m in (0,1)],-1); n=60; pre=q[0]+(q[0]-q[12])/12*np.arange(n,0,-1)[:,None]; post=q[-1]+(q[-1]-q[-13])/12*np.arange(1,n+1)[:,None]; q=np.vstack([pre,q,post]); q=np.stack([np.convolve(np.pad(q[:,m],24,'edge'),np.hanning(27)[1:-1]/np.hanning(27).sum(),'same')[24:-24] for m in (0,1)],-1); cv2.polylines(c,[np.round(q*TQ*16).astype(np.int32)],False,0,1,cv2.LINE_8,4)
    d=cv2.distanceTransform((c>0).astype(np.uint8),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)/TQ; d=cv2.GaussianBlur(d,(0,0),2.2); gx,gy=cv2.Sobel(d,-1,1,0,scale=1/8.),cv2.Sobel(d,-1,0,1,scale=1/8.); n=np.hypot(gx,gy)+1e-5; fc=-(gx*.62+gy*.78)/n; np.savez_compressed(f,d=d.astype(np.float16),f=fc.astype(np.float16)); return d,fc
def binding(panel,pp):
    W,H=st.size(G,panel,pp); d,f=_tube(panel); up=lambda m: cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA if pp<TQ else cv2.INTER_LINEAR); return up(d),up(f)
def strip(panel,c,pp,tr):
    """silicone light strip sewn into the binding: dark on the front, on at the back, exactly as the rule book lights a backboard at zero"""
    lit=panel=='back'; d,f=binding(panel,pp); s_=np.sign(RIB/2-d); x=np.abs(d-RIB/2); f=-f*s_; aa=lambda d: np.clip(d*pp+.5,0,1); w=.56; t=np.clip(x/w,0,1); m=aa(w-x)*(tr>.02); col=c['strip']; k=np.sqrt(np.clip(1-t*t,0,1)); a=ink(np.clip(tr,0,1),c.get('bind',mix(c['garment'],'#000000',.35)))
    a=over(a,ink(aa(w+.07-x)*(tr>.02)*.8,mix(c['garment'],'#000000',.75)))
    if lit: b=np.clip(1-t,0,1); rgb=ramp(b,[(0,mix(col,'#000000',.55)),(.22,mix(col,'#000000',.12)),(.50,col),(.76,mix(col,'#ffd0b8',.38)),(1,mix(col,'#fff0e8',.80))])
    else:
        b=.42+.30*k+.22*f*t; hl=np.exp(-((x-w*.50)/(.045))**2)*np.clip(f*1.6,0,1); base=np.array(mix(col,'#120404',c.get('dead',.62))); rgb=np.clip(base*(b*1.2)[...,None]+hl[...,None]*.38,0,1)
    a=over(a,np.dstack([rgb,m]).astype(np.float32)); a[...,3]*=np.clip(tr,0,1); return a
def strip_light(panel,pp):
    """how much of the strip's light reaches the cloth"""
    if panel!='back': return None
    d,f=_tube(panel); m=(np.abs(d-RIB/2)<.5).astype(np.float32); m=cv2.resize(m,None,fx=1/5,fy=1/5,interpolation=cv2.INTER_AREA); m=np.pad(m,40); q=8.; g=cv2.GaussianBlur(m,(0,0),.9*q)*.75+cv2.GaussianBlur(m,(0,0),2.4*q)*1.0; g=g[40:-40,40:-40]; W,H=st.size(G,panel,pp); return cv2.resize(g,(W,H),interpolation=cv2.INTER_LINEAR)
