from kit import *
def tex(sp=182,s=104,a=44,T=-250,B=250,hair=40,k=.70,hol=3,waist=3,blade='needle',L=310,up=0,ocu=26,oc=None,s2=None,tipw=0,kerf=0,ang=1,over_=0,feetmid=False,flick=0):
    h=s/2;run=(s+a)*k; rem=s+a-run
    def head(x,h=h,T=T):  # clockwise from stem-left going up: left neck, left corner, apex, right shoulder
        run=(2*h+a)*k;rem=2*h+a-run
        ap=(x+h-rem,T);lc=(x-h-a,T+run);nk=(x-h,lc[1]+a);sh=(x+h,T+rem)
        return nk,lc,ap,sh
    def stemf(x,L_,R_):   # full minim: head pts, foot = head rotated
        nk,lc,ap,sh=head(x);rot=lambda p:(2*x-p[0],T+B-p[1])
        nk2,lc2,ap2,sh2=map(rot,(nk,lc,ap,sh))
        return path(nk,lc,bow(lc,ap,-hol),ap,sh,bow(sh,nk2,-waist),nk2,lc2,bow(lc2,ap2,-hol),ap2,sh2,bow(sh2,nk,-waist))
    g=[stemf(-sp,0,0),stemf(sp,0,0)]
    # middle
    hm=(s2 or s)/2; nk,lc,ap,sh=head(0,hm)
    tip=(0,B+L)
    if blade=='needle': body=path(nk,lc,ap,sh,(hm,-60),bow((hm,-60),(tipw,tip[1]),6),(-tipw,tip[1]),bow((-tipw,tip[1]),(-hm,-60),6),(-hm,-60))
    if blade=='straight': body=path(nk,lc,ap,sh,(hm,150),bow((hm,150),(0,tip[1]),4),bow((0,tip[1]),(-hm,150),4))
    if blade=='knife': body=path(nk,lc,ap,sh,(hm,tip[1]),bow((hm,tip[1]),(-hm,40),10),(-hm,40))
    if blade=='knifeL': body=path(nk,lc,ap,sh,(hm,40),bow((hm,40),(-hm,tip[1]),10))
    if blade=='up':
        rot=lambda p:(-p[0],T+B-p[1]);n2,l2,a2,s_2=map(rot,(nk,lc,ap,sh))
        body=path(nk,lc,(-hm,lc[1]-a),bow((-hm,lc[1]-a),(0,T-L),6),bow((0,T-L),(hm,lc[1]-a),6),n2,l2,a2,s_2)
    if blade=='two': body=path(nk,lc,(-hm,lc[1]-a),bow((-hm,lc[1]-a),(0,T-up),5),bow((0,T-up),(hm,lc[1]-a),5),(hm,-60),bow((hm,-60),tip,6),bow(tip,(-hm,-60),6))
    g.append(body)
    for x,hh,px in((0,hm,-sp+h),(sp,h,hm)):
        nk,lc,ap,sh=head(x,hh); j=px-6; e=lc[0]-j
        g.append(P((j,lc[1]+e),(lc[0]+30,lc[1]-30),(lc[0]+30+hair,lc[1]-30+hair),(lc[0]+hair/2,lc[1]+hair/2),(j,lc[1]+e+hair)))
    m=U(*g)
    if ocu:
        c=oc or (0,(ap[1]+lc[1])/2+10); m=m.difference(Point(*c).buffer(ocu,64))
    return m
if __name__=='__main__':
    row([tex(),tex(blade='knife'),tex(blade='knifeL')],'s4a.png',560)
    row([tex(blade='up',L=330,oc=(0,-150)),tex(blade='two',up=200,L=300,oc=(0,-140)),tex(blade='straight',sp=172,hair=50,a=36,ocu=0,hol=0,waist=0)],'s4b.png',560)
