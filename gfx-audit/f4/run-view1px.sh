#!/bin/bash
# F4: does a 1-CSS-pixel viewport difference (scale factor change) alter gameplay?
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=1 SB_VIEW=$2 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$3.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base 1281x720 base-w1281
r base 1280x721 base-h721
r interp 1281x720 interp-w1281
echo F4-VIEW1PX-DONE
