import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import atelier.ink; I=sys.modules['atelier.ink']
import studio as st, functools
G='youth-tee'; X0=45.6; W=14.; UP=24.; H=UP+72.5; SEAM=3.2
META=dict(id='youth-tee-06', garment=G, hour='06', name='Growth Chart',
  line='The kitchen door frame, on a tee. The ruler is accurate and the family has been arguing on it for years.',
  story='A painted door frame runs up the left side, hem to shoulder, with every centimetre true: hold something against it and measure it. The whole family has written on it, in pencil, crayon and biro. It goes over the shoulder and the paint gives out before the kid does.',
  technique='Full-colour water-based digital print on a white underbase, with a soft-hand clear over the enamel so the paint feels a little glossier than the wood.',
  print='Front: 14 cm wide, from the hem up and over the wearer left shoulder. Back: carries on 18 cm down from the shoulder seam and flakes away; keep going, 7 cm wide, below the collar. Print at exactly 100 percent.',
  hero='front', lead=4, crop=('front',44.5,22.0),
  colors=[
   dict(lat='66N', name='Back Porch', garment='#a8c4d6', swatch=['#fbfaf4','#2f6f9f','#d8432b'], top='#fbfaf4', under='#2f6f9f', wood=['#4a321f','#9a7046','#cfa574'], num='#c8341f', tick='#26313c', gra='#33363d', cra='#d8432b', pen='#1d3f9a', grime='#8b9298', hand='#1c3550'),
   dict(lat='23N', name='Nana\'s Kitchen', garment='#b9705a', swatch=['#fff0cf','#2f9d95','#2a3a8c'], top='#fff0cf', under='#2f9d95', wood=['#4a2a16','#96602f','#d2975a'], num='#1f7f79', tick='#3a2a1c', gra='#3a332e', cra='#1f7f79', pen='#2a3a8c', grime='#a8875a', hand='#fff0cf'),
   dict(lat='0', name='Kids\' Room', garment='#1463ea', swatch=['#ffd52e','#ff5a3c','#fff3d6'], top='#ffd52e', under='#ff5a3c', wood=['#5a341a','#a86c34','#e0a766'], num='#e2331f', tick='#2a2410', gra='#38301c', cra='#e2261f', pen='#1535a8', grime='#c98a1c', hand='#ffd52e'),
   dict(lat='23S', name='Garden Shed', garment='#3a432b', swatch=['#f3b9a6','#6d8f5e','#7a1f2b'], top='#f3b9a6', under='#5f8a63', wood=['#3a2415','#80573a','#bd8a5c'], num='#7a1f2b', tick='#3a1f1c', gra='#2c1f20', cra='#8c1b2c', pen='#17336e', grime='#a8685a', hand='#f3b9a6'),
   dict(lat='66S', name='Landing Light', garment='#141518', swatch=['#efe5cb','#7fa58c','#c23a22'], top='#efe5cb', under='#6f9c84', wood=['#3f2817','#8a5f38','#c99a64'], num='#b5321c', tick='#25211c', gra='#33312f', cra='#c4351f', pen='#1f3a94', grime='#9c8a66', hand='#efe5cb')])
@functools.lru_cache(2)
def board(q): z=np.load(f'{HERE}/cache/board_{q}.npz'); return {k:z[k].astype(np.float32)/255 for k in z.files}
def paint(c,pp):
    q=28 if pp<=28 else 80; B=board(q); n=(int(round(W*pp)),int(round(H*pp))); B={k:(v if v.shape[::-1]==n else np.clip(cv2.resize(v,n,interpolation=cv2.INTER_AREA if pp<q else cv2.INTER_CUBIC),0,1)) for k,v in B.items()}; h=lambda k:hex2rgb(c[k]); g=lambda k:B[k][...,None]
    col=np.broadcast_to(h('top'),(n[1],n[0],3)).astype(np.float32).copy(); mixin=lambda a,b,t:a*(1-t)+b*t
    col=mixin(col,col*h('grime')/max(h('top').max(),.5),g('grime')*.36); col=mixin(col,h('num'),g('num')*.94); col=mixin(col,h('tick'),g('tick')*.95)
    col=mixin(col,h('under'),g('under')); col=mixin(col,tone(B['tone'],c['wood'])[...,:3],g('wood')); col=mixin(col,col*.38,g('crack')*.8)
    for k,o in(('gra',.92),('cra',.9),('pen',.95)): col=mixin(col,h(k),np.clip(g(k),0,1)**.62*o)
    s=g('shade')*1.6; col=col*np.where(s<1,.30+.70*s,1.)+np.clip(s-1,0,1)*.30*(1-col)+g('spec')*0.; return np.dstack([np.clip(col,0,1),B['alpha']]).astype(np.float32)
@functools.lru_cache(4)
def note(q):
    """back: the arrow, still climbing"""
    s=I.handwriting('keep going',1.15,'marker',seed=14,wild=1.3); b=I.bounds(s); k=6.6/(b[2]-b[0]); s=[np.c_[a[:,0]*k+.6-b[0]*k,a[:,1]*k+5.2,a[:,2:]] for a in s]; s+=[I.lines([(8.4,4.9),(9.3,4.2),(9.6,2.6),(9.5,.9)]),I.lines([(8.75,1.8),(9.5,.8),(10.3,1.75)])]; return I.pencil(s,11,6.5,q,.17,'#000000',soft=.9)[...,3]
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); hh,ww=cv.shape[:2]; t=paint(c,pp); u=int(round(UP*pp))
    if panel=='front': im=t[u:]; cv=place(cv,im,(X0+W/2)*pp,im.shape[0]/2); cv[...,3]*=1-st.zone(G,panel,'trim',pp); return cv      # the frame goes in under the collar rib
    if panel=='back':
        k=int(round((UP+SEAM)*pp)); im=t[:k][::-1,::-1]; cv=place(cv,np.ascontiguousarray(im),(84-X0-W/2)*pp,SEAM*pp+(k/2)); cv[...,3]*=1-st.zone(G,panel,'trim',pp)
        q=max(pp,40.); m=note(q); m=np.clip(cv2.resize(m,(int(round(11*pp)),int(round(6.5*pp))),interpolation=cv2.INTER_AREA if q>pp else cv2.INTER_CUBIC),0,1); return place(cv,ink(np.clip(m,0,1)**.55,c['hand']),45.5*pp,15.*pp)
