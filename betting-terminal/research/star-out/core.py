"""Shared pieces: who is out, which line is the main one, and the bets."""
from collections import defaultdict
from edge import lab
VIG = .5238 / .5                       # a -110 / -110 book, put back on DraftKings' fair price
STATS = ("PTS", "REB", "AST")

G, P = lab.games(), lab.players()
here = defaultdict(list)               # (game, home) -> players who played
for p in P: here[p["id"], p["home"]].append(p)

def find_outs():
    """(game, home) -> [(projection, name, pid, games missed so far)]"""
    past, last, nxt, out = defaultdict(list), {}, defaultdict(list), {}
    for g in G:                        # every game each man played, in order, to spot trades
        for h in (True, False):
            for p in here[g["id"], h]: nxt[g["season"], p["pid"]].append((g["start"], p["team"]))
    for g in sorted(G, key=lambda g: g["start"]):
        for h in (True, False):
            t = (g["season"], g["home" if h else "away"])
            now, seen, o = {p["pid"] for p in here[g["id"], h]}, set(), []
            if len(now) >= 4:          # a box score we can trust
                for k, prev in enumerate(reversed(past[t][-3:])):
                    for p in prev:
                        if p["pid"] in seen: continue
                        seen.add(p["pid"])
                        if p["pid"] in now or p["proj"]["PTS"] < 20: continue
                        before = [tm for st, tm in nxt[g["season"], p["pid"]] if st >= g["start"]]
                        if before and before[0] != p["team"]: continue      # traded, not sitting
                        o.append((p["proj"]["PTS"], p["name"], p["pid"], k))
            if o: out[g["id"], h] = sorted(o, reverse=True)
            past[t].append(here[g["id"], h])
    return out
OUT = find_outs()

B = lab.board("nba")
props, games = defaultdict(list), {}
for r in B:
    if r["kind"] in ("PTS", "REB", "AST", "3PT", "PRA") and r["pid"]: props[r["id"], r["home"], r["pid"], r["kind"]].append(r)
    elif r["kind"] == "GAME": games[r["id"], r["home"]] = r
    elif r["kind"] in ("TOTAL",): props[r["id"], None, None, "TOTAL"].append(r)
    elif r["kind"] == "TEAMTOTAL": props[r["id"], r["home"], None, "TEAMTOTAL"].append(r)
DK = {(l["id"], l["home"], l["pid"], l["stat"]): l for l in lab.lines()}

def ok(q): return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1000001
def main(ms, h):
    """The strike priced nearest 50-50 at that hour, if there is one between 30 and 70 cents."""
    c = [(abs(sum(m["q"][h]) / 2 - .5), m["strike"], m) for m in ms if ok(m["q"][h])]
    if not c: return None
    d, _, m = min(c, key=lambda x: x[:2])
    return m if d <= .2 else None
def take(m, h, side="yes"):
    if not m or not ok(m["q"][h]): return []
    c = lab.buy(m["q"][h], side)
    return [] if c is None else [lab.bet(m["day"], m["id"], c, m["won"] if side == "yes" else 1 - m["won"], m=m)]
def prop(k, pid, st, h, side="yes"): return take(main(props.get((*k, pid, st), []), h), h, side)
def dk(k, pid, st, side="yes"):
    l = DK.get((*k, pid, st))
    if not l or l["did"] == l["line"]: return []
    f, w = (l["over"], l["did"] > l["line"]) if side == "yes" else (1 - l["over"], l["did"] < l["line"])
    return [lab.bet(l["day"], l["id"], f * VIG, float(w), m=l)] if f * VIG < 1 else []
def best(k, st): return max(here[k], key=lambda p: p["proj"][st])["pid"]
KEYS = [k for k in OUT if (k[0], True) in games or (k[0], False) in games]
KEYS_DK = [k for k in OUT if k[0] in {l["id"] for l in lab.lines()}]
