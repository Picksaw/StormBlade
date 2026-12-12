/* Boss foundation verification — bundles the real engine + bosses data with
 * esbuild and runs headless assertions against them (same approach as
 * verify-phase3, no browser needed).
 *
 *   npm run verify:bosses
 *
 * Covers the Stage B contract:
 *   1. mechanic ↔ wave determinism (incl. the post-250 cycle)
 *   2. appearance determinism, cross-run variation, cosmetic-only shape
 *   3. sub-linear boss HP model + hit-count bands per weapon tier
 *   4. protected sequences: every damage source rejected, no kills
 *   5. rage fires exactly once, returns to normal AI with pressure
 *   6. boss warning banner on every 5th wave
 */
import assert from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

/* ---------- browser API stubs (engine is canvas-free) ---------- */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
globalThis.window = globalThis.window || {};
globalThis.fetch = async () => { throw new TypeError('network down'); };

const outDir = mkdtempSync(path.join(tmpdir(), 'sb-verify-boss-'));
await build({
  entryPoints: ['src/game/engine.ts', 'src/game/bosses.ts', 'src/game/i18n.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  logLevel: 'error',
});
const eng = await import(path.join(outDir, 'engine.mjs'));
const bosses = await import(path.join(outDir, 'bosses.mjs'));
const { STR } = await import(path.join(outDir, 'i18n.mjs'));

let passed = 0;
const t = (name, fn) => {
  try {
    fn();
    passed++;
    console.log('  PASS', name);
  } catch (e) {
    console.error('  FAIL', name, '→', e.message);
    process.exitCode = 1;
  }
};

/** Minimal input duck-type — engine.update only reads these fields. */
const fakeInput = () => ({
  usingMouse: false,
  hasAim: false,
  mouseX: 0,
  mouseY: 0,
  moveX: 0,
  moveY: 0,
  aimX: 1,
  aimY: 0,
  isTouch: false,
  keys: new Set(),
  aim: { active: false, mag: 0, dx: 0, dy: 0 },
  move: { active: false, mag: 0, dx: 0, dy: 0 },
  consumePrimary: () => false,
  consumeSecondary: () => false,
});

const freshGame = () => {
  const g = new eng.Game();
  g.mode = 'battle';
  g.reset();
  // freeze wave flow so tests control spawning
  g.intermission = 1e9;
  g.queue.length = 0;
  g.enemies.length = 0;
  g.projs.length = 0;
  g.hp = 1e6; // never die mid-simulation
  return g;
};

const spawnBoss = (g, wave = 5) => {
  g.wave = wave;
  g.spawnEnemy('boss_warden', 120, 120);
  return g.enemies[g.enemies.length - 1];
};

/* ───────────────────────── 1. mechanics ───────────────────────── */
console.log('mechanicForWave:');
t('wave 5 → heavy_strike (Stage C showcase)', () => {
  assert.strictEqual(bosses.mechanicForWave(5).id, 'heavy_strike');
});
t('wave 25 → counter_stance (Stage C showcase)', () => {
  assert.strictEqual(bosses.mechanicForWave(25).id, 'counter_stance');
});
t('wave 55 → teleport_behind (showcase)', () => {
  assert.strictEqual(bosses.mechanicForWave(55).id, 'teleport_behind');
});
t('wave 250 → final_boss', () => {
  assert.strictEqual(bosses.mechanicForWave(250).id, 'final_boss');
});
t('cycles after 250: wave 255 → mechanic 1 again', () => {
  assert.strictEqual(bosses.mechanicForWave(255).id, 'heavy_strike');
  assert.strictEqual(bosses.mechanicForWave(260).id, 'double_slash');
  assert.strictEqual(bosses.mechanicForWave(300).id, bosses.mechanicForWave(50).id);
});
t('waves 5..250 are deterministic and cover 50 unique mechanics', () => {
  const seen = new Set();
  for (let w = 5; w <= 250; w += 5) {
    const a = bosses.mechanicForWave(w);
    const b = bosses.mechanicForWave(w);
    assert.strictEqual(a.id, b.id, `wave ${w} unstable`);
    assert.strictEqual(a.wave, w);
    seen.add(a.id);
  }
  assert.strictEqual(seen.size, 50);
});

/* ───────────────────────── 2. appearance ───────────────────────── */
console.log('appearanceFor:');
const APP_KEYS = ['accent', 'body', 'eye', 'glow', 'glyph', 'glyphColor', 'ornament', 'trim'].sort();
t('same (runSeed, wave) → identical appearance', () => {
  const a = bosses.appearanceFor(123456789, 55);
  const b = bosses.appearanceFor(123456789, 55);
  assert.deepStrictEqual(a, b);
});
t('different runs → different appearance on the same wave', () => {
  const a = bosses.appearanceFor(123456789, 55);
  const b = bosses.appearanceFor(987654321, 55);
  const c = bosses.appearanceFor(246813579, 5);
  const d = bosses.appearanceFor(135792468, 5);
  assert.notDeepStrictEqual(a, b, 'wave 55 looks identical across runs');
  assert.notDeepStrictEqual(c, d, 'wave 5 looks identical across runs');
});
t('appearance is cosmetic-only (fixed key set, no stats)', () => {
  const app = bosses.appearanceFor(42, 105);
  assert.deepStrictEqual(Object.keys(app).sort(), APP_KEYS);
  assert.ok(Number.isInteger(app.body) && app.body >= 0 && app.body <= 4);
  assert.ok(Number.isInteger(app.ornament) && app.ornament >= 0 && app.ornament <= 3);
  assert.ok(Number.isInteger(app.glyph) && app.glyph >= 0 && app.glyph <= 2);
  for (const k of ['accent', 'glow', 'eye', 'trim', 'glyphColor']) {
    assert.match(app[k], /^#[0-9a-f]{6}$/i, `${k} not a hex color`);
  }
});

/* ───────────────────────── 3. HP model ───────────────────────── */
console.log('boss HP model (BOSS_HP_EXP):');
t('spawn HP = round(base × swordDmg^0.6) at wave 5', () => {
  assert.strictEqual(bosses.BOSS_HP_EXP, 0.6);
  for (const dmg of [1, 2.5, 5.25]) {
    const g = freshGame();
    g.swordPower = { dmg, blinkCd: 1, slashCd: 1 };
    const b = spawnBoss(g, 5);
    assert.strictEqual(b.hp, Math.round(45 * Math.pow(dmg, 0.6)), `sword ${dmg}×`);
    assert.strictEqual(b.mech, 'heavy_strike');
    assert.ok(b.app, 'appearance assigned at spawn');
  }
});
t('hit-count bands: basic weapon stays hard, legendary kills ~2× faster', () => {
  const hits = [];
  for (const dmg of [1, 2.5, 5.25]) {
    const g = freshGame();
    g.swordPower = { dmg, blinkCd: 1, slashCd: 1 };
    const b = spawnBoss(g, 5);
    const slashDmg = 2 * dmg; // slash base 2× weapon damage, no might
    hits.push(Math.ceil(b.hp / slashDmg));
  }
  const [basic, mid, legendary] = hits;
  console.log(`    hits to kill (warden, wave 5): ${basic} / ${mid} / ${legendary}`);
  assert.ok(basic >= 18 && basic <= 32, `basic hits ${basic} outside 18–32`);
  assert.ok(legendary <= Math.floor(basic * 0.65), `legendary ${legendary} not meaningfully faster than basic ${basic}`);
  assert.ok(legendary >= 6, `legendary ${legendary} trivializes the fight`);
});

/* ─────────────────── 4. protected sequences ─────────────────── */
console.log('protected sequences (invulnT):');
t('hurtEnemy is rejected while protected', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.invulnT = 1;
  const hp0 = b.hp;
  g.hurtEnemy(b, 9999, 500, 500, 300, true);
  assert.strictEqual(b.hp, hp0, 'damage leaked through protection');
});
t('DoT ticks are rejected while protected', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.poisonT = 10;
  b.poisonDmg = 5;
  b.invulnT = 1;
  const hp0 = b.hp;
  g.update(0.6, fakeInput());
  assert.strictEqual(b.hp, hp0, 'poison tick leaked through protection');
  b.invulnT = 0;
  g.update(0.6, fakeInput());
  assert.ok(b.hp < hp0, 'poison did not resume after protection ended');
});
t('boss cannot be killed during a protected sequence', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  const kills0 = g.bossKills;
  b.hp = 1;
  b.invulnT = 2;
  g.hurtEnemy(b, 999, 500, 500, 0, true);
  g.update(0.5, fakeInput()); // includes aura/DoT paths
  assert.ok(b.hp > 0, 'protected boss died');
  assert.strictEqual(g.bossKills, kills0, 'kill counted while protected');
  assert.ok(g.enemies.includes(b), 'boss removed while protected');
});
t('status effects cannot be applied while protected', () => {
  const g = freshGame();
  g.swordPower = { dmg: 1, blinkCd: 1, slashCd: 1, element: 'frost', freeze: 2 };
  const b = spawnBoss(g, 5);
  b.invulnT = 1;
  g.hurtEnemy(b, 5, 500, 500, 0);
  assert.ok(!b.frozenT, 'frost applied to protected boss');
  assert.ok(!b.chillT, 'chill applied to protected boss');
});
t('normal damage works once protection expires', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.invulnT = 0.05;
  for (let i = 0; i < 5; i++) g.update(1 / 60, fakeInput()); // let it decay to 0
  assert.strictEqual(b.invulnT, 0, 'invulnT did not decay');
  const hp0 = b.hp;
  g.hurtEnemy(b, 5, 500, 500, 0);
  assert.ok(b.hp < hp0, 'damage ignored after protection');
});

/* ───────────────────────── 5. rage ───────────────────────── */
console.log('rage phase:');
t('rage fires exactly once, then normal AI + lasting pressure', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  const spawnSpeed = b.speed;
  b.hp = Math.floor(b.maxHp * 0.4);
  let edges = 0;
  let prev = !!b.rage;
  for (let i = 0; i < 60 * 16; i++) {
    g.update(1 / 60, fakeInput());
    if (b.hp <= 0) break;
    const now = !!b.rage;
    if (now && !prev) edges++;
    prev = now;
  }
  assert.strictEqual(edges, 1, `rage triggered ${edges}× (expected once)`);
  assert.strictEqual(b.rageDone, true);
  assert.strictEqual(b.rage, false, 'still raging after phase ended');
  assert.ok(b.speed > spawnSpeed * 1.14, `no enrage pressure (${b.speed} vs ${spawnSpeed})`);
  assert.notStrictEqual(b.state, undefined);
  assert.ok(['chase', 'wind', 'dash', 'rest'].includes(b.state), `stuck in state ${b.state}`);
});

/* ───────────────────────── 6. banner ───────────────────────── */
console.log('boss warning banner:');
t('every 5th wave shows the boss alert (wave 5 included)', () => {
  const g = freshGame();
  g.wave = 4;
  g.queue.length = 0;
  g.startWave();
  assert.strictEqual(g.wave, 5);
  assert.strictEqual(g.waveBannerText, `${STR.en.bossAlert} — ${STR.en.waveLabel} 5`);
});

/* ───────────────────── 7. Stage C showcase mechanics ───────────────────── */
console.log('stage C mechanics:');
const hd = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

t('heavy strike: zone locks the player, delays, then hits — wind is a damage window', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  assert.strictEqual(b.mech, 'heavy_strike');
  let frames = 0;
  while (g.zones.length === 0 && frames++ < 60 * 8) g.update(1 / 60, fakeInput());
  assert.ok(g.zones.length > 0, 'no danger zone appeared');
  const z = g.zones[0];
  assert.strictEqual(z.kind, 'slam');
  assert.ok(z.dur > 0.8, 'telegraph too short to react to');
  assert.ok(hd(z.x, z.y, g.px, g.py) < 1, 'zone did not lock onto the player');
  assert.strictEqual(z.dmg, b.dmg, 'zone damage not tied to boss damage');
  // during the wind-up the boss is freely hittable (the punish window)
  const bhp = b.hp;
  g.hurtEnemy(b, 5, 0, 0, 0);
  assert.ok(b.hp < bhp, 'wind-up was not a damage window');
  // standing in it: no early damage, then it fires
  const hp0 = g.hp;
  for (let i = 0; i < 10; i++) g.update(1 / 60, fakeInput());
  assert.strictEqual(g.hp, hp0, 'zone damaged before its delay elapsed');
  frames = 0;
  while (g.zones.length > 0 && frames++ < 60 * 8) g.update(1 / 60, fakeInput());
  assert.ok(g.hp < hp0, 'standing in the zone took no damage');
  assert.ok([0, 1, 2].includes(b.mechPhase), `boss stuck in phase ${b.mechPhase}`);
});

t('counter stance: guard rejects hits and answers with a counter-punish', () => {
  const g = freshGame();
  const b = spawnBoss(g, 25);
  assert.strictEqual(b.mech, 'counter_stance');
  assert.strictEqual(b.mechPhase ?? -1, 0, 'must open in guard');
  assert.ok((b.invulnT ?? 0) > 0, 'guard not armed at spawn');
  const hp0 = b.hp;
  const projs0 = g.projs.length;
  g.hurtEnemy(b, 50, 500, 500, 0);
  assert.strictEqual(b.hp, hp0, 'guard did not reject the hit');
  assert.ok(g.projs.length > projs0, 'no counter-punish projectiles fired');
});

t('counter stance: opening phase allows damage', () => {
  const g = freshGame();
  const b = spawnBoss(g, 25);
  b.mechPhase = 1;
  b.invulnT = 0;
  const hp0 = b.hp;
  g.hurtEnemy(b, 50, 500, 500, 0);
  assert.ok(b.hp < hp0, 'opening did not allow damage');
});

t('teleport: reappears behind the player with a locked strike lane', () => {
  const g = freshGame();
  const b = spawnBoss(g, 55);
  assert.strictEqual(b.mech, 'teleport_behind');
  assert.strictEqual(g.aimX, 0);
  assert.strictEqual(g.aimY, -1); // facing "up" — behind = below
  let frames = 0;
  while ((b.mechPhase ?? 0) !== 2 && frames++ < 60 * 12) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechPhase, 2, `never reached the warning phase (phase ${b.mechPhase})`);
  assert.strictEqual(b.hidden, false, 'still hidden during the warning');
  // behind the player: opposite the aim direction
  const behindDot = (b.x - g.px) * g.aimX + (b.y - g.py) * g.aimY;
  assert.ok(behindDot < -80, `not behind the player (dot ${behindDot})`);
  const d = hd(b.x, b.y, g.px, g.py);
  assert.ok(d >= 120 && d <= 260, `bad teleport distance ${d}`);
  assert.ok(b.x > 0 && b.x < g.W && b.y > 0 && b.y < g.H, 'teleported out of bounds');
  // the locked lane points straight back at the player
  const toP = hd(b.x, b.y, g.px, g.py);
  const laneDot = (b.aimX * (g.px - b.x) + b.aimY * (g.py - b.y)) / toP;
  assert.ok(laneDot > 0.95, `lane not aimed at the player (${laneDot})`);
});

t('teleport: clean dodge opens the counter window; throw doubles + consumes it', () => {
  const g = freshGame();
  const b = spawnBoss(g, 55);
  let frames = 0;
  while ((b.mechPhase ?? 0) !== 2 && frames++ < 60 * 12) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechPhase, 2);
  // ride into the strike, then stand clear so the lunge misses
  while ((b.mechPhase ?? 0) !== 4 && frames++ < 60 * 12) {
    if ((b.mechPhase ?? 0) === 3) {
      g.px = 60;
      g.py = g.H - 60;
    }
    g.update(1 / 60, fakeInput());
  }
  assert.strictEqual(b.mechPhase, 4, `dodge did not open the window (phase ${b.mechPhase})`);
  assert.ok((b.counterT ?? 0) > 0, 'counter window not armed');
  // throw the sword through the boss during the window
  const hp0 = b.hp;
  g.swordPower = { dmg: 1, blinkCd: 1, slashCd: 1 };
  g.sw.state = 'flying';
  g.sw.x = b.x - 40;
  g.sw.y = b.y;
  g.sw.vx = 400;
  g.sw.vy = 0;
  g.sw.hits = new Set();
  g.sw.travelled = 0;
  g.sw.maxDist = 500;
  g.sw.id++;
  g.sw.trail = [];
  g.update(1 / 60, fakeInput());
  const dealt = hp0 - b.hp;
  assert.ok(dealt >= 5.999, `counter hit dealt ${dealt}, expected 2× sword (6)`);
  assert.strictEqual(b.counterT ?? -1, 0, 'window not consumed');
});

t('teleport: a vanished boss cannot be damaged', () => {
  const g = freshGame();
  const b = spawnBoss(g, 55);
  let frames = 0;
  while ((b.mechPhase ?? 0) !== 1 && frames++ < 60 * 12) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechPhase, 1);
  assert.strictEqual(b.hidden, true);
  const hp0 = b.hp;
  g.hurtEnemy(b, 9999, 0, 0, 0, true);
  assert.strictEqual(b.hp, hp0, 'hidden boss took damage');
});

t('danger zones are cleared by reset', () => {
  const g = freshGame();
  spawnBoss(g, 5);
  let frames = 0;
  while (g.zones.length === 0 && frames++ < 60 * 8) g.update(1 / 60, fakeInput());
  assert.ok(g.zones.length > 0, 'no zone to clean up');
  g.reset();
  assert.strictEqual(g.zones.length, 0, 'zones survived reset');
});

t('boss death clears its danger zones', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  let frames = 0;
  while (g.zones.length === 0 && frames++ < 60 * 8) g.update(1 / 60, fakeInput());
  assert.ok(g.zones.length > 0, 'no zone to clean up');
  b.invulnT = 0;
  b.hidden = false;
  b.hp = 1;
  g.hurtEnemy(b, 999, 0, 0, 0, true);
  assert.ok(b.hp <= 0, 'boss not dead');
  assert.strictEqual(g.zones.length, 0, 'zones survived boss death');
});

console.log(`\n${passed} assertions passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);
rmSync(outDir, { recursive: true, force: true });
