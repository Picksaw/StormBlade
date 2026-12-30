# Mission F4 — Physical determinism root-cause audit

**Status:** cause of sandbox-reproducible divergence **identified and proven**. Link to the user's physical run **not proven**, because the physical JSON files are not in the workspace (see §1). No `src/` gameplay code, interpolation defaults, or feature flags were changed. No commits, pushes, or merges were made by F4. Existing F3 captures and `gfx-audit/physical-capture.mjs` are untouched.

---

## 0. Bottom line

1. **The simulation takes the viewport size as an input.** `viewW`/`viewH` feed the reset position, camera follow, and spawn/portal radii. The physical harness does **not** pin the viewport (`gfx-audit/physical-capture.mjs` L540/L801: `ctxOpts = {}` on a physical candidate), and `App.tsx` L1077 re-applies layout on every `ResizeObserver` callback. Any CSS-size difference between runs, or any change during a run, changes gameplay.
2. **Measured first divergence (sandbox, input and interp otherwise identical):**
   - A 1-CSS-pixel width change **at setup** diverges at **step 0, field `px`** (2406.7057 → 2407.2057).
   - The same 1-px change **applied mid-run** (frame 30, emulating `applyResize`) diverges at **step 18, field `px`** (2442.0779299 → 2442.0779495). The trace is identical up to step 17.
3. **The driver has a unit error in its aim** (`__aimNearest`, physical-capture L295–296). It multiplies the world offset by `clientWidth/viewW` (= the app's scale factor, 1.278 at 1280×720). Real input does not do this (`input.ts` L254–255: `mouseX = cssX / scale`). This makes aim depend on layout. Fixing it removes the aim part of the dependence but **not** the camera part (see §4).
4. **Interpolation is not causal** in any measured divergence. Under identical layout, base and interp match exactly, including with a mid-run resize.
5. **The known orb restore bug** (`interp.ts` L529) is real, but **not on the standard scenario's path** (the magnet never activates there). It does not explain the physical result.

---

## 1. Phase 1 — Reproduce and classify

### 1a. Physical JSON files: NOT AVAILABLE

The two physical runs (baseline cp60 17 kills / px 2651.557 / py 901.377; interp cp60 18 kills / px 2651.437 / py 902.094) are **not present** in the workspace. Every JSON in the workspace has `virtualRenderer: true` and `physicalGpuCaptured: false`, and none contains 2651.437. Their cp60 values come from sandbox runs (kills 18, py 901.328).

**Limit:** physical trace excerpts, per-step driver schedules, and the physical viewport cannot be inspected from here.
**Smallest user action:** upload the two physical JSON files (`mission-f3-physical-results-base.json` and `-interp.json`, or whatever `SB_TAG` produced) into the repository, or send them in chat. The MISSION-F4 patch (§6) also records layout in future runs.

### 1b. Driver identity (from code)

| Driver input | Source | Step-exact? |
|---|---|---|
| Movement | `physical-capture.mjs` `__stressHook`: `moveX/moveY` set from `idx/60 % 4`, inside `update()` | Yes (set on every logical step) |
| Blink | `idx % 9 === 0` | Yes |
| Slash | `idx % 12 === 6` and sword `held` | Yes |
| Aim | `__aimNearest()` at the same indices; uses `g.px/py`, `camX/camY`, `viewW/viewH`, **`cv.clientWidth`** | Step-indexed, but **depends on layout** (see §4) |
| Enemy spawn | `idx % 60 === 30` | Yes |
| Chest choice | watcher closes modal with fixed preference (F2) | Yes (choice rule identical) |
| RNG | `SEED_SHIM` reseeded at setup; `__rngSet` restores after drained steps | Yes |
| Input isolation | `__inputIsolate()` (F3): blocks real pointer/key/touch/wheel at window capture | Yes (`inputBlocked={}` per the user) |

`idx` counts logical sim steps (drained modal steps get `-1`), so movement and command timing are **not** tied to frame count.

### 1c. Starting state

Measured: with identical layout, base and interp start with identical gameplay state. Traces match at step 0 (`layout-base` vs `layout-interp`, §3). Starting state **does** differ when the layout differs (§2).

---

## 2. Phase 2 — First divergence (measured)

Harness: `gfx-audit/f3-determinism.mjs` (virtual clock, per-step trace with `px, py, pvx, pvy, sword, hp, kills, score, enemy counts/HP, bossHp, orbs, sideSwords, credits, hitStop, timeScale, rng, orbXY`).

| Test | Result | First differing step / field | Values |
|---|---|---|---|
| Base 1280×720 vs base 1281×720 (setup) | diverges | **step 0, `px`** | 2406.7056832 vs 2407.2056832 |
| Base 1280×720 vs base 1280×721 (setup) | diverges | step 0 `px` | 2406.7056832 vs 2405.7056832 |
| Base, no resize vs base, **mid-run 1-px resize at frame 30** | diverges | **step 18, `px`** | 2442.0779293 vs 2442.0779495 (Δ 2.0e-5) |
| Base vs interp, same mid-run resize | **identical** | none | — |
| Base vs base (repeat, same layout) | identical | none | — |
| Interp vs interp (repeat, same layout) | identical | none | — |

Trace excerpt, mid-run resize (step 17–18):

```
no-resize  step18: px=2442.0779293  (swS/sword matched through step 17)
resize@f30 step18: px=2442.0779495  (first differing field: px)
```

The trace is identical through step 17 in both runs. The `resizeLog` for `mid-base-f30` and `mid-interp-f30` is identical: `viewWBefore 1002.3119`, `viewWAfter 1002.4999`, `clientW 1281`, `scale 1.2778`.

Frame 30 precedes step 18 because the fixed-60 frame pattern includes frames that do not step (verified: steps run on frames 0,1,5,9,13–18). Step 18 is the first step in which the aim is rewritten after frame 30.

---

## 3. Phase 3 — Reproducibility and attribution

### 3a. Same-mode repeats, alternating order, identical layout (1280×720, DPR 1, fixed60)

| Pair | Gameplay first diff | Checkpoints | Chests |
|---|---|---|---|
| base vs base (`layout-base` / `rep-b1` / `rep-b2`) | NONE | identical | identical |
| interp vs interp (`layout-interp` / `rep-i1` / `rep-i2`) | NONE | identical | identical |
| base vs interp, same order and layout | NONE | identical | identical |
| `rep-b1` vs `rep-i1`, `rep-b2` vs `rep-i2` | NONE | identical | identical |

### 3b. Attribution by channel

| # | Channel | Tested | Result | Attribution |
|---|---|---|---|---|
| 1 | **Initial state** | 1-px layout change at setup | Diverges at step 0 `px` | **Yes, when layout differs** |
| 2 | **Input scheduling** | Driver is step-indexed (§1b) | Repeats identical | No |
| 3 | **Hit-stop / wall-clock** | Pre-scenario frame count 0 / 30 / 150, cadence 60 vs 144 Hz (`f4/pre*.json`) | No gameplay difference | No (`hitStop` is App-level; the engine writes but never reads it inside `update()`, `engine.ts` L1562–7939) |
| 4 | **Gameplay RNG** | `rng` in the per-step trace; equal in all identical-layout pairs | Equal | No |
| 5 | **Collision/update ordering** | Not isolated separately; the trigger is the aim/camera input, which is read before collisions | — | Not separately proven |
| 6 | **Render → sim mutation** | §4 | Base: none. Interp: latent orb defect (magnet only), particle drift (no gameplay read) | No (for the standard scenario) |
| 7 | **Harness instrumentation** | Aim unit error (§4); viewport not pinned | Confirmed | **Yes (aim unit error + unpinned viewport)** |
| — | DPR / device scale | 1, 1.25, 2 (`f4/dpr*.json`) | No gameplay difference | No |
| — | Physical input | `inputBlocked={}` (user) | — | Excluded for the physical run |

### 3c. Pre-scenario and device-scale results (base unless noted)

| Run | Result vs default |
|---|---|
| pre-phase 30 frames @60 Hz (default) | reference |
| pre-phase 150 frames @144 Hz | identical |
| pre-phase 150 frames @60 Hz | identical |
| pre-phase 0 frames | identical |
| interp, pre-phase 150 @144 Hz | identical to base |
| DPR 2 / DPR 1.25 | identical |
| interp, DPR 2 | identical to base DPR 1 |

---

## 4. Phase 4 — Known restore bug and aim/camera layout dependence

### 4a. `interp.ts` L529 — confirmed defect

`restoreInterp` calls `restoreArray(s.currOrbRefs, s.currOrbRefs)`. `restoreArray(refs, curr)` (L339) restores each `refs[i]` from `curr[i]`. Because both arguments are the same orb array, every orb is restored from **itself**, so the restore is a no-op. The stored snapshot `s.currOrbs` (filled at L372) is never read.

Affected by the bug: **orbs only** (`applyArray(g.orbs, …)` at L456 moves them during render, and the restore never reverts them). Every other restore call passes the stored snapshot correctly (projs, shards, pickups, gems, side swords, enemies, sword, trail, camera, player).

### 4b. Can it affect the physical scenario? — No, on the standard path (measured)

Orbs move only under the magnet pull (`engine.ts` L5947–5953, `magnetT > 0`) or race-mode drift (not used in Outlands). The magnet is set by picking up a random `magnet` orb (`consumeOrb`, L6086, `magnetT = 6`). Measured in the standard scenario (`f4/magnet-nat-*.json`, base and interp):

- steps with `magnetT > 0`: **0**
- steps with an orb inside the 340 px pull radius: **0**
- maximum orbs on screen: **1**
- orb-related between-step mismatches: **0**

So the defect does not act in the standard scenario. It remains a **latent** defect for any run that picks up a magnet orb, and it should be fixed as a separate, approved interpolation change (not in F4).

Particle drift (`interp.ts` L478 subtracts `vx*backSec` at apply; `restoreInterp` adds it back, not exactly invertible in floating point) is also measured but not gameplay-relevant: particle positions are never read by gameplay; the only engine read of `particles` is its length in `canSpawn()` (L1112), which the drift does not change.

### 4c. Aim and camera depend on the layout (measured)

- **Aim unit error (harness):** the driver writes `mouseX = (world − camX) / viewW × clientW`, which equals `(world − camX) × scale` (≈1.278 at 1280×720). Real input (`input.ts` L254–255) writes `mouseX = cssX / scale`, and the renderer draws world at `(world − camX) × scale` (`render.ts` L350), so the correct value is `mouseX = world − camX`. An override that uses the correct value (`SB_AIM_FIX=1`) changes gameplay (boss HP at cp60 86.4 → 73.6), so **it changes the scenario**, not only the harness.
- **Camera follow (engine, legitimate):** `engine.ts` L2090 sets `tx = px − viewW/2`. A layout change moves the camera, which moves the world aim even with the corrected driver. With the aim fix in place, a mid-run 1-px resize still diverges at step 18 (`px` Δ 3.7e-5). This is real game behaviour, not a harness bug.
- **Viewport in the physical harness:** the physical run does not pin the viewport, and `App.tsx` re-applies layout via `ResizeObserver` (L1077). So a size change between runs or during a run is a real simulation input.

---

## 5. Does this explain the user's physical numbers?

**Not proven.** The magnitude is plausible: a 1-px layout change moves sandbox cp60 `px` and `py` by about 0.5 each with kills unchanged (`f4/dpr1` vs `f4/base-w1281`). The user's baseline-to-interp gap is 0.12 px and 0.72 py with 1 kill difference, which is the same order. The user's baseline cp60 `px` (2651.557) matches the sandbox baseline exactly, but `py` (901.377 vs 901.328) does not.

Hypothesis: the two physical runs had different window or CSS sizes at setup, or a size change during the run (for example, a layout change when the chest modal appears). **This needs the physical JSON files or the viewport size to confirm**. Interpolation remains **not causal** (identical under identical layout).

---

## 6. Smallest safe corrective patch

**Not applied.** `MISSION-F4-physical-harness.patch` (25 lines, verified to apply cleanly with `patch --dry-run`; `node --check` passes) contains:

1. `__aimNearest`: `mouseX = best.x − camX`, `mouseY = best.y − camY` (removes the aim unit error).
2. `__stressSnap`: adds `viewW`, `viewH`, `canvasCssW`, `canvasCssH` to each checkpoint (instrumentation only, no sim change).

**Needs your decision before applying:**
- Fix 1 changes the scenario's results (the baseline outcome changes). Previous physical numbers were produced with the unit error.
- Pinning the viewport (for example, a fixed 1280×720 context) would remove layout dependence, but it changes the physical benchmark conditions. I have not proposed it as a patch.

Not in F4 scope: the orb restore (`interp.ts` L529) fix. It is a separate interpolation change requiring approval.

---

## 7. Files

- `MISSION-F4-ROOT-CAUSE-REPORT.md` — this report.
- `MISSION-F4-physical-harness.patch` — proposed harness patch, not applied.
- `gfx-audit/f3-determinism.mjs` — harness extended (test-only env flags): `SB_VIEW`, `SB_DPR`, `SB_RESIZE_AT`/`SB_RESIZE_TO` (emulated `applyResize` at a frame), `SB_AIM_FIX` (test-only aim correction), `fixed144` pre-pattern; trace adds `vW vH cW cH mT orbInRange`.
- `gfx-audit/f4/*.json` — all F4 traces; scripts `gfx-audit/f4/run-*.sh`.
- `gfx-audit/physical-capture.mjs` — **unchanged**.
- No `src/` changes. No commits, pushes, or merges.
