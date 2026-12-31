# MISSION F12 — Physical attribution of the five RNG draws

Branch: `arena/bf06adb4-stormblade` (HEAD `ccfac4b`). No commits, pushes, or merges. No gameplay, RNG, interpolation,
or threshold changes. No `src/` edits. Preserved captures (`gfx-audit/physical-results-{base,interp}.json`,
`f2/f3/f7/f9-*` files) hash-verified unchanged.

**Evidence labels.** *Physical* = a real GPU on real hardware. *Sandbox rehearsal* = `physical-capture.mjs` with
`SB_REHEARSAL=1` on SwiftShader (software renderer, real clock). The physical-capture verdict for every run here is
`SANDBOX REHEARSAL (never certifies)`.

---

## 0. Bottom line

**No physical capture was performed.** This sandbox has no GPU and no physical display. Every physical-results file in
the workspace has `virtualRenderer: true` (SwiftShader). None of them contains the F9 five-draw data. The F9 physical
JSON was never placed in this workspace (also noted in F10). So the five-draw gap could not be re-examined, and none of
analysis items 1–6 can be answered from physical data.

**Smallest user action:** run the physical workflow on your machine with the same command and browser setup used for the
F9 physical capture, with `SB_F11=1` added. For example:

```
SB_F11=1 node gfx-audit/physical-capture.mjs
```

(add `SB_TAG=f12-` to keep the output separate from older captures). Then send `gfx-audit/f12-physical-results-base.json`
and `gfx-audit/f12-physical-results-interp.json`. These are the only inputs needed for items 1–6. Nothing else is needed.

---

## 1. Pre-capture audit (what is confirmed, from code and sandbox runs)

| Requirement | Status | Evidence |
|---|---|---|
| F11 hook installed in baseline **and** interp | **Confirmed** (sandbox rehearsal). Installed in `runOnce()` after `__instrument`, before the scenario, in both modes. Off runs have no `f11` key, so gating works. | `gfx-audit/f12/rehearsal/f12-rehearsal-on-{a,b}-physical-results-{base,interp}.json` (`f11` present in all four); `...off-...` (absent in both) |
| Every outside-update draw has a caller/action attribution | **Confirmed for every draw recorded.** Each draw has `ctx` (`reset`, `bolt`, or `null`) and a full stack. `ctx: null` draws are attributed by stack only. | All draws in the four `on` runs carry a stack. |
| Recall events include blade position, player position, distance, sword state | **Confirmed in schema.** Each event has `pre` and `post` with `sw`, `swX`, `swY`, `px`, `py`, `dist`, `blinkCd`, `blinkFreeT`, `blinkLockout`. Event types in the rehearsal: `recallSword` 20 (base) / 20 (interp), `bolt` 63 / 63, `blink` 49, `throwSword` 21, `slash` 7, `reset` 2, `chooseChest` 2. | `f11.events` in the on-runs |
| Missing values are null/unavailable | **Confirmed for `logical`** (`null` on the physical path because `__cap.logicalIdx` is absent). RNG state comes from the physical shim's counter, so `rngBefore`/`rngAfter` are present. | `f11.draws[].logical` null; `rngBefore` present |
| Trace inert | **Confirmed in virtual-clock F11 work** (`MISSION-F11-REPORT.md` §4). **Not demonstrable on the physical path** in real clock: final states differ between F11-on repeats (on-a ≠ on-b), so equality between F11-on and F11-off cannot be shown here. See §4. | §4 |
| Identical seed, viewport, scenario, and timing in both modes | **Confirmed by code**, not by a physical run. `SEED` is one constant; `ctxOpts` (L643) is computed by the same expression for both `runOnce('base', '')` and `runOnce('interp', '?interp=1')` (native window if `physicalCandidate`, otherwise fixed 1280×720); the scenario and `STEPS` are shared. Real-clock timing is **not** identical between runs. | `physical-capture.mjs` L643 and `runOnce` calls at L930–931 |

Two limits found during the audit:
- **Latch records are empty in this scenario.** The physical scenario triggers actions through direct calls (`reset`, `blink`, `throwSword`, `slash`, `chooseChest`), not through App input latches. `latches: 0` therefore means "no latch in this scenario", not "no input".
- **Lifecycle events were empty.** `f9.events` was 0 in every rehearsal run, so no focus, blur, or visibility events occurred. The F9 hook records these (`f9ev`), so a physical run would show them if they occur. Pause is recorded only through state changes in the per-event `pre` snapshot.

---

## 2. Sandbox rehearsal results (NOT physical)

Three invocations (`on-a`, `on-b`, `off`), each running baseline and interp. Output: `gfx-audit/f12/rehearsal/`.

Draws by update-call index (`f11.draws[].call`). Draws with `call = n` happen after update call `n` and before call `n+1`.

| Run | Mode | calls 0 | call 1 | call 2 | call 3 | Where the 385-draw block is |
|---|---|---|---|---|---|---|
| on-a | base | 0 | **385** | 0 | 0 | after call 1 (reset) |
| on-a | interp | **385** | 0 | 0 | 0 | before call 1 (reset) |
| on-b | base | 0 | 0 | **385** | 0 | after call 2 (reset) |
| on-b | interp | 0 | 0 | 0 | **385** | after call 3 (reset) |

**What the 385-draw block is (measured):** the first `reset` event of the run (`ctx: reset`), made by the harness at
scenario setup (`eval` in the harness evaluate, `g.reset` wrapper). It calls
`ey.layoutChests` → `ey.dropChest` → `B` (chest/enemy spawn) and `ey.spawnEnemy` → `ey.motes`. The stack is:

```
ey.layoutChests (:23:303228)
ey.reset (:23:211643)
g.reset (eval at evaluate, :72:25)
eval (eval at evaluate, :5:36)          <- harness setup
UtilityScript.evaluate
```

**What the 385-draw block is not:** not recall, not a blink or bolt. The `recallSword` events in these runs are
all at `inUpd: true` (inside `update()`) and their draws are attributed to `bolt` separately.

**Per-run draw totals between calls 1 and 2.** The 385-draw block lands in a different call slot in each run. In the
on-b runs it lands between calls 2 and 3 (base) and between calls 3 and 4 (interp). So the slot is set by real-clock timing,
not by mode.

---

## 3. Answers to analysis items 1–6

| # | Question | Answer | Basis |
|---|---|---|---|
| 1 | Does baseline consume five extra draws again? | **Not determined.** No physical run. In the sandbox rehearsal the block is 385 draws, not five, and it is a `reset`, not a recall. | §2 |
| 2 | The exact five callers? | **Not determined** for the physical run. The sandbox rehearsal has no five-draw group. | §2 |
| 3 | Recall, other engine action, or harness/application code? | **Not determined** for physical. In the rehearsal, the large between-call draw block is **harness setup code** (`__setupExtreme`/eval → `reset`). The claim "recall" is rejected for that block. | §2 stacks |
| 4 | Why does the event occur in baseline but not interp? | **Not determined.** The rehearsal shows the setup `reset` landing in different call slots in both modes across runs (call 0 in on-a interp, call 1 in on-a base, call 2 in on-b base, call 3 in on-b interp). So the slot difference is **not mode-specific** in this rehearsal. | §2 table |
| 5 | Is the difference gameplay-relevant? | **Not determined.** The setup `reset` changes player and chest state before the scenario, so a slot change could affect the run. It is not shown to change physical gameplay. | — |
| 6 | Does the divergence repeat across physical runs? | **Not determined.** Only the sandbox rehearsal (three invocations) exists. It shows that the setup `reset`'s update slot varies across runs. | §2 |

---

## 4. Inertness on the physical path (sandbox only)

- F11-on runs (on-a, on-b) and F11-off run (off) do not match on `finalState`. on-a ≠ on-b (both F11-on) shows real-clock variance on its own.
- Therefore the physical-path rehearsal **cannot** prove inertness. The earlier virtual-clock F11 result (`MISSION-F11-REPORT.md` §4: trace, `f9.updates`, `finalState`, frames, and page errors identical with F11 on/off) is the only inertness evidence. That result is for the sandbox harness, not the physical workflow.

---

## 5. Confirmed findings vs hypotheses

**Confirmed (sandbox rehearsal, not physical):**
1. The F11 physical hook installs in both baseline and interp and is absent when `SB_F11` is off.
2. Every outside-update draw recorded has a stack; draws from the setup `reset` are attributed to harness code.
3. Recall and bolt events carry blade and player positions, distance, and sword state.
4. In the rehearsal, the setup `reset` block lands in a different update-call slot across runs and in both modes. This is real-clock timing variance in the harness setup path.
5. Real-clock runs are not deterministic: final states differ across repeat runs even without the trace.

**Remaining hypotheses (not testable without a physical run):**
- H1: the physical five extra draws in the F9 baseline are the setup `reset` (or a similar harness-setup draw) landing in a different update slot. *Not supported* by the rehearsal's draw count (385, not 5).
- H2: the physical five draws are a recall (F10 candidate). *Not supported* by any physical data; recall in the rehearsal is inside `update()`.
- H3: the physical five draws come from a timing-dependent App action (for example a chest or overlay handler). *Untested.*

---

## 6. What the physical run must show to close this

With `SB_F11=1`, the physical JSON `f11` section must contain, for update calls 1 and 2 in both modes:
- every draw in that window with `ctx`, `stack`, and `rngBefore`/`rngAfter`;
- the `reset`, `blink`, `bolt`, `recallSword`, and `chooseChest` events with `pre`/`post` sword and player state;
- any `latches` (expected to be 0 for the harness scenario; an App-driven input would appear here);
- `f9.events` for focus, blur, visibility, and pause.

Draw counts between calls 1 and 2 that match the F9 five-draw baseline will identify the callers.

---

## 7. Files

- `MISSION-F12-PHYSICAL-ROOT-CAUSE.md` (this report; uncommitted)
- `gfx-audit/f12/rehearsal/` (uncommitted): `f12-rehearsal-{on-a,on-b,off}-physical-results-{base,interp}.json` and `...PHYSICAL-CAPTURE-REPORT.md`. **Sandbox rehearsal only; not physical.**
- `gfx-audit/physical-capture.mjs`: unchanged in F12 (the F11 hook from F11 is used as-is).
- `gfx-audit/f11/f11-trace.js`: unchanged in F12.
- Preserved physical captures: not modified (hash-verified).
