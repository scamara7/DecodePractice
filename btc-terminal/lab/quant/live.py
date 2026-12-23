"""Trains the live desk's model on every day on disk with the newest frozen settings and writes public/desk-model.json.   python3 live.py [last day]"""
import sys, os, json, datetime as D, numpy as np, lightgbm as lgb
import desk as K, exam as E, now as N

if __name__ == '__main__':
    r = json.load(open(N.RULE)); R = N.rows(r, (sys.argv + ['2099-01-01'])[1]); X, Y, W, L, n, days = (R[k] for k in ('X', 'Y', 'W', 'L', 'n', 'days')); end = D.date.fromisoformat(days[-1]); age = np.repeat([(end - D.date.fromisoformat(d)).days + 1 for d in days], np.diff(n)); W = W * .5 ** (age / r['half_life'])
    lin = K.ridge(X, Y, W, L, r['ridge']); g = lgb.train(dict(r['trees'], seed=1, num_threads=4, min_data_in_leaf=max(1500, len(Y) // 400)), lgb.Dataset(X, Y, weight=W, init_score=L), r['rounds'])
    m = K.export((lin, g), dict(enter=r['enter'], keep=r['keep'], kappa=r['kappa'], least=.015, strict=r['strict'], rho=r['rho'], mix=r['mix'], **{q: r['money'][q] for q in ('size', 'cap', 'floor')}, shape=r['shape'])); m['trained'] = dict(first=str(days[0]), last=str(days[-1]), days=len(days), rows=len(Y))
    f = os.path.join(E.HERE, '../../public/desk-model.json'); json.dump(m, open(f + '.tmp', 'w'), separators=(',', ':')); os.replace(f + '.tmp', f); print(m['trained'], round(os.path.getsize(f) / 1e3), 'kB')
