"""data/catalog.json from the brand page's own data and the garment patterns.   python3 catalog.py <studio folder> <built brand page index.html>
Prices are starting points: the desk changes them later. Size charts: size M is measured on the pattern, other sizes are graded from it."""
import sys, os, json, re, numpy as np
S, PAGE = sys.argv[1:3]; HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); t = open(PAGE).read(); D = json.JSONDecoder().raw_decode(t[t.index('window.MERIDIAN=')+16:])[0]
CODE = 'et yt wt ot cs wp wu bj fj sw hd oh bu'.split(); LATS = ['66N', '23N', '0', '23S', '66S']; AD = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
PRICE = dict(et=9500, yt=5800, wt=14000, ot=15000, cs=14500, wp=28500, wu=28500, bj=18500, fj=22500, sw=24000, hd=34000, oh=36000, bu=26000)
NAME = dict(bj='Basketball jersey', fj='Football jersey', oh='Oversized hoodie', bu='Button-up shirt', wu='Unisex wide-leg pants')
FAB = dict(et=('Light cotton jersey, 5.3 oz', 'Close to the body, true to size.'), yt=('Mid-weight cotton jersey, 6.2 oz', 'Regular fit, cut for kids.'), wt=('Heavy cotton jersey, 8.3 oz', 'Boxy, with a dropped shoulder.'), ot=('Heavy cotton jersey, 8.3 oz', 'Oversized. Take your size for the drop, one down for a regular fit.'),
  cs=('Mid-weight cotton twill, 7 oz', 'Wide leg that ends above the knee, elastic waist.'), wp=('Heavy cotton twill, 9.4 oz', 'Straight from hip to hem, elastic waist.'), wu=('Heavy brushed cotton, 10 oz', 'Wide leg gathered at the ankle, elastic waist.'), bj=('Open mesh, 5 oz', 'Loose through the body, V-neck, no sleeves.'), fj=('Smooth athletic knit, 5.9 oz', 'Cut to go over a hoodie.'),
  sw=('Heavy loopback cotton, 11.8 oz', 'Relaxed, ribbed cuffs and hem.'), hd=('Heavy cotton fleece, 13.3 oz', 'Short and wide, double-layer hood.'), oh=('Heavy cotton fleece, 12.4 oz', 'Oversized, dropped shoulder.'), bu=('Light woven cotton, 4.7 oz', 'Open camp collar, short sleeve, easy fit.'))
def chart(gid, code):
    r = lambda v: round(float(v)*2)/2
    if code == 'yt': return dict(cols=['Chest, flat', 'Length', 'Age'], rows={k: v for k, v in zip(AD, ([36, 47, '4 to 5'], [39, 51, '6 to 7'], [43, 56, '8 to 10'], [47, 62, '11 to 13'], [50, 67, '14 to 16']))})
    s = json.load(open(f'{S}/garments/{gid}/spec.json')); L = s['landmarks']['front']; P = s['outline']['front']; rows = {}
    if 'waist_y' in L:      # the cloth simulation gathers the waist, so these start from standard size M trousers and take rise, inseam and hem from the pattern
        w, h, big = {'cs': (36, 58, 50), 'wp': (37, 56, 51), 'wu': (37, 58, 51)}[code]; ins = L['hem_y']-L['crotch'][1]; rise = L['crotch'][1]-L['waist_y']
        for i, k in enumerate(AD): d = i-2; e = .5*max(0, d-1); rows[k] = [r(w+2.5*d+e), r(big+2.5*d+e), r(h+2.5*d+e), r(rise+.7*d), r(ins+(.6 if ins > 40 else .4)*d), r(L['leg_width_at_hem']+.8*d)]
        return dict(cols=['Waist, relaxed', 'Waist, stretched', 'Hip, flat', 'Rise', 'Inseam', 'Leg opening'], rows=rows)
    top = min(p[1] for p in P); ln = L['hem_y']-top; chest = L['body_x'][1]-L['body_x'][0]; cx = L['centre_x']; sh = None
    A = np.asarray(L['armhole'][1]); tip = A[np.argmin(A[:, 1])]; sh = 2*abs(tip[0]-cx); cols = ['Chest, flat', 'Length']+([] if code == 'bj' else ['Shoulder', 'Sleeve']); long = code in ('sw', 'hd', 'oh')
    if code != 'bj': c = np.asarray(L['cuff_centres_left_right'][1] if np.ndim(L['cuff_centres_left_right'][1]) else L['cuff_centres_left_right'][1:]); c = np.asarray(max(np.asarray(L['cuff_centres_left_right'], float).reshape(-1, 2), key=lambda q: q[0])); sl = np.hypot(*(c-tip))
    for i, k in enumerate(AD): d = i-2; big = max(0, d-1); rows[k] = [r(chest+2.5*d+.5*big), r(ln+2*d)]+([] if code == 'bj' else [r(sh+1.4*d), r(sl+(1.4 if long else .8)*d)])
    return dict(cols=cols, rows=rows)
slug = lambda n: re.sub(r'[^a-z0-9]+', '-', n.lower().replace("'", '').replace('’', '')).strip('-'); G, P = [], []
for code, g in zip(CODE, D['garments']):
    f, fit = FAB[code]; G.append(dict(code=code, id=g['id'], name=NAME.get(code, g['short']), fabric=f, fit=fit, sizes=AD[:5] if code == 'yt' else AD, price=PRICE[code], chart=chart(g['id'], code)))
    for d in g['designs']: P.append(dict(code=d['f'], garment=code, hour=d['hour'], slug=slug(d['name']), name=d['name'], line=d['line'], story=d['story'], technique=d['technique'], print=d['print'], lead=d['lead'], side='b' if d['back'] else 'f', colors=[dict(name=c['name'], hex=c['garment'], swatch=c['swatch']) for c in d['colors']]))
by = {d['id']: d['f'] for g in D['garments'] for d in g['designs']}; assert len({p['slug'] for p in P}) == 52 == len(P)
C = dict(hours=[dict(id='06', name='First Light', time='6 AM'), dict(id='12', name='High Noon', time='12 PM'), dict(id='18', name='Golden Hour', time='6 PM'), dict(id='00', name='Dead of Night', time='12 AM')], lats=LATS, garments=G, pieces=P, dial=sorted([dict(code=by[i], color=c, side=v) for i, c, v in D['drop']], key=lambda d: ['06', '12', '18', '00'].index(d['code'][-2:])))
o = f'{HERE}/data/catalog.json'; j = lambda v: json.dumps(v, ensure_ascii=False)
open(o, 'w').write('{\n"hours": '+j(C['hours'])+',\n"lats": '+j(LATS)+',\n"dial": '+j(C['dial'])+',\n"garments": [\n'+',\n'.join(j(x) for x in G)+'\n],\n"pieces": [\n'+',\n'.join(j(x) for x in P)+'\n]\n}\n'); json.load(open(o)); print(o, os.path.getsize(o)//1024, 'KB')
for g in G: print(g['code'], g['name'], g['price']/100, g['chart']['cols'], 'M', g['chart']['rows']['M'], 'XXL', g['chart']['rows'].get('XXL'))
