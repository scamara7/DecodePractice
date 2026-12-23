from geo import *
t=lambda d:tan(radians(d))
AP=hr(11)[1]-.5   # fold so that notch edges run 45deg through the 11 and 1 vertices
def ell(cx,cy,rx,ry,q=96): return A.scale(Point(cx,cy).buffer(1,quad_segs=q),rx,ry,origin=(cx,cy))
def noon(rx=.6,ry=.72,cy=0,st=.2,nw=.19,tip=-1.18,tb=.01,term='p',ap=AP,half=45,flare=0,ny=None,inner='round',w_term=None):
    O=dodec(1,0); T=t(half); dy=st/sin(radians(half))
    we=P((0,ap),(-3*T,ap+3),(3*T,ap+3)); w2=P((0,ap-dy),(-3*T,ap-dy+3),(3*T,ap-dy+3))
    I=ell(0,cy,rx,ry) if inner=='round' else A.scale(dodec(1,0),rx,ry,origin=(0,0))
    ring=O.difference(we).difference(I.difference(w2))
    v=np.array(hr(7))
    if term=='p': d=np.array([1,1.])
    elif term=='r': d=-v
    elif term=='v': d=np.array([0,1.])
    else: d=np.array([sin(radians(term)),cos(radians(term))])
    d=d/np.hypot(*d); q=v+d*max(.7,0) 
    cut=P(v-d*.5,v+d*.52,(0,(v+d*.52)[1]),(0,-3),(v[0],-3))
    ring=ring.difference(mir(cut))
    ys=ap-dy+nw/T if ny is None else ny   # shoulder of the hand meets counter exactly on the diagonal
    n=P((-nw,ys),(nw,ys),(tb,tip),(-tb,tip)).union(P((-nw,ys),(nw,ys),(0,ap-.01)))
    return unary_union([ring,n]).buffer(0)
