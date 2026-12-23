"""The fresh exam: a family's finished rules, unchanged, on games nobody looked at while making them up.

    python research/exam.py calendar       # sportsbook rules, on the NBA seasons from 2014-15 to 2021-22
    python research/exam.py cfb-sides      # college rules, on 2015 to 2024
    python research/exam.py live-leads     # in-game rules, on live prices from April 2025 to early November 2026

Needs `python -m edge.dogdata old`, `python -m edge.dogdata old-cfb` and `python -m edge.livedata old` first. The player rules have their
own exam in edge/propexam.py.
"""
import contextlib
import io
import json
import re
import runpy
import sys
import tempfile
from functools import lru_cache
from pathlib import Path

HERE, REPO = Path(__file__).resolve().parent, Path(__file__).resolve().parent.parent
sys.path[:0] = [str(REPO), str(HERE)]

from run import listed  # noqa: E402
from edge import dogdata, espn, lab  # noqa: E402
from edge.pricing import american, devig  # noqa: E402

COLLEGE = range(2015, 2025)


def no_kalshi(folder):
    """These seasons came before Kalshi had the markets, so every rule that needs its prices finds nothing."""
    dogdata.KX = folder / "none.json"
    dogdata.KX.write_text("{}")
    for k in ("board", "poly", "lines", "stars", "combos"):
        setattr(lab, k, lambda *a, **b: [])


def nba(family):
    """Older seasons in place of the recent ones."""
    dogdata.SEASONS, dogdata.ODDS, dogdata.LOGS = dogdata.OLD, dogdata.OLD_ODDS, dogdata.OLD_LOGS
    lab.SEASON, lab.SPLIT = 2022, {"kalshi": .6, "seasons": 2019}
    cut, plain = lab.cutoff, lab.games
    lab.cutoff = lambda by="kalshi": "2099-01-01" if by.endswith("kalshi") else cut(by)

    @lru_cache(1)
    def games():                                 # these seasons write "1ST ROUND - GAME 1" where later ones write "1st Round - Game 1"
        out = [dict(g, notes=re.sub(r"1st round", "1st Round", re.sub(r"\bgame (\d)", r"Game \1", g["notes"], flags=re.I), flags=re.I)) for g in plain()]
        if family == "nba-playoffs":             # it counts the games of a series, so a series with a game missing from the odds is left out
            series: dict = {}
            for g in sorted((g for g in out if g["playoffs"] and "Play-In" not in g["notes"]), key=lambda g: g["start"]):
                series.setdefault((g["season"], *sorted((g["home"], g["away"]))), []).append(g)
            gaps = {g["id"] for v in series.values() if any(f"Game {i}" not in g["notes"] or g["total"] is None or g["spread"] is None for i, g in enumerate(v, 1)) for g in v}
            out = [g for g in out if g["id"] not in gaps]
        return out

    lab.games = games


def college():
    dk, out = json.loads(dogdata.OLD_CFB.read_text()), []
    for s in COLLEGE:
        for g in espn.season_games("cfb", s):
            v = dk.get(g["id"])
            ih, ia = (american(v[1]), american(v[2])) if v else (None, None)
            if g["done"] and g["home"]["score"] is not None and ih and ia and 1.0 < ih + ia < 1.15 and v[3] is not None and v[4] is not None:
                h, a = g["home"], g["away"]
                out.append(dict(id=g["id"], season=s, day=g["day"], start=g["start"], neutral=g["neutral"], post=g["season_type"] == 3, notes=g["notes"], home=h["name"], away=a["name"],
                                home_rank=h["rank"], away_rank=a["rank"], hs=h["score"], as_=a["score"], margin=h["score"] - a["score"], points=h["score"] + a["score"],
                                p=devig(ih, ia), spread=v[3], total=v[4], pays_home=1 / ih, pays_away=1 / ia))
    lab.cfb = lambda: out
    lab.cutoff = lambda by="kalshi": "2020-01-01" if by == "cfb" else "2099-01-01"


def live():
    now, old, cut = lab.live("now"), sorted(lab.live("old"), key=lambda g: g["day"]), lab.cutoff
    middle, early = old[int(len(old) * .6)]["day"], [g for g in now if g["day"] < cut()]
    lab.live, lab.fitgames = (lambda *a: old), (lambda: early)
    lab.cutoff = lambda by="kalshi": middle if by == "kalshi" else cut(by)


def swap(family, name, s) -> str:
    """The few places where a script names this season's data."""
    if family.startswith("cfb"):
        s = s.replace("(2025, 2026)", "range(2015, 2025)").replace("(2025,2026)", "range(2015,2025)")
        # older seasons have the payouts books really posted, so those stand in for an assumed margin
        s = s.replace("(g['p'] if h else 1-g['p'])*1.045", "1/g['pays_home' if h else 'pays_away']")
        s = s.replace('p=r["p"] if sg == 1 else 1 - r["p"], total=r["total"],', 'p=r["p"] if sg == 1 else 1 - r["p"], total=r["total"], pays=r["pays_home"] if sg == 1 else r["pays_away"],')
        s = s.replace('real_price(r["p"]) if real else min(r["p"] * VIG, .999)', '1 / r["pays"]')
    s = s.replace("live_nba.json", "live_nba_old.json")
    if family == "live-model" and name == "core.py":        # its numbers were fitted on this season's early games, so the same fits are used here
        s = s.replace("L=lab.live(); CUT=lab.cutoff()", 'FIT=lab.fitgames(); FITS={g["id"] for g in FIT}; L=lab.live()+FIT; CUT=lab.cutoff()')
        a, b = s.index("def train(name):"), s.index("def bets(")
        s = s[:a] + "def train(name):\n    b=fit(name,FIT)\n    for g in L: g[name]=1/(1+np.exp(-MODELS[name](g)@b))\n    return b\n" + s[b:]
        s = s.replace("    for g in L:\n        z=g[num]", '    for g in L:\n        if g["id"] in FITS: continue\n        z=g[num]')
    return s


def run(family) -> list[dict]:
    with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as empty:
        if family.startswith("live") or family == "wild-live":
            live()
        else:
            no_kalshi(Path(empty))
            college() if family.startswith("cfb") else nba(family)
        for f in (HERE / family).glob("*.py"):
            (Path(d) / f.name).write_text(swap(family, f.name, f.read_text()))
        sys.path.insert(0, d)
        sys.argv, out = [d + "/final.py"], io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.suppress(SystemExit):
            runpy.run_path(d + "/final.py", run_name="__main__")
    return listed(out.getvalue())


if __name__ == "__main__":
    for r in run(sys.argv[1]):
        a = r.get("all") or {}
        if a.get("n") and a.get("roi") is not None:
            print(f"{r['name'][:80]:80s} {a['n']:6d} bets  {a['roi']:+.3f}  ({a['lo']:+.3f} to {a['hi']:+.3f})" if a.get("lo") is not None else f"{r['name'][:80]:80s} {a['n']:6d} bets  {a['roi']:+.3f}")
