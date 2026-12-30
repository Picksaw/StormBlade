#!/bin/bash
# F4 Phase 4: does the magnet (orb pull, the only path that moves orbs) occur naturally in the standard scenario?
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=fixed60 SB_DPR=1 SB_VIEW=1280x720 SB_AUDIT=1 SB_OUT=gfx-audit/f4/$2.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base magnet-nat-base
r interp magnet-nat-interp
echo F4-MAGNET-NAT-DONE
