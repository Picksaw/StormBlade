/**
 * Local score isolation + legacy split migration — regression suite.
 *
 *   node testing/local-scores.mjs
 *
 * Covers the Phase 2 contract:
 *   1. A score saved for battle/halls/outlands appears ONLY on that board —
 *      cross-mode contamination in either direction is a failure.
 *   2. The other four modes (race/rush/word + the untouched battle rows)
 *      keep working exactly as before.
 *   3. Boards survive a reload (fresh module evaluation, same storage).
 *   4. Legacy migration: rows explicitly tagged 'halls'/'outlands' inside the
 *      old shared battle key move to their own keys; battle-tagged and
 *      untagged rows STAY in battle (never reinterpreted); existing target-key
 *      rows merge best-score-per-name; race/rush/word keys untouched; the
 *      migration runs once and is idempotent.
 *   5. accountBoard() keeps the rule that halls/outlands never inherit
 *      device-account battle records.
 *
 * Bundles the real src/game/core.ts (and auth.ts) with esbuild and drives
 * them through a localStorage shim — same pattern as verify-*.mjs.
 */
import assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

/* ---------- browser API stubs ---------- */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
globalThis.window = globalThis.window || {};
globalThis.fetch = async () => { throw new TypeError('network down'); };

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
function eq(name, got, want) {
  check(name, JSON.stringify(got) === JSON.stringify(want), `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);
}

const outDir = mkdtempSync(path.join(tmpdir(), 'sb-local-scores-'));
const bundle = path.join(outDir, 'core.mjs');
const authBundle = path.join(outDir, 'auth.mjs');
await build({
  entryPoints: ['src/game/core.ts'],
  bundle: true,
  format: 'esm',
  outfile: bundle,
  logLevel: 'silent',
});
let importSeq = 0;
/** Fresh module instance (re-runs top-level season wipe + split migration). */
async function freshCore() {
  const copy = path.join(outDir, `core-${importSeq++}.mjs`);
  copyFileSync(bundle, copy);
  return import(pathToFileURL(copy).href);
}

const names = (list) => list.map((s) => s.name);

/* ============================================================ isolation */
console.log('\n── S1: per-mode save isolation ──');
{
  const core = await freshCore();
  const row = (name, score, mode) => ({ name, score, wave: 3, kills: 1, date: 0, mode });

  core.saveScore(row('BatGuy', 5000, 'battle'), 'battle');
  eq('S1a battle shows BatGuy', names(core.loadScores('battle')), ['BatGuy']);
  eq('S1b halls does NOT show BatGuy', names(core.loadScores('halls')), []);
  eq('S1c outlands does NOT show BatGuy', names(core.loadScores('outlands')), []);
  eq('S1d race does NOT show BatGuy', names(core.loadScores('race')), []);
  eq('S1e rush does NOT show BatGuy', names(core.loadScores('rush')), []);
  eq('S1f word does NOT show BatGuy', names(core.loadScores('word')), []);

  core.saveScore(row('HallGuy', 4000, 'halls'), 'halls');
  eq('S1g halls shows HallGuy', names(core.loadScores('halls')), ['HallGuy']);
  eq('S1h battle does NOT show HallGuy', names(core.loadScores('battle')), ['BatGuy']);
  eq('S1i outlands does NOT show HallGuy', names(core.loadScores('outlands')), []);
  check('S1j halls row carries mode tag', core.loadScores('halls')[0]?.mode === 'halls');

  core.saveScore(row('OutGuy', 3000, 'outlands'), 'outlands');
  eq('S1k outlands shows OutGuy', names(core.loadScores('outlands')), ['OutGuy']);
  eq('S1l battle does NOT show OutGuy', names(core.loadScores('battle')), ['BatGuy']);
  eq('S1m halls does NOT show OutGuy', names(core.loadScores('halls')), ['HallGuy']);

  core.saveScore(row('RacGuy', 2000, 'race'), 'race');
  core.saveScore(row('RusGuy', 1500, 'rush'), 'rush');
  core.saveScore(row('WorGuy', 1000, 'word'), 'word');
  eq('S1n race shows RacGuy', names(core.loadScores('race')), ['RacGuy']);
  eq('S1o rush shows RusGuy', names(core.loadScores('rush')), ['RusGuy']);
  eq('S1p word shows WorGuy', names(core.loadScores('word')), ['WorGuy']);
  eq('S1q battle still only BatGuy', names(core.loadScores('battle')), ['BatGuy']);
  eq('S1r halls still only HallGuy', names(core.loadScores('halls')), ['HallGuy']);
  eq('S1s outlands still only OutGuy', names(core.loadScores('outlands')), ['OutGuy']);
}

/* ========================================================== persistence */
console.log('\n── S2: persistence across reload ──');
{
  const core = await freshCore(); // same storage, fresh module = reload
  eq('S2a battle persists', names(core.loadScores('battle')), ['BatGuy']);
  eq('S2b halls persists', names(core.loadScores('halls')), ['HallGuy']);
  eq('S2c outlands persists', names(core.loadScores('outlands')), ['OutGuy']);
  eq('S2d race persists', names(core.loadScores('race')), ['RacGuy']);
  eq('S2e rush persists', names(core.loadScores('rush')), ['RusGuy']);
  eq('S2f word persists', names(core.loadScores('word')), ['WorGuy']);
}

/* ============================================================ migration */
console.log('\n── S3: legacy shared-key migration ──');
{
  store.clear();
  const HS_BATTLE = 'stormblade.hs.v4.battle';
  const HS_RACE = 'stormblade.hs.v4.race';
  const HS_HALLS = 'stormblade.hs.v4.halls';
  const HS_OUT = 'stormblade.hs.v4.outlands';
  const legacy = [
    { name: 'OldBat', score: 900, wave: 9, kills: 1, date: 0, mode: 'battle' },
    { name: 'OldUntagged', score: 800, wave: 8, kills: 1, date: 0 }, // no mode info
    { name: 'MaybeHall', score: 750, wave: 7, kills: 1, date: 0, mode: 'battle' }, // legacy re-tagged: stays
    { name: 'OldHall', score: 700, wave: 7, kills: 1, date: 0, mode: 'halls' },
    { name: 'OldOut', score: 600, wave: 6, kills: 1, date: 0, mode: 'outlands' },
  ];
  store.set(HS_BATTLE, JSON.stringify(legacy));
  store.set(HS_RACE, JSON.stringify([{ name: 'RaceOld', score: 555, wave: 5, kills: 1, date: 0, mode: 'race' }]));
  // pre-existing target key (partial data) — must merge, not overwrite
  store.set(HS_HALLS, JSON.stringify([{ name: 'KeepHall', score: 100, wave: 1, kills: 0, date: 0, mode: 'halls' }]));

  const core = await freshCore(); // FIRST import in this store → migration runs

  eq('S3a battle keeps battle-tagged rows', names(core.loadScores('battle')), ['OldBat', 'OldUntagged', 'MaybeHall']);
  eq('S3b halls received its tagged rows', names(core.loadScores('halls')), ['OldHall', 'KeepHall']);
  eq('S3c outlands received its tagged rows', names(core.loadScores('outlands')), ['OldOut']);
  eq('S3d race key untouched', names(core.loadScores('race')), ['RaceOld']);
  eq('S3e rush untouched (empty)', names(core.loadScores('rush')), []);
  eq('S3f word untouched (empty)', names(core.loadScores('word')), []);
  check(
    'S3g battle rows never reinterpreted as halls',
    !names(core.loadScores('halls')).includes('OldBat') && !names(core.loadScores('halls')).includes('MaybeHall') && !names(core.loadScores('halls')).includes('OldUntagged'),
  );
  check(
    'S3h battle rows never reinterpreted as outlands',
    !names(core.loadScores('outlands')).includes('OldBat') && !names(core.loadScores('outlands')).includes('OldUntagged'),
  );
  check('S3i halls rows no longer in battle key', !names(core.loadScores('battle')).includes('OldHall'));
  check('S3j outlands rows no longer in battle key', !names(core.loadScores('battle')).includes('OldOut'));

  const rawBattle = JSON.parse(store.get(HS_BATTLE));
  check(
    'S3k raw battle key holds no halls/outlands-tagged rows',
    rawBattle.every((s) => s.mode !== 'halls' && s.mode !== 'outlands'),
    JSON.stringify(rawBattle.map((s) => [s.name, s.mode])),
  );

  // merge rule: legacy row outranks pre-existing target row (best score wins)
  const hallsList = core.loadScores('halls');
  eq('S3m merged halls keeps best per name', hallsList.filter((s) => s.name === 'KeepHall').length, 1);
  check('S3n migrated OldHall retained', hallsList.some((s) => s.name === 'OldHall'));

  // a fresh battle save after migration must not resurrect moved rows
  core.saveScore({ name: 'NewBat', score: 9999, wave: 1, kills: 0, date: 0, mode: 'battle' }, 'battle');
  check(
    'S3o post-migration battle save cannot pull halls rows back',
    !names(core.loadScores('battle')).includes('OldHall') && !names(core.loadScores('battle')).includes('OldOut'),
  );
  eq('S3p battle board after new save', names(core.loadScores('battle')), ['NewBat', 'OldBat', 'OldUntagged', 'MaybeHall']);
}

/* ====================================================== idempotency */
console.log('\n── S4: migration runs once (idempotent) ──');
{
  const before = {
    battle: JSON.stringify(await (async () => { const c = await freshCore(); return c.loadScores('battle'); })()),
  };
  const core = await freshCore();
  eq('S4a battle board unchanged after re-import', names(core.loadScores('battle')), ['NewBat', 'OldBat', 'OldUntagged', 'MaybeHall']);
  eq('S4b halls board unchanged after re-import', names(core.loadScores('halls')), ['OldHall', 'KeepHall']);
  eq('S4c outlands board unchanged after re-import', names(core.loadScores('outlands')), ['OldOut']);
  check('S4d split flag set', !!store.get('stormblade.hs.v4.split-ho'));
  void before;
}

/* ============================================ account board rule (auth) */
console.log('\n── S5: accountBoard halls/outlands rule ──');
try {
  await build({
    entryPoints: ['src/game/auth.ts'],
    bundle: true,
    format: 'esm',
    outfile: authBundle,
    logLevel: 'silent',
  });
  // minimal extra stubs auth.ts may touch at module level
  globalThis.Telegram = undefined;
  const authCopy = path.join(outDir, `auth-${importSeq++}.mjs`);
  copyFileSync(authBundle, authCopy);
  const auth = await import(pathToFileURL(authCopy).href);
  // seed a device account with a battle PB
  const accounts = {
    hero9: { display: 'HeroNine', bestBattle: 777, bestRace: 0, bestRush: 0, bestWave: 9, bestSector: 0, bestBroken: 0, bladeBattle: '', bladeRace: '', bladeRush: '' },
  };
  store.set('stormblade.accounts.v1', JSON.stringify(accounts));
  const battleRows = auth.accountBoard('battle');
  check('S5a account battle PB appears on battle', battleRows.some((r) => r.score === 777), JSON.stringify(battleRows));
  eq('S5b halls never inherits account battle records', auth.accountBoard('halls'), []);
  eq('S5c outlands never inherits account battle records', auth.accountBoard('outlands'), []);
} catch (e) {
  check('S5 accountBoard rule', false, String(e && e.message ? e.message : e));
}

rmSync(outDir, { recursive: true, force: true });
console.log(`\n══ local-scores: ${pass} passed, ${fail} failed ══`);
if (fail) {
  console.log('failed:', failures.join(' | '));
  process.exit(1);
}
process.exit(0);
