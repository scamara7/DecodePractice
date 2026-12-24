import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,HERE)
from atelier import *; from atelier import thread as T
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='noon18_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
gr=_mod('grid')
G='sweatshirt'; CX=77.7
def yarn(L,D,steel,cush,top,pipe,let,edge,dial,hand,band,line=None): return dict(y={1:L,51:D,2:['#17120f','#5a4f4a'],3:['#120c0a'],4:['#ffffff'],5:['#4a332c'],10:cush,11:pipe,12:top,13:let,17:[edge],14:steel,15:dial,16:[hand]},band=band,line=line)
ST=['#23272e','#6d7782','#b3bcc4','#f4f7f8']
META=dict(id='sweatshirt-18',garment=G,hour='18',name='Noon',
  line='The house dog, in needlepoint, wearing his watch. Turn around and he is ignoring you.',
  story='Noon is a borzoi, and he runs the house. He is worked stitch by stitch in tent stitch the way a grandmother would do a chair back, seated on his own cushion with a steel watch for a collar; the watch says noon. On the back he has not moved, he has simply stopped looking at you.',
  technique='Hand-charted needlepoint in 4-ply wool, tent stitch at 4 stitches per cm, worked through brushed fleece; knitted Fair Isle bands inset above the ribs.',
  print='Front: 38 x 43 cm, centred, top edge 2.5 cm below the collar seam. Back: the same size, centred. Fair Isle bands 6 cm deep above the hem and cuff ribs, all round.',
  hero='front',lead=3,crop=('front',63.0,12.6),
  colors=[
  dict(lat='66N',name='Cold Nose',garment='#dbe4e8',swatch=['#2c3a52','#2450b8','#ff7a2e','#ffffff'],sheen=.35,**yarn(['#5d7288','#8ba0b2','#b3c4d0','#d3dfe6','#eef4f6','#ffffff'],['#10151f','#1e2737','#32405a','#4d6080','#7b8fac'],ST,['#0f2a70','#17398f','#2149ae','#2f5ecb','#4a7be0'],['#17398f','#2149ae','#7ea4ea','#c4d7f7','#e8f0fd'],['#a53c0c','#e05a16','#ff7a2e','#ffb27a'],['#e3ebf5','#ffffff'],'#0b1f55',['#ff7a2e','#ffa166'],'#ffffff',('#2149ae','#ffffff','#ff7a2e','#0f2a70'),'#2c3a52')),
  dict(lat='23N',name='Camel Coat',garment='#cda671',swatch=['#1f4c3a','#a3441b','#fff4dc','#e2a93a'],sheen=.35,**yarn(['#8a6a48','#b5946a','#d9c09a','#eddcbd','#faf0da','#fffaf0'],['#3d160a','#6b2810','#983f17','#bf5f26','#dd8c48'],ST,['#0b2a20','#123a2c','#1b4c3a','#28634c','#3b7c61'],['#123a2c','#1b4c3a','#8a6a2c','#e2b75a','#f5dc97'],['#7c4e10','#b97a1c','#e2a93a','#f8d684'],['#f3e4c3','#fff6e0'],'#07211a',['#a3261b','#cf4030'],'#fff6e0',('#1b4c3a','#fff1d6','#e2a93a','#0b2a20'),'#5a3216')),
  dict(lat='0',name='Kelly and Pink',garment='#0c7a49',swatch=['#ff86b1','#ffd23e','#fffdf4','#15110f'],sheen=.35,**yarn(['#5f7f78','#93b0a5','#c1d3c8','#e2ebdf','#f8faf0','#ffffff'],['#0b0b0d','#17181c','#282b31','#414750','#69717c'],ST,['#a92a62','#d24a83','#f06d9f','#ff8cb5','#ffb0cd'],['#d24a83','#f06d9f','#ffc0d6','#fff0f4','#ffffff'],['#b06c00','#e8a10c','#ffd23e','#fff09a'],['#fff3f0','#ffffff'],'#7d1240',['#e02b1e','#ff5a40'],'#ffffff',('#ff86b1','#ffffff','#ffd23e','#a92a62'))),
  dict(lat='23S',name='Port and Navy',garment='#54161f',swatch=['#1e3560','#e0a63e','#fff2d8','#c4692a'],sheen=.4,**yarn(['#7b5a4c','#ac8c72','#d6bd9b','#ecdcbe','#fbf2dd','#fffcf2'],['#4a200c','#7d3a14','#ae5a20','#d58337','#f0b069'],ST,['#0d1b38','#14284e','#1d3766','#2a4b84','#3f66a4'],['#14284e','#1d3766','#c29a4c','#ecce86','#fae9b8'],['#7c4e10','#b97a1c','#e2a93a','#f8d684'],['#e8b144','#fad27a'],'#081127',['#0e5a45','#1a8265'],'#fff6e0',('#1d3766','#fff1d6','#e2a93a','#54161f'))),
  dict(lat='66S',name='Night Kennel',garment='#131417',swatch=['#eef0f2','#8d949e','#33363d','#e0261b'],sheen=.4,**yarn(['#4a4f58','#7d838d','#abb1ba','#d0d5da','#eceff1','#ffffff'],['#26292f','#3a3e46','#555b65','#777e8a','#a2a9b3'],['#0b0c0e','#6d7782','#c3cad0','#ffffff'],['#212329','#2b2e35','#373b43','#474c55','#5b616c'],['#2b2e35','#373b43','#8d949e','#c9ced4','#eceff1'],['#5e646e','#969da7','#cdd2d8','#ffffff'],['#e4e7ea','#ffffff'],'#0c0d0f',['#b8140c','#e8301f'],'#ffffff',('#2b2e35','#eceff1','#8d949e','#0c0d0f')))])
def _colour(g,c):
    pal=[];lut={}
    for k in np.unique(g):
        if k<10: continue
        i,l=divmod(int(k),10); lut[k]=len(pal); pal.append(c['y'][i][l])
    out=np.full(g.shape,-1,int)
    for k,v in lut.items(): out[g==k]=v
    if c.get('line'):                                    # pale cloth: a drawn edge, one stitch wide, round dog only
        m=(np.isin(g//10,(1,51,2))).astype(np.uint8); d=cv2.dilate(m,np.array([[0,1,0],[1,1,1],[0,1,0]],np.uint8)); e=(d>0)&(g<10); pal.append(c['line']); out[e]=len(pal)-1
    return out,pal
MASTER=26
def _sewn(tag,lat,pp,make):
    """stitch once at catalogue size and keep it; anything larger than that is stitched fresh"""
    if pp>MASTER+.5: return make(pp)
    key=hashlib.md5((open(f'{HERE}/borzoi.py').read()+open(f'{HERE}/grid.py').read()+repr(next(x for x in META['colors'] if x['lat']==lat))+tag).encode()).hexdigest()[:10]; f=f'{HERE}/cache/{tag}_{lat}_{key}.png'
    if not os.path.exists(f): save(f,make(MASTER))
    im=load(f); w,h=int(round(im.shape[1]*pp/MASTER)),int(round(im.shape[0]*pp/MASTER)); p=im.copy(); p[...,:3]*=p[...,3:]; p=cv2.resize(p,(w,h),interpolation=cv2.INTER_AREA); a=p[...,3:]; return np.concatenate([np.where(a>1e-3,p[...,:3]/np.maximum(a,1e-3),0),a],-1).clip(0,1).astype(np.float32)
@functools.lru_cache(4)
def dog(view,lat,pp):
    def mk(q): g,pal=_colour(gr.chart(view),next(x for x in META['colors'] if x['lat']==lat)); return T.cross_stitch(g,pal,gr.CELL*10,q,'tent',canvas=None)
    return _sewn('dog_'+view,lat,pp,mk)
@functools.lru_cache(6)
def knit(lat,n,pp): return _sewn(f'knit{n}',lat,pp,lambda q:T.intarsia(gr.fairisle(n),list(next(x for x in META['colors'] if x['lat']==lat)['band'][:4]),3.0,2.6,q))
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); lat=c['lat']; I=st.spec(G)['landmarks'][panel]
    b=knit(lat,226,pp); cv=place(cv,b,CX*pp,60.8*pp)
    s=knit(lat,90,pp); k=(s.shape[1]-s.shape[0])//2; s=np.pad(s,((k,k),(0,0),(0,0))); a=np.radians(48)
    for (x,y),sg in zip(I['cuff_centres_left_right'],(1,-1)): cv=place(cv,s,(x+sg*np.sin(a)*9.6)*pp,(y-np.cos(a)*9.6)*pp,rot=ROT*sg)
    if panel in('front','back'): d=dog(panel,lat,pp); cv=place(cv,d,CX*pp,(35.6 if panel=='front' else 33.8)*pp)
    m=st.zone(G,panel,'trim',pp); cv[...,3]*=1-m; return cv
ROT=-48
