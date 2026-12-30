#!/bin/bash
# Mission F3 reproducibility matrix (sandbox, virtual frame clock). Each line = one run.
cd /home/user/StormBlade
run() { SB_MODE=$1 SB_PATTERN=$2 SB_AUDIT=1 SB_OUT=gfx-audit/f3/$1-$2-$3.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
run base fixed60 r1
run base fixed60 r2
run base fixed144 r1
run base jitter145 r1
run base jitter145 r2
run interp fixed60 r1
run interp fixed60 r2
run interp fixed144 r1
run interp jitter145 r1
run interp jitter145 r2
echo MATRIX-DONE
