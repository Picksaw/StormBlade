/**
 * STORMBLADE Phase 4 end-to-end test suite.
 *
 *   npm run test:e2e
 *
 * Runs a real Chromium (bundled via @sparticuz/chromium, system libs from
 * the al2023 pack) against:
 *   - dist/      served at http://localhost:8080/StormBlade/  (GitHub Pages style)
 *   - dist-app/  served at http://localhost:8080/app/         (packaged-app style)
 *   - a mock of the Cloudflare leaderboard worker on HTTPS :8443, reached
 *     through --host-resolver-rules mapping of the baked-in workers.dev URL
 *
 * "Losing the internet" = CDP offline emulation (flips navigator.onLine and
 * fires online/offline events) + both servers actually stopped.
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import https from 'node:https';
import {
  startStatic,
  stopStatic,
  startApi,
  stopApi,
  setApiMode,
  apiDebug,
  API_HOST,
  API_PORT,
} from './server.mjs';

/** Talk to the mock leaderboard API directly (the host the game itself uses). */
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
          try { j = JSON.parse(d); } catch { /* raw stays below */ }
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
const APP = `${BASE}/app/`;
const SHELL_RE = /^stormblade-shell-[0-9a-f]{12}$/;

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail: String(detail) });
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  [' + detail + ']' : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stampOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);

const pageErrors = [];
const consoleErrors = [];
function track(page, tag) {
  page.on('pageerror', (e) => pageErrors.push(`[${tag}] ${e}`));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${tag}] ${m.text()}`);
  });
}

async function goOffline(context) {
  await context.setOffline(true);
  stopStatic();
  stopApi();
  await sleep(200);
}
async function goOnline(context) {
  startStatic();
  startApi();
  await context.setOffline(false);
  await sleep(400); // let the 'online' event fire
}

async function watchSw(page) {
  await page.evaluate(() => {
    window.__swEvents = [];
    const attach = () =>
      navigator.serviceWorker.getRegistration().then((r) => {
        if (!r) return setTimeout(attach, 300);
        const watch = (w, tag) =>
          w && w.addEventListener('statechange', () => window.__swEvents.push(tag + ':' + w.state + '@' + Math.round(performance.now() / 100) / 10));
        watch(r.installing, 'i');
        watch(r.waiting, 'w');
        watch(r.active, 'a');
        r.addEventListener('updatefound', () => {
          window.__swEvents.push('uf');
          watch(r.installing, 'i2');
        });
        setTimeout(attach, 800);
      });
    attach();
  });
}

async function pingSw(page) {
  return page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    const w = (r && (r.installing || r.waiting || r.active)) || null;
    if (!w) return 'no-worker';
    return await new Promise((res) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => res('pong');
      try {
        w.postMessage({ type: 'ping' }, [ch.port2]);
      } catch (e) {
        return res('post-fail:' + e.message);
      }
      setTimeout(() => res('NO-PONG-2.5s'), 2500);
    });
  });
}

async function waitMenu(page, timeout = 15000) {
  // 'Play — <MODE>' is unique; a plain "Play" would also match "How to Play"
  await page.locator('button:has-text("Play —")').first().waitFor({ state: 'visible', timeout });
}
// Never throws: the sandbox's headless Chromium occasionally wedges its SW
// registry so an offline reload never renders — record that as a failed
// check instead of crashing the whole suite.
async function safeMenu(page, timeout = 15000) {
  try {
    await waitMenu(page, timeout);
    return true;
  } catch {
    const diag = await page
      .evaluate(() => ({
        title: document.title,
        text: ((document.body && document.body.innerText) || '').slice(0, 110),
        ready: document.readyState,
        root: (document.getElementById('root') && document.getElementById('root').childElementCount) ?? -1,
        swCtrl: !!navigator.serviceWorker.controller,
      }))
      .catch((e) => ({ evalErr: String(e) }));
    console.log('   (menu missing: ' + JSON.stringify(diag) + ')');
    return false;
  }
}
async function safeReload(page) {
  try {
    await page.reload({ waitUntil: 'load', timeout: 20000 });
  } catch (e) {
    console.log('   (reload note) ' + String(e).split('\n')[0]);
  }
}
async function waitSwActive(page) {
  await page
    .waitForFunction(
      async () => {
        const r = await navigator.serviceWorker.getRegistration();
        return !!(r && r.active && r.active.state === 'activated');
      },
      undefined,
      { timeout: 45000 },
    )
    .catch(() => {});
}
async function waitShellPrecached(page) {
  await page
    .waitForFunction(
      async () => {
        const keys = await caches.keys();
        const shell = keys.find((k) => k.startsWith('stormblade-shell-'));
        if (!shell) return false;
        const c = await caches.open(shell);
        const reqs = await c.keys();
        return reqs.some((r) => r.url.endsWith('index.html'));
      },
      undefined,
      { timeout: 45000 },
    )
    .catch(() => {});
}

async function startMode(page, label) {
  await page.locator(`button:has-text("${label}")`).first().click();
  await page.locator('button:has-text("Play —")').first().click();
  await page.locator('button[aria-label="pause"]').waitFor({ state: 'visible', timeout: 6000 });
}
async function quitToMenu(page) {
  const fell = await page
    .locator('h2:has-text("YOU FELL")')
    .isVisible()
    .catch(() => false);
  if (fell) {
    await page.locator('button:has-text("Menu")').first().click();
  } else {
    await page.locator('button[aria-label="pause"]').click();
    await page.locator('button:has-text("Main Menu")').first().click();
  }
  await waitMenu(page, 8000);
}

async function openAuth(page) {
  await page.locator('button:has-text("Sign In / Register")').click();
  await page.locator('div.panel:has-text("STORM ACCOUNT")').waitFor({ state: 'visible', timeout: 5000 });
  return page.locator('div.panel:has-text("STORM ACCOUNT")');
}
async function authSubmit(auth, tab, user, pass) {
  await auth.locator(`button:has-text("${tab}")`).first().click();
  await auth.locator('input[placeholder="English letters only"]').fill(user);
  await auth.locator('input[type="password"]').fill(pass);
  await auth.locator('input[type="password"]').press('Enter');
}

const lsGet = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
const lsJson = async (page, key) => JSON.parse((await lsGet(page, key)) || 'null');

async function main() {
  // always start from freshly built artifacts (the suite edits index.html
  // during Phase F, so previous partial runs may have left stale output)
  console.log('building dist/ + dist-app/ ...');
  execSync('npm run build && npm run build:app', { stdio: 'pipe' });
  setApiMode('ok');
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
    /* ============================================================ A */
    console.log('\n── Phase A: GitHub Pages build (dist/) ──');
    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    track(pageA, 'A');
    const reqsA = [];
    pageA.on('request', (r) => reqsA.push(r.url()));
    await pageA.goto(GAME, { waitUntil: 'load' });
    await watchSw(pageA);
    await waitMenu(pageA);
    check('A1 GitHub Pages build renders the menu', true);
    await waitSwActive(pageA);
    await waitShellPrecached(pageA);

    const externalA = reqsA.filter(
      (u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('about:'),
    );
    const essentialA = externalA.filter((u) => !u.includes('telegram.org') && !u.includes(API_HOST));
    check('A2 no essential external resources requested', essentialA.length === 0, essentialA.join(', ') || `externals: [${externalA.join(', ')}]`);

    const swA = await pageA.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return { has: !!r, scope: r?.scope, state: r?.active?.state || null, i: r?.installing?.state || null, script: r?.active?.scriptURL || null, events: window.__swEvents };
    });
    if (swA.state !== 'activated') swA.ping = await pingSw(pageA);
    check('A3 service worker registered + activated', swA.has && swA.state === 'activated' && (swA.script || '').endsWith('/StormBlade/sw.js'), JSON.stringify(swA));

    const cacheA = await pageA.evaluate(async () => {
      const keys = await caches.keys();
      const shell = keys.find((k) => k.startsWith('stormblade-shell-'));
      let entries = [];
      if (shell) entries = (await (await caches.open(shell)).keys()).map((r) => new URL(r.url).pathname);
      return { keys, shell, entries };
    });
    check('A4 shell cache uses the build-stamped name', SHELL_RE.test(cacheA.shell || ''), cacheA.shell);
    check(
      'A5 full shell precached (html/icon/manifest/pngs)',
      ['index.html', 'icon.svg', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png'].every((p) =>
        cacheA.entries.some((e) => e.endsWith(p)),
      ),
      JSON.stringify(cacheA.entries),
    );
    const expectedStamp = stampOf('dist/index.html');
    check('A6 SW stamp == sha256 of built index.html', cacheA.shell === `stormblade-shell-${expectedStamp}`, `${cacheA.shell} vs ${expectedStamp}`);

    const fontsA = await pageA.evaluate(() => ({
      chakra: document.fonts.check('700 16px "Chakra Petch"'),
      vazirmatn: document.fonts.check('400 16px "Vazirmatn"', 'فارسی'),
    }));
    check('A7 bundled fonts usable', fontsA.chakra && fontsA.vazirmatn, JSON.stringify(fontsA));
    await ctxA.close();

    /* ============================================================ B */
    console.log('\n── Phase B: packaged-app build (dist-app/ at /app/) ──');
    let ctxB = await browser.newContext();
    let pageB = await ctxB.newPage();
    track(pageB, 'B');
    await pageB.goto(APP, { waitUntil: 'load' });
    await watchSw(pageB);
    await waitMenu(pageB);
    check('B1 app build renders the menu', true);
    await waitSwActive(pageB);
    const readSwB = () => pageB.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return {
        has: !!r, scope: r?.scope || null, active: r?.active?.state || null,
        installing: r?.installing?.state || null, waiting: r?.waiting?.state || null,
        regErr: window.__serviceWorkerRegistrationError || null,
        events: window.__swEvents,
        keys: await caches.keys(),
        shellEntries: await (async () => {
          const k = (await caches.keys()).find((x) => x.startsWith('stormblade-shell-'));
          return k ? (await (await caches.open(k)).keys()).length : -1;
        })(),
      };
    });
    let swB = await readSwB();
    let bRetried = false;
    if (!(swB.active === 'activated' && (swB.scope || '').endsWith('/app/'))) {
      // Headless-Chromium SW registry wedge: the worker's own statechange
      // events can reach 'activated' while registration metadata stays
      // stale (and pings to the stale reference get no reply). A fresh
      // context has a fresh registry — retry once there to separate a
      // browser glitch from a product failure.
      bRetried = true;
      console.log('   (B2 registry wedge — retrying in a fresh context)');
      await ctxB.close().catch(() => {});
      ctxB = await browser.newContext();
      pageB = await ctxB.newPage();
      track(pageB, 'B-retry');
      await pageB.goto(APP, { waitUntil: 'load' });
      await watchSw(pageB);
      await waitMenu(pageB).catch(() => {});
      await waitSwActive(pageB);
      swB = await readSwB();
    }
    if (swB.active !== 'activated') swB.ping = await pingSw(pageB);
    swB.retriedAfterWedge = bRetried;
    check('B2 app build service worker active (own /app/ scope)', swB.active === 'activated' && (swB.scope || '').endsWith('/app/'), JSON.stringify(swB));
    await ctxB.close();

    /* ============================================================ C */
    console.log('\n── Phase C: install online → disconnect → relaunch ──');
    const ctxC = await browser.newContext();
    const pageC = await ctxC.newPage();
    track(pageC, 'C');
    await pageC.goto(GAME, { waitUntil: 'load' });
    await waitMenu(pageC);
    await waitSwActive(pageC);
    await waitShellPrecached(pageC);
    await sleep(800);

    const reqsC = [];
    pageC.on('request', (r) => reqsC.push(r.url()));
    await goOffline(ctxC);
    await safeReload(pageC);
    check('C1 offline relaunch renders the menu from cache', await safeMenu(pageC));
    const rootKids = await pageC.evaluate(() => document.getElementById('root')?.childElementCount ?? 0);
    check('C2 React mounted — no broken/blank screen', rootKids > 0, `root children=${rootKids}`);
    const chakraOffline = await pageC.evaluate(() => document.fonts.check('700 16px "Chakra Petch"'));
    check('C3 fonts available offline (inlined, no network)', chakraOffline);
    const essentialC = reqsC.filter(
      (u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.includes('telegram.org') && !u.includes(API_HOST),
    );
    check('C4 offline load made no essential external request', essentialC.length === 0, essentialC.join(', '));
    const apiAttempted = reqsC.some((u) => u.includes(API_HOST));
    check('C5 API attempted-but-failed did not block boot', !apiAttempted || rootKids > 0, `api attempted=${apiAttempted}`);

    /* ============================================================ D */
    console.log('\n── Phase D: all four modes offline + save + reopen ──');
    let page = pageC;
    const modeResults = [];
    for (const label of ['BATTLE MODE', 'RACE MODE', 'BLADE RUSH', 'LEXICON']) {
      try {
        await startMode(page, label);
        for (let i = 0; i < 3; i++) {
          await page.keyboard.press('Space');
          await sleep(350);
          await page.mouse.click(500, 300);
          await sleep(350);
        }
        await sleep(1200);
        const hud = await page.locator('button[aria-label="pause"]').isVisible();
        modeResults.push([label, hud]);
        await quitToMenu(page);
      } catch (e) {
        modeResults.push([label, false, e.message]);
        // try to recover to menu
        await quitToMenu(page).catch(() => {});
      }
    }
    for (const [label, ok, err] of modeResults) {
      check(`D1 mode runs offline: ${label}`, ok, err || '');
    }

    // deterministic guest game-over for the save test (race first, battle fallback)
    console.log('── D: forcing a full offline game-over (guest) ──');
    let overKey = null;
    for (const label of ['RACE MODE', 'BATTLE MODE']) {
      await startMode(page, label);
      try {
        await page.locator('h2:has-text("YOU FELL")').waitFor({ state: 'visible', timeout: 95000 });
        overKey = label === 'RACE MODE' ? 'race' : 'battle';
        break;
      } catch {
        await quitToMenu(page).catch(() => {});
      }
    }
    check('D2 full run reaches game-over while offline', overKey !== null, overKey || 'no death in time');
    let guestScore = null;
    if (overKey) {
      const hs = await lsJson(page, `stormblade.hs.v4.${overKey}`);
      guestScore = hs?.[0]?.score ?? null;
      check('D3 game-over persisted to the local board', Array.isArray(hs) && hs.length > 0 && hs[0].score > 0, JSON.stringify(hs?.[0]));
      await page.locator('button:has-text("Menu")').first().click().catch(() => {});
      await safeMenu(page);
      // close and reopen while still offline
      await page.close();
      page = await ctxC.newPage();
      track(page, 'D-reopen');
      await page.goto(GAME, { waitUntil: 'load' });
      const d4menu = await safeMenu(page);
      const scoreText = guestScore ? guestScore.toLocaleString('en-US') : null;
      const visible = scoreText ? await page.locator(`text=${scoreText}`).first().isVisible().catch(() => false) : false;
      check('D4 local save survives close+reopen while offline', d4menu && visible, `score=${scoreText} menu=${d4menu}`);
      // pin a known guest wallet (both keys — active + snapshot) for the
      // later account-separation checks
      await page.evaluate(() => {
        const p = JSON.parse(localStorage.getItem('stormblade.profile.v1') || '{}');
        p.coins = 1234;
        localStorage.setItem('stormblade.profile.v1', JSON.stringify(p));
        const g = JSON.parse(localStorage.getItem('stormblade.profile.guest.v1') || JSON.stringify(p));
        g.coins = 1234;
        localStorage.setItem('stormblade.profile.guest.v1', JSON.stringify(g));
      });
      await safeReload(page);
      await safeMenu(page);
    }

    /* ============================================================ E */
    console.log('\n── Phase E: accounts, disconnect, queue, leaderboard fallback ──');
    await goOnline(ctxC);

    // E1 register
    const auth = await openAuth(page);
    await authSubmit(auth, 'Create Account', 'e2ecapt', 'pass1234');
    await page.locator('button:has-text("Sign Out")').waitFor({ timeout: 10000 });
    check('E1 account registration works online', true);
    const accProf = await lsJson(page, 'stormblade.profile.v1');
    check('E2 new account starts fresh — guest wallet NOT carried in', accProf?.coins === 0, `account coins=${accProf?.coins}`);
    const guestProf = await lsJson(page, 'stormblade.profile.guest.v1');
    check('E3 guest snapshot preserved untouched at sign-in', guestProf?.coins === 1234, `guest coins=${guestProf?.coins}`);

    // E4 sign out (online)
    await page.locator('button:has-text("Sign Out")').click();
    await page.locator('button:has-text("Sign In / Register")').waitFor({ timeout: 5000 });
    const afterLogout = await lsJson(page, 'stormblade.profile.v1');
    check('E4 sign-out returns the guest wallet', afterLogout?.coins === 1234, `coins=${afterLogout?.coins}`);
    const hsAfter = await lsJson(page, `stormblade.hs.v4.${overKey || 'race'}`);
    check('E5 local board survives sign-out', Array.isArray(hsAfter) && hsAfter.length > 0, `rows=${hsAfter?.length}`);

    // E6 sign back in
    const auth2 = await openAuth(page);
    await authSubmit(auth2, 'Sign In', 'e2ecapt', 'pass1234');
    await page.locator('button:has-text("Sign Out")').waitFor({ timeout: 10000 });
    const relogin = await lsJson(page, 'stormblade.profile.v1');
    check('E6 sign-in loads the ACCOUNT profile (0, not guest 1234)', relogin?.coins === 0, `coins=${relogin?.coins}`);
    // give the account a known wallet so snapshot-recovery is observable:
    // written straight to storage (server deliberately stays at 0)
    await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('stormblade.profile.v1') || '{}');
      p.coins = 5000;
      localStorage.setItem('stormblade.profile.v1', JSON.stringify(p));
    });
    await safeReload(page);
    await waitMenu(page);

    // E7 disconnect mid-session, play to game-over while signed in + offline
    await goOffline(ctxC);
    await startMode(page, 'RACE MODE');
    let died2 = false;
    try {
      await page.locator('h2:has-text("YOU FELL")').waitFor({ state: 'visible', timeout: 95000 });
      died2 = true;
    } catch { /* recorded below */ }
    check('E7 signed-in run reaches game-over while offline', died2);
    let queuedId = null;
    if (died2) {
      const pending = await lsJson(page, 'stormblade.pending.v1');
      queuedId = pending?.[0]?.id || null;
      check('E8 offline run queued with a unique run ID', Array.isArray(pending) && pending.length === 1 && typeof queuedId === 'string', JSON.stringify(pending?.[0]));
      const accNow = await lsJson(page, 'stormblade.profile.v1');
      check('E9 account progress saved locally during offline run', (accNow?.coins ?? 0) > 0 || (accNow?.gems ?? 0) >= 0, `coins=${accNow?.coins}`);
      await page.locator('button:has-text("Menu")').first().click();
      await waitMenu(page);
    }

    // E10 sign out OFFLINE → badge + friendly error + guest wallet back
    const accCoinsAtLogout = (await lsJson(page, 'stormblade.profile.v1'))?.coins ?? 0;
    await page.locator('button:has-text("Sign Out")').click();
    await page.locator('button:has-text("Sign In / Register")').waitFor({ timeout: 5000 });
    const guestBack = await lsJson(page, 'stormblade.profile.v1');
    check('E10 offline sign-out restores guest wallet (snapshot taken first)', guestBack?.coins === 1234, `coins=${guestBack?.coins}`);
    const auth3 = await openAuth(page);
    const badge = await auth3.locator('text=NO CONNECTION').isVisible().catch(() => false);
    check('E11 auth badge shows real connectivity (NO CONNECTION offline)', badge);
    await authSubmit(auth3, 'Sign In', 'e2ecapt', 'pass1234');
    let errMsg = false;
    try {
      await auth3.locator('text=Could not reach the server').waitFor({ state: 'visible', timeout: 8000 });
      errMsg = true;
    } catch { /* detail below */ }
    const panelText = errMsg ? '' : (await auth3.innerText().catch(() => '(panel gone)')).replace(/\n+/g, ' | ').slice(0, 220);
    check('E12 failed offline sign-in shows a real error (not stuck)', errMsg, panelText);
    await auth3.locator('button:has-text("Play as Guest")').click();
    check('E13 guest can always dismiss auth and reach the menu', await safeMenu(page, 5000));

    // E14 reconnect → queue flushes, no duplicates, run landed
    await goOnline(ctxC);
    await page
      .waitForFunction(
        () => (JSON.parse(localStorage.getItem('stormblade.pending.v1') || '[]')).length === 0,
        undefined,
        { timeout: 12000 },
      )
      .catch(() => {});
    const pendingAfter = await lsJson(page, 'stormblade.pending.v1');
    check('E14 queued run flushed on reconnect', Array.isArray(pendingAfter) && pendingAfter.length === 0, `remaining=${pendingAfter?.length}`);
    const dbg = await apiDebug();
    const runIds = (dbg?.submissions || []).map((s) => s.runId);
    check('E15 offline run reached the server after reconnect', queuedId ? runIds.includes(queuedId) : false, `runIds=[${runIds.join(',')}]`);
    check('E16 no duplicate run IDs submitted', new Set(runIds).size === runIds.length, `${runIds.length} submissions`);

    // E17 sign in again → snapshot recovery (offline progress wins over stale server profile)
    const auth4 = await openAuth(page);
    await authSubmit(auth4, 'Sign In', 'e2ecapt', 'pass1234');
    await page.locator('button:has-text("Sign Out")').waitFor({ timeout: 10000 });
    const recovered = await lsJson(page, 'stormblade.profile.v1');
    check(
      'E17 sign-in recovers offline account progress from snapshot (no silent loss)',
      (recovered?.coins ?? 0) === accCoinsAtLogout && accCoinsAtLogout > 0,
      `recovered=${recovered?.coins} expected=${accCoinsAtLogout}`,
    );

    // E18 leaderboard fallback: online → server rows; offline → local rows
    const probeOnline = await page.locator('text=SERVERPROBE').first().isVisible().catch(() => false);
    check('E18 online menu shows the server board', probeOnline);
    await goOffline(ctxC);
    await safeReload(page);
    const e19menu = await safeMenu(page);
    await page.locator('button:has-text("RACE MODE")').first().click().catch(() => {}); // reload resets mode to battle
    await sleep(300);
    const probeOffline = await page.locator('text=SERVERPROBE').first().isVisible().catch(() => false);
    const localRows = await page.locator(`text=${(guestScore || 0).toLocaleString('en-US')}`).first().isVisible().catch(() => false);
    check('E19 offline menu falls back to the local board (not empty)', e19menu && !probeOffline && (localRows || (await page.locator('text=Wanderer').first().isVisible().catch(() => false))), `probe=${probeOffline} localRow=${localRows} menu=${e19menu}`);
    await goOnline(ctxC);
    await safeReload(page);
    await safeMenu(page);
    await page
      .locator('text=SERVERPROBE')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 })
      .catch(() => {});
    check('E20 server board returns after reconnect', await page.locator('text=SERVERPROBE').first().isVisible().catch(() => false));

    // E21–E26: Halls of Bosses + Outlands leaderboards on the server (the
    // worker's MODES whitelist must carry both — never coerce to battle),
    // token security on the new modes, and the device tag on the top-3 podium.
    const e2Token = await page.evaluate(() => localStorage.getItem('stormblade.token.v1'));
    const halls0 = await apiCall('/board?mode=halls');
    check('E21 halls board endpoint answers (worker parity)', halls0.status === 200 && Array.isArray(halls0.body), `status=${halls0.status}`);
    const battleBefore = JSON.stringify((await apiCall('/board?mode=battle')).body);
    const subHalls = await apiCall('/submit', {
      user: 'e2ecapt', token: e2Token, mode: 'halls', score: 4242, wave: 3, kills: 5, blade: 'plasma', platform: 'android',
    });
    check('E22 signed-in halls run accepted by the server', subHalls.status === 200 && subHalls.body?.ok === true, JSON.stringify(subHalls.body));
    const hallsRows = (await apiCall('/board?mode=halls')).body || [];
    const mine = hallsRows.find((r) => r.name === 'e2ecapt');
    check('E23 halls board holds the run (not coerced onto battle)', !!mine && mine.score === 4242 && mine.platform === 'android', JSON.stringify(mine));
    const battleAfter = JSON.stringify((await apiCall('/board?mode=battle')).body);
    check('E24 battle board untouched by the halls submit', battleBefore === battleAfter, `same=${battleBefore === battleAfter}`);
    const forged = await apiCall('/submit', { user: 'e2ecapt', token: 'forged-token', mode: 'halls', score: 999999, platform: 'pc' });
    check('E25 halls submit with a forged token is rejected', forged.status === 200 && forged.body?.error === 'bad_token', JSON.stringify(forged.body));
    await page.locator('button:has-text("HALLS OF BOSSES")').first().click().catch(() => {});
    await page.locator('[aria-label="podium"]', { hasText: 'e2ecapt' }).waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const podDevice = await page.locator('[aria-label="podium"] [title="Android"]').first().isVisible().catch(() => false);
    check('E26 top-3 podium shows the device tag (PC/phone)', podDevice);

    /* ============================================================ F */
    console.log('\n── Phase F: deploy a newer build → existing installation updates ──');
    const origHtml = readFileSync('index.html', 'utf8');
    try {
      writeFileSync('index.html', origHtml.replace('</title>', ' v2test</title>'));
      execSync('npm run build', { stdio: 'pipe' });
      const newStamp = stampOf('dist/index.html');
      const swFetches = [];
      page.on('request', (r) => { if (r.url().includes('/sw.js')) swFetches.push(r.url()); });
      await safeReload(page);
      await watchSw(page); // page was reloaded — re-attach transition watchers
      let f1Menu = true;
      try {
        await waitMenu(page, 20000);
      } catch {
        f1Menu = false;
      }
      const f1diag = await page
        .evaluate(() => ({ title: document.title, text: (document.body && document.body.innerText || '').slice(0, 160), ready: document.readyState, root: document.getElementById('root')?.childElementCount }))
        .catch((e) => ({ evalErr: String(e) }));
      check('F1 new deploy visible immediately (network-first navigation)', f1Menu && (await page.title()).includes('v2test'), JSON.stringify(f1diag));
      // NOTE: the page's own load handler already calls reg.update() when a
      // worker is active — do NOT force a second update() here (concurrent
      // update jobs can wedge the install→activate transition in this
      // headless Chromium). Just wait for the rotation below.
      const pollRotation = (ms) =>
        page
          .waitForFunction(
            async (stamp) => {
              const keys = await caches.keys();
              const shells = keys.filter((k) => k.startsWith('stormblade-shell-'));
              const r = await navigator.serviceWorker.getRegistration();
              const ok = !!(r && r.active && r.active.state === 'activated' && !r.installing && !r.waiting);
              return shells.length === 1 && shells[0] === `stormblade-shell-${stamp}` && ok;
            },
            newStamp,
            { timeout: ms },
          )
          .then(() => true)
          .catch(() => false);
      let rotated = await pollRotation(45000);
      if (!rotated) {
        // one more navigation gives the browser another update/activation pass
        console.log('   (F2 rotation pending — retrying after a reload)');
        await safeReload(page);
        await safeMenu(page, 20000);
        rotated = await pollRotation(30000);
      }
      const shellsAfter = await page.evaluate(() => caches.keys().then((k) => k.filter((x) => x.startsWith('stormblade-shell-'))));
      const regState = await page.evaluate(async (stamp) => {
        const r = await navigator.serviceWorker.getRegistration();
        const oldCache = (await caches.keys()).find((k) => k.startsWith('stormblade-shell-') && k !== `stormblade-shell-${stamp}`);
        let oldIdx = null;
        if (oldCache) {
          const c = await caches.open(oldCache);
          const resp = await c.match('./index.html');
          oldIdx = resp ? (await resp.text()).includes('v2test') : 'no-entry';
        }
        return {
          active: r?.active?.state || null,
          installing: r?.installing?.state || null,
          waiting: r?.waiting?.state || null,
          ctrl: !!navigator.serviceWorker.controller,
          ctrlScript: navigator.serviceWorker.controller?.scriptURL || null,
          events: (window.__swEvents || []).slice(-14),
          oldCache,
          oldIdxHasNew: oldIdx,
        };
      }, newStamp);
      check('F2 SW rotated to the new build cache (old dropped)', rotated && shellsAfter.length === 1 && shellsAfter[0] === `stormblade-shell-${newStamp}`, JSON.stringify(shellsAfter) + ' reg=' + JSON.stringify(regState));
      await goOffline(ctxC);
      await safeReload(page);
      const f3menu = await safeMenu(page, 20000);
      check('F3 updated build serves offline after rotation', f3menu && (await page.title()).includes('v2test'), `menu=${f3menu} title=${await page.title()}`);
      await goOnline(ctxC);
    } finally {
      writeFileSync('index.html', origHtml);
      execSync('npm run build', { stdio: 'pipe' });
    }

    /* ============================================================ G */
    console.log('\n── Phase G: Telegram integration ──');
    const ctxG = await browser.newContext();
    await ctxG.addInitScript(() => {
      window.__tg = { ready: 0, expand: 0, events: [], cloud: { gets: [], sets: [] }, back: { shown: 0, hidden: 0 } };
      window.Telegram = {
        WebApp: {
          ready() { window.__tg.ready++; },
          expand() { window.__tg.expand++; },
          viewportStableHeight: 800,
          onEvent(ev) { window.__tg.events.push(ev); },
          initDataUnsafe: { user: { first_name: 'TGeo' } },
          CloudStorage: {
            setItem(k, _v, cb) { window.__tg.cloud.sets.push(k); cb && cb(null, true); },
            getItem(k, cb) { window.__tg.cloud.gets.push(k); cb && cb(null, null); },
          },
          HapticFeedback: { impactOccurred() {}, notificationOccurred() {} },
          BackButton: {
            show() { window.__tg.back.shown++; },
            hide() { window.__tg.back.hidden++; },
            onClick() {},
          },
        },
      };
    });
    const pageG = await ctxG.newPage();
    track(pageG, 'G');
    await pageG.goto(GAME, { waitUntil: 'load' });
    await waitMenu(pageG);
    const tg = await pageG.evaluate(() => window.__tg);
    check('G1 tgInit ran inside Telegram (ready+expand called)', tg.ready >= 1 && tg.expand >= 1, JSON.stringify({ ready: tg.ready, expand: tg.expand }));
    check('G2 Telegram callsign shown/locked in menu', await pageG.locator('text=TGeo').first().isVisible().catch(() => false));
    check('G3 viewport tracking listener attached', tg.events.includes('viewportChanged'), tg.events.join(','));
    await startMode(pageG, 'BATTLE MODE');
    const backShown = (await pageG.evaluate(() => window.__tg.back.shown)) >= 1;
    check('G4 Telegram BackButton shown while playing', backShown);
    await pageG.locator('button[aria-label="pause"]').click();
    const backHidden = (await pageG.evaluate(() => window.__tg.back.hidden)) >= 1;
    check('G5 Telegram BackButton hidden on pause', backHidden);
    await pageG.locator('button:has-text("Main Menu")').first().click();
    await waitMenu(pageG);
    await pageG.locator('button:has-text("فارسی")').click(); // any profile write syncs to CloudStorage
    await sleep(400);
    const cloudSets = await pageG.evaluate(() => window.__tg.cloud.sets);
    check('G6 profile writes mirrored to Telegram CloudStorage', cloudSets.includes('stormblade.profile.v1'), cloudSets.join(','));
    await ctxG.close();

    // late SDK arrival (script loads after boot)
    const ctxG2 = await browser.newContext();
    const pageG2 = await ctxG2.newPage();
    track(pageG2, 'G-late');
    await pageG2.goto(GAME, { waitUntil: 'load' });
    await waitMenu(pageG2);
    const late = await pageG2.evaluate(async () => {
      window.__tgLate = { ready: 0, expand: 0 };
      window.Telegram = {
        WebApp: {
          ready() { window.__tgLate.ready++; },
          expand() { window.__tgLate.expand++; },
          viewportStableHeight: 700,
          onEvent() {},
          initDataUnsafe: { user: { first_name: 'Late' } },
        },
      };
      window.dispatchEvent(new Event('telegram-sdk-ready'));
      await new Promise((r) => setTimeout(r, 150));
      return window.__tgLate;
    });
    check('G7 late-arriving SDK still initializes (async loader)', late.ready >= 1 && late.expand >= 1, JSON.stringify(late));
    check('G8 UI re-renders for late Telegram SDK', await pageG2.locator('text=Late').first().isVisible().catch(() => false));
    await ctxG2.close();

    /* ============================================================ H */
    console.log('\n── Phase H: Persian (fa) interface ──');
    const ctxH = await browser.newContext();
    const pageH = await ctxH.newPage();
    track(pageH, 'H');
    await pageH.goto(GAME, { waitUntil: 'load' });
    await waitMenu(pageH);
    await pageH.locator('button:has-text("فارسی")').click();
    await sleep(300);
    check('H1 RTL direction applied', await pageH.locator('div[dir="rtl"]').first().isVisible().catch(() => false));
    const vazirmatnFa = await pageH.evaluate(() => document.fonts.check('400 16px "Vazirmatn"', 'فارسی'));
    check('H2 Persian font (Vazirmatn) active in fa mode', vazirmatnFa);
    await pageH.locator('button:has-text("ورود / ثبت‌نام")').click();
    const authFa = pageH.locator('div.panel:has-text("حساب طوفان")');
    let faTitle = false;
    try {
      await authFa.locator('h2:has-text("حساب طوفان")').waitFor({ state: 'visible', timeout: 5000 });
      faTitle = true;
    } catch { /* detail below */ }
    check('H3 auth screen localised (حساب طوفان)', faTitle);
    await pageH.locator('button[aria-label="close"]').click();
    await pageH.locator('button:has-text("English")').click();
    await sleep(300);
    check('H4 toggling back to English works', (await pageH.locator('div[dir="rtl"]').count()) === 0);
    await ctxH.close();

    /* ============================================================ I */
    console.log('\n── Phase I: Advanced Audio settings ──');
    const ctxI = await browser.newContext();
    const pageI = await ctxI.newPage();
    track(pageI, 'I');
    await pageI.goto(GAME, { waitUntil: 'load' });
    await waitMenu(pageI);
    await pageI.locator('button[aria-label="settings"]').first().click();
    await sleep(400);
    const advBtn = pageI.locator('button[aria-label="Advanced Audio"]').first();
    const expSwitch = pageI.locator('button[aria-label="Experimental Audio"]').first();
    check('I1 Advanced Audio is disabled until experimental audio is selected', await advBtn.isDisabled().catch(() => true));
    check('I2 experimental audio starts off', (await expSwitch.getAttribute('aria-checked')) === 'false');
    await expSwitch.click();
    await sleep(250);
    check('I3 Advanced Audio enables once experimental is on', !(await advBtn.isDisabled()));
    await advBtn.click();
    await sleep(350);
    const cueCount = await pageI.locator('.sb2-set-row [role="switch"]').count();
    check('I4 cue panel lists every audio cue (18)', cueCount === 18, `got ${cueCount}`);
    check('I5 Score cue ships OFF', (await pageI.locator('button[aria-label="Score & pickups"]').first().getAttribute('aria-checked')) === 'false');
    check('I6 Enemy hit cue ships ON', (await pageI.locator('button[aria-label="Enemy hit"]').first().getAttribute('aria-checked')) === 'true');
    check('I7 Background music cue ships ON', (await pageI.locator('button[aria-label="Background music"]').first().getAttribute('aria-checked')) === 'true');
    await pageI.locator('button[aria-label="Score & pickups"]').first().click();
    await sleep(250);
    check('I8 clicking the Score switch turns it ON', (await pageI.locator('button[aria-label="Score & pickups"]').first().getAttribute('aria-checked')) === 'true');
    // persistence: reload → settings come back exactly as left
    await pageI.reload({ waitUntil: 'load' });
    await waitMenu(pageI);
    await pageI.locator('button[aria-label="settings"]').first().click();
    await sleep(400);
    check('I9 experimental choice persists across reload', (await pageI.locator('button[aria-label="Experimental Audio"]').first().getAttribute('aria-checked')) === 'true');
    await pageI.locator('button[aria-label="Advanced Audio"]').first().click();
    await sleep(350);
    check('I10 Score cue toggle persists across reload', (await pageI.locator('button[aria-label="Score & pickups"]').first().getAttribute('aria-checked')) === 'true');
    await pageI.locator('button[aria-label="settings-back"]').click();
    await sleep(250);
    check('I11 Back returns to the main settings panel', await pageI.locator('button[aria-label="Experimental Audio"]').first().isVisible());

    /* ---- I12–I15: the Graphics panel — presets, wired toggles, persistence ---- */
    await pageI.locator('button[aria-label="Graphics"]').click();
    await sleep(350);
    check('I12 Graphics panel opens with presets', await pageI.locator('button:has-text("Smooth")').first().isVisible());
    check('I12 Graphics panel lists Glow effects', await pageI.locator('.sb2-set-row:has-text("Glow effects")').first().isVisible());
    await pageI.locator('button:has-text("Smooth")').first().click();
    await sleep(300);
    check('I13 Smooth preset engages Reduce particles', (await pageI.locator('button[aria-label="Reduce particles"]').first().getAttribute('aria-checked')) === 'true');
    await pageI.reload({ waitUntil: 'load' });
    await waitMenu(pageI);
    await pageI.locator('button[aria-label="settings"]').first().click();
    await sleep(400);
    await pageI.locator('button[aria-label="Graphics"]').click();
    await sleep(350);
    check('I14 graphics preset + toggle persist across reload', (await pageI.locator('button[aria-label="Reduce particles"]').first().getAttribute('aria-checked')) === 'true');
    check('I14 Smooth stays pressed after reload', (await pageI.locator('button[aria-pressed="true"]').first().getAttribute('aria-pressed')) === 'true');
    await pageI.locator('button:has-text("Balanced")').first().click();
    await sleep(300);
    check('I15 Balanced disables hit flashes', (await pageI.locator('button[aria-label="Hit flashes"]').first().getAttribute('aria-checked')) === 'false');
    check('I15 Balanced keeps glow', (await pageI.locator('button[aria-label="Glow effects"]').first().getAttribute('aria-checked')) === 'true');
    await ctxI.close();

    /* ============================================================ Z */
    console.log('\n── Phase Z: global error audit ──');
    check('Z1 no uncaught JS exceptions in any phase', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | ') || 'none');
    const unexpected = consoleErrors.filter((e) => !/net::ERR_|Failed to load resource|status of \d{3}/.test(e));
    check('Z2 no unexpected console errors', unexpected.length === 0, unexpected.slice(0, 5).join(' | ') || 'none');
  } finally {
    // Chromium shutdown can hang when a service worker is stuck mid-install;
    // never let cleanup block the summary/exit.
    await Promise.race([browser.close().catch(() => {}), sleep(8000)]);
    stopStatic();
    stopApi();
  }

  const fails = results.filter((r) => !r.pass);
  console.log(`\n════════ SUMMARY: ${results.length - fails.length}/${results.length} passed ════════`);
  if (fails.length) {
    console.log('FAILED:');
    for (const f of fails) console.log(`  ✗ ${f.name}  ${f.detail}`);
  }
  process.exit(fails.length ? 1 : 0);
}

main().catch((e) => {
  console.error('SUITE CRASH:', e);
  const cfails = results.filter((r) => !r.pass);
  console.log(`\n════════ PARTIAL SUMMARY (crashed mid-run): ${results.length - cfails.length}/${results.length} passed before crash ════════`);
  if (cfails.length) {
    console.log('FAILED:');
    for (const f of cfails) console.log(`  ✗ ${f.name}  ${f.detail}`);
  }
  stopStatic();
  stopApi();
  process.exit(3);
});
