from geo import *
class T:
    S,C,X=100,94,710
    sl=.92; sag=11           # slope of every fracture, swell of the fracture
    ht,hw=118,190            # apex thickness, window rise
    A=1000; ft=.62; LONG=-150; long_='cut'; fs=6
    dotw,dot0,dot1=39,90,295
    gap=[70,66,44,75,80,67,80]; kick=0; os=6
    et=206; dot='vesica'; slit=62; dtop=None
class F:
    def __init__(s,t=T): s.t=t
    def cap(s,P,x,y=None,base=350,w=None):
        """one stem, fractured: high left, falling right"""
        t=s.t; y=(y or t.X)+t.os; w=w or t.S
        return P.shape((x,base),(x+w,base),(x+w,y-w*t.sl),('b',x-t.kick,y,-t.sag*.55),(x,y-t.kick*2.2),(x,base))
    def foot(s,P,x,y=0,mode='cut'):
        t=s.t; S=t.S; y-=t.os
        if mode=='flat': return box(x,y,x+S,350)
        if mode=='nib': return P.shape((x,350),(x,y+S*1.7),('b',x+S/2,y,-6),('b',x+S,y+S*1.7,-6),(x+S,350))
        return P.shape((x,350),(x,y+S*t.ft),('b',x+S+t.kick,y,-t.fs),(x+S,y+t.kick*2.2),(x+S,350))
    def stem(s,P,x,y=None,b=0,mode='cut'): return U(s.cap(P,x,y),s.foot(P,x,b,mode))
    def gable(s,P,xl,xr,base=350):
        t=s.t; m=(xl+xr)/2; h=(xr-m)*t.sl; X=t.X
        return P.shape((xl,base),(xr,base),(xr,X-h),('b',m,X,-t.sag),('b',xl,X-h,-t.sag))
    def cup(s,P,xl,xr,top=350):
        t=s.t; m=(xl+xr)/2; h=(xr-m)*t.sl
        return P.shape((xr,top),(xl,top),(xl,h),('b',m,0,-t.sag),('b',xr,h,-t.sag))
    def bay(s,P,x,c=None,base=-50):
        t=s.t; c=c or t.C; y=t.X-t.ht
        return P.shape((x,base),(x+c,base),(x+c,y-t.hw),('v',x+c/2,y),('w',x,y-t.hw))
    def n(s,k=1):
        t=s.t; S,C=t.S,t.C; P=Pen(); g=s.stem(P,0)
        for i in range(k):
            x=(S+C)*(i+1); g=U(g,s.foot(P,x),s.gable(P,x-C-S,x+S))
        for i in range(k): g=g.difference(s.bay(P,S+(S+C)*i,base=340))
        return P,g,(S+C)*k+S
    def i(s,b=0,mode='cut',dot=True):
        t=s.t; S=t.S; P=Pen(); g=s.stem(P,0,b=b,mode=mode)
        if t.dot=='vesica':
            m=S/2; y0,y1=t.X+t.dot0,t.X+t.dot1
            g=U(g,P.shape((m,y0),('b',m,y1,-t.dotw),('b',m,y0,-t.dotw)))
        elif t.dot=='line':     # the same line, interrupted by one slit of light
            y0=t.X+t.slit; y1=t.dtop or t.A; k=S*t.sl
            g=U(g,P.shape((0,y0),('b',S,y0-k,t.sag*.55),(S,y1-k),('b',0,y1,-t.sag*.55)))
        return P,g,S
    def d(s):
        t=s.t; S,C,X=t.S,t.C,t.X; P=Pen(); W=2*S+C; m=S+C/2; q=t.ht+t.hw
        g=U(s.cap(P,S+C,t.A),s.foot(P,S+C),box(S+C,350,W,X-20))
        b=U(s.gable(P,0,W).intersection(box(-9,-9,S+C+1,999)),s.cup(P,0,W))
        win=P.shape((S,q),('v',m,t.ht),('w',S+C,q),(S+C,X-q),('v',m,X-t.ht),('w',S,X-q))
        return P,U(g,b).difference(win),W
    def e(s):
        t=s.t; S,X=t.S,t.X; P=Pen(); c=t.C-4; W=2*S+c; m=S+c/2; q=t.ht+t.hw
        b=U(s.gable(P,0,W),s.cup(P,0,W))
        yb=X*.42; sl=.36
        up=P.shape((S,yb+58),(S+c,yb+58+c*sl),(S+c,X-q),('v',m,X-t.ht),('w',S,X-q))
        lo=P.shape((S,yb),(W+20,yb+(W+20-S)*sl),(W+20,t.et),(W,t.et),('b',m,t.ht,-5),('w',S,q))
        return P,b.difference(up).difference(lo),W
    def r(s):
        t=s.t; S,X=t.S,t.X; P=Pen(); g=s.stem(P,0); c=t.C-8; x=S+c; w=S-4; q=t.ht+t.hw
        ga=s.gable(P,0,x+w,base=250).difference(s.bay(P,S,c=c,base=200)); cy=X-q-6
        ga=ga.difference(Polygon([(S,cy-w*t.ft),(x,cy-w*t.ft),(x+w,cy),(x+w+9,cy),(x+w+9,0),(S,0)]))
        return P,U(g,ga),x+w
    def a(s):
        t=s.t; S,X=t.S,t.X; P=Pen(); c=t.C-4; x=S+c; W=x+S; m=S+c/2; q=t.ht+t.hw
        g=U(s.gable(P,0,W),s.foot(P,x)).difference(s.bay(P,S,c=c,base=300))
        cy=X-S*1.5-46
        yt=X*.535; k=.62
        g=g.difference(Polygon([(-9,cy),(0,cy),(S+40,cy-(S+40)*t.ft),(S+40,yt-20),(S,yt-90),(-9,yt-150)]))
        bl=s.cup(P,0,W,top=yt+40).intersection(P.shape((-9,-9),(W,-9),(W,S),(x+1,S*2),(x+1,yt+24),(x,yt+24),('b',0,yt+6-x*k,9),(-9,yt-x*k)))
        win=P.shape((S,q-60),('v',m,t.ht),('w',x,q-60),(x,yt-48),('b',S,yt-48-c*k,4))
        return P,U(g,bl).difference(win),W
    def word(s,fn):
        t=s.t
        G=[s.n(2),s.e(),s.r(),s.i(t.LONG,t.long_),s.d(),s.i(t.LONG,t.long_),s.a(),s.n(1)]
        x=0;it=[]
        for k,(P,g,w) in enumerate(G):
            it.append((P,g,x,0)); x+=w+(t.gap[k] if k<7 else 0)
        return write(fn,it)
if __name__=='__main__':
    from view import *
    F(T).word('../option1.svg'); look('../option1.svg','v5.png')
