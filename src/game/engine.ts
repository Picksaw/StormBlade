import { sfx, music } from './audio';
import { clamp, dist, lerp, rand, randInt, segDist, smooth, TAU } from './core';
import { coinsForScore } from './meta';
import { STR, type Lang } from './i18n';
import { alphabetFor, wordPool, type WordLen } from './words';
import { DEFAULT_POWER, MAP_SKINS, RUSH_BLADES, SWORD_SKINS, rushBladeById, swordPowerOf, type MapSkin, type RushBlade, type SwordPower } from './skins';
import { appearanceFor, BOSS_HP_EXP, BOSS_HP_MULT, MECHANICS, mechanicForWave, type BossAppearance, type MechanicId } from './bosses';
import { tgHaptic } from './telegram';
import type { Input } from './input';

export type OrbKind =
  | 'might'
  | 'zap'
  | 'surge'
  | 'tri'
  | 'freeze'
  | 'score2x'
  | 'blink_free'
  | 'speed_boost'
  | 'slow_mo'
  | 'hyper_speed'
  | 'ghost_pass'
  | 'magnet'
  | 'shield_orb';
export interface Orb {
  kind: OrbKind;
  x: number;
  y: number;
  t: number;
  life: number;
}

export type GameState = 'menu' | 'playing' | 'paused' | 'over';
export type EnemyKind =
  | 'snapper'
  | 'hound'
  | 'wisp'
  | 'brute'
  | 'phantom'
  | 'goliath'
  | 'weaver'
  | 'apex'
  | 'boss_warden'
  | 'boss_gargoyle'
  | 'boss_serpent'
  | 'boss_colossus'
  | 'boss_sovereign'
  // Outlands storm gods — elite duelists from map 3, arena bosses every 3 maps
  | 'stormfather'
  | 'skyhunter'
  | 'aegis'
  | 'gorgon'
  | 'typhon';

export const isBoss = (k: EnemyKind) =>
  k === 'boss_warden' || k === 'boss_gargoyle' || k === 'boss_serpent' || k === 'boss_colossus' || k === 'boss_sovereign';

/** The five storm gods — outlands-only elites and cloud-arena duelists. */
export const GOD_KINDS: EnemyKind[] = ['stormfather', 'skyhunter', 'aegis', 'gorgon', 'typhon'];
export const isElite = (k: EnemyKind) => GOD_KINDS.includes(k);
/** Arena duel for map N (every 3rd map up to the map-15 final). */
export const GOD_FOR_MAP: Record<number, EnemyKind> = {
  3: 'stormfather', 6: 'skyhunter', 9: 'aegis', 12: 'gorgon', 15: 'typhon',
};

export interface Enemy {
  id: number;
  kind: EnemyKind;
  /** Outlands mini boss marker for the minimap. */
  mini?: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  score: number;
  state: 'spawn' | 'chase' | 'wind' | 'dash' | 'rest';
  t: number;
  cd: number;
  hitFlash: number;
  angle: number;
  wob: number;
  aimX: number;
  aimY: number;
  lastHitId: number;
  contactCd: number;
  squash: number;
  legPhase: number;
  poisonT?: number; // damage over time
  poisonDmg?: number;
  burnT?: number;
  burnDmg?: number;
  chillT?: number; // frost slow
  frozenT?: number; // held completely still by a frost blade
  tickT?: number;
  /** Boss rage phase: stands still, fires patterns, lasts 7s. */
  rage?: boolean;
  rageT?: number;
  /** Rage fires once per encounter; enrage pressure persists afterwards. */
  rageDone?: boolean;
  /** Wave-keyed encounter mechanic (bosses only). */
  mech?: MechanicId;
  /** Randomized visual identity — display only, never affects combat. */
  app?: BossAppearance;
  /** Protected mechanic sequence: every damage source is rejected while > 0. */
  invulnT?: number;
  /** Mechanic sub-state: phase index (meaning is per-mechanic). */
  mechPhase?: number;
  /** Mechanic phase timer (seconds). Always initialized at spawn. */
  mechT: number;
  /** Mechanic scratch flag (e.g. "player was hit during this strike"). */
  mechFlag?: boolean;
  /** Counter window for the player (seconds remaining). */
  counterT?: number;
  /** Boss has vanished (teleport) — untargetable and undrawn. */
  hidden?: boolean;
  /** Storm-god state (outlands elites + arena duels). */
  god?: boolean;
  /**1 = base, 2 = transformed (≥50%), 3 = enraged (≤25%, invulnerable). */
  godForm?: 1 | 2 | 3;
  /** Rage window: the god takes NO damage and only unleashes massive attacks. */
  godRage?: boolean;
  godRageT?: number;
  /** Transform animation 0→1 (visual growth, never a teleport-swap). */
  godGrow?: number;
  /** Mechanic scratch counters (meaning is per-mechanic). */
  mechA: number;
  mechB: number;
  mechC: number;
  /** Ids of mechanic-owned minions/clones (summons, shadows). */
  mechIds?: number[];
  /** Locked strike-lane telegraph timer (seconds). */
  laneT?: number;
  /** Stun-break system: seconds of remaining control immunity. */
  stunResT?: number;
  /** Sliding window (seconds) counting recent freeze applications. */
  stunWinT?: number;
  /** Freeze applications landed inside the current window. */
  stunHits?: number;
  /** Total frozen seconds applied inside the current window. */
  stunAccum?: number;
  /** Breaking free — fleeing the player (set by stunBreak). */
  fleeT?: number;
  /** double_slash blade paths — telegraphed lanes that sweep and re-aim. */
  mechLanes?: SlashLane[];
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  drag: number;
  grav: number;
  kind: 0 | 1 | 2; // 0 spark(line) 1 mote(glow) 2 shard(tri)
  rot: number;
  vr: number;
}

export interface Ring {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  max: number;
  color: string;
  width: number;
}

export interface Bolt {
  pts: number[];
  life: number;
  max: number;
  color: string;
  width: number;
}

export interface FloatText {
  x: number;
  y: number;
  vy: number;
  life: number;
  max: number;
  text: string;
  color: string;
  size: number;
}

export interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  t: number;
}

export interface Pickup {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  t: number;
}

export interface Proj {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  t: number;
  /** Seconds until a returning boss blade reverses toward its owner. */
  back?: number;
  /** Owner enemy id — after `back`, the blade homes back to them. */
  ownerId?: number;
  /** Damage on hit — mechanic shots hit at the boss's contact damage
   *  (legacy chassis shots omit this and keep the classic 1). */
  dmg?: number;
}

export interface SpawnMark {
  x: number;
  y: number;
  t: number;
  dur: number;
  kind: EnemyKind;
}

/** A blade path for the double_slash mechanic: a lane that telegraphs,
 *  sweeps fast once, then repositions onto the player and sweeps again. */
export interface SlashLane {
  ox: number;
  oy: number;
  dx: number;
  dy: number;
  len: number;
  /** perpendicular offset from the boss (keeps the two lanes parallel). */
  off: number;
  warn: number;
  sweep: number;
  t: number;
  hit: boolean;
  /**0 = first pass,1 = re-aimed second pass,2 = spent. */
  pass: number;
}

/** Telegraphed ground danger zone (boss mechanics) — fires after `dur`. */
export interface DangerZone {
  x: number;
  y: number;
  r: number;
  t: number;
  dur: number;
  dmg: number;
  /** Owning enemy id — cleared if the boss dies. */
  owner: number;
  kind: 'slam' | 'burst' | 'trap' | 'field';
  /** Trap arm delay (traps only) — harmless until armed. */
  arm?: number;
}

export interface SideSword {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  travelled: number;
  maxDist: number;
  hits: Set<number>;
  trail: { x: number; y: number; a: number }[];
}

export type ObstacleKind = 'wall_gap' | 'laser_gate' | 'spike_block' | 'crusher_row';
export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  gapX: number;
  gapW: number;
  gateOpen?: boolean;
  gateT?: number;
  gatePeriod?: number;
  passed: boolean;
  hp?: number;
  maxHp?: number;
  flash?: number;
  dead?: boolean;
}

/** A rare gem pickup — premium currency, spawns in every mode. */
export interface Gem {
  x: number;
  y: number;
  t: number;
  life: number;
}

/** Burning lava left behind when a magma blade blinks. */
export interface LavaPool {
  x: number;
  y: number;
  r: number;
  life: number;
  max: number;
  tick: number;
  color: string;
}

/** A floating letter you teleport onto in Lexicon mode. */
export interface LetterPickup {
  id: number;
  ch: string;
  x: number;
  y: number;
  t: number;
  wanted: boolean; // part of the target word (decoys are false)
  taken: boolean;
  /** Imposter: looks like a needed letter but costs HP and burns the clock. */
  imposter?: boolean;
}

/** A blade lying in the lane in Blade Rush — grab it to swap weapons. */
export interface BladeDrop {
  id: string;
  x: number;
  y: number;
  t: number;
}

export interface Hud {
  mode: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands';
  phase?: number;
  target?: string;
  typed?: string;
  wordsDone?: number;
  wordsFailed?: number;
  wordTime?: number;
  wordTimeMax?: number;
  gems?: number;
  streak?: number;
  streakT?: number;
  combos?: number;
  score: number;
  wave: number;
  hp: number;
  maxHp: number;
  combo: number;
  mult: number;
  kills: number;
  charge: number;
  overcharge: number;
  might: number;
  tri: number;
  freeze: number;
  score2x: number;
  blinkFree: number;
  speedBoost: number;
  slowMo: number;
  hyperSpeed: number;
  ghostPass: number;
  magnet: number;
  shieldOrb: number;
  swordOut: boolean;
  sector?: number;
  dodged?: number;
  // Outlands survival
  credits?: number;
  runTime?: number;
  /** Storm difficulty level1–10 (10 = storm god) — outlands only. */
  storm?: number;
  buffs?: Record<string, number>;
  chest?: { kind: 'buff' | 'sword'; options: string[]; tier?: number; now?: Record<string, number>; caps?: Record<string, number>; next?: Record<string, number> } | null;
  bladeId?: string;
  /** Outlands minimap: world size + normalized-interest blips. */
  /** Off-screen teleport bar — kill progress while the portal is out of view. */
  portalBar?: { kills: number; need: number; open: boolean; boss: boolean; started?: boolean };
  /** Near-portal interaction prompt — shows the teleport button while set. */
  portalPrompt?: 'start' | 'enter';
  /** Arena god boss bar (top-center while the duel lasts). */
  godBar?: { name: string; hp: number; maxHp: number; form: number; rage: boolean };
  map?: {
    w: number;
    h: number;
    blips: { x: number; y: number; c: string; big?: boolean; me?: boolean; ring?: boolean }[];
  };
}

/** A chest waiting in the Outlands — opens on proximity when affordable. */
interface Chest {
  x: number;
  y: number;
  kind: 'buff' | 'sword';
  cost: number;
  /** Buff chests come in tiers I–III (0 = blades, no tier). */
  tier: number;
}

/** Stack ceilings per blessing — shared by the picker and the applier. */
const BUFF_CAPS: Record<string, number> = {
  atkSpd: 10, twin: 8, venom: 10, siphon: 4, rift: 8, swiftness: 8, might: 8, fortitude: 6,
  aura: 8, flameGround: 8, armor: 10, throwSpeed: 8, returnThrow: 8, thorns: 8,
  crit: 8, chain: 8, bounty: 8, reach: 8,
};

/** Blessings measured in percent: one full stack = PCT_V% of the effect. */
const PCT_V: Record<string, number> = {
  bounty: 25, crit: 7, might: 15, armor: 8, swiftness: 8, thorns: 30, chain: 30, siphon: 25,
};
/** Blessing tiers: GOOD lands ONLY in tier-3 chests, WEAK only powers tier 1. */
const BUFF_CLASS: Record<string, 'weak' | 'mid' | 'good'> = {
  armor: 'weak', swiftness: 'weak', thorns: 'weak', fortitude: 'weak', aura: 'weak', flameGround: 'weak',
  chain: 'mid', rift: 'mid', reach: 'mid', throwSpeed: 'mid', bounty: 'mid', venom: 'mid',
  might: 'good', siphon: 'good', twin: 'good', crit: 'good', atkSpd: 'good', returnThrow: 'good',
};
export const buffClassOf = (id: string): 'weak' | 'mid' | 'good' => BUFF_CLASS[id] ?? 'mid';
/** Buff tier colors — weak slate, mid sky, good gold (chips + chest cards). */
export const BUFF_TIER_COLOR: Record<string, string> = { weak: '#94a3b8', mid: '#38bdf8', good: '#fbbf24' };
/** Compact buff value for cards: "40%" / "+50 HP" / "×2". */
export function buffStatLine(id: string, stacks: number): string {
  const pv = PCT_V[id];
  if (pv !== undefined) return `${Math.round(stacks * pv)}%`;
  if (id === 'fortitude') return `+${Math.round(stacks * 25)} HP`;
  if (id === 'twin') return `+${Math.round(stacks)}`;
  return `×${Math.round(stacks * 100) / 100}`;
}

/** Decorative + structural map features generated per run/map tier. */
export type PropKind = 'obelisk' | 'arch' | 'column' | 'spire' | 'crystal' | 'antenna' | 'sign' | 'crater' | 'debris';
interface MapProp {
  k: PropKind;
  x: number;
  y: number;
  s: number; // scale
  a: number; // rotation
  r: number; // footprint radius (collision when solid)
  solid: boolean;
  v: number; // variation 0..1
}

const DEFS: Record<EnemyKind, { r: number; hp: number; speed: number; score: number; dmg: number }> = {
  snapper: { r: 17, hp: 3, speed: 138, score: 100, dmg: 1 },
  hound: { r: 21, hp: 6, speed: 104, score: 180, dmg: 1 },
  wisp: { r: 16, hp: 4, speed: 108, score: 210, dmg: 1 },
  brute: { r: 34, hp: 24, speed: 66, score: 520, dmg: 2 },
  phantom: { r: 18, hp: 8, speed: 152, score: 340, dmg: 2 },
  goliath: { r: 38, hp: 48, speed: 55, score: 850, dmg: 3 },
  weaver: { r: 20, hp: 14, speed: 96, score: 480, dmg: 2 },
  apex: { r: 32, hp: 85, speed: 112, score: 1400, dmg: 4 },
  // ── storm gods: elite stat lines — more ground coverage, lethal hits ──
  stormfather: { r: 40, hp: 64, speed: 74, score: 2400, dmg: 4 },
  skyhunter: { r: 26, hp: 36, speed: 168, score: 2100, dmg: 3 },
  aegis: { r: 36, hp: 52, speed: 98, score: 2300, dmg: 3 },
  gorgon: { r: 30, hp: 44, speed: 110, score: 2200, dmg: 3 },
  typhon: { r: 46, hp: 78, speed: 90, score: 2800, dmg: 4 },
  // Boss base HP is LOW — it gets multiplied by the player's sword damage
  // so every fight takes ~25-35 hits regardless of weapon tier.
  // Review: boss chassis speeds raised ~35% — they close and reposition
  // faster, so kiting at the old pace no longer works.
  boss_warden: { r: 44, hp: 45, speed: 112, score: 5000, dmg: 3 },
  boss_gargoyle: { r: 48, hp: 55, speed: 132, score: 12000, dmg: 4 },
  boss_serpent: { r: 52, hp: 65, speed: 150, score: 25000, dmg: 5 },
  boss_colossus: { r: 58, hp: 80, speed: 98, score: 50000, dmg: 6 },
  boss_sovereign: { r: 64, hp: 100, speed: 164, score: 100000, dmg: 7 },
};

const MAX_PARTICLES = 480;

export class Game {
  W = 1000;
  H = 700;
  state: GameState = 'menu';
  time = 0;

  // player
  px = 500;
  py = 350;
  pvx = 0;
  pvy = 0;
  pr = 18;
  facing = -Math.PI / 2;
  aimX = 0;
  aimY = -1;
  hp = 5;
  maxHp = 5;
  iframes = 0;
  slashT = 0;
  slashDir = 0;
  slashCd = 0;
  slashHits = new Set<number>();
  blinkCd = 0;
  blinkCdMax = 1.0;
  dustColor = '#5b7bff';
  lang: Lang = 'en';

  // pickups & gear
  orbs: Orb[] = [];
  orbCd = 3.5;
  mightT = 0;
  triT = 0;
  freezeT = 0;
  score2xT = 0;
  blinkFreeT = 0;
  speedBoostT = 0;
  slowMoT = 0;
  hyperSpeedT = 0;
  ghostPassT = 0;
  magnetT = 0;
  shieldOrbT = 0;
  sideSwords: SideSword[] = [];
  /** Flame Ground blessing: burning pools left behind as you fight. */
  scorches: { x: number; y: number; t: number; life: number }[] = [];
  private auraT = 0;
  private scorchT = 0;
  armor = 0;
  extraHp = 0;
  speedMult = 1.0;
  swordPower: SwordPower = DEFAULT_POWER;
  mapSkin: MapSkin = MAP_SKINS[0];
  mode: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands' = 'battle';
  obstacles: Obstacle[] = [];
  obstacleCd = 1.5;
  raceSpeed = 260;
  scrollOffset = 0;
  sector = 1;
  obstaclesDodged = 0;
  onMapChange?: (ms: MapSkin) => void;

  // --- Blade Rush
  rushBlade: RushBlade = RUSH_BLADES[0];
  bladeDrops: BladeDrop[] = [];
  lavaPools: LavaPool[] = [];
  bladeDropCd = 6;

  // --- Lexicon (wordplay) mode
  wordPhase = 1;
  wordTarget = '';
  wordTyped = '';
  wordsDone = 0;
  wordsInPhase = 0;
  letters: LetterPickup[] = [];
  usedWords = new Set<string>();
  eraser = { x: 0, y: 0, r: 34, t: 0, flash: 0 };
  wordBanner = 0;
  wordBannerText = '';
  wordBannerColor = '#79f2ff';
  wordTimer = 0;
  wordsFailed = 0;

  // --- gems (premium currency) + kill-combo streaks
  gems: Gem[] = [];
  gemCd = 14;
  gemsCollected = 0;
  streak = 0; // kills inside the streak window
  streakT = 0;
  combosHit = 0; // how many 5-kill combos this run
  bossKills = 0;
  onCombo?: (level: number) => void;
  obstaclesBroken = 0;
  onBladeChange?: (b: RushBlade) => void;

  /** true for both scrolling modes (race + rush) */
  get scrolling() {
    return this.mode === 'race' || this.mode === 'rush';
  }

  private t() {
    return STR[this.lang];
  }

  /** All outgoing damage, scaled by blade power and the MIGHT buff (fractional, so small bonuses stack across hits). */
  private dmg(n: number) {
    let d = n * this.swordPower.dmg * (this.mightT > 0 ? 1.5 : 1) * this.mightMul();
    const crit = Math.min(this.buffs.crit ?? 0, BUFF_CAPS.crit);
    if (crit > 0 && Math.random() < 0.07 * crit) d *= 2;
    return Math.max(1, d);
  }

  // ---- Outlands blessing multipliers (1 when the blessing isn't taken)
  private atkSpdMul() {
    return Math.pow(0.85, Math.min(this.buffs.atkSpd ?? 0, BUFF_CAPS.atkSpd));
  }

  private riftCdMul() {
    return Math.pow(0.75, Math.min(this.buffs.rift ?? 0, BUFF_CAPS.rift));
  }

  private swiftMul() {
    return 1 + 0.08 * (this.buffs.swiftness ?? 0);
  }

  private mightMul() {
    return 1 + 0.15 * (this.buffs.might ?? 0);
  }

  private throwSpeedMul() {
    return 1 + 0.12 * (this.buffs.throwSpeed ?? 0) + 0.06 * (this.buffs.returnThrow ?? 0);
  }

  private returnSpeedMul() {
    return 1 + 0.2 * (this.buffs.returnThrow ?? 0);
  }

  private reachMul() {
    return 1 + 0.08 * (this.buffs.reach ?? 0);
  }
  legPhase = 0;
  blinkGhosts: { x: number; y: number; life: number; a: number }[] = [];
  hurtFlash = 0;

  // sword
  sw: {
    state: 'held' | 'flying' | 'stuck' | 'returning';
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    spin: number;
    travelled: number;
    maxDist: number;
    id: number;
    stuckT: number;
    trail: { x: number; y: number; a: number }[];
    hits: Set<number>;
  } = {
    state: 'held',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    spin: 0,
    travelled: 0,
    maxDist: 380,
    id: 0,
    stuckT: 0,
    trail: [],
    hits: new Set(),
  };

  enemies: Enemy[] = [];
  projs: Proj[] = [];
  zones: DangerZone[] = [];
  /** Player throw sealed (disarm / weapon challenge) — seconds left. */
  throwSealT = 0;
  /** Boss sword-disruption aura — shortens throw reach while > 0. */
  swordDisruptT = 0;
  particles: Particle[] = [];
  rings: Ring[] = [];
  bolts: Bolt[] = [];
  texts: FloatText[] = [];
  shards: Shard[] = [];
  /** Score-shard collection burst: one cue at the start, throttled mid-burst,
   *  a settle cue at the end —50 shards must not mean50 audio cues. */
  shardBurstN = 0;
  shardCueT = 0;
  shardEndT = 0;
  /** Storm difficulty: reached "god" difficulty exactly once per run. */
  stormGodShown = false;
  pickups: Pickup[] = [];
  marks: SpawnMark[] = [];

  // meta
  score = 0;
  kills = 0;
  wave = 0;
  combo = 0;
  comboTimer = 0;
  charge = 0;
  overcharge = 0;
  bestCombo = 0;

  // wave flow
  queue: EnemyKind[] = [];
  spawnCd = 0;
  waveBanner = 0;
  waveBannerText = '';
  intermission = 0;
  /** Per-run seed for cosmetic boss appearance (never affects combat). */
  runSeed = 0;

  // fx
  trauma = 0;
  shakeX = 0;
  shakeY = 0;
  hitStop = 0;
  timeScale = 1;
  flash = 0;
  flashColor = '#9ff';
  vignettePulse = 0;

  // Outlands survival: viewport + camera over a world larger than the screen
  viewW = 0;
  viewH = 0;
  camX = 0;
  camY = 0;
  credits = 0;
  runT = 0;
  buffs: Record<string, number> = {};
  chests: Chest[] = [];
  chestPick: { kind: 'buff' | 'sword'; options: string[]; tier: number; now?: Record<string, number>; caps?: Record<string, number>; next?: Record<string, number> } | null = null;
  survSpawnT = 1.2;
  swordOpens = 0;
  mapTier = 1;
  mapT = 0;
  spawnPhase = 0;
  portal: { x: number; y: number } | null = null;
  portalGuardId = -1;
  /** Outlands exit: visible from the first second — sealed behind a kill bar. */
  portalKills = 0;
  portalOpen = false;
  portalGuardScaled = false;
  /** The guardian fight was armed by the player (never auto-spawned). */
  portalBossStarted = false;
  /** Near-portal prompt: 'start' arms the guardian, 'enter' steps into the next map. */
  portalPrompt: 'start' | 'enter' | null = null;
  /** Cloud-arena duel in progress (every 3rd map). */
  arena = false;
  /** id of the current arena god, -1 when none. */
  godId = -1;
  /** gods the player has beaten — they return as normal enemies next map. */
  defeatedGods: EnemyKind[] = [];
  /** map-15 final fallen — the outlands run is complete. */
  outlandsWon = false;
  /** Graphics setting: quartered decorative particles. */
  lowFx = false;
  /** Graphics panel: additive glow halos (projectiles, motes, boss aura…). */
  glowFx = true;
  /** Graphics panel: enemy hit-flashes + the screen hurt flash. */
  flashFx = true;
  mapProps: MapProp[] = [];
  bladeId = '';
  siphonTextT = 0;
  survBossN = 0;
  chestNagT = 0;

  // tutorial
  hintT = 0;
  hintStage = 0;

  private nextId = 1;
  private hudTimer = 0;
  onHud?: (h: Hud) => void;
  onGameOver?: (score: number, wave: number, kills: number) => void;
  /** map-15 god defeated — the outlands campaign is won. */
  onOutlandsWin?: () => void;

  resize(w: number, h: number) {
    const oldW = this.W;
    const oldH = this.H;
    this.viewW = w;
    this.viewH = h;
    if (this.mode === 'outlands' && this.state !== 'menu' && oldW > 0) {
      // The Outlands world is fixed-size; only the viewport changes.
      return;
    }
    this.W = w;
    this.H = h;
    if (this.state === 'menu') {
      this.px = w / 2;
      this.py = h / 2;
    } else if (oldW > 0 && oldH > 0) {
      const sx = w / oldW;
      const sy = h / oldH;
      this.px *= sx;
      this.py *= sy;
      for (const e of this.enemies) {
        e.x *= sx;
        e.y *= sy;
      }
      this.sw.x *= sx;
      this.sw.y *= sy;
    }
    this.sw.maxDist = this.baseReach() * (this.mode === 'rush' ? this.rushBlade.reach : this.swordPower.reach ?? 1) * this.reachMul();
  }

  /** Base throw distance before the blade's reach multiplier. */
  baseReach() {
    return clamp(Math.min(this.W, this.H) * 0.62, 260, 520);
  }

  reset() {
    this.px = this.W / 2;
    this.py = this.H / 2;
    this.pvx = this.pvy = 0;
    this.maxHp = 5 + this.extraHp;
    this.hp = this.maxHp;
    this.iframes = 0;
    this.slashT = this.slashCd = 0;
    this.blinkCd = 0;
    this.orbs.length = 0;
    this.orbCd = 3.5;
    this.mightT = 0;
    this.triT = 0;
    this.freezeT = 0;
    this.score2xT = 0;
    this.blinkFreeT = 0;
    this.speedBoostT = 0;
    this.slowMoT = 0;
    this.hyperSpeedT = 0;
    this.ghostPassT = 0;
    this.magnetT = 0;
    this.shieldOrbT = 0;
    this.sideSwords.length = 0;
    this.facing = -Math.PI / 2;
    this.aimX = 0;
    this.aimY = -1;
    this.sw.state = 'held';
    this.sw.trail.length = 0;
    this.sw.hits.clear();
    this.enemies.length = 0;
    this.projs.length = 0;
    this.zones.length = 0;
    this.throwSealT = 0;
    this.swordDisruptT = 0;
    this.particles.length = 0;
    this.rings.length = 0;
    this.bolts.length = 0;
    this.texts.length = 0;
    this.shards.length = 0;
    this.shardBurstN = 0;
    this.shardCueT = 0;
    this.shardEndT = 0;
    this.stormGodShown = false;
    this.pickups.length = 0;
    this.marks.length = 0;
    this.blinkGhosts.length = 0;
    this.queue.length = 0;
    this.score = 0;
    this.kills = 0;
    this.wave = 0;
    this.runSeed = (Math.random() * 0xffffffff) >>> 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimer = 0;
    this.charge = 0;
    this.overcharge = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.timeScale = 1;
    this.flash = 0;
    this.hurtFlash = 0;
    this.intermission = 0.4;
    this.waveBanner = 0;
    this.hintT = 0;
    this.hintStage = 0;
    this.obstacles.length = 0;
    this.obstacleCd = 1.5;
    this.raceSpeed = 260;
    this.scrollOffset = 0;
    this.sector = 1;
    this.obstaclesDodged = 0;
    this.obstaclesBroken = 0;
    this.gems.length = 0;
    this.gemCd = rand(28, 14);
    this.gemsCollected = 0;
    this.streak = 0;
    this.streakT = 0;
    this.combosHit = 0;
    this.bossKills = 0;
    this.canRevive = true;
    this.bladeDrops.length = 0;
    this.lavaPools.length = 0;
    this.bladeDropCd = 6;
    // Outlands state never leaks into other modes
    this.chests.length = 0;
    this.chestPick = null;
    this.credits = 0;
    this.buffs = {};
    this.swordOpens = 0;
    this.portal = null;
    this.portalGuardId = -1;
    this.portalKills = 0;
    this.portalOpen = false;
    this.portalGuardScaled = false;
    this.portalBossStarted = false;
    this.portalPrompt = null;
    this.arena = false;
    this.godId = -1;
    this.defeatedGods = [];
    this.outlandsWon = false;
    this.bladeId = '';
    this.mapProps = [];
    if (this.mode === 'word') {
      // Lexicon: pure puzzle — no gear, no orbs, no damage
      this.swordPower = DEFAULT_POWER;
      this.armor = 0;
      this.speedMult = 1.0;
      this.maxHp = 5;
      this.hp = 5;
      this.charge = 0;
      this.overcharge = 0;
      this.wordPhase = 1;
      this.wordsDone = 0;
      this.wordsInPhase = 0;
      this.wordTarget = '';
      this.wordTyped = '';
      this.wordTimer = 0;
      this.wordsFailed = 0;
      this.letters.length = 0;
      this.usedWords.clear();
      this.eraser.x = this.W / 2;
      this.eraser.y = this.H - 110;
      this.eraser.flash = 0;
      this.startWordPhase();
    }
    if (this.mode === 'rush') {
      // Blade Rush: no Overcharge, no purchased gear — everyone starts on the Stormblade
      this.swordPower = DEFAULT_POWER;
      this.armor = 0;
      this.extraHp = 0;
      this.speedMult = 1.0;
      this.maxHp = 5;
      this.hp = 5;
      this.charge = 0;
      this.overcharge = 0;
      this.rushBlade = RUSH_BLADES[0];
      this.onBladeChange?.(this.rushBlade);
      this.mapSkin = MAP_SKINS[0];
      this.onMapChange?.(this.mapSkin);
    }
    if (this.mode === 'race') {
      this.swordPower = DEFAULT_POWER;
      this.armor = 0;
      this.extraHp = 0;
      this.speedMult = 1.0;
      this.maxHp = 5;
      this.hp = 5;
      this.mapSkin = MAP_SKINS[0];
      this.onMapChange?.(this.mapSkin);
    }
    if (this.mode === 'outlands') {
      // Open-world survival: 2.4× viewport world, numeric HP bar, base blade,
      // and one of three colour-distinct maps cycling at random per run.
      if (this.viewW <= 0) {
        this.viewW = this.W;
        this.viewH = this.H;
      }
      this.W = Math.round(this.viewW * 4.8);
      this.H = Math.round(this.viewH * 4.8);
      this.px = this.W / 2;
      this.py = this.H / 2;
      this.maxHp = 100;
      this.hp = 100;
      this.extraHp = 0;
      this.armor = 0;
      this.swordPower = DEFAULT_POWER;
      this.speedMult = 1;
      this.credits = 0;
      this.buffs = {};
      this.chests.length = 0;
      this.chestPick = null;
      this.runT = 0;
      this.wave = 1;
      this.camX = 0;
      this.camY = 0;
      this.survSpawnT = 1.2;
      this.mapTier = 1;
      this.mapT = 0;
      this.spawnPhase = 0;
      this.bladeId = '';
      this.scorches.length = 0;
      this.auraT = 0;
      this.scorchT = 0;
      const mapIds = ['storm', 'circuit', 'volcano'];
      const pick = mapIds[Math.floor(Math.random() * mapIds.length)];
      this.mapSkin = MAP_SKINS.find((m) => m.id === pick) ?? MAP_SKINS[0];
      this.onMapChange?.(this.mapSkin);
      this.genMap();
      this.layoutChests();
      this.spawnOutlandsPortal();
      this.waveBanner = 2.2;
      this.waveBannerText = this.t().outlandsSurvive;
    }
    // apply the equipped blade's reach for this run
    this.sw.maxDist = this.baseReach() * (this.mode === 'rush' ? this.rushBlade.reach : this.swordPower.reach ?? 1) * this.reachMul();
    this.state = 'playing';
    this.emitHud();
  }

  /** Minimap blips: chests, portal (+guardian state), bosses, mini bosses, player. */
  private buildMapBlips() {
    const blips: { x: number; y: number; c: string; big?: boolean; me?: boolean; ring?: boolean }[] = [];
    blips.push({ x: this.px, y: this.py, c: '#79f2ff', big: true, me: true });
    for (const c of this.chests) blips.push({ x: c.x, y: c.y, c: c.kind === 'buff' ? '#ffd166' : '#79f2ff' });
    if (this.portal) blips.push({ x: this.portal.x, y: this.portal.y, c: this.portalOpen ? '#7dffb2' : '#ffd166', ring: true });
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.mini) blips.push({ x: e.x, y: e.y, c: '#ff8a3d' });
      else if (isBoss(e.kind)) blips.push({ x: e.x, y: e.y, c: '#ff4d6d', big: true });
    }
    blips.push({ x: this.px, y: this.py, c: '#ffffff' });
    return blips;
  }

  emitHud() {
    const portalBossAlive =
      this.portalGuardId > 0 && this.enemies.some((e) => e.id === this.portalGuardId && e.hp > 0);
    const portalOffView =
      this.mode === 'outlands' &&
      !!this.portal &&
      (this.portal.x < this.camX ||
        this.portal.x > this.camX + this.viewW ||
        this.portal.y < this.camY ||
        this.portal.y > this.camY + this.viewH);
    this.onHud?.({
      mode: this.mode,
      score: Math.floor(this.score),
      wave: Math.max(1, this.wave),
      hp: this.hp,
      maxHp: this.maxHp,
      combo: this.combo,
      mult: this.mult(),
      kills: this.kills,
      charge: this.charge,
      overcharge: this.overcharge,
      might: this.mightT,
      tri: this.triT,
      freeze: this.freezeT,
      score2x: this.score2xT,
      blinkFree: this.blinkFreeT,
      speedBoost: this.speedBoostT,
      slowMo: this.slowMoT,
      hyperSpeed: this.hyperSpeedT,
      ghostPass: this.ghostPassT,
      magnet: this.magnetT,
      shieldOrb: this.shieldOrbT,
      swordOut: this.sw.state !== 'held',
      sector: this.sector,
      dodged: this.obstaclesDodged,
      phase: this.wordPhase,
      target: this.wordTarget,
      typed: this.wordTyped,
      wordsDone: this.wordsDone,
      wordsFailed: this.wordsFailed,
      wordTime: Math.max(0, this.wordLimit() - this.wordTimer),
      wordTimeMax: this.wordLimit(),
      gems: this.gemsCollected,
      streak: this.streak,
      streakT: this.streakT,
      combos: this.combosHit,
      credits: this.credits,
      runTime: this.runT,
      storm: this.mode === 'outlands' ? this.stormLevel() : undefined,
      buffs: { ...this.buffs },
      chest: this.chestPick,
      bladeId: this.bladeId || undefined,
      portalBar:
        portalOffView && this.portal
          ? {
              kills: this.portalKills,
              need: this.portalKillsNeed(),
              open: this.portalOpen,
              boss: portalBossAlive,
              started: this.portalBossStarted,
            }
          : undefined,
      portalPrompt: this.portalPrompt ?? undefined,
      godBar: this.godBarState(),
      map:
        this.mode === 'outlands'
          ? {
              w: this.W,
              h: this.H,
              blips: this.buildMapBlips(),
            }
          : undefined,
    });
  }

  mult() {
    return clamp(1 + Math.floor(this.combo / 4), 1, 12);
  }

  /** Settings toggle — when false, shake() is a no-op. */
  shakeEnabled = true;
  /** Settings: reduce-motion — thins decorative FX and kills screen flashes. */
  reducedFx = false;
  /** Settings: 0 = classic hard-follow camera, 1 = heavy smoothing (eases teleports).
   *  Engine default is instant (tests + raw embeds); the settings system
   *  applies its own default of 0.5 on mount so players get smoothing. */
  camSmooth = 0;
  /** Per-frame cosmetic spawn budget — spreads burst lag across frames. */
  private spawnBudget = 0;

  shake(a: number) {
    if (!this.shakeEnabled || this.reducedFx) return;
    this.trauma = Math.min(1, this.trauma + a);
  }

  /** Cosmetic spawn gate: respects the per-frame budget so huge bursts
   *  (teleport nova + dense packs) never spike a single frame. */
  private canSpawn(): boolean {
    if (this.spawnBudget <= 0) return false;
    // full-FPS path: with Reduce particles on, hold a much tighter ceiling
    if (this.particles.length >= (this.lowFx ? 130 : MAX_PARTICLES)) return false;
    this.spawnBudget--;
    return true;
  }

  // ---------------------------------------------------------------- particles
  spark(x: number, y: number, n: number, color: string, speed = 260, size = 2.4, spread = TAU, dir = 0, force = false) {
    if (this.reducedFx) n = Math.min(n, 4);
    if (this.lowFx && !force) n = Math.ceil(n * 0.25);
    for (let i = 0; i < n; i++) {
      if (!this.canSpawn()) return;
      const a = dir + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.9);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.25 + Math.random() * 0.4,
        max: 0.65,
        size: size * (0.6 + Math.random() * 0.8),
        color,
        drag: 3.2,
        grav: 0,
        kind: 0,
        rot: a,
        vr: 0,
      });
    }
  }

  motes(x: number, y: number, n: number, color: string, speed = 90, size = 6) {
    if (this.reducedFx) n = Math.min(n, 3);
    if (this.lowFx) n = Math.ceil(n * 0.25);
    for (let i = 0; i < n; i++) {
      if (!this.canSpawn()) return;
      const a = Math.random() * TAU;
      const s = speed * Math.random();
      this.particles.push({
        x: x + Math.cos(a) * 6,
        y: y + Math.sin(a) * 6,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 20,
        life: 0.5 + Math.random() * 0.6,
        max: 1.1,
        size: size * (0.5 + Math.random()),
        color,
        drag: 1.6,
        grav: -18,
        kind: 1,
        rot: 0,
        vr: 0,
      });
    }
  }

  chunks(x: number, y: number, n: number, color: string, speed = 260) {
    for (let i = 0; i < n; i++) {
      if (!this.canSpawn()) return;
      const a = Math.random() * TAU;
      const s = speed * (0.3 + Math.random());
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.5 + Math.random() * 0.5,
        max: 1,
        size: 3 + Math.random() * 5,
        color,
        drag: 2.4,
        grav: 0,
        kind: 2,
        rot: Math.random() * TAU,
        vr: rand(9, -9),
      });
    }
  }

  ring(x: number, y: number, maxR: number, color: string, life = 0.4, width = 4) {
    if (this.rings.length >= 96) return;
    if ((this.reducedFx || this.lowFx) && this.rings.length >= (this.lowFx ? 24 : 40)) return;
    this.rings.push({ x, y, r: 0, maxR, life, max: life, color, width });
  }

  bolt(x1: number, y1: number, x2: number, y2: number, color = '#bff6ff', width = 3, jitter = 22, life = 0.18) {
    const segs = clamp(Math.floor(dist(x1, y1, x2, y2) / 26) + 2, 3, 16);
    const pts: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const j = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * jitter;
      const nx = -(y2 - y1);
      const ny = x2 - x1;
      const l = Math.hypot(nx, ny) || 1;
      pts.push(lerp(x1, x2, t) + (nx / l) * j, lerp(y1, y2, t) + (ny / l) * j);
    }
    this.bolts.push({ pts, life, max: life, color, width });
  }

  text(x: number, y: number, t: string, color: string, size = 16) {
    if (this.texts.length > 26) this.texts.shift();
    this.texts.push({ x, y, vy: -46, life: 0.75, max: 0.75, text: t, color, size });
  }

  // ---------------------------------------------------------------- waves
  buildWave(n: number) {
    // Halls of Bosses: every fight IS a boss — no minions, no wave mixing.
    // Chassis cycles by count so the roster itself hardens fight by fight.
    if (this.mode === 'halls') {
      const halls: EnemyKind[] = ['boss_warden', 'boss_gargoyle', 'boss_serpent', 'boss_colossus', 'boss_sovereign'];
      return [halls[(n - 1) % halls.length]];
    }
    // Boss every 5 waves. 10 bosses cycle: waves 5-50, then repeat with scaling.
    if (n % 5 === 0) {
      const bossList: EnemyKind[] = [
        'boss_warden',    // wave 5, 55, 105...
        'boss_gargoyle',  // wave 10, 60, 110...
        'boss_warden',    // wave 15
        'boss_serpent',   // wave 20
        'boss_gargoyle',  // wave 25
        'boss_colossus',  // wave 30
        'boss_serpent',   // wave 35
        'boss_sovereign', // wave 40
        'boss_colossus',  // wave 45
        'boss_sovereign', // wave 50
      ];
      const idx = (Math.floor(n / 5) - 1) % bossList.length;
      return [bossList[idx]];
    }
    let budget = 4 + n * 3.4 + Math.pow(n, 1.25) * 1.5;
    const pool: { k: EnemyKind; c: number }[] = [{ k: 'snapper', c: 1 }];
    if (n >= 2) pool.push({ k: 'hound', c: 2 });
    if (n >= 3) pool.push({ k: 'wisp', c: 2 });
    if (n >= 4) pool.push({ k: 'phantom', c: 4 });
    if (n >= 5) pool.push({ k: 'brute', c: 6 });
    if (n >= 6) pool.push({ k: 'goliath', c: 10 });
    if (n >= 8) pool.push({ k: 'weaver', c: 7 });
    if (n >= 10) pool.push({ k: 'apex', c: 20 });
    const out: EnemyKind[] = [];
    let guard = 0;
    while (budget > 0 && guard++ < 350) {
      const opts = pool.filter((p) => p.c <= budget);
      if (!opts.length) break;
      const p = opts[randInt(0, opts.length - 1)];
      out.push(p.k);
      budget -= p.c;
    }
    // shuffle
    for (let i = out.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  startWave() {
    this.wave++;
    this.queue = this.buildWave(this.wave);
    this.spawnCd = 0.15;
    const isBossWave = this.mode === 'halls' || this.wave % 5 === 0;
    if (isBossWave) {
      this.waveBannerText = `${this.t().bossAlert} — ${this.t().waveLabel} ${this.wave}`;
      this.waveBanner = 3.2;
      sfx.overcharge();
      this.shake(0.5);
      this.flash = 0.4;
      this.flashColor = '#ff4d6d';
    } else {
      this.waveBannerText = `${this.t().waveLabel} ${this.wave}`;
      this.waveBanner = 2;
      sfx.wave();
    }
    if (this.wave > 1 && this.wave % 3 === 1 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 1);
      this.text(this.px, this.py - 34, this.t().plusHp, '#7dffb2', 18);
      sfx.heal();
    }
    this.emitHud();
  }

  queueSpawn(kind: EnemyKind) {
    const m = 46;
    let x = 0;
    let y = 0;
    const side = randInt(0, 3);
    if (side === 0) {
      x = rand(this.W - m, m);
      y = m;
    } else if (side === 1) {
      x = this.W - m;
      y = rand(this.H - m, m);
    } else if (side === 2) {
      x = rand(this.W - m, m);
      y = this.H - m;
    } else {
      x = m;
      y = rand(this.H - m, m);
    }
    // keep away from the player
    if (dist(x, y, this.px, this.py) < 200) {
      x = this.W - x;
      y = this.H - y;
    }
    this.marks.push({ x, y, t: 0, dur: 0.7, kind });
  }

  spawnEnemy(kind: EnemyKind, x: number, y: number) {
    const d = DEFS[kind];
    const boss = isBoss(kind);
    // Boss HP = baseHp × BOSS_HP_MULT × swordDmg^BOSS_HP_EXP × cycleBonus.
    // Reviewed model: every boss takes ≥30 slash strikes with every sword;
    // stronger blades still shorten the fight meaningfully.
    // Cycle adds +40% per full 50-wave loop so repeat bosses stay challenging.
    const cycle = boss ? Math.max(0, Math.floor((this.wave - 1) / 50)) : 0;
    const scale = boss
      ? BOSS_HP_MULT *
        Math.pow(this.swordPower.dmg, BOSS_HP_EXP) *
        (1 + cycle * 0.4) *
        // Halls of Bosses: +10% boss HP per cleared fight — the count is
        // the difficulty curve (chassis cycle + wave damage ramp stack on top)
        (this.mode === 'halls' ? 1 + (this.wave - 1) * 0.1 : 1)
      : 1 + (this.wave - 1) * 0.1 + Math.pow(this.wave - 1, 1.1) * 0.03;
    const extraDmg = Math.floor((this.wave - 1) / 10);
    // Outlands: the fuller the blessing book, the tougher the horde —
    // power grows BOTH ways (chests feed the storm)
    const stacksHp =
      this.mode === 'outlands' && !boss
        ? 1 + Math.min(2, 0.02 * Object.values(this.buffs).reduce((a, b) => a + b, 0))
        : 1;
    // Outlands aggression ramp: HP grows steeply with the map so map 4+
    // demands real gear and real skill — no idle scaling trivialises it.
    const hpMap =
      this.mode === 'outlands' && !boss
        ? 1 + (this.mapTier - 1) * 0.45 + Math.pow(Math.max(0, this.mapTier - 1), 1.6) * 0.06
        : 1;
    const e: Enemy = {
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: d.r,
      hp: Math.round(d.hp * scale * stacksHp * hpMap),
      maxHp: Math.round(d.hp * scale * stacksHp * hpMap),
      speed: d.speed * clamp(1 + (this.wave - 1) * 0.02, 1, 1.65),
      dmg:
        this.mode === 'outlands'
          ? Math.round(
              (d.dmg + extraDmg) *
                5 *
                (1 + (this.mapTier - 1) * 0.4) *
                (1 + this.spawnPhase * 0.1) *
                (1 + 0.03 * (this.stormLevel() - 1)) *
                10,
            ) / 10
          : d.dmg + extraDmg,
      score: d.score,
      state: 'spawn',
      t: 0,
      mechT: 0,
      mechA: 0,
      mechB: 0,
      mechC: 0,
      cd: rand(1.4, 0.4),
      hitFlash: 0,
      angle: Math.atan2(this.py - y, this.px - x),
      wob: Math.random() * TAU,
      aimX: 0,
      aimY: 0,
      lastHitId: -1,
      contactCd: 0,
      squash: 0,
      legPhase: Math.random() * TAU,
    };
    // Outlands: big units (guardians + gods walking the pool) never fall to a
    // single burst — floor at 30 full hits of the current build (arena rule).
    if (this.mode === 'outlands' && (boss || isElite(kind))) {
      const floor = Math.max(Math.round(this.dmg(1) * 30), 80);
      if (e.hp < floor) { e.hp = floor; e.maxHp = floor; }
    }
    if (boss) {
      // Mechanic is keyed to the wave (deterministic across runs);
      // appearance is seeded by run+wave (varies between runs, fixed here).
      // Halls of Bosses rolls a random mechanic per fight; everywhere else
      // the mechanic stays deterministic per wave (identical across runs).
      e.mech =
        this.mode === 'halls'
          ? MECHANICS[Math.floor(Math.random() * MECHANICS.length)].id
          : mechanicForWave(this.wave).id;
      e.app = appearanceFor(this.runSeed, this.wave);
      e.mechPhase = 0;
      e.mechT = 0;
      e.mechFlag = false;
      e.counterT = 0;
      e.hidden = false;
      // per-mechanic opening timers
      if (e.mech === 'teleport_behind') e.mechT = rand(4.5, 3.5);
      else if (e.mech === 'counter_stance') {
        e.mechT = rand(3.2, 2.4); // initial guard
        e.invulnT = 0.25;
        e.cd = 0; // cd doubles as the punish cooldown
      } else if (e.mech === 'heavy_strike') e.cd = rand(2.6, 1.8);
      else if (e.mech === 'dual_phase') e.mechT = 6.5;
      else if (e.mech === 'summoned_guards') e.mechT = 3; // grace before the first call
      else if (e.mech === 'arena_confinement') {
        e.mechPhase = 1; // start open, constrict after the grace period
        e.mechT = 4;
      }
    }
    this.enemies.push(e);
    this.ring(x, y, d.r * (boss ? 5.5 : 3.4), this.mapSkin.ringColor, boss ? 0.6 : 0.4, boss ? 6 : 3);
    this.motes(x, y, boss ? 20 : 8, this.mapSkin.sparkColor, 90, 7);
    if (boss) {
      this.shake(0.65);
      sfx.overcharge();
    }
  }

  // ---------------------------------------------------------------- combat
  /**
   * True when a boss is inside a protected mechanic sequence.
   * EVERY damage source must funnel through this check (hurtEnemy and
   * rawDamage) so protected bosses can never be worn down or killed.
   */
  private protectedBoss(e: Enemy): boolean {
    if (!isBoss(e.kind) || (e.invulnT ?? 0) <= 0) return false;
    // clear, quiet rejection feedback — no damage numbers, no hit sound
    this.spark(e.x, e.y, 4, '#8a93b5', 160, 2);
    this.ring(e.x, e.y, e.r * 1.4, '#8a93b5', 0.25, 2);
    return true;
  }

  /**
   * Sole HP-reduction path for side effects (DoT ticks, smite, aura, lava…).
   * Respects protected sequences and performs the kill check itself.
   */
  private rawDamage(e: Enemy, dmg: number, passive = false): boolean {
    if (e.hp <= 0 || e.hidden) return false;
    // the rage window is absolute: DoTs (poison/aura/lava/thorns/smite) may
    // NOT slip past it — same gate the normal hit path applies
    if (e.godRage) {
      this.spark(e.x, e.y, 3, '#ffd166', 160, 2);
      return false;
    }
    if (this.protectedBoss(e)) return false;
    e.hp -= dmg;
    if (e.hp <= 0) this.killEnemy(e, passive);
    return true;
  }

  /** Damage-taken multiplier from mechanic state (armor, weak points…). */
  private bossReceiveMult(e: Enemy, fromX: number, fromY: number): number {
    const phase = e.mechPhase ?? 0;
    switch (e.mech) {
      case 'armor_break':
        if (phase === 0) return 0.35; // plated
        if (phase === 1) return 1.5; // cracked — the punish window
        return 1;
      case 'weak_point_rotation':
      case 'moving_weak_points': {
        const atk = Math.atan2(fromY - e.y, fromX - e.x);
        const off = (a: number) => Math.abs(((atk - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        const hitOrb = off(e.mechA ?? 0) < 1.05 || (e.mech === 'moving_weak_points' && off(e.mechB ?? 0) < 1.05);
        return hitOrb ? 1.7 : 0.3;
      }
      case 'shield_guard': {
        const atk = Math.atan2(fromY - e.y, fromX - e.x);
        const face = Math.atan2(e.aimY, e.aimX);
        const da = Math.abs(((atk - face + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        return da < 1.22 ? 0.25 : 1; // frontal arc blocks, the back is open
      }
      case 'stance_switching':
        if (phase === 1) return 0.5;
        if (phase === 2) return 1.3;
        return 1;
      case 'overdrive':
        return phase === 2 ? 1.25 : 1; // glass-cannon fury
      default:
        return 1;
    }
  }

  hurtEnemy(e: Enemy, dmg: number, fromX: number, fromY: number, kb: number, big = false, sword = false) {
    if (e.hp <= 0 || e.hidden) return;
    if (e.godRage) {
      // the rage window: NO damage lands — only fearless dodging survives it
      this.spark(e.x, e.y, 4, '#ffd166', 200, 2);
      this.text(e.x, e.y - e.r - 18, this.t().godImmune, '#ffd166', 15);
      return;
    }
    if (this.protectedBoss(e)) {
      // a rejected attack is exactly what defensive bosses want
      if (e.mech === 'counter_stance' || e.mech === 'false_vulnerability' || e.mech === 'parry_duel') this.counterPunish(e);
      return;
    }
    let final = dmg;
    if (isBoss(e.kind)) {
      final = dmg * this.bossReceiveMult(e, fromX, fromY);
      // bookkeeping that needs to see incoming damage
      if (e.mech === 'healing_phase' && (e.mechPhase ?? 0) === 2) e.mechB = (e.mechB ?? 0) + final;
      if (e.mech === 'armor_break' && (e.mechPhase ?? 0) === 0) e.mechC = (e.mechC ?? 0) + final;
      // reversal: spiky windows reflect part of the damage back
      if (e.mech === 'reversal' && (e.mechPhase ?? 0) === 1 && final > 0) this.hurtPlayer(final * 0.15, e.x, e.y);
      if (final < dmg) this.spark(e.x, e.y, 3, '#9be9ff', 160, 2);
      else if (final > dmg) this.spark(e.x, e.y, 5, '#ffd166', 240, 2.4);
    }
    e.hp -= final;
    // Arc blessing: the hit chains lightning to a nearby foe
    const ch = Math.min(this.buffs.chain ?? 0, BUFF_CAPS.chain);
    if (this.mode === 'outlands' && ch > 0 && final > 0) {
      let best: Enemy | null = null;
      let bd = 170;
      for (const o of this.enemies) {
        if (o === e || o.hp <= 0 || o.hidden) continue;
        const d = Math.hypot(o.x - e.x, o.y - e.y);
        if (d < bd + o.r) { bd = d; best = o; }
      }
      if (best) {
        this.bolt(e.x, e.y, best.x, best.y, '#9be9ff', 1.8, 12, 0.14);
        this.rawDamage(best, final * 0.3 * ch);
      }
    }
    if (this.mode === 'outlands' && final > 0) {
      // Life steal: flat per hit —100% (=4 stacks) heals20 per BLADE hit,
      //10 per any other damage (half the steal away from the sword)
      const siph = this.buffs.siphon ?? 0;
      if (siph > 0) {
        const heal = (sword ? 5 : 2.5) * siph;
        this.hp = Math.min(this.maxHp, this.hp + heal);
        this.motes(e.x, e.y, 2, '#7dffb2', 60, 5);
        if (heal >= 1 && this.siphonTextT <= 0) {
          this.siphonTextT = 0.4;
          this.text(this.px, this.py - 46, `+${heal.toFixed(1)}`, '#7dffb2', 15);
        }
      }
    }
    e.hitFlash = 1;
    e.squash = 0.55;
    const a = Math.atan2(e.y - fromY, e.x - fromX);
    e.vx += Math.cos(a) * kb;
    e.vy += Math.sin(a) * kb;
    this.spark(e.x, e.y, big ? 12 : 6, '#bff6ff', big ? 340 : 240, 2.6);
    this.spark(e.x, e.y, 4, '#ff9ec4', 200, 2);
    this.applyElement(e, dmg);
    if (e.hp <= 0) this.killEnemy(e);
    else {
      const hvHit = e.kind === 'brute' || e.kind === 'goliath' || e.kind === 'apex' || isBoss(e.kind);
      if (!music.action('hit', hvHit ? 2 : 1)) sfx.hit(hvHit ? 'heavy' : undefined);
      this.shake(big ? 0.16 : 0.07);
      this.hitStop = Math.max(this.hitStop, big ? 0.035 : 0.018);
    }
  }

  killEnemy(e: Enemy, passive = false) {
    e.hp = 0;
    if (e.god) this.onGodDefeated(e);
    // Outlands: every fall feeds the exit's kill bar
    if (this.mode === 'outlands' && this.portal && !this.portalOpen) {
      this.portalKills++;
      if (this.portalKills >= this.portalKillsNeed()) this.openOutlandsPortal();
    }
    // mechanic-owned minions stagger their boss when destroyed
    if (!isBoss(e.kind)) {
      for (const b of this.enemies) {
        if (b.hp > 0 && b !== e && b.mechIds && b.mechIds.includes(e.id)) {
          b.mechIds = b.mechIds.filter((id) => id !== e.id);
          b.mechPhase = 4; // clone/guard handlers treat 4 as their rest
          b.mechT = Math.max(b.mechT ?? 0, 1.5);
          b.invulnT = 0;
          this.text(b.x, b.y - b.r - 30, this.t().mechOpening, '#7dffb2', 24);
          this.ring(b.x, b.y, b.r * 1.6, '#7dffb2', 0.5, 4);
        }
      }
    }
    this.kills++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = 2.6;
    this.bumpStreak();
    if (this.mode === 'outlands' && this.portalGuardId === e.id && this.portal) {
      // guardian down — score paid, the exit stays open
      this.portalGuardId = -1;
      music.setBoss(false);
      this.ring(this.portal.x, this.portal.y, 100, '#ff4d66', 0.6, 4);
      this.emitHud();
    }
    if (this.mode === 'outlands') {
      // Outlands bounty: credits open the chests (scales with map tier)
      const base = isBoss(e.kind) ? 60 : e.kind === 'brute' || e.kind === 'goliath' || e.kind === 'apex' ? 7 : 3;
      // active kills fund the chests; aura/scorch kills only trickle (no AFK wallet)
      const bounty = Math.round(
        base * (1 + 0.1 * (this.mapTier - 1)) * (1 + 0.25 * (this.buffs.bounty ?? 0)) * (passive ? 0.25 : 1),
      );
      this.credits += bounty;
      this.text(e.x, e.y - e.r - 18, `+${bounty}`, '#ffd166', 14);
      const siph = this.buffs.siphon ?? 0;
      if (siph > 0) {
        // kill payoff keeps life steal felt even between hits
        const heal = 2 * siph;
        this.hp = Math.min(this.maxHp, this.hp + heal);
        this.motes(e.x, e.y, 4, '#7dffb2', 70, 5);
      }
    }
    const m = this.mult() * (this.score2xT > 0 ? 2 : 1);
    const gained = e.score * m;
    this.score += gained;
    this.text(e.x, e.y - e.r, `${gained}`, m > 1 ? '#ffd166' : '#bff6ff', m > 3 ? 22 : 16);
    const isBossEnemy = isBoss(e.kind);
    const isHeavy = e.kind === 'brute' || e.kind === 'goliath' || e.kind === 'apex' || isBossEnemy;
    if (!music.action('kill')) sfx.kill(isBossEnemy ? 'boss' : e.kind === 'apex' ? 'apex' : isHeavy ? 'heavy' : undefined);
    tgHaptic(isHeavy ? 'rigid' : 'light');
    this.shake(isBossEnemy ? 1.0 : e.kind === 'apex' ? 0.75 : isHeavy ? 0.55 : 0.22);
    this.hitStop = Math.max(this.hitStop, isBossEnemy ? 0.18 : e.kind === 'apex' ? 0.12 : isHeavy ? 0.09 : 0.04);
    this.ring(e.x, e.y, e.r * 4.5, this.mapSkin.ringColor, 0.42, 4);
    this.ring(e.x, e.y, e.r * 2.4, '#ffffff', 0.22, 2);
    this.chunks(e.x, e.y, isBossEnemy ? 28 : isHeavy ? 18 : 9, this.mapSkin.chunkColor, 300);
    this.motes(e.x, e.y, isBossEnemy ? 24 : isHeavy ? 16 : 8, this.mapSkin.sparkColor, 130, 8);
    this.spark(e.x, e.y, isBossEnemy ? 35 : isHeavy ? 20 : 10, this.mapSkin.ringColor, 340, 3);
    const nShards = isBossEnemy ? 25 : e.kind === 'apex' ? 12 : e.kind === 'goliath' ? 9 : e.kind === 'brute' ? 7 : e.kind === 'snapper' ? 2 : 3;
    for (let i = 0; i < nShards; i++) {
      const a = Math.random() * TAU;
      this.shards.push({ x: e.x, y: e.y, vx: Math.cos(a) * rand(220, 60), vy: Math.sin(a) * rand(220, 60), life: 9, t: 0 });
    }
    const dropChance = isBossEnemy ? 1.0 : e.kind === 'apex' ? 0.8 : e.kind === 'goliath' ? 0.65 : e.kind === 'brute' ? 0.55 : 0.045;
    if (this.hp < this.maxHp && Math.random() < dropChance) {
      this.pickups.push({ x: e.x, y: e.y, vx: rand(60, -60), vy: rand(60, -60), life: 12, t: 0 });
    }
    if (isBossEnemy) {
      this.bossKills++;
      // mechanic-owned ground markers die with the boss
      for (let i = this.zones.length - 1; i >= 0; i--) if (this.zones[i].owner === e.id) this.zones.splice(i, 1);
      this.text(e.x, e.y - 48, this.t().bossDefeated.replace('{n}', `${gained}`), '#ffd166', 28);
      sfx.bossDown();
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (!isBoss(this.enemies[i].kind) && this.enemies[i].id !== e.id) {
          this.enemies.splice(i, 1);
        }
      }
    }
    this.emitHud();
  }

  /** The beast shakes off the lock: bosses shove the player away, mobs
   *  flee the fight — then3 seconds of stun/freeze immunity (damage works). */
  private stunBreak(e: Enemy) {
    e.frozenT = 0;
    e.chillT = 0;
    e.stunResT = 3;
    e.stunWinT = 0;
    e.stunHits = 0;
    e.stunAccum = 0;
    this.ring(e.x, e.y, e.r * 2.6, '#ffd166', 0.55, 5);
    this.motes(e.x, e.y, 10, '#ffd166', 160, 7);
    this.text(e.x, e.y - e.r - 30, this.t().stunBreak, '#ffd166', 22);
    sfx.catchSword();
    if (isBoss(e.kind)) {
      // hold the ground, throw the player out of shove range
      const a = Math.atan2(this.py - e.y, this.px - e.x);
      this.pvx += Math.cos(a) * 580;
      this.pvy += Math.sin(a) * 580;
      this.shake(0.35);
    } else {
      e.fleeT = 0.9;
      e.vx = 0;
      e.vy = 0;
    }
  }

  hurtPlayer(dmg: number, fromX: number, fromY: number) {
    if (this.iframes > 0 || this.state !== 'playing') return;
    // GHOST FORM: phase straight through everything
    if (this.ghostPassT > 0) return;
    // CHRONO SHIELD: absorbs the hit and shatters
    if (this.shieldOrbT > 0) {
      this.shieldOrbT = 0;
      this.ring(this.px, this.py, 150, '#7af5ff', 0.5, 6);
      this.ring(this.px, this.py, 80, '#ffffff', 0.35, 3);
      this.spark(this.px, this.py, 26, '#d6fbff', 380, 3.2);
      this.flash = 0.35;
      this.flashColor = '#7af5ff';
      this.shake(0.4);
      sfx.catchSword();
      tgHaptic('rigid');
      this.emitHud();
      return;
    }
    // Royal blades: invulnerable while Overcharged
    if (this.overcharge > 0 && this.swordPower.ocShield) {
      this.spark(this.px, this.py, 10, '#ffd166', 280, 2.6);
      this.ring(this.px, this.py, 62, '#ffd166', 0.3, 3);
      sfx.catchSword();
      return;
    }
    // Plating blessing: percentage reduction before the flat hero armor.
    // Diminishing returns past5 so the raised cap empowers without breaking.
    const ar = this.buffs.armor ?? 0;
    if (ar > 0) {
      const red = ar <= 5 ? 0.08 * ar : 0.4 + (ar - 5) * 0.03;
      dmg *= Math.max(0.3, 1 - red);
    }
    // hero armor absorbs part of the blow
    dmg = Math.max(1, dmg - this.armor);
    this.hp -= dmg;
    // Thorns blessing: bite back at whoever hit you
    const th = Math.min(this.buffs.thorns ?? 0, BUFF_CAPS.thorns);
    if (th > 0 && dmg > 0) {
      let best: Enemy | null = null;
      let bd = 130;
      for (const o of this.enemies) {
        if (o.hp <= 0 || o.hidden) continue;
        const d = Math.hypot(o.x - fromX, o.y - fromY);
        if (d < bd + o.r) { bd = d; best = o; }
      }
      if (best) {
        this.bolt(this.px, this.py, best.x, best.y, '#ff8a3d', 1.6, 10, 0.12);
        this.rawDamage(best, dmg * 0.3 * th);
      }
    }
    // Phasing: brief immunity after a landed hit — every mode EXCEPT
    // outlands. Outlands keeps the continuous-damage rule (100 HP, each
    // source has its own cooldown); the 5-HP modes need the breather or
    // stacked sources (obstacles, adds, burst zones) delete a run in under
    // a second. The burst still lands once — follow-up ticks are phased.
    if (this.mode !== 'outlands') this.iframes = Math.max(this.iframes, 0.6);
    this.hurtFlash = 1;
    const a = Math.atan2(this.py - fromY, this.px - fromX);
    this.pvx += Math.cos(a) * 420;
    this.pvy += Math.sin(a) * 420;
    this.combo = 0;
    this.comboTimer = 0;
    this.shake(0.7);
    this.hitStop = Math.max(this.hitStop, 0.1);
    this.flash = 0.5;
    this.flashColor = '#ff4d6d';
    this.spark(this.px, this.py, 18, '#ff4d6d', 320, 3);
    this.ring(this.px, this.py, 90, '#ff4d6d', 0.4, 5);
    sfx.hurt();
    tgHaptic('heavy');
    this.emitHud();
    if (this.hp <= 0) {
      this.hp = 0;
      this.die();
    }
  }

  /** How many coins a revive costs (1/4 of coins earned this run). */
  reviveCost() {
    return Math.floor(coinsForScore(this.score) / 4);
  }

  /** Whether the player can afford to revive. */
  canRevive = true; // only one revive per run

  die() {
    this.state = 'over';
    this.timeScale = 0.25;
    this.shake(1);
    this.flash = 0.7;
    this.flashColor = '#ff4d6d';
    this.chunks(this.px, this.py, 26, '#9ff', 380);
    this.spark(this.px, this.py, 40, '#bff6ff', 460, 3.4);
    this.ring(this.px, this.py, 260, '#79f2ff', 0.9, 6);
    if (!music.action('death')) sfx.gameOver();
    tgHaptic('error');
    this.emitHud();
    // the game-over callback is delayed so the revive prompt can intercept
    this.onGameOver?.(Math.floor(this.score), this.wave, this.kills);
  }

  /** Revive the player: costs coins, restores 2 HP, clears nearby threats. */
  revive() {
    if (!this.canRevive) return false;
    this.canRevive = false;
    this.hp = 2;
    this.iframes = 2.0;
    this.state = 'playing';
    this.timeScale = 1;
    // clear all projectiles so you don't die instantly
    this.projs.length = 0;
    this.zones.length = 0;
    this.throwSealT = 0;
    this.swordDisruptT = 0;
    // push nearby enemies away
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(e.x, e.y, this.px, this.py) || 1;
      if (d < 260) {
        const a = Math.atan2(e.y - this.py, e.x - this.px);
        e.vx = Math.cos(a) * 440;
        e.vy = Math.sin(a) * 440;
      }
    }
    this.ring(this.px, this.py, 300, '#7dffb2', 0.7, 7);
    this.ring(this.px, this.py, 150, '#ffffff', 0.4, 4);
    this.spark(this.px, this.py, 40, '#bfffe0', 420, 3.2);
    this.flash = 0.5;
    this.flashColor = '#7dffb2';
    this.shake(0.6);
    sfx.overcharge();
    tgHaptic('success');
    this.emitHud();
    return true;
  }

  // ---------------------------------------------------------------- actions
  throwSword() {
    const s = this.sw;
    if (s.state !== 'held') return;
    // disarm / weapon-challenge seal — the blade will not leave your hand
    if (this.throwSealT > 0) {
      this.spark(this.px, this.py, 4, '#ff4d6d', 140, 2);
      return;
    }
    // precision counter: the boss snatches a thrown blade out of the air
    for (const e of this.enemies) {
      if (e.hp > 0 && !e.hidden && e.mech === 'precision_counter' && (e.mechPhase ?? 0) === 1) {
        this.throwSealT = 1.2;
        e.mechT = 0; // leave the ready pose
        this.text(e.x, e.y - e.r - 26, this.t().mechCounter, '#ff4d6d', 24);
        this.spark(this.px, this.py, 12, '#ff4d6d', 300, 2.6);
        this.shake(0.3);
        sfx.slash();
        return;
      }
    }
    s.state = 'flying';
    s.id++;
    s.hits.clear();
    s.trail.length = 0;
    s.x = this.px + this.aimX * 20;
    s.y = this.py + this.aimY * 20;
    // long blades are heavier through the air, short ones are darts
    const reachNow = this.mode === 'rush' ? this.rushBlade.reach : this.swordPower.reach ?? 1;
    const speed =
      (this.mode === 'rush' ? 1150 * this.rushBlade.throwSpeed : 1150 * (1.25 - Math.min(0.5, reachNow * 0.28))) *
      this.throwSpeedMul();
    s.vx = this.aimX * speed;
    s.vy = this.aimY * speed;
    s.angle = Math.atan2(this.aimY, this.aimX);
    s.travelled = 0;
    this.pvx -= this.aimX * 90;
    this.pvy -= this.aimY * 90;
    this.shake(0.14);
    this.spark(s.x, s.y, 10, '#bff6ff', 300, 2.6, 1.4, s.angle);
    if (this.triT > 0) {
      const sideSpeed = 1150;
      for (const offset of [-0.3, 0.3]) {
        const ang = s.angle + offset;
        const vx = Math.cos(ang) * sideSpeed;
        const vy = Math.sin(ang) * sideSpeed;
        this.sideSwords.push({
          x: s.x,
          y: s.y,
          vx,
          vy,
          angle: ang,
          travelled: 0,
          maxDist: s.maxDist * 0.95,
          hits: new Set(),
          trail: [],
        });
      }
    }
    // Twin Edge blessing: extra blades fan out wider than the triangle's pair
    if (this.mode === 'outlands') {
      // one stack = one extra sword: a tier-1 first pick adds exactly one blade,
      // tier-2 adds two — the chest UI spells the count out before you commit
      const twin = this.buffs.twin ? Math.min(this.buffs.twin, BUFF_CAPS.twin) : 0;
      const sideSpeed = 1150;
      const offs = [-0.55, 0.55, -0.85, 0.85, -1.1, 1.1, -1.3, 1.3];
      for (let i = 0; i < twin; i++) {
        const ang = s.angle + offs[i];
        this.sideSwords.push({
          x: s.x,
          y: s.y,
          vx: Math.cos(ang) * sideSpeed,
          vy: Math.sin(ang) * sideSpeed,
          angle: ang,
          travelled: 0,
          maxDist: s.maxDist * 0.95,
          hits: new Set(),
          trail: [],
        });
      }
    }
    // AOE blades release a shockwave the moment they leave your hand
    const aoe = this.mode === 'rush' ? 0 : this.swordPower.throwAoe ?? 0;
    if (aoe > 0) this.throwBurst(s.x, s.y, aoe);
    if (!music.action('throw')) sfx.throwSword();
    tgHaptic('light');
    this.emitHud();
    if (this.hintStage === 0) {
      this.hintStage = 1;
      this.hintT = 0;
    }
  }

  recallSword() {
    const s = this.sw;
    if (s.state === 'held' || s.state === 'returning') return;
    s.state = 'returning';
    s.hits.clear();
    this.bolt(this.px, this.py, s.x, s.y, '#9be9ff', 3, 26, 0.16);
    sfx.recall();
  }

  private blinkLockout = 0;

  blink() {
    if (this.chestPick) return;
    // prevent double-fire when Space and LMB are pressed simultaneously
    if (this.blinkLockout > 0) return;
    const s = this.sw;
    if (s.state === 'held') {
      this.throwSword();
      this.blinkLockout = 0.05;
      return;
    }
    // Lexicon has NO teleport cooldown — the challenge is the words, not the timer
    if (this.mode !== 'word' && this.blinkCd > 0 && this.blinkFreeT <= 0 && !(this.mode === 'race' && this.score >= 20000)) {
      // blink is recharging — pull the blade back instead of teleporting
      this.recallSword();
      return;
    }
    const fromX = this.px;
    const fromY = this.py;
    const tx = clamp(s.x, this.pr + 6, this.W - this.pr - 6);
    const ty = clamp(s.y, this.pr + 6, this.H - this.pr - 6);
    const d = dist(fromX, fromY, tx, ty);
    // afterimages
    const steps = clamp(Math.floor(d / 26), 3, this.reducedFx || this.lowFx ? 6 : 14);
    if (this.blinkGhosts.length > 60) this.blinkGhosts.splice(0, this.blinkGhosts.length - 60);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.blinkGhosts.push({ x: lerp(fromX, tx, t), y: lerp(fromY, ty, t), life: 0.34, a: 1 - t * 0.45 });
    }
    this.bolt(fromX, fromY, tx, ty, '#ffffff', 5, 30, 0.22);
    this.bolt(fromX, fromY, tx, ty, '#79f2ff', 10, 46, 0.18);
    this.px = tx;
    this.py = ty;
    const keep = 0.35;
    this.pvx = this.pvx * keep + (tx - fromX) * 0.6;
    this.pvy = this.pvy * keep + (ty - fromY) * 0.6;
    const sp = Math.hypot(this.pvx, this.pvy);
    if (sp > 520) {
      this.pvx = (this.pvx / sp) * 520;
      this.pvy = (this.pvy / sp) * 520;
    }
    s.state = 'held';
    s.trail.length = 0;
    // only a committed long jump buys real invulnerability — micro-hops don't
    this.iframes = Math.max(this.iframes, d > 90 ? 0.24 : 0.06);

    // MAGMA blades scorch the ground where you land
    const lavaSecs = this.mode === 'rush' ? 0 : this.swordPower.lava ?? 0;
    if (lavaSecs > 0) this.spawnLava(tx, ty, lavaSecs);

    // landing on a power orb consumes it
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      if (dist(o.x, o.y, tx, ty) < 90) {
        this.consumeOrb(o);
        this.orbs.splice(i, 1);
      }
    }

    // nova
    const R = this.overcharge > 0 ? 175 : 120;
    this.ring(tx, ty, R * 1.25, '#ffffff', 0.3, 5);
    this.ring(tx, ty, R * 1.7, '#79f2ff', 0.5, 3);
    this.ring(fromX, fromY, 70, '#a97bff', 0.35, 3);
    this.spark(tx, ty, 26, '#bff6ff', 460, 3);
    this.spark(fromX, fromY, 14, '#a97bff', 300, 2.6);
    this.motes(tx, ty, 10, '#79f2ff', 150, 8);
    let hitAny = 0;
    const dmg = this.dmg(2 + (this.overcharge > 0 ? 2 : 0));
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.state === 'spawn') continue;
      if (dist(e.x, e.y, tx, ty) < R + e.r) {
        this.hurtEnemy(e, dmg, tx, ty, 420, true);
        this.bolt(tx, ty, e.x, e.y, '#dffaff', 2.5, 16, 0.16);
        hitAny++;
      }
    }
    let baseCd = this.blinkCdMax;
    if (this.mode === 'race') {
      baseCd = this.score >= 20000 ? 0 : Math.max(0, 1.0 - (this.score / 20000) * 1.0);
    }
    const gearCd = this.mode === 'rush' ? this.rushBlade.blinkCd : this.swordPower.blinkCd;
    this.blinkCd =
      this.mode === 'word' || this.blinkFreeT > 0 || (this.mode === 'race' && this.score >= 20000)
        ? 0
        : (this.overcharge > 0 ? 0.55 : baseCd) * gearCd * this.riftCdMul();
    if (hitAny >= 3 && this.blinkFreeT <= 0) {
      this.text(tx, ty - 40, this.t().strike.replace('{n}', `${hitAny}`), '#ffd166', 20);
      // skill reward: landing inside a pack refunds most of the cooldown
      this.blinkCd = Math.max(0.3, this.blinkCd * 0.45);
    }
    this.shake(0.55);
    this.hitStop = Math.max(this.hitStop, 0.07);
    this.flash = 0.45;
    this.flashColor = '#c9f6ff';
    this.vignettePulse = 1;
    if (!music.action('blink')) sfx.blink();
    tgHaptic('medium');
    this.emitHud();
    if (this.hintStage === 1) {
      this.hintStage = 2;
      this.hintT = 0;
    }
  }

  slash() {
    if (this.chestPick) return;
    // LEXICON: recall first (same as every other mode), else slash the eraser rune
    if (this.mode === 'word') {
      if (this.sw.state !== 'held') {
        this.recallSword();
        return;
      }
      if (this.slashCd > 0) return;
      this.slashT = 0.24;
      this.slashCd = 0.24;
      this.slashDir = Math.atan2(this.aimY, this.aimX);
      const reach = 96 + this.pr;
      if (dist(this.px, this.py, this.eraser.x, this.eraser.y) < reach + this.eraser.r) {
        this.eraseLetter();
      } else {
        sfx.slash();
      }
      return;
    }
    // Right-click / SLASH recalls a thrown blade in every mode
    if (this.sw.state !== 'held') {
      this.recallSword();
      return;
    }
    if (this.slashCd > 0) return;
    this.slashT = 0.24;
    this.slashCd = 0.28 * this.swordPower.slashCd * this.atkSpdMul();
    this.slashDir = Math.atan2(this.aimY, this.aimX);
    this.slashHits.clear();
    this.pvx += this.aimX * 130;
    this.pvy += this.aimY * 130;
    if (!music.action('slash')) sfx.slash();
    tgHaptic('light');
    this.shake(0.05);
  }

  // ---------------------------------------------------------------- update
  update(dt: number, input: Input) {
    this.time += dt;
    this.spawnBudget = 72; // cosmetic spawns/frame — burst smoothing

    // fx timers (real time)
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const tt = this.trauma * this.trauma;
    const amp = 30 * tt;
    this.shakeX = (Math.random() - 0.5) * amp;
    this.shakeY = (Math.random() - 0.5) * amp;
    this.flash = Math.max(0, this.flash - dt * 3.1);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.6);
    this.vignettePulse = Math.max(0, this.vignettePulse - dt * 2.2);

    if (this.state === 'menu') {
      this.ambient(dt);
      this.stepFx(dt);
      return;
    }
    if (this.state !== 'playing') {
      if (this.state !== 'paused') this.stepFx(dt);
      return;
    }

    // camera follows the player inside the (possibly larger) world —
    // smoothed so blinks/teleports glide instead of snapping (camSmooth 0 = classic snap)
    if (this.viewW > 0) {
      const tx = clamp(this.px - this.viewW / 2, 0, Math.max(0, this.W - this.viewW));
      const ty = clamp(this.py - this.viewH / 2, 0, Math.max(0, this.H - this.viewH));
      if (this.camSmooth < 0.02) {
        this.camX = tx;
        this.camY = ty;
      } else {
        const rate = 16 - 11 * this.camSmooth; // 16/s → 5/s
        const a = 1 - Math.exp(-rate * dt);
        const maxStep = dt * (6000 - 4400 * this.camSmooth); // 6000 → 1600 px/s cap
        const nx = this.camX + (tx - this.camX) * a;
        const ny = this.camY + (ty - this.camY) * a;
        this.camX = clamp(nx, this.camX - maxStep, this.camX + maxStep);
        this.camY = clamp(ny, this.camY - maxStep, this.camY + maxStep);
      }
    }
    if (this.siphonTextT > 0) this.siphonTextT -= dt;
    if (this.chestPick) {
      // A chest choice is pending — the world waits for the player.
      this.stepFx(dt);
      return;
    }

    if (this.throwSealT > 0) this.throwSealT = Math.max(0, this.throwSealT - dt);
    if (this.swordDisruptT > 0) this.swordDisruptT = Math.max(0, this.swordDisruptT - dt);
    this.hintT += dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0 && this.combo > 0) {
        this.combo = 0;
        this.emitHud();
      }
    }
    if (this.overcharge > 0) {
      this.overcharge -= dt;
      if (this.overcharge <= 0) {
        this.overcharge = 0;
        this.charge = 0;
        this.emitHud();
      }
      if (Math.random() < 0.5) this.motes(this.px + rand(20, -20), this.py + rand(20, -20), 1, '#ffd166', 60, 6);
    }
    if (this.triT > 0) {
      this.triT -= dt;
      if (this.triT <= 0) {
        this.triT = 0;
        this.emitHud();
      }
    }
    if (this.freezeT > 0) {
      this.freezeT -= dt;
      if (this.freezeT <= 0) {
        this.freezeT = 0;
        this.emitHud();
      }
    }
    if (this.score2xT > 0) {
      this.score2xT -= dt;
      if (this.score2xT <= 0) {
        this.score2xT = 0;
        this.emitHud();
      }
    }
    if (this.blinkFreeT > 0) {
      this.blinkFreeT -= dt;
      if (this.blinkFreeT <= 0) {
        this.blinkFreeT = 0;
        this.emitHud();
      }
    }
    if (this.speedBoostT > 0) {
      this.speedBoostT -= dt;
      if (this.speedBoostT <= 0) {
        this.speedBoostT = 0;
        this.emitHud();
      }
    }
    if (this.slowMoT > 0) {
      this.slowMoT -= dt;
      if (this.slowMoT <= 0) {
        this.slowMoT = 0;
        this.emitHud();
      }
    }
    if (this.hyperSpeedT > 0) {
      this.hyperSpeedT -= dt;
      if (this.hyperSpeedT <= 0) {
        this.hyperSpeedT = 0;
        this.emitHud();
      }
    }
    if (this.ghostPassT > 0) {
      this.ghostPassT -= dt;
      if (Math.random() < dt * 22) this.motes(this.px + rand(20, -20), this.py + rand(22, -22), 1, '#f0a0ff', 50, 7);
      if (this.ghostPassT <= 0) {
        this.ghostPassT = 0;
        this.emitHud();
      }
    }
    if (this.magnetT > 0) {
      this.magnetT -= dt;
      if (Math.random() < dt * 14) this.motes(this.px + rand(26, -26), this.py + rand(26, -26), 1, '#b6ff5c', 60, 6);
      if (this.magnetT <= 0) {
        this.magnetT = 0;
        this.emitHud();
      }
    }
    if (this.shieldOrbT > 0) {
      this.shieldOrbT -= dt;
      if (this.shieldOrbT <= 0) {
        this.shieldOrbT = 0;
        this.emitHud();
      }
    }

    this.updatePlayer(dt, input);
    this.updateSword(dt);
    this.updateSideSwords(dt);
    // banner decay runs for every mode — outlands/race never called updateWaves
    if (this.waveBanner > 0) this.waveBanner -= dt;
    if (this.mode === 'word') {
      // NOTE: updatePlayer/updateSword already ran above — calling them again
      // here double-stepped movement and broke the feel. Just run word logic.
      this.updateWordMode(dt);
      this.stepFx(dt);
      this.hudTimer += dt;
      if (this.hudTimer > 0.1) {
        this.hudTimer = 0;
        this.emitHud();
      }
      return;
    }
    this.updateGems(dt);
    if (this.streakT > 0) {
      this.streakT -= dt;
      if (this.streakT <= 0) this.streak = 0;
    }
    this.updateLava(dt);
    if (this.mode === 'outlands') {
      this.updateEnemies(dt);
      this.updateElemental(dt);
      this.updateProjectiles(dt);
      this.updateZones(dt);
      this.updatePickups(dt);
      this.updateOrbs(dt);
      this.updateOutlands(dt);
    } else if (this.scrolling) {
      this.updateRace(dt);
      if (this.mode === 'rush') this.updateBladeDrops(dt);
    } else {
      this.updateEnemies(dt);
      this.updateElemental(dt);
      this.updateProjectiles(dt);
      this.updateZones(dt);
      this.updatePickups(dt);
      this.updateOrbs(dt);
      this.updateWaves(dt);
    }
    this.stepFx(dt);

    this.hudTimer += dt;
    if (this.hudTimer > 0.1) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private ambient(dt: number) {
    if (Math.random() < dt * 6) {
      this.motes(rand(this.W), rand(this.H), 1, Math.random() < 0.5 ? '#79f2ff' : '#a97bff', 30, 7);
    }
    if (Math.random() < dt * 0.5) {
      const x = rand(this.W);
      this.bolt(x, -20, x + rand(160, -160), this.H + 20, 'rgba(150,220,255,0.5)', 2, 60, 0.22);
      this.flash = Math.max(this.flash, 0.12);
      this.flashColor = '#9fd8ff';
    }
  }

  private updatePlayer(dt: number, input: Input) {
    // aim
    let ax = this.aimX;
    let ay = this.aimY;
    let aimSet = false;
    if (input.usingMouse && input.hasAim) {
      // mouse is in screen space — offset by the camera to get world aim
      const dx = input.mouseX + this.camX - this.px;
      const dy = input.mouseY + this.camY - this.py;
      const l = Math.hypot(dx, dy);
      if (l > 4) {
        ax = dx / l;
        ay = dy / l;
        aimSet = true;
      }
    } else if (input.aim.active && input.aim.mag > 0.25) {
      ax = input.aim.dx;
      ay = input.aim.dy;
      aimSet = true;
    }
    if (!aimSet && (input.moveX || input.moveY)) {
      const l = Math.hypot(input.moveX, input.moveY) || 1;
      ax = input.moveX / l;
      ay = input.moveY / l;
      aimSet = true;
    }
    // touch aim assist: snap toward the nearest enemy in a cone
    if (input.isTouch) {
      let best: Enemy | null = null;
      let bestScore = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(e.x, e.y, this.px, this.py);
        if (d > 520) continue;
        const dx = (e.x - this.px) / d;
        const dy = (e.y - this.py) / d;
        const dot = dx * ax + dy * ay;
        const sc = d * (1.5 - dot);
        if (dot > 0.45 && sc < bestScore) {
          bestScore = sc;
          best = e;
        }
      }
      if (best) {
        const d = dist(best.x, best.y, this.px, this.py) || 1;
        const tx = (best.x - this.px) / d;
        const ty = (best.y - this.py) / d;
        const k = smooth(14, dt);
        ax = lerp(ax, tx, k);
        ay = lerp(ay, ty, k);
      }
    }
    const al = Math.hypot(ax, ay) || 1;
    this.aimX = ax / al;
    this.aimY = ay / al;
    this.facing = Math.atan2(this.aimY, this.aimX);

    // movement
    const unarmed = this.sw.state !== 'held' ? 1.12 : 1;
    const oc = this.overcharge > 0 ? 1.14 : 1;
    const boost = this.speedBoostT > 0 ? 1.35 : 1;
    // Race/Rush: the swordsman speeds up alongside the obstacles, hitting max at 20k
    const raceAgility = this.scrolling ? lerp(1.0, 1.45, this.raceRamp()) : 1;
    const bladeAgility = this.mode === 'rush' ? this.rushBlade.agility : 1;
    const maxSpd = 292 * unarmed * oc * this.speedMult * this.swiftMul() * boost * raceAgility * bladeAgility;
    const tvx = input.moveX * maxSpd;
    const tvy = input.moveY * maxSpd;
    const k = smooth(input.moveX || input.moveY ? 15 : 9, dt);
    this.pvx = lerp(this.pvx, tvx, k);
    this.pvy = lerp(this.pvy, tvy, k);
    this.px += this.pvx * dt;
    this.py += this.pvy * dt;

    const pad = this.pr + 4;
    if (this.px < pad) {
      this.px = pad;
      this.pvx = Math.abs(this.pvx) * 0.3;
    }
    if (this.px > this.W - pad) {
      this.px = this.W - pad;
      this.pvx = -Math.abs(this.pvx) * 0.3;
    }
    if (this.py < pad) {
      this.py = pad;
      this.pvy = Math.abs(this.pvy) * 0.3;
    }
    if (this.py > this.H - pad) {
      this.py = this.H - pad;
      this.pvy = -Math.abs(this.pvy) * 0.3;
    }
    if (this.mapProps.length) this.pushPlayerOutOfProps();

    const spd = Math.hypot(this.pvx, this.pvy);
    this.legPhase += dt * (4 + spd * 0.035);
    if (spd > 60 && Math.random() < dt * 18 && this.canSpawn()) {
      this.particles.push({
        x: this.px + rand(8, -8),
        y: this.py + this.pr * 0.7,
        vx: rand(20, -20),
        vy: rand(-10, -40),
        life: 0.4,
        max: 0.4,
        size: 3 + Math.random() * 3,
        color: this.overcharge > 0 ? '#ffd166' : this.dustColor,
        drag: 2,
        grav: 0,
        kind: 1,
        rot: 0,
        vr: 0,
      });
    }

    if (this.iframes > 0) this.iframes -= dt;
    if (this.slashCd > 0) this.slashCd -= dt;
    if (this.blinkCd > 0) this.blinkCd -= dt;
    if (this.blinkLockout > 0) this.blinkLockout -= dt;
    if (this.mightT > 0) {
      this.mightT -= dt;
      if (this.mightT <= 0) {
        this.mightT = 0;
        this.emitHud();
      } else if (Math.random() < dt * 12) {
        this.motes(this.px + rand(24, -24), this.py + rand(24, -24), 1, '#ff8a3d', 60, 6);
      }
    }

    // slash damage window
    if (this.slashT > 0) {
      const prev = this.slashT;
      this.slashT -= dt;
      const range = (78 + this.pr) * (this.overcharge > 0 ? 1.3 : 1);
      if (prev > 0.06) {
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.state === 'spawn' || this.slashHits.has(e.id)) continue;
          const d = dist(e.x, e.y, this.px, this.py);
          if (d > range + e.r) continue;
          const ang = Math.atan2(e.y - this.py, e.x - this.px);
          let diff = Math.abs(((ang - this.slashDir + Math.PI * 3) % TAU) - Math.PI);
          diff = Math.abs(diff);
          if (diff < 1.15) {
            this.slashHits.add(e.id);
            this.hurtEnemy(e, this.dmg(2 + (this.overcharge > 0 ? 1 : 0)), this.px, this.py, 300, false, true);
            this.spark(e.x, e.y, 5, '#ffffff', 260, 2.4);
          }
        }
      }
      if (this.slashT <= 0) this.slashT = 0;
    }

    // shards
    if (this.shardCueT > 0) this.shardCueT -= dt;
    if (this.shardEndT > 0) {
      this.shardEndT -= dt;
      if (this.shardEndT <= 0) {
        if (this.shardBurstN >= 4) sfx.gem(); // collection complete
        this.shardBurstN = 0;
      }
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.t += dt;
      s.life -= dt;
      const d = dist(s.x, s.y, this.px, this.py);
      if (s.t > 0.25) {
        const pull = clamp(1400 / Math.max(40, d), 1, 26) * 60;
        s.vx += ((this.px - s.x) / (d || 1)) * pull * dt;
        s.vy += ((this.py - s.y) / (d || 1)) * pull * dt;
      }
      s.vx *= 1 - 1.6 * dt;
      s.vy *= 1 - 1.6 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (d < this.pr + 12 || s.life <= 0) {
        if (s.life > 0) {
          this.score += 15 * this.mult() * (this.score2xT > 0 ? 2 : 1);
          if (this.overcharge <= 0) {
            this.charge = Math.min(100, this.charge + 2.9);
            if (this.charge >= 100) this.triggerOvercharge();
          }
          // burst cues: start + throttled heartbeat + settle at the end
          if (this.shardBurstN === 0 || this.shardCueT <= 0) {
            if (!music.action('pickup')) sfx.pickup();
            this.shardCueT = 0.2;
          }
          this.shardBurstN++;
          this.shardEndT = 0.45;
          this.spark(s.x, s.y, 3, '#79f2ff', 160, 2);
        }
        this.shards.splice(i, 1);
      }
    }
  }

  triggerOvercharge() {
    this.overcharge = 8 * this.swordPower.ocDur;
    this.charge = 100;
    this.flash = 0.6;
    this.flashColor = '#ffd166';
    this.shake(0.5);
    this.ring(this.px, this.py, 320, '#ffd166', 0.7, 6);
    this.ring(this.px, this.py, 180, '#ffffff', 0.4, 4);
    this.text(this.px, this.py - 50, this.t().overchargeText, '#ffd166', 26);
    this.spark(this.px, this.py, 40, '#ffd166', 420, 3);
    sfx.overcharge();
    tgHaptic('success');
  }

  private updateSword(dt: number) {
    const s = this.sw;
    if (s.state === 'held') {
      s.x = this.px;
      s.y = this.py;
      s.spin = 0;
      return;
    }
    s.spin += dt * 24;
    if (s.state === 'flying') {
      const px = s.x;
      const py = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.travelled += Math.hypot(s.vx, s.vy) * dt;
      s.trail.push({ x: s.x, y: s.y, a: 1 });
      if (s.trail.length > 16) s.trail.shift();
      if (Math.random() < dt * 40) this.spark(s.x, s.y, 1, '#bff6ff', 120, 2);
      // mechanic hooks: deflection + magnetism (checked before damage)
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.hidden) continue;
        if (e.mech === 'projectile_deflection' && (e.mechPhase ?? 0) === 1 && dist(e.x, e.y, s.x, s.y) < e.r + 46) {
          s.state = 'returning';
          s.hits.clear();
          this.spark(s.x, s.y, 10, '#9be9ff', 300, 2.6);
          this.text(e.x, e.y - e.r - 26, this.t().mechGuard, '#9be9ff', 22);
          sfx.slash();
          break;
        }
        if (e.mech === 'sword_magnetism' && (e.mechPhase ?? 0) === 1) {
          const ma = Math.atan2(e.y - s.y, e.x - s.x);
          s.vx += Math.cos(ma) * 900 * dt;
          s.vy += Math.sin(ma) * 900 * dt;
        }
      }
      // hit enemies along the segment
      for (const e of this.enemies) {
        if (e.hp <= 0 || s.hits.has(e.id)) continue;
        if (segDist(e.x, e.y, px, py, s.x, s.y) < e.r + 16) {
          s.hits.add(e.id);
          // throwing the sword THROUGH an open counter window = double damage
          const counter = isBoss(e.kind) && (e.counterT ?? 0) > 0;
          this.hurtEnemy(e, this.dmg((3 + (this.overcharge > 0 ? 2 : 0)) * (counter ? 2 : 1)), px, py, 170, true, true);
          if (counter) {
            e.counterT = 0;
            e.mechT = 0; // teleport handler wraps up into the retreat
            this.text(e.x, e.y - e.r - 30, this.t().mechCounter, '#ffd166', 28);
            this.shake(0.5);
            this.flash = 0.3;
            this.flashColor = '#ffd166';
            sfx.overcharge();
          }
          if (this.overcharge > 0) this.chain(e, 3);
        }
      }
      // Blade Rush: shatter obstacles the blade flies through
      if (this.mode === 'rush') this.bladeHitObstacles(px, py, s.x, s.y, s.hits);
      let stop = false;
      const pad = 14;
      if (s.x < pad || s.x > this.W - pad || s.y < pad || s.y > this.H - pad) {
        s.x = clamp(s.x, pad, this.W - pad);
        s.y = clamp(s.y, pad, this.H - pad);
        stop = true;
      }
      // sword-disruption aura shortens the blade's effective reach
      if (s.travelled >= (this.swordDisruptT > 0 ? s.maxDist * 0.55 : s.maxDist)) stop = true;
      if (stop) {
        s.state = 'stuck';
        s.stuckT = 0;
        this.ring(s.x, s.y, 74, '#79f2ff', 0.4, 3);
        this.spark(s.x, s.y, 14, '#bff6ff', 280, 2.6);
        this.shake(0.12);
      }
    } else if (s.state === 'stuck') {
      s.stuckT += dt;
      s.spin = 0;
      if (Math.random() < dt * 3) this.bolt(s.x, s.y, s.x + rand(40, -40), s.y + rand(40, -40), '#9be9ff', 1.6, 10, 0.12);
      if (Math.random() < dt * 8) this.spark(s.x, s.y, 1, '#bff6ff', 90, 2);
    } else if (s.state === 'returning') {
      const dx = this.px - s.x;
      const dy = this.py - s.y;
      const d = Math.hypot(dx, dy) || 1;
      // SHORT blades snap back fast, LONG blades are sluggish to recover.
      // This is what actually makes reach a trade-off rather than pure upside.
      const reach = this.mode === 'rush' ? this.rushBlade.reach : this.swordPower.reach ?? 1;
      const speed = (1250 / Math.max(0.6, reach)) * this.returnSpeedMul();
      const px = s.x;
      const py = s.y;
      s.x += (dx / d) * speed * dt;
      s.y += (dy / d) * speed * dt;
      s.trail.push({ x: s.x, y: s.y, a: 1 });
      if (s.trail.length > 14) s.trail.shift();
      for (const e of this.enemies) {
        if (e.hp <= 0 || s.hits.has(e.id)) continue;
        if (segDist(e.x, e.y, px, py, s.x, s.y) < e.r + 16) {
          s.hits.add(e.id);
          this.hurtEnemy(e, this.dmg(2 + (this.overcharge > 0 ? 1 : 0)), px, py, 150, false, true);
        }
      }
      if (d < this.pr + 14) {
        s.state = 'held';
        s.trail.length = 0;
        this.spark(this.px, this.py, 10, '#bff6ff', 220, 2.4);
        this.ring(this.px, this.py, 56, '#79f2ff', 0.28, 3);
        sfx.catchSword();
        this.shake(0.08);
        this.emitHud();
      }
    }
  }

  private updateSideSwords(dt: number) {
    for (let i = this.sideSwords.length - 1; i >= 0; i--) {
      const s = this.sideSwords[i];
      const px = s.x;
      const py = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.travelled += Math.hypot(s.vx, s.vy) * dt;
      s.trail.push({ x: s.x, y: s.y, a: 1 });
      if (s.trail.length > 14) s.trail.shift();
      if (Math.random() < dt * 35) this.spark(s.x, s.y, 1, '#bff6ff', 120, 2);
      for (const e of this.enemies) {
        if (e.hp <= 0 || s.hits.has(e.id)) continue;
        if (segDist(e.x, e.y, px, py, s.x, s.y) < e.r + 16) {
          s.hits.add(e.id);
          this.hurtEnemy(e, this.dmg(2 + (this.overcharge > 0 ? 1 : 0)), px, py, 140, false, true);
        }
      }
      let stop = false;
      const pad = 14;
      if (s.x < pad || s.x > this.W - pad || s.y < pad || s.y > this.H - pad) stop = true;
      if (s.travelled >= s.maxDist) stop = true;
      if (stop) {
        this.spark(s.x, s.y, 8, '#79f2ff', 240, 2.2);
        this.sideSwords.splice(i, 1);
      }
    }
  }

  private chain(from: Enemy, count: number) {
    let src = from;
    const used = new Set<number>([from.id]);
    for (let i = 0; i < count; i++) {
      let best: Enemy | null = null;
      let bd = 260;
      for (const e of this.enemies) {
        if (e.hp <= 0 || used.has(e.id)) continue;
        const d = dist(e.x, e.y, src.x, src.y);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (!best) return;
      used.add(best.id);
      this.bolt(src.x, src.y, best.x, best.y, '#ffe9a8', 2.5, 22, 0.2);
      this.hurtEnemy(best, this.dmg(2), src.x, src.y, 120);
      src = best;
    }
  }

  private updateEnemies(dt: number) {
    const list = this.enemies;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.hp <= 0) {
        list.splice(i, 1);
        continue;
      }
      e.t += dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
      e.squash = Math.max(0, e.squash - dt * 3);
      e.contactCd = Math.max(0, e.contactCd - dt);
      if (e.laneT) e.laneT = Math.max(0, e.laneT - dt);
      if (e.invulnT) e.invulnT = Math.max(0, e.invulnT - dt);
      const guarded = isBoss(e.kind) && ((e.invulnT ?? 0) > 0 || e.hidden);
      e.wob += dt * 6;
      const d = dist(e.x, e.y, this.px, this.py) || 1;
      const dx = (this.px - e.x) / d;
      const dy = (this.py - e.y) / d;
      e.angle = lerp(e.angle, Math.atan2(dy, dx), smooth(8, dt));
      const spd = Math.hypot(e.vx, e.vy);
      e.legPhase += dt * (3 + spd * 0.04);

      if (e.state === 'spawn') {
        if (e.t > 0.45) {
          e.state = 'chase';
          e.t = 0;
        }
      } else if (e.fleeT !== undefined && e.fleeT > 0) {
        // STUN BREAK escape — running free, control-immune, no contact hits
        e.fleeT -= dt;
        const fa = Math.atan2(e.y - this.py, e.x - this.px);
        e.vx += (Math.cos(fa) * e.speed * 1.9 - e.vx) * smooth(6, dt);
        e.vy += (Math.sin(fa) * e.speed * 1.9 - e.vy) * smooth(6, dt);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.angle = lerp(e.angle, fa, smooth(6, dt));
        e.contactCd = Math.max(e.contactCd, 0.3);
        if (Math.random() < dt * 8) this.spark(e.x, e.y, 1, '#ffd166', 90, 2);
        continue;
      } else if (!guarded && ((this.freezeT > 0 || (e.frozenT ?? 0) > 0) && (e.stunResT ?? 0) <= 0)) {
        // frozen enemies stay frozen in place (FROST orb or a frost blade)
        // — stun-immune beasts walk straight through the lock
        // — protected bosses ignore control effects while a sequence runs
        e.vx *= 1 - 10 * dt;
        e.vy *= 1 - 10 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (Math.random() < dt * 6) this.spark(e.x, e.y, 1, '#a0f0ff', 60, 2);
        continue;
      } else if (e.kind === 'snapper') {
        const wob = Math.sin(e.wob) * 0.35;
        e.vx += (Math.cos(e.angle + wob) * e.speed - e.vx) * smooth(4, dt);
        e.vy += (Math.sin(e.angle + wob) * e.speed - e.vy) * smooth(4, dt);
      } else if (e.kind === 'hound') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(3.5, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(3.5, dt);
          e.cd -= dt;
          if (d < 340 && e.cd <= 0) {
            e.state = 'wind';
            e.t = 0;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 6 * dt;
          e.vy *= 1 - 6 * dt;
          e.aimX = dx;
          e.aimY = dy;
          if (e.t > 0.42) {
            e.state = 'dash';
            e.t = 0;
            e.vx = e.aimX * 790;
            e.vy = e.aimY * 790;
            this.spark(e.x, e.y, 8, '#ff8a3d', 220, 2.4);
          }
        } else if (e.state === 'dash') {
          if (Math.random() < dt * 30) this.motes(e.x, e.y, 1, '#ff8a3d', 40, 6);
          if (e.t > 0.34) {
            e.state = 'rest';
            e.t = 0;
            e.cd = rand(2.4, 1.2);
          }
        } else {
          e.vx *= 1 - 4 * dt;
          e.vy *= 1 - 4 * dt;
          if (e.t > 0.55) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'wisp') {
        let mx = 0;
        let my = 0;
        if (d < 230) {
          mx = -dx;
          my = -dy;
        } else if (d > 340) {
          mx = dx;
          my = dy;
        }
        const perp = Math.sin(e.wob * 0.35) * 0.9;
        mx += -dy * perp;
        my += dx * perp;
        const ml = Math.hypot(mx, my) || 1;
        e.vx += ((mx / ml) * e.speed - e.vx) * smooth(3, dt);
        e.vy += ((my / ml) * e.speed - e.vy) * smooth(3, dt);
        e.cd -= dt;
        if (e.cd <= 0 && d < 520) {
          e.cd = rand(2.2, 1.35);
          e.state = 'wind';
          e.t = 0;
        }
        if (e.state === 'wind' && e.t > 0.45) {
          e.state = 'chase';
          this.projs.push({ x: e.x, y: e.y, vx: dx * 270, vy: dy * 270, r: 9, life: 5, t: 0 });
          this.spark(e.x, e.y, 6, '#c9a6ff', 180, 2.2);
        }
      } else if (e.kind === 'brute') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(2.4, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(2.4, dt);
          if (d < 150) {
            e.state = 'wind';
            e.t = 0;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 5 * dt;
          e.vy *= 1 - 5 * dt;
          if (e.t > 0.85) {
            e.state = 'rest';
            e.t = 0;
            const R = 175;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.42, 7);
            this.ring(e.x, e.y, R * 0.6, '#ffffff', 0.25, 3);
            this.spark(e.x, e.y, 22, this.mapSkin.sparkColor, 380, 3);
            this.shake(0.35);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
          }
        } else {
          e.vx *= 1 - 3 * dt;
          e.vy *= 1 - 3 * dt;
          if (e.t > 1) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'phantom') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(4.0, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(4.0, dt);
          e.cd -= dt;
          if (d < 360 && e.cd <= 0) {
            e.state = 'wind';
            e.t = 0;
            e.aimX = dx;
            e.aimY = dy;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 8 * dt;
          e.vy *= 1 - 8 * dt;
          if (e.t > 0.35) {
            e.state = 'dash';
            e.t = 0;
            e.vx = dx * 860;
            e.vy = dy * 860;
            this.spark(e.x, e.y, 10, '#ad87ff', 280, 2.4);
          }
        } else if (e.state === 'dash') {
          if (Math.random() < dt * 30) this.motes(e.x, e.y, 1, '#ad87ff', 50, 6);
          if (e.t > 0.28) {
            e.state = 'rest';
            e.t = 0;
            e.cd = rand(2.2, 1.0);
          }
        } else {
          e.vx *= 1 - 4 * dt;
          e.vy *= 1 - 4 * dt;
          if (e.t > 0.45) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'goliath') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(2.0, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(2.0, dt);
          if (d < 180) {
            e.state = 'wind';
            e.t = 0;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 6 * dt;
          e.vy *= 1 - 6 * dt;
          if (e.t > 0.9) {
            e.state = 'rest';
            e.t = 0;
            const R = 210;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.5, 8);
            this.ring(e.x, e.y, R * 0.7, '#ffffff', 0.35, 4);
            this.spark(e.x, e.y, 28, this.mapSkin.sparkColor, 420, 3.5);
            this.shake(0.45);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
          }
        } else {
          e.vx *= 1 - 3 * dt;
          e.vy *= 1 - 3 * dt;
          if (e.t > 1.1) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'weaver') {
        let mx = 0;
        let my = 0;
        if (d < 260) {
          mx = -dx;
          my = -dy;
        } else if (d > 380) {
          mx = dx;
          my = dy;
        }
        const perp = Math.sin(e.wob * 0.4) * 0.9;
        mx += -dy * perp;
        my += dx * perp;
        const ml = Math.hypot(mx, my) || 1;
        e.vx += ((mx / ml) * e.speed - e.vx) * smooth(3, dt);
        e.vy += ((my / ml) * e.speed - e.vy) * smooth(3, dt);
        e.cd -= dt;
        if (e.cd <= 0 && d < 550) {
          e.cd = rand(2.4, 1.5);
          e.state = 'wind';
          e.t = 0;
        }
        if (e.state === 'wind' && e.t > 0.5) {
          e.state = 'chase';
          for (let s = -1; s <= 1; s++) {
            const ang = Math.atan2(dy, dx) + s * 0.28;
            this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, r: 9, life: 5, t: 0 });
          }
          this.spark(e.x, e.y, 10, '#7af5ff', 220, 2.5);
        }
      } else if (e.kind === 'apex') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(2.8, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(2.8, dt);
          e.cd -= dt;
          if (d < 400 && e.cd <= 0) {
            e.state = 'wind';
            e.t = 0;
            e.aimX = dx;
            e.aimY = dy;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 5 * dt;
          e.vy *= 1 - 5 * dt;
          if (e.t > 0.6) {
            e.state = 'dash';
            e.t = 0;
            e.vx = e.aimX * 820;
            e.vy = e.aimY * 820;
            const R = 180;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.45, 6);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
            this.spark(e.x, e.y, 18, this.mapSkin.enemyAccent, 350, 3);
          }
        } else if (e.state === 'dash') {
          if (Math.random() < dt * 35) this.motes(e.x, e.y, 1, '#7af5ff', 50, 6);
          if (e.t > 0.38) {
            e.state = 'rest';
            e.t = 0;
            e.cd = rand(2.6, 1.4);
            if (this.enemies.length < 24) {
              this.queueSpawn('snapper');
            }
          }
        } else {
          e.vx *= 1 - 4 * dt;
          e.vy *= 1 - 4 * dt;
          if (e.t > 0.8) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (isElite(e.kind)) {
        this.updateGodAI(e, dt);
      } else if (isBoss(e.kind)) {
        // ── RAGE PHASE: ONE 7s pattern phase at 50% HP (rageDone guards the
        //    old bug where the condition re-fired every frame below half HP,
        //    locking the boss into permanent rage). After it ends the boss
        //    returns to normal AI with lasting enrage pressure (speed).
        if (!e.rageDone && !e.rage && e.hp <= e.maxHp * 0.5 && e.hp > 0) {
          e.rage = true;
          e.rageDone = true;
          e.rageT = 7;
          e.vx = 0;
          e.vy = 0;
          e.state = 'wind';
          e.t = 0;
          this.ring(e.x, e.y, 280, '#ff2e55', 0.7, 8);
          this.ring(e.x, e.y, 160, '#ffffff', 0.4, 4);
          this.text(e.x, e.y - e.r - 20, 'RAGE!', '#ff2e55', 28);
          this.flash = 0.5;
          this.flashColor = '#ff2e55';
          this.shake(0.7);
          sfx.overcharge();
          tgHaptic('error');
        }

        if (e.rage && e.rageT && e.rageT > 0) {
          e.rageT -= dt;
          e.vx *= 1 - 8 * dt;
          e.vy *= 1 - 8 * dt;
          e.cd -= dt;

          if (e.cd <= 0) {
            // ── Each boss has a UNIQUE rage attack ──

            if (e.kind === 'boss_warden') {
              // WARDEN: aimed triple-shot bursts directly at the player
              e.cd = 0.55;
              for (const off of [-0.2, 0, 0.2]) {
                const ang = Math.atan2(this.py - e.y, this.px - e.x) + off;
                const spd = 280;
                this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: 10, life: 5, t: 0 });
              }

            } else if (e.kind === 'boss_gargoyle') {
              // GARGOYLE: expanding ring that closes in — must blink through
              e.cd = 1.1;
              const nProj = 18;
              const ringR = 320;
              const aimAng = Math.atan2(this.py - e.y, this.px - e.x);
              for (let i = 0; i < nProj; i++) {
                const ang = (i / nProj) * TAU;
                const sx = e.x + Math.cos(ang) * ringR;
                const sy = e.y + Math.sin(ang) * ringR;
                const spd = 180;
                this.projs.push({ x: sx, y: sy, vx: -Math.cos(ang) * spd + Math.cos(aimAng) * 40, vy: -Math.sin(ang) * spd + Math.sin(aimAng) * 40, r: 11, life: 4, t: 0 });
              }
              this.ring(e.x, e.y, ringR, '#ad87ff', 0.45, 5);

            } else if (e.kind === 'boss_serpent') {
              // SERPENT: spiraling snake trail that tracks the player
              e.cd = 0.3;
              const ang = Math.atan2(this.py - e.y, this.px - e.x) + Math.sin((e.rageT ?? 0) * 6) * 0.8;
              const spd = 260;
              this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: 9, life: 5, t: 0 });

            } else if (e.kind === 'boss_colossus') {
              // COLOSSUS: growing shockwave rings + debris rain
              e.cd = 1.4;
              const R = 200 + (7 - (e.rageT ?? 0)) * 15;
              this.ring(e.x, e.y, R, '#ff5e3a', 0.55, 8);
              this.ring(e.x, e.y, R * 0.6, '#ffffff', 0.35, 4);
              if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
              this.shake(0.4);
              // debris rain: random projectiles across the arena
              for (let i = 0; i < 6; i++) {
                const rx = rand(this.W - 60, 60);
                this.projs.push({ x: rx, y: -20, vx: rand(30, -30), vy: rand(280, 200), r: 12, life: 5, t: 0 });
              }

            } else {
              // SOVEREIGN: cross-shaped laser walls that rotate + aimed snipes
              e.cd = 0.6;
              const baseAng = (e.rageT ?? 0) * 1.8;
              // 4 laser lines (cross pattern)
              for (let arm = 0; arm < 4; arm++) {
                const ang = baseAng + arm * (Math.PI / 2);
                for (let j = 1; j <= 3; j++) {
                  const spd = 160 + j * 50;
                  this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: 9, life: 4, t: 0 });
                }
              }
              // aimed snipe at the player
              const snipe = Math.atan2(this.py - e.y, this.px - e.x);
              this.projs.push({ x: e.x, y: e.y, vx: Math.cos(snipe) * 340, vy: Math.sin(snipe) * 340, r: 11, life: 5, t: 0 });
            }

            this.spark(e.x, e.y, 12, this.mapSkin.enemyAccent, 280, 2.8);
            sfx.throwSword();
          }
          if (Math.random() < dt * 18) this.motes(e.x + rand(30, -30), e.y + rand(30, -30), 1, '#ff4d6d', 80, 7);
          if (e.rageT <= 0) {
            e.rage = false;
            e.state = 'chase';
            e.t = 0;
            e.cd = rand(2, 1);
            // lasting pressure: the second half stays faster without
            // re-entering the rage phase or touching HP
            e.speed *= 1.15;
          }
          // skip normal AI during rage
        } else if (this.updateBossMechanic(e, dt)) {
          // wave-keyed mechanic owns this frame
        } else if (e.kind === 'boss_warden') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(2.2, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(2.2, dt);
          e.cd -= dt;
          if (d < 450 && e.cd <= 0) {
            e.state = 'wind';
            e.t = 0;
            e.aimX = dx;
            e.aimY = dy;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 6 * dt;
          e.vy *= 1 - 6 * dt;
          if (e.t > 0.8) {
            e.state = 'rest';
            e.t = 0;
            e.cd = rand(2.8, 1.8);
            const R = 220;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.5, 8);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
            this.spark(e.x, e.y, 24, this.mapSkin.enemyAccent, 380, 4);
            this.shake(0.5);
            for (let i = 0; i < 8; i++) {
              const ang = (i / 8) * TAU + e.wob;
              this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 240, vy: Math.sin(ang) * 240, r: 10, life: 6, t: 0 });
            }
            if (this.enemies.length < 8) this.queueSpawn('snapper');
          }
        } else {
          e.vx *= 1 - 4 * dt;
          e.vy *= 1 - 4 * dt;
          if (e.t > 0.9) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'boss_gargoyle') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(3.0, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(3.0, dt);
          e.cd -= dt;
          if (d < 480 && e.cd <= 0) {
            e.state = 'wind';
            e.t = 0;
            e.aimX = dx;
            e.aimY = dy;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 6 * dt;
          e.vy *= 1 - 6 * dt;
          if (e.t > 0.6) {
            e.state = 'dash';
            e.t = 0;
            e.vx = e.aimX * 880;
            e.vy = e.aimY * 880;
            const R = 240;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.55, 8);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
            this.spark(e.x, e.y, 28, this.mapSkin.enemyAccent, 400, 4);
            this.shake(0.6);
          }
        } else if (e.state === 'dash') {
          if (Math.random() < dt * 40) this.motes(e.x, e.y, 2, this.mapSkin.enemyAccent, 60, 7);
          if (e.t > 0.4) {
            e.state = 'rest';
            e.t = 0;
            e.cd = rand(2.4, 1.5);
            for (let i = 0; i < 10; i++) {
              const ang = (i / 10) * TAU;
              this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, r: 10, life: 6, t: 0 });
            }
            if (this.enemies.length < 10) this.queueSpawn('hound');
          }
        } else {
          e.vx *= 1 - 4 * dt;
          e.vy *= 1 - 4 * dt;
          if (e.t > 0.8) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'boss_serpent') {
        let mx = dx;
        let my = dy;
        const perp = Math.sin(e.wob * 0.5) * 1.1;
        mx += -dy * perp;
        my += dx * perp;
        const ml = Math.hypot(mx, my) || 1;
        e.vx += ((mx / ml) * e.speed - e.vx) * smooth(3.2, dt);
        e.vy += ((my / ml) * e.speed - e.vy) * smooth(3.2, dt);
        e.cd -= dt;
        if (e.cd <= 0 && d < 550) {
          e.cd = rand(2.2, 1.3);
          e.state = 'wind';
          e.t = 0;
        }
        if (e.state === 'wind' && e.t > 0.6) {
          e.state = 'chase';
          const R = 260;
          this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.55, 8);
          if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
          this.shake(0.65);
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * TAU + e.wob;
            this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 280, vy: Math.sin(ang) * 280, r: 11, life: 7, t: 0 });
          }
          this.spark(e.x, e.y, 30, this.mapSkin.enemyAccent, 350, 4);
          if (this.enemies.length < 10) this.queueSpawn('weaver');
        }
      } else if (e.kind === 'boss_colossus') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(1.8, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(1.8, dt);
          if (d < 240) {
            e.state = 'wind';
            e.t = 0;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 6 * dt;
          e.vy *= 1 - 6 * dt;
          if (e.t > 0.95) {
            e.state = 'rest';
            e.t = 0;
            const R = 300;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.6, 10);
            this.ring(e.x, e.y, R * 0.6, '#ffffff', 0.4, 5);
            this.spark(e.x, e.y, 40, this.mapSkin.sparkColor, 450, 4);
            this.shake(0.85);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
            for (let i = 0; i < 14; i++) {
              const ang = (i / 14) * TAU;
              this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, r: 12, life: 7, t: 0 });
            }
            if (this.enemies.length < 10) {
              this.queueSpawn('brute');
              this.queueSpawn('goliath');
            }
          }
        } else {
          e.vx *= 1 - 3 * dt;
          e.vy *= 1 - 3 * dt;
          if (e.t > 1.2) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } else if (e.kind === 'boss_sovereign') {
        if (e.state === 'chase') {
          e.vx += (dx * e.speed - e.vx) * smooth(3.2, dt);
          e.vy += (dy * e.speed - e.vy) * smooth(3.2, dt);
          e.cd -= dt;
          if (d < 450 && e.cd <= 0) {
            e.state = 'wind';
            e.t = 0;
            e.aimX = dx;
            e.aimY = dy;
          }
        } else if (e.state === 'wind') {
          e.vx *= 1 - 6 * dt;
          e.vy *= 1 - 6 * dt;
          if (e.t > 0.6) {
            e.state = 'dash';
            e.t = 0;
            e.vx = e.aimX * 940;
            e.vy = e.aimY * 940;
            const R = 320;
            this.ring(e.x, e.y, R, this.mapSkin.enemyAccent, 0.6, 10);
            if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
            this.spark(e.x, e.y, 40, this.mapSkin.enemyAccent, 460, 4);
            this.shake(0.9);
          }
        } else if (e.state === 'dash') {
          if (Math.random() < dt * 45) this.motes(e.x, e.y, 2, '#ffffff', 70, 7);
          if (e.t > 0.38) {
            e.state = 'rest';
            e.t = 0;
            e.cd = rand(2.2, 1.2);
            for (let i = 0; i < 16; i++) {
              const ang = (i / 16) * TAU + e.wob;
              this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 300, vy: Math.sin(ang) * 300, r: 12, life: 8, t: 0 });
            }
            if (this.enemies.length < 12) {
              this.queueSpawn('apex');
              this.queueSpawn('weaver');
            }
          }
        } else {
          e.vx *= 1 - 4 * dt;
          e.vy *= 1 - 4 * dt;
          if (e.t > 0.7) {
            e.state = 'chase';
            e.t = 0;
          }
        }
      } // closes last boss else-if body
      } // closes isBoss block

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // bounds — bodies may poke past the edge a little (tall silhouettes,
      // shoulder spikes), but can never slide fully off-screen. Top pad is
      // larger because head ornaments reach ~2.1r above the center.
      const padX = e.r * 0.75;
      const padTop = e.r * 1.6;
      if (e.x < padX) {
        e.x = padX;
        e.vx = Math.abs(e.vx) * 0.4;
      }
      if (e.x > this.W - padX) {
        e.x = this.W - padX;
        e.vx = -Math.abs(e.vx) * 0.4;
      }
      if (e.y < padTop) {
        e.y = padTop;
        e.vy = Math.abs(e.vy) * 0.4;
      }
      if (e.y > this.H - e.r) {
        e.y = this.H - e.r;
        e.vy = -Math.abs(e.vy) * 0.4;
      }
      if (this.mapProps.length) this.pushEnemyOutOfProps(e);

      // contact damage (a vanished boss cannot touch you)
      if (e.state !== 'spawn' && !e.hidden && d < e.r + this.pr - 2 && e.contactCd <= 0 && e.kind !== 'wisp') {
        e.contactCd = 0.5;
        this.hurtPlayer(e.dmg, e.x, e.y);
        e.vx -= dx * 260;
        e.vy -= dy * 260;
      }
    }

    // separation
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const rr = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const push = ((rr - d) / d) * 0.5;
          const mA = b.kind === 'brute' && a.kind !== 'brute' ? 1.6 : 1;
          const mB = a.kind === 'brute' && b.kind !== 'brute' ? 1.6 : 1;
          a.x -= dx * push * mA;
          a.y -= dy * push * mA;
          b.x += dx * push * mB;
          b.y += dy * push * mB;
        }
      }
    }
    // separation runs after the bounds clamp and used to fling bodies
    // fully off-screen — re-clamp to the same small-overshoot allowance
    for (const en of list) {
      const ox = en.r * 0.75;
      const oyTop = en.r * 1.6;
      if (en.x < ox) en.x = ox;
      if (en.x > this.W - ox) en.x = this.W - ox;
      if (en.y < oyTop) en.y = oyTop;
      if (en.y > this.H - en.r) en.y = this.H - en.r;
    }
  }

  // ---------------------------------------------------------------- boss mechanics
  /**
   * Wave-keyed mechanic dispatch. Returns true when a handler owns the
   * boss for this frame; false falls through to the legacy chassis AI
   * (mechanics without a handler keep their original behaviour).
   */
  private updateBossMechanic(e: Enemy, dt: number): boolean {
    // Review: every mechanic runs 30% faster — wind-ups, cadences and
    // in-handler movement all tighten together.
    dt *= 1.3;
    switch (e.mech) {
      // Tier 1 — fundamental combat (waves 5–50)
      case 'heavy_strike':
        this.mechHeavyStrike(e, dt);
        return true;
      case 'double_slash':
        this.mechDoubleSlash(e, dt);
        return true;
      case 'shield_guard':
        this.mechShieldGuard(e, dt);
        return true;
      case 'charging_attack':
        this.mechChargingAttack(e, dt);
        return true;
      case 'counter_stance':
        this.mechCounterStance(e, dt);
        return true;
      case 'ground_slam':
        this.mechGroundSlam(e, dt);
        return true;
      case 'quick_combo':
        this.mechQuickCombo(e, dt);
        return true;
      case 'healing_phase':
        this.mechHealingPhase(e, dt);
        return true;
      case 'rotating_attack':
        this.mechRotatingAttack(e, dt);
        return true;
      case 'rage_transformation':
        this.mechRageTransformation(e, dt);
        return true;
      // Tier 2 — positioning and reactions (waves 55–100)
      case 'teleport_behind':
        this.mechTeleportBehind(e, dt);
        return true;
      case 'fake_teleport':
        this.mechFakeTeleport(e, dt);
        return true;
      case 'sword_throw':
        this.mechSwordThrow(e, dt);
        return true;
      case 'shadow_clone':
        this.mechShadowClone(e, dt);
        return true;
      case 'trap_placement':
        this.mechTrapPlacement(e, dt);
        return true;
      case 'disarming_strike':
        this.mechDisarmingStrike(e, dt);
        return true;
      case 'dash_combo':
        this.mechDashCombo(e, dt);
        return true;
      case 'vanishing_attack':
        this.mechVanishingAttack(e, dt);
        return true;
      case 'delayed_explosion':
        this.mechDelayedExplosion(e, dt);
        return true;
      case 'multi_stage_rage':
        this.mechMultiStageRage(e, dt);
        return true;
      // Tier 3 — combat mastery (waves 105–150)
      case 'parry_duel':
        this.mechParryDuel(e, dt);
        return true;
      case 'mirror_fighter':
        this.mechMirrorFighter(e, dt);
        return true;
      case 'armor_break':
        this.mechArmorBreak(e, dt);
        return true;
      case 'weapon_disruption':
        this.mechWeaponDisruption(e, dt);
        return true;
      case 'arena_hazards':
        this.mechArenaHazards(e, dt);
        return true;
      case 'berserker_rush':
        this.mechBerserkerRush(e, dt);
        return true;
      case 'counter_counter':
        this.mechCounterCounter(e, dt);
        return true;
      case 'attack_directions':
        this.mechAttackDirections(e, dt);
        return true;
      case 'weak_point_rotation':
        this.mechWeakPointRotation(e, dt);
        return true;
      case 'adaptive_rage':
        this.mechAdaptiveRage(e, dt);
        return true;
      // Tier 4 — elite combat (waves 155–200)
      case 'delayed_attacks':
        this.mechDelayedAttacks(e, dt);
        return true;
      case 'teleport_chain':
        this.mechTeleportChain(e, dt);
        return true;
      case 'sword_magnetism':
        this.mechSwordMagnetism(e, dt);
        return true;
      case 'false_vulnerability':
        this.mechFalseVulnerability(e, dt);
        return true;
      case 'arena_confinement':
        this.mechArenaConfinement(e, dt);
        return true;
      case 'projectile_deflection':
        this.mechProjectileDeflection(e, dt);
        return true;
      case 'summoned_guards':
        this.mechSummonedGuards(e, dt);
        return true;
      case 'stance_switching':
        this.mechStanceSwitching(e, dt);
        return true;
      case 'precision_counter':
        this.mechPrecisionCounter(e, dt);
        return true;
      case 'overdrive':
        this.mechOverdrive(e, dt);
        return true;
      // Tier 5 — master encounters (waves 205–250)
      case 'attack_prediction':
        this.mechAttackPrediction(e, dt);
        return true;
      case 'reversal':
        this.mechReversal(e, dt);
        return true;
      case 'dual_phase':
        this.mechDualPhase(e, dt);
        return true;
      case 'moving_weak_points':
        this.mechMovingWeakPoints(e, dt);
        return true;
      case 'clone_combination':
        this.mechCloneCombination(e, dt);
        return true;
      case 'perfect_dodge':
        this.mechPerfectDodge(e, dt);
        return true;
      case 'arena_transformation':
        this.mechArenaTransformation(e, dt);
        return true;
      case 'weapon_challenge':
        this.mechWeaponChallenge(e, dt);
        return true;
      case 'final_judgment':
        this.mechFinalJudgment(e, dt);
        return true;
      case 'final_boss':
        this.mechFinalBoss(e, dt);
        return true;
      default:
        return false;
    }
  }

  /** Shared: float toward the player at the boss's speed. */
  private mechPursue(e: Enemy, dt: number, k = 2.6) {
    const d = dist(this.px, this.py, e.x, e.y) || 1;
    const dx = (this.px - e.x) / d;
    const dy = (this.py - e.y) / d;
    // sharper pursuit — bosses commit to the chase line faster
    const kk = k * 1.3;
    e.vx += (dx * e.speed - e.vx) * smooth(kk, dt);
    e.vy += (dy * e.speed - e.vy) * smooth(kk, dt);
  }

  /** Shared: damped standstill (wind-ups, recoveries, vanished states). */
  private mechIdle(e: Enemy, dt: number) {
    e.vx *= 1 - 5 * dt;
    e.vy *= 1 - 5 * dt;
  }

  /* wave 5 — delayed heavy attack with a marked impact zone */
  private mechHeavyStrike(e: Enemy, dt: number) {
    if (e.mechPhase === 0) {
      this.mechPursue(e, dt, 2.4);
      e.cd -= dt;
      const d = dist(this.px, this.py, e.x, e.y);
      if (d < 540 && e.cd <= 0) {
        e.mechPhase = 1;
        e.mechT = 1.15;
        // the zone locks where the player stands NOW — move before it lands
        this.zones.push({
          x: clamp(this.px, 130, this.W - 130),
          y: clamp(this.py, 130, this.H - 130),
          r: 110,
          t: 0,
          dur: 1.15,
          dmg: e.dmg,
          owner: e.id,
          kind: 'slam',
        });
        this.ring(this.px, this.py, 110, '#ff4d6d', 0.5, 4);
        this.text(this.px, this.py - 120, '!', '#ff4d6d', 34);
        sfx.throwSword();
      }
    } else if (e.mechPhase === 1) {
      // rear back — stationary and freely hittable (the punish window)
      this.mechIdle(e, dt);
      e.mechT -= dt;
      if (e.mechT <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.9; // brief recovery while the zone resolves
        e.cd = rand(3.2, 2.4);
        this.shake(0.4);
        if (!music.action('boss')) sfx.hit('heavy');
      }
    } else {
      this.mechIdle(e, dt);
      e.mechT -= dt;
      if (e.mechT <= 0) e.mechPhase = 0;
    }
  }

  /* wave 25 — guard/opens cycle; punishes careless attacks */
  private mechCounterStance(e: Enemy, dt: number) {
    this.mechPursue(e, dt, e.mechPhase === 0 ? 1.6 : 3.0);
    if (e.cd > 0) e.cd -= dt;
    e.mechT -= dt;
    if (e.mechT <= 0) {
      if (e.mechPhase === 0) {
        // guard drops → opening!
        e.mechPhase = 1;
        e.mechT = rand(2.2, 1.8);
        e.invulnT = 0;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
        this.ring(e.x, e.y, e.r * 1.6, '#7dffb2', 0.5, 4);
        sfx.catchSword();
      } else {
        // guard back up
        e.mechPhase = 0;
        e.mechT = rand(3.2, 2.4);
        e.invulnT = 0.25;
        this.text(e.x, e.y - e.r - 26, this.t().mechGuard, '#9be9ff', 22);
        this.ring(e.x, e.y, e.r * 1.4, '#9be9ff', 0.4, 4);
        sfx.ui();
      }
    }
    if (e.mechPhase === 0) e.invulnT = 0.25; // continuously protected while guarding
  }

  /** Called when a player attack is rejected by a protected boss. */
  private counterPunish(e: Enemy) {
    if (e.mech !== 'counter_stance' || e.mechPhase !== 0 || e.cd > 0 || e.hidden) return;
    e.cd = 1.6;
    const ang = Math.atan2(this.py - e.y, this.px - e.x);
    for (const off of [-0.16, 0, 0.16]) {
      this.projs.push({
        x: e.x, y: e.y,
        vx: Math.cos(ang + off) * 300, vy: Math.sin(ang + off) * 300,
        r: 10, life: 5, t: 0, dmg: e.dmg,
      });
    }
    this.text(e.x, e.y - e.r - 26, this.t().mechCounter, '#ff4d6d', 24);
    this.spark(e.x, e.y, 12, '#9be9ff', 300, 2.6);
    sfx.throwSword();
  }

  /* wave 55 — vanish, reappear behind the player, warn, strike, counter window */
  private mechTeleportBehind(e: Enemy, dt: number) {
    const fast = e.rageDone ? 0.7 : 1; // enrage tightens the whole cycle
    switch (e.mechPhase) {
      case 0: { // breathing chase before the next sequence
        this.mechPursue(e, dt, 2.8);
        // ranged pressure between teleports so walking up is never free
        if ((e.cd -= dt) <= 0) {
          e.cd = rand(2.6, 2.0);
          this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 340);
        }
        e.mechT -= dt;
        if (e.mechT <= 0) {
          e.mechPhase = 1;
          e.mechT = 0.4;
          e.hidden = true;
          this.ring(e.x, e.y, 90, '#a97bff', 0.5, 5);
          this.motes(e.x, e.y, 14, '#a97bff', 160, 8);
          sfx.recall();
        }
        break;
      }
      case 1: { // vanished — reappear behind the player
        this.mechIdle(e, dt);
        e.mechT -= dt;
        if (e.mechT <= 0) {
          const bx = this.px - this.aimX * 190;
          const by = this.py - this.aimY * 190;
          e.x = clamp(bx, e.r + 10, this.W - e.r - 10);
          e.y = clamp(by, e.r + 10, this.H - e.r - 10);
          // never on top of the player
          const dd = dist(e.x, e.y, this.px, this.py);
          if (dd < 130) {
            const a = Math.atan2(e.y - this.py, e.x - this.px);
            e.x = clamp(this.px + Math.cos(a) * 150, e.r + 10, this.W - e.r - 10);
            e.y = clamp(this.py + Math.sin(a) * 150, e.r + 10, this.H - e.r - 10);
          }
          e.hidden = false;
          e.mechPhase = 2;
          e.mechT = 1.0 * fast;
          e.laneT = e.mechT; // strike-lane telegraph for the warning
          // lock the strike direction now — the lane telegraph shows it
          const ax = this.px - e.x;
          const ay = this.py - e.y;
          const al = Math.hypot(ax, ay) || 1;
          e.aimX = ax / al;
          e.aimY = ay / al;
          this.ring(e.x, e.y, 70, '#a97bff', 0.5, 5);
          this.text(e.x, e.y - e.r - 30, this.t().mechBehind, '#ffd166', 26);
          sfx.overcharge();
        }
        break;
      }
      case 2: { // warning — locked direction, visible lane
        this.mechIdle(e, dt);
        e.mechT -= dt;
        if (e.mechT <= 0) {
          e.mechPhase = 3;
          e.mechT = 0.35;
          e.mechFlag = false;
          e.vx = e.aimX * 1080 * (e.rageDone ? 1.2 : 1);
          e.vy = e.aimY * 1080 * (e.rageDone ? 1.2 : 1);
          this.spark(e.x, e.y, 14, '#ffd166', 320, 2.8);
          sfx.slash();
        }
        break;
      }
      case 3: { // lunge — one contact check, then resolve
        e.mechT -= dt;
        if (!e.mechFlag && e.contactCd <= 0 && dist(e.x, e.y, this.px, this.py) < e.r + this.pr + 44) {
          e.mechFlag = true; // player got hit — no counter window
          e.contactCd = 0.6; // suppress the generic contact hit this lunge
          this.hurtPlayer(e.dmg, e.x, e.y);
        }
        if (e.mechT <= 0) {
          if (e.mechFlag) {
            e.mechPhase = 5;
            e.mechT = 0.35;
            e.hidden = true;
            this.motes(e.x, e.y, 12, '#a97bff', 150, 8);
            sfx.recall();
          } else {
            // clean dodge → fair counter window for the sword throw
            e.mechPhase = 4;
            e.mechT = 1.4;
            e.counterT = 1.4;
            this.mechIdle(e, dt);
            this.text(e.x, e.y - e.r - 30, this.t().mechCounter, '#ffd166', 26);
            this.ring(e.x, e.y, e.r * 1.7, '#ffd166', 0.55, 5);
            sfx.catchSword();
          }
        }
        break;
      }
      case 4: { // recovery — counter window open
        this.mechIdle(e, dt);
        e.mechT -= dt;
        e.counterT = Math.max(0, e.mechT);
        if (e.mechT <= 0) {
          e.counterT = 0;
          e.mechPhase = 5;
          e.mechT = 0.35;
          e.hidden = true;
          this.motes(e.x, e.y, 12, '#a97bff', 150, 8);
          sfx.recall();
        }
        break;
      }
      default: { // 5 — retreated, reappear at a safe spot, breathe
        this.mechIdle(e, dt);
        e.mechT -= dt;
        if (e.mechT <= 0) {
          let tx = rand(this.W - 120, 120);
          let ty = rand(this.H - 120, 120);
          for (let i = 0; i < 12 && dist(tx, ty, this.px, this.py) < 260; i++) {
            tx = rand(this.W - 120, 120);
            ty = rand(this.H - 120, 120);
          }
          e.x = clamp(tx, e.r + 10, this.W - e.r - 10);
          e.y = clamp(ty, e.r + 10, this.H - e.r - 10);
          e.hidden = false;
          e.mechPhase = 0;
          e.mechT = e.rageDone ? rand(3, 2.2) : rand(4.5, 3.5);
          e.contactCd = 0.4;
          this.ring(e.x, e.y, 70, '#a97bff', 0.5, 5);
          sfx.recall();
        }
        break;
      }
    }
  }

  /** Telegraphed ground danger zones — slam/burst fire on delay, traps on
   *  proximity after arming, fields burn while the player stands inside. */
  private updateZones(dt: number) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      if (z.kind === 'field') {
        if (Math.random() < dt * 8) {
          const a = Math.random() * TAU;
          this.motes(z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r, 1, '#ff8a3d', 40, 7);
        }
        if (dist(z.x, z.y, this.px, this.py) < z.r && Math.random() < dt * 2.2) {
          this.hurtPlayer(z.dmg, z.x, z.y);
        }
        if (z.t >= z.dur) this.zones.splice(i, 1);
        continue;
      }
      if (z.kind === 'trap') {
        const armed = z.t >= (z.arm ?? 0.45);
        if (armed && dist(z.x, z.y, this.px, this.py) < z.r) {
          this.fireZone(z);
          this.zones.splice(i, 1);
        } else if (z.t >= z.dur) {
          // expired without triggering — a quiet poof, no damage
          this.motes(z.x, z.y, 4, '#a97bff', 70, 5);
          this.zones.splice(i, 1);
        }
        continue;
      }
      if (Math.random() < dt * 10) {
        const a = Math.random() * TAU;
        this.motes(z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r, 1, '#ff4d6d', 40, 6);
      }
      if (z.t >= z.dur) {
        this.fireZone(z);
        this.zones.splice(i, 1);
      }
    }
  }

  /** Resolve a slam/burst/trap zone: FX + damage if the player is inside. */
  private fireZone(z: DangerZone) {
    this.ring(z.x, z.y, z.r * 1.2, z.kind === 'burst' ? '#ff8a3d' : '#ff4d6d', 0.6, 7);
    this.ring(z.x, z.y, z.r * 0.7, '#ffffff', 0.4, 4);
    this.spark(z.x, z.y, 22, '#ff8a3d', 380, 3);
    this.shake(0.55);
    sfx.hit('heavy');
    if (dist(z.x, z.y, this.px, this.py) < z.r) this.hurtPlayer(z.dmg, z.x, z.y);
  }

  // ------------------------------------------------- shared mechanic tools
  /** Aim the boss at the player (unit vector). */
  private mechFace(e: Enemy) {
    const d = dist(this.px, this.py, e.x, e.y) || 1;
    e.aimX = (this.px - e.x) / d;
    e.aimY = (this.py - e.y) / d;
  }

  private mechShoot(e: Enemy, ang: number, speed = 300, r = 10, life = 5) {
    if (this.projs.length > 90) return;
    // Review: mechanic shots fly 25% faster — reads as pressure, not a slow
    // parade. All fans/rings/aimed shots funnel through here.
    const v = speed * 1.25;
    this.projs.push({ x: e.x, y: e.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, r, life, t: 0, dmg: e.dmg });
  }

  /** Fan of shots centred on the player. */
  private mechFan(e: Enemy, n: number, spread: number, speed = 300) {
    const base = Math.atan2(this.py - e.y, this.px - e.x);
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0 : i / (n - 1) - 0.5;
      this.mechShoot(e, base + k * spread, speed);
    }
  }

  /** Radial ring of shots. */
  private mechRingShots(e: Enemy, n: number, speed = 260, off = 0) {
    for (let i = 0; i < n; i++) this.mechShoot(e, (i / n) * TAU + off, speed);
  }

  /** One-shot melee check (suppresses the generic contact hit).
   *  Review: swings whiffed against a strafing player — added a short
   *  strike-step (the windup flash is the tell) and +20 reach so melee
   *  kits connect; a landed hit gets its own red impact burst. */
  private mechMeleeHit(e: Enemy, reach: number, dmgMul = 1): boolean {
    if (e.state === 'spawn' || e.contactCd > 0) return false;
    let d = dist(e.x, e.y, this.px, this.py);
    if (d > reach && d < reach + 130) {
      const a = Math.atan2(this.py - e.y, this.px - e.x);
      const step = Math.min(d - reach + 12, 105);
      e.x = clamp(e.x + Math.cos(a) * step, e.r * 0.75, this.W - e.r * 0.75);
      e.y = clamp(e.y + Math.sin(a) * step, e.r * 1.6, this.H - e.r);
      this.spark(e.x, e.y, 8, '#ffd166', 260, 2.4);
      d = dist(e.x, e.y, this.px, this.py);
    }
    if (d < reach + 20) {
      e.contactCd = 0.55;
      this.hurtPlayer(e.dmg * dmgMul, e.x, e.y);
      this.ring(this.px, this.py, 74, '#ff4d6d', 0.35, 5);
      this.spark(this.px, this.py, 14, '#ff4d6d', 380, 2.8);
      return true;
    }
    return false;
  }

  private mechBurst(x: number, y: number, r: number, dur: number, dmg: number, owner: number) {
    if (this.zones.length > 40) return;
    this.zones.push({ x, y, r, t: 0, dur, dmg, owner, kind: 'burst' });
  }

  private mechTrap(x: number, y: number, r: number, dur: number, dmg: number, owner: number) {
    if (this.zones.length > 40) return;
    this.zones.push({ x, y, r, t: 0, dur, dmg, owner, kind: 'trap', arm: 0.45 });
  }

  private mechField(x: number, y: number, r: number, dur: number, dmg: number, owner: number) {
    if (this.zones.length > 40) return;
    this.zones.push({ x, y, r, t: 0, dur, dmg, owner, kind: 'field' });
  }

  /** Alive count of the boss's mechanic-owned minions (prunes dead ids). */
  private mechAlive(e: Enemy): number {
    if (!e.mechIds || e.mechIds.length === 0) return 0;
    let n = 0;
    const alive: number[] = [];
    for (const id of e.mechIds) {
      const m = this.enemies.find((x) => x.id === id);
      if (m && m.hp > 0) {
        n++;
        alive.push(id);
      }
    }
    e.mechIds = alive;
    return n;
  }

  /** Spawn a mechanic-owned minion (clone/guard); returns its id or -1. */
  private mechMinion(e: Enemy, kind: EnemyKind, hpFrac: number): number {
    if (this.enemies.length >= 10) return -1;
    const before = this.enemies.length;
    const a = Math.random() * TAU;
    this.spawnEnemy(kind, clamp(e.x + Math.cos(a) * 120, 60, this.W - 60), clamp(e.y + Math.sin(a) * 120, 60, this.H - 60));
    const m = this.enemies[before];
    m.hp = m.maxHp = Math.max(6, Math.round(e.maxHp * hpFrac));
    m.dmg = Math.max(1, e.dmg - 1);
    e.mechIds = e.mechIds ?? [];
    e.mechIds.push(m.id);
    return m.id;
  }

  /* ───────────────────────── Tier 1 (waves 5–50) ───────────────────────── */

  /* double_slash — two quick sword swings with a beat between them */
  private mechDoubleSlash(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.28;
        this.mechFace(e);
      }
      return;
    }
    if (phase === 1 || phase === 3) {
      // the FAST slash — two melee swings, the second releases the lanes
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        const hit = this.mechMeleeHit(e, e.r + this.pr + 44);
        // swing whoosh: bigger cone, red trail on a landed blow
        this.spark(e.x + e.aimX * e.r, e.y + e.aimY * e.r, hit ? 18 : 12, hit ? '#ff4d6d' : '#ffffff', hit ? 420 : 320, hit ? 3.2 : 2.6, 1.5, Math.atan2(e.aimY, e.aimX));
        sfx.slash();
        if (phase === 1) {
          e.mechPhase = 2;
          e.mechT = 0.16;
        } else {
          // TWO blade paths appear after the slash — dodge out of the lines
          this.spawnDoubleSlashLanes(e);
          e.mechPhase = 4;
        }
      }
      return;
    }
    if (phase === 2) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 3;
        e.mechT = 0.22;
        this.mechFace(e);
      }
      return;
    }
    // phase4 — the lanes sweep fast, reposition onto the player, sweep again
    this.mechIdle(e, dt);
    if (this.updateSlashLanes(e, dt)) {
      e.mechLanes = undefined;
      e.mechPhase = 0;
      e.cd = rand(3, 2.2);
    }
  }

  /** Two parallel blade lanes along the boss→player line. */
  private spawnDoubleSlashLanes(e: Enemy) {
    const ax = this.px - e.x;
    const ay = this.py - e.y;
    const L = Math.hypot(ax, ay) || 1;
    const dx = ax / L;
    const dy = ay / L;
    const len = Math.min(Math.max(L + 240, 420), Math.max(this.W, this.H) * 0.9);
    e.mechLanes = [-58, 58].map((off) => ({
      ox: e.x - dy * off,
      oy: e.y + dx * off,
      dx,
      dy,
      len,
      off,
      warn: 0.5,
      sweep: 0.34,
      t: 0,
      hit: false,
      pass: 0,
    }));
    this.text(e.x, e.y - e.r - 30, '!!', '#ff4d6d', 30);
    this.ring(e.x, e.y, e.r + 24, '#ff4d6d', 0.4, 4);
    sfx.throwSword();
  }

  /** Advance both lanes — true once every lane has swept twice. */
  private updateSlashLanes(e: Enemy, dt: number): boolean {
    const lanes = e.mechLanes;
    if (!lanes || lanes.length === 0) return true;
    let pending = false;
    for (const ln of lanes) {
      if (ln.pass >= 2) continue;
      ln.t += dt;
      if (ln.t < ln.warn) {
        pending = true;
        continue;
      }
      const k = (ln.t - ln.warn) / ln.sweep;
      if (k < 1) {
        pending = true;
        if (!ln.hit) {
          const rx = this.px - ln.ox;
          const ry = this.py - ln.oy;
          const along = rx * ln.dx + ry * ln.dy;
          const side = Math.abs(rx * ln.dy - ry * ln.dx);
          if (along >= -20 && along <= ln.len + 20 && side < 36) {
            ln.hit = true;
            this.hurtPlayer(e.dmg * 0.7, e.x, e.y);
            this.shake(0.25);
          }
        }
        continue;
      }
      // first sweep done — REPOSITION onto where the player stands NOW
      ln.pass++;
      if (ln.pass >= 2) continue;
      const ax = this.px - e.x;
      const ay = this.py - e.y;
      const L = Math.hypot(ax, ay) || 1;
      ln.dx = ax / L;
      ln.dy = ay / L;
      ln.ox = e.x - ln.dy * ln.off;
      ln.oy = e.y + ln.dx * ln.off;
      ln.len = Math.min(Math.max(L + 240, 420), Math.max(this.W, this.H) * 0.9);
      ln.t = 0;
      ln.hit = false;
      ln.warn = 0.42;
      ln.sweep = 0.3;
      pending = true;
      this.ring(e.x, e.y, e.r + 30, '#ff4d6d', 0.35, 3);
    }
    return !pending;
  }

  /* shield_guard — frontal arc heavily reduced; flank it for full damage */
  private mechShieldGuard(e: Enemy, dt: number) {
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(4.4, 3.4);
      e.mechPhase = 1;
      e.mechT = 1.8;
      this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
      this.ring(e.x, e.y, e.r * 1.6, '#7dffb2', 0.5, 4);
      sfx.catchSword();
      return;
    }
    if (e.mechPhase === 1) {
      this.mechPursue(e, dt, 3.0);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        this.text(e.x, e.y - e.r - 26, this.t().mechGuard, '#9be9ff', 22);
        this.ring(e.x, e.y, e.r * 1.4, '#9be9ff', 0.4, 4);
        sfx.ui();
      }
      return;
    }
    // guarding: crawl toward the player, but the shield (aim) only turns slowly
    if (!e.aimX && !e.aimY) this.mechFace(e);
    this.mechPursue(e, dt, 1.5);
    const target = Math.atan2(this.py - e.y, this.px - e.x);
    const cur = Math.atan2(e.aimY, e.aimX);
    const da = ((target - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const turn = cur + clamp(da, -1.1 * dt, 1.1 * dt);
    e.aimX = Math.cos(turn);
    e.aimY = Math.sin(turn);
  }

  /* charging_attack — telegraphed rush across the arena, stunned after */
  private mechChargingAttack(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0 && dist(this.px, this.py, e.x, e.y) < 520) {
        e.mechPhase = 1;
        e.mechT = 0.65;
        this.mechFace(e);
        e.laneT = 0.65;
        this.text(e.x, e.y - e.r - 30, '!', '#ff4d6d', 34);
        sfx.throwSword();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.55;
        e.vx = e.aimX * 950;
        e.vy = e.aimY * 950;
        this.spark(e.x, e.y, 14, '#ffd166', 340, 2.8);
        sfx.slash();
      }
      return;
    }
    if (phase === 2) {
      e.mechT -= dt;
      this.mechMeleeHit(e, e.r + this.pr + 34);
      if (e.x < e.r + 6 || e.x > this.W - e.r - 6 || e.y < e.r + 6 || e.y > this.H - e.r - 6) {
        e.vx *= 0.2;
        e.vy *= 0.2;
        this.shake(0.4);
        this.spark(e.x, e.y, 16, '#ff8a3d', 300, 3);
        e.mechT = 0;
      }
      if (e.mechT <= 0) {
        e.vx = 0;
        e.vy = 0;
        e.mechPhase = 3;
        e.mechT = 1.2;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.4, 2.6);
    }
  }

  /* ground_slam — leaping AoE: a ring marks the impact, then it lands */
  private mechGroundSlam(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.9;
        this.shake(0.5);
        if (!music.action('boss')) sfx.hit('heavy');
      }
      return;
    }
    if (phase === 2) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        e.cd = rand(3.2, 2.4);
      }
      return;
    }
    this.mechPursue(e, dt, 2.4);
    if ((e.cd -= dt) <= 0 && dist(this.px, this.py, e.x, e.y) < 420) {
      e.mechPhase = 1;
      e.mechT = 0.7;
      this.zones.push({ x: e.x, y: e.y, r: 170, t: 0, dur: 0.7, dmg: e.dmg, owner: e.id, kind: 'slam' });
      this.ring(e.x, e.y, 170, '#ff4d6d', 0.5, 4);
      this.text(e.x, e.y - e.r - 40, '!', '#ff4d6d', 34);
      sfx.throwSword();
    }
  }

  /* quick_combo — jab, jab, sweep: short winds, tiny gaps */
  private mechQuickCombo(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 3.2);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.14;
        this.mechFace(e);
      }
      return;
    }
    if (phase === 1 || phase === 3 || phase === 5) {
      this.mechIdle(e, dt);
      if (phase >= 3) this.mechFace(e);
      if ((e.mechT -= dt) <= 0) {
        const sweep = phase === 5;
        this.mechMeleeHit(e, e.r + this.pr + (sweep ? 55 : 30), sweep ? 1.2 : 1);
        this.spark(e.x + e.aimX * e.r, e.y + e.aimY * e.r, 8, '#ffffff', 300, 2.4, 1.2, Math.atan2(e.aimY, e.aimX));
        sfx.slash();
        e.mechPhase = phase + 1;
        e.mechT = sweep ? 0.9 : 0.12;
      }
      return;
    }
    this.mechIdle(e, dt);
    if (phase === 4) this.mechFace(e);
    if ((e.mechT -= dt) <= 0) {
      if (phase === 6) {
        e.mechPhase = 0;
        e.cd = rand(2.6, 2);
      } else {
        e.mechPhase = phase + 1;
        e.mechT = phase === 2 ? 0.14 : 0.2;
        this.mechFace(e);
      }
    }
  }

  /* healing_phase — one channel at half health; burst it to cancel */
  private mechHealingPhase(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) e.cd = rand(3, 2.2);
      if (e.hp < e.maxHp * 0.5 && (e.mechA ?? 0) === 0) {
        e.mechA = 1; // only ever once per fight
        e.mechPhase = 2;
        e.mechT = 3;
        e.mechB = 0; // accumulated burst damage
        this.text(e.x, e.y - e.r - 34, this.t().mechHeal, '#7dffb2', 26);
        this.ring(e.x, e.y, e.r * 1.8, '#7dffb2', 0.6, 5);
        sfx.catchSword();
      }
      return;
    }
    if (phase === 2) {
      // channel: stationary heal-over-time; damage race, interruptible
      this.mechIdle(e, dt);
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.1 * dt);
      if (Math.random() < dt * 14) this.motes(e.x + rand(30, -30), e.y + rand(20, -40), 1, '#7dffb2', 60, 6);
      e.mechT -= dt;
      if ((e.mechB ?? 0) > e.maxHp * 0.2 || e.mechT <= 0) {
        const cancelled = (e.mechB ?? 0) > e.maxHp * 0.2;
        e.mechPhase = cancelled ? 3 : 0;
        e.mechT = cancelled ? 1.4 : 0;
        e.cd = rand(3, 2.2);
        if (cancelled) {
          this.text(e.x, e.y - e.r - 30, this.t().mechOpening, '#7dffb2', 24);
          this.ring(e.x, e.y, e.r * 1.5, '#ffffff', 0.4, 4);
        }
        sfx.ui();
      }
      return;
    }
    if (phase === 3) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
      return;
    }
    this.mechPursue(e, dt, 2.4);
  }

  /* rotating_attack — spinning blade storm with rotating shots */
  private mechRotatingAttack(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 3;
        e.mechB = 0;
        this.ring(e.x, e.y, e.r * 2, '#ffd166', 0.5, 5);
        sfx.overcharge();
      }
      return;
    }
    if (phase === 1) {
      e.mechT -= dt;
      e.angle += dt * 9; // visible spin (render follows e.angle)
      this.mechPursue(e, dt, 1.2);
      if (e.contactCd <= 0 && e.state !== 'spawn' && dist(e.x, e.y, this.px, this.py) < e.r + this.pr + 40) {
        e.contactCd = 0.7;
        this.hurtPlayer(e.dmg, e.x, e.y);
      }
      e.mechB = (e.mechB ?? 0) + dt;
      if (e.mechB >= 0.45) {
        e.mechB = 0;
        this.mechRingShots(e, 6, 250, e.wob);
        e.wob += 0.5;
        sfx.throwSword();
      }
      if (e.mechT <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.1;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.4, 2.6);
    }
  }

  /* rage_transformation — a protected roar at half health, then fury */
  private mechRageTransformation(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) e.cd = rand(3, 2.2);
      if (e.hp < e.maxHp * 0.55 && (e.mechA ?? 0) === 0) {
        e.mechA = 1;
        e.mechPhase = 1;
        e.mechT = 1.4;
        e.invulnT = 1.4; // telegraphed protected channel — not bypassable
        this.text(e.x, e.y - e.r - 40, this.t().mechFury, '#ff4d6d', 30);
        this.ring(e.x, e.y, e.r * 3, '#ff4d6d', 0.8, 8);
        this.shake(0.7);
        sfx.overcharge();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.speed *= 1.2;
        e.mechPhase = 2;
        e.cd = rand(1.6, 1.2);
        this.motes(e.x, e.y, 20, '#ff4d6d', 200, 8);
      }
      return;
    }
    this.mechPursue(e, dt, 3.2);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(1.7, 1.3);
      this.mechFan(e, 5, 1.1, 320);
      sfx.throwSword();
    }
  }

  /* ───────────────────────── Tier 2 (waves 55–100) ───────────────────────── */

  /* fake_teleport — a short hop with no warning ring, then a quick strike */
  private mechFakeTeleport(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.35;
        e.hidden = true;
        this.motes(e.x, e.y, 8, '#3a2f55', 120, 7);
        sfx.recall();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        // short random hop — deliberately NOT behind the player, no ring
        const a = Math.random() * TAU;
        e.x = clamp(e.x + Math.cos(a) * rand(150, 90), e.r + 10, this.W - e.r - 10);
        e.y = clamp(e.y + Math.sin(a) * rand(150, 90), e.r + 10, this.H - e.r - 10);
        // if the hop landed outside strike range, step in so the follow-up
        // actually threatens (dodge = move out during the 0.2s windup)
        const reach = e.r + this.pr + 46;
        const d = dist(e.x, e.y, this.px, this.py);
        if (d > reach) {
          const step = Math.min(d - reach + 34, 120);
          const ux = (this.px - e.x) / (d || 1);
          const uy = (this.py - e.y) / (d || 1);
          e.x = clamp(e.x + ux * step, e.r + 10, this.W - e.r - 10);
          e.y = clamp(e.y + uy * step, e.r + 10, this.H - e.r - 10);
        }
        e.hidden = false;
        e.mechPhase = 2;
        e.mechT = 0.2;
        this.mechFace(e);
      }
      return;
    }
    if (phase === 2) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        this.mechMeleeHit(e, e.r + this.pr + 46);
        this.spark(e.x, e.y, 10, '#a97bff', 300, 2.6);
        sfx.slash();
        e.mechPhase = 3;
        e.mechT = 0.8;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(2.6, 2.0);
    }
  }

  /* sword_throw — the boss hurls its blade; it flies out, then returns */
  private mechSwordThrow(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.45;
        this.mechFace(e);
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        const ang = Math.atan2(this.py - e.y, this.px - e.x);
        if (this.projs.length < 90) {
          this.projs.push({
            x: e.x, y: e.y,
            vx: Math.cos(ang) * 360, vy: Math.sin(ang) * 360,
            r: 12, life: 3.2, t: 0,
            back: 1.05, ownerId: e.id, dmg: e.dmg,
          });
        }
        sfx.throwSword();
        e.mechPhase = 2;
        e.mechT = 2.4;
      }
      return;
    }
    if (phase === 2) {
      this.mechPursue(e, dt, 1.6);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 3;
        e.mechT = 0.7;
      }
      return;
    }
    this.mechIdle(e, dt); // catch/recover — punish window
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3, 2.2);
    }
  }

  /* shadow_clone — a decoy twin harasses while the boss keeps firing */
  private mechShadowClone(e: Enemy, dt: number) {
    if ((e.mechPhase ?? 0) === 4) {
      // staggered rest after the clone died
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
      return;
    }
    let alive = this.mechAlive(e);
    if (alive === 0) {
      e.mechC = (e.mechC ?? 0) - dt;
      if (e.mechC <= 0) {
        this.mechMinion(e, 'phantom', 0.16);
        e.mechC = 6;
        alive = this.mechAlive(e);
      }
    }
    this.mechPursue(e, dt, 2.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.2, 1.7);
      if (alive > 0) this.mechFan(e, 4, 0.7, 300);
      else this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 330);
      sfx.throwSword();
    }
  }

  /* trap_placement — seeds proximity traps where you stand, then lunges */
  private mechTrapPlacement(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.mechT -= dt) <= 0) {
        e.mechT = rand(4, 3);
        this.mechTrap(clamp(this.px, 90, this.W - 90), clamp(this.py, 90, this.H - 90), 95, 7, e.dmg, e.id);
        this.ring(this.px, this.py, 95, '#a97bff', 0.4, 3);
        sfx.ui();
      }
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.5;
        this.mechFace(e);
      }
      return;
    }
    // wind-up, then a short lunge
    this.mechIdle(e, dt);
    if (e.mechT > 0.3) {
      if ((e.mechT -= dt) <= 0) {
        e.vx = e.aimX * 700;
        e.vy = e.aimY * 700;
        e.mechT = 0.3;
        sfx.slash();
      }
      return;
    }
    e.mechT -= dt;
    this.mechMeleeHit(e, e.r + this.pr + 30);
    if (e.mechT <= 0) {
      e.vx = 0;
      e.vy = 0;
      e.mechPhase = 0;
      e.cd = rand(2.6, 1.9);
    }
  }

  /* disarming_strike — a heavy hit that seals your throw on contact */
  private mechDisarmingStrike(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.55;
        this.mechFace(e);
        e.laneT = 0.55;
        this.text(e.x, e.y - e.r - 30, this.t().mechDisarm, '#ff4d6d', 22);
        sfx.throwSword();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.9;
        if (this.mechMeleeHit(e, e.r + this.pr + 44, 1.2)) {
          this.throwSealT = 2.5;
          this.text(this.px, this.py - 46, this.t().mechDisarm, '#ff4d6d', 26);
          this.shake(0.4);
        }
        sfx.slash();
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.4, 2.6);
    }
  }

  /* dash_combo — three locked-direction dashes with beats between */
  private mechDashCombo(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.22;
        e.mechA = 0;
        this.mechFace(e);
        e.laneT = 0.22;
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.vx = e.aimX * 880;
        e.vy = e.aimY * 880;
        e.mechPhase = 2;
        e.mechT = 0.22;
        this.spark(e.x, e.y, 10, '#ffd166', 320, 2.6);
        sfx.slash();
      }
      return;
    }
    if (phase === 2) {
      e.mechT -= dt;
      this.mechMeleeHit(e, e.r + this.pr + 30);
      if (e.mechT <= 0) {
        e.vx = 0;
        e.vy = 0;
        e.mechA = (e.mechA ?? 0) + 1;
        if (e.mechA >= 3) {
          e.mechPhase = 3;
          e.mechT = 1.2;
          this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
        } else {
          e.mechPhase = 1;
          e.mechT = 0.26;
          this.mechFace(e);
          e.laneT = 0.26;
        }
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.4, 2.6);
    }
  }

  /* vanishing_attack — blink away, reappear at random, spit a spread */
  private mechVanishingAttack(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.25;
        e.hidden = true;
        this.motes(e.x, e.y, 12, '#a97bff', 150, 8);
        sfx.recall();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        let tx = rand(this.W - 120, 120);
        let ty = rand(this.H - 120, 120);
        for (let i = 0; i < 10 && dist(tx, ty, this.px, this.py) < 200; i++) {
          tx = rand(this.W - 120, 120);
          ty = rand(this.H - 120, 120);
        }
        e.x = clamp(tx, e.r + 10, this.W - e.r - 10);
        e.y = clamp(ty, e.r + 10, this.H - e.r - 10);
        e.hidden = false;
        this.ring(e.x, e.y, 70, '#a97bff', 0.5, 5);
        this.mechFan(e, 5, 1.3, 320);
        sfx.throwSword();
        e.mechPhase = 2;
        e.mechT = 0.6;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.4, 2.6);
    }
  }

  /* delayed_explosion — marks where you stand, twice, 0.7s apart */
  private mechDelayedExplosion(e: Enemy, dt: number) {
    this.mechPursue(e, dt, 2.4);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(3.2, 2.4);
      const x = clamp(this.px, 110, this.W - 110);
      const y = clamp(this.py, 110, this.H - 110);
      this.mechBurst(x, y, 110, 1.3, e.dmg, e.id);
      this.mechBurst(x, y, 110, 2.0, e.dmg, e.id); // echo strike 0.7s later
      this.ring(x, y, 110, '#ff8a3d', 0.5, 4);
      this.text(x, y - 120, '!', '#ff8a3d', 32);
      sfx.throwSword();
    }
  }

  /* multi_stage_rage — two one-shot escalations at 50% and 22% */
  private mechMultiStageRage(e: Enemy, dt: number) {
    const stage = e.mechA ?? 0;
    if (stage === 0 && e.hp < e.maxHp * 0.5) {
      e.mechA = 1;
      e.speed *= 1.12;
      this.text(e.x, e.y - e.r - 34, this.t().mechFury, '#ff4d6d', 28);
      this.ring(e.x, e.y, e.r * 2.4, '#ff4d6d', 0.7, 6);
      this.shake(0.5);
      sfx.overcharge();
      e.cd = rand(1.6, 1.2);
    } else if (stage === 1 && e.hp < e.maxHp * 0.22) {
      e.mechA = 2;
      e.speed *= 1.12;
      this.text(e.x, e.y - e.r - 34, this.t().mechPhase2, '#ff4d6d', 28);
      this.ring(e.x, e.y, e.r * 2.8, '#ffd166', 0.8, 7);
      this.shake(0.6);
      sfx.overcharge();
      e.cd = rand(1.4, 1);
    }
    // pressure pattern — volleys get denser per stage
    this.mechPursue(e, dt, 2.6 + stage * 0.4);
    if ((e.cd -= dt) <= 0) {
      e.cd = Math.max(1.1, rand(2.8, 2.1) - stage * 0.5);
      if (stage >= 1) this.mechFan(e, 3 + stage, 0.9, 310);
      else this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 330);
      sfx.throwSword();
    }
  }

  /* ───────────────────────── Tier 3 (waves 105–150) ───────────────────────── */

  /* parry_duel — short parry windows punish careless swings; open after */
  private mechParryDuel(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 1.8);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.55;
        e.invulnT = 0.55;
        this.text(e.x, e.y - e.r - 26, this.t().mechGuard, '#9be9ff', 22);
        this.ring(e.x, e.y, e.r * 1.5, '#9be9ff', 0.4, 4);
        sfx.ui();
      }
      return;
    }
    if (phase === 1) {
      // parry ready — attacks are rejected + answered (hurtEnemy gate)
      this.mechIdle(e, dt);
      e.invulnT = Math.max(e.invulnT ?? 0, 0.1);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.4;
        e.mechFlag = false;
        e.invulnT = 0;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
        sfx.catchSword();
      }
      return;
    }
    if (phase === 2) {
      e.mechT -= dt;
      this.mechPursue(e, dt, 3.4);
      if (!e.mechFlag && e.mechT <= 0.9) {
        e.mechFlag = true;
        this.mechMeleeHit(e, e.r + this.pr + 44);
        sfx.slash();
      }
      if (e.mechT <= 0) {
        e.mechFlag = false;
        e.mechPhase = 3;
        e.mechT = 0.8;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(2.6, 2);
    }
  }

  /* mirror_fighter — strafes exactly with you; feint to create openings */
  private mechMirrorFighter(e: Enemy, dt: number) {
    const d = dist(this.px, this.py, e.x, e.y) || 1;
    const nx = (this.px - e.x) / d;
    const ny = (this.py - e.y) / d;
    const radial = clamp(d - 230, -80, 80);
    const latX = -ny;
    const latY = nx;
    const mirror = this.pvx * latX + this.pvy * latY; // your lateral speed
    const tvx = nx * radial + latX * mirror;
    const tvy = ny * radial + latY * mirror;
    e.vx += (tvx - e.vx) * smooth(2.4, dt);
    e.vy += (tvy - e.vy) * smooth(2.4, dt);
    this.mechFace(e);
    if (e.mechPhase === 1) {
      e.vx *= 1 - 6 * dt;
      e.vy *= 1 - 6 * dt;
      e.mechT -= dt;
      if (e.mechT <= 0) {
        this.mechFan(e, 4, 0.6, 320);
        sfx.throwSword();
        e.mechPhase = 0;
      }
      return;
    }
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.3, 1.8);
      e.mechPhase = 1;
      e.mechT = 0.35;
      this.ring(e.x, e.y, e.r * 1.5, '#ffd166', 0.3, 3);
    }
  }

  /* armor_break — plated until you shred it; then it takes 150% damage */
  private mechArmorBreak(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 1.8); // armored = slow and steady
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(3.6, 2.8);
        this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 320);
        sfx.throwSword();
      }
      if ((e.mechC ?? 0) > e.maxHp * 0.45 || e.hp < e.maxHp * 0.7) {
        e.mechPhase = 1;
        e.mechT = 5;
        e.mechC = 0;
        this.text(e.x, e.y - e.r - 30, this.t().mechBroken, '#ffd166', 26);
        this.ring(e.x, e.y, e.r * 2, '#ffd166', 0.7, 6);
        this.spark(e.x, e.y, 18, '#9be9ff', 340, 3);
        sfx.hit('heavy');
      }
      return;
    }
    if (phase === 1) {
      this.mechPursue(e, dt, 3.0); // cracked = aggressive
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(1.9, 1.4);
        this.mechFan(e, 4, 0.9, 330);
        sfx.throwSword();
      }
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        e.mechC = 0;
        e.cd = rand(2.4, 1.8);
        this.text(e.x, e.y - e.r - 26, this.t().mechArmor, '#9be9ff', 22);
        this.ring(e.x, e.y, e.r * 1.6, '#9be9ff', 0.5, 4);
        sfx.ui();
      }
      return;
    }
    this.mechPursue(e, dt, 2.4);
  }

  /* weapon_disruption — aura windows shorten your throw's reach */
  private mechWeaponDisruption(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 3.5;
        this.text(e.x, e.y - e.r - 34, this.t().mechDisrupt, '#a97bff', 24);
        this.ring(e.x, e.y, e.r * 2.2, '#a97bff', 0.7, 6);
        sfx.recall();
      }
      return;
    }
    if (phase === 1) {
      this.mechPursue(e, dt, 2.6);
      this.swordDisruptT = 0.5; // refreshed each frame while the aura lives
      if (Math.random() < dt * 10) this.motes(e.x + rand(40, -40), e.y + rand(40, -40), 1, '#a97bff', 90, 6);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(2.6, 2);
        this.mechFan(e, 3, 0.8, 310);
        sfx.throwSword();
      }
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.6;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(4, 3);
    }
  }

  /* arena_hazards — burning fields carve the floor; keep moving */
  private mechArenaHazards(e: Enemy, dt: number) {
    if ((e.mechT -= dt) <= 0) {
      e.mechT = rand(7, 5.5);
      // three fields on a rotating triangle around the player
      const base = (e.mechA ?? 0) + 1.05;
      e.mechA = base;
      for (let i = 0; i < 3; i++) {
        const a = base + (i / 3) * TAU;
        this.mechField(
          clamp(this.px + Math.cos(a) * 170, 80, this.W - 80),
          clamp(this.py + Math.sin(a) * 170, 80, this.H - 80),
          78, 6.5, 1, e.id,
        );
      }
      this.shake(0.4);
      sfx.overcharge();
    }
    this.mechPursue(e, dt, 2.4);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(3, 2.2);
      this.mechFan(e, 3, 0.7, 310);
      sfx.throwSword();
    }
  }

  /* berserker_rush — five chained dashes, then a long exhaustion */
  private mechBerserkerRush(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.2);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.85;
        e.mechA = 0;
        this.text(e.x, e.y - e.r - 34, this.t().mechFury, '#ff4d6d', 26);
        this.ring(e.x, e.y, e.r * 2, '#ff4d6d', 0.6, 5);
        sfx.overcharge();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0;
      }
      return;
    }
    if (phase === 2) {
      e.mechT -= dt;
      if (e.mechT <= 0) {
        this.mechFace(e);
        e.vx = e.aimX * 1000;
        e.vy = e.aimY * 1000;
        this.mechMeleeHit(e, e.r + this.pr + 30);
        e.mechA = (e.mechA ?? 0) + 1;
        e.mechT = 0.3;
        if (e.mechA >= 5) {
          e.mechPhase = 3;
          e.mechT = 1.6;
          e.vx = 0;
          e.vy = 0;
          this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
        }
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.2, 2.4);
    }
  }

  /* counter_counter — waits for YOUR swing to answer; slow poke if you stall */
  private mechCounterCounter(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      // hold at mid range with a light orbit
      const d = dist(this.px, this.py, e.x, e.y) || 1;
      const nx = (this.px - e.x) / d;
      const ny = (this.py - e.y) / d;
      const tx = (260 - d) * nx - ny * 40;
      const ty = (260 - d) * ny + nx * 40;
      e.vx += (tx - e.vx) * smooth(2.2, dt);
      e.vy += (ty - e.vy) * smooth(2.2, dt);
      this.mechFace(e);
      if (e.cd > 0) e.cd -= dt;
      e.mechT -= dt;
      if (this.slashT > 0 && e.cd <= 0) {
        // you swung — answer immediately
        e.cd = 1.1;
        e.mechPhase = 1;
        e.mechT = 0.18;
        this.text(e.x, e.y - e.r - 26, this.t().mechCounter, '#ff4d6d', 24);
      } else if (e.mechT <= 0) {
        // you stalled — force the engagement with a slow poke
        e.mechPhase = 1;
        e.mechT = 0.6;
        this.mechFace(e);
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        this.mechMeleeHit(e, e.r + this.pr + 44);
        this.spark(e.x + e.aimX * e.r, e.y + e.aimY * e.r, 8, '#ffffff', 300, 2.4);
        sfx.slash();
        e.mechPhase = 2;
        e.mechT = 0.8;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.mechT = 3.5;
    }
  }

  /* attack_directions — radial volleys with a rotating safe gap */
  private mechAttackDirections(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechIdle(e, dt);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.6;
        e.mechA = Math.random() * TAU;
        this.text(e.x, e.y - e.r - 30, '!', '#ffd166', 32);
        this.ring(e.x, e.y, e.r * 2, '#ffd166', 0.5, 4);
        sfx.throwSword();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        const n = 8;
        const gap = Math.floor(Math.random() * n);
        for (let i = 0; i < n; i++) {
          if (i === gap) continue; // the safe lane
          this.mechShoot(e, e.mechA + (i / n) * TAU, 280);
        }
        // aimed snipe punishes running the gap instead of standing in it
        this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 360);
        sfx.throwSword();
        e.mechPhase = 2;
        e.mechT = 0.5;
      }
      return;
    }
    this.mechIdle(e, dt); // reload — free window
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(1.6, 1.2);
    }
  }

  /* weak_point_rotation — an orbiting glow: hit through it, else armored */
  private mechWeakPointRotation(e: Enemy, dt: number) {
    e.mechA = (e.mechA ?? 0) + dt * 1.6; // orb orbit (render reads this)
    this.mechPursue(e, dt, 2.4);
    if (e.mechPhase === 1) {
      e.mechT -= dt;
      if (e.mechT > 0.2) {
        this.mechIdle(e, dt);
      } else if (!e.mechFlag) {
        e.mechFlag = true;
        e.vx = e.aimX * 620;
        e.vy = e.aimY * 620;
        this.mechMeleeHit(e, e.r + this.pr + 34);
        sfx.slash();
      }
      if (e.mechT <= 0) {
        e.mechFlag = false;
        e.mechPhase = 0;
        e.vx *= 0.4;
        e.vy *= 0.4;
      }
      return;
    }
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(3, 2.2);
      e.mechPhase = 1;
      e.mechT = 0.4;
      this.mechFace(e);
    }
  }

  /* adaptive_rage — leads its shots at where you're going, not where you are */
  private mechAdaptiveRage(e: Enemy, dt: number) {
    this.mechPursue(e, dt, 2.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.8, 2.2);
      const tx = clamp(this.px + this.pvx * 0.45, 60, this.W - 60);
      const ty = clamp(this.py + this.pvy * 0.45, 60, this.H - 60);
      const d = dist(e.x, e.y, tx, ty);
      const a = Math.atan2(ty - e.y, tx - e.x);
      this.mechShoot(e, a, Math.max(220, d / 0.5), 11, 3);
      this.ring(tx, ty, 90, '#ffd166', 0.5, 4); // impact timer
      sfx.throwSword();
    }
  }

  /* ───────────────────────── Tier 4 (waves 155–200) ───────────────────────── */

  /* delayed_attacks — a fast strike, then its shadow hits the same spot */
  private mechDelayedAttacks(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.35;
        this.mechFace(e);
        this.ring(this.px, this.py, 100, '#ff4d6d', 0.4, 4);
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        const x = clamp(this.px, 100, this.W - 100);
        const y = clamp(this.py, 100, this.H - 100);
        this.mechMeleeHit(e, e.r + this.pr + 50);
        this.mechBurst(x, y, 95, 0.8, e.dmg, e.id); // the echo
        this.spark(e.x + e.aimX * e.r, e.y + e.aimY * e.r, 12, '#ffffff', 320, 2.8);
        sfx.slash();
        e.mechPhase = 2;
        e.mechT = 1.4;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3, 2.2);
    }
  }

  /* teleport_chain — three quick hops, then a warned lunge */
  private mechTeleportChain(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.4;
        e.mechA = 0;
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      e.mechT -= dt;
      if (e.mechT <= 0) {
        if ((e.mechA ?? 0) < 3) {
          const a = Math.random() * TAU;
          e.x = clamp(e.x + Math.cos(a) * rand(190, 130), e.r + 10, this.W - e.r - 10);
          e.y = clamp(e.y + Math.sin(a) * rand(190, 130), e.r + 10, this.H - e.r - 10);
          this.ring(e.x, e.y, 56, '#a97bff', 0.4, 4);
          // snipe on every hop — the chain hurts even before the final lunge
          this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 330);
          e.mechA = (e.mechA ?? 0) + 1;
          e.mechT = 0.22;
          sfx.recall();
        } else {
          // final: warn + lock the lane toward the player
          e.mechPhase = 2;
          e.mechT = 0.55;
          this.mechFace(e);
          e.laneT = 0.55;
          this.text(e.x, e.y - e.r - 30, '!', '#ff4d6d', 34);
          sfx.throwSword();
        }
      }
      return;
    }
    if (phase === 2) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 3;
        e.mechT = 0.35;
        e.vx = e.aimX * 820;
        e.vy = e.aimY * 820;
        sfx.slash();
      }
      return;
    }
    if (phase === 3) {
      e.mechT -= dt;
      this.mechMeleeHit(e, e.r + this.pr + 36);
      if (e.mechT <= 0) {
        e.vx = 0;
        e.vy = 0;
        e.mechPhase = 4;
        e.mechT = 1.0;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(4, 3);
    }
  }

  /* sword_magnetism — vortex pulses pull you (and your blade) in */
  private mechSwordMagnetism(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.9;
        this.text(e.x, e.y - e.r - 34, this.t().mechPull, '#a97bff', 26);
        this.ring(e.x, e.y, e.r * 3, '#a97bff', 0.8, 6);
        sfx.recall();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      // gentle pull toward the boss — escape by moving or blinking
      const d = dist(this.px, this.py, e.x, e.y) || 1;
      this.px += ((e.x - this.px) / d) * 85 * dt;
      this.py += ((e.y - this.py) / d) * 85 * dt;
      if (Math.random() < dt * 12) this.motes(this.px + rand(30, -30), this.py + rand(30, -30), 1, '#a97bff', 60, 6);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.4;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(4.4, 3.4);
    }
  }

  /* false_vulnerability — the flashy opening is bait; the plain one is real */
  private mechFalseVulnerability(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(4.2, 3.4);
        e.mechPhase = 1;
        e.mechT = 1.2;
        e.invulnT = 1.2; // fake: protected + flashy + answers attacks
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#ffd166', 26);
        this.ring(e.x, e.y, e.r * 1.7, '#ffd166', 0.6, 5);
        sfx.catchSword();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      e.invulnT = Math.max(e.invulnT ?? 0, 0.1); // hold the fake window
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 2.0;
        e.invulnT = 0;
        // real opening — no text, no ring; the boss visibly sags (render)
      }
      return;
    }
    this.mechPursue(e, dt, 3.0);
    if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
  }

  /* arena_confinement — the walls breathe in; the reset gives you air */
  private mechArenaConfinement(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      e.mechB = (e.mechB ?? 0) + dt;
      const r = Math.max(190, 540 - e.mechB * 35);
      e.mechA = r;
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(2.1, 1.6);
        this.mechFan(e, 3, 0.7, 310);
        sfx.throwSword();
      }
      // clamp both fighters inside the closing circle
      const cx = this.W / 2;
      const cy = this.H / 2;
      const pd = dist(this.px, this.py, cx, cy);
      if (pd > r) {
        this.px = cx + ((this.px - cx) / pd) * r;
        this.py = cy + ((this.py - cy) / pd) * r;
      }
      const ed = dist(e.x, e.y, cx, cy);
      if (ed > r) {
        e.x = cx + ((e.x - cx) / ed) * r;
        e.y = cy + ((e.y - cy) / ed) * r;
      }
      if (e.mechB >= 10) {
        e.mechPhase = 1;
        e.mechT = 4;
        e.mechB = 0;
        this.text(e.x, e.y - e.r - 30, this.t().mechConstrict, '#ffd166', 24);
      }
      return;
    }
    e.mechA = 0; // circle off during the open phase
    this.mechPursue(e, dt, 2.4);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.mechB = 0;
      this.text(e.x, e.y - e.r - 30, this.t().mechConstrict, '#ff4d6d', 24);
    }
  }

  /* projectile_deflection — swats your blade off course; strike after */
  private mechProjectileDeflection(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.7;
        this.text(e.x, e.y - e.r - 26, this.t().mechGuard, '#9be9ff', 22);
        this.ring(e.x, e.y, e.r * 1.5, '#9be9ff', 0.5, 4);
        sfx.ui();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.5;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
        sfx.catchSword();
      }
      return;
    }
    this.mechPursue(e, dt, 3.0);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3.4, 2.6);
    }
  }

  /* summoned_guards — calls up to two hounds, keeps applying pressure */
  private mechSummonedGuards(e: Enemy, dt: number) {
    if ((e.mechPhase ?? 0) === 4) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
      return;
    }
    if ((e.mechT -= dt) <= 0) {
      e.mechT = rand(9, 7);
      if (this.mechAlive(e) < 2) {
        this.mechMinion(e, 'hound', 0.14);
        if (this.mechAlive(e) < 2) this.mechMinion(e, 'hound', 0.14);
        this.text(e.x, e.y - e.r - 34, this.t().mechFury, '#a97bff', 22);
        this.ring(e.x, e.y, e.r * 2, '#a97bff', 0.6, 5);
        sfx.overcharge();
      }
    }
    this.mechPursue(e, dt, 2.4);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(3, 2.2);
      this.mechFan(e, 3, 0.7, 300);
      sfx.throwSword();
    }
  }

  /* stance_switching — turtle (½ dmg taken) then snap (130% dmg taken) */
  private mechStanceSwitching(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.4);
      if ((e.cd -= dt) <= 0) {
        const next = (e.mechA ?? 0) === 0 ? 1 : 2;
        e.mechA = next;
        e.mechPhase = next;
        e.mechT = next === 1 ? 6 : 5;
        this.text(e.x, e.y - e.r - 30, next === 1 ? this.t().mechGuard : this.t().mechFury, next === 1 ? '#9be9ff' : '#ff4d6d', 24);
        this.ring(e.x, e.y, e.r * 1.8, next === 1 ? '#9be9ff' : '#ff4d6d', 0.6, 5);
        sfx.ui();
      }
      return;
    }
    if (phase === 1) {
      // defensive: slow, tanky, occasional poke
      this.mechPursue(e, dt, 1.4);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(3.4, 2.6);
        this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 300);
      }
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        e.cd = 0.6;
      }
      return;
    }
    if (phase === 2) {
      // aggressive: fast, fragile, fans
      this.mechPursue(e, dt, 3.4);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(1.7, 1.3);
        this.mechFan(e, 4, 0.9, 330);
        sfx.throwSword();
      }
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        e.cd = 0.6;
      }
      return;
    }
    this.mechPursue(e, dt, 2.4);
  }

  /* precision_counter — a ready pose punishes throws; slash instead */
  private mechPrecisionCounter(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.9;
        this.text(e.x, e.y - e.r - 26, this.t().mechCounter, '#ffd166', 24);
        this.ring(e.x, e.y, e.r * 1.6, '#ffd166', 0.5, 4);
        sfx.catchSword();
      }
      return;
    }
    if (phase === 1) {
      // ready — throwSword() snatches; slashing is free
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.25;
        this.mechFace(e);
      }
      return;
    }
    if (phase === 2) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        this.mechMeleeHit(e, e.r + this.pr + 44);
        this.spark(e.x + e.aimX * e.r, e.y + e.aimY * e.r, 10, '#ffffff', 320, 2.6);
        sfx.slash();
        e.mechPhase = 3;
        e.mechT = 0.9;
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3, 2.2);
    }
  }

  /* overdrive — a protected roar at 45%, then glass-cannon fury */
  private mechOverdrive(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) e.cd = rand(2.8, 2.1);
      if (e.hp < e.maxHp * 0.45 && (e.mechA ?? 0) === 0) {
        e.mechA = 1;
        e.mechPhase = 1;
        e.mechT = 1.0;
        e.invulnT = 1.0; // telegraphed protected channel
        this.text(e.x, e.y - e.r - 34, this.t().mechFury, '#ffd166', 30);
        this.ring(e.x, e.y, e.r * 2.6, '#ffd166', 0.8, 7);
        this.shake(0.6);
        sfx.overcharge();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.speed *= 1.3;
        e.mechPhase = 2;
        e.cd = rand(1.5, 1.1);
        this.motes(e.x, e.y, 18, '#ffd166', 220, 8);
      }
      return;
    }
    // phase 2: overdrive — fast fans, takes 125% damage (bossReceiveMult)
    this.mechPursue(e, dt, 3.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(1.7, 1.3);
      this.mechFan(e, 4, 1.0, 340);
      sfx.throwSword();
    }
  }

  /* ───────────────────────── Tier 5 (waves 205–250) ───────────────────────── */

  /* attack_prediction — marks where you'll be, then lands there */
  private mechAttackPrediction(e: Enemy, dt: number) {
    this.mechPursue(e, dt, 2.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(3, 2.2);
      const tx = clamp(this.px + this.pvx * 0.5, 110, this.W - 110);
      const ty = clamp(this.py + this.pvy * 0.5, 110, this.H - 110);
      this.mechBurst(tx, ty, 105, 1.1, e.dmg, e.id);
      this.ring(tx, ty, 105, '#ffd166', 0.5, 4);
      this.text(tx, ty - 118, '!', '#ffd166', 30);
      sfx.throwSword();
    }
  }

  /* reversal — spiky windows reflect your damage; wait them out */
  private mechReversal(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(4.4, 3.6);
        e.mechPhase = 1;
        e.mechT = 1.6;
        this.text(e.x, e.y - e.r - 30, this.t().mechThorns, '#ff4d6d', 26);
        this.ring(e.x, e.y, e.r * 1.9, '#ff4d6d', 0.7, 6);
        sfx.ui();
      }
      return;
    }
    if (phase === 1) {
      // spikes up — reflect handled in hurtEnemy
      this.mechPursue(e, dt, 1.2);
      if (Math.random() < dt * 8) this.spark(e.x + rand(e.r, -e.r), e.y + rand(e.r, -e.r), 1, '#ff4d6d', 120, 2.4);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.6;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 24);
        this.ring(e.x, e.y, e.r * 1.5, '#7dffb2', 0.5, 4);
      }
      return;
    }
    this.mechPursue(e, dt, 3.0);
    if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
  }

  /* dual_phase — ranged volleys vs melee pressure; shifts every ~6.5s */
  private mechDualPhase(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0; // 0 = ranged, 1 = melee, 2 = shifting
    if (phase === 2) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = e.mechA === 0 ? 1 : 0;
        e.mechT = 6.5;
        e.cd = rand(1.6, 1.2);
        this.text(e.x, e.y - e.r - 30, this.t().mechSwitch, '#ffd166', 24);
        this.ring(e.x, e.y, e.r * 2, '#ffd166', 0.6, 5);
        sfx.ui();
      }
      return;
    }
    e.mechT -= dt;
    if (e.mechT <= 0) {
      e.mechA = e.mechPhase ?? 0; // remember the outgoing stance
      e.mechPhase = 2;
      e.mechT = 0.7;
      e.invulnT = 0.7; // clean, telegraphed shift
      return;
    }
    if (e.mechPhase === 0) {
      // ranged: hold distance, aimed volleys
      const d = dist(this.px, this.py, e.x, e.y) || 1;
      const push = clamp(d - 300, -60, 60);
      e.vx += (((this.px - e.x) / d) * push - e.vx) * smooth(2.2, dt);
      e.vy += (((this.py - e.y) / d) * push - e.vy) * smooth(2.2, dt);
      this.mechFace(e);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(2.1, 1.6);
        this.mechFan(e, 3, 0.5, 330);
        sfx.throwSword();
      }
    } else {
      // melee: close hard, single taps
      this.mechPursue(e, dt, 3.4);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(1.9, 1.4);
        if (this.mechMeleeHit(e, e.r + this.pr + 40)) sfx.slash();
      }
    }
  }

  /* moving_weak_points — twin orbiting cores; dash between their sweeps */
  private mechMovingWeakPoints(e: Enemy, dt: number) {
    e.mechA = (e.mechA ?? 0) + dt * 2.4;
    e.mechB = (e.mechB ?? 0) + dt * 2.4 + Math.PI;
    this.mechPursue(e, dt, 2.8);
    if (e.mechPhase === 1) {
      e.mechT -= dt;
      if (e.mechT <= 0) {
        e.vx = e.aimX * 700;
        e.vy = e.aimY * 700;
        this.mechMeleeHit(e, e.r + this.pr + 34);
        e.mechPhase = 0;
        e.vx *= 0.4;
        e.vy *= 0.4;
      }
      return;
    }
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.6, 1.9);
      e.mechPhase = 1;
      e.mechT = 0.35;
      this.mechFace(e);
    }
  }

  /* clone_combination — the twin echoes your punishment; kill it to stagger */
  private mechCloneCombination(e: Enemy, dt: number) {
    if ((e.mechPhase ?? 0) === 4) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
      return;
    }
    let alive = this.mechAlive(e);
    if (alive === 0) {
      e.mechC = (e.mechC ?? 0) - dt;
      if (e.mechC <= 0) {
        this.mechMinion(e, 'phantom', 0.2);
        e.mechC = 8;
        alive = this.mechAlive(e);
      }
    }
    this.mechPursue(e, dt, 2.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.6, 2);
      this.mechFan(e, 3, 0.7, 320);
      e.mechB = 0.5; // echo timer — the clone fires the same fan shortly
      sfx.throwSword();
    }
    if (e.mechB > 0) {
      e.mechB -= dt;
      if (e.mechB <= 0 && alive > 0) {
        const c = this.enemies.find((x) => x.id === e.mechIds?.[0] && x.hp > 0);
        if (c) {
          const base = Math.atan2(this.py - c.y, this.px - c.x);
          for (let i = 0; i < 3; i++) {
            const k = (i / 2 - 0.5) * 0.7;
            this.mechShoot(c, base + k, 300);
          }
          this.spark(c.x, c.y, 8, '#a97bff', 240, 2.6);
          sfx.throwSword();
        }
      }
    }
  }

  /* perfect_dodge — blink THROUGH the lunge to stagger it for a counter */
  private mechPerfectDodge(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.8);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.6;
        this.mechFace(e);
        e.laneT = 0.6;
        this.text(e.x, e.y - e.r - 30, '!', '#ffd166', 34);
        sfx.throwSword();
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.32;
        e.vx = e.aimX * 860;
        e.vy = e.aimY * 860;
        e.mechFlag = false;
        sfx.slash();
      }
      return;
    }
    if (phase === 2) {
      e.mechT -= dt;
      if (!e.mechFlag && e.contactCd <= 0 && e.state !== 'spawn' && dist(e.x, e.y, this.px, this.py) < e.r + this.pr + 8) {
        e.contactCd = 0.6;
        if (this.iframes > 0) {
          // PERFECT — blinked through the strike
          e.mechFlag = true;
          e.mechPhase = 3;
          e.mechT = 1.6;
          e.vx = 0;
          e.vy = 0;
          e.counterT = 1.6;
          this.text(e.x, e.y - e.r - 34, this.t().mechPerfect, '#7dffb2', 30);
          this.ring(e.x, e.y, e.r * 2, '#7dffb2', 0.7, 6);
          this.shake(0.3);
          sfx.overcharge();
        } else {
          e.mechFlag = true;
          this.hurtPlayer(e.dmg, e.x, e.y);
        }
      }
      if (e.mechT <= 0 && (e.mechPhase ?? 0) === 2) {
        // whiffed — small recovery
        e.vx = 0;
        e.vy = 0;
        e.mechPhase = 4;
        e.mechT = 0.9;
      }
      return;
    }
    if (phase === 3) {
      // perfect-staggered: counter window open (throw = 2× damage)
      this.mechIdle(e, dt);
      e.counterT = Math.max(0, e.mechT);
      e.mechT -= dt;
      if (e.mechT <= 0) {
        e.counterT = 0;
        e.mechPhase = 0;
        e.cd = rand(3, 2.2);
      }
      return;
    }
    this.mechIdle(e, dt); // whiff recovery
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(3, 2.2);
    }
  }

  /* arena_transformation — ignites the floor once; learn the new lanes */
  private mechArenaTransformation(e: Enemy, dt: number) {
    if ((e.mechA ?? 0) === 0 && e.hp < e.maxHp * 0.55) {
      e.mechA = 1;
      e.invulnT = 1.2;
      this.text(e.x, e.y - e.r - 40, this.t().mechSwitch, '#ff8a3d', 28);
      this.shake(0.7);
      const cx = this.W / 2;
      const cy = this.H / 2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        this.mechField(
          clamp(cx + Math.cos(a) * 215, 90, this.W - 90),
          clamp(cy + Math.sin(a) * 215, 90, this.H - 90),
          74, 60, 1, e.id,
        );
      }
      this.ring(cx, cy, 320, '#ff8a3d', 1.0, 8);
      sfx.overcharge();
    }
    this.mechPursue(e, dt, 2.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.8, 2.1);
      this.mechFan(e, 4, 0.9, 320);
      sfx.throwSword();
    }
  }

  /* weapon_challenge — seals your throw, then opens a throw window */
  private mechWeaponChallenge(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 2.6);
      if ((e.mechC = (e.mechC ?? 0) - dt) <= 0) {
        e.mechC = rand(7.5, 6);
        e.mechPhase = 1;
        e.mechT = 3;
        e.cd = 1.8; // shot cadence during the seal
        this.text(e.x, e.y - e.r - 34, this.t().mechSeal, '#ff4d6d', 26);
        this.ring(e.x, e.y, e.r * 2.2, '#ff4d6d', 0.7, 6);
        sfx.ui();
      }
      return;
    }
    if (phase === 1) {
      this.mechPursue(e, dt, 2.6);
      this.throwSealT = 0.5; // refreshed while sealed
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(2.6, 2);
        this.mechShoot(e, Math.atan2(this.py - e.y, this.px - e.x), 320);
      }
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 1.8;
        this.text(e.x, e.y - e.r - 26, this.t().mechOpening, '#7dffb2', 26);
        this.ring(e.x, e.y, e.r * 1.7, '#7dffb2', 0.5, 4);
        sfx.catchSword();
      }
      return;
    }
    // open window — unload the throw you couldn't use
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) e.mechPhase = 0;
  }

  /* final_judgment — three scripted strikes on your position, then worn out */
  private mechFinalJudgment(e: Enemy, dt: number) {
    const phase = e.mechPhase ?? 0;
    if (phase >= 1 && phase <= 4) {
      if (phase === 1 || phase === 2 || phase === 3) {
        this.mechIdle(e, dt);
        e.mechT -= dt;
        if (e.mechT <= 0) {
          const x = clamp(this.px, 110, this.W - 110);
          const y = clamp(this.py, 110, this.H - 110);
          this.mechBurst(x, y, 115, phase === 1 ? 1.0 : 0.7, e.dmg, e.id);
          this.ring(x, y, 115, '#ffd166', 0.5, 4);
          this.text(x, y - 125, '!', '#ffd166', 32);
          sfx.throwSword();
          e.mechPhase = phase + 1;
          e.mechT = 0.6;
          if (phase === 3) {
            e.mechPhase = 4;
            this.text(e.x, e.y - e.r - 30, this.t().mechOpening, '#7dffb2', 26);
          }
        }
        return;
      }
      // phase 4 — worn out
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) e.mechPhase = 5;
      return;
    }
    if (phase === 0 && (e.mechA ?? 0) === 0) {
      // pre-judgment pressure + the trigger
      this.mechPursue(e, dt, 2.6);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(2.8, 2.1);
        this.mechFan(e, 3, 0.7, 310);
        sfx.throwSword();
      }
      if (e.hp < e.maxHp * 0.45) {
        e.mechA = 1;
        e.mechPhase = 1;
        e.mechT = 0.9;
        e.invulnT = 0.9;
        this.text(e.x, e.y - e.r - 40, this.t().mechJudgment, '#ffd166', 30);
        this.ring(e.x, e.y, e.r * 3, '#ffd166', 0.9, 8);
        this.shake(0.6);
        sfx.overcharge();
      }
      return;
    }
    // phase 5 — normal pressure forever after
    this.mechPursue(e, dt, 2.6);
    if ((e.cd -= dt) <= 0) {
      e.cd = rand(2.6, 2);
      this.mechFan(e, 4, 0.9, 320);
      sfx.throwSword();
    }
  }

  /* final_boss — three phases: melee, volleys, dash storms */
  private mechFinalBoss(e: Enemy, dt: number) {
    const stage = e.mechA ?? 1; // 1..3
    if (stage === 1 && e.hp <= e.maxHp * 0.66) {
      e.mechA = 2;
      e.invulnT = 1.5;
      e.mechPhase = 6;
      e.mechT = 1.5;
      this.text(e.x, e.y - e.r - 44, this.t().mechPhase2, '#ffd166', 32);
      this.ring(e.x, e.y, e.r * 3, '#ffd166', 1.0, 8);
      this.shake(0.7);
      sfx.overcharge();
      return;
    }
    if (stage === 2 && e.hp <= e.maxHp * 0.33) {
      e.mechA = 3;
      e.invulnT = 1.5;
      e.mechPhase = 6;
      e.mechT = 1.5;
      e.speed *= 1.15;
      this.text(e.x, e.y - e.r - 44, this.t().mechPhase3, '#ff4d6d', 32);
      this.ring(e.x, e.y, e.r * 3.4, '#ff4d6d', 1.0, 8);
      this.shake(0.8);
      sfx.overcharge();
      return;
    }
    if (e.mechPhase === 6) {
      // protected channel between stages
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        e.cd = rand(1.6, 1.2);
        this.motes(e.x, e.y, 22, '#ffd166', 240, 8);
      }
      return;
    }
    if (stage === 1) {
      // melee double-tap
      const phase = e.mechPhase ?? 0;
      if (phase === 0) {
        this.mechPursue(e, dt, 2.8);
        if ((e.cd -= dt) <= 0) {
          e.mechPhase = 1;
          e.mechT = 0.26;
          this.mechFace(e);
        }
        return;
      }
      if (phase === 1) {
        this.mechIdle(e, dt);
        if ((e.mechT -= dt) <= 0) {
          this.mechMeleeHit(e, e.r + this.pr + 44);
          sfx.slash();
          e.mechPhase = 2;
          e.mechT = 0.6;
        }
        return;
      }
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 0;
        e.cd = rand(2.4, 1.8);
      }
      return;
    }
    if (stage === 2) {
      // melee pressure + aimed volleys
      this.mechPursue(e, dt, 3.0);
      if ((e.cd -= dt) <= 0) {
        e.cd = rand(2.2, 1.7);
        this.mechFan(e, 4, 0.8, 330);
        sfx.throwSword();
      }
      return;
    }
    // stage 3: dash storms + rings
    const phase = e.mechPhase ?? 0;
    if (phase === 0) {
      this.mechPursue(e, dt, 3.4);
      if ((e.cd -= dt) <= 0) {
        e.mechPhase = 1;
        e.mechT = 0.3;
        e.mechB = 0;
        this.mechFace(e);
        e.laneT = 0.3;
      }
      return;
    }
    if (phase === 1) {
      this.mechIdle(e, dt);
      if ((e.mechT -= dt) <= 0) {
        e.mechPhase = 2;
        e.mechT = 0.34;
        e.vx = e.aimX * 900;
        e.vy = e.aimY * 900;
        sfx.slash();
      }
      return;
    }
    if (phase === 2) {
      e.mechT -= dt;
      this.mechMeleeHit(e, e.r + this.pr + 34);
      if (e.mechT <= 0) {
        e.vx = 0;
        e.vy = 0;
        e.mechB = (e.mechB ?? 0) + 1;
        if (e.mechB >= 3) {
          e.mechPhase = 3;
          e.mechT = 1.4;
          this.mechRingShots(e, 8, 260, Math.random() * TAU);
          this.text(e.x, e.y - e.r - 30, this.t().mechOpening, '#7dffb2', 24);
        } else {
          e.mechPhase = 1;
          e.mechT = 0.24;
          this.mechFace(e);
          e.laneT = 0.24;
        }
      }
      return;
    }
    this.mechIdle(e, dt);
    if ((e.mechT -= dt) <= 0) {
      e.mechPhase = 0;
      e.cd = rand(2.6, 2);
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.t += dt;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (Math.random() < dt * 24) this.motes(p.x, p.y, 1, '#a97bff', 20, 5);
      // returning boss blade (sword_throw): reverse, then home back
      if (p.ownerId !== undefined) {
        if (p.back !== undefined && p.t >= p.back) p.back = undefined;
        if (p.back === undefined) {
          const owner = this.enemies.find((x) => x.id === p.ownerId && x.hp > 0);
          if (!owner) {
            p.life = 0;
          } else if (dist(owner.x, owner.y, p.x, p.y) < owner.r) {
            this.spark(p.x, p.y, 8, '#a97bff', 240, 2.4); // caught
            p.life = 0;
          } else {
            const a = Math.atan2(owner.y - p.y, owner.x - p.x);
            const RET = 330; // fixed return speed — must fully reverse, not stall
            p.vx += (Math.cos(a) * RET - p.vx) * Math.min(1, dt * 6);
            p.vy += (Math.sin(a) * RET - p.vy) * Math.min(1, dt * 6);
          }
        }
      }
      let dead = p.life <= 0 || p.x < -30 || p.y < -30 || p.x > this.W + 30 || p.y > this.H + 30;
      if (!dead && dist(p.x, p.y, this.px, this.py) < p.r + this.pr - 2) {
        this.hurtPlayer(p.dmg ?? 1, p.x, p.y);
        dead = true;
      }
      // sword deflects projectiles
      if (!dead && this.slashT > 0 && dist(p.x, p.y, this.px, this.py) < 96) {
        dead = true;
        this.spark(p.x, p.y, 8, '#bff6ff', 260, 2.4);
        this.score += 25 * (this.score2xT > 0 ? 2 : 1);
      }
      if (dead) {
        this.spark(p.x, p.y, 5, '#a97bff', 180, 2.2);
        this.projs.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt;
      p.life -= dt;
      p.vx *= 1 - 2 * dt;
      p.vy *= 1 - 2 * dt;
      const d = dist(p.x, p.y, this.px, this.py);
      if (d < 150) {
        p.vx += ((this.px - p.x) / (d || 1)) * 420 * dt;
        p.vy += ((this.py - p.y) / (d || 1)) * 420 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (d < this.pr + 16) {
        this.pickups.splice(i, 1);
        this.hp = Math.min(this.maxHp, this.hp + 1);
        this.text(this.px, this.py - 36, this.t().plusHp, '#7dffb2', 20);
        this.ring(this.px, this.py, 90, '#7dffb2', 0.4, 3);
        sfx.heal();
        this.emitHud();
      } else if (p.life <= 0) this.pickups.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ orbs
  private updateOrbs(dt: number) {
    const race = this.mode === 'race';
    const ramp = race ? this.raceRamp() : 0;
    // late race: orbs arrive much more often (and more can be on-screen)
    const maxOrbs = race ? (this.score >= 20000 ? 4 : 2) : 2;
    this.orbCd -= dt;
    if (this.orbCd <= 0 && this.orbs.length < maxOrbs) {
      this.spawnOrb();
      this.orbCd = race ? lerp(6.5, 2.2, ramp) * rand(1.15, 0.85) : rand(8.5, 5.5);
    }
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.t += dt;
      // in race mode orbs drift down with the scrolling arena
      if (race) {
        o.y += this.raceSpeed * dt;
        if (o.y > this.H + 60) {
          this.orbs.splice(i, 1);
          continue;
        }
      } else {
        o.life -= dt;
        if (o.life <= 0) {
          this.spark(o.x, o.y, 5, '#9fb4d8', 120, 2);
          this.orbs.splice(i, 1);
          continue;
        }
      }
      // MAGNET AURA drags nearby orbs toward the swordsman
      if (this.magnetT > 0) {
        const d = dist(o.x, o.y, this.px, this.py);
        if (d < 340 && d > 1) {
          const pull = 420 * dt;
          o.x += ((this.px - o.x) / d) * pull;
          o.y += ((this.py - o.y) / d) * pull;
        }
      }
      // walking over an orb consumes it too
      if (dist(o.x, o.y, this.px, this.py) < this.pr + 18) {
        this.consumeOrb(o);
        this.orbs.splice(i, 1);
      }
    }
  }

  private spawnOrb() {
    const race = this.mode === 'race';
    const rush = this.mode === 'rush';
    let kinds: OrbKind[];
    if (rush) {
      // Blade Rush: combat orbs matter again because obstacles are destructible
      kinds = ['zap', 'freeze', 'tri', 'might', 'score2x', 'blink_free', 'slow_mo', 'ghost_pass', 'magnet', 'shield_orb'];
      if (this.score < 20000) kinds.push('speed_boost');
    } else if (race) {
      kinds = ['blink_free', 'slow_mo', 'hyper_speed', 'ghost_pass', 'magnet', 'shield_orb', 'freeze', 'score2x'];
      // at 20k the swordsman is already at max speed & zero cooldown — drop those orbs
      if (this.score < 20000) kinds.push('speed_boost', 'blink_free');
    } else {
      kinds = ['might', 'zap', 'surge', 'tri', 'freeze', 'score2x', 'ghost_pass', 'magnet', 'shield_orb'];
    }
    const kind = kinds[randInt(0, kinds.length - 1)];

    let x = this.W / 2;
    let y = race ? -50 : this.H / 2;
    let tries = 0;
    const free = (cx: number, cy: number) => {
      // keep clear of other orbs
      for (const o of this.orbs) if (dist(o.x, o.y, cx, cy) < 130) return false;
      if (race) {
        // and never inside an incoming obstacle / blocked lane
        for (const ob of this.obstacles) {
          if (cy + 40 > ob.y && cy - 40 < ob.y + ob.h) {
            if (ob.kind === 'wall_gap' || ob.kind === 'crusher_row') {
              if (!(cx > ob.gapX + 30 && cx < ob.gapX + ob.gapW - 30)) return false;
            } else if (ob.kind === 'laser_gate') {
              return false;
            } else if (cx + 30 > ob.x && cx - 30 < ob.x + ob.w) {
              return false;
            }
          }
        }
        return true;
      }
      return dist(cx, cy, this.px, this.py) >= 170;
    };
    do {
      x = rand(this.W - 80, 80);
      if (!race) y = rand(this.H - 70, 70);
      else y = -50 - Math.random() * 40;
      tries++;
    } while (!free(x, y) && tries < 24);

    this.orbs.push({ kind, x, y, t: 0, life: race ? 999 : 10 });
    if (!race) this.ring(x, y, 64, '#ffffff', 0.35, 2);
  }

  private consumeOrb(o: Orb) {
    if (o.kind === 'might') {
      this.mightT = 4;
      this.text(o.x, o.y - 24, this.t().mightText, '#ff8a3d', 20);
      this.ring(o.x, o.y, 110, '#ff8a3d', 0.45, 4);
      this.spark(o.x, o.y, 14, '#ffb36b', 300, 2.8);
      sfx.heal();
      this.shake(0.15);
    } else if (o.kind === 'zap') {
      this.text(o.x, o.y - 24, this.t().thunderText, '#79f2ff', 20);
      this.zapNearby(230, this.dmg(4));
    } else if (o.kind === 'surge') {
      this.ring(o.x, o.y, 120, '#ffd166', 0.4, 4);
      this.spark(o.x, o.y, 14, '#ffd166', 300, 2.8);
      this.triggerOvercharge();
    } else if (o.kind === 'tri') {
      this.triT = 5;
      this.text(o.x, o.y - 24, this.t().triText, '#79f2ff', 20);
      this.ring(o.x, o.y, 110, '#79f2ff', 0.45, 4);
      this.spark(o.x, o.y, 14, '#bfe9ff', 300, 2.8);
      sfx.heal();
      this.shake(0.15);
    } else if (o.kind === 'freeze') {
      this.freezeT = 5;
      this.text(o.x, o.y - 24, this.t().freezeText, '#a0f0ff', 20);
      this.ring(o.x, o.y, 180, '#a0f0ff', 0.5, 6);
      this.spark(o.x, o.y, 20, '#e8f8ff', 360, 3.2);
      sfx.blink();
      this.shake(0.25);
    } else if (o.kind === 'score2x') {
      this.score2xT = 5;
      this.text(o.x, o.y - 24, this.t().score2xText, '#ffd166', 20);
      this.ring(o.x, o.y, 110, '#ffd166', 0.45, 4);
      this.spark(o.x, o.y, 14, '#ffeea0', 300, 2.8);
      sfx.heal();
      this.shake(0.15);
    } else if (o.kind === 'blink_free') {
      this.blinkFreeT = 5;
      this.text(o.x, o.y - 24, this.t().orb_blink_free, '#79f2ff', 20);
      this.ring(o.x, o.y, 120, '#79f2ff', 0.45, 4);
      this.spark(o.x, o.y, 16, '#bfe9ff', 320, 3);
      sfx.heal();
      this.shake(0.15);
    } else if (o.kind === 'speed_boost') {
      this.speedBoostT = 5;
      this.text(o.x, o.y - 24, this.t().orb_speed_boost, '#6dffb0', 20);
      this.ring(o.x, o.y, 110, '#6dffb0', 0.45, 4);
      this.spark(o.x, o.y, 16, '#9cffca', 320, 3);
      sfx.heal();
      this.shake(0.15);
    } else if (o.kind === 'slow_mo') {
      this.slowMoT = 5;
      this.text(o.x, o.y - 24, this.t().orb_slow_mo, '#c9a6ff', 20);
      this.ring(o.x, o.y, 130, '#c9a6ff', 0.5, 5);
      this.spark(o.x, o.y, 18, '#ebdfff', 340, 3);
      sfx.blink();
      this.shake(0.2);
    } else if (o.kind === 'hyper_speed') {
      this.hyperSpeedT = 5;
      this.text(o.x, o.y - 24, this.t().orb_hyper_speed, '#ff4d6d', 20);
      this.ring(o.x, o.y, 140, '#ff4d6d', 0.5, 6);
      this.spark(o.x, o.y, 22, '#ff8a8a', 380, 3.5);
      sfx.overcharge();
      this.shake(0.35);
    } else if (o.kind === 'ghost_pass') {
      this.ghostPassT = 5;
      this.text(o.x, o.y - 24, this.t().orb_ghost_pass, '#f0a0ff', 20);
      this.ring(o.x, o.y, 130, '#f0a0ff', 0.5, 5);
      this.spark(o.x, o.y, 20, '#ffd6ff', 340, 3);
      sfx.blink();
      this.shake(0.2);
    } else if (o.kind === 'magnet') {
      this.magnetT = 6;
      this.text(o.x, o.y - 24, this.t().orb_magnet, '#b6ff5c', 20);
      this.ring(o.x, o.y, 150, '#b6ff5c', 0.5, 5);
      this.spark(o.x, o.y, 18, '#e0ffb0', 320, 3);
      sfx.heal();
      this.shake(0.18);
    } else if (o.kind === 'shield_orb') {
      this.shieldOrbT = 6;
      this.text(o.x, o.y - 24, this.t().orb_shield, '#7af5ff', 20);
      this.ring(o.x, o.y, 150, '#7af5ff', 0.55, 6);
      this.ring(o.x, o.y, 90, '#ffffff', 0.35, 3);
      this.spark(o.x, o.y, 22, '#d6fbff', 360, 3.2);
      sfx.overcharge();
      this.shake(0.25);
    }
    this.emitHud();
  }

  private zapNearby(radius: number, dmg: number) {
    let hit = 0;
    // Blade Rush / Race have no beasts — the bolt smashes obstacles instead
    if (this.scrolling) {
      for (const o of this.obstacles) {
        if (o.dead) continue;
        const cy = o.y + o.h / 2;
        if (Math.abs(cy - this.py) > radius + 60) continue;
        const cx = o.kind === 'spike_block' ? o.x + o.w / 2 : this.W / 2;
        this.bolt(this.px, this.py, cx, cy, '#dffaff', 3, 20, 0.22);
        hit++;
        if (this.mode === 'rush') {
          // enough to shatter almost anything in the blast
          this.hurtObstacle(o, 99, '#79f2ff');
        } else {
          // Race mode can't destroy — briefly stun the lane instead
          o.gateOpen = true;
        }
      }
      this.ring(this.px, this.py, radius * 1.15, '#79f2ff', 0.5, 5);
      this.ring(this.px, this.py, radius * 0.55, '#ffffff', 0.25, 3);
      this.flash = Math.max(this.flash, 0.35);
      this.flashColor = '#c9f6ff';
      this.shake(0.45);
      sfx.blink();
      if (hit >= 2) this.text(this.px, this.py - 46, this.t().strike.replace('{n}', `${hit}`), '#ffd166', 20);
      return;
    }
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.state === 'spawn') continue;
      if (dist(e.x, e.y, this.px, this.py) < radius + e.r) {
        this.bolt(this.px, this.py, e.x, e.y, '#dffaff', 3, 20, 0.22);
        this.hurtEnemy(e, dmg, this.px, this.py, 280, true);
        hit++;
      }
    }
    this.ring(this.px, this.py, radius * 1.15, '#79f2ff', 0.5, 5);
    this.ring(this.px, this.py, radius * 0.55, '#ffffff', 0.25, 3);
    this.flash = Math.max(this.flash, 0.35);
    this.flashColor = '#c9f6ff';
    this.shake(0.45);
    this.hitStop = Math.max(this.hitStop, 0.04);
    sfx.blink();
    if (hit >= 3) this.text(this.px, this.py - 46, this.t().strike.replace('{n}', `${hit}`), '#ffd166', 20);
  }

  // ------------------------------------------------- Outlands survival
  /** Spawn pool — small minions alone, one new type per minute, all in by minute 3. */
  private survPool(phase: number): EnemyKind[] {
    void phase;
    const mT = this.mapTier;
    const smalls: EnemyKind[] = ['snapper', 'hound', ...(mT >= 2 ? (['wisp'] as EnemyKind[]) : [])];
    const bigs: EnemyKind[] = [
      'brute', 'phantom',
      ...(mT >= 5 ? (['goliath'] as EnemyKind[]) : []),
      ...(mT >= 7 ? (['weaver'] as EnemyKind[]) : []),
      ...(mT >= 8 ? (['apex'] as EnemyKind[]) : []),
    ];
    // gods enter the pool ONLY once defeated — the rest wait their duel
    const risen: EnemyKind[] = this.defeatedGods.slice();
    // map 4+: the small miners are gone — only the big guys (and the risen gods)
    if (mT >= 4) return [...bigs, ...risen];
    return [...smalls, ...(mT >= 3 ? bigs : []), ...risen];
  }

  /** Mini boss: a heavy scaled up — spawned once per minute of the spawn phase. */
  private spawnMiniBoss(phase: number) {
    music.action('boss');
    if (phase <= 0) return;
    const kind: EnemyKind = phase === 1 ? 'brute' : phase === 2 ? 'goliath' : 'apex';
    const ang = rand(0, TAU);
    const d0 = Math.min(this.viewW, this.viewH) * 0.5;
    const x = clamp(this.px + Math.cos(ang) * d0, 60, this.W - 60);
    const y = clamp(this.py + Math.sin(ang) * d0, 60, this.H - 60);
    this.spawnEnemy(kind, x, y);
    const e = this.enemies[this.enemies.length - 1];
    const stacks = Object.values(this.buffs).reduce((a, b) => a + b, 0);
    const hp = Math.round(e.maxHp * (3 + phase * 0.5) * (1 + 0.05 * stacks));
    e.maxHp = hp;
    e.hp = hp;
    e.score *= 3;
    e.dmg *= 1.3;
    e.dmg = clamp(e.dmg, this.maxHp * 0.3, this.maxHp * 0.55);
    e.r *= 1.15;
    e.mini = true;
    this.waveBanner = 2.2;
    this.waveBannerText = this.t().miniBoss;
    this.ring(x, y, 70, '#ff4d6d', 0.6, 4);
    sfx.wave();
  }

  /** Drop a chest at a scattered world position with an explicit tier. */
  private dropChest(kind: 'buff' | 'sword', tier = 1) {
    // scatter across the whole world — the minimap is how you find them,
    // and chests should pull the player out to travel, not land at their feet
    const minFar = Math.min(this.viewW, this.viewH) * 0.7;
    let x = this.W / 2;
    let y = this.H / 2;
    let placed = false;
    for (let i = 0; i < 40 && !placed; i++) {
      const tx = rand(140, this.W - 140);
      const ty = rand(140, this.H - 140);
      const far = Math.hypot(tx - this.px, ty - this.py) >= minFar;
      const spaced = this.chests.every((c) => Math.hypot(c.x - tx, c.y - ty) > 240);
      if (far && spaced) {
        x = tx;
        y = ty;
        placed = true;
      }
    }
    if (!placed) {
      // guaranteed contract: ring fallback around the drop-in point — clamping
      // can pull a ring spot back at the player's feet, so sample the ring and
      // keep the furthest point that survives the world bounds
      const r = minFar * 1.15;
      x = clamp(this.px + r, 140, this.W - 140);
      y = clamp(this.py, 140, this.H - 140);
      let bd = Math.hypot(x - this.px, y - this.py);
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * TAU + rand(0.12, -0.12);
        const fx = clamp(this.px + Math.cos(ang) * r, 140, this.W - 140);
        const fy = clamp(this.py + Math.sin(ang) * r, 140, this.H - 140);
        const d = Math.hypot(fx - this.px, fy - this.py);
        if (d > bd) { bd = d; x = fx; y = fy; }
      }
    }
    const base = kind === 'buff' ? [20, 45, 75][Math.min(2, tier - 1)] : 55 + this.swordOpens * 15;
    const cost = Math.round(base * (1 + 0.5 * (this.mapTier - 1)));
    this.chests.push({ x, y, kind, cost, tier });
    this.ring(x, y, 46, kind === 'buff' ? '#ffd166' : '#79f2ff', 0.5, 3);
    this.text(x, y - 46, kind === 'buff' ? '✦' : '†', kind === 'buff' ? '#ffd166' : '#79f2ff', 22);
  }

  /** The map's whole chest budget, placed the moment the player drops in:
   *  map 1 skews tier I with a couple of tier IIIs (lucky hauls can add 2),
   *  later maps shift the mix upward. Two blade chests per map — you always
   *  start on the base sword and buy your way up. */
  private layoutChests() {
    this.chests.length = 0;
    const t1 = Math.max(2, 7 - this.mapTier);
    const t2 = 2 + this.mapTier;
    const t3 = this.mapTier + 1 + (Math.random() < 0.25 ? 2 : 0);
    for (let i = 0; i < t1; i++) this.dropChest('buff', 1);
    for (let i = 0; i < t2; i++) this.dropChest('buff', 2);
    for (let i = 0; i < t3; i++) this.dropChest('buff', 3);
    for (let i = 0; i < 2; i++) this.dropChest('sword');
  }

  /** Three options to pick from: blessings (respect caps) or random blades. */
  /** Chest grant: %-buffs pay +5% (tiers I & III) or +10% (tier II);
   *  stack blessings grant exactly one stack at every tier. */
  private buffGrant(id: string, tier: number): number {
    // One chest = one blessing: %-buffs pay +5% on tiers I & III, +10% on tier II;
    // stack blessings grant exactly one stack — never 2× or 4× jumps.
    const pv = PCT_V[id];
    if (pv !== undefined) return (tier === 2 ? 10 : 5) / pv;
    return 1;
  }

  private pickChestOptions(kind: 'buff' | 'sword', tier = 2): string[] {
    if (kind === 'sword') {
      // tier rises every 2 minutes of the run: low blades first, legends late
      const caps = [180, 320, 550, 850, Infinity];
      const tier = Math.min(caps.length - 1, Math.floor(Math.floor(this.runT / 60) / 2));
      const pool = SWORD_SKINS.filter((s) => s.id !== 'storm-blade' && s.cost <= caps[tier]).map((s) => s.id);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, 3);
    }
    const caps = BUFF_CAPS;
    // filled-to-cap blessings drop out of the pool entirely — a chest must
    // never offer "+0 ·5/5" dead choices again
    const alive = Object.keys(caps).filter((k) => (this.buffs[k] ?? 0) < caps[k]);
    const shuffled = (arr: string[]) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };
    if (kind === 'buff') {
      if (tier <= 1) {
        // slow upgrades: weak blessings only, everything at 5%
        return shuffled(alive.filter((k) => buffClassOf(k) === 'weak')).slice(0, 3);
      }
      if (tier === 2) {
        // the huge blessings live in tier 3 only
        return shuffled(alive.filter((k) => buffClassOf(k) !== 'good')).slice(0, 3);
      }
      // tier 3: two GOOD blessings + one from the two-tier (mid) bench
      const good = shuffled(alive.filter((k) => buffClassOf(k) === 'good'));
      const mid = shuffled(alive.filter((k) => buffClassOf(k) === 'mid'));
      const opts = [...good.slice(0, 2), ...mid.slice(0, 1)];
      if (opts.length >= 3) return opts;
      const rest = shuffled(alive.filter((k) => !opts.includes(k)));
      return [...opts, ...rest].slice(0, 3); // emergency fill on a thin book
    }
    return shuffled(alive).slice(0, 3);
  }

  /** Outlands director: ring spawns, per-minute ramp + mini boss, chests, portal. */
  private updateOutlands(dt: number) {
    if (this.outlandsWon) return; // frozen behind the victory screen
    this.runT += dt;
    this.mapT += dt;
    // Storm Aura blessing: periodic electric pulse around the player
    const aura = this.buffs.aura ?? 0;
    if (aura > 0) {
      this.auraT -= dt;
      if (this.auraT <= 0) {
        this.auraT = 0.7;
        this.ring(this.px, this.py, 110, '#9be9ff', 0.45, 3);
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.hidden) continue;
          if (Math.hypot(e.x - this.px, e.y - this.py) < 110 + e.r) this.rawDamage(e, 2.2 * aura, true);
        }
      }
    }
    // Flame Ground blessing: scorch pools where you stand and fight
    const flame = this.buffs.flameGround ?? 0;
    if (flame > 0) {
      this.scorchT -= dt;
      if (this.scorchT <= 0) {
        this.scorchT = 0.55;
        this.scorches.push({ x: this.px, y: this.py, t: 0, life: 2.6 });
        if (this.scorches.length > 8) this.scorches.shift();
      }
    }
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const sc = this.scorches[i];
      sc.t += dt;
      if (sc.t >= sc.life) { this.scorches.splice(i, 1); continue; }
      if (flame > 0) {
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.hidden) continue;
          if (Math.hypot(e.x - sc.x, e.y - sc.y) < 64 + e.r) this.rawDamage(e, 5.5 * flame * dt, true);
        }
      }
    }
    const totalMinute = Math.floor(this.runT / 60);
    // each map reaches its mini bosses faster — map 1 every 3:00, map 2 every
    // 1:30, halving down to a 30s floor (phases also drive the danger ramp)
    const phaseLen = Math.max(30, 180 / Math.pow(2, this.mapTier - 1));
    const spawnPhase = Math.floor(this.mapT / phaseLen);
    const banners: string[] = [];
    const nextWave = totalMinute + 1;
    if (nextWave !== this.wave) {
      this.wave = nextWave;
      banners.push(this.t().outlandsHour.replace('{m}', String(totalMinute)));
      music.action('chest');
    }
    //10 minutes in — total madness: maximum storm pressure from here on
    if (this.runT >= 600 && !this.stormGodShown) {
      this.stormGodShown = true;
      banners.push(this.t().stormGodMax);
      music.action('boss');
    }
    // spawn phase resets per map — and every phase minute spawns a mini boss
    if (spawnPhase !== this.spawnPhase) {
      this.spawnPhase = spawnPhase;
      if (spawnPhase > 0 && !this.arena) {
        this.spawnMiniBoss(spawnPhase);
        banners.push(this.t().miniBoss);
      }
    }
    if (banners.length) {
      this.waveBanner = 2.2;
      this.waveBannerText = banners.join(' — ');
      sfx.wave();
      this.emitHud();
    }

    // STORM DIRECTOR — difficulty climbs with run time: storm1 spawns a
    // trickle (cap5), storm god after10 minutes floods the field (cap25,
    // interval collapses, burst spawns). Survival = chests + blessings.
    let mobs = 0;
    for (const e of this.enemies) if (!isBoss(e.kind)) mobs++;
    const stormProg = Math.min(1, this.runT / 600);
    const cap = Math.round(5 + 20 * stormProg); //5 →25 concurrent mobs
    if (!this.arena) {
      this.survSpawnT -= dt;
      if (this.survSpawnT <= 0 && mobs < cap) {
        this.survSpawnT = (2.0 - 1.55 * stormProg) * rand(1.15, 0.85); //2.0s →0.45s
        const burst = stormProg >= 0.85 ? 3 : stormProg >= 0.5 ? 2 : 1;
        const pool = this.survPool(spawnPhase);
        for (let bi = 0; bi < burst && mobs + bi < cap; bi++) {
          const kind = pool[Math.floor(Math.random() * pool.length)];
          const ang = rand(0, TAU);
          const d0 = Math.min(this.viewW, this.viewH) * rand(0.42, 0.55);
          const x = clamp(this.px + Math.cos(ang) * d0, 40, this.W - 40);
          const y = clamp(this.py + Math.sin(ang) * d0, 40, this.H - 40);
          this.spawnEnemy(kind, x, y);
        }
      }
    }

    // proximity open — freezes the sim until a choice is made
    if (this.chestNagT > 0) this.chestNagT -= dt;
    for (const c of this.chests) {
      if (dist(c.x, c.y, this.px, this.py) >= 52) continue;
      if (this.credits >= c.cost) {
        this.credits -= c.cost;
        const opts = this.pickChestOptions(c.kind, c.kind === 'buff' ? c.tier ?? 1 : 2);
        if (c.kind === 'buff' && opts.length === 0) {
          // every blessing is maxed — the chest becomes a supply cache
          this.credits += c.cost; // nothing to buy: refund the entry
          this.chests.splice(this.chests.indexOf(c), 1);
          const heal = Math.round(this.maxHp * 0.3);
          this.hp = Math.min(this.maxHp, this.hp + heal);
          this.score += 300 * this.mapTier;
          this.text(c.x, c.y - 44, this.t().supplyFull, '#7dffb2', 18);
          this.ring(c.x, c.y, 96, '#7dffb2', 0.6, 4);
          this.motes(c.x, c.y, 10, '#7dffb2', 90, 6);
          sfx.heal();
          this.emitHud();
          break;
        }
        this.chestPick = {
          kind: c.kind,
          options: opts,
          tier: c.kind === 'buff' ? c.tier : 0,
          now: c.kind === 'buff' ? Object.fromEntries(opts.map((o) => [o, this.buffs[o] ?? 0])) : undefined,
          caps: c.kind === 'buff' ? { ...BUFF_CAPS } : undefined,
          // projected totals: what the blessing becomes once taken
          next:
            c.kind === 'buff'
              ? Object.fromEntries(opts.map((o) => [o, (this.buffs[o] ?? 0) + this.buffGrant(o, c.tier)]))
              : undefined,
        };
        this.chests.splice(this.chests.indexOf(c), 1);
        this.timeScale = 0;
        if (!music.action('chest')) sfx.pickup();
        this.emitHud();
      } else if (this.chestNagT <= 0) {
        this.chestNagT = 2;
        this.text(c.x, c.y - 44, this.t().creditsNeed.replace('{n}', String(c.cost)), '#ffd166', 16);
      }
      break;
    }

    // exit portal — on the map from the first second, gated by the kill bar
    if (this.portal) {
      const guardAlive = this.portalGuardAlive();
      // the guardian only scales the first time the player comes near it,
      // so it always faces THIS player's sword power + blessings + map tier
      if (guardAlive && !this.portalGuardScaled && dist(this.portal.x, this.portal.y, this.px, this.py) < Math.max(this.viewW, this.viewH) * 0.85) {
        this.portalGuardScaled = true;
        const ge = this.enemies.find((e) => e.id === this.portalGuardId);
        if (ge) {
          const stacks = Object.values(this.buffs).reduce((a, b) => a + b, 0);
          const extra = (1 + 0.1 * stacks) * (1 + 0.4 * (this.mapTier - 1));
          ge.maxHp = Math.round(ge.maxHp * extra);
          ge.hp = ge.maxHp;
        }
      }
      const promptBefore = this.portalPrompt;
      const portalNear = dist(this.portal.x, this.portal.y, this.px, this.py) < 90;
      if (!this.portalOpen) {
        this.portalPrompt = null;
        if (portalNear && this.chestNagT <= 0) {
          this.chestNagT = 2;
          this.text(this.portal.x, this.portal.y - 60, `${this.portalKills}/${this.portalKillsNeed()}`, '#ffd166', 17);
        }
      } else if (guardAlive) {
        // the gate is open, but the guardian must fall before the way is clear
        this.portalPrompt = null;
        if (portalNear && this.chestNagT <= 0) {
          this.chestNagT = 2;
          this.text(this.portal.x, this.portal.y - 60, this.t().guardianNag, '#ff4d6d', 16);
        }
      } else if (portalNear) {
        // ready — the button/E starts the fight or steps through; never by walking in
        this.portalPrompt = this.portalBossStarted ? 'enter' : 'start';
        if (this.chestNagT <= 0) {
          this.chestNagT = 2;
          this.text(
            this.portal.x,
            this.portal.y - 60,
            this.portalBossStarted ? this.t().portalEnterHint : this.t().portalStartHint,
            '#7dffb2',
            16,
          );
        }
      } else {
        this.portalPrompt = null;
      }
      if (promptBefore !== this.portalPrompt) this.emitHud();
    } else {
      this.portalPrompt = null;
    }
  }

  /** How many beasts must fall before the exit unseals (per map tier). */
  portalKillsNeed() {
    // Outlands rounds demand far more kills per map — the storm director
    // feeds the bar with far denser spawns (storm god ≈5× storm one)
    return 50 + 50 * (this.mapTier - 1);
  }

  /** Storm difficulty: 1 at drop-in,10 = STORM GOD after10 minutes. */
  stormLevel() {
    return Math.min(10, Math.floor(this.runT / 60) + 1);
  }

  /** The exit exists from the first second: portal + its guardian, kill-gated. */
  private spawnOutlandsPortal() {
    const ang = rand(0, TAU);
    const d0 = Math.min(this.viewW, this.viewH) * 0.62;
    this.portal = {
      x: clamp(this.px + Math.cos(ang) * d0, 90, this.W - 90),
      y: clamp(this.py + Math.sin(ang) * d0, 90, this.H - 90),
    };
    this.portalKills = 0;
    this.portalOpen = false;
    this.portalGuardId = -1;
    this.portalGuardScaled = false;
    this.portalBossStarted = false;
    this.portalPrompt = null;
    // no guardian yet — the player starts that fight from the button
  }

  /** Enough beasts fell — the exit rips open. The guardian fight is the
   *  player's call: tryPortalInteract() arms it while standing on the gate. */
  private openOutlandsPortal() {
    if (this.portalOpen || !this.portal) return;
    this.portalOpen = true;
    this.portalBossStarted = false;
    this.portalPrompt = null;
    this.waveBanner = 2.4;
    this.waveBannerText = this.t().portalOpen;
    this.ring(this.portal.x, this.portal.y, 100, '#7dffb2', 0.8, 4);
    this.motes(this.portal.x, this.portal.y, 14, '#7dffb2', 100, 6);
    if (!music.action('portal')) {
      sfx.wave();
      sfx.victory();
    }
    this.emitHud();
  }

  private portalGuardAlive() {
    return this.portalGuardId > 0 && this.enemies.some((e) => e.id === this.portalGuardId && e.hp > 0);
  }

  /** E key / the teleport button: arm the guardian, or step through after it falls. */
  tryPortalInteract(): boolean {
    if (this.mode !== 'outlands' || !this.portal || !this.portalOpen) return false;
    if (this.chestPick) return false;
    if (dist(this.portal.x, this.portal.y, this.px, this.py) >= 90) return false;
    if (!this.portalBossStarted) {
      this.startPortalBoss();
      return true;
    }
    if (!this.portalGuardAlive()) {
      this.portalEnter();
      return true;
    }
    return false;
  }

  /** The player pressed the button — the guardian lands on the open gate. */
  private startPortalBoss() {
    if (this.portalBossStarted || !this.portal) return;
    this.portalBossStarted = true;
    const guardians: EnemyKind[] = ['boss_warden', 'boss_gargoyle', 'boss_serpent', 'boss_colossus', 'boss_sovereign'];
    const gk = guardians[(this.mapTier - 1) % guardians.length];
    this.spawnEnemy(gk, clamp(this.portal.x + rand(-80, 80), 70, this.W - 70), clamp(this.portal.y + rand(-80, 80), 70, this.H - 70));
    const ge = this.enemies[this.enemies.length - 1];
    ge.score = Math.round(ge.score * 2);
    // boss damage vs the player: always felt (≥30% max HP), never a one-shot
    ge.dmg = clamp(ge.dmg, this.maxHp * 0.3, this.maxHp * 0.55);
    this.portalGuardId = ge.id;
    music.setBoss(true);
    this.waveBanner = 2.4;
    this.waveBannerText = this.t().portalGuard;
    this.ring(this.portal.x, this.portal.y, 100, '#ff4d66', 0.8, 4);
    if (!music.action('boss')) sfx.bossDown();
    this.emitHud();
  }

  /** Step into the portal: next map, credits reset, spawn phase restarts —
   *  buffs and blades carry over. Each map is deadlier than the last. */
  private portalEnter() {
    this.mapTier++;
    this.enterCurrentMap();
  }

  /** Arena duel maps (3/6/9/12/15) are boss-fight-only rooms. */
  private enterCurrentMap() {
    if (GOD_FOR_MAP[this.mapTier]) {
      this.enterArena();
      return;
    }
    const ids = ['storm', 'circuit', 'volcano'];
    const cur = Math.max(0, ids.indexOf(this.mapSkin.id));
    const next = ids[(cur + 1) % ids.length];
    this.mapSkin = MAP_SKINS.find((m) => m.id === next) ?? MAP_SKINS[0];
    this.onMapChange?.(this.mapSkin);
    this.genMap();
    this.enemies.length = 0;
    this.projs.length = 0;
    this.zones.length = 0;
    this.pickups.length = 0;
    this.chests.length = 0;
    this.credits = 0;
    this.mapT = 0;
    this.spawnPhase = 0;
    this.survSpawnT = 1.2;
    this.px = this.W / 2;
    this.py = this.H / 2;
    this.pvx = this.pvy = 0;
    this.scorches.length = 0;
    this.auraT = 0;
    this.scorchT = 0;
    this.layoutChests();
    this.spawnOutlandsPortal();
    music.setBoss(false);
    this.waveBanner = 2.4;
    this.waveBannerText = this.t().mapLabel.replace('{n}', String(this.mapTier));
    this.shake(0.6);
    this.flash = 0.4;
    this.flashColor = '#7dffb2';
    sfx.wave();
    this.emitHud();
  }

  /** Every 3rd map opens in the cloud arena — a 1v1 against a storm god. */
  private enterArena() {
    const kind = GOD_FOR_MAP[this.mapTier] ?? 'stormfather';
    const skin = MAP_SKINS.find((m) => m.id === 'clouds') ?? MAP_SKINS[0];
    this.mapSkin = skin;
    this.onMapChange?.(skin);
    this.genMap();
    this.enemies.length = 0;
    this.projs.length = 0;
    this.zones.length = 0;
    this.pickups.length = 0;
    this.chests.length = 0;
    this.credits = 0;
    this.mapT = 0;
    this.spawnPhase = 0;
    this.survSpawnT = 1.2;
    this.px = this.W / 2;
    this.py = this.H * 0.66;
    this.pvx = this.pvy = 0;
    this.scorches.length = 0;
    this.auraT = 0;
    this.scorchT = 0;
    this.arena = true;
    this.portalPrompt = null;
    // the previous map's exit is gone — the god IS the way forward
    this.portal = null;
    this.portalGuardId = -1;
    this.portalKills = 0;
    this.portalOpen = false;
    this.portalBossStarted = false;
    this.spawnGod(kind);
    music.setBoss(true);
    music.action('boss');
    this.waveBanner = 3;
    this.waveBannerText = this.t().arenaIntro.replace('{name}', this.godName(kind));
    this.flash = 0.45;
    this.flashColor = '#b388ff';
    this.shake(0.8);
    sfx.bossDown();
    this.emitHud();
  }

  private godName(kind: EnemyKind): string {
    const labels = this.t() as unknown as Record<string, string>;
    return labels[`godName_${kind}`] ?? kind;
  }

  private spawnGod(kind: EnemyKind): Enemy {
    this.spawnEnemy(kind, this.W / 2, this.H * 0.3);
    const e = this.enemies[this.enemies.length - 1];
    e.god = true;
    e.godForm = 1;
    e.godGrow = 1;
    const idx = Math.max(0, GOD_KINDS.indexOf(kind));
    // "100% scaled with your buffs and damage": weapon + blessing output feeds
    // the pool, and a hard floor guarantees ≥30 full hits — no one-shots
    const perHit = Math.max(0.1, this.dmg(1));
    const buffMult = Math.max(1, perHit / Math.max(0.1, this.swordPower.dmg));
    const hp = Math.max(
      Math.round(DEFS[kind].hp * BOSS_HP_MULT * Math.pow(this.swordPower.dmg, BOSS_HP_EXP) * buffMult * (1 + idx * 0.35)),
      Math.round(perHit * 30),
      80,
    );
    e.hp = e.maxHp = hp;
    e.r = Math.round(DEFS[kind].r * 1.5);
    e.score = DEFS[kind].score * 3;
    e.state = 'chase';
    e.cd = 1.4;
    this.godId = e.id;
    return e;
  }

  /** God fallen: the arena opens into the map — or the campaign ends at map 15. */
  private onGodDefeated(e: Enemy) {
    this.godId = -1;
    this.arena = false;
    this.defeatedGods.push(e.kind);
    music.setBoss(false);
    this.text(this.px, this.py - 80, this.t().arenaCleared, '#7dffb2', 30);
    this.ring(e.x, e.y, 320, '#7dffb2', 1, 8);
    this.flash = 0.5;
    this.flashColor = '#7dffb2';
    this.shake(0.8);
    sfx.victory();
    if (this.mapTier >= 15) {
      this.outlandsWon = true;
      this.emitHud();
      this.onOutlandsWin?.();
      return;
    }
    // no chests, no exit on the arena — the duel WAS the map: step through
    this.mapTier++;
    this.enterCurrentMap();
  }

  private godBarState() {
    if (this.godId < 0) return undefined;
    const g = this.enemies.find((x) => x.id === this.godId && x.hp > 0);
    if (!g) return undefined;
    return {
      name: this.godName(g.kind),
      hp: Math.max(0, Math.ceil(g.hp)),
      maxHp: g.maxHp,
      form: g.godForm ?? 1,
      rage: !!g.godRage,
    };
  }

  /** Seeded map layout: monuments, spires, crystals, decals and paths. */
  private genMap() {
    let st = ((this.runSeed ^ Math.imul(this.mapTier, 0x9e3779b9)) >>> 0) || 1;
    const rnd = () => {
      st = (st + 0x6d2b79f5) >>> 0;
      let t = st;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const rr = (a: number, b: number) => a + (b - a) * rnd();
    this.mapProps = [];
    const W = this.W;
    const H = this.H;
    const cx = W / 2;
    const cy = H / 2;
    const placed: { x: number; y: number; r: number }[] = [];
    const tryPlace = (r: number, minCenter: number, minGap: number) => {
      for (let i = 0; i < 30; i++) {
        const x = rr(80 + r, W - 80 - r);
        const y = rr(80 + r, H - 80 - r);
        if (Math.hypot(x - cx, y - cy) < minCenter) continue;
        if (placed.some((q) => Math.hypot(x - q.x, y - q.y) < minGap + r + q.r)) continue;
        placed.push({ x, y, r });
        return { x, y };
      }
      return null;
    };
    const push = (k: PropKind, x: number, y: number, r: number, solid: boolean) =>
      this.mapProps.push({ k, x, y, s: rr(0.85, 1.3), a: rr(-0.35, 0.35), r, solid, v: rnd() });
    // monuments — solid, kept clear of the spawn plaza
    const monuments: PropKind[] = ['obelisk', 'arch', 'column', 'antenna', 'obelisk', 'arch', 'column', 'obelisk', 'arch', 'antenna'];
    for (const k of monuments) {
      const p = tryPlace(46, 240, 200);
      if (p) push(k, p.x, p.y, k === 'antenna' ? 17 : 34, true);
    }
    for (let i = 0; i < 14; i++) {
      const p = tryPlace(26, 160, 130);
      if (p) push('spire', p.x, p.y, 20, true);
    }
    for (let i = 0; i < 10; i++) {
      const p = tryPlace(22, 140, 110);
      if (p) push('crystal', p.x, p.y, 16, true);
    }
    for (let i = 0; i < 6; i++) {
      const p = tryPlace(18, 150, 130);
      if (p) push('sign', p.x, p.y, 13, true);
    }
    // ground decals — walkable
    for (let i = 0; i < 12; i++) {
      const p = tryPlace(36, 90, 70);
      if (p) push('crater', p.x, p.y, 0, false);
    }
    for (let i = 0; i < 20; i++) {
      const p = tryPlace(14, 80, 55);
      if (p) push('debris', p.x, p.y, 0, false);
    }
  }

  /** Player slides around solid map structures. */
  private pushPlayerOutOfProps() {
    for (const p of this.mapProps) {
      if (!p.solid) continue;
      const dx = this.px - p.x;
      const dy = this.py - p.y;
      const d2 = dx * dx + dy * dy;
      const min = p.r + this.pr;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      this.px += nx * (min - d);
      this.py += ny * (min - d);
      const vn = this.pvx * nx + this.pvy * ny;
      if (vn < 0) {
        this.pvx -= vn * nx;
        this.pvy -= vn * ny;
      }
    }
  }

  /** Enemies also slide around structures instead of clipping through. */
  private pushEnemyOutOfProps(e: Enemy) {
    for (const p of this.mapProps) {
      if (!p.solid) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d2 = dx * dx + dy * dy;
      const min = p.r + e.r;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      e.x += nx * (min - d);
      e.y += ny * (min - d);
      const vn = e.vx * nx + e.vy * ny;
      if (vn < 0) {
        e.vx -= vn * nx;
        e.vy -= vn * ny;
      }
    }
  }

  /** Apply the picked chest choice; unfreezes the world. */
  chooseChest(i: number) {
    if (!this.chestPick) return;
    if (i < 0) {
      // "keep current sword" — close the choice without swapping blades
      this.chestPick = null;
      this.timeScale = 1;
      this.emitHud();
      sfx.ui('back');
      return;
    }
    const id = this.chestPick.options[i];
    if (id === undefined) return;
    if (this.chestPick.kind === 'buff') {
      // tier rules: I = weak at 5%/1 stack (slow), II = mid pace (never GOOD),
      // III = two GOOD in full + one mid at the two-tier grant
      this.applyOutBuff(id, this.buffGrant(id, this.chestPick.tier || 2));
    } else {
      this.swordPower = swordPowerOf(id) ?? DEFAULT_POWER;
      this.bladeId = id;
      this.swordOpens++;
      this.sw.maxDist = this.baseReach() * (this.swordPower.reach ?? 1) * this.reachMul();
      const skin = SWORD_SKINS.find((s) => s.id === id);
      this.text(this.px, this.py - 60, skin ? skin.name : id, skin ? skin.glow : '#79f2ff', 20);
      this.ring(this.px, this.py, 80, skin ? skin.glow : '#79f2ff', 0.5, 3);
      sfx.catchSword();
    }
    this.chestPick = null;
    this.timeScale = 1;
    this.emitHud();
  }

  private applyOutBuff(id: string, n = 1) {
    const cap = BUFF_CAPS[id] ?? 99;
    const before = this.buffs[id] ?? 0;
    this.buffs[id] = Math.min(cap, before + n);
    const granted = this.buffs[id] - before; // what the cap actually let through
    if (id === 'fortitude' && granted > 0) {
      this.maxHp += 25 * granted;
      this.hp = Math.min(this.maxHp, this.hp + 25 * granted);
    }
    if (id === 'reach') {
      this.sw.maxDist = this.baseReach() * (this.swordPower.reach ?? 1) * this.reachMul();
    }
    const labels = this.t() as unknown as Record<string, string>;
    const pv = PCT_V[id];
    const gain = pv ? `+${Math.round(granted * pv)}%` : `+${granted}`;
    const total = pv ? `${Math.round((this.buffs[id] ?? 0) * pv)}%` : `${this.buffs[id]}/${cap}`;
    // the overall value right after the pick — no math left for the player
    this.text(this.px, this.py - 56, `${labels[`outB_${id}`] ?? id} ${gain} → ${total}`, '#ffd166', 18);
    this.ring(this.px, this.py, 70, '#ffd166', 0.5, 3);
    sfx.heal();
  }

  /** Storm-god brain: 3 phases — base, transform at 50%, invulnerable rage at 25%. */
  private updateGodAI(e: Enemy, dt: number) {
    const frac = e.hp / Math.max(1, e.maxHp);
    // PHASE 2 at 50% (arena duel only): transform — grow + change design,
    // never a teleport-swap. Map elites keep constant pressure instead.
    if (e.god && frac <= 0.5 && (e.godForm ?? 1) === 1) {
      e.godForm = 2;
      e.godGrow = 0;
      this.text(e.x, e.y - e.r - 30, this.t().godTransform, '#b388ff', 26);
      this.ring(e.x, e.y, e.r * 2.4, '#b388ff', 0.9, 6);
      this.ring(e.x, e.y, e.r * 1.4, '#ffffff', 0.5, 4);
      this.flash = 0.35;
      this.flashColor = '#b388ff';
      this.shake(0.6);
      sfx.overcharge();
    }
    if ((e.godGrow ?? 1) < 1) e.godGrow = Math.min(1, (e.godGrow ?? 0) + dt * 1.2);
    // PHASE 3 at 25%: RAGE — the god takes no damage, only massive attacks
    if (e.god && frac <= 0.25 && (e.godForm ?? 1) < 3) {
      e.godForm = 3;
      e.godRage = true;
      e.godRageT = 12;
      e.vx = 0;
      e.vy = 0;
      this.text(e.x, e.y - e.r - 34, this.t().godRage, '#ff2e55', 30);
      this.ring(e.x, e.y, 360, '#ff2e55', 1, 8);
      this.flash = 0.5;
      this.flashColor = '#ff2e55';
      this.shake(1);
      music.setBoss(true);
      sfx.overcharge();
      tgHaptic('error');
    }
    if (e.godRage) {
      e.godRageT = (e.godRageT ?? 0) - dt;
      e.vx *= 1 - 5 * dt;
      e.vy *= 1 - 5 * dt;
      e.cd -= dt;
      if (e.cd <= 0) {
        e.cd = 1.05;
        this.godMassive(e);
      }
      if ((e.godRageT ?? 0) <= 0) {
        e.godRage = false;
        this.text(e.x, e.y - e.r - 28, this.t().godVulnerable, '#7dffb2', 24);
        this.ring(e.x, e.y, e.r * 2, '#7dffb2', 0.6, 5);
      }
      return;
    }
    // base kit — chase and cast, faster and wider once transformed
    const dx = this.px - e.x;
    const dy = this.py - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const f2 = (e.godForm ?? 1) >= 2;
    const spd = e.speed * (f2 ? 1.15 : 1);
    e.vx += ((dx / d) * spd - e.vx) * smooth(2.4, dt);
    e.vy += ((dy / d) * spd - e.vy) * smooth(2.4, dt);
    e.cd -= dt;
    if (e.cd <= 0) {
      if (e.god) {
        e.cd = (f2 ? 0.8 : 1.15) * rand(1.25, 0.8);
        this.godKit(e, f2);
      } else {
        // pool minion: its own boss-grade kit, not the duel pattern
        e.cd = 1.5 * rand(1.25, 0.8);
        this.poolGodKit(e);
      }
    }
  }

  /** Per-god signature kit — ground-covering, blink-punishing, lethal. */
  private godKit(e: Enemy, f2: boolean) {
    const aim = Math.atan2(this.py - e.y, this.px - e.x);
    const big = f2 ? 1.35 : 1;
    if (e.kind === 'stormfather') {
      // Zeus-like: aimed trident bolts + (form2) a sky strike under the player
      for (const off of [-0.24, 0, 0.24]) {
        const a = aim + off;
        this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, r: 14 * big, life: 5, t: 0, dmg: e.dmg });
      }
      if (f2) {
        this.zones.push({ x: this.px, y: this.py, r: 95 * big, t: 0, dur: 1.0, dmg: e.dmg * 1.2, owner: e.id, kind: 'burst' });
        this.ring(this.px, this.py, 95 * big, '#ffe27a', 1.0, 3);
      }
      this.spark(e.x, e.y, 8, '#ffe27a', 260, 2.6);
    } else if (e.kind === 'skyhunter') {
      // Hermes-like dive: burst of speed trailing sparks, shockwave landing
      e.vx = Math.cos(aim) * e.speed * 3.2;
      e.vy = Math.sin(aim) * e.speed * 3.2;
      for (let i = 0; i < 3; i++) {
        const a = aim + Math.PI + rand(0.7, -0.7);
        this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, r: 12, life: 2.2, t: 0, dmg: e.dmg });
      }
      this.ring(e.x, e.y, 70 * big, '#7af5ff', 0.5, 4);
      if (f2) this.zones.push({ x: e.x + Math.cos(aim) * 150, y: e.y + Math.sin(aim) * 150, r: 80, t: 0, dur: 1.4, dmg: e.dmg, owner: e.id, kind: 'field' });
    } else if (e.kind === 'aegis') {
      // Ares-like charge across the arena leaving a lightning trail
      e.vx = Math.cos(aim) * e.speed * 2.6;
      e.vy = Math.sin(aim) * e.speed * 2.6;
      for (let i = 0; i < (f2 ? 5 : 3); i++) {
        this.zones.push({ x: e.x + rand(40, -40), y: e.y + rand(40, -40), r: 46, t: 0, dur: 1.6, dmg: e.dmg * 0.8, owner: e.id, kind: 'field' });
      }
      this.projs.push({ x: e.x, y: e.y, vx: Math.cos(aim) * 340, vy: Math.sin(aim) * 340, r: 13, life: 4, t: 0, dmg: e.dmg });
      this.ring(e.x, e.y, 60 * big, '#ff9e64', 0.45, 4);
    } else if (e.kind === 'gorgon') {
      // Medusa-like spiral nova + lingering static field
      const base = (e.mechA ?? 0) + 0.6;
      e.mechA = base;
      const n = f2 ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const a = base + (i / n) * TAU;
        this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, r: 13, life: 4.5, t: 0, dmg: e.dmg });
      }
      if (f2) this.zones.push({ x: this.px, y: this.py, r: 85, t: 0, dur: 1.8, dmg: e.dmg * 0.9, owner: e.id, kind: 'field' });
      this.ring(e.x, e.y, 80 * big, '#c77dff', 0.55, 4);
    } else {
      // Typhon-like ground slam + burning debris rain
      const R = 150 * big;
      this.ring(e.x, e.y, R, '#ff5c8a', 0.6, 7);
      this.ring(e.x, e.y, R * 0.6, '#ffffff', 0.4, 4);
      if (dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg, e.x, e.y);
      this.shake(0.5);
      for (let i = 0; i < (f2 ? 5 : 3); i++) {
        const rx = clamp(this.px + rand(260, -260), 40, this.W - 40);
        this.projs.push({ x: rx, y: -20, vx: rand(30, -30), vy: rand(300, 220), r: 16, life: 5, t: 0, dmg: e.dmg });
      }
      this.zones.push({ x: e.x, y: e.y, r: R * 0.8, t: 0, dur: 1.1, dmg: e.dmg, owner: e.id, kind: 'burst' });
    }
  }

  /** Rage window attacks — screen-wide, fearless, unblockable by damage. */
  private godMassive(e: Enemy) {
    const aim = Math.atan2(this.py - e.y, this.px - e.x);
    this.shake(0.7);
    sfx.throwSword();
    if (e.kind === 'stormfather') {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + e.t;
        this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, r: 18, life: 5, t: 0, dmg: e.dmg });
      }
      this.zones.push({ x: this.px, y: this.py, r: 150, t: 0, dur: 1.1, dmg: e.dmg * 1.5, owner: e.id, kind: 'burst' });
      this.ring(this.px, this.py, 150, '#ffe27a', 1.1, 4);
    } else if (e.kind === 'skyhunter') {
      for (const a of [aim, aim + Math.PI / 2, aim - Math.PI / 2, aim + Math.PI]) {
        this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, r: 15, life: 4, t: 0, dmg: e.dmg });
      }
      e.vx = Math.cos(aim) * e.speed * 3.6;
      e.vy = Math.sin(aim) * e.speed * 3.6;
      this.ring(e.x, e.y, 120, '#7af5ff', 0.5, 5);
    } else if (e.kind === 'aegis') {
      e.vx = Math.cos(aim) * e.speed * 3.2;
      e.vy = Math.sin(aim) * e.speed * 3.2;
      this.ring(this.px, this.py, 200, '#ff9e64', 1.0, 6);
      this.zones.push({ x: this.px, y: this.py, r: 200, t: 0, dur: 1.2, dmg: e.dmg * 1.3, owner: e.id, kind: 'burst' });
      for (let i = 0; i < 4; i++) this.zones.push({ x: e.x + rand(90, -90), y: e.y + rand(90, -90), r: 60, t: 0, dur: 2, dmg: e.dmg, owner: e.id, kind: 'field' });
    } else if (e.kind === 'gorgon') {
      for (let round = 0; round < 2; round++) {
        const base = (e.mechA ?? 0) + round * 0.35;
        for (let i = 0; i < 8; i++) {
          const a = base + (i / 8) * TAU;
          this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * (240 + round * 70), vy: Math.sin(a) * (240 + round * 70), r: 16, life: 5, t: 0, dmg: e.dmg });
        }
      }
      e.mechA = (e.mechA ?? 0) + 0.7;
      this.ring(e.x, e.y, 170, '#c77dff', 0.8, 6);
    } else {
      for (let st = 0; st < 3; st++) {
        const R = 130 + st * 70;
        this.ring(e.x, e.y, R, '#ff5c8a', 0.7 + st * 0.2, 6);
        if (st === 0 && dist(e.x, e.y, this.px, this.py) < R) this.hurtPlayer(e.dmg * 1.4, e.x, e.y);
        this.zones.push({ x: e.x, y: e.y, r: R, t: 0, dur: 0.7 + st * 0.35, dmg: e.dmg * 1.2, owner: e.id, kind: 'burst' });
      }
      for (let i = 0; i < 6; i++) {
        const rx = clamp(this.px + rand(300, -300), 40, this.W - 40);
        this.projs.push({ x: rx, y: -20, vx: rand(30, -30), vy: rand(320, 240), r: 17, life: 5, t: 0, dmg: e.dmg });
      }
      this.shake(0.9);
    }
  }

  /** Kit for a fallen god walking as a map-4 pool minion — a genuine boss
   *  presence: telegraphed smites, a few heavy orbs, and a blink. Deliberately
   *  NOT the weavers' triple-orb volley (that's the octopus kit). */
  private poolGodKit(e: Enemy) {
    // The risen Stormfather no longer casts the Judgment smite as a pool
    // minion: ten of them stacking zones under the player made map 4+ a
    // constant-dodge no-win. His kit rotates the remaining two casts.
    const noSmite = e.kind === 'stormfather';
    const raw = Math.floor(e.mechA ?? 0);
    const cast = noSmite ? 1 + (raw % 2) : raw % 3;
    e.mechA = raw + 1;
    const aim = Math.atan2(this.py - e.y, this.px - e.x);
    if (cast === 0) {
      // Judgment smite — telegraphed burst under the player, then it lands
      this.zones.push({ x: this.px, y: this.py, r: 115, t: 0, dur: 0.95, dmg: e.dmg * 1.6, owner: e.id, kind: 'burst' });
      this.ring(this.px, this.py, 115, '#ffe27a', 0.7, 5);
      this.spark(e.x, e.y, 8, '#ffe27a', 260, 2.6);
    } else if (cast === 1) {
      // Heavy trident fan — few, big, slow (one big projectile beats twenty small)
      for (const off of [-0.34, 0, 0.34]) {
        const a = aim + off;
        this.projs.push({ x: e.x, y: e.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235, r: 22, life: 4.5, t: 0, dmg: e.dmg });
      }
      this.ring(e.x, e.y, 74, '#ffe27a', 0.5, 4);
    } else {
      // Blink — close the gap, keep the pressure on
      const a = Math.random() * TAU;
      const gap = rand(260, 190);
      e.x = clamp(this.px + Math.cos(a) * gap, 60, this.W - 60);
      e.y = clamp(this.py + Math.sin(a) * gap, 60, this.H - 60);
      e.vx = 0;
      e.vy = 0;
      this.ring(e.x, e.y, e.r * 2.2, '#ffe27a', 0.65, 5);
      this.ring(e.x, e.y, e.r * 1.2, '#ffffff', 0.4, 3);
      this.spark(e.x, e.y, 12, '#ffe27a', 300, 3);
    }
  }

  private updateWaves(dt: number) {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.t += dt;
      if (m.t >= m.dur) {
        this.spawnEnemy(m.kind, m.x, m.y);
        this.marks.splice(i, 1);
      }
    }

    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) this.startWave();
      return;
    }

    if (this.queue.length) {
      this.spawnCd -= dt;
      const cap = Math.min(7 + this.wave, 20);
      if (this.spawnCd <= 0 && this.enemies.length + this.marks.length < cap) {
        const kind = this.queue.shift()!;
        this.queueSpawn(kind);
        this.spawnCd = Math.max(0.18, 0.68 - this.wave * 0.028) * rand(1.25, 0.7);
      }
    } else if (!this.enemies.length && !this.marks.length) {
      // wave cleared
      const bonus = 250 * this.wave * (this.score2xT > 0 ? 2 : 1);
      this.score += bonus;
      this.text(this.px, this.py - 54, this.t().waveClear.replace('{n}', `${bonus}`), '#79f2ff', 22);
      this.timeScale = 0.35;
      this.intermission = 2.4;
      this.flash = 0.3;
      this.flashColor = '#79f2ff';
      this.emitHud();
    }
  }

  /**
   * Gems drift in occasionally across every mode. Only ever ONE on screen,
   * with a long enforced cooldown so they stay a treat rather than a shower.
   */
  private updateGems(dt: number) {
    if (this.gems.length === 0) {
      this.gemCd -= dt;
      if (this.gemCd <= 0) {
        let x = rand(this.W - 90, 90);
        let y = this.scrolling ? -50 : rand(this.H - 90, 90);
        for (let i = 0; i < 20 && !this.scrolling && dist(x, y, this.px, this.py) < 200; i++) {
          x = rand(this.W - 90, 90);
          y = rand(this.H - 90, 90);
        }
        this.gems.push({ x, y, t: 0, life: this.scrolling ? 999 : 16 });
        this.ring(x, y, 120, '#7af5ff', 0.5, 4);
        // pickup tells bypass particle reduction — score gems stay unmissable
        this.spark(x, y, 14, '#d6fbff', 260, 2.6, TAU, 0, true);
        // 25–45s before the next one can even be considered
        this.gemCd = rand(45, 25);
      }
    }
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      g.t += dt;
      if (this.scrolling) {
        g.y += this.raceSpeed * dt;
        if (g.y > this.H + 60) {
          this.gems.splice(i, 1);
          continue;
        }
      } else {
        g.life -= dt;
        if (g.life <= 0) {
          this.spark(g.x, g.y, 6, '#9fb4d8', 140, 2);
          this.gems.splice(i, 1);
          continue;
        }
      }
      if (dist(g.x, g.y, this.px, this.py) < this.pr + 30) {
        this.gemsCollected++;
        this.text(g.x, g.y - 34, '+1 GEM', '#7af5ff', 24);
        this.ring(g.x, g.y, 180, '#7af5ff', 0.6, 6);
        this.ring(g.x, g.y, 90, '#ffffff', 0.35, 3);
        this.spark(g.x, g.y, 26, '#d6fbff', 380, 3.2);
        this.flash = 0.3;
        this.flashColor = '#7af5ff';
        this.shake(0.3);
        sfx.gem();
        tgHaptic('success');
        this.gems.splice(i, 1);
        this.emitHud();
      }
    }
  }

  /**
   * Kill-streak combos: 5 kills inside 3s fires a combo, and each further
   * combo escalates the musical sting.
   */
  private bumpStreak() {
    this.streak++;
    this.streakT = 3;
    if (this.streak >= 5) {
      this.streak = 0;
      this.combosHit++;
      const lvl = Math.min(this.combosHit, 8);
      const bonus = 500 * lvl;
      this.score += bonus;
      this.text(this.px, this.py - 62, `${this.t().comboWord} ×${this.combosHit}  +${bonus}`, '#ffd166', 24);
      this.ring(this.px, this.py, 200 + lvl * 18, '#ffd166', 0.55, 5);
      this.ring(this.px, this.py, 110, '#ffffff', 0.3, 3);
      this.spark(this.px, this.py, 24 + lvl * 3, '#fff0b8', 400, 3.2);
      this.flash = 0.35;
      this.flashColor = '#ffd166';
      this.shake(0.45);
      this.onCombo?.(lvl);
      tgHaptic('success');
      this.emitHud();
    }
  }

  /** Race difficulty ramp 0..1 — gentle at the start, maxed around 20k score. */
  raceRamp() {
    return clamp(this.score / 20000, 0, 1);
  }

  /* ------------------------------------------------------- LEXICON MODE */

  /**
   * Per-phase budget: P1 7s · P2 11s · P3 15s · P4 11s.
   * After 10 solved words every timer is HALVED (7→3.5, 11→5.5, 15→7.5).
   * A correct letter refunds +2s, but only when 3s or less remain.
   */
  wordLimit() {
    let base: number;
    switch (this.wordPhase) {
      case 1:
        base = 7;
        break;
      case 2:
        base = 11;
        break;
      case 3:
        base = 15;
        break;
      default:
        base = 11;
    }
    return this.wordsDone >= 10 ? base / 2 : base;
  }

  /** True once the sudden-death halved timers kick in. */
  get wordHalved() {
    return this.wordsDone >= 10;
  }

  /** Pick the next word for the current phase; never repeats within a run. */
  nextWord() {
    const lang: 'en' | 'fa' = this.lang === 'fa' ? 'fa' : 'en';
    // phase 1→3 letters, 2→4, 3→5, 4→mixed 3..5
    const lens: WordLen[] = this.wordPhase >= 4 ? [3, 4, 5] : [(this.wordPhase + 2) as WordLen];
    let pool: string[] = [];
    for (const L of lens) pool.push(...wordPool(lang, L));
    pool = pool.filter((w) => !this.usedWords.has(w));
    if (!pool.length) {
      // exhausted — recycle so the run can continue forever
      this.usedWords.clear();
      for (const L of lens) pool.push(...wordPool(lang, L));
    }
    const word = pool[randInt(0, pool.length - 1)];
    this.usedWords.add(word);
    this.wordTarget = word;
    this.wordTyped = '';
    this.spawnLetters();
    this.wordTimer = 0;
    this.emitHud();
  }

  /** Find a well-spaced spot clear of the centre word, eraser, player and other letters. */
  private freeLetterSpot() {
    const margin = 90;
    let x = rand(this.W - margin, margin);
    let y = rand(this.H - margin, margin);
    for (let tries = 0; tries < 60; tries++) {
      const clearOfCentre = dist(x, y, this.W / 2, this.H / 2) > 170;
      const clearOfEraser = dist(x, y, this.eraser.x, this.eraser.y) > 120;
      const clearOfPlayer = dist(x, y, this.px, this.py) > 120;
      let clearOfLetters = true;
      for (const l of this.letters) {
        if (!l.taken && dist(l.x, l.y, x, y) < 118) {
          clearOfLetters = false;
          break;
        }
      }
      if (clearOfCentre && clearOfEraser && clearOfPlayer && clearOfLetters) break;
      x = rand(this.W - margin, margin);
      y = rand(this.H - margin, margin);
    }
    return { x, y };
  }

  private addLetter(ch: string, wanted: boolean, imposter = false) {
    const { x, y } = this.freeLetterSpot();
    this.letters.push({ id: this.nextId++, ch, x, y, t: 0, wanted, taken: false, imposter });
    this.ring(x, y, 70, imposter ? '#ff4d6d' : wanted ? this.mapSkin.borderOuter : '#9fb4d8', 0.35, 3);
    this.spark(x, y, 6, imposter ? '#ff8fa3' : this.mapSkin.sparkColor, 180, 2.2);
  }

  /** Two imposters are always on the board, mimicking letters the word needs. */
  private replenishImposters() {
    const live = this.letters.filter((l) => !l.taken && l.imposter).length;
    const chars = [...new Set(this.wordTarget.split(''))];
    if (!chars.length) return;
    for (let i = live; i < 2; i++) {
      this.addLetter(chars[randInt(0, chars.length - 1)], false, true);
    }
  }

  /** Scatter the needed letters plus decoys, well spaced and clear of the player. */
  spawnLetters() {
    this.letters.length = 0;
    // spawn one tile per LETTER OCCURRENCE, so "DOOR" gets two O's up front
    const need = this.wordTarget.split('');
    const alpha = alphabetFor(this.lang === 'fa' ? 'fa' : 'en').filter((c) => !this.wordTarget.includes(c));
    const decoyCount = clamp(2 + this.wordPhase, 2, 6);
    const picks: { ch: string; wanted: boolean }[] = [
      ...need.map((ch) => ({ ch, wanted: true })),
      ...Array.from({ length: decoyCount }, () => ({ ch: alpha[randInt(0, alpha.length - 1)], wanted: false })),
    ];
    // shuffle
    for (let i = picks.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [picks[i], picks[j]] = [picks[j], picks[i]];
    }
    for (const p of picks) {
      const { x, y } = this.freeLetterSpot();
      this.letters.push({ id: this.nextId++, ch: p.ch, x, y, t: 0, wanted: p.wanted, taken: false });
    }
  }

  /**
   * Guarantee the board is always solvable.
   *
   * Every letter the word still needs must exist somewhere on the map — if you
   * grabbed the only "O" in DOOR, or erased a letter and its tile was gone,
   * a fresh one is spawned immediately. Also tops the decoys back up.
   */
  private replenishLetters() {
    if (!this.wordTarget) return;
    const remaining = this.wordTarget.slice(this.wordTyped.length);

    // COUNT, don't just check existence. "DOOR" needs TWO O's — a single O on
    // the map used to satisfy the check and soft-lock the board.
    const needCount = new Map<string, number>();
    for (const ch of remaining) needCount.set(ch, (needCount.get(ch) ?? 0) + 1);

    // Imposters must NOT count as available letters — they mimic needed glyphs
    // but can't be used, which was the other way the board dead-ended.
    const haveCount = new Map<string, number>();
    for (const l of this.letters) {
      if (l.taken || l.imposter) continue;
      haveCount.set(l.ch, (haveCount.get(l.ch) ?? 0) + 1);
    }

    for (const [ch, need] of needCount) {
      const have = haveCount.get(ch) ?? 0;
      for (let i = have; i < need && this.letters.length < 22; i++) this.addLetter(ch, true);
    }

    // keep a healthy number of decoys around (never counts imposters)
    const decoyTarget = clamp(2 + this.wordPhase, 2, 6);
    const decoys = this.letters.filter((l) => !l.taken && !l.imposter && !this.wordTarget.includes(l.ch)).length;
    const alpha = alphabetFor(this.lang === 'fa' ? 'fa' : 'en').filter((c) => !this.wordTarget.includes(c));
    for (let i = decoys; i < decoyTarget && this.letters.length < 22; i++) {
      this.addLetter(alpha[randInt(0, alpha.length - 1)], false);
    }
    this.replenishImposters();
  }

  /** Collect a letter — appends it to the attempt. */
  private takeLetter(l: LetterPickup) {
    l.taken = true;

    // IMPOSTER: mimics a needed glyph but punishes you
    if (l.imposter) {
      this.hp -= 1;
      this.hurtFlash = 1;
      this.wordTimer += 2.5; // burn the clock
      this.combo = 0;
      this.flash = 0.5;
      this.flashColor = '#ff4d6d';
      this.shake(0.6);
      this.ring(l.x, l.y, 150, '#ff4d6d', 0.5, 6);
      this.spark(l.x, l.y, 22, '#ff8fa3', 340, 3.2);
      this.chunks(l.x, l.y, 10, '#3d0c15', 260);
      this.text(l.x, l.y - 34, this.t().imposterHit, '#ff4d6d', 22);
      sfx.hurt();
      tgHaptic('error');
      this.emitHud();
      if (this.hp <= 0) {
        this.hp = 0;
        this.die();
      }
      return;
    }

    const correct = this.wordTarget[this.wordTyped.length] === l.ch;
    this.wordTyped += l.ch;
    this.spark(l.x, l.y, 12, correct ? '#7dffb2' : '#ff8a3d', 280, 2.6);
    this.ring(l.x, l.y, 90, correct ? '#7dffb2' : '#ff8a3d', 0.4, 4);
    this.text(l.x, l.y - 30, l.ch, correct ? '#7dffb2' : '#ff8a3d', 26);
    // a correct letter buys 2 more seconds — but ONLY as a clutch save,
    // when 3s or less remain. No stockpiling time on an easy word.
    if (correct) {
      const left = this.wordLimit() - this.wordTimer;
      if (left <= 3) {
        this.wordTimer = Math.max(0, this.wordTimer - 2);
        this.text(l.x, l.y - 58, '+2s', '#7dffb2', 18);
        this.ring(l.x, l.y, 130, '#7dffb2', 0.35, 3);
        sfx.heal();
      }
    }
    if (!music.action('pickup')) sfx.pickup();
    tgHaptic(correct ? 'light' : 'rigid');
    this.shake(correct ? 0.14 : 0.28);
    if (!correct) {
      this.flash = 0.25;
      this.flashColor = '#ff8a3d';
    }

    if (this.wordTyped === this.wordTarget) {
      this.completeWord();
    } else if (this.wordTyped.length >= this.wordTarget.length) {
      // filled every slot but it's wrong — slash the rune to fix it,
      // or run the clock down and a fresh word will be dealt
      this.wordBannerText = this.t().wordWrong;
      this.wordBannerColor = '#ff4d6d';
      this.wordBanner = 1.8;
      this.flash = 0.35;
      this.flashColor = '#ff4d6d';
      this.shake(0.35);
      sfx.hurt();
      tgHaptic('error');
    }
    this.emitHud();
  }

  private completeWord() {
    const len = this.wordTarget.length;
    // score comes only from solving: base by length, bonus for time left, phase bonus
    const left = Math.max(0, this.wordLimit() - this.wordTimer);
    const speedBonus = Math.round(left * 60);
    const gain = 500 * len + speedBonus + this.wordPhase * 250;
    this.score += gain;
    this.wordsDone++;
    this.wordsInPhase++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = 8;

    this.wordBannerText = `${this.wordTarget}  +${gain}`;
    this.wordBannerColor = '#7dffb2';
    this.wordBanner = 2;

    // hitting 10 solves halves every timer from here on — make it loud
    if (this.wordsDone === 10) {
      this.wordBannerText = this.t().wordHalved;
      this.wordBannerColor = '#ff4d6d';
      this.wordBanner = 2.8;
      this.flash = 0.55;
      this.flashColor = '#ff4d6d';
      this.shake(0.7);
      this.ring(this.W / 2, this.H / 2, 340, '#ff4d6d', 0.7, 7);
      sfx.overcharge();
      tgHaptic('error');
    }
    this.text(this.W / 2, this.H / 2 - 70, this.t().wordSolved, '#7dffb2', 26);
    this.ring(this.W / 2, this.H / 2, 260, '#7dffb2', 0.6, 6);
    this.ring(this.W / 2, this.H / 2, 150, '#ffffff', 0.35, 3);
    this.spark(this.W / 2, this.H / 2, 34, '#bfffe0', 420, 3.2);
    this.flash = 0.4;
    this.flashColor = '#7dffb2';
    this.shake(0.5);
    sfx.overcharge();
    tgHaptic('success');

    // 5 words per phase, then advance (phase 4 loops forever)
    if (this.wordsInPhase >= 5 && this.wordPhase < 4) {
      this.wordPhase++;
      this.wordsInPhase = 0;
      this.startWordPhase();
    } else {
      this.letters.length = 0;
      this.wordTyped = '';
      this.intermission = 1.1;
    }
    this.emitHud();
  }

  /** Enter a phase: each phase has its OWN fixed arena (1→map1, 2→map2, ...). */
  startWordPhase() {
    const map = MAP_SKINS[(this.wordPhase - 1) % MAP_SKINS.length];
    this.mapSkin = map;
    this.onMapChange?.(map);
    this.wordBannerText = this.t().phaseBanner
      .replace('{n}', `${this.wordPhase}`)
      .replace('{len}', this.wordPhase >= 4 ? '3-5' : `${this.wordPhase + 2}`)
      .replace('{map}', map.name);
    this.wordBannerColor = map.borderOuter;
    this.wordBanner = 2.6;
    this.letters.length = 0;
    this.wordTyped = '';
    this.intermission = 1.6;
    sfx.wave();
    this.flash = 0.3;
    this.flashColor = '#79f2ff';
  }

  /** Slash the eraser rune to delete the last collected letter. */
  eraseLetter() {
    if (!this.wordTyped.length) return;
    this.wordTyped = this.wordTyped.slice(0, -1);
    this.eraser.flash = 1;
    this.ring(this.eraser.x, this.eraser.y, 120, '#ff4d6d', 0.45, 5);
    this.spark(this.eraser.x, this.eraser.y, 18, '#ff9ec4', 320, 3);
    this.text(this.eraser.x, this.eraser.y - 46, this.t().wordErased, '#ff4d6d', 20);
    sfx.slash();
    tgHaptic('medium');
    this.shake(0.3);
    this.emitHud();
  }

  private updateWordMode(dt: number) {
    this.wordTimer += dt;
    this.eraser.t += dt;
    this.eraser.flash = Math.max(0, this.eraser.flash - dt * 3);
    if (this.wordBanner > 0) this.wordBanner -= dt;

    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) this.nextWord();
      return;
    }
    if (!this.wordTarget) {
      this.nextWord();
      return;
    }

    // NOTE: no idle score in Lexicon — points come only from solving words.

    // each word is on a timer — running out costs a heart
    const limit = this.wordLimit();
    if (this.wordTimer > limit) {
      this.wordTimer = 0;
      this.wordsFailed++;
      this.hp -= 1;
      this.hurtFlash = 1;
      this.combo = 0;
      this.flash = 0.5;
      this.flashColor = '#ff4d6d';
      this.shake(0.6);
      this.ring(this.W / 2, this.H / 2, 300, '#ff4d6d', 0.5, 6);
      this.wordBannerText = this.t().wordTimeout;
      this.wordBannerColor = '#ff4d6d';
      this.wordBanner = 1.8;
      sfx.hurt();
      tgHaptic('error');
      this.emitHud();
      if (this.hp <= 0) {
        this.hp = 0;
        this.die();
        return;
      }
      // failed — move on to a brand-new word rather than repeating it
      this.letters.length = 0;
      this.wordTyped = '';
      this.wordTarget = '';
      this.intermission = 1.1;
    }

    for (const l of this.letters) {
      if (l.taken) continue;
      l.t += dt;
      if (dist(l.x, l.y, this.px, this.py) < this.pr + 30) this.takeLetter(l);
    }
    // clean up consumed letters
    for (let i = this.letters.length - 1; i >= 0; i--) if (this.letters[i].taken) this.letters.splice(i, 1);
    // and make sure the board can always be finished
    if (this.wordTarget) this.replenishLetters();
  }

  /** Blades rain into the lane in Blade Rush; grab one to swap. */
  private updateBladeDrops(dt: number) {
    this.bladeDropCd -= dt;
    if (this.bladeDropCd <= 0 && this.bladeDrops.length < 2) {
      const pool = RUSH_BLADES.filter((b) => b.id !== this.rushBlade.id);
      const pick = pool[randInt(0, pool.length - 1)];
      let x = rand(this.W - 90, 90);
      let tries = 0;
      // avoid dropping into a wall segment or on top of another blade
      while (tries++ < 20) {
        let ok = true;
        for (const d of this.bladeDrops) if (Math.abs(d.x - x) < 150) ok = false;
        for (const ob of this.obstacles) {
          if (ob.y > -220 && ob.y < 60) {
            if (ob.kind === 'wall_gap' || ob.kind === 'crusher_row') {
              if (!(x > ob.gapX + 30 && x < ob.gapX + ob.gapW - 30)) ok = false;
            } else if (ob.kind === 'spike_block' && x + 26 > ob.x && x - 26 < ob.x + ob.w) ok = false;
          }
        }
        if (ok) break;
        x = rand(this.W - 90, 90);
      }
      this.bladeDrops.push({ id: pick.id, x, y: -60, t: 0 });
      this.bladeDropCd = rand(11, 7);
    }
    for (let i = this.bladeDrops.length - 1; i >= 0; i--) {
      const d = this.bladeDrops[i];
      d.t += dt;
      d.y += this.raceSpeed * dt;
      if (d.y > this.H + 60) {
        this.bladeDrops.splice(i, 1);
        continue;
      }
      if (dist(d.x, d.y, this.px, this.py) < this.pr + 26) {
        this.equipRushBlade(d.id);
        this.bladeDrops.splice(i, 1);
      }
    }
  }

  equipRushBlade(id: string) {
    const b = rushBladeById(id);
    this.rushBlade = b;
    this.onBladeChange?.(b);
    this.sw.maxDist = clamp(Math.min(this.W, this.H) * 0.62, 260, 520) * b.reach;
    this.text(this.px, this.py - 44, this.t().pickedBlade.replace('{n}', b.name), b.glow, 20);
    this.ring(this.px, this.py, 120, b.glow, 0.45, 5);
    this.spark(this.px, this.py, 20, b.glow, 340, 3);
    this.flash = 0.25;
    this.flashColor = b.glow;
    sfx.catchSword();
    tgHaptic('medium');
    this.shake(0.22);
    this.emitHud();
  }

  /**
   * Apply the equipped blade's elemental rider on hit.
   * These previously existed only as flavour text — now they actually fire.
   */
  private applyElement(e: Enemy, dmg: number) {
    // Outlands Venom blessing: every hit poisons, stacking with any blade element
    const venom = this.mode === 'outlands' ? this.buffs.venom ?? 0 : 0;
    if (venom > 0) {
      const v = Math.min(venom, 5);
      e.poisonT = Math.max(e.poisonT ?? 0, 3 + v);
      e.poisonDmg = Math.max(e.poisonDmg ?? 0, Math.max(0.5, dmg * 0.22) * (1 + 0.4 * v));
      this.motes(e.x, e.y, 2, '#80ff52', 50, 5);
    }
    const el = this.swordPower.element ?? 'none';
    if (el === 'none') return;
    if (el === 'poison') {
      e.poisonT = this.swordPower.poison || 4;
      e.poisonDmg = Math.max(0.5, dmg * 0.22);
      this.motes(e.x, e.y, 3, '#80ff52', 60, 6);
    } else if (el === 'burn') {
      e.burnT = this.swordPower.burn || 3;
      e.burnDmg = Math.max(0.6, dmg * 0.3);
      this.motes(e.x, e.y, 3, '#ff8a3d', 70, 6);
    } else if (el === 'frost') {
      // FROST blades lock the beast solid for a tiered duration
      // bosses shrug off hard control — mechanics must stay relevant
      const fz = (this.swordPower.freeze || 0) * (isBoss(e.kind) ? 0.4 : 1);
      if ((e.stunResT ?? 0) > 0) {
        // STUN IMMUNITY — control slides off for3s; damage still lands
        this.text(e.x, e.y - e.r - 16, this.t().stunImmune, '#9be9ff', 13);
      } else if (fz > 0) {
        e.frozenT = Math.max(e.frozenT ?? 0, fz);
        e.vx = 0;
        e.vy = 0;
        this.ring(e.x, e.y, e.r * 3, '#bfe9ff', 0.35, 3);
        // repeated locks trip the stun break — no perma-freeze, ever
        e.stunWinT = 2.5;
        e.stunHits = (e.stunHits ?? 0) + 1;
        e.stunAccum = (e.stunAccum ?? 0) + fz;
        if (e.stunHits >= 3 || e.stunAccum >= 3.2) this.stunBreak(e);
      }
      if ((e.stunResT ?? 0) <= 0) {
        e.chillT = Math.max(e.chillT ?? 0, fz + 1.2);
        this.spark(e.x, e.y, 6, '#bfe9ff', 150, 2.2);
      }
    } else if (el === 'shock') {
      // arcs to one nearby beast
      let best: Enemy | null = null;
      let bd = 190;
      for (const o of this.enemies) {
        if (o.hp <= 0 || o.id === e.id) continue;
        const d = dist(o.x, o.y, e.x, e.y);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        this.bolt(e.x, e.y, best.x, best.y, '#bff6ff', 2.4, 18, 0.16);
        best.hitFlash = 1;
        this.rawDamage(best, dmg * 0.45);
      }
    } else if (el === 'void') {
      // VOID SINGULARITY — rips every nearby beast toward the impact point.
      // Knockback is CLEARED first, otherwise it cancelled the pull entirely
      // (that's why this ability appeared to do nothing).
      const cx = e.x;
      const cy = e.y;
      let pulled = 0;
      for (const o of this.enemies) {
        if (o.hp <= 0 || o.state === 'spawn') continue;
        const d = dist(o.x, o.y, cx, cy);
        if (d > 260) continue;
        const a = Math.atan2(cy - o.y, cx - o.x);
        const force = 520 * (1 - d / 260) + 220;
        o.vx = Math.cos(a) * force;
        o.vy = Math.sin(a) * force;
        pulled++;
        if (o.id !== e.id) {
          o.hitFlash = 1;
          this.rawDamage(o, dmg * 0.3);
        }
      }
      this.ring(cx, cy, 260, '#d46bff', 0.45, 5);
      this.ring(cx, cy, 120, '#ffffff', 0.28, 3);
      this.motes(cx, cy, 8, '#d46bff', 90, 7);
      if (pulled > 1) this.shake(0.2);
    } else if (el === 'holy') {
      // HOLY SMITE — a pillar of light lands on the target for bonus damage,
      // splashing anything beside it. Heals you on a big smite.
      const bonus = dmg * 0.75;
      this.rawDamage(e, bonus);
      this.bolt(e.x, e.y - 260, e.x, e.y, '#fff3cd', 6, 8, 0.22);
      this.bolt(e.x, e.y - 260, e.x, e.y, '#ffffff', 2.5, 4, 0.22);
      this.ring(e.x, e.y, 120, '#fff3cd', 0.4, 4);
      this.spark(e.x, e.y, 14, '#fff8dc', 300, 2.8);
      let splashed = 0;
      for (const o of this.enemies) {
        if (o.hp <= 0 || o.id === e.id) continue;
        if (dist(o.x, o.y, e.x, e.y) < 110) {
          o.hitFlash = 1;
          splashed++;
          this.rawDamage(o, bonus * 0.5);
        }
      }
      if (splashed >= 2 && this.hp < this.maxHp && Math.random() < 0.35) {
        this.hp++;
        this.text(this.px, this.py - 34, this.t().plusHp, '#7dffb2', 16);
        sfx.heal();
        this.emitHud();
      }
      // kill check already happened inside rawDamage
    }
  }

  /** Shockwave released when an AOE blade is thrown (stacks with TRI-BLADE). */
  throwBurst(x: number, y: number, r: number) {
    const col = this.mapSkin.sparkColor;
    this.ring(x, y, r, '#ffffff', 0.3, 4);
    this.ring(x, y, r * 1.3, col, 0.42, 3);
    this.spark(x, y, 16, col, 320, 2.8);
    this.shake(0.18);
    const dmg = this.dmg(1.5);
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.state === 'spawn') continue;
      if (dist(e.x, e.y, x, y) < r + e.r) this.hurtEnemy(e, dmg, x, y, 180);
    }
  }

  /** Drop a burning lava pool (magma blades, on blink). */
  spawnLava(x: number, y: number, secs: number) {
    this.lavaPools.push({ x, y, r: 82, life: secs, max: secs, tick: 0, color: '#ff5c38' });
    this.ring(x, y, 100, '#ff5c38', 0.45, 5);
    this.spark(x, y, 16, '#ff8a3d', 300, 3);
    sfx.hit();
  }

  private updateLava(dt: number) {
    for (let i = this.lavaPools.length - 1; i >= 0; i--) {
      const p = this.lavaPools[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.lavaPools.splice(i, 1);
        continue;
      }
      if (Math.random() < dt * 22) {
        const a = Math.random() * TAU;
        const rr = Math.random() * p.r;
        this.motes(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 1, '#ff8a3d', 40, 7);
      }
      p.tick += dt;
      if (p.tick >= 0.35) {
        p.tick = 0;
        const dmg = this.dmg(1.2);
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.state === 'spawn') continue;
          if (dist(e.x, e.y, p.x, p.y) < p.r + e.r) {
            e.hitFlash = Math.max(e.hitFlash, 0.6);
            this.spark(e.x, e.y, 2, '#ff8a3d', 120, 2);
            if (this.rawDamage(e, dmg)) {
              // burn only sticks when the hit actually landed
              e.burnT = Math.max(e.burnT ?? 0, 1.5);
              e.burnDmg = Math.max(e.burnDmg ?? 0, dmg * 0.3);
            }
          }
        }
        // in Blade Rush the lava chews through obstacles too
        if (this.mode === 'rush') {
          for (const o of this.obstacles) {
            if (o.dead) continue;
            if (p.y + p.r > o.y && p.y - p.r < o.y + o.h) this.hurtObstacle(o, 1, '#ff8a3d');
          }
        }
      }
    }
  }

  /** Tick DoTs + the passive damaging aura of high-end blades. */
  private updateElemental(dt: number) {
    const auraR = this.swordPower.aura ?? 0;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const guarded = isBoss(e.kind) && ((e.invulnT ?? 0) > 0 || e.hidden);
      e.tickT = (e.tickT ?? 0) + dt;
      const tick = e.tickT >= 0.5;
      if (tick) e.tickT = 0;
      if (e.poisonT && e.poisonT > 0) {
        e.poisonT -= dt;
        if (tick) {
          if (this.rawDamage(e, e.poisonDmg ?? 1)) this.motes(e.x, e.y, 1, '#80ff52', 40, 5);
          if (e.hp <= 0) continue;
        }
      }
      if (e.burnT && e.burnT > 0) {
        e.burnT -= dt;
        if (tick) {
          if (this.rawDamage(e, e.burnDmg ?? 1)) this.motes(e.x, e.y, 1, '#ff8a3d', 50, 5);
          if (e.hp <= 0) continue;
        }
      }
      if (e.stunResT && e.stunResT > 0) {
        e.stunResT -= dt;
        if (e.stunResT <= 0) e.stunResT = 0;
      }
      if (e.stunWinT && e.stunWinT > 0) {
        e.stunWinT -= dt;
        if (e.stunWinT <= 0) {
          e.stunWinT = 0;
          e.stunHits = 0;
          e.stunAccum = 0;
        }
      }
      if (e.frozenT && e.frozenT > 0) {
        e.frozenT -= dt;
        if (!guarded) {
          e.vx = 0;
          e.vy = 0;
          if (Math.random() < dt * 6) this.spark(e.x, e.y, 1, '#dff3ff', 40, 2);
        }
      } else if (e.chillT && e.chillT > 0) {
        e.chillT -= dt;
        if (!guarded) {
          e.vx *= 1 - 2.4 * dt;
          e.vy *= 1 - 2.4 * dt;
          if (Math.random() < dt * 3) this.spark(e.x, e.y, 1, '#bfe9ff', 40, 1.8);
        }
      }
      if (auraR > 0 && tick && dist(e.x, e.y, this.px, this.py) < auraR) {
        e.hitFlash = Math.max(e.hitFlash, 0.5);
        this.spark(e.x, e.y, 2, '#ffe9a8', 120, 2);
        this.rawDamage(e, Math.max(0.5, this.swordPower.dmg * 0.4));
      }
    }
  }

  /** Sweep the thrown blade against every obstacle it crosses. */
  private bladeHitObstacles(_px: number, py: number, sx: number, sy: number, hits: Set<number>) {
    const b = this.rushBlade;
    const fx = b.glow;
    for (const o of this.obstacles) {
      if (o.dead || hits.has(o.id)) continue;
      const top = o.y;
      const bot = o.y + o.h;
      // did the blade sweep across this obstacle's band this frame?
      const crossed = Math.min(py, sy) < bot + 14 && Math.max(py, sy) > top - 14;
      if (!crossed) continue;
      let inside = false;
      if (o.kind === 'wall_gap' || o.kind === 'crusher_row') {
        inside = !(sx > o.gapX + 10 && sx < o.gapX + o.gapW - 10);
      } else if (o.kind === 'laser_gate') {
        inside = !o.gateOpen;
      } else {
        inside = sx + 12 > o.x && sx - 12 < o.x + o.w;
      }
      if (!inside) continue;
      hits.add(o.id);
      // MIGHT orb boosts obstacle damage too
      this.hurtObstacle(o, b.obstacleDmg * (this.mightT > 0 ? 1.5 : 1), fx);
    }
  }

  /** Damage an obstacle in Blade Rush; returns true if it shattered. */
  hurtObstacle(o: Obstacle, dmg: number, fx: string) {
    if (this.mode !== 'rush' || o.dead) return false;
    o.hp = (o.hp ?? 1) - dmg;
    o.flash = 1;
    this.spark((o.kind === 'spike_block' ? o.x + o.w / 2 : this.sw.x), o.y + o.h / 2, 8, fx, 280, 2.6);
    sfx.hit();
    if (o.hp <= 0) {
      o.dead = true;
      this.obstaclesBroken++;
      const mult = (this.score2xT > 0 ? 2 : 1) * (this.hyperSpeedT > 0 ? 2.5 : 1);
      const gain = Math.round(150 * mult);
      this.score += gain;
      this.text(o.kind === 'spike_block' ? o.x + o.w / 2 : this.W / 2, o.y, `${gain}`, fx, 18);
      this.ring(o.kind === 'spike_block' ? o.x + o.w / 2 : this.W / 2, o.y + o.h / 2, 150, fx, 0.45, 5);
      this.chunks(o.kind === 'spike_block' ? o.x + o.w / 2 : this.W / 2, o.y + o.h / 2, 16, this.mapSkin.chunkColor, 320);
      this.spark(o.kind === 'spike_block' ? o.x + o.w / 2 : this.W / 2, o.y + o.h / 2, 22, fx, 380, 3.2);
      this.shake(0.4);
      this.hitStop = Math.max(this.hitStop, 0.05);
      sfx.kill();
      tgHaptic('rigid');
      this.emitHud();
      return true;
    }
    this.shake(0.12);
    return false;
  }

  private updateRace(dt: number) {
    // slow, readable start → very fast at high scores (eased so it builds smoothly)
    const ramp = this.raceRamp();
    const baseSpeed = 150 + Math.pow(ramp, 1.35) * 480 + Math.max(0, this.score - 20000) / 900;
    // FROST orb freezes the whole lane solid; hyper/slow scale it otherwise
    const obsMult = this.freezeT > 0 ? 0 : this.hyperSpeedT > 0 ? 1.6 : this.slowMoT > 0 ? 0.5 : 1.0;
    const scoreMult = (this.score2xT > 0 ? 2 : 1) * (this.hyperSpeedT > 0 ? 2.5 : 1.0);
    this.raceSpeed = baseSpeed * obsMult;
    this.scrollOffset += this.raceSpeed * dt;
    this.score += dt * (190 + baseSpeed * 0.5) * scoreMult;

    const newSector = Math.floor(this.score / 3000) + 1;
    if (newSector > this.sector) {
      this.sector = newSector;
      const otherMaps = MAP_SKINS.filter((m) => m.id !== this.mapSkin.id);
      const nextMap = otherMaps[randInt(0, otherMaps.length - 1)] || MAP_SKINS[0];
      this.mapSkin = nextMap;
      this.onMapChange?.(nextMap);
      this.waveBannerText = this.t().sectorBanner.replace('{n}', `${this.sector}`).replace('{map}', nextMap.name);
      this.waveBanner = 2.4;
      sfx.wave();
      tgHaptic('medium');
    }

    // FROST freezes the lane — pause spawning too, otherwise obstacles pile up
    // off-screen above the view and dump out in a wall when it wears off.
    if (this.freezeT <= 0) {
      this.obstacleCd -= dt;
      if (this.obstacleCd <= 0) {
        // never let more than 2 obstacles sit stacked above the screen
        const offscreen = this.obstacles.filter((o) => !o.dead && o.y < 0).length;
        if (offscreen < 2) {
          this.spawnObstacle();
          // spacing shrinks with the ramp but keeps a safe reaction window
          const gap = lerp(2.1, 0.85, ramp);
          this.obstacleCd = gap * rand(1.15, 0.8);
        } else {
          this.obstacleCd = 0.25;
        }
      }
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.y += this.raceSpeed * dt;
      if (o.flash) o.flash = Math.max(0, o.flash - dt * 5);
      // shattered obstacles are inert — clear them out
      if (o.dead) {
        if (o.y > this.H + 120) this.obstacles.splice(i, 1);
        continue;
      }
      if (o.kind === 'laser_gate') {
        o.gateT = (o.gateT! + dt) % o.gatePeriod!;
        o.gateOpen = o.gateT < o.gatePeriod! * 0.48;
      }
      if (!o.passed && o.y > this.py) {
        o.passed = true;
        this.obstaclesDodged++;
        const scoreMult = (this.score2xT > 0 ? 2 : 1) * (this.hyperSpeedT > 0 ? 2.5 : 1.0);
        this.score += 100 * scoreMult;
        if (!music.action('pickup')) sfx.pickup();
      }
      // collision check with player
      if (this.iframes <= 0 && this.state === 'playing') {
        let hit = false;
        if (o.kind === 'wall_gap') {
          if (this.py + this.pr > o.y && this.py - this.pr < o.y + o.h) {
            if (!(this.px > o.gapX + 16 && this.px < o.gapX + o.gapW - 16)) hit = true;
          }
        } else if (o.kind === 'laser_gate') {
          if (!o.gateOpen && this.py + this.pr > o.y && this.py - this.pr < o.y + o.h) hit = true;
        } else {
          // spike_block or crusher_row
          if (
            this.px + this.pr > o.x &&
            this.px - this.pr < o.x + o.w &&
            this.py + this.pr > o.y &&
            this.py - this.pr < o.y + o.h
          ) {
            hit = true;
          }
        }
        if (hit) {
          this.hurtPlayer(1, o.x + o.w / 2, o.y);
          this.shake(0.45);
        }
      }
      if (o.y > this.H + 120) {
        this.obstacles.splice(i, 1);
      }
    }
    this.updateOrbs(dt);
  }

  private spawnObstacle() {
    const kinds: ObstacleKind[] = ['wall_gap', 'laser_gate', 'spike_block', 'crusher_row'];
    const kind = kinds[randInt(0, kinds.length - 1)];
    const id = this.nextId++;
    const y = -80;
    // Blade Rush: obstacles are destructible and toughen as you climb
    const hp = this.mode === 'rush' ? Math.round((kind === 'spike_block' ? 3 : 5) * (1 + this.raceRamp() * 1.6)) : 0;
    if (kind === 'wall_gap') {
      const gapW = rand(240, 170);
      const gapX = rand(this.W - gapW - 80, 80);
      this.obstacles.push({ id, kind, x: 0, y, w: this.W, h: 36, gapX, gapW, passed: false, hp, maxHp: hp, flash: 0 });
    } else if (kind === 'laser_gate') {
      const gatePeriod = rand(2.2, 1.4);
      this.obstacles.push({ id, kind, x: 0, y, w: this.W, h: 28, gapX: 0, gapW: 0, gateOpen: false, gateT: 0, gatePeriod, passed: false, hp, maxHp: hp, flash: 0 });
    } else if (kind === 'spike_block') {
      const w = rand(320, 200);
      const x = rand(this.W - w - 50, 50);
      this.obstacles.push({ id, kind, x, y, w, h: 46, gapX: 0, gapW: 0, passed: false, hp, maxHp: hp, flash: 0 });
    } else {
      // crusher_row (leaves one side open)
      const openLeft = Math.random() < 0.5;
      const gapW = rand(280, 220);
      const gapX = openLeft ? 40 : this.W - gapW - 40;
      this.obstacles.push({ id, kind, x: 0, y, w: this.W, h: 42, gapX, gapW, passed: false, hp, maxHp: hp, flash: 0 });
    }
  }

  private stepFx(dt: number) {
    if (this.timeScale < 1 && !this.chestPick) this.timeScale = Math.min(1, this.timeScale + dt * (this.state === 'over' ? 0.5 : 1.6));

    // Stable forward compaction — O(n) with no per-frame allocations and
    // identical draw order (the old reverse-splice removed elements in O(n²)
    // and reordered nothing else; each element's update only reads its own
    // fields, so forward vs reverse update order is unobservable).
    const ps = this.particles;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      const dr = 1 - p.drag * dt;
      p.vx *= dr;
      p.vy *= dr;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      ps[w++] = p;
    }
    ps.length = w;
    const rs = this.rings;
    w = 0;
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i];
      r.life -= dt;
      if (r.life <= 0) continue;
      r.r = r.maxR * (1 - Math.pow(1 - (1 - r.life / r.max), 3));
      rs[w++] = r;
    }
    rs.length = w;
    const bs = this.bolts;
    w = 0;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      bs[w++] = b;
    }
    bs.length = w;
    const ts = this.texts;
    w = 0;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      t.life -= dt;
      if (t.life <= 0) continue;
      t.y += t.vy * dt;
      t.vy *= 1 - 2.4 * dt;
      ts[w++] = t;
    }
    ts.length = w;
    const gs = this.blinkGhosts;
    w = 0;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i];
      g.life -= dt;
      if (g.life <= 0) continue;
      gs[w++] = g;
    }
    gs.length = w;
  }
}
