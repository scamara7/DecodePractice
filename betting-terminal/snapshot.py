"""Freezes the running terminal into one read-only HTML file: python snapshot.py"""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

from edge import ladder

ROOT, BASE = Path(__file__).parent, "http://127.0.0.1:8787"


def main():
    state = requests.get(BASE + "/api/state", timeout=30).json()
    snap, want = {"/api/state": state}, [f"/api/book/{s['ticker']}" for s in state["signals"][:12]]
    for d in state["desks"].values():
        games = [g for g in d["games"] if g["k"] and not g["over"]]
        for g in sorted(games, key=lambda g: "Playoff" not in g["notes"])[:14]:
            want += [f"/api/history/{g['k']['home']['ticker']}", f"/api/book/{g['k']['home']['ticker']}"]

    def fetch(path):
        try:
            r = requests.get(BASE + path, timeout=12)
            return path, r.json() if r.ok else None
        except requests.RequestException:
            return path, None                        # the page says when something wasn't included

    with ThreadPoolExecutor(6) as ex:
        snap.update({k: v for k, v in ex.map(fetch, want) if v})
    print(len(snap) - 1, "of", len(want), "books and charts included")
    snap["/api/combos"] = requests.get(BASE + "/api/combos", timeout=60).json()
    snap["/api/plays"] = dict(requests.get(BASE + "/api/plays", timeout=60).json(), run=ladder.next_step([]), runs=1, bets=[], open=None)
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
