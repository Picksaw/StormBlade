// Mission F3 comparison: first differing sim step (post-update trace) per run pair.
import fs from 'node:fs';
const load = (f) => JSON.parse(fs.readFileSync(`gfx-audit/f3/${f}.json`, 'utf8'));
const FIELDS = ['px','py','pvx','pvy','swS','swX','swY','swVX','swVY','hp','kills','score','nEn','enHpSum','bossHp','nOrb','nSide','credits','hitStop','timeScale','rng','time'];
export function firstDiff(a, b) {
  const n = Math.min(a.trace.length, b.trace.length);
  for (let i = 0; i < n; i++) {
    const ta = a.trace[i], tb = b.trace[i];
    for (const k of FIELDS) if (JSON.stringify(ta[k]) !== JSON.stringify(tb[k])) return { step: ta.idx, field: k, a: ta[k], b: tb[k], prev: a.trace[i-1] ? { px: a.trace[i-1].px, py: a.trace[i-1].py } : null };
  }
  if (a.trace.length !== b.trace.length) return { step: n, field: 'traceLength', a: a.trace.length, b: b.trace.length };
  return null;
}
export function cpDiff(a, b) {
  const n = Math.min(a.cps.length, b.cps.length);
  for (let i = 0; i < n; i++) {
    const x = a.cps[i], y = b.cps[i];
    const keys = Object.keys(x).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
    if (keys.length) return { cp: i, step: x.step, keys };
  }
  return null;
}
export const chestSig = (r) => r.chestEvents.map((e) => ({ step: e.step, options: e.options, choiceId: e.choiceId }));
if (import.meta.url === `file://${process.argv[1]}`) {
  const pairs = process.argv.slice(2).length ? process.argv.slice(2) : [];
  for (const p of pairs) {
    const [x, y] = p.split('|');
    const a = load(x), b = load(y);
    const d = firstDiff(a, b);
    console.log(`${x} vs ${y}: traceSteps=${a.trace.length}/${b.trace.length} firstDiff=${d ? JSON.stringify(d) : 'NONE'} cpDiff=${JSON.stringify(cpDiff(a, b))} chests=${JSON.stringify(chestSig(a).map(c=>c.step))}|${JSON.stringify(chestSig(b).map(c=>c.step))} finalEq=${JSON.stringify(a.finalState) === JSON.stringify(b.finalState)}`);
  }
}
