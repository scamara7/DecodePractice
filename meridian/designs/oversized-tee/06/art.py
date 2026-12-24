import sys,os; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())); sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from atelier import *
from atelier import lettering as L
import studio as st
import plate as PL
G='oversized-tee'; CX=52.
META=dict(id='oversized-tee-06', garment=G, hour='06', name='Latissimus',
  line='Your own back, engraved life size on your back, with one muscle nobody else has.',
  story='An anatomical steel engraving of the back, printed life size over the real one, every line cut in the direction the fibre pulls. Every Latin name is correct except one: M. Meridianus, a twelve-bellied muscle down the spine that belongs to us. Its caption says NON ALIBI REPERITUR: not found elsewhere.',
  technique='Oversize water-based screen print across body and sleeves, 2 or 3 line separations, no halftone; M. Meridianus in one metallic or spot ink over an underbase.',
  print='Back: 85 x 70 cm, collar to hip, running off both cuffs, printed before sewing. Front: 8.6 x 3.9 cm plate label at the left chest, 21 cm below the shoulder seam.',
  colors=[
    dict(lat='66N', name='Cold Plate', garment='#dde5e7', swatch=['#13244a','#e2431e'], dark='#13244a', high=None, light=None, cut=True, mer='#ee5a2b', mer2='#7c1c0c'),
    dict(lat='23N', name='Sanguine', garment='#e3cda3', swatch=['#74160f','#fff7e6','#1c3f94'], dark='#6a120c', high='#fffaf0', light=None, gain=1.45, mer='#2450ae', mer2='#0c1c4c'),
    dict(lat='0', name='Raw', garment='#cf1a26', swatch=['#ffeede','#3d0209','#ffd900'], dark='#43030b', high='#fff0e0', light=None, mer='#ffdb00', mer2='#6b3500'),
    dict(lat='23S', name='Field Dressing', garment='#666a42', swatch=['#efe6c0','#14170b','#f08a34'], dark='#14170b', high='#f0e8c6', light=None, mer='#f08a34', mer2='#4a1c04'),
    dict(lat='66S', name='Night Theatre', garment='#0e0e11', swatch=['#ece8dd','#d9a441'], dark=None, high=None, light='#ece8dd', mer='#dca640', mer2='#3a2205')])
FONT=('LibreBaskerville',700)
def txt(s,size,tr=.10): return L.outline(s,FONT[0],FONT[1],size,tracking=tr,optical=.6)
@functools.lru_cache(1)
def geo():
    from anatomy import build
    _,info=build(); return {(I['m']['name'],I['side']):I for I in info}
def fibre(name,side,u,a=0.,b=1.):
    I=geo()[(name,side)]; j=int(u*(I['X'].shape[1]-1)); n=I['X'].shape[0]; q=np.stack([I['X'][:,j],I['Y'][:,j]],-1)[int(a*n):int(b*n)]; q=cv2.GaussianBlur(q.astype(np.float32),(1,41),0,borderType=cv2.BORDER_REPLICATE)
    return q if q[-1,0]>q[0,0] else q[::-1]
# names cut into the muscle itself, each riding one of its own fibres: text, muscle, side, u, a..b of the fibre, em size
NAMES=[('M. TRAPEZIUS','trapezius',-1,.20,.12,.92,1.05),('M. DELTOIDEUS','deltoideus',1,.40,.40,.98,.95),('M. INFRASPINATUS','infraspinatus',1,.42,.04,.94,.82),
  ('M. TERES MAJOR','teres major',-1,.52,.0,.84,.82),('M. LATISSIMUS DORSI','latissimus',1,.46,.0,.70,1.12),('M. TRICEPS BRACHII','triceps lateral',-1,.50,.0,.60,.82)]
@functools.lru_cache(1)
def words():
    """lettering bent along its own fibre, and the slot the fibres open to let it through"""
    out=[]; slots=[]
    for s,m,sd,u,a,b,z in NAMES:
        q=fibre(m,sd,u,a,b); o=txt(s,z,.12); p=q[::6]; t=L.on_path(o,[tuple(k) for k in p],align='centre',smooth=1.5); out.append(t)
        d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]; mid=d[-1]/2; hl=o.width/2+z*1.7; cap=z*.74; g=np.linspace(max(0,mid-hl),min(d[-1],mid+hl),160); c=np.stack([np.interp(g,d,q[:,k]) for k in (0,1)],-1)
        n=np.gradient(c,axis=0); n/=np.linalg.norm(n,axis=1)[:,None]; n=np.c_[n[:,1],-n[:,0]]; c=c+n*cap*.5; e=np.clip((hl-np.abs(g-mid))/(z*2.3),0,1); w=(cap*.5+.22)*(1-(1-e)**2.2); slots.append(np.r_[c+n*w[:,None],(c-n*w[:,None])[::-1]])
    return out,slots
def label(lines,x,y,size,align='c',lead=1.5):
    r=[]
    for i,s in enumerate(lines):
        o=txt(s,size); b=o.bbox; dx=x-(b[0]+b[2])/2; r.append(L.map_points(o,lambda X,Y,dx=dx,yy=y+i*size*lead:(X+dx,Y+yy)))
    return L.join(*r)
# plumb lines: dot on the part, straight down to its name
PLUMB=[(['CRISTA','ILIACA'],-13.3,57.4),(['M. OBLIQUUS','EXTERNUS'],15.3,53.0)]
YL=71.4
def mer_poly(cx,y0,y1,k=1.):
    from anatomy import meridianus
    y,hw=meridianus(); y=y0+(y-y[0])/(y[-1]-y[0])*(y1-y0); return np.r_[np.c_[cx-hw*k,y],np.c_[cx+hw*k,y][::-1]]
@functools.lru_cache(1)
def type_back():
    ws,sl=words(); lab=[label(l,CX+x,YL+1.35,.80) for l,x,_ in PLUMB]; return L.join(*ws,*lab),sl,label(['M. MERIDIANUS'],CX,YL+2.1,1.75),label(['NON ALIBI REPERITUR'],CX,YL+3.75,.80)
class Band:
    """a horizontal slice of the canvas, so a print file never needs more than a few hundred MB on top of itself"""
    def __init__(b,W,y0,y1,pp): b.W,b.y0,b.h,b.pp=W,y0,int(round((y1-y0)*pp)),pp
    def fit(b,m): return m if m.shape==(b.h,b.W) else cv2.resize(m,(b.W,b.h),interpolation=cv2.INTER_AREA)
    def text(b,o): 
        q=o.bbox
        if q[3]<b.y0 or q[1]>b.y0+b.h/b.pp: return np.zeros((b.h,b.W),np.float32)
        return b.fit(L.raster(o,b.pp,box=(0,b.y0,b.W/b.pp,b.y0+b.h/b.pp)))
    def poly(b,*ps):
        m=np.zeros((b.h,b.W),np.uint8)
        for p in ps: cv2.fillPoly(m,[np.round((np.asarray(p)-[0,b.y0])*b.pp*16).astype(np.int32)],255,cv2.LINE_AA,4)
        return m.astype(np.float32)/255
    def line(b,ps,w): return b.fit(PL.E.strokes([np.asarray(p,float)-[0,b.y0] for p in ps],b.W,b.h,b.pp,w))
    def sep(b,n,g=1.): return b.fit(PL.sep(n,b.pp,g,b.y0,b.W,b.h))
def back(c,b):
    pp=b.pp; cv=np.zeros((b.h,b.W,4),np.float32); main=c['light'] or c['dark']; tink=c['high'] if c['lat'] in ('0','23S') else main
    ts,sl,n,s=type_back(); T=b.text(ts); ln=b.line([[[CX+x,y],[CX+x,YL+.1]] for _,x,y in PLUMB],.38)
    for _,x,y in PLUMB: cv2.circle(ln,(int((CX+x)*pp*16),int((y-b.y0)*pp*16)),int(.20*pp*16),1.,-1,cv2.LINE_AA,4)
    M=b.poly(mer_poly(CX,5.4,68.5)); keep=(1-np.maximum(b.poly(*sl),grow(ln,.11*pp)))*(1-grow(M,.07*pp))
    if c.get('cut'):                                                  # solid body, the light cut out of it; the hips stay open line
        fill,hips=PL.body(pp,b.W,b.h,b.y0); cv=over(cv,ink(np.clip(fill-b.sep('L'),0,1)*keep,c['dark'])); cv=over(cv,ink(b.sep('D',1.15)*hips*keep,c['dark']))
    elif c['light']: cv=over(cv,ink(b.sep('L')*keep,c['light']))
    else:
        cv=over(cv,ink(b.sep('H')*keep,c['high'])); cv=over(cv,ink(b.sep('D',c.get('gain',1.))*keep,c['dark']))
    cv=over(cv,ink(np.maximum(T,ln),tink)); cv=over(cv,ink(M,c['mer'])); cv=over(cv,ink(b.sep('MD')*M,c['mer2']))
    cv=over(cv,ink(np.maximum(b.line([[[CX,68.2],[CX,YL+.1]]],.6),b.text(n)),c['mer'])); return over(cv,ink(b.text(s),tink))
def front(c,b):
    cv=np.zeros((b.h,b.W,4),np.float32); tink=c['high'] if c['lat'] in ('0','23S') else (c['light'] or c['dark']); x0,y0,w=59.8,23.6,8.8
    def ln(s,em,tr,yb): o=txt(s,em,tr).fit(w=w); q=o.bbox; return L.map_points(o,lambda X,Y:(X-q[0]+x0,Y-q[3]+yb))
    t=L.join(ln('PLATE XII',1.55,.09,y0+1.42),ln('POSTERIOR VIEW:',.8,.12,y0+2.62),ln('TURN AROUND',.8,.30,y0+3.72))
    return over(over(cv,ink(b.text(t),tink)),ink(b.poly(mer_poly(x0-.95,y0-.05,y0+3.80,.21)),c['mer']))
def art(panel,c,pp,span=None):
    """span=(y0,y1) cm renders only that slice (used for print-scale proofs)"""
    if panel not in ('front','back'): return None
    w,h=st.size(G,panel,pp); fn=back if panel=='back' else front; Hc=st.spec(G)['canvas'][panel]['h']
    if span: b=Band(w,span[0],span[1],pp); return fn(c,b)
    out=np.zeros((h,w,4),np.float32); lo,hi=(23,28.5) if panel=='front' else (0,77); step=12 if pp>40 else 90
    for y in range(int(lo),int(np.ceil(hi)),step):
        y1=min(y+step,int(np.ceil(hi))); m=1 if y>0 else 0; b=Band(w,y-m,y1+1,pp); a=fn(c,b); r0,r1=int(round(y*pp)),min(h,int(round(y1*pp))); o=int(round(m*pp)); out[r0:r1]=a[o:o+r1-r0]
    if panel=='back': out[...,3]*=1-st.zone(G,'back','trim',pp)
    return out
