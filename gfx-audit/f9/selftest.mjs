#!/usr/bin/env node
// Mission F9 gate self-test (no browser): negative controls must FAIL or UNAVAILABLE, never PASS.
import fs from 'node:fs';
import { compareUpdateGate, combineGates } from './update-gate.mjs';
import { compareInputGate } from '../f7/input-gate.mjs';
const L = (f) => JSON.parse(fs.readFileSync('gfx-audit/f9/' + f + '.json', 'utf8'));
const base = L('base-a'), interp = L('interp-a');
const clone = (x) => JSON.parse(JSON.stringify(x));
const results = [];
const check = (name, expectStatus, res, expectField) => {
  const ok = res.status === expectStatus && (!expectField || JSON.stringify(res).includes(expectField));
  results.push({ name, expect: expectStatus, got: res.status, pass: ok, detail: res.detail.slice(0, 160), earliestUpdateCall: res.earliestUpdateCall, earliestLogicalStep: res.earliestLogicalStep, earliestEventDiff: res.earliestEventDiff });
};
// 0. control: identical traces PASS
check('identical traced runs', 'PASS', compareUpdateGate(base.f9, interp.f9));
// 1. 1e-9 shake change in one update record
{ const b = clone(base.f9); b.updates[100].pre.shakeX += 1e-9; check('shake 1e-9 at call 100', 'FAIL', compareUpdateGate(b, interp.f9), 'pre.shakeX'); }
// 2. RNG-position change at a single call
{ const b = clone(base.f9); b.updates[50].pre.rng += 1; check('RNG position +1 at call 50', 'FAIL', compareUpdateGate(b, interp.f9), 'pre.rng'); }
// 3. drop one update record (update-call count)
{ const b = clone(base.f9); b.updates.splice(200, 1); check('one update call missing', 'FAIL', compareUpdateGate(b, interp.f9), 'update-call count'); }
// 4. pause/visibility event difference (base with pause vs without)
check('base vs base+pause@36 (state/pause)', 'FAIL', compareUpdateGate(base.f9, L('p36-base').f9), 'allFields');
// 5. visibility event missing in one mode
{ const b = clone(base.f9); b.events = [{ type: 'blur', call: 3, logical: 3, state: 'paused', hidden: false }]; check('event list differs', 'FAIL', compareUpdateGate(b, interp.f9), 'event'); }
// 5b. hit-stop drift alone is informational (must PASS, drift reported); position change still FAILS
{ const b = clone(base.f9); b.updates[70].pre.hitStop += 1e-4; const r2 = compareUpdateGate(b, interp.f9);
  results.push({ name: 'hit-stop drift only -> PASS with info', expect: 'PASS', got: r2.status, pass: r2.status === 'PASS' && r2.counts.hitStopInfo.calls === 1, detail: r2.detail.slice(0, 160) }); }
{ const b = clone(base.f9); b.updates[70].pre.px += 1e-9; check('px 1e-9 at call 70', 'FAIL', compareUpdateGate(b, interp.f9), 'pre.px'); }
// 6. missing / disabled instrumentation must be UNAVAILABLE
check('f9 missing in one mode', 'UNAVAILABLE', compareUpdateGate(undefined, interp.f9));
check('f9 disabled (SB_F9_TRACE=0)', 'UNAVAILABLE', compareUpdateGate(L('un-base').f9, interp.f9));
check('empty update trace', 'UNAVAILABLE', compareUpdateGate({ enabled: true, updates: [], events: [] }, interp.f9));
// 7. F7 command gate still active inside C9: altered mouseX in one command record => combined FAIL
{ const b = clone(base); b.stress.commandTrace[60].mouseX += 1e-6;
  const f7 = compareInputGate(b.stress.commandTrace, interp.stress.commandTrace), f9 = compareUpdateGate(base.f9, interp.f9);
  const c9 = combineGates(f7, f9); results.push({ name: 'F7 mouseX +1e-6 inside combined C9', expect: 'FAIL', got: c9.status, pass: c9.status === 'FAIL', detail: c9.detail.slice(0, 160) }); }
// 8. combined: one side UNAVAILABLE and other FAIL => FAIL; UNAVAILABLE beats PASS
{ const f7 = compareInputGate(base.stress.commandTrace, interp.stress.commandTrace), f9u = compareUpdateGate(undefined, interp.f9);
  const c9 = combineGates(f7, f9u); results.push({ name: 'F7 PASS + F9 missing => combined', expect: 'UNAVAILABLE', got: c9.status, pass: c9.status === 'UNAVAILABLE', detail: c9.detail.slice(0, 120) }); }
const all = results.every((r) => r.pass);
for (const r of results) console.log((r.pass ? 'OK  ' : 'BAD ') + r.name + ' -> ' + r.got + ' (expected ' + r.expect + ')' + (r.earliestUpdateCall ? ' earliestCall=' + JSON.stringify(r.earliestUpdateCall).slice(0, 140) : '') + (r.earliestLogicalStep ? ' earliestSim=' + JSON.stringify(r.earliestLogicalStep).slice(0, 120) : '') + (r.earliestEventDiff ? ' earliestEvent=' + JSON.stringify(r.earliestEventDiff).slice(0, 120) : ''));
console.log(all ? 'SELFTEST PASS (all negative controls rejected)' : 'SELFTEST FAILED');
process.exit(all ? 0 : 1);
