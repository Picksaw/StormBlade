#!/bin/bash
# F4 Phase 3: does device pixel ratio or viewport size change gameplay?
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=$2 SB_VIEW=$3 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$4.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base 1 1280x720 dpr1
r base 2 1280x720 dpr2
r base 1.25 1280x720 dpr125
r base 1 1920x1080 v1080
r interp 2 1280x720 dpr2-i
echo F4-DPR-DONE
