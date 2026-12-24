from r12 import fit, ring
from mark import *
from PIL import Image, ImageDraw, ImageFont
import shutil
OUT=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/window/'
o1=fit(12.5,a=28,s=48,w=23,hr=19,Rk=4,px=51,py=-150,vy=-10,hy=-84,leg=84,tip=162,th=90)
o2=blade(a=26,s=46,w=20,Rk=4,px=48,py=-150,vy=-56,leg=88,fh=68,tip=168,th=96)
o3=ring(a=37,s=30,w=14.5,ro=31,ri=16.5,by=-108,py=-128,px=54,vx=-3,vy=-42,leg=88,tip=164,th=88)
alt=fit(12.5,a=28,s=48,w=23,hr=19,Rk=4,px=51,py=-150,vy=-10,hy=-84,leg=84,tip=162,th=90,slope=22)
def export(h,name):
    g=poly_of(h); x0,y0,x1,y1=g.bounds; m=.06*max(x1-x0,y1-y0); ox,oy=m-x0,m-y0
    d=d_of(h,ox,oy)
    if hasattr(h,'hole'):
        cx,cy,r=h.hole; g=g.difference(disc(cx,cy,r)); cx+=ox;cy+=oy
        d+='M%.3f %.3fA%g %g 0 1 1 %.3f %.3fA%g %g 0 1 1 %.3f %.3fZ'%(cx-r,cy,r,r,cx+r,cy,r,r,cx-r,cy)
    W,H=x1-x0+2*m,y1-y0+2*m
    s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %.3f %.3f"><path fill="#000" fill-rule="evenodd" d="%s"/></svg>\n'%(W,H,d)
    open(OUT+name,'w').write(s); return s,W,H,g,d
E1,E2,E3=[export(h,n) for h,n in((o1,'option1.svg'),(o2,'option2.svg'),(o3,'option3.svg'))]
EA=export(alt,'option1_raked_feet.svg'); shutil.copy(OUT+'option1.svg',OUT+'best.svg')
def R(E,h,fg='#000000',sq=False):
    s,W,H,g,d=E; v=(0,0,W,H)
    if sq: S=max(W,H); v=(-(S-W)/2,-(S-H)/2,S,S)
    return svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{v[0]} {v[1]} {v[2]} {v[3]}"><path fill="{fg}" fill-rule="evenodd" d="{d}"/></svg>',round(h*v[2]/v[3]),h)
if __name__=='__main__':
    g=E1[3]; x0,y0,x1,y1=g.bounds; print('w,h',x1-x0,y1-y0,'gap',o1.gap,'area ratio',g.area/((x1-x0)*(y1-y0)))
    a=np.linspace(0,math.pi,400); hole=(0,-84)
    from shapely.geometry import LineString
    li=lancet(51,28,0,4*28,84); print('hole wall',li.distance(disc(0,-84,19)))
    for E in(E1,E2,E3,EA): 
        m=R(E,1500)[...,3]; print(m.shape,abs(m-m[:,::-1]).max())
    S=solid(2400,1300,'#fff')
    for i,E in enumerate((E1,E2,E3,EA)): k=R(E,740); over(S,k,i*600+(600-k.shape[1])/2,20); 
    x=30
    for i,E in enumerate((E1,E2,E3,EA)):
        for j,s in enumerate((64,32,16)): k=R(E,s,sq=True); z=np.repeat(np.repeat(k,4,0),4,1); over(S,z,i*600+20+[0,260,400][j],800)
        k=R(E,190,'#ffffff',True); b=solid(200,200,'#0c0c0c'); over(b,k,5,5); over(S,b,i*600+300,1080); over(S,R(E,32,sq=True),i*600+40,1150); over(S,R(E,16,sq=True),i*600+100,1158)
    save('final_check.png',S)
