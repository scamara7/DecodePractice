#!/bin/bash
# usage: chain.sh <parallel> gid[:shoot|:back]...   drape -> finish -> draft photo, per garment
n=$1; shift
printf '%s\n' "$@" | xargs -P $n -I{} bash -c 'export NUMBA_NUM_THREADS=1 OMP_NUM_THREADS=1; x={}; g=${x%%:*}; m=${x#*:}; L=/tmp/q_chain_$g.log; V="\"front\",\"back\""; [ "$m" = back ] && V="\"back\","
run() { nice -n -10 python3 -c "
import sys; sys.path.insert(0,\"lib\"); import tailor
for v in ($V): tailor.shoot_(\"$g\",v,res=(640,800),samples=12,threads=2)"; }
if [ "$m" = "$g" ]; then nice -n -10 python3 lib/tailor.py drape $g > $L 2>&1 && nice -n -10 python3 lib/tailor.py finish $g >> $L 2>&1 && run >> $L 2>&1; else run > $L 2>&1; fi; echo $g $? >> /tmp/q_chain.done'
