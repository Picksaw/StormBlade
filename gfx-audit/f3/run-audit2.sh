#!/bin/bash
cd /home/user/StormBlade
run() { SB_MODE=$1 SB_PATTERN=$2 SB_AUDIT=1 SB_DIAG_MAGNET=$4 SB_OUT=gfx-audit/f3/audit2-$1-$2-$3.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
run base fixed60 std 0
run interp fixed60 std 0
run base wide4to34 std 0
run interp wide4to34 std 0
run base fixed60 magnet 1
run interp fixed60 magnet 1
echo AUDIT2-DONE
