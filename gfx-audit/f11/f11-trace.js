// Mission F11 — page-side attribution trace (installed by gfx-audit/f3-determinism.mjs and
// gfx-audit/physical-capture.mjs). Instrumentation only: every wrapper forwards its arguments and
// return value unchanged, reads state, and records. It draws no RNG, schedules nothing, and never
// writes game state. Stack capture is limited to draws made OUTSIDE update().
//
// Records:
//   latches  — every false->true transition of primaryQueued / secondaryQueued / portalQueued:
//              id, key, source (harness | keyboard | pointer | touch | unknown), appFrame, update call, logical step, state snapshot.
//   consumes — every consumePrimary/Secondary/Portal that returned true, linked to the latch id it consumed.
//   events   — blink, slash, tryPortalInteract, recallSword, throwSword, bolt, reset, chooseChest, revive:
//              pre/post state, blade-to-player distance, bolt segment count, draws before/after, early-return reason.
//   draws    — every shared Math.random draw made outside update(): draw counter, RNG state before/after,
//              action context (innermost wrapped method), update call, logical step, caller stack.
(() => {
  if (window.__f11) return 'already';
  const g = SB.getGame();
  const inp = window.__sbInput;
  if (!g || !inp) return 'no-game-or-input';
  const F = (window.__f11 = {
    draws: [], events: [], latches: [], consumes: [], open: { primaryQueued: [], secondaryQueued: [], portalQueued: [] },
    drawsOutside: 0, drawsInside: 0, dropped: 0, seq: 0, call: -1, inUpd: false, ctx: null, appFrame: 0, lastSrc: 'unknown', latchN: 0,
  });
  const CAP = 4000;
  const snap = () => {
    const sw = g.sw;
    return {
      state: g.state, chest: !!g.chestPick, logical: (window.__cap && window.__cap.logicalIdx) ?? null, // null when no logical counter (physical capture)
      sw: sw && sw.state, swX: sw && sw.x, swY: sw && sw.y, px: g.px, py: g.py,
      dist: sw ? Math.hypot(sw.x - g.px, sw.y - g.py) : null,
      blinkCd: g.blinkCd, blinkFreeT: g.blinkFreeT, blinkLockout: g.blinkLockout, hitStop: g.hitStop,
    };
  };
  const rngNow = () => (window.__rngGet ? window.__rngGet() : null);
  const drawsNow = () => (window.__rngDraws ? window.__rngDraws() : null);

  // 1. draws outside update(): pass-through to the seeded Math.random, one call, same value.
  const prevRandom = Math.random;
  Math.random = function () {
    if (F.inUpd) { F.drawsInside++; return prevRandom(); }
    F.drawsOutside++;
    const rb = rngNow();
    const v = prevRandom();
    if (F.draws.length < CAP) {
      const stack = String(new Error().stack || '').split('\n').slice(2, 9).map((s) => s.trim()).join(' | ');
      F.draws.push({ i: F.drawsOutside, draw: drawsNow(), ctx: F.ctx, appFrame: F.appFrame, call: F.call, logical: snap().logical, rngBefore: rb, rngAfter: rngNow(), stack });
    } else F.dropped++;
    return v;
  };

  // 2. update call index (outer wrapper: F9/F8 wrappers stay inside and unchanged).
  const origUpdate = g.update;
  g.update = function (...a) {
    const prevIn = F.inUpd;
    F.call++;
    F.inUpd = true;
    try { return origUpdate.apply(this, a); } finally { F.inUpd = prevIn; }
  };

  // 3. event records for the relevant actions (pass-through).
  const WRAP = ['blink', 'slash', 'tryPortalInteract', 'recallSword', 'throwSword', 'bolt', 'reset', 'chooseChest', 'revive'];
  for (const name of WRAP) {
    const orig = g[name];
    if (typeof orig !== 'function') continue;
    g[name] = function (...a) {
      const prevCtx = F.ctx;
      const seq = ++F.seq;
      const pre = snap();
      const d0 = drawsNow();
      const out0 = F.drawsOutside;
      F.ctx = name;
      let ok = true;
      try { return orig.apply(this, a); } catch (e) { ok = false; throw e; } finally {
        F.ctx = prevCtx;
        if (F.events.length < CAP) {
          const post = snap();
          const ev = { seq, type: name, call: F.call, inUpd: F.inUpd, appFrame: F.appFrame, pre, post, drawsBefore: d0, drawsAfter: drawsNow(), drawsOutside: F.drawsOutside - out0, ok };
          if (name === 'blink') ev.earlyReason = pre.chest ? 'chestPick' : pre.blinkLockout > 0 ? 'blinkLockout' : null;
          if (name === 'bolt') {
            const dd = Math.hypot(a[2] - a[0], a[3] - a[1]);
            ev.bolt = { dist: dd, segs: Math.max(3, Math.min(16, Math.floor(dd / 26) + 2)) };
          }
          ev.changed = JSON.stringify({ s: pre.sw, x: pre.swX, y: pre.swY, px: pre.px, py: pre.py, cd: pre.blinkCd }) !== JSON.stringify({ s: post.sw, x: post.swX, y: post.swY, px: post.px, py: post.py, cd: post.blinkCd });
          F.events.push(ev);
        }
      }
    };
  }

  // 4. latch creation (false->true transitions of the App's input latches). Accessor keeps the value semantics.
  for (const key of ['primaryQueued', 'secondaryQueued', 'portalQueued']) {
    if (!(key in inp)) continue;
    let val = inp[key];
    Object.defineProperty(inp, key, {
      configurable: true, enumerable: true,
      get() { return val; },
      set(v) {
        const was = val;
        val = v;
        if (v && !was) {
          const src = window.__f11Src || F.lastSrc;
          window.__f11Src = null;
          const id = ++F.latchN;
          F.latches.push({ id, key, src, appFrame: F.appFrame, call: F.call, inUpd: F.inUpd, t: performance.now(), pre: snap() });
          F.open[key].push(id);
        }
      },
    });
  }
  // latch source from the most recent real input event (passive capture listeners; no effect on handlers)
  for (const ev of ['keydown', 'pointerdown', 'touchstart']) {
    window.addEventListener(ev, () => { F.lastSrc = ev === 'keydown' ? 'keyboard' : ev === 'pointerdown' ? 'pointer' : 'touch'; }, { capture: true, passive: true });
  }

  // 5. latch consumption (App frame loop calls consumePrimary once per playing frame).
  const wrapC = (name, key) => {
    const o = inp[name];
    if (typeof o !== 'function') return;
    inp[name] = function (...a) {
      if (key === 'primaryQueued') F.appFrame++;
      const r = o.apply(this, a);
      if (r && F.consumes.length < CAP) {
        const latchId = F.open[key].length ? F.open[key].shift() : null;
        F.consumes.push({ key, latchId, appFrame: F.appFrame, call: F.call, inUpd: F.inUpd, t: performance.now(), pre: snap() });
      }
      return r;
    };
  };
  wrapC('consumePrimary', 'primaryQueued');
  wrapC('consumeSecondary', 'secondaryQueued');
  wrapC('consumePortal', 'portalQueued');
  return 'ok';
})();
