"""Probability, fees and sizing. Pure functions; no I/O."""
import math

import numpy as np


def logit(p):
    p = min(max(p, 1e-6), 1 - 1e-6)
    return math.log(p / (1 - p))


def expit(x):
    return 1 / (1 + math.exp(-x))


def phi(z):
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def american(odds) -> float | None:
    """American odds to raw implied probability (vig still in)."""
    s = str(odds or "").strip().upper()
    if s in ("EVEN", "EV"):
        return 0.5
    try:
        o = float(s)
    except ValueError:
        return None
    if abs(o) < 100:
        return None
    return 100 / (o + 100) if o > 0 else -o / (-o + 100)


def devig(a: float, b: float) -> float:
    """Power method: find k with a^k + b^k = 1. Takes more vig off the longshot than
    proportional scaling does, which matches how books actually load it."""
    lo, hi = 0.2, 5.0
    for _ in range(60):
        k = (lo + hi) / 2
        lo, hi = (k, hi) if a ** k + b ** k > 1 else (lo, k)
    return a ** k


def fee(price: float, count: float = 1, mult: float = 1.0, maker: bool = False) -> float:
    """Kalshi quadratic fee: 7% x P x (1-P) taker, a quarter of that for makers on sports
    series that charge them. Rounded up to $0.0001 per order (direct-member precision)."""
    rate = 0.0175 if maker else 0.07
    return math.ceil(round(rate * mult * count * price * (1 - price) * 1e4, 6)) / 1e4


def unit_fee(price: float) -> float:
    return 0.07 * price * (1 - price)


def kelly(p: float, price: float) -> float:
    """Full-Kelly bankroll fraction for buying a $1 contract at `price` plus fee."""
    cost = price + unit_fee(price)
    return max(0.0, (p - cost) / (1 - cost)) if cost < 1 else 0.0


def pool(probs: dict[str, float | None], weights: dict[str, float]) -> float | None:
    """Weighted average in log-odds space over whichever venues are quoting."""
    use = {k: v for k, v in probs.items() if v is not None and weights.get(k)}
    tot = sum(weights[k] for k in use)
    return expit(sum(weights[k] * logit(v) for k, v in use.items()) / tot) if tot else None


def walk(levels: list, count: float, limit: float):
    """Fill `count` against ask levels up to `limit`. Returns (filled, average price)."""
    got = cost = 0.0
    for price, size in levels:
        if price > limit + 1e-9 or got >= count:
            break
        take = min(size, count - got)
        got, cost = got + take, cost + take * price
    return got, (cost / got if got else None)


MARGINS = np.arange(-90, 91)


def key_numbers(margins: list[int]) -> np.ndarray:
    """How much likelier each |margin| is than a smooth curve says. Football lands on 3 and 7
    far more than a normal distribution would; pricing a spread ladder without this is wrong."""
    absm = np.abs(np.array(margins))
    n, w = len(absm), np.ones(91)
    counts = np.bincount(np.clip(absm, 0, 90), minlength=91).astype(float)
    kernel = np.exp(-0.5 * (np.arange(-12, 13) / 3.5) ** 2)
    smooth = np.convolve(np.pad(np.r_[counts[0] * 2, counts[1:]], 12, mode="reflect"), kernel / kernel.sum(), "valid")
    k = 0.02 * n                               # shrink sparse cells to 1
    w[1:] = (counts[1:] + k) / (smooth[1:] + k)
    w[0] = 0.0                                 # no ties: overtime settles it
    return w


def margin_pmf(mu: float, sigma: float, keys: np.ndarray | None = None) -> np.ndarray:
    d = np.exp(-0.5 * ((MARGINS - mu) / sigma) ** 2)
    d *= keys[np.abs(MARGINS)] if keys is not None else (MARGINS != 0)
    return d / d.sum()


def margin_mu_for(p_win: float, sigma: float, keys=None) -> float:
    """Expected margin that makes the pmf agree with a win probability."""
    lo, hi = -60.0, 60.0
    for _ in range(40):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if margin_pmf(m, sigma, keys)[MARGINS > 0].sum() < p_win else (lo, m)
    return (lo + hi) / 2


def p_margin_over(pmf: np.ndarray, line: float) -> float:
    return float(pmf[MARGINS > line].sum())


def scaled_sigma(shape: dict, total_line: float | None) -> float:
    """High-scoring games spread out more: sigma = s * (total line / typical line) ^ g."""
    return shape["s"] * ((total_line or shape["line"]) / shape["line"]) ** shape["g"]


def p_total_over(line: float, total_line: float, shape: dict) -> float:
    """Chance the total beats `line`, from the measured (right-skewed) shape of past misses."""
    z = (line - total_line) / scaled_sigma(shape, total_line)
    qs = shape["z"]                              # 1st..99th percentiles of standardised misses
    if qs[0] <= z <= qs[-1]:
        return 1 - float(np.interp(z, qs, np.arange(1, 100) / 100))
    return 1 - phi(z)
