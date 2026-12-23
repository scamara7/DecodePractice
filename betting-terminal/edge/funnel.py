"""The 50-group bankroll funnel: its rules, its price bands, a simulator and a group ledger.

Every bet is described by its price and its EV as a share of the money staked, fee included,
so "10% EV" means $10 expected profit per $100 risked.
"""
from functools import lru_cache
from math import comb

import numpy as np

from .pricing import unit_fee

START, UNIT, GROUPS = 400.0, 8.0, 50
MIN_ROI = 0.10
GATES = [(50, 400.00), (35, 1428.57), (30, 2500.0), (25, 5000.0), (20, 10000.0), (17, 20588.24), (16, 28125.0),
         (14, 42857.14), (13, 57692.31), (11, 81818.18), (10, 100000.0)]
# Kalshi price bands matching the plan's American odds. One contract at 20c pays like a +400
# parlay without paying a sportsbook's margin on every leg.
PHASES = {
    "opener": dict(name="Opener", odds="+333 to +433", lo=0.18, hi=0.24, stake="$240"),
    "rescue": dict(name="Rescue", odds="+400 to +500", lo=0.16, hi=0.21, stake="$160"),
    "roll": dict(name="Rescue roll", odds="-150 to -250", lo=0.59, hi=0.72, stake="whole group"),
    "grind": dict(name="Double-down grind", odds="-110 to +100", lo=0.47, hi=0.53, stake="12.5%, then 25%, then 50%"),
    "favorite": dict(name="Favorite rolls", odds="-190 to -450", lo=0.65, hi=0.82, stake="whole group"),
}


def multiple(price: float) -> float:
    """What $1 staked returns on a win, after Kalshi's fee."""
    return 1 / (price + unit_fee(price))


def audit() -> list[dict]:
    rows = []
    for k in range(1, len(GATES)):
        (n0, b0), (n1, b1) = GATES[k - 1], GATES[k]
        rows.append(dict(gate=k, need=n1 / n0, fair=b0 / b1, growth=n1 * b1 / (n0 * b0),
                         ticket=240.0 if k == 1 else b0 if k > 5 else b1 / 2))    # largest single bet on the way up
    return rows


# ---------------------------------------------------------------- one group's rules


def gate_of(balance: float) -> int:
    return max((k for k, (_, b) in enumerate(GATES) if balance >= b - 0.01), default=0)


def next_bet(results: list[tuple[float, float]]) -> dict:
    """Replays a group's settled bets [(stake, returned)] and says what it does next."""
    bal, phase, losses, base, rescued = START, "opener", 0, None, False
    for stake, back in results:
        bal += back - stake
        if 0 < back <= stake:                 # voided at a fair price: neither a win nor a loss
            continue
        won = back > stake
        if phase == "opener":
            phase = "grind" if won else "rescue"
        elif phase == "rescue":
            rescued, phase = won, "roll" if won else "out"
        elif phase == "roll":
            phase = "grind" if won else "out"
        elif phase == "grind":
            base = base or stake
            losses = 0 if won else losses + 1
            base = None if won else base
            if losses == 3:
                phase = "out"
        elif not won:
            phase = "out"
        if phase == "roll" and bal >= GATES[1][1]:
            phase = "grind"
        if phase in ("grind", "favorite") and bal >= GATES[5][1] and not losses:
            phase = "favorite"
        if bal >= GATES[-1][1] - 0.01:
            phase = "done"
        elif bal < 1 and phase != "out":
            phase = "out"
        if phase in ("out", "done"):
            break
    stake = {"opener": 240.0, "rescue": min(160.0, bal), "roll": bal, "favorite": bal,
             "grind": min(bal, (base or bal / 8) * 2 ** losses)}.get(phase, 0.0)
    return dict(balance=round(bal, 2), phase=phase, losses=losses, stake=round(stake, 2), gate=gate_of(bal))


# ---------------------------------------------------------------- simulator


def simulate(roi: float, n: int = 200_000, seed: int = 5) -> dict:
    """n independent groups run by the plan's rules, every bet carrying the same EV."""
    rng = np.random.default_rng(seed)
    bal, peak, bets, turn = np.full(n, START), np.full(n, START), np.zeros(n), np.zeros(n)

    def play(mask, stake, price):
        m = multiple(price)
        won = rng.random(n) < min(1.0, (1 + roi) / m)
        bal[mask] += np.where(won, stake * (m - 1), -stake)[mask]
        bets[mask] += 1
        turn[mask] += np.broadcast_to(stake, n)[mask]
        np.maximum(peak, bal, out=peak)
        return won & mask, ~won & mask

    everyone = np.ones(n, bool)
    won, lost = play(everyone, 240.0, 0.18)                    # pays about 5.2x, the top of the plan's range
    saved, dead = play(lost, 160.0, 0.16)
    _, dead2 = play(saved & (bal < GATES[1][1]), bal.copy(), 0.60)
    out = dead | dead2
    losses, base = np.zeros(n), np.zeros(n)
    for _ in range(4000):
        live = ~out & (bal < GATES[-1][1] - 0.01)
        if not live.any():
            break
        fav = live & (bal >= GATES[5][1]) & (losses == 0)
        grind = live & ~fav
        fresh = grind & (losses == 0)
        base[fresh] = bal[fresh] / 8
        if grind.any():
            w, l = play(grind, np.minimum(bal, base * 2 ** losses), 0.50)
            losses[w] = 0
            losses[l] += 1
            out |= grind & (losses >= 3)
        if fav.any():
            m = multiple(0.75)
            _, l = play(fav, np.minimum(bal, np.maximum(1, (GATES[-1][1] - bal) / (m - 1))), 0.75)
            out |= l & (bal < 1)
            # a favourite that loses a partial stake leaves the group below its gate and grinding again
    gates = [float((peak >= b - 0.01).mean()) for _, b in GATES]
    p = gates[-1]
    p10 = sum(comb(GROUPS, i) * p ** i * (1 - p) ** (GROUPS - i) for i in range(10, GROUPS + 1))
    return dict(roi=roi, gates=gates, p_group=p, survivors=GROUPS * p, p_goal=float(max(0, p10)), p_none=(1 - p) ** GROUPS,
                mean_final=float(GROUPS * bal.mean()), bets=float(GROUPS * bets.mean()), turnover=float(GROUPS * turn.mean()))


def kelly_path(roi: float, bets: int, fraction: float = 0.5, price: float = 0.5, n: int = 10_000, seed: int = 6) -> dict:
    """Same edge, one $20,000 bankroll, staking a fraction of Kelly on each bet."""
    m = multiple(price)
    f = max(0.0, roi / (m - 1)) * fraction
    wins = np.random.default_rng(seed).binomial(bets, min(1.0, (1 + roi) / m), n)
    final = 20_000 * np.exp(wins * np.log1p(f * (m - 1)) + (bets - wins) * np.log1p(-f))
    return dict(stake=f, median=float(np.median(final)), p_loss=float((final < 20_000).mean()), p_goal=float((final >= 1e6).mean()))


@lru_cache(1)
def table() -> dict:
    sims = []
    for roi in (0.0, 0.05, 0.10, 0.15, 0.20):
        s = simulate(roi)
        sims.append(dict(s, kelly=kelly_path(roi, round(s["bets"]))))
    return dict(audit=audit(), sims=sims, gates=[dict(groups=n, balance=b) for n, b in GATES], phases=PHASES, floor=MIN_ROI)
