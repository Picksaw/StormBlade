#!/usr/bin/env node
/**
 * testing/volume-e2e.mjs — regression: settings volume sliders must change
 * the LIVE WebAudio gains (regression for "sliders move but audio never
 * changes": the settings→audio effect read a settingsRef whose sync effect
 * didn't list the volume fields, so mount-time values were applied forever).
 *
 * How: instrument AudioParam.prototype.setTargetAtTime before the app boots
 * (applyLevels uses setTargetAtTime for exactly the three bus gains, always
 * in the order master → sfxBus → duck, twice per change — once from
 * sfx.setLevels and once from music.setLevels). Move each slider and assert
 * the newest triple scales like levels × baseline.
 *
 * Run: node testing/volume-e2e.mjs   (exit 0 = all assertions pass)
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import { startStatic, stopStatic } from './server.mjs';

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};
const approx = (a, b, eps = 0.011) => Math.abs(a - b) <= eps;

async function main() {
  const staticServer = startStatic();
  const exe = await sparticuz.executablePath();
  const browser = await chromium.launch({
    headless: true,
    executablePath: exe,
    args: [
      '--no-sandbox',
      '--disable-gpu',
      '--autoplay-policy=no-user-gesture-required',
      '--ignore-certificate-errors',
    ],
    env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib' },
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));

  await page.addInitScript(() => {
    window.__sat = [];
    const orig = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (v, t, c) {
      // caller frame identifies applyLevels (the music engine's applyLayers
      // also uses setTargetAtTime — filtered out by stack key below)
      // caller frame identifies applyLevels (the music engine's applyLayers
      // also uses setTargetAtTime — filtered out by stack key below);
      // strip :line:col so all three gain lines share one key
      const st = ((new Error().stack || '').split('\n')[2] || '').replace(/:\d+:\d+\)?$/, '');
      window.__sat.push({ v: Number(v.toFixed(5)), wall: Date.now(), st });
      return orig.apply(this, arguments);
    };
  });

  await page.goto('http://127.0.0.1:8080/StormBlade/', { waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForSelector('button[aria-label="settings"]', { timeout: 15000 });

  // wait for the bus to exist (menu audio → buildBuses → applyLevels twice)
  await page.waitForFunction(() => (window.__sat || []).length >= 6, null, { timeout: 10000 });

  // baseline triple = [master, sfxBus, duck] with default levels 1/1/1;
  // key = stack of the boot-time applyLevels calls (filters other modules)
  const boot = await page.evaluate(() => ({
    key: window.__sat[0]?.st || '',
    vals: window.__sat.slice(0, 3).map((x) => x.v),
  }));
  const base = boot.vals;
  console.log(`── baseline gains (master, sfxBus, duck): ${JSON.stringify(base)} ──`);
  check('baseline captured (3 gains)', base.length === 3 && base.every((v) => v > 0), JSON.stringify(base));

  await page.click('button[aria-label="settings"]');
  await page.waitForSelector('.overlay-scroll:has(input[type="range"])');
  await page.waitForTimeout(400);

  // newest applyLevels triple (applyLevels fires twice per change — sfx.setLevels
  // then music.setLevels — the LAST triple carries every updated level)
  const last3 = () =>
    page.evaluate((key) => {
      const mine = window.__sat.filter((x) => x.st === key);
      return mine.slice(-3).map((x) => x.v);
    }, boot.key);
  const fill = async (label, val) => {
    await page.locator(`input[type="range"][aria-label="${label}"]`).fill(String(val));
    await page.waitForTimeout(450);
  };
  const pct = async (label) =>
    page.evaluate((l) => {
      const row = [...document.querySelectorAll('.sb2-set-row')].find((r) =>
        r.textContent.toUpperCase().includes(l.toUpperCase()),
      );
      const m = row && row.innerText.match(/(\d+)\s*%/);
      return m ? Number(m[1]) : null;
    }, label);

  // ── Master Volume 100% → 25% ──
  await fill('Master Volume', 0.25);
  check('master slider label shows 25%', (await pct('Master Volume')) === 25, `got ${await pct('Master Volume')}`);
  let g = await last3();
  check(
    `master gain scales to baseline×0.25 (${(base[0] * 0.25).toFixed(3)})`,
    approx(g[0], base[0] * 0.25) && approx(g[1], base[1]) && approx(g[2], base[2]),
    `got ${JSON.stringify(g)}`,
  );

  // ── Music Volume 100% → 10% (master must stay at 25%) ──
  await fill('Music Volume', 0.1);
  g = await last3();
  check(
    `music (duck) gain scales to baseline×0.10 (${(base[2] * 0.1).toFixed(3)}), master kept`,
    approx(g[0], base[0] * 0.25) && approx(g[1], base[1]) && approx(g[2], base[2] * 0.1),
    `got ${JSON.stringify(g)}`,
  );

  // ── SFX Volume 100% → 20% (others keep their values) ──
  await fill('SFX Volume', 0.2);
  g = await last3();
  check(
    `sfx gain scales to baseline×0.20 (${(base[1] * 0.2).toFixed(3)}), others kept`,
    approx(g[0], base[0] * 0.25) && approx(g[1], base[1] * 0.2) && approx(g[2], base[2] * 0.1),
    `got ${JSON.stringify(g)}`,
  );

  // ── persistence across reload ──
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForSelector('button[aria-label="settings"]', { timeout: 15000 });
  await page.click('button[aria-label="settings"]');
  await page.waitForSelector('.overlay-scroll:has(input[type="range"])');
  await page.waitForTimeout(300);
  const vals = await page.evaluate(() =>
    ['Master Volume', 'Music Volume', 'SFX Volume'].map(
      (l) => document.querySelector(`input[type="range"][aria-label="${l}"]`)?.value,
    ),
  );
  check('volumes persist across reload (0.25 / 0.1 / 0.2)', vals.join(',') === '0.25,0.1,0.2', `got ${vals.join(',')}`);

  // ── after reload the FIRST apply must already use restored values ──
  await page.waitForFunction(() => (window.__sat || []).length >= 6, null, { timeout: 10000 });
  await page.waitForTimeout(250);
  g = await last3();
  check(
    'post-reload bus init applies restored levels (0.25 / 0.2 / 0.1)',
    approx(g[0], base[0] * 0.25) && approx(g[1], base[1] * 0.2) && approx(g[2], base[2] * 0.1),
    `got ${JSON.stringify(g)}`,
  );

  await browser.close();
  stopStatic(staticServer);
  console.log(`\n══ volume-e2e: ${pass} passed, ${fail} failed ══`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
