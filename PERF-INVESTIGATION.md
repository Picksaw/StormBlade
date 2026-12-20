# StormBlade — Battle Mode Performance Investigation (READ-ONLY)

**Date:** 2026-12-19/20 · **Branch:** `arena/f1924e4e-stormblade` @ `976c4a2` (= `origin/main`)
**Status:** Investigation only — no source file was modified, nothing committed or pushed.
Working tree: only two *new* untracked items (`testing/perfbench.mjs`, `testing/perf-results/*.json`).

---

## 1. Benchmark methodology

### Environment (SIMULATED — read this first)

| Property | Value |
|---|---|
| Browser | Headless Chromium 158 (`@sparticuz/chromium`) in a Linux container |
| GPU | **SwiftShader (ANGLE/Vulkan Subzero) — software rasterizer, no physical GPU** |
| Viewport | 1280×720 CSS, `deviceScaleFactor: 2` (exercises the `crispy` DPR cap, phone-like fill rate) |
| Build | Production `vite build --sourcemap` (single-file, identical runtime to shipping `npm run build`; sourcemaps only for profile attribution) |
| Settings | Defaults: `gfxPreset: crispy`, FX on, no reduced motion |
| Audio/network | Static server only (leaderboard API absent — same as other test suites; irrelevant to frame loop) |

**All numbers are same-box A/B measurements.** Absolute FPS is *not* representative of any
real desktop or phone (software GL + container CPU). What IS transferable: cross-scenario
deltas, per-frame JS costs, draw-op counts, profile shares, GC behavior. **No physical
Android device was available — Android section is static analysis + reasoning, clearly
marked.**

### Harness — `testing/perfbench.mjs` (new file, not committed)

Injected from Playwright only (no game code touched):

- **Frame timing:** `requestAnimationFrame` wrapper groups callbacks per vsync timestamp →
  frame-time distribution, FPS, 1% low (mean of worst 1% frames → `1000/mean`), p50/p95/p99,
  longest frame, counts >33.3 ms and >50 ms. JS time inside the frame callback recorded per vsync.
- **CPU/render split:** CDP `Profiler` sampling at 500 µs over the measurement window;
  every sample source-mapped through `dist/*.js.map` (Chromium reports inline-script positions
  relative to the HTML document — offset corrected) to exact `file:line function`.
  Native/idle (vsync-wait) samples separated from JS-active time.
- **Memory:** CDP `Performance.getMetrics` → `JSHeapUsedSize` at 1 Hz (start/peak/end/growth).
  Long tasks via `PerformanceObserver('longtask')`.
- **Entity counts:** one-time React-fiber walk finds the `gameRef` instance; then cheap
  1 Hz reads of `enemies, projs, particles, rings, bolts, texts, orbs, pickups, gems, marks,
  queue, zones, shards, letters, mapProps, chests, obstacles, …`.
- **Draw-op counts:** separate pass wrapping `CanvasRenderingContext2D` prototype methods
  (counters only, toggled off during FPS passes so timing stays clean).
- **Graphics matrix:** settings written to `stormblade.settings.v1` in `localStorage` pre-boot.

### Scenarios (identical viewport, build, settings, sampling)

| ID | Mode | Input script | Rationale |
|---|---|---|---|
| `lexicon` | LEXICON | **idle** (no input) | Casual mode — "no orbs, no combat" (word timeouts end the run ~31 s; strafing grabs imposter letters and kills faster) |
| `battle` | BATTLE MODE | circular strafe + `J` slash every 0.5 s + `K` blink every 2 s | Standard battle |
| `outlands` | OUTLANDS | same strafe+attack script | Battle-family mode with the largest world/entities — "most demanding battle scenario" reachable without state injection |
| `halls` | HALLS OF BOSSES | circular strafe, **no attack** (blink teleports into boss reach and dies in ~4 s) | Boss encounter |
| `outlands180`, `battle90` | supplementary longer windows | same | wave/ramp behavior |

- Warmup 10 s discarded (halls: 1 s — the duel is short), then a fixed measure window.
- Outlands chest overlays (which freeze the sim) are auto-resolved by clicking the first
  option — what a player does — so the window keeps measuring (`chestPicks` recorded).
- Runs end early at game-over; the measured window is reported (`meas=`/`DIED@`).
  Deaths are natural gameplay (no state was injected anywhere).

Raw data: `testing/perf-results/*.json` (13 files).

---

## 2. Before measurements (baseline, default settings)

### Primary scenarios — 1280×720 @ dpr 2, warmup 10 s + 45 s

| Metric | LEXICON (casual) | BATTLE | OUTLANDS | HALLS (boss) |
|---|---|---|---|---|
| **Average FPS** | 59.5 | **60.0** | 59.5 | 57.7 |
| **1 % low FPS** | 34.2 | **57.6** | 31.8 | **19.3** |
| Frame mean | 16.80 ms | 16.67 ms | 16.81 ms | 17.34 ms |
| Frame p95 | 16.8 ms | 16.7 ms | 16.8 ms | 16.8 ms |
| Frame p99 | 16.8 ms | 16.8 ms | 16.8 ms | **50.0 ms** |
| Longest frame | 50.0 ms | 33.4 ms | **83.3 ms** | 66.7 ms |
| Frames >33.3 ms | 11 (0.58 %) | **1 (0.04 %)** | 11 (0.43 %) | **56 (2.0 %)** |
| Frames >50 ms | 0 | 0 | **3** | **8** |
| JS time / frame (in rAF cb) | 0.36 ms | 0.34 ms | **1.02 ms** | 0.37 ms |
| Long tasks (>50 ms) | 0 | 0 | 0 | **17 (max 66 ms)** |
| Heap start→peak→end | 6.5→7.0→6.9 MB | 6.8→8.9→6.8 MB | 9.0→10.0→7.1 MB | 6.7→7.2→6.9 MB |
| Heap growth | +0.3 MB | 0.0 MB | −1.8 MB (collected) | +0.1 MB |
| Measured window | 31 s (died: word timeouts) | **45 s** | 41 s (died) | **45 s** |
| Entities (min–max) | letters 0–8, particles 0–1 | enemies **0–6**, particles **3–143**, shards 0–8 | enemies 4–7, particles 6–126, **mapProps 72**, chests 13, shards 0–10 | enemies 1 (boss), particles 3–37, projs 0–1 |

### Supplementary runs

| Run | Window | FPS | 1 % low | >33.3 ms | >50 ms | JS/f | Notes |
|---|---|---|---|---|---|---|---|
| `battle90` | 63 s (died) | 59.8 | 44.8 | 8 (0.21 %) | 0 | 0.31 ms | waves 2–3 (`queue` up to 7 pending, marks 0–2); enemies still ≤7 — passive benchmark never reaches the wave-13+ cap of 20 |
| `outlands180` | 44 s (died) | 59.4 | 29.0 | 22 (0.80 %) | 0 | 1.01 ms | storm director still early-phase (cap ≈ 7 mobs); heap +1.6 MB churn |

### Canvas draw operations per frame (separate counters pass)

| Op / frame | BATTLE | OUTLANDS | Ratio |
|---|---|---|---|
| **total (sum of all counters)** | **≈323** | **≈3,496** | **10.8×** |
| `beginPath` | 54 | 497 | 9.2× |
| `lineTo` | 69 | 702 | 10.2× |
| `stroke` | 42 | 339 | 8.1× |
| `fill` | 19 | 278 | 14.4× |
| `save`/`restore` | 10 / 10 | 171 / 171 | 17× |
| `rotate` | 9.5 | 159 | 16.7× |
| `createRadialGradient` | 0.4 | **22.6** | 54× |
| `createLinearGradient` | 0.0 | **7.1** | ∞ |
| `fillText`+`strokeText` | 0.4 | 25.3 | 60× |
| `fillRect` | 6.9 | 88.5 | 12.8× |

Raw: `testing/perf-results/ops-battle.json`, `ops-outlands.json`.

### CPU profile buckets (CDP sampler, source-mapped; % of **JS-active** time)

| Bucket | LEXICON | BATTLE | OUTLANDS | HALLS |
|---|---|---|---|---|
| JS-active total / window | 505 ms / 31 s | 559 ms / 45 s | **2,290 ms / 45 s** | 490 ms / 45 s |
| JS ms/frame | 0.40 | 0.45 | **1.16** | 0.45 |
| render (draw) | 41.7 % | 26.0 % | **59.7 %** | 29.8 % |
| simulation (engine) | 8.2 % | **19.2 %** | 2.9 % | 14.7 % |
| **gc** | 14.8 % | 15.3 % | **19.2 %** | 18.1 % |
| react | 17.6 % | 12.2 % | 8.3 % | 11.9 % |
| app shell (frame loop/HUD glue) | 5.6 % | 6.3 % | 2.1 % | 6.1 % |
| music scheduler | 0.7 % | 4.5 % | 0.8 % | 3.5 % |
| audio sfx | 0.8 % | 4.4 % | 1.4 % | 3.1 % |

Top self-time functions (ms over window → ms/frame):

| Function | LEXICON | BATTLE | OUTLANDS | HALLS |
|---|---|---|---|---|
| **`drawWorldProps`** `render.ts:3017` | — (outlands only) | — | **817.7 → 0.285 ms/f** | — |
| `draw` `render.ts:287` | 31.4 | 89.7 | 132.6 | 62.7 |
| `drawLexicon` `render.ts:892` | **98.1** | — | — | — |
| `update` `engine.ts:2059` | 10.3 | 44.9 | 17.8 | 29.6 |
| `formatScore` (`ke`) `core.ts:238` | 15.3 | **31.0** | **51.2** | 17.9 |
| `stepFx` `engine.ts:8060` | — | 13.4 | — | 13.6 |
| `updatePlayer` `engine.ts:2264` | — | 12.8 | — | 5.2 |
| `updateEnemies` `engine.ts:2633` | — | 12.4 | — | — |
| `drawChests` `render.ts:3674` | — | — | **157.8 → 0.055 ms/f** | — |
| `blob` (glow sprite blit) `render.ts:159` | — | — | 17.5 | **27.2** |
| `drawBossBar` `render.ts:2890` | — | — | — | 13.9 |
| `fade` (hex→rgba string) `render.ts:139` | 18.8 | — | 12.1 | — |
| frame loop closure `App.tsx:1061` | 20.9 | 28.5 | 35.9 | 17.0 |
| react-dom (aggregate) | ~45 | ~30 | ~64 | ~35 |

### Verdict on the reported symptom

On this hardware the stutter ordering the users report **reproduces**:
**HALLS ≈ OUTLANDS ≫ BATTLE ≈ LEXICON** (1 % lows 19/32 vs 58/34; >33.3 ms rates 2.0 %/0.43 % vs
0.04 %/0.58 %; outlands max frame 83 ms; halls 17 long-task events). Standard Battle at
wave 1–2 is essentially vsync-locked even with combat — its load grows with wave count
(cap `7+wave`, max 20) and particle volume (cap 480), which a survivable passive run never
reaches; halls/outlands carry their cost from frame one.

---

## 3. Top five performance bottlenecks (ranked by measured cost)

### #1 — Outlands world rendering with zero camera culling (`drawWorldProps`)
- **Measured:** 817.7 ms self-time / 45 s = **0.285 ms/frame = 35.7 % of all outlands JS**;
  drives the 10.8× draw-op gap (3,496 vs 323 ops/frame) and the 22.6 radial +
  7.1 linear **gradient creations per frame**; `drawChests` adds 157.8 ms (0.055 ms/f).
- **Evidence in code:**
  - `src/game/render.ts:3017-3674` — `drawWorldProps` is outlands-only
    (`if (game.mode !== 'outlands') return`).
  - Loop `render.ts:3219-3220`: `for (kind of order) for (p of game.mapProps)` —
    **9 kind-passes × all 72 props, no `vis()` test** (the camera-rect helper exists at
    `render.ts:152-157` and is used for enemies/pickups/projectiles/particles — *not* here).
  - Each visible-position prop does `save/translate/rotate` + `createRadialGradient`/
    `createLinearGradient` + multi-path fills (crater: gradient + 5 crack strokes, etc.).
  - World is **4.8× viewport width** (`engine.ts:955`) → ~23× viewport area; at any moment
    most props/chests are off-screen yet fully drawn and rasterized.
  - `drawChests` `render.ts:3674-3763` — also no culling (13–15 chests × glow arcs).

### #2 — Canvas draw-op / raster volume in battle-family modes
- **Measured:** long-frame rates: halls 2.0 % >33.3 ms + 8 >50 ms + 17 long tasks (max 66 ms);
  outlands max frame 83.3 ms, 3 >50 ms; battle 0.04 % >33.3 ms. In this sandbox JS inside the
  frame callback is ≤1.2 ms of 16.7 ms — the stall time sits in **raster/composite**
  (software GL here; fill-rate on mobile GPUs).
- **Evidence:** ops table (§2); per-frame gradient creation in `draw()` overlays
  (`render.ts:571,587` danger/overcharge), boss bar gradients `render.ts:2939-2985`,
  telegraph dashes/arcs `render.ts:1452-1632`, `drawLexicon` per-letter cards
  `render.ts:892-1143` (lexicon's own 98 ms), particle glow `blob` path `render.ts:460-467`.

### #3 — Garbage-collection churn (spikes the 1 % lows on every mode)
- **Measured:** GC = **14.8–19.2 % of JS-active time** in all four profiles; halls recorded
  **17 long tasks (max 66 ms) in the FPS pass, 33 (max 71 ms) in the profile pass** and p99 = 50 ms; outlands heap swings 9.0→10.0→7.1 MB
  (collections mid-run).
- **Allocation sources (code):**
  - `spark`/`motes`/`chunks` push fresh objects per particle — `engine.ts:1118-1190`
    (cap 480, budget 72/frame); `stepFx` removes them with **`splice` per dead element**
    (`engine.ts:8064-8077`) → O(n²) shifts on mass expiry.
  - `fade()` builds a new rgba string per call — `render.ts:139-152`, called many times/frame
    (18.8 ms self in lexicon alone).
  - `this.enemies.filter(...)` **every frame** in outlands — `engine.ts:6378`.
  - `killEnemy` bursts ≈100 objects per kill (rings/motes/sparks/chunks/shards) —
    `engine.ts:1566-1655`.
  - Sword trail `push`+`shift` per frame — `engine.ts:2486, 2559`.
  - HUD quick-string template rebuilt per `emitHud` — `App.tsx:926-936`.

### #4 — React HUD re-render + score formatting
- **Measured:** react bucket 8.3–17.6 % of JS; `formatScore` (`core.ts:238`,
  `toLocaleString`) alone: battle 31 ms, outlands 51 ms, halls 18 ms per window;
  `HudLayer` `Ui.tsx:286` appears as a top self-time entry every scenario.
- **Evidence:** `game.onHud` fires ≥10 Hz (engine `hudTimer`, `engine.ts:2243-2247`) **and
  immediately whenever the quick-string changes — which in battle includes `score`,
  `kills`, `mult`, `charge` (updated on every hit/kill)** → `setHud(h)` → full `HudLayer`
  re-render (no `React.memo` anywhere in the HUD path); outlands additionally rebuilds
  minimap blips DOM (`Ui.tsx:544`) and scans all enemies for blips
  (`engine.ts:998-1010 buildMapBlips`) at the same rate.

### #5 — Repeated full-enemy-array scans in the combat sim
- **Measured:** simulation bucket = 19.2 % of battle JS (largest non-render bucket);
  `update`+`updatePlayer`+`updateEnemies`+`stepFx` ≈ 83 ms/45 s in battle.
- **Evidence — up to 5–7 full passes over `enemies` per frame:**
  - `updateEnemies` `engine.ts:2633` (1×, per-enemy AI: `atan2`+`hypot`+`dist` each)
  - `updateElemental` `engine.ts:7828` (1×, every battle/outlands frame)
  - `updateSword` `engine.ts:2490` + `:2507` while flying, `:2563` returning
  - slash window `engine.ts:2396` (while `slashT>0`)
  - **touch aim-assist `engine.ts:2294` — runs only `input.isTouch` → Android-only extra pass**
  - render side: `drawMechTelegraphs` enemy scan `render.ts:1520`
  - event-driven extras: `chain` `:2617`, `killEnemy` `:1576/:1646`, `zapNearby` `:6129`,
    side-swords `:2593` (nested: sideSwords × enemies).
- Complexity is **linear per pass, multiplicative in passes** — fine at wave-1 (≤20 enemies),
  meaningful at outlands hordes + on 5–10× slower mobile CPUs. No true O(n²) hotspot was
  found in steady-state AI; the quadratic risks are the `splice` removal pattern (bottleneck #3)
  and the 9×72 prop passes (bottleneck #1).

---

## 4. Platform comparison — where does the time go?

| Platform | Likely bottleneck | Basis |
|---|---|---|
| **Desktop Chromium (this sandbox, SIMULATED)** | **Raster-bound (software GL) + GC spikes**; JS main-thread ≤7 % of frame budget | js/frame ≤1.16 ms of 16.7 ms; frames pin to vsync except GC/raster tails; SwiftShader is not a real GPU |
| **Desktop Chromium (real GPU)** | **GC + React/HUD + draw-call recording (JS)** become the visible stutter; raster mostly hidden by GPU | Same JS profile shares; canvas2d records commands on the main thread regardless of GPU; `>50 ms` events already JS/GC-shaped here |
| **Electron** (`electron/main.cjs`) | Similar to desktop, *slightly better* raster: `CanvasOopRasterization` is enabled (canvas raster off the main thread), `backgroundThrottling: false`, real GPU, fixed 1280×720 window, DPR typically 1 → `min(dpr, cap)=1` → **preset resolution caps are inert on non-retina desktops** | Static analysis of `electron/main.cjs` (lines 6–7, 10–24) |
| **Android (Capacitor WebView) — NOT MEASURED, no device** | **Combination likely: JS main-thread + fill-rate + GC** — phone DPR 2–3 → canvas runs at the `crispy` cap **dpr 2 (≈4× the pixels of a dpr-1 desktop)**; WebView JS shares the renderer main thread with compositing; mid-tier mobile CPUs are several times slower than this container (JS 1.2 ms → plausibly 5–10 ms); touch adds the aim-assist enemy scan every frame; `hardwareAccelerated="true"` helps raster but not JS/GC | Static analysis: `capacitor.config.ts`, `AndroidManifest.xml` (`hardwareAccelerated`), `engine.ts:2294`, `App.tsx:1031` (`dpr = min(devicePixelRatio, qualityRef)`) |

**Do not assume desktop and Android share the same bottleneck.** Desktop/Electron stutter is
spiky (GC, occasional raster bursts); Android additionally carries a constant fill-rate and
JS tax. **Confirmation requires a physical device (Chrome `chrome://inspect` remote profiling
or `adb` + WebView DevTools) — unavailable in this investigation.**

---

## 5. What the graphics settings actually affect

Settings UI (`Ui.tsx:2387-2419`): presets are **bundles** —

| Preset | Sets |
|---|---|
| `smooth` | `gfxPreset:smooth` (DPR cap **1**) + `reduceFx:true` + `fxGlow:false` + `fxFlash:false` |
| `balanced` | `gfxPreset:balanced` (DPR cap **1.5**) + glow on, flash off, reduceFx off |
| `crispy` (default) | `gfxPreset:crispy` (DPR cap **2**) + all FX on |
| any individual toggle | forces `gfxPreset:'custom'` |

| Setting | What it really does | Simulation affected? |
|---|---|---|
| **gfxPreset → DPR cap** (`App.tsx:774`, `App.tsx:1031`) | Canvas backing resolution `min(devicePixelRatio, cap)`. Adaptive downgrade to 1 after 90 consecutive slow frames (`App.tsx:1067-1076`, one-way latch). **Inert on dpr-1 displays** | No — resolution only. Biggest lever where fill-rate bound (mobile/retina) |
| **reduceFx → `game.lowFx`** | Particle spawns quartered (`engine.ts:1120,1145`), particle cap 480→**130** (`engine.ts:1112`), ring caps 40→24 (`:1193`), blink ghost trail 14→6 steps (`:1939`), bolts skip second stroke (`render.ts:460`), glow-particles → flat arc (`render.ts:467`), cloud-map rays 5→2 / puffs 34→16 / rim 22→10 / wisps off (`render.ts:3042-3093`) | **Yes — fewer particles are created and simulated.** Enemy AI, collisions, projectiles, props, chests, HUD: **unchanged** |
| **fxGlow → `game.glowFx`** | Skips additive `blob()` halos (particles `render.ts:460`, enemies `:1433,1692`, projectiles, orbs) | **No — render-only** |
| **fxFlash → `game.flashFx`** | Skips enemy hit-flash (`render.ts:1651`) + screen flash (`render.ts:550`) | **No — render-only** |
| **shake** | `shake()` no-ops (`engine.ts:1103`) | Trauma only |
| **reduceMotion → `reducedFx`** | Static danger vignette, no hurt flash, particle n≤4, shake off | Partially (caps particle spawns) |
| **camSmooth / uiScale / minimap** | Camera lerp / CSS scale / HUD radar | Trivial |

**Measured (battle, default vs each override, dpr 2):**

| Config | FPS | 1 % low | >33.3 ms | JS/f | Window |
|---|---|---|---|---|---|
| smooth (dpr1 + all FX off) | 60.0 | 59.5 | 0 % | 0.33 ms | 45 s |
| crispy baseline | 60.0 | 57.6 | 0.04 % | 0.34 ms | 45 s |
| noflash | 60.0 | 59.5 | 0 % | 0.36 ms | 45 s |
| nofx (`reduceFx`) | 59.4 | 29.9 | 0.55 % | 0.38 ms | 32 s (died) |
| noglow | 58.9 | 25.0 | 1.13 % | 0.43 ms | 31 s (died) |
| balanced (dpr1.5) | 50.4 | 20.0 | 11.6 % | 0.45 ms | 11 s (died) |

⚠️ **Variance warning:** run-to-run deaths make windows non-comparable (battle mob contact
timing is random); on this hardware battle wave 1–2 is not raster-limited, so FX-toggle
deltas are inside noise. The *mechanistic* facts are solid: **no setting reduces enemy AI,
collision, projectile simulation, prop drawing, chest drawing, HUD/React work, or GC from
non-particle sources** — the largest measured costs (props, chests, formatScore, HUD) are
untouched by every graphics option. `smooth`'s win is fill-rate (dpr 1 = ¼ the pixels),
which matters on phones/retina, not here.

---

## 6. Safe optimization opportunities (ranked by expected benefit ÷ regression risk)

| # | Opportunity | Expected benefit | Risk | Notes |
|---|---|---|---|---|
| 1 | **Camera-cull `drawWorldProps`** with the existing `vis()` helper (same pad semantics as enemies), ideally collapsing the 9 kind-passes into one pass with early `vis` reject | **Very high** — removes most of 0.285 ms/f JS *and* the bulk of the 3.5k ops/frame + gradients when props are off-screen (world is 23× viewport area) | **Low** — off-screen geometry is invisible by definition; existing pattern used at `render.ts:430,666,1432` | Pure render change; no gameplay/visual delta on-screen |
| 2 | **Cull `drawChests`** (and other outlands-only loops) with `vis()` | Medium — 0.055 ms/f + ~15 glow arcs/frame | **Low** | Same pattern |
| 3 | **GC low-hanging fruit:** (a) cache `fade()` results in a `Map` keyed `color|alpha`; (b) replace `enemies.filter().length` per frame (`engine.ts:6378`) with a counter maintained in `updateEnemies`; (c) swap-remove instead of `splice` in `stepFx` (order doesn't matter for FX); (d) cache the formatted score string (recompute only when score changes) | Medium — GC is 15–19 % of JS and owns the worst long tasks (max 71 ms); (a)+(d) also cut string churn | **Low** — semantics-preserving refactors; `stepFx` order swap is visually irrelevant for particles | Do as small separate PRs, each covered by existing suites |
| 4 | **React HUD:** `memo(HudLayer)` + split the rapidly-changing counters (score/combo) from static chrome; throttle minimap blip DOM to match its 10 Hz data; reuse the quick-string as a real comparator instead of rebuilding it | Medium — react 8–18 % of JS; `formatScore` 17–51 ms/window | **Low–medium** — must preserve live HP/score feel; ui-audit + e2e settings/HUD checks guard layout | Existing comment in `App.tsx:925` already documents the 60→10 Hz lesson |
| 5 | **Extend `lowFx` to prop/chest detail** (e.g., skip crack lines/rim highlights/gradients, blit simplified silhouettes) so `smooth` actually addresses outlands render cost | Medium on low-end | **Medium** — changes visuals under an existing preset (still "reduced effects", not removal) — **needs your approval per setting** | Also consider: preset `smooth` on Android by default (product decision) |
| 6 | **Consolidate per-frame enemy scans** (one pass combining elemental ticks + telegraph checks + contact bookkeeping; keep slash/sword scans event-gated as they already are) | Low–medium on battle CPU (sim = 19 % of battle JS); helps Android most | **Medium** — combat-sensitive code; needs full regression battery + gameplay eyeballing | Touch aim-assist already bounded (d>520 skip) |
| 7 | **Prop static-layer cache** (pre-render non-animated props to an offscreen tile, blit per frame) | High if #1 insufficient (kills per-frame gradient creation entirely) | **Medium–high** — quality/DPR/resize invalidation logic | Only pursue if culling alone doesn't hit targets |

**Explicitly not recommended without device data:** aggressive DPR caps beyond existing
presets, particle-cap reductions below current `lowFx` values, disabling React HUD updates
(60 Hz regression already documented in `App.tsx:924-927`).

---

## 7. Recommended implementation order

1. **Cull `drawWorldProps` + `drawChests` to the camera rect** (one PR, render-only,
   huge outlands win, lowest risk) — verify with `testing/perfbench.mjs ops outlands`
   (expect ops/frame to drop several-fold) + `fps outlands` + visual spot-checks.
2. **GC quartet** (`fade` cache, `enemies.filter`→counter, `stepFx` swap-remove, score-string
   cache) as four tiny PRs — target: gc bucket <10 % of JS, long tasks ≈ 0 in `fps halls`.
3. **HUD/React memoization + blip throttle** — target: react bucket halved in `profile battle`.
4. **Wire `lowFx`/preset bundles into prop & chest detail** (after your review of the visual
   delta) so `smooth`/`balanced` help where the cost actually is.
5. **Scan consolidation** in the combat sim (only after 1–4; full test battery: tsc, e2e 82,
   race 14, leaderboard 26, local-scores 47, ui-audit 0/0, volume-e2e 7/7).
6. **On-device Android profiling** (physical device, remote WebView DevTools) before any
   mobile-specific work — confirm whether fill-rate, JS, or GC dominates there; re-rank
   4/5 accordingly.

---

### Reproducing

```bash
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund
npx vite build --sourcemap          # profiles need dist/*.js.map
# chromium + libs (same recipe as the e2e suites): sparticuz executablePath → /tmp/chromium,
# brotli-extract node_modules/@sparticuz/chromium/bin/al2023.tar.br → /tmp/al2023
export LD_LIBRARY_PATH=/tmp/al2023/lib:/tmp/al2023
node testing/perfbench.mjs fps                 # primary scenarios
node testing/perfbench.mjs fps-extra           # outlands180, battle90
node testing/perfbench.mjs ops outlands        # draw-op counters
node testing/perfbench.mjs profile outlands    # source-mapped CPU profile
node testing/perfbench.mjs settings            # graphics matrix (battle)
```

### Limitations (honest inventory)

1. **Simulated environment:** SwiftShader software GL, container CPU, headless — no physical
   GPU, no real desktop, **no physical Android device**. Absolute FPS ≠ user experience.
2. **Passive-benchmark ceilings:** battle never exceeds wave ~3 (natural cap 20 at wave 13+);
   outlands never reaches mid/late storm (cap 25 at t=10 min) — the benchmark's "most
   demanding battle scenario" is early-phase outlands + halls boss; later-phase loads are
   extrapolated from per-entity costs, not measured.
3. **Random deaths** shorten some windows (reported per run); settings-matrix comparisons
   are noisy for that reason — mechanism evidence (ops, code paths) carries the settings
   conclusions.
4. Halls survival varies with boss AI rolls (one profile attempt died at 2 s and was
   retried; final halls profile = full 45 s).
5. Profiler attribution is source-mapped for the app bundle; react-dom internals keep their
   production names (bucketed by file).
