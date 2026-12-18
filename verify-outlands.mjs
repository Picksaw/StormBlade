/* Outlands survival verification — bundles the real engine headless with
 * esbuild and runs assertions against the new open-world mode.
 *
 *   npm run verify:outlands
 *
 * Covers:
 *   1. reset contract: 100 HP bar, 2.4× world, base blade, random of 3 maps
 *   2. camera follows the player and clamps inside the world
 *   3. director spawns ring mobs; pool unlocks by minute
 *   4. minute ramp (wave = minute+1) + hour banner
 *   5. per-minute mini boss + kill-gated portal (visible from the start) + danger ramp
 *   6. kill bounties feed credits
 *   7. chest opens on proximity, freezes the sim, choice applies + unfreezes
 *   8. sword chest applies a blade; blessing effects hit combat numbers
 *   9. outlands enemy damage ×5; HUD carries hp/credits/runTime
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

const outDir = mkdtempSync(path.join(tmpdir(), 'sb-verify-outlands-'));
await build({
  entryPoints: ['src/game/engine.ts', 'src/game/skins.ts', 'src/game/audio.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  logLevel: 'error',
});
const eng = await import(path.join(outDir, 'engine.mjs'));
const skins = await import(path.join(outDir, 'skins.mjs'));
const { music } = await import(path.join(outDir, 'audio.mjs'));
const swordCost = (id) => skins.SWORD_SKINS.find((x) => x.id === id)?.cost ?? Infinity;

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

const VIEW_W = 960;
const VIEW_H = 540;

const freshOutlands = () => {
  const g = new eng.Game();
  g.resize(VIEW_W, VIEW_H); // as the app does on mount
  g.mode = 'outlands';
  g.reset();
  g.enemies.length = 0;
  g.queue.length = 0;
  g.projs.length = 0;
  g.hp = 1e6; // never die mid-simulation (contract tests re-read hp first)
  return g;
};

const step = (g, frames) => {
  const input = fakeInput();
  for (let i = 0; i < frames; i++) g.update(1 / 60, input);
};

/* ───────────────── 1. reset contract ───────────────── */
console.log('reset contract:');
/** Fill the kill bar — the exit opens and its guardian boss arrives. */
const fillKillBar = (g) => {
  const need = g.portalKillsNeed();
  for (let i = 0; i < need; i++) {
    g.spawnEnemy('snapper', 100, 100);
    g.killEnemy(g.enemies[g.enemies.length - 1]);
  }
  // the guardian never auto-spawns — the player arms it from the gate
  g.px = g.portal.x;
  g.py = g.portal.y;
  g.tryPortalInteract();
};

t('maxHp/hp = 100 (numeric HP bar, not hearts)', () => {
  const g = new eng.Game();
  g.resize(VIEW_W, VIEW_H);
  g.mode = 'outlands';
  g.reset();
  assert.strictEqual(g.maxHp, 100);
  assert.strictEqual(g.hp, 100);
});
t('world = 4.8× viewport (doubled again)', () => {
  const g = freshOutlands();
  assert.strictEqual(g.W, Math.round(VIEW_W * 4.8));
  assert.strictEqual(g.H, Math.round(VIEW_H * 4.8));
});
t('starting sword is the base blade', () => {
  const g = freshOutlands();
  assert.strictEqual(g.swordPower.dmg, 1);
  assert.strictEqual(g.swordPower.slashCd, 1);
  assert.strictEqual(g.credits, 0);
  assert.strictEqual(g.wave, 1);
  assert.strictEqual(g.runT, 0);
});
t('map cycles randomly across the three colour skins', () => {
  const allowed = new Set(['storm', 'circuit', 'volcano']);
  for (let i = 0; i < 8; i++) {
    const g = freshOutlands();
    assert.ok(allowed.has(g.mapSkin.id), `unexpected map ${g.mapSkin.id}`);
  }
});

/* ───────────────── 2. camera ───────────────── */
console.log('camera:');
t('camera centres the player and clamps inside the world', () => {
  const g = freshOutlands();
  const maxX = g.W - VIEW_W;
  const maxY = g.H - VIEW_H;
  g.px = g.W / 2; g.py = g.H / 2;
  step(g, 1);
  assert.strictEqual(g.camX, g.W / 2 - VIEW_W / 2);
  g.px = 10; g.py = 10;
  step(g, 1);
  assert.strictEqual(g.camX, 0);
  assert.strictEqual(g.camY, 0);
  g.px = g.W - 10; g.py = g.H - 10;
  step(g, 1);
  assert.ok(Math.abs(g.camX - maxX) <= 1, `camX=${g.camX} maxX=${maxX}`);
  assert.ok(Math.abs(g.camY - maxY) <= 1, `camY=${g.camY} maxY=${maxY}`);
});

/* ───────────────── 3. director spawns ───────────────── */
console.log('director:');
t('spawns ring mobs within 10s', () => {
  const g = freshOutlands();
  step(g, 600);
  assert.ok(g.enemies.length >= 1, `enemies=${g.enemies.length}`);
  for (const e of g.enemies) {
    assert.ok(e.x > 0 && e.x < g.W && e.y > 0 && e.y < g.H, `${e.kind} out of world`);
    assert.ok(!String(e.kind).startsWith('boss_'), 'no bosses early');
  }
});
t('map rules: minions until 3, ONLY defeated gods join the pool', () => {
  const g = freshOutlands();
  assert.deepStrictEqual(g.survPool(0), ['snapper', 'hound'], 'map 1 = minions only');
  g.mapTier = 2;
  assert.deepStrictEqual(g.survPool(0), ['snapper', 'hound', 'wisp'], 'map 2 adds wisp');
  g.mapTier = 3;
  const m3 = g.survPool(0);
  assert.ok(!m3.some((k) => ['stormfather', 'skyhunter', 'aegis', 'gorgon', 'typhon'].includes(k)), 'undefeated gods NEVER spawn as minions');
  assert.ok(m3.includes('brute') && m3.includes('phantom'), 'map 3 brings the big guys');
  assert.ok(m3.includes('snapper'), 'map 3 still has minions');
  g.mapTier = 4;
  const m4 = g.survPool(0);
  assert.ok(!m4.includes('snapper') && !m4.includes('hound') && !m4.includes('wisp'), 'map 4: no small miners');
  assert.ok(!m4.includes('typhon'), 'still no gods until they fall');
  g.defeatedGods = ['stormfather'];
  assert.ok(g.survPool(0).includes('stormfather'), 'a beaten god walks the next map');
  assert.ok(!g.survPool(0).includes('typhon'), 'the others wait their duel');
  g.mapTier = 7;
  assert.ok(g.survPool(0).includes('goliath'), 'heavies keep unlocking with the maps');
  g.mapTier = 4;
  assert.deepStrictEqual(g.survPool(9), g.survPool(0), 'time never exceeds the map unlock');
});
t('spawn counts stay low for FPS: cap 5 at phase 0', () => {
  const g = freshOutlands();
  step(g, 600); // 10s, still spawn phase 0
  assert.ok(g.enemies.length <= 5, `cap exceeded: ${g.enemies.length}`);
  assert.ok(g.enemies.every((e) => e.kind === 'snapper' || e.kind === 'hound'), 'map 1 phase 0 = minions only');
});

/* ───────────────── 4. minute ramp ───────────────── */
console.log('minute ramp:');
t('wave follows the minute and banners the hour', () => {
  const g = freshOutlands();
  g.runT = 5 * 60 - 0.05; // next tick enters minute 5
  step(g, 4);
  assert.strictEqual(g.wave, 6);
  assert.ok(g.waveBanner > 0, 'hour banner shown');
  assert.ok(String(g.waveBannerText).length > 0);
});

console.log('mini bosses + guardian:');
t('map 1 spawns its first mini boss at 3:00 (halves each map)', () => {
  const g = freshOutlands();
  g.mapT = 179.9; // phase length on map 1 = 180s
  step(g, 12);
  assert.strictEqual(g.spawnPhase, 1);
  const heavy = g.enemies.find((e) => e.kind === 'brute');
  assert.ok(heavy, 'phase-1 mini boss (brute) missing');
  assert.strictEqual(heavy.mini, true, 'mini boss must be flagged for the minimap');
  const m2 = freshOutlands();
  m2.mapT = 89.9; // map 2 halves the wait: 90s
  m2.mapTier = 2;
  step(m2, 12);
  assert.strictEqual(m2.spawnPhase, 1, 'map 2 reaches phase 1 at 1:30');
  const plain = new eng.Game();
  plain.resize(VIEW_W, VIEW_H);
  plain.mode = 'outlands';
  plain.reset();
  plain.spawnEnemy('brute', 100, 100);
  const plainBrute = plain.enemies[plain.enemies.length - 1];
  assert.ok(heavy.maxHp > plainBrute.maxHp * 2, `mini hp ${heavy.maxHp} vs plain ${plainBrute.maxHp}`);
});
t('portal exists from the start — NO boss yet, the kill bar gates entry', () => {
  const g = freshOutlands();
  g.spawnOutlandsPortal(); // helper cleared the world — lay the exit down fresh
  step(g, 2);
  assert.ok(g.portal, 'portal missing from the start');
  assert.ok(!g.portalOpen, 'seal must start closed');
  assert.strictEqual(g.portalKills, 0, 'kill bar starts empty');
  assert.strictEqual(g.portalGuardId, -1, 'no guardian at the start — survival must be possible');
  assert.ok(!g.enemies.some((e) => String(e.kind).startsWith('boss_')), 'no boss on the field at t=0');
  g.px = g.portal.x;
  g.py = g.portal.y;
  step(g, 2);
  assert.strictEqual(g.mapTier, 1, 'must not enter before the kill bar fills');
  assert.ok(g.portal, 'portal must stay');
});
t('kill bar arms the exit; the button starts the guardian; E enters the next map', () => {
  const g = freshOutlands();
  g.spawnOutlandsPortal();
  step(g, 2);
  g.credits = 137;
  g.mapT = 130;
  g.spawnPhase = 2;
  const prevSkin = g.mapSkin.id;
  const need = g.portalKillsNeed();
  assert.strictEqual(need, 50, 'the guardian is armed at 50 kills, not 20');
  for (let i = 0; i < need; i++) {
    g.spawnEnemy('snapper', 100, 100);
    g.killEnemy(g.enemies[g.enemies.length - 1]);
  }
  assert.ok(g.portalOpen, 'kill bar full → portal opens');
  assert.ok(!g.portalBossStarted, 'boss must NOT auto-spawn — the fight is the player\'s call');
  assert.ok(!g.enemies.some((e) => String(e.kind).startsWith('boss_')), 'no guardian on the field yet');
  // walking into the gate must do nothing
  g.px = g.portal.x;
  g.py = g.portal.y;
  g.spawnEnemy('snapper', 100, 100);
  g.dropChest('buff');
  step(g, 1);
  assert.strictEqual(g.mapTier, 1, 'walking in must not enter the next map');
  assert.strictEqual(g.portalPrompt, 'start', 'near the gate the start prompt shows');
  assert.ok(g.tryPortalInteract(), 'the button/E arms the guardian');
  assert.ok(g.portalBossStarted, 'fight started by the player');
  const guard = g.enemies.find((e) => e.id === g.portalGuardId);
  assert.ok(guard && String(guard.kind).startsWith('boss_'), 'guardian landed on the open gate');
  assert.ok(!g.tryPortalInteract(), 'no double-start, no skipping a living guardian');
  step(g, 1);
  assert.strictEqual(g.mapTier, 1, 'the guardian gates the way in');
  g.killEnemy(g.enemies.find((e) => e.id === g.portalGuardId));
  step(g, 1);
  assert.strictEqual(g.portalPrompt, 'enter', 'guardian down → the enter prompt shows');
  assert.ok(g.tryPortalInteract(), 'the button/E steps through');
  assert.strictEqual(g.mapTier, 2, 'map tier not advanced');
  assert.notStrictEqual(g.mapSkin.id, prevSkin, 'map skin must cycle');
  assert.strictEqual(g.credits, 0, 'credits must reset');
  assert.strictEqual(g.spawnPhase, 0, 'spawn phase must restart');
  assert.strictEqual(g.mapT, 0, 'map timer must restart');
  assert.ok(g.portal, 'next map gets its portal from the start');
  assert.ok(!g.portalOpen, 'next portal starts sealed');
  assert.strictEqual(g.portalKills, 0, 'kill bar restarts');
  assert.strictEqual(g.portalGuardId, -1, 'next guardian waits for the kill bar');
  assert.strictEqual(g.enemies.length, 0, 'next map starts empty — no boss waiting');
  // old-map chests are replaced by the new map's own budget (map 2: 5/4/3or5+2)
  const t1n = g.chests.filter((c) => c.kind === 'buff' && c.tier === 1).length;
  const sn = g.chests.filter((c) => c.kind === 'sword').length;
  assert.strictEqual(t1n, 5, 'map-2 tier I budget');
  assert.strictEqual(sn, 2, 'fresh blade chests');
});
t('guardian HP scales to the player buffs', () => {
  const bare = freshOutlands();
  bare.spawnOutlandsPortal();
  fillKillBar(bare); // guardian arrives with the open gate
  bare.px = bare.portal.x + 150; // near enough to scale, not on the gate
  bare.py = bare.portal.y;
  step(bare, 2); // first approach scales the guardian
  const bareHp = bare.enemies.find((e) => e.id === bare.portalGuardId).maxHp;
  const stacked = freshOutlands();
  stacked.buffs = { atkSpd: 5, might: 4, twin: 3, venom: 5, siphon: 4 };
  stacked.spawnOutlandsPortal();
  fillKillBar(stacked);
  stacked.px = stacked.portal.x + 150;
  stacked.py = stacked.portal.y;
  step(stacked, 2);
  const stackedHp = stacked.enemies.find((e) => e.id === stacked.portalGuardId).maxHp;
  assert.ok(stackedHp > bareHp, `buffed guardian ${stackedHp} must out-scale bare ${bareHp}`);
});
t('map opens with its full chest budget — pre-placed, never re-spawned', () => {
  const g = freshOutlands();
  assert.ok(g.portal, 'portal exists from the start');
  assert.strictEqual(g.portalGuardId, -1, 'no guardian at the start');
  const buffs = g.chests.filter((c) => c.kind === 'buff');
  const swords = g.chests.filter((c) => c.kind === 'sword');
  const t1 = buffs.filter((c) => c.tier === 1).length;
  const t2 = buffs.filter((c) => c.tier === 2).length;
  const t3 = buffs.filter((c) => c.tier === 3).length;
  assert.strictEqual(t1, 6, 'map 1 skews tier I');
  assert.strictEqual(t2, 3, 'a few tier IIs');
  assert.ok(t3 === 2 || t3 === 4, `tier III haul =2 or lucky4, got ${t3}`);
  assert.strictEqual(swords.length, 2, 'two blade chests from the drop-in');
  // nothing trickles in over time — the budget is fixed for the whole map
  const n = g.chests.length;
  // measured from the DROP-IN point: combat knockback shoves the player
  // hundreds of px during the sim, and the contract is about placement
  const dropX = g.px;
  const dropY = g.py;
  step(g, 1000); // >10s: the old first-buff spawn window
  assert.strictEqual(g.chests.length, n, 'no timed chest spawns');
  // every chest placed away from the drop-in point
  const minFar = Math.min(g.viewW, g.viewH) * 0.6;
  for (const c of g.chests) {
    const d = Math.hypot(c.x - dropX, c.y - dropY);
    assert.ok(d >= minFar, `chest only ${Math.round(d)}px from the drop-in point`);
  }
});
t('buff chests price by tier: I=20, III=75, and maps cost more', () => {
  const g = freshOutlands();
  g.dropChest('buff', 1);
  assert.strictEqual(g.chests[0].tier, 1);
  assert.strictEqual(g.chests[0].cost, 20);
  g.dropChest('buff', 3);
  const t3 = g.chests[g.chests.length - 1];
  assert.strictEqual(t3.tier, 3);
  assert.strictEqual(t3.cost, 75, `tier3 cost ${t3.cost}`);
  g.mapTier = 2;
  g.dropChest('buff', 1);
  const map2 = g.chests[g.chests.length - 1];
  assert.strictEqual(map2.cost, 30, `map2 tier1 cost ${map2.cost}`);
});
t('chest math: a tier I chest costs ~7 direct kills on map 1 — more on every map', () => {
  const bountyAt = (tier) => {
    const g = freshOutlands();
    g.mapTier = tier;
    g.spawnEnemy('snapper', 100, 100);
    g.killEnemy(g.enemies[g.enemies.length - 1]);
    return g.credits;
  };
  const priceAt = (tier) => {
    const g = freshOutlands();
    g.mapTier = tier;
    g.dropChest('buff', 1);
    return g.chests[g.chests.length - 1].cost;
  };
  const k1 = Math.ceil(priceAt(1) / bountyAt(1));
  const k2 = Math.ceil(priceAt(2) / bountyAt(2));
  const k4 = Math.ceil(priceAt(4) / bountyAt(4));
  assert.ok(k1 >= 6 && k1 <= 8, `map1 tier I = ${k1} direct kills`);
  assert.ok(k2 > k1, `map2 must demand more kills (${k2} > ${k1})`);
  assert.ok(k4 > k2, `map4 must demand more kills (${k4} > ${k2})`);
});
t('passive kills (aura/scorch credit flag) pay a quarter bounty', () => {
  const g = freshOutlands();
  g.spawnEnemy('snapper', 100, 100);
  g.killEnemy(g.enemies[g.enemies.length - 1], true);
  assert.strictEqual(g.credits, 1, 'passive kill = round(3 × 0.25)');
  g.spawnEnemy('snapper', 100, 100);
  g.killEnemy(g.enemies[g.enemies.length - 1]);
  assert.strictEqual(g.credits, 4, 'a direct kill still pays full');
});

/* ───────────────── 5b. map dressing ───────────────── */
console.log('map dressing:');
t('world is dressed: monuments, decals — all inside bounds', () => {
  const g = freshOutlands();
  assert.ok(g.mapProps.length >= 40, `props=${g.mapProps.length}`);
  const solids = g.mapProps.filter((p) => p.solid);
  assert.ok(solids.length >= 10, `solids=${solids.length}`);
  for (const p of g.mapProps) {
    assert.ok(p.x > 0 && p.x < g.W && p.y > 0 && p.y < g.H, `${p.k} out of world`);
    if (p.solid) {
      assert.ok(Math.hypot(p.x - g.W / 2, p.y - g.H / 2) >= 130, `${p.k} too close to spawn`);
    }
  }
  const kinds = new Set(g.mapProps.map((p) => p.k));
  assert.ok(kinds.has('crater') && kinds.has('debris'), 'ground decals missing');
  assert.ok(kinds.has('obelisk') || kinds.has('arch') || kinds.has('column'), 'monuments missing');
});
t('map layout is deterministic per run seed', () => {
  const g = freshOutlands();
  const first = JSON.stringify(g.mapProps);
  g.genMap();
  assert.strictEqual(JSON.stringify(g.mapProps), first);
});
t('structures push the player out instead of clipping', () => {
  const g = freshOutlands();
  const solid = g.mapProps.find((p) => p.solid && p.r >= 30);
  assert.ok(solid, 'no solid monument to test');
  g.px = solid.x + 6;
  g.py = solid.y;
  g.pvx = g.pvy = 0;
  step(g, 1);
  const d = Math.hypot(g.px - solid.x, g.py - solid.y);
  assert.ok(d >= solid.r + g.pr - 1.5, `d=${d} min=${solid.r + g.pr}`);
});

/* ───────────────── 6. currency ───────────────── */
console.log('currency:');
t('kill bounties: mob +3, heavy +7, boss +60', () => {
  const g = freshOutlands();
  g.spawnEnemy('snapper', 100, 100);
  g.killEnemy(g.enemies[g.enemies.length - 1]);
  assert.strictEqual(g.credits, 3);
  g.spawnEnemy('brute', 100, 100);
  g.killEnemy(g.enemies[g.enemies.length - 1]);
  assert.strictEqual(g.credits, 10);
  g.spawnEnemy('boss_warden', 100, 100);
  g.killEnemy(g.enemies[g.enemies.length - 1]);
  assert.strictEqual(g.credits, 70);
});
t('bounty scales with map tier', () => {
  const g = freshOutlands();
  g.mapTier = 3;
  g.spawnEnemy('snapper', 100, 100);
  g.killEnemy(g.enemies[g.enemies.length - 1]);
  assert.strictEqual(g.credits, 4); // 3 * 1.2 rounded — prices outpace this
});
t('each map and each phase hits harder — the danger ramp', () => {
  const m1 = freshOutlands();
  m1.spawnEnemy('snapper', 100, 100);
  const d1 = m1.enemies[m1.enemies.length - 1].dmg;
  const m2 = freshOutlands();
  m2.mapTier = 2;
  m2.spawnEnemy('snapper', 100, 100);
  const d2 = m2.enemies[m2.enemies.length - 1].dmg;
  const late = freshOutlands();
  late.mapTier = 3;
  late.spawnPhase = 6;
  late.spawnEnemy('snapper', 100, 100);
  const d3 = late.enemies[late.enemies.length - 1].dmg;
  assert.ok(d2 > d1, `map2 ${d2} must beat map1 ${d1}`);
  assert.ok(d3 > d2, `deep ${d3} must beat ${d2}`);
  assert.ok(d3 >= d1 * 2, 'late map at least doubles the danger');
});

/* ───────────────── 7. chests ───────────────── */
console.log('chests:');
t('boss hits live in the [30%, 55%] max-HP bracket — felt, never one-shot', () => {
  const g = freshOutlands();
  g.maxHp = g.hp = 100;
  g.spawnOutlandsPortal();
  fillKillBar(g);
  g.px = g.portal.x + 150;
  g.py = g.portal.y;
  step(g, 2);
  const ge = g.enemies.find((e) => e.id === g.portalGuardId);
  assert.ok(ge, 'guardian spawned');
  assert.ok(ge.dmg >= 30 && ge.dmg <= 55.001, `guardian dmg ${ge.dmg}`);
  // stacked blessings + huge HP pool: still bracketed
  const h = freshOutlands();
  h.maxHp = h.hp = 2000;
  h.buffs = { fortitude: 3, armor: 5 };
  h.spawnOutlandsPortal();
  fillKillBar(h);
  h.px = h.portal.x + 150;
  h.py = h.portal.y;
  step(h, 2);
  const he = h.enemies.find((e) => e.id === h.portalGuardId);
  assert.ok(he.dmg >= 600 && he.dmg <= 1100.001, `scaled guardian dmg ${he.dmg}`);
  // mini bosses obey the same bracket
  const m = freshOutlands();
  m.maxHp = m.hp = 2000;
  m.spawnMiniBoss(1);
  const me = m.enemies[m.enemies.length - 1];
  assert.ok(me.mini, 'mini flagged');
  assert.ok(me.dmg >= 600 && me.dmg <= 1100.001, `mini dmg ${me.dmg}`);
});
t('horde floods at STORM GOD — the storm sets the ceiling (25), not the map phase', () => {
  const g = freshOutlands();
  g.maxHp = g.hp = 100000;
  g.runT = 599; // next tick = god difficulty: cap25, ~0.45s interval, bursts
  g.mapT = 20 * 60; // deep pool for variety
  g.survSpawnT = 0;
  step(g, 1200); //20s of god-rate spawning
  const mobs = g.enemies.length;
  assert.ok(mobs > 14, `only ${mobs} — god must flood the field`);
  assert.ok(mobs <= 25, `over the storm cap: ${mobs}`);
});
t('proximity opens a chest, freezes the sim, spends credits', () => {
  const g = freshOutlands();
  g.credits = 100;
  g.dropChest('buff');
  const c = g.chests[g.chests.length - 1];
  const total = g.chests.length;
  c.x = g.px; c.y = g.py;
  step(g, 1);
  assert.ok(g.chestPick, 'choice pending');
  assert.strictEqual(g.timeScale, 0, 'sim frozen');
  assert.strictEqual(g.credits, 100 - c.cost, 'credits spent');
  assert.strictEqual(g.chests.length, total - 1, 'chest consumed');
  const before = g.runT;
  step(g, 30);
  assert.strictEqual(g.runT, before, 'runT must not advance while frozen');
});
t('blessing choice applies and unfreezes', () => {
  const g = freshOutlands();
  g.chestPick = { kind: 'buff', options: ['fortitude', 'might', 'rift'], tier: 1 };
  g.chooseChest(0);
  assert.strictEqual(g.chestPick, null);
  assert.strictEqual(g.timeScale, 1);
  assert.strictEqual(g.buffs.fortitude, 1);
  assert.strictEqual(g.maxHp, 125);
});
t('sword chest applies a blade from the 3 suggestions', () => {
  const g = freshOutlands();
  const basePower = g.swordPower;
  g.chestPick = { kind: 'sword', options: ['swift-dagger', 'bronze-saber', 'crimson-katana'] };
  g.chooseChest(0);
  assert.strictEqual(g.swordOpens, 1);
  assert.notStrictEqual(g.swordPower, basePower, 'blade swapped');
  assert.strictEqual(g.bladeId, 'swift-dagger', 'blade id recorded for visuals');
  g.emitHud();
  let hudBlade = null;
  g.onHud = (h) => { hudBlade = h.bladeId; };
  g.emitHud();
  assert.strictEqual(hudBlade, 'swift-dagger');
  assert.strictEqual(g.chestPick, null);
  assert.strictEqual(g.timeScale, 1);
});
t('buff choice carries live totals (now/caps); sword choice offers keep-current', () => {
  const g = freshOutlands();
  g.credits = 999;
  // buff pick: the UI must be able to say "how much you already have"
  g.dropChest('buff');
  const bc = g.chests[g.chests.length - 1];
  bc.x = g.px;
  bc.y = g.py;
  step(g, 1);
  assert.ok(g.chestPick && g.chestPick.kind === 'buff', 'buff pick must open');
  assert.ok(g.chestPick.now && g.chestPick.caps, 'live totals must ride the pick');
  const opt = g.chestPick.options[0];
  assert.strictEqual(g.chestPick.now[opt], g.buffs[opt] ?? 0, 'now must mirror current stacks');
  assert.ok(g.chestPick.caps[opt] >= (g.chestPick.now[opt] ?? 0), 'cap must cover current');
  g.chooseChest(0);
  assert.strictEqual(g.chestPick, null, 'applied pick closes');
  assert.strictEqual(g.timeScale, 1, 'world unfreezes');
  // sword pick: keep-current closes the choice without swapping blades
  g.dropChest('sword');
  const sc = g.chests[g.chests.length - 1];
  sc.x = g.px;
  sc.y = g.py;
  step(g, 1);
  assert.ok(g.chestPick && g.chestPick.kind === 'sword', 'sword pick must open');
  const bladeBefore = g.blade;
  const idBefore = g.bladeId;
  g.chooseChest(-1);
  assert.strictEqual(g.chestPick, null, 'keep-current closes the pick');
  assert.strictEqual(g.timeScale, 1, 'world unfreezes');
  assert.strictEqual(g.blade, bladeBefore, 'blade object untouched');
  assert.strictEqual(g.bladeId, idBefore, 'blade id untouched');
});
t('sword boxes start low-tier and improve every 2 minutes', () => {
  const g = freshOutlands();
  const capOf = (minute) => [180, 320, 550, 850, Infinity][Math.min(4, Math.floor(minute / 2))];
  const early = g.pickChestOptions('sword');
  for (const id of early) assert.ok(swordCost(id) <= capOf(0), `${id} too strong at minute 0`);
  assert.ok(!early.includes('storm-blade'), 'base blade not offered back');
  assert.strictEqual(new Set(early).size, 3);
  g.runT = 125; // minute 2 → tier 1
  for (const id of g.pickChestOptions('sword')) assert.ok(swordCost(id) <= capOf(2), 'tier1 cap');
  g.runT = 245; // minute 4 → tier 2
  for (const id of g.pickChestOptions('sword')) assert.ok(swordCost(id) <= capOf(4), 'tier2 cap');
});
t('choice options: 3 distinct blessings respecting caps', () => {
  const g = freshOutlands();
  const opts = g.pickChestOptions('buff');
  assert.strictEqual(opts.length, 3);
  assert.strictEqual(new Set(opts).size, 3);
  g.buffs = { atkSpd: 5, twin: 3, venom: 5, siphon: 4, rift: 4, swiftness: 4, might: 4, fortitude: 3 };
  const full = g.pickChestOptions('buff');
  assert.strictEqual(full.length, 3, 'never offer an empty choice');
  const swords = g.pickChestOptions('sword');
  assert.strictEqual(swords.length, 3);
  assert.strictEqual(new Set(swords).size, 3);
});

/* ───────────────── 8. blessing effects ───────────────── */
console.log('blessing effects:');
t('Frenzy shortens the slash cooldown', () => {
  const g = freshOutlands();
  g.slash();
  const base = g.slashCd;
  const g2 = freshOutlands();
  g2.buffs.atkSpd = 5;
  g2.slash();
  assert.ok(g2.slashCd < base * 0.5, `${g2.slashCd} vs ${base}`);
  assert.ok(Math.abs(g2.slashCd - 0.28 * Math.pow(0.85, 5)) < 1e-9);
});
t('fresh run throws NO extra blades (twin defaults to zero)', () => {
  const g = freshOutlands();
  g.throwSword();
  assert.strictEqual(g.sideSwords.length, 0, 'no twin stacks → no side blades');
  assert.ok(g.sideSwords.every((s) => Number.isFinite(s.vx) && Number.isFinite(s.vy)), 'no NaN blades');
});
t('picking Twin Edge ADDS blades instead of removing them', () => {
  const g = freshOutlands();
  g.throwSword();
  const before = g.sideSwords.length; // 0
  g.chestPick = { kind: 'buff', options: ['twin'], tier: 1 }; // grants 1 stack
  g.chooseChest(0);
  g.sw.state = 'held';
  g.throwSword();
  assert.ok(g.sideSwords.length > before, `went ${before} → ${g.sideSwords.length}`);
  assert.strictEqual(g.sideSwords.length, 1, 'tier-1 Twin Edge = exactly 1 extra blade');
  // deep into the cap: every fan slot must still produce a finite vector
  const full = freshOutlands();
  full.buffs.twin = 7;
  full.throwSword();
  assert.strictEqual(full.sideSwords.length, 7, 'one blade per stack, capped at 7');
  assert.ok(full.sideSwords.every((s) => Number.isFinite(s.vx) && Number.isFinite(s.vy)), 'all 7 finite');
});
t('Fortitude cannot farm max HP once capped', () => {
  const g = freshOutlands();
  g.maxHp = g.hp = 100;
  g.buffs.fortitude = 6; // raised cap reached
  g.chestPick = { kind: 'buff', options: ['fortitude'], tier: 3 }; // would request +4
  g.chooseChest(0);
  assert.strictEqual(g.buffs.fortitude, 6, 'stacks stay capped');
  assert.strictEqual(g.maxHp, 100, 'no free HP from an overflow pick');
  // a real grant still works
  const h = freshOutlands();
  h.maxHp = h.hp = 100;
  h.chestPick = { kind: 'buff', options: ['fortitude'], tier: 1 }; // +1
  h.chooseChest(0);
  assert.strictEqual(h.maxHp, 125, '+25 HP per granted stack');
});
t('Reach survives opening a new blade chest', () => {
  // same blade pick with and without the buff — the ×1.08 must still apply
  const withReach = freshOutlands();
  withReach.chestPick = { kind: 'buff', options: ['reach'], tier: 1 };
  withReach.chooseChest(0);
  const pool = withReach.pickChestOptions('sword');
  withReach.chestPick = { kind: 'sword', options: pool, tier: 0 };
  withReach.chooseChest(0);
  const without = freshOutlands();
  without.chestPick = { kind: 'sword', options: pool, tier: 0 }; // identical blade
  without.chooseChest(0);
  assert.ok(
    Math.abs(withReach.sw.maxDist / without.sw.maxDist - 1.08) < 1e-9,
    `ratio ${withReach.sw.maxDist / without.sw.maxDist}`,
  );
});
t('Twin Edge throws extra swords', () => {
  const g = freshOutlands();
  g.buffs.twin = 2;
  g.throwSword();
  assert.strictEqual(g.sideSwords.length, 2, 'one side blade per Twin Edge stack');
});
t('Rift Step recharges blink faster', () => {
  const a = freshOutlands();
  a.sw.state = 'flying'; // sword already thrown → blink actually blinks
  a.blink();
  const base = a.blinkCd;
  assert.ok(base > 0, 'base blink cd set');
  const b = freshOutlands();
  b.sw.state = 'flying';
  b.buffs.rift = 4;
  b.blink();
  assert.ok(b.blinkCd < base, `${b.blinkCd} vs ${base}`);
});
t('Venom poisons on hit; Siphon heals on hit', () => {
  const g = freshOutlands();
  g.buffs.venom = 2;
  g.hp = 60;
  g.spawnEnemy('hound', g.px + 40, g.py);
  const e = g.enemies[g.enemies.length - 1];
  e.hp = e.maxHp = 1000; // survive both probe hits
  g.hurtEnemy(e, 10, g.px, g.py, 0);
  assert.ok((e.poisonT ?? 0) > 0, 'poison applied');
  g.buffs.siphon = 4;
  const hpBefore = g.hp;
  g.hurtEnemy(e, 10, g.px, g.py, 0);
  assert.ok(g.hp > hpBefore, `healed ${hpBefore}→${g.hp}`);
});
t('Might raises outgoing damage; Fleet Foot raises speed', () => {
  const g = freshOutlands();
  const base = g.dmg(10);
  g.buffs.might = 2;
  assert.ok(Math.abs(g.dmg(10) - base * 1.3) < 1e-9);
  g.buffs.swiftness = 2;
  assert.ok(Math.abs(g.swiftMul() - 1.16) < 1e-9);
});

/* ───────────────── 9. balance + HUD ───────────────── */
console.log('balance + HUD:');
t('outlands mobs deal ×5 damage; battle unchanged', () => {
  const o = freshOutlands();
  o.spawnEnemy('snapper', 100, 100);
  assert.strictEqual(o.enemies[o.enemies.length - 1].dmg, 5);
  const b = new eng.Game();
  b.resize(VIEW_W, VIEW_H);
  b.mode = 'battle';
  b.reset();
  b.wave = 1;
  b.spawnEnemy('snapper', 100, 100);
  assert.strictEqual(b.enemies[b.enemies.length - 1].dmg, 1);
});
t('HUD carries hp/maxHp/credits/runTime/chest', () => {
  const g = freshOutlands();
  let hud = null;
  g.onHud = (h) => { hud = h; };
  g.hp = 100;
  g.credits = 42;
  g.runT = 75;
  g.emitHud();
  assert.ok(hud, 'hud emitted');
  assert.strictEqual(hud.mode, 'outlands');
  assert.strictEqual(hud.maxHp, 100);
  assert.strictEqual(hud.hp, 100);
  assert.strictEqual(hud.credits, 42);
  assert.strictEqual(hud.runTime, 75);
  g.chestPick = { kind: 'buff', options: ['a', 'b', 'c'] };
  g.emitHud();
  assert.deepStrictEqual(hud.chest, { kind: 'buff', options: ['a', 'b', 'c'] });
});
t('stack blessings always pay exactly ONE stack — never 2× or 4× jumps', () => {
  for (const [tier, expect] of [[1, 1], [2, 1], [3, 1]]) {
    const g = freshOutlands();
    g.chestPick = { kind: 'buff', options: ['twin'], tier };
    g.chooseChest(0);
    assert.strictEqual(g.buffs.twin, expect, `tier ${tier} Twin stacks`);
  }
  // cap still holds: tier III on an already-stocked buff clamps
  const c = freshOutlands();
  c.buffs.twin = 7;
  c.chestPick = { kind: 'buff', options: ['twin'], tier: 3 };
  c.chooseChest(0);
  assert.strictEqual(c.buffs.twin, 8, 'cap clamps the tier grant');
});
t('%-blessings grant fractionally: siphon = 5% / 10% / 5% by tier', () => {
  for (const [tier, pct] of [[1, 5], [2, 10], [3, 5]]) {
    const g = freshOutlands();
    g.chestPick = { kind: 'buff', options: ['siphon'], tier };
    g.chooseChest(0);
    assert.strictEqual(Math.round(g.buffs.siphon * 25), pct, `tier ${tier} siphon = ${pct}%`);
  }
  // never a double-dip: two tier-II picks = 20%, not a4× jump
  const g2 = freshOutlands();
  g2.chestPick = { kind: 'buff', options: ['siphon'], tier: 2 };
  g2.chooseChest(0);
  g2.chestPick = { kind: 'buff', options: ['siphon'], tier: 2 };
  g2.chooseChest(0);
  assert.strictEqual(Math.round(g2.buffs.siphon * 25), 20, 'two tier-II picks =20%, never doubled');
});
t('life steal:100% heals20 per blade hit and10 per other damage', () => {
  const g = freshOutlands();
  g.buffs.siphon = 4; // cap =100%
  g.maxHp = 100;
  g.spawnEnemy('hound', g.px + 40, g.py);
  const e = g.enemies[g.enemies.length - 1];
  e.hp = e.maxHp = 1000;
  g.hp = 1;
  g.hurtEnemy(e, 10, g.px, g.py, 0, false, true); // sword hit
  assert.strictEqual(Math.round(g.hp), 21, `sword hit must heal20 (got ${g.hp})`);
  g.hp = 1;
  g.hurtEnemy(e, 10, g.px, g.py, 0); // any other damage
  assert.strictEqual(Math.round(g.hp), 11, `other damage heals half —10 (got ${g.hp})`);
});
t('Twin Edge adds one sword per stack — up to 8 extras', () => {
  const g = freshOutlands();
  g.buffs.twin = 6;
  g.throwSword();
  assert.strictEqual(g.sideSwords.length, 6, 'six stacks → six side blades');
  const capped = freshOutlands();
  capped.buffs.twin = 99;
  capped.throwSword();
  assert.strictEqual(capped.sideSwords.length, 8, 'hard cap at 8 extras');
});
t('chests scatter across the world — never at the player\'s feet', () => {
  const g = freshOutlands();
  const minFar = Math.min(g.viewW, g.viewH) * 0.6;
  for (let i = 0; i < 6; i++) {
    g.dropChest(i % 2 ? 'sword' : 'buff');
    const c = g.chests[g.chests.length - 1];
    const d = Math.hypot(c.x - g.px, c.y - g.py);
    assert.ok(d >= minFar, `chest ${i} only ${Math.round(d)}px away (need ${Math.round(minFar)})`);
  }
});
t('Plating (armor) reduces incoming damage', () => {
  const g = freshOutlands();
  g.maxHp = g.hp = 1000;
  g.armor = 0;
  g.iframes = 0;
  g.hurtPlayer(50, g.px + 200, g.py);
  const plainLoss = 1000 - g.hp;
  assert.strictEqual(plainLoss, 50, 'baseline hit is full damage');
  const a = freshOutlands();
  a.maxHp = a.hp = 1000;
  a.armor = 0;
  a.buffs.armor = 5;
  a.iframes = 0;
  a.hurtPlayer(50, a.px + 200, a.py);
  const plated = 1000 - a.hp;
  assert.ok(plated <= 30.001, `plated loss ${plated} (want <=30)`);
  assert.ok(plated >= 29.999, `plated loss ${plated}`);
});
t('Thorns bites back at the attacker', () => {
  const g = freshOutlands();
  g.maxHp = g.hp = 1000;
  g.armor = 0;
  g.buffs.thorns = 5;
  g.iframes = 0;
  g.spawnEnemy('snapper', g.px + 60, g.py);
  const e = g.enemies[g.enemies.length - 1];
  e.hp = e.maxHp = 100;
  g.hurtPlayer(50, g.px + 60, g.py);
  assert.ok(e.hp < 100, `thorns did ${100 - e.hp} damage`);
  assert.ok(e.hp >= 100 - 50 * 0.3 * 5 - 0.001, 'reflect is 30% × stacks of the taken hit');
});
t('Prospect (bounty) multiplies kill credits', () => {
  const plain = freshOutlands();
  plain.credits = 0;
  plain.spawnEnemy('snapper', plain.px + 300, plain.py);
  plain.killEnemy(plain.enemies[plain.enemies.length - 1]);
  const base = plain.credits;
  assert.ok(base > 0, `base bounty ${base}`);
  const rich = freshOutlands();
  rich.credits = 0;
  rich.buffs.bounty = 4;
  rich.spawnEnemy('snapper', rich.px + 300, rich.py);
  rich.killEnemy(rich.enemies[rich.enemies.length - 1]);
  assert.strictEqual(rich.credits, Math.round(base * 2), `bounty ×2 got ${rich.credits}`);
});
t('Thunder Crit doubles damage on a lucky roll', () => {
  const g = freshOutlands();
  g.buffs.crit = 4;
  const orig = Math.random;
  try {
    Math.random = () => 0.001; // inside the 7%×4 = 28% window
    const crit = g.dmg(10);
    Math.random = () => 0.999; // outside any crit window
    const plain = g.dmg(10);
    assert.ok(Math.abs(crit - plain * 2) < 1e-9, `${crit} vs ${plain}`);
  } finally {
    Math.random = orig;
  }
});
t('Arc chains lightning to a nearby foe', () => {
  const g = freshOutlands();
  g.buffs.chain = 4;
  g.spawnEnemy('snapper', g.px + 200, g.py);
  g.spawnEnemy('snapper', g.px + 260, g.py);
  const a = g.enemies[g.enemies.length - 2];
  const b = g.enemies[g.enemies.length - 1];
  a.hp = a.maxHp = 100;
  b.hp = b.maxHp = 100;
  g.hurtEnemy(a, 20, g.px, g.py, 0);
  assert.ok(a.hp < 100, 'primary target hit');
  assert.ok(b.hp < 100, `chain did ${100 - b.hp} damage`);
});
t('Storm Aura pulses damage around the player', () => {
  const g = freshOutlands();
  g.buffs.aura = 4;
  g.spawnEnemy('snapper', g.px + 60, g.py);
  const e = g.enemies[g.enemies.length - 1];
  e.hp = e.maxHp = 100;
  step(g, 50); // > 0.7s pulse interval
  assert.ok(e.hp < 100, `aura pulsed for ${100 - e.hp}`);
});
t('Flame Ground leaves burning pools that scorch foes', () => {
  const g = freshOutlands();
  g.buffs.flameGround = 4;
  g.spawnEnemy('snapper', g.px + 30, g.py);
  const e = g.enemies[g.enemies.length - 1];
  e.hp = e.maxHp = 100;
  step(g, 30);
  assert.ok(g.scorches.length > 0, 'scorch pool dropped');
  assert.ok(e.hp < 100, `flame did ${100 - e.hp}`);
});
t('Quickthrow and Return and Throw speed the blade up', () => {
  const plain = freshOutlands();
  plain.throwSword();
  const baseV = Math.hypot(plain.sw.vx, plain.sw.vy);
  const fast = freshOutlands();
  fast.buffs.throwSpeed = 4;
  fast.throwSword();
  const fastV = Math.hypot(fast.sw.vx, fast.sw.vy);
  assert.ok(Math.abs(fastV / baseV - 1.48) < 1e-6, `throw ratio ${fastV / baseV}`);
  // return leg
  const mkReturning = (stacks) => {
    const g = freshOutlands();
    g.buffs.returnThrow = stacks;
    g.sw.state = 'returning';
    g.sw.x = g.px + 1000;
    g.sw.y = g.py;
    g.sw.trail.length = 0;
    return g;
  };
  const r0 = mkReturning(0);
  const r4 = mkReturning(4);
  step(r0, 8);
  step(r4, 8);
  const travelled0 = 1000 - (r0.sw.x - r0.px);
  const travelled4 = 1000 - (r4.sw.x - r4.px);
  assert.ok(Math.abs(travelled0 - 1250 * 8 / 60) < 1, `base return ${travelled0}`);
  assert.ok(Math.abs(travelled4 / travelled0 - 1.8) < 0.01, `boosted return ratio ${travelled4 / travelled0}`);
});
t('Storm Reach extends the blade\'s flight distance', () => {
  const g = freshOutlands();
  const base = g.sw.maxDist;
  g.chestPick = { kind: 'buff', options: ['reach'], tier: 1 };
  g.chooseChest(0);
  assert.ok(Math.abs(g.sw.maxDist - base * 1.08) < 1e-6, `${g.sw.maxDist} vs ${base * 1.08}`);
});
t('HUD carries a minimap with chests, portal, bosses, player', () => {
  const g = freshOutlands();
  let hud = null;
  g.onHud = (h) => { hud = h; };
  g.dropChest('buff');
  g.spawnOutlandsPortal();
  fillKillBar(g); // guardian on the field for the red boss blip
  step(g, 2);
  g.emitHud();
  assert.ok(hud.map, 'minimap missing');
  assert.strictEqual(hud.map.w, g.W);
  assert.strictEqual(hud.map.h, g.H);
  const blips = hud.map.blips;
  assert.ok(blips.some((b) => b.c === '#ffd166'), 'buff chest blip missing');
  assert.ok(blips.some((b) => b.c === '#ff4d6d'), 'guardian boss blip missing');
  const ringed = blips.find((b) => b.ring);
  assert.ok(ringed, 'portal must carry a minimap ring');
  assert.ok(Math.abs(ringed.x - g.portal.x) < 1 && Math.abs(ringed.y - g.portal.y) < 1, 'ring sits on the portal');
  assert.ok(blips.some((b) => b.c === '#ffffff'), 'player blip missing');
  const player = blips.find((b) => b.c === '#ffffff');
  assert.ok(Math.abs(player.x - g.px) < 1 && Math.abs(player.y - g.py) < 1);
  // non-outlands modes must not emit a minimap
  const b = new eng.Game();
  b.resize(VIEW_W, VIEW_H);
  b.mode = 'battle';
  b.reset();
  let battleHud = null;
  b.onHud = (h) => { battleHud = h; };
  b.emitHud();
  assert.strictEqual(battleHud.map, undefined);
});
t('off-screen portal reports its kill bar on the HUD; on-screen it stays out of the way', () => {
  const g = freshOutlands();
  g.spawnOutlandsPortal();
  let hud = null;
  g.onHud = (h) => { hud = h; };
  // camera pushed away from the portal → the bar must surface
  g.camX = g.portal.x - g.viewW - 80;
  g.camY = g.portal.y - g.viewH - 80;
  g.emitHud();
  assert.ok(hud.portalBar, 'off-screen portal must report its bar');
  assert.strictEqual(hud.portalBar.kills, 0, 'bar starts empty');
  assert.strictEqual(hud.portalBar.need, g.portalKillsNeed(), 'bar carries the tier need');
  assert.strictEqual(hud.portalBar.open, false, 'bar shows the seal');
  // camera back on the portal → world-space bar takes over, HUD bar rests
  g.camX = g.portal.x - g.viewW / 2;
  g.camY = g.portal.y - g.viewH / 2;
  g.emitHud();
  assert.strictEqual(hud.portalBar, undefined, 'no duplicate bar while the portal is in view');
  // opened state rides the same widget — guarded while the boss lives
  fillKillBar(g); // arms + spawns the guardian via the interact
  g.camX = g.portal.x - g.viewW - 80;
  g.emitHud();
  assert.ok(hud.portalBar && hud.portalBar.open, 'open state shows once the bar fills');
  assert.strictEqual(hud.portalBar.started, true, 'bar knows the fight was armed');
  assert.strictEqual(hud.portalBar.boss, true, 'bar must warn that the guardian still guards');
  g.killEnemy(g.enemies.find((e) => e.id === g.portalGuardId));
  g.emitHud();
  assert.strictEqual(hud.portalBar.boss, false, 'guard flag clears with the kill');
  assert.strictEqual(hud.portalBar.started, true, 'still marked as started — ENTER state');
});
t('blink/slash are blocked while a choice is pending', () => {
  const g = freshOutlands();
  g.chestPick = { kind: 'buff', options: ['a', 'b', 'c'] };
  g.blinkCd = 0;
  g.slashCd = 0;
  g.blink();
  g.slash();
  assert.strictEqual(g.blinkCd, 0, 'blink must not fire');
  assert.strictEqual(g.slashCd, 0, 'slash must not fire');
});

/* ───────────────── round-7: storm director + chest pool ───────────────── */
console.log('storm director:');
t('storm level:1 at drop-in, +1 per minute, god at10 minutes', () => {
  const g = freshOutlands();
  assert.strictEqual(g.stormLevel(), 1, 'starts at storm1');
  g.runT = 4 * 60;
  assert.strictEqual(g.stormLevel(), 5, 'minute4 → storm5');
  g.runT = 9 * 60 + 59;
  assert.strictEqual(g.stormLevel(), 10, 'approaching10 min → god');
  g.runT = 60 * 60;
  assert.strictEqual(g.stormLevel(), 10, 'capped at god');
});
t('STORM GOD banner fires once when the clock passes10 minutes', () => {
  const g = freshOutlands();
  g.runT = 599.96;
  step(g, 4);
  assert.ok(g.stormGodShown, 'god flag set at the10-minute mark');
  assert.ok(g.waveBanner > 0, 'banner shown');
  assert.ok(String(g.waveBannerText).length > 0, 'banner text present');
  g.runT = 700;
  step(g, 4);
  assert.ok(g.stormGodShown, 'flag stays set (never re-fires)');
});
t('spawn cap grows with the storm — god floods past the old phase cap', () => {
  const g = freshOutlands();
  g.runT = 599; // next tick enters god territory
  step(g, 3600); //60s of god-rate spawning
  const mobs = g.enemies.length;
  assert.ok(mobs > 5, `old cap would starve the field (got ${mobs})`);
  assert.ok(mobs <= 25, `hard cap25 respected (got ${mobs})`);
});
t('portals demand +50 kills per map round (was +10)', () => {
  const g = freshOutlands();
  assert.strictEqual(g.portalKillsNeed(), 50, 'map1 =50');
  g.mapTier = 2;
  assert.strictEqual(g.portalKillsNeed(), 100, 'map2 =100');
  g.mapTier = 4;
  assert.strictEqual(g.portalKillsNeed(), 200, 'map4 =200');
});
console.log('chest pool:');
t('maxed blessings never appear — and an all-maxed chest becomes a supply cache', () => {
  const g = freshOutlands();
  g.credits = 500;
  const keys = ['atkSpd','twin','venom','siphon','rift','swiftness','might','fortitude',
    'aura','flameGround','armor','throwSpeed','returnThrow','thorns','crit','chain','bounty','reach'];
  for (const k of keys) g.applyOutBuff(k, 99); // clamps to the raised caps
  const opts = g.pickChestOptions('buff');
  assert.strictEqual(opts.length, 0, `all maxed → empty pool, got ${JSON.stringify(opts)}`);
  // open a chest: refund + heal + score, no dead choice UI
  g.hp = 40;
  const score0 = g.score;
  const cred0 = g.credits;
  g.dropChest('buff', 2);
  const c0 = g.chests.length;
  g.px = g.chests[g.chests.length - 1].x;
  g.py = g.chests[g.chests.length - 1].y;
  step(g, 3);
  assert.strictEqual(g.chests.length, c0 - 1, 'chest consumed');
  assert.strictEqual(g.chestPick, null, 'no choice UI with an empty pool');
  assert.ok(g.hp > 40, `supply heal lands (hp=${g.hp})`);
  assert.ok(g.score > score0, `supply score lands (${score0} → ${g.score})`);
  assert.strictEqual(g.credits, cred0, 'entry fee refunded');
  // partially-filled book: maxed stacks excluded, choices still offered
  const g2 = freshOutlands();
  g2.buffs = { atkSpd: 10, crit: 8 }; // both AT the new caps
  const o2 = g2.pickChestOptions('buff');
  assert.strictEqual(o2.length, 3, `three live choices, got ${JSON.stringify(o2)}`);
  assert.ok(!o2.includes('atkSpd') && !o2.includes('crit'), 'maxed stacks excluded');
});

/* ───────────────── 12. round-9: cloud arena + storm gods ───────────────── */
console.log('cloud arena + storm gods:');
t('outlands HP ramps aggressively with the map', () => {
  const a = freshOutlands();
  a.mapTier = 1;
  a.spawnEnemy('brute', 100, 100);
  const hp1 = a.enemies[0].maxHp;
  const b = freshOutlands();
  b.mapTier = 5;
  b.spawnEnemy('brute', 100, 100);
  const hp5 = b.enemies[0].maxHp;
  assert.ok(hp5 >= hp1 * 2.5, `map5 brute hp ${hp5} must dwarf map1 ${hp1}`);
});

t('every 3rd map opens the cloud arena — duel first, then the map', () => {
  const g = freshOutlands();
  g.mapTier = 2;
  g.px = 500;
  g.py = 400;
  fillKillBar(g); // arms + guardian on map 2
  g.killEnemy(g.enemies.find((e) => e.id === g.portalGuardId));
  // Test-only isolation: a randomly scattered chest that happens to sit
  // within the 52px open-radius of the gate opens a choice in the next
  // frame — and (by design) tryPortalInteract yields to it. This test
  // covers the portal/duel flow, not chest placement (~0.1% layout flake).
  g.chests.length = 0;
  step(g, 1);
  assert.strictEqual(g.portalPrompt, 'enter', 'guardian down → enter prompt');
  assert.ok(g.tryPortalInteract(), 'step through');
  assert.strictEqual(g.mapTier, 3, 'arrived on map 3');
  assert.ok(g.arena, 'cloud arena engaged');
  assert.strictEqual(g.mapSkin.id, 'clouds', 'neon sky skin');
  const god = g.enemies.find((e) => e.god);
  assert.ok(god, 'a storm god awaits');
  assert.strictEqual(god.kind, 'stormfather', 'map 3 = Stormfather');
  assert.strictEqual(g.chests.length, 0, 'no chests until the god falls');
  assert.ok(!g.portal, 'no exit until the god falls');
  const before = g.enemies.length;
  step(g, 120); // 2s of duel
  assert.strictEqual(g.enemies.length, before, 'no horde spawns during the duel');
  g.killEnemy(g.enemies.find((e) => e.god));
  assert.ok(!g.arena, 'arena released');
  assert.strictEqual(g.mapTier, 4, 'the duel WAS map 3 — straight into map 4');
  assert.ok(g.mapSkin.id !== 'clouds', 'left the cloud realm behind');
  assert.ok(g.chests.length > 0, 'map 4 lays out its chests');
  assert.ok(g.portal, 'map 4 has its exit');
  assert.deepStrictEqual(g.defeatedGods, ['stormfather'], 'the fallen god is remembered');
  const pool = g.survPool(0);
  assert.ok(pool.includes('stormfather'), 'risen god walks map 4');
  assert.ok(!pool.includes('snapper'), 'map 4 has no small fry');
});

/* ── the rage window is absolute: DoT ticks may not slip past it ── */
t('the rage window stops DoT ticks too — poison never slips past invulnerability', () => {
  const g = freshOutlands();
  const god = g.spawnGod('typhon');
  god.hp = 500;
  god.invulnT = 0;
  god.godRage = true;
  const before = god.hp;
  g.rawDamage(god, 999, true); // venom / aura / lava / thorns / smite tick
  assert.strictEqual(god.hp, before, 'DoT tick ignored during the rage window');
  god.godRage = false;
  g.rawDamage(god, 50, true);
  assert.ok(god.hp < before, 'DoT lands once the rage window closes');
});

/* ── duel-god projectiles carry the boss damage (they shipped dmg-less → always 1) ── */
t('duel-god projectiles carry the boss damage — no more 1-damage orbs', () => {
  const g = freshOutlands();
  const god = g.spawnGod('typhon');
  const p0 = g.projs.length;
  g.godKit(god, false);
  const added = g.projs.slice(p0);
  assert.ok(added.length > 0, 'kit fired');
  for (const pr of added) assert.strictEqual(pr.dmg, god.dmg, 'orb carries boss damage, not 1');
});

/* ── pool god kit: telegraphed smite, few heavy orbs, a blink — never orb spam ── */
t('pool god kit: telegraphed smite, exactly three heavy orbs, a blink', () => {
  const g = freshOutlands();
  const god = g.spawnGod('typhon');
  // cast 0 — judgment smite
  const z0 = g.zones.length;
  god.mechA = 0;
  g.poolGodKit(god);
  const zone = g.zones[g.zones.length - 1];
  assert.strictEqual(g.zones.length, z0 + 1, 'smite zone spawned');
  assert.ok(zone.dur > 0 && zone.kind === 'burst', 'telegraphed burst zone');
  assert.ok(zone.dmg >= god.dmg, 'smite carries boss damage');
  // cast 1 — heavy trident fan
  const p0 = g.projs.length;
  god.mechA = 1;
  g.poolGodKit(god);
  const orbs = g.projs.slice(p0);
  assert.strictEqual(orbs.length, 3, 'exactly three orbs — never dozens');
  for (const pr of orbs) {
    assert.strictEqual(pr.dmg, god.dmg, 'orb carries boss damage');
    assert.ok(pr.r >= 20, 'heavy orb');
  }
  // cast 2 — blink closes toward the player
  g.px = g.W / 2;
  g.py = g.H / 2;
  god.x = g.px - 450;
  god.y = g.py;
  god.mechA = 2;
  g.poolGodKit(god);
  const gap = Math.hypot(god.x - g.px, god.y - g.py);
  assert.ok(gap < 320 && gap > 100, `blink closes to ${Math.round(gap)}px`);
});

t('arena god: transform at 50%, invulnerable rage at 25%, then vulnerable', () => {
  const g = freshOutlands();
  const god = g.spawnGod('typhon');
  assert.strictEqual(god.god, true, 'duel god flagged');
  assert.strictEqual(god.godForm ?? 1, 1, 'base form at full health');
  step(g, 2);
  assert.strictEqual(god.godForm ?? 1, 1, 'still base above half');
  god.hp = Math.floor(god.maxHp * 0.5) - 1;
  step(g, 2);
  assert.strictEqual(god.godForm, 2, 'transformed at 50%');
  assert.ok((god.godGrow ?? 1) <= 1, 'growth animates — no teleport-swap');
  god.hp = Math.floor(god.maxHp * 0.25) - 1;
  step(g, 2);
  assert.strictEqual(god.godRage, true, 'rage opens at 25%');
  assert.strictEqual(god.godForm, 3, 'third phase flagged');
  const hp = god.hp;
  g.hurtEnemy(god, 99999, g.px, g.py, 0, false, true);
  assert.strictEqual(god.hp, hp, 'NO damage lands during the rage');
  god.godRageT = 0.01;
  step(g, 2);
  assert.strictEqual(god.godRage, false, 'rage expires after its window');
  g.hurtEnemy(god, 50, g.px, g.py, 0, false, true);
  assert.ok(god.hp < hp, 'damage lands once the rage breaks');
});

t('map15 god falls → the campaign ends and the world freezes', () => {
  const g = freshOutlands();
  let won = 0;
  g.onOutlandsWin = () => { won++; };
  g.mapTier = 15;
  const god = g.spawnGod('typhon');
  g.killEnemy(god);
  assert.strictEqual(won, 1, 'victory hook fired once');
  assert.strictEqual(g.outlandsWon, true, 'campaign marked won');
  assert.strictEqual(g.defeatedGods.filter((k) => k === 'typhon').length, 1, 'single remembrance');
  const t0 = g.runT;
  step(g, 60);
  assert.strictEqual(g.runT, t0, 'the world freezes behind the victory screen');
});

t('score cue mutes the music-bus pickup sting', () => {
  music.setCues(['score']);
  assert.strictEqual(music.action('pickup'), true, 'muted: action reports played, no sfx fallback');
  music.setCues([]);
  assert.strictEqual(music.action('pickup'), false, 'classic mode falls back to the sfx twin');
});

/* ───────────────── 13. round-10: chest tiers, god scaling, stats ───────────────── */
console.log('chest tiers + god scaling:');
t('chest tiers: weak-only I, no GOOD in II, two GOOD + one mid in III', () => {
  const g = freshOutlands();
  for (let k = 0; k < 5; k++) {
    const o1 = g.pickChestOptions('buff', 1);
    assert.ok(o1.length > 0, 'tier I always offers choices');
    o1.forEach((o) => assert.strictEqual(eng.buffClassOf(o), 'weak', `T1 offered ${o}`));
    const o2 = g.pickChestOptions('buff', 2);
    assert.ok(o2.length > 0, 'tier II always offers choices');
    o2.forEach((o) => assert.notStrictEqual(eng.buffClassOf(o), 'good', `T2 leaked GOOD ${o}`));
  }
  const o3 = g.pickChestOptions('buff', 3);
  const goods = o3.filter((o) => eng.buffClassOf(o) === 'good');
  const mids = o3.filter((o) => eng.buffClassOf(o) === 'mid');
  assert.strictEqual(goods.length, 2, `tier III = two GOOD, got ${JSON.stringify(o3)}`);
  assert.strictEqual(mids.length, 1, 'tier III = one from the two-tier bench');
});

t('grants: one blessing per chest — % buffs 5/10/5, stack buffs always one', () => {
  for (const [tier, pct] of [[1, 5], [2, 10], [3, 5]]) {
    const g = freshOutlands();
    g.chestPick = { kind: 'buff', options: ['siphon'], tier, now: {}, caps: {} };
    g.chooseChest(0);
    assert.strictEqual(Math.round((g.buffs.siphon ?? 0) * 25), pct, `T${tier} siphon =${pct}%`);
  }
  for (const tier of [1, 2, 3]) {
    const g = freshOutlands();
    g.chestPick = { kind: 'buff', options: ['twin'], tier, now: {}, caps: {} };
    g.chooseChest(0);
    assert.strictEqual(g.buffs.twin, 1, `T${tier} Twin = one sword`);
  }
});

t('god HP scales with the player build — never a one-shot', () => {
  const orig = Math.random;
  try {
    Math.random = () => 0.999; // deterministic: no crit rolls
    const plain = freshOutlands();
    const a = plain.spawnGod('stormfather');
    const buffed = freshOutlands();
    buffed.buffs.might = 6;
    const b = buffed.spawnGod('stormfather');
    assert.ok(b.maxHp > a.maxHp, `buffed god ${b.maxHp} > plain ${a.maxHp}`);
    assert.ok(b.maxHp >= Math.floor(buffed.dmg(1) * 30), `≥30 full hits (${b.maxHp} vs ${buffed.dmg(1)})`);
  } finally {
    Math.random = orig;
  }
});

t('stat lines are clean and correct', () => {
  assert.strictEqual(eng.buffStatLine('siphon', 4), '100%', 'life steal at cap');
  assert.strictEqual(eng.buffStatLine('fortitude', 2), '+50 HP');
  assert.strictEqual(eng.buffStatLine('twin', 3), '+3');
});

t('outlands big units carry the 30-hit floor — pool bosses never one-shot', () => {
  const orig = Math.random;
  try {
    Math.random = () => 0.999; // deterministic: no crit rolls
    const g = freshOutlands();
    const per = g.dmg(1);
    g.spawnEnemy('stormfather', 240, 200);
    const god = g.enemies[g.enemies.length - 1];
    assert.ok(god.hp >= Math.floor(per * 30), `pool god ${god.hp} < ${per}×30 floor`);
    g.spawnEnemy('boss_warden', 300, 240);
    const guard = g.enemies[g.enemies.length - 1];
    assert.ok(guard.hp >= Math.floor(per * 30), `guardian ${guard.hp} < ${per}×30 floor`);
  } finally {
    Math.random = orig;
  }
});

t('hits never phase you — only the revive grants i-frames', () => {
  const g = freshOutlands();
  g.maxHp = g.hp = 1000;
  g.armor = 0;
  g.iframes = 0;
  g.hurtPlayer(50, g.px + 200, g.py);
  assert.ok(1000 - g.hp >= 50, 'the hit landed');
  assert.strictEqual(g.iframes, 0, 'no i-frames after a hit — bursts can kill');
  assert.ok(g.canRevive, 'revive still available');
  g.revive();
  assert.strictEqual(g.iframes, 2, 'the revive is the only phase');
});

rmSync(outDir, { recursive: true, force: true });
console.log(`\n${passed} passed${process.exitCode ? ' (with failures)' : ''}`);
