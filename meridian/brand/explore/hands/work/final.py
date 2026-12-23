from noon import *
def moon(half=45,ap=AP,st=.19,rx=.585,cy=-.045,nw=.185,tip=-1.2,tb=.017,cutdeg=15,tk=.038,bev=0):
    T=t(half); dy=st/sin(radians(half)); a2=ap-dy; O=Point(0,0).buffer(1,quad_segs=180)
    we=P((0,ap),(-3*T,ap+3),(3*T,ap+3)); w2=P((0,a2),(-3*T,a2+3),(3*T,a2+3))
    a=radians(cutdeg); r=1-tk; ry=(r*cos(a)+cy)/sqrt(1-(r*sin(a)/rx)**2)
    I=ell(0,cy,rx,ry,180)
    ring=O.difference(we).difference(I.difference(w2)).difference(P((0,0),(-3*tan(a),-3),(3*tan(a),-3)))
    ys=a2+nw/T
    n=P((-nw,ys),(nw,ys),(tb,tip),(-tb,tip)).union(P((-nw,ys),(nw,ys),(0,ap-.004)))
    return unary_union([ring,n]).buffer(0)
def seal(th=.25,legx=.482,ov=.035,apex=0):
    D=dodec(1,.5); T=t(15); w=P((0,apex),(-3*T,apex+3),(3*T,apex+3)); ax=apex-th/sin(radians(15))-ov
    V=P((0,ax),(-3*T,ax+3),(3*T,ax+3)); c=mir(P((-legx,ax+legx/T),(-legx,-3),(0,-3),(0,ax)))
    g=D.difference(c.difference(V))
    g=g.union(V.intersection(box(-.2,-1.2,.2,-.7))).difference(w)
    return g
def doors(H=1.76,W=1.04,st=.27,d=.18,sl=.06,ov=.10):
    T=t(15); dy=d/sin(radians(15)); O=box(-W/2,-ov-.05,W/2,H); ap=dy-ov
    w=P((0,ap),(-3*T,ap+3),(3*T,ap+3)); v=P((0,-ov),(-3*T,3-ov),(3*T,3-ov)); x=W/2-st
    c=mir(P((-x,x/T-ov),(-x,-1),(0,-1),(0,-ov))); g=O.difference(w).difference(c.difference(v)).difference(mir(box(-W/2-1,-1,-x,0)))
    return g.difference(box(-sl/2,-1,sl/2,3))
if __name__=='__main__':
    G=[('A',moon()),('B',moon(half=40,ap=hr(11)[1]-.5/t(40),st=.18)),('C',moon(st=.17,rx=.61,nw=.165,tip=-1.25)),('D',seal()),('E',seal(th=.27,legx=.5)),('F',doors())]
    contact_marks(G,'work/r6.png',cell=600,cols=3)
