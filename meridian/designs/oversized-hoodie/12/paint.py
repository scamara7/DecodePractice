"""neutral render passes -> one art-directed picture per latitude"""
import sys, os, functools; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import three as t3
FW=dict(front=56.,back=20.); lin=lambda h: hex2rgb(h)**2.2
CL=['steel','gold','blue','ruby','plate','zip','cloth','lining','tape']
def widths(part,mode): return sorted(int(f[:-4].split('_')[-1]) for f in os.listdir(HERE+'/cache') if f.startswith(f'{part}_{mode}_') and f.endswith('.npy'))
def get(part,mode,W,H=None):
    ws=widths(part,mode); w=next((v for v in ws if v>=W),ws[-1]); a=np.load(f'{HERE}/cache/{part}_{mode}_{w}.npy').astype(np.float32); H=H or int(round(W*a.shape[0]/a.shape[1])); return cv2.resize(a,(W,H),interpolation=cv2.INTER_AREA if w>W else cv2.INTER_CUBIC).clip(0,None) if a.shape[1]!=W or a.shape[0]!=H else a
def best(part): return widths(part,'beauty')[-1]
@functools.lru_cache(4)
def layers(part,W):
    b=get(part,'beauty',W); H=b.shape[0]; g=get(part,'glow',W,H); I=np.concatenate([get(part,f'id{k}',W,H)[...,:3] for k in (1,2,3)],-1); s=I.sum(-1,keepdims=True); I=I/np.maximum(s,.02); pc=W/FW[part]; A=b[...,3].copy()
    cl=I[...,6:9].sum(-1); m=np.uint8(((I[...,6]+I[...,7]+I[...,8]+I[...,5])<.5)&(A>.5)); d=cv2.distanceTransform(m,cv2.DIST_L2,5)/pc if part=='front' else np.full(A.shape,9,np.float32)
    pad=cv2.copyMakeBorder(np.uint8(A>.5),0,1 if part=='front' else 1,1,1,cv2.BORDER_CONSTANT,value=0); pad[-1]=pad[-2]; e=cv2.distanceTransform(pad,cv2.DIST_L2,5)[:-1,1:-1]/pc
    L=b[...,:3].mean(-1)/np.maximum(A,.05); sh=None
    if part=='front':
        o=(I[...,6]>.95)&(A>.95); yy,xx=np.mgrid[0:H,0:W]/W; rim=o&(e>.5)&(e<2.6); X=np.stack([np.ones(rim.sum()),xx[rim],yy[rim]],1); c=np.linalg.lstsq(X,L[rim],rcond=None)[0]; sh=L/np.maximum(c[0]+c[1]*xx+c[2]*yy,.02)
    return dict(b=b,g=g,I=I,A=A,d=d,e=e,sh=sh,pc=pc,L=L)
def paint(part,W,c):
    q=layers(part,W); I=q['I']; A=q['A'][...,None]; tint=np.stack([lin(c['ink'][k]) for k in CL]).astype(np.float32); T=I@tint; Tg=T
    mach=I[...,:5].sum(-1,keepdims=True); deep=c.get('deep',.30)+(1-c.get('deep',.30))*smoothstep(0,c.get('reach',4.5),q['d'])[...,None]; dk=1-mach*(1-deep)
    k=np.array([c.get('gain',{}).get(n,1.) for n in CL],np.float32); key=np.float32(c.get('key',(1,1,1))); x=q['b'][...,:3]*T*(I@k)[...,None]*dk*key+q['g'][...,:3]*(T*.75+.25*T.mean(-1,keepdims=True))*np.float32(lin(c.get('glow','#ffb050')))*c.get('glowk',.6)
    im=t3.grade(np.concatenate([x,A],-1),'studio',c.get('exp',.1)); 
    if part=='front':         # the outer cloth is not printed: only its folds and shadows are, on the garment's own colour
        o=np.clip(I[...,6],0,1); r=np.clip(q['sh'],.02,4)**c.get('fold',1.0); cs=float(hex2rgb(c['garment']).mean()); f=smoothstep(.2,5.5,q['e'])
        sa=(1-np.minimum(r,1)**(1/2.2))*f*c.get('sha',1.); hi=np.clip(cs*(np.maximum(r,1)**(1/2.2)-1)/(1-cs)*c.get('hi',1.),0,.8)*f+np.clip(r-1,0,1)*f*c.get('sheenk',0.); hc=hex2rgb(c.get('hicol','#ffffff')); a=np.maximum(sa,hi); col=np.where((hi>sa)[...,None],hc,hex2rgb(c.get('shadow','#05060a')))
        cloth=np.dstack([np.broadcast_to(col,im[...,:3].shape),a*(o>0)]).astype(np.float32); ob=1-o; top=im.copy(); top[...,3]*=smoothstep(.02,.98,ob); im=over(cloth,top,0,0)
    return im
