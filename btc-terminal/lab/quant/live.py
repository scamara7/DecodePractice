"""Trains the live desk's model on every day on disk, with the frozen settings, and writes public/desk-model.json.   python3 live.py [last day]"""
import sys, os, json, datetime as D, numpy as np, lightgbm as lgb
import fine as F, desk as K, exam as E

if __name__ == '__main__':
    r = json.load(open(E.FROZEN)); days = E.on_disk('2025-12-11', (sys.argv + ['2099-01-01'])[1]); X, Y, W, L, n = E.gather(days, r); end = D.date.fromisoformat(days[-1]); age = np.repeat([(end - D.date.fromisoformat(d)).days + 1 for d in days], np.diff(n)); W = W * .5 ** (age / r['half_life'])
    lin = K.ridge(X, Y, W, L, r['ridge']); g = lgb.train(dict(r['trees'], seed=1, num_threads=4, min_data_in_leaf=max(1500, len(Y) // 400)), lgb.Dataset(X, Y, weight=W, init_score=L), r['rounds'])
    m = K.export((lin, g), dict(enter=r['enter'], keep=r['keep'], kappa=r['kappa'], least=.015, strict=r['strict'], rho=r['rho'], mix=r['mix'], size=r['size'], cap=r['cap'])); m['trained'] = dict(first=days[0], last=days[-1], days=len(days), rows=len(Y))
    f = os.path.join(E.HERE, '../../public/desk-model.json'); json.dump(m, open(f + '.tmp', 'w'), separators=(',', ':')); os.replace(f + '.tmp', f); print(m['trained'], round(os.path.getsize(f) / 1e3), 'kB')
