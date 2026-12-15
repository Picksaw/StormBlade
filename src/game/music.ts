/** Stormblade music engine — original procedural compositions per mode.
 *
 *  Every track is hand-authored (chords, patterns, motifs) and played by a
 *  bar-quantized step scheduler. Layers (pad/sub/bass/drums/hats/arp/lead/
 *  perc/tension) fade in with gameplay intensity, boss mode switches on the
 *  next bar with a riser, and each arena carries its own ambience bed.
 *  No assets, no dependencies — all synthesis. */

import {
  buildBuses,
  ensureBus,
  levels,
  applyLevels,
  duckMusic,
  whiteNoise,
  brownNoise,
  rand,
  pick,
  midiHz,
  echoSend,
  type Bus,
} from './audio-core';

export type MusicMode = 'menu' | 'battle' | 'race' | 'rush' | 'word' | 'halls' | 'outlands';
/** Musical preference — every style rides a shared lofi base (dusty kit, vinyl, lowpass). */
export type MusicStyle = 'hiphop' | 'jazz' | 'metal' | 'phonk';

type Chord = { r: number; q: number[] };
/** One bar of a rhythmic layer: -1 = rest, else offset / index. */
type Pat = number[];

type AmbDef = {
  wind?: { lp: number; gain: number };
  thunder?: { every: [number, number]; gain: number };
  crackle?: { every: [number, number] };
  crystal?: { every: [number, number] };
  hum?: { f: number; gain: number };
};

type LayerId = 'pad' | 'sub' | 'bass' | 'drums' | 'hats' | 'arp' | 'lead' | 'perc' | 'tension';

type TrackDef = {
  bpm: number;
  bars: number;
  prog: Chord[];
  drums: {
    kick?: Pat[];
    snare?: Pat[];
    hats?: Pat[];
    open?: Pat[];
    toms?: Pat[];
  };
  /** per bar: -1 rest, else semitone offset from chord root (low register) */
  bass: Pat[];
  /** per bar: -1 rest, else index into the chord's tones */
  arp?: Pat[];
  /** per bar: 0 rest, else absolute midi note */
  lead?: Pat[];
  gains: Partial<Record<LayerId, number>>;
  mins: Partial<Record<LayerId, number>>;
  amb: AmbDef;
  /** menu-style tracks start partly developed */
  initialIntensity: number;
};

/* ─────────────────────────── composition data ─────────────────────────── */

const REST = -1;
const B = (...xs: number[]) => xs; // one bar helper

// chords (midi roots in a comfortable register)
const am = (r = 45): Chord => ({ r, q: [0, 3, 7] });
const f = (r = 41): Chord => ({ r, q: [0, 4, 7] });
const c = (r = 48): Chord => ({ r, q: [0, 4, 7] });
const g = (r = 43): Chord => ({ r, q: [0, 4, 7] });
const dm = (r = 50): Chord => ({ r, q: [0, 3, 7] });
const e = (r = 40): Chord => ({ r, q: [0, 4, 7] });
const em = (r = 40): Chord => ({ r, q: [0, 3, 7] });
const bb = (r = 46): Chord => ({ r, q: [0, 4, 7] });
const gm = (r = 43): Chord => ({ r, q: [0, 3, 7] });
const ab = (r = 44): Chord => ({ r, q: [0, 4, 7] });
const eb = (r = 39): Chord => ({ r, q: [0, 4, 7] });
const dmm = (r = 38): Chord => ({ r, q: [0, 3, 7] }); // D minor low
const cm = (r = 36): Chord => ({ r, q: [0, 3, 7] });
const m7 = (r = 45): Chord => ({ r, q: [0, 3, 7, 10] }); // minor 7th
const M7 = (r = 48): Chord => ({ r, q: [0, 4, 7, 11] }); // major 7th
const dom7 = (r = 43): Chord => ({ r, q: [0, 4, 7, 10] }); // dominant 7th
const pc = (r = 45): Chord => ({ r, q: [0, 7] }); // power chord (root + fifth)
const dim7 = (r = 49): Chord => ({ r, q: [0, 3, 6, 9] }); // diminished 7th (passing chords)
const alt7 = (r = 40): Chord => ({ r, q: [0, 4, 7, 10, 13] }); // altered dominant (b9)

const fourFloor = B(0, 4, 8, 12);
const snare24 = B(4, 12);
const hats8 = B(0, 2, 4, 6, 8, 10, 12, 14);
const hats16 = B(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15);

const bar = (hits: number[], len = 16): Pat => {
  const p: Pat = new Array(len).fill(REST);
  for (const h of hits) p[h] = 0;
  return p;
};

/* ── musical preferences — genre kits & lines over the shared lofi base ── */

const STYLE_TONE: Record<MusicStyle, number> = { hiphop: 8200, jazz: 9800, metal: 13800, phonk: 9400 };

/** 16-step bar with explicit values (bass offsets / arp chord indices). */
const vbar = (pairs: [number, number][]): Pat => {
  const p: Pat = new Array(16).fill(REST);
  for (const [i, v] of pairs) p[i] = v;
  return p;
};

const STYLE_DRUMS: Record<MusicStyle, { kick: Pat[]; snare: Pat[]; hats: Pat[] }> = {
  // boom-bap: dusty skip-kick, hard backbeat with a ghost, hats with a pickup
  hiphop: {
    kick: [bar([0, 7, 10]), bar([0, 3, 10, 14])],
    snare: [bar([4, 12]), bar([4, 12, 15])],
    hats: [bar([0, 2, 4, 6, 8, 10, 12, 14]), bar([0, 2, 4, 6, 8, 10, 12, 13, 14])],
  },
  // hard bop: feathered kick, cross-stick comps, hihat pedal on 2 & 4
  // (the ride cymbal carries the swing — see JAZZ_RIDE in the scheduler)
  jazz: {
    kick: [bar([0]), bar([0, 8])],
    snare: [bar([4, 12]), bar([4, 10, 12])],
    hats: [bar([4, 12]), bar([4, 12])],
  },
  // thrash: an 8-bar form — driving double-kick, a BREAKDOWN stop at bar 7,
  // then a 16th snare fill back into the loop
  metal: {
    kick: [
      bar([0, 2, 4, 6, 8, 10, 12, 14]), bar([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      bar([0, 2, 4, 6, 8, 10, 12, 14]), bar([0, 2, 4, 6, 8, 9, 10, 12, 14]),
      bar([0, 2, 4, 6, 8, 10, 12, 14]), bar([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
      bar([0]),                                  // breakdown: dramatic stop
      bar([0, 4, 8, 12]),                        // fill bar rebuild
    ],
    snare: [
      bar([4, 12]), bar([4, 12]), bar([4, 12]), bar([4, 12, 14]),
      bar([4, 12]), bar([4, 12]),
      bar([]),                                   // silence through the stop
      bar([12, 13, 14, 15]),                     // fast 16th fill
    ],
    hats: [
      bar(hats16), bar(hats16), bar(hats16), bar(hats16),
      bar(hats16), bar(hats16),
      bar([]),
      bar([12, 13, 14, 15]),
    ],
  },
  // drift phonk: sparse hard kick under sliding 808s, half-time snare —
  // an 8-bar developed form (A A' B A'') so the loop grows instead of repeating
  phonk: {
    kick: [
      bar([0, 10]), bar([0, 6, 10]), bar([0, 10, 13]), bar([0, 6, 10]),
      bar([0, 10]), bar([0, 6, 10, 14]), bar([0, 4, 10]), bar([0, 6, 10]),
    ],
    snare: [
      bar([8]), bar([8, 15]), bar([8]), bar([8]),
      bar([8]), bar([8, 15]), bar([8, 12]), bar([8, 14, 15]),
    ],
    hats: [
      bar(hats16), bar([0, 2, 4, 5, 6, 8, 10, 12, 13, 14, 15]),
      bar([0, 2, 4, 6, 8, 10, 12, 14]), bar(hats16),
      bar(hats16), bar([0, 2, 4, 5, 6, 8, 10, 12, 14]),
      bar([0, 4, 8, 12]), bar([0, 2, 4, 6, 8, 10, 12, 13, 14, 15]),
    ],
  },
};

/** Ride cymbal swings the jazz kit — spang-a-lang, busier under the boss. */
const JAZZ_RIDE = [bar([0, 3, 6, 8, 11, 14]), bar([0, 3, 6, 8, 11, 13, 14])];
const JAZZ_RIDE_BOSS = [bar([0, 2, 3, 6, 8, 10, 11, 14]), bar([0, 3, 6, 7, 8, 11, 14, 15])];

/** Boss kits — a different, more aggressive beat per style. */
const STYLE_BOSS_DRUMS: Record<MusicStyle, { kick: Pat[]; snare: Pat[]; hats: Pat[] }> = {
  // half-time: the beat drops to the floor, hats leave room for the 808
  hiphop: {
    kick: [bar([0, 6]), bar([0, 3, 10])],
    snare: [bar([8]), bar([8, 15])],
    hats: [bar([0, 4, 8, 12]), bar([0, 4, 8, 10, 12])],
  },
  // hard bop turns up: busier comps, kick answers into the turnarounds
  jazz: {
    kick: [bar([0, 6]), bar([0, 6, 8])],
    snare: [bar([4, 12, 14]), bar([4, 10, 12, 15])],
    hats: [bar([4, 12]), bar([4, 12])],
  },
  // Doom-weight boss form — driving push, half-time stomp, gallop, STOP, fill.
  // (Deliberately NOT a blast-beat wall: drama comes from stops and motif.)
  metal: {
    kick: [
      bar([0, 2, 4, 6, 7, 8, 10, 12, 14, 15]),    // pushing double-kick drive
      bar([0, 2, 4, 6, 8, 10, 11, 12, 14]),
      bar([0, 6]),                                 // half-time stomp
      bar([0, 3, 10]),                             // stomp answer
      bar([0, 2, 3, 6, 7, 8, 10, 11, 12, 14, 15]), // gallop
      bar([0, 2, 3, 6, 8, 10, 12, 14, 15]),
      bar([0]),                                    // the STOP — band cuts
      bar([0, 4, 8, 12]),                          // fill rebuild
    ],
    snare: [
      bar([4, 12]), bar([4, 12, 14]),
      bar([8]), bar([8, 15]),
      bar([4, 12]), bar([4, 12, 13, 14, 15]),
      bar([]),                                     // silence through the stop
      bar([12, 13, 14, 15]),
    ],
    hats: [
      bar([0, 2, 4, 6, 8, 10, 12, 14]), bar([0, 2, 4, 6, 8, 10, 12, 14]),
      bar([0, 8]), bar([0, 8]),
      bar([0, 2, 4, 6, 8, 10, 12, 14]), bar([0, 2, 4, 6, 8, 10, 12, 14]),
      bar([]),
      bar([12, 13, 14, 15]),
    ],
  },
  // phonk boss: harder808 pockets, crushed half-time snare — 4-bar form
  phonk: {
    kick: [bar([0, 6, 10]), bar([0, 3, 6, 10, 14]), bar([0, 6, 10, 13]), bar([0, 3, 6, 10])],
    snare: [bar([8]), bar([8, 12, 14]), bar([8]), bar([8, 12, 15])],
    hats: [bar(hats16), bar([0, 2, 4, 6, 8, 10, 12, 14]), bar(hats16), bar([0, 4, 8, 10, 12, 14])],
  },
};

const STYLE_BASS: Record<MusicStyle, Pat[]> = {
  // syncopated sub — root, skip, fifth answering in the pocket
  hiphop: [
    vbar([[0, 0], [3, 0], [6, 7], [10, 0], [14, 5]]),
    vbar([[0, 0], [7, 0], [10, 7], [12, 5]]),
  ],
  // walking upright — a 4-bar form so the line actually develops:
  // root-3-5-6, descent, chromatic passing, approach into the next chord
  jazz: [
    vbar([[0, 0], [4, 4], [8, 7], [12, 9]]),
    vbar([[0, 7], [4, 5], [8, 4], [12, 2]]),
    vbar([[0, 0], [4, 3], [8, 5], [12, 6]]),
    vbar([[0, 5], [4, 4], [8, 2], [12, 11]]),
  ],
  // palm-muted gallop — the metal heartbeat; 8-bar form with a real
  // breakdown rest so the stop actually stops
  metal: [
    vbar([[0, 0], [2, 0], [3, 0], [4, 0], [6, 0], [7, 0], [8, 0], [10, 0], [11, 0], [12, 0], [14, 7], [15, 7]]),
    vbar([[0, 0], [2, 0], [3, 0], [4, 0], [6, 0], [7, 0], [8, 0], [10, 7], [11, 7], [12, 0], [14, 0], [15, 0]]),
    vbar([[0, 0], [2, 0], [3, 0], [4, 0], [6, 0], [7, 0], [8, 0], [10, 0], [11, 0], [12, 0], [14, 7], [15, 7]]),
    vbar([[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [11, 0], [12, 0], [14, 0]]),
    vbar([[0, 0], [2, 0], [3, 0], [4, 0], [6, 0], [7, 0], [8, 0], [10, 0], [11, 0], [12, 0], [14, 7], [15, 7]]),
    vbar([[0, 0], [2, 0], [3, 0], [6, 0], [7, 0], [8, 0], [10, 7], [11, 7], [12, 0], [14, 0], [15, 0]]),
    vbar([]),                                     // BREAKDOWN stop — bass drops
    vbar([[0, 0], [4, 0], [8, 0], [12, 7], [14, 7]]),
  ],
  // phonk 808s — sparse long notes, slides that move across the form
  phonk: [
    vbar([[0, 0], [10, 7]]),
    vbar([[0, 0], [6, 5], [12, 0]]),
    vbar([[0, 0], [10, 5]]),
    vbar([[0, 7], [6, 0], [12, 7]]),
  ],
};

/** Boss lines: half-time 808 / doubled walking / blast chug / distorted 808. */
const STYLE_BOSS_BASS: Record<MusicStyle, Pat[]> = {
  hiphop: [
    vbar([[0, 0], [6, 0], [10, 7]]),
    vbar([[0, 0], [3, 0], [12, 5]]),
  ],
  jazz: [
    vbar([[0, 0], [4, 4], [8, 7], [12, 9]]),
    vbar([[0, 10], [4, 7], [8, 5], [12, 4]]),
  ],
  metal: [
    // gallop chug locked to the kick push — 8-bar form with the stop rest
    vbar([[0, 0], [2, 0], [3, 0], [6, 0], [7, 0], [8, 0], [10, 0], [12, 0], [14, 0], [15, 0]]),
    vbar([[0, 0], [2, 0], [3, 0], [6, 0], [8, 0], [10, 7], [11, 0], [12, 0], [14, 0]]),
    vbar([[0, 0], [6, 0]]),                        // half-time stomp
    vbar([[0, 0], [3, 0], [10, 7]]),               // stomp answer
    vbar([[0, 0], [2, 0], [3, 0], [6, 0], [7, 0], [8, 0], [10, 0], [11, 0], [12, 0], [14, 0], [15, 7]]),
    vbar([[0, 0], [2, 0], [3, 0], [6, 0], [8, 0], [10, 0], [12, 0], [14, 0], [15, 0]]),
    vbar([]),                                     // STOP — the band cuts out
    vbar([[0, 0], [4, 0], [8, 7], [12, 0], [14, 0]]),
  ],
  phonk: [
    vbar([[0, 0], [6, 0], [10, 7]]),
    vbar([[0, 0], [3, 5], [12, 0]]),
  ],
};

const STYLE_ARP: Record<MusicStyle, Pat[]> = {
  // dusty sample flips — sparse stabs in the pocket
  hiphop: [vbar([[0, 0], [6, 2], [10, 1], [14, 2]]), vbar([[0, 1], [6, 0], [11, 2], [14, 0]])],
  // Charleston comping — beat 1, and-of-2, pushed on 4
  jazz: [
    vbar([[0, 0], [6, 1], [11, 2]]),
    vbar([[3, 2], [8, 0], [14, 1]]),
  ],
  // power-chord tremolo — root/fifth alternation (q = [0,7]), 8-bar form so
  // the breakdown bar actually stops
  metal: [
    vbar([[0, 0], [1, 1], [2, 0], [3, 1], [4, 0], [5, 1], [6, 0], [7, 1], [8, 0], [9, 1], [10, 0], [11, 1], [12, 0], [13, 1], [14, 0], [15, 1]]),
    vbar([[0, 0], [1, 1], [2, 0], [3, 1], [4, 0], [5, 1], [6, 0], [7, 1], [8, 0], [9, 1], [10, 0], [11, 1], [12, 0], [13, 1], [14, 0], [15, 0]]),
    vbar([[0, 0], [2, 1], [4, 0], [6, 1], [8, 0], [10, 1], [12, 0], [14, 1]]),
    vbar([[0, 0], [3, 1], [6, 0], [9, 1], [12, 0], [15, 1]]),
    vbar([[0, 0], [1, 1], [2, 0], [3, 1], [4, 0], [5, 1], [6, 0], [7, 1], [8, 0], [9, 1], [10, 0], [11, 1], [12, 0], [13, 1], [14, 0], [15, 1]]),
    vbar([[0, 0], [1, 1], [4, 0], [5, 1], [8, 0], [9, 1], [12, 1], [14, 0]]),
    vbar([]),                                     // breakdown — tremolo stops
    vbar([[8, 0], [10, 1], [12, 0], [13, 1], [14, 0], [15, 1]]),
  ],
  // cowbell motif — the phonk hook, developed over 4 bars:
  // A statement, A' answer, B denser/higher, A'' thinned with space
  phonk: [
    vbar([[0, 0], [3, 2], [6, 1], [10, 2], [13, 0]]),
    vbar([[0, 1], [4, 0], [7, 2], [11, 1]]),
    vbar([[0, 2], [2, 1], [6, 0], [9, 2], [12, 1], [14, 0]]),
    vbar([[0, 0], [6, 1], [10, 2]]),
  ],
};

/* ── background music — one fully-realised score per style ──
 * The mode tracks stay in classic; experimental swaps to these, and the
 * boss variant takes over (bar-quantized) when a boss fight starts. */

const STYLE_TRACKS: Record<MusicStyle, TrackDef> = {
  // ── HIP-HOP: lofi boom-bap — Am7–Fmaj7–Cmaj7–G7 dusty four-chord flip,
  //    skip-kick kit, Rhodes hook that breathes between phrases
  hiphop: {
    bpm: 87,
    bars: 8,
    prog: [m7(45), M7(41), M7(48), dom7(43), m7(45), M7(41), M7(48), dom7(43)],
    drums: { toms: [bar([]), bar([]), bar([12]), bar([4, 12])], open: [bar([]), bar([14]), bar([]), bar([])] },
    bass: [],
    lead: [
      B(0, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 74, 0, 72, 0),
      B(69, 0, 0, 0, 0, 0, 0, 0, 65, 0, 67, 0, 69, 0, 0, 0),
      B(72, 0, 0, 0, 76, 0, 0, 0, 79, 0, 0, 0, 76, 0, 0, 0),
      B(74, 0, 72, 0, 71, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      B(0, 0, 0, 0, 69, 0, 72, 0, 76, 0, 0, 0, 74, 0, 72, 0),
      B(69, 0, 0, 0, 0, 0, 65, 0, 67, 0, 0, 0, 69, 0, 0, 0),
      B(72, 0, 0, 0, 0, 0, 0, 0, 76, 0, 74, 0, 72, 0, 0, 0),
      B(71, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ],
    gains: { pad: 0.5, sub: 0.4, bass: 0.55, drums: 0.52, hats: 0.24, arp: 0.22, lead: 0.3, perc: 0.15 },
    mins: {},
    amb: { wind: { lp: 420, gain: 0.04 }, crackle: { every: [3.5, 8] } },
    initialIntensity: 0.72,
  },
  // ── JAZZ: hard-bop swing — ii-V-I-vi, E7b9 and diminished passing chords,
  //    ride spang-a-lang, 4-bar walking variations, call-and-response leads
  jazz: {
    bpm: 134,
    bars: 8,
    prog: [m7(50), dom7(43), M7(48), m7(45), m7(50), alt7(40), M7(48), dim7(49)],
    drums: { toms: [bar([]), bar([]), bar([]), bar([13, 15])], open: [bar([]), bar([]), bar([]), bar([14])] },
    bass: [],
    lead: [
      // call
      B(69, 0, 72, 0, 74, 0, 77, 0, 81, 0, 77, 0, 74, 0, 72, 0),
      // response (leaves space)
      B(71, 0, 74, 0, 77, 0, 76, 0, 74, 0, 71, 0, 69, 0, 71, 0),
      // second call, higher
      B(72, 0, 76, 0, 79, 0, 76, 0, 74, 0, 72, 0, 71, 0, 72, 0),
      // answer with the blue note
      B(69, 0, 72, 0, 76, 0, 75, 0, 72, 0, 69, 0, 67, 0, 69, 0),
      // section B — sparser, conversational
      B(74, 0, 0, 0, 0, 0, 72, 0, 69, 0, 0, 0, 0, 0, 0, 0),
      B(71, 0, 0, 0, 0, 0, 74, 0, 77, 0, 0, 0, 0, 0, 0, 0),
      B(76, 0, 74, 0, 72, 0, 71, 0, 72, 0, 0, 0, 0, 0, 0, 0),
      // altered dominant lick into the turnaround
      B(76, 0, 0, 0, 80, 0, 0, 0, 83, 0, 0, 0, 0, 0, 0, 0),
    ],
    gains: { pad: 0.3, sub: 0.3, bass: 0.55, drums: 0.4, hats: 0.34, arp: 0.3, lead: 0.34, perc: 0.16 },
    mins: {},
    amb: {},
    initialIntensity: 0.78,
  },
  // ── METAL: thrash/Phrygian — power-chord Andalusian riff (Am–G–F–E with
  //    a b2), galloping chug, double-kick drive, breakdown stop + fill bar
  metal: {
    bpm: 166,
    bars: 8,
    prog: [pc(45), pc(43), pc(41), pc(40), pc(45), pc(46), pc(40), pc(40)],
    drums: { toms: [bar([14]), bar([]), bar([12, 14]), bar([6, 14])], open: [bar([14]), bar([0]), bar([14]), bar([0, 14])] },
    bass: [],
    lead: [
      B(57, 0, 57, 0, 58, 0, 57, 0, 57, 0, 57, 0, 60, 0, 57, 0),
      B(55, 0, 55, 0, 57, 0, 55, 0, 55, 0, 55, 0, 60, 0, 55, 0),
      B(53, 0, 53, 0, 55, 0, 53, 0, 53, 0, 53, 0, 57, 0, 53, 0),
      B(52, 0, 52, 0, 53, 0, 52, 0, 55, 0, 57, 0, 52, 0, 0, 0),
      B(57, 0, 57, 0, 58, 0, 57, 0, 57, 0, 57, 0, 60, 0, 62, 0),
      B(58, 0, 58, 0, 60, 0, 58, 0, 58, 0, 58, 0, 62, 0, 58, 0),
      // breakdown — the riff drops out, only the stop breathes
      B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      // fill bar — climbing back in with a harmonic squeal
      B(52, 0, 52, 0, 55, 0, 56, 0, 57, 0, 0, 0, 84, 0, 0, 0),
    ],
    gains: { pad: 0.16, sub: 0.5, bass: 0.62, drums: 0.72, hats: 0.3, arp: 0.3, lead: 0.38, tension: 0.22 },
    mins: {},
    amb: { hum: { f: 55, gain: 0.05 }, thunder: { every: [8, 16], gain: 0.35 } },
    initialIntensity: 0.86,
  },
  // ── PHONK: drift-phonk — Am–F–G–E dark loop, sliding distorted 808s,
  //    cowbell hook, crushed half-time kit, Memphis-ghost vocal textures
  phonk: {
    bpm: 132,
    bars: 8,
    prog: [am(45), f(41), g(43), e(40), am(45), f(41), dm(50), e(40)],
    drums: { toms: [bar([]), bar([12]), bar([]), bar([4, 12])], open: [bar([14]), bar([]), bar([14]), bar([])] },
    bass: [],
    lead: [
      // cowbell hook — memorable, repeats with variations
      B(69, 0, 0, 72, 0, 0, 69, 0, 0, 0, 71, 0, 69, 0, 0, 0),
      B(65, 0, 0, 69, 0, 0, 65, 0, 0, 0, 67, 0, 65, 0, 0, 0),
      B(67, 0, 0, 71, 0, 0, 67, 0, 0, 0, 74, 0, 71, 0, 0, 0),
      B(64, 0, 0, 68, 0, 0, 64, 0, 0, 0, 71, 0, 68, 0, 0, 0),
      B(69, 0, 0, 72, 0, 76, 0, 72, 0, 0, 69, 0, 0, 0, 0, 0),
      B(65, 0, 0, 0, 69, 0, 72, 0, 69, 0, 0, 0, 65, 0, 0, 0),
      B(67, 0, 0, 0, 71, 0, 74, 0, 71, 0, 0, 0, 67, 0, 0, 0),
      B(64, 0, 0, 0, 71, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ],
    gains: { pad: 0.3, sub: 0.6, bass: 0.62, drums: 0.58, hats: 0.26, arp: 0.32, lead: 0.3, perc: 0.16 },
    mins: {},
    amb: { hum: { f: 48, gain: 0.05 }, crackle: { every: [2.5, 6] } },
    initialIntensity: 0.76,
  },
};

/** Boss beds — the fight starts, the beat turns aggressive per style. */
const STYLE_BOSS_TRACKS: Record<MusicStyle, TrackDef> = {
  // half-time dark loop — the 808 owns the floor
  hiphop: {
    bpm: 87,
    bars: 8,
    prog: [m7(45), M7(41), m7(50), dom7(40), m7(45), M7(41), m7(50), dom7(40)],
    drums: { toms: [bar([]), bar([12, 14]), bar([]), bar([4, 12, 14])], open: [bar([14]), bar([]), bar([14]), bar([])] },
    bass: [],
    lead: [
      B(57, 0, 0, 0, 0, 0, 60, 0, 62, 0, 0, 0, 0, 0, 0, 0),
      B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      B(65, 0, 0, 0, 62, 0, 0, 0, 60, 0, 0, 0, 57, 0, 0, 0),
      B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      B(57, 0, 60, 0, 62, 0, 0, 0, 64, 0, 0, 0, 62, 0, 60, 0),
      B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      B(65, 0, 0, 0, 64, 0, 0, 0, 62, 0, 0, 0, 0, 0, 0, 0),
      B(64, 0, 0, 0, 62, 0, 0, 0, 57, 0, 0, 0, 0, 0, 0, 0),
    ],
    gains: { pad: 0.42, sub: 0.62, bass: 0.6, drums: 0.6, hats: 0.2, arp: 0.18, lead: 0.3, perc: 0.18 },
    mins: {},
    amb: { wind: { lp: 420, gain: 0.04 }, crackle: { every: [3.5, 8] } },
    initialIntensity: 0.9,
  },
  // hard bop minor vamp — faster, screaming eighth lines
  jazz: {
    bpm: 152,
    bars: 8,
    prog: [m7(45), m7(45), m7(50), dom7(43), m7(45), alt7(40), dim7(49), dom7(43)],
    drums: { toms: [bar([]), bar([]), bar([]), bar([13, 15])], open: [bar([]), bar([]), bar([14]), bar([14])] },
    bass: [],
    lead: [
      B(81, 0, 84, 0, 83, 0, 81, 0, 79, 0, 81, 0, 76, 0, 74, 0),
      B(76, 0, 74, 0, 72, 0, 69, 0, 72, 0, 74, 0, 76, 0, 79, 0),
      B(81, 0, 0, 0, 79, 0, 77, 0, 74, 0, 0, 0, 72, 0, 74, 0),
      B(77, 0, 79, 0, 83, 0, 79, 0, 77, 0, 74, 0, 71, 0, 74, 0),
      B(84, 0, 0, 0, 81, 0, 0, 0, 79, 0, 0, 0, 76, 0, 0, 0),
      B(74, 0, 76, 0, 79, 0, 81, 0, 84, 0, 0, 0, 0, 0, 0, 0),
      B(83, 0, 80, 0, 76, 0, 80, 0, 83, 0, 0, 0, 0, 0, 0, 0),
      B(87, 0, 86, 0, 83, 0, 80, 0, 76, 0, 0, 0, 0, 0, 0, 0),
    ],
    gains: { pad: 0.26, sub: 0.34, bass: 0.6, drums: 0.5, hats: 0.4, arp: 0.32, lead: 0.42, perc: 0.18 },
    mins: {},
    amb: {},
    initialIntensity: 0.92,
  },
  // blast-beat Phrygian — the riff gets chromatic and mean
  metal: {
    bpm: 186,
    bars: 8,
    prog: [pc(45), pc(46), pc(45), pc(43), pc(45), pc(46), pc(48), pc(40)],
    drums: { toms: [bar([12, 14]), bar([14]), bar([6, 14]), bar([4, 12, 14])], open: [bar([0]), bar([14]), bar([0]), bar([0, 14])] },
    bass: [],
    lead: [
      B(57, 0, 57, 58, 57, 0, 57, 0, 60, 0, 58, 0, 57, 0, 57, 0),
      B(58, 0, 58, 60, 58, 0, 58, 0, 62, 0, 60, 0, 58, 0, 58, 0),
      B(57, 0, 57, 58, 57, 0, 57, 0, 60, 0, 62, 0, 60, 0, 58, 0),
      B(55, 0, 55, 57, 55, 0, 55, 0, 58, 0, 57, 0, 55, 0, 53, 0),
      B(57, 0, 57, 58, 57, 0, 57, 0, 60, 0, 58, 0, 57, 0, 57, 0),
      B(58, 0, 58, 60, 58, 0, 58, 0, 62, 0, 65, 0, 62, 0, 60, 0),
      // breakdown stop — the band cuts out
      B(60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
      // fill back in
      B(52, 0, 52, 53, 52, 0, 52, 0, 55, 0, 57, 0, 58, 0, 57, 0),
    ],
    gains: { pad: 0.14, sub: 0.55, bass: 0.7, drums: 0.8, hats: 0.34, arp: 0.34, lead: 0.42, tension: 0.3 },
    mins: {},
    amb: { hum: { f: 55, gain: 0.05 }, thunder: { every: [6, 12], gain: 0.4 } },
    initialIntensity: 0.95,
  },
  // phonk boss — distorted 808s, chopped cowbell vox, no breathing room
  phonk: {
    bpm: 142,
    bars: 8,
    prog: [am(45), f(41), e(40), am(45), dm(50), f(41), e(40), e(40)],
    drums: { toms: [bar([12]), bar([4, 12]), bar([12]), bar([4, 12, 14])], open: [bar([14]), bar([14]), bar([0]), bar([0, 14])] },
    bass: [],
    lead: [
      B(81, 0, 0, 81, 0, 0, 79, 0, 76, 0, 0, 0, 72, 0, 0, 0),
      B(77, 0, 0, 77, 0, 0, 76, 0, 72, 0, 0, 0, 69, 0, 0, 0),
      B(76, 0, 0, 80, 0, 0, 76, 0, 71, 0, 0, 0, 68, 0, 0, 0),
      B(81, 0, 0, 0, 84, 0, 81, 0, 76, 0, 0, 0, 72, 0, 0, 0),
      B(81, 0, 84, 0, 83, 0, 81, 0, 79, 0, 81, 0, 76, 0, 0, 0),
      B(77, 0, 79, 0, 81, 0, 84, 0, 81, 0, 0, 0, 77, 0, 0, 0),
      B(76, 0, 0, 0, 80, 0, 83, 0, 80, 0, 76, 0, 71, 0, 0, 0),
      B(68, 0, 0, 0, 71, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0),
    ],
    gains: { pad: 0.24, sub: 0.72, bass: 0.68, drums: 0.72, hats: 0.3, arp: 0.4, lead: 0.38, perc: 0.18, tension: 0.26 },
    mins: {},
    amb: { hum: { f: 44, gain: 0.06 }, thunder: { every: [7, 14], gain: 0.4 }, crackle: { every: [3, 7] } },
    initialIntensity: 0.93,
  },
};

/* ── MAIN MENU — “The Coming Storm” — A minor, slow, memorable ── */
const TRACK_MENU: TrackDef = {
  bpm: 70,
  bars: 8,
  prog: [am(45), f(41), c(48), g(43), am(45), f(41), dm(50), e(40)],
  drums: {
    hats: [bar([]), bar([]), bar([]), bar([]), bar([8]), bar([8]), bar([4, 12]), bar([4, 12])],
  },
  bass: [
    B(0), B(REST), B(0), B(REST),
    B(0), B(REST), B(0), B(0),
  ].map((b) => b.map((x) => (x === REST ? REST : x))),
  arp: [
    B(0, REST, 2, REST, 1, REST, 2, REST),
    B(0, REST, 2, REST, 1, REST, 0, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST),
    B(2, REST, 1, REST, 0, REST, 1, REST),
    B(0, REST, 2, REST, 1, REST, 2, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST),
    B(0, REST, 2, REST, 1, REST, 0, REST),
    B(2, REST, 1, REST, 2, REST, 1, REST),
  ],
  // THE THEME —4-note identity phrase, answered an octave up
  lead: [
    B(76, 0, 0, 0, 74, 0, 0, 0, 69, 0, 0, 0, 72, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(76, 0, 0, 0, 79, 0, 0, 0, 76, 0, 0, 0, 72, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(88, 0, 0, 0, 86, 0, 0, 0, 81, 0, 0, 0, 84, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(86, 0, 0, 0, 84, 0, 0, 0, 81, 0, 0, 0, 79, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0),
  ],
  gains: { pad: 0.5, sub: 0.55, bass: 0.0, arp: 0.22, lead: 0.3, hats: 0.12 },
  mins: { arp: 0.0, lead: 0.3, hats: 0.55, bass: 9 },
  amb: {
    wind: { lp: 480, gain: 0.05 },
    thunder: { every: [9, 17], gain: 0.5 },
    crackle: { every: [5, 11] },
  },
  initialIntensity: 0.4,
};

/* ── BATTLE — “Electric Rush” — A minor, driving ── */
const TRACK_BATTLE: TrackDef = {
  bpm: 126,
  bars: 8,
  prog: [am(45), f(41), g(43), am(45), dm(50), f(41), e(40), e(40)],
  drums: {
    kick: Array.from({ length: 8 }, (_, i) => bar(i === 7 ? [0, 4, 8, 12, 14] : fourFloor)),
    snare: Array.from({ length: 8 }, (_, i) => bar(i === 7 ? [4, 12, 13, 14, 15] : snare24)),
    hats: Array.from({ length: 8 }, () => bar(hats8)),
    open: [bar([]), bar([]), bar([6]), bar([]), bar([]), bar([6]), bar([6]), bar([6, 14])],
  },
  bass: [
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 7, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 5, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 7, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 7, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 5, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 5, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 0, REST, 0, REST, 12, REST, 4, REST),
    B(0, REST, 0, REST, 12, REST, 0, REST, 7, REST, 7, REST, 12, REST, 11, REST),
  ],
  arp: [
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1),
    B(2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 2, 1, 0),
  ],
  lead: [
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(69, 0, 0, 72, 0, 0, 76, 0, 0, 74, 0, 0, 72, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(69, 0, 0, 72, 0, 0, 77, 0, 0, 76, 0, 0, 72, 0, 69, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(74, 0, 0, 77, 0, 0, 81, 0, 0, 79, 0, 0, 77, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(76, 0, 74, 0, 72, 0, 69, 0, 64, 0, 69, 0, 72, 0, 76, 0),
  ],
  gains: { pad: 0.24, sub: 0.5, bass: 0.4, drums: 0.6, hats: 0.2, arp: 0.16, lead: 0.26, perc: 0.16 },
  mins: { bass: 0.05, drums: 0.1, hats: 0.28, arp: 0.42, lead: 0.55, perc: 0.75, tension: 0.9 },
  amb: { crackle: { every: [6, 13] } },
  initialIntensity: 0.25,
};

/* ── RACE / BLADE RUSH — fast, sharp, relentless ── */
const TRACK_RUSH: TrackDef = {
  bpm: 142,
  bars: 4,
  prog: [em(40), c(48), g(43), { r: 50, q: [0, 4, 7] }],
  drums: {
    kick: Array.from({ length: 4 }, () => bar(fourFloor)),
    snare: Array.from({ length: 4 }, (_, i) => bar(i === 3 ? [4, 12, 14, 15] : snare24)),
    hats: Array.from({ length: 4 }, () => bar(hats16)),
    open: Array.from({ length: 4 }, (_, i) => bar(i === 3 ? [6, 14] : [6])),
    toms: [bar([]), bar([]), bar([]), bar([13, 15])],
  },
  bass: [
    B(0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 7, 0, 12, 7),
    B(0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 7, 0, 12, 7),
    B(0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 7, 0, 12, 7),
    B(0, 0, 12, 0, 0, 0, 12, 0, 7, 7, 12, 0, 11, 11, 12, 12),
  ],
  arp: [
    B(0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2),
    B(0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2),
    B(0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2),
    B(1, 2, 1, 2, 1, 2, 1, 2, 2, 2, 1, 2, 2, 1, 2, 2),
  ],
  lead: [
    B(76, 0, 0, 0, 74, 0, 0, 0, 71, 0, 0, 0, 74, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(76, 0, 0, 0, 79, 0, 0, 0, 83, 0, 0, 0, 79, 0, 0, 0),
    B(78, 0, 0, 0, 76, 0, 0, 0, 74, 0, 71, 0, 74, 0, 76, 0),
  ],
  gains: { pad: 0.18, sub: 0.5, bass: 0.44, drums: 0.62, hats: 0.22, arp: 0.18, lead: 0.28, perc: 0.2, tension: 0.22 },
  mins: { bass: 0.05, drums: 0.1, hats: 0.3, arp: 0.45, lead: 0.6, perc: 0.7, tension: 0.85 },
  amb: { crackle: { every: [4, 9] } },
  initialIntensity: 0.3,
};

/* ── OUTLANDS — “Unknown Territory” — spacious, organic, emerald ── */
const TRACK_OUTLANDS: TrackDef = {
  bpm: 84,
  bars: 8,
  prog: [
    dmm(38), { r: 48, q: [0, 4, 7, 11] }, am(45), g(43),
    dmm(38), { r: 48, q: [0, 4, 7, 11] }, f(41), g(43),
  ],
  drums: {
    hats: Array.from({ length: 8 }, (_, i) => (i % 2 === 1 ? bar([8]) : bar([]))),
    kick: [bar([0]), bar([]), bar([0]), bar([8]), bar([0]), bar([]), bar([0]), bar([0, 10])],
  },
  bass: [
    B(0, REST, REST, REST, REST, REST, REST, REST, 0, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, 0, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, 7, REST, REST, REST, 0, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, 0, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, 0, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, 7, REST, REST, REST, 0, REST, 0, REST, REST, REST, REST, REST),
  ],
  arp: [
    B(0, REST, 2, REST, REST, 1, REST, REST, 2, REST, REST, REST, 1, REST, REST, REST),
    B(0, REST, 1, REST, REST, 2, REST, REST, 3, REST, REST, REST, 2, REST, REST, REST),
    B(2, REST, REST, 1, REST, REST, 0, REST, REST, 1, REST, REST, 2, REST, REST, REST),
    B(0, REST, 2, REST, REST, 3, REST, REST, 2, REST, REST, REST, 1, REST, REST, REST),
    B(0, REST, 2, REST, REST, 1, REST, REST, 2, REST, REST, REST, 1, REST, REST, REST),
    B(0, REST, 1, REST, REST, 2, REST, REST, 3, REST, REST, REST, 2, REST, REST, REST),
    B(2, REST, REST, 1, REST, REST, 0, REST, REST, 1, REST, REST, 2, REST, REST, REST),
    B(1, REST, 2, REST, REST, 3, REST, REST, 2, REST, 1, REST, 0, REST, REST, REST),
  ],
  lead: [
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 72, 0, 0, 0),
    B(69, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 76, 0, 0, 0, 74, 0, 0, 0),
    B(72, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0),
  ],
  gains: { pad: 0.5, sub: 0.45, bass: 0.26, drums: 0.3, hats: 0.12, arp: 0.2, lead: 0.22 },
  mins: { bass: 0.1, drums: 0.3, hats: 0.4, arp: 0.2, lead: 0.5, tension: 0.9 },
  amb: {
    wind: { lp: 380, gain: 0.06 },
    crystal: { every: [7, 13] },
    hum: { f: 55, gain: 0.014 },
  },
  initialIntensity: 0.35,
};

/* ── LEXICON — “Quiet Circuit” — restrained, intelligent ── */
const TRACK_WORD: TrackDef = {
  bpm: 76,
  bars: 8,
  prog: [cm(36), ab(44), eb(39), bb(46), cm(36), ab(44), { r: 41, q: [0, 4, 7] }, g(43)],
  drums: {
    hats: Array.from({ length: 8 }, (_, i) => (i % 2 === 0 ? bar([0, 8]) : bar([4, 12]))),
    kick: [bar([0]), bar([]), bar([0]), bar([]), bar([0]), bar([]), bar([0]), bar([0, 8])],
  },
  bass: [
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, 7, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST, REST),
    B(0, REST, REST, REST, REST, REST, REST, REST, 7, REST, REST, REST, REST, REST, REST, REST),
  ],
  arp: [
    B(0, REST, 1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST),
    B(1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST, 0, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST),
    B(0, REST, 1, REST, 2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST),
    B(2, REST, 1, REST, 0, REST, 1, REST, 2, REST, 1, REST, 2, REST, 1, REST),
  ],
  lead: [
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 63, 0, 0, 0, 60, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(58, 0, 0, 0, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 63, 0, 0, 0, 67, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(60, 0, 0, 0, 0, 0, 0, 0, 58, 0, 0, 0, 0, 0, 0, 0),
  ],
  gains: { pad: 0.4, sub: 0.4, bass: 0.2, drums: 0.22, hats: 0.1, arp: 0.2, lead: 0.2 },
  mins: { bass: 0.1, drums: 0.35, hats: 0.4, arp: 0.15, lead: 0.45, tension: 0.9 },
  amb: { hum: { f: 49, gain: 0.012 }, crackle: { every: [10, 19] } },
  initialIntensity: 0.3,
};

/* ── HALLS OF BOSSES — “Iron Abyss” — dark, heavy, cinematic ── */
const TRACK_HALLS: TrackDef = {
  bpm: 98,
  bars: 8,
  prog: [dmm(38), bb(46), gm(43), { r: 45, q: [0, 4, 7] }, dmm(38), bb(46), gm(43), { r: 45, q: [0, 4, 7] }],
  drums: {
    kick: Array.from({ length: 8 }, (_, i) => bar(i % 2 === 0 ? [0, 6, 8] : [0, 6, 8, 14])),
    snare: Array.from({ length: 8 }, (_, i) => bar(i === 7 ? [4, 12, 14, 15] : [4, 12])),
    hats: Array.from({ length: 8 }, (_, i) => bar(i % 2 === 0 ? [0, 4, 8, 12] : [0, 4, 8, 12, 14])),
    toms: Array.from({ length: 8 }, (_, i) => bar(i % 2 === 1 ? [15] : [13])),
  },
  bass: [
    B(0, REST, REST, 0, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, 0, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, 0, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, 0, REST, REST, 7, REST, 0, REST, REST, 0, REST, REST, 7, REST),
    B(0, REST, REST, 0, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, 0, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, REST, 0, REST, REST, REST, REST, 0, REST, REST, REST, 7, REST, REST, REST),
    B(0, REST, 0, REST, 7, REST, 7, REST, 0, REST, 0, REST, 7, 7, 11, 12),
  ],
  lead: [
    B(50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 46, 0, 0, 0, 0, 0, 0, 0),
    B(43, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(45, 0, 0, 0, 0, 0, 0, 0, 50, 0, 0, 0, 0, 0, 0, 0),
    B(50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(0, 0, 0, 0, 0, 0, 0, 0, 46, 0, 0, 0, 0, 0, 0, 0),
    B(43, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    B(45, 0, 0, 45, 0, 0, 48, 0, 50, 0, 52, 0, 50, 0, 48, 0),
  ],
  gains: { pad: 0.42, sub: 0.55, bass: 0.4, drums: 0.6, hats: 0.16, arp: 0.1, lead: 0.3, perc: 0.24, tension: 0.3 },
  mins: { bass: 0.08, drums: 0.12, hats: 0.3, arp: 0.7, lead: 0.4, perc: 0.6, tension: 0.75 },
  amb: { hum: { f: 55, gain: 0.02 }, thunder: { every: [13, 24], gain: 0.35 } },
  initialIntensity: 0.45,
};

/** Blade Rush / Race share the rush identity (race transposed up). */
const TRACK_RACE: TrackDef = (() => {
  const t: TrackDef = JSON.parse(JSON.stringify(TRACK_RUSH)); // deep copy of data
  t.prog = t.prog.map((ch) => ({ ...ch, r: ch.r + 2 }));
  t.initialIntensity = 0.3;
  t.amb = { crackle: { every: [3, 8] } };
  return t;
})();

const TRACKS: Record<MusicMode, TrackDef> = {
  menu: TRACK_MENU,
  battle: TRACK_BATTLE,
  race: TRACK_RACE,
  rush: TRACK_RUSH,
  word: TRACK_WORD,
  halls: TRACK_HALLS,
  outlands: TRACK_OUTLANDS,
};

const ALL_LAYERS: LayerId[] = ['pad', 'sub', 'bass', 'drums', 'hats', 'arp', 'lead', 'perc', 'tension'];

/* ─────────────────────────── track runtime ────────────────────────────── */

type Live = {
  def: TrackDef;
  out: GainNode;
  layers: Record<string, GainNode>;
  /** experimental-only: instruments that answer the player's actions */
  act: GainNode;
  /** lofi master tone — shared dusty air under every style */
  tone: BiquadFilterNode;
  step: number;
  bar: number;
  nextT: number;
  dying: boolean;
};

/** Experimental arrangement phases — cycled every PHASE_SECONDS, crossfaded. */
const PHASE_SECONDS = 180;
/** Per-style arrangement response to intensity: identity layers persist,
 *  atmosphere yields as drive rises — energy from harmony/rhythm/dynamics,
 *  not from stacking more layers. */
const ARR: Record<MusicStyle, Record<LayerId, (k: number) => number>> = {
  hiphop: {
    // the Rhodes hook IS the identity — it never leaves; atmosphere calms down
    pad: (k) => 1.3 - 0.45 * k,
    sub: (k) => 0.8 + 0.3 * k,
    bass: (k) => 0.7 + 0.45 * k,
    drums: (k) => 0.72 + 0.4 * k,
    hats: (k) => 0.72 + 0.18 * k, // capped — intensity must not become hat soup
    arp: () => 1,
    lead: (k) => 0.95 + 0.08 * k,
    perc: (k) => 0.5 + 0.7 * k,
    tension: (k) => k,
  },
  jazz: {
    // noir (pad heavy, restrained ride) -> Persona (brass stabs, energetic swing)
    pad: (k) => 1.15 - 0.35 * k,
    sub: (k) => 0.75 + 0.4 * k,
    bass: (k) => 0.85 + 0.25 * k,
    drums: (k) => 0.6 + 0.55 * k,
    hats: (k) => 0.55 + 0.6 * k, // ride restrained -> energetic
    arp: (k) => 0.35 + 1.0 * k, // sparse noir comping -> persona stabs
    lead: (k) => 0.9 + 0.15 * k,
    perc: (k) => 0.55 + 0.6 * k,
    tension: (k) => k,
  },
  metal: {
    pad: () => 0.9,
    sub: (k) => 0.85 + 0.25 * k,
    bass: (k) => 0.85 + 0.25 * k,
    drums: (k) => 0.78 + 0.35 * k,
    hats: (k) => 0.7 + 0.45 * k,
    arp: (k) => 0.6 + 0.55 * k,
    lead: (k) => 0.95 + 0.1 * k, // the riff never leaves
    perc: (k) => 0.6 + 0.5 * k,
    tension: (k) => 0.5 + 0.8 * k,
  },
  phonk: {
    // the cowbell hook persists; dark atmosphere yields to the groove
    pad: (k) => 1.2 - 0.4 * k,
    sub: (k) => 0.9 + 0.2 * k,
    bass: () => 1.05,
    drums: (k) => 0.75 + 0.35 * k,
    hats: (k) => 0.75 + 0.2 * k,
    arp: (k) => 0.75 + 0.35 * k,
    lead: (k) => 0.95 + 0.08 * k,
    perc: (k) => 0.55 + 0.6 * k,
    tension: (k) => k,
  },
};

const arrResp = (st: MusicStyle, id: LayerId, k: number): number => {
  const f = ARR[st]?.[id];
  return f ? Math.max(0.2, Math.min(1.35, f(k))) : 0.55 + 0.6 * k;
};

const PHASE_MUL: Partial<Record<LayerId, number>>[] = [
  { pad: 1.1, sub: 1, bass: 0.6, drums: 0.45, hats: 0.3, arp: 0.55, lead: 0.35, perc: 0.3, tension: 0 },
  { pad: 1, sub: 1, bass: 1, drums: 1, hats: 1, arp: 1, lead: 1, perc: 1, tension: 1 },
  { pad: 1.25, sub: 1, bass: 0.5, drums: 0.3, hats: 0.15, arp: 0.85, lead: 1.1, perc: 0.25, tension: 0.4 },
  { pad: 0.9, sub: 1.1, bass: 1.15, drums: 1.2, hats: 1.15, arp: 1, lead: 1.2, perc: 1.2, tension: 1 },
];

export class MusicEngine {
  private fixed: AudioContext | null = null;
  private busRef: Bus | null = null;
  private inst: Live | null = null;
  private mode: MusicMode | null = null;
  private intensity = 0.3;
  private danger = false;
  private boss = false;
  private paused = false;
  private stopped = true;
  private ambGain: GainNode | null = null;
  private ambSources: AudioScheduledSourceNode[] = [];
  private ambNext = { thunder: 0, crackle: 0, crystal: 0 };
  private bossRiserT = -1;
  private exp = false;
  private phase = 0;
  private phaseNextT = -1;
  private lastActionT: Record<string, number> = {};
  /** last combo level — drives layered composition on other cues */
  private comboN = 0;
  private style: MusicStyle = 'hiphop';
  private styleCrackleT = 0;

  constructor(offlineCtx?: AudioContext) {
    if (offlineCtx) {
      this.fixed = offlineCtx;
      this.busRef = buildBuses(offlineCtx);
      this.paused = false;
      this.stopped = false;
    }
  }

  private bus(): Bus | null {
    if (this.fixed) return this.busRef;
    const b = ensureBus();
    if (b) this.busRef = b;
    return this.busRef;
  }

  /* ── public API (matches previous music surface + extensions) ── */

  start(mode?: MusicMode) {
    const b = this.bus();
    if (!b) return;
    if (this.mode === mode && this.inst && !this.stopped) return;
    const t0 = b.ctx.currentTime + 0.08;
    if (this.inst) this.fadeOut(this.inst, 1.1);
    this.teardownAmb();
    const m: MusicMode = mode ?? this.mode ?? 'menu';
    this.mode = m;
    this.stopped = false;
    this.paused = false;
    this.boss = false;
    this.bossPending = false;
    const def = this.bedDef(m);
    this.intensity = def.initialIntensity;
    this.inst = this.spawn(b.ctx, def, b.musicBus, t0);
    this.spawnAmb(b.ctx, def, b.ambBus, t0);
    this.applyLayers(b.ctx.currentTime + 0.1);
    this.phaseNextT = this.exp ? t0 + PHASE_SECONDS : -1;
    this.styleCrackleT = t0 + 0.6;
    this.ambNext = {
      thunder: t0 + rand(...def.amb.thunder?.every ?? [1e9, 1e9]),
      crackle: t0 + rand(...def.amb.crackle?.every ?? [1e9, 1e9]),
      crystal: t0 + rand(...def.amb.crystal?.every ?? [1e9, 1e9]),
    };
  }

  stop() {
    const b = this.bus();
    this.stopped = true;
    this.mode = null;
    if (this.inst && b) this.fadeOut(this.inst, 0.9);
    this.inst = null;
    this.teardownAmb();
  }

  setPaused(p: boolean) {
    this.paused = p;
    const b = this.bus();
    if (!b || !this.inst) return;
    const t = b.ctx.currentTime;
    const g = this.inst.out.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(p ? 0.04 : 1, t + 0.3);
    if (this.ambGain) {
      const ag = this.ambGain.gain;
      ag.cancelScheduledValues(t);
      ag.setValueAtTime(ag.value, t);
      ag.linearRampToValueAtTime(p ? 0.05 : 1, t + 0.3);
    }
  }

  setMuted(m: boolean) {
    levels.muted = m;
    applyLevels();
  }

  setLevels(master: number, musicVol: number, muted: boolean) {
    levels.master = master;
    levels.music = musicVol;
    levels.muted = muted;
    applyLevels();
  }

  setIntensity(k: number) {
    const v = Math.max(0, Math.min(1, k));
    if (Math.abs(v - this.intensity) < 0.02) return;
    this.intensity = v;
    const b = this.bus();
    if (b) this.applyLayers(b.ctx.currentTime);
  }

  setDanger(d: boolean) {
    if (d === this.danger) return;
    this.danger = d;
    const b = this.bus();
    if (b) this.applyLayers(b.ctx.currentTime);
  }

  private bossPending = false;

  /** Dramatic, bar-quantized boss mode: riser now, switch on the bar line. */
  setBoss(on: boolean) {
    if (on === this.bossPending) return;
    this.bossPending = on;
    const b = this.bus();
    if (!b || !this.inst || this.stopped) return;
    this.bossRiserT = b.ctx.currentTime;
    if (!this.fixed) duckMusic(0.3, on ? 0.7 : 0.3, 1.0);
    if (on && this.exp) {
      // per-style fanfare — the boss arrives inside the genre
      const ctx = b.ctx;
      const t0 = ctx.currentTime + 0.05;
      const dest = this.inst.act;
      const root = this.inst.def.prog[this.inst.bar % this.inst.def.prog.length].r;
      if (this.style === 'hiphop') {
        this.actHorn(ctx, dest, t0, root + 12);
        this.act808(ctx, dest, t0 + 0.02, 165, 40, 0.7, 0.5);
      } else if (this.style === 'phonk') {
        this.cowbell(ctx, dest, midiHz(root + 24), t0, 0.34, 0.34, true);
        this.cowbell(ctx, dest, midiHz(root + 31), t0 + 0.13, 0.3, 0.3, true);
        this.act808(ctx, dest, t0, 185, 38, 0.8, 0.55);
      } else if (this.style === 'jazz') {
        this.actStab(ctx, dest, t0, root, [0, 4, 7, 10], 0.28, 0.22);
        this.actStab(ctx, dest, t0 + 0.16, root + 12, [0, 4, 7, 11], 0.4, 0.18);
        this.actCrash(ctx, dest, t0, 0.22);
      } else {
        for (let i = 0; i < 6; i++) this.actKick(ctx, dest, t0 + i * 0.055, 0.42);
        this.actDive(ctx, dest, t0 + 0.08, root + 36, 0.6, 0.3);
        this.actCrash(ctx, dest, t0 + 0.12, 0.34);
      }
    }
  }

  /** Short scheduled accent on the music bus (rare, big moments). */
  sting(kind: 'victory' | 'defeat') {
    const b = this.bus();
    if (!b) return;
    const ctx = b.ctx;
    const t0 = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(b.musicBus);
    const seq = kind === 'victory' ? [69, 81, 88, 93] : [57, 53, 50, 45];
    seq.forEach((m, i) => {
      const t = t0 + i * (kind === 'victory' ? 0.11 : 0.17);
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = kind === 'victory' ? 'triangle' : 'sawtooth';
        o.frequency.value = midiHz(m);
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.07, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(kind === 'victory' ? 5200 : 1600, t);
        o.connect(g);
        g.connect(lp);
        lp.connect(out);
        o.start(t);
        o.stop(t + 0.6);
      }
    });
    if (kind === 'victory') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(160, t0 + 0.44);
      o.frequency.exponentialRampToValueAtTime(55, t0 + 1.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.12, t0 + 0.44);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
      o.connect(g);
      g.connect(out);
      o.start(t0 + 0.44);
      o.stop(t0 + 1.25);
    }
    window.setTimeout(() => out.disconnect(), 3000);
  }

  /** Pump the scheduler — called every frame by the app. */
  update() {
    if (this.stopped || this.paused || !this.mode) return;
    const b = this.bus();
    if (!b || b.ctx.state !== 'running') return;
    this.tick(b.ctx, b.ctx.currentTime + 0.19);
  }

  /* ── offline QA render ── */
  renderOffline(seconds: number): void {
    const b = this.bus();
    if (!b || !this.mode) return;
    this.tick(b.ctx, seconds);
  }

  /* ───────────────────── internals ───────────────────── */

  private spawn(ctx: AudioContext, def: TrackDef, dest: AudioNode, t0: number): Live {
    const out = ctx.createGain();
    out.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = STYLE_TONE[this.style];
    tone.Q.value = 0.4;
    out.connect(tone);
    tone.connect(dest);
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.linearRampToValueAtTime(1, t0 + 1.4);
    const layers: Record<string, GainNode> = {};
    for (const id of ALL_LAYERS) {
      const g = ctx.createGain();
      g.gain.value = def.gains[id] ?? 0;
      g.connect(out);
      layers[id] = g;
    }
    const act = ctx.createGain();
    act.gain.value = this.exp ? 0.9 : 0;
    act.connect(out);
    return { def, out, layers, act, tone, step: 0, bar: 0, nextT: t0, dying: false };
  }

  private fadeOut(inst: Live, sec: number) {
    const ctx = this.bus()?.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    inst.dying = true;
    inst.out.gain.cancelScheduledValues(t);
    inst.out.gain.setValueAtTime(inst.out.gain.value, t);
    inst.out.gain.linearRampToValueAtTime(0.0001, t + sec);
    const dead = inst;
    window.setTimeout(() => {
      try {
        dead.out.disconnect();
      } catch {
        /* already gone */
      }
    }, (sec + 0.4) * 1000);
  }

  private layerMask(id: LayerId, def: TrackDef): number {
    const base = def.gains[id] ?? 0;
    if (base <= 0) return 0;
    const ph = this.exp ? PHASE_MUL[this.phase][id] ?? 1 : 1;
    const min = def.mins[id] ?? 0;
    if (id === 'tension') {
      if (this.danger) return base;
      return this.intensity >= min ? base : 0;
    }
    if (this.boss) {
      // boss mode: every layer speaks, heavier
      const boost = id === 'drums' || id === 'bass' || id === 'lead' ? 1.3 : 1.05;
      return base * boost * ph;
    }
    if (this.intensity <= min) return min <= 0 ? base * ph : 0;
    // per-style arrangement response — intensity reshapes the arrangement
    const k = Math.min(1, Math.max(0, this.intensity));
    return base * arrResp(this.style, id, k) * ph;
  }

  private applyLayers(t: number, tc = 0.35) {
    if (!this.inst) return;
    const def = this.inst.def;
    for (const id of ALL_LAYERS) {
      const g = this.inst.layers[id];
      if (!g) continue;
      g.gain.setTargetAtTime(this.layerMask(id, def), t, tc);
    }
  }

  private tick(ctx: AudioContext, horizon: number) {
    if (!this.inst || this.stopped) return;
    const inst = this.inst;
    const spb = 60 / inst.def.bpm / 4; // seconds per 16th
    let guard = 0;
    while (inst.nextT < horizon && guard++ < 512) {
      const t = inst.nextT;
      if (this.bossRiserT > 0 && t >= this.bossRiserT && this.boss) {
        this.riser(ctx, this.bossRiserT, Math.min(0.9, (60 / inst.def.bpm) * 4));
        this.bossRiserT = -1;
      }
      this.scheduleStep(ctx, inst, t);
      inst.step++;
      if (inst.step >= 16) {
        inst.step = 0;
        inst.bar = (inst.bar + 1) % inst.def.bars;
        if (this.bossPending !== this.boss) {
          this.boss = this.bossPending;
          // the fight starts on this bar line — swap to the boss beat
          this.swapBed();
          this.applyLayers(inst.nextT + spb);
        }
      }
      inst.nextT += spb;
    }
    if (this.exp && this.phaseNextT > 0 && this.phaseNextT < horizon && this.inst) {
      const sw = Math.max(this.phaseNextT - 2.2, ctx.currentTime + 0.02);
      this.sweep(ctx, this.inst.out, sw, 2.2);
      this.phase = (this.phase + 1) % PHASE_MUL.length;
      this.applyLayers(this.phaseNextT, 2.6); // ~5s dissolve into the new section
      this.phaseNextT += PHASE_SECONDS;
    }
    // vinyl dust — the lofi glue under every preference
    if (this.styleCrackleT > 0 && this.styleCrackleT < horizon && this.inst) {
      const ct = Math.max(this.styleCrackleT, ctx.currentTime + 0.01);
      this.vinylTick(ctx, this.inst.out, ct);
      this.styleCrackleT =
        ct + (this.style === 'metal' ? rand(0.9, 2.2) : this.style === 'phonk' ? rand(0.5, 1.4) : rand(0.35, 1.1));
    }
    this.tickAmb(ctx, horizon);
  }

  private scheduleStep(ctx: AudioContext, inst: Live, t: number) {
    const { def } = inst;
    const s = inst.step;
    const chord = def.prog[inst.bar % def.prog.length];
    const L = inst.layers;
    const boss = this.boss;

    // ── drums: the genre kit (boom-bap / hard-bop ride / thrash double-kick)
    const st = this.style;
    const SD = boss ? STYLE_BOSS_DRUMS[st] : STYLE_DRUMS[st];
    const sbar = inst.bar % SD.kick.length;
    const kickHit = SD.kick[sbar]?.[s];
    const ik = Math.min(1, Math.max(0, this.intensity));
    // metal at low intensity eases off the double-time bars into driving 8ths
    const metalPull = st === 'metal' && !boss && ik < 0.45 && (sbar === 1 || sbar === 5) && s % 2 === 1;
    // phonk calm = minimal half-time skeleton; intensity reveals the developed form
    const phonkLite = st === 'phonk' && ik < 0.45 && s !== 0 && s !== 10;
    const phonkLiteS = st === 'phonk' && ik < 0.45 && s !== 8;
    const kVel =
      (st === 'jazz' ? 0.34 + 0.32 * ik : (st === 'metal' ? 1.25 : 1) * (0.85 + 0.3 * ik)) * (boss ? 1.18 : 1);
    if (kickHit !== undefined && kickHit >= 0 && !metalPull && !phonkLite) this.kick(ctx, L.drums, t, kVel);
    const snareHit = SD.snare[sbar]?.[s];
    const sVel =
      (st === 'jazz' ? 0.4 + 0.4 * ik : (st === 'metal' ? 1.15 : st === 'hiphop' ? 1.05 : 1) * (0.87 + 0.26 * ik)) *
      (boss ? 1.12 : 1);
    if (snareHit !== undefined && snareHit >= 0 && !phonkLiteS) this.snare(ctx, L.drums, t, sVel);
    const tomHit = def.drums.toms?.[inst.bar % def.drums.toms.length]?.[s];
    if (tomHit !== undefined && tomHit >= 0) this.tom(ctx, L.drums, t, 130 - inst.bar * 4);
    // lofi/jazz shuffle — the off-8th drags behind the grid
    const swingT = st !== 'metal' && s % 4 === 2 ? (60 / def.bpm / 4) * (st === 'jazz' ? 0.62 : 0.5) : 0;
    const hatHit = SD.hats[sbar]?.[s];
    const phonkLiteH = st === 'phonk' && ik < 0.45 && s % 2 === 1;
    if (hatHit !== undefined && hatHit >= 0 && !metalPull && !phonkLiteH)
      this.hat(ctx, L.hats, t + swingT, false, boss && s % 2 === 1 ? 1.2 : 1);
    const openHit = def.drums.open?.[inst.bar % def.drums.open.length]?.[s];
    if (openHit !== undefined && openHit >= 0) this.hat(ctx, L.hats, t + swingT, true, 1);
    if (boss && st !== 'jazz' && st !== 'metal' && s % 4 === 2) this.hat(ctx, L.hats, t, false, 0.7); // boss shimmer
    // hip-hop / phonk: 32nd hat rolls push into the next bar
    if ((st === 'hiphop' || st === 'phonk') && s === 15 && inst.bar % 4 === 3 && ik >= 0.45) {
      const s16 = 60 / def.bpm / 4;
      this.hat(ctx, L.hats, t + s16 * 0.5, false, 0.85);
      if (st === 'phonk') this.hat(ctx, L.hats, t + s16 * 0.75, false, 1);
    }
    // jazz: the RIDE swings the kit (spang-a-lang), hihat pedals on 2 & 4
    if (st === 'jazz') {
      const RD = boss ? JAZZ_RIDE_BOSS : JAZZ_RIDE;
      const rHit = RD[sbar]?.[s];
      if (rHit !== undefined && rHit >= 0) {
        const hot = boss || ik >= 0.55;
        this.actRide(ctx, L.hats, t + swingT, (boss ? 0.4 : hot ? 0.38 : 0.24) * (s === 0 || s === 8 ? 1.15 : 1));
        if (hot && !boss && (s === 6 || s === 14)) this.actRide(ctx, L.hats, t + swingT, 0.15); // bell answers
      }
    }
    // metal: crash the every-fourth-bar downbeat
    if (st === 'metal' && s === 0 && inst.bar % 4 === 0) {
      this.actCrash(ctx, L.hats, t, boss ? 0.42 : 0.3);
    }

    // ── bass: the genre line (syncopated sub / walking upright / palm-muted gallop)
    const BS = boss ? STYLE_BOSS_BASS[st] : STYLE_BASS[st];
    const bOff = BS[inst.bar % BS.length]?.[s];
    if (bOff !== undefined && bOff >= 0) {
      const bdur = (60 / def.bpm / 4) * (st === 'metal' ? 0.9 : st === 'hiphop' ? 2.4 : 1.7);
      const swingLag = st === 'jazz' ? 0.62 : 0.5;
      const bt = t + (st !== 'metal' && s % 4 === 2 ? (60 / def.bpm / 4) * swingLag : 0);
      this.bassNote(ctx, L.bass, chord.r - 12 + bOff, bt, bdur, st === 'metal' || boss);
    }

    // ── arp: the genre phrasing (dusty stabs / swung line / power-chord tremolo)
    const aIdx = STYLE_ARP[st][inst.bar % STYLE_ARP[st].length]?.[s];
    if (aIdx !== undefined && aIdx >= 0) {
      const tone = chord.r + 24 + chord.q[aIdx % chord.q.length];
      if (st === 'jazz') {
        // noir piano comp when calm → Persona brass stab when hot
        if (ik >= 0.55 || boss) this.brassNote(ctx, L.arp, tone, t + swingT, (60 / def.bpm / 4) * 2.2);
        else this.pianoNote(ctx, L.arp, tone, t + swingT, (60 / def.bpm / 4) * 2.6, 0.12);
      } else {
        this.pluck(ctx, L.arp, midiHz(tone), t + swingT, st === 'metal' ? 0.14 : 0.22);
      }
    }

    // ── lead (absolute midi) — the mode's melody, voiced for the style
    const ln = def.lead?.[inst.bar % def.lead.length]?.[s];
    if (ln !== undefined && ln > 0) {
      const ldur = (60 / def.bpm / 4) * 3.2;
      if (st === 'jazz') {
        // noir piano when restrained → Persona brass section when hot
        if (ik >= 0.55 || boss) {
          this.brassNote(ctx, L.lead, ln, t + swingT, Math.min(ldur, (60 / def.bpm) * 0.55));
          // hot: the section plays in harmony (a third above, snapped to key)
          if (ik >= 0.65 && !boss) {
            const h = this.snapChord(ln + 4, chord);
            if (h !== ln)
              this.brassNote(ctx, L.lead, h, t + swingT, Math.min(ldur, (60 / def.bpm) * 0.5), 0.14);
          }
        } else this.pianoNote(ctx, L.lead, ln, t + swingT, ldur, 0.17);
      } else {
        this.leadNote(ctx, L.lead, ln, t + swingT, ldur, boss || st === 'metal');
        // hot intensity: the hook gains a harmony part — arrangement, not volume
        if ((st === 'hiphop' || st === 'phonk') && ik >= 0.65 && !boss) {
          const h = this.snapChord(ln + 4, chord);
          if (h !== ln) this.leadNote(ctx, L.lead, h, t + swingT, ldur * 0.9, false);
        }
      }
    }

    // ── pad: swells breathe — retrigger every 2 bars (metal every 4) so the
    //    arrangement keeps space instead of a constant chord wash
    const swell = st === 'metal' ? inst.bar % 4 === 0 : inst.bar % 2 === 0;
    if (s === 0 && swell) {
      this.padChord(ctx, L.pad, chord, t, (60 / def.bpm) * 1.05);
      if ((def.gains.sub ?? 0) > 0) this.subNote(ctx, L.sub, chord.r - 24, t, (60 / def.bpm) * 0.95);
    }

    // ── perc accents
    if ((def.gains.perc ?? 0) > 0 && s === 10 && inst.bar % 2 === 1) {
      this.percHit(ctx, L.perc, t);
    }
    // ── tension: last-bar pre-loop sweep
    if ((this.danger || this.intensity >= (def.mins.tension ?? 1)) && inst.bar === def.bars - 1 && s === 8) {
      this.sweep(ctx, L.tension, t, (60 / def.bpm) * 2);
    }
  }

  /* ── voices ── */

  private kick(ctx: AudioContext, dest: GainNode, t: number, vel: number) {
    const st = this.style;
    // hiphop = round dusty thud · jazz = feathered pulse · metal = hard punch
    const p0 = st === 'metal' ? 145 : st === 'hiphop' ? 155 : st === 'phonk' ? 168 : 160;
    const p1 = st === 'metal' ? 40 : st === 'hiphop' ? 48 : st === 'phonk' ? 42 : 46;
    const fall = st === 'metal' || st === 'phonk' ? 0.07 : 0.09;
    const dec = st === 'metal' ? 0.2 : st === 'hiphop' ? 0.26 : st === 'phonk' ? 0.3 : 0.24;
    const clickAmt = st === 'metal' ? 0.3 : st === 'hiphop' ? 0.1 : st === 'phonk' ? 0.34 : 0.14;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(p0, t);
    o.frequency.exponentialRampToValueAtTime(p1, t + fall);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dec + 0.02);
    // beater click
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = st === 'metal' ? 3200 : 2500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(clickAmt * vel, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    n.start(t, 0.01);
    n.stop(t + 0.03);
  }

  private snare(ctx: AudioContext, dest: GainNode, t: number, vel: number) {
    const st = this.style;
    // jazz = tight cross-stick tap · hiphop = dark roomy crack · metal = bright crack
    const bpF = st === 'jazz' ? 2700 : st === 'hiphop' ? 1600 : st === 'phonk' ? 2000 : 2300;
    const noiseDur = st === 'jazz' ? 0.08 : st === 'hiphop' ? 0.19 : st === 'phonk' ? 0.12 : 0.15;
    const bodyF = st === 'jazz' ? 340 : st === 'phonk' ? 150 : 190;
    const bodyAmt = st === 'jazz' ? 0.1 : st === 'hiphop' ? 0.26 : st === 'phonk' ? 0.3 : 0.22;
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = bpF;
    bp.Q.value = st === 'metal' ? 0.7 : 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + noiseDur);
    n.connect(bp);
    bp.connect(g);
    if (st === 'phonk') {
      const ws = ctx.createWaveShaper();
      ws.curve = this.driveCurve();
      g.connect(ws);
      ws.connect(dest);
    } else {
      g.connect(dest);
    }
    n.start(t, rand(0, 0.3));
    n.stop(t + noiseDur + 0.02);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = bodyF;
    const og = ctx.createGain();
    og.gain.setValueAtTime(bodyAmt * vel, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + (st === 'jazz' ? 0.06 : 0.1));
    o.connect(og);
    og.connect(dest);
    o.start(t);
    o.stop(t + 0.12);
  }

  private hat(ctx: AudioContext, dest: GainNode, t: number, open: boolean, vel: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = this.style === 'phonk' ? 9200 : 7800;
    const g = ctx.createGain();
    const dur = open ? 0.16 : this.style === 'phonk' ? 0.028 : 0.035;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((open ? 0.16 : 0.13) * vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp);
    hp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.4));
    n.stop(t + dur + 0.02);
  }

  private tom(ctx: AudioContext, dest: GainNode, t: number, f: number) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.4, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + 0.24);
  }

  private percHit(ctx: AudioContext, dest: GainNode, t: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 5200;
    bp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    n.connect(bp);
    bp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.4));
    n.stop(t + 0.09);
  }

  private bassNote(ctx: AudioContext, dest: GainNode, m: number, t: number, dur: number, drive: boolean) {
    const st = this.style;
    const f = midiHz(m);
    if (st === 'phonk') {
      // distorted 808: pitch slides in, saturates, long tail
      const sd = Math.min(1.1, dur * 1.7);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * 1.16, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.055);
      const ws = ctx.createWaveShaper();
      ws.curve = this.driveCurve();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(240, t + sd);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.62, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sd);
      o.connect(ws);
      ws.connect(lp);
      lp.connect(g);
      g.connect(dest);
      o.start(t);
      o.stop(t + sd + 0.05);
      // grit layer an octave up, heavily shaped
      const o2 = ctx.createOscillator();
      o2.type = 'square';
      o2.frequency.setValueAtTime(f * 2.3, t);
      o2.frequency.exponentialRampToValueAtTime(f * 2, t + 0.05);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.linearRampToValueAtTime(0.14, t + 0.004);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.4, sd));
      o2.connect(g2);
      g2.connect(ws);
      o2.start(t);
      o2.stop(t + Math.min(0.45, sd) + 0.05);
      return;
    }
    const o1 = ctx.createOscillator();
    o1.type = st === 'jazz' ? 'triangle' : 'sine';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = st === 'hiphop' ? 'sine' : st === 'jazz' ? 'triangle' : drive ? 'square' : 'sawtooth';
    o2.frequency.value = st === 'hiphop' ? f * 2 : f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(st === 'metal' ? 1500 : st === 'jazz' ? 1100 : drive ? 900 : 520, t);
    lp.frequency.exponentialRampToValueAtTime(st === 'metal' ? 320 : 170, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(st === 'hiphop' ? 0.55 : st === 'metal' ? 0.5 : drive ? 0.5 : 0.4, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(g);
    o2.connect(lp);
    lp.connect(g);
    g.connect(dest);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.03);
    o2.stop(t + dur + 0.03);
  }

  private subNote(ctx: AudioContext, dest: GainNode, m: number, t: number, dur: number) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiHz(m);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.12);
    g.gain.setValueAtTime(0.5, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private padChord(ctx: AudioContext, dest: GainNode, chord: Chord, t: number, dur: number) {
    const st = this.style;
    // jazz = warm triangle comp · hiphop = dusty low saw · metal = bright stack
    const type = st === 'jazz' ? 'triangle' : 'sawtooth';
    const lp0 = st === 'metal' ? 1500 : st === 'hiphop' ? 650 : st === 'phonk' ? 460 : 750;
    const lpPeak = st === 'metal' ? 2600 : st === 'hiphop' ? 1050 : st === 'phonk' ? 780 : 1250;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(lp0, t);
    lp.frequency.linearRampToValueAtTime(lpPeak, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(lp0 * 0.93, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + Math.min(0.5, dur * 0.35));
    g.gain.setValueAtTime(0.24, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.35);
    lp.connect(g);
    g.connect(dest);
    for (const semi of [0, ...chord.q]) {
      const m = chord.r + 12 + semi;
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = midiHz(m);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.4);
      }
    }
  }

  /** Noir piano — soft felted attack, dark closing filter, intimate. */
  private pianoNote(ctx: AudioContext, dest: GainNode, m: number, t: number, dur: number, gain = 0.16) {
    const f = midiHz(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(2400, f * 5), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(700, f * 1.6), t + dur);
    lp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.03); // felted, never sharp
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    g.connect(dest);
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = f;
    o1.connect(lp);
    o1.start(t);
    o1.stop(t + dur + 0.04);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const o2g = ctx.createGain();
    o2g.gain.setValueAtTime(gain * 0.22, t);
    o2g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.4, dur * 0.7));
    o2.connect(o2g);
    o2g.connect(lp);
    o2.start(t);
    o2.stop(t + Math.min(0.45, dur) + 0.04);
    // hammer noise — the felt
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(4000, f * 6);
    bp.Q.value = 1.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gain * 0.3, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    n.start(t, rand(0, 0.2));
    n.stop(t + 0.05);
  }

  /** Persona-style brass stab — punchy filtered saw, sharp attack, section bite. */
  private brassNote(ctx: AudioContext, dest: GainNode, m: number, t: number, dur: number, gain = 0.2) {
    const f = midiHz(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(7000, f * 7), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(900, f * 2.6), t + dur * 0.9);
    lp.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.014); // section attack — sharp
    g.gain.setValueAtTime(gain, t + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    g.connect(dest);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.04);
    }
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = f;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.16;
    o2.connect(o2g);
    o2g.connect(lp);
    o2.start(t);
    o2.stop(t + dur + 0.04);
    // breath/attack chiff
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(6500, f * 4);
    bp.Q.value = 1.1;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gain * 0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    n.start(t, rand(0, 0.15));
    n.stop(t + 0.05);
  }

  private pluck(ctx: AudioContext, dest: GainNode, f: number, t: number, dur: number) {
    const st = this.style;
    if (st === 'phonk') return this.cowbell(ctx, dest, f, t, Math.max(0.18, dur), 0.17);
    if (st === 'metal') {
      const m = Math.round(69 + 12 * Math.log2(Math.max(20, f) / 440));
      return this.guitarLead(ctx, dest, m, t, dur, false, true);
    }
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(echoSend(ctx, dest, 0.3, 0.3));
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private leadNote(ctx: AudioContext, dest: GainNode, m: number, t: number, dur: number, drive: boolean) {
    const st = this.style;
    if (st === 'metal') return this.guitarLead(ctx, dest, m, t, dur, drive);
    if (st === 'phonk') return this.cowbell(ctx, dest, midiHz(m), t, Math.max(0.22, dur * 0.55), 0.2, drive);
    const f = midiHz(m);
    const g = ctx.createGain();
    const amp = drive ? 0.3 : 0.24;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.1);
    g.gain.setValueAtTime(amp, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (st === 'hiphop') {
      // rhodes e-piano: sine body + bell partial
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, t);
      lp.frequency.exponentialRampToValueAtTime(1200, t + dur);
      lp.connect(g);
      g.connect(echoSend(ctx, dest, 0.3, 0.32));
      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.value = f;
      o1.connect(lp);
      o1.start(t);
      o1.stop(t + dur + 0.04);
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = f * 3.01; // bell partial
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.07, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.3, dur));
      o2.connect(og);
      og.connect(lp);
      o2.start(t);
      o2.stop(t + dur + 0.04);
      return;
    }
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(drive ? 3800 : 2600, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    lp.connect(g);
    g.connect(echoSend(ctx, dest, 0.3, 0.32));
    const vib = st === 'jazz' ? ctx.createOscillator() : null;
    const vibG = vib ? ctx.createGain() : null;
    if (vib && vibG) {
      vib.type = 'sine';
      vib.frequency.value = 5.4;
      vibG.gain.value = 6;
      vib.connect(vibG);
      vib.start(t);
      vib.stop(t + dur + 0.05);
    }
    for (const det of [-9, 9]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      if (vibG) vibG.connect(o.detune);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.04);
    }
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = f * 2;
    const og = ctx.createGain();
    og.gain.value = 0.05;
    o2.connect(og);
    og.connect(lp);
    o2.start(t);
    o2.stop(t + dur + 0.04);
  }

  /** Distorted electric guitar — layered saws through a waveshaper with a
   *  pick transient, filter envelope (palm mute = fast cutoff drop) and an
   *  optional pinch-harmonic squeal. The metal voice. */
  private guitarLead(
    ctx: AudioContext,
    dest: GainNode,
    m: number,
    t: number,
    dur: number,
    drive: boolean,
    mute = false,
    harm = false,
  ) {
    const f = midiHz(m);
    const out = ctx.createGain();
    const peak = drive ? 0.26 : 0.2;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + 0.004);
    out.gain.setValueAtTime(peak, t + dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pre = ctx.createGain();
    pre.gain.value = 1;
    const ws = ctx.createWaveShaper();
    ws.curve = this.driveCurve();
    ws.oversample = '2x';
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    // palm mute: cutoff slams down; open notes: bright bite that settles
    const c0 = mute ? Math.min(5200, f * 7) : Math.min(7600, Math.max(1600, f * 10));
    const c1 = mute ? Math.min(1300, f * 2) : Math.min(4200, Math.max(900, f * 4));
    tone.frequency.setValueAtTime(c0, t);
    tone.frequency.exponentialRampToValueAtTime(Math.max(200, c1), t + Math.max(0.04, dur * 0.7));
    tone.Q.value = 1.1;
    pre.connect(ws);
    ws.connect(tone);
    tone.connect(out);
    out.connect(dest);
    // voice layers: detuned saw pair + a low square for girth
    for (const det of [-9, 9]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(pre);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = f * 0.5;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.24;
    o2.connect(o2g);
    o2g.connect(pre);
    o2.start(t);
    o2.stop(t + dur + 0.05);
    // pick transient
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(pre);
    n.start(t, rand(0, 0.2));
    n.stop(t + 0.04);
    // pinch harmonic squeal (high partial, narrow band)
    if (harm) {
      const so = ctx.createOscillator();
      so.type = 'sine';
      so.frequency.value = f * 4;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(0.14, t + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.9, dur * 1.6));
      so.connect(sg);
      sg.connect(out);
      so.start(t);
      so.stop(t + Math.min(0.95, dur * 1.6) + 0.05);
    }
  }

  /** Phonk cowbell — two inharmonic squares through a resonant bandpass,
   *  short metallic decay, optional grit for boss/combos. */
  private cowbell(ctx: AudioContext, dest: GainNode, f: number, t: number, dur: number, gain: number, grit = false) {
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(gain, t + 0.003);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(5200, Math.max(900, f * 2.6));
    bp.Q.value = 1.3;
    if (grit) {
      const ws = ctx.createWaveShaper();
      ws.curve = this.driveCurve();
      ws.connect(bp);
      bp.connect(out);
      this._cowSrc(ctx, f, t, dur, ws);
    } else {
      bp.connect(out);
      this._cowSrc(ctx, f, t, dur, bp);
    }
    out.connect(dest);
  }

  private _cowSrc(ctx: AudioContext, f: number, t: number, dur: number, dest: AudioNode) {
    for (const mult of [1, 1.476]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.value = mult === 1 ? 0.5 : 0.32;
      o.connect(g);
      g.connect(dest);
      o.start(t);
      o.stop(t + dur + 0.03);
    }
  }

  private sweep(ctx: AudioContext, dest: GainNode, t: number, dur: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2, t + dur * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
    n.connect(bp);
    bp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.5));
    n.stop(t + dur + 0.2);
  }

  private riser(ctx: AudioContext, t: number, dur: number) {
    if (!this.inst) return;
    const dest = this.inst.layers.tension ?? this.inst.out;
    this.sweep(ctx, dest, t, dur);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(720, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + dur * 0.92);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.15);
  }

  /* ── ambience ── */

  private spawnAmb(ctx: AudioContext, def: TrackDef, dest: AudioNode, t0: number) {
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.connect(dest);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(1, t0 + 2.2);
    this.ambGain = g;
    const a = def.amb;
    if (a.wind) {
      const n = ctx.createBufferSource();
      n.buffer = brownNoise(ctx);
      n.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = a.wind.lp;
      const ng = ctx.createGain();
      ng.gain.value = a.wind.gain;
      // slow breathing LFO
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.07;
      const lfoG = ctx.createGain();
      lfoG.gain.value = a.wind.gain * 0.5;
      lfo.connect(lfoG);
      lfoG.connect(ng.gain);
      n.connect(lp);
      lp.connect(ng);
      ng.connect(g);
      n.start(t0, rand(0, 1));
      lfo.start(t0);
      this.ambSources.push(n, lfo);
    }
    if (a.hum) {
      for (const f of [a.hum.f, a.hum.f * 1.007]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = a.hum.gain;
        o.connect(og);
        og.connect(g);
        o.start(t0);
        this.ambSources.push(o);
      }
    }
  }

  private tickAmb(ctx: AudioContext, horizon: number) {
    if (!this.mode || !this.ambGain) return;
    const a = TRACKS[this.mode].amb;
    const now = ctx.currentTime;
    // thunder — distant electrical storms
    if (a.thunder && this.ambNext.thunder < horizon) {
      const t = Math.max(this.ambNext.thunder, now + 0.05);
      const n = ctx.createBufferSource();
      n.buffer = brownNoise(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, t);
      lp.frequency.linearRampToValueAtTime(120, t + 1.8);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * a.thunder.gain, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      n.connect(lp);
      lp.connect(g);
      g.connect(this.ambGain);
      n.start(t, rand(0, 1.5));
      n.stop(t + 2.3);
      this.ambNext.thunder = t + rand(...a.thunder.every);
    }
    // electric crackle — distant discharges
    if (a.crackle && this.ambNext.crackle < horizon) {
      const t = Math.max(this.ambNext.crackle, now + 0.05);
      const nPops = 2 + Math.floor(rand(0, 3));
      for (let i = 0; i < nPops; i++) {
        const tt = t + i * rand(0.02, 0.09);
        const n = ctx.createBufferSource();
        n.buffer = whiteNoise(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = rand(3800, 8200);
        const g = ctx.createGain();
        g.gain.setValueAtTime(rand(0.02, 0.05), tt);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05);
        n.connect(hp);
        hp.connect(g);
        g.connect(this.ambGain);
        n.start(tt, rand(0, 0.4));
        n.stop(tt + 0.07);
      }
      this.ambNext.crackle = t + rand(...a.crackle.every);
    }
    // crystal resonance — the outlands singing
    if (a.crystal && this.ambNext.crystal < horizon) {
      const t = Math.max(this.ambNext.crystal, now + 0.05);
      const f = pick([1319, 1568, 1760, 2093, 2637]);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g);
      g.connect(echoSend(ctx, this.ambGain, 0.36, 0.42));
      o.start(t);
      o.stop(t + 1.5);
      // a quiet partner a fifth up
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = f * 1.4983;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t + 0.24);
      g2.gain.linearRampToValueAtTime(0.02, t + 0.27);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      o2.connect(g2);
      g2.connect(echoSend(ctx, this.ambGain, 0.36, 0.42));
      o2.start(t + 0.24);
      o2.stop(t + 1.4);
      this.ambNext.crystal = t + rand(...a.crystal.every);
    }
  }

  private teardownAmb() {
    const ctx = this.bus()?.ctx;
    const g = this.ambGain;
    if (ctx && g) {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0.0001, t + 1.4);
    }
    const sources = this.ambSources;
    const deadline = (ctx?.currentTime ?? 0) + 1.6;
    for (const s of sources) {
      try {
        s.stop(deadline);
      } catch {
        /* already stopped */
      }
    }
    this.ambSources = [];
    this.ambGain = null;
  }

  /* ── experimental: player-driven instruments + phase clock ── */

  setExperimental(v: boolean, instant = false) {
    if (v === this.exp) return;
    this.exp = v;
    const b = this.bus();
    if (this.inst && b) {
      const t = b.ctx.currentTime;
      if (instant) {
        // offline renders open the action bus immediately (live keeps the smooth fade)
        this.inst.act.gain.cancelScheduledValues(t);
        this.inst.act.gain.setValueAtTime(v ? 0.9 : 0, t);
      } else {
        this.inst.act.gain.setTargetAtTime(v ? 0.9 : 0, t, 0.4);
      }
      if (v && this.phaseNextT < 0) this.phaseNextT = t + PHASE_SECONDS;
      if (!v) this.phaseNextT = -1;
      this.phase = 0;
      this.applyLayers(t, 1.2);
      // experimental drops the mode scores for the style background (and back)
      this.swapBed();
    }
  }

  /** The bed follows the audio system: classic = mode scores, experimental
   *  = style scores (and the aggressive boss variant mid-fight). */
  private bedDef(m: MusicMode): TrackDef {
    if (!this.exp) return TRACKS[m];
    return this.boss ? STYLE_BOSS_TRACKS[this.style] : STYLE_TRACKS[this.style];
  }

  /** Crossfade the running bed to whatever the current system/style wants. */
  private swapBed() {
    const b = this.bus();
    if (!this.inst || !b || !this.mode) return;
    const def = this.bedDef(this.mode);
    if (def === this.inst.def) return;
    const t = b.ctx.currentTime;
    this.inst.def = def;
    this.inst.step = 0;
    this.inst.bar = 0;
    this.sweep(b.ctx, this.inst.out, t, 0.9);
    this.applyLayers(t + 0.2, 0.8);
    if (def.initialIntensity > this.intensity) this.intensity = def.initialIntensity;
    this.teardownAmb();
    this.spawnAmb(b.ctx, def, b.ambBus, t + 0.1);
    this.ambNext = {
      thunder: t + rand(...(def.amb.thunder?.every ?? [1e9, 1e9])),
      crackle: t + rand(...(def.amb.crackle?.every ?? [1e9, 1e9])),
      crystal: t + rand(...(def.amb.crystal?.every ?? [1e9, 1e9])),
    };
  }

  /** Switch the musical preference — takes effect on the next step. */
  setStyle(s: MusicStyle) {
    if (s === this.style) return;
    this.style = s;
    const b = this.bus();
    if (this.inst && b) {
      this.inst.tone.frequency.setTargetAtTime(STYLE_TONE[s], b.ctx.currentTime, 0.3);
      this.styleCrackleT = b.ctx.currentTime + 0.2;
    }
    this.swapBed();
  }

  /** Musical answer to a game action — quantized onto the running beat. */
  /** Musical answer to a game action: an IMMEDIATE per-style transient now,
   *  then the beat-quantized response in the pocket — key/chord-aware,
   *  layering up as the combo builds. Returns false in classic mode. */
  action(
    kind: 'throw' | 'slash' | 'blink' | 'hit' | 'kill' | 'combo' | 'chest' | 'boss' | 'portal' | 'death' | 'pickup',
    level?: number,
  ): boolean {
    if (!this.exp) return false;
    const b = this.bus();
    if (!b || !this.inst || this.stopped || this.paused) return false;
    if (!this.fixed && b.ctx.state !== 'running') return false;
    const ctx = b.ctx;
    const now = ctx.currentTime;
    const gap =
      kind === 'hit' ? 0.1 :
      kind === 'kill' || kind === 'pickup' ? 0.12 :
      kind === 'slash' || kind === 'throw' || kind === 'blink' ? 0.14 :
      kind === 'combo' ? 0.5 :
      kind === 'chest' ? 0.3 : 0.6;
    if (now - (this.lastActionT[kind] ?? -9) < gap) return true; // experimental owns this sound
    this.lastActionT[kind] = now;
    const inst = this.inst;
    const st = this.style;
    const spb = 60 / inst.def.bpm / 4;
    const chord = inst.def.prog[inst.bar % inst.def.prog.length];
    const dest = inst.act;
    // immediate feedback — never waits for the scheduler
    this.actTransient(ctx, dest, st, kind);
    // land on the next 16th — and in the pocket with the swung hats
    let t = Math.max(now + 0.02, Math.ceil((now + 0.02) / spb) * spb);
    const stepIdx = Math.round(t / spb);
    if (st !== 'metal' && stepIdx % 4 === 2) t += spb * (st === 'jazz' ? 0.62 : 0.5);
    // arrangement-aware dynamics + chord-aware pitches
    const dyn = 0.85 + 0.3 * Math.min(1, this.intensity);
    const snap = (m: number) => this.snapChord(m, chord);
    const root = chord.r;
    switch (kind) {
      // throw — the blade leaves the hand: dusty cut / violin lift / pick scrape / Memphis cut
      case 'throw':
        if (st === 'hiphop') {
          this.actSnare(ctx, dest, t, 0.45 * dyn);
          this.actHat(ctx, dest, t + 0.03, false, 0.3);
        } else if (st === 'jazz') {
          this.actViolin(ctx, dest, t, snap(root + 24 + pick([0, 2, 4])), 0.4, 0.11 * dyn);
          this.actRide(ctx, dest, t, 0.22);
        } else if (st === 'metal') {
          this.actScrape(ctx, dest, t, 0.3);
          this.guitarLead(ctx, dest, root + 12, t, 0.16, true);
          this.guitarLead(ctx, dest, root + 19, t + 0.02, 0.14, true);
        } else {
          this.actScratch(ctx, dest, t, 0.26, 0.28 * dyn);
          this.cowbell(ctx, dest, midiHz(snap(root + 24)), t + 0.05, 0.2, 0.2);
          this.act808(ctx, dest, t, 150, 60, 0.16, 0.3);
        }
        break;
      // slash — the blade lands AS the beat: backbeat rimshot / brush+ride /
      // palm-muted chug / cowbell crack
      case 'slash':
        if (st === 'hiphop') {
          this.actSnare(ctx, dest, t, 0.36 * dyn);
          this.actKick(ctx, dest, t, 0.3);
          this.actHat(ctx, dest, t + 0.03, false, 0.26);
          if (this.comboN >= 5) this.actHat(ctx, dest, t + spb * 4, true, 0.22);
        } else if (st === 'jazz') {
          this.actSnare(ctx, dest, t, 0.17 * dyn);
          this.actRide(ctx, dest, t, 0.2);
          if (this.comboN >= 5) this.actRide(ctx, dest, t + spb * 4, 0.16);
        } else if (st === 'metal') {
          this.guitarLead(ctx, dest, root + 12, t, 0.13, true, true);
          this.actKick(ctx, dest, t, 0.38);
          this.actHat(ctx, dest, t, false, 0.22);
          if (this.comboN >= 5) this.actCrash(ctx, dest, t + spb * 4, 0.14);
        } else {
          this.cowbell(ctx, dest, midiHz(snap(root + 24)), t, 0.18, 0.22 * dyn);
          this.act808(ctx, dest, t, 165, 55, 0.18, 0.34);
          this.actSnare(ctx, dest, t + 0.01, 0.2);
          if (this.comboN >= 5) this.cowbell(ctx, dest, midiHz(snap(root + 31)), t + spb * 4, 0.2, 0.18);
        }
        break;
      // blink — teleport: bass answer / upright lift / whammy dive / 808 slide
      case 'blink':
        if (st === 'hiphop') {
          this.act808(ctx, dest, t, 140, 42, 0.5, 0.5);
          this.actZap(ctx, dest, t, 0.12);
        } else if (st === 'jazz') {
          this.act808(ctx, dest, t, 55, 98, 0.3, 0.3);
          this.actGliss(ctx, dest, t, snap(root + 24), snap(root + 36), 0.3, 0.12);
          this.actZap(ctx, dest, t, 0.14);
        } else if (st === 'metal') {
          this.actDive(ctx, dest, t, root + 36, 0.5, 0.3);
          this.actCrash(ctx, dest, t, 0.26);
          this.actZap(ctx, dest, t, 0.14);
        } else {
          this.act808(ctx, dest, t, 210, 40, 0.55, 0.55);
          this.cowbell(ctx, dest, midiHz(snap(root + 36)), t + 0.04, 0.2, 0.2);
          this.actZap(ctx, dest, t, 0.12);
        }
        break;
      // hit — the enemy's attack: dusty thud / cross-stick tap / double-kick / crushed crack
      // (level 2 = heavy/boss hit: bigger, plus a punctuation answer a beat later)
      case 'hit': {
        const hv = (level ?? 1) >= 2;
        if (st === 'hiphop') {
          this.actTom(ctx, dest, t, hv ? 120 : 96, hv ? 0.38 : 0.3);
          this.actKick(ctx, dest, t, hv ? 0.46 : 0.36);
          if (hv) this.act808(ctx, dest, t, 130, 46, 0.24, 0.36);
        } else if (st === 'jazz') {
          this.actSnare(ctx, dest, t, hv ? 0.22 : 0.15);
          this.actKick(ctx, dest, t, hv ? 0.24 : 0.16);
        } else if (st === 'metal') {
          this.actKick(ctx, dest, t, hv ? 0.6 : 0.5);
          this.actKick(ctx, dest, t + 0.05, hv ? 0.5 : 0.4);
          this.actHat(ctx, dest, t, false, 0.22);
          if (hv) this.guitarLead(ctx, dest, root, t, 0.2, true, true);
        } else {
          this.actSnare(ctx, dest, t, hv ? 0.3 : 0.24);
          this.act808(ctx, dest, t, hv ? 120 : 130, 55, hv ? 0.22 : 0.14, hv ? 0.42 : 0.34);
          if (hv) this.cowbell(ctx, dest, midiHz(snap(root + 24)), t, 0.16, 0.16, true);
        }
        if (hv) this.actCrash(ctx, dest, t + spb * 4, 0.14);
        break;
      }
      // kill — musical punctuation: 808 drop / ride+crash / power chord / cowbell+808
      case 'kill':
        if (st === 'hiphop') {
          this.act808(ctx, dest, t, 165, 38, 0.45, 0.5);
          this.actCrash(ctx, dest, t, 0.22);
          if (this.comboN >= 4) this.actStab(ctx, dest, t + spb * 4, snap(root), chord.q.slice(0, 3), 0.3, 0.15);
        } else if (st === 'jazz') {
          this.actCrash(ctx, dest, t, 0.28);
          this.actRide(ctx, dest, t + 0.04, 0.2);
          if (this.comboN >= 4) this.actStab(ctx, dest, t + spb * 4, snap(root), chord.q.slice(0, 3), 0.3, 0.16);
        } else if (st === 'metal') {
          this.actCrash(ctx, dest, t, 0.34);
          this.actTom(ctx, dest, t, 196, 0.3);
          this.guitarLead(ctx, dest, root + 12, t, 0.3, true);
          this.guitarLead(ctx, dest, root + 19, t, 0.3, true);
          if (this.comboN >= 4) this.actCrash(ctx, dest, t + spb * 4, 0.18);
        } else {
          this.cowbell(ctx, dest, midiHz(snap(root + 24)), t, 0.24, 0.26);
          this.cowbell(ctx, dest, midiHz(snap(root + 31)), t + 0.07, 0.22, 0.22);
          this.act808(ctx, dest, t, 185, 36, 0.5, 0.55);
          this.actCrash(ctx, dest, t, 0.2);
          if (this.comboN >= 4) this.cowbell(ctx, dest, midiHz(snap(root + 36)), t + spb * 4, 0.24, 0.2);
        }
        break;
      // combo — the player is COMPOSING: base phrase + layers as it climbs
      case 'combo': {
        const lvl = Math.max(1, Math.min(12, level ?? 3));
        this.comboN = lvl;
        if (st === 'hiphop') {
          this.actScratch(ctx, dest, t, 0.34, 0.3 * dyn);
          this.actStab(ctx, dest, t + 0.14, snap(root), chord.q.slice(0, 3), 0.2, 0.13);
        } else if (st === 'jazz') {
          [0, 2, 4, 7].forEach((o, i) => this.actPluck(ctx, dest, t + i * 0.05, snap(root + 24 + o), 0.1, 0.24));
        } else if (st === 'metal') {
          for (let i = 0; i < 8; i++) this.guitarLead(ctx, dest, snap(root + 12 + (i % 2) * 7), t + i * 0.045, 0.1, true, i % 2 === 1);
        } else {
          [0, 3, 5, 7, 10, 12].forEach((o, i) =>
            this.cowbell(ctx, dest, midiHz(snap(root + 24 + o)), t + i * 0.05, 0.16, 0.17 * dyn),
          );
          this.act808(ctx, dest, t, 150, 44, 0.3, 0.4);
        }
        // layer 1 (3+): extra percussion on the next beat — timbre, not volume
        if (lvl >= 3) {
          const t2 = t + spb * 4;
          if (st === 'jazz') this.actRide(ctx, dest, t2, 0.18);
          else if (st === 'metal') this.actCrash(ctx, dest, t2, 0.16);
          else if (st === 'phonk') this.cowbell(ctx, dest, midiHz(snap(root + 31)), t2, 0.22, 0.2);
          else this.actHat(ctx, dest, t2, true, 0.24);
        }
        // layer 2 (5+): harmony on the next downbeat
        if (lvl >= 5) {
          const t3 = t + spb * 8;
          const qs = chord.q.slice(0, 3);
          if (st === 'jazz') this.actStab(ctx, dest, t3, snap(root), qs, 0.3, 0.18);
          else if (st === 'metal') {
            this.guitarLead(ctx, dest, root + 12, t3, 0.34, true);
            this.guitarLead(ctx, dest, root + 19, t3, 0.34, true);
          } else if (st === 'phonk') {
            this.cowbell(ctx, dest, midiHz(snap(root + 24)), t3, 0.26, 0.22);
            this.act808(ctx, dest, t3, 170, 40, 0.4, 0.44);
          } else this.actStab(ctx, dest, t3, snap(root), qs, 0.26, 0.15);
        }
        // layer 3 (7+): a melodic fill in key, style-voiced
        if (lvl >= 7) {
          const run = [0, 1, 2, 3].map((i) => snap(root + 24 + chord.q[i % chord.q.length] + (i > 2 ? 12 : 0)));
          run.forEach((n, i) => {
            const tt = t + spb * (8 + i * 2);
            if (st === 'jazz') this.actPluck(ctx, dest, tt, n, 0.2, 0.12);
            else if (st === 'metal') this.guitarLead(ctx, dest, n, tt, 0.18, true);
            else if (st === 'phonk') this.cowbell(ctx, dest, midiHz(n), tt, 0.2, 0.18);
            else this.actPluck(ctx, dest, tt, n, 0.26, 0.12);
          });
        }
        // layer 4 (10+): the exceptional fill
        if (lvl >= 10) {
          const t4 = t + spb * 16;
          if (st === 'jazz') [0, 2, 4, 7, 11].forEach((o, i) => this.actPluck(ctx, dest, t4 + i * 0.045, snap(root + 36 + o), 0.14, 0.2));
          else if (st === 'metal') [0, 3, 5, 7].forEach((o, i) => this.guitarLead(ctx, dest, root + 24 + o, t4 + i * 0.05, 0.2, true));
          else if (st === 'phonk') {
            this.actScratch(ctx, dest, t4, 0.4, 0.32);
            [0, 3, 7, 12].forEach((o, i) => this.cowbell(ctx, dest, midiHz(snap(root + 36 + o)), t4 + i * 0.05, 0.2, 0.2));
          } else {
            this.actScratch(ctx, dest, t4, 0.4, 0.3);
            [0, 4, 7, 12].forEach((o, i) => this.actPluck(ctx, dest, t4 + i * 0.05, snap(root + 36 + o), 0.16, 0.2));
          }
        }
        break;
      }
      // chest — bell+sub / upright arpeggio / harmonic squeal / cowbell triplet
      case 'chest':
        if (st === 'hiphop') {
          this.actPluck(ctx, dest, t, snap(root + 36), 0.3, 0.1);
          this.act808(ctx, dest, t, 70, 48, 0.3, 0.3);
        } else if (st === 'jazz') {
          [0, 4, 7].forEach((o, i) => this.actPluck(ctx, dest, t + i * 0.06, snap(root - 12 + o), 0.26, 0.12));
        } else if (st === 'metal') {
          this.guitarLead(ctx, dest, root + 36, t, 0.3, true, false, true);
          this.actCrash(ctx, dest, t, 0.16);
        } else {
          [0, 3, 7].forEach((o, i) => this.cowbell(ctx, dest, midiHz(snap(root + 24 + o)), t + i * 0.06, 0.2, 0.2));
          this.act808(ctx, dest, t, 80, 46, 0.3, 0.36);
        }
        break;
      // boss — arrival fanfare accent per style
      case 'boss':
        if (st === 'hiphop') this.actHorn(ctx, dest, t, root + 12);
        else if (st === 'jazz') {
          this.actStab(ctx, dest, t, snap(root), chord.q.slice(0, 3), 0.3, 0.2);
          this.actStab(ctx, dest, t + 0.16, snap(root), [...chord.q, 11], 0.4, 0.17);
          this.actCrash(ctx, dest, t, 0.2);
        } else if (st === 'metal') {
          this.guitarLead(ctx, dest, root, t, 0.5, true);
          this.guitarLead(ctx, dest, root + 7, t, 0.5, true);
          for (let i = 0; i < 6; i++) this.actKick(ctx, dest, t + i * 0.07, 0.4);
          this.actCrash(ctx, dest, t + 0.1, 0.3);
        } else {
          this.cowbell(ctx, dest, midiHz(snap(root + 24)), t, 0.3, 0.3, true);
          this.cowbell(ctx, dest, midiHz(snap(root + 31)), t + 0.14, 0.28, 0.26, true);
          this.act808(ctx, dest, t, 195, 36, 0.7, 0.55);
          this.actCrash(ctx, dest, t, 0.22);
        }
        break;
      // portal — sub drop + bell / harp gliss / ringing chord / 808 dive
      case 'portal':
        if (st === 'hiphop') {
          this.act808(ctx, dest, t, 96, 44, 0.5, 0.45);
          this.actRide(ctx, dest, t + 0.05, 0.22);
          this.actPluck(ctx, dest, t + 0.1, snap(root + 36), 0.3, 0.1);
        } else if (st === 'jazz') {
          [0, 4, 7, 12, 16].forEach((o, i) => this.actPluck(ctx, dest, t + i * 0.05, snap(root + 24 + o), 0.3, 0.1));
          this.actRide(ctx, dest, t, 0.24);
        } else if (st === 'metal') {
          this.guitarLead(ctx, dest, root, t, 0.6, true);
          this.guitarLead(ctx, dest, root + 7, t, 0.6, true);
          this.actCrash(ctx, dest, t, 0.3);
        } else {
          this.act808(ctx, dest, t, 200, 38, 0.7, 0.5);
          this.cowbell(ctx, dest, midiHz(snap(root + 36)), t + 0.08, 0.3, 0.24, true);
          this.actScratch(ctx, dest, t + 0.16, 0.3, 0.26);
        }
        break;
      // death — tape stop / falling violin / feedback die-out / slow cowbell
      case 'death':
        if (st === 'hiphop') {
          this.act808(ctx, dest, t, 130, 40, 0.8, 0.42);
          this.actScratch(ctx, dest, t + 0.1, 0.5, 0.26);
        } else if (st === 'jazz') {
          this.actGliss(ctx, dest, t, snap(root + 24), snap(root + 10), 0.7, 0.13);
          this.actRide(ctx, dest, t, 0.2);
        } else if (st === 'metal') {
          this.actDive(ctx, dest, t, root + 36, 0.9, 0.3);
          this.guitarLead(ctx, dest, root, t + 0.1, 0.9, true, false, true);
          this.actCrash(ctx, dest, t, 0.3);
        } else {
          this.act808(ctx, dest, t, 140, 34, 1.0, 0.46);
          this.cowbell(ctx, dest, midiHz(snap(root + 24)), t + 0.12, 0.5, 0.18);
          this.actScratch(ctx, dest, t + 0.3, 0.5, 0.24);
        }
        break;
      // pickup — score orbs: bell+hat / ride ping / pinch harmonic / cowbell blip
      case 'pickup':
        if (st === 'hiphop') {
          this.actPluck(ctx, dest, t, snap(root + 36), 0.16, 0.07);
          this.actHat(ctx, dest, t, false, 0.14);
          this.actPluck(ctx, dest, t + 0.06, snap(root + 43), 0.12, 0.06);
        } else if (st === 'jazz') {
          this.actRide(ctx, dest, t, 0.14);
          this.actPluck(ctx, dest, t + 0.05, snap(root + 31), 0.1, 0.2);
        } else if (st === 'metal') {
          this.guitarLead(ctx, dest, root + 43, t, 0.14, true, false, true);
          this.actHat(ctx, dest, t, false, 0.16);
        } else {
          this.cowbell(ctx, dest, midiHz(snap(root + 36)), t, 0.15, 0.17);
          this.act808(ctx, dest, t, 190, 70, 0.1, 0.24);
        }
        break;
    }
    return true;
  }

  /** Snap a pitch to the nearest chord tone (key-aware cue voicing). */
  private snapChord(m: number, chord: Chord): number {
    const tones = [0, ...chord.q];
    let best = m;
    let bd = Infinity;
    for (let oct = -12; oct <= 48; oct += 12) {
      for (const q of tones) {
        const c = chord.r + 24 + q + oct;
        const d = Math.abs(c - m);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    }
    return best;
  }

  /** Immediate feedback layer — a short per-style transient that fires NOW,
   *  so the response never feels delayed while the grid waits. */
  private actTransient(ctx: AudioContext, dest: GainNode, st: MusicStyle, kind: string) {
    const t = ctx.currentTime + 0.005;
    const loud = kind === 'slash' || kind === 'kill' || kind === 'hit' || kind === 'boss' ? 1 : 0.6;
    if (st === 'jazz') {
      this.actSnare(ctx, dest, t, 0.09 * loud);
      this.actRide(ctx, dest, t, 0.07 * loud);
    } else if (st === 'metal') {
      this.actHat(ctx, dest, t, false, 0.4 * loud);
      this.actZap(ctx, dest, t, 0.08 * loud);
    } else if (st === 'phonk') {
      this.actHat(ctx, dest, t, false, 0.34 * loud);
      this.act808(ctx, dest, t, 230, 95, 0.06, 0.15 * loud);
    } else {
      this.actHat(ctx, dest, t, false, 0.32 * loud);
      this.actPluck(ctx, dest, t, 84, 0.05 * loud, 0.05);
    }
  }

  /* ── genre action primitives ── */

  /** One vinyl dust tick — the lofi signature under every preference. */
  private vinylTick(ctx: AudioContext, dest: GainNode, t: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = rand(2400, 5200);
    const g = ctx.createGain();
    g.gain.setValueAtTime(rand(0.012, 0.05), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rand(0.01, 0.05));
    n.connect(hp);
    hp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.5));
    n.stop(t + 0.06);
  }

  private actKick(ctx: AudioContext, dest: GainNode, t: number, gain = 0.5) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + 0.26);
  }

  private actSnare(ctx: AudioContext, dest: GainNode, t: number, gain = 0.4) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(bp);
    bp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.3));
    n.stop(t + 0.18);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    const og = ctx.createGain();
    og.gain.setValueAtTime(gain * 0.5, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og);
    og.connect(dest);
    o.start(t);
    o.stop(t + 0.12);
  }

  private actHat(ctx: AudioContext, dest: GainNode, t: number, open: boolean, gain = 0.3) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7500;
    const g = ctx.createGain();
    const dur = open ? 0.3 : 0.05;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp);
    hp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.4));
    n.stop(t + dur + 0.02);
  }

  private actCrash(ctx: AudioContext, dest: GainNode, t: number, gain = 0.3) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    n.connect(hp);
    hp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.3));
    n.stop(t + 0.9);
  }

  /** 808/sub glide — the hip-hop bass answer. */
  private act808(ctx: AudioContext, dest: GainNode, t: number, f0: number, f1: number, dur: number, gain = 0.5) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.setValueAtTime(gain, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Saw voice with optional drive and pitch bend — metal chugs, dives, stabs. */
  private actSaw(ctx: AudioContext, dest: GainNode, t: number, midi: number, dur: number, gain: number, drive = false, bendTo?: number) {
    const f = midiHz(midi);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    if (bendTo !== undefined) {
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(midiHz(bendTo), t + dur * 0.85);
    } else {
      o.frequency.value = f;
    }
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(drive ? 4200 : 2600, t);
    lp.frequency.exponentialRampToValueAtTime(drive ? 1400 : 900, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (drive) {
      const ws = ctx.createWaveShaper();
      ws.curve = this.driveCurve();
      o.connect(lp);
      lp.connect(ws);
      ws.connect(g);
    } else {
      o.connect(lp);
      lp.connect(g);
    }
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private driveCurve(): Float32Array<ArrayBuffer> {
    if (!this._driveCurve) {
      const n = 1024;
      const c = new Float32Array(new ArrayBuffer(n * 4));
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        c[i] = Math.tanh(x * 2.4);
      }
      this._driveCurve = c;
    }
    return this._driveCurve;
  }
  private _driveCurve?: Float32Array<ArrayBuffer>;

  /** Vinyl scratch — band-passed noise wobbling back and forth. */
  private actScratch(ctx: AudioContext, dest: GainNode, t: number, dur: number, gain: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(700, t);
    bp.Q.value = 2.2;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 9;
    const lf = ctx.createGain();
    lf.gain.value = 900;
    lfo.connect(lf);
    lf.connect(bp.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.setValueAtTime(gain, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp);
    bp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.4));
    lfo.start(t);
    n.stop(t + dur + 0.03);
    lfo.stop(t + dur + 0.03);
  }

  /** Ride cymbal ping — jazz's metallic shimmer. */
  private actRide(ctx: AudioContext, dest: GainNode, t: number, gain: number) {
    for (const f of [1180, 2450]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain * (f > 2000 ? 0.5 : 1), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g);
      g.connect(dest);
      o.start(t);
      o.stop(t + 0.55);
    }
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gain * 0.6, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    n.start(t, rand(0, 0.2));
    n.stop(t + 0.4);
  }

  /** Brass-ish chord stab — jazz big band and general punches. */
  private actStab(ctx: AudioContext, dest: GainNode, t: number, root: number, qs: number[], dur: number, gain: number) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    g.connect(dest);
    for (const q of qs) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midiHz(root + q);
      o.detune.value = rand(-6, 6);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.04);
    }
  }

  /** Pick scrape — noise sweeping up the strings. */
  private actScrape(ctx: AudioContext, dest: GainNode, t: number, gain: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(800, t);
    hp.frequency.exponentialRampToValueAtTime(7000, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(hp);
    hp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.2));
    n.stop(t + 0.18);
  }

  /** Whammy dive — two octaves down with drive. */
  private actDive(ctx: AudioContext, dest: GainNode, t: number, midi: number, dur: number, gain: number) {
    this.actSaw(ctx, dest, t, midi, dur, gain, true, midi - 24);
  }

  /** Hip-hop airhorn — three bent honks. */
  private actHorn(ctx: AudioContext, dest: GainNode, t: number, midi: number) {
    for (let i = 0; i < 3; i++) {
      const t0 = t + i * 0.18;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.03);
      g.gain.setValueAtTime(0.16, t0 + 0.11);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      lp.connect(g);
      g.connect(dest);
      for (const det of [0, 7, 12]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(midiHz(midi + det - 3), t0);
        o.frequency.exponentialRampToValueAtTime(midiHz(midi + det), t0 + 0.05);
        o.connect(lp);
        o.start(t0);
        o.stop(t0 + 0.18);
      }
    }
  }

  /** Studio violin: detuned saw pair with vibrato, softened top. */
  private actViolin(ctx: AudioContext, dest: GainNode, t: number, midi: number, dur: number, gain: number) {
    const f = midiHz(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.035);
    g.gain.setValueAtTime(gain, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;
    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 5.4;
    const vibG = ctx.createGain();
    vibG.gain.value = 7;
    vib.connect(vibG);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      vibG.connect(o.detune);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    vib.start(t);
    vib.stop(t + dur + 0.05);
    lp.connect(g);
    g.connect(dest);
  }

  /** Rising violin glissando — the teleport lift. */
  private actGliss(ctx: AudioContext, dest: GainNode, t: number, m0: number, m1: number, dur: number, gain: number) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3800;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(midiHz(m0), t);
    o.frequency.exponentialRampToValueAtTime(midiHz(m1), t + dur * 0.85);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.detune.value = 8;
    o2.frequency.setValueAtTime(midiHz(m0), t);
    o2.frequency.exponentialRampToValueAtTime(midiHz(m1), t + dur * 0.85);
    o.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    o2.start(t);
    o2.stop(t + dur + 0.05);
  }

  /** Lightning crackle + sub thump — the Stormblade teleport sound. */
  private actZap(ctx: AudioContext, dest: GainNode, t: number, gain = 0.4) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6500, t);
    hp.frequency.exponentialRampToValueAtTime(900, t + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    n.connect(hp);
    hp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.4));
    n.stop(t + 0.3);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const og = ctx.createGain();
    og.gain.setValueAtTime(gain * 0.7, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(og);
    og.connect(dest);
    o.start(t);
    o.stop(t + 0.2);
  }

  /** Electric-guitar pluck: bitey attack, quick lowpass decay. */
  private actPluck(ctx: AudioContext, dest: GainNode, t: number, midi: number, gain = 0.13, dur = 0.24) {
    const f = midiHz(midi);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = f * 2;
    const bite = ctx.createGain();
    bite.gain.value = 0.05;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp);
    o2.connect(bite);
    bite.connect(lp);
    lp.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.03);
    o2.start(t);
    o2.stop(t + dur + 0.03);
  }

  /** Action drum — tuned tom for hits and kills. */
  private actTom(ctx: AudioContext, dest: GainNode, t: number, f: number, gain = 0.24) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + 0.22);
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gain * 0.35, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    n.start(t, rand(0, 0.3));
    n.stop(t + 0.05);
  }

  /** QA/debug snapshot of scheduler state. */
  debugState() {
    return {
      mode: this.mode,
      step: this.inst?.step ?? -1,
      bar: this.inst?.bar ?? -1,
      nextT: this.inst?.nextT ?? -1,
      intensity: this.intensity,
      danger: this.danger,
      boss: this.boss,
      bossPending: this.bossPending,
      paused: this.paused,
      stopped: this.stopped,
      ambSources: this.ambSources.length,
      exp: this.exp,
      phase: this.phase,
      phaseNextT: this.phaseNextT,
      style: this.style,
      bed: this.inst
        ? this.exp
          ? `style:${this.style}${this.boss ? ':boss' : ''}`
          : `mode:${this.mode ?? '-'}`
        : 'none',
    };
  }

  /** QA: force the phase transition to fire on the next tick. */
  debugPhase() {
    const b = this.bus();
    if (b) this.phaseNextT = b.ctx.currentTime + 0.05;
  }

  /** QA: silence the bed so an action render measures only the action voice. */
  debugMuteMusic() {
    // pure action-cue renders: bed, ambience and vinyl dust all out of the way
    this.styleCrackleT = -1;
    this.teardownAmb();
    if (this.inst) {
      for (const id of ALL_LAYERS) {
        const g = this.inst.layers[id];
        g.gain.cancelScheduledValues(0);
        g.gain.value = 0;
      }
      // keep the bus wide open — the action layer rides it, not the bed
      this.inst.out.gain.cancelScheduledValues(0);
      this.inst.out.gain.value = 1;
    }
  }
}

/**
 * QA: render an experimental action response (track bed muted) — the zap,
 * violin lift and plucks land on the same offline timeline.
 */
export async function renderActionOffline(
  kind: 'throw' | 'slash' | 'blink' | 'hit' | 'kill' | 'combo' | 'chest' | 'boss' | 'portal' | 'death' | 'pickup',
  mode: MusicMode = 'battle',
  seconds = 2,
  style?: MusicStyle,
  level?: number,
): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : undefined;
  if (!OAC) throw new Error('no OfflineAudioContext');
  const ctx = new OAC(2, Math.ceil(44100 * seconds), 44100);
  const engine = new MusicEngine(ctx as unknown as AudioContext);
  if (style) engine.setStyle(style);
  engine.start(mode);
  engine.setExperimental(true, true);
  engine.debugMuteMusic();
  engine.action(kind, level);
  engine.renderOffline(seconds);
  return ctx.startRendering();
}

/** Offline QA renderer — pre-schedules `seconds` of a mode for analysis. */
export async function renderMusicOffline(
  mode: MusicMode,
  seconds: number,
  style?: MusicStyle,
  exp?: boolean,
  boss?: boolean,
  intensity?: number,
): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
  if (!OAC) throw new Error('no OfflineAudioContext');
  const ctx = new OAC(2, Math.floor(44100 * seconds), 44100);
  const engine = new MusicEngine(ctx as unknown as AudioContext);
  if (style) engine.setStyle(style);
  if (exp) engine.setExperimental(true, true);
  engine.start(mode);
  if (boss) engine.setBoss(true); // flips + swaps to the boss beat on the bar line
  engine.setIntensity(
    intensity ?? (mode === 'menu' || mode === 'outlands' || mode === 'word' ? 0.6 : 0.85),
  );
  engine.renderOffline(seconds);
  return ctx.startRendering();
}
