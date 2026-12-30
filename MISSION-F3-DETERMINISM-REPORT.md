# Mission F3 — Earliest gameplay divergence (determinism investigation)

**Scope:** harness + evidence only. No gameplay/balance changes, no interpolation changes, no flag changes, no commits/pushes/merges. `src/` is unchanged by F3 (its pre-existing Mission C/D working-tree changes are untouched).

**Status:** the earliest divergence is now identified and reproduced under controlled input. Root cause is **real input reaching the simulation during the scenario** (pointer/keyboard), which the physical harness did not isolate. Interpolation does **not** change gameplay in any test. The physical step-60 difference was **not reproduced** here (no physical trace exists yet); its cause is attributed by mechanism, not by physical data.

**Physical verdict:** still **INVALID** until a physical run with the isolated harness passes C7 and reports `inputBlocked` (see §8).

---

## 1. Method

- `gfx-audit/f3-determinism.mjs` (new, sandbox): drives the **real App rAF loop** with a **virtual clock** (`performance.now` and rAF replaced; only the App's frame is pumped). Frame timing is an explicit pattern, so repeats are exact.
- Same physical scenario as `physical-capture.mjs` (Outlands reset, `triT`, buffs, `spawnPack(12)`, boss at +320 px, `__runStressSetup(420)`).
- Post-update trace of **every** fixed sim step (420 steps): player pos/vel, sword state/pos, HP, kills, score, enemy count and HP sum, boss HP, orb positions, side swords, credits, hit-stop, timeScale, gameplay RNG state.
- **Render-mutation audit** (`SB_AUDIT=1`): fingerprint of all sim-visible state (player, camera, sword+trail, enemies, orbs, side swords+trails, projectiles, shards, pickups, gems, particles, rings, texts, ghosts, RNG, counters) (a) before/after every frame that did not step, and (b) right after each update vs. right before the next (catches writes made between steps, including the render's apply/restore).
- Comparison: `gfx-audit/f3/compare2.mjs`; raw outputs `gfx-audit/f3/*.json`; pair table `gfx-audit/f3/comparisons.txt`.

Caveat: the virtual clock removes real timing noise. It is a deterministic reproduction tool, not physical evidence.

## 2. Phase 1 — Reproducibility (deliverables 1 & 2)

Gameplay = all fields in §2a except `hitStop`. "hitStop" = App-level wall-clock countdown.

| Pair | Gameplay first diff | hitStop first diff | Checkpoints (60…420) | Chest options/picks |
|---|---|---|---|---|
| base fixed60 r1 vs r2 | NONE | NONE | identical | identical |
| base fixed60 r1 vs r3 | NONE | NONE | identical | identical |
| base jitter145 r1 vs r2 | NONE | NONE | identical | identical |
| interp fixed60 r1 vs r2 | NONE | NONE | identical | identical |
| interp jitter145 r1 vs r2 | NONE | NONE | identical | identical |
| base pre-scenario 31 vs 30 frames | NONE | NONE | identical | identical |
| base pre-scenario 150 jittered vs 30 | NONE | NONE | identical | identical |

**Conclusion:** the baseline is deterministic under identical timing, and so is interpolation. Ordinary run-to-run nondeterminism does not exist in this harness. Pre-scenario wall-clock state does not leak into the scenario.

### 2a. Interpolation vs baseline (same timing / same input)

| Pair | Gameplay first diff | Checkpoints | Chests |
|---|---|---|---|
| fixed60 base vs interp | NONE | identical | identical |
| jitter145 base vs interp | NONE | identical | identical |
| hitch60 (45 ms hitches) base vs interp | NONE | identical | identical |
| wide4to34 (0–2 steps/frame) base vs interp | NONE | identical | identical |
| fixed144 base vs interp | NONE | identical | identical |
| isolated fixed60 base vs interp | NONE | identical | identical |
| isolated fixed60 + pointer input, base vs interp | NONE | identical | identical |
| magnet diagnostic (orbs move), base vs interp | **orbXY 1e-11 at step 253** (see §5) | identical | identical |

**Interpolation does not change gameplay in any tested condition.**

### 2b. Frame-timing sensitivity (base, same input)

| Pair | Gameplay first diff | hitStop first diff |
|---|---|---|
| fixed60 vs fixed144 | NONE | step 4 |
| fixed60 vs jitter145 | NONE | step 4 |
| fixed60 vs hitch60 | NONE | step 41 |
| fixed60 vs wide4to34 | NONE | step 4 |

Timing changes only the App-level hit-stop countdown (`game.hitStop -= dt`, App loop) and does not alter the simulation trajectory.

## 3. Phase 2 — Earliest divergence (deliverable 3)

The first divergence in the whole harness was found by a **pointer-input experiment**, not by timing or interpolation.

Setup: no-mouse baseline vs. baseline with one synthetic `pointermove` on the game canvas every 23 frames (`nomouse-base` vs `mouse-base`, pre-isolation, identical otherwise).

- Steps 0–17: all gameplay fields identical.
- **Step 18 (earliest differing sim state):** `px` 2442.078 → 2444.218, `py`, `pvx`, `pvy`, `swX` 2492.887 → 2373.126, `swY`, `swVX`, `swVY` differ. First differing field: **`px`**. The sword differs in the same step.
- Checkpoint cp0 (step 60) then differs in kills, score, portalKills, px, py, bossHp, enemyHpSum, enemies, sideSwords, sword, shards, particles, credits. Chest sequence changes (see §4).

The same divergence appears in both modes (`nomouse-interp` vs `mouse-interp`, step 18 `px`), so interpolation is not the source.

## 4. Phase 4 — Chest option divergence (deliverable 6)

- In every run where the gameplay trajectory matches, chest option arrays and picks match exactly (all pairs in §2).
- In the input-divergent runs the chest sequence changes because the gameplay trajectory changed first. Chest offers are generated from the **gameplay** RNG at update time (`pickChestOptions`, `engine.ts` L6264: `Math.random`-based shuffle), and the sword pool depends on `runT` (`engine.ts` L6310, advanced only inside the fixed-step update). Neither can change without an earlier change in update-driven state.
- The cosmetic/audio/render streams do not touch the gameplay RNG: render uses `cosmeticRandom`, audio uses its own stream (`audio-core.ts` L123–187). Verified: no `Math.random` in `interp.ts` or `render.ts`.

Conclusion: the option divergence is a **consequence** of the earlier input-driven divergence, not an independent nondeterminism source.

## 5. Phase 3 — Timing and render-mutation audit (deliverables 4 & 5)

### 5a. Timing channels (App loop, `src/App.tsx` L1109–1218)

| Channel | Sim effect | Evidence |
|---|---|---|
| Fixed step `STEP = 1/60`, `acc += dt*timeScale`, `while (acc>=STEP && iter<5)` | Steps are per `update()` call; the harness counts steps, so grouping is invisible | Wide/hitch/fixed patterns: identical gameplay |
| Hit-stop `game.hitStop -= dt` (wall-clock) | Affects only when steps resume; no trajectory change | §2b: hitStop differs, gameplay does not |
| `input.sample()` each frame, `consumePrimary/Secondary` when `hitStop<=0` | **Real input is read here** | §3: pointer events change trajectory |
| Adaptive DPR (`applyResize`) | Renderer only; `game.resize` takes CSS size, not DPR | `App.tsx` L1065–1073; `engine.ts` L767 |
| Chest modal `timeScale=0` + drained steps | Neutralized by harness (F2) | F2 + F3 rehearsal (interp drained 4 / base 1, checkpoints identical) |

### 5b. Input channel (root cause of §3)

- `input.ts` L111: `window.addEventListener('pointermove', onPointerMove)`. `onPointerMove` (L249–257) sets `mouseX/mouseY`, `usingMouse=true`, `hasAim=true` from **any** real mouse movement.
- `engine.ts` `updatePlayer` L2273–2285: reads `input.usingMouse && input.hasAim` and `input.mouseX/mouseY` **on every step**, writing `aimX/aimY`. The harness overwrites mouse aim only every 9 steps (`__aimNearest` at `idx % 9`), so between those steps any real pointer event changes the sword and its trajectory.
- Keys: `input.ts` `onKeyDown/onKeyUp` on window and `consumePrimary()` feed `blink()/slash()` via the App loop. A keypress therefore also changes gameplay.

### 5c. Render-time mutation audit

| Mode | Fingerprint audit, between steps | Result |
|---|---|---|
| base (all runs) | 0 writes to sim state by render (only the 2 chest-closure writes, which are driver actions between steps) | **No render mutation** |
| interp, standard scenario | particle x/y drift of 1 ulp (≈1e-13) in some frames; text y drift (cosmetic) | Non-exact restore, cosmetic-only |
| interp, magnet diagnostic (orbs move) | **orb x/y drift ≈1e-11 from step 253**; 24 between-step orb mismatches | Real non-restored sim state |

Mechanisms (code):
- **Orb restore bug (real, latent):** `interp.ts` L456 `applyArray(g.orbs, …)` moves orbs during render, but `restoreInterp` L529 calls `restoreArray(s.currOrbRefs, s.currOrbRefs)`. Passing the refs array as both arguments makes the restore a no-op, so orb positions stay displaced. Orbs are static unless the magnet aura is active, which is why the standard scenario never shows it. The drift is small (alpha≈1), so no outcome changed in the magnet run, but the state is not restored.
- **Particle/text ulp drift (cosmetic):** `interp.ts` apply subtracts `p.vx*backSec` (L478) and restore adds it back. Floating-point `(x−a)+a ≠ x`. Particle count (which gates `canSpawn()`) is unchanged, so gameplay is unaffected.
- **Note for the record:** `engine.ts` `spark()` draws from the *gameplay* `Math.random` and is gated by `particles.length` (`canSpawn`). Particle **count** therefore influences gameplay RNG. Interpolation does not change particle count, and render never spawns, but this coupling is a reason to keep the particle count exact.

Render does not call engine mutators (`render.ts` uses only getters such as `wordLimit()`, `portalKillsNeed()`, which are pure).

## 6. Root cause summary (deliverable 4)

- **The earliest simulation divergence is from input reaching the simulation during the scenario**, specifically `pointermove` (aim) and keyboard. `updatePlayer` reads live mouse aim on every step (`engine.ts` L2273–2285), and window listeners in `input.ts` (L111, L246–257, keys L108–109) deliver physical events to it.
- **The physical harness did not isolate input** (`physical-capture.mjs` before F3). Any real mouse or keyboard activity during a run changes the trajectory. This is consistent with the physical step-60 difference, but the physical runs did not record whether input occurred, so this is attribution by mechanism, not proof for that run.
- **Interpolation is not the cause.** Under identical input and timing, base and interp match at every step, including with pointer input (§2a).

### Fix applied (harness only)

`gfx-audit/physical-capture.mjs` `__inputIsolate()` (called from `__runStressSetup`):
- Blocks `pointermove/pointerdown/pointerup/pointercancel/mousemove/mousedown/mouseup/click/keydown/keyup/touch*/wheel` at **window capture** (`stopImmediatePropagation`), so the game's window/element listeners never see them. Real events are captured before the game's listeners in this Chrome build (verified: real events target elements; a `window`-targeted event fires in registration order, which is why the first synthetic test appeared unblocked).
- Resets input state (`keys`, `usingMouse`, `hasAim`, `isTouch`, `mouseX/Y`, `moveX/Y`) so every run starts from the same input.
- Counts blocked events by type into `window.__inputBlockedCount` → `out.inputBlocked` in the JSON. **Any non-empty count in a physical run means real input reached the page during that run.**

Verified: with pointer events injected on the canvas, the isolated baseline and interp runs are identical to the no-input runs (`iso-*-nomouse` vs `iso2-*-mouse23`; `iso2-base-mouse23` vs `iso2-interp-mouse23`: no gameplay difference, checkpoints identical).

Not separately verified: the keyboard block (designed the same way, not exercised in a test). No gamepad path exists in `input.ts` (grep).

## 7. Phase 5 — Performance (deliverable 8, separated)

Not evaluated in F3. Performance comparison requires established equivalence on physical hardware, which does not yet exist. No performance claim is made. Sandbox timings (SwiftShader, virtual clock) are not used.

Note for the existing F2 physical reports: `finalState` in the JSON is captured after the stress loop ends. The same frame can run further steps (`acc` remainder) that are not recorded, so `finalState` depends on frame timing. **Compare checkpoints (`stress.checkpoints`, captured inside the update hook at the exact step), not `finalState`.** Step-420 kill counts quoted from `finalState` should be re-checked against the checkpoint.

## 8. Regression results and next step (deliverables 7 & 8)

Regression:
- `gfx-audit/f2-chest-test.mjs` (forced chest, both modes, shipped watcher code incl. isolation): **F2-CHEST-TEST-PASS**.
- Full physical harness, sandbox rehearsal (`SB_REHEARSAL=1 SB_TAG=f3-rehearsal-`): exit 2 (expected for sandbox). Both modes: 421 steps, 0 failures, 0 deaths, 0 blocked input events. C7 PASS (all 7 checkpoints identical), C8 PASS. C1/C2 FAIL (SwiftShader, ~20 Hz) as before.
- Original captures and reports from before F2 are unchanged (`/tmp/f2-originals.sha256`; only `physical-capture.mjs` differs, by design).
- `src/` unchanged by F3.

Recommendation:
1. **Physical rerun with the isolated harness** (no manual input needed): `$env:SB_TAG="mission-f3-"; npm run validate:physical`. Check `out.inputBlocked` in both JSONs. A non-empty count means input reached the run. C7 must pass before any performance reading.
2. **Do not compare the old F2 physical runs** for equivalence. They were not input-isolated, and the step-60 difference is consistent with the input channel.
3. **Fix interp's restore bugs as a separate, explicitly approved interpolation change** (not applied in F3): `restoreArray(s.currOrbRefs, s.currOrbs)` (interp.ts L529), and exact stash-based restore for particles/texts. These are cosmetic or latent for the standard scenario, but they are real render→sim writes.
4. Keep interpolation OFF by default. Nothing here shows interpolation changing gameplay; the remaining issues are the restore bugs above.
5. Limitations: virtual-clock sandbox runs, not physical. Real GPU timing was not tested for gameplay effects (none are expected, since the sim is per-step and timing-invariant in every test).

## 9. Files

- `gfx-audit/f3-determinism.mjs` — deterministic harness (virtual clock, trace, audit, isolation-aware).
- `gfx-audit/f3/compare2.mjs`, `gfx-audit/f3/comparisons.txt`, `gfx-audit/f3/*.json` — traces and pair comparisons.
- `gfx-audit/physical-capture.mjs` — `__inputIsolate()` + `out.inputBlocked` (uncommitted).
- `gfx-audit/f3-rehearsal-*` / `f3-rehearsal-PHYSICAL-CAPTURE-REPORT.md` — sandbox rehearsal outputs (not physical).
- `MISSION-F3-DETERMINISM-REPORT.md` — this report.
