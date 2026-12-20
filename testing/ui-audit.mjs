#!/usr/bin/env node
/**
 * testing/ui-audit.mjs — Android-shaped UI audit: screenshots + programmatic
 * layout checks (geometry from real DOM rects, no pixel guessing).
 *
 * What it verifies, per viewport profile:
 *   1. Touch cluster (mirror of src/game/input.ts touchCluster):
 *      - Throw(b0)/Slash(b1)/Portal(b2) circles pairwise separated, on-screen;
 *      - circle-vs-rect overlap against DOM HUD elements
 *        ([aria-label] minimap, vitals, run-status, pause, sound).
 *   2. Minimap: inside viewport, bottom edge anchored ABOVE the cluster line
 *      (vh - mm.bottom >= topFromBottom), no overlap with HUD panels,
 *      present in Outlands, ABSENT in Battle (mode isolation).
 *   3. HUD style: vitals panel bg alpha — compact 0.45 (android) vs legacy
 *      0.65 (desktop), proving the compact prop wiring per platform;
 *      outlands expects 0 (scrim removed — chip row grew the panel).
 *   4. Settings: panel within viewport, no horizontal document overflow,
 *      switch/slider touch-target sizes recorded, footer Close reachable after
 *      scrolling the overlay, fa/RTL layout has no overflow or left-clipping,
 *      a changed setting survives reload (persistence).
 *
 * Usage:
 *   node testing/ui-audit.mjs [prefix]     # shot filename prefix (default: head)
 * Env:
 *   SB_STRICT=1   also FAIL when HEAD-only hooks (aria-label vitals/run-status)
 *                 are missing — set for HEAD runs; leave unset for the 07f7d45
 *                 baseline worktree (those hooks do not exist there).
 *   SB_SHOTS_DIR  output directory (default: testing/shots)
 *
 * Exit 0 = no FAIL findings (WARN/INFO still printed).
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { startStatic, stopStatic, startApi, stopApi, setApiMode } from './server.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PREFIX = process.argv[2] || 'head';
const SHOTS_DIR = process.env.SB_SHOTS_DIR || 'testing/shots';
const STRICT = process.env.SB_STRICT === '1';
const GAME_URL = 'http://127.0.0.1:8080/StormBlade/';
// Settings overlay: the only .overlay-scroll that contains range inputs —
// present on HEAD (with dialog hook) and on the 07f7d45 baseline alike.
const SETTINGS_OVERLAY = '.overlay-scroll:has(input[type="range"])';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const PROFILES = [
  { name: 'small-land', w: 640, h: 360, android: true },
  { name: 'iphone-land', w: 812, h: 375, android: true },
  { name: 'tall-land', w: 932, h: 430, android: true },
  { name: 'tablet-land', w: 1024, h: 768, android: true },
  { name: 'phone-port', w: 390, h: 844, android: true, extras: ['rtl', 'persistence'] },
  { name: 'small-port', w: 360, h: 640, android: true },
  { name: 'desktop', w: 1280, h: 720, android: false },
];

/** @type {{sev:string,profile:string,where:string,msg:string}[]} */
const findings = [];
const measures = {};
const add = (sev, profile, where, msg) => findings.push({ sev, profile, where, msg });

/* ---------------------------------------------------------------- in-page */

// Mirrors touchCluster() from src/game/input.ts — safe-area insets are 0 in
// this headless-browser environment (env() probes resolve to 0px).
function inPageAudit(expectTouch) {
  const vw = innerWidth;
  const vh = innerHeight;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const R = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1) };
  };

  const mm = R('[aria-label="minimap"]');
  const vitals = R('[aria-label="vitals"]');
  const runStatus = R('[aria-label="run-status"]');
  const portal = R('[aria-label="portal-bar"]');
  const storm = R('[aria-label="storm-level"]');
  const pause = R('[aria-label="pause"]');
  const sound = R('[aria-label="sound"]');

  // ── touch cluster mirror (input.ts touchCluster, insets = 0) ──
  const mx = clamp(vw * 0.04, 14, 40);
  const my = clamp(vh * 0.07, 16, 44);
  const r0 = clamp(Math.min(vw, vh) * 0.088, 40, 54);
  const r1 = clamp(Math.min(vw, vh) * 0.072, 34, 46);
  const r2 = clamp(Math.min(vw, vh) * 0.06, 26, 36);
  const b0 = { x: vw - mx - r0, y: vh - my - r0, r: r0 }; // blink / throw
  const d01 = r0 + r1 + 10;
  const b1 = { x: b0.x - d01 * 0.78, y: b0.y - d01 * 0.62, r: r1 }; // slash / recall
  const d12 = r1 + r2 + 8;
  const b2 = { x: b1.x - d12 * 0.72, y: b1.y - d12 * 0.72, r: r2 }; // portal (hidden until ready)
  const topFromBottom = my + r0 + d01 * 0.62 + r1;

  const out = [];
  const circDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const circRect = (c, rc) => {
    if (!rc) return false;
    const cx = clamp(c.x, rc.l, rc.r);
    const cy = clamp(c.y, rc.t, rc.b);
    return Math.hypot(cx - c.x, cy - c.y) < c.r;
  };
  const rr = (a, b) => !!(a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b);
  const onScreen = (c) => c.x - c.r >= -1 && c.x + c.r <= vw + 1 && c.y - c.r >= -1 && c.y + c.r <= vh + 1;

  if (expectTouch) {
    if (circDist(b0, b1) < b0.r + b1.r) out.push('throw-vs-slash circles overlap');
    if (circDist(b0, b2) < b0.r + b2.r) out.push('throw-vs-portal circles overlap');
    if (circDist(b1, b2) < b1.r + b2.r) out.push('slash-vs-portal circles overlap');
    const named = [
      ['throw', b0],
      ['slash', b1],
      ['portal', b2],
    ];
    const hud = [
      ['minimap', mm],
      ['vitals', vitals],
      ['run-status', runStatus],
      ['pause', pause],
      ['sound', sound],
    ];
    for (const [n, c] of named) {
      if (!onScreen(c)) out.push(`${n} circle off-screen`);
      for (const [hn, rc] of hud) if (circRect(c, rc)) out.push(`${n} overlaps ${hn}`);
    }
    if (mm) {
      if (mm.l < -1 || mm.r > vw + 1 || mm.t < -1 || mm.b > vh + 1) out.push('minimap clipped by viewport');
      if (vh - mm.b < topFromBottom - 1)
        out.push(`minimap below cluster line (bottomGap=${(vh - mm.b).toFixed(0)} < topFromBottom=${topFromBottom.toFixed(0)})`);
      for (const [hn, rc] of [
        ['vitals', vitals],
        ['run-status', runStatus],
        ['pause', pause],
        ['portal-bar', portal],
        ['storm-level', storm],
      ])
        if (rr(mm, rc)) out.push(`minimap overlaps ${hn}`);
    }
    if (rr(vitals, runStatus)) out.push('vitals overlaps run-status');
    if (rr(vitals, portal)) out.push('vitals overlaps portal-bar');
    if (rr(vitals, storm)) out.push('vitals overlaps storm-level');
    if (rr(portal, storm)) out.push('portal-bar overlaps storm-level');
  }

  // compact-vs-legacy style probe (works on both platforms)
  let bgAlpha = null;
  const vpEl = document.querySelector('[aria-label="vitals"]');
  if (vpEl) {
    const m = getComputedStyle(vpEl).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const p = m[1].split(',').map(Number);
      bgAlpha = p.length > 3 ? p[3] : 1;
    }
  }

  return {
    vw,
    vh,
    topFromBottom: +topFromBottom.toFixed(1),
    cluster: { b0, b1, b2, d01, d12 },
    rects: { mm, vitals, runStatus, portal, storm, pause, sound },
    bgAlpha,
    findings: out,
  };
}

function inPageSettingsAudit() {
  const vw = innerWidth;
  const vh = innerHeight;
  const overlay = document.querySelector('.overlay-scroll:has(input[type="range"])');
  const panel = overlay && overlay.querySelector('.sb2-panel');
  if (!panel) return { error: 'settings panel not found' };
  const pr = panel.getBoundingClientRect();
  const doc = document.documentElement;
  const switches = [...document.querySelectorAll('.sb2-toggle')].map((t) => {
    const r = t.getBoundingClientRect();
    return { label: t.getAttribute('aria-label') || '?', w: Math.round(r.width), h: Math.round(r.height) };
  });
  const sliders = [...document.querySelectorAll('input[type="range"]')].map((s) => {
    const r = s.getBoundingClientRect();
    return { label: s.getAttribute('aria-label') || '?', h: Math.round(r.height) };
  });
  const overlayQ = overlay; // (defined above)
  const dirEl = [...document.querySelectorAll('#root [dir]')].pop();
  return {
    vw,
    vh,
    panel: {
      l: Math.round(pr.left),
      t: Math.round(pr.top),
      r: Math.round(pr.right),
      b: Math.round(pr.bottom),
      h: Math.round(pr.height),
    },
    docHOverflow: doc.scrollWidth - doc.clientWidth,
    overlayScroll: overlay ? overlay.scrollHeight - overlay.clientHeight : null,
    switches,
    sliders,
    rowCount: document.querySelectorAll('.sb2-set-row').length,
    dir: dirEl ? dirEl.getAttribute('dir') : document.documentElement.dir || 'ltr',
  };
}

/* ----------------------------------------------------------------- driver */

async function shot(page, name) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOTS_DIR, `${PREFIX}-${name}.png`) });
}

async function bootMenu(page, profile) {
  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape').catch(() => {});
  try {
    await page.waitForSelector('button[aria-label="settings"]', { timeout: 15000 });
  } catch {
    add('FAIL', profile, 'boot', 'menu did not appear (no button[aria-label=settings])');
    throw new Error('boot failed');
  }
}

async function openSettings(page, profile) {
  await page.click('button[aria-label="settings"]');
  try {
    await page.waitForSelector(SETTINGS_OVERLAY, { timeout: 5000 });
  } catch {
    add('FAIL', profile, 'settings', 'settings panel did not open');
    throw new Error('settings open failed');
  }
  await page.waitForTimeout(400); // let sb2-enter animation settle for stable rects
}

async function closeSettings(page, profile) {
  await page.click('button[aria-label="close"]');
  try {
    await page.waitForSelector(SETTINGS_OVERLAY, { state: 'detached', timeout: 5000 });
  } catch {
    add('FAIL', profile, 'settings', 'settings panel did not close');
    throw new Error('settings close failed');
  }
}

function checkSettings(profile, a, where) {
  if (a.error) {
    add('FAIL', profile, where, a.error);
    return;
  }
  if (a.panel.r > a.vw + 1) add('FAIL', profile, where, `panel right-clipped (r=${a.panel.r} > vw=${a.vw})`);
  if (a.panel.l < -1) add('FAIL', profile, where, `panel left-clipped (l=${a.panel.l})`);
  if (a.docHOverflow > 1) add('FAIL', profile, where, `document horizontal overflow ${a.docHOverflow}px`);
  if (a.rowCount < 6) add('WARN', profile, where, `only ${a.rowCount} setting rows found`);
  const minSwitch = a.switches.length ? Math.min(...a.switches.map((s) => s.h)) : null;
  const minSlider = a.sliders.length ? Math.min(...a.sliders.map((s) => s.h)) : null;
  // comfortable touch targets: interactive settings controls must be >= 24px
  if (minSwitch !== null && minSwitch < 24) add('FAIL', profile, where, `switch touch target only ${minSwitch}px tall`);
  if (minSlider !== null && minSlider < 24) add('FAIL', profile, where, `slider touch target only ${minSlider}px tall`);
  measures[`${profile}-${where}`] = {
    panel: a.panel,
    docHOverflow: a.docHOverflow,
    overlayScroll: a.overlayScroll,
    minSwitchH: minSwitch,
    minSliderH: minSlider,
    rowCount: a.rowCount,
    dir: a.dir,
  };
}

async function auditCombat(page, profile, expectTouch, where) {
  await page.waitForTimeout(350);
  const a = await page.evaluate(inPageAudit, expectTouch);
  for (const f of a.findings) add('FAIL', profile, where, f);
  measures[`${profile}-${where}`] = {
    vw: a.vw,
    vh: a.vh,
    topFromBottom: a.topFromBottom,
    bgAlpha: a.bgAlpha,
    mm: a.rects.mm,
    vitals: a.rects.vitals,
    b0: { x: Math.round(a.cluster.b0.x), y: Math.round(a.cluster.b0.y), r: a.cluster.b0.r },
    b1: { x: Math.round(a.cluster.b1.x), y: Math.round(a.cluster.b1.y), r: a.cluster.b1.r },
    b2: { x: Math.round(a.cluster.b2.x), y: Math.round(a.cluster.b2.y), r: a.cluster.b2.r },
  };
  // style wiring: compact alpha on android, legacy on desktop — and
  // outlands ships with NO vitals scrim (the growing blessing-chip panel
  // would otherwise read as a full-width black bar)
  if (a.bgAlpha !== null) {
    const want = where === 'outlands' ? 0 : expectTouch ? 0.45 : 0.65;
    if (Math.abs(a.bgAlpha - want) > 0.02)
      add('FAIL', profile, where, `vitals bg alpha ${a.bgAlpha}, expected ${want} (compact=${expectTouch})`);
  } else if (STRICT) {
    add('FAIL', profile, where, 'aria-label="vitals" missing');
  }
  return a;
}

async function enterCombat(page, profile, modeLabel, expectTouch) {
  await page.locator(`button:has-text("${modeLabel}")`).first().click();
  await page.waitForTimeout(250);
  await page.locator('button:has-text("Play —")').first().click();
  try {
    await page.waitForSelector('button[aria-label="pause"]', { timeout: 10000 });
  } catch {
    add('FAIL', profile, 'combat', `did not reach playing state for ${modeLabel}`);
    throw new Error('combat enter failed');
  }
  if (expectTouch) {
    // first real touch flips Input.isTouch=true → touch buttons draw on canvas
    await page.touchscreen.tap(Math.round(page.viewportSize().width * 0.2), Math.round(page.viewportSize().height * 0.55));
  }
  await page.waitForTimeout(2600); // world spawn + HUD settle
}

async function backToMenu(page, profile) {
  await page.click('button[aria-label="pause"]');
  await page.waitForTimeout(350);
  await page.locator('button:has-text("Main Menu")').first().click();
  try {
    await page.waitForSelector('button[aria-label="settings"]', { timeout: 8000 });
  } catch {
    add('FAIL', profile, 'nav', 'did not return to menu from pause');
    throw new Error('back to menu failed');
  }
  await page.waitForTimeout(250);
}

async function runProfile(browser, profile) {
  const { name, w, h, android } = profile;
  const expectTouch = android;
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    isMobile: android,
    hasTouch: android,
    userAgent: android ? ANDROID_UA : DESKTOP_UA,
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => add('WARN', name, 'pageerror', String(e).slice(0, 200)));

  try {
    await bootMenu(page, name);
    await page.waitForTimeout(400);
    await shot(page, `${name}-menu`);

    // ── settings ──
    await openSettings(page, name);
    checkSettings(name, await page.evaluate(inPageSettingsAudit), 'settings');
    await shot(page, `${name}-settings`);
    await closeSettings(page, name);

    // ── extras: RTL (fa) + persistence ──
    if (profile.extras?.includes('rtl')) {
      await page.locator('button:has-text("فارسی")').first().click();
      await page.waitForTimeout(350);
      const dirOk = await page.evaluate(() => [...document.querySelectorAll('#root [dir]')].some((d) => d.getAttribute('dir') === 'rtl'));
      if (!dirOk) add('FAIL', name, 'rtl', 'root dir did not become rtl after language switch');
      await openSettings(page, name);
      checkSettings(name, await page.evaluate(inPageSettingsAudit), 'settings-fa');
      await shot(page, `${name}-settings-fa`);
      await closeSettings(page, name);
      await page.locator('button:has-text("English")').first().click();
      await page.waitForTimeout(350);
      const dirBack = await page.evaluate(() => [...document.querySelectorAll('#root [dir]')].some((d) => d.getAttribute('dir') === 'ltr'));
      if (!dirBack) add('FAIL', name, 'rtl', 'root dir did not return to ltr');
    }

    if (profile.extras?.includes('persistence')) {
      await openSettings(page, name);
      const sw = page.locator('[role="switch"][aria-label*="minimap" i]');
      const before = await sw.getAttribute('aria-checked');
      if (before !== 'true') add('WARN', name, 'persist', `minimap switch starts aria-checked=${before} (expected true)`);
      await sw.click();
      await page.waitForTimeout(150);
      const off = await sw.getAttribute('aria-checked');
      if (off !== 'false') add('FAIL', name, 'persist', 'minimap switch did not toggle off');
      await closeSettings(page, name);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(300);
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForSelector('button[aria-label="settings"]', { timeout: 15000 });
      await openSettings(page, name);
      const after = await page.locator('[role="switch"][aria-label*="minimap" i]').getAttribute('aria-checked');
      if (after !== 'false') add('FAIL', name, 'persist', `setting did not survive reload (aria-checked=${after})`);
      await page.locator('[role="switch"][aria-label*="minimap" i]').click(); // restore ON
      await page.waitForTimeout(150);
      await closeSettings(page, name);
    }

    // ── combat: OUTLANDS (minimap present) ──
    await enterCombat(page, name, 'OUTLANDS', expectTouch);
    const aOut = await auditCombat(page, name, expectTouch, 'outlands');
    if (!aOut.rects.mm) {
      if (STRICT) add('FAIL', name, 'outlands', 'minimap missing in Outlands combat');
      else add('WARN', name, 'outlands', 'minimap missing in Outlands combat (baseline may differ)');
    }
    if (!android && aOut.rects.mm) {
      // legacy desktop anchor: right-4 (16px) / top-56 (224px)
      const { mm } = aOut.rects;
      if (Math.abs(mm.r - (w - 16)) > 8) add('FAIL', name, 'outlands', `desktop minimap right=${mm.r}, expected ~${w - 16} (right-4)`);
      if (mm.t < 180 || mm.t > 300) add('FAIL', name, 'outlands', `desktop minimap top=${mm.t}, expected ~224 (top-56)`);
    }
    await shot(page, `${name}-combat-outlands`);
    await backToMenu(page, name);

    // ── combat: BATTLE (minimap must be absent — mode isolation) ──
    await enterCombat(page, name, 'BATTLE MODE', expectTouch);
    const aBtl = await auditCombat(page, name, expectTouch, 'battle');
    if (aBtl.rects.mm) add('FAIL', name, 'battle', 'minimap visible in Battle (must be Outlands-only)');
    await shot(page, `${name}-combat-battle`);
    await backToMenu(page, name);
  } catch (e) {
    add('FAIL', name, 'driver', String(e && e.message ? e.message : e).slice(0, 300));
    await shot(page, `${name}-ERROR`).catch(() => {});
  } finally {
    await ctx.close().catch(() => {});
  }
}

/* ------------------------------------------------------------------- main */

const staticServer = await startStatic();
startApi();
setApiMode('ok');

let browser;
try {
  const executablePath = await sparticuz.executablePath();
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--host-resolver-rules=MAP 127.0.0.1 127.0.0.1, MAP notstormblade.test 127.0.0.1:8443, EXCLUDE localhost',
      '--disable-web-security',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  for (const p of PROFILES) {
    console.log(`── profile ${p.name} (${p.w}×${p.h}, ${p.android ? 'android' : 'desktop'})`);
    await runProfile(browser, p);
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  await stopStatic(staticServer);
  stopApi();
}

/* --------------------------------------------------------------- summary */

const fails = findings.filter((f) => f.sev === 'FAIL');
const warns = findings.filter((f) => f.sev === 'WARN');
console.log('\n=== ui-audit summary ===');
console.log(`prefix=${PREFIX} strict=${STRICT} profiles=${PROFILES.length}`);
console.log(`FAIL=${fails.length} WARN=${warns.length}`);
for (const f of findings) console.log(`  [${f.sev}] ${f.profile}/${f.where}: ${f.msg}`);
mkdirSync(SHOTS_DIR, { recursive: true });
writeFileSync(join(SHOTS_DIR, `${PREFIX}-audit.json`), JSON.stringify({ prefix: PREFIX, strict: STRICT, findings, measures }, null, 2));
console.log(`shots → ${SHOTS_DIR}/${PREFIX}-*.png  report → ${SHOTS_DIR}/${PREFIX}-audit.json`);
process.exit(fails.length ? 1 : 0);
