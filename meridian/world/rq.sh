#!/bin/bash
# one render after another: lines of /tmp/rq.txt are "<scene> <mode>"; finished lines go to /tmp/rq.done
cd "$(dirname "$0")"; touch /tmp/rq.txt /tmp/rq.done; echo ${1:-0} > /proc/self/autogroup
while true; do
  n=$(( $(wc -l < /tmp/rq.done) + 1 )); l=$(sed -n "${n}p" /tmp/rq.txt); [ -z "$l" ] && { sleep 2; [ -f /tmp/rq.stop ] && exit; continue; }
  set -- $l; s=$SECONDS; if [ "$1" = nave ]; then c="python3 nave.py $2"; elif [[ " stage banner " == *" $1 "* ]]; then c="python3 places.py $1 $2"; else c="python3 still.py $1 $2"; fi
  for try in 1 2 3; do
    until [ "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" -gt 3800 ]; do sleep 3; done
    OMP_NUM_THREADS=1 timeout 7000 bash -c "echo 600 > /proc/self/oom_score_adj; exec $c" > /tmp/rq_$1_$2.log 2>&1; r=$?; [ $r = 137 ] || break; sleep 15
  done; echo "$1 $2 exit $r $((SECONDS-s))s" >> /tmp/rq.done
done
