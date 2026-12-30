#!/bin/bash
# F4: with the driver aim-unit correction (SB_AIM_FIX=1), is gameplay independent of layout size and mid-run resize?
cd /home/user/StormBlade
r() { SB_AIM_FIX=1 SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=1 SB_VIEW=$2 SB_RESIZE_AT=$3 SB_RESIZE_TO=$4 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$5.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base 1280x720 0 1280x720 fix-base-none
r base 1280x720 30 1281x720 fix-base-f30
r interp 1280x720 30 1281x720 fix-interp-f30
r base 1281x720 0 1280x720 fix-base-w1281
r base 1280x720 0 1280x720 fix-base-none-r2
echo F4-AIMFIX-DONE
