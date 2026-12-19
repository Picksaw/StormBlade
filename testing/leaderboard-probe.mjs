/**
 * Leaderboard performance probe — measures, per platform profile:
 *   - time until the menu appears and until the first SERVER-confirmed row
 *     is painted (time-to-correct-leaderboard)
 *   - every leaderboard API request (path, start offset, duration)
 *   - request counts for: startup, cold mode switches, rapid switching,
 *     repeat switching inside a short window
 *
 * Usage: node testing/leaderboard-probe.mjs <browser|electron|android> [label]
 * Output: one JSON line on stdout (label defaults to the profile name).
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { startStatic, stopStatic, startApi, stopApi, setApiMode, API_HOST } from './server.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_PROFILE = process.argv[2] || 'browser';
// Accept 'android' / 'android-throttled' (shaping must actually engage!).
const PROFILE = RAW_PROFILE.startsWith('android') ? 'android' : RAW_PROFILE;
const LABEL = process.argv[3] || RAW_PROFILE;
const GAME = 'http://127.0.0.1:8080/StormBlade/';
const FILE_URL = 'file://' + path.join(root, 'dist-app', 'index.html');
const MODE_LABEL = {
  battle: 'BATTLE MODE',
  halls: 'HALLS OF BOSSES',
  outlands: 'OUTLANDS',
};
// Live menu empty state = t.emptyBoard (Ui.tsx's "NO LEGENDS YET" is the
// unused legacy StartScreen).
const EMPTY_TEXT = 'No records yet';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

startStatic();
startApi();
setApiMode('ok');

const exe = await sparticuz.executablePath();
const args = sparticuz.args
  .filter((a) => a !== '--disable-web-security')
  .concat([
    '--no-sandbox',
    `--host-resolver-rules=MAP ${API_HOST} 127.0.0.1:8443`,
    '--ignore-certificate-errors',
  ]);
const browser = await chromium.launch({
  executablePath: exe,
  args,
  headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib' },
});

const out = { profile: PROFILE, label: LABEL, errors: [] };

try {
  const ctxOpts =
    PROFILE === 'android'
      ? {
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 3,
          isMobile: true,
          hasTouch: true,
          userAgent:
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
        }
      : { viewport: { width: 1280, height: 720 } };
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);

  // ---- request capture (leaderboard API only) ----
  const apiReqs = [];
  const t0 = Date.now();
  await cdp.send('Network.enable');
  const pending = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!e.request.url.includes(API_HOST)) return;
    const u = new URL(e.request.url);
    const key = e.requestId;
    pending.set(key, { path: u.pathname + u.search, method: e.request.method, start: Date.now() - t0 });
  });
  const finish = (e, ok) => {
    const p = pending.get(e.requestId);
    if (!p) return;
    pending.delete(e.requestId);
    p.dur = Date.now() - t0 - p.start;
    p.ok = ok;
    apiReqs.push(p);
  };
  cdp.on('Network.loadingFinished', (e) => finish(e, true));
  cdp.on('Network.loadingFailed', (e) => finish(e, false));

  // ---- device shaping (android profile): slow network + CPU ----
  if (PROFILE === 'android') {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 180,
      downloadThroughput: 1.5 * 1024 * 1024 / 8,
      uploadThroughput: 750 * 1024 / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // preflight: prove shaping is actually active (expect >= latency 180ms)
    out.throttlePreflightMs = await page.evaluate(async () => {
      const t = performance.now();
      try {
        await fetch(`https://${location.hostname}:8443/_debug`, { credentials: 'omit' });
      } catch {
        /* ignore */
      }
      return Math.round(performance.now() - t);
    });
  }

  // ---- navigate ----
  const url = PROFILE === 'electron' ? FILE_URL : GAME;
  page.on('pageerror', (e) => out.errors.push(String(e).slice(0, 160)));
  await page.goto(url, { waitUntil: 'load' });

  const waitServerRow = () =>
    page.locator('[aria-label="podium"]', { hasText: 'SERVERPROBE' }).first().waitFor({ state: 'visible', timeout: 30000 });
  const waitEmpty = () =>
    page.locator(`text=${EMPTY_TEXT}`).first().waitFor({ state: 'visible', timeout: 15000 });
  const clickMode = async (m) => {
    await page.locator(`button:has-text("${MODE_LABEL[m]}")`).first().click();
  };
  const snap = () => apiReqs.slice();

  // menu visible?
  await page.locator('[aria-label="podium"]').first().waitFor({ state: 'visible', timeout: 20000 });
  out.tMenuMs = Date.now() - t0;

  // ---- phase 1: startup → first server-confirmed row ----
  await waitServerRow();
  out.tServerRowMs = Date.now() - t0;
  const startup = snap();
  out.startup = { count: startup.length, reqs: startup };

  // ---- skip the intro overlay so clicks reach the menu (first launch only) ----
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('video'), null, { timeout: 8000 }).catch(() => {});

  // ---- phase 2: cold switches (battle → halls → outlands → battle) ----
  const mark2 = snap().length;
  await clickMode('halls');
  await waitEmpty();
  await clickMode('outlands');
  await waitEmpty();
  await clickMode('battle');
  await waitServerRow();
  await sleep(300);
  out.coldSwitch = { count: snap().length - mark2, reqs: snap().slice(mark2) };

  // ---- phase 3: rapid switching (6 clicks, ~120ms apart), end on halls ----
  const mark3 = snap().length;
  const seq = ['halls', 'outlands', 'battle', 'halls', 'outlands', 'battle'];
  for (const m of seq) {
    await clickMode(m);
    await sleep(120);
  }
  await clickMode('halls');
  await sleep(2500);
  // final board must match the LAST selected mode (halls = empty)
  const hallsEmpty = await page.locator(`text=${EMPTY_TEXT}`).first().isVisible().catch(() => false);
  const podiumBattleLeak = await page.locator('[aria-label="podium"]', { hasText: 'SERVERPROBE' }).first().isVisible().catch(() => false);
  out.rapid = { count: snap().length - mark3, reqs: snap().slice(mark3), finalStateOk: hallsEmpty && !podiumBattleLeak };

  // ---- phase 4: repeat switching inside a short window (cache behaviour) ----
  const mark4 = snap().length;
  await clickMode('battle');
  await waitServerRow();
  await clickMode('halls');
  await waitEmpty();
  await clickMode('battle');
  await waitServerRow();
  await sleep(300);
  out.repeat = { count: snap().length - mark4, reqs: snap().slice(mark4) };

  out.totalApiRequests = apiReqs.length;
  out.apiDurationsMs = apiReqs.filter((r) => r.path.includes('/board') || r.path === '/?mode=battle' || r.path === '/').map((r) => r.dur);
} catch (e) {
  out.fatal = String(e).slice(0, 300);
} finally {
  console.log(JSON.stringify(out, null, 1));
  await browser.close().catch(() => {});
  stopStatic();
  stopApi();
  setApiMode('ok');
}
