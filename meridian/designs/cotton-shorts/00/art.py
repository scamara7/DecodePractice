import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *
import studio as st, importlib.util, functools
sp=importlib.util.spec_from_file_location('casino00_carpet',f'{HERE}/carpet.py'); C=sys.modules.get('casino00_carpet') or importlib.util.module_from_spec(sp)
if 'casino00_carpet' not in sys.modules: sys.modules['casino00_carpet']=C; sp.loader.exec_module(C)
G='cotton-shorts'
def yarn(ground,tone,dark,cream,hot,gold,cool,pink): return dict(yarns=[ground,tone,dark,cream,hot,gold,cool,pink],garment=ground)
META=dict(id='cotton-shorts-00', garment=G, hour='00', name='Casino Carpet',
  line='Casinos have no clocks. This is the carpet of one that is made of nothing else.',
  story='A true Axminster repeat, 324 by 216 tufts, drawn one knot at a time. The roulette wheel has twelve pockets and its hands say five to midnight; the other clock gave up around four and is running down the ribbon. Look into the ground: every dot is a small clock, and every one of them is wrong.',
  technique='Eight-colour all-over jacquard loop terry, cut and carved like carpet pile; hems bound with a serged carpet edge; solid rib waistband.',
  print='All over, front and back, 40.5 x 27 cm repeat centred on the fly and matched at the side seams; 1.3 cm serged binding on both hems.',
  crop=('front',21.5,11.0), hero='front', lead=2,
  colors=[dict(lat='66N',name='Ice Bucket',swatch=['#1d2c56','#86b3d9','#e9643c','#d9b45e'],trim='#1d2c56',bind='#e9643c',**yarn('#d3deea','#b9c9dc','#1d2c56','#fbf6ea','#e9643c','#d9b45e','#86b3d9','#b9a4d8')),
          dict(lat='23N',name='Buffet Line',swatch=['#c2491d','#7c8436','#f0a92e','#4b2413'],trim='#4b2413',bind='#f0a92e',**yarn('#d79a52','#c98a41','#3d1c10','#fbeccb','#c2491d','#f3b334','#737c30','#8c3f24')),
          dict(lat='0',name='Comped Suite',swatch=['#4a1a7c','#f3452a','#12aaa8','#f94a9a'],trim='#f3452a',bind='#fbb21f',**yarn('#4a1a7c','#64309c','#190a26','#fdeccd','#f3452a','#fbb21f','#12aaa8','#f94a9a')),
          dict(lat='23S',name='Last Hand',swatch=['#6b1522','#d8652a','#3c7f78','#e3a94c'],trim='#23100f',bind='#3c7f78',**yarn('#6b1522','#7f2430','#1f0c0e','#f1dcb8','#d8652a','#e3a94c','#3c7f78','#b98a7a')),
          dict(lat='66S',name='Black Light',swatch=['#0c0c14','#b8ff2e','#ff4fc3','#23d5ff'],trim='#0c0c14',bind='#b8ff2e',**yarn('#101019','#1f1d38','#07070c','#d9f7e6','#ff5a24','#b8ff2e','#23c8ff','#ff3fbe'))])
def hem(panel,pp):
    """y of the hem under every column"""
    o=st.outline(G,panel,pp)>.5; H=o.shape[0]; y=H-np.argmax(o[::-1],0).astype(np.float32); return y/pp
def art(panel,c,pp):
    if panel not in('front','back'): return None
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; pal=np.stack([hex2rgb(h) for h in c['yarns']]); im=C.carpet(W,H,pp,pal,0,c.get('gain',1.2))
    a=1-st.zone(G,panel,'trim',pp); yh=hem(panel,pp); Y,X=np.mgrid[0:H,0:W].astype(np.float32); Y=(Y+.5)/pp; X=(X+.5)/pp; d=yh[None]-Y; m=smoothstep(1.38,1.38-1.5/pp,d)*(yh[None]>49.5)
    u=(X+d*.28)/.21; f=u-np.floor(u); s=np.sin(np.pi*f); L=(.45+.62*s**.6)*(.93+.12*np.modf(np.sin(np.floor(u)*12.9898)*43758.5)[0])*(1-.35*smoothstep(.95,1.4,d)-.25*smoothstep(.35,0,d))
    b=np.clip(hex2rgb(c['bind'])**2.2*L[...,None]*1.12,0,1)**(1/2.2); sh=1-.38*np.clip(1-(d-1.38)/.3,0,1)*(d>1.3)*(yh[None]>49.5); im=im*sh[...,None]; im=im*(1-m[...,None])+b*m[...,None]
    cv[...,:3]=im; cv[...,3]=a; return cv.clip(0,1).astype(np.float32)
