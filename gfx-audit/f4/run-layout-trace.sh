#!/bin/bash
# F4: record the layout inputs (viewW/viewH, canvas clientWidth/Height) every step, base and interp, default 1280x720.
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=1 SB_VIEW=1280x720 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$2.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base layout-base
r interp layout-interp
echo F4-LAYOUT-DONE
