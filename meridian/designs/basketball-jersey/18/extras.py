"""The crest and the darn: real thread, laid over the knit in real colours."""
import numpy as np, cv2
from atelier.core import *
from atelier import thread as T, lettering as LT
D=9.2                                                   # canvas of the crest, cm; the patch is 8.0 across
def crest(pp,c):
    n=int(round(D*pp)); z=1.055; k=dict(viewbox=(-46,-46,92,92)); P0=lambda d,s=None,**q: path_mask(d,n,n,stroke=s,**k,**q); P=lambda d,s=None,**q: path_mask(d,n,n,stroke=s,viewbox=(-46/z,-44.6/z,92/z,92/z),**q)
    a=np.arange(12)*30+15; R=40.5; M=grow(P0('M'+' L'.join(f'{R*np.cos(np.radians(t)):.2f} {R*np.sin(np.radians(t)):.2f}' for t in a)+'Z',5),0); M=np.maximum(M,P0('M'+' L'.join(f'{R*np.cos(np.radians(t)):.2f} {R*np.sin(np.radians(t)):.2f}' for t in a)+'Z')); K=c['crest']; S=[]
    def sat(m,col,**q): S.append(T.satin(m,col,pp,**{**dict(thread_mm=.36,raise_mm=.7),**q}))
    # racket, behind: head, strings, throat, grip
    th=np.radians(44); r=lambda x,y: (13.5+x*np.cos(th)-y*np.sin(th),-15.5+x*np.sin(th)+y*np.cos(th)); pt=lambda x,y: '%.2f %.2f'%r(x,y)
    el=lambda rx,ry: 'M'+' L'.join(pt(rx*np.cos(t),ry*np.sin(t)) for t in np.linspace(0,2*np.pi,72)[:-1])+'Z'
    q=lambda a,b: ' '.join(f'M{pt(*u)} L{pt(*v)}' for u,v in zip(a,b)); xs=np.arange(-6.6,6.7,2.2); ys=np.arange(-8.8,8.9,2.2); fy=11.8*np.sqrt(1-(xs/9)**2); fx=9*np.sqrt(1-(ys/11.8)**2)
    for zz in (q(zip(xs,-fy),zip(xs,fy)),q(zip(-fx,ys),zip(fx,ys))): S.append(T.satin(P(zz,.62,cap='butt'),K['string'],pp,thread_mm=.4,raise_mm=.3))
    sat(P(f'M{pt(-3.4,11.3)} L{pt(0,17.5)} L{pt(3.4,11.3)}',2.1),K['wood']); sat(P(f'M{pt(0,16.5)} L{pt(0,38)}',3.0),K['wood']); sat(P(f'M{pt(0,33)} L{pt(0,45)}',4.2,cap='butt'),K['grip'],flow=44.)
    sat(P(el(9.6,12.4),2.5),K['wood'],raise_mm=.9)
    # ball about to drop
    bx,by,br=-13.5,-17.5,9.6; ball=P(f'M{bx-br} {by}a{br} {br} 0 1 0 {2*br} 0a{br} {br} 0 1 0 {-2*br} 0Z'); S.append(T.tatami(ball,K['ball'],pp,flow=24.,thread_mm=.36,stitch_mm=2.8))
    s2=f'M{bx-br} {by}L{bx+br} {by}M{bx} {by-br}L{bx} {by+br}M{bx-6.6} {by-7}Q{bx-1.6} {by} {bx-6.6} {by+7}M{bx+6.6} {by-7}Q{bx+1.6} {by} {bx+6.6} {by+7}'; R2=cv2.getRotationMatrix2D((n*(bx*z+46)/92,n*(by*z+44.6)/92),22,1); ln=cv2.warpAffine(P(s2,.95),R2,(n,n)); sat(np.minimum(ln,ball),K['line'],raise_mm=.8,thread_mm=.3); sat(P(f'M{bx-br} {by}a{br} {br} 0 1 0 {2*br} 0a{br} {br} 0 1 0 {-2*br} 0Z',1.3),K['line'],raise_mm=.8)
    # peach basket: staves, then hoops
    yt,yb,wt,wb=-3.5,17.,15.5,11.; m=6
    for i in range(m):
        u0,u1=i/m*2-1,(i+1)/m*2-1; g=.42; S.append(T.satin(P(f'M{u0*wt+g} {yt}L{u1*wt-g} {yt}L{u1*wb-g} {yb+1.4*(1-((u0+u1)/2)**2)}L{u0*wb+g} {yb+1.4*(1-((u0+u1)/2)**2)}Z'),K['stave'] if i%2 else K['stave2'],pp,flow=0.,thread_mm=.36,raise_mm=.8))
    for y,w,h in ((yt,wt+1.1,3.4),(5.6,13.9,2.3),(15.6,12.1,2.6)): sat(P(f'M{-w} {y}Q0 {y+3.} {w} {y}',h),K['hoop'],flow=90.,raise_mm=1.2)
    o=LT.outline('12 MEMBERS',c.get('cf','Graduate'),400,.80,tracking=.09,optical=.6); o=LT.grow_shape(LT.arc(o,3.46,180,under=True),.012); b=D/2; S.append(T.satin(np.asarray(LT.raster(o,pp,box=(-b,-b,b,b)))[:n,:n] if LT.raster(o,pp,box=(-b,-b,b,b)).shape[0]>=n else resize(LT.raster(o,pp,box=(-b,-b,b,b)),n,n),K['text'],pp,thread_mm=.3,raise_mm=.6))
    return T.patch(M,pp,'felt',K['felt'],S,K['border'],border_mm=3.4,lift_mm=1.6,shadow=.85)
def darn(pp,col,w=3.0,h=2.6,seed=4):
    """a moth hole, mended by hand: warp first, then woven over and under, in the only wool that was in the drawer"""
    pad=.7; W,H=int((w+2*pad)*pp),int((h+2*pad)*pp); st=T._Stage(W,H,pp); mm=st.mm; g=rng(seed); tb=T._Tubes(); c=T._lin(col); nx,ny=17,14; ox,oy=pad*10,pad*10; WW,HH=w*10,h*10
    hw=lambda y: 1-.20*(abs(2*y-1))**2.5
    e1=g.normal(size=(nx,2))*1.1; e2=g.normal(size=(ny,2))*1.1; t=np.linspace(0,1,70)
    for i in range(nx):
        x=ox+(i+.5)/nx*WW; u=(i+.5)/nx*2-1; l=1-.18*abs(u)**2.5; y=oy+HH/2+(t-.5)*(HH*l+3.4)+e1[i,0]; z=1.2+.55*np.sin(np.pi*((y-oy)/HH*ny)+np.pi*i); z=np.where((t<.04)|(t>.96),-.6,z); tb.add((np.stack([x+.35*np.sin(t*5+i)+e1[i,1]*.25,y,z],-1)*mm)[None],(np.float32(.80+.10*np.sin(t*23+i))*mm)[None],c,gain=1+g.normal()*.05,seed=i)
    for j in range(ny):
        y=oy+(j+.5)/ny*HH; u=(j+.5)/ny*2-1; l=1-.18*abs(u)**2.5; x=ox+WW/2+(t-.5)*(WW*l+3.2)+e2[j,0]; z=1.2-.55*np.sin(np.pi*((x-ox)/WW*nx)+np.pi*j); z=np.where((t<.04)|(t>.96),-.6,z); tb.add((np.stack([x,y+.4*np.sin(t*4+j*2)+e2[j,1]*.25,z],-1)*mm)[None],(np.float32(.82+.10*np.sin(t*19+j))*mm)[None],c,gain=1.03+g.normal()*.05,seed=50+j)
    st.draw(tb,'wool'); a=np.concatenate([b[0].reshape(-1,3) for b in tb.b]); q=g.integers(0,len(a),2600); st.hairs(a[q,0]+g.normal(size=2600)*.4*mm,a[q,1]+g.normal(size=2600)*.4*mm,a[q,2]+mm,np.minimum(1,c*1.25+.02),1.8,.30,1.9,3)
    return st.finish(ao=((.35,.5),(1.2,.5),(3,.4)),cast=.55,reach=5,ground=.8)
