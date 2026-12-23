"""Trains the live desk's models on every day on disk and writes public/desk-model.json.   python3 now.py run <last day> && python3 live.py <last day>

The memories become one model: linear weights averaged, all trees side by side, both scaled by the newest weekly correction (now.correct), whose `a` is `shift`.
"""
import sys, os, json, pickle, datetime as D, numpy as np
import now as N, desk as K, exam as E, fine as F


def merge(models, a, b, rule):
    """One model for desk.mjs that says a + b x (average opinion of `models` - Kalshi's) + Kalshi's."""
    n = len(models); m = K.export((b * np.mean([g[0] for g in models], 0), models[0][1]), rule); m['shift'] = float(f'{a:.6g}'); m['trees'] = []
    for g in models:
        for t in K.export(g, rule)['trees']: m['trees'].append(dict(t, x=[float(f'{x * b / n:.6g}') if f < 0 else x for f, x in zip(t['f'], t['x'])]))
    return m


def value(m, x):
    """What desk.mjs computes for one row of features already turned to our side."""
    t = 0.
    for q in m['trees']:
        i = 0
        while q['f'][i] >= 0: i = q['l'][i] if x[q['f'][i]] <= q['x'][i] else q['r'][i]
        t += q['x'][i]
    w = m['rule']['mix']; return m['shift'] + x[0] + w * float(x[:K.J] @ np.array(m['linear'])) + (1 - w) * t


if __name__ == '__main__':
    r = json.load(open(N.RULE)); N.ROWS.update(N.rows(r, (sys.argv + ['2099-01-01'])[1])); days = N.ROWS['days']; last = str(days[-1]); next_ = str(D.date.fromisoformat(last) + D.timedelta(1)); a, b = 0., 1.; models = []
    if r['correct_days']: z = np.load(N.RAW); past = [d for d in sorted(z.files) if str(D.date.fromisoformat(next_) - D.timedelta(r['correct_days'])) <= d <= last]; assert past[-1] == last, 'run now.py first'; a, b = N.trust(np.concatenate([N.seen((d, z[d])) for d in past])); print(len(past), 'days for the correction, the last', past[-1], f'a {a:+.3f} b {b:.2f}', flush=True)
    for x in r['memories']:                                                    # every trained memory is kept, so a run that stops can go on
        f = f'{E.OUT}live-{last}-{N.label(x)}-{len(N.ROWS["Y"])}.pkl'; ok = os.path.exists(f); g = pickle.load(open(f, 'rb')) if ok else N.train(next_, x, r, 4); models.append(g); print('memory', N.label(x), 'from disk' if ok else 'trained', D.datetime.now().strftime('%H:%M:%S'), flush=True)
        if not ok: pickle.dump(g, open(f + '.tmp', 'wb')); os.replace(f + '.tmp', f)
    m = merge(models, a, b, dict(name=r['name'], enter=r['enter'], keep=r['keep'], kappa=r['kappa'], least=.015, strict=r['strict'], rho=r['rho'], mix=r['mix'], **{q: r['money'][q] for q in ('size', 'cap', 'floor')}, shape=r['shape'])); m['trained'] = dict(first=str(days[0]), last=last, days=len(days), rows=len(N.ROWS['Y']), memories=[N.label(x) for x in r['memories']], a=float(a), b=float(b))
    X = N.ROWS['X'][::len(N.ROWS['X']) // 300].astype(np.float64); own = np.mean([r['mix'] * (X[:, 0] + X[:, :K.J] @ g[0]) + (1 - r['mix']) * (X[:, 0] + g[1].predict(X, raw_score=True)) for g in models], 0); worst = max(abs(value(m, x) - (x[0] + a + b * (q - x[0]))) for x, q in zip(X, own)); assert worst < 1e-3, worst
    f = os.path.join(E.HERE, '../../public/desk-model.json'); json.dump(m, open(f + '.tmp', 'w'), separators=(',', ':')); os.replace(f + '.tmp', f); print(m['trained'], len(m['trees']), 'trees', round(os.path.getsize(f) / 1e3), 'kB, off by', f'{worst:.1e}', 'at most')
