from kit import *
def neg(stem=150,aw=290,pier=112,pw=84,pr=132,rgt=128,notch=440,nh=170,H=1000,atop=190,ptop=285,inner=0,ctr=0,sq=0,fl=0):
    xa,xb=stem,stem+aw; m=(xa+xb)/2; xp=xb+pier; Wd=xp+pw+28+pr+rgt; c=(xb+xp)/2+fl
    body=poly([(0,0),(c-nh,0),(c,notch),(c+nh,0),(Wd,0),(Wd,H),(0,H)])
    def lan(xa,xb,ap,H,bul=.62,k=.2):
        L=bez((xa,H+1),(xa,ap+(H-ap)*(1-bul)),(m-(xb-xa)*k,ap+(H-ap)*.22),(m,ap)); return poly(L,np.c_[2*m-L[::-1,0],L[::-1,1]])
    A=lan(xa,xb,atop,H)
    if inner: 
        A=A.difference(lan(xa+inner,xb-inner,atop+ (H-atop)*.56 if inner else 0,H))
    P=U([box(xp,ptop,xp+pw,H+1),poly([(xp,ptop),(xp+pw+28,ptop)],arc(xp+pw+28,ptop+pr*1.12,pr,-90,90,ry=pr*1.12),[(xp,ptop+2.24*pr)])])
    if ctr: 
        q=ptop+pr*1.12; P=P.difference(poly([(xp+pw,q-ctr*1.1),(xp+pw+24,q-ctr*1.1)],arc(xp+pw+24,q,ctr,-90,90,ry=ctr*1.1),[(xp+pw,q+ctr*1.1)]))
    return body.difference(U([A,P]))
if __name__=='__main__':
    gs=[neg(),neg(inner=82),neg(inner=80,ctr=52,pr=150,rgt=110),neg(stem=130,aw=330,pier=96,pw=92,pr=150,rgt=110,inner=92,notch=480,nh=190),neg(atop=130,ptop=230,notch=360,nh=150,inner=84)]
    save('neg.png',contact([tile(g,500) for g in gs]+[tile(g,500,'#ffffff','#111111') for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs],5))
