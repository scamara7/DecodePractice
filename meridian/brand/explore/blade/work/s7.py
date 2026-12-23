from up2 import *
def right(g,x=0): return g.intersection(box(x,-2000,3000,2000))
def mirror(**k): return S(right(up(**k)).buffer(.01))
def half(s=108,a=46,sp=186,kw=70,L=250,hol=5,bt=4,ocu=32,T=-215,B=215):
    # half-turn: right side joined at top, left side joined at bottom; hand centred on 0
    g=up(s=s,a=a,sp=sp,kw=kw,T=T,B=B,ocu=0,hol=hol)
    ky=T+ (sp+s/2-(s+a)*.3) -kw
    r=right(g,kw-1)
    f=bow((0,T-L),(kw,ky),bt)+bow((kw,-ky),(0,-T+L),bt)
    hand=path(f,[(-x,y) for x,y in f[::-1]])
    return U(r,R(r),hand).difference(Point(0,0).buffer(ocu,64))
def beam(sp=214,s=112,a=46,cw=84,B=250,bb=470,oy=-128,r=36,v=20,hol=4):
    g=right(up(sp=sp,s=s,a=a,kw=cw,ocu=0,hol=hol),cw-1)
    ky=-250+(sp+s/2-(s+a)*.3)-cw
    f=[(0,ky-cw-20),(cw,ky)]+[(cw,120)]+bow((cw,120),(0,bb),5)
    b=path(f,[(-x,y) for x,y in f[::-1]])
    vv=[(0,oy),(v,oy)]+bow((v,oy),(0,bb-110),3);vv=S(path(vv))
    return S(U(g,b)).difference(U(vv,Point(0,oy).buffer(r,64)))
if __name__=='__main__':
    row([mirror(),mirror(L=60,dn=330,bt=2),mirror(L=130,dn=300,kw=80,ocu=36,s=112,sp=198)],'s7a.png',560)
    row([half(),half(L=160,kw=78,ocu=36),beam()],'s7b.png',560)
