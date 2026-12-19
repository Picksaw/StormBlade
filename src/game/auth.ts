/**
 * Local account system for the STORMBLADE leaderboard.
 * No email, no third party — just a username + password stored on-device
 * (and mirrored to Telegram CloudStorage when available).
 *
 * Passwords are salted + hashed with PBKDF2-SHA256 via WebCrypto (legacy
 * SHA-256 accounts verify and upgrade transparently); the plaintext is
 * never stored. The authoritative password check happens on the server
 * (leaderboard-worker.js) — this local copy only backs the offline /
 * local-only account board.
 */

import { LEADERBOARD_API } from './meta';
import { tgCloudGet, tgCloudSet } from './telegram';

export interface Account {
  user: string; // canonical lowercase key
  display: string; // as typed (English chars only)
  hash: string;
  salt: string;
  created: number;
  bestBattle: number;
  bestRace: number;
  bestWave: number;
  bestSector: number;
  bestRush?: number;
  bestBroken?: number;
  /** blade used on each personal-best run (shown on the leaderboard) */
  bladeBattle?: string;
  bladeRace?: string;
  bladeRush?: string;
}

const ACCOUNTS_KEY = 'stormblade.accounts.v1';
const SESSION_KEY = 'stormblade.session.v1';

/* ----------------------------------------------------------- name filter */

/** Blocked substrings — slurs, sexual, scatological, and harassment terms. */
const BANNED = [
  'nigg', 'nigr', 'negro', 'chink', 'gook', 'kike', 'spic', 'wetback', 'coon', 'raghead',
  'tranny', 'faggot', 'fagot', 'fag', 'dyke', 'homo', 'queer',
  'retard', 'tard', 'spastic', 'cripple',
  'fuck', 'fuk', 'fvck', 'phuck', 'shit', 'sh1t', 'bullshit', 'crap',
  'cunt', 'kunt', 'twat', 'bitch', 'b1tch', 'biatch', 'whore', 'hoe', 'slut', 'skank',
  'bastard', 'wanker', 'prick', 'dick', 'd1ck', 'cock', 'cok', 'knob', 'penis', 'peni5',
  'vagina', 'pussy', 'pussi', 'puss1', 'clit', 'boob', 'tits', 'titty', 'nipple',
  'anal', 'anus', 'arse', 'ass', 'asshole', 'butthole', 'rectum', 'poop', 'turd', 'piss',
  'sex', 'sexo', 'porn', 'pron', 'porno', 'hentai', 'milf', 'dildo', 'orgasm', 'cum', 'jizz',
  'semen', 'sperm', 'masturb', 'fap', 'blowjob', 'handjob', 'rimjob', 'bdsm', 'fetish',
  'rape', 'rapist', 'molest', 'pedo', 'paedo', 'incest', 'bestial',
  'nazi', 'hitler', 'kkk', 'isis', 'jihad', 'terrorist', 'genocide',
  'kill yourself', 'kys', 'suicide',
  'damn', 'goddamn', 'bloody hell',
  'admin', 'moderator', 'official', 'piksaw', 'picksaw', 'system',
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
/** Leet-speak normalisation so "sh1t" / "a$$" / "fuk" are still caught. */
function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[8]/g, 'b')
    .replace(/[9]/g, 'g')
    .replace(/[^a-z]/g, '');
}

export type NameError = 'empty' | 'short' | 'long' | 'charset' | 'start' | 'banned' | 'taken' | null;

/** Validate a username: English letters/digits/_/- only, 3–14 chars, clean. */
export function validateName(raw: string): NameError {
  const name = raw.trim();
  if (!name) return 'empty';
  if (name.length < 3) return 'short';
  if (name.length > 14) return 'long';
  // English alphabet, digits, underscore and hyphen only
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return 'charset';
  if (!/^[A-Za-z]/.test(name)) return 'start';
  const flat = normalize(name);
  for (const bad of BANNED) {
    const b = normalize(bad);
    if (b && flat.includes(b)) return 'banned';
  }
  return null;
}

export function validatePassword(pw: string): 'empty' | 'short' | 'long' | null {
  if (!pw) return 'empty';
  if (pw.length < 4) return 'short';
  if (pw.length > 32) return 'long';
  return null;
}

/* -------------------------------------------------------------- storage */

export function loadAccounts(): Record<string, Account> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAccounts(map: Record<string, Account>) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
  tgCloudSet(ACCOUNTS_KEY, JSON.stringify(map));
}

export function pullCloudAccounts(): Promise<string | null> {
  return tgCloudGet(ACCOUNTS_KEY);
}

export function loadSession(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveSession(user: string | null) {
  try {
    if (user) localStorage.setItem(SESSION_KEY, user);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/* --------------------------------------------------------------- crypto */

const randSalt = () => {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Local (on-device) password hashing.
 *
 * Stored hashes use PBKDF2-SHA256 — browsers have no Workers-style
 * iteration cap, so the local copy gets a real work factor (a plain
 * SHA-256 in localStorage would fall instantly to an offline cracker if
 * the device were ever inspected). Format: `pbkdf2$<iter>$<hex>`.
 * Legacy accounts hold a single-round SHA-256 hex (or the `fb…` weak
 * fallback from browsers without WebCrypto); both verify unchanged and
 * are upgraded to PBKDF2 on the next successful login.
 */
const LOCAL_PW_ITERS = 100_000;

const hexOf = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, '0')).join('');

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const a = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < a.length; i++) a[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return a;
}

async function pbkdf2Hex(pw: string, saltHex: string, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex), iterations: iter },
    key,
    256,
  );
  return hexOf(bits);
}

/** The pre-PBKDF2 hash (single-round SHA-256; `fb…` = no-WebCrypto browser). */
async function legacyHash(pw: string, salt: string): Promise<string> {
  try {
    const data = new TextEncoder().encode(`stormblade::${salt}::${pw}`);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return hexOf(buf);
  } catch {
    let h = 0;
    const s = `${salt}:${pw}`;
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return `fb${(h >>> 0).toString(16)}`;
  }
}

/** Constant-time compare — no match-position timing leak. */
function ctEq(a: string, b: string): boolean {
  let d = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

async function hashPw(pw: string, salt: string): Promise<string> {
  try {
    return `pbkdf2$${LOCAL_PW_ITERS}$${await pbkdf2Hex(pw, salt, LOCAL_PW_ITERS)}`;
  } catch {
    return legacyHash(pw, salt); // no WebCrypto (insecure context) — historical behaviour
  }
}

async function legacyVerify(pw: string, salt: string, stored: string): Promise<boolean> {
  // weak fallback format: `fb` + ≤8 hex chars (uint32) — length disambiguates
  // it from a real SHA-256 hex that happens to start with "fb"
  if (stored.startsWith('fb') && stored.length <= 10) {
    let h = 0;
    const s = `${salt}:${pw}`;
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return ctEq(`fb${(h >>> 0).toString(16)}`, stored);
  }
  return ctEq(await legacyHash(pw, salt), stored);
}

/**
 * Verify a stored on-device hash (current `pbkdf2$…` or any legacy
 * format). A successful LEGACY verification returns `upgrade` — the new
 * PBKDF2 hash the caller should persist, so old accounts strengthen
 * transparently on first login.
 */
export async function verifyLocalPw(
  pw: string,
  salt: string,
  stored: string,
): Promise<{ ok: boolean; upgrade?: string }> {
  try {
    if (stored.startsWith('pbkdf2$')) {
      const [, iterS, hex] = stored.split('$');
      const iter = Number(iterS) || LOCAL_PW_ITERS;
      return { ok: ctEq(await pbkdf2Hex(pw, salt, iter), hex || '') };
    }
    const ok = await legacyVerify(pw, salt, stored);
    if (!ok) return { ok: false };
    try {
      return { ok: true, upgrade: `pbkdf2$${LOCAL_PW_ITERS}$${await pbkdf2Hex(pw, salt, LOCAL_PW_ITERS)}` };
    } catch {
      return { ok: true }; // no WebCrypto — keep the legacy hash as-is
    }
  } catch {
    return { ok: false };
  }
}

/* ---------------------------------------------------------------- API */

export type AuthResult =
  | { ok: true; account: Account; profile?: Record<string, unknown> | null }
  | { ok: false; error: string };

/* ------------------------------------------------------- online sync */
/**
 * When LEADERBOARD_API is configured the account lives on the server, so
 * every player sees the same board. Without it we fall back to local-only.
 */
const TOKEN_KEY = 'stormblade.token.v1';

export const isOnline = () => !!LEADERBOARD_API;

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

const setToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
};

async function api(path: string, body: unknown): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  const r = await fetch(`${LEADERBOARD_API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { ok: boolean; error?: string };
}

export type RunMode = 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands';
export type Platform = 'pc' | 'android';

/** Where this run is being played — PC or Android, shown on the leaderboard. */
export function detectPlatform(): Platform {
  try {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    // any touch-first device (incl. Telegram on a phone) counts as Android
    if (window.matchMedia('(pointer: coarse)').matches && !/Windows|Macintosh|Linux x86/i.test(ua)) {
      return 'android';
    }
    return 'pc';
  } catch {
    return 'pc';
  }
}

/* ------------------------------------------------------- offline queue */
/**
 * Runs that could not reach the server (offline, dropped connection, or a
 * transient server error) are queued here with a unique run ID and replayed
 * when connectivity returns. The queue is per-device, bounded, and an entry
 * only leaves it once the server acknowledged the run — or permanently
 * rejected it — so nothing is submitted twice and nothing is lost.
 */
const PENDING_KEY = 'stormblade.pending.v1';
const PENDING_CAP = 50;

export interface PendingRun {
  /** unique id for this finished run — prevents duplicate submissions */
  id: string;
  at: number;
  user: string;
  token: string;
  mode: RunMode;
  score: number;
  wave: number;
  blade?: string;
  kills?: number;
  platform: Platform;
}

function readPending(): PendingRun[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list)
      ? (list as PendingRun[]).filter((r) => r && typeof r.id === 'string' && typeof r.score === 'number')
      : [];
  } catch {
    return [];
  }
}

function writePending(list: PendingRun[]) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-PENDING_CAP)));
  } catch {
    /* ignore */
  }
}

/** Unique id for one finished run (client-side dedupe key). */
export function newRunId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function enqueuePending(run: PendingRun) {
  const list = readPending().filter((r) => r.id !== run.id);
  list.push(run);
  writePending(list);
}

/** A (re)login rotates the server token — refresh it on queued runs so they can still land. */
function refreshPendingTokens(user: string, token: string) {
  if (!token) return;
  const list = readPending();
  let changed = false;
  for (const r of list) {
    if (r.user === user && r.token !== token) {
      r.token = token;
      changed = true;
    }
  }
  if (changed) writePending(list);
}

let flushing = false;
/**
 * Replay queued runs. Safe to call any time (boot, reconnect, after a
 * successful submit) — concurrent calls are coalesced.
 */
export async function flushPendingSubmissions(): Promise<void> {
  if (flushing || !LEADERBOARD_API) return;
  flushing = true;
  try {
    const list = readPending();
    if (!list.length) return;
    const settled = new Set<string>(); // acknowledged or permanently rejected
    for (const run of list) {
      try {
        const res = await api('/submit', {
          user: run.user,
          token: run.token,
          mode: run.mode,
          score: run.score,
          wave: run.wave,
          blade: run.blade,
          kills: run.kills,
          platform: run.platform,
          runId: run.id,
        });
        if (res.ok) settled.add(run.id);
        else if (res.error !== 'server') settled.add(run.id); // permanent rejection (bad_token / no_user / bad_score) — drop so it cannot loop forever
        // error === 'server' → transient, retry on the next flush
      } catch {
        /* still offline — keep the entry */
      }
    }
    if (settled.size) {
      // re-read: entries may have been queued while we were flushing
      writePending(readPending().filter((r) => !settled.has(r.id)));
    }
  } finally {
    flushing = false;
  }
}

/** Push a finished run to the shared server board (queued for replay if offline). */
export async function submitOnlineScore(
  mode: RunMode,
  score: number,
  wave: number,
  blade?: string,
  kills?: number,
  runId?: string,
) {
  if (!LEADERBOARD_API) return;
  const user = loadSession();
  const token = getToken();
  if (!user || !token) return; // guest runs live on the local board only
  const id = runId || newRunId();
  const payload = { user, token, mode, score, wave, blade, kills, platform: detectPlatform() };
  try {
    const res = await api('/submit', { ...payload, runId: id });
    if (res.ok) {
      // this run landed — clear it if it was queued earlier, then try any
      // older runs still waiting so the board catches up on reconnect
      const pending = readPending();
      if (pending.some((r) => r.id === id)) {
        writePending(pending.filter((r) => r.id !== id));
      }
      void flushPendingSubmissions();
      return;
    }
    // The server answered: 'server' errors are transient (queue + retry),
    // anything else (bad_token / no_user / bad_score) would never succeed.
    if (res.error === 'server') enqueuePending({ id, at: Date.now(), ...payload });
  } catch {
    // offline / network failure — queue the run; flushed on reconnect
    enqueuePending({ id, at: Date.now(), ...payload });
  }
}

/** Upload coins / owned skins / equipped gear so they follow the account. */
export async function syncProfileUp(profile: unknown) {
  if (!LEADERBOARD_API) return null;
  const user = loadSession();
  const token = getToken();
  if (!user || !token) return null;
  try {
    // `ts` lets the server pick the newest state (last-write-wins) instead
    // of the old max() merge that resurrected spent currency — see
    // SECURITY-AUDIT.md V3. Older cached clients simply omit it.
    const res = await api('/profile', { user, token, profile, ts: Date.now() });
    return res.ok ? (res.profile as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Fetch the shared board for a mode. */
export async function fetchOnlineBoard(mode: RunMode) {
  if (!LEADERBOARD_API) return null;
  try {
    // no-store: the API sends no Cache-Control, so Chromium would apply
    // heuristic freshness and could hand back a stale board — one more
    // source of "inconsistent results" between platforms. (No client-side
    // timeout here on purpose: a timeout that fires while a slow response
    // body is still arriving discards good data, skips the cache write and
    // makes the next auth/startup refresh issue a duplicate request. A
    // truly dead connection is rejected by the browser's own network
    // timeout, which still clears the in-flight flag via .finally().)
    const r = await fetch(`${LEADERBOARD_API}/board?mode=${mode}`, {
      cache: 'no-store',
    });
    const w = window as unknown as { __sbBoardHttpStatus?: number };
    w.__sbBoardHttpStatus = r.status;
    if (!r.ok) return null;
    const d = await r.json();
    return Array.isArray(d) ? (d as { name: string; score: number; wave: number; blade?: string }[]) : null;
  } catch (e) {
    const w = window as unknown as { __sbBoardErr?: string };
    w.__sbBoardErr = String(e);
    return null;
  }
}

export async function registerAccount(rawName: string, pw: string): Promise<AuthResult> {
  const nameErr = validateName(rawName);
  if (nameErr) return { ok: false, error: `name_${nameErr}` };
  const pwErr = validatePassword(pw);
  if (pwErr) return { ok: false, error: `pw_${pwErr}` };

  const accounts = loadAccounts();
  const key = rawName.trim().toLowerCase();

  // ── online: the server owns the namespace so names are unique worldwide
  if (LEADERBOARD_API) {
    try {
      const res = await api('/register', { user: rawName.trim(), pass: pw });
      if (!res.ok) return { ok: false, error: res.error || 'server' };
      setToken(String(res.token || ''));
      refreshPendingTokens(key, String(res.token || ''));
    } catch {
      return { ok: false, error: 'offline' };
    }
  } else if (accounts[key]) {
    return { ok: false, error: 'name_taken' };
  }

  const salt = randSalt();
  const hash = await hashPw(pw, salt);
  const account: Account = {
    user: key,
    display: rawName.trim(),
    hash,
    salt,
    created: Date.now(),
    bestBattle: 0,
    bestRace: 0,
    bestWave: 0,
    bestSector: 0,
  };
  accounts[key] = account;
  saveAccounts(accounts);
  saveSession(key);
  return { ok: true, account };
}

export async function loginAccount(rawName: string, pw: string): Promise<AuthResult> {
  const key = rawName.trim().toLowerCase();
  if (!key) return { ok: false, error: 'name_empty' };
  const accounts = loadAccounts();

  // ── online: authenticate against the shared server
  if (LEADERBOARD_API) {
    try {
      const res = await api('/login', { user: rawName.trim(), pass: pw });
      if (!res.ok) return { ok: false, error: res.error || 'server' };
      setToken(String(res.token || ''));
      refreshPendingTokens(key, String(res.token || ''));
      const best = (res.best || {}) as { battle?: number; race?: number; rush?: number };
      const acc: Account = accounts[key] ?? {
        user: key,
        display: String(res.user || rawName.trim()),
        hash: '',
        salt: '',
        created: Date.now(),
        bestBattle: 0,
        bestRace: 0,
        bestWave: 0,
        bestSector: 0,
      };
      const b = res.best as Record<string, unknown> | undefined;
      acc.bestBattle = Math.max(acc.bestBattle || 0, best.battle || 0);
      acc.bestRace = Math.max(acc.bestRace || 0, best.race || 0);
      acc.bestRush = Math.max(acc.bestRush || 0, best.rush || 0);
      acc.bestWave = Math.max(acc.bestWave || 0, Number(b?.wave) || 0);
      acc.bestSector = Math.max(acc.bestSector || 0, Number(b?.sector) || 0);
      acc.bestBroken = Math.max(acc.bestBroken || 0, Number(b?.broken) || 0);
      acc.bladeBattle = (b?.bladeBattle as string) || acc.bladeBattle;
      acc.bladeRace = (b?.bladeRace as string) || acc.bladeRace;
      acc.bladeRush = (b?.bladeRush as string) || acc.bladeRush;
      accounts[key] = acc;
      saveAccounts(accounts);
      saveSession(key);
      return { ok: true, account: acc, profile: (res.profile as Record<string, unknown>) ?? null };
    } catch {
      return { ok: false, error: 'offline' };
    }
  }

  const acc = accounts[key];
  if (!acc) return { ok: false, error: 'no_user' };
  const v = await verifyLocalPw(pw, acc.salt, acc.hash);
  if (!v.ok) return { ok: false, error: 'bad_pw' };
  if (v.upgrade) {
    // legacy hash → transparently strengthen to PBKDF2 on first login
    acc.hash = v.upgrade;
    accounts[key] = acc;
    saveAccounts(accounts);
  }
  saveSession(key);
  return { ok: true, account: acc };
}

export function currentAccount(): Account | null {
  const key = loadSession();
  if (!key) return null;
  const accounts = loadAccounts();
  return accounts[key] ?? null;
}

export function logout() {
  saveSession(null);
  setToken(null);
}

/** Record a finished run onto the signed-in account. */
export function recordRun(
  user: string,
  mode: RunMode,
  score: number,
  wave: number,
  sector: number,
  blade?: string,
) {
  const accounts = loadAccounts();
  const acc = accounts[user];
  if (!acc) return null;
  if (mode === 'rush') {
    if (score > (acc.bestRush || 0)) acc.bladeRush = blade;
    acc.bestRush = Math.max(acc.bestRush || 0, score);
    acc.bestBroken = Math.max(acc.bestBroken || 0, sector);
  } else if (mode === 'race') {
    if (score > (acc.bestRace || 0)) acc.bladeRace = blade;
    acc.bestRace = Math.max(acc.bestRace || 0, score);
    acc.bestSector = Math.max(acc.bestSector || 0, sector);
  } else {
    if (score > (acc.bestBattle || 0)) acc.bladeBattle = blade;
    acc.bestBattle = Math.max(acc.bestBattle || 0, score);
    acc.bestWave = Math.max(acc.bestWave || 0, wave);
  }
  accounts[user] = acc;
  saveAccounts(accounts);
  return acc;
}

/** Build the leaderboard from every registered account for a given mode. */
export function accountBoard(mode: RunMode) {
  // Halls of Bosses + Outlands never track client-account PBs (recordRun
  // skips them) — returning the battle fallback would leak battle scores
  // onto those halls' boards.
  if (mode === 'halls' || mode === 'outlands') return [];
  const accounts = loadAccounts();
  return Object.values(accounts)
    .map((a) => ({
      name: a.display,
      score: mode === 'rush' ? a.bestRush || 0 : mode === 'race' ? a.bestRace || 0 : a.bestBattle || 0,
      wave: mode === 'rush' ? a.bestBroken || 0 : mode === 'race' ? a.bestSector || 0 : a.bestWave || 0,
      blade: mode === 'rush' ? a.bladeRush : mode === 'race' ? a.bladeRace : a.bladeBattle,
      kills: 0,
      date: a.created,
      mode,
    }))
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);
}

/** Merge a cloud account blob into local storage (keeps the best scores). */
export function mergeAccounts(cloudRaw: string | null) {
  if (!cloudRaw) return;
  try {
    const cloud = JSON.parse(cloudRaw) as Record<string, Account>;
    if (!cloud || typeof cloud !== 'object') return;
    const local = loadAccounts();
    for (const [k, c] of Object.entries(cloud)) {
      const l = local[k];
      if (!l) {
        local[k] = c;
      } else {
        l.bestBattle = Math.max(l.bestBattle || 0, c.bestBattle || 0);
        l.bestRace = Math.max(l.bestRace || 0, c.bestRace || 0);
        l.bestWave = Math.max(l.bestWave || 0, c.bestWave || 0);
        l.bestSector = Math.max(l.bestSector || 0, c.bestSector || 0);
      }
    }
    saveAccounts(local);
  } catch {
    /* ignore */
  }
}
