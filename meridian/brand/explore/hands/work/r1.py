from geo import *
G=[]
t30=tan(radians(30)); t15=tan(radians(15))
# a: hour-angle M
def M60(H=1,s=.2,d=.2,vy=0):
    W=2*H*t30
    st=box(-W/2-s/2,0,-W/2+s/2,H)
    dg=line([(-W/2-s/2,H+ (s/2)/t30),(0,0),(W/2+s/2,H+(s/2)/t30)],d)
    clip=box(-9,-.0,9,H)
    return mir(st).union(dg).intersection(clip)
G.append(('a',M60()))
# b dodec cut to M, half-hour vertices, wedge 60
D=dodec(1,.5); 
def cutM(D,apex,half,low,legx,topc,th):
    # top wedge from apex, half angle; bottom counters: vertical outer edge, inner parallel to the wedge
    t=tan(radians(half)); w=P((0,apex),(-3*t,apex+3),(3*t,apex+3))
    # counter: left side x=-legx vertical, diagonal parallel offset
    dy=th/sin(radians(half))
    c=P((-legx,-3),(-legx,apex-dy+legx/t),(0,apex-dy),(legx,apex-dy+legx/t),(legx,-3))
    return D.difference(w).difference(c)
G.append(('b',cutM(D,-.3,30,0,.55,0,.30)))
G.append(('c',cutM(dodec(1,0),-.35,15,0,.5,0,.26)))
# d three needles
def needles(D,hw,ap,lx,lw,lt,b=-1.2):
    top=P((-hw,1.2),(hw,1.2),(0,ap)); l=P((-lx-lw,b),(-lx+lw,b),(-lx,lt))
    return D.difference(top).difference(mir(l))
G.append(('d',needles(dodec(1,.5),.30,-.72,.42,.2,.62)))
# e uncial dodec
def uncial(D0,w,nw,dip):
    ring=D0.difference(D0.buffer(-w,join_style=2))
    needle=P((-nw,1-w),(nw,1-w),(nw*.2,-1.15),(-nw*.2,-1.15))
    return ring.difference(box(-.45,-2,.45,-.5)).union(needle)
G.append(('e',uncial(dodec(1,0),.2,.14,0)))
G.append(('f',uncial(Point(0,0).buffer(1,quad_segs=64),.2,.14,0)))
# g uncial with dipped noon
def dip(w=.2,ap=.25,nw=.1,ob=.45):
    v=[hr(i) for i in (7,8,9,10,11)]+[(0,ap)]+[hr(i) for i in (1,2,3,4,5)]
    b=line(v,w); return b.union(P((-w/2,ap),(w/2,ap),(0,-1.2)))
G.append(('g',dip())); G.append(('h',dip(.24,.0)))
# i hexpath 8-10-6-2-4
G.append(('i',line([hr(8),hr(10),hr(6),hr(2),hr(4)],.26)))
G.append(('j',line([hr(7),hr(11),hr(6),hr(1),hr(5)],.2)))
# k four dauphine hands
def kite(p,q,w,f=.3):
    p,q=np.array(p,float),np.array(q,float); d=q-p; n=np.array([-d[1],d[0]])/np.hypot(*d); m=p+d*f
    return Polygon([p,m+n*w/2,q,m-n*w/2])
H=1;W=t30
G.append(('k',mir(unary_union([kite((-W,1.05),(-W,0),.22,.28),kite((-W,1.05),(0,-.03),.22,.28)]))))
# l book halves w slit
half=P((-.9,.95),(-.9,-.75),(-.04,-.75-.0),(-.04,.95-.86/ t30*1),)
G.append(('l',mir(P((-.8,.9),(-.8,-.9),(-.03,-.9+.77*t30),(-.03,.9-.77/t30)))))
# m folded page: solid with 60 peaks
G.append(('m',mir(P((-.03,-.3),(-.72,.9),(-.72,-.9),(-.03,-.9)))))
# n shards : each half stem+diag tapering to points
G.append(('n',mir(unary_union([P((-.8,1),(-.8+.3,1-.3/t30*1),(-.62,-1)),P((-.8,1),(-.0,.98-.8/t30*.98-.0),(-.0,-.0))]))))
# o dodec w needle slit + 60 wedge
o=dodec(1,.5).difference(P((0,-.35),(-3*t30,2.65),(3*t30,2.65))).difference(box(-.035,-.75,.035,0))
G.append(('o',o))
contact_marks(G,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/work/r1.png')
