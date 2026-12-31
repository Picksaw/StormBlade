# MISSION F11 — Physical five-draw attribution

Branch: `arena/bf06adb4-stormblade` (base `ccfac4b`). Scope: instrumentation and sandbox validation only.
No physical capture was run. No commits, pushes, or merges. No `src/` edits. No gameplay, RNG architecture or seed,
interpolation, balance, or benchmark-threshold changes.

**Evidence labels.** *Measured (sandbox)* = virtual-clock harness, Chromium/SwiftShader, fixed-step pumps.
*Rehearsal (real clock, NOT physical)* = `physical-capture.mjs` with `SB_REHEARSAL=1` on SwiftShader. Nothing
below is a physical measurement.

---

## 1. Verdict

| Question | Answer |
|---|---|
| Does the F9 five-draw window have a mechanism in the sandbox? | **Yes.** A primary action queued by the App frame loop (`blink`) reaches `recallSword` → `bolt`. `bolt` draws `segs−1` shared RNG values, and the blade distance decides `segs`. The 5-draw window is blade distance 104–129 px. |
| Is that mechanism the physical five-draw gap? | **Not established.** The physical run has no latch, sword-state, or RNG-attribution record. The physical calls 1→2 gap was never observed in a trace. This remains a hypothesis that fits the numbers. |
| Does the five-draw gap reproduce in the sandbox? | **Yes**, exactly (5 outside-update draws, all `bolt` ← `recallSword` ← `blink`, in app frame 7, consuming a latch from update call 5). Reproduced in base and interp, across A/B repeats, and across three frame-timing patterns. |
| Are the instrumentation changes inert? | **Yes** for the sandbox (F11-on vs F11-off identical trace, per-update records, final state, frame count, and page errors). The physical-path hook is opt-in (`SB_F11=1`) and was rehearsed, not run physically. |

---

## 2. Mechanism (measured, sandbox)

Harness-forced sword distance at the latch (`SB_F11_FORCE_DIST`, a controlled test setup applied identically to both modes),
fixed60, 1280×720, latch at update call 5, virtual clock.

| Forced blade distance (px) | 60 | 90 | 103 | **104** | 117 | **129** | 130 | 160 |
|---|---|---|---|---|---|---|---|---|
| Outside-update draws, base | 3 | 4 | 4 | **5** | 5 | **5** | 6 | 7 |
| Outside-update draws, interp | 3 | 4 | 4 | **5** | 5 | **5** | 6 | 7 |

- The 5-draw window is 104–129 px in both modes. 103 px gives 4 draws; 130 px gives 6 draws. Boundary behavior is consistent with segment count (`recallSword` draws = segments−1).
- Every outside-update draw in every distance run is in `bolt`, with the `recallSword` → `blink` chain on the stack. Draw indices are 1487…1491 (the same indices in every run).
- The draw count depends only on blade distance, not on rendering mode.

### Caveat on the forced distance
The natural (un-forced) recall distances in the no-latch scenario were 7–477 px and never fell inside 104–129 px.
In that scenario, `recallSword` ran inside `update()`, so it produced **zero** outside-update draws. The 5-draw window
was reached only by forcing the distance at the latch. Whether the physical run's blade was at 104–129 px is **unknown**.

---

## 3. Latch and sword-state traces

### 3a. Latch timing (d117, base and interp identical)
| Field | Base | Interp |
|---|---|---|
| Latch id / key | 1 / `primaryQueued` | 1 / `primaryQueued` |
| Latch source | `harness` | `harness` |
| Created at | update call 5, app frame 6, logical step 6 | same |
| Consumed at | update call 5, app frame 7, logical step 6 | same |
| Action | `blink` → `recallSword` → `bolt` (executed) | same |
| Outside draws | 5 (indices 1487–1491) | 5 (indices 1487–1491) |

Under the same latch, the consumer blocked (`SB_F10_BLOCK_PRIMARY`) gives zero outside draws in both modes.
With no latch, there are zero outside draws in both modes.

### 3b. Latch consumption across frame timing (d117, both modes)
| Pattern | Latch created (app frame) | Consumed (app frame) | Update call | Outside draws |
|---|---|---|---|---|
| fixed60 | 6 | 7 | 5 | 5 |
| fixed144 | 13 | 14 | 5 | 5 |
| hitch60 | 6 | 7 | 5 | 5 |

The app-frame numbers differ across patterns, but the update call (5), the draw indices, and the draw count do not.

### 3c. A/B repeats (d117)
| Run | Outside draws | Draw indices | RNG before first draw |
|---|---|---|---|
| base-a | 5 | 1487–1491 | 4271747932 |
| base-b | 5 | 1487–1491 | 4271747932 |
| interp-a | 5 | 1487–1491 | 4271747932 |
| interp-b | 5 | 1487–1491 | 4271747932 |

### 3d. Sword and player state at the action (d117)
Recorded in `gfx-audit/f11/d117-{base,interp}.json` `events[]` (`recallSword`, `blink`, `bolt`, with `pre`/`post`
sword and player state, blade-to-player distance, blink cooldown, blink lockout, and early-return reason).
Blade distance at the recall is 117 px (forced). Blink cooldown and lockout are recorded per event.

### 3e. Physical-path rehearsal (real clock, SwiftShader, NOT physical)
`gfx-audit/f11/physical-rehearsal/`. 120 steps, `SB_REHEARSAL=1 SB_F11=1`.
- Latches: 0 (this scenario drives actions by direct calls, not App input latches).
- Recall distances: 396, 408, 394, 477, 37 (all `inUpd=true`). Bolt distances: 434…627 and one 0.
- No draw in this run reaches the 104–129 px window, so **no five-draw window was produced**.
- Outside-update draws: 752 (base), 748 (interp). **All** are harness setup draws (`spawnPack`, `__setupExtreme`, `spawnEnemy` at call 0). Zero are in-run unattributed draws.
- In-run draws are attributed to `reset` (setup) or `bolt`.

---

## 4. Instrumentation inertness

| Comparison | Trace | `f9.updates` | `finalState` | Steps | Frames | Page errors |
|---|---|---|---|---|---|---|
| d117-base, F11 on vs off | identical | identical | identical | 420 / 420 | 572 / 572 | 0 / 0 |
| d117-interp, F11 on vs off | identical | identical | identical | 420 / 420 | 572 / 572 | 0 / 0 |
| nolatch-base, F11 on vs off | identical | identical | identical | 420 / 420 | 614 / 614 | 0 / 0 |

Additional checks:
- A d117-base rerun after the final trace edit reproduces the stored `f11` record and `trace` exactly (`f11 identical: true`).
- Traced vs untraced runs use identical latch timing. Base and interp produce identical draw indices and counts.
- The trace draws no RNG: it passes through the seeded `Math.random` and tallies its calls. Draw counts match F11-off runs.
- The physical-capture edit is additive and gated by `SB_F11=1` (diff: 2 inserted blocks, no changed lines). Default physical runs execute the same code path.

---

## 5. Sweep reruns (after latch-source fix)

All `d*`, `ab-*`, `blk-*`, and `nolatch-*` JSONs were regenerated after the latch-source fix. Latch source reads `harness`
for every latch in the sweep (no `unknown`). The `off-*` controls were not regenerated, but they carry no source-tag comparison.

| File group | Outside draws | Notes |
|---|---|---|
| d60 / d90 / d103 / d104 / d117 / d129 / d130 / d160 (base and interp) | 3 / 4 / 4 / 5 / 5 / 5 / 6 / 7 | Same in both modes |
| ab-{base,interp}-{a,b} | 5 each | Draw indices 1487–1491 |
| blk-{base,interp} | 0 each | Consumer blocked |
| nolatch-{base,interp} | 0 each | No latch |

Recall/event coverage: each forced-distance run has exactly one outside-update `recallSword` event, and it is at the forced distance.

---

## 6. Instrumentation delivered for the next physical run

- `gfx-audit/f11/f11-trace.js` (passive page-side trace; no RNG draws; no scheduling or state writes). Records latches (creation and consumption with frame/update/logical indices and whether the action executed or returned early), sword and player state, event records for `blink`, `slash`, `tryPortalInteract`, `recallSword`, `throwSword`, `bolt`, `reset`, `chooseChest`, and `revive`, and attributed outside-update draws with stacks and RNG state.
- `gfx-audit/physical-capture.mjs`: opt-in `SB_F11=1` (default OFF). Installs the trace after `__instrument` and writes `out.f11` per run. Adds no change to default behavior.
- Physical-path limits (recorded as null, not 0): physical pages expose no `window.__rngGet` and no `__cap.logicalIdx`, so **logical step** is null and **RNG state** comes from the physical shim's draw counter only where available. Rehearsal confirms events and draws are recorded on this path.
- Change to `gfx-audit/f11/f11-trace.js` this session: logical-step fallback `|| 0` → `?? null`. Verified no change to F3 output (rerun identical).

---

## 7. Remaining unknowns

1. **Which physical action produced the physical five draws.** The physical run has no latch, sword-state, or RNG-attribution data in the workspace.
2. **Whether the physical blade was at 104–129 px** when the five draws occurred. Not recorded.
3. **Whether the physical calls 1→2 gap is the same as the sandbox gap.** The sandbox gap depends on a latch at call 5 and a forced distance. Neither is shown to occur in physical play.
4. **Why physical baseline and interp differ** (carried from F10). F11 does not explain this.
5. **Physical draw totals** (1129 physical vs 792 rehearsal, from F10) remain unexplained.
6. **Physical input path.** The physical scenario's blink/slash actions in the rehearsal came from direct calls, not App input latches. Whether physical play reaches `blink` via the latch path (as in the sandbox) or a different one is untested.

**Smallest physical action for the next run (for the user, only when they choose to run it):** none is required by this mission. The next physical capture should be run with `SB_F11=1` so that `out.f11` records latches, sword state, and outside-update draw attribution. The user has to decide whether to run it.

---

## 8. Files

- `MISSION-F11-REPORT.md` (this file; uncommitted)
- `gfx-audit/f11/` (uncommitted): `f11-trace.js`, `run-sweep.sh`, sweep outputs `d*`, `ab-*`, `blk-*`, `nolatch-*`, `off-*`, `t117-base.json`, `pat-{fixed144,hitch60}-{base,interp}.json`, and `physical-rehearsal/` (rehearsal only, not physical, including its report)
- `gfx-audit/f3-determinism.mjs` (opt-in `SB_F11`, `SB_F11_FORCE_DIST`; uncommitted)
- `gfx-audit/physical-capture.mjs` (opt-in `SB_F11`; uncommitted)
- Backups: `/tmp/f3-before-f11.mjs`, `/tmp/physical-before-f11.mjs`
- Preserved physical captures (`gfx-audit/physical-results-{base,interp}.json`): not modified.
