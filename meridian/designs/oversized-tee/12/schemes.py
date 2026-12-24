from paint import BAY
day=lambda lo,hi=1.12: (lambda b: lo+(hi-lo)*((BAY[b]+1)/2)**1.1)
S={}
S['66N']=dict(garment='#dbe3e6',glass={'edge':['#1b3f7a','#dfeef2'],'field':['#3f93bd','#2f7fae','#5fb0cf','#4a9ac6'],'halo':['#12305e','#e9f2f0'],'moon':'#fbf4e2','dark':'#16315f','low':'#e6dcf2','wheel':['#bfe0ea','#dff0f0','#a5cfe0','#cfdcf0'],'hub':'#fbfaf0','span':['#14315f','#1b4078','#173a6c'],'hour':'#f7f2e4','min':['#5fa9cc','#7fbfd9'],'sun':'#fffdf2','ray':'#f3f0e2','sky':['#2b72a8','#235f94'],'slit':'#cfeaf4',
  ('field',0):['#cfe9ef','#bfe0ec']},metal=dict(frame='#dfe6ee',wheels='#6f7f96',blued='#2a4fb0',jewel='#ff2a5a'),bay=day(.62),gain=1.75,expo=1.6)
S['23N']=dict(garment='#d3bf98',glass={'edge':['#7d2f16','#e9d3a2'],'field':['#b04a1c','#9c3c18','#c25f22','#a84a26'],'halo':['#3a2a22','#f0dcae'],'moon':'#fff0cc','dark':'#4a332a','low':'#e7a63c','wheel':['#e6cf9c','#dcbb7c','#efdcb4','#d8b070'],'hub':'#fff0c8','span':['#5a4438','#4a382f','#6a5244'],'hour':'#ffe9b4','min':['#c9702a','#b85a20'],'sun':'#fff4d2','ray':'#ffd98a','sky':['#8a3517','#74290f'],'slit':'#ffe2a0',
  ('field',0):['#ecc170','#e3b05a']},metal=dict(frame='#d9cdbb',wheels='#6a4a35',blued='#3b2a24',jewel='#e8331c'),bay=day(.60),gain=1.75,expo=1.5)
S['0']=dict(garment='#e39a12',glass={'edge':['#ffb21a','#1b3bbf'],'field':['#b40a1e','#c8142a','#9e0820','#d2202a','#b80c34'],'halo':['#1b3bbf','#ffc93a'],'moon':'#fff3c8','dark':'#221a78','low':'#ffb21a','wheel':['#ffb01c','#f58a0c','#ffc640','#ee7410','#ffa414'],'hub':'#ffe88a','span':['#132a9a','#1a35b4','#10237e','#2247c4','#2a2a9c'],'hour':'#ff3a2a','min':['#d8142c','#c00e2a','#e82a30'],'sun':'#fffbe0','ray':'#ffd23c','sky':['#b80c22','#980a20'],'slit':'#ffd35a',
  ('field',0):['#ff5a2a','#ff7a2c','#ff4a30']},metal=dict(frame='#dfe2e8',wheels='#5a5560',blued='#2440a8',jewel='#ff1c38'),bay=day(.66),gain=1.9,expo=1.6)
S['23S']=dict(garment='#4b2a22',glass={'edge':['#e39a2c','#0f5a50'],'field':['#1d8f7c','#167a70','#2aa088','#12706c'],'halo':['#0c3f3e','#f2b546'],'moon':'#ffeec2','dark':'#123c46','low':'#ef9d2a','wheel':['#0f5a58','#146a62','#0c4c4e'],'hub':'#ffd884','span':['#d9822a','#c46a20','#e8982e'],'hour':'#ffdf9a','min':['#2fae93','#25967f'],'sun':'#fff6d8','ray':'#ffc654','sky':['#146a62','#0f5650'],'slit':'#ffcf6e',
  ('field',0):['#7fdcb4','#97e4bc']},metal=dict(frame='#d8d2c8',wheels='#f0b070',blued='#1f5a5c',jewel='#ff4a24'),bay=day(.58),gain=2.0,expo=1.6)
S['66S']=dict(garment='#0b0b0d',glass={'edge':['#1c1f26','#2c313a'],'field':['#14171d','#101318','#1a1e25'],'halo':['#0f1115','#3c434e'],'moon':'#4c545f','dark':'#0b0c0f','low':'#2a2f38','wheel':['#1b1e24','#23272f','#15181d'],'hub':'#3a414c','span':['#0f1115','#14171c'],'hour':'#59626e','min':['#262b33'],'sun':'#6a727c','ray':'#2e343d','sky':'#12151a','slit':'#59626e',
  ('field',0):['#ffb02e','#ffc04a','#ff9a1e'],('edge',0):['#ff7a18','#ffe08a'],('halo',0):['#c8321a','#ffd76a'],('moon',0):'#fffbe6',('low',0):'#ff5a1c',('hour',0):'#ffd76a'},metal=dict(frame='#c9cfd8',wheels='#9aa2ae',blued='#39424f',jewel='#ff1c30'),bay=lambda b:1.,gain=2.1,expo=1.5,pivot=.36)

S['66N']['spill']=dict(body=.85,k=.60,keep=.04,amt=.72,ref=.40,sat=2.1,tint=(.86,.95,1.))
S['23N']['spill']=dict(body=.85,k=.56,keep=.04,amt=.70,ref=.40,sat=2.2)
S['0']['spill']=dict(body=.5,k=.85,keep=.02,amt=.80,ref=.40)
S['23S']['spill']=dict(body=.9,k=.60,keep=.02,amt=.74,ref=.50)
S['66S']['spill']=dict(body=1.,k=1.,keep=.02,amt=.95,only=1,sy=1.75,sx=1.45,soft=.30,dy=54,dx=5.,ref=1.5,pow=.9,sat=1.,tint=(1.,.90,.62),glow=.75,skew=.16,fade=(80.5,72))
