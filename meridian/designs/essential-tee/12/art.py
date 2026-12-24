import sys, os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from atelier import *
from atelier import light as Lt
import studio as st
from field import field, EX, EY, Q
G='essential-tee'
CLEAR=((.3707,.5096),)
QD=((12.03,2.5),(29,6),(33,74))
META=dict(id='essential-tee-12', garment=G, hour='12', name='The Floor',
  line='No words. Just noon, coming through a tall window and landing on you.',
  story='In 1655 a hole in a cathedral roof and a line of metal across the floor told a city when it was noon. This is that light, that line, and the moment they meet on you. Third look: one pane is missing exactly where the line runs, and a bird has landed on the ironwork.',
  technique='Water-based high-density screen print on cut panels: 4-colour simulated process over a soft underbase, plus one brushed brass foil. Printed before sewing so the light turns the side seam without a break.',
  print='Front: light patch 50 x 78 cm, from the wearer\'s right shoulder to the left hip, off the side seam; brass line 0.5 cm wide, collar to hem on the centre front. Back: brass line on the spine, light spill at the wearer\'s left side.',
  colors=[
    dict(lat='66N', name='Blue Glass', garment='#edf0f0', swatch=['#1b3fc0','#8fc2f5','#262f66','#b98a35'], mode='glass', quad=QD, glass=dict(colors=['#0c2cd0','#2468f4','#6db0fb','#c4e2ff','#2f2fc8','#128fd0'],p=[.27,.29,.22,.09,.07,.06]), shade='#2c3870', shade_a=.36, lead='#1c2450'),
    dict(lat='23N', name='Dry Stone', garment='#b8874f', swatch=['#fff6dc','#5a3014','#e8b868'], mode='mid', quad=QD, light=['#7a4a20','#c98a44','#ffd690','#fff4d6','#ffffff'], shade='#4a240c', shade_a=.62),
    dict(lat='0', name='Cardinal', garment='#c3122b', swatch=['#ffe08a','#ff8a1e','#d9a440'], mode='mid', quad=QD, light=['#c3122b','#f2491a','#ff9d2e','#ffdf86','#fffbe6'], shade='#5a0418', shade_a=.55),
    dict(lat='23S', name='Damson', garment='#3c2030', swatch=['#ff8f6b','#ffd9bd','#c08a34'], mode='mid', quad=QD, light=['#4a1c2a','#b83a44','#ff8a66','#ffc9a4','#fff1e2'], shade='#12060e', shade_a=.5),
    dict(lat='66S', name='Vespers', garment='#121215', swatch=['#ffe7bd','#e09040','#b98a3a'], mode='dark', quad=QD, light=['#1a0d08','#8a3a12','#e09040','#ffe0a8','#fffaf0'], glow='#c8843c')])
BX=39.6; BW=.50
def _side(panel,pp):
    """x (cm) of the wearer's-left side seam for every row: front right edge or back left edge"""
    o=st.outline(G,panel,10)>.5; H=o.shape[0]; e=np.empty(H)
    for y in range(H):
        xs=np.where(o[y])[0]; xs=xs[(xs>90)&(xs<700)]; e[y]=((xs.max()+1)/10 if panel=='front' else xs.min()/10) if len(xs) else np.nan
    y=np.arange(H)/10; ok=(y>33)&(y<76.5)&np.isfinite(e); k=np.polyfit(y[ok],e[ok],1); return k
def sunlight(panel,c,pp,stone=False):
    """irradiance on this panel, 1 = full noon"""
    L=field(QD,stone=True,clear=CLEAR) if stone else field(QD,glass=c.get('glass'),clear=CLEAR,leaves=0); W,H=st.size(G,panel,pp); X,Y=np.meshgrid((np.arange(W)+.5)/pp,(np.arange(H)+.5)/pp); X=X.astype(np.float32); Y=Y.astype(np.float32)
    if panel=='back':
        kf,kb=_side('front',pp),_side('back',pp); X=X-(kb[0]*Y+kb[1])+(kf[0]*Y+kf[1])
    X=X.astype(np.float32); sc=Q/pp
    if sc>1.2: s=.42*sc; L=cv2.GaussianBlur(L,(0,0),s)
    return np.maximum(cv2.remap(L,(X-EX[0])*Q-.5,(Y-EY[0])*Q-.5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT),0)
def brass(panel,L,c,pp):
    """the meridian line: butt-jointed brass strip let into the cloth, two pins a joint. L = scalar light"""
    W,H=st.size(G,panel,pp); I=st.spec(G)['landmarks'][panel]; y0=I['neck_body_y']+.12; pw=int(math.ceil(1.6*pp))|1; x0=int(round(BX*pp-pw/2)); u=((np.arange(pw)+.5+x0)/pp-BX)[None].astype(np.float32); v=((np.arange(H)+.5)/pp)[:,None].astype(np.float32); aa=lambda d: np.clip(d*pp+.5,0,1)
    body=aa(BW/2-np.abs(u))*aa(v-y0); jt=(v-y0)%14.; joint=np.minimum(jt,14.-jt); r=np.random.default_rng(3); Lz=L[:,x0:x0+pw]
    # long brushed grain, softer rolled edges, slow tonal drift per length
    gr=cv2.GaussianBlur(r.standard_normal((900,64)).astype(np.float32),(.6,.6) if 0 else (0,0),sigmaX=.7,sigmaY=26); gr/=gr.std(); gx=np.broadcast_to((u/BW+.5)*40+10,(H,pw)).astype(np.float32); gy=np.broadcast_to((v*11)%880+8,(H,pw)).astype(np.float32); gr=cv2.remap(gr,gx,gy,cv2.INTER_LINEAR)
    seg=np.floor((v-y0)/14.).astype(int); tone_=np.array([.0,.06,-.05,.03,-.03,.05,-.02])[np.clip(seg,0,6)]; ed=np.clip(1-np.abs(np.abs(u)-BW/2+.045)/.05,0,1); side=np.where(u<0,1,-1)
    s=.44+tone_+.085*gr+.20*ed*side-.10*(u/BW*2); s=s*(1-.75*aa(.022-joint))
    for dy in (1.0,):
        d=np.hypot(u,joint-dy); s=np.where(d<.10,.40+(u+(joint-dy)*0)/-.10*.18,s); s=s*(1-.7*np.clip(1-np.abs(d-.105)*pp/max(1.,.02*pp),0,1)*(pp>25))
    dark=ramp(np.clip(s,0,1),c.get('brass_dark',['#1d1206','#5c3f14','#9b7230','#c79c4c','#ecd08a'])); lit=ramp(np.clip(.52+(s-.42)*1.5,0,1),c.get('brass_lit',['#8a5312','#d99a2c','#ffd263','#fff0b8','#ffffff'])); k=smoothstep(.10,.85,Lz)[...,None]; rgb=dark*(1-k)+lit*k
    a=np.zeros((H,W,4),np.float32); g=aa(BW/2+.035-np.abs(u))*aa(v-y0+.03)*(1-body); al=body+g*c.get('groove',.55); rgb=np.where((body/np.maximum(al,1e-4))[...,None]>.5,rgb,rgb*0+hex2rgb('#0b0703')); a[:,x0:x0+pw,:3]=rgb; a[:,x0:x0+pw,3]=al; return a
def along(panel,c,pp,S):
    """0 at the far (soft) end of the patch, 1 at the sill"""
    W,H=S.shape[1],S.shape[0]; (x0,y0),(wx,wy),(hx,hy)=c['quad']; X,Y=grid(W,H,pp,False); X=X-x0+(53 if panel=='back' else 0); Y=Y-y0; return np.clip((wx*Y-wy*X)/(wx*hy-wy*hx),-.1,1.1)
def stone(panel,c,pp):
    """soft silhouette of the whole window opening (glass + lead + mullions), for the cloth whose shade has to be printed"""
    return np.clip(sunlight(panel,c,pp,stone=True),0,1)
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    L=sunlight(panel,c,pp); S=L if L.ndim==2 else L.max(-1); W,H=S.shape[1],S.shape[0]; mode=c['mode']; cloth=c['garment']
    n=noise(W,H,.05*pp,11,2)-.5; big=noise(W,H,7*pp,12,3)-.5; t=along(panel,c,pp,S); lo,hi=c.get('fall',(.62,1.10)); F=lo+(hi-lo)*smoothstep(0,1,t); T=S*F*(1+.12*n+.20*big)
    cs=np.clip(S,0,1); near=Lt.soft(cs,1.2*pp); far=Lt.soft(cs,4.5*pp)
    if L.ndim==2:
        lay=np.dstack([ramp(np.clip(T/1.25,0,1),c['light']),np.clip(S*1.5,0,1)**.8]).astype(np.float32)
        if mode=='dark': sp=(near*.55+far*.6)*F; a=ink(np.clip(sp*c.get('spill',.30),0,1)*(1-.0*cs),c['glow'])
        else: a=ink((1-np.exp(-1.8*(near*.8+far*.9)))*c['shade_a'],c['shade'])
        a=over(a,lay)
    else:
        # coloured light on white cloth: the pool of shade makes the white read as light, the leads stay dark
        m=np.maximum(L.max(-1,keepdims=True),1e-3); hue=np.clip(L/m,0,1)**(1/2.2); dens=np.clip(L@np.float32([.3,.5,.2]),0,1)**(1/2.2)
        gl=stone(panel,c,pp); a=ink((1-np.exp(-1.7*(near*.7+far*.9)))*c['shade_a'],c['shade']); a=over(a,ink(gl*.80*(.55+.45*smoothstep(0,.8,t)),c['lead'])); al=np.clip(S*1.6,0,1)**.8*(.72+.26*smoothstep(-.1,.8,t))
        a=over(a,np.dstack([np.clip(hue*(1+.10*n+.16*big)[...,None],0,1),al]).astype(np.float32))
    a=over(a,brass(panel,S*F*1.05,c,pp)); a[...,3]=np.where(a[...,3]<.006,0,a[...,3]); return np.clip(a,0,1).astype(np.float32)
