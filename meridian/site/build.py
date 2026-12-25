"""The brand page: brand book, the line, the first drop, files.   build.py <out>   writes <out>/index.html
It puts the line (../store/data/catalog.json, written by ../line/line.py), the marks, the logo files and content.json into index.html.
The pictures come from pack.py. After both: node sheet.js <out> <out>/img/line-sheet.jpg"""
import sys, os, json, re; H=os.path.dirname(os.path.abspath(__file__)); S=os.path.dirname(H)
J=lambda p: json.load(open(p))
def dot(p,c):
    """what a color button shows: the dye, or the sky over black cloth where the cloth is always black"""
    return c['hex'] if len({q['hex'] for q in p['colors']})>1 else f"linear-gradient({c['swatch'][0]} 47%,{c['hex']} 53%)"
bound=lambda t: re.sub(r'(\d) (oz|in|mm)\b','\\1\u00a0\\2',t)               # a number and its unit stay on one line
def data():
    marks=J(S+'/brand/logo/marks.json'); cat=J(S+'/store/data/catalog.json'); X=J(H+'/content.json'); X['logos']=[[t,f,open(f'{S}/brand/logo/{f}').read()] for t,f in X['logos']]
    keep=('code','garment','hour','slug','name','price','story','cloth','technique','print','lead','side'); say=('story','cloth','technique','print')
    return dict(marks={k:marks[n]['d'] for k,n in (('symbol','symbol'),('sealam','seal-am'),('sealpm','seal-pm'),('noon','wordmark-noon'))},hours=cat['hours'],lats=cat['lats'],dial=cat['dial'],
        garments=[dict({k:g[k] for k in ('code','name','fit','sizes')},fabric=bound(g['fabric']).replace('-','-\u2060')) for g in cat['garments']],
        pieces=[dict({k:bound(p[k]) if k in say else p[k] for k in keep},worn='w' in p['shots'],colors=[dict(name=c['name'],dot=dot(p,c)) for c in p['colors']]) for p in cat['pieces']],**X)
if __name__=='__main__':
    O=sys.argv[1]; D=data(); t=json.dumps(D,ensure_ascii=False,separators=(',',':')).replace('</','<\\/'); s=open(H+'/index.html').read().replace('/*DATA*/','window.MERIDIAN='+t)
    open(O+'/index.html','w').write(s); print(len(D['pieces']),'pieces, page',len(s.encode())//1024,'KB')
