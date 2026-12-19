/**
 * Leaderboard race regression — deterministic delayed-response suite.
 *
 *   node testing/race-e2e.mjs
 *
 * Guards the refreshScores active-mode contract:
 *   1. Rapid Battle → Halls → Battle → Halls with the battle /board response
 *      artificially delayed so it lands AFTER the halls response: the visible
 *      board must stay on halls (the stale battle response may warm its cache
 *      but must never repaint the selection).
 *   2. All six modes display their own server records — a marker row seeded
 *      per mode appears under that mode and never under another.
 *   3. Boot refreshes (delayed battle response during page load) cannot
 *      overwrite a newer selection made before the response arrives.
 *   4. An authentication refresh while halls is selected leaves the halls
 *      board intact (login must not repaint/replace the selection).
 *
 * Runs against the real dist/ bundle served GitHub-Pages style plus the mock
 * production-contract API (testing/server.mjs), with Playwright route
 * interception providing the deterministic delays. No credentials beyond the
 * throwaway test account created here.
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import https from 'node:https';
import {
  startStatic,
  stopStatic,
  startApi,
  stopApi,
  setApiMode,
  API_HOST,
  API_PORT,
} from './server.mjs';

const PAGE = 'http://127.0.0.1:8080/StormBlade/';
const MODE_LABEL = {
  battle: 'BATTLE MODE',
  race: 'RACE MODE',
  rush: 'BLADE RUSH',
  word: 'LEXICON',
  halls: 'HALLS OF BOSSES',
  outlands: 'OUTLANDS',
};
const MARKER = {
  battle: 'ZBat',
  race: 'ZRac',
  rush: 'ZRus',
  word: 'ZWor',
  halls: 'ZHal',
  outlands: 'ZOut',
};

let pass = 0;
let fail = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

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
          try { j = JSON.parse(d); } catch { /* raw */ }
          resolve({ status: r.statusCode, body: j });
        });
      },
    );
    req.on('error', (e) => resolve({ status: 0, body: null, raw: String(e) }));
    if (data) req.write(data);
    req.end();
  });
}

async function seedMarkers() {
  for (const mode of Object.keys(MARKER)) {
    const user = MARKER[mode];
    let r = await apiCall('/register', { user, pass: 'pass1234' });
    if (!r.body?.ok) r = await apiCall('/login', { user, pass: 'pass1234' });
    const token = r.body?.token;
    if (!token) throw new Error(`seed auth failed for ${user}: ${JSON.stringify(r)}`);
    const s = await apiCall('/submit', {
      user,
      token,
      mode,
      score: 1000 + Object.keys(MARKER).indexOf(mode) * 10,
      wave: 3,
      kills: 2,
      blade: '',
      platform: 'pc',
      runId: `seed-${mode}`,
    });
    if (!s.body?.ok) throw new Error(`seed submit failed for ${mode}: ${JSON.stringify(s)}`);
  }
}

async function sample(page) {
  return page.evaluate(() => {
    const sel = document.querySelector('button[data-on="true"]');
    const pod = document.querySelector('[aria-label="podium"]');
    return {
      chip: sel ? sel.innerText.replace(/\s+/g, ' ').trim() : null,
      podium: pod ? pod.innerText.replace(/\s+/g, ' ').trim() : '',
    };
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickMode(page, id) {
  await page.locator(`button:has-text("${MODE_LABEL[id]}")`).first().click();
}

/** chip must name `mode`, podium must contain its marker and no foreign marker. */
function assertBoard(name, s, mode) {
  const foreign = Object.entries(MARKER)
    .filter(([m]) => m !== mode)
    .map(([, v]) => v)
    .filter((v) => s.podium.includes(v));
  check(
    name,
    !!s.chip && s.chip.includes(MODE_LABEL[mode]) && s.podium.includes(MARKER[mode]) && foreign.length === 0,
    `chip=${JSON.stringify(s.chip)} podium=${JSON.stringify(s.podium)} foreign=${foreign.join(',')}`,
  );
}

async function main() {
  startApi();
  startStatic();
  setApiMode('ok');
  await seedMarkers();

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

  const ctl = { delayBattleBoard: 0, battleBoards: 0 };
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));
  // page-side observability: every fetch call (start/complete/error, real URL
  // even for Request objects), unhandled rejections, and podium mutations
  await page.addInitScript(() => {
    window.__sbFetchLog = [];
    window.__sbRejections = [];
    window.addEventListener('unhandledrejection', (e) => {
      window.__sbRejections.push(String((e.reason && e.reason.stack) || e.reason).slice(0, 300));
    });
    const orig = window.fetch;
    window.fetch = async (...args) => {
      const a0 = args[0];
      const url = typeof a0 === 'string' ? a0 : (a0 && a0.url) || String(a0);
      const t0 = Date.now();
      window.__sbFetchLog.push({ ev: 'start', url: url.slice(0, 140), t: t0 });
      try {
        const res = await orig(...args);
        window.__sbFetchLog.push({ ev: 'done', url: url.slice(0, 140), status: res.status, ms: Date.now() - t0 });
        return res;
      } catch (e) {
        window.__sbFetchLog.push({ ev: 'err', url: url.slice(0, 140), err: String(e), ms: Date.now() - t0 });
        throw e;
      }
    };
  });

  // Deterministic latency control: only /board?mode=battle is delayed.
  const t0Page = Date.now();
  await page.route(`**${API_HOST}**`, async (route) => {
    const u = new URL(route.request().url());
    const mode = u.searchParams.get('mode') || '';
    const delay = u.pathname === '/board' && mode === 'battle' ? ctl.delayBattleBoard : 0;
    if (u.pathname === '/board' && mode === 'battle') {
      console.log(`  [route] t=+${Date.now() - t0Page}ms battle /board requested, delay=${delay}`);
    }
    if (delay) await sleep(delay);
    await route.continue();
    if (u.pathname === '/board' && mode === 'battle') ctl.battleBoards++;
  });

  /** How many fetches matching `part` have COMPLETED inside the page. */
  const pageDoneCount = (part) =>
    page.evaluate(
      (p) => (window.__sbFetchLog || []).filter((f) => f.ev === 'done' && f.url.includes(p)).length,
      part,
    );

  /** Wait until the PAGE has received `min` responses matching `part`.
   *  Transport in this sandbox can lag route-level completion by several
   *  seconds (keep-alive/TLS retry), so every assertion must sync on the
   *  app's own fetch completion — that is the moment its .then can paint. */
  async function waitPageDone(part, min, timeoutMs = 25000) {
    const t0 = Date.now();
    for (;;) {
      const n = await pageDoneCount(part);
      if (n >= min) break;
      if (Date.now() - t0 > timeoutMs) throw new Error(`timeout: page-done ${part} have ${n}, want ${min}`);
      await sleep(100);
    }
    await sleep(300); // let React paint
  }

  try {
    console.log('\n── R1: boot lands on battle with its marker ──');
    await page.goto(PAGE, { waitUntil: 'load', timeout: 30000 });
    await page.locator('[aria-label="podium"]').waitFor({ state: 'visible', timeout: 15000 });
    try {
      await page.waitForFunction(
        (m) => (document.querySelector('[aria-label="podium"]')?.innerText || '').includes(m),
        MARKER.battle,
        { timeout: 15000 },
      );
    } catch (e) {
      console.log('  [debug] boot sample:', JSON.stringify(await sample(page)));
      throw e;
    }
    assertBoard('R1 battle board after boot', await sample(page), 'battle');

    console.log('\n── R2: Battle → Halls → Battle → Halls, battle response delayed ──');
    ctl.delayBattleBoard = 1500;
    const hBase = await pageDoneCount('/board?mode=halls');
    await clickMode(page, 'halls');
    await waitPageDone('/board?mode=halls', hBase + 1);
    const r2a = await sample(page);
    assertBoard('R2a halls correct right after switch', r2a, 'halls');

    const bBase = await pageDoneCount('/board?mode=battle');
    // Force-stale both caches: within the TTL a switch is paint-only, so the
    // delayed-response race below would never be triggered. Assertions are
    // unchanged — only the precondition (a slow battle fetch racing a fast
    // halls fetch) is restored.
    await page.evaluate(() => (window.__sbInvalidateBoard || (() => {}))());
    await clickMode(page, 'battle'); // battle /board now in flight (slow)
    await sleep(150);
    const hBase2 = await pageDoneCount('/board?mode=halls');
    await clickMode(page, 'halls'); // halls /board answers fast
    await waitPageDone('/board?mode=halls', hBase2 + 1);
    const r2b = await sample(page);
    assertBoard('R2b halls correct while battle in flight', r2b, 'halls');

    // the stale battle response reaches the PAGE — it must not repaint halls
    await waitPageDone('/board?mode=battle', bBase + 1);
    const r2c = await sample(page);
    assertBoard('R2c stale battle response did NOT overwrite halls', r2c, 'halls');
    ctl.delayBattleBoard = 0;

    console.log('\n── R3: all six modes show their own records ──');
    // stale-on-purpose: each click below must actually fetch so the
    // page-done sync points keep working (assertions unchanged)
    await page.evaluate(() => (window.__sbInvalidateBoard || (() => {}))());
    for (const mode of Object.keys(MODE_LABEL)) {
      const part = `/board?mode=${mode}`;
      const n0 = await pageDoneCount(part);
      await clickMode(page, mode);
      await waitPageDone(part, n0 + 1);
      assertBoard(`R3 ${mode}`, await sample(page), mode);
    }

    console.log('\n── R4: boot refresh cannot overwrite a newer selection ──');
    ctl.delayBattleBoard = 3000;
    await page.evaluate(() => localStorage.removeItem('stormblade.mode.v1'));
    await page.reload({ waitUntil: 'load' });
    // boot issues its battle /board (delayed 3s); switch to halls and see its
    // marker PAINTED before that stale response reaches the page — that
    // ordering is the race this scenario must survive
    await page.locator(`button:has-text("${MODE_LABEL.halls}")`).first().waitFor({ state: 'visible', timeout: 15000 });
    const hBase4 = await pageDoneCount('/board?mode=halls');
    await clickMode(page, 'halls');
    await waitPageDone('/board?mode=halls', hBase4 + 1);
    const r4a = await sample(page);
    assertBoard('R4a halls painted before stale boot response arrives', r4a, 'halls');
    // premise guard: the stale response must NOT have reached the page yet —
    // otherwise this scenario cannot prove anything (ordering inverted)
    const bDone4 = await pageDoneCount('/board?mode=battle');
    if (bDone4 >= 1) throw new Error(`R4 premise broken: stale battle response arrived before halls painted (bDone=${bDone4})`);
    await waitPageDone('/board?mode=battle', 1); // stale boot battle response lands (fresh doc → count from 0)
    const r4 = await sample(page);
    assertBoard('R4 halls survives delayed boot battle response', r4, 'halls');
    ctl.delayBattleBoard = 0;

    console.log('\n── R5: authentication refresh keeps the halls selection ──');
    const user = 'ZAut';
    let r = await apiCall('/register', { user, pass: 'pass1234' });
    if (!r.body?.ok) r = await apiCall('/login', { user, pass: 'pass1234' });
    await clickMode(page, 'halls');
    await sleep(400);
    // Force-stale: the login refresh (and the R5b battle return) are
    // paint-only inside the TTL — invalidate so both actually fetch and the
    // page-done sync points below still observe a response. Assertions
    // (halls selection intact / battle correct after return) unchanged.
    await page.evaluate(() => (window.__sbInvalidateBoard || (() => {}))());
    // sign in through the menu — e2e's known auth entry + panel shape
    await page.locator('button:has-text("Sign In / Register")').click();
    const auth = page.locator('div.panel:has-text("STORM ACCOUNT")');
    await auth.waitFor({ state: 'visible', timeout: 5000 });
    const hBase5 = await pageDoneCount('/board?mode=halls');
    await auth.locator('button:has-text("Sign In")').first().click();
    await auth.locator('input[placeholder="English letters only"]').fill(user);
    await auth.locator('input[type="password"]').fill('pass1234');
    await auth.locator('input[type="password"]').press('Enter');
    await waitPageDone('/login', (await pageDoneCount('/login')) + 1); // login response arrives
    await waitPageDone('/board?mode=halls', hBase5 + 1); // refreshScores(halls) completes
    assertBoard('R5 halls selection intact after sign-in refresh', await sample(page), 'halls');

    // switching back still shows battle (the cache warmed correctly)
    const bBase5 = await pageDoneCount('/board?mode=battle');
    await clickMode(page, 'battle');
    await waitPageDone('/board?mode=battle', bBase5 + 1);
    assertBoard('R5b battle correct after returning from halls', await sample(page), 'battle');
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    stopStatic();
    stopApi();
  }

  console.log(`\n══ race-e2e: ${pass} passed, ${fail} failed ══`);
  if (fail) {
    console.log('failed:', failures.join(' | '));
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  stopStatic();
  stopApi();
  process.exit(1);
});
