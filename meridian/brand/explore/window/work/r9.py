from r3 import *
def base(a=28,s=46,w=23,Rk=3.2,To=(54,-128,-50,13),leg=86,tail=66,tip=6,**k): return B(a,s,w,Rk,To,leg,tail,tip,**k)
def trap(b,hy,r): return b.difference(disc(0,hy,r))
out=[
 trap(base(slope=26),-74,18),
 trap(base(slope=26,sdir=-1),-74,18),
 trap(base(),-74,18),
 trap(base(fh=60),-74,18),
 trap(base(a=30,s=42,w=21,slope=20,To=(54,-132,-50,13),leg=90),-76,19),
 trap(base(a=26,s=52,w=26,To=(54,-130,-52,12),slope=28,Rk=3.4),-76,18),
 trap(base(a=30,s=46,w=20,To=(54,-134,-50,14),slope=24,Rk=3.6,tail=76,tip=8),-78,18),
 trap(base(a=30,s=44,w=22,To=(54,-128,-50,13),leg=80,tail=54,tip=5),-74,18),
]
sheet(out,'r9.png')
