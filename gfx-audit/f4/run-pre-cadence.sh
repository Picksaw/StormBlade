#!/bin/bash
# F4 Phase 3: does the pre-scenario (menu/boot) frame count or cadence change gameplay?
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_PRE=$2 SB_PRE_PATTERN=$3 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$4.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base 30  fixed60  pre30-60
r base 150 fixed144 pre150-144
r base 150 fixed60  pre150-60
r base 0   fixed60  pre0-60
r interp 150 fixed144 pre150-144-i
echo F4-PRE-DONE
