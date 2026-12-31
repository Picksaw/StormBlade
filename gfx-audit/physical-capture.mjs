#!/usr/bin/env node
/**
 * physical-capture.mjs — `npm run validate:physical` workflow.
 *
 * One command, fully automated:
 *   1. builds the production app (`npm run build`; SB_SKIP_BUILD=1 skips)
 *   2. resolves a browser (SB_CHROMIUM_PATH → SB_CHANNEL → auto msedge/chrome
 *      → bundled sandbox fallback, clearly labeled)
 *   3. probes hardware identity (WebGL/WebGPU renderer strings, UA, screen,
 *      DPR, canvas backing store) and measures display refresh (median rAF)
 *   4. GPU GATE: refuses to certify on SwiftShader/software renderers —
 *      writes the NOT PERFORMED report and exits 2
 *   5. runs identical seeded baseline vs ?interp=1 scenarios at native
 *      refresh/resolution: JS step+draw timings (p50/p95/p99), draw-interval
 *      miss analysis, CDP heap/script deltas, LongTasks, trace raster/GPU/
 *      compositor evidence
 *   6. extreme-scene forced-draw probe (200 draws) for the 200 Hz question:
 *      native evidence on a ≥190 Hz display, else per-draw cost projection
 *      with presentation metrics explicitly UNAVAILABLE
 *   7. evaluates pre-registered acceptance criteria (PASS/FAIL/UNAVAILABLE —
 *      missing is never PASS, never zero)
 *   8. writes PHYSICAL-CAPTURE-REPORT.md + physical-results-{base,interp}.json
 *
 * Exit codes: 0 = physical capture complete, all criteria PASS
 *             1 = physical capture complete, ≥1 criterion FAIL/UNAVAILABLE
 *             2 = NOT PERFORMED (no physical GPU/display in this environment)
 *             3 = operational error (build fail, browser launch fail, ...)
 *
 * Usage (on the machine with the 144 Hz display):
 *   npm run validate:physical
 * Optional env: SB_CHANNEL=msedge|chrome, SB_CHROMIUM_PATH=<exe>,
 *   SB_SEED=424242, SB_SECONDS=8, SB_HEADLESS=1, SB_KEEP_TRACE=1.
 *   SB_TAG=mission-f2- prefixes output files so a rerun preserves prior captures.
 *   SB_STEPS=420 sim steps per run (physical default).
 */
import fs from 'node:fs';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { compareInputGate } from './f7/input-gate.mjs'; // F7 identical-input gate
import { compareUpdateGate, combineGates } from './f9/update-gate.mjs'; // F9 per-update gate (extends C9)
import { startStatic, stopStatic } from '../testing/server.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = Number(process.env.SB_SEED || 424242) >>> 0;
const SECONDS = Number(process.env.SB_SECONDS || 8);
const PROBE_DRAWS = Number(process.env.SB_PROBE_DRAWS || 200);
const STEPS = Number(process.env.SB_STEPS || 420); // sim steps per run (physical default 420 = 7s; rehearsal may lower)
const HEADLESS = process.env.SB_HEADLESS === '1';
const TAG = process.env.SB_TAG || ''; // output-file prefix (e.g. 'mission-f2-') — preserves earlier captures on rerun
// Sandbox rehearsal: bypasses the GPU gate so the scenario/criteria/report
// machinery can be exercised under SwiftShader. NEVER certifies: reports are
// labeled rehearsal and the exit code is forced to 2 (NOT PERFORMED).
const REHEARSAL = process.env.SB_REHEARSAL === '1';
// Mission F9: per-update trace (read-only; default ON). SB_F9_TRACE=0 disables it for traced-vs-untraced checks.
const F9_ON = process.env.SB_F9_TRACE !== '0';

const EXIT = { PASS: 0, FAIL: 1, NOT_PERFORMED: 2, ERROR: 3 };
let exitCode = EXIT.ERROR;
const operationalErrors = [];

// ---------------------------------------------------------------- build step
let buildPerformed = false;
if (process.env.SB_SKIP_BUILD !== '1') {
  console.log('[validate:physical] building production app…');
  // NB: file must be just the executable — under a shell, Node concatenates
  // file+args, so passing 'npm run build' AS the file (plus args) executed
  // `npm run build run build` and Vite treated `run` as its root directory
  // ("Could not resolve entry module run/index.html" on Windows).
  const isWin = process.platform === 'win32';
  const res = spawnSync(isWin ? 'npm.cmd' : 'npm', ['run', 'build'], {
    stdio: 'inherit',
    shell: isWin,
  });
  if (res.status !== 0) {
    operationalErrors.push(`production build failed (exit ${res.status})`);
  } else buildPerformed = true;
} else if (!fs.existsSync('dist/index.html')) {
  operationalErrors.push('SB_SKIP_BUILD=1 but dist/index.html missing — run npm run build first');
}
if (operationalErrors.length) {
  console.error(`[validate:physical] ERROR: ${operationalErrors.join('; ')}`);
  process.exit(EXIT.ERROR);
}

// ------------------------------------------------------------------- helpers
const pct = (arr, p) => {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3);
};
const mean = (arr) => (arr.length ? +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3) : null);
const fmt = (v, d = 1) => (v === null || v === undefined ? 'unavailable' : Number(v).toFixed(d));
const withTimeout = (p, ms, label) => Promise.race([
  p,
  new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout launching ${label}`)), ms)),
]);

async function serverUp() {
  return new Promise((res) => {
    const req = http.get('http://127.0.0.1:8080/StormBlade/', (r) => { r.resume(); res(r.statusCode === 200); });
    req.on('error', () => res(false));
    req.setTimeout(2000, () => { req.destroy(); res(false); });
  });
}
const reused = await serverUp();
const staticServer = reused ? null : startStatic();

// ------------------------------------------------------------ browser resolve
let browser = null;
let launchMode = 'unknown';
let physicalCandidate = false;
async function tryLaunch(label, opts) {
  try {
    const b = await withTimeout(chromium.launch(opts), 25000, label);
    console.log(`[validate:physical] browser: ${label} OK`);
    return b;
  } catch (e) {
    console.log(`[validate:physical] browser: ${label} unavailable (${String(e.message || e).split('\n')[0]})`);
    return null;
  }
}
if (process.env.SB_CHROMIUM_PATH) {
  browser = await tryLaunch(`SB_CHROMIUM_PATH=${process.env.SB_CHROMIUM_PATH}`, {
    headless: HEADLESS, executablePath: process.env.SB_CHROMIUM_PATH,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  launchMode = 'system browser via SB_CHROMIUM_PATH, GPU enabled';
  physicalCandidate = !!browser;
  if (!browser) operationalErrors.push('SB_CHROMIUM_PATH launch failed');
} else if (process.env.SB_CHANNEL) {
  browser = await tryLaunch(`channel=${process.env.SB_CHANNEL}`, {
    headless: HEADLESS, channel: process.env.SB_CHANNEL,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  launchMode = `system browser via channel ${process.env.SB_CHANNEL}, GPU enabled`;
  physicalCandidate = !!browser;
  if (!browser) operationalErrors.push(`channel ${process.env.SB_CHANNEL} launch failed`);
} else {
  for (const ch of ['msedge', 'chrome']) {
    browser = await tryLaunch(`auto channel=${ch}`, {
      headless: HEADLESS, channel: ch,
      args: ['--autoplay-policy=no-user-gesture-required'],
    });
    if (browser) { launchMode = `system browser via auto-detected channel ${ch}, GPU enabled`; physicalCandidate = true; break; }
  }
  if (!browser) {
    const exe = await sparticuz.executablePath();
    browser = await chromium.launch({
      headless: true, executablePath: exe,
      args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors'],
      env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2023' },
    });
    launchMode = 'SANDBOX FALLBACK: bundled Chromium, --disable-gpu (SwiftShader)';
    physicalCandidate = false;
  }
}
if (!browser || operationalErrors.length) {
  console.error(`[validate:physical] ERROR: ${operationalErrors.join('; ') || 'no browser available'}`);
  if (staticServer) stopStatic(staticServer);
  process.exit(EXIT.ERROR);
}

// ------------------------------------------------------------- page snippets
const SEED_SHIM = `
  (() => {
    let a = ${SEED} >>> 0;
    let draws = 0;
    window.__rngDraws = () => draws;
    window.__f9Enabled = ${F9_ON};
    Math.random = () => {
      draws++;
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Re-seed at scenario setup: real-time boot/menu phases consume the stream
    // variably (wall-clock driven), which would desync A/B before step 0.
    // F9: the draw counter is rebased at reseed so it counts only scenario draws (boot draws are wall-clock dependent). Stream values are unchanged.
    window.__reseed = (n) => { a = n >>> 0; draws = 0; };
    window.__rngGet = () => a >>> 0;
    // F9: rewinding the counter together with the state keeps draws = consumed stream positions after a drained-chest restore.
    window.__rngRewind = (n) => { draws = n; };
    window.__rngSet = (n) => { a = n | 0; };
    window.__longtasks = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longtasks.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }); }).observe({ entryTypes: ['longtask'] }); } catch {}
  })();
`;

const INSTRUMENT = `
  window.__findRenderer = () => {
    const seen = new Set(); const queue = [];
    for (const el of [document.querySelector('canvas'), document.body]) {
      if (!el) continue;
      for (const k in el) if (k.startsWith('__reactFiber')) queue.push(el[k]);
    }
    while (queue.length) {
      const f = queue.shift();
      if (!f || seen.has(f)) continue;
      seen.add(f);
      let s = f.memoizedState;
      while (s) {
        const st = s.memoizedState;
        if (st && st.current && st.current.canvas && typeof st.current.draw === 'function') return st.current;
        s = s.next;
      }
      if (f.child) queue.push(f.child);
      if (f.return) queue.push(f.return);
      if (f.sibling) queue.push(f.sibling);
    }
    return null;
  };
  window.__instrument = () => {
    const g = SB.getGame(); if (!g) return 'no game';
    const R = window.__findRenderer(); if (!R) return 'no renderer';
    window.__cap = { draws: [], updates: [], rec: false, hitStopSteps: 0, stateCounts: {}, maxSide: 0, firstUpdT: null, lastUpdT: null };
    const od = R.draw.bind(R);
    R.draw = (game, input, ui) => {
      const c = window.__cap; const t0 = performance.now();
      const r = od(game, input, ui);
      if (c.rec) c.draws.push({ t: t0, dur: performance.now() - t0 });
      return r;
    };
    // Mission F9: per-update record (read-only snapshots; recorded only while the scenario records)
    window.__f9Updates = window.__f9Updates || []; window.__f9Events = window.__f9Events || [];
    window.__f9Calls = window.__f9Calls || 0; window.__f9SimSteps = window.__f9SimSteps || 0;
    const f9snap = () => ({ state: g.state, shakeX: g.shakeX, shakeY: g.shakeY, trauma: g.trauma, camX: g.camX, camY: g.camY, px: g.px, py: g.py, hitStop: g.hitStop, time: g.time, timeScale: g.timeScale, chest: !!g.chestPick, rng: window.__rngGet ? window.__rngGet() : null, draws: window.__rngDraws ? window.__rngDraws() : null });
    const f9ev = (type, extra) => {
      if (window.__f9Enabled === false || !(window.__cap && window.__cap.rec)) return;
      const e = { type: type, t: Math.round(performance.now() * 10) / 10, call: window.__f9Calls, logical: (window.__cap && window.__cap.logicalIdx) || 0, state: g.state, hidden: document.hidden };
      if (extra) Object.assign(e, extra);
      window.__f9Events.push(e);
    };
    window.addEventListener('blur', () => f9ev('blur'));
    window.addEventListener('focus', () => f9ev('focus'));
    document.addEventListener('visibilitychange', () => f9ev('visibilitychange'));
    const ou = g.update.bind(g);
    g.update = (...a) => {
      const c = window.__cap;
      // Mission F2: a drained fx-only update (chest modal already open from an
      // earlier update in the same App frame) is NOT a sim step: it gets no
      // driver actions and does not advance the logical step index. Its
      // sim-visible side effects are reverted by __stressPostHook.
      const recNow = !!c.rec;
      const drained = !!(recNow && window.__stress && window.__stress.modalBase && g.chestPick);
      // idx: logical sim-step index (drained steps get -1 and never advance it).
      // Counted only while recording (c.rec sampled at entry), so post-end steps don't count.
      const idx = drained ? -1 : (c.logicalIdx || 0);
      if (recNow) { if (drained) c.drained = (c.drained || 0) + 1; else c.logicalIdx = (c.logicalIdx || 0) + 1; }
      const f9on = window.__f9Enabled !== false && !!c.rec;
      const f9pre = f9on ? f9snap() : null;
      if (f9on) {
        if (window.__f9Prev !== undefined && window.__f9Prev !== f9pre.state) f9ev('state', { from: window.__f9Prev, to: f9pre.state });
        window.__f9Prev = f9pre.state;
        f9pre.dt = a[0];
      }
      const f9call = f9on ? window.__f9Calls++ : -1;
      const f9simAdv = f9on && f9pre.state === 'playing' && !f9pre.chest;
      const f9simStep = f9simAdv ? window.__f9SimSteps++ : null;
      if (c.rec && !drained && window.__stressHook) { try { window.__stressHook(g, idx); } catch (e) {} }
      const f9mid = f9on ? f9snap() : null;
      const t0 = c.rec ? performance.now() : 0;
      const r = ou(...a);
      if (c.rec && window.__stressPostHook) { try { window.__stressPostHook(g, idx); } catch (e) {} }
      if (f9on) {
        const q = f9snap();
        window.__f9Updates.push({
          call: f9call, harnessStep: idx, drained: drained, dt: a[0], state: f9pre.state, paused: f9pre.state === 'paused',
          chest: f9pre.chest, simAdvanced: f9simAdv, simStep: f9simStep,
          pre: { shakeX: f9pre.shakeX, shakeY: f9pre.shakeY, trauma: f9pre.trauma, camX: f9pre.camX, camY: f9pre.camY, px: f9pre.px, py: f9pre.py, hitStop: f9pre.hitStop, time: f9pre.time, timeScale: f9pre.timeScale, rng: f9pre.rng, draws: f9pre.draws },
          hookDraws: f9mid.draws - f9pre.draws, updDraws: q.draws - f9mid.draws,
          post: { shakeX: q.shakeX, shakeY: q.shakeY, trauma: q.trauma, camX: q.camX, camY: q.camY, px: q.px, py: q.py, hitStop: q.hitStop, rng: q.rng, draws: q.draws },
          stateAfter: q.state,
        });
        window.__f9Calls = f9call + 1;
      }
      if (c.rec) {
        const tEnd = performance.now();
        c.updates.push(tEnd - t0);
        if (c.firstUpdT === null) c.firstUpdT = t0;
        c.lastUpdT = tEnd;
        if (g.hitStop > 0) c.hitStopSteps++;
        c.stateCounts[g.state] = (c.stateCounts[g.state] || 0) + 1;
        if (g.sideSwords.length > c.maxSide) c.maxSide = g.sideSwords.length;
      }
      return r;
    };
    return 'ok';
  };
  window.__measureRefresh = () => new Promise((res) => {
    const deltas = []; let last = null; let n = 0;
    const loop = (ts) => {
      if (last !== null) deltas.push(ts - last);
      last = ts;
      if (++n < 150) requestAnimationFrame(loop);
      else {
        deltas.sort((a, b) => a - b);
        const med = deltas[Math.floor(deltas.length / 2)] || null;
        res(med ? Math.round(1000 / med) : null);
      }
    };
    requestAnimationFrame(loop);
  });
  window.__setupExtreme = () => {
    const g = SB.getGame(); let mode = 'battle';
    try { g.mode = 'outlands'; g.reset(); mode = 'outlands'; } catch (e) { try { g.mode = 'battle'; g.reset(); } catch (e2) {} }
    try { g.triT = 99999; } catch (e) {}
    try { if (g.buffs) g.buffs.twin = 8; } catch (e) {}
    try { SB.spawnPack(25); } catch (e) {}
    try { g.spawnEnemy('boss_gargoyle', g.px + 300, g.py + 80); } catch (e) {}
    let aimErr = null, blinkErr = null;
    try { window.__aimNearest(); } catch (e) { aimErr = String(e); }
    try { g.blink(); } catch (e) { blinkErr = String(e); } // swords out during the probe burst (sim frozen while probing)
    return { mode: mode, enemies: g.enemies.length, sideSwordsAfterBlink: g.sideSwords.length, swState: g.sw ? g.sw.state : null, aimErr, blinkErr };
  };
  window.__forceDrawProbe = (n) => {
    const g = SB.getGame(); const R = window.__findRenderer(); const inp = window.__sbInput;
    if (!g || !R) return { error: 'no game/renderer' };
    // Throw immediately before the burst (same task): side swords live ~0.4s
    // of sim time, so any sleep between throw and probe lets them expire.
    try { window.__aimNearest(); } catch (e) {}
    let chestClosedInProbe = false;
    try { if (g.chestPick) { g.chooseChest(window.__chestChoiceFor(g.chestPick)); chestClosedInProbe = !g.chestPick; } } catch (e) {}
    try { g.blink(); } catch (e) {}
    const durs = []; let errs = 0;
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      try { R.draw(g, inp, 1); } catch (e) { errs++; continue; }
      durs.push(performance.now() - t0);
    }
    return { durations: durs, errors: errs, enemies: g.enemies.length, particles: g.particles.length, sideSwords: g.sideSwords.length, chestClosedInProbe };
  };
  window.__aimNearest = () => {
    const g = SB.getGame(); const inp = window.__sbInput;
    if (!g || !inp || !g.enemies.length) return;
    let best = null, bd = Infinity;
    for (const e of g.enemies) { const dx = e.x - g.px, dy = e.y - g.py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = e; } }
    if (!best) return;
    const cv = document.querySelector('canvas'); if (!cv) return;
    inp.mouseX = ((best.x - g.camX) / g.viewW) * cv.clientWidth;
    inp.mouseY = ((best.y - g.camY) / g.viewH) * cv.clientHeight;
    inp.usingMouse = true; inp.hasAim = true;
  };
  // Mission F2: deterministic chest automation. Opening a chest sets
  // timeScale=0 (engine), so the App loop stops calling game.update() and
  // the pre-update stress hook can NEVER run to close the modal — the
  // Mission F physical-run deadlock (only a human click resumed play).
  // This 25ms in-page watcher instead detects chestPick, picks via the
  // SAME engine entry the overlay button calls (App onPick ->
  // game.chooseChest(i)), verifies closure, and records the event. The
  // sim is frozen while a modal is open, so detection latency consumes
  // no sim steps and no sim RNG (draws/music run on separate streams):
  // wall-clock jitter cannot desync baseline vs interpolation. The
  // choice rule is a fixed preference list, identical in both modes.
  window.__chestEvents = [];
  window.__chestWatchOn = false;
  window.__chestChoiceFor = (cp) => {
    if (!cp || !cp.options || !cp.options.length) return -1; // keep-current close
    const PREF = ['might', 'crit', 'atkSpd', 'twin', 'returnThrow', 'throwSpeed', 'siphon', 'chain', 'rift', 'venom', 'bounty', 'fortitude', 'reach', 'armor', 'swiftness', 'thorns', 'aura', 'flameGround'];
    for (const id of PREF) { const i = cp.options.indexOf(id); if (i >= 0) return i; }
    return 0;
  };
  window.__chestWatchStart = () => {
    if (window.__chestWatchOn) return 'already-on';
    window.__chestWatchOn = true;
    const tick = () => {
      if (!window.__chestWatchOn) return;
      try {
        const g = SB.getGame();
        if (g && g.chestPick) {
          const ev = { detectedAtMs: Math.round(performance.now()), stepAtDetection: window.__cap ? (window.__cap.logicalIdx || 0) : null, kind: g.chestPick.kind, tier: g.chestPick.tier || 0, options: g.chestPick.options.slice(), choiceIndex: null, choiceId: null, attempts: 0, closedVerified: false, closedAtMs: null, timeScaleAfter: null, error: null };
          for (let a = 1; a <= 3 && g.chestPick; a++) {
            ev.choiceIndex = window.__chestChoiceFor(g.chestPick);
            ev.choiceId = ev.choiceIndex >= 0 ? (g.chestPick.options[ev.choiceIndex] ?? null) : null;
            ev.attempts = a;
            try { g.chooseChest(ev.choiceIndex); } catch (e) { ev.error = String(e); }
          }
          ev.closedAtMs = Math.round(performance.now());
          ev.closedVerified = !g.chestPick;
          ev.timeScaleAfter = g.timeScale;
          window.__chestEvents.push(ev);
        }
      } catch (e) { try { window.__chestEvents.push({ error: String(e), detectedAtMs: Math.round(performance.now()) }); } catch (e2) {} }
      window.__chestWatchTimer = setTimeout(tick, 25);
    };
    window.__chestWatchTimer = setTimeout(tick, 25);
    return 'started';
  };
  window.__chestWatchStop = () => {
    window.__chestWatchOn = false;
    if (window.__chestWatchTimer) clearTimeout(window.__chestWatchTimer);
    return window.__chestEvents;
  };
  // F7: explicit viewport/canvas/camera/input record. A value that cannot be read is null,
  // with a matching availability flag. Numbers are kept at full precision (no rounding).
  window.__layoutSnap = (idx) => {
    const g = SB.getGame() || null;
    const inp = window.__sbInput || null;
    const cv = document.querySelector('canvas');
    const vv = window.visualViewport || null;
    const r = cv ? cv.getBoundingClientRect() : null;
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    return {
      step: idx === undefined ? null : idx,
      innerWidth: num(window.innerWidth), innerHeight: num(window.innerHeight),
      visualViewport: vv ? { width: num(vv.width), height: num(vv.height), scale: num(vv.scale), offsetLeft: num(vv.offsetLeft), offsetTop: num(vv.offsetTop) } : null,
      visualViewportAvailable: !!vv,
      devicePixelRatio: num(window.devicePixelRatio),
      canvasRect: r ? { x: num(r.x), y: num(r.y), width: num(r.width), height: num(r.height) } : null,
      canvasAvailable: !!cv,
      canvasBacking: cv ? { width: num(cv.width), height: num(cv.height) } : null,
      canvasClientWidth: cv ? num(cv.clientWidth) : null, canvasClientHeight: cv ? num(cv.clientHeight) : null,
      appScale: inp && typeof inp.scale === 'number' ? num(inp.scale) : null,
      inputAvailable: !!inp,
      simViewW: g ? num(g.viewW) : null, simViewH: g ? num(g.viewH) : null,
      gameAvailable: !!g,
      camX: g ? num(g.camX) : null, camY: g ? num(g.camY) : null,
      shakeX: g ? num(g.shakeX) : null, shakeY: g ? num(g.shakeY) : null,
      mouseX: inp ? num(inp.mouseX) : null, mouseY: inp ? num(inp.mouseY) : null,
      usingMouse: inp ? !!inp.usingMouse : null, hasAim: inp ? !!inp.hasAim : null,
      moveX: inp ? num(inp.moveX) : null, moveY: inp ? num(inp.moveY) : null,
    };
  };
  window.__stressSnap = (idx) => {
    const g = SB.getGame();
    const r3 = (v) => Math.round(v * 1000) / 1000;
    let bossHp = null, hpSum = 0;
    for (const e of g.enemies) { hpSum += e.hp; if (e.kind && e.kind.startsWith('boss')) bossHp = e.hp; }
    let portalNeed = null;
    try { portalNeed = g.portalKillsNeed(); } catch (e) {}
    return {
      step: idx, time: +g.time.toFixed(3), kills: g.kills, score: Math.floor(g.score), wave: g.wave, hp: g.hp,
      portalKills: g.portalKills ?? null, portalNeed,
      px: r3(g.px), py: r3(g.py), bossHp, enemyHpSum: hpSum, enemies: g.enemies.length,
      buffs: { twin: g.buffs?.twin || 0, crit: g.buffs?.crit || 0, atkSpd: g.buffs?.atkSpd || 0, might: g.buffs?.might || 0, returnThrow: g.buffs?.returnThrow || 0 },
      triActive: g.triT > 0, sideSwords: g.sideSwords.length, sw: g.sw ? g.sw.state : null,
      shards: g.shards.length, particles: g.particles.length,
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null,
      state: g.state, chestOpen: !!g.chestPick, timeScale: g.timeScale,
      credits: g.credits ?? null, chestsRemaining: g.chests ? g.chests.length : null,
      buffsFull: { ...g.buffs },
      chestEventsSoFar: window.__chestEvents ? window.__chestEvents.length : 0,
      layout: window.__layoutSnap(idx),
    };
  };
  // Mission F3 input isolation: during the scenario the simulation must receive
  // ONLY harness-driven input. Real pointer/mouse/touch/key events reach the game
  // through window listeners (input.ts) and change aim (engine updatePlayer reads
  // input.mouseX/usingMouse every step), so a physical mouse twitch or key press
  // alters gameplay. Block them at window capture and reset input state so every
  // run starts from the same input state. Harness drives keys/aim directly.
  window.__inputIsolate = () => {
    if (window.__inputIsolated) return 'already';
    window.__inputIsolated = true;
    window.__inputBlockedCount = {};
    const block = (e) => { window.__inputBlockedCount[e.type] = (window.__inputBlockedCount[e.type] || 0) + 1; e.stopImmediatePropagation(); };
    for (const t of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'mousemove', 'mousedown', 'mouseup', 'click', 'keydown', 'keyup', 'touchstart', 'touchmove', 'touchend', 'wheel']) {
      window.addEventListener(t, block, true);
    }
    const inp = window.__sbInput;
    if (inp) {
      inp.keys.clear();
      inp.usingMouse = false; inp.hasAim = false; inp.isTouch = false;
      inp.mouseX = 0; inp.mouseY = 0; inp.moveX = 0; inp.moveY = 0;
    }
    return 'ok';
  };
  window.__runStressSetup = (endStep) => {
    window.__inputIsolate();
    window.__stress = { throws: 0, teleports: 0, blinkCalls: 0, slashCalls: 0, prevSw: null, prevX: 0, prevY: 0, cps: [], deaths: 0, prevState: 'playing', modalOpenSteps: 0, chestEventsSeen: 0, chestResumes: [], modalBase: null, modalDrainedRestored: 0 };
    window.__chestEvents = [];
    window.__stress.layoutSetup = window.__layoutSnap(null);
    try { window.__chestWatchStart(); } catch (e) {}
    window.__stressEnd = endStep;
    window.__stressDone = false;
    // Wall-clock boot/menu frames accumulate g.time (update() adds dt before the
    // state check); zero it so the scenario's time base is identical across modes.
    SB.getGame().time = 0;
    // Mission F2 drained-step neutralization: when a chest opens mid-frame,
    // the App loop may run additional fx-only updates in the SAME frame
    // (accumulator remainder >= STEP). Each drained update still advances
    // g.time, consumes 2 sim-RNG draws (shakeX/shakeY roll before the
    // chestPick early-return), steps the smoothed camera (aim depends on
    // it), and decays fx timers — a count set by wall-clock frame grouping,
    // not by sim steps, desyncing baseline/interp by 2 RNG draws per drained
    // step. Snapshot the sim-visible scalars at the end of the opening
    // update and restore them after each drained step so drained steps are
    // no-ops identically in both modes. Residual (documented): fx particle
    // aging during drained steps — cosmetic only, never compared. The count
    // is recorded (modalDrainedRestored) so the effect size stays visible.
    window.__stressPostHook = (g, idx) => {
      const st = window.__stress;
      if (!st) return;
      void idx;
      if (!g.chestPick) { st.modalBase = null; return; }
      // Cosmetic fx arrays are part of the sim: engine canSpawn() gates spawns on
      // particles.length (MAX_PARTICLES) and spawn budget, so drained aging of
      // particles would change later spawn decisions. Snapshot/restore them too.
      const FX = ['particles', 'rings', 'bolts', 'texts', 'blinkGhosts'];
      const snapFx = () => { const o = {}; for (const k of FX) o[k] = (g[k] || []).map((e) => ({ ...e })); o.spawnBudget = g.spawnBudget; return o; };
      if (!st.modalBase) {
        st.modalBase = { rng: window.__rngGet ? window.__rngGet() : null, draws: window.__rngDraws ? window.__rngDraws() : null, time: g.time, camX: g.camX, camY: g.camY, trauma: g.trauma, shakeX: g.shakeX, shakeY: g.shakeY, flash: g.flash, hurtFlash: g.hurtFlash, vignettePulse: g.vignettePulse, siphonTextT: g.siphonTextT, fx: snapFx() };
        return;
      }
      const b = st.modalBase;
      if (b.rng !== null && window.__rngSet) window.__rngSet(b.rng);
      if (b.draws !== null && window.__rngRewind) window.__rngRewind(b.draws);
      g.time = b.time; g.camX = b.camX; g.camY = b.camY;
      g.trauma = b.trauma; g.shakeX = b.shakeX; g.shakeY = b.shakeY;
      g.flash = b.flash; g.hurtFlash = b.hurtFlash; g.vignettePulse = b.vignettePulse; g.siphonTextT = b.siphonTextT;
      for (const k of FX) { const arr = g[k]; arr.length = 0; for (const e of b.fx[k]) arr.push({ ...e }); }
      g.spawnBudget = b.fx.spawnBudget;
      st.modalDrainedRestored++;
    };
    window.__stressHook = (g, idx) => {
      const st = window.__stress; const c = window.__cap;
      const cmdT0 = st.throws, cmdB0 = st.blinkCalls, cmdS0 = st.slashCalls;
      // player protection only — spawns/waves/director untouched (Mission E pin over-suppressed)
      if (g.iframes < 5) g.iframes = 5;
      if (g.hp < g.maxHp) g.hp = g.maxHp;
      const swNow = g.sw && g.sw.state;
      if (st.prevSw === 'held' && swNow !== 'held') st.throws++;
      st.prevSw = swNow;
      const dx = g.px - st.prevX, dy = g.py - st.prevY;
      if (idx > 0 && dx * dx + dy * dy > 120 * 120) st.teleports++;
      st.prevX = g.px; st.prevY = g.py;
      // Mission F2: chest-modal / death / resume bookkeeping. Runs only on
      // real update calls; while a modal is open updates halt entirely —
      // the watcher closes it within ~25ms wall, consuming no sim steps.
      if (g.chestPick) st.modalOpenSteps++;
      if (g.state === 'over' && st.prevState !== 'over') st.deaths++;
      st.prevState = g.state;
      const evs = window.__chestEvents || [];
      if (evs.length > st.chestEventsSeen) {
        for (let i = st.chestEventsSeen; i < evs.length; i++) {
          st.chestResumes.push({ step: evs[i].stepAtDetection, kind: evs[i].kind, throwsAtResume: st.throws, teleportsAtResume: st.teleports, verified: false, exemptNoSteps: (evs[i].stepAtDetection ?? 0) >= window.__stressEnd - 18 });
        }
        st.chestEventsSeen = evs.length;
      }
      for (const r of st.chestResumes) {
        if (!r.verified && (st.throws > r.throwsAtResume || st.teleports > r.teleportsAtResume)) r.verified = true;
      }
      const inp = window.__sbInput;
      if (inp) {
        const want = ['d', 'w', 'a', 's'][Math.floor(idx / 60) % 4];
        for (const k of ['d', 'w', 'a', 's']) { if (k === want) inp.keys.add(k); else inp.keys.delete(k); }
        // Step-exact movement: sample() (per-rAF) derives moveX/moveY from keys
        // at frame start, so key-only changes would apply ±1 step late depending
        // on how steps group into frames on a real clock (cp1 drift, rehearsal).
        // Setting the vector directly makes every step read hook-current values.
        inp.moveX = want === 'd' ? 1 : want === 'a' ? -1 : 0;
        inp.moveY = want === 's' ? 1 : want === 'w' ? -1 : 0;
      }
      if (idx % 9 === 0) { window.__aimNearest(); try { g.blink(); st.blinkCalls++; } catch (e) {} }
      if (idx % 12 === 6 && g.sw && g.sw.state === 'held') { window.__aimNearest(); try { g.slash(); st.slashCalls++; } catch (e) {} }
      if (idx % 60 === 30 && g.enemies.length < 10) { try { SB.spawnPack(8); } catch (e) {} }
      // F7 command trace: one record per logical step, after this step's driver commands and before its update.
      if (idx >= 0) {
        const inpNow = window.__sbInput;
        if (inpNow && window.__f7AlterStep === idx) inpNow.mouseX += 1e-6; // test-only injection (undefined in real runs)
        if (!st.cmd) st.cmd = [];
        const chestOpenNow = !!g.chestPick;
        st.cmd.push({
          idx,
          moveX: inpNow ? inpNow.moveX : null, moveY: inpNow ? inpNow.moveY : null,
          mouseX: inpNow ? inpNow.mouseX : null, mouseY: inpNow ? inpNow.mouseY : null,
          blink: st.blinkCalls > cmdB0, slash: st.slashCalls > cmdS0,
          throwEv: st.throws > cmdT0,
          chestPickOpen: chestOpenNow,
          chestChoiceIdx: chestOpenNow ? window.__chestChoiceFor(g.chestPick) : null,
          chestEventCount: (window.__chestEvents || []).length,
          chestLastOptions: (window.__chestEvents && window.__chestEvents.length) ? (window.__chestEvents[window.__chestEvents.length - 1].options || null) : null,
          chestLastChoiceId: (window.__chestEvents && window.__chestEvents.length) ? (window.__chestEvents[window.__chestEvents.length - 1].choiceId ?? null) : null,
          px: g.px, py: g.py, camX: g.camX, camY: g.camY,
          layout: window.__layoutSnap(idx),
        });
      }
      if (idx > 0 && idx % 60 === 0 && idx < window.__stressEnd) st.cps.push(window.__stressSnap(idx));
      if (idx >= window.__stressEnd) {
        if (!st.cps.length || st.cps[st.cps.length - 1].step !== idx) st.cps.push(window.__stressSnap(idx));
        st.layoutFinal = window.__layoutSnap(idx);
        c.rec = false;
        window.__stressDone = true;
      }
    };
  };
  window.__rafRec = { on: false, deltas: [], last: 0 };
  window.__rafRecStart = () => {
    const r = window.__rafRec; r.on = true; r.deltas = []; r.last = performance.now();
    const tick = (ts) => { if (!r.on) return; r.deltas.push(ts - r.last); r.last = ts; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  window.__rafRecStop = () => { const r = window.__rafRec; r.on = false; return r.deltas; };
`;

async function probeHardware(page) {
  return page.evaluate(async () => {
    const info = {
      userAgent: navigator.userAgent, platform: navigator.platform,
      hardwareConcurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory ?? null,
      screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight },
      devicePixelRatio: window.devicePixelRatio,
      inner: { width: window.innerWidth, height: window.innerHeight },
      webglRenderer: null, webglVendor: null, webglVersion: null, webgpu: null,
      canvasCss: null, canvasBacking: null,
    };
    try {
      const cv = document.querySelector('canvas');
      if (cv) {
        info.canvasBacking = { width: cv.width, height: cv.height };
        info.canvasCss = { width: cv.clientWidth, height: cv.clientHeight };
      }
      const glc = document.createElement('canvas');
      const gl = glc.getContext('webgl2') || glc.getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        info.webglRenderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        info.webglVendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null;
        info.webglVersion = gl.getParameter(gl.VERSION);
      } else info.webglRenderer = 'unavailable: no WebGL context';
    } catch (e) { info.webglError = String(e); }
    try {
      if (navigator.gpu) {
        const adapter = await Promise.race([
          navigator.gpu.requestAdapter(),
          new Promise((r) => setTimeout(() => r(null), 3000)),
        ]);
        const ai = adapter ? await adapter.requestAdapterInfo() : null;
        info.webgpu = ai ? { vendor: ai.vendor, architecture: ai.architecture, device: ai.device, description: ai.description } : 'unavailable: no adapter';
      } else info.webgpu = 'unavailable: navigator.gpu absent';
    } catch (e) { info.webgpu = `unavailable: ${e}`; }
    return info;
  });
}

const isVirtualRenderer = (s) => /SwiftShader|llvmpipe|software|Basic Render/i.test(String(s || ''));

// --------------------------------------------------------------- scenario run
async function runOnce(label, query) {
  const out = { label, query, startedAt: new Date().toISOString(), errors: [], unavailable: {} };
  const ctxOpts = physicalCandidate ? {} : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };
  const ctx = await browser.newContext(ctxOpts);
  await ctx.addInitScript(SEED_SHIM);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => out.errors.push(`pageerror: ${e.message}`));
  const cdp = await ctx.newCDPSession(page);
  try {
    await page.goto(`http://127.0.0.1:8080/StormBlade/${query}`, { waitUntil: 'domcontentloaded' });
    // INSTRUMENT must be injected BEFORE __measureRefresh exists to call —
    // Mission E measured first (undefined -> null in JSON while the gate
    // probe, which injected first, correctly saw ~145Hz).
    await page.evaluate(INSTRUMENT);
    out.refreshHz = await page.evaluate(() => window.__measureRefresh()).catch(() => null);
    out.hardware = await probeHardware(page);

    await page.keyboard.press('Escape'); await sleep(350); await page.keyboard.press('Escape');
    await page.waitForSelector('button[aria-label="settings"]', { timeout: 20000 });
    await page.locator('button:has-text("BATTLE MODE")').first().click();
    await page.locator('button:has-text("Play —")').first().click();
    await page.locator('button[aria-label="pause"]').waitFor({ state: 'visible', timeout: 15000 });
    await sleep(300);
    await page.evaluate(fs.readFileSync('gfx-audit/sb-harness.js', 'utf8'));
    const inst = await page.evaluate(() => window.__instrument());
    if (inst !== 'ok') throw new Error(`instrumentation: ${inst}`);
    // Mission F11 (opt-in, SB_F11=1, default OFF): page-side latch/sword/RNG attribution trace.
    // Passive wrappers only (no RNG draws, no scheduling). Physical pages expose no __rngGet/logicalIdx,
    // so rng state and logical step are recorded as null for this path.
    if (process.env.SB_F11 === '1') { const f11src = fs.readFileSync('gfx-audit/f11/f11-trace.js', 'utf8'); const f11r = await page.evaluate((src) => (0, eval)(src), f11src); if (f11r !== 'ok') throw new Error('f11 install: ' + f11r); }
    // Deterministic Outlands setup moved into the atomic stress-start evaluate
    // below (after Tracing.start): reseed → reset → buffs → spawns → hook+rec
    // in ONE page task, so no uncounted sim steps or RNG consumption can creep
    // in between setup and step 0 (Mission E/F rehearsal divergence cause).

    await cdp.send('Performance.enable');
    const m0 = await cdp.send('Performance.getMetrics');
    const pick = (arr, names) => Object.fromEntries(arr.filter((m) => names.includes(m.name)).map((m) => [m.name, m.value]));
    const NAMES = ['JSHeapUsedSize', 'TaskDuration', 'ScriptDuration'];

    const traceEvents = [];
    cdp.on('Tracing.dataCollected', (ev) => { if (ev.value) traceEvents.push(...ev.value); });
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,v8,v8.execute,blink,blink.user_timing,cc,disabled-by-default-devtools.timeline',
      options: 'sampling-frequency=10000',
      transferMode: 'ReportEvents',
    });
    // Deterministic step-indexed stress driver (Mission F): actions fire
    // inside the update wrapper at fixed step counts, so both modes execute
    // the identical step/action sequence regardless of wall-clock pacing.
    const t0 = Date.now();
    out.scenarioSetup = await page.evaluate(([seed, steps]) => {
      const g = SB.getGame();
      if (window.__reseed) window.__reseed(seed);
      let modeNow = null, setupErr = null;
      try { g.mode = 'outlands'; g.reset(); modeNow = g.mode; } catch (e) { setupErr = String(e); }
      try { g.triT = 99999; } catch (e) {}
      try {
        g.buffs.twin = 8; g.buffs.crit = 4; g.buffs.atkSpd = 5;
        g.buffs.might = 4; g.buffs.returnThrow = 8; g.buffs.throwSpeed = 8;
      } catch (e) {}
      try { SB.spawnPack(12); } catch (e) {}
      try { g.spawnEnemy('boss_gargoyle', g.px + 320, g.py); } catch (e) {}
      const info = {
        modeNow, setupErr, enemies: g.enemies.length,
        buffs: { twin: g.buffs?.twin || 0, crit: g.buffs?.crit || 0, atkSpd: g.buffs?.atkSpd || 0, might: g.buffs?.might || 0, returnThrow: g.buffs?.returnThrow || 0 },
        triActive: g.triT > 0, wave: g.wave, time: g.time,
      };
      window.__runStressSetup(steps);
      window.__rafRecStart();
      window.__cap.rec = true;
      return info;
    }, [SEED, STEPS]);
    let stressDone = false;
    const automationFailures = [];
    let lastStepSeen = -1, lastStepProgressAt = Date.now();
    while (!stressDone && Date.now() - t0 < 240000) {
      await sleep(300);
      const poll = await page.evaluate(() => {
        let steps = null, chestOpen = null;
        try { steps = window.__cap ? window.__cap.updates.length : null; } catch (e) {}
        try { const g = SB.getGame(); chestOpen = g ? !!g.chestPick : null; } catch (e) {}
        return { done: !!window.__stressDone, steps, chestOpen };
      }).catch(() => ({ done: false, steps: null, chestOpen: null }));
      stressDone = poll.done;
      if (poll.steps !== null && poll.steps !== lastStepSeen) { lastStepSeen = poll.steps; lastStepProgressAt = Date.now(); }
      // Mission F2 stall watchdog: no sim-step progress for >20s wall while
      // incomplete = automation failure (the chest watcher closes any modal
      // within ~25ms, freezing zero sim steps). Never silently wait: the
      // run is marked invalid via automationFailures and C8 fails.
      if (!stressDone && Date.now() - lastStepProgressAt > 20000 && lastStepSeen >= 0) {
        automationFailures.push(`no sim-step progress for >20s at step ${lastStepSeen} (chestOpen=${poll.chestOpen}) — run invalid`);
        break;
      }
    }
    if (!stressDone) out.unavailable.stress = 'stress driver did not reach target steps within 240s wall (very slow environment); partial data collected';
    out.automationFailures = automationFailures;
    // Mission F3: real input events that were blocked during the scenario (should be 0 on an unattended run;
    // any count means a human/OS input reached the page and the run is NOT input-equivalent by construction)
    out.inputBlocked = await page.evaluate(() => window.__inputBlockedCount || {}).catch(() => null);
    // Mission F9: per-update trace + blur/focus/visibility/state events (collected before the extreme probe)
    out.f9 = await page.evaluate(() => ({ enabled: window.__f9Enabled !== false, updates: window.__f9Updates || [], events: window.__f9Events || [], calls: window.__f9Calls || 0 })).catch(() => null);
    const scenarioMs = Date.now() - t0;
    // Capture the true end-of-scenario state BEFORE the extreme-probe reset
    // (collect-time finalState would otherwise read the post-reset game).
    await page.evaluate(() => { try { window.__finalSnap = window.__stressSnap(window.__stressEnd); } catch (e) { window.__finalSnap = null; } }).catch(() => {});

    // ---- extreme-scene forced-draw probe (per-draw cost; rec off so the
    // scenario interval stats stay clean). Still under tracing so raster
    // evidence for these draws is captured too.
    await page.evaluate(() => { window.__cap.rec = false; });
    out.extremeSetup = await page.evaluate(() => window.__setupExtreme()).catch((e) => ({ error: String(e) }));
    await sleep(50); // brief settle only — the throw happens inside the probe (see __forceDrawProbe)
    const probe = await page.evaluate((n) => window.__forceDrawProbe(n), PROBE_DRAWS).catch((e) => ({ error: String(e) }));
    if (probe && probe.durations) {
      const d = probe.durations;
      out.forceProbe = {
        draws: d.length, errors: probe.errors || 0,
        mean: mean(d), p50: pct(d, 0.5), p95: pct(d, 0.95), p99: pct(d, 0.99),
        max: d.length ? +Math.max(...d).toFixed(3) : null,
        scene: { enemies: probe.enemies, particles: probe.particles, sideSwords: probe.sideSwords, chestClosedInProbe: probe.chestClosedInProbe ?? null },
      };
    } else {
      out.forceProbe = null;
      out.unavailable.forceProbe = `forced-draw probe failed: ${probe?.error || 'unknown'}`;
    }

    const traceDone = new Promise((res) => cdp.once('Tracing.tracingComplete', res));
    await cdp.send('Tracing.end');
    await traceDone;
    const m1 = await cdp.send('Performance.getMetrics');

    const cap = await page.evaluate(() => {
      const c = window.__cap;
      const g = SB.getGame();
      const st = window.__stress || {};
      return {
        draws: c.draws, updates: c.updates,
        finalState: window.__finalSnap || (g ? { score: Math.floor(g.score), kills: g.kills, wave: g.wave, hp: g.hp, time: +g.time.toFixed(2), enemies: g.enemies.length } : null),
        longtasks: window.__longtasks || [],
        hitStopSteps: c.hitStopSteps || 0,
        stateCounts: c.stateCounts || {},
        maxSide: c.maxSide || 0,
        stress: { throws: st.throws || 0, teleports: st.teleports || 0, blinkCalls: st.blinkCalls || 0, slashCalls: st.slashCalls || 0, checkpoints: st.cps || [], deaths: st.deaths || 0, modalOpenSteps: st.modalOpenSteps || 0, chestResumes: st.chestResumes || [], modalDrainedRestored: st.modalDrainedRestored || 0, commandTrace: st.cmd || [], layoutSetup: st.layoutSetup || null, layoutFinal: st.layoutFinal || null },
        rafDeltas: window.__rafRecStop ? window.__rafRecStop() : [],
        firstUpdT: c.firstUpdT ?? null, lastUpdT: c.lastUpdT ?? null,
        logicalIdx: c.logicalIdx || 0, drained: c.drained || 0,
        chestEvents: window.__chestWatchStop ? window.__chestWatchStop() : (window.__chestEvents || []),
      };
    });
    const iv = [];
    for (let i = 1; i < cap.draws.length; i++) iv.push(cap.draws[i].t - cap.draws[i - 1].t);
    const dur = cap.draws.map((d) => d.dur);
    const sec = scenarioMs / 1000;
    const hz = out.refreshHz;
    const budgetMs = hz ? 1000 / hz : null;
    const misses = budgetMs ? iv.filter((v) => v > budgetMs * 1.5).length : null;
    out.timings = {
      scenarioMs,
      steps: cap.updates.length,
      simSteps: cap.logicalIdx || 0,
      drainedFxUpdates: cap.drained || 0,
      stepsPerSec: +(cap.updates.length / sec).toFixed(1),
      stepsPerSecRawWall: +(cap.updates.length / sec).toFixed(1),
      stepsPerSecActive: (cap.firstUpdT !== null && cap.lastUpdT !== null && cap.lastUpdT > cap.firstUpdT) ? +(cap.updates.length / ((cap.lastUpdT - cap.firstUpdT) / 1000)).toFixed(1) : null,
      firstToLastStepMs: (cap.firstUpdT !== null && cap.lastUpdT !== null) ? Math.round(cap.lastUpdT - cap.firstUpdT) : null,
      drawInvocations: cap.draws.length,
      drawInvocationsPerSec: +(cap.draws.length / sec).toFixed(1),
      drawIntervalMs: { p50: pct(iv, 0.5), p95: pct(iv, 0.95), p99: pct(iv, 0.99), max: iv.length ? +Math.max(...iv).toFixed(3) : null },
      drawDurationMs: { mean: mean(dur), p50: pct(dur, 0.5), p95: pct(dur, 0.95), p99: pct(dur, 0.99), max: dur.length ? +Math.max(...dur).toFixed(3) : null },
      updateDurationMs: { mean: mean(cap.updates), p95: pct(cap.updates, 0.95), p99: pct(cap.updates, 0.99) },
      intervalMissesOver1_5Budget: misses,
      intervalMissPct: misses !== null && iv.length ? +(100 * misses / iv.length).toFixed(2) : null,
    };
    if (misses === null) out.unavailable.intervalMisses = 'display refresh not measured, so no vsync budget exists to compare against';
    // Mission F2: chest-modal windows freeze the sim (timeScale=0). Baseline
    // draws halt (paint gate: not stepped); interpolation keeps drawing
    // every rAF (interpDraw gate) — modal wall-time contaminates raw draw
    // intervals DIFFERENTIALLY (Mission F: seconds of human think time;
    // now ~25ms watcher latency). Report modal-excluded interval stats and
    // per-mode draws inside modal windows alongside the raw figures.
    const chestEvents = cap.chestEvents || [];
    const modalWindows = chestEvents.filter((e) => e && e.detectedAtMs !== null && e.closedAtMs !== null && e.closedAtMs !== undefined).map((e) => [e.detectedAtMs, e.closedAtMs]);
    const inModal = (t) => modalWindows.some(([a, b]) => t >= a && t <= b);
    const ivExcl = [];
    let drawsInModal = 0;
    for (let i2 = 1; i2 < cap.draws.length; i2++) {
      if (inModal(cap.draws[i2].t)) drawsInModal++;
      else if (!inModal(cap.draws[i2 - 1].t)) ivExcl.push(cap.draws[i2].t - cap.draws[i2 - 1].t);
    }
    out.timings.drawIntervalMsExclModal = { p50: pct(ivExcl, 0.5), p95: pct(ivExcl, 0.95), p99: pct(ivExcl, 0.99), max: ivExcl.length ? +Math.max(...ivExcl).toFixed(3) : null, intervalsUsed: ivExcl.length, intervalsExcluded: iv.length - ivExcl.length };
    out.timings.drawsDuringChestModal = drawsInModal;
    out.automation = {
      chestEvents,
      chestEventCount: chestEvents.length,
      scenarioChestEvents: chestEvents.filter((e) => e && (e.stepAtDetection ?? Infinity) < STEPS).length,
      probeWindowChestEvents: chestEvents.filter((e) => e && (e.stepAtDetection ?? Infinity) >= STEPS).length,
      modalTotalMs: modalWindows.reduce((acc, [a, b]) => acc + (b - a), 0),
      allClosedVerified: chestEvents.length ? chestEvents.every((e) => e && e.closedVerified) : true,
      failures: out.automationFailures || [],
    };
    if (chestEvents.some((e) => e && !e.closedVerified)) out.automation.failures.push('a chest modal was detected but NOT verified closed (see chestEvents)');
    const ltDurs = cap.longtasks.map((e) => (typeof e === 'object' ? e.d : e));
    const ltEntries = cap.longtasks.filter((e) => typeof e === 'object');
    out.longtasks = {
      count: cap.longtasks.length,
      maxMs: ltDurs.length ? Math.max(...ltDurs) : null,
      sumMs: ltDurs.reduce((a, b) => a + b, 0),
      entries: ltEntries,
    };
    out.finalState = cap.finalState;
    out.stress = { ...cap.stress, maxSide: cap.maxSide, hitStopSteps: cap.hitStopSteps, stateCounts: cap.stateCounts };
    out.timings.hitStopFraction = cap.updates.length ? +(cap.hitStopSteps / cap.updates.length).toFixed(4) : null;
    const rd = (cap.rafDeltas || []).filter((v) => v > 0 && v < 1000);
    out.rafCadence = rd.length >= 10 ? {
      samples: rd.length,
      hzMedian: Math.round(1000 / rd.slice().sort((a, b) => a - b)[Math.floor(rd.length / 2)]),
      p95Ms: pct(rd, 0.95),
    } : null;
    if (!out.rafCadence) out.unavailable.rafCadence = 'concurrent rAF recorder collected <10 samples';
    // p99 correlation: do >30ms draw intervals overlap main-thread longtasks?
    let bigIv = 0, bigIvOverlap = 0;
    for (let i2 = 1; i2 < cap.draws.length; i2++) {
      const t1 = cap.draws[i2 - 1].t, t2 = cap.draws[i2].t;
      if (t2 - t1 > 30) {
        bigIv++;
        if (ltEntries.some((e) => e.s < t2 && e.s + e.d > t1)) bigIvOverlap++;
      }
    }
    out.p99Correlation = { intervalsOver30ms: bigIv, overlappingLongtask: bigIvOverlap, note: 'longtask overlap is correlational, not causal proof; draw timestamps and longtask startTimes share the performance clock' };

    const b0 = pick(m0.metrics, NAMES), b1 = pick(m1.metrics, NAMES);
    out.perfDelta = {
      heapDeltaMB: +(((b1.JSHeapUsedSize || 0) - (b0.JSHeapUsedSize || 0)) / 1048576).toFixed(2),
      scriptDeltaMs: +(((b1.ScriptDuration || 0) - (b0.ScriptDuration || 0)) * 1000).toFixed(1),
      taskDeltaMs: +(((b1.TaskDuration || 0) - (b0.TaskDuration || 0)) * 1000).toFixed(1),
    };

    let gpuEvents = 0, rasterEvents = 0, rasterDurMs = 0, submits = 0;
    for (const e of traceEvents) {
      const cat = e.cat || '';
      if (cat.includes('gpu')) gpuEvents++;
      if (e.name && /[Rr]aster/.test(e.name)) { rasterEvents++; if (e.dur) rasterDurMs += e.dur / 1000; }
      if (e.name && /SubmitCompositorFrame/.test(e.name)) submits++;
    }
    out.trace = { events: traceEvents.length, gpuCategoryEvents: gpuEvents, rasterEvents, rasterDurationMs: +rasterDurMs.toFixed(1), compositorSubmits: submits };
    if (gpuEvents === 0) out.unavailable.gpuCategoryEvents = 'no GPU-process categories in trace (capture limitation; raster evidence below still distinguishes hardware vs software)';
    if (rasterEvents === 0) out.unavailable.raster = 'no raster events captured by this trace category set';
    if (process.env.SB_KEEP_TRACE === '1') {
      const tf = `gfx-audit/trace-physical-${label}.json`;
      fs.writeFileSync(tf, JSON.stringify(traceEvents));
      out.traceFile = tf;
    }
    if (process.env.SB_F11 === '1') out.f11 = await page.evaluate(() => window.__f11 || null).catch((e) => ({ error: String(e) }));
    out.virtualRenderer = isVirtualRenderer(out.hardware?.webglRenderer);
    out.physicalGpuCaptured = physicalCandidate && !out.virtualRenderer;
    out.unavailable.inputToPhoton = 'not measurable from inside the page; requires external tooling (PresentMon/FrameView/high-speed camera)';
  } catch (e) {
    out.errors.push(e.stack || String(e));
  } finally {
    out.finishedAt = new Date().toISOString();
    await ctx.close().catch(() => {});
  }
  return out;
}

// ------------------------------------------------------------------ GPU gate
// Probe one page first; only spend scenario time on a real GPU.
let gateHardware = null, gateRefreshHz = null, gateVirtual = true;
{
  const ctx = await browser.newContext(physicalCandidate ? {} : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  try {
    await page.goto('http://127.0.0.1:8080/StormBlade/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(INSTRUMENT).catch(() => {});
    gateRefreshHz = await page.evaluate(() => window.__measureRefresh()).catch(() => null);
    gateHardware = await probeHardware(page);
    gateVirtual = isVirtualRenderer(gateHardware?.webglRenderer) || !gateHardware?.webglRenderer;
  } catch (e) {
    operationalErrors.push(`hardware probe failed: ${e}`);
  } finally {
    await ctx.close().catch(() => {});
  }
}
const gatePassed = (physicalCandidate && !gateVirtual && gateHardware && !operationalErrors.length) || REHEARSAL;
console.log(`[validate:physical] renderer="${gateHardware?.webglRenderer || 'unavailable'}" refresh=${gateRefreshHz ?? 'unavailable'}Hz gate=${gatePassed ? 'PASS' : 'FAIL'}`);

let base = null, interp = null, criteria = [];
if (gatePassed) {
  base = await runOnce('base', '');
  interp = await runOnce('interp', '?interp=1');
}

function evaluateCriteria(baseR, interpR, hz) {
  const list = [];
  const push = (id, label, status, detail) => list.push({ id, label, status, detail });
  const bT = baseR?.timings, iT = interpR?.timings;
  push('C1', 'Physical GPU renderer (not SwiftShader/software)',
    baseR?.physicalGpuCaptured && interpR?.physicalGpuCaptured ? 'PASS' : 'FAIL',
    `"${baseR?.hardware?.webglRenderer || 'unavailable'}"`);
  push('C2', 'Display refresh measured and ≥144 Hz native',
    hz === null ? 'UNAVAILABLE' : hz >= 144 ? 'PASS' : 'FAIL',
    hz === null ? 'rAF refresh measurement unavailable in this browser context' : `measured ~${hz} Hz`);
  // Mission F2 C3 audit: the Mission F predicate hid two conjuncts NOT in
  // its label/detail — errors==0 and stepsPerSec in [45,75] — and the rate
  // was WALL-clock based, so seconds frozen at a chest modal (human think
  // time) dragged a completed run below 45 and failed C3 while every
  // PRINTED value met its threshold. Thresholds unchanged; the rate is now
  // first-to-last update invocation (active stepping window; raw wall rate
  // retained in JSON), and the detail lists EVERY conjunct per mode. New
  // conjunct (chest automation closed every modal, zero failures)
  // STRENGTHENS C3: uninterrupted autonomous play is part of the claim.
  const chestOkOf = (r) => {
    const evs = (r?.automation?.chestEvents || []).filter((e) => e && (e.stepAtDetection ?? Infinity) < STEPS);
    return evs.every((e) => e.closedVerified) && !(r?.automation?.failures || []).length && !(r?.automationFailures || []).length;
  };
  const saneParts = (r) => ({
    noErrors: !!(r && !r.errors.length),
    stepsPerSecActiveInRange: !!((r?.timings?.stepsPerSecActive ?? r?.timings?.stepsPerSec) >= 45 && (r?.timings?.stepsPerSecActive ?? r?.timings?.stepsPerSec) <= 75),
    killsGt0: (r?.finalState?.kills ?? 0) > 0,
    scoreGt0: (r?.finalState?.score ?? 0) > 0,
    throwsGe10: (r?.stress?.throws ?? 0) >= 10,
    maxSideGt0: (r?.stress?.maxSide ?? 0) > 0,
    checkpointsGe4: (r?.stress?.checkpoints?.length ?? 0) >= 4,
    chestAutomationOk: chestOkOf(r),
  });
  const sane = (r) => r && Object.values(saneParts(r)).every(Boolean);
  const saneDetail = (label, r) => {
    const pt = saneParts(r);
    const rate = r?.timings?.stepsPerSecActive ?? r?.timings?.stepsPerSec ?? 'unavailable';
    const raw = r?.timings?.stepsPerSecRawWall ?? r?.timings?.stepsPerSec ?? 'unavailable';
    return `${label}: errors=${r?.errors?.length ?? 'unavailable'}${pt.noErrors ? '' : '(FAIL)'} steps/sActive=${rate}${pt.stepsPerSecActiveInRange ? '' : '(FAIL, need 45-75)'} steps/sRawWall=${raw} kills=${r?.finalState?.kills ?? 'unavailable'}${pt.killsGt0 ? '' : '(FAIL)'} score=${r?.finalState?.score ?? 'unavailable'}${pt.scoreGt0 ? '' : '(FAIL)'} throws=${r?.stress?.throws ?? 'unavailable'}${pt.throwsGe10 ? '' : '(FAIL, need >=10)'} maxSide=${r?.stress?.maxSide ?? 'unavailable'}${pt.maxSideGt0 ? '' : '(FAIL)'} checkpoints=${r?.stress?.checkpoints?.length ?? 'unavailable'}${pt.checkpointsGe4 ? '' : '(FAIL, need >=4)'} chestAutomationOk=${pt.chestAutomationOk}`;
  };
  push('C3', 'Real uninterrupted gameplay both modes (no page errors; steps/sActive(first-to-last update) 45-75; kills>0; score>0; throws>=10; side swords seen; >=4 checkpoints; chest automation closed every modal, zero automation failures)',
    sane(baseR) && sane(interpR) ? 'PASS' : 'FAIL',
    `${saneDetail('base', baseR)} | ${saneDetail('interp', interpR)}`);
  // C7: synchronized checkpoint equivalence (step-indexed actions ⇒ identical
  // step sequences; any divergence is a genuine interp/RNG effect to investigate)
  const cpB = baseR?.stress?.checkpoints || [], cpI = interpR?.stress?.checkpoints || [];
  let c7Status = 'UNAVAILABLE', c7Detail = 'checkpoints missing (stress driver incomplete)';
  if (cpB.length >= 4 && cpI.length >= 4) {
    const n = Math.min(cpB.length, cpI.length);
    let div = null;
    const exactKeys = ['kills', 'score', 'wave', 'hp', 'portalKills', 'bossHp', 'enemyHpSum', 'sideSwords', 'sw', 'enemies', 'credits', 'chestsRemaining', 'state', 'chestOpen'];
    const canon = (o) => o ? JSON.stringify(Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))) : 'null';
    for (let i = 0; i < n && !div; i++) {
      for (const k of exactKeys) if (cpB[i][k] !== cpI[i][k]) { div = `cp${i} field ${k}: base=${cpB[i][k]} interp=${cpI[i][k]}`; break; }
      if (!div && canon(cpB[i].buffsFull) !== canon(cpI[i].buffsFull)) div = `cp${i} field buffsFull: base=${canon(cpB[i].buffsFull)} interp=${canon(cpI[i].buffsFull)}`;
      if (!div && (Math.abs(cpB[i].px - cpI[i].px) > 0.01 || Math.abs(cpB[i].py - cpI[i].py) > 0.01)) div = `cp${i} player pos drift (${cpB[i].px},${cpB[i].py}) vs (${cpI[i].px},${cpI[i].py})`;
    }
    c7Status = div ? 'FAIL' : 'PASS';
    c7Detail = div || `all ${n} synchronized checkpoints identical (kills/score/wave/hp/portal/bossHp/enemyHp/sideSwords/sword/credits/chestsRemaining/state/chestOpen/full-buffs/positions)`;
  }
  push('C7', 'Checkpoint determinism: baseline ≡ interpolation at equal sim steps', c7Status, c7Detail);
  // C9 (F7): identical-input gate. Driver commands and viewport/canvas layout must be identical between
  // modes at every step; otherwise the run is INVALID (the gate result is also written into both JSONs).
  const gateF7 = compareInputGate(baseR?.stress?.commandTrace, interpR?.stress?.commandTrace);
  const gateF9 = compareUpdateGate(baseR?.f9, interpR?.f9);
  const gateC9 = combineGates(gateF7, gateF9);
  if (baseR) baseR.inputGate = gateC9;
  if (interpR) interpR.inputGate = gateC9;
  push('C9', 'Identical input gate (F7 commands+layout, extended by F9 per-update state/timing/RNG/shake/camera/player/pause-event checks): equal between modes (else run INVALID; missing trace = UNAVAILABLE)', gateC9.status, gateC9.detail);
  // C8 (Mission F2 validity gate): both runs must be autonomously COMPLETE
  // and uninterrupted — full step target reached, every scenario chest
  // modal detected+closed+verified, combat resumed after each chest
  // (new throw/teleport after resume, or exempt: too few steps remained),
  // zero scenario deaths, zero automation failures, no modal left open at
  // the final snapshot. Any unmet conjunct marks the run INVALID and its
  // performance figures must not be compared.
  const validityOf = (r) => {
    const reasons = [];
    const evs = (r?.automation?.chestEvents || []).filter((e) => e && (e.stepAtDetection ?? Infinity) < STEPS);
    if (!((r?.timings?.steps ?? 0) >= STEPS)) reasons.push(`steps=${r?.timings?.steps ?? 'unavailable'} < target ${STEPS}`);
    if ((r?.stress?.checkpoints?.length ?? 0) < 4) reasons.push(`checkpoints=${r?.stress?.checkpoints?.length ?? 'unavailable'} < 4`);
    evs.forEach((e, i) => {
      if (!e.closedVerified) reasons.push(`chest#${i} not verified closed (step ${e.stepAtDetection})`);
      const rsm = (r?.stress?.chestResumes || [])[i];
      if (rsm && !rsm.verified && !rsm.exemptNoSteps) reasons.push(`no throw/teleport resumed after chest#${i} (step ${e.stepAtDetection})`);
    });
    if ((r?.stress?.deaths ?? 0) > 0) reasons.push(`deaths=${r.stress.deaths}`);
    for (const f of (r?.automation?.failures || [])) reasons.push(`automation: ${f}`);
    for (const f of (r?.automationFailures || [])) reasons.push(`automation: ${f}`);
    if (r?.finalState?.chestOpen) reasons.push('chest modal still open at final snapshot');
    return reasons;
  };
  const vB = validityOf(baseR), vI = validityOf(interpR);
  push('C8', 'F2 run validity: autonomous completion both modes (full steps, every chest modal auto-closed, combat resumed, zero deaths/failures)',
    !vB.length && !vI.length ? 'PASS' : 'FAIL',
    (!vB.length && !vI.length) ? `both runs valid (base scenario chests=${baseR?.automation?.scenarioChestEvents ?? 'unavailable'}, interp scenario chests=${interpR?.automation?.scenarioChestEvents ?? 'unavailable'})` : `base INVALID: ${vB.join('; ') || 'unavailable'} | interp INVALID: ${vI.join('; ') || 'unavailable'}`);
  const budgetNative = hz ? 1000 / hz : null;
  const headroom = (T) => (T ? (T.drawDurationMs.p95 ?? 1e9) + (T.updateDurationMs.p95 ?? 1e9) : null);
  const hb = headroom(bT), hi = headroom(iT);
  push('C4', 'Headroom: draw(p95)+update(p95) < 70% of native frame budget, both modes',
    budgetNative === null || hb === null || hi === null ? 'UNAVAILABLE' : (hb < 0.7 * budgetNative && hi < 0.7 * budgetNative ? 'PASS' : 'FAIL'),
    budgetNative === null ? 'no measured budget' : `budget=${fmt(budgetNative, 2)}ms @${hz}Hz; base sum=${fmt(hb)}ms, interp sum=${fmt(hi)}ms`);
  const ltOk = baseR?.longtasks && interpR?.longtasks &&
    interpR.longtasks.count <= baseR.longtasks.count + 2 &&
    (interpR.longtasks.maxMs ?? 0) <= (baseR.longtasks.maxMs ?? 0) * 1.5 + 10;
  push('C5', 'No interpolation-attributable long-task growth (heuristic)',
    baseR?.longtasks && interpR?.longtasks ? (ltOk ? 'PASS' : 'FAIL') : 'UNAVAILABLE',
    `base ${baseR?.longtasks?.count ?? 'unavailable'}×max ${baseR?.longtasks?.maxMs ?? 'unavailable'}ms; interp ${interpR?.longtasks?.count ?? 'unavailable'}×max ${interpR?.longtasks?.maxMs ?? 'unavailable'}ms`);
  const evOk = (r) => r?.trace && r.trace.rasterEvents > 0 && r.trace.compositorSubmits > 0;
  push('C6', 'Hardware raster + compositor evidence present in trace',
    evOk(baseR) && evOk(interpR) ? 'PASS' : 'FAIL',
    `raster base=${baseR?.trace?.rasterEvents ?? 'unavailable'} interp=${interpR?.trace?.rasterEvents ?? 'unavailable'}; submits base=${baseR?.trace?.compositorSubmits ?? 'unavailable'} interp=${interpR?.trace?.compositorSubmits ?? 'unavailable'}; GPU-category events base=${baseR?.trace?.gpuCategoryEvents ?? 'unavailable'} interp=${interpR?.trace?.gpuCategoryEvents ?? 'unavailable'} (may be 0 from category coverage; raster+physical renderer is the hardware evidence)`);
  return list;
}

// -------------------------------------------------------------------- report
function buildReport({ gatePassed: gp, hz, b, i, crit, code, rehearsal }) {
  const L = [];
  const hw = gateHardware || {};
  const verdict = rehearsal ? 'SANDBOX REHEARSAL — machinery exercised under SwiftShader; NOT physical evidence and NEVER a certification (exit forced to 2)' :
    !gp ? 'NOT PERFORMED — no physical GPU/display in this environment' :
    crit.every((c) => c.status === 'PASS') ? 'PASS — all acceptance criteria met on physical hardware' :
    'FAIL — physical capture complete, ≥1 criterion not met (see checklist)';
  L.push(`# Physical Validation Report — ${rehearsal ? '🟡 SANDBOX REHEARSAL (not physical evidence)' : !gp ? '⛔ NOT PERFORMED (sandbox)' : crit.every((c) => c.status === 'PASS') ? '✅ PASS' : '❌ FAIL'}`);
  L.push('');
  L.push(`Generated ${new Date().toISOString()} by \`npm run validate:physical\` (\`gfx-audit/physical-capture.mjs\`, seed ${SEED}, deterministic ${STEPS}-step Outlands stress scenario).`);
  L.push(`Build: ${buildPerformed ? 'performed by workflow' : 'skipped (SB_SKIP_BUILD=1 or prebuilt dist)'}. Browser: ${launchMode}.`);
  L.push(`Draw figures are **draw() invocations** (JS-side), not presented frames. Missing metrics are listed as **unavailable** — never zero, never PASS.`);
  L.push('');
  L.push(`## Verdict: ${verdict} (exit ${code})`);
  L.push('');
  L.push('## Hardware identity (probed, not assumed)');
  L.push('');
  L.push('| Field | Value |');
  L.push('| --- | --- |');
  L.push(`| Launch mode | ${launchMode} |`);
  L.push(`| WebGL renderer | ${hw.webglRenderer || 'unavailable'} |`);
  L.push(`| WebGL vendor | ${hw.webglVendor || 'unavailable'} |`);
  L.push(`| WebGPU adapter | ${hw.webgpu ? (typeof hw.webgpu === 'string' ? hw.webgpu : JSON.stringify(hw.webgpu)) : 'unavailable'} |`);
  L.push(`| User agent | ${hw.userAgent || 'unavailable'} |`);
  L.push(`| Platform / cores / deviceMemory | ${hw.platform || 'unavailable'} / ${hw.hardwareConcurrency ?? 'unavailable'} / ${hw.deviceMemory ?? 'unavailable'} |`);
  L.push(`| Screen | ${hw.screen ? `${hw.screen.width}×${hw.screen.height}` : 'unavailable'} |`);
  L.push(`| devicePixelRatio | ${hw.devicePixelRatio ?? 'unavailable'} |`);
  L.push(`| Canvas CSS / backing store | ${hw.canvasCss ? `${hw.canvasCss.width}×${hw.canvasCss.height}` : 'unavailable'} / ${hw.canvasBacking ? `${hw.canvasBacking.width}×${hw.canvasBacking.height}` : 'unavailable'} |`);
  const backingOk = hw.canvasCss && hw.canvasBacking && hw.devicePixelRatio ?
    Math.abs(hw.canvasBacking.width / hw.canvasCss.width - hw.devicePixelRatio) < 0.05 : null;
  L.push(`| Backing ≈ CSS × DPR | ${backingOk === null ? 'unavailable' : backingOk ? 'yes' : 'NO — investigate'} |`);
  L.push(`| Measured display refresh | ${gp ? (hz ? `~${hz} Hz (median rAF delta over 150 frames)` : 'unavailable') : 'unavailable (virtual rAF cadence in sandbox fallback is not a display)'} |`);
  L.push(`| GPU gate | ${rehearsal ? 'BYPASSED (SB_REHEARSAL=1) — sandbox rehearsal only; never certifies' : gp ? 'PASS — physical renderer detected' : 'FAIL — software/virtual renderer or no physical browser; certification refused'} |`);
  L.push('');
  if (!gp) {
    L.push('## ⛔ Physical validation NOT PERFORMED');
    L.push('');
    L.push('This execution environment has no access to a physical GPU or the 144 Hz display, so no hardware evidence exists and none is claimed. The workflow correctly refused to certify on a software renderer.');
    L.push('');
    L.push('Run on the machine with the display (one command):');
    L.push('');
    L.push('```bash');
    L.push('npm run validate:physical');
    L.push('```');
    L.push('');
    L.push('That builds the app, auto-detects Edge/Chrome, verifies the GPU, runs baseline vs interpolation at native refresh, probes 200 Hz cost, evaluates the criteria below, regenerates this report, and exits 0 (pass) / 1 (criteria failed) / 2 (not performable) / 3 (operational error).');
    L.push('');
  } else {
    L.push('## Baseline vs interpolation — native display, identical seeded scenario');
    L.push('');
    L.push('| Metric | Baseline | Interpolation |');
    L.push('| --- | ---: | ---: |');
    const row2 = (label, a, b2) => L.push(`| ${label} | ${a} | ${b2} |`);
    row2('Sim steps/s active (first-to-last update) / raw wall', `${fmt(b?.timings?.stepsPerSecActive)} / ${fmt(b?.timings?.stepsPerSecRawWall)}`, `${fmt(i?.timings?.stepsPerSecActive)} / ${fmt(i?.timings?.stepsPerSecRawWall)}`);
    row2('Draw interval p50/p95/p99 EXCL chest-modal windows (ms)', `${fmt(b?.timings?.drawIntervalMsExclModal?.p50)} / ${fmt(b?.timings?.drawIntervalMsExclModal?.p95)} / ${fmt(b?.timings?.drawIntervalMsExclModal?.p99)} (excluded ${b?.timings?.drawIntervalMsExclModal?.intervalsExcluded ?? 'unavailable'})`, `${fmt(i?.timings?.drawIntervalMsExclModal?.p50)} / ${fmt(i?.timings?.drawIntervalMsExclModal?.p95)} / ${fmt(i?.timings?.drawIntervalMsExclModal?.p99)} (excluded ${i?.timings?.drawIntervalMsExclModal?.intervalsExcluded ?? 'unavailable'})`);
    row2('Draws inside chest-modal windows / modal total ms', `${b?.timings?.drawsDuringChestModal ?? 'unavailable'} / ${b?.automation?.modalTotalMs ?? 'unavailable'}`, `${i?.timings?.drawsDuringChestModal ?? 'unavailable'} / ${i?.automation?.modalTotalMs ?? 'unavailable'}`);
    row2('draw() invocations/s', fmt(b?.timings?.drawInvocationsPerSec), fmt(i?.timings?.drawInvocationsPerSec));
    row2('Draw interval p50/p95/p99 (ms)', `${fmt(b?.timings?.drawIntervalMs?.p50)} / ${fmt(b?.timings?.drawIntervalMs?.p95)} / ${fmt(b?.timings?.drawIntervalMs?.p99)}`, `${fmt(i?.timings?.drawIntervalMs?.p50)} / ${fmt(i?.timings?.drawIntervalMs?.p95)} / ${fmt(i?.timings?.drawIntervalMs?.p99)}`);
    row2('Draw duration mean/p95/p99 (ms, JS-side)', `${fmt(b?.timings?.drawDurationMs?.mean)} / ${fmt(b?.timings?.drawDurationMs?.p95)} / ${fmt(b?.timings?.drawDurationMs?.p99)}`, `${fmt(i?.timings?.drawDurationMs?.mean)} / ${fmt(i?.timings?.drawDurationMs?.p95)} / ${fmt(i?.timings?.drawDurationMs?.p99)}`);
    row2('Update duration p95/p99 (ms)', `${fmt(b?.timings?.updateDurationMs?.p95)} / ${fmt(b?.timings?.updateDurationMs?.p99)}`, `${fmt(i?.timings?.updateDurationMs?.p95)} / ${fmt(i?.timings?.updateDurationMs?.p99)}`);
    row2('Intervals >1.5× vsync budget', `${b?.timings?.intervalMissesOver1_5Budget ?? 'unavailable'} (${fmt(b?.timings?.intervalMissPct, 2)}%)`, `${i?.timings?.intervalMissesOver1_5Budget ?? 'unavailable'} (${fmt(i?.timings?.intervalMissPct, 2)}%)`);
    row2('LongTasks count / max (ms)', `${b?.longtasks?.count ?? 'unavailable'} / ${b?.longtasks?.maxMs ?? 'unavailable'}`, `${i?.longtasks?.count ?? 'unavailable'} / ${i?.longtasks?.maxMs ?? 'unavailable'}`);
    row2('JS heap Δ (MB)', fmt(b?.perfDelta?.heapDeltaMB, 2), fmt(i?.perfDelta?.heapDeltaMB, 2));
    row2('Script time Δ (ms)', fmt(b?.perfDelta?.scriptDeltaMs), fmt(i?.perfDelta?.scriptDeltaMs));
    row2('CDP raster events / raster ms', `${b?.trace?.rasterEvents ?? 'unavailable'} / ${fmt(b?.trace?.rasterDurationMs)}`, `${i?.trace?.rasterEvents ?? 'unavailable'} / ${fmt(i?.trace?.rasterDurationMs)}`);
    row2('CDP GPU-category events', b?.trace?.gpuCategoryEvents ?? 'unavailable', i?.trace?.gpuCategoryEvents ?? 'unavailable');
    row2('Compositor frame submits', b?.trace?.compositorSubmits ?? 'unavailable', i?.trace?.compositorSubmits ?? 'unavailable');
    row2('Final state score/kills/wave', b?.finalState ? `${b.finalState.score}/${b.finalState.kills}/${b.finalState.wave}` : 'unavailable', i?.finalState ? `${i.finalState.score}/${i.finalState.kills}/${i.finalState.wave}` : 'unavailable');
    L.push('');
    // ---------------- scenario verification (Mission F) ----------------
    L.push('## Scenario verification — real Outlands gameplay (step-indexed driver)');
    L.push('');
    L.push('| Metric | Baseline | Interpolation |');
    L.push('| --- | ---: | ---: |');
    const cp0 = (r) => r?.stress?.checkpoints?.[0];
    const cpN = (r) => r?.stress?.checkpoints?.[r.stress.checkpoints.length - 1];
    row2('Sword throws (held→released transitions)', b?.stress?.throws ?? 'unavailable', i?.stress?.throws ?? 'unavailable');
    row2('Blink teleports detected', b?.stress?.teleports ?? 'unavailable', i?.stress?.teleports ?? 'unavailable');
    row2('Max concurrent side swords', b?.stress?.maxSide ?? 'unavailable', i?.stress?.maxSide ?? 'unavailable');
    row2('Score first→last checkpoint', `${cp0(b)?.score ?? 'unavailable'} → ${cpN(b)?.score ?? 'unavailable'}`, `${cp0(i)?.score ?? 'unavailable'} → ${cpN(i)?.score ?? 'unavailable'}`);
    row2('Kills first→last checkpoint', `${cp0(b)?.kills ?? 'unavailable'} → ${cpN(b)?.kills ?? 'unavailable'}`, `${cp0(i)?.kills ?? 'unavailable'} → ${cpN(i)?.kills ?? 'unavailable'}`);
    row2('Enemy HP sum first→last', `${cp0(b)?.enemyHpSum ?? 'unavailable'} → ${cpN(b)?.enemyHpSum ?? 'unavailable'}`, `${cp0(i)?.enemyHpSum ?? 'unavailable'} → ${cpN(i)?.enemyHpSum ?? 'unavailable'}`);
    row2('Boss HP first→last', `${cp0(b)?.bossHp ?? 'unavailable'} → ${cpN(b)?.bossHp ?? 'unavailable'}`, `${cp0(i)?.bossHp ?? 'unavailable'} → ${cpN(i)?.bossHp ?? 'unavailable'}`);
    row2('Portal kills (Outlands progression) first→last', `${cp0(b)?.portalKills ?? 'unavailable'} → ${cpN(b)?.portalKills ?? 'unavailable'} (need ${cpN(b)?.portalNeed ?? 'unavailable'})`, `${cp0(i)?.portalKills ?? 'unavailable'} → ${cpN(i)?.portalKills ?? 'unavailable'} (need ${cpN(i)?.portalNeed ?? 'unavailable'})`);
    row2('Wave first→last (Outlands wave is minute-based; 7s run expected to stay 1)', `${cp0(b)?.wave ?? 'unavailable'} → ${cpN(b)?.wave ?? 'unavailable'}`, `${cp0(i)?.wave ?? 'unavailable'} → ${cpN(i)?.wave ?? 'unavailable'}`);
    row2('Buffs (twin/crit/atkSpd/might/returnThrow)', cpN(b) ? `${cpN(b).buffs.twin}/${cpN(b).buffs.crit}/${cpN(b).buffs.atkSpd}/${cpN(b).buffs.might}/${cpN(b).buffs.returnThrow}` : 'unavailable', cpN(i) ? `${cpN(i).buffs.twin}/${cpN(i).buffs.crit}/${cpN(i).buffs.atkSpd}/${cpN(i).buffs.might}/${cpN(i).buffs.returnThrow}` : 'unavailable');
    row2('Chest modals encountered (scenario events)', b?.automation?.scenarioChestEvents ?? 'unavailable', i?.automation?.scenarioChestEvents ?? 'unavailable');
    row2('Chest automation failures / scenario deaths', `${(b?.automation?.failures || []).length} / ${b?.stress?.deaths ?? 'unavailable'}`, `${(i?.automation?.failures || []).length} / ${i?.stress?.deaths ?? 'unavailable'}`);
    L.push('');
    // ---------------- chest automation & validity (Mission F2) ----------------
    L.push('## Chest automation & run validity (Mission F2)');
    L.push('');
    const chestLine = (r, label) => {
      const evs = r?.automation?.chestEvents || [];
      const scen = evs.filter((e) => e && (e.stepAtDetection ?? Infinity) < STEPS);
      const desc = scen.length ? scen.map((e, idx) => `#${idx}@step${e.stepAtDetection} ${e.kind}t${e.tier} [${(e.options || []).join(',')}] -> #${e.choiceIndex} ${e.choiceId} closed=${e.closedVerified}`).join('; ') : 'none encountered';
      const rsm = (r?.stress?.chestResumes || []).map((x) => `step${x.step}:verified=${x.verified}${x.exemptNoSteps ? '(exempt-no-steps)' : ''}`).join('; ') || 'none';
      return `- **${label}**: scenario chest events=${scen.length} (${desc}); combat-resume=${rsm}; deaths=${r?.stress?.deaths ?? 'unavailable'}; modalOpenSteps=${r?.stress?.modalOpenSteps ?? 'unavailable'}; failures=${JSON.stringify(r?.automation?.failures || [])}`;
    };
    L.push(chestLine(b, 'Baseline'));
    L.push(chestLine(i, 'Interpolation'));
    L.push('- A chest opens the engine modal (timeScale=0): the sim freezes and the pre-update driver hook cannot run; the in-page watcher closes every modal via game.chooseChest under a fixed preference rule (identical in both modes) and verifies chestPick===null. Modal windows are excluded from the draw-interval row above; raw intervals remain in the JSON. If either mode records an automation failure, C8 marks the run INVALID and its performance figures must not be compared.');
    L.push('');
    // ---------------- draw-rate diagnosis (Mission F Phase 4) ----------------
    L.push('## Draw-rate diagnosis (why draws/s ≪ refresh?)');
    L.push('');
    const diag = (r, label) => {
      const rafHz = r?.rafCadence?.hzMedian ?? null;
      const dps = r?.timings?.drawInvocationsPerSec ?? null;
      const sps = r?.timings?.stepsPerSec ?? null;
      const hsF = r?.timings?.hitStopFraction ?? null;
      let concl = 'unavailable';
      if (rafHz && dps) {
        const ratio = dps / rafHz;
        concl = ratio >= 0.85 ? 'draws track the concurrent rAF cadence — browser/vsync-bound (occlusion, focus, or display pipeline), NOT the paint gate' :
          hsF !== null && hsF > 0.15 ? 'draw shortfall tracks hit-stop fraction — interp gate suppresses draws during freeze frames (by design)' :
          'draws below both rAF cadence and hit-stop explanation — inspect JSON stateCounts/trace';
      }
      return `- **${label}**: concurrent rAF ~${rafHz ?? 'unavailable'} Hz (${r?.rafCadence?.samples ?? 'unavailable'} samples), draws/s=${fmt(dps)}, steps/s=${fmt(sps)}, hit-stop fraction=${hsF ?? 'unavailable'}, state split=${r?.stress?.stateCounts ? JSON.stringify(r.stress.stateCounts) : 'unavailable'} → ${concl}`;
    };
    L.push(diag(b, 'Baseline'));
    L.push(diag(i, 'Interpolation'));
    L.push('');
    L.push('## P99 outliers — longtask correlation');
    L.push('');
    L.push(`- Baseline: ${b?.p99Correlation?.intervalsOver30ms ?? 'unavailable'} draw intervals >30ms, ${b?.p99Correlation?.overlappingLongtask ?? 'unavailable'} overlapping a main-thread longtask.`);
    L.push(`- Interpolation: ${i?.p99Correlation?.intervalsOver30ms ?? 'unavailable'} draw intervals >30ms, ${i?.p99Correlation?.overlappingLongtask ?? 'unavailable'} overlapping a main-thread longtask.`);
    L.push('- Overlap is correlational (shared performance clock), not causal proof; non-overlapping outliers implicate GC, compositor/GPU, or OS scheduling — none assumed without the correlation above.');
    L.push('');
    L.push('## Acceptance criteria (native refresh)');
    L.push('');
    L.push('| ID | Criterion | Status | Detail |');
    L.push('| --- | --- | --- | --- |');
    for (const c of crit) L.push(`| ${c.id} | ${c.label} | **${c.status}** | ${c.detail} |`);
    L.push('');
    // ---------------- 200 Hz section ----------------
    L.push('## 200 Hz investigation');
    L.push('');
    const bp = b?.forceProbe, ip = i?.forceProbe;
    const upd95 = (i?.timings?.updateDurationMs?.p95 ?? 1e9);
    if (hz && hz >= 190) {
      const sum = (ip?.p95 ?? 1e9) + upd95;
      L.push(`Display IS ~${hz} Hz — the native runs above ARE the 200 Hz evidence.`);
      L.push(`Extreme-scene forced-draw probe (interp): p95=${fmt(ip?.p95)}ms p99=${fmt(ip?.p99)}ms over ${ip?.draws ?? 'unavailable'} draws (scene: ${ip?.scene?.enemies ?? 'unavailable'} enemies, ${ip?.scene?.particles ?? 'unavailable'} particles).`);
      L.push(`Draw(p95)+update(p95) = ${fmt(sum)}ms vs 5.00ms budget → **${sum < 3.5 ? 'UNCAPPED is sustainable at 200 Hz' : sum < 5 ? 'UNCAPPED marginal — prefer adaptive DPR shedding before any cap' : 'UNCAPPED NOT sustainable — recommend render cap or adaptive scheduling'}**.`);
      L.push(`Missed presentation deadlines: draw-interval analysis above (intervals >1.5× budget: interp ${i?.timings?.intervalMissesOver1_5Budget ?? 'unavailable'}). True compositor presentation misses require PresentMon-class tooling.`);
    } else if (bp && ip) {
      const projInterp = (ip.p95 ?? 1e9) + upd95;
      const projBase = (bp.p95 ?? 1e9) + (b?.timings?.updateDurationMs?.p95 ?? 1e9);
      L.push(`Display is ~${hz ?? 'unavailable'} Hz — **no true 200 Hz presentation measurement exists here**. What follows is per-draw cost measured on this machine's gate-verified GPU under an extreme Outlands scene (setup: ${ip?.scene?.enemies ?? 'unavailable'} enemies / ${ip?.scene?.particles ?? 'unavailable'} particles / side swords ${ip?.scene?.sideSwords ?? 'unavailable'}), the same cost the compositor would face at 200 draws/s:`);
      L.push('');
      L.push(`- Forced-draw probe (${PROBE_DRAWS} draws): baseline p95=${fmt(bp.p95)}ms p99=${fmt(bp.p99)}ms; interp p95=${fmt(ip.p95)}ms p99=${fmt(ip.p99)}ms (JS-side submission cost; GPU completion is async — see trace raster ms).`);
      L.push(`- Projected per-frame load at 200 Hz (draw p95 + update p95): interp ${fmt(projInterp)}ms vs 5.00ms budget; baseline-equivalent ${fmt(projBase)}ms.`);
      L.push(`- Missed presentation deadlines at 200 Hz: **unavailable** (no 200 Hz display; draw-interval misses at native rate are in the table above).`);
      const sugg = projInterp < 3.5 ? '**UNCAPPED** rendering (projected sustainable; confirm on a true 200 Hz display before relying on it at 200 Hz)' :
        projInterp < 5 ? '**Adaptive scheduling** (uncapped at 144 Hz; at 200 Hz let adaptive DPR shed pixels first — cap only if measurements on a 200 Hz display demand it)' :
        '**Render cap** (projected draw cost alone approaches/exceeds the 5 ms budget — cap draws at ≤144 or use adaptive scheduling on 200 Hz displays)';
      L.push(`- Recommendation (algorithmic suggestion from measured cost — not a measurement of 200 Hz): ${sugg}.`);
    } else {
      L.push('200 Hz forced-draw probe unavailable (see Unavailable metrics). No recommendation can be made from missing data — rerun on hardware.');
    }
    L.push('');
  }
  L.push('## Unavailable metrics (explicit — never zero, never PASS)');
  L.push('');
  const unavail = { ...(b?.unavailable || {}), ...(i?.unavailable || {}) };
  if (!gp) {
    L.push(`- **all hardware performance metrics**: gate refused — renderer "${hw.webglRenderer || 'unavailable'}" is virtual/software or no physical browser exists in this environment.`);
    L.push(`- **display refresh**: unavailable — the ${hz ?? 'unmeasured'} Hz rAF cadence in this sandbox is a virtual clock, not a display.`);
  }
  const uk = Object.keys(unavail);
  if (!uk.length && gp) L.push('- none beyond input-to-photon (external tooling required, listed per-run in the JSON)');
  for (const k of uk) L.push(`- **${k}**: ${unavail[k]}`);
  L.push('');
  L.push('## Exit code');
  L.push('');
  L.push('`0` all criteria PASS on physical hardware · `1` capture complete, ≥1 criterion FAIL/UNAVAILABLE · `2` not performable here (no physical GPU/display) · `3` operational error (build/browser).');
  L.push('');
  return L.join('\n');
}

if (gatePassed) {
  criteria = evaluateCriteria(base, interp, gateRefreshHz);
  const allPass = criteria.every((c) => c.status === 'PASS');
  exitCode = allPass ? EXIT.PASS : EXIT.FAIL;
  if (REHEARSAL) exitCode = EXIT.NOT_PERFORMED; // rehearsal never certifies
} else {
  exitCode = operationalErrors.length ? EXIT.ERROR : EXIT.NOT_PERFORMED;
}

const baseOut = gatePassed ? base : { label: 'base', status: 'gate-failed-not-performed', hardware: gateHardware, refreshHz: gateRefreshHz, launchMode, errors: operationalErrors, unavailable: { timings: 'not measured — GPU gate refused on a software/virtual renderer' } };
const interpOut = gatePassed ? interp : { label: 'interp', status: 'skipped-gate-failed', hardware: gateHardware, refreshHz: gateRefreshHz, launchMode, errors: [], unavailable: { timings: 'not measured — GPU gate refused' } };
fs.writeFileSync(`gfx-audit/${TAG}physical-results-base.json`, JSON.stringify(baseOut, null, 2));
fs.writeFileSync(`gfx-audit/${TAG}physical-results-interp.json`, JSON.stringify(interpOut, null, 2));
fs.writeFileSync(`${TAG}PHYSICAL-CAPTURE-REPORT.md`, buildReport({ gatePassed, hz: gateRefreshHz, b: base, i: interp, crit: criteria, code: exitCode, rehearsal: REHEARSAL }));

console.log(`[validate:physical] verdict: ${REHEARSAL ? 'SANDBOX REHEARSAL (never certifies)' : gatePassed ? (exitCode === 0 ? 'PASS' : 'FAIL') : 'NOT PERFORMED'} (exit ${exitCode})`);
console.log(`[validate:physical] wrote ${TAG}PHYSICAL-CAPTURE-REPORT.md + gfx-audit/${TAG}physical-results-{base,interp}.json`);

await browser.close().catch(() => {});
if (staticServer) stopStatic(staticServer);
process.exit(exitCode);
