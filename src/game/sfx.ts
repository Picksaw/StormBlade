/** Stormblade SFX — layered, textured electronic sound design.
 *  Every sound = transient + body + texture, with per-shot randomization
 *  so repeated triggers never sound identical. Public API is stable for
 *  the engine; optional args add class/context personalities. */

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

export class SFX {
  ctx: Ctx | null = null;
  /** sfx bus input — kept public for compatibility */
  master: GainNode | null = null;
  muted = false;
  private offline = false;
  private last: Record<string, number> = {};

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

  /* ───────────────────────────── the sounds ──────────────────────────── */

  throwSword() {
    if (this.throttle('throw', 45)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(320);
    const v = rand(0.96, 1.05);
    this.whoosh(r, 900 * v, 2700 * v, 0.16, 0.085);
    this.tone(r, { type: 'sine', f0: 1350 * v, f1: 860 * v, dur: 0.2, gain: 0.05 });
    this.tone(r, { type: 'triangle', f0: 2100 * v, f1: 1500 * v, dur: 0.12, gain: 0.03 });
    this.noise(r, { dur: 0.03, f0: 5000, q: 1, type: 'highpass', gain: 0.06 });
  }

  slash() {
    if (this.throttle('slash', 60)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(300);
    const v = rand(0.95, 1.06);
    this.whoosh(r, 520 * v, 3900 * v, 0.14, 0.13);
    this.tone(r, { type: 'sine', f0: 2500 * v, f1: 900 * v, dur: 0.1, gain: 0.05 });
    this.sub(r, 130, 70, 0.07, 0.05);
    this.noise(r, { dur: 0.05, f0: 6500, q: 1.4, type: 'highpass', gain: 0.05 });
  }

  /** Enemy/body impact. Pass a kind for class personality. */
  hit(kind?: string) {
    if (this.throttle('hit', 55)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(360);
    const heavy = kind === 'brute' || kind === 'goliath' || kind === 'apex' || kind === 'boss';
    const ethereal = kind === 'wisp' || kind === 'phantom' || kind === 'weaver';
    const v = rand(0.94, 1.07);
    this.noise(r, { dur: 0.06, f0: (ethereal ? 3400 : 1500) * v, q: 0.9, type: 'highpass', gain: 0.11 });
    this.tone(r, { type: 'sine', f0: (heavy ? 170 : 230) * v, f1: heavy ? 45 : 80, dur: heavy ? 0.18 : 0.12, gain: heavy ? 0.16 : 0.12 });
    this.zap(r, heavy ? 420 : 660 * v, 150, 0.09, heavy ? 0.07 : 0.05);
    if (heavy) this.sub(r, 95, 38, 0.24, 0.13);
    if (ethereal) this.bell(r, 1780 * v, 0.16, 0.035, 0.01, 2.4, 1.4);
  }

  /** Enemy destruction. kind optional for personalities. */
  kill(kind?: string) {
    if (this.throttle('kill', 70)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(520);
    const heavy = kind === 'brute' || kind === 'goliath' || kind === 'apex';
    const v = rand(0.93, 1.08);
    this.noise(r, { dur: 0.26, f0: 1700 * v, f1: 300, q: 0.8, gain: 0.14 });
    this.zap(r, 950 * v, 95, 0.24, 0.075);
    this.sub(r, heavy ? 120 : 145 * v, 38, heavy ? 0.34 : 0.28, heavy ? 0.16 : 0.12);
    this.sparkles(r, heavy ? 5 : 3, 0.04, 0.14);
    if (heavy) this.noise(r, { dur: 0.4, f0: 5200, f1: 700, q: 0.7, gain: 0.07, delay: 0.04 });
  }

  /** Blink / teleport — electric crackle + controlled impact. */
  blink() {
    if (this.throttle('blink', 90)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(480);
    // phase out
    this.zap(r, 700, 160, 0.1, 0.06);
    // crackle cluster
    const n = 6;
    for (let i = 0; i < n; i++) {
      this.noise(r, {
        dur: 0.025,
        f0: rand(4200, 9200),
        q: 4,
        type: 'highpass',
        gain: rand(0.03, 0.06),
        delay: 0.05 + i * rand(0.012, 0.03),
      });
    }
    // phase in + landing
    this.zap(r, 240, 1500, 0.16, 0.07, 0.1);
    this.sub(r, 300, 70, 0.2, 0.11, 0.12);
    this.whoosh(r, 500, 2100, 0.2, 0.06, 0.06);
  }

  recall() {
    if (this.throttle('recall', 70)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(400);
    this.whoosh(r, 700, 2500, 0.24, 0.075);
    this.tone(r, { type: 'triangle', f0: 300, f1: 980, dur: 0.2, gain: 0.05, a: 0.03 });
    this.noise(r, { dur: 0.18, f0: 2400, f1: 6800, q: 1.2, gain: 0.04, a: 0.05 });
  }

  catchSword() {
    if (this.throttle('catch', 60)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(300);
    const v = rand(0.97, 1.04);
    this.tone(r, { type: 'sine', f0: 1980 * v, dur: 0.13, gain: 0.07 });
    this.tone(r, { type: 'sine', f0: 2640 * v, dur: 0.1, gain: 0.045, delay: 0.012 });
    this.sub(r, 170, 95, 0.08, 0.08);
    this.noise(r, { dur: 0.04, f0: 6000, q: 2, type: 'highpass', gain: 0.05 });
  }

  hurt() {
    if (this.throttle('hurt', 120)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(500);
    this.noise(r, { dur: 0.17, f0: 3000, f1: 420, q: 0.7, gain: 0.16 });
    this.tone(r, { type: 'sine', f0: 150, f1: 48, dur: 0.22, gain: 0.17 });
    this.tone(r, { type: 'sawtooth', f0: 92, f1: 55, dur: 0.2, gain: 0.07 });
    this.tone(r, { type: 'square', f0: 210, f1: 165, dur: 0.1, gain: 0.04, a: 0.01 });
  }

  /** Crystal pickup — bright, crystalline, rewarding. */
  pickup() {
    if (this.throttle('pickup', 60)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(600);
    const f = pick([784, 880, 1046, 1175]);
    this.bell(r, f, 0.5, 0.095);
    this.bell(r, f * 1.5, 0.34, 0.05, 0.05, 3.01, 1.6);
    this.sparkles(r, 3, 0.035, 0.12);
    this.sub(r, 400, 320, 0.08, 0.04);
  }

  heal() {
    if (this.throttle('heal', 90)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(700);
    const base = pick([440, 494, 523]);
    [0, 0.09, 0.18].forEach((d, i) => {
      this.tone(r, { type: 'sine', f0: base * [1, 1.25, 1.5][i], dur: 0.42, gain: 0.08, delay: d, a: 0.02 });
      this.tone(r, { type: 'triangle', f0: base * [1, 1.25, 1.5][i] * 2, dur: 0.3, gain: 0.03, delay: d });
    });
    this.tone(r, { type: 'triangle', f0: base * 0.5, dur: 0.55, gain: 0.05, a: 0.08 });
    this.sparkles(r, 2, 0.03, 0.2);
  }

  /** Wave / event swell — cinematic riser into impact. */
  wave() {
    if (this.throttle('wave', 160)) return;
    const r = this.ready();
    if (!r) return;
    duckMusic(0.35, 0.4, 1.0);
    releaseVoice(900);
    this.noise(r, { dur: 0.5, f0: 300, f1: 4200, q: 1.4, gain: 0.1, a: 0.3 });
    this.tone(r, { type: 'sawtooth', f0: 110, f1: 440, dur: 0.5, gain: 0.04, a: 0.25 });
    this.tone(r, { type: 'sine', f0: 95, f1: 44, dur: 0.42, gain: 0.16, delay: 0.42 });
    this.tone(r, { type: 'sine', f0: 165, f1: 62, dur: 0.26, gain: 0.1, delay: 0.42 });
    this.noise(r, { dur: 0.3, f0: 5200, f1: 900, q: 0.8, gain: 0.08, delay: 0.44 });
  }

  /** Power activation / overcharge. */
  overcharge() {
    if (this.throttle('over', 80)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(520);
    this.tone(r, { type: 'sawtooth', f0: 220, f1: 880, dur: 0.22, gain: 0.07, a: 0.02 });
    this.tone(r, { type: 'square', f0: 221.5, f1: 890, dur: 0.2, gain: 0.035, a: 0.02 });
    this.noise(r, { dur: 0.2, f0: 1600, f1: 7400, q: 1.1, gain: 0.06, a: 0.03 });
    this.sub(r, 320, 110, 0.18, 0.09, 0.04);
    this.sparkles(r, 4, 0.04, 0.16);
  }

  /** Memorable defeat sequence. */
  gameOver() {
    const r = this.ready();
    if (!r) return;
    duckMusic(0.5, 0.8, 1.6);
    releaseVoice(2200);
    const notes = [440, 349.2, 293.7, 220]; // A4 F4 D4 A3 — falling minor
    notes.forEach((f, i) => {
      const d = i * 0.17;
      this.tone(r, { type: 'sawtooth', f0: f, f1: f * 0.99, dur: 0.6, gain: 0.09, delay: d, a: 0.02 });
      this.tone(r, { type: 'triangle', f0: f * 2, dur: 0.4, gain: 0.03, delay: d });
    });
    this.noise(r, { dur: 1.2, f0: 2600, f1: 200, q: 0.7, gain: 0.05, a: 0.4, delay: 0.1 });
    this.sub(r, 70, 32, 1.1, 0.15, 0.72);
    this.tone(r, { type: 'sine', f0: 55, dur: 1.5, gain: 0.1, a: 0.3, delay: 0.05 });
  }

  /** UI signature — short, polished electric ticks (never beep-boop). */
  ui(v: UiVariant = 'select') {
    const key = 'ui:' + v;
    const gap = v === 'hover' ? 90 : 55;
    if (this.throttle(key, gap)) return;
    const r = this.ready(32);
    if (!r) return;
    releaseVoice(260);
    if (v === 'hover') {
      this.noise(r, { dur: 0.03, f0: 4400, q: 1.6, type: 'highpass', gain: 0.028 });
      this.tone(r, { type: 'sine', f0: 2050, dur: 0.04, gain: 0.018 });
      return;
    }
    if (v === 'back') {
      this.noise(r, { dur: 0.05, f0: 2600, f1: 1300, q: 1.4, gain: 0.055 });
      this.tone(r, { type: 'sine', f0: 980, f1: 640, dur: 0.08, gain: 0.04 });
      this.sub(r, 200, 130, 0.06, 0.035);
      return;
    }
    if (v === 'open') {
      this.noise(r, { dur: 0.04, f0: 1900, f1: 3600, q: 1.5, gain: 0.05 });
      this.tone(r, { type: 'sine', f0: 880, f1: 1320, dur: 0.1, gain: 0.045, a: 0.01 });
      this.tone(r, { type: 'sine', f0: 1760, dur: 0.12, gain: 0.025, delay: 0.05 });
      return;
    }
    if (v === 'claim') {
      [659, 880, 1175].forEach((f, i) =>
        this.bell(r, f, 0.4, 0.07, i * 0.06, 3.01, 2.0),
      );
      this.sparkles(r, 3, 0.03, 0.18);
      return;
    }
    if (v === 'deny') {
      this.tone(r, { type: 'sawtooth', f0: 190, f1: 150, dur: 0.13, gain: 0.05, a: 0.01 });
      this.noise(r, { dur: 0.09, f0: 700, q: 1.2, gain: 0.03 });
      return;
    }
    // select — the default Stormblade tick: filtered crack + soft electric chime
    const vj = rand(0.98, 1.03);
    this.noise(r, { dur: 0.045, f0: 1850 * vj, f1: 3300 * vj, q: 1.5, gain: 0.06 });
    this.tone(r, { type: 'sine', f0: 1320 * vj, f1: 1490 * vj, dur: 0.07, gain: 0.06, a: 0.006 });
    this.sub(r, 210, 160, 0.045, 0.035);
  }

  /** Gem / currency — bright crystalline cascade. */
  gem() {
    if (this.throttle('gem', 70)) return;
    const r = this.ready();
    if (!r) return;
    releaseVoice(640);
    [1046, 1318, 1568].forEach((f, i) => this.bell(r, f, 0.3, 0.08, i * 0.06, 3.01, 1.8));
    this.bell(r, 2093, 0.35, 0.05, 0.16, 2.01, 1.2);
    this.noise(r, { dur: 0.3, f0: 6200, f1: 2600, q: 2, type: 'highpass', gain: 0.05, delay: 0.08 });
    this.sparkles(r, 3, 0.03, 0.2);
  }

  /** Escalating combo sting — pentatonic ladder with echo + heavy landing. */
  combo(level = 3) {
    const r = this.ready();
    if (!r) return;
    const lvl = Number.isFinite(level) ? Math.max(1, Math.min(8, level)) : 3;
    releaseVoice(900 + lvl * 60);
    const scale = [523, 587, 659, 784, 880, 1046, 1175, 1318, 1568, 1760];
    const notes = 2 + lvl;
    const echo = this.ctx ? echoSend(this.ctx, r.out, 0.3, 0.32) : null;
    for (let i = 0; i < notes; i++) {
      const f = scale[Math.min(scale.length - 1, i + Math.floor(lvl / 2))];
      const d = i * 0.055;
      this.bell(r, f, 0.3, 0.08, d, 3.01, 1.6);
      if (echo && i % 2 === 0) this.bell(r, f, 0.22, 0.03, d + 0.01, 3.01, 1.2, echo);
    }
    const boomAt = notes * 0.055 + 0.03;
    this.sub(r, 190 - lvl * 8, 48, 0.4 + lvl * 0.03, 0.17, boomAt);
    this.tone(r, { type: 'sawtooth', f0: 320, f1: 90, dur: 0.3, gain: 0.07, delay: boomAt });
    this.noise(r, { dur: 0.4, f0: 3400, f1: 600, q: 0.8, gain: 0.07, delay: boomAt });
    if (lvl >= 6) {
      this.bell(r, 1568, 0.6, 0.05, boomAt, 3.01, 2);
      this.bell(r, 1975, 0.5, 0.04, boomAt + 0.09, 3.01, 2);
    }
  }

  /** Boss defeat payoff — dramatic, heavy, satisfying. */
  bossDown() {
    const r = this.ready();
    if (!r) return;
    duckMusic(0.42, 0.7, 1.5);
    releaseVoice(2400);
    this.noise(r, { dur: 0.7, f0: 6000, f1: 800, q: 0.7, gain: 0.13 });
    [220, 221.7, 110].forEach((f) =>
      this.tone(r, { type: 'sawtooth', f0: f, f1: f * 0.25, dur: 0.9, gain: 0.07, a: 0.01 }),
    );
    this.sub(r, 85, 27, 1.2, 0.19, 0.06);
    this.tone(r, { type: 'sine', f0: 62, dur: 1.4, gain: 0.1, a: 0.2, delay: 0.1 });
    // payoff shimmer
    this.bell(r, 880, 0.7, 0.07, 0.5, 3.01, 2.2);
    this.bell(r, 1319, 0.7, 0.06, 0.62, 3.01, 2.2);
    this.bell(r, 1760, 0.8, 0.05, 0.74, 2.01, 1.6);
    this.sparkles(r, 5, 0.05, 0.5);
  }

  /** Victory sting — rising, bright, unmistakable. */
  victory() {
    const r = this.ready();
    if (!r) return;
    duckMusic(0.4, 0.6, 1.3);
    releaseVoice(1800);
    const seq = [440, 554.4, 659.3, 880];
    seq.forEach((f, i) => {
      this.bell(r, f, 0.6, 0.085, i * 0.1, 3.01, 2.2);
      this.tone(r, { type: 'triangle', f0: f * 2, dur: 0.4, gain: 0.025, delay: i * 0.1 });
    });
    this.sub(r, 160, 55, 0.7, 0.12, 0.34);
    this.noise(r, { dur: 0.8, f0: 1200, f1: 7000, q: 1.2, gain: 0.06, a: 0.4, delay: 0.28 });
    this.sparkles(r, 6, 0.045, 0.6);
  }
}

/** Offline renderer for QA: renders one sound into an AudioBuffer. */
export async function renderSfxOffline(name: string, variant?: string): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
  if (!OAC) throw new Error('no OfflineAudioContext');
  const ctx = new OAC(1, Math.floor(44100 * 2.6), 44100);
  const s = new SFX(ctx as unknown as AudioContext);
  const fn = (s as unknown as Record<string, unknown>)[name];
  if (typeof fn !== 'function') throw new Error('unknown sfx ' + name);
  if (name === 'combo') (fn as (l: number) => void).call(s, Number(variant ?? 3));
  else if (name === 'ui') (fn as (v?: UiVariant) => void).call(s, (variant as UiVariant) || 'select');
  else if (name === 'hit' || name === 'kill') (fn as (k?: string) => void).call(s, variant);
  else (fn as () => void).call(s);
  return ctx.startRendering();
}
