# Mission F8 — Camera shake divergence root cause

**Status: not resolved.** The earliest *physical* divergence cannot be determined from the workspace. The physical JSON that contains the step-36 values is not present (see §1). Sandbox work narrows the candidates and excludes several. It does not reproduce the physical signature.

**Constraints observed:** no `src/` changes, no interpolation or RNG changes, no aim correction, no physical capture, no commit, push, or merge. This report is uncommitted.

---

## 1. Evidence available

- The values quoted in the F8 brief (shakeX −5.832536 / 9.107569; mouseX 794.145341 / 810.423362; first sim divergence step 55 px) were searched for across all `*.json`, `*.md`, `*.txt`, and `*.mjs` in the repository. **None are present.**
- `gfx-audit/physical-results-{base,interp}.json` are older runs: `physicalGpuCaptured: false`, `refreshHz` 15 and 20, no `stress.commandTrace`, no per-step shake. They cannot be used for step 36.
- The current physical harness (`physical-capture.mjs`) records per-step `shakeX/Y`, `camX/Y`, `px/py`, `mouseX/Y`, and `layout` through the command trace. It does **not** record `state`, the update `dt`, the RNG position, the draw count, enemy positions, or pause/visibility events. Those are the fields needed to decide this question.

## 2. Code facts (MEASURED from source)

| Question | Answer | Where |
|---|---|---|
| Where is shake generated? | Only in `update()`: `shakeX/Y = (Math.random()−0.5)·30·trauma²`. Two draws from the **shared** seeded `Math.random` stream on every `update()` call. | `src/game/engine.ts` L2068–2072 |
| Is it drawn before the chest / state early-returns? | Yes. The draws come before the `state !== 'playing'` return and before the `chestPick` return. A chest-pending or paused update still consumes shake draws. | `engine.ts` L2071–2072 vs L2085, L2106 |
| Does rendering consume the shared stream? | No. `render.ts` and `audio-core.ts` use dedicated mulberry32 streams. `render.ts` has zero `rand`/`Math.random` calls. | `render.ts` L9–14; `audio-core.ts` L120–126 |
| Does interpolation write shake, trauma, RNG, or camera? | No. `interp.ts` is documented and implemented as draw-only; `applyInterp`/`restoreInterp` bracket one draw. Sandbox traces show zero draws outside `update()` in both modes. | `src/game/interp.ts` header; F8 traces |
| Does the physical aim driver use shake? | **No.** `mouseX = ((best.x − camX)/viewW)·clientWidth`. No shake term, no RNG. | `physical-capture.mjs` L296 |
| Does `hitStop` change the update sequence? | Not in the sandbox. `hitStop` is decremented by real `dt` in `App.tsx`, but the logical step sequence was identical across timing patterns (§3). | `App.tsx` L1148–1170 |
| Does a pause call `update()`? | **Yes.** When `phase !== 'playing'` or `state !== 'playing'`, `App.tsx` calls `game.update(min(dt, 2·STEP))` every frame. Each call draws shake, decays trauma by the **frame** dt, and advances `time`. The physical and F3 harnesses count these calls as logical steps (no state check in the step hook). | `App.tsx` L1174 (else branch); `engine.ts` L2083–2085; `physical-capture.mjs` `__stressHook` |
| What causes a pause? | `window` `blur` (and `document.hidden`) call `togglePause()` during play, setting `state='paused'`. | `App.tsx` L1080–1088, L720–732 |
| Any other non-logical RNG consumer? | `App.tsx` L951 (Outlands win only) and `auth.ts` L384 (run id at run end). Neither runs during the scenario. | — |

## 3. Sandbox matrix (MEASURED)

Harness: `gfx-audit/f3-determinism.mjs` with the new opt-in trace `SB_F8=1`. Virtual clock, seed 424242, 1280×720, DPR 1. Comparator: `gfx-audit/f8/compare-f8.mjs`. Each row reports the **earliest** differing update call (any state), the earliest logical-step shake difference, and the earliest logical-step px difference.

| Run | Update calls (logical / unlogged) | Draws outside update | Result |
|---|---|---|---|
| A. base vs interp, fixed60 | 421 / 0 | 0 | **identical** on every field, all calls |
| B. base vs interp, wide4to34 | 425 / 4 (3 drained at chest, 1 after end) | 0 | **identical**; drained calls 337–339 each draw 2 and are restored exactly |
| C. base vs interp, hitch60 | 422 / 1 | 0 | **identical** |
| D. base vs interp, fixed144 | 421 / 0 | 0 | **identical** |
| E. base fixed60 vs base wide4to34 vs base hitch60 vs base fixed144 (logical steps only) | — | — | logical RNG, shake, trauma, camera, px **identical** across all four timing patterns |
| F. base vs interp, chest preset at step 35 with a 3-step frame (2 drained updates) | 423 / 2 | 0 | **identical**; drained restore is complete |
| G. base vs interp, aim driver removed (`SB_NOAIM=1`), fixed60 | 421 / 0 | 0 | **identical** |
| H. base vs base + 3-frame window blur at logical 36 (`SB_PAUSE_AT=36 SB_PAUSE_FRAMES=3`) | 421 / 0 (pause frames counted as logical steps) | 0 | **diverges at call 36** (see §4) |
| I. base+pause@36 vs interp+pause@36 | — | — | **identical** (interpolation is not the cause) |
| J. base vs base + pause@35 | — | — | px and camX differ at pre-update 36 (px 2523.360 vs 2528.657; camX 1927.596 vs 1942.785) |
| K. base+pause@36 (3 frames) vs base+pause@36 (5 frames) | — | — | diverge at call 40 (`dt`) and call 41 (`rng`) |
| L. no-flag regression: base fixed60 without F8 flags vs traced run | — | — | RNG, px, final state **identical** — instrumentation does not alter the default run |

In the runs I inspected, shake was already nonzero at step 1, so an RNG misalignment from step 0 would have shown in shake immediately. The physical split at step 36 therefore implies a stream or state divergence that starts at or just before step 36, not a misalignment from the start.

## 4. The earliest divergence in the reproduced pause (case H, MEASURED)

| Pre-update call | Unpaused | Paused at 36 |
|---|---|---|
| 36 `state` | playing | **paused** |
| 36 `dt` | 0.016666666666666666 (STEP) | **0.016666666666666743** (frame dt) |
| 36 draws during update | +135 | **+42** (2 shake + driver actions) |
| 36 `px` after update | 2528.657 | 2528.657 (no advance) |
| 37 `trauma` (pre) | 1.0000 | **0.9717** (decayed by paused frame) |
| 37 `px` (pre) | 2533.338 | **2528.657** |

Earliest actual divergence in case H: **call 36, the first update run while `state='paused'`.** The sim does not advance, but the harness step hook still runs the driver, which draws RNG. Trauma then differs and shake and position split at 37.

This case **does not match** the physical signature. In the physical report, px and camera match at 36 while shake differs. A pause at 35 gives a camera and px split at 36, and a pause at 36 gives the shake split at 37. No single pause in the sandbox produces the physical signature. The pause is a real mechanism, but I could not show it is the cause of the physical split.

## 5. Gate blind spot (MEASURED)

`compare-f7.mjs` on case H reports: gate **FAIL** at step **45** (`mouseX` 646.63 vs 686.81), while the first simulation divergence is at step **36** (`px`). The gate catches the pause only after the aim changes. Its command record does not include `state`, so it cannot flag a pause on the step it happens. This is a gap in C9 that should be closed before the next physical run.

## 6. Ranked hypotheses (for the physical run to decide)

1. **Non-playing updates (pause, blur, hidden tab) in one run only.** Reproduced; it diverges at the first paused update. The sandbox signature does not match the physical report, so it is a candidate, not a confirmed cause. Confirm by logging `state` and any blur/visibility events per update in the physical run.
2. **Drained chest updates with an incomplete restore.** Excluded in the sandbox (cases B and F), where the restore is exact. Not excluded for physical runs with a different frame structure, but the restore code path is the same.
3. **Hit-stop and frame grouping.** Excluded in the sandbox (cases A, C, D, E).
4. **Interpolation.** Excluded (cases A–D, F, G, I).
5. **Aim driver feedback.** Excluded for shake (case G, and the formula has no shake term). A mouse split at identical camera and viewport would need different enemy positions, which the physical trace does not record.

The physical signature (shake differs while px, camera, and layout match at the same step) is not produced by any mechanism reproduced here. The next step is a physical run that logs per update call: `state`, `dt`, `rng`, `draws`, shake pre/post, trauma, camera, px, hitStop, and pause events. I have not requested it, as this mission forbids physical capture.

## 7. Files

- `gfx-audit/f3-determinism.mjs` — **modified (uncommitted, on top of F7 `c3c65cf`)**. Test-only, opt-in, default behavior unchanged (§3 L): `SB_F8=1` (per-update trace and draw counter), `SB_PAUSE_AT` / `SB_PAUSE_FRAMES` (window blur injection through the App's own `togglePause`), `SB_NOAIM=1` (aim driver removed), `SB_F8_CHEST_AT` (chest preset with a 3-step frame). The RNG stream values are unchanged.
- `gfx-audit/f8/compare-f8.mjs` — new. Earliest-divergence comparator for the F8 trace.
- `gfx-audit/f8/*.json` — new. Sandbox traces: `a-*` (matrix A–D), `n-*` (G, aim removed), `p-*` (H, J, K), `c-*` (F, chest), `regress-base-noflags` (L).
- `MISSION-F8-ROOT-CAUSE-REPORT.md` — this report.
- Not changed: `src/`, `physical-capture.mjs`, all physical and F3–F7 captures. Hash checks for the physical JSON files in the workspace were not repeated here because they were not touched.

## 8. Limits

- No physical data for step 36 is in the workspace. Physical conclusions are not made.
- The sandbox uses a virtual clock and a seeded stream. Real GPU and real frame timing are not reproduced, except as bounded by the F7 rehearsal, which did not diverge (shake identical across 420 steps in both modes).
- Pause and chest injections are test-only. They use the App's own pause path and the engine's own `chestPick` shape, but they are not identical to a real window focus event.
- Shake is generated per update; the physical "step N" shake is the value written by update N−1 (recorded before update N). This matches the sandbox trace convention.
