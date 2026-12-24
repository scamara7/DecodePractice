import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L
import studio as st, functools
from shapely.geometry import Polygon
G='youth-tee'; CX,CY=42.0,33.6; S=38.2                      # chart 36.9 cm across
META=dict(id='youth-tee-00', garment=G, hour='00', name='New Constellations',
  line='An old star atlas, redrawn. The dog, the sneaker and the slice finally get their own constellations.',
  story='A proper celestial chart: pole at the centre, ecliptic, Milky Way, hours running anticlockwise the way they do in the sky. Only the figures are new, cut line by line like a 1700s copper plate. The dog is a borzoi called Noon, his brightest star is his watch, and there is one star left over on the back of the neck.',
  technique='Four-colour water-based screen print: line, body, wash and star. The star ink is phosphorescent, so in the dark the drawings go and only the constellations stay.',
  print='Front: 36.9 cm circle, centred, top edge 4 cm below the collar. Back: one 1.2 cm star and the word you, 5 cm below the collar.',
  hero='front', lead=2, crop=('front',28.0,27.0),
  colors=[
   dict(lat='66N', name='First Edition', garment='#eeece6', swatch=['#a9c9da','#1b1a24','#e6381c'], sky='#b3cfdd', chart='#2b4257', body='#ffffff', wash='#f3c35a', line='#1b1a24', star='#e6381c', halo='#ffffff', link='#e6381c', you='#1b1a24'),
   dict(lat='23N', name='Desert Observatory', garment='#dba23c', swatch=['#17264f','#fbeed0','#c8391d'], sky=None, chart='#6b3f12', body='#fbeed0', wash='#ee8f4d', line='#17264f', star='#c8261a', halo='#fbeed0', link='#c8261a', you='#17264f'),
   dict(lat='0', name='Sky at 4 PM', garment='#ff5c93', swatch=['#2b0f5c','#fff06a','#ffe3ec'], sky='#2b0f5c', chart='#ff8fb5', body='#ffe3ec', wash='#ff7a3d', line='#2b0f5c', star='#fff04a', halo='#2b0f5c', link='#fff04a', you='#2b0f5c'),
   dict(lat='23S', name='Copper Plate', garment='#0f4544', swatch=['#e79a68','#fff3cf','#08211f'], sky=None, chart='#7fae9f', body='#e79a68', wash='#f6d3a4', line='#0a2523', star='#fffbe0', halo='#0a2523', link='#fffbe0', you='#e79a68'),
   dict(lat='66S', name='Eyes Adjusted', garment='#0c0e16', swatch=['#cdd6ea','#c9ffb8','#5e6b8c'], sky=None, chart='#6d7a9c', body='#161c2e', wash='#2b3757', line='#d5def0', star='#d2ffbf', halo='#0c0e16', link='#b9f7a2', you='#d5def0', light=True, glow='#7dff6a')])
@functools.lru_cache(2)
def plate(q): z=np.load(f'{HERE}/cache/plate_{q}.npz'); return {k:z[k].astype(np.float32)/255 for k in z.files}
def fit(m,pp,q):
    n=int(round(S*pp)); return m if n==m.shape[0] else np.clip(cv2.resize(m,(n,n),interpolation=cv2.INTER_AREA if pp<q else cv2.INTER_CUBIC),0,1)
def burst(d,x,y): t=np.radians(np.arange(16)*22.5-90); k=np.arange(16); r=np.where(k%4==0,d*.74,np.where(k%2==0,d*.5,d*.27)); return Polygon(np.c_[x+r*np.cos(t),y+r*np.sin(t)])
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel=='front':
        q=28 if pp<=28 else 100; P={k:fit(v,pp,q) for k,v in plate(q).items()}; n=P['sil'].shape[0]; im=np.zeros((n,n,4),np.float32); put=lambda m,h,o=1.:over(im,ink(np.clip(m*o,0,1),h))
        if c['sky']: im=put(P['disc'],c['sky'])
        im=put(P['grid'],c['chart']); im=put(P['sil'],c['body']); im=put(P['wash'],c['wash'])
        im=put(np.maximum(P['light'],P['rim']) if c.get('light') else P['ink'],c['line'])
        if c.get('glow'): s=np.maximum(P['star'],P['link']*.7); g=np.clip(blur(s,.16*pp)*.55+blur(s,.55*pp)*.55,0,.6); im=put(g,c['glow'])
        im=put(P['halo'],c['halo']); im=put(P['link'],c['link']); im=put(P['star'],c['star']); return place(cv,im,CX*pp,CY*pp)
    if panel=='back':
        q=max(pp,50.); bx=(-3,-2,5,2); s=ink(L.raster(L.shape(burst(1.25,0,0)),q,bx),c['star']); y=L.outline('you','IMFellEnglish',400,1.5,tracking=.03); y=y.at(1.15+y.width/2,.12); s=over(s,ink(L.raster(y,q,bx),c['you']))
        if c.get('glow'): s=over(ink(np.clip(blur(L.raster(L.shape(burst(1.25,0,0)),q,bx),.4*q)*.6,0,1),c['glow']),s)
        p=s.copy(); p[...,:3]*=p[...,3:]; p=cv2.resize(p,(int(round(8*pp)),int(round(4*pp))),interpolation=cv2.INTER_AREA); p[...,:3]/=np.maximum(p[...,3:],1e-4); return place(cv,p.clip(0,1)*(p[...,3:]>1e-4),(CX+1)*pp,10.2*pp)
