from r3 import *
out=[]
def base(a=22,s=42,w=21,Rk=3.2,To=(44,-130,-60,11),leg=96,tail=76,tip=7,**k): return B(a,s,w,Rk,To,leg,tail,tip,**k)
# wide valley, sun nested deep
b=base(a=26,s=38,w=19,To=(56,-124,-44,12),slope=22,tail=70)
out.append(U([b,disc(0,-106,22)]))
b=base(a=28,s=36,w=18,To=(60,-124,-40,13),slope=22,tail=70)
# clearance ring cut then disc
out.append(U([b.difference(disc(0,-104,34)),disc(0,-104,25)]))
# pomme hand
def pomme(b,w,cy,ro,ri,y0,y1,Rt=8,w2=None):
    w2=w2 or w
    g=U([b.intersection(box(-999,-999,999,96)),box(-w2,0,w2,cy),disc(0,cy,ro),needle(w2,cy,y1,Rt*w2)])
    return g.difference(disc(0,cy,ri)) if ri else g
b=base(slope=24,To=(44,-130,-60,11))
out.append(pomme(b,21,122,33,16,0,210,8,13))
b=base(a=26,s=34,w=13,To=(40,-128,-46,12),slope=20)
out.append(pomme(b,13,124,30,15,0,204,8,12))
out.append(pomme(b,13,124,27,0,0,200,8,12))
# hole high with boss as part of a third small central arch? sun as notch: valley opens into round oculus (keyhole from above)
b=base(slope=24,To=(46,-132,-60,11))
out.append(b.difference(disc(0,-66,15)))
b=base(a=24,s=40,w=20,To=(46,-134,-76,9),slope=24)
out.append(b.difference(U([disc(0,-70,15),box(-3.5,-110,3.5,-70)])))
# ring in valley, slanted feet, heavier
b=base(a=28,s=34,w=17,To=(56,-122,-60,8),slope=20,tail=70)
out.append(U([b,disc(0,-104,33)]).difference(disc(0,-104,17)))
sheet(out,'r7.png')
