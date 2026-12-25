"""Prices that contradict each other. Everything here is after taker fees and at the top of
the book, so size is whatever the thinner leg shows."""
from .pricing import unit_fee


def _leg(q, side):
    """(cost, size) to buy one contract of `side` right now, or None."""
    if side == "yes":
        return (q["ask"], q["ask_size"]) if q["ask"] else None
    return (1 - q["bid"], q["bid_size"]) if q["bid"] else None


def bundle(kind, title, why, legs, payout):
    """legs: [(quote, side)]. Returns the trade if `payout` is guaranteed and exceeds the cost."""
    got = [_leg(q, s) for q, s in legs]
    if any(g is None for g in got):
        return None
    cost = sum(c + unit_fee(c) for c, _ in got)
    profit = payout - cost
    size = min(s for _, s in got)
    if profit <= 0.0005 or size < 1:
        return None
    return dict(kind=kind, title=title, why=why, payout=payout, cost=round(cost, 4), profit=round(profit, 4),
                size=int(size), total=round(profit * int(size), 2), roi=round(profit / cost, 4),
                legs=[dict(ticker=q["ticker"], label=q["label"], side=s, price=round(c, 4), size=sz)
                      for (q, s), (c, sz) in zip(legs, got)])


def two_way(title, a, b):
    """Exactly one of two teams wins."""
    return [x for x in (bundle("Two-way", title, "One of these must pay $1.", [(a, "yes"), (b, "yes")], 1),
                        bundle("Two-way", title, "One of these must pay $1.", [(a, "no"), (b, "no")], 1)) if x]


def ladder(title, rungs):
    """rungs: quotes on 'over X' sorted by strike. YES low + NO high always pays at least $1."""
    out, best = [], None
    for q in rungs:                                   # best = cheapest YES at any lower strike
        if best and q["bid"]:
            t = bundle("Ladder", title, "Clearing the higher number means clearing the lower one.",
                       [(best, "yes"), (q, "no")], 1)
            if t:
                out.append(t)
        if q["ask"] and (best is None or q["ask"] < best["ask"]):
            best = q
    return sorted(out, key=lambda t: -t["profit"])[:3]


def implies(title, why, narrow, broad):
    """`narrow` happening forces `broad` to happen: buy YES broad and NO narrow."""
    t = bundle("Subset", title, why, [(broad, "yes"), (narrow, "no")], 1)
    return [t] if t else []


def exclusive(title, quotes, winners=1):
    """At most `winners` of these can happen, so NO on n of them pays at least n - winners."""
    q = [x for x in quotes if x["bid"] and x["bid"] - unit_fee(1 - x["bid"]) > 0]
    if len(q) <= winners:
        return []
    t = bundle("Overround", title, f"At most {winners} of these {len(q)} can happen.", [(x, "no") for x in q],
               len(q) - winners)
    return [t] if t else []
