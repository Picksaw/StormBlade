// Mission F9 — per-update equivalence gate (extends the F7 identical-input gate in C9).
//
// Input: the `f9` object written by gfx-audit/physical-capture.mjs (and by f3-determinism.mjs):
//   { enabled, calls, updates: [per update() invocation], events: [blur/focus/visibilitychange/state] }
// Each update record carries: call (update-call index), harnessStep (driver step index, -1 = drained),
// drained, dt, state (at entry), paused, chest, simAdvanced (state==='playing' && no chest at entry),
// simStep (ordinal among simAdvanced calls), pre/post {shakeX/Y, trauma, camX/Y, px/py, hitStop, rng,
// draws, time, timeScale}, hookDraws (RNG draws during the driver hook), updDraws, stateAfter.
//
// Reports separately:
//   earliestUpdateCall    — first update-call index whose record differs (any field), with field
//   earliestLogicalStep   — first simulation step (simAdvanced ordinal) whose record differs, with field
//   earliestEventDiff     — first pause/visibility/state event that differs (timestamps excluded)
// Missing or disabled instrumentation => UNAVAILABLE (never PASS). Never silently passes a length mismatch.

const canon = (v) => JSON.stringify(v === undefined ? null : v);

// Flattened fields compared per update call (exact). `t`, wall time, is never compared.
export const UPDATE_FIELDS = [
  'harnessStep', 'drained', 'dt', 'state', 'paused', 'chest', 'simAdvanced', 'stateAfter',
  'pre.shakeX', 'pre.shakeY', 'pre.trauma', 'pre.camX', 'pre.camY', 'pre.px', 'pre.py', 'pre.time', 'pre.timeScale', 'pre.rng', 'pre.draws',
  'hookDraws', 'updDraws',
  'post.shakeX', 'post.shakeY', 'post.trauma', 'post.camX', 'post.camY', 'post.px', 'post.py', 'post.rng', 'post.draws',
];
// Hit-stop is written by the App loop from wall-clock time between update calls; in real-clock runs it drifts by ~1e-4 s
// without changing simulation positions or RNG (see MISSION-F9 rehearsal). Reported as informational, never gating.
export const INFO_FIELDS = ['pre.hitStop', 'post.hitStop'];
export const EVENT_FIELDS = ['type', 'call', 'logical', 'state', 'hidden', 'from', 'to'];

const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? null : v[k]), o);

// First differing field (in declaration order) plus the full list of differing fields at that record.
function firstFieldDiff(a, b, fields) {
  const all = fields.filter((k) => canon(get(a, k)) !== canon(get(b, k)));
  if (!all.length) return null;
  const k = all[0];
  return { field: k, base: get(a, k) ?? null, interp: get(b, k) ?? null, allFields: all };
}

export function compareUpdateGate(A, B) {
  const unavailable = (why) => ({ status: 'UNAVAILABLE', detail: `per-update (F9) trace unavailable: ${why}`, earliestUpdateCall: null, earliestLogicalStep: null, earliestEventDiff: null, counts: null });
  if (!A || !B) return unavailable('f9 object missing in one or both modes');
  if (!A.enabled || !B.enabled) return unavailable('tracing disabled (SB_F9_TRACE=0) in one or both modes');
  if (!Array.isArray(A.updates) || !Array.isArray(B.updates) || !A.updates.length || !B.updates.length) return unavailable('no update records in one or both modes');

  const counts = {
    updateCalls: [A.updates.length, B.updates.length],
    drained: [A.updates.filter((u) => u.drained).length, B.updates.filter((u) => u.drained).length],
    simAdvanced: [A.updates.filter((u) => u.simAdvanced).length, B.updates.filter((u) => u.simAdvanced).length],
    paused: [A.updates.filter((u) => u.paused).length, B.updates.filter((u) => u.paused).length],
    harnessOnlyCalls: [A.updates.filter((u) => !u.drained && !u.simAdvanced).length, B.updates.filter((u) => !u.drained && !u.simAdvanced).length],
    events: [(A.events || []).length, (B.events || []).length],
  };
  const problems = [];

  // 1. update-call count (logical-step vs update-call differences are reported through the counts above)
  if (counts.updateCalls[0] !== counts.updateCalls[1]) {
    problems.push(`update-call count differs: base=${counts.updateCalls[0]} interp=${counts.updateCalls[1]}`);
  }
  if (counts.drained[0] !== counts.drained[1]) problems.push(`drained update count differs: base=${counts.drained[0]} interp=${counts.drained[1]}`);
  if (counts.paused[0] !== counts.paused[1]) problems.push(`paused update count differs: base=${counts.paused[0]} interp=${counts.paused[1]}`);
  if (counts.harnessOnlyCalls[0] !== counts.harnessOnlyCalls[1]) problems.push(`harness-step-only (non-simulating) calls differ: base=${counts.harnessOnlyCalls[0]} interp=${counts.harnessOnlyCalls[1]}`);

  // 2. earliest differing update call (aligned by call index)
  let earliestUpdateCall = null;
  const n = Math.min(A.updates.length, B.updates.length);
  for (let i = 0; i < n && !earliestUpdateCall; i++) {
    const d = firstFieldDiff(A.updates[i], B.updates[i], UPDATE_FIELDS);
    if (d) earliestUpdateCall = { call: i, ...d, harnessStep: { base: A.updates[i].harnessStep, interp: B.updates[i].harnessStep } };
  }
  if (!earliestUpdateCall && A.updates.length !== B.updates.length) {
    earliestUpdateCall = { call: n, field: 'updateCallCount', base: A.updates.length > n ? 'present' : null, interp: B.updates.length > n ? 'present' : null };
  }
  if (earliestUpdateCall) problems.push(`earliest differing update call ${earliestUpdateCall.call} field ${earliestUpdateCall.field}`);

  // 3. earliest differing logical simulation step (ordinal among simulation-advancing updates)
  const simA = A.updates.filter((u) => u.simAdvanced), simB = B.updates.filter((u) => u.simAdvanced);
  let earliestLogicalStep = null;
  for (let i = 0; i < Math.min(simA.length, simB.length) && !earliestLogicalStep; i++) {
    const d = firstFieldDiff(simA[i], simB[i], UPDATE_FIELDS);
    if (d) earliestLogicalStep = { simStep: i, call: { base: simA[i].call, interp: simB[i].call }, ...d };
  }
  if (!earliestLogicalStep && simA.length !== simB.length) {
    earliestLogicalStep = { simStep: Math.min(simA.length, simB.length), field: 'simStepCount', base: simA.length, interp: simB.length };
  }
  if (earliestLogicalStep) problems.push(`earliest differing logical simulation step ${earliestLogicalStep.simStep} field ${earliestLogicalStep.field}`);

  // 4. pause / visibility / focus / state events (timestamps excluded)
  let earliestEventDiff = null;
  const EA = A.events || [], EB = B.events || [];
  for (let i = 0; i < Math.min(EA.length, EB.length) && !earliestEventDiff; i++) {
    const d = firstFieldDiff(EA[i], EB[i], EVENT_FIELDS);
    if (d) earliestEventDiff = { index: i, ...d };
  }
  if (!earliestEventDiff && EA.length !== EB.length) earliestEventDiff = { index: Math.min(EA.length, EB.length), field: 'eventCount', base: EA.length, interp: EB.length };
  if (earliestEventDiff) problems.push(`pause/visibility event differs at index ${earliestEventDiff.index} field ${earliestEventDiff.field}`);

  // 5. informational: hit-stop drift (never gates)
  let hitStopInfo = { calls: 0, comparedCalls: n, maxAbsDiff: 0, firstCall: null };
  for (let i = 0; i < n; i++) {
    for (const k of INFO_FIELDS) {
      const x = get(A.updates[i], k), y = get(B.updates[i], k);
      if (typeof x === 'number' && typeof y === 'number' && x !== y) {
        hitStopInfo.calls++; hitStopInfo.maxAbsDiff = Math.max(hitStopInfo.maxAbsDiff, Math.abs(x - y));
        if (hitStopInfo.firstCall === null) hitStopInfo.firstCall = { call: i, field: k };
      }
    }
  }
  counts.hitStopInfo = hitStopInfo;

  if (problems.length) {
    return {
      status: 'FAIL',
      detail: `INVALID (F9 per-update gate): ${problems.join('; ')}`,
      earliestUpdateCall, earliestLogicalStep, earliestEventDiff, counts,
    };
  }
  return {
    status: 'PASS',
    detail: `${A.updates.length} update calls identical in state/timing/RNG/shake/trauma/camera/player (${UPDATE_FIELDS.length} gating fields), ${simA.length} simulation steps identical, ${EA.length} pause/visibility events identical; hit-stop informational: ${hitStopInfo.calls} differing values, max |diff| ${hitStopInfo.maxAbsDiff}`,
    earliestUpdateCall: null, earliestLogicalStep: null, earliestEventDiff: null, counts,
  };
}

// Combine the F7 identical-input gate with the F9 per-update gate: FAIL dominates, then UNAVAILABLE; PASS only if both pass.
export function combineGates(f7, f9) {
  const parts = [['F7 command/layout', f7], ['F9 per-update', f9]];
  let status = 'PASS';
  if (parts.some(([, g]) => g.status === 'FAIL')) status = 'FAIL';
  else if (parts.some(([, g]) => g.status === 'UNAVAILABLE')) status = 'UNAVAILABLE';
  const detail = parts.map(([name, g]) => `${name}: ${g.status} — ${g.detail}`).join(' | ');
  return { status, detail, f7, f9, firstInputDiff: f7.firstInputDiff ?? null, firstSimDiff: f7.firstSimDiff ?? null, steps: f7.steps ?? 0, earliestUpdateCall: f9.earliestUpdateCall ?? null, earliestLogicalStep: f9.earliestLogicalStep ?? null, earliestEventDiff: f9.earliestEventDiff ?? null };
}
