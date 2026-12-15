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
console.log('boss HP model (BOSS_HP_MULT × BOSS_HP_EXP):');
t('spawn HP = round(base × MULT × swordDmg^EXP) at wave 5', () => {
  assert.strictEqual(bosses.BOSS_HP_EXP, 0.9);
  assert.strictEqual(bosses.BOSS_HP_MULT, 1.7);
  for (const dmg of [1, 2.5, 10]) {
    const g = freshGame();
    g.swordPower = { dmg, blinkCd: 1, slashCd: 1 };
    const b = spawnBoss(g, 5);
    assert.strictEqual(
      b.hp,
      Math.round(45 * bosses.BOSS_HP_MULT * Math.pow(dmg, bosses.BOSS_HP_EXP)),
      `sword ${dmg}×`
    );
    assert.strictEqual(b.mech, 'heavy_strike');
    assert.ok(b.app, 'appearance assigned at spawn');
  }
});
t('hit-count bands: ≥30 strikes with EVERY sword, stronger blades still faster', () => {
  const hits = [];
  for (const dmg of [1, 2.5, 10]) {
    const g = freshGame();
    g.swordPower = { dmg, blinkCd: 1, slashCd: 1 };
    const b = spawnBoss(g, 5);
    const slashDmg = 2 * dmg; // slash base 2× weapon damage, no might
    hits.push(Math.ceil(b.hp / slashDmg));
  }
  const [basic, mid, legendary] = hits;
  console.log(`    hits to kill (warden, wave 5): ${basic} / ${mid} / ${legendary}`);
  assert.ok(basic >= 30 && basic <= 45, `basic hits ${basic} outside 30–45`);
  assert.ok(basic > mid && mid > legendary, 'stronger blades must still shorten the fight');
  assert.ok(legendary <= Math.floor(basic * 0.85), `legendary ${legendary} barely shorter than basic ${basic}`);
  assert.ok(legendary >= 30, `legendary ${legendary} kills the boss under the 30-strike floor`);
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

/* ───────────────────── 8. Stage D — full mechanics roster ───────────────────── */
console.log('stage D mechanics:');

t('HP scaling: weak blades slog, the 10× legend needs a real fight', () => {
  const hits = (dmg) => {
    const g = freshGame();
    g.swordPower = { dmg, blinkCd: 1, slashCd: 1 };
    const b = spawnBoss(g, 5);
    return Math.ceil(b.hp / (2 * dmg));
  };
  const weak = hits(0.5);
  const basic = hits(1);
  const mid = hits(2.5);
  const max = hits(10);
  console.log(`    roster hits: 0.5×=${weak} 1×=${basic} 2.5×=${mid} 10×=${max}`);
  assert.ok(weak > basic, 'weak blade must take longer than the starter');
  assert.ok(basic > mid && mid > max, 'stronger blades must still shorten the fight');
  assert.ok(max >= 30 && max <= 40, `10× blade ${max} hits outside the 30–40 floor band`);
});

t('all 50 mechanics: 15s idle + strafing sims, no throws, no stuck states', () => {
  for (let w = 5; w <= 250; w += 5) {
    const id = bosses.mechanicForWave(w).id;
    for (const profile of ['idle', 'strafe']) {
      const g = freshGame();
      const b = spawnBoss(g, w);
      assert.strictEqual(b.mech, id, `wave ${w} mechanic`);
      try {
        for (let f = 0; f < 900; f++) {
          const input = fakeInput();
          if (profile === 'strafe') {
            input.moveX = Math.sin(f / 30);
            input.moveY = Math.cos(f / 45);
          }
          g.update(1 / 60, input);
        }
      } catch (err) {
        throw new Error(`${id} [${profile}] threw: ${err.message}`);
      }
      assert.ok(b.hp > 0, `${id} boss died to a passive player`);
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `${id} NaN position`);
      assert.ok(b.x > -120 && b.x < g.W + 120 && b.y > -120 && b.y < g.H + 120, `${id} out of bounds (${b.x},${b.y})`);
      const ph = b.mechPhase ?? 0;
      assert.ok(ph >= 0 && ph <= 9, `${id} stuck in phase ${ph}`);
      assert.ok(g.zones.length <= 45, `${id} zone leak (${g.zones.length})`);
      assert.ok(g.enemies.length <= 14, `${id} enemy leak (${g.enemies.length})`);
      assert.ok(g.projs.length <= 95, `${id} proj leak (${g.projs.length})`);
      assert.ok(g.hp > 0, `${id} killed a strafing player in 15s`);
    }
  }
});

t('armor_break: plated takes 35% damage, cracked takes 150%', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'armor_break';
  b.mechPhase = 0;
  b.hp = b.maxHp = 10000; // headroom for the multiplier probes
  let hp0 = b.hp;
  g.hurtEnemy(b, 100, b.x + 100, b.y, 0);
  assert.ok(Math.abs((hp0 - b.hp) - 35) < 0.001, `plated took ${hp0 - b.hp}`);
  b.mechPhase = 1;
  hp0 = b.hp;
  g.hurtEnemy(b, 100, b.x + 100, b.y, 0);
  assert.ok(Math.abs((hp0 - b.hp) - 150) < 0.001, `cracked took ${hp0 - b.hp}`);
});

t('weak_point_rotation: through the orb = 170%, elsewhere = 30%', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'weak_point_rotation';
  b.mechA = 0; // orb due +x
  b.hp = b.maxHp = 10000;
  let hp0 = b.hp;
  g.hurtEnemy(b, 100, b.x + 100, b.y, 0);
  assert.ok(Math.abs((hp0 - b.hp) - 170) < 0.001, `through orb took ${hp0 - b.hp}`);
  hp0 = b.hp;
  g.hurtEnemy(b, 100, b.x - 100, b.y, 0);
  assert.ok(Math.abs((hp0 - b.hp) - 30) < 0.001, `away from orb took ${hp0 - b.hp}`);
});

t('shield_guard: frontal arc reduced to 25%, back takes full damage', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'shield_guard';
  b.aimX = 1;
  b.aimY = 0;
  b.hp = b.maxHp = 10000;
  let hp0 = b.hp;
  g.hurtEnemy(b, 100, b.x + 100, b.y, 0);
  assert.ok(Math.abs((hp0 - b.hp) - 25) < 0.001, `front took ${hp0 - b.hp}`);
  hp0 = b.hp;
  g.hurtEnemy(b, 100, b.x - 100, b.y, 0);
  assert.ok(Math.abs((hp0 - b.hp) - 100) < 0.001, `back took ${hp0 - b.hp}`);
});

t('healing_phase: heals once; burst cancels it; never re-triggers', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'healing_phase';
  b.rageDone = true; // isolate the mechanic from the base rage phase
  b.hp = b.maxHp * 0.4;
  let frames = 0;
  while ((b.mechPhase ?? 0) !== 2 && frames++ < 600) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechPhase, 2, 'channel never started');
  const heal0 = b.hp;
  for (let i = 0; i < 30; i++) g.update(1 / 60, fakeInput());
  assert.ok(b.hp > heal0, 'not healing during the channel');
  b.mechB = b.maxHp * 0.25; // burst threshold crossed
  frames = 0;
  while ((b.mechPhase ?? 0) === 2 && frames++ < 300) g.update(1 / 60, fakeInput());
  assert.notStrictEqual(b.mechPhase, 2, 'channel not cancelled by burst damage');
  assert.strictEqual(b.mechA, 1, 'heal must be once-only');
  b.hp = b.maxHp * 0.2;
  frames = 0;
  while (frames++ < 600) g.update(1 / 60, fakeInput());
  assert.notStrictEqual(b.mechPhase, 2, 're-triggered the heal');
});

t('reversal: spike windows reflect 15% of damage back at you', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'reversal';
  b.mechPhase = 1;
  b.hp = b.maxHp = 10000;
  const php0 = g.hp;
  const bhp0 = b.hp;
  g.hurtEnemy(b, 100, b.x + 50, b.y, 0);
  assert.ok(Math.abs((bhp0 - b.hp) - 100) < 0.001, 'boss should take full damage');
  assert.ok(Math.abs((php0 - g.hp) - 15) < 0.001, `player reflected ${php0 - g.hp}`);
});

t('throw seal: the blade stays in your hand until it expires', () => {
  const g = freshGame();
  spawnBoss(g, 5);
  g.throwSealT = 1;
  g.throwSword();
  assert.strictEqual(g.sw.state, 'held', 'throw went through the seal');
  g.throwSealT = 0;
  g.throwSword();
  assert.notStrictEqual(g.sw.state, 'held', 'throw blocked after the seal expired');
});

t('projectile_deflection: the boss swats a mid-flight blade', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'projectile_deflection';
  b.mechPhase = 1;
  g.sw.state = 'flying';
  g.sw.x = b.x - 30;
  g.sw.y = b.y;
  g.sw.vx = 400;
  g.sw.vy = 0;
  g.sw.hits = new Set();
  g.sw.travelled = 0;
  g.sw.maxDist = 500;
  g.sw.id++;
  g.sw.trail = [];
  g.update(1 / 60, fakeInput());
  assert.strictEqual(g.sw.state, 'returning', 'blade was not deflected');
});

t('sword_magnetism: the vortex pulls a passing blade off course', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'sword_magnetism';
  b.mechPhase = 1;
  g.sw.state = 'flying';
  g.sw.x = b.x - 100;
  g.sw.y = b.y - 90;
  g.sw.vx = 400;
  g.sw.vy = 0;
  g.sw.hits = new Set();
  g.sw.travelled = 0;
  g.sw.maxDist = 900;
  g.sw.id++;
  g.sw.trail = [];
  g.update(1 / 60, fakeInput());
  assert.ok(g.sw.vy > 0, `blade not pulled toward the boss (vy=${g.sw.vy})`);
});

t('summoned_guards: calls minions up to the cap', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'summoned_guards';
  b.mechT = 0.05;
  let frames = 0;
  while (g.enemies.length <= 1 && frames++ < 600) g.update(1 / 60, fakeInput());
  assert.ok(g.enemies.length > 1, 'no minions summoned');
  frames = 0;
  while (frames++ < 60 * 20) g.update(1 / 60, fakeInput());
  assert.ok(g.enemies.length <= 3, `summon cap exceeded (${g.enemies.length})`);
});

t('clone_combination: killing the twin staggers the boss', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'clone_combination';
  let frames = 0;
  while (!(b.mechIds && b.mechIds.length > 0) && frames++ < 600) g.update(1 / 60, fakeInput());
  assert.ok(b.mechIds && b.mechIds.length > 0, 'clone never spawned');
  const clone = g.enemies.find((x) => x.id === b.mechIds[0]);
  assert.ok(clone && clone.hp > 0, 'clone missing');
  clone.hp = 1;
  g.hurtEnemy(clone, 10, clone.x, clone.y, 0);
  assert.ok(clone.hp <= 0, 'clone survived');
  assert.strictEqual(b.mechPhase, 4, `boss not staggered (phase ${b.mechPhase})`);
});

t('arena_confinement: clamps the fight into the shrinking circle', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'arena_confinement';
  b.state = 'chase'; // handlers do not run during the spawn state
  b.mechPhase = 0;
  b.mechB = 9.0; // deep into the constriction
  g.px = 40;
  g.py = 40; // shoved into the corner
  for (let i = 0; i < 10; i++) g.update(1 / 60, fakeInput());
  const d = Math.hypot(g.px - g.W / 2, g.py - g.H / 2);
  assert.ok((b.mechA ?? 0) > 0, 'circle not active');
  assert.ok(d <= b.mechA + 6, `player outside the circle (${d} > ${b.mechA})`);
});

t('trap zones: proximity fires, untouched expiry is silent', () => {
  const g = freshGame();
  spawnBoss(g, 5);
  g.enemies.length = 0; // isolate the zone rules
  g.zones.push({ x: g.px, y: g.py, r: 90, t: 0, dur: 7, dmg: 3, owner: 999, kind: 'trap', arm: 0.3 });
  const hp0 = g.hp;
  let frames = 0;
  while (g.zones.length > 0 && frames++ < 600) g.update(1 / 60, fakeInput());
  assert.ok(g.hp < hp0, 'proximity trap did not fire on the player');
  g.zones.push({ x: 60, y: 60, r: 60, t: 0, dur: 0.8, dmg: 3, owner: 999, kind: 'trap', arm: 0.3 });
  const hp1 = g.hp;
  frames = 0;
  while (g.zones.length > 0 && frames++ < 300) g.update(1 / 60, fakeInput());
  assert.strictEqual(g.hp, hp1, 'untouched trap damaged the player');
});

t('multi_stage_rage: escalates once at 50% and again at 22%', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'multi_stage_rage';
  b.state = 'chase';
  b.rageDone = true; // the base rage (≤50%) would otherwise pre-empt stage 1
  b.hp = b.maxHp * 0.49;
  let frames = 0;
  while ((b.mechA ?? 0) < 1 && frames++ < 300) g.update(1 / 60, fakeInput());
  assert.ok((b.mechA ?? 0) >= 1, 'stage 1 never triggered');
  const speed1 = b.speed;
  b.hp = b.maxHp * 0.2;
  frames = 0;
  while ((b.mechA ?? 0) < 2 && frames++ < 300) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechA, 2, 'stage 2 never triggered');
  assert.ok(b.speed > speed1 * 1.1, 'stage 2 added no pressure');
});

t('final_boss: protected phase transitions at 66% and 33%', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'final_boss';
  b.state = 'chase';
  b.rageDone = true; // base rage (≤50%) would pre-empt the stage-3 check
  b.mechA = 1;
  b.hp = b.maxHp * 0.65;
  g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechA, 2, 'stage 2 not entered');
  assert.ok((b.invulnT ?? 0) > 0, 'transition not protected');
  let frames = 0;
  while ((b.mechPhase ?? 0) === 6 && frames++ < 300) g.update(1 / 60, fakeInput());
  assert.notStrictEqual(b.mechPhase, 6, 'transition channel stuck');
  b.hp = b.maxHp * 0.32;
  frames = 0;
  while ((b.mechA ?? 0) < 3 && frames++ < 300) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechA, 3, 'stage 3 not entered');
});

t('sword_throw: the thrown blade returns to its master', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'sword_throw';
  g.projs.push({ x: b.x + 150, y: b.y, vx: 300, vy: 0, r: 12, life: 3, t: 0, back: 0.05, ownerId: b.id });
  const p = g.projs[g.projs.length - 1];
  for (let i = 0; i < 30; i++) g.update(1 / 60, fakeInput()); // reverse + full homing arc
  assert.strictEqual(p.back, undefined, 'blade never reversed');
  assert.ok(p.vx < 0, `blade not homing back (vx=${p.vx})`);
});

t('perfect_dodge: blinking through the lunge opens the counter window', () => {
  const g = freshGame();
  const b = spawnBoss(g, 5);
  b.mech = 'perfect_dodge';
  b.state = 'chase';
  b.mechPhase = 2;
  b.mechT = 0.3;
  b.mechFlag = false;
  b.contactCd = 0;
  b.x = g.px + 40;
  b.y = g.py;
  g.iframes = 1; // mid-blink
  let frames = 0;
  while ((b.mechPhase ?? 0) !== 3 && frames++ < 120) g.update(1 / 60, fakeInput());
  assert.strictEqual(b.mechPhase, 3, `no perfect trigger (phase ${b.mechPhase})`);
  assert.ok((b.counterT ?? 0) > 0, 'counter window not armed');
});

console.log('halls of bosses mode:');
t('halls: every fight is a single boss, chassis cycles by count', () => {
  const g = freshGame();
  g.mode = 'halls';
  const kinds = [];
  for (let n = 1; n <= 7; n++) kinds.push(g.buildWave(n)[0]);
  assert.deepStrictEqual(
    kinds.slice(0, 5),
    ['boss_warden', 'boss_gargoyle', 'boss_serpent', 'boss_colossus', 'boss_sovereign'],
    `chassis cycle wrong: ${kinds.join(',')}`
  );
  assert.strictEqual(kinds[5], 'boss_warden', 'cycle restarts at fight 6');
  for (let n = 1; n <= 7; n++) assert.strictEqual(g.buildWave(n).length, 1, `fight ${n} must be boss-only`);
});
t('halls: mechanic is randomized from the 50-pool every fight', () => {
  const g = freshGame();
  g.mode = 'halls';
  const ids = new Set();
  for (let i = 0; i < 40; i++) {
    g.wave = i + 1;
    g.enemies.length = 0;
    g.spawnEnemy(g.buildWave(g.wave)[0], 120, 120);
    const b = g.enemies[g.enemies.length - 1];
    assert.ok(
      bosses.MECHANICS.some((m) => m.id === b.mech),
      `spawned with non-canonical mechanic: ${b.mech}`
    );
    ids.add(b.mech);
    assert.ok(b.app, 'appearance still assigned');
  }
  assert.ok(ids.size >= 2, `random pool should vary across fights (saw ${ids.size})`);
});
t('halls: difficulty ramps with count — same chassis, later fight = more HP', () => {
  const g = freshGame();
  g.mode = 'halls';
  g.swordPower = { dmg: 1, blinkCd: 1, slashCd: 1 };
  g.wave = 1;
  g.enemies.length = 0;
  g.spawnEnemy('boss_warden', 120, 120);
  const hp1 = g.enemies[g.enemies.length - 1].hp;
  g.wave = 6;
  g.enemies.length = 0;
  g.spawnEnemy('boss_warden', 120, 120);
  const hp6 = g.enemies[g.enemies.length - 1].hp;
  assert.ok(hp6 > hp1, `HP must ramp with count: ${hp1} → ${hp6}`);
  const ratio = hp6 / hp1;
  assert.ok(ratio > 1.4 && ratio < 1.6, `fight-6 warden ratio ${ratio.toFixed(2)} ≈ 1.5 (+10%/fight)`);
  // damage ramp still rides the wave counter (wave = fight count in halls)
  g.wave = 11;
  g.enemies.length = 0;
  g.spawnEnemy('boss_warden', 120, 120);
  const b11 = g.enemies[g.enemies.length - 1];
  assert.strictEqual(b11.dmg, 3 + Math.floor((11 - 1) / 10), 'wave damage ramp applies in halls');
});

/* ───────── round-7: double_slash blade lanes + stun break ───────── */
console.log('double_slash blade paths:');
t('two lanes spawn after the fast slash, sweep, re-aim, then release', () => {
  const g = freshGame();
  const b = spawnBoss(g, 260); // wave260 = double_slash
  g.px = 420; g.py = 300;
  // jump straight to the second swing's completion
  b.mechPhase = 3;
  b.mechT = 0.005;
  let guard = 0;
  while (!b.mechLanes && guard++ < 120) g.update(1 / 60, fakeInput());
  assert.ok(b.mechLanes && b.mechLanes.length === 2, `two blade paths, got ${b.mechLanes?.length}`);
  assert.ok(b.mechLanes[0].len > 100, 'lanes reach past the player');
  const dir0 = { dx: b.mechLanes[0].dx, dy: b.mechLanes[0].dy };
  // player RUNS — the lanes must reposition onto the new spot after sweep1
  g.px = 760; g.py = 120;
  let reaim = false;
  guard = 0;
  while (b.mechLanes && guard++ < 300) {
    g.update(1 / 60, fakeInput());
    if (b.mechLanes && b.mechLanes[0].pass === 1 && !reaim) {
      reaim = true;
      const moved = Math.abs(b.mechLanes[0].dx - dir0.dx) + Math.abs(b.mechLanes[0].dy - dir0.dy);
      assert.ok(moved > 0.05, `lanes re-aim at the player (Δ=${moved.toFixed(3)})`);
    }
  }
  assert.ok(reaim, 'second pass happened');
  assert.ok(!b.mechLanes, 'lanes release when both sweeps finish');
  assert.strictEqual(b.mechPhase, 0, 'mechanic returns to pursuit');
  assert.ok(b.cd > 0 && b.cd <= 3.1, `cooldown rearms (cd=${b.cd.toFixed(2)})`);
});
console.log('stun break:');
t('freeze spam on a mob → break: flees,3s control immunity, damage still works', () => {
  const g = freshGame();
  g.swordPower = { dmg: 1, blinkCd: 1, slashCd: 1, element: 'frost', freeze: 2 };
  g.spawnEnemy('snapper', 300, 300);
  const e = g.enemies[g.enemies.length - 1];
  e.maxHp = e.hp = 100; // tanky subject — we are testing control, not HP
  g.hurtEnemy(e, 1, e.x, e.y, 0);
  assert.ok(!(e.stunResT > 0), 'one lock must not break yet');
  g.hurtEnemy(e, 1, e.x, e.y, 0); // accum4s in the window → break
  assert.ok((e.stunResT ?? 0) > 0, 'stun immunity armed');
  assert.ok((e.fleeT ?? 0) > 0, 'mobs break free by fleeing');
  assert.ok(!(e.frozenT > 0), 'lock cleared');
  // control is blocked while immune…
  g.hurtEnemy(e, 1, e.x, e.y, 0);
  assert.ok(!(e.frozenT > 0), 'freeze blocked during immunity');
  // …but damage still lands
  const hp0 = e.hp;
  g.hurtEnemy(e, 5, e.x, e.y, 0);
  assert.ok(e.hp < hp0, 'damage works through stun immunity');
  // immunity expires after ~3s
  for (let i = 0; i < 220; i++) g.update(1 / 60, fakeInput());
  assert.ok(!(e.stunResT > 0), 'immunity expired after3 seconds');
});
t('stun break vs boss: holds ground, shoves the player, stays damageable', () => {
  const g = freshGame();
  g.swordPower = { dmg: 1, blinkCd: 1, slashCd: 1, element: 'frost', freeze: 2 };
  const b = spawnBoss(g, 5);
  g.px = 500; g.py = 400;
  for (let i = 0; i < 3; i++) g.hurtEnemy(b, 1, b.x, b.y, 0); // boss shrugs ×0.4 —3 locks trip it
  assert.ok((b.stunResT ?? 0) > 0, 'boss stun immunity armed');
  assert.ok(!(b.fleeT > 0), 'bosses do not run — they shove');
  assert.ok(Math.abs(g.pvx) + Math.abs(g.pvy) > 1, 'player pushed away');
  const hp0 = b.hp;
  g.hurtEnemy(b, 5, b.x, b.y, 0);
  assert.ok(b.hp < hp0, 'boss still takes damage');
});

console.log(`\n${passed} assertions passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);
rmSync(outDir, { recursive: true, force: true });
