from geo import *
class T:  # design parameters
    S,C,X=100,98,640
    h,p,pu=300,24,80      # shoulder height, razor tip reach, tip underside height
    ht,hw=112,200         # apex thickness, intrados rise
    A=900; foot='cut'; fc=62; fk=0
    dotw,dot0,dot1=40,70,250
    LONG=-230; longmode='cut'
    gap=[78,66,58,84,84,76,84]
class F:
    def __init__(s,t=T): s.t=t
    def top(s,P,x,y=None):
        t=s.t; y=y or t.X
        return P.shape((x,300),(x+t.S,300),(x+t.S,y-t.h),('v',x-t.p,y),('w',x,y-t.pu),(x,300))
    def foot(s,P,x,y=0,mode=None):
        t=s.t; m=mode or t.foot; S=t.S
        if m=='cut': return Polygon([(x,320),(x,y+t.fc),(x+S+t.fk,y),(x+S+t.fk*.0,y+t.fk*1.6),(x+S,320)]) if t.fk else Polygon([(x,320),(x,y+t.fc),(x+S,y),(x+S,320)])
        if m=='flat': return box(x,y,x+S,320)
        if m=='arc': return P.shape((x,320),(x,y+t.h),('v',x+S+t.p,y),('w',x+S,y+t.pu),(x+S,320))
        if m=='half': return P.shape((x,320),(x,y+t.h*.62),('v',x+S,y),(x+S,320))
        if m=='spike': return Polygon([(x,320),(x,0),(x+S*.5,y),(x+S,0),(x+S,320)])
        if m=='spear': return P.shape((x,320),(x,min(0,y+200)),('v',x+S/2,y),('w',x+S,min(0,y+200)),(x+S,320))
    def stem(s,P,x,y=None,b=0,mode=None): return U(s.top(P,x,y),s.foot(P,x,b,mode))
    def gable(s,P,xl,xr,y=None,base=280):
        t=s.t; y=y or t.X; m=(xl+xr)/2
        return P.shape((xl,base),(xr,base),(xr,y-t.h),('v',m,y),('w',xl,y-t.h))
    def bay(s,P,x,c=None,base=-50):
        t=s.t; c=c or t.C; y=t.X-t.ht
        return P.shape((x,base),(x+c,base),(x+c,y-t.hw),('v',x+c/2,y),('w',x,y-t.hw))
    def n(s,k=1):
        t=s.t; S,C=t.S,t.C; P=Pen(); g=s.stem(P,0)
        for i in range(k):
            x=(S+C)*(i+1); g=U(g,s.foot(P,x),s.gable(P,x-C-S,x+S))
        for i in range(k): g=g.difference(s.bay(P,S+(S+C)*i,base=270))
        return P,g,(S+C)*k+S
    def i(s,b=0,mode=None,dot=True):
        t=s.t; P=Pen(); g=s.stem(P,0,b=b,mode=mode)
        if dot:
            m=t.S/2; y0,y1=t.X+t.dot0,t.X+t.dot1
            g=U(g,P.shape((m,y0),('b',m,y1,-t.dotw),('b',m,y0,-t.dotw)))
        return P,g,t.S
    def d(s):
        t=s.t; S,C,X,h=t.S,t.C,t.X,t.h; P=Pen(); W=2*S+C; m=S+C/2
        g=U(s.top(P,S+C,t.A),s.foot(P,S+C),box(S+C,280,W,X-20))
        b=P.shape((0,h),('v',m,0),('w',W,h),(W,X-h),('v',m,X),('w',0,X-h)).intersection(box(-9,-9,S+C+1,999))
        q=t.ht+t.hw
        win=P.shape((S,q),('v',m,t.ht),('w',S+C,q),(S+C,X-q),('v',m,X-t.ht),('w',S,X-q))
        return P,U(g,b).difference(win),W
    def e(s):
        t=s.t; S,X,h=t.S,t.X,t.h; P=Pen(); c=t.C-6; W=2*S+c-4; m=S+c/2; q=t.ht+t.hw
        b=P.shape((0,h),('v',W/2,0),('w',W,h),(W,X-h),('v',W/2,X),('w',0,X-h))
        yb=X*.435; sl=.16
        up=P.shape((S,yb+50),(S+c,yb+50+c*sl),(S+c,X-q),('v',m,X-t.ht),('w',S,X-q))
        lo=P.shape((S,yb),(W+20,yb+(W+20-S)*sl),(W+20,190),(m,t.ht),('w',S,q-20))
        return P,b.difference(up).difference(lo),W
    def r(s):
        t=s.t; S,X=t.S,t.X; P=Pen(); g=s.stem(P,0); c=t.C-14; x=S+c; w=S-6; q=t.ht+t.hw
        ga=s.gable(P,0,x+w).difference(s.bay(P,S,c=c,base=200))
        cy=X-q-40
        ga=ga.difference(Polygon([(S,cy-30),(x,cy-30),(x+w+9,cy+62*1.1),(x+w+9,0),(S,0)]))
        return P,U(g,ga),x+w
    def a(s):
        t=s.t; S,X,h=t.S,t.X,t.h; P=Pen(); c=t.C-4; x=S+c; W=x+S; m=S+c/2; q=t.ht+t.hw
        g=U(s.gable(P,0,W),s.foot(P,x)).difference(s.bay(P,S,c=c,base=200))
        cy=X-h+18
        g=g.difference(Polygon([(-9,cy+6),(S,cy-62),(S,0),(-9,0)]))
        yt=X*.50; hb=h*.72
        bowl=P.shape((0,hb),('v',m,0),('w',W,hb),(x+2,yt+46),('b',0,yt-104,16)).intersection(box(-9,-9,x+1,999))
        win=P.shape((S,t.ht+hb*.55),('v',m,t.ht),('w',x,t.ht+hb*.55),(x,yt-22),('b',S,yt-104,6))
        return P,U(g,bowl).difference(win),W
    def word(s,fn):
        t=s.t
        G=[s.n(2),s.e(),s.r(),s.i(t.LONG,t.longmode),s.d(),s.i(t.LONG,t.longmode),s.a(),s.n(1)]
        x=0;it=[]
        for k,(P,g,w) in enumerate(G):
            it.append((P,g,x,0)); x+=w+(t.gap[k] if k<7 else 0)
        return write(fn,it)
if __name__=='__main__':
    from view import *
    L=[]
    for nm,kw in dict(cut={},arc=dict(foot='arc',longmode='arc'),half=dict(foot='half',longmode='half'),spear=dict(foot='flat',longmode='spear',fc=0),short=dict(LONG=0)).items():
        t=type('T',(T,),kw); fn=f'v_{nm}.svg'; W,H,_=F(t).word(fn)
        L.append(on(svg(open(fn).read(),900,900*H/W),'#fff'))
    save('v2.png',contact(L,2,'#ffffff'))
