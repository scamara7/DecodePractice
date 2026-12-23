from kit import *
B=lambda s,g: s.buffer(g,join_style=2,mitre_limit=4,cap_style=2)
def feet(x,w,H,fl,fh,cut=0):
    L=bez((x-w/2,H-fh),(x-w/2,H-fh*.42),(x-w/2-fl,H),n=40)
    return poly(L,[(x+w/2+fl,H)],np.c_[2*x-L[::-1,0],L[::-1,1]])
def lanc(xa,xb,spring,apex,bul=.60,k=.16):
    """pointed arch contour as two cubic haunches: vertical at the spring, leaning into the apex"""
    m=(xa+xb)/2; s=xb-xa; h=spring-apex
    L=bez((xa,spring),(xa,spring-h*bul),(m-s*k,apex+h*k*.95),(m,apex),n=160)
    return np.vstack([L,np.c_[2*m-L[::-1,0],L[::-1,1]]])
def ver(sp=640,ov=250,w=150,g=34,H=1120,crown=80,acr=118,sA=560,over=54,fl=20,fh=230,bul=.60,k=.16,sup=1.0,parts=False):
    a0,a1=0,sp; p0=sp-ov; p1=p0+sp; r=(sp+w)/2
    o=lanc(a0-w/2,a1+w/2,sA,0,bul,k); i=lanc(a0+w/2,a1-w/2,sA,acr,bul,k)
    A=U([poly([(a0-w/2,H)],o,[(a1+w/2,H),(a1-w/2,H)],i[::-1],[(a0+w/2,H)]),feet(a0,w,H,fl,fh),feet(a1,w,H,fl,fh)])
    cy=over+r*sup; c=p0+sp/2
    oo=arc(c,cy,r,180,360,ry=r*sup); ii=arc(c,cy,r-w,180,360,ry=cy-over-crown)
    P=U([poly([(p0-w/2,H)],oo,[(p1+w/2,H),(p1-w/2,H)],ii[::-1],[(p0+w/2,H)]),feet(p0,w,H,fl,fh),feet(p1,w,H,fl,fh)])
    X=box(p0-w,-999,a1+w,cy+200)
    A2=A.difference(B(P,g).intersection(X)); 
    return (A2,P) if parts else U([A2,P])
if __name__=='__main__':
    v=[dict(),dict(w=170,ov=270,crown=70,acr=120,sp=660),dict(w=150,crown=60,acr=105,fl=34,fh=150),dict(k=.2,bul=.5,w=160,ov=262,crown=88,acr=150,sA=600,over=76),dict(w=140,ov=226,crown=84,acr=128,sp=620,sA=620,bul=.56,k=.19,over=70,fl=14),dict(w=160,ov=250,crown=74,acr=130,sp=600,H=1160,sA=600,over=64,fl=0)]
    gs=[ver(**k) for k in v]
    save('ver.png',contact([tile(g,620) for g in gs]+[on(resize(tile(g,k),k,k),'#fff') for k in (48,24) for g in gs[:3]],3))
