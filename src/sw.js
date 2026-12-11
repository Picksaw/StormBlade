/*
 * STORMBLADE offline service worker.
 *
 * This file is a TEMPLATE: the `stormblade:stamp-sw` plugin in vite.config.ts
 * replaces the version token below with a content hash of the built
 * index.html, so every release automatically rotates the offline cache (no
 * manual CACHE_NAME bumps, no stale index.html after a deploy).
 *
 * Strategy
 *   - navigations  → network-first, fall back to the precached shell when
 *                    offline, so online users always get the newest build.
 *   - same-origin static files → cache-first with lazy fill (the game is a
 *                    single HTML file; there is almost nothing else).
 *   - telegram.org SDK → cached separately so it survives shell rotation.
 *   - everything else cross-origin (leaderboard/account API) → NOT intercepted:
 *                    it must succeed or fail natively, never get HTML swapped in.
 */
const VERSION = '__SW_VERSION__';
const SHELL_CACHE = `stormblade-shell-${VERSION}`;
const EXT_CACHE = `stormblade-ext-${VERSION}`;

const SHELL = ['./', './index.html', './icon.svg', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];

/** Cross-origin resources worth keeping offline (Telegram Mini App SDK). */
const EXT_URLS = ['https://telegram.org/js/telegram-web-app.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      await shell.addAll(SHELL);
      // Best-effort: a failed extension fetch must not fail the install.
      const ext = await caches.open(EXT_CACHE);
      await Promise.allSettled(
        EXT_URLS.map((u) =>
          fetch(u, { mode: 'no-cors', redirect: 'follow' }).then((r) => ext.put(u, r)),
        ),
      );
    })(),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('stormblade-') && k !== SHELL_CACHE && k !== EXT_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return; // API POSTs go straight to the network

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // ── cross-origin ──────────────────────────────────────────────────────
  if (url.origin !== self.location.origin) {
    // Telegram SDK: cache-first (works with opaque responses from the
    // no-cors <script> request); refresh in the background when online.
    if (EXT_URLS.some((u) => req.url === u)) {
      e.respondWith(
        (async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          try {
            const resp = await fetch(req);
            if (resp && (resp.ok || resp.type === 'opaque')) {
              const clone = resp.clone();
              caches.open(EXT_CACHE).then((c) => c.put(req, clone));
            }
            return resp;
          } catch {
            return Response.error();
          }
        })(),
      );
      return;
    }
    // Anything else (leaderboard/account API, fonts, …): do not intercept.
    return;
  }

  // ── same-origin: navigations are network-first ────────────────────────
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(() =>
        caches.match('./index.html').then((r) => r || caches.match('./')).then((r) => r || Response.error()),
      ),
    );
    return;
  }

  // ── same-origin static files: cache-first, lazy fill ──────────────────
  e.respondWith(
    (async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const resp = await fetch(req);
        if (resp && resp.ok && resp.type === 'basic') {
          const clone = resp.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(req, clone));
        }
        return resp;
      } catch {
        return Response.error();
      }
    })(),
  );
});
