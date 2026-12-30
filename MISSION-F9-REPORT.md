# Mission F9 — Physical per-update instrumentation and validation

**Status:** instrumentation written and verified in the sandbox. **No physical GPU capture was run.** Nothing is committed, pushed, or merged. This report is uncommitted.

**Scope held:** no gameplay logic, interpolation implementation, RNG behaviour, seed, aim formula, or benchmark threshold was changed. Interpolation was not adopted and its default flag was not touched. The F4 aim correction was not applied. No `src/` file was touched by F9 (the `src/` modifications in `git status` predate F9).

---

## 1. Verdict in one paragraph

The per-update trace and the extended C9 gate work. Identical-input runs PASS. Base versus interpolation passes in every sandbox timing pattern tested, including pause, visibility, and drained-chest cases. Injected pauses fail against the unpaused baseline, and the gate names the earliest differing update call and logical step separately. The trace is opt-in in the sense that `SB_F9_TRACE=0` disables it, and traced and untraced runs match exactly on RNG, shake, trauma, camera, player, kills, score, HP, and per-step state. Three bookkeeping defects were found and fixed during verification (Section 6). Two gaps remain that only a physical run can close: real-clock call-count variance and event recording inside `physical-capture.mjs` (Section 9).

---

## 2. Files

### Modified (uncommitted)
| File | Change |
|---|---|
| `gfx-audit/physical-capture.mjs` | `SB_F9_TRACE` flag (default ON; `=0` disables). RNG draw counter in `SEED_SHIM` (stream values unchanged). `__rngGet` / `__rngSet` / `__rngRewind` helpers. Per-update record inside the existing `g.update` wrapper. blur/focus/visibilitychange/state event log. `out.f9` collection. C9 now combines the F7 input gate and the F9 gate via `combineGates`. Draw counter rebased at `__reseed` and rewound with the drained-chest restore (Section 6). |
| `gfx-audit/f3-determinism.mjs` | Sandbox harness only: `__f9Enabled` flag, `SB_VIS_AT` / `SB_VIS_FRAMES` visibility injection (sets `document.hidden`, dispatches `visibilitychange`, resumes via the App's own `onPause`), and `f9` output block. Stream values unchanged. |

### Created (uncommitted)
| File | Purpose |
|---|---|
| `gfx-audit/f9/update-gate.mjs` | `compareUpdateGate`, `combineGates`. Gating fields, informational hit-stop summary, UNAVAILABLE and length-mismatch handling. |
| `gfx-audit/f9/compare-f9.mjs` | Offline comparator: F7 input gate + F9 gate on two run JSONs. |
| `gfx-audit/f9/run-matrix.sh` | Sandbox matrix runner (groups: `ab`, `rev`, `freq`, `var`, `pause`, `vis`, `chest`, `traced`). |
| `gfx-audit/f9/summarize.mjs` | Writes `gfx-audit/f9/matrix-results.txt`. |
| `gfx-audit/f9/selftest.mjs` | Negative controls for the gate (Section 5). |
| `gfx-audit/f9/traced-vs-untraced.mjs` | Call-level and per-step equivalence check for the harness pairs. |
| `gfx-audit/f9/*.json` | Sandbox run outputs (virtual clock). |
| `gfx-audit/f9/matrix-results.txt` | Matrix verdicts. |
| `gfx-audit/f9-rehearsal-physical-results-{base,interp}.json`, `f9-rehearsal-PHYSICAL-CAPTURE-REPORT.md` | Real-clock **SwiftShader rehearsal** (not physical). |
| `gfx-audit/f9-untraced-physical-results-base.json`, `f9-untraced-PHYSICAL-CAPTURE-REPORT.md` | Real-clock rehearsal with `SB_F9_TRACE=0` (not physical). |

### Preserved, hash-checked after every run (unchanged)
`gfx-audit/physical-results-base.json`, `gfx-audit/physical-results-interp.json`, `gfx-audit/f3-rehearsal-physical-results-base.json`, `gfx-audit/f7-rehearsal-physical-results-base.json`.

---

## 3. Instrumentation coverage

| Requested item | Where recorded | Status |
|---|---|---|
| Logical step and update-call index | `f9.updates[].call`, `harnessStep`, `simStep` (ordinal among simulation-advancing calls) | Recorded |
| Game state | `state`, `paused`, `chest`, `stateAfter` | Recorded |
| Actual dt | `dt` (the argument passed to `update`) | Recorded |
| RNG state and draw position | `pre/post.rng` (`__rngGet`), `pre/post.draws` (counter rebased at reseed) | Recorded. Covers the shared `Math.random` stream only. |
| RNG draws during call | `hookDraws` (pre-update driver hook), `updDraws` (inside `update`) | Recorded |
| Shake X/Y, trauma before/after | `pre/post.shakeX`, `shakeY`, `trauma` | Recorded |
| Camera X/Y before/after | `pre/post.camX`, `camY` | Recorded |
| Player X/Y before/after | `pre/post.px`, `py` | Recorded |
| Hit-stop before/after | `pre/post.hitStop` | Recorded, **informational** (not gating; Section 4.4) |
| Simulation advanced | `simAdvanced`, `simStep` | Recorded |
| Drained call | `drained` (chest modal already open; `harnessStep = -1`) | Recorded |
| Occurred during pause | `paused` | Recorded |
| Visibility, blur, focus, pause/resume events with call index | `f9.events[]` (`type`, `call`, `logical`, `state`, `hidden`, `from`, `to`; wall time `t` recorded but never compared) | Recorded in the sandbox (verified). Event listeners in `physical-capture.mjs` have not run end-to-end (Section 9). |
| Viewport, canvas, DPR, app scale | F7 `stress.commandTrace[].layout` (innerWidth/Height, visualViewport, DPR, canvasRect, canvasBacking, appScale, simViewW/H) | Preserved from F7 |
| Mouse and movement commands, scenario-driver actions | F7 `stress.commandTrace[]` (idx, moveX/Y, mouseX/Y, blink, slash, chest fields) | Preserved from F7 |
| Input gate status | `inputGate` (combined C9 detail includes the F7 and F9 parts) | Recorded |

---

## 4. Gate design (C9)

C9 = F7 identical-input gate **and** F9 per-update gate. FAIL dominates, then UNAVAILABLE. PASS only if both pass.

### 4.1 Gating fields (30 per update call)
`harnessStep, drained, dt, state, paused, chest, simAdvanced, stateAfter, pre.shakeX/Y, pre.trauma, pre.camX/Y, pre.px/py, pre.time, pre.timeScale, pre.rng, pre.draws, hookDraws, updDraws, post.shakeX/Y, post.trauma, post.camX/Y, post.px/py, post.rng, post.draws`. Any mismatch is FAIL.

### 4.2 Reported separately
- **Earliest differing update call** (aligned by call index). Also reports the length mismatch if one side has more calls.
- **Earliest differing logical step** (aligned by simulation-advancing ordinal).
- **Earliest differing pause/visibility event** (by index, timestamps excluded).
- Lists **all** differing fields at the earliest record (`allFields`), not just the first.

### 4.3 UNAVAILABLE
Missing `f9`, `enabled: false`, or an empty update trace yields UNAVAILABLE. Never PASS.

### 4.4 Informational: hit-stop
`pre/post.hitStop` is written by the App loop from wall-clock time between update calls. In real-clock runs it differs between modes in some calls. It does not appear in the gate's FAIL logic. Its count and maximum absolute difference are reported under `counts.hitStopInfo`. This is a deliberate choice, and the report says so. It is not a claim that hit-stop is irrelevant. If hit-stop changed simulation or call sequence, the gating fields would catch it.

---

## 5. Gate self-test (`gfx-audit/f9/selftest.mjs`) — PASS, 13/13 controls

| Control | Expected | Result |
|---|---|---|
| Identical traced runs | PASS | PASS |
| shake +1e-9 at call 100 | FAIL, call 100 `pre.shakeX` | FAIL, call 100 `pre.shakeX` |
| RNG position +1 at call 50 | FAIL | FAIL |
| one update call removed | FAIL (call-count) | FAIL (call 200) |
| base vs base+pause@36 | FAIL with state/pause | FAIL at call 36, fields include `dt, state, paused, simAdvanced, stateAfter, updDraws, post.*` |
| event list differs | FAIL | FAIL (event index 0) |
| hit-stop drift only (1e-4 at call 70) | PASS with info | PASS, info count 1 |
| px +1e-9 at call 70 | FAIL | FAIL |
| F9 missing in one mode | UNAVAILABLE | UNAVAILABLE |
| F9 disabled (`SB_F9_TRACE=0`) | UNAVAILABLE | UNAVAILABLE |
| empty update trace | UNAVAILABLE | UNAVAILABLE |
| F7 mouseX +1e-6 inside combined C9 | FAIL | FAIL |
| F7 PASS + F9 missing | UNAVAILABLE | UNAVAILABLE |

---

## 6. Defects found and fixed during verification

1. **Draw counter included pre-scenario boot draws.** The counter ran from page load, but `__reseed` resets only the stream state. Real-clock boot draws leaked into `pre.draws` (call 0: 1363 vs 1400) even though `pre.rng` matched. **Fix:** `__reseed` also zeroes the counter. Stream values are unchanged.
2. **Drained-chest restore did not rewind the counter.** The post-hook restores RNG state (`__rngSet`) but not the counter, so `pre.draws` drifted by the drained call's 2 draws while `pre.rng` stayed identical at every simulation step. **Fix:** save the counter with the state (`modalBase.draws`) and rewind it on restore (`__rngRewind`). Verified: in the rehearsal where the drained call occurred in one mode only, `pre.rng` was identical at all 421 simulation steps and the counter no longer produced the earliest diff.
3. **Hit-stop gated on wall-clock values.** Hit-stop differed across modes by float drift and by larger amounts (up to ~0.09 s in one rehearsal) without any gating-field change. **Fix:** moved to informational (Section 4.4). This is a gate-scope decision and is flagged for review.

Each change is bookkeeping only. No simulation, RNG stream, or timing path was altered.

---

## 7. Sandbox matrix (virtual clock, `f3-determinism.mjs`, 1280×720, DPR 1, 421 logical steps; SANDBOX ONLY, NOT PHYSICAL)

Full verdicts: `gfx-audit/f9/matrix-results.txt`.

| Group | Pair | C9 | F7 | Update calls | Drained | Notes |
|---|---|---|---|---|---|---|
| Baseline A/B, fixed60 | base-a vs base-b | PASS | PASS | 421/421 | 0/0 | |
| Interp A/B, fixed60 | interp-a vs interp-b | PASS | PASS | 421/421 | 0/0 | |
| Base vs interp, fixed60 | base-a vs interp-a | PASS | PASS | 421/421 | 0/0 | |
| Reverse order (base) | rev-base vs base-a | PASS | PASS | 421/421 | 0/0 | |
| Reverse order (interp) | rev-interp vs interp-a | PASS | PASS | 421/421 | 0/0 | |
| Fixed 144 Hz | base vs interp | PASS | PASS | 421/421 | 0/0 | |
| Hitch 60 | base vs interp | PASS | PASS | 421/421 | 0/0 | |
| Wide 4→34 | base vs interp | PASS | PASS | 424/424 | 3/3 | drained updates in both |
| Jitter 145 | base vs interp | PASS | PASS | 421/421 | 0/0 | |
| Pause at step 36 (3 frames) | base vs interp | PASS | PASS | 421/421 | 0/0 | paused 4, events 3, simAdvanced 417 each |
| Pause at step 35 (3 frames) | base vs interp | PASS | PASS | 421/421 | 0/0 | paused 4, events 3 |
| Visibility change at 36 (4 frames) | base vs interp | PASS | PASS | 421/421 | 0/0 | paused 5, events 4 |
| Chest drained (preset at 35) | base vs interp | PASS | PASS | 423/423 | 2/2 | |
| **Control:** base vs base+pause@36 | base-a vs p36-base | **FAIL** | FAIL | 421/421 | — | earliest call **36** (`dt`, `state`, `paused`, `simAdvanced`, `post.*`); earliest logical step ordinal **36** (harness 36 vs 40); event diff index 0 (`eventCount` 0 vs 3) |
| **Control:** base vs base+pause@35 | base-a vs p35-base | **FAIL** | FAIL | 421/421 | — | earliest call **35** (`dt`); event diff index 0 |
| Traced vs untraced, base | tr-base vs un-base | UNAVAILABLE | PASS | — | — | gate correctly refuses without trace |
| Traced vs untraced, interp | tr-interp vs un-interp | UNAVAILABLE | PASS | — | — | |

**Traced vs untraced equivalence (sandbox, `traced-vs-untraced.mjs`):** for base and interp, all 421 update calls agree on RNG position, draws, shake pre/post, trauma, camera, and player; per-step RNG, px, py, hp, kills, score, and time are identical; `finalState` is identical; total draws 45,496 in both. The check is non-trivial: every compared key exists and has no undefined values.

**Note on the pause controls:** a pause changes the update sequence, so the logical-step ordinal shifts (harness 36 vs 40). The gate reports this as a real difference, not an alignment error. Base versus interp under the same pause still PASSES, so the pause is not itself a source of base-versus-interp divergence in the sandbox. This agrees with F8.

---

## 8. Real-clock rehearsal (`physical-capture.mjs`, SwiftShader — NOT PHYSICAL, NOT CERTIFYING)

Command used: `SB_REHEARSAL=1 SB_SKIP_BUILD=1 SB_TAG=f9-rehearsal- node gfx-audit/physical-capture.mjs` (and `SB_TAG=f9-untraced- SB_F9_TRACE=0` for the untraced case).

- **Command trace (per-step F7 commands, positions, camera, layout) is identical** between traced and untraced runs for all 421 steps, and between base and interp.
- **Simulation records (RNG pre/post, shake, trauma, camera, player) are identical** for all 421 simulation-advancing calls between base and interp.
- **C9 for base vs interp: FAIL (INVALID by design).** Update-call sequences differed in this run: base 421 calls with 0 drained, interp 422 calls with 1 drained (chest modal). The earliest differing call is 337 (`harnessStep`: drained `-1` vs `337`). The logical-step comparison reports **no** differing field. The gate reports this separately, as intended.
- **Earlier rehearsal runs** (before the fixes in Section 6) gave base vs interp call counts of 423 vs 422 and then 422 vs 422. The call count varies with wall-clock chest timing, so the real-clock sequence is not guaranteed identical between modes.
- The rehearsal's C3 criterion fails on SwiftShader frame rate (41 steps/s, needs 45–75). That is expected for a software renderer and is not an F9 finding.
- Preserved physical captures: SHA-256 unchanged after every run.

---

## 9. Blind spots (remaining)

1. **No physical data.** Everything here is sandbox or SwiftShader. No physical GPU result exists for F9.
2. **Real-clock call-count variance.** In real-clock runs, whether a chest modal produces a drained update can differ between modes. C9 then returns FAIL/INVALID even when every logical step is identical. In the physical run, read the logical-step result (`earliestLogicalStep`) separately from the call result (`earliestUpdateCall`). Do not read a call-level FAIL as a simulation divergence unless the logical result also shows one.
3. **Event listeners in `physical-capture.mjs` have not run end-to-end.** The blur, focus, visibilitychange, and state events are verified in the sandbox harness (`f3-determinism.mjs`) and by gate self-test, but the rehearsal runs had 0 events because no pause was injected. The physical run will show whether real focus and visibility events are delivered and logged.
4. **Sandbox visibility and blur are synthetic.** They use `document.hidden` override and dispatched events. They do not reproduce real OS focus loss or rAF throttling.
5. **Hit-stop is informational.** Its maximum difference in real-clock runs (up to ~0.09 s) is not explained by this mission. If it moves a gating field in a physical run, the gate will catch it. If it moves only hit-stop, it will not.
6. **The draw counter covers only the shared `Math.random` stream.** Cosmetic streams (render uses a separate mulberry32; audio uses its own stream) are not counted. This follows the F8 classification.
7. **Events are recorded only while the recording window is open** (`c.rec`). Events before scenario start are not logged.
8. **Layout and viewport are recorded per step (F7 command trace), not per update call.** Shake and camera are recorded per update.
9. **`finalState` is captured at a wall-clock moment after the run.** It differs between real-clock runs even when the per-step trace is identical. It is not used for equivalence.
10. **The sandbox pause reproduction is one mechanism, not proof of the physical cause.** F8's caveat stands.
11. **Default ON for the physical run.** The F9 trace is enabled by default so that the physical gate is not UNAVAILABLE. `SB_F9_TRACE=0` disables it. This is a deliberate choice, to be confirmed.

---

## 10. Exact PowerShell command for the next physical capture (NOT RUN)

From the repository root, Windows PowerShell:

```powershell
$env:SB_TAG="mission-f9-"; npm run validate:physical
```

- Writes `gfx-audit/mission-f9-physical-results-{base,interp}.json` and `mission-f9-PHYSICAL-CAPTURE-REPORT.md` in the repository root. It does not overwrite the preserved captures.
- The GPU gate refuses SwiftShader or software renderers, so a rehearsal result cannot be mistaken for a physical one.
- **Read before using any number:** `inputGate` in both JSON files (C9). Check `f9.updates` counts and `f9.events`. Check `earliestUpdateCall` and `earliestLogicalStep` separately. Do not compare runs whose C9 is FAIL except to locate the first differing call or logical step.
- To turn the F9 trace off for comparison, add `$env:SB_F9_TRACE="0";` before the command. The result will be UNAVAILABLE for C9 by design.

---

## 11. Reproducibility

```
node gfx-audit/f9/selftest.mjs
bash gfx-audit/f9/run-matrix.sh ab      # and rev, freq, var, pause, vis, chest, traced
node gfx-audit/f9/summarize.mjs         # writes gfx-audit/f9/matrix-results.txt
node gfx-audit/f9/traced-vs-untraced.mjs
```

Rehearsal: `SB_REHEARSAL=1 SB_SKIP_BUILD=1 SB_TAG=f9-rehearsal- node gfx-audit/physical-capture.mjs`.
