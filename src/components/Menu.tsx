import { useState, type ReactNode } from 'react';
import { clamp, formatScore, type HighScore } from '../game/core';
import { STR, type Lang } from '../game/i18n';
import { challengeById, type ChallengeId, type DailyState } from '../game/daily';
import { BladeBadge, Btn, CoinIcon, GemIcon, IconBtn, LangBtn, PlatformIcon, ScoreTable } from './Ui';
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
  return <div className={`sb2-panel sb2-corner ${className}`}>{children}</div>;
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

/* ── illustrated mode-card scenes — deterministic per-mode SVG art ── */
function ModeArt({ id, accent }: { id: string; accent: string }) {
  const gid = `ma-${id}`;
  const line = { fill: 'none', stroke: accent, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg aria-hidden viewBox="0 0 320 176" preserveAspectRatio="xMidYMid slice" className="sb2-art h-full w-full">
      <defs>
        <radialGradient id={`${gid}-g`} cx="50%" cy="32%" r="85%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.32" />
          <stop offset="55%" stopColor={accent} stopOpacity="0.07" />
          <stop offset="100%" stopColor="#04060f" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="176" fill={`url(#${gid}-g)`} />
      {id === 'battle' && (
        <g {...line} strokeWidth="1.6" opacity="0.75">
          <ellipse cx="160" cy="118" rx="132" ry="42" opacity="0.5" />
          <ellipse cx="160" cy="118" rx="88" ry="28" opacity="0.35" />
          <path d="M138 96l44 44M182 96l-44 44" strokeWidth="2.4" />
          <rect x="58" y="104" width="10" height="10" transform="rotate(45 63 109)" fill={accent} opacity="0.8" />
          <rect x="250" y="118" width="8" height="8" transform="rotate(45 254 122)" fill={accent} opacity="0.7" />
          <rect x="216" y="84" width="7" height="7" transform="rotate(45 219 87)" fill={accent} opacity="0.6" />
          <rect x="92" y="80" width="7" height="7" transform="rotate(45 95 83)" fill={accent} opacity="0.6" />
        </g>
      )}
      {id === 'race' && (
        <g {...line} strokeWidth="1.7" opacity="0.8">
          <path d="M40 176 148 64M280 176 172 64" opacity="0.7" />
          <path d="M110 176 154 64M210 176 166 64" opacity="0.4" />
          <path d="M138 96l22 16 22-16M142 124l18 13 18-13" strokeWidth="2.2" />
          <path d="M24 44h60M236 34h60" opacity="0.5" />
          <path d="M24 56h40M256 46h40" opacity="0.3" />
        </g>
      )}
      {id === 'rush' && (
        <g {...line} strokeWidth="1.7" opacity="0.85">
          <path d="M64 152 236 38" strokeWidth="3" />
          <path d="M64 152l14-4-4-14" strokeWidth="2.4" />
          <path d="M96 150c40-16 76-44 104-84" opacity="0.5" />
          <path d="M120 158c46-18 86-52 116-98" opacity="0.3" />
          <circle cx="252" cy="44" r="3.5" fill={accent} stroke="none" />
          <circle cx="266" cy="66" r="2.4" fill={accent} stroke="none" opacity="0.7" />
          <circle cx="236" cy="72" r="2" fill={accent} stroke="none" opacity="0.55" />
        </g>
      )}
      {id === 'word' && (
        <g opacity="0.85">
          {[0, 1, 2, 3].map((c) =>
            [0, 1, 2].map((r) => (
              <rect
                key={`${c}-${r}`}
                x={74 + c * 46}
                y={44 + r * 34}
                width="38"
                height="27"
                rx="5"
                fill={c === 2 && r === 1 ? `${accent}44` : 'rgba(148,163,184,0.10)'}
                stroke={c === 2 && r === 1 ? accent : 'rgba(148,163,184,0.35)'}
                strokeWidth="1.4"
              />
            )),
          )}
          <path d="M166 76v14M160 83h12" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}
      {id === 'halls' && (
        <g opacity="0.9">
          <circle cx="160" cy="94" r="34" fill={`${accent}18`} stroke={accent} strokeWidth="2" />
          <path d="M138 66c-8-14-16-20-26-24 4 12 6 22 6 30M182 66c8-14 16-20 26-24-4 12-6 22-6 30" fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="148" cy="92" r="7" fill="#04060f" />
          <circle cx="172" cy="92" r="7" fill="#04060f" />
          <circle cx="148" cy="92" r="3" fill={accent} />
          <circle cx="172" cy="92" r="3" fill={accent} />
          <path d="M152 116h16M156 116v8M164 116v8" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {id === 'outlands' && (
        <g opacity="0.85">
          <path d="M20 150 Q160 128 300 150" fill="none" stroke={accent} strokeWidth="1.6" opacity="0.55" />
          <path d="M126 148l16-58 16 58z" fill={`${accent}30`} stroke={accent} strokeWidth="1.8" />
          <path d="M166 148l22-76 22 76z" fill={`${accent}22`} stroke={accent} strokeWidth="1.8" />
          <path d="M92 148l10-38 10 38z" fill={`${accent}18`} stroke={accent} strokeWidth="1.5" />
          <ellipse cx="160" cy="86" rx="120" ry="26" fill="none" stroke={accent} strokeWidth="1.2" opacity="0.4" strokeDasharray="6 9" />
          <rect x="248" y="52" width="9" height="9" transform="rotate(45 252 56)" fill={accent} opacity="0.8" />
          <rect x="66" y="64" width="7" height="7" transform="rotate(45 69 67)" fill={accent} opacity="0.6" />
        </g>
      )}
    </svg>
  );
}

/* ── challenge-row glyphs ─────────────────────────────────────────── */
function ChallengeIcon({ id, className = 'h-3.5 w-3.5' }: { id: string; className?: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const k = id.toLowerCase();
  if (k.includes('boss') || k.includes('mini'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M6 10a6 6 0 1 1 12 0c0 3-1.5 4.5-2.5 5.2V18h-7v-2.8C7.5 14.5 6 13 6 10Z" />
        <path d="M9.5 10.5h.01M14.5 10.5h.01" strokeWidth="2.6" />
        <path d="M10 18h4" />
      </svg>
    );
  if (k.includes('kill') || k.includes('slay') || k.includes('defeat'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M4.5 4.5 15 15M19.5 4.5 9 15" />
        <path d="M4 17.5 7 14.5l2 2-3 3a1.4 1.4 0 0 1-2-2ZM20 17.5l-3-3-2 2 3 3a1.4 1.4 0 0 0 2-2Z" />
      </svg>
    );
  if (k.includes('wave') || k.includes('minute') || k.includes('phase') || k.includes('survive'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M4 17c2.5-3 5-4.5 8-4.5S17.5 14 20 17" />
        <path d="M4 11c2.5-3 5-4.5 8-4.5S17.5 8 20 11" opacity=".6" />
        <path d="M4 5.5C6.5 3 9 1.8 12 1.8S17.5 3 20 5.5" opacity=".35" />
      </svg>
    );
  if (k.includes('gem') || k.includes('collect') || k.includes('orb'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M12 2.5 19 9l-7 12.5L5 9Z" />
        <path d="M5 9h14M12 2.5 9 9l3 12.5M12 2.5 15 9l-3 12.5" opacity=".55" />
      </svg>
    );
  if (k.includes('word') || k.includes('letter'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
        <path d="M8.5 16V8l3.5 6 3.5-6v8" />
      </svg>
    );
  if (k.includes('dodge') || k.includes('hit') || k.includes('damage'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="M12 2.8 19.5 6v6.2c0 4.6-3.2 7.6-7.5 9-4.3-1.4-7.5-4.4-7.5-9V6Z" />
        <path d="M12 7.5v8M8.5 11.5h7" opacity=".7" />
      </svg>
    );
  if (k.includes('score') || k.includes('reach') || k.includes('high'))
    return (
      <svg viewBox="0 0 24 24" className={className} {...p}>
        <path d="m12 3 2.7 6.1 6.6.5-5 4.4 1.5 6.5L12 17l-5.8 3.5 1.5-6.5-5-4.4 6.6-.5Z" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={className} {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" />
    </svg>
  );
}

function CrownIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M3 8.5 7.2 12 12 5l4.8 7L21 8.5 19.2 19H4.8Z" />
      <path d="M5 20.5h14" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function StarOrnament({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="m12 2 2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6Z" />
    </svg>
  );
}

function GiftIcon({ className = 'h-4 w-4' }: { className?: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" className={className} {...p} aria-hidden>
      <rect x="3.5" y="8.5" width="17" height="4" rx="1" />
      <path d="M5 12.5V20h14v-7.5M12 8.5V20" />
      <path d="M12 8.5c-2.5 0-5.5-1-5.5-3.2S9 3 12 8.5Zm0 0c2.5 0 5.5-1 5.5-3.2S15 3 12 8.5Z" />
    </svg>
  );
}

export function StartScreen({
  onStart,
  onArmory,
  onGuide,
  mode,
  onMode,
  scores,
  boardStatus,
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
  onSettings,
  reduceMotion,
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
  /** Provenance of `scores` — keeps local/cached rows from masquerading as
   *  a confirmed server response (leaderboard sync chip). */
  boardStatus: 'syncing' | 'online' | 'local' | 'offline';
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
  onSettings: () => void;
  reduceMotion: boolean;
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
        <StormBackdrop key={reduceMotion ? 'rm' : 'anim'} className="absolute inset-0 h-full w-full" />
        <div className="sb2-gridpan" aria-hidden />
        {/* graffiti spray clusters — deterministic splatter accents */}
        <svg
          aria-hidden
          className="sb2-spray"
          style={{ top: '12%', left: '3%', width: 150, height: 130, animationDelay: '0s' }}
          viewBox="0 0 150 130"
        >
          <circle cx="30" cy="40" r="17" fill="rgba(121,242,255,0.06)" />
          <circle cx="64" cy="26" r="9" fill="rgba(169,123,255,0.08)" />
          <circle cx="52" cy="62" r="13" fill="rgba(121,242,255,0.05)" />
          <circle cx="88" cy="52" r="5" fill="rgba(244,114,182,0.10)" />
          <circle cx="20" cy="76" r="6" fill="rgba(169,123,255,0.07)" />
          <circle cx="74" cy="84" r="3.5" fill="rgba(121,242,255,0.12)" />
          <circle cx="110" cy="30" r="2.5" fill="rgba(121,242,255,0.14)" />
        </svg>
        <svg
          aria-hidden
          className="sb2-spray"
          style={{ bottom: '10%', right: '4%', width: 170, height: 140, animationDelay: '-6s' }}
          viewBox="0 0 170 140"
        >
          <circle cx="120" cy="60" r="20" fill="rgba(169,123,255,0.06)" />
          <circle cx="88" cy="88" r="11" fill="rgba(121,242,255,0.07)" />
          <circle cx="140" cy="96" r="7" fill="rgba(244,114,182,0.09)" />
          <circle cx="70" cy="52" r="5" fill="rgba(121,242,255,0.10)" />
          <circle cx="104" cy="34" r="3.5" fill="rgba(169,123,255,0.12)" />
          <circle cx="50" cy="110" r="4" fill="rgba(121,242,255,0.08)" />
        </svg>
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
                className="sb2-wordmark text-xl leading-none font-extrabold tracking-[0.24em] text-transparent sm:text-2xl"
                style={{ filter: 'drop-shadow(0 0 14px rgba(121,242,255,0.35)) drop-shadow(0 0 34px rgba(169,123,255,0.2))' }}
              >
                STORMBLADE
              </h1>
              <div className="mt-1.5 flex items-center gap-3">
                <p className="text-[9px] tracking-[0.42em] text-slate-500">PICKSAW STUDIO</p>
                <span className="sb2-live" aria-hidden>
                  <i />
                </span>
              </div>
              {/* kinetic bolt underline — draws itself on load */}
              <svg viewBox="0 0 130 12" className="mt-1 h-2.5 w-32 overflow-visible" aria-hidden>
                <path
                  className="sb2-draw"
                  d="M0 6h40l5-4.5 5.5 9 6.5-7.5 5.5 5.5 6-2.5H130"
                  fill="none"
                  stroke="#79f2ff"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  style={{ filter: 'drop-shadow(0 0 5px rgba(121,242,255,0.9))' }}
                />
              </svg>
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
            <button
              type="button"
              aria-label="settings"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onSettings();
              }}
              className="sb2-btn sb2-btn-quiet pointer-events-auto !px-3"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7Z" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.85a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10.02 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56h.01a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51.87Z" />
              </svg>
            </button>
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

        <div className="sb2-maingrid grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)_21rem] xl:grid-cols-[20.5rem_minmax(0,1fr)_23rem]">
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
                      <span className="flex min-w-0 items-start gap-1.5 text-[10.5px] leading-snug text-slate-300">
                        <ChallengeIcon
                          id={id}
                          className={`mt-px inline-block h-3.5 w-3.5 shrink-0 ${done ? 'text-emerald-300' : 'text-cyan-300/80'}`}
                        />
                        <span>{dict[c.key] || c.key}</span>
                      </span>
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
              <span className="inline-flex items-center justify-center gap-2">
                <GiftIcon className={`h-3.5 w-3.5 ${dailyReady > 0 ? 'text-amber-200' : ''}`} />
                {dailyReady > 0 ? `${t.dailyClaim} (${dailyReady})` : t.dailyBtn}
              </span>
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
                      <ModeArt id={m.id} accent={m.accent} />
                      <span className="relative z-10 flex flex-col items-center gap-1 text-center">
                        <ModeIcon id={m.id} className="h-6 w-6 drop-shadow-[0_0_10px_var(--sb2-accent)]" />
                        <span className="truncate">{m.label}</span>
                      </span>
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
                <h3 className="sb2-eyebrow flex items-center gap-1.5 !text-[0.6875rem] !text-slate-200">
                  <CrownIcon className="h-3.5 w-3.5 text-amber-300 drop-shadow-[0_0_6px_rgba(255,209,102,0.8)]" />
                  {t.hall}
                </h3>
                <span
                  className="sb2-chip !text-[9px]"
                  style={{ color: active.accent, borderColor: `${active.accent}55`, background: `${active.accent}14` }}
                >
                  <ModeIcon id={active.id} className="h-3.5 w-3.5" />
                  {active.label}
                </span>
              </div>
            </div>
            {/* Sync chip — what the rows below actually are: confirmed server
                data, still loading, device-local, or a failed refresh. */}
            <div aria-label="board-sync" className="flex items-center gap-1.5 border-b border-white/5 px-4 py-1 text-[9px] tracking-[0.18em]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  boardStatus === 'online' ? 'bg-[#6dffb0]' : boardStatus === 'syncing' ? 'bg-[#ffd166]' : boardStatus === 'offline' ? 'bg-[#ff5522]' : 'bg-white/40'
                }`}
              />
              <span
                className={
                  boardStatus === 'online' ? 'text-[#6dffb0]/90' : boardStatus === 'syncing' ? 'text-[#ffd166]/90' : boardStatus === 'offline' ? 'text-[#ff5522]/90' : 'text-white/45'
                }
              >
                {boardStatus === 'online' ? t.boardOnline : boardStatus === 'syncing' ? t.boardSyncing : boardStatus === 'offline' ? t.boardOffline : t.boardLocal}
              </span>
            </div>

            {/* podium */}
            {scores.length > 0 && (
              <div aria-label="podium" className="flex items-end justify-center gap-2 border-b border-white/5 px-4 py-4">
                {[1, 0, 2].map((idx) => {
                  const s = scores[idx];
                  if (!s) return <div key={idx} className="w-1/3" />;
                  const h = idx === 0 ? 'h-16' : idx === 1 ? 'h-10' : 'h-8';
                  const medal = idx === 0 ? '#fbbf24' : idx === 1 ? '#cbd5e1' : '#d97706';
                  return (
                    <div key={idx} className="flex w-1/3 flex-col items-center">
                      {idx === 0 && (
                        <StarOrnament className="mb-0.5 h-5 w-5 text-amber-300 drop-shadow-[0_0_10px_rgba(255,209,102,0.95)]" />
                      )}
                      <div
                        className={`max-w-full truncate font-bold ${idx === 0 ? 'text-[11px] text-amber-100' : 'text-[10px] text-slate-200'}`}
                      >
                        {s.name}
                      </div>
                      {s.blade && <BladeBadge id={s.blade} />}
                      {s.platform ? <PlatformIcon p={s.platform} /> : null}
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
