import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import brand
import studio as st, functools, importlib.util, hashlib
G='button-up'
BASE=dict(shell=('#a9a08a','#4b5258','#7d8a72','#8a7086'),nacre=('#f0b9b2','#b5dccb','#a9cbe8','#c9b4e0','#f5e3ae'),sh='#93a3c6',scar='#6d5a96',meat=('#f8eedb','#a7ac9f','#33383f','#e5bf9a'),line='#22303f',lemon=('#fde656','#f7bf22','#dc9320'),metal=('#c3ced8','#6d7f94','#22303f'),ice=('#c7e2ee','#8fbfd8','#4d86a8'),plate='#1f5aa0',china='#fffdf6',leaf=('#7fae5a','#3f7a4a','#1f4a34'),sauce=('#e2502a','#a51f16'),glass='#a9c4c0',cap=('#d8342a','#8f1a18'),weed=('#b9ac52','#6d7a34','#2f4228'))
P={'66N':dict(plate='#17406e',weed=('#8fb7a0','#3f7d78','#1b4550'),shell=('#a7acae','#48566a','#7d929a','#7f7a9c'),leaf=('#7bb08a','#357a6a','#17494c'),cap=('#17406e','#0d2747'),glass='#a9c9d6'),
   '23N':dict(plate='#1f55a4'),
   '0':dict(lemon=('#dcee7c','#8cc63a','#3f8f2c'),plate='#0b4fb8',weed=('#5fb39a','#17796f','#0a4650'),leaf=('#58a84e','#1f7a3e','#0d4a2c'),ice=('#c3e6f4','#7cc3e6','#2f86c0'),shell=('#a79a94','#41485e','#7a8c86','#8f6a94'),sh='#8f9fd0'),
   '23S':dict(china='#f6ead0',plate='#b4461f',metal=('#f3c9a2','#c0703a','#4a200e'),ice=('#dfe8d4','#a9c4ae','#5f8a7c'),weed=('#e3c777','#b58a35','#6a4a1c'),leaf=('#a8a24a','#6d6f2a','#3a3f1a'),lemon=('#fbdc62','#eea62a','#c26f1c'),sh='#a6927f',line='#33241a',shell=('#b09a7a','#5a4a44','#8a8560','#8d6a70')),
   '66S':dict(china='#20262e',rim='#d9a642',plate='#7a4a14',metal=('#ffe6a0','#cf952f','#4d2d0a'),ice=('#a9c9de','#5a8fb4','#1c4668'),weed=('#7fa58a','#3f6d60','#16343a'),leaf=('#6fa878','#2f6d54','#123c34'),line='#0c1118',cap=('#d9a642','#8a5a18'),shell=('#a7a49c','#3f4650','#74867c','#80708f'),lemon=('#ffe85a','#f9c225','#d98a1c'))}
CLOTH={'66N':('#50718a',.42),'23N':('#7a5a34',.46),'0':('#a85a00',.50),'23S':('#1f1c0e',.62),'66S':('#000000',.8)}
META=dict(id='button-up-18', garment=G, hour='18', name='A Dozen', hero='back', lead=1, crop=('back',49,13),
  line='Twelve oysters on ice, told like a clock. The forks say two, because lunch runs long.',
  story='On the front it is noon: twelve on ice, nothing touched, both forks straight up. Turn round and it is two o\'clock. Twelve and one are empty shells, the third is about to go, and somebody has left a pearl on the plate. The lemon in the middle was cut to show twelve segments.',
  technique='Hand-painted watercolour and gouache, printed full width with reactive inks on a washed linen and viscose blend; shell buttons.',
  print='Back: one 42 cm platter centred, top edge 13 cm below the collar. Front: a second 42 cm platter across the wearer\'s left chest and sleeve, matched at the placket, and a third cut by the right hip and hem.',
  colors=[dict(lat='66N',name='Ice Water',garment='#d5e3e8',swatch=['#17406e','#fde656','#8a909c'],button='#f7f5ee'),
          dict(lat='23N',name='House Linen',garment='#dcc59a',swatch=['#1f55a4','#fde656','#e2502a'],button='#f3ead6'),
          dict(lat='0',name='Out of Lemons',garment='#f7bd12',swatch=['#0b4fb8','#8cc63a','#fffdf6'],button='#fff6dc'),
          dict(lat='23S',name='Low Tide',garment='#4d4a2c',swatch=['#b4461f','#f6ead0','#e3c777'],button='#c89a62'),
          dict(lat='66S',name='Squid Ink',garment='#0f1216',swatch=['#d9a642','#a9c9de','#ffe85a'],button='#d9cba8')])
@functools.lru_cache(1)
def paint(): sp=importlib.util.spec_from_file_location('doz_paint',HERE+'/paint.py'); m=importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
ITEMS=dict(two=lambda p,c:p.platter(c), noon=lambda p,c:p.platter(c,seed=21,h=0), bottle=lambda p,c:p.bottle(c), lemon=lambda p,c:p.whole_lemon(c), round=lambda p,c:p.lemon(6.6,c,9), kelp=lambda p,c:p.kelp(c), kelp2=lambda p,c:p.kelp(c,23,17,1.5,-1.), o1=lambda p,c:p.oyster(9.4,-38,9,c), o2=lambda p,c:p.oyster(9.2,48,12,c,'pearl'), o3=lambda p,c:p.oyster(9.0,160,31,c), o4=lambda p,c:p.oyster(8.8,100,44,c,'empty'))
@functools.lru_cache(24)
def item(lat,name):
    """painted once per colourway at 48 px/cm and kept"""
    f=f'{HERE}/cache/{lat}_{name}.png'
    if not os.path.exists(f): a=ITEMS[name](paint(),{**BASE,**P[lat]}); cv2.imwrite(f,(np.dstack([a[...,2::-1],a[...,3]])*255+.5).astype(np.uint8)); 
    b=cv2.imread(f,-1).astype(np.float32)/255; return np.dstack([b[...,2::-1],b[...,3]])
@functools.lru_cache(60)
def sized(lat,name,pp,rot,half,zoom):
    im=item(lat,name); 
    if half is not None: im=paint().cut(im,half)
    q=48.; pm=im.copy(); pm[...,:3]*=pm[...,3:]; h,w=pm.shape[:2]; k=pp/q*zoom; a=math.radians(rot); W,H=int((abs(w*math.cos(a))+abs(h*math.sin(a)))*k)+2,int((abs(h*math.cos(a))+abs(w*math.sin(a)))*k)+2
    if k<.75: pm=cv2.resize(pm,(max(1,int(w*k)),max(1,int(h*k))),interpolation=cv2.INTER_AREA)
    s=k*w/pm.shape[1]; c,n=math.cos(a)*s,math.sin(a)*s; M=np.float32([[c,-n,W/2-c*pm.shape[1]/2+n*pm.shape[0]/2],[n,c,H/2-n*pm.shape[1]/2-c*pm.shape[0]/2]]); pm=np.clip(cv2.warpAffine(pm,M,(W,H),flags=cv2.INTER_CUBIC),0,1); al=pm[...,3:]; return np.concatenate([np.clip(pm[...,:3]/np.maximum(al,1e-3),0,1),al],-1)
# name, x, y, turn, cut angle or None (cm on the panel)
LAY=dict(back=[('kelp2',21,73,-62,None,1.15),('kelp',88,37,66,None,1.),('two',52,34,0,None,1),('lemon',42,69.5,0,None,1.3),('o3',64,69.5,0,None,1.2),('round',29,61,20,None,1.05),('o2',12,30,0,None,1.25),('o4',93.5,24,0,None,1.2),('bottle',79,72,62,None,1.25)],
  front=[('kelp',12,27,40,None,1.),('kelp2',68,75.5,-14,None,1.25),('noon',74,38,0,None,1),('two',23,77,0,None,1),('bottle',37.5,36,-19,None,1.42),('o3',13,29,30,None,1.25),('lemon',67.5,69.5,0,None,1.35),('round',46,59.5,0,-32,1.25)])
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]; lat=c['lat']; col,k=CLOTH[lat]
    for name,x,y,r,half,zo in LAY[panel]:
        im=sized(lat,name,pp,r,half,zo); h,w=im.shape[:2]; d=.9 if name in('two','noon') else .4; pad=int(2*pp); m=np.pad(im[...,3],pad); wn=noise(m.shape[1],m.shape[0],1.5*pp,31,3); sh=blur(m,.07*pp); s=np.clip(sh*(.62+(wn-.5)*1.5)+np.clip(sh-blur(m,.2*pp),0,1)*.7,0,1)*.9+blur(m,.5*pp)*.18; X,Y=x*pp-w/2,y*pp-h/2
        over(cv,ink(np.clip(s*k,0,1),col),X-pad+d*pp*.62,Y-pad+d*pp*.85); over(cv,im,X,Y)
    g=rng(8).random((int(H/pp*30),int(W/pp*30)),dtype=np.float32); g=cv2.resize(blur(g,.8),(W,H),interpolation=cv2.INTER_CUBIC); cv[...,:3]=np.clip(cv[...,:3]*(1+(g-.5)[...,None]*.16),0,1); cv[...,3]=np.clip(cv[...,3],0,1); return cv
if __name__=='__main__':
    for l in sys.argv[1:] or [c['lat'] for c in META['colors']]:
        for n in ITEMS: item(l,n); print(l,n,flush=True)
