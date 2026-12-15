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

const fourFloor = B(0, 4, 8, 12);
const snare24 = B(4, 12);
const hats8 = B(0, 2, 4, 6, 8, 10, 12, 14);
const hats16 = B(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15);

const bar = (hits: number[], len = 16): Pat => {
  const p: Pat = new Array(len).fill(REST);
  for (const h of hits) p[h] = 0;
  return p;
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
  step: number;
  bar: number;
  nextT: number;
  dying: boolean;
};

/** Experimental arrangement phases — cycled every PHASE_SECONDS, crossfaded. */
const PHASE_SECONDS = 180;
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
    this.intensity = TRACKS[m].initialIntensity;
    this.inst = this.spawn(b.ctx, TRACKS[m], b.musicBus, t0);
    this.spawnAmb(b.ctx, TRACKS[m], b.ambBus, t0);
    this.applyLayers(b.ctx.currentTime + 0.1);
    this.phaseNextT = this.exp ? t0 + PHASE_SECONDS : -1;
    this.ambNext = {
      thunder: t0 + rand(...TRACKS[m].amb.thunder?.every ?? [1e9, 1e9]),
      crackle: t0 + rand(...TRACKS[m].amb.crackle?.every ?? [1e9, 1e9]),
      crystal: t0 + rand(...TRACKS[m].amb.crystal?.every ?? [1e9, 1e9]),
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
    duckMusic(0.3, on ? 0.7 : 0.3, 1.0);
    if (on && this.exp) {
      // electrical fanfare — the boss arrives crackling
      const ctx = b.ctx;
      const t0 = ctx.currentTime + 0.05;
      const dest = this.inst.act;
      for (let i = 0; i < 4; i++) this.actZap(ctx, dest, t0 + i * 0.13, 0.4 - i * 0.06);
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
    out.connect(dest);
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
    return { def, out, layers, act, step: 0, bar: 0, nextT: t0, dying: false };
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
    // smooth ramp across0.15 intensity above the threshold
    const k = Math.min(1, (this.intensity - min) / 0.15);
    return base * (0.35 + 0.65 * k) * ph;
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
    this.tickAmb(ctx, horizon);
  }

  private scheduleStep(ctx: AudioContext, inst: Live, t: number) {
    const { def } = inst;
    const s = inst.step;
    const chord = def.prog[inst.bar % def.prog.length];
    const L = inst.layers;
    const boss = this.boss;

    // ── drums
    const kickHit = def.drums.kick?.[inst.bar % def.drums.kick.length]?.[s];
    if (kickHit !== undefined && kickHit >= 0) this.kick(ctx, L.drums, t, boss ? 1.15 : 1);
    const snareHit = def.drums.snare?.[inst.bar % def.drums.snare.length]?.[s];
    if (snareHit !== undefined && snareHit >= 0) this.snare(ctx, L.drums, t, boss ? 1.1 : 1);
    const tomHit = def.drums.toms?.[inst.bar % def.drums.toms.length]?.[s];
    if (tomHit !== undefined && tomHit >= 0) this.tom(ctx, L.drums, t, 130 - inst.bar * 4);
    const hatHit = def.drums.hats?.[inst.bar % def.drums.hats.length]?.[s];
    if (hatHit !== undefined && hatHit >= 0) this.hat(ctx, L.hats, t, false, boss && s % 2 === 1 ? 1.2 : 1);
    const openHit = def.drums.open?.[inst.bar % def.drums.open.length]?.[s];
    if (openHit !== undefined && openHit >= 0) this.hat(ctx, L.hats, t, true, 1);
    if (boss && s % 4 === 2) this.hat(ctx, L.hats, t, false, 0.7); // boss double-time shimmer

    // ── bass (offset from chord root)
    const bOff = def.bass[inst.bar % def.bass.length]?.[s];
    if (bOff !== undefined && bOff >= 0) {
      this.bassNote(ctx, L.bass, chord.r - 12 + bOff, t, (60 / def.bpm / 4) * 1.9, boss);
    }

    // ── arp (index into chord tones, octave up)
    const aIdx = def.arp?.[inst.bar % def.arp.length]?.[s];
    if (aIdx !== undefined && aIdx >= 0) {
      const tone = chord.r + 24 + chord.q[aIdx % chord.q.length];
      this.pluck(ctx, L.arp, midiHz(tone), t, 0.22);
    }

    // ── lead (absolute midi)
    const ln = def.lead?.[inst.bar % def.lead.length]?.[s];
    if (ln !== undefined && ln > 0) {
      this.leadNote(ctx, L.lead, ln, t, (60 / def.bpm / 4) * 3.2, boss);
    }

    // ── pad: retrigger on bar starts (long chords)
    if (s === 0) {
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
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + 0.26);
    // beater click
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16 * vel, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    n.start(t, 0.01);
    n.stop(t + 0.03);
  }

  private snare(ctx: AudioContext, dest: GainNode, t: number, vel: number) {
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(bp);
    bp.connect(g);
    g.connect(dest);
    n.start(t, rand(0, 0.3));
    n.stop(t + 0.18);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 190;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.24 * vel, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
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
    hp.frequency.value = 7800;
    const g = ctx.createGain();
    const dur = open ? 0.16 : 0.035;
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
    const f = midiHz(m);
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = drive ? 'square' : 'sawtooth';
    o2.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(drive ? 900 : 620, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(drive ? 0.5 : 0.4, t + 0.006);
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
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(750, t);
    lp.frequency.linearRampToValueAtTime(1250, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(700, t + dur);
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
        o.type = 'sawtooth';
        o.frequency.value = midiHz(m);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.4);
      }
    }
  }

  private pluck(ctx: AudioContext, dest: GainNode, f: number, t: number, dur: number) {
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
    const f = midiHz(m);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(drive ? 0.3 : 0.24, t + 0.012);
    g.gain.setValueAtTime(drive ? 0.3 : 0.24, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(drive ? 3800 : 2600, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    lp.connect(g);
    g.connect(echoSend(ctx, dest, 0.3, 0.32));
    for (const det of [-9, 9]) {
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
    o2.frequency.value = f * 2;
    const og = ctx.createGain();
    og.gain.value = 0.05;
    o2.connect(og);
    og.connect(lp);
    o2.start(t);
    o2.stop(t + dur + 0.04);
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

  setExperimental(v: boolean) {
    if (v === this.exp) return;
    this.exp = v;
    const b = this.bus();
    if (this.inst && b) {
      const t = b.ctx.currentTime;
      this.inst.act.gain.setTargetAtTime(v ? 0.9 : 0, t, 0.4);
      if (v && this.phaseNextT < 0) this.phaseNextT = t + PHASE_SECONDS;
      if (!v) this.phaseNextT = -1;
      this.phase = 0;
      this.applyLayers(t, 1.2);
    }
  }

  /** Musical answer to a game action — quantized onto the running beat. */
  action(kind: 'throw' | 'slash' | 'blink' | 'hit' | 'kill' | 'combo' | 'chest' | 'boss') {
    if (!this.exp) return;
    const b = this.bus();
    if (!b || !this.inst || this.stopped || this.paused) return;
    if (!this.fixed && b.ctx.state !== 'running') return;
    const ctx = b.ctx;
    const now = ctx.currentTime;
    const gap = kind === 'hit' ? 0.1 : kind === 'kill' ? 0.12 : kind === 'slash' || kind === 'throw' || kind === 'blink' ? 0.14 : kind === 'combo' ? 0.5 : kind === 'chest' ? 0.3 : 0.6;
    if (now - (this.lastActionT[kind] ?? -9) < gap) return;
    this.lastActionT[kind] = now;
    const inst = this.inst;
    const spb = 60 / inst.def.bpm / 4;
    // land on the next 16th so combat plays the track instead of fighting it
    const t = Math.max(now + 0.02, Math.ceil((now + 0.02) / spb) * spb);
    const dest = inst.act;
    const root = inst.def.prog[inst.bar % inst.def.prog.length].r;
    const minor = [0, 3, 5, 7, 10];
    switch (kind) {
      case 'throw': // sword airborne — violin arc + a thread of lightning
        this.actViolin(ctx, dest, t, root + 24 + pick([0, 2, 4]), 0.42, 0.12);
        this.actZap(ctx, dest, t, 0.18);
        break;
      case 'slash': // power-chord pluck
        this.actPluck(ctx, dest, t, root + 12, 0.12, 0.2);
        this.actPluck(ctx, dest, t + 0.006, root + 19, 0.09, 0.2);
        break;
      case 'blink': { // the signature: lightning strike + violin lift
        this.actZap(ctx, dest, t, 0.42);
        this.actGliss(ctx, dest, t, root + 24, root + 36, 0.3, 0.13);
        break;
      }
      case 'hit':
        this.actTom(ctx, dest, t, 150, 0.2);
        break;
      case 'kill':
        this.actTom(ctx, dest, t, 196, 0.26);
        this.actPluck(ctx, dest, t + 0.02, root + 36, 0.07, 0.3);
        break;
      case 'combo':
        for (let i = 0; i < 4; i++) this.actPluck(ctx, dest, t + i * 0.055, root + 24 + minor[i], 0.1, 0.26);
        break;
      case 'chest':
        [0, 4, 7].forEach((o, i) => this.actPluck(ctx, dest, t + i * 0.06, root + 28 + o, 0.09, 0.3));
        break;
      case 'boss':
        this.actZap(ctx, dest, t, 0.5);
        this.actZap(ctx, dest, t + 0.09, 0.3);
        this.actPluck(ctx, dest, t + 0.03, root, 0.14, 0.34);
        break;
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
    };
  }

  /** QA: force the phase transition to fire on the next tick. */
  debugPhase() {
    const b = this.bus();
    if (b) this.phaseNextT = b.ctx.currentTime + 0.05;
  }

  /** QA: silence the bed so an action render measures only the action voice. */
  debugMuteMusic() {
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
  kind: 'throw' | 'slash' | 'blink' | 'hit' | 'kill' | 'combo' | 'chest' | 'boss',
  mode: MusicMode = 'battle',
  seconds = 2,
): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : undefined;
  if (!OAC) throw new Error('no OfflineAudioContext');
  const ctx = new OAC(2, Math.ceil(44100 * seconds), 44100);
  const engine = new MusicEngine(ctx as unknown as AudioContext);
  engine.start(mode);
  engine.setExperimental(true);
  engine.debugMuteMusic();
  engine.action(kind);
  engine.renderOffline(seconds);
  return ctx.startRendering();
}

/** Offline QA renderer — pre-schedules `seconds` of a mode for analysis. */
export async function renderMusicOffline(mode: MusicMode, seconds: number): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
  if (!OAC) throw new Error('no OfflineAudioContext');
  const ctx = new OAC(2, Math.floor(44100 * seconds), 44100);
  const engine = new MusicEngine(ctx as unknown as AudioContext);
  engine.start(mode);
  engine.setIntensity(mode === 'menu' || mode === 'outlands' || mode === 'word' ? 0.6 : 0.85);
  engine.renderOffline(seconds);
  return ctx.startRendering();
}
