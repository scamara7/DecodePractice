"""the 45 cm half-drop repeat: where everything stands"""
import draw as d, numpy as np, re, functools
from atelier import svg, lettering as L
def lett(t,fam,size,x,y,ink,wt=400,tr=0,w=None,out=None):
    o=L.outline(t,fam,wt,size,tracking=tr); g=o.geom; b=g.bounds; k=1 if not w else w/(b[2]-b[0]); cx=(b[0]+b[2])/2; cy=(b[1]+b[3])/2
    p=''
    for q in (g.geoms if hasattr(g,'geoms') else [g]):
        for c in [q.exterior,*q.interiors]: p+='M'+' L'.join(f'{(a-cx)*k+x:.3f} {(e-cy)*k+y:.3f}' for a,e in list(c.coords)[:-1])+'Z'
    s=f' stroke="{{{out[0]}}}" stroke-width="{out[1]}" stroke-linejoin="round" paint-order="stroke"' if out else ''
    return (f'<path d="{p}" fill="{{{out[0]}}}" fill-rule="evenodd"{s}/>' if out else '')+f'<path d="{p}" fill="{{{ink}}}" fill-rule="evenodd"/>'
A1=[(-88,.80),(-116,.92),(-58,.92),(-142,1.0),(-30,1.0),(-164,1.05),(-10,1.05),(172,.98),(12,.96),(146,.78),(36,.78)]
A2=[(-80,.8),(-120,.95),(-45,.95),(-155,1.05),(-16,1.02),(170,.95),(14,.9),(140,.75),(42,.72)]
def road():
    P=[(-14,14.2),(-4,14.6),(8,14.3),(20,14.2),(30,14.8),(36.5,18.5),(38.5,25),(37,31),(39,35.5),(46,37.0),(56,36.9)]
    from scipy.interpolate import CubicSpline
    q=np.array([(-15.5,14.2-0)]+[(a,b) for a,b in P[1:-1]]); 
    return d.cr([(x,y) for x,y in P],close=False)
@functools.lru_cache(1)
def layers():
    rd=road(); lay=[]
    lay.append(d.hill([(-4,35),(3,30.5),(11,31.5),(19,34),(27,38.5),(34,43),(30,51),(18,55),(5,54),(-3,47)],'h1')+d.hill([(22,3),(30,-3),(40,-5),(47,2),(46,10),(38,13.5),(28,13),(22,9)],'h2',6))
    lay.append(d.house(12.2,53.2,.8)+d.house(16.5,51.2,.72,0)+d.house(11.6,49.6,.6,1,-1)+d.cloud(23.5,34.4,7,2,'M'))
    lay.append(d.tf(d.city(),21.8,39.8,.92))
    lay.append(d.P_(rd,None,'K',5.0)+d.P_(rd,None,'M',4.5)+d.P_(rd,None,'H',4.15)+d.P_(rd,None,'A',.22,'stroke-dasharray="1.5 1.3"'))
    lay.append(d.tower(5.2,53.7,1.0))
    lay.append(d.trunk([(43.6,58),(41.6,49),(38.4,39),(36.6,29)],1.5,.95,30))
    tx=lett('TACOS','Shrikhand',2.3,5.75,-9.2,'W',tr=.12,out=('K',.22)); sh=lett('BACK AT NOON','Oswald',.92,4.9,-3.38,'W',700,.17)
    lay.append(d.taco(26.6,57.4,1,tx,sh))
    lay.append(d.pool(13,24.6,1.0)+d.lounger(3.2,20.4,.9)+d.lounger(8.6,19.9,.9,c='A'))
    beam=d.P_('M20.0 12.7 L2.6 8.8 Q-.4 12.8 2.6 16.7 L20.0 13.7Z','B')
    lay.append(beam+d.coyote(14.6,15.5,1.0,-1)+d.car(19.6,15.4,1.0))
    lay.append(d.fanpalm(25.0,36,15.8,1.15,.9,3)+d.fanpalm(23.2,38,8.2,.95,-1.0,8))
    lay.append(d.crown(36.4,27,11.5,A1,2))
    lay.append(d.stemleaf([(12.4,36),(16.5,33.3),(22,34.8),(27,38.6)],1.5)+d.stemleaf([(18,42),(15.2,46),(14.8,50.5)],1.3,7)+d.bud(24.5,42.6,18,.85)+d.stemleaf([(42.4,12),(44.6,6.6),(43.4,1.2)],.95,7)+d.stemleaf([(42,16),(40.6,20.5),(42.4,25)],.95,7))
    lay.append(d.tf(d.bloom(1.05),19.2,41)+d.tf(d.bloom(.64,seed=5),42.0,14.0,r=25))
    return lay
def tile_svg(ink,view):
    s=''
    for n,l in enumerate(layers()):
        for a in range(-2,4):
            for b in range(-3,4):
                x,y=45*a,22.5*a+45*b
                if x+58<view[0] or x-15>view[0]+view[2] or y+61<view[1] or y-10>view[1]+view[3]: continue
                s+=f'<g transform="translate({x} {y})">{l}</g>'
    s=re.sub(r'\{(\w)\}',lambda m:ink[m[1]],s)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view[0]} {view[1]} {view[2]} {view[3]}"><rect x="{view[0]}" y="{view[1]}" width="{view[2]}" height="{view[3]}" fill="{ink["G"]}"/>{s}</svg>'
KEYS='GKHDMLWSVUNOBAPC'; IPP=120
def raw():
    """one 45 x 45 repeat as an ink-number map, 120 px/cm, cut like nine silk screens"""
    import cv2, os, hashlib; H=os.path.dirname(os.path.abspath(__file__)); f=H+'/cache/raw.png'
    if os.path.exists(f): return cv2.imread(f,0)
    from concurrent.futures import ThreadPoolExecutor
    out=np.zeros((45*IPP,45*IPP),np.uint8); ink={k:'#%02x%02x%02x'%((i*16,)*3) for i,k in enumerate(KEYS)}; n=3
    for a in range(n):
        for b in range(n):
            m=tile_svg(ink,(15*a,15*b,15,15)).replace('<svg ','<svg shape-rendering="crispEdges" ',1); im=svg(m,15*IPP,15*IPP)[...,0]; out[b*15*IPP:(b+1)*15*IPP,a*15*IPP:(a+1)*15*IPP]=np.clip(np.round(im*255/16),0,15)
    cv2.imwrite(f,out); return out

PAIRS=['VU','NO','ML','DM','DL','WS','PM','MA','CA','CD']
def index():
    """the raw drawing put through a hand: knife wobble on every edge, and a dry brush wherever two tones of one thing meet"""
    import cv2, os; H=os.path.dirname(os.path.abspath(__file__)); f=H+'/cache/index.png'
    if os.path.exists(f): return cv2.imread(f,0)
    r=raw(); n=r.shape[0]; q=90; P=np.zeros((n+2*q,n+2*q),np.uint8); half=n//2
    core=np.hstack([np.roll(r,-half,0)[:,-q:],r,np.roll(r,half,0)[:,:q]]); P[:]=np.vstack([core[-q:],core,core[:q]])
    R=np.random.default_rng(12)
    def nz(sx,sy,k=1):                                         # periodic over 45 x 22.5, so it survives the half drop
        w,h=n,half; g=np.fft.rfft2(R.standard_normal((h,w)).astype(np.float32)); fy=np.fft.fftfreq(h)[:,None]; fx=np.fft.rfftfreq(w)[None]; g*=np.exp(-2*np.pi**2*((fx*sx*IPP)**2+(fy*sy*IPP)**2)); a=np.fft.irfft2(g,(h,w)).astype(np.float32); a/=a.std(); return np.vstack([a,a])
    y,x=np.mgrid[0:n,0:n].astype(np.float32); wx=nz(.7,.7)*.022+nz(.10,.10)*.007; wy=nz(.7,.7)*.022+nz(.10,.10)*.007
    A=cv2.remap(P,x+q+wx*IPP,y+q+wy*IPP,cv2.INTER_NEAREST)
    st=nz(.16,.012)*.55+nz(.35,.02)*.45; s2=nz(.012,.16)*.55+nz(.02,.35)*.45                     # bristles, across and along
    B=cv2.remap(P,x+q+(wx+st*.05)*IPP,y+q+(wy+s2*.05)*IPP,cv2.INTER_NEAREST); ok=np.zeros((16,16),bool)
    for a,b in PAIRS: i,j=KEYS.index(a),KEYS.index(b); ok[i,j]=ok[j,i]=True
    A=np.where(ok[A,B],B,A).astype(np.uint8); cv2.imwrite(f,A); return A
