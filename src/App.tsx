import { useCallback, useEffect, useRef, useState } from 'react';
import { Game, type GameState, type Hud } from './game/engine';
import { Renderer } from './game/render';
import { Input } from './game/input';
import { music, sfx } from './game/audio';
import { clamp, loadScores, mergeBoards, persistScores, saveScore, type HighScore } from './game/core';
import { isTelegram, tgBackButton, tgInit, tgLoadScores, tgSaveScores, tgUserName } from './game/telegram';
import { altGemCostOf, coinCostOf, gemPriceOf, heroById, mapById, swordById, swordPowerOf, HERO_SKINS, SWORD_SKINS, MAP_SKINS } from './game/skins';
import {
  coinsForScore,
  loadAccountSnapshot,
  loadGuestProfile,
  loadProfile,
  mergeAccountState,
  mergeProfile,
  pullCloudProfile,
  pushGlobalScore,
  resolveName,
  saveAccountSnapshot,
  saveGuestProfile,
  saveProfileEverywhere,
  saveServerSnapshot,
  type Profile,
} from './game/meta';
import {
  ArmoryScreen,
  AuthScreen,
  ChestOverlay,
  DailyScreen,
  GameOverScreen,
  HudLayer,
  PauseScreen,
  SettingsScreen,
  OutlandsVictory,
} from './components/Ui';
import { GuideScreen, StartScreen } from './components/Menu';
import { IntroReveal, introShouldPlay } from './components/IntroReveal';
import {
  applyRun,
  canClaim,
  challengeById,
  loadDaily,
  saveDaily,
  type ChallengeId,
  type DailyState,
} from './game/daily';
import {
  accountBoard,
  currentAccount,
  detectPlatform,
  fetchOnlineBoard,
  flushPendingSubmissions,
  isOnline,
  loginAccount,
  logout as authLogout,
  mergeAccounts,
  newRunId,
  pullCloudAccounts,
  recordRun,
  registerAccount,
  submitOnlineScore,
  syncProfileUp,
} from './game/auth';

/* ── user settings: persisted, every field wired to something real ── */
export type UserSettings = {
  uiScale: number;      // rem scale for the whole UI (0.85 – 1.5)
  masterVol: number;    // sfx master gain multiplier
  musicVol: number;     // music bus gain multiplier
  sfxVol: number;       // sound-effects bus gain multiplier
  shake: boolean;       // engine screen shake
  reduceMotion: boolean; // DOM animations off + thinned game FX
  reduceFx: boolean; // quartered decorative particles (graphics option)
  fxGlow: boolean;     // additive glow halos (projectiles, motes, boss aura)
  fxFlash: boolean;    // enemy hit-flashes + screen hurt flash
  gfxPreset: string;   // graphics preset: smooth | balanced | crispy | custom
  minimap: boolean;     // outlands minimap
  camSmooth: number;    // 0 = hard-follow camera, 1 = eased teleports
  audioSystem: 'classic' | 'experimental'; // classic = the shipped engine (default)
  musicStyle: 'hiphop' | 'jazz' | 'metal' | 'phonk'; // genre preference mixed over the lofi base
  /** Advanced Audio: per-cue switches — absent cue = on (score ships off). */
  cues?: Record<string, boolean>;
};
const SETTINGS_KEY = 'stormblade.settings.v1';
const MODE_KEY = 'stormblade.mode.v1';
/** Server-board cache freshness: within this window a refresh is paint-only
 *  (no duplicate startup/auth/mode-switch fetches). Stale rows are shown
 *  labelled 'syncing' while they revalidate — never claimed as current. */
const BOARD_TTL_MS = 20_000;
const DEFAULT_SETTINGS: UserSettings = {
  uiScale: 1,
  masterVol: 1,
  musicVol: 1,
  sfxVol: 1,
  shake: true,
  reduceMotion: false,
  reduceFx: false,
  fxGlow: true,
  fxFlash: true,
  gfxPreset: 'crispy',
  minimap: true,
  camSmooth: 0.5,
  audioSystem: 'classic',
  musicStyle: 'hiphop',
  cues: { score: false },
};
function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      uiScale: clamp(Number(parsed.uiScale ?? 1), 0.85, 1.5),
      masterVol: clamp(Number(parsed.masterVol ?? 1), 0, 1),
      musicVol: clamp(Number(parsed.musicVol ?? 1), 0, 1),
      sfxVol: clamp(Number(parsed.sfxVol ?? 1), 0, 1),
      shake: parsed.shake !== false,
      reduceMotion: parsed.reduceMotion === true,
      reduceFx: parsed.reduceFx === true,
      fxGlow: parsed.fxGlow !== false,
      fxFlash: parsed.fxFlash !== false,
      gfxPreset:
        parsed.gfxPreset === 'smooth' || parsed.gfxPreset === 'balanced' || parsed.gfxPreset === 'custom'
          ? parsed.gfxPreset
          : 'crispy',
      minimap: parsed.minimap !== false,
      camSmooth: clamp(Number(parsed.camSmooth ?? 0.5), 0, 1),
      audioSystem: parsed.audioSystem === 'experimental' ? 'experimental' : 'classic',
      musicStyle:
        parsed.musicStyle === 'jazz' || parsed.musicStyle === 'metal' || parsed.musicStyle === 'phonk'
          ? parsed.musicStyle
          : 'hiphop',
      cues: { score: false, ...(parsed.cues && typeof parsed.cues === 'object' ? parsed.cues : {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

const EMPTY_HUD: Hud = {
  mode: 'battle',
  score: 0,
  wave: 1,
  hp: 5,
  maxHp: 5,
  combo: 0,
  mult: 1,
  kills: 0,
  charge: 0,
  overcharge: 0,
  might: 0,
  tri: 0,
  freeze: 0,
  score2x: 0,
  blinkFree: 0,
  speedBoost: 0,
  slowMo: 0,
  hyperSpeed: 0,
  ghostPass: 0,
  magnet: 0,
  shieldOrb: 0,
  swordOut: false,
};

type RunResult = {
  mode: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands';
  score: number;
  wave: number;
  kills: number;
  bestCombo: number;
  rank: number;
  coinsEarned: number;
  coinsTotal: number;
  sector?: number;
  dodged?: number;
  broken?: number;
};

export default function App() {
  const shellRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const inputRef = useRef<Input | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const phaseRef = useRef<GameState>('menu');
  const overAtRef = useRef(0);
  const overTimerRef = useRef(0);
  const qualityRef = useRef(2);
  const applyResizeRef = useRef<(() => void) | null>(null);
  /** HUD push throttle: discrete changes go through instantly, smooth fields refresh at 10 Hz */
  const hudQuickRef = useRef('');
  const hudAtRef = useRef(0);
  /** Per-mode server-board cache {rows, at} — independent per mode so an
   *  out-of-order response for one mode can never evict another's data
   *  (the old single-slot cache let a late Battle reply clobber Halls). */
  const boardCacheRef = useRef<Record<string, { rows: HighScore[]; at: number } | null>>({});
  /** One in-flight board request per mode — overlapping refreshes share it. */
  const boardInFlightRef = useRef<Record<string, boolean>>({});
  /** Monotonic sequence per mode — only the latest request may write/paint. */
  const boardSeqRef = useRef<Record<string, number>>({});
  /** Provenance of the rows currently painted — shown in the board header so
   *  local/cached data is never mistaken for a confirmed server response. */
  const [boardStatus, setBoardStatus] = useState<'syncing' | 'online' | 'local' | 'offline'>('local');

  const profileRef = useRef<Profile>(loadProfile());

  const [phase, setPhaseState] = useState<GameState>('menu');
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [scores, setScores] = useState<HighScore[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [muted, setMuted] = useState(false);
  /* Phase 3: Android Capacitor builds get the compact combat HUD (detected
     once — platform never changes at runtime; browser/desktop unaffected). */
  const [androidHud] = useState(() => detectPlatform() === 'android');
  const [settings, setSettings] = useState<UserSettings>(() => {
    const s = loadSettings();
    // apply scale/motion synchronously so the very first paint is correct
    document.documentElement.style.setProperty('--sb-ui-scale', String(s.uiScale));
    document.documentElement.classList.toggle('sb-reduce', s.reduceMotion);
    document.documentElement.classList.toggle('sb-ui-lg', s.uiScale >= 1.15);
    return s;
  });
  /* Startup intro: the brand reveal is a session-scoped overlay above the
     fully-mounted shell — boot, saves and the canvas all run underneath it,
     so video playback can never delay game initialization. It auto-continues
     on `ended`, skips on click/tap or any key, and is dismissed immediately
     on playback failure. */
  const [intro, setIntro] = useState(() => introShouldPlay(settings.reduceMotion));
  const finishIntro = useCallback(() => {
    setIntro(false);
    music.start('menu'); // the menu theme was held back while the reveal ran
  }, []);
  const [showSettings, setShowSettings] = useState(false);
  const [outlandsWin, setOutlandsWin] = useState<{ gems: number; coins: number; item: string | null } | null>(null);
  const applyVolRef = useRef<() => void>(() => {});
  const settingsRef = useRef<UserSettings>(settings);
  /* Latest-value ref, synced during render (same pattern as applyVolRef
     below): the settings→audio effect reads this ref, and the sync effect
     that used to refresh it runs AFTER that effect in the same commit and
     doesn't list the volume fields in its deps — so slider changes reached
     the audio engine with mount-time values only (volumes were a no-op). */
  settingsRef.current = settings;
  const [isTouch, setIsTouch] = useState(false);
  const [profile, setProfile] = useState<Profile>(profileRef.current);
  const [showArmory, setShowArmory] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [showDaily, setShowDaily] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const guideOpenRef = useRef(false);
  const [daily, setDaily] = useState<DailyState>(() => loadDaily());
  const dailyOpenRef = useRef(false);
  const [account, setAccount] = useState<string | null>(null);
  const [gameMode, setGameMode] = useState<'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands'>(() => {
    // the menu shows the selected mode's board — remember it across reloads
    // so a reopened page lands on the same hall you were last looking at
    try {
      const m = localStorage.getItem(MODE_KEY);
      if (m === 'race' || m === 'rush' || m === 'word' || m === 'halls' || m === 'outlands') return m;
    } catch { /* private mode */ }
    return 'battle';
  });
  // Synchronous mirror of gameMode for async callers (leaderboard fetch
  // .then handlers, boot/auth/telegram callbacks). A response for mode X may
  // only repaint the visible board while X is still the selected mode —
  // otherwise an older battle response landing after halls overwrites it.
  const gameModeRef = useRef(gameMode);
  useEffect(() => {
    gameModeRef.current = gameMode;
  }, [gameMode]);
  const armoryRef = useRef(false);
  const accountRef = useRef<string | null>(null);
  const authOpenRef = useRef(false);
  // bumped when the (async-loaded) Telegram SDK arrives so Telegram-only UI
  // — locked callsign, touch hints — flips on without a manual refresh
  const [, setTgSdkTick] = useState(0);
  // actual network availability — tracked live, independent of whether an
  // API URL is compiled into the build
  const [netOnline, setNetOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);

  if (!gameRef.current) gameRef.current = new Game();
  // QA handle (same spirit as __sbAudio): lets the live smoke drive the sim directly
  (window as unknown as { __sbGame?: Game; __sbInput?: Input }).__sbGame = gameRef.current;
  (window as unknown as { __sbInput?: Input | null }).__sbInput = inputRef.current;
  if (!inputRef.current) inputRef.current = new Input();

  const setPhase = useCallback((p: GameState) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const syncTimer = useRef(0);
  const updateProfile = useCallback((fn: (p: Profile) => Profile) => {
    const np = fn(profileRef.current);
    profileRef.current = np;
    saveProfileEverywhere(np);
    setProfile(np);
    if (accountRef.current) {
      // debounce-push coins / purchases / equipped gear to the account
      window.clearTimeout(syncTimer.current);
      syncTimer.current = window.setTimeout(() => void syncProfileUp(profileRef.current), 600);
    } else {
      // playing as guest — keep the device snapshot in step
      saveGuestProfile(np);
    }
  }, []);

  const setArmory = useCallback((v: boolean) => {
    armoryRef.current = v;
    setShowArmory(v);
  }, []);

  const toggleLang = useCallback(() => {
    sfx.ui();
    updateProfile((p) => ({ ...p, lang: p.lang === 'fa' ? 'en' : 'fa' }));
  }, [updateProfile]);

  /** Displayed board = registered accounts + this device's runs + any global rows.
   *
   *  Refresh contract (leaderboard stabilization):
   *  1. The UI never waits on the network — cached server rows (or the local
   *     board) paint synchronously on every call.
   *  2. One request per mode at a time (dedup) + a monotonic sequence per
   *     mode so only the latest response may write or paint — an older reply
   *     finishing after a switch can never overwrite newer data, and Battle
   *     rows can never leak into Halls/Outlands.
   *  3. Freshness: within BOARD_TTL_MS a refresh is paint-only — goMenu,
   *     rapid mode switches and auth callbacks fire no redundant fetches.
   *  4. Honesty: 'online' only when painted rows came from a confirmed
   *     server response for this mode; 'syncing' while one is in flight;
   *     'local' = device data (server empty/unreachable-but-untried);
   *     'offline' = fetch failed, rows on screen may be old. */
  const refreshScores = useCallback((local: HighScore[], mode: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands' = 'battle', force = false) => {
    const accounts = accountBoard(mode) as HighScore[];
    // Local board (this device's runs + on-device accounts) — always
    // available, kept completely separate from the global server board.
    const deviceBoard = mergeBoards(accounts, local);
    // Only the CURRENTLY selected mode may paint the visible board. Calls for
    // other modes still run below — they just warm that mode's own cache.
    const active = gameModeRef.current === mode;
    const cached = boardCacheRef.current[mode] || null;
    const fresh = !!cached && Date.now() - cached.at < BOARD_TTL_MS;
    const inFlight = !!boardInFlightRef.current[mode];
    const needFetch = force || !cached || !fresh;

    // Offline build: the local board is the only board.
    if (!isOnline()) {
      if (active) { setScores(deviceBoard); setBoardStatus('local'); }
      return;
    }

    // ── Paint immediately. Server rows win when we have them (fresh or
    // stale — stale is flagged 'syncing', never claimed as current), else
    // the local board. Never block rendering on the fetch below.
    if (active) {
      if (cached && cached.rows.length > 0) {
        setScores(cached.rows);
        setBoardStatus(needFetch || inFlight ? 'syncing' : 'online');
      } else {
        setScores(deviceBoard);
        setBoardStatus(needFetch || inFlight ? 'syncing' : 'local');
      }
    }

    // Only the ACTIVE mode fetches (startup must not warm modes nobody is
    // looking at; `force` is the post-submit path). Dedup: overlapping calls
    // for the same mode share the in-flight request instead of stacking.
    if (!needFetch || !(active || force) || inFlight) return;

    const seq = (boardSeqRef.current[mode] = (boardSeqRef.current[mode] || 0) + 1);
    boardInFlightRef.current[mode] = true;
    void fetchOnlineBoard(mode)
      .then((rows) => {
        const latest = boardSeqRef.current[mode] === seq;
        (window as unknown as { __sbBoardLast?: unknown }).__sbBoardLast = {
          mode, seq, latest, rows: rows === null ? 'null' : rows.length, at: Date.now(),
        };
        if (rows) {
          const online: HighScore[] = rows
            .filter((r) => r && typeof r.score === 'number')
            .map((r) => ({
              name: r.name || 'Wanderer',
              score: r.score,
              wave: r.wave || 0,
              kills: (r as { kills?: number }).kills || 0,
              date: 0,
              mode,
              blade: r.blade,
              platform: (r as { platform?: HighScore['platform'] }).platform,
            }));
          if (latest) boardCacheRef.current[mode] = { rows: online, at: Date.now() };
          if (latest && gameModeRef.current === mode) {
            if (online.length > 0) { setScores(online); setBoardStatus('online'); }
            else {
              // Server reachable but empty for this mode — re-paint through
              // the normal path so account rows that arrived while the
              // request was in flight are included (cache is fresh now, so
              // this cannot trigger another fetch).
              refreshScores(local, mode);
            }
          }
        } else if (latest && gameModeRef.current === mode) {
          // Fetch failed: rows already on screen stay (best we have) but the
          // chip stops claiming they are current.
          setBoardStatus('offline');
        }
      })
      .catch((e) => {
        (window as unknown as { __sbBoardLast?: unknown }).__sbBoardLast = { mode, seq, err: String(e), at: Date.now() };
        if (boardSeqRef.current[mode] === seq && gameModeRef.current === mode) setBoardStatus('offline');
      })
      .finally(() => {
        boardInFlightRef.current[mode] = false;
      });
  }, []);

  const openAuth = useCallback(() => {
    sfx.ui();
    inputRef.current?.clear();
    authOpenRef.current = true;
    setShowAuth(true);
  }, []);

  const closeAuth = useCallback(() => {
    inputRef.current?.clear();
    authOpenRef.current = false;
    setShowAuth(false);
  }, []);

  const doLogin = useCallback(
    async (u: string, p: string) => {
      const res = await loginAccount(u, p);
      if (!res.ok) return res.error;
      // Signing in must NEVER carry the guest wallet into the account.
      // Stash the device profile (or, when switching accounts, the outgoing
      // account's progress), then load THIS ACCOUNT's own progress.
      if (accountRef.current) saveAccountSnapshot(accountRef.current, profileRef.current);
      else saveGuestProfile(profileRef.current);
      accountRef.current = res.account.user;
      setAccount(res.account.display);

      const sp = res.profile as Partial<Profile> | null | undefined;
      // keep a recoverable copy of exactly what the server returned, then
      // merge it with this device's signed-in snapshot (which may be newer —
      // see mergeAccountState for the conflict rules).
      if (sp) saveServerSnapshot(res.account.user, sp);
      const snapshot = loadAccountSnapshot(res.account.user);
      updateProfile((prev) => {
        // language is a device preference, not account progress
        const next = mergeAccountState(sp, snapshot, prev.lang, res.account.display);
        void syncProfileUp(next);
        return next;
      });
      // sign-in proved connectivity and refreshed the token — replay any
      // runs that were queued while we were offline
      void flushPendingSubmissions();
      sfx.heal();
      closeAuth();
      refreshScores(loadScores(gameMode), gameMode);
      return null;
    },
    [closeAuth, refreshScores, gameMode, updateProfile],
  );

  const doRegister = useCallback(
    async (u: string, p: string) => {
      const res = await registerAccount(u, p);
      if (!res.ok) return res.error;
      // the guest wallet stays behind — but if a previous account was
      // active on this device, preserve its progress before switching
      if (accountRef.current) saveAccountSnapshot(accountRef.current, profileRef.current);
      else saveGuestProfile(profileRef.current);
      accountRef.current = res.account.user;
      setAccount(res.account.display);
      // A re-registered name may still have a recoverable local snapshot —
      // merge it instead of discarding. A genuinely new name has no snapshot
      // and starts fresh, exactly as before.
      const snapshot = loadAccountSnapshot(res.account.user);
      updateProfile((prev) => {
        const next = mergeAccountState(null, snapshot, prev.lang, res.account.display);
        void syncProfileUp(next);
        return next;
      });
      void flushPendingSubmissions();
      sfx.overcharge();
      closeAuth();
      refreshScores(loadScores(gameMode), gameMode);
      return null;
    },
    [closeAuth, refreshScores, gameMode, updateProfile],
  );

  /* ------------------------------------------------------ daily challenges */
  const openDaily = useCallback(() => {
    sfx.ui();
    inputRef.current?.clear();
    setDaily(loadDaily()); // re-check the date in case it rolled over
    dailyOpenRef.current = true;
    setShowDaily(true);
  }, []);

  const closeDaily = useCallback(() => {
    inputRef.current?.clear();
    dailyOpenRef.current = false;
    setShowDaily(false);
  }, []);

  const claimDaily = useCallback(
    (id: ChallengeId) => {
      setDaily((prev) => {
        if (!canClaim(prev, id)) return prev;
        const next: DailyState = { ...prev, claimed: { ...prev.claimed, [id]: true } };
        saveDaily(next);
        const reward = challengeById(id).gems;
        updateProfile((p) => ({ ...p, gems: (p.gems || 0) + reward }));
        sfx.gem();
        return next;
      });
    },
    [updateProfile],
  );

  const dailyReady = daily.picks.filter((id) => canClaim(daily, id)).length;

  /* ------------------------------------------------------ connectivity */
  useEffect(() => {
    const on = () => {
      setNetOnline(true);
      // reconnecting — replay any runs that were saved while offline
      void flushPendingSubmissions();
    };
    const off = () => setNetOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    // also try once at boot in case connectivity was restored earlier
    void flushPendingSubmissions();
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const doLogout = useCallback(() => {
    sfx.ui();
    if (accountRef.current) {
      // Preserve the account's final progress BEFORE the guest wallet takes
      // over the active profile. If the final push below fails (offline),
      // the next sign-in recovers this snapshot instead of losing progress.
      saveAccountSnapshot(accountRef.current, profileRef.current);
      // make sure the account keeps its final state before we detach
      void syncProfileUp(profileRef.current);
    }
    authLogout();
    accountRef.current = null;
    setAccount(null);
    // hand the device its own wallet back — account coins do NOT come along
    const guest = loadGuestProfile();
    profileRef.current = guest;
    saveProfileEverywhere(guest);
    setProfile(guest);
    refreshScores(loadScores(gameMode), gameMode);
  }, [refreshScores, gameMode]);

  /* ------------------------------------------------------------- boot */
  useEffect(() => {
    setScores(loadScores(gameMode));
    // restore an existing signed-in account
    const acc = currentAccount();
    if (acc) {
      accountRef.current = acc.user;
      setAccount(acc.display);
    }
    void pullCloudAccounts().then((raw) => {
      mergeAccounts(raw);
      const a = currentAccount();
      if (a) {
        accountRef.current = a.user;
        setAccount(a.display);
      }
      refreshScores(loadScores(gameMode), gameMode);
    });
    const touch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || isTelegram();
    setIsTouch(touch);
    if (inputRef.current) inputRef.current.isTouch = touch;

    // Telegram Mini App: expand, track stable viewport, merge cloud profile + scores
    tgInit((h) => {
      if (shellRef.current) shellRef.current.style.height = `${h}px`;
    });
    void pullCloudProfile().then((raw) => {
      const merged = mergeProfile(profileRef.current, raw, tgUserName());
      profileRef.current = merged;
      saveProfileEverywhere(merged);
      setProfile(merged);
    });
    void tgLoadScores().then((raw) => {
      if (!raw) return;
      try {
        const cloud = JSON.parse(raw);
        if (!Array.isArray(cloud)) return;
        const asScores: HighScore[] = cloud
          .filter((s: HighScore) => s && typeof s.score === 'number')
          .map((s: HighScore) => ({ ...s, name: s.name || 'Wanderer' }));
        const merged = mergeBoards(loadScores(), asScores);
        persistScores(merged);
        tgSaveScores(JSON.stringify(merged));
        refreshScores(merged);
      } catch {
        /* ignore corrupt payload */
      }
    });
    // Startup leaderboard refresh — ONE request for the active mode, shared
    // by every later auth/telegram callback through the dedup+TTL contract
    // above. (The old chain fired fetchGlobalScores() on the root path plus
    // a separate /board fetch per callback: duplicate requests and two
    // competing sources for the same board.) The local board has already
    // been painted by the initial setScores — this fetch only upgrades it.
    refreshScores(loadScores(gameMode), gameMode);
    // Regression-suite hook: drop the server-board cache so the next refresh
    // re-fetches — simulates cache ageing without waiting out the TTL.
    (window as unknown as { __sbInvalidateBoard?: () => void }).__sbInvalidateBoard = () => {
      boardCacheRef.current = {};
    };
    // Introspection for the regression suite: mode, in-flight flags, cache ages.
    (window as unknown as { __sbBoardDebug?: () => unknown }).__sbBoardDebug = () => ({
      mode: gameModeRef.current,
      inFlight: { ...boardInFlightRef.current },
      cache: Object.fromEntries(
        Object.entries(boardCacheRef.current).map(([k, v]) => [k, v ? { rows: v.rows.length, ageMs: Date.now() - v.at } : null]),
      ),
      seq: { ...boardSeqRef.current },
      last: (window as unknown as { __sbBoardLast?: unknown }).__sbBoardLast ?? null,
      httpStatus: (window as unknown as { __sbBoardHttpStatus?: unknown }).__sbBoardHttpStatus ?? null,
      err: (window as unknown as { __sbBoardErr?: unknown }).__sbBoardErr ?? null,
    });
    // The Telegram SDK loads asynchronously so it can never block boot —
    // re-render once it arrives to apply isTelegram()-dependent UI.
    const onTgSdk = () => setTgSdkTick((n) => n + 1);
    window.addEventListener('telegram-sdk-ready', onTgSdk);
    return () => window.removeEventListener('telegram-sdk-ready', onTgSdk);
  }, [refreshScores]);

  /* ------------------------------------------------------------- actions */
  const startGame = useCallback(() => {
    sfx.init();
    sfx.ui();
    music.start(gameMode);
    const g = gameRef.current!;
    window.clearTimeout(overTimerRef.current);
    inputRef.current!.clear();
    armoryRef.current = false;
    authOpenRef.current = false;
    dailyOpenRef.current = false;
    guideOpenRef.current = false;
    setShowArmory(false);
    setShowAuth(false);
    setShowDaily(false);
    setShowGuide(false);
    setHud(EMPTY_HUD);
    g.mode = gameMode;
    g.reset();
    setResult(null);
    setPhase('playing');
  }, [setPhase, gameMode]);

  const goMenu = useCallback(() => {
    sfx.ui();
    music.start('menu');
    const g = gameRef.current!;
    g.reset();
    g.state = 'menu';
    g.px = g.W / 2;
    g.py = g.H / 2;
    inputRef.current!.clear();
    setPhase('menu');
    refreshScores(loadScores(gameMode), gameMode);
  }, [setPhase, refreshScores, gameMode]);

  const switchMode = useCallback(
    (m: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands') => {
      sfx.ui();
      setGameMode(m);
      // sync the mirror NOW: refreshScores below must pass its active-mode
      // guard for this click (the useEffect mirror runs only after render)
      gameModeRef.current = m;
      try { localStorage.setItem(MODE_KEY, m); } catch { /* private mode */ }
      gameRef.current!.mode = m;
      refreshScores(loadScores(m), m);
    },
    [refreshScores],
  );

  const togglePause = useCallback(() => {
    const g = gameRef.current!;
    if (phaseRef.current === 'playing') {
      g.state = 'paused';
      inputRef.current!.clear();
      setPhase('paused');
      sfx.ui();
      music.setPaused(true);
    } else if (phaseRef.current === 'paused') {
      g.state = 'playing';
      inputRef.current!.clear();
      setPhase('playing');
      sfx.ui();
      music.setPaused(false);
    }
  }, [setPhase]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      sfx.setMuted(!m);
      music.setMuted(!m);
      return !m;
    });
  }, []);

  /* settings → real effects ------------------------------------------- */
  const applyVolumes = useCallback(() => {
    const st = settingsRef.current;
    sfx.setLevels(st.masterVol, st.sfxVol, muted);
    music.setLevels(st.masterVol, st.musicVol, muted);
  }, [muted]);
  applyVolRef.current = applyVolumes;

  useEffect(() => {
    applyVolumes();
  }, [applyVolumes, settings.masterVol, settings.musicVol, settings.sfxVol]);

  // classic stays the default; experimental is opt-in per the settings screen
  useEffect(() => {
    music.setExperimental(settings.audioSystem === 'experimental');
  }, [settings.audioSystem]);

  // musical preference — hip-hop / jazz / metal over the shared lofi base
  useEffect(() => {
    music.setStyle(settings.musicStyle);
    sfx.setStyle(settings.musicStyle);
  }, [settings.musicStyle]);

  // Advanced Audio cue switches — a muted cue silences both the musical sting
  // and its classic sfx twin (score ships off, everything else on)
  useEffect(() => {
    const cues = settings.cues ?? { score: false };
    const off = Object.entries(cues)
      .filter(([, on]) => !on)
      .map(([k]) => k);
    sfx.setCues(off);
    music.setCues(off);
  }, [settings.cues]);

  // the main menu carries its own theme from the moment the page wakes —
  // unless the startup intro owns this launch, in which case finishIntro()
  // starts it the moment the reveal ends (never both, never overlapping)
  useEffect(() => {
    if (intro) return;
    music.start('menu');
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
    const root = document.documentElement;
    root.style.setProperty('--sb-ui-scale', String(settings.uiScale));
    root.classList.toggle('sb-reduce', settings.reduceMotion);
    root.classList.toggle('sb-ui-lg', settings.uiScale >= 1.15);
    if (gameRef.current) {
      gameRef.current.shakeEnabled = settings.shake;
      gameRef.current.reducedFx = settings.reduceMotion;
      gameRef.current.lowFx = settings.reduceFx;
      gameRef.current.glowFx = settings.fxGlow;
      gameRef.current.flashFx = settings.fxFlash;
      // Smooth = every pixel counts: cap the backing-store dpr (2 → 1 is a
      // 4× fill-rate cut on phones), Balanced sits in between.
      const gfxCap = settings.gfxPreset === 'smooth' ? 1 : settings.gfxPreset === 'balanced' ? 1.5 : 2;
      if (qualityRef.current !== gfxCap) {
        qualityRef.current = gfxCap;
        applyResizeRef.current?.();
      }
      gameRef.current.camSmooth = settings.camSmooth;
    }
  }, [settings.uiScale, settings.reduceMotion, settings.reduceFx, settings.fxGlow, settings.fxFlash, settings.gfxPreset, settings.shake, settings.camSmooth]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* private mode — keep in-memory only */
      }
      document.documentElement.classList.toggle('sb-reduce', next.reduceMotion);
      document.documentElement.style.setProperty('--sb-ui-scale', String(next.uiScale));
      document.documentElement.classList.toggle('sb-ui-lg', next.uiScale >= 1.15);
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch {
      /* ignore */
    }
    document.documentElement.style.setProperty('--sb-ui-scale', String(DEFAULT_SETTINGS.uiScale));
    document.documentElement.classList.toggle('sb-reduce', DEFAULT_SETTINGS.reduceMotion);
    document.documentElement.classList.toggle('sb-ui-lg', DEFAULT_SETTINGS.uiScale >= 1.15);
    setSettings({ ...DEFAULT_SETTINGS });
  }, []);

  const buySkin = useCallback(
    (kind: 'hero' | 'sword' | 'map', id: string, withGems = false) => {
      inputRef.current?.clear();
      const p = profileRef.current;
      const list = kind === 'hero' ? [...p.ownedHeroes] : kind === 'sword' ? [...p.ownedSwords] : [...p.ownedMaps];
      if (list.includes(id)) return;

      const own = (spend: Partial<Profile>) => {
        list.push(id);
        updateProfile((prev) => ({
          ...prev,
          ...spend,
          ownedHeroes: kind === 'hero' ? list : prev.ownedHeroes,
          ownedSwords: kind === 'sword' ? list : prev.ownedSwords,
          ownedMaps: kind === 'map' ? list : prev.ownedMaps,
          hero: kind === 'hero' ? id : prev.hero,
          sword: kind === 'sword' ? id : prev.sword,
          map: kind === 'map' ? id : prev.map,
        }));
      };

      // 1. gem-exclusive end-game items
      const exclusive = gemPriceOf(id);
      if (exclusive > 0) {
        if ((p.gems || 0) < exclusive) return;
        sfx.gem();
        own({ gems: (p.gems || 0) - exclusive });
        return;
      }

      // maps keep their original coin price; blades/heroes use the new curve
      const coinPrice = kind === 'map' ? mapById(id).cost : coinCostOf(id);

      // 2. paying with gems
      if (withGems) {
        const alt = altGemCostOf(id) || Math.max(50, Math.round(coinPrice / 45 / 5) * 5);
        if ((p.gems || 0) < alt) return;
        sfx.gem();
        own({ gems: (p.gems || 0) - alt });
        return;
      }

      // 3. paying with coins
      if (p.coins < coinPrice) return;
      sfx.pickup();
      own({ coins: p.coins - coinPrice });
    },
    [updateProfile],
  );

  const equipSkin = useCallback(
    (kind: 'hero' | 'sword' | 'map', id: string) => {
      inputRef.current?.clear();
      const p = profileRef.current;
      const owned = kind === 'hero' ? p.ownedHeroes : kind === 'sword' ? p.ownedSwords : p.ownedMaps;
      if (!owned.includes(id)) return;
      sfx.ui();
      updateProfile((prev) => ({
        ...prev,
        hero: kind === 'hero' ? id : prev.hero,
        sword: kind === 'sword' ? id : prev.sword,
        map: kind === 'map' ? id : prev.map,
      }));
    },
    [updateProfile],
  );

  /* ------------------------------------------------------------ main loop */
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const game = gameRef.current!;
    const input = inputRef.current!;
    const renderer = new Renderer(canvas);
    rendererRef.current = renderer;
    renderer.heroSkin = heroById(profileRef.current.hero);
    renderer.swordSkin = swordById(profileRef.current.sword);
    renderer.mapSkin = mapById(profileRef.current.map);
    renderer.lang = profileRef.current.lang;
    game.lang = profileRef.current.lang;
    game.dustColor = renderer.heroSkin.dust;
    const bootHero = heroById(profileRef.current.hero);
    game.swordPower = swordPowerOf(profileRef.current.sword);
    game.armor = bootHero.armor;
    game.extraHp = bootHero.extraHp;
    game.speedMult = bootHero.speedMult;

    game.onMapChange = (ms) => renderer.setMap(ms);
    game.onCombo = (lvl) => {
      if (!music.action('combo', lvl)) sfx.combo(lvl);
    };
    game.onBladeChange = () => {
      /* blade visuals read straight from game.rushBlade each frame */
    };
    // Outlands campaign conquered (map-15 god fallen) — pay out and celebrate
    game.onOutlandsWin = () => {
      const GEMS = 75;
      const COINS = 3000;
      const p = profileRef.current;
      // the ascension box: one random unowned item from the whole collection
      const candidates: { kind: 'hero' | 'sword' | 'map'; id: string; label: string }[] = [];
      for (const h of HERO_SKINS) if (!p.ownedHeroes.includes(h.id)) candidates.push({ kind: 'hero', id: h.id, label: h.name });
      for (const b of SWORD_SKINS) if (!p.ownedSwords.includes(b.id)) candidates.push({ kind: 'sword', id: b.id, label: b.name });
      for (const m of MAP_SKINS) if (!p.ownedMaps.includes(m.id)) candidates.push({ kind: 'map', id: m.id, label: m.name });
      const reward = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
      updateProfile((prev) => ({
        ...prev,
        coins: prev.coins + COINS,
        gems: (prev.gems || 0) + GEMS + (reward ? 0 : 250),
        ownedHeroes: reward?.kind === 'hero' ? [...prev.ownedHeroes, reward.id] : prev.ownedHeroes,
        ownedSwords: reward?.kind === 'sword' ? [...prev.ownedSwords, reward.id] : prev.ownedSwords,
        ownedMaps: reward?.kind === 'map' ? [...prev.ownedMaps, reward.id] : prev.ownedMaps,
      }));
      setOutlandsWin({ gems: GEMS + (reward ? 0 : 250), coins: COINS, item: reward?.label ?? null });
    };
    game.onHud = (h) => {
      // Outlands chest blades override the equipped skin for the run only
      rendererRef.current && (rendererRef.current.swordSkin = swordById(h.bladeId ?? profileRef.current.sword));
      // React commits at 60 Hz were the phone CPU hog: push discrete changes
      // (hp/score/kills/chest/portal/god bar…) immediately and refresh the
      // smooth stuff (clock, bars, minimap blips, timers) at 10 Hz.
      const quick = `${h.mode}|${h.hp}|${h.maxHp}|${h.score}|${h.wave}|${h.kills}|${h.credits}|${h.mult}|${h.charge}|${h.overcharge}|${h.streak}|${h.gems}|${h.phase}|${h.target}|${h.typed}|${h.wordsDone}|${h.wordsFailed}|${h.sector}|${h.dodged}|${h.storm}|${h.bladeId}|${h.chest ? `c${h.chest.kind}${h.chest.tier ?? 0}` : 'c-'}|${h.portalBar ? `${h.portalBar.open ? 1 : 0}${h.portalBar.boss ? 1 : 0}${h.portalBar.started ? 1 : 0}` : 'p-'}|${h.portalPrompt ?? ''}|${h.godBar ? `${h.godBar.rage ? 1 : 0}${h.godBar.form}` : 'g-'}`;
      const now = performance.now();
      if (quick !== hudQuickRef.current || now - hudAtRef.current >= 100) {
        hudQuickRef.current = quick;
        hudAtRef.current = now;
        setHud(h);
      }
    };
    game.onGameOver = (score, wave, kills) => {
      overAtRef.current = performance.now();
      const earned = coinsForScore(score);
      updateProfile((p) => ({ ...p, coins: p.coins + earned }));
      const total = profileRef.current.coins;
      const name = resolveName(profileRef.current);
      const mode = game.mode;
      let sector = game.sector;
      const dodged = game.obstaclesDodged;
      const broken = mode === 'word' ? game.wordsDone : game.obstaclesBroken;
      if (mode === 'word') sector = game.wordPhase;
      // which blade finished the run — shown on the leaderboard
      const bladeId = mode === 'rush' ? game.rushBlade.id : profileRef.current.sword;
      // persist the run onto the signed-in account so it lands on the board
      // (halls keeps its board device-local — never fold it into bestBattle)
      if (accountRef.current && mode !== 'halls' && mode !== 'outlands') recordRun(accountRef.current, mode, score, wave, mode === 'rush' ? broken : sector, bladeId);
      const entry: HighScore = {
        name,
        score,
        // in Lexicon we reuse wave/kills as solved/failed word counts
        wave: mode === 'word' ? game.wordsDone : wave,
        kills: mode === 'word' ? game.wordsFailed : kills,
        date: Date.now(),
        mode,
        blade: bladeId,
        platform: detectPlatform(),
      };
      const { list, rank } = saveScore(entry, mode);
      const bestCombo = game.bestCombo;
      // fold this run into today's challenge progress
      setDaily((prev) => {
        const next = applyRun(prev, {
          mode,
          score,
          kills,
          wave,
          bestCombo: game.bestCombo,
          combos: game.combosHit,
          gems: game.gemsCollected,
          sector: game.sector,
          broken,
          wordsDone: game.wordsDone,
          phase: game.wordPhase,
          bossKills: game.bossKills,
          minutes: Math.floor(game.runT / 60),
        });
        saveDaily(next);
        return next;
      });
      // banked gems picked up during the run
      if (game.gemsCollected > 0) {
        updateProfile((p) => ({ ...p, gems: (p.gems || 0) + game.gemsCollected }));
      }

      // push to the shared online board so every player competes together —
      // the unique runId lets the offline queue replay it without duplicates.
      // Halls of Bosses + Outlands submit too: the worker MODES whitelist
      // now carries both, so they land on their own boards (never battle).
      {
        const runId = newRunId();
        void submitOnlineScore(
          mode,
          score,
          mode === 'word' ? game.wordsDone : mode === 'rush' ? broken : mode === 'race' ? sector : wave,
          bladeId,
          mode === 'word' ? game.wordsFailed : kills,
          runId,
        );
        void pushGlobalScore({ name, score, wave, mode });
      }
      // let the death explosion breathe before the panel drops in
      window.clearTimeout(overTimerRef.current);
      overTimerRef.current = window.setTimeout(() => {
        // A run just finished — force a fetch so the new row (which the
        // submit above pushed) is picked up even inside the cache TTL.
        refreshScores(list, mode, true);
        setResult({ mode, score, wave, kills, bestCombo, rank, coinsEarned: earned, coinsTotal: total, sector, dodged, broken });
        setPhase('over');
      }, 850);
      tgSaveScores(JSON.stringify(list), mode);
      music.stop();
    };

    input.onPause = () => {
      if (phaseRef.current === 'playing' || phaseRef.current === 'paused') togglePause();
    };
    input.onAnyInput = () => sfx.init();
    input.attach(wrap);

    const applyResize = () => {
      const cssW = Math.max(320, wrap.clientWidth);
      const cssH = Math.max(360, wrap.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, qualityRef.current);
      const scale = clamp(Math.hypot(cssW, cssH) / 1150, 0.62, 1.4);
      renderer.resize(cssW, cssH, scale, dpr);
      game.resize(cssW / scale, cssH / scale);
      input.resize(cssW, cssH, scale);
    };
    applyResize();
    applyResizeRef.current = applyResize;

    const ro = new ResizeObserver(() => applyResize());
    ro.observe(wrap);
    window.addEventListener('orientationchange', applyResize);

    const onVis = () => {
      if (document.hidden && phaseRef.current === 'playing') togglePause();
    };
    const onBlur = () => {
      if (phaseRef.current === 'playing') togglePause();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);

    const STEP = 1 / 60;
    let acc = 0;
    let last = performance.now();
    let raf = 0;
    let slow = 0;
    let downgraded = false;
    let lastPaintedPhase = phaseRef.current;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.25) dt = 0.25;

      // adaptive quality: drop resolution if we're consistently behind
      if (!downgraded) {
        if (dt > 0.026) slow++;
        else slow = Math.max(0, slow - 1);
        if (slow > 90) {
          downgraded = true;
          qualityRef.current = 1;
          applyResize();
        }
      }

      input.sample();
      const phase = phaseRef.current;
      let stepped = false;
      let dirty = false;

      if (phase === 'playing' && game.state === 'playing') {
        if (game.hitStop > 0) {
          game.hitStop -= dt;
        } else {
          // consume both primary sources in one shot so Space+LMB
          // can't double-fire blink on successive frames
          const pri = input.consumePrimary();
          const sec = input.consumeSecondary();
          if (pri) { game.blink(); dirty = true; }
          if (sec) { game.slash(); dirty = true; }
          if (input.consumePortal()) { game.tryPortalInteract(); dirty = true; }
          input.setPortalVisible(!!game.portalPrompt);
          acc += dt * game.timeScale;
          let iter = 0;
          while (acc >= STEP && iter < 5) {
            game.update(STEP, input);
            stepped = true;
            acc -= STEP;
            iter++;
            if (game.hitStop > 0) break;
          }
          if (acc > STEP * 5) acc = 0;
        }
      } else {
        acc = 0;
        game.update(Math.min(dt, STEP * 2), input);
        if (phase === 'menu' && input.consumePrimary()) {
          // On the menu, ONLY keyboard shortcuts (Space/Enter) start the game.
          // The canvas is hidden during the menu phase so all real pointer events
          // come from the React menu UI, which calls startGame() directly.
          // This branch therefore only fires for keyboard users.
          if (!armoryRef.current && !authOpenRef.current && !dailyOpenRef.current && !guideOpenRef.current) startGame();
        } else if (phase === 'over' && now - overAtRef.current > 1500 && input.consumePrimary()) {
          startGame();
        } else {
          input.consumePrimary();
          input.consumeSecondary();
        }
      }

      // keep the adaptive score scheduled + reactive to combat state
      music.update();
      if (phaseRef.current === 'playing') {
        const tension =
          game.mode === 'race' ? game.raceRamp() : clamp((game.wave - 1) / 20 + (game.hp <= 2 ? 0.3 : 0), 0, 1);
        music.setIntensity(tension);
        music.setDanger(game.hp <= 2);
      }

      // paint only when the world changed: the menu canvas is hidden (and
      // never needs paint), and on 120 Hz screens the sim still steps at
      // 60 Hz — skipping the unchanged half frames halves render cost.
      const phaseNow = phaseRef.current;
      const phaseChanged = phaseNow !== lastPaintedPhase;
      lastPaintedPhase = phaseNow;
      if (phaseNow !== 'menu' && (phaseNow !== 'playing' || stepped || dirty || phaseChanged)) {
        renderer.draw(game, input, phaseNow === 'playing' ? 1 : 0);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(overTimerRef.current);
      ro.disconnect();
      window.removeEventListener('orientationchange', applyResize);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      input.detach();
      game.onHud = undefined;
      game.onGameOver = undefined;
    };
  }, [setPhase, startGame, togglePause, updateProfile, refreshScores]);

  /* ------------------------------------------- cosmetics & language apply */
  useEffect(() => {
    const r = rendererRef.current;
    const g = gameRef.current;
    if (r && g) {
      r.heroSkin = heroById(profile.hero);
      r.swordSkin = swordById(profile.sword);
      r.setMap(mapById(profile.map));
      r.lang = profile.lang;
      g.lang = profile.lang;
      g.mapSkin = mapById(profile.map);
      g.dustColor = r.heroSkin.dust;
      g.swordPower = swordPowerOf(profile.sword);
      // BUGFIX: armor was applied but extraHp/speedMult never were, so the
      // "+N HP" and "% SPD" stats on hero cards did literally nothing.
      const hero = heroById(profile.hero);
      g.armor = hero.armor;
      g.extraHp = hero.extraHp;
      g.speedMult = hero.speedMult;
    }
  }, [profile.hero, profile.sword, profile.map, profile.lang]);

  /* ------------------------------------------------------ keyboard extras */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (intro) return; // the startup intro owns input until it is dismissed
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (k === 'r' && (phaseRef.current === 'over' || phaseRef.current === 'paused')) {
        e.preventDefault();
        startGame();
      }
      if (k === 'enter' && !armoryRef.current && !authOpenRef.current && !dailyOpenRef.current) {
        if (phaseRef.current === 'menu' || phaseRef.current === 'over') {
          e.preventDefault();
          startGame();
        }
      }
      if (k === 'm') toggleMute();
      if (k === 'e' && phaseRef.current === 'playing') {
        e.preventDefault();
        gameRef.current?.tryPortalInteract();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [startGame, toggleMute, intro]);

  /* Telegram hardware/software Back button pauses the run */
  useEffect(() => {
    tgBackButton(phase === 'playing', togglePause);
  }, [phase, togglePause]);

  const displayName = resolveName(profile);
  const lang = profile.lang;

  return (
    <div
      ref={shellRef}
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#05060f]"
    >
      {/* Canvas layer — hidden while on the menu so the game arena never shows through */}
      <div
        ref={wrapRef}
        className={`no-touch absolute inset-0 h-full w-full overflow-hidden transition-opacity duration-300 ${phase === 'menu' ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      >
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 h-full w-full ${phase === 'playing' && !isTouch ? 'cursor-crosshair' : ''}`}
        />

        {phase === 'playing' && (
          <HudLayer
            hud={hud}
            coins={profile.coins}
            lang={lang}
            armor={hud.mode === 'outlands' ? 0 : heroById(profile.hero).armor}
            compact={androidHud}
            onPause={togglePause}
            muted={muted}
            onMute={toggleMute}
            showMinimap={settings.minimap}
          />
        )}

        {phase === 'playing' && hud.chest && (
          <ChestOverlay chest={hud.chest} lang={lang} onPick={(i) => gameRef.current?.chooseChest(i)} />
        )}

        {phase === 'paused' && (
          <PauseScreen
            onResume={togglePause}
            onRestart={startGame}
            onQuit={goMenu}
            muted={muted}
            onMute={toggleMute}
            lang={lang}
            onLang={toggleLang}
            onSettings={() => setShowSettings(true)}
          />
        )}

        {phase === 'over' && result && (
          <GameOverScreen
            score={result.score}
            wave={result.wave}
            kills={result.kills}
            bestCombo={result.bestCombo}
            rank={result.rank}
            scores={scores}
            coinsEarned={result.coinsEarned}
            coinsTotal={result.coinsTotal}
            onRestart={startGame}
            onQuit={goMenu}
            onRevive={() => {
              const g = gameRef.current!;
              const cost = g.reviveCost();
              if (cost > 0 && profile.coins >= cost) {
                updateProfile((p) => ({ ...p, coins: p.coins - cost }));
                g.revive();
                setPhase('playing');
                setResult(null);
                music.start();
    // lofi ramps to a fixed level on start — re-apply the user's music volume after it settles
    window.setTimeout(() => applyVolRef.current(), 1800);
              }
            }}
            reviveCost={gameRef.current?.reviveCost() ?? 0}
            canRevive={gameRef.current?.canRevive ?? false}
            playerCoins={profile.coins}
            isTouch={isTouch}
            lang={lang}
            mode={result.mode}
            sector={result.sector}
            dodged={result.mode === 'rush' || result.mode === 'word' ? result.broken : result.dodged}
          />
        )}

        {showArmory && phase === 'menu' && (
          <ArmoryScreen
            profile={profile}
            onClose={() => {
              inputRef.current?.clear();
              setArmory(false);
            }}
            onBuy={buySkin}
            onEquip={equipSkin}
            lang={lang}
          />
        )}
      </div>

      {/* Main menu — fullscreen under the modals */}
      {phase === 'menu' && (
        <StartScreen
          onStart={startGame}
          onArmory={() => {
            sfx.ui();
            inputRef.current?.clear();
            setArmory(true);
          }}
          mode={gameMode}
          onMode={switchMode}
          scores={scores}
          boardStatus={boardStatus}
          isTouch={isTouch}
          coins={profile.coins}
          gems={profile.gems || 0}
          daily={daily}
          onDaily={openDaily}
          dailyReady={dailyReady}
          onGuide={() => {
            sfx.ui();
            inputRef.current?.clear();
            guideOpenRef.current = true;
            setShowGuide(true);
          }}
          name={displayName}
          nameLocked={isTelegram()}
          onName={(n) => updateProfile((p) => ({ ...p, name: n }))}
          lang={lang}
          onLang={toggleLang}
          onSettings={() => setShowSettings(true)}
          reduceMotion={settings.reduceMotion}
          account={account}
          onAuth={openAuth}
          onLogout={doLogout}
        />
      )}

      {/* Modals — fixed fullscreen above the menu (z-50). The inner components
          use `absolute inset-0` so wrapping them here gives them a proper
          positioned ancestor and the full viewport. */}
      {phase === 'menu' && (
        <>
          {showArmory && (
            <div className="fixed inset-0 z-[80] pointer-events-none">
              <div className="pointer-events-auto h-full w-full">
                <ArmoryScreen
                  profile={profile}
                  onClose={() => {
                    inputRef.current?.clear();
                    setArmory(false);
                  }}
                  onBuy={buySkin}
                  onEquip={equipSkin}
                  lang={lang}
                />
              </div>
            </div>
          )}

          {showAuth && (
            <div className="fixed inset-0 z-[80] pointer-events-none">
              <div className="pointer-events-auto h-full w-full">
                <AuthScreen
                  onClose={closeAuth}
                  onLogin={doLogin}
                  onRegister={doRegister}
                  lang={lang}
                  status={isOnline() ? (netOnline ? 'online' : 'no-network') : 'no-api'}
                />
              </div>
            </div>
          )}

          {showGuide && (
            <div className="fixed inset-0 z-[70] pointer-events-none">
              <div className="pointer-events-auto h-full w-full">
                <GuideScreen
                  onClose={() => {
                    inputRef.current?.clear();
                    guideOpenRef.current = false;
                    setShowGuide(false);
                  }}
                  lang={lang}
                  isTouch={isTouch}
                />
              </div>
            </div>
          )}

          {showDaily && (
            <div className="fixed inset-0 z-[80] pointer-events-none">
              <div className="pointer-events-auto h-full w-full">
                <DailyScreen
                  state={daily}
                  onClose={closeDaily}
                  onClaim={claimDaily}
                  lang={lang}
                  gems={profile.gems || 0}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* Outlands victory — the campaign's final reward screen */}
      {outlandsWin && (
        <OutlandsVictory
          win={outlandsWin}
          lang={lang}
          onContinue={() => {
            setOutlandsWin(null);
            goMenu();
          }}
        />
      )}

      {/* Settings — reachable from the menu gear and the pause menu */}
      {showSettings && (
        <SettingsScreen
          settings={settings}
          onChange={updateSettings}
          onReset={resetSettings}
          onClose={() => setShowSettings(false)}
          lang={lang}
        />
      )}

      {/* Startup brand reveal — above everything, session-scoped, skips on
          click/tap or any key, and unmounts itself on ended/error */}
      {intro && <IntroReveal onDone={finishIntro} />}
    </div>
  );
}
