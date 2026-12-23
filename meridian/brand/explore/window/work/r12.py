from mark import *
def fit(gap,**k):
    """solve vx so the slot above the oculus has the asked width"""
    lo,hi=-30,20
    for _ in range(60):
        m=(lo+hi)/2; g=trap(vx=m,**k).gap
        lo,hi=(m,hi) if g<gap else (lo,m)
    return trap(vx=(lo+hi)/2,**k)
A=dict(a=26,s=48,w=23,hr=18)
hs=[fit(12,**A,Rk=3.8,px=51,py=-140,vy=-30,hy=-80,leg=86,tip=162,th=80),
    fit(12,**A,Rk=4.4,px=50,py=-152,vy=-20,hy=-85,leg=84,tip=160,th=84),
    fit(12,**A,Rk=4.4,px=50,py=-152,vy=-20,hy=-85,leg=84,tip=160,th=84,slope=22),
    fit(12,a=26,s=46,w=22,hr=19,Rk=5.4,px=49,py=-164,vy=-10,hy=-90,leg=76,tip=152,th=84),
    fit(12,a=28,s=48,w=23,hr=19,Rk=4,px=51,py=-150,vy=-10,hy=-84,leg=84,tip=158,th=84)]
def ring(a=36,s=27,w=13.5,Rk=2.8,ro=30,ri=16,by=-106,py=-124,px=52,leg=88,tip=160,th=84,slope=0,vy=-40,vx=-4,ped=0):
    X=w+2*a+s; cv,rv=valley_arc(px,py,vx,vy); co,r_=outer(X,px,py)
    cu=[p for p in circ_int(cv,rv,(0,by),ro) if p[0]>0]; cu=max(cu,key=lambda p:-p[1])
    H=Half((0,by-ro)); H.A(*cu,(0,by),1); H.A(px,py,cv,1); H.A(X,0,co,1); H.L(X,leg).L(X-s,leg-slope).L(X-s,0); lights(H,w,a,Rk)
    H.L(w,tip-th); r=tipc(w,th); H.A(0,tip,(w-r,tip-th),1); H.hole=(0,by,ri); return H
hs+=[ring(),ring(a=34,s=34,w=17,ro=33,ri=17,by=-110,py=-132,px=52),ring(a=34,s=34,w=17,ro=30,ri=15,by=-104,py=-138,px=52,vy=-50,slope=16)]
gs=[]
for h in hs:
    g=poly_of(h)
    if hasattr(h,'hole'): g=g.difference(disc(*h.hole))
    gs.append(g)
if __name__=='__main__': sheet(gs,'r12.png')
