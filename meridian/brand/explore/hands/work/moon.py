from noon import *
def moon(ap=.40,half=45,st=.17,rx=.62,ry=.985,cy=-.05,nw=.17,tip=-1.22,tb=.013,outer='c',tipw=.016,step=None,k=0):
    """dial + noon fold + hand. crescents are trimmed where they get thinner than tipw*2 (castable points)"""
    O=Point(0,0).buffer(1,quad_segs=180) if outer=='c' else dodec(1,0)
    T=t(half); dy=st/sin(radians(half)); a2=ap-dy
    we=P((0,ap),(-3*T,ap+3),(3*T,ap+3)); w2=P((0,a2),(-3*T,a2+3),(3*T,a2+3))
    I=ell(0,cy,rx,ry,180)
    ring=O.difference(we).difference(I.difference(w2)).difference(box(-.03,-3,.03,-.5))
    ring=unary_union([p for p in parts(ring)])
    # open: remove slivers
    core=ring.buffer(-tipw,join_style=1,quad_segs=16).buffer(tipw*1.0,join_style=1,quad_segs=16)
    low=box(-2,-2,2,-.4)
    ring=ring.difference(low).union(core.intersection(low))
    ys=a2+nw/T
    if step:
        y1,w1,w2_=step   # hour hand tapers from nw to w1 at y1, then minute hand w2_ -> tb
        n=P((-nw,ys),(nw,ys),(w1,y1),(w2_,y1-(w1-w2_)*1.7),(tb,tip),(-tb,tip),(-w2_,y1-(w1-w2_)*1.7),(-w1,y1))
    else: n=P((-nw,ys),(nw,ys),(tb,tip),(-tb,tip))
    n=n.union(P((-nw,ys),(nw,ys),(0,ap-.005)))
    return unary_union([ring,n]).buffer(0)
if __name__=='__main__':
    G=[('A',moon()),('B',moon(outer='d',ap=AP,rx=.63,ry=.95)),('C',moon(ap=.3,half=40,tip=-1.3,nw=.16,st=.175)),
    ('D',moon(step=(-.25,.13,.045))),('E',moon(outer='d',ap=AP,rx=.60,ry=.90,cy=-.09,nw=.19,st=.19)),('F',moon(rx=.58,nw=.19,st=.2,ap=.36,ry=.96))]
    contact_marks(G,'work/r5.png',cell=600,cols=3)
