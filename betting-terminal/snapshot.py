"""Freezes the running terminal into one read-only HTML file: python snapshot.py"""
import json
from pathlib import Path

import requests

ROOT, BASE = Path(__file__).parent, "http://127.0.0.1:8787"


def main():
    get = lambda p: requests.get(BASE + p, timeout=90)
    state = get("/api/state").json()
    snap = {"/api/state": state}
    for d in state["desks"].values():
        for g in [g for g in d["games"] if g["k"] and not g["over"]][:24]:
            for path in [f"/api/history/{g['k']['home']['ticker']}"] + [f"/api/book/{g['k'][s]['ticker']}" for s in ("home", "away")]:
                r = get(path)
                if r.ok:
                    snap[path] = r.json()
    for s in state["signals"][:12]:
        r = get(f"/api/book/{s['ticker']}")
        if r.ok:
            snap[f"/api/book/{s['ticker']}"] = r.json()
    p = {"paper": {"cash": 10000, "open_cost": 0, "realized": 0, "settled": 0, "clv": None, "clv_n": 0, "equity": 10000, "fills": []}}
    snap["/api/portfolio"] = p                       # never publish the real account
    data = json.dumps(snap, separators=(",", ":")).replace("<", "\\u003c")
    html = (ROOT / "web/index.html").read_text()
    html = html.replace('<link rel="stylesheet" href="style.css">', "<style>" + (ROOT / "web/style.css").read_text() + "</style>")
    html = html.replace("<title>Edge Desk</title>", '<title>Edge Desk</title>\n<meta name="claude:search" content="A read-only '
        'snapshot of a sports prediction-market terminal for NBA and college football, with a College Football Playoff bracket. '
        'Compare Kalshi, DraftKings and Polymarket prices, browse spreads, totals and futures, and see how the forecasts tested. '
        'Dark trading-desk look, like a Bloomberg terminal.">')
    html = html.replace(
        '<script src="app.js"></script>', "<script>window.SNAPSHOT=" + data + "</script>\n<script>" + (ROOT / "web/app.js").read_text() + "</script>")
    out = ROOT / "snapshot"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(html)
    print(out / "index.html", f"{len(html) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
