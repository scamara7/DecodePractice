#!/bin/bash
# Kalshi's public daily trade reports -> small binary files with the trades of the 15-minute markets (see pub.py).   ./pub.sh 2026-11-01 2026-12-22
# data/pub/<day>.rec: the nine coins, whole seconds. data/pub/all/<day>.rec: the eight altcoins and eight commodity markets, with milliseconds where Kalshi gives them (from
# December 7). Bitcoin has too many trades to keep twice.
cd "$(dirname "$0")" && mkdir -p ../../data/pub/all && O=${OUT:-$(cd ../../data/pub && pwd)} && mkdir -p $O/all && gcc -O2 -o $O/filter pub_filter.c && gcc -O2 -o $O/filter_all pub_all.c || exit 1
one() {
  [ -s $2/$1.rec ] && [ -s $2/all/$1.rec ] && exit 0
  for try in 1 2 3; do
    rm -f $2/$1.pipe; mkfifo $2/$1.pipe; $2/filter < $2/$1.pipe > $2/$1.tmp & p=$!
    curl -s -f -m 900 https://kalshi-public-docs.s3.amazonaws.com/reporting/trade_data_$1.json.gz | gzip -dc 2>/dev/null | tee $2/$1.pipe | $2/filter_all > $2/all/$1.tmp; ok="${PIPESTATUS[*]}"; wait $p; ok="$ok $?"; rm -f $2/$1.pipe
    [ "$ok" = "0 0 0 0 0" ] && [ -s $2/$1.tmp ] && [ -s $2/all/$1.tmp ] && mv $2/$1.tmp $2/$1.rec && mv $2/all/$1.tmp $2/all/$1.rec && exit 0; sleep 2
  done; echo "$1 failed"; exit 1
}
export -f one; d=$1; while [[ ! $d > $2 ]]; do echo $d; d=$(date -u -d "$d + 1 day" +%F); done | xargs -P 2 -I{} bash -c "one {} $O"
