import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util
if 'robe00' not in sys.modules: s_=importlib.util.spec_from_file_location('robe00',f'{HERE}/robe.py'); sys.modules['robe00']=importlib.util.module_from_spec(s_); s_.loader.exec_module(sys.modules['robe00'])
R=sys.modules['robe00']; G='wide-leg-unisex'
def silk(ground,tone,light,a,b,dark,accent): return dict(silks=[ground,tone,light,a,b,dark,accent],garment=ground)
META=dict(id='wide-leg-unisex-00', garment=G, hour='00', name='After Hours',
  line='An expensive silk robe from two metres. A recording studio from twenty centimetres.',
  story='Every paisley is a record player: the bulb is the platter, the curl is the tonearm, and the wall around it is a whole take drawn bar by bar. The stems are patch cables, the blossoms are mixer knobs, and every VU meter in the place says five to midnight.',
  technique='Six-colour screen print on washed silk satin, 38.5 x 30 cm repeat, engineered meter-bridge border at each hem, solid ribbed waist and cuffs.',
  print='All over, front and back, one repeat per leg so both legs match and the side seams meet; 10.5 cm border directly above each cuff.',
  hero='front', lead=2, crop=('front',48.0,44.0),
  colors=[dict(lat='66N',name='Cold Mint',swatch=['#262030','#5fa595','#b9aed6','#e8b713'],trim='#262030',sheen=1.1,**silk('#e9e8e1','#d3d2cb','#262030','#5fa595','#b9aed6','#fbfaf5','#e8b713')),
          dict(lat='23N',name='Brandy Hour',swatch=['#c98a2c','#1e2a4d','#f8e9c6','#8e2f1f'],trim='#1e2a4d',sheen=1.25,**silk('#cc8f30','#b97e25','#fbeecd','#8e2f1f','#2a4a63','#1b1a2c','#f3c14b')),
          dict(lat='0',name='Green Room',swatch=['#0b6a50','#f0468c','#faecd0','#16264f'],trim='#16264f',sheen=1.3,**silk('#0b6a50','#085540','#faecd0','#f0468c','#1c2f66','#0d0f1c','#ffb22c')),
          dict(lat='23S',name='Last Orders',swatch=['#451238','#dd5f2c','#f3dfc2','#8468ad'],trim='#2a0e22',sheen=1.25,**silk('#451238','#380d2d','#f3dfc2','#dd5f2c','#8468ad','#1b0817','#f2b03e')),
          dict(lat='66S',name='Signal, No Light',swatch=['#101014','#e9dfc8','#3a3a44','#ff8a1e'],trim='#0c0c0f',sheen=1.5,**silk('#111115','#1b1b22','#cfc5b0','#2c2c37','#3d3d4b','#060608','#ff8418'))])
def art(panel,c,pp):
    if panel not in('front','back'): return None
    W,H=st.size(G,panel,pp); m,b=R.tiles(); pal=np.stack([hex2rgb(h) for h in c['silks']]); im=R.dye(m,pal,W,H,pp,0,3.2 if panel=='front' else 3.2)
    y0=93.4; j0,j1=int(round(y0*pp)),min(H,int(round((y0+10.5)*pp))); im[j0:j1]=R.dye(b,pal,W,j1-j0,pp,0,y0-j0/pp); im[j1:]=(pal[5]**2.2)
    # silk satin: long floats catching light at different heights, ink a breath darker where it sits in the twill
    if pp>=26:
        y,x=np.mgrid[0:H,0:W].astype(np.float32); u=x/pp/.032; v=y/pp/.030; i=np.floor(u); f=np.modf(np.sin(i*12.9898)*43758.5)[0]; t=np.sin((v*.2+i*.4)*2*np.pi); g=min(1.,(pp-26)/40); im*=(1+g*(.055*t+.05*f+.05*np.cos((u-i-.5)*np.pi*2)))[...,None]
    sl=noise(W//4+1,H//4+1,max(2,pp*1.3/4),4,3); sl=cv2.resize(sl,(W,H)); im*=(.965+.07*sl)[...,None]
    return np.dstack([np.clip(im,0,1)**(1/2.2),1-st.zone(G,panel,'trim',pp)]).clip(0,1).astype(np.float32)
