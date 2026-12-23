#!/bin/bash
# usage: chain2.sh <parallel> <WxH> <samples> gid[:finish|:shoot]...   (default: drape + finish + photo)
n=$1; export RES=$2 SMP=$3; shift 3
printf '%s\n' "$@" | xargs -P $n -I{} bash -c 'export NUMBA_NUM_THREADS=1 OMP_NUM_THREADS=1; x={}; g=${x%%:*}; m=${x#*:}; L=/tmp/q_chain_$g.log; : > $L; ok=0
[ "$m" = "$g" ] && { nice -n -10 python3 lib/tailor.py drape $g >> $L 2>&1 || ok=1; }
[ $ok = 0 ] && [ "$m" != shoot ] && { nice -n -10 python3 lib/tailor.py finish $g >> $L 2>&1 || ok=1; }
[ $ok = 0 ] && { nice -n -10 python3 -c "
import sys; sys.path.insert(0,\"lib\"); import tailor
w,h=map(int,\"$RES\".split(\"x\"))
for v in (\"front\",\"back\"): tailor.shoot_(\"$g\",v,res=(w,h),samples=$SMP,threads=2)" >> $L 2>&1 || ok=1; }
echo $g $m $ok >> /tmp/q_chain.done'
