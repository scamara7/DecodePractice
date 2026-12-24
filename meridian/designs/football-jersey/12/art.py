import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools
def _mod(n):
    k='fj12_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
paint=_mod('paint'); G='football-jersey'
def met(steel,gilt,leather,mail,plack=None): return dict(steel=steel,gilt=gilt,leather=leather,mail=mail,plack=plack or steel)
META=dict(id='football-jersey-12', garment=G, hour='12', name='Plate', hero='front', lead=0, crop=('front',44.5,21),
  line='Football pads are armour, so here is the armour: a full gothic harness, polished, number 12.',
  story='Fluted shoulders, a keeled breastplate and five lames at the hem, drawn full size so the seams of the shirt fall where a real harness is jointed. The steel mirrors open sky above and dark ground below. Every border is etched with oak leaves, acorns and the hours, and the number is split by the keel.',
  technique='All-over sublimation on 240 g satin-back mesh, cut and sewn from printed panels; the collar rib is dyed to match.',
  print='Front and back, all over, sleeves included, 1 cm bleed. Number 12 is 23 cm tall on the front and 24 cm on the back.',
  colors=[
    dict(lat='66N',name='White Harness',garment='#cfd8e0',trim='#1a2536',swatch=['#dfe8f0','#1d2a3c','#c9a45a'],metal=met('#f2f5f8','#f0c878','#3a2a22','#aab4c0'),sky='#cfe2f7',gnd='#8a7460',gndk=1.9,sun='#fff6e8',etch='#121a26',orn='#eef3f7',netch='#0e1624',norn='#f2cf86',nrim='#f2cf86',exp=.0,sheen=.9),
    dict(lat='23N',name='Gilt Bronze',garment='#b98a45',trim='#3a1410',swatch=['#e2b25c','#43150f','#fff0cf'],metal=met('#f4c77c','#fff0d8','#4a1a14','#a87c48'),sky='#ffeccb',gnd='#7a3a22',gndk=1.8,sun='#fff2da',etch='#2c0d08',orn='#ffe0a0',netch='#3a0d0a',norn='#ffdf9c',nrim='#fff0d4',exp=.02,sheen=.9),
    dict(lat='0',name='Enamelled Red',garment='#b3101c',trim='#f2b43c',swatch=['#d3141f','#ffc14a','#1a0508'],metal=met('#c2101c','#ffc65a','#1a0a0a','#5c1016'),sky='#ffffff',gnd='#6a2030',sun='#fff4e4',skyk=1.0,con=1.5,gndk=1.6,coat=1.55,coatk=.55,etch='#1a0306',orn='#ffc861',netch='#160205',norn='#ffcf72',nrim='#ffd27a',exp=.18,sheen=1.0),
    dict(lat='23S',name='Heat Blued',garment='#3b3f7a',trim='#c8763a',swatch=['#3f5fc0','#b0562e','#e9c9a2'],metal=met('#5f7fe0','#f2a878','#4a2216','#7a5a86','#a06ad0'),con=1.4,gndk=1.6,coat=1.0,coatk=.5,sky='#dfe8ff',gnd='#b0603a',sun='#ffd9b8',etch='#120f24',orn='#f4b98c',netch='#120d22',norn='#ffc9a0',nrim='#ffc39a',exp=.15,sheen=1.0),
    dict(lat='66S',name='Black Harness',garment='#141518',trim='#0b0b0d',swatch=['#2b2e34','#e8ecf0','#8d949e'],metal=met('#4a4e57','#d9dee6','#0c0c0e','#34373d'),sky='#dfe9f5',gnd='#4a4038',sun='#ffffff',etch='#050506',orn='#d9dee5',netch='#dfe4ea',norn='#141519',nrim='#f4f6f8',riml=.2,exp=.05,sheen=1.0)])
@functools.lru_cache(12)
def pic(part,lat,W): return paint.paint(part,W,next(c for c in META['colors'] if c['lat']==lat))
def art(panel,c,pp):
    if panel not in('front','back'): return None
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; n=max(W,int(round(108.4*14))) if W<2600 else W; im=pic(panel,c['lat'],n)
    if n!=W: im=cv2.resize(im,(W,int(round(W*im.shape[0]/im.shape[1]))),interpolation=cv2.INTER_AREA)
    h=min(H,im.shape[0]); cv[:h]=im[:h]; return cv
