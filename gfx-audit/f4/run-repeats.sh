#!/bin/bash
# F4 Phase 3: alternating-order same-mode repeats at identical layout (1280x720, DPR1, no resize).
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=1 SB_VIEW=1280x720 SB_AUDIT=0 SB_OUT=gfx-audit/f4/$2.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r interp rep-i1
r base rep-b2
r interp rep-i2
r base rep-b1
echo F4-REPEATS-DONE
