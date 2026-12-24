"""The window itself: a two-light gothic window under a twelve-lobed oculus. Unit = window width; ASP = height/width."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import functools
from scipy import ndimage as ndi
ASP=2.40; SP=.880; A=.428; GAP=.072; O=(1-2*A-GAP)/2; HY=.335; LS=.800; BOT=ASP-.02; X0=(O,O+A+GAP); ROW=.178
# svg coordinates are x1000: resvg rounds a tiny viewBox
def _lan(x,y0,y1,w):
    x,y0,y1,w=(v*1000 for v in (x,y0,y1,w)); r=w*1.06; h=math.sqrt(r*r-(r-w/2)**2); return f'M{x} {y1}V{y0}A{r} {r} 0 0 1 {x+w/2} {y0-h}A{r} {r} 0 0 1 {x+w} {y0}V{y1}Z'
def _circ(x,y,r): x,y,r=(v*1000 for v in (x,y,r)); return f'M{x-r} {y}A{r} {r} 0 1 1 {x+r} {y}A{r} {r} 0 1 1 {x-r} {y}Z'
@functools.lru_cache(2)
def window(w_px=1400, lead=1.0):
    """glass mask 0..1 and pane labels (0 = lead or stone)"""
    W=int(w_px); H=int(round(W*ASP)); pm=lambda d: path_mask(d,W,H,(0,0,1000,1000*ASP)); X,Y=grid(W,H,W,False); aa=lambda v: np.clip(v*W+.5,0,1)
    lights=pm(''.join(_lan(x,LS,BOT,A) for x in X0)); R=.128; rl=.0405; th=(np.arange(12)+.5)*math.pi/6
    lobes=pm(''.join(_circ(.5+R*math.cos(t),HY+R*math.sin(t),rl) for t in th)); hub=pm(_circ(.5,HY,R)); rose=np.maximum(lobes,hub)
    arch=pm(_lan(0,SP,ASP,1.)); s=np.minimum(sdf(arch)/W-.028,-sdf(np.maximum(lights,rose))/W-.030); s[int(LS*H/ASP):]=-1; mid=(np.abs(X-.5)<.15)&(Y>HY); s[mid]=-1; eyes=grow((s>.013).astype(np.float32),.012*W)
    lab,n=ndi.label(eyes>.5); sz=ndi.sum(eyes,lab,range(1,n+1)); 
    for i,a in enumerate(sz): 
        if a<.004*W*W: eyes[lab==i+1]=0
    lw=.0068*lead; L=np.zeros_like(X); xc=np.where(X<.5,X-X0[0],X-X0[1])/A
    for k in (1/3,2/3): L=np.maximum(L,aa(lw-np.abs(xc-k)*A))
    ys=np.arange(BOT-ROW,LS-.33,-ROW)
    for i,y in enumerate(ys): L=np.maximum(L,aa((lw if (i+1)%3 else .0150*lead)-np.abs(Y-y)))
    L*=(lights>0); rr=np.hypot(X-.5,Y-HY); t=np.arctan2(Y-HY,X-.5); dt=np.abs(((t/(math.pi/6)+.5)%1)-.5)*(math.pi/6)*rr
    Lr=np.maximum(aa(lw-np.abs(rr-.050)),aa(lw-dt)*(rr>.050)); L=np.where(rose>0,Lr,L)
    g=np.maximum(np.maximum(lights,rose),eyes)*(1-L); lab,_=ndi.label(g>.5); return g.astype(np.float32),lab.astype(np.int32)
def bars(): return [BOT-ROW*3*k for k in (1,2,3)]
if __name__=='__main__':
    g,l=window(1000); save('cache/win.png',tone(resize(g,400,400*ASP),['#101114','#ffe9c0'])); print(l.max())
