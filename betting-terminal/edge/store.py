"""Paper account in SQLite: fills, settlement, closing-line value."""
import sqlite3
import threading
import time
from contextlib import contextmanager

from . import config
from .pricing import fee

_lock = threading.RLock()
DB = config.DATA / "desk.db"


@contextmanager
def db():
    with _lock:
        config.DATA.mkdir(exist_ok=True)
        c = sqlite3.connect(DB)
        c.row_factory = sqlite3.Row
        c.execute("""create table if not exists fills(id integer primary key, ts real, ticker text, event text, label text,
            side text, count real, price real, fee real, fair real, start real, close_mid real, payout real, settled real)""")
        if "run" not in [r["name"] for r in c.execute("pragma table_info(fills)")]:
            c.execute("alter table fills add column run integer")      # ladder attempt; null = the main paper account
        c.execute("""create table if not exists seen(ticker text, side text, phase text, first real, price real, best_roi real,
            primary key(ticker, side, phase))""")
        c.execute("create table if not exists flags(k text primary key, v text)")
        try:
            with c:
                yield c
        finally:
            c.close()


def flag(k, v=None):
    with db() as c:
        if v is not None:
            c.execute("insert or replace into flags values(?,?)", (k, v))
            return v
        r = c.execute("select v from flags where k=?", (k,)).fetchone()
        return r["v"] if r else None


def record(ticker, event, label, side, count, price, fair, start, run=None, free=False):
    """free: the price already includes every cost, as with odds quoted by a sportsbook."""
    with db() as c:
        f = 0.0 if free else fee(price, count)
        c.execute("insert into fills(ts,ticker,event,label,side,count,price,fee,fair,start,run) values(?,?,?,?,?,?,?,?,?,?,?)",
                  (time.time(), ticker, event, label, side, count, price, f, fair, start, run))
        return f


def rows(open_only=False, ladder=False):
    """The main paper account's fills, or the ladder's. They never share money."""
    with db() as c:
        return [dict(r) for r in c.execute(f"select * from fills where run is {'not ' if ladder else ''}null "
                                           + ("and payout is null " if open_only else "") + "order by ts desc, id desc")]


def mark_close(ticker, yes_mid):
    """Keeps overwriting until the game starts; what is left is the closing price."""
    with db() as c:
        c.execute("""update fills set close_mid = case side when 'yes' then ? else 1 - ? end
                     where ticker=? and payout is null and start is not null and start > ?""",
                  (yes_mid, yes_mid, ticker, time.time()))


def settle(ticker, yes_value):
    with db() as c:
        c.execute("update fills set payout = count * case side when 'yes' then ? else 1 - ? end, settled=? "
                  "where ticker=? and payout is null", (yes_value, yes_value, time.time(), ticker))


def saw(plays):
    """Remembers every price that met the EV floor: once per market and phase, with its best EV."""
    with db() as c:
        for p in plays:
            c.execute("""insert into seen values(?,?,?,?,?,?) on conflict do update
                         set best_roi = max(best_roi, excluded.best_roi)""",
                      (p["ticker"], p["side"], p["phase"], time.time(), p["price"], p["roi"]))


def seen():
    """How many different bets have cleared their bar since the terminal started keeping track."""
    with db() as c:
        return c.execute("select count(*) n from (select distinct ticker, side from seen)").fetchone()["n"]


def summary():
    r = rows()
    spent = sum(x["count"] * x["price"] + x["fee"] for x in r)
    back = sum(x["payout"] or 0 for x in r)
    done = [x for x in r if x["payout"] is not None]
    clv = [x for x in r if x["close_mid"] is not None and x["start"] and x["start"] < time.time()]
    staked = sum(x["count"] * x["price"] for x in clv)
    return dict(cash=config.PAPER_BANKROLL + back - spent,
                open_cost=sum(x["count"] * x["price"] + x["fee"] for x in r if x["payout"] is None),
                realized=sum(x["payout"] - x["count"] * x["price"] - x["fee"] for x in done), settled=len(done),
                clv=sum(x["count"] * (x["close_mid"] - x["price"]) for x in clv) / staked if staked else None, clv_n=len(clv))
