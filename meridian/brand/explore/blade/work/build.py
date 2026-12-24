from final import *
from kit import *
import final as F
from PIL import ImageFont,ImageDraw,Image
import cv2,shutil
OUT=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/blade/'
main=dict(sp=202,a=45,kw=77,L=322,r=37)
sm=dict(s=118,sp=214,a=40,kw=86,L=250,r=44,hol=2,w=0)
specs=[('option1',twelve(**main),'Meridian, Twelve'),('option2',noon(mode='dia'),'Meridian, Noon'),('option3',floor(),'Meridian, Floor line'),('best_small',twelve(**sm),'Meridian, Twelve, small-size cut')]
F.CUR.clear()
gen=[lambda:twelve(**main),lambda:noon(mode='dia'),lambda:floor(),lambda:twelve(**sm)]
G=[]
for (n,_,t),f in zip(specs,gen):
    F.CUR.clear();g,h,_=f();write(OUT+n+'.svg',g,h,t);G.append(full((g,h,0)))
shutil.copy(OUT+'option1.svg',OUT+'best.svg')
def file(n,size,k=1):
    s=open(OUT+n+'.svg').read();vb=[float(v) for v in re.search(r'viewBox="([^"]+)"',s)[1].split()];d_=re.search(r' d="([^"]+)"',s)[1]
    w=max(vb[2:]);cx,cy=vb[0]+vb[2]/2,vb[1]+vb[3]/2
    return svg_mask(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{cx-w/2} {cy-w/2} {w} {w}"><path fill-rule="evenodd" d="{d_}"/></svg>',size,size)
import re
for n,g in zip(('option1','option2','option3','best_small'),G):   # curve-export check vs polygon
    print(n,'max diff',float(np.abs(file(n,900)-ras(g,900,pad=.06)).mean()))
def silver(n,size):
    S3=size*2;m=file(n,S3);b=sdf(m);b=np.maximum(b,0)
    dist=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)
    bev=S3*.03;ht=np.where(dist<bev,dist,bev+ (dist-bev)*.55);ht=cv2.GaussianBlur(ht.astype(np.float32),(0,0),3.0)
    gx=cv2.Sobel(ht,cv2.CV_32F,1,0,ksize=3)/8;gy=cv2.Sobel(ht,cv2.CV_32F,0,1,ksize=3)/8
    nz=1/np.sqrt(1+gx**2+gy**2);nx,ny=-gx*nz,-gy*nz
    e=ny*.85+nx*.5+ .12*(noise(S3,S3,S3/5,3,3)-.5)
    v=np.interp(e,[-1,-.62,-.45,-.2,0,.2,.42,.6,1],[1,.97,.80,.55,.66,.30,.12,.34,.6])
    v=np.clip(v+.03*(noise(S3,S3,60,5,3)-.5),0,1)
    im=tone(v.astype(np.float32),['#0b0c0e','#4c4f54','#a9adb2','#f7f8f8'],m)
    return resize(im,size,size)
W,H=1800,1240;c=solid(W,H,'#ffffff')
over(c,solid(900,820,'#0a0a0a'),900,0)
L_=390
for i in range(3):
    n=f'option{i+1}'
    for side,col in((0,'#000'),(900,'#fff')):
        x0=side+i*300
        over(c,ink(file(n,L_)[:, 45:345],col),x0,50)
        x=x0+22
        for s in(96,48,24,16):
            over(c,ink(file(n,s),col),x,640-s);x+=s+14
over(c,solid(900,1,'#bbb'),0,480);over(c,solid(900,1,'#333'),900,480)
# small-size cut row
for side,col in((0,'#000'),(900,'#fff')):
    x=side+22
    for s in(96,48,24,16):
        over(c,ink(file('best_small',s),col),x,790-s);x+=s+14
# contexts
def cloth(w,h,hexc,seed):
    y,xx=np.mgrid[0:h,0:w].astype(np.float32);t=.5+.5*np.sin(xx*2.1)*np.sin(y*1.6+np.floor(xx/3)*2)
    f=noise(w,h,260,seed,3);g=(f-.5)*.09+(t-.5)*.07+(grain(w,h,seed)-.5)*.06
    a=solid(w,h,hexc);a[...,:3]=np.clip(a[...,:3]*(1+g[...,None]*1.6)+g[...,None]*.02,0,1);return a
# chest: 14 px/cm; back likewise: garment 58 cm wide panel
chest=cloth(600,420,'#1b2a22',1);pp=600/20   # 20 cm wide view, embroidery 3 cm wide => glyph
hpx=int(3.0*pp*(845/604)*1.12)
m=file('best',hpx*4);sh=resize(m,hpx,hpx)
yy,xx=np.mgrid[0:hpx*4,0:hpx*4];st=.86+.14*np.sin((xx+yy*.0)*0+ (yy)*2*math.pi/7)
emb=tone((m*0+st).astype(np.float32),['#9c8f6d','#d9cba4','#efe4c2'],m);emb=resize(emb,hpx,hpx)
over(chest,shadow(sh,1.5,2,1.6,'#000',.6),395-hpx//2,150-hpx//2);over(chest,emb,395-hpx//2,150-hpx//2)
over(c,chest,0,820)
back=cloth(600,420,'#e9e4d8',2);pb=420/62.0   # 62 cm tall view of back
hb=int(45*pb*1.12);over(back,ink(file('best',hb),'#141210',.96),300-hb//2,210-hb//2)
over(c,back,600,820)
pend=solid(600,420,'#121315');yy=np.linspace(0,1,420)[:,None,None];pend[...,:3]*=(1.6-yy*.9)
sv=silver('best',370);over(pend,shadow(sv,8,14,14,'#000',.8),115,25);over(pend,sv,115,25)
over(c,pend,1200,820)
save(OUT+'sheet.png',c)
im=Image.open(OUT+'sheet.png').convert('RGB');dr=ImageDraw.Draw(im)
ft=ImageFont.truetype(os.path.join(FONTS,sorted(f for f in os.listdir(FONTS) if 'Mono' in f)[0]),13)
for i,t in enumerate(('1  TWELVE (best)','2  NOON','3  FLOOR LINE')):
    dr.text((22+i*300,18),t,font=ft,fill='#555');dr.text((922+i*300,18),t,font=ft,fill='#999')
dr.text((260,770),'TWELVE, small-size cut (24 px and under, 8 mm etch)',font=ft,fill='#555');dr.text((1160,770),'small-size cut',font=ft,fill='#999')
dr.text((16,1218),'chest embroidery, 30 mm wide on a 20 cm crop',font=ft,fill='#cfd6cf');dr.text((616,1218),'back print, 45 cm on a 62 cm crop',font=ft,fill='#444');dr.text((1216,1218),'cast silver study',font=ft,fill='#999')
im.save(OUT+'sheet.png')
a=file('best',1000);save('best_big.png',on(ink(a,'#000'),'#fff'))
