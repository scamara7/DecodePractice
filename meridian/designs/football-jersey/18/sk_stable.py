"""Five stables: who wears what. Pattern pieces per panel, in cm on the jersey pattern."""
import numpy as np
from shapely.geometry import Polygon, box, Point
from shapely.ops import unary_union
from shapely import affinity as AF
CX=54.2; ARM=[(27.2,-6),(27.2,7),(27.8,10.9),(27.8,15.1),(27.3,19.5),(26.3,23.9),(24.9,28.2),(23.2,32.3),(21.2,36),(20.6,40),(20.6,60)]
ARM=[(x+.6,y) for x,y in ARM]   # the sleeve colour runs just past the armhole so the seam never shows a sliver of body
mir=lambda g:AF.scale(g,-1,1,origin=(CX,0))
SL=Polygon(ARM+[(-6,60),(-6,-6)]); SR=mir(SL); ALL=box(-6,-6,115,90); BODY=ALL.difference(SL).difference(SR)
AX=np.array([-np.sin(np.radians(46)),np.cos(np.radians(46))]); O=np.array([27.2,11.])
def hoop(a,b,right=False):
    """a band round the sleeve from a to b cm below the shoulder point"""
    n=np.array([-AX[1],AX[0]]); g=Polygon([O+AX*a-n*40,O+AX*b-n*40,O+AX*b+n*40,O+AX*a+n*40]).intersection(SL); return mir(g) if right else g
def star(x,y,r,rot=0,k=.42):
    a=np.radians(np.arange(10)*36-90+rot); q=np.where(np.arange(10)%2,r*k,r); return Polygon(np.stack([x+q*np.cos(a),y+q*np.sin(a)],1))
def onsleeve(g): return [g,mir(g)]
def hem(y): return box(-6,y,115,90)
def pieces(lat,panel):
    B=panel=='back'; P=[]; add=lambda g,k,a=0,pk=None:P.append((g,k,a,pk)); yk=18.5 if B else 21.5
    if lat=='66N':                       # halved, one full moon counterchanged
        L,R=('b','a') if B else ('a','b'); lh=BODY.intersection(box(-6,-6,CX,90)); rh=BODY.intersection(box(CX,-6,115,90)); add(lh,L,90); add(rh,R,84); D=Point(CX,46.5).buffer(25.5,160); add(D.intersection(lh),R,20); add(D.intersection(rh),L,-20)
        for g,k,o in ((SL,R,L),(SR,L,R)): add(g,k,-46 if g is SL else 46)
        for r,o in ((0,L),(1,R)): add(hoop(15,22.5,r),o,46)
    if lat=='23N':                       # spots the size of saucers
        add(BODY,'a',90)
        for j in range(-1,6):
            for i in range(-3,4):
                g=Point(CX+(i+(j%2)*.5)*20.4,13.5+j*15.6).buffer(6.3,96).intersection(BODY)
                if g.area>1: add(g,'b',(i*47+j*31)%180)
        for r,g in ((0,SL),(1,SR)):
            add(g,'b',46)
            for s in (6,16,26): add(hoop(s,s+5,r),'c',46)
    if lat=='0':                         # diamonds a man could hide behind
        W,Hh=12.6,18.5
        for i in range(-4,5):
            for j in range(-4,5):
                if (i+j)%2: continue
                x,y=CX+i*W,44+j*Hh; g=Polygon([(x,y-Hh),(x+W,y),(x,y+Hh),(x-W,y)]).intersection(BODY)
                if g.area>.5: add(g,'a' if i%2 else 'b',55 if i%2 else -55)
        for r,g in ((0,SL),(1,SR)): add(g,'c',46); add(hoop(12,18.5,r),'b',46); add(hoop(26.5,50,r),'a',46)
    if lat=='23S':                       # chevrons, point down
        add(BODY,'a',90); t=12.2; dr=20
        for j in range(-3,8):
            y=6+j*t; g=Polygon([(CX-40,y-dr*40/33),(CX,y),(CX+40,y-dr*40/33),(CX+40,y+t-dr*40/33),(CX,y+t),(CX-40,y+t-dr*40/33)]); k='abc'[j%3]
            for h in (box(-6,-60,CX,120),box(CX,-60,115,120)): add(g.intersection(h).intersection(BODY),k,-31 if h.bounds[0]<0 else 31)
        for r,g in ((0,SL),(1,SR)): add(g,'a',46); add(hoop(10,16,r),'b',46); add(hoop(16,22,r),'c',46)
    if lat=='66S':                       # black on black, one gold sash
        add(BODY,'a',90)
        for i in range(-3,4):
            if i%2: add(BODY.intersection(box(CX+i*11-5.5,-6,CX+i*11+5.5,90)),'b',0)
        s=-1 if B else 1; g=Polygon([(CX-34*s,8),(CX-21*s,-3),(CX+40*s,66),(CX+27*s,77)]).intersection(BODY); add(g,'c',48*s)
        for q in (SL,SR): add(q,'a',46)
        for q in onsleeve(star(*(O+AX*16.5+np.array([-.6,-.4])),7.6,rot=46-10)): add(q,'c',20)
        for r in (0,1): add(hoop(27.5,50,r),'c',46)
    return P
