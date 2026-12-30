#!/bin/bash
# F7 sandbox matrix (virtual clock, 1280x720, DPR 1, fixed60, 420 steps). Original aim conversion (unchanged).
cd /home/user/StormBlade
r() { # mode outname [env...]
  local mode=$1 out=$2; shift 2
  env "$@" SB_MODE=$mode SB_PATTERN=fixed60 SB_DPR=1 SB_AUDIT=0 SB_OUT=gfx-audit/f7/$out.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
}
r base   t1-base-A SB_VIEW=1280x720
r base   t1-base-B SB_VIEW=1280x720
r interp t2-interp-A SB_VIEW=1280x720
r interp t2-interp-B SB_VIEW=1280x720
r base   t3-base SB_VIEW=1280x720
r interp t3-interp SB_VIEW=1280x720
r interp t4-interp-rev SB_VIEW=1280x720
r base   t4-base-rev SB_VIEW=1280x720
r base   t5-base-1281 SB_VIEW=1281x720
r base   t5b-base-midresize SB_VIEW=1280x720 SB_RESIZE_AT=30 SB_RESIZE_TO=1281x720
r base   t6-base-alter100 SB_VIEW=1280x720 SB_F7_ALTER_STEP=100
echo F7-MATRIX-DONE
