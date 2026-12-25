#!/usr/bin/env node
/**
 * testing/perfbench.mjs — READ-ONLY performance benchmark harness.
 *
 * Measures frame cadence, JS/main-thread time, heap growth, entity counts,
 * canvas draw-op counts and CPU profiles per game scenario WITHOUT touching
 * any game source (instrumentation is injected from Playwright only).
 *
 * Phases:
 *   node testing/perfbench.mjs fps [scen...]        clean frame/heap/entity pass
 *   node testing/perfbench.mjs ops <scen>           canvas draw-op counters pass
 *   node testing/perfbench.mjs profile <scen>       CDP sampling profile → source-mapped
 *   node testing/perfbench.mjs settings             graphics-settings matrix (battle)
 *
 * Scenarios: lexicon | battle | outlands | halls | outlands180 | battle90
 *
 * Environment: production build (dist/) with sourcemaps, desktop viewport
 * 1280x720 @ deviceScaleFactor 2, deterministic circular strafe input,
 * fixed warmup + measurement windows. Results → testing/perf-results/*.json
 */
import { chromium } from 'playwright';
import sparticuz from '@sparticuz/chromium';
import fs from 'node:fs';
import path from 'node:path';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { startStatic, stopStatic } from './server.mjs';

const RUN_TAG = process.env.PERF_TAG ? `-${process.env.PERF_TAG}` : '';
const OUT_DIR = path.join('testing', 'perf-results');
fs.mkdirSync(OUT_DIR, { recursive: true });
const outName = (base) => path.join(OUT_DIR, RUN_TAG ? `${base}${RUN_TAG}.json` : `${base}.json`);

const SETTINGS_KEY = 'stormblade.settings.v1';
const WARMUP_S = 10;
const VIEWPORT = { width: 1280, height: 720 };
const DSF = 2;

const SCENARIOS = {
  // idle = no input (word timeouts end the run ~30s; strafing grabs imposters)
  lexicon: { label: 'LEXICON', dur: 45, input: 'idle', attack: false },
  battle: { label: 'BATTLE MODE', dur: 45, input: 'strafe', attack: true },
  outlands: { label: 'OUTLANDS', dur: 45, input: 'strafe', attack: true },
  // the boss kills a strafing player in ~10s (blink-teleports into its reach
  // kill even faster) — record the whole duel from t0, no attack script
  halls: { label: 'HALLS OF BOSSES', dur: 45, input: 'strafe', attack: false, warmup: 1 },
  outlands180: { label: 'OUTLANDS', dur: 180, input: 'strafe', attack: true }, // supplementary late-load run
  battle90: { label: 'BATTLE MODE', dur: 90, input: 'strafe', attack: true }, // supplementary wave-ramp run
};

const ENT_FIELDS = [
  'enemies', 'projs', 'particles', 'rings', 'bolts', 'texts', 'orbs',
  'pickups', 'gems', 'marks', 'queue', 'zones', 'sideSwords', 'shards',
  'blinkGhosts', 'scorches', 'lavaPools', 'bladeDrops', 'letters',
  'mapProps', 'chests', 'obstacles',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────────────────── page instrumentation ───────────────────────── */

const INIT_SCRIPT = `
window.__perf = { on: false, opsOn: false, vsync: new Map(), ops: {}, longtasks: [] };
(() => {
  const orig = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => orig((ts) => {
    if (!window.__perf.on) return cb(ts);
    const t0 = performance.now();
    try { cb(ts); } finally {
      const dt = performance.now() - t0;
      let e = window.__perf.vsync.get(ts);
      if (!e) { e = { js: 0, n: 0 }; window.__perf.vsync.set(ts, e); }
      e.js += dt; e.n++;
    }
  });
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (window.__perf.on) window.__perf.longtasks.push(Math.round(e.duration));
      }
    }).observe({ entryTypes: ['longtask'] });
  } catch (e) {}
  const proto = CanvasRenderingContext2D.prototype;
  const methods = ['arc','ellipse','fill','stroke','fillRect','strokeRect','drawImage',
    'fillText','strokeText','save','restore','beginPath','closePath','moveTo','lineTo',
    'setTransform','transform','translate','rotate','scale','createRadialGradient',
    'createLinearGradient','quadraticCurveTo','bezierCurveTo','clip','rect','setLineDash',
    'putImageData','getImageData','createPattern'];
  for (const m of methods) {
    const origFn = proto[m];
    if (typeof origFn !== 'function') continue;
    proto[m] = function (...a) {
      if (window.__perf.opsOn) window.__perf.ops[m] = (window.__perf.ops[m] || 0) + 1;
      return origFn.apply(this, a);
    };
  }
  window.__getGame = () => {
    const fibers = [];
    for (const el of document.querySelectorAll('body *')) {
      for (const k in el) {
        if (k.charCodeAt(0) === 95 && k.indexOf('reactFiber$') > -1) { fibers.push(el[k]); break; }
      }
    }
    const seen = new Set();
    const queue = fibers.slice();
    while (queue.length) {
      const f = queue.shift();
      if (!f || seen.has(f)) continue;
      seen.add(f);
      let s = f.memoizedState;
      while (s) {
        const st = s.memoizedState;
        if (st && st.current && Array.isArray(st.current.enemies) && typeof st.current.mode === 'string') return st.current;
        if (st && Array.isArray(st.enemies) && typeof st.mode === 'string') return st;
        s = s.next;
      }
      if (f.child) queue.push(f.child);
      if (f.return) queue.push(f.return);
      if (f.sibling) queue.push(f.sibling);
    }
    return null;
  };
})();
window.__startRec = (ops) => {
  window.__perf.vsync.clear(); window.__perf.ops = {}; window.__perf.longtasks = [];
  window.__perf.on = true; window.__perf.opsOn = !!ops;
};
window.__stopRec = () => {
  const p = window.__perf;
  p.on = false; p.opsOn = false;
  const ts = [...p.vsync.keys()].sort((a, b) => a - b);
  const deltas = [], jsPer = [];
  for (let i = 1; i < ts.length; i++) {
    const d = ts[i] - ts[i - 1];
    if (d >= 1 && d < 2000) deltas.push(d);
    const e = p.vsync.get(ts[i]);
    jsPer.push(e.js);
  }
  const pct = (arr, p) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
  const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sortedDesc = deltas.slice().sort((a, b) => b - a);
  const w1n = Math.max(1, Math.ceil(sortedDesc.length * 0.01));
  const w1 = sortedDesc.slice(0, w1n);
  return {
    frames: ts.length,
    durationMs: ts.length > 1 ? ts[ts.length - 1] - ts[0] : 0,
    fps: ts.length > 1 ? (ts.length - 1) / ((ts[ts.length - 1] - ts[0]) / 1000) : null,
    frameMs: deltas.length ? {
      mean: +mean(deltas).toFixed(3),
      p50: +pct(deltas, 0.5).toFixed(3),
      p95: +pct(deltas, 0.95).toFixed(3),
      p99: +pct(deltas, 0.99).toFixed(3),
      max: +Math.max(...deltas).toFixed(3),
      min: +Math.min(...deltas).toFixed(3),
    } : null,
    fps1pct: w1.length ? +(1000 / mean(w1)).toFixed(2) : null,
    gt167: deltas.filter((d) => d > 16.7).length,
    gt33: deltas.filter((d) => d > 33.3).length,
    gt50: deltas.filter((d) => d > 50).length,
    gt167Pct: deltas.length ? +(100 * deltas.filter((d) => d > 16.7).length / deltas.length).toFixed(2) : null,
    gt33Pct: deltas.length ? +(100 * deltas.filter((d) => d > 33.3).length / deltas.length).toFixed(2) : null,
    gt50Pct: deltas.length ? +(100 * deltas.filter((d) => d > 50).length / deltas.length).toFixed(2) : null,
    jsMs: jsPer.length ? {
      mean: +mean(jsPer).toFixed(3),
      p95: +pct(jsPer, 0.95).toFixed(3),
      p99: +pct(jsPer, 0.99).toFixed(3),
      max: +Math.max(...jsPer).toFixed(3),
    } : null,
    longtasks: { count: p.longtasks.length, max: p.longtasks.length ? Math.max(...p.longtasks) : 0, sum: p.longtasks.reduce((a, b) => a + b, 0) },
    ops: p.ops,
  };
};
window.__sampleEnts = () => {
  const g = window.__game;
  if (!g) return null;
  const o = { state: g.state, hp: g.hp, wave: g.wave, runT: +((g.runT || 0).toFixed(1)), score: Math.floor(g.score) };
  for (const k of ${JSON.stringify(ENT_FIELDS)}) { const v = g[k]; o[k] = Array.isArray(v) ? v.length : null; }
  return o;
};
`;

/* ───────────────────────── helpers ───────────────────────── */

function pct(arr, p) {
  const s = arr.slice().sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null;
}
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }

async function bootScenario(browser, name, settingsPatch) {
  const scen = SCENARIOS[name];
  if (!scen) throw new Error(`unknown scenario ${name}`);
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: DSF,
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
  });
  if (settingsPatch) {
    await ctx.addInitScript(
      ([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} },
      [SETTINGS_KEY, JSON.stringify(settingsPatch)],
    );
  }
  await ctx.addInitScript(INIT_SCRIPT);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));
  await page.goto('http://127.0.0.1:8080/StormBlade/', { waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(350);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForSelector('button[aria-label="settings"]', { timeout: 20000 });
  await page.locator(`button:has-text("${scen.label}")`).first().click();
  await page.locator('button:has-text("Play —")').first().click();
  await page.locator('button[aria-label="pause"]').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(
    ([mode]) => { const g = window.__getGame(); return g && g.state === 'playing' && g.mode === mode; },
    [name === 'lexicon' ? 'word' : name === 'battle90' ? 'battle' : name === 'outlands180' ? 'outlands' : name],
    { timeout: 10000 },
  );
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  // deterministic circular strafe (no attacks) — same script for every run
  const dirs = [['ArrowUp', 'ArrowRight'], ['ArrowRight', 'ArrowDown'], ['ArrowDown', 'ArrowLeft'], ['ArrowLeft', 'ArrowUp']];
  let dirIdx = 0;
  const setDir = async (i) => {
    const [a, b] = dirs[i];
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) await page.keyboard.up(k).catch(() => {});
    await page.keyboard.down(a).catch(() => {});
    await page.keyboard.down(b).catch(() => {});
  };
  return { ctx, page, cdp, scen, setDir, stopInput: async () => {
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) await page.keyboard.up(k).catch(() => {});
  } };
}

async function heapNow(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = metrics.find((x) => x.name === 'JSHeapUsedSize');
  return m ? m.value : null;
}

/**
 * Warmup → start recording → per-second sampling (entities + heap + strafe)
 * → stop recording. Returns { rec, samples, died, elapsedS }.
 */
async function runWindow(run, { durS, warmupS = WARMUP_S, ops = false, profile = false, input = 'strafe', attack = false }) {
  const { page, cdp, setDir } = run;
  const attackFlag = { stopped: false };
  const attackLoop = (async () => {
    let t = 0;
    while (!attackFlag.stopped) {
      await sleep(500);
      t += 500;
      if (attackFlag.stopped || !attack) continue;
      await page.keyboard.press('j').catch(() => {}); // slash
      if (t % 2000 === 0) await page.keyboard.press('k').catch(() => {}); // blink
    }
  })();
  if (input === 'strafe') {
    for (let i = 0; i < warmupS; i++) { await sleep(1000); await setDir((i + 1) % 4); if (attack && i % 2 === 1) await page.keyboard.press('k').catch(() => {}); }
    await setDir(0);
  } else {
    await sleep(warmupS * 1000);
  }

  let profilerOn = false;
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    profilerOn = true;
  }

  await page.evaluate((o) => { window.__game = window.__getGame(); window.__startRec(o); }, ops);
  const heapStart = await heapNow(cdp);
  const samples = [];
  let died = false;
  let elapsed = 0;
  let chestPicks = 0;
  for (let i = 0; i < durS; i++) {
    await sleep(1000);
    if (input === 'strafe') await setDir((i + 1) % 4);
    // outlands chest overlay freezes the sim until a pick — auto-choose the
    // first option (what a player does) so the window keeps measuring
    const chestBtn = page.locator('div.fixed.inset-0.z-30 button').first();
    if (await chestBtn.isVisible().catch(() => false)) {
      await chestBtn.click().catch(() => {});
      chestPicks++;
    }
    const heap = await heapNow(cdp);
    const ents = await page.evaluate(() => window.__sampleEnts()).catch(() => null);
    const alive = await page.locator('button[aria-label="pause"]').isVisible().catch(() => false);
    samples.push({ t: i + 1, heap, ents });
    elapsed = i + 1;
    if (!alive) { died = true; break; }
  }
  attackFlag.stopped = true;
  await attackLoop;
  const rec = await page.evaluate(() => window.__stopRec());
  const heapEnd = await heapNow(cdp);
  let profData = null;
  if (profilerOn) {
    const { profile: prof } = await cdp.send('Profiler.stop');
    profData = prof;
  }
  const heapPeak = samples.reduce((a, s) => Math.max(a, s.heap || 0), 0);
  return { rec, samples, died, elapsedS: elapsed, chestPicks, heapStart, heapEnd, heapPeak, profile: profData };
}

function entitySummary(samples) {
  const out = {};
  for (const f of ENT_FIELDS) {
    const vals = samples.map((s) => s.ents && s.ents[f]).filter((v) => typeof v === 'number');
    if (vals.length) out[f] = { min: Math.min(...vals), avg: +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1), max: Math.max(...vals) };
  }
  return out;
}

/* ───────────────────────── profile attribution ───────────────────────── */

function attributeProfile(prof, mapRaw, frames, docOffset = 0) {
  const map = new TraceMap(mapRaw);
  const byNode = new Map(prof.nodes.map((n) => [n.id, n]));
  const self = new Map(); // key → µs
  const buckets = new Map(); // bucket → µs
  const bucketOf = (src, fn) => {
    if (!src) {
      const f = fn || '';
      if (/GC|orphan/i.test(f)) return 'gc';
      if (/^(draw|blob|glow|vis$|setMap|buildBg)/.test(f)) return 'render (draw)';
      if (/^(update|step|spawn|kill|hurt|chain|blink|slash|throw|recall|consume|apply|emitHud|genMap|pushPlayer|pushEnemy|tryPortal|chooseChest|buff|replenish|nextWord|takeLetter|completeWord|equip|dodge)/.test(f)) return 'simulation (engine)';
      if (/^(commit|render|perform|flush|process|begin|complete|updateHost|applyMutation|commitRoot|retry|resolve|schedule)/.test(f)) return 'react';
      if (/^(tick|schedule|spawn|swap|applyLayers|vinyl|riser|sweep)/.test(f)) return 'music scheduler';
      return 'native/unknown';
    }
    if (src.includes('react-dom') || src.includes('react/cjs') || src.includes('jsx-runtime')) return 'react';
    if (src.includes('render.ts')) return 'render (draw)';
    if (src.includes('engine.ts')) return 'simulation (engine)';
    if (src.includes('music.ts')) return 'music scheduler';
    if (src.includes('sfx.ts') || src.includes('audio')) return 'audio sfx';
    if (src.includes('App.tsx')) return 'app shell (frame loop/HUD glue)';
    if (src.includes('input.ts')) return 'input';
    if (src.includes('/src/')) return 'other app code';
    return 'vendor/other';
  };
  let nativeIdleUs = 0;
  for (let i = 1; i < prof.samples.length; i++) {
    const dt = prof.timeDeltas[i]; // µs
    if (!(dt > 0)) continue;
    const node = byNode.get(prof.samples[i]);
    if (!node) continue;
    const cf = node.callFrame;
    const fn = cf.functionName || '(anonymous)';
    // V8 emits url-less samples for native/idle frames (vsync waits) — their
    // timeDeltas absorb whole frame sleeps; keep them out of JS buckets
    if (/GC|orphan|garbage/i.test(fn)) {
      buckets.set('gc', (buckets.get('gc') || 0) + dt);
      continue;
    }
    if (!cf.url || cf.url.startsWith('native')) {
      nativeIdleUs += dt;
      continue;
    }
    let src = null, line = null;
    // Chromium reports positions of INLINE scripts relative to the HTML
    // document — shift back into the script's own line space first
    const genLine = cf.lineNumber - docOffset;
    if (genLine >= 0) {
      try {
        const p = originalPositionFor(map, { line: genLine + 1, column: cf.columnNumber || 0 });
        if (p.source) { src = p.source; line = p.line; }
      } catch (e) {}
    }
    const key = src ? `${src.replace(/^.*\/(src|node_modules)\//, '')}:${line} ${fn}` : `${fn} @${cf.url.slice(-40)}:${cf.lineNumber}`;
    self.set(key, (self.get(key) || 0) + dt);
    const b = bucketOf(src, fn);
    buckets.set(b, (buckets.get(b) || 0) + dt);
  }
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)
    .map(([k, us]) => ({ fn: k, totalMs: +(us / 1000).toFixed(1), msPerFrame: +(us / 1000 / Math.max(1, frames)).toFixed(4) }));
  const bucketOut = {};
  let sum = 0;
  for (const [, v] of buckets) sum += v;
  for (const [k, us] of [...buckets.entries()].sort((a, b) => b[1] - a[1])) {
    bucketOut[k] = { totalMs: +(us / 1000).toFixed(1), pctOfProfiled: +(100 * us / sum).toFixed(1), msPerFrame: +(us / 1000 / Math.max(1, frames)).toFixed(4) };
  }
  return {
    top,
    buckets: bucketOut,
    jsActiveMs: +(sum / 1000).toFixed(1),
    nativeIdleMs: +(nativeIdleUs / 1000).toFixed(1),
  };
}

/* ───────────────────────── phases ───────────────────────── */

function printRec(label, rec, extra = '') {
  const f = rec.frameMs || {};
  console.log(
    `  ${label}: fps=${rec.fps?.toFixed(1)} 1%low=${rec.fps1pct} frame mean=${f.mean}ms p95=${f.p95} p99=${f.p99} max=${f.max} | >16.7=${rec.gt167}(${rec.gt167Pct}%) >33.3ms=${rec.gt33}(${rec.gt33Pct}%) >50ms=${rec.gt50}(${rec.gt50Pct}%) | js/frame=${rec.jsMs?.mean}ms (p95 ${rec.jsMs?.p95}) | LT:${rec.longtasks.count}/${rec.longtasks.max}ms ${extra}`,
  );
}

async function phaseFps(browser, names) {
  for (const name of names) {
    console.log(`\n── fps: ${name} (warmup ${WARMUP_S}s + ${SCENARIOS[name].dur}s, dpr ${DSF}) ──`);
    const run = await bootScenario(browser, name, null);
    const w = await runWindow(run, { durS: SCENARIOS[name].dur, input: SCENARIOS[name].input, attack: SCENARIOS[name].attack, warmupS: SCENARIOS[name].warmup ?? WARMUP_S });
    printRec(name, w.rec, `${w.died ? `DIED@${w.elapsedS}s` : ''}${w.chestPicks ? ` chests:${w.chestPicks}` : ''}`);
    const ents = entitySummary(w.samples);
    const entStr = Object.entries(ents).filter(([, v]) => v.max > 0)
      .map(([k, v]) => `${k}:${v.min}-${v.max}`).join(' ');
    console.log(`  entities: ${entStr || '(none)'}`);
    console.log(`  heap: start=${(w.heapStart / 1048576).toFixed(1)}MB peak=${(w.heapPeak / 1048576).toFixed(1)}MB end=${(w.heapEnd / 1048576).toFixed(1)}MB growth=${((w.heapEnd - w.heapStart) / 1048576).toFixed(1)}MB`);
    const out = {
      phase: 'fps', scenario: name, label: SCENARIOS[name].label,
      viewport: VIEWPORT, deviceScaleFactor: DSF, warmupS: WARMUP_S, targetS: SCENARIOS[name].dur,
      measuredS: w.elapsedS, died: w.died, chestPicks: w.chestPicks, settings: 'defaults (crispy, fx on)',
      rec: w.rec, entities: ents,
      heapMB: { start: +(w.heapStart / 1048576).toFixed(1), peak: +(w.heapPeak / 1048576).toFixed(1), end: +(w.heapEnd / 1048576).toFixed(1), growth: +((w.heapEnd - w.heapStart) / 1048576).toFixed(1) },
      samples: w.samples.map((s) => ({ t: s.t, heap: s.heap, ents: s.ents })),
    };
    fs.writeFileSync(outName(`fps-${name}`), JSON.stringify(out, null, 2));
    await run.stopInput();
    await run.ctx.close();
  }
}

async function phaseOps(browser, name) {
  console.log(`\n── ops: ${name} ──`);
  const run = await bootScenario(browser, name, null);
  const w = await runWindow(run, { durS: SCENARIOS[name].dur, ops: true, input: SCENARIOS[name].input, attack: SCENARIOS[name].attack, warmupS: SCENARIOS[name].warmup ?? WARMUP_S });
  printRec(name, w.rec, '(ops pass — counts only)');
  const frames = Math.max(1, w.rec.frames - 1);
  const perFrame = Object.fromEntries(Object.entries(w.rec.ops).map(([k, v]) => [k, +(v / frames).toFixed(2)]));
  console.log('  ops/frame:', JSON.stringify(perFrame));
  fs.writeFileSync(outName(`ops-${name}`), JSON.stringify({
    phase: 'ops', scenario: name, measuredS: w.elapsedS, frames: w.rec.frames,
    totalOps: w.rec.ops, opsPerFrame: perFrame,
  }, null, 2));
  await run.stopInput();
  await run.ctx.close();
}

async function phaseProfile(browser, name) {
  console.log(`\n── profile: ${name} ──`);
  const run = await bootScenario(browser, name, null);
  const w = await runWindow(run, { durS: SCENARIOS[name].dur, profile: true, input: SCENARIOS[name].input, attack: SCENARIOS[name].attack, warmupS: SCENARIOS[name].warmup ?? WARMUP_S });
  printRec(name, w.rec);
  const mapPath = fs.readdirSync('dist').find((f) => f.endsWith('.js.map'));
  if (!mapPath) throw new Error('dist/*.js.map missing — rebuild with `npx vite build --sourcemap`');
  const mapRaw = JSON.parse(fs.readFileSync(path.join('dist', mapPath), 'utf8'));
  const htmlLines = fs.readFileSync('dist/index.html', 'utf8').split('\n');
  const docOffset = htmlLines.findIndex((l) => l.includes('<script type="module"'));
  const attr = attributeProfile(w.profile, mapRaw, Math.max(1, w.rec.frames - 1), docOffset);
  console.log(`  js-active ${attr.jsActiveMs}ms / native-idle ${attr.nativeIdleMs}ms over ${w.elapsedS}s`);
  console.log('  buckets (ms/frame):');
  for (const [k, v] of Object.entries(attr.buckets)) console.log(`    ${k.padEnd(28)} ${String(v.totalMs).padStart(8)}ms  ${String(v.pctOfProfiled).padStart(5)}%  ${v.msPerFrame}ms/frame`);
  console.log('  top functions by self time:');
  for (const t of attr.top.slice(0, 20)) console.log(`    ${String(t.totalMs).padStart(7)}ms  ${t.msPerFrame}ms/f  ${t.fn}`);
  fs.writeFileSync(outName(`profile-${name}`), JSON.stringify({
    phase: 'profile', scenario: name, measuredS: w.elapsedS, rec: w.rec, attr,
  }, null, 2));
  await run.stopInput();
  await run.ctx.close();
}

async function phaseSettings(browser) {
  const configs = [
    ['smooth', { gfxPreset: 'smooth' }],
    ['balanced', { gfxPreset: 'balanced' }],
    ['nofx', { reduceFx: true }],
    ['noglow', { fxGlow: false }],
    ['noflash', { fxFlash: false }],
  ];
  const results = {};
  for (const [cfgName, patch] of configs) {
    console.log(`\n── settings: battle / ${cfgName} ──`);
    const run = await bootScenario(browser, 'battle', patch);
    const w = await runWindow(run, { durS: SCENARIOS.battle.dur, input: 'strafe', attack: true });
    printRec(cfgName, w.rec, w.died ? `DIED@${w.elapsedS}s` : '');
    results[cfgName] = { rec: w.rec, died: w.died, measuredS: w.elapsedS, patch };
    await run.stopInput();
    await run.ctx.close();
  }
  fs.writeFileSync(outName('settings-battle'), JSON.stringify({
    phase: 'settings', scenario: 'battle', viewport: VIEWPORT, deviceScaleFactor: DSF, results,
  }, null, 2));
}

/* ───────────────────────── main ───────────────────────── */

async function main() {
  const [phase, ...args] = process.argv.slice(2);
  if (!phase) {
    console.log('usage: perfbench.mjs fps|ops|profile|settings [scenario...]');
    process.exit(1);
  }
  const staticServer = startStatic();
  const exe = await sparticuz.executablePath();
  const browser = await chromium.launch({
    headless: true,
    executablePath: exe,
    args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required',
      '--ignore-certificate-errors', '--enable-precise-memory-info'],
    env: { ...process.env, LD_LIBRARY_PATH: '/tmp/al2023/lib:/tmp/al2023' },
  });
  try {
    if (phase === 'fps') await phaseFps(browser, args.length ? args : ['lexicon', 'battle', 'outlands', 'halls']);
    else if (phase === 'fps-extra') await phaseFps(browser, ['outlands180', 'battle90']);
    else if (phase === 'ops') await phaseOps(browser, args[0] || 'battle');
    else if (phase === 'profile') await phaseProfile(browser, args[0] || 'battle');
    else if (phase === 'settings') await phaseSettings(browser);
    else { console.error(`unknown phase ${phase}`); process.exit(1); }
  } finally {
    await browser.close().catch(() => {});
    stopStatic(staticServer);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
