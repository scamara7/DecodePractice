import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, functools
G='cotton-shorts'
META=dict(id='cotton-shorts-06', garment=G, hour='06', name='Lane 4', hero='front', lead=2, crop=('front',50,28),
  line='A running track that bends round your body. You are in lane 4, the one they save for the favourite.',
  story='Eight lanes come round the hip in one continuous bend, back to front, and meet again at both side seams. The rubber is drawn granule by granule, the paint is worn where the spikes land, and at the back, in lane 4, somebody has stuck down a strip of tape for the relay and written GO on it.',
  technique='All-over sublimation-soft reactive print on heavy cotton twill, cut to match at both side seams; the 4 and lane lines over-printed in matte high-density ink.',
  print='All-over, front and back, waistband left plain. The 4 stands 45 cm tall on the wearer\'s left leg and runs off the hem.',
  colors=[dict(lat='66N',name='Frost on the Bend',garment='#a9c7d4',swatch=['#16294a','#a9c7d4','#ff5a36'],zones={'waistband':'#16294a'},cord='#ffffff',base='#a9c7d4',dark='#7399ac',light='#d6e8ee',paint='#16294a',mark='#ff5a36',mark2='#ffffff',ghost='#5d7f97'),
          dict(lat='23N',name='Desert Meet',garment='#d79a3c',swatch=['#fff4dc','#d79a3c','#1d5c63'],zones={'waistband':'#5b2f14'},cord='#fff4dc',base='#d79a3c',dark='#a4681f',light='#efc278',paint='#fff4dc',mark='#1d5c63',mark2='#5b2f14',ghost='#eec98a'),
          dict(lat='0',name='Fresh Brick',garment='#c4361f',swatch=['#fff6ea','#c4361f','#ffc629'],zones={'waistband':'#7e1a12'},cord='#fff6ea',base='#c4361f',dark='#8e2013',light='#e66a4a',paint='#fff6ea',mark='#ffc629',mark2='#2b67c9',ghost='#dc7f66'),
          dict(lat='23S',name='Second Division',garment='#394a2d',swatch=['#f0e3c2','#394a2d','#e0762c'],zones={'waistband':'#22331f'},cord='#f0e3c2',base='#394a2d',dark='#202c19',light='#647848',paint='#f0e3c2',mark='#e0762c',mark2='#e8c04a',ghost='#7f9270'),
          dict(lat='66S',name='Cinder',garment='#1b1b1d',swatch=['#eeece4','#1b1b1d','#e5341f'],zones={'waistband':'#0c0c0d'},cord='#eeece4',base='#18181a',dark='#070708',light='#434241',paint='#eeece4',mark='#e5341f',mark2='#8a8a88',ghost='#5a5957',cinder=1)])
YC,R0,LW,LN=112.,59.5,9.55,.52                                 # the bend: centre 112 cm down the wearer's left side seam; inner kerb radius; lane; painted line
TS,TP=24.,80
@functools.lru_cache(1)
def rubber():
    """24 cm of poured rubber crumb, periodic: height, light, and one random number per granule"""
    f=HERE+'/cache/rubber.npz'
    if os.path.exists(f): z=np.load(f); return [z[k].astype(np.float32)/255 for k in 'hln']
    from scipy.spatial import cKDTree
    r=rng(4); n=int((TS/.17)**2); p=r.random((n,2))*TS
    for _ in range(2):                                       # push apart, so crumbs pack instead of clumping
        d,i=cKDTree(p,boxsize=TS).query(p,k=4); v=p[:,None]-p[i[:,1:]]; v-=TS*np.round(v/TS); p=(p+(v/np.maximum(d[:,1:,None],1e-3)*np.clip(.15-d[:,1:,None],0,1)).sum(1)*.5)%TS
    N=int(TS*TP); g=(np.arange(N)+.5)/TP; X,Y=np.meshgrid(g,g); w=.018; q=np.stack([X.ravel(),Y.ravel()],1); D,I=cKDTree(p,boxsize=TS).query(q,k=2); q1=q-p[I[:,0]]; q1-=TS*np.round(q1/TS)
    R=r.random(n); tilt=r.normal(0,.5,(n,2)); h=np.clip((D[:,1]-D[:,0])/.07,0,1)**.6*(.55+.45*R[I[:,0]])+(q1*tilt[I[:,0]]).sum(1)*1.6; h=h.reshape(N,N).astype(np.float32); h=cv2.GaussianBlur(h,(0,0),1.3,borderType=cv2.BORDER_WRAP) if False else blur(h,1.3)
    gy,gx=np.gradient(h*5.); L=(.5*gx+.6*gy+.62)/np.sqrt(gx*gx+gy*gy+1); h=(h-h.min())/(h.max()-h.min()); L=np.clip(L*.62+.12,0,1); nn=r.random(n)[I[:,0]].reshape(N,N)
    o=[(a*255).astype(np.uint8) for a in (h,L,nn)]; np.savez_compressed(f,h=o[0],l=o[1],n=o[2]); return [a.astype(np.float32)/255 for a in o]
@functools.lru_cache(4)
def tile(pp):
    k=int(round(TS*pp)); return [cv2.resize(a,(k,k),interpolation=cv2.INTER_AREA if pp<TP else cv2.INTER_CUBIC) for a in rubber()]
def spread(a,W,H,ox): k=a.shape[0]; return a[np.arange(H)%k][:,(np.arange(W)+ox)%k]
OPEN4='M21 0 L47 0 L25 56 L51 56 L51 24 L77 24 L77 56 L98 56 L98 79 L77 79 L77 135 L51 135 L51 79 L-6 79 L-6 62Z'
def number(W,H,pp,x,y,k,rot):
    """an open-topped 4, cut from sheet and rolled on: nobody mistakes it for an A at eighty metres"""
    return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W/pp:.4f} {H/pp:.4f}"><g transform="translate({x} {y}) rotate({rot}) scale({k}) translate(-49 -67)"><path d="{OPEN4}" fill="#fff" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></g></svg>',W,H)[...,3]
def small(t,W,H,pp,cx,cy,h,rot):
    from atelier import lettering as L
    o=L.outline(t,'Saira Extra Condensed',800,h*1.4); b=o.geom.bounds; p=''
    for q in (o.geom.geoms if hasattr(o.geom,'geoms') else [o.geom]):
        for c in [q.exterior,*q.interiors]: p+='M'+' L'.join(f'{a:.3f} {e:.3f}' for a,e in list(c.coords)[:-1])+'Z'
    k=h/(b[3]-b[1]); return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W/pp:.4f} {H/pp:.4f}"><g transform="translate({cx} {cy}) rotate({rot}) scale({k*1.25} {k}) translate({-(b[0]+b[2])/2} {-(b[1]+b[3])/2})"><path d="{p}" fill="#fff" fill-rule="evenodd"/></g></svg>',W,H)[...,3]
def at(panel,a,r):
    """bend coordinates (degrees round from the left side seam, radius) to cm on a panel, plus the angle a figure stands at"""
    t=math.radians(a); X=r*math.sin(t); y=YC-r*math.cos(t); return (X+80.05,y,a) if panel=='front' else (X+1.0,y,a)
@functools.lru_cache(4)
def drawing(panel,pp):
    """all masks, colourless: paint, accent paint, second accent, ghost paint, spike holes, light"""
    W,H=st.size(G,panel,pp); x=(np.arange(W,dtype=np.float32)+.5)/pp; y=((np.arange(H,dtype=np.float32)+.5)/pp)[:,None]; X=(x-80.05 if panel=='front' else x-1.0)[None]; q=min(pp,20.); w2,h2=int(W*q/pp),int(H*q/pp)
    nz=lambda s,sd,o=3:cv2.resize(noise(w2,h2,s*q,sd+(0 if panel=='front' else 50),o),(W,H),interpolation=cv2.INTER_CUBIC)
    r=np.sqrt(X*X+(y-YC)**2); wb=(nz(2.2,3)-.5)*.10; r=r+wb; e=max(.5/pp,.012); band=lambda c,w:smoothstep(w/2+e,w/2-e,np.abs(r-c)); A=np.degrees(np.arctan2(X,YC-y))
    P=np.zeros((H,W),np.float32); Gh=np.zeros((H,W),np.float32)
    for i in range(9): c=R0+i*LW; P=np.maximum(P,band(c,LN if i else .8)); Gh=np.maximum(Gh,band(c+.62+.25*math.sin(i*2.3),LN*.8)*smoothstep(.45,.62,nz(6,31+i,2)))
    keep=np.zeros((H,W),np.float32); M1=np.zeros((H,W),np.float32); M2=M1.copy(); lane=lambda i:R0+(i-.5)*LW; arc=lambda a,w,i,k=1.:smoothstep(w/2+e,w/2-e,np.abs((A-a)*math.pi/180*lane(i)))*smoothstep(LW/2*k-LN/2+e,LW/2*k-LN/2-e,np.abs(r-lane(i)))
    if panel=='front':
        f=number(W,H,pp,61.9,33.2,.335,-7); gap=smoothstep(.75*pp+1,.75*pp-1,cv2.distanceTransform((f<.5).astype(np.uint8),cv2.DIST_L2,5)); P=np.maximum(P*(1-gap),f); Gh*=1-gap
        for i,a in ((5,-37.),(6,-41.2),(7,-45.4),(8,-49.6)):          # hurdle marks: short ticks that sit on the line
            c=R0+(i-1)*LW; tk=smoothstep(.36+e,.36-e,np.abs((A-a)*math.pi/180*c)); M1=np.maximum(M1,tk*smoothstep(1.35+e,1.35-e,np.abs(r-c)))
    else:
        for i in range(1,9):                                 # the stagger: every lane starts a little further round
            a=9.+i*6.4; P=np.maximum(P,arc(a,LN,i)); bx,by,rt=at('back',a-3.5*85/lane(i)*1.05,lane(i)); nm=small(str(i),W,H,pp,bx,by,5.8,rt-90); P=np.maximum(P,nm); keep=np.maximum(keep,nm)
        for i in (3,):                                     # change-over triangles, point first
            bx,by,rt=at('back',9.+i*6.4+9.8,lane(i)); M1=np.maximum(M1,svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W/pp:.4f} {H/pp:.4f}"><path transform="translate({bx} {by}) rotate({rt})" d="M-1.7 -1.6 L2.1 0 L-1.7 1.6Z" fill="#fff"/></svg>',W,H)[...,3])
    # spikes: seven holes to a shoe, two shoes to a stride, mostly where the favourite runs
    S=np.zeros((H,W),np.float32); rr=rng(77); foot=[(-.9,.1),(.9,.2),(-1.05,1.7),(1.05,1.75),(-.55,3.1),(.6,3.2),(0,4.2)]; pts=[]
    for i in range(1,9):
        for k in range({4:7,5:3,3:3}.get(i,2)):
            a=rr.uniform(-62,62) if i!=4 else -58+k*17+rr.uniform(-2,2); lr=lane(i)+rr.uniform(-2.2,2.2); tw=rr.uniform(-.25,.25); dep=rr.uniform(.5,1)
            for u,v in foot: pts.append((a+math.degrees((v*math.cos(tw)-u*math.sin(tw))*.8/lr)*-1,lr+(u*math.cos(tw)+v*math.sin(tw))*.8,dep*rr.uniform(.7,1)))
    for a,rad,k in pts:
        bx,by,_=at(panel,a,rad); 
        if not(-1<bx<W/pp+1 and -1<by<H/pp+1): continue
        z=.17; x0,x1,y0,y1=int((bx-.4)*pp),int((bx+.4)*pp)+1,int((by-.4)*pp),int((by+.4)*pp)+1; x0,y0=max(x0,0),max(y0,0); s=S[y0:y1,x0:x1]
        if s.size: yy,xx=np.mgrid[y0:y0+s.shape[0],x0:x0+s.shape[1]]; dd=np.hypot((xx+.5)/pp-bx,(yy+.5)/pp-by); np.maximum(s,k*smoothstep(z,z*.45,dd),out=s)
    ld=np.abs(((r-R0)/LW)%1-.5)*2; wear=np.clip((nz(4.5,11)-.44)*1.5+.24*(1-ld)*(np.abs(r-lane(4))<LW*1.2)+(nz(1.1,12)-.5)*.6+(nz(.22,14,2)-.5)*1.1,0,1)*(1-.6*keep); big=nz(9,21,2)-.5; mid=nz(1.5,22)-.5; smear=nz(1,23)-.5
    return dict(P=P,Gh=Gh,M1=M1,M2=M2,S=S,wear=wear,big=big,mid=mid)
@functools.lru_cache(2)
def tag(pp):
    import importlib; K=importlib.import_module('atelier.ink')
    q=max(pp,24.); hw=K.handwriting('GO',2.0,'marker',seed=5,x=0,y=0); s=K.fit(hw,9.6,3.8,.62); t=K.tape(9.6,3.8,q,'athletic',shadow=0,seed=4); m=K.marker(s,9.6,3.8,q,.42,'#15161a',seed=3); o=int(round((t.shape[1]-m.shape[1])/2)); over(t,m,o,int(round((t.shape[0]-m.shape[0])/2))); return t if q==pp else resize(t,int(t.shape[1]*pp/q),int(t.shape[0]*pp/q))
def art(panel,c,pp):
    d=drawing(panel,pp); W,H=st.size(G,panel,pp); h,l,n=[spread(a,W,H,0 if panel=='front' else int(7.3*pp)) for a in tile(pp)]; cl=lambda k:hex2rgb(c[k])**2.2; cin=c.get('cinder')
    t=np.clip((l-.5)*(1.5 if not cin else 1.9)+.5+(n-.5)*(.34 if not cin else .7),0,1); fl=smoothstep(.93,.97,n); B,D,Lt=cl('base'),cl('dark'),cl('light')
    im=B*(1-np.abs(t-.5)[...,None]*2)+np.where(t[...,None]<.5,D,Lt)*(np.abs(t-.5)[...,None]*2); im=im*(1-.55*fl[...,None])+Lt*.55*fl[...,None]; im*=(1+.26*d['big']+.20*d['mid'])[...,None]
    def lay(M,col,wear,k=1.):
        nonlocal im
        e_=max(.035*pp,.01); cov=smoothstep(.5-.18*min(1,pp/40)-.2*(pp<40),.5+.18*min(1,pp/40)+.2*(pp<40),blur(M,e_*.8)+(h-.55)*.42*min(1,pp/40)); cov=np.maximum(cov,.10*blur(M,.16*pp)*(h>.6)*(pp>=24))*smoothstep(-.10,.22,1.02-wear*.95-(1-h)*.62)*k; cc=cl(col)*(.80+.38*l)[...,None]; im=im*(1-cov[...,None])+cc*cov[...,None]
    lay(d['P'],'paint',d['wear']*.92); lay(d['M1'],'mark',d['wear']*.7); lay(d['M2'],'mark2',d['wear']*.7)
    S=d['S'][...,None]; im=im*(1-.9*S)+D*.15*S*.9
    out=np.empty((H,W,4),np.float32); out[...,:3]=np.clip(im,0,1)**(1/2.2); out[...,3]=1
    if panel=='back':
        x,y,a=at('back',9.+4*6.4+9.4,R0+3.5*LW); tp=tag(pp); s=np.pad(tp[...,3],int(pp)); z=ink(blur(s,.12*pp),'#000000',.42); place(out,z,(x+.10)*pp,(y+.14)*pp,rot=-(a-90)); place(out,tp,x*pp,y*pp,rot=-(a-90))
    wb=st.zone(G,panel,'waistband',pp); out[...,3]*=1-np.clip(wb,0,1); return out
