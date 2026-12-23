#!/bin/bash
# Kalshi's public daily trade reports -> small binary files with the trades of the nine 15-minute coin markets (see pub.py).   ./pub.sh 2026-11-01 2026-12-21
cd "$(dirname "$0")" && mkdir -p ../../data/pub && O=$(cd ../../data/pub && pwd) && gcc -O2 -o $O/filter pub_filter.c || exit 1
one() { [ -s $2/$1.rec ] && exit 0; for try in 1 2 3; do curl -s -f -m 600 https://kalshi-public-docs.s3.amazonaws.com/reporting/trade_data_$1.json.gz | gzip -dc 2>/dev/null | $2/filter > $2/$1.tmp && [ -s $2/$1.tmp ] && mv $2/$1.tmp $2/$1.rec && exit 0; sleep 2; done; echo "$1 failed"; }
export -f one; d=$1; while [[ ! $d > $2 ]]; do echo $d; d=$(date -u -d "$d + 1 day" +%F); done | xargs -P 2 -I{} bash -c "one {} $O"
