"""Your own bet tracker: any bet, at any book, graded by itself when its legs are on Kalshi.

A bet is one small document, and the phone page keeps the same shape, so bets can move between the two.
"""
import json
import math
import re
import time

from . import store

STATUS = ("open", "won", "lost", "void", "cashed")
TYPES = {"dog": "Underdog + star", "combo": "Combo", "single": "Single bet", "other": "Something else"}


def _num(v, lo, hi, what, need=True):
    if v in (None, "") and not need:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        raise ValueError(f"Check the {what}.")
    return float(v)


def _text(v, n):
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


def clean(b: dict) -> dict:
    """Checks one bet from the page or from pasted text, and works out what it returned."""
    if not isinstance(b, dict) or not re.fullmatch(r"[A-Za-z0-9_-]{6,40}", str(b.get("id") or "")):
        raise ValueError("That isn't a bet.")
    out = dict(id=b["id"], what=_text(b.get("what"), 300), book=_text(b.get("book"), 40), note=_text(b.get("note"), 500),
               type=b.get("type") if b.get("type") in TYPES else "other", ladder=bool(b.get("ladder")), paper=bool(b.get("paper")),
               stake=_num(b.get("stake"), .01, 1e7, "stake"), pays=_num(b.get("pays"), 1.0001, 100_000, "odds"),
               p=_num(b.get("p"), 1e-6, .999999, "chance", False), at=_num(b.get("at"), 1e12, 1e13, "date"),
               close=_num(b.get("close"), 1e-6, .999999, "closing chance", False), start=_num(b.get("start"), 1e9, 1e11, "start time", False), legs=[])
    if not out["what"]:
        raise ValueError("Say what the bet is.")
    for x in (b.get("legs") or [])[:12]:
        if isinstance(x, dict) and re.fullmatch(r"[A-Z0-9.\-]{4,80}", str(x.get("ticker"))) and x.get("side") in ("yes", "no"):
            out["legs"].append(dict(ticker=x["ticker"], side=x["side"], label=_text(x.get("label"), 120), won=x.get("won") if x.get("won") in (0, 1, .5) else None))
    out["status"] = b.get("status") if b.get("status") in STATUS else "open"
    out["back"] = dict(open=None, won=round(out["stake"] * out["pays"], 2), lost=0.0, void=out["stake"]).get(out["status"])
    if out["status"] == "cashed":
        out["back"] = round(_num(b.get("back"), 0, 1e9, "amount you got back"), 2)
    out["done"] = None if out["status"] == "open" else _num(b.get("done") or time.time() * 1000, 1e12, 1e13, "date")
    return out


def _table(c):
    c.execute("create table if not exists bets(id text primary key, at real, doc text)")


def every() -> list[dict]:
    with store.db() as c:
        _table(c)
        return [json.loads(r["doc"]) for r in c.execute("select doc from bets order by at desc, id desc")]


def save(bets: list[dict]) -> list[dict]:
    """Adds new bets and replaces ones with the same id. All or nothing."""
    good = [clean(b) for b in bets]
    with store.db() as c:
        _table(c)
        for b in good:
            c.execute("insert or replace into bets values(?,?,?)", (b["id"], b["at"], json.dumps(b)))
    return good


def remove(bid: str):
    with store.db() as c:
        _table(c)
        c.execute("delete from bets where id=?", (bid,))


def grade(b: dict, value) -> dict:
    """value(ticker) is Kalshi's YES settlement from 0 to 1, or None while it's undecided.

    One losing leg loses the bet. All winners win it. A voided leg is left for you: books reprice those
    differently, so the tracker doesn't guess."""
    legs = []
    for x in b["legs"]:
        v = value(x["ticker"])
        legs.append(dict(x, won=None if v is None else 1 if (v if x["side"] == "yes" else 1 - v) == 1 else 0 if (v if x["side"] == "yes" else 1 - v) == 0 else .5))
    got = [x["won"] for x in legs]
    status = "lost" if 0 in got else "won" if got and all(g == 1 for g in got) else "open"
    return clean(dict(b, legs=legs, status=status, done=None))


def settle(values, chance):
    """values: {ticker: YES settlement} for anything decided. chance(bet) is the live true chance, or None."""
    changed = []
    for b in every():
        if b["status"] != "open" or not b["legs"]:
            continue
        new = grade(b, values.get)
        if new["status"] == "open" and b["start"] and b["start"] > time.time() and (p := chance(b)):
            new["close"] = round(p, 5)                       # keeps updating until tip-off, so what's left is the closing chance
        if new != b:
            changed.append(new)
    if changed:
        save(changed)
    return changed
