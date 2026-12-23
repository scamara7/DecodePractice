from lib import *
def m(a=40,s=26,w=None,Rk=2,leg=150,tail=120,t=None,boss=26,hole=13,by=None,Rn=None,foot=0,tipk=3,ho=1,fill=False,spr=0,trim=None):
    w=w or s/2; t=t or s; xc=w+a; R=Rk*a
    out=U([lancet(x,a,spr,R,leg,t) for x in(-xc,xc)])
    inn=U([lancet(x,a,spr,R,leg+1) for x in(-xc,xc)])
    g=out
    if fill: g=U([g,fill])
    ap=apex(a,R,t)
    if by is None: by=-ap*0.75
    if boss: g=U([g,disc(0,by,boss)])
    g=g.difference(inn)
    g=U([g,needle(w,min(by,0),leg+tail,tipk*w)])
    if hole: g=g.difference(disc(0,by,hole))
    return g
out=[
 m(), # tracery with ring boss
 m(boss=0,hole=0), # bare
 U([m(boss=0,hole=0),disc(0,-105,20)]), # floating disc
 m(a=30,s=40,Rk=2.4,boss=36,hole=14,by=-95,tail=130),
]
# enclosing arch, solid with lights
def enc(a=30,s=34,w=13,Rk=2,leg=150,tail=130,hole=17,hy=-95,ER=1.25,ex=0):
    xc=w+a; W=2*a+w+s; 
    g=lancet(0,W,0,W*ER*1.0+ex,leg)
    g=g.difference(U([lancet(x,a,0,Rk*a,leg+1) for x in(-xc,xc)]))
    g=U([g,needle(w,0,leg+tail,3*w)])
    return g.difference(disc(0,hy,hole))
out+= [enc(), enc(a=22,s=40,w=17,Rk=3,hole=16,hy=-88,ER=1.6), enc(a=34,s=20,w=10,hole=24,hy=-96,ER=1.3)]
# Y-tracery, one compass radius
def ytr(W=100,s=22,leg=140,tail=130,hole=0):
    R=2*W; E=lancet(0,W,0,R,leg,s/2).difference(lancet(0,W,0,R,leg+1,-s/2))
    def ann(cx): return disc(cx,0,R+s/2).difference(disc(cx,0,R-s/2)).intersection(box(-999,-999,999,0)) 
    br=U([ann(2*W),ann(-2*W)]).intersection(lancet(0,W,0,R,leg))
    return U([E,br,needle(s/2,-1,leg+tail,2*s)])
out.append(ytr())
sheet(out,'r1.png')
