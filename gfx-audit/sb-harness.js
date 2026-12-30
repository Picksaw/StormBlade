/* ============================================================================
   StormBlade rAF Performance Harness — rev2 (Phase 0/1)
   Paste into the browser console while StormBlade runs (Battle or any mode).
   Works with DevTools open or closed (F8 starts, F9 stops + prints report).

   Records, per vsync frame:
     raw frame delta (vsync interval, preserved exactly)
     total rAF callback time (input + game.update + hitStop + paint)
     hitStop value carried that frame (intentional freeze — separate)
     kill events: killMs, killEnemy body ms, sparks/chunks/texts/emitHud
     heap samples (window.gc before sample if exposed)

   Budget policy (replaces the old single 6.94 ms strict cutoff):
     nominal refresh interval = SB.start({hz}) if given, else the median of
     the recorded frame intervals (jitch-filtered).
     Tiers reported separately: 1.25x / 1.5x / 2x nominal.
     Frame intervals are RAW — no threshold overwrites the recorded values.
   "Time outside our rAF callback" (delta - js) is reported as a raw number
   only — it is NOT interpreted as "outside the game".

   Fail-loud: if game functions are missing, attach() refuses to arm.
   No global game methods are monkey-patched (instance methods only).
   ========================================================================= */
(() => {
  'use strict';
  if (window.__sbHarnessAlive) { console.warn('[SB] Harness already attached.'); return; }
  window.__sbHarnessAlive = true;

  const SB = window.__SBH = window.__SBH || {};
  window.SB = SB;
  const st = SB.state = SB.state || {
    armed: false, partial: false, recording: false, start: 0, end: 0,
    frames: [], kills: [], killWrap: null, hudWrap: null, sparkWrap: null,
    motesWrap: null, chunksWrap: null, ringWrap: null, textWrap: null,
    hurtWrap: null, boltWrap: null, spawnWrap: null,
    heap: [], rafCount: 0, spawnStack: 0, emitN: 0, wrapped: [],
    hzForced: 0, hiddenMs: 0, shardPeak: 0,
  };

  /* ---------- helpers ---------- */
  const now = () => performance.now();
  const med = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
  const fmt = (x, d = 2) => (x == null || Number.isNaN(x)) ? 'n/a' : x.toFixed(d);
  const heap = () => (performance.memory && performance.memory.usedJSHeapSize) || 0;
  const snapshot = tag => { st.heap.push({ t: tag, heap: heap(), at: now() - st.start }); };
  const wrap = (proto, name, fn, tag) => {
    const orig = proto[name];
    if (typeof orig !== 'function') { st.partial = true; console.warn('[SB] missing ' + tag); return; }
    proto[name] = function (...args) { const r = orig.apply(this, args); try { fn.apply(this, args); } catch (e) { console.warn('[SB] probe', tag, e); } return r; };
    st.wrapped.push(tag);
  };

  /* ---------- frame recording ----------------------------------------------
     Measurement model:
       - window.requestAnimationFrame is wrapped ONCE at attach (measurement
         wrapper only; game methods are never globally patched). Every rAF
         callback except our own loop is timed: sum = that dispatch's total
         callback time ("js"). Our loop re-registers last each frame, so it
         runs after the game's callback in the same dispatch.
       - frame delta = rAF timestamp difference (raw vsync interval).
       - js = summed callback time of all OTHER rAF callbacks this dispatch
         (game update + paint + input, hitStop decrement included).
     -------------------------------------------------------------------- */
  let lastT = 0, pendingJs = 0, t0Frame = 0;
  const loop = t => {
    st.rafCount++;
    if (!st.recording) { lastT = t; return; }
    const js = pendingJs; pendingJs = 0;
    if (lastT) {
      const delta = t - lastT;
      const f = {
        delta, js, at: t - t0Frame,
        hitStop: Math.max(0, (st.g && st.g.hitStop) || 0),
        hidden: document.hidden,
      };
      if (st.pendingKillAt) { f.killAt = true; st.pendingKillAt = false; }
      st.frames.push(f);
      if (st.frames.length % 60 === 0) snapshot('rec-' + st.frames.length);
      if (st.g && st.g.shards && st.g.shards.length > st.shardPeak) st.shardPeak = st.g.shards.length;
      if (document.hidden) st.hiddenMs += delta;
    } else { t0Frame = t; }
    lastT = t;
    if (st.recording) requestAnimationFrame(loop);
  };
  const armLoop = () => { lastT = 0; t0Frame = 0; pendingJs = 0; st.recording = true; st.rafCount = 0; requestAnimationFrame(loop); };

  /* ---------- tiered budget (computed at stop from RAW intervals) ---------- */
  function computeNominal() {
    if (st.hzForced > 0) return 1000 / st.hzForced;
    const d = st.frames.map(f => f.delta).filter(x => x > 0.5 && x < 100);
    if (d.length < 10) return 0;
    const first = med(d);
    const stable = d.filter(x => x >= first * 0.7 && x <= first * 1.4);
    return med(stable.length >= 10 ? stable : d);
  }

  /* ---------- classification at stop (raw preserved; tiers added) ---------- */
  function classify(nominal) {
    const b125 = 1.25 * nominal, b150 = 1.5 * nominal, b200 = 2 * nominal;
    let onTime = 0, tight = 0, over125 = 0, over150 = 0, over200 = 0;
    let killFrames = 0, freezeFrames = 0, freezeGap = 0, inCb = 0, notInCb = 0;
    const hot = [];
    for (const f of st.frames) {
      const d = f.delta, js = f.js, hs = f.hitStop;
      if (d >= b200) over200++;
      if (d >= b150) over150++;
      if (d >= b125) over125++; else onTime++;
      if (d >= b125 && d < b150) tight++;
      f.cls = d >= b125 ? 'tight' : 'on-time';
      // hitStop freeze: frame ran WITH hitStop>0, or delta gap right after a freeze
      if (hs > 0.001) { f.cls = 'hitStop-freeze'; freezeFrames++; }
      else if (f.prevHitStop > 0.001 && d < b200) { f.cls = 'hitStop-gap'; freezeGap++; }
      else if (d >= b150) { f.cls = 'STALL'; if (js > 0.3) inCb++; else notInCb++; }
      if (f.killAt) { f.cls = 'KILL-FRAME'; killFrames++; }
      if (d >= b150 && hot.length < 30) {
        hot.push({ ms: +d.toFixed(2), js: +js.toFixed(2), nonCb: +(d - js).toFixed(2), hitStop: +hs.toFixed(3), cls: f.cls, at: +(f.at / 1000).toFixed(1) });
      }
    }
    return { b125, b150, b200, onTime, tight, over125, over150, over200, killFrames, freezeFrames, freezeGap, inCb, notInCb, hot };
  }

  /* ---------- attach (fail-loud) ---------- */
  function findGame() {
    // 1) window globals
    const names = ['__sbGame', '__game', 'game', 'g', '__sb', 'app', '__stormblade', 'StormBlade'];
    for (const n of names) {
      const v = window[n];
      if (v && typeof v === 'object') {
        for (const k of ['update', 'spawnEnemy', 'killEnemy']) if (typeof v[k] === 'function') return { g: v, via: 'window.' + n };
        if (v.current && typeof v.current.spawnEnemy === 'function') return { g: v.current, via: 'window.' + n + '.current' };
        if (v.game && typeof v.game.spawnEnemy === 'function') return { g: v.game, via: 'window.' + n + '.game' };
      }
    }
    // 2) React fiber walk from canvas / body
    const roots = [];
    for (const el of [document.querySelector('canvas'), document.body]) {
      if (!el) continue;
      for (const k of Object.keys(el)) if (k.startsWith('__reactContainer') || k.startsWith('__reactFiber')) roots.push(el[k]);
    }
    const seen = new Set();
    for (const r of roots) {
      let f = r, depth = 0;
      while (f && depth++ < 500) {
        if (seen.has(f)) { f = f.return; continue; }
        seen.add(f);
        const inst = f.stateNode;
        if (inst && inst !== window && inst.game && typeof inst.game.spawnEnemy === 'function') return { g: inst.game, via: 'fiber stateNode.game' };
        for (const cont of [f.memoizedState, f.memoizedProps]) {
          let c = cont, n = 0;
          while (c && n++ < 40) {
            const v = c.memoizedState && (c.memoizedState.current || c.memoizedState);
            if (v && typeof v === 'object' && typeof v.spawnEnemy === 'function' && typeof v.update === 'function') return { g: v, via: 'fiber memoizedState' };
            c = c.next;
          }
          const p = f.memoizedProps;
          for (const pk of ['game', 'engine', 'ref']) {
            const pv = p && p[pk];
            if (pv && typeof pv === 'object' && typeof pv.spawnEnemy === 'function') return { g: pv, via: 'fiber props.' + pk };
            if (pv && pv.current && typeof pv.current.spawnEnemy === 'function') return { g: pv.current, via: 'fiber props.' + pk + '.current' };
          }
        }
        f = f.return;
      }
    }
    return null;
  }

  function attach() {
    if (st.armed) { console.warn('[SB] Already attached.'); return SB.status(); }
    const found = findGame();
    if (!found) throw new Error('[SB] FAIL-LOUD: game instance not found (no window global, no React fiber with .spawnEnemy). Nothing armed — results would be meaningless.');
    const g = found.g;
    console.log('[SB] game via ' + found.via);
    for (const m of ['update', 'spawnEnemy', 'killEnemy', 'hurtEnemy', 'emitHud']) {
      if (typeof g[m] !== 'function') throw new Error('[SB] FAIL-LOUD: game.' + m + ' missing — wrong object, nothing armed.');
    }
    st.g = g;
    // — instance-level wrappers (no prototype/global patching) —
    if (g.killEnemy && !g.killEnemy.__sb) {
      st.killWrap = g.killEnemy.bind(g);
      g.killEnemy = function (e, opts) {
        const t0 = now();
        const r = st.killWrap(e, opts);
        const t1 = now();
        const g2 = st.g;
        st.kills.push({
          at: now() - st.start, killMs: t1 - t0,
          sparks: g2.__sparks || 0, chunks: g2.__chunks || 0, texts: g2.__texts || 0,
          emit: g2.__emit || 0, shards: g2.shards ? g2.shards.length : -1,
          hitStop: g2.hitStop || 0, name: (e && e.kind) || 'e',
        });
        // tag the CURRENT rAF frame (the record is pushed by our loop AFTER the game cb)
        st.pendingKillAt = true;
        g2.__sparks = g2.__chunks = g2.__texts = g2.__emit = 0;
        return r;
      };
      g.killEnemy.__sb = true;
      st.wrapped.push('killEnemy');
    }
    const wrapEv = (name, key) => {
      if (g[name] && !g[name].__sb) {
        const orig = g[name].bind(g);
        g[name] = function (...a) { st.g[key] = (st.g[key] || 0) + 1; return orig(...a); };
        g[name].__sb = true;
        st.wrapped.push(name + '→' + key);
      } else if (!g[name]) st.partial = true;
    };
    wrapEv('spark', '__sparks'); wrapEv('motes', '__motes'); wrapEv('chunks', '__chunks');
    wrapEv('text', '__texts'); wrapEv('ring', '__rings'); wrapEv('bolt', '__bolts');
    if (g.emitHud && !g.emitHud.__sb) {
      const origHud = g.emitHud.bind(g);
      g.emitHud = function (...a) { st.emitN++; st.g.__emit = (st.g.__emit || 0) + 1; return origHud(...a); };
      g.emitHud.__sb = true; st.wrapped.push('emitHud');
    } else if (!g.emitHud) st.partial = true;
    if (g.hurtEnemy && !g.hurtEnemy.__sb) {
      const origHurt = g.hurtEnemy.bind(g);
      g.hurtEnemy = function (...a) { const t0 = now(); const r = origHurt(...a); st.kills.push({ at: now() - st.start, hurtMs: now() - t0, name: (a[0] && a[0].kind) || 'e' }); return r; };
      g.hurtEnemy.__sb = true; st.wrapped.push('hurtEnemy');
    } else if (!g.hurtEnemy) st.partial = true;
    // F8 / F9 keys (unused by the game — verified against input bindings)
    st.keyHandler = ev => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'F8') { ev.preventDefault(); SB.start({ fromKey: true }); }
      else if (ev.key === 'F9') { ev.preventDefault(); SB.stop(); }
    };
    document.addEventListener('keydown', st.keyHandler);
    // rAF measurement wrapper (one global wrap; game methods untouched)
    if (!st.rafWrapped) {
      const origRaf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => origRaf(t => {
        if (!st.recording || cb === loop) return cb(t);
        const j0 = now();
        try { cb(t); } finally { pendingJs += now() - j0; }
      });
      st.rafWrapped = true;
      st.wrapped.push('rAF-timer');
    }
    st.armed = true;
    snapshot('attach');
    console.log('[SB] ATTACH OK — wrapped: ' + st.wrapped.join(', ') + (st.partial ? ' [PARTIAL]' : '') +
      '\n[SB] F8 = start recording, F9 = stop + print report. DevTools may stay open or closed.' +
      '\n[SB] Call SB.test(), then SB.start() (or press F8).');
    return SB.status();
  }

  /* ---------- API ---------- */
  SB.attach = attach;
  SB.getGame = () => st.g;
  SB.status = () => ({
    armed: st.armed, partial: st.partial, recording: st.recording,
    frames: st.frames.length, kills: st.kills.filter(k => k.killMs != null).length,
    emitHud: st.emitN, heapSamples: st.heap.length, wrapped: st.wrapped.slice(),
    hzForced: st.hzForced || null, hiddenMs: Math.round(st.hiddenMs), shardPeak: st.shardPeak,
  });
  SB.test = () => {
    if (!st.armed) throw new Error('[SB] not attached — call SB.attach() first');
    const g = st.g;
    const idOk = g.px === g.px && typeof g.spawnEnemy === 'function' && typeof g.update === 'function';
    const liveEmit = st.emitN > 0;
    const rafOk = st.rafCount > 0 || st.recording;
    const gtOk = g.kills === (g.kills | 0);
    console.log('[SB] TEST', { identity: idOk, liveEmitHud: liveEmit, raf: rafOk, gameKills: g.kills, groundTruth: gtOk });
    if (!idOk || !gtOk) throw new Error('[SB] FAIL-LOUD: identity/ground-truth check failed');
    return true;
  };
  SB.start = opts => {
    if (!st.armed) throw new Error('[SB] not attached — call SB.attach() first');
    if (st.recording) { console.warn('[SB] already recording (F8 ignored)'); return SB.status(); }
    st.frames = []; st.kills = []; st.heap = []; st.emitN = 0; st.hiddenMs = 0; st.shardPeak = 0;
    st.hzForced = (opts && opts.hz) || 0;
    st.start = now(); st.end = 0;
    snapshot('start');
    armLoop();
    console.log('[SB] RECORDING started' + (st.hzForced ? ' (nominal forced ' + st.hzForced + ' Hz)' : ' (nominal auto from frame intervals)') + ' — press F9 or call SB.stop()');
    return SB.status();
  };
  SB.stop = () => {
    if (!st.recording) { console.warn('[SB] not recording'); return null; }
    st.recording = false; st.end = now();
    snapshot('stop');
    // compute prevHitStop for freeze-gap classification
    for (let i = 1; i < st.frames.length; i++) st.frames[i].prevHitStop = st.frames[i - 1].hitStop;
    if (st.frames[0]) st.frames[0].prevHitStop = 0;
    const nominal = computeNominal();
    st.tierFallback = !nominal;
    const C = st.class = classify(nominal || 16.67);
    st.nominal = nominal;
    const out = SB.report();
    console.log('[SB] recording stopped — ' + st.frames.length + ' frames, ' +
      st.kills.filter(k => k.killMs != null).length + ' kills');
    return out;
  };
  SB.report = () => {
    const f = st.frames, C = st.class || {};
    const d = f.map(x => x.delta), js = f.map(x => x.js);
    const nonCb = f.filter(x => x.js > 0.1).map(x => x.delta - x.js);
    const killF = st.kills.filter(k => k.killMs != null);
    const hurtF = st.kills.filter(k => k.hurtMs != null);
    const rep = {
      window: [((st.end || now()) - st.start) / 1000, 's'],
      nominalMs: st.nominal ? +st.nominal.toFixed(3) : null,
      hzEst: st.nominal ? +(1000 / st.nominal).toFixed(1) : null,
      hzForced: st.hzForced || null,
      tiersMs: (st.nominal && C.b125) ? { t125: +C.b125.toFixed(2), t150: +C.b150.toFixed(2), t200: +C.b200.toFixed(2) } : { note: 'too few frames for nominal estimate — counts used 16.67 ms fallback' },
      frames: { n: f.length, onTime: C.onTime, tight: C.tight, over125: C.over125, over150: C.over150, over200: C.over200 },
      deltaMs: { mean: +mean(d).toFixed(2), p50: +pct(d, 0.5).toFixed(2), p95: +pct(d, 0.95).toFixed(2), p99: +pct(d, 0.99).toFixed(2), max: +Math.max(...d).toFixed(2) },
      jsCallbackMs: { sum: +js.reduce((s, x) => s + x, 0).toFixed(1), mean: +mean(js).toFixed(2), p95: +pct(js, 0.95).toFixed(2), max: +Math.max(...js).toFixed(2) },
      nonCallbackMs: { note: 'delta - js, frames with js>0.1 only — RAW, not interpreted as outside-game', mean: +mean(nonCb).toFixed(2), p95: +pct(nonCb, 0.95).toFixed(2), max: +(nonCb.length ? Math.max(...nonCb) : 0).toFixed(2) },
      stalls: { atOrOver150x: C.over150, inCallback: C.inCb, notInCallback: C.notInCb },
      hitStop: { freezeFrames: C.freezeFrames, gapFrames: C.freezeGap, totalMs: +f.reduce((s, x) => s + (x.hitStop || 0), 0).toFixed(1) },
      killFrames: { n: killF.length, killMsMean: +mean(killF.map(k => k.killMs)).toFixed(2), killMsMax: +(killF.length ? Math.max(...killF.map(k => k.killMs)) : 0).toFixed(2), emitHudTotal: st.emitN },
      hurtCalls: { n: hurtF.length, hurtMsMean: +mean(hurtF.map(k => k.hurtMs)).toFixed(2), hurtMsSum: +hurtF.reduce((s, k) => s + k.hurtMs, 0).toFixed(1) },
      shards: { peakAlive: st.shardPeak, atStop: (st.g && st.g.shards && st.g.shards.length) ?? null },
      hiddenMs: Math.round(st.hiddenMs),
      heap: st.heap.slice(),
      hotOver150: C.hot || [],
      partial: st.partial,
      kills: killF.slice(0, 50).map(k => ({ t: +k.at.toFixed(0), name: k.name, killMs: +k.killMs.toFixed(2), sparks: k.sparks, chunks: k.chunks, texts: k.texts, emit: k.emit, shards: k.shards, hitStop: +k.hitStop.toFixed(3) })),
    };
    console.log('[SB] ===== REPORT =====');
    console.table(rep.frames);
    if (rep.tiersMs && rep.tiersMs.t125) console.log('[SB] tiers (ms): 1.25x=' + rep.tiersMs.t125 + ' 1.5x=' + rep.tiersMs.t150 + ' 2x=' + rep.tiersMs.t200 + ' (nominal ' + rep.nominalMs + ' ms / ' + rep.hzEst + ' Hz)');
    else if (rep.tiersMs) console.log('[SB] tiers: ' + rep.tiersMs.note);
    console.log('[SB] delta:', rep.deltaMs, '\n[SB] js-callback:', rep.jsCallbackMs, '\n[SB] non-callback (raw):', rep.nonCallbackMs.note, rep.nonCallbackMs);
    console.log('[SB] hitStop:', rep.hitStop, '\n[SB] stalls@1.5x:', rep.stalls, '\n[SB] shards:', rep.shards);
    if (rep.hotOver150.length) console.table(rep.hotOver150.slice(0, 30));
    if (killF.length) console.table(rep.kills.slice(0, 20));
    try { copy(JSON.stringify(rep)); console.log('[SB] report JSON copied to clipboard'); } catch (e) { /* no clipboard */ }
    return rep;
  };
  SB.spawnPack = (n = 3, kind = 'snapper') => {
    if (!st.armed) throw new Error('[SB] not attached');
    const g = st.g;
    // aim direction: from last mousemove vs canvas centre (fallback: toward right)
    let ax = 1, ay = 0;
    const cv = document.querySelector('canvas');
    const track = e => {
      if (!cv) return;
      const r = cv.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const l = Math.hypot(dx, dy) || 1; ax = dx / l; ay = dy / l;
    };
    for (const ev of ['mousemove', 'pointermove']) window.addEventListener(ev, track, { passive: true, capture: true });
    const created = [];
    for (let i = 0; i < n; i++) {
      const ang = Math.atan2(ay, ax) + (Math.random() - 0.5) * 0.64;
      const dist = 58 + Math.random() * 12; // inside slash reach
      const x = g.px + Math.cos(ang) * dist, y = g.py + Math.sin(ang) * dist;
      g.spawnEnemy(kind, x, y);
      const e = g.enemies[g.enemies.length - 1];
      if (e && Math.abs(e.x - x) < 1 && Math.abs(e.y - y) < 1) { e.hp = 1; created.push(e); }
    }
    console.log('[SB] spawnPack(' + n + ', ' + kind + ') → ' + created.length + ' enemies @hp=1 — attack now (aim with mouse first)');
    return created.map(e => ({ id: e.id, kind: e.kind, hp: e.hp }));
  };
  SB.help = () => console.log(`[SB] rev2 harness
  SB.attach()   find the game, wrap instance methods (fail-loud). Call once.
  SB.test()     quick identity/ground-truth checks.
  F8            start recording (or SB.start({hz:144}) to force nominal refresh)
  F9            stop + print report (or SB.stop() then SB.report())
  SB.spawnPack(n, kind)  spawn n enemies at hp=1 near the player (aim with mouse first)
  Report: raw frame deltas preserved; budgets reported at 1.25x/1.5x/2x nominal;
  js = total rAF callback time; non-callback = delta-js shown RAW (no 'outside-game' claim);
  hitStop freeze frames separated; kill events list sparks/chunks/texts/emitHud/shards.`);
  SB.budget = ms => { console.warn('[SB] SB.budget(' + ms + ') is legacy — rev2 uses tiered budgets from nominal refresh (SB.start({hz}))'); return null; };
  console.log('[SB] rev2 harness loaded — SB.help() for usage');
  // auto-attach on paste (loud failure if the game instance is not reachable yet)
  try { attach(); } catch (e) { console.error(String((e && e.message) || e)); }
})();
