import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import studio as st
im=load('cache/crude.png'); w=im.shape[1]//2; A={'front':im[:,:w].copy(),'back':im[:,w:].copy()}
o=[st.mockup('wide-leg-pants',v,A,dict(garment='#1d3b2f')) for v in ('front','back')]; o=np.hstack(o); save('cache/m.png',resize(o,1500,o.shape[0]*1500/o.shape[1]))
