/* Phase 3 behavioral verification — bundles the real meta.ts / auth.ts
 * with esbuild and runs them against browser API mocks.
 *
 *   npm run verify:phase3
 */
import assert from 'node:assert';
import { createHash } from 'node:crypto';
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

/* --------------------------------------------------------------------
 * Security hardening (round-16) — the REAL worker against a STATEFUL
 * KV stub: password hashing + migration, rate limits, cross-account
 * denial, score/runId/display validation, body-size guard, method
 * enforcement, admin key, and the ts last-write-wins profile merge.
 * ------------------------------------------------------------------ */
console.log('worker security hardening:');
const mkKV = () => {
  const m = new Map();
  const kv = {
    get: async (k) => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => {
      kv.puts++;
      m.set(k, String(v));
    },
    delete: async (k) => {
      m.delete(k);
    },
    list: async ({ prefix = '' } = {}) => ({
      keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
      list_complete: true,
    }),
    _m: m,
    puts: 0,
  };
  return kv;
};
const workerMod = (await import('./leaderboard-worker.js')).default;
const wcall = (path, body, opts = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (opts.ip) headers['cf-connecting-ip'] = opts.ip;
  const req = new Request(`https://w.test${path}`, {
    method: opts.method || 'POST',
    headers,
    body: opts.raw !== undefined ? opts.raw : JSON.stringify(body ?? {}),
  });
  return workerMod.fetch(req, opts.env);
};
const accOf = (kv, user) => JSON.parse(kv._m.get(`user:${user.toLowerCase()}`));

await ta('register stores PBKDF2 (not plain SHA-256); login rotates the token', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const reg = await (await wcall('/register', { user: 'sec-hero', pass: 'good-pass-1' }, { env })).json();
  assert.strictEqual(reg.ok, true, JSON.stringify(reg));
  const acc = accOf(kv, 'sec-hero');
  assert.ok(acc.hash.startsWith('pbkdf2$30000$'), `hash format → ${acc.hash.slice(0, 24)}…`);
  const login = await (await wcall('/login', { user: 'sec-hero', pass: 'good-pass-1' }, { env })).json();
  assert.strictEqual(login.ok, true, JSON.stringify(login));
  assert.notStrictEqual(login.token, reg.token, 'token must rotate on every login');
  assert.ok(accOf(kv, 'sec-hero').hash.startsWith('pbkdf2$'), 'hash survives login');
});

await ta('invalid authentication: wrong password and unknown user are rejected', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  await wcall('/register', { user: 'sec-two', pass: 'pass-1234' }, { env });
  const bad = await (await wcall('/login', { user: 'sec-two', pass: 'wrong-pass' }, { env })).json();
  assert.strictEqual(bad.error, 'bad_pw', JSON.stringify(bad));
  const nobody = await (await wcall('/login', { user: 'sec-ghost', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(nobody.error, 'no_user', JSON.stringify(nobody));
});

await ta('login rate limit: repeated failures lock the account — even for the right password', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_LOGIN_USER: '3', RL_WINDOW_S: '600' };
  await wcall('/register', { user: 'sec-lock', pass: 'pass-1234' }, { env });
  for (let i = 0; i < 2; i++) {
    const r = await (await wcall('/login', { user: 'sec-lock', pass: 'nope' }, { env })).json();
    assert.strictEqual(r.error, 'bad_pw', `attempt ${i + 1} → ${JSON.stringify(r)}`);
  }
  const third = await wcall('/login', { user: 'sec-lock', pass: 'nope' }, { env });
  const thirdBody = await third.json();
  assert.strictEqual(thirdBody.error, 'rate_limited', JSON.stringify(thirdBody));
  assert.strictEqual(third.status, 429, 'rate_limited must be a 429');
  const withRightPw = await (await wcall('/login', { user: 'sec-lock', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(withRightPw.error, 'rate_limited', 'correct password must not bypass an active lockout');
});

await ta('successful login clears the failure counter (no lockout after recovery)', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_LOGIN_USER: '3', RL_WINDOW_S: '600' };
  await wcall('/register', { user: 'sec-recover', pass: 'pass-1234' }, { env });
  await wcall('/login', { user: 'sec-recover', pass: 'nope' }, { env });
  await wcall('/login', { user: 'sec-recover', pass: 'nope' }, { env });
  const ok = await (await wcall('/login', { user: 'sec-recover', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(ok.ok, true, JSON.stringify(ok));
  const after1 = await (await wcall('/login', { user: 'sec-recover', pass: 'nope' }, { env })).json();
  assert.strictEqual(after1.error, 'bad_pw', `counter must have been cleared → ${JSON.stringify(after1)}`);
  await wcall('/login', { user: 'sec-recover', pass: 'nope' }, { env });
  const after3 = await (await wcall('/login', { user: 'sec-recover', pass: 'nope' }, { env })).json();
  assert.strictEqual(after3.error, 'rate_limited', `third fresh failure locks → ${JSON.stringify(after3)}`);
});

await ta('per-IP rate limit stops password spraying across usernames', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_LOGIN_IP: '4', RL_LOGIN_USER: '999', RL_WINDOW_S: '600' };
  const ip = '203.0.113.9';
  await wcall('/register', { user: 'sec-spray1', pass: 'pass-1234' }, { env, ip });
  await wcall('/register', { user: 'sec-spray2', pass: 'pass-1234' }, { env, ip });
  for (let i = 0; i < 3; i++) {
    const r = await (await wcall('/login', { user: 'sec-spray1', pass: 'nope' }, { env, ip })).json();
    assert.strictEqual(r.error, 'bad_pw', JSON.stringify(r));
  }
  const cross = await (await wcall('/login', { user: 'sec-spray2', pass: 'nope' }, { env, ip })).json();
  assert.strictEqual(cross.error, 'rate_limited', `IP limit must apply across usernames → ${JSON.stringify(cross)}`);
});

await ta('register rate limit: mass registration from one IP is throttled', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_REG_IP: '3', RL_WINDOW_S: '600' };
  const ip = '198.51.100.7';
  for (let i = 1; i <= 3; i++) {
    const r = await (await wcall('/register', { user: `sec-reg${i}`, pass: 'pass-1234' }, { env, ip })).json();
    assert.strictEqual(r.ok, true, `register ${i} → ${JSON.stringify(r)}`);
  }
  const fourth = await wcall('/register', { user: 'sec-reg4', pass: 'pass-1234' }, { env, ip });
  const fourthBody = await fourth.json();
  assert.strictEqual(fourthBody.error, 'rate_limited', JSON.stringify(fourthBody));
  assert.strictEqual(fourth.status, 429);
});

await ta('cross-account access denied: a token only works for its own account', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const a = await (await wcall('/register', { user: 'sec-alice', pass: 'pass-1234' }, { env })).json();
  const b = await (await wcall('/register', { user: 'sec-bob', pass: 'pass-1234' }, { env })).json();
  const prof = await (
    await wcall('/profile', { user: 'sec-alice', token: b.token, profile: { coins: 99999999 }, ts: Date.now() }, { env })
  ).json();
  assert.strictEqual(prof.error, 'bad_token', `profile with foreign token → ${JSON.stringify(prof)}`);
  const sub = await (await wcall('/submit', { user: 'sec-alice', token: b.token, mode: 'battle', score: 4242 }, { env })).json();
  assert.strictEqual(sub.error, 'bad_token', `submit with foreign token → ${JSON.stringify(sub)}`);
  assert.strictEqual(accOf(kv, 'sec-alice').profile, null, "victim's profile must stay untouched");
  const forged = await (await wcall('/profile', { user: 'sec-alice', token: 'forged-token-000', profile: { coins: 1 }, ts: Date.now() }, { env })).json();
  assert.strictEqual(forged.error, 'bad_token', JSON.stringify(forged));
});

await ta('profile merge: newest ts wins scalars (spending syncs down), owned lists always union', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const reg = await (await wcall('/register', { user: 'sec-dave', pass: 'pass-1234' }, { env })).json();
  const push = (profile, ts) =>
    wcall('/profile', { user: 'sec-dave', token: reg.token, profile, ...(ts !== undefined ? { ts } : {}) }, { env });
  await push({ coins: 1000, gems: 10, ownedSwords: ['storm-blade', 'alpha'], hero: 'storm' }, 1000);
  const spent = await (await push({ coins: 500, ownedSwords: ['beta'], hero: 'storm' }, 2000)).json();
  assert.strictEqual(spent.profile.coins, 500, 'newer (lower) balance must win — no max() resurrection');
  assert.deepStrictEqual([...spent.profile.ownedSwords].sort(), ['alpha', 'beta', 'storm-blade'], 'owned lists union');
  const stale = await (await push({ coins: 900, ownedSwords: ['gamma'] }, 500)).json();
  assert.strictEqual(stale.profile.coins, 500, 'an OLDER push must never overwrite newer state');
  assert.ok(stale.profile.ownedSwords.includes('gamma'), 'union still applies to older pushes');
  const legacy = await (await push({ coins: 777, ownedSwords: [] })).json();
  assert.strictEqual(legacy.profile.coins, 777, 'no-ts (old cached client) keeps the historical max-merge');
  const newest = await (await push({ coins: 100, ownedSwords: [] }, 3000)).json();
  assert.strictEqual(newest.profile.coins, 100, 'freshest ts wins again');
  assert.strictEqual(accOf(kv, 'sec-dave').profile.ts, 3000, 'server records the newest ts');
});

await ta('duplicate runId: the same run is acknowledged once and never reprocessed', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const reg = await (await wcall('/register', { user: 'sec-eve', pass: 'pass-1234' }, { env })).json();
  const runId = 'run-AAAA-1111';
  const first = await (await wcall('/submit', { user: 'sec-eve', token: reg.token, mode: 'battle', score: 1000, wave: 5, runId }, { env })).json();
  assert.strictEqual(first.ok, true, JSON.stringify(first));
  const replay = await (await wcall('/submit', { user: 'sec-eve', token: reg.token, mode: 'battle', score: 50000, wave: 99, runId }, { env })).json();
  assert.strictEqual(replay.ok, true, `replay must be acknowledged → ${JSON.stringify(replay)}`);
  assert.strictEqual(replay.dup, true, 'replay must be flagged as duplicate');
  assert.strictEqual(accOf(kv, 'sec-eve').battle, 1000, 'replayed run must NOT raise the personal best');
  const board = JSON.parse(kv._m.get('board:battle'));
  assert.strictEqual(board.find((r) => r.name === 'sec-eve').score, 1000, 'board row unchanged by replay');
});

await ta('fabricated scores rejected: 0, negative, over-cap, non-numeric', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const reg = await (await wcall('/register', { user: 'sec-frank', pass: 'pass-1234' }, { env })).json();
  for (const score of [0, -5, 50_000_001, 'not-a-number']) {
    const r = await (await wcall('/submit', { user: 'sec-frank', token: reg.token, mode: 'battle', score, wave: 1 }, { env })).json();
    assert.strictEqual(r.error, 'bad_score', `score ${JSON.stringify(score)} → ${JSON.stringify(r)}`);
  }
  const ok = await (await wcall('/submit', { user: 'sec-frank', token: reg.token, mode: 'battle', score: 50_000_000, wave: 1 }, { env })).json();
  assert.strictEqual(ok.ok, true, `the documented cap itself must be accepted → ${JSON.stringify(ok)}`);
});

await ta('oversized request body → 413 before any processing', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const res = await wcall('/profile', { user: 'sec-big', token: 'x', profile: { coins: 1, junk: 'A'.repeat(70_000) } }, { env });
  assert.strictEqual(res.status, 413, `status → ${res.status}`);
  const body = await res.json();
  assert.strictEqual(body.error, 'too_big', JSON.stringify(body));
});

await ta('display fields clamped, blade sanitized, race sector recomputed from score', async () => {
  const kv = mkKV();
  const env = { BOARD: kv };
  const reg = await (await wcall('/register', { user: 'sec-grace', pass: 'pass-1234' }, { env })).json();
  const r1 = await (
    await wcall(
      '/submit',
      { user: 'sec-grace', token: reg.token, mode: 'battle', score: 2000, wave: 999_999_999, kills: 99_999_999_999, blade: '<img onerror=x> storm-blade' },
      { env },
    )
  ).json();
  assert.strictEqual(r1.ok, true, JSON.stringify(r1));
  const acc = accOf(kv, 'sec-grace');
  assert.strictEqual(acc.wave, 50_000, `wave clamped → ${acc.wave}`);
  const row = JSON.parse(kv._m.get('board:battle')).find((x) => x.name === 'sec-grace');
  assert.strictEqual(row.kills, 1_000_000, `kills clamped → ${row.kills}`);
  assert.ok(!/[<>\s]/.test(row.blade), `blade sanitized → ${JSON.stringify(row.blade)}`);
  assert.ok(row.blade.length <= 40, `blade length → ${row.blade.length}`);
  const r2 = await (
    await wcall('/submit', { user: 'sec-grace', token: reg.token, mode: 'race', score: 6000, wave: 99_999 }, { env })
  ).json();
  assert.strictEqual(r2.ok, true, JSON.stringify(r2));
  assert.strictEqual(accOf(kv, 'sec-grace').sector, 3, 'race sector = floor(6000/3000)+1, client wave ignored');
});

await ta('method enforcement: PUT /login → 405', async () => {
  const kv = mkKV();
  const res = await wcall('/login', { user: 'x', pass: 'yyyy' }, { env: { BOARD: kv }, method: 'PUT' });
  assert.strictEqual(res.status, 405, `status → ${res.status}`);
  const body = await res.json();
  assert.strictEqual(body.error, 'bad_method', JSON.stringify(body));
});

await ta('/reset requires ADMIN_KEY (unset or wrong → 403)', async () => {
  const kv = mkKV();
  const noKey = await (await wcall('/reset', { mode: 'all' }, { env: { BOARD: kv } })).json();
  assert.strictEqual(noKey.error, 'bad_key', JSON.stringify(noKey));
  const env = { BOARD: kv, ADMIN_KEY: 's3cret-admin' };
  const wrong = await wcall('/reset', { key: 'guess', mode: 'all' }, { env });
  assert.strictEqual(wrong.status, 403, `wrong key status → ${wrong.status}`);
  const right = await (await wcall('/reset', { key: 's3cret-admin', mode: 'battle' }, { env })).json();
  assert.strictEqual(right.ok, true, JSON.stringify(right));
});

await ta('legacy SHA-256 account logs in and is transparently upgraded to PBKDF2', async () => {
  const kv = mkKV();
  const salt = 'aabbccdd11223344';
  const legacyHash = createHash('sha256').update(`${salt}::old-pass-1`).digest('hex');
  kv._m.set(
    'user:sec-old',
    JSON.stringify({
      display: 'sec-old', salt, hash: legacyHash, token: 'tok-legacy',
      battle: 700, race: 0, rush: 0, wave: 3, sector: 0, broken: 0, halls: 0, outlands: 0,
      bladeBattle: '', bladeRace: '', bladeRush: '', profile: null,
    }),
  );
  const env = { BOARD: kv };
  const login = await (await wcall('/login', { user: 'sec-old', pass: 'old-pass-1' }, { env })).json();
  assert.strictEqual(login.ok, true, JSON.stringify(login));
  assert.strictEqual(login.best.battle, 700, 'existing records stay fully readable');
  const after = accOf(kv, 'sec-old');
  assert.ok(after.hash.startsWith('pbkdf2$'), `legacy hash upgraded → ${after.hash.slice(0, 20)}…`);
  assert.notStrictEqual(after.token, 'tok-legacy', 'token rotated');
  const bad = await (await wcall('/login', { user: 'sec-old', pass: 'still-wrong' }, { env })).json();
  assert.strictEqual(bad.error, 'bad_pw', JSON.stringify(bad));
});

await ta('client local password store: legacy verifies+upgrades, PBKDF2 verifies, wrong pw fails', async () => {
  const salt = 'deadbeefdeadbeef';
  const legacy = createHash('sha256').update(`stormblade::${salt}::pw99-pass`).digest('hex');
  const v1 = await auth.verifyLocalPw('pw99-pass', salt, legacy);
  assert.strictEqual(v1.ok, true, 'legacy local hash must still verify');
  assert.ok(v1.upgrade && v1.upgrade.startsWith('pbkdf2$100000$'), `upgrade format → ${v1.upgrade}`);
  const v2 = await auth.verifyLocalPw('pw99-pass', salt, v1.upgrade);
  assert.strictEqual(v2.ok, true, 'upgraded hash must verify');
  assert.ok(!v2.upgrade, 'PBKDF2 hash needs no further upgrade');
  const v3 = await auth.verifyLocalPw('wrong-pass', salt, v1.upgrade);
  assert.strictEqual(v3.ok, false, 'wrong password must fail');
});

await ta('registerAccount stores the PBKDF2 format in the local account book', async () => {
  fetchImpl = async (url) => {
    if (String(url).endsWith('/register')) {
      return new Response(JSON.stringify({ ok: true, user: 'LocalHero', token: 'tok-local', profile: null }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 200 });
  };
  const res = await auth.registerAccount('LocalHero', 'pw-local-1');
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  const books = JSON.parse(store.get('stormblade.accounts.v1'));
  assert.ok(books['localhero'], 'local account book entry exists');
  assert.ok(books['localhero'].hash.startsWith('pbkdf2$'), `local hash format → ${books['localhero'].hash.slice(0, 20)}…`);
  fetchImpl = async () => { throw new TypeError('network down'); };
});

await ta('authenticated write guards: profile → 429 rate_limited, submit → transient server (client re-queues)', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_PROFILE: '2', RL_SUBMIT: '3', RL_WINDOW_S: '600' };
  const reg = await (await wcall('/register', { user: 'sec-guard', pass: 'pass-1234' }, { env })).json();
  const push = (ts) =>
    wcall('/profile', { user: 'sec-guard', token: reg.token, profile: { coins: 10 }, ts }, { env });
  assert.strictEqual((await (await push(1000)).json()).ok, true, 'push 1 within quota');
  assert.strictEqual((await (await push(2000)).json()).ok, true, 'push 2 within quota');
  const p3 = await push(3000);
  const p3Body = await p3.json();
  assert.strictEqual(p3Body.error, 'rate_limited', `push 3 over quota → ${JSON.stringify(p3Body)}`);
  assert.strictEqual(p3.status, 429, 'profile guard is a 429');
  const sub = (score) =>
    wcall('/submit', { user: 'sec-guard', token: reg.token, mode: 'battle', score, wave: 1 }, { env });
  for (const score of [100, 200, 300]) {
    assert.strictEqual((await (await sub(score)).json()).ok, true, `submit ${score} within quota`);
  }
  const s4 = await sub(400);
  const s4Body = await s4.json();
  assert.strictEqual(s4.status, 429, `submit guard status → ${s4.status}`);
  assert.strictEqual(s4Body.error, 'server', `error MUST be "server" so the client re-queues → ${JSON.stringify(s4Body)}`);
  assert.strictEqual(accOf(kv, 'sec-guard').battle, 300, 'blocked submit leaves the account untouched');
});

await ta('KV write exhaustion fixed: 500 failed logins + 20 name_taken attempts add ZERO KV writes', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_LOGIN_USER: '100000', RL_LOGIN_IP: '100000', RL_REG_IP: '100000', RL_WINDOW_S: '600' };
  const reg = await (await wcall('/register', { user: 'kv-zero', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(reg.ok, true, JSON.stringify(reg));
  // a successful registration costs exactly the account record (was 2: record + counter)
  assert.strictEqual(kv.puts, 1, `register success = 1 KV write → ${kv.puts}`);
  for (let i = 0; i < 500; i++) {
    const b = await (await wcall('/login', { user: 'kv-zero', pass: `wrong-${i}` }, { env })).json();
    assert.strictEqual(b.error, 'bad_pw', `attempt ${i} → ${JSON.stringify(b)}`);
  }
  assert.strictEqual(kv.puts, 1, `500 failed logins must add ZERO KV writes (before: 2 each = 1000 = full daily quota) → puts=${kv.puts}`);
  for (let i = 0; i < 20; i++) {
    const b = await (await wcall('/register', { user: 'kv-zero', pass: 'pass-1234' }, { env })).json();
    assert.strictEqual(b.error, 'name_taken', JSON.stringify(b));
  }
  assert.strictEqual(kv.puts, 1, `20 name_taken attempts must add ZERO KV writes (before: 1 each) → puts=${kv.puts}`);
  const ok = await (await wcall('/login', { user: 'kv-zero', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(ok.ok, true, JSON.stringify(ok));
  assert.strictEqual(kv.puts, 2, `successful login = exactly 1 write (token rotation) → puts=${kv.puts}`);
});

await ta('concurrent failed logins counted exactly — no read-then-bump race, no KV writes', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_LOGIN_USER: '10', RL_LOGIN_IP: '99999', RL_REG_IP: '100000', RL_WINDOW_S: '600' };
  const reg = await (await wcall('/register', { user: 'kv-para', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(reg.ok, true, JSON.stringify(reg));
  assert.strictEqual(kv.puts, 1, JSON.stringify(reg));
  const burst = await Promise.all(
    Array.from({ length: 40 }, async () => (await wcall('/login', { user: 'kv-para', pass: 'nope' }, { env })).json()),
  );
  const bad = burst.filter((r) => r.error === 'bad_pw').length;
  const rl = burst.filter((r) => r.error === 'rate_limited').length;
  // the KV counters raced here: all 40 got bad_pw with limit 10. Memory
  // counters increment synchronously → exactly limit-1 guesses land, the
  // attempt that crosses the limit is labelled, everyone else is blocked.
  assert.strictEqual(bad, 9, `exactly limit-1 parallel guesses may fail open → ${bad}`);
  assert.strictEqual(rl, 31, `the other 31 must be throttled → ${rl}`);
  assert.strictEqual(bad + rl, 40, 'every response is accounted for');
  const right = await (await wcall('/login', { user: 'kv-para', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(right.error, 'rate_limited', `correct password stays blocked during lockout → ${JSON.stringify(right)}`);
  assert.strictEqual(kv.puts, 1, `the whole burst cost zero KV writes → puts=${kv.puts}`);
});

await ta('malformed request bodies still hit the throttle (no bypass, no 500, zero KV writes)', async () => {
  const kv = mkKV();
  const env = { BOARD: kv, RL_LOGIN_USER: '4', RL_LOGIN_IP: '99999', RL_REG_IP: '100000', RL_WINDOW_S: '600' };
  const reg = await (await wcall('/register', { user: 'kv-mal', pass: 'pass-1234' }, { env })).json();
  assert.strictEqual(reg.ok, true, JSON.stringify(reg));
  const putsAfterRegister = kv.puts;
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const res = await wcall('/login', undefined, { env, raw: '{"user":' }); // invalid JSON
    statuses.push(res.status);
    const b = await res.json();
    assert.ok(b.error === 'no_user' || b.error === 'rate_limited', `malformed body ${i} → ${JSON.stringify(b)}`);
  }
  // body parses to {} → user '' → still counted: 3× no_user, then the
  // attempt that crosses limit=4 is labelled, then the gate blocks
  assert.deepStrictEqual(statuses, [200, 200, 200, 429, 429, 429], `statuses → ${JSON.stringify(statuses)}`);
  assert.strictEqual(kv.puts, putsAfterRegister, `malformed attempts cost zero KV writes → puts=${kv.puts}`);
});

console.log(`\n${passed} assertions passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);
rmSync(outDir, { recursive: true, force: true });
