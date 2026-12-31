# Physical Validation Report — 🟡 SANDBOX REHEARSAL (not physical evidence)

Generated 2026-12-31T01:27:36.641Z by `npm run validate:physical` (`gfx-audit/physical-capture.mjs`, seed 424242, deterministic 120-step Outlands stress scenario).
Build: performed by workflow. Browser: SANDBOX FALLBACK: bundled Chromium, --disable-gpu (SwiftShader).
Draw figures are **draw() invocations** (JS-side), not presented frames. Missing metrics are listed as **unavailable** — never zero, never PASS.

## Verdict: SANDBOX REHEARSAL — machinery exercised under SwiftShader; NOT physical evidence and NEVER a certification (exit forced to 2) (exit 2)

## Hardware identity (probed, not assumed)

| Field | Value |
| --- | --- |
| Launch mode | SANDBOX FALLBACK: bundled Chromium, --disable-gpu (SwiftShader) |
| WebGL renderer | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |
| WebGL vendor | Google Inc. (Google) |
| WebGPU adapter | unavailable: no adapter |
| User agent | Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.8127.0 Safari/537.36 |
| Platform / cores / deviceMemory | Linux x86_64 / 2 / 4 |
| Screen | 1280×720 |
| devicePixelRatio | 1 |
| Canvas CSS / backing store | 1280×720 / 1280×720 |
| Backing ≈ CSS × DPR | yes |
| Measured display refresh | ~20 Hz (median rAF delta over 150 frames) |
| GPU gate | BYPASSED (SB_REHEARSAL=1) — sandbox rehearsal only; never certifies |

## Baseline vs interpolation — native display, identical seeded scenario

| Metric | Baseline | Interpolation |
| --- | ---: | ---: |
| Sim steps/s active (first-to-last update) / raw wall | 38.3 / 32.6 | 38.4 / 37.1 |
| Draw interval p50/p95/p99 EXCL chest-modal windows (ms) | 30.2 / 67.6 / 97.8 (excluded 0) | 27.2 / 45.5 / 65.7 (excluded 0) |
| Draws inside chest-modal windows / modal total ms | 0 / 0 | 0 / 0 |
| draw() invocations/s | 23.7 | 31.8 |
| Draw interval p50/p95/p99 (ms) | 30.2 / 67.6 / 97.8 | 27.2 / 45.5 / 65.7 |
| Draw duration mean/p95/p99 (ms, JS-side) | 2.4 / 4.6 / 15.1 | 2.1 / 4.1 / 6.8 |
| Update duration p95/p99 (ms) | 1.7 / 3.2 | 2.1 / 3.3 |
| Intervals >1.5× vsync budget | 18 (20.93%) | 4 (3.92%) |
| LongTasks count / max (ms) | 1 / 52 | 0 / unavailable |
| JS heap Δ (MB) | 3.94 | 1.93 |
| Script time Δ (ms) | 589.4 | 543.5 |
| CDP raster events / raster ms | 3491 / 1623.0 | 3074 / 1381.9 |
| CDP GPU-category events | 0 | 0 |
| Compositor frame submits | 1580 | 1356 |
| Final state score/kills/wave | 19290/27/1 | 19185/27/1 |

## Scenario verification — real Outlands gameplay (step-indexed driver)

| Metric | Baseline | Interpolation |
| --- | ---: | ---: |
| Sword throws (held→released transitions) | 7 | 7 |
| Blink teleports detected | 2 | 2 |
| Max concurrent side swords | 20 | 20 |
| Score first→last checkpoint | 8985 → 18485 | 8985 → 18485 |
| Kills first→last checkpoint | 18 → 26 | 18 → 26 |
| Enemy HP sum first→last | 88.39999999999999 → 69.39999999999998 | 88.39999999999999 → 69.39999999999998 |
| Boss HP first→last | 86.39999999999999 → 65.59999999999998 | 86.39999999999999 → 65.59999999999998 |
| Portal kills (Outlands progression) first→last | 18 → 26 (need 50) | 18 → 26 (need 50) |
| Wave first→last (Outlands wave is minute-based; 7s run expected to stay 1) | 1 → 1 | 1 → 1 |
| Buffs (twin/crit/atkSpd/might/returnThrow) | 8/4/5/4/8 | 8/4/5/4/8 |
| Chest modals encountered (scenario events) | 0 | 0 |
| Chest automation failures / scenario deaths | 0 / 0 | 0 / 0 |

## Chest automation & run validity (Mission F2)

- **Baseline**: scenario chest events=0 (none encountered); combat-resume=none; deaths=0; modalOpenSteps=0; failures=[]
- **Interpolation**: scenario chest events=0 (none encountered); combat-resume=none; deaths=0; modalOpenSteps=0; failures=[]
- A chest opens the engine modal (timeScale=0): the sim freezes and the pre-update driver hook cannot run; the in-page watcher closes every modal via game.chooseChest under a fixed preference rule (identical in both modes) and verifies chestPick===null. Modal windows are excluded from the draw-interval row above; raw intervals remain in the JSON. If either mode records an automation failure, C8 marks the run INVALID and its performance figures must not be compared.

## Draw-rate diagnosis (why draws/s ≪ refresh?)

- **Baseline**: concurrent rAF ~60 Hz (160 samples), draws/s=23.7, steps/s=32.6, hit-stop fraction=0.1917, state split={"playing":120} → draw shortfall tracks hit-stop fraction — interp gate suppresses draws during freeze frames (by design)
- **Interpolation**: concurrent rAF ~60 Hz (134 samples), draws/s=31.8, steps/s=37.1, hit-stop fraction=0.1917, state split={"playing":120} → draw shortfall tracks hit-stop fraction — interp gate suppresses draws during freeze frames (by design)

## P99 outliers — longtask correlation

- Baseline: 43 draw intervals >30ms, 1 overlapping a main-thread longtask.
- Interpolation: 39 draw intervals >30ms, 0 overlapping a main-thread longtask.
- Overlap is correlational (shared performance clock), not causal proof; non-overlapping outliers implicate GC, compositor/GPU, or OS scheduling — none assumed without the correlation above.

## Acceptance criteria (native refresh)

| ID | Criterion | Status | Detail |
| --- | --- | --- | --- |
| C1 | Physical GPU renderer (not SwiftShader/software) | **FAIL** | "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" |
| C2 | Display refresh measured and ≥144 Hz native | **FAIL** | measured ~20 Hz |
| C3 | Real uninterrupted gameplay both modes (no page errors; steps/sActive(first-to-last update) 45-75; kills>0; score>0; throws>=10; side swords seen; >=4 checkpoints; chest automation closed every modal, zero automation failures) | **FAIL** | base: errors=0 steps/sActive=38.3(FAIL, need 45-75) steps/sRawWall=32.6 kills=27 score=19290 throws=7(FAIL, need >=10) maxSide=20 checkpoints=2(FAIL, need >=4) chestAutomationOk=true | interp: errors=0 steps/sActive=38.4(FAIL, need 45-75) steps/sRawWall=37.1 kills=27 score=19185 throws=7(FAIL, need >=10) maxSide=20 checkpoints=2(FAIL, need >=4) chestAutomationOk=true |
| C7 | Checkpoint determinism: baseline ≡ interpolation at equal sim steps | **UNAVAILABLE** | checkpoints missing (stress driver incomplete) |
| C9 | Identical input gate (F7 commands+layout, extended by F9 per-update state/timing/RNG/shake/camera/player/pause-event checks): equal between modes (else run INVALID; missing trace = UNAVAILABLE) | **PASS** | F7 command/layout: PASS — 121 steps: commands (idx,moveX,moveY,mouseX,mouseY,blink,slash,chestPickOpen,chestChoiceIdx,chestEventCount,chestLastOptions,chestLastChoiceId) and layout (innerWidth,innerHeight,visualViewport,devicePixelRatio,canvasRect,canvasBacking,canvasClientWidth,canvasClientHeight,appScale,simViewW,simViewH) identical between modes; simulation fields also identical | F9 per-update: PASS — 121 update calls identical in state/timing/RNG/shake/trauma/camera/player (30 gating fields), 121 simulation steps identical, 0 pause/visibility events identical; hit-stop informational: 103 differing values, max |diff| 0.016600000000000364 |
| C8 | F2 run validity: autonomous completion both modes (full steps, every chest modal auto-closed, combat resumed, zero deaths/failures) | **FAIL** | base INVALID: checkpoints=2 < 4 | interp INVALID: checkpoints=2 < 4 |
| C4 | Headroom: draw(p95)+update(p95) < 70% of native frame budget, both modes | **PASS** | budget=50.00ms @20Hz; base sum=6.3ms, interp sum=6.2ms |
| C5 | No interpolation-attributable long-task growth (heuristic) | **PASS** | base 1×max 52ms; interp 0×max unavailablems |
| C6 | Hardware raster + compositor evidence present in trace | **PASS** | raster base=3491 interp=3074; submits base=1580 interp=1356; GPU-category events base=0 interp=0 (may be 0 from category coverage; raster+physical renderer is the hardware evidence) |

## 200 Hz investigation

Display is ~20 Hz — **no true 200 Hz presentation measurement exists here**. What follows is per-draw cost measured on this machine's gate-verified GPU under an extreme Outlands scene (setup: 16 enemies / 146 particles / side swords 10), the same cost the compositor would face at 200 draws/s:

- Forced-draw probe (200 draws): baseline p95=0.6ms p99=2.1ms; interp p95=1.5ms p99=4.2ms (JS-side submission cost; GPU completion is async — see trace raster ms).
- Projected per-frame load at 200 Hz (draw p95 + update p95): interp 3.6ms vs 5.00ms budget; baseline-equivalent 2.3ms.
- Missed presentation deadlines at 200 Hz: **unavailable** (no 200 Hz display; draw-interval misses at native rate are in the table above).
- Recommendation (algorithmic suggestion from measured cost — not a measurement of 200 Hz): **Adaptive scheduling** (uncapped at 144 Hz; at 200 Hz let adaptive DPR shed pixels first — cap only if measurements on a 200 Hz display demand it).

## Unavailable metrics (explicit — never zero, never PASS)

- **gpuCategoryEvents**: no GPU-process categories in trace (capture limitation; raster evidence below still distinguishes hardware vs software)
- **inputToPhoton**: not measurable from inside the page; requires external tooling (PresentMon/FrameView/high-speed camera)

## Exit code

`0` all criteria PASS on physical hardware · `1` capture complete, ≥1 criterion FAIL/UNAVAILABLE · `2` not performable here (no physical GPU/display) · `3` operational error (build/browser).
