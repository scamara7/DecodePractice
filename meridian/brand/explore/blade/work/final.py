"""Meridian / blade: exact geometry. y down, x=0 is the noon line. Curves stay true quadratics in the SVG."""
import math,numpy as np,sys
sys.path.insert(0,'.')
import kit
from kit import P,U,path,R,row,Point,box,Polygon,ras,geoms
from shapely.affinity import scale as sc
CUR=[]
def bow(p0,p1,k):
    if abs(k)<1e-6:return [tuple(p0),tuple(p1)]
    dx,dy=p1[0]-p0[0],p1[1]-p0[1];L=math.hypot(dx,dy)
    c=((p0[0]+p1[0])/2+dy/L*2*k,(p0[1]+p1[1])/2-dx/L*2*k)
    CUR.append((p0,c,p1));CUR.append(((-p0[0],p0[1]),(-c[0],c[1]),(-p1[0],p1[1])))
    return kit.curve(p0,c,p1,48)
def q(cv,t):
    a,b,c=map(np.array,cv);t=np.asarray(t)[...,None];return (1-t)**2*a+2*t*(1-t)*b+t*t*c
TT=np.linspace(0,1,4001)
class Param:
    def __init__(s,cv):s.cv=cv;s.p=q(cv,TT)
    def t(s,pt):
        d=np.hypot(*(s.p-np.array(pt)).T);i=d.argmin();return d[i],TT[i]
def emit(g,holes=()):
    ps=[Param(c) for c in {tuple(map(tuple,np.round(c,6))) for c in CUR}]
    out=''
    for poly in geoms(g):
        for r in [poly.exterior,*poly.interiors]:
            pts=list(r.coords)[:-1]
            # drop duplicates
            pts=[p for i,p in enumerate(pts) if math.dist(p,pts[i-1])>.03]
            n=len(pts);lab=[]
            for i in range(n):
                a,b=pts[i],pts[(i+1)%n];m=((a[0]+b[0])/2,(a[1]+b[1])/2);best=None
                for k,pr in enumerate(ps):
                    if max(pr.t(a)[0],pr.t(b)[0],pr.t(m)[0])<.09:best=k;break
                lab.append(best)
            st=next((i for i in range(n) if lab[i]!=lab[i-1] or lab[i] is None),0)
            s='M%.2f %.2f'%pts[st];i=0
            last=None;linepts=[]
            while i<n:
                k=(st+i)%n
                if lab[k] is None: s+='L%.2f %.2f'%pts[(k+1)%n];i+=1
                else:
                    j=i
                    while j<n and lab[(st+j)%n]==lab[k]: j+=1
                    e=pts[(st+j)%n];pr=ps[lab[k]];t0=pr.t(pts[k])[1];t1=pr.t(e)[1]
                    a,b,c=map(np.array,pr.cv);ct=(1-t0)*(1-t1)*a+(t0*(1-t1)+t1*(1-t0))*b+t0*t1*c
                    s+='Q%.2f %.2f %.2f %.2f'%(*ct,*e);i=j
            out+=s+'Z'
    for x,y,r in holes: out+='M%.2f %.2fA%.2f %.2f 0 1 0 %.2f %.2fA%.2f %.2f 0 1 0 %.2f %.2fZ'%(x-r,y,r,r,x+r,y,r,r,x-r,y)
    return out
def write(fn,g,holes=(),title=''):
    x0,y0,x1,y1=g.bounds;m=.06*max(x1-x0,y1-y0)
    dd=emit(g,holes)
    open(fn,'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0-m:.1f} {y0-m:.1f} {x1-x0+2*m:.1f} {y1-y0+2*m:.1f}"><title>{title}</title><path fill="#000" fill-rule="evenodd" d="{dd}"/></svg>\n')
    print(fn,dd.count('L'),'L',dd.count('Q'),'Q',[round(v) for v in g.bounds])

def heads(x,h,a,T,k):
    run=(2*h+a)*k;rem=2*h+a-run
    return (x-h,T+run+a),(x-h-a,T+run),(x+h-rem,T),(x+h,T+rem)
def minim(x,h,a,T,B,k,hol,w,join=None,js=1.25):
    """one broken-pen stem. join=(x,y): the head diamond's long edge sweeps back to this point"""
    nk,lc,ap,sh=heads(x,h,a,T,k);n2,l2,a2,s2=[(2*x-p[0],T+B-p[1]) for p in(nk,lc,ap,sh)]
    foot=[bow(sh,n2,-w),n2,l2,bow(l2,a2,-hol),a2,s2,bow(s2,nk,-w)]
    if join is None:return path(nk,lc,bow(lc,ap,-hol),ap,sh,*foot)
    j,hair=join; jx,jy,inx=j
    # under-edge: 45deg, `hair` below the joint
    ux,uy=(nk[0]-(hair-0)/2*0,0)
    c=jy+hair+jx                       # x+y=c line
    dx=(c-(nk[1]-nk[0]))/2; dy=c-dx     # meets the neck's 45deg edge
    return path((jx,jy),bow((jx,jy),ap,-hol*js),ap,sh,*foot,nk,(dx,dy),(inx,c-inx),(inx,jy+2))
def arm(xs,j,hair):   # hairline from previous stem side xs up to joint j
    jx,jy,inx=j;c=jy+jx
    return P((xs,jy+(jx-xs)),(jx,jy),(inx,jy),(inx,jy+hair-(inx-jx)),(xs,jy+hair+(jx-xs)))

def twelve(s=116,sp=198,a=46,T=-250,B=250,k=.70,hol=4.5,w=2.5,kw=74,L=345,bt=1.2,r=34):
    h=s/2;rem=(s+a)*(1-k); ky=T+(sp+h-rem)-kw; hair=2*(kw-h)+18
    g=[minim(-sp,h,a,T,B,k,hol,w), minim(sp,h,a,T,B,k,hol,w,join=((kw,ky,20),hair+0))]
    nk,lc,ap,sh=heads(0,h,a,T,k);n2,l2,a2,s2=[(-p[0],T+B-p[1]) for p in(nk,lc,ap,sh)]
    g.append(path(bow((-kw,ky),(0,T-L),bt),bow((0,T-L),(kw,ky),bt),(h,ky+kw-h),bow((h,ky+kw-h),n2,-w*.6),n2,l2,bow(l2,a2,-hol),a2,s2,bow(s2,(-h,ky+kw-h),-w*.6)))
    c=ky-kw   # arm
    xs=-sp+h-5
    g.append(P((xs,ky+(-kw-xs)),(-kw,ky),(-30,ky),(-30,ky+hair-(kw-30)),(xs,ky+hair+(-kw-xs))))
    m=U(*g); hole=(0,ky+0,r)
    return m,[hole],ky
def noon(s=118,sp=206,a=46,T=-250,B=250,k=.70,hol=5,w=2.5,kw=80,Lu=215,Ld=235,bt=2,r=34,hair=46,mode='hole'):
    h=s/2;rem=(s+a)*(1-k);ky=T+(sp+h-rem)-kw
    right=minim(sp,h,a,T,B,k,hol,w,join=((kw,ky,10),hair))
    side=bow((0,T-Lu),(kw,ky),bt)+bow((kw,ky),(0,B+Ld),bt)
    hand=path(side,[(-x,y) for x,y in side[::-1]])
    g=U(right,sc(right,-1,1,origin=(0,0)),hand)
    if mode=='dia': return g.difference(P((0,ky-74),(24,ky),(0,ky+74),(-24,ky))),[],ky
    return g,([(0,ky,r)] if mode=='hole' else []),ky
def floor(s=116,sp=190,a=42,T=-250,B=250,k=.70,hol=4.5,w=2.5,L=330,bt=4,hair=46,ty=-70,js=1.0):
    h=s/2
    nk,lc,ap,sh=heads(0,h,a,T,k)
    def jn(x):   # joint on previous stem's right side, on the diamond's own 45deg edge
        n,l,p,_=heads(x,h,a,T,k);jx=x-sp+h-4;return (jx,l[1]+l[0]-jx,jx)
    j1,j2=jn(0),jn(sp)
    g=[minim(-sp,h,a,T,B,k,hol,w),minim(sp,h,a,T,B,k,hol,w,join=(j2,hair),js=js)]
    c=j1[1]+hair+j1[0];dx=(c-(nk[1]-nk[0]))/2
    tip=(0,B+L)
    g.append(path(j1[:2],bow(j1[:2],ap,-hol*js),ap,sh,(h,ty),bow((h,ty),tip,bt),bow(tip,(-h,ty),bt),nk,(dx,c-dx),(j1[0],j1[1]+hair)))
    return U(*g),[],None
def full(t):
    g,hs,_=t
    for x,y,r in hs:g=g.difference(Point(x,y).buffer(r,64))
    return g
if __name__=='__main__':
    row([full(twelve()),full(noon()),full(floor())],'f1.png',560)
    row([full(noon(mode='dia')),full(noon(mode='')),full(noon(Lu=90,Ld=330,mode='dia'))],'f2.png',560)
    CUR.clear();g,h,_=twelve();write('t1.svg',g,h,'x')
