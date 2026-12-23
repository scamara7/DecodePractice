#!/bin/bash
# arms down + finish (no photo). usage: chain3.sh <parallel> gid...
n=$1; shift
printf '%s\n' "$@" | xargs -P $n -I{} bash -c 'export NUMBA_NUM_THREADS=1 OMP_NUM_THREADS=1; g={}; L=/tmp/q_low_$g.log; nice -n -10 python3 lib/tailor.py lower $g > $L 2>&1 && nice -n -10 python3 lib/tailor.py finish $g >> $L 2>&1; echo $g low $? >> /tmp/q_chain.done'
