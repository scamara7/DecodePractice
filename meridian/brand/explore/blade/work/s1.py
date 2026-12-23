from kit import *
s=100
# A: lancet arches symmetrical, two ended blade
def A(up=170,down=330,ox=185):
    blade=path((0,-250-up),bow((0,-250-up),(52,-60),-8),bow((52,-60),(0,250+down),-6),bow((0,250+down),(-52,-60),-6),bow((-52,-60),(0,-250-up),-8))
    side=P((ox-50,-160),(ox+50,-160),(ox+50,200),(ox-50,200))
    head=P((30,-150),(ox-45,-270),(ox+50,-165),(ox+50,-60),(ox-45,-165),(30,-80))
    foot=P((ox-85,195),(ox-5,115),(ox+85,205),(ox+5,290))
    return U(blade,S(U(side,head,foot))).difference(Point(0,-70).buffer(24))
# B: true textura m by nib, middle elongated
def B():
    w=140;g=[]
    for i,x in enumerate((-180,0,180)):
        t,b=(-250,250)
        if i==1:t,b=-250,520
        g.append(nib([(x-45,t+45),(x,t+90),(x,b-90),(x+45,b-45)] if i!=1 else [(x-45,t+45),(x,t+90),(x,300)],w))
        if i<2:g.append(nib([(x+20,-150),(x+150,-215)],w*.9,45).intersection(box(-400,-400,400,-60)) if 0 else P((x+40,-150),(x+175,-285),(x+175,-245),(x+40,-110)))
    b=P((-50,250),(50,180),(50,300),(0,560),(-50,340))
    return U(*g,b)
# C: point symmetric three minims, needle through
def C():
    def minim(x,h,w=96):
        top=P((x-w*.5-34,-h),(x+4,-h-86),(x+w*.5+38,-h),(x+w/2,-h+40),(x+w/2,0),(x-w/2,0),(x-w/2,-h+86-0))
        return U(top,R(top,(x,0)))
    n=P((0,-560),(50,-250),(50,250),(0,560),(-50,250),(-50,-250))
    return U(minim(-182,190),minim(182,190),n,P((-182,-140),(0,-280),(182,-140),(182,-100),(0,-190),(-182,-100)))
# D: void needle between two halves
def D():
    half=path((0,-300),(150,-300-0),(250,-190),(250,170),(300,225),(215,320),(125,225),(150,190),(150,-120),(95,-180),(60,-140),(60,330),(8,480),(0,480))
    v=path((0,-210),bow((0,-210),(20,60),0),(0,420),(-20,60))
    return S(half).difference(U(v,Point(0,-215).buffer(26)))
# E: M type, inward V, blade down
def E():
    blade=path((0,-190),(54,-90),bow((54,-90),(0,560),-10),bow((0,560),(-54,-90),-10))
    side=P((130,-190),(185,-300),(240,-190),(240,190),(285,235),(200,330),(112,235),(140,200),(140,-60),(30,40),(30,-80))
    return U(blade,S(side)).difference(dia(0,-60,44,90))
# F: curved broken arches, hooked
def F():
    blade=path((0,-520),bow((0,-520),(46,-120),6),(46,120),bow((46,120),(0,520),6),bow((0,520),(-46,120),6),(-46,-120),bow((-46,-120),(0,-520),6))
    side=path((40,-120),bow((40,-120),(150,-290),10),bow((150,-290),(245,-150),0),(245,150),(290,215),bow((290,215),(190,330),-10),bow((190,330),(110,200),-10),(150,160),(150,-130),bow((150,-130),(40,-20),10))
    return U(blade,S(side))
row([A(),B(),C()],'s1a.png',560);row([D(),E(),F()],'s1b.png',560)
