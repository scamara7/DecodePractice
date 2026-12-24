"""three light channels + ids + etching -> one harness per latitude"""
import sys, os, functools, importlib.util; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import three as t3
def _m(n):
    k='fj12_'+n
    if k in sys.modules: return sys.modules[k]
    if n=='etch' : sys.modules.setdefault('geo',_m('geo'))
    sp=importlib.util.spec_from_file_location(k,f'{HERE}/{n}.py'); m=importlib.util.module_from_spec(sp); sys.modules[k]=m; sp.loader.exec_module(m); return m
geo=_m('geo'); etch=_m('etch'); lin=lambda h: hex2rgb(h)**2.2; CL=['steel','gilt','leather','mail','plack']
def widths(part,mode): return sorted(int(f[:-4].split('_')[-1]) for f in os.listdir(HERE+'/cache') if f.startswith(f'{part}_{mode}_') and f.endswith('.npy'))
def get(part,mode,W,H):
    ws=widths(part,mode); w=next((v for v in ws if v>=W),ws[-1]); a=np.load(f'{HERE}/cache/{part}_{mode}_{w}.npy').astype(np.float32); return a if a.shape[:2]==(H,W) else cv2.resize(a,(W,H),interpolation=cv2.INTER_AREA if w>W else cv2.INTER_CUBIC).clip(0,None)
@functools.lru_cache(3)
def layers(part,W):
    H=int(round(W*84/108.4)); pp=W/108.4; b=get(part,'beauty',W,H)[...,:3]
    if W>widths(part,'beauty')[-1]*1.15: b=np.clip(b+.5*(b-cv2.GaussianBlur(b,(0,0),.8*W/widths(part,'beauty')[-1])),0,None)
    I=np.concatenate([get(part,'id1',W,H)[...,:3],get(part,'id2',W,H)[...,:2]],-1); I=I/np.maximum(I.sum(-1,keepdims=True),.02); d=etch.vectors(part); m={k:etch.mask(d[k],W,H,pp) for k in('ground','orn','cut','num','nori','ncut')}
    rim=lambda gs,r: etch.mask([g.buffer(r) for g in gs],W,H,pp)
    m['bline']=np.clip(rim(d['ground'],.20)-rim(d['ground'],.10),0,1); m['nrim']=np.clip(rim(d['num'],.42)-m['num'],0,1); m['nline']=np.clip(rim(d['num'],.62)-rim(d['num'],.42),0,1)
    r=np.random.default_rng(7); n=cv2.resize(r.random((1100,1420)).astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC if W>1420 else cv2.INTER_AREA); m['peb']=np.clip((n-.5)*min(1,pp/22)*1.6,-.6,.8)
    yy=np.arange(H)[:,None]/pp; xx=np.arange(W)[None]/pp-geo.CX; yt=geo.ytop(part)(np.clip(np.abs(xx),0,36)); m['neck']=np.where(np.abs(xx)<14.2,smoothstep(-.55-1/pp,-.55+1/pp,yy-yt),1.).astype(np.float32); return dict(b=b,I=I,m=m,pp=pp)
def bevel(mk,pp,s=.035):
    g=blur(mk,max(.55,s*pp)); r=max(1,int(round(.05*pp))); return np.roll(g,(-r,-r),(0,1))-np.roll(g,(r,r),(0,1))        # light from top left
def paint(part,W,c):
    q=layers(part,W); b,I,m,pp=q['b'],q['I'],q['m'],q['pp']; sky,gnd,sun=(lin(c[k])*c.get(k+'k',1.) for k in('sky','gnd','sun')); E=b[...,0:1]*sky+b[...,1:2]*gnd+b[...,2:3]*sun
    lm=E.mean(-1,keepdims=True); E=E*(np.maximum(lm,1e-4)/.55)**(c.get('con',1.3)-1)
    T=I@np.stack([lin(c['metal'][k]) for k in CL]).astype(np.float32); x=E*T+I[...,[0]+[4]].sum(-1,keepdims=True)*np.maximum(E-c.get('coat',9.),0)*c.get('coatk',.55); plain=(1-I[...,1]-I[...,2]-I[...,3]).clip(0,1)
    def bite(x,G,O,C,gd,orn,edge):
        G=(G*plain)[...,None]; o=(O*(1-C*.88)*plain)[...,None]; g=E*lin(gd)*.8*(1+m['peb'][...,None])+lin(gd)*.10; on=E*lin(orn)*c.get('ornk',1.15)+lin(orn)*c.get('ornlift',.10); r=x*(1-G)+g*G; r=r*(1-o)+on*o; bv=bevel(O*G[...,0],pp)[...,None]; return np.clip(r*(1+.55*edge*bv),0,None)
    x=bite(x,m['ground'],m['orn'],m['cut'],c['etch'],c['orn'],1.); x*=1-.8*(m['bline']*plain)[...,None]
    x=bite(x,m['num'],m['nori'],m['ncut'],c['netch'],c['norn'],1.); r=(m['nrim']*plain)[...,None]; x=x*(1-r)+(E*lin(c['nrim'])*1.1+lin(c['nrim'])*c.get('riml',.12))*r; x*=1-.85*(m['nline']*plain)[...,None]
    return t3.grade(np.dstack([x*m['neck'][...,None],m['neck']]),'studio',c.get('exp',0.))
