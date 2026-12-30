#!/bin/bash
# F4: a CSS-size change mid-run (emulated applyResize at frame 30) on base and interp, plus no-resize reference.
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=1 SB_VIEW=1280x720 SB_RESIZE_AT=$2 SB_RESIZE_TO=$3 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$4.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base 0 1280x720 mid-base-none
r base 30 1281x720 mid-base-f30
r interp 30 1281x720 mid-interp-f30
echo F4-MIDRESIZE-DONE
