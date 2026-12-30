#!/bin/bash
cd /home/user/StormBlade
SB_MODE=base SB_PATTERN=fixed60 SB_PRE=31 SB_AUDIT=0 SB_OUT=gfx-audit/f3/base-fixed60-pre31.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
SB_MODE=base SB_PATTERN=fixed60 SB_PRE=150 SB_PRE_PATTERN=jitter145 SB_AUDIT=0 SB_OUT=gfx-audit/f3/base-fixed60-pre150j.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
SB_MODE=interp SB_PATTERN=fixed60 SB_PRE=150 SB_PRE_PATTERN=jitter145 SB_AUDIT=0 SB_OUT=gfx-audit/f3/interp-fixed60-pre150j.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
echo PRE-DONE
