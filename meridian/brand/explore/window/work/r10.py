from mark import *
hs=[trap(),trap(slope=18),trap(slope=26,s=48,w=23),trap(px=52,py=-132,vy=-40,hy=-76,hr=19,tip=156,th=76,slope=0),
    trap(a=26,s=50,w=24,slope=0,hr=18,Rk=3.6,py=-134,hy=-78,vy=-50),trap(a=26,s=50,w=24,slope=22,hr=18,Rk=3.6,py=-134,hy=-78,vy=-50,tip=156,th=76),
    blade(),blade(a=26,s=44,w=21,px=50,leg=92,tip=164)]
for h in hs:
    if hasattr(h,'gap'): print('gap',round(h.gap,1))
sheet([poly_of(h) for h in hs],'r10.png')
