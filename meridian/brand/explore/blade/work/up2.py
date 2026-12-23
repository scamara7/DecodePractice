from kit import *
def up(sp=184,s=104,a=44,T=-250,B=250,hair=42,k=.70,hol=4,waist=2.5,L=330,kw=74,ocu=30,bt=4,bb=4,midfoot=False,sm=None,dn=60,low=None,sym=False,parts=False):
    """low: y of the lower kite shoulder corner; hand = kite pivoted at (0,ky)"""
    h=s/2;H=T+B
    def head(x,h):
        run=(2*h+a)*k;rem=2*h+a-run
        return (x-h,T+run+a),(x-h-a,T+run),(x+h-rem,T),(x+h,T+rem)
    nk,lc,ap,sh=head(sp,h); ky=T+ap[0]-kw       # diamond edge runs exactly into the hand's shoulder
    rr=lambda p,x:(2*x-p[0],H-p[1])
    def minim(x):
        nk,lc,ap,sh=head(x,h);n2,l2,a2,s2=[rr(p,x) for p in(nk,lc,ap,sh)]
        return path(nk,lc,bow(lc,ap,-hol),ap,sh,bow(sh,n2,-waist),n2,l2,bow(l2,a2,-hol),a2,s2,bow(s2,nk,-waist))
    g=[minim(-sp)]
    n2,l2,a2,s2=[rr(p,sp) for p in(nk,lc,ap,sh)]
    D=(kw,ky)
    # third minim with sweeping connector into hand shoulder
    q=(lc[0]+hair/2,lc[1]+hair/2)
    third=path((0,ky),D,bow(D,ap,-hol*1.3),ap,sh,bow(sh,n2,-waist),n2,l2,bow(l2,a2,-hol),a2,s2,bow(s2,nk,-waist),nk,q,(kw-hair*.0,ky+hair),(0,ky+hair+kw)) if 0 else path(D,bow(D,ap,-hol*1.3),ap,sh,bow(sh,n2,-waist),n2,l2,bow(l2,a2,-hol),a2,s2,bow(s2,nk,-waist),nk,q,(kw-40,ky+hair+40),(kw-40,ky+40))
    g.append(third)
    j=-sp+h-6;e=-kw-j
    g.append(P((j,ky+e),(-kw,ky),(-kw+hair/2+16,ky+hair/2+0),(-kw+hair/2,ky+hair/2),(j,ky+e+hair)))
    hm=(sm or s)/2
    topR=bow((0,T-L),(kw,ky),bt); topL=[(-x,y) for x,y in topR[::-1]]
    if midfoot:
        nk,lc,ap,sh=head(0,hm);n2,l2,a2,s2=[rr(p,0) for p in(nk,lc,ap,sh)]; kd=low or kw-hm
        body=path(topL,topR,(hm,ky+kd),n2,l2,bow(l2,a2,-hol),a2,s2,(-hm,ky+kd))
    else:
        tipb=(0,B+dn)
        if low is None: r=bow((kw,ky),tipb,bb)
        else: r=[(kw,ky),(hm,ky+low)]+bow((hm,ky+low),tipb,bb)
        body=path(topL,topR,r,[(-x,y) for x,y in r[::-1]])
    g.append(body)
    o=Point(0,ky).buffer(ocu,64) if ocu else None
    r=U(*g); return r.difference(o) if o else r
if __name__=='__main__':
    row([up(),up(bt=-5,bb=-5),up(low=26,bb=4)],'s6a.png',560)
    row([up(midfoot=True),up(midfoot=True,bt=-6,kw=80,L=360),up(dn=230,L=230,low=26)],'s6b.png',560)
