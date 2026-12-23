from lance import *
G=[('a',lanc(px=.31,up=.55,rx=.64)),('b',lanc(px=.29,up=.52,rx=.66,tip=-1.28)),('c',lanc(px=.34,up=.55,rx=.65,half=36,ap=hr(11)[1]-.5/t(36))),
('d',lanc(px=.36,up=.50,rx=.64,half=30,ap=0.0)),('e',seal(legx=.466)),('f',seal(legx=.466,th=.24,ov=.06))]
contact_marks(G,'work/r8.png',cell=600,cols=3)
