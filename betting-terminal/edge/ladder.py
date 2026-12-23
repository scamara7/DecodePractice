"""The $1,000 ladder: its steps, how much EV each bet needs, and the exact odds of finishing.

    First hit    four $250 shots paying about 10x. If the hit leaves less than $3,250, go all in up to it.
    Second hit   six $500 shots and one $250 paying about 12x, then on to $7,500.
    Climb        all in, rung by rung, to $100,000.

A payout of 10x means $10 back per $1 staked, fee included.
"""
from functools import lru_cache

import numpy as np

from .pricing import unit_fee

START, BASE = 1000.0, 3250.0
RUNGS = [7500.0, 12500.0, 17500.0, 22500.0, 30000.0, 45000.0, 78000.0, 100000.0]
NEAR = 0.97                                  # contract prices never land exactly on a rung
STEPS = {"first": "First hit", "top_up": "Top up to $3,250", "second": "Second hit", "climb": "Climb"}
SHOTS = {"first": (250.0, 10.0), "second": (500.0, 12.0)}      # stake, payout


def bar(kind: str, price: float, side: str, sources: dict, step: str = "climb") -> tuple[float, str]:
    """The EV a bet needs, and why. The big shots always need 15%."""
    unit = price + unit_fee(price)
    back = [k for k, v in sources.items() if v is not None and (v if side == "yes" else 1 - v) > unit]
    if step in SHOTS:
        return 0.15, "big shots always need 15%"
    if kind == "moneyline" and len(back) >= 2:
        return 0.10, "two outside prices agree"
    return 0.15, "only one outside price backs it" if kind == "moneyline" else "fair price comes from our curve"


def price_for(payout: float) -> float:
    """Kalshi price whose all-in cost gives this payout: P + 0.07 P (1 - P) = 1 / payout."""
    lo, hi = 0.0, 1.0
    for _ in range(50):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if m + unit_fee(m) < 1 / payout else (lo, m)
    return lo


def band(payout: float) -> tuple[float, float]:
    """Prices that pay close enough: from 10% more than asked to 5% less."""
    return round(price_for(payout * 1.10), 4), round(price_for(max(1.01, payout * 0.95)), 4)


def next_step(results: list[tuple[float, float]]) -> dict:
    """Replays a run's settled bets [(stake, returned)] and says what it does next."""
    bal, step = START, "first"
    for stake, back in results:
        bal += back - stake
        if 0 < back <= stake:                 # voided at a fair price: neither a win nor a loss
            continue
        won = back > stake
        if step == "first" and won:
            step = "second" if bal >= BASE * NEAR else "top_up"
        elif step == "top_up" and won:
            step = "second"
        elif step == "second" and won:
            step = "climb"
        elif step in ("top_up", "climb") and not won:
            step = "out"
        if bal < 1:
            step = "out"
        if bal >= RUNGS[-1] * NEAR:
            step = "done"
        if step in ("out", "done"):
            break
    out = dict(balance=round(bal, 2), step=step, stake=0.0, payout=None, target=None)
    if step in SHOTS:
        out.update(stake=min(SHOTS[step][0], bal), payout=SHOTS[step][1])
    elif step in ("top_up", "climb"):
        target = BASE if step == "top_up" else next(r for r in RUNGS if r * NEAR > bal)
        out.update(stake=bal, payout=target / bal, target=target)
    out["stake"] = round(out["stake"], 2)
    if out["payout"]:
        out["band"] = band(out["payout"])
    return out


def odds(ev: float) -> dict:
    """Exact chance of getting to each stage when every bet has the same EV. No simulation needed."""
    win = lambda payout: min(1.0, (1 + ev) / payout)

    def climb(bal):
        p, out = 1.0, []
        for r in RUNGS:
            if r > bal + 1e-6:
                p, bal = p * win(r / bal), r
            out.append(p)
        return out

    q, base, bal = win(10.0), 0.0, START
    for i in range(4):
        bal -= 250
        got = bal + 2500
        base += (1 - q) ** i * q * (1.0 if got >= BASE else win(BASE / got))
    q2, bal, gates = win(12.0), BASE, np.zeros(len(RUNGS))
    for i in range(7):
        s = min(500.0, bal)
        bal -= s
        gates += (1 - q2) ** i * q2 * np.array(climb(bal + 12 * s))
    gates *= base
    return dict(ev=ev, first=1 - (1 - q) ** 4, base=base, second=base * (1 - (1 - q2) ** 7), rungs=[float(g) for g in gates],
                mean=float(gates[-1] * RUNGS[-1]), cash_7500=float(gates[0] * RUNGS[0]))


def kelly_path(roi: float, bets: int, fraction: float = 0.5, price: float = 0.5, n: int = 20_000, seed: int = 6) -> dict:
    """The same $1,000 staked at a fraction of Kelly on coin-flip prices instead."""
    m = 1 / (price + unit_fee(price))
    f = max(0.0, roi / (m - 1)) * fraction
    wins = np.random.default_rng(seed).binomial(bets, min(1.0, (1 + roi) / m), n)
    final = START * np.exp(wins * np.log1p(f * (m - 1)) + (bets - wins) * np.log1p(-f))
    return dict(stake=f, median=float(np.median(final)), p_loss=float((final < START).mean()), p_goal=float((final >= RUNGS[-1]).mean()))


@lru_cache(1)
def table() -> dict:
    return dict(odds=[odds(e) for e in (-0.15, 0.0, 0.05, 0.10, 0.15, 0.20)], rungs=RUNGS, steps=STEPS, start=START, base=BASE,
                kelly=[dict(bets=b, **kelly_path(0.15, b)) for b in (50, 200, 500)])
