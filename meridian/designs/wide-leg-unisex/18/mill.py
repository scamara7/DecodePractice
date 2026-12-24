"""The mill: real yarns in a real weave, per pixel. A cloth = weave matrix + warp order + weft order + yarn pitch. Everything in cm."""
import numpy as np, cv2, functools
from numba import njit
F=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/fonts/'
def lin(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16)/255 for i in (0,2,4)],np.float32)**2.2
def mixh(a,b,t): c=(lin(a)*(1-t)+lin(b)*t)**(1/2.2); return '#%02x%02x%02x'%tuple(int(round(v*255)) for v in c)
PLAIN=np.array([[1,0],[0,1]]); TW22=np.array([[(i-j)%4<2 for i in range(4)] for j in range(4)]).astype(int); TW31=np.array([[(i-j)%4<3 for i in range(4)] for j in range(4)]).astype(int)
SATIN=np.array([[(i*2-j)%5!=0 for i in range(5)] for j in range(5)]).astype(int); BASK=np.kron(PLAIN,np.ones((2,2),int))
def HERR(n): a=np.array([[(i-j)%4<2 for i in range(n)] for j in range(4)]); b=np.array([[(-i-j-1)%4<2 for i in range(n)] for j in range(4)]); return np.hstack([a,b]).astype(int)
@njit(cache=True,fastmath=True)
def _h(i,j,k):
    n=(i*374761393+j*668265263+k*974634777)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffff)/65535.
@njit(cache=True,fastmath=True)
def _weave(U,V,pu,pv,M,CA,CB,rel,irr,sheen,seed,out):
    H,W=U.shape; my,mx=M.shape; na=CA.shape[0]; nb=CB.shape[0]
    for y in range(H):
        for x in range(W):
            u=U[y,x]/pu; v=V[y,x]/pv; u+=irr*.35*np.sin(v*.13+_h(int(np.floor(u)),0,seed)*6.28); v+=irr*.35*np.sin(u*.11+_h(int(np.floor(v)),1,seed)*6.28)
            i=int(np.floor(u)); j=int(np.floor(v)); fu=u-i-.5; fv=v-j-.5; up=M[j%my,i%mx]
            if up:
                a=fu; n0=M[(j-1)%my,i%mx]; n1=M[(j+1)%my,i%mx]; al=fv; th=_h(i,7,seed); sl=_h(i,j//5,seed+3)
            else:
                a=fv; n0=1-M[j%my,(i-1)%mx]; n1=1-M[j%my,(i+1)%mx]; al=fu; th=_h(j,9,seed); sl=_h(j,i//5,seed+4)
            e=0.
            if al<0 and n0==0: e=-al*2
            if al>0 and n1==0: e=al*2
            body=1.-3.0*a*a; body=max(body,0.); lit=1.-.30*a*2 if up==0 else 1.-.12*a*2; dip=1.-.55*e*e
            ply=.93+.10*np.sin((al+a*1.4+(i if up else j)*.37)*12.566)
            s=(1.-rel)+rel*(.30+.92*body*dip*lit*ply); s*=1.+irr*.55*(th-.5)+irr*.4*(sl-.5)
            if up: s*=1.+sheen*.30*(1.-e)
            for k in range(3): out[y,x,k]=(CA[i%na,k] if up else CB[j%nb,k])*s
def yarns(seq): return np.concatenate([np.repeat(lin(c)[None],n,0) for c,n in seq]).astype(np.float32)
def mirror(seq): return seq+seq[-2:0:-1]
def weave(U,V,p,M,warp,weft,rel=.75,irr=.25,sheen=0,seed=1,pv=None):
    out=np.empty(U.shape+(3,),np.float32); _weave(U,V,p,pv or p,np.ascontiguousarray(M).astype(np.int64),yarns(warp),yarns(weft),rel,irr,sheen,seed,out); return out
def lookup(tile,q,U,V):
    h,w=tile.shape[:2]; return tile[np.floor(V*q).astype(int)%h,np.floor(U*q).astype(int)%w]
# ---- printed cloths: small tiles, drawn, half-dropped
def _poly(im,p,col,q): 
    h,w=im.shape; p=np.asarray(p)*q
    for ox in (-w,0,w):
        for oy in (-h,0,h): cv2.fillPoly(im,[np.round((p+[ox,oy])*16).astype(np.int32)],int(col),cv2.LINE_8,4)
def _petal(x,y,a,L,W,n=16):
    t=np.linspace(0,1,n); w=W*np.sin(np.pi*t**.8)**.8; p=np.r_[np.c_[t*L,w],np.c_[t[::-1]*L,-w[::-1]]]; c,s=np.cos(a),np.sin(a); return np.c_[p[:,0]*c-p[:,1]*s+x,p[:,0]*s+p[:,1]*c+y]
def _disc(x,y,r): t=np.linspace(0,6.283,22); return np.c_[x+r*np.cos(t),y+r*np.sin(t)]
@functools.lru_cache(None)
def foulard_tile(kind):
    q=100; P=2.5 if kind=='sun' else 1.3; w=int(P*q); im=np.zeros((w,w),np.uint8)
    for x,y in ((P/4,P/4),(P*3/4,P*3/4)):
        if kind=='sun':
            for k in range(12): _poly(im,_petal(x,y,k*np.pi/6,.60,.082),1 if k%3 else 2,q)
            _poly(im,_disc(x,y,.25),1,q); _poly(im,_disc(x,y,.14),2,q)
        else: _poly(im,[(x,y-.3),(x+.2,y),(x,y+.3),(x-.2,y)],1,q); _poly(im,[(x,y-.15),(x+.1,y),(x,y+.15),(x-.1,y)],2,q)
    if kind=='sun':
        for x,y in ((P*3/4,P/4),(P/4,P*3/4)): _poly(im,_disc(x,y,.09),2,q)
    return im,q
@functools.lru_cache(None)
def floral_tile(seed,S,big):
    """a garden with no order in it: 0 ground 1 leaf 2 petal A 3 petal B 4 petal shade 5 eye 6 stem"""
    q=80; r=np.random.default_rng(seed); im=np.zeros((int(S*q),int(S*q)),np.uint8); pts=[]
    tries=0
    while tries<6000:
        tries+=1; R=big*r.choice([1.,.68,.4],p=[.3,.35,.35]) if tries<2500 else big*.3; p=r.random(2)*S
        if all(np.hypot(*((p-o[0]+S/2)%S-S/2))>(R+o[1])*.93 for o in pts): pts.append((p,R,r.random()*6.28,int(r.integers(0,2)),int(r.choice([5,6,8]))))
    for p,R,a,k,n in pts:
        for i in range(int(r.integers(2,5))): b=a+i*2.1+r.random(); t=np.linspace(0,1,12); L=R*1.5; c=p+np.c_[np.cos(b+t*.9)*L*t,np.sin(b+t*.9)*L*t]; o=np.c_[-np.sin(b+t*.9),np.cos(b+t*.9)]*.028*big**.3; _poly(im,np.r_[c+o,(c-o)[::-1]],6,q); e=c[-1]; _poly(im,_petal(e[0],e[1],b+.9,R*.62,R*.15),1,q); _poly(im,_petal(c[7][0],c[7][1],b+1.7,R*.45,R*.12),1,q)
    for p,R,a,k,n in pts:
        if R<big*.35: _poly(im,_disc(*p,R*.36),2+k,q); continue
        for i in range(n): _poly(im,_petal(p[0],p[1],a+i*6.283/n,R*.92,R*1.75/n),2+k,q)
        for i in range(n): _poly(im,_petal(p[0],p[1],a+i*6.283/n,R*.6,R*.35/n),4,q)
        _poly(im,_disc(*p,R*.2),5,q)
        for i in range(n*2): z=a+i*3.1416/n; _poly(im,_disc(p[0]+np.cos(z)*R*.3,p[1]+np.sin(z)*R*.3,R*.035),5,q)
    return im,q
def printed(U,V,tile,cols,ground,p=.042,sheen=0,M=PLAIN,rel=.38,seed=1):
    im,q=tile; pal=np.stack([lin(c) for c in cols]); base=weave(U,V,p,M,[('#ffffff',1)],[('#ffffff',1)],rel,.18,sheen,seed); return pal[lookup(im,q,U,V)]*base
def corduroy(U,V,c,wale=.34,seed=1):
    u=U/wale; f=u-np.floor(u)-.5; i=np.floor(u).astype(int); z=np.sqrt(np.clip(1-(f*2.15)**2,0,1)); n=np.sin(V*61+np.sin(V*23+i*1.7)*2+f*5)*.5+np.sin(V*137+i*2.1+f*13)*.5; L=.20+.80*z*(1-.55*f)+.09*n*z; w=np.sin(V*.7+i*.21)*.05+np.sin(V*2.3+i*.9)*.03; return lin(c)*np.clip(L+w,0.05,2)[...,None]
def seersucker(U,V,a,b,w=.32,p=.05,seed=1,n=None):
    n=max(2,int(round(w/p))); o=weave(U,V,p,PLAIN,[(a,n),(b,n)],[(a,1)],.6,.25,0,seed); f=(U/(2*n*p))%1; m=np.where(f<.5,np.sin(np.pi*f*2),0); i=np.floor(U/(2*n*p)); r=np.sin(V*11.5+np.sin(V*3.1+i*2.4)*2.2+i*1.9); return o*(1+.24*m*r)[...,None]
