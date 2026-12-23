"""$250 to $10,000: how likely, and how fast?

A small account trades the desk's markets with the desk's model, but asks for 4 cents instead of 3 and buys more when the edge is bigger (desk.grown): small orders fill
easily, so it can afford to be picky. Four plans, by how much they bet:

  week    has 7 days and bets by Browne's formula of 1999 for a goal with a deadline, times 1.5: more the less time is left, less near the goal. At the start that is 11 times
          the desk's bets, for $250 on the last day 30 times and more
  month   has 28 days and bets by the same formula, times 1.25: at the start 5 times the desk's bets
  fast    3 times the desk's bets (the desk: 16 contracts an order for every $1,000 it owns)
  safe    as the desk

Orders, bet growth and speeds were picked on July 1 to November 1 only, with the edge there brought down to what November left of it (race.json has the numbers): `week` and
`month` have the best chance within their time, `fast` the smallest bets whose typical time is within a tenth of the shortest. November 3 to December 22 was read once with 10 times the desk's bets for
the week (15%), and once more after a reviewer had shown that the formula does better: that second number is less fresh. Another reviewer saw that the formula bets
almost nothing just under its aim, where shots got stuck. It has aimed 2% past the goal since. That is also when `month` was added.

python3 race.py trades [days]      the small account's trades at every size, to data/exam/race.pkl
python3 race.py score              chances and times; adds "race" to public/goal.json
"""
import sys, os, json, time, pickle, numpy as np, numba as nb
import now as N, desk as K, exam as E, pub as B, fine as F

RULE = json.load(open(os.path.join(E.HERE, 'race.json'))); SIZES = (2., 5., 10., 20., 40., 80., 160., 320., 640., 1280.); DAYS = (7, 14, 28, 42, 56, 91, 182)
HORIZON = dict(week=7, month=28, fast=56, safe=91)
WAYS = dict(usual=('usual', 0.), real=('real', 0.), behind=('behind', 0.), worse=('usual', .005))


def trades():
    """As the rule says, only what was really traded, and other bots always in front, on the rebuilt days; there also with the next day's opinions, which must not work; and on April 1 to November 1."""
    r = json.load(open(N.RULE)); t = time.time(); s = lambda w, **kw: E.setting(r, w, e0=RULE['enter'], keep=RULE['keep'], grow=RULE['grow'], **kw); z = np.load(N.SIG); S = {d: np.repeat(z[d][..., None], 2, -1) for d in z.files}; i = F.NAMES.index('lm'); own = {}
    new = {d: v for d, v in S.items() if RULE['first'] <= d <= RULE['last']}; old = {d: v for d, v in S.items() if '2026-04-01' <= d <= '2026-11-01'}; days = sorted(new)
    B.use(); g = {('usual', w): s(w) for w in SIZES} | {('real', w): s(w, mm=0.) for w in SIZES} | {('behind', w): s(w, last=1) for w in SIZES}; T = dict(zip(g, K.run(new, list(g.values()))))
    for d in days: x = np.load(f'{F.OUT}{d}.npz')['X'][..., i]; own[d] = np.stack([x, -x], -1)[..., None]
    T.update({('shuffled', w): x for w, x in zip(SIZES, K.run({d: (own[d] + np.nan_to_num(new[o] - own[o])).astype(np.float32) for d, o in zip(days, days[1:] + days[:1])}, [s(w) for w in SIZES]))}); B.back()
    T.update({('before', w): x for w, x in zip(SIZES, K.run(old, [s(w) for w in SIZES]))}); pickle.dump(T, open(E.OUT + 'race.pkl', 'wb')); print(len(new), '+', len(old), f'days, {time.time() - t:.0f} s')


def grids(T, way, extra=0.):
    """Profit and cost of every window: [size, day, window]. `extra` dollars are lost on every contract."""
    D = np.unique(np.concatenate([T[way, w][:, 1].astype(int) // 96 for w in SIZES])); P = np.zeros((len(SIZES), len(D), 96)); C = P.copy()
    for i, w in enumerate(SIZES): t = T[way, w]; s = t[:, 1].astype(int); j = np.searchsorted(D, s // 96); np.add.at(P, (i, j, s % 96), t[:, 2] * t[:, 4] - t[:, 3] - extra * t[:, 4]); np.add.at(C, (i, j, s % 96), t[:, 3])
    return P, C


@nb.njit(cache=True)
def height(p):
    """How high the normal curve stands where it has the share p behind it (Acklam's approximation; race.mjs has the same)."""
    p = min(p, 1 - p)
    if p <= 0: return 0.
    if p < .02425: q = np.sqrt(-2 * np.log(p)); z = (((((-7.784894002430293e-3 * q - .3223964580411365) * q - 2.400758277161838) * q - 2.549732539343734) * q + 4.374664141464968) * q + 2.938163982698783) / ((((7.784695709041462e-3 * q + .3224671290700398) * q + 2.445134137142996) * q + 3.754408661907416) * q + 1)
    else: q = p - .5; r = q * q; z = (((((-39.69683028665376 * r + 220.9460984245205) * r - 275.9285104469687) * r + 138.3577518672690) * r - 30.66479806614716) * r + 2.506628277459239) * q / (((((-54.47609879822406 * r + 161.5858368580409) * r - 155.6989798598866) * r + 66.80131188771972) * r - 13.28068155288572) * r + 1)
    return np.exp(-z * z / 2) / np.sqrt(2 * np.pi)


@nb.njit(cache=True, parallel=True)
def race(P, C, W, pick, bets, goal, start, cap, swing=0., aim=1.):
    """Plays the days pick[try, day] with `bets` times 16 contracts for every $1,000 the account has, or with a `swing` by the deadline formula (the goal must be reached by the end of
    these days; swing: dollars a contract wins or loses in a typical window; it aims at `aim` times the goal, because just under its aim it bets almost nothing). At most `cap` contracts, and never more than the account can pay. Returns the window in which the goal was
    reached (-1: never), the lowest level, and the account after every day."""
    N, D = pick.shape; hit = np.full(N, -1); low = np.full(N, start); path = np.full((N, D + 1), goal); path[:, 0] = start; half = np.sqrt(W[1:] * W[:-1])      # the size on disk nearest to the one we want
    for i in nb.prange(N):
        x = start
        for d in range(D):
            for s in range(96):
                n = min(bets * aim * goal * height(x / (aim * goal)) / (swing * np.sqrt(D * 96 - d * 96 - s)) if swing > 0 else bets * .016 * x, cap)
                if n < 1: continue
                w = 0
                while w < len(half) and n > half[w]: w += 1
                c = C[w, pick[i, d], s]
                if c == 0: continue
                x += P[w, pick[i, d], s] * min(n / W[w], x / c); low[i] = min(low[i], x)
                if x >= goal: hit[i] = d * 96 + s; break
            if hit[i] >= 0: break
            path[i, d + 1] = x
    return hit, low, path


def draw(n, days, tries, seed=1, worlds=None):
    """Days drawn at random from those there are. Each try first draws which days its world is made of, because these few days do not tell the edge exactly; with `worlds`, that many worlds share the tries."""
    rng = np.random.default_rng(seed); p = rng.integers(0, n, (tries, days)); m = rng.integers(0, n, (worlds or tries, n)); return np.take_along_axis(m[np.arange(tries) % len(m)], p, 1)


def play(P, C, pick, b):
    b, swing, aim = (b['times'], b['swing'], b['aim']) if isinstance(b, dict) else (b, 0., 1.); return race(P, C, np.array(SIZES), pick, float(b), RULE['goal'], RULE['start'], RULE['cap'], swing, aim)


def chances(P, C, bets, tries=20000, days=182):
    if isinstance(bets, dict): days = bets['days']
    h, low, path = play(P, C, draw(P.shape[1], days, tries), bets); t = np.where(h >= 0, (h + 1) / 96, np.inf); q = lambda p: float(np.quantile(t, p, method='lower')); num = lambda x: x if np.isfinite(x) else None
    end = lambda w: dict(middle=float(np.median(w)), mean=float(w.mean()), out=float((w < .1 * RULE['start']).mean())); return dict(by={d: float((t <= d).mean()) for d in DAYS if d <= days}, middle=num(q(.5)), lucky=num(q(.2)), unlucky=num(q(.8)), out=float((low < .1 * RULE['start']).mean()), week=end(path[:, 7]), end=end(path[:, -1]))


def starts(T, found):
    """One-week shots started on every real day since April: how many got there, by the chances a day in the week before (careful.py)."""
    out = []
    for way in ('before', 'usual'):
        P, C = grids(T, way); days = [str(np.datetime64('2025-12-11') + int(x)) for x in np.unique(np.concatenate([T[way, w][:, 1].astype(int) // 96 for w in SIZES]))]; n = np.array([found[d] for d in days], float); at = np.arange(7, len(days) - 6)
        assert (np.diff(np.array(days, 'datetime64[D]')).astype(int) == 1).all(); h, _, _ = play(P, C, at[:, None] + np.arange(7), RULE['bets']['week']); out += [(n[i - 7:i].mean(), x >= 0) for i, x in zip(at, h)]
    x = np.array(out); return [dict(low=a, high=b, of=int(m.sum()), hit=int(x[m, 1].sum())) for a, b in ((0, 250), (250, 350), (350, 450), (450, 768)) for m in [(x[:, 0] >= a) & (x[:, 0] < b)]]


def today(T, P, C):
    """What a start is worth with a model that trusts itself as little as the live one does now (careful.py): `now` on all the days and on the newer half alone, `levels` for more and fewer chances a day."""
    f = E.OUT + 'careful.pkl'
    if not os.path.exists(f): return None
    c = pickle.load(open(f, 'rb')); own = next(x for x in c['levels'] if x['k'] == c['k'])['trades']; by = lambda P, C: {g: chances(P, C, b)['by'][HORIZON[g]] for g, b in RULE['bets'].items()}; p, q = grids(own, 'usual'); n = P.shape[1]; assert p.shape == P.shape
    old, new = by(p, q), by(p[:, n // 2:], q[:, n // 2:]); week, month = chances(p, q, RULE['bets']['week']), chances(p, q, RULE['bets']['month'])
    return dict({k: c[k] for k in ('first', 'last', 'live', 'then', 'k')}, trained=c['model']['last'], now={g: [old[g], new[g]] for g in old}, end=dict(week=week['end'], month=month['end']), levels=[dict(chances=c['tested'], own=False, **by(P, C)), *(dict(chances=x['chances'], own=x['k'] == c['k'], **by(*grids(x['trades'], 'usual'))) for x in c['levels'])], ways={k: by(*grids(own, *a)) for k, a in WAYS.items() if k != 'usual'},
                longer={d: float((play(p, q, draw(n, d, 20000), RULE['bets']['month'])[0] >= 0).mean()) for d in (14, 56, 91)}, starts=starts(T, c['found']))


def score():
    T = pickle.load(open(E.OUT + 'race.pkl', 'rb')); out = dict(rule=RULE, days=0, gears=[]); g = {q: grids(T, *a) for q, a in dict(WAYS, shuffled=('shuffled', 0.), before=('before', 0.)).items()}; P, C = g['usual']; n = out['days'] = P.shape[1]
    g['newer'] = P[:, n // 2:], C[:, n // 2:]; out['newer'] = str(np.datetime64(RULE['last']) - (n - n // 2 - 1))
    out['trades'] = {q: {str(int(w)): {k: v for k, v in E.stats(T[q, w]).items() if k in ('n', 'cents', 'z', 'day')} for w in (5., 20., 80., 320., 1280.)} for q in ('usual', 'real', 'behind', 'shuffled', 'before')}
    for name, b in RULE['bets'].items():
        x = dict(name=name, bets=b, **{q: chances(*g[q], b) for q in (*WAYS, 'newer', 'before')}, shuffled=chances(*g['shuffled'], b, days=7)); k = x['horizon'] = HORIZON[name]
        h, _, _ = play(P, C, draw(n, k, 40000, seed=2, worlds=200), b); p = (h >= 0).reshape(-1, 200).mean(0); x['sure'] = [float(np.quantile(p, .1)), float(np.quantile(p, .9))]      # the chance in the worlds these days could have come from
        plan = isinstance(b, dict); L = b['days'] if plan else 7; real = np.array([[i + j for j in range(L)] for i in range(n - L + 1)]); h, _, path = play(P, C, real, b); x['weeks'] = dict(of=len(real), hit=int((h >= 0).sum()), best=float(path.max()), middle=float(np.median(path[:, -1])))      # every real week there was (every four weeks for `month`), one starting on each day
        if plan: x['first'] = b['times'] * b['aim'] * RULE['goal'] * height(RULE['start'] / (b['aim'] * RULE['goal'])) / (b['swing'] * np.sqrt(L * 96)) / (.016 * RULE['start'])
        if name == 'week': x['tries'] = np.round(path, 2).tolist()
        else: h, _, path = play(P, C, np.arange(L if plan else n)[None], b); x['path'] = [round(float(v), 2) for v in path[0]]; x['there'] = None if h[0] < 0 else float((h[0] + 1) / 96)
        if name == 'month': x['longer'] = {d: {q: float((play(*g[q], draw(g[q][0].shape[1], d, 20000), b)[0] >= 0).mean()) for q in ('usual', 'behind', 'newer')} for d in (14, 56, 91)}      # the same bets with another deadline
        out['gears'].append(x)
    out['today'] = today(T, P, C)
    return json.loads(json.dumps(out, default=float))


if __name__ == '__main__':
    if sys.argv[1] == 'trades': trades()
    else:
        f = os.path.join(E.HERE, '../../public/goal.json'); g = json.load(open(f)); v = g['race'] = score(); json.dump(g, open(f, 'w'))
        for q, x in v['trades'].items(): print(q.ljust(9), ' | '.join(f"{w}: {y['cents']:+.2f}c z {y['z']:+.1f} ${y['day']:.0f}/day" for w, y in x.items()))
        for x in v['gears']:
            print(f"\n{x['name']} {x['bets']}: within {x['horizon']} days in worlds like these {100 * x['sure'][0]:.0f}% to {100 * x['sure'][1]:.0f}%; {x['weeks']}; {x.get('longer', '')} {'' if x['name'] == 'week' else 'from the first day on: ' + ('there after %.1f days' % x['there'] if x['there'] else 'not there, $%.0f' % x['path'][-1])}")
            for q in (*WAYS, 'newer', 'before', 'shuffled'): y = x[q]; print(f'  {q:9}', ' '.join(f'{d}d {100 * p:.1f}%' for d, p in y['by'].items()), f"| middle {y['middle'] and round(y['middle'])} days, lucky fifth {y['lucky'] and round(y['lucky'])}, unlucky fifth {y['unlucky'] and round(y['unlucky'])} | under $25: {100 * y['out']:.0f}% | after a week: middle ${y['week']['middle']:.0f}, average ${y['week']['mean']:.0f}, under $25 {100 * y['week']['out']:.0f}%")
        print('\ntoday', json.dumps(v['today']))
