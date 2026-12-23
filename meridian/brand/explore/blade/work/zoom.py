from final import *
from kit import ink,over,solid,save
import cv2
small=full(twelve(s=118,sp=212,a=40,kw=86,L=250,r=44,hol=2,w=0))
small2=full(twelve(s=118,sp=216,a=36,kw=80,L=250,r=0.1,hol=2,w=0))
its=[full(twelve()),small,small2,full(noon(mode='dia')),full(floor())]
c=solid(1700,1100,'#fff')
for i,g in enumerate(its):
    y=0
    for s in(48,32,16):
        m=cv2.resize(ras(g,s),None,fx=320/s*(1 if s==48 else 1),fy=320/s,interpolation=cv2.INTER_NEAREST);over(c,ink(m,'#000'),i*335,y);y+=340
save('z.png',c)
