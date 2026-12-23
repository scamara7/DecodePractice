import sys; sys.path.insert(0,'.'); import studio as st, numpy as np, json
from atelier.core import *
G=['essential-tee','youth-tee','walking-tee','oversized-tee','cotton-shorts','wide-leg-pants','wide-leg-unisex','basketball-jersey','football-jersey','sweatshirt','hoodie','oversized-hoodie','button-up']
only=sys.argv[1:]; doc=[open('docs/GARMENTS.md').read().split('\n## ')[0]]
for g in G:
    s=st.spec(g)
    if not only or g in only:
        ims=[st.flat(g,p,None,dict(garment='#eceae4',trim='#d3d0c8'),9,True) for p in st.panels(g)]; H=max(i.shape[0] for i in ims); save(f'garments/{g}/flat.png',np.hstack([np.pad(i,((0,H-i.shape[0]),(0,10),(0,0)),constant_values=1) for i in ims]))
    doc.append(f'\n## {g}')
    for p in st.panels(g):
        I=dict(s['landmarks'][p]); I.pop('armhole',None); I.pop('pocket_polygon',None) if p!='front' else None
        doc.append(f'- **{p}** '+'; '.join(f'{k} {json.dumps(v)}' for k,v in I.items()))
open('docs/GARMENTS.md','w').write('\n'.join(doc)); print('ok')
