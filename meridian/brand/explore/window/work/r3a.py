from r3 import *
out=[
 B(24,40,20,3.2,(46,-122,-62,9),100,72,6,fh=66),
 B(24,40,20,3.2,(46,-122,-66,9),100,64,6,fh=66,side='in'),
 B(24,40,20,3.2,(44,-126,-64,9),92,72,6,slope=26),
 B(24,40,20,3.2,(44,-126,-64,9),96,72,6,slope=26,sdir=-1),
 B(24,40,20,3.2,(46,-122,-74,8),100,72,6,fh=66,hole=12,hy=-46),
 B(20,48,24,3.6,(46,-126,-84,7),84,84,5,fh=0,hole=14,hy=-48),
]
# asymmetric blackletter-ish: left spur, right leg fang
a,s,w=24,40,20
g=B(a,s,w,3.2,(46,-122,-62,9),100,72,6)
out.append(U([g,Polygon([(-108,0),(-108,-86),(-134,-60),(-108,-30)])]))
# counterchange: solid slab, white line from oculus down to sill, black needle below
a,s,w=22,30,30
g=B(a,s,w,3.2,(52,-116,-104,4),96,0.1,4)
base=g.intersection(box(-999,-999,999,96)); lw=7
g=base.difference(U([disc(0,-62,16),box(-lw,-62,lw,97)]))
g=U([g,needle(lw,96+0,170,8*lw)])
out.append(g)
sheet(out,'r3.png')
