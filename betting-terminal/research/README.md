# Research

One folder per family of theories. Each `final.py` prints every theory's score as JSON; the other files are helpers it imports.
Names, rules and verdicts are in `data/theories.json`, which the Theories tab reads.

```
python research/run.py                 # runs everything again and says where a number moved
python research/run.py form calendar   # just these
python research/exam.py calendar       # the same rules on games nobody had looked at
```

These are notebooks, not product code: short, dense, and written to answer one question. They need these downloads first, in this order. Kalshi limits how fast you can ask, so give it an evening.

```
pip install -r requirements.txt -r requirements-dev.txt
python -m edge.backtest nba
python -m edge.backtest cfb
for x in odds logs kalshi stars old old-cfb; do python -m edge.dogdata $x; done
for x in box combos first; do python -m edge.combodata $x; done
for x in nba nba-side cfb; do python -m edge.boarddata $x; done
python -m edge.livedata
python -m edge.livedata old
python -m edge.polydata nba 2026-11-06 2026-12-22
python -m edge.polydata cfb 2026-11-06 2026-12-22
python -m edge.propexam list
python -m edge.propexam pull
```

Every bet is scored by `edge/lab.py`, so all theories pay the same costs and get the same kind of range.
