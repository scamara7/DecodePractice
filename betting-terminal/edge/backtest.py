"""Walk-forward test: does the ratings model know anything the market doesn't?

Every prediction uses only games that finished before that day. The one number that matters
is lambda: how far to move from the market's price toward the model's. It is fitted on last
season, scored on this season, and the live terminal uses it as is.

    python -m edge.backtest nba
    python -m edge.backtest cfb
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from . import config, espn, http, kalshi, ratings
from .names import nba_code, norm
from .pricing import key_numbers, logit, margin_pmf, p_margin_over, p_total_over, phi, scaled_sigma


def _cached(name, fn):
    f = config.CACHE / name
    if f.exists():
        return json.loads(f.read_text())
    v = fn()
    f.write_text(json.dumps(v))
    return v


def closes(league, games):
    def one(g):
        try:
            return g["id"], espn.closing_line(league, g["id"])
        except RuntimeError:
            return g["id"], None
    with ThreadPoolExecutor(16) as ex:
        return dict(ex.map(one, games))


def kalshi_closes(league, games):
    """Kalshi mid for the home team in the last hourly candle before the scheduled start."""
    index = {}
    for e in kalshi.events(config.LEAGUES[league]["game"], "settled", tries=60):
        for m in e["markets"]:
            day = e["event_ticker"].split("-")[1][:7]
            who = m["ticker"].rsplit("-", 1)[1] if league == "nba" else norm(m.get("yes_sub_title"))
            index[(day, who)] = m["ticker"]
    want = {}
    for g in games:
        day = time.strftime("%y%b%d", time.strptime(g["day"], "%Y-%m-%d")).upper()
        t = index.get((day, g["home"]["abbr"] if league == "nba" else norm(g["home"]["name"])))
        if t:
            want[t] = g
    out, by_day = {}, {}
    for t, g in want.items():
        by_day.setdefault(g["day"], []).append(t)

    def day(ts):
        lo, hi = min(want[t]["start"] for t in ts), max(want[t]["start"] for t in ts)
        r = {}
        for i in range(0, len(ts), 50):
            j = http.get("kalshi", f"{config.KALSHI_READ}/markets/candlesticks", dict(
                market_tickers=",".join(ts[i:i + 50]), start_ts=int(lo) - 6 * 3600, end_ts=int(hi), period_interval=60),
                         cost=50, tries=60)
            for m in j.get("markets", []):
                g = want.get(m["market_ticker"])
                best = None
                for c in m["candlesticks"]:
                    b, a = float(c["yes_bid"].get("close_dollars") or 0), float(c["yes_ask"].get("close_dollars") or 0)
                    if g and c["end_period_ts"] <= g["start"] and b > 0 and 0 < a < 1 and a - b <= 0.06:
                        best = (a + b) / 2
                if best:
                    r[g["id"]] = best
        return r

    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(day, by_day.values()):
            out.update(r)
    return out


def walk_forward(league, games, first_day):
    ratings.flag_b2b(games)
    keep = ratings.fbs_ids(games) if league == "cfb" else None
    preds, R, day = {}, None, None
    for g in games:
        if g["day"] < first_day or not g["done"] or g["home"]["score"] is None:
            continue
        if g["day"] != day:
            day, R = g["day"], ratings.fit(games, league, g["start"] - 6 * 3600, keep)
        if R:
            preds[g["id"]] = R.predict(g["home"]["id"], g["away"]["id"], g["neutral"], g["home_b2b"], g["away_b2b"])
    return preds


def logloss(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def fit_lambda(lm, lk, y):
    """MLE of outcome ~ expit(lk + lam * (lm - lk)); golden-section on a convex 1-D loss."""
    d, grid = lm - lk, np.linspace(-0.5, 1.5, 401)
    p = 1 / (1 + np.exp(-(lk[:, None] + d[:, None] * grid)))
    ll = -(y[:, None] * np.log(p) + (1 - y[:, None]) * np.log(1 - p)).mean(0)
    return float(grid[ll.argmin()])


def fit_shape(resid, line):
    """Scale of the misses against the closing line, and how it grows with the total."""
    mid, best = float(line.mean()), (9e9, 0, 0)
    for g in np.arange(0, 1.26, 0.25):
        r = resid / (line / mid) ** g
        s = float(np.sqrt((r ** 2).mean()))
        nll = np.log(s * (line / mid) ** g).mean() + 0.5
        best = min(best, (nll, float(g), s))
    _, g, s = best
    z = np.sort(resid / (s * (line / mid) ** g))
    raw = np.quantile(z, np.arange(1, 100) / 100)
    smooth = np.convolve(np.pad(raw, 3, mode="reflect", reflect_type="odd"), np.ones(7) / 7, "valid")
    return dict(s=round(s, 3), g=g, line=round(mid, 2), z=[round(float(v), 4) for v in smooth])


def ladder_check(rows, ms, ts, keys):
    """Out of sample: price alternate lines around each close, compare with how often they hit."""
    out = {"spread": [], "total": []}
    for off in (-14, -10, -7, -3, 3, 7, 10, 14):
        ps, hs, pt, ht = [], [], [], []
        for mar, tot, spread, total in rows:
            line = np.floor(-spread + off) + 0.5
            ps.append(p_margin_over(margin_pmf(-spread, scaled_sigma(ms, total), keys), line)); hs.append(mar > line)
            line = np.floor(total + off) + 0.5
            pt.append(p_total_over(line, total, ts)); ht.append(tot > line)
        for k, p, h in (("spread", ps, hs), ("total", pt, ht)):
            out[k].append(dict(off=off, said=round(float(np.mean(p)), 3), hit=round(float(np.mean(h)), 3)))
    return dict(out, n=len(rows))


def run(league):
    season = config.LEAGUES[league]["season"]
    prev, cur = espn.season_games(league, season - 1), espn.season_games(league, season)
    games = prev + cur
    done = [g for g in games if g["done"] and g["home"]["score"] is not None]
    cut = done[len([g for g in prev if g["done"]]) // 3]["day"]          # burn-in: a third of last season
    preds = walk_forward(league, games, cut)
    test = [g for g in done if g["id"] in preds]
    fbs = ratings.fbs_ids(games)
    kx_games = [g for g in cur if g["done"] and {g["home"]["id"], g["away"]["id"]} <= fbs]
    dk = _cached(f"dk_{league}.json", lambda: closes(league, test))
    try:
        kx = _cached(f"kx_{league}.json", lambda: kalshi_closes(league, kx_games))
    except RuntimeError as e:
        print("No Kalshi history this run:", e, file=sys.stderr)
        kx = {}

    y = np.array([g["home"]["score"] > g["away"]["score"] for g in test], float)
    mar = np.array([g["home"]["score"] - g["away"]["score"] for g in test], float)
    tot = np.array([g["home"]["score"] + g["away"]["score"] for g in test], float)
    pm, pt = np.array([preds[g["id"]] for g in test]).T
    this = np.array([g["start"] >= cur[0]["start"] for g in test])
    sig_m, sig_t = float((mar - pm)[~this].std()), float((tot - pt)[~this].std())
    p_model = np.array([phi(m / sig_m) for m in pm])
    get = lambda src, f: np.array([f(src[g["id"]]) if src.get(g["id"]) else np.nan for g in test])
    p_dk, p_kx = get(dk, lambda v: v["p"]), get(kx, float)
    L = np.vectorize(logit)

    tr = ~this & ~np.isnan(p_dk)
    lam_raw = fit_lambda(L(p_model[tr]), L(p_dk[tr]), y[tr])
    rng, idx = np.random.default_rng(7), np.flatnonzero(tr)
    boots = [fit_lambda(L(p_model[i]), L(p_dk[i]), y[i]) for i in (rng.choice(idx, len(idx)) for _ in range(300))]
    ci = [float(v) for v in np.percentile(boots, [5, 95])]
    # Two gates: last season's interval excludes zero, and the blend beats the close this season.
    te = this & ~np.isnan(p_dk)
    blend = 1 / (1 + np.exp(-(L(p_dk) + lam_raw * (L(p_model) - L(p_dk)))))
    gain = logloss(p_dk[te], y[te]) - logloss(blend[te], y[te])
    lam = min(lam_raw, 0.5) if ci[0] > 0 and gain > 0 else 0.0

    def score(mask):
        out = {"n": int(mask.sum())}
        for name, p in (("model", p_model), ("dk", p_dk), ("kalshi", p_kx)):
            if mask.any() and not np.isnan(p[mask]).any():
                out[name] = dict(logloss=round(logloss(p[mask], y[mask]), 4),
                                 brier=round(float(np.mean((p[mask] - y[mask]) ** 2)), 4))
        return out

    calib = []
    m = ~np.isnan(p_kx)
    for lo in np.arange(0, 1, 0.1):
        b = m & (p_kx >= lo) & (p_kx < lo + 0.1)
        if b.sum() >= 5:
            calib.append(dict(lo=round(float(lo), 1), n=int(b.sum()), price=round(float(p_kx[b].mean()), 4),
                              won=round(float(y[b].mean()), 4)))
    lines = np.array([[-v["spread"], v["total"]] if (v := dk.get(g["id"])) and v.get("spread") is not None and v.get("total")
                      else [np.nan, np.nan] for g in test], float)
    ok = ~np.isnan(lines).any(1)

    def shapes(mask):
        return (fit_shape((mar - lines[:, 0])[mask], lines[mask, 1]), fit_shape((tot - lines[:, 1])[mask], lines[mask, 1]),
                key_numbers([int(v) for v in mar[mask]]))

    ms, ts, kn = shapes(ok & ~this)
    check = ladder_check([(mar[i], tot[i], -lines[i, 0], lines[i, 1]) for i in np.flatnonzero(ok & this)], ms, ts, kn)
    ms, ts, kn = shapes(ok)                                               # live use: every game we have
    rep = dict(league=league, generated=time.strftime("%Y-%m-%d"), lam=round(lam, 3), lam_raw=round(lam_raw, 3),
               lam_ci=[round(v, 3) for v in ci], sigma_margin_model=round(sig_m, 2), sigma_total_model=round(sig_t, 2),
               margin_shape=ms, total_shape=ts, ladder_check=check,
               blend_gain=round(gain, 5), fit_games=int(tr.sum()), out_of_sample=score(this & ~np.isnan(p_dk)),
               vs_kalshi=score(this & ~np.isnan(p_dk) & ~np.isnan(p_kx)), calibration=calib)
    rep["key_numbers"] = [round(float(v), 3) for v in kn]
    (config.DATA / f"backtest_{league}.json").write_text(json.dumps(rep, indent=1))
    return rep


if __name__ == "__main__":
    for lg in sys.argv[1:] or ["nba", "cfb"]:
        r = run(lg)
        print(json.dumps({k: v for k, v in r.items() if k not in ("key_numbers", "margin_shape", "total_shape")}, indent=1))
        print({k: {x: y for x, y in r[k].items() if x != "z"} for k in ("margin_shape", "total_shape")})
        print("key numbers 1-14:", r["key_numbers"][1:15])
