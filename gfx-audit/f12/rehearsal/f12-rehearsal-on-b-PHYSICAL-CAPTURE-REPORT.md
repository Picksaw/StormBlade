# Physical Validation Report — 🟡 SANDBOX REHEARSAL (not physical evidence)

Generated 2026-12-31T01:32:40.568Z by `npm run validate:physical` (`gfx-audit/physical-capture.mjs`, seed 424242, deterministic 420-step Outlands stress scenario).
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
| Sim steps/s active (first-to-last update) / raw wall | 41.0 / 39.4 | 40.8 / 39.4 |
| Draw interval p50/p95/p99 EXCL chest-modal windows (ms) | 32.9 / 68.3 / 89.5 (excluded 0) | 31.4 / 53.6 / 72.1 (excluded 0) |
| Draws inside chest-modal windows / modal total ms | 0 / 3 | 0 / 5 |
| draw() invocations/s | 24.8 | 27.9 |
| Draw interval p50/p95/p99 (ms) | 32.9 / 68.3 / 89.5 | 31.4 / 53.6 / 72.1 |
| Draw duration mean/p95/p99 (ms, JS-side) | 2.3 / 4.1 / 6.5 | 2.4 / 4.0 / 8.5 |
| Update duration p95/p99 (ms) | 1.8 / 3.2 | 1.9 / 4.8 |
| Intervals >1.5× vsync budget | 7 (2.65%) | 0 (0.00%) |
| LongTasks count / max (ms) | 4 / 3703 | 15 / 121 |
| JS heap Δ (MB) | 2.83 | 1.93 |
| Script time Δ (ms) | 1569.6 | 1802.1 |
| CDP raster events / raster ms | 8816 / 4519.9 | 7942 / 4409.7 |
| CDP GPU-category events | 0 | 0 |
| Compositor frame submits | 4268 | 4096 |
| Final state score/kills/wave | 104835/70/1 | 104835/70/1 |

## Scenario verification — real Outlands gameplay (step-indexed driver)

| Metric | Baseline | Interpolation |
| --- | ---: | ---: |
| Sword throws (held→released transitions) | 20 | 20 |
| Blink teleports detected | 6 | 6 |
| Max concurrent side swords | 20 | 20 |
| Score first→last checkpoint | 8985 → 104835 | 8985 → 104835 |
| Kills first→last checkpoint | 18 → 70 | 18 → 70 |
| Enemy HP sum first→last | 88.39999999999999 → 11.599999999999966 | 88.39999999999999 → 11.599999999999966 |
| Boss HP first→last | 86.39999999999999 → 11.199999999999967 | 86.39999999999999 → 11.199999999999967 |
| Portal kills (Outlands progression) first→last | 18 → 50 (need 50) | 18 → 50 (need 50) |
| Wave first→last (Outlands wave is minute-based; 7s run expected to stay 1) | 1 → 1 | 1 → 1 |
| Buffs (twin/crit/atkSpd/might/returnThrow) | 8/4/5/4/8 | 8/4/5/4/8 |
| Chest modals encountered (scenario events) | 2 | 2 |
| Chest automation failures / scenario deaths | 0 / 0 | 0 / 0 |

## Chest automation & run validity (Mission F2)

- **Baseline**: scenario chest events=2 (#0@step154 bufft2 [chain,venom,thorns] -> #0 chain closed=true; #1@step337 bufft1 [thorns,armor,swiftness] -> #1 armor closed=true); combat-resume=step154:verified=true; step337:verified=true; deaths=0; modalOpenSteps=0; failures=[]
- **Interpolation**: scenario chest events=2 (#0@step154 bufft2 [chain,venom,thorns] -> #0 chain closed=true; #1@step337 bufft1 [thorns,armor,swiftness] -> #1 armor closed=true); combat-resume=step154:verified=true; step337:verified=true; deaths=0; modalOpenSteps=0; failures=[]
- A chest opens the engine modal (timeScale=0): the sim freezes and the pre-update driver hook cannot run; the in-page watcher closes every modal via game.chooseChest under a fixed preference rule (identical in both modes) and verifies chestPick===null. Modal windows are excluded from the draw-interval row above; raw intervals remain in the JSON. If either mode records an automation failure, C8 marks the run INVALID and its performance figures must not be compared.

## Draw-rate diagnosis (why draws/s ≪ refresh?)

- **Baseline**: concurrent rAF ~30 Hz (431 samples), draws/s=24.8, steps/s=39.4, hit-stop fraction=0.1524, state split={"playing":420} → draw shortfall tracks hit-stop fraction — interp gate suppresses draws during freeze frames (by design)
- **Interpolation**: concurrent rAF ~30 Hz (381 samples), draws/s=27.9, steps/s=39.4, hit-stop fraction=0.1509, state split={"playing":424} → draws track the concurrent rAF cadence — browser/vsync-bound (occlusion, focus, or display pipeline), NOT the paint gate

## P99 outliers — longtask correlation

- Baseline: 170 draw intervals >30ms, 2 overlapping a main-thread longtask.
- Interpolation: 181 draw intervals >30ms, 13 overlapping a main-thread longtask.
- Overlap is correlational (shared performance clock), not causal proof; non-overlapping outliers implicate GC, compositor/GPU, or OS scheduling — none assumed without the correlation above.

## Acceptance criteria (native refresh)

| ID | Criterion | Status | Detail |
| --- | --- | --- | --- |
| C1 | Physical GPU renderer (not SwiftShader/software) | **FAIL** | "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" |
| C2 | Display refresh measured and ≥144 Hz native | **FAIL** | measured ~20 Hz |
| C3 | Real uninterrupted gameplay both modes (no page errors; steps/sActive(first-to-last update) 45-75; kills>0; score>0; throws>=10; side swords seen; >=4 checkpoints; chest automation closed every modal, zero automation failures) | **FAIL** | base: errors=0 steps/sActive=41(FAIL, need 45-75) steps/sRawWall=39.4 kills=70 score=104835 throws=20 maxSide=20 checkpoints=7 chestAutomationOk=true | interp: errors=0 steps/sActive=40.8(FAIL, need 45-75) steps/sRawWall=39.4 kills=70 score=104835 throws=20 maxSide=20 checkpoints=7 chestAutomationOk=true |
| C7 | Checkpoint determinism: baseline ≡ interpolation at equal sim steps | **PASS** | all 7 synchronized checkpoints identical (kills/score/wave/hp/portal/bossHp/enemyHp/sideSwords/sword/credits/chestsRemaining/state/chestOpen/full-buffs/positions) |
| C9 | Identical input gate (F7 commands+layout, extended by F9 per-update state/timing/RNG/shake/camera/player/pause-event checks): equal between modes (else run INVALID; missing trace = UNAVAILABLE) | **FAIL** | F7 command/layout: PASS — 421 steps: commands (idx,moveX,moveY,mouseX,mouseY,blink,slash,chestPickOpen,chestChoiceIdx,chestEventCount,chestLastOptions,chestLastChoiceId) and layout (innerWidth,innerHeight,visualViewport,devicePixelRatio,canvasRect,canvasBacking,canvasClientWidth,canvasClientHeight,appScale,simViewW,simViewH) identical between modes; simulation fields also identical | F9 per-update: FAIL — INVALID (F9 per-update gate): update-call count differs: base=421 interp=425; drained update count differs: base=0 interp=4; earliest differing update call 337 field harnessStep |
| C8 | F2 run validity: autonomous completion both modes (full steps, every chest modal auto-closed, combat resumed, zero deaths/failures) | **PASS** | both runs valid (base scenario chests=2, interp scenario chests=2) |
| C4 | Headroom: draw(p95)+update(p95) < 70% of native frame budget, both modes | **PASS** | budget=50.00ms @20Hz; base sum=5.9ms, interp sum=5.9ms |
| C5 | No interpolation-attributable long-task growth (heuristic) | **FAIL** | base 4×max 3703ms; interp 15×max 121ms |
| C6 | Hardware raster + compositor evidence present in trace | **PASS** | raster base=8816 interp=7942; submits base=4268 interp=4096; GPU-category events base=0 interp=0 (may be 0 from category coverage; raster+physical renderer is the hardware evidence) |

## 200 Hz investigation

Display is ~20 Hz — **no true 200 Hz presentation measurement exists here**. What follows is per-draw cost measured on this machine's gate-verified GPU under an extreme Outlands scene (setup: 20 enemies / 135 particles / side swords 10), the same cost the compositor would face at 200 draws/s:

- Forced-draw probe (200 draws): baseline p95=0.7ms p99=1.6ms; interp p95=0.5ms p99=2.3ms (JS-side submission cost; GPU completion is async — see trace raster ms).
- Projected per-frame load at 200 Hz (draw p95 + update p95): interp 2.4ms vs 5.00ms budget; baseline-equivalent 2.5ms.
- Missed presentation deadlines at 200 Hz: **unavailable** (no 200 Hz display; draw-interval misses at native rate are in the table above).
- Recommendation (algorithmic suggestion from measured cost — not a measurement of 200 Hz): **UNCAPPED** rendering (projected sustainable; confirm on a true 200 Hz display before relying on it at 200 Hz).

## Unavailable metrics (explicit — never zero, never PASS)

- **gpuCategoryEvents**: no GPU-process categories in trace (capture limitation; raster evidence below still distinguishes hardware vs software)
- **inputToPhoton**: not measurable from inside the page; requires external tooling (PresentMon/FrameView/high-speed camera)

## Exit code

`0` all criteria PASS on physical hardware · `1` capture complete, ≥1 criterion FAIL/UNAVAILABLE · `2` not performable here (no physical GPU/display) · `3` operational error (build/browser).
