"""Records live order books of the nine 15-minute markets every few seconds:  python3 books.py [minutes=120] [every=5]
data/books/<start>.jsonl lines: [unix time, coin, close time, yes bids [[price, contracts] x5 best first], no bids [... x5]]"""
import sys, os, json, time, urllib.request, urllib.error, datetime as D
from zoneinfo import ZoneInfo
COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR']; K = 'https://api.elections.kalshi.com/trade-api/v2/markets/orderbooks?tickers='


def ticker(c, t): e = D.datetime.fromtimestamp(t, ZoneInfo('America/New_York')); return f'KX{c}15M-{e:%y}{e:%b}'.upper() + f'{e:%d%H%M}-{e:%M}'


def main(minutes, every):
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/books/'); os.makedirs(out, exist_ok=True); f = open(f'{out}{int(time.time())}.jsonl', 'a'); end = time.time() + minutes * 60; n = bad = 0
    while time.time() < end:
        a = time.time(); close = int(a) // 900 * 900 + 900; T = {ticker(c, close): c for c in COINS}
        for _ in range(15):
            try: r = json.load(urllib.request.urlopen(urllib.request.Request(K + '&tickers='.join(T), headers={'User-Agent': 'btc-terminal'}), timeout=8)); break
            except Exception: r = None; bad += 1; time.sleep(.3)
        if r:
            now = round(time.time(), 2)
            for b in r['orderbooks']:
                q = b['orderbook_fp']; side = lambda s: [[float(p), float(v)] for p, v in (q.get(s) or [])[-5:]][::-1]; f.write(json.dumps([now, T[b['ticker']], close, side('yes_dollars'), side('no_dollars')]) + '\n')
            n += 1; f.flush()
        time.sleep(max(0, every - (time.time() - a)))
    print('snapshots', n, 'failed tries', bad)


if __name__ == '__main__': main(float(sys.argv[1]) if len(sys.argv) > 1 else 120, float(sys.argv[2]) if len(sys.argv) > 2 else 5)
