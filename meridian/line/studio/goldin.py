"""Gold Inside: the funnel of the plain hoodie without its hood, broad flat ribs, the zip of Exit 12 in gold"""
import sys
from sleeves import *
from heal import heal
from knits import sleeve
Q=lambda x,y:((x+460+44.96)*.452,(y+130-28)*.452)          # from the 1:1 cut-out of the neck (origin 460,130) to the card
def gridc():
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32); return xx,yy,(xx+44.96)*.452,(yy-28)*.452
MX=1680.5
EDGE=[(500,461),(520,451.5),(535,444),(546,437.5),(547,431),(555,421),(566,413),(580,406.5),(598,402.5),(614,402),(625,404),(631,395),(636.5,378),(640,360),(642.5,340),(644.5,322),(648,306),(655,294),(666,285),(682,277.5),(698,271),(710,268.5),(740,262),(780,258),(840,256.5)]
INNER=[(840,261),(780,263),(740,268),(710,276),(692,283),(678,290),(668,298),(664,306),(664,316),(667,326),(676,332),(690,337),(710,343),(740,350),(780,355),(840,358)]
both=lambda q:q+[(MX-x,y) for x,y in q[::-1]]
def fill(q,soft=.7):
    m=np.zeros((H,W),np.float32); cv2.fillPoly(m,[np.round(np.float32(q)*16).astype(np.int32)],1.,cv2.LINE_AA,4); return cv2.GaussianBlur(m,(0,0),soft)
SEAMS=[[(180,326),(190,340),(200,355),(210,372),(220,391),(230,416),(240,437),(250,456),(255,475),(259,500),(262,520),(264,550),(263.5,580),(262,605),(258,622),(248,650),(239,680),(232,700),(229,720),(226,750),(221.5,780),(221.5,800),(223.5,820),(227,850),(228,859)],[(615,326),(605,340),(597,350),(588,363),(580,382),(574,400),(565,420),(558,437),(552,450),(545,466),(540,480),(536,500),(532.5,530),(530.5,560),(531,585),(533,602),(537,621),(543,650),(554,681),(560,700),(564.5,720),(567.5,750),(571,772),(572,800),(570,822),(568,850),(566,861)]]
def funnel():
    """the plain hoodie without the hood, and without the long seams at the sides"""
    a=rd('blank/hf.png')
    for q,dx in zip(SEAMS,(-44,44)): of,_=band(curve(q,s=0),40); a=heal(a,np.clip((19-np.abs(of))/7,0,1),dx,0,16)
    k=fill([(-20,600),(-20,470),(400,470)]+EDGE+[(MX-x,y) for x,y in EDGE[::-1]]+[(1280,470),(1700,470),(1700,600)]); up=np.zeros((H,W),bool); up[:472]=True; keepout=(np.abs(np.arange(W)-840)<354)[None]
    o=a.copy(); o[...,3]=np.where(up&keepout,a[...,3]*k,a[...,3]); return o
HOLE=dict(pit=500,hy=(236,262,300,335,370,420,470,500),hx=(160,166,174,183,192,206,212,213),end=866)
def ribs(a,p=3.*CM,depth=1.,skip=None,closed=False):
    xx,yy,cx,cy=gridc(); L=light(a,7); wob=np.clip(np.log(np.maximum(L,.05)),-1.2,1.2)*3.; al=a[...,3]>128
    arm=np.interp(cy,[236,262,300,335,370,420,470,496],[640,634,626,617,608,594,588,587])
    R=np.interp(cy,[150,300,400,500,600,700,800,912],[216,214,208,203,186,190,198,201])/.452; ctr=X(400); u=np.clip((xx-ctr)/R,-.992,.992); c=np.arcsin(u)*R; nz=np.sqrt(1-u*u)
    fac=np.ones((H,W),np.float32); body=((cx<=arm)&(cx>=800-arm))|(cy>496)&(np.abs(xx-ctr)<R*1.04); body&=~((cy>496)&(np.abs(cx-400)>np.interp(cy,[496,600,700,912],[190,196,206,210])))
    def prof(c,k):
        t=((c+wob)/p+.5)%1; d=np.minimum(t,1-t)*p; e=np.where(t<.5,t,t-1)*p                      # distance to the groove, sign: right of it +
        w=p*.055; gro=np.exp(-(d/(w*.8))**2); lit=np.exp(-((e-w*2.1)/(w*1.15))**2); dark=np.exp(-((e+w*2.1)/(w*1.3))**2); return 1-k*(.80*gro)+k*(.85*lit-.34*dark)
    kb=np.clip(nz*2.2,0,1)*np.clip((.972-np.abs(u))/.03,0,1)*depth; fac=np.where(body,prof(c,kb),fac)
    B=a.copy(); 
    for i,(s,t2,m,u2) in enumerate(sleeve(a,**HOLE)): 
        q=t2*CM; arms=(m>.5)&(~body); fac=np.where(arms,prof(q,np.clip(np.sqrt(1-u2*u2)*2.2,0,1)*depth),fac)
    neck=fill(both([(840,360),(780,357),(740,352),(710,345),(690,339),(676,334),(667,328),(662,318),(660,306),(650,300),(645,322),(643,340),(640,360),(636.5,378),(631,395),(622,414),(608,440),(598,460),(591,480),(593,492),(612,504),(640,514),(680,522),(740,529),(840,532)]),1.2); flank=fill([(547,431),(566,413),(598,402),(622,406),(591,480),(593,492),(570,470)],1.5); flank=np.maximum(flank,flank[:,::-1])
    if closed: neck=np.maximum(neck,fill([(560,230),(1120,230),(1120,300),(1040,360),(1036,372),(645,372),(641,360),(560,300)],1.2))
    Rn=np.interp(yy,[300,360,400,440,480,530],[196,200,212,236,254,262]); un=np.clip((xx-MX/2)/Rn,-.992,.992); fn=prof(np.arcsin(un)*Rn+p/2,np.clip(np.sqrt(1-un*un)*2.2,0,1)*depth); fac=fac*(1-neck)+fn*neck; fac=1+(fac-1)*(1-flank)
    if skip is not None: fac=1+(fac-1)*(1-skip)
    f=lin(a[...,:3]/255.); o=a.copy(); o[...,:3]=enc(np.clip(f*fac[...,None],0,1))*255; return o
def gold(rgb,k=1.,hx='#c08f38'):
    """silver to antique gold: keeps the metal's light"""
    f=lin(rgb/255.); y=(f*LW).sum(-1,keepdims=True); g=hexlin(hx); g=g/(g*LW).sum(); return enc(np.clip(y*g*.62*k+np.clip(y-.55,0,1)*.5,0,1))*255
def front():
    a=funnel(); xx,yy,cx,cy=gridc(); inn=fill(both(INNER),1.8)
    a=ribs(a,skip=inn)
    # old gold inside the collar
    f=lin(a[...,:3]/255.); y=(f*LW).sum(-1); b=base_of(a.astype(np.uint8)); L=np.clip(y/b,.0,3); g=hexlin('#b98a36'); fall=np.clip((cy-134)/42,0,1); col=(np.clip(L,.10,2.)**.75*(.165-.115*fall))[...,None]*(g/g.max())*1.6; rng=np.random.default_rng(5).normal(0,1,(H,W)).astype(np.float32); n=cv2.GaussianBlur(rng,(0,0),sigmaX=1.1,sigmaY=3.); col=col*(1+.10*n/n.std())[...,None]; a=put(a,np.clip(col,0,1),inn)
    # the zip, taken from Exit 12: a straight piece of its chain, then the slider and the pull
    z=load('ph/seq-8.1.png'); hw=26; x0=int(round(X(387)))+1; y0=356; y1=int(Y(372)); n=y1-y0; src=z[int(Y(430)):int(Y(430))+n,x0-hw:x0+hw+1]; tx=840; d=np.abs(np.arange(-hw,hw+1)); m=np.clip((hw-3-d)/5,0,1)[None,:,None]*np.clip((n-np.arange(n))/6,0,1)[:,None,None]
    chain=np.clip(1-(d-9)/4,0,1)[None,:,None]; rgb=src[...,:3]; dst=a[y0:y1,tx-hw:tx+hw+1,:3]; a[y0:y1,tx-hw:tx+hw+1,:3]=dst*(1-m)+(rgb*(1-chain)+gold(rgb,1.15)*chain)*m
    sx,sy=int(X(487)),int(Y(134)); sw,sh=38,int(Y(207))-sy; S=z[sy:sy+sh,sx-sw:sx+sw+1]; lum=grey(S); mm=cv2.GaussianBlur((lum>78).astype(np.uint8)*255,(0,0),1.1).astype(np.float32)/255; mm=np.clip(cv2.dilate(mm,np.ones((3,3),np.uint8))*1.4,0,1); mm[:, :]*=np.clip((np.arange(sh)-0)/3,0,1)[:,None]; ty=y0-18; q=np.s_[ty:ty+sh,tx-sw:tx+sw+1]
    sh2=cv2.GaussianBlur(mm,(0,0),5); a[q][...,:3]*=(1-.6*np.roll(np.roll(sh2,5,0),4,1)*(1-mm))[...,None]; a[q][...,:3]=a[q][...,:3]*(1-mm[...,None])+gold(S[...,:3],1.1)*mm[...,None]; a[q][...,3]=np.maximum(a[q][...,3],mm*255)
    return a
if __name__=='__main__':
    cv2.imwrite(D+'blank/funnel.png',np.clip(funnel(),0,255).astype(np.uint8)); cv2.imwrite(D+'done/kn18-f.png',np.clip(front()+.5,0,255).astype(np.uint8))
