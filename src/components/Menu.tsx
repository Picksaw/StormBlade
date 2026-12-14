import { useState, type ReactNode } from 'react';
import { clamp, formatScore, type HighScore } from '../game/core';
import { STR, type Lang } from '../game/i18n';
import { challengeById, type ChallengeId, type DailyState } from '../game/daily';
import { BladeBadge, Btn, CoinIcon, GemIcon, IconBtn, LangBtn, ScoreTable } from './Ui';
import { BoltDivider, StormBackdrop, StormInsignia } from './Brand';

/* ------------------------------------------------------------ mode icons */

/** Distinct silhouette per mode so they read instantly. */
function ModeIcon({ id, className = 'h-5 w-5' }: { id: string; className?: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (id === 'battle') {
    // crossed swords
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M3.5 3.5 14 14M20.5 3.5 10 14" />
        <path d="M2.6 19.2 6 15.8l2.2 2.2-3.4 3.4a1.55 1.55 0 0 1-2.2-2.2z" />
        <path d="M21.4 19.2 18 15.8l-2.2 2.2 3.4 3.4a1.55 1.55 0 0 0 2.2-2.2z" />
      </svg>
    );
  }
  if (id === 'race') {
    // downward chevrons = oncoming lanes
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M5 4h14M5 20h14" />
        <path d="m7.5 9 4.5 4 4.5-4" />
        <path d="m7.5 14 4.5 4 4.5-4" opacity=".55" />
      </svg>
    );
  }
  if (id === 'rush') {
    // axe cleaving a block
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M14.5 3.5a6.5 6.5 0 0 1 0 8c1.9-.7 3.6-.7 5 0a8.5 8.5 0 0 0 0-8c-1.4.8-3.1.8-5 0z" />
        <path d="M13 10 4.2 18.8a1.7 1.7 0 0 0 2.4 2.4L15.4 12.4" />
      </svg>
    );
  }
  if (id === 'halls') {
    // horned skull — the boss gauntlet
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M5.2 4.5c.9 1.6 1.2 3 1.2 4.2M18.8 4.5c-.9 1.6-1.2 3-1.2 4.2" />
        <path d="M6.5 9.3a5.5 5.5 0 1 1 11 0c0 2.4-1.4 4-2.6 4.9l-.9 3.3h-4l-.9-3.3C7.9 13.3 6.5 11.7 6.5 9.3z" />
        <path d="M9.6 10.2h.01M14.4 10.2h.01" strokeWidth="2.4" />
        <path d="M10.4 17.5l.8-1.6M13.6 17.5l-.8-1.6" />
      </svg>
    );
  }
  if (id === 'outlands') {
    // compass rose = the open world
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="m14.8 9.2-1.7 4.3-4.3 1.7 1.7-4.3z" />
      </svg>
    );
  }
  // word: letter tiles
  return (
    <svg viewBox="0 0 24 24" className={className} {...p}>
      <rect x="2.5" y="6" width="8" height="8" rx="1.4" />
      <rect x="13.5" y="6" width="8" height="8" rx="1.4" />
      <path d="M5.4 11.4h2.2M6.5 8.9v2.5M16.4 8.9v4.2M16.4 8.9h1.6a1.2 1.2 0 0 1 0 2.4h-1.6" />
      <path d="M4 18.5h16" opacity=".5" />
    </svg>
  );
}

/* ------------------------------------------------------------------ atoms */

/** Thin section heading with an electric hairline — used across panels. */
function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline gap-3">
      <h3 className="sb2-eyebrow shrink-0">{children}</h3>
      {right ? <span className="shrink-0">{right}</span> : null}
      <div className="h-px flex-1 bg-gradient-to-r from-cyan-400/30 to-transparent" />
    </div>
  );
}

function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`sb2-panel ${className}`}>{children}</div>;
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="mx-0.5 inline-flex min-w-[24px] items-center justify-center rounded border border-cyan-300/25 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-100">
      {children}
    </kbd>
  );
}

/* ------------------------------------------------------------ guide modal */

export function GuideScreen({
  onClose,
  lang,
  isTouch,
}: {
  onClose: () => void;
  lang: Lang;
  isTouch: boolean;
}) {
  const t = STR[lang];
  const row = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 py-2 last:border-0">
      <span className="text-[11px] text-slate-400">{label}</span>
      <span className="text-end text-[11px] font-medium text-slate-200">{value}</span>
    </div>
  );

  const modes: [string, string][] = [
    [t.modeBattle, t.strategy],
    [t.modeRace, t.raceStrategy],
    [t.modeRush, t.rushStrategy],
    [t.modeWord, t.wordStrategy],
  ];

  const orbs: [string, string, string][] = [
    [t.mightLabel, '#ff8a3d', '×1.5 damage'],
    ['THUNDER', '#79f2ff', 'Chain lightning'],
    ['SURGE', '#ffd166', 'Instant Overcharge'],
    [t.triLabel, '#52e3ff', 'Throw 3 blades'],
    [t.freezeLabel, '#a0f0ff', 'Freeze everything'],
    [t.score2xLabel, '#ffae52', 'Double score'],
    [t.hud_blink_free, '#79f2ff', 'No blink cooldown'],
    [t.hud_speed_boost, '#6dffb0', '+35% move speed'],
    [t.hud_slow_mo, '#c9a6ff', 'Obstacles at 50%'],
    [t.hud_hyper_speed, '#ff4d6d', 'Faster, 2.5× score'],
    [t.hud_ghost_pass, '#f0a0ff', 'Phase through all'],
    [t.hud_magnet, '#b6ff5c', 'Attract orbs'],
    [t.hud_shield, '#7af5ff', 'Absorb one hit'],
  ];

  return (
    <div className="overlay-scroll sb2-scrim fixed inset-0 z-[60] overflow-y-auto" data-uiblock>
      <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
        <div className="sb2-enter mb-5 flex items-start justify-between gap-4 border-b border-cyan-400/15 pb-4">
          <div className="flex items-center gap-3">
            <StormInsignia className="h-9 w-9 shrink-0" glow={false} />
            <div>
              <h2 className="text-xl font-bold tracking-[0.12em] text-slate-100">{t.guideTitle}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{t.guideSub}</p>
            </div>
          </div>
          <IconBtn onClick={onClose} label="close">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </IconBtn>
        </div>

        <Panel className="sb2-enter sb2-enter-2 mb-4 p-4">
          <SectionTitle>{t.guideCore}</SectionTitle>
          <p className="text-[12px] leading-relaxed text-slate-300">{t.guideCoreBody}</p>
        </Panel>

        <Panel className="sb2-enter sb2-enter-2 mb-4 p-4">
          <SectionTitle>{t.guideControls}</SectionTitle>
          {isTouch ? (
            <>
              {row(t.move, t.moveTouch)}
              {row(t.throwBlinkLabel, t.throwBlinkTouch)}
              {row(t.slashLabel, t.slashTouch)}
            </>
          ) : (
            <>
              {row(
                t.move,
                <>
                  <Key>W</Key>
                  <Key>A</Key>
                  <Key>S</Key>
                  <Key>D</Key>
                </>,
              )}
              {row(
                t.throwBlinkLabel,
                <>
                  <Key>Space</Key> / <Key>LMB</Key>
                </>,
              )}
              {row(
                t.slashLabel,
                <>
                  <Key>J</Key> / <Key>RMB</Key>
                </>,
              )}
              {row(
                t.pauseLabel,
                <>
                  <Key>Esc</Key>
                </>,
              )}
              {row(
                t.restart,
                <>
                  <Key>R</Key>
                </>,
              )}
              {row(
                t.sound,
                <>
                  <Key>M</Key>
                </>,
              )}
            </>
          )}
        </Panel>

        <Panel className="sb2-enter sb2-enter-3 mb-4 p-4">
          <SectionTitle>{t.guideModes}</SectionTitle>
          <div className="space-y-3">
            {modes.map(([name, desc]) => (
              <div key={name} className="border-s-2 border-cyan-400/30 ps-3">
                <div className="text-[11px] font-semibold tracking-wide text-slate-200">{name}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{desc}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="sb2-enter sb2-enter-3 mb-4 p-4">
          <SectionTitle>{t.guideOrbs}</SectionTitle>
          <div className="grid grid-cols-1 gap-x-5 gap-y-1.5 sm:grid-cols-2">
            {orbs.map(([name, color, desc]) => (
              <div key={name} className="flex items-center gap-2.5 py-1">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}66` }} />
                <span className="text-[11px] font-medium text-slate-200">{name}</span>
                <span className="ms-auto text-[10px] text-slate-500">{desc}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="sb2-enter sb2-enter-4 mb-5 p-4">
          <SectionTitle>{t.guideEcon}</SectionTitle>
          <p className="text-[12px] leading-relaxed text-slate-300">{t.guideEconBody}</p>
        </Panel>

        <Btn onClick={onClose} className="w-full">
          {t.guideClose}
        </Btn>
        <div className="mt-6 text-center text-[9px] tracking-[0.35em] text-slate-600">PICKSAW STUDIO</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- main menu */

export function StartScreen({
  onStart,
  onArmory,
  onGuide,
  mode,
  onMode,
  scores,
  isTouch,
  coins,
  gems,
  daily,
  onDaily,
  dailyReady,
  name,
  nameLocked,
  onName,
  lang,
  onLang,
  account,
  onAuth,
  onLogout,
}: {
  onStart: () => void;
  onArmory: () => void;
  onGuide: () => void;
  mode: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands';
  onMode: (m: 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands') => void;
  scores: HighScore[];
  isTouch: boolean;
  coins: number;
  gems: number;
  daily: DailyState;
  onDaily: () => void;
  dailyReady: number;
  name: string;
  nameLocked: boolean;
  onName: (n: string) => void;
  lang: Lang;
  onLang: () => void;
  account: string | null;
  onAuth: () => void;
  onLogout: () => void;
}) {
  const t = STR[lang];
  const dict = t as unknown as Record<string, string>;
  const [editName, setEditName] = useState(false);

  const modes = [
    { id: 'battle', label: t.modeBattle, accent: '#79f2ff' },
    { id: 'race', label: t.modeRace, accent: '#a97bff' },
    { id: 'rush', label: t.modeRush, accent: '#ffd166' },
    { id: 'word', label: t.modeWord, accent: '#6dffb0' },
    { id: 'halls', label: t.modeHalls, accent: '#ff5522' },
    { id: 'outlands', label: t.modeOutlands, accent: '#f472b6' },
  ] as const;

  const active = modes.find((m) => m.id === mode)!;
  const myRank = account ? scores.findIndex((s) => s.name.toLowerCase() === account.toLowerCase()) : -1;
  const myRow = myRank >= 0 ? scores[myRank] : null;
  const doneToday = daily.picks.filter((id) => (daily.progress[id] ?? 0) >= challengeById(id).target).length;

  const desc =
    mode === 'outlands'
      ? t.outlandsStrategy
      : mode === 'halls'
        ? t.hallsStrategy
        : mode === 'word'
          ? t.wordStrategy
          : mode === 'rush'
            ? t.rushStrategy
            : mode === 'race'
              ? t.raceStrategy
              : t.strategy;

  return (
    /* The menu IS the full screen. A living neon-storm canvas sits under
       a controlled dark wash so the interface stays perfectly readable. */
    <div className="overlay-scroll fixed inset-0 z-50 overflow-y-auto bg-[#04060f]" data-uiblock>
      {/* living arena backdrop */}
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <StormBackdrop className="absolute inset-0 h-full w-full" />
        {/* readability wash — light pools + vignette over the canvas */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 60% at 20% 8%, rgba(34,165,204,0.10) 0%, transparent 55%),' +
              'radial-gradient(ellipse 60% 50% at 88% 16%, rgba(169,123,255,0.10) 0%, transparent 58%),' +
              'radial-gradient(ellipse 95% 80% at 50% 115%, rgba(4,8,18,0.92) 0%, transparent 65%),' +
              'linear-gradient(180deg, rgba(4,6,15,0.42) 0%, rgba(4,6,15,0.66) 55%, rgba(4,6,15,0.88) 100%)',
          }}
        />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[92rem] px-4 py-5 sm:px-7 sm:py-7">
        {/* ── masthead ─────────────────────────────────────────── */}
        <header className="sb2-enter mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-cyan-400/12 pb-4">
          <div className="flex items-center gap-3.5">
            <StormInsignia className="h-11 w-11 drop-shadow-[0_0_14px_rgba(121,242,255,0.35)]" />
            <div>
              <h1
                className="sb2-flicker bg-gradient-to-r from-cyan-100 via-cyan-300 to-violet-300 bg-clip-text text-xl leading-none font-extrabold tracking-[0.24em] text-transparent sm:text-2xl"
                style={{ filter: 'drop-shadow(0 0 12px rgba(121,242,255,0.25))' }}
              >
                STORMBLADE
              </h1>
              <p className="mt-1.5 text-[9px] tracking-[0.42em] text-slate-500">PICKSAW STUDIO</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* wallet */}
            <span className="sb2-chip !border-amber-300/30 !bg-amber-300/10 !px-3 !py-1.5 !text-[0.8125rem] !text-amber-200">
              <CoinIcon className="h-4 w-4" />
              <span className="tabnum">{formatScore(coins)}</span>
            </span>
            <span className="sb2-chip !border-cyan-300/30 !bg-cyan-300/10 !px-3 !py-1.5 !text-[0.8125rem] !text-cyan-100">
              <GemIcon className="h-4 w-4" />
              <span className="tabnum">{formatScore(gems)}</span>
            </span>
            <LangBtn lang={lang} onLang={onLang} />
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onGuide();
              }}
              className="sb2-btn sb2-btn-quiet pointer-events-auto !px-3.5 !py-2 !text-[0.6875rem]"
            >
              {t.guideBtn}
            </button>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)_21rem] xl:grid-cols-[20.5rem_minmax(0,1fr)_23rem]">
          {/* ── LEFT: daily challenges ─────────────────────────── */}
          <Panel className="sb2-enter sb2-enter-2 order-2 p-4 lg:order-1 lg:self-start">
            <SectionTitle
              right={
                <span className="tabnum text-[10px] font-bold text-cyan-200/70">
                  {doneToday}/{daily.picks.length}
                </span>
              }
            >
              {t.dailyProgress}
            </SectionTitle>

            <div className="space-y-2.5">
              {daily.picks.map((id: ChallengeId) => {
                const c = challengeById(id);
                const prog = Math.min(daily.progress[id] ?? 0, c.target);
                const done = prog >= c.target;
                const claimed = !!daily.claimed[id];
                const k = clamp(prog / c.target, 0, 1);
                return (
                  <div key={id} className={claimed ? 'opacity-40' : ''}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10.5px] leading-snug text-slate-300">{dict[c.key] || c.key}</span>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-cyan-300">
                        <GemIcon className="h-3 w-3" />
                        {c.gems}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="sb2-bar h-1 flex-1">
                        <i
                          className={done ? 'bg-emerald-400' : 'bg-gradient-to-r from-cyan-400 to-cyan-200'}
                          style={{ width: `${k * 100}%` }}
                        />
                      </div>
                      <span className="tabnum w-14 text-end text-[9px] font-semibold text-slate-500">
                        {formatScore(prog)}/{formatScore(c.target)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onDaily();
              }}
              className={`sb2-btn pointer-events-auto mt-4 w-full !py-2.5 !text-[0.6875rem] ${
                dailyReady > 0 ? 'sb2-btn-primary' : 'sb2-btn-ghost'
              }`}
            >
              {dailyReady > 0 ? `${t.dailyClaim} (${dailyReady})` : t.dailyBtn}
            </button>
          </Panel>

          {/* ── CENTRE: identity + modes + play ────────────────── */}
          <div className="order-1 space-y-4 lg:order-2">
            {/* operator strip */}
            <Panel className="sb2-enter sb2-enter-2 sb2-corner overflow-hidden">
              <div className="flex items-stretch">
                <div
                  className="w-1.5 shrink-0"
                  style={{ background: account ? '#34d399' : '#4cc9f0', boxShadow: '0 0 12px rgba(76,201,240,0.5)' }}
                  aria-hidden
                />
                <div className="flex flex-1 flex-wrap items-center gap-4 p-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-cyan-400/30 bg-slate-900/80 shadow-[inset_0_0_14px_rgba(121,242,255,0.12)]">
                    <span className="text-lg font-bold text-cyan-100">
                      {(account || name || 'G').charAt(0).toUpperCase()}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="sb2-eyebrow !text-[8.5px]">{t.playerCard}</div>
                    {account || nameLocked || !editName ? (
                      <div className="flex items-center gap-2">
                        <span className="truncate text-base font-bold text-slate-100">
                          {account || name || t.unrankedLabel}
                        </span>
                        {!account && !nameLocked && (
                          <button
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setEditName(true);
                            }}
                            className="pointer-events-auto text-[10px] text-slate-500 underline underline-offset-2 hover:text-cyan-300"
                          >
                            edit
                          </button>
                        )}
                      </div>
                    ) : (
                      <input
                        autoFocus
                        value={name}
                        maxLength={14}
                        onChange={(e) => onName(e.target.value.replace(/[<>]/g, ''))}
                        onBlur={() => setEditName(false)}
                        onKeyDown={(e) => e.key === 'Enter' && setEditName(false)}
                        className="sb2-input w-40 !py-1 font-semibold"
                      />
                    )}
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {account ? (
                        myRow ? (
                          <>
                            {t.rankLabel} #{myRank + 1} · {formatScore(myRow.score)}
                          </>
                        ) : (
                          t.noRankYet
                        )
                      ) : (
                        t.boardGuestNote
                      )}
                    </div>
                  </div>

                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      account ? onLogout() : onAuth();
                    }}
                    className={`sb2-btn pointer-events-auto !px-4 !py-2 !text-[0.6875rem] ${
                      account ? 'sb2-btn-quiet' : 'sb2-btn-primary'
                    }`}
                  >
                    {account ? t.authLogout : t.authSignIn}
                  </button>
                </div>
              </div>
            </Panel>

            {/* mode selector */}
            <Panel className="sb2-enter sb2-enter-3 p-4">
              <SectionTitle>{t.selectMode}</SectionTitle>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {modes.map((m) => {
                  const on = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      data-on={on}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        onMode(m.id);
                      }}
                      style={{ ['--sb2-accent' as string]: m.accent }}
                      className="sb2-mode pointer-events-auto"
                    >
                      <ModeIcon id={m.id} className="h-6 w-6" />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* selected-mode description — accent follows the mode */}
              <p
                className="sb2-rise mt-3 border-s-2 ps-3 text-[11.5px] leading-relaxed text-slate-400"
                key={mode}
                style={{ borderColor: active.accent }}
              >
                <span className="mb-1 block text-[10px] font-bold tracking-[0.18em] uppercase" style={{ color: active.accent }}>
                  {active.label}
                </span>
                {desc}
              </p>
            </Panel>

            {/* actions */}
            <div className="sb2-enter sb2-enter-4 grid grid-cols-[1fr_auto] gap-2.5">
              <button
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onStart();
                }}
                style={{ background: `linear-gradient(180deg, ${active.accent}, color-mix(in srgb, ${active.accent} 68%, #04121f))` }}
                className="sb2-btn sb2-play pointer-events-auto !rounded-xl !px-6 !py-4 !text-[0.9375rem] !font-extrabold !tracking-[0.18em] text-slate-950 shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
              >
                <ModeIcon id={active.id} className="h-5 w-5" />
                {t.playBtn} — {active.label}
              </button>
              <button
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onArmory();
                }}
                className="sb2-btn sb2-btn-quiet pointer-events-auto !px-6"
              >
                {t.armoryBtn}
              </button>
            </div>
            {!isTouch && (
              <p className="text-center text-[10px] tracking-[0.3em] text-slate-600">{t.pressSpace}</p>
            )}
          </div>

          {/* ── RIGHT: hall of storms ──────────────────────────── */}
          <Panel className="sb2-enter sb2-enter-3 order-3 overflow-hidden lg:self-start">
            <div className="border-b border-cyan-400/12 bg-white/[0.03] px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="sb2-eyebrow !text-[0.6875rem] !text-slate-200">{t.hall}</h3>
                <span
                  className="sb2-chip !text-[9px]"
                  style={{ color: active.accent, borderColor: `${active.accent}55`, background: `${active.accent}14` }}
                >
                  <ModeIcon id={active.id} className="h-3.5 w-3.5" />
                  {active.label}
                </span>
              </div>
            </div>

            {/* podium */}
            {scores.length > 0 && (
              <div className="flex items-end justify-center gap-2 border-b border-white/5 px-4 py-4">
                {[1, 0, 2].map((idx) => {
                  const s = scores[idx];
                  if (!s) return <div key={idx} className="w-1/3" />;
                  const h = idx === 0 ? 'h-14' : idx === 1 ? 'h-10' : 'h-8';
                  const medal = idx === 0 ? '#fbbf24' : idx === 1 ? '#cbd5e1' : '#d97706';
                  return (
                    <div key={idx} className="flex w-1/3 flex-col items-center">
                      <div className="max-w-full truncate text-[10px] font-bold text-slate-200">{s.name}</div>
                      {s.blade && <BladeBadge id={s.blade} />}
                      <div className="tabnum text-[10px] text-slate-500">{formatScore(s.score)}</div>
                      <div
                        className={`mt-1.5 flex ${h} w-full items-start justify-center rounded-t border-t-2 bg-white/[0.04] pt-1`}
                        style={{ borderColor: medal, background: `linear-gradient(180deg, ${medal}22, transparent)` }}
                      >
                        <span className="text-xs font-black" style={{ color: medal }}>
                          {idx + 1}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-3">
              {scores.length > 3 ? (
                <ScoreTable
                  scores={scores.slice(3, 10)}
                  rankOffset={3}
                  noLegends={t.emptyBoard}
                  showBlade={mode !== 'word'}
                  wordMode={mode === 'word'}
                  lang={lang}
                />
              ) : scores.length === 0 ? (
                <p className="py-6 text-center text-[11px] text-slate-500">{t.emptyBoard}</p>
              ) : null}

              {/* your standing */}
              <div className="mt-3 flex items-center justify-between rounded-lg border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-2">
                <span className="sb2-eyebrow !text-[8.5px]">{t.youLabel}</span>
                {myRow ? (
                  <span className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-cyan-200">#{myRank + 1}</span>
                    <span className="tabnum text-xs font-black text-slate-100">{formatScore(myRow.score)}</span>
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500">{account ? t.noRankYet : t.unrankedLabel}</span>
                )}
              </div>
            </div>
          </Panel>
        </div>

        {/* ── footer ───────────────────────────────────────────── */}
        <footer className="mt-8 flex flex-col items-center gap-2.5 pb-2">
          <BoltDivider className="h-2 w-56 opacity-70" />
          <div className="text-center text-[9px] tracking-[0.4em] text-slate-600">PICKSAW STUDIO</div>
        </footer>
      </div>
    </div>
  );
}
