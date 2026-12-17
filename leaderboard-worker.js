/**
 * STORMBLADE — ONLINE ACCOUNTS + GLOBAL LEADERBOARD
 * Cloudflare Worker (free tier, no credit card).
 *
 * This is what makes accounts actually mean something: every player
 * registers here, and everyone sees the same board.
 *
 * ── DEPLOY (about 10 minutes) ─────────────────────────────────────────
 * 1. https://dash.cloudflare.com  →  Workers & Pages  →  Create Worker
 *    Name it e.g. "stormblade-api", click Deploy, then "Edit code",
 *    delete the sample, paste THIS whole file, and Deploy again.
 *
 * 2. Create storage:  left menu → Storage & Databases → KV →
 *    Create namespace, name it "stormblade".
 *
 * 3. Bind it:  your Worker → Settings → Bindings → Add → KV namespace
 *    Variable name MUST be exactly:  BOARD
 *    Namespace: stormblade  → Save & Deploy.
 *
 * 4. Copy your worker URL, e.g.
 *      https://stormblade-api.yourname.workers.dev
 *
 * 5. In the game source open  src/game/meta.ts  and set:
 *      export const LEADERBOARD_API = 'https://stormblade-api.yourname.workers.dev';
 *
 * 6. npm run build  → re-upload dist/index.html.
 *    Now James and Alex see each other's scores. Done.
 * ──────────────────────────────────────────────────────────────────────
 *
 * ROUTES  (all POST bodies ≤ 64 KB, non-GET/POST → 405)
 *   POST /register  {user, pass}                          → create account
 *   POST /login     {user, pass}                          → sign in (returns profile)
 *   POST /submit    {user, token, mode, score, wave, blade, platform, runId}
 *   POST /profile   {user, token, profile, ts}            → save coins/skins/maps
 *   GET  /board?mode=battle|race|rush|word|halls|outlands → top 50
 *   POST /reset     {key, mode?, wipeAccounts?}           → admin (ADMIN_KEY)
 *
 * SECURITY (round-16 hardening — see SECURITY-AUDIT.md)
 *   · passwords: PBKDF2-SHA256, default 30 000 iters (env PW_ITERS,
 *     clamped 10k–100k = the workerd runtime ceiling); legacy plain
 *     SHA-256 accounts verify and upgrade transparently on login
 *   · rate limits: in-memory on /login (per-user + per-IP), /register
 *     (per-IP) and /profile + /submit — failed auth costs ZERO KV writes
 *     (the Free plan's 1 000 writes/day must not be exhaustible).
 *     Knobs: RL_LOGIN_USER, RL_LOGIN_IP, RL_REG_IP, RL_WINDOW_S,
 *     RL_PROFILE, RL_SUBMIT
 *   · /profile merge: ts-based last-write-wins for scalars (fixes the
 *     old max() currency resurrection), owned lists always union;
 *     pushes without ts keep the historical max-merge (old clients)
 *   · /submit: score 1..50M enforced; wave/kills CLAMPED; blade charset-
 *     whitelisted; race sector recomputed from score; runId dedupe ring
 *   · constant-time compares for token / password / admin key
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/* --------------------------------------------------------------- utils */

async function sha256(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const randHex = (n = 16) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/* ------------------------------------------------------ crypto helpers */

/** Constant-time compare — never leaks match position through timing. */
function ctEq(a, b) {
  const x = String(a);
  const y = String(b);
  let d = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) d |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return d === 0;
}

const te = new TextEncoder();
const hexToBytes = (hex) => {
  const a = new Uint8Array(Math.floor(String(hex).length / 2));
  for (let i = 0; i < a.length; i++) a[i] = parseInt(String(hex).slice(i * 2, i * 2 + 2), 16);
  return a;
};
const bytesToHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** PBKDF2-SHA256 — the work factor a single-round SHA-256 lacks. */
async function pbkdf2Hex(pass, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex), iterations: iter },
    key,
    256,
  );
  return bytesToHex(bits);
}

/**
 * Iteration count: env-tunable (PW_ITERS), clamped to what the Workers
 * runtime accepts (PBKDF2 > 100 000 is refused outright by workerd).
 * Default 30 000 ≈ 7 ms CPU — inside the Free plan's 10 ms/request budget
 * (100 000 measures ≈ 23 ms and can trip Error 1102 under load).
 */
const pwIters = (env) => {
  const v = Number(env.PW_ITERS);
  return Number.isFinite(v) && v > 0 ? Math.min(100_000, Math.max(10_000, Math.floor(v))) : 30_000;
};

/** Mint a new password record: { salt, hash: "pbkdf2$<iter>$<hex>" }. */
async function newPassHash(pass, env) {
  const iter = pwIters(env);
  const salt = randHex(16);
  return { salt, hash: `pbkdf2$${iter}$${await pbkdf2Hex(pass, salt, iter)}` };
}

/**
 * Verify a stored hash. Current format `pbkdf2$<iter>$<hex>` derives with
 * the account's own iteration count; legacy accounts hold a plain SHA-256
 * hex (old `sha256(salt::pass)` scheme) and are re-hashed transparently on
 * the next successful login (upgrade: <new hash>).
 */
async function verifyPass(acc, pass) {
  const stored = String(acc.hash || '');
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    const iter = Number(parts[1]) || 30_000;
    try {
      return { ok: ctEq(await pbkdf2Hex(pass, String(acc.salt || ''), iter), parts[2] || ''), upgrade: null };
    } catch {
      return { ok: false, upgrade: null };
    }
  }
  const ok = ctEq(await sha256(`${acc.salt}::${pass}`), stored);
  return { ok, upgrade: ok };
}

/* ----------------------------------------------------- rate limiting ---
 * ALL counters live in isolate memory (the `l1` map): failed
 * authentication attempts must cost ZERO KV writes. The Free plan allows
 * 1 000 KV writes/day — with the previous per-attempt puts (~2 per failed
 * login, 1 per failed register), ~500 unauthenticated requests exhausted
 * EVERY online write (registration, profile sync, boards, token rotation)
 * until the next UTC midnight. Memory counters also increment
 * synchronously, so a parallel burst can no longer race a read-then-bump
 * window (the KV version let 40/40 parallel guesses through a limit of
 * 10). Trade-off: counters are per-isolate — they reset if the isolate is
 * evicted — instead of globally shared; thresholds, windows and every
 * response code are unchanged. Knobs (env): RL_LOGIN_USER, RL_LOGIN_IP,
 * RL_REG_IP, RL_WINDOW_S — failures per window.
 */
const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : d;
};
const clientIp = (req) =>
  String(req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local');

const l1 = new Map();

/** Drop expired windows once the map grows past 1 000 entries. */
function gcL1(now) {
  if (l1.size > 1000) for (const [k, v] of l1) if (v.exp <= now) l1.delete(k);
}

/** Fixed-window read: { n, exp }, or zeros when absent/expired. */
function memRead(key) {
  const now = Date.now();
  const e = l1.get(key);
  return e && e.exp > now ? { n: e.n, exp: e.exp } : { n: 0, exp: 0 };
}

/** Count one attempt synchronously (no race window). Returns the new count. */
function memBump(key, windowS) {
  const now = Date.now();
  let e = l1.get(key);
  if (!e || e.exp <= now) {
    e = { n: 0, exp: now + windowS * 1000 };
    l1.set(key, e);
  }
  e.n++;
  gcL1(now);
  return e.n;
}

/** A successful login clears both subjects — a recovered user is never locked out. */
function memClear(key) {
  l1.delete(key);
}

/** Count-and-check window for the authenticated write routes (profile/submit). */
function l1Hit(key, limit, windowS) {
  const now = Date.now();
  let e = l1.get(key);
  if (!e || e.exp <= now) {
    e = { n: 0, exp: now + windowS * 1000 };
    l1.set(key, e);
  }
  e.n++;
  gcL1(now);
  return e.n > limit;
}

// Same rules the client enforces — never trust the client alone.
const BANNED = [
  'nigg','chink','gook','kike','spic','coon','tranny','faggot','fag','retard','fuck','fuk','shit','sh1t',
  'cunt','twat','bitch','whore','slut','bastard','dick','cock','penis','vagina','pussy','anal','anus','ass',
  'sex','porn','milf','dildo','cum','jizz','rape','pedo','incest','nazi','hitler','kkk','kys','admin',
  'moderator','official','picksaw','piksaw','system',
  // ── Persian (Farsi) swears written in Latin letters — the usual way to
  // slip past an English-only filter (koskesh, kooni, kir…). normalize()
  // flattens spaces/dashes/leet ("k0s_k3sh" → koskesh), so the bare roots
  // cover their whole families: kos → koskesh/koskhol/kosnane…, kir →
  // kiri/kiram/kirito…, koon → kooni/koongshad…, kun → kuni/kunde…,
  // jend → jende/jendeh/maderjende…, khar → kallekhar/khaharkhar….
  // Bare "sag" (dog) is deliberately NOT listed — it would block real names
  // (Saghar/Sagar); the strong dog-insults are listed in full instead.
  'kos', 'kus', 'kir', 'keer', 'koon', 'kun', 'goh', 'dool', 'jend', 'gendu',
  'jakesh', 'lashi', 'lashy', 'laashi', 'harze', 'hariz',
  'eozi', 'oosi', 'oozi', 'ouzi', 'avazi',
  'dyoos', 'dioos', 'dayoos',
  'gayid', 'gayeed', 'gaeed', 'boghol', 'bughol',
  'khaye', 'chaghal', 'chaghil', 'chaaghil', 'chaqal', 'jaghool',
  'madersag', 'madarsag', 'padarsag', 'pedarsag', 'sagzade',
  'binamoose', 'benamoose', 'binamoos',
  'kesafat', 'ashghal', 'esghal', 'koft',
  'ahmag', 'oskol', 'ooskol', 'oolagh', 'olagh',
  'martike', 'mardike', 'zanike', 'zaniike',
  'patiyareh', 'patyareh', 'cholagh', 'aghabmunde', 'lanat', 'gooz', 'guuz', 'khar',
];
function normalize(s) {
  return String(s).toLowerCase()
    .replace(/0/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's').replace(/7/g, 't').replace(/8/g, 'b').replace(/9/g, 'g')
    .replace(/[^a-z]/g, '');
}

function badName(name) {
  if (!name || name.length < 3 || name.length > 14) return 'name_bad';
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) return 'name_charset';
  const flat = normalize(name);
  for (const b of BANNED) if (flat.includes(normalize(b))) return 'name_banned';
  return null;
}

const MODES = ['battle', 'race', 'rush', 'word', 'halls', 'outlands'];
const boardKey = (m) => `board:${MODES.includes(m) ? m : 'battle'}`;
const userKey = (u) => `user:${u.toLowerCase()}`;

/* --------------------------------------------------------------- routes */

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (!env.BOARD) return json({ ok: false, error: 'kv_not_bound' }, 500);

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      /* ---------------------------------------------------- GET /board */
      if (req.method === 'GET') {
        const mode = url.searchParams.get('mode') || 'battle';
        const raw = (await env.BOARD.get(boardKey(mode))) || '[]';
        return new Response(raw, { headers: { ...CORS, 'Content-Type': 'application/json' } });
      }

      if (req.method !== 'POST') return json({ ok: false, error: 'bad_method' }, 405);

      // request-size guard: the largest legit body (a full profile push) is
      // ~30 KB — anything near 64 KB is junk, and JSON.parse of megabytes
      // would burn the Free plan's 10 ms CPU budget.
      const clen = Number(req.headers.get('content-length') || 0);
      const text = await req.text();
      if (clen > 65_536 || text.length > 65_536) return json({ ok: false, error: 'too_big' }, 413);
      let body = {};
      try {
        body = JSON.parse(text);
      } catch {
        body = {};
      }

      /* ------------------------------------------------ POST /register */
      if (path === '/register') {
        const user = String(body.user || '').trim();
        const pass = String(body.pass || '').slice(0, 128);
        const nameErr = badName(user);
        if (nameErr) return json({ ok: false, error: nameErr });
        if (pass.length < 4) return json({ ok: false, error: 'pw_short' });

        // brute-force / KV-quota guard: every well-formed attempt counts —
        // in memory, so failed/squatting attempts cost ZERO KV writes
        const windowS = num(env.RL_WINDOW_S, 600);
        const ip = clientIp(req);
        const ipKey = `rl:ri:${ip}`;
        if (memRead(ipKey).n >= num(env.RL_REG_IP, 30)) return json({ ok: false, error: 'rate_limited' }, 429);
        memBump(ipKey, windowS); // counted once, before the outcome is known

        const existing = await env.BOARD.get(userKey(user));
        if (existing) return json({ ok: false, error: 'name_taken' });

        const { salt, hash } = await newPassHash(pass, env);
        const token = randHex(20);
        const acc = {
          display: user, salt, hash, token, created: Date.now(),
          battle: 0, race: 0, rush: 0, wave: 0, sector: 0, broken: 0,
          // Halls of Bosses + Outlands personal bests (score-based modes —
          // no blade/sector slots; the shared board row keeps the blade)
          halls: 0, outlands: 0,
          bladeBattle: '', bladeRace: '', bladeRush: '',
          // full player progress lives here so it follows the account
          profile: null,
        };
        await env.BOARD.put(userKey(user), JSON.stringify(acc));
        return json({ ok: true, user, token, profile: null });
      }

      /* --------------------------------------------------- POST /login */
      if (path === '/login') {
        const user = String(body.user || '').trim();
        const pass = String(body.pass || '').slice(0, 128);
        const windowS = num(env.RL_WINDOW_S, 600);
        const ip = clientIp(req);
        const uKey = `rl:lu:${user.toLowerCase()}`;
        const iKey = `rl:li:${ip}`;
        const limU = num(env.RL_LOGIN_USER, 15);
        const limI = num(env.RL_LOGIN_IP, 30);
        // blocked subjects never reach the password check (and a correct
        // password does not bypass an active lockout)
        if (memRead(uKey).n >= limU || memRead(iKey).n >= limI) {
          return json({ ok: false, error: 'rate_limited' }, 429);
        }
        // count THIS attempt up-front, synchronously — before any await:
        // parallel bursts each get counted exactly once (the old KV
        // read-then-bump raced: 40/40 guesses passed a limit of 10) and
        // the attempt costs zero KV writes
        const uN = memBump(uKey, windowS);
        const iN = memBump(iKey, windowS);
        const limited = uN >= limU || iN >= limI;

        const raw = await env.BOARD.get(userKey(user));
        if (!raw) {
          return json({ ok: false, error: limited ? 'rate_limited' : 'no_user' }, limited ? 429 : 200);
        }
        const acc = JSON.parse(raw);
        const v = await verifyPass(acc, pass);
        if (!v.ok) {
          return json({ ok: false, error: limited ? 'rate_limited' : 'bad_pw' }, limited ? 429 : 200);
        }
        // success: clear this subject's failure counters so a legitimate
        // player is never locked out after finally typing it right
        memClear(uKey);
        memClear(iKey);
        // legacy SHA-256 account → transparently upgrade to PBKDF2
        let writeAcc = false;
        if (v.upgrade) {
          const rec = await newPassHash(pass, env);
          acc.salt = rec.salt;
          acc.hash = rec.hash;
          writeAcc = true;
        }
        // rotate a fresh token on each login
        acc.token = randHex(20);
        writeAcc = true;
        if (writeAcc) await env.BOARD.put(userKey(user), JSON.stringify(acc));
        return json({
          ok: true, user: acc.display, token: acc.token,
          best: {
            battle: acc.battle, race: acc.race, rush: acc.rush,
            halls: acc.halls || 0, outlands: acc.outlands || 0,
            wave: acc.wave, sector: acc.sector, broken: acc.broken,
            bladeBattle: acc.bladeBattle, bladeRace: acc.bladeRace, bladeRush: acc.bladeRush,
          },
          // coins, owned swords/heroes/maps, equipped gear, language
          profile: acc.profile || null,
        });
      }

      /* ------------------------------------------------- POST /profile */
      if (path === '/profile') {
        const user = String(body.user || '').trim();
        const token = String(body.token || '');
        const raw = await env.BOARD.get(userKey(user));
        if (!raw) return json({ ok: false, error: 'no_user' });
        const acc = JSON.parse(raw);
        if (!token || !ctEq(token, acc.token)) return json({ ok: false, error: 'bad_token' });
        // per-isolate write guard — protects the KV write quota from an
        // authenticated spammer without ever blocking normal play
        if (l1Hit(`pf:${userKey(user)}`, num(env.RL_PROFILE, 60), num(env.RL_WINDOW_S, 600))) {
          return json({ ok: false, error: 'rate_limited' }, 429);
        }

        const p = body.profile && typeof body.profile === 'object' ? body.profile : {};
        const clampN = (v) => Math.max(0, Math.min(99_999_999, Math.floor(Number(v) || 0)));
        const arr = (v) =>
          Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 40).slice(0, 200) : [];
        const equip = (v, d) => String(v || d).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || d;
        const incoming = {
          coins: clampN(p.coins),
          gems: clampN(p.gems),
          hero: equip(p.hero, 'storm'),
          sword: equip(p.sword, 'storm-blade'),
          map: equip(p.map, 'storm'),
          ownedHeroes: arr(p.ownedHeroes),
          ownedSwords: arr(p.ownedSwords),
          ownedMaps: arr(p.ownedMaps),
          lang: p.lang === 'fa' ? 'fa' : 'en',
        };
        const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...b])];

        // Merge. The client attaches `ts` (wall-clock of the push): with a
        // valid timestamp on both sides the newest state wins the scalars
        // (coins/gems/equipment/lang) — so spending syncs DOWN instead of
        // the old max() resurrecting currency on a fresh device (PHASE4
        // Bug 2). Owned lists ALWAYS union: purchases are never lost.
        // No ts (cached older client, or legacy record) → the historical
        // max-merge, byte-for-byte compatible with the previous behaviour.
        const ts = Number(body.ts);
        const tsOk = Number.isFinite(ts) && ts > 0 && ts <= Date.now() + 300_000;
        const old = acc.profile;
        if (old && tsOk) {
          const oldTs = Number(old.ts) || 0;
          const take = ts >= oldTs;
          acc.profile = {
            coins: take ? incoming.coins : clampN(old.coins),
            gems: take ? incoming.gems : clampN(old.gems),
            hero: take ? incoming.hero : equip(old.hero, 'storm'),
            sword: take ? incoming.sword : equip(old.sword, 'storm-blade'),
            map: take ? incoming.map : equip(old.map, 'storm'),
            lang: take ? incoming.lang : old.lang === 'fa' ? 'fa' : 'en',
            ownedHeroes: union(old.ownedHeroes, incoming.ownedHeroes),
            ownedSwords: union(old.ownedSwords, incoming.ownedSwords),
            ownedMaps: union(old.ownedMaps, incoming.ownedMaps),
            ts: Math.max(oldTs, ts),
          };
        } else if (old) {
          acc.profile = {
            ...incoming,
            coins: Math.max(clampN(old.coins), incoming.coins),
            gems: Math.max(clampN(old.gems), incoming.gems),
            ownedHeroes: union(old.ownedHeroes, incoming.ownedHeroes),
            ownedSwords: union(old.ownedSwords, incoming.ownedSwords),
            ownedMaps: union(old.ownedMaps, incoming.ownedMaps),
            ...(Number(old.ts) > 0 ? { ts: Number(old.ts) } : {}),
          };
        } else {
          acc.profile = { ...incoming, ...(tsOk ? { ts } : {}) };
        }

        await env.BOARD.put(userKey(user), JSON.stringify(acc));
        return json({ ok: true, profile: acc.profile });
      }

      /* -------------------------------------------------- POST /submit */
      if (path === '/submit') {
        const user = String(body.user || '').trim();
        const token = String(body.token || '');
        const mode = MODES.includes(body.mode) ? body.mode : 'battle';
        const score = Math.floor(Number(body.score) || 0);
        // display fields are CLAMPED, never rejected: garbage must not be
        // able to poison a board row, and a false rejection would drop a
        // legitimate run from the client's queue forever.
        const wave = Math.min(50_000, Math.max(0, Math.floor(Number(body.wave) || 0)));
        const kills = Math.min(1_000_000, Math.max(0, Math.floor(Number(body.kills) || 0)));
        // blade is rendered on the shared board — charset whitelist so it
        // can never carry text the name filter would have blocked
        const blade = String(body.blade || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
        // NOTE: must match the client exactly, otherwise everything silently
        // falls back to 'pc' — which is what broke Android detection before.
        const okPlat = ['pc', 'android'];
        const platform = okPlat.includes(body.platform) ? body.platform : 'pc';
        const runId = String(body.runId || '');
        const rid = /^[A-Za-z0-9-]{8,64}$/.test(runId) ? runId : '';
        // race sector is EXACTLY derivable from score (sector =
        // floor(score/3000)+1, engine.ts) — the server recomputes it and
        // never trusts the client's copy
        const progress = mode === 'race' ? Math.min(50_000, Math.floor(score / 3000) + 1) : wave;

        const raw = await env.BOARD.get(userKey(user));
        if (!raw) return json({ ok: false, error: 'no_user' });
        const acc = JSON.parse(raw);
        if (!token || !ctEq(token, acc.token)) return json({ ok: false, error: 'bad_token' });
        if (score <= 0 || score > 50_000_000) return json({ ok: false, error: 'bad_score' });
        // authenticated write guard. Generous on purpose: the offline queue
        // flushes up to 50 runs back-to-back, and a limit hit here returns
        // error:"server" (transient) so the client RE-QUEUES instead of
        // dropping the run.
        if (l1Hit(`sub:${userKey(user)}`, num(env.RL_SUBMIT, 120), num(env.RL_WINDOW_S, 600))) {
          return json({ ok: false, error: 'server' }, 429);
        }
        // duplicate run (queue replay after a lost response / retried
        // flush): acknowledge without reprocessing — same runId never
        // counts twice
        if (rid && Array.isArray(acc.recentRuns) && acc.recentRuns.includes(rid)) {
          return json({ ok: true, dup: true });
        }

        // only keep personal bests
        if (score > (acc[mode] || 0)) {
          acc[mode] = score;
          if (mode === 'battle') { acc.wave = Math.max(acc.wave || 0, progress); acc.bladeBattle = blade; }
          if (mode === 'race') { acc.sector = Math.max(acc.sector || 0, progress); acc.bladeRace = blade; }
          if (mode === 'rush') { acc.broken = Math.max(acc.broken || 0, progress); acc.bladeRush = blade; }
          // dedupe ring rides the write that was happening anyway (0 extra KV)
          if (rid) acc.recentRuns = [...(Array.isArray(acc.recentRuns) ? acc.recentRuns : []), rid].slice(-30);
          await env.BOARD.put(userKey(user), JSON.stringify(acc));

          // update the shared board for this mode
          const bKey = boardKey(mode);
          const board = JSON.parse((await env.BOARD.get(bKey)) || '[]');
          const key = acc.display.toLowerCase();
          const row = board.find((r) => String(r.name).toLowerCase() === key);
          if (row) {
            row.score = score;
            row.wave = progress;
            row.kills = kills;
            row.blade = blade;
            row.platform = platform;
            row.ts = Date.now();
          } else {
            board.push({ name: acc.display, score, wave: progress, kills, blade, platform, ts: Date.now() });
          }
          board.sort((a, b) => b.score - a.score);
          await env.BOARD.put(bKey, JSON.stringify(board.slice(0, 50)));
        }
        return json({ ok: true });
      }

      /* --------------------------------------------------- POST /reset
       * Admin wipe. Clears leaderboards so you can start a fresh season
       * after an update. Accounts (and their coins/skins) are preserved
       * unless you pass  wipeAccounts: true.
       *
       * Set ADMIN_KEY in  Worker → Settings → Variables and Secrets.
       * Body: { key: "<ADMIN_KEY>", mode?: "battle|race|rush|word|all",
       *         wipeAccounts?: false }
       */
      if (path === '/reset') {
        const key = String(body.key || '');
        if (!env.ADMIN_KEY || !ctEq(key, String(env.ADMIN_KEY))) return json({ ok: false, error: 'bad_key' }, 403);

        const mode = String(body.mode || 'all');
        const targets = mode === 'all' ? MODES : MODES.includes(mode) ? [mode] : [];
        for (const m of targets) await env.BOARD.put(boardKey(m), '[]');

        // also clear the personal bests stored on each account
        let cleared = 0;
        let cursor;
        do {
          const page = await env.BOARD.list({ prefix: 'user:', cursor });
          for (const k of page.keys) {
            if (body.wipeAccounts === true) {
              await env.BOARD.delete(k.name);
              cleared++;
              continue;
            }
            const raw = await env.BOARD.get(k.name);
            if (!raw) continue;
            const acc = JSON.parse(raw);
            for (const m of targets) acc[m] = 0;
            if (targets.includes('battle')) { acc.wave = 0; acc.bladeBattle = ''; }
            if (targets.includes('race')) { acc.sector = 0; acc.bladeRace = ''; }
            if (targets.includes('rush')) { acc.broken = 0; acc.bladeRush = ''; }
            await env.BOARD.put(k.name, JSON.stringify(acc));
            cleared++;
          }
          cursor = page.list_complete ? null : page.cursor;
        } while (cursor);

        return json({ ok: true, modes: targets, accountsTouched: cleared, wiped: body.wipeAccounts === true });
      }

      return json({ ok: false, error: 'not_found' }, 404);
    } catch (e) {
      return json({ ok: false, error: 'server' }, 500);
    }
  },
};
