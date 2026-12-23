from noon import *
G=[('A',noon()),('B',noon(term='r')),('C',noon(term='v')),('D',noon(st=.24,nw=.22,rx=.58)),('E',noon(st=.16,nw=.13,rx=.68,ry=.78)),
('F',noon(inner='d',rx=.66,ry=.74)),('G',noon(ap=AP-.12,half=37,st=.2)),('H',noon(cy=-.08,ry=.8,st=.2,rx=.6))]
def cutM(D,apex,half,legx,th,tap=0):
    T=t(half); w=P((0,apex),(-3*T,apex+3),(3*T,apex+3)); dy=th/sin(radians(half)); ax=apex-dy
    c=mir(P((-legx,ax+legx/T),(-legx-tap,-3),(0,-3),(0,ax))); v=P((0,ax),(-3*T,ax+3),(3*T,ax+3))
    return D.difference(w).difference(c.difference(v))
D5=dodec(1,.5)
G+=[('I',cutM(D5,0,15,.47,.27)),('J',cutM(D5,0,15,.42,.22)),('K',cutM(D5,-.12,15,.5,.25))]
def split(H=1,s=.24,d=.2,sl=.05,half=30,ov=.0):
    T=t(half); a=(H)*T+0; h=d/2/cos(radians(half)); 
    x0=-(sl/2+ (H)*T+ d/cos(radians(half)))   # diagonal's outer line hits (sl/2,0..)
    # diagonal lower edge passes through (-sl/2,0-ov); upper edge offset up by d/sin
    dy=d/sin(radians(half)); xl=-sl/2-(H+ov)*T  # lower edge x at H
    W=xl-0.0
    xo=xl-s*.0
    leg=xl+0
    outer=xl-.02
    diag=P((-sl/2,-ov),(-sl/2,-ov+dy),(-sl/2-(H+ov-dy)*T,H),(xl,H))
    stem=P((xl,H),(xl,0),(xl+s,0),(xl+s,H-s/T))
    return mir(diag.union(stem))
G+=[('L',split()),('M',split(half=15,H=1.2,s=.2,d=.13,sl=.04)),('N',split(half=30,s=.2,d=.26,sl=.05,ov=.22)),]
def chord(st=.17,dg=.2):
    v=[hr(h) for h in (7,11,6,1,5)]
    T=t(15); dy=dg/sin(radians(15)); wed=P((0,-1+dy),(-3*T,2+dy),(3*T,2+dy))
    m=P(v[0],v[1],v[2],v[3],v[4],(.5-st,-.866),(.5-st,.866-st/T),(0,-1),(-.5+st,.866-st/T),(-.5+st,-.866))
    return m,wed
def blade(H=1.0,half=30,dg=.2,st=.2,drop=.35,tip=.0):
    T=t(half); W=H*T; dy=dg/sin(radians(half))
    return mir(unary_union([P((-W,H),(-W,0),(-W+st,0),(-W+st,H-st/T),(0,0),(0,dy),(-W+dy*T,H)),P((0,dy),(-.11,.11/T),(0,-drop))]))
G+=[('O',blade()),('P',blade(half=24,drop=.45,dg=.17,st=.17))]
contact_marks(G,'work/r3.png')
