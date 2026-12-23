from arc import *
v=[dict(ov=200,w=114,sp=620,RR=1.05,hy=480,fl=12,fh=260,over=40,H=1060,g=30),dict(ov=200,w=114,sp=620,RR=1.3,hy=560,fl=12,fh=260,over=60,H=1060,g=30),dict(ov=214,w=126,sp=620,RR=1.15,hy=520,fl=0,over=50,H=1060,g=34)]
gs=[build(bars=0,**k) for k in v]
save('s5.png',contact([tile(g,800) for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs]+[on(resize(tile(g,16),16,16),'#fff') for g in gs],3))
