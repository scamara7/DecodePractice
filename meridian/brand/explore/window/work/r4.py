from r3 import *
out=[
 B(24,40,20,3.2,(46,-128,-96,6),100,72,6,fh=66,hole=14,hy=-58),
 B(24,42,22,3.4,(47,-132,-104,5),92,76,6,fh=60,hole=16,hy=-62),
 B(22,42,23,3.6,(45,-136,-96,8),92,84,8,slope=26,hole=14,hy=-60),
]
# tracery with ring
def T(a,s,w,Rk,leg,tail,rb,rh,fh,by=None):
    xc=w+a; R=Rk*a
    outA=U([lancet(x,a,0,R,leg,s) for x in(-xc,xc)])
    # inner halves of the extrados use the mullion half width offset so weight thins toward the centre
    pk=apex(a,R,s)
    by=by if by is not None else -pk+rb
    g=U([outA,disc(0,by,rb)]).difference(U([lancet(x,a,0,R,999) for x in(-xc,xc)]))
    g=U([g,needle(w,-5,leg+tail,8*w)]).difference(disc(0,by,rh))
    return fang(g,xc+a+s,s,leg,fh)
out+=[T(38,24,12,2.4,96,80,24,12,44), T(34,30,15,2.6,86,80,30,15,50)]
# flip
def F(a,s,w,lw,To,leg,tail,hr,hy,Rk=3.2,tip=8,fh=0):
    base=B(a,s,w,Rk,To,leg,0.1,4).intersection(box(-999,-999,999,leg))
    X=2*w+2*a+s-w
    if fh: base=fang(base,X,s,leg,fh)
    g=base.difference(U([disc(0,hy,hr),box(-lw,hy,lw,leg+1)]))
    return U([g,needle(lw,leg,leg+tail,tip*lw)])
out+=[F(22,38,34,10,(56,-132,-112,4),84,84,19,-66),
      F(20,38,38,12,(58,-128,-128,0),84,84,22,-66,3.4),
      ]
out.append(F(20,40,36,11,(56,-136,-108,5),92,90,20,-64,3.4,fh=60))
sheet(out,'r4.png')
