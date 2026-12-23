"""Reads walk-forward predictions and reports what a rule would have earned.   python3 judge.py [tag] month month ..."""
import sys, os, numpy as np
import model as M
DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/walk/'); COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR']


def load(months, tag=''):
    D = [dict(np.load(f'{DIR}pred{tag}-{m}.npz')) for m in months]; D = {k: np.concatenate([d[k] for d in D]) for k in D[0]}; s = lambda z: 1 / (1 + np.exp(-z)); D['mix'] = s((D['lin'] + D['gbm']) / 2); D['lin'] = s(D['lin']); D['gbm'] = s(D['gbm']); return D


def pick(D, prob, bar, lo=4, hi=12, coins=range(1, 9), least=.015):
    """First qualifying bid per contract: value at least `bar` above our price. Returns row numbers, filled or not."""
    m = (D[prob] - D['bid'] > bar) & (D['minute'] >= lo) & (D['minute'] <= hi) & (D['bid'] > least) & (D['ask'] < 1 - least) & np.isin(D['coin'], list(coins))
    i = np.where(m)[0]; e = (D[prob] - D['bid'])[i]; i = i[np.lexsort((-e, D['minute'][i]))]; key = D['slot'][i].astype(np.int64) * 16 + D['coin'][i]; _, u = np.unique(key, return_index=True); return i[u]


def line(D, i, name=''):
    p = D['bid'][i]; e = D['y'][i] - p; n = int(D['slot'].max()) + 1; mu, t = M.cluster_t(e, D['slot'][i], n); day = D['slot'][i] // 96; u = np.unique(D['slot'] // 96); dd = np.bincount(day, weights=e, minlength=n // 96 + 1)[u]; dr = np.bincount(day, weights=e / np.maximum(p, .05), minlength=n // 96 + 1)[u]
    return f'{name:34s} {len(u):3d} days, {len(i) / len(u):4.0f} fills/day  {100 * mu:+5.2f}c  {100 * e.sum() / p.sum():+5.1f}%  z {t:+5.2f} | day mean/sd: equal contracts {dd.mean() / dd.std():+.2f}, equal dollars {dr.mean() / dr.std():+.2f} | days up {100 * np.mean(dd > 0):.0f}%'


if __name__ == '__main__':
    tag = next((a for a in sys.argv[1:] if a.startswith('-')), ''); D = load([a for a in sys.argv[1:] if a[0] != '-'], tag); mid = np.clip((D['ask'] + D['bid']) / 2, .001, .999); one = (D['side'] == 1); L = M.logloss(mid, D['y'])
    for k in ('lin', 'gbm', 'mix'): d = (L - M.logloss(D[k], D['y']))[one]; mu, t = M.cluster_t(d, D['slot'][one], int(D['slot'].max()) + 1); print(f'{k}: log loss better than the price by {mu * 1e5:+.1f}e-5, t {t:+.2f}', end='   ')
    print()
    for k in ('lin', 'gbm', 'mix'):
        for bar in (.02, .03, .04): i = pick(D, k, bar); print(line(D, i[D['size'][i] > 0], f'{k} min 4-12 edge>{bar * 100:.0f}c'))
    for c in range(1, 9): i = pick(D, 'mix', .03, coins=[c]); print(line(D, i[D['size'][i] > 0], f'  mix >3c {COINS[c]}'))
