from kit import *
def up(sp=184,s=104,a=44,T=-250,B=250,hair=42,k=.70,hol=5,waist=3,L=330,kw=74,ky=-140,ocu=30,bl=5,kd=None,midfoot=True,sm=None,dn=0,hs=9,foot_a=None):
    h=s/2;H=T+B
    def head(x,h):
        run=(2*h+a)*k;rem=2*h+a-run
        return (x-h,T+run+a),(x-h-a,T+run),(x+h-rem,T),(x+h,T+rem)
    def minim(x):
        nk,lc,ap,sh=head(x,h);r=lambda p:(2*x-p[0],H-p[1]);n2,l2,a2,s2=map(r,(nk,lc,ap,sh))
        return path(nk,lc,bow(lc,ap,-hol),ap,sh,bow(sh,n2,-waist),n2,l2,bow(l2,a2,-hol),a2,s2,bow(s2,nk,-waist))
    g=[minim(-sp),minim(sp)]
    hm=(sm or s)/2;nk,lc,ap,sh=head(0,hm);r=lambda p:(-p[0],H-p[1]);n2,l2,a2,s2=map(r,(nk,lc,ap,sh))
    kd=kd or (kw-hm)
    top=[(-hm,ky+kd),(-kw,ky),bow((-kw,ky),(0,T-L),bl),bow((0,T-L),(kw,ky),bl),(kw,ky),(hm,ky+kd)]
    if midfoot: body=path(*top,n2,l2,bow(l2,a2,-hol),a2,s2)
    else: body=path(*top,bow((hm,ky+kd),(0,B+dn),bl),bow((0,B+dn),(-hm,ky+kd),bl))
    g.append(body)
    # connector 1: stem1 right -> kite left corner
    j=-sp+h-6; e=-kw-j
    g.append(P((j,ky+e),(-kw,ky),(-kw+hair/2+20,ky+hair/2-20+20),(-kw+hair/2,ky+hair/2),(j,ky+e+hair)))
    # connector 2: one sweeping concave edge into third diamond
    nk,lc,ap,sh=head(sp,h); j=hm-4; yj=lc[1]+(lc[0]-j)
    g.append(path((j,yj),bow((j,yj),ap,-hs),ap,(ap[0],ap[1]+90),(lc[0]+hair/2,lc[1]+hair/2),(j,yj+hair)))
    return U(*g).difference(Point(0,ky).buffer(ocu,64)) if ocu else U(*g)
if __name__=='__main__':
    row([up(),up(kw=66,L=420,ky=-150,ocu=28),up(kw=86,L=310,ky=-130,ocu=36,sp=196)],'s5a.png',560)
    row([up(hol=0,waist=0,hs=0,bl=0),up(midfoot=False,dn=60),up(midfoot=False,dn=330,L=300,ky=-120)],'s5b.png',560)
