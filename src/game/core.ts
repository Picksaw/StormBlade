export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
export const randInt = (a: number, b: number) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = <T,>(arr: T[]): T => arr[(Math.random() * arr.length) | 0];
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
export const dist2 = (ax: number, ay: number, bx: number, by: number) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};
/** Frame-rate independent smoothing factor. */
export const smooth = (k: number, dt: number) => 1 - Math.exp(-k * dt);

export const angleDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/** Distance from point p to segment ab. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export const PALETTE = {
  bg0: '#05060f',
  bg1: '#0b1026',
  grid: 'rgba(94,132,255,0.10)',
  gridHot: 'rgba(120,220,255,0.20)',
  cyan: '#79f2ff',
  cyanDeep: '#22a7ff',
  violet: '#a97bff',
  gold: '#ffd166',
  crimson: '#ff4d6d',
  ember: '#ff8a3d',
  ink: '#0a0a14',
  bone: '#e8f4ff',
};

export type GameMode = 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands';
export type HighScore = {
  name: string;
  score: number;
  wave: number;
  kills: number;
  date: number;
  mode?: GameMode;
  /** id of the blade the player finished the run with (shown on the board) */
  blade?: string;
  /** device the run was played on (shown as an icon on the board) */
  platform?: 'pc' | 'android';
};

/**
 * Bump SEASON to wipe every locally-stored board — use it whenever the
 * online board is reset so old device rows can't reappear.
 */
const SEASON = 'v4';
const HS_KEY_BATTLE = `stormblade.hs.${SEASON}.battle`;
const HS_KEY_RACE = `stormblade.hs.${SEASON}.race`;
const HS_KEY_RUSH = `stormblade.hs.${SEASON}.rush`;
const HS_KEY_WORD = `stormblade.hs.${SEASON}.word`;
const HS_KEY_HALLS = `stormblade.hs.${SEASON}.halls`;
const HS_KEY_OUTLANDS = `stormblade.hs.${SEASON}.outlands`;
const keyFor = (m: GameMode) =>
  m === 'race'
    ? HS_KEY_RACE
    : m === 'rush'
      ? HS_KEY_RUSH
      : m === 'word'
        ? HS_KEY_WORD
        : m === 'halls'
          ? HS_KEY_HALLS
          : m === 'outlands'
            ? HS_KEY_OUTLANDS
            : HS_KEY_BATTLE;

/**
 * HARD SEASON WIPE — runs once per SEASON bump.
 * Removes every legacy board key AND the cached personal bests stored on
 * local accounts, so nothing from a previous season can render.
 * Coins, owned skins and maps are deliberately preserved.
 */
const SEASON_FLAG = `stormblade.season.${SEASON}`;
try {
  if (!localStorage.getItem(SEASON_FLAG)) {
    // 1. drop every old/known board key
    for (const k of Object.keys(localStorage)) {
      if (/^stormblade\.(highscores|hs)\./.test(k) && !k.includes(SEASON)) localStorage.removeItem(k);
    }
    // 2. zero the per-account bests cached on this device
    try {
      const raw = localStorage.getItem('stormblade.accounts.v1');
      if (raw) {
        const accounts = JSON.parse(raw) as Record<string, Record<string, unknown>>;
        for (const a of Object.values(accounts)) {
          a.bestBattle = 0;
          a.bestRace = 0;
          a.bestRush = 0;
          a.bestWave = 0;
          a.bestSector = 0;
          a.bestBroken = 0;
          a.bladeBattle = '';
          a.bladeRace = '';
          a.bladeRush = '';
        }
        localStorage.setItem('stormblade.accounts.v1', JSON.stringify(accounts));
      }
    } catch {
      /* ignore */
    }
    localStorage.setItem(SEASON_FLAG, '1');
  }
} catch {
  /* ignore */
}

/**
 * SPLIT MIGRATION — halls/outlands historically shared the battle key
 * (keyFor fell through to HS_KEY_BATTLE), so their rows lived mixed into the
 * battle board. Move ONLY rows explicitly tagged 'halls'/'outlands' into
 * their new keys. Untagged or battle-tagged rows STAY in the battle key: a
 * legacy save may already have re-tagged them, and guessing wrong would
 * rewrite a player's battle board. Conservative by design — nothing is
 * discarded, nothing is reinterpreted. Runs once per device.
 */
const SPLIT_FLAG = 'stormblade.hs.v4.split-ho';
try {
  if (!localStorage.getItem(SPLIT_FLAG)) {
    const raw = localStorage.getItem(HS_KEY_BATTLE);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const stay: unknown[] = [];
        const moved: Record<'halls' | 'outlands', unknown[]> = { halls: [], outlands: [] };
        for (const s of list) {
          const m = s && typeof s === 'object' ? (s as { mode?: unknown }).mode : undefined;
          if (m === 'halls' || m === 'outlands') moved[m].push(s);
          else stay.push(s);
        }
        localStorage.setItem(HS_KEY_BATTLE, JSON.stringify(stay));
        for (const m of ['halls', 'outlands'] as const) {
          if (!moved[m].length) continue;
          let merged: unknown[] = moved[m];
          try {
            const prevRaw = localStorage.getItem(keyFor(m));
            const prev = prevRaw ? JSON.parse(prevRaw) : [];
            if (Array.isArray(prev)) merged = [...merged, ...prev];
          } catch {
            /* keep moved rows only */
          }
          // best-score-per-name (same rule as mergeBoards), no display cap —
          // loadScores slices to the board size when rendering
          merged.sort((a, b) => {
            const sa = a && typeof a === 'object' ? Number((a as { score?: unknown }).score) || 0 : 0;
            const sb = b && typeof b === 'object' ? Number((b as { score?: unknown }).score) || 0 : 0;
            return sb - sa;
          });
          const seen = new Set<string>();
          const out: unknown[] = [];
          for (const s of merged) {
            if (!s || typeof s !== 'object' || typeof (s as { score?: unknown }).score !== 'number') continue;
            const k = String((s as { name?: unknown }).name || 'Wanderer').toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(s);
          }
          localStorage.setItem(keyFor(m), JSON.stringify(out));
        }
      }
    }
    localStorage.setItem(SPLIT_FLAG, '1');
  }
} catch {
  /* ignore */
}

export function loadScores(mode: GameMode = 'battle'): HighScore[] {
  try {
    const raw = localStorage.getItem(keyFor(mode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => s && typeof s.score === 'number')
      .map((s) => ({ ...s, name: s.name || 'Wanderer', mode }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  } catch {
    return [];
  }
}

/**
 * Merge score boards: only each player's BEST score is kept
 * (deduplicated by name), sorted, capped at 8.
 */
export function mergeBoards(a: HighScore[], b: HighScore[]): HighScore[] {
  const all = [...a, ...b]
    .filter((s) => s && typeof s.score === 'number')
    .sort((x, y) => y.score - x.score);
  const seen = new Set<string>();
  const out: HighScore[] = [];
  for (const s of all) {
    const k = (s.name || 'Wanderer').toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...s, name: s.name || 'Wanderer' });
    if (out.length >= 8) break;
  }
  return out;
}

export function persistScores(list: HighScore[], mode: GameMode = 'battle') {
  try {
    localStorage.setItem(keyFor(mode), JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function saveScore(entry: HighScore, mode: GameMode = 'battle'): { list: HighScore[]; rank: number } {
  const list = mergeBoards(loadScores(mode), [entry]);
  persistScores(list, mode);
  const rank = list.findIndex((s) => s === entry);
  return { list, rank };
}

// Number grouping (1,234) is stable for a given integer, so the rendered
// string is cached — toLocaleString is one of the hottest calls in the HUD.
// en-US is explicit (the previous behavior) so output is byte-identical in
// English and Persian UI. Bounded: the map is cleared before it can grow
// without limit; keys are integers, so a clear never yields a stale value.
const scoreFmtCache = new Map<number, string>();
export const formatScore = (n: number) => {
  const k = Math.floor(n);
  let s = scoreFmtCache.get(k);
  if (s === undefined) {
    if (scoreFmtCache.size >= 4096) scoreFmtCache.clear();
    s = k.toLocaleString('en-US');
    scoreFmtCache.set(k, s);
  }
  return s;
};
