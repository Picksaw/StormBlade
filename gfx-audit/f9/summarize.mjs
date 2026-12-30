#!/usr/bin/env node
// Mission F9: run the C9 comparison over the sandbox matrix pairs and write gfx-audit/f9/matrix-results.txt
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const pairs = [
  ['base-a', 'base-b', 'baseline A/B fixed60'], ['interp-a', 'interp-b', 'interp A/B fixed60'], ['base-a', 'interp-a', 'base vs interp fixed60'],
  ['rev-base', 'base-a', 'reverse order base'], ['rev-interp', 'interp-a', 'reverse order interp'],
  ['fixed144-base', 'fixed144-interp', 'fixed 144 Hz base vs interp'], ['hitch60-base', 'hitch60-interp', 'hitch60 base vs interp'],
  ['wide-base', 'wide-interp', 'wide4to34 base vs interp (drained)'], ['jit-base', 'jit-interp', 'jitter145 base vs interp'],
  ['p36-base', 'p36-interp', 'pause@36 base vs interp'], ['p35-base', 'p35-interp', 'pause@35 base vs interp'],
  ['vis-base', 'vis-interp', 'visibility change@36 base vs interp'], ['chest-base', 'chest-interp', 'chest drained base vs interp'],
  ['tr-base', 'un-base', 'traced vs untraced base (F9 gate: expect UNAVAILABLE)'], ['tr-interp', 'un-interp', 'traced vs untraced interp (expect UNAVAILABLE)'],
  ['base-a', 'p36-base', 'base vs base+pause@36 (expect FAIL)'], ['base-a', 'p35-base', 'base vs base+pause@35 (expect FAIL)'],
];
const lines = ['# F9 sandbox matrix — C9 verdicts (virtual clock, SANDBOX ONLY; not physical)', ''];
for (const [a, b, label] of pairs) {
  const out = JSON.parse(execFileSync('node', ['gfx-audit/f9/compare-f9.mjs', `gfx-audit/f9/${a}.json`, `gfx-audit/f9/${b}.json`]).toString());
  const c = out.counts || {};
  lines.push(`${label}`);
  lines.push(`  ${a} vs ${b}: C9=${out.C9} | F7=${out.f7Status} | updateCalls=${JSON.stringify(c.updateCalls)} drained=${JSON.stringify(c.drained)} simAdvanced=${JSON.stringify(c.simAdvanced)} paused=${JSON.stringify(c.paused)} events=${JSON.stringify(c.events)}`);
  if (out.earliestUpdateCall) lines.push(`  earliest differing update call: ${JSON.stringify(out.earliestUpdateCall).slice(0, 220)}`);
  if (out.earliestLogicalStep) lines.push(`  earliest differing logical step: ${JSON.stringify(out.earliestLogicalStep).slice(0, 220)}`);
  if (out.earliestEventDiff) lines.push(`  earliest event diff: ${JSON.stringify(out.earliestEventDiff).slice(0, 160)}`);
  lines.push('');
}
fs.writeFileSync('gfx-audit/f9/matrix-results.txt', lines.join('\n') + '\n');
console.log(lines.join('\n'));
