# Mission F7 — Physical validation instrumentation

**Scope:** instrumentation and validity gating only. The existing aim formula is **unchanged** (F4 correction not applied). No `src/` gameplay changes, no interpolation changes, no RNG changes, no fixes to unrelated bugs, no acceptance-threshold changes. No commits, pushes, or merges.

**Not claimed:** physical validation, interpolation adoption, or any performance result. No physical capture was run. Every result below is a sandbox result (virtual clock or SwiftShader rehearsal).

---

## 1. Exact files changed

| File | Status | Change |
|---|---|---|
| `gfx-audit/physical-capture.mjs` | modified | Adds `window.__layoutSnap`; adds `layout` to every checkpoint; adds `layoutSetup` and `layoutFinal`; adds a per-step `commandTrace` to `stress`; adds gate criterion **C9**; imports `compareInputGate`. The aim formula (L296) and all existing criteria C1–C8 are unchanged. Test-only hook: `window.__f7AlterStep` (undefined in real runs). |
| `gfx-audit/f3-determinism.mjs` | modified (test harness) | Writes `stress.commandTrace`, `layoutSetup`, `layoutFinal`; accepts `SB_F7_ALTER_STEP` (test-only injection). Default behaviour unchanged. |
| `gfx-audit/f7/input-gate.mjs` | new | Identical-input gate (`compareInputGate`): command + layout comparison, separate simulation observation. |
| `gfx-audit/f7/compare-f7.mjs` | new | CLI: gate result + first simulation divergence for two run JSONs. |
| `gfx-audit/f7/run-matrix.sh`, `run-compare.sh` | new | Sandbox matrix and comparison scripts. |
| `gfx-audit/f7/matrix-results.txt` | new | Comparison output. |
| `gfx-audit/f7/t*.json`, `smoke-base.json` | new (generated) | Sandbox run outputs. |
| `gfx-audit/f7-rehearsal-physical-results-{base,interp}.json`, `f7-rehearsal-PHYSICAL-CAPTURE-REPORT.md` | new (generated, sandbox rehearsal) | Output of the physical harness in rehearsal mode. **Not physical.** |
| `MISSION-F7-REPORT.md` | new | This report. |

**Preserved (hash-checked before and after the rehearsal):** `gfx-audit/physical-results-base.json`, `gfx-audit/physical-results-interp.json`, `gfx-audit/f3-rehearsal-physical-results-base.json` — all unchanged. `gfx-audit/f3/*` captures untouched. `MISSION-F4-physical-harness.patch` unchanged and not applied. `src/` not modified by F7.

Diff check: `git diff HEAD -- gfx-audit/physical-capture.mjs` shows 63 insertions and one deleted line. The deleted line is the original `stress: { … }` object, rewritten with three added keys (`commandTrace`, `layoutSetup`, `layoutFinal`). No other original line changed.

---

## 2. Instrumentation schema

### 2a. Layout record (`window.__layoutSnap`) — at setup, every checkpoint, every step, and at the end

Every field is a measured value or `null`. Availability flags say whether the source object existed. Numbers are kept at full double precision.

| Field | Source | Null when |
|---|---|---|
| `step` | logical step index (`null` at setup) | — |
| `innerWidth`, `innerHeight` | `window.innerWidth/innerHeight` | never in browser |
| `visualViewport` `{width,height,scale,offsetLeft,offsetTop}` | `window.visualViewport` | `visualViewportAvailable=false` |
| `devicePixelRatio` | `window.devicePixelRatio` | — |
| `canvasRect` `{x,y,width,height}` | `canvas.getBoundingClientRect()` | `canvasAvailable=false` |
| `canvasBacking` `{width,height}` | `canvas.width/height` | `canvasAvailable=false` |
| `canvasClientWidth/Height` | `canvas.clientWidth/Height` | `canvasAvailable=false` |
| `appScale` | `window.__sbInput.scale` (App scale, `App.tsx` L1069–1072) | `inputAvailable=false` |
| `simViewW`, `simViewH` | `game.viewW/viewH` | `gameAvailable=false` |
| `camX`, `camY`, `shakeX`, `shakeY` | `game.camX/camY/shakeX/shakeY` | `gameAvailable=false` |
| `mouseX`, `mouseY`, `usingMouse`, `hasAim` | `input` state | `inputAvailable=false` |
| `moveX`, `moveY` | `input.moveX/moveY` | `inputAvailable=false` |

### 2b. Command record (`stress.commandTrace`) — one per logical step (421 in a 420-step run)

Recorded inside the step hook after the driver's commands for that step and before the update.

| Field | Type | Gate |
|---|---|---|
| `idx` | step index | input |
| `moveX`, `moveY` | movement driver values | input |
| `mouseX`, `mouseY` | actual aim values after the driver writes them | input |
| `blink`, `slash` | command issued this step | input |
| `chestPickOpen`, `chestChoiceIdx` | modal state and policy choice | input |
| `chestEventCount`, `chestLastOptions`, `chestLastChoiceId` | watcher's cumulative chest events and latest choice | input |
| `layout` | layout record (§2a) | layout |
| `throwEv` | a throw completed this step | sim observed (not gated) |
| `px`, `py`, `camX`, `camY` | sim state at command time | sim observed (not gated) |

Chest modals freeze the simulation (`timeScale=0`), so no step records exist while a modal is open. The chest choice is therefore recorded through the watcher's events, not the step hook.

### 2c. Setup and final values

- `stress.layoutSetup` — layout record taken at scenario setup, after input isolation.
- `stress.layoutFinal` — layout record taken at the last step.

### 2d. Gate criterion C9

Added to `evaluateCriteria` after C7. It compares `commandTrace` and `layout` at every step between baseline and interpolation. The gate result is written to both JSON files as `inputGate`. **Any FAIL means the run is INVALID.** C1–C8 thresholds are unchanged.

---

## 3. Example checkpoint record (sandbox, base, step 60)

Trimmed from `gfx-audit/f7/t1-base-A.json` (`cps[step=60].layout`):

```json
{"step":60,"innerWidth":1280,"innerHeight":720,
 "visualViewport":{"width":1280,"height":720,"scale":1,"offsetLeft":0,"offsetTop":0},
 "visualViewportAvailable":true,"devicePixelRatio":1,
 "canvasRect":{"x":0,"y":0,"width":1280,"height":720},"canvasAvailable":true,
 "canvasBacking":{"width":1280,"height":720},"canvasClientWidth":1280,"canvasClientHeight":720,
 "appScale":1.277047634830318,"inputAvailable":true,
 "simViewW":1002.3118676932316,"simViewH":563.8004255774428,"gameAvailable":true,
 "camX":2118.4614564448716,"camY":620.2639976956079,
 "shakeX":13.173476546070615,"shakeY":10.486834856098827,
 "mouseX":574.8970354622197,"mouseY":314.2427254576306,"usingMouse":true,"hasAim":true,
 "moveX":0,"moveY":-1}
```

Matching command record at step 60: `moveY=-1`, `blink=false`, `slash=false`, `throwEv=false`, `chestPickOpen=false`, `px=2651.5566`, `py=901.3282`.

---

## 4. Input-trace comparison results

Gate = commands (`idx, moveX, moveY, mouseX, mouseY, blink, slash, chestPickOpen, chestChoiceIdx, chestEventCount, chestLastOptions, chestLastChoiceId`) and layout (`innerWidth, innerHeight, visualViewport, devicePixelRatio, canvasRect, canvasBacking, canvasClientWidth/Height, appScale, simViewW/H`). The comparison is exact (canonical JSON). Within each step, layout is checked before commands, because a layout difference is the upstream cause.

Source: `gfx-audit/f7/matrix-results.txt`. Sim divergence = first difference in gameplay fields (`px, py, pvx, pvy, swS, swX, swY, swVX, swVY, hp, kills, score, nEn, enHpSum, bossHp, nOrb, nSide, credits, timeScale, rng, orbXY`).

---

## 5. All sandbox matrix results (original aim conversion)

Every run: `gfx-audit/f3-determinism.mjs`, virtual clock, fixed 60 Hz, 420 logical steps (421 records), seed 424242, 1280×720, DPR 1, page errors 0.

| # | Test | Input gate | First input/layout diff | First sim divergence | Checkpoints (7 each) | Chests |
|---|---|---|---|---|---|---|
| T1 | base A vs base B | **PASS** | none | none | identical | 2 / 2 |
| T2 | interp A vs interp B | **PASS** | none | none | identical | 2 / 2 |
| T3 | base vs interp | **PASS** | none | none | identical | 2 / 2 |
| T4 | repeat, reversed order (interp then base) | **PASS** | none | none | identical | 2 / 2 |
| T5 | base 1280 vs base 1281 wide (setup) | **FAIL — INVALID (layout)** | step 0, `innerWidth` 1280 vs 1281 | step 0, `px` 2406.7057 vs 2407.2057 | — | 2 / 1 |
| T5b | base, no resize vs base, 1 px resize at frame 30 | **FAIL — INVALID (layout)** | step 16, `canvasRect.width` 1280 vs 1281 | step 18, `px` 2442.0779294 vs 2442.0779495 | — | 2 / 1 |
| T6 | base vs base with mouseX +1e-6 injected at step 100 | **FAIL — INVALID (input)** | step 100, `mouseX` 668.4489593 vs 668.4489603 | none (sim identical) | — | 2 / 2 |

Original aim conversion is used in all rows (the driver formula is unchanged). T1–T4 are the reproduction and repeat set; T3 is the baseline-vs-interpolation comparison.

Realistic-clock check (`physical-capture.mjs` real rAF, rehearsal): base and interp layout identical throughout (innerWidth 1280, canvas 1280×720, DPR 1, `appScale` 1.277048), C9 PASS, 421 command records per mode.

---

## 6. Proof that the 1-px viewport change is detected

- **At setup (T5):** the gate reports `layout` at step 0, field `innerWidth` (1280 vs 1281). The simulation diverges at the same step, `px`. The detection happens at the earliest step where the difference exists.
- **Mid-run (T5b):** the gate reports `layout` at step 16, field `canvasRect` (width 1280 → 1281). The first simulation divergence is at step 18, `px`. The layout change is flagged **two steps before** the simulation diverges.
- Detection does not depend on the simulation diverging: the gate checks the layout inputs themselves.

## 7. Proof that the altered-input test is rejected

- **T6:** `mouseX` was changed by +1e-6 at step 100 in one run only. The gate reports **INVALID (input)** at step 100, field `mouseX`, with both values shown.
- The gate fires even though the simulation shows **no** divergence (`firstSimDivergence = null`). A run whose commands differ is invalid whether or not the difference has yet reached the simulation.

---

## 8. Earliest divergent simulation field and step (this mission)

| Case | Earliest divergent simulation step | Field |
|---|---|---|
| Baseline vs baseline (identical layout) | none | — |
| Interpolation vs interpolation (identical layout) | none | — |
| Baseline vs interpolation (identical layout, identical commands) | none | — |
| Reversed-order repeat | none | — |
| 1 px viewport change at setup | step 0 | `px` |
| 1 px viewport change at frame 30 | step 18 (layout visible at step 16) | `px` |
| Altered command (+1e-6 mouseX at step 100) | none (input-gate INVALID at step 100) | — |

Conclusion from the sandbox matrix: **baseline and interpolation do not diverge when commands and layout are identical.** Any simulation divergence observed in this matrix follows a layout difference, not an interpolation effect.

---

## 9. Remaining limitations

1. **No physical capture was run.** Physical validity is not established by this mission.
2. The sandbox uses a virtual clock (matrix) or SwiftShader at about 20 Hz (rehearsal). Real GPU, display refresh, and real frame timing are not reproduced.
3. The layout record reads browser-visible values only: `innerWidth/Height`, `visualViewport`, canvas rect and backing size, DPR, and app scale. It does not capture OS window geometry, monitor, or compositor scaling beyond those values.
4. The in-run altered-input test injects the change inside the harness, not through a real device. The real-device path is not exercised by this test.
5. Shake (`shakeX/Y`) is recorded as the value present at command time. Its effect on aim is not gated, since the aim formula is unchanged.
6. The chest policy is identical by construction (`__chestChoiceFor`). The gate records the policy's choice identity and the offered options; it does not verify the modal's real-time closing behaviour.
7. Pre-scenario menu state is outside the gate (only the setup record is taken at scenario start).
8. C9 is an added validity gate. It does not change any existing threshold. An existing aim-unit error (F4) remains: it is recorded by the layout and command fields but **not corrected**, per this mission's constraint. Layout-dependent aim will therefore show up as a layout-sensitive run until the F4 decision is made.
9. The physical gate (`C9`) has run only in sandbox rehearsal, not on hardware.

---

## 10. Exact physical validation command (not run)

From the repository root, Windows PowerShell:

```powershell
$env:SB_TAG="mission-f7-"; npm run validate:physical
```

This runs `node gfx-audit/physical-capture.mjs` (the GPU gate refuses non-physical renderers unless `SB_REHEARSAL=1`). It writes `gfx-audit/mission-f7-physical-results-{base,interp}.json` and `mission-f7-PHYSICAL-CAPTURE-REPORT.md` at the repository root. Read `inputGate` and criterion C9 in both JSON files before using any performance number. Do not compare runs whose C9 is FAIL.

**Not requested or performed in this mission.**
