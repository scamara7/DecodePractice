"""chalk evidence: every mark is built once as a powder map (0..1), cached, and coloured per latitude"""
import sys, os, math, hashlib; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier.core import *; import importlib; K=importlib.import_module('atelier.ink')
import numpy as np, cv2
n_=K._n
def maps(size,spread,seed):
    f=f'{HERE}/cache/hand_{size}_{spread}_{seed}.npz'
    if not os.path.exists(f): a=K._hand_maps(size,spread,seed); np.savez(f,h=a[0].astype(np.float16),i=a[1].astype(np.float16),c=a[2].astype(np.float16),m=np.float64(a[3:])); K._HC.clear()
    z=np.load(f); m=z['m']; return z['h'].astype(np.float32),z['i'].astype(np.float32),z['c'].astype(np.float32),float(m[0]),int(m[1]),int(m[2])
def contact(size,spread,seed,P,w,h,cx,cy,rot,gain,flip=False):
    """contact height, ridges, creases of a hand laid on a w x h cm sheet. (cx,cy)= middle of the palm, rot degrees clockwise, gain per finger = uneven grip"""
    H0,I,C,P0,W0,Hh=maps(size,spread,seed); L=size
    X,Y=np.meshgrid((np.arange(W0,dtype=np.float32)+.5)/P0/L-.60,(np.arange(Hh,dtype=np.float32)+.5)/P0/L-.075)
    q=6; s=cv2.resize(H0,None,fx=1/q,fy=1/q,interpolation=cv2.INTER_AREA); r=int(L*.036*P0/q)|1        # flesh bridges the joints: close the gaps, keep the fold lines
    cl=cv2.morphologyEx(s,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(max(3,int(r*.4)|1),int(r*2.5)|1))); cl=cv2.GaussianBlur(cl,(0,0),1.8); b=int(L*.011*P0/q)*2+1; big=cv2.GaussianBlur(cv2.dilate(np.maximum(s,cl-.10),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(b,b))),(0,0),2.2); Hc=np.maximum(H0,cv2.resize(big,(W0,Hh),interpolation=cv2.INTER_CUBIC)-.10)
    pads=[(-.195,.62,gain[0]),(-.15,.25,gain[1]),(-.02,.2,gain[2]),(.10,.25,gain[3]),(.21,.36,gain[4]),(.12,.78,gain[5]),(-.09,.80,gain[6])]; g=np.zeros_like(X); wt=g+1e-4
    for px,py,v in pads: k=np.exp(-(((X-px)/.075)**2+((Y-py)/.17)**2)); g+=k*v; wt+=k
    Hc=np.where(Hc>-.6,Hc+.24*np.exp(-((X-.02)/.10)**2-((Y-.70)/.12)**2),Hc)+g/wt; tw=np.clip(.12+smoothstep(.62,.74,Y)*1.,0,1)*smoothstep(-.21,-.15,X); S=P/P0; a=math.radians(rot); ox,oy=(.60+.02)*L*P0,(.075+.70)*L*P0; f=-1 if flip else 1; ca,sa=math.cos(a)/S,math.sin(a)/S
    M=np.float32([[f*ca,f*sa,ox-f*(ca*cx*P+sa*cy*P)],[-sa,ca,oy-(-sa*cx*P+ca*cy*P)]]); Z=(int(w*P),int(h*P)); it=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP
    if S<.7: k=.45/S; Hc,I,C=[cv2.GaussianBlur(x,(0,0),k) for x in (Hc,I,C)]
    return [cv2.warpAffine(x,M,Z,flags=it,borderMode=cv2.BORDER_CONSTANT,borderValue=b) for x,b in ((Hc,-1.),(I,0.),(C,0.),(tw,0.))]
def powder(A,P,dust,seed): return K._powder(np.clip(A,0,1),P,'#ffffff',dust,seed,1.1,.35)[...,3]
def cloth(W,H,P,seed):
    """what the cloth gives back: brushed-fleece tooth plus the wales of the knit"""
    return K._tooth(W,H,P,seed)*.80+(K.knit(W/P,H/P,P,wale=.10,seed=seed)[:H,:W]-.5)*.55
def fit(a,H,W): return a if a.shape==(H,W) else cv2.resize(a,(W,H))
def press(size,spread,seed,P,w,h,cx,cy,rot,pressure=.7,gain=(0,)*7,dust=.6,drag=0,ang=90,flip=False,lift=1.3,patch=.5,crisp=1.):
    """a palm set down, then (drag cm along ang) pulled away"""
    Hc,I,C,TW=contact(size,spread,seed,P,w,h,cx,cy,rot,gain,flip); H,W=Hc.shape; tooth=fit(cloth(W,H,P,seed+3),H,W); big=n_(W,H,P,size*.15,seed+41,3); mid=n_(W,H,P,.7,seed+42,4,.65)
    t=Hc+mid*.17+big*patch-(.50-pressure*.62); body=smoothstep(-.05,.16,t); pr=np.clip(.12+pressure*.62+np.clip(t,0,1)*.42+big*patch*1.1+mid*.22+.05,0,1.25); rim=np.exp(-((t-.05)/.08)**2)*.14
    dep=body*smoothstep(.58-pr*.62,.98-pr*.52,.36+I*.36*(1.25-pr*.5)+tooth*.60+rim)*(1-C*np.clip(1.15-pr*.35,0,1))*crisp
    if drag:
        a=math.radians(ang); X,Y=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); u=(X*math.cos(a)+Y*math.sin(a))/P; v=(Y*math.cos(a)-X*math.sin(a))/P; wv=n_(W,H,P,9,seed+50,2)*.8
        st=K._fbm_xy((v+wv)/.16,u/7.,np.ones_like(u),seed+45,5,.72,.16*P); st2=K._fbm_xy((v+wv)/.9,u/11.,np.ones_like(u),seed+46,3,.6,.9*P); acc=np.zeros_like(dep); q=4; sm=lambda z:cv2.resize(z,(W//q,H//q),interpolation=cv2.INTER_AREA); b=sm(np.clip(t+.06,0,.9)*(1-C*.5)*TW); y,x=np.mgrid[0:H//q,0:W//q].astype(np.float32); n=90; A=np.zeros_like(b)
        for i in range(n):          # the powder left behind thins as the hand runs out of it and lifts
            e=i/(n-1); A=np.maximum(A,cv2.remap(b,x-math.cos(a)*drag*P/q*e,y-math.sin(a)*drag*P/q*e,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)*(1-e**lift)**.8-e*.12)  # noqa
        A=cv2.resize(A,(W,H),interpolation=cv2.INTER_CUBIC); pr=np.clip(A,0,1)*1.25*(pressure+.25)+st*.72+st2*1.15-.22; dr=(A>.015)*smoothstep(.50-pr*.55,1.02-pr*.55,.42+tooth*.50)*smoothstep(.0,.16,A)*.9; own=cv2.GaussianBlur(body,(0,0),.22*P); fr=smoothstep(.9,.25,cv2.GaussianBlur(body,(0,0),.7*P)*1.4); dr=dr*(.30+.62*fr)*(1-own*.8); ov=smoothstep(.1,.5,A)*np.clip(.35+st2*1.9,.0,.75); dep=np.maximum(dep*(1-ov*.55*(.55+st*.8)),dr)
    return powder(dep,P,dust,seed+46)
def swipe(P,w,h,arc,length,fingers,seed,pressure=.7,dust=.5,onset=.8,fade=1.6,heel=0):
    """fingers wiped along an arc. arc=(cx,cy,R,a0,dir): centre and radius in cm, starting angle in degrees, dir +-1. fingers=[(offset,half width,strength,start delay cm,length factor)]"""
    W,H=int(w*P),int(h*P); X,Y=np.meshgrid((np.arange(W,dtype=np.float32)+.5)/P,(np.arange(H,dtype=np.float32)+.5)/P); cx,cy,R,a0,d=arc; r=np.hypot(X-cx,Y-cy); an=np.arctan2(Y-cy,X-cx); da=(an-math.radians(a0))*d; da=(da+math.pi)%(2*math.pi)-math.pi; s=da*R; v=r-R
    v=v+n_(W,H,P,30,seed+1,1)*.9; tooth=fit(cloth(W,H,P,seed+3),H,W); one=np.ones_like(s); mid=n_(W,H,P,.8,seed+5,4,.6); dep=np.zeros_like(s)
    for i,(o,hw,k,dl,lf) in enumerate(fingers):
        S=s-dl; L=length*lf; e=np.clip(S/L,0,1); vv=(v-o+.22*np.sin(S/17+i*2.3)-.012*S*(i-1.5)*.55); w_=hw*(1-.22*e)*(1+.0*S); q=1-np.abs(vv/w_)**2.4-np.clip((hw*1.5-S)/(hw*1.5),0,3)**2.4
        st=K._fbm_xy(vv/.15,S/8.,one,seed+45+i,5,.74,.15*P); st2=K._fbm_xy(vv/.7,S/9.,one,seed+65+i,3,.6,.7*P); load=k*(.44+.80*np.exp(-np.maximum(S,0)/7.0)+.16*np.sin(S/(3.1+i*.7)+i*2)*smoothstep(4,14,S))*(1-e**fade)
        sk=smoothstep(.30,-.35,n_(W,H,P,(1.5,5),seed+80+i,3,ang=0))*0
        pr=(np.clip(q,0,1)*.30+load*1.05+st*.75*(.35+.65*smoothstep(0,5,S))+st2*.7+mid*.22)*(pressure+.35)-.10
        dep=np.maximum(dep,smoothstep(-.02,.20,q+mid*.25)*(S>-1)*smoothstep(.0,.06,1-e)*smoothstep(.54-pr*.6,1.04-pr*.6,.40+tooth*.52)*.94)
    return powder(dep,P,dust,seed+9)
def clap(P,w,h,x,y,radius,seed,amount=.7,burst=.9):
    a=K.chalk_dust(w,h,P,x,y,radius,amount,'#ffffff',burst,seed)[...,3]; H,W=a.shape; Y,X=np.mgrid[0:H,0:W]/P; r=np.hypot(X-x,Y-y); m=min(x,y,w-x,h-y); return a*smoothstep(m*.98,m*.55,r+n_(W,H,P,7,seed+3,3)*5)

def snap(P,w,h,seed):
    """a carpenter's chalk line pulled tight and snapped: hard line, the twist of the string, powder thrown off both sides, and the second bounce"""
    W,H=int(w*P),int(h*P); X,Y=np.meshgrid((np.arange(W,dtype=np.float32)+.5)/P,(np.arange(H,dtype=np.float32)+.5)/P); T=fit(cloth(W,H,P,seed),H,W); one=np.ones_like(X); d=Y-h/2-(X-w/2)*.028; ad=np.abs(d); load=.75+n_(W,1,P,6,seed+2,3)[:1]*1.1
    core=np.exp(-(ad/.19)**4)*smoothstep(-.10,.32,load*.55+.30*np.sin((X+d*1.2)*2*np.pi/.55)*.35+T*.45); d2=np.abs(d-.55-.004*(X-w/2)); two=np.exp(-(d2/.07)**2)*smoothstep(.25,.7,.38+n_(W,1,P,9,seed+4,2)[:1]*1.2+T*.5)*.7
    thr=K._fbm_xy(X/.10,d/2.2,one,seed+6,4,.75,.10*P); fuzz=np.exp(-ad/(.55+.9*np.clip(load,.2,1.4)*np.clip(thr+.45,.05,1)))*smoothstep(.25,.85,.42+thr*.8+T*.55)*.75
    A=np.maximum(np.maximum(core*.95,two),fuzz*np.clip(load,.3,1.2)); return powder(A,P,1.0,seed+9)
