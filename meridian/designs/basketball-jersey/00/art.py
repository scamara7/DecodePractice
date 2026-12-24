import sys,os; sys.path[:0]=[(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()),os.path.dirname(os.path.abspath(__file__))]
import functools, math
from atelier import *
from atelier import brand, lettering as L, light as Lt
import studio as st, sun
import shapely
G='basketball-jersey'; R=16.2; BC=(32.,42.6)
F16=np.float16; f32=lambda a:a.astype(np.float32)
def big(a,W,H): return cv2.resize(f32(a),(W,H),interpolation=cv2.INTER_CUBIC)
def cached(key,pp,make):
    """heavy neutral passes are solved once at the working resolution (never above 36 px/cm: plasma has no harder edge than that) and enlarged for print"""
    q=min(pp,36); q=36 if pp>24 else (24 if pp>16 else 16); f=f'{sun.C}/{key}_{q}.npz'
    if not os.path.exists(f): np.savez(f,**{k:v.astype(F16) for k,v in make(q).items()})
    return dict(np.load(f))
def size_cm(p): s=st.spec(G)['canvas'][p]; return s['w'],s['h']
def xy(p,pp): w,h=size_cm(p); W,H=st.size(G,p,pp); return ((np.arange(W)+.5)*w/W)[None].astype(np.float32),((np.arange(H)+.5)*h/H)[:,None].astype(np.float32)
# ------------------------------------------------------------------ front: the ball
STREAM=[(.30,.8,.12),(1.10,1.0,.17),(1.95,1.05,.14),(2.80,1.35,.18),(-2.40,1.2,.15),(-1.55,.8,.13),(-.72,1.25,.17)]
def make_ball(pp):
    w,h=size_cm('front'); X,Y=xy('front',pp); d=(np.hypot(X-BC[0],Y-BC[1])-R).astype(np.float32); t=np.linspace(0,2*np.pi,721)[:-1]; b=np.stack([BC[0]+R*np.sin(t),BC[1]-R*np.cos(t)],1)
    F=sun.solve('ball',[b],w,h,11,R,depth=1.1,step=.9); E,phi=sun.corona('ball',w,h,pp,F,d,7,R,STREAM,fil=1.25,base=.03,decay=(2.7,5.2)); return dict(E=E,phi=phi)
# ------------------------------------------------------------------ back: twelve, drawn as a hole in the sun
NH=31.; NC=(32.,37.5)
@functools.lru_cache(None)
def twelve():
    s=8.2; one=shapely.Polygon([(9.2,0),(16.2,0),(16.2,36),(7.6,36),(7.6,10.9),(0,14.6),(0,6.2)])
    t=np.radians(np.linspace(188,398,90)); c=(11.2,11.); r=11-s/2; arc=[(c[0]+r*math.cos(a),c[1]+r*math.sin(a)) for a in t]; arc=[(arc[0][0],arc[0][1]+1.2)]+arc
    A=np.array(arc[-1]); hx=s*.75
    for _ in range(20): dy=36-s-A[1]; hx=s/2*math.hypot(A[0]-hx,dy)/dy
    B=np.array([hx,36-s]); two=shapely.LineString(arc+[tuple(B+(B-A)*.4)]).buffer(s/2,cap_style=2,join_style=2,mitre_limit=6).union(shapely.box(0,36-s,22.6,36)).intersection(shapely.box(0,0,23,36)); two=shapely.Polygon((two if two.geom_type=='Polygon' else max(two.geoms,key=lambda g:g.area)).exterior)
    k=NH/36; W_=16.2+4.6+22.4; mv=lambda g,x:shapely.affinity.translate(shapely.affinity.scale(shapely.affinity.translate(g,x-W_/2,-18),k,k,origin=(0,0)),*NC); return [mv(one,0),mv(two,16.2+4.6)]
def ndist(pp):
    X,Y=xy('back',pp); W,H=X.shape[1],Y.shape[0]; m=np.zeros((H,W),np.uint8)
    for g in twelve(): cv2.fillPoly(m,[np.round(np.asarray(g.exterior.coords)*pp*256-128).astype(np.int32)],255,cv2.LINE_AA,8)
    m=f32(m)/255; a=cv2.distanceTransform((m<.5).astype(np.uint8),cv2.DIST_L2,5); b=cv2.distanceTransform((m>=.5).astype(np.uint8),cv2.DIST_L2,5); d=np.where(m<.5,a-.5,.5-b); e=(m>.01)&(m<.99); d[e]=.5-m[e]; return (d/pp).astype(np.float32)
def make_twelve(pp):
    w,h=size_cm('back'); d=ndist(pp); B=[np.asarray(g.exterior.coords)[:-1] for g in twelve()]; F=sun.solve('twelve',B,w,h,5,9.,depth=.55,step=.5,gp=8)
    E,phi=sun.corona('twelve',w,h,pp,F,d,12,15.,[(.3,1.1,.13),(1.2,.9,.12),(2.1,1.2,.14),(2.9,.8,.12),(-.6,1.0,.13),(-1.5,1.25,.13),(-2.4,.9,.12)],fil=1.25,base=.045,decay=(1.9,3.4),nbq=2.); return dict(E=E,phi=phi)
def limb(pp):
    """the thin red chromosphere that shows for a second beside the last bead, and two loops standing on it"""
    W,H=st.size(G,'front',pp); w,h=size_cm('front'); X,Y=xy('front',pp); d=np.hypot(X-BC[0],Y-BC[1])-R; th=np.arctan2(X-BC[0],BC[1]-Y); nz=.55+.9*Lt.noise(W,H,.9*pp,5,3); m=np.exp(-np.maximum(d,0)/(.075*nz))*np.exp(-(th/.62)**4)*.9
    o=[(BC[0]+R*math.sin(a),BC[1]-R*math.cos(a),math.sin(a),-math.cos(a)) for a in np.radians([31,46,-39])]; q=sun.prominences(w,h,pp,o,4,R,.72); return np.maximum(m,cv2.resize(q,(W,H)) if q.shape!=(H,W) else q).astype(np.float32)
# ------------------------------------------------------------------ light to ink
def plasma(E,phi,c,gain=1.):
    e=(E*gain)**1.6*c.get('gain',4.4); k=smoothstep(.12,1.1,e)[...,None]; return e[...,None]*(Lt.lin(c['tint'])*(1-k)+Lt.lin(c['color'])*k)
def diamond(X,Y,c):
    """the last bead of sun, at twelve o'clock"""
    dx,dy=X-BC[0],Y-(BC[1]-R*1.012); d=np.hypot(dx,dy); th=np.arctan2(dy,dx); sp=np.zeros_like(d)
    for j in range(6): sp+=np.exp(-np.abs(np.sin(th-math.pi/2-j*math.pi/6))*d/.045)*(1. if j==0 else .5 if j==3 else .16)*smoothstep(.2,-1.6,dy)
    return 22*np.exp(-(d/1.15)**2)+2.2*np.exp(-(d/2.5)**2)+1.3/(d*d*.55+1.2)*np.exp(-d/7.5)+1.5*sp*np.exp(-d/3.6)
def solidify(img,cloth,k=3.):
    """same picture on the same cloth, carried by more ink: long fades then look alike on screen, on the garment and in print"""
    b=hex2rgb(cloth); a=img[...,3:]; r=img[...,:3]*a+b*(1-a); a2=1-(1-np.clip(a,0,1))**k; return np.dstack([np.clip((r-b*(1-a2))/np.maximum(a2,1e-4),0,1),a2]).astype(np.float32)
def film_negative(E,cloth,deep,k=1.):
    b=hex2rgb(cloth); d=hex2rgb(deep); T=np.exp(-E*k)**.85; Rr=d+(b-d)*T; a=np.clip(((b-Rr)/(b-d+1e-6)).max(-1),0,1); a[a<.004]=0; return np.dstack([np.clip((Rr-b*(1-a[...,None]))/np.maximum(a,1e-4)[...,None],0,1),a]).astype(np.float32)
def finish(img,panel,pp): img[...,3]*=1-smoothstep(.34,.66,cv2.GaussianBlur(st.zone(G,panel,'trim',pp),(0,0),max(.6,.16*pp))); return np.clip(img,0,1)                 # ribs stay clean
META=dict(id='basketball-jersey-00', garment=G, hour='00', name='Totality', line='A total eclipse of the sun, and the moon is a basketball.',
  story='The one night that falls in the middle of the day. The ball covers the sun exactly, the last bead of daylight breaks over the top edge, and the corona streams away along field lines worked out for that shape. Turn around and the number does the same thing: the light has to bend around a 12. Two of the five are printed as negatives, the way observatories kept their eclipse plates.',
  technique='Edge-to-edge sublimation on the cut panels of a polyester mesh, so nothing sits on top of the cloth and the light runs off every side. Neck and arm binding dyed to match, sewn on after.',
  print='All over, front and back, edge to edge. Front: ball 32.4 cm across, centered, top edge 8 cm below the V. Back: number 31 cm tall, top edge 15.4 cm below the collar.', colors=[
    dict(lat='66N', name='Glass Plate', garment='#e6e8e5', trim='#15171d', swatch=['#0b0e18','#5a6a86'], neg='#07090f', color='#ffffff', tint='#ffd9a4', gain=13., ball=('ghost','#2a3140')),
    dict(lat='23N', name='Hardwood', garment='#d9a55c', trim='#1a0906', swatch=['#1a0906','#7a2a12'], neg='#1c0704', color='#ffffff', tint='#7fd0ff', gain=13., ball=('#0a0504','#c89a78'), rimc='#c8641e'),
    dict(lat='0', name='Red Shift', garment='#b30d1c', trim='#0c0909', swatch=['#ffffff','#0c0909'], color='#ffffff', tint='#ff9a86', ball=('#070505','#c8b4b0')),
    dict(lat='23S', name='Copper Hour', garment='#341629', trim='#1c0b16', swatch=['#ff8a5a','#ffe6d6'], color='#ffe9da', tint='#ff7a4e', prom='#ff4a3a', ball=('#0a0509','#e0a090')),
    dict(lat='66S', name='Totality', garment='#08090c', swatch=['#f2f6ff','#ff3b66'], color='#f4f7ff', tint='#aebfec', prom='#ff2f5e', ball=('#030406','#a8bcf0'))])
def art(panel,c,pp):
    W,H=st.size(G,panel,pp); q=cached('ball' if panel=='front' else 'twelve',pp,make_ball if panel=='front' else make_twelve); E,phi=big(q['E'],W,H),big(q['phi'],W,H); X,Y=xy(panel,pp); d=(np.hypot(X-BC[0],Y-BC[1])-R).astype(np.float32) if panel=='front' else ndist(pp)
    out=np.clip(d*pp+.5,0,1); E=np.maximum(E,0)*out; I=plasma(E,phi,c); 
    if panel=='front': S=diamond(X,Y,c).astype(np.float32); I+=(S*out)[...,None]*Lt.lin(c['color'])
    if c.get('prom') and panel=='front': m=np.clip(limb(pp)*out*1.5,0,.96)[...,None]; I=I*(1-m)+m*Lt.lin(c['prom'])*1.9
    img=film_negative(I,c['garment'],c['neg']) if c.get('neg') else Lt.emit(I,c['garment'])
    img=solidify(img,c['garment'])
    if panel=='front' and c.get('ball'):
        B=sun.ball(); n=B['earth'].shape[0]; x0=(BC[0]-R*1.004)*pp; s=2*R*1.004*pp/n; M=np.float32([[s,0,x0+s/2-.5],[0,s,(BC[1]-R*1.004)*pp+s/2-.5]]); g=lambda k:np.maximum(cv2.warpAffine(cv2.resize(f32(B[k]),None,fx=min(1,s),fy=min(1,s),interpolation=cv2.INTER_AREA) if s<1 else f32(B[k]),M if s>=1 else np.float32([[1,0,x0],[0,1,(BC[1]-R*1.004)*pp]]),(W,H),flags=cv2.INTER_LINEAR if s<1 else cv2.INTER_CUBIC),0)
        if c['ball'][0]=='ghost':                                       # on the glass plate the ball is the only thing left white
            dk=np.clip((.30+.95*(1-np.clip(g('earth')*1.05,0,1))*(.55+.9*np.clip(1-g('earth'),0,1)))*.52-g('spec')*.5+g('rim')*.05,0,.85); dk=np.maximum(dk,.0)*(1-.9*np.clip(g('top')*2.2,0,1)); return finish(over(img,np.dstack([np.broadcast_to(hex2rgb(c['ball'][1]),(H,W,3)),dk*(1-out)]).astype(np.float32)),panel,pp)
        es=Lt.lin(c['ball'][1]); cc=Lt.lin(c['color']); lit=(g('earth')*.020+g('spec')*.055)[...,None]*es*c.get('earth',1.)+(g('rim')*.055)[...,None]*Lt.lin(c.get('rimc',c['tint']))+(g('top')*.16)[...,None]*cc+((S*(1-out))*.40)[...,None]*cc+Lt.lin(c['ball'][0])
        img=over(img,np.dstack([np.clip(1-np.exp(-lit),0,1)**.4545,1-out]).astype(np.float32))
    return finish(img,panel,pp)
