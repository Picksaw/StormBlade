/**
 * Phase 4 test servers.
 *
 *  - static server  : serves dist/ at /StormBlade/ (GitHub Pages style)
 *                     and dist-app/ at /app/ (packaged-app style)
 *  - mock leaderboard API : HTTPS on 127.0.0.1:8443 with a self-signed
 *                     cert, reachable in the browser via Chromium's
 *                     --host-resolver-rules mapping of the baked-in
 *                     API hostname (stormblade-api.picksaw.ir).
 *                     Implements the same routes as
 *                     leaderboard-worker.js (register/login/profile/submit/
 *                     board) plus a /_debug introspection endpoint.
 *
 * Control:
 *   setApiMode('ok' | 'error' | 'down')  — file-flag read per request
 *   goDown()/goUp() on each server       — used by the e2e script to
 *                                           simulate losing the internet
 */
import http from 'node:http';
import https from 'node:https';
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_MODE_FILE = '/tmp/sb-api-mode';
const API_DELAY_FILE = '/tmp/sb-api-delay';
export const API_HOST = 'stormblade-api.picksaw.ir';
export const API_PORT = 8443;
export const STATIC_PORT = 8080;

/* --------------------------------------------------------------- static */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

let staticServer = null;

function resolveStatic(url) {
  const u = new URL(url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p === '/StormBlade' || p === '/StormBlade/') return { file: path.join(root, 'dist', 'index.html'), status: 200 };
  if (p.startsWith('/StormBlade/')) {
    const rel = p.slice('/StormBlade/'.length);
    const f = path.join(root, 'dist', rel);
    if (existsSync(f)) return { file: f, status: 200 };
    // GitHub Pages serves 404.html (a copy of index.html) with status 404
    const fallback = path.join(root, 'dist', 'index.html');
    if (existsSync(fallback)) return { file: fallback, status: 404 };
  }
  if (p === '/app' || p === '/app/') return { file: path.join(root, 'dist-app', 'index.html'), status: 200 };
  if (p.startsWith('/app/')) {
    const rel = p.slice('/app/'.length);
    const f = path.join(root, 'dist-app', rel);
    if (existsSync(f)) return { file: f, status: 200 };
  }
  return null;
}

export function startStatic() {
  if (staticServer) return;
  staticServer = http.createServer((req, res) => {
    if (process.env.SB_LOG) console.log(`[static ${new Date().toISOString().slice(11, 23)}] ${req.method} ${req.url}`);
    const hit = resolveStatic(req.url || '/');
    if (!hit) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
      return;
    }
    try {
      const body = readFileSync(hit.file);
      res.writeHead(hit.status, {
        'Content-Type': MIME[path.extname(hit.file)] || 'application/octet-stream',
        // no-cache (not no-store): forces a revalidation on every request so
        // tests stay deterministic, WITHOUT no-store's special handling in
        // Chromium's CacheStorage (addAll/delete interop with no-store
        // responses wedges installs in this headless build).
        'Cache-Control': 'no-cache, must-revalidate',
      });
      res.end(body);
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  staticServer.listen(STATIC_PORT, '127.0.0.1');
}

export function stopStatic() {
  if (!staticServer) return;
  staticServer.closeAllConnections?.();
  staticServer.close();
  staticServer = null;
}

/* --------------------------------------------------------- mock API */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const state = {
  accounts: {}, // lower(user) -> {display, pass, token, best..., profile}
  boards: {
    battle: [{ name: 'SERVERPROBE', score: 999999, wave: 99, kills: 0, blade: '', platform: 'pc', ts: 1 }],
    race: [{ name: 'SERVERPROBE', score: 999999, wave: 99, kills: 0, blade: '', platform: 'pc', ts: 1 }],
    rush: [{ name: 'SERVERPROBE', score: 999999, wave: 99, kills: 0, blade: '', platform: 'pc', ts: 1 }],
    word: [{ name: 'SERVERPROBE', score: 999999, wave: 99, kills: 0, blade: '', platform: 'pc', ts: 1 }],
    // Halls of Bosses + Outlands start empty — real submits land here
    halls: [],
    outlands: [],
  },
  submissions: [], // {runId, user, mode, score, at}
};

function apiMode() {
  try {
    return readFileSync(API_MODE_FILE, 'utf8').trim() || 'ok';
  } catch {
    return 'ok';
  }
}

/** ok | error (POSTs fail) | down (sockets die) | getfail (GET board 500)
 *  | malformed (GET board returns non-JSON) */
export function setApiMode(mode) {
  mkdirSync('/tmp', { recursive: true });
  writeFileSync(API_MODE_FILE, mode);
}

/** Delay every GET /board response by `ms` (0 clears) — slow-network knob. */
export function setApiDelay(ms) {
  mkdirSync('/tmp', { recursive: true });
  if (!ms) {
    try {
      unlinkSync(API_DELAY_FILE);
    } catch {
      /* already clear */
    }
    return;
  }
  writeFileSync(API_DELAY_FILE, String(ms));
}

function apiDelay() {
  try {
    return Math.max(0, parseInt(readFileSync(API_DELAY_FILE, 'utf8'), 10) || 0);
  } catch {
    return 0;
  }
}

const json = (obj, status = 200) =>
  JSON.stringify(obj);

async function handleApi(req, res, body) {
  const url = new URL(req.url || '/', `https://${API_HOST}`);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const send = (obj, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...CORS });
    res.end(json(obj));
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  if (req.method === 'GET') {
    if (path === '/_debug') return send({ ...state, accounts: undefined, accountNames: Object.keys(state.accounts), submissions: state.submissions, boards: state.boards });
    const delay = apiDelay();
    const ts = () => new Date().toISOString().slice(11, 23);
    if (process.env.SB_LOG) console.log(`[api ${ts()}] GET ${path} arrival delay=${delay}`);
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    const mode = url.searchParams.get('mode') || 'battle';
    if (process.env.SB_LOG) console.log(`[api ${ts()}] GET ${path} respond`);
    return send(state.boards[mode] || []);
  }

  let bodyObj = {};
  try {
    bodyObj = JSON.parse(body || '{}');
  } catch {
    /* fall through */
  }

  if (path === '/register') {
    const user = String(bodyObj.user || '').trim();
    const pass = String(bodyObj.pass || '');
    if (user.length < 3 || pass.length < 4) return send({ ok: false, error: 'bad_input' });
    const key = user.toLowerCase();
    if (state.accounts[key]) return send({ ok: false, error: 'name_taken' });
    const token = `tok-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    state.accounts[key] = { display: user, pass, token, best: { battle: 0, race: 0, rush: 0, halls: 0, outlands: 0, wave: 0, sector: 0, broken: 0 }, profile: null };
    return send({ ok: true, user, token, profile: null });
  }

  if (path === '/login') {
    const user = String(bodyObj.user || '').trim();
    const key = user.toLowerCase();
    const acc = state.accounts[key];
    if (!acc) return send({ ok: false, error: 'no_user' });
    if (acc.pass !== String(bodyObj.pass || '')) return send({ ok: false, error: 'bad_pw' });
    acc.token = `tok-${Date.now()}-${Math.random().toString(36).slice(2)}`; // rotate like the real worker
    return send({ ok: true, user: acc.display, token: acc.token, best: acc.best, profile: acc.profile });
  }

  if (path === '/profile') {
    const key = String(bodyObj.user || '').toLowerCase();
    const acc = state.accounts[key];
    if (!acc) return send({ ok: false, error: 'no_user' });
    if (String(bodyObj.token || '') !== acc.token) return send({ ok: false, error: 'bad_token' });
    acc.profile = bodyObj.profile ?? null;
    return send({ ok: true, profile: acc.profile });
  }

  if (path === '/submit') {
    const key = String(bodyObj.user || '').toLowerCase();
    const acc = state.accounts[key];
    if (!acc) return send({ ok: false, error: 'no_user' });
    if (String(bodyObj.token || '') !== acc.token) return send({ ok: false, error: 'bad_token' });
    const mode = ['battle', 'race', 'rush', 'word', 'halls', 'outlands'].includes(bodyObj.mode) ? bodyObj.mode : 'battle';
    const score = Math.floor(Number(bodyObj.score) || 0);
    if (score <= 0) return send({ ok: false, error: 'bad_score' });
    const runId = String(bodyObj.runId || '');
    state.submissions.push({ runId, user: acc.display, mode, score, at: Date.now() });
    const bestKey = ['race', 'rush', 'halls', 'outlands'].includes(mode) ? mode : 'battle';
    if (score > (acc.best[bestKey] || 0)) {
      acc.best[bestKey] = score;
      const board = state.boards[mode];
      const row = board.find((r) => r.name.toLowerCase() === acc.display.toLowerCase());
      if (row) {
        row.score = score;
        row.ts = Date.now();
      } else {
        board.push({ name: acc.display, score, wave: Number(bodyObj.wave) || 0, kills: Number(bodyObj.kills) || 0, blade: bodyObj.blade || '', platform: bodyObj.platform || 'pc', ts: Date.now() });
      }
      board.sort((a, b) => b.score - a.score);
      state.boards[mode] = board.slice(0, 50);
    }
    return send({ ok: true });
  }

  return send({ ok: false, error: 'not_found' }, 404);
}

let apiServer = null;

export function startApi() {
  if (apiServer) return;
  const tls = {
    key: readFileSync(path.join(root, 'testing/fixtures/key.pem')),
    cert: readFileSync(path.join(root, 'testing/fixtures/cert.pem')),
  };
  apiServer = https.createServer(tls, (req, res) => {
    const modeNow = apiMode();
    if (modeNow === 'down') {
      req.socket.destroy();
      return;
    }
    if (modeNow === 'error' && req.method === 'POST') {
      res.writeHead(500, { 'Content-Type': 'application/json', ...CORS });
      res.end(JSON.stringify({ ok: false, error: 'server' }));
      return;
    }
    const isDebug = (req.url || '').startsWith('/_debug');
    if (req.method === 'GET' && !isDebug && modeNow === 'getfail') {
      res.writeHead(500, { 'Content-Type': 'application/json', ...CORS });
      res.end(JSON.stringify({ ok: false, error: 'server' }));
      return;
    }
    if (req.method === 'GET' && !isDebug && modeNow === 'malformed') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...CORS });
      res.end('oops-not-json{{');
      return;
    }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      void handleApi(req, res, body).catch(() => {
        res.writeHead(500, { 'Content-Type': 'application/json', ...CORS });
        res.end(JSON.stringify({ ok: false, error: 'server' }));
      });
    });
  });
  apiServer.listen(API_PORT, '127.0.0.1');
}

export function stopApi() {
  if (!apiServer) return;
  apiServer.closeAllConnections?.();
  apiServer.close();
  apiServer = null;
}

export function apiDebug() {
  return new Promise((resolve, reject) => {
    https
      .get({ host: '127.0.0.1', port: API_PORT, path: '/_debug', rejectUnauthorized: false }, (r) => {
        let d = '';
        r.on('data', (c) => (d += c));
        r.on('end', () => {
          try {
            resolve(JSON.parse(d));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}
