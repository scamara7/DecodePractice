"""wordmark for every quarter hour of the day -> dist/wordmark-hours.json: [[path, x of the gap between MERI and DIAN], ...] (index = quarter hours since midnight)"""
import sys, json, os, re; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+'/../brand/logo'); import wordmark as W
out=[]
for q in range(96):
    d,w=W.wordmark_path(q/4); subs=[s for s in re.split(r'(?=M)',d) if s.strip()]; xs=[]
    for s in subs:
        n=list(map(float,re.findall(r'-?\d*\.?\d+',s))); xs.append((min(n[::2]),max(n[::2])))
    xs.sort(); g=[]; hi=xs[0][1]
    for a,b in xs[1:]:
        if a>hi+.5: g.append((hi,a))
        hi=max(hi,b)
    out.append([d,round(sum(g[3])/2,1),len(g)])
assert all(o[2]==7 for o in out),[o[2] for o in out]
os.makedirs(H+'/dist',exist_ok=True); json.dump([o[:2] for o in out],open(H+'/dist/wordmark-hours.json','w'),separators=(',',':')); print('gap x at 0,6,12,18h:',[out[i][1] for i in (0,24,48,72)], os.path.getsize(H+'/dist/wordmark-hours.json')//1024,'KB')
