#!/bin/bash
cd /home/user/StormBlade
SB_MODE=base SB_PATTERN=fixed60 SB_MOUSE_EVERY=23 SB_OUT=gfx-audit/f3/mouse-base.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
SB_MODE=interp SB_PATTERN=fixed60 SB_MOUSE_EVERY=23 SB_OUT=gfx-audit/f3/mouse-interp.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
echo MOUSE-DONE
