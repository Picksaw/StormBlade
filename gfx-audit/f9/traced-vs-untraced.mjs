import fs from 'node:fs';
const L = (f) => JSON.parse(fs.readFileSync('gfx-audit/f9/' + f + '.json', 'utf8'));
const pairs = [['tr-base', 'un-base'], ['tr-interp', 'un-interp']];
for (const [a, b] of pairs) {
  const A = L(a), B = L(b);
  const n = Math.min(A.f8.calls.length, B.f8.calls.length);
  const fields = ['rng', 'draws', 'shakePreX', 'shakePreY', 'trauma', 'camX', 'camY', 'px', 'py', 'shakeX', 'shakeY', 'trauma2', 'camX2', 'camY2', 'px2', 'py2', 'rng2', 'draws2'];
  let d = null;
  for (let i = 0; i < n && !d; i++) for (const k of fields) if (A.f8.calls[i][k] !== B.f8.calls[i][k]) { d = { call: i, field: k, a: A.f8.calls[i][k], b: B.f8.calls[i][k] }; break; }
  const sa = A.trace.map((t) => [t.idx, t.rng, t.px, t.py, t.hp, t.kills, t.score]), sb = B.trace.map((t) => [t.idx, t.rng, t.px, t.py, t.hp, t.kills, t.score]);
  const eqSteps = JSON.stringify(sa) === JSON.stringify(sb);
  console.log(a, 'vs', b, '| update calls', n, '| first per-call diff (rng,draws,shake,trauma,camera,player):', d ? JSON.stringify(d) : 'NONE',
    '| per-step rng/px/py/hp/kills/score identical:', eqSteps, '| finalState equal:', JSON.stringify(A.finalState) === JSON.stringify(B.finalState),
    '| f9 enabled:', A.f9.enabled, B.f9.enabled, '| total draws:', A.f8.totalDraws, B.f8.totalDraws);
}
