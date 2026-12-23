from kit import *
def tex(blade,sp=182,s=100,a=46,hair=30,xh=250,spur=0,ocu=None,tilt=1):
    h=s/2; T=-xh; B=xh; g=[]
    # stem with diamond foot (right kick) 45deg
    def foot(x): # polygon tail: from stem left down to break
        return [(x+h,B-3*a+0),(x+h+a,B-2*a),(x+h+a-(s+a)*.62-20+20,B-2*a+(s+a)*.62)]
    def stem(x,head):
        # foot diamond: right corner (x+h+a, yr), bottom corner, left corner = stem left edge
        yr=B-s*.62-a*.5
        k=(s+a)
        # pen square on point: right corner -> bottom via 45deg, then up-left 45deg to stem left edge
        run=(s+a+0)*.70
        bx,by=x+h+a-run,yr+run
        lx=x-h; ly=by-(bx-lx)
        f=[(x+h,yr-a),(x+h+a,yr),(bx,by),(lx,ly)]
        return f
    def head1(x):
        q=[(-px+2*x,-py) for px,py in stem(x,0)]
        return q
    g.append(Polygon(stem(-sp,0)+head1(-sp)))
    for i,x in((1,0),(2,sp)):
        q=head1(x) # (x-h,..),(x-h-a,..),(top),(x+h,..)
        j=x-sp+h-2
        Lx,Ly=q[1]; dx=Lx-j
        con=[(j,Ly+dx),(q[2][0]+spur,q[2][1]-spur),q[2] if not spur else (q[2][0]+spur,q[2][1]+spur),(q[2][0],q[2][1]+120),(Lx+hair/2,Ly+hair/2),(j,Ly+dx+hair)]
        g.append(Polygon(con).buffer(0))
        if i==2: g.append(Polygon(stem(x,0)+q))
        else:
            g.append(Polygon([(x+h,0),(x-h,0)]+q)); g.append(blade(h,q))
    m=U(*g)
    if ocu: m=m.difference(ocu)
    return m
strt=lambda h,q:P((-h,-10),(h,-10),(h,230),(0,560),(-h,230))
need=lambda h,q:path((-h,-120),(h,-120),bow((h,-120),(0,600),-8),bow((0,600),(-h,-120),-8))
loz=lambda h,q:path((-h,-10),(h,-10),(h*.62,-10),(h*.62,120),(h*1.25,270),(0,640),(-h*1.25,270),(-h*.62,120),(-h*.62,-10))
two=lambda h,q:U(need(h,q),path((-h,-130),bow((-h,-130),(0,-520),-6),bow((0,-520),(h,-130),-6)))
row([tex(strt),tex(need),tex(need,spur=34)],'s2a.png',560)
row([tex(two),tex(loz,ocu=Point(0,250).buffer(26)),tex(need,s=112,sp=186,a=36,hair=36,ocu=Point(0,-150).buffer(27))],'s2b.png',560)
