from up2 import *
from s7 import mirror,beam,right
from tex import tex
def best(**k):
    p=dict(sp=190,s=106,a=44,kw=77,hair=48,L=372,midfoot=True,ocu=31,bt=3,hol=4.5,waist=2.5,B=250);p.update(k);return up(**p)
def down(beamv=False,sp=182,s=112,a=40,L=330,hol=4,waist=2.5,hair=46,sm=None,**k):
    g=tex(sp=sp,s=s,a=a,L=L,hol=hol,waist=waist,hair=hair,blade='needle',ocu=0,s2=sm)
    if beamv:
        v=S(path([(0,-168),(15,-168)]+bow((15,-168),(0,L+60),3)));g=g.difference(U(v,Point(0,-168).buffer(31,64)))
    return g
if __name__=='__main__':
    row([best(),best(bt=-5,kw=82,hair=58)],'s8a.png',840)
    row([down(),down(True,sp=192,sm=140),mirror(L=250,dn=250,kw=80,s=114,sp=204,ocu=34,bt=3,bb=3)],'s8b.png',560)
