import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools
def _mod(n):
    k='col12_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
G='wide-leg-pants'
META=dict(id='wide-leg-pants-12', garment=G, hour='12', name='Columns',
  line='Each leg is one pier of a cathedral. The waistband is what they are holding up.',
  story='Two clustered stone piers, engraved in line only: wind-blown leaves at the hip, a carved ring at each knee, a plinth at the hem, all lit from the same side front and back. One has cracked, and has been mended the way masons do it, with brass. On the back of the right leg the builders left their marks, and signed for the job: XII.',
  technique='Two-colour water-based screen print, cut as a line engraving at 5.2 lines per cm with no tints or halftones; the crack and its cramps are a third screen in metallic gold, which also gilds the leaves on the blue and the black.',
  print='All over, front and back, waistband to hem. Capital 6 to 30 cm below the waist, shaft ring at the knee (62 cm), base from 88 cm to the hem. Builders\' marks: back right leg, 67 to 85 cm down.',
  hero='front', lead=4, crop=('front',47.5,9.6),
  colors=[dict(lat='66N',name='Carrara Frost',garment='#eceeed',ink='#16203f',leaf='#16203f',gold='#b98328',swatch=['#16203f','#b98328'],sheen=.5),
          dict(lat='23N',name='Bath Stone',garment='#dcc294',ink='#143a30',leaf='#143a30',gold='#a8481c',swatch=['#143a30','#a8481c'],sheen=.5),
          dict(lat='0',name='Lapis and Leaf',garment='#1d35b4',light=1,ink='#f4ecd8',leaf='#ffb92e',gild='#86360b',gold='#ffb92e',swatch=['#f4ecd8','#ffb92e'],sheen=.6),
          dict(lat='23S',name='Pink Verona',garment='#e6a99c',ink='#4a0a1e',leaf='#4a0a1e',gold='#c4391d',swatch=['#4a0a1e','#c4391d'],sheen=.5),
          dict(lat='66S',name='Nave, Lights Off',garment='#101114',light=1,dim=1,ink='#b9bcc4',leaf='#e9a22e',gild='#120a05',gold='#f0a62c',swatch=['#b9bcc4','#f0a62c'],sheen=.5)])
@functools.lru_cache(8)
def plate(leg,side,w,h):
    m=_mod('geo').master(leg,side); W=int(round(w)); H=h; return cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA if W<m.shape[1] else cv2.INTER_CUBIC).astype(np.float32)/255
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; side='f' if panel=='front' else 'b'; w=int(round(38.5*pp)); mid=int(round(37.5*pp))
    a=plate('R' if side=='f' else 'L',side,w,H)[:,:mid]; b=plate('L' if side=='f' else 'R',side,w,H)
    # the canvas-right leg is drawn in its own frame, whose outer edge is on the right
    P=np.zeros((H,W,4),np.float32); P[:,:mid]=a; q=b[:,:W-mid]; P[:,mid:mid+q.shape[1]]=q
    k=P[...,1 if c.get('light') else 0]; leaf=P[...,2:3]
    if c.get('dim'): k=k*np.maximum(smoothstep(.42,.86,blur(k,.22*pp)),leaf[...,0])      # lights off: only the lit edge of each shaft survives
    col=hex2rgb(c['ink'])*(1-leaf)+hex2rgb(c['leaf'])*leaf
    if c.get('gild'):                                                                   # gilded leaves: a solid of gold with the engraving printed into it
        dk=np.clip(P[...,0:1],0,1); col=hex2rgb(c['ink'])*(1-leaf)+(hex2rgb(c['leaf'])*(1-dk)+hex2rgb(c['gild'])*dk)*leaf; k=k*(1-leaf[...,0])+leaf[...,0]
    cv=np.dstack([np.broadcast_to(col,(H,W,3)),k]).astype(np.float32); return over(ink(P[...,3],c['gold']),cv) if not c.get('light') else over(cv,ink(P[...,3],c['gold']))
