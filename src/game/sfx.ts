/** Stormblade SFX — layered, textured electronic sound design.
 *  Every sound = transient + body + texture, with per-shot randomization
 *  so repeated triggers never sound identical. Public API is stable for
 *  the engine; optional args add class/context personalities. */

import type { MusicStyle } from './music';
import {
  ensureBus,
  grabVoice,
  releaseVoice,
  whiteNoise,
  brownNoise,
  rand,
  pick,
  echoSend,
  levels,
  applyLevels,
  SFX_BOOST,
  duckMusic,
} from './audio-core';

type Ctx = AudioContext;

type UiVariant = 'select' | 'hover' | 'back' | 'open' | 'claim' | 'deny';

/** Every user-mutable audio cue — settings › Advanced Audio toggles these. */
export type SfxCue =
  | 'music' | 'throw' | 'slash' | 'return' | 'hit' | 'kill' | 'teleport'
  | 'score' | 'combo' | 'chest' | 'boss' | 'portal' | 'wave' | 'hurt'
  | 'heal' | 'charge' | 'ui' | 'death';
export const SFX_CUES: SfxCue[] = [
  'music', 'throw', 'slash', 'return', 'hit', 'kill', 'teleport', 'score',
  'combo', 'chest', 'boss', 'portal', 'wave', 'hurt', 'heal', 'charge', 'ui', 'death',
];

export class SFX {
  /** Cues switched off in Advanced Audio. Default: none (all audible). */
  private off = new Set<string>();
  setCues(off: string[]) {
    this.off = new Set(off);
  }
  private on(c: string) {
    return !this.off.has(c);
  }

  ctx: Ctx | null = null;
  /** sfx bus input — kept public for compatibility */
  master: GainNode | null = null;
  muted = false;
  private offline = false;
  private last: Record<string, number> = {};
  /** Current genre — every classic cue is voiced for it. */
  private st: MusicStyle = 'hiphop';

  setStyle(s: MusicStyle) {
    this.st = s;
  }

  constructor(fixedCtx?: AudioContext) {
    if (fixedCtx) this.bind(fixedCtx, true);
  }

  /** Create/attach the shared bus (browser) — also resumes on gesture. */
  init() {
    if (this.ctx) {
      if (!this.offline && this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const bus = ensureBus();
    if (!bus) return;
    this.bind(bus.ctx, false);
  }

  private bind(ctx: Ctx, offline: boolean) {
    this.ctx = ctx;
    this.offline = offline;
    if (offline) {
      // standalone chain mirroring realtime (sfx boost × master trim → comp)
      const out = ctx.createGain();
      out.gain.value = 0.9 * SFX_BOOST;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 5;
      out.connect(comp);
      comp.connect(ctx.destination);
      this.master = out;
    } else {
      this.master = ensureBus()?.sfxBus ?? null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    levels.muted = m;
    applyLevels();
    if (this.offline && this.master) this.master.gain.value = m ? 0 : 0.9 * SFX_BOOST;
  }

  /** Volume trims applied by the settings system. */
  setLevels(master: number, sfxVol: number, muted: boolean) {
    this.muted = muted;
    levels.master = master;
    levels.sfx = sfxVol;
    levels.muted = muted;
    applyLevels();
    if (this.offline && this.master) this.master.gain.value = muted ? 0 : 0.9 * SFX_BOOST * sfxVol;
  }

  private throttle(key: string, ms: number) {
    const t = performance.now();
    if (this.last[key] && t - this.last[key] < ms) return true;
    this.last[key] = t;
    return false;
  }

  private ready(cap = 26): { ctx: Ctx; out: GainNode } | null {
    this.init();
    if (!this.ctx || !this.master || this.muted) return null;
    if (!grabVoice(cap)) return null;
    return { ctx: this.ctx, out: this.master };
  }

  /* ───────────────────────────── synthesis helpers ───────────────────── */

  private tone(
    r: { ctx: Ctx; out: GainNode },
    o: {
      type?: OscillatorType;
      f0: number;
      f1?: number;
      dur: number;
      gain?: number;
      delay?: number;
      a?: number;
      detune?: number;
      dest?: AudioNode;
    },
  ) {
    const { ctx } = r;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + o.dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const peak = o.gain ?? 0.1;
    const atk = Math.min(o.a ?? 0.004, o.dur * 0.4);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    g.connect(o.dest ?? r.out);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.03);
  }

  private noise(
    r: { ctx: Ctx; out: GainNode },
    o: {
      dur: number;
      f0: number;
      f1?: number;
      q?: number;
      type?: BiquadFilterType;
      gain?: number;
      delay?: number;
      a?: number;
      brown?: boolean;
      dest?: AudioNode;
    },
  ) {
    const { ctx } = r;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = o.brown ? brownNoise(ctx) : whiteNoise(ctx);
    src.loop = true;
    src.playbackRate.value = rand(0.92, 1.08);
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + o.dur);
    f.Q.value = o.q ?? 1.1;
    const g = ctx.createGain();
    const peak = o.gain ?? 0.1;
    const atk = Math.min(o.a ?? 0.003, o.dur * 0.4);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.dest ?? r.out);
    src.start(t0, rand(0, 0.4));
    src.stop(t0 + o.dur + 0.03);
  }

  /** FM bell — crystalline, bright, rewarding. */
  private bell(
    r: { ctx: Ctx; out: GainNode },
    f: number,
    dur: number,
    gain = 0.1,
    delay = 0,
    ratio = 3.01,
    index = 2.4,
    dest?: AudioNode,
  ) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = f * ratio;
    const modG = ctx.createGain();
    modG.gain.setValueAtTime(f * index, t0);
    modG.gain.exponentialRampToValueAtTime(f * 0.02, t0 + dur * 0.7);
    mod.connect(modG);
    modG.connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    car.connect(g);
    g.connect(dest ?? r.out);
    car.start(t0);
    mod.start(t0);
    car.stop(t0 + dur + 0.03);
    mod.stop(t0 + dur + 0.03);
  }

  /** Electric zap: detuned saw sweep + noise crackle. */
  private zap(
    r: { ctx: Ctx; out: GainNode },
    f0: number,
    f1: number,
    dur: number,
    gain = 0.08,
    delay = 0,
  ) {
    this.tone(r, { type: 'sawtooth', f0, f1, dur, gain, delay, a: 0.002 });
    this.tone(r, { type: 'square', f0: f0 * 1.005, f1: f1 * 1.01, dur: dur * 0.85, gain: gain * 0.5, delay });
    this.noise(r, {
      dur: dur * 0.7,
      f0: Math.min(9000, f0 * 4),
      f1: Math.min(9000, f1 * 5),
      q: 0.8,
      type: 'highpass',
      gain: gain * 0.55,
      delay,
    });
  }

  /** Sub drop — controlled low-frequency impact. */
  private sub(r: { ctx: Ctx; out: GainNode }, f0: number, f1: number, dur: number, gain = 0.14, delay = 0) {
    this.tone(r, { type: 'sine', f0, f1, dur, gain, delay, a: 0.004 });
  }

  /** Airy movement texture. */
  private whoosh(
    r: { ctx: Ctx; out: GainNode },
    f0: number,
    f1: number,
    dur: number,
    gain = 0.08,
    delay = 0,
  ) {
    this.noise(r, { dur, f0, f1, q: 1.6, gain, delay, a: dur * 0.35 });
  }

  private sparkles(r: { ctx: Ctx; out: GainNode }, n: number, gain = 0.045, spread = 0.16) {
    for (let i = 0; i < n; i++) {
      this.noise(r, {
        dur: 0.03,
        f0: rand(5200, 9500),
        q: 3,
        type: 'highpass',
        gain: gain * rand(0.6, 1.2),
        delay: rand(0, spread),
      });
    }
  }

  /* ─────────────────────── genre primitives ─────────────────────── */

  /** Soft-clip waveshaper — saturation for808s, phonk crunch, guitar drive. */
  private drive(ctx: Ctx, k = 2.6): WaveShaperNode {
    const ws = ctx.createWaveShaper();
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(x * k);
    }
    ws.curve = c;
    ws.oversample = '2x';
    return ws;
  }

  /** Vinyl scratch — stuttering bandpass noise with a pitch sweep. */
  private scratch(r: { ctx: Ctx; out: GainNode }, dur: number, gain = 0.2, delay = 0) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoise(ctx);
    src.loop = true;
    src.playbackRate.setValueAtTime(rand(0.55, 0.8), t0);
    src.playbackRate.linearRampToValueAtTime(rand(1.5, 2.0), t0 + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2800, t0);
    f.frequency.exponentialRampToValueAtTime(850, t0 + dur);
    f.Q.value = 2.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.006);
    // rhythmic stutter — the cut
    const steps = Math.max(2, Math.round(dur / 0.045));
    for (let i = 1; i < steps; i++) {
      const tt = t0 + (dur * i) / steps;
      g.gain.setValueAtTime(gain * (i % 2 === 0 ? 0.25 : 0.9), tt);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(r.out);
    src.start(t0, rand(0, 0.3));
    src.stop(t0 + dur + 0.03);
  }

  /** Phonk cowbell — inharmonic squares through a resonant bandpass. */
  private cow(r: { ctx: Ctx; out: GainNode }, f: number, dur: number, gain = 0.12, delay = 0, grit = false) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(5200, Math.max(900, f * 2.6));
    bp.Q.value = 1.3;
    if (grit) {
      const ws = this.drive(ctx, 3.4);
      bp.connect(ws);
      ws.connect(g);
    } else {
      bp.connect(g);
    }
    g.connect(r.out);
    for (const mult of [1, 1.476]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f * mult;
      const og = ctx.createGain();
      og.gain.value = mult === 1 ? 0.5 : 0.3;
      o.connect(og);
      og.connect(bp);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    }
  }

  /** Distorted electric guitar note — layered saws, drive, pick transient,
   *  palm-mute filter drop, optional pinch harmonic. */
  private gtr(
    r: { ctx: Ctx; out: GainNode },
    o: { f: number; dur: number; gain?: number; delay?: number; mute?: boolean; harm?: boolean },
  ) {
    const { ctx } = r;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const gain = o.gain ?? 0.14;
    const mute = o.mute ?? false;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.linearRampToValueAtTime(gain, t0 + 0.004);
    out.gain.setValueAtTime(gain, t0 + o.dur * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    const pre = ctx.createGain();
    pre.gain.value = 1;
    const ws = this.drive(ctx, 3.2);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    const c0 = mute ? Math.min(5200, o.f * 7) : Math.min(7600, Math.max(1600, o.f * 10));
    const c1 = mute ? Math.min(1300, o.f * 2) : Math.min(4200, Math.max(900, o.f * 4));
    tone.frequency.setValueAtTime(c0, t0);
    tone.frequency.exponentialRampToValueAtTime(Math.max(200, c1), t0 + Math.max(0.04, o.dur * 0.7));
    pre.connect(ws);
    ws.connect(tone);
    tone.connect(out);
    out.connect(r.out);
    for (const det of [-9, 9]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = o.f;
      osc.detune.value = det;
      osc.connect(pre);
      osc.start(t0);
      osc.stop(t0 + o.dur + 0.05);
    }
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = o.f * 0.5;
    const subG = ctx.createGain();
    subG.gain.value = 0.22;
    sub.connect(subG);
    subG.connect(pre);
    sub.start(t0);
    sub.stop(t0 + o.dur + 0.05);
    // pick transient
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.02);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(pre);
    n.start(t0, rand(0, 0.2));
    n.stop(t0 + 0.04);
    if (o.harm) {
      const so = ctx.createOscillator();
      so.type = 'sine';
      so.frequency.value = o.f * 4;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t0);
      sg.gain.linearRampToValueAtTime(gain * 0.6, t0 + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.9, o.dur * 1.6));
      so.connect(sg);
      sg.connect(out);
      so.start(t0);
      so.stop(t0 + Math.min(0.95, o.dur * 1.6) + 0.05);
    }
  }

  /** Brass stab — filtered saw with a punchy envelope (jazz horns). */
  private brass(r: { ctx: Ctx; out: GainNode }, f: number, dur: number, gain = 0.1, delay = 0) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(6500, f * 6), t0);
    lp.frequency.exponentialRampToValueAtTime(Math.max(700, f * 2.4), t0 + dur);
    lp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.setValueAtTime(gain, t0 + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    lp.connect(g);
    g.connect(r.out);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + dur + 0.04);
    }
  }

  /** Upright bass pluck — body click + warm triangle with fast decay. */
  private upright(r: { ctx: Ctx; out: GainNode }, f: number, dur: number, gain = 0.12, delay = 0) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(r.out);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const o2g = ctx.createGain();
    o2g.gain.setValueAtTime(gain * 0.4, t0);
    o2g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.2, dur));
    o2.connect(o2g);
    o2g.connect(g);
    o2.start(t0);
    o2.stop(t0 + Math.min(0.25, dur) + 0.03);
    // string click
    const n = ctx.createBufferSource();
    n.buffer = whiteNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(5000, f * 8);
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gain * 0.5, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(r.out);
    n.start(t0, rand(0, 0.2));
    n.stop(t0 + 0.05);
  }

  /** Rhodes e-piano — sine body + bell partial through a closing filter. */
  private rhodes(r: { ctx: Ctx; out: GainNode }, f: number, dur: number, gain = 0.1, delay = 0, dest?: AudioNode) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, t0);
    lp.frequency.exponentialRampToValueAtTime(1100, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    lp.connect(g);
    g.connect(dest ?? r.out);
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = f;
    o1.connect(lp);
    o1.start(t0);
    o1.stop(t0 + dur + 0.04);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 3.01;
    const o2g = ctx.createGain();
    o2g.gain.setValueAtTime(gain * 0.5, t0);
    o2g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.3, dur));
    o2.connect(o2g);
    o2g.connect(lp);
    o2.start(t0);
    o2.stop(t0 + Math.min(0.35, dur) + 0.04);
  }

  /** Distorted 808 — pitch glide + saturation + long tail (hip-hop/phonk). */
  private d808(r: { ctx: Ctx; out: GainNode }, f0: number, f1: number, dur: number, gain = 0.2, delay = 0) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(Math.max(20, f0), t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t0 + Math.min(dur, 0.4));
    const ws = this.drive(ctx, 2.2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, t0);
    lp.frequency.exponentialRampToValueAtTime(240, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(ws);
    ws.connect(lp);
    lp.connect(g);
    g.connect(r.out);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  /** Memphis vocal-like texture — formant-filtered saw (no samples). */
  private vox(r: { ctx: Ctx; out: GainNode }, dur: number, gain = 0.09, delay = 0) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.05);
    g.gain.setValueAtTime(gain, t0 + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    lp.connect(g);
    g.connect(r.out);
    // vowel formants (a-ish): stacked bandpasses on a driven saw
    const src = ctx.createOscillator();
    src.type = 'sawtooth';
    src.frequency.setValueAtTime(146.8, t0); // D3
    src.frequency.linearRampToValueAtTime(138.6, t0 + dur); // slide down — Memphis drawl
    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 5.2;
    const vibG = ctx.createGain();
    vibG.gain.value = 7;
    vib.connect(vibG);
    vibG.connect(src.detune);
    const ws = this.drive(ctx, 3);
    src.connect(ws);
    for (const [ff, fg] of [[730, 1], [1090, 0.55], [2440, 0.3]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = ff;
      bp.Q.value = 7;
      const bg = ctx.createGain();
      bg.gain.value = fg;
      ws.connect(bp);
      bp.connect(bg);
      bg.connect(lp);
    }
    src.start(t0);
    src.stop(t0 + dur + 0.05);
    vib.start(t0);
    vib.stop(t0 + dur + 0.05);
  }

  /** Crushed hit — noise through a hard clip (phonk crunch). */
  private clipN(r: { ctx: Ctx; out: GainNode }, dur: number, gain = 0.12, delay = 0, f0 = 1600) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoise(ctx);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = f0;
    f.Q.value = 0.9;
    const ws = this.drive(ctx, 6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(ws);
    ws.connect(g);
    g.connect(r.out);
    src.start(t0, rand(0, 0.3));
    src.stop(t0 + dur + 0.03);
  }

  /** Metal clank — detuned squares, bright, short (impacts & UI). */
  private clank(r: { ctx: Ctx; out: GainNode }, f: number, dur: number, gain = 0.08, delay = 0) {
    const { ctx } = r;
    const t0 = ctx.currentTime + delay;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(7000, f * 3);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    bp.connect(g);
    g.connect(r.out);
    for (const mult of [1, 1.34, 2.16]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f * mult;
      o.detune.value = rand(-8, 8);
      const og = ctx.createGain();
      og.gain.value = mult === 1 ? 0.5 : 0.28;
      o.connect(og);
      og.connect(bp);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    }
  }

  /* ───────────────────────────── the sounds ──────────────────────────── */

  throwSword() {
    if (!this.on('throw')) return;
    if (this.throttle('throw', 45)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(320);
    const v = rand(0.96, 1.05);
    if (this.st === 'hiphop') {
      this.whoosh(r, 900 * v, 2700 * v, 0.16, 0.085);
      this.tone(r, { type: 'sine', f0: 1350 * v, f1: 860 * v, dur: 0.2, gain: 0.05 });
      this.noise(r, { dur: 0.03, f0: 5000, q: 1, type: 'highpass', gain: 0.06 });
      this.d808(r, 150 * v, 62, 0.2, 0.14);
    } else if (this.st === 'jazz') {
      this.whoosh(r, 600 * v, 2400 * v, 0.15, 0.06);
      this.brass(r, 392 * v, 0.17, 0.075);
      this.upright(r, 146, 0.14, 0.07, 0.03);
    } else if (this.st === 'metal') {
      // pick scrape UP the strings + harmonic ping
      this.noise(r, { dur: 0.13, f0: 620, f1: 5400, q: 2.2, gain: 0.13, a: 0.02 });
      this.gtr(r, { f: 659, dur: 0.12, gain: 0.07, delay: 0.1, harm: true });
      this.sub(r, 130, 70, 0.09, 0.08);
    } else {
      this.scratch(r, 0.16, 0.16);
      this.cow(r, 880 * v, 0.16, 0.11, 0.04);
      this.d808(r, 170, 66, 0.18, 0.17);
    }
  }

  slash() {
    if (!this.on('slash')) return;
    if (this.throttle('slash', 60)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(300);
    const v = rand(0.95, 1.06);
    if (this.st === 'hiphop') {
      // weight + direction: airy sweep into a snappy crack over a sub thump
      this.whoosh(r, 520 * v, 3900 * v, 0.14, 0.13);
      this.noise(r, { dur: 0.06, f0: 1650, q: 1.1, gain: 0.12 });
      this.tone(r, { type: 'triangle', f0: 190 * v, f1: 120, dur: 0.07, gain: 0.07 });
      this.sub(r, 130, 70, 0.08, 0.08);
      this.noise(r, { dur: 0.04, f0: 6500, q: 1.4, type: 'highpass', gain: 0.05 });
    } else if (this.st === 'jazz') {
      // brush swish + rimshot tick + a breath of upright
      this.noise(r, { dur: 0.15, f0: 2400 * v, f1: 4300, q: 1.9, gain: 0.09, a: 0.03 });
      this.tone(r, { type: 'sine', f0: 820, f1: 380, dur: 0.05, gain: 0.06 });
      this.noise(r, { dur: 0.03, f0: 3400, q: 2.4, type: 'bandpass', gain: 0.05 });
      this.upright(r, 110, 0.12, 0.06, 0.02);
    } else if (this.st === 'metal') {
      // scrape down into a palm-muted chug + metallic ring
      this.noise(r, { dur: 0.09, f0: 4600, f1: 700, q: 2, gain: 0.11 });
      this.gtr(r, { f: 110, dur: 0.15, gain: 0.15, mute: true });
      this.clank(r, 1800, 0.09, 0.06, 0.02);
      this.sub(r, 95, 55, 0.1, 0.09);
    } else {
      this.clipN(r, 0.12, 0.13, 0, 2600);
      this.cow(r, 988 * v, 0.15, 0.13, 0.02, true);
      this.d808(r, 165, 58, 0.2, 0.2);
    }
  }

  /** Enemy/body impact. Pass a kind for class personality. */
  hit(kind?: string) {
    if (!this.on('hit')) return;
    if (this.throttle('hit', 55)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(360);
    const heavy = kind === 'brute' || kind === 'goliath' || kind === 'apex' || kind === 'boss';
    const ethereal = kind === 'wisp' || kind === 'phantom' || kind === 'weaver';
    const v = rand(0.94, 1.07);
    if (this.st === 'hiphop') {
      this.noise(r, { dur: 0.06, f0: (ethereal ? 3400 : 1500) * v, q: 0.9, type: 'highpass', gain: 0.11 });
      this.tone(r, { type: 'sine', f0: (heavy ? 170 : 230) * v, f1: heavy ? 45 : 80, dur: heavy ? 0.18 : 0.12, gain: heavy ? 0.16 : 0.12 });
      this.d808(r, heavy ? 120 : 150, 44, heavy ? 0.24 : 0.14, heavy ? 0.16 : 0.1);
      if (ethereal) this.rhodes(r, 1760 * v, 0.16, 0.04, 0.01);
    } else if (this.st === 'jazz') {
      // soft: brush slap + upright thump
      this.noise(r, { dur: 0.05, f0: 2600 * v, q: 1.2, gain: heavy ? 0.1 : 0.07 });
      this.upright(r, heavy ? 98 : 130 * v, heavy ? 0.2 : 0.13, heavy ? 0.13 : 0.09);
      this.tone(r, { type: 'sine', f0: 190, f1: 70, dur: 0.1, gain: 0.06 });
      if (ethereal) this.brass(r, 660, 0.14, 0.04);
    } else if (this.st === 'metal') {
      // physical: chug impact + clank + sub
      this.gtr(r, { f: heavy ? 73 : 98, dur: heavy ? 0.2 : 0.13, gain: heavy ? 0.17 : 0.12, mute: true });
      this.noise(r, { dur: 0.05, f0: 3000 * v, q: 1, type: 'highpass', gain: 0.1 });
      this.clank(r, heavy ? 1400 : 2100, 0.1, heavy ? 0.08 : 0.05);
      if (heavy) this.sub(r, 95, 38, 0.24, 0.14);
      if (ethereal) this.gtr(r, { f: 1318, dur: 0.16, gain: 0.05, harm: true });
    } else {
      this.clipN(r, 0.07, 0.14, 0, heavy ? 900 : 1500);
      this.d808(r, heavy ? 130 : 165, 50, heavy ? 0.24 : 0.15, heavy ? 0.19 : 0.13);
      this.cow(r, heavy ? 660 : 880, 0.1, 0.07, 0.02, true);
      if (ethereal) this.vox(r, 0.2, 0.05);
    }
  }

  /** Enemy destruction. kind optional for personalities. */
  kill(kind?: string) {
    if (!this.on('kill')) return;
    if (this.throttle('kill', 70)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(520);
    const heavy = kind === 'brute' || kind === 'goliath' || kind === 'apex';
    const v = rand(0.93, 1.08);
    if (this.st === 'hiphop') {
      this.d808(r, heavy ? 150 : 175 * v, 36, heavy ? 0.4 : 0.32, heavy ? 0.24 : 0.19);
      this.noise(r, { dur: 0.24, f0: 1800 * v, f1: 320, q: 0.8, gain: 0.13 });
      this.scratch(r, 0.18, 0.1, 0.05);
      this.sparkles(r, heavy ? 4 : 3, 0.035, 0.14);
      this.rhodes(r, pick([659, 784, 880]), 0.3, 0.05, 0.04);
    } else if (this.st === 'jazz') {
      // ride crash + upright thump + a descending two-note answer
      this.noise(r, { dur: 0.5, f0: 6200, f1: 2400, q: 1.1, gain: 0.11, a: 0.01 });
      this.upright(r, heavy ? 87 : 110, 0.26, heavy ? 0.15 : 0.11);
      this.brass(r, pick([392, 440, 494]), 0.2, 0.06, 0.05);
      this.noise(r, { dur: 0.3, f0: 4200, f1: 1400, q: 1.6, gain: 0.05, delay: 0.08 });
    } else if (this.st === 'metal') {
      this.gtr(r, { f: heavy ? 82 : 110, dur: 0.34, gain: 0.16 });
      this.gtr(r, { f: (heavy ? 82 : 110) * 1.4983, dur: 0.34, gain: 0.13 });
      this.noise(r, { dur: 0.5, f0: 7000, f1: 1200, q: 0.8, gain: 0.11 });
      this.sub(r, heavy ? 80 : 100, 36, 0.34, 0.15);
      if (heavy) this.noise(r, { dur: 0.4, f0: 5200, f1: 700, q: 0.7, gain: 0.07, delay: 0.05 });
    } else {
      this.d808(r, heavy ? 190 : 215, 32, heavy ? 0.5 : 0.4, heavy ? 0.27 : 0.22);
      this.cow(r, 988, 0.2, 0.15, 0.03, true);
      this.cow(r, 1319, 0.18, 0.12, 0.1, true);
      this.clipN(r, 0.16, 0.12, 0.02, 1200);
      this.sparkles(r, heavy ? 3 : 2, 0.03, 0.14);
    }
  }

  /** Blink / teleport — phase out, travel, land. */
  blink() {
    if (!this.on('teleport')) return;
    if (this.throttle('blink', 90)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(480);
    if (this.st === 'hiphop') {
      this.zap(r, 700, 160, 0.1, 0.06);
      for (let i = 0; i < 6; i++) this.noise(r, { dur: 0.025, f0: rand(4200, 9200), q: 4, type: 'highpass', gain: rand(0.03, 0.06), delay: 0.05 + i * rand(0.012, 0.03) });
      this.d808(r, 300, 70, 0.3, 0.17, 0.1);
      this.whoosh(r, 500, 2100, 0.2, 0.06, 0.06);
    } else if (this.st === 'jazz') {
      this.brass(r, 294, 0.12, 0.06);
      this.upright(r, 98, 0.18, 0.1, 0.05);
      this.noise(r, { dur: 0.24, f0: 3000, f1: 7400, q: 1.5, gain: 0.06, a: 0.08, delay: 0.05 });
      this.noise(r, { dur: 0.16, f0: 5600, f1: 1800, q: 1.4, gain: 0.07, delay: 0.12 });
      this.sub(r, 300, 70, 0.18, 0.1, 0.13);
    } else if (this.st === 'metal') {
      this.tone(r, { type: 'sawtooth', f0: 1046, f1: 180, dur: 0.42, gain: 0.09, a: 0.01 });
      this.tone(r, { type: 'square', f0: 1053, f1: 186, dur: 0.4, gain: 0.05, a: 0.01 });
      this.noise(r, { dur: 0.2, f0: 5200, f1: 900, q: 1.2, gain: 0.09, delay: 0.08 });
      this.noise(r, { dur: 0.4, f0: 7000, f1: 1600, q: 0.9, gain: 0.1, delay: 0.16 });
      this.sub(r, 300, 60, 0.24, 0.13, 0.16);
      this.clank(r, 1600, 0.14, 0.06, 0.18);
    } else {
      this.d808(r, 320, 40, 0.5, 0.22);
      this.scratch(r, 0.2, 0.16, 0.05);
      this.cow(r, 1175, 0.18, 0.13, 0.1, true);
      this.clipN(r, 0.14, 0.1, 0.14, 3000);
    }
  }

  recall() {
    if (!this.on('return')) return;
    if (this.throttle('recall', 70)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(400);
    if (this.st === 'hiphop') {
      this.whoosh(r, 700, 2500, 0.24, 0.075);
      this.tone(r, { type: 'triangle', f0: 300, f1: 980, dur: 0.2, gain: 0.05, a: 0.03 });
      this.scratch(r, 0.16, 0.1, 0.1);
    } else if (this.st === 'jazz') {
      this.noise(r, { dur: 0.24, f0: 2200, f1: 6400, q: 1.5, gain: 0.06, a: 0.06 });
      this.brass(r, 330, 0.2, 0.06, 0.06);
      this.noise(r, { dur: 0.2, f0: 5400, f1: 2000, q: 1.4, gain: 0.05, delay: 0.14 });
    } else if (this.st === 'metal') {
      this.noise(r, { dur: 0.24, f0: 3800, f1: 620, q: 1.8, gain: 0.1 });
      this.gtr(r, { f: 494, dur: 0.22, gain: 0.09, harm: true });
      this.clank(r, 1200, 0.12, 0.05, 0.1);
    } else {
      this.scratch(r, 0.24, 0.15, 0.04);
      this.d808(r, 70, 240, 0.3, 0.16, 0.06);
      this.cow(r, 740, 0.16, 0.1, 0.14);
    }
  }

  catchSword() {
    if (!this.on('return')) return;
    if (this.throttle('catch', 60)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(300);
    const v = rand(0.97, 1.04);
    if (this.st === 'hiphop') {
      this.tone(r, { type: 'sine', f0: 1980 * v, dur: 0.13, gain: 0.07 });
      this.tone(r, { type: 'sine', f0: 2640 * v, dur: 0.1, gain: 0.045, delay: 0.012 });
      this.d808(r, 170, 95, 0.1, 0.1);
      this.noise(r, { dur: 0.04, f0: 6000, q: 2, type: 'highpass', gain: 0.05 });
    } else if (this.st === 'jazz') {
      this.tone(r, { type: 'sine', f0: 1480 * v, dur: 0.09, gain: 0.06 });
      this.upright(r, 165, 0.14, 0.09);
      this.noise(r, { dur: 0.03, f0: 3600, q: 2.4, type: 'bandpass', gain: 0.05, delay: 0.015 });
    } else if (this.st === 'metal') {
      this.gtr(r, { f: 880 * v, dur: 0.14, gain: 0.09, harm: true });
      this.clank(r, 2400, 0.1, 0.07);
      this.sub(r, 170, 95, 0.09, 0.09);
    } else {
      this.cow(r, 1046 * v, 0.14, 0.12);
      this.d808(r, 180, 90, 0.12, 0.13);
      this.clipN(r, 0.04, 0.06, 0.01, 4000);
    }
  }

  hurt() {
    if (!this.on('hurt')) return;
    if (this.throttle('hurt', 120)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(500);
    if (this.st === 'hiphop') {
      this.noise(r, { dur: 0.17, f0: 3000, f1: 420, q: 0.7, gain: 0.16 });
      this.d808(r, 150, 46, 0.24, 0.2);
      this.tone(r, { type: 'sawtooth', f0: 92, f1: 55, dur: 0.2, gain: 0.07 });
    } else if (this.st === 'jazz') {
      // dull thud + a dissonant little cluster
      this.noise(r, { dur: 0.13, f0: 1800, f1: 400, q: 0.8, gain: 0.13 });
      this.tone(r, { type: 'sine', f0: 140, f1: 60, dur: 0.2, gain: 0.14 });
      this.tone(r, { type: 'triangle', f0: 262, dur: 0.14, gain: 0.045, a: 0.01 });
      this.tone(r, { type: 'triangle', f0: 277, dur: 0.14, gain: 0.04, a: 0.01 });
    } else if (this.st === 'metal') {
      this.clank(r, 900, 0.22, 0.12);
      this.noise(r, { dur: 0.18, f0: 3600, f1: 500, q: 0.8, gain: 0.15 });
      this.gtr(r, { f: 87, dur: 0.24, gain: 0.13, mute: true });
      this.sub(r, 90, 40, 0.26, 0.16);
    } else {
      this.clipN(r, 0.15, 0.17, 0, 800);
      this.d808(r, 160, 42, 0.3, 0.22);
      this.cow(r, 622, 0.12, 0.09, 0.03, true);
      this.vox(r, 0.24, 0.06, 0.04);
    }
  }

  /** Coin/orb pickup — bright, rewarding, per genre. */
  pickup() {
    if (!this.on('score')) return;
    if (this.throttle('pickup', 60)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(600);
    if (this.st === 'hiphop') {
      this.rhodes(r, pick([784, 880, 1046]), 0.4, 0.1);
      this.bell(r, pick([1568, 1760, 2093]), 0.32, 0.055, 0.13);
      this.noise(r, { dur: 0.03, f0: 7000, q: 2, type: 'highpass', gain: 0.04 });
      this.d808(r, 320, 240, 0.09, 0.07);
      this.scratch(r, 0.1, 0.06, 0.05);
    } else if (this.st === 'jazz') {
      this.upright(r, pick([196, 220, 262]), 0.2, 0.11);
      this.noise(r, { dur: 0.3, f0: 5800, f1: 3200, q: 1.6, gain: 0.06 });
      this.brass(r, pick([659, 784]), 0.14, 0.05, 0.04);
    } else if (this.st === 'metal') {
      this.gtr(r, { f: pick([1319, 1568, 1760]), dur: 0.24, gain: 0.08, harm: true });
      this.clank(r, 3200, 0.08, 0.05);
      this.noise(r, { dur: 0.14, f0: 6800, f1: 4200, q: 1.8, gain: 0.05 });
    } else {
      this.cow(r, pick([1046, 1175, 1319]), 0.16, 0.13, 0, true);
      this.d808(r, 300, 160, 0.1, 0.1);
      this.clipN(r, 0.05, 0.05, 0.04, 5000);
    }
  }

  heal() {
    if (!this.on('heal')) return;
    if (this.throttle('heal', 90)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(700);
    const base = pick([440, 494, 523]);
    if (this.st === 'hiphop') {
      [0, 0.09, 0.18].forEach((d, i) => this.rhodes(r, base * [1, 1.25, 1.5][i], 0.42, 0.09, d));
      this.d808(r, base * 0.5, base * 0.4, 0.4, 0.08, 0.05);
      this.sparkles(r, 2, 0.03, 0.2);
    } else if (this.st === 'jazz') {
      this.upright(r, base * 0.5, 0.3, 0.11);
      this.upright(r, base * 0.75, 0.3, 0.09, 0.12);
      this.brass(r, base, 0.34, 0.06, 0.2);
      this.noise(r, { dur: 0.4, f0: 4800, f1: 2400, q: 1.6, gain: 0.04, delay: 0.24 });
    } else if (this.st === 'metal') {
      this.gtr(r, { f: base, dur: 0.4, gain: 0.08, harm: true });
      this.gtr(r, { f: base * 1.5, dur: 0.4, gain: 0.06, delay: 0.1, harm: true });
      this.noise(r, { dur: 0.5, f0: 6400, f1: 3000, q: 1.4, gain: 0.05, a: 0.15, delay: 0.2 });
      this.sub(r, 110, 90, 0.4, 0.07, 0.05);
    } else {
      [0, 0.09, 0.18].forEach((d, i) => this.cow(r, base * [1, 1.25, 1.5][i], 0.26, 0.1, d));
      this.d808(r, base * 0.5, base * 0.44, 0.4, 0.12, 0.06);
      this.vox(r, 0.3, 0.045, 0.2);
    }
  }

  /** Wave / event swell — riser into impact. */
  wave() {
    if (!this.on('wave')) return;
    if (this.throttle('wave', 160)) return;
    const r = this.ready();
    if (!r) return;
    duckMusic(0.35, 0.4, 1.0);
    releaseVoice(900);
    if (this.st === 'hiphop') {
      this.noise(r, { dur: 0.5, f0: 300, f1: 4200, q: 1.4, gain: 0.1, a: 0.3 });
      this.tone(r, { type: 'sawtooth', f0: 110, f1: 440, dur: 0.5, gain: 0.04, a: 0.25 });
      this.d808(r, 95, 44, 0.44, 0.2, 0.42);
      this.scratch(r, 0.2, 0.12, 0.46);
    } else if (this.st === 'jazz') {
      this.brass(r, 146, 0.5, 0.09, 0);
      this.brass(r, 220, 0.5, 0.07, 0.14);
      this.noise(r, { dur: 0.55, f0: 3600, f1: 7600, q: 1.3, gain: 0.07, a: 0.32 });
      this.noise(r, { dur: 0.4, f0: 5600, f1: 900, q: 0.9, gain: 0.1, delay: 0.44 });
      this.upright(r, 87, 0.36, 0.15, 0.44);
    } else if (this.st === 'metal') {
      // feedback-style riser into a crash + double-kick impact
      this.noise(r, { dur: 0.5, f0: 800, f1: 6800, q: 2.4, gain: 0.1, a: 0.3 });
      this.gtr(r, { f: 110, dur: 0.5, gain: 0.09, delay: 0.05 });
      this.noise(r, { dur: 0.6, f0: 7600, f1: 1400, q: 0.8, gain: 0.13, delay: 0.46 });
      this.sub(r, 85, 40, 0.5, 0.17, 0.46);
      this.clank(r, 700, 0.3, 0.07, 0.48);
    } else {
      this.d808(r, 60, 320, 0.5, 0.14, 0);
      this.clipN(r, 0.5, 0.1, 0.06, 2200);
      this.cow(r, 880, 0.2, 0.12, 0.3, true);
      this.cow(r, 1175, 0.2, 0.12, 0.4, true);
      this.d808(r, 240, 42, 0.5, 0.24, 0.46);
      this.vox(r, 0.4, 0.07, 0.48);
    }
  }

  /** Power activation / overcharge. */
  overcharge() {
    if (!this.on('charge')) return;
    if (this.throttle('over', 80)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(520);
    if (this.st === 'hiphop') {
      this.rhodes(r, 523, 0.3, 0.1);
      this.rhodes(r, 784, 0.3, 0.08, 0.05);
      this.d808(r, 320, 110, 0.24, 0.16, 0.04);
      this.sparkles(r, 3, 0.035, 0.16);
      this.scratch(r, 0.14, 0.1, 0.1);
    } else if (this.st === 'jazz') {
      this.brass(r, 440, 0.24, 0.1);
      this.brass(r, 659, 0.26, 0.09, 0.07);
      this.noise(r, { dur: 0.3, f0: 3400, f1: 7200, q: 1.2, gain: 0.06, a: 0.06 });
      this.noise(r, { dur: 0.3, f0: 5400, f1: 2200, q: 1.4, gain: 0.07, delay: 0.24 });
    } else if (this.st === 'metal') {
      this.gtr(r, { f: 110, dur: 0.3, gain: 0.16 });
      this.gtr(r, { f: 165, dur: 0.3, gain: 0.13 });
      this.gtr(r, { f: 220, dur: 0.34, gain: 0.1, delay: 0.08, harm: true });
      this.noise(r, { dur: 0.36, f0: 4200, f1: 7600, q: 1.1, gain: 0.07, a: 0.1, delay: 0.1 });
      this.sub(r, 120, 60, 0.3, 0.13, 0.1);
    } else {
      this.d808(r, 340, 90, 0.3, 0.22);
      this.cow(r, 1319, 0.2, 0.15, 0.03, true);
      this.cow(r, 1760, 0.18, 0.13, 0.12, true);
      this.vox(r, 0.3, 0.08, 0.05);
      this.clipN(r, 0.18, 0.1, 0.16, 3000);
    }
  }

  /** Defeat sequence — per genre. */
  gameOver() {
    if (!this.on('death')) return;
    const r = this.ready();
    if (!r) return;
    duckMusic(0.5, 0.8, 1.6);
    releaseVoice(2200);
    if (this.st === 'hiphop') {
      const notes = [440, 349.2, 293.7, 220];
      notes.forEach((f, i) => this.rhodes(r, f, 0.6, 0.1, i * 0.17));
      this.scratch(r, 0.5, 0.16, 0.75);
      this.d808(r, 70, 30, 1.1, 0.2, 0.7);
      this.tone(r, { type: 'sine', f0: 55, dur: 1.4, gain: 0.09, a: 0.3, delay: 0.1 });
    } else if (this.st === 'jazz') {
      const notes = [440, 349.2, 293.7, 220];
      notes.forEach((f, i) => this.brass(r, f, 0.5, 0.08, i * 0.19));
      this.noise(r, { dur: 1.1, f0: 4600, f1: 900, q: 0.8, gain: 0.06, a: 0.4, delay: 0.2 });
      this.upright(r, 82, 0.7, 0.13, 0.75);
      this.noise(r, { dur: 0.7, f0: 5800, f1: 2600, q: 1.5, gain: 0.05, delay: 0.9 });
    } else if (this.st === 'metal') {
      // descending power chords dying into feedback
      [[220, 0], [174.6, 0.22], [146.8, 0.44], [110, 0.66]].forEach(([f, d]) => {
        this.gtr(r, { f, dur: 0.6, gain: 0.075, delay: d });
        this.gtr(r, { f: f * 1.4983, dur: 0.6, gain: 0.06, delay: d });
      });
      this.noise(r, { dur: 1.3, f0: 6800, f1: 700, q: 0.7, gain: 0.07, a: 0.5, delay: 0.3 });
      this.sub(r, 70, 30, 1.2, 0.12, 0.7);
      this.gtr(r, { f: 110, dur: 1.1, gain: 0.045, delay: 1.0, harm: true });
    } else {
      const notes = [440, 349.2, 293.7, 220];
      notes.forEach((f, i) => this.cow(r, f, 0.4, 0.09, i * 0.18, true));
      this.d808(r, 90, 30, 1.2, 0.24, 0.7);
      this.scratch(r, 0.6, 0.18, 0.9);
      this.vox(r, 0.7, 0.08, 1.1);
    }
  }

  /** UI ticks — genre-coloured, still crisp. */
  ui(v: UiVariant = 'select') {
    if (!this.on('ui')) return;
    const key = 'ui:' + v;
    const gap = v === 'hover' ? 90 : 55;
    if (this.throttle(key, gap)) return;
    const r = this.ready(32);
    if (!r) return;
    releaseVoice(260);
    const st = this.st;
    if (v === 'hover') {
      if (st === 'jazz') this.noise(r, { dur: 0.03, f0: 3400, q: 1.8, type: 'bandpass', gain: 0.03 });
      else if (st === 'metal') this.clank(r, 3600, 0.03, 0.035);
      else if (st === 'phonk') this.cow(r, 1568, 0.04, 0.05);
      else {
        this.noise(r, { dur: 0.03, f0: 4400, q: 1.6, type: 'highpass', gain: 0.028 });
        this.tone(r, { type: 'sine', f0: 2050, dur: 0.04, gain: 0.018 });
      }
      return;
    }
    if (v === 'back') {
      if (st === 'jazz') {
        this.noise(r, { dur: 0.05, f0: 2400, f1: 1200, q: 1.4, gain: 0.05 });
        this.upright(r, 130, 0.1, 0.06);
      } else if (st === 'metal') this.clank(r, 1400, 0.07, 0.06);
      else if (st === 'phonk') this.cow(r, 740, 0.07, 0.08, 0, true);
      else {
        this.noise(r, { dur: 0.05, f0: 2600, f1: 1300, q: 1.4, gain: 0.055 });
        this.tone(r, { type: 'sine', f0: 980, f1: 640, dur: 0.08, gain: 0.04 });
        this.sub(r, 200, 130, 0.06, 0.035);
      }
      return;
    }
    if (v === 'open') {
      if (st === 'jazz') {
        this.noise(r, { dur: 0.05, f0: 2600, f1: 5200, q: 1.5, gain: 0.05 });
        this.rhodes(r, 659, 0.16, 0.06, 0.01);
      } else if (st === 'metal') {
        this.clank(r, 2400, 0.08, 0.07);
        this.noise(r, { dur: 0.06, f0: 3400, f1: 6400, q: 1.4, gain: 0.05 });
      } else if (st === 'phonk') {
        this.cow(r, 880, 0.1, 0.09);
        this.clipN(r, 0.05, 0.05, 0.03, 3400);
      } else {
        this.noise(r, { dur: 0.04, f0: 1900, f1: 3600, q: 1.5, gain: 0.05 });
        this.tone(r, { type: 'sine', f0: 880, f1: 1320, dur: 0.1, gain: 0.045, a: 0.01 });
        this.tone(r, { type: 'sine', f0: 1760, dur: 0.12, gain: 0.025, delay: 0.05 });
      }
      return;
    }
    if (v === 'claim') {
      if (st === 'jazz') {
        [523, 659, 784].forEach((f, i) => this.rhodes(r, f, 0.4, 0.08, i * 0.06));
        this.noise(r, { dur: 0.4, f0: 5600, f1: 3000, q: 1.5, gain: 0.05, delay: 0.2 });
      } else if (st === 'metal') {
        [523, 659, 784].forEach((f, i) => this.gtr(r, { f, dur: 0.3, gain: 0.09, delay: i * 0.06, harm: i === 2 }));
        this.noise(r, { dur: 0.4, f0: 6800, f1: 3200, q: 1.2, gain: 0.06, delay: 0.2 });
      } else if (st === 'phonk') {
        [659, 880, 1175].forEach((f, i) => this.cow(r, f, 0.3, 0.1, i * 0.06, true));
        this.d808(r, 220, 80, 0.3, 0.14, 0.2);
      } else {
        [659, 880, 1175].forEach((f, i) => this.rhodes(r, f, 0.4, 0.08, i * 0.06));
        this.sparkles(r, 3, 0.03, 0.18);
      }
      return;
    }
    if (v === 'deny') {
      if (st === 'jazz') this.brass(r, 190, 0.14, 0.05);
      else if (st === 'metal') this.clank(r, 700, 0.12, 0.07);
      else if (st === 'phonk') {
        this.cow(r, 494, 0.12, 0.09, 0, true);
        this.clipN(r, 0.08, 0.05, 0.02, 700);
      } else {
        this.tone(r, { type: 'sawtooth', f0: 190, f1: 150, dur: 0.13, gain: 0.05, a: 0.01 });
        this.noise(r, { dur: 0.09, f0: 700, q: 1.2, gain: 0.03 });
      }
      return;
    }
    // select
    const vj = rand(0.98, 1.03);
    if (st === 'jazz') {
      this.noise(r, { dur: 0.04, f0: 2800 * vj, q: 1.8, type: 'bandpass', gain: 0.055 });
      this.rhodes(r, 1320 * vj, 0.09, 0.05, 0.005);
    } else if (st === 'metal') {
      this.clank(r, 2400 * vj, 0.07, 0.17);
      this.noise(r, { dur: 0.035, f0: 5600, q: 2, type: 'highpass', gain: 0.07 });
      this.clank(r, 1200 * vj, 0.05, 0.1, 0.015);
    } else if (st === 'phonk') {
      this.cow(r, 1175 * vj, 0.09, 0.17);
      this.clipN(r, 0.04, 0.08, 0.01, 3600);
      this.d808(r, 240, 130, 0.09, 0.07, 0.01);
    } else {
      this.noise(r, { dur: 0.045, f0: 1850 * vj, f1: 3300 * vj, q: 1.5, gain: 0.06 });
      this.tone(r, { type: 'sine', f0: 1320 * vj, f1: 1490 * vj, dur: 0.07, gain: 0.06, a: 0.006 });
      this.sub(r, 210, 160, 0.045, 0.035);
    }
  }

  /** Crystal / gem pickup — cascade, per genre. */
  gem() {
    if (!this.on('score')) return;
    if (this.throttle('gem', 70)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(640);
    if (this.st === 'hiphop') {
      [1046, 1318, 1568].forEach((f, i) => this.rhodes(r, f, 0.3, 0.08, i * 0.06));
      this.bell(r, 2093, 0.4, 0.055, 0.2);
      this.scratch(r, 0.14, 0.07, 0.2);
      this.sparkles(r, 3, 0.03, 0.2);
    } else if (this.st === 'jazz') {
      [1046, 1318, 1568].forEach((f, i) => this.rhodes(r, f, 0.3, 0.07, i * 0.06));
      this.noise(r, { dur: 0.4, f0: 6200, f1: 3400, q: 1.8, gain: 0.06, delay: 0.1 });
      this.noise(r, { dur: 0.3, f0: 5400, f1: 2600, q: 1.6, gain: 0.05, delay: 0.24 });
    } else if (this.st === 'metal') {
      [1319, 1568, 1760].forEach((f, i) => this.gtr(r, { f, dur: 0.3, gain: 0.07, delay: i * 0.06, harm: true }));
      this.noise(r, { dur: 0.4, f0: 7400, f1: 4000, q: 1.6, gain: 0.06, delay: 0.2 });
      this.clank(r, 4200, 0.1, 0.04, 0.3);
    } else {
      [1046, 1318, 1568].forEach((f, i) => this.cow(r, f, 0.26, 0.1, i * 0.06, true));
      this.cow(r, 2093, 0.3, 0.07, 0.18, true);
      this.d808(r, 300, 200, 0.2, 0.1, 0.16);
      this.clipN(r, 0.1, 0.05, 0.24, 5200);
    }
  }

  /** Escalating combo sting — the ladder grows with the level. */
  combo(level = 3) {
    if (!this.on('combo')) return;
    const r = this.ready();
    if (!r) return;
    const lvl = Number.isFinite(level) ? Math.max(1, Math.min(8, level)) : 3;
    releaseVoice(900 + lvl * 60);
    const scale = [523, 587, 659, 784, 880, 1046, 1175, 1318, 1568, 1760];
    const notes = 2 + lvl;
    const st = this.st;
    const echo = this.ctx ? echoSend(this.ctx, r.out, 0.3, 0.32) : null;
    for (let i = 0; i < notes; i++) {
      const f = scale[Math.min(scale.length - 1, i + Math.floor(lvl / 2))];
      const d = i * 0.055;
      if (st === 'jazz') this.brass(r, f * 0.5, 0.22, 0.07, d);
      else if (st === 'metal') this.gtr(r, { f: f * 0.5, dur: 0.16, gain: 0.1, delay: d, mute: i % 2 === 1 });
      else if (st === 'phonk') this.cow(r, f, 0.18, 0.11, d, i > notes - 3);
      else {
        this.rhodes(r, f, 0.3, 0.09, d);
        if (echo && i % 2 === 0) this.rhodes(r, f, 0.22, 0.035, d + 0.01, echo);
      }
    }
    const boomAt = notes * 0.055 + 0.03;
    if (st === 'jazz') {
      this.upright(r, 98, 0.4, 0.16, boomAt);
      this.noise(r, { dur: 0.4, f0: 5400, f1: 2200, q: 1.4, gain: 0.07, delay: boomAt });
    } else if (st === 'metal') {
      // double-kick roll into the landing
      for (let i = 0; i < Math.min(8, lvl + 2); i++) {
        this.tone(r, { type: 'sine', f0: 150, f1: 44, dur: 0.09, gain: 0.12, delay: boomAt - 0.05 + i * 0.05 });
      }
      this.noise(r, { dur: 0.5, f0: 7400, f1: 1600, q: 0.8, gain: 0.11, delay: boomAt });
      this.gtr(r, { f: 110, dur: 0.5, gain: 0.14, delay: boomAt });
    } else if (st === 'phonk') {
      this.d808(r, 190 - lvl * 6, 40, 0.5 + lvl * 0.03, 0.26, boomAt);
      this.clipN(r, 0.3, 0.1, boomAt, 1400);
      this.cow(r, 1568, 0.3, 0.12, boomAt + 0.04, true);
    } else {
      this.d808(r, 190 - lvl * 8, 48, 0.4 + lvl * 0.03, 0.2, boomAt);
      this.tone(r, { type: 'sawtooth', f0: 320, f1: 90, dur: 0.3, gain: 0.07, delay: boomAt });
      this.noise(r, { dur: 0.4, f0: 3400, f1: 600, q: 0.8, gain: 0.07, delay: boomAt });
    }
    if (lvl >= 6) {
      if (st === 'metal') this.gtr(r, { f: 880, dur: 0.5, gain: 0.08, delay: boomAt, harm: true });
      else if (st === 'phonk') this.cow(r, 1760, 0.4, 0.12, boomAt, true);
      else this.rhodes(r, 1568, 0.5, 0.06, boomAt);
    }
  }

  /** Boss defeat payoff — per genre, dramatic. */
  bossDown() {
    if (!this.on('boss')) return;
    const r = this.ready();
    if (!r) return;
    duckMusic(0.42, 0.7, 1.5);
    releaseVoice(2400);
    const st = this.st;
    if (st === 'hiphop') {
      this.d808(r, 85, 27, 1.2, 0.26, 0.06);
      this.scratch(r, 0.5, 0.2, 0.3);
      this.noise(r, { dur: 0.7, f0: 6000, f1: 800, q: 0.7, gain: 0.12 });
      this.rhodes(r, 440, 0.8, 0.09, 0.5);
      this.rhodes(r, 880, 0.8, 0.07, 0.62);
      this.rhodes(r, 1319, 0.9, 0.06, 0.74);
      this.sparkles(r, 5, 0.05, 0.5);
    } else if (st === 'jazz') {
      // big band stabs collapsing
      [330, 262, 196].forEach((f, i) => this.brass(r, f, 0.5, 0.11, i * 0.16));
      this.noise(r, { dur: 0.9, f0: 6400, f1: 1400, q: 0.8, gain: 0.13, delay: 0.4 });
      this.upright(r, 87, 0.8, 0.17, 0.5);
      this.noise(r, { dur: 0.6, f0: 5200, f1: 2400, q: 1.5, gain: 0.06, delay: 1.1 });
      [880, 1319, 1760].forEach((f, i) => this.rhodes(r, f, 0.7, 0.05, 0.6 + i * 0.12));
    } else if (st === 'metal') {
      // power chords collapse into a long crash
      [[220, 0], [207.7, 0.14], [164.8, 0.28]].forEach(([f, d]) => {
        this.gtr(r, { f, dur: 0.7, gain: 0.085, delay: d });
        this.gtr(r, { f: f * 1.4983, dur: 0.7, gain: 0.07, delay: d });
      });
      this.noise(r, { dur: 1.2, f0: 7600, f1: 900, q: 0.7, gain: 0.1, delay: 0.5 });
      this.sub(r, 85, 27, 1.2, 0.13, 0.6);
      for (let i = 0; i < 5; i++) this.tone(r, { type: 'sine', f0: 150, f1: 42, dur: 0.12, gain: 0.07, delay: 1.3 + i * 0.08 });
      this.gtr(r, { f: 110, dur: 1.2, gain: 0.045, delay: 1.5, harm: true });
    } else {
      this.d808(r, 95, 24, 1.4, 0.3, 0.06);
      this.cow(r, 988, 0.5, 0.16, 0.3, true);
      this.cow(r, 659, 0.6, 0.14, 0.55, true);
      this.vox(r, 0.9, 0.1, 0.4);
      this.clipN(r, 0.5, 0.13, 0.7, 1100);
      this.scratch(r, 0.5, 0.18, 1.0);
      this.sparkles(r, 4, 0.04, 1.2);
    }
  }

  /** Victory sting — rising, bright, unmistakable, per genre. */
  victory() {
    if (!this.on('portal')) return;
    const r = this.ready();
    if (!r) return;
    duckMusic(0.4, 0.6, 1.3);
    releaseVoice(1800);
    const st = this.st;
    const seq = [440, 554.4, 659.3, 880];
    if (st === 'hiphop') {
      seq.forEach((f, i) => this.rhodes(r, f, 0.6, 0.1, i * 0.1));
      this.d808(r, 160, 55, 0.7, 0.17, 0.34);
      this.scratch(r, 0.3, 0.12, 0.7);
      this.sparkles(r, 5, 0.04, 0.55);
    } else if (st === 'jazz') {
      seq.forEach((f, i) => this.brass(r, f, 0.5, 0.09, i * 0.1));
      this.noise(r, { dur: 0.7, f0: 4400, f1: 7400, q: 1.2, gain: 0.07, a: 0.3, delay: 0.35 });
      this.upright(r, 110, 0.6, 0.14, 0.4);
      this.noise(r, { dur: 0.5, f0: 5800, f1: 3000, q: 1.5, gain: 0.06, delay: 0.75 });
    } else if (st === 'metal') {
      [[220, 0], [277, 0.1], [330, 0.2], [440, 0.3]].forEach(([f, d]) => {
        this.gtr(r, { f, dur: 0.55, gain: 0.075, delay: d });
        this.gtr(r, { f: f * 1.4983, dur: 0.55, gain: 0.06, delay: d });
      });
      this.noise(r, { dur: 0.9, f0: 5200, f1: 7600, q: 1.1, gain: 0.06, a: 0.4, delay: 0.4 });
      this.sub(r, 160, 55, 0.7, 0.1, 0.34);
      this.gtr(r, { f: 880, dur: 0.8, gain: 0.045, delay: 0.7, harm: true });
    } else {
      seq.forEach((f, i) => this.cow(r, f, 0.4, 0.12, i * 0.1, i === 3));
      this.d808(r, 170, 50, 0.8, 0.22, 0.4);
      this.vox(r, 0.5, 0.08, 0.5);
      this.clipN(r, 0.3, 0.08, 0.7, 3600);
      this.sparkles(r, 4, 0.035, 0.75);
    }
  }
}

/** Offline renderer for QA: renders one sound into an AudioBuffer. */
export async function renderSfxOffline(name: string, variant?: string, style?: MusicStyle): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
  if (!OAC) throw new Error('no OfflineAudioContext');
  const ctx = new OAC(1, Math.floor(44100 * 2.6), 44100);
  const s = new SFX(ctx as unknown as AudioContext);
  if (style) s.setStyle(style);
  const fn = (s as unknown as Record<string, unknown>)[name];
  if (typeof fn !== 'function') throw new Error('unknown sfx ' + name);
  if (name === 'combo') (fn as (l: number) => void).call(s, Number(variant ?? 3));
  else if (name === 'ui') (fn as (v?: UiVariant) => void).call(s, (variant as UiVariant) || 'select');
  else if (name === 'hit' || name === 'kill') (fn as (k?: string) => void).call(s, variant);
  else (fn as () => void).call(s);
  return ctx.startRendering();
}
