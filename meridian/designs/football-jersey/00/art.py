import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *; import studio as st, functools
sys.path.insert(0,HERE); import bv00_dancers as D; _lay,_figs=D._lay,D._figs
def lay(cv,m,hx,k=1.): c=hex2rgb(hx); _lay(cv,np.asarray(m,np.float32),float(c[0]),float(c[1]),float(c[2]),float(k)); return cv
G='football-jersey'; CX=54.2; CY=44.5; CM=1.3; EX=1.10          # centre of the field; 1 metre of field = 1.3 cm of cloth
SK,HR,TP,LG,SH,SKT,HT,TR=range(8)
# ---------------------------------------------------------------- choreography
def polar(r,deg): a=np.radians(deg); return CX+r*EX*np.sin(a),CY-r*np.cos(a)      # EX: the body turns away at the sides, so the dial is cut a little wide
def front():
    F=[]
    for i in range(120): F.append((*polar(21.2,i*3),np.radians(i*3)+i*.35,D.SKIRTS[i%12],'ring' if i%10 else 'mark'))           # the minute track: 120 skirts, two to the minute
    for h in range(12):                                                                                                          # the hours: squads led by two rows of skirts, dancers behind; noon is two
        cols=[-.7,.7] if h else [-2.5,-1.1,1.1,2.5]
        for k,r in enumerate((18.8,17.45,16.1,14.75)):
            for x in cols:
                a=np.radians(h*30); ox,oy=polar(r,h*30); F.append((ox+x*np.cos(a),oy+x*np.sin(a),a+k*.4,D.SKIRTS[(k*3+h+int(x))%12],'hour'))
    for i in range(24): F.append((*polar(5.9,i*15+7.5),np.radians(i*15+7.5),(i*4)%D.NB+(D.NB if i%2 else 0),'hour')) if 2<=i<=21 else None      # the inner circle opens at midnight
    for k,xs in enumerate(((-2.1,-.7,.7,2.1),)*3+((-.7,.7),)*2+((0,),)):                                                         # both hands, one on top of the other: midnight
        for x in xs: F.append((CX+x,CY-5.5-k*1.36,0.,D.SKIRTS[(k*5+int(x*2))%12],'hand'))
    return F
def digits():
    """block 12 as polygons in cm, on the back"""
    s=7.6; t,b=16.5,60.5; x=CX-20.5
    one=[(x,t+9.5),(x+7.2,t),(x+7.2+s,t),(x+7.2+s,b),(x+7.2,b),(x+7.2,t+10.4),(x+2.6,t+13.2)]; one=[(x,t+7.2),(x+6.0,t),(x+6.0+s,t),(x+6.0+s,b),(x+6.0,b),(x+6.0,t+10.6),(x,t+14.2)]
    x0,x1=CX-3.6,CX+20.6; c=4.2; m=t+20.5
    two=[(x0,t+c),(x0+c,t),(x1-c,t),(x1,t+c),(x1,m-1),(x1-c*1.1,m+c-.4),(x0+s,b-14.5),(x0+s,b-s),(x1,b-s),(x1,b),(x0,b),(x0,b-16.6),(x0+c*1.1,b-21.4),(x1-s,m-4.6),(x1-s,t+s),(x0+s,t+s),(x0+s,t+13),(x0,t+13)]
    return [one,two]
def back():
    F=[]; q=24; W,H=int(108.4*q),int(82*q)
    for di,poly in enumerate(digits()):
        m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.round(np.array(poly)*q).astype(np.int32)],255); d=cv2.distanceTransform(m,cv2.DIST_L2,5)/q
        for ri,(dep,sp) in enumerate(((.62,1.34),(2.02,1.5),(3.36,1.55))):
            cs,_=cv2.findContours((d>dep).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
            for c in cs:
                p=c[:,0].astype(float)/q; p=np.vstack([p,p[:1]]); L=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
                if L[-1]<2: continue
                n=max(int(round(L[-1]/sp)),2); u=(np.arange(n)+.5*(ri%2))*L[-1]/n; x=np.interp(u,L,p[:,0]); y=np.interp(u,L,p[:,1])
                keep=[]
                for i in range(n):
                    if all((x[i]-x[j])**2+(y[i]-y[j])**2>1.0**2 for j in keep): keep.append(i)
                for i in keep:
                    e=.5; tx=np.interp((u[i]+e)%L[-1],L,p[:,0])-np.interp((u[i]-e)%L[-1],L,p[:,0]); ty=np.interp((u[i]+e)%L[-1],L,p[:,1])-np.interp((u[i]-e)%L[-1],L,p[:,1]); a=np.arctan2(ty,tx)
                    if ri==0: F.append((x[i],y[i],a+i*.4,D.SKIRTS[i%12],'edge'))
                    else: F.append((x[i],y[i],a,int(u[i]*.8+ri*5)%D.NB+(D.NB if i%2 else 0),'fill'))
    k=min((i for i,f in enumerate(F) if f[4]=='edge'),key=lambda i:np.hypot(F[i][0]-(CX-3.6),F[i][1]-54.5)); LATE.append(F[k][:2]); F.pop(k)          # one place in the line is still empty
    F.append((CX-14.2,70.6,np.radians(38),D.RUN,'late')); return F
LATE=[]
@functools.lru_cache(4)
def cast(panel): F=front() if panel=='front' else back(); return np.array([f[:4] for f in F],np.float64),[f[4] for f in F]
# ---------------------------------------------------------------- the stadium
LAMPS=[(47,30,.46),(128,34,.22),(-52,33,.17),(222,36,.15)]                 # direction the shadow falls (screen degrees), elevation, share of the light
def lin(h): return hex2rgb(h)**2.2
@functools.lru_cache(4)
def shade(panel,P):
    """light that reaches the ground, 0..1, with every dancer's four shadows in it"""
    I,_=cast(panel); W,H=st.size(G,panel,P); L=np.zeros((H,W),np.float32)
    for a,e,w in LAMPS: s=D.shadows(I,W,H,P,CM,np.radians(a),e); L+=w*(1-cv2.GaussianBlur(s,(0,0),max(.018*P,.3)).astype(np.float32)/255)
    return L
@functools.lru_cache(4)
def turf(panel,P):
    W,H=st.size(G,panel,P); q=min(P,60); w,h=int(W*q/P),int(H*q/P); g=rng(5); b=g.random((h,w),dtype=np.float32); b=.55*blur(b,.03*q)+.45*cv2.GaussianBlur(b,(0,0),sigmaX=.02*q,sigmaY=.10*q); b=(b-b.mean())/b.std(); c=noise(w,h,2.2*q,3,3); c=(c-c.mean())/c.std(); t=b*.6+c*.5; return cv2.resize(t,(W,H),interpolation=cv2.INTER_LINEAR)
@functools.lru_cache(4)
def lines(panel,P):
    """yard lines every 5 yards, hash marks, sideline numerals"""
    from PIL import Image,ImageDraw,ImageFont
    W,H=st.size(G,panel,P); m=np.zeros((H,W),np.uint8); R=lambda x0,y0,x1,y1: cv2.rectangle(m,(int(x0*P*16),int(y0*P*16)),(int(x1*P*16),int(y1*P*16)),255,-1,cv2.LINE_AA,4)
    for k in range(-12,13): y=CY+k*5.17; R(0,y-.075,CX*2,y+.075)
    for k in range(-60,61):
        if k%5:
            y=CY+k*1.034
            for x in (CX-3.4,CX+3.4,CX-27,CX+27): R(x-.38,y-.045,x+.38,y+.045)
    f=ImageFont.truetype(f'{st.S}/fonts/Graduate-400.ttf',int(3.2*P))
    for k in range(-4,5):
        n=str(50-abs(k)*10); y=CY+k*10.34
        for sd in (-1,1):
            for ch,o in ((n[0],-1),(n[1],1)):
                im=Image.new('L',(int(4*P),int(4*P))); ImageDraw.Draw(im).text((2*P,2*P),ch,255,f,anchor='mm'); a=np.array(im.rotate(-90 if sd<0 else 90)); X=int((CX+sd*30.5)*P-a.shape[1]/2); Y=int((y-o*1.45*sd)*P-a.shape[0]/2)
                y0,y1=max(Y,0),min(Y+a.shape[0],H); x0,x1=max(X,0),min(X+a.shape[1],W)
                if y1>y0 and x1>x0: m[y0:y1,x0:x1]=np.maximum(m[y0:y1,x0:x1],a[y0-Y:y1-Y,x0-X:x1-X])
    return m.astype(np.float32)/255
def stage(cv,P,c,Lg):
    """the empty stage: twelve sides, one spotlight, one microphone"""
    H,W=cv.shape[:2]; k=c['stage']; an=np.radians(np.arange(12)*30+15); pts=lambda r,dx=0,dy=0: np.stack([CX+dx+r*EX*np.sin(an),CY+dy-r*np.cos(an)],1)
    def pol(p): m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.round(np.asarray(p)*P*16).astype(np.int32)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
    s=np.zeros((H,W),np.uint8)
    for t in np.linspace(0,1,14): s=np.maximum(s,(pol(pts(4.1,1.25*t,1.35*t))*255).astype(np.uint8))
    cv=lay(cv,blur(s.astype(np.float32)/255,.04*P),c['shade'],c['stage_sh']); cv=lay(cv,pol(pts(4.1)),k['rim']); cv=lay(cv,pol(pts(3.86)),k['deck'])
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32)/P if P<30 else (np.arange(H,dtype=np.float32)[:,None]/P,np.arange(W,dtype=np.float32)[None]/P)
    deck=pol(pts(3.86)); seam=(np.abs(((xx-CX+.55)%1.1)-.55)<.022)|(np.abs(((yy-CY+.55)%1.1)-.55)<.022); cv=lay(cv,deck*seam,k['rim'],.35)
    for i in range(12):
        for r,rad in ((3.98,.05),): x,y=polar(r,i*30+15); q=np.zeros((H,W),np.uint8); cv2.circle(q,(int(x*P*16),int(y*P*16)),int(rad*P*16),255,-1,cv2.LINE_AA,4); cv=lay(cv,q.astype(np.float32)/255,k['bulb'])
    r=np.hypot((xx-CX-.15)/EX,(yy-CY-.1)*1.0); pool=smoothstep(2.25,2.0,r); ring=np.exp(-((r-1.98)/.10)**2)*.6; cv=lay(cv,np.clip(smoothstep(3.6,1.7,r)*.30*deck,0,1),k['pool']); cv=lay(cv,pool*(.80+.20*smoothstep(2,0,r)),k['pool'])
    m=pol([(CX-.03,CY-.02),(CX+.03,CY+.03),(CX+1.42,CY+1.32),(CX+1.36,CY+1.38)]); q=np.zeros((H,W),np.uint8)
    for (x,y,rd) in ((CX,CY,.21),(CX+1.42,CY+1.38,.15),(CX+1.33,CY+1.29,.10)): cv2.circle(q,(int(x*P*16),int(y*P*16)),int(rd*P*16),255,-1,cv2.LINE_AA,4)
    cv=lay(cv,np.maximum(m,q.astype(np.float32)/255),k['deck'])
    for (x,y,rd,h) in ((CX,CY,.12,k['rim']),(CX-.02,CY-.02,.08,k['bulb'])): q=np.zeros((H,W),np.uint8); cv2.circle(q,(int(x*P*16),int(y*P*16)),int(rd*P*16),255,-1,cv2.LINE_AA,4); cv=lay(cv,q.astype(np.float32)/255,h)
    return cv
SKINS=['#f0c8a4','#d9a077','#b9784c','#8a5230','#5c3520','#40241a']; HAIRS=['#14110f','#14110f','#2a1a12','#4a2c18','#c79a55','#14110f','#b0452a','#d8d2c8']
def palettes(kinds,c):
    g=rng(77); n=len(kinds); A=np.zeros((n,8,3),np.float32); SKL=[lin(h) for h in SKINS]; HL=[lin(h) for h in HAIRS]
    for i,kd in enumerate(kinds):
        o=c['wear'][kd if kd in c['wear'] else 'fill']; o=o[int(g.integers(len(o)))]; A[i,SK]=SKL[int(g.integers(6))]; A[i,HR]=HL[int(g.integers(8))]
        for s,h in zip((TP,LG,SKT,TR,HT,SH),o): A[i,s]=lin(h)
        A[i,TP:]*=g.uniform(.88,1.06)
    return A
def art(panel,c,pp):
    k=max(1,int(np.ceil(28/pp))); P=pp*k; W,H=st.size(G,panel,P); cv=np.zeros((H,W,4),np.float32); L=shade(panel,P); tf=turf(panel,P); ln=lines(panel,P); X=np.arange(W,dtype=np.float32)[None]/P; Y=np.arange(H,dtype=np.float32)[:,None]/P
    fall=np.exp(-(((X-CX)/c['pool'][0])**2+((Y-(CY if panel=='front' else 42))/c['pool'][1])**2)**1.5); mow=(np.floor((Y-CY)/5.17)%2).astype(np.float32)
    if c.get('lit'): cv=lay(cv,np.clip(fall*c['lit_a']*(1+.17*tf)*(1-.22*mow)*L**1.35,0,1),c['lit'])
    else: cv=lay(cv,np.clip((mow*.55+.22*tf)*c['mow_a'],0,1)*np.ones((H,W),np.float32),c['mow'])
    cv=lay(cv,ln*c['line_a']*np.clip(.86+.10*tf,0,1)*((.10+.90*L)*np.clip(fall*1.15+.12,0,1) if c.get('lit') else 1),c['line'])
    if c.get('shade_a'): cv=lay(cv,np.clip((1-L)*c['shade_a'],0,.95)*np.ones((H,W),np.float32),c['shade'])
    if panel=='front': cv=stage(cv,P,c,L)
    if panel=='back' and c.get('tracks'):                                   # the late one's own footprints, in from the hem
        q=np.zeros((H,W),np.uint8)
        for i in range(11):
            t=.62*i+.75; a=np.radians(38); x=CX-14.2-np.sin(a)*t*1.0+(.16 if i%2 else -.16)*np.cos(a); y=71.6+np.cos(a)*t*1.25; cv2.ellipse(q,(int(x*P*16),int(y*P*16)),(int(.085*P*16),int(.19*P*16)),38,0,360,255,-1,cv2.LINE_AA,4)
        cv=lay(cv,q.astype(np.float32)/255,c['shade'],c['tracks'])
    I,kinds=cast(panel); out=np.zeros((H,W,4),np.float32); LL=[]
    for (a,e,w),col in zip(LAMPS,c['lamps']): a=np.radians(a); e=np.radians(e+14); LL.append([-np.cos(a)*np.cos(e),-np.sin(a)*np.cos(e),np.sin(e),*(lin(col)*w*c['power'])])
    D.draw(out,I,palettes(kinds,c),D.sprites(),float(P),CM,float(D.PXM),np.float32(LL),float(c['amb']),0)
    _figs(cv,out) 
    if k>1: q=cv.copy(); q[...,:3]*=q[...,3:]; w,h=st.size(G,panel,pp); q=cv2.resize(q,(w,h),interpolation=cv2.INTER_AREA); a=q[...,3:]; cv=np.concatenate([np.clip(q[...,:3]/np.maximum(a,1e-4),0,1),np.clip(a,0,1)],-1)
    return cv
# wear: kind -> outfits (top, trousers, skirt, trim, hat, shoes)
W4=['#fff4e0','#ffe9c8','#cfe0ff','#ffe2c2']
META=dict(id='football-jersey-00', garment=G, hour='00', name='Blimp View',
  line='The halftime show from the blimp. The dancers are the clock, the stage is empty, and one of them is late.',
  story='Shot straight down at half time. The front is a clock with both hands at midnight: 120 spinning skirts for the minute track, squads for the hours, and a round stage in the middle with a spotlight, a microphone and nobody at it. On the back 500 more dancers form the 12. There is one gap in the line, and one person running for it.',
  technique='All-over dye-sublimated field on heavy football mesh, dancers over-printed in opaque water-based colour so they sit on top of the turf.', print='All-over, front, back and sleeves; yard lines match at the side seams. Front clock 47 x 43 cm, centred 44.5 cm down. Back number 12, 41 x 44 cm, top edge 13 cm below the collar.',
  hero='back', lead=4, crop=('back',44,30),
  colors=[
  dict(lat='66N',name='Snow Game',garment='#e6edf2',swatch=['#e8451c','#16264f','#8fb0d8'],line='#5f8fd0',line_a=.62,mow='#b9d0e6',mow_a=.5,tracks=.55,shade='#1f4f9c',shade_a=.88,pool=(40,44),power=1.56,amb=.42,lamps=['#fff2dc','#ffffff','#d8e6ff','#ffffff'],stage_sh=.55,
    stage=dict(rim='#dfe7ee',deck='#121a33',bulb='#ffffff',pool='#fff6e2'),
    wear=dict(ring=[('#16264f','#16264f','#16264f','#e6edf2','#16264f','#ffffff')],mark=[('#e8451c','#16264f','#e8451c','#ffffff','#e8451c','#ffffff')],hour=[('#16264f','#1d3068','#16264f','#ffffff','#e8451c','#ffffff')],noon=[('#e8451c','#c93410','#e8451c','#ffffff','#16264f','#ffffff')],hand=[('#e8451c','#16264f','#e8451c','#ffd9c4','#e8451c','#ffffff')],
      edge=[('#16264f','#16264f','#16264f','#e6edf2','#16264f','#ffffff')],fill=[('#e8451c','#d23a12','#e8451c','#ffffff','#e8451c','#ffffff'),('#f25a22','#d23a12','#e8451c','#ffffff','#16264f','#ffffff')],late=[('#ffc21a','#16264f','#ffc21a','#ffffff','#16264f','#ffffff')])),
  dict(lat='23N',name='Dust Bowl',garment='#d9a861',swatch=['#fff3dc','#3a1c10','#9c3d16'],line='#fff3dc',line_a=.8,mow='#b9813a',mow_a=.42,tracks=.5,shade='#43200e',shade_a=.86,pool=(40,44),power=1.72,amb=.36,lamps=['#fff0d0','#ffffff','#ffe6c8','#ffffff'],stage_sh=.6,
    stage=dict(rim='#fff3dc',deck='#2a140b',bulb='#ffffff',pool='#fff0c4'),
    wear=dict(ring=[('#fff3dc','#fff3dc','#fff3dc','#9c3d16','#fff3dc','#ffffff')],mark=[('#3a1c10','#3a1c10','#3a1c10','#fff3dc','#3a1c10','#ffffff')],hour=[('#fff3dc','#e9d7b4','#fff3dc','#9c3d16','#9c3d16','#ffffff')],noon=[('#9c2f10','#7c230a','#9c2f10','#fff3dc','#fff3dc','#ffffff')],hand=[('#9c2f10','#7c230a','#a8330f','#fff3dc','#9c2f10','#ffffff')],
      edge=[('#5a1c0a','#5a1c0a','#6e220a','#fff3dc','#5a1c0a','#ffffff')],fill=[('#fff6e4','#f3e3c4','#fff3dc','#9c3d16','#9c3d16','#ffffff'),('#fff6e4','#fff3dc','#fff3dc','#9c3d16','#fff3dc','#ffffff')],late=[('#1f6f78','#143f4a','#1f6f78','#ffffff','#143f4a','#ffffff')])),
  dict(lat='0',name='Hot Turf',garment='#e8187a',swatch=['#fff200','#ffffff','#4a0a4e'],line='#ffffff',line_a=.8,mow='#c00a62',mow_a=.55,shade='#4a0650',shade_a=.88,pool=(40,44),power=1.79,amb=.40,lamps=['#fff8e0','#ffffff','#ffe0f0','#ffffff'],stage_sh=.6,
    stage=dict(rim='#ffffff',deck='#2a0632',bulb='#fff200',pool='#fffbd0'),
    wear=dict(ring=[('#ffffff','#ffffff','#ffffff','#ff9ad0','#ffffff','#ffffff')],mark=[('#ffe600','#ffe600','#ffe600','#ffffff','#ffe600','#ffffff')],hour=[('#ffffff','#f4e6ff','#ffffff','#ffe600','#ffe600','#ffffff')],noon=[('#ffe600','#ffd000','#ffe600','#ffffff','#ffffff','#ffffff')],hand=[('#ffe600','#ffd000','#ffe600','#ffffff','#ffe600','#ffffff')],
      edge=[('#ffffff','#ffffff','#ffffff','#ff9ad0','#ffffff','#ffffff')],fill=[('#ffe600','#ffd800','#ffe600','#ffffff','#ffffff','#ffffff')],late=[('#22d3ee','#0a6d8a','#22d3ee','#ffffff','#0a6d8a','#ffffff')])),
  dict(lat='23S',name='Practice Ran Long',garment='#3d4526',swatch=['#ffb02e','#f3e6c8','#1a1e0e'],line='#e9dfb8',line_a=.6,mow='#2c331a',mow_a=.6,shade='#0d1006',shade_a=.9,pool=(40,44),power=1.87,amb=.34,lamps=['#ffd9a0','#ffe9c8','#e8e6ff','#ffffff'],stage_sh=.7,
    stage=dict(rim='#f3e6c8',deck='#14170b',bulb='#ffe2a0',pool='#ffe9b8'),
    wear=dict(ring=[('#f3e6c8','#f3e6c8','#f3e6c8','#c98a2a','#f3e6c8','#ffffff')],mark=[('#ff9d1e','#ff9d1e','#ff9d1e','#fff','#ff9d1e','#ffffff')],hour=[('#f3e6c8','#d9caa2','#f3e6c8','#ffb02e','#ffb02e','#ffffff')],noon=[('#ff9d1e','#e8860e','#ff9d1e','#f3e6c8','#f3e6c8','#ffffff')],hand=[('#ff9d1e','#e8860e','#ff9d1e','#f3e6c8','#ff9d1e','#ffffff')],
      edge=[('#e8741a','#c85c0e','#f08a1a','#f3e6c8','#c85c0e','#ffffff')],fill=[('#fbf0d8','#ecdfbc','#f3e6c8','#e8741a','#e8741a','#ffffff')],late=[('#c23a1e','#6e1c0c','#c23a1e','#ffffff','#6e1c0c','#ffffff')])),
  dict(lat='66S',name='Night Game',garment='#0c0e0d',swatch=['#1f6b46','#f4f6f2','#ff4a2a'],lit='#15693f',lit_a=.9,line='#dff5e6',line_a=.8,shade='#000000',shade_a=0,pool=(27,30),power=1.87,amb=.34,lamps=['#f2f8ff','#ffffff','#e2ecff','#ffffff'],stage_sh=.8,
    stage=dict(rim='#c9d3d0',deck='#090b0a',bulb='#ffffff',pool='#fffbea'),
    wear=dict(ring=[('#f4f6f2','#f4f6f2','#f4f6f2','#aab8b0','#f4f6f2','#ffffff')],mark=[('#ff4a2a','#ff4a2a','#ff4a2a','#fff','#ff4a2a','#ffffff')],hour=[('#f4f6f2','#dfe6e0','#f4f6f2','#ff4a2a','#ff4a2a','#ffffff')],noon=[('#ff4a2a','#e03a1c','#ff4a2a','#ffffff','#ffffff','#ffffff')],hand=[('#ff4a2a','#e03a1c','#ff4a2a','#ffffff','#ff4a2a','#ffffff')],
      edge=[('#ff4a2a','#e03a1c','#ff4a2a','#ffffff','#e03a1c','#ffffff')],fill=[('#f8faf6','#e8eee8','#f4f6f2','#ff4a2a','#f4f6f2','#ffffff')],late=[('#ffd21a','#c79a00','#ffd21a','#ffffff','#c79a00','#ffffff')]))])
