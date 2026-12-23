from r2 import *
out=[
 M(a=26,s=38,w=19,Rk=2.6,To=(52,-98,-78,4),leg=105,tail=62,hole=12,hy=-52),
 M(a=26,s=38,w=19,Rk=2.6,To=(56,-110,-60,8),leg=105,tail=62,cut=30),
 M(a=24,s=38,w=19,Rk=3.2,To=(46,-120,-70,8),leg=100,tail=75,cut=36,hole=11,hy=-46),
 M(a=20,s=46,w=23,Rk=3,To=(56,-104,-84,3),leg=100,tail=60,hole=14,hy=-50),
 M(a=20,s=46,w=23,Rk=3,To=(50,-116,-60,8),leg=90,tail=70,cut=40),
 M(a=26,s=34,w=17,Rk=2.6,To=(50,-100,-40,9),leg=100,tail=64,cut=30,boss=0),
 M(a=30,s=30,w=15,Rk=2.2,To=(48,-96,-60,6),leg=70,tail=62,cut=26),
 M(a=22,s=44,w=22,Rk=3,To=(60,-100,-100,0),leg=96,tail=60,hole=14,hy=-58),
]
g=out[5]; out[5]=U([g,disc(0,-84,15)])
sheet(out,'r2.png')
