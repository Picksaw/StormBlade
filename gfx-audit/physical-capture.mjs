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
 */
import fs from 'node:fs';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { startStatic, stopStatic } from '../testing/server.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = Number(process.env.SB_SEED || 424242) >>> 0;
const SECONDS = Number(process.env.SB_SECONDS || 8);
const PROBE_DRAWS = Number(process.env.SB_PROBE_DRAWS || 200);
const STEPS = Number(process.env.SB_STEPS || 420); // sim steps per run (physical default 420 = 7s; rehearsal may lower)
const HEADLESS = process.env.SB_HEADLESS === '1';
// Sandbox rehearsal: bypasses the GPU gate so the scenario/criteria/report
// machinery can be exercised under SwiftShader. NEVER certifies: reports are
// labeled rehearsal and the exit code is forced to 2 (NOT PERFORMED).
const REHEARSAL = process.env.SB_REHEARSAL === '1';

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
    Math.random = () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Re-seed at scenario setup: real-time boot/menu phases consume the stream
    // variably (wall-clock driven), which would desync A/B before step 0.
    window.__reseed = (n) => { a = n >>> 0; };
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
    window.__cap = { draws: [], updates: [], rec: false, hitStopSteps: 0, stateCounts: {}, maxSide: 0 };
    const od = R.draw.bind(R);
    R.draw = (game, input, ui) => {
      const c = window.__cap; const t0 = performance.now();
      const r = od(game, input, ui);
      if (c.rec) c.draws.push({ t: t0, dur: performance.now() - t0 });
      return r;
    };
    const ou = g.update.bind(g);
    g.update = (...a) => {
      const c = window.__cap;
      const idx = c.updates.length;
      if (c.rec && window.__stressHook) { try { window.__stressHook(g, idx); } catch (e) {} }
      const t0 = c.rec ? performance.now() : 0;
      const r = ou(...a);
      if (c.rec) {
        c.updates.push(performance.now() - t0);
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
    try { g.blink(); } catch (e) {}
    const durs = []; let errs = 0;
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      try { R.draw(g, inp, 1); } catch (e) { errs++; continue; }
      durs.push(performance.now() - t0);
    }
    return { durations: durs, errors: errs, enemies: g.enemies.length, particles: g.particles.length, sideSwords: g.sideSwords.length };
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
    };
  };
  window.__runStressSetup = (endStep) => {
    window.__stress = { throws: 0, teleports: 0, blinkCalls: 0, slashCalls: 0, prevSw: null, prevX: 0, prevY: 0, cps: [] };
    window.__stressEnd = endStep;
    window.__stressDone = false;
    window.__stressHook = (g, idx) => {
      const st = window.__stress; const c = window.__cap;
      // player protection only — spawns/waves/director untouched (Mission E pin over-suppressed)
      if (g.iframes < 5) g.iframes = 5;
      if (g.hp < g.maxHp) g.hp = g.maxHp;
      const swNow = g.sw && g.sw.state;
      if (st.prevSw === 'held' && swNow !== 'held') st.throws++;
      st.prevSw = swNow;
      const dx = g.px - st.prevX, dy = g.py - st.prevY;
      if (idx > 0 && dx * dx + dy * dy > 120 * 120) st.teleports++;
      st.prevX = g.px; st.prevY = g.py;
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
      if (idx > 0 && idx % 60 === 0 && idx < window.__stressEnd) st.cps.push(window.__stressSnap(idx));
      if (idx >= window.__stressEnd) {
        if (!st.cps.length || st.cps[st.cps.length - 1].step !== idx) st.cps.push(window.__stressSnap(idx));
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
    while (!stressDone && Date.now() - t0 < 240000) {
      await sleep(300);
      stressDone = await page.evaluate(() => !!window.__stressDone).catch(() => false);
    }
    if (!stressDone) out.unavailable.stress = 'stress driver did not reach target steps within 240s wall (very slow environment); partial data collected';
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
        scene: { enemies: probe.enemies, particles: probe.particles, sideSwords: probe.sideSwords },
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
        stress: { throws: st.throws || 0, teleports: st.teleports || 0, blinkCalls: st.blinkCalls || 0, slashCalls: st.slashCalls || 0, checkpoints: st.cps || [] },
        rafDeltas: window.__rafRecStop ? window.__rafRecStop() : [],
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
      stepsPerSec: +(cap.updates.length / sec).toFixed(1),
      drawInvocations: cap.draws.length,
      drawInvocationsPerSec: +(cap.draws.length / sec).toFixed(1),
      drawIntervalMs: { p50: pct(iv, 0.5), p95: pct(iv, 0.95), p99: pct(iv, 0.99), max: iv.length ? +Math.max(...iv).toFixed(3) : null },
      drawDurationMs: { mean: mean(dur), p50: pct(dur, 0.5), p95: pct(dur, 0.95), p99: pct(dur, 0.99), max: dur.length ? +Math.max(...dur).toFixed(3) : null },
      updateDurationMs: { mean: mean(cap.updates), p95: pct(cap.updates, 0.95), p99: pct(cap.updates, 0.99) },
      intervalMissesOver1_5Budget: misses,
      intervalMissPct: misses !== null && iv.length ? +(100 * misses / iv.length).toFixed(2) : null,
    };
    if (misses === null) out.unavailable.intervalMisses = 'display refresh not measured, so no vsync budget exists to compare against';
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
  const sane = (r) => r && !r.errors.length && r.timings && r.timings.stepsPerSec >= 45 && r.timings.stepsPerSec <= 75 &&
    (r.finalState?.kills ?? 0) > 0 && (r.finalState?.score ?? 0) > 0 &&
    (r.stress?.throws ?? 0) >= 10 && (r.stress?.maxSide ?? 0) > 0 &&
    (r.stress?.checkpoints?.length ?? 0) >= 4;
  push('C3', 'Real gameplay demonstrated both modes (kills>0, score>0, ≥10 sword throws, side swords seen, checkpoints taken)',
    sane(baseR) && sane(interpR) ? 'PASS' : 'FAIL',
    `base: kills=${baseR?.finalState?.kills ?? 'unavailable'} score=${baseR?.finalState?.score ?? 'unavailable'} throws=${baseR?.stress?.throws ?? 'unavailable'} maxSide=${baseR?.stress?.maxSide ?? 'unavailable'} | interp: kills=${interpR?.finalState?.kills ?? 'unavailable'} score=${interpR?.finalState?.score ?? 'unavailable'} throws=${interpR?.stress?.throws ?? 'unavailable'} maxSide=${interpR?.stress?.maxSide ?? 'unavailable'}`);
  // C7: synchronized checkpoint equivalence (step-indexed actions ⇒ identical
  // step sequences; any divergence is a genuine interp/RNG effect to investigate)
  const cpB = baseR?.stress?.checkpoints || [], cpI = interpR?.stress?.checkpoints || [];
  let c7Status = 'UNAVAILABLE', c7Detail = 'checkpoints missing (stress driver incomplete)';
  if (cpB.length >= 4 && cpI.length >= 4) {
    const n = Math.min(cpB.length, cpI.length);
    let div = null;
    const exactKeys = ['kills', 'score', 'wave', 'hp', 'portalKills', 'bossHp', 'enemyHpSum', 'sideSwords', 'sw', 'enemies'];
    for (let i = 0; i < n && !div; i++) {
      for (const k of exactKeys) if (cpB[i][k] !== cpI[i][k]) { div = `cp${i} field ${k}: base=${cpB[i][k]} interp=${cpI[i][k]}`; break; }
      if (!div && (Math.abs(cpB[i].px - cpI[i].px) > 0.01 || Math.abs(cpB[i].py - cpI[i].py) > 0.01)) div = `cp${i} player pos drift (${cpB[i].px},${cpB[i].py}) vs (${cpI[i].px},${cpI[i].py})`;
    }
    c7Status = div ? 'FAIL' : 'PASS';
    c7Detail = div || `all ${n} synchronized checkpoints identical (kills/score/wave/hp/portal/bossHp/enemyHp/sideSwords/sword/positions)`;
  }
  push('C7', 'Checkpoint determinism: baseline ≡ interpolation at equal sim steps', c7Status, c7Detail);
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
    row2('Sim steps/s (update invocations)', fmt(b?.timings?.stepsPerSec), fmt(i?.timings?.stepsPerSec));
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
fs.writeFileSync('gfx-audit/physical-results-base.json', JSON.stringify(baseOut, null, 2));
fs.writeFileSync('gfx-audit/physical-results-interp.json', JSON.stringify(interpOut, null, 2));
fs.writeFileSync('PHYSICAL-CAPTURE-REPORT.md', buildReport({ gatePassed, hz: gateRefreshHz, b: base, i: interp, crit: criteria, code: exitCode, rehearsal: REHEARSAL }));

console.log(`[validate:physical] verdict: ${REHEARSAL ? 'SANDBOX REHEARSAL (never certifies)' : gatePassed ? (exitCode === 0 ? 'PASS' : 'FAIL') : 'NOT PERFORMED'} (exit ${exitCode})`);
console.log('[validate:physical] wrote PHYSICAL-CAPTURE-REPORT.md + gfx-audit/physical-results-{base,interp}.json');

await browser.close().catch(() => {});
if (staticServer) stopStatic(staticServer);
process.exit(exitCode);
