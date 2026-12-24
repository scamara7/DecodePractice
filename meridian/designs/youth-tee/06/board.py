"""the door frame: moulding, three coats of history, ruler, five people's handwriting. neutral passes at 80 px/cm -> cache/. python3 board.py"""
import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L; import atelier.ink; I=sys.modules['atelier.ink']
from scipy.spatial import cKDTree
Q=80; W=14.; UP=24.; H=UP+72.5            # sheet: UP cm carry on over the shoulder and down the back, then the front from y=0
V0=94+71.2                                 # height in cm at front y=0; hem reads 94
Yv=lambda v:UP+V0-v                         # sheet y of a height
def hands(q):
    """who wrote what. returns graphite, crayon, pen masks"""
    g,c,p=[],[],[]; rng=np.random.default_rng(3)
    def rule(v,x0,x1,to,tilt=.0,twice=True):
        y=Yv(v); to.append(I.lines([(x0,y+.03,.5),((x0+x1)/2,y+tilt*.5,.95),(x1,y+tilt,.6)])); 
        if twice: to.append(I.lines([(x1-.3,y+tilt+.05,.5),((x0+x1)/2+1,y+tilt*.5+.07,.7),(x0+1.2,y+.02,.35)]))
    def say(t,x,y,w,to,style,h=.9,seed=0,slant=None,wild=1,maxw=None):
        s=I.handwriting(t,h,style,seed=seed,slant=slant,wild=wild); x0,y0,x1,y1=I.bounds(s); k=min(1,w/(x1-x0)); to+= [np.c_[a[:,0]*k+x-x0*k,a[:,1]*k+y,a[:,2:]] for a in s]; return (x1-x0)*k
    R=13.3; T=4.35
    rule(98.5,.3,R,g,-.05); say('taller than the dog',T,Yv(98.5)-.34,9.2,g,'clerk',1.15,4)
    o=np.array([5.2,Yv(98.5)-4.9]); D=lambda P:c.append(I.lines([(o[0]+a*1.08,o[1]+b*1.08) for a,b in P]))        # a child's drawing of a borzoi
    D([(1.0,1.15),(2.3,.95),(3.9,1.1),(4.6,.5),(4.9,-.05),(5.5,-.1),(6.9,.35),(6.95,.6),(5.6,.75),(5.2,1.0),(4.9,1.75),(4.2,2.0),(2.6,1.75),(1.2,1.9),(.95,1.5),(1.0,1.12)]); D([(1.0,1.25),(.3,1.0),(-.1,.3),(.3,-.2)])
    for x,yy in((1.25,1.85),(1.75,1.8),(4.0,1.95),(4.5,1.85)): D([(x,yy),(x+.05,yy+.75),(x-.02,yy+1.35),(x+.28,yy+1.38)])
    D([(4.95,0),(4.65,.25),(4.75,.65)]); D([(5.6,.2),(5.63,.24)]); D([(4.72,.95),(5.05,1.35)]); D([(4.63,1.1),(4.95,1.5)])
    rule(109.3,.3,R,g,.06); say('first day of school',T,Yv(109.3)-.32,9.2,g,'clerk',1.15,11); say('4 Sept',10.4,Yv(109.3)+1.05,2.6,g,'clerk',.75,2)
    rule(121.4,.5,R,c,-.12,False); say('6 and 3/4',T+.1,Yv(121.4)-.45,8.9,c,'marker',2.0,6,wild=1.7)
    rule(131.6,.3,R,g,.04); say('shoes on',T+.3,Yv(131.6)-.34,7.4,g,'clerk',1.5,8); say("(doesn't count)",T,Yv(131.6)+1.5,9.1,p,'draft',1.05,5,slant=.08)
    rule(141.2,.3,R,g,-.06); say('TIPTOES. NICE TRY',T,Yv(141.2)-.38,9.1,p,'draft',1.1,9); say('11 March',9.6,Yv(141.2)+1.05,3.4,g,'clerk',.75,3)
    rule(148.9,.3,R,g,.05); say('taller than nana',T-.1,Yv(148.9)-.34,9.4,g,'marker',1.3,12,wild=1.2); say('by a hair. love, nana',T,Yv(148.9)+1.2,9.2,p,'clerk',.95,7,slant=.42,wild=.7)
    say('rim: 305 cm',T,Yv(155.2),8.6,c,'marker',1.55,2,wild=1.3); say('keep going',T+.2,Yv(152.8),8.0,c,'marker',1.5,14,wild=1.3)
    y=Yv(157.4); c.append(I.lines([(9.0,y),(8.8,y-1.5),(9.0,y-3.0)])); c.append(I.lines([(8.0,y-2.1),(9.0,y-3.1),(9.95,y-2.0)]))
    n=(int(round(H*q)),int(round(W*q))); f=lambda im:im[:n[0],:n[1],3]
    return f(I.pencil(g,W,H,q,.15,'#000000',soft=.85)),f(I.pencil(c,W,H,q,.25,'#000000',soft=1.)),f(I.pen(p,W,H,q,.10,'#000000',skip=.08))
def main(q=Q):
    n=(int(round(H*q)),int(round(W*q))); y,x=(np.mgrid[0:n[0],0:n[1]].astype(np.float32)+.5)/q
    def ns(sx,sy,seed,o=3):
        """soft noise 0..1 with its own grain length across and along"""
        r=np.random.default_rng(seed); a=np.zeros(n,np.float32); t=0
        for k in range(o):
            f=2.**k; m=r.random((int(H/sy*f)+4,int(W/sx*f)+4)).astype(np.float32); M=np.float32([[1/(q*sx/f),0,1.],[0,1/(q*sy/f),1.]]); a+=cv2.warpAffine(m,M,(n[1],n[0]),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP)*.5**k; t+=.5**k
        a/=t; return np.clip((a-.5)*1.7+.5,0,1)
    gra,cra,pen=hands(q)
    nums=[]
    for t in range(100,161,10): o=L.outline(str(t),'BarlowCondensed',700,2.55,tracking=.01); nums.append(o.at(1.22+o.width/2,Yv(t)-1.06))
    nm=L.raster(L.join(*nums),q,(0,0,W,H))[:n[0],:n[1]]
    txt=np.maximum.reduce([gra,cra,pen,nm]); prot=np.clip(blur(cv2.dilate(cv2.resize(txt,None,fx=.1,fy=.1,interpolation=cv2.INTER_AREA),np.ones((9,9)))*1.,3)*1.6,0,1); prot=cv2.resize(prot,(n[1],n[0]))
    # flakes: jittered cells, longer with the grain
    def cells(cx,cy,seed,warp):
        r=np.random.default_rng(seed); gx,gy=np.meshgrid(np.arange(-1,W/cx+1),np.arange(-1,H/cy+1)); P=np.c_[(gx.ravel()+r.random(gx.size))*cx,(gy.ravel()+r.random(gx.size))*cy]; X=(x+(ns(.5,.7,seed+1)-.5)*warp)/cx; Y=(y+(ns(.5,.7,seed+2)-.5)*warp)/cy
        d,i=cKDTree(P/[cx,cy]).query(np.c_[X.ravel(),Y.ravel()].astype(np.float32),k=2,eps=.02); return P,i[:,0].reshape(n),((d[:,1]-d[:,0])*min(cx,cy)).reshape(n).astype(np.float32),r.random(len(P))
    blob=ns(1.6,3.0,21,3); big=np.zeros(n,np.float32)        # where life hit the frame: placed by hand, broken up by noise
    for cx,cv_,rx,ry in((12.6,146,1.5,3.4),(.7,151.5,1.6,2.6),(8.4,126.2,1.9,1.5),(1.0,133.8,.9,2.0),(7.2,115.2,3.0,2.0),(13.2,117,1.2,4.0),(.8,104.5,1.5,2.6),(12.9,103.5,1.0,2.2),(4.5,95.2,2.6,1.3),(10.5,160.5,1.8,2.4)): big=np.maximum(big,np.exp(-(((x-cx)/rx)**2+((y-Yv(cv_))/ry)**2)**1.4))
    far=smoothstep(UP-1,UP-13,y); prob=.006+(np.exp(-np.abs(x-.92)/.20)*.55+np.exp(-(W-x)/.22)*.5+np.exp(-np.abs(x-11.45)/.14)*.28)*smoothstep(.40,.72,ns(2,3,33,2))+np.clip(big*1.5-.35-(blob-.5)*1.1,0,1)*.98+far*.35; prob*=(1-.97*prot)*np.where((x>1)&(x<4.2)&(big<.3),.35,1.)
    def pick(sz,seed,w,k=1.):
        P,i,e,r=cells(*sz,seed,w); a=np.clip((P*q).astype(int),0,[n[1]-1,n[0]-1]); return (r<prob[a[:,1],a[:,0]]*k)[i],e
    a1,e1=pick((.85,1.5),5,.5); a2,e2=pick((.32,.6),8,.25,.8); chip=(a1|a2).astype(np.float32); chip=(blur(chip,.035*q)>.5).astype(np.float32); d=sdf(chip)/q
    under=np.clip(d*q+.5,0,1); wood=np.clip((d-(.05+.42*ns(.9,1.6,41)**1.6))*q+.5,0,1)
    crack=np.clip((.016-e1)*q+.5,0,1)*smoothstep(.18,.5,big)*(1-prot*.7); crack=np.maximum(crack,np.clip((.013-e2)*q+.5,0,1)*smoothstep(.35,.6,big)*(1-prot))*(1-under)
    # moulding section
    prof=np.interp(x[0],[0,.02,.88,1.02,10.4,10.52,10.6,10.85,11.15,11.4,11.5,11.8,12.2,12.6,12.75,13.75,14.0],[-.9,-.8,-.05,0,0,-.10,-.02,.16,.16,0,-.08,.02,.16,.42,.46,.46,.36]).astype(np.float32); prof=cv2.GaussianBlur(prof[None],(0,0),.05*q)[0]
    z=prof[None]*1.7+(1-under)*.030+(1-wood)*.022+(ns(.09,6.,51,2)-.5)*.014*(1-under)+(ns(.05,5.,52,2)-.5)*.035*wood+(ns(2.5,4,53,2)-.5)*.10; z=blur(z.astype(np.float32),.012*q)
    gx,gy=cv2.Sobel(z,-1,1,0,ksize=3)/8*q,cv2.Sobel(z,-1,0,1,ksize=3)/8*q; nz=1/np.sqrt(1+gx*gx+gy*gy); dif=np.clip((.50*gx*1.+.42*gy*1.+.76)*nz,0,1.2)/.76       # light from upper left
    spec=np.clip((.30*gx+.30*gy+.95)*nz/1.04,0,1)**60*(1-under)*.0+np.clip(((.5*gx+.42*gy+1.6)*nz)/1.73,0,1)**90*(1-under)
    aoe=1-.35*np.clip(blur(under,.10*q)-under,0,1)*0-.30*np.clip(blur(1-under,.09*q)*under,0,1); shade=np.clip(dif*aoe,0,1.6)*np.where(x<.95,.62+.1*x,1.)
    gr=ns(.35,14,61,3)*7+x*.9+(ns(3,9,62,2)-.5)*6; wt=.5+.5*np.sin(gr*6.28); wt=wt**1.5*.7+ns(.05,2.5,63,2)*.5; wt=np.clip(wt,0,1)
    grime=np.clip(smoothstep(.45,.8,ns(1.6,3.2,71,4))*.5+np.exp(-np.abs(x-10.48)/.10)*.8+np.exp(-np.abs(x-11.48)/.09)*.7+smoothstep(UP+58,UP+72,y)*.45*ns(.8,1.2,72),0,1)
    # ruler: every centimetre true
    v=V0-(y-UP); tk=np.zeros(n,np.float32); aa=lambda s:np.clip(s*q+.5,0,1)
    for p,ln,w in((1,1.0,.075),(5,1.75,.105),(10,3.1,.15)): dv=np.abs((v/p+.5)%1-.5)*p; tk=np.maximum(tk,aa(w/2-dv)*aa(x-1.02)*aa(1.02+ln-x))
    wear=1-smoothstep(.70,.92,ns(.12,.25,81,3))*.6; keep=(1-under)*wear; tk*=keep; nm=nm*keep
    al=aa(x-.03-(ns(.5,.8,91)-.5)*.10)*aa(W-.05-x-(ns(.5,.8,92)-.5)*.14)
    P,i,e,r=cells(.8,1.25,95,.5); py=P[:,1]; pk=np.clip((py-(UP-20.))/(13.5),0,1); go=(r>pk**.8)[i]; go=blur(go.astype(np.float32),.03*q)>.5; dg=sdf(go.astype(np.float32))/q; al=al*np.clip(.5-dg*q,0,1)          # over the shoulder the paint gives out, flake by flake
    out=dict(alpha=al,under=under,wood=wood,crack=crack,shade=shade/1.6,spec=spec,tone=wt,grime=grime,tick=tk,num=nm,gra=gra*(1-under*.55),cra=cra*(1-under*.55),pen=pen*(1-under*.55))
    for qs in(q,28):
        s=(int(round(W*qs)),int(round(H*qs))); np.savez_compressed(f'{HERE}/cache/board_{qs}.npz',**{k:(np.clip(cv2.resize(a.astype(np.float32),s,interpolation=cv2.INTER_AREA) if qs!=q else a,0,1)*255+.5).astype(np.uint8) for k,a in out.items()})
main()
