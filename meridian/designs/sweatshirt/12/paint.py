"""gilt + iron + light passes -> one hand-gilded picture per latitude"""
import sys, os, functools; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import three as t3
FW=dict(front=36.,back=64.); lin=lambda h: hex2rgb(h)**2.2
def widths(part,mode): return sorted(int(f[:-4].split('_')[-1]) for f in os.listdir(HERE+'/cache') if f.startswith(f'{part}_{mode}_') and f.endswith('.npy'))
def get(part,mode,W,H=None):
    ws=widths(part,mode)
    if not ws: return None
    w=next((v for v in ws if v>=W),ws[-1]); a=np.load(f'{HERE}/cache/{part}_{mode}_{w}.npy').astype(np.float32); H=H or int(round(W*a.shape[0]/a.shape[1])); a=np.nan_to_num(a); return a if a.shape[:2]==(H,W) else cv2.resize(a,(W,H),interpolation=cv2.INTER_AREA if w>W else cv2.INTER_CUBIC).clip(0,None)
def best(part): return widths(part,'gilt')[-1]
def fbm(w,h,pc,cm,seed,oc=5):
    """noise fixed in centimetres, the same drawing at every resolution"""
    r=np.random.default_rng(seed); o=np.zeros((h,w),np.float32); amp=1.; tot=0
    for k in range(oc):
        c=cm/2**k
        if c*pc<1.2: break
        n=r.random((int(80/c)+4,int(80/c)+4)).astype(np.float32); M=np.float32([[1/(c*pc),0,1],[0,1/(c*pc),1]]); o+=amp*cv2.warpAffine(n,M,(w,h),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP); tot+=amp; amp*=.58
    return o/tot
@functools.lru_cache(4)
def layers(part,W):
    g=get(part,'gilt',W); H=g.shape[0]; i=get(part,'iron',W,H); s=get(part,'sun',W,H); I=get(part,'id1',W,H); O=np.clip(i[...,3],0,1); pc=W/FW[part]; m=np.uint8(O>.5); pad=cv2.copyMakeBorder(m,1,1,1,1,cv2.BORDER_CONSTANT,value=0); e=cv2.distanceTransform(pad,cv2.DIST_L2,5)[1:-1,1:-1]/pc
    lum=i[...,:3].mean(-1)/np.maximum(O,.05); hp=lum/np.maximum(blur(lum*O,.6*pc)/np.maximum(blur(O,.6*pc),.05),.01)
    n=fbm(W,H,pc,9,3,2)*.38+fbm(W,H,pc,.8,5,5)*.62; st=fbm(W,H,pc,2.6,9,6)
    J=get(part,'id2',W,H) if part=='back' else None
    return dict(J=J,g=g,i=i,s=s,I=I,O=O,e=e,n=n,st=st,hp=hp,pc=pc)
def paint(part,W,c):
    q=layers(part,W); pc=q['pc']; O=q['O']; o=O[...,None]; H=O.shape[0]; w=c['wear'] if part=='front' else c.get('wear_b',c['wear'])
    yy=np.mgrid[0:H,0:W][0]/H; f=q['n']+.17*np.exp(-q['e']/.12)+.05*np.clip(q['hp']-1,-1,1); f=f+(c.get('low',.05)*(yy-.5) if part=='front' else 0); t=.68-.36*w-(np.clip(q['I'][...,0],0,1)*c.get('hour',.045) if part=='front' else 0); k=.012+.02/pc
    leaf=1-smoothstep(t-k,t+k,f); size=(1-smoothstep(t+.012-k,t+.012+k,f))-leaf             # leaf, and the red clay size that shows where leaf has just lifted
    if part=='back': tarn=smoothstep(.40,.62,q['st']*.45+q['n']*.55)[...,None]
    gi=np.clip(q['g'][...,:3],0,None); ir=q['i'][...,:3]; G=lin(c['leaf']); G2=lin(c.get('leaf2',c['leaf'])); I=lin(c['iron']); rs=lin(c['rust']); B=lin(c['bole'])
    ru=smoothstep(.46,.66,q['st']*.6+q['n']*.4+.12*np.exp(-q['e']/.3)*0)[...,None]*c.get('rusty',.6); irc=ir*(I*(1-ru)+rs*ru)*c.get('irongain',1.6)
    tone=(smoothstep(.22,.72,q['st']*.6+q['n']*.4)*.8)[...,None]; gc=gi*(G*(1-tone)+G2*tone)*c.get('gain',1.25); x=gc*leaf[...,None]+irc*(1-leaf-size)[...,None]+ir*B*1.7*size[...,None]
    if q['s'] is not None and part=='back':
        yx=np.mgrid[0:H,0:W]/W; dg=(yx[1]-.5)*.80+(yx[0]-.5)*.60; lit=(.10+.90*(1-smoothstep(-.015,.045,dg)))[...,None]; s=q['s'][...,:3]*lin(c['sun'])*c.get('sunk',1.)*lit; amb=c.get('amb',.45)*lin(c.get('cool','#ffffff')); base=(G*(1-tone)+G2*tone)*leaf[...,None]*c.get('gain',1.25)+(I*(1-ru)+rs*ru)*(1-leaf-size)[...,None]*.7+B*size[...,None]; mt=(G*(1-tone)+G2*tone)*leaf[...,None]*gi*c.get('gain',1.25); x=x*amb+s*(base-.72*(G*(1-tone)+G2*tone)*leaf[...,None]*c.get('gain',1.25))+mt*s*c.get('metal',2.2)
    if q['J'] is not None:
        J=np.clip(q['J'][...,:2]/np.maximum(O,.05)[...,None],0,1); org=ir*c.get('amb',.45)*1.1*lin(c.get('cool','#ffffff'))+(s if q['s'] is not None else 0); st_=J[...,:1]; eg=J[...,1:2]; x=x*(1-st_-eg).clip(0,1)+org*(st_*lin(c.get('straw','#d9b06a'))*2.2+eg*lin(c.get('egg','#e8efe6'))*1.7)
    A=np.clip(q['g'][...,3],0,1); sh=np.clip(A-O,0,1)*c.get('sha',.9); im=t3.grade(np.concatenate([x*1.0,o],-1),'studio',c.get('exp',.15)); 
    under=ink(np.clip(sh/np.maximum(1-O,.02),0,1)*(O<.98),c.get('shadow','#05060a')); return over(under,im,0,0)
