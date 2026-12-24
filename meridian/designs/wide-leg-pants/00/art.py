import sys, os, functools, importlib.util; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st
def _m(n):
    k='wp00_'+n
    if k not in sys.modules: sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m)
    return sys.modules[k]
G='wide-leg-pants'
META=dict(id='wide-leg-pants-00', garment=G, hour='00', name='Setlist',
  line='Twelve songs on gaffer tape, running down one leg. None of them exist yet.',
  story='Every show has one: the running order in fat marker on cloth tape, stuck where the band can see it. Mom Called comes right before 12 Missed, Bad Knee is on the knee, and the last strip is only a question. When an artist takes the seat, their real set goes here, a different pair for every night of the tour.',
  technique='Six-color water-based screen print with a matte high-density layer for the tape, so the strips stand off the cloth and the weave can be felt. On numbered pairs the strips are real cotton cloth tape, torn by hand, bonded and tacked at the corners.',
  print='Front: twelve strips about 20 x 5 cm down the wearer left leg, from 13 cm below the waist to 5 cm above the hem. Cable 21 x 28 cm on the right thigh, X 14 cm below the right knee. Back: two strips, 20 x 11 cm, left calf.',
  hero='front', lead=2, crop=('front',46.5,52.5),
  colors=[
    dict(lat='66N', name='House Lights',   garment='#dfe5e8', trim='#cfd7db', swatch=['#17191c','#ff5f1f','#f4f6f5'], A='#17191c', Ak='#f3f6f5', B='#ff5f1f', Bk='#121314', cord='#1d1f23', plug='#dfe3e8'),
    dict(lat='23N', name='Festival Field', garment='#d8b073', trim='#c99e5e', swatch=['#11939a','#fbf6ea','#d43d1c'], A='#11939a', Ak='#0d1213', B='#fbf6ea', Bk='#15120f', cord='#d43d1c', plug='#f0cf86'),
    dict(lat='0',   name='Curtain Up',     garment='#c1121f', trim='#a50d18', swatch=['#f8f4ea','#ff86b7','#141212'], A='#f8f4ea', Ak='#131112', B='#ff86b7', Bk='#1a0a10', cord='#f3ecdc', plug='#f0cf86'),
    dict(lat='23S', name='Load Out',       garment='#3c4227', trim='#31371f', swatch=['#e9cf96','#ea6a2a','#1c130b'], A='#e9cf96', Ak='#1c130b', B='#ea6a2a', Bk='#170c06', cord='#dfa52e', plug='#f0cf86'),
    dict(lat='66S', name='Blackout',       garment='#121316', trim='#0c0d0f', swatch=['#c9f2cf','#f4f5f1','#3a3d42'], A='#c9f2cf', Ak='#0f1712', B='#f4f5f1', Bk='#111214', cord='#c9f2cf', plug='#dfe3e8')])
CX,CY=19.6,47.6                                                                 # centre of the cable picture
@functools.lru_cache(2)
def tapes(pp): P=60 if pp<=60 else 118; return P,_m('tape').layers(P)
@functools.lru_cache(2)
def coil(pp):
    f=f'{HERE}/cache/coil.npz'
    if not os.path.exists(f) or os.path.getmtime(f)<os.path.getmtime(HERE+'/coil.py'): a,b=_m('coil').passes(56,40); np.savez(f,a=(a*255).astype(np.uint8),b=(b*255).astype(np.uint8))
    z=np.load(f); m=_m('coil'); o=[]
    for k in 'ab':
        i=z[k].astype(np.float32)/255; n=26
        for q in ((slice(0,n),slice(0,n)),(slice(-n,None),slice(-n,None))): i[q][...,3]=0                       # the two framing dots
        o.append(resize(i,int(round(m.W*pp)),int(round(m.H*pp))))
    return o
def lay(dst,rgb,a): dst[...,:3]=(dst[...,:3]*dst[...,3:]*(1-a[...,None])+rgb*a[...,None])/np.maximum(dst[...,3:]*(1-a[...,None])+a[...,None],1e-4); dst[...,3]=dst[...,3]*(1-a)+a
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); h,w=cv.shape[:2]; P,Y=tapes(pp); Y=Y[panel]; g=lambda n: cv2.resize(Y[n],(w,h),interpolation=cv2.INTER_AREA if P>pp else cv2.INTER_CUBIC).astype(np.float32)/255
    A,B,Kk,N,F,S,L=(g(n) for n in 'ABKNFSL'); L=L*2; light=sum(hex2rgb(c['garment']))/3; lay(cv,np.float32([.03,.02,.03]),S*(.9 if light>.3 else .75)); q=np.clip(A+B,0,1); m=(B/np.maximum(A+B,1e-3))[...,None]
    base=hex2rgb(c['A'])*(1-m)+hex2rgb(c['B'])*m; ik=hex2rgb(c['Ak'])*(1-m)+hex2rgb(c['Bk'])*m; lum=base.mean(-1,keepdims=True); rgb=base*(1+(L[...,None]-1)*(.80+.5*(1-lum)))+(np.clip(L-1,0,1)[...,None])*.10*(1-lum)
    rgb=rgb*(1-.85*N[...,None])+hex2rgb('#e6dfcf')*.85*N[...,None]; k=np.clip(Kk/np.maximum(q,1e-3),0,1)[...,None]; rgb=rgb*(1-k)+(ik*(.92+.08*L[...,None])+np.clip(L-1.04,0,1)[...,None]*.25)*k; lay(cv,np.clip(rgb,0,1),q)
    if F.max()>0: lay(cv,np.clip((hex2rgb('#cfc7b4')*.75+hex2rgb(c['A'])*.25)*L[...,None],0,1),F)
    if panel=='front':
        a,b=coil(pp); al=np.clip(a[...,3]+b[...,3],0,1); r=np.zeros((h,w),np.float32); y0,x0=int(round((CY-_m('coil').H/2)*pp)),int(round((CX-_m('coil').W/2)*pp)); yy=slice(max(0,y0),y0+al.shape[0]); r[yy,x0:x0+al.shape[1]]=al[max(0,-y0):]
        sh=cv2.warpAffine(r,np.float32([[1,0,.22*pp],[0,1,.34*pp]]),(w,h)); sh=cv2.GaussianBlur(sh,(0,0),.20*pp)*.50*(1-r); lay(cv,np.float32([.02,.015,.02]),sh*(1 if light>.3 else .8))
        l=a[...,:3].mean(-1)/.36; col=hex2rgb(c['cord']); lm=col.mean(); rub=np.clip(col*np.clip(l,0,1.9)[...,None]**.92+np.clip(l-1.05,0,1)[...,None]*(.30 if lm<.3 else .16),0,1); pg=b[...,:3]*hex2rgb(c['plug'])*1.12
        for im,aa in ((rub,a[...,3]),(np.clip(pg,0,1),b[...,3])): t=np.zeros((h,w,4),np.float32); t[yy,x0:x0+al.shape[1],:3]=im[max(0,-y0):]; t[yy,x0:x0+al.shape[1],3]=aa[max(0,-y0):]; lay(cv,t[...,:3],t[...,3])
    return cv
