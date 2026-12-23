from geo import *
G=[]
t=lambda d:tan(radians(d))
def lomb(off=0,wx=.32,wy=.2,ap=.35,half=45,st=.12,nw=.09,tip=-1.25,gap=.42,term='v',inner='dodec',nt=.0,base=None,outer='dodec'):
    """dodecagon dial; noon vertex folded in to ap with sides at `half` deg from vertical; counters scaled -> swelling flank; needle"""
    O=dodec(1,off) if outer=='dodec' else Point(0,0).buffer(1,quad_segs=90)
    I=dodec(1,off) if inner=='dodec' else Point(0,0).buffer(1,quad_segs=90)
    I=A.scale(I,1-wx,1-wy,origin=(0,0))
    T=t(half); wedge=P((0,ap),(-3*T,ap+3),(3*T,ap+3))
    dy=st/sin(radians(half))
    wedge2=P((0,ap-dy),(-3*T,ap-dy+3),(3*T,ap-dy+3))
    ring=O.difference(wedge).difference(I.difference(wedge2))
    if term=='v': cut=box(-gap,-2,gap,-.4)
    elif term=='r': a=gap; cut=P((0,0),(-3*t(a),-3),(3*t(a),-3))
    elif term=='h': cut=box(-2,-2,2,base)
    ring=ring.difference(cut)
    y0=ap-dy*.5
    n=P((-nw,y0),(nw,y0),(nt,tip),(-nt,tip)) if nt else P((-nw,y0),(nw,y0),(0,tip))
    # keep needle below wedge
    n=n.difference(wedge)
    return ring.union(n)
G+= [('A',lomb()),('B',lomb(ap=.55,half=60,st=.16)),('C',lomb(ap=.2,half=30,st=.18,wx=.3)),
('D',lomb(inner='round',ap=.45,half=45,wx=.36,wy=.16)),('E',lomb(inner='round',outer='round',ap=.45,half=45,wx=.36,wy=.16)),
('F',lomb(off=.5,ap=.5,half=60,st=.18)),('G',lomb(ap=.5,half=45,st=.2,term='h',base=-.72,wx=.34,wy=.3,nw=.13)),
('H',lomb(ap=.45,half=45,st=.22,wx=.42,wy=.36,nw=.17,gap=.5,tip=-1.2)),('I',lomb(ap=.45,half=45,st=.2,term='r',gap=30,wx=.34,wy=.12,nw=.14)),
('J',lomb(ap=.62,half=60,st=.24,wx=.42,wy=.3,nw=.2,term='r',gap=30,inner='round',tip=-1.15))]
def cutM(D,apex,half,legx,th,tap=0):
    T=t(half); w=P((0,apex),(-3*T,apex+3),(3*T,apex+3)); dy=th/sin(radians(half))
    ax=apex-dy
    # counter apex point where vertical leg meets diagonal
    c=P((-legx,ax+legx/T),(-legx-tap,-3),(0,-3),(0,ax)); c=mir(c)
    v=P((0,ax),(-3*T,ax+3),(3*T,ax+3))
    return D.difference(w).difference(c.difference(v))
D0=dodec(1,0);D5=dodec(1,.5)
G+=[('K',cutM(D0,-.4,15,.44,.24)),('L',cutM(D0,-.62,15,.40,.17)),('M',cutM(D0,-.5,15,.40,.22,.06)),('N',cutM(D5,-.3,15,.44,.27)),('O',cutM(D0,-.2,22.5,.5,.3))]
contact_marks(G,'r2.png')
