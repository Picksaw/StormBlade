#!/bin/bash
cd /home/user/StormBlade
SB_MODE=base SB_PATTERN=fixed60 SB_AUDIT=1 SB_DIAG_MAGNET=1 SB_OUT=gfx-audit/f3/diag-base-magnet.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
SB_MODE=interp SB_PATTERN=fixed60 SB_AUDIT=1 SB_DIAG_MAGNET=1 SB_OUT=gfx-audit/f3/diag-interp-magnet.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
echo MAG-DONE
