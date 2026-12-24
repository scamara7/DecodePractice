import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, functools
G='oversized-hoodie'; PR=54; X0,X1=46.,118.; ROW0,PITCH,MX,SX=22.0,2.62,64.6,87.0       # must match page.py
META=dict(id='oversized-hoodie-18', garment=G, hour='18', name='The Waiting List',
  line='The page every dealer says does not exist. Eleven names crossed out. The twelfth is you.',
  story='An old ledger ruled straight on to the cloth, kept by three clerks over forty years. Everyone above you has been struck off for a reason: moved to Monaco, wore a smartwatch, not a count. Turn round and the rest of the book is voided with a bookkeeper\'s Z, with your name showing through the paper from the other side.',
  technique='Five-colour water-based screen print, soft hand: rules, iron ink, strike ink, wet ink, pencil. Copperplate names are inked with pooling, starved strokes and blots.',
  print='Front: full body from collar to rib, 58 x 54 cm, running over the pocket. Back: full body, starting below the hood. Sleeves, hood and ribs are left bare.',
  hero='front', lead=1, crop=('front',66.,44.),
  colors=[
   dict(lat='66N',name='Bond Paper',garment='#e3e9e6',swatch=['#17315f','#c22a3a','#7fb5a6'],rule='#6fae9f',margin='#d2414e',a='#24406e',b='#c02234',you='#0c1f52',pencil='#5b6068',coffee='#a9805a',ck=.55,gk=.16),
   dict(lat='23N',name='Ledger Stock',garment='#ead9ab',swatch=['#3a2415','#b3261e','#5d9a78'],rule='#5f9c7c',margin='#c43a2c',a='#472a14',b='#b0231c',you='#1c1310',pencil='#5a554e',coffee='#8a5220',ck=.62,gk=.17),
   dict(lat='0',name="Banker's Green",garment='#0b7a48',swatch=['#fff4d2','#ffd23a','#0a4a30'],rule='#5cc795',margin='#ffd23a',a='#f6edcb',b='#ffd23a',you='#fffaea',pencil='#c9e6cf',coffee='#063f26',ck=.6,gk=.10,light=1),
   dict(lat='23S',name='Calfskin',garment='#5e2f1e',swatch=['#f3dfb8','#ff9a62','#a8643f'],rule='#a5653f',margin='#e2743f',a='#ecd3a6',b='#ff9860',you='#fff0cf',pencil='#d9bfa4',coffee='#2c120a',ck=.7,gk=.10,light=1),
   dict(lat='66S',name='After Hours',garment='#121315',swatch=['#f2efe4','#ff4a3d','#3d5a50'],rule='#3f6256',margin='#c5352f',a='#cfd0c8',b='#ff4d40',you='#ffffff',pencil='#a8acb2',coffee='#5a3d24',ck=.6,gk=.10,light=1)])
@functools.lru_cache(16)
def layer(n): return cv2.imread(f'{HERE}/cache/{n}.png',0)
def lay(n,W,H,pp):
    """one ink mask on the panel canvas"""
    m=layer(n); w,h=int(round((X1-X0)*pp)),int(round(78*pp)); q=cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA if pp<PR else cv2.INTER_CUBIC).astype(np.float32)/255; o=np.zeros((H,W),np.float32); h=min(h,H); w=min(w,W); o[:h,:w]=q[:h,:w]
    if pp<PR*.5: o=np.clip(o*1.12,0,1)
    return o
def rules(W,H,pp,panel,c):
    """printed ruling: blue-green feint, double red margin, one fine column line"""
    y=(np.arange(H,dtype=np.float32)[:,None]+.5)/pp; x=(np.arange(W,dtype=np.float32)[None]+.5+int(round(X0*pp)))/pp; x0=int(round(X0*pp)); ln=lambda d,w:np.clip((w/2-np.abs(d))*pp+.5,0,1)*min(1,max(.55,w*pp)); s=max(1,int(pp*4)); n=cv2.resize(noise(max(2,W*24//s//4),max(2,H*24//s//4),14,4,4),(W,H))
    k=(y-ROW0+PITCH*20)%PITCH-PITCH/2; k=(y-ROW0-PITCH/2)%PITCH-PITCH/2; f=ln(k,.09)*(y>ROW0-PITCH*3.5); f=np.repeat(f,W,1)*(.86+.5*n); f=np.maximum(f,np.repeat(ln(x-SX,.06),H,0)*(y>ROW0-PITCH*1.02)*(panel=='front')); r=np.maximum(ln(x-MX,.085),ln(x-MX-.24,.085)); r=np.repeat(r,H,0)*(.9+.4*n)
    g=1-np.maximum.reduce([st.zone(G,panel,z,pp)[:,x0:x0+W] for z in ('sleeves','cuffs','waistband')])
    g=g*((x>X0)&(x<X1)); return np.clip(f,0,1)*g, np.clip(r,0,1)*g
def art(panel,c,pp):
    if panel not in ('front','back'): return None
    full=st.canvas(G,panel,pp); H=full.shape[0]; x0=int(round(X0*pp)); W=int(round((X1-X0)*pp)); cv=np.zeros((H,W,4),np.float32); f,r=rules(W,H,pp,panel,c); put=lambda cv,m,col,k=1.:over(cv,ink(np.clip(m*k,0,1),col))
    cv=put(cv,f,c['rule'],.85); cv=put(cv,r,c['margin'],.9)
    if panel=='front':
        cv=put(cv,lay('coffee',W,H,pp),c['coffee'],c['ck']); cv=put(cv,lay('ink_a',W,H,pp),c['a']); cv=put(cv,lay('ink_b',W,H,pp),c['b']); cv=put(cv,lay('you',W,H,pp),c['you']); cv=put(cv,lay('pencil',W,H,pp),c['pencil'])
    else: cv=put(cv,lay('ghost',W,H,pp),c['you'],c['gk']); cv=put(cv,lay('back_s',W,H,pp),c['a']); cv=put(cv,lay('back_z',W,H,pp),c['b'])
    full[:,x0:x0+W]=cv; return full
