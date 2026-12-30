#!/usr/bin/env bash
# Mission F9 sandbox matrix (virtual clock, SANDBOX ONLY). Usage: bash gfx-audit/f9/run-matrix.sh <group>
set -u
cd "$(dirname "$0")/../.." || exit 1
run() { # name mode pattern [extra env...]
  local name=$1 mode=$2 pat=$3; shift 3
  env SB_MODE=$mode SB_PATTERN=$pat SB_VIEW=1280x720 SB_OUT=gfx-audit/f9/$name.json "$@" timeout 600 node gfx-audit/f3-determinism.mjs 2>&1 | tail -1
}
case "$1" in
  ab)     # 1-2 baseline A/B, 3-4 interpolation A/B, 5 base vs interp
    run base-a base fixed60; run base-b base fixed60
    run interp-a interp fixed60; run interp-b interp fixed60 ;;
  rev)    # 4 reverse execution order: interpolation first, then baseline
    run rev-interp interp fixed60; run rev-base base fixed60 ;;
  freq)   # 5 fixed 144 Hz
    run fixed144-base base fixed144; run fixed144-interp interp fixed144 ;;
  var)    # 6 hitch and variable-frame patterns
    run hitch60-base base hitch60; run hitch60-interp interp hitch60
    run wide-base base wide4to34; run wide-interp interp wide4to34
    run jit-base base jitter145; run jit-interp interp jitter145 ;;
  pause)  # 7 blur/pause at 36, 8 at 35 (both modes, identical injection)
    run p36-base base fixed60 SB_PAUSE_AT=36 SB_PAUSE_FRAMES=3; run p36-interp interp fixed60 SB_PAUSE_AT=36 SB_PAUSE_FRAMES=3
    run p35-base base fixed60 SB_PAUSE_AT=35 SB_PAUSE_FRAMES=3; run p35-interp interp fixed60 SB_PAUSE_AT=35 SB_PAUSE_FRAMES=3 ;;
  vis)    # 9 visibility change + resume
    run vis-base base fixed60 SB_VIS_AT=36 SB_VIS_FRAMES=4; run vis-interp interp fixed60 SB_VIS_AT=36 SB_VIS_FRAMES=4 ;;
  chest)  # 10 drained chest updates (chest preset at 35 in a 3-step frame)
    run chest-base base fixed60 SB_F8=1 SB_F8_CHEST_AT=35; run chest-interp interp fixed60 SB_F8=1 SB_F8_CHEST_AT=35 ;;
  traced) # traced vs untraced (both with the F8 shake/trauma/camera outer trace, which is independent of F9)
    run tr-base base fixed60 SB_F8=1; run tr-interp interp fixed60 SB_F8=1
    run un-base base fixed60 SB_F8=1 SB_F9_TRACE=0; run un-interp interp fixed60 SB_F8=1 SB_F9_TRACE=0 ;;
  *) echo "unknown group"; exit 2 ;;
esac
