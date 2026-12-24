"""The cloth: every pixel asks which yarn is on top. Heavy 2/2 twill that turns into herringbone, brushed once, checked in both directions."""
import numpy as np, numba as nb, math, cv2
from atelier.core import *
YARN=.155                                    # cm: a proper horse-rug yarn
HALF=[(3.7,0),(.62,2),(.62,0),(2.79,3),(.62,0),(.62,2),(2.17,1)]     # half the sett, pivot to pivot: ground, line, ground, band, ground, line, second ground
def sett():
    s=[]
    for w,r in HALF: s+= [r]*int(round(w/YARN))
    return np.array(s+s[::-1],np.int64)        # pivots at index 0 and len/2
@nb.njit(cache=True,fastmath=True)
def _h(i,j):
    h=(i*374761393+j*668265263)&0x7fffffff; h=((h^(h>>13))*1274126177)&0x7fffffff; return ((h^(h>>16))&0xffff)/65535.
@nb.njit(cache=True,fastmath=True)
def _vn(x,y):
    i=int(math.floor(x)); j=int(math.floor(y)); u=x-i; v=y-j; u=u*u*(3-2*u); v=v*v*(3-2*v); return (_h(i,j)*(1-u)+_h(i+1,j)*u)*(1-v)+(_h(i,j+1)*(1-u)+_h(i+1,j+1)*u)*v
@nb.njit(cache=True,fastmath=True)
def weave(W,H,pp,ss,reg,M,sett,col,Y,out,relief):
    n=len(sett); lx,ly,lz=-.47,-.55,.69; q=1./math.sqrt(lx*lx+ly*ly+lz*lz); lx*=q; ly*=q; lz*=q; inv=1./(ss*ss)
    for y in range(H):
        for x in range(W):
            r=reg[y,x]
            if r==255: continue
            a,b,c0,d,e,f=M[r]; det=1.
            R=G=B=0.
            for sy in range(ss):
                for sx in range(ss):
                    X=(x+(sx+.5)/ss)/pp; Z=(y+(sy+.5)/ss)/pp; u=(a*X+b*Z+c0)/Y; v=(d*X+e*Z+f)/Y
                    wx=(_vn(u*.11+7,v*.13)-.5)*1.3; wy=(_vn(u*.13,v*.11+31)-.5)*1.3; u+=wx*.6; v+=wy*.6           # cloth is never ruled with a ruler
                    i=int(math.floor(u)); j=int(math.floor(v)); fu=u-i; fv=v-j; ii=i%n; jj=j%n
                    k=i%28; k=k if k<14 else 27-k; up=((k+j)%4)<2
                    if up: t=((k+j)%4)+fv if (i%28)<14 else ((k+j)%4)+fv; s=2*fu-1; role=sett[ii]; al=v; yid=i; oth=j
                    else:
                        t=((k+j)%4)-2+(fu if (i%28)<14 else 1-fu); s=2*fv-1; role=sett[jj]; al=u; yid=j+99991; oth=i
                    s*=.98; h=t/2.; arc=1-(2*h-1)**4; dz=-(2*h-1)*.62; nzs=math.sqrt(max(0.,1-s*s*.92))
                    tw=math.sin(6.283*(al*.72+s*.42)+_h(yid,3)*6.28)                     # ply twist
                    fb=_vn(al*3.1+yid*7.3,s*4.+yid*1.7)-.5
                    if up: nx=s*.95+tw*.16+fb*.5; ny=dz*-1.*-1.+fb*.2
                    else: ny=s*.95+tw*.16+fb*.5; nx=dz+fb*.2
                    # light in cloth axes -> turn normal back to garment axes
                    gx=(a*nx+d*ny); gy=(b*nx+e*ny); nz=.55+.6*nzs; l=1./math.sqrt(gx*gx+gy*gy+nz*nz); df=(gx*lx+gy*ly+nz*lz)*l; df=(df+.35)/1.35; df=0. if df<0 else df
                    ao=.42+.58*nzs*(.45+.55*arc); g=(.30+.92*df)*ao; g*=1+(tw*.10+fb*.34)
                    g*=1+(_h(yid,11)-.5)*.13+(_vn(u*.035,v*.035+9)-.5)*.10; g=1.02+(g-.74)*1.0*relief if False else (g/.70-1)*relief+1
                    nap=_vn(u*2.3+50,v*2.1)*.05
                    cr=col[role,0]; cg=col[role,1]; cb=col[role,2]; R+=cr*g*(1-nap)+nap*.30; G+=cg*g*(1-nap)+nap*.29; B+=cb*g*(1-nap)+nap*.27
            out[y,x,0]=R*inv; out[y,x,1]=G*inv; out[y,x,2]=B*inv
def cloth(W,H,pp,reg,maps,cols,relief=1.):
    out=np.zeros((H,W,3),np.float32); ss=max(1,int(math.ceil(34/pp))); C=np.stack([np.maximum(hex2rgb(c),.02)**2.2 for c in cols]).astype(np.float64)
    weave(W,H,float(pp),ss,reg.astype(np.uint8),np.array(maps,np.float64),sett(),C,YARN,out,relief); return np.clip(out,0,1)**(1/2.2)
