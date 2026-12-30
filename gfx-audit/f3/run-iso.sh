#!/bin/bash
cd /home/user/StormBlade
r() { SB_MODE=$1 SB_PATTERN=$2 SB_MOUSE_EVERY=$3 SB_AUDIT=1 SB_OUT=gfx-audit/f3/iso-$1-$4.json node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
r base fixed60 0 nomouse
r interp fixed60 0 nomouse
r base fixed60 23 mouse23
r interp fixed60 23 mouse23
r base fixed60 7 mouse7
r interp fixed60 7 mouse7
echo ISO-DONE
