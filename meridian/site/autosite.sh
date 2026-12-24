#!/bin/bash
# autosite.sh <priority> <worker>: builds page pictures for every finished design in /tmp/site_ready.txt whenever its art or garment photo is newer
cd /tmp/claude-0/s/640746637853/scratchpad/meridian/site; export OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1; echo ${1:-0} > /proc/self/autogroup
while [ ! -f /tmp/site.stop ]; do
  n=0
  for d in $(cat /tmp/site_ready.txt); do
    g=${d%%/*}; [ -f /tmp/site_hold_$g ] && continue; k=/tmp/site_done_${d/\//-}; l=/tmp/site_lock_${d/\//-}
    x=/tmp/site_fail_${d/\//-}; [ -f $x ] && [ -n "$(find $x -mmin -4)" ] && continue      # it failed a moment ago: let its designer finish
    if [ ! -f $k ] || [ -n "$(find ../designs/$d -maxdepth 1 -name '*.py' -newer $k)" ] || [ ../garments/$g/front.npz -nt $k ] || [ ../garments/$g/back.npz -nt $k ]; then
      mkdir $l 2>/dev/null || continue
      until [ "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" -gt 1800 ]; do sleep 3; done
      touch $k.t; echo "== $2 $d $(date -u +%H:%M:%S)" >> /tmp/autosite.log; bash -c "echo 500 > /proc/self/oom_score_adj; exec timeout 1500 python3 -W ignore build.py all $d" >> /tmp/autosite.log 2>&1; r=$?; echo "== $2 $d exit $r $(date -u +%H:%M:%S)" >> /tmp/autosite.log
      if [ $r = 0 ]; then mv $k.t $k; rm -f $x; else touch $x; fi; rmdir $l; n=1; break
    fi
  done
  [ $n = 0 ] && sleep 10
done
