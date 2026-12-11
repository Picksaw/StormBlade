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

// Diagnostics: lets tests ping a (possibly stuck) worker to prove its
// event loop is alive. Harmless in production.
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'ping' && e.source) {
    e.source.postMessage({ type: 'pong', at: Date.now() });
  }
});

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      // Precache SEQUENTIALLY: parallel cache.put/addAll transactions can
      // wedge Chromium's CacheStorage lock in some builds, leaving the
      // worker stuck in 'installing'.
      const shell = await caches.open(SHELL_CACHE);
      for (const url of SHELL) {
        const resp = await fetch(url);
        if (resp && resp.ok) await shell.put(url, resp);
      }
      // NOTE: the Telegram SDK is deliberately NOT fetched here — install
      // must complete fast even when telegram.org is slow or unreachable,
      // otherwise activation (and offline support) would be delayed.
      // The SDK is cached lazily by the fetch handler below on first use.
      await caches.open(EXT_CACHE); // create the cache up-front
      // skipWaiting inside waitUntil: the activation transition is only
      // requested once every install step has finished (requesting it
      // earlier can race the install-completion bookkeeping).
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // SEQUENTIAL deletes — parallel deletes of different caches can
      // deadlock the CacheStorage lock and wedge activation.
      for (const k of keys) {
        if (k.startsWith('stormblade-') && k !== SHELL_CACHE && k !== EXT_CACHE) {
          await caches.delete(k);
        }
      }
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
