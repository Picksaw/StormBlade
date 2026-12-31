#!/usr/bin/env node
/**
 * f3-determinism.mjs — Mission F3 deterministic reproduction harness (SANDBOX).
 *
 * One run = one (mode, frame-timing pattern) pair. The App rAF loop is driven
 * by a CONTROLLED clock: performance.now() and every requestAnimationFrame
 * callback are virtual, so frame timing is exactly the pattern chosen here and
 * is identical across repeated runs. Only the App's own frame function is
 * pumped; Playwright-side UI actions use DOM clicks (no rAF dependency).
 *
 * Env:
 *   SB_MODE     base | interp            (interp = ?interp=1, flag otherwise OFF)
 *   SB_PATTERN  fixed60 | fixed144 | jitter145 | jitter60
 *   SB_STEPS    scenario sim steps (default 420)
 *   SB_AUDIT    1 = also fingerprint sim state before/after every
 *               non-stepping frame to detect render-time mutation
 *   SB_OUT      output JSON path (required)
 *
 * Output: per-frame timing record, per-sim-step post-update trace, checkpoint
 * snapshots (harness cps, every 60 steps), chest events, and audit mismatches.
 * SANDBOX ONLY — virtual timing; never physical evidence.
 */
import fs from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { startStatic, stopStatic } from '../testing/server.mjs';

const MODE = process.env.SB_MODE || 'base';
const PATTERN = process.env.SB_PATTERN || 'fixed60';
const STEPS = Number(process.env.SB_STEPS || 420);
const AUDIT = process.env.SB_AUDIT === '1';
const OUT = process.env.SB_OUT;
const SEED = Number(process.env.SB_SEED || 424242) >>> 0;
const PRE_PUMPS = Number(process.env.SB_PRE || 30); // pre-scenario virtual frames (menu/boot)
const PRE_PATTERN = process.env.SB_PRE_PATTERN || 'fixed60'; // timing of those frames
const MODAL_PUMPS = 5;  // frames a chest modal stays open before the harness closes it
if (!OUT) { console.error('SB_OUT required'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const harnessSrc = fs.readFileSync('gfx-audit/physical-capture.mjs', 'utf8');
const iStart = harnessSrc.indexOf('const INSTRUMENT = `');
const iEnd = harnessSrc.indexOf('`;\n\nasync function probeHardware');
if (iStart < 0 || iEnd < 0) { console.error('cannot extract INSTRUMENT'); process.exit(1); }
const INSTRUMENT = harnessSrc.slice(iStart + 'const INSTRUMENT = `'.length, iEnd);
const SBH = fs.readFileSync('gfx-audit/sb-harness.js', 'utf8');

// Virtual clock + Math.random seed shim (same stream as physical-capture).
const INIT = `
  (() => {
    let a = ${SEED} >>> 0;
    let draws = 0;
    Math.random = () => {
      draws++; if (window.__f8On && !window.__f8InUpd) window.__f8Out = (window.__f8Out || 0) + 1;
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.__reseed = (n) => { a = n >>> 0; };
    window.__rngGet = () => a >>> 0;
    window.__rngSet = (n) => { a = n | 0; };
    window.__rngDraws = () => draws;
    window.__f9Enabled = ${process.env.SB_F9_TRACE === '0' ? 'false' : 'true'};
    let fakeNow = 0;
    const q = [];
    performance.now = () => fakeNow;
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__fakePump = (dt) => { fakeNow += dt; const cbs = q.splice(0); for (const cb of cbs) cb(fakeNow); return cbs.length; };
  })();
`;

function serverUp() {
  return new Promise((res) => {
    const req = http.get('http://127.0.0.1:8080/StormBlade/', (r) => { r.resume(); res(r.statusCode === 200); });
    req.on('error', () => res(false));
    req.setTimeout(2000, () => { req.destroy(); res(false); });
  });
}
const staticServer = (await serverUp()) ? null : startStatic();
const exe = await sparticuz.executablePath();
const browser = await chromium.launch({
  headless: true, executablePath: exe,
  args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors'],
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2023' },
});
const VIEW = (process.env.SB_VIEW || '1280x720').split('x').map(Number);
const DPR = Number(process.env.SB_DPR || 1);
const RESIZE_AT = Number(process.env.SB_RESIZE_AT || 0); // frame index for a mid-run viewport change (0 = off)
const RESIZE_TO = (process.env.SB_RESIZE_TO || '1281x720').split('x').map(Number);
const ctx = await browser.newContext({ viewport: { width: VIEW[0], height: VIEW[1] }, deviceScaleFactor: DPR });
await ctx.addInitScript(INIT);
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
const query = MODE === 'interp' ? '?interp=1' : '';
await page.goto(`http://127.0.0.1:8080/StormBlade/${query}`, { waitUntil: 'domcontentloaded' });
await page.evaluate((src) => { (0, eval)(src); }, INSTRUMENT);
// F4 test-only override (SB_AIM_FIX=1). Real input sets mouseX = cssX / scale (input.ts onPointerMove) and
// the renderer draws world at (world - camX) * scale, so the engine's world aim is mouseX + camX. The driver's
// original formula (world - camX) / viewW * clientW equals (world - camX) * scale, which is off by `scale`.
// This override sets mouseX = world - camX directly. Physical-capture.mjs is NOT modified by this flag.
const AIM_FIX = process.env.SB_AIM_FIX || '0'; // '1' = world-camX; '2' = world-camX+shake (exact inverse of render transform)
if (AIM_FIX !== '0') await page.evaluate((mode) => {
  window.__aimNearest = () => {
    const g = SB.getGame(); const inp = window.__sbInput;
    if (!g || !inp || !g.enemies.length) return;
    let best = null, bd = Infinity;
    for (const e of g.enemies) { const dx = e.x - g.px, dy = e.y - g.py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = e; } }
    if (!best) return;
    const sx = mode === 2 ? g.shakeX : 0, sy = mode === 2 ? g.shakeY : 0;
    inp.mouseX = best.x - g.camX + sx; inp.mouseY = best.y - g.camY + sy;
    inp.usingMouse = true; inp.hasAim = true;
  };
}, Number(AIM_FIX));
// DOM-only clicks (no rAF-based actionability waits — rAF is virtual here)
const clickText = (t) => page.waitForFunction((txt) => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent && x.textContent.includes(txt));
  if (!b) return false;
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    const Ev = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    b.dispatchEvent(new Ev(type, { bubbles: true, cancelable: true, button: 0, view: window }));
  }
  return true;
}, t, { polling: 100, timeout: 30000 });
await page.waitForFunction(() => !!document.querySelector('button[aria-label="settings"]'), null, { polling: 100, timeout: 30000 });
await clickText('Play — BATTLE MODE');
// The phase switch is committed by React and then by a frame; pump a FIXED number
// of virtual frames (identical in every run) instead of polling.
await sleep(500);
await page.evaluate((n) => { for (let i = 0; i < n; i++) window.__fakePump(1000 / 60); }, 30);
await page.waitForFunction(() => !!document.querySelector('button[aria-label="pause"]'), null, { polling: 100, timeout: 30000 });
await sleep(200);
await page.evaluate(SBH);
const inst = await page.evaluate(() => window.__instrument());
if (inst !== 'ok') throw new Error(`instrumentation: ${inst}`);

// Identical pre-scenario pumps (virtual 60 Hz), then the physical scenario setup.
await page.evaluate(([n, pat]) => { const d = ({ fixed60: () => 1000 / 60, fixed144: () => 1000 / 144, jitter145: (() => { let s = 777; return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return 6.0 + 3.0 * (s / 4294967296); }; })() })[pat]; for (let i = 0; i < n; i++) window.__fakePump(d()); }, [PRE_PUMPS, PRE_PATTERN]);
await page.evaluate(([v, b, fd]) => { window.__f10LatchAt = v; window.__f10Block = b; window.__f11Force = fd > 0 ? { dist: fd } : null; }, [Number(process.env.SB_F10_LATCH_AT ?? -1), process.env.SB_F10_BLOCK_PRIMARY === '1', Number(process.env.SB_F11_FORCE_DIST || 0)]);
await page.evaluate(([a, m, alt]) => { window.__f3Audit = a; window.__f3Magnet = m; window.__f7AlterStep = alt; }, [AUDIT, process.env.SB_DIAG_MAGNET === '1', process.env.SB_F7_ALTER_STEP ? Number(process.env.SB_F7_ALTER_STEP) : undefined]);
const setup = await page.evaluate(([seed, steps]) => {
  const g = SB.getGame();
  if (window.__reseed) window.__reseed(seed);
  g.mode = 'outlands'; g.reset();
  try { g.triT = 99999; } catch (e) {}
  try { g.buffs.twin = 8; g.buffs.crit = 4; g.buffs.atkSpd = 5; g.buffs.might = 4; g.buffs.returnThrow = 8; g.buffs.throwSpeed = 8; } catch (e) {}
  try { SB.spawnPack(12); } catch (e) {}
  try { g.spawnEnemy('boss_gargoyle', g.px + 320, g.py); } catch (e) {}
  window.__runStressSetup(steps);
  window.__chestWatchStop && window.__chestWatchStop(); // closure is driven synchronously below
  window.__cap.rec = true;
  window.__f3fp = () => {
    const f = (arr, fn) => (arr || []).flatMap(fn);
    return {
      px: [g.px], py: [g.py], pvx: [g.pvx], pvy: [g.pvy], camX: [g.camX], camY: [g.camY], time: [g.time], trauma: [g.trauma], shake: [g.shakeX, g.shakeY], flash: [g.flash, g.hurtFlash, g.vignettePulse],
      // hitStop is decremented by the App loop itself (not render); tracked separately
      hitStop: [g.hitStop],
      rng: [window.__rngGet()],
      counters: [g.kills, g.score, g.hp, g.credits, g.enemies.length, g.orbs.length, g.particles.length, g.timeScale],
      sword: [g.sw.x, g.sw.y, g.sw.angle, g.sw.spin, g.sw.vx, g.sw.vy],
      swTrail: f(g.sw.trail, (t) => [t.x, t.y]),
      enemies: f(g.enemies, (e) => [e.x, e.y, e.vx, e.vy, e.angle, e.hp]),
      orbs: f(g.orbs, (o) => [o.x, o.y]),
      side: f(g.sideSwords, (s) => [s.x, s.y, s.angle]),
      sideTrail: f(g.sideSwords, (s) => f(s.trail, (t) => [t.x, t.y])),
      projs: f(g.projs, (p) => [p.x, p.y]),
      shards: f(g.shards, (p) => [p.x, p.y]),
      pickups: f(g.pickups, (p) => [p.x, p.y]),
      gems: f(g.gems, (p) => [p.x, p.y]),
      particles: f(g.particles, (p) => [p.x, p.y]),
      rings: f(g.rings, (r) => [r.r, r.life]),
      texts: f(g.texts, (t) => [t.x, t.y]),
      ghosts: f(g.blinkGhosts, (t) => [t.x, t.y]),
    };
  };
  window.__f3Trace = []; window.__f3Pend = null; window.__f3Mismatch = [];
  // diagnostic-only: optionally activate the magnet aura so orbs MOVE (exposes restore bugs)
  if (window.__f3Magnet) { g.magnetT = 1e9; for (let k = 0; k < 2; k++) { try { g.spawnOrb(); } catch (e) {} } }
  const prevPost = window.__stressPostHook;
  window.__stressPostHook = (gg, idx) => {
    if (prevPost) prevPost(gg, idx);
    // Mission F10 (opt-in, SB_F10_LATCH_AT): queue one App-level primary action (the App loop consumes it
    // on its next frame, i.e. between update call idx and idx+1). Not set unless the env var is given.
    const la = window.__f10LatchAt ?? -1; if (la >= 0 && idx === la && !window.__f10LatchDone && window.__sbInput) { window.__f11Src = 'harness'; window.__sbInput.primaryQueued = true; window.__f10LatchDone = true; if (window.__f10Block) window.__sbInput.consumePrimary = () => false; if (window.__f11Force) { const fd = window.__f11Force; gg.sw.state = 'flying'; gg.sw.x = gg.px + fd.dist; gg.sw.y = gg.py; gg.blinkCd = 9; gg.blinkFreeT = 0; gg.blinkLockout = 0; } window.__f11Src = 'harness'; window.__f10LatchSw = { state: gg.sw.state, x: gg.sw.x, y: gg.sw.y, px: gg.px, py: gg.py, blinkCd: gg.blinkCd, blinkFreeT: gg.blinkFreeT }; }
    if (window.__f3Audit) window.__f3Pend = window.__f3fp();
    if (idx < 0) return;
    let sum = 0; for (const e of gg.enemies) sum += e.hp;
    const boss = gg.enemies.find((e) => e.kind === 'boss_gargoyle' || (e.id && /boss/.test(String(e.kind || ''))));
    window.__f3Trace.push({
      idx, px: gg.px, py: gg.py, pvx: gg.pvx, pvy: gg.pvy,
      mT: +gg.magnetT.toFixed(4), orbInRange: gg.orbs.filter((o) => Math.hypot(o.x - gg.px, o.y - gg.py) < 340).length,
      vW: gg.viewW, vH: gg.viewH, cW: (document.querySelector('canvas')||{clientWidth:-1}).clientWidth, cH: (document.querySelector('canvas')||{clientHeight:-1}).clientHeight,
      swS: gg.sw.state, swX: gg.sw.x, swY: gg.sw.y, swVX: gg.sw.vx, swVY: gg.sw.vy,
      hp: gg.hp, kills: gg.kills, score: Math.floor(gg.score), nEn: gg.enemies.length, enHpSum: +sum.toFixed(6),
      bossHp: boss ? +boss.hp.toFixed(6) : null, nOrb: gg.orbs.length, nSide: gg.sideSwords.length,
      credits: gg.credits, hitStop: +gg.hitStop.toFixed(6), timeScale: gg.timeScale,
      rng: window.__rngGet(), time: +gg.time.toFixed(6),
      orbXY: gg.orbs.map((q) => [q.x, q.y]),
    });
  };
  // between-step audit: fingerprint after update k (post-hook) must equal the fingerprint
  // at the start of update k+1 (pre-hook), i.e. render + App-loop work in between wrote nothing
  const prevPre = window.__stressHook;
  window.__stressHook = (gg, idx) => {
    if (window.__f3Audit && window.__f3Pend) {
      const now = window.__f3fp();
      const pend = window.__f3Pend;
      const bad = Object.keys(pend).filter((k) => k !== 'hitStop' && JSON.stringify(pend[k]) !== JSON.stringify(now[k]));
      if (bad.length) {
        const detail = bad.slice(0, 4).map((k) => { const b = pend[k], a = now[k]; let j = 0; while (j < b.length && b[j] === a[j]) j++; return { k, idx: j, before: b[j] ?? null, after: a[j] ?? null, n: b.length }; });
        window.__f3Mismatch.push({ beforeStep: idx, fields: bad, detail });
      }
      window.__f3Pend = null;
    }
    if (prevPre) prevPre(gg, idx);
  };
  return { modeNow: 'outlands', enemies: g.enemies.length, buffs: { ...g.buffs } };
}, [SEED, STEPS]);

// Mission F8 (opt-in, SB_F8=1): trace EVERY game.update() call (logical and unlogged) with RNG
// position, draw count, shake, trauma, camera, player, hit-stop. Outer wrapper: does not change
// what update() does; the stream values are unchanged (the counter is read-only).
const F8 = process.env.SB_F8 === '1';
if (F8) await page.evaluate((chestAt) => {
  const g = SB.getGame(); const inner = g.update; const c = window.__cap;
  window.__f8 = []; window.__f8On = true; window.__f8InUpd = false; window.__f8Out = 0;
  // test-only: preset a chest in the pre-update hook of step chestAt (engine's chestPick shape)
  if (chestAt > 0) {
    const hk = window.__stressHook;
    window.__stressHook = (gg, idx) => {
      if (idx === chestAt && !window.__f8ChestDone) {
        window.__f8ChestDone = true;
        gg.chestPick = { kind: 'buff', options: ['might', 'crit', 'atkSpd'], tier: 1, now: { might: 0, crit: 0, atkSpd: 0 }, caps: {}, next: { might: 1, crit: 1, atkSpd: 1 } };
        gg.timeScale = 0;
      }
      if (hk) hk(gg, idx);
    };
  }
  g.update = (...a) => {
    if (!window.__f8On) return inner(...a);
    const rec = {
      call: window.__f8.length, dt: a[0], logicalBefore: c.logicalIdx || 0,
      rng: window.__rngGet(), draws: window.__rngDraws(),
      shakePreX: g.shakeX, shakePreY: g.shakeY, trauma: g.trauma, camX: g.camX, camY: g.camY,
      px: g.px, py: g.py, hitStop: g.hitStop, timeScale: g.timeScale, chest: !!g.chestPick, state: g.state,
    };
    window.__f8InUpd = true;
    const r = inner(...a);
    window.__f8InUpd = false;
    rec.logicalAfter = c.logicalIdx || 0;
    rec.shakeX = g.shakeX; rec.shakeY = g.shakeY; rec.trauma2 = g.trauma; rec.camX2 = g.camX; rec.camY2 = g.camY;
    rec.px2 = g.px; rec.py2 = g.py; rec.hitStop2 = g.hitStop; rec.rng2 = window.__rngGet(); rec.draws2 = window.__rngDraws();
    window.__f8.push(rec);
    return r;
  };
}, Number(process.env.SB_F8_CHEST_AT || 0));
// Mission F8 isolation (opt-in SB_NOAIM=1): remove the scenario's aim driver so shake/RNG cannot
// depend on aim; blink/slash still fire at the same steps. Test-only.
if (process.env.SB_NOAIM === '1') await page.evaluate(() => { window.__aimNearest = () => {}; });
const PATTERNS = `{
  fixed60: () => 1000 / 60,
  fixed144: () => 1000 / 144,
  hitch60: (() => { let k = 0; return () => (k++ % 17 === 16 ? 45 : 1000 / 60); })(),
  wide4to34: (() => { let s = 4242; return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return 4 + 30 * (s / 4294967296); }; })(),
  jitter145: (() => { let s = 777; return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return 6.0 + 3.0 * (s / 4294967296); }; })(),
  jitter60: (() => { let s = 991; return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return 15.0 + 2.0 * (s / 4294967296); }; })(),
}`;

if (process.env.SB_F11 === '1') { const f11src = fs.readFileSync('gfx-audit/f11/f11-trace.js', 'utf8'); const f11r = await page.evaluate((src) => (0, eval)(src), f11src); if (f11r !== 'ok') throw new Error('f11 install: ' + f11r); }
const run = await page.evaluate(({ pattern, audit, modalPumps, patternsSrc, mouseEvery, resizeAt, resizeTo, pauseAt, pauseFrames, chestAt, visAt, visFrames, latchAt }) => {
  let resizeLog = null;
  const nextDt = eval(patternsSrc)[pattern];
  if (!nextDt) throw new Error('unknown pattern ' + pattern);
  const g = SB.getGame();
  const c = window.__cap;
  const st = window.__stress;
  const fp = window.__f3fp;
  const frames = [];
  const chestEvents = [];
  const mismatches = [];
  let pending = null; // chest waiting to close
  let i = 0;
  while (!window.__stressDone && i < 20000) {
    let dt = nextDt();
    // Mission F8 (opt-in SB_F8_CHEST_AT=N): force the frame that starts at logical step N to hold 3 steps,
    // so a chest preset in step N's pre-update hook is followed by two DRAINED (fx-only) updates in the same frame.
    if (chestAt > 0 && !window.__f8Forced && (c.logicalIdx || 0) === chestAt) { dt = 3000 / 60; window.__f8Forced = true; }
    // diagnostic: synthetic real-mouse movement (window pointermove, the same path a physical mouse uses)
    if (mouseEvery > 0 && i % mouseEvery === 0) { const k = i / mouseEvery; const tgt = document.querySelector('canvas') || document.body; tgt.dispatchEvent(new PointerEvent('pointermove', { clientX: 300 + ((k * 137) % 700), clientY: 200 + ((k * 91) % 400), pointerType: 'mouse', bubbles: true, composed: true })); }
    const stepsBefore = c.logicalIdx || 0;
    const upd0 = c.updates.length;
    const hsB = g.hitStop;
    const stateB = g.state;
    const fpB = audit ? fp() : null;
    if (resizeAt > 0 && i === resizeAt) {
      // Emulates App.applyResize() synchronously at a fixed frame boundary: CSS size -> canvas clientWidth,
      // game.resize(cssW/scale, cssH/scale), input.resize(cssW, cssH, scale). Same formulas as src/App.tsx L1065-1072.
      const cv = document.querySelector('canvas');
      const vb = g.viewW;
      const cssW = resizeTo[0], cssH = resizeTo[1];
      const scale = Math.min(1.4, Math.max(0.62, Math.hypot(cssW, cssH) / 1150));
      cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
      g.resize(cssW / scale, cssH / scale);
      window.__sbInput.resize(cssW, cssH, scale);
      resizeLog = { frame: i, viewWBefore: vb, viewWAfter: g.viewW, clientW: cv.clientWidth, scale };
    }
    // Mission F8 (opt-in, SB_PAUSE_AT / SB_PAUSE_FRAMES): a real window blur (App.tsx onBlur -> togglePause)
    // at logical step pauseAt, resumed via the App's own input.onPause after pauseFrames frames.
    if (pauseAt > 0 && !window.__f8PauseFrame && (c.logicalIdx || 0) >= pauseAt) {
      window.__f8PauseLogical = c.logicalIdx || 0; window.__f8PauseFrame = i + 1;
      window.dispatchEvent(new Event('blur'));
    }
    if (window.__f8PauseFrame && !window.__f8Resumed && i >= window.__f8PauseFrame + pauseFrames) {
      window.__f8Resumed = true; window.__f8ResumeLogical = c.logicalIdx || 0; window.__sbInput.onPause();
    }
    // Mission F9 visibility injection: document.hidden -> visibilitychange (App pauses), resumed via the App's own onPause
    if (visAt > 0 && !window.__f9VisFrame && (c.logicalIdx || 0) >= visAt) {
      window.__f9VisFrame = i + 1; window.__f9VisLogical = c.logicalIdx || 0;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    if (window.__f9VisFrame && !window.__f9VisDone && i >= window.__f9VisFrame + visFrames) {
      window.__f9VisDone = true; window.__f9VisResumeLogical = c.logicalIdx || 0;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
      window.__sbInput.onPause();
    }
    window.__fakePump(dt);
    const updRan = c.updates.length - upd0;
    if (audit && updRan === 0) {
      const fpA = fp();
      const bad = Object.keys(fpB).filter((k) => JSON.stringify(fpB[k]) !== JSON.stringify(fpA[k]));
      if (bad.length) {
        const detail = bad.slice(0, 4).map((k) => {
          const b = fpB[k], a = fpA[k];
          let j = 0; while (j < b.length && b[j] === a[j]) j++;
          return { k, idx: j, before: b[j] ?? null, after: a[j] ?? null, n: b.length };
        });
        mismatches.push({ frame: i, fields: bad, detail, hsB, stateB, appFrameHitStop: g.hitStop, wasStepping: updRan > 0 });
      }
    }
    // chest handling: keep the modal open for modalPumps frames, then close via the real entry point
    if (g.chestPick && !pending) {
      pending = { detectFrame: i, step: c.logicalIdx || 0, kind: g.chestPick.kind, options: g.chestPick.options.slice(), frames: 0 };
    }
    if (pending && g.chestPick) {
      pending.frames++;
      if (pending.frames >= modalPumps) {
        const choice = window.__chestChoiceFor(g.chestPick);
        g.chooseChest(choice);
        chestEvents.push({ ...pending, choiceIndex: choice, choiceId: pending.options[choice] ?? null, closedVerified: !g.chestPick, closeFrame: i, timeScaleAfter: g.timeScale });
        pending = null;
      }
    }
    frames.push({ i, dt: +dt.toFixed(4), steps: (c.logicalIdx || 0) - stepsBefore, upd: updRan, hsB: +hsB.toFixed(4), hsA: +g.hitStop.toFixed(4), stateB, stateA: g.state, modal: !!g.chestPick });
    i++;
  }
  return {
    pause: { atLogical: window.__f8PauseLogical ?? null, resumeLogical: window.__f8ResumeLogical ?? null, startFrame: window.__f8PauseFrame ?? null, frames: pauseFrames, phaseAtEnd: undefined },
    frames, chestEvents, mismatches, resizeLog,
    betweenStepMismatches: window.__f3Mismatch || [],
    trace: window.__f3Trace,
    cps: st ? st.cps : [],
    done: !!window.__stressDone,
    simSteps: c.logicalIdx || 0, drained: c.drained || 0,
    failures: window.__automationFailures || [],
    finalState: { kills: g.kills, score: Math.floor(g.score), hp: g.hp, px: g.px, py: g.py, state: g.state, chestPick: !!g.chestPick },
  };
}, { pattern: PATTERN, audit: AUDIT, modalPumps: MODAL_PUMPS, patternsSrc: '(' + PATTERNS + ')', mouseEvery: Number(process.env.SB_MOUSE_EVERY || 0), resizeAt: RESIZE_AT, resizeTo: RESIZE_TO, pauseAt: Number(process.env.SB_PAUSE_AT || 0), pauseFrames: Number(process.env.SB_PAUSE_FRAMES || 0), chestAt: Number(process.env.SB_F8_CHEST_AT || 0), visAt: Number(process.env.SB_VIS_AT || 0), visFrames: Number(process.env.SB_VIS_FRAMES || 0), latchAt: Number(process.env.SB_F10_LATCH_AT ?? -1) });

const f8 = F8 ? await page.evaluate(() => ({ calls: window.__f8, outsideDraws: window.__f8Out || 0, totalDraws: window.__rngDraws() })) : null;
const f9 = await page.evaluate(() => ({ enabled: window.__f9Enabled !== false, updates: window.__f9Updates || [], events: window.__f9Events || [], calls: window.__f9Calls || 0, latch: window.__f10LatchSw || null })).catch(() => null);
const f11 = process.env.SB_F11 === '1' ? await page.evaluate(() => window.__f11 || null).catch(() => null) : null;
const f7 = await page.evaluate(() => ({
  commandTrace: window.__stress ? (window.__stress.cmd || []) : [],
  layoutSetup: window.__stress ? (window.__stress.layoutSetup || null) : null,
  layoutFinal: window.__stress ? (window.__stress.layoutFinal || null) : null,
}));
const out = {
  stress: f7,
  mode: MODE, pattern: PATTERN, steps: STEPS, audit: AUDIT, seed: SEED, sandbox: true,
  setup, pageErrors, ...run, f8, f9, f11,
  visInjection: await page.evaluate(() => ({ atLogical: window.__f9VisLogical ?? null, resumeLogical: window.__f9VisResumeLogical ?? null, })),
};
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`[f3] mode=${MODE} pattern=${PATTERN} done=${run.done} simSteps=${run.simSteps} frames=${run.frames.length} chests=${run.chestEvents.length} auditMismatches=${run.mismatches.length} betweenStep=${run.betweenStepMismatches.length} pageErrors=${pageErrors.length} -> ${OUT}`);
await browser.close().catch(() => {});
if (staticServer) stopStatic(staticServer);
process.exit(run.done ? 0 : 1);
