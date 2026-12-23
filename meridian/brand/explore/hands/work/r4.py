from noon import *
G=[]
def rnd(ap=.4,half=45,st=.17,rx=.6,ry=.8,cy=-.02,nw=.17,tip=-1.22,a=30,tb=.012,cx=0,outer='c',term='r'):
    O=Point(0,0).buffer(1,quad_segs=128) if outer=='c' else dodec(1,0)
    T=t(half); dy=st/sin(radians(half))
    we=P((0,ap),(-3*T,ap+3),(3*T,ap+3)); w2=P((0,ap-dy),(-3*T,ap-dy+3),(3*T,ap-dy+3))
    # two counters, each its own ellipse => lombardic bowls
    I=unary_union([ell(-cx,cy,rx,ry,128),ell(cx,cy,rx,ry,128)])
    ring=O.difference(we).difference(I.difference(w2))
    ring=ring.difference(P((0,.2),(-3*t(a),-2.8),(3*t(a),-2.8)) if term=='r' else box(-a/100,-3,a/100,-.3))
    ys=ap-dy+nw/T
    n=P((-nw,ys),(nw,ys),(tb,tip),(-tb,tip)).union(P((-nw,ys),(nw,ys),(0,ap-.01)))
    return unary_union([ring,n]).buffer(0)
G+=[('A',rnd()),('B',rnd(half=52,ap=.52,st=.2,nw=.2)),('C',rnd(a=0,ry=.985,cy=-.05,rx=.62)),('D',rnd(a=14,ry=.93,rx=.64,cy=-.08,half=50,ap=.5)),
('E',rnd(outer='d',ap=AP,a=0,rx=.62,ry=.93,cy=-.05,st=.19,nw=.18)),('F',rnd(outer='d',ap=AP,a=0,rx=.62,ry=.86,cy=0,st=.19,nw=.18))]
def cutM(D,apex,half,legx,th,slit=0,sb=-.9):
    T=t(half); w=P((0,apex),(-3*T,apex+3),(3*T,apex+3)); dy=th/sin(radians(half)); ax=apex-dy
    c=mir(P((-legx,ax+legx/T),(-legx,-3),(0,-3),(0,ax))); v=P((0,ax),(-3*T,ax+3),(3*T,ax+3))
    g=D.difference(w).difference(c.difference(v))
    if slit: g=g.difference(box(-slit/2,sb,slit/2,apex+.2))
    return g
D5=dodec(1,.5)
G+=[('G',cutM(D5,0,15,.47,.25)),('H',cutM(D5,0,15,.4829,.25,.05,-2)),('I',cutM(D5,0,15,.52,.27,.045,-.66))]
def tall(H=1.75,W=1.0,st=.27,d=.17,half=15,sl=.05,stop=None,top=None):
    T=t(half); dy=d/sin(radians(half)); O=box(-W/2,0,W/2,H)
    ap=dy; w=P((0,ap),(-3*T,ap+3),(3*T,ap+3)); v=P((0,0),(-3*T,3),(3*T,3)); x=W/2-st
    c=mir(P((-x,x/T),(-x,-1),(0,-1),(0,0)))
    g=O.difference(w).difference(c.difference(v))
    if sl: g=g.difference(box(-sl/2,-1 if stop is None else stop,sl/2,ap+.2))
    if top: # shoulders cut on 30deg
        g=g.intersection(P((-W/2,-1),(W/2,-1),(W/2,H-top),(0,H-top+W/2*t(top and 60)),(-W/2,H-top)))
    return g
G+=[('J',tall()),('K',tall(stop=.3)),('L',tall(sl=0)),('M',tall(H=1.6,W=1.1,st=.26,d=.2,sl=0,top=.28)),('N',tall(H=1.73,W=1,st=.2,d=.2,sl=0)),('O',tall(H=2.1,W=1,st=.24,d=.15,sl=.045,half=12))]
contact_marks(G,'work/r4.png')
