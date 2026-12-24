"""the ledger page: each ink is one mask, drawn as real pen strokes and copperplate, cached at PR px/cm"""
import sys, os, math; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L
from atelier.ink import handwriting
from shapely.geometry import Point, MultiPoint, LineString
from shapely.ops import unary_union as U
from shapely import affinity as A
PR=54; X0,X1,Y0,Y1=46.,118.,0.,78.; W,H=int((X1-X0)*PR),int((Y1-Y0)*PR)
ROW0,PITCH=22.0,2.62; MX=64.6; SX=87.0                         # first baseline, row height, red margin, start of the reasons
NAMES=[('Mr. Auberon Tilt','moved to Monaco'),('Mrs. Philippa Crumb','asked twice'),('Dr. Lionel Pym-Vasterling','wore a smartwatch'),('Capt. Rex Dunmore-Fling','too eager'),('Miss Odette Vanterbloom','bought two'),
  ('Sir Peregrine Slough-Hythe','died, happily'),('Mr. Gus Popplequick','his wife found out'),('Count Ottavio Brizzoli','not a count'),('Ms. Bunny Hardwhistle','sent fruit'),('Mr. T. Wexcombe, Jr.','said "investment"'),('Mr. Desmond Okapi','knew the retail price')]
HAND=[('PinyonScript',2.95,0),('PinyonScript',2.95,0),('PinyonScript',2.95,0),('PinyonScript',2.95,0),('MonsieurLaDoulaise',2.75,1),('MonsieurLaDoulaise',2.75,1),('MonsieurLaDoulaise',2.75,1),('PinyonScript',2.95,0),('RougeScript',3.1,2),('RougeScript',3.1,2),('RougeScript',3.1,2)]
def stroke(p,w):
    """pen line with swelling width: p = (x,y[,pressure]) ; w = width at pressure 1"""
    p=np.asarray(p,float); 
    if len(p)<2: q=p[0]; return Point(q[0],q[1]).buffer(w*.55)
    pr=p[:,2] if p.shape[1]>2 else np.ones(len(p)); c=[Point(x,y).buffer(max(.013,w*(.35+.65*q)/2),8) for (x,y),q in zip(p[:,:2],np.clip(pr,0,1.3))]; return U([U([a,b]).convex_hull for a,b in zip(c[:-1],c[1:])])
def hand(s,h,x,y,style,seed,w,**k): return U([stroke(q,w) for q in handwriting(s,h,style,seed=seed,x=x,y=y,**k) if len(q)])
def script(s,fam,size,x,y,seed,grow=.014,tr=0.):
    o=L.outline(s,fam,400,size,tr); g=np.random.default_rng(seed); 
    for q in o.glyphs: q.shift(0,g.normal(0,.012)*size*.5)
    a=g.uniform(-.006,.006); f=g.uniform(0,6); o=L.map_points(o,lambda X,Y:(X,Y+a*X+.035*np.sin(X*.55+f))); return A.translate(o.geom.buffer(grow),x-o.bbox[0],y)
def cross(x0,x1,y,seed,w):
    g=np.random.default_rng(seed); n=26; t=np.linspace(0,1,n); k=seed%4; yy=y-.60+g.normal(0,.10)*t+.05*np.sin(t*g.uniform(4,9)+g.uniform(0,6)); p=np.c_[x0-.25+t*(x1-x0+.6),yy,np.clip(1.05-.75*t**2+.15*np.sin(t*7),.2,1.2)]; o=[stroke(p,w)]
    if k==1: o.append(stroke(np.c_[x0+.3+t*(x1-x0-.2),yy+.24+.05*t,np.clip(.3+.8*t,.2,1.1)],w))
    if k==2: z=np.linspace(0,1,70); o.append(stroke(np.c_[x0+.1+z*(x1-x0-.3),y-.58+.30*np.sin(z*46)*(1-.4*z),.6+.4*np.cos(z*46)],w*.8))
    return U(o)
def ras(g): return L.raster(L.shape(g),PR,(X0,Y0,X1,Y1))[:H,:W]
def inkmask(m,seed,wet=.5,edge=.35):
    """iron ink on paper: pools where the pen slowed, starves on the fast parts, darker rim, a breath of feathering"""
    n=noise(W,H,PR*.9,seed,4); f=noise(W,H,PR*.05,seed+1,3); fat=np.clip(blur(m,.10*PR)*1.6-.35,0,1); rim=np.clip(m-blur(m,.035*PR),0,1); d=.66+.55*n*(1-wet)+.34*fat*wet+rim*edge+f*.10; return np.clip(np.clip(m+blur(m,.03*PR)*.10*(1+f*3),0,1)*np.clip(d,.25,1.0),0,1)
def names():
    a=[];b=[]
    for i,(n,why) in enumerate(NAMES):
        y=ROW0+i*PITCH-.42; fam,sz,h=HAND[i]; g=script(n,fam,sz,MX+.9,y,i+3); 
        if g.bounds[2]>SX-.7: k=(SX-.7-MX-.9)/(g.bounds[2]-g.bounds[0]); g=A.scale(g,k,1,origin=(MX+.9,y))
        a.append(g); no=script(f'{i+1}.','PinyonScript',2.2,MX-2.9,y,i+40); a.append(A.translate(no,MX-.6-no.bounds[2],0))
        r=hand(why,1.0,SX+.7+[0,.3,.1][i%3],y-.05,['clerk','marker','clerk'][HAND[i][2]],i*7+5,.105,wild=1.35,slant=13); 
        if HAND[i][2]==0: r=A.scale(script(why,'ReenieBeanie',2.15,SX+.7+.2*(i%2),y,i+90,.012,-.02),1.0,1,origin=(SX+.7,y))
        if r.bounds[2]>106.6: r=A.scale(r,(106.6-r.bounds[0])/(r.bounds[2]-r.bounds[0]),1,origin=(r.bounds[0],y))
        b.append(r); b.append(cross(g.bounds[0],g.bounds[2],y,i*5+2 if i not in (3,8) else 4*i+i%2+1,.13))
    return U(a),U(b)
def head(): return U([script('The Waiting List','PinyonScript',6.1,MX+.7,17.9,2,.014),stroke(np.c_[np.linspace(MX+1.2,90,40),18.95+.12*np.sin(np.linspace(0,5,40)),np.linspace(.2,1.1,40)],.12)])
def you():
    o=L.outline('you','PinyonScript',400,30,.0); g=o.geom.buffer(.05); b=g.bounds; k=38/(b[2]-b[0]); g=A.scale(g,k,k,origin=(0,0)); b=g.bounds; return A.translate(g,64.6-b[0],62.6)
def wet(m,seed):
    """the last entry, still wet: the nib was loaded, so ink pools at the foot of every stroke, thins at the top and drags in streaks along the slant"""
    d=sdf(m)/PR+.035*noise(W,H,PR*.10,seed,4)+.05*noise(W,H,PR*.55,seed+1,3); a=np.clip(d*PR+.5,0,1); y,x=np.mgrid[0:H,0:W].astype(np.float32); th=math.radians(-56); u=x*math.cos(th)+y*math.sin(th); v=-x*math.sin(th)+y*math.cos(th); N=noise(2048,2048,40,seed+2,5); st_=cv2.remap(N,(u/PR*9)%2048,(v/PR*190)%2048,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
    z=lambda q:(q-q.mean())/(q.std()+1e-6); st_=np.clip(z(st_),-2.5,2.5); big=np.clip(z(noise(W,H,PR*2.4,seed+3,3)),-2,2); deep=np.clip(blur(m,.9*PR)*1.5-.45,0,1)
    load=np.clip(.52+.30*((y/PR+Y0)-55)/8+.22*big+.35*deep,0,1.15); rim=np.exp(-((np.clip(d,0,9)-.02)/.045)**2); t=load+st_*(.20*(1-load)+.035)+.40*rim; t=np.clip(t,.0,1); gap=smoothstep(1.15,1.9,st_)*smoothstep(.62,.30,load)*np.clip(d/.12,0,1)
    return a*(.62+.38*t)*(1-.85*gap)
def pencil():
    g=hand('any day now',1.75,90.2,51.6,'marker',4,.15,wild=1.3); g=A.rotate(g,-4,origin=(90,51)); t=np.linspace(0,1,26); a=np.c_[88.9-3.2*t-.9*np.sin(t*3.14),51.2+1.9*t**1.5,.5+.4*t]; return U([g,stroke(a,.13),stroke([(85.5,51.9,.7),(85.65,53.15,.9)],.13),stroke([(86.9,52.95,.6),(85.65,53.15,.9)],.13)])
def no12(): g=script('12.','PinyonScript',4.0,MX-5,62.6,9,.012); return A.translate(g,MX-.7-g.bounds[2],0)
def ring(cx,cy,r,seed):
    y,x=np.mgrid[0:H,0:W].astype(np.float32)/PR; x+=X0-cx; y+=Y0-cy; R=np.hypot(x,y); an=np.arctan2(y,x); w=.10*noise(W,H,PR*3,seed,3); n=noise(W,H,PR*2.2,seed+1,4); e=np.exp(-((R-r-w)/.10)**2)*np.clip(.55+n*1.8+.35*np.cos(an-1.),0,1)+np.exp(-((R-r+.32-w)/.26)**2)*.32*np.clip(.5+n*1.5,0,1); drip=np.exp(-((R-r-1.1-w)/.05)**2)*np.clip(np.cos(an-.9)-.86,0,1)*4; return np.clip(e+drip,0,1)
def blots():
    g=np.random.default_rng(8); o=[]
    for x,y,r in ((94.6,67.6,.42),(95.6,68.3,.14),(94.0,68.7,.08),(103.7,41.5,.24),(104.3,41.9,.07),(68.4,51.3,.13)):
        t=np.linspace(0,2*np.pi,60); q=r*(1+.10*np.sin(3*t+g.uniform(0,6))+.06*np.sin(7*t+g.uniform(0,6))); o.append(MultiPoint(np.c_[x+q*np.cos(t),y+q*np.sin(t)]).convex_hull)
    return U(o)
def back():
    t=np.linspace(0,1,90); a=np.c_[65.5+t*33.5,31.2-.3*np.sin(t*3),np.clip(.4+t*.5,0,1)]; b=np.c_[99-t*33+1.3*np.sin(t*np.pi),31+t*33.5,np.clip(.7+.5*np.sin(t*np.pi),0,1.2)]; c=np.c_[66+t*36,64.5+.5*np.sin(t*3.2)-t*1.2,np.clip(1.1-t*.9,.15,1)]
    z=stroke(np.concatenate([a,b,c]),.42)                     # the bookkeeper's Z: nothing may be written here
    s1=script('See Volume','PinyonScript',6.3,0,0,5,.02); s2=script('Two.','PinyonScript',6.3,0,0,6,.02); s=U([A.translate(s1,67.4-s1.bounds[0],39.4),A.translate(s2,68.4-s2.bounds[0],46.3)]); nos=[]
    for i in range(16): n=script(f'{13+i}.','PinyonScript',2.2,0,0,i+60); nos.append(A.translate(n,MX-.6-n.bounds[2],27.24+i*PITCH-.42))
    return z,s,U(nos)
def build(only=()):
    f=f'{HERE}/cache/'; T={}
    def keep(n,m): T[n]=m; cv2.imwrite(f+n+'.png',np.clip(m*255,0,255).astype(np.uint8))
    if 'back' in only: z,s,n=back(); keep('back_z',inkmask(ras(z),13,.4)); return keep('back_s',inkmask(ras(U([s,n])),14,.6))
    if 'you' in only: y=ras(U([you(),no12()])); return keep('you',wet(np.maximum(y,ras(blots())),9))
    a,b=names()
    if 'b' in only: return keep('ink_b',inkmask(ras(b),5,.45))
    keep('ink_a',inkmask(ras(U([a,head()])),3,.55)); keep('ink_b',inkmask(ras(b),5,.45)); y=ras(U([you(),no12()])); keep('you',wet(np.maximum(y,ras(blots())),9)); p=ras(pencil()); keep('pencil',np.clip(blur(p,.018*PR)*(.62+3.2*noise(W,H,PR*.05,4,2)+.5*noise(W,H,PR*.6,5,3)),0,1)*.95); keep('coffee',ring(99.4,31.6,4.7,6))
    z,s,n=back(); keep('back_z',inkmask(ras(z),13,.4)); keep('back_s',inkmask(ras(U([s,n])),14,.6)); gh=blur(y,.10*PR)[:, ::-1]; keep('ghost',np.clip(gh*np.clip(.6+1.4*noise(W,H,PR*1.2,31,5),0,1),0,1))
if __name__=='__main__': build(sys.argv[1:])
