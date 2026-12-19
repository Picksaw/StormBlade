/**
 * Leaderboard regression suite — deterministic client-side scenarios against
 * the mock API with controllable latency/failure knobs (setApiDelay /
 * setApiMode):
 *   slow responses · out-of-order & rapid mode switching · request dedup ·
 *   startup/auth overlap · logout/login · offline & recovery ·
 *   cached-then-fresh · Battle→Halls→Outlands→Battle · multiple accounts ·
 *   empty leaderboards · API errors and malformed responses.
 *
 * Verifies: no old response overwrites newer selected-mode data; no
 * cross-mode record leakage; cached rows never masquerade as fresh; loading
 * always resolves; the offline board stays intact.
 *
 * Complements — and must never weaken — race-e2e / local-scores / e2e.
 * Run: node testing/leaderboard-e2e.mjs
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import https from 'node:https';
import { execSync } from 'node:child_process';
import {
  startStatic,
  stopStatic,
  startApi,
  stopApi,
  setApiMode,
  setApiDelay,
  apiDebug,
  API_HOST,
  API_PORT,
} from './server.mjs';

/** Talk to the mock leaderboard API directly (seed data / account setup). */
function apiCall(path, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = https.request(
      {
        host: '127.0.0.1',
        port: API_PORT,
        path,
        method: body ? 'POST' : 'GET',
        rejectUnauthorized: false,
        headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
      },
      (r) => {
        let d = '';
        r.on('data', (c) => (d += c));
        r.on('end', () => {
          let j = null;
          try {
            j = JSON.parse(d);
          } catch {
            /* raw stays below */
          }
          resolve({ status: r.statusCode, body: j, raw: d });
        });
      },
    );
    req.on('error', (e) => resolve({ status: 0, body: null, raw: String(e) }));
    if (data) req.write(data);
    req.end();
  });
}

const BASE = 'http://localhost:8080';
const GAME = `${BASE}/StormBlade/`;
const MODE_LABEL = { battle: 'BATTLE MODE', halls: 'HALLS OF BOSSES', outlands: 'OUTLANDS' };

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail: String(detail) });
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  [' + detail + ']' : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('building bundles…');
execSync('npm run build && npm run build:app', { stdio: 'pipe' });
setApiMode('ok');
setApiDelay(0);
startStatic();
startApi();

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

try {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));

  // ---- leaderboard API request capture ----
  const apiReqs = [];
  const t0 = Date.now();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  const pending = new Map();
  // Records are created at START (requestWillBeSent) and completed later —
  // counts must include in-flight requests, otherwise a slow response looks
  // like "no request happened".
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!e.request.url.includes(API_HOST)) return;
    const u = new URL(e.request.url);
    const rec = { path: u.pathname + u.search, method: e.request.method, start: Date.now() - t0, dur: null, ok: null };
    apiReqs.push(rec);
    pending.set(e.requestId, rec);
  });
  const finish = (e, ok) => {
    const p = pending.get(e.requestId);
    if (!p) return;
    pending.delete(e.requestId);
    p.dur = Date.now() - t0 - p.start;
    p.ok = ok;
  };
  cdp.on('Network.loadingFinished', (e) => finish(e, true));
  cdp.on('Network.loadingFailed', (e) => finish(e, false));
  const resetReqs = () => {
    apiReqs.length = 0;
  };
  const boardReqs = () => apiReqs.filter((r) => r.path.startsWith('/board'));
  const byMode = (m) => boardReqs().filter((r) => r.path.includes(`mode=${m}`));

  // ---- helpers ----
  const gotoMenu = async () => {
    await page.goto(GAME, { waitUntil: 'load' });
    await page.keyboard.press('Escape'); // skip intro overlay so clicks land
    await page.waitForFunction(() => !document.querySelector('video'), null, { timeout: 8000 }).catch(() => {});
    await page.locator('button:has-text("Play —")').first().waitFor({ state: 'visible', timeout: 20000 });
  };
  const clickMode = async (m) => {
    await page.locator(`button:has-text("${MODE_LABEL[m]}")`).first().click();
  };
  const chip = async () =>
    (await page.locator('[aria-label="board-sync"]').first().innerText().catch(() => '(missing)')).trim().toUpperCase();
  const chipIs = async (want) => (await chip()).includes(want);
  const serverRow = async (name = 'SERVERPROBE', timeout = 500) =>
    page
      .locator(`text=${name}`)
      .first()
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);
  const emptyBoard = () =>
    page
      .locator('text=No records yet')
      .first()
      .isVisible()
      .catch(() => false);
  const podiumHas = (name) =>
    page
      .locator('[aria-label="podium"]', { hasText: name })
      .first()
      .isVisible()
      .catch(() => false);
  const boardHasContent = async () =>
    (await page.locator('[aria-label="podium"]').first().isVisible().catch(() => false)) || (await emptyBoard());
  const boardDebug = () => page.evaluate(() => (window.__sbBoardDebug ? window.__sbBoardDebug() : 'NO_DEBUG'));
  const invalidate = () =>
    page.evaluate(() => {
      const f = window.__sbInvalidateBoard;
      if (f) f();
      return !!f;
    });
  const uniqueRenderedNames = () =>
    page.evaluate(() => {
      const podium = [...document.querySelectorAll('[aria-label="podium"]')].map((n) => n.innerText);
      const rows = [...document.querySelectorAll('[aria-label="board-sync"] ~ * table tr, table tr')]
        .map((n) => n.innerText.split('\n')[0])
        .filter(Boolean);
      return { podiumText: podium.join(' | '), rowsText: rows.slice(0, 20).join(' | ') };
    });

  // ================================================================
  // P1 — slow startup: local board first, one request, honest chip
  // ================================================================
  console.log('\n— P1 slow startup —');
  setApiMode('ok');
  setApiDelay(1200);
  resetReqs();
  await gotoMenu();
  // menu is up while the board request is still delayed:
  const localDuringSync = await emptyBoard();
  const chipDuringSync = await chip();
  check(
    'P1 local/empty board renders immediately while request is pending',
    localDuringSync && chipIs('SYNC'),
    `empty=${localDuringSync} chip=${chipDuringSync}`,
  );
  const gotRow = await serverRow('SERVERPROBE', 8000);
  const chipAfter = await chip();
  check('P1 loading resolves to server row + ONLINE chip', gotRow && chipIs('ONLINE'), `chip=${chipAfter}`);
  const startup = boardReqs();
  const rootGets = apiReqs.filter((r) => r.path === '/' || r.path.startsWith('/?'));
  check(
    'P1 startup issues exactly ONE board request and no legacy root GET',
    startup.length === 1 && rootGets.length === 0,
    JSON.stringify({ board: startup.map((r) => r.path), root: rootGets.length }),
  );
  setApiDelay(0);

  // ================================================================
  // P2 — rapid + out-of-order switching, cycle, cross-mode isolation
  // ================================================================
  console.log('\n— P2 rapid/out-of-order switching (Battle→Halls→Outlands→Battle) —');
  setApiDelay(700);
  resetReqs();
  // halls fetched first while its response is still in flight when the
  // second halls click lands (dedup), battle/outlands already cached (TTL)
  const seq = ['halls', 'halls', 'outlands', 'battle', 'halls', 'outlands', 'battle', 'halls'];
  for (const m of seq) {
    await clickMode(m);
    await sleep(300);
  }
  await sleep(2500); // let every delayed response land
  const hallsEmpty = await emptyBoard();
  const leak = await podiumHas('SERVERPROBE');
  check(
    'P2 final mode (Halls) correct after rapid switches — no Battle rows leaked',
    hallsEmpty && !leak,
    `empty=${hallsEmpty} leak=${leak}`,
  );
  check('P2 chip settles (not stuck syncing)', !(await chipIs('SYNC')), `chip=${await chip()}`);
  check(
    'P2 ≤1 request per mode despite 8 clicks (dedup + TTL)',
    byMode('halls').length <= 1 && byMode('outlands').length <= 1 && byMode('battle').length <= 1,
    JSON.stringify({ halls: byMode('halls').length, outlands: byMode('outlands').length, battle: byMode('battle').length }),
  );
  setApiDelay(0);

  // ================================================================
  // P3 — overlapping same-mode refreshes share one request
  // ================================================================
  console.log('\n— P3 same-mode overlap dedup —');
  setApiDelay(1500);
  const inv3 = await invalidate();
  resetReqs();
  await clickMode('battle');
  await sleep(150);
  const dbgAfterClick1 = await boardDebug();
  await clickMode('battle'); // still in flight → must share, not stack
  await sleep(150);
  check(
    'P3 double-trigger while in flight = 1 request',
    inv3 && byMode('battle').length === 1,
    `inv=${inv3} dbg1=${JSON.stringify(dbgAfterClick1)} all=${JSON.stringify(apiReqs)} chip=${await chip()}`,
  );
  const p3row = await serverRow('SERVERPROBE', 8000);
  check('P3 loading still resolves after dedup', p3row && (await chipIs('ONLINE')), `chip=${await chip()}`);
  setApiDelay(0);

  // ================================================================
  // P4 — cached-then-fresh: TTL skips, invalidation refetches
  // ================================================================
  console.log('\n— P4 cached vs fresh —');
  const reg = await apiCall('/register', { user: 'lbalpha', pass: 'pass1234' });
  const sub = await apiCall('/submit', {
    user: 'lbalpha',
    token: reg.body?.token || '',
    mode: 'battle',
    score: 123456,
    wave: 42,
    runId: 'lb-reg-1',
    platform: 'pc',
  });
  check('P4 seed row submitted for lbalpha', sub.status === 200 && sub.body?.ok === true, JSON.stringify(sub.body));
  resetReqs();
  await clickMode('halls');
  await sleep(300);
  await clickMode('battle'); // within TTL → paint-only, no refetch
  await sleep(600);
  const staleHidden = !(await podiumHas('lbalpha'));
  check(
    'P4 within TTL: no refetch, fresh server row NOT yet shown (cache not fake-fresh)',
    byMode('battle').length === 0 && staleHidden,
    `reqs=${byMode('battle').length} rowShown=${!staleHidden}`,
  );
  const invOk = await invalidate();
  resetReqs();
  await clickMode('halls');
  await sleep(300);
  await clickMode('battle');
  const freshShown = await serverRow('lbalpha', 5000);
  check(
    'P4 after invalidation: refetch happens and the fresh row appears',
    invOk && byMode('battle').length === 1 && freshShown,
    `inv=${invOk} reqs=${byMode('battle').length} row=${freshShown}`,
  );

  // ================================================================
  // P5 — login while startup request is in flight
  // ================================================================
  console.log('\n— P5 startup/auth overlap —');
  setApiDelay(1000);
  resetReqs();
  await page.reload({ waitUntil: 'load' });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('video'), null, { timeout: 8000 }).catch(() => {});
  await page.locator('button:has-text("Play —")').first().waitFor({ state: 'visible', timeout: 20000 });
  // log in while the startup board request is still pending
  await page.locator('button:has-text("Sign In / Register")').click();
  const authPanel = page.locator('div.panel:has-text("STORM ACCOUNT")');
  await authPanel.waitFor({ state: 'visible', timeout: 5000 });
  await authPanel.locator('button:has-text("Sign In")').first().click();
  await authPanel.locator('input[placeholder="English letters only"]').fill('lbalpha');
  await authPanel.locator('input[type="password"]').fill('pass1234');
  await authPanel.locator('input[type="password"]').press('Enter');
  const signedIn = await page
    .locator('button:has-text("Sign Out")')
    .first()
    .waitFor({ state: 'visible', timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  const p5row = await serverRow('SERVERPROBE', 8000);
  const p5dbg = await boardDebug();
  check(
    'P5 login during startup: signed in, board settles ONLINE, still ONE board request',
    signedIn && p5row && (await chipIs('ONLINE')) && byMode('battle').length <= 1,
    `signed=${signedIn} boardReqs=${JSON.stringify(boardReqs())} dbg=${JSON.stringify(p5dbg)} chip=${await chip()}`,
  );
  setApiDelay(0);

  // ================================================================
  // P6 — logout/login/multiple accounts: no redundant fetches, no dupes
  // ================================================================
  console.log('\n— P6 logout/login + multiple accounts —');
  resetReqs();
  await page.locator('button:has-text("Sign Out")').first().click();
  await page.locator('button:has-text("Sign In / Register")').first().waitFor({ state: 'visible', timeout: 5000 });
  await sleep(700);
  check(
    'P6 logout is paint-only (no board refetch inside TTL) and chip stays settled',
    boardReqs().length === 0 && !(await chipIs('SYNC')),
    `reqs=${boardReqs().length} chip=${await chip()}`,
  );
  // back in as lbalpha
  const auth1 = page.locator('div.panel:has-text("STORM ACCOUNT")');
  await page.locator('button:has-text("Sign In / Register")').click();
  await auth1.waitFor({ state: 'visible', timeout: 5000 });
  await auth1.locator('button:has-text("Sign In")').first().click();
  await auth1.locator('input[placeholder="English letters only"]').fill('lbalpha');
  await auth1.locator('input[type="password"]').fill('pass1234');
  await auth1.locator('input[type="password"]').press('Enter');
  await page.locator('button:has-text("Sign Out")').first().waitFor({ state: 'visible', timeout: 10000 });
  const alphaVisible = await podiumHas('lbalpha');
  // second account on the same device
  await page.locator('button:has-text("Sign Out")').first().click();
  await page.locator('button:has-text("Sign In / Register")').first().waitFor({ state: 'visible', timeout: 5000 });
  const auth2 = page.locator('div.panel:has-text("STORM ACCOUNT")');
  await page.locator('button:has-text("Sign In / Register")').click();
  await auth2.waitFor({ state: 'visible', timeout: 5000 });
  await auth2.locator('button:has-text("Create Account")').first().click();
  await auth2.locator('input[placeholder="English letters only"]').fill('lbbeta');
  await auth2.locator('input[type="password"]').fill('pass1234');
  await auth2.locator('input[type="password"]').press('Enter');
  const betaIn = await page
    .locator('button:has-text("Sign Out")')
    .first()
    .waitFor({ state: 'visible', timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  await sleep(700);
  const names = await uniqueRenderedNames();
  const dupPodium = (() => {
    const list = names.podiumText.split(' | ').filter(Boolean);
    return new Set(list).size !== list.length;
  })();
  check(
    'P6 second account logs in; global board intact; no duplicate rendered records',
    alphaVisible && betaIn && (await serverRow('SERVERPROBE', 3000)) && !dupPodium,
    `alpha=${alphaVisible} beta=${betaIn} dup=${dupPodium} pod=${names.podiumText.slice(0, 120)}`,
  );
  check('P6 auth churn fires no redundant board requests', boardReqs().length <= 1, `reqs=${boardReqs().length}`);

  // ================================================================
  // P7 — offline: honest OFFLINE chip + local board, then recovery
  // ================================================================
  console.log('\n— P7 offline/recovery —');
  setApiMode('down');
  resetReqs();
  await page.reload({ waitUntil: 'load' });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('video'), null, { timeout: 8000 }).catch(() => {});
  await page.locator('button:has-text("Play —")').first().waitFor({ state: 'visible', timeout: 20000 });
  await sleep(1500); // let the startup request fail
  const offChip = await chipIs('OFFLINE');
  const offLocal = await boardHasContent(); // device rows or empty state — either is a valid local board
  const offLeak = await serverRow('SERVERPROBE', 300);
  check(
    'P7 offline launch: OFFLINE chip, local board visible, no stale server rows',
    offChip && offLocal && !offLeak,
    `chip=${await chip()} content=${offLocal} leak=${offLeak}`,
  );
  setApiMode('ok');
  await clickMode('halls');
  await sleep(900);
  await clickMode('battle');
  const backRow = await serverRow('SERVERPROBE', 5000);
  check('P7 recovery: server rows return, chip ONLINE', backRow && (await chipIs('ONLINE')), `chip=${await chip()}`);

  // ================================================================
  // P8 — API errors & malformed responses
  // ================================================================
  console.log('\n— P8 error/malformed API —');
  setApiMode('getfail');
  await invalidate();
  resetReqs();
  await clickMode('halls');
  await sleep(1200);
  const failChip = await chipIs('OFFLINE');
  const failOk = (await emptyBoard()) || (await serverRow('SERVERPROBE', 300));
  check('P8 GET 500 → OFFLINE chip, board still usable, no crash', failChip && failOk && pageErrors.length === 0, `chip=${await chip()} errs=${pageErrors.length}`);
  setApiMode('malformed');
  await invalidate();
  resetReqs();
  await clickMode('battle');
  await sleep(1200);
  const malChip = await chipIs('OFFLINE');
  const malOk = (await serverRow('SERVERPROBE', 300)) || (await boardHasContent());
  check('P8 malformed body → OFFLINE chip, no crash, rows not corrupted', malChip && malOk && pageErrors.length === 0, `chip=${await chip()} errs=${pageErrors.length}`);
  setApiMode('ok');
  await invalidate();
  resetReqs();
  await clickMode('halls');
  await sleep(800);
  await clickMode('battle');
  const recRow = await serverRow('SERVERPROBE', 5000);
  check('P8 recovery to OK → ONLINE + server rows', recRow && (await chipIs('ONLINE')), `chip=${await chip()}`);

  // ================================================================
  // P9 — empty leaderboards (Halls / Outlands) with settled chip
  // ================================================================
  console.log('\n— P9 empty boards —');
  await clickMode('halls');
  await sleep(900);
  const hallsEmpty2 = await emptyBoard();
  const hallsLeak = await serverRow('SERVERPROBE', 300);
  const hallsChip = await chip();
  check(
    'P9 Halls: empty state + settled chip + no Battle rows',
    hallsEmpty2 && !hallsLeak && !hallsChip.includes('SYNC'),
    `chip=${hallsChip} leak=${hallsLeak}`,
  );
  await clickMode('outlands');
  await sleep(900);
  const outEmpty = await emptyBoard();
  const outLeak = await serverRow('SERVERPROBE', 300);
  check('P9 Outlands: empty state + no rows from other modes', outEmpty && !outLeak, `empty=${outEmpty} leak=${outLeak}`);

  // ================================================================
  // P10 — final full cycle, request budget, global health
  // ================================================================
  console.log('\n— P10 final cycle —');
  await invalidate();
  resetReqs();
  for (const m of ['battle', 'halls', 'outlands', 'battle']) {
    await clickMode(m);
    await sleep(600);
  }
  const finalRow = await serverRow('SERVERPROBE', 5000);
  const finalChip = await chip();
  check(
    'P10 Battle→Halls→Outlands→Battle ends correct + ONLINE',
    finalRow && finalChip.includes('ONLINE') && !(await emptyBoard()),
    `chip=${finalChip}`,
  );
  check(
    'P10 cycle issues ≤1 request per mode (≤3 total)',
    byMode('battle').length <= 1 && byMode('halls').length <= 1 && byMode('outlands').length <= 1 && boardReqs().length <= 3,
    JSON.stringify({ battle: byMode('battle').length, halls: byMode('halls').length, outlands: byMode('outlands').length, total: boardReqs().length }),
  );
  const finalNames = await uniqueRenderedNames();
  const dupFinal = (() => {
    const list = finalNames.podiumText.split(' | ').filter(Boolean);
    return new Set(list).size !== list.length;
  })();
  check('P10 no duplicate records rendered', !dupFinal, finalNames.podiumText.slice(0, 160));
  check('P10 zero uncaught page errors across the whole suite', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300));

  // final state sanity on the mock
  const dbg = await apiDebug();
  console.log('\nmock submissions:', dbg.submissions.length, 'boards.battle rows:', dbg.boards.battle.length);
} finally {
  setApiDelay(0);
  setApiMode('ok');
  await browser.close().catch(() => {});
  stopStatic();
  stopApi();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.log('FAILURES:');
  for (const f of failed) console.log('  - ' + f.name + (f.detail ? ' [' + f.detail + ']' : ''));
}
process.exit(failed.length ? 1 : 0);
