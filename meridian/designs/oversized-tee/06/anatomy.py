"""The back, layer by layer. x = cm from the spine (right side of the canvas), y = cm on the back canvas. Mirrored for the left."""
from burin import *
CX,W,H=52.,104.,82.
# --- skeleton of tone: where the body is, before any muscle is laid on it
def torso(x,y):
    ax=np.abs(x); z=10-8.5*(ax/31)**2.7
    fur=np.interp(y,[4,12,24,36,50,60,70],[.5,.9,1.3,1.9,2.1,1.5,1.0]); z-=fur*np.exp(-(ax/2.0)**2)
    z+=1.5*np.exp(-((ax-14)/7.5)**2-((y-22)/8.5)**2)                                        # shoulder blade
    z+=1.5*np.exp(-((ax-4.6)/2.5)**2)*np.interp(y,[30,40,54,64],[0,1,1,.2])                   # erectors
    z-=1.2*smoothstep(44,58,y)*(ax/18)**2; return z
A0,A1=np.array([24.,12.8]),np.array([44.5,38.]); AD=(A1-A0)/np.linalg.norm(A1-A0)
def arm(x,y):
    ax=np.abs(x); d=(ax-A0[0])*AD[1]-(y-A0[1])*AD[0]; return 1.5+8*np.sqrt(np.clip(1-(d/10.2)**2,0,1))-.05*np.clip((ax-A0[0]),0,40)
def base(x,y): t=smoothstep(21,31,np.abs(x)); return torso(x,y)*(1-t)+arm(x,y)*t
# name, layer, bulge cm, guides(origin -> insertion), options
# tend=(a,b): tendon length in v at origin and insertion; bun=bundle width; edge=(pow) roundness; v profile
M=[]
def add(name, layer, h, guides, tend=(0,0), bun=1.15, amp=.085, vb=(.35,.35), ub=.5, tone=0, pitch=.15, fade=None, contour=(1,1,0,0), under=0, heads=(), hamp=0): M.append(dict(heads=heads,hamp=hamp,name=name,layer=layer,h=h,g=guides,tend=tend,bun=bun,amp=amp,vb=vb,ub=ub,tone=tone,pitch=pitch,fade=fade,contour=contour,under=under))
# deep plane: ribs, blade and humerus in shadow, seen only through the gaps
add('deep',-3,.0,[[(-.1,10),(12,12)],[(-.1,16),(24,15)],[(-.1,24),(27,24)],[(-.1,33),(28,33)],[(-.1,44),(21,44)],[(-.1,52),(15.8,52)],[(-.1,60),(15.5,60)]],bun=2,amp=0,ub=3,tone=-.42,contour=(0,0,0,0),pitch=.16)
add('tendo tricipitis',0,.5,[[(33,21),(43,29),(54,40)],[(30,24),(39.6,33.6),(49.5,45)],[(27,27),(33.6,37.4),(42,48)]],bun=3,amp=.02,tone=.12,contour=(0,0,0,0))
add('rhomboideus',1,.7,[[(3,16),(7,18.0),(12,20.4)],[(2.4,22),(7,24.2),(13,26.6)],[(1.6,27.6),(7,30.0),(14,33)]],bun=1.0)
add('gluteus medius',0,1.7,[[(4.6,58.6),(7.5,64),(12,73)],[(8.5,57.0),(12,63),(15.4,73)],[(12.2,55.8),(15.8,61.6),(18.4,73)],[(14.4,56.4),(18.0,62.5),(20.6,72)]],tone=.06,fade=(61,70.5),bun=1.3,contour=(0,1,1,0))
add('gluteus maximus',1,1.8,[[(4.4,57.4),(9,63),(16.2,72)],[(2.6,60),(6.5,66.5),(12.6,75)],[(1.2,63.5),(3.6,69.5),(8.5,78)],[(.6,66),(1.4,71),(3.4,79)]],tone=.06,fade=(61,70.5),bun=1.4,contour=(1,0,0,0))
add('obliquus externus',1,1.3,[[(11.4,52.5),(11.2,55.4),(11.8,58.4)],[(15.5,49),(13.9,54),(14.4,59)],[(20,45.5),(16.4,53),(16.4,60)],[(24.6,42.5),(19.4,50.8),(17.0,56.2),(18.0,61.5)]],tend=(0,.12),bun=1.15,contour=(0,1,0,0))
add('fascia',2,.10,[[(3.0,33.5),(1.6,35.8),(.35,38)],[(5.6,43),(3.0,45),(.35,46.6)],[(8.6,50.4),(4.4,52.4),(.35,53.8)],[(12.8,56.6),(6.4,59.4),(.35,62)],[(9.4,58.8),(5.2,62.8),(.35,67.5)]],bun=1.6,amp=.02,ub=3,tone=.17,pitch=.17,contour=(0,0,0,0),fade=(61,68))
add('triceps long',6,2.3,[[(28.4,20.6),(33.4,27.0),(40.8,34.6),(45.0,39)],[(26.4,22.4),(30.9,30.6),(37.0,37.4),(42,43)],[(24.4,24.4),(27.9,33.0),(33.0,39.6),(39,46.0)]],bun=1.3,contour=(1,1,0,0),heads=(.55,),hamp=.35)
add('triceps lateral',3,2.0,[[(36.0,23.2),(42.4,26.4),(48.4,31.4),(54.0,37.5)],[(33,24.2),(39.4,28.9),(44.8,33.4),(50,39.5)],[(30.0,24.4),(35.8,29.6),(40.9,34.0),(46.2,40.0)]],bun=1.3,contour=(1,1,0,0))
add('brachialis',1,1.0,[[(37.0,21.6),(43.6,24.6),(50,29.4),(56,35)],[(35.4,25.0),(42.2,27.6),(47.6,32.2),(53,38)]],bun=1.2,contour=(1,0,0,0))
add('teres major',4,2.2,[[(12.6,28.0),(19,27.4),(27.2,25.2)],[(11.8,30.8),(19,31.0),(27.8,28.6)],[(12.6,33.8),(20,34.4),(28.6,31.6)]],tend=(.08,0),bun=1.05,ub=.5)
add('teres minor',7,1.3,[[(13.4,26.6),(19.6,24.8),(27,22.2)],[(14.0,29.0),(20.2,27.4),(27.4,24.8)]],tend=(.06,.08),bun=1.0)
add('infraspinatus',8,2.0,[[(9.4,15.0),(16,17.0),(26,20.2)],[(8.7,19.4),(16,20.4),(26.4,21.6)],[(9.2,23.8),(16.6,23.4),(26.8,22.6)],[(11.4,29.4),(17.2,26.6),(27,23.4)]],tend=(.05,.1),bun=1.15,heads=(.45,),hamp=.45)
add('latissimus',5,2.5,[[(1.0,30.2),(8,30.4),(14.2,31.6),(21,33.2),(27.4,31.0)],[(2.0,35.4),(8.6,34.8),(16,35.0),(22.8,35.5),(28.0,31.7)],[(4.0,40.2),(10.4,38.4),(18,38.0),(24.4,37.3),(28.5,32.4)],[(6.0,45.0),(12.6,42.6),(20,40.9),(26,38.6),(28.9,32.9)],[(8.6,50.2),(14.4,46.6),(21.4,43.1),(27.2,39.5),(29.2,33.2)],[(12.4,56.6),(16.8,51.2),(22.6,45.4),(28.0,40.0),(29.5,33.5)]],tend=(.10,.02),contour=(1,1,1,0),bun=1.3,amp=.11,ub=.6,heads=(.3,.55,.8),hamp=.28)
add('deltoideus',9,2.5,[[(19.4,7.7),(26.2,8.7),(32.4,12.9),(36.2,19),(37.0,26.0)],[(17.6,9.7),(25.4,11.5),(31.8,16.3),(35.8,21.6),(36.7,26.6)],[(16.6,11.6),(23.2,13.8),(29.9,18.8),(34.8,23.7),(36.3,27.2)],[(13.6,13.4),(20,16.4),(27.4,21.0),(33.1,25.0),(35.9,27.6)],[(10.2,15.5),(16.6,19.8),(24.8,24.4),(31.4,26.9),(35.4,28.0)]],tend=(.05,.10),bun=1.25,amp=.12,ub=.5,vb=(.3,.45),heads=(.27,.62),hamp=.75)
add('spina',10,.55,[[(8.6,14.9),(13.6,12.1),(18.6,9.5),(22.4,7.8)],[(9.8,16.5),(14.6,13.8),(19.6,11.0),(23.6,9.2)]],tone=.42,amp=.0,bun=4,pitch=.12)
add('trapezius',11,1.9,[[(4.6,-4),(8.4,.4),(14.2,4.4),(21.4,7.8)],[(1.6,1.4),(8,5.6),(15,8.2),(21.6,8.7)],[(.3,7.4),(7,9.1),(13.6,10.3),(18.2,10.6)],[(.3,11.4),(5,12.0),(9.8,12.5),(13.6,12.8)],[(.3,15.4),(3.9,15.0),(7.6,14.7),(10.4,14.5)],[(.3,20.6),(3.4,18.8),(6.9,16.8),(9.4,15.2)],[(.3,28.4),(3.2,24.2),(6.8,19.2),(9.2,15.7)],[(.3,39.6),(3.3,32.6),(7.0,23.4),(9.3,16.3)]],tend=(.07,.07),bun=1.35,amp=.10,ub=.6,heads=(.30,.58),hamp=.40)
def meridianus():
    """the twelve-bellied muscle that is ours. returns outline half width as a function of y"""
    y=np.linspace(5.4,68.5,700); t=(y-9)/(60-9); w=.30+1.02*np.sin(np.clip(t,0,1)*np.pi)**.55*((t>0)&(t<1)); w=w*np.interp(y,[60,68.5],[1,.12]); return y,w
def build():
    r=rng(12); S=[]; info=[]
    for m in sorted(M,key=lambda m:m['layer']):
        for side in (1,-1):
            r=rng(1000+M.index(m)*7+(side>0)); G=m['g']
            P=loft(G); nv,nu=P.shape[:2]; u=np.linspace(0,1,nu); v=np.linspace(0,1,nv)[:,None]
            wid=np.linalg.norm(np.diff(P,axis=1),axis=2).sum(1); L=np.linalg.norm(np.diff(P,axis=0),axis=2).sum(0).mean(); wmax=np.percentile(wid,85)
            e=fascicles(wmax,r,m['bun']); wob=(noise(nu,nv,nu/5,int(r.integers(1e6)),2)-.5)*.022*8/max(wmax,3)
            uu=np.clip(u[None]+wob,0,1); hp,bi,q=hump(uu,e); jag=r.uniform(-1,1,len(e)+2)
            t0=m['tend'][0]*(1+.9*jag[bi]+1.2*(np.abs(q-.5)*2)**2*0+.8*(1-np.abs(2*q-1))); t1=m['tend'][1]*(1+.8*jag[bi+1]+.8*(1-np.abs(2*q-1)))
            ten=np.maximum(1-smoothstep(t0*.7,t0*1.15+1e-4,v),smoothstep(1-t1*1.15-1e-4,1-t1*.7,v)) if max(m['tend'])>0 else np.zeros_like(uu)
            if m['tend'][0]==0 and m['tend'][1]==0: ten[:]=0
            bu=(1-np.abs(2*u-1)**(2.2))**m['ub'] if m['ub']<2 else np.ones(nu); a,b=m['vb']; bv=np.sin(np.clip(v/a/2*1.0+.12,0,.5)*np.pi)*np.sin(np.clip((1-v)/b/2+.12,0,.5)*np.pi)
            X,Y=P[...,0],P[...,1]; Z=base(X,Y)+.10*m['layer']+m['h']*bu[None]*bv+m['amp']*(hp-.5)*(1-.85*ten)*np.minimum(1,bv*1.4)*1.6
            if m['heads']:
                hh,_,_=hump(np.clip(u[None]+wob*3,0,1),np.r_[0,m['heads'],1],.75); Z=Z+m['hamp']*(hh-.6)*bv*(1-.5*ten)
            Z=Z+m['amp']*.8*jag[bi]*bv*(1-ten)*hp; X=X*side
            du=np.cumsum(np.r_[0,np.full(nu-1,wmax/(nu-1))])[None]*np.ones((nv,1)); dv=np.r_[np.zeros((1,nu)),np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=2),0)]
            S.append(dict(X=X,Y=Y-H/2,Z=Z,U=du,V=dv)); info.append(dict(m=m,side=side,X=X+CX,Y=Y,Z=Z,ten=ten,V=dv,e=e,wmax=wmax,hp=hp,wob=wob))
    # the fictional one: laid last, on the midline
    y,w=meridianus(); t=np.linspace(-1,1,60)[None]; nk=np.clip((y-9)/(60-9),0,1)*12; cut=np.exp(-((nk-np.round(nk))/.10)**2)*((nk>.5)&(nk<11.5)); w=w*(1-.10*cut)
    X=w[:,None]*t; Y=np.repeat(y[:,None],60,1); Z=torso(X*0+2.5,Y)+.10*13+.95*np.sqrt(np.clip(1-t*t,0,1))*np.minimum(1,w[:,None]/1.0)*(1-.34*cut[:,None])
    S.append(dict(X=X,Y=Y-H/2,Z=Z,U=X,V=Y)); info.append(dict(m=dict(name='meridianus',tone=.05,pitch=.13,fade=None,layer=13,contour=(1,1,0,0)),side=0,X=X+CX,Y=Y,Z=Z,ten=np.repeat((np.maximum(cut*.9,((y<9.6)|(y>59.4))*1.))[:,None],60,1),V=Y,e=None,wmax=2.6))
    return S,info
def buffers(pp=20):
    S,info=build(); F=E.Form(S,W,H,light=(-.55,-.60,.62),ambient=.17,cast=.80,reach_cm=3.2,ao_cm=1.7,rim=.30,bounce=.16); return F.render(pp),info
