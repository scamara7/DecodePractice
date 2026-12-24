"""The drawing: an argyle that loses its composure. Everything in cm on the 75 x 109 canvas. Hand-set, not random."""
import numpy as np
CX=37.5; W=11.34; H=16.; Y0=5.4        # one diamond: 11.3 x 16 cm
smax=lambda a,b,k: (lambda h: a*h+b*(1-h)+k*h*(1-h))(np.clip(.5+.5*(a-b)/k,0,1))
def prof(t,m):
    """half-width of one lozenge along its height, 0..1. m 0 = drawn with a ruler, 1 = a slow drop"""
    p=.5+.30*m; a=np.where(t<p,np.clip(t/p,0,1),np.clip((1-t)/(1-p),0,1)); q=np.clip(m/.62,0,1); q=q*q*(3-2*q)
    al=1.05+1.75*m; be=1.05-.52*np.clip(m*1.25,0,1); pk=al/(al+be); t=np.clip(t,1e-6,1-1e-6)
    return a*(1-q)+q*(t/pk)**al*((1-t)/(1-pk))**be
# every column: rows (top, bottom, melt, width), then drips off lower edges (row, side -1..1, length, radius)
# k = 0 inner thigh, 1 centre of the leg, 2 outer, 3 side seam (shared by front and back so the pattern meets)
R0=[(5.4,21.4,0,1),(21.4,37.4,0,1)]
r3=lambda b,m: (37.4,b,m,1)
SEAM={'R':(R0+[r3(54.6,.14),(54.6,75,.40,.98),(75,101,.92,.52)],[(2,.40,5,.5),(3,.52,7,.55),(3,.22,13,.7),(4,.4,5,.5)]),
      'L':(R0+[r3(55,.18),(55,80,.52,.94),(80,104,.98,.40)],[(2,.45,3.4,.45),(2,.2,7,.6),(3,.42,9,.62)])}
LEGS={
 ('front','R'):{0:(R0+[r3(54.6,.12),(54.6,77.5,.44,.97),(77.5,99,.95,.42)],[(2,-.46,4.6,.5),(2,.30,2.6,.42),(3,-.58,5,.5),(3,-.27,12.5,.72),(3,.50,8,.55)]),
                1:(R0+[r3(56.4,.22),(56.4,83,.50,.98),(83,106,.98,.36)],[(2,.36,9.5,.62),(2,-.44,4,.48),(2,-.2,6.4,.4),(3,-.52,10.5,.62),(3,.28,6,.45),(3,.6,14.5,.72)]),
                2:(R0+[r3(53.6,.08),(53.6,72.6,.32,.99),(72.6,94,.86,.62),(99,104,1,.2)],[(2,-.42,3,.45),(3,.42,15,.74),(3,-.40,5.4,.5),(3,.68,4.6,.42),(4,-.5,6.4,.52)])},
 ('front','L'):{0:(R0+[r3(53.4,.06),(53.4,71.4,.28,1),(71.4,97,.84,.66)],[(3,.44,7.4,.6),(3,-.36,14,.68),(3,.72,3.6,.42),(4,.42,9,.58),(4,-.5,3.6,.45)]),
                1:(R0+[r3(54.6,.13),(54.6,76,.38,.98),(76,96,.90,.50),(100.6,106,1,.2)],[(2,-.40,4.4,.5),(2,.52,2.4,.4),(3,-.48,16.5,.78),(3,.36,8.4,.58),(3,.66,4.4,.42),(3,-.76,4,.4)]),
                2:(R0+[r3(57,.24),(57,85,.55,.94),(85,107.5,1,.34)],[(2,.40,8,.6),(2,-.32,5,.45),(3,.50,8.6,.6),(3,-.44,12.5,.66)])},
 ('back','R'):{0:(R0+[r3(54.2,.10),(54.2,74,.34,.99),(74,103.4,.93,.50)],[(2,.42,4,.48),(3,-.46,13.5,.72),(3,.34,6.4,.52),(3,.66,9.4,.5)]),
                1:(R0+[r3(55.2,.17),(55.2,79,.46,.97),(79,98,.96,.40),(102,107,1,.18)],[(2,-.36,8,.6),(2,.44,3.2,.42),(3,.50,11,.66),(3,-.32,5,.46),(3,-.62,7.4,.5)]),
                2:(R0+[r3(56.2,.22),(56.2,82.4,.52,.95),(82.4,104.6,.98,.36)],[(2,.44,6,.55),(2,-.4,3.4,.42),(3,-.50,6.6,.52),(3,.42,14.5,.72)])},
 ('back','L'):{0:(R0+[r3(56.4,.22),(56.4,83,.54,.95),(83,106.4,.98,.34)],[(2,-.40,8,.6),(2,.36,3.6,.44),(3,.46,10,.62),(3,-.5,6,.5)]),
                1:(R0+[r3(54,.10),(54,73,.33,.99),(73,101,.88,.60)],[(2,.46,3.6,.46),(3,.42,14.5,.74),(3,-.46,7,.55),(3,.7,5,.42),(4,-.46,5.4,.5)]),
                2:(R0+[r3(54.8,.14),(54.8,77,.42,.97),(77,95,.94,.44),(99,104.4,1,.2)],[(2,-.42,5,.5),(3,.52,9,.58),(3,-.36,15,.74),(3,.24,5.6,.46)])}}
def column(panel,side,k):
    """-> centre x, spec. canvas left is the wearer's right on the front, the wearer's left on the back"""
    sgn=(-1 if side=='R' else 1)*(1 if panel=='front' else -1)
    return CX+sgn*(.5+k)*W, sgn, (SEAM[side] if k==3 else LEGS[panel,side][k])
def sway(k,side,y,x0):
    a=np.clip((y-52)/50,0,1)**1.4; return a*(.9*np.sin(y/13+k*2.1+(side=='L')*1.3))
def lean(panel,side,k,i): return 2.6*np.sin(k*2.7+i*1.9+(side=='L')*1.1+(panel=='back')*2.3*(k<3))
def lozenges(panel,X,Y):
    """signed field (cm, + inside) of the A columns (0,2) and the B columns (1,3), and the vertical stretch"""
    fA=np.full(X.shape,-9.,np.float32); fB=fA.copy(); pull=np.zeros_like(fA); st=np.zeros_like(fA)
    for side in 'RL':
        for k in range(4):
            xc,sgn,(rows,drips)=column(panel,side,k); x=(X-xc)*sgn*-1-sway(k,side,Y,xc); x0=x     # + = towards the inseam
            leg=np.where((X-CX)*sgn>0,1,-1)                          # columns stop at the centre seam
            f=np.full(X.shape,-9.,np.float32)
            for i,(a,b,m,w) in enumerate(rows):
                t=(Y-a)/(b-a); hw=W/2*w; x=x0-(w>.3)*lean(panel,side,k,i)*m*(1-m*.45)*4*np.clip(t,0,1)**2*(1-np.clip(t,0,1)); e=hw*prof(np.clip(t,0,1),m)-np.abs(x)
                slope=1/np.sqrt(1+(hw/((b-a)*.5))**2) if m<.3 else 1
                e=np.where((t<0)|(t>1),-np.hypot(x,np.where(t<0,a-Y,Y-b)),e*slope)
                f=smax(f,e,.02+1.3*m) if m>.2 else np.maximum(f,e)
                if i and m>.3 and abs(rows[i-1][1]-a)<.1:               # the thread that keeps a drop hanging from the one above
                    r=.20+.10*m; f=smax(f,np.where((Y>a-2)&(Y<a+(b-a)*.6),r-np.abs(x),-9),.5)
                c=np.exp(-(x/2.6)**2)*np.clip((t+.1)*4,0,1)*np.clip((1.02-t)*6,0,1); st=np.maximum(st,m*c*(1.05-.5*np.clip(t,0,1)**2))
            x=x0
            for (i,u,l,r) in drips:
                a,b,m,w=rows[i]; hw=W/2*w; x1=u*hw; p=.5+.34*m; tt=np.linspace(p,1,60); ys=a+(b-a)*np.interp(-abs(u),-prof(tt,m),tt)-.3
                yy=np.clip(Y,ys-1.5,ys+l-r); v=np.clip((yy-ys)/max(l-r,.1),0,1); rr=r*(1.35-.70*np.clip(np.sin(np.pi*np.clip(v*1.05,0,1)),0,1)**.7-.12*v)
                e=rr-np.hypot(x-x1,Y-yy); f=smax(f,e,1.1); st=np.maximum(st,.75*np.exp(-((x-x1)/1.6)**2)*np.clip((Y-ys+1)/2,0,1)*np.clip((ys+l-Y)/2,0,1))
            f=np.where(leg>0,f,-9)
            if k%2: fB=np.maximum(fB,f)
            else: fA=np.maximum(fA,f)
    return fA,fB,np.clip(st,0,1)
SNAP={('front','R'):{(1,3)},('front','L'):{(5,3)},('back','R'):{(3,3)},('back','L'):{(1,3)}}   # overplaid threads that have let go
RUN={('front','R'):{(3,3):9.5,(5,3):4},('front','L'):{(1,3):7,(3,3):4.4},('back','R'):{(1,3):4.5,(5,3):8.5},('back','L'):{(3,3):10,(5,3):4}}   # and the ones that drip
def strings(panel):
    """overplaid: polylines (N,2) and beads (x,y,r). The lines tie every heart to the tips around it, then go slack"""
    S=[];B=[]
    for side in 'RL':
        cols=[column(panel,side,k) for k in range(4)]; sgn=cols[0][1]; T={}
        for k in range(4):
            for r,(a,b,m,w) in enumerate(cols[k][2][0][:5]): T[k,r]=(a,b,m)
        def node(c,r):
            x=CX+sgn*c*W/2
            if c%2: q=T.get(((c-1)//2,r)); return q and (x,q[0]+(q[1]-q[0])*(.5+.30*q[2]),q[2])
            q=[T[k,r] for k in (c//2-1,c//2) if (k,r) in T]; e=[T[k,r-1] for k in (c//2-1,c//2) if (k,r-1) in T]
            if q: return x,np.mean([v[0] for v in q]),np.mean([v[2] for v in q])
            if e: return x,np.mean([v[1] for v in e]),1
        for c in range(1,8,2):
            for r in range(4):
                n=node(c,r)
                if not n: continue
                for d in (-1,1):
                    if c+d>6: continue
                    for up in (1,0):
                        o=node(c+d,r+1-up)
                        if not o or (r==3 and not up): continue
                        if up and (c,r) in SNAP[panel,side]:                       # let go: hangs from its last knot, end curling
                            t=np.linspace(0,1,80); l=12+5*np.sin(c*3.1+d*1.3+(side=='L')); S.append(np.stack([o[0]+(n[0]-o[0])*(.30*t-.18*t**3)+.5*np.sin(t*7+c)*t**2,o[1]+l*t],1)); B.append((S[-1][-1,0],S[-1][-1,1]-.2,.40,.2)); continue
                        a,b=(o,n) if up else (n,o); m=max(a[2],b[2]) if up else n[2]; t=np.linspace(0,1,80)
                        sag=(m**1.5)*(7.5 if up else 5.5)*(1+.35*np.sin(c*2.3+r*1.7+d+(side=='L')*2)); y=a[1]+(b[1]-a[1])*t+sag*4*t*(1-t)*(1-.25*(2*t-1)); x=a[0]+(b[0]-a[0])*(t+.10*m*np.sin(2*np.pi*t))
                        x=x+np.clip((y-52)/50,0,1)**1.4*.6*np.sin(y/11+c); S.append(np.stack([x,y],1))
                        if up and d==1 and m>.3 and (c,r) in RUN[panel,side]: B.append((n[0]+(x[-1] if a is o else 0)-n[0] if a is o else n[0],n[1]-.3,.46,RUN[panel,side][c,r]))
    return S,B
