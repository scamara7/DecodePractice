import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
from atelier.ink import rubber_stamp
from atelier import lettering as L
import studio as st, importlib.util, functools
from PIL import Image, ImageDraw, ImageFont
sp=importlib.util.spec_from_file_location('paid06_geo',f'{HERE}/geo.py'); geo=importlib.util.module_from_spec(sp); sys.modules['paid06_geo']=geo; sp.loader.exec_module(geo)
G='essential-tee'; X0,Y0,X1,Y1=geo.BOX; SY=21.3; CELL=.0528; DX=-2.2         # slot height on the chest; one printer dot
META=dict(id='essential-tee-06', garment=G, hour='06', name='Paid in Full',
  line='The receipt for what it cost to get here. It adds up. Check it.',
  story='A till roll hangs out of a slot in the chest, curls once and runs off the hem. Everything on it is what the work actually cost, and the column really does sum to 348.45. Discount: 0.00. Luck: 0.00.',
  technique='Full-colour water-based digital print on a white underbase, soft hand. The paper was modelled as a real rolled sheet and lit in 3D; the type is printed dot by dot like a till printer. Back stamp: one-colour screen print.',
  print='Front: 14.4 cm wide receipt, from a slot 9 cm below the collar on the wearer\'s left, 58 cm long, bleeding off the hem. Back: 6 cm stamp between the shoulder blades, 12 cm below the collar.',
  hero='front', lead=4, crop=('front',38.,46.),
  colors=[
   dict(lat='66N',name='Final Notice',garment='#dbe4e8',swatch=['#f08fa6','#4a1238','#c2183c'],paper='#f59bb0',ink='#4b1036',copy='COACH COPY',glow='#ff7f9c',shade='#22384a',sh=.62,stamp='#c2183c',thread='#8fa3ae'),
   dict(lat='23N',name='Black Books',garment='#d8bf94',swatch=['#17151a','#f3e6c4','#8a1f1f'],paper='#1b191d',ink='#f6e9c8',copy="TAX MAN'S COPY",glow='#1b191d',shade='#3a220c',sh=.62,stamp='#231d1c',thread='#8f7446',dark=1),
   dict(lat='0',name='Carbon Copy',garment='#1b3bd1',swatch=['#ffdf3a','#16206e','#ffffff'],paper='#ffe03c',ink='#15196a',copy='CUSTOMER COPY',glow='#ffc21a',shade='#02062e',sh=.72,stamp='#ffe03c',thread='#0d1f86'),
   dict(lat='23S',name='Left in the Glovebox',garment='#43472b',swatch=['#ecd9ae','#6b3f7c','#c9803c'],paper='#efdcb2',ink='#5b3576',copy="MOTHER'S COPY",glow='#e8b86c',shade='#0c0e04',sh=.72,stamp='#e2b36a',thread='#23260f',old=1),
   dict(lat='66S',name='Till Roll',garment='#111215',swatch=['#f4f3ee','#3b465c','#8d97a8'],paper='#f7f6f1',ink='#1f2a44',copy='YOUR COPY',glow='#f2e6d2',shade='#000000',sh=.8,stamp='#e9e7e0',thread='#33363d')])
F=ImageFont.truetype((__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/fonts/VT323-400.ttf',200)
@functools.lru_cache(256)
def glyph(ch):                                             # VT323 lives on a 10 x 20 dot cell; read the dots back out of the outline
    im=Image.new('L',(80,200),0); ImageDraw.Draw(im).text((0,160),ch,font=F,fill=255,anchor='ls'); return (np.array(im)[4::8,4::8]>127)
NC=int(geo.W/CELL)//2*2
@functools.lru_cache(8)
def roll(copy):
    """the print, one array element per dot. returns dots 0/1 and the solid (reversed) block"""
    A=np.zeros((int(geo.LEN/CELL),NC),np.uint8); m=(NC-240)//2
    def put(s,v,sx=1,sy=1,al='c',inv=False):               # v = cap top, cm along the paper; caps are 14 dots tall
        if not s: return
        b=np.concatenate([glyph(c) for c in s],1)[3:24]; b=np.repeat(np.repeat(b,sy,0),sx,1); w=b.shape[1]; x={'l':m,'r':m+240-w,'c':(NC-w)//2+sx//2}[al]; y=int(v/CELL)-3*sy; assert w<=242,(s,w)
        if inv: A[y:y+b.shape[0],x:x+w][b]=0
        else: A[y:y+b.shape[0],x:x+w]|=b
    def row(a,b,v): put(a,v,al='l'); put(b,v,al='r'); assert len(a)+len(b)<24,(a,b)
    def rule(v): y=int(v/CELL); [A.__setitem__((slice(y,y+2),slice(x,x+6)),1) for x in range(m,m+240,10)]
    put('THE GRIND',2.9,2,3); put('OPEN 24 HRS',5.75); rule(7.35); row('TILL 06','6:00 AM',8.05); row('SERVED BY','YOU',9.4)
    v=34.6; rule(v-.75)
    for a,b in (('  1 ALARM 4:45 AM','4.45'),('312 COLD MORNINGS','312.00'),('  9 NO','9.00'),(' 14 NOT YET','14.00'),('  1 YES','1.00'),('  6 BIRTHDAYS','6.00'),('    MISSED',''),('  2 KNEES','2.00'),('    (NON REFUNDABLE)','')): row(a,b,v); v+=1.38
    rule(v+.15); v+=.85; row('SUBTOTAL','348.45',v); row('DISCOUNT','0.00',v+1.38); row('LUCK','0.00',v+2.76); v+=4.4
    put('TOTAL',v,1,2,'l'); put('EVERYTHING',v,1,2,'r'); v+=2.35
    h=int(4.0/CELL); y=int(v/CELL); A[y:y+h,m-8:m+248]=1; put('PAID IN FULL',v+(4.0-14*4*CELL)/2,2,4,inv=True); v+=4.75
    put('NO RETURNS',v); put(copy,v+1.36); rule(v+2.95); put('SEE YOU TOMORROW',v+3.65); put('4:45 AM',v+5.1,2,2)
    v+=10.3; put('THE GRIND',v,2,3); put('OPEN 24 HRS',v+2.85); rule(v+4.45); row('TILL 06','6:00 AM',v+5.15)      # tomorrow's is already printing when it reaches the hem
    return A
@functools.lru_cache(8)
def rollmap(copy,k):
    """dots struck by a print head: each one round and slightly fat, so strokes scallop"""
    A=roll(copy).astype(np.float32); g=np.random.default_rng(6); B=np.repeat(np.repeat(A,k,0),k,1); t=(np.arange(k)+.5)/k-.5; d=np.hypot(*np.meshgrid(t,t)); 
    return blur(B,.42*k)*.62+blur(B*np.tile(np.exp(-(d/.36)**2),A.shape).astype(np.float32),.16*k)*.62
@functools.lru_cache(2)
def sheet(pp):
    k=max(1,int(math.ceil(44/pp))); P=pp*k; z,uv=geo.raster(P); return z,uv,P,k
@functools.lru_cache(2)
def lightmap(w,h,pp):
    """Blender's light, split into paper (kept inside each layer of the sheet, no bleeding over edges) and the shadow on the cloth"""
    A=np.load(f'{HERE}/cache/light.npy').astype(np.float32); hh,ww=A.shape; q=ww/(X1-X0); z,uv=geo.raster(q); cov=z>-1e8; v=uv[...,1]; loop=(v>19)&(v<30.6)
    lay=np.where(~cov,0,np.where(uv[...,2]<0,2,np.where(v<24,1,3))); out=[]
    for i in (0,1,2,3):
        m=(lay==i).astype(np.float32); m=cv2.erode(m,np.ones((3,3),np.uint8)); num,den=A*m,m; s=1.
        r=num.copy(); f=m>.5
        for s in (1.2,3,8,20,60):
            n,dn=blur(num,s),blur(den,s); u=(~f)&(dn>1e-3); r[u]=n[u]/dn[u]; f|=u
        out.append(cv2.resize(r,(w,h),interpolation=cv2.INTER_CUBIC))
    return out
def lin(h): return hex2rgb(h)**2.2
def receipt(c,pp):
    z,uv,P,k=sheet(pp); H,W=z.shape; LA=lightmap(W,H,P); base=float(np.median(LA[0][:, :int(1.5*P)])); step=max(1,int(8*P)//k)*k; out=[]
    for y in range(0,H,step): out.append(band(c,P,k,z,uv,LA,base,y,min(H,y+step)))
    return np.concatenate(out,0)
def band(c,P,k,z,uv,LA,base,y0,y1):
    pad=4 if y0 else 0; q0=y0-pad*k; q1=min(z.shape[0],y1+4*k); z=z[q0:q1]; uv=uv[q0:q1]; LL=[l[q0:q1] for l in LA]; H,W=z.shape; cov=(z>-1e8); u,v=uv[...,0]+geo.W/2,uv[...,1]; back=uv[...,2]<0
    yy=((np.arange(H)+q0+.5)[:,None]/P+Y0).astype(np.float32); xx=(np.arange(W)+.5)[None]/P+X0
    # serrated end is off the hem; the long edges are a clean slit with a little fur
    a=cov*np.clip((yy-SY)*P+.5,0,1); a=blur(a.astype(np.float32),.45)
    Lp=np.where(back,LL[2],np.where(v<24,LL[1],LL[3])); ref=.555; E=np.clip(Lp/ref,0,2); E=E**1.5
    E=E*(.45+.55*smoothstep(0,1.5,yy-SY)); E=E*(1-.12*np.exp(-np.minimum(u,geo.W-u)/.05))
    n1=cv2.remap(NZ(),(u*20)%1024,(v*20)%1024,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP); n2=cv2.remap(NZ(),(u*3.1+300)%1024,(v*2.3+90)%1024,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
    pap=np.empty((H,W,3),np.float32); pap[:]=lin(c['paper']); 
    if c.get('dark'): pap=pap*(.55+.45*E)[...,None]+(.085*np.clip(E-.35,0,2)**2.0)[...,None]*np.float32([1,.95,.92])
    pap*=(1+n1*.05+n2*.05)[...,None]
    if c.get('old'):                                        # heat, sun and a glovebox
        o=np.clip(.10+n2*.35+.75*np.exp(-np.minimum(u,geo.W-u)/1.1)+.5*np.exp(-((v-58)/2.2)**2),0,1); pap*=1-o[...,None]*np.float32([.10,.30,.55])
    # print
    kk=6 if P<100 else 10; R=rollmap(c['copy'],kk); s=kk/CELL; R1=cv2.remap(R,(u*s-.5).astype(np.float32),(v*s-.5).astype(np.float32),cv2.INTER_LINEAR if P/ s>.7 else cv2.INTER_AREA)
    head=1-.05*(np.abs((u/CELL)%37-11)<.5)-.35*(np.abs(u/CELL-171)<.55); t=smoothstep(.36,.62,R1+n1*.05)*np.clip(.90+n1*.10+n2*.16,0,1)*head*(~back)
    if c.get('old'): t*=np.clip(1.0-.40*smoothstep(-.1,.5,n2)-.25*np.exp(-((v-58)/1.6)**2),0,1)
    crease=np.exp(-((v-53.9+.105*(u-geo.W/2)+n1*.03)/.035)**2)*np.clip(.6+n1*1.3,0,1)*(~back); t*=1-.75*crease
    col=pap*(1-t[...,None])+(lin(c['ink'])*(1+.25*n1[...,None]))*t[...,None]
    if not c.get('dark'): col=col*E[...,None]; g=lin(c['glow']); col=col+(np.clip(.95-E,0,1)*np.clip(E,0,1)*.22)[...,None]*g*pap      # light coming through the sheet
    else: col=col*(1-.25*np.clip(1-E,0,1))[...,None]
    col=np.clip(col*.97,0,None); col=np.where(col>.62,.62+.34*np.tanh((col-.62)/.34),col)**(1/2.2)
    S=np.clip(1-LL[0]/base,0,1); S=np.clip(S*1.55,0,1)*c['sh']*smoothstep(0,.5,yy-SY)
    out=over(ink(S.astype(np.float32),c['shade']),np.dstack([np.clip(col,0,1),a]).astype(np.float32)); out=resize(out,W//k,H//k) if k>1 else out; return out[pad:pad+(y1-y0)//k]
@functools.lru_cache(1)
def NZ(): n=noise(1024,1024,26,5,5); return ((n-n.mean())/(n.std()+1e-6)*.33).astype(np.float32)
def slot(c,pp):
    """a finished opening in the jersey: turned edge, two bar tacks"""
    k=max(1,int(math.ceil(60/pp))); P=pp*k; w,h=18.4,1.6; W,H=int(w*pp)*k,int(h*pp)*k; y,x=np.mgrid[0:H,0:W].astype(np.float32); x=x/P-w/2; y=y/P-h/2; L_=geo.W/2+.85; o=np.zeros((H,W,4),np.float32)
    e=np.clip((L_-np.abs(x))*4,0,1); o=over(o,ink(np.exp(-((y+.02)/.07)**2)*e*.9,c['shade'])); o=over(o,ink(np.exp(-np.abs(y+.34)/.16)*(y<-.3)*0+np.exp(-((y+.30)/.045)**2)*e*.30,c['shade'])); o=over(o,ink(np.exp(-((y+.19)/.07)**2)*e*.20,'#ffffff'))
    tx=(np.abs(x)-L_); ph=(y/.085); th=.5+.5*np.cos(2*np.pi*(ph+tx*.8)); m=np.clip((.13-np.abs(tx)+.02*np.sin(np.floor(ph)*12.9))*P+.5,0,1)*np.clip((.52-np.abs(y))*P+.5,0,1); col=hex2rgb(c['thread'])[None,None]*(.55+.75*th*(1-(tx/.16)**2*.6))[...,None]; o=over(o,np.dstack([np.clip(col,0,1),m]).astype(np.float32))
    return resize(o,W//k,H//k)
def stamp(c,pp):
    P=max(pp,40); o=L.outline('PAID','BigShouldersStencilDisplay' if 0 else 'SairaExtraCondensed',800,4.,.05,optical=.6).fit(w=4.7).at(0,0); m=L.raster(o,P,(-3.4,-2.2,3.4,2.2)); H,W=m.shape; y,x=np.mgrid[0:H,0:W]; x=(x+.5)/P-3.4; y=(y+.5)/P-2.2; h=o.height/2
    d=np.maximum(np.abs(x)-2.45,np.abs(y)-h-.12)-.22; ring=np.clip((.075-np.abs(d-.03))*P+.5,0,1); m=np.maximum(m,ring).astype(np.float32); s=rubber_stamp(m,P,c['stamp'],pressure=.62,ink=.5,tilt=.8,ghost=0,seed=14); return s,P
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp)
    if panel=='front':
        cv=place(cv,slot(c,pp),(geo.SLOT[0]+DX)*pp,SY*pp); r=receipt(c,pp); x,y=int(round((X0+DX)*pp)),int(round(Y0*pp)); return over(cv,r,x,y)
    if panel=='back':
        s,P=stamp(c,pp); return place(cv,s,39.6*pp,17.5*pp,w=s.shape[1]/P*pp,rot=-9)
