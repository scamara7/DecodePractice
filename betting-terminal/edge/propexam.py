"""The last exam for the player and quarter rules that looked good: the same rules on Kalshi's archived prices, last season and this
October, all of it from before the games the theories were built on. The archive prices one market per call, so only the markets
a rule needs are fetched.

    python -m edge.propexam list      # what the archive holds, about ten minutes
    python -m edge.propexam pull      # prices the markets each rule needs, best rules first, a couple of hours
    python -m edge.propexam           # scores the rules whose markets are all in
"""
import calendar
import importlib.util
import json
import random
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from types import SimpleNamespace

import numpy as np

from . import boarddata, config, http, lab, props

SERIES = ("KXNBAPTSLEADER", "KXNBA3D", "KXNBA1QTOTAL", "KXNBAPTS", "KXNBAREB", "KXNBAAST", "KXNBA3PT", "KXNBAPRA", "KXNBA1HTOTAL", "KXNBATOTAL")
LISTS, OUT = config.CACHE / "old_lists.json", config.CACHE / "board_old.json"
H = 1                                            # every rule but the resting bid acts an hour before the start
QUARTER, HALF = .2555, .51                       # roughly how much of a game's points come in the first quarter and half, only to pick strikes


def listing():
    have = json.loads(LISTS.read_text()) if LISTS.exists() else {}
    for series in SERIES:
        if series in have:
            continue
        rows, cursor = [], ""
        while cursor is not None:
            j = http.get("kalshi", f"{config.KALSHI_READ}/historical/markets", dict(series_ticker=series, limit=1000, **({"cursor": cursor} if cursor else {})), cost=100, tries=40)
            rows += [[m["ticker"], m.get("floor_strike"), m.get("yes_sub_title") or m.get("no_sub_title") or "", boarddata.paid(series, m)]
                     for m in j.get("markets", []) if boarddata.paid(series, m) is not None]
            cursor = j.get("cursor") or None
        have[series] = rows
        LISTS.write_text(json.dumps(have))
        print(series, len(rows), "markets", flush=True)


@lru_cache(1)
def archive() -> dict:
    """{(series, game id): [[ticker, strike, name, won], ...]} for games the theories never saw."""
    seen = {v[0] for v in json.loads(boarddata.path("nba").read_text()).values()}
    ids = {time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper() + g["away"] + g["home"]: g["id"] for g in lab.games() if g["id"] not in seen}
    out = defaultdict(list)
    for series, rows in json.loads(LISTS.read_text()).items():
        for r in rows:
            if (gid := ids.get(r[0].split("-")[1])):
                out[series, gid].append(r)
    return dict(out)


@lru_cache(1)
def here() -> dict:
    """{(game id, home?): players who played}, and each man's row also knows his game before."""
    out, last = defaultdict(list), {}
    for p in sorted(lab.players(), key=lambda p: p["day"]):
        k = p["season"], p["pid"]
        out[p["id"], p["home"]].append(dict(p, prev=last.get(k)))
        last[k] = p
    return dict(out)


def near(series, gid, value, name=None, n=2) -> list[str]:
    """The n markets whose strikes sit closest to the number expected."""
    v = [r for r in archive().get((series, gid), []) if r[1] is not None and (name is None or props.who(r[2].split(":")[0]) == props.who(name))]
    return [r[0] for r in sorted(v, key=lambda r: abs(r[1] - value))[:n]]


# ---------------------------------------------------------------- who and when


@lru_cache(1)
def outs() -> dict:
    """{(game id, home?): did he play his team's last game?} for teams missing a man projected for 20+ points who played one of its last three."""
    past, later, out = defaultdict(list), defaultdict(list), {}
    G = sorted((g for g in lab.games() if g["season"] >= lab.SEASON - 1), key=lambda g: g["start"])
    for g in G:
        for h in (True, False):
            for p in here().get((g["id"], h), []):
                later[g["season"], p["pid"]].append((g["start"], p["team"]))
    for g in G:
        for h in (True, False):
            t, now = (g["season"], g["home" if h else "away"]), here().get((g["id"], h), [])
            names, seen, gone = {p["pid"] for p in now}, set(), []
            for k, prev in enumerate(reversed(past[t][-3:])):
                for p in prev:
                    if p["pid"] in seen or seen.add(p["pid"]):
                        continue
                    after = [tm for st, tm in later[g["season"], p["pid"]] if st >= g["start"]]
                    if p["pid"] not in names and p["proj"]["PTS"] >= 20 and not (after and after[0] != p["team"]):       # sitting, not traded
                        gone.append((p["proj"]["PTS"], k))
            if gone and len(now) >= 4:
                out[g["id"], h] = max(gone)[1] == 0
            past[t].append(now)
    return out


@lru_cache(1)
def low() -> set:
    """Games whose total is in the bottom fifth of that season's earlier games."""
    out, past = set(), defaultdict(list)
    for d, gs in _days():
        for g in gs:
            t = past[g["season"]]
            if len(t) >= 30 and g["total"] and g["total"] <= np.percentile(t, 20):
                out.add(g["id"])
        for g in gs:
            if g["total"]:
                past[g["season"]].append(g["total"])
    return out


def _days():
    by = defaultdict(list)
    for g in lab.games():
        by[g["day"]].append(g)
    return sorted(by.items())


def unseen(series) -> list[dict]:
    return [g for g in lab.games() if (series, g["id"]) in archive()]


# ---------------------------------------------------------------- what to price, best rules first


def want() -> dict[str, list[str]]:
    A, P, STAT, rng, out = archive(), here(), {"PTS": "KXNBAPTS", "REB": "KXNBAREB", "AST": "KXNBAAST", "3PT": "KXNBA3PT"}, random.Random(7), defaultdict(list)
    team = lambda g: [p for h in (True, False) for p in P.get((g["id"], h), [])]
    for g in unseen("KXNBAPTSLEADER"):
        for p in sorted(team(g), key=lambda p: -p["proj"]["PTS"])[:2]:
            out["leader"] += [r[0] for r in A["KXNBAPTSLEADER", g["id"]] if props.who(r[2].split(":")[0]) == props.who(p["name"])]
    for g in unseen("KXNBA1QTOTAL"):
        out["quarter"] += near("KXNBA1QTOTAL", g["id"], QUARTER * (g["total"] or 230), n=4)
    out["triple"] = [r[0] for (s, _), v in A.items() if s == "KXNBA3D" for r in v]
    for g in unseen("KXNBAREB"):
        if g["id"] in low():
            for h in (True, False):
                if ps := P.get((g["id"], h)):
                    p = max(ps, key=lambda p: p["proj"]["REB"])
                    out["boards"] += near("KXNBAREB", g["id"], p["proj"]["REB"], p["name"])
    for (gid, h), fresh in outs().items():
        for p in P[gid, h]:
            if p["rank"] >= 4 or fresh:
                for s in ("PTS", "REB", "AST"):
                    out["mates4" if p["rank"] >= 4 else "mates"] += near(STAT[s], gid, p["proj"][s], p["name"])
    for g in unseen("KXNBAPRA"):
        for p in team(g):
            mine = [t for t in near("KXNBAPRA", g["id"], sum(p["proj"][s] for s in ("PTS", "REB", "AST")), p["name"], 9)]
            if mine:
                out["combined"] += mine + [t for s in ("PTS", "REB", "AST") for t in near(STAT[s], g["id"], p["proj"][s], p["name"], 3)]
    for g in unseen("KXNBA1HTOTAL"):
        out["half"] += near("KXNBA1HTOTAL", g["id"], HALF * (g["total"] or 230), n=4) + near("KXNBATOTAL", g["id"], g["total"] or 230, n=4)
    dry = [(g["id"], p) for g in unseen("KXNBA3PT") for p in team(g) if p["prev"] and p["prev"]["3PT"] == 0 and p["proj"]["3PT"] >= .5]
    out["dry"] = [t for gid, p in rng.sample(dry, min(len(dry), 1200)) for t in near("KXNBA3PT", gid, p["proj"]["3PT"], p["name"])]
    lo = near_sure()
    sure = [r[0] for s in ("PTS", "REB", "AST", "3PT") for g in unseen(STAT[s]) for p in team(g) for r in A[STAT[s], g["id"]]
            if r[1] is not None and p["proj"][s] and lo[s][0] <= (r[1] + .5) / p["proj"][s] <= lo[s][1] and props.who(r[2].split(":")[0]) == props.who(p["name"])]
    out["sure"] = rng.sample(sure, min(len(sure), 3000))
    return dict(out)


@lru_cache(1)
def near_sure() -> dict:
    """{stat: (low, high)}: how far below a man's usual number the 90 to 97 cent strikes sit on this season's board."""
    P, got = {(p["id"], p["pid"]): p for p in lab.players()}, defaultdict(list)
    for r in lab.board("nba"):
        q, p = r["q"][6], P.get((r["id"], r["pid"]))
        if r["kind"] in ("PTS", "REB", "AST", "3PT") and ok(q) and .9 <= sum(q) / 2 <= .97 and p and p["proj"][r["kind"]]:
            got[r["kind"]].append((r["strike"] + .5) / p["proj"][r["kind"]])
    return {k: tuple(np.quantile(v, [.1, .9])) for k, v in got.items()}


def pull(only=()):
    have = json.loads(OUT.read_text()) if OUT.exists() else {}
    of = {r[0]: (s, gid, r) for (s, gid), v in archive().items() for r in v}
    start, todo, w = {g["id"]: int(g["start"]) for g in lab.games()}, {}, want()
    print({k: len(set(v)) for k, v in w.items()}, flush=True)
    for k in only or w:
        todo.update({t: k for t in w[k] if t not in have and t not in todo})
    print(len(todo), "markets to price", flush=True)

    def one(t):
        s, gid, r = of[t]
        try:
            j = http.get("kalshi", f"{config.KALSHI_READ}/historical/markets/{t}/candlesticks", dict(start_ts=start[gid] - 25 * 3600, end_ts=start[gid], period_interval=60),
                         cost=50, tries=40)
        except RuntimeError as e:
            print(t, str(e)[:80], flush=True)
            return t, None
        got = boarddata.shape(j.get("candlesticks", []), start[gid])
        return t, [gid, s, r[1], r[2], r[3], *(got or [[None] * 6, None, None, 0])]

    t0 = time.time()
    with ThreadPoolExecutor(6) as ex:
        for i, (t, r) in enumerate(ex.map(one, todo)):
            if r:
                have[t] = r
            if i % 300 == 299 or i == len(todo) - 1:
                OUT.write_text(json.dumps(have))
                print(i + 1, "of", len(todo), todo[t], round(time.time() - t0), "s", flush=True)


# ---------------------------------------------------------------- the rules


def ok(q) -> bool:
    return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1001


def mid(r, h=H) -> float:
    return sum(r["q"][h]) / 2


@lru_cache(1)
def rows() -> list[dict]:
    """The priced markets in the same shape as lab.board()."""
    day, who = {g["id"]: g["day"] for g in lab.games()}, {}
    for (gid, h), ps in here().items():
        for p in ps:
            who[gid, props.who(p["name"])] = p
    out = []
    for t, (gid, series, strike, label, won, quotes, lo, hi, vol) in json.loads(OUT.read_text()).items():
        p = who.get((gid, props.who(label.split(":")[0])))
        out.append(dict(ticker=t, id=gid, day=day[gid], kind=series[5:], strike=strike, label=label, won=won, q=dict(zip(boarddata.HOURS, quotes)), low=lo, high=hi, vol=vol,
                        p=p, pid=p and p["pid"], name=label.split(":")[0], home=p and p["home"]))
    return out


def bet(r, side="yes", h=H):
    c = lab.buy(r["q"][h], side)
    return None if c is None else lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"])


def main(kind, key, band=.5) -> dict:
    """{key: the market priced nearest a coin flip}"""
    by = defaultdict(list)
    for r in rows():
        if r["kind"] == kind and ok(r["q"][H]) and abs(mid(r) - .5) <= band and (k := key(r)):
            by[k].append(r)
    return {k: min(v, key=lambda r: (round(abs(mid(r) - .5), 4), r["strike"])) for k, v in by.items()}


def half_line(kind) -> dict:
    """{game: the number of points priced at exactly 50 cents}, read between two strikes."""
    by, out = defaultdict(list), {}
    for r in rows():
        if r["kind"] == kind and ok(r["q"][H]):
            by[r["id"]].append((r["strike"], mid(r)))
    for g, v in by.items():
        v.sort()
        y = [b for _, b in v]
        if len(v) > 1 and max(y) >= .5 >= min(y):
            out[g] = float(np.interp(-.5, [-b for b in y], [a for a, _ in v]))
    return out


def rules() -> dict:
    """{(family, theory): bets}. Names match data/theories.json."""
    R, mine = rows(), lambda r: r["p"] and (r["id"], r["pid"])
    team = lambda r: here()[r["id"], r["home"]]
    big = lambda r: r["p"] and r["id"] in low() and max(team(r), key=lambda p: p["proj"]["REB"])["pid"] == r["pid"]
    prop = {s: main(s, mine, .2) for s in ("PTS", "REB", "AST")}
    three, reb, under = main("3PT", mine), main("REB", lambda r: big(r) and mine(r)), lambda k: list(main(k, lambda r: r["id"]).values())
    out4, fresh = {k for k in outs()}, {k for k, v in outs().items() if v}
    h1, full = half_line("1HTOTAL"), half_line("TOTAL")
    got = {
        ("odd-markets", "Top scorer: back anyone priced 40 cents or more"): [bet(r) for r in R if r["kind"] == "PTSLEADER" and ok(r["q"][H]) and r["q"][H][1] >= .40],
        ("halves", "First-quarter total: bet the under"): [bet(r, "no") for r in under("1QTOTAL")],
        ("halves", "First-half under when the half line is high for the game line"): [bet(r, "no") for r in under("1HTOTAL") if r["id"] in h1 and r["id"] in full and h1[r["id"]] / full[r["id"]] > .5144],
        ("double-doubles", "Triple-double NO, every player"): [bet(r, "no") for r in R if r["kind"] == "3D" and ok(r["q"][H])],
        ("bigs-guards", "Top rebounder over in the lowest-total games"): [bet(r) for r in reb.values()],
        ("matchups", "Top rebounder over when the game total is low (Kalshi)"): [bet(r) for r in reb.values() if abs(mid(r) - .5) <= .2],
        ("matchups", "Inside big man rebounds over when the total is low (Kalshi)"): [bet(r) for r in reb.values() if abs(mid(r) - .5) <= .2 and r["p"]["proj"]["3PT"] < 1],
        ("star-out", "Star out: overs on teammates ranked 4th or lower"): [bet(r) for s in prop.values() for r in s.values() if (r["id"], r["home"]) in out4 and r["p"]["rank"] >= 4],
        ("star-out", "Star played last game, out now: teammates' overs"): [bet(r) for s in prop.values() for r in s.values() if (r["id"], r["home"]) in fresh],
        ("threes", "Under his main threes line after a game with none"): [bet(r, "no") for r in three.values() if r["p"]["prev"] and r["p"]["prev"]["3PT"] == 0],
        ("resting-orders", "Bid on near-certain player overs, 90 to 97 cents"): [rest(r) for r in R if r["kind"] in ("PTS", "REB", "AST", "3PT", "PRA") and ok(r["q"][6]) and .9 <= mid(r, 6) <= .97],
        ("strike-ladders", "Bet NO on combined-stats overs his separate stats don't support"): combined() if any(r["kind"] == "PRA" for r in R) else [],
    }
    return {k: [b for b in v if b] for k, v in got.items()}


def combined() -> list[dict]:
    """The strike-ladder rule, run by the analyst's own script on the archived prices. Its curves come only from seasons before these games."""
    spec = importlib.util.spec_from_file_location("strikes", config.ROOT / "research" / "strike-ladders" / "core.py")
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    first = min(g["season"] for g in lab.games() if g["id"] in {r["id"] for r in rows()})
    script.lab = SimpleNamespace(board=lambda *a: [r for r in rows() if r["p"]], players=lambda: [p for p in lab.players() if p["season"] < first],
                                 buy=lab.buy, bet=lab.bet)
    return script.pra("no", .02)


def rest(r):
    """A bid at the best bid six hours out. It counts only if somebody later sold down to it, and it pays a quarter of the usual fee."""
    b = round(r["q"][6][0], 2)
    if not r["low"] or r["low"] > b + 1e-9:
        return None
    return lab.bet(r["day"], r["id"], b + .0175 * b * (1 - b), r["won"])


# which batch of downloads each rule waits for: half a batch once made a rule look proven, and the full one didn't
NEEDS = {"Top scorer: back anyone priced 40 cents or more": "leader", "First-quarter total: bet the under": "quarter",
         "First-half under when the half line is high for the game line": "half", "Triple-double NO, every player": "triple",
         "Star out: overs on teammates ranked 4th or lower": "mates4", "Star played last game, out now: teammates' overs": "mates",
         "Under his main threes line after a game with none": "dry", "Bid on near-certain player overs, 90 to 97 cents": "sure",
         "Bet NO on combined-stats overs his separate stats don't support": "combined"}      # the three rebounder rules use "boards"


def progress() -> dict:
    """{batch: (markets downloaded, markets wanted)}"""
    have = json.loads(OUT.read_text()) if OUT.exists() else {}
    return {k: (sum(t in have for t in v), len(v)) for k, v in want().items() if v}


def finished() -> set:
    """The batches that are all in. A few markets never answer, and those shouldn't hide a rule for good."""
    return {k for k, (got, n) in progress().items() if got >= .995 * n}


def span(bets) -> str:
    """'April to October 2026', from the bets themselves."""
    (y, m), (y2, m2) = (time.strptime(d, "%Y-%m-%d")[:2] for d in (min(b["day"] for b in bets), max(b["day"] for b in bets)))
    a, b = calendar.month_name[m], calendar.month_name[m2]
    return f"{b} {y2}" if (y, m) == (y2, m2) else f"{a} to {b} {y2}" if y == y2 else f"{a} {y} to {b} {y2}"


def score() -> dict:
    """{(family, theory): result}, only for rules whose downloads are complete."""
    done, late, out = finished(), {g["id"] for g in lab.games() if g["playoffs"]}, {}
    for (family, name), bets in rules().items():
        if NEEDS.get(name, "boards") in done and len({b["game"] for b in bets}) > 1:
            what = "Kalshi prices from " + span(bets)
            if sum(b["game"] in late for b in bets) > .8 * len(bets):
                what += ", nearly all playoff games"
            if NEEDS.get(name, "boards") == "boards":
                what += ", picking games by the sportsbook's closing total"
            out[family, name] = dict(lab.score(bets)["all"], what=what)
    return out


def report():
    for (_, name), s in score().items():
        print(f"{name:64s} {s['n']:6d} bets  hit {s['hit']:.3f}  cost {s['cost']:.3f}  {s['roi']:+.3f}  ({s['lo']:+.3f} to {s['hi']:+.3f})")
    print("Still downloading, so not scored:", {k: f"{got:,} of {n:,}" for k, (got, n) in progress().items() if k not in finished()} or "nothing")


if __name__ == "__main__":
    {"list": listing, "pull": lambda: pull(sys.argv[2:])}.get(sys.argv[1] if len(sys.argv) > 1 else "", report)()
