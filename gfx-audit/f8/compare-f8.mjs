#!/usr/bin/env node
// Mission F8 — offline comparator for f3-determinism.mjs runs with SB_F8=1.
// Usage: node gfx-audit/f8/compare-f8.mjs A.json B.json
// Reports (MEASURED from the trace, sandbox only):
//  - update-call counts (logical vs unlogged) and draws made outside update()
//  - the EARLIEST update call where any pre-update or post-update state differs
//    (RNG position, shake, trauma, camera, player, hit-stop, chest, dt, state)
//  - the earliest LOGICAL step whose pre-update shake differs (what the driver/renderer sees)
import fs from 'node:fs';

const [fa, fb] = process.argv.slice(2);
if (!fa || !fb) { console.error('usage: compare-f8.mjs A.json B.json'); process.exit(2); }
const A = JSON.parse(fs.readFileSync(fa, 'utf8'));
const B = JSON.parse(fs.readFileSync(fb, 'utf8'));
if (!A.f8 || !B.f8) { console.error('inputs need an SB_F8=1 trace (f8 key missing)'); process.exit(2); }

const PRE = ['dt', 'rng', 'draws', 'shakePreX', 'shakePreY', 'trauma', 'camX', 'camY', 'px', 'py', 'hitStop', 'timeScale', 'chest', 'state'];
const POST = ['shakeX', 'shakeY', 'trauma2', 'camX2', 'camY2', 'px2', 'py2', 'hitStop2', 'rng2', 'draws2'];

function summary(name, R) {
  const calls = R.f8.calls;
  const logical = calls.filter((c) => c.logicalAfter - c.logicalBefore === 1).length;
  const unlogged = calls.length - logical;
  const chestCalls = calls.filter((c) => c.chest).length;
  return `${name}: updateCalls=${calls.length} logicalSteps=${logical} unloggedCalls=${unlogged} (chestOpenCalls=${chestCalls}) drawsOutsideUpdate=${R.f8.outsideDraws} totalDraws=${R.f8.totalDraws} stepsRecorded=${R.simSteps}`;
}

function firstDiff(ca, cb, fields) {
  const n = Math.min(ca.length, cb.length);
  for (let i = 0; i < n; i++) {
    for (const k of fields) {
      if (ca[i][k] !== cb[i][k]) return { call: i, field: k, a: ca[i][k], b: cb[i][k], logicalA: ca[i].logicalBefore, logicalB: cb[i].logicalBefore };
    }
  }
  if (ca.length !== cb.length) return { call: n, field: 'callCount', a: ca.length, b: cb.length };
  return null;
}

const ca = A.f8.calls, cb = B.f8.calls;
console.log(summary('A ' + (A.mode + '/' + A.pattern), A));
console.log(summary('B ' + (B.mode + '/' + B.pattern), B));
const dAny = firstDiff(ca, cb, [...PRE, ...POST]);
console.log('earliest update-call divergence (any state):', dAny ? JSON.stringify(dAny) : 'NONE');
const dRng = firstDiff(ca, cb, ['rng', 'draws']);
console.log('earliest RNG-position divergence (pre-update):', dRng ? JSON.stringify(dRng) : 'NONE');
const dShake = firstDiff(ca.filter((c) => c.logicalAfter - c.logicalBefore === 1), cb.filter((c) => c.logicalAfter - c.logicalBefore === 1), ['shakePreX', 'shakePreY']);
console.log('earliest LOGICAL-step shake divergence (pre-update):', dShake ? JSON.stringify(dShake) : 'NONE');
const dSim = firstDiff(ca.filter((c) => c.logicalAfter - c.logicalBefore === 1), cb.filter((c) => c.logicalAfter - c.logicalBefore === 1), ['px', 'py']);
console.log('earliest LOGICAL-step px/py divergence:', dSim ? JSON.stringify(dSim) : 'NONE');
