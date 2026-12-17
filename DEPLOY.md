# STORMBLADE — Deployment Guide
**Picksaw Studio**

The game builds to a **single self-contained `dist/index.html`** (~660 KB) with all
JavaScript, CSS and fonts inlined. No external files, no server, no build step at
runtime — which means it works from literally any static host, any sub-folder, and
even straight off a USB stick.

---

## 1. GitHub Pages (automatic, recommended)

A GitHub Action is already included at `.github/workflows/deploy.yml`.

### One-time setup
1. Create a repo on GitHub and push this project to it:
   ```bash
   git init
   git add .
   git commit -m "STORMBLADE"
   git branch -M main
    git remote add origin https://github.com/Picksaw/StormBlade.git
    git push -u origin main
    ```
2. On GitHub: **Settings → Pages → Build and deployment**
   Set **Source** to **GitHub Actions** (not "Deploy from a branch").
3. Done. Every push to `main` rebuilds and redeploys automatically.

Your game will be live at:
```
https://Picksaw.github.io/StormBlade/
```

### Updating
Just push. The Actions tab shows the build; it takes about a minute.
You can also trigger a rebuild manually from **Actions → Build & Deploy → Run workflow**.

### Custom domain
Settings → Pages → Custom domain. Add a `CNAME` file to the repo root containing
your domain, then point a CNAME DNS record at `YOUR-USERNAME.github.io`.

---

## 2. Manual upload (no Git)

```bash
npm install
npm run build
```
Then drag **only `dist/index.html`** onto any of these:

| Host | How |
|---|---|
| **Netlify Drop** | Drag the `dist` folder onto app.netlify.com/drop |
| **Cloudflare Pages** | Create project → Direct Upload → drag `dist` |
| **WampServer / XAMPP** | Copy `index.html` into `www/stormblade/` |
| **Any web host** | FTP `index.html` into the public folder |

---

## 3. Telegram Mini App

1. Host the game anywhere with **HTTPS** (GitHub Pages works).
2. Talk to **@BotFather** → `/newbot`, then `/newapp`.
3. Paste your HTTPS URL.
4. Share `https://t.me/YourBot/YourGame`.

---

## 4. Native apps (Android APK / Windows EXE)

Both are wired up and buildable — see **[BUILD_APPS.md](BUILD_APPS.md)** for the
full guide.

**Quickest route (no local toolchain needed):** GitHub → Actions →
*Build APK & EXE* → Run workflow. Download the `.apk` and `.exe` from the run's
Artifacts. Pushing a `v*` tag also publishes them to a Release.

**Locally:**
```bash
npm run android:apk   # needs JDK 21 + Android SDK
npm run win:exe       # needs Node; produces installer + portable exe in release/
```

**No-build alternatives:** open the site in Chrome on Android → ⋮ → *Install app*,
or paste the URL into [PWABuilder.com](https://www.pwabuilder.com/) → Android.

---

## 5. Online leaderboard & accounts

The worker is already deployed at the URL baked into `src/game/meta.ts`.
If you ever move it, update `LEADERBOARD_API` there **and** in the two reset scripts.

**Redeploy the worker from `leaderboard-worker.js` whenever it changes** — the
build itself never ships worker code. Paste the file into the Cloudflare
Dashboard (Workers → your worker → Edit code → Save) or run `wrangler deploy`
if you use Wrangler. Order matters: deploy the worker **before** releasing a
game build that submits new modes, otherwise an old worker coerces unknown
modes onto the battle board. Current worker modes:
`battle · race · rush · word · halls · outlands`.

### Resetting the boards for a new season
```bat
reset-leaderboard.bat            :: all modes
reset-leaderboard.bat battle     :: one mode
reset-leaderboard.bat all wipe   :: also delete accounts
```
`reset-leaderboard.sh` is the macOS/Linux equivalent.

Requires an `ADMIN_KEY` variable set on the Cloudflare Worker
(Settings → Variables and Secrets) matching the value in the script.

To also clear each player's **local** cached board, bump `SEASON` in
`src/game/core.ts` (e.g. `v4` → `v5`) and rebuild.

---

## 6. Security hardening (round-16) — worker redeploy required

The hardening lives mostly in `leaderboard-worker.js` and **only exists in
production once the worker is redeployed** (same procedure as §5: paste the
file into the Cloudflare Dashboard → Edit code → Save, or `wrangler deploy`).
There is **no database migration**: existing accounts, passwords, scores and
profiles keep working as-is — legacy SHA-256 passwords verify and are upgraded
to PBKDF2 transparently on the player's next successful login.

**Deploy order does not matter.** A new worker with an old game build stays
fully compatible (old clients omit `ts`, so the server keeps the historical
profile merge; they never receive the new `rate_limited` code). A new game
build with an old worker also works (the `ts` field is simply ignored until
the worker is updated).

**Optional environment variables** (Cloudflare → Settings → Variables; all
have safe defaults):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PW_ITERS` | `30000` | PBKDF2-SHA256 iterations, clamped 10 000–100 000 (workerd hard cap). The Free plan allows 10 ms CPU per request: 30 000 ≈ 7 ms, while 100 000 measures ~23 ms and can raise Error 1102 under auth load |
| `RL_LOGIN_USER` | `15` | failed logins per account per window before lockout |
| `RL_LOGIN_IP` | `30` | failed logins per IP per window, across all accounts |
| `RL_REG_IP` | `30` | register attempts per IP per window |
| `RL_WINDOW_S` | `600` | rate-limit window in seconds |
| `RL_PROFILE` | `60` | `/profile` pushes per account per window (in-memory) |
| `RL_SUBMIT` | `120` | `/submit` posts per account per window (in-memory; a full offline-queue flush is ≤ 50) |

Note: on the **Free** plan a sustained auth flood can make the extra crypto
push CPU time near the 10 ms limit (occasional Error 1102). Rate limiting
shuts the flood down after the first handful of requests; if that ever becomes
a problem, lower `PW_ITERS` (never below 10 000) or upgrade the Worker.

**Post-deploy smoke checks** (replace the host if you ever move the worker):

```bash
W=https://curly-hall-ecb2.amirpixie82.workers.dev

# 1) method guard — expect: 405 {"ok":false,"error":"bad_method"}
curl -i -X PUT "$W/login"

# 2) login rate limit — expect the first 15 replies to end "bad_pw"/"no_user"
#    and the 16th to be 429 {"ok":false,"error":"rate_limited"}
for i in $(seq 1 16); do
  curl -s -o /dev/null -w "%{http_code} " -X POST "$W/login" \
    -H 'content-type: application/json' \
    -d '{"user":"smoke-test-ghost","pass":"wrong"}'
done; echo

# 3) body-size guard — expect: 413
node -e "fetch(process.argv[1],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user:'x',profile:{junk:'A'.repeat(70000)}})}).then(r=>r.text()).then(t=>console.log(t))" "$W/profile"
```

The client half of the hardening (PBKDF2 local password store, `ts` on
profile pushes, the `err_rate_limited` string) ships with the next game build
— it rides the normal Pages deploy of §1.

---

## Troubleshooting

**Board shows "OFFLINE"** — `LEADERBOARD_API` is empty in `src/game/meta.ts`.

**Phone and PC show different boards** — the build predates the online switch;
rebuild and redeploy.

**Blank page on GitHub Pages** — make sure Pages Source is set to *GitHub Actions*.
The single-file build has no path dependencies, so a blank page almost always
means the workflow didn't publish.

**Changes not appearing** — normally nothing to do: navigations are
network-first and the service worker cache is stamped with a build hash, so a
new deploy is picked up automatically. A hard-refresh (Ctrl+F5) is only needed
if a browser is holding onto a very old service worker.
