"""What really lands together in an NBA game, next to what multiplying the two chances says.

    python -m edge.pairs           # writes data/pairs.json

Thirteen seasons. A player's bar is his own projection, built only from his earlier games. A team's bar is the closing line.
The older eight seasons and the latest five are worked out apart, so a link that only shows up lately gives itself away.
"""
import json

import numpy as np

from . import config, lab

FILE = config.DATA / "pairs.json"
PRA = ("PTS", "REB", "AST")


def events() -> list[dict]:
    """One row per game, seen from the underdog's side: 1 or 0 for everything that did or didn't happen, None when it can't be said."""
    squad: dict = {}
    for r in lab.players():
        squad.setdefault((r["id"], r["home"]), {})[r["rank"]] = r
    out = []
    for g in lab.games():
        if g["p"] == .5 or g["spread"] is None or g["total"] is None:
            continue
        home = g["p"] < .5                                               # is the underdog at home?
        m, sp, tot = g["margin"] * (1 if home else -1), g["spread"] * (1 if home else -1), g["total"]
        pts = (g["hs"], g["as_"]) if home else (g["as_"], g["hs"])
        over = lambda x: None if x == 0 else int(x > 0)
        r = dict(id=g["id"], win=int(m > 0), cover=over(m + sp), over=over(g["points"] - tot), dogtt=over(pts[0] - (tot - sp) / 2), favtt=over(pts[1] - (tot + sp) / 2))
        for side, h in (("dog", home), ("fav", not home)):
            for k in (1, 2):
                p = squad.get((g["id"], h), {}).get(k)
                if p:
                    for st in ("PTS", "REB", "AST", "3PT"):
                        r[f"{side}{k} {st}"] = int(p[st] > p["proj"][st])
                    r[f"{side}{k} PRA"] = int(sum(p[s] for s in PRA) > sum(p["proj"][s] for s in PRA))
        out.append(r)
    return out


NOT = {"fav win": "win", "fav cover": "cover", "under": "over", "favtt under": "favtt", "dogtt under": "dogtt", "dog1 under": "dog1 PTS", "fav1 under": "fav1 PTS"}
PAIRS = [
    ("Underdog wins + its own team total over", ("win", "dogtt")),
    ("Underdog wins + the favorite's team total under", ("win", "favtt under")),
    ("Underdog wins + its best player over on points", ("win", "dog1 PTS")),
    ("Underdog wins + its best player over on points, rebounds and assists added up", ("win", "dog1 PRA")),
    ("Underdog wins + its best player over on rebounds", ("win", "dog1 REB")),
    ("Underdog wins + its best player over on assists", ("win", "dog1 AST")),
    ("Underdog wins + its best player over on threes", ("win", "dog1 3PT")),
    ("Underdog wins + its second scorer over on points", ("win", "dog2 PTS")),
    ("Underdog wins + the favorite's best player under on points", ("win", "fav1 under")),
    ("Underdog wins + the game goes under", ("win", "under")),
    ("Underdog wins + its best player over on points + on rebounds", ("win", "dog1 PTS", "dog1 REB")),
    ("Underdog wins + its top two scorers both over on points", ("win", "dog1 PTS", "dog2 PTS")),
    ("Favorite covers + the underdog's best player under on points", ("fav cover", "dog1 under")),
    ("Favorite covers + its best player over on points", ("fav cover", "fav1 PTS")),
    ("Favorite wins + its best player over on points", ("fav win", "fav1 PTS")),
    ("Underdog's best player over on points + on threes", ("dog1 PTS", "dog1 3PT")),
    ("Underdog's best player over on points + on rebounds", ("dog1 PTS", "dog1 REB")),
    ("Underdog's best player over on points + on assists", ("dog1 PTS", "dog1 AST")),
    ("Underdog's best player over on points + the game goes over", ("dog1 PTS", "over")),
    ("Underdog's top two scorers both over on points", ("dog1 PTS", "dog2 PTS")),
    ("Favorite's best player over on points + on threes", ("fav1 PTS", "fav1 3PT")),
    ("Favorite's best player over on points + on rebounds", ("fav1 PTS", "fav1 REB")),
    ("Favorite's best player over on points + on assists", ("fav1 PTS", "fav1 AST")),
    ("Favorite's best player over on points + the game goes over", ("fav1 PTS", "over")),
    ("Favorite's top two scorers both over on points", ("fav1 PTS", "fav2 PTS")),
    ("Both teams' best players over on points", ("dog1 PTS", "fav1 PTS")),
]


def together(rows, legs) -> dict:
    got = [[1 - r[NOT[x]] if x in NOT else r[x] for x in legs] for r in rows if all(r.get(NOT.get(x, x)) is not None for x in legs)]
    a = np.array(got, float)
    real, alone = float(a.all(1).mean()), float(np.prod(a.mean(0)))
    return dict(n=len(a), real=real, alone=alone, boost=real / alone)


def run() -> dict:
    new = events()
    with lab.older():
        old = events()
    out = []
    for name, legs in PAIRS:
        t, o, n = together(old + new, legs), together(old, legs), together(new, legs)
        out.append(dict(name=name, legs=len(legs), n=t["n"], real=round(t["real"], 4), alone=round(t["alone"], 4), boost=round(t["boost"], 3), old=round(o["boost"], 3), new=round(n["boost"], 3)))
    return dict(games=len(old) + len(new), seasons=len(set(lab.dogdata.OLD) | set(lab.dogdata.SEASONS)), rows=sorted(out, key=lambda r: -r["boost"]))


if __name__ == "__main__":
    r = run()
    FILE.write_text(json.dumps(r, indent=1))
    print(r["games"], "games,", r["seasons"], "seasons")
    for x in r["rows"]:
        print(f"{x['name']:75s} x{x['boost']:.2f}  real {x['real']:.3f} multiplied {x['alone']:.3f}   older seasons x{x['old']:.2f}, latest x{x['new']:.2f}")
