"""Every betting theory we tested, and what to make of each one.

data/theories.json holds the raw results: one row per theory, straight from the scripts in research/. The same rules decide what
every row means, so a theory can't be talked up. With hundreds of tries some look good by luck, and the bar allows for that.
"""
import json
import statistics
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
FILE, PAIRS, COMBOS = DATA / "theories.json", DATA / "pairs.json", DATA / "backtest_combos.json"
REAL = ("Kalshi", "Sportsbook close", "Kalshi combos")          # prices someone could really have paid
FEW, ENOUGH, MAYBE = 60, 100, .25                               # fewer bets than FEW say nothing; MAYBE = the weakest p-value worth watching
STREAK = 30                                                     # with fewer bets than this, a bad run can look like proof


def bar(ps, rate=.10) -> float:
    """The largest p-value that still means something after this many tries (Benjamini and Hochberg). 0 when none does."""
    ps = sorted(ps)
    good = [p for i, p in enumerate(ps, 1) if p <= rate * i / len(ps)]
    return good[-1] if good else 0.0


def both(r) -> bool:
    return min(r.get("roi") or -1, r.get("early") or -1, r.get("late") or -1) > 0


def call(r, line) -> str:
    """works    made money in both halves, survived the attack, and is either too good for luck or passed the fresh exam
    watch    made money in both halves but could be luck
    fell     looked that good, then broke under attack or lost money on the fresh games (on few fresh games, only a loss luck can't explain counts)
    lost     lost money
    unclear  ahead, but not in both halves
    few      too few bets to say
    fact     says how often something happens, with no price anyone offered"""
    if r["prices"] not in REAL or r.get("n") and r.get("roi") is None:
        return "fact"
    if (r.get("n") or 0) < FEW:
        return "few"
    if both(r) and r["p"] <= MAYBE:
        new = r.get("fresh") or {}
        tested = new.get("n", 0) >= FEW
        if r.get("check") == "broken" or tested and new["roi"] <= 0 or new.get("n", 0) >= STREAK and new.get("hi", 0) < 0:
            return "fell"
        if r["n"] >= ENOUGH and r.get("check") == "holds" and (r["p"] <= line or tested and new["p"] < .05):
            return "works"
        return "watch"
    return "lost" if r["roi"] <= 0 else "unclear"


def proof(r) -> float:
    """Both tests in one number, for putting the best-supported theories first. A theory that hasn't had its second test gets nothing for it."""
    z = lambda p: statistics.NormalDist().inv_cdf(min(.9999, max(.0001, 1 - p)))
    new = r.get("fresh") or {}
    return round(z(r["p"]) + (z(new["p"]) if new.get("n", 0) >= FEW else 0), 2) if r.get("p") is not None else -9


def exam(rows) -> dict:
    """How the theories that made money did when the same rule was run on games nobody had looked at."""
    up = [r for r in rows if r["prices"] in REAL and (r.get("n") or 0) >= FEW and (r.get("roi") or 0) > 0 and (r.get("fresh") or {}).get("n", 0) >= FEW]
    return dict(up=len(up), again=sum(r["fresh"]["roi"] > 0 for r in up), sure=sum(r["fresh"]["roi"] > 0 and r["fresh"]["p"] < .05 for r in up),
                first=round(statistics.median(r["roi"] for r in up), 4) if up else None, then=round(statistics.median(r["fresh"]["roi"] for r in up), 4) if up else None)


def judge(d: dict) -> dict:
    """The page's data: every row with its call, and how the whole pile looks."""
    rows = d["rows"]
    priced = [r for r in rows if r["prices"] in REAL and (r.get("n") or 0) >= FEW and r.get("p") is not None]
    line = bar([r["p"] for r in priced])
    out = [dict(r, call=call(r, line), proof=proof(r)) for r in rows]
    count = {k: sum(r["call"] == k for r in out) for k in ("works", "watch", "fell", "unclear", "lost", "few", "fact")}
    return dict({k: v for k, v in d.items() if k != "rows"}, rows=out, count=count, tested=len(rows), real=len(rows) - count["fact"], made=sum(r["roi"] > 0 for r in priced), tried=sum(r.get("tried") or 1 for r in rows), priced=len(priced),
                families=len({r["family"] for r in rows}), typical=round(statistics.median(r["roi"] for r in priced), 4) if priced else None,
                good=sum(r["p"] < .05 for r in priced), luck=round(.05 * len(priced)), bar=line, exam=exam(rows))


@lru_cache(1)
def load() -> dict | None:
    if not FILE.exists():
        return None
    d = judge(json.loads(FILE.read_text()))
    if PAIRS.exists():
        d["pairs"] = json.loads(PAIRS.read_text())
    if COMBOS.exists():                          # what combo sellers already charge for the links between legs
        d["charged"] = json.loads(COMBOS.read_text()).get("charged")
    return d
