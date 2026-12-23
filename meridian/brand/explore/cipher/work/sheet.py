from kit import *
import re
def load_svg(n): 
    s=open(f'../{n}.svg').read(); v=[float(x) for x in re.search(r'viewBox="([^"]+)"',s).group(1).split()]; return re.search(r' d="([^"]+)"',s).group(1),v
S={n:load_svg(n) for n in ('option1','option2','option2_small','option3')}
def mk(n,px,sq=True):
    d,v=S[n]; w,h=v[2],v[3]; s=max(w,h)
    return path_mask(d,px,px,((w-s)/2,(h-s)/2,s,s),rule='evenodd')
C=solid(1800,1200,'#d9d6d0')
def rect(x,y,w,h,c): over(C,solid(w,h,c),x,y)
def lab(t,x,y,c='#55524c',s=15): over(C,svg(f'<text x="0" y="{s}" font-family="Inter" font-size="{s}" fill="{c}">{t}</text>',560,s*1.5,fonts=True),x,y)
K='#0b0b0b'
for i,(n,t) in enumerate((('option1','1  The Crossing (best)'),('option2','2  Day / night seal'),('option3','3  Counter block'))):
    x=20+i*593
    rect(x,20,284,284,'#fff'); rect(x+290,20,284,284,K)
    m=mk(n,284); over(C,ink(m,'#000'),x,20); over(C,ink(m,'#fff'),x+290,20)
    rect(x,310,284,112,'#fff'); rect(x+290,310,284,112,K)
    for bx,c in ((x,'#000'),(x+290,'#fff')):
        q=bx+16
        for px in (96,48,24,16):
            nn='option2_small' if n=='option2' and px<=48 else n
            over(C,ink(mk(nn,px),c),q,310+56-px//2); q+=px+22
    lab(t+('   (48 px and under: ring-off small cut)' if i==1 else ''),x,428)
# ---- context : 1 cm = 11.5 px garments
Y=460; rect(20,Y,1760,720,'#bdb8af')
pc=10.0; BASE=C.copy()
def tee(cx,top,col,back=False):
    p=lambda x,y:(cx+x*pc,top+y*pc)
    f=lambda a:' '.join('%.1f %.1f'%p(*q) for q in a)
    n=1.8 if back else 7.5
    d=f'M{f([(-9,0)])}C{f([(-6,n),(6,n),(9,0)])}L{f([(27,5)])}C{f([(33,9),(38,19),(41,28)])}L{f([(28,33)])}L{f([(27.5,25)])}C{f([(28,40),(28,52),(28.5,66)])}C{f([(10,67.2),(-10,67.2),(-28.5,66)])}C{f([(-28,52),(-28,40),(-27.5,25)])}L{f([(-28,33)])}L{f([(-41,28)])}C{f([(-38,19),(-33,9),(-27,5)])}Z'
    m=path_mask(d,1800,1200,(0,0,1800,1200)); sh=noise(1800,1200,150,3 if back else 8,3)
    g=tone(np.clip(.5+(sh-.5)*.16+(grain(1800,1200,2)-.5)*.10,0,1),[mix(col,'#000000',.35),col,mix(col,'#ffffff',.08)],m)
    over(C,shadow(m,0,10,14,opacity=.28)); over(C,g)
    rn=[(-9,0),(-6,n),(6,n),(9,0)]; r=f'M{f([(-9.4,1.2)])}C{f([(-6.4,n+2.2),(6.4,n+2.2),(9.4,1.2)])}'
    over(C,ink(path_mask(r,1800,1200,(0,0,1800,1200),stroke=1.2),'#000',.35))
tee(455,Y-8+22,'#e9e4d8'); tee(1345,Y-8+22,'#141517',True)
# chest : 30 mm embroidery
w=int(3.0*pc*1.12); over(C,ink(mk('option1',w),'#1b2a24'),455+9.5*pc-w/2,Y+14+19*pc-w/2)
# back 45 cm tall -> scaled to 44 cm wide
w=int(45*pc*1.12); m=mk('option1',w); tx=np.clip(.97+(noise(w,w,3,4,1)-.5)*.03,0,1); over(C,ink(m*tx,'#e8e2d2'),1345-w/2,Y+14+7*pc)
# stitch loupe
R=340; m=mk('option1',R*2-130); M0=np.zeros((R*2,R*2),np.float32); M0[65:65+m.shape[0],65:65+m.shape[1]]=m
r=R*2; X,Yy=grid(r,r,center=False)
d=np.maximum(sdf(M0),0); hw=26.
wav=X*.10+(noise(r,r,70,5,2)-.5)*8+(noise(r,r,4,9,1)-.5)*1.6; ph=(Yy+wav)/4.2
thr=.5+.5*np.cos(ph*2*np.pi); prof=smoothstep(0,18,d)
lum=np.clip(.22+.42*thr*(.5+.5*prof)+.22*prof+(noise(r,r,9,3,2)-.5)*.18,0,1)
edge=np.clip(M0*(d>0)+0,0,1); rag=grow(blur(M0,1)+ (np.cos(ph*2*np.pi)*.12),0.6)
cloth=.5+.16*np.cos(X*2*np.pi/6)*np.cos(Yy*2*np.pi/7)+(noise(r,r,5,1,2)-.5)*.3
base=tone(np.clip(cloth,0,1),['#bdb7a8','#e9e4d8','#f4f1e8']); 
over(base,shadow(M0,5,7,5,opacity=.45)); over(base,tone(lum,['#0a120f','#1b2a24','#4d6a5c','#9db5a6'],rag))
D=300; b=resize(base,D,D); gx,gy=grid(D,D); circ=np.clip(D/2-np.hypot(gx,gy),0,1); 
cx,cy=900,1010; over(C,ink(np.clip(D/2+6-np.hypot(*grid(D+14,D+14)),0,1),'#f7f5f0'),cx-7-D/2,cy-7-D/2); over(C,knock(b,circ),cx-D/2,cy-D/2)
C[Y+720:]=BASE[Y+720:]; C[:Y]=BASE[:Y]; C[:,:20]=BASE[:,:20]; C[:,1780:]=BASE[:,1780:]
lab('30 mm chest embroidery, one thread',196,Y+690); lab('45 cm back print',1090,Y+690)
save('../sheet.png',C)
