from kit import *
B=lambda s,g: s.buffer(g,join_style=2,mitre_limit=4,cap_style=2)
def arcade(ov=230,sp=560,w=92,g=26,w2=64,H=1000,bars=True,cut=True,barY=700,py=600,hy=430,RR=1.0):
    a0,a1=0,sp; p0=sp-ov; p1=p0+sp
    r=sp/2
    R=sp*RR; h=math.sqrt(R*R-(R-r)**2); a=math.degrees(math.atan2(-h,-(R-r)))%360
    L=arc(a0+R,hy,R,180,a); top=hy-h
    Aleft=st(join((a0,H),L),w); Aright=st(join(np.c_[a0+a1-L[::-1,0],L[::-1,1]],(a1,H)),w)
    A=st(join((a0,H),L,np.c_[a0+a1-L[::-1,0],L[::-1,1]],(a1,H)),w)
    ptop=top+38 # overshoot handling
    P=st(join((p0,H),arc(p0+r,ptop+r,r,180,360),(p1,H)),w)
    mid=box(p0+w*.2,0,a1-w*.2,hy+120)
    # upper crossing : P over A ;  
    X=box(p0-w,-999,a1+w,hy+260)
    A2=A.difference(B(P,g).intersection(X))
    out=[A2,P]
    if bars:
        bar=box(a0,barY-w2/2,a1,barY+w2/2)
        bar=bar.difference(B(st([(p0,0),(p0,H)],w),g))
        rr=r*.95
        pb=st(join((p0,py),(p1-rr,py),arc(p1-rr,py-rr,rr,90,0)),w2)
        pb=pb.difference(B(st([(a1,0),(a1,H)],w),g))
        out+= [bar,pb]
        G=U(out)
        if cut: G=G.difference(box(p1-w,py+w2/2-6,p1+w,py+w2/2+g))
        return G
    return U(out)
def coin(v=1):
    n=12;R=560
    dod=Polygon([(R*math.cos(math.radians(15+30*k)),R*math.sin(math.radians(15+30*k))) for k in range(12)])
    dark=dod.intersection(box(0,-999,999,999)); rim=dod.difference(dod.buffer(-26,join_style=2))
    # M : wedge block
    h=330; s=360; w=130; f=lambda q:q
    half=poly([(-s,-h),(-s+w*1.25,-h),(0,h*.55),(0,h*1.0),(-s+w,-h*.3),(-s+w,h),(-s,h)])
    if v==2:
        h=360;s=340
        half=poly([(-s,-h),(-110,-h),(0,-h+250),(0,h),(-60,h),(-60-65,-h+130),(-60-85,-h+130),(-s+100,h),(-s,h)])
    m2=AF.scale(half,-1,1,origin=(0,0))
    return U([half,rim,dark.difference(m2)])
def coinP():
    R=560;dod=Polygon([(R*math.cos(math.radians(15+30*k)),R*math.sin(math.radians(15+30*k))) for k in range(12)])
    dark=dod.intersection(box(0,-999,999,999)); rim=dod.difference(dod.buffer(-26,join_style=2))
    h=350;s=350
    M=poly([(-s,-h),(-120,-h),(0,-h+270),(120,-h),(s,-h),(s,h),(-s,h)])
    A=poly([(-198,-h+120),(-178,-h+120),(-70,h+1),(-255,h+1)])
    P=U([box(65,-h+120,140,h+1),poly([(65,-h+120),(130,-h+120)],arc(130,-h+120+130,130,-90,90),[(65,-h+380)])])
    M=M.difference(U([A,P])); L=box(-999,-999,0,999);Rr=box(0,-999,999,999)
    return U([M.intersection(L),rim,dark.difference(M.intersection(Rr))])
gs=[arcade(),arcade(bars=False),arcade(ov=180,w=110,sp=520,w2=60),coin(1),coin(2),coinP()]
save('s3.png',contact([tile(g,440) for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs],6))
