from arc import *
v=[dict(ov=190,w=100),dict(ov=200,w=108,sp=600,hy=430),dict(ov=190,w=108,sp=580,RR=1.15,hy=520),dict(ov=196,w=116,sp=600,RR=1.05,hy=470,fl=18,fh=240,over=44)]
gs=[build(bars=0,**k) for k in v]
def neg(notch=470,Wd=1080,H=1000,mode=0):
    c=520; body=poly([(0,0),(c-205,0),(c,notch),(c+205,0),(Wd,0),(Wd,H),(0,H)])
    def lan(xa,xb,ap):  # ray : curved sided lancet open at base
        m=(xa+xb)/2; L=bez((xa,H+1),(xa,H*.62),(m-60,ap+190),(m,ap)); return poly(L,np.c_[2*m-L[::-1,0],L[::-1,1]])
    A=lan(170,390,200)
    ps=box(650,300,735,H+1); r=150
    bowl=poly([(650,300),(760,300)],arc(760,300+r,r,-90,90),[(650,300+2*r)])
    P=U([ps,bowl])
    if mode==1: # open counter in P & bar in A
        P=P.difference(st(join((735,300+r),(765,300+r)),60,1)) 
    return body.difference(U([A,P]))
gs+=[neg(),neg(mode=1)]
save('s4.png',contact([tile(g,440) for g in gs]+[tile(g,440,'#ffffff','#111111') for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs],6))
