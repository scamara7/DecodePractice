"""$250 to $10,000: how likely, and how fast?

A small account trades the desk's markets with the desk's model, but asks for 4 cents instead of 3 and buys more when the edge is bigger (desk.grown): small orders fill
easily, so it can afford to be picky. Four plans, by how much they bet:

  week    has 7 days and bets by Browne's formula of 1999 for a goal with a deadline, times 1.5: more the less time is left, less near the goal. At the start that is 11 times
          the desk's bets with the models that were tested and 22 times with the live one of December 23, which bets less often
  month   has 28 days and bets by the same formula, times 1.25: at the start 5 and 9 times the desk's bets
  fast    3 times the desk's bets (the desk: 16 contracts an order for every $1,000 it owns)
  safe    as the desk

Orders, bet growth and speeds were picked on July 1 to November 1 only, with the edge there brought down to what November left of it (race.json has the numbers): `week` and
`month` have the best chance within their time, `fast` the smallest bets whose typical time is within a tenth of the shortest. November 3 to December 22 was read once with 10 times the desk's bets for
the week (15%), and once more after a reviewer had shown that the formula does better: that second number is less fresh. Another reviewer saw that the formula bets
almost nothing just under its aim, where shots got stuck. It has aimed 2% past the goal since. That is also when `month` was added. The formula needs to know how much the account moves in a
typical window (`swing`). The live model bets less often than those that were tested, so it brings its own (careful.py).

python3 race.py trades [days]      the small account's trades at every size, to data/exam/race.pkl
python3 race.py score              chances and times; adds "race" to public/goal.json
"""
import sys, os, json, time, pickle, numpy as np, numba as nb
import now as N, desk as K, exam as E, pub as B, fine as F

RULE = json.load(open(os.path.join(E.HERE, 'race.json'))); SIZES = (2., 5., 10., 20., 40., 80., 160., 320., 640., 1280., 2000.); DAYS = (7, 14, 28, 42, 56, 91, 182)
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
    """Profit and cost of every window: [size, day, window]. `extra` dollars are lost on every contract: one number, or one for every size."""
    D = np.unique(np.concatenate([T[way, w][:, 1].astype(int) // 96 for w in SIZES])); P = np.zeros((len(SIZES), len(D), 96)); C = P.copy(); extra = np.broadcast_to(extra, len(SIZES))
    for i, w in enumerate(SIZES): t = T[way, w]; s = t[:, 1].astype(int); j = np.searchsorted(D, s // 96); np.add.at(P, (i, j, s % 96), t[:, 2] * t[:, 4] - t[:, 3] - extra[i] * t[:, 4]); np.add.at(C, (i, j, s % 96), t[:, 3])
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


def edge(T, days):
    """What a contract of each size made on average on the last `days` days, in dollars. Taken off every contract it leaves the same bets without an edge, or nearly so: an account that changes its size keeps a little of it, or loses a little."""
    last = max(T['usual', w][:, 1].max() for w in SIZES) // 96; return np.array([(t[:, 2] * t[:, 4] - t[:, 3]).sum() / t[:, 4].sum() for w in SIZES for t in [T['usual', w][T['usual', w][:, 1] // 96 > last - days]]])


def swing(T):
    """The dollars a contract wins or loses in a typical window, with orders of 20 contracts. A model that bets less often has a smaller one."""
    return float(np.sqrt((grids(T, 'usual')[0][SIZES.index(20.)] ** 2).mean()) / 20)


def starts(T):
    """One-week shots with the models of the time, started on every real day since April, by the month they started in: how many there were and how many got there. Those from October 27 to November 2 are missing, because November 2 has no trades."""
    out = {}
    for way in ('before', 'usual'):
        P, C = grids(T, way); days = [str(np.datetime64('2025-12-11') + int(x)) for x in np.unique(np.concatenate([T[way, w][:, 1].astype(int) // 96 for w in SIZES]))]; assert (np.diff(np.array(days, 'datetime64[D]')).astype(int) == 1).all()
        at = np.arange(len(days) - 6)
        for i, h in zip(at, play(P, C, at[:, None] + np.arange(7), RULE['bets']['week'])[0]): m = out.setdefault(days[i][:7], [0, 0]); m[0] += 1; m[1] += int(h >= 0)
    return [dict(month=m, of=a, hit=b) for m, (a, b) in sorted(out.items())]


def worlds(P, C, b, days, many=200):
    """The chance of the goal in each of `many` worlds these few days could have come from."""
    return (play(P, C, draw(P.shape[1], days, 200000 if days <= 28 else 40000, seed=2, worlds=many), b)[0] >= 0).reshape(-1, many).mean(0)


def today(T, n):
    """What a start is worth with a model that trusts itself as little as the live one does now, with bets sized for it (careful.py). Every pair: all days since November 3, and the newer half of them alone.
    `newest`: the last 15 days alone. `none`: the same bets with the edge taken away, on all days, the newer half and the last 15. It is more than 1 in 40 there, because each try first draws its world from these few days, and some of those worlds have an edge."""
    f = E.OUT + 'careful.pkl'
    if not os.path.exists(f): return None
    c = pickle.load(open(f, 'rb')); new = (np.datetime64(c['last']) - np.datetime64(c['first'])).astype(int) + 1; own = next(x for x in c['levels'] if x['k'] == c['k']); size = [x['size'] for x in c['honest']['blocks']]; plan = lambda s: {g: dict(b, swing=s) if isinstance(b, dict) else b for g, b in RULE['bets'].items()}; late, newest = (lambda g, a=a: tuple(x[:, a:] for x in g) for a in (n // 2, -new))
    ways = {q: grids(own['trades'], *a) for q, a in WAYS.items()}; assert ways['usual'][0].shape[1] == n; pair = lambda g, f: [f(*g), f(*late(g))]; out = {}
    for g, b in plan(own['swing']).items():
        h = HORIZON[g]; L = h if isinstance(b, dict) else 7; tries = 200000 if isinstance(b, dict) else 40000; w = pair(ways['usual'], lambda P, C: worlds(P, C, b, h)); full = pair(ways['usual'], lambda P, C: chances(P, C, b, tries, h)); none = [chances(*f(grids(own['trades'], 'usual', edge(own['trades'], m))), b, tries, h)['by'][h] for m, f in ((n, tuple), (n - n // 2, late), (new, newest))]; real = play(*ways['usual'], np.arange(n - L + 1)[:, None] + np.arange(L), b)[0]; was = pair(ways['usual'], lambda P, C: chances(P, C, RULE['bets'][g], 40000, h))
        out[g] = dict(chance=[x['by'][h] for x in full], end=[x['end'] for x in full], sure=[[float(np.quantile(x, .1)), float(np.quantile(x, .9))] for x in w], poor=[float((x < RULE['start'] / RULE['goal']).mean()) for x in w], tries=dict(of=len(real), hit=int((real >= 0).sum())), none=none, newest=chances(*newest(ways['usual']), b, tries, h)['by'][h], **{q: pair(ways[q], lambda P, C: chances(P, C, b, 40000, h)['by'][h]) for q in ('real', 'worse', 'behind')},
                      old=[x['by'][h] for x in was], old_end=[x['end'] for x in was])      # old: the same with bets sized for the models that were tested
        if isinstance(b, dict): out[g].update(first=first(b), around=[chances(*ways['usual'], dict(b, swing=q * b['swing']), 40000)['by'][h] for q in (.7, .85, 1.2, 1.4)])      # around: the swing guessed wrong
    month = plan(own['swing'])['month']; return dict({k: c[k] for k in ('first', 'last', 'live', 'tested', 'k')}, trained=c['model']['last'], swing=own['swing'], chances=own['chances'], bets=[len(x['usual', 20.]) / n for x in (own['trades'], T)], plans=out, longer={d: pair(ways['usual'], lambda P, C: float((play(P, C, draw(P.shape[1], d, 20000), month)[0] >= 0).mean())) for d in (14, 56, 91)},
                levels=[dict(k=x['k'], chances=x['chances'], swing=x['swing'], **{g: [chances(*z, b)['by'][HORIZON[g]] for z in (y, late(y))] for g, b in plan(x['swing']).items() if isinstance(b, dict)}) for x in c['levels'] for y in [grids(x['trades'], 'usual')]], months=starts(T), honest=dict({k: c['honest'][k] for k in ('slope', 'tilt', 'error')}, newest=size[-1], biggest=max(size), since=together([x for x in c['honest']['blocks'] if x['start'] >= RULE['first']]), last=together(c['honest']['blocks'][-1:])))


def together(blocks):
    """What share of the claims of these models came true, and how far that may be off."""
    w = np.array([1 / x['error'] ** 2 for x in blocks]); return [float((w * [x['slope'] for x in blocks]).sum() / w.sum()), float(w.sum() ** -.5)]


def first(b):
    """How many times the desk's bets the first bet of a plan with a deadline is."""
    G = b['aim'] * RULE['goal']; return b['times'] * G * height(RULE['start'] / G) / (b['swing'] * np.sqrt(b['days'] * 96)) / (.016 * RULE['start'])


def score():
    T = pickle.load(open(E.OUT + 'race.pkl', 'rb')); out = dict(rule=RULE, days=0, gears=[]); g = {q: grids(T, *a) for q, a in dict(WAYS, shuffled=('shuffled', 0.), before=('before', 0.)).items()}; P, C = g['usual']; n = out['days'] = P.shape[1]
    g['newer'] = P[:, n // 2:], C[:, n // 2:]; out['newer'] = str(np.datetime64(RULE['last']) - (n - n // 2 - 1))
    out['trades'] = {q: {str(int(w)): {k: v for k, v in E.stats(T[q, w]).items() if k in ('n', 'cents', 'z', 'day')} for w in (5., 20., 80., 320., 1280.)} for q in ('usual', 'real', 'behind', 'shuffled', 'before')}
    for name, b in RULE['bets'].items():
        x = dict(name=name, bets=b, **{q: chances(*g[q], b) for q in (*WAYS, 'newer', 'before')}, shuffled=chances(*g['shuffled'], b, days=7)); k = x['horizon'] = HORIZON[name]
        p = worlds(P, C, b, k); x['sure'] = [float(np.quantile(p, .1)), float(np.quantile(p, .9))]
        plan = isinstance(b, dict); L = b['days'] if plan else 7; real = np.array([[i + j for j in range(L)] for i in range(n - L + 1)]); h, _, path = play(P, C, real, b); x['weeks'] = dict(of=len(real), hit=int((h >= 0).sum()), best=float(path.max()), middle=float(np.median(path[:, -1])))      # every real week there was (every four weeks for `month`), one starting on each day
        if plan: x['first'] = first(b)
        if name == 'week': x['tries'] = np.round(path, 2).tolist()
        else: h, _, path = play(P, C, np.arange(L if plan else n)[None], b); x['path'] = [round(float(v), 2) for v in path[0]]; x['there'] = None if h[0] < 0 else float((h[0] + 1) / 96)
        if name == 'month': x['longer'] = {d: {q: float((play(*g[q], draw(g[q][0].shape[1], d, 20000), b)[0] >= 0).mean()) for q in ('usual', 'behind', 'newer')} for d in (14, 56, 91)}      # the same bets with another deadline
        out['gears'].append(x)
    out['today'] = today(T, n)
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
