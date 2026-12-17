/* Phase 3 behavioral verification — bundles the real meta.ts / auth.ts
 * with esbuild and runs them against browser API mocks.
 *
 *   npm run verify:phase3
 */
import assert from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

/* ---------- localStorage mock ---------- */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

/* ---------- fetch mock ---------- */
let fetchImpl = async () => { throw new TypeError('network down'); };
globalThis.fetch = (...a) => fetchImpl(...a);

/* ---------- window stub (Telegram module no-ops outside a browser) ---------- */
globalThis.window = globalThis.window || {};

const outDir = mkdtempSync(path.join(tmpdir(), 'sb-verify-'));
await build({
  entryPoints: ['src/game/meta.ts', 'src/game/auth.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  logLevel: 'error',
});
const meta = await import(path.join(outDir, 'meta.mjs'));
const auth = await import(path.join(outDir, 'auth.mjs'));

let passed = 0;
const t = (name, fn) => {
  try { fn(); passed++; console.log('  PASS', name); }
  catch (e) { console.error('  FAIL', name, '→', e.message); process.exitCode = 1; }
};
const ta = async (name, fn) => {
  try { await fn(); passed++; console.log('  PASS', name); }
  catch (e) { console.error('  FAIL', name, '→', e.message); process.exitCode = 1; }
};

const D = meta.defaultProfile();
const snap = (profile, at = 1000) => ({ v: 1, at, profile: { ...D, ...profile } });

console.log('mergeAccountState:');
t('no server, no snapshot → fresh defaults + device lang + display name', () => {
  const m = meta.mergeAccountState(null, null, 'fa', 'Alex');
  assert.strictEqual(m.coins, 0);
  assert.deepStrictEqual(m.ownedHeroes, ['storm']);
  assert.strictEqual(m.lang, 'fa');
  assert.strictEqual(m.name, 'Alex');
  assert.strictEqual(m.hero, 'storm');
});
t('server only → server wallet/equip, defaults unioned into owned', () => {
  const m = meta.mergeAccountState(
    { coins: 500, gems: 3, ownedSwords: ['storm-blade', 'ember-saber'], sword: 'ember-saber', lang: 'en' },
    null, 'en', 'Alex',
  );
  assert.strictEqual(m.coins, 500);
  assert.strictEqual(m.sword, 'ember-saber');
  assert.ok(m.ownedSwords.includes('ember-saber') && m.ownedSwords.includes('storm-blade'));
});
t('snapshot only → snapshot wallet wins', () => {
  const m = meta.mergeAccountState(null, snap({ coins: 321, gems: 7 }), 'en', 'Alex');
  assert.strictEqual(m.coins, 321);
  assert.strictEqual(m.gems, 7);
});
t('spent coins: snapshot (lower) wins over server — no max() resurrection', () => {
  const m = meta.mergeAccountState({ coins: 500, gems: 10 }, snap({ coins: 200, gems: 4 }), 'en', 'Alex');
  assert.strictEqual(m.coins, 200, 'spent coins must stay spent');
  assert.strictEqual(m.gems, 4);
});
t('offline gains: snapshot (higher) wins over server', () => {
  const m = meta.mergeAccountState({ coins: 500 }, snap({ coins: 800 }), 'en', 'Alex');
  assert.strictEqual(m.coins, 800);
});
t('owned lists are a union across base + server + snapshot', () => {
  const m = meta.mergeAccountState(
    { ownedHeroes: ['storm', 'ember'] },
    snap({ ownedHeroes: ['storm', 'shadow'], ownedMaps: ['storm', 'neon'] }),
    'en', 'Alex',
  );
  assert.ok(m.ownedHeroes.includes('ember'), 'server purchase kept');
  assert.ok(m.ownedHeroes.includes('shadow'), 'snapshot purchase kept');
  assert.ok(m.ownedMaps.includes('neon'), 'snapshot map kept');
});
t('invalid equipped ids fall back safely', () => {
  const m = meta.mergeAccountState({ hero: 'ghost-hero' }, snap({ sword: 'no-such-blade' }), 'en', 'Alex');
  assert.strictEqual(m.hero, 'storm');
  assert.strictEqual(m.sword, 'storm-blade');
});
t('snapshot roundtrip through localStorage survives', () => {
  meta.saveAccountSnapshot('alex', { ...D, coins: 777 });
  const loaded = meta.loadAccountSnapshot('alex');
  assert.ok(loaded && loaded.profile.coins === 777 && typeof loaded.at === 'number');
});
t('corrupt snapshot reads as null (never throws)', () => {
  store.set('stormblade.profile.acc.bad', '{not json');
  assert.strictEqual(meta.loadAccountSnapshot('bad'), null);
});

console.log('offline submission queue:');
await ta('failed submit (offline) queues exactly one entry with its runId', async () => {
  store.set('stormblade.session.v1', 'alex');
  store.set('stormblade.token.v1', 'tok1');
  fetchImpl = async () => { throw new TypeError('network down'); };
  await auth.submitOnlineScore('battle', 1200, 4, 'storm-blade', 9, 'run-1');
  const q = JSON.parse(store.get('stormblade.pending.v1') || '[]');
  assert.strictEqual(q.length, 1);
  assert.strictEqual(q[0].id, 'run-1');
  assert.strictEqual(q[0].user, 'alex');
  assert.strictEqual(q[0].token, 'tok1');
});
await ta('submitting the same runId again does not duplicate the entry', async () => {
  await auth.submitOnlineScore('battle', 1200, 4, 'storm-blade', 9, 'run-1');
  const q = JSON.parse(store.get('stormblade.pending.v1'));
  assert.strictEqual(q.length, 1);
});
await ta('flush while still offline keeps the entry', async () => {
  await auth.flushPendingSubmissions();
  const q = JSON.parse(store.get('stormblade.pending.v1'));
  assert.strictEqual(q.length, 1);
});
await ta('flush after reconnect acknowledges and clears it', async () => {
  let seen = null;
  fetchImpl = async (url, opts) => {
    seen = JSON.parse(opts.body);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await auth.flushPendingSubmissions();
  const q = JSON.parse(store.get('stormblade.pending.v1'));
  assert.strictEqual(q.length, 0, 'acknowledged run must leave the queue');
  assert.strictEqual(seen.runId, 'run-1', 'runId must travel with the replay');
  assert.strictEqual(seen.token, 'tok1');
});
await ta('guest (no session) never queues and never fetches', async () => {
  store.delete('stormblade.session.v1');
  let called = 0;
  fetchImpl = async () => { called++; return new Response('{}', { status: 200 }); };
  await auth.submitOnlineScore('race', 900, 2, 'storm-blade', 3, 'run-guest');
  assert.strictEqual(called, 0);
  assert.ok(!store.has('stormblade.pending.v1') || JSON.parse(store.get('stormblade.pending.v1')).length === 0);
  store.set('stormblade.session.v1', 'alex');
});
await ta('permanent server rejection is dropped (cannot loop forever)', async () => {
  fetchImpl = async () => { throw new TypeError('down'); };
  await auth.submitOnlineScore('rush', 500, 1, 'axe', 2, 'run-perm');
  fetchImpl = async () => new Response(JSON.stringify({ ok: false, error: 'bad_score' }), { status: 200 });
  await auth.flushPendingSubmissions();
  const q = JSON.parse(store.get('stormblade.pending.v1') || '[]');
  assert.strictEqual(q.length, 0);
});
await ta('transient server error stays queued for the next flush', async () => {
  fetchImpl = async () => { throw new TypeError('down'); };
  await auth.submitOnlineScore('word', 400, 3, 'storm-blade', 1, 'run-trans');
  fetchImpl = async () => new Response(JSON.stringify({ ok: false, error: 'server' }), { status: 500 });
  await auth.flushPendingSubmissions();
  const q = JSON.parse(store.get('stormblade.pending.v1'));
  assert.strictEqual(q.length, 1);
});
await ta('login rotates the queued entry token so old runs can still land', async () => {
  fetchImpl = async (url) => {
    if (String(url).endsWith('/login')) {
      return new Response(JSON.stringify({ ok: true, user: 'Alex', token: 'tok2', best: {}, profile: null }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 200 });
  };
  const res = await auth.loginAccount('alex', 'pw123');
  assert.strictEqual(res.ok, true);
  const q = JSON.parse(store.get('stormblade.pending.v1'));
  assert.strictEqual(q[0].token, 'tok2', 'queued runs must use the fresh token');
  // clean the transient entry so later tests are isolated
  store.delete('stormblade.pending.v1');
});

/* --------------------------------------------------------------------
 * Name filter: Persian (Farsi) swears written in Latin letters.
 * Client (validateName) must reject them, the worker (badName via the
 * real /register route) must reject them too — and real Persian names
 * must still pass so the roots never over-block.
 * ------------------------------------------------------------------ */
console.log('name filter — Persian swears in Latin letters:');
const faBanned = [
  // the user's examples + the root families they belong to
  'koskesh', 'Kooni', 'kir',
  // leet / separator evasions (normalize must flatten them)
  'k0s_k3sh', 'K1R', 'k00n1', 'g0h', 'mader-sag', 'kos-kesh',
  // other high-frequency Latin-script Persian swears
  'jendeh', 'eozi', 'lashy', 'gayideh', 'binamoose', 'chaghal', 'khaye',
  'kallekhar', 'dool', 'jakesh', 'kesafat', 'oolagh', 'martike', 'guuz',
  'madersag', 'pedarsag', 'kun', 'kus', 'khar',
];
t('client rejects Persian swears written in Latin letters', () => {
  for (const n of faBanned) {
    assert.strictEqual(auth.validateName(n), 'banned', `validateName(${JSON.stringify(n)}) should be banned`);
  }
});
await ta('worker /register rejects the same Persian swears (server floor)', async () => {
  const worker = (await import('./leaderboard-worker.js')).default;
  const reg = async (user) => {
    const req = new Request('https://w.test/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user, pass: '1234' }),
    });
    // fake KV: the kv_not_bound guard sits before badName, so bind a stub —
    // bad names must still die at badName, never reaching get/put
    const res = await worker.fetch(req, { BOARD: { get: async () => null, put: async () => {} } });
    return res.json();
  };
  for (const n of faBanned) {
    const out = await reg(n);
    assert.strictEqual(out.error, 'name_banned', `worker register(${JSON.stringify(n)}) → ${JSON.stringify(out)}`);
  }
});
t('real Persian names still pass (roots must not over-block)', () => {
  const clean = ['Kian', 'Arshia', 'Saghar', 'Reza', 'Khosrow', 'Zahra', 'Mohammad', 'Omid', 'Sina', 'Fatemeh', 'Kourosh', 'Farshid'];
  for (const n of clean) {
    assert.strictEqual(auth.validateName(n), null, `validateName(${JSON.stringify(n)}) should pass`);
  }
});
await ta('worker accepts a real Persian name (parity floor)', async () => {
  const worker = (await import('./leaderboard-worker.js')).default;
  const req = new Request('https://w.test/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: 'Saghar', pass: '1234' }),
  });
  const res = { get: async () => null, put: async () => {} };
  const out = await (await worker.fetch(req, { BOARD: res })).json();
  // a clean Persian name sails past badName and registers on the stub KV
  assert.strictEqual(out.ok, true, JSON.stringify(out));
});

console.log(`\n${passed} assertions passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);
rmSync(outDir, { recursive: true, force: true });
