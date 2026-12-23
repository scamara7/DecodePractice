from mark import *
A=dict(a=26,s=48,w=23,Rk=3.8,px=51,py=-140,vx=-5,vy=-52,hy=-80,hr=18,tip=162,th=80)
hs=[trap(**A,slope=0),trap(**A,slope=25),blade(a=26,s=44,w=20,Rk=3.6,px=49,py=-138,vy=-60,leg=92,fh=66,tip=168,th=88)]
print([h.gap for h in hs[:2]])
gs=[poly_of(h) for h in hs]
S=solid(2100,900,'#fff')
for i,g in enumerate(gs):
    k=rast(g,800); over(S,k,i*700+(700-k.shape[1])/2,50)
save('r11.png',S)
T=solid(1500,520,'#fff')
for i,g in enumerate(gs):
    x=i*500
    over(T,rast(g,200,square=True),x+10,10); b=solid(220,220,'#111'); over(b,rast(g,200,'#ffffff',square=True),10,10); over(T,b,x+230,0)
    for j,s in enumerate((48,32,24,16)):
        k=rast(g,s,square=True); z=np.repeat(np.repeat(k,3,0),3,1); over(T,z,x+10+sum([48,32,24,16][:j])*3+j*8,240); over(T,k,x+10+j*60,440)
save('r11s.png',T)
