"""NBA underdogs to win. Prints a JSON list of {name, all, early, late}."""
import json
from edge import lab

G = lab.games()
for g in G:
    g["s"], g["o"] = ("home", "away") if g["p"] < .5 else ("away", "home")   # s = underdog, o = favorite
    g["x"] = round(g["pays_" + g["s"]], 4)
    n = min(g["home_played"], g["away_played"])
    g["worsefav"] = n >= 10 and g[g["s"] + "_wins"] / g[g["s"] + "_played"] > g[g["o"] + "_wins"] / g[g["o"] + "_played"]
won = lambda g, s: (g["margin"] > 0) == (s == "home")
last = lambda g: g[g["s"] + "_last"]
def extra(g):
    a, b = g[g["s"] + "_rest"], g[g["o"] + "_rest"]
    return a is not None and b is not None and a - b >= 2
RULES = [
    ("Every underdog", lambda g: True),
    ("Home underdogs", lambda g: g["s"] == "home"),
    ("Road underdogs", lambda g: g["s"] == "away"),
    ("Short underdogs, +100 to +150", lambda g: 2 <= g["x"] < 2.5),
    ("Middle underdogs, +150 to +300", lambda g: 2.5 <= g["x"] <= 4),
    ("Longshots, longer than +400", lambda g: g["x"] > 5),
    ("Underdogs that lost their last game by 15 or more", lambda g: last(g) is not None and last(g) <= -15),
    ("Underdogs that won their last game", lambda g: last(g) is not None and last(g) > 0),
    ("Underdogs with 2 or more extra rest days", extra),
]
OWN = [
    ("Playoff underdogs", lambda g: g["playoffs"]),
    ("Playoff underdogs that lost their last game", lambda g: g["playoffs"] and last(g) is not None and last(g) < 0),
]
def book(f, side="s"):
    return [lab.bet(g["day"], g["id"], 1 / g["pays_" + g[side]], won(g, g[side])) for g in G if f(g)]
def close():
    out = []
    for g in G:
        if g["bid"] and g["ask"] and g["ask"] - g["bid"] <= .1001:
            c = lab.buy([g["bid"], g["ask"]], "yes" if g["s"] == "home" else "no")
            if c: out.append(lab.bet(g["day"], g["id"], c, won(g, g["s"])))
    return out
def hour1():
    by, out = {}, []
    for r in lab.board("nba"):
        if r["kind"] == "GAME": by.setdefault(r["id"], []).append(r)
    for rs in by.values():
        rs = [r for r in rs if r["q"][1] and 0 < r["q"][1][0] < r["q"][1][1] < 1 and r["q"][1][1] - r["q"][1][0] <= .1001]
        if len(rs) != 2: continue
        d, f = sorted(rs, key=lambda r: sum(r["q"][1]))
        if abs(sum(d["q"][1]) - sum(f["q"][1])) < 1e-9: continue      # dead even, no underdog
        c = lab.buy(d["q"][1])
        if c: out.append(lab.bet(d["day"], d["id"], c, d["won"]))
    return out
res = [(n, book(f), "seasons") for n, f in RULES]
res += [("Every underdog at Kalshi's closing price", close(), "seasons"), ("Every underdog on Kalshi, 1 hour before the game", hour1(), "kalshi")]
res += [(n, book(f), "seasons") for n, f in OWN] + [("Favorites with a worse record than the underdog", book(lambda g: g["worsefav"], "o"), "seasons")]
if __name__ == "__main__":
    print(json.dumps([dict(name=n, **{k: v for k, v in lab.score(b, by).items() if k != "cut"}) for n, b, by in res], indent=1))
