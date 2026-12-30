// F7 comparator: input gate (commands + layout) and first simulation divergence between two run JSONs.
// usage: node gfx-audit/f7/compare-f7.mjs <a.json> <b.json>
import fs from 'node:fs';
import { compareInputGate } from './input-gate.mjs';

const GAME = ['px', 'py', 'pvx', 'pvy', 'swS', 'swX', 'swY', 'swVX', 'swVY', 'hp', 'kills', 'score', 'nEn', 'enHpSum', 'bossHp', 'nOrb', 'nSide', 'credits', 'timeScale', 'rng', 'orbXY'];
const [, , fa, fb] = process.argv;
if (!fa || !fb) { console.error('usage: compare-f7.mjs a.json b.json'); process.exit(2); }
const A = JSON.parse(fs.readFileSync(fa, 'utf8')), B = JSON.parse(fs.readFileSync(fb, 'utf8'));
const gate = compareInputGate(A.stress?.commandTrace, B.stress?.commandTrace);
// first simulation divergence (trace field, by logical step; hitStop excluded, reported separately)
let simDiv = null;
const ta = A.trace || [], tb = B.trace || [];
for (let i = 0; i < Math.min(ta.length, tb.length) && !simDiv; i++) {
  for (const k of GAME) {
    const x = JSON.stringify(ta[i][k] ?? null), y = JSON.stringify(tb[i][k] ?? null);
    if (x !== y) { simDiv = { step: ta[i].idx, field: k, a: ta[i][k] ?? null, b: tb[i][k] ?? null }; break; }
  }
}
const out = {
  a: fa, b: fb,
  inputGate: gate.status,
  inputGateDetail: gate.detail,
  firstInputDiff: gate.firstInputDiff,
  firstSimDivergence: simDiv,
  checkpointsLen: [(A.cps || A.stress?.checkpoints || []).length, (B.cps || B.stress?.checkpoints || []).length],
  chests: [A.automation?.chestEventCount ?? A.chestEvents?.length ?? null, B.automation?.chestEventCount ?? B.chestEvents?.length ?? null],
};
console.log(JSON.stringify(out, null, 2));
