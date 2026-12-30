#!/bin/bash
cd /home/user/StormBlade
run() { SB_MODE=$1 SB_PATTERN=$2 SB_AUDIT=1 SB_OUT=gfx-audit/f3/$1-$2-$3.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
run base hitch60 r1
run interp hitch60 r1
run base wide4to34 r1
run interp wide4to34 r1
run base fixed60 r3
run interp fixed60 r3
echo ADV-DONE
