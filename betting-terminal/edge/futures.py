"""Season-long markets: an exact College Football Playoff bracket and a simulated NBA season."""
import numpy as np

from .pricing import phi

# Fixed 12-team bracket: 1 and 4 sit in one semifinal, 2 and 3 in the other.
SEMI_OF_SEED = {1: 0, 4: 0, 2: 1, 3: 1}


def cfp(quarters: list[dict], p_beats) -> dict:
    """Exact probabilities by walking the bracket, so every derived market is coherent.

    quarters: [{seed (of the bye team), a, b, p_a}], one per quarterfinal.
    p_beats(x, y): neutral-field win probability for later rounds.
    """
    semi, final = {}, {}
    for q in quarters:
        semi[q["a"]], semi[q["b"]] = q["p_a"], 1 - q["p_a"]
    halves = [[q for q in quarters if SEMI_OF_SEED[q["seed"]] == h] for h in (0, 1)]
    for half in halves:
        q1, q2 = half
        for mine, other in ((q1, q2), (q2, q1)):
            for t in (mine["a"], mine["b"]):
                final[t] = semi[t] * sum(semi[o] * p_beats(t, o) for o in (other["a"], other["b"]))
    title = {t: 0.0 for t in final}
    matchup, outcome = {}, {}
    left, right = ([t for q in h for t in (q["a"], q["b"])] for h in halves)
    for x in left:
        for y in right:
            meet, px = final[x] * final[y], p_beats(x, y)
            matchup[(x, y)] = meet
            outcome[(x, y)], outcome[(y, x)] = meet * px, meet * (1 - px)
            title[x] += meet * px
            title[y] += meet * (1 - px)
    return dict(semi=semi, final=final, title=title, matchup=matchup, outcome=outcome)


HOME_PATTERN = np.array([1, 1, -1, -1, 1, -1, 1])       # 2-2-1-1-1, better seed first
VPHI = np.vectorize(phi)
_GRID = np.linspace(-6, 6, 2401)
_CDF = VPHI(_GRID)


def _cdf(z):
    return np.interp(z, _GRID, _CDF)


def nba_season(teams: list[str], east: set[str], wins: dict[str, int], remaining: list[tuple], strength: dict[str, float],
               hca: float, sigma: float, rating_sd: float = 2.5, sims: int = 10_000, seed: int = 11) -> dict:
    """Plays out the rest of the season, the play-in and the playoffs `sims` times.

    Each simulated season draws its own true team strengths, so the uncertainty about how good
    teams are carries through instead of pretending the ratings are exact.
    """
    rng, n = np.random.default_rng(seed), len(teams)
    ix = {t: i for i, t in enumerate(teams)}
    S = np.array([strength[t] for t in teams]) + rng.normal(0, rating_sd, (sims, n))
    W = np.tile(np.array([wins[t] for t in teams], float), (sims, 1))
    rows = np.arange(sims)
    for h, a, neutral in remaining:
        i, j = ix[h], ix[a]
        won = rng.random(sims) < _cdf((S[:, i] - S[:, j] + (0 if neutral else hca)) / sigma)
        W[:, i] += won
        W[:, j] += ~won
    tiebreak = W + rng.random((sims, n)) * 0.5

    def game(a, b):                     # a hosts b, one game
        return np.where(rng.random(sims) < _cdf((S[rows, a] - S[rows, b] + hca) / sigma), a, b)

    def series(a, b):                   # best of seven, better regular season gets home court
        flip = tiebreak[rows, a] < tiebreak[rows, b]
        hi, lo = np.where(flip, b, a), np.where(flip, a, b)
        d = (S[rows, hi] - S[rows, lo])[:, None] + HOME_PATTERN * hca
        return np.where((rng.random((sims, 7)) < _cdf(d / sigma)).sum(1) >= 4, hi, lo)

    made, conf, champs = np.zeros((sims, n), bool), {}, []
    for name, member in (("east", True), ("west", False)):
        idx = np.array([ix[t] for t in teams if (t in east) == member])
        order = idx[np.argsort(-tiebreak[:, idx], axis=1)]
        s = [order[:, k] for k in range(10)]
        g1, g2 = game(s[6], s[7]), game(s[8], s[9])
        loser = np.where(g1 == s[6], s[7], s[6])
        s7, s8 = g1, game(loser, g2)
        for t in s[:6] + [s7, s8]:
            made[rows, t] = True
        w = series(series(series(s[0], s8), series(s[3], s[4])), series(series(s[1], s7), series(s[2], s[5])))
        conf[name] = w
        champs.append(w)
    champ = series(*champs)
    share = lambda arr: {t: float((arr == ix[t]).mean()) for t in teams}
    return dict(title=share(champ), conf={**{t: v for t, v in share(conf["east"]).items() if t in east},
                                          **{t: v for t, v in share(conf["west"]).items() if t not in east}},
                playoffs={t: float(made[:, ix[t]].mean()) for t in teams},
                wins_mean={t: float(W[:, ix[t]].mean()) for t in teams},
                wins_hist={t: np.bincount(W[:, ix[t]].astype(int), minlength=83).tolist() for t in teams}, sims=sims)
