"""data/trims.json: lining, cord and button colors per colorway, for the 3D view.   python3 trims.py <studio folder> <atlas.json>
{code: [[inside, cord, button, sheen], x5]} with null where the garment color is used; "lined" holds the part of the cloth picture that is printed on the inside"""
import sys, os, json
S = os.path.abspath(sys.argv[1]); HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path[:0] = [S, HERE+'/tools']; ATLAS = os.path.abspath(sys.argv[2]); sys.argv = ['x', S, '/tmp']; os.environ['MERIDIAN'] = S
import pictures as P, studio as st
o = {}; lined = {}; A = json.load(open(ATLAS))
for g, c in P.CODE.items():
    for h in ('06', '12', '18', '00'):
        P.fresh(); m = st.load_design(f'{g}/{h}'); o[c+h] = [[q.get('inside'), q.get('cord'), q.get('button'), q.get('sheen')] for q in m.META['colors']]
        if m.META.get('hood') == 'lining': a = A[c]; b = [v for k, v in a['panels'].items() if k.startswith('hood')]; lined[c+h] = [round(q, 4) for q in (min(v[0] for v in b)/a['w'], min(v[1] for v in b)/a['h'], max(v[0]+v[2] for v in b)/a['w'], max(v[1]+v[3] for v in b)/a['h'])]
o['lined'] = lined; json.dump(o, open(f'{HERE}/data/trims.json', 'w'), separators=(',', ':')); print(len(o)-1, 'pieces, printed hood linings:', lined)
