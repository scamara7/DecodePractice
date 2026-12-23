"""Local web server. Binds to this machine only."""
import logging
import re
import threading
import webbrowser

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config, engine, kalshi, store, theories, tracker

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
WEB = config.ROOT / "web"
HOSTS = {f"localhost:{config.PORT}", f"127.0.0.1:{config.PORT}"}


@app.middleware("http")
async def local_only(req: Request, call_next):
    """Stops other websites from reaching this server through your browser."""
    origin = req.headers.get("origin")
    if req.headers.get("host") not in HOSTS or (origin and origin.split("://")[-1] not in HOSTS):
        return JSONResponse({"detail": "Local requests only."}, 403)
    if req.method == "POST" and not req.headers.get("content-type", "").startswith("application/json"):
        return JSONResponse({"detail": "JSON only."}, 415)
    r = await call_next(req)
    r.headers["Cache-Control"] = "no-store"
    return r


def ticker_ok(t):
    if not re.fullmatch(r"[A-Z0-9.\-]{4,80}", t):
        raise HTTPException(400, "Bad ticker.")
    return t


def guard(fn, *a):
    try:
        return fn(*a)
    except (engine.Rejected, ValueError) as e:
        raise HTTPException(400, str(e))
    except RuntimeError as e:
        raise HTTPException(502, str(e))


@app.get("/api/state")
def state():
    return engine.state()


@app.get("/api/book/{ticker}")
def book(ticker: str, venue: str = "paper"):
    return guard(kalshi.orderbook, ticker_ok(ticker), venue == "demo")


@app.get("/api/history/{ticker}")
def history(ticker: str):
    return guard(kalshi.history, ticker_ok(ticker))


@app.get("/api/portfolio")
def portfolio():
    return engine.portfolio()


class Order(BaseModel):
    venue: str
    ticker: str
    side: str
    count: float
    price: float


@app.post("/api/order")
def order(o: Order):
    if o.venue not in ("paper", "demo"):
        raise HTTPException(400, "Venue must be paper or demo.")
    return guard(engine.order, o.venue, ticker_ok(o.ticker), o.side, o.count, o.price)


@app.get("/api/plays")
def plays(climbs: bool = False):
    return engine.plays(climbs)


class LadderBet(BaseModel):
    ticker: str
    side: str


@app.post("/api/plays/bet")
def ladder_bet(b: LadderBet):
    return guard(engine.ladder_bet, ticker_ok(b.ticker), b.side)


class Pick(BaseModel):
    ticker: str
    side: str


class Combo(BaseModel):
    picks: list[Pick]
    pays: float = 0.0


@app.get("/api/combos")
def combos():
    return engine.combo_state()


@app.post("/api/combos/price")
def combo_price(b: Combo):
    return guard(engine.combo_price, [(ticker_ok(x.ticker), x.side) for x in b.picks])


@app.post("/api/combos/ladder")
def ladder_combo(b: Combo):
    if not 1 < b.pays < 1000:
        raise HTTPException(400, "Enter the odds you were offered.")
    return guard(engine.ladder_combo, [(ticker_ok(x.ticker), x.side) for x in b.picks], b.pays)


@app.get("/api/dogs")
def dogs():
    return engine.dog_state()


@app.get("/api/theories")
def every_theory():
    return theories.load() or {}


class Tracked(BaseModel):
    bets: list[dict]


@app.get("/api/bets")
def bets():
    return tracker.every()


@app.post("/api/bets")
def save_bets(b: Tracked):
    if not 1 <= len(b.bets) <= 2000:
        raise HTTPException(400, "Send between 1 and 2,000 bets.")
    return guard(tracker.save, b.bets)


class BetId(BaseModel):
    id: str


@app.post("/api/bets/delete")
def drop_bet(b: BetId):
    tracker.remove(b.id)
    return {"removed": b.id}


@app.post("/api/cancel/{order_id}")
def cancel(order_id: str, ticker: str):
    if not re.fullmatch(r"[A-Za-z0-9-]{8,64}", order_id):
        raise HTTPException(400, "Bad order ID.")
    return guard(kalshi.demo, "DELETE", f"/portfolio/events/orders/{order_id}",
                 {"market_ticker": ticker_ok(ticker)})   # orders live on per-sport shards; this routes to the right one


class Halt(BaseModel):
    on: bool


@app.post("/api/halt")
def halt(h: Halt):
    store.flag("halt", "1" if h.on else "0")
    engine._state_at = 0
    return {"halted": h.on}


class Key(BaseModel):
    key_id: str
    pem: str


@app.post("/api/key")
def key(k: Key):
    guard(kalshi.save_key, k.key_id.strip(), k.pem)
    engine._state_at = 0
    return {"balance": guard(kalshi.demo, "GET", "/portfolio/balance")}


@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


app.mount("/", StaticFiles(directory=WEB))


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    engine.start()
    url = f"http://localhost:{config.PORT}"
    print(f"\n  Edge Desk is at {url}  (first load takes about a minute)\n")
    threading.Timer(2, lambda: webbrowser.open(url)).start()
    uvicorn.run(app, host="127.0.0.1", port=config.PORT, log_level="warning")


if __name__ == "__main__":
    main()
