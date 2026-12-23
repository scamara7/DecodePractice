from r3 import *
def base(a=22,s=42,w=21,Rk=3.2,To=(44,-130,-60,11),leg=96,tail=76,tip=7,**k): return B(a,s,w,Rk,To,leg,tail,tip,**k)
def trap(b,hy,r): return b.difference(disc(0,hy,r))
out=[
 trap(base(a=24,s=42,w=21,To=(47,-134,-56,11),slope=24),-70,16),
 trap(base(a=24,s=42,w=21,To=(47,-134,-56,11),fh=62),-70,16),
 trap(base(a=24,s=42,w=21,To=(47,-138,-50,15),slope=24),-74,17),
 trap(base(a=22,s=46,w=23,To=(46,-138,-54,13),slope=27,leg=90),-76,16),
 trap(base(a=24,s=42,w=21,Rk=4.2,To=(45,-152,-60,12),slope=24,leg=92,tail=70),-82,17),
 trap(base(a=24,s=42,w=21,Rk=4.2,To=(45,-152,-60,12),leg=92,tail=70),-82,17),
 trap(base(a=28,s=38,w=19,Rk=3,To=(52,-134,-50,13),slope=22,leg=92,tail=70),-74,19),
 trap(base(a=24,s=44,w=18,Rk=3.4,To=(48,-138,-56,12),slope=26,leg=92,tail=84,tip=9),-74,15),
]
sheet(out,'r8.png')
