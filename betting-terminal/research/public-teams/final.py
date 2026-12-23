"""Popular teams and team reputations, five NBA seasons at closing prices."""
import json, sys
from collections import defaultdict
from edge import lab

PUB, C = {"LAL", "GSW", "NYK", "BOS"}, 0.5238
G = lab.games()
CUT = lab.cutoff("seasons")
OTHER = {"home": "away", "away": "home"}

def spread(g, side):
    """-110 bet on `side`; None on a push or with no line."""
    if g["spread"] is None: return None
    m = (g["margin"] + g["spread"]) * (1 if side == "home" else -1)
    return lab.bet(g["day"], g["id"], C, m > 0, team=g[side], opp=g[OTHER[side]]) if m else None

def money(g, side):
    return lab.bet(g["day"], g["id"], 1 / g["pays_" + side], (g["margin"] > 0) == (side == "home"), team=g[side], opp=g[OTHER[side]])

def total(g, over):
    d = g["points"] - g["total"] if g["total"] is not None else 0
    return lab.bet(g["day"], g["id"], C, (d > 0) == over, team=g["home"], opp=g["away"]) if d else None

def fav(g):
    return None if not g["spread"] else "home" if g["spread"] < 0 else "away"

def only(g, teams):
    """The side in `teams`, if exactly one of the two is."""
    h, a = g["home"] in teams, g["away"] in teams
    return None if h == a else "home" if h else "away"

def keep(it): return [b for b in it if b]

# last regular season's order by win rate, point difference breaking ties; and last season's champion
RANK, CHAMP = {}, {}
for s in sorted({g["season"] for g in G}):
    t, last = defaultdict(lambda: [0, 0, 0]), None
    for g in G:
        if g["season"] != s: continue
        if g["playoffs"]: last = g; continue
        for side, sg in (("home", 1), ("away", -1)):
            x = t[g[side]]; x[0] += g["margin"] * sg > 0; x[1] += 1; x[2] += g["margin"] * sg
    RANK[s + 1] = sorted(t, key=lambda k: (-t[k][0] / t[k][1], -t[k][2]))
    if last: CHAMP[s + 1] = last["home" if last["margin"] > 0 else "away"]

def prior(back, start, stop):
    """First 25 games: side with last season's RANK[start:stop]; back it or its opponent."""
    out = []
    for g in G:
        if g["season"] not in RANK or g["playoffs"]: continue
        s = only(g, RANK[g["season"]][start:stop])
        if s and g[s + "_played"] < 25: out.append(spread(g, s if back else OTHER[s]))
    return keep(out)

def ats(back):
    """Five best records against the spread in the league as of the morning of the game; bet once that team has played 20."""
    out, season, rec, day, buf, top = [], None, None, None, [], set()
    for g in G:
        if g["season"] != season: season, rec, buf, day = g["season"], defaultdict(lambda: [0, 0, 0.0, 0]), [], None
        if g["day"] != day:                                          # only games from earlier days count
            for t, m in buf:
                r = rec[t]; r[3] += 1; r[2] += m
                if m: r[0] += m > 0; r[1] += 1
            buf, day = [], g["day"]
            top = set(sorted((t for t in rec if rec[t][1]), key=lambda t: (-rec[t][0] / rec[t][1], -rec[t][2]))[:5])
        if g["home"] in top or g["away"] in top:
            s = only(g, top)
            if s and rec[g[s]][3] >= 20: out.append(spread(g, s if back else OTHER[s]))
        if g["spread"] is not None:
            e = g["margin"] + g["spread"]; buf += [(g["home"], e), (g["away"], -e)]
    return keep(out)

def best_home(f):
    p = defaultdict(list)
    for g in G:
        b = f(g, "home")
        if b and g["day"] < CUT and not g["neutral"]: p[g["home"]].append(b["won"] / b["cost"] - 1)
    return sorted(p, key=lambda t: -sum(p[t]))[:5]
HOME5 = best_home(money)

T = {
 "Bet against Lakers, Warriors, Knicks, Celtics when favored": lambda: keep(spread(g, OTHER[fav(g)]) for g in G if fav(g) and g[fav(g)] in PUB),
 "Bet against Lakers, Warriors, Knicks, Celtics to win, always": lambda: [money(g, OTHER[only(g, PUB)]) for g in G if only(g, PUB)],
 "Early season: bet against last year's five best teams": lambda: prior(False, 0, 5),
 "Early season: back last year's five worst teams": lambda: prior(True, 25, 30),
 "After 20 games: back the five best teams against the spread": lambda: ats(True),
 "After 20 games: bet against the five best teams against the spread": lambda: ats(False),
 "Follow the five teams that paid best at home": lambda: [money(g, "home") for g in G if g["home"] in HOME5 and not g["neutral"]],
}
OWN = {   # picked from ten ideas on the early part only (explore.py)
 "Early season: bet against last year's five worst teams": lambda: prior(False, 25, 30),
 "Bet against the defending champion all regular season": lambda: keep(spread(g, OTHER[s]) for g in G for s in [only(g, {CHAMP.get(g["season"])})] if s and not g["playoffs"]),
 "Back Lakers, Warriors, Knicks, Celtics when they're underdogs": lambda: keep(spread(g, OTHER[fav(g)]) for g in G if fav(g) and g[OTHER[fav(g)]] in PUB),
}
if __name__ == "__main__":
    print(json.dumps([dict(name=k, **{p: v for p, v in lab.score(f(), "seasons").items() if p != "cut"}) for k, f in {**T, **OWN}.items()], indent=1))
