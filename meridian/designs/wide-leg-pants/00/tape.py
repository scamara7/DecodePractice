"""twelve strips of cloth tape, one leg.  layers(P): neutral light, tape A / tape B, ink, torn threads, the peeled flap, shadow. coloured in art.py"""
import sys, os, math, pickle; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import atelier.ink; K=sys.modules['atelier.ink']
W,H=75.0,109.0; TH=5.1
# text, length, x centre, y centre, tilt, tape, cap height, seed
FRONT=[("LATE AGAIN",17.4,54.1,20.6,-2.0,'A',2.5,4),("NO HANDS",17.2,54.6,27.6,2.4,'A',2.9,11),("SUN'S OUT (SKIT)",20.8,55.6,34.5,-1.2,'B',2.1,7),("MOM CALLED",20.4,55.4,41.5,1.6,'A',2.7,21),("12 MISSED",18.0,53.9,48.4,-3.0,'A',2.9,5),("BAD KNEE",17.2,55.6,55.6,3.2,'A',2.95,9),
 ("ONE WATCH",19.8,53.7,62.8,-1.5,'A',2.6,3),("SLOW CAR",17.6,54.4,73.0,2.2,'A',2.9,13),("HOTEL SOAP",22.6,55.8,80.0,-1.0,'A',2.35,17),("DAYLIGHT SAVING",20.6,53.7,87.4,1.4,'A',1.95,2),("LAST TRAIN",18.4,54.8,94.3,-2.6,'A',2.6,8),("ENCORE?",15.6,53.8,101.4,2.2,'B',3.0,6)]
BACK=[("IF FOUND RETURN",20.4,20.6,79.0,-1.8,'A',2.0,12),("TO STAGE LEFT",18.0,21.2,84.9,1.6,'A',2.15,14)]
def strip(P,L,h,seed,wr=.5):
    """neutral tape: light, cover, torn threads. canvas has a 10 cm margin so a flap can hang out"""
    t=K.tape(L,h,P,'gaffer','#808080',wrinkle=wr,shadow=0,margin=1.0,seed=seed); m=int(round(9*P)); t=np.pad(t,((m,m),(m,m),(0,0)))
    c=t[...,:3]; a=t[...,3]; bare=np.clip((c[...,0]-c[...,2]-.012)/.085,0,1)*(a>0); l=c.mean(-1)/.502; l=np.where(a>0,l,1)*(1-bare)+bare; return l.astype(np.float32),a.copy(),bare.astype(np.float32)
def write(P,txt,L,h,cap,seed,shape,style=None,at=None,width=None,dry=.3):
    hw=K.handwriting(txt,cap,'marker',seed=seed,wild=1.15,tracking=.02*cap); x0,y0,x1,y1=K.bounds(hw); room=(at[2] if at else L-2.3); s=min(1,room/(x1-x0)); cx,cy=(at[0],at[1]) if at else (L/2,h/2+.05)
    st=[np.c_[(q[:,0]-(x0+x1)/2)*s+cx+10,(q[:,1]-(y0+y1)/2)*(s if s>.86 else .86*0+s)+cy+10,*( [q[:,2]] if q.shape[1]>2 else [])] for q in hw]
    return ink_of(P,st,shape,width or .175*cap*s,seed,dry)
def ink_of(P,st,shape,width,seed,dry=.3):
    m=K.marker(st,shape[1]/P,shape[0]/P,P,width,'#000000',dry=dry,opacity=.97,seed=seed)[...,3]; return cv2.resize(m,(shape[1],shape[0])) if m.shape!=shape else m
def weave(k,l,P):
    d=l-cv2.GaussianBlur(l,(0,0),max(.6,.10*P)); return np.clip(k*(1-np.clip(-d*2.2,0,.35)-np.clip(d*1.1,0,.22)),0,1)
class Sheet:
    def __init__(s,P): s.P=P; s.w,s.h=int(round(W*P)),int(round(H*P)); z=lambda v=0.: np.full((s.h,s.w),v,np.float32); s.A,s.B,s.K,s.N,s.F,s.S,s.L=z(),z(),z(),z(),z(),z(),z(1.)
    def put(s,l,a,bare,k,kind,cx,cy,rot,L,h,flap=None,lift=.045):
        P=s.P; M=cv2.getRotationMatrix2D(((10+L/2)*P,(10+h/2)*P),-rot,1); M[:,2]+=[cx*P-(10+L/2)*P,cy*P-(10+h/2)*P]; x0,y0=max(0,int((cx-L/2-10)*P)),max(0,int((cy-h/2-9)*P)); x1,y1=min(s.w,int((cx+L/2+10)*P)),min(s.h,int((cy+h/2+10)*P)); M[:,2]-=[x0,y0]
        w=lambda i,b=0.: cv2.warpAffine(i.astype(np.float32),M,(x1-x0,y1-y0),flags=cv2.INTER_LINEAR,borderValue=b); q=(slice(y0,y1),slice(x0,x1)); a2=w(a)
        def dark(al,dx,dy,r,o):
            sh=cv2.warpAffine(al,np.float32([[1,0,dx*P],[0,1,dy*P]]),(al.shape[1],al.shape[0])); sh=cv2.GaussianBlur(sh,(0,0),max(.4,r*P))*o; tp=np.clip(s.A[q]+s.B[q]+s.F[q],0,1); s.L[q]*=1-sh*tp*.9; s.S[q]=1-(1-s.S[q])*(1-sh)
        dark(a2,lift,lift*1.35,.05,.42); dark(a2,lift*2,lift*3,.22,.22)
        for n in 'ABKNF': getattr(s,n)[q]*=1-a2
        s.S[q]*=1-a2; getattr(s,kind)[q]+=a2; s.L[q]=s.L[q]*(1-a2)+w(l,1.)*a2; s.K[q]+=w(k)*a2; s.N[q]+=w(bare)*a2
        if flap is not None:
            fa,fl=w(flap[0]),w(flap[1],1.); dark(fa,.32,.50,.34,.55); dark(fa,.08,.12,.08,.30)
            for n in 'ABKN': getattr(s,n)[q]*=1-fa
            s.S[q]*=1-fa; s.F[q]=s.F[q]*(1-fa)+fa; s.L[q]=s.L[q]*(1-fa)+fl*fa
def peel(P,l,a,bare,k,L,h,x0):
    """the far end lets go and hangs straight down: reflect it over a 45 degree fold"""
    yy,xx=np.mgrid[:a.shape[0],:a.shape[1]].astype(np.float32)/P; X,Y=xx-10-x0,yy-10; d=(X-Y)/math.sqrt(2)                                                           # d>0 = beyond the fold
    X2,Y2=Y,X; mx,my=(X2+10+x0)*P,(Y2+10)*P; r=lambda i: cv2.remap(i,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_LINEAR,borderValue=0); keep=np.clip(.5-d*P,0,1); fa=r(a)*np.clip(d*-1*P+.5,0,1); u=np.clip(-d,0,99)
    fl=r(l); fl=1+(fl-1)*.7; fl=fl*(.62+.50*np.exp(-((u-.42)/.30)**2)+.36*(1-np.exp(-u/.9)))*(1-.05*np.sin(u*1.9)); a=a*keep; return l*(1-.35*np.exp(-u/.10)),a,bare*keep,k*keep,(fa,fl.astype(np.float32))
def build(P):
    out={}
    for panel,rows in (('front',FRONT),('back',BACK)):
        s=Sheet(P); order=list(range(len(rows)))
        if panel=='front': order=[0,1,2,3,4,5,6,7,9,8,10,11]
        for i in order:
            t,L,cx,cy,rot,kind,cap,sd=rows[i]; l,a,b=strip(P,L,TH,40+sd*3+i,.55); flap=None
            if t=='ONE WATCH':
                k=write(P,t,L,TH,cap,sd,a.shape,at=(L/2-.6,2.35,14.5)); z=[(3.1,2.9),(4.0,1.5),(5.0,3.4),(6.0,1.3),(7.2,3.5),(8.3,1.2),(9.4,3.6),(10.5,1.4),(11.7,3.4),(12.8,1.3),(13.9,3.3),(15.1,1.8),(16.4,2.7)]; z2=[(16.2,2.1),(12.0,2.9),(8.0,2.0),(4.6,2.7),(2.7,2.1)]
                k=np.maximum(k,ink_of(P,[K.lines([(x+10,y+10) for x,y in z]),K.lines([(x+10,y+10) for x,y in z2])],a.shape,.56,5,.55))
            elif t=='HOTEL SOAP': k=write(P,t,L,TH,cap,sd,a.shape,at=(7.0,2.6,11.4))
            else: k=write(P,t,L,TH,cap,sd,a.shape)
            k=weave(k,l,P)
            if t=='HOTEL SOAP': l,a,b,k,flap=peel(P,l,a,b,k,L,TH,13.4)
            s.put(l,a,b,k,kind,cx,cy,rot,L,TH,flap)
            if t=='ONE WATCH':
                L2=18.6; l,a,b=strip(P,L2,TH,77,.5); s.put(l,a,b,weave(write(P,'TWO WATCHES',L2,TH,2.45,19,a.shape),l,P),'B',cx+1.3,cy+3.3,2.4,L2,TH)
        if panel=='front':                                                                                                                                       # stage mark on the other knee
            for j,(r,sd) in enumerate(((44,31),(-39,33))): l,a,b=strip(P,15.6,TH,sd,.7); s.put(l,a,b,a*0,'B',19.4,76.5,r,15.6,TH)
            l,a,b=strip(P,8.2,3.3,35,.6); s.put(l,a,b,weave(write(P,'YOU',8.2,3.3,1.9,15,a.shape),l,P),'A',20.2,87.6,-3.5,8.2,3.3)
        out[panel]={n:(np.clip(getattr(s,n)/(2 if n=='L' else 1),0,1)*255+.5).astype(np.uint8) for n in 'ABKNFSL'}
    return out
def layers(P):
    f=f'{HERE}/cache/tape_{P}.pkl'
    if os.path.exists(f) and os.path.getmtime(f)>os.path.getmtime(__file__): return pickle.load(open(f,'rb'))
    o=build(P); pickle.dump(o,open(f,'wb')); return o
