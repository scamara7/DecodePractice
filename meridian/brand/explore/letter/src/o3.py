from geo import *
import os
H,S,C=1000,96,int(os.environ.get('C',62))
W=2*S+C; g_=int(C*.95); sl=.62; k=S*sl; sg=5
rise=150
def slit(P,x,y0,y1,c=C,top=1,bot=1):
    a=P.shape((x,y0+(rise if bot else 0)),*([('v',x+c/2,y0),('w',x+c,y0+rise)] if bot else [(x+c,y0)]),(x+c,y1-(rise if top else 0)),*([('v',x+c/2,y1),('w',x,y1-rise)] if top else [(x,y1)]))
    return a
def slab(P,w,tl=0,tr=1,bl=0,br=1):
    """a block; 1 = corner fractured"""
    p=[]
    p+= [(0,k),('b',S,0,-sg)] if bl else [(0,0)]
    p+= [(w-S,0),('b',w,k*1.15,-sg)] if br else [(w,0)]
    p+= [(w,H-k*1.15),('b',w-S,H,-sg)] if tr else [(w,H)]
    p+= [(S,H),('b',0,H-k,-sg)] if tl else [(0,H)]
    return P.shape(*p)
CAP=114
def M():
    P=Pen(); w=3*S+2*C; m=w/2
    g=slab(P,w,0,0,0,0).difference(slit(P,S,-9,H-175,bot=0)).difference(slit(P,2*S+C,-9,H-175,bot=0))
    return P,g.difference(P.shape((m-S*.78,H+1),('b',m,H-150,-7),('b',m+S*.78,H+1,-7))),w
def E():
    P=Pen(); w=S+116; m=H*.515; e=9; q=w-20
    up=P.shape((S,m+42),('b',q,m+68,-4),(q,m+130),(w+e,m+130),(w+e,H-170),('b',S,H-CAP+8,-8))
    lo=P.shape((S,CAP-8),('b',w+e,170,-8),(w+e,m-130),(q,m-130),(q,m-68),('b',S,m-42,-4))
    return P,box(0,0,w,H).difference(up).difference(lo).difference(box(q,m-131,w+1,m+131)),w
def R():
    P=Pen(); m=H*.47
    g=slab(P,W,0,1,0,0).difference(slit(P,S,m+45,H-CAP)).difference(slit(P,S,-9,m-45,bot=0))
    n=P.shape((W+1,m+62),('b',W-46,m,-3),('b',W+1,m-62,-3))
    return P,g.difference(n),W
def D():
    P=Pen(); return P,slab(P,W).difference(slit(P,S,CAP,H-CAP)),W
def A():
    P=Pen(); y=H*.27
    g=P.shape((0,0),(W,0),(W,H-150),('b',W/2,H+14,-9),('b',0,H-150,-9))
    return P,g.difference(slit(P,S,y+72,H-CAP-28,bot=0)).difference(slit(P,S,-9,y,bot=0,top=0)),W
def N():
    P=Pen(); c=C+26; w=2*S+c
    lo=P.shape((S,-9),(S+c,-9),(S+c,0),('b',S,H*.575,5),(S,-9))
    up=P.shape((S+c,H+9),(S,H+9),(S,H),('b',S+c,H*.425,5),(S+c,H+9))
    return P,box(0,0,w,H).difference(lo).difference(up),w
def I(o=148):
    P=Pen(); return P,P.shape((0,-o+k),('b',S,-o,-sg),(S,H+o-k),('b',0,H+o,-sg)),S
if __name__=='__main__':
    G=[M(),E(),R(),I(),D(),I(),A(),N()]
    gap=[g_+k for k in (0,-12,0,2,0,0,0)]
    x=0;it=[]
    for i,(P,g,w) in enumerate(G): it.append((P,g,x,0)); x+=w+(gap[i] if i<7 else 0)
    fn=os.environ.get('OUT','../option3.svg'); write(fn,it)
    from view import look; look(fn,'n1.png' if 'option3.svg' in fn else 'n1s.png',1500)
