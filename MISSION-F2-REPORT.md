# Mission F2 — Physical A/B integrity & chest automation

**Status: harness fixed and sandbox-rehearsed. No valid physical F2 capture exists yet.**
**Verdict: INVALID (benchmark) — the prior physical A/B is invalid; the new harness must be run on the RX 6800 XT before any performance claim.**
No commits, pushes, merges, `src/` changes, or interpolation changes. Interpolation remains OFF by default.

## 1. Root cause of the chest stall (Phase 1, code-confirmed)

- Proximity open (`engine.ts` director ~L6404–6442): `dist<52 && credits>=cost` → deduct credits, `pickChestOptions()` (Math.random shuffle), set `chestPick`, `timeScale = 0`.
- `update()` returns early while `chestPick` is set (`if (chestPick) { stepFx(dt); return; }`). `timeScale = 0` stops the App accumulator from growing, so `game.update()` is **never called** while the modal is open.
- The harness driver and its `__stressHook` run only inside the `update` wrapper. They therefore could never see or close the modal. The run froze until a human clicked a buff. After the click the driver resumed, but the scenario state had been disturbed, which explains the later walk-into-boss death the user saw.
- Baseline's paint gate suppresses redraws while the modal is open. Interpolation's `interpDraw` path does not depend on `timeScale`, so modal wall-time contaminates raw draw intervals differently per mode. This is why F2 excludes modal windows from the draw-interval statistics (raw data is kept).

## 2. C3 predicate discrepancy (Phase 5)

`evaluateCriteria` required `sane(r)` = `!errors.length && 45 ≤ stepsPerSec ≤ 75` in addition to the stated conditions. Neither conjunct was printed in the label or detail. `stepsPerSec` was wall-clock based, so seconds frozen at a chest modal dragged it below 45 → FAIL despite healthy kills/score/throws/checkpoints. F2 fix: rate uses the active first-to-last update window (`stepsPerSecActive`), thresholds unchanged, and the detail lists every conjunct with `(FAIL)` markers.

## 3. Exact harness changes (`gfx-audit/physical-capture.mjs`, working copy; `MISSION-F2-harness.patch` for Windows)

1. **Chest watcher** (in page): 25 ms poller; when `g.chestPick` appears it calls the same entry the UI uses, `g.chooseChest(idx)`, with a fixed preference list (identical in both modes). Verifies `chestPick === null` and `timeScale` after close; up to 3 attempts; records appearance step, options, choice, closure time.
2. **Stall watchdog** (Node): if simulation steps make no progress for 20 s while the scenario is incomplete → `automationFailures` entry and the run is marked invalid (never silently continued).
3. **Resume verification**: after each chest, throws/teleports must advance (exempt only if the chest opened within 18 steps of the end).
4. **Drained-step neutralization**: when a chest opens mid-frame the App loop can run extra fx-only `update()` calls in the same frame (accumulator remainder), consuming sim RNG (`shakeX/Y`), advancing the camera, and aging cosmetic fx arrays. These are wall-clock-grouping dependent. The harness now:
   - does not call the driver for drained steps and does not advance the logical step index (`logicalIdx`, counted only while recording);
   - snapshots `rng`, `time`, camera, shake/flash/vignette, `siphonTextT`, the five fx arrays (`particles`, `rings`, `bolts`, `texts`, `blinkGhosts`), and `spawnBudget` at the end of the opening update, and restores them after every drained step;
   - reports `drainedFxUpdates` and `modalDrainedRestored` so the effect size stays visible.
5. **Zeroed `g.time` at scenario setup** (boot/menu frames accumulate it wall-clock-dependently; sim logic does not read it).
6. **Modal-excluded metrics**: draw-interval p50/p95/p99/max excluding chest windows, draws inside modal windows, modal total ms, active steps/s, raw wall steps/s.
7. **Criteria**: C3 rewritten (above); C7 extended to credits/chestsRemaining/state/chestOpen and canonical full-buff comparison; new **C8** run-validity gate (full steps, ≥4 checkpoints, every scenario chest closed and resume-verified, zero deaths/automation failures, both modes).
8. **Output tagging**: `SB_TAG` (e.g. `mission-f2-`) prefixes all outputs so earlier captures are preserved. Default is unchanged, so the original files are never overwritten unless the tag is omitted.

## 4. Determinism analysis (Phase 4) — first divergence

Measured with the forced-chest test (`gfx-audit/f2-chest-test.mjs`, sandbox, uses the shipped INSTRUMENT code):

- **Before fixes**: chest events, options, and picks were identical across modes, but sim state was offset by one index. Cause: a drained fx-only update consumed a driver index in one mode only (`idx` = `updates.length`). First divergence at logical step 1 (position, camera, RNG, enemy position). Verified by per-step trace.
- **After index + RNG/camera/fx restore**: the forced test passes with an empty trace divergence in the traced window (first 70 steps), identical chest records, and identical checkpoints.
- **Full sandbox rehearsal (420 steps) before fx-array restore**: checkpoints 0–4 identical; first divergence at **checkpoint 5 (step 360), field `particles` (base 479, interp 474)**; then kills/position/enemies diverged by cp6. Mechanism: `canSpawn()` (engine L1109–1114) gates spawns on `particles.length` vs `MAX_PARTICLES` and on `spawnBudget`, so unrestored particle aging in drained steps altered later spawn decisions. This is an original-game coupling, not an interpolation effect; it is neutralized in the harness only, not changed in gameplay.
- **After fx-array restore** (current): all 7 checkpoints identical; 3 drained steps in the interp run, 3 restored; base 0 drained. C7 PASS.

Attribution of the older step-60 divergence: the drained-step index shift is consistent with a chest-timing cause (modal opening mid-frame differs by wall-clock). This is a **hypothesis**; the earlier captures did not record drained counts, so it cannot be confirmed from existing files. The physical F2 run records these counts directly.

Not yet attributed: whether buff picks differ (they did not in any F2 run; both modes used the same rule), and hit-stop/input-gating coupling to App-loop frame counts (hit-stop decrements in the App loop; not yet traced across modes).

## 5. Rehearsal results (SANDBOX ONLY — SwiftShader, ~15–20 Hz; not physical evidence)

Files: `gfx-audit/f2-rehearsal-physical-results-{base,interp}.json`, `f2-rehearsal-PHYSICAL-CAPTURE-REPORT.md`.

- Both modes (final run): 420 steps, 0 automation failures, 0 deaths, 2 scenario chest events each, every chest closed and resume-verified (2/2 resumes true).
- C7 PASS (7/7 checkpoints identical). C8 PASS. C4 PASS. C6 PASS.
- C1 FAIL (SwiftShader), C2 FAIL (~20 Hz), C3 FAIL on sandbox step rate (~36–39 steps/s active, CPU-bound), C5 PASS in the final run — all sandbox-only and not meaningful for the physical verdict.
- Forced-chest test (`gfx-audit/f2-chest-test.mjs`): PASS in both modes (same options, same pick, verified closure, resume verified, 0 deaths, identical checkpoints).

## 6. Performance audit (Phase 5) — NOT POSSIBLE YET

Performance is only comparable after gameplay equivalence on physical hardware, which has not been captured. The draw cadence, p50/p95/p99/max, long-task overlap, hit-stop effect, and raster evidence will be read from the new physical JSON. Sandbox numbers are not used for any conclusion.

## 7. What is needed to finish (smallest user action)

On the RX 6800 XT Windows machine, from the repository root in PowerShell (after applying `MISSION-F2-harness.patch` or pulling once it is committed):

```
$env:SB_TAG="mission-f2-"; npm run validate:physical
```

Then send back the `mission-f2-PHYSICAL-CAPTURE-REPORT.md` and `gfx-audit/mission-f2-physical-results-{base,interp}.json`. The run is automated end to end; no clicks are needed. If the run stalls, it is marked invalid automatically and the reason is recorded.

## 8. Verdict

- Prior physical A/B (user-reported stalls): **INVALID** — automation stalled at chest modals; equivalence not established.
- New harness: **fixed and sandbox-validated** for chest automation, determinism of checkpoints, and run validity. Not yet validated on physical hardware.
- Benchmark verdict: **INVALID until a physical F2 run passes C3, C7, C8 on both modes.** No interpolation performance claim is made.
