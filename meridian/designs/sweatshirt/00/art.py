import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, importlib.util, functools, hashlib
def _mod(n):
    k='ss00_'+n
    if k in sys.modules: return sys.modules[k]
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
G='sweatshirt'; CX,TOP,SC=77.7,15.2,.88
C={'66N':dict(garment='#dde5f0',moon=['#f4ff5c','#7dffb0','#2fc4ff'],index='#ffffff',leaf=['#5affc8','#1f9bd8'],rock=[['#a9b8ff','#7f8cff'],['#5a6cff','#3a48e0'],['#2f3ab8','#232c8c']],cat=[['#3a4cff','#4a5cff'],['#3fb0ff','#58c8ff'],['#d2fff6','#eafff8'],['#ff4f9a','#ff6f8a']],nose='#ff8ab0',eye=['#fffb7a','#f4ff3c','#ffc21e'],whisker='#f2fbff',outer=['#ff3f8e','#ff5fa4','#ff9ac4'],inner=['#f4ff5c','#ffd0e4','#ffffff'],stamen='#f4ff5c',star='#ff5fa4',flock=['#060920','#11173c','#36407c']),
 '23N':dict(garment='#e0a83a',moon=['#ff7a1e','#ff3a4a','#c02a9a'],index='#ffe9b0',leaf=['#2fd6b4','#0f7f80'],rock=[['#ff8a3c','#f0503c'],['#c8323c','#8f1f4a'],['#7a1a44','#4c1034']],cat=[['#d0282a','#e8401e'],['#ff7a1e','#ff9a2a'],['#ffe66a','#fff4b8'],['#14b8a6','#22d0a8']],nose='#ff9a8a',eye=['#f6ffb0','#7dffd0','#12c8b0'],whisker='#fff4cf',outer=['#ff3a4a','#ff5a3c','#ffb03c'],inner=['#ffe66a','#ffc89a','#fff4e0'],stamen='#ffe66a',star='#fff0b8',flock=['#120504','#260e0a','#5c2c20']),
 '0':dict(garment='#f02a78',moon=['#fff24a','#ffd21e','#ff9a1e'],index='#ffffff',leaf=['#3cff8a','#00a89a'],rock=[['#8a5cff','#6a3cff'],['#4a2cf0','#3420c0'],['#2a1a9a','#1f1470']],cat=[['#3a34ff','#2a4cff'],['#1fa8ff','#22ccff'],['#b8fff8','#e4fff4'],['#ff8a1e','#ffc01e']],nose='#ffb03c',eye=['#ffffa0','#e4ff3c','#7dff3c'],whisker='#ffffff',outer=['#ff8a1e','#ffb01e','#ffe23c'],inner=['#ff8a1e','#fff08a','#ffffff'],stamen='#ff5a1e',star='#fff24a',flock=['#07040c','#160e22','#40305c']),
 '23S':dict(garment='#3b4226',moon=['#ffc23c','#ff7a1e','#e0304a'],index='#fff0c0',leaf=['#c8e84a','#4a9a3c'],rock=[['#e08a3c','#c0603c'],['#8f3f2c','#6a2a28'],['#5a2424','#3c181c']],cat=[['#0f8a5c','#1aa060'],['#5ae070','#8af06a'],['#eaffa0','#faffd8'],['#ff5a28','#ff7a3c']],nose='#ff9a6a',eye=['#fff6a0','#ffc83c','#ff7a1e'],whisker='#fbffe0',outer=['#e0304a','#ff5a3c','#ffa04a'],inner=['#ffc23c','#ffcaa0','#fff2dc'],stamen='#ffd84a',star='#ffd88a',flock=['#080704','#17140c','#443c24']),
 '66S':dict(garment='#0e0d13',moon=['#fff04a','#ff8a1e','#ff2f7c'],index='#fff7c0',leaf=['#2bf08a','#0a9a9a'],rock=[['#ff5ab4','#b03cff'],['#7a3cff','#3a2be0'],['#3a2be0','#20189a']],cat=[['#5a34ff','#2a3cff'],['#2f8cff','#18b8ff'],['#8ff4ff','#c8fff0'],['#ff2f8a','#ff4a4a']],nose='#ff8a5c',eye=['#fbff5a','#c8ff2e','#3cff6a'],whisker='#d8fbff',outer=['#ff2f7c','#ff4fa8','#ff9a3c'],inner=['#fff04a','#ff9ac8','#fff2f8'],stamen='#fff04a',star='#fff7a0',flock=['#040308','#110e1a','#383050'])}
N={'66N':'Black Ice','23N':'Basement, 1974','0':'Hot Pink','23S':'Moss','66S':'Lights Off'}
META=dict(id='sweatshirt-00', garment=G, hour='00', name='Black Velvet',
  line='The blacklight poster from a bedroom you were not allowed in. Pet it.',
  story='A panther comes down the rocks at night in raised black velvet, with the colour printed underneath. The moon behind it is a watch dial with no name and no hands. Turn around and only the eyes are left.',
  technique='Six fluorescent water-based inks under a 0.6 mm black nylon flock, electrostatically applied, then heat set. Reacts under UV light.',
  print='Front: 37 x 44 cm, centred, top edge 4 cm below the collar. Back: two eyes, 23 cm across, at shoulder-blade height.',
  hero='front', lead=4, crop=('front',63.5,29.0),
  colors=[dict(lat=k,name=N[k],swatch=[C[k]['cat'][1][0],C[k]['moon'][1],C[k]['outer'][0],C[k]['leaf'][0]],**C[k]) for k in ('66N','23N','0','23S','66S')])
def _cache(name,f,key):
    p=f'{HERE}/cache/{name}.npz'
    if os.path.exists(p):
        z=np.load(p)
        if str(z['h'])==key: return z['im'].astype(np.float32)/255
    im=f(); np.savez_compressed(p,h=key,im=(np.clip(im,0,1)*255+.5).astype(np.uint8)); return im
def _key(c): return hashlib.md5((open(f'{HERE}/velvet.py').read()+open(f'{HERE}/cat.py').read()+repr({k:v for k,v in sorted(c.items()) if k!='garment'})).encode()).hexdigest()[:12]
@functools.lru_cache(4)
def poster(lat,q): return _cache(f'front_{lat}_{q}',lambda:_mod('velvet').render(C[lat],q),_key(C[lat]))
@functools.lru_cache(4)
def eyes(lat,q): return _cache(f'eyes_{lat}_{q}',lambda:_mod('velvet').eyes(C[lat],q),_key(C[lat]))
def art(panel,c,pp):
    hi=pp>30; q=72 if hi else 24
    if panel=='front': cv=st.canvas(G,panel,pp); im=poster(c['lat'],q); k=pp*SC/q; return over(cv,resize(im,im.shape[1]*k,im.shape[0]*k),(CX-21*SC)*pp,TOP*pp)
    if panel=='back': cv=st.canvas(G,panel,pp); im=eyes(c['lat'],q); k=pp*1.12/q; return place(cv,resize(im,im.shape[1]*k,im.shape[0]*k),CX*pp,20.5*pp)
    return None
