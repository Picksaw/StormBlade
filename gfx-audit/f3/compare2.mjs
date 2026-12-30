// Mission F3: full-trace comparison (all gameplay fields, hitStop reported separately).
import fs from 'node:fs';
const load = (f) => JSON.parse(fs.readFileSync(`gfx-audit/f3/${f}.json`, 'utf8'));
const GAME = ['px','py','pvx','pvy','swS','swX','swY','swVX','swVY','hp','kills','score','nEn','enHpSum','bossHp','nOrb','nSide','credits','timeScale','rng','orbXY'];
function diff(a, b, fields) {
  const n = Math.min(a.trace.length, b.trace.length);
  for (let i = 0; i < n; i++) for (const k of fields) if (JSON.stringify(a.trace[i][k]) !== JSON.stringify(b.trace[i][k])) return { step: a.trace[i].idx, field: k, a: a.trace[i][k], b: b.trace[i][k] };
  return a.trace.length === b.trace.length ? null : { step: n, field: 'len' };
}
const pairs = process.argv.slice(2);
for (const p of pairs) {
  const [x, y] = p.split('|');
  const a = load(x), b = load(y);
  const g = diff(a, b, GAME);
  const h = diff(a, b, ['hitStop']);
  const cp = (() => { for (let i = 0; i < Math.min(a.cps.length, b.cps.length); i++) { const k = Object.keys(a.cps[i]).filter((q) => JSON.stringify(a.cps[i][q]) !== JSON.stringify(b.cps[i][q])); if (k.length) return { cp: i, keys: k }; } return null; })();
  const chest = (r) => JSON.stringify(r.chestEvents.map((e) => [e.step, e.options, e.choiceId]));
  console.log(`${x} vs ${y}\n   gameplayFirstDiff=${g ? JSON.stringify(g) : 'NONE'} | hitStopFirstDiff=${h ? 'step' + h.step : 'NONE'} | checkpointsDiff=${JSON.stringify(cp)} | chestOptions+picks equal=${chest(a) === chest(b)} | finalEqual=${JSON.stringify(a.finalState) === JSON.stringify(b.finalState)}`);
}
