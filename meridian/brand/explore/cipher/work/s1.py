from kit import *
W=130
def archM(pointed=True,w=130,bar=70,gap=40):
    x0,x1,x2=0,370,740; top=0;bot=1000
    def lancet(xa,xb,r=None):
        s=xb-xa; R=s*1.15; ys=430
        # two arcs meeting at apex
        h=math.sqrt(R*R-(R-s/2)**2)
        a=np.degrees(np.arctan2(-h,-(R-s/2)))%360
        L=arc(xa+R,ys,R,180,a); Rr=arc(xb-R,ys,R,360-(a-180)-0,360) if False else np.c_[xa+xb-L[::-1,0],L[::-1,1]]
        return join((xa,bot),L,Rr,(xb,bot)), ys-h
    l,ap=lancet(x0,x1); L=st(l,w)
    r=185; ys=ap+r
    R=st(join((x1,bot),arc(x1+r,ys,r,180,360),(x2,bot)),w)
    A=st([(x0,700),(x1,700)],bar); 
    P=st(join((x1,600),(x1+r,600),arc(x1+r,600-185,185,90,0)),bar)
    cut=box(x2-w,600+bar/2,x2+w,600+bar/2+gap)
    return U([L,R,A,P]).difference(cut)
def interlock(w=92):
    # M centre, A rising left, P setting right
    M=[st([(300,1000),(300,150)],w),st([(700,1000),(700,150)],w),st([(300,150),(500,700),(700,150)],w)]
    A=[st([(60,850),(230,0),(400,850)],w)]; Ab=st([(110,600),(350,600)],w*.6)
    P=[st([(590,300),(590,1150)],w)]; Pb=st(join((590,330),(760,330),arc(760,510,180,-90,90),(590,690)),w)
    return U(M+A+[Ab]+P+[Pb])
def liga(w=120):
    s=[st([(300,1000),(300,0)],w),st([(860,1000),(860,0)],w),st([(300,0),(580,760),(860,0)],w)]
    s+=[st([(-60,1000),(300,-30)],w*.9),st([(80,640),(300,640)],70),st(join((860,45),(980,45),arc(980,300,255,-90,90),(860,555)),90)]
    return U(s).intersection(box(-300,0,1500,1000))
def circ(w=110):
    R=445
    ring=st(arc(500,500,R,125,415),w,2); stem=st([(500,20),(500,980)],w)
    a=st([(60,640),(500,640)],70); p=st(join((500,560),(940,560)),70)
    return U([ring,stem,a,p])
def splay(w=120):
    s=[st([(0,1000),(230,0),(460,1000)],w),st([(460,1000),(600,0)],w)]
    s+=[st(join((600,50),(700,50),arc(700,280,230,-90,90),(560,510)),w),st([(700,520),(850,1000)],w),st([(80,660),(380,660)],70)]
    return U(s).intersection(box(-300,0,1500,1000))
gs=[archM(),interlock(),liga(),circ(),splay()]
save('s1.png',contact([tile(g,420) for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs],5))
