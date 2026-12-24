"""pulls the plates: three inks, slightly out of register, overprinting where they cross"""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
def pull(o,c,pp):
    """dark cloth: the cloth is the black. light cloth: one ink is"""
    i1,i2,i3=c['inks']; dark=c['dark']; h,w=o['moon'].shape; sh=lambda a,x,y:cv2.warpAffine(a.astype(np.float32),np.float32([[1,0,x*pp],[0,1,y*pp]]),(w,h)); r2=c.get('reg2',(.05,-.035)); r3=c.get('reg3',(-.045,.04))
    wood=np.maximum(o['front'],o['track'])*o['fade']; rear=o['rear']*o['fade']; moon=o['moon']; ns=1-np.maximum(o['rim'],o['block'])
    key=np.maximum(np.maximum(wood,o['people']),o['car']*0); key=np.maximum(key,o['mesa']*(1-moon)*0)
    q=o['queue']; face=o['face']; block=np.clip(o['block']-0*face,0,1); hal=o['halo']
    ink3=lambda a:sh(a,*r3); ink2=lambda a:sh(a,*r2)
    if dark:
        cut=(1-key)*(1-o['halo']*0)                            # everything wooden is bare cloth inside the moon
        A1=moon*ns*cut*(1-o['car'])*(1-o['qhalo'])                       # moon
        lit=(1-moon)*ns; hal2=1-(hal-np.maximum(o['people'],o['car'])).clip(0,1)
        A1=np.maximum(A1,wood*lit*hal2*(1-o['car'])); A1=np.maximum(A1,o['people']*lit); A1=np.maximum(A1,q*lit); A1=np.maximum(A1,o['lamps']*ns)
        A1=np.maximum(A1,face*(1-o['inline'])); A1=np.maximum(A1,o['small'])
        A2=np.maximum(o['shade']*cut*ns*(1-o['lamps'])*(1-hal)*(1-o['qhalo']),o['glow']*ns*(1-wood*.999)*(1-hal)*(1-o['qhalo'])); A2=np.maximum(A2,o['car']*(1-o['trim'])*(1-o['people'])); A2=np.maximum(A2,np.maximum(o['split'],0)); A2=ink2(A2)
        A3=np.maximum(rear*ns*(1-wood)*(1-hal),o['dust']*ns*(1-wood*.999)*(1-o['qhalo'])); A3=np.maximum(A3,(block-o['rim']).clip(0,1)); A3=np.maximum(A3,o['mesa']*(1-moon)*ns*(1-wood)*(1-o['qhalo'])); A3=ink3(A3)
        L=[(A1,i1),(A3,i3),(A2,i2)]
    else:
        k=np.maximum(np.maximum(wood*ns,o['people']),q); k=np.maximum(k,(o['rim']-face).clip(0,1)); k=np.maximum(k,o['hatch']*(1-o['rim'])); k=np.maximum(k,o['small']); k=np.maximum(k,o['inline']*c.get('inl',1)); ko=1-o['lamps']*ns
        ed=(hal-np.maximum(o['people'],o['car'])).clip(0,1)
        A2=np.maximum(moon*ns*(1-hal)*ko,0); A2=np.maximum(A2,face*(1-o['lamps'])); A2=ink2(A2)
        A3=np.maximum(o['shade']*ns*ko*(1-hal),o['glow']*ns*(1-hal)); A3=np.maximum(A3,o['car']*(1-o['trim'])*(1-o['people'])); A3=np.maximum(A3,o['split']); A3=np.maximum(A3,o['dust']*ns*ko); A3=np.maximum(A3,(o['block']-o['rim']).clip(0,1)); A3=np.maximum(A3,rear*ns*(1-moon)*(1-hal)); A3=np.maximum(A3,o['mesa']*(1-moon)*ns); A3=ink3(A3); qk=1-(o['qhalo']-q).clip(0,1); A2=A2*qk; A3=A3*qk
        L=[(A2,i2),(A3,i3),(k*ko*(1-ed),i1)]
    rgb=np.ones((h,w,3),np.float32); al=np.zeros((h,w),np.float32); first=True
    for A,col in L:
        col=hex2rgb(col); A=np.clip(A,0,1)[...,None]; op=c.get('opaque',.0) if A is not None else 0
        mul=np.where(al[...,None]>1e-3,rgb*col*(1-.0)+0*rgb,col); mul=mul*(1-op)+col*op; na=al[...,None]*(1-A)+A; rgb=np.where(na>1e-4,(rgb*al[...,None]*(1-A)+mul*A)/np.maximum(na,1e-4),rgb); al=na[...,0]
    return np.dstack([rgb.clip(0,1),al.clip(0,1)]).astype(np.float32)
def board(o,c,pp):
    i1,i2,i3=[hex2rgb(x) for x in c['inks']]; dark=c['dark']; k=o['key'][...,None]; F=o['face'][...,None]; big=o['big'][...,None]; t=o['tone'][...,None]; cu=o['cuff'][...,None]; sh=o['shade'][...,None]; sil=o['sil'][...,None]
    base=i1 if dark else np.clip(i2*.0+hex2rgb('#fff6df' if c['lat']!='66N' else '#fffbe6'),0,1); tcol=base*i2 if dark else i2; rgb=np.ones(F.shape[:2]+(3,),np.float32)*base; rgb=rgb*(1-t*.9)+tcol*t*.9; hot=i2 if dark else i3; rgb=rgb*(1-big)+hot*big; rgb=rgb*(1-cu)+i3*cu
    if dark: a=np.maximum(F*(1-k),0); a2=sh; rgb=np.where(sh>F,i3,rgb); al=np.maximum(a,a2*(1-F))
    else: rgb=rgb*(1-k)+i1*k; ed=(sil-F).clip(0,1); rgb=np.where(sh>F,i3 if c['lat']!='23N' else i2,rgb); rgb=rgb*(1-ed)+i1*ed; al=np.maximum(np.maximum(F,sh),sil)
    return np.dstack([rgb.clip(0,1),al[...,0].clip(0,1)]).astype(np.float32)
