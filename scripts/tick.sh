#!/bin/sh
# Tick finished tasks in TASKS.md:  sh scripts/tick.sh 1 2 3
for n in "$@"; do sed -i.bak -E "s/^($n)\. \[ \]/\1. [x]/" TASKS.md; done; rm -f TASKS.md.bak
grep -c '^[0-9]*\. \[x\]' TASKS.md
