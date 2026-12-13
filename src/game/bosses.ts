/**
 * Boss encounter foundation — data driven, no gameplay logic here.
 *
 *  · MECHANICS   — the 50 wave-keyed encounter mechanics (wave 5 → boss 1 …
 *                  wave 250 → boss 50). The mechanic for a wave is pure
 *                  arithmetic, so it is identical across runs and cycles
 *                  after wave 250 (wave 255 → mechanic 1 again).
 *  · Appearance  — visual identity only. Seeded by (runSeed, wave) so it
 *                  differs between runs, stays fixed for the whole encounter
 *                  and can NEVER affect combat statistics: the object holds
 *                  colors and cosmetic indices only.
 *  · BOSS_HP_EXP — sub-linear weapon scaling exponent for boss HP.
 *                  Tuned so the end-game 10× blade still needs a real
 *                  fight (wave bosses ≈17 hits) while the starter stays
 *                  ≈23 and weak blades ≈25 — every sword gets its own
 *                  boss health bar, but no sword melts a boss.
 */

export type MechanicId =
  // Tier 1 — fundamental combat (waves 5–50)
  | 'heavy_strike'
  | 'double_slash'
  | 'shield_guard'
  | 'charging_attack'
  | 'counter_stance'
  | 'ground_slam'
  | 'quick_combo'
  | 'healing_phase'
  | 'rotating_attack'
  | 'rage_transformation'
  // Tier 2 — positioning and reactions (waves 55–100)
  | 'teleport_behind'
  | 'fake_teleport'
  | 'sword_throw'
  | 'shadow_clone'
  | 'trap_placement'
  | 'disarming_strike'
  | 'dash_combo'
  | 'vanishing_attack'
  | 'delayed_explosion'
  | 'multi_stage_rage'
  // Tier 3 — combat mastery (waves 105–150)
  | 'parry_duel'
  | 'mirror_fighter'
  | 'armor_break'
  | 'weapon_disruption'
  | 'arena_hazards'
  | 'berserker_rush'
  | 'counter_counter'
  | 'attack_directions'
  | 'weak_point_rotation'
  | 'adaptive_rage'
  // Tier 4 — elite combat (waves 155–200)
  | 'delayed_attacks'
  | 'teleport_chain'
  | 'sword_magnetism'
  | 'false_vulnerability'
  | 'arena_confinement'
  | 'projectile_deflection'
  | 'summoned_guards'
  | 'stance_switching'
  | 'precision_counter'
  | 'overdrive'
  // Tier 5 — master encounters (waves 205–250)
  | 'attack_prediction'
  | 'reversal'
  | 'dual_phase'
  | 'moving_weak_points'
  | 'clone_combination'
  | 'perfect_dodge'
  | 'arena_transformation'
  | 'weapon_challenge'
  | 'final_judgment'
  | 'final_boss';

export interface BossMechanic {
  id: MechanicId;
  /** Boss encounter wave — always a multiple of 5. */
  wave: number;
  tier: 1 | 2 | 3 | 4 | 5;
}

/** Flat, positional table: index i is boss i+1 at wave (i+1)×5. */
export const MECHANICS: BossMechanic[] = (
  [
    ['heavy_strike', 1],
    ['double_slash', 1],
    ['shield_guard', 1],
    ['charging_attack', 1],
    ['counter_stance', 1],
    ['ground_slam', 1],
    ['quick_combo', 1],
    ['healing_phase', 1],
    ['rotating_attack', 1],
    ['rage_transformation', 1],
    ['teleport_behind', 2],
    ['fake_teleport', 2],
    ['sword_throw', 2],
    ['shadow_clone', 2],
    ['trap_placement', 2],
    ['disarming_strike', 2],
    ['dash_combo', 2],
    ['vanishing_attack', 2],
    ['delayed_explosion', 2],
    ['multi_stage_rage', 2],
    ['parry_duel', 3],
    ['mirror_fighter', 3],
    ['armor_break', 3],
    ['weapon_disruption', 3],
    ['arena_hazards', 3],
    ['berserker_rush', 3],
    ['counter_counter', 3],
    ['attack_directions', 3],
    ['weak_point_rotation', 3],
    ['adaptive_rage', 3],
    ['delayed_attacks', 4],
    ['teleport_chain', 4],
    ['sword_magnetism', 4],
    ['false_vulnerability', 4],
    ['arena_confinement', 4],
    ['projectile_deflection', 4],
    ['summoned_guards', 4],
    ['stance_switching', 4],
    ['precision_counter', 4],
    ['overdrive', 4],
    ['attack_prediction', 5],
    ['reversal', 5],
    ['dual_phase', 5],
    ['moving_weak_points', 5],
    ['clone_combination', 5],
    ['perfect_dodge', 5],
    ['arena_transformation', 5],
    ['weapon_challenge', 5],
    ['final_judgment', 5],
    ['final_boss', 5],
  ] as const
).map(([id, tier], i) => ({ id: id as MechanicId, wave: (i + 1) * 5, tier: tier as 1 | 2 | 3 | 4 | 5 }));

export const BOSS_MECHANIC_COUNT = 50;

/** Mechanic index (0-based) for any boss wave — cycles forever after wave 250. */
export function mechanicIndexForWave(wave: number): number {
  const idx = Math.floor(wave / 5) - 1;
  return ((idx % BOSS_MECHANIC_COUNT) + BOSS_MECHANIC_COUNT) % BOSS_MECHANIC_COUNT;
}

/** The encounter mechanic tied deterministically to a wave. */
export function mechanicForWave(wave: number): BossMechanic {
  return MECHANICS[mechanicIndexForWave(wave)];
}

/**
 * Boss HP = baseHp × BOSS_HP_MULT × swordDmg^BOSS_HP_EXP × cycleBonus.
 *
 * Review targets (slash strikes to kill, wave-5 warden):
 *   0.5× = 41 · 1× = 39 · 2.5× = 35 · 10× = 31   — floor of 30 strikes
 *   on EVERY boss with EVERY sword, while stronger blades still shave
 *   ~20% off the fight. The old 0.6 curve let the 10× legend kill wave
 *   bosses in ~9 hits; 0.87 still bottomed out at 17. This pair is the
 *   reviewed "no boss melts" model.
 */
export const BOSS_HP_EXP = 0.9;
/** Global boss HP multiplier — lifts the lowest chassis (warden 45)
 *  above the 30-strike floor at the strongest sword. */
export const BOSS_HP_MULT = 1.7;

/* ------------------------------------------------------------------ looks */

/** Display-only visual identity. Colors + cosmetic indices — never stats. */
export interface BossAppearance {
  /** Base body silhouette (0–4). */
  body: number;
  /** Head ornament: 0 none, 1 crown, 2 horns, 3 thorn ring. */
  ornament: number;
  /** Chest glyph: 0 none, 1 fangs, 2 claw gashes — no cross-like emblems. */
  glyph: number;
  accent: string;
  glow: string;
  eye: string;
  trim: string;
  glyphColor: string;
}

/**
 * Hand-authored palettes — curated for contrast against dark arenas and the
 * map-skin body fill, so random combinations stay readable by construction.
 */
const PALETTES: ReadonlyArray<Omit<BossAppearance, 'body' | 'ornament' | 'glyph'>> = [
  { accent: '#7af5ff', glow: '#57e6ff', eye: '#ffffff', trim: '#ffd166', glyphColor: '#bff6ff' },
  { accent: '#ff4d6d', glow: '#ff2e55', eye: '#ffe9ee', trim: '#ffb3c0', glyphColor: '#ffd9e0' },
  { accent: '#ad87ff', glow: '#8b5cf6', eye: '#f5eeff', trim: '#c9a6ff', glyphColor: '#e2d4ff' },
  { accent: '#ffd166', glow: '#ffb833', eye: '#fff6da', trim: '#ff8a3d', glyphColor: '#ffe9b8' },
  { accent: '#6dffb0', glow: '#34d399', eye: '#eafff4', trim: '#79f2ff', glyphColor: '#c8ffe6' },
  { accent: '#ff8a3d', glow: '#ff5c38', eye: '#fff1e2', trim: '#ffd166', glyphColor: '#ffe0c2' },
  { accent: '#52b5ff', glow: '#389af2', eye: '#eaf4ff', trim: '#c9a6ff', glyphColor: '#d8ecff' },
  { accent: '#ff5ee2', glow: '#e63bb8', eye: '#ffeaf9', trim: '#a97bff', glyphColor: '#ffd6f4' },
  { accent: '#9e5eff', glow: '#7c3aed', eye: '#f4ecff', trim: '#5effcf', glyphColor: '#ded0ff' },
  { accent: '#00ffd5', glow: '#00cca8', eye: '#e6fff9', trim: '#79f2ff', glyphColor: '#b3fff0' },
  { accent: '#ff5522', glow: '#e63e19', eye: '#fffae6', trim: '#aaff66', glyphColor: '#ffd9c4' },
  { accent: '#c9fbff', glow: '#9be9ff', eye: '#ffffff', trim: '#a97bff', glyphColor: '#e8fdff' },
];

/** Small deterministic PRNG — no Math.random inside appearance selection. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mix run seed + wave into one uint32 (different runs → different looks). */
function hashSeed(runSeed: number, wave: number): number {
  let h = (runSeed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (wave + 0x85ebca6b), 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Appearance for one encounter: stable for (runSeed, wave), different across
 * runs. Cosmetic fields only — safe to render, impossible to stat-roll.
 */
export function appearanceFor(runSeed: number, wave: number): BossAppearance {
  const rnd = mulberry32(hashSeed(runSeed, wave));
  const p = PALETTES[Math.min(PALETTES.length - 1, Math.floor(rnd() * PALETTES.length))];
  return {
    body: Math.floor(rnd() * 5),
    ornament: Math.floor(rnd() * 4),
    glyph: Math.floor(rnd() * 3),
    accent: p.accent,
    glow: p.glow,
    eye: p.eye,
    trim: p.trim,
    glyphColor: p.glyphColor,
  };
}
