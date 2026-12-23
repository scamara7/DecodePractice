from r3 import *
W0=box(-999,-999,999,0)
def valley(g,cy,r):  # circular bite
    return g.difference(disc(0,cy,r))
out=[]
b=B(26,38,19,3.2,(52,-122,-52,10),100,72,6,fh=62)
out.append(U([b,disc(0,-108,20)]))
out.append(U([b,disc(0,-130,20)]))
# circular valley with concentric disc
b=B(26,38,19,3.2,(56,-124,-116,0),100,72,6,fh=62)
r=40; cy=-116
out.append(U([valley(b,cy,r),disc(0,cy,24)]))
out.append(valley(b,-118,34))
b2=B(26,38,19,3.2,(56,-124,-116,0),96,72,6)
out.append(U([valley(b2,-120,36),disc(0,-120,21)]))
# beam: oculus + tapering ray in the mullion
def beam(cy,r,w,y1):
    k=needle(w,cy,y1,60*w); return U([disc(0,cy,r),k])
def ray(cy,r,y1):  # tangent cone from circle to a point
    return U([disc(0,cy,r),Polygon([(-r*.52,cy+r*.75),(r*.52,cy+r*.75),(0,y1)])])
b=B(20,40,30,3.4,(50,-134,-108,5),92,86,6,fh=60)
out.append(b.difference(beam(-62,17,8,128)))
b=B(20,40,30,3.4,(50,-134,-108,5),92,86,6)
out.append(b.difference(ray(-62,17,140)))
b=B(24,40,20,3.2,(46,-122,-62,9),100,72,6,fh=66)
out.append(b)
sheet(out,'r5.png')
