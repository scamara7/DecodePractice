"""The $1,000 ladder: its steps, how much EV each bet needs, and the exact odds of finishing.

    First hit    four $250 shots paying about 10x. If the hit leaves less than $3,250, go all in up to it.
    Second hit   six $500 shots and one $250 paying about 12x, then on to $7,500.
    Climb        all in, rung by rung, to $100,000.

An all-in bet that would pay less than 1.15x is skipped, and the money goes to the next step: it could never be 15% ahead, not even
by winning every time. A payout of 10x means $10 back per $1 staked, fee included.
"""
import numpy as np

from .pricing import unit_fee

START, BASE = 1000.0, 3250.0
RUNGS = [7500.0, 12500.0, 17500.0, 22500.0, 30000.0, 45000.0, 78000.0, 100000.0]
NEAR = 0.97                                  # contract prices never land exactly on a rung
SMALL = 1.15                                 # an all-in bet has to pay at least this much to be worth making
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
    bal, step, skip = START, "first", None
    for stake, back in results:
        bal += back - stake
        if 0 < back <= stake:                 # voided at a fair price: neither a win nor a loss
            continue
        won, skip = back > stake, None
        if step == "first" and won:
            step = "second" if bal * SMALL > BASE else "top_up"
            skip = BASE if step == "second" and bal < BASE * NEAR else None
        elif step == "top_up" and won:
            step = "second"
        elif step == "second" and won and (back > 3 * stake or bal * SMALL > RUNGS[0]):       # anything smaller was only a top-up
            step = "climb"
        elif step in ("top_up", "climb") and not won:
            step = "out"
        if bal < 1:
            step = "out"
        if bal * SMALL > RUNGS[-1]:
            step = "done"
        if step in ("out", "done"):
            break
    out = dict(balance=round(bal, 2), step=step, stake=0.0, payout=None, target=None, skip=skip if step == "second" else None)
    if step in SHOTS:
        out.update(stake=min(SHOTS[step][0], bal), payout=SHOTS[step][1])
    elif step in ("top_up", "climb"):
        target = BASE if step == "top_up" else next(r for r in RUNGS if r >= bal * SMALL)
        out.update(stake=bal, payout=target / bal, target=target, skip=next((r for r in RUNGS if bal < r * NEAR and r < target), None) if step == "climb" else None)
    out["stake"] = round(out["stake"], 2)
    if out["payout"]:
        out["band"] = band(out["payout"])
    return out


def odds(ev: float | dict, small: float = SMALL) -> dict:
    """Exact chance of getting to each stage, for one EV on every bet or for one per step. No simulation needed. small=1 makes every top-up."""
    at = ev if isinstance(ev, dict) else dict.fromkeys(("first", "second", "climb"), ev)
    win = lambda payout, step="climb": min(1.0, (1 + at[step]) / payout)

    def climb(bal):
        """The chance of having each rung's money at some point, from here."""
        p, out = 1.0, [0.0] * len(RUNGS)
        while True:
            out = [max(o, p) if bal >= r * NEAR else o for o, r in zip(out, RUNGS)]
            goal = next((r for r in RUNGS if r * NEAR > bal and r >= bal * small), None)
            if goal is None:
                return np.array(out)
            p, bal = p * win(goal / bal), goal

    q, q2 = win(10.0, "first"), win(12.0, "second")
    base, second, bal, gates = 0.0, 0.0, START, np.zeros(len(RUNGS))
    for i in range(4):
        bal -= 250
        got, p = bal + 2500, (1 - q) ** i * q
        if got < BASE and got * small <= BASE:
            got, p = BASE, p * win(BASE / got)
        base += p
        while got > 1e-6:                        # the 12x shots, from whatever the first hit left
            s = min(500.0, got)
            got -= s
            gates += p * q2 * climb(got + 12 * s)
            second += p * q2
            p *= 1 - q2
    return dict(ev=ev, first=1 - (1 - q) ** 4, base=base, second=second, rungs=[float(g) for g in gates],
                mean=float(gates[-1] * RUNGS[-1]), cash_7500=float(gates[0] * RUNGS[0]))


def table(costs: dict | None = None) -> dict:
    """The plan's odds with fair bets and with a 15% edge every time, and at what single contracts like these have really returned (edge.costs)."""
    real = {r["step"]: r["ret"] for r in (costs or {}).get("rows", []) if r["what"] == "one contract"}
    return dict(odds=dict(real=odds(real) if real else None, fair=odds(0.0), edge=odds(0.15)), rungs=RUNGS, start=START, base=BASE)
