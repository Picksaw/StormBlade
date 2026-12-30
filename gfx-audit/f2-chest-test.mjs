#!/usr/bin/env node
/**
 * f2-chest-test.mjs — Mission F2 forced-chest exercise of the physical
 * harness watcher (SANDBOX ONLY, SwiftShader; proves automation mechanics,
 * never performance). For base and ?interp=1: deterministic Outlands
 * setup, player placed on a chest with credits, real proximity-open must
 * fire, the in-page watcher must close the modal via game.chooseChest,
 * combat must resume, and both modes must record identical events +
 * checkpoints. Exit 0 = PASS, 1 = FAIL.
 */
import fs from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { startStatic, stopStatic } from '../testing/server.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 424242;
const STEPS = 150;

const SEED_SHIM = `
  (() => {
    let a = ${SEED} >>> 0;
    Math.random = () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.__reseed = (n) => { a = n >>> 0; };
    window.__rngGet = () => a >>> 0;
    window.__rngSet = (n) => { a = n | 0; };
  })();
`;

// Extract the INSTRUMENT snippet verbatim from physical-capture.mjs so the
// test exercises the exact shipped watcher/hook code.
const harnessSrc = fs.readFileSync('gfx-audit/physical-capture.mjs', 'utf8');
const iStart = harnessSrc.indexOf('const INSTRUMENT = `');
const iEnd = harnessSrc.indexOf('`;\n\nasync function probeHardware');
if (iStart < 0 || iEnd < 0) { console.error('F2-CHEST-TEST-FAIL: cannot extract INSTRUMENT'); process.exit(1); }
const INSTRUMENT = harnessSrc.slice(iStart + 'const INSTRUMENT = `'.length, iEnd);

function serverUp() {
  return new Promise((res) => {
    const req = http.get('http://127.0.0.1:8080/StormBlade/', (r) => { r.resume(); res(r.statusCode === 200); });
    req.on('error', () => res(false));
    req.setTimeout(2000, () => { req.destroy(); res(false); });
  });
}
const reused = await serverUp();
const staticServer = reused ? null : startStatic();

const exe = await sparticuz.executablePath();
const browser = await chromium.launch({
  headless: true, executablePath: exe,
  args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors'],
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2023' },
});

async function runMode(label, query) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(SEED_SHIM);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`http://127.0.0.1:8080/StormBlade/${query}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((src) => { (0, eval)(src); }, INSTRUMENT).catch(() => {});
    await page.keyboard.press('Escape'); await sleep(350); await page.keyboard.press('Escape');
    await page.waitForSelector('button[aria-label="settings"]', { timeout: 20000 });
    await page.locator('button:has-text("BATTLE MODE")').first().click();
    await page.locator('button:has-text("Play —")').first().click();
    await page.locator('button[aria-label="pause"]').waitFor({ state: 'visible', timeout: 15000 });
    await sleep(300);
    await page.evaluate(fs.readFileSync('gfx-audit/sb-harness.js', 'utf8'));
    const inst = await page.evaluate(() => window.__instrument());
    if (inst !== 'ok') throw new Error(`instrumentation: ${inst}`);
    const setup = await page.evaluate(([seed, steps]) => {
      const g = SB.getGame();
      if (window.__reseed) window.__reseed(seed);
      g.mode = 'outlands'; g.reset();
      try { g.triT = 99999; } catch (e) {}
      try {
        g.buffs.twin = 8; g.buffs.crit = 4; g.buffs.atkSpd = 5;
        g.buffs.might = 4; g.buffs.returnThrow = 8; g.buffs.throwSpeed = 8;
      } catch (e) {}
      g.credits = 9999;
      try { SB.spawnPack(12); } catch (e) {}
      const chest = g.chests && g.chests[0];
      const chestInfo = chest ? { kind: chest.kind, tier: chest.tier, cost: chest.cost, nChests: g.chests.length } : null;
      if (chest) { g.px = chest.x; g.py = chest.y; } // guaranteed proximity-open on an early update
      window.__runStressSetup(steps);
      window.__trace = [];
      const prevPost = window.__stressPostHook;
      window.__stressPostHook = (g, idx) => {
        if (prevPost) prevPost(g, idx);
        if (idx >= 0 && idx < 70) window.__trace.push({ idx, px: g.px, py: g.py, camX: g.camX, camY: g.camY, sw: g.sw.state, swx: g.sw.x, swy: g.sw.y, e0: g.enemies[0] ? [g.enemies[0].x, g.enemies[0].y, g.enemies[0].hp] : null, rng: window.__rngGet ? window.__rngGet() : null, time: g.time, chest: !!g.chestPick });
      };
      window.__cap.rec = true;
      return { chestInfo, mode: g.mode, enemies: g.enemies.length, buffs: { ...g.buffs } };
    }, [SEED, STEPS]);
    const t0 = Date.now();
    let done = false;
    while (!done && Date.now() - t0 < 90000) {
      await sleep(300);
      done = await page.evaluate(() => !!window.__stressDone).catch(() => false);
    }
    const collected = await page.evaluate(() => {
      const g = SB.getGame();
      const st = window.__stress || {};
      return {
        done: !!window.__stressDone,
        steps: window.__cap ? (window.__cap.logicalIdx || 0) : null,
        drained: window.__cap ? (window.__cap.drained || 0) : null,
        chestEvents: window.__chestWatchStop ? window.__chestWatchStop() : [],
        chestPickOpenNow: g ? !!g.chestPick : null,
        timeScaleNow: g ? g.timeScale : null,
        stateNow: g ? g.state : null,
        throws: st.throws || 0, teleports: st.teleports || 0, deaths: st.deaths || 0,
        modalOpenSteps: st.modalOpenSteps || 0, chestResumes: st.chestResumes || [], modalDrainedRestored: st.modalDrainedRestored || 0,
        checkpoints: st.cps || [],
        maxSide: window.__cap ? window.__cap.maxSide : null,
        trace: window.__trace || [],
        finalSnap: window.__stressSnap ? window.__stressSnap(window.__stressEnd) : null,
      };
    });
    return { label, setup, done, collected, errors };
  } finally {
    await ctx.close().catch(() => {});
  }
}

const canon = (o) => o ? JSON.stringify(Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))) : 'null';
const fails = [];
const results = {};
for (const [label, query] of [['base', ''], ['interp', '?interp=1']]) {
  const r = await runMode(label, query);
  results[label] = r;
  const evs = (r.collected.chestEvents || []).filter((e) => e && e.stepAtDetection !== undefined && e.stepAtDetection !== null && e.stepAtDetection < STEPS);
  console.log(`\n[${label}] setup=${JSON.stringify(r.setup)}`);
  console.log(`[${label}] done=${r.done} simSteps=${r.collected.steps} drainedFx=${r.collected.drained} errors=${JSON.stringify(r.errors)}`);
  console.log(`[${label}] chestEvents(scenario)=${JSON.stringify(evs)}`);
  console.log(`[${label}] resumes=${JSON.stringify(r.collected.chestResumes)} throws=${r.collected.throws} teleports=${r.collected.teleports} deaths=${r.collected.deaths} modalOpenSteps=${r.collected.modalOpenSteps} modalDrainedRestored=${r.collected.modalDrainedRestored}`);
  console.log(`[${label}] chestPickOpenNow=${r.collected.chestPickOpenNow} timeScale=${r.collected.timeScaleNow} state=${r.collected.stateNow} checkpoints=${r.collected.checkpoints.length}`);
  if (!r.done) fails.push(`${label}: stress did not complete`);
  if (!evs.length) fails.push(`${label}: no scenario chest event recorded (forced open failed or watcher missed)`);
  evs.forEach((e, i) => {
    if (!e.closedVerified) fails.push(`${label}: chest#${i} not verified closed`);
    if (e.choiceId === null || e.choiceId === undefined) fails.push(`${label}: chest#${i} choiceId missing`);
    const rsm = (r.collected.chestResumes || [])[i];
    if (rsm && !rsm.verified) fails.push(`${label}: combat did not resume after chest#${i}`);
  });
  if (r.collected.chestPickOpenNow) fails.push(`${label}: chestPick still open at collect`);
  if (r.collected.deaths !== 0) fails.push(`${label}: deaths=${r.collected.deaths}`);
}
// Cross-mode equivalence of recorded chest events + checkpoints.
const evB = (results.base.collected.chestEvents || []).filter((e) => e && e.stepAtDetection < STEPS);
const evI = (results.interp.collected.chestEvents || []).filter((e) => e && e.stepAtDetection < STEPS);
const strip = (e) => ({ kind: e.kind, tier: e.tier, options: e.options, choiceIndex: e.choiceIndex, choiceId: e.choiceId, closedVerified: e.closedVerified }); // stepAtDetection excluded: it counts drained fx steps (grouping-dependent by design, neutralized sim-side)
if (JSON.stringify(evB.map(strip)) !== JSON.stringify(evI.map(strip))) {
  fails.push(`cross-mode chest events differ:\n base=${JSON.stringify(evB.map(strip))}\n interp=${JSON.stringify(evI.map(strip))}`);
}
const cpB = results.base.collected.checkpoints, cpI = results.interp.collected.checkpoints;
const exactKeys = ['kills', 'score', 'wave', 'hp', 'portalKills', 'bossHp', 'enemyHpSum', 'sideSwords', 'sw', 'enemies', 'credits', 'chestsRemaining', 'state', 'chestOpen'];
let cpDiv = null;
for (let i = 0; i < Math.min(cpB.length, cpI.length) && !cpDiv; i++) {
  for (const k of exactKeys) if (cpB[i][k] !== cpI[i][k]) { cpDiv = `cp${i} field ${k}: base=${cpB[i][k]} interp=${cpI[i][k]}`; break; }
  if (!cpDiv && canon(cpB[i].buffsFull) !== canon(cpI[i].buffsFull)) cpDiv = `cp${i} buffsFull differs`;
  if (!cpDiv && (Math.abs(cpB[i].px - cpI[i].px) > 0.01 || Math.abs(cpB[i].py - cpI[i].py) > 0.01)) cpDiv = `cp${i} pos drift`;
}
if (cpDiv) fails.push(`cross-mode checkpoint divergence: ${cpDiv}`);
console.log(`\ncheckpoint counts: base=${cpB.length} interp=${cpI.length}`);
// first-divergence step trace diff (diagnostic)
{
  const tB = results.base.collected.trace || [], tI = results.interp.collected.trace || [];
  let first = null;
  for (let i = 0; i < Math.min(tB.length, tI.length); i++) {
    const keys = ['px', 'py', 'camX', 'camY', 'sw', 'swx', 'swy', 'rng', 'time', 'chest'];
    const dk = keys.filter((k) => tB[i][k] !== tI[i][k]);
    const e0d = JSON.stringify(tB[i].e0) !== JSON.stringify(tI[i].e0);
    if (dk.length || e0d) { first = { i, dk, e0d, b: tB[i], ii: tI[i] }; break; }
  }
  console.log(`trace first divergence: ${first ? JSON.stringify(first) : 'none in traced window'}`);
  if (first) {
    const lo = Math.max(0, first.i - 2);
    for (let i = lo; i < Math.min(first.i + 3, tB.length, tI.length); i++) console.log(` step${i} B=${JSON.stringify(tB[i])}\n          I=${JSON.stringify(tI[i])}`);
  }
}
fs.writeFileSync('gfx-audit/f2-chest-test-results.json', JSON.stringify({ results, fails }, null, 2));
await browser.close().catch(() => {});
if (staticServer) stopStatic(staticServer);
if (fails.length) { console.log(`\nF2-CHEST-TEST-FAIL\n${fails.join('\n')}`); process.exit(1); }
console.log('\nF2-CHEST-TEST-PASS');
process.exit(0);
