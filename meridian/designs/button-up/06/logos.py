"""Fourteen companies that will get back to you. Every mark is drawn for this shirt. c = thread roles: k ink, w paper, r hot, y sun, b cool, p odd one."""
from kit import *
def PLSHIFT(d,dx,dy,k,cx,cy):
    import re
    n=[0]
    def f(m): v=float(m.group()); n[0]+=1; return '%.3f'%((v-cx)*k+cx+dx if n[0]%2 else (v-cy)*k+cy+dy)
    return re.sub(r'-?\d*\.\d+|-?\d+',f,d)
def tyre(pp,rot=0):
    q=Q(pp,12.8,12.8,rot,.93)
    for i in range(44):
        a=i*360/44; q0=[pol(6.25,a),pol(6.25,a+4.6),pol(5.35,a+7.2),pol(5.35,a+2.6)]
        q.L.append(None) if False else None
        if i==0: tr=[]
        tr.append(PL(q0))
    q.sat(' '.join(tr),'g',raise_mm=1.); q.sat(C(0,0,5.02),'w',stroke=.30); q.sat(arc('TICK & TOCK','AlfaSlabOne',400,1.62,3.42,tr=.05),'y'); q.sat(arc('TYRES','AlfaSlabOne',400,1.62,4.52,True,tr=.14),'y')
    q.tat(C(0,0,2.75),'w',flow=35.); q.sat(C(0,0,2.85),'r',stroke=.36)
    for i in range(12): q.sat('M%.3f %.3f L%.3f %.3f'%(*pol(2.4,i*30),*pol(1.75 if i%3==0 else 2.0,i*30)),'k',stroke=.26 if i%3==0 else .15,cap='butt')
    q.sat(PL([pol(1.45,-5),pol(.42,86),pol(.42,-96)]),'k',raise_mm=1.1); q.sat(PL([pol(2.05,-30),pol(.3,62),pol(.3,-122)]),'k',raise_mm=1.4) if False else q.sat('M0 0 L%.3f %.3f'%pol(1.95,-32),'k',stroke=.3,cap='butt',raise_mm=1.2); q.sat(C(0,0,.42),'r',raise_mm=1.6)
    return q.done(C(0,0,6.05),'k','k',4.2)
def late(pp,rot=0):
    q=Q(pp,19.4,9.2,rot,.92); sh='M-7.3 -4.3 H8.6 Q9.6 -4.3 9.3 -3.3 L7.9 3.3 Q7.6 4.3 6.6 4.3 H-9 Q-9.9 4.3 -9.6 3.3 L-8.2 -3.5 Q-8 -4.3 -7.3 -4.3Z'; M=q.m(sh)
    sx,sy=-4.9,.55; sun=C(sx,sy,2.75); m=q.m(sun)
    for j,(y,hh) in enumerate(((sy+.35,.16),(sy+.95,.22),(sy+1.6,.30),(sy+2.25,.36))): m=m*(1-q.m(R(sx-3.5,y,7,hh,.02)))
    q.tat(m,'y',flow=0.,raise_mm=.5)
    pl='M-8.35 -2.15 C-8.0 -2.75 -7.2 -2.85 -6.4 -2.55 L-4.7 -1.95 L-3.9 -3.55 L-3.05 -3.45 L-3.35 -1.5 L-2.3 -1.1 L-1.6 -2.15 L-1.0 -2.05 L-1.35 -.45 C-1.5 -.1 -1.9 -.1 -2.3 -.25 L-4.0 -.85 L-5.5 1.05 L-6.5 .8 L-5.7 -1.45 L-7.5 -1.75 C-8.0 -1.8 -8.4 -1.85 -8.35 -2.15Z'
    pl=PLSHIFT(pl,-.1,.35,.92,-5.0,-1.2)
    q.sat(pl,'w',raise_mm=1.1,flow=62.)
    q.sat(text('LATE','RacingSansOne',400,w=8.3,x=3.55,y=-.75,tr=.0),'w',raise_mm=1.3,max_mm=12); q.sat(text('AIRLINES','KronaOne',400,w=7.6,x=3.0,y=2.65,tr=.12),'y')
    return q.done(sh,'b','w')
def snooze(pp,rot=0):
    q=Q(pp,17.4,9.6,rot); sh='M-8.5 -4.5 C-7.2 -3.6 -4 -4.15 0 -4.0 S7.2 -3.6 8.5 -4.5 C7.5 -2.9 7.95 -1.4 7.9 0 S7.5 2.9 8.5 4.5 C7.2 3.6 4 4.15 0 4.0 S-7.2 3.6 -8.5 4.5 C-7.5 2.9 -7.95 1.4 -7.9 0 S-7.5 -2.9 -8.5 -4.5Z'
    # letters nodding off: each one lower and further over than the last
    def G(ch,x,y,h,a): o=LT.outline(ch,'BowlbyOne',400,3); o.glyphs[0].spin(a); f=o.fit(h=h); return f.at(x,y)
    for ch,x,y,h,a in (('S',-5.75,-.5,3.4,-6),('N',-2.95,-.35,3.15,-3),('Z',4.3,.55,2.35,12),('E',6.15,1.05,1.95,22)): q.sat(G(ch,x,y,h,a),'r',raise_mm=1.5,max_mm=13)
    for x,y,r in ((-.02,-.1,1.42),(2.55,.2,1.24)):
        q.sat(C(x,y,r),'r',flow=90.,raise_mm=1.6,max_mm=14); q.sat(f'M{x-r*.62} {y+.02}Q{x} {y+r*.68} {x+r*.62} {y+.02}','w',stroke=.27,raise_mm=2.4)
        for dx in (-.55,0,.55): q.sat(f'M{x+dx*r*.8} {y+r*(.36-.18*abs(dx))} L{x+dx*r*1.15} {y+r*(.70-.2*abs(dx))}','w',stroke=.2,raise_mm=2.4)
    for e in ((-1,-1),(1,-1),(-1,1),(1,1)): q.sat(PL([(e[0]*7.25,e[1]*3.55),(e[0]*6.2,e[1]*3.15)],False)+PL([(e[0]*7.15,e[1]*3.45),(e[0]*7.05,e[1]*2.45)],False),'b',stroke=.13)
    return q.done(sh,'w','b',4.2)
def coffee(pp,rot=0):
    q=Q(pp,10.6,12.4,rot); sh='M-5 6 V-1 A5 5 0 0 1 5 -1 V6 Z'; sh='M-4.4 5.9 Q-5 5.9 -5 5.3 V-1 A5 5 0 0 1 5 -1 V5.3 Q5 5.9 4.4 5.9Z'
    q.sat(arc('FIVE MORE MINUTES','BarlowCondensed',800,1.42,3.62,tr=.075,y=-1.),'w',thread_mm=.32)
    q.sat('M1.35 -3.35 L-.75 -3.35 L-1.0 -1.75 C-.1 -2.45 1.55 -2.1 1.45 -.75 C1.35 .45 -.4 .75 -.35 1.35','y',stroke=.44,cap='butt',raise_mm=1.2)
    q.sat('M-2.3 1.5 H2.3 C2.3 3.2 1.4 3.75 .9 3.9 H-.9 C-1.4 3.75 -2.3 3.2 -2.3 1.5Z','w',flow=90.,raise_mm=1.3,max_mm=14); q.sat('M2.2 1.95 C3.5 1.6 3.5 3.2 1.75 3.1','w',stroke=.32); q.sat('M-3.0 4.05 H3.0','y',stroke=.26,cap='butt')
    q.sat(text('COFFEE','AlfaSlabOne',400,w=8.1,x=0,y=5.0,tr=.10),'w') if False else q.sat(text('COFFEE','BowlbyOne',400,h=.98,x=0,y=4.93,tr=.09),'y')
    return q.done(sh,'r','w')
def hold(pp,rot=0):
    q=Q(pp,13,13,rot)
    for r in (5.55,5.35,2.95,2.77): q.sat(C(0,0,r),'g',stroke=.09,thread_mm=.3,raise_mm=.4)
    q.sat(arc('HOLD MUSIC','Limelight',400,1.95,3.32,tr=.045),'w',raise_mm=1.); q.sat(arc('RECORDS','Limelight',400,1.75,4.62,True,tr=.10),'y',raise_mm=1.)
    q.tat(C(0,0,2.55),'r',flow=20.); q.sat(C(0,0,2.55),'w',stroke=.2)
    # handset for a tone arm
    hs='M-2.05 -.55 C-2.3 -1.5 -1.7 -1.95 -1.15 -1.62 C-.45 -2.05 .45 -2.05 1.15 -1.62 C1.7 -1.95 2.3 -1.5 2.05 -.55 C1.95 -.15 1.0 -.15 .9 -.55 L.86 -.92 C.3 -1.12 -.3 -1.12 -.86 -.92 L-.9 -.55 C-1.0 -.15 -1.95 -.15 -2.05 -.55Z'
    q.sat(LT.map_points(LT.outline('I','Anton',400,1),lambda a,b:(a,b)) if False else hs,'k',raise_mm=1.5,flow=90.); q.sat('M-1.5 -.1 C-1.5 .5 -.9 .35 -.9 .75 S-.35 1.05 -.3 .7 S.25 .5 .3 .85 S.85 1.15 .9 .75 S1.5 .8 1.45 1.35','k',stroke=.2,raise_mm=1.); q.sat(C(0,1.55,.26),'w',raise_mm=1.5)
    return q.done(C(0,0,6.1),'k','r',3.4)
def buffer_(pp,rot=0):
    q=Q(pp,16.4,5.6,rot); sh=R(-8,-2.6,16,5.2,2.6); x=-5.35
    for i in range(12):
        a=i*30; t=((11-i)/11)**1.25; q.sat('M%.3f %.3f L%.3f %.3f'%(*pol(1.0,a,x,0),*pol(1.78,a,x,0)),('r',('k','w',.22),t),stroke=.36,raise_mm=1.2)
    q.sat(text('BUFFER','Unbounded',700,w=9.4,x=2.05,y=0,tr=.03),'w',raise_mm=1.2,max_mm=12)
    return q.done(sh,'k','r')
def traffic(pp,rot=0):
    q=Q(pp,8.4,15.6,rot); sh=R(-3.6,-7.4,7.2,14.8,1.5)
    q.sat(text('TRAFFIC','BarlowCondensed',900,w=5.3,x=0,y=-5.85,tr=.05),'w',raise_mm=1.)
    for y,k in ((-2.35,'r'),(1.55,'y'),(5.25,'b')): pass
    q.tat(C(0,-2.55,1.45),'r',flow=20.,raise_mm=.6)
    q.sat(C(0,-2.55,.42),'w',raise_mm=1.6)
    for r in (1.0,1.95,2.62): q.sat(' '.join('M%.3f %.3f A%.3f %.3f 0 0 %d %.3f %.3f'%(*pol(r,s*52,0,-2.55),r,r,1 if s>0 else 0,*pol(r,s*128,0,-2.55)) for s in (-1,1)),'w',stroke=.24,cap='butt')
    q.tat(C(0,1.3,1.6),'y',flow=70.,raise_mm=.6); q.sat(text('FM','ArchivoBlack',400,w=2.05,x=0,y=1.3,tr=.0),'k',raise_mm=1.2)
    q.tat(C(0,5.05,1.6),('k','b',.42),flow=20.,raise_mm=.4); q.sat(C(0,5.05,1.6),('k','b',.75),stroke=.16)
    for y in (1.3,5.05): q.sat('M%.3f %.3f A1.9 1.9 0 0 1 %.3f %.3f'%(*pol(1.95,-70,0,y),*pol(1.95,70,0,y)),'g',stroke=.3,cap='butt',raise_mm=1.4)
    return q.done(sh,'k','y',3.8)
def maps(pp,rot=0):
    q=Q(pp,15.4,11,rot); xs=[-7,-2.33,2.33,7]; up=[-4.0,-4.9,-4.0,-4.9]; lo=[1.5,.6,1.5,.6]; bot=4.9
    sh=PL([(-7,-4.0),(-2.33,-4.9),(2.33,-4.0),(7,-4.9),(7,3.7),(2.33,4.6),(-2.33,3.7),(-7,4.6)])
    F=[PL([(xs[i],up[i]),(xs[i+1],up[i+1]),(xs[i+1],lo[i+1]),(xs[i],lo[i])]) for i in range(3)]
    for i,f in enumerate(F): q.tat(f,['w',('w','k',.13),'w'][i],flow=[-11.,11.,-11.][i],raise_mm=.2)
    land=q.m(F[0]+F[1]+F[2]); q.tat('M-7.2 0 C-5 -1 -4 .8 -2.2 -.2 C-.4 -1.2 .4 .4 2.4 -.1 C4.2 -.6 5.2 -2 7.2 -1.8 V5 H-7.2Z','b',clip=land,flow=90.,raise_mm=.3)
    q.sat('M-6.2 -2.2 C-4.8 -3.8 -3.3 -3.1 -2.6 -2.2 S-.4 -.7 .9 -1.8','r',stroke=.01) if False else None
    p=np.array([[-6.0,-1.3],[-4.7,-3.0],[-2.6,-2.9],[-1.2,-1.3],[.4,-1.2],[1.6,-2.4]]); from numpy import interp; t=np.linspace(0,5,200); X=np.stack([np.interp(t,range(6),p[:,k]) for k in (0,1)],1); X=np.stack([np.convolve(np.pad(X[:,k],15,'edge'),np.ones(31)/31,'valid') for k in (0,1)],1); d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(X,axis=0).T))]); n=9
    q.sat(' '.join('M%.3f %.3f L%.3f %.3f'%(np.interp(a,d,X[:,0]),np.interp(a,d,X[:,1]),np.interp(a+.52,d,X[:,0]),np.interp(a+.52,d,X[:,1])) for a in np.linspace(0,d[-1]-.52,n)),'k',stroke=.26,cap='butt',raise_mm=1.)
    q.sat(C(-6.0,-1.3,.34),'k',raise_mm=1.); q.sat('M3.6 -3.55 L5.4 -1.75 M5.4 -3.55 L3.6 -1.75','r',stroke=.52,cap='butt',raise_mm=1.6)
    # words follow the folds
    def fold(o): return LT.map_points(o,lambda x,y:(x,y+np.interp(x,xs,[.45,-.45,.45,-.45])))
    q.sat(fold(text('ALMOST THERE','Oswald',700,w=12.4,x=0,y=1.95,tr=.045)),'w',raise_mm=1.); q.sat(fold(text('MAPS','Oswald',500,h=.7,x=0,y=3.22,tr=.6)),'y',thread_mm=.3)
    q.sat(' '.join(f'M{x} {a} V{b}' for x,a,b in ((-2.33,-4.7,3.5),(2.33,-3.8,4.4))),('w','k',.45),stroke=.05,cap='butt',thread_mm=.3)
    return q.done(sh,'r','k',3.0)
def snail(pp,rot=0):
    q=Q(pp,13,14,rot); sh='M0 -6.4 C2 -5.4 4.2 -5.3 6 -5.7 C6.1 -1 6.3 3.6 0 6.5 C-6.3 3.6 -6.1 -1 -6 -5.7 C-4.2 -5.3 -2 -5.4 0 -6.4Z'
    q.sat(LT.arch(LT.outline('STANDSTILL','Bungee',400,1.45,tracking=.02,optical=.5),.42).fit(w=9.9).at(0,-4.1),'w',raise_mm=1.)
    q.sat('M-4.2 2.35 C-2.6 1.2 -1 1.7 .6 1.55 C2.2 1.4 2.4 .3 2.5 -.7 C2.6 -1.8 3.9 -2.0 4.3 -1.1 C4.75 .1 4.2 2.4 2.4 2.4 Z','p',raise_mm=1.2,max_mm=12); q.sat('M3.05 -1.5 L2.75 -2.75 M3.95 -1.5 L4.45 -2.65','p',stroke=.24,raise_mm=1.); q.sat(C(2.72,-2.85,.24)+C(4.5,-2.75,.24),'w',raise_mm=1.5); q.sat('M3.75 -.35 Q4.05 -.15 4.35 -.4','k',stroke=.13)
    a=np.linspace(0,2*np.pi*2.62,260); r=.12+2.38*a/a[-1]; X=-.55+r*np.cos(a+2.3); Y=-.35+r*np.sin(a+2.3)
    q.tat(C(-.55,-.35,2.45),'k',flow=30.); q.sat(PL(zip(X,Y),False)+' M%.3f %.3f'%(X[-1],Y[-1]),'y',stroke=.52,raise_mm=1.6,cap='butt')
    # the hose runs out of the shell to a nozzle on the ground behind
    q.sat('M%.3f %.3f C-3.4 .6 -3.4 -1.2 -4.2 -1.2 C-4.8 -1.2 -4.75 -.5 -4.75 0'%(X[-1],Y[-1]) if False else 'M-2.6 .95 C-4.6 1.6 -3.2 -1.5 -4.45 -1.4','y',stroke=.01) if False else None
    q.sat('M-4.6 2.72 H4.4','w',stroke=.22,cap='butt'); q.sat(text('FUEL','Bungee',400,h=1.2,x=0,y=3.75,tr=.12),'y',raise_mm=1.1)
    return q.done(sh,'b','w')
def pot(pp,rot=0):
    q=Q(pp,10.8,10.8,rot); sh=R(-5.1,-5.1,10.2,10.2,1.6)
    q.sat('M-3.0 -1.25 H3.0 V1.0 C3.0 2.15 2.3 2.4 1.5 2.4 H-1.5 C-2.3 2.4 -3.0 2.15 -3.0 1.0Z','b',flow=90.,raise_mm=1.3,max_mm=14); q.sat('M-3.1 -.65 H-4.25 M3.1 -.65 H4.25','b',stroke=.5,raise_mm=1.2)
    q.sat('M-3.1 -1.7 C-2.6 -2.75 2.6 -2.75 3.1 -1.7Z','k',flow=90.,raise_mm=1.2); q.sat(C(0,-3.05,.42),'r',raise_mm=1.6)
    q.sat('M-2.05 .55 Q0 -1.25 2.05 .55 Q0 2.25 -2.05 .55Z','w',flow=90.,raise_mm=2.1); q.sat(C(0,.5,.82),'k',flow=0.,raise_mm=2.5); q.sat(C(.22,.26,.2),'w',raise_mm=3.)
    q.sat(text('WATCHED POT','BarlowCondensed',900,w=7.9,x=0,y=3.72,tr=.05),'k',raise_mm=1.); q.sat('M-2.0 -3.9 C-1.5 -4.2 -1.5 -3.4 -1 -3.7 M1.0 -3.9 C1.5 -4.2 1.5 -3.4 2.0 -3.7','k',stroke=.01) if False else None
    return q.done(sh,'y','k')
def rain(pp,rot=0):
    q=Q(pp,14.6,10.4,rot); can='M-6.9 1.2 A6.9 6.2 0 0 1 6.9 1.2 Q5.2 .2 3.45 1.2 Q1.7 .2 0 1.2 Q-1.7 .2 -3.45 1.2 Q-5.2 .2 -6.9 1.2Z'
    sh=can[:-1]+'Z'; sh='M-6.9 1.5 A6.9 6.3 0 0 1 6.9 1.5 Q5.2 .7 4.6 1.6 L4.6 3.9 Q4.6 4.6 3.9 4.6 L-3.9 4.6 Q-4.6 4.6 -4.6 3.9 L-4.6 1.6 Q-5.2 .7 -6.9 1.5Z'
    M=q.m(can); X=[-6.9,-3.45,0,3.45,6.9]
    for i in range(4):
        g='M0 -5.2 Q%.2f %.2f %.2f 1.4 L%.2f 1.4 Q%.2f %.2f 0 -5.2Z'%(X[i]*.92,-3.9 if i in (0,) else -3.6,X[i],X[i+1],X[i+1]*.92,-3.6); q.tat(g,'r' if i%2 else 'b',clip=M,flow=[62.,80.,100.,118.][i],raise_mm=.5)
    q.sat(arc('RAIN DELAY','ArchivoBlack',400,1.55,6.3,tr=.05,y=4.0),'w',raise_mm=1.5) 
    q.sat(text('INSURANCE','SpecialGothicExpandedOne',400,w=7.7,x=0,y=3.15,tr=.06),'k',raise_mm=.9)
    q.sat('M-3.5 1.95 L-3.7 2.35 M-1.7 1.65 L-1.9 2.05 M1.9 1.65 L1.7 2.05 M3.7 1.95 L3.5 2.35','b',stroke=.2)
    return q.done(sh,'w','k',3.0)
def sock(pp,rot=0):
    q=Q(pp,10.4,12.6,rot); sh='M-3.9 -5.9 H1.1 Q1.6 -5.9 1.6 -5.4 V-.4 C1.6 .8 2.3 1.2 3.4 1.7 C5.6 2.7 5.2 5.9 2.6 5.9 H-1.4 C-4.0 5.9 -4.4 4.0 -4.4 2.4 V-5.4 Q-4.4 -5.9 -3.9 -5.9Z'; M=q.m(sh)
    q.sat(R(-5,-6.4,7,1.35,.01),'r',clip=M,flow=90.,raise_mm=.9,max_mm=14); q.sat(R(-5,-4.72,7,.42,.01),'b',clip=M); q.sat(R(-5,-4.0,7,.42,.01),'r',clip=M)
    q.tat('M-5 1.2 C-2.4 1.2 -1.2 3.2 -2.6 6.4 H-5Z','b',clip=M,flow=40.,raise_mm=.5); q.tat('M3.4 1 C2.2 2.6 2.2 4.4 3.0 6.4 H6 V1Z','b',clip=M,flow=-40.,raise_mm=.5)
    q.sat(text('LOST','Chango',400,w=4.6,x=-1.4,y=-2.35,tr=.0),'k',raise_mm=1.1); q.sat(text('SOCK','Chango',400,w=4.6,x=-1.4,y=-.6,tr=.0),'k',raise_mm=1.1); q.sat(text('LAUNDRY','BarlowCondensed',800,w=3.9,x=.2,y=4.6,tr=.06),'r',raise_mm=.9)
    return q.done(sh,'w','k',3.2)
def noon(pp,rot=0):
    q=Q(pp,11,6,rot); o=text('Noon','Yesteryear',400,w=6.6,x=0,y=-.05,tr=.0,opt=0); q.ch(o,'r',row=1.35,stitch=2.2,yarn=.62); q.sat(EL(0,0,4.65,2.2),'r',stroke=.13)
    return q.done(EL(0,0,5.2,2.7),'w','r',3.4)
def roundel(pp,rot=0):
    q=Q(pp,14,14,rot); o=LT.numerals('12',7.6,gap=.10); q.ch(o.at(-.1,0),'k',row=2.0,stitch=2.7); return q.done(C(0,0,6.4),'w','k',4.2)
def drop(pp,rot=0):
    """TOMORROW OIL: a drop with the sun not up yet"""
    q=Q(pp,9.6,12.6,rot); sh='M0 -6 C1.6 -3.2 4.6 -.4 4.6 2.0 A4.6 4.3 0 0 1 -4.6 2.0 C-4.6 -.4 -1.6 -3.2 0 -6Z'; M=q.m(sh); s=C(0,2.6,2.0); q.tat(R(-5,2.6,10,5,.1),'b',clip=M,flow=0.,raise_mm=.5); hz=q.m(R(-5,-7,10,9.6,.1))
    q.tat(s,'r',clip=hz,flow=0.,raise_mm=.6)
    for a in range(-80,81,20): q.sat('M%.3f %.3f L%.3f %.3f'%(*pol(2.45,a,0,2.6),*pol(3.5 if a%40 else 3.9,a,0,2.6)),'r',stroke=.34,clip=hz,cap='butt',raise_mm=1.)
    for y,w in ((3.35,1.5),(4.1,1.1),(4.85,.6)): q.sat(f'M{-w} {y} H{w}','y',stroke=.22)
    return q.done(sh,'y','w',3.8)

# ---- the big work, sewn straight on to the shirt
def ring(o,a,b): return LT.L if False else LT.shape(LT.grow_shape(o,b).geom.difference(LT.grow_shape(o,a).geom))
def big(q,o,fill,edge,gap=.0,wd=.26,**k):
    q.sat(ring(o,gap,gap+wd),edge,raise_mm=.9); q.ch(o,fill,**k); return q
def tomorrow(pp,rot=-5):
    q=Q(pp,52,17,rot); o=text('Tomorrow','Yesteryear',400,w=48,x=0,y=-1.2,tr=.012,opt=0); sw='M23.4 3.0 C16 5.6 2 5.2 -15.5 7.4 C-3 4.0 10 4.0 23.4 3.0Z'; g=o.geom.union(LT.grow_shape(LT.outline('l','Anton',400,1),0).geom) if False else o.geom
    big(q,LT.shape(g),'s','so',row=2.15,stitch=2.9,yarn=.86); q.ch('M24.2 2.4 C21 4.2 17.5 4.9 13.6 5.2 L13.8 6.3 C18 6.0 21.5 5.2 24.2 2.4Z','s',row=2.0); q.ch('M2.0 5.6 C-5 5.6 -14 5.8 -22.2 7.3 C-14 6.9 -5 6.8 1.8 6.75Z','s',row=2.0)
    q.ch(text('OIL','KronaOne',400,h=2.5,x=7.8,y=6.0,tr=.10),'s',row=1.7,stitch=2.4,yarn=.7); return q.L
def word(pp,rot=-7):
    q=Q(pp,50,17,rot); o=text('MERIDIAN','Anton',400,w=47,x=0,y=0,tr=.035,opt=.5); o=LT.map_points(o,lambda x,y:(x,y*13.4/o.height)); return big(q,o,'m','mo',gap=.10,wd=.30,row=2.3,stitch=3.1,yarn=.92).L
def script(pp,rot=0):
    q=Q(pp,46,17,rot); o=text('Pit Crew','Yesteryear',400,w=39.5,x=0,y=0,tr=.01,opt=0); return big(q,o,'s','so',row=2.15,stitch=2.9,yarn=.86).L
def sorry(pp,rot=0):
    q=Q(pp,30,4); q.ch(text("We'll be right with you.",'Yesteryear',400,w=25,x=0,y=0,tr=.02,opt=0),'l',row=.95,stitch=1.9,yarn=.55); return q.L
def pit(pp,rot=0):
    """wheel, trolley jack and ground; origin = ground line under the middle of the back"""
    q=Q(pp,56,42,0,.92); wx,wy,W=-15.4,-8.5,8.3
    q.sat('M-24.5 .15 H24.5',  'l',stroke=.32,cap='butt',raise_mm=.8)
    # wheel, twelve spokes
    q.ch(C(wx,wy,W)+C(wx,wy,W-2.75),'t',row=2.1,stitch=3.0,yarn=.86); q.sat(C(wx,wy,W-1.75),'w',stroke=.42,raise_mm=1.5); q.sat(C(wx,wy,W-2.95),'j',stroke=.62,raise_mm=1.5)
    q.tat(C(wx,wy,W-3.2),'jd',flow=25.,raise_mm=.2)
    for i in range(12): a=i*30; q.sat(PL([pol(W-3.05,a-6.2,wx,wy),pol(W-3.05,a+6.2,wx,wy),pol(1.3,a+15,wx,wy),pol(1.3,a-15,wx,wy)]),'r' if i==0 else 'j',raise_mm=1.2)
    q.sat(C(wx,wy,1.75),'j',flow=20.,raise_mm=1.6,max_mm=14); ear=' '.join(PL([pol(.55,a-60,wx,wy),pol(3.0,a-13,wx,wy),pol(3.1,a+9,wx,wy),pol(.55,a+60,wx,wy)]) for a in (52,232)); q.sat(ear,'y',raise_mm=2.0); q.sat(C(wx,wy,.62),'y',raise_mm=2.6)
    # jack: handle, frame, arm, saddle, casters
    q.sat('M1.6 -4.2 L-5.4 -15.6','j',stroke=.72,cap='butt',raise_mm=1.3); q.sat('M-3.7 -12.8 L-6.3 -17.0','r',stroke=1.15,raise_mm=1.7)
    q.sat('M3.6 -4.4 L18.6 -17.2 L20.0 -15.7 L6.6 -2.6Z','jk',raise_mm=1.4,max_mm=14); q.sat('M4.6 -1.9 L19.2 -14.4','jd',stroke=.5,cap='butt',raise_mm=1.2)
    q.sat('M16.9 -19.3 H22.1 L21.4 -17.9 H20.4 L20.2 -16.4 H18.6 L18.5 -17.9 H17.6Z','j',raise_mm=1.8,flow=90.)
    fr='M-.6 -5.3 L6.2 -5.3 L12 -3.7 L22.6 -3.2 Q23.6 -3.1 23.6 -2.2 L23.4 -1.5 H-.2 Q-1.1 -1.6 -1.1 -2.6Z'; q.tat(fr,'jk',flow=8.,raise_mm=.9); q.sat(fr,'mo',stroke=.24,raise_mm=1.2)
    q.sat(text('12 TONS OF PATIENCE','BarlowCondensed',800,w=12.2,x=13.0,y=-2.45,tr=.05,opt=0) if False else text('NO RUSH','KronaOne',400,w=8.6,x=14.2,y=-2.35,tr=.12),'w',raise_mm=1.7,thread_mm=.32)
    for x,r_ in ((1.6,1.75),(21.0,1.75)): q.tat(C(x,-r_,r_),'t',flow=40.,raise_mm=1.2); q.sat(C(x,-r_,r_-.75),'j',stroke=.34,raise_mm=1.6); q.sat(C(x,-r_,.34),'y',raise_mm=2.)
    q.sat(C(5.2,-3.7,.62),'y',raise_mm=2.2); q.sat(C(19.4,-16.4,.42),'y',raise_mm=2.6); return q.L
