#!/bin/bash
# The fair test: plays the locked rule on every whole day since December 23, 2026, days nobody had seen when it was locked, and shows them on the page.   ./fair.sh [last day]
# It needs no desk that runs all the time, only the public files. A day's files come out about ten hours after it ends (UTC). About 15 minutes, 300 MB to download for every new day.
cd "$(dirname "$0")" || exit 1
export OMP_WAIT_POLICY=PASSIVE NUMBA_NUM_THREADS=2 PYTHONDONTWRITEBYTECODE=1 LAT=500
a=2026-12-23; b=${1:-$(date -u -d "-34 hours" +%F)}; coins=BTC,ETH,SOL,XRP,DOGE,BNB,HYPE,ZEC,NEAR
[[ $b < $a ]] && echo "nothing new before $a is over" && exit 1
step() { echo "$(date -u +%T) $*"; nice -n 10 "$@" || { echo "stopped: $*"; exit 1; }; }
step python3 -W ignore k1s.py $coins $a $b
for c in ${coins//,/ }; do [ -f ../../data/s1/$c-$b.npy ] || { echo "Binance has no prices for $c on $b yet"; exit 1; }; done
step node ../fetch.mjs 0 add
step ./pub.sh "$(date -u -d "$a - 1 day" +%F)" $b
step python3 -W ignore pub.py build $a $b
step python3 -W ignore now.py run $b
step python3 -W ignore now.py trades
step python3 -W ignore now.py score
