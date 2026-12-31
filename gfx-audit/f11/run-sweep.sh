#!/usr/bin/env bash
# Mission F11 sandbox sweep (virtual clock, SANDBOX ONLY). Forced blade distance at the latch is a
# controlled test setup applied identically to both modes; it is not part of the default scenario.
set -u
cd "$(dirname "$0")/../.." || exit 1
run() { local name=$1; shift; env SB_F11=1 SB_PATTERN=fixed60 SB_VIEW=1280x720 SB_OUT=gfx-audit/f11/$name.json "$@" timeout 600 node gfx-audit/f3-determinism.mjs 2>&1 | tail -1; }
case "$1" in
  dist) for d in 60 90 103 104 117 129 130 160; do for m in base interp; do run d$d-$m SB_MODE=$m SB_F10_LATCH_AT=5 SB_F11_FORCE_DIST=$d; done; done ;;
  ab)   for m in base interp; do run ab-$m-a SB_MODE=$m SB_F10_LATCH_AT=5 SB_F11_FORCE_DIST=117; run ab-$m-b SB_MODE=$m SB_F10_LATCH_AT=5 SB_F11_FORCE_DIST=117; done ;;
  block) for m in base interp; do run blk-$m SB_MODE=$m SB_F10_LATCH_AT=5 SB_F11_FORCE_DIST=117 SB_F10_BLOCK_PRIMARY=1; done ;;
  nolatch) for m in base interp; do run nolatch-$m SB_MODE=$m; done ;;
  *) echo unknown; exit 2 ;;
esac
