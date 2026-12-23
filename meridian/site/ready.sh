#!/bin/bash
# keeps /tmp/site_ready.txt up to date: the first eleven designs plus every design its team has signed off with notes.md and left alone for two minutes
cd /tmp/claude-0/s/640746637853/scratchpad/meridian/designs
while [ ! -f /tmp/site.stop ]; do
  { for d in button-up/06 essential-tee/06 essential-tee/12 walking-tee/18 walking-tee/00 sweatshirt/06 basketball-jersey/00 oversized-tee/06 oversized-tee/12 youth-tee/18 basketball-jersey/06 cotton-shorts/18 wide-leg-pants/18; do echo $d; done
    for f in $(ls -tr */*/notes.md); do d=${f%/notes.md}; [ -z "$(find $d -maxdepth 1 -name '*.py' -mmin -2)" ] && echo $d; done; } | awk '!s[$0]++' > /tmp/site_ready.tmp; mv /tmp/site_ready.tmp /tmp/site_ready.txt; sleep 20
done
