# STORMBLADE — Final Security Hardening & Offline Preservation Audit

**Date:** 2026-12-17 · **Branch:** `arena/2cf63ae4-stormblade` · **Status:** Phase 1 complete (read-only), Phases 2–5 in progress
**Scope:** production-readiness audit — no gameplay, balance, UI, or offline-architecture changes.

---

## PHASE 1 — Security assessment (read-only reconnaissance)

### 1. Architecture reviewed

| Piece | Location | Notes |
|---|---|---|
| Frontend | `src/` (React 19 + Vite, single-file build `dist/index.html`) | No CDN/font external requests; everything bundled |
| Backend | `leaderboard-worker.js` (Cloudflare Worker, **KV only — no D1 exists** in this project) | Routes: `GET /board`, `POST /register /login /profile /submit /reset` |
| Deploy | `.github/workflows/deploy.yml` (GitHub Pages, `permissions: contents:read`) | Worker deployed manually per `DEPLOY.md` |
| Test backend | `testing/server.mjs` (local mock, HTTPS :8443) | Test-only, mirrors worker routes |
| Offline | `src/sw.js` + `index.html` registration + `localStorage` | Network-first navigations, cache-first shell, API never intercepted |

### 2. API endpoints & authorization (as-is)

| Endpoint | Auth requirement | Verified |
|---|---|---|
| `GET /board?mode=` | none (public read, ≤50 rows) | ✓ intended public |
| `POST /register` | name validation + pass ≥4 — **no rate limit** | gap → V2 |
| `POST /login` | password check, token rotated per login — **no rate limit** | gap → V2 |
| `POST /profile` | `user` + `token` (owner-only, token bound to that account) | ✓ auth correct; merge → V3; size → V4 |
| `POST /submit` | `user` + `token`, score 1..50M, mode/platform whitelist | ✓ auth correct; field bounds → V6/V7 |
| `POST /reset` | `ADMIN_KEY` (403 when unset) | ✓; compare → V5 |
| `POST /` (root) | **no handler → 404 in every worker version ever committed** (initial commit included) | dead client caller `pushGlobalScore` is a harmless no-op — reviewed, kept (no unrelated refactors) |

### 3. Existing protections (verified in code, not assumed)

- **Names:** identical client+worker validation — 3–14 chars, `^[A-Za-z][A-Za-z0-9_-]*$`, ~100-entry ban list with leet/space normalisation (rounds 14–15), Persian-Latin block; clean-name sentinels tested.
- **Passwords:** never stored in plaintext in either store (worker KV: salted SHA-256; device: salted SHA-256) — but KDF work factor is weak → V1.
- **Sessions:** 160-bit random token, **rotated on every login** (old tokens die), required on `/profile` + `/submit`; forged token rejected (`bad_token`) — covered by e2e E25.
- **Scores:** server-side `1..50M` bounds, PB-only writes (a replay of an identical submission is a no-op by construction), mode whitelist, platform whitelist, generic `server` error (no stack leaks), `kv_not_bound` guard before any logic.
- **Inputs:** coins/gems clamped `0..99,999,999`, arrays filtered to strings (≤200) — per-item length missing → covered in V4/V6 fix.
- **Client trust model:** guest wallet fully separate from account (`GUEST_KEY`); per-account + per-server snapshots prevent data loss on sign-out/switch; `mergeAccountState` deliberately prefers the local snapshot (anti-resurrection); empty-server guard keeps local board rows; `accountBoard()` returns `[]` for halls/outlands (no PB leak).
- **Offline queue:** unique `runId`, cap **50**, retry only on transient `server` errors, permanent rejections dropped (no infinite loops), tokens refreshed on re-login, entries removed only after server ack — all covered by existing tests.
- **Service worker:** never intercepts the API, never swaps HTML into API responses, POSTs bypass it entirely; shell cache rotated by content hash.
- **Secrets:** repository scan clean (no API keys/tokens/passwords committed; `LEADERBOARD_API` is a public URL, `ADMIN_KEY` is env-only on Cloudflare).

### 4. Confirmed vulnerabilities (verified)

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| **V1** | High | **Password KDF = single-round salted SHA-256** on the worker — no work factor; a KV exfiltration enables fast offline cracking (min password length is only 4) | `leaderboard-worker.js` `sha256(\`${salt}::${pass}\`)` |
| **V2** | High | **No rate limiting** on `/login` or `/register` — online brute force, plus mass-registration can burn the KV free-tier write quota (1k writes/day) and deny score sync account-wide | worker routes |
| **V3** | Medium | **`/profile` max-merge correction was NEVER deployed.** `git log -S "Math.max(old.coins"` → unchanged since the initial commit; `PHASE4-REPORT.md` §5 Bug 2 explicitly deferred it ("worker must not be modified"). Effect: server keeps the all-time-high coins/gems — **spent currency resurrects on any device without a local snapshot**, and an inflated push (≤99,999,999) persists forever. Inflation requires the owner's own token and never touches score boards (scores are separate fields) | worker `/profile` + PHASE4 report |
| **V4** | Medium | **No request-size guard** — unbounded JSON body → `JSON.parse` CPU (Workers Free = 10 ms CPU/request) | worker `req.json()` |
| **V5** | Low | Non-constant-time comparisons for token / password hash / admin key | `token !== acc.token` etc. |
| **V6** | Medium | `/submit` accepts **unbounded wave/kills** (garbage board rows: `wave: 999999999`) and **free-text `blade`** (displayed on the board → bypasses the name filter for that field) | worker `/submit` |
| **V7** | Low | Client sends `runId` but the **worker ignores it** — no server-side duplicate-run enforcement (identical replays are PB-idempotent today, but there is no explicit dedupe) | worker `/submit` vs `auth.ts` |
| **V8** | Low | Password length capped client-side (32) but **not server-side** | worker `/register`,`/login` |

### 5. Reviewed and NOT vulnerabilities (documented, not chased)

- **Client-authoritative currency** (no server-side economy): purchases happen locally by design; the server can only bound and merge. True inflation-proofing would require a server-side economy = rewriting the account system (explicitly out of scope). Residual risk is **self-cheat only** — currency never feeds leaderboards.
- **CORS `*`:** tokens travel in the body (no ambient credentials); restricting origins would break GitHub Pages, the Telegram webview, and localhost test setups.
- **Score plausibility beyond the 1..50M bound:** no server-side game simulation exists; the only *exactly derivable* cross-field check is race sector (`floor(score/3000)+1`, engine.ts:7951) — implemented. Battle wave = minutes survived (not derivable); inventing tighter limits risks rejecting legitimate runs (queue drops permanent rejections), which the mission forbids.
- **Dead `pushGlobalScore` root POST:** 404 in every worker version (verified against initial commit) — response ignored by client; harmless; kept to avoid unrelated refactors.

### 6. Dependency audit (fresh `npm audit`, vs reported 34 / 3 critical / 18 high)

**Current: 35 vulnerabilities — 4 critical, 17 high, 13 moderate, 1 low.**

- **Fixable with compatible updates (will fix):**
  `@capacitor/android` (critical, GHSA-rvm3-566m-v7fv, fixed ≥7.6.9 in-range) · `@capacitor/cli` (high, via `tar`) · `vite` 7.3.2→**7.3.8** (critical dev-server advisories; patch bump, dev-only) · transitive compatible: `cross-spawn`(crit), `brace-expansion`, `nanoid`, `source-map-js`, `@xmldom/xmldom`, `archiver`, `semver`, `ip-address`, `esbuild`(low)…
- **Will NOT force (documented instead):** `electron` 33→45 and `electron-builder` 25→26 **major** chains (~17 highs/moderates: `node-gyp`, `cacache`, `glob`, `rimraf`, `@electron/*`…). These are **build-time desktop-packaging tooling only** — they do not ship in the web build (`dist/`), the Android APK, or the Worker. A major upgrade of the packaging chain risks breaking desktop builds for no runtime exposure. Exposure: a developer machine running `npm run win:exe` on a malicious input path — theoretical for this project's release flow.
- **Production runtime deps (`react`, `react-dom`, `clsx`, `tailwind-merge`, fonts): zero vulnerabilities.**

### 7. Offline dependencies and risks

- First visit needs network (SW install) — by design, unchanged.
- All six modes, bosses, swords/abilities/buffs, local scores, progression, currency, menus/settings/audio, restart — **no network dependency** (e2e phases C/D/E re-verified each round).
- Queued submissions live in `localStorage` (`stormblade.pending.v1`, cap 50) and survive restart; flush on reconnect/boot; tokens refreshed on re-login.
- **Phase-2 risk analysis:** worker changes are server-side only; client changes are additive (`ts` field) or local-only (password hashing). **No new network calls, no boot-time requests, no queue-semantics changes.** One interaction explicitly designed around the queue: a rate-limited `/submit` returns `error:"server"` (transient) so the client **queues and retries instead of dropping** the run.

### 8. Deployment state (cannot verify from sandbox — network restricted to github/npm/pypi)

- Repo worker ≠ deployed worker: rounds 14–15 (halls/outlands boards, Persian filter) are **pending user redeploy** per `DEPLOY.md §5`; this audit adds round-16 hardening to the same redeploy.
- Existing accounts are safe across the upgrade: new worker reads old records (extra fields are additive), verifies legacy SHA-256 hashes, and upgrades them to PBKDF2 transparently on next successful login.

### 9. Files requiring modification (Phase 2 plan — minimal, targeted)

| File | Change |
|---|---|
| `leaderboard-worker.js` | V1 PBKDF2 (default 30 000 iters, `PW_ITERS` env, clamp 10k–100k = runtime ceiling, legacy verify+upgrade) · V2 KV-backed rate limits (login per-user+per-IP, register per-IP; env-tunable; 429) · V4 body-size guard (64 KB) · V5 constant-time compares · V6 wave/kills clamps + blade charset + race sector recompute · V7 runId sanitize + dedupe ring (free — rides the existing PB write) · V8 pass length 4..128 · V3 ts-based last-write-wins merge with legacy max() fallback (owned lists always union) · in-memory limits for `/profile` and `/submit` (generous — neverimpede the 50-entry flush) |
| `src/game/auth.ts` | V1 client-side local hash → PBKDF2 (`pbkdf2$iter$hex`) with legacy verify + upgrade-on-login · V3 `syncProfileUp` sends `ts` |
| `src/game/i18n.ts` | `err_rate_limited` (EN + FA) |
| `verify-phase3.mjs` | + security tests against the real worker with a **stateful KV stub** (invalid auth, rate limits, cross-account denial, duplicate runId, score bounds, oversized body, LWW merge, clamps, PBKDF2 format/upgrade) |
| `package.json` / lock | vite 7.3.8, `npm audit fix` (compatible only) |
| `DEPLOY.md` | redeploy steps + env knobs (`PW_ITERS`, `RL_*`) + post-deploy verification curls |

**Not touched:** `src/sw.js`, queue logic, `App.tsx` gameplay flow, skins/prices/balance, mock server, e2e expectations (82), CORS, `pushGlobalScore`.

---

## PHASE 2–5 — Remediation log & verification results (2026-12-11)

### Implemented (all fixes above, minimal patches only)

1. **V1/V8 passwords** — worker now stores `pbkdf2$<iter>$<hex>` (default
   30 000 iters ≈ 7 ms on the Free plan's 10 ms CPU budget; env `PW_ITERS`
   clamped 10 000–100 000 = workerd runtime ceiling). Legacy SHA-256
   accounts verify via constant-time compare and are re-hashed to PBKDF2 on
   their next successful login — riding the token-rotation write, so **zero
   extra KV writes**. Client local store uses PBKDF2 100 000 (browsers have
   no iteration cap) with the same transparent upgrade
   (`verifyLocalPw` in `src/game/auth.ts`).
2. **V2 rate limits** — `/login`: KV counters per account (15) + per IP (30)
   per 600 s window, checked *before* the password so lockout cannot be
   bypassed with the right password; success clears the counters.
   `/register`: per-IP 30/window (no clear-on-success, so name-squatting
   cannot burn the KV quota). Both return 429 `rate_limited`, mapped to a
   friendly EN/FA string client-side. In-memory guards on `/profile` (60)
   and `/submit` (120); a rate-limited submit returns `error:"server"` so the
   offline queue **re-queues instead of dropping** the run.
3. **V3 max-merge** — `/profile` now takes `ts` from the client: scalars
   (coins/gems/equipment/lang) go to the **newest** push (spending syncs
   down; no more resurrection on a fresh device), owned lists always union
   (purchases never lost). No `ts` (old cached client) → byte-identical
   historical max-merge. First save seeds `ts`.
4. **V4 body guard** — content-length + text length cap 64 KB → 413
   `too_big` before `JSON.parse` (largest legit profile push ≈ 30 KB).
5. **V5 timing** — token, password and `ADMIN_KEY` compares are constant-time.
6. **V6 bounds** — `wave` clamped 0..50 000, `kills` capped 1 000 000
   (display values are **clamped, never rejected** — a false rejection would
   drop a legitimate run from the queue forever), blade charset-whitelisted
   `A-Za-z0-9_-` ×40, race sector **recomputed** server-side as
   `floor(score/3000)+1` (matches engine.ts exactly).
7. **V7 run ownership / replay** — `runId` must match
   `^[A-Za-z0-9-]{8,64}$` or is ignored; accepted ids go into a 30-entry
   dedupe ring written only inside the existing PB write (0 extra KV ops) —
   a replayed run is acknowledged `{ok:true, dup:true}` and never processed
   twice.
8. **Method/size/parse hygiene** — anything but GET/POST → 405
   `bad_method`; malformed JSON → `{}` (no more accidental `body.user` 500s).

### Test results (actual)

| Suite | Before | After |
|---|---|---|
| `verify-phase3.mjs` (includes +18 new security tests) | 21 | **39/39** |
| `verify-bosses.mjs` | 50 | **50/50** |
| `verify-outlands.mjs` | 78 | **78/78** |
| `testing/e2e.mjs` (offline + regression, unchanged) | 82 | **82/82** (clean exit, run 5; runs 1/3/4 hit the pre-existing cold-SW B2/F2 wedge — `sw.js` untouched, rerun-until-green per standing rule; run 2 also 82/82) |
| QA audio harness `/tmp/qa-audio.mjs` | 181 | **181/181** incl. `console.clean` (0 errors) |
| Smoke `/tmp/sb-smoke.mjs` | — | 0 JS exceptions |
| `npx tsc --noEmit` | — | clean |
| `npm run build` + `build:app` | 940.85 kB | 942.25 kB (+1.4 kB = auth/i18n code) |

New security tests cover: PBKDF2 storage format · invalid auth · account
lockout incl. right-password-during-lockout · counter clear on success ·
per-IP spray · register throttle · cross-account token denial · ts-LWW merge
(newest wins, union, legacy fallback, server records ts) · duplicate runId
(single processing) · fabricated scores · 413 body · clamps + blade sanitize
+ race recompute · 405 method · `ADMIN_KEY` · legacy-hash upgrade · client
`verifyLocalPw` formats · local registerAccount format · write-guard quota
(profile 429 / submit transient `server`).

### Dependency audit (fresh, `npm audit`)

- **35 → 24** vulnerabilities (4 critical → **1**, 17 high → 13, 13 moderate
  → 10, 1 low → 0) via `npm audit fix` (no `--force`) + manual vite pin
  `7.3.2 → 7.3.8`.
- **Production runtime deps: 0 vulnerabilities.** All 24 remaining live in
  the `electron` / `electron-builder@25` dev-packaging chains (fix = majors
  `electron@45`, `electron-builder@26`, explicitly out of scope) plus their
  nested build tools (`tar` critical, `node-gyp`, `archiver`, `minimatch`…).
  These never ship: not in the web build, not in the APK, not in the Worker —
  exposure is local/CI build-time only.
- `@capacitor/*` moved to 7.6.11 in-range; react/typescript/playwright/
  electron majors untouched.

### Residual limitations (documented, not fixed)

- **Inflation via `/profile`** (a token holder can push any balance) —
  fixing it requires reworking the client-authoritative economy (out of
  scope: no economy/balance changes allowed). Owner-token self-cheat only;
  global boards are unaffected (verified: scores only enter via `/submit`
  bounds).
- **Free-plan 10 ms CPU** — PBKDF2 at 30 000 fits with headroom; a
  sustained (post-rate-limit) auth flood could still surface Error 1102.
- **e2e cold-SW B2/F2 wedge** — pre-existing flake, unchanged frequency.
- **Mock server (`testing/server.mjs`)** stays a simplified test double
  (no rate limits/PBKDF2/LWW) — server-side security is covered directly
  by `verify-phase3.mjs` against the real worker module.

### Deployment status

**Nothing has been deployed.** The repo worker ≠ deployed worker: the
round-14/15 worker changes and this entire hardening await a user-side
Cloudflare redeploy of `leaderboard-worker.js` (DEPLOY.md §5/§6). The client
half rides the next Pages deploy (§1). No database migration; existing
accounts/records remain readable (verified by the legacy-upgrade test).

---
