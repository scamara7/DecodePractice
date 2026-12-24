import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools
_k='playbook06_board'
if _k in sys.modules: B=sys.modules[_k]
else: _s=importlib.util.spec_from_file_location(_k,f'{HERE}/board.py'); B=importlib.util.module_from_spec(_s); sys.modules[_k]=B; _s.loader.exec_module(B)
G='football-jersey'
META=dict(id='football-jersey-06', garment=G, hour='06', name='Playbook',
  line='The number is the play. The 1 is a comeback route, the 2 goes the long way round.',
  story='Half time, and the coach has one piece of chalk left. The 1 runs straight up the field, plants and comes back to the ball; the 2 is everybody else. Behind it you can still see the play he rubbed out, and the word he rubbed out twice.',
  technique='Matte water-based screen print through a stochastic screen, two chalk colours over one transparent dust pass; the light bodies are drawn again in marker and printed as flat discharge.',
  print='Back: number 43 cm tall, top edge 12.5 cm down, whole play 50 x 70 cm to the hem. Front: number 33 cm tall at y 25, circled note under it, snap count down the left sleeve.',
  colors=[dict(lat='66N', name='Dry Erase', garment='#eef1f1', swatch=['#14161b','#d4281f'], tool='marker', main='#14161b', acc='#d4281f', rub=('#5d6d8f',.42), dust=None),
          dict(lat='23N', name='Legal Pad', garment='#f4c93a', swatch=['#1c2f8c','#c3281c'], tool='marker', main='#1c2f8c', acc='#c3281c', rub=('#8a6a10',.40), dust=None),
          dict(lat='0',   name='Home Field', garment='#0b7f3f', swatch=['#fbfaf2','#ffd52e'], tool='chalk', main='#fbfaf2', acc='#ffd52e', rub=('#e9f2e4',.75), dust='#f2f4ea'),
          dict(lat='23S', name='Red Clay', garment='#7d3420', swatch=['#fbeedb','#8fd0dc'], tool='chalk', main='#fbeedb', acc='#8fd0dc', rub=('#f3d3b8',.70), dust='#f6dcc4'),
          dict(lat='66S', name='Slate', garment='#141817', swatch=['#f4f3ec','#ffcf3f'], tool='chalk', main='#f4f3ec', acc='#ffcf3f', rub=('#dfe6e2',.62), dust='#eceee8')],
  hero='back', lead=4, crop=('back',44,10))
def _fit(a,W,H): return a if a.shape[:2]==(H,W) else cv2.resize(a,(W,H),interpolation=cv2.INTER_AREA if W<a.shape[1] else cv2.INTER_CUBIC).clip(0,1)
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; I=st.spec(G)['landmarks'][panel]; rub=_fit(B.rubbed(panel),W,H)
    M=_fit(B.layer(panel,c['tool'],'main'),W,H); A=_fit(B.layer(panel,c['tool'],'acc'),W,H)
    cv=over(cv,ink(rub*c['rub'][1],c['rub'][0]))
    if c['dust']: cv=over(cv,ink(B.fall(W,H,pp,I['hem_y'],I['centre_x'])*.8,c['dust']))
    for L,h in ((A,c['acc']),(M,c['main'])):
        a=L[...,1]; col=hex2rgb(h)[None,None]
        col=np.clip(col,.02,1)**np.clip(L[...,0:1]*3,.6,2.4) if c['tool']=='marker' else np.broadcast_to(col,a.shape+(3,))
        cv=over(cv,np.dstack([col,a]).astype(np.float32))
    return cv
